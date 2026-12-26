import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  ApprovalInboxStatus,
  ApprovalPolicyRiskLevel,
  ApprovalSourceType,
  ApprovalTargetType,
  PlatformRole,
} from '@sahar-ai/contracts';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { AgentAuditService } from '../services/agents/audit.js';
import type { HitlWorkspaceEngineBundle } from '../services/approvals/index.js';
import type { HitlActorContext } from '../services/approvals/workspaceService.js';

const targetParamsSchema = z.object({
  targetType: z.enum(['approval_request', 'mcp_approval']),
  approvalId: z.string().uuid(),
});

const riskParamSchema = z.object({
  riskLevel: z.enum(['medium', 'high', 'critical']),
});

const inboxQuerySchema = z.object({
  status: z.enum(['pending', 'changes_requested', 'approved', 'rejected', 'expired']).optional(),
  sourceType: z.enum(['agent', 'mcp_tool', 'workflow']).optional(),
  riskLevel: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  assignedToMe: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  decidedByMe: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  requestedByUserId: z.string().min(1).max(128).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  search: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(512).optional(),
});

const decideBodySchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  rationale: z.string().max(500).optional(),
});

const requestChangesBodySchema = z.object({
  note: z.string().min(3).max(4000),
});

const commentBodySchema = z.object({
  body: z.string().min(1).max(4000),
});

const assignBodySchema = z.object({
  assignedToUserId: z.string().min(1).max(128),
});

const policyBodySchema = z.object({
  warnAfterSeconds: z.number().int().min(1).max(86400),
  escalateAfterSeconds: z.number().int().min(2).max(172800),
  maxTtlSeconds: z.number().int().min(2).max(604800),
  escalateToRole: z.enum(['ADMIN', 'SUPER_ADMIN']),
  onTimeout: z.string().optional(),
  isEnabled: z.boolean().optional(),
});

function buildActorContext(req: Request): HitlActorContext {
  const scope = resolveTenantScope(req);
  const user = req.authUser!;
  return {
    userId: user.id,
    role: user.role,
    tenantId: scope.tenantId,
    isAgentActor: Boolean(req.authIdentity?.isAgentActor),
    requestId: req.requestId ?? null,
  };
}

/**
 * Sub-Phase 6.5 — Unified Human-in-the-loop (HITL) Approval Workspace Router.
 * Mounts at `/api/v1/approvals`. Leaves Phase 4/5 routes untouched.
 */
