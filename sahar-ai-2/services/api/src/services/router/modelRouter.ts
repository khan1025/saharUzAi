import crypto from 'node:crypto';
import type {
  ModelRegistryEntry,
  NormalizedProviderError,
  Phase2ChatMessage,
  Phase2ToolDefinition,
  RoutingCandidateScore,
  RoutingDecision,
  RoutingMode,
} from '@sahar-ai/contracts';
import { desc } from 'drizzle-orm';
import type { DatabaseManager } from '../../db/index.js';
import { routingLogs } from '../../db/schema.js';
import { recordAuditEvent } from '../../lib/audit.js';
import { logger } from '../../lib/logger.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import {
  ProviderNormalizedError,
  type GenerateResult,
  type StreamChunk,
} from '../providers/types.js';

export interface RouteRequest {
  userId: string;
  sessionId?: string | null;
  mode: RoutingMode;
  requestedProvider?: string | null;
  requestedModel?: string | null;
  messages: Phase2ChatMessage[];
  tools?: Phase2ToolDefinition[];
  requireStructuredOutput?: boolean;
  requireStreaming?: boolean;
  taskType?: 'chat' | 'coding' | 'reasoning' | 'fast' | 'vision';
  maxBudgetPer1mUsd?: number | null;
  signal?: AbortSignal;
}

export interface RetryPolicy {
  maxRetries: number;
  baseDelayMs: number;
}

const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 1,
  baseDelayMs: 250,
};

function isUuid(v?: string | null): boolean {
  return Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
}

function estimateContextTokens(messages: Phase2ChatMessage[]): number {
  const chars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
  return Math.ceil(chars / 4) + 512;
}

function speedScore(tier: ModelRegistryEntry['speedTier']): number {
  if (tier === 'fast') return 35;
  if (tier === 'balanced') return 20;
  if (tier === 'slow') return 5;
  return 10;
}

function qualityScore(tier: ModelRegistryEntry['qualityTier']): number {
  if (tier === 'high') return 35;
  if (tier === 'standard') return 20;
  if (tier === 'economy') return 10;
  return 10;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('Aborted during retry backoff'));
        },
        { once: true }
      );
    }
  });
}

/**
 * Explainable Model Router + Fallback Engine + Retry Policy.
 * Supports 7 modes: manual, auto, cost, speed, quality, capability, fallback.
 * Never silently switches providers — every decision and fallback is recorded.
 */
export class ModelRouterService {
  private readonly registry: ProviderRegistryService;
  private readonly dbManager: DatabaseManager | null;
  private readonly retryPolicy: RetryPolicy;
  private readonly decisionLogs: RoutingDecision[] = [];

  constructor(deps: {
    registry: ProviderRegistryService;
    dbManager: DatabaseManager | null;
    retryPolicy?: Partial<RetryPolicy>;
  }) {
    this.registry = deps.registry;
    this.dbManager = deps.dbManager;
    this.retryPolicy = { ...DEFAULT_RETRY_POLICY, ...deps.retryPolicy };
  }

  public getRecentDecisions(limit = 50): RoutingDecision[] {
    return this.decisionLogs.slice(0, limit);
  }

