import crypto from 'node:crypto';
import { and, desc, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm';
import type {
  McpApprovalRecord,
  McpPermissionEvaluation,
  McpServerPermissionSubject,
  McpServerRecord,
  McpToolPermissionRecord,
  McpToolRecord,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { mcpApprovals, mcpToolPermissions } from '../../db/schema.js';
import { ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../lib/errors.js';
import { redactMcpSecrets, type McpAuditService } from './audit.js';
import { computeCanonicalArgsHash } from './toolRegistry.js';

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/**
 * Granular Tool Permission and Human-Only Approval Engine.
 * Security invariants:
 * - Deny-by-default for unknown/disabled/invalid tools.
 * - Separate `canRead` vs `canWrite` permissions.
 * - Cross-tenant execution strictly blocked.
 * - AI/agent actors can NEVER approve or reject approval requests.
 * - Approvals are bound to exact SHA-256(args) + toolSchemaHash + single-use `consumedAt`.
 * - Fails closed when authorization persistence is unavailable.
 */
export class McpPermissionEngine {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: McpAuditService;
  private readonly strictMode: boolean;
  private readonly defaultApprovalTtlSeconds: number;
  private readonly memoryPermissions = new Map<string, McpToolPermissionRecord>();
  private readonly memoryApprovals = new Map<string, McpApprovalRecord>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: McpAuditService;
    strictMode: boolean;
    defaultApprovalTtlSeconds: number;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.strictMode = deps.strictMode;
    this.defaultApprovalTtlSeconds = deps.defaultApprovalTtlSeconds;
  }

  public sharesDatabase(dbManager: DatabaseManager | null): boolean {
    return Boolean(this.dbManager && dbManager && this.dbManager === dbManager);
  }

  public async upsertPermission(input: {
    toolId: string;
    serverId: string;
    tenantId: string;
    subjectType: 'role' | 'user' | 'tenant';
    subjectId: string;
    canRead: boolean;
    canWrite: boolean;
    decision: 'allow' | 'deny' | 'require_approval';
    rateLimitRpmOverride?: number | null;
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
  }): Promise<McpToolPermissionRecord> {
    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.permission_upserted',
      resourceType: 'mcp_tool_permission',
      resourceId: `${input.toolId}:${input.subjectType}:${input.subjectId}`,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        canRead: input.canRead,
        canWrite: input.canWrite,
        decision: input.decision,
      },
    });

    const now = new Date();
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(mcpToolPermissions)
        .values({
          toolId: input.toolId,
          serverId: input.serverId,
          tenantId: input.tenantId,
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          canRead: input.canRead,
          canWrite: input.canWrite,
          decision: input.decision,
          rateLimitRpmOverride: input.rateLimitRpmOverride ?? null,
          createdBy: isUuid(input.actorUserId) ? input.actorUserId : null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            mcpToolPermissions.toolId,
            mcpToolPermissions.tenantId,
            mcpToolPermissions.subjectType,
            mcpToolPermissions.subjectId,
          ],
          set: {
            canRead: input.canRead,
            canWrite: input.canWrite,
            decision: input.decision,
            rateLimitRpmOverride: input.rateLimitRpmOverride ?? null,
            updatedAt: now,
          },
        })
        .returning();
      return mapPermRow(row!);
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for MCP permissions.');
    }

    const existing = Array.from(this.memoryPermissions.values()).find(
      (p) =>
        p.toolId === input.toolId &&
        p.tenantId === input.tenantId &&
        p.subjectType === input.subjectType &&
        p.subjectId === input.subjectId
    );
    const rec: McpToolPermissionRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      toolId: input.toolId,
      serverId: input.serverId,
      tenantId: input.tenantId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      canRead: input.canRead,
      canWrite: input.canWrite,
      decision: input.decision,
      rateLimitRpmOverride: input.rateLimitRpmOverride ?? null,
      createdBy: input.actorUserId,
      createdAt: existing?.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.memoryPermissions.set(rec.id, rec);
    return rec;
  }

  public async listPermissionsForTool(
    toolId: string,
    tenantId: string
  ): Promise<McpToolPermissionRecord[]> {
    try {
      if (this.dbManager && this.dbManager.isConfigured()) {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(mcpToolPermissions)
          .where(
            and(
              eq(mcpToolPermissions.toolId, toolId),
              eq(mcpToolPermissions.tenantId, tenantId)
            )
          );
        return rows.map(mapPermRow);
      }
      return Array.from(this.memoryPermissions.values()).filter(
        (p) => p.toolId === toolId && p.tenantId === tenantId
      );
    } catch {
      // Fail closed when authorization storage cannot be queried
      throw new ServiceUnavailableError(
        'MCP authorization store is unavailable; access denied (fail-closed).'
      );
    }
  }

  public async evaluateAccess(input: {
    subject: McpServerPermissionSubject;
    server: McpServerRecord;
    tool: McpToolRecord;
    args: Record<string, unknown>;
    approvalId?: string | null;
    externalExecutionEnabled: boolean;
  }): Promise<McpPermissionEvaluation> {
    const { subject, server, tool } = input;
    const baseRpm = tool.rateLimitRpm;

    if (server.ownerTenantId !== subject.tenantId) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_TENANT_MISMATCH',
        reason: 'Cross-tenant access to MCP server/tool is denied',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (!input.externalExecutionEnabled || !server.externalExecutionApproved) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_KILL_SWITCH',
        reason: 'External MCP execution is disabled by policy',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (!server.isEnabled) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_SERVER_DISABLED',
        reason: 'MCP server is disabled',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (!tool.isEnabled) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_TOOL_DISABLED',
        reason: 'MCP tool is disabled',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (!tool.isSchemaValid) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_SCHEMA_INVALID',
        reason: 'MCP tool JSON Schema is invalid',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (tool.permissionMode === 'deny') {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_POLICY',
        reason: 'Tool permission mode is set to deny',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    if (tool.permissionMode === 'super_admin_only' && (subject.role !== 'SUPER_ADMIN' || subject.isAgentActor)) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_RBAC',
        reason: 'Tool requires verified human SUPER_ADMIN privileges',
        effectiveRateLimitRpm: baseRpm,
      };
    }

    // Lookup explicit granular overrides: user > role > tenant
    const grants = await this.listPermissionsForTool(tool.id, subject.tenantId);
    const matching =
      grants.find((g) => g.subjectType === 'user' && g.subjectId === subject.userId) ??
      grants.find((g) => g.subjectType === 'role' && g.subjectId === subject.role) ??
      grants.find((g) => g.subjectType === 'tenant' && g.subjectId === subject.tenantId) ??
      null;

    const effectiveRpm = matching?.rateLimitRpmOverride ?? baseRpm;

    if (matching?.decision === 'deny') {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_POLICY',
        reason: 'Explicit MCP tool deny rule matched subject',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }

    const isWriteLike = tool.classification !== 'read_only';
    if (matching) {
      if (isWriteLike && !matching.canWrite) {
        return {
          allowed: false,
          requiresApproval: false,
          code: 'DENIED_WRITE_SEPARATION',
          reason: 'Subject lacks explicit write permission for this MCP tool',
          effectiveRateLimitRpm: effectiveRpm,
        };
      }
      if (!isWriteLike && !matching.canRead) {
        return {
          allowed: false,
          requiresApproval: false,
          code: 'DENIED_POLICY',
          reason: 'Subject lacks read permission for this MCP tool',
          effectiveRateLimitRpm: effectiveRpm,
        };
      }
    } else if (isWriteLike && subject.role !== 'SUPER_ADMIN' && subject.role !== 'ADMIN') {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'DENIED_WRITE_SEPARATION',
        reason: 'Write/destructive MCP tools require explicit write grant or ADMIN/SUPER_ADMIN role',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }

    const needsApproval =
      tool.requiresHumanApproval ||
      tool.permissionMode === 'require_approval' ||
      tool.classification === 'destructive' ||
      tool.classification === 'write' ||
      tool.classification === 'unknown' ||
      matching?.decision === 'require_approval';

    if (!needsApproval) {
      return {
        allowed: true,
        requiresApproval: false,
        code: 'ALLOWED',
        reason: 'Authorized read-only MCP tool execution',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }

    // Approval required — verify supplied human approval record!
    if (!input.approvalId) {
      return {
        allowed: false,
        requiresApproval: true,
        code: 'APPROVAL_REQUIRED',
        reason: 'Explicit human approval is required before executing this sensitive MCP tool',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }

    const approval = await this.getApproval(input.approvalId, subject.tenantId);
    if (approval.status === 'expired' || new Date(approval.expiresAt).getTime() <= Date.now()) {
      return {
        allowed: false,
        requiresApproval: true,
        code: 'DENIED_APPROVAL_EXPIRED',
        reason: 'Approval request has expired',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }
    if (approval.status !== 'approved' || !approval.decidedByUserId) {
      return {
        allowed: false,
        requiresApproval: true,
        code: 'DENIED_APPROVAL_INVALID',
        reason: `Approval request is not approved (status: ${approval.status})`,
        effectiveRateLimitRpm: effectiveRpm,
      };
    }
    if (approval.consumedAt) {
      return {
        allowed: false,
        requiresApproval: true,
        code: 'DENIED_APPROVAL_USED',
        reason: 'Approval request has already been consumed',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }
    const argsHash = computeCanonicalArgsHash(input.args);
    if (
      approval.serverId !== server.id ||
      approval.toolId !== tool.id ||
      approval.requestedByUserId !== subject.userId ||
      approval.argsSha256 !== argsHash ||
      approval.toolSchemaHash !== tool.schemaHash
    ) {
      return {
        allowed: false,
        requiresApproval: true,
        code: 'DENIED_APPROVAL_MISMATCH',
        reason: 'Approval does not match tool, requester, schema hash, or exact argument payload',
        effectiveRateLimitRpm: effectiveRpm,
      };
    }

    return {
      allowed: true,
      requiresApproval: true,
      code: 'ALLOWED_WITH_APPROVAL',
      reason: 'Explicit human approval verified',
      effectiveRateLimitRpm: effectiveRpm,
    };
  }

  public async requestApproval(input: {
    tenantId: string;
    server: McpServerRecord;
    tool: McpToolRecord;
    requestedByUserId: string;
    requestedByRole: string;
    conversationId?: string | null;
    args: Record<string, unknown>;
    reason?: string | null;
    requestId?: string | null;
    knownSecrets?: readonly string[];
  }): Promise<McpApprovalRecord> {
    if (input.server.ownerTenantId !== input.tenantId) {
      throw new ForbiddenError('Cross-tenant approval request denied');
    }
    const argsSha256 = computeCanonicalArgsHash(input.args);
    const argsPreviewRedacted = redactMcpSecrets(input.args, input.knownSecrets ?? []);
    const expiresAt = new Date(Date.now() + this.defaultApprovalTtlSeconds * 1000);
    const now = new Date();

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.requestedByUserId,
      actorRole: input.requestedByRole,
      tenantId: input.tenantId,
      eventType: 'mcp.approval_requested',
      resourceType: 'mcp_approval',
      resourceId: `${input.server.slug}:${input.tool.toolName}`,
      outcome: 'allowed',
      requestId: input.requestId,
      details: { argsSha256, riskLevel: input.tool.riskLevel, classification: input.tool.classification },
    });

    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(mcpApprovals)
        .values({
          tenantId: input.tenantId,
          serverId: input.server.id,
          toolId: input.tool.id,
          toolName: input.tool.toolName,
          requestedByUserId: input.requestedByUserId,
          conversationId: isUuid(input.conversationId) ? input.conversationId! : null,
          argsPreviewRedacted,
          argsSha256,
          toolSchemaHash: input.tool.schemaHash,
          classification: input.tool.classification,
          riskLevel: input.tool.riskLevel,
          reason: input.reason ?? null,
          status: 'pending',
          expiresAt,
        })
        .returning();
      return mapApprovalRow(row!);
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for MCP approvals.');
    }

    const record: McpApprovalRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      serverId: input.server.id,
      toolId: input.tool.id,
      toolName: input.tool.toolName,
      requestedByUserId: input.requestedByUserId,
      conversationId: input.conversationId ?? null,
      argsPreviewRedacted,
      argsSha256,
      toolSchemaHash: input.tool.schemaHash,
      classification: input.tool.classification,
      riskLevel: input.tool.riskLevel,
      reason: input.reason ?? null,
      status: 'pending',
      decisionNote: null,
      decidedByUserId: null,
      decidedAt: null,
      consumedAt: null,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    };
    this.memoryApprovals.set(record.id, record);
    return record;
  }

  public async decideApproval(input: {
    approvalId: string;
    tenantId: string;
    decision: 'approved' | 'rejected';
    decisionNote?: string | null;
    decidedByUserId: string;
    decidedByRole: string;
    isAgentActor: boolean;
    requestId?: string | null;
    txDb?: ReturnType<DatabaseManager['getDb']>;
  }): Promise<McpApprovalRecord> {
    if (input.isAgentActor) {
      throw new ForbiddenError('AI agents are strictly forbidden from approving or rejecting MCP requests');
    }
    if (input.decidedByRole !== 'SUPER_ADMIN' && input.decidedByRole !== 'ADMIN') {
      throw new ForbiddenError('Only human ADMIN or SUPER_ADMIN users can decide MCP approvals');
    }

    const existing = await this.getApproval(input.approvalId, input.tenantId, input.txDb);
    if (existing.status !== 'pending') {
      throw new ConflictError(`Approval request is already "${existing.status}"`);
    }
    if (new Date(existing.expiresAt).getTime() <= Date.now()) {
      throw new ConflictError('Approval request has expired and cannot be decided');
    }

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.decidedByUserId,
      actorRole: input.decidedByRole,
      tenantId: input.tenantId,
      eventType: `mcp.approval_${input.decision}`,
      resourceType: 'mcp_approval',
      resourceId: existing.id,
      outcome: input.decision,
      requestId: input.requestId,
      details: { toolName: existing.toolName, argsSha256: existing.argsSha256 },
    });

    const now = new Date();
    const activeDb = input.txDb ?? (this.dbManager?.isConfigured() ? this.dbManager.getDb() : null);
    if (activeDb) {
      const updatedRows = await activeDb
        .update(mcpApprovals)
        .set({
          status: input.decision,
          decisionNote: input.decisionNote ?? null,
          decidedByUserId: input.decidedByUserId,
          decidedAt: now,
        })
        .where(
          and(
            eq(mcpApprovals.id, input.approvalId),
            eq(mcpApprovals.tenantId, input.tenantId),
            eq(mcpApprovals.status, 'pending'),
            gt(mcpApprovals.expiresAt, now)
          )
        )
        .returning();
      if (updatedRows.length !== 1 || !updatedRows[0]) {
        throw new ConflictError('Approval request state changed concurrently or expired');
      }
      return mapApprovalRow(updatedRows[0]);
    }

    // Synchronous atomic check-and-set in dev memory store (prevents concurrent async race)
    const latest = this.memoryApprovals.get(existing.id);
    if (!latest || latest.tenantId !== input.tenantId) {
      throw new NotFoundError('MCP approval request not found');
    }
    if (latest.status !== 'pending') {
      throw new ConflictError(`Approval request is already "${latest.status}"`);
    }
    if (new Date(latest.expiresAt).getTime() <= now.getTime()) {
      throw new ConflictError('Approval request has expired and cannot be decided');
    }
    const updated: McpApprovalRecord = {
      ...latest,
      status: input.decision,
      decisionNote: input.decisionNote ?? null,
      decidedByUserId: input.decidedByUserId,
      decidedAt: now.toISOString(),
    };
    this.memoryApprovals.set(existing.id, updated);
    return updated;
  }

  public tryConsumeApprovalMemorySync(
    approvalId: string,
    tenantId: string,
    expected?: {
      serverId?: string;
      toolId?: string;
      requestedByUserId?: string;
      argsSha256?: string;
      toolSchemaHash?: string;
    },
    now = new Date()
  ): { previous: McpApprovalRecord; consumed: McpApprovalRecord } {
    const latest = this.memoryApprovals.get(approvalId);
    if (!latest) {
      throw new NotFoundError('MCP approval request not found');
    }
    if (latest.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to MCP approval request is denied');
    }
    if (latest.status !== 'approved' || !latest.decidedByUserId) {
      throw new ForbiddenError(`Approval request is not human-approved (status: ${latest.status})`);
    }
    if (new Date(latest.expiresAt).getTime() <= now.getTime()) {
      throw new ForbiddenError('Approval request has expired');
    }
    if (latest.consumedAt) {
      throw new ConflictError('Approval request has already been consumed');
    }
    if (expected) {
      if (
        (expected.serverId && latest.serverId !== expected.serverId) ||
        (expected.toolId && latest.toolId !== expected.toolId) ||
        (expected.requestedByUserId && latest.requestedByUserId !== expected.requestedByUserId) ||
        (expected.argsSha256 && latest.argsSha256 !== expected.argsSha256) ||
        (expected.toolSchemaHash && latest.toolSchemaHash !== expected.toolSchemaHash)
      ) {
        throw new ForbiddenError(
          'MCP approval does not match server, tool, requester, canonical args hash, or schema hash'
        );
      }
    }
    const consumed: McpApprovalRecord = { ...latest, consumedAt: now.toISOString() };
    this.memoryApprovals.set(approvalId, consumed);
    return { previous: latest, consumed };
  }

  public restoreApprovalMemorySync(previous: McpApprovalRecord): void {
    this.memoryApprovals.set(previous.id, previous);
  }

  public async consumeApproval(
    approvalId: string,
    tenantId: string,
    txDb?: ReturnType<DatabaseManager['getDb']>,
    expected?: {
      serverId?: string;
      toolId?: string;
      requestedByUserId?: string;
      argsSha256?: string;
      toolSchemaHash?: string;
    }
  ): Promise<McpApprovalRecord> {
    const existing = await this.getApproval(approvalId, tenantId, txDb);
    const now = new Date();
    if (existing.status !== 'approved' || !existing.decidedByUserId) {
      throw new ForbiddenError(`Approval request is not human-approved (status: ${existing.status})`);
    }
    if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
      throw new ForbiddenError('Approval request has expired');
    }
    if (existing.consumedAt) {
      throw new ConflictError('Approval request has already been consumed');
    }
    if (expected) {
      if (
        (expected.serverId && existing.serverId !== expected.serverId) ||
        (expected.toolId && existing.toolId !== expected.toolId) ||
        (expected.requestedByUserId && existing.requestedByUserId !== expected.requestedByUserId) ||
        (expected.argsSha256 && existing.argsSha256 !== expected.argsSha256) ||
        (expected.toolSchemaHash && existing.toolSchemaHash !== expected.toolSchemaHash)
      ) {
        throw new ForbiddenError(
          'MCP approval does not match server, tool, requester, canonical args hash, or schema hash'
        );
      }
    }

    const activeDb = txDb ?? (this.dbManager?.isConfigured() ? this.dbManager.getDb() : null);
    if (activeDb) {
      try {
        const whereConds = [
          eq(mcpApprovals.id, approvalId),
          eq(mcpApprovals.tenantId, tenantId),
          eq(mcpApprovals.status, 'approved'),
          isNotNull(mcpApprovals.decidedByUserId),
          isNull(mcpApprovals.consumedAt),
          gt(mcpApprovals.expiresAt, now),
        ];
        if (expected?.serverId) whereConds.push(eq(mcpApprovals.serverId, expected.serverId));
        if (expected?.toolId) whereConds.push(eq(mcpApprovals.toolId, expected.toolId));
        if (expected?.requestedByUserId) {
          whereConds.push(eq(mcpApprovals.requestedByUserId, expected.requestedByUserId));
        }
        if (expected?.argsSha256) whereConds.push(eq(mcpApprovals.argsSha256, expected.argsSha256));
        if (expected?.toolSchemaHash) {
          whereConds.push(eq(mcpApprovals.toolSchemaHash, expected.toolSchemaHash));
        }

        const updatedRows = await activeDb
          .update(mcpApprovals)
          .set({ consumedAt: now })
          .where(and(...whereConds))
          .returning();
        if (updatedRows.length !== 1 || !updatedRows[0]) {
          throw new ConflictError('Approval request was already consumed, revoked, or expired');
        }
        return mapApprovalRow(updatedRows[0]);
      } catch (err) {
        if (err instanceof ConflictError || err instanceof ForbiddenError || err instanceof NotFoundError) {
          throw err;
        }
        throw new ServiceUnavailableError('Failed to consume MCP approval (fail-closed)');
      }
    }

    // Synchronous atomic check-and-set in dev memory store (prevents concurrent async race)
    return this.tryConsumeApprovalMemorySync(approvalId, tenantId, expected, now).consumed;
  }

  public async getApproval(
    approvalId: string,
    tenantId: string,
    txDb?: ReturnType<DatabaseManager['getDb']>
  ): Promise<McpApprovalRecord> {
    let found: McpApprovalRecord | null = null;
    const activeDb = txDb ?? (this.dbManager?.isConfigured() ? this.dbManager.getDb() : null);
    if (activeDb) {
      const [row] = await activeDb
        .select()
        .from(mcpApprovals)
        .where(eq(mcpApprovals.id, approvalId))
        .limit(1);
      found = row ? mapApprovalRow(row) : null;
    } else {
      found = this.memoryApprovals.get(approvalId) ?? null;
    }
    if (!found) throw new NotFoundError('MCP approval request not found');
    if (found.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to MCP approval request is denied');
    }
    return found;
  }

  public async listApprovals(filter: {
    tenantId: string;
    status?: 'pending' | 'approved' | 'rejected' | 'expired';
    limit?: number;
  }): Promise<McpApprovalRecord[]> {
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
    if (this.dbManager && this.dbManager.isConfigured()) {
      const conds = [eq(mcpApprovals.tenantId, filter.tenantId)];
      if (filter.status) conds.push(eq(mcpApprovals.status, filter.status));
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(mcpApprovals)
        .where(and(...conds))
        .orderBy(desc(mcpApprovals.createdAt))
        .limit(limit);
      return rows.map(mapApprovalRow);
    }
    return Array.from(this.memoryApprovals.values())
      .filter((a) => a.tenantId === filter.tenantId && (!filter.status || a.status === filter.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  public async expireIfOverdue(
    approvalId: string,
    tenantId: string,
    now = new Date(),
    forceSlaExpire = false
  ): Promise<boolean> {
    if (this.dbManager?.isConfigured()) {
      const whereConds = [
        eq(mcpApprovals.id, approvalId),
        eq(mcpApprovals.tenantId, tenantId),
        eq(mcpApprovals.status, 'pending'),
      ];
      if (!forceSlaExpire) {
        whereConds.push(lte(mcpApprovals.expiresAt, now));
      }
      const updated = await this.dbManager
        .getDb()
        .update(mcpApprovals)
        .set({ status: 'expired' })
        .where(and(...whereConds))
        .returning({ id: mcpApprovals.id });
      return updated.length === 1;
    }
    const latest = this.memoryApprovals.get(approvalId);
    if (!latest || latest.tenantId !== tenantId || latest.status !== 'pending') return false;
    if (!forceSlaExpire && Date.parse(latest.expiresAt) > now.getTime()) return false;
    this.memoryApprovals.set(approvalId, { ...latest, status: 'expired' });
    return true;
  }
}

function mapPermRow(row: typeof mcpToolPermissions.$inferSelect): McpToolPermissionRecord {
  return {
    id: row.id,
    toolId: row.toolId,
    serverId: row.serverId,
    tenantId: row.tenantId,
    subjectType: row.subjectType as 'role' | 'user' | 'tenant',
    subjectId: row.subjectId,
    canRead: row.canRead,
    canWrite: row.canWrite,
    decision: row.decision as 'allow' | 'deny' | 'require_approval',
    rateLimitRpmOverride: row.rateLimitRpmOverride ?? null,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapApprovalRow(row: typeof mcpApprovals.$inferSelect): McpApprovalRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    serverId: row.serverId,
    toolId: row.toolId,
    toolName: row.toolName,
    requestedByUserId: row.requestedByUserId,
    conversationId: row.conversationId ?? null,
    argsPreviewRedacted: (row.argsPreviewRedacted ?? {}) as Record<string, unknown>,
    argsSha256: row.argsSha256,
    toolSchemaHash: row.toolSchemaHash,
    classification: row.classification as McpApprovalRecord['classification'],
    riskLevel: row.riskLevel as McpApprovalRecord['riskLevel'],
    reason: row.reason ?? null,
    status: row.status as McpApprovalRecord['status'],
    decisionNote: row.decisionNote ?? null,
    decidedByUserId: row.decidedByUserId ?? null,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    consumedAt: row.consumedAt ? row.consumedAt.toISOString() : null,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}
