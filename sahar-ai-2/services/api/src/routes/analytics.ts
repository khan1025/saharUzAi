import {
  ANALYTICS_COST_GROUP_BY,
  ANALYTICS_FAILURE_DOMAINS,
  ANALYTICS_RANGE_PRESETS,
  type AnalyticsCostGroupBy,
  type AnalyticsFailureDomain,
  type AnalyticsRangePreset,
  type PlatformRole,
} from '@sahar-ai/contracts';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../lib/errors.js';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { AgentAuditService } from '../services/agents/audit.js';
import type {
  AnalyticsActorContext,
  AnalyticsCommonFilter,
  AnalyticsEngineBundle,
} from '../services/analytics/index.js';

const commonQuerySchema = z.object({
  preset: z.enum(ANALYTICS_RANGE_PRESETS).optional(),
  from: z.string().max(64).optional(),
  to: z.string().max(64).optional(),
  agentId: z.string().max(120).optional(),
  workflowId: z.string().max(120).optional(),
  workflowVersionId: z.string().max(120).optional(),
  status: z.string().max(40).optional(),
  datasetId: z.string().max(120).optional(),
  kbId: z.string().max(120).optional(),
  templateId: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).max(5000).optional(),
});

const usageCostQuerySchema = commonQuerySchema.extend({
  groupBy: z.enum(ANALYTICS_COST_GROUP_BY).optional(),
});

const failuresQuerySchema = commonQuerySchema.extend({
  domain: z.enum(ANALYTICS_FAILURE_DOMAINS).optional(),
});

function toCommonFilter(q: z.infer<typeof commonQuerySchema>): AnalyticsCommonFilter {
  return {
    preset: q.preset as AnalyticsRangePreset | undefined,
    from: q.from,
    to: q.to,
    agentId: q.agentId,
    workflowId: q.workflowId,
    workflowVersionId: q.workflowVersionId,
    status: q.status,
    datasetId: q.datasetId,
    kbId: q.kbId,
    templateId: q.templateId,
    limit: q.limit,
    offset: q.offset,
  };
}

export function createAnalyticsRouter(deps: {
  analyticsEngine: AnalyticsEngineBundle;
  auditService: AgentAuditService;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireRole: (...roles: PlatformRole[]) => (req: Request, res: Response, next: NextFunction) => void;
}): Router {
  const router = Router();
  const { service } = deps.analyticsEngine;

  const resolveActor = async (req: Request): Promise<AnalyticsActorContext> => {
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
        resourceType: 'analytics_api',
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

  // Executive overview (SUPER_ADMIN, ADMIN, ANALYST)
  router.get(
    '/overview',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getOverview(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Trends (OPERATOR receives ops counts with cost fields stripped server-side)
  router.get(
    '/trends',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getTrends(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Workflows (ops allowed)
  router.get(
    '/workflows',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getWorkflowAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Agents
  router.get(
    '/agents',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getAgentAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Evaluations
  router.get(
    '/evaluations',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getEvaluationAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // RAG & Knowledge Base
  router.get(
    '/rag',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getRagAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // HITL Approvals (ops allowed; hashed operator breakdown restricted to ADMIN/SUPER_ADMIN)
  router.get(
    '/hitl',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getHitlAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Marketplace
  router.get(
    '/marketplace',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: commonQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof commonQuerySchema>;
        res.json(await service.getMarketplaceAnalytics(actor, toCommonFilter(q)));
      } catch (err) {
        next(err);
      }
    }
  );

  // Usage & Cost (no double counting; excludes OPERATOR)
  router.get(
    '/usage-cost',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: usageCostQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof usageCostQuerySchema>;
        res.json(
          await service.getUsageCostAnalytics(actor, {
            ...toCommonFilter(q),
            groupBy: q.groupBy as AnalyticsCostGroupBy | undefined,
          })
        );
      } catch (err) {
        next(err);
      }
    }
  );

  // Failures (ops allowed)
  router.get(
    '/failures',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    validateRequest({ query: failuresQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof failuresQuerySchema>;
        res.json(
          await service.getFailures(actor, {
            ...toCommonFilter(q),
            domain: q.domain as AnalyticsFailureDomain | undefined,
          })
        );
      } catch (err) {
        next(err);
      }
    }
  );

  // Available filters (ops allowed)
  router.get(
    '/filters',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        res.json(await service.getFilters(actor));
      } catch (err) {
        next(err);
      }
    }
  );

  // Metric metadata & coverage (ops allowed)
  router.get(
    '/metadata',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        res.json(await service.getMetadata(actor));
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
