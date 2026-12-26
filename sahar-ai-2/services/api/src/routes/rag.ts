import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { PlatformRole, RagAnswerMode, RagMode, RoutingMode } from '@sahar-ai/contracts';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { RagActorContext, RagEngineBundle } from '../services/rag/index.js';

const ragModeSchema = z.enum(['hybrid', 'semantic', 'lexical']);
const ragAnswerModeSchema = z.enum(['strict', 'labeled_inference']);
const routingModeSchema = z.enum([
  'manual',
  'auto',
  'cost',
  'speed',
  'quality',
  'capability',
  'fallback',
]);

const ragSearchBodySchema = z.object({
  query: z.string().min(2).max(2000),
  kbIds: z.array(z.string().uuid()).max(25).optional(),
  topK: z.number().int().min(1).max(20).optional(),
  minScore: z.number().min(0).max(1).optional(),
  tokenBudget: z.number().int().min(256).max(12_000).optional(),
  mode: ragModeSchema.optional(),
  requireSemantic: z.boolean().optional(),
  rrfK: z.number().int().min(1).max(200).optional(),
  semanticWeight: z.number().min(0).max(10).optional(),
  lexicalWeight: z.number().min(0).max(10).optional(),
});

const ragQueryBodySchema = ragSearchBodySchema.extend({
  answerMode: ragAnswerModeSchema.optional(),
  routingMode: routingModeSchema.optional(),
  provider: z.string().max(64).optional().nullable(),
  model: z.string().max(160).optional().nullable(),
});

const citationParamSchema = z.object({
  chunkId: z.string().uuid(),
});

const feedbackBodySchema = z.object({
  retrievalLogId: z.string().uuid(),
  rating: z.union([z.literal(1), z.literal(-1)]),
});

const configUpdateBodySchema = z
  .object({
    defaultTopK: z.number().int().min(1).max(20).optional(),
    minScore: z.number().min(0).max(1).optional(),
    maxContextTokens: z.number().int().min(256).max(12_000).optional(),
    defaultAnswerMode: ragAnswerModeSchema.optional(),
    rrfK: z.number().int().min(1).max(200).optional(),
    semanticWeight: z.number().min(0).max(10).optional(),
    lexicalWeight: z.number().min(0).max(10).optional(),
    requireSemantic: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one config field must be provided.',
  });

const listLogsQuerySchema = z.object({
  insufficientOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  degradedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(64).optional(),
});

const DEFAULT_RAG_TIMEOUT_MS = 25_000;

function withRequestAbort(req: Request, res: Response, timeoutMs = DEFAULT_RAG_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('RAG request timed out'));
  }, timeoutMs);

  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('Client disconnected'));
    }
  };
  req.on('close', onClose);

  const cleanup = () => {
    clearTimeout(timer);
    req.off('close', onClose);
  };

  return { signal: controller.signal, cleanup };
}

