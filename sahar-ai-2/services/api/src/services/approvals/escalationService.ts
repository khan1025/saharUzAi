import crypto from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import type {
  ApprovalEscalationAction,
  ApprovalEscalationPolicyRecord,
  ApprovalEscalationRecord,
  ApprovalPolicyRiskLevel,
  ApprovalTargetType,
  PlatformRole,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import {
  approvalEscalationPolicies,
  approvalEscalations,
  approvalRequests,
  mcpApprovals,
} from '../../db/schema.js';
import {
  AppError,
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentApprovalService } from '../agents/approvals.js';
import type { AgentAuditService } from '../agents/audit.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { McpPermissionEngine } from '../mcp/permissions.js';

const DEFAULT_POLICIES: ReadonlyArray<{
  riskLevel: ApprovalPolicyRiskLevel;
  warnAfterSeconds: number;
  escalateAfterSeconds: number;
  maxTtlSeconds: number;
  escalateToRole: 'ADMIN' | 'SUPER_ADMIN';
}> = [
  {
    riskLevel: 'medium',
    warnAfterSeconds: 900,
    escalateAfterSeconds: 1800,
    maxTtlSeconds: 3600,
    escalateToRole: 'ADMIN',
  },
  {
    riskLevel: 'high',
    warnAfterSeconds: 300,
    escalateAfterSeconds: 900,
    maxTtlSeconds: 1800,
    escalateToRole: 'SUPER_ADMIN',
  },
  {
    riskLevel: 'critical',
    warnAfterSeconds: 120,
    escalateAfterSeconds: 300,
    maxTtlSeconds: 900,
    escalateToRole: 'SUPER_ADMIN',
  },
];

/**
 * HITL SLA Escalation & Timeout Service.
 * HARD INVARIANT: timeout ALWAYS resolves to `expired` (deny / fail-closed) —
 * NEVER auto-approve. All escalation entries are append-only.
 */
export class ApprovalEscalationService {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: AgentAuditService;
  private readonly agentApprovals: AgentApprovalService;
  private readonly mcpPermissions: McpPermissionEngine;
  private readonly strictMode: boolean;

  private readonly devPolicies = new Map<string, ApprovalEscalationPolicyRecord>();
  private readonly devEscalations = new Map<string, ApprovalEscalationRecord[]>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: AgentAuditService;
    agentApprovals: AgentApprovalService;
    mcpPermissions: McpPermissionEngine;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.agentApprovals = deps.agentApprovals;
    this.mcpPermissions = deps.mcpPermissions;
    this.strictMode = deps.strictMode;
  }

  public async listPolicies(tenantId: string): Promise<ApprovalEscalationPolicyRecord[]> {
    if (this.dbManager?.isConfigured()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(approvalEscalationPolicies)
          .where(eq(approvalEscalationPolicies.tenantId, tenantId));
        return this.mergeWithDefaults(tenantId, rows.map(mapPolicyRow));
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while loading approval SLA policies (fail-closed)'
        );
      }
    }
    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for approval SLA policies (fail-closed)'
      );
    }
    const existing: ApprovalEscalationPolicyRecord[] = [];
    for (const p of this.devPolicies.values()) {
      if (p.tenantId === tenantId) existing.push(p);
    }
    return this.mergeWithDefaults(tenantId, existing);
  }

  private mergeWithDefaults(
    tenantId: string,
    existing: ApprovalEscalationPolicyRecord[]
  ): ApprovalEscalationPolicyRecord[] {
    const byRisk = new Map(existing.map((p) => [p.riskLevel, p]));
    const nowIso = new Date().toISOString();
    return DEFAULT_POLICIES.map((def) => {
      const found = byRisk.get(def.riskLevel);
      if (found) return found;
      return {
        id: `default-${tenantId}-${def.riskLevel}`,
        tenantId,
        riskLevel: def.riskLevel,
        warnAfterSeconds: def.warnAfterSeconds,
        escalateAfterSeconds: def.escalateAfterSeconds,
        maxTtlSeconds: def.maxTtlSeconds,
        escalateToRole: def.escalateToRole,
        onTimeout: 'expire_deny',
        isEnabled: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
  }

  public async upsertPolicy(input: {
    tenantId: string;
    riskLevel: ApprovalPolicyRiskLevel;
    warnAfterSeconds: number;
    escalateAfterSeconds: number;
    maxTtlSeconds: number;
    escalateToRole: 'ADMIN' | 'SUPER_ADMIN';
    onTimeout?: string;
    isEnabled?: boolean;
    actorUserId: string;
    actorRole: PlatformRole;
    isAgentActor: boolean;
    requestId?: string | null;
  }): Promise<ApprovalEscalationPolicyRecord> {
    if (input.isAgentActor) {
      throw new ForbiddenError('AI agents cannot modify approval escalation policies');
    }
    if (!['SUPER_ADMIN', 'ADMIN'].includes(input.actorRole)) {
      throw new ForbiddenError('Only ADMIN or SUPER_ADMIN may update approval escalation policies');
    }
    if (input.onTimeout !== undefined && input.onTimeout !== 'expire_deny') {
      throw new ValidationError(
        'onTimeout MUST be "expire_deny"; timeout auto-approval is strictly forbidden'
      );
    }
    if (
      !Number.isInteger(input.warnAfterSeconds) ||
      input.warnAfterSeconds <= 0 ||
      !Number.isInteger(input.escalateAfterSeconds) ||
      input.escalateAfterSeconds <= input.warnAfterSeconds ||
      !Number.isInteger(input.maxTtlSeconds) ||
      input.maxTtlSeconds < input.escalateAfterSeconds
    ) {
      throw new ValidationError(
        'SLA thresholds must satisfy 0 < warnAfterSeconds < escalateAfterSeconds <= maxTtlSeconds'
      );
    }

    const now = new Date();
    const isEnabled = input.isEnabled ?? true;

    let saved: ApprovalEscalationPolicyRecord;
    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(approvalEscalationPolicies)
          .values({
            tenantId: input.tenantId,
            riskLevel: input.riskLevel,
            warnAfterSeconds: input.warnAfterSeconds,
            escalateAfterSeconds: input.escalateAfterSeconds,
            maxTtlSeconds: input.maxTtlSeconds,
            escalateToRole: input.escalateToRole,
            onTimeout: 'expire_deny',
            isEnabled,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [
              approvalEscalationPolicies.tenantId,
              approvalEscalationPolicies.riskLevel,
            ],
            set: {
              warnAfterSeconds: input.warnAfterSeconds,
              escalateAfterSeconds: input.escalateAfterSeconds,
              maxTtlSeconds: input.maxTtlSeconds,
              escalateToRole: input.escalateToRole,
              onTimeout: 'expire_deny',
              isEnabled,
              updatedAt: now,
            },
          })
          .returning();
        if (!row) throw new Error('approval_escalation_policies upsert returned no row');
        saved = mapPolicyRow(row);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while saving approval escalation policy (fail-closed)'
        );
      }
    } else if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for approval escalation policies (fail-closed)'
      );
    } else {
      const key = `${input.tenantId}:${input.riskLevel}`;
      const existing = this.devPolicies.get(key);
      saved = {
        id: existing?.id ?? crypto.randomUUID(),
        tenantId: input.tenantId,
        riskLevel: input.riskLevel,
        warnAfterSeconds: input.warnAfterSeconds,
        escalateAfterSeconds: input.escalateAfterSeconds,
        maxTtlSeconds: input.maxTtlSeconds,
        escalateToRole: input.escalateToRole,
        onTimeout: 'expire_deny',
        isEnabled,
        createdAt: existing?.createdAt ?? now.toISOString(),
        updatedAt: now.toISOString(),
      };
      this.devPolicies.set(key, saved);
    }

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'approval.policy_updated',
      resourceType: 'approval_escalation_policy',
      resourceId: `${input.tenantId}:${input.riskLevel}`,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        riskLevel: saved.riskLevel,
        warnAfterSeconds: saved.warnAfterSeconds,
        escalateAfterSeconds: saved.escalateAfterSeconds,
        maxTtlSeconds: saved.maxTtlSeconds,
        escalateToRole: saved.escalateToRole,
        onTimeout: 'expire_deny',
        isEnabled: saved.isEnabled,
      },
    });
    return saved;
  }

  public async listEscalations(
    tenantId: string,
    targetType: ApprovalTargetType,
    targetId: string
  ): Promise<ApprovalEscalationRecord[]> {
    if (this.dbManager?.isConfigured()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(approvalEscalations)
          .where(
            and(
              eq(approvalEscalations.tenantId, tenantId),
              eq(approvalEscalations.approvalTargetType, targetType),
              eq(approvalEscalations.approvalTargetId, targetId)
            )
          )
          .orderBy(asc(approvalEscalations.createdAt));
        return rows.map(mapEscalationRow);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while loading approval escalations (fail-closed)'
        );
      }
    }
    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for approval escalations (fail-closed)'
      );
    }
    const key = `${tenantId}:${targetType}:${targetId}`;
    return [...(this.devEscalations.get(key) ?? [])];
  }

  public async recordEscalation(input: {
    tenantId: string;
    targetType: ApprovalTargetType;
    targetId: string;
    fromLevel: number;
    toLevel: number;
    escalatedToRole: 'ADMIN' | 'SUPER_ADMIN';
    reason: string;
    actionTaken: ApprovalEscalationAction;
    actorUserId: string | null;
    actorRole: PlatformRole | null;
    requestId?: string | null;
  }): Promise<ApprovalEscalationRecord> {
    const safeReason = redactMcpSecrets(input.reason).slice(0, 500);
    const now = new Date();
    let rec: ApprovalEscalationRecord;

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(approvalEscalations)
          .values({
            tenantId: input.tenantId,
            approvalTargetType: input.targetType,
            approvalTargetId: input.targetId,
            fromLevel: input.fromLevel,
            toLevel: input.toLevel,
            escalatedToRole: input.escalatedToRole,
            reason: safeReason,
            actionTaken: input.actionTaken,
          })
          .returning();
        if (!row) throw new Error('approval_escalations insert returned no row');
        rec = mapEscalationRow(row);

        // Update escalation metadata on target record without altering status or human checks
        if (input.actionTaken === 'escalated') {
          if (input.targetType === 'approval_request') {
            await this.dbManager
              .getDb()
              .update(approvalRequests)
              .set({ escalationLevel: input.toLevel })
              .where(
                and(
                  eq(approvalRequests.id, input.targetId),
                  eq(approvalRequests.tenantId, input.tenantId),
                  eq(approvalRequests.status, 'pending')
                )
              );
          } else {
            await this.dbManager
              .getDb()
              .update(mcpApprovals)
              .set({ escalationLevel: input.toLevel })
              .where(
                and(
                  eq(mcpApprovals.id, input.targetId),
                  eq(mcpApprovals.tenantId, input.tenantId),
                  eq(mcpApprovals.status, 'pending')
                )
              );
          }
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database unavailable while recording approval escalation (fail-closed)'
        );
      }
    } else if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for approval escalations (fail-closed)'
      );
    } else {
      rec = {
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        approvalTargetType: input.targetType,
        approvalTargetId: input.targetId,
        fromLevel: input.fromLevel,
        toLevel: input.toLevel,
        escalatedToRole: input.escalatedToRole,
        reason: safeReason,
        actionTaken: input.actionTaken,
        createdAt: now.toISOString(),
      };
      const key = `${input.tenantId}:${input.targetType}:${input.targetId}`;
      const list = this.devEscalations.get(key) ?? [];
      list.push(rec);
      this.devEscalations.set(key, list);
    }

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType:
        input.actionTaken === 'expired_denied'
          ? 'approval.expired_auto_denied'
          : input.actionTaken === 'escalated'
            ? 'approval.escalated'
            : 'approval.sla_warned',
      resourceType: input.targetType,
      resourceId: input.targetId,
      outcome: input.actionTaken === 'expired_denied' ? 'denied' : 'allowed',
      requestId: input.requestId,
      details: {
        fromLevel: input.fromLevel,
        toLevel: input.toLevel,
        escalatedToRole: input.escalatedToRole,
        reason: safeReason,
        actionTaken: input.actionTaken,
      },
    });
    return rec;
  }

  /**
   * Evaluates pending approvals for a tenant against SLA policies.
   * Overdue items ALWAYS expire (deny / fail-closed) — NEVER auto-approve.
   */
  public async evaluatePendingEscalations(input: {
    tenantId: string;
    now?: Date;
    actorUserId: string | null;
    actorRole: PlatformRole | null;
    requestId?: string | null;
    getEscalationLevel?: (targetType: ApprovalTargetType, targetId: string) => number;
    setEscalationLevel?: (targetType: ApprovalTargetType, targetId: string, level: number) => void;
  }): Promise<{ warned: number; escalated: number; expiredDenied: number }> {
    const now = input.now ?? new Date();
    const policies = await this.listPolicies(input.tenantId);
    const byRisk = new Map(policies.map((p) => [p.riskLevel, p]));

    let warned = 0;
    let escalated = 0;
    let expiredDenied = 0;

    const agentList = await this.agentApprovals.listApprovals({
      tenantId: input.tenantId,
      status: 'pending',
      limit: 200,
    });
    const mcpList = await this.mcpPermissions.listApprovals({
      tenantId: input.tenantId,
      status: 'pending',
      limit: 200,
    });

    const evaluateOne = async (
      targetType: ApprovalTargetType,
      id: string,
      riskLevel: string,
      createdAtIso: string,
      expiresAtIso: string
    ) => {
      const normalizedRisk: ApprovalPolicyRiskLevel =
        riskLevel === 'critical' ? 'critical' : riskLevel === 'high' ? 'high' : 'medium';
      const policy = byRisk.get(normalizedRisk);
      if (!policy || !policy.isEnabled) return;

      const existingHistory = await this.listEscalations(input.tenantId, targetType, id);
      const currentLevel =
        input.getEscalationLevel?.(targetType, id) ??
        existingHistory.reduce((max, e) => Math.max(max, e.toLevel), 0);

      const ageSec = (now.getTime() - Date.parse(createdAtIso)) / 1000;
      const isExpired = Date.parse(expiresAtIso) <= now.getTime() || ageSec >= policy.maxTtlSeconds;

      if (isExpired) {
        const slaExpired = ageSec >= policy.maxTtlSeconds;
        const expired =
          targetType === 'approval_request'
            ? await this.agentApprovals.expireIfOverdue(id, input.tenantId, now, slaExpired)
            : await this.mcpPermissions.expireIfOverdue(id, input.tenantId, now, slaExpired);
        if (expired) {
          await this.recordEscalation({
            tenantId: input.tenantId,
            targetType,
            targetId: id,
            fromLevel: currentLevel,
            toLevel: Math.max(currentLevel, 2),
            escalatedToRole: policy.escalateToRole,
            reason: `SLA max TTL (${policy.maxTtlSeconds}s) exceeded; fail-closed expire_deny applied`,
            actionTaken: 'expired_denied',
            actorUserId: input.actorUserId,
            actorRole: input.actorRole,
            requestId: input.requestId,
          });
          input.setEscalationLevel?.(targetType, id, Math.max(currentLevel, 2));
          expiredDenied++;
        }
        return;
      }

      if (ageSec >= policy.escalateAfterSeconds && currentLevel < 1) {
        await this.recordEscalation({
          tenantId: input.tenantId,
          targetType,
          targetId: id,
          fromLevel: currentLevel,
          toLevel: 1,
          escalatedToRole: policy.escalateToRole,
          reason: `SLA escalation threshold (${policy.escalateAfterSeconds}s) exceeded`,
          actionTaken: 'escalated',
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          requestId: input.requestId,
        });
        input.setEscalationLevel?.(targetType, id, 1);
        escalated++;
        return;
      }

      const alreadyWarned = existingHistory.some((e) => e.actionTaken === 'warned');
      if (ageSec >= policy.warnAfterSeconds && !alreadyWarned && currentLevel === 0) {
        await this.recordEscalation({
          tenantId: input.tenantId,
          targetType,
          targetId: id,
          fromLevel: 0,
          toLevel: 0,
          escalatedToRole: policy.escalateToRole,
          reason: `SLA warning threshold (${policy.warnAfterSeconds}s) reached`,
          actionTaken: 'warned',
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          requestId: input.requestId,
        });
        warned++;
      }
    };

    for (const a of agentList) {
      await evaluateOne('approval_request', a.id, a.riskLevel, a.createdAt, a.expiresAt);
    }
    const linkedMcpIds = new Set(agentList.map((a) => a.mcpApprovalId).filter(Boolean));
    for (const m of mcpList) {
      if (linkedMcpIds.has(m.id)) continue;
      await evaluateOne('mcp_approval', m.id, m.riskLevel, m.createdAt, m.expiresAt);
    }

    return { warned, escalated, expiredDenied };
  }
}

function mapPolicyRow(
  row: typeof approvalEscalationPolicies.$inferSelect
): ApprovalEscalationPolicyRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    riskLevel: row.riskLevel as ApprovalPolicyRiskLevel,
    warnAfterSeconds: row.warnAfterSeconds,
    escalateAfterSeconds: row.escalateAfterSeconds,
    maxTtlSeconds: row.maxTtlSeconds,
    escalateToRole: row.escalateToRole as 'ADMIN' | 'SUPER_ADMIN',
    onTimeout: 'expire_deny',
    isEnabled: row.isEnabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapEscalationRow(
  row: typeof approvalEscalations.$inferSelect
): ApprovalEscalationRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    approvalTargetType: row.approvalTargetType as ApprovalTargetType,
    approvalTargetId: row.approvalTargetId,
    fromLevel: row.fromLevel,
    toLevel: row.toLevel,
    escalatedToRole: row.escalatedToRole as 'ADMIN' | 'SUPER_ADMIN',
    reason: row.reason,
    actionTaken: row.actionTaken as ApprovalEscalationAction,
    createdAt: row.createdAt.toISOString(),
  };
}
