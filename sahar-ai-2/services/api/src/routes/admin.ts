import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PHASE_0_CORE_MODULES, type ModuleStatusDto } from '@sahar-ai/contracts';
import type { AppEnv } from '../config/env.js';
import type { DatabaseManager } from '../db/index.js';
import { auditLogs, users } from '../db/schema.js';
import { recordAuditEvent } from '../lib/audit.js';
import { ConflictError, NotFoundError, ServiceUnavailableError } from '../lib/errors.js';
import { validateRequest } from '../middleware/validate.js';

const MODULE_PHASE_MAP: Record<string, number> = {
  universal_ai_chat: 3,
  ai_provider_manager: 2,
  model_router: 2,
  secure_api_key_vault: 2,
  universal_mcp_client: 4,
  skills_manager: 5,
  agent_orchestration_engine: 6,
  approval_and_permission_engine: 6,
  gemini_live_voice: 7,
  elevenlabs_voice: 7,
  long_term_memory: 3,
  knowledge_base_rag: 9,
  internet_research: 9,
  document_intelligence: 9,
  sahar_uz_integration_adapter: 8,
  usage_and_cost_analytics: 10,
  automation_studio: 10,
  security_and_audit_center: 1,
};

const roleUpdateParamsSchema = z.object({
  id: z.string().uuid(),
});

const roleUpdateBodySchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR', 'USER']),
});

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export function createAdminRouter(deps: {
  env: AppEnv;
  dbManager: DatabaseManager;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const router = Router();

  // Deny-by-default: EVERY admin route requires verified human SUPER_ADMIN
  router.use(deps.requireAuth, deps.requireHumanOperator, deps.requireRole('SUPER_ADMIN'));

  router.get('/overview', async (_req, res) => {
    const pgHealth = await deps.dbManager.checkHealth();
    const readyModules = new Set([
      'security_and_audit_center',
      'ai_provider_manager',
      'model_router',
      'secure_api_key_vault',
      'universal_ai_chat',
      'long_term_memory',
      'universal_mcp_client',
      'agent_orchestration_engine',
      'approval_and_permission_engine',
    ]);
    const modules: ModuleStatusDto[] = PHASE_0_CORE_MODULES.map((key) => ({
      key,
      phase: MODULE_PHASE_MAP[key] ?? 2,
      status: readyModules.has(key) ? 'foundation_ready' : 'not_implemented',
      requiresSuperAdmin: [
        'ai_provider_manager',
        'secure_api_key_vault',
        'universal_mcp_client',
        'skills_manager',
        'security_and_audit_center',
      ].includes(key),
    }));

    res.json({
      phase: 6,
      databaseConnected: pgHealth.ok,
      pgvectorReady: pgHealth.pgvector,
      saharUzWritesEnabled: deps.env.saharUzWritesEnabled,
      mcpStdioAllowed: deps.env.mcpAllowStdio,
      modules,
    });
  });

  router.get('/users', async (_req, res, next) => {
    try {
      const rows = await deps.dbManager
        .getDb()
        .select({
          id: users.id,
          firebaseUid: users.firebaseUid,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(100);

      res.json({ users: rows });
    } catch {
      next(new ServiceUnavailableError('PostgreSQL is not reachable'));
    }
  });

  router.patch(
    '/users/:id/role',
    validateRequest({ params: roleUpdateParamsSchema, body: roleUpdateBodySchema }),
    async (req, res, next) => {
      try {
        const targetId = req.params.id!;
        const nextRole = req.body.role as 'SUPER_ADMIN' | 'ADMIN' | 'ANALYST' | 'OPERATOR' | 'USER';

        const updated = await deps.dbManager.withTransaction(async (tx) => {
          const [target] = await tx
            .select()
            .from(users)
            .where(eq(users.id, targetId))
            .for('update')
            .limit(1);

          if (!target) {
            throw new NotFoundError('User not found');
          }

          if (target.role === 'SUPER_ADMIN' && nextRole !== 'SUPER_ADMIN') {
            const isEnvBootstrapped =
              deps.env.superAdminFirebaseUids.has(target.firebaseUid) ||
              (target.email && deps.env.superAdminEmails.has(target.email.toLowerCase()));
            if (isEnvBootstrapped) {
              throw new ConflictError(
                'Cannot demote an environment-bootstrapped SUPER_ADMIN. Remove the user from SUPER_ADMIN_EMAILS / SUPER_ADMIN_FIREBASE_UIDS first.'
              );
            }

            // Lock all SUPER_ADMIN rows so concurrent demotions serialize cleanly
            const superAdmins = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.role, 'SUPER_ADMIN'))
              .for('update');
            if (superAdmins.length <= 1) {
              throw new ConflictError('Cannot demote the last SUPER_ADMIN');
            }
          }

          const [saved] = await tx
            .update(users)
            .set({ role: nextRole, updatedAt: new Date() })
            .where(eq(users.id, targetId))
            .returning({
              id: users.id,
              email: users.email,
              role: users.role,
              updatedAt: users.updatedAt,
            });
          return saved;
        });

        await recordAuditEvent(deps.dbManager, {
          actorUserId: /^[0-9a-f-]{36}$/i.test(req.authUser!.id) ? req.authUser!.id : null,
          actorRole: req.authUser!.role,
          eventType: 'admin.user_role_updated',
          resourceType: 'user',
          resourceId: targetId,
          outcome: 'allowed',
          ipAddress: req.ip,
          requestId: req.requestId,
          details: { nextRole },
        });

        res.json({ user: updated });
      } catch (err) {
        if (err instanceof NotFoundError || err instanceof ConflictError) {
          next(err);
          return;
        }
        next(new ServiceUnavailableError('Unable to update user role (database unavailable)'));
      }
    }
  );

  router.get(
    '/audit-logs',
    validateRequest({ query: auditQuerySchema }),
    async (req, res, next) => {
      try {
        const limit = Number(req.query.limit ?? 25);
        const rows = await deps.dbManager
          .getDb()
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(limit);
        res.json({ logs: rows });
      } catch {
        next(new ServiceUnavailableError('PostgreSQL is not reachable'));
      }
    }
  );

  router.get('/policies/ai-config', (_req, res) => {
    res.json({
      phase: 6,
      status: 'phase6_active',
      note: 'Manage AI providers, Vault keys, Model Router, and usage analytics via /api/v1/providers.',
      secretsExposed: false,
      saharUzWritesEnabled: deps.env.saharUzWritesEnabled,
      mcpStdioAllowed: deps.env.mcpAllowStdio,
      aiCanModifyOwnPermissions: false,
    });
  });

  return router;
}
