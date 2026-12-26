import { Router } from 'express';
import type { AuthMeResponse } from '@sahar-ai/contracts';
import type { DatabaseManager } from '../db/index.js';
import { recordAuditEvent } from '../lib/audit.js';
import { getPermissionsForRole } from '../middleware/auth.js';

export function createAuthRouter(deps: {
  dbManager: DatabaseManager;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();

  router.get('/me', deps.requireAuth, (req, res) => {
    const user = req.authUser!;
    const response: AuthMeResponse = {
      user,
      permissions: getPermissionsForRole(user.role),
      isSuperAdmin: user.role === 'SUPER_ADMIN',
    };
    res.json(response);
  });

  router.post('/logout', deps.requireAuth, async (req, res) => {
    const user = req.authUser!;
    await recordAuditEvent(deps.dbManager, {
      actorUserId: /^[0-9a-f-]{36}$/i.test(user.id) ? user.id : null,
      actorRole: user.role,
      eventType: 'auth.logout',
      resourceType: 'session',
      resourceId: user.firebaseUid,
      outcome: 'allowed',
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ success: true });
  });

  return router;
}
