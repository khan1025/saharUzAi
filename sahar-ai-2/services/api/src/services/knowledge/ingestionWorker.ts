import type { KnowledgeIngestionJobRecord } from '@sahar-ai/contracts';
import { AppError, NotFoundError } from '../../lib/errors.js';
import {
  REQUIRED_EMBEDDING_DIMENSIONS,
  validateEmbeddingVector,
  type EmbeddingProvider,
} from '../memory/embeddingProvider.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { AttachmentSecurityService } from '../storage/objectStorage.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import type { KnowledgeAuditService } from './audit.js';
import { chunkKnowledgeSegments, estimateTokenCount } from './chunker.js';
import type { KnowledgeBaseRegistry } from './kbRegistry.js';
import { parseKnowledgeDocument, type PdfTextExtractor } from './parser.js';
import type {
  KnowledgeActorContext,
  KnowledgeChunkInsertInput,
  KnowledgeStore,
} from './store.js';

export interface IngestionRunResult {
  job: KnowledgeIngestionJobRecord;
  outcome: 'indexed' | 'deduplicated' | 'failed' | 'skipped';
  chunkCount: number;
  injectionWarningCount: number;
  duplicateOfDocumentId: string | null;
}

/**
 * Layer L2 Leased Document Ingestion Pipeline Worker.
 * Pipeline steps (fail-closed):
 *   1. Lease job (`FOR UPDATE SKIP LOCKED` in PG)
 *   2. Re-check KB & document exist and are unarchived
 *   3. Load attachment & re-verify ownership + `scanStatus === 'clean'`
 *   4. Parse & normalize content safely (XXE-free, bounded zip, MIME-checked)
 *   5. SHA-256 content dedupe per (tenant, KB)
 *   6. Deterministic chunking + prompt-injection flagging
 *   7. Embedding generation via EmbeddingProvider (1536 dims, NO fake vectors)
 *   8. Meter embedding tokens to `usage_events` (`modality: 'embedding'`)
 *   9. Atomic DB tx: persist chunks, deactivate old version chunks, swap `active_version_id`
 *  10. Mark `indexed` ONLY after every step succeeds; record mandatory audit.
 */
export class KnowledgeIngestionWorker {
  private readonly store: KnowledgeStore;
  private readonly kbRegistry: KnowledgeBaseRegistry;
  private readonly attachmentService: AttachmentSecurityService;
  private readonly embeddingProvider: EmbeddingProvider;
  private readonly usageTracker: UsageTrackerService;
  private readonly audit: KnowledgeAuditService;
  private readonly pdfExtractor?: PdfTextExtractor;
  private readonly workerId: string;

  constructor(deps: {
    store: KnowledgeStore;
    kbRegistry: KnowledgeBaseRegistry;
    attachmentService: AttachmentSecurityService;
    embeddingProvider: EmbeddingProvider;
    usageTracker: UsageTrackerService;
    audit: KnowledgeAuditService;
    pdfExtractor?: PdfTextExtractor;
    workerId?: string;
  }) {
    this.store = deps.store;
    this.kbRegistry = deps.kbRegistry;
    this.attachmentService = deps.attachmentService;
    this.embeddingProvider = deps.embeddingProvider;
    this.usageTracker = deps.usageTracker;
    this.audit = deps.audit;
    this.pdfExtractor = deps.pdfExtractor;
    this.workerId = deps.workerId ?? `kb-worker-${process.pid}`;
  }

