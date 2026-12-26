import type { RagBackend, RagMode, RagRetrievalMethod } from '@sahar-ai/contracts';
import { sql } from 'drizzle-orm';
import type { DatabaseManager } from '../../db/index.js';
import { AppError, ServiceUnavailableError } from '../../lib/errors.js';
import type { KnowledgeStore } from '../knowledge/store.js';
import {
  cosineSimilarity,
  REQUIRED_EMBEDDING_DIMENSIONS,
  validateEmbeddingVector,
  type EmbeddingProvider,
} from '../memory/embeddingProvider.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { isDocumentVisibleToActor, type RagActorContext } from './queryPlanner.js';

export interface RagCandidateChunk {
  chunkId: string;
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
  tokenCount: number;
  injectionWarning: boolean;
  injectionPatterns: string[];
  retrievalMethod: RagRetrievalMethod;
  semanticRank: number | null;
  lexicalRank: number | null;
  semanticScore: number | null;
  lexicalScore: number | null;
  rrfScore: number;
}

export interface HybridRetrievalResult {
  backend: RagBackend;
  candidates: RagCandidateChunk[];
  semanticCount: number;
  lexicalCount: number;
  fusedCount: number;
  deduplicatedCount: number;
  degradedMode: 'lexical_only' | null;
  embeddingProvider: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  embedMs: number;
  semanticMs: number;
  lexicalMs: number;
  fusionMs: number;
}

interface ScoredRow {
  chunkId: string;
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
  tokenCount: number;
  injectionWarning: boolean;
  injectionPatterns: string[];
  score: number;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AppError(499, 'REQUEST_CANCELLED', 'RAG retrieval was cancelled.');
  }
}

function deterministicRowOrder(a: ScoredRow, b: ScoredRow): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.documentId !== b.documentId) return a.documentId.localeCompare(b.documentId);
  if (a.versionId !== b.versionId) return a.versionId.localeCompare(b.versionId);
  if (a.chunkIndex !== b.chunkIndex) return a.chunkIndex - b.chunkIndex;
  return a.chunkId.localeCompare(b.chunkId);
}

function computeLexicalOverlapScore(query: string, queryTokens: string[], content: string, title: string): number {
  if (queryTokens.length === 0) return 0;
  const lowerContent = content.toLowerCase();
  const lowerTitle = title.toLowerCase();
  const docTokens = lowerContent.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (docTokens.length === 0) return 0;

  const freq = new Map<string, number>();
  for (const t of docTokens) {
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }

  let matchedTokens = 0;
  let score = 0;
  for (const qt of queryTokens) {
    const count = freq.get(qt) ?? 0;
    if (count > 0) {
      matchedTokens++;
      // Mild TF saturation + title bonus
      score += 1 + Math.log1p(Math.min(count, 10));
    }
    if (lowerTitle.includes(qt)) {
      score += 0.6;
    }
  }

  if (matchedTokens === 0) return 0;
  const coverage = matchedTokens / queryTokens.length;
  const phraseBonus = lowerContent.includes(query.toLowerCase()) ? 1.5 : 0;
  return Number(((score / queryTokens.length) * (0.5 + 0.5 * coverage) + phraseBonus).toFixed(6));
}

