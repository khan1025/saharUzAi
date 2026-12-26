import { Router } from 'express';
import { z } from 'zod';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';
import { validateRequest } from '../middleware/validate.js';
import { recordAuditEvent } from '../lib/audit.js';
import type { DatabaseManager } from '../db/index.js';
import type { ProviderRegistryService } from '../services/providers/registry.js';
import { ProviderNormalizedError } from '../services/providers/types.js';
import type { SecretVaultService } from '../services/vault/secretVault.js';
import type { UsageTrackerService } from '../services/usage/usageTracker.js';
import type { ModelRouterService } from '../services/router/modelRouter.js';

const slugParamSchema = z.object({
  slug: z.string().min(2).max(64).regex(/^[a-z0-9_-]+$/),
});

const modelParamSchema = z.object({
  slug: z.string().min(2).max(64).regex(/^[a-z0-9_-]+$/),
  modelId: z.string().min(1).max(160),
});

const customHttpMappingSchema = z.object({
  endpointPath: z.string().min(1).max(200),
  method: z.enum(['POST', 'GET']).default('POST'),
  authHeaderName: z.string().min(1).max(64).optional(),
  authScheme: z.enum(['Bearer', 'Raw', 'x-api-key']).optional(),
  bodyTemplate: z.enum(['openai_messages', 'prompt_object']).default('openai_messages'),
  responseTextPath: z.string().min(1).max(160),
  usageInputPath: z.string().min(1).max(160).optional(),
  usageOutputPath: z.string().min(1).max(160).optional(),
  customHeaders: z.record(z.string().max(64), z.string().max(256)).optional(),
});

const createCustomProviderSchema = z.object({
  slug: z.string().min(2).max(48).regex(/^[a-z0-9][a-z0-9_-]*$/),
  displayName: z.string().min(2).max(100),
  adapterType: z.enum(['custom_openai', 'custom_http']),
  baseUrl: z.string().url().max(300),
  apiKey: z.string().min(4).max(512).optional(),
  selectedModelId: z.string().min(1).max(160).optional(),
  customHttpMapping: customHttpMappingSchema.optional(),
  fallbackChain: z.array(z.string().max(64)).max(8).optional(),
});

const updateProviderSchema = z.object({
  isEnabled: z.boolean().optional(),
  displayName: z.string().min(2).max(100).optional(),
  baseUrl: z.string().url().max(300).nullable().optional(),
  selectedModelId: z.string().min(1).max(160).nullable().optional(),
  fallbackChain: z.array(z.string().max(64)).max(8).optional(),
  customHttpMapping: customHttpMappingSchema.nullable().optional(),
});

const setKeySchema = z.object({
  apiKey: z.string().min(4).max(512),
});

const manualModelSchema = z.object({
  modelId: z.string().min(1).max(160),
  displayName: z.string().min(1).max(160),
  contextWindow: z.number().int().min(256).max(10_000_000).nullable().optional(),
  supportsStreaming: z.boolean().optional(),
  supportsTools: z.boolean().optional(),
  supportsStructuredOutputs: z.boolean().optional(),
  supportsVision: z.boolean().optional(),
  supportsReasoning: z.boolean().optional(),
  inputCostPer1m: z.number().min(0).max(10_000).nullable().optional(),
  outputCostPer1m: z.number().min(0).max(10_000).nullable().optional(),
  cachedInputCostPer1m: z.number().min(0).max(10_000).nullable().optional(),
  pricingVerified: z.boolean().optional(),
  speedTier: z.enum(['fast', 'balanced', 'slow', 'unknown']).optional(),
  qualityTier: z.enum(['high', 'standard', 'economy', 'unknown']).optional(),
  routingPriority: z.number().int().min(1).max(1000).optional(),
  isEnabled: z.boolean().optional(),
});

const rotateVaultSchema = z.object({
  newMasterKeyB64: z.string().min(32).max(128).optional(),
  newKeyVersion: z.number().int().min(2).max(10000).optional(),
});

