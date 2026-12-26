import crypto from 'node:crypto';
import type {
  AgentActorContext,
  AgentBudgetConfig,
  AgentDefinitionRecord,
  AgentEngineStatusDto,
  AgentPlanStep,
  AgentRunRecord,
  AgentRunStatus,
  AgentUsageSnapshot,
} from '@sahar-ai/contracts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import type { McpLinkedApprovalConsumptionContext } from '../mcp/index.js';
import type { AgentApprovalService } from './approvals.js';
import { computeArgsHash } from './approvals.js';
import { fenceUntrustedAgentContent, type AgentAuditService } from './audit.js';
import {
  AgentBudgetExceededError,
  createEmptyUsageSnapshot,
  type AgentBudgetManager,
} from './budgets.js';
import {
  verifyCheckpointIntegrity,
  type AgentCheckpointStore,
} from './checkpoints.js';
import type { AgentCoordinator } from './coordination.js';
import type { AgentMemoryBridge } from './memoryBridge.js';
import type { MultiAgentOrchestrator } from './orchestrator.js';
import {
  topologicalSortSteps,
  type AgentModelCaller,
  type AgentPlanner,
} from './planner.js';
import type { AgentRegistryService } from './registry.js';
import {
  AgentCancelledError,
  AgentTimeoutError,
  executeWithResilience,
} from './resilience.js';
import type { AgentSchedulerService } from './scheduler.js';
import {
  computeToolIdempotencyKey,
  type AgentMcpToolBridge,
} from './toolBridge.js';

export interface AgentStartRunInput {
  actor: AgentActorContext;
  goal: string;
  agentSlug?: string;
  agentDefinitionId?: string | null;
  conversationId?: string | null;
  idempotencyKey?: string | null;
  providedSteps?: AgentPlanStep[];
  budgetOverrides?: Partial<AgentBudgetConfig>;
  isAutoRun?: boolean;
  /** Internal orchestration fields for child runs */
  parentRunId?: string | null;
  rootRunId?: string | null;
  delegationDepth?: number;
  activeAncestors?: ReadonlySet<string>;
  signal?: AbortSignal;
}

export class AgentLeaseLostError extends ConflictError {
  constructor(message = 'Agent run lost distributed lease ownership; execution fenced') {
    super(message);
    (this as unknown as { code: string }).code = 'AGENT_LEASE_LOST';
  }
}

/**
 * Agent Runtime & Lifecycle Manager.
 * Orchestrates planning, distributed Redis leases, heartbeats, hard budgets,
 * SHA-256 checkpoints, human approvals, retries/timeouts/cancellation,
 * crash recovery, multi-agent delegation, and fail-closed audit logging.
 */
export class AgentCoreRuntime {
  private readonly coordinator: AgentCoordinator;
  private readonly auditService: AgentAuditService;
  private readonly budgetManager: AgentBudgetManager;
  private readonly registry: AgentRegistryService;
  private readonly checkpoints: AgentCheckpointStore;
  private readonly approvals: AgentApprovalService;
  private readonly memoryBridge: AgentMemoryBridge;
  private readonly toolBridge: AgentMcpToolBridge;
  private readonly planner: AgentPlanner;
  private readonly orchestrator: MultiAgentOrchestrator;
  private readonly scheduler: AgentSchedulerService;
  private readonly defaultBudgets: AgentBudgetConfig;
  private readonly maxConcurrentRuns: number;
  private readonly leaseTtlMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly modelCaller: AgentModelCaller | null;
  private readonly strictMode: boolean;
  private readonly instanceId = crypto.randomUUID();
  private readonly activeRunControllers = new Map<string, AbortController>();
  private activeLocalRuns = 0;

  constructor(deps: {
    coordinator: AgentCoordinator;
    auditService: AgentAuditService;
    budgetManager: AgentBudgetManager;
    registry: AgentRegistryService;
    checkpoints: AgentCheckpointStore;
    approvals: AgentApprovalService;
    memoryBridge: AgentMemoryBridge;
    toolBridge: AgentMcpToolBridge;
    planner: AgentPlanner;
    orchestrator: MultiAgentOrchestrator;
    scheduler: AgentSchedulerService;
    defaultBudgets: AgentBudgetConfig;
    maxConcurrentRuns: number;
    leaseTtlMs: number;
    heartbeatIntervalMs?: number;
    modelCaller?: AgentModelCaller | null;
    strictMode?: boolean;
  }) {
    this.coordinator = deps.coordinator;
    this.auditService = deps.auditService;
    this.budgetManager = deps.budgetManager;
    this.registry = deps.registry;
    this.checkpoints = deps.checkpoints;
    this.approvals = deps.approvals;
    this.memoryBridge = deps.memoryBridge;
    this.toolBridge = deps.toolBridge;
    this.planner = deps.planner;
    this.orchestrator = deps.orchestrator;
    this.scheduler = deps.scheduler;
    this.defaultBudgets = deps.defaultBudgets;
    this.maxConcurrentRuns = deps.maxConcurrentRuns;
    this.leaseTtlMs = deps.leaseTtlMs;
    this.heartbeatIntervalMs =
      deps.heartbeatIntervalMs ?? Math.max(2000, Math.floor(deps.leaseTtlMs / 3));
    this.modelCaller = deps.modelCaller ?? null;
    this.strictMode = Boolean(deps.strictMode);
  }