export function createApprovalsRouter(deps: {
  hitlEngine: HitlWorkspaceEngineBundle;
  auditService: AgentAuditService;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
  requireRole: (...roles: PlatformRole[]) => (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
  requireHumanOperator: (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
}): Router {
  const router = Router();
  const { hitlEngine, auditService } = deps;

  router.use(deps.requireAuth);

  // Enforce fail-closed x-tenant-id validation & mandatory audit on SUPER_ADMIN overrides
  router.use(async (req, _res, next) => {
    try {
      const scope = resolveTenantScope(req);
      if (scope.isCrossTenantOverride) {
        const user = req.authUser!;
        await auditService.recordMandatoryAudit({
          actorUserId: user.id,
          actorRole: user.role,
          tenantId: scope.tenantId,
          eventType: 'authz.super_admin_tenant_override',
          resourceType: 'approvals_api',
          resourceId: `${req.method} ${req.path}`,
          outcome: 'allowed',
          requestId: req.requestId ?? null,
          details: { targetTenantId: scope.tenantId },
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/approvals/inbox
  router.get(
    '/inbox',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ query: inboxQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const q = req.query as unknown as z.infer<typeof inboxQuerySchema>;
        const page = await hitlEngine.workspace.listInbox({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          status: q.status as ApprovalInboxStatus | undefined,
          sourceType: q.sourceType as ApprovalSourceType | undefined,
          riskLevel: q.riskLevel,
          assignedToMe: q.assignedToMe,
          decidedByMe: q.decidedByMe,
          requestedByUserId: q.requestedByUserId,
          from: q.from,
          to: q.to,
          search: q.search,
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/v1/approvals/history (Review History / My Decisions convenience view)
  router.get(
    '/history',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ query: inboxQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const q = req.query as unknown as z.infer<typeof inboxQuerySchema>;
        const page = await hitlEngine.workspace.listInbox({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          status: q.status as ApprovalInboxStatus | undefined,
          sourceType: q.sourceType as ApprovalSourceType | undefined,
          riskLevel: q.riskLevel,
          decidedByMe: q.decidedByMe,
          requestedByUserId: q.requestedByUserId,
          from: q.from,
          to: q.to,
          search: q.search,
          limit: q.limit,
          cursor: q.cursor,
        });
        // Exclude unreviewed pending items when no explicit status filter is supplied
        if (!q.status) {
          const decidedOnly = page.data.filter(
            (i) => i.status !== 'pending' || i.hasChangeRequest
          );
          res.json({ data: decidedOnly, page: page.page });
          return;
        }
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/v1/approvals/policies
  router.get(
    '/policies',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const policies = await hitlEngine.escalation.listPolicies(actor.tenantId);
        res.json({ policies });
      } catch (err) {
        next(err);
      }
    }
  );

  // PUT /api/v1/approvals/policies/:riskLevel
  router.put(
    '/policies/:riskLevel',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: riskParamSchema, body: policyBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { riskLevel } = req.params as { riskLevel: ApprovalPolicyRiskLevel };
        const body = req.body as z.infer<typeof policyBodySchema>;
        const policy = await hitlEngine.escalation.upsertPolicy({
          tenantId: actor.tenantId,
          riskLevel,
          warnAfterSeconds: body.warnAfterSeconds,
          escalateAfterSeconds: body.escalateAfterSeconds,
          maxTtlSeconds: body.maxTtlSeconds,
          escalateToRole: body.escalateToRole,
          onTimeout: body.onTimeout,
          isEnabled: body.isEnabled,
          actorUserId: actor.userId,
          actorRole: actor.role,
          isAgentActor: actor.isAgentActor,
          requestId: actor.requestId,
        });
        res.json({ policy });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/approvals/escalations/evaluate
  router.post(
    '/escalations/evaluate',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const result = await hitlEngine.escalation.evaluatePendingEscalations({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          requestId: actor.requestId,
          getEscalationLevel: (t, id) => hitlEngine.workspace.getEscalationLevel(t, id),
          setEscalationLevel: (t, id, lvl) => hitlEngine.workspace.setEscalationLevel(t, id, lvl),
        });
        res.json({ result });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/v1/approvals/:targetType/:approvalId
  router.get(
    '/:targetType/:approvalId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: targetParamsSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { targetType, approvalId } = req.params as {
          targetType: ApprovalTargetType;
          approvalId: string;
        };
        const detail = await hitlEngine.workspace.getDetail({
          targetType,
          approvalId,
          actor,
        });
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/approvals/:targetType/:approvalId/decide
  router.post(
    '/:targetType/:approvalId/decide',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: targetParamsSchema, body: decideBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { targetType, approvalId } = req.params as {
          targetType: ApprovalTargetType;
          approvalId: string;
        };
        const body = req.body as z.infer<typeof decideBodySchema>;
        const out = await hitlEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `decide:${targetType}:${approvalId}`,
          rawKey: req.header('idempotency-key'),
          payload: { targetType, approvalId, decision: body.decision, rationale: body.rationale ?? '' },
          successStatusCode: 200,
          run: async () => {
            const item = await hitlEngine.workspace.decide({
              targetType,
              approvalId,
              decision: body.decision,
              rationale: body.rationale,
              actor,
            });
            return { item };
          },
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/approvals/:targetType/:approvalId/request-changes
  router.post(
    '/:targetType/:approvalId/request-changes',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: targetParamsSchema, body: requestChangesBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { targetType, approvalId } = req.params as {
          targetType: ApprovalTargetType;
          approvalId: string;
        };
        const body = req.body as z.infer<typeof requestChangesBodySchema>;
        const out = await hitlEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `request_changes:${targetType}:${approvalId}`,
          rawKey: req.header('idempotency-key'),
          payload: { targetType, approvalId, note: body.note },
          successStatusCode: 201,
          run: () =>
            hitlEngine.workspace.requestChanges({
              targetType,
              approvalId,
              note: body.note,
              actor,
            }),
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/approvals/:targetType/:approvalId/comments
  router.post(
    '/:targetType/:approvalId/comments',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: targetParamsSchema, body: commentBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { targetType, approvalId } = req.params as {
          targetType: ApprovalTargetType;
          approvalId: string;
        };
        const body = req.body as z.infer<typeof commentBodySchema>;
        const out = await hitlEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `comment:${targetType}:${approvalId}`,
          rawKey: req.header('idempotency-key'),
          payload: { targetType, approvalId, body: body.body },
          successStatusCode: 201,
          run: async () => {
            const comment = await hitlEngine.workspace.addComment({
              targetType,
              approvalId,
              body: body.body,
              actor,
            });
            return { comment };
          },
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/v1/approvals/:targetType/:approvalId/assign
  router.post(
    '/:targetType/:approvalId/assign',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: targetParamsSchema, body: assignBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { targetType, approvalId } = req.params as {
          targetType: ApprovalTargetType;
          approvalId: string;
        };
        const body = req.body as z.infer<typeof assignBodySchema>;
        const out = await hitlEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `assign:${targetType}:${approvalId}`,
          rawKey: req.header('idempotency-key'),
          payload: { targetType, approvalId, assignedToUserId: body.assignedToUserId },
          successStatusCode: 200,
          run: async () => {
            const item = await hitlEngine.workspace.assign({
              targetType,
              approvalId,
              assignedToUserId: body.assignedToUserId,
              actor,
            });
            return { item };
          },
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
