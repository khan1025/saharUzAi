import crypto from 'node:crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import type {
  AgentBudgetConfig,
  AgentUsageLedgerRecord,
  AgentUsageSnapshot,
  ModelRegistryEntry,
  NormalizedUsage,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { agentUsageLedger } from '../../db/schema.js';
import { AppError, ServiceUnavailableError } from '../../lib/errors.js';
import { computeEstimatedCost } from '../usage/usageTracker.js';

export function createEmptyUsageSnapshot(): AgentUsageSnapshot {
  return {
    stepsExecuted: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    actualCostUsd: 0,
    totalCostUsd: 0,
    unpricedCalls: 0,
    subAgentsSpawned: 0,
    elapsedMs: 0,
  };
}

export class AgentBudgetExceededError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(429, 'AGENT_BUDGET_EXCEEDED', message, details);
  }
}

/**
 * Enforces hard per-run and daily per-tenant step, duration, token, sub-agent,
 * and USD cost budgets. Reuses Phase 2 computeEstimatedCost (never invents zero pricing).
 */
export class AgentBudgetManager {
  private readonly dbManager: DatabaseManager | null;
  private readonly strictMode: boolean;
  private readonly dailyTenantCostCapUsd: number;
  private readonly devLedger: AgentUsageLedgerRecord[] = [];

  constructor(deps: {
    dbManager: DatabaseManager | null;
    strictMode: boolean;
    dailyTenantCostCapUsd: number;
  }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
    this.dailyTenantCostCapUsd = deps.dailyTenantCostCapUsd;
  }

  public clampBudgets(
    requested: Partial<AgentBudgetConfig> | undefined,
    ceilings: AgentBudgetConfig
  ): AgentBudgetConfig {
    const pos = (v: number | undefined, cap: number, min = 1) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(min, Math.floor(v)), cap) : cap;
    const cost = (v: number | undefined, cap: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(0, v), cap) : cap;

    const maxInputTokens = pos(requested?.maxInputTokens, ceilings.maxInputTokens, 100);
    const maxOutputTokens = pos(requested?.maxOutputTokens, ceilings.maxOutputTokens, 100);
    const rawTotal = requested?.maxTotalTokens ?? maxInputTokens + maxOutputTokens;

