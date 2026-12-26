import { Router, type Request } from 'express';
import { z } from 'zod';
import { validateRequest } from '../middleware/validate.js';
import { resolveTenantScope } from '../middleware/auth.js';
import type { McpEngineBundle } from '../services/mcp/index.js';
import { ForbiddenError } from '../lib/errors.js';

const uuidParam = z.object({ serverId: z.string().uuid() });
const toolParam = z.object({ serverId: z.string().uuid(), toolId: z.string().uuid() });
const approvalParam = z.object({ approvalId: z.string().uuid() });
const executionParam = z.object({ executionId: z.string().uuid() });
const credParam = z.object({ serverId: z.string().uuid(), credentialId: z.string().uuid() });

const createServerSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(64).optional(),
  description: z.string().max(1000).optional(),
  transport: z.enum(['streamable_http', 'stdio', 'legacy_sse']),
  endpointUrl: z.string().url().max(1024).nullable().optional(),
  stdioCommand: z.string().max(256).nullable().optional(),
  stdioArgs: z.array(z.string().max(512)).max(32).optional(),
  allowedHosts: z.array(z.string().min(1).max(253)).max(32).optional(),
  transportConfig: z.record(z.unknown()).optional(),
  maxConcurrency: z.number().int().min(1).max(50).optional(),
  timeoutMs: z.number().int().min(500).max(60000).optional(),
  rateLimitRpm: z.number().int().min(1).max(600).optional(),
});

const updateServerSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(1000).optional(),
  endpointUrl: z.string().url().max(1024).nullable().optional(),
  stdioCommand: z.string().max(256).nullable().optional(),
  stdioArgs: z.array(z.string().max(512)).max(32).optional(),
  allowedHosts: z.array(z.string().min(1).max(253)).max(32).optional(),
  transportConfig: z.record(z.unknown()).optional(),
  isEnabled: z.boolean().optional(),
  externalExecutionApproved: z.boolean().optional(),
  maxConcurrency: z.number().int().min(1).max(50).optional(),
  timeoutMs: z.number().int().min(500).max(60000).optional(),
  rateLimitRpm: z.number().int().min(1).max(600).optional(),
});

const upsertCredentialSchema = z.object({
  label: z.string().min(1).max(64),
  authType: z.enum(['bearer_token', 'api_key_header', 'basic_auth', 'custom_header', 'stdio_env']),
  headerName: z.string().max(64).nullable().optional(),
  envVarName: z.string().max(64).nullable().optional(),
  secretValue: z.string().min(1).max(8192),
});

const updateToolPolicySchema = z.object({
  permissionMode: z.enum(['deny', 'read_only_auto', 'require_approval', 'super_admin_only']).optional(),
  riskLevel: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  requiresHumanApproval: z.boolean().optional(),
  rateLimitRpm: z.number().int().min(1).max(600).optional(),
  timeoutMs: z.number().int().min(500).max(60000).optional(),
  maxOutputBytes: z.number().int().min(1024).max(2_097_152).optional(),
  isEnabled: z.boolean().optional(),
});

const upsertPermissionSchema = z.object({
  subjectType: z.enum(['role', 'user', 'tenant']),
  subjectId: z.string().min(1).max(128),
  canRead: z.boolean(),
  canWrite: z.boolean(),
  decision: z.enum(['allow', 'deny', 'require_approval']),
  rateLimitRpmOverride: z.number().int().min(1).max(600).nullable().optional(),
});

const executeToolSchema = z.object({
  args: z.record(z.unknown()).default({}),
  approvalId: z.string().uuid().nullable().optional(),
  conversationId: z.string().uuid().nullable().optional(),
});

const requestApprovalSchema = z.object({
  args: z.record(z.unknown()).default({}),
  reason: z.string().max(500).optional(),
  conversationId: z.string().uuid().nullable().optional(),
});

const decideApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  decisionNote: z.string().max(500).optional(),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'expired']).optional(),
  serverId: z.string().uuid().optional(),
});

/**
 * Resolves tenant scope strictly from authenticated identity.
 * Rejects malformed or unauthorized cross-tenant x-tenant-id headers fail-closed.
 */
function resolveTenantId(req: Request): string {
  return resolveTenantScope(req).tenantId;
}