  public async getRecentDecisionsFromDb(limit = 50): Promise<RoutingDecision[]> {
    if (!this.dbManager || !this.dbManager.isConfigured()) {
      return this.getRecentDecisions(limit);
    }
    try {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(routingLogs)
        .orderBy(desc(routingLogs.createdAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        mode: r.routingMode as RoutingMode,
        requestedProvider: r.requestedProvider ?? null,
        requestedModel: r.requestedModel ?? null,
        selectedProvider: r.selectedProvider,
        selectedModel: r.selectedModel,
        switchedFromPrimary: r.switchedFromPrimary,
        switchReason: r.switchReason ?? null,
        explanation: r.explanation,
        requiredCapabilities: [],
        candidatesConsidered: Array.isArray(r.candidatesJson)
          ? (r.candidatesJson as RoutingCandidateScore[])
          : [],
        timestamp: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.error('routing_logs_read_db_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return this.getRecentDecisions(limit);
    }
  }

  private async logDecision(decision: RoutingDecision, userId: string, sessionId?: string | null): Promise<void> {
    this.decisionLogs.unshift(decision);
    if (this.decisionLogs.length > 300) {
      this.decisionLogs.length = 300;
    }

    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        await this.dbManager.getDb().insert(routingLogs).values({
          id: decision.id,
          userId: isUuid(userId) ? userId : null,
          sessionId: sessionId ?? null,
          routingMode: decision.mode,
          requestedProvider: decision.requestedProvider,
          requestedModel: decision.requestedModel,
          selectedProvider: decision.selectedProvider,
          selectedModel: decision.selectedModel,
          switchedFromPrimary: decision.switchedFromPrimary,
          switchReason: decision.switchReason,
          explanation: decision.explanation,
          candidatesJson: decision.candidatesConsidered,
        });
      } catch (err) {
        logger.error('routing_log_insert_db_failed', {
          decisionId: decision.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  public async planRouting(request: RouteRequest): Promise<{
    decision: RoutingDecision;
    orderedTargets: Array<{ providerSlug: string; modelId: string }>;
  }> {
    const requiredCapabilities: string[] = [];
    const needsVision =
      request.taskType === 'vision' || request.messages.some((m) => Boolean(m.imageBase64));
    const needsTools = Boolean(request.tools && request.tools.length > 0);
    const needsStructured = Boolean(request.requireStructuredOutput);
    const needsStreaming = Boolean(request.requireStreaming);
    const estimatedTokens = estimateContextTokens(request.messages);

    if (needsVision) requiredCapabilities.push('vision');
    if (needsTools) requiredCapabilities.push('tools');
    if (needsStructured) requiredCapabilities.push('structured_outputs');
    if (needsStreaming) requiredCapabilities.push('streaming');

    const providers = this.registry.listInternalProviders();
    const candidates: RoutingCandidateScore[] = [];

    for (const provider of providers) {
      const keyInfo = await this.registry.getKeyPresence(provider.slug);
      const cb = this.registry.getCircuitBreaker(provider.slug);
      const providerModels = this.registry.listModels(provider.slug).filter((m) => m.isEnabled);

      const candidateModels: Array<{ modelId: string; entry: ModelRegistryEntry | null }> =
        providerModels.length > 0
          ? providerModels.map((m) => ({ modelId: m.modelId, entry: m }))
          : provider.selectedModelId
            ? [{ modelId: provider.selectedModelId, entry: null }]
            : [];

      if (candidateModels.length === 0) {
        candidates.push({
          providerSlug: provider.slug,
          modelId: '(none)',
          score: -100,
          eligible: false,
          disqualifiedReason: 'No model configured for provider',
          reasons: [],
        });
        continue;
      }

      for (const { modelId, entry } of candidateModels) {
        const reasons: string[] = [];
        let disqualifiedReason: string | undefined;

        if (!provider.isEnabled) {
          disqualifiedReason = 'Provider is disabled';
        } else if (keyInfo.source === 'missing') {
          disqualifiedReason = 'API key missing';
        } else if (!cb.canAttempt()) {
          disqualifiedReason = 'Circuit breaker is open';
        } else {
          const caps = this.registry.getCapabilitiesForAdapter(provider.adapterType);
          if (needsVision && !(entry?.supportsVision ?? caps.vision)) {
            disqualifiedReason = 'Model/provider does not support vision';
          } else if (needsTools && !(entry?.supportsTools ?? caps.tools)) {
            disqualifiedReason = 'Model/provider does not support tool calling';
          } else if (needsStructured && !(entry?.supportsStructuredOutputs ?? caps.structuredOutputs)) {
            disqualifiedReason = 'Model/provider does not support structured outputs';
          } else if (needsStreaming && !caps.streaming) {
            disqualifiedReason = 'Provider does not support streaming';
          } else if (entry?.contextWindow && estimatedTokens > entry.contextWindow) {
            disqualifiedReason = `Context length (${estimatedTokens}) exceeds window (${entry.contextWindow})`;
          } else if (
            request.maxBudgetPer1mUsd &&
            entry?.pricing.verified &&
            entry.pricing.inputCostPer1m !== null &&
            entry.pricing.inputCostPer1m > request.maxBudgetPer1mUsd
          ) {
            disqualifiedReason = `Input cost ($${entry.pricing.inputCostPer1m}/1M) exceeds budget ($${request.maxBudgetPer1mUsd}/1M)`;
          }
        }

        if (disqualifiedReason) {
          candidates.push({
            providerSlug: provider.slug,
            modelId,
            score: -1,
            eligible: false,
            disqualifiedReason,
            reasons,
          });
          continue;
        }

        let score = 50;
        const isRequestedProvider =
          Boolean(request.requestedProvider) && request.requestedProvider === provider.slug;
        const isRequestedModel =
          Boolean(request.requestedModel) && request.requestedModel === modelId;

        if (isRequestedProvider) {
          score += request.mode === 'manual' ? 1000 : 12;
          reasons.push('preferred provider');
        }
        if (isRequestedModel && isRequestedProvider) {
          score += request.mode === 'manual' ? 1000 : 18;
          reasons.push('preferred model');
        }

        // Priority tie-breaker (lower priority value = higher preference)
        const priorityBonus = Math.max(0, 25 - (entry?.routingPriority ?? 100) / 5);
        score += priorityBonus;

        // Mode-specific scoring
        if (request.mode === 'cost') {
          if (entry?.pricing.verified && entry.pricing.inputCostPer1m !== null && entry.pricing.outputCostPer1m !== null) {
            const avgCost = (entry.pricing.inputCostPer1m + entry.pricing.outputCostPer1m) / 2;
            score += Math.max(0, 60 - avgCost * 4);
            reasons.push(`verified cost $${avgCost.toFixed(3)}/1M avg`);
          } else {
            reasons.push('pricing unverified (deprioritized for cost mode)');
          }
        } else if (request.mode === 'speed') {
          const s = speedScore(entry?.speedTier ?? 'unknown');
          score += s;
          if (provider.lastLatencyMs !== null) {
            score += Math.max(0, 25 - provider.lastLatencyMs / 200);
            reasons.push(`observed latency ${provider.lastLatencyMs}ms`);
          } else {
            reasons.push(`speed tier: ${entry?.speedTier ?? 'unknown'}`);
          }
        } else if (request.mode === 'quality') {
          const q = qualityScore(entry?.qualityTier ?? 'unknown');
          score += q;
          if (entry?.supportsReasoning) {
            score += 10;
            reasons.push('reasoning-capable');
          }
          reasons.push(`quality tier: ${entry?.qualityTier ?? 'unknown'}`);
        } else if (request.mode === 'capability') {
          if (needsVision && entry?.supportsVision) score += 20;
          if (needsTools && entry?.supportsTools) score += 20;
          if (needsStructured && entry?.supportsStructuredOutputs) score += 20;
          if (request.taskType === 'coding' && entry?.qualityTier === 'high') score += 15;
          if (requiredCapabilities.length > 0) {
            reasons.push(`matches capabilities: ${requiredCapabilities.join(', ')}`);
          }
        } else if (request.mode === 'fallback') {
          if (isRequestedProvider && isRequestedModel) score += 200;
          const primaryRec = request.requestedProvider
            ? this.registry.getInternalProvider(request.requestedProvider)
            : null;
          const fbIdx = primaryRec ? primaryRec.fallbackChain.indexOf(provider.slug) : -1;
          if (fbIdx >= 0) {
            score += Math.max(10, 80 - fbIdx * 15);
            reasons.push(`fallback position #${fbIdx + 1}`);
          }
        } else if (request.mode === 'auto') {
          score += speedScore(entry?.speedTier ?? 'unknown') * 0.4;
          score += qualityScore(entry?.qualityTier ?? 'unknown') * 0.6;
          if (provider.lastStatus === 'connected') {
            score += 10;
            reasons.push('verified connected');
          }
          if (request.taskType === 'fast') score += speedScore(entry?.speedTier ?? 'unknown') * 0.5;
          if (request.taskType === 'reasoning' && entry?.supportsReasoning) score += 15;
        }

        if (provider.lastStatus === 'connected') {
          reasons.push('healthy');
        }

        candidates.push({
          providerSlug: provider.slug,
          modelId,
          score: Number(score.toFixed(2)),
          eligible: true,
          reasons,
        });
      }
    }

    const eligible = candidates
      .filter((c) => c.eligible)
      .sort((a, b) => b.score - a.score);

    // In strict manual mode, if the requested provider+model is NOT eligible, do NOT silently switch.
    if (request.mode === 'manual' && request.requestedProvider) {
      const exact = eligible.find(
        (c) =>
          c.providerSlug === request.requestedProvider &&
          (!request.requestedModel || c.modelId === request.requestedModel)
      );
      if (!exact) {
        const failedReason =
          candidates.find(
            (c) =>
              c.providerSlug === request.requestedProvider &&
              (!request.requestedModel || c.modelId === request.requestedModel)
          )?.disqualifiedReason ?? 'Requested provider or model is unavailable';

        throw new ProviderNormalizedError({
          code: failedReason.includes('key') ? 'MISSING_API_KEY' : failedReason.includes('Circuit') ? 'CIRCUIT_OPEN' : 'UNSUPPORTED_CAPABILITY',
          message: `Manual selection ${request.requestedProvider}/${request.requestedModel ?? '(default)'} unavailable: ${failedReason}`,
          providerSlug: request.requestedProvider,
          retryable: false,
        });
      }

      const decision: RoutingDecision = {
        id: crypto.randomUUID(),
        mode: 'manual',
        requestedProvider: request.requestedProvider,
        requestedModel: request.requestedModel ?? null,
        selectedProvider: exact.providerSlug,
        selectedModel: exact.modelId,
        switchedFromPrimary: false,
        switchReason: null,
        explanation: `Manual mode selected ${exact.providerSlug}/${exact.modelId} explicitly requested by user.`,
        requiredCapabilities,
        candidatesConsidered: candidates.slice(0, 12),
        timestamp: new Date().toISOString(),
      };
      await this.logDecision(decision, request.userId, request.sessionId);
      return {
        decision,
        orderedTargets: [{ providerSlug: exact.providerSlug, modelId: exact.modelId }],
      };
    }

    if (eligible.length === 0) {
      const firstReason = candidates[0]?.disqualifiedReason ?? 'No enabled AI providers with API keys configured.';
      throw new ProviderNormalizedError({
        code: firstReason.toLowerCase().includes('circuit') ? 'CIRCUIT_OPEN' : 'MISSING_API_KEY',
        message: `No eligible AI provider available. Configure an API key in Control Center → AI Providers. (${firstReason})`,
        providerSlug: request.requestedProvider ?? 'router',
        retryable: false,
      });
    }

    // Deduplicate ordered targets by provider (primary chosen model first, then fallback providers)
    const orderedTargets: Array<{ providerSlug: string; modelId: string }> = [];
    const seenProviders = new Set<string>();
    for (const c of eligible) {
      if (seenProviders.has(c.providerSlug)) continue;
      seenProviders.add(c.providerSlug);
      orderedTargets.push({ providerSlug: c.providerSlug, modelId: c.modelId });
    }

    const chosen = orderedTargets[0]!;
    const switchedFromPrimary = Boolean(
      request.requestedProvider && chosen.providerSlug !== request.requestedProvider
    );
    const primaryFailureReason = switchedFromPrimary
      ? candidates.find((c) => c.providerSlug === request.requestedProvider)?.disqualifiedReason ??
        'Primary provider unavailable'
      : null;

    const chosenScore = eligible.find(
      (c) => c.providerSlug === chosen.providerSlug && c.modelId === chosen.modelId
    );
    const explanation = switchedFromPrimary
      ? `Switched from ${request.requestedProvider} (${primaryFailureReason}) to ${chosen.providerSlug}/${chosen.modelId} via ${request.mode} mode.`
      : `Selected ${chosen.providerSlug}/${chosen.modelId} using ${request.mode} mode (${chosenScore?.reasons.join(', ') || 'highest eligible score'}).`;

    const decision: RoutingDecision = {
      id: crypto.randomUUID(),
      mode: request.mode,
      requestedProvider: request.requestedProvider ?? null,
      requestedModel: request.requestedModel ?? null,
      selectedProvider: chosen.providerSlug,
      selectedModel: chosen.modelId,
      switchedFromPrimary,
      switchReason: primaryFailureReason,
      explanation,
      requiredCapabilities,
      candidatesConsidered: candidates.slice(0, 12),
      timestamp: new Date().toISOString(),
    };

    await this.logDecision(decision, request.userId, request.sessionId);
    return { decision, orderedTargets };
  }

  /**
   * Executes a non-streaming generation with retry + fallback chain.
   * CRITICAL: Never auto-retries when non-idempotent tool definitions are present.
   */
  public async generateWithFallback(request: RouteRequest): Promise<{
    result: GenerateResult;
    decision: RoutingDecision;
  }> {
    const plan = await this.planRouting(request);
    const allowRetries = !request.tools?.some((t) => !t.idempotent);
    const maxAttemptsPerTarget = allowRetries ? this.retryPolicy.maxRetries + 1 : 1;

    let lastError: NormalizedProviderError | null = null;
    const primarySlug = plan.orderedTargets[0]!.providerSlug;

    for (const target of plan.orderedTargets) {
      for (let attempt = 1; attempt <= maxAttemptsPerTarget; attempt++) {
        const started = Date.now();
        try {
          const { adapter } = await this.registry.getInitializedAdapter(target.providerSlug);
          const result = await adapter.generate({
            modelId: target.modelId,
            messages: request.messages,
            tools: request.tools,
            signal: request.signal,
          });
          this.registry.recordRuntimeSuccess(target.providerSlug, Date.now() - started);

          const finalDecision: RoutingDecision =
            target.providerSlug !== primarySlug
              ? {
                  ...plan.decision,
                  selectedProvider: target.providerSlug,
                  selectedModel: target.modelId,
                  switchedFromPrimary: true,
                  switchReason: lastError ? `${lastError.code}: ${lastError.message}` : 'Primary failed',
                  explanation: `Fallback switched from ${primarySlug} to ${target.providerSlug}/${target.modelId} after error (${lastError?.code ?? 'UPSTREAM_ERROR'}).`,
                }
              : plan.decision;

          if (target.providerSlug !== primarySlug) {
            await this.logDecision(finalDecision, request.userId, request.sessionId);
            await recordAuditEvent(this.dbManager, {
              actorUserId: isUuid(request.userId) ? request.userId : null,
              eventType: 'router.fallback_switched',
              resourceType: 'ai_provider',
              resourceId: `${primarySlug}->${target.providerSlug}`,
              outcome: 'allowed',
              details: { reason: finalDecision.switchReason, modelId: target.modelId },
            });
          }

          return { result, decision: finalDecision };
        } catch (err) {
          const normalized =
            err instanceof ProviderNormalizedError
              ? err.normalized
              : {
                  code: 'UPSTREAM_ERROR' as const,
                  message: err instanceof Error ? err.message : String(err),
                  providerSlug: target.providerSlug,
                  retryable: false,
                };
          lastError = normalized;
          this.registry.recordRuntimeFailure(target.providerSlug, normalized.code, normalized.message);

          if (!normalized.retryable || attempt >= maxAttemptsPerTarget || request.signal?.aborted) {
            break;
          }
          const delay = normalized.retryAfterMs
            ? Math.min(normalized.retryAfterMs, 2000)
            : this.retryPolicy.baseDelayMs * Math.pow(2, attempt - 1);
          await sleep(delay, request.signal);
        }
      }

      // NEVER retry or silently cross-provider fallback when non-idempotent tools are present
      if (!allowRetries || request.mode === 'manual' || request.signal?.aborted) {
        break;
      }
    }

    throw new ProviderNormalizedError(
      lastError ?? {
        code: 'UPSTREAM_ERROR',
        message: 'All configured providers failed to respond.',
        providerSlug: primarySlug,
        retryable: false,
      }
    );
  }

  /**
   * Streams tokens from the selected provider. Falls back ONLY before the first
   * output chunk is emitted so users never receive stitched/corrupted partial outputs.
   */
  public async *streamWithFallback(
    request: RouteRequest
  ): AsyncGenerator<
    | { type: 'decision'; decision: RoutingDecision }
    | { type: 'chunk'; chunk: StreamChunk; decision: RoutingDecision },
    void,
    unknown
  > {
    const plan = await this.planRouting(request);
    const primarySlug = plan.orderedTargets[0]!.providerSlug;
    let lastError: NormalizedProviderError | null = null;

    for (const target of plan.orderedTargets) {
      let emittedAnyChunk = false;
      const started = Date.now();
      const activeDecision: RoutingDecision =
        target.providerSlug !== primarySlug
          ? {
              ...plan.decision,
              selectedProvider: target.providerSlug,
              selectedModel: target.modelId,
              switchedFromPrimary: true,
              switchReason: lastError ? `${lastError.code}: ${lastError.message}` : 'Primary failed',
              explanation: `Fallback switched from ${primarySlug} to ${target.providerSlug}/${target.modelId} (${lastError?.code ?? 'UPSTREAM_ERROR'}).`,
            }
          : plan.decision;

      try {
        const { adapter } = await this.registry.getInitializedAdapter(target.providerSlug);
        let decisionSent = false;

        for await (const chunk of adapter.stream({
          modelId: target.modelId,
          messages: request.messages,
          tools: request.tools,
          signal: request.signal,
        })) {
          if (!decisionSent) {
            if (target.providerSlug !== primarySlug) {
              await this.logDecision(activeDecision, request.userId, request.sessionId);
              await recordAuditEvent(this.dbManager, {
                actorUserId: isUuid(request.userId) ? request.userId : null,
                eventType: 'router.fallback_switched',
                resourceType: 'ai_provider',
                resourceId: `${primarySlug}->${target.providerSlug}`,
                outcome: 'allowed',
                details: { reason: activeDecision.switchReason, modelId: target.modelId, streaming: true },
              });
            }
            yield { type: 'decision', decision: activeDecision };
            decisionSent = true;
          }
          emittedAnyChunk = true;
          yield { type: 'chunk', chunk, decision: activeDecision };
        }

        if (!decisionSent) {
          yield { type: 'decision', decision: activeDecision };
        }
        this.registry.recordRuntimeSuccess(target.providerSlug, Date.now() - started);
        return;
      } catch (err) {
        const normalized =
          err instanceof ProviderNormalizedError
            ? err.normalized
            : {
                code: 'UPSTREAM_ERROR' as const,
                message: err instanceof Error ? err.message : String(err),
                providerSlug: target.providerSlug,
                retryable: false,
              };
        lastError = normalized;
        this.registry.recordRuntimeFailure(target.providerSlug, normalized.code, normalized.message);

        const hasNonIdempotentTool = Boolean(request.tools?.some((t) => !t.idempotent));
        // Once text has already streamed or non-idempotent tools are present, NEVER switch providers
        if (emittedAnyChunk || hasNonIdempotentTool || request.mode === 'manual' || request.signal?.aborted) {
          throw new ProviderNormalizedError(normalized);
        }
      }
    }

    throw new ProviderNormalizedError(
      lastError ?? {
        code: 'UPSTREAM_ERROR',
        message: 'All configured providers failed.',
        providerSlug: primarySlug,
        retryable: false,
      }
    );
  }
}
