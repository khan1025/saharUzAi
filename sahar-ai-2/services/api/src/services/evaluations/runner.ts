import type {
  EvalBaselineRecord,
  EvalConfigRecord,
  EvalCursorPage,
  EvalDatasetItemRecord,
  EvalRegressionComparison,
  EvalRegressionThresholds,
  EvalReproducibilityMetadata,
  EvalResultRecord,
  EvalRunRecord,
  EvalTargetType,
  Phase2ChatMessage,
  RagMode,
} from '@sahar-ai/contracts';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { KnowledgeAuditService, KnowledgeIdempotencyStore } from '../knowledge/index.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import type { RagService } from '../rag/ragService.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { compareEvalRuns } from './comparator.js';
import type { EvalActorContext } from './datasets.js';
import {
  DEFAULT_JUDGE_PROMPT_VERSION,
  EvalJudgeService,
  JUDGE_PROMPT_SHA256,
} from './judge.js';
import {
  EVAL_METRIC_FORMULAS_VERSION,
  evaluateItemDeterministic,
  summarizeEvalResults,
} from './metrics.js';
import type { EvalStore } from './store.js';

export const EVAL_ENGINE_VERSION = '6.4.0';

export interface EvalModelCallInput {
  actor: EvalActorContext;
  messages: Phase2ChatMessage[];
  requestedProvider?: string | null;
  requestedModel?: string | null;
  promptVersion?: string | null;
  signal?: AbortSignal;
}

export interface EvalModelCallOutput {
  text: string;
  providerSlug: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export type EvalModelCaller = (input: EvalModelCallInput) => Promise<EvalModelCallOutput>;

interface ItemExecutionOutcome {
  actualText: string | null;
  retrievedIds: string[];
  citedDocIds: string[];
  validCitationHandles: string[];
  invalidCitationHandles: string[];
  evidenceTexts: string[];
  insufficientEvidenceActual: boolean;
  outputRedacted: Record<string, unknown>;
  tokensUsed: number;
  costUsd: number;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function extractQueryText(item: EvalDatasetItemRecord): string {
  return (
    asNonEmptyString(item.inputJson.query) ??
    asNonEmptyString(item.inputJson.prompt) ??
    asNonEmptyString(item.inputJson.question) ??
    JSON.stringify(item.inputJson)
  );
}

function extractExpectedText(item: EvalDatasetItemRecord): string | null {
  if (!item.expectedOutputJson) return null;
  return (
    asNonEmptyString(item.expectedOutputJson.answer) ??
    asNonEmptyString(item.expectedOutputJson.text) ??
    asNonEmptyString(item.expectedOutputJson.expectedAnswer) ??
    null
  );
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, Math.min(5, concurrency));
  let cursor = 0;
  const runners: Promise<void>[] = [];
  for (let i = 0; i < Math.min(limit, items.length); i++) {
    runners.push(
      (async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= items.length) break;
          await worker(items[idx]!, idx);
        }
      })()
    );
  }
  await Promise.all(runners);
}

/**
 * Isolated AI Evaluation Run Engine.
 * Hard execution invariants:
 * - Zero automatic agent execution (agent/workflow target types evaluate supplied snapshots only).
 * - Zero external MCP calls.
 * - Zero workflow side effects.
 * - Bounded concurrency (1..5), per-item timeout, cooperative cancellation.
 * - Hard USD & token budgets checked BEFORE every dataset item.
 * - Reuses existing Phase 2 ModelRouterService, Phase 6.3 RagService, UsageTrackerService.
 */
export class EvalRunnerService {
  private readonly store: EvalStore;
  private readonly ragService: RagService | null;
  private readonly modelRouter: ModelRouterService | null;
  private readonly providerRegistry: ProviderRegistryService | null;
  private readonly usageTracker: UsageTrackerService;
  private readonly judge: EvalJudgeService;
  private readonly audit: KnowledgeAuditService;
  private readonly idempotency: KnowledgeIdempotencyStore;
  private readonly customModelCaller?: EvalModelCaller;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(deps: {
    store: EvalStore;
    ragService: RagService | null;
    modelRouter: ModelRouterService | null;
    providerRegistry: ProviderRegistryService | null;
    usageTracker: UsageTrackerService;
    judge: EvalJudgeService;
    audit: KnowledgeAuditService;
    idempotency: KnowledgeIdempotencyStore;
    customModelCaller?: EvalModelCaller;
  }) {
    this.store = deps.store;
    this.ragService = deps.ragService;
    this.modelRouter = deps.modelRouter;
    this.providerRegistry = deps.providerRegistry;
    this.usageTracker = deps.usageTracker;
    this.judge = deps.judge;
    this.audit = deps.audit;
    this.idempotency = deps.idempotency;
    this.customModelCaller = deps.customModelCaller;
  }

