import { Router, type Request } from 'express';
import { z } from 'zod';
import { validateRequest } from '../middleware/validate.js';
import { resolveTenantScope } from '../middleware/auth.js';
import type { AgentEngineBundle } from '../services/agents/index.js';
import type { AgentPlanStep } from '@sahar-ai/contracts';

const defIdParam = z.object({ definitionId: z.string().uuid() });
const runIdParam = z.object({ runId: z.string().uuid() });
const approvalIdParam = z.object({ approvalId: z.string().uuid() });
const scheduleIdParam = z.object({ scheduleId: z.string().uuid() });

const budgetSchema = z
  .object({
    maxSteps: z.number().int().min(1).max(50).optional(),
    maxDurationMs: z.number().int().min(1000).max(600_000).optional(),
    maxInputTokens: z.number().int().min(100).max(1_000_000).optional(),
    maxOutputTokens: z.number().int().min(100).max(200_000).optional(),
    maxTotalTokens: z.number().int().min(200).max(1_200_000).optional(),
    maxCostUsd: z.number().min(0).max(100).optional(),
    maxSubAgents: z.number().int().min(0).max(10).optional(),
    maxDelegationDepth: z.number().int().min(0).max(5).optional(),
    maxRetriesPerIdempotentStep: z.number().int().min(0).max(5).optional(),
    requireVerifiedPricingForAutoRun: z.boolean().optional(),
  })
  .optional();

const sandboxSchema = z
  .object({
    allowShell: z.boolean().optional(),
    allowFilesystem: z.boolean().optional(),
    allowUnrestrictedNetwork: z.boolean().optional(),
    allowMemoryRead: z.boolean().optional(),
    allowMemoryWriteProposal: z.boolean().optional(),
    allowSubAgentDelegation: z.boolean().optional(),
  })
  .optional();

const createDefinitionSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(64).optional(),
  baseBlueprintSlug: z
    .enum([
      'sahar_master',
      'research',
      'business',
      'sales',
      'finance',
      'inventory',
      'marketing',
      'coding',
      'document',
      'security',
      'personal_assistant',
    ])
    .nullable()
    .optional(),
  description: z.string().max(1000).optional(),
  systemPrompt: z.string().max(8000).optional(),
  defaultProviderSlug: z.string().max(64).nullable().optional(),
  defaultModelId: z.string().max(128).nullable().optional(),
  allowedMcpToolNames: z.array(z.string().min(1).max(128)).max(64).optional(),
  allowedDelegateSlugs: z.array(z.string().min(1).max(64)).max(24).optional(),
  sandboxPolicy: sandboxSchema,
  budgets: budgetSchema,
});

const updateDefinitionSchema = createDefinitionSchema.partial().extend({
  requiresApprovalForWrites: z.boolean().optional(),
  allowMcpTools: z.boolean().optional(),
  autoExecutionEnabled: z.boolean().optional(),
  isEnabled: z.boolean().optional(),
});

const planStepSchema = z.object({
  stepId: z.string().min(1).max(64),
  order: z.number().int().min(0).max(50),
  title: z.string().min(1).max(200),
  description: z.string().max(1000).default(''),
  type: z.enum([
    'llm_reasoning',
    'memory_recall',
    'mcp_tool',
    'sub_agent',
    'approval_gate',
    'synthesis',
  ]),
  dependsOn: z.array(z.string()).max(20).default([]),
  riskLevel: z.enum(['low', 'medium', 'high', 'critical']).default('low'),
  idempotent: z.boolean().default(true),
  requiresApproval: z.boolean().default(false),
  serverId: z.string().uuid().optional(),
  toolId: z.string().uuid().optional(),
  toolQualifiedName: z.string().max(160).optional(),
  toolArgs: z.record(z.unknown()).optional(),
  delegateAgentSlug: z.string().max(64).optional(),
  delegateGoal: z.string().max(2000).optional(),
  prompt: z.string().max(4000).optional(),
  timeoutMs: z.number().int().min(1000).max(600_000).default(30_000),
  maxRetries: z.number().int().min(0).max(5).default(0),
});

