import crypto from 'node:crypto';
import type {
  RagAnswerMode,
  RagBackend,
  RagConfigRecord,
  RagCursorPage,
  RagMode,
  RagRetrievalLogRecord,
} from '@sahar-ai/contracts';
import { and, desc, eq, gte, lt, lte } from 'drizzle-orm';
import type { DatabaseManager } from '../../db/index.js';
import { ragRetrievalLogs, ragTenantConfigs } from '../../db/schema.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';

export const DEFAULT_RAG_CONFIG: Omit<RagConfigRecord, 'tenantId' | 'updatedAt'> = {
  defaultTopK: 6,
  minScore: 0.01,
  maxContextTokens: 2000,
  defaultAnswerMode: 'strict',
  rrfK: 60,
  semanticWeight: 1.0,
  lexicalWeight: 1.0,
  requireSemantic: true,
  updatedByUserId: null,
};

function mapLogRow(r: typeof ragRetrievalLogs.$inferSelect): RagRetrievalLogRecord {
  return {
    id: r.id,
    tenantId: r.tenantId,
    userId: r.userId,
    userRole: r.userRole,
    requestId: r.requestId ?? null,
    querySha256: r.querySha256,
    kbIds: [...(r.kbIds ?? [])],
    mode: r.mode as RagMode,
    answerMode: (r.answerMode as RagAnswerMode | null) ?? null,
    backend: r.backend as RagBackend,
    semanticCount: r.semanticCount,
    lexicalCount: r.lexicalCount,
    rrfCount: r.rrfCount,
    returnedCount: r.returnedCount,
    semanticLatencyMs: r.semanticLatencyMs ?? null,
    lexicalLatencyMs: r.lexicalLatencyMs ?? null,
    rerankLatencyMs: r.rerankLatencyMs ?? null,
    totalLatencyMs: r.totalLatencyMs,
    contextTokenEstimate: r.contextTokenEstimate,
    providerSlug: r.providerSlug ?? null,
    modelId: r.modelId ?? null,
    citationCount: r.citationCount,
    topScore: r.topScore ?? null,
    insufficientEvidence: r.insufficientEvidence,
    degradedMode: (r.degradedMode as 'lexical_only' | null) ?? null,
    injectionWarningCount: r.injectionWarningCount,
    citedChunkIds: [...(r.citedChunkIds ?? [])],
    failureCategory: r.failureCategory ?? null,
    feedbackRating: r.feedbackRating === 1 || r.feedbackRating === -1 ? r.feedbackRating : null,
    createdAt: r.createdAt.toISOString(),
  };
}