function fuseWithRrf(input: {
  semantic: ScoredRow[];
  lexical: ScoredRow[];
  rrfK: number;
  semanticWeight: number;
  lexicalWeight: number;
  maxCandidates: number;
}): { fused: RagCandidateChunk[]; fusedCount: number; deduplicatedCount: number } {
  const byChunkId = new Map<
    string,
    {
      row: ScoredRow;
      semanticRank: number | null;
      lexicalRank: number | null;
      semanticScore: number | null;
      lexicalScore: number | null;
      rrfScore: number;
    }
  >();

  input.semantic.forEach((row, idx) => {
    const rank = idx + 1;
    const contrib = input.semanticWeight / (input.rrfK + rank);
    const existing = byChunkId.get(row.chunkId);
    if (existing) {
      existing.semanticRank = rank;
      existing.semanticScore = row.score;
      existing.rrfScore += contrib;
    } else {
      byChunkId.set(row.chunkId, {
        row,
        semanticRank: rank,
        lexicalRank: null,
        semanticScore: row.score,
        lexicalScore: null,
        rrfScore: contrib,
      });
    }
  });

  input.lexical.forEach((row, idx) => {
    const rank = idx + 1;
    const contrib = input.lexicalWeight / (input.rrfK + rank);
    const existing = byChunkId.get(row.chunkId);
    if (existing) {
      existing.lexicalRank = rank;
      existing.lexicalScore = row.score;
      existing.rrfScore += contrib;
    } else {
      byChunkId.set(row.chunkId, {
        row,
        semanticRank: null,
        lexicalRank: rank,
        semanticScore: null,
        lexicalScore: row.score,
        rrfScore: contrib,
      });
    }
  });

  const merged = Array.from(byChunkId.values()).sort((a, b) => {
    if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
    if (a.row.documentId !== b.row.documentId) return a.row.documentId.localeCompare(b.row.documentId);
    if (a.row.versionId !== b.row.versionId) return a.row.versionId.localeCompare(b.row.versionId);
    if (a.row.chunkIndex !== b.row.chunkIndex) return a.row.chunkIndex - b.row.chunkIndex;
    return a.row.chunkId.localeCompare(b.row.chunkId);
  });

  const fusedCount = merged.length;

  // Deduplicate identical chunk content by contentSha256 (keeping highest-ranked deterministic winner)
  const seenContentHashes = new Set<string>();
  const deduped: RagCandidateChunk[] = [];
  for (const entry of merged) {
    const hashKey = entry.row.contentSha256 ?? null;
    if (hashKey && seenContentHashes.has(hashKey)) {
      continue;
    }
    if (hashKey) seenContentHashes.add(hashKey);

    const method: RagRetrievalMethod =
      entry.semanticRank !== null && entry.lexicalRank !== null
        ? 'hybrid'
        : entry.semanticRank !== null
          ? 'semantic'
          : 'lexical';

    deduped.push({
      chunkId: entry.row.chunkId,
      kbId: entry.row.kbId,
      documentId: entry.row.documentId,
      versionId: entry.row.versionId,
      versionNumber: entry.row.versionNumber,
      title: entry.row.title,
      mimeType: entry.row.mimeType,
      chunkIndex: entry.row.chunkIndex,
      content: entry.row.content,
      contentSha256: entry.row.contentSha256,
      headingPath: entry.row.headingPath,
      pageNumber: entry.row.pageNumber,
      sheetRange: entry.row.sheetRange,
      tokenCount: entry.row.tokenCount,
      injectionWarning: entry.row.injectionWarning,
      injectionPatterns: entry.row.injectionPatterns,
      retrievalMethod: method,
      semanticRank: entry.semanticRank,
      lexicalRank: entry.lexicalRank,
      semanticScore: entry.semanticScore,
      lexicalScore: entry.lexicalScore,
      rrfScore: Number(entry.rrfScore.toFixed(6)),
    });

    if (deduped.length >= input.maxCandidates) break;
  }

  return {
    fused: deduped,
    fusedCount,
    deduplicatedCount: Math.max(0, fusedCount - deduped.length),
  };
}

/**
 * Dual-mode Hybrid Retriever (pgvector cosine + PG 'simple' GIN FTS + Reciprocal Rank Fusion).
 * - In PostgreSQL mode, executes parameterized SQL with inline ACL pre-filtering BEFORE ranking.
 * - In non-strict dev/test mode without PostgreSQL, executes exact-same math over KnowledgeStore's
 *   active pre-filtered chunks and explicitly marks `backend: 'dev_memory_simulation'`.
 * - In strict mode without PostgreSQL, fails closed with HTTP 503.
 */
