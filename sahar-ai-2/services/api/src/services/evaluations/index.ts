import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import {
  KnowledgeAuditService,
  KnowledgeIdempotencyStore,
  type KnowledgeAuditSink,
} from '../knowledge/index.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import type { RagService } from '../rag/ragService.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { EvalDatasetService, type EvalActorContext } from './datasets.js';
import { EvalJudgeService, type EvalJudgeCaller } from './judge.js';
import { EvalRunnerService, type EvalModelCaller } from './runner.js';
import { EvalStore } from './store.js';

export type { EvalActorContext, EvalDatasetExportBundle } from './datasets.js';
export type { EvalJudgeCaller, EvalJudgeCallInput, EvalJudgeCallOutput } from './judge.js';
export type { EvalModelCaller, EvalModelCallInput, EvalModelCallOutput } from './runner.js';
export {
  EVAL_METRIC_FORMULAS_VERSION,
  LLM_JUDGE_DISCLAIMER,
  computeRecallAtK,
  computePrecisionAtK,
  computeMrr,
  computeNdcgAtK,
  computeCitationMetrics,
  computeAnswerOverlapMetrics,
  computeGroundednessMetrics,
  evaluateItemDeterministic,
  summarizeEvalResults,
} from './metrics.js';
export { DEFAULT_EVAL_THRESHOLDS, compareEvalRuns } from './comparator.js';
export { normalizeAndHashDatasetItems, MAX_EVAL_DATASET_ITEMS } from './datasets.js';

export interface EvaluationEngineBundle {
  store: EvalStore;
  datasets: EvalDatasetService;
  runner: EvalRunnerService;
  judge: EvalJudgeService;
  audit: KnowledgeAuditService;
}

export function createEvaluationEngine(deps: {
  dbManager: DatabaseManager;
  redisManager: RedisManager | null;
  ragService: RagService | null;
  modelRouter: ModelRouterService | null;
  providerRegistry: ProviderRegistryService | null;
  usageTracker: UsageTrackerService;
  strictMode: boolean;
  auditSink?: KnowledgeAuditSink;
  modelCaller?: EvalModelCaller;
  judgeCaller?: EvalJudgeCaller;
}): EvaluationEngineBundle {
  const store = new EvalStore({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
  });
  const audit = new KnowledgeAuditService({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
    auditSink: deps.auditSink,
  });
  const idempotency = new KnowledgeIdempotencyStore({
    redisManager: deps.redisManager,
    strictMode: deps.strictMode,
  });
  const datasets = new EvalDatasetService({ store, audit });
  const judge = new EvalJudgeService({
    modelRouter: deps.modelRouter,
    providerRegistry: deps.providerRegistry,
    usageTracker: deps.usageTracker,
    customCaller: deps.judgeCaller,
  });
  const runner = new EvalRunnerService({
    store,
    ragService: deps.ragService,
    modelRouter: deps.modelRouter,
    providerRegistry: deps.providerRegistry,
    usageTracker: deps.usageTracker,
    judge,
    audit,
    idempotency,
    customModelCaller: deps.modelCaller,
  });

  return { store, datasets, runner, judge, audit };
}
