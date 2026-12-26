import {
  EVAL_ITEM_STATUSES,
  EVAL_RUN_STATUSES,
  EVAL_TARGET_TYPES,
  type EvalItemStatus,
  type EvalRunStatus,
  type EvalTargetType,
  type PlatformRole,
} from '@sahar-ai/contracts';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  MAX_EVAL_DATASET_ITEMS,
  type EvalActorContext,
  type EvaluationEngineBundle,
} from '../services/evaluations/index.js';

const uuidSchema = z.string().uuid();
const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9_-]*$/i, 'Slug must be alphanumeric with dashes/underscores.');

const thresholdRuleSchema = z.object({
  direction: z.enum(['higher_is_better', 'lower_is_better']),
  warnDelta: z.number().finite(),
  failDelta: z.number().finite(),
});

const thresholdsSchema = z.record(z.string(), thresholdRuleSchema);

const datasetItemSchema = z.object({
  input: z.record(z.string(), z.unknown()),
  expectedOutput: z.record(z.string(), z.unknown()).nullable().optional(),
  expectedCitationDocIds: z.array(uuidSchema).max(50).optional(),
  expectedChunkIds: z.array(uuidSchema).max(50).optional(),
  expectedInsufficientEvidence: z.boolean().optional(),
  language: z.enum(['uz', 'ru', 'en', 'multi']).optional(),
  category: z.string().max(80).nullable().optional(),
  tags: z.array(z.string().max(64)).max(20).optional(),
});

const listDatasetsQuerySchema = z.object({
  targetType: z.enum(EVAL_TARGET_TYPES).optional(),
  includeArchived: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(128).optional(),
});

const createDatasetBodySchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).nullable().optional(),
  targetType: z.enum(EVAL_TARGET_TYPES),
  notes: z.string().max(500).nullable().optional(),
  items: z.array(datasetItemSchema).min(1).max(MAX_EVAL_DATASET_ITEMS),
});

const importDatasetBodySchema = createDatasetBodySchema.extend({
  expectedSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .nullable()
    .optional(),
});

const newVersionBodySchema = z.object({
  notes: z.string().max(500).nullable().optional(),
  items: z.array(datasetItemSchema).min(1).max(MAX_EVAL_DATASET_ITEMS),
});

const datasetIdParamSchema = z.object({ datasetId: uuidSchema });
const runIdParamSchema = z.object({ runId: uuidSchema });
const baselineIdParamSchema = z.object({ baselineId: uuidSchema });

const getDatasetQuerySchema = z.object({
  includeItems: z.enum(['true', 'false']).optional(),
  versionId: uuidSchema.optional(),
});

const updateConfigBodySchema = z.object({
  defaultBudgetUsdCap: z.number().positive().max(1000).optional(),
  defaultTokenBudget: z.number().int().min(1000).max(10_000_000).optional(),
  maxConcurrency: z.number().int().min(1).max(5).optional(),
  itemTimeoutMs: z.number().int().min(1000).max(120_000).optional(),
  maxItemsPerRun: z.number().int().min(1).max(500).optional(),
  defaultTopK: z.number().int().min(1).max(20).optional(),
  llmJudgeAllowedByTenant: z.boolean().optional(),
  thresholds: thresholdsSchema.optional(),
});

