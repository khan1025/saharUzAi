import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import type { PlatformRole, UserProfile } from '@sahar-ai/contracts';
import type { AppEnv } from '../config/env.js';
import type { DatabaseManager } from '../db/index.js';
import { users } from '../db/schema.js';
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError, ValidationError } from '../lib/errors.js';
import { recordAuditEvent } from '../lib/audit.js';

export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  /** True only for explicit human Firebase auth; agents/service tokens can never self-elevate. */
  isAgentActor?: boolean;
}

export interface TokenVerifier {
  isConfigured(): boolean;
  verifyIdToken(idToken: string): Promise<VerifiedIdentity>;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: UserProfile;
      authIdentity?: VerifiedIdentity;
    }
  }
}

export class FirebaseAdminTokenVerifier implements TokenVerifier {
  private readonly projectId: string;
  private app: App | null = null;

  constructor(projectId: string) {
    this.projectId = projectId;
  }

  public isConfigured(): boolean {
    return this.projectId.length > 0;
  }

  private getApp(): App {
    if (this.app) return this.app;
    const existing = getApps().find((a) => a.name === 'sahar-ai-2');
    if (existing) {
      this.app = existing;
      return existing;
    }
    this.app = initializeApp({ projectId: this.projectId }, 'sahar-ai-2');
    return this.app;
  }

  public async verifyIdToken(idToken: string): Promise<VerifiedIdentity> {
    if (!this.isConfigured()) {
      throw new UnauthorizedError('Firebase Authentication is not configured on this server');
    }
    const decoded = await getAuth(this.getApp()).verifyIdToken(idToken, true);
    return {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      displayName: typeof decoded.name === 'string' ? decoded.name : '',
      isAgentActor: false,
    };
  }
}

/**
 * Determine bootstrapped role strictly from server-side environment config.
 * - Requires emailVerified === true for email matching.
 * - Zero hardcoded administrator IDs, emails, or passwords.
 * - Never trusts client headers/body for roles.
 */
export function resolveBootstrappedRole(
  identity: VerifiedIdentity,
  env: Pick<AppEnv, 'superAdminEmails' | 'superAdminFirebaseUids'>
): PlatformRole {
  if (identity.isAgentActor) return 'USER';

  if (env.superAdminFirebaseUids.has(identity.uid)) {
    return 'SUPER_ADMIN';
  }

  if (identity.emailVerified && identity.email && env.superAdminEmails.has(identity.email.toLowerCase())) {
    return 'SUPER_ADMIN';
  }

  return 'USER';
}

export function getPermissionsForRole(role: PlatformRole): string[] {
  switch (role) {
    case 'SUPER_ADMIN':
      return [
        'chat.use',
        'admin.access',
        'admin.users.manage',
        'admin.audit.read',
        'ai.config.manage',
        'vault.manage',
        'mcp.manage',
        'skills.manage',
        'approvals.decide',
        'approvals.view',
        'analytics.read',
        'workflows.read',
        'workflows.write',
        'workflows.publish',
        'workflows.run',
        'knowledge.read',
        'knowledge.write',
        'knowledge.manage',
        'evaluations.read',
        'evaluations.run',
        'marketplace.read',
        'marketplace.install',
        'marketplace.publish',
      ];
    case 'ADMIN':
      return [
        'chat.use',
        'admin.access',
        'admin.audit.read',
        'approvals.decide',
        'approvals.view',
        'analytics.read',
        'workflows.read',
        'workflows.write',
        'workflows.publish',
        'workflows.run',
        'knowledge.read',
        'knowledge.write',
        'knowledge.manage',
        'evaluations.read',
        'evaluations.run',
        'marketplace.read',
        'marketplace.install',
      ];
    case 'ANALYST':
      return [
        'chat.use',
        'analytics.read',
        'workflows.read',
        'knowledge.read',
        'evaluations.read',
        'marketplace.read',
      ];
    case 'OPERATOR':
      return [
        'chat.use',
        'approvals.view',
        'workflows.read',
        'workflows.run',
        'knowledge.read',
        'knowledge.write',
        'marketplace.read',
      ];
    case 'USER':
    default:
      return ['chat.use'];
  }
}

const TENANT_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,64}$/;

export interface ResolvedTenantScope {
  tenantId: string;
  isCrossTenantOverride: boolean;
}

/**
 * Resolves tenant scope strictly from authenticated server-side identity.
 * - Fails closed (401) if authenticated user context is missing or inactive.
 * - Rejects malformed x-tenant-id headers (400).
 * - Rejects non-SUPER_ADMIN attempts to spoof another tenant via x-tenant-id (403).
 * - Allows explicit x-tenant-id override strictly for human SUPER_ADMIN callers
 *   and flags it so route/service handlers can audit cross-tenant access.
 */
