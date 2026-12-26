import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_EVENT_TYPES,
  MARKETPLACE_SOURCES,
  type MarketplaceCategory,
  type MarketplaceEventType,
  type MarketplaceSource,
  type PlatformRole,
} from '@sahar-ai/contracts';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../lib/errors.js';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { AgentAuditService } from '../services/agents/audit.js';
import type {
  MarketplaceActorContext,
  MarketplaceEngineBundle,
} from '../services/marketplace/index.js';

const uuidSchema = z.string().uuid();
const slugSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/i);

const listTemplatesQuerySchema = z.object({
  source: z.enum(MARKETPLACE_SOURCES).optional(),
  category: z.enum(MARKETPLACE_CATEGORIES).optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
  search: z.string().max(120).optional(),
  sort: z.enum(['updated', 'name', 'category']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
});

const templateIdParamSchema = z.object({ templateId: uuidSchema });
const optionalVersionQuerySchema = z.object({ versionId: uuidSchema.optional() });

// Package envelopes are deliberately validated as unknown in Zod so our security scanner
// catches forbidden node types, raw secrets, schema mismatches, and digest tampering
// with structured 422 findings rather than generic schema errors.
const packageBodySchema = z.object({
  packageEnvelope: z.unknown(),
});

const importTemplateBodySchema = z.object({
  packageEnvelope: z.unknown(),
  sourceLabel: z.string().max(120).optional(),
});

const exportWorkflowBodySchema = z.object({
  workflowId: uuidSchema,
  versionId: uuidSchema.optional(),
  category: z.enum(MARKETPLACE_CATEGORIES).optional(),
  versionSemver: z.string().trim().min(1).max(32).optional(),
  summary: z.string().max(500).optional(),
  authorLabel: z.string().max(120).optional(),
  tags: z.array(z.string().max(40)).max(15).optional(),
});

const installTemplateBodySchema = z.object({
  versionId: uuidSchema.optional(),
  slug: slugSchema,
  name: z.string().trim().min(2).max(120).optional(),
  parameterBindings: z.record(z.string(), z.unknown()).optional(),
});

const publishTemplateBodySchema = z.object({
  versionId: uuidSchema,
  scope: z.enum(['internal', 'platform']),
});

const disableTemplateBodySchema = z.object({
  reason: z.string().max(240).optional(),
});

const listInstallationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
});

const listHistoryQuerySchema = z.object({
  eventType: z.enum(MARKETPLACE_EVENT_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
});

export function createMarketplaceRouter(deps: {
  marketplaceEngine: MarketplaceEngineBundle;
  auditService: AgentAuditService;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireRole: (...roles: PlatformRole[]) => (req: Request, res: Response, next: NextFunction) => void;
  requireHumanOperator: (req: Request, res: Response, next: NextFunction) => void;
}): Router {
  const router = Router();
  const { service, store } = deps.marketplaceEngine;

  const resolveActor = async (req: Request): Promise<MarketplaceActorContext> => {
    const user = req.authUser;
    if (!user || !user.isActive || !user.id) {
      throw new UnauthorizedError('Authenticated user required');
    }
    const scope = resolveTenantScope(req);
    if (scope.isCrossTenantOverride) {
      await deps.auditService.recordMandatoryAudit({
        actorUserId: user.id,
        actorRole: user.role,
        tenantId: scope.tenantId,
        eventType: 'authz.super_admin_tenant_override',
        resourceType: 'marketplace_api',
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

  // ---- Static routes BEFORE /:templateId ----

  router.get(
    '/templates',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ query: listTemplatesQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listTemplatesQuerySchema>;
        const page = await service.listTemplates(actor, {
          source: q.source as MarketplaceSource | undefined,
          category: q.category as MarketplaceCategory | undefined,
          verifiedOnly: q.verifiedOnly === 'true',
          search: q.search,
          sort: q.sort,
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json({ ...page, backend: store.backendMode });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/templates/import',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: importTemplateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof importTemplateBodySchema>;
        const imported = await service.importTemplate(actor, {
          packageEnvelope: body.packageEnvelope,
          sourceLabel: body.sourceLabel,
        });
        res.status(201).json(imported);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/packages/preview',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ body: packageBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof packageBodySchema>;
        const preview = await service.previewPackage(actor, body.packageEnvelope);
        res.json(preview);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/packages/validate',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ body: packageBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof packageBodySchema>;
        const preview = await service.validatePackage(actor, body.packageEnvelope);
        res.json(preview);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workflows/export',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ body: exportWorkflowBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof exportWorkflowBodySchema>;
        const exported = await service.exportWorkflow(actor, {
          workflowId: body.workflowId,
          versionId: body.versionId,
          category: body.category as MarketplaceCategory | undefined,
          versionSemver: body.versionSemver,
          summary: body.summary,
          authorLabel: body.authorLabel,
          tags: body.tags,
        });
        res.json(exported);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/installations',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ query: listInstallationsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listInstallationsQuerySchema>;
        const page = await service.listInstallations(actor, {
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/history',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ query: listHistoryQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listHistoryQuerySchema>;
        const page = await service.listHistory(actor, {
          eventType: q.eventType as MarketplaceEventType | undefined,
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Parameterized template routes ----

  router.get(
    '/templates/:templateId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: templateIdParamSchema, query: optionalVersionQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof optionalVersionQuerySchema>;
        const detail = await service.getTemplateDetail(
          actor,
          String(req.params.templateId),
          q.versionId
        );
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/templates/:templateId/export',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: templateIdParamSchema, query: optionalVersionQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof optionalVersionQuerySchema>;
        const exported = await service.exportTemplate(
          actor,
          String(req.params.templateId),
          q.versionId
        );
        res.json(exported);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/templates/:templateId/install',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: templateIdParamSchema, body: installTemplateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof installTemplateBodySchema>;
        const idempotencyKey = req.header('idempotency-key') ?? '';
        const installed = await service.installTemplate(actor, {
          templateId: String(req.params.templateId),
          versionId: body.versionId,
          slug: body.slug,
          name: body.name,
          parameterBindings: body.parameterBindings,
          idempotencyKey,
        });
        res.status(installed.replayed ? 200 : 201).json(installed);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/templates/:templateId/publish',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: templateIdParamSchema, body: publishTemplateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof publishTemplateBodySchema>;
        const published = await service.publishTemplate(actor, {
          templateId: String(req.params.templateId),
          versionId: body.versionId,
          scope: body.scope,
        });
        res.json(published);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/templates/:templateId/disable',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: templateIdParamSchema, body: disableTemplateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof disableTemplateBodySchema>;
        const template = await service.disableTemplate(
          actor,
          String(req.params.templateId),
          body.reason
        );
        res.json({ template });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