const listRunsQuerySchema = z.object({
  datasetId: uuidSchema.optional(),
  status: z.enum(EVAL_RUN_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(128).optional(),
});

const createRunBodySchema = z.object({
  datasetId: uuidSchema,
  datasetVersionId: uuidSchema.optional(),
  targetType: z.enum(EVAL_TARGET_TYPES),
  targetConfig: z.record(z.string(), z.unknown()).optional(),
  baselineId: uuidSchema.optional(),
  baselineRunId: uuidSchema.optional(),
  judgeEnabled: z.boolean().optional(),
  judgeProvider: z.string().max(80).optional(),
  judgeModel: z.string().max(120).optional(),
  judgePromptVersion: z.string().max(64).optional(),
  budgetUsdCap: z.number().positive().max(1000),
  tokenBudget: z.number().int().min(1).max(10_000_000).optional(),
  concurrency: z.number().int().min(1).max(5).optional(),
  itemTimeoutMs: z.number().int().min(100).max(120_000).optional(),
  k: z.number().int().min(1).max(20).optional(),
});

const listResultsQuerySchema = z.object({
  status: z.enum(EVAL_ITEM_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(128).optional(),
});

const compareBodySchema = z.object({
  baselineRunId: uuidSchema,
  thresholds: thresholdsSchema.optional(),
});

const listBaselinesQuerySchema = z.object({
  datasetId: uuidSchema.optional(),
  targetType: z.enum(EVAL_TARGET_TYPES).optional(),
});

const createBaselineBodySchema = z.object({
  evalRunId: uuidSchema,
  name: z.string().trim().min(1).max(160),
  activate: z.boolean().optional(),
  thresholds: thresholdsSchema.optional(),
  notes: z.string().max(500).nullable().optional(),
});

function withRequestAbort(req: Request, res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => {
      res.off('close', onClose);
    },
  };
}

export function createEvaluationsRouter(deps: {
  evalEngine: EvaluationEngineBundle;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const router = Router();
  const { datasets, runner, audit } = deps.evalEngine;

  const resolveActor = async (req: Request): Promise<EvalActorContext> => {
    const scope = resolveTenantScope(req);
    const user = req.authUser!;
    if (scope.isCrossTenantOverride) {
      await audit.recordMandatoryAudit({
        actorUserId: user.id,
        actorRole: user.role,
        tenantId: scope.tenantId,
        eventType: 'authz.super_admin_tenant_override',
        resourceType: 'evaluations_api',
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

  // ---- Datasets ----

  router.get(
    '/datasets',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listDatasetsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listDatasetsQuerySchema>;
        const page = await datasets.listDatasets(actor, {
          targetType: q.targetType as EvalTargetType | undefined,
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
    '/datasets/import',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: importDatasetBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof importDatasetBodySchema>;
        const created = await datasets.importDataset(actor, body);
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/datasets',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: createDatasetBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof createDatasetBodySchema>;
        const created = await datasets.createDataset(actor, body);
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/datasets/:datasetId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: datasetIdParamSchema, query: getDatasetQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { datasetId } = req.params as { datasetId: string };
        const q = req.query as unknown as z.infer<typeof getDatasetQuerySchema>;
        const detail = await datasets.getDatasetDetail(actor, datasetId, {
          includeItems: q.includeItems === 'true',
          versionId: q.versionId,
        });
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/datasets/:datasetId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: datasetIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { datasetId } = req.params as { datasetId: string };
        const dataset = await datasets.archiveDataset(actor, datasetId);
        res.json({ dataset });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/datasets/:datasetId/versions',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: datasetIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { datasetId } = req.params as { datasetId: string };
        const versions = await datasets.listVersions(actor, datasetId);
        res.json({ versions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/datasets/:datasetId/versions',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: datasetIdParamSchema, body: newVersionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { datasetId } = req.params as { datasetId: string };
        const body = req.body as z.infer<typeof newVersionBodySchema>;
        const created = await datasets.createNewVersion(actor, datasetId, body);
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/datasets/:datasetId/export',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: datasetIdParamSchema, query: getDatasetQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { datasetId } = req.params as { datasetId: string };
        const q = req.query as unknown as z.infer<typeof getDatasetQuerySchema>;
        const bundle = await datasets.exportDataset(actor, datasetId, q.versionId);
        res.json(bundle);
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Config ----

  router.get(
    '/config',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const config = await runner.getConfig(actor);
        res.json({ config });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/config',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: updateConfigBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof updateConfigBodySchema>;
        const config = await runner.updateConfig(actor, body);
        res.json({ config });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Runs & Results ----

  router.get(
    '/runs',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listRunsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listRunsQuerySchema>;
        const page = await runner.listRuns(actor, {
          datasetId: q.datasetId,
          status: q.status as EvalRunStatus | undefined,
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
    '/runs',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: createRunBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      const { signal, cleanup } = withRequestAbort(req, res);
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof createRunBodySchema>;
        const out = await runner.createAndExecuteRun(actor, {
          ...body,
          idempotencyKey: req.header('idempotency-key'),
          signal,
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(202).json({ run: out.run, comparison: out.comparison });
      } catch (err) {
        next(err);
      } finally {
        cleanup();
      }
    }
  );

  router.get(
    '/runs/:runId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { runId } = req.params as { runId: string };
        const run = await runner.getRun(actor, runId);
        res.json({ run });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/runs/:runId/results',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: runIdParamSchema, query: listResultsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { runId } = req.params as { runId: string };
        const q = req.query as unknown as z.infer<typeof listResultsQuerySchema>;
        const page = await runner.listResults(actor, runId, {
          status: q.status as EvalItemStatus | undefined,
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
    '/runs/:runId/compare',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: runIdParamSchema, body: compareBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { runId } = req.params as { runId: string };
        const body = req.body as z.infer<typeof compareBodySchema>;
        const comparison = await runner.compareRuns(
          actor,
          runId,
          body.baselineRunId,
          body.thresholds
        );
        res.json(comparison);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/runs/:runId/report',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { runId } = req.params as { runId: string };
        const report = await runner.getRunReport(actor, runId);
        res.json(report);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/runs/:runId/cancel',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: runIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { runId } = req.params as { runId: string };
        const run = await runner.cancelRun(actor, runId);
        res.json({ run });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Human-Approved Baselines ----

  router.get(
    '/baselines',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listBaselinesQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const q = req.query as unknown as z.infer<typeof listBaselinesQuerySchema>;
        const baselines = await runner.listBaselines(actor, {
          datasetId: q.datasetId,
          targetType: q.targetType as EvalTargetType | undefined,
        });
        res.json({ baselines });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/baselines',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ body: createBaselineBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const body = req.body as z.infer<typeof createBaselineBodySchema>;
        const baseline = await runner.createBaseline(actor, body);
        res.status(201).json({ baseline });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/baselines/:baselineId/activate',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: baselineIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = await resolveActor(req);
        const { baselineId } = req.params as { baselineId: string };
        const baseline = await runner.activateBaseline(actor, baselineId);
        res.json({ baseline });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
