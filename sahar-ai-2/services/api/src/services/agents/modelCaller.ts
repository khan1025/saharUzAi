import type { RoutingMode } from '@sahar-ai/contracts';
import { ServiceUnavailableError } from '../../lib/errors.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import { createEmptyUsage, ProviderNormalizedError } from '../providers/types.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import type { AgentModelCaller, AgentModelCallResult } from './planner.js';

/**
 * Adapts the Phase 2 ModelRouterService + ProviderRegistryService + UsageTrackerService
 * into the Phase 5 AgentModelCaller contract.
 * Reuses existing routing modes, capability checks, fallback policies, token accounting,
 * and fail-closed usage persistence without introducing any parallel provider layer.
 */
export function createRoutedAgentModelCaller(deps: {
  modelRouter: ModelRouterService;
  registry: ProviderRegistryService;
  usageTracker: UsageTrackerService;
  strictMode: boolean;
}): AgentModelCaller {
  return {
    async complete(input): Promise<AgentModelCallResult> {
      const started = Date.now();
      const userId = input.userId ?? 'agent-runtime';
      const sessionId = input.sessionId ?? null;
      const mode: RoutingMode =
        input.routingMode ??
        (input.preferredProviderSlug && input.preferredModelId ? 'manual' : 'auto');

      try {
        const { result, decision } = await deps.modelRouter.generateWithFallback({
          userId,
          sessionId,
          mode,
          requestedProvider: input.preferredProviderSlug ?? null,
          requestedModel: input.preferredModelId ?? null,
          messages: input.messages,
          requireStructuredOutput: input.requireStructuredOutput,
          taskType: 'reasoning',
          signal: input.signal,
        });

        const modelEntry =
          deps.registry
            .listModels(result.providerSlug)
            .find((m) => m.modelId === result.modelId) ?? null;

        await deps.usageTracker.record({
          userId,
          tenantId: input.tenantId ?? 'default',
          sessionId,
          providerSlug: result.providerSlug,
          modelId: result.modelId,
          modelEntry,
          routingDecisionId: decision.id,
          routingMode: decision.mode,
          usage: result.usage,
          durationMs: Date.now() - started,
          status: 'ok',
          switchedViaFallback: decision.switchedFromPrimary,
        });

        return {
          text: result.text,
          providerSlug: result.providerSlug,
          modelId: result.modelId,
          modelEntry,
          usage: result.usage,
        };
      } catch (err) {
        // Propagate fail-closed persistence errors directly without masking
        if (err instanceof ServiceUnavailableError) {
          throw err;
        }

        const providerSlug =
          err instanceof ProviderNormalizedError
            ? err.normalized.providerSlug
            : (input.preferredProviderSlug ?? 'router');
        const errorCode =
          err instanceof ProviderNormalizedError
            ? err.normalized.code
            : 'UPSTREAM_ERROR';

        // Best-effort error usage recording; do not swallow strict persistence failures if
        // this was an upstream error — log via usageTracker and preserve original error
        try {
          await deps.usageTracker.record({
            userId,
            tenantId: input.tenantId ?? 'default',
            sessionId,
            providerSlug,
            modelId: input.preferredModelId ?? '(unselected)',
            routingMode: mode,
            usage: createEmptyUsage(),
            durationMs: Date.now() - started,
            status: 'error',
            errorCode,
            switchedViaFallback: false,
          });
        } catch (usageErr) {
          if (deps.strictMode) {
            throw usageErr;
          }
        }

        if (err instanceof ProviderNormalizedError) {
          if (err.normalized.code === 'MISSING_API_KEY' || err.normalized.code === 'CIRCUIT_OPEN') {
            throw new ServiceUnavailableError(err.normalized.message);
          }
          throw err;
        }

        throw new ServiceUnavailableError(
          err instanceof Error
            ? `Agent AI provider routing failed: ${err.message}`
            : 'Agent AI provider routing failed'
        );
      }
    },
  };
}
