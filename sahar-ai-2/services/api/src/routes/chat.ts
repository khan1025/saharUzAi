import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import type { Phase2ChatMessage, RoutingDecision, RoutingMode } from '@sahar-ai/contracts';
import type { DatabaseManager } from '../db/index.js';
import { conversations } from '../db/schema.js';
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from '../lib/errors.js';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { ProviderRegistryService } from '../services/providers/registry.js';
import { ProviderNormalizedError, createEmptyUsage } from '../services/providers/types.js';
import type { ModelRouterService } from '../services/router/modelRouter.js';
import type { UsageTrackerService } from '../services/usage/usageTracker.js';
import type { IConversationRepository } from '../services/conversations/conversationService.js';
import type { IMemoryRepository } from '../services/memory/memoryService.js';
import { adaptMessagesForProvider, assembleContext } from '../services/context/contextManager.js';
import type { RetrievedMemoryResult } from '@sahar-ai/contracts';

import { logger } from '../lib/logger.js';

const chatMessageItemSchema = z.object({
  // Client requests may NEVER inject privileged system-role instructions
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(32_000),
  imageBase64: z.string().max(4_000_000).optional(),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']).optional(),
});

const chatRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).optional(),
  conversationId: z.string().uuid().optional(),
  persist: z.boolean().optional(),
  includeMemory: z.boolean().default(true),
  messages: z.array(chatMessageItemSchema).min(1).max(60),
  routingMode: z
    .enum(['manual', 'auto', 'cost', 'speed', 'quality', 'capability', 'fallback'])
    .default('auto'),
  provider: z.string().max(64).optional().nullable(),
  model: z.string().max(160).optional().nullable(),
  taskType: z.enum(['chat', 'coding', 'reasoning', 'fast', 'vision']).optional(),
  requireStructuredOutput: z.boolean().optional(),
  maxBudgetPer1mUsd: z.number().min(0).max(1000).nullable().optional(),
});

interface EphemeralSession {
  id: string;
  ownerUserId: string;
  title: string;
  messages: Phase2ChatMessage[];
  updatedAt: string;
}

