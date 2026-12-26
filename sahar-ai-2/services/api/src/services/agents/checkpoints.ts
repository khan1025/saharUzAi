import crypto from 'node:crypto';
import { and, asc, desc, eq, lt } from 'drizzle-orm';
import type {
  AgentBudgetConfig,
  AgentCheckpointRecord,
  AgentPlanStep,
  AgentRunRecord,
  AgentRunStatus,
  AgentStepStatus,
  AgentTaskStepRecord,
  AgentUsageSnapshot,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { agentCheckpoints, agentRuns, agentTaskSteps } from '../../db/schema.js';
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import { createEmptyUsageSnapshot } from './budgets.js';

export type CheckpointHashPayload = {
  runId: string;
  checkpointSeq: number;
  status: AgentRunStatus;
  completedStepIds: readonly string[];
  executedIdempotencyKeys: readonly string[];
  stateSnapshotRedacted: Record<string, unknown>;
  usageSnapshot: AgentUsageSnapshot;
};

function buildCheckpointHashInput(payload: CheckpointHashPayload) {
  return {
    runId: payload.runId,
    checkpointSeq: payload.checkpointSeq,
    status: payload.status,
    completedStepIds: [...payload.completedStepIds].sort(),
    executedIdempotencyKeys: [...payload.executedIdempotencyKeys].sort(),
    stateSnapshotRedacted: payload.stateSnapshotRedacted,
    usageSnapshot: payload.usageSnapshot,
  };
}

/**
 * Computes deterministic SHA-256 digest over recursively canonicalized JSON so
 * PostgreSQL jsonb key reordering produces identical hashes on round-trip.
 */
export function computeCheckpointHash(payload: CheckpointHashPayload): string {
  return computeCanonicalSha256(buildCheckpointHashInput(payload));
}

/**
 * Legacy pre-remediation hash using raw JSON.stringify key order.
 * Used strictly as a read-only verification fallback for historical checkpoints.
 */
export function computeLegacyCheckpointHash(payload: CheckpointHashPayload): string {
  const canonical = JSON.stringify(buildCheckpointHashInput(payload));
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function hashesEqualConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function verifyCheckpointIntegrity(cp: AgentCheckpointRecord): boolean {
  const payload: CheckpointHashPayload = {
    runId: cp.runId,
    checkpointSeq: cp.checkpointSeq,
    status: cp.status,
    completedStepIds: cp.completedStepIds,
    executedIdempotencyKeys: cp.executedIdempotencyKeys,
    stateSnapshotRedacted: cp.stateSnapshotRedacted,
    usageSnapshot: cp.usageSnapshot,
  };
  const expectedCanonical = computeCheckpointHash(payload);
  if (hashesEqualConstantTime(expectedCanonical, cp.snapshotSha256)) {
    return true;
  }
  const expectedLegacy = computeLegacyCheckpointHash(payload);
  return hashesEqualConstantTime(expectedLegacy, cp.snapshotSha256);
}

/**
 * Durable Task State, Step State, and SHA-256-verified Checkpoint Store.
 * Fails closed (503) if persistence fails so runs never silently execute ephemerally.
 */
export class AgentCheckpointStore {
  private readonly dbManager: DatabaseManager | null;
  private readonly strictMode: boolean;

  private readonly devRuns = new Map<string, AgentRunRecord>();
  private readonly devSteps = new Map<string, AgentTaskStepRecord[]>();
  private readonly devCheckpoints = new Map<string, AgentCheckpointRecord[]>();

  constructor(deps: { dbManager: DatabaseManager | null; strictMode: boolean }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
  }

  public getStorageMode(): 'postgres' | 'memory_dev_only' {
    return this.dbManager?.isConfigured() ? 'postgres' : 'memory_dev_only';
  }

  public async findRunByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string
  ): Promise<AgentRunRecord | null> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(agentRuns)
        .where(
          and(eq(agentRuns.tenantId, tenantId), eq(agentRuns.idempotencyKey, idempotencyKey))
        )
        .limit(1);
      return row ? mapRunRow(row) : null;
    }
    for (const run of this.devRuns.values()) {
      if (run.tenantId === tenantId && run.idempotencyKey === idempotencyKey) return run;
    }
    return null;
  }

  public async createRun(input: {
    tenantId: string;
    ownerId: string;
    conversationId?: string | null;
    agentDefinitionId?: string | null;
    agentVersionId?: string | null;
    agentSlug: string;
    goal: string;
    parentRunId?: string | null;
    rootRunId?: string | null;
    delegationDepth?: number;
    idempotencyKey?: string | null;
    budgets: AgentBudgetConfig;
    deadlineAt: Date;
  }): Promise<AgentRunRecord> {
    const emptyUsage = createEmptyUsageSnapshot();
    const safeGoal = redactMcpSecrets(input.goal);

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(agentRuns)
          .values({
            tenantId: input.tenantId,
            ownerId: input.ownerId,
            conversationId: input.conversationId ?? null,
            agentDefinitionId: input.agentDefinitionId ?? null,
            agentVersionId: input.agentVersionId ?? null,
            agentSlug: input.agentSlug,
            goal: safeGoal,
            parentRunId: input.parentRunId ?? null,
            rootRunId: input.rootRunId ?? null,
            delegationDepth: input.delegationDepth ?? 0,
            idempotencyKey: input.idempotencyKey ?? null,
            planJson: [],
            budgetsJson: input.budgets,
            usageJson: emptyUsage,
            status: 'pending',
            checkpointSeq: 0,
            deadlineAt: input.deadlineAt,
          })
          .returning();
        if (!row) throw new Error('agent_runs insert returned no row');
        return mapRunRow(row);
      } catch (err) {
        throw new ServiceUnavailableError(
          `Failed to persist agent run (fail-closed): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent runs (fail-closed)');
    }

    const now = new Date().toISOString();
    const run: AgentRunRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      conversationId: input.conversationId ?? null,
      ownerId: input.ownerId,
      agentDefinitionId: input.agentDefinitionId ?? null,
      agentVersionId: input.agentVersionId ?? null,
      agentSlug: input.agentSlug,
      goal: safeGoal,
      parentRunId: input.parentRunId ?? null,
      rootRunId: input.rootRunId ?? null,
      delegationDepth: input.delegationDepth ?? 0,
      idempotencyKey: input.idempotencyKey ?? null,
      planJson: [],
      status: 'pending',
      budgets: input.budgets,
      usage: emptyUsage,
      resultSummary: null,
      errorCode: null,
      errorMessageRedacted: null,
      checkpointSeq: 0,
      leaseOwnerId: null,
      leaseExpiresAt: null,
      deadlineAt: input.deadlineAt.toISOString(),
      startedAt: null,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.devRuns.set(run.id, run);
    return run;
  }

  public async getRun(runId: string, tenantId: string): Promise<AgentRunRecord> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(agentRuns)
        .where(eq(agentRuns.id, runId))
        .limit(1);
      if (!row) throw new NotFoundError('Agent run not found');
      if (row.tenantId !== tenantId) {
        throw new ForbiddenError('Cross-tenant access to agent run is denied');
      }
      return mapRunRow(row);
    }
    const found = this.devRuns.get(runId);
    if (!found) throw new NotFoundError('Agent run not found');
    if (found.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to agent run is denied');
    }
    return found;
  }

  public async listRuns(tenantId: string, limit = 50): Promise<AgentRunRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 200);
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentRuns)
        .where(eq(agentRuns.tenantId, tenantId))
        .orderBy(desc(agentRuns.createdAt))
        .limit(safeLimit);
      return rows.map(mapRunRow);
    }
    return Array.from(this.devRuns.values())
      .filter((r) => r.tenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, safeLimit);
  }

  public async listOrphanedRuns(tenantId: string, now = new Date()): Promise<AgentRunRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentRuns)
        .where(
          and(
            eq(agentRuns.tenantId, tenantId),
            eq(agentRuns.status, 'running'),
            lt(agentRuns.leaseExpiresAt, now)
          )
        )
        .limit(50);
      return rows.map(mapRunRow);
    }
    return Array.from(this.devRuns.values()).filter(
      (r) =>
        r.tenantId === tenantId &&
        r.status === 'running' &&
        r.leaseExpiresAt !== null &&
        Date.parse(r.leaseExpiresAt) < now.getTime()
    );
  }

  public async updateRun(
    runId: string,
    patch: Partial<{
      planJson: AgentPlanStep[];
      status: AgentRunStatus;
      usage: AgentUsageSnapshot;
      resultSummary: string | null;
      errorCode: string | null;
      errorMessageRedacted: string | null;
      checkpointSeq: number;
      leaseOwnerId: string | null;
      leaseExpiresAt: Date | null;
      startedAt: Date | null;
      finishedAt: Date | null;
    }>
  ): Promise<AgentRunRecord> {
    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .update(agentRuns)
          .set({
            ...(patch.planJson !== undefined ? { planJson: patch.planJson } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.usage !== undefined ? { usageJson: patch.usage } : {}),
            ...(patch.resultSummary !== undefined
              ? { resultSummary: patch.resultSummary ? redactMcpSecrets(patch.resultSummary) : null }
              : {}),
            ...(patch.errorCode !== undefined ? { errorCode: patch.errorCode } : {}),
            ...(patch.errorMessageRedacted !== undefined
              ? {
                  errorMessageRedacted: patch.errorMessageRedacted
                    ? redactMcpSecrets(patch.errorMessageRedacted)
                    : null,
                }
              : {}),
            ...(patch.checkpointSeq !== undefined ? { checkpointSeq: patch.checkpointSeq } : {}),
            ...(patch.leaseOwnerId !== undefined ? { leaseOwnerId: patch.leaseOwnerId } : {}),
            ...(patch.leaseExpiresAt !== undefined ? { leaseExpiresAt: patch.leaseExpiresAt } : {}),
            ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt } : {}),
            ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt } : {}),
            updatedAt: new Date(),
          })
          .where(eq(agentRuns.id, runId))
          .returning();
        if (!row) throw new NotFoundError('Agent run not found');
        return mapRunRow(row);
      } catch (err) {
        if (err instanceof NotFoundError) throw err;
        throw new ServiceUnavailableError(
          `Failed to update agent run state (fail-closed): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    const existing = this.devRuns.get(runId);
    if (!existing) throw new NotFoundError('Agent run not found');
    const updated: AgentRunRecord = {
      ...existing,
      ...(patch.planJson !== undefined ? { planJson: patch.planJson } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.usage !== undefined ? { usage: patch.usage } : {}),
      ...(patch.resultSummary !== undefined
        ? { resultSummary: patch.resultSummary ? redactMcpSecrets(patch.resultSummary) : null }
        : {}),
      ...(patch.errorCode !== undefined ? { errorCode: patch.errorCode } : {}),
      ...(patch.errorMessageRedacted !== undefined
        ? {
            errorMessageRedacted: patch.errorMessageRedacted
              ? redactMcpSecrets(patch.errorMessageRedacted)
              : null,
          }
        : {}),
      ...(patch.checkpointSeq !== undefined ? { checkpointSeq: patch.checkpointSeq } : {}),
      ...(patch.leaseOwnerId !== undefined ? { leaseOwnerId: patch.leaseOwnerId } : {}),
      ...(patch.leaseExpiresAt !== undefined
        ? { leaseExpiresAt: patch.leaseExpiresAt ? patch.leaseExpiresAt.toISOString() : null }
        : {}),
      ...(patch.startedAt !== undefined
        ? { startedAt: patch.startedAt ? patch.startedAt.toISOString() : null }
        : {}),
      ...(patch.finishedAt !== undefined
        ? { finishedAt: patch.finishedAt ? patch.finishedAt.toISOString() : null }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.devRuns.set(runId, updated);
    return updated;
  }

  public async upsertStep(input: {
    runId: string;
    tenantId: string;
    stepId: string;
    stepOrder: number;
    title: string;
    type: AgentTaskStepRecord['type'];
    status: AgentStepStatus;
    idempotent: boolean;
    idempotencyKey: string;
    riskLevel: AgentTaskStepRecord['riskLevel'];
    requiresApproval: boolean;
    approvalId?: string | null;
    mcpExecutionId?: string | null;
    subRunId?: string | null;
    attemptCount?: number;
    maxRetries?: number;
    inputRedacted?: Record<string, unknown>;
    outputRedacted?: string | null;
    injectionWarning?: boolean;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
    errorCode?: string | null;
    errorMessageRedacted?: string | null;
    startedAt?: Date | null;
    finishedAt?: Date | null;
  }): Promise<AgentTaskStepRecord> {
    const safeInput = redactMcpSecrets(input.inputRedacted ?? {});
    const safeOutput = input.outputRedacted ? redactMcpSecrets(input.outputRedacted) : null;
    const safeErr = input.errorMessageRedacted
      ? redactMcpSecrets(input.errorMessageRedacted)
      : null;

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(agentTaskSteps)
          .values({
            runId: input.runId,
            tenantId: input.tenantId,
            stepId: input.stepId,
            stepOrder: input.stepOrder,
            title: input.title,
            type: input.type,
            status: input.status,
            idempotent: input.idempotent,
            idempotencyKey: input.idempotencyKey,
            riskLevel: input.riskLevel,
            requiresApproval: input.requiresApproval,
            approvalId: input.approvalId ?? null,
            mcpExecutionId: input.mcpExecutionId ?? null,
            subRunId: input.subRunId ?? null,
            attemptCount: input.attemptCount ?? 0,
            maxRetries: input.maxRetries ?? 0,
            inputRedacted: safeInput,
            outputRedacted: safeOutput,
            injectionWarning: input.injectionWarning ?? false,
            inputTokens: input.inputTokens ?? 0,
            outputTokens: input.outputTokens ?? 0,
            costUsd: String(input.costUsd ?? 0),
            errorCode: input.errorCode ?? null,
            errorMessageRedacted: safeErr,
            startedAt: input.startedAt ?? null,
            finishedAt: input.finishedAt ?? null,
          })
          .onConflictDoUpdate({
            target: [agentTaskSteps.runId, agentTaskSteps.stepId],
            set: {
              status: input.status,
              approvalId: input.approvalId ?? null,
              mcpExecutionId: input.mcpExecutionId ?? null,
              subRunId: input.subRunId ?? null,
              attemptCount: input.attemptCount ?? 0,
              outputRedacted: safeOutput,
              injectionWarning: input.injectionWarning ?? false,
              inputTokens: input.inputTokens ?? 0,
              outputTokens: input.outputTokens ?? 0,
              costUsd: String(input.costUsd ?? 0),
              errorCode: input.errorCode ?? null,
              errorMessageRedacted: safeErr,
              startedAt: input.startedAt ?? null,
              finishedAt: input.finishedAt ?? null,
              updatedAt: new Date(),
            },
          })
          .returning();
        if (!row) throw new Error('upsertStep returned no row');
        return mapStepRow(row);
      } catch (err) {
        throw new ServiceUnavailableError(
          `Failed to persist agent step state (fail-closed): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent steps');
    }

    const list = this.devSteps.get(input.runId) ?? [];
    const idx = list.findIndex((s) => s.stepId === input.stepId);
    const now = new Date().toISOString();
    const record: AgentTaskStepRecord = {
      id: idx >= 0 ? list[idx]!.id : crypto.randomUUID(),
      runId: input.runId,
      tenantId: input.tenantId,
      stepId: input.stepId,
      stepOrder: input.stepOrder,
      title: input.title,
      type: input.type,
      status: input.status,
      idempotent: input.idempotent,
      idempotencyKey: input.idempotencyKey,
      riskLevel: input.riskLevel,
      requiresApproval: input.requiresApproval,
      approvalId: input.approvalId ?? null,
      mcpExecutionId: input.mcpExecutionId ?? null,
      subRunId: input.subRunId ?? null,
      attemptCount: input.attemptCount ?? 0,
      maxRetries: input.maxRetries ?? 0,
      inputRedacted: safeInput,
      outputRedacted: safeOutput,
      injectionWarning: input.injectionWarning ?? false,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
      costUsd: input.costUsd ?? 0,
      errorCode: input.errorCode ?? null,
      errorMessageRedacted: safeErr,
      startedAt: input.startedAt ? input.startedAt.toISOString() : idx >= 0 ? list[idx]!.startedAt : null,
      finishedAt: input.finishedAt ? input.finishedAt.toISOString() : null,
      createdAt: idx >= 0 ? list[idx]!.createdAt : now,
      updatedAt: now,
    };
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    this.devSteps.set(input.runId, list);
    return record;
  }

  public async listSteps(runId: string, tenantId: string): Promise<AgentTaskStepRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentTaskSteps)
        .where(and(eq(agentTaskSteps.runId, runId), eq(agentTaskSteps.tenantId, tenantId)))
        .orderBy(asc(agentTaskSteps.stepOrder));
      return rows.map(mapStepRow);
    }
    return (this.devSteps.get(runId) ?? [])
      .filter((s) => s.tenantId === tenantId)
      .sort((a, b) => a.stepOrder - b.stepOrder);
  }

  public async saveCheckpoint(input: {
    runId: string;
    tenantId: string;
    checkpointSeq: number;
    status: AgentRunStatus;
    completedStepIds: string[];
    executedIdempotencyKeys: string[];
    stateSnapshot: Record<string, unknown>;
    usageSnapshot: AgentUsageSnapshot;
  }): Promise<AgentCheckpointRecord> {
    const stateSnapshotRedacted = redactMcpSecrets(input.stateSnapshot);
    const snapshotSha256 = computeCheckpointHash({
      runId: input.runId,
      checkpointSeq: input.checkpointSeq,
      status: input.status,
      completedStepIds: input.completedStepIds,
      executedIdempotencyKeys: input.executedIdempotencyKeys,
      stateSnapshotRedacted,
      usageSnapshot: input.usageSnapshot,
    });

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(agentCheckpoints)
          .values({
            runId: input.runId,
            tenantId: input.tenantId,
            checkpointSeq: input.checkpointSeq,
            status: input.status,
            completedStepIds: input.completedStepIds,
            executedIdempotencyKeys: input.executedIdempotencyKeys,
            stateSnapshotRedacted,
            usageSnapshot: input.usageSnapshot,
            snapshotSha256,
          })
          .returning();
        if (!row) throw new Error('agent_checkpoints insert returned no row');
        await this.updateRun(input.runId, { checkpointSeq: input.checkpointSeq });
        return mapCheckpointRow(row);
      } catch (err) {
        throw new ServiceUnavailableError(
          `Failed to persist agent checkpoint (fail-closed): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent checkpoints');
    }

    const cp: AgentCheckpointRecord = {
      id: crypto.randomUUID(),
      runId: input.runId,
      tenantId: input.tenantId,
      checkpointSeq: input.checkpointSeq,
      status: input.status,
      completedStepIds: [...input.completedStepIds],
      executedIdempotencyKeys: [...input.executedIdempotencyKeys],
      stateSnapshotRedacted,
      usageSnapshot: { ...input.usageSnapshot },
      snapshotSha256,
      createdAt: new Date().toISOString(),
    };
    const list = this.devCheckpoints.get(input.runId) ?? [];
    list.push(cp);
    this.devCheckpoints.set(input.runId, list);
    await this.updateRun(input.runId, { checkpointSeq: input.checkpointSeq });
    return cp;
  }

  public async getLatestCheckpoint(
    runId: string,
    tenantId: string
  ): Promise<AgentCheckpointRecord | null> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(agentCheckpoints)
        .where(and(eq(agentCheckpoints.runId, runId), eq(agentCheckpoints.tenantId, tenantId)))
        .orderBy(desc(agentCheckpoints.checkpointSeq))
        .limit(1);
      return row ? mapCheckpointRow(row) : null;
    }
    const list = (this.devCheckpoints.get(runId) ?? []).filter((c) => c.tenantId === tenantId);
    return list.length > 0 ? list[list.length - 1]! : null;
  }

  public async listCheckpoints(
    runId: string,
    tenantId: string
  ): Promise<AgentCheckpointRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentCheckpoints)
        .where(and(eq(agentCheckpoints.runId, runId), eq(agentCheckpoints.tenantId, tenantId)))
        .orderBy(asc(agentCheckpoints.checkpointSeq));
      return rows.map(mapCheckpointRow);
    }
    return (this.devCheckpoints.get(runId) ?? []).filter((c) => c.tenantId === tenantId);
  }
}