  public async processJob(
    tenantId: string,
    jobId: string,
    requestId?: string | null
  ): Promise<IngestionRunResult> {
    const claimed = await this.store.claimJob(tenantId, jobId, this.workerId);
    if (!claimed) {
      const existing = await this.store.findJobById(tenantId, jobId);
      if (!existing) throw new NotFoundError('Knowledge ingestion job not found');
      return {
        job: existing,
        outcome: 'skipped',
        chunkCount: 0,
        injectionWarningCount: 0,
        duplicateOfDocumentId: null,
      };
    }

    const kb = await this.store.findBaseById(tenantId, claimed.kbId);
    const doc = await this.store.findDocumentById(tenantId, claimed.documentId);
    const version = await this.store.findVersionById(tenantId, claimed.versionId);

    const failStep = async (
      errorCode: string,
      rawMessage: string,
      docStatus: 'failed' | 'rejected' = 'failed',
      retryable = true
    ): Promise<IngestionRunResult> => {
      const safeMessage = redactMcpSecrets(rawMessage).slice(0, 500);
      const canRetry = retryable && claimed.attempt < claimed.maxAttempts;
      const backoffMs = Math.min(30_000, 1000 * Math.pow(2, Math.max(0, claimed.attempt - 1)));

      // Preserve previously active indexed version on the document when a newer version fails!
      await this.store.updateVersionStatus(tenantId, claimed.versionId, {
        status: docStatus,
        errorCode,
        errorMessageRedacted: safeMessage,
      });

      if (doc && !doc.activeVersionId) {
        await this.store.updateDocument(tenantId, doc.id, { status: docStatus });
      }

      const updatedJob = await this.store.updateJob(tenantId, claimed.id, {
        status: canRetry ? 'queued' : 'failed',
        stage: canRetry ? 'retry_scheduled' : 'failed',
        leaseOwner: null,
        leaseExpiresAt: null,
        nextRunAt: new Date(Date.now() + backoffMs),
        lastErrorCode: errorCode,
        lastErrorRedacted: safeMessage,
        completedAt: canRetry ? null : new Date(),
      });

      await this.audit.recordMandatoryAudit({
        actorUserId: version?.createdByUserId ?? doc?.ownerId ?? null,
        actorRole: null,
        tenantId,
        eventType: 'knowledge.ingestion.failed',
        resourceType: 'knowledge_document',
        resourceId: claimed.documentId,
        outcome: 'error',
        requestId: requestId ?? null,
        details: {
          jobId: claimed.id,
          versionId: claimed.versionId,
          errorCode,
          attempt: claimed.attempt,
          retryScheduled: canRetry,
        },
      });

      return {
        job: updatedJob,
        outcome: 'failed',
        chunkCount: 0,
        injectionWarningCount: 0,
        duplicateOfDocumentId: null,
      };
    };

    if (!kb || kb.archivedAt || !doc || doc.archivedAt || !version) {
      return failStep(
        'RESOURCE_MISSING_OR_ARCHIVED',
        'Knowledge base, document, or version is missing or archived.',
        'failed',
        false
      );
    }

    if (!version.attachmentId) {
      return failStep('ATTACHMENT_MISSING', 'Document version has no attachment reference.', 'failed', false);
    }

    try {
      // Stage: scanning / clean verification
      await this.store.updateJob(tenantId, claimed.id, { stage: 'verifying_attachment' });
      await this.store.updateVersionStatus(tenantId, version.id, { status: 'processing' });
      if (!doc.activeVersionId) {
        await this.store.updateDocument(tenantId, doc.id, { status: 'processing' });
      }

      let attachmentBlob: Awaited<ReturnType<AttachmentSecurityService['getAuthorizedBlob']>>;
      try {
        attachmentBlob = await this.attachmentService.getAuthorizedBlob(
          doc.ownerId,
          version.attachmentId
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Storage retrieval failed';
        const isNotClean = /not cleared/i.test(msg);
        return failStep(
          isNotClean ? 'ATTACHMENT_NOT_CLEAN' : 'STORAGE_READ_FAILED',
          msg,
          isNotClean ? 'rejected' : 'failed',
          !isNotClean
        );
      }

      if (attachmentBlob.metadata.scanStatus !== 'clean') {
        return failStep(
          'ATTACHMENT_NOT_CLEAN',
          `Attachment scan status is "${attachmentBlob.metadata.scanStatus}".`,
          'rejected',
          false
        );
      }

      // Stage: parsing & normalization
      await this.store.updateJob(tenantId, claimed.id, { stage: 'parsing' });
      const parsed = await parseKnowledgeDocument({
        buffer: attachmentBlob.data,
        mimeType: attachmentBlob.metadata.mimeType,
        pdfExtractor: this.pdfExtractor,
      });

      // Stage: SHA-256 content dedupe per (tenant, KB)
      const duplicate = await this.store.findDuplicateByContentHash(
        tenantId,
        kb.id,
        parsed.contentSha256,
        doc.id
      );
      if (duplicate) {
        const mergedMeta = {
          ...version.metadata,
          parserName: parsed.parserName,
          deduplicatedFromDocumentId: duplicate.id,
        };
        await this.store.updateVersionStatus(tenantId, version.id, {
          status: 'rejected',
          contentSha256: parsed.contentSha256,
          errorCode: 'DUPLICATE_CONTENT',
          errorMessageRedacted: `Identical content already indexed in document ${duplicate.id}.`,
          metadata: mergedMeta,
        });
        if (!doc.activeVersionId) {
          await this.store.updateDocument(tenantId, doc.id, {
            status: 'rejected',
            metadata: { ...doc.metadata, duplicateOfDocumentId: duplicate.id },
          });
        }
        const completedJob = await this.store.updateJob(tenantId, claimed.id, {
          status: 'completed',
          stage: 'deduplicated',
          leaseOwner: null,
          leaseExpiresAt: null,
          lastErrorCode: 'DUPLICATE_CONTENT',
          lastErrorRedacted: `Duplicate of ${duplicate.id}`,
          completedAt: new Date(),
        });
        await this.audit.recordMandatoryAudit({
          actorUserId: version.createdByUserId,
          actorRole: null,
          tenantId,
          eventType: 'knowledge.ingestion.deduplicated',
          resourceType: 'knowledge_document',
          resourceId: doc.id,
          outcome: 'allowed',
          requestId: requestId ?? null,
          details: { duplicateOfDocumentId: duplicate.id, contentSha256: parsed.contentSha256 },
        });
        return {
          job: completedJob,
          outcome: 'deduplicated',
          chunkCount: 0,
          injectionWarningCount: 0,
          duplicateOfDocumentId: duplicate.id,
        };
      }

      // Stage: deterministic chunking + prompt-injection scan
      await this.store.updateJob(tenantId, claimed.id, { stage: 'chunking' });
      const generatedChunks = chunkKnowledgeSegments(parsed.segments, {
        chunkSizeTokens: kb.chunkSizeTokens,
        chunkOverlapTokens: kb.chunkOverlapTokens,
      });

      // Stage: embedding generation (fail closed — zero fake/random vectors)
      await this.store.updateJob(tenantId, claimed.id, { stage: 'indexing' });
      await this.store.updateVersionStatus(tenantId, version.id, {
        status: 'indexing',
        contentSha256: parsed.contentSha256,
      });
      if (!doc.activeVersionId) {
        await this.store.updateDocument(tenantId, doc.id, { status: 'indexing' });
      }

      if (!this.embeddingProvider.isConfigured) {
        return failStep(
          'EMBEDDING_PROVIDER_NOT_CONFIGURED',
          'Embedding provider is not configured. Configure GEMINI_API_KEY / EMBEDDING_API_KEY to enable indexing.',
          'failed',
          false
        );
      }

      if (this.embeddingProvider.dimensions !== REQUIRED_EMBEDDING_DIMENSIONS) {
        return failStep(
          'EMBEDDING_DIMENSION_MISMATCH',
          `Embedding provider dimensions (${this.embeddingProvider.dimensions}) do not match required ${REQUIRED_EMBEDDING_DIMENSIONS}.`,
          'failed',
          false
        );
      }

      const startMs = Date.now();
      let totalEmbeddingTokens = 0;
      const chunksToPersist: KnowledgeChunkInsertInput[] = [];

      for (const chunk of generatedChunks) {
        const rawVec = await this.embeddingProvider.embedText(chunk.content);
        if (!rawVec) {
          return failStep(
            'EMBEDDING_GENERATION_FAILED',
            `Embedding generation failed or returned invalid vector for chunk ${chunk.chunkIndex}.`,
            'failed',
            true
          );
        }
        const validated = validateEmbeddingVector(rawVec, REQUIRED_EMBEDDING_DIMENSIONS);
        if (!validated) {
          return failStep(
            'EMBEDDING_DIMENSION_MISMATCH',
            `Embedding vector for chunk ${chunk.chunkIndex} failed ${REQUIRED_EMBEDDING_DIMENSIONS}-dim validation.`,
            'failed',
            false
          );
        }
        totalEmbeddingTokens += estimateTokenCount(chunk.content);
        chunksToPersist.push({
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          contentSha256: chunk.contentSha256,
          headingPath: chunk.headingPath,
          pageNumber: chunk.pageNumber,
          sheetRange: chunk.sheetRange,
          charStart: chunk.charStart,
          charEnd: chunk.charEnd,
          tokenCount: chunk.tokenCount,
          injectionWarning: chunk.injectionWarning,
          injectionPatterns: chunk.injectionPatterns,
          embedding: validated,
          embeddingModel: this.embeddingProvider.modelName ?? kb.embeddingModel,
          embeddingDimensions: REQUIRED_EMBEDDING_DIMENSIONS,
          metadata: {
            parserName: parsed.parserName,
          },
        });
      }

      // Meter embedding token usage into existing `usage_events` table
      await this.usageTracker.record({
        userId: doc.ownerId,
        tenantId,
        providerSlug: this.embeddingProvider.providerName,
        modelId: this.embeddingProvider.modelName ?? kb.embeddingModel,
        modality: 'embedding',
        routingMode: 'manual',
        usage: {
          inputTokens: totalEmbeddingTokens,
          outputTokens: 0,
          cachedInputTokens: null,
          totalTokens: totalEmbeddingTokens,
          actualCostUsd: null,
          estimatedCostUsd: null,
          costSource: 'unavailable',
        },
        durationMs: Date.now() - startMs,
        status: 'ok',
        switchedViaFallback: false,
        sessionId: claimed.id,
        idempotencyKey: `kb-embed:${claimed.id}:${claimed.attempt}`,
      });

      // Stage: atomic transactional commit & active_version_id swap
      await this.store.updateJob(tenantId, claimed.id, { stage: 'committing' });
      const committed = await this.store.commitIndexedVersionTransaction({
        tenantId,
        documentId: doc.id,
        versionId: version.id,
        contentSha256: parsed.contentSha256,
        embeddingProvider: this.embeddingProvider.providerName,
        embeddingModel: this.embeddingProvider.modelName ?? kb.embeddingModel,
        embeddingDimensions: REQUIRED_EMBEDDING_DIMENSIONS,
        chunks: chunksToPersist,
        metadata: {
          ...version.metadata,
          parserName: parsed.parserName,
          embeddingTokens: totalEmbeddingTokens,
        },
      });

      const finishedJob = await this.store.updateJob(tenantId, claimed.id, {
        status: 'completed',
        stage: 'indexed',
        leaseOwner: null,
        leaseExpiresAt: null,
        lastErrorCode: null,
        lastErrorRedacted: null,
        completedAt: new Date(),
      });

      const injectionWarningCount = committed.version.injectionWarningCount;
      await this.audit.recordMandatoryAudit({
        actorUserId: version.createdByUserId,
        actorRole: null,
        tenantId,
        eventType: 'knowledge.ingestion.indexed',
        resourceType: 'knowledge_document',
        resourceId: doc.id,
        outcome: 'allowed',
        requestId: requestId ?? null,
        details: {
          kbId: kb.id,
          versionId: version.id,
          jobId: finishedJob.id,
          chunkCount: chunksToPersist.length,
          injectionWarningCount,
          embeddingTokens: totalEmbeddingTokens,
          embeddingModel: this.embeddingProvider.modelName ?? kb.embeddingModel,
        },
      });

      return {
        job: finishedJob,
        outcome: 'indexed',
        chunkCount: chunksToPersist.length,
        injectionWarningCount,
        duplicateOfDocumentId: null,
      };
    } catch (err) {
      if (err instanceof AppError) {
        const retryable = err.statusCode >= 500 || err.statusCode === 429;
        return failStep(err.code, err.message, err.statusCode === 422 ? 'rejected' : 'failed', retryable);
      }
      return failStep(
        'INGESTION_ERROR',
        err instanceof Error ? err.message : 'Unexpected ingestion pipeline error.',
        'failed',
        true
      );
    }
  }

  public async getJob(actor: KnowledgeActorContext, jobId: string): Promise<KnowledgeIngestionJobRecord> {
    const job = await this.store.findJobById(actor.tenantId, jobId);
    if (!job) throw new NotFoundError('Knowledge ingestion job not found');
    await this.kbRegistry.requireAccess(actor, job.kbId, 'reader');
    return job;
  }

  public async listJobs(
    actor: KnowledgeActorContext,
    filters: { kbId?: string; documentId?: string; status?: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' }
  ): Promise<KnowledgeIngestionJobRecord[]> {
    if (filters.kbId) {
      await this.kbRegistry.requireAccess(actor, filters.kbId, 'reader');
    }
    const jobs = await this.store.listJobs({
      tenantId: actor.tenantId,
      kbId: filters.kbId,
      documentId: filters.documentId,
      status: filters.status,
    });
    const out: KnowledgeIngestionJobRecord[] = [];
    const allowedKbCache = new Map<string, boolean>();
    for (const j of jobs) {
      let ok = allowedKbCache.get(j.kbId);
      if (ok === undefined) {
        try {
          await this.kbRegistry.requireAccess(actor, j.kbId, 'reader');
          ok = true;
        } catch {
          ok = false;
        }
        allowedKbCache.set(j.kbId, ok);
      }
      if (ok) out.push(j);
    }
    return out;
  }

  public async retryJob(
    actor: KnowledgeActorContext,
    jobId: string,
    processImmediately = false
  ): Promise<KnowledgeIngestionJobRecord | IngestionRunResult> {
    const job = await this.store.findJobById(actor.tenantId, jobId);
    if (!job) throw new NotFoundError('Knowledge ingestion job not found');
    await this.kbRegistry.requireAccess(actor, job.kbId, 'editor');

    const requeued = await this.store.requeueFailedJob(actor.tenantId, jobId);
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.ingestion.retry_requested',
      resourceType: 'knowledge_ingestion_job',
      resourceId: job.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { documentId: job.documentId, versionId: job.versionId },
    });

    if (processImmediately) {
      return this.processJob(actor.tenantId, requeued.id, actor.requestId);
    }
    return requeued;
  }
}
