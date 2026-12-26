import type {
  PlatformRole,
  RagAnswerMode,
  RagCitationResolution,
  RagConfigRecord,
  RagContextResponse,
  RagCursorPage,
  RagMode,
  RagQueryResponse,
  RagRetrievalLogRecord,
  RagSearchPort,
  RagSearchPortResult,
  RagSearchResponse,
  RoutingMode,
} from '@sahar-ai/contracts';
import { AppError, NotFoundError, ValidationError } from '../../lib/errors.js';
import type {
  KnowledgeAuditService,
  KnowledgeIdempotencyStore,
  KnowledgeStore,
} from '../knowledge/index.js';
import { assembleRagContext } from './contextAssembler.js';
import type { GroundedGenerator } from './groundedGenerator.js';
import type { HybridRetriever } from './hybridRetriever.js';
import {
  isDocumentVisibleToActor,
  MAX_RAG_TOKEN_BUDGET,
  MAX_RAG_TOP_K,
  MIN_RAG_TOKEN_BUDGET,
  type RagActorContext,
  type RagQueryPlanner,
} from './queryPlanner.js';
import type { RagReranker } from './reranker.js';
import type { RagTelemetryStore } from './telemetry.js';

export interface RagSearchRequest {
  query: string;
  kbIds?: string[];
  topK?: number;
  minScore?: number;
  tokenBudget?: number;
  mode?: RagMode;
  requireSemantic?: boolean;
  rrfK?: number;
  semanticWeight?: number;
  lexicalWeight?: number;
  signal?: AbortSignal;
}

export interface RagQueryRequest extends RagSearchRequest {
  answerMode?: RagAnswerMode;
  routingMode?: RoutingMode;
  provider?: string | null;
  model?: string | null;
  idempotencyKey?: string | null;
}

/**
 * Layer L2 RAG 2.0 Orchestrator implementing the 14-step grounded retrieval pipeline
 * and satisfying the L0 `RagSearchPort` interface for future Layer L3 agent integration.
 */
export class RagService implements RagSearchPort {
  private readonly planner: RagQueryPlanner;
  private readonly retriever: HybridRetriever;
  private readonly reranker: RagReranker;
  private readonly generator: GroundedGenerator;
  private readonly telemetry: RagTelemetryStore;
  private readonly knowledgeStore: KnowledgeStore;
  private readonly audit: KnowledgeAuditService;
  private readonly idempotency: KnowledgeIdempotencyStore;
  private readonly getBackendLabel: () => 'postgres_pgvector' | 'dev_memory_simulation';

  constructor(deps: {
    planner: RagQueryPlanner;
    retriever: HybridRetriever;
    reranker: RagReranker;
    generator: GroundedGenerator;
    telemetry: RagTelemetryStore;
    knowledgeStore: KnowledgeStore;
    audit: KnowledgeAuditService;
    idempotency: KnowledgeIdempotencyStore;
    getBackendLabel?: () => 'postgres_pgvector' | 'dev_memory_simulation';
  }) {
    this.planner = deps.planner;
    this.retriever = deps.retriever;
    this.reranker = deps.reranker;
    this.generator = deps.generator;
    this.telemetry = deps.telemetry;
    this.knowledgeStore = deps.knowledgeStore;
    this.audit = deps.audit;
    this.idempotency = deps.idempotency;
    this.getBackendLabel = deps.getBackendLabel ?? (() => 'dev_memory_simulation');
  }