  public getConfig(actor: EvalActorContext): Promise<EvalConfigRecord> {
    return this.store.getConfig(actor.tenantId);
  }

  public async updateConfig(
    actor: EvalActorContext,
    patch: Partial<Omit<EvalConfigRecord, 'tenantId' | 'updatedAt' | 'updatedByUserId'>>
  ): Promise<EvalConfigRecord> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Agent actors cannot modify evaluation configuration.');
    }
    const updated = await this.store.upsertConfig(actor.tenantId, patch, actor.userId);
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.config_updated',
      resourceType: 'eval_config',
      resourceId: actor.tenantId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        llmJudgeAllowedByTenant: updated.llmJudgeAllowedByTenant,
        defaultBudgetUsdCap: updated.defaultBudgetUsdCap,
        maxConcurrency: updated.maxConcurrency,
      },
    });
    return updated;
  }

  public async listRuns(
    actor: EvalActorContext,
    opts: { datasetId?: string; status?: EvalRunRecord['status']; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalRunRecord>> {
    return this.store.listRuns(actor.tenantId, opts);
  }

  public async getRun(actor: EvalActorContext, runId: string): Promise<EvalRunRecord> {
    const run = await this.store.findRunById(actor.tenantId, runId);
    if (!run) throw new NotFoundError('Evaluation run not found.');
    return run;
  }

  public async listResults(
    actor: EvalActorContext,
    runId: string,
    opts: { status?: EvalResultRecord['status']; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalResultRecord>> {
    await this.getRun(actor, runId);
    return this.store.listResults(actor.tenantId, runId, opts);
  }

  public async cancelRun(actor: EvalActorContext, runId: string): Promise<EvalRunRecord> {
    const run = await this.getRun(actor, runId);
    const controller = this.activeControllers.get(runId);
    if (controller) controller.abort();
    const isTerminal =
      run.status === 'completed' ||
      run.status === 'failed' ||
      run.status === 'cancelled' ||
      run.status === 'budget_exceeded';
    if (isTerminal) return run;

    const updated = await this.store.updateRun(actor.tenantId, runId, {
      cancelRequested: true,
      status: 'cancelled',
      completedAt: new Date().toISOString(),
    });
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.run_cancelled',
      resourceType: 'eval_run',
      resourceId: runId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {},
    });
    return updated!;
  }

  public async listBaselines(
    actor: EvalActorContext,
    opts: { datasetId?: string; targetType?: EvalTargetType }
  ): Promise<EvalBaselineRecord[]> {
    return this.store.listBaselines(actor.tenantId, opts);
  }

  /**
   * Human-only baseline creation & optional activation.
   * Never auto-deploys or activates any model/prompt.
   */
  public async createBaseline(
    actor: EvalActorContext,
    input: {
      evalRunId: string;
      name: string;
      activate?: boolean;
      thresholds?: EvalRegressionThresholds;
      notes?: string | null;
    }
  ): Promise<EvalBaselineRecord> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Agent actors cannot approve evaluation baselines.');
    }
    const run = await this.getRun(actor, input.evalRunId);
    if (run.status !== 'completed' || !run.summaryMetricsJson) {
      throw new ConflictError('Only completed evaluation runs with summary metrics can become baselines.');
    }
    const cfg = await this.store.getConfig(actor.tenantId);
    const baseline = await this.store.createBaseline({
      tenantId: actor.tenantId,
      datasetId: run.datasetId,
      datasetSha256: run.datasetSha256,
      targetType: run.targetType,
      name: input.name.trim(),
      evalRunId: run.id,
      activate: Boolean(input.activate),
      thresholds: input.thresholds ?? cfg.thresholds,
      summaryMetrics: run.summaryMetricsJson,
      notes: input.notes?.trim() ?? null,
      approvedByUserId: actor.userId,
    });
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.baseline_created',
      resourceType: 'eval_baseline',
      resourceId: baseline.id,
      outcome: 'approved',
      requestId: actor.requestId,
      details: {
        evalRunId: run.id,
        datasetSha256: run.datasetSha256,
        versionNumber: baseline.versionNumber,
        isActive: baseline.isActive,
      },
    });
    return baseline;
  }

  public async activateBaseline(
    actor: EvalActorContext,
    baselineId: string
  ): Promise<EvalBaselineRecord> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Agent actors cannot activate evaluation baselines.');
    }
    const activated = await this.store.activateBaseline(actor.tenantId, baselineId);
    if (!activated) throw new NotFoundError('Evaluation baseline not found.');
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.baseline_activated',
      resourceType: 'eval_baseline',
      resourceId: baselineId,
      outcome: 'approved',
      requestId: actor.requestId,
      details: { datasetId: activated.datasetId, versionNumber: activated.versionNumber },
    });
    return activated;
  }

  public async compareRuns(
    actor: EvalActorContext,
    candidateRunId: string,
    baselineRunId: string,
    thresholds?: EvalRegressionThresholds
  ): Promise<EvalRegressionComparison> {
    const candidateRun = await this.getRun(actor, candidateRunId);
    const baselineRun = await this.getRun(actor, baselineRunId);
    const cfg = await this.store.getConfig(actor.tenantId);
    return compareEvalRuns({
      baselineRun,
      candidateRun,
      thresholds: thresholds ?? cfg.thresholds,
    });
  }

  public async getRunReport(
    actor: EvalActorContext,
    runId: string
  ): Promise<{
    run: EvalRunRecord;
    comparison: EvalRegressionComparison | null;
    resultCounts: {
      total: number;
      passed: number;
      failed: number;
      error: number;
      skippedBudget: number;
    };
  }> {
    const run = await this.getRun(actor, runId);
    let comparison: EvalRegressionComparison | null = null;
    if (run.baselineRunId && run.summaryMetricsJson) {
      const base = await this.store.findRunById(actor.tenantId, run.baselineRunId);
      if (base && base.summaryMetricsJson && base.datasetSha256 === run.datasetSha256) {
        const cfg = await this.store.getConfig(actor.tenantId);
        comparison = compareEvalRuns({
          baselineRun: base,
          candidateRun: run,
          thresholds: cfg.thresholds,
        });
      }
    }
    const s = run.summaryMetricsJson;
    return {
      run,
      comparison,
      resultCounts: {
        total: s?.totalItems ?? 0,
        passed: s?.passedItems ?? 0,
        failed: s?.failedItems ?? 0,
        error: s?.errorItems ?? 0,
        skippedBudget: s?.skippedBudgetItems ?? 0,
      },
    };
  }

  public async createAndExecuteRun(
    actor: EvalActorContext,
    input: {
      datasetId: string;
      datasetVersionId?: string;
      targetType: EvalTargetType;
      targetConfig?: Record<string, unknown>;
      baselineId?: string;
      baselineRunId?: string;
      judgeEnabled?: boolean;
      judgeProvider?: string;
      judgeModel?: string;
      judgePromptVersion?: string;
      budgetUsdCap: number;
      tokenBudget?: number;
      concurrency?: number;
      itemTimeoutMs?: number;
      k?: number;
      idempotencyKey?: string;
      signal?: AbortSignal;
    }
  ): Promise<{ run: EvalRunRecord; replayed: boolean; comparison: EvalRegressionComparison | null }> {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Agent actors cannot launch evaluation runs.');
    }
    if (!Number.isFinite(input.budgetUsdCap) || input.budgetUsdCap <= 0) {
      throw new ValidationError('budgetUsdCap must be a positive number.');
    }

    const cfg = await this.store.getConfig(actor.tenantId);
    const judgeEnabled = Boolean(input.judgeEnabled);
    this.judge.assertAllowed({
      judgeEnabled,
      tenantAllowsJudge: cfg.llmJudgeAllowedByTenant,
      isAgentActor: actor.isAgentActor,
    });

    const out = await this.idempotency.execute({
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      operation: 'eval:run',
      rawKey: input.idempotencyKey,
      payload: {
        datasetId: input.datasetId,
        datasetVersionId: input.datasetVersionId ?? null,
        targetType: input.targetType,
        targetConfig: input.targetConfig ?? {},
        baselineId: input.baselineId ?? null,
        baselineRunId: input.baselineRunId ?? null,
        judgeEnabled,
        judgeProvider: input.judgeProvider ?? null,
        judgeModel: input.judgeModel ?? null,
        budgetUsdCap: input.budgetUsdCap,
        tokenBudget: input.tokenBudget ?? cfg.defaultTokenBudget,
        k: input.k ?? cfg.defaultTopK,
      },
      successStatusCode: 202,
      run: async () => {
        const res = await this.executeRunInternal(actor, cfg, input, judgeEnabled);
        return res;
      },
    });

    return {
      run: out.body.run,
      replayed: out.replayed,
      comparison: out.body.comparison,
    };
  }

  private async executeRunInternal(
    actor: EvalActorContext,
    cfg: EvalConfigRecord,
    input: {
      datasetId: string;
      datasetVersionId?: string;
      targetType: EvalTargetType;
      targetConfig?: Record<string, unknown>;
      baselineId?: string;
      baselineRunId?: string;
      judgeProvider?: string;
      judgeModel?: string;
      judgePromptVersion?: string;
      budgetUsdCap: number;
      tokenBudget?: number;
      concurrency?: number;
      itemTimeoutMs?: number;
      k?: number;
      signal?: AbortSignal;
    },
    judgeEnabled: boolean
  ): Promise<{ run: EvalRunRecord; comparison: EvalRegressionComparison | null }> {
    const dataset = await this.store.findDatasetById(actor.tenantId, input.datasetId);
    if (!dataset) throw new NotFoundError('Evaluation dataset not found.');
    const versionId = input.datasetVersionId ?? dataset.activeVersionId;
    if (!versionId) throw new ValidationError('Dataset has no active version.');
    const version = await this.store.findVersionById(actor.tenantId, versionId);
    if (!version || version.datasetId !== dataset.id) {
      throw new NotFoundError('Evaluation dataset version not found.');
    }

    const items = await this.store.getVersionItems(actor.tenantId, version.id);
    if (items.length === 0) throw new ValidationError('Dataset version contains no items.');
    if (items.length > cfg.maxItemsPerRun) {
      throw new ValidationError(
        `Dataset item count (${items.length}) exceeds tenant maxItemsPerRun (${cfg.maxItemsPerRun}).`
      );
    }

    // Resolve baseline reference and verify matching dataset hash up-front
    let baselineId: string | null = null;
    let baselineRunId: string | null = input.baselineRunId ?? null;
    let baselineThresholds: EvalRegressionThresholds | undefined;
    if (input.baselineId) {
      const baseline = await this.store.findBaselineById(actor.tenantId, input.baselineId);
      if (!baseline) throw new NotFoundError('Evaluation baseline not found.');
      if (baseline.datasetSha256 !== version.datasetSha256) {
        throw new ConflictError(
          'Baseline dataset SHA-256 does not match the selected dataset version.'
        );
      }
      baselineId = baseline.id;
      baselineRunId = baseline.evalRunId;
      baselineThresholds = baseline.thresholds;
    } else if (baselineRunId) {
      const baseRun = await this.store.findRunById(actor.tenantId, baselineRunId);
      if (!baseRun) throw new NotFoundError('Baseline evaluation run not found.');
      if (baseRun.datasetSha256 !== version.datasetSha256) {
        throw new ConflictError(
          'Baseline run dataset SHA-256 does not match the selected dataset version.'
        );
      }
    }

    const targetConfig = (redactMcpSecrets(input.targetConfig ?? {}) ?? {}) as Record<string, unknown>;
    const k = Math.max(1, Math.min(20, input.k ?? cfg.defaultTopK));
    const tokenBudget = Math.max(1, input.tokenBudget ?? cfg.defaultTokenBudget);
    const concurrency = Math.max(1, Math.min(cfg.maxConcurrency, input.concurrency ?? cfg.maxConcurrency));
    const itemTimeoutMs = Math.max(
      100,
      Math.min(cfg.itemTimeoutMs, input.itemTimeoutMs ?? cfg.itemTimeoutMs)
    );
    const judgePromptVersion = judgeEnabled
      ? input.judgePromptVersion ?? DEFAULT_JUDGE_PROMPT_VERSION
      : null;

    const reproducibility: EvalReproducibilityMetadata = {
      engineVersion: EVAL_ENGINE_VERSION,
      datasetId: dataset.id,
      datasetVersionId: version.id,
      datasetVersionNumber: version.versionNumber,
      datasetSha256: version.datasetSha256,
      targetType: input.targetType,
      targetConfigSha256: computeCanonicalSha256(targetConfig),
      k,
      providerSlug: asNonEmptyString(targetConfig.providerSlug),
      modelId: asNonEmptyString(targetConfig.modelId),
      promptVersion: asNonEmptyString(targetConfig.promptVersion),
      ragMode: (asNonEmptyString(targetConfig.ragMode) as RagMode | null) ?? null,
      judgeEnabled,
      judgeModel: judgeEnabled ? input.judgeModel ?? 'auto' : null,
      judgePromptVersion,
      judgePromptSha256: judgeEnabled ? JUDGE_PROMPT_SHA256 : null,
      executionBackend: this.store.getBackendLabel(),
      metricFormulasVersion: EVAL_METRIC_FORMULAS_VERSION,
    };

    const run = await this.store.createRun({
      tenantId: actor.tenantId,
      datasetId: dataset.id,
      datasetVersionId: version.id,
      datasetSha256: version.datasetSha256,
      baselineId,
      baselineRunId,
      targetType: input.targetType,
      targetConfigJson: targetConfig,
      reproducibilityJson: reproducibility,
      judgeEnabled,
      judgeModel: judgeEnabled ? input.judgeModel ?? 'auto' : null,
      judgePromptVersion,
      judgeConfigJson: judgeEnabled
        ? {
            judgeProvider: input.judgeProvider ?? null,
            judgeModel: input.judgeModel ?? null,
            judgePromptVersion,
            judgePromptSha256: JUDGE_PROMPT_SHA256,
          }
        : null,
      status: 'running',
      gateStatus: 'pending',
      budgetUsdCap: input.budgetUsdCap,
      tokenBudget,
      costUsdTotal: 0,
      tokenTotal: 0,
      summaryMetricsJson: null,
      regressionDetected: false,
      cancelRequested: false,
      errorRedacted: null,
      createdByUserId: actor.userId,
      startedAt: new Date().toISOString(),
      completedAt: null,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.run_started',
      resourceType: 'eval_run',
      resourceId: run.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        datasetId: dataset.id,
        datasetSha256: version.datasetSha256,
        targetType: input.targetType,
        judgeEnabled,
        budgetUsdCap: input.budgetUsdCap,
        itemCount: items.length,
      },
    });

    const runController = new AbortController();
    this.activeControllers.set(run.id, runController);
    if (input.signal) {
      if (input.signal.aborted) runController.abort();
      else input.signal.addEventListener('abort', () => runController.abort(), { once: true });
    }

    let costTotal = 0;
    let tokenTotal = 0;
    let budgetExceeded = false;
    let cancelled = false;
    const recordedResults: EvalResultRecord[] = [];
    const estimatedPerItemCost =
      typeof targetConfig.estimatedCostPerItemUsd === 'number' &&
      targetConfig.estimatedCostPerItemUsd >= 0
        ? targetConfig.estimatedCostPerItemUsd
        : 0;

    try {
      await runWithConcurrency(items, concurrency, async (item) => {
        // Check persisted cancellation flag + active AbortController
        const latestRun = await this.store.findRunById(actor.tenantId, run.id);
        if (runController.signal.aborted || latestRun?.cancelRequested) {
          cancelled = true;
          return;
        }

        // Enforce strict USD & token budgets BEFORE executing each item
        if (
          costTotal + estimatedPerItemCost > input.budgetUsdCap ||
          costTotal >= input.budgetUsdCap ||
          tokenTotal >= tokenBudget
        ) {
          budgetExceeded = true;
          const skipped = await this.store.appendResult({
            tenantId: actor.tenantId,
            evalRunId: run.id,
            datasetItemId: item.id,
            itemIndex: item.itemIndex,
            outputRedactedJson: null,
            deterministicMetrics: evaluateItemDeterministic({
              k,
              queryText: extractQueryText(item),
              actualText: null,
              expectedText: extractExpectedText(item),
              retrievedIds: [],
              expectedIds: item.expectedCitationDocIds,
              citedDocIds: [],
              expectedCitationDocIds: item.expectedCitationDocIds,
              validCitationHandles: [],
              invalidCitationHandles: [],
              evidenceTexts: [],
              insufficientEvidenceExpected: item.expectedInsufficientEvidence,
              insufficientEvidenceActual: false,
            }),
            judgeMetrics: null,
            citedHandles: [],
            invalidCitationHandles: [],
            latencyMs: 0,
            tokensUsed: 0,
            costUsd: 0,
            status: 'skipped_budget',
            errorRedacted: 'Skipped because evaluation run budget cap was reached.',
          });
          recordedResults.push(skipped);
          return;
        }

        const itemCtrl = new AbortController();
        const timer = setTimeout(() => itemCtrl.abort(), itemTimeoutMs);
        const onRunAbort = () => itemCtrl.abort();
        runController.signal.addEventListener('abort', onRunAbort, { once: true });
        const itemStarted = Date.now();

        try {
          const outcome = await this.evaluateSingleItem({
            actor,
            targetType: input.targetType,
            targetConfig,
            item,
            k,
            signal: itemCtrl.signal,
          });

          if (runController.signal.aborted) {
            cancelled = true;
            return;
          }

          const det = evaluateItemDeterministic({
            k,
            queryText: extractQueryText(item),
            actualText: outcome.actualText,
            expectedText: extractExpectedText(item),
            retrievedIds: outcome.retrievedIds,
            expectedIds:
              item.expectedChunkIds.length > 0
                ? item.expectedChunkIds
                : item.expectedCitationDocIds,
            citedDocIds: outcome.citedDocIds,
            expectedCitationDocIds: item.expectedCitationDocIds,
            validCitationHandles: outcome.validCitationHandles,
            invalidCitationHandles: outcome.invalidCitationHandles,
            evidenceTexts: outcome.evidenceTexts,
            insufficientEvidenceExpected: item.expectedInsufficientEvidence,
            insufficientEvidenceActual: outcome.insufficientEvidenceActual,
          });

          let itemTokens = outcome.tokensUsed;
          let itemCost = outcome.costUsd;
          let judgeMetrics: EvalResultRecord['judgeMetrics'] = null;

          if (judgeEnabled && outcome.actualText) {
            const jRes = await this.judge.score({
              actorUserId: actor.userId,
              tenantId: actor.tenantId,
              requestId: actor.requestId,
              queryText: extractQueryText(item),
              answerText: outcome.actualText,
              expectedText: extractExpectedText(item),
              evidenceTexts: outcome.evidenceTexts,
              judgeProvider: input.judgeProvider,
              judgeModel: input.judgeModel,
              judgePromptVersion,
              remainingUsd: input.budgetUsdCap - (costTotal + itemCost),
              remainingTokens: tokenBudget - (tokenTotal + itemTokens),
              signal: itemCtrl.signal,
            });
            judgeMetrics = jRes.metrics;
            itemTokens += jRes.tokensUsed;
            itemCost += jRes.costUsd;
          }

          costTotal = Number((costTotal + itemCost).toFixed(6));
          tokenTotal += itemTokens;
          if (costTotal > input.budgetUsdCap || tokenTotal > tokenBudget) {
            budgetExceeded = true;
          }

          const passed = this.isItemPassed(det, item);
          const rec = await this.store.appendResult({
            tenantId: actor.tenantId,
            evalRunId: run.id,
            datasetItemId: item.id,
            itemIndex: item.itemIndex,
            outputRedactedJson: redactMcpSecrets(outcome.outputRedacted) as Record<string, unknown>,
            deterministicMetrics: det,
            judgeMetrics,
            citedHandles: outcome.validCitationHandles,
            invalidCitationHandles: outcome.invalidCitationHandles,
            latencyMs: Date.now() - itemStarted,
            tokensUsed: itemTokens,
            costUsd: itemCost,
            status: passed ? 'passed' : 'failed',
            errorRedacted: null,
          });
          recordedResults.push(rec);
        } catch (err) {
          if (runController.signal.aborted) {
            cancelled = true;
            return;
          }
          const isBudget = err instanceof AppError && err.code === 'BUDGET_EXCEEDED';
          if (isBudget) budgetExceeded = true;
          const msg = err instanceof Error ? err.message : 'Evaluation item failed';
          const rec = await this.store.appendResult({
            tenantId: actor.tenantId,
            evalRunId: run.id,
            datasetItemId: item.id,
            itemIndex: item.itemIndex,
            outputRedactedJson: null,
            deterministicMetrics: evaluateItemDeterministic({
              k,
              queryText: extractQueryText(item),
              actualText: null,
              expectedText: extractExpectedText(item),
              retrievedIds: [],
              expectedIds:
                item.expectedChunkIds.length > 0
                  ? item.expectedChunkIds
                  : item.expectedCitationDocIds,
              citedDocIds: [],
              expectedCitationDocIds: item.expectedCitationDocIds,
              validCitationHandles: [],
              invalidCitationHandles: [],
              evidenceTexts: [],
              insufficientEvidenceExpected: item.expectedInsufficientEvidence,
              insufficientEvidenceActual: false,
            }),
            judgeMetrics: null,
            citedHandles: [],
            invalidCitationHandles: [],
            latencyMs: Date.now() - itemStarted,
            tokensUsed: 0,
            costUsd: 0,
            status: isBudget ? 'skipped_budget' : 'error',
            errorRedacted: String(redactMcpSecrets(msg.slice(0, 400))),
          });
          recordedResults.push(rec);
        } finally {
          clearTimeout(timer);
          runController.signal.removeEventListener('abort', onRunAbort);
        }
      });
    } finally {
      this.activeControllers.delete(run.id);
    }

    const summary = summarizeEvalResults({
      k,
      totalItems: items.length,
      results: recordedResults,
      judgeEnabled,
      judgeModel: judgeEnabled ? input.judgeModel ?? 'auto' : null,
      judgePromptVersion,
    });

    const finalStatus: EvalRunRecord['status'] = cancelled
      ? 'cancelled'
      : budgetExceeded
        ? 'budget_exceeded'
        : 'completed';

    let finalRun = (await this.store.updateRun(actor.tenantId, run.id, {
      status: finalStatus,
      costUsdTotal: costTotal,
      tokenTotal,
      summaryMetricsJson: summary,
      completedAt: new Date().toISOString(),
    }))!;

    let comparison: EvalRegressionComparison | null = null;
    if (baselineRunId && finalStatus === 'completed') {
      const baseRun = await this.store.findRunById(actor.tenantId, baselineRunId);
      if (baseRun && baseRun.summaryMetricsJson) {
        comparison = compareEvalRuns({
          baselineRun: baseRun,
          candidateRun: finalRun,
          thresholds: baselineThresholds ?? cfg.thresholds,
        });
        finalRun = (await this.store.updateRun(actor.tenantId, run.id, {
          gateStatus: comparison.gateStatus,
          regressionDetected: comparison.regressionDetected,
        }))!;
      }
    }

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: `eval.run_${finalStatus}`,
      resourceType: 'eval_run',
      resourceId: run.id,
      outcome: finalRun.regressionDetected ? 'denied' : 'allowed',
      requestId: actor.requestId,
      details: {
        status: finalStatus,
        gateStatus: finalRun.gateStatus,
        costUsdTotal: costTotal,
        tokenTotal,
        regressionDetected: finalRun.regressionDetected,
      },
    });

    return { run: finalRun, comparison };
  }

  private isItemPassed(
    det: EvalResultRecord['deterministicMetrics'],
    item: EvalDatasetItemRecord
  ): boolean {
    if (det.citationValidity !== null && det.citationValidity < 1) return false;
    if (item.expectedInsufficientEvidence && !det.insufficientEvidenceActual) return false;
    if (det.recallAtK !== null && det.recallAtK < 0.5) return false;
    if (det.answerCorrectness !== null && det.answerCorrectness < 0.25) return false;
    return true;
  }

  private async evaluateSingleItem(input: {
    actor: EvalActorContext;
    targetType: EvalTargetType;
    targetConfig: Record<string, unknown>;
    item: EvalDatasetItemRecord;
    k: number;
    signal: AbortSignal;
  }): Promise<ItemExecutionOutcome> {
    if (input.signal.aborted) {
      throw new AppError(499, 'REQUEST_CANCELLED', 'Evaluation item cancelled.');
    }

    const queryText = extractQueryText(input.item);

    // 1. RAG Evaluation (reuses Phase 6.3 RagService read-only; zero retrieval changes)
    if (input.targetType === 'rag') {
      if (!this.ragService) {
        throw new ServiceUnavailableError('RAG engine is not configured for RAG evaluation.');
      }
      const kbIds = Array.isArray(input.targetConfig.kbIds)
        ? input.targetConfig.kbIds.filter((v): v is string => typeof v === 'string')
        : undefined;
      const mode = (asNonEmptyString(input.targetConfig.ragMode) as RagMode | null) ?? 'hybrid';
      const searchOnly = Boolean(input.targetConfig.retrievalOnly);

      const ragActor = {
        userId: input.actor.userId,
        role: input.actor.role,
        tenantId: input.actor.tenantId,
        isAgentActor: true, // Eval can never elevate privileges
        requestId: input.actor.requestId,
      };

      if (searchOnly) {
        const res = await this.ragService.search(ragActor, {
          query: queryText,
          kbIds,
          topK: input.k,
          mode,
          requireSemantic: Boolean(input.targetConfig.requireSemantic),
          signal: input.signal,
        });
        const retrievedIds =
          input.item.expectedChunkIds.length > 0
            ? res.chunks.map((c) => c.chunkId)
            : res.chunks.map((c) => c.documentId);
        return {
          actualText: null,
          retrievedIds,
          citedDocIds: res.citations.map((c) => c.documentId),
          validCitationHandles: res.citations.map((c) => c.handle),
          invalidCitationHandles: [],
          evidenceTexts: res.chunks.map((c) => c.content),
          insufficientEvidenceActual: res.insufficientEvidence,
          outputRedacted: {
            mode,
            chunkCount: res.chunks.length,
            topScore: res.diagnostics.topScore,
            insufficientEvidence: res.insufficientEvidence,
            degradedMode: res.degradedMode,
          },
          tokensUsed: 0,
          costUsd: 0,
        };
      }

      const queryOut = await this.ragService.query(ragActor, {
        query: queryText,
        kbIds,
        topK: input.k,
        mode,
        requireSemantic: Boolean(input.targetConfig.requireSemantic),
        signal: input.signal,
      });
      const res = queryOut.body;
      const retrievedIds =
        input.item.expectedChunkIds.length > 0
          ? res.citations.map((c) => c.chunkId)
          : res.citations.map((c) => c.documentId);
      const validSet = new Set(res.citedHandles.map((h) => h.toLowerCase()));
      const citedDocIds = res.citations
        .filter((c) => validSet.has(c.handle.toLowerCase()))
        .map((c) => c.documentId);

      const tokensUsed =
        (res.provider?.inputTokens ?? 0) + (res.provider?.outputTokens ?? 0);
      return {
        actualText: res.answer,
        retrievedIds,
        citedDocIds,
        validCitationHandles: res.citedHandles,
        invalidCitationHandles: res.rejectedCitationHandles,
        evidenceTexts: res.citations.map((c) => c.snippet),
        insufficientEvidenceActual: res.insufficientEvidence,
        outputRedacted: {
          answer: res.answer.slice(0, 2000),
          grounded: res.grounded,
          insufficientEvidence: res.insufficientEvidence,
          degradedMode: res.degradedMode,
          provider: res.provider?.providerSlug ?? null,
          model: res.provider?.modelId ?? null,
        },
        tokensUsed,
        costUsd: Math.max(0, res.provider?.estimatedCostUsd ?? 0),
      };
    }

    // 2. Agent / Workflow Evaluation: STRICTLY read-only snapshot evaluation (zero side effects!)
    if (input.targetType === 'agent' || input.targetType === 'workflow') {
      const snap = (input.item.inputJson.recordedOutput ?? null) as Record<string, unknown> | null;
      const actualText =
        snap && typeof snap.answer === 'string'
          ? snap.answer
          : asNonEmptyString(input.item.inputJson.recordedAnswer);
      const retrievedIds = Array.isArray(snap?.retrievedIds)
        ? snap.retrievedIds.filter((v): v is string => typeof v === 'string')
        : [];
      const citedDocIds = Array.isArray(snap?.citedDocIds)
        ? snap.citedDocIds.filter((v): v is string => typeof v === 'string')
        : [];
      const validCitationHandles = Array.isArray(snap?.validCitationHandles)
        ? snap.validCitationHandles.filter((v): v is string => typeof v === 'string')
        : [];
      const invalidCitationHandles = Array.isArray(snap?.invalidCitationHandles)
        ? snap.invalidCitationHandles.filter((v): v is string => typeof v === 'string')
        : [];
      const evidenceTexts = Array.isArray(snap?.evidenceTexts)
        ? snap.evidenceTexts.filter((v): v is string => typeof v === 'string')
        : [];
      return {
        actualText,
        retrievedIds,
        citedDocIds,
        validCitationHandles,
        invalidCitationHandles,
        evidenceTexts,
        insufficientEvidenceActual: Boolean(snap?.insufficientEvidence),
        outputRedacted: {
          mode: 'recorded_snapshot_only',
          answer: actualText ? actualText.slice(0, 2000) : null,
        },
        tokensUsed: 0,
        costUsd: 0,
      };
    }

    // 3. Model / Prompt Evaluation (reuses Phase 2 ModelRouterService or offline test caller)
    const systemPrompt =
      asNonEmptyString(input.targetConfig.systemPrompt) ??
      'Answer accurately, concisely, and refuse when information is insufficient.';
    const messages: Phase2ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: queryText },
    ];
    const requestedProvider = asNonEmptyString(input.targetConfig.providerSlug);
    const requestedModel = asNonEmptyString(input.targetConfig.modelId);
    const promptVersion = asNonEmptyString(input.targetConfig.promptVersion);

    let out: EvalModelCallOutput;
    if (this.customModelCaller) {
      out = await this.customModelCaller({
        actor: input.actor,
        messages,
        requestedProvider,
        requestedModel,
        promptVersion,
        signal: input.signal,
      });
    } else if (this.modelRouter && this.providerRegistry) {
      const enabled = (await this.providerRegistry.listPublicProviders()).filter(
        (p) => p.isEnabled
      );
      if (enabled.length === 0) {
        throw new ServiceUnavailableError('No enabled AI provider is configured for evaluation.');
      }
      const res = await this.modelRouter.generateWithFallback({
        userId: input.actor.userId,
        mode: requestedProvider || requestedModel ? 'manual' : 'auto',
        requestedProvider: requestedProvider ?? undefined,
        requestedModel: requestedModel ?? undefined,
        messages,
        taskType: 'chat',
        signal: input.signal,
      });
      out = {
        text: res.result.text,
        providerSlug: res.decision.selectedProvider,
        modelId: res.decision.selectedModel,
        inputTokens: res.result.usage.inputTokens ?? 0,
        outputTokens: res.result.usage.outputTokens ?? 0,
        estimatedCostUsd: res.result.usage.estimatedCostUsd ?? 0,
      };
    } else {
      throw new ServiceUnavailableError('No model provider router is configured for evaluation.');
    }

    const tokensUsed = Math.max(0, out.inputTokens + out.outputTokens);
    await this.usageTracker.record({
      userId: input.actor.userId,
      tenantId: input.actor.tenantId,
      sessionId: input.actor.requestId,
      providerSlug: out.providerSlug,
      modelId: out.modelId,
      routingMode: requestedProvider || requestedModel ? 'manual' : 'auto',
      modality: 'research',
      usage: {
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        cachedInputTokens: null,
        totalTokens: tokensUsed,
        estimatedCostUsd: out.estimatedCostUsd,
        actualCostUsd: null,
        costSource: out.estimatedCostUsd > 0 ? 'registry_estimate' : 'unavailable',
      },
      durationMs: 0,
      status: 'ok',
      switchedViaFallback: false,
    });

    const evidenceTexts = Array.isArray(input.item.inputJson.evidenceTexts)
      ? input.item.inputJson.evidenceTexts.filter((v): v is string => typeof v === 'string')
      : [];

    return {
      actualText: out.text,
      retrievedIds: [],
      citedDocIds: [],
      validCitationHandles: [],
      invalidCitationHandles: [],
      evidenceTexts,
      insufficientEvidenceActual: /insufficient evidence|not enough information/i.test(out.text),
      outputRedacted: {
        answer: out.text.slice(0, 2000),
        provider: out.providerSlug,
        model: out.modelId,
        promptVersion,
      },
      tokensUsed,
      costUsd: Math.max(0, out.estimatedCostUsd),
    };
  }
}
