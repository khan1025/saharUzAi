import crypto from 'node:crypto';
import {
  WORKFLOW_MAX_DURATION_MS,
  WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE,
  type WorkflowCheckpointRecord,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowNodeRunRecord,
  type WorkflowRunEventRecord,
  type WorkflowRunRecord,
  type WorkflowTriggerType,
  type WorkflowVersionRecord,
} from '@sahar-ai/contracts';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentApprovalService } from '../agents/approvals.js';
import type { AgentAuditService } from '../agents/audit.js';
import type { AgentCoordinator, DistributedLease } from '../agents/coordination.js';
import type { AgentCoreRuntime } from '../agents/runtime.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { McpSecureExecutor } from '../mcp/executor.js';
import type { RagService } from '../rag/ragService.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import {
  applySafeMappings,
  evaluateSafeCondition,
  readSafePath,
  renderSafeTemplate,
  resolveArgsTemplate,
} from './conditionEval.js';
import { WORKFLOW_NODE_CATALOG_MAP } from './nodeCatalog.js';
import type { WorkflowActorContext } from './registry.js';
import { computeCheckpointSha256, type WorkflowStore } from './store.js';
import { validateWorkflowDefinition } from './validator.js';

export type WorkflowModelCaller = (input: {
  actor: WorkflowActorContext;
  node: WorkflowNode;
  systemPrompt?: string;
  prompt: string;
  routingMode: 'auto' | 'manual' | 'cost' | 'speed' | 'quality';
  providerSlug?: string;
  modelId?: string;
  signal: AbortSignal;
}) => Promise<{ text: string; providerSlug?: string; modelId?: string; costUsd: number }>;

export type WorkflowAgentCaller = (input: {
  actor: WorkflowActorContext;
  node: WorkflowNode;
  goal: string;
  agentDefinitionId?: string;
  budgetUsdCap?: number;
  idempotencyKey: string;
  signal: AbortSignal;
}) => Promise<{ agentRunId: string; status: string; output: Record<string, unknown>; costUsd: number }>;

export type WorkflowMcpCaller = (input: {
  actor: WorkflowActorContext;
  node: WorkflowNode;
  serverId: string;
  toolId: string;
  args: Record<string, unknown>;
  idempotencyKey: string;
  signal: AbortSignal;
}) => Promise<{ executionId: string; output: Record<string, unknown>; costUsd?: number }>;

export interface WorkflowRunDetail {
  replayed?: boolean;
  run: WorkflowRunRecord;
  nodeRuns: WorkflowNodeRunRecord[];
  checkpoints: WorkflowCheckpointRecord[];
  events: WorkflowRunEventRecord[];
}

export class WorkflowExecutorService {
  private readonly store: WorkflowStore;
  private readonly coordinator: AgentCoordinator;
  private readonly approvals: AgentApprovalService;
  private readonly auditService: AgentAuditService;
  private readonly mcpExecutor?: McpSecureExecutor;
  private readonly agentRuntime?: AgentCoreRuntime;
  private readonly ragService?: RagService;
  private readonly modelRouter?: ModelRouterService;
  private readonly usageTracker?: UsageTrackerService;
  private readonly customModelCaller?: WorkflowModelCaller;
  private readonly customAgentCaller?: WorkflowAgentCaller;
  private readonly customMcpCaller?: WorkflowMcpCaller;
  private readonly leaseTtlMs: number;
  private readonly maxConcurrentPerTenant: number;
  private readonly triggersFlagEnabled: () => boolean;
  private readonly workerId: string;

  constructor(deps: {
    store: WorkflowStore;
    coordinator: AgentCoordinator;
    approvals: AgentApprovalService;
    auditService: AgentAuditService;
    mcpExecutor?: McpSecureExecutor;
    agentRuntime?: AgentCoreRuntime;
    ragService?: RagService;
    modelRouter?: ModelRouterService;
    usageTracker?: UsageTrackerService;
    modelCaller?: WorkflowModelCaller;
    agentCaller?: WorkflowAgentCaller;
    mcpCaller?: WorkflowMcpCaller;
    leaseTtlMs?: number;
    maxConcurrentPerTenant?: number;
    triggersFlagEnabled: () => boolean;
  }) {
    this.store = deps.store;
    this.coordinator = deps.coordinator;
    this.approvals = deps.approvals;
    this.auditService = deps.auditService;
    this.mcpExecutor = deps.mcpExecutor;
    this.agentRuntime = deps.agentRuntime;
    this.ragService = deps.ragService;
    this.modelRouter = deps.modelRouter;
    this.usageTracker = deps.usageTracker;
    this.customModelCaller = deps.modelCaller;
    this.customAgentCaller = deps.agentCaller;
    this.customMcpCaller = deps.mcpCaller;
    this.leaseTtlMs = deps.leaseTtlMs ?? 30_000;
    this.maxConcurrentPerTenant = deps.maxConcurrentPerTenant ?? 5;
    this.triggersFlagEnabled = deps.triggersFlagEnabled;
    this.workerId = `wf-worker-${crypto.randomUUID().slice(0, 8)}`;
  }

  public async getRunDetail(actor: WorkflowActorContext, runId: string): Promise<WorkflowRunDetail> {
    const run = await this.store.getRun(actor.tenantId, runId);
    const nodeRuns = await this.store.listNodeRuns(actor.tenantId, runId);
    const latestCp = await this.store.getLatestCheckpoint(actor.tenantId, runId);
    const events = await this.store.listEvents(actor.tenantId, runId);
    return {
      run,
      nodeRuns,
      checkpoints: latestCp ? [latestCp] : [],
      events,
    };
  }