  private async runRetrievalPipeline(
    actor: RagActorContext,
    req: RagSearchRequest,
    answerModeForLog: RagAnswerMode | null
  ) {
    const startedTotal = Date.now();
    const cfg = await this.telemetry.getConfig(actor.tenantId);

    const topK = Math.min(Math.max(req.topK ?? cfg.defaultTopK, 1), MAX_RAG_TOP_K);
    const minScore =
      req.minScore !== undefined
        ? Math.min(Math.max(req.minScore, 0), 1)
        : cfg.minScore;
    const tokenBudget = Math.min(
      Math.max(req.tokenBudget ?? cfg.maxContextTokens, MIN_RAG_TOKEN_BUDGET),
      MAX_RAG_TOKEN_BUDGET
    );
    const mode: RagMode = req.mode ?? 'hybrid';
    const requireSemantic = req.requireSemantic ?? cfg.requireSemantic;
    const rrfK = Math.min(Math.max(req.rrfK ?? cfg.rrfK, 1), 200);
    const semanticWeight = req.semanticWeight ?? cfg.semanticWeight;
    const lexicalWeight = req.lexicalWeight ?? cfg.lexicalWeight;

    if (semanticWeight < 0 || lexicalWeight < 0 || semanticWeight + lexicalWeight <= 0) {
      throw new ValidationError('Invalid RRF weights: values must be >= 0 and sum > 0.');
    }

    const planned = await this.planner.plan(actor, req.query, req.kbIds);

    let retrieved;
    try {
      retrieved = await this.retriever.retrieve({
        actor,
        normalizedQuery: planned.normalizedQuery,
        queryTokens: planned.tokens,
        allowedKbIds: planned.allowedKbIds,
        mode,
        requireSemantic,
        candidateLimit: Math.min(Math.max(topK * 3, 18), 60),
        rrfK,
        semanticWeight,
        lexicalWeight,
        signal: req.signal,
      });
    } catch (err) {
      const failureCategory =
        err instanceof AppError ? err.code : 'RETRIEVAL_ERROR';
      await this.telemetry
        .recordLog({
          tenantId: actor.tenantId,
          userId: actor.userId,
          userRole: actor.role,
          requestId: actor.requestId,
          querySha256: planned.querySha256,
          kbIds: planned.allowedKbIds,
          mode,
          answerMode: answerModeForLog,
          backend: this.getBackendLabel(),
          semanticCount: 0,
          lexicalCount: 0,
          rrfCount: 0,
          returnedCount: 0,
          semanticLatencyMs: null,
          lexicalLatencyMs: null,
          rerankLatencyMs: null,
          totalLatencyMs: Date.now() - startedTotal,
          contextTokenEstimate: 0,
          providerSlug: null,
          modelId: null,
          citationCount: 0,
          topScore: null,
          insufficientEvidence: true,
          degradedMode: null,
          injectionWarningCount: 0,
          citedChunkIds: [],
          failureCategory,
        })
        .catch(() => {});
      throw err;
    }

    if (req.signal?.aborted) {
      throw new AppError(499, 'REQUEST_CANCELLED', 'RAG retrieval was cancelled.');
    }

    const { ranked, rerankMs } = await this.reranker.rerank({
      query: planned.normalizedQuery,
      queryTokens: planned.tokens,
      candidates: retrieved.candidates,
      signal: req.signal,
    });

    const assembled = assembleRagContext({
      ranked,
      topK,
      minScore,
      tokenBudget,
    });

    return {
      cfg,
      mode,
      planned,
      retrieved,
      rerankMs,
      assembled,
      tokenBudget,
      startedTotal,
    };
  }

  public async search(actor: RagActorContext, req: RagSearchRequest): Promise<RagSearchResponse> {
    const p = await this.runRetrievalPipeline(actor, req, null);
    const totalMs = Date.now() - p.startedTotal;

    const log = await this.telemetry.recordLog({
      tenantId: actor.tenantId,
      userId: actor.userId,
      userRole: actor.role,
      requestId: actor.requestId,
      querySha256: p.planned.querySha256,
      kbIds: p.planned.allowedKbIds,
      mode: p.mode,
      answerMode: null,
      backend: p.retrieved.backend,
      semanticCount: p.retrieved.semanticCount,
      lexicalCount: p.retrieved.lexicalCount,
      rrfCount: p.retrieved.fusedCount,
      returnedCount: p.assembled.chunks.length,
      semanticLatencyMs: p.retrieved.semanticMs,
      lexicalLatencyMs: p.retrieved.lexicalMs,
      rerankLatencyMs: p.rerankMs,
      totalLatencyMs: totalMs,
      contextTokenEstimate: p.assembled.tokenEstimate,
      providerSlug: null,
      modelId: null,
      citationCount: p.assembled.citations.length,
      topScore: p.assembled.topScore,
      insufficientEvidence: p.assembled.insufficientEvidence,
      degradedMode: p.retrieved.degradedMode,
      injectionWarningCount: p.assembled.injectionWarningCount,
      citedChunkIds: p.assembled.citations.map((c) => c.chunkId),
      failureCategory: null,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'rag.search',
      resourceType: 'rag_retrieval_log',
      resourceId: log.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        mode: p.mode,
        backend: p.retrieved.backend,
        allowedKbCount: p.planned.allowedKbIds.length,
        returnedCount: p.assembled.chunks.length,
        insufficientEvidence: p.assembled.insufficientEvidence,
        degradedMode: p.retrieved.degradedMode,
        injectionWarningCount: p.assembled.injectionWarningCount,
      },
    });