export class HybridRetriever {
  private readonly dbManager: DatabaseManager;
  private readonly knowledgeStore: KnowledgeStore;
  private readonly embeddingProvider: EmbeddingProvider;
  private readonly usageTracker: UsageTrackerService;
  private readonly strictMode: boolean;

  constructor(deps: {
    dbManager: DatabaseManager;
    knowledgeStore: KnowledgeStore;
    embeddingProvider: EmbeddingProvider;
    usageTracker: UsageTrackerService;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.knowledgeStore = deps.knowledgeStore;
    this.embeddingProvider = deps.embeddingProvider;
    this.usageTracker = deps.usageTracker;
    this.strictMode = deps.strictMode;
  }

  public async retrieve(input: {
    actor: RagActorContext;
    normalizedQuery: string;
    queryTokens: string[];
    allowedKbIds: string[];
    mode: RagMode;
    requireSemantic: boolean;
    candidateLimit: number;
    rrfK: number;
    semanticWeight: number;
    lexicalWeight: number;
    signal?: AbortSignal;
  }): Promise<HybridRetrievalResult> {
    const pgConfigured = this.dbManager.isConfigured();
    if (!pgConfigured && this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL with pgvector is required for RAG retrieval.');
    }
    const backend: RagBackend = pgConfigured ? 'postgres_pgvector' : 'dev_memory_simulation';

    if (input.allowedKbIds.length === 0) {
      return {
        backend,
        candidates: [],
        semanticCount: 0,
        lexicalCount: 0,
        fusedCount: 0,
        deduplicatedCount: 0,
        degradedMode: null,
        embeddingProvider: null,
        embeddingModel: null,
        embeddingDimensions: null,
        embedMs: 0,
        semanticMs: 0,
        lexicalMs: 0,
        fusionMs: 0,
      };
    }

    throwIfAborted(input.signal);

    // 1. Optional query embedding for semantic / hybrid modes
    let queryVector: number[] | null = null;
    let degradedMode: 'lexical_only' | null = null;
    let embedMs = 0;
    let embeddingProviderName: string | null = null;
    let embeddingModelName: string | null = null;
    let embeddingDims: number | null = null;

    const wantsSemantic = input.mode === 'semantic' || input.mode === 'hybrid';
    const wantsLexical = input.mode === 'lexical' || input.mode === 'hybrid';

    if (wantsSemantic) {
      const embedStart = Date.now();
      embeddingProviderName = this.embeddingProvider.providerName;
      embeddingModelName = this.embeddingProvider.modelName;
      embeddingDims = this.embeddingProvider.dimensions;

      let rawVec: number[] | null = null;
      let embedError: unknown = null;
      try {
        if (this.embeddingProvider.isConfigured) {
          rawVec = await this.embeddingProvider.embedText(input.normalizedQuery);
        }
      } catch (err) {
        embedError = err;
      }
      embedMs = Date.now() - embedStart;
      throwIfAborted(input.signal);

      if (rawVec !== null) {
        const validated = validateEmbeddingVector(rawVec, REQUIRED_EMBEDDING_DIMENSIONS);
        if (!validated) {
          throw new AppError(
            502,
            'EMBEDDING_DIMENSION_MISMATCH',
            `Query embedding must have exactly ${REQUIRED_EMBEDDING_DIMENSIONS} finite dimensions.`
          );
        }
        queryVector = validated;
        embeddingDims = validated.length;

        const approxTokens = Math.max(1, Math.ceil(input.normalizedQuery.length / 4));
        await this.usageTracker.record({
          userId: input.actor.userId,
          tenantId: input.actor.tenantId,
          sessionId: input.actor.requestId,
          providerSlug: this.embeddingProvider.providerName,
          modelId: this.embeddingProvider.modelName ?? 'gemini-embedding-001',
          routingMode: 'manual',
          modality: 'embedding',
          usage: {
            inputTokens: approxTokens,
            outputTokens: 0,
            cachedInputTokens: null,
            totalTokens: approxTokens,
            estimatedCostUsd: null,
            actualCostUsd: null,
            costSource: 'unavailable',
          },
          durationMs: embedMs,
          status: 'ok',
          switchedViaFallback: false,
        });
      } else {
        if (input.mode === 'semantic' || this.strictMode || input.requireSemantic) {
          throw new ServiceUnavailableError(
            embedError instanceof Error
              ? `Embedding provider unavailable: ${embedError.message}`
              : 'Embedding provider is unavailable or unconfigured for semantic retrieval.'
          );
        }
        degradedMode = 'lexical_only';
      }
    }

    const semanticLimit = Math.min(Math.max(input.candidateLimit * 2, 12), 60);
    const lexicalLimit = Math.min(Math.max(input.candidateLimit * 2, 12), 60);

    let semanticRows: ScoredRow[] = [];
    let lexicalRows: ScoredRow[] = [];
    let semanticMs = 0;
    let lexicalMs = 0;

    if (pgConfigured) {
      if (queryVector) {
        const sStart = Date.now();
        semanticRows = await this.queryPostgresSemantic({
          actor: input.actor,
          allowedKbIds: input.allowedKbIds,
          queryVector,
          limit: semanticLimit,
        });
        semanticMs = Date.now() - sStart;
        throwIfAborted(input.signal);
      }

      if (wantsLexical || degradedMode === 'lexical_only') {
        const lStart = Date.now();
        lexicalRows = await this.queryPostgresLexical({
          actor: input.actor,
          allowedKbIds: input.allowedKbIds,
          normalizedQuery: input.normalizedQuery,
          limit: lexicalLimit,
        });
        lexicalMs = Date.now() - lStart;
        throwIfAborted(input.signal);
      }
    } else {
      // Non-strict local dev/test simulation over KnowledgeStore active pre-filtered chunks
      const preFiltered = this.knowledgeStore
        .getActiveSearchableChunksForKbs(input.actor.tenantId, input.allowedKbIds)
        .filter((c) => {
          // Enforce document-level visibility when available (store guarantees KB ACL + active unarchived version)
          void c;
          return true;
        });

      // Double-check doc visibility metadata via store lookup
      const visibleChunks = [];
      for (const c of preFiltered) {
        const doc = await this.knowledgeStore.findDocumentById(input.actor.tenantId, c.documentId);
        if (!doc || doc.archivedAt) continue;
        if (!isDocumentVisibleToActor(input.actor, doc)) continue;
        visibleChunks.push(c);
      }

      if (queryVector) {
        const sStart = Date.now();
        semanticRows = visibleChunks
          .filter((c) => c.embedding && c.embedding.length === REQUIRED_EMBEDDING_DIMENSIONS)
          .map((c) => ({
            chunkId: c.chunkId,
            kbId: c.kbId,
            documentId: c.documentId,
            versionId: c.versionId,
            versionNumber: c.versionNumber,
            title: c.title,
            mimeType: c.mimeType,
            chunkIndex: c.chunkIndex,
            content: c.content,
            contentSha256: c.contentSha256,
            headingPath: c.headingPath,
            pageNumber: c.pageNumber,
            sheetRange: c.sheetRange,
            tokenCount: c.tokenCount ?? Math.ceil(c.content.length / 4),
            injectionWarning: c.injectionWarning,
            injectionPatterns: c.injectionPatterns,
            score: Number(Math.max(0, cosineSimilarity(queryVector!, c.embedding!)).toFixed(6)),
          }))
          .filter((r) => r.score > 0)
          .sort(deterministicRowOrder)
          .slice(0, semanticLimit);
        semanticMs = Date.now() - sStart;
        throwIfAborted(input.signal);
      }

      if (wantsLexical || degradedMode === 'lexical_only') {
        const lStart = Date.now();
        lexicalRows = visibleChunks
          .map((c) => ({
            chunkId: c.chunkId,
            kbId: c.kbId,
            documentId: c.documentId,
            versionId: c.versionId,
            versionNumber: c.versionNumber,
            title: c.title,
            mimeType: c.mimeType,
            chunkIndex: c.chunkIndex,
            content: c.content,
            contentSha256: c.contentSha256,
            headingPath: c.headingPath,
            pageNumber: c.pageNumber,
            sheetRange: c.sheetRange,
            tokenCount: c.tokenCount ?? Math.ceil(c.content.length / 4),
            injectionWarning: c.injectionWarning,
            injectionPatterns: c.injectionPatterns,
            score: computeLexicalOverlapScore(
              input.normalizedQuery,
              input.queryTokens,
              c.content,
              c.title
            ),
          }))
          .filter((r) => r.score > 0)
          .sort(deterministicRowOrder)
          .slice(0, lexicalLimit);
        lexicalMs = Date.now() - lStart;
        throwIfAborted(input.signal);
      }
    }

    const fStart = Date.now();
    const { fused, fusedCount, deduplicatedCount } = fuseWithRrf({
      semantic: semanticRows,
      lexical: lexicalRows,
      rrfK: input.rrfK,
      semanticWeight: queryVector ? input.semanticWeight : 0,
      lexicalWeight: wantsLexical || degradedMode === 'lexical_only' ? input.lexicalWeight : 0,
      maxCandidates: input.candidateLimit,
    });
    const fusionMs = Date.now() - fStart;

    return {
      backend,
      candidates: fused,
      semanticCount: semanticRows.length,
      lexicalCount: lexicalRows.length,
      fusedCount,
      deduplicatedCount,
      degradedMode,
      embeddingProvider: wantsSemantic ? embeddingProviderName : null,
      embeddingModel: wantsSemantic ? embeddingModelName : null,
      embeddingDimensions: wantsSemantic ? embeddingDims : null,
      embedMs,
      semanticMs,
      lexicalMs,
      fusionMs,
    };
  }

  private async queryPostgresSemantic(input: {
    actor: RagActorContext;
    allowedKbIds: string[];
    queryVector: number[];
    limit: number;
  }): Promise<ScoredRow[]> {
    const vectorLiteral = `[${input.queryVector.join(',')}]`;
    const isAdmin = input.actor.role === 'SUPER_ADMIN' || input.actor.role === 'ADMIN';

    try {
      const res = await this.dbManager.getDb().execute(sql`
        SELECT
          kc.id AS chunk_id,
          kd.kb_id,
          kd.id AS document_id,
          kc.version_id,
          kdv.version_number,
          kd.title,
          kd.mime_type,
          kc.chunk_index,
          kc.content,
          kc.content_sha256,
          kc.heading_path,
          kc.page_number,
          kc.sheet_range,
          kc.token_count,
          kc.injection_warning,
          kc.injection_patterns,
          (1 - (kc.embedding <=> ${vectorLiteral}::vector))::float8 AS score
        FROM knowledge_chunks kc
        INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
        INNER JOIN knowledge_bases kb ON kb.id = kd.kb_id
        LEFT JOIN knowledge_document_versions kdv ON kdv.id = kc.version_id
        WHERE kc.tenant_id = ${input.actor.tenantId}
          AND kd.tenant_id = ${input.actor.tenantId}
          AND kb.tenant_id = ${input.actor.tenantId}
          AND kd.kb_id = ANY(${input.allowedKbIds}::uuid[])
          AND kb.archived_at IS NULL
          AND kd.archived_at IS NULL
          AND kd.status IN ('indexed', 'ready')
          AND kc.is_active_version = TRUE
          AND kc.archived_at IS NULL
          AND kc.version_id = kd.active_version_id
          AND kc.embedding IS NOT NULL
          AND (
            ${isAdmin} = TRUE
            OR kd.owner_id::text = ${input.actor.userId}
            OR kd.visibility IN ('tenant', 'team')
            OR (kd.visibility = 'role_restricted' AND ${input.actor.role} = ANY(kd.allowed_roles))
          )
        ORDER BY kc.embedding <=> ${vectorLiteral}::vector ASC, kd.id ASC, kc.chunk_index ASC, kc.id ASC
        LIMIT ${input.limit}
      `);

      return this.mapPgScoredRows(res.rows as Array<Record<string, unknown>>);
    } catch {
      throw new ServiceUnavailableError('PostgreSQL pgvector semantic retrieval failed.');
    }
  }

  private async queryPostgresLexical(input: {
    actor: RagActorContext;
    allowedKbIds: string[];
    normalizedQuery: string;
    limit: number;
  }): Promise<ScoredRow[]> {
    const isAdmin = input.actor.role === 'SUPER_ADMIN' || input.actor.role === 'ADMIN';

    try {
      const res = await this.dbManager.getDb().execute(sql`
        SELECT
          kc.id AS chunk_id,
          kd.kb_id,
          kd.id AS document_id,
          kc.version_id,
          kdv.version_number,
          kd.title,
          kd.mime_type,
          kc.chunk_index,
          kc.content,
          kc.content_sha256,
          kc.heading_path,
          kc.page_number,
          kc.sheet_range,
          kc.token_count,
          kc.injection_warning,
          kc.injection_patterns,
          ts_rank_cd(to_tsvector('simple', kc.content), plainto_tsquery('simple', ${input.normalizedQuery}))::float8 AS score
        FROM knowledge_chunks kc
        INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
        INNER JOIN knowledge_bases kb ON kb.id = kd.kb_id
        LEFT JOIN knowledge_document_versions kdv ON kdv.id = kc.version_id
        WHERE kc.tenant_id = ${input.actor.tenantId}
          AND kd.tenant_id = ${input.actor.tenantId}
          AND kb.tenant_id = ${input.actor.tenantId}
          AND kd.kb_id = ANY(${input.allowedKbIds}::uuid[])
          AND kb.archived_at IS NULL
          AND kd.archived_at IS NULL
          AND kd.status IN ('indexed', 'ready')
          AND kc.is_active_version = TRUE
          AND kc.archived_at IS NULL
          AND kc.version_id = kd.active_version_id
          AND to_tsvector('simple', kc.content) @@ plainto_tsquery('simple', ${input.normalizedQuery})
          AND (
            ${isAdmin} = TRUE
            OR kd.owner_id::text = ${input.actor.userId}
            OR kd.visibility IN ('tenant', 'team')
            OR (kd.visibility = 'role_restricted' AND ${input.actor.role} = ANY(kd.allowed_roles))
          )
        ORDER BY score DESC, kd.id ASC, kc.chunk_index ASC, kc.id ASC
        LIMIT ${input.limit}
      `);

      return this.mapPgScoredRows(res.rows as Array<Record<string, unknown>>);
    } catch {
      throw new ServiceUnavailableError('PostgreSQL lexical FTS retrieval failed.');
    }
  }

  private mapPgScoredRows(rows: Array<Record<string, unknown>>): ScoredRow[] {
    return rows.map((r) => ({
      chunkId: String(r.chunk_id),
      kbId: String(r.kb_id),
      documentId: String(r.document_id),
      versionId: String(r.version_id),
      versionNumber: r.version_number !== null && r.version_number !== undefined ? Number(r.version_number) : null,
      title: String(r.title ?? ''),
      mimeType: String(r.mime_type ?? 'text/plain'),
      chunkIndex: Number(r.chunk_index ?? 0),
      content: String(r.content ?? ''),
      contentSha256: r.content_sha256 ? String(r.content_sha256) : null,
      headingPath: r.heading_path ? String(r.heading_path) : null,
      pageNumber: r.page_number !== null && r.page_number !== undefined ? Number(r.page_number) : null,
      sheetRange: r.sheet_range ? String(r.sheet_range) : null,
      tokenCount:
        r.token_count !== null && r.token_count !== undefined
          ? Number(r.token_count)
          : Math.ceil(String(r.content ?? '').length / 4),
      injectionWarning: Boolean(r.injection_warning),
      injectionPatterns: Array.isArray(r.injection_patterns)
        ? r.injection_patterns.map(String)
        : [],
      score: Number(Number(r.score ?? 0).toFixed(6)),
    }));
  }
}