  /**
   * Cooperatively stops scheduler loop and aborts all in-flight local runs
   * so leases are released promptly during SIGTERM/SIGINT shutdown (Backlog #15).
   */
  public async gracefulShutdown(timeoutMs = 5_000): Promise<{ abortedRuns: number }> {
    this.scheduler.stopLoop();
    const controllers = Array.from(this.activeRunControllers.values());
    for (const ctrl of controllers) {
      if (!ctrl.signal.aborted) {
        ctrl.abort(new AgentCancelledError('Server shutting down gracefully'));
      }
    }
    const deadline = Date.now() + Math.max(100, timeoutMs);
    while (this.activeLocalRuns > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return { abortedRuns: controllers.length };
  }

  public async buildStatus(tenantId: string): Promise<AgentEngineStatusDto> {
    const [definitions, pendingApprovals, schedules] = await Promise.all([
      this.registry.listDefinitions(tenantId),
      this.approvals.listApprovals({ tenantId, status: 'pending', limit: 200 }),
      this.scheduler.listSchedules(tenantId),
    ]);
    return {
      phase: 5,
      coordinationMode: this.coordinator.mode,
      coordinationProductionReady: this.coordinator.productionReady,
      storageMode: this.checkpoints.getStorageMode(),
      mcpExternalExecutionEnabled: this.toolBridge.isExternalExecutionEnabled(),
      auditFailClosed: true,
      schedulerEnabled: this.scheduler.isEnabled(),
      activeRunsCount: this.activeLocalRuns,
      totalDefinitions: definitions.length,
      pendingApprovalsCount: pendingApprovals.length,
      enabledSchedulesCount: schedules.filter((s) => s.isEnabled).length,
      defaultBudgets: this.defaultBudgets,
    };
  }

  public async startRun(input: AgentStartRunInput): Promise<AgentRunRecord> {
    // 1. Idempotency check for duplicate task submission
    if (input.idempotencyKey) {
      const existing = await this.checkpoints.findRunByIdempotencyKey(
        input.actor.tenantId,
        input.idempotencyKey
      );
      if (existing) return existing;
    }

    // 2. Daily tenant budget check BEFORE creating run
    await this.budgetManager.assertDailyTenantBudget(input.actor.tenantId);

    // 3. Resolve optional agent definition (strict tenant isolation)
    let definition: AgentDefinitionRecord | null = null;
    if (input.agentDefinitionId) {
      definition = await this.registry.getDefinition(
        input.agentDefinitionId,
        input.actor.tenantId
      );
      if (!definition.isEnabled) {
        throw new ForbiddenError(`Agent definition "${definition.slug}" is disabled`);
      }
      if (input.isAutoRun && !definition.autoExecutionEnabled) {
        throw new ForbiddenError(
          `Autonomous execution is not enabled for agent "${definition.slug}"`
        );
      }
    } else if (input.agentSlug) {
      const maybeDef = await this.registry.getDefinitionBySlug(
        input.agentSlug,
        input.actor.tenantId
      );
      if (maybeDef) {
        if (!maybeDef.isEnabled) {
          throw new ForbiddenError(`Agent definition "${maybeDef.slug}" is disabled`);
        }
        definition = maybeDef;
      }
    }

    const agentSlug = definition?.slug ?? input.agentSlug ?? 'sahar_master';
    const ceilings = definition?.budgets ?? this.defaultBudgets;
    const budgets = this.budgetManager.clampBudgets(input.budgetOverrides, ceilings);
    const deadlineAt = new Date(Date.now() + budgets.maxDurationMs);

    // 4. Distributed concurrency slot (only for root runs to prevent parent-child deadlock)
    const isRoot = !input.parentRunId;
    const concBucket = `tenant:${input.actor.tenantId}`;
    if (isRoot) {
      const acquiredSlot = await this.coordinator.acquireConcurrencySlot(
        concBucket,
        this.maxConcurrentRuns,
        budgets.maxDurationMs + this.leaseTtlMs
      );
      if (!acquiredSlot) {
        throw new AppError(
          429,
          'AGENT_CONCURRENCY_LIMIT',
          `Tenant concurrent agent run limit reached (${this.maxConcurrentRuns})`
        );
      }
    }

    let run: AgentRunRecord | null = null;
    try {
      // 5. Mandatory fail-closed pre-audit BEFORE persisting/running
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.actor.userId,
        actorRole: input.actor.role,
        tenantId: input.actor.tenantId,
        eventType: 'agent.run_created',
        resourceType: 'agent_run',
        resourceId: input.idempotencyKey ?? agentSlug,
        outcome: 'allowed',
        requestId: input.actor.requestId,
        details: {
          agentSlug,
          delegationDepth: input.delegationDepth ?? 0,
          isAutoRun: Boolean(input.isAutoRun),
          coordinationMode: this.coordinator.mode,
        },
      });

      run = await this.checkpoints.createRun({
        tenantId: input.actor.tenantId,
        ownerId: input.actor.userId,
        conversationId: input.conversationId,
        agentDefinitionId: definition?.id ?? null,
        agentVersionId: definition?.activeVersionId ?? null,
        agentSlug,
        goal: input.goal,
        parentRunId: input.parentRunId ?? null,
        rootRunId: input.rootRunId ?? null,
        delegationDepth: input.delegationDepth ?? 0,
        idempotencyKey: input.idempotencyKey ?? null,
        budgets,
        deadlineAt,
      });

      // 6. Plan & validate DAG
      const availableTools = await this.toolBridge.listSelectableTools({
        actor: input.actor,
        definition,
      });

      const planDoc = await this.planner.createPlan({
        goal: input.goal,
        definition,
        budgets,
        availableTools,
        providedSteps: input.providedSteps,
        modelCaller: this.modelCaller,
        signal: input.signal,
      });

      await this.checkpoints.updateRun(run.id, {
        planJson: planDoc.steps,
        status: 'planning',
      });

      for (const step of planDoc.steps) {
        const stepIdemKey = computeStepIdempotencyKey(run.id, step);
        await this.checkpoints.upsertStep({
          runId: run.id,
          tenantId: run.tenantId,
          stepId: step.stepId,
          stepOrder: step.order,
          title: step.title,
          type: step.type,
          status: 'pending',
          idempotent: step.idempotent,
          idempotencyKey: stepIdemKey,
          riskLevel: step.riskLevel,
          requiresApproval: step.requiresApproval,
          maxRetries: step.maxRetries,
          inputRedacted: {
            description: step.description,
            toolQualifiedName: step.toolQualifiedName ?? null,
            toolArgs: step.toolArgs ?? null,
            delegateAgentSlug: step.delegateAgentSlug ?? null,
          },
        });
      }

      await this.auditService.appendRunEvent({
        runId: run.id,
        tenantId: run.tenantId,
        eventType: 'plan_created',
        message: `Planned ${planDoc.steps.length} step(s) via ${planDoc.plannerMode}`,
        details: { plannerMode: planDoc.plannerMode, stepCount: planDoc.steps.length },
      });

      await this.checkpoints.saveCheckpoint({
        runId: run.id,
        tenantId: run.tenantId,
        checkpointSeq: 1,
        status: 'planning',
        completedStepIds: [],
        executedIdempotencyKeys: [],
        stateSnapshot: { outputs: {}, plannerMode: planDoc.plannerMode },
        usageSnapshot: createEmptyUsageSnapshot(),
      });

      return await this.executeRunLoop({
        runId: run.id,
        actor: input.actor,
        definition,
        isAutoRun: Boolean(input.isAutoRun),
        activeAncestors: input.activeAncestors ?? new Set(),
        signal: input.signal,
      });
    } catch (err) {
      if (run && !(err instanceof AgentLeaseLostError)) {
        const status: AgentRunStatus =
          err instanceof ServiceUnavailableError ? 'audit_failed' : 'failed';
        try {
          await this.checkpoints.updateRun(run.id, {
            status,
            errorCode: err instanceof AppError ? err.code : 'AGENT_START_FAILED',
            errorMessageRedacted: redactMcpSecrets(
              err instanceof Error ? err.message : String(err)
            ),
            finishedAt: new Date(),
          });
        } catch {
          // Best-effort status update when persistence/audit failed closed
        }
      }
      throw err;
    } finally {
      if (isRoot) {
        await this.coordinator.releaseConcurrencySlot(concBucket).catch(() => {});
      }
    }
  }

  /**
   * Resumes a paused, awaiting_approval (with human approvalId), or crashed run
   * strictly from its latest SHA-256-verified checkpoint.
   */
  public async resumeRun(input: {
    runId: string;
    actor: AgentActorContext;
    approvalId?: string | null;
    mcpApprovalId?: string | null;
    signal?: AbortSignal;
  }): Promise<AgentRunRecord> {
    const run = await this.checkpoints.getRun(input.runId, input.actor.tenantId);
    if (['completed', 'cancelled', 'failed', 'timed_out', 'budget_exceeded'].includes(run.status)) {
      throw new ConflictError(`Cannot resume run in terminal status "${run.status}"`);
    }

    const latestCp = await this.checkpoints.getLatestCheckpoint(run.id, input.actor.tenantId);
    if (latestCp && !verifyCheckpointIntegrity(latestCp)) {
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.actor.userId,
        actorRole: input.actor.role,
        tenantId: input.actor.tenantId,
        eventType: 'agent.checkpoint_integrity_failed',
        resourceType: 'agent_run',
        resourceId: run.id,
        outcome: 'denied',
        requestId: input.actor.requestId,
      });
      throw new ForbiddenError('Checkpoint SHA-256 integrity check failed; refusing to resume');
    }

    const definition = run.agentDefinitionId
      ? await this.registry.getDefinition(run.agentDefinitionId, input.actor.tenantId)
      : null;

    return this.executeRunLoop({
      runId: run.id,
      actor: input.actor,
      definition,
      isAutoRun: false,
      activeAncestors: new Set(),
      providedApprovalId: input.approvalId ?? null,
      providedMcpApprovalId: input.mcpApprovalId ?? null,
      signal: input.signal,
    });
  }

  public async requestCancel(runId: string, actor: AgentActorContext): Promise<AgentRunRecord> {
    const run = await this.checkpoints.getRun(runId, actor.tenantId);
    await this.coordinator.requestCancel(run.id);
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'agent.run_cancel_requested',
      resourceType: 'agent_run',
      resourceId: run.id,
      outcome: 'allowed',
      requestId: actor.requestId,
    });
    if (['pending', 'planning', 'paused', 'awaiting_approval'].includes(run.status)) {
      await this.auditService.appendRunEvent({
        runId: run.id,
        tenantId: actor.tenantId,
        eventType: 'cancelled',
        severity: 'warn',
        message: 'Run cancelled before resuming execution',
      });
      return this.checkpoints.updateRun(run.id, {
        status: 'cancelled',
        finishedAt: new Date(),
      });
    }
    return run;
  }

  /**
   * Scans orphaned runs whose lease expired and recovers them from verified checkpoints.
   */
  public async recoverOrphanedRuns(actor: AgentActorContext): Promise<AgentRunRecord[]> {
    const orphans = await this.checkpoints.listOrphanedRuns(actor.tenantId);
    const recovered: AgentRunRecord[] = [];
    for (const run of orphans) {
      await this.checkpoints.updateRun(run.id, { status: 'recovering' });
      await this.auditService.appendRunEvent({
        runId: run.id,
        tenantId: run.tenantId,
        eventType: 'recovery_started',
        severity: 'warn',
        message: 'Detected expired lease; attempting checkpoint-verified recovery',
      });
      try {
        const resumed = await this.resumeRun({ runId: run.id, actor });
        recovered.push(resumed);
      } catch (err) {
        const failed = await this.checkpoints.updateRun(run.id, {
          status: 'failed',
          errorCode: err instanceof AppError ? err.code : 'RECOVERY_FAILED',
          errorMessageRedacted: redactMcpSecrets(
            err instanceof Error ? err.message : String(err)
          ),
          finishedAt: new Date(),
        });
        recovered.push(failed);
      }
    }
    return recovered;
  }

  private async executeRunLoop(input: {
    runId: string;
    actor: AgentActorContext;
    definition: AgentDefinitionRecord | null;
    isAutoRun: boolean;
    activeAncestors: ReadonlySet<string>;
    providedApprovalId?: string | null;
    providedMcpApprovalId?: string | null;
    signal?: AbortSignal;
  }): Promise<AgentRunRecord> {
    const lease = await this.coordinator.acquireLease(`run:${input.runId}`, this.leaseTtlMs);
    if (!lease) {
      throw new ConflictError(
        `Agent run "${input.runId}" is already leased by another instance`
      );
    }

    this.activeLocalRuns++;
    const leaseAbortController = new AbortController();
    this.activeRunControllers.set(input.runId, leaseAbortController);
    const onInputAbort = () => {
      if (!leaseAbortController.signal.aborted) {
        leaseAbortController.abort(input.signal?.reason ?? new AgentCancelledError());
      }
    };
    if (input.signal) {
      if (input.signal.aborted) onInputAbort();
      else input.signal.addEventListener('abort', onInputAbort, { once: true });
    }

    let leaseLost = false;
    let leaseLostReason: string | null = null;
    let renewInFlight = false;
    const stopHeartbeat = () => {
      clearInterval(heartbeat);
    };
    const markLeaseLost = (reason: string) => {
      if (leaseLost) return;
      leaseLost = true;
      leaseLostReason = reason;
      stopHeartbeat();
      if (!leaseAbortController.signal.aborted) {
        leaseAbortController.abort(new AgentLeaseLostError(reason));
      }
    };
    const assertLeaseOwned = () => {
      if (leaseLost) {
        throw new AgentLeaseLostError(leaseLostReason ?? 'Agent run lost distributed lease');
      }
      if (Date.now() >= lease.expiresAtMs) {
        markLeaseLost('Agent run lease expired locally before renewal');
        throw new AgentLeaseLostError(leaseLostReason ?? 'Agent run lease expired');
      }
    };

    const heartbeat = setInterval(() => {
      if (renewInFlight || leaseLost) return;
      renewInFlight = true;
      void this.coordinator
        .renewLease(lease, this.leaseTtlMs)
        .then((renewed) => {
          if (!renewed) {
            markLeaseLost('Lease renewal rejected (expired or owned by another worker)');
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          markLeaseLost(`Lease renewal failed (fail-closed): ${redactMcpSecrets(msg)}`);
        })
        .finally(() => {
          renewInFlight = false;
        });
    }, this.heartbeatIntervalMs);
    heartbeat.unref?.();

    const startWallMs = Date.now();
    let run = await this.checkpoints.getRun(input.runId, input.actor.tenantId);
    const latestCp = await this.checkpoints.getLatestCheckpoint(run.id, input.actor.tenantId);

    let checkpointSeq = latestCp?.checkpointSeq ?? run.checkpointSeq ?? 0;
    const completedStepIds = new Set<string>(latestCp?.completedStepIds ?? []);
    const executedIdempotencyKeys = new Set<string>(latestCp?.executedIdempotencyKeys ?? []);
    const stepOutputs = new Map<string, { title: string; fencedOutput: string }>();
    const rawOutputs = (latestCp?.stateSnapshotRedacted?.outputs ?? {}) as Record<
      string,
      { title: string; fencedOutput: string }
    >;
    for (const [k, v] of Object.entries(rawOutputs)) {
      if (v && typeof v.fencedOutput === 'string') stepOutputs.set(k, v);
    }

    let usage: AgentUsageSnapshot = latestCp?.usageSnapshot
      ? { ...latestCp.usageSnapshot }
      : { ...run.usage };
    const priorElapsedMs = usage.elapsedMs;
    let approvalConsumedInThisResume = false;
    let preservingAwaitingApproval = false;
    let recalledMemories: Awaited<ReturnType<AgentMemoryBridge['recallContextMemories']>>['memories'] =
      [];

    try {
      run = await this.checkpoints.updateRun(run.id, {
        status: 'running',
        startedAt: run.startedAt ? new Date(run.startedAt) : new Date(),
        leaseOwnerId: this.instanceId,
        leaseExpiresAt: new Date(Date.now() + this.leaseTtlMs),
      });

      const orderedSteps = topologicalSortSteps(run.planJson);
      let finalSummary: string | null = run.resultSummary;

      for (const step of orderedSteps) {
        if (completedStepIds.has(step.stepId)) {
          continue;
        }

        // Fencing check BEFORE executing every step (Backlog #15)
        assertLeaseOwned();

        // Update elapsed wall time & check cooperative cancellation
        usage.elapsedMs = priorElapsedMs + (Date.now() - startWallMs);
        if (
          leaseAbortController.signal.aborted ||
          (await this.coordinator.isCancelRequested(run.id))
        ) {
          if (leaseLost) {
            throw new AgentLeaseLostError(leaseLostReason ?? 'Agent run lost lease');
          }
          throw new AgentCancelledError();
        }

        // Hard budget check BEFORE executing step
        this.budgetManager.assertWithinRunBudget(run.budgets, usage, {
          pendingStep: true,
          isAutoRun: input.isAutoRun,
        });

        const stepIdemKey = computeStepIdempotencyKey(run.id, step);

        // Enforce unified human approval gate before sensitive/write/destructive steps
        let consumedApprovalId: string | null = null;
        let effectiveMcpApprovalId: string | null = input.providedMcpApprovalId ?? null;
        let consumeLinkedApprovals:
          | ((ctx: McpLinkedApprovalConsumptionContext) => Promise<void>)
          | undefined;
        let consumeAgentApprovalOnly: (() => Promise<void>) | undefined;

        if (step.requiresApproval) {
          const payload = {
            type: step.type,
            title: step.title,
            toolQualifiedName: step.toolQualifiedName ?? null,
            toolArgs: step.toolArgs ?? {},
          };
          const argsSha256 = computeArgsHash(payload);

          if (input.providedApprovalId && !approvalConsumedInThisResume) {
            preservingAwaitingApproval = true;
            // 1. Validate Phase 5 approval read-only FIRST (never consume before validating Phase 4)
            const validated = await this.approvals.validateApprovalForStep({
              approvalId: input.providedApprovalId,
              tenantId: run.tenantId,
              runId: run.id,
              stepId: step.stepId,
              idempotencyKey: stepIdemKey,
              expectedArgsSha256: argsSha256,
            });

            if (
              input.providedMcpApprovalId &&
              validated.mcpApprovalId &&
              input.providedMcpApprovalId !== validated.mcpApprovalId
            ) {
              throw new ForbiddenError(
                'Provided mcpApprovalId does not match the linked agent approval record'
              );
            }
            effectiveMcpApprovalId = input.providedMcpApprovalId ?? validated.mcpApprovalId ?? null;

            if (step.type === 'mcp_tool') {
              if (!step.serverId || !step.toolId || !step.toolQualifiedName) {
                throw new ForbiddenError(
                  `MCP tool step "${step.stepId}" is missing serverId, toolId, or toolQualifiedName`
                );
              }
              // 2. Validate Phase 4 MCP permissions & approval read-only BEFORE consuming anything
              const mcpEval = await this.toolBridge.validateToolAccessReadOnly({
                actor: input.actor,
                definition: input.definition,
                serverId: step.serverId,
                toolId: step.toolId,
                toolQualifiedName: step.toolQualifiedName,
                args: step.toolArgs ?? {},
                mcpApprovalId: effectiveMcpApprovalId,
              });
              if (!mcpEval.allowed) {
                throw new ForbiddenError(mcpEval.reason);
              }
              if (
                mcpEval.code === 'ALLOWED_WITH_APPROVAL' &&
                (!effectiveMcpApprovalId || validated.mcpApprovalId !== effectiveMcpApprovalId)
              ) {
                throw new ForbiddenError(
                  'Linked MCP approval ID is missing or does not match the agent approval record'
                );
              }
              preservingAwaitingApproval = false;

              // 3. Defer atomic consumption until McpSecureExecutor passes rate limiting
              //    and mandatory fail-closed pre-audit; BOTH approvals consume in ONE tx.
              const pendingApprovalId = validated.id;
              consumeLinkedApprovals = async (ctx) => {
                await this.approvals.verifyAndConsumeLinkedApprovals({
                  agentApprovalId: pendingApprovalId,
                  mcpApprovalId: ctx.mcpApprovalId,
                  tenantId: run.tenantId,
                  runId: run.id,
                  stepId: step.stepId,
                  idempotencyKey: stepIdemKey,
                  expectedArgsSha256: argsSha256,
                  expectedMcp: {
                    serverId: ctx.serverId,
                    toolId: ctx.toolId,
                    requestedByUserId: ctx.requestedByUserId,
                    argsSha256: ctx.argsSha256,
                    toolSchemaHash: ctx.toolSchemaHash,
                  },
                });
                consumedApprovalId = pendingApprovalId;
                approvalConsumedInThisResume = true;
              };
              consumeAgentApprovalOnly = async () => {
                await this.approvals.verifyAndConsumeApproval({
                  approvalId: pendingApprovalId,
                  tenantId: run.tenantId,
                  runId: run.id,
                  stepId: step.stepId,
                  idempotencyKey: stepIdemKey,
                  expectedArgsSha256: argsSha256,
                });
                consumedApprovalId = pendingApprovalId;
                approvalConsumedInThisResume = true;
              };
            } else {
              const consumed = await this.approvals.verifyAndConsumeApproval({
                approvalId: validated.id,
                tenantId: run.tenantId,
                runId: run.id,
                stepId: step.stepId,
                idempotencyKey: stepIdemKey,
                expectedArgsSha256: argsSha256,
                expectedMcpApprovalId: effectiveMcpApprovalId,
              });
              preservingAwaitingApproval = false;
              consumedApprovalId = consumed.id;
              approvalConsumedInThisResume = true;
            }
          } else {
            // Create linked Phase 4 MCP approval FIRST when pausing an MCP tool step
            let linkedMcpApprovalId: string | null = input.providedMcpApprovalId ?? null;
            if (
              !linkedMcpApprovalId &&
              step.type === 'mcp_tool' &&
              step.serverId &&
              step.toolId &&
              step.toolQualifiedName
            ) {
              const mcpApproval = await this.toolBridge.requestLinkedMcpApproval({
                actor: input.actor,
                definition: input.definition,
                serverId: step.serverId,
                toolId: step.toolId,
                toolQualifiedName: step.toolQualifiedName,
                args: step.toolArgs ?? {},
                conversationId: run.conversationId,
                reason: `Agent run ${run.id} step "${step.title}"`,
              });
              linkedMcpApprovalId = mcpApproval?.id ?? null;
            }

            const approval = await this.approvals.requestApproval({
              tenantId: run.tenantId,
              agentRunId: run.id,
              stepId: step.stepId,
              requestedByUserId: input.actor.userId,
              requestedByRole: input.actor.role,
              actionType: step.type === 'mcp_tool' ? 'mcp_tool' : 'automation',
              targetRef: step.toolQualifiedName ?? `${run.agentSlug}:${step.stepId}`,
              payload,
              idempotencyKey: stepIdemKey,
              riskLevel: step.riskLevel,
              mcpApprovalId: linkedMcpApprovalId,
              requestId: input.actor.requestId,
            });

            await this.checkpoints.upsertStep({
              runId: run.id,
              tenantId: run.tenantId,
              stepId: step.stepId,
              stepOrder: step.order,
              title: step.title,
              type: step.type,
              status: 'awaiting_approval',
              idempotent: step.idempotent,
              idempotencyKey: stepIdemKey,
              riskLevel: step.riskLevel,
              requiresApproval: true,
              approvalId: approval.id,
              maxRetries: step.maxRetries,
            });

            checkpointSeq++;
            await this.checkpoints.saveCheckpoint({
              runId: run.id,
              tenantId: run.tenantId,
              checkpointSeq,
              status: 'awaiting_approval',
              completedStepIds: Array.from(completedStepIds),
              executedIdempotencyKeys: Array.from(executedIdempotencyKeys),
              stateSnapshot: {
                outputs: Object.fromEntries(stepOutputs.entries()),
                awaitingStepId: step.stepId,
                approvalId: approval.id,
                mcpApprovalId: linkedMcpApprovalId,
              },
              usageSnapshot: usage,
            });

            await this.auditService.appendRunEvent({
              runId: run.id,
              tenantId: run.tenantId,
              stepId: step.stepId,
              eventType: 'awaiting_approval',
              severity: 'warn',
              message: `Paused step "${step.title}" awaiting human approval (${approval.id})`,
              details: {
                approvalId: approval.id,
                mcpApprovalId: linkedMcpApprovalId,
                riskLevel: step.riskLevel,
              },
            });

            return this.checkpoints.updateRun(run.id, {
              status: 'awaiting_approval',
              usage,
              checkpointSeq,
              leaseOwnerId: null,
              leaseExpiresAt: null,
            });
          }
        }

        // Prevent duplicate execution of already-completed non-idempotent step
        if (!step.idempotent && executedIdempotencyKeys.has(stepIdemKey)) {
          await this.auditService.appendRunEvent({
            runId: run.id,
            tenantId: run.tenantId,
            stepId: step.stepId,
            eventType: 'step_duplicate_skipped',
            severity: 'warn',
            message: `Skipped duplicate non-idempotent step "${step.stepId}"`,
          });
          completedStepIds.add(step.stepId);
          continue;
        }

        // Persist step running state
        await this.checkpoints.upsertStep({
          runId: run.id,
          tenantId: run.tenantId,
          stepId: step.stepId,
          stepOrder: step.order,
          title: step.title,
          type: step.type,
          status: 'running',
          idempotent: step.idempotent,
          idempotencyKey: stepIdemKey,
          riskLevel: step.riskLevel,
          requiresApproval: step.requiresApproval,
          approvalId: consumedApprovalId,
          maxRetries: step.maxRetries,
          startedAt: new Date(),
        });

        await this.auditService.appendRunEvent({
          runId: run.id,
          tenantId: run.tenantId,
          stepId: step.stepId,
          eventType: 'step_started',
          message: `Executing step "${step.title}" (${step.type})`,
        });

        const stepRes = await executeWithResilience(
          async (stepSignal, attempt) => {
            if (attempt > 1) {
              await this.auditService.appendRunEvent({
                runId: run.id,
                tenantId: run.tenantId,
                stepId: step.stepId,
                eventType: 'step_retry',
                severity: 'warn',
                message: `Retrying idempotent step "${step.stepId}" (attempt ${attempt})`,
              });
            }

            if (step.type === 'approval_gate') {
              const fenced = fenceUntrustedAgentContent({
                sourceLabel: `approval_gate:${step.stepId}`,
                content: 'Human approval verified and consumed.',
              });
              return {
                fencedOutput: fenced.fencedText,
                sanitizedOutput: 'Human approval verified and consumed.',
                injectionWarning: false,
                inputTokens: 0,
                outputTokens: 0,
                costUsd: 0,
                mcpExecutionId: null as string | null,
                subRunId: null as string | null,
              };
            }

            if (step.type === 'memory_recall') {
              const recalled = await this.memoryBridge.recallContextMemories({
                tenantId: run.tenantId,
                ownerId: input.actor.userId,
                actorRole: input.actor.role,
                isAgentActor: input.actor.isAgentActor,
                query: run.goal,
              });
              recalledMemories = recalled.memories;
              const text =
                recalled.fencedSummary || 'No relevant authorized memories found.';
              return {
                fencedOutput: text,
                sanitizedOutput: `${recalled.memories.length} memory item(s) recalled`,
                injectionWarning: false,
                inputTokens: 0,
                outputTokens: 0,
                costUsd: 0,
                mcpExecutionId: null,
                subRunId: null,
              };
            }

            if (step.type === 'mcp_tool') {
              if (!step.serverId || !step.toolId || !step.toolQualifiedName) {
                throw new ForbiddenError(
                  `MCP tool step "${step.stepId}" is missing serverId, toolId, or toolQualifiedName`
                );
              }
              const toolOut = await this.toolBridge.executeAuthorizedTool({
                actor: input.actor,
                definition: input.definition,
                runId: run.id,
                stepId: step.stepId,
                serverId: step.serverId,
                toolId: step.toolId,
                toolQualifiedName: step.toolQualifiedName,
                args: step.toolArgs ?? {},
                idempotent: step.idempotent,
                idempotencyKey: stepIdemKey,
                mcpApprovalId: effectiveMcpApprovalId,
                conversationId: run.conversationId,
                signal: stepSignal,
                consumeLinkedApprovals,
                consumeAgentApprovalOnly,
              });
              return {
                fencedOutput: toolOut.fencedOutput,
                sanitizedOutput: toolOut.sanitizedOutput,
                injectionWarning: toolOut.injectionWarning,
                inputTokens: 0,
                outputTokens: 0,
                costUsd: 0,
                mcpExecutionId: toolOut.executionId,
                subRunId: null,
              };
            }

            if (step.type === 'sub_agent') {
              if (!step.delegateAgentSlug) {
                throw new ForbiddenError(
                  `Sub-agent step "${step.stepId}" is missing delegateAgentSlug`
                );
              }
              const delegated = await this.orchestrator.delegateToSubAgent({
                actor: input.actor,
                parentRun: run,
                parentDefinition: input.definition,
                parentUsage: usage,
                targetAgentSlug: step.delegateAgentSlug,
                delegateGoal: step.delegateGoal ?? step.description,
                activeAncestors: input.activeAncestors,
                signal: stepSignal,
                runSubAgent: async (subInput) =>
                  this.startRun({
                    actor: subInput.actor,
                    goal: subInput.goal,
                    agentSlug: subInput.agentSlug,
                    agentDefinitionId: subInput.agentDefinitionId,
                    parentRunId: subInput.parentRunId,
                    rootRunId: subInput.rootRunId,
                    delegationDepth: subInput.delegationDepth,
                    budgetOverrides: subInput.budgets,
                    activeAncestors: subInput.activeAncestors,
                    signal: subInput.signal,
                  }),
              });
              usage.subAgentsSpawned += 1;
              usage.inputTokens += delegated.subRun.usage.inputTokens;
              usage.outputTokens += delegated.subRun.usage.outputTokens;
              usage.totalTokens = usage.inputTokens + usage.outputTokens;
              usage.estimatedCostUsd = Number(
                (usage.estimatedCostUsd + delegated.subRun.usage.estimatedCostUsd).toFixed(6)
              );
              usage.actualCostUsd = Number(
                (usage.actualCostUsd + delegated.subRun.usage.actualCostUsd).toFixed(6)
              );
              usage.totalCostUsd = Number(
                (usage.estimatedCostUsd + usage.actualCostUsd).toFixed(6)
              );
              return {
                fencedOutput: delegated.fencedOutput,
                sanitizedOutput: delegated.subRun.resultSummary ?? '',
                injectionWarning: false,
                inputTokens: delegated.subRun.usage.inputTokens,
                outputTokens: delegated.subRun.usage.outputTokens,
                costUsd: delegated.subRun.usage.totalCostUsd,
                mcpExecutionId: null,
                subRunId: delegated.subRun.id,
              };
            }

            // llm_reasoning / synthesis
            const context = this.memoryBridge.buildBoundedAgentContext({
              systemPrompt:
                input.definition?.systemPrompt ||
                `You are the "${run.agentSlug}" autonomous agent inside SAHAR AI 2.0.`,
              goal: step.prompt ?? run.goal,
              memories: recalledMemories,
              stepOutputs: Array.from(stepOutputs.entries()).map(([id, v]) => ({
                stepId: id,
                title: v.title,
                fencedOutput: v.fencedOutput,
              })),
            });

            if (this.modelCaller) {
              const llmRes = await this.modelCaller.complete({
                messages: context.messages,
                preferredProviderSlug: input.definition?.defaultProviderSlug,
                preferredModelId: input.definition?.defaultModelId,
                userId: input.actor.userId,
                tenantId: run.tenantId,
                sessionId: run.conversationId ?? run.id,
                signal: stepSignal,
                maxOutputTokens: Math.min(2048, run.budgets.maxOutputTokens),
              });
              const ledgerEntry = await this.budgetManager.recordModelUsage({
                tenantId: run.tenantId,
                runId: run.id,
                userId: input.actor.userId,
                providerSlug: llmRes.providerSlug,
                modelId: llmRes.modelId,
                modelEntry: llmRes.modelEntry,
                usage: llmRes.usage,
              });
              usage = this.budgetManager.mergeUsage(usage, ledgerEntry);
              const fenced = fenceUntrustedAgentContent({
                sourceLabel: `model:${llmRes.providerSlug}:${llmRes.modelId}`,
                content: llmRes.text,
              });
              return {
                fencedOutput: fenced.fencedText,
                sanitizedOutput: fenced.sanitizedText,
                injectionWarning: fenced.injectionWarning,
                inputTokens: ledgerEntry.inputTokens,
                outputTokens: ledgerEntry.outputTokens,
                costUsd: (ledgerEntry.actualCostUsd ?? ledgerEntry.estimatedCostUsd ?? 0),
                mcpExecutionId: null,
                subRunId: null,
              };
            }

            if (this.strictMode) {
              throw new ServiceUnavailableError(
                'Agent AI provider router is not configured in staging/production (fail-closed)'
              );
            }

            // Explicit non-strict dev/test placeholder (never used in staging/production)
            const msg = `No LLM provider caller configured for step "${step.title}". Context assembled (${context.promptTokenEstimate} est. tokens).`;
            const fenced = fenceUntrustedAgentContent({
              sourceLabel: `deterministic:${step.stepId}`,
              content: msg,
            });
            return {
              fencedOutput: fenced.fencedText,
              sanitizedOutput: msg,
              injectionWarning: false,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              mcpExecutionId: null,
              subRunId: null,
            };
          },
          {
            idempotent: step.idempotent,
            maxRetries: step.maxRetries,
            timeoutMs: step.timeoutMs,
            parentSignal: leaseAbortController.signal,
            isCancelRequested: () => this.coordinator.isCancelRequested(run.id),
          }
        );

        assertLeaseOwned();

        usage.stepsExecuted += 1;
        usage.elapsedMs = priorElapsedMs + (Date.now() - startWallMs);

        // Hard budget check AFTER step completes
        this.budgetManager.assertWithinRunBudget(run.budgets, usage, {
          pendingStep: false,
          isAutoRun: input.isAutoRun,
        });

        stepOutputs.set(step.stepId, {
          title: step.title,
          fencedOutput: stepRes.result.fencedOutput,
        });
        completedStepIds.add(step.stepId);
        executedIdempotencyKeys.add(stepIdemKey);
        if (step.type === 'synthesis' || step.order === orderedSteps.length - 1) {
          finalSummary = stepRes.result.sanitizedOutput.slice(0, 4000);
        }

        await this.checkpoints.upsertStep({
          runId: run.id,
          tenantId: run.tenantId,
          stepId: step.stepId,
          stepOrder: step.order,
          title: step.title,
          type: step.type,
          status: 'completed',
          idempotent: step.idempotent,
          idempotencyKey: stepIdemKey,
          riskLevel: step.riskLevel,
          requiresApproval: step.requiresApproval,
          approvalId: consumedApprovalId,
          mcpExecutionId: stepRes.result.mcpExecutionId,
          subRunId: stepRes.result.subRunId,
          attemptCount: stepRes.attempts,
          maxRetries: step.maxRetries,
          outputRedacted: stepRes.result.sanitizedOutput.slice(0, 4000),
          injectionWarning: stepRes.result.injectionWarning,
          inputTokens: stepRes.result.inputTokens,
          outputTokens: stepRes.result.outputTokens,
          costUsd: stepRes.result.costUsd,
          finishedAt: new Date(),
        });

        checkpointSeq++;
        await this.checkpoints.saveCheckpoint({
          runId: run.id,
          tenantId: run.tenantId,
          checkpointSeq,
          status: 'running',
          completedStepIds: Array.from(completedStepIds),
          executedIdempotencyKeys: Array.from(executedIdempotencyKeys),
          stateSnapshot: { outputs: Object.fromEntries(stepOutputs.entries()) },
          usageSnapshot: usage,
        });

        await this.auditService.appendRunEvent({
          runId: run.id,
          tenantId: run.tenantId,
          stepId: step.stepId,
          eventType: 'step_completed',
          severity: stepRes.result.injectionWarning ? 'warn' : 'info',
          message: stepRes.result.injectionWarning
            ? `Step "${step.title}" completed with prompt-injection markers fenced`
            : `Step "${step.title}" completed in ${stepRes.attempts} attempt(s)`,
          details: {
            tokens: stepRes.result.inputTokens + stepRes.result.outputTokens,
            costUsd: stepRes.result.costUsd,
          },
        });
      }

      // Fence final completion write if lease was lost during the last step
      assertLeaseOwned();

      // Mandatory post-run audit write (fail-closed)
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.actor.userId,
        actorRole: input.actor.role,
        tenantId: run.tenantId,
        eventType: 'agent.run_completed',
        resourceType: 'agent_run',
        resourceId: run.id,
        outcome: 'allowed',
        requestId: input.actor.requestId,
        details: {
          stepsExecuted: usage.stepsExecuted,
          totalTokens: usage.totalTokens,
          totalCostUsd: usage.totalCostUsd,
        },
      });

      checkpointSeq++;
      await this.checkpoints.saveCheckpoint({
        runId: run.id,
        tenantId: run.tenantId,
        checkpointSeq,
        status: 'completed',
        completedStepIds: Array.from(completedStepIds),
        executedIdempotencyKeys: Array.from(executedIdempotencyKeys),
        stateSnapshot: { outputs: Object.fromEntries(stepOutputs.entries()) },
        usageSnapshot: usage,
      });

      await this.auditService.appendRunEvent({
        runId: run.id,
        tenantId: run.tenantId,
        eventType: 'run_completed',
        message: `Completed ${usage.stepsExecuted} step(s) successfully`,
      });

      await this.coordinator.clearCancel(run.id).catch(() => {});
      return await this.checkpoints.updateRun(run.id, {
        status: 'completed',
        usage,
        resultSummary: finalSummary,
        checkpointSeq,
        leaseOwnerId: null,
        leaseExpiresAt: null,
        finishedAt: new Date(),
      });
    } catch (err) {
      usage.elapsedMs = priorElapsedMs + (Date.now() - startWallMs);
      const safeErr = redactMcpSecrets(err instanceof Error ? err.message : String(err));
      const errorCode = err instanceof AppError ? err.code : 'AGENT_EXECUTION_FAILED';

      if (leaseLost || err instanceof AgentLeaseLostError) {
        // CRITICAL FENCING RULE: do NOT overwrite run status or clear leaseOwnerId
        // because another worker may have already taken ownership of this run.
        const leaseErr =
          err instanceof AgentLeaseLostError
            ? err
            : new AgentLeaseLostError(leaseLostReason ?? safeErr);
        try {
          await this.auditService.appendRunEvent({
            runId: run.id,
            tenantId: run.tenantId,
            eventType: 'lease_lost_fenced',
            severity: 'warn',
            message: leaseErr.message,
            details: { errorCode: 'AGENT_LEASE_LOST', instanceId: this.instanceId },
          });
        } catch {
          // Best-effort event log; still fail closed with AgentLeaseLostError
        }
        throw leaseErr;
      }

      if (preservingAwaitingApproval && !(err instanceof ServiceUnavailableError)) {
        try {
          await this.checkpoints.updateRun(run.id, {
            status: 'awaiting_approval',
            usage,
            errorCode,
            errorMessageRedacted: safeErr,
            leaseOwnerId: null,
            leaseExpiresAt: null,
            finishedAt: null,
          });
          await this.auditService.appendRunEvent({
            runId: run.id,
            tenantId: run.tenantId,
            eventType: 'approval_validation_failed',
            severity: 'warn',
            message: safeErr,
            details: { errorCode },
          });
        } catch {
          // Keep original fail-closed error intact
        }
        throw err;
      }

      const status: AgentRunStatus =
        err instanceof AgentCancelledError
          ? 'cancelled'
          : err instanceof AgentTimeoutError
            ? 'timed_out'
            : err instanceof AgentBudgetExceededError
              ? 'budget_exceeded'
              : err instanceof ServiceUnavailableError
                ? 'audit_failed'
                : 'failed';

      try {
        await this.checkpoints.updateRun(run.id, {
          status,
          usage,
          errorCode,
          errorMessageRedacted: safeErr,
          leaseOwnerId: null,
          leaseExpiresAt: null,
          finishedAt: new Date(),
        });
        await this.auditService.appendRunEvent({
          runId: run.id,
          tenantId: run.tenantId,
          eventType: status,
          severity: 'error',
          message: safeErr,
          details: { errorCode },
        });
      } catch {
        // Keep original fail-closed error intact
      }
      throw err;
    } finally {
      clearInterval(heartbeat);
      if (input.signal) {
        input.signal.removeEventListener('abort', onInputAbort);
      }
      this.activeRunControllers.delete(input.runId);
      this.activeLocalRuns = Math.max(0, this.activeLocalRuns - 1);
      if (!leaseLost) {
        await this.coordinator.releaseLease(lease).catch(() => {});
      }
    }
  }
}

function computeStepIdempotencyKey(runId: string, step: AgentPlanStep): string {
  return computeCanonicalSha256({
    runId,
    stepId: step.stepId,
    type: step.type,
    toolQualifiedName: step.toolQualifiedName ?? null,
    toolArgs: step.toolArgs ?? null,
  });
}
