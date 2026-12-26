import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  KnowledgeBaseMembershipRecord,
  KnowledgeBaseRecord,
  KnowledgeBaseStats,
  KnowledgeChunkRecord,
  KnowledgeDocumentRecord,
  KnowledgeDocumentStatus,
  KnowledgeDocumentVersionRecord,
  KnowledgeIngestionJobRecord,
  KnowledgeIngestionJobStatus,
  KnowledgeMembershipLevel,
  KnowledgeMembershipSubjectType,
  KnowledgeVisibility,
  PlatformRole,
  RagCitationResolution,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import {
  knowledgeBaseMemberships,
  knowledgeBases,
  knowledgeChunks,
  knowledgeDocuments,
  knowledgeDocumentVersions,
  knowledgeIngestionJobs,
} from '../../db/schema.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../lib/errors.js';

export interface KnowledgeActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId: string | null;
}

export interface KnowledgeChunkInsertInput {
  chunkIndex: number;
  content: string;
  contentSha256: string;
  headingPath: string | null;
  pageNumber: number | null;
  sheetRange: string | null;
  charStart: number;
  charEnd: number;
  tokenCount: number;
  injectionWarning: boolean;
  injectionPatterns: string[];
  embedding: number[];
  embeddingModel: string;
  embeddingDimensions: number;
  metadata?: Record<string, unknown>;
}

export type KnowledgeTxFaultHook = (stage: 'before_chunk_insert' | 'before_version_swap') => void;

export interface KnowledgeSearchableChunk {
  chunkId: string;
  tenantId: string;
  kbId: string;
  documentId: string;
  versionId: string;
  versionNumber: number | null;
  title: string;
  mimeType: string;
  chunkIndex: number;
  content: string;
  contentSha256: string | null;
  headingPath: string | null;
  pageNumber: number | null;
  sheetRange: string | null;
  charStart: number | null;
  charEnd: number | null;
  tokenCount: number | null;
  injectionWarning: boolean;
  injectionPatterns: string[];
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  embedding: number[] | null;
}

export function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function mapKbRow(r: typeof knowledgeBases.$inferSelect): KnowledgeBaseRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    slug: r.slug,
    name: r.name,
    description: r.description,
    visibility: r.visibility as KnowledgeVisibility,
    allowedRoles: [...(r.allowedRoles ?? [])],
    embeddingModel: r.embeddingModel,
    embeddingDimensions: r.embeddingDimensions,
    chunkSizeTokens: r.chunkSizeTokens,
    chunkOverlapTokens: r.chunkOverlapTokens,
    retentionDays: r.retentionDays ?? null,
    ownerUserId: r.ownerUserId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
  };
}

function mapMembershipRow(r: typeof knowledgeBaseMemberships.$inferSelect): KnowledgeBaseMembershipRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    kbId: r.kbId,
    subjectType: r.subjectType as KnowledgeMembershipSubjectType,
    subjectId: r.subjectId,
    permissionLevel: r.permissionLevel as KnowledgeMembershipLevel,
    grantedByUserId: r.grantedByUserId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapDocRow(r: typeof knowledgeDocuments.$inferSelect): KnowledgeDocumentRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    kbId: r.kbId ?? null,
    ownerId: r.ownerId,
    attachmentId: r.attachmentId ?? null,
    activeVersionId: r.activeVersionId ?? null,
    title: r.title,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    sha256: r.sha256,
    contentSha256: r.contentSha256 ?? null,
    visibility: r.visibility as KnowledgeVisibility,
    allowedRoles: [...(r.allowedRoles ?? [])],
    status: r.status as KnowledgeDocumentStatus,
    embeddingModel: r.embeddingModel ?? null,
    embeddingDimensions: r.embeddingDimensions ?? null,
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
  };
}

function mapVersionRow(r: typeof knowledgeDocumentVersions.$inferSelect): KnowledgeDocumentVersionRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    documentId: r.documentId,
    versionNumber: r.versionNumber,
    attachmentId: r.attachmentId ?? null,
    sha256: r.sha256,
    contentSha256: r.contentSha256 ?? null,
    mimeType: r.mimeType,
    byteSize: r.byteSize,
    status: r.status as KnowledgeDocumentStatus,
    embeddingProvider: r.embeddingProvider ?? null,
    embeddingModel: r.embeddingModel ?? null,
    embeddingDimensions: r.embeddingDimensions ?? null,
    chunkCount: r.chunkCount,
    injectionWarningCount: r.injectionWarningCount,
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
    errorCode: r.errorCode ?? null,
    errorMessageRedacted: r.errorMessageRedacted ?? null,
    createdByUserId: r.createdByUserId,
    createdAt: r.createdAt.toISOString(),
    indexedAt: r.indexedAt ? r.indexedAt.toISOString() : null,
  };
}

function mapChunkRow(r: typeof knowledgeChunks.$inferSelect): KnowledgeChunkRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    documentId: r.documentId,
    versionId: r.versionId ?? null,
    chunkIndex: r.chunkIndex,
    isActiveVersion: r.isActiveVersion,
    content: r.content,
    contentSha256: r.contentSha256 ?? null,
    headingPath: r.headingPath ?? null,
    pageNumber: r.pageNumber ?? null,
    sheetRange: r.sheetRange ?? null,
    charStart: r.charStart ?? null,
    charEnd: r.charEnd ?? null,
    tokenCount: r.tokenCount ?? null,
    injectionWarning: r.injectionWarning,
    injectionPatterns: [...(r.injectionPatterns ?? [])],
    embeddingModel: r.embeddingModel ?? null,
    embeddingDimensions: r.embeddingDimensions ?? null,
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
    archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
  };
}

function mapJobRow(r: typeof knowledgeIngestionJobs.$inferSelect): KnowledgeIngestionJobRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    kbId: r.kbId,
    documentId: r.documentId,
    versionId: r.versionId,
    idempotencyKey: r.idempotencyKey ?? null,
    status: r.status as KnowledgeIngestionJobStatus,
    stage: r.stage,
    attempt: r.attempt,
    maxAttempts: r.maxAttempts,
    leaseOwner: r.leaseOwner ?? null,
    leaseExpiresAt: r.leaseExpiresAt ? r.leaseExpiresAt.toISOString() : null,
    nextRunAt: r.nextRunAt.toISOString(),
    lastErrorCode: r.lastErrorCode ?? null,
    lastErrorRedacted: r.lastErrorRedacted ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  };
}

interface DevChunkInternal extends KnowledgeChunkRecord {
  embedding: number[] | null;
}

/**
 * Dual-mode Layer L2 persistence store for the Knowledge Base Engine.
 * - Uses PostgreSQL via Drizzle (with real ACID transactions & FOR UPDATE SKIP LOCKED) when configured.
 * - Fails closed with HTTP 503 in staging/production (`strictMode === true`) when PostgreSQL is missing.
 * - Supports transactional snapshot rollback in non-strict dev/test memory mode.
 */
export class KnowledgeStore {
  private readonly dbManager: DatabaseManager;
  private readonly strictMode: boolean;
  private readonly txFaultHook?: KnowledgeTxFaultHook;