function mapConfigRow(r: typeof ragTenantConfigs.$inferSelect): RagConfigRecord {
  return {
    tenantId: r.tenantId,
    defaultTopK: r.defaultTopK,
    minScore: r.minScore,
    maxContextTokens: r.maxContextTokens,
    defaultAnswerMode: r.defaultAnswerMode as RagAnswerMode,
    rrfK: r.rrfK,
    semanticWeight: r.semanticWeight,
    lexicalWeight: r.lexicalWeight,
    requireSemantic: r.requireSemantic,
    updatedByUserId: r.updatedByUserId ?? null,
    updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * Privacy-safe persistence for `rag_retrieval_logs` and `rag_tenant_configs`.
 * Never stores raw query strings, chunk bodies, secrets, or user PII in telemetry logs.
 */
export class RagTelemetryStore {
  private readonly dbManager: DatabaseManager;
  private readonly strictMode: boolean;
  private readonly devLogs = new Map<string, RagRetrievalLogRecord>();
  private readonly devConfigs = new Map<string, RagConfigRecord>();

  constructor(deps: { dbManager: DatabaseManager; strictMode: boolean }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
  }

  private usePostgres(): boolean {
    if (this.dbManager.isConfigured()) return true;
    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for RAG telemetry and config.');
    }
    return false;
  }

  public async getConfig(tenantId: string): Promise<RagConfigRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .select()
          .from(ragTenantConfigs)
          .where(eq(ragTenantConfigs.tenantId, tenantId))
          .limit(1);
        if (row) return mapConfigRow(row);
      } catch {
        throw new ServiceUnavailableError('Failed to read RAG tenant configuration.');
      }
    } else {
      const existing = this.devConfigs.get(tenantId);
      if (existing) return { ...existing };
    }

    return {
      tenantId,
      ...DEFAULT_RAG_CONFIG,
      updatedAt: new Date(0).toISOString(),
    };
  }

  public async upsertConfig(
    tenantId: string,
    actorUserId: string,
    patch: Partial<{
      defaultTopK: number;
      minScore: number;
      maxContextTokens: number;
      defaultAnswerMode: RagAnswerMode;
      rrfK: number;
      semanticWeight: number;
      lexicalWeight: number;
      requireSemantic: boolean;
    }>
  ): Promise<RagConfigRecord> {
    const current = await this.getConfig(tenantId);
    const next: RagConfigRecord = {
      tenantId,
      defaultTopK: patch.defaultTopK ?? current.defaultTopK,
      minScore: patch.minScore ?? current.minScore,
      maxContextTokens: patch.maxContextTokens ?? current.maxContextTokens,
      defaultAnswerMode: patch.defaultAnswerMode ?? current.defaultAnswerMode,
      rrfK: patch.rrfK ?? current.rrfK,
      semanticWeight: patch.semanticWeight ?? current.semanticWeight,
      lexicalWeight: patch.lexicalWeight ?? current.lexicalWeight,
      requireSemantic: patch.requireSemantic ?? current.requireSemantic,
      updatedByUserId: actorUserId,
      updatedAt: new Date().toISOString(),
    };

    if (next.semanticWeight + next.lexicalWeight <= 0) {
      throw new ValidationError('Sum of semanticWeight and lexicalWeight must be > 0.');
    }

    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(ragTenantConfigs)
          .values({
            tenantId: next.tenantId,
            defaultTopK: next.defaultTopK,
            minScore: next.minScore,
            maxContextTokens: next.maxContextTokens,
            defaultAnswerMode: next.defaultAnswerMode,
            rrfK: next.rrfK,
            semanticWeight: next.semanticWeight,
            lexicalWeight: next.lexicalWeight,
            requireSemantic: next.requireSemantic,
            updatedByUserId: actorUserId,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: ragTenantConfigs.tenantId,
            set: {
              defaultTopK: next.defaultTopK,
              minScore: next.minScore,
              maxContextTokens: next.maxContextTokens,
              defaultAnswerMode: next.defaultAnswerMode,
              rrfK: next.rrfK,
              semanticWeight: next.semanticWeight,
              lexicalWeight: next.lexicalWeight,
              requireSemantic: next.requireSemantic,
              updatedByUserId: actorUserId,
              updatedAt: new Date(),
            },
          })
          .returning();
        return mapConfigRow(row!);
      } catch {
        throw new ServiceUnavailableError('Failed to save RAG tenant configuration.');
      }
    }

    this.devConfigs.set(tenantId, next);
    return { ...next };
  }

  public async recordLog(input: {
    tenantId: string;
    userId: string;
    userRole: string;
    requestId: string | null;
    querySha256: string;
    kbIds: string[];
    mode: RagMode;
    answerMode: RagAnswerMode | null;
    backend: RagBackend;
    semanticCount: number;
    lexicalCount: number;
    rrfCount: number;
    returnedCount: number;
    semanticLatencyMs: number | null;
    lexicalLatencyMs: number | null;
    rerankLatencyMs: number | null;
    totalLatencyMs: number;
    contextTokenEstimate: number;
    providerSlug: string | null;
    modelId: string | null;
    citationCount: number;
    topScore: number | null;
    insufficientEvidence: boolean;
    degradedMode: 'lexical_only' | null;
    injectionWarningCount: number;
    citedChunkIds: string[];
    failureCategory: string | null;
  }): Promise<RagRetrievalLogRecord> {
    if (this.usePostgres()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(ragRetrievalLogs)
          .values({
            tenantId: input.tenantId,
            userId: input.userId,
            userRole: input.userRole,
            requestId: input.requestId,
            querySha256: input.querySha256,
            kbIds: input.kbIds,
            mode: input.mode,
            answerMode: input.answerMode,
            backend: input.backend,
            semanticCount: input.semanticCount,
            lexicalCount: input.lexicalCount,
            rrfCount: input.rrfCount,
            returnedCount: input.returnedCount,
            semanticLatencyMs: input.semanticLatencyMs,
            lexicalLatencyMs: input.lexicalLatencyMs,
            rerankLatencyMs: input.rerankLatencyMs,
            totalLatencyMs: input.totalLatencyMs,
            contextTokenEstimate: input.contextTokenEstimate,
            providerSlug: input.providerSlug,
            modelId: input.modelId,
            citationCount: input.citationCount,
            topScore: input.topScore,
            insufficientEvidence: input.insufficientEvidence,
            degradedMode: input.degradedMode,
            injectionWarningCount: input.injectionWarningCount,
            citedChunkIds: input.citedChunkIds,
            failureCategory: input.failureCategory,
          })
          .returning();
        return mapLogRow(row!);
      } catch {
        throw new ServiceUnavailableError('Failed to persist RAG retrieval telemetry log.');
      }
    }

    const record: RagRetrievalLogRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      userId: input.userId,
      userRole: input.userRole,
      requestId: input.requestId,
      querySha256: input.querySha256,
      kbIds: [...input.kbIds],
      mode: input.mode,
      answerMode: input.answerMode,
      backend: input.backend,
      semanticCount: input.semanticCount,
      lexicalCount: input.lexicalCount,
      rrfCount: input.rrfCount,
      returnedCount: input.returnedCount,
      semanticLatencyMs: input.semanticLatencyMs,
      lexicalLatencyMs: input.lexicalLatencyMs,
      rerankLatencyMs: input.rerankLatencyMs,
      totalLatencyMs: input.totalLatencyMs,
      contextTokenEstimate: input.contextTokenEstimate,
      providerSlug: input.providerSlug,
      modelId: input.modelId,
      citationCount: input.citationCount,
      topScore: input.topScore,
      insufficientEvidence: input.insufficientEvidence,
      degradedMode: input.degradedMode,
      injectionWarningCount: input.injectionWarningCount,
      citedChunkIds: [...input.citedChunkIds],
      failureCategory: input.failureCategory,
      feedbackRating: null,
      createdAt: new Date().toISOString(),
    };
    this.devLogs.set(record.id, record);
    if (this.devLogs.size > 5000) {
      const oldest = this.devLogs.keys().next().value;
      if (oldest) this.devLogs.delete(oldest);
    }
    return { ...record, kbIds: [...record.kbIds], citedChunkIds: [...record.citedChunkIds] };
  }

  public async submitFeedback(input: {
    tenantId: string;
    userId: string;
    userRole: string;
    retrievalLogId: string;
    rating: -1 | 1;
  }): Promise<RagRetrievalLogRecord> {
    if (this.usePostgres()) {
      try {
        const [existing] = await this.dbManager
          .getDb()
          .select()
          .from(ragRetrievalLogs)
          .where(
            and(
              eq(ragRetrievalLogs.id, input.retrievalLogId),
              eq(ragRetrievalLogs.tenantId, input.tenantId)
            )
          )
          .limit(1);

        if (!existing) {
          throw new NotFoundError('RAG retrieval log not found.');
        }
        if (
          existing.userId !== input.userId &&
          input.userRole !== 'SUPER_ADMIN' &&
          input.userRole !== 'ADMIN'
        ) {
          throw new ForbiddenError('Only the querying user or an admin may rate this retrieval.');
        }
        if (existing.feedbackRating !== null) {
          throw new ConflictError('Feedback has already been recorded for this retrieval.');
        }

        const [updated] = await this.dbManager
          .getDb()
          .update(ragRetrievalLogs)
          .set({ feedbackRating: input.rating })
          .where(
            and(
              eq(ragRetrievalLogs.id, input.retrievalLogId),
              eq(ragRetrievalLogs.tenantId, input.tenantId)
            )
          )
          .returning();
        if (!updated) throw new ConflictError('Feedback update conflict.');
        return mapLogRow(updated);
      } catch (err) {
        if (
          err instanceof NotFoundError ||
          err instanceof ForbiddenError ||
          err instanceof ConflictError
        ) {
          throw err;
        }
        throw new ServiceUnavailableError('Failed to record RAG feedback.');
      }
    }

    const existing = this.devLogs.get(input.retrievalLogId);
    if (!existing || existing.tenantId !== input.tenantId) {
      throw new NotFoundError('RAG retrieval log not found.');
    }
    if (
      existing.userId !== input.userId &&
      input.userRole !== 'SUPER_ADMIN' &&
      input.userRole !== 'ADMIN'
    ) {
      throw new ForbiddenError('Only the querying user or an admin may rate this retrieval.');
    }
    if (existing.feedbackRating !== null) {
      throw new ConflictError('Feedback has already been recorded for this retrieval.');
    }
    existing.feedbackRating = input.rating;
    return { ...existing, kbIds: [...existing.kbIds], citedChunkIds: [...existing.citedChunkIds] };
  }

  public async listLogs(input: {
    tenantId: string;
    insufficientOnly?: boolean;
    degradedOnly?: boolean;
    from?: Date;
    to?: Date;
    limit?: number;
    cursor?: string | null;
  }): Promise<RagCursorPage<RagRetrievalLogRecord>> {
    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
    const cursorDate = input.cursor ? new Date(input.cursor) : null;
    const validCursor = cursorDate && !Number.isNaN(cursorDate.getTime()) ? cursorDate : null;

    if (this.usePostgres()) {
      try {
        const conds = [eq(ragRetrievalLogs.tenantId, input.tenantId)];
        if (input.insufficientOnly) conds.push(eq(ragRetrievalLogs.insufficientEvidence, true));
        if (input.degradedOnly) conds.push(eq(ragRetrievalLogs.degradedMode, 'lexical_only'));
        if (input.from) conds.push(gte(ragRetrievalLogs.createdAt, input.from));
        if (input.to) conds.push(lte(ragRetrievalLogs.createdAt, input.to));
        if (validCursor) conds.push(lt(ragRetrievalLogs.createdAt, validCursor));

        const rows = await this.dbManager
          .getDb()
          .select()
          .from(ragRetrievalLogs)
          .where(and(...conds))
          .orderBy(desc(ragRetrievalLogs.createdAt))
          .limit(limit + 1);

        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;
        return {
          data: pageRows.map(mapLogRow),
          page: {
            nextCursor: hasMore ? pageRows[pageRows.length - 1]!.createdAt.toISOString() : null,
            hasMore,
          },
        };
      } catch {
        throw new ServiceUnavailableError('Failed to list RAG retrieval logs.');
      }
    }

    const filtered = Array.from(this.devLogs.values())
      .filter((log) => {
        if (log.tenantId !== input.tenantId) return false;
        if (input.insufficientOnly && !log.insufficientEvidence) return false;
        if (input.degradedOnly && log.degradedMode !== 'lexical_only') return false;
        const ts = Date.parse(log.createdAt);
        if (input.from && ts < input.from.getTime()) return false;
        if (input.to && ts > input.to.getTime()) return false;
        if (validCursor && ts >= validCursor.getTime()) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const hasMore = filtered.length > limit;
    const data = (hasMore ? filtered.slice(0, limit) : filtered).map((l) => ({
      ...l,
      kbIds: [...l.kbIds],
      citedChunkIds: [...l.citedChunkIds],
    }));

    return {
      data,
      page: {
        nextCursor: hasMore ? data[data.length - 1]!.createdAt : null,
        hasMore,
      },
    };
  }
}