    return {
      chunks: p.assembled.chunks,
      citations: p.assembled.citations,
      insufficientEvidence: p.assembled.insufficientEvidence,
      degradedMode: p.retrieved.degradedMode,
      diagnostics: {
        backend: p.retrieved.backend,
        mode: p.mode,
        requestedKbCount: p.planned.requestedKbIds.length,
        allowedKbCount: p.planned.allowedKbIds.length,
        semanticCount: p.retrieved.semanticCount,
        lexicalCount: p.retrieved.lexicalCount,
        fusedCount: p.retrieved.fusedCount,
        deduplicatedCount: p.retrieved.deduplicatedCount,
        returnedCount: p.assembled.chunks.length,
        droppedBelowMinScore: p.assembled.droppedBelowMinScore,
        droppedForBudget: p.assembled.droppedForBudget,
        contextTokenEstimate: p.assembled.tokenEstimate,
        tokenBudget: p.tokenBudget,
        topScore: p.assembled.topScore,
        injectionWarningCount: p.assembled.injectionWarningCount,
        embeddingProvider: p.retrieved.embeddingProvider,
        embeddingModel: p.retrieved.embeddingModel,
        embeddingDimensions: p.retrieved.embeddingDimensions,
        degradedMode: p.retrieved.degradedMode,
        timingMs: {
          aclMs: p.planned.aclMs,
          embedMs: p.retrieved.embedMs,
          semanticMs: p.retrieved.semanticMs,
          lexicalMs: p.retrieved.lexicalMs,
          fusionMs: p.retrieved.fusionMs,
          rerankMs: p.rerankMs,
          contextMs: p.assembled.contextMs,
          generationMs: 0,
          totalMs,
        },
      },
      retrievalLogId: log.id,
      requestId: actor.requestId,
    };
  }

  public async buildContext(
    actor: RagActorContext,
    req: RagSearchRequest
  ): Promise<RagContextResponse> {
    const p = await this.runRetrievalPipeline(actor, req, null);
    const totalMs = Date.now() - p.startedTotal;

    const log = await this.telemetry.recordLog({
      tenantId: actor.tenantId,
      userId: actor.userId,
      userRole: actor.role,
      requestId: actor.requestId,
      querySha256: p.planned.querySha256,
      kbIds: p.planned.allowedKbIds,
      mode: p.mode,
      answerMode: null,
      backend: p.retrieved.backend,
      semanticCount: p.retrieved.semanticCount,
      lexicalCount: p.retrieved.lexicalCount,
      rrfCount: p.retrieved.fusedCount,
      returnedCount: p.assembled.chunks.length,
      semanticLatencyMs: p.retrieved.semanticMs,
      lexicalLatencyMs: p.retrieved.lexicalMs,
      rerankLatencyMs: p.rerankMs,
      totalLatencyMs: totalMs,
      contextTokenEstimate: p.assembled.tokenEstimate,
      providerSlug: null,
      modelId: null,
      citationCount: p.assembled.citations.length,
      topScore: p.assembled.topScore,
      insufficientEvidence: p.assembled.insufficientEvidence,
      degradedMode: p.retrieved.degradedMode,
      injectionWarningCount: p.assembled.injectionWarningCount,
      citedChunkIds: p.assembled.citations.map((c) => c.chunkId),
      failureCategory: null,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'rag.context_assembled',
      resourceType: 'rag_retrieval_log',
      resourceId: log.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        returnedCount: p.assembled.chunks.length,
        tokenEstimate: p.assembled.tokenEstimate,
        insufficientEvidence: p.assembled.insufficientEvidence,
      },
    });

    return {
      fencedContextText: p.assembled.fencedContextText,
      citations: p.assembled.citations,
      tokenEstimate: p.assembled.tokenEstimate,
      tokenBudget: p.tokenBudget,
      insufficientEvidence: p.assembled.insufficientEvidence,
      degradedMode: p.retrieved.degradedMode,
      diagnostics: {
        backend: p.retrieved.backend,
        mode: p.mode,
        requestedKbCount: p.planned.requestedKbIds.length,
        allowedKbCount: p.planned.allowedKbIds.length,
        semanticCount: p.retrieved.semanticCount,
        lexicalCount: p.retrieved.lexicalCount,
        fusedCount: p.retrieved.fusedCount,
        deduplicatedCount: p.retrieved.deduplicatedCount,
        returnedCount: p.assembled.chunks.length,
        droppedBelowMinScore: p.assembled.droppedBelowMinScore,
        droppedForBudget: p.assembled.droppedForBudget,
        contextTokenEstimate: p.assembled.tokenEstimate,
        tokenBudget: p.tokenBudget,
        topScore: p.assembled.topScore,
        injectionWarningCount: p.assembled.injectionWarningCount,
        embeddingProvider: p.retrieved.embeddingProvider,
        embeddingModel: p.retrieved.embeddingModel,
        embeddingDimensions: p.retrieved.embeddingDimensions,
        degradedMode: p.retrieved.degradedMode,
        timingMs: {
          aclMs: p.planned.aclMs,
          embedMs: p.retrieved.embedMs,
          semanticMs: p.retrieved.semanticMs,
          lexicalMs: p.retrieved.lexicalMs,
          fusionMs: p.retrieved.fusionMs,
          rerankMs: p.rerankMs,
          contextMs: p.assembled.contextMs,
          generationMs: 0,
          totalMs,
        },
      },
      retrievalLogId: log.id,
      requestId: actor.requestId,
    };
  }

  /**
   * Satisfies L0 `RagSearchPort` for optional future Layer L3 agent integration.
   */
  public async searchContext(input: {
    tenantId: string;
    userId: string;
    userRole: string;
    query: string;
    kbIds?: string[];
    topK?: number;
    tokenBudget?: number;
    requestId?: string | null;
  }): Promise<RagSearchPortResult> {
    const res = await this.buildContext(
      {
        tenantId: input.tenantId,
        userId: input.userId,
        role: input.userRole as PlatformRole,
        isAgentActor: true,
        requestId: input.requestId ?? null,
      },
      {
        query: input.query,
        kbIds: input.kbIds,
        topK: input.topK,
        tokenBudget: input.tokenBudget,
      }
    );

    return {
      fencedContextText: res.fencedContextText,
      citations: res.citations,
      insufficientEvidence: res.insufficientEvidence,
      degradedMode: res.degradedMode,
      retrievalLogId: res.retrievalLogId,
    };
  }

  public async query(
    actor: RagActorContext,
    req: RagQueryRequest
  ): Promise<{ replayed: boolean; body: RagQueryResponse }> {
    const payloadDigestSource = {
      query: req.query,
      kbIds: [...(req.kbIds ?? [])].sort(),
      topK: req.topK ?? null,
      minScore: req.minScore ?? null,
      tokenBudget: req.tokenBudget ?? null,
      mode: req.mode ?? 'hybrid',
      requireSemantic: req.requireSemantic ?? null,
      answerMode: req.answerMode ?? null,
      routingMode: req.routingMode ?? 'auto',
      provider: req.provider ?? null,
      model: req.model ?? null,
    };

    const result = await this.idempotency.execute<RagQueryResponse>({
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      operation: 'rag.query',
      rawKey: req.idempotencyKey,
      payload: payloadDigestSource,
      successStatusCode: 200,
      run: async () => {
        const cfg = await this.telemetry.getConfig(actor.tenantId);
        const answerMode: RagAnswerMode = req.answerMode ?? cfg.defaultAnswerMode;
        const p = await this.runRetrievalPipeline(actor, req, answerMode);

        const generated = await this.generator.generate({
          actor,
          query: p.planned.normalizedQuery,
          fencedContextText: p.assembled.fencedContextText,
          citations: p.assembled.citations,
          answerMode,
          routingMode: req.routingMode ?? 'auto',
          requestedProvider: req.provider ?? null,
          requestedModel: req.model ?? null,
          insufficientEvidence: p.assembled.insufficientEvidence,
          signal: req.signal,
        });

        const totalMs = Date.now() - p.startedTotal;
        const citedSet = new Set(generated.citedHandles);
        const citedChunkIds = p.assembled.citations
          .filter((c) => citedSet.has(c.handle))
          .map((c) => c.chunkId);

        const log = await this.telemetry.recordLog({
          tenantId: actor.tenantId,
          userId: actor.userId,
          userRole: actor.role,
          requestId: actor.requestId,
          querySha256: p.planned.querySha256,
          kbIds: p.planned.allowedKbIds,
          mode: p.mode,
          answerMode,
          backend: p.retrieved.backend,
          semanticCount: p.retrieved.semanticCount,
          lexicalCount: p.retrieved.lexicalCount,
          rrfCount: p.retrieved.fusedCount,
          returnedCount: p.assembled.chunks.length,
          semanticLatencyMs: p.retrieved.semanticMs,
          lexicalLatencyMs: p.retrieved.lexicalMs,
          rerankLatencyMs: p.rerankMs,
          totalLatencyMs: totalMs,
          contextTokenEstimate: p.assembled.tokenEstimate,
          providerSlug: generated.provider?.providerSlug ?? null,
          modelId: generated.provider?.modelId ?? null,
          citationCount: generated.citedHandles.length,
          topScore: p.assembled.topScore,
          insufficientEvidence: p.assembled.insufficientEvidence || !generated.grounded,
          degradedMode: p.retrieved.degradedMode,
          injectionWarningCount: p.assembled.injectionWarningCount,
          citedChunkIds,
          failureCategory:
            generated.rejectedCitationHandles.length > 0 && generated.citedHandles.length === 0
              ? 'INVALID_CITATIONS_REJECTED'
              : null,
        });

        await this.audit.recordMandatoryAudit({
          actorUserId: actor.userId,
          actorRole: actor.role,
          tenantId: actor.tenantId,
          eventType: 'rag.query',
          resourceType: 'rag_retrieval_log',
          resourceId: log.id,
          outcome: 'allowed',
          requestId: actor.requestId,
          details: {
            mode: p.mode,
            answerMode,
            backend: p.retrieved.backend,
            grounded: generated.grounded,
            insufficientEvidence: p.assembled.insufficientEvidence,
            citedCount: generated.citedHandles.length,
            rejectedCitationCount: generated.rejectedCitationHandles.length,
            injectionWarningCount: p.assembled.injectionWarningCount,
            providerSlug: generated.provider?.providerSlug ?? null,
            modelId: generated.provider?.modelId ?? null,
          },
        });

        return {
          answer: generated.answer,
          answerMode,
          grounded: generated.grounded,
          insufficientEvidence: p.assembled.insufficientEvidence,
          containsLabeledInference: generated.containsLabeledInference,
          citations: p.assembled.citations,
          citedHandles: generated.citedHandles,
          rejectedCitationHandles: generated.rejectedCitationHandles,
          degradedMode: p.retrieved.degradedMode,
          provider: generated.provider
            ? {
                providerSlug: generated.provider.providerSlug,
                modelId: generated.provider.modelId,
                routingDecisionId: generated.provider.routingDecisionId,
                switchedViaFallback: generated.provider.switchedViaFallback,
                inputTokens: generated.provider.inputTokens,
                outputTokens: generated.provider.outputTokens,
                estimatedCostUsd: generated.provider.estimatedCostUsd,
              }
            : null,
          diagnostics: {
            backend: p.retrieved.backend,
            mode: p.mode,
            requestedKbCount: p.planned.requestedKbIds.length,
            allowedKbCount: p.planned.allowedKbIds.length,
            semanticCount: p.retrieved.semanticCount,
            lexicalCount: p.retrieved.lexicalCount,
            fusedCount: p.retrieved.fusedCount,
            deduplicatedCount: p.retrieved.deduplicatedCount,
            returnedCount: p.assembled.chunks.length,
            droppedBelowMinScore: p.assembled.droppedBelowMinScore,
            droppedForBudget: p.assembled.droppedForBudget,
            contextTokenEstimate: p.assembled.tokenEstimate,
            tokenBudget: p.tokenBudget,
            topScore: p.assembled.topScore,
            injectionWarningCount: p.assembled.injectionWarningCount,
            embeddingProvider: p.retrieved.embeddingProvider,
            embeddingModel: p.retrieved.embeddingModel,
            embeddingDimensions: p.retrieved.embeddingDimensions,
            degradedMode: p.retrieved.degradedMode,
            timingMs: {
              aclMs: p.planned.aclMs,
              embedMs: p.retrieved.embedMs,
              semanticMs: p.retrieved.semanticMs,
              lexicalMs: p.retrieved.lexicalMs,
              fusionMs: p.retrieved.fusionMs,
              rerankMs: p.rerankMs,
              contextMs: p.assembled.contextMs,
              generationMs: generated.generationMs,
              totalMs,
            },
          },
          retrievalLogId: log.id,
          requestId: actor.requestId,
        };
      },
    });

    return { replayed: result.replayed, body: result.body };
  }

  public async resolveCitation(
    actor: RagActorContext,
    chunkId: string
  ): Promise<RagCitationResolution> {
    const { allowed } = await this.planner.resolveAllowedKbIds(actor);
    const resolved = await this.knowledgeStore.resolveAuthorizedChunk(
      actor.tenantId,
      allowed,
      chunkId
    );
    if (!resolved) {
      throw new NotFoundError('Citation source chunk not found or not accessible.');
    }

    const doc = await this.knowledgeStore.findDocumentById(actor.tenantId, resolved.documentId);
    if (!doc || doc.archivedAt || !isDocumentVisibleToActor(actor, doc)) {
      throw new NotFoundError('Citation source chunk not found or not accessible.');
    }

    return resolved;
  }

  public async getConfig(actor: RagActorContext): Promise<RagConfigRecord> {
    return this.telemetry.getConfig(actor.tenantId);
  }

  public async updateConfig(
    actor: RagActorContext,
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
    const updated = await this.telemetry.upsertConfig(actor.tenantId, actor.userId, patch);
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'rag.config.updated',
      resourceType: 'rag_tenant_config',
      resourceId: actor.tenantId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { changedFields: Object.keys(patch) },
    });
    return updated;
  }

  public async submitFeedback(
    actor: RagActorContext,
    input: { retrievalLogId: string; rating: -1 | 1 }
  ): Promise<{ recorded: true; retrievalLogId: string; rating: -1 | 1 }> {
    const updated = await this.telemetry.submitFeedback({
      tenantId: actor.tenantId,
      userId: actor.userId,
      userRole: actor.role,
      retrievalLogId: input.retrievalLogId,
      rating: input.rating,
    });
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'rag.feedback.recorded',
      resourceType: 'rag_retrieval_log',
      resourceId: updated.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { rating: input.rating },
    });
    return {
      recorded: true,
      retrievalLogId: updated.id,
      rating: input.rating,
    };
  }

  public async listLogs(
    actor: RagActorContext,
    input: {
      insufficientOnly?: boolean;
      degradedOnly?: boolean;
      from?: Date;
      to?: Date;
      limit?: number;
      cursor?: string | null;
    }
  ): Promise<RagCursorPage<RagRetrievalLogRecord>> {
    return this.telemetry.listLogs({
      tenantId: actor.tenantId,
      ...input,
    });
  }
}