const startRunSchema = z.object({
  goal: z.string().min(3).max(4000),
  agentSlug: z.string().min(2).max(64).optional(),
  agentDefinitionId: z.string().uuid().nullable().optional(),
  conversationId: z.string().uuid().nullable().optional(),
  idempotencyKey: z.string().min(4).max(128).optional(),
  providedSteps: z.array(planStepSchema).max(50).optional(),
  budgetOverrides: budgetSchema,
  isAutoRun: z.boolean().optional(),
});

const resumeRunSchema = z.object({
  approvalId: z.string().uuid().nullable().optional(),
  mcpApprovalId: z.string().uuid().nullable().optional(),
});

const decideApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  decisionNote: z.string().max(500).optional(),
});

const createScheduleSchema = z.object({
  name: z.string().min(2).max(120),
  agentDefinitionId: z.string().uuid().nullable().optional(),
  cronExpression: z.string().min(3).max(64),
  timezone: z.string().min(1).max(64).optional(),
  goal: z.string().min(3).max(4000),
  overlapPolicy: z.enum(['skip', 'queue']).optional(),
  maxConcurrentRuns: z.number().int().min(1).max(10).optional(),
});

const toggleScheduleSchema = z.object({
  isEnabled: z.boolean(),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'expired']).optional(),
});

function resolveTenantId(req: Request): string {
  return resolveTenantScope(req).tenantId;
}

