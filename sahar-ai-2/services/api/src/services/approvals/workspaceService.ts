import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type {
  AgentApprovalRecord,
  ApprovalAuditTimelineEntry,
  ApprovalCommentType,
  ApprovalCursorPage,
  ApprovalEscalationRecord,
  ApprovalInboxStatus,
  ApprovalReviewCommentRecord,
  ApprovalSourceType,
  ApprovalTargetType,
  McpApprovalRecord,
  PlatformRole,
  UnifiedApprovalItem,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import {
  approvalRequests,
  approvalReviewComments,
  auditLogs,
  mcpApprovals,
  users,
} from '../../db/schema.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentApprovalService } from '../agents/approvals.js';
import type { AgentAuditService } from '../agents/audit.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { McpPermissionEngine } from '../mcp/permissions.js';
import type { ApprovalEscalationService } from './escalationService.js';

const EXECUTION_NOTICE =
  'Approval authorizes one bound execution attempt matching exact canonical arguments and schema hashes; it does not guarantee execution succeeds.';

const RISK_ORDER: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export interface HitlActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId?: string | null;
}

export interface InboxFilter {
  tenantId: string;
  actorUserId?: string;
  status?: ApprovalInboxStatus;
  sourceType?: ApprovalSourceType;
  riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  assignedToMe?: boolean;
  decidedByMe?: boolean;
  requestedByUserId?: string;
  from?: string;
  to?: string;
  search?: string;
  limit?: number;
  cursor?: string;
}

export type OnApprovalDecidedHook = (event: {
  item: UnifiedApprovalItem;
  decision: 'approved' | 'rejected';
  decidedByUserId: string;
  requestId?: string | null;
}) => Promise<void> | void;

export type WorkspaceAssigneeResolver = (input: {
  tenantId: string;
  userId: string;
}) => Promise<{ id: string; role: PlatformRole; isActive: boolean } | null>;

interface DevMeta {
  sourceType?: ApprovalSourceType;
  sourceRefId?: string | null;
  assignedToUserId?: string | null;
  escalationLevel?: number;
  slaDueAt?: string | null;
}

interface CursorPayload {
  slaKey: number;
  riskRank: number;
  createdAtMs: number;
  id: string;
}