  public async startRun(
    actor: WorkflowActorContext,
    input: {
      workflowId: string;
      versionId?: string;
      idempotencyKey: string;
      inputJson?: Record<string, unknown>;
      triggerType?: WorkflowTriggerType;
      triggerEventId?: string | null;
      budgetUsdCap?: number | null;
      maxDurationMs?: number;
    }
  ): Promise<WorkflowRunDetail> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors may not directly launch workflows');
    }
    const idempotencyKey = input.idempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length < 4 || idempotencyKey.length > 128) {
      throw new ValidationError('Idempotency-Key header (4-128 characters) is required to run a workflow');
    }

    const triggerType: WorkflowTriggerType = input.triggerType ?? 'manual';
    if (triggerType !== 'manual' && !this.triggersFlagEnabled()) {
      throw new ServiceUnavailableError(
        'Non-manual workflow triggers are disabled (WORKFLOW_TRIGGERS_ENABLED=false)'
      );
    }

    const workflow = await this.store.getWorkflow(actor.tenantId, input.workflowId);
    if (workflow.archivedAt) {
      throw new ConflictError('Archived workflow cannot be executed');
    }
    const targetVersionId = input.versionId ?? workflow.activeVersionId;
    if (!targetVersionId) {
      throw new ConflictError('Workflow has no published version to execute');
    }
    const version = await this.store.getVersion(actor.tenantId, targetVersionId);
    if (version.workflowId !== workflow.id) {
      throw new ValidationError('Workflow version does not belong to specified workflow');
    }
    if (version.status !== 'published') {
      throw new ConflictError(
        `Only immutable published workflow versions can be executed (current: "${version.status}")`
      );
    }

    // Re-check idempotency BEFORE creating a new run
    const sanitizedInput = (input.inputJson ?? {}) as Record<string, unknown>;
    const existing = await this.store.findRunByIdempotencyKey(actor.tenantId, idempotencyKey);
    if (existing) {
      const sameWorkflow = existing.workflowId === workflow.id;
      const sameVersion = existing.workflowVersionId === version.id;
      const sameInput =
        computeCanonicalSha256(existing.inputJson) ===
        computeCanonicalSha256(redactMcpSecrets(sanitizedInput));
      if (!sameWorkflow || !sameVersion || !sameInput) {
        throw new ConflictError(
          'Idempotency-Key was already used with a different workflow, version, or input payload'
        );
      }
      const detail = await this.getRunDetail(actor, existing.id);
      return { ...detail, replayed: true };
    }

    const maxDurationMs = Math.min(
      Math.max(1_000, input.maxDurationMs ?? WORKFLOW_MAX_DURATION_MS),
      WORKFLOW_MAX_DURATION_MS
    );

    const run = await this.store.createRun({
      tenantId: actor.tenantId,
      workflowId: workflow.id,
      workflowVersionId: version.id,
      workflowVersionNumber: version.versionNumber,
      definitionSha256: version.definitionSha256,
      triggerType,
      triggerEventId: input.triggerEventId ?? null,
      idempotencyKey,
      initiatedByUserId: actor.userId,
      initiatedByRole: actor.role,
      inputJson: sanitizedInput,
      maxDurationMs,
      budgetUsdCap: input.budgetUsdCap ?? null,
    });

    await this.store.appendEvent({
      tenantId: actor.tenantId,
      workflowRunId: run.id,
      eventType: 'workflow.run_created',
      actorType: 'human',
      actorId: actor.userId,
      requestId: actor.requestId,
      payload: {
        workflowId: workflow.id,
        workflowVersionId: version.id,
        versionNumber: version.versionNumber,
        definitionSha256: version.definitionSha256,
        triggerType,
      },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.run_started',
      resourceType: 'workflow_run',
      resourceId: run.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        workflowId: workflow.id,
        workflowVersionId: version.id,
        definitionSha256: version.definitionSha256,
      },
    });

    await this.executeLoop(actor, workflow.slug, workflow.requiresApprovalForWrites, version, run.id);
    return this.getRunDetail(actor, run.id);
  }

  public async cancelRun(
    actor: WorkflowActorContext,
    runId: string
  ): Promise<WorkflowRunDetail> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors may not cancel workflow runs');
    }
    const run = await this.store.getRun(actor.tenantId, runId);
    if (['completed', 'failed', 'cancelled', 'timeout'].includes(run.status)) {
      throw new ConflictError(`Workflow run is already terminal ("${run.status}")`);
    }
    await this.coordinator.requestCancel(run.id);
    await this.store.updateRun(actor.tenantId, run.id, {
      cancelRequested: true,
      ...(run.status === 'queued' || run.status === 'awaiting_approval'
        ? {
            status: 'cancelled',
            pendingApprovalRequestId: null,
            completedAt: new Date().toISOString(),
            leaseOwner: null,
            leaseExpiresAt: null,
          }
        : {}),
    });
    await this.store.appendEvent({
      tenantId: actor.tenantId,
      workflowRunId: run.id,
      eventType: 'workflow.cancel_requested',
      actorType: 'human',
      actorId: actor.userId,
      requestId: actor.requestId,
      payload: { previousStatus: run.status },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.run_cancelled',
      resourceType: 'workflow_run',
      resourceId: run.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { previousStatus: run.status },
    });
    return this.getRunDetail(actor, run.id);
  }

  public async resumeRun(
    actor: WorkflowActorContext,
    runId: string
  ): Promise<WorkflowRunDetail> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors may not resume paused workflow runs');
    }
    const run = await this.store.getRun(actor.tenantId, runId);
    if (run.status !== 'awaiting_approval') {
      throw new ConflictError(`Workflow run is not awaiting approval (status: "${run.status}")`);
    }
    if (!run.pendingApprovalRequestId) {
      throw new ConflictError('Workflow run has no linked pending approval request');
    }

    const approval = await this.approvals.getApproval(run.pendingApprovalRequestId, actor.tenantId);
    if (approval.status === 'rejected') {
      await this.failRunClosed(
        actor.tenantId,
        run.id,
        'APPROVAL_REJECTED',
        'Human reviewer rejected the required approval gate',
        null
      );
      return this.getRunDetail(actor, run.id);
    }
    if (approval.status === 'expired' || Date.parse(approval.expiresAt) <= Date.now()) {
      await this.failRunClosed(
        actor.tenantId,
        run.id,
        'APPROVAL_EXPIRED',
        'Human approval request expired before execution resumed',
        null
      );
      return this.getRunDetail(actor, run.id);
    }
    if (approval.status !== 'approved' || !approval.decidedByUserId) {
      throw new ConflictError(
        `Approval "${approval.id}" is still "${approval.status}" and must be human-approved before resuming`
      );
    }

    const approvalNodeId = approval.stepId ?? run.currentNodeId;
    if (!approvalNodeId) {
      throw new ConflictError('Approval gate node ID missing from paused workflow run');
    }

    const expectedPayload = {
      workflowRunId: run.id,
      workflowId: run.workflowId,
      nodeId: approvalNodeId,
      definitionSha256: run.definitionSha256,
    };
    const expectedSha = computeCanonicalSha256(expectedPayload);

    // Atomically verify & consume the human approval (strictly single-use!)
    const consumed = await this.approvals.verifyAndConsumeApproval({
      approvalId: approval.id,
      tenantId: actor.tenantId,
      runId: run.id,
      stepId: approvalNodeId,
      idempotencyKey: `${run.id}:${approvalNodeId}`,
      expectedArgsSha256: expectedSha,
    });

    const workflow = await this.store.getWorkflow(actor.tenantId, run.workflowId);
    const version = await this.store.getVersion(actor.tenantId, run.workflowVersionId);

    // Record completion of the approval gate node and append checkpoint before resuming
    const cp = await this.loadAndVerifyCheckpoint(actor.tenantId, run.id);
    const completedIds = new Set(cp.completedNodeIds);
    const skippedIds = new Set(cp.skippedNodeIds);
    const nodeOutputs = { ...cp.nodeOutputsRedactedJson };
    completedIds.add(approvalNodeId);
    nodeOutputs[approvalNodeId] = {
      approved: true,
      approvalId: consumed.id,
      decidedByUserId: consumed.decidedByUserId,
      decidedAt: consumed.decidedAt,
      consumedAt: consumed.consumedAt,
    };

    const existingNodeRuns = await this.store.listNodeRuns(actor.tenantId, run.id);
    const gateNodeRun = [...existingNodeRuns]
      .reverse()
      .find((nr) => nr.nodeId === approvalNodeId && nr.status === 'awaiting_approval');
    if (gateNodeRun) {
      await this.store.updateNodeRun(actor.tenantId, gateNodeRun.id, {
        status: 'completed',
        linkedApprovalRequestId: consumed.id,
        outputRedactedJson: nodeOutputs[approvalNodeId],
        completedAt: new Date().toISOString(),
      });
    }

    await this.store.appendCheckpoint({
      tenantId: actor.tenantId,
      workflowRunId: run.id,
      completedNodeIds: [...completedIds],
      skippedNodeIds: [...skippedIds],
      pendingNodeId: null,
      nodeOutputsRedactedJson: nodeOutputs,
    });
    await this.store.updateRun(actor.tenantId, run.id, {
      status: 'running',
      pendingApprovalRequestId: null,
      currentNodeId: null,
    });
    await this.store.appendEvent({
      tenantId: actor.tenantId,
      workflowRunId: run.id,
      nodeRunId: gateNodeRun?.id ?? null,
      eventType: 'workflow.approval_consumed_resumed',
      actorType: 'human',
      actorId: actor.userId,
      requestId: actor.requestId,
      payload: {
        approvalId: consumed.id,
        decidedByUserId: consumed.decidedByUserId,
        nodeId: approvalNodeId,
      },
    });

    await this.executeLoop(actor, workflow.slug, workflow.requiresApprovalForWrites, version, run.id);
    return this.getRunDetail(actor, run.id);
  }

  public async recoverStaleRun(
    actor: WorkflowActorContext,
    runId: string
  ): Promise<WorkflowRunDetail> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors may not trigger workflow recovery');
    }
    const run = await this.store.getRun(actor.tenantId, runId);
    if (run.status !== 'running' && run.status !== 'queued') {
      throw new ConflictError(`Workflow run is not recoverable from status "${run.status}"`);
    }
    if (
      run.status === 'running' &&
      run.leaseExpiresAt &&
      Date.parse(run.leaseExpiresAt) > Date.now()
    ) {
      throw new ConflictError('Workflow run still holds an active lease and cannot be stolen');
    }
    const workflow = await this.store.getWorkflow(actor.tenantId, run.workflowId);
    const version = await this.store.getVersion(actor.tenantId, run.workflowVersionId);
    await this.store.appendEvent({
      tenantId: actor.tenantId,
      workflowRunId: run.id,
      eventType: 'workflow.recovery_started',
      actorType: 'system',
      actorId: actor.userId,
      requestId: actor.requestId,
      payload: { previousLeaseOwner: run.leaseOwner },
    });
    await this.executeLoop(actor, workflow.slug, workflow.requiresApprovalForWrites, version, run.id);
    return this.getRunDetail(actor, run.id);
  }

  /**
   * Inverted callback hook invoked by HITL Workspace (L3) when a human decides an approval.
   * Never auto-resumes with synthetic agent identity — records rejection failure immediately
   * and logs approval receipt so a human/worker resumes explicitly.
   */
  public async handleApprovalDecided(event: {
    item: { id: string; tenantId: string; sourceType: string; stepId: string | null };
    decision: 'approved' | 'rejected';
    decidedByUserId: string;
    requestId?: string | null;
  }): Promise<void> {
    if (event.item.sourceType !== 'workflow') return;
    const run = await this.store.findRunByPendingApproval(event.item.tenantId, event.item.id);
    if (!run || run.status !== 'awaiting_approval') return;
    if (event.decision === 'rejected') {
      await this.failRunClosed(
        event.item.tenantId,
        run.id,
        'APPROVAL_REJECTED',
        'Human reviewer rejected the workflow approval gate',
        event.item.stepId
      );
      return;
    }
    await this.store.appendEvent({
      tenantId: event.item.tenantId,
      workflowRunId: run.id,
      eventType: 'workflow.approval_granted_ready_to_resume',
      actorType: 'human',
      actorId: event.decidedByUserId,
      requestId: event.requestId,
      payload: { approvalId: event.item.id, stepId: event.item.stepId },
    });
  }

  // --------------------------------------------------------------------------
  // Core DAG Execution Loop
  // --------------------------------------------------------------------------

  private async loadAndVerifyCheckpoint(tenantId: string, runId: string): Promise<{
    completedNodeIds: string[];
    skippedNodeIds: string[];
    pendingNodeId: string | null;
    nodeOutputsRedactedJson: Record<string, Record<string, unknown>>;
  }> {
    const latest = await this.store.getLatestCheckpoint(tenantId, runId);
    if (!latest) {
      return {
        completedNodeIds: [],
        skippedNodeIds: [],
        pendingNodeId: null,
        nodeOutputsRedactedJson: {},
      };
    }
    const recomputed = computeCheckpointSha256({
      workflowRunId: latest.workflowRunId,
      sequenceNumber: latest.sequenceNumber,
      completedNodeIds: latest.completedNodeIds,
      skippedNodeIds: latest.skippedNodeIds,
      pendingNodeId: latest.pendingNodeId,
      nodeOutputsRedactedJson: latest.nodeOutputsRedactedJson,
    });
    if (recomputed !== latest.checkpointSha256) {
      throw new ConflictError(
        `Checkpoint integrity verification failed (SHA-256 mismatch at seq=${latest.sequenceNumber}); refusing to resume`
      );
    }
    return {
      completedNodeIds: [...latest.completedNodeIds],
      skippedNodeIds: [...latest.skippedNodeIds],
      pendingNodeId: latest.pendingNodeId,
      nodeOutputsRedactedJson: structuredClone(latest.nodeOutputsRedactedJson),
    };
  }

  private async failRunClosed(
    tenantId: string,
    runId: string,
    errorCode: string,
    errorMessage: string,
    nodeId: string | null
  ): Promise<void> {
    const safeMsg = String(redactMcpSecrets(errorMessage)).slice(0, 500);
    await this.store.updateRun(tenantId, runId, {
      status: errorCode === 'WORKFLOW_TIMEOUT' ? 'timeout' : 'failed',
      errorCode,
      errorMessageRedacted: safeMsg,
      pendingApprovalRequestId: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      completedAt: new Date().toISOString(),
    });
    await this.store.appendEvent({
      tenantId,
      workflowRunId: runId,
      eventType: errorCode === 'WORKFLOW_TIMEOUT' ? 'workflow.timeout' : 'workflow.failed',
      actorType: 'system',
      payload: { errorCode, errorMessage: safeMsg, nodeId },
    });
  }

  private async executeLoop(
    actor: WorkflowActorContext,
    workflowSlug: string,
    requiresApprovalForWrites: boolean,
    version: WorkflowVersionRecord,
    runId: string
  ): Promise<void> {
    const leaseKey = `workflow_run:${runId}`;
    const slotBucket = `workflow_tenant:${actor.tenantId}`;
    let lease: DistributedLease | null = null;
    let slotAcquired = false;

    try {
      lease = await this.coordinator.acquireLease(leaseKey, this.leaseTtlMs);
      if (!lease) {
        throw new ConflictError('Workflow run is already locked by another active worker');
      }
      slotAcquired = await this.coordinator.acquireConcurrencySlot(
        slotBucket,
        this.maxConcurrentPerTenant,
        this.leaseTtlMs
      );
      if (!slotAcquired) {
        throw new ServiceUnavailableError('Tenant workflow concurrency limit reached; retry shortly');
      }

      // Verify checkpoint SHA-256 BEFORE doing any work
      let cp: {
        completedNodeIds: string[];
        skippedNodeIds: string[];
        pendingNodeId: string | null;
        nodeOutputsRedactedJson: Record<string, Record<string, unknown>>;
      };
      try {
        cp = await this.loadAndVerifyCheckpoint(actor.tenantId, runId);
      } catch (err) {
        await this.failRunClosed(
          actor.tenantId,
          runId,
          'CHECKPOINT_TAMPERED',
          err instanceof Error ? err.message : 'Checkpoint hash mismatch',
          null
        );
        return;
      }

      const run = await this.store.getRun(actor.tenantId, runId);
      const def = version.definitionJson;
      const validation = validateWorkflowDefinition(def, { requiresApprovalForWrites });
      if (!validation.valid) {
        await this.failRunClosed(
          actor.tenantId,
          runId,
          'INVALID_DEFINITION',
          validation.errors[0]?.message ?? 'Published definition failed runtime validation',
          validation.errors[0]?.nodeId ?? null
        );
        return;
      }

      const startedAtIso = run.startedAt ?? new Date().toISOString();
      const deadlineMs = Date.parse(startedAtIso) + run.maxDurationMs;
      let totalCostUsd = run.costUsdTotal;

      await this.store.updateRun(actor.tenantId, runId, {
        status: 'running',
        startedAt: startedAtIso,
        leaseOwner: this.workerId,
        leaseExpiresAt: new Date(Date.now() + this.leaseTtlMs).toISOString(),
      });

      const nodeMap = new Map<string, WorkflowNode>(def.nodes.map((n) => [n.id, n]));
      const incoming = new Map<string, WorkflowEdge[]>();
      const outgoing = new Map<string, WorkflowEdge[]>();
      for (const n of def.nodes) {
        incoming.set(n.id, []);
        outgoing.set(n.id, []);
      }
      for (const e of def.edges) {
        incoming.get(e.target)?.push(e);
        outgoing.get(e.source)?.push(e);
      }

      const completed = new Set<string>(cp.completedNodeIds);
      const skipped = new Set<string>(cp.skippedNodeIds);
      const outputs: Record<string, Record<string, unknown>> = { ...cp.nodeOutputsRedactedJson };
      const activeEdges = new Set<string>();
      const activeEdgeKeys = (e: WorkflowEdge) => e.id;

      // Reconstruct active outgoing edges from completed branching nodes on resume
      for (const cid of completed) {
        const node = nodeMap.get(cid);
        if (!node) continue;
        const out = outgoing.get(cid) ?? [];
        const nodeOut = outputs[cid] ?? {};
        if (node.type === 'condition') {
          const branch = Boolean(nodeOut.result) ? 'true' : 'false';
          for (const e of out) {
            if ((e.condition ?? e.label ?? '').toLowerCase() === branch) activeEdges.add(activeEdgeKeys(e));
          }
        } else if (node.type === 'switch') {
          const chosen = String(nodeOut.selectedBranch ?? 'default').toLowerCase();
          for (const e of out) {
            if ((e.condition ?? e.label ?? '').toLowerCase() === chosen) activeEdges.add(activeEdgeKeys(e));
          }
        } else {
          for (const e of out) activeEdges.add(activeEdgeKeys(e));
        }
      }

      let finalOutput: Record<string, unknown> = run.outputJson ?? {};

      for (const nodeId of validation.stats.topologicalOrder) {
        // Duplicate step prevention: skip nodes already completed/skipped in verified checkpoint
        if (completed.has(nodeId) || skipped.has(nodeId)) {
          continue;
        }

        const node = nodeMap.get(nodeId)!;
        const inEdges = incoming.get(nodeId) ?? [];

        // Skip node if all incoming edges come from inactive/skipped branches
        if (node.type !== 'trigger' && inEdges.length > 0) {
          const hasActiveEdge = inEdges.some((e) => activeEdges.has(activeEdgeKeys(e)));
          if (!hasActiveEdge) {
            skipped.add(nodeId);
            await this.store.createNodeRun({
              tenantId: actor.tenantId,
              workflowRunId: runId,
              nodeId,
              nodeType: node.type,
              attempt: 1,
              status: 'skipped',
              startedAt: new Date().toISOString(),
            });
            await this.store.appendCheckpoint({
              tenantId: actor.tenantId,
              workflowRunId: runId,
              completedNodeIds: [...completed],
              skippedNodeIds: [...skipped],
              pendingNodeId: null,
              nodeOutputsRedactedJson: outputs,
            });
            continue;
          }
        }

        // 1. Check cooperative cancellation BEFORE node execution
        const freshRun = await this.store.getRun(actor.tenantId, runId);
        const cancelFlag =
          freshRun.cancelRequested || (await this.coordinator.isCancelRequested(runId));
        if (cancelFlag) {
          await this.store.updateRun(actor.tenantId, runId, {
            status: 'cancelled',
            cancelRequested: true,
            leaseOwner: null,
            leaseExpiresAt: null,
            completedAt: new Date().toISOString(),
          });
          await this.store.appendEvent({
            tenantId: actor.tenantId,
            workflowRunId: runId,
            eventType: 'workflow.cancelled',
            actorType: 'system',
            payload: { stoppedBeforeNodeId: nodeId },
          });
          return;
        }

        // 2. Check lease ownership renewal BEFORE node execution (abort on lease loss!)
        const renewed = await this.coordinator.renewLease(lease, this.leaseTtlMs);
        if (!renewed) {
          await this.failRunClosed(
            actor.tenantId,
            runId,
            'LEASE_LOST',
            'Worker lost distributed execution lease; aborting to prevent duplicate step execution',
            nodeId
          );
          return;
        }

        // 3. Check overall workflow duration deadline
        if (Date.now() >= deadlineMs) {
          await this.failRunClosed(
            actor.tenantId,
            runId,
            'WORKFLOW_TIMEOUT',
            `Workflow exceeded maximum duration of ${run.maxDurationMs}ms`,
            nodeId
          );
          return;
        }

        // 4. Hard budget cap check BEFORE node execution
        const estCost = Number(node.config?.estimatedCostUsd ?? 0);
        if (run.budgetUsdCap !== null && totalCostUsd + estCost > run.budgetUsdCap) {
          await this.failRunClosed(
            actor.tenantId,
            runId,
            'BUDGET_EXCEEDED',
            `Workflow budget cap ($${run.budgetUsdCap.toFixed(4)}) would be exceeded before node "${nodeId}"`,
            nodeId
          );
          return;
        }

        await this.store.updateRun(actor.tenantId, runId, {
          currentNodeId: nodeId,
          leaseExpiresAt: new Date(Date.now() + this.leaseTtlMs).toISOString(),
        });

        const context: Record<string, unknown> = {
          input: run.inputJson,
          nodes: outputs,
        };

        // 5. Special handling: human_approval pauses execution and persists pending approval
        if (node.type === 'human_approval') {
          const approvalPayload = {
            workflowRunId: run.id,
            workflowId: run.workflowId,
            nodeId: node.id,
            definitionSha256: run.definitionSha256,
          };
          const approval = await this.approvals.requestApproval({
            tenantId: actor.tenantId,
            agentRunId: null,
            sourceType: 'workflow',
            sourceRefId: run.id,
            stepId: node.id,
            requestedByUserId: actor.userId,
            requestedByRole: actor.role,
            actionType: 'automation',
            targetRef: `workflow:${workflowSlug}:${node.id}`,
            payload: approvalPayload,
            idempotencyKey: `${run.id}:${node.id}`,
            riskLevel: node.config.approvalRiskLevel ?? 'high',
            requestId: actor.requestId,
          });
          const nr = await this.store.createNodeRun({
            tenantId: actor.tenantId,
            workflowRunId: runId,
            nodeId: node.id,
            nodeType: node.type,
            attempt: 1,
            status: 'awaiting_approval',
            inputRedactedJson: approvalPayload,
            startedAt: new Date().toISOString(),
          });
          await this.store.updateNodeRun(actor.tenantId, nr.id, {
            linkedApprovalRequestId: approval.id,
          });
          await this.store.appendCheckpoint({
            tenantId: actor.tenantId,
            workflowRunId: runId,
            completedNodeIds: [...completed],
            skippedNodeIds: [...skipped],
            pendingNodeId: node.id,
            nodeOutputsRedactedJson: outputs,
          });
          await this.store.updateRun(actor.tenantId, runId, {
            status: 'awaiting_approval',
            currentNodeId: node.id,
            pendingApprovalRequestId: approval.id,
            leaseOwner: null,
            leaseExpiresAt: null,
          });
          await this.store.appendEvent({
            tenantId: actor.tenantId,
            workflowRunId: runId,
            nodeRunId: nr.id,
            eventType: 'workflow.awaiting_approval',
            actorType: 'workflow',
            payload: { nodeId: node.id, approvalId: approval.id },
          });
          return;
        }

        // 6. Defense-in-depth runtime check for write/destructive MCP nodes
        if (node.type === 'mcp_tool' && requiresApprovalForWrites) {
          const cls = node.config.toolClassification ?? 'write';
          if (cls === 'write' || cls === 'destructive') {
            const hasCompletedApproval = [...completed].some(
              (cid) => nodeMap.get(cid)?.type === 'human_approval'
            );
            if (!hasCompletedApproval) {
              await this.failRunClosed(
                actor.tenantId,
                runId,
                'MISSING_APPROVAL_GATE',
                `Write/destructive MCP node "${node.id}" cannot execute without a completed human approval gate`,
                node.id
              );
              return;
            }
          }
        }

        // 7. Determine retry allowance: strictly 0 for non-idempotent / write nodes
        const catalog = WORKFLOW_NODE_CATALOG_MAP.get(node.type)!;
        const isWriteMcp =
          node.type === 'mcp_tool' && (node.config.toolClassification ?? 'write') !== 'read';
        const isIdempotent = Boolean(node.idempotent ?? node.config.idempotent ?? false);
        const allowRetry = catalog.supportsRetry && isIdempotent && !isWriteMcp;
        const maxAttempts = allowRetry
          ? 1 + Math.min(Math.max(0, node.maxRetries ?? 0), WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE)
          : 1;
        const nodeTimeoutMs = Math.min(
          Math.max(100, node.timeoutMs ?? catalog.defaultTimeoutMs),
          run.maxDurationMs
        );

        let lastErr: Error | null = null;
        let nodeOutput: Record<string, unknown> | null = null;
        let nodeCostUsd = 0;
        let linkedAgentRunId: string | null = null;
        let linkedMcpExecutionId: string | null = null;
        let chosenBranch: string | null = null;
        let timedOut = false;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const t0 = Date.now();
          const nr = await this.store.createNodeRun({
            tenantId: actor.tenantId,
            workflowRunId: runId,
            nodeId: node.id,
            nodeType: node.type,
            attempt,
            status: 'running',
            inputRedactedJson: redactMcpSecrets(context.input) as Record<string, unknown>,
            startedAt: new Date().toISOString(),
          });

          const ac = new AbortController();
          const timer = setTimeout(() => {
            ac.abort(new Error(`Node "${node.id}" timed out after ${nodeTimeoutMs}ms`));
          }, nodeTimeoutMs);

          try {
            const execResult = await this.executeSingleNode({
              actor,
              run,
              node,
              context,
              signal: ac.signal,
            });
            clearTimeout(timer);
            nodeOutput = execResult.output;
            nodeCostUsd = execResult.costUsd;
            linkedAgentRunId = execResult.linkedAgentRunId ?? null;
            linkedMcpExecutionId = execResult.linkedMcpExecutionId ?? null;
            chosenBranch = execResult.chosenBranch ?? null;
            lastErr = null;

            await this.store.updateNodeRun(actor.tenantId, nr.id, {
              status: 'completed',
              outputRedactedJson: nodeOutput,
              linkedAgentRunId,
              linkedMcpExecutionId,
              costUsd: nodeCostUsd,
              latencyMs: Date.now() - t0,
              completedAt: new Date().toISOString(),
            });
            await this.store.appendEvent({
              tenantId: actor.tenantId,
              workflowRunId: runId,
              nodeRunId: nr.id,
              eventType: 'workflow.node_completed',
              actorType: 'workflow',
              payload: { nodeId: node.id, nodeType: node.type, attempt, costUsd: nodeCostUsd },
            });
            break;
          } catch (err) {
            clearTimeout(timer);
            const isAbort = ac.signal.aborted;
            timedOut = isAbort;
            lastErr = err instanceof Error ? err : new Error(String(err));
            const safeErr = String(redactMcpSecrets(lastErr.message)).slice(0, 500);
            await this.store.updateNodeRun(actor.tenantId, nr.id, {
              status: isAbort ? 'timeout' : 'failed',
              errorCode: isAbort ? 'NODE_TIMEOUT' : 'NODE_ERROR',
              errorMessageRedacted: safeErr,
              latencyMs: Date.now() - t0,
              completedAt: new Date().toISOString(),
            });
            await this.store.appendEvent({
              tenantId: actor.tenantId,
              workflowRunId: runId,
              nodeRunId: nr.id,
              eventType: isAbort ? 'workflow.node_timeout' : 'workflow.node_failed',
              actorType: 'workflow',
              payload: { nodeId: node.id, attempt, maxAttempts, error: safeErr },
            });
            if (isAbort || attempt >= maxAttempts) break;
          }
        }

        if (lastErr !== null || nodeOutput === null) {
          if (node.onError === 'continue_with_error' && !isWriteMcp && !timedOut) {
            nodeOutput = { error: String(redactMcpSecrets(lastErr?.message ?? 'Unknown error')) };
          } else {
            await this.failRunClosed(
              actor.tenantId,
              runId,
              timedOut ? 'WORKFLOW_TIMEOUT' : 'NODE_EXECUTION_FAILED',
              lastErr?.message ?? `Node "${node.id}" failed`,
              node.id
            );
            return;
          }
        }

        totalCostUsd += nodeCostUsd;
        outputs[node.id] = nodeOutput;
        completed.add(node.id);
        if (node.type === 'end') {
          finalOutput = nodeOutput;
        }

        // Activate outgoing edges based on branch decision
        const outEdges = outgoing.get(node.id) ?? [];
        if (node.type === 'condition' && chosenBranch) {
          for (const e of outEdges) {
            if ((e.condition ?? e.label ?? '').toLowerCase() === chosenBranch.toLowerCase()) {
              activeEdges.add(activeEdgeKeys(e));
            }
          }
        } else if (node.type === 'switch' && chosenBranch) {
          for (const e of outEdges) {
            if ((e.condition ?? e.label ?? '').toLowerCase() === chosenBranch.toLowerCase()) {
              activeEdges.add(activeEdgeKeys(e));
            }
          }
        } else {
          for (const e of outEdges) activeEdges.add(activeEdgeKeys(e));
        }

        // Persist updated cost & checkpoint after EVERY completed node
        await this.store.updateRun(actor.tenantId, runId, { costUsdTotal: totalCostUsd });
        await this.store.appendCheckpoint({
          tenantId: actor.tenantId,
          workflowRunId: runId,
          completedNodeIds: [...completed],
          skippedNodeIds: [...skipped],
          pendingNodeId: null,
          nodeOutputsRedactedJson: outputs,
        });
      }

      await this.store.updateRun(actor.tenantId, runId, {
        status: 'completed',
        outputJson: finalOutput,
        costUsdTotal: totalCostUsd,
        currentNodeId: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        completedAt: new Date().toISOString(),
      });
      await this.store.appendEvent({
        tenantId: actor.tenantId,
        workflowRunId: runId,
        eventType: 'workflow.completed',
        actorType: 'workflow',
        payload: { costUsdTotal: totalCostUsd, completedCount: completed.size, skippedCount: skipped.size },
      });
    } finally {
      if (slotAcquired) await this.coordinator.releaseConcurrencySlot(slotBucket);
      if (lease) await this.coordinator.releaseLease(lease);
    }
  }

  private async executeSingleNode(input: {
    actor: WorkflowActorContext;
    run: WorkflowRunRecord;
    node: WorkflowNode;
    context: Record<string, unknown>;
    signal: AbortSignal;
  }): Promise<{
    output: Record<string, unknown>;
    costUsd: number;
    linkedAgentRunId?: string | null;
    linkedMcpExecutionId?: string | null;
    chosenBranch?: string | null;
  }> {
    const { actor, run, node, context, signal } = input;
    const checkAbort = () => {
      if (signal.aborted) {
        throw signal.reason instanceof Error ? signal.reason : new Error('Node execution aborted');
      }
    };
    checkAbort();

    switch (node.type) {
      case 'trigger':
        return { output: { triggerType: run.triggerType, input: run.inputJson }, costUsd: 0 };

      case 'condition': {
        const result = node.config.expression
          ? evaluateSafeCondition(node.config.expression, context)
          : false;
        return {
          output: { result, branch: result ? 'true' : 'false' },
          costUsd: 0,
          chosenBranch: result ? 'true' : 'false',
        };
      }

      case 'switch': {
        const val = String(readSafePath(context, node.config.switchPath ?? '') ?? '');
        const match = (node.config.cases ?? []).find((c) => c.value === val);
        const branch = match?.edgeLabel ?? node.config.defaultEdgeLabel ?? 'default';
        return {
          output: { matchedValue: val, selectedBranch: branch },
          costUsd: 0,
          chosenBranch: branch,
        };
      }

      case 'parallel_join':
        return { output: { joined: true }, costUsd: 0 };

      case 'transform_template': {
        const out = applySafeMappings(node.config.mappings ?? [], context);
        return { output: out, costUsd: 0 };
      }

      case 'notify_internal': {
        const message = renderSafeTemplate(node.config.messageTemplate ?? '', context);
        await this.auditService.recordMandatoryAudit({
          actorUserId: actor.userId,
          actorRole: actor.role,
          tenantId: actor.tenantId,
          eventType: 'workflow.internal_notification',
          resourceType: 'workflow_run',
          resourceId: run.id,
          outcome: 'allowed',
          requestId: actor.requestId,
          details: { nodeId: node.id, channel: node.config.channel ?? 'audit_only', message },
        });
        return { output: { notified: true, channel: node.config.channel ?? 'audit_only', message }, costUsd: 0 };
      }

      case 'ai_prompt': {
        const prompt = renderSafeTemplate(node.config.userPromptTemplate ?? '', context);
        const routingMode = node.config.routingMode ?? 'auto';
        if (this.customModelCaller) {
          const res = await this.customModelCaller({
            actor,
            node,
            systemPrompt: node.config.systemPrompt,
            prompt,
            routingMode,
            providerSlug: node.config.providerSlug,
            modelId: node.config.modelId,
            signal,
          });
          checkAbort();
          return {
            output: { text: res.text, providerSlug: res.providerSlug ?? null, modelId: res.modelId ?? null },
            costUsd: res.costUsd,
          };
        }
        if (!this.modelRouter) {
          throw new ServiceUnavailableError('ModelRouter is not configured for ai_prompt node');
        }
        const routed = await this.modelRouter.generateWithFallback({
          userId: actor.userId,
          mode: routingMode,
          requestedProvider: node.config.providerSlug,
          requestedModel: node.config.modelId,
          taskType: 'chat',
          signal,
          messages: [
            ...(node.config.systemPrompt
              ? [{ role: 'system' as const, content: node.config.systemPrompt }]
              : []),
            { role: 'user' as const, content: prompt },
          ],
        });
        checkAbort();
        return {
          output: {
            text: routed.result.text,
            providerSlug: routed.decision.selectedProvider,
            modelId: routed.decision.selectedModel,
          },
          costUsd: 0,
        };
      }

      case 'rag_retrieve': {
        if (!this.ragService) {
          throw new ServiceUnavailableError('RagService is not configured for rag_retrieve node');
        }
        const query = renderSafeTemplate(node.config.queryTemplate ?? '', context);
        const res = await this.ragService.query(
          {
            userId: actor.userId,
            role: actor.role,
            tenantId: actor.tenantId,
            isAgentActor: false,
            requestId: actor.requestId ?? null,
          },
          {
            query,
            kbIds: node.config.kbIds,
            topK: node.config.topK ?? 5,
            mode: node.config.ragMode ?? 'hybrid',
            requireSemantic: node.config.requireSemantic,
            idempotencyKey: `wf-${run.id}-${node.id}`,
          }
        );
        checkAbort();
        return {
          output: {
            answer: res.body.answer,
            citations: res.body.citations,
            insufficientEvidence: res.body.insufficientEvidence,
            degradedMode: res.body.degradedMode,
          },
          costUsd: 0,
        };
      }

      case 'agent_run': {
        const goal = renderSafeTemplate(node.config.goalTemplate ?? '', context);
        if (this.customAgentCaller) {
          const res = await this.customAgentCaller({
            actor,
            node,
            goal,
            agentDefinitionId: node.config.agentDefinitionId,
            budgetUsdCap: node.config.agentBudgetUsdCap,
            idempotencyKey: `wf-${run.id}-${node.id}`,
            signal,
          });
          checkAbort();
          return {
            output: res.output,
            costUsd: res.costUsd,
            linkedAgentRunId: res.agentRunId,
          };
        }
        if (!this.agentRuntime) {
          throw new ServiceUnavailableError('AgentRuntime is not configured for agent_run node');
        }
        const agentRun = await this.agentRuntime.startRun({
          actor: {
            userId: actor.userId,
            role: actor.role,
            tenantId: actor.tenantId,
            isAgentActor: false,
            requestId: actor.requestId ?? null,
          },
          goal,
          agentDefinitionId: node.config.agentDefinitionId ?? null,
          idempotencyKey: `wf-${run.id}-${node.id}`,
          signal,
        });
        checkAbort();
        return {
          output: { status: agentRun.status, resultSummary: agentRun.resultSummary ?? null },
          costUsd: agentRun.usage.totalCostUsd ?? 0,
          linkedAgentRunId: agentRun.id,
        };
      }

      case 'mcp_tool': {
        const serverId = node.config.mcpServerId;
        const toolId = node.config.mcpToolId;
        if (!serverId || !toolId) {
          throw new ValidationError(`mcp_tool node "${node.id}" requires mcpServerId and mcpToolId`);
        }
        const resolvedArgs = resolveArgsTemplate(node.config.argsTemplate, context);
        if (this.customMcpCaller) {
          const res = await this.customMcpCaller({
            actor,
            node,
            serverId,
            toolId,
            args: resolvedArgs,
            idempotencyKey: `wf-${run.id}-${node.id}`,
            signal,
          });
          checkAbort();
          return {
            output: res.output,
            costUsd: res.costUsd ?? 0,
            linkedMcpExecutionId: res.executionId,
          };
        }
        if (!this.mcpExecutor) {
          throw new ServiceUnavailableError('McpSecureExecutor is not configured for mcp_tool node');
        }
        const exec = await this.mcpExecutor.executeTool({
          subject: {
            userId: actor.userId,
            role: actor.role,
            tenantId: actor.tenantId,
            isAgentActor: false,
          },
          serverId,
          toolId,
          args: resolvedArgs,
          requestId: actor.requestId ?? null,
          signal,
        });
        checkAbort();
        return {
          output: {
            result: exec.sanitizedOutput,
            fencedOutput: exec.fencedOutput,
            injectionWarning: exec.injectionWarning,
          },
          costUsd: 0,
          linkedMcpExecutionId: exec.execution.id,
        };
      }

      case 'end': {
        const output =
          node.config.outputMappings && node.config.outputMappings.length > 0
            ? applySafeMappings(node.config.outputMappings, context)
            : { completed: true };
        return { output, costUsd: 0 };
      }

      default:
        throw new ForbiddenError(`Node type "${node.type}" is not permitted in the workflow executor`);
    }
  }
}
