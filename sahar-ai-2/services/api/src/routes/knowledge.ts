import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  KnowledgeDocumentStatus,
  KnowledgeIngestionJobStatus,
  PlatformRole,
} from '@sahar-ai/contracts';
import { resolveTenantScope } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import type {
  KnowledgeActorContext,
  KnowledgeEngineBundle,
} from '../services/knowledge/index.js';

const kbIdParamSchema = z.object({ kbId: z.string().uuid() });
const docIdParamSchema = z.object({ docId: z.string().uuid() });
const jobIdParamSchema = z.object({ jobId: z.string().uuid() });
const membershipParamSchema = z.object({
  kbId: z.string().uuid(),
  membershipId: z.string().uuid(),
});

const visibilitySchema = z.enum(['private', 'team', 'tenant', 'role_restricted']);
const docStatusSchema = z.enum([
  'uploaded',
  'scanning',
  'clean',
  'queued',
  'processing',
  'indexing',
  'indexed',
  'ready',
  'rejected',
  'quarantined',
  'failed',
  'archived',
]);
const jobStatusSchema = z.enum(['queued', 'running', 'completed', 'failed', 'cancelled']);

const createBaseBodySchema = z.object({
  slug: z.string().min(3).max(64),
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  visibility: visibilitySchema.optional(),
  allowedRoles: z.array(z.string().min(1).max(40)).max(20).optional(),
  chunkSizeTokens: z.number().int().min(128).max(2048).optional(),
  chunkOverlapTokens: z.number().int().min(0).max(2047).optional(),
  retentionDays: z.number().int().min(1).max(3650).nullable().optional(),
  embeddingModel: z.string().min(3).max(100).optional(),
});

const updateBaseBodySchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(1000).optional(),
  visibility: visibilitySchema.optional(),
  allowedRoles: z.array(z.string().min(1).max(40)).max(20).optional(),
  chunkSizeTokens: z.number().int().min(128).max(2048).optional(),
  chunkOverlapTokens: z.number().int().min(0).max(2047).optional(),
  retentionDays: z.number().int().min(1).max(3650).nullable().optional(),
});

const upsertMembershipBodySchema = z.object({
  subjectType: z.enum(['user', 'role']),
  subjectId: z.string().min(1).max(128),
  permissionLevel: z.enum(['reader', 'editor', 'manager']),
});

