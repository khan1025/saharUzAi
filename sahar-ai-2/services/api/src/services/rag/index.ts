import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import {
  KnowledgeAuditService,
  KnowledgeIdempotencyStore,
  type KnowledgeAuditSink,
  type KnowledgeEngineBundle,
} from '../knowledge/index.js';
import type { EmbeddingProvider } from '../memory/embeddingProvider.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { GroundedGenerator, type RagModelCaller } from './groundedGenerator.js';
import { HybridRetriever } from './hybridRetriever.js';
import { RagQueryPlanner, type RagActorContext } from './queryPlanner.js';
import { RagService } from './ragService.js';
import { DeterministicRagReranker, type RagReranker } from './reranker.js';
import { RagTelemetryStore } from './telemetry.js';

export type { RagActorContext } from './queryPlanner.js';
export type { RagModelCaller, RagModelCallInput, RagModelCallOutput } from './groundedGenerator.js';
export { DeterministicRagReranker, type RagReranker, type RerankedRagChunk } from './reranker.js';
export { validateAndSanitizeCitations } from './groundedGenerator.js';
export { normalizeRagQuery, isDocumentVisibleToActor } from './queryPlanner.js';
export { assembleRagContext } from './contextAssembler.js';
export { DEFAULT_RAG_CONFIG } from './telemetry.js';

export interface RagEngineBundle {
  service: RagService;
  telemetry: RagTelemetryStore;
  audit: KnowledgeAuditService;
}

export function createRagEngine(deps: {
  dbManager: DatabaseManager;
  redisManager: RedisManager | null;
  knowledgeEngine: KnowledgeEngineBundle;
  embeddingProvider: EmbeddingProvider;
  modelRouter: ModelRouterService | null;
  providerRegistry: ProviderRegistryService | null;
  usageTracker: UsageTrackerService;
  strictMode: boolean;
  auditSink?: KnowledgeAuditSink;
  modelCaller?: RagModelCaller;
  reranker?: RagReranker;
}): RagEngineBundle {
  const audit = deps.auditSink
    ? new KnowledgeAuditService({
        dbManager: deps.dbManager,
        strictMode: deps.strictMode,
        auditSink: deps.auditSink,
      })
    : deps.knowledgeEngine.audit;

  const idempotency = new KnowledgeIdempotencyStore({
    redisManager: deps.redisManager,
    strictMode: deps.strictMode,
  });

  const planner = new RagQueryPlanner({
    kbRegistry: deps.knowledgeEngine.kbRegistry,
    audit,
  });

  const retriever = new HybridRetriever({
    dbManager: deps.dbManager,
    knowledgeStore: deps.knowledgeEngine.store,
    embeddingProvider: deps.embeddingProvider,
    usageTracker: deps.usageTracker,
    strictMode: deps.strictMode,
  });

  const reranker = deps.reranker ?? new DeterministicRagReranker();

  const generator = new GroundedGenerator({
    modelRouter: deps.modelRouter,
    providerRegistry: deps.providerRegistry,
    usageTracker: deps.usageTracker,
    customModelCaller: deps.modelCaller,
  });

  const telemetry = new RagTelemetryStore({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
  });

  const service = new RagService({
    planner,
    retriever,
    reranker,
    generator,
    telemetry,
    knowledgeStore: deps.knowledgeEngine.store,
    audit,
    idempotency,
    getBackendLabel: () => (deps.dbManager.isConfigured() ? 'postgres_pgvector' : 'dev_memory_simulation'),
  });

  return { service, telemetry, audit };
}