function mapRunRow(row: typeof agentRuns.$inferSelect): AgentRunRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    conversationId: row.conversationId,
    ownerId: row.ownerId,
    agentDefinitionId: row.agentDefinitionId,
    agentVersionId: row.agentVersionId,
    agentSlug: row.agentSlug,
    goal: row.goal,
    parentRunId: row.parentRunId,
    rootRunId: row.rootRunId,
    delegationDepth: row.delegationDepth,
    idempotencyKey: row.idempotencyKey,
    planJson: Array.isArray(row.planJson) ? (row.planJson as AgentPlanStep[]) : [],
    status: row.status as AgentRunStatus,
    budgets: row.budgetsJson as AgentBudgetConfig,
    usage: { ...createEmptyUsageSnapshot(), ...((row.usageJson ?? {}) as Partial<AgentUsageSnapshot>) },
    resultSummary: row.resultSummary,
    errorCode: row.errorCode,
    errorMessageRedacted: row.errorMessageRedacted,
    checkpointSeq: row.checkpointSeq,
    leaseOwnerId: row.leaseOwnerId,
    leaseExpiresAt: row.leaseExpiresAt ? row.leaseExpiresAt.toISOString() : null,
    deadlineAt: row.deadlineAt ? row.deadlineAt.toISOString() : null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapStepRow(row: typeof agentTaskSteps.$inferSelect): AgentTaskStepRecord {
  return {
    id: row.id,
    runId: row.runId,
    tenantId: row.tenantId,
    stepId: row.stepId,
    stepOrder: row.stepOrder,
    title: row.title,
    type: row.type as AgentTaskStepRecord['type'],
    status: row.status as AgentStepStatus,
    idempotent: row.idempotent,
    idempotencyKey: row.idempotencyKey,
    riskLevel: row.riskLevel as AgentTaskStepRecord['riskLevel'],
    requiresApproval: row.requiresApproval,
    approvalId: row.approvalId,
    mcpExecutionId: row.mcpExecutionId,
    subRunId: row.subRunId,
    attemptCount: row.attemptCount,
    maxRetries: row.maxRetries,
    inputRedacted: (row.inputRedacted ?? {}) as Record<string, unknown>,
    outputRedacted: row.outputRedacted,
    injectionWarning: row.injectionWarning,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    costUsd: Number(row.costUsd ?? 0),
    errorCode: row.errorCode,
    errorMessageRedacted: row.errorMessageRedacted,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapCheckpointRow(row: typeof agentCheckpoints.$inferSelect): AgentCheckpointRecord {
  return {
    id: row.id,
    runId: row.runId,
    tenantId: row.tenantId,
    checkpointSeq: row.checkpointSeq,
    status: row.status as AgentRunStatus,
    completedStepIds: Array.isArray(row.completedStepIds)
      ? (row.completedStepIds as string[])
      : [],
    executedIdempotencyKeys: Array.isArray(row.executedIdempotencyKeys)
      ? (row.executedIdempotencyKeys as string[])
      : [],
    stateSnapshotRedacted: (row.stateSnapshotRedacted ?? {}) as Record<string, unknown>,
    usageSnapshot: {
      ...createEmptyUsageSnapshot(),
      ...((row.usageSnapshot ?? {}) as Partial<AgentUsageSnapshot>),
    },
    snapshotSha256: row.snapshotSha256,
    createdAt: row.createdAt.toISOString(),
  };
}
