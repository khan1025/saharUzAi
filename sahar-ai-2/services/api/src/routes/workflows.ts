import {
  WORKFLOW_MAX_DURATION_MS,
  WORKFLOW_MAX_EDGES,
  WORKFLOW_MAX_NODES,
  WORKFLOW_RUN_STATUSES,
  WORKFLOW_STATUSES,
  WORKFLOW_TRIGGER_TYPES,
  type PlatformRole,
  type WorkflowDefinition,
  type WorkflowRunStatus,
  type WorkflowStatus,
  type WorkflowTriggerConfig,
  type WorkflowTriggerType,
} from '@sahar-ai/contracts';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../lib/errors.js';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type { AgentAuditService } from '../services/agents/audit.js';
import type {
  WorkflowActorContext,
  WorkflowEngineBundle,
} from '../services/workflows/index.js';

const uuidSchema = z.string().uuid();
const slugSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/i);

// Deliberately accept string node types in Zod so forbidden node types ('shell', 'eval', etc.)
// are explicitly caught and reported with structured validation error codes rather than generic schema errors.
const nodeSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  config: z.record(z.string(), z.unknown()).default({}),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
  timeoutMs: z.number().int().min(100).max(WORKFLOW_MAX_DURATION_MS).optional(),
  maxRetries: z.number().int().min(0).max(10).optional(),
  onError: z.enum(['fail', 'pause', 'continue_with_error']).optional(),
  idempotent: z.boolean().optional(),
});

const edgeSchema = z.object({
  id: z.string().min(1).max(64),
  source: z.string().min(1).max(64),
  target: z.string().min(1).max(64),
  label: z.string().max(64).optional(),
  condition: z.string().max(64).optional(),
});

// Allow slightly larger arrays past Zod so our validator returns exact MAX_NODES / MAX_EDGES error codes
const definitionSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  nodes: z.array(nodeSchema).max(WORKFLOW_MAX_NODES + 40),
  edges: z.array(edgeSchema).max(WORKFLOW_MAX_EDGES + 80),
  metadata: z
    .object({
      tags: z.array(z.string().max(40)).max(20).optional(),
      notes: z.string().max(1000).optional(),
    })
    .optional(),
});

const triggerConfigSchema = z.object({
  type: z.enum(WORKFLOW_TRIGGER_TYPES),
  cron: z.string().max(120).optional(),
  eventName: z.string().max(120).optional(),
  enabled: z.boolean().optional(),
});

const listWorkflowsQuerySchema = z.object({
  status: z.enum(WORKFLOW_STATUSES).optional(),
  includeArchived: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
});

const createWorkflowBodySchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(120),
  description: z.string().max(1000).nullable().optional(),
  definition: definitionSchema,
  inputSchema: z.record(z.string(), z.unknown()).nullable().optional(),
  triggerConfig: triggerConfigSchema.optional(),
  requiresApprovalForWrites: z.boolean().optional(),
  sourceTemplateVersionId: uuidSchema.nullable().optional(),
});

const updateWorkflowBodySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(1000).nullable().optional(),
  isEnabled: z.boolean().optional(),
  triggersEnabled: z.boolean().optional(),
  requiresApprovalForWrites: z.boolean().optional(),
});

const createVersionBodySchema = z.object({
  definition: definitionSchema,
  inputSchema: z.record(z.string(), z.unknown()).nullable().optional(),
  triggerConfig: triggerConfigSchema.optional(),
});

const updateDraftVersionBodySchema = z.object({
  definition: definitionSchema.optional(),
  inputSchema: z.record(z.string(), z.unknown()).nullable().optional(),
  triggerConfig: triggerConfigSchema.optional(),
});

const validateBodySchema = z.object({
  versionId: uuidSchema.optional(),
  definition: definitionSchema.optional(),
});

const dryRunBodySchema = z.object({
  versionId: uuidSchema.optional(),
  sampleInput: z.record(z.string(), z.unknown()).optional(),
  simulatedApprovalDecision: z.enum(['approved', 'rejected']).optional(),
});

const publishBodySchema = z.object({
  versionId: uuidSchema,
});

const startRunBodySchema = z.object({
  versionId: uuidSchema.optional(),
  input: z.record(z.string(), z.unknown()).optional(),
  triggerType: z.enum(WORKFLOW_TRIGGER_TYPES).optional(),
  triggerEventId: z.string().max(120).nullable().optional(),
  budgetUsdCap: z.number().positive().max(1000).nullable().optional(),
  maxDurationMs: z.number().int().min(1000).max(WORKFLOW_MAX_DURATION_MS).optional(),
});

