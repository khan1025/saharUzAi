import type {
  KnowledgeChunkRecord,
  KnowledgeDocumentRecord,
  KnowledgeDocumentStatus,
  KnowledgeDocumentVersionRecord,
  KnowledgeIngestionJobRecord,
  KnowledgeVisibility,
} from '@sahar-ai/contracts';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors.js';
import type { AttachmentSecurityService } from '../storage/objectStorage.js';
import type { KnowledgeAuditService } from './audit.js';
import type { KnowledgeBaseRegistry } from './kbRegistry.js';
import { KNOWLEDGE_ALLOWED_MIMES } from './parser.js';
import type { KnowledgeActorContext, KnowledgeStore } from './store.js';

export const KNOWLEDGE_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Layer L2 Document Registration, Version History, Metadata, and Retention Service.
 * Hard security gate: ONLY attachments with `scanStatus === 'clean'` owned by the actor
 * (verified via Phase 3 AttachmentSecurityService) may enter the ingestion queue.
 */
export class KnowledgeDocumentService {
  private readonly store: KnowledgeStore;
  private readonly kbRegistry: KnowledgeBaseRegistry;
  private readonly attachmentService: AttachmentSecurityService;
  private readonly audit: KnowledgeAuditService;

  constructor(deps: {
    store: KnowledgeStore;
    kbRegistry: KnowledgeBaseRegistry;
    attachmentService: AttachmentSecurityService;
    audit: KnowledgeAuditService;
  }) {
    this.store = deps.store;
    this.kbRegistry = deps.kbRegistry;
    this.attachmentService = deps.attachmentService;
    this.audit = deps.audit;
  }

  /**
   * Re-verifies attachment ownership, size, MIME allowlist, and mandatory `scanStatus === 'clean'`.
   * Fails closed on any cross-tenant reference or non-clean scan state.
   */
  private async verifyCleanAttachmentForActor(
    actor: KnowledgeActorContext,
    attachmentId: string
  ) {
    let loaded: Awaited<ReturnType<AttachmentSecurityService['getAuthorizedBlob']>>;
    try {
      loaded = await this.attachmentService.getAuthorizedBlob(actor.userId, attachmentId);
    } catch (err) {
      // Distinguish non-clean scan error cleanly if possible
      if (err instanceof ForbiddenError && /not cleared/i.test(err.message)) {
        await this.audit.recordMandatoryAudit({
          actorUserId: actor.userId,
          actorRole: actor.role,
          tenantId: actor.tenantId,
          eventType: 'knowledge.document.rejected_not_clean',
          resourceType: 'attachment',
          resourceId: attachmentId,
          outcome: 'denied',
          requestId: actor.requestId,
        });
        throw new AppError(
          422,
          'ATTACHMENT_NOT_CLEAN',
          'Attachment has not passed malware scanning and cannot enter knowledge ingestion.'
        );
      }
      throw err;
    }

    const { metadata } = loaded;
    if (metadata.scanStatus !== 'clean') {
      await this.audit.recordMandatoryAudit({
        actorUserId: actor.userId,
        actorRole: actor.role,
        tenantId: actor.tenantId,
        eventType: 'knowledge.document.rejected_not_clean',
        resourceType: 'attachment',
        resourceId: attachmentId,
        outcome: 'denied',
        requestId: actor.requestId,
        details: { scanStatus: metadata.scanStatus },
      });
      throw new AppError(
        422,
        'ATTACHMENT_NOT_CLEAN',
        `Attachment scan status is "${metadata.scanStatus}". Only "clean" files may be ingested.`
      );
    }

    if (!KNOWLEDGE_ALLOWED_MIMES.has(metadata.mimeType)) {
      throw new AppError(
        422,
        'UNSUPPORTED_MIME_TYPE',
        `Unsupported MIME type for knowledge ingestion: ${metadata.mimeType}`
      );
    }
    if (metadata.sizeBytes <= 0 || metadata.sizeBytes > KNOWLEDGE_MAX_DOCUMENT_BYTES) {
      throw new ValidationError(
        `Document size must be between 1 byte and ${KNOWLEDGE_MAX_DOCUMENT_BYTES} bytes.`
      );
    }
    return metadata;
  }