function writeSseEvent(res: import('express').Response, type: string, data: Record<string, unknown>): void {
  res.write(`event: ${type}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

const MAX_EPHEMERAL_SESSIONS = 500;

function reattachImages(
  adapted: Phase2ChatMessage[],
  originals: Array<{ role: 'user' | 'assistant'; content: string; imageBase64?: string; imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' }>
): Phase2ChatMessage[] {
  const pendingImages = originals.filter((m) => m.role === 'user' && m.imageBase64);
  if (pendingImages.length === 0) return adapted;

  const used = new Set<number>();
  const result = adapted.map((m) => {
    if (m.role !== 'user') return m;
    const idx = pendingImages.findIndex(
      (orig, i) => !used.has(i) && m.content.includes(orig.content)
    );
    if (idx === -1) return m;
    used.add(idx);
    const match = pendingImages[idx]!;
    return { ...m, imageBase64: match.imageBase64, imageMimeType: match.imageMimeType };
  });

  // Ensure no uploaded image is ever silently dropped if turns were merged/trimmed
  const lastUserIdx = result.map((m) => m.role).lastIndexOf('user');
  if (lastUserIdx >= 0) {
    for (let i = 0; i < pendingImages.length; i++) {
      if (!used.has(i) && !result[lastUserIdx]!.imageBase64) {
        result[lastUserIdx] = {
          ...result[lastUserIdx]!,
          imageBase64: pendingImages[i]!.imageBase64,
          imageMimeType: pendingImages[i]!.imageMimeType,
        };
        used.add(i);
      }
    }
  }
  return result;
}

export function createChatRouter(deps: {
  dbManager: DatabaseManager;
  registry: ProviderRegistryService;
  modelRouter: ModelRouterService;
  usageTracker: UsageTrackerService;
  conversationRepo?: IConversationRepository;
  memoryRepo?: IMemoryRepository;
  strictEnv?: boolean;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();
  const strictEnv = Boolean(deps.strictEnv);
  // Bounded in-memory session map strictly partitioned by ownerUserId —
  // ONLY used in local dev/test when strictEnv is false.
  const sessions = new Map<string, EphemeralSession>();

  const setBoundedSession = (sessionId: string, entry: EphemeralSession) => {
    if (strictEnv) return;
    if (sessions.has(sessionId)) {
      sessions.delete(sessionId);
    } else if (sessions.size >= MAX_EPHEMERAL_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (oldestKey) sessions.delete(oldestKey);
    }
    sessions.set(sessionId, entry);
  };

  router.use(deps.requireAuth);

  router.get('/conversations', async (req, res, next) => {
    const ownerId = req.authUser!.id;
    const dbActive = strictEnv || deps.dbManager.isConfigured();
    if (/^[0-9a-f-]{36}$/i.test(ownerId) || dbActive) {
      try {
        if (!/^[0-9a-f-]{36}$/i.test(ownerId)) {
          throw new ServiceUnavailableError('PostgreSQL user identity is required');
        }
        const rows = await deps.dbManager
          .getDb()
          .select({
            id: conversations.id,
            title: conversations.title,
            activeProvider: conversations.activeProvider,
            activeModel: conversations.activeModel,
            updatedAt: conversations.updatedAt,
          })
          .from(conversations)
          .where(eq(conversations.ownerId, ownerId))
          .orderBy(desc(conversations.updatedAt))
          .limit(50);
        res.json({ conversations: rows, storageMode: 'postgres' });
        return;
      } catch {
        if (dbActive) {
          next(new ServiceUnavailableError('Conversation database is currently unavailable'));
          return;
        }
      }
    }

    const mine = Array.from(sessions.values())
      .filter((s) => s.ownerUserId === ownerId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .slice(0, 50)
      .map((s) => ({
        id: s.id,
        title: s.title,
        messageCount: s.messages.length,
        updatedAt: s.updatedAt,
      }));

    res.json({
      conversations: mine,
      storageMode: 'memory_ephemeral',
      note: 'Local dev/test ephemeral storage only. Use /api/v1/conversations with PostgreSQL in staging/production.',
    });
  });

  // Strict cross-user session isolation check
  router.get('/sessions/:sessionId', (req, res, next) => {
    if (strictEnv) {
      next(new ServiceUnavailableError('Ephemeral sessions are disabled; use /api/v1/conversations'));
      return;
    }
    const session = sessions.get(req.params.sessionId!);
    if (!session) {
      next(new NotFoundError('Session not found'));
      return;
    }
    if (session.ownerUserId !== req.authUser!.id) {
      next(new ForbiddenError('You do not have access to this conversation session'));
      return;
    }
    res.json({ session });
  });

  // Real non-streaming generation (multi-turn, routed, usage-tracked, ZERO mock replies)
  router.post(
    '/messages',
    validateRequest({ body: chatRequestSchema }),
    async (req, res) => {
      const userId = req.authUser!.id;
      const tenantId = resolveTenantScope(req).tenantId;
      const body = req.body as z.infer<typeof chatRequestSchema>;
      const sessionId = body.sessionId ?? crypto.randomUUID();

      const existing = sessions.get(sessionId);
      if (existing && existing.ownerUserId !== userId) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You do not have access to this conversation session' },
        });
        return;
      }

      const latestUserMessage = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      let retrievedMemories: RetrievedMemoryResult[] = [];
      if (deps.memoryRepo && body.includeMemory && latestUserMessage) {
        try {
          retrievedMemories = await deps.memoryRepo.searchHybrid(userId, latestUserMessage, 5);
        } catch (memErr) {
          if (body.persist && memErr instanceof ServiceUnavailableError) {
            res.status(503).json({
              error: { code: 'SERVICE_UNAVAILABLE', message: memErr.message },
            });
            return;
          }
          retrievedMemories = [];
        }
      }

      if (body.persist && body.conversationId && deps.conversationRepo) {
        try {
          await deps.conversationRepo.getConversation(userId, body.conversationId);
        } catch (convErr) {
          if (convErr instanceof ServiceUnavailableError) {
            res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: convErr.message } });
            return;
          }
          if (convErr instanceof ForbiddenError) {
            res.status(403).json({ error: { code: 'FORBIDDEN', message: convErr.message } });
            return;
          }
          if (convErr instanceof NotFoundError) {
            res.status(404).json({ error: { code: 'NOT_FOUND', message: convErr.message } });
            return;
          }
          throw convErr;
        }
      }

      const assembled = assembleContext({
        history: body.messages.map((m) => ({ role: m.role, content: m.content })),
        memories: retrievedMemories,
        contextWindowTokens: body.provider && body.model
          ? deps.registry.getModel(body.provider, body.model)?.contextWindow ?? null
          : null,
      });

      const adaptedMessages: Phase2ChatMessage[] = reattachImages(
        adaptMessagesForProvider(
          assembled.messages,
          body.provider === 'anthropic' ? 'anthropic' : body.provider === 'gemini' ? 'gemini' : 'openai'
        ),
        body.messages
      );

      const started = Date.now();
      try {
        const { result, decision } = await deps.modelRouter.generateWithFallback({
          userId,
          sessionId,
          mode: body.routingMode as RoutingMode,
          requestedProvider: body.provider ?? null,
          requestedModel: body.model ?? null,
          messages: adaptedMessages,
          taskType: body.taskType,
          requireStructuredOutput: body.requireStructuredOutput,
          maxBudgetPer1mUsd: body.maxBudgetPer1mUsd ?? null,
        });

        const modelEntry = deps.registry.getModel(result.providerSlug, result.modelId);
        const usageRecord = await deps.usageTracker.record({
          userId,
          tenantId,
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

        if (body.persist && body.conversationId && deps.conversationRepo && latestUserMessage) {
          await deps.conversationRepo.appendMessage(userId, {
            conversationId: body.conversationId,
            role: 'user',
            content: latestUserMessage,
          });
          await deps.conversationRepo.appendMessage(userId, {
            conversationId: body.conversationId,
            role: 'assistant',
            content: result.text,
            providerUsed: result.providerSlug,
            modelUsed: result.modelId,
            inputTokens: result.usage.inputTokens ?? 0,
            outputTokens: result.usage.outputTokens ?? 0,
            latencyMs: Date.now() - started,
          });
        }

        const firstUser = body.messages.find((m) => m.role === 'user');
        setBoundedSession(sessionId, {
          id: sessionId,
          ownerUserId: userId,
          title: existing?.title ?? (firstUser?.content.slice(0, 60) || 'Chat'),
          messages: [...body.messages, { role: 'assistant', content: result.text }],
          updatedAt: new Date().toISOString(),
        });

        res.json({
          sessionId,
          message: { role: 'assistant', content: result.text },
          routing: decision,
          usage: usageRecord,
          context: {
            memoryCount: retrievedMemories.length,
            compressed: assembled.compressed,
            droppedMessageCount: assembled.droppedMessageCount,
            estimatedTokens: assembled.estimatedTokens,
            tokenBudget: assembled.tokenBudget,
          },
          warnings: result.warnings,
        });
      } catch (err) {
        const normalized =
          err instanceof ProviderNormalizedError
            ? err.normalized
            : {
                code: 'UPSTREAM_ERROR' as const,
                message: err instanceof Error ? err.message : 'Generation failed',
                providerSlug: body.provider ?? 'router',
                retryable: false,
              };

        await deps.usageTracker.record({
          userId,
          tenantId,
          sessionId,
          providerSlug: normalized.providerSlug,
          modelId: body.model ?? '(unselected)',
          routingMode: body.routingMode as RoutingMode,
          usage: createEmptyUsage(),
          durationMs: Date.now() - started,
          status: 'error',
          errorCode: normalized.code,
          switchedViaFallback: false,
        });

        const status =
          normalized.code === 'MISSING_API_KEY'
            ? 400
            : normalized.code === 'INVALID_API_KEY'
              ? 401
              : normalized.code === 'RATE_LIMITED'
                ? 429
                : normalized.code === 'TIMEOUT'
                  ? 504
                  : normalized.code === 'CIRCUIT_OPEN'
                    ? 503
                    : 502;
        res.status(status).json({ error: normalized });
      }
    }
  );

  // Real SSE streaming chat with abort/stop support, routing decision event, and real usage reporting
  router.post(
    '/stream',
    validateRequest({ body: chatRequestSchema }),
    async (req, res) => {
      const userId = req.authUser!.id;
      const tenantId = resolveTenantScope(req).tenantId;
      const body = req.body as z.infer<typeof chatRequestSchema>;
      const sessionId = body.sessionId ?? crypto.randomUUID();

      const existing = sessions.get(sessionId);
      if (existing && existing.ownerUserId !== userId) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You do not have access to this conversation session' },
        });
        return;
      }

      const latestUserMessage = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      let retrievedMemories: RetrievedMemoryResult[] = [];
      if (deps.memoryRepo && body.includeMemory && latestUserMessage) {
        try {
          retrievedMemories = await deps.memoryRepo.searchHybrid(userId, latestUserMessage, 5);
        } catch (memErr) {
          if (body.persist && memErr instanceof ServiceUnavailableError) {
            res.status(503).json({
              error: { code: 'SERVICE_UNAVAILABLE', message: memErr.message },
            });
            return;
          }
          retrievedMemories = [];
        }
      }

      if (body.persist && body.conversationId && deps.conversationRepo) {
        try {
          await deps.conversationRepo.getConversation(userId, body.conversationId);
        } catch (convErr) {
          if (convErr instanceof ServiceUnavailableError) {
            res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: convErr.message } });
            return;
          }
          if (convErr instanceof ForbiddenError) {
            res.status(403).json({ error: { code: 'FORBIDDEN', message: convErr.message } });
            return;
          }
          if (convErr instanceof NotFoundError) {
            res.status(404).json({ error: { code: 'NOT_FOUND', message: convErr.message } });
            return;
          }
          throw convErr;
        }
      }

      const assembled = assembleContext({
        history: body.messages.map((m) => ({ role: m.role, content: m.content })),
        memories: retrievedMemories,
        contextWindowTokens: body.provider && body.model
          ? deps.registry.getModel(body.provider, body.model)?.contextWindow ?? null
          : null,
      });

      const adaptedMessages: Phase2ChatMessage[] = reattachImages(
        adaptMessagesForProvider(
          assembled.messages,
          body.provider === 'anthropic' ? 'anthropic' : body.provider === 'gemini' ? 'gemini' : 'openai'
        ),
        body.messages
      );

      const abortController = new AbortController();
      let clientClosed = false;
      req.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
          abortController.abort(new Error('Client aborted stream'));
        }
      });

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const started = Date.now();
      let activeDecision: RoutingDecision | null = null;
      let collectedText = '';
      let lastUsage = createEmptyUsage();

      try {
        for await (const event of deps.modelRouter.streamWithFallback({
          userId,
          sessionId,
          mode: body.routingMode as RoutingMode,
          requestedProvider: body.provider ?? null,
          requestedModel: body.model ?? null,
          messages: adaptedMessages,
          taskType: body.taskType,
          requireStructuredOutput: body.requireStructuredOutput,
          requireStreaming: true,
          maxBudgetPer1mUsd: body.maxBudgetPer1mUsd ?? null,
          signal: abortController.signal,
        })) {
          if (clientClosed) break;

          if (event.type === 'decision') {
            activeDecision = event.decision;
            writeSseEvent(res, 'routing', {
              sessionId,
              decision: event.decision,
              memoryCount: retrievedMemories.length,
              contextCompressed: assembled.compressed,
            });
          } else if (event.type === 'chunk') {
            if (event.chunk.type === 'text_delta') {
              collectedText += event.chunk.text;
              writeSseEvent(res, 'text_delta', { text: event.chunk.text });
            } else if (event.chunk.type === 'warning') {
              writeSseEvent(res, 'warning', { ...event.chunk.warning });
            } else if (event.chunk.type === 'usage') {
              lastUsage = event.chunk.usage;
            }
          }
        }

        const providerSlug = activeDecision?.selectedProvider ?? body.provider ?? 'router';
        const modelId = activeDecision?.selectedModel ?? body.model ?? '(unselected)';
        const modelEntry = deps.registry.getModel(providerSlug, modelId);

        const usageRecord = await deps.usageTracker.record({
          userId,
          tenantId,
          sessionId,
          providerSlug,
          modelId,
          modelEntry,
          routingDecisionId: activeDecision?.id ?? null,
          routingMode: (activeDecision?.mode ?? body.routingMode) as RoutingMode,
          usage: lastUsage,
          durationMs: Date.now() - started,
          status: clientClosed ? 'aborted' : 'ok',
          switchedViaFallback: Boolean(activeDecision?.switchedFromPrimary),
        });

        if (collectedText && !clientClosed) {
          if (body.persist && body.conversationId && deps.conversationRepo && latestUserMessage) {
            try {
              await deps.conversationRepo.appendMessage(userId, {
                conversationId: body.conversationId,
                role: 'user',
                content: latestUserMessage,
              });
              await deps.conversationRepo.appendMessage(userId, {
                conversationId: body.conversationId,
                role: 'assistant',
                content: collectedText,
                providerUsed: providerSlug,
                modelUsed: modelId,
                inputTokens: lastUsage.inputTokens ?? 0,
                outputTokens: lastUsage.outputTokens ?? 0,
                latencyMs: Date.now() - started,
              });
            } catch (persistErr) {
              logger.error('chat_stream_persist_failed', {
                conversationId: body.conversationId,
                error: persistErr instanceof Error ? persistErr.message : String(persistErr),
              });
              writeSseEvent(res, 'error', {
                error: {
                  code: 'PERSISTENCE_FAILED',
                  message: 'Response generated but failed to persist conversation history.',
                  providerSlug,
                  retryable: true,
                },
              });
              res.end();
              return;
            }
          }
          const firstUser = body.messages.find((m) => m.role === 'user');
          setBoundedSession(sessionId, {
            id: sessionId,
            ownerUserId: userId,
            title: existing?.title ?? (firstUser?.content.slice(0, 60) || 'Chat'),
            messages: [...body.messages, { role: 'assistant', content: collectedText }],
            updatedAt: new Date().toISOString(),
          });
        }

        if (!clientClosed) {
          writeSseEvent(res, 'usage', { usage: usageRecord });
          writeSseEvent(res, 'done', { sessionId });
          res.end();
        }
      } catch (err) {
        const normalized =
          err instanceof ProviderNormalizedError
            ? err.normalized
            : {
                code: clientClosed ? ('TIMEOUT' as const) : ('UPSTREAM_ERROR' as const),
                message: err instanceof Error ? err.message : 'Streaming failed',
                providerSlug: activeDecision?.selectedProvider ?? body.provider ?? 'router',
                retryable: false,
              };

        await deps.usageTracker.record({
          userId,
          tenantId,
          sessionId,
          providerSlug: normalized.providerSlug,
          modelId: activeDecision?.selectedModel ?? body.model ?? '(unselected)',
          routingDecisionId: activeDecision?.id ?? null,
          routingMode: (activeDecision?.mode ?? body.routingMode) as RoutingMode,
          usage: createEmptyUsage(),
          durationMs: Date.now() - started,
          status: clientClosed ? 'aborted' : 'error',
          errorCode: normalized.code,
          switchedViaFallback: Boolean(activeDecision?.switchedFromPrimary),
        });

        if (!clientClosed && !res.writableEnded) {
          writeSseEvent(res, 'error', { error: normalized });
          res.end();
        }
      }
    }
  );

  return router;
}