export function resolveTenantScope(req: Request): ResolvedTenantScope {
  const user = req.authUser;
  if (!user || !user.isActive || !user.id?.trim()) {
    throw new UnauthorizedError('Authenticated user context is required for tenant resolution');
  }

  const ownTenantId = `user:${user.id}`;
  const rawHeader = req.headers['x-tenant-id'];
  const hasHeader = rawHeader !== undefined && rawHeader !== '';

  if (hasHeader && typeof rawHeader !== 'string') {
    throw new ValidationError('Invalid x-tenant-id header format');
  }

  const trimmedHeader = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  if (hasHeader && (!trimmedHeader || !TENANT_ID_PATTERN.test(trimmedHeader))) {
    throw new ValidationError('Invalid x-tenant-id header format');
  }

  if (user.role === 'SUPER_ADMIN' && !req.authIdentity?.isAgentActor) {
    if (trimmedHeader) {
      return {
        tenantId: trimmedHeader,
        isCrossTenantOverride: trimmedHeader !== ownTenantId && trimmedHeader !== 'default',
      };
    }
    return { tenantId: 'default', isCrossTenantOverride: false };
  }

  if (trimmedHeader && trimmedHeader !== ownTenantId) {
    throw new ForbiddenError('Cross-tenant header override is forbidden for this role');
  }

  return { tenantId: ownTenantId, isCrossTenantOverride: false };
}

export function createAuthMiddleware(deps: {
  env: AppEnv;
  dbManager: DatabaseManager | null;
  tokenVerifier: TokenVerifier;
}) {
  const { env, dbManager, tokenVerifier } = deps;

  const requireAuth = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (req.authUser && req.authIdentity) {
      next();
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      await recordAuditEvent(dbManager, {
        eventType: 'auth.missing_token',
        resourceType: 'api',
        resourceId: req.path,
        outcome: 'denied',
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      next(new UnauthorizedError('Missing Bearer authentication token'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token || token.length < 10) {
      next(new UnauthorizedError('Malformed authentication token'));
      return;
    }

    try {
      const identity = await tokenVerifier.verifyIdToken(token);
      if (!identity.uid) {
        next(new UnauthorizedError('Invalid token identity'));
        return;
      }

      const bootstrapRole = resolveBootstrappedRole(identity, env);
      let userProfile: UserProfile = {
        id: identity.uid,
        firebaseUid: identity.uid,
        email: identity.email,
        displayName: identity.displayName || identity.email,
        role: bootstrapRole,
        isActive: true,
      };

      // Sync with PostgreSQL via atomic upsert when configured & reachable
      if (dbManager && dbManager.isConfigured()) {
        try {
          const db = dbManager.getDb();
          const [existing] = await db
            .select()
            .from(users)
            .where(eq(users.firebaseUid, identity.uid))
            .limit(1);

          const effectiveRole: PlatformRole =
            bootstrapRole === 'SUPER_ADMIN'
              ? 'SUPER_ADMIN'
              : ((existing?.role as PlatformRole | undefined) ?? 'USER');

          const resolvedDisplayName =
            existing?.displayName && existing.displayName.trim().length > 0
              ? existing.displayName
              : identity.displayName || identity.email;

          const [saved] = await db
            .insert(users)
            .values({
              firebaseUid: identity.uid,
              email: identity.email,
              displayName: resolvedDisplayName,
              role: effectiveRole,
              isActive: true,
            })
            .onConflictDoUpdate({
              target: users.firebaseUid,
              set: {
                email: identity.email,
                displayName: resolvedDisplayName,
                role: effectiveRole,
                updatedAt: new Date(),
              },
            })
            .returning();

          if (saved) {
            if (!saved.isActive) {
              next(new ForbiddenError('User account is deactivated'));
              return;
            }
            userProfile = {
              id: saved.id,
              firebaseUid: saved.firebaseUid,
              email: saved.email,
              displayName: saved.displayName,
              role: saved.role as PlatformRole,
              isActive: saved.isActive,
            };
          }
        } catch {
          // Fail closed: never assume a user is active or retain stale access when DB is unreachable
          next(new ServiceUnavailableError('Authentication database temporarily unavailable'));
          return;
        }
      }

      req.authIdentity = identity;
      req.authUser = userProfile;
      next();
    } catch {
      await recordAuditEvent(dbManager, {
        eventType: 'auth.invalid_token',
        resourceType: 'api',
        resourceId: req.path,
        outcome: 'denied',
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      next(new UnauthorizedError('Invalid or expired authentication token'));
    }
  };

  /** Deny-by-default RBAC gate: rejects any user whose role is not explicitly listed. */
  const requireRole = (...allowedRoles: PlatformRole[]) => {
    const allowedSet = new Set<PlatformRole>(allowedRoles);
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      const user = req.authUser;
      if (!user || !user.isActive) {
        next(new UnauthorizedError());
        return;
      }
      if (!allowedSet.has(user.role)) {
        await recordAuditEvent(dbManager, {
          actorUserId: isUuid(user.id) ? user.id : null,
          actorRole: user.role,
          eventType: 'authz.denied',
          resourceType: 'route',
          resourceId: `${req.method} ${req.path}`,
          outcome: 'denied',
          ipAddress: req.ip,
          requestId: req.requestId,
          details: { requiredRoles: allowedRoles },
        });
        next(new ForbiddenError('Insufficient permissions for this resource'));
        return;
      }
      next();
    };
  };

  /** Hard block preventing AI/agent identities from altering permissions or policies. */
  const requireHumanOperator = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (req.authIdentity?.isAgentActor) {
      await recordAuditEvent(dbManager, {
        actorRole: req.authUser?.role ?? null,
        eventType: 'policy.agent_self_modification_blocked',
        resourceType: 'permission',
        resourceId: req.path,
        outcome: 'denied',
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      next(new ForbiddenError('AI agents are strictly forbidden from modifying permissions or policies'));
      return;
    }
    next();
  };

  return { requireAuth, requireRole, requireHumanOperator };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