    return {
      maxSteps: pos(requested?.maxSteps, ceilings.maxSteps, 1),
      maxDurationMs: pos(requested?.maxDurationMs, ceilings.maxDurationMs, 1000),
      maxInputTokens,
      maxOutputTokens,
      maxTotalTokens: Math.min(Math.max(200, Math.floor(rawTotal)), ceilings.maxTotalTokens),
      maxCostUsd: Number(cost(requested?.maxCostUsd, ceilings.maxCostUsd).toFixed(6)),
      maxSubAgents: pos(requested?.maxSubAgents, ceilings.maxSubAgents, 0),
      maxDelegationDepth: pos(requested?.maxDelegationDepth, ceilings.maxDelegationDepth, 0),
      maxRetriesPerIdempotentStep: pos(
        requested?.maxRetriesPerIdempotentStep,
        ceilings.maxRetriesPerIdempotentStep,
        0
      ),
      requireVerifiedPricingForAutoRun:
        requested?.requireVerifiedPricingForAutoRun ?? ceilings.requireVerifiedPricingForAutoRun,
    };
  }

  /** Slices a child agent budget strictly within parent remaining budget. */
  public sliceChildBudget(
    parentBudget: AgentBudgetConfig,
    parentUsage: AgentUsageSnapshot,
    requested?: Partial<AgentBudgetConfig>
  ): AgentBudgetConfig {
    const remSteps = Math.max(1, parentBudget.maxSteps - parentUsage.stepsExecuted);
    const remDuration = Math.max(1000, parentBudget.maxDurationMs - parentUsage.elapsedMs);
    const remInput = Math.max(100, parentBudget.maxInputTokens - parentUsage.inputTokens);
    const remOutput = Math.max(100, parentBudget.maxOutputTokens - parentUsage.outputTokens);
    const remTotal = Math.max(200, parentBudget.maxTotalTokens - parentUsage.totalTokens);
    const remCost = Math.max(0, Number((parentBudget.maxCostUsd - parentUsage.totalCostUsd).toFixed(6)));
    const remSubAgents = Math.max(0, parentBudget.maxSubAgents - parentUsage.subAgentsSpawned - 1);

    return this.clampBudgets(requested, {
      maxSteps: remSteps,
      maxDurationMs: remDuration,
      maxInputTokens: remInput,
      maxOutputTokens: remOutput,
      maxTotalTokens: remTotal,
      maxCostUsd: remCost,
      maxSubAgents: remSubAgents,
      maxDelegationDepth: Math.max(0, parentBudget.maxDelegationDepth - 1),
      maxRetriesPerIdempotentStep: parentBudget.maxRetriesPerIdempotentStep,
      requireVerifiedPricingForAutoRun: parentBudget.requireVerifiedPricingForAutoRun,
    });
  }

  public assertWithinRunBudget(
    budget: AgentBudgetConfig,
    usage: AgentUsageSnapshot,
    options?: { pendingStep?: boolean; isAutoRun?: boolean }
  ): void {
    const nextSteps = usage.stepsExecuted + (options?.pendingStep ? 1 : 0);
    if (nextSteps > budget.maxSteps) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxSteps limit (${budget.maxSteps})`,
        { metric: 'maxSteps', used: usage.stepsExecuted, limit: budget.maxSteps }
      );
    }
    if (usage.elapsedMs > budget.maxDurationMs) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxDurationMs limit (${budget.maxDurationMs}ms)`,
        { metric: 'maxDurationMs', used: usage.elapsedMs, limit: budget.maxDurationMs }
      );
    }
    if (usage.inputTokens > budget.maxInputTokens) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxInputTokens limit (${budget.maxInputTokens})`,
        { metric: 'maxInputTokens', used: usage.inputTokens, limit: budget.maxInputTokens }
      );
    }
    if (usage.outputTokens > budget.maxOutputTokens) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxOutputTokens limit (${budget.maxOutputTokens})`,
        { metric: 'maxOutputTokens', used: usage.outputTokens, limit: budget.maxOutputTokens }
      );
    }
    if (usage.totalTokens > budget.maxTotalTokens) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxTotalTokens limit (${budget.maxTotalTokens})`,
        { metric: 'maxTotalTokens', used: usage.totalTokens, limit: budget.maxTotalTokens }
      );
    }
    if (usage.totalCostUsd > budget.maxCostUsd + 1e-9) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxCostUsd limit ($${budget.maxCostUsd.toFixed(4)})`,
        { metric: 'maxCostUsd', used: usage.totalCostUsd, limit: budget.maxCostUsd }
      );
    }
    if (usage.subAgentsSpawned > budget.maxSubAgents) {
      throw new AgentBudgetExceededError(
        `Agent run exceeded maxSubAgents limit (${budget.maxSubAgents})`,
        { metric: 'maxSubAgents', used: usage.subAgentsSpawned, limit: budget.maxSubAgents }
      );
    }
    if (
      options?.isAutoRun &&
      budget.requireVerifiedPricingForAutoRun &&
      usage.unpricedCalls > 0
    ) {
      throw new AgentBudgetExceededError(
        'Autonomous run halted: model pricing is unverified so cost budget cannot be guaranteed',
        { metric: 'requireVerifiedPricingForAutoRun', unpricedCalls: usage.unpricedCalls }
      );
    }
  }

  public async getTenantDailySpendUsd(tenantId: string): Promise<number> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select({
          estimatedCostUsd: agentUsageLedger.estimatedCostUsd,
          actualCostUsd: agentUsageLedger.actualCostUsd,
        })
        .from(agentUsageLedger)
        .where(
          and(
            eq(agentUsageLedger.tenantId, tenantId),
            gte(agentUsageLedger.createdAt, startOfDay)
          )
        );
      let sum = 0;
      for (const r of rows) {
        sum += r.actualCostUsd !== null ? Number(r.actualCostUsd) : Number(r.estimatedCostUsd ?? 0);
      }
      return Number(sum.toFixed(6));
    }

    let sum = 0;
    const cutoff = startOfDay.getTime();
    for (const r of this.devLedger) {
      if (r.tenantId === tenantId && Date.parse(r.createdAt) >= cutoff) {
        sum += r.actualCostUsd ?? r.estimatedCostUsd ?? 0;
      }
    }
    return Number(sum.toFixed(6));
  }

  public async assertDailyTenantBudget(tenantId: string): Promise<void> {
    const spent = await this.getTenantDailySpendUsd(tenantId);
    if (spent >= this.dailyTenantCostCapUsd) {
      throw new AgentBudgetExceededError(
        `Tenant daily agent cost cap reached ($${spent.toFixed(4)} / $${this.dailyTenantCostCapUsd.toFixed(2)})`,
        { metric: 'dailyTenantCostCapUsd', spent, cap: this.dailyTenantCostCapUsd }
      );
    }
  }

  public async recordModelUsage(input: {
    tenantId: string;
    runId: string;
    userId: string;
    providerSlug: string;
    modelId: string;
    modelEntry?: ModelRegistryEntry | null;
    usage: NormalizedUsage;
  }): Promise<AgentUsageLedgerRecord> {
    const costInfo = computeEstimatedCost(input.usage, input.modelEntry ?? null);
    const inputTokens = Math.max(0, input.usage.inputTokens ?? 0);
    const outputTokens = Math.max(0, input.usage.outputTokens ?? 0);

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(agentUsageLedger)
          .values({
            tenantId: input.tenantId,
            runId: input.runId,
            userId: input.userId,
            providerSlug: input.providerSlug,
            modelId: input.modelId,
            inputTokens,
            outputTokens,
            estimatedCostUsd:
              costInfo.estimatedCostUsd !== null ? String(costInfo.estimatedCostUsd) : null,
            actualCostUsd:
              input.usage.actualCostUsd !== null ? String(input.usage.actualCostUsd) : null,
            costSource: costInfo.costSource,
          })
          .returning();
        if (!row) throw new Error('agent_usage_ledger insert returned no row');
        return mapLedgerRow(row);
      } catch (err) {
        throw new ServiceUnavailableError(
          `Failed to persist agent usage ledger entry: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent usage ledger');
    }

    const entry: AgentUsageLedgerRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      runId: input.runId,
      userId: input.userId,
      providerSlug: input.providerSlug,
      modelId: input.modelId,
      inputTokens,
      outputTokens,
      estimatedCostUsd: costInfo.estimatedCostUsd,
      actualCostUsd: input.usage.actualCostUsd,
      costSource: costInfo.costSource,
      createdAt: new Date().toISOString(),
    };
    this.devLedger.unshift(entry);
    if (this.devLedger.length > 1000) this.devLedger.length = 1000;
    return entry;
  }

  public mergeUsage(base: AgentUsageSnapshot, entry: AgentUsageLedgerRecord): AgentUsageSnapshot {
    const inputTokens = base.inputTokens + entry.inputTokens;
    const outputTokens = base.outputTokens + entry.outputTokens;
    const estimatedCostUsd = Number(
      (base.estimatedCostUsd + (entry.estimatedCostUsd ?? 0)).toFixed(6)
    );
    const actualCostUsd = Number((base.actualCostUsd + (entry.actualCostUsd ?? 0)).toFixed(6));
    const unpricedCalls = base.unpricedCalls + (entry.costSource === 'unavailable' ? 1 : 0);
    return {
      ...base,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      estimatedCostUsd,
      actualCostUsd,
      totalCostUsd: Number((estimatedCostUsd + actualCostUsd).toFixed(6)),
      unpricedCalls,
    };
  }

  public async listUsage(tenantId: string, limit = 100): Promise<AgentUsageLedgerRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 300);
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentUsageLedger)
        .where(eq(agentUsageLedger.tenantId, tenantId))
        .orderBy(desc(agentUsageLedger.createdAt))
        .limit(safeLimit);
      return rows.map(mapLedgerRow);
    }
    return this.devLedger.filter((r) => r.tenantId === tenantId).slice(0, safeLimit);
  }
}

function mapLedgerRow(row: typeof agentUsageLedger.$inferSelect): AgentUsageLedgerRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    userId: row.userId,
    providerSlug: row.providerSlug,
    modelId: row.modelId,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    estimatedCostUsd: row.estimatedCostUsd !== null ? Number(row.estimatedCostUsd) : null,
    actualCostUsd: row.actualCostUsd !== null ? Number(row.actualCostUsd) : null,
    costSource: row.costSource as AgentUsageLedgerRecord['costSource'],
    createdAt: row.createdAt.toISOString(),
  };
}
