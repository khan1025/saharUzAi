import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import type { EmbeddingProvider } from '../memory/embeddingProvider.js';
import type { AttachmentSecurityService } from '../storage/objectStorage.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { KnowledgeAuditService, type KnowledgeAuditSink } from './audit.js';
import { KnowledgeDocumentService } from './documentService.js';
import { KnowledgeIdempotencyStore } from './idempotency.js';
import { KnowledgeIngestionWorker } from './ingestionWorker.js';
import { KnowledgeBaseRegistry } from './kbRegistry.js';
import type { PdfTextExtractor } from './parser.js';
import { KnowledgeStore, type KnowledgeTxFaultHook } from './store.js';

export type { KnowledgeAuditSink, KnowledgeAuditEvent, KnowledgeAuditEntry } from './audit.js';
export type { KnowledgeTxFaultHook, KnowledgeActorContext, KnowledgeSearchableChunk } from './store.js';
export type { PdfTextExtractor } from './parser.js';
export { KnowledgeAuditService, KnowledgeIdempotencyStore, KnowledgeBaseRegistry, KnowledgeStore };
export { fenceUntrustedKnowledgeContent, scanChunkForPromptInjection } from './injectionScanner.js';
export { chunkKnowledgeSegments, estimateTokenCount } from './chunker.js';
export { parseKnowledgeDocument, normalizeKnowledgeText, computeContentSha256 } from './parser.js';

export interface KnowledgeEngineBundle {
  store: KnowledgeStore;
  audit: KnowledgeAuditService;
  idempotency: KnowledgeIdempotencyStore;
  kbRegistry: KnowledgeBaseRegistry;
  documents: KnowledgeDocumentService;
  ingestion: KnowledgeIngestionWorker;
}

export function createKnowledgeEngine(deps: {
  dbManager: DatabaseManager;
  redisManager: RedisManager | null;
  attachmentService: AttachmentSecurityService;
  embeddingProvider: EmbeddingProvider;
  usageTracker: UsageTrackerService;
  strictMode: boolean;
  auditSink?: KnowledgeAuditSink;
  pdfExtractor?: PdfTextExtractor;
  txFaultHook?: KnowledgeTxFaultHook;
}): KnowledgeEngineBundle {
  const store = new KnowledgeStore({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
    txFaultHook: deps.txFaultHook,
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
  const kbRegistry = new KnowledgeBaseRegistry({ store, audit });
  const documents = new KnowledgeDocumentService({
    store,
    kbRegistry,
    attachmentService: deps.attachmentService,
    audit,
  });
  const ingestion = new KnowledgeIngestionWorker({
    store,
    kbRegistry,
    attachmentService: deps.attachmentService,
    embeddingProvider: deps.embeddingProvider,
    usageTracker: deps.usageTracker,
    audit,
    pdfExtractor: deps.pdfExtractor,
  });

  return { store, audit, idempotency, kbRegistry, documents, ingestion };
}