const listRunsQuerySchema = z.object({
  status: z.enum(WORKFLOW_RUN_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
});

const workflowIdParamSchema = z.object({ workflowId: uuidSchema });
const versionIdParamSchema = z.object({ workflowId: uuidSchema, versionId: uuidSchema });
const runIdParamSchema = z.object({ runId: uuidSchema });

export function createWorkflowsRouter(deps: {
  workflowEngine: WorkflowEngineBundle;
  auditService: AgentAuditService;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireRole: (...roles: PlatformRole[]) => (req: Request, res: Response, next: NextFunction) => void;
  requireHumanOperator: (req: Request, res: Response, next: NextFunction) => void;
}): Router {
  const router = Router();
  const { registry, executor, store, nodeCatalog } = deps.workflowEngine;

  const resolveActor = async (req: Request): Promise<WorkflowActorContext> => {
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
        resourceType: 'workflows_api',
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

  // ---- Static routes BEFORE /:workflowId ----

  router.get(
    '/node-catalog',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    (_req: Request, res: Response) => {
      res.json({
        nodes: nodeCatalog,
        limits: {
          maxNodes: WORKFLOW_MAX_NODES,
          maxEdges: WORKFLOW_MAX_EDGES,
          maxDurationMs: WORKFLOW_MAX_DURATION_MS,
        },
        backend: store.backendMode,
      });
    }
  );

  router.get(
    '/runs/:runId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const detail = await executor.getRunDetail(actor, String(req.params.runId));
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/cancel',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const detail = await executor.cancelRun(actor, String(req.params.runId));
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/resume',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const detail = await executor.resumeRun(actor, String(req.params.runId));
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/recover',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const detail = await executor.recoverStaleRun(actor, String(req.params.runId));
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Workflow CRUD & Lifecycle ----

  router.get(
    '/',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ query: listWorkflowsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listWorkflowsQuerySchema>;
        const page = await registry.listWorkflows(actor, {
          status: q.status as WorkflowStatus | undefined,
          includeArchived: q.includeArchived === 'true',
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ body: createWorkflowBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof createWorkflowBodySchema>;
        const created = await registry.createWorkflow(actor, {
          slug: body.slug,
          name: body.name,
          description: body.description,
          definition: body.definition as unknown as WorkflowDefinition,
          inputSchema: body.inputSchema,
          triggerConfig: body.triggerConfig as WorkflowTriggerConfig | undefined,
          requiresApprovalForWrites: body.requiresApprovalForWrites,
          sourceTemplateVersionId: body.sourceTemplateVersionId,
        });
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:workflowId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: workflowIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const result = await registry.getWorkflowWithVersions(actor, String(req.params.workflowId));
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:workflowId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: workflowIdParamSchema, body: updateWorkflowBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof updateWorkflowBodySchema>;
        const updated = await registry.updateWorkflow(actor, String(req.params.workflowId), body);
        res.json({ workflow: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:workflowId/versions',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: workflowIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const versions = await store.listVersions(actor.tenantId, String(req.params.workflowId));
        res.json({ versions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/versions',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: workflowIdParamSchema, body: createVersionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof createVersionBodySchema>;
        const version = await registry.createDraftVersion(actor, String(req.params.workflowId), {
          definition: body.definition as unknown as WorkflowDefinition,
          inputSchema: body.inputSchema,
          triggerConfig: body.triggerConfig as WorkflowTriggerConfig | undefined,
        });
        res.status(201).json({ version });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:workflowId/versions/:versionId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: versionIdParamSchema, body: updateDraftVersionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof updateDraftVersionBodySchema>;
        const version = await registry.updateDraftVersion(actor, String(req.params.versionId), {
          definition: body.definition as unknown as WorkflowDefinition | undefined,
          inputSchema: body.inputSchema,
          triggerConfig: body.triggerConfig as WorkflowTriggerConfig | undefined,
        });
        res.json({ version });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/validate',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: workflowIdParamSchema, body: validateBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof validateBodySchema>;
        const validation = await registry.validateWorkflowVersion(
          actor,
          String(req.params.workflowId),
          {
            versionId: body.versionId,
            definition: body.definition as unknown as WorkflowDefinition | undefined,
          }
        );
        res.json(validation);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/dry-run',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: workflowIdParamSchema, body: dryRunBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof dryRunBodySchema>;
        const result = await registry.dryRunWorkflow(actor, String(req.params.workflowId), body);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/publish',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: workflowIdParamSchema, body: publishBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof publishBodySchema>;
        const published = await registry.publishWorkflowVersion(
          actor,
          String(req.params.workflowId),
          body.versionId
        );
        res.json(published);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/archive',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: workflowIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const workflow = await registry.archiveWorkflow(actor, String(req.params.workflowId));
        res.json({ workflow });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:workflowId/runs',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: workflowIdParamSchema, query: listRunsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listRunsQuerySchema>;
        const page = await store.listRuns({
          tenantId: actor.tenantId,
          workflowId: String(req.params.workflowId),
          status: q.status as WorkflowRunStatus | undefined,
          limit: q.limit,
          cursor: q.cursor,
        });
        res.json(page);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:workflowId/runs',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: workflowIdParamSchema, body: startRunBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof startRunBodySchema>;
        const idemKey = req.header('idempotency-key') ?? '';
        const detail = await executor.startRun(actor, {
          workflowId: String(req.params.workflowId),
          versionId: body.versionId,
          idempotencyKey: idemKey,
          inputJson: body.input ?? {},
          triggerType: (body.triggerType ?? 'manual') as WorkflowTriggerType,
          triggerEventId: body.triggerEventId ?? null,
          budgetUsdCap: body.budgetUsdCap ?? null,
          maxDurationMs: body.maxDurationMs,
        });
        res.status(detail.replayed ? 200 : 201).json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