  private readonly devBases = new Map<string, KnowledgeBaseRecord>();
  private readonly devMemberships = new Map<string, KnowledgeBaseMembershipRecord>();
  private readonly devDocs = new Map<string, KnowledgeDocumentRecord & { storageUri: string }>();
  private readonly devVersions = new Map<string, KnowledgeDocumentVersionRecord>();
  private readonly devChunks = new Map<string, DevChunkInternal>();
  private readonly devJobs = new Map<string, KnowledgeIngestionJobRecord>();

  constructor(deps: {
    dbManager: DatabaseManager;
    strictMode: boolean;
    txFaultHook?: KnowledgeTxFaultHook;
  }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
    this.txFaultHook = deps.txFaultHook;
  }

  public usePostgres(): boolean {
    if (this.dbManager.isConfigured()) return true;
    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for Knowledge Base operations.');
    }
    return false;
  }

  private wrapDbError(err: unknown): never {
    if (
      err instanceof NotFoundError ||
      err instanceof ConflictError ||
      err instanceof ServiceUnavailableError
    ) {
      throw err;
    }
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new ConflictError('A record with the same unique key already exists.');
    }
    throw new ServiceUnavailableError('Knowledge Base database operation failed.');
  }

  // ---- Knowledge Bases ----

  public async createBase(input: {
    tenantId: string;
    slug: string;
    name: string;
    description: string;
    visibility: KnowledgeVisibility;
    allowedRoles: string[];
    embeddingModel: string;
    embeddingDimensions: number;
    chunkSizeTokens: number;
    chunkOverlapTokens: number;
    retentionDays: number | null;
    ownerUserId: string;
  }): Promise<KnowledgeBaseRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(knowledgeBases)
          .values({
            tenantId: input.tenantId,
            slug: input.slug,
            name: input.name,
            description: input.description,
            visibility: input.visibility,
            allowedRoles: input.allowedRoles,
            embeddingModel: input.embeddingModel,
            embeddingDimensions: input.embeddingDimensions,
            chunkSizeTokens: input.chunkSizeTokens,
            chunkOverlapTokens: input.chunkOverlapTokens,
            retentionDays: input.retentionDays,
            ownerUserId: input.ownerUserId,
          })
          .returning();
        return mapKbRow(row!);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    for (const existing of this.devBases.values()) {
      if (existing.tenantId === input.tenantId && existing.slug === input.slug) {
        throw new ConflictError(`Knowledge base slug "${input.slug}" already exists in this tenant.`);
      }
    }
    const now = new Date().toISOString();
    const record: KnowledgeBaseRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      slug: input.slug,
      name: input.name,
      description: input.description,
      visibility: input.visibility,
      allowedRoles: [...input.allowedRoles],
      embeddingModel: input.embeddingModel,
      embeddingDimensions: input.embeddingDimensions,
      chunkSizeTokens: input.chunkSizeTokens,
      chunkOverlapTokens: input.chunkOverlapTokens,
      retentionDays: input.retentionDays,
      ownerUserId: input.ownerUserId,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.devBases.set(record.id, record);
    return { ...record, allowedRoles: [...record.allowedRoles] };
  }

  public async findBaseById(tenantId: string, kbId: string): Promise<KnowledgeBaseRecord | null> {
    if (this.usePostgres()) {
      if (!isUuid(kbId)) return null;
      try {
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeBases)
          .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.tenantId, tenantId)))
          .limit(1);
        return row ? mapKbRow(row) : null;
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devBases.get(kbId);
    if (!found || found.tenantId !== tenantId) return null;
    return { ...found, allowedRoles: [...found.allowedRoles] };
  }

  public async listBases(tenantId: string, includeArchived: boolean): Promise<KnowledgeBaseRecord[]> {
    if (this.usePostgres()) {
      try {
        const conds = [eq(knowledgeBases.tenantId, tenantId)];
        if (!includeArchived) conds.push(isNull(knowledgeBases.archivedAt));
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeBases)
          .where(and(...conds))
          .orderBy(desc(knowledgeBases.createdAt))
          .limit(200);
        return rows.map(mapKbRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    return Array.from(this.devBases.values())
      .filter((kb) => kb.tenantId === tenantId && (includeArchived || !kb.archivedAt))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((kb) => ({ ...kb, allowedRoles: [...kb.allowedRoles] }));
  }

  public async updateBase(
    tenantId: string,
    kbId: string,
    patch: Partial<{
      name: string;
      description: string;
      visibility: KnowledgeVisibility;
      allowedRoles: string[];
      chunkSizeTokens: number;
      chunkOverlapTokens: number;
      retentionDays: number | null;
      archivedAt: Date | null;
    }>
  ): Promise<KnowledgeBaseRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .update(knowledgeBases)
          .set({
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
            ...(patch.allowedRoles !== undefined ? { allowedRoles: patch.allowedRoles } : {}),
            ...(patch.chunkSizeTokens !== undefined ? { chunkSizeTokens: patch.chunkSizeTokens } : {}),
            ...(patch.chunkOverlapTokens !== undefined ? { chunkOverlapTokens: patch.chunkOverlapTokens } : {}),
            ...(patch.retentionDays !== undefined ? { retentionDays: patch.retentionDays } : {}),
            ...(patch.archivedAt !== undefined ? { archivedAt: patch.archivedAt } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.tenantId, tenantId)))
          .returning();
        if (!row) throw new NotFoundError('Knowledge base not found');
        return mapKbRow(row);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const found = this.devBases.get(kbId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Knowledge base not found');
    const updated: KnowledgeBaseRecord = {
      ...found,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
      ...(patch.allowedRoles !== undefined ? { allowedRoles: [...patch.allowedRoles] } : {}),
      ...(patch.chunkSizeTokens !== undefined ? { chunkSizeTokens: patch.chunkSizeTokens } : {}),
      ...(patch.chunkOverlapTokens !== undefined ? { chunkOverlapTokens: patch.chunkOverlapTokens } : {}),
      ...(patch.retentionDays !== undefined ? { retentionDays: patch.retentionDays } : {}),
      ...(patch.archivedAt !== undefined
        ? { archivedAt: patch.archivedAt ? patch.archivedAt.toISOString() : null }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.devBases.set(kbId, updated);
    return { ...updated, allowedRoles: [...updated.allowedRoles] };
  }

  public async getBaseStats(tenantId: string, kbId: string): Promise<KnowledgeBaseStats> {
    if (this.usePostgres()) {
      try {
        const docs = await this.dbManager
          .getDb()
          .select({ status: knowledgeDocuments.status, archivedAt: knowledgeDocuments.archivedAt, id: knowledgeDocuments.id })
          .from(knowledgeDocuments)
          .where(and(eq(knowledgeDocuments.tenantId, tenantId), eq(knowledgeDocuments.kbId, kbId)));

        const docIds = docs.map((d) => d.id);
        let totalChunks = 0;
        let injectionWarningChunks = 0;
        if (docIds.length > 0) {
          const [agg] = await this.dbManager
            .getDb()
            .select({
              total: sql<number>`count(*)::int`,
              warned: sql<number>`count(*) filter (where ${knowledgeChunks.injectionWarning} = true)::int`,
            })
            .from(knowledgeChunks)
            .where(
              and(
                eq(knowledgeChunks.tenantId, tenantId),
                eq(knowledgeChunks.isActiveVersion, true),
                isNull(knowledgeChunks.archivedAt),
                sql`${knowledgeChunks.documentId} = ANY(${docIds})`
              )
            );
          totalChunks = agg?.total ?? 0;
          injectionWarningChunks = agg?.warned ?? 0;
        }

        let indexed = 0;
        let pending = 0;
        let failed = 0;
        let archived = 0;
        for (const d of docs) {
          if (d.archivedAt || d.status === 'archived') archived++;
          else if (d.status === 'indexed' || d.status === 'ready') indexed++;
          else if (d.status === 'failed' || d.status === 'rejected' || d.status === 'quarantined') failed++;
          else pending++;
        }
        return {
          totalDocuments: docs.length,
          indexedDocuments: indexed,
          pendingDocuments: pending,
          failedDocuments: failed,
          archivedDocuments: archived,
          totalChunks,
          injectionWarningChunks,
        };
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const docs = Array.from(this.devDocs.values()).filter(
      (d) => d.tenantId === tenantId && d.kbId === kbId
    );
    const docIdSet = new Set(docs.map((d) => d.id));
    let indexed = 0;
    let pending = 0;
    let failed = 0;
    let archived = 0;
    for (const d of docs) {
      if (d.archivedAt || d.status === 'archived') archived++;
      else if (d.status === 'indexed' || d.status === 'ready') indexed++;
      else if (d.status === 'failed' || d.status === 'rejected' || d.status === 'quarantined') failed++;
      else pending++;
    }
    let totalChunks = 0;
    let injectionWarningChunks = 0;
    for (const c of this.devChunks.values()) {
      if (
        c.tenantId === tenantId &&
        docIdSet.has(c.documentId) &&
        c.isActiveVersion &&
        !c.archivedAt
      ) {
        totalChunks++;
        if (c.injectionWarning) injectionWarningChunks++;
      }
    }
    return {
      totalDocuments: docs.length,
      indexedDocuments: indexed,
      pendingDocuments: pending,
      failedDocuments: failed,
      archivedDocuments: archived,
      totalChunks,
      injectionWarningChunks,
    };
  }

  // ---- Memberships ----

  public async listMemberships(tenantId: string, kbId: string): Promise<KnowledgeBaseMembershipRecord[]> {
    if (this.usePostgres()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeBaseMemberships)
          .where(
            and(
              eq(knowledgeBaseMemberships.tenantId, tenantId),
              eq(knowledgeBaseMemberships.kbId, kbId)
            )
          )
          .orderBy(asc(knowledgeBaseMemberships.createdAt));
        return rows.map(mapMembershipRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    return Array.from(this.devMemberships.values())
      .filter((m) => m.tenantId === tenantId && m.kbId === kbId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => ({ ...m }));
  }

  public async upsertMembership(input: {
    tenantId: string;
    kbId: string;
    subjectType: KnowledgeMembershipSubjectType;
    subjectId: string;
    permissionLevel: KnowledgeMembershipLevel;
    grantedByUserId: string;
  }): Promise<KnowledgeBaseMembershipRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(knowledgeBaseMemberships)
          .values({
            tenantId: input.tenantId,
            kbId: input.kbId,
            subjectType: input.subjectType,
            subjectId: input.subjectId,
            permissionLevel: input.permissionLevel,
            grantedByUserId: input.grantedByUserId,
          })
          .onConflictDoUpdate({
            target: [
              knowledgeBaseMemberships.tenantId,
              knowledgeBaseMemberships.kbId,
              knowledgeBaseMemberships.subjectType,
              knowledgeBaseMemberships.subjectId,
            ],
            set: {
              permissionLevel: input.permissionLevel,
              grantedByUserId: input.grantedByUserId,
              updatedAt: new Date(),
            },
          })
          .returning();
        return mapMembershipRow(row!);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const now = new Date().toISOString();
    for (const existing of this.devMemberships.values()) {
      if (
        existing.tenantId === input.tenantId &&
        existing.kbId === input.kbId &&
        existing.subjectType === input.subjectType &&
        existing.subjectId === input.subjectId
      ) {
        const updated: KnowledgeBaseMembershipRecord = {
          ...existing,
          permissionLevel: input.permissionLevel,
          grantedByUserId: input.grantedByUserId,
          updatedAt: now,
        };
        this.devMemberships.set(existing.id, updated);
        return { ...updated };
      }
    }
    const created: KnowledgeBaseMembershipRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      kbId: input.kbId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      permissionLevel: input.permissionLevel,
      grantedByUserId: input.grantedByUserId,
      createdAt: now,
      updatedAt: now,
    };
    this.devMemberships.set(created.id, created);
    return { ...created };
  }

  public async deleteMembership(tenantId: string, kbId: string, membershipId: string): Promise<boolean> {
    if (this.usePostgres()) {
      if (!isUuid(membershipId)) return false;
      try {
        const deleted = await this.dbManager
          .getDb()
          .delete(knowledgeBaseMemberships)
          .where(
            and(
              eq(knowledgeBaseMemberships.id, membershipId),
              eq(knowledgeBaseMemberships.tenantId, tenantId),
              eq(knowledgeBaseMemberships.kbId, kbId)
            )
          )
          .returning({ id: knowledgeBaseMemberships.id });
        return deleted.length > 0;
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devMemberships.get(membershipId);
    if (!found || found.tenantId !== tenantId || found.kbId !== kbId) return false;
    this.devMemberships.delete(membershipId);
    return true;
  }

  // ---- Documents & Versions ----

  public async createDocument(input: {
    tenantId: string;
    kbId: string;
    ownerId: string;
    attachmentId: string;
    title: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    storageUri: string;
    visibility: KnowledgeVisibility;
    allowedRoles: string[];
    status: KnowledgeDocumentStatus;
    metadata: Record<string, unknown>;
  }): Promise<KnowledgeDocumentRecord> {
    if (this.usePostgres()) {
      if (!isUuid(input.ownerId)) {
        throw new ServiceUnavailableError('PostgreSQL requires UUID owner IDs for knowledge documents.');
      }
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(knowledgeDocuments)
          .values({
            tenantId: input.tenantId,
            kbId: input.kbId,
            ownerId: input.ownerId,
            attachmentId: input.attachmentId,
            title: input.title,
            mimeType: input.mimeType,
            sizeBytes: input.sizeBytes,
            sha256: input.sha256,
            storageUri: input.storageUri,
            visibility: input.visibility,
            allowedRoles: input.allowedRoles,
            status: input.status,
            metadata: input.metadata,
          })
          .returning();
        return mapDocRow(row!);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const now = new Date().toISOString();
    const record: KnowledgeDocumentRecord & { storageUri: string } = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      kbId: input.kbId,
      ownerId: input.ownerId,
      attachmentId: input.attachmentId,
      activeVersionId: null,
      title: input.title,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
      contentSha256: null,
      storageUri: input.storageUri,
      visibility: input.visibility,
      allowedRoles: [...input.allowedRoles],
      status: input.status,
      embeddingModel: null,
      embeddingDimensions: null,
      metadata: { ...input.metadata },
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.devDocs.set(record.id, record);
    const { storageUri: _omit, ...dto } = record;
    return dto;
  }

  public async findDocumentById(tenantId: string, docId: string): Promise<KnowledgeDocumentRecord | null> {
    if (this.usePostgres()) {
      if (!isUuid(docId)) return null;
      try {
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeDocuments)
          .where(and(eq(knowledgeDocuments.id, docId), eq(knowledgeDocuments.tenantId, tenantId)))
          .limit(1);
        return row ? mapDocRow(row) : null;
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devDocs.get(docId);
    if (!found || found.tenantId !== tenantId) return null;
    const { storageUri: _omit, ...dto } = found;
    return { ...dto, allowedRoles: [...dto.allowedRoles], metadata: { ...dto.metadata } };
  }

  public async findDuplicateByContentHash(
    tenantId: string,
    kbId: string,
    contentSha256: string,
    excludeDocumentId?: string
  ): Promise<KnowledgeDocumentRecord | null> {
    if (this.usePostgres()) {
      try {
        const conds = [
          eq(knowledgeDocuments.tenantId, tenantId),
          eq(knowledgeDocuments.kbId, kbId),
          eq(knowledgeDocuments.contentSha256, contentSha256),
          isNull(knowledgeDocuments.archivedAt),
        ];
        if (excludeDocumentId && isUuid(excludeDocumentId)) {
          conds.push(sql`${knowledgeDocuments.id} <> ${excludeDocumentId}`);
        }
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeDocuments)
          .where(and(...conds))
          .limit(1);
        return row ? mapDocRow(row) : null;
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    for (const d of this.devDocs.values()) {
      if (
        d.tenantId === tenantId &&
        d.kbId === kbId &&
        !d.archivedAt &&
        d.contentSha256 === contentSha256 &&
        d.id !== excludeDocumentId &&
        (d.status === 'indexed' || d.status === 'ready')
      ) {
        const { storageUri: _omit, ...dto } = d;
        return dto;
      }
    }
    return null;
  }

  public async listDocuments(input: {
    tenantId: string;
    kbId: string;
    status?: KnowledgeDocumentStatus;
    search?: string;
    includeArchived?: boolean;
  }): Promise<KnowledgeDocumentRecord[]> {
    if (this.usePostgres()) {
      try {
        const conds = [
          eq(knowledgeDocuments.tenantId, input.tenantId),
          eq(knowledgeDocuments.kbId, input.kbId),
        ];
        if (!input.includeArchived) conds.push(isNull(knowledgeDocuments.archivedAt));
        if (input.status) conds.push(eq(knowledgeDocuments.status, input.status));
        if (input.search?.trim()) {
          const pattern = `%${input.search.trim().replace(/[%_]/g, '\\$&')}%`;
          conds.push(sql`${knowledgeDocuments.title} ILIKE ${pattern}`);
        }
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeDocuments)
          .where(and(...conds))
          .orderBy(desc(knowledgeDocuments.createdAt))
          .limit(500);
        return rows.map(mapDocRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const q = input.search?.trim().toLowerCase() ?? '';
    return Array.from(this.devDocs.values())
      .filter((d) => {
        if (d.tenantId !== input.tenantId || d.kbId !== input.kbId) return false;
        if (!input.includeArchived && d.archivedAt) return false;
        if (input.status && d.status !== input.status) return false;
        if (q && !d.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ storageUri: _omit, ...dto }) => ({
        ...dto,
        allowedRoles: [...dto.allowedRoles],
        metadata: { ...dto.metadata },
      }));
  }

  public async updateDocument(
    tenantId: string,
    docId: string,
    patch: Partial<{
      title: string;
      visibility: KnowledgeVisibility;
      allowedRoles: string[];
      status: KnowledgeDocumentStatus;
      metadata: Record<string, unknown>;
      archivedAt: Date | null;
    }>
  ): Promise<KnowledgeDocumentRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .update(knowledgeDocuments)
          .set({
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
            ...(patch.allowedRoles !== undefined ? { allowedRoles: patch.allowedRoles } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.metadata !== undefined ? { metadata: patch.metadata } : {}),
            ...(patch.archivedAt !== undefined ? { archivedAt: patch.archivedAt } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(knowledgeDocuments.id, docId), eq(knowledgeDocuments.tenantId, tenantId)))
          .returning();
        if (!row) throw new NotFoundError('Knowledge document not found');
        return mapDocRow(row);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const found = this.devDocs.get(docId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Knowledge document not found');
    const updated = {
      ...found,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
      ...(patch.allowedRoles !== undefined ? { allowedRoles: [...patch.allowedRoles] } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.metadata !== undefined ? { metadata: { ...patch.metadata } } : {}),
      ...(patch.archivedAt !== undefined
        ? { archivedAt: patch.archivedAt ? patch.archivedAt.toISOString() : null }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.devDocs.set(docId, updated);
    const { storageUri: _omit, ...dto } = updated;
    return dto;
  }

  public async archiveDocumentAndChunks(tenantId: string, docId: string): Promise<KnowledgeDocumentRecord> {
    const now = new Date();
    if (this.usePostgres()) {
      try {
        return await this.dbManager.withTransaction(async (tx) => {
          const [doc] = await tx
            .update(knowledgeDocuments)
            .set({ status: 'archived', archivedAt: now, updatedAt: now })
            .where(and(eq(knowledgeDocuments.id, docId), eq(knowledgeDocuments.tenantId, tenantId)))
            .returning();
          if (!doc) throw new NotFoundError('Knowledge document not found');

          await tx
            .update(knowledgeChunks)
            .set({ isActiveVersion: false, archivedAt: now })
            .where(and(eq(knowledgeChunks.documentId, docId), eq(knowledgeChunks.tenantId, tenantId)));

          await tx
            .update(knowledgeDocumentVersions)
            .set({ status: 'archived' })
            .where(
              and(
                eq(knowledgeDocumentVersions.documentId, docId),
                eq(knowledgeDocumentVersions.tenantId, tenantId)
              )
            );
          return mapDocRow(doc);
        });
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const found = this.devDocs.get(docId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Knowledge document not found');
    const nowIso = now.toISOString();
    found.status = 'archived';
    found.archivedAt = nowIso;
    found.updatedAt = nowIso;
    for (const c of this.devChunks.values()) {
      if (c.tenantId === tenantId && c.documentId === docId) {
        c.isActiveVersion = false;
        c.archivedAt = nowIso;
      }
    }
    for (const v of this.devVersions.values()) {
      if (v.tenantId === tenantId && v.documentId === docId) {
        v.status = 'archived';
      }
    }
    const { storageUri: _omit, ...dto } = found;
    return dto;
  }

  public async createVersion(input: {
    tenantId: string;
    documentId: string;
    attachmentId: string;
    sha256: string;
    mimeType: string;
    byteSize: number;
    status: KnowledgeDocumentStatus;
    metadata: Record<string, unknown>;
    createdByUserId: string;
  }): Promise<KnowledgeDocumentVersionRecord> {
    if (this.usePostgres()) {
      try {
        return await this.dbManager.withTransaction(async (tx) => {
          const [maxRow] = await tx
            .select({ maxVer: sql<number>`coalesce(max(${knowledgeDocumentVersions.versionNumber}), 0)::int` })
            .from(knowledgeDocumentVersions)
            .where(eq(knowledgeDocumentVersions.documentId, input.documentId));
          const nextVersion = (maxRow?.maxVer ?? 0) + 1;

          const [row] = await tx
            .insert(knowledgeDocumentVersions)
            .values({
              tenantId: input.tenantId,
              documentId: input.documentId,
              versionNumber: nextVersion,
              attachmentId: input.attachmentId,
              sha256: input.sha256,
              mimeType: input.mimeType,
              byteSize: input.byteSize,
              status: input.status,
              metadata: input.metadata,
              createdByUserId: input.createdByUserId,
            })
            .returning();
          return mapVersionRow(row!);
        });
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    let maxVer = 0;
    for (const v of this.devVersions.values()) {
      if (v.documentId === input.documentId && v.versionNumber > maxVer) {
        maxVer = v.versionNumber;
      }
    }
    const created: KnowledgeDocumentVersionRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      documentId: input.documentId,
      versionNumber: maxVer + 1,
      attachmentId: input.attachmentId,
      sha256: input.sha256,
      contentSha256: null,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      status: input.status,
      embeddingProvider: null,
      embeddingModel: null,
      embeddingDimensions: null,
      chunkCount: 0,
      injectionWarningCount: 0,
      metadata: { ...input.metadata },
      errorCode: null,
      errorMessageRedacted: null,
      createdByUserId: input.createdByUserId,
      createdAt: new Date().toISOString(),
      indexedAt: null,
    };
    this.devVersions.set(created.id, created);
    return { ...created, metadata: { ...created.metadata } };
  }

  public async findVersionById(
    tenantId: string,
    versionId: string
  ): Promise<KnowledgeDocumentVersionRecord | null> {
    if (this.usePostgres()) {
      if (!isUuid(versionId)) return null;
      try {
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeDocumentVersions)
          .where(
            and(
              eq(knowledgeDocumentVersions.id, versionId),
              eq(knowledgeDocumentVersions.tenantId, tenantId)
            )
          )
          .limit(1);
        return row ? mapVersionRow(row) : null;
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devVersions.get(versionId);
    if (!found || found.tenantId !== tenantId) return null;
    return { ...found, metadata: { ...found.metadata } };
  }

  public async listVersions(tenantId: string, documentId: string): Promise<KnowledgeDocumentVersionRecord[]> {
    if (this.usePostgres()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeDocumentVersions)
          .where(
            and(
              eq(knowledgeDocumentVersions.tenantId, tenantId),
              eq(knowledgeDocumentVersions.documentId, documentId)
            )
          )
          .orderBy(desc(knowledgeDocumentVersions.versionNumber));
        return rows.map(mapVersionRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    return Array.from(this.devVersions.values())
      .filter((v) => v.tenantId === tenantId && v.documentId === documentId)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((v) => ({ ...v, metadata: { ...v.metadata } }));
  }

  public async updateVersionStatus(
    tenantId: string,
    versionId: string,
    patch: Partial<{
      status: KnowledgeDocumentStatus;
      contentSha256: string | null;
      errorCode: string | null;
      errorMessageRedacted: string | null;
      metadata: Record<string, unknown>;
    }>
  ): Promise<KnowledgeDocumentVersionRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .update(knowledgeDocumentVersions)
          .set({
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.contentSha256 !== undefined ? { contentSha256: patch.contentSha256 } : {}),
            ...(patch.errorCode !== undefined ? { errorCode: patch.errorCode } : {}),
            ...(patch.errorMessageRedacted !== undefined
              ? { errorMessageRedacted: patch.errorMessageRedacted }
              : {}),
            ...(patch.metadata !== undefined ? { metadata: patch.metadata } : {}),
          })
          .where(
            and(
              eq(knowledgeDocumentVersions.id, versionId),
              eq(knowledgeDocumentVersions.tenantId, tenantId)
            )
          )
          .returning();
        if (!row) throw new NotFoundError('Knowledge document version not found');
        return mapVersionRow(row);
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devVersions.get(versionId);
    if (!found || found.tenantId !== tenantId) {
      throw new NotFoundError('Knowledge document version not found');
    }
    Object.assign(found, patch);
    return { ...found, metadata: { ...found.metadata } };
  }

  /**
   * Atomically persists all embedded chunks for a version, marks previous versions' chunks inactive,
   * updates version metadata to `indexed`, and swaps `knowledge_documents.active_version_id`.
   * On any failure, rolls back completely so the prior active version stays intact.
   */
  public async commitIndexedVersionTransaction(input: {
    tenantId: string;
    documentId: string;
    versionId: string;
    contentSha256: string;
    embeddingProvider: string;
    embeddingModel: string;
    embeddingDimensions: number;
    chunks: KnowledgeChunkInsertInput[];
    metadata?: Record<string, unknown>;
  }): Promise<{
    document: KnowledgeDocumentRecord;
    version: KnowledgeDocumentVersionRecord;
  }> {
    const now = new Date();
    const injectionWarningCount = input.chunks.filter((c) => c.injectionWarning).length;

    if (this.usePostgres()) {
      try {
        return await this.dbManager.withTransaction(async (tx) => {
          // Delete any partial chunks from a prior failed retry of THIS version only
          await tx
            .delete(knowledgeChunks)
            .where(
              and(
                eq(knowledgeChunks.tenantId, input.tenantId),
                eq(knowledgeChunks.versionId, input.versionId)
              )
            );

          this.txFaultHook?.('before_chunk_insert');

          if (input.chunks.length > 0) {
            await tx.insert(knowledgeChunks).values(
              input.chunks.map((c) => ({
                tenantId: input.tenantId,
                documentId: input.documentId,
                versionId: input.versionId,
                chunkIndex: c.chunkIndex,
                isActiveVersion: true,
                content: c.content,
                contentSha256: c.contentSha256,
                headingPath: c.headingPath,
                pageNumber: c.pageNumber,
                sheetRange: c.sheetRange,
                charStart: c.charStart,
                charEnd: c.charEnd,
                tokenCount: c.tokenCount,
                injectionWarning: c.injectionWarning,
                injectionPatterns: c.injectionPatterns,
                embeddingModel: c.embeddingModel,
                embeddingDimensions: c.embeddingDimensions,
                metadata: c.metadata ?? {},
                embedding: c.embedding,
              }))
            );
          }

          this.txFaultHook?.('before_version_swap');

          // Deactivate chunks belonging to older versions (never delete historical versions)
          await tx
            .update(knowledgeChunks)
            .set({ isActiveVersion: false })
            .where(
              and(
                eq(knowledgeChunks.tenantId, input.tenantId),
                eq(knowledgeChunks.documentId, input.documentId),
                sql`${knowledgeChunks.versionId} IS DISTINCT FROM ${input.versionId}`
              )
            );

          const [versionRow] = await tx
            .update(knowledgeDocumentVersions)
            .set({
              status: 'indexed',
              contentSha256: input.contentSha256,
              embeddingProvider: input.embeddingProvider,
              embeddingModel: input.embeddingModel,
              embeddingDimensions: input.embeddingDimensions,
              chunkCount: input.chunks.length,
              injectionWarningCount,
              errorCode: null,
              errorMessageRedacted: null,
              indexedAt: now,
              ...(input.metadata ? { metadata: input.metadata } : {}),
            })
            .where(
              and(
                eq(knowledgeDocumentVersions.id, input.versionId),
                eq(knowledgeDocumentVersions.tenantId, input.tenantId)
              )
            )
            .returning();
          if (!versionRow) throw new NotFoundError('Knowledge document version not found');

          const [docRow] = await tx
            .update(knowledgeDocuments)
            .set({
              activeVersionId: input.versionId,
              contentSha256: input.contentSha256,
              status: 'indexed',
              embeddingModel: input.embeddingModel,
              embeddingDimensions: input.embeddingDimensions,
              updatedAt: now,
            })
            .where(
              and(
                eq(knowledgeDocuments.id, input.documentId),
                eq(knowledgeDocuments.tenantId, input.tenantId)
              )
            )
            .returning();
          if (!docRow) throw new NotFoundError('Knowledge document not found');

          return { document: mapDocRow(docRow), version: mapVersionRow(versionRow) };
        });
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    // Non-strict dev/test atomic snapshot rollback
    const doc = this.devDocs.get(input.documentId);
    const ver = this.devVersions.get(input.versionId);
    if (!doc || doc.tenantId !== input.tenantId) throw new NotFoundError('Knowledge document not found');
    if (!ver || ver.tenantId !== input.tenantId) {
      throw new NotFoundError('Knowledge document version not found');
    }

    const docSnap = { ...doc };
    const verSnap = { ...ver };
    const chunkEntriesSnap = Array.from(this.devChunks.entries()).map(
      ([k, v]) => [k, { ...v }] as [string, DevChunkInternal]
    );

    try {
      for (const [k, c] of this.devChunks.entries()) {
        if (c.tenantId === input.tenantId && c.versionId === input.versionId) {
          this.devChunks.delete(k);
        }
      }

      this.txFaultHook?.('before_chunk_insert');

      for (const c of input.chunks) {
        const id = crypto.randomUUID();
        this.devChunks.set(id, {
          id,
          tenantId: input.tenantId,
          documentId: input.documentId,
          versionId: input.versionId,
          chunkIndex: c.chunkIndex,
          isActiveVersion: true,
          content: c.content,
          contentSha256: c.contentSha256,
          headingPath: c.headingPath,
          pageNumber: c.pageNumber,
          sheetRange: c.sheetRange,
          charStart: c.charStart,
          charEnd: c.charEnd,
          tokenCount: c.tokenCount,
          injectionWarning: c.injectionWarning,
          injectionPatterns: [...c.injectionPatterns],
          embeddingModel: c.embeddingModel,
          embeddingDimensions: c.embeddingDimensions,
          metadata: { ...(c.metadata ?? {}) },
          archivedAt: null,
          embedding: [...c.embedding],
        });
      }

      this.txFaultHook?.('before_version_swap');

      for (const c of this.devChunks.values()) {
        if (
          c.tenantId === input.tenantId &&
          c.documentId === input.documentId &&
          c.versionId !== input.versionId
        ) {
          c.isActiveVersion = false;
        }
      }

      const nowIso = now.toISOString();
      ver.status = 'indexed';
      ver.contentSha256 = input.contentSha256;
      ver.embeddingProvider = input.embeddingProvider;
      ver.embeddingModel = input.embeddingModel;
      ver.embeddingDimensions = input.embeddingDimensions;
      ver.chunkCount = input.chunks.length;
      ver.injectionWarningCount = injectionWarningCount;
      ver.errorCode = null;
      ver.errorMessageRedacted = null;
      ver.indexedAt = nowIso;
      if (input.metadata) ver.metadata = { ...input.metadata };

      doc.activeVersionId = input.versionId;
      doc.contentSha256 = input.contentSha256;
      doc.status = 'indexed';
      doc.embeddingModel = input.embeddingModel;
      doc.embeddingDimensions = input.embeddingDimensions;
      doc.updatedAt = nowIso;

      const { storageUri: _omit, ...docDto } = doc;
      return {
        document: { ...docDto },
        version: { ...ver },
      };
    } catch (err) {
      // Restore snapshot so prior active version & chunks are untouched
      this.devDocs.set(input.documentId, docSnap);
      this.devVersions.set(input.versionId, verSnap);
      this.devChunks.clear();
      for (const [k, v] of chunkEntriesSnap) this.devChunks.set(k, v);
      throw err;
    }
  }

  public async listChunks(input: {
    tenantId: string;
    documentId: string;
    versionId?: string;
    injectionOnly?: boolean;
  }): Promise<KnowledgeChunkRecord[]> {
    if (this.usePostgres()) {
      try {
        const conds = [
          eq(knowledgeChunks.tenantId, input.tenantId),
          eq(knowledgeChunks.documentId, input.documentId),
        ];
        if (input.versionId) {
          conds.push(eq(knowledgeChunks.versionId, input.versionId));
        } else {
          conds.push(eq(knowledgeChunks.isActiveVersion, true));
        }
        if (input.injectionOnly) {
          conds.push(eq(knowledgeChunks.injectionWarning, true));
        }
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeChunks)
          .where(and(...conds))
          .orderBy(asc(knowledgeChunks.chunkIndex))
          .limit(2000);
        return rows.map(mapChunkRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    return Array.from(this.devChunks.values())
      .filter((c) => {
        if (c.tenantId !== input.tenantId || c.documentId !== input.documentId) return false;
        if (input.versionId) {
          if (c.versionId !== input.versionId) return false;
        } else if (!c.isActiveVersion) {
          return false;
        }
        if (input.injectionOnly && !c.injectionWarning) return false;
        return true;
      })
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map(({ embedding: _omit, ...dto }) => ({
        ...dto,
        injectionPatterns: [...dto.injectionPatterns],
        metadata: { ...dto.metadata },
      }));
  }

  // ---- Ingestion Jobs (Leased Queue) ----

  public async createJob(input: {
    tenantId: string;
    kbId: string;
    documentId: string;
    versionId: string;
    idempotencyKey?: string | null;
    maxAttempts?: number;
  }): Promise<KnowledgeIngestionJobRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(knowledgeIngestionJobs)
          .values({
            tenantId: input.tenantId,
            kbId: input.kbId,
            documentId: input.documentId,
            versionId: input.versionId,
            idempotencyKey: input.idempotencyKey ?? null,
            status: 'queued',
            stage: 'queued',
            attempt: 0,
            maxAttempts: input.maxAttempts ?? 3,
          })
          .returning();
        return mapJobRow(row!);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    if (input.idempotencyKey) {
      for (const existing of this.devJobs.values()) {
        if (
          existing.tenantId === input.tenantId &&
          existing.idempotencyKey === input.idempotencyKey
        ) {
          return { ...existing };
        }
      }
    }
    const now = new Date().toISOString();
    const job: KnowledgeIngestionJobRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      kbId: input.kbId,
      documentId: input.documentId,
      versionId: input.versionId,
      idempotencyKey: input.idempotencyKey ?? null,
      status: 'queued',
      stage: 'queued',
      attempt: 0,
      maxAttempts: input.maxAttempts ?? 3,
      leaseOwner: null,
      leaseExpiresAt: null,
      nextRunAt: now,
      lastErrorCode: null,
      lastErrorRedacted: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    this.devJobs.set(job.id, job);
    return { ...job };
  }

  public async findJobById(tenantId: string, jobId: string): Promise<KnowledgeIngestionJobRecord | null> {
    if (this.usePostgres()) {
      if (!isUuid(jobId)) return null;
      try {
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeIngestionJobs)
          .where(
            and(
              eq(knowledgeIngestionJobs.id, jobId),
              eq(knowledgeIngestionJobs.tenantId, tenantId)
            )
          )
          .limit(1);
        return row ? mapJobRow(row) : null;
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    const found = this.devJobs.get(jobId);
    if (!found || found.tenantId !== tenantId) return null;
    return { ...found };
  }

  public async listJobs(input: {
    tenantId: string;
    kbId?: string;
    documentId?: string;
    status?: KnowledgeIngestionJobStatus;
  }): Promise<KnowledgeIngestionJobRecord[]> {
    if (this.usePostgres()) {
      try {
        const conds = [eq(knowledgeIngestionJobs.tenantId, input.tenantId)];
        if (input.kbId) conds.push(eq(knowledgeIngestionJobs.kbId, input.kbId));
        if (input.documentId) conds.push(eq(knowledgeIngestionJobs.documentId, input.documentId));
        if (input.status) conds.push(eq(knowledgeIngestionJobs.status, input.status));
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(knowledgeIngestionJobs)
          .where(and(...conds))
          .orderBy(desc(knowledgeIngestionJobs.createdAt))
          .limit(200);
        return rows.map(mapJobRow);
      } catch (err) {
        this.wrapDbError(err);
      }
    }
    return Array.from(this.devJobs.values())
      .filter((j) => {
        if (j.tenantId !== input.tenantId) return false;
        if (input.kbId && j.kbId !== input.kbId) return false;
        if (input.documentId && j.documentId !== input.documentId) return false;
        if (input.status && j.status !== input.status) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((j) => ({ ...j }));
  }

  public async claimJob(
    tenantId: string,
    jobId: string,
    leaseOwner: string,
    leaseDurationMs = 120_000
  ): Promise<KnowledgeIngestionJobRecord | null> {
    const now = new Date();
    const leaseExpires = new Date(now.getTime() + leaseDurationMs);

    if (this.usePostgres()) {
      try {
        return await this.dbManager.withTransaction(async (tx) => {
          const [claimed] = await tx
            .select()
            .from(knowledgeIngestionJobs)
            .where(
              and(
                eq(knowledgeIngestionJobs.id, jobId),
                eq(knowledgeIngestionJobs.tenantId, tenantId),
                or(
                  and(eq(knowledgeIngestionJobs.status, 'queued'), lte(knowledgeIngestionJobs.nextRunAt, now)),
                  and(eq(knowledgeIngestionJobs.status, 'running'), lte(knowledgeIngestionJobs.leaseExpiresAt, now))
                )
              )
            )
            .for('update', { skipLocked: true })
            .limit(1);

          if (!claimed) return null;

          const [updated] = await tx
            .update(knowledgeIngestionJobs)
            .set({
              status: 'running',
              attempt: claimed.attempt + 1,
              leaseOwner,
              leaseExpiresAt: leaseExpires,
              updatedAt: now,
            })
            .where(eq(knowledgeIngestionJobs.id, claimed.id))
            .returning();
          return updated ? mapJobRow(updated) : null;
        });
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const job = this.devJobs.get(jobId);
    if (!job || job.tenantId !== tenantId) return null;
    const isQueuedReady = job.status === 'queued' && Date.parse(job.nextRunAt) <= now.getTime();
    const isExpiredLease =
      job.status === 'running' &&
      job.leaseExpiresAt !== null &&
      Date.parse(job.leaseExpiresAt) <= now.getTime();
    if (!isQueuedReady && !isExpiredLease) return null;

    job.status = 'running';
    job.attempt += 1;
    job.leaseOwner = leaseOwner;
    job.leaseExpiresAt = leaseExpires.toISOString();
    job.updatedAt = now.toISOString();
    return { ...job };
  }

  public async updateJob(
    tenantId: string,
    jobId: string,
    patch: Partial<{
      status: KnowledgeIngestionJobStatus;
      stage: string;
      leaseOwner: string | null;
      leaseExpiresAt: Date | null;
      nextRunAt: Date;
      lastErrorCode: string | null;
      lastErrorRedacted: string | null;
      completedAt: Date | null;
      attempt: number;
    }>
  ): Promise<KnowledgeIngestionJobRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .update(knowledgeIngestionJobs)
          .set({
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.stage !== undefined ? { stage: patch.stage } : {}),
            ...(patch.leaseOwner !== undefined ? { leaseOwner: patch.leaseOwner } : {}),
            ...(patch.leaseExpiresAt !== undefined ? { leaseExpiresAt: patch.leaseExpiresAt } : {}),
            ...(patch.nextRunAt !== undefined ? { nextRunAt: patch.nextRunAt } : {}),
            ...(patch.lastErrorCode !== undefined ? { lastErrorCode: patch.lastErrorCode } : {}),
            ...(patch.lastErrorRedacted !== undefined
              ? { lastErrorRedacted: patch.lastErrorRedacted }
              : {}),
            ...(patch.completedAt !== undefined ? { completedAt: patch.completedAt } : {}),
            ...(patch.attempt !== undefined ? { attempt: patch.attempt } : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(knowledgeIngestionJobs.id, jobId),
              eq(knowledgeIngestionJobs.tenantId, tenantId)
            )
          )
          .returning();
        if (!row) throw new NotFoundError('Knowledge ingestion job not found');
        return mapJobRow(row);
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const job = this.devJobs.get(jobId);
    if (!job || job.tenantId !== tenantId) {
      throw new NotFoundError('Knowledge ingestion job not found');
    }
    if (patch.status !== undefined) job.status = patch.status;
    if (patch.stage !== undefined) job.stage = patch.stage;
    if (patch.leaseOwner !== undefined) job.leaseOwner = patch.leaseOwner;
    if (patch.leaseExpiresAt !== undefined) {
      job.leaseExpiresAt = patch.leaseExpiresAt ? patch.leaseExpiresAt.toISOString() : null;
    }
    if (patch.nextRunAt !== undefined) job.nextRunAt = patch.nextRunAt.toISOString();
    if (patch.lastErrorCode !== undefined) job.lastErrorCode = patch.lastErrorCode;
    if (patch.lastErrorRedacted !== undefined) job.lastErrorRedacted = patch.lastErrorRedacted;
    if (patch.completedAt !== undefined) {
      job.completedAt = patch.completedAt ? patch.completedAt.toISOString() : null;
    }
    if (patch.attempt !== undefined) job.attempt = patch.attempt;
    job.updatedAt = new Date().toISOString();
    return { ...job };
  }

  public async requeueFailedJob(tenantId: string, jobId: string): Promise<KnowledgeIngestionJobRecord> {
    const job = await this.findJobById(tenantId, jobId);
    if (!job) throw new NotFoundError('Knowledge ingestion job not found');
    if (job.status !== 'failed' && job.status !== 'cancelled') {
      throw new ConflictError(`Job cannot be retried from status "${job.status}".`);
    }
    return this.updateJob(tenantId, jobId, {
      status: 'queued',
      stage: 'queued',
      leaseOwner: null,
      leaseExpiresAt: null,
      nextRunAt: new Date(),
      completedAt: null,
    });
  }

  // ---- Read-only RAG 2.0 Helpers (ACL-pre-filtered, zero storageUri leakage) ----

  /**
   * Returns active, unarchived, indexed chunks strictly scoped to the caller's
   * tenant and pre-authorized `allowedKbIds` (used for non-PG dev/test simulation).
   * Never returns chunks from archived KBs/documents, inactive versions, or foreign tenants.
   */
  public getActiveSearchableChunksForKbs(
    tenantId: string,
    allowedKbIds: string[]
  ): KnowledgeSearchableChunk[] {
    if (allowedKbIds.length === 0) return [];
    const allowedSet = new Set(allowedKbIds);
    const results: KnowledgeSearchableChunk[] = [];

    for (const c of this.devChunks.values()) {
      if (c.tenantId !== tenantId) continue;
      if (!c.isActiveVersion || c.archivedAt || !c.versionId) continue;

      const doc = this.devDocs.get(c.documentId);
      if (!doc || doc.tenantId !== tenantId || doc.archivedAt) continue;
      if (!doc.kbId || !allowedSet.has(doc.kbId)) continue;
      if (doc.status !== 'indexed' && doc.status !== 'ready') continue;
      if (doc.activeVersionId !== c.versionId) continue;

      const kb = this.devBases.get(doc.kbId);
      if (!kb || kb.tenantId !== tenantId || kb.archivedAt) continue;

      const ver = this.devVersions.get(c.versionId);
      if (ver && ver.status === 'archived') continue;

      results.push({
        chunkId: c.id,
        tenantId: c.tenantId,
        kbId: doc.kbId,
        documentId: doc.id,
        versionId: c.versionId,
        versionNumber: ver?.versionNumber ?? null,
        title: doc.title,
        mimeType: doc.mimeType,
        chunkIndex: c.chunkIndex,
        content: c.content,
        contentSha256: c.contentSha256,
        headingPath: c.headingPath,
        pageNumber: c.pageNumber,
        sheetRange: c.sheetRange,
        charStart: c.charStart,
        charEnd: c.charEnd,
        tokenCount: c.tokenCount,
        injectionWarning: c.injectionWarning,
        injectionPatterns: [...c.injectionPatterns],
        embeddingModel: c.embeddingModel,
        embeddingDimensions: c.embeddingDimensions,
        embedding: c.embedding ? [...c.embedding] : null,
      });
    }

    return results;
  }

  /**
   * Resolves a single chunk strictly verifying tenant ownership, pre-authorized KB membership,
   * active version status, and unarchived state (zero internal storage URIs exposed).
   */
  public async resolveAuthorizedChunk(
    tenantId: string,
    allowedKbIds: string[],
    chunkId: string
  ): Promise<RagCitationResolution | null> {
    if (allowedKbIds.length === 0) return null;

    if (this.usePostgres()) {
      if (!isUuid(chunkId)) return null;
      try {
        const rows = await this.dbManager
          .getDb()
          .select({
            chunkId: knowledgeChunks.id,
            kbId: knowledgeDocuments.kbId,
            documentId: knowledgeDocuments.id,
            versionId: knowledgeChunks.versionId,
            versionNumber: knowledgeDocumentVersions.versionNumber,
            title: knowledgeDocuments.title,
            mimeType: knowledgeDocuments.mimeType,
            pageNumber: knowledgeChunks.pageNumber,
            headingPath: knowledgeChunks.headingPath,
            sheetRange: knowledgeChunks.sheetRange,
            chunkIndex: knowledgeChunks.chunkIndex,
            charStart: knowledgeChunks.charStart,
            charEnd: knowledgeChunks.charEnd,
            tokenCount: knowledgeChunks.tokenCount,
            injectionWarning: knowledgeChunks.injectionWarning,
            injectionPatterns: knowledgeChunks.injectionPatterns,
            content: knowledgeChunks.content,
            chunkArchivedAt: knowledgeChunks.archivedAt,
            docArchivedAt: knowledgeDocuments.archivedAt,
            kbArchivedAt: knowledgeBases.archivedAt,
            isActiveVersion: knowledgeChunks.isActiveVersion,
            activeVersionId: knowledgeDocuments.activeVersionId,
            docStatus: knowledgeDocuments.status,
          })
          .from(knowledgeChunks)
          .innerJoin(knowledgeDocuments, eq(knowledgeChunks.documentId, knowledgeDocuments.id))
          .innerJoin(knowledgeBases, eq(knowledgeDocuments.kbId, knowledgeBases.id))
          .leftJoin(
            knowledgeDocumentVersions,
            eq(knowledgeChunks.versionId, knowledgeDocumentVersions.id)
          )
          .where(
            and(
              eq(knowledgeChunks.id, chunkId),
              eq(knowledgeChunks.tenantId, tenantId),
              eq(knowledgeDocuments.tenantId, tenantId),
              eq(knowledgeBases.tenantId, tenantId),
              eq(knowledgeChunks.isActiveVersion, true),
              isNull(knowledgeChunks.archivedAt),
              isNull(knowledgeDocuments.archivedAt),
              isNull(knowledgeBases.archivedAt),
              sql`${knowledgeDocuments.kbId} = ANY(${allowedKbIds}::uuid[])`,
              sql`${knowledgeDocuments.status} IN ('indexed', 'ready')`,
              sql`${knowledgeChunks.versionId} = ${knowledgeDocuments.activeVersionId}`
            )
          )
          .limit(1);

        const row = rows[0];
        if (!row || !row.kbId) return null;

        return {
          chunkId: row.chunkId,
          kbId: row.kbId,
          documentId: row.documentId,
          versionId: row.versionId ?? null,
          versionNumber: row.versionNumber ?? null,
          title: row.title,
          mimeType: row.mimeType,
          pageNumber: row.pageNumber ?? null,
          headingPath: row.headingPath ?? null,
          sheetRange: row.sheetRange ?? null,
          chunkIndex: row.chunkIndex,
          charStart: row.charStart ?? null,
          charEnd: row.charEnd ?? null,
          tokenCount: row.tokenCount ?? null,
          injectionWarning: row.injectionWarning,
          injectionPatterns: [...(row.injectionPatterns ?? [])],
          content: row.content,
          archived: Boolean(row.chunkArchivedAt || row.docArchivedAt || row.kbArchivedAt),
          activeVersion: Boolean(row.isActiveVersion && row.activeVersionId === row.versionId),
        };
      } catch (err) {
        this.wrapDbError(err);
      }
    }

    const c = this.devChunks.get(chunkId);
    if (!c || c.tenantId !== tenantId) return null;
    if (!c.isActiveVersion || c.archivedAt || !c.versionId) return null;

    const doc = this.devDocs.get(c.documentId);
    if (!doc || doc.tenantId !== tenantId || doc.archivedAt) return null;
    if (!doc.kbId || !allowedKbIds.includes(doc.kbId)) return null;
    if (doc.status !== 'indexed' && doc.status !== 'ready') return null;
    if (doc.activeVersionId !== c.versionId) return null;

    const kb = this.devBases.get(doc.kbId);
    if (!kb || kb.tenantId !== tenantId || kb.archivedAt) return null;

    const ver = this.devVersions.get(c.versionId);
    if (ver && ver.status === 'archived') return null;

    return {
      chunkId: c.id,
      kbId: doc.kbId,
      documentId: doc.id,
      versionId: c.versionId,
      versionNumber: ver?.versionNumber ?? null,
      title: doc.title,
      mimeType: doc.mimeType,
      pageNumber: c.pageNumber,
      headingPath: c.headingPath,
      sheetRange: c.sheetRange,
      chunkIndex: c.chunkIndex,
      charStart: c.charStart,
      charEnd: c.charEnd,
      tokenCount: c.tokenCount,
      injectionWarning: c.injectionWarning,
      injectionPatterns: [...c.injectionPatterns],
      content: c.content,
      archived: false,
      activeVersion: true,
    };
  }
}