const registerDocBodySchema = z.object({
  attachmentId: z.string().uuid(),
  title: z.string().min(1).max(240).optional(),
  visibility: visibilitySchema.optional(),
  allowedRoles: z.array(z.string().min(1).max(40)).max(20).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const addVersionBodySchema = z.object({
  attachmentId: z.string().uuid(),
  metadata: z.record(z.unknown()).optional(),
});

const updateDocBodySchema = z.object({
  title: z.string().min(1).max(240).optional(),
  visibility: visibilitySchema.optional(),
  allowedRoles: z.array(z.string().min(1).max(40)).max(20).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const listBasesQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const listDocsQuerySchema = z.object({
  status: docStatusSchema.optional(),
  search: z.string().max(120).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const listChunksQuerySchema = z.object({
  versionId: z.string().uuid().optional(),
  injectionOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const listJobsQuerySchema = z.object({
  kbId: z.string().uuid().optional(),
  documentId: z.string().uuid().optional(),
  status: jobStatusSchema.optional(),
});

const retryJobBodySchema = z.object({
  processNow: z.boolean().optional(),
});

function buildActorContext(req: Request): KnowledgeActorContext {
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
 * Sub-Phase 6.2 — Knowledge Base Engine HTTP Router.
 * Mounts at `/api/v1/knowledge`.
 * Zero RAG 2.0 endpoints here (deferred to Sub-Phase 6.3).
 */
export function createKnowledgeRouter(deps: {
  knowledgeEngine: KnowledgeEngineBundle;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
  requireRole: (...roles: PlatformRole[]) => (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
  requireHumanOperator: (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
}): Router {
  const router = Router();
  const { knowledgeEngine } = deps;

  router.use(deps.requireAuth);

  // Enforce tenant scope validation & mandatory audit on SUPER_ADMIN cross-tenant overrides
  router.use(async (req, _res, next) => {
    try {
      const scope = resolveTenantScope(req);
      if (scope.isCrossTenantOverride) {
        const user = req.authUser!;
        await knowledgeEngine.audit.recordMandatoryAudit({
          actorUserId: user.id,
          actorRole: user.role,
          tenantId: scope.tenantId,
          eventType: 'authz.super_admin_tenant_override',
          resourceType: 'knowledge_api',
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

  // ---- Knowledge Bases ----

  router.get(
    '/bases',
    validateRequest({ query: listBasesQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const q = req.query as unknown as z.infer<typeof listBasesQuerySchema>;
        const bases = await knowledgeEngine.kbRegistry.listBases(actor, Boolean(q.includeArchived));
        res.json({ bases });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/bases',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'USER'),
    validateRequest({ body: createBaseBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const body = req.body as z.infer<typeof createBaseBodySchema>;
        const out = await knowledgeEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: 'kb:create',
          rawKey: req.header('idempotency-key'),
          payload: body,
          successStatusCode: 201,
          run: async () => {
            const base = await knowledgeEngine.kbRegistry.createBase(actor, body);
            return { base };
          },
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/bases/:kbId',
    validateRequest({ params: kbIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const detail = await knowledgeEngine.kbRegistry.getBaseDetail(actor, kbId);
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/bases/:kbId',
    deps.requireHumanOperator,
    validateRequest({ params: kbIdParamSchema, body: updateBaseBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const body = req.body as z.infer<typeof updateBaseBodySchema>;
        const base = await knowledgeEngine.kbRegistry.updateBase(actor, kbId, body);
        res.json({ base });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/bases/:kbId',
    deps.requireHumanOperator,
    validateRequest({ params: kbIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const base = await knowledgeEngine.kbRegistry.archiveBase(actor, kbId);
        res.json({ base });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/bases/:kbId/retention-sweep',
    deps.requireHumanOperator,
    validateRequest({ params: kbIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const result = await knowledgeEngine.documents.runRetentionSweep(actor, kbId);
        res.json({ result });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Memberships ----

  router.get(
    '/bases/:kbId/memberships',
    validateRequest({ params: kbIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const memberships = await knowledgeEngine.kbRegistry.listMemberships(actor, kbId);
        res.json({ memberships });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/bases/:kbId/memberships',
    deps.requireHumanOperator,
    validateRequest({ params: kbIdParamSchema, body: upsertMembershipBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const body = req.body as z.infer<typeof upsertMembershipBodySchema>;
        const membership = await knowledgeEngine.kbRegistry.upsertMembership(actor, kbId, body);
        res.json({ membership });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/bases/:kbId/memberships/:membershipId',
    deps.requireHumanOperator,
    validateRequest({ params: membershipParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId, membershipId } = req.params as { kbId: string; membershipId: string };
        await knowledgeEngine.kbRegistry.removeMembership(actor, kbId, membershipId);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Documents ----

  router.get(
    '/bases/:kbId/documents',
    validateRequest({ params: kbIdParamSchema, query: listDocsQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const q = req.query as unknown as z.infer<typeof listDocsQuerySchema>;
        const documents = await knowledgeEngine.documents.listDocuments(actor, kbId, {
          status: q.status as KnowledgeDocumentStatus | undefined,
          search: q.search,
          includeArchived: q.includeArchived,
        });
        res.json({ documents });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/bases/:kbId/documents',
    deps.requireHumanOperator,
    validateRequest({ params: kbIdParamSchema, body: registerDocBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { kbId } = req.params as { kbId: string };
        const body = req.body as z.infer<typeof registerDocBodySchema>;
        const rawKey = req.header('idempotency-key');
        const out = await knowledgeEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `doc:register:${kbId}`,
          rawKey,
          payload: { kbId, ...body },
          successStatusCode: 202,
          run: () =>
            knowledgeEngine.documents.registerDocument(actor, kbId, {
              ...body,
              idempotencyKey: knowledgeEngine.idempotency.normalizeKey(rawKey),
            }),
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/documents/:docId',
    validateRequest({ params: docIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const detail = await knowledgeEngine.documents.getDocumentDetail(actor, docId);
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/documents/:docId',
    deps.requireHumanOperator,
    validateRequest({ params: docIdParamSchema, body: updateDocBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const body = req.body as z.infer<typeof updateDocBodySchema>;
        const document = await knowledgeEngine.documents.updateDocumentMetadata(actor, docId, body);
        res.json({ document });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/documents/:docId',
    deps.requireHumanOperator,
    validateRequest({ params: docIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const document = await knowledgeEngine.documents.archiveDocument(actor, docId);
        res.json({ document });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/documents/:docId/versions',
    validateRequest({ params: docIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const versions = await knowledgeEngine.documents.listDocumentVersions(actor, docId);
        res.json({ versions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/documents/:docId/versions',
    deps.requireHumanOperator,
    validateRequest({ params: docIdParamSchema, body: addVersionBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const body = req.body as z.infer<typeof addVersionBodySchema>;
        const rawKey = req.header('idempotency-key');
        const out = await knowledgeEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `doc:version:${docId}`,
          rawKey,
          payload: { docId, ...body },
          successStatusCode: 202,
          run: () =>
            knowledgeEngine.documents.addDocumentVersion(actor, docId, {
              ...body,
              idempotencyKey: knowledgeEngine.idempotency.normalizeKey(rawKey),
            }),
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/documents/:docId/chunks',
    validateRequest({ params: docIdParamSchema, query: listChunksQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const q = req.query as unknown as z.infer<typeof listChunksQuerySchema>;
        const chunks = await knowledgeEngine.documents.listDocumentChunks(actor, docId, {
          versionId: q.versionId,
          injectionOnly: q.injectionOnly,
        });
        res.json({ chunks });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/documents/:docId/reindex',
    deps.requireHumanOperator,
    validateRequest({ params: docIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { docId } = req.params as { docId: string };
        const rawKey = req.header('idempotency-key');
        const out = await knowledgeEngine.idempotency.execute({
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          operation: `doc:reindex:${docId}`,
          rawKey,
          payload: { docId },
          successStatusCode: 202,
          run: () =>
            knowledgeEngine.documents.reindexDocument(
              actor,
              docId,
              knowledgeEngine.idempotency.normalizeKey(rawKey)
            ),
        });
        if (out.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.status(out.statusCode).json(out.body);
      } catch (err) {
        next(err);
      }
    }
  );

  // ---- Ingestion Jobs ----

  router.get(
    '/jobs',
    validateRequest({ query: listJobsQuerySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const q = req.query as unknown as z.infer<typeof listJobsQuerySchema>;
        const jobs = await knowledgeEngine.ingestion.listJobs(actor, {
          kbId: q.kbId,
          documentId: q.documentId,
          status: q.status as KnowledgeIngestionJobStatus | undefined,
        });
        res.json({ jobs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/jobs/:jobId',
    validateRequest({ params: jobIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { jobId } = req.params as { jobId: string };
        const job = await knowledgeEngine.ingestion.getJob(actor, jobId);
        res.json({ job });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/jobs/:jobId/process',
    deps.requireHumanOperator,
    validateRequest({ params: jobIdParamSchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { jobId } = req.params as { jobId: string };
        // Ensure actor holds editor access on the job's KB before executing
        const job = await knowledgeEngine.ingestion.getJob(actor, jobId);
        await knowledgeEngine.kbRegistry.requireAccess(actor, job.kbId, 'editor');
        const result = await knowledgeEngine.ingestion.processJob(
          actor.tenantId,
          jobId,
          actor.requestId
        );
        res.json({ result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/jobs/:jobId/retry',
    deps.requireHumanOperator,
    validateRequest({ params: jobIdParamSchema, body: retryJobBodySchema }),
    async (req, res, next) => {
      try {
        const actor = buildActorContext(req);
        const { jobId } = req.params as { jobId: string };
        const body = req.body as z.infer<typeof retryJobBodySchema>;
        const out = await knowledgeEngine.ingestion.retryJob(
          actor,
          jobId,
          Boolean(body.processNow)
        );
        res.json({ out });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