function buildActor(req: import('express').Request) {
  return {
    userId: req.authUser?.id ?? null,
    role: req.authUser?.role ?? null,
    ipAddress: req.ip ?? null,
    requestId: req.requestId ?? null,
  };
}

export function createProvidersRouter(deps: {
  dbManager?: DatabaseManager | null;
  registry: ProviderRegistryService;
  vault: SecretVaultService;
  usageTracker: UsageTrackerService;
  modelRouter: ModelRouterService;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const router = Router();

  // Read-only catalog of chat-eligible providers/models for authenticated users (ZERO secrets)
  router.get('/models/available', deps.requireAuth, async (_req, res) => {
    const all = await deps.registry.listPublicProviders();
    const available = all
      .filter((p) => p.isEnabled && p.keySource !== 'missing')
      .map((p) => ({
        slug: p.slug,
        displayName: p.displayName,
        adapterType: p.adapterType,
        status: p.health.status,
        circuitState: p.health.circuitState,
        selectedModelId: p.selectedModelId,
        capabilities: p.capabilities,
        models: p.models
          .filter((m) => m.isEnabled)
          .map((m) => ({
            modelId: m.modelId,
            displayName: m.displayName,
            contextWindow: m.contextWindow,
            supportsStreaming: m.supportsStreaming,
            supportsTools: m.supportsTools,
            supportsVision: m.supportsVision,
            supportsStructuredOutputs: m.supportsStructuredOutputs,
            supportsReasoning: m.supportsReasoning,
            pricingVerified: m.pricing.verified,
            speedTier: m.speedTier,
            qualityTier: m.qualityTier,
          })),
      }));

    res.json({
      providers: available,
      configuredCount: available.length,
    });
  });

  // Strict deny-by-default: ALL configuration, vault, discovery, and analytics routes require human SUPER_ADMIN
  router.use(deps.requireAuth, deps.requireHumanOperator, deps.requireRole('SUPER_ADMIN'));

  router.get('/', async (_req, res) => {
    const [providers, vaultStatus] = await Promise.all([
      deps.registry.listPublicProviders(),
      deps.vault.getStatus(),
    ]);
    res.json({ providers, vault: vaultStatus });
  });

  router.get('/usage/summary', async (_req, res, next) => {
    try {
      res.json(await deps.usageTracker.getSummaryFromDb());
    } catch (err) {
      next(err);
    }
  });

  router.get('/routing/logs', async (_req, res, next) => {
    try {
      res.json({ decisions: await deps.modelRouter.getRecentDecisionsFromDb(50) });
    } catch (err) {
      next(err);
    }
  });

  // Live in-memory master-key rotation over HTTP is unsafe across multi-instance Cloud Run.
  // Operators must rotate VAULT_MASTER_KEY via Secret Manager revision rollout with VAULT_PREVIOUS_MASTER_KEYS.
  router.post(
    '/vault/rotate',
    validateRequest({ body: rotateVaultSchema }),
    (_req, _res, next) => {
      next(
        new AppError(
          501,
          'UNSUPPORTED_OPERATION',
          'Live HTTP master-key rotation is disabled because in-memory key changes do not persist across Cloud Run instances. Rotate VAULT_MASTER_KEY via Secret Manager revision rollout with VAULT_PREVIOUS_MASTER_KEYS.'
        )
      );
    }
  );

  router.post(
    '/custom',
    validateRequest({ body: createCustomProviderSchema }),
    async (req, res, next) => {
      try {
        const created = await deps.registry.createCustomProvider(req.body, buildActor(req));
        res.status(201).json({ provider: created });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to create provider';
        if (msg.includes('already exists')) {
          next(new ConflictError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.patch(
    '/:slug',
    validateRequest({ params: slugParamSchema, body: updateProviderSchema }),
    async (req, res, next) => {
      try {
        const updated = await deps.registry.updateProviderConfig(
          req.params.slug!,
          req.body,
          buildActor(req)
        );
        res.json({ provider: updated });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Update failed';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  // Write-only secret update — NEVER echoes plaintext back
  router.put(
    '/:slug/key',
    validateRequest({ params: slugParamSchema, body: setKeySchema }),
    async (req, res, next) => {
      try {
        const summary = await deps.registry.setProviderKey(
          req.params.slug!,
          req.body.apiKey,
          buildActor(req)
        );
        const provider = await deps.registry.toPublicRecord(req.params.slug!);
        res.json({ key: summary, provider });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Key update failed';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.delete(
    '/:slug/key',
    validateRequest({ params: slugParamSchema }),
    async (req, res, next) => {
      try {
        const deleted = await deps.registry.deleteProviderKey(req.params.slug!, buildActor(req));
        const provider = await deps.registry.toPublicRecord(req.params.slug!);
        res.json({ deleted, provider });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Key deletion failed';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.post(
    '/:slug/test',
    validateRequest({ params: slugParamSchema }),
    async (req, res, next) => {
      try {
        const testRes = await deps.registry.testConnection(req.params.slug!, buildActor(req));
        res.json(testRes);
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Connection test failed';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.post(
    '/:slug/discover-models',
    validateRequest({ params: slugParamSchema }),
    async (req, res, next) => {
      try {
        const discovery = await deps.registry.discoverAndMergeModels(req.params.slug!, buildActor(req));
        res.json(discovery);
      } catch (err) {
        if (err instanceof ProviderNormalizedError) {
          const status =
            err.normalized.code === 'MISSING_API_KEY'
              ? 400
              : err.normalized.code === 'INVALID_API_KEY'
                ? 401
                : err.normalized.code === 'RATE_LIMITED'
                  ? 429
                  : 502;
          res.status(status).json({ error: err.normalized });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Model discovery failed';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.post(
    '/:slug/models',
    validateRequest({ params: slugParamSchema, body: manualModelSchema }),
    async (req, res, next) => {
      try {
        const model = deps.registry.upsertModel(req.params.slug!, {
          ...req.body,
          isManual: true,
        });
        await deps.registry.persistModelToDb(model);
        const actor = buildActor(req);
        await recordAuditEvent(deps.dbManager ?? null, {
          actorUserId: actor.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
          actorRole: actor.role,
          eventType: 'provider.model_upserted',
          resourceType: 'ai_model',
          resourceId: `${req.params.slug!}:${model.modelId}`,
          outcome: 'allowed',
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          details: { isEnabled: model.isEnabled, pricingVerified: model.pricing.verified },
        });
        res.status(201).json({ model });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to register model';
        if (msg.includes('not found')) {
          next(new NotFoundError(msg));
          return;
        }
        next(new ValidationError(msg));
      }
    }
  );

  router.delete(
    '/:slug/models/:modelId',
    validateRequest({ params: modelParamSchema }),
    async (req, res, next) => {
      try {
        const deleted = deps.registry.deleteModel(req.params.slug!, req.params.modelId!);
        if (!deleted) {
          next(new NotFoundError('Model not found'));
          return;
        }
        await deps.registry.deleteModelFromDb(req.params.slug!, req.params.modelId!);
        const actor = buildActor(req);
        await recordAuditEvent(deps.dbManager ?? null, {
          actorUserId: actor.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
          actorRole: actor.role,
          eventType: 'provider.model_deleted',
          resourceType: 'ai_model',
          resourceId: `${req.params.slug!}:${req.params.modelId!}`,
          outcome: 'allowed',
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
        });
        res.json({ deleted: true });
      } catch (err) {
        if (err instanceof AppError) {
          next(err);
          return;
        }
        next(new ValidationError(err instanceof Error ? err.message : 'Delete failed'));
      }
    }
  );

  return router;
}