  public async registerDocument(
    actor: KnowledgeActorContext,
    kbId: string,
    input: {
      attachmentId: string;
      title?: string;
      visibility?: KnowledgeVisibility;
      allowedRoles?: string[];
      metadata?: Record<string, unknown>;
      idempotencyKey?: string | null;
    }
  ): Promise<{
    document: KnowledgeDocumentRecord;
    version: KnowledgeDocumentVersionRecord;
    job: KnowledgeIngestionJobRecord;
  }> {
    const kb = await this.kbRegistry.requireAccess(actor, kbId, 'editor');
    if (kb.archivedAt) {
      throw new AppError(409, 'KB_ARCHIVED', 'Cannot register documents in an archived knowledge base.');
    }

    const attachment = await this.verifyCleanAttachmentForActor(actor, input.attachmentId);
    const title = (input.title?.trim() || attachment.filename).slice(0, 240);

    const document = await this.store.createDocument({
      tenantId: actor.tenantId,
      kbId: kb.id,
      ownerId: actor.userId,
      attachmentId: attachment.id,
      title,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      sha256: attachment.sha256,
      storageUri: attachment.downloadPath,
      visibility: input.visibility ?? kb.visibility,
      allowedRoles: input.allowedRoles ?? kb.allowedRoles,
      status: 'queued',
      metadata: {
        ...(input.metadata ?? {}),
        sourceFilename: attachment.filename,
        scanStatus: attachment.scanStatus,
      },
    });

    const version = await this.store.createVersion({
      tenantId: actor.tenantId,
      documentId: document.id,
      attachmentId: attachment.id,
      sha256: attachment.sha256,
      mimeType: attachment.mimeType,
      byteSize: attachment.sizeBytes,
      status: 'queued',
      metadata: { sourceFilename: attachment.filename },
      createdByUserId: actor.userId,
    });

    const job = await this.store.createJob({
      tenantId: actor.tenantId,
      kbId: kb.id,
      documentId: document.id,
      versionId: version.id,
      idempotencyKey: input.idempotencyKey ?? null,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.document.registered',
      resourceType: 'knowledge_document',
      resourceId: document.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        kbId: kb.id,
        versionId: version.id,
        jobId: job.id,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      },
    });