export function createMcpRouter(deps: {
  mcpEngine: McpEngineBundle;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
  requireRole: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireRole'];
  requireHumanOperator: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireHumanOperator'];
}) {
  const { mcpEngine } = deps;
  const router = Router();

  // Every MCP endpoint requires verified authentication
  router.use(deps.requireAuth);

  // Enforce tenant scope validation and fail-closed cross-tenant override auditing
  router.use(async (req, _res, next) => {
    try {
      const scope = resolveTenantScope(req);
      if (scope.isCrossTenantOverride && req.authUser) {
        await mcpEngine.auditService.recordMandatoryAudit({
          actorUserId: req.authUser.id,
          actorRole: req.authUser.role,
          tenantId: scope.tenantId,
          eventType: 'authz.super_admin_tenant_override',
          resourceType: 'mcp_route',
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

  // Aggregate MCP Engine Health & Status (SUPER_ADMIN / ADMIN)
  router.get(
    '/health',
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const [servers, allTools, pendingApprovals] = await Promise.all([
          mcpEngine.serverRegistry.listServers(tenantId),
          mcpEngine.toolRegistry.listAllTools(),
          mcpEngine.permissions.listApprovals({ tenantId, status: 'pending', limit: 200 }),
        ]);
        const serverIds = new Set(servers.map((s) => s.id));
        const tenantToolsCount = allTools.filter((t) => serverIds.has(t.serverId)).length;
        const status = mcpEngine.healthMonitor.buildEngineStatus({
          runtime: mcpEngine.runtime,
          servers,
          totalTools: tenantToolsCount,
          pendingApprovals: pendingApprovals.length,
          storageMode: mcpEngine.serverRegistry.getStorageMode(),
        });
        res.json(status);
      } catch (err) {
        next(err);
      }
    }
  );

  // Safe tool descriptors for provider/conversation context (zero secrets/URLs)
  router.get('/context/tools', async (req, res, next) => {
    try {
      const tenantId = resolveTenantId(req);
      const descriptors = await mcpEngine.contextBridge.getAuthorizedToolDescriptors({
        userId: req.authUser!.id,
        role: req.authUser!.role,
        tenantId,
        isAgentActor: Boolean(req.authIdentity?.isAgentActor),
      });
      res.json({
        externalExecutionEnabled: mcpEngine.runtime.isExternalExecutionEnabled(),
        tools: descriptors,
        providerTools: mcpEngine.contextBridge.toProviderToolDefinitions(descriptors),
      });
    } catch (err) {
      next(err);
    }
  });

  // ── Server Registry (SUPER_ADMIN mutations, human-only) ──────────────────
  router.get('/servers', deps.requireRole('SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
    try {
      const tenantId = resolveTenantId(req);
      const servers = await mcpEngine.serverRegistry.listServers(tenantId);
      const enriched = await Promise.all(
        servers.map(async (s) => {
          const [tools, creds] = await Promise.all([
            mcpEngine.toolRegistry.listToolsForServer(s.id),
            mcpEngine.credentials.listCredentialReferences(s.id, tenantId),
          ]);
          return {
            ...s,
            runtimeState: mcpEngine.runtime.getState(s.id),
            discoveredToolsCount: tools.length,
            enabledToolsCount: tools.filter((t) => t.isEnabled).length,
            credentialsCount: creds.length,
          };
        })
      );
      res.json({ servers: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/servers',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ body: createServerSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.createServer({
          tenantId,
          ...req.body,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.status(201).json({ server });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/servers/:serverId',
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const [versions, tools, credentials] = await Promise.all([
          mcpEngine.serverRegistry.listVersions(server.id, tenantId),
          mcpEngine.toolRegistry.listToolsForServer(server.id),
          mcpEngine.credentials.listCredentialReferences(server.id, tenantId),
        ]);
        res.json({
          server: { ...server, runtimeState: mcpEngine.runtime.getState(server.id) },
          versions,
          tools,
          credentials,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/servers/:serverId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: uuidParam, body: updateServerSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.updateServer(
          req.params.serverId!,
          tenantId,
          {
            ...req.body,
            actorUserId: req.authUser!.id,
            actorRole: req.authUser!.role,
            requestId: req.requestId,
          }
        );
        if (!server.isEnabled) {
          await mcpEngine.clientManager.disconnectServer(server.id);
        }
        res.json({ server });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/servers/:serverId/disconnect',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        await mcpEngine.clientManager.disconnectServer(server.id);
        await mcpEngine.auditService.recordMandatoryAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          tenantId,
          eventType: 'mcp.server_disconnected',
          resourceType: 'mcp_server',
          resourceId: server.id,
          outcome: 'allowed',
          requestId: req.requestId,
        });
        res.json({ ok: true, runtimeState: mcpEngine.runtime.getState(server.id) });
      } catch (err) {
        next(err);
      }
    }
  );

  // Trigger discovery (requires kill switch + explicit server externalExecutionApproved)
  router.post(
    '/servers/:serverId/discover',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const session = await mcpEngine.clientManager.connectServer(server, {
          allowWhenDisabledForDiscovery: true,
        });
        const rawTools = await session.listTools();
        const result = await mcpEngine.toolRegistry.registerDiscoveredTools({
          serverId: server.id,
          serverVersionId: server.activeVersionId,
          tenantId,
          rawTools,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/servers/:serverId/ping',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const ping = await mcpEngine.clientManager.pingServer(server);
        res.json(ping);
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Credential References (NEVER return plaintext!) ──────────────────────
  router.get(
    '/servers/:serverId/credentials',
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const credentials = await mcpEngine.credentials.listCredentialReferences(
          req.params.serverId!,
          tenantId
        );
        res.json({ credentials });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/servers/:serverId/credentials',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: uuidParam, body: upsertCredentialSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const credential = await mcpEngine.credentials.upsertCredential({
          serverId: req.params.serverId!,
          tenantId,
          ...req.body,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.status(201).json({ credential });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/servers/:serverId/credentials/:credentialId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: credParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        await mcpEngine.credentials.revokeCredential({
          credentialId: req.params.credentialId!,
          tenantId,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Tool Registry & Policies ─────────────────────────────────────────────
  router.get(
    '/servers/:serverId/tools',
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: uuidParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const tools = await mcpEngine.toolRegistry.listToolsForServer(req.params.serverId!);
        res.json({ tools });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/servers/:serverId/tools/:toolId',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: toolParam, body: updateToolPolicySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const tool = await mcpEngine.toolRegistry.getTool(req.params.toolId!);
        if (tool.serverId !== server.id) {
          throw new ForbiddenError('Tool does not belong to specified MCP server');
        }
        const updated = await mcpEngine.toolRegistry.updateToolPolicy({
          toolId: tool.id,
          tenantId,
          ...req.body,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.json({ tool: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/servers/:serverId/tools/:toolId/permissions',
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: toolParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const tool = await mcpEngine.toolRegistry.getTool(req.params.toolId!);
        if (tool.serverId !== server.id) {
          throw new ForbiddenError('Tool does not belong to specified MCP server');
        }
        const permissions = await mcpEngine.permissions.listPermissionsForTool(tool.id, tenantId);
        res.json({ permissions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/servers/:serverId/tools/:toolId/permissions',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN'),
    validateRequest({ params: toolParam, body: upsertPermissionSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const tool = await mcpEngine.toolRegistry.getTool(req.params.toolId!);
        if (tool.serverId !== server.id) {
          throw new ForbiddenError('Tool does not belong to specified MCP server');
        }
        const permission = await mcpEngine.permissions.upsertPermission({
          toolId: tool.id,
          serverId: server.id,
          tenantId,
          ...req.body,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          requestId: req.requestId,
        });
        res.json({ permission });
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Approvals (Human-Only Decisions) ─────────────────────────────────────
  router.get(
    '/approvals',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const approvals = await mcpEngine.permissions.listApprovals({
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
    '/servers/:serverId/tools/:toolId/approvals',
    validateRequest({ params: toolParam, body: requestApprovalSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const server = await mcpEngine.serverRegistry.getServer(req.params.serverId!, tenantId);
        const tool = await mcpEngine.toolRegistry.getTool(req.params.toolId!);
        if (tool.serverId !== server.id) {
          throw new ForbiddenError('Tool does not belong to specified MCP server');
        }
        const approval = await mcpEngine.permissions.requestApproval({
          tenantId,
          server,
          tool,
          requestedByUserId: req.authUser!.id,
          requestedByRole: req.authUser!.role,
          conversationId: req.body.conversationId,
          args: req.body.args,
          reason: req.body.reason,
          requestId: req.requestId,
          knownSecrets: mcpEngine.clientManager.getSecretsForRedaction(server.id),
        });
        res.status(201).json({ approval });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/approvals/:approvalId/decide',
    deps.requireHumanOperator,
    deps.requireRole('SUPER_ADMIN', 'ADMIN'),
    validateRequest({ params: approvalParam, body: decideApprovalSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const approval = await mcpEngine.permissions.decideApproval({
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

  // ── Tool Execution & Immutable Audit History ─────────────────────────────
  router.post(
    '/servers/:serverId/tools/:toolId/execute',
    validateRequest({ params: toolParam, body: executeToolSchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const result = await mcpEngine.executor.executeTool({
          subject: {
            userId: req.authUser!.id,
            role: req.authUser!.role,
            tenantId,
            isAgentActor: Boolean(req.authIdentity?.isAgentActor),
          },
          serverId: req.params.serverId!,
          toolId: req.params.toolId!,
          args: req.body.args,
          approvalId: req.body.approvalId,
          conversationId: req.body.conversationId,
          requestId: req.requestId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/executions',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ query: listQuerySchema }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const executions = await mcpEngine.auditService.listExecutions({
          tenantId,
          serverId: typeof req.query.serverId === 'string' ? req.query.serverId : undefined,
          limit: req.query.limit ? Number(req.query.limit) : 50,
        });
        res.json({ executions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/executions/:executionId/events',
    deps.requireRole('SUPER_ADMIN', 'ADMIN', 'ANALYST'),
    validateRequest({ params: executionParam }),
    async (req, res, next) => {
      try {
        const tenantId = resolveTenantId(req);
        const events = await mcpEngine.auditService.listExecutionEvents(
          req.params.executionId!,
          tenantId
        );
        res.json({ events });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