export function createAgentsRouter(deps: {
  agentEngine: AgentEngineBundle;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const { agentEngine } = deps;
  const router = Router();

  router.use(deps.requireAuth);
  router.use(async (req, _res, next) => {
    try {
      const scope = resolveTenantScope(req);
      if (scope.isCrossTenantOverride && req.authUser) {
        await agentEngine.auditService.recordMandatoryAudit({
          actorUserId: req.authUser.id,
          actorRole: req.authUser.role,
          tenantId: scope.tenantId,
          eventType: 'authz.super_admin_tenant_override',
          resourceType: 'agent_route',
          resourceId: `${req.method} ${req.path}`,
          outcome: 'allowed',
          requestId: req.requestId,
          details: { targetTenantId: scope.tenantId },
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // Aggregate status & observability metadata
  router.get(
    '/health',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const status = await agentEngine.runtime.buildStatus(tenantId);
        res.json(status);
      } catch (err) {
        next(err);
      }
    }
  );

  // Seeded blueprint definitions (read-only)
  router.get('/blueprints', (_req, res) => {
    res.json({ blueprints: agentEngine.registry.listBlueprints() });
  });

  // ── Agent Builder & Configuration Registry ───────────────────────────────
  router.get(
    '/definitions',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const definitions = await agentEngine.registry.listDefinitions(tenantId);
        res.json({ definitions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/definitions',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: createDefinitionSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const definition = await agentEngine.registry.createDefinition({
          tenantId,
          ...req.body,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.status(201).json({ definition });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/definitions/:definitionId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: defIdParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const [definition, versions] = await Promise.all([
          agentEngine.registry.getDefinition(req.params.definitionId!, tenantId),
          agentEngine.registry.listVersions(req.params.definitionId!, tenantId),
        ]);
        res.json({ definition, versions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/definitions/:definitionId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: defIdParam, body: updateDefinitionSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const definition = await agentEngine.registry.updateDefinition(
          req.params.definitionId!,
          tenantId,
          {
            ...req.body,
            actorUserId: req.authUser!.id,
            actorRole: req.authUser!.role,
            requestId: req.requestId,
          }
        );
        res.json({ definition });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Agent Runs, Checkpoints, Events & Recovery ───────────────────────────
  router.get(
    '/runs',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const runs = await agentEngine.checkpoints.listRuns(
          tenantId,
          req.query.limit ? Number(req.query.limit) : 50
        );
        res.json({ runs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ body: startRunSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const run = await agentEngine.runtime.startRun({
          actor: {
            userId: req.authUser!.id,
            role: req.authUser!.role,
            tenantId,
            isAgentActor: Boolean(req.authIdentity?.isAgentActor),
            requestId: req.requestId,
          },
          goal: req.body.goal,
          agentSlug: req.body.agentSlug,
          agentDefinitionId: req.body.agentDefinitionId,
          conversationId: req.body.conversationId,
          idempotencyKey: req.body.idempotencyKey,
          providedSteps: req.body.providedSteps as AgentPlanStep[] | undefined,
          budgetOverrides: req.body.budgetOverrides,
          isAutoRun: req.body.isAutoRun,
        });
        res.status(201).json({ run });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/runs/:runId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    validateRequest({ params: runIdParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const run = await agentEngine.checkpoints.getRun(req.params.runId!, tenantId);
        const [steps, checkpoints, events] = await Promise.all([
          agentEngine.checkpoints.listSteps(run.id, tenantId),
          agentEngine.checkpoints.listCheckpoints(run.id, tenantId),
          agentEngine.auditService.listRunEvents(run.id, tenantId),
        ]);
        res.json({ run, steps, checkpoints, events });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/resume',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: runIdParam, body: resumeRunSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const run = await agentEngine.runtime.resumeRun({
          runId: req.params.runId!,
          actor: {
            userId: req.authUser!.id,
            role: req.authUser!.role,
            tenantId,
            isAgentActor: Boolean(req.authIdentity?.isAgentActor),
            requestId: req.requestId,
          },
          approvalId: req.body.approvalId,
          mcpApprovalId: req.body.mcpApprovalId,
        });
        res.json({ run });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/cancel',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ params: runIdParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const run = await agentEngine.runtime.requestCancel(req.params.runId!, {
          userId: req.authUser!.id,
          role: req.authUser!.role,
          tenantId,
          isAgentActor: Boolean(req.authIdentity?.isAgentActor),
          requestId: req.requestId,
        });
        res.json({ run });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/recover',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const recovered = await agentEngine.runtime.recoverOrphanedRuns({
          userId: req.authUser!.id,
          role: req.authUser!.role,
          tenantId,
          isAgentActor: false,
          requestId: req.requestId,
        });
        res.json({ recoveredCount: recovered.length, runs: recovered });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Human-Only Approvals ─────────────────────────────────────────────────
  router.get(
    '/approvals',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const approvals = await agentEngine.approvals.listApprovals({
          tenantId,
          status: req.query.status as 'pending' | 'approved' | 'rejected' | 'expired' | undefined,
          limit: req.query.limit ? Number(req.query.limit) : 50,
        });
        res.json({ approvals });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/approvals/:approvalId/decide',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: approvalIdParam, body: decideApprovalSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const approval = await agentEngine.approvals.decideApproval({
          approvalId: req.params.approvalId!,
          tenantId,
          decision: req.body.decision,
          decisionNote: req.body.decisionNote,
          decidedByUserId: req.authUser!.id,
          decidedByRole: req.authUser!.role,
          isAgentActor: Boolean(req.authIdentity?.isAgentActor),
          requestId: req.requestId,
        });
        res.json({ approval });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Scheduled Tasks (Safe defaults: disabled, requiresApproval=true) ─────
  router.get(
    '/schedules',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'ANALYST'),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const schedules = await agentEngine.scheduler.listSchedules(tenantId);
        res.json({ schedules });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/schedules',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: createScheduleSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const schedule = await agentEngine.scheduler.createSchedule({
          tenantId,
          ownerId: req.authUser!.id,
          ownerRole: req.authUser!.role,
          ...req.body,
          requestId: req.requestId,
        });
        res.status(201).json({ schedule });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/schedules/:scheduleId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: scheduleIdParam, body: toggleScheduleSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const schedule = await agentEngine.scheduler.setScheduleEnabled(
          req.params.scheduleId!,
          tenantId,
          req.body.isEnabled,
          {
            userId: req.authUser!.id,
            role: req.authUser!.role,
            requestId: req.requestId,
          }
        );
        res.json({ schedule });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Observability, Audit Events & Usage/Budget Ledger ────────────────────
  router.get(
    '/events',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const events = await agentEngine.auditService.listTenantRecentEvents(
          tenantId,
          req.query.limit ? Number(req.query.limit) : 100
        );
        res.json({ events });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/usage',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const [entries, dailySpendUsd] = await Promise.all([
          agentEngine.budgetManager.listUsage(
            tenantId,
            req.query.limit ? Number(req.query.limit) : 100
          ),
          agentEngine.budgetManager.getTenantDailySpendUsd(tenantId),
        ]);
        res.json({ dailySpendUsd, entries });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