    return { document, version, job };
  }

  /**
   * Adds a new version to an existing document while keeping the current active version
   * untouched until the new version finishes parsing, chunking, embedding, and atomic swap.
   */
  public async addDocumentVersion(
    actor: KnowledgeActorContext,
    docId: string,
    input: {
      attachmentId: string;
      metadata?: Record<string, unknown>;
      idempotencyKey?: string | null;
    }
  ): Promise<{
    document: KnowledgeDocumentRecord;
    version: KnowledgeDocumentVersionRecord;
    job: KnowledgeIngestionJobRecord;
  }> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    const kb = await this.kbRegistry.requireAccess(actor, doc.kbId, 'editor');
    if (kb.archivedAt || doc.archivedAt) {
      throw new AppError(409, 'DOCUMENT_ARCHIVED', 'Cannot add versions to an archived document.');
    }

    const attachment = await this.verifyCleanAttachmentForActor(actor, input.attachmentId);

    const version = await this.store.createVersion({
      tenantId: actor.tenantId,
      documentId: doc.id,
      attachmentId: attachment.id,
      sha256: attachment.sha256,
      mimeType: attachment.mimeType,
      byteSize: attachment.sizeBytes,
      status: 'queued',
      metadata: {
        ...(input.metadata ?? {}),
        sourceFilename: attachment.filename,
      },
      createdByUserId: actor.userId,
    });

    const job = await this.store.createJob({
      tenantId: actor.tenantId,
      kbId: kb.id,
      documentId: doc.id,
      versionId: version.id,
      idempotencyKey: input.idempotencyKey ?? null,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.document.version_added',
      resourceType: 'knowledge_document',
      resourceId: doc.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        kbId: kb.id,
        versionId: version.id,
        versionNumber: version.versionNumber,
        jobId: job.id,
      },
    });

    return { document: doc, version, job };
  }

  public async reindexDocument(
    actor: KnowledgeActorContext,
    docId: string,
    idempotencyKey?: string | null
  ): Promise<{
    document: KnowledgeDocumentRecord;
    version: KnowledgeDocumentVersionRecord;
    job: KnowledgeIngestionJobRecord;
  }> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'editor');
    if (doc.archivedAt) {
      throw new AppError(409, 'DOCUMENT_ARCHIVED', 'Archived documents cannot be reindexed.');
    }
    if (!doc.attachmentId) {
      throw new ValidationError('Document has no source attachment available for reindexing.');
    }

    return this.addDocumentVersion(actor, doc.id, {
      attachmentId: doc.attachmentId,
      metadata: { reindex: true },
      idempotencyKey,
    });
  }

  public async listDocuments(
    actor: KnowledgeActorContext,
    kbId: string,
    filters: {
      status?: KnowledgeDocumentStatus;
      search?: string;
      includeArchived?: boolean;
    }
  ): Promise<KnowledgeDocumentRecord[]> {
    await this.kbRegistry.requireAccess(actor, kbId, 'reader');
    return this.store.listDocuments({
      tenantId: actor.tenantId,
      kbId,
      status: filters.status,
      search: filters.search,
      includeArchived: filters.includeArchived,
    });
  }

  public async getDocumentDetail(
    actor: KnowledgeActorContext,
    docId: string
  ): Promise<{
    document: KnowledgeDocumentRecord;
    versions: KnowledgeDocumentVersionRecord[];
    jobs: KnowledgeIngestionJobRecord[];
  }> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'reader');
    const [versions, jobs] = await Promise.all([
      this.store.listVersions(actor.tenantId, doc.id),
      this.store.listJobs({ tenantId: actor.tenantId, documentId: doc.id }),
    ]);
    return { document: doc, versions, jobs };
  }

  public async updateDocumentMetadata(
    actor: KnowledgeActorContext,
    docId: string,
    patch: {
      title?: string;
      visibility?: KnowledgeVisibility;
      allowedRoles?: string[];
      metadata?: Record<string, unknown>;
    }
  ): Promise<KnowledgeDocumentRecord> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'editor');

    const updated = await this.store.updateDocument(actor.tenantId, doc.id, {
      title: patch.title?.trim(),
      visibility: patch.visibility,
      allowedRoles: patch.allowedRoles,
      metadata: patch.metadata ? { ...doc.metadata, ...patch.metadata } : undefined,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.document.updated',
      resourceType: 'knowledge_document',
      resourceId: doc.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { changedFields: Object.keys(patch) },
    });
    return updated;
  }

  public async listDocumentVersions(
    actor: KnowledgeActorContext,
    docId: string
  ): Promise<KnowledgeDocumentVersionRecord[]> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'reader');
    return this.store.listVersions(actor.tenantId, doc.id);
  }

  public async listDocumentChunks(
    actor: KnowledgeActorContext,
    docId: string,
    options: { versionId?: string; injectionOnly?: boolean }
  ): Promise<KnowledgeChunkRecord[]> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'reader');
    return this.store.listChunks({
      tenantId: actor.tenantId,
      documentId: doc.id,
      versionId: options.versionId,
      injectionOnly: options.injectionOnly,
    });
  }

  public async archiveDocument(
    actor: KnowledgeActorContext,
    docId: string
  ): Promise<KnowledgeDocumentRecord> {
    const doc = await this.store.findDocumentById(actor.tenantId, docId);
    if (!doc || !doc.kbId) throw new NotFoundError('Knowledge document not found');
    await this.kbRegistry.requireAccess(actor, doc.kbId, 'editor');

    const archived = await this.store.archiveDocumentAndChunks(actor.tenantId, doc.id);
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.document.archived',
      resourceType: 'knowledge_document',
      resourceId: doc.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { kbId: doc.kbId },
    });
    return archived;
  }

  /**
   * Soft-archives documents older than the knowledge base's `retentionDays` policy.
   */
  public async runRetentionSweep(
    actor: KnowledgeActorContext,
    kbId: string,
    nowMs = Date.now()
  ): Promise<{ archivedCount: number; archivedDocumentIds: string[] }> {
    const kb = await this.kbRegistry.requireAccess(actor, kbId, 'manager');
    if (!kb.retentionDays) {
      return { archivedCount: 0, archivedDocumentIds: [] };
    }
    const cutoffMs = nowMs - kb.retentionDays * 24 * 60 * 60 * 1000;
    const docs = await this.store.listDocuments({
      tenantId: actor.tenantId,
      kbId: kb.id,
      includeArchived: false,
    });

    const archivedIds: string[] = [];
    for (const doc of docs) {
      if (Date.parse(doc.createdAt) < cutoffMs) {
        await this.store.archiveDocumentAndChunks(actor.tenantId, doc.id);
        archivedIds.push(doc.id);
      }
    }

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.retention.sweep',
      resourceType: 'knowledge_base',
      resourceId: kb.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { retentionDays: kb.retentionDays, archivedCount: archivedIds.length },
    });

    return { archivedCount: archivedIds.length, archivedDocumentIds: archivedIds };
  }
}