export function createRagRouter(deps: {
  ragEngine: RagEngineBundle;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const router = Router();
  const { service, audit } = deps.ragEngine;

  const resolveActor = async (req: Request): Promise<RagActorContext> => {
    const scope = resolveTenantScope(req);
    const user = req.authUser!;
    if (scope.isCrossTenantOverride) {
      await audit.recordMandatoryAudit({
        actorUserId: user.id,
        actorRole: user.role,
        tenantId: scope.tenantId,
        eventType: 'authz.super_admin_tenant_override',
        resourceType: 'rag_api',
        resourceId: req.originalUrl,
        outcome: 'allowed',
        requestId: req.requestId ?? null,
        details: { method: req.method, targetTenantId: scope.tenantId },
      });
    }
    return {
      userId: user.id,
      role: user.role as PlatformRole,
      tenantId: scope.tenantId,
      isAgentActor: Boolean(req.authIdentity?.isAgentActor),
      requestId: req.requestId ?? null,
    };
  };

  router.use(deps.requireAuth);

  // POST /api/v1/rag/search — Retrieval-only hybrid search + diagnostics
  router.post(
    '/search',
    validateRequest({ body: ragSearchBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      const { signal, cleanup } = withRequestAbort(req, res);
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof ragSearchBodySchema>;
        const result = await service.search(actor, {
          query: body.query,
          kbIds: body.kbIds,
          topK: body.topK,
          minScore: body.minScore,
          tokenBudget: body.tokenBudget,
          mode: body.mode as RagMode | undefined,
          requireSemantic: body.requireSemantic,
          rrfK: body.rrfK,
          semanticWeight: body.semanticWeight,
          lexicalWeight: body.lexicalWeight,
          signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      } finally {
        cleanup();
      }
    }
  );

  // POST /api/v1/rag/context — Bounded untrusted-fenced context for ContextManager / agents
  router.post(
    '/context',
    validateRequest({ body: ragSearchBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      const { signal, cleanup } = withRequestAbort(req, res);
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof ragSearchBodySchema>;
        const result = await service.buildContext(actor, {
          query: body.query,
          kbIds: body.kbIds,
          topK: body.topK,
          minScore: body.minScore,
          tokenBudget: body.tokenBudget,
          mode: body.mode as RagMode | undefined,
          requireSemantic: body.requireSemantic,
          rrfK: body.rrfK,
          semanticWeight: body.semanticWeight,
          lexicalWeight: body.lexicalWeight,
          signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      } finally {
        cleanup();
      }
    }
  );

  // POST /api/v1/rag/query — Full grounded answer + verified citations (supports Idempotency-Key)
  router.post(
    '/query',
    validateRequest({ body: ragQueryBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      const { signal, cleanup } = withRequestAbort(req, res, 45_000);
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof ragQueryBodySchema>;
        const idempotencyKey =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key']
            : null;

        const { replayed, body: responseBody } = await service.query(actor, {
          query: body.query,
          kbIds: body.kbIds,
          topK: body.topK,
          minScore: body.minScore,
          tokenBudget: body.tokenBudget,
          mode: body.mode as RagMode | undefined,
          requireSemantic: body.requireSemantic,
          rrfK: body.rrfK,
          semanticWeight: body.semanticWeight,
          lexicalWeight: body.lexicalWeight,
          answerMode: body.answerMode as RagAnswerMode | undefined,
          routingMode: body.routingMode as RoutingMode | undefined,
          provider: body.provider,
          model: body.model,
          idempotencyKey,
          signal,
        });

        if (replayed) {
          res.setHeader('X-Idempotent-Replay', 'true');
        }
        res.status(200).json(responseBody);
      } catch (err) {
        next(err);
      } finally {
        cleanup();
      }
    }
  );

  // GET /api/v1/rag/citations/:chunkId — Authorized source excerpt & metadata resolution
  router.get(
    '/citations/:chunkId',
    validateRequest({ params: citationParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const citation = await service.resolveCitation(actor, req.params.chunkId!);
        res.status(200).json({ citation });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/v1/rag/config — Tenant retrieval defaults
  router.get('/config', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = await resolveActor(req);
      const config = await service.getConfig(actor);
      res.status(200).json({ config });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/v1/rag/config — Update tenant retrieval defaults (ADMIN/SUPER_ADMIN human only)
  router.put(
    '/config',
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    deps.requireHumanOperator,
    validateRequest({ body: configUpdateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof configUpdateBodySchema>;
        const config = await service.updateConfig(actor, {
          defaultTopK: body.defaultTopK,
          minScore: body.minScore,
          maxContextTokens: body.maxContextTokens,
          defaultAnswerMode: body.defaultAnswerMode as RagAnswerMode | undefined,
          rrfK: body.rrfK,
          semanticWeight: body.semanticWeight,
          lexicalWeight: body.lexicalWeight,
          requireSemantic: body.requireSemantic,
        });
        res.status(200).json({ config });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/rag/feedback — Record one-time user feedback on a retrieval log
  router.post(
    '/feedback',
    validateRequest({ body: feedbackBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof feedbackBodySchema>;
        const result = await service.submitFeedback(actor, {
          retrievalLogId: body.retrievalLogId,
          rating: body.rating,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/v1/rag/logs — Privacy-safe retrieval diagnostics (SUPER_ADMIN/ADMIN/ANALYST only)
  router.get(
    '/logs',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listLogsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listLogsQuerySchema>;
        const page = await service.listLogs(actor, {
          insufficientOnly: q.insufficientOnly,
          degradedOnly: q.degradedOnly,
          from: q.from ? new Date(q.from) : undefined,
          to: q.to ? new Date(q.to) : undefined,
          limit: q.limit,
          cursor: q.cursor ?? null,
        });
        res.status(200).json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