function encodeCursor(item: UnifiedApprovalItem): string {
  const payload: CursorPayload = {
    slaKey: item.slaDueAt ? Date.parse(item.slaDueAt) : Date.parse(item.expiresAt),
    riskRank: RISK_ORDER[item.riskLevel] ?? 1,
    createdAtMs: Date.parse(item.createdAt),
    id: item.id,
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeCursor(raw?: string): CursorPayload | null {
  if (!raw || raw.trim() === '') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<CursorPayload>;
    if (
      typeof parsed.slaKey !== 'number' ||
      typeof parsed.riskRank !== 'number' ||
      typeof parsed.createdAtMs !== 'number' ||
      typeof parsed.id !== 'string'
    ) {
      throw new Error('Malformed cursor fields');
    }
    return parsed as CursorPayload;
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
}

function compareInboxItems(a: UnifiedApprovalItem, b: UnifiedApprovalItem): number {
  // Pending items appear first; then earliest SLA/expiry ASC, risk DESC, createdAt DESC, id ASC
  const aSla = a.slaDueAt ? Date.parse(a.slaDueAt) : Date.parse(a.expiresAt);
  const bSla = b.slaDueAt ? Date.parse(b.slaDueAt) : Date.parse(b.expiresAt);
  if (aSla !== bSla) return aSla - bSla;
  const aRisk = RISK_ORDER[a.riskLevel] ?? 1;
  const bRisk = RISK_ORDER[b.riskLevel] ?? 1;
  if (aRisk !== bRisk) return bRisk - aRisk;
  const aCreated = Date.parse(a.createdAt);
  const bCreated = Date.parse(b.createdAt);
  if (aCreated !== bCreated) return bCreated - aCreated;
  return a.id.localeCompare(b.id);
}

function isAfterCursor(item: UnifiedApprovalItem, cursor: CursorPayload): boolean {
  const itemSla = item.slaDueAt ? Date.parse(item.slaDueAt) : Date.parse(item.expiresAt);
  if (itemSla !== cursor.slaKey) return itemSla > cursor.slaKey;
  const itemRisk = RISK_ORDER[item.riskLevel] ?? 1;
  if (itemRisk !== cursor.riskRank) return itemRisk < cursor.riskRank;
  const itemCreated = Date.parse(item.createdAt);
  if (itemCreated !== cursor.createdAtMs) return itemCreated < cursor.createdAtMs;
  return item.id.localeCompare(cursor.id) > 0;
}

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/**
 * Unified Human-in-the-loop (HITL) Workspace Facade (Sub-Phase 6.5).
 * Strictly reuses Phase 4 `mcp_approvals` + `McpPermissionEngine` and
 * Phase 5 `approval_requests` + `AgentApprovalService` (zero duplicate approval engine).
 */
export class HitlWorkspaceService {
  private readonly dbManager: DatabaseManager | null;
  private readonly agentApprovals: AgentApprovalService;
  private readonly mcpPermissions: McpPermissionEngine;
  private readonly auditService: AgentAuditService;
  private readonly escalationService: ApprovalEscalationService;
  private readonly strictMode: boolean;
  private readonly onApprovalDecided?: OnApprovalDecidedHook;
  private readonly assigneeResolver?: WorkspaceAssigneeResolver;

  private readonly devComments = new Map<string, ApprovalReviewCommentRecord[]>();
  private readonly devMeta = new Map<string, DevMeta>();
  private readonly devAuditTrail: Array<{ tenantId: string; entry: ApprovalAuditTimelineEntry }> = [];

  constructor(deps: {
    dbManager: DatabaseManager | null;
    agentApprovals: AgentApprovalService;
    mcpPermissions: McpPermissionEngine;
    auditService: AgentAuditService;
    escalationService: ApprovalEscalationService;
    strictMode: boolean;
    onApprovalDecided?: OnApprovalDecidedHook;
    assigneeResolver?: WorkspaceAssigneeResolver;
  }) {
    this.dbManager = deps.dbManager;
    this.agentApprovals = deps.agentApprovals;
    this.mcpPermissions = deps.mcpPermissions;
    this.auditService = deps.auditService;
    this.escalationService = deps.escalationService;
    this.strictMode = deps.strictMode;
    this.onApprovalDecided = deps.onApprovalDecided;
    this.assigneeResolver = deps.assigneeResolver;
  }

  public getEscalationLevel(targetType: ApprovalTargetType, targetId: string): number {
    return this.devMeta.get(`${targetType}:${targetId}`)?.escalationLevel ?? 0;
  }

  public setEscalationLevel(targetType: ApprovalTargetType, targetId: string, level: number): void {
    const key = `${targetType}:${targetId}`;
    const existing = this.devMeta.get(key) ?? {};
    this.devMeta.set(key, { ...existing, escalationLevel: level });
  }

  private async recordAudit(input: {
    actorUserId: string | null;
    actorRole: PlatformRole | null;
    tenantId: string;
    eventType: string;
    resourceType: string;
    resourceId: string | null;
    outcome: 'allowed' | 'denied' | 'error' | 'approved' | 'rejected';
    requestId?: string | null;
    details?: Record<string, unknown>;
  }): Promise<string> {
    const id = await this.auditService.recordMandatoryAudit(input);
    if (!this.dbManager?.isConfigured()) {
      this.devAuditTrail.push({
        tenantId: input.tenantId,
        entry: {
          id,
          eventType: input.eventType,
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          outcome: input.outcome,
          requestId: input.requestId ?? null,
          details: redactMcpSecrets(input.details ?? {}),
          createdAt: new Date().toISOString(),
        },
      });
      if (this.devAuditTrail.length > 2000) this.devAuditTrail.shift();
    }
    return id;
  }

  private assertDbOrDev(): void {
    if (!this.dbManager?.isConfigured() && this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for the HITL Approval Workspace in strict mode (fail-closed)'
      );
    }
  }

  private assertHumanDecisionActor(actor: HitlActorContext): void {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors can NEVER approve, reject, or mutate human approvals');
    }
    if (!['SUPER_ADMIN', 'ADMIN'].includes(actor.role)) {
      throw new ForbiddenError('Only human ADMIN or SUPER_ADMIN reviewers may perform this approval action');
    }
  }

  private assertHumanViewActor(actor: HitlActorContext): void {
    if (actor.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors are not permitted to access reviewer mutations');
    }
    if (!['SUPER_ADMIN', 'ADMIN', 'OPERATOR'].includes(actor.role)) {
      throw new ForbiddenError('Insufficient permissions for the HITL Approval Workspace');
    }
  }

  private async fetchCommentStats(
    tenantId: string,
    targetType: ApprovalTargetType,
    targetId: string
  ): Promise<{ commentCount: number; changeRequestCount: number }> {
    const comments = await this.listComments(tenantId, targetType, targetId);
    const changeRequestCount = comments.filter((c) => c.commentType === 'change_request').length;
    return { commentCount: comments.length, changeRequestCount };
  }

  private async buildUnifiedFromAgent(
    rec: AgentApprovalRecord,
    linkedMcp: McpApprovalRecord | null,
    dbMeta?: Partial<DevMeta>
  ): Promise<UnifiedApprovalItem> {
    const meta = dbMeta ?? this.devMeta.get(`approval_request:${rec.id}`) ?? {};
    const stats = await this.fetchCommentStats(rec.tenantId, 'approval_request', rec.id);
    const nowMs = Date.now();
    const isExpired = rec.status === 'expired' || (rec.status === 'pending' && Date.parse(rec.expiresAt) <= nowMs);
    const effectiveStatus = isExpired && rec.status === 'pending' ? 'expired' : rec.status;
    const hasChangeRequest = stats.changeRequestCount > 0;
    const workspaceStatus: ApprovalInboxStatus =
      effectiveStatus === 'pending' && hasChangeRequest ? 'changes_requested' : effectiveStatus;
    const slaDueAt = meta.slaDueAt ?? rec.expiresAt;
    const isOverdue = effectiveStatus === 'pending' && Date.parse(slaDueAt) <= nowMs;

    const sourceMeta = this.agentApprovals.getSourceMeta(rec.id);
    return {
      id: rec.id,
      targetType: 'approval_request',
      tenantId: rec.tenantId,
      sourceType: meta.sourceType ?? sourceMeta?.sourceType ?? (rec.mcpApprovalId ? 'mcp_tool' : 'agent'),
      sourceRefId: meta.sourceRefId ?? sourceMeta?.sourceRefId ?? rec.agentRunId,
      agentRunId: rec.agentRunId,
      stepId: rec.stepId,
      mcpApprovalId: rec.mcpApprovalId,
      serverId: linkedMcp?.serverId ?? null,
      toolId: linkedMcp?.toolId ?? null,
      toolName: linkedMcp?.toolName ?? null,
      actionType: rec.actionType,
      targetRef: rec.targetRef,
      riskLevel: rec.riskLevel,
      status: effectiveStatus,
      workspaceStatus,
      hasChangeRequest,
      changeRequestCount: stats.changeRequestCount,
      commentCount: stats.commentCount,
      payloadPreviewRedacted: redactMcpSecrets(rec.payloadPreviewRedacted ?? {}),
      argsSha256: rec.argsSha256 ?? linkedMcp?.argsSha256 ?? null,
      toolSchemaHash: linkedMcp?.toolSchemaHash ?? null,
      idempotencyKey: rec.idempotencyKey,
      requestedByUserId: rec.requestedByUserId,
      assignedToUserId: meta.assignedToUserId ?? null,
      escalationLevel: meta.escalationLevel ?? 0,
      slaDueAt,
      isOverdue,
      decisionNote: rec.decisionNote ? redactMcpSecrets(rec.decisionNote) : null,
      decidedByUserId: rec.decidedByUserId,
      decidedAt: rec.decidedAt,
      consumedAt: rec.consumedAt,
      expiresAt: rec.expiresAt,
      createdAt: rec.createdAt,
      executionNote: EXECUTION_NOTICE,
    };
  }

  private async buildUnifiedFromMcp(
    rec: McpApprovalRecord,
    dbMeta?: Partial<DevMeta>
  ): Promise<UnifiedApprovalItem> {
    const meta = dbMeta ?? this.devMeta.get(`mcp_approval:${rec.id}`) ?? {};
    const stats = await this.fetchCommentStats(rec.tenantId, 'mcp_approval', rec.id);
    const nowMs = Date.now();
    const isExpired = rec.status === 'expired' || (rec.status === 'pending' && Date.parse(rec.expiresAt) <= nowMs);
    const effectiveStatus = isExpired && rec.status === 'pending' ? 'expired' : rec.status;
    const hasChangeRequest = stats.changeRequestCount > 0;
    const workspaceStatus: ApprovalInboxStatus =
      effectiveStatus === 'pending' && hasChangeRequest ? 'changes_requested' : effectiveStatus;
    const slaDueAt = meta.slaDueAt ?? rec.expiresAt;
    const isOverdue = effectiveStatus === 'pending' && Date.parse(slaDueAt) <= nowMs;

    return {
      id: rec.id,
      targetType: 'mcp_approval',
      tenantId: rec.tenantId,
      sourceType: 'mcp_tool',
      sourceRefId: rec.conversationId,
      agentRunId: null,
      stepId: null,
      mcpApprovalId: rec.id,
      serverId: rec.serverId,
      toolId: rec.toolId,
      toolName: rec.toolName,
      actionType: `mcp:${rec.classification}`,
      targetRef: rec.toolName,
      riskLevel: rec.riskLevel,
      status: effectiveStatus,
      workspaceStatus,
      hasChangeRequest,
      changeRequestCount: stats.changeRequestCount,
      commentCount: stats.commentCount,
      payloadPreviewRedacted: redactMcpSecrets(rec.argsPreviewRedacted ?? {}),
      argsSha256: rec.argsSha256,
      toolSchemaHash: rec.toolSchemaHash,
      idempotencyKey: null,
      requestedByUserId: rec.requestedByUserId,
      assignedToUserId: meta.assignedToUserId ?? null,
      escalationLevel: meta.escalationLevel ?? 0,
      slaDueAt,
      isOverdue,
      decisionNote: rec.decisionNote ? redactMcpSecrets(rec.decisionNote) : null,
      decidedByUserId: rec.decidedByUserId,
      decidedAt: rec.decidedAt,
      consumedAt: rec.consumedAt,
      expiresAt: rec.expiresAt,
      createdAt: rec.createdAt,
      executionNote: EXECUTION_NOTICE,
    };
  }

  public async listInbox(filter: InboxFilter): Promise<ApprovalCursorPage<UnifiedApprovalItem>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, filter.limit ?? 25), 100);
    const cursor = decodeCursor(filter.cursor);

    const unified: UnifiedApprovalItem[] = [];

    if (this.dbManager?.isConfigured()) {
      try {
        const db = this.dbManager.getDb();
        const agentRows = await db
          .select()
          .from(approvalRequests)
          .where(eq(approvalRequests.tenantId, filter.tenantId))
          .orderBy(desc(approvalRequests.createdAt))
          .limit(200);

        const mcpRows = await db
          .select()
          .from(mcpApprovals)
          .where(eq(mcpApprovals.tenantId, filter.tenantId))
          .orderBy(desc(mcpApprovals.createdAt))
          .limit(200);

        const mcpById = new Map(mcpRows.map((m) => [m.id, m]));
        const linkedMcpIds = new Set<string>();

        for (const row of agentRows) {
          if (row.mcpApprovalId) linkedMcpIds.add(row.mcpApprovalId);
          const linked = row.mcpApprovalId ? mcpById.get(row.mcpApprovalId) ?? null : null;
          unified.push(
            await this.buildUnifiedFromAgent(
              {
                id: row.id,
                tenantId: row.tenantId,
                agentRunId: row.agentRunId,
                stepId: row.stepId,
                requestedByUserId: row.requestedByUser,
                actionType: row.actionType as AgentApprovalRecord['actionType'],
                targetRef: row.targetRef,
                payloadPreviewRedacted: (row.payloadPreview ?? {}) as Record<string, unknown>,
                argsSha256: row.argsSha256,
                idempotencyKey: row.idempotencyKey,
                mcpApprovalId: row.mcpApprovalId,
                riskLevel: row.riskLevel as AgentApprovalRecord['riskLevel'],
                status: row.status as AgentApprovalRecord['status'],
                decisionNote: row.decisionNote,
                decidedByUserId: row.decidedByUser,
                decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
                consumedAt: row.consumedAt ? row.consumedAt.toISOString() : null,
                expiresAt: row.expiresAt.toISOString(),
                createdAt: row.createdAt.toISOString(),
              },
              linked
                ? {
                    id: linked.id,
                    tenantId: linked.tenantId,
                    serverId: linked.serverId,
                    toolId: linked.toolId,
                    toolName: linked.toolName,
                    requestedByUserId: linked.requestedByUserId,
                    conversationId: linked.conversationId ?? null,
                    argsPreviewRedacted: (linked.argsPreviewRedacted ?? {}) as Record<string, unknown>,
                    argsSha256: linked.argsSha256,
                    toolSchemaHash: linked.toolSchemaHash,
                    classification: linked.classification as McpApprovalRecord['classification'],
                    riskLevel: linked.riskLevel as McpApprovalRecord['riskLevel'],
                    reason: linked.reason ?? null,
                    status: linked.status as McpApprovalRecord['status'],
                    decisionNote: linked.decisionNote ?? null,
                    decidedByUserId: linked.decidedByUserId ?? null,
                    decidedAt: linked.decidedAt ? linked.decidedAt.toISOString() : null,
                    consumedAt: linked.consumedAt ? linked.consumedAt.toISOString() : null,
                    expiresAt: linked.expiresAt.toISOString(),
                    createdAt: linked.createdAt.toISOString(),
                  }
                : null,
              {
                sourceType: row.sourceType as ApprovalSourceType,
                sourceRefId: row.sourceRefId,
                assignedToUserId: row.assignedToUserId,
                escalationLevel: row.escalationLevel,
                slaDueAt: row.slaDueAt ? row.slaDueAt.toISOString() : null,
              }
            )
          );
        }

        for (const m of mcpRows) {
          if (linkedMcpIds.has(m.id)) continue;
          unified.push(
            await this.buildUnifiedFromMcp(
              {
                id: m.id,
                tenantId: m.tenantId,
                serverId: m.serverId,
                toolId: m.toolId,
                toolName: m.toolName,
                requestedByUserId: m.requestedByUserId,
                conversationId: m.conversationId ?? null,
                argsPreviewRedacted: (m.argsPreviewRedacted ?? {}) as Record<string, unknown>,
                argsSha256: m.argsSha256,
                toolSchemaHash: m.toolSchemaHash,
                classification: m.classification as McpApprovalRecord['classification'],
                riskLevel: m.riskLevel as McpApprovalRecord['riskLevel'],
                reason: m.reason ?? null,
                status: m.status as McpApprovalRecord['status'],
                decisionNote: m.decisionNote ?? null,
                decidedByUserId: m.decidedByUserId ?? null,
                decidedAt: m.decidedAt ? m.decidedAt.toISOString() : null,
                consumedAt: m.consumedAt ? m.consumedAt.toISOString() : null,
                expiresAt: m.expiresAt.toISOString(),
                createdAt: m.createdAt.toISOString(),
              },
              {
                assignedToUserId: m.assignedToUserId,
                escalationLevel: m.escalationLevel,
                slaDueAt: m.slaDueAt ? m.slaDueAt.toISOString() : null,
              }
            )
          );
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while querying unified approval inbox (fail-closed)'
        );
      }
    } else {
      const agentList = await this.agentApprovals.listApprovals({
        tenantId: filter.tenantId,
        limit: 200,
      });
      const mcpList = await this.mcpPermissions.listApprovals({
        tenantId: filter.tenantId,
        limit: 200,
      });
      const mcpById = new Map(mcpList.map((m) => [m.id, m]));
      const linkedMcpIds = new Set<string>();

      for (const a of agentList) {
        if (a.mcpApprovalId) linkedMcpIds.add(a.mcpApprovalId);
        const linked = a.mcpApprovalId ? mcpById.get(a.mcpApprovalId) ?? null : null;
        unified.push(await this.buildUnifiedFromAgent(a, linked));
      }
      for (const m of mcpList) {
        if (linkedMcpIds.has(m.id)) continue;
        unified.push(await this.buildUnifiedFromMcp(m));
      }
    }

    const fromMs = filter.from ? Date.parse(filter.from) : null;
    const toMs = filter.to ? Date.parse(filter.to) : null;
    const q = filter.search?.trim().toLowerCase() ?? '';

    const filtered = unified.filter((item) => {
      if (filter.status) {
        if (filter.status === 'changes_requested') {
          if (item.workspaceStatus !== 'changes_requested') return false;
        } else if (filter.status === 'pending') {
          if (item.status !== 'pending') return false;
        } else if (item.workspaceStatus !== filter.status && item.status !== filter.status) {
          return false;
        }
      }
      if (filter.sourceType && item.sourceType !== filter.sourceType) return false;
      if (filter.riskLevel && item.riskLevel !== filter.riskLevel) return false;
      if (filter.assignedToMe && filter.actorUserId && item.assignedToUserId !== filter.actorUserId) {
        return false;
      }
      if (filter.decidedByMe && filter.actorUserId && item.decidedByUserId !== filter.actorUserId) {
        return false;
      }
      if (filter.requestedByUserId && item.requestedByUserId !== filter.requestedByUserId) {
        return false;
      }
      const createdMs = Date.parse(item.createdAt);
      if (fromMs !== null && !Number.isNaN(fromMs) && createdMs < fromMs) return false;
      if (toMs !== null && !Number.isNaN(toMs) && createdMs > toMs) return false;
      if (q) {
        const hay = `${item.id} ${item.targetRef} ${item.actionType} ${item.toolName ?? ''} ${item.requestedByUserId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort(compareInboxItems);
    const afterCursor = cursor ? filtered.filter((item) => isAfterCursor(item, cursor)) : filtered;
    const slice = afterCursor.slice(0, limit + 1);
    const hasMore = slice.length > limit;
    const pageData = hasMore ? slice.slice(0, limit) : slice;
    const nextCursor = hasMore && pageData.length > 0 ? encodeCursor(pageData[pageData.length - 1]!) : null;

    return {
      data: pageData,
      page: { nextCursor, hasMore },
    };
  }

  public async getItem(
    targetType: ApprovalTargetType,
    approvalId: string,
    tenantId: string
  ): Promise<UnifiedApprovalItem> {
    this.assertDbOrDev();
    if (targetType === 'approval_request') {
      const rec = await this.agentApprovals.getApproval(approvalId, tenantId);
      let linkedMcp: McpApprovalRecord | null = null;
      if (rec.mcpApprovalId) {
        try {
          linkedMcp = await this.mcpPermissions.getApproval(rec.mcpApprovalId, tenantId);
        } catch {
          linkedMcp = null;
        }
      }
      if (this.dbManager?.isConfigured()) {
        const [row] = await this.dbManager
          .getDb()
          .select({
            sourceType: approvalRequests.sourceType,
            sourceRefId: approvalRequests.sourceRefId,
            assignedToUserId: approvalRequests.assignedToUserId,
            escalationLevel: approvalRequests.escalationLevel,
            slaDueAt: approvalRequests.slaDueAt,
          })
          .from(approvalRequests)
          .where(and(eq(approvalRequests.id, approvalId), eq(approvalRequests.tenantId, tenantId)))
          .limit(1);
        return this.buildUnifiedFromAgent(
          rec,
          linkedMcp,
          row
            ? {
                sourceType: row.sourceType as ApprovalSourceType,
                sourceRefId: row.sourceRefId,
                assignedToUserId: row.assignedToUserId,
                escalationLevel: row.escalationLevel,
                slaDueAt: row.slaDueAt ? row.slaDueAt.toISOString() : null,
              }
            : undefined
        );
      }
      return this.buildUnifiedFromAgent(rec, linkedMcp);
    }

    const rec = await this.mcpPermissions.getApproval(approvalId, tenantId);
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select({
          assignedToUserId: mcpApprovals.assignedToUserId,
          escalationLevel: mcpApprovals.escalationLevel,
          slaDueAt: mcpApprovals.slaDueAt,
        })
        .from(mcpApprovals)
        .where(and(eq(mcpApprovals.id, approvalId), eq(mcpApprovals.tenantId, tenantId)))
        .limit(1);
      return this.buildUnifiedFromMcp(
        rec,
        row
          ? {
              assignedToUserId: row.assignedToUserId,
              escalationLevel: row.escalationLevel,
              slaDueAt: row.slaDueAt ? row.slaDueAt.toISOString() : null,
            }
          : undefined
      );
    }
    return this.buildUnifiedFromMcp(rec);
  }

  public async getDetail(input: {
    targetType: ApprovalTargetType;
    approvalId: string;
    actor: HitlActorContext;
  }): Promise<{
    item: UnifiedApprovalItem;
    comments: ApprovalReviewCommentRecord[];
    escalations: ApprovalEscalationRecord[];
    auditEvents: ApprovalAuditTimelineEntry[];
  }> {
    const item = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);

    // Mandatory read audit on critical approvals (fails closed if audit unavailable)
    if (item.riskLevel === 'critical') {
      await this.recordAudit({
        actorUserId: input.actor.userId,
        actorRole: input.actor.role,
        tenantId: input.actor.tenantId,
        eventType: 'approval.critical_viewed',
        resourceType: input.targetType,
        resourceId: item.id,
        outcome: 'allowed',
        requestId: input.actor.requestId,
        details: { riskLevel: item.riskLevel, sourceType: item.sourceType },
      });
    }

    const comments = await this.listComments(input.actor.tenantId, input.targetType, item.id);
    const escalations = await this.escalationService.listEscalations(
      input.actor.tenantId,
      input.targetType,
      item.id
    );
    const auditEvents = await this.listAuditEventsForTarget(
      input.actor.tenantId,
      item.id,
      item.mcpApprovalId
    );

    return { item, comments, escalations, auditEvents };
  }

  /**
   * Authoritative decision entrypoint.
   * Delegates EXCLUSIVELY to Phase 4 McpPermissionEngine or Phase 5 AgentApprovalService
   * (which commits linked approval_requests + mcp_approvals inside one PostgreSQL tx).
   */
  public async decide(input: {
    targetType: ApprovalTargetType;
    approvalId: string;
    decision: 'approved' | 'rejected';
    rationale?: string;
    actor: HitlActorContext;
  }): Promise<UnifiedApprovalItem> {
    this.assertDbOrDev();
    this.assertHumanDecisionActor(input.actor);

    const existing = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);
    const trimmedRationale = input.rationale ? input.rationale.trim() : '';

    if (
      (existing.riskLevel === 'high' ||
        existing.riskLevel === 'critical' ||
        input.decision === 'rejected') &&
      trimmedRationale.length < 3
    ) {
      throw new ValidationError(
        'A reviewer rationale (min 3 characters) is required for rejections and high/critical risk decisions'
      );
    }

    if (existing.consumedAt) {
      throw new ConflictError('Approval has already been consumed and cannot be re-decided');
    }

    const safeRationale = trimmedRationale
      ? redactMcpSecrets(trimmedRationale).slice(0, 500)
      : undefined;

    if (input.targetType === 'approval_request') {
      await this.agentApprovals.decideApproval({
        approvalId: input.approvalId,
        tenantId: input.actor.tenantId,
        decision: input.decision,
        decisionNote: safeRationale,
        decidedByUserId: input.actor.userId,
        decidedByRole: input.actor.role,
        isAgentActor: input.actor.isAgentActor,
        requestId: input.actor.requestId,
      });
    } else {
      await this.mcpPermissions.decideApproval({
        approvalId: input.approvalId,
        tenantId: input.actor.tenantId,
        decision: input.decision,
        decisionNote: safeRationale ?? null,
        decidedByUserId: input.actor.userId,
        decidedByRole: input.actor.role,
        isAgentActor: input.actor.isAgentActor,
        requestId: input.actor.requestId,
      });
    }

    // Track workspace audit event locally in dev mode (mandatory audit already wrote above in Phase 4/5)
    if (!this.dbManager?.isConfigured()) {
      this.devAuditTrail.push({
        tenantId: input.actor.tenantId,
        entry: {
          id: crypto.randomUUID(),
          eventType:
            input.targetType === 'approval_request'
              ? `agent.approval_${input.decision}`
              : `mcp.approval_${input.decision}`,
          actorUserId: input.actor.userId,
          actorRole: input.actor.role,
          resourceType: input.targetType,
          resourceId: input.approvalId,
          outcome: input.decision,
          requestId: input.actor.requestId ?? null,
          details: { rationaleProvided: Boolean(safeRationale), riskLevel: existing.riskLevel },
          createdAt: new Date().toISOString(),
        },
      });
    }

    if (safeRationale) {
      await this.insertCommentRecord({
        tenantId: input.actor.tenantId,
        targetType: input.targetType,
        targetId: input.approvalId,
        authorUserId: input.actor.userId,
        authorRole: input.actor.role,
        commentType: 'decision_rationale',
        body: safeRationale,
      });
    }

    const updated = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);

    if (this.onApprovalDecided) {
      await this.onApprovalDecided({
        item: updated,
        decision: input.decision,
        decidedByUserId: input.actor.userId,
        requestId: input.actor.requestId,
      });
    }

    return updated;
  }

  /**
   * Appends a `change_request` review comment.
   * HARD INVARIANT: NEVER flips status to `approved` and NEVER triggers execution.
   */
  public async requestChanges(input: {
    targetType: ApprovalTargetType;
    approvalId: string;
    note: string;
    actor: HitlActorContext;
  }): Promise<{ comment: ApprovalReviewCommentRecord; item: UnifiedApprovalItem }> {
    this.assertDbOrDev();
    this.assertHumanDecisionActor(input.actor);

    const existing = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);
    if (existing.status !== 'pending') {
      throw new ConflictError(`Cannot request changes on "${existing.status}" approval`);
    }
    if (Date.parse(existing.expiresAt) <= Date.now()) {
      throw new ConflictError('Cannot request changes on an expired approval');
    }

    const trimmed = input.note.trim();
    if (trimmed.length < 3 || trimmed.length > 4000) {
      throw new ValidationError('Change request explanation must be between 3 and 4000 characters');
    }

    const comment = await this.insertCommentRecord({
      tenantId: input.actor.tenantId,
      targetType: input.targetType,
      targetId: input.approvalId,
      authorUserId: input.actor.userId,
      authorRole: input.actor.role,
      commentType: 'change_request',
      body: trimmed,
    });

    await this.recordAudit({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      tenantId: input.actor.tenantId,
      eventType: 'approval.changes_requested',
      resourceType: input.targetType,
      resourceId: input.approvalId,
      outcome: 'allowed',
      requestId: input.actor.requestId,
      details: { commentId: comment.id, statusPreserved: 'pending' },
    });

    const item = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);
    return { comment, item };
  }

  public async addComment(input: {
    targetType: ApprovalTargetType;
    approvalId: string;
    body: string;
    actor: HitlActorContext;
  }): Promise<ApprovalReviewCommentRecord> {
    this.assertDbOrDev();
    this.assertHumanViewActor(input.actor);

    // Ensure target exists in caller tenant (throws 403/404 on cross-tenant IDOR)
    await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);

    const trimmed = input.body.trim();
    if (trimmed.length < 1 || trimmed.length > 4000) {
      throw new ValidationError('Comment body must be between 1 and 4000 characters');
    }

    const comment = await this.insertCommentRecord({
      tenantId: input.actor.tenantId,
      targetType: input.targetType,
      targetId: input.approvalId,
      authorUserId: input.actor.userId,
      authorRole: input.actor.role,
      commentType: 'note',
      body: trimmed,
    });

    await this.recordAudit({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      tenantId: input.actor.tenantId,
      eventType: 'approval.comment_added',
      resourceType: input.targetType,
      resourceId: input.approvalId,
      outcome: 'allowed',
      requestId: input.actor.requestId,
      details: { commentId: comment.id },
    });
    return comment;
  }

  public async assign(input: {
    targetType: ApprovalTargetType;
    approvalId: string;
    assignedToUserId: string;
    actor: HitlActorContext;
  }): Promise<UnifiedApprovalItem> {
    this.assertDbOrDev();
    this.assertHumanDecisionActor(input.actor);

    const assigneeId = input.assignedToUserId.trim();
    if (!assigneeId) {
      throw new ValidationError('assignedToUserId is required');
    }

    const existing = await this.getItem(input.targetType, input.approvalId, input.actor.tenantId);
    if (existing.status !== 'pending') {
      throw new ConflictError(`Cannot assign "${existing.status}" approval`);
    }

    // Verify assignee exists, is active, and holds reviewer authority (approvals.decide)
    if (this.assigneeResolver) {
      const targetUser = await this.assigneeResolver({
        tenantId: input.actor.tenantId,
        userId: assigneeId,
      });
      if (!targetUser || !targetUser.isActive || !['ADMIN', 'SUPER_ADMIN'].includes(targetUser.role)) {
        throw new ForbiddenError(
          'Assignee must be an active ADMIN or SUPER_ADMIN reviewer in the same tenant'
        );
      }
    } else if (this.dbManager?.isConfigured()) {
      const isOrgTenant =
        input.actor.tenantId !== 'default' && !input.actor.tenantId.startsWith('user:');
      if (this.strictMode && isOrgTenant) {
        throw new ServiceUnavailableError(
          'Tenant-scoped approvalAssigneeResolver is required for org-tenant assignment in strict mode (fail-closed)'
        );
      }
      if (!isUuid(assigneeId)) {
        throw new ValidationError('assignedToUserId must be a valid user UUID');
      }
      const [userRow] = await this.dbManager
        .getDb()
        .select({ id: users.id, role: users.role, isActive: users.isActive })
        .from(users)
        .where(eq(users.id, assigneeId))
        .limit(1);
      if (!userRow || !userRow.isActive || !['ADMIN', 'SUPER_ADMIN'].includes(userRow.role)) {
        throw new ForbiddenError(
          'Assignee must be an active ADMIN or SUPER_ADMIN reviewer'
        );
      }
    }

    if (this.dbManager?.isConfigured()) {
      try {
        if (input.targetType === 'approval_request') {
          await this.dbManager
            .getDb()
            .update(approvalRequests)
            .set({ assignedToUserId: assigneeId })
            .where(
              and(
                eq(approvalRequests.id, input.approvalId),
                eq(approvalRequests.tenantId, input.actor.tenantId)
              )
            );
        } else {
          await this.dbManager
            .getDb()
            .update(mcpApprovals)
            .set({ assignedToUserId: assigneeId })
            .where(
              and(
                eq(mcpApprovals.id, input.approvalId),
                eq(mcpApprovals.tenantId, input.actor.tenantId)
              )
            );
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while assigning approval reviewer (fail-closed)'
        );
      }
    } else {
      const key = `${input.targetType}:${input.approvalId}`;
      this.devMeta.set(key, { ...(this.devMeta.get(key) ?? {}), assignedToUserId: assigneeId });
    }

    await this.recordAudit({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      tenantId: input.actor.tenantId,
      eventType: 'approval.assigned',
      resourceType: input.targetType,
      resourceId: input.approvalId,
      outcome: 'allowed',
      requestId: input.actor.requestId,
      details: { assignedToUserId: assigneeId },
    });

    return this.getItem(input.targetType, input.approvalId, input.actor.tenantId);
  }

  public async listComments(
    tenantId: string,
    targetType: ApprovalTargetType,
    targetId: string
  ): Promise<ApprovalReviewCommentRecord[]> {
    if (this.dbManager?.isConfigured()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(approvalReviewComments)
          .where(
            and(
              eq(approvalReviewComments.tenantId, tenantId),
              eq(approvalReviewComments.approvalTargetType, targetType),
              eq(approvalReviewComments.approvalTargetId, targetId)
            )
          )
          .orderBy(asc(approvalReviewComments.createdAt));
        return rows.map(mapCommentRow);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while loading review comments (fail-closed)'
        );
      }
    }
    const key = `${tenantId}:${targetType}:${targetId}`;
    return [...(this.devComments.get(key) ?? [])];
  }

  private async insertCommentRecord(input: {
    tenantId: string;
    targetType: ApprovalTargetType;
    targetId: string;
    authorUserId: string;
    authorRole: PlatformRole;
    commentType: ApprovalCommentType;
    body: string;
  }): Promise<ApprovalReviewCommentRecord> {
    const bodyRedacted = redactMcpSecrets(input.body).slice(0, 4000);
    const now = new Date();

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(approvalReviewComments)
          .values({
            tenantId: input.tenantId,
            approvalTargetType: input.targetType,
            approvalTargetId: input.targetId,
            authorUserId: input.authorUserId,
            authorRole: input.authorRole,
            commentType: input.commentType,
            bodyRedacted,
          })
          .returning();
        if (!row) throw new Error('approval_review_comments insert returned no row');
        return mapCommentRow(row);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while persisting review comment (fail-closed)'
        );
      }
    }

    const rec: ApprovalReviewCommentRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      approvalTargetType: input.targetType,
      approvalTargetId: input.targetId,
      authorUserId: input.authorUserId,
      authorRole: input.authorRole,
      commentType: input.commentType,
      bodyRedacted,
      createdAt: now.toISOString(),
    };
    const key = `${input.tenantId}:${input.targetType}:${input.targetId}`;
    const list = this.devComments.get(key) ?? [];
    list.push(rec);
    this.devComments.set(key, list);
    return rec;
  }

  private async listAuditEventsForTarget(
    tenantId: string,
    approvalId: string,
    linkedMcpId?: string | null
  ): Promise<ApprovalAuditTimelineEntry[]> {
    const ids = [approvalId];
    if (linkedMcpId && linkedMcpId !== approvalId) ids.push(linkedMcpId);

    if (this.dbManager?.isConfigured()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(auditLogs)
          .where(inArray(auditLogs.resourceId, ids))
          .orderBy(asc(auditLogs.createdAt))
          .limit(100);
        return rows
          .filter((r) => {
            const det = (r.details ?? {}) as Record<string, unknown>;
            return !det.tenantId || det.tenantId === tenantId;
          })
          .map((r) => ({
            id: r.id,
            eventType: r.eventType,
            actorUserId: r.actorUserId,
            actorRole: r.actorRole,
            resourceType: r.resourceType,
            resourceId: r.resourceId,
            outcome: r.outcome,
            requestId: r.requestId,
            details: redactMcpSecrets((r.details ?? {}) as Record<string, unknown>),
            createdAt: r.createdAt.toISOString(),
          }));
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while loading approval audit trail (fail-closed)'
        );
      }
    }

    return this.devAuditTrail
      .filter((r) => r.tenantId === tenantId && r.entry.resourceId && ids.includes(r.entry.resourceId))
      .map((r) => r.entry);
  }
}

function mapCommentRow(
  row: typeof approvalReviewComments.$inferSelect
): ApprovalReviewCommentRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    approvalTargetType: row.approvalTargetType as ApprovalTargetType,
    approvalTargetId: row.approvalTargetId,
    authorUserId: row.authorUserId,
    authorRole: row.authorRole,
    commentType: row.commentType as ApprovalCommentType,
    bodyRedacted: row.bodyRedacted,
    createdAt: row.createdAt.toISOString(),
  };
}
