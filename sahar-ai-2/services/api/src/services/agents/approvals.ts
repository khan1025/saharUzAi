import crypto from 'node:crypto';
import { and, desc, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm';
import type {
  AgentApprovalRecord,
  ApprovalStatus,
  PlatformRole,
  RiskLevel,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { approvalRequests, mcpApprovals } from '../../db/schema.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { McpPermissionEngine } from '../mcp/permissions.js';
import type { AgentAuditService } from './audit.js';

export function computeArgsHash(payload: unknown): string {
  return computeCanonicalSha256(payload ?? {});
}

/**
 * Human-only Approval & Policy Enforcement service for Autonomous Agents.
 * Extends existing `approval_requests` table (zero duplicate table) and coordinates
 * linked Phase 4 `mcp_approvals` records under one authoritative atomic lifecycle.
 * AI/agent actors are strictly forbidden from approving or rejecting requests.
 * Fails closed (503) if persistence fails.
 */
export class AgentApprovalService {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: AgentAuditService;
  private readonly mcpPermissions: McpPermissionEngine | null;
  private readonly strictMode: boolean;
  private readonly defaultTtlSeconds: number;
  private readonly devApprovals = new Map<string, AgentApprovalRecord>();
  private readonly devSourceMeta = new Map<
    string,
    { sourceType: 'agent' | 'mcp_tool' | 'workflow'; sourceRefId: string | null }
  >();

  public getSourceMeta(
    approvalId: string
  ): { sourceType: 'agent' | 'mcp_tool' | 'workflow'; sourceRefId: string | null } | undefined {
    return this.devSourceMeta.get(approvalId);
  }

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: AgentAuditService;
    mcpPermissions?: McpPermissionEngine | null;
    strictMode: boolean;
    defaultTtlSeconds: number;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.mcpPermissions = deps.mcpPermissions ?? null;
    this.strictMode = deps.strictMode;
    this.defaultTtlSeconds = deps.defaultTtlSeconds;
  }

  public async requestApproval(input: {
    tenantId: string;
    agentRunId: string | null;
    stepId: string;
    requestedByUserId: string;
    requestedByRole: PlatformRole;
    actionType: AgentApprovalRecord['actionType'];
    targetRef: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
    riskLevel: RiskLevel;
    mcpApprovalId?: string | null;
    sourceType?: 'agent' | 'mcp_tool' | 'workflow';
    sourceRefId?: string | null;
    requestId?: string | null;
  }): Promise<AgentApprovalRecord> {
    const dbRisk: 'medium' | 'high' | 'critical' =
      input.riskLevel === 'low' ? 'medium' : input.riskLevel;
    const payloadPreviewRedacted = redactMcpSecrets(input.payload);
    const argsSha256 = computeArgsHash(input.payload);
    const expiresAt = new Date(Date.now() + this.defaultTtlSeconds * 1000);
    const resolvedSourceType =
      input.sourceType ?? (input.mcpApprovalId ? 'mcp_tool' : 'agent');
    const resolvedSourceRefId = input.sourceRefId ?? input.agentRunId ?? null;

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(approvalRequests)
          .values({
            tenantId: input.tenantId,
            agentRunId: input.agentRunId,
            stepId: input.stepId,
            requestedByUser: input.requestedByUserId,
            actionType: input.actionType,
            targetRef: input.targetRef,
            payloadPreview: payloadPreviewRedacted,
            argsSha256,
            idempotencyKey: input.idempotencyKey,
            mcpApprovalId: input.mcpApprovalId ?? null,
            sourceType: resolvedSourceType,
            sourceRefId: resolvedSourceRefId,
            riskLevel: dbRisk,
            status: 'pending',
            expiresAt,
          })
          .returning();
        if (!row) throw new Error('approval_requests insert returned no row');
        const rec = mapApprovalRow(row);
        await this.auditService.recordMandatoryAudit({
          actorUserId: input.requestedByUserId,
          actorRole: input.requestedByRole,
          tenantId: input.tenantId,
          eventType: 'agent.approval_requested',
          resourceType: 'approval_request',
          resourceId: rec.id,
          outcome: 'allowed',
          requestId: input.requestId,
          details: {
            runId: input.agentRunId,
            stepId: input.stepId,
            riskLevel: dbRisk,
            argsSha256,
            mcpApprovalId: rec.mcpApprovalId,
          },
        });
        return rec;
      } catch (err) {
        if (err instanceof ServiceUnavailableError) throw err;
        throw new ServiceUnavailableError('Failed to create human approval request (fail-closed)');
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent approvals (fail-closed)');
    }

    const rec: AgentApprovalRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      agentRunId: input.agentRunId,
      stepId: input.stepId,
      requestedByUserId: input.requestedByUserId,
      actionType: input.actionType,
      targetRef: input.targetRef,
      payloadPreviewRedacted,
      argsSha256,
      idempotencyKey: input.idempotencyKey,
      mcpApprovalId: input.mcpApprovalId ?? null,
      riskLevel: dbRisk,
      status: 'pending',
      decisionNote: null,
      decidedByUserId: null,
      decidedAt: null,
      consumedAt: null,
      expiresAt: expiresAt.toISOString(),
      createdAt: new Date().toISOString(),
    };
    this.devApprovals.set(rec.id, rec);
    this.devSourceMeta.set(rec.id, {
      sourceType: resolvedSourceType,
      sourceRefId: resolvedSourceRefId,
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: input.requestedByUserId,
      actorRole: input.requestedByRole,
      tenantId: input.tenantId,
      eventType: 'agent.approval_requested',
      resourceType: 'approval_request',
      resourceId: rec.id,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        runId: input.agentRunId,
        stepId: input.stepId,
        riskLevel: dbRisk,
        argsSha256,
        mcpApprovalId: rec.mcpApprovalId,
      },
    });
    return rec;
  }

  public async decideApproval(input: {
    approvalId: string;
    tenantId: string;
    decision: 'approved' | 'rejected';
    decisionNote?: string;
    decidedByUserId: string;
    decidedByRole: PlatformRole;
    isAgentActor: boolean;
    requestId?: string | null;
  }): Promise<AgentApprovalRecord> {
    if (input.isAgentActor) {
      throw new ForbiddenError('Autonomous AI/agent actors can NEVER approve or reject actions');
    }
    if (!['SUPER_ADMIN', 'ADMIN'].includes(input.decidedByRole)) {
      throw new ForbiddenError('Only ADMIN or SUPER_ADMIN may decide agent approvals');
    }

    const existing = await this.getApproval(input.approvalId, input.tenantId);
    if (existing.status !== 'pending') {
      throw new ConflictError(`Approval is already "${existing.status}"`);
    }
    if (Date.parse(existing.expiresAt) <= Date.now()) {
      await this.expireApproval(existing.id);
      throw new ConflictError('Approval request has expired');
    }

    const safeNote = input.decisionNote ? redactMcpSecrets(input.decisionNote).slice(0, 500) : null;
    const now = new Date();

    if (this.dbManager?.isConfigured()) {
      const rec = await this.dbManager.getDb().transaction(async (tx) => {
        const updatedRows = await tx
          .update(approvalRequests)
          .set({
            status: input.decision,
            decisionNote: safeNote,
            decidedByUser: input.decidedByUserId,
            decidedAt: now,
          })
          .where(
            and(
              eq(approvalRequests.id, input.approvalId),
              eq(approvalRequests.tenantId, input.tenantId),
              eq(approvalRequests.status, 'pending'),
              gt(approvalRequests.expiresAt, now)
            )
          )
          .returning();
        if (updatedRows.length !== 1 || !updatedRows[0]) {
          throw new ConflictError('Approval state changed concurrently or expired');
        }

        if (updatedRows[0].mcpApprovalId && this.mcpPermissions) {
          const mcpRows = await tx
            .update(mcpApprovals)
            .set({
              status: input.decision,
              decisionNote: safeNote,
              decidedByUserId: input.decidedByUserId,
              decidedAt: now,
            })
            .where(
              and(
                eq(mcpApprovals.id, updatedRows[0].mcpApprovalId),
                eq(mcpApprovals.tenantId, input.tenantId),
                eq(mcpApprovals.status, 'pending'),
                gt(mcpApprovals.expiresAt, now)
              )
            )
            .returning();
          if (mcpRows.length !== 1) {
            throw new ConflictError('Linked MCP approval state changed concurrently or expired');
          }
        }
        const mapped = mapApprovalRow(updatedRows[0]);
        await this.auditService.recordMandatoryAuditInTx(tx, {
          actorUserId: input.decidedByUserId,
          actorRole: input.decidedByRole,
          tenantId: input.tenantId,
          eventType: `agent.approval_${input.decision}`,
          resourceType: 'approval_request',
          resourceId: mapped.id,
          outcome: input.decision,
          requestId: input.requestId,
          details: { runId: mapped.agentRunId, stepId: mapped.stepId, mcpApprovalId: mapped.mcpApprovalId },
        });
        return mapped;
      });
      return rec;
    }

    // Decide linked Phase 4 MCP approval first so dev state never diverges if MCP rejects
    if (existing.mcpApprovalId && this.mcpPermissions) {
      await this.mcpPermissions.decideApproval({
        approvalId: existing.mcpApprovalId,
        tenantId: input.tenantId,
        decision: input.decision,
        decisionNote: safeNote,
        decidedByUserId: input.decidedByUserId,
        decidedByRole: input.decidedByRole,
        isAgentActor: input.isAgentActor,
        requestId: input.requestId,
      });
    }

    // Synchronous atomic check-and-set in dev memory store
    const latest = this.devApprovals.get(input.approvalId);
    if (!latest || latest.tenantId !== input.tenantId) {
      throw new NotFoundError('Approval request not found');
    }
    if (latest.status !== 'pending') {
      throw new ConflictError(`Approval is already "${latest.status}"`);
    }
    if (Date.parse(latest.expiresAt) <= now.getTime()) {
      this.devApprovals.set(latest.id, { ...latest, status: 'expired' });
      throw new ConflictError('Approval request has expired');
    }
    const updated: AgentApprovalRecord = {
      ...latest,
      status: input.decision,
      decisionNote: safeNote,
      decidedByUserId: input.decidedByUserId,
      decidedAt: now.toISOString(),
    };
    this.devApprovals.set(updated.id, updated);
    try {
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.decidedByUserId,
        actorRole: input.decidedByRole,
        tenantId: input.tenantId,
        eventType: `agent.approval_${input.decision}`,
        resourceType: 'approval_request',
        resourceId: updated.id,
        outcome: input.decision,
        requestId: input.requestId,
        details: { runId: updated.agentRunId, stepId: updated.stepId, mcpApprovalId: updated.mcpApprovalId },
      });
    } catch (err) {
      this.devApprovals.set(latest.id, latest);
      throw err;
    }
    return updated;
  }

  /**
   * Read-only validation of ownership, status, expiry, action/run/step binding,
   * idempotency key, and canonical payload SHA-256 WITHOUT consuming the approval.
   */
  public async validateApprovalForStep(input: {
    approvalId: string;
    tenantId: string;
    runId: string;
    stepId: string;
    idempotencyKey: string;
    expectedArgsSha256: string;
  }): Promise<AgentApprovalRecord> {
    const rec = await this.getApproval(input.approvalId, input.tenantId);
    if (rec.status !== 'approved' || !rec.decidedByUserId) {
      throw new ForbiddenError(`Approval "${rec.id}" is not human-approved (status: ${rec.status})`);
    }
    if (rec.consumedAt) {
      throw new ForbiddenError(`Approval "${rec.id}" has already been consumed`);
    }
    if (Date.parse(rec.expiresAt) <= Date.now()) {
      throw new ForbiddenError(`Approval "${rec.id}" has expired`);
    }
    const sourceMeta = await this.resolveSourceMetaForCheck(rec.id, input.tenantId);
    const matchesRun =
      rec.agentRunId === input.runId ||
      (rec.agentRunId === null && sourceMeta?.sourceRefId === input.runId);
    if (!matchesRun || rec.stepId !== input.stepId) {
      throw new ForbiddenError('Approval does not match target run or step');
    }
    if (rec.idempotencyKey && rec.idempotencyKey !== input.idempotencyKey) {
      throw new ForbiddenError('Approval idempotency key mismatch');
    }
    if (rec.argsSha256 && rec.argsSha256 !== input.expectedArgsSha256) {
      throw new ForbiddenError('Approval payload hash mismatch; arguments changed after approval');
    }
    return rec;
  }

  /**
   * Authoritative single-transaction approval consumption covering BOTH Phase 4
   * (`mcp_approvals`) and Phase 5 (`approval_requests`).
   *
   * Security & atomicity invariants:
   * - Validates BOTH records (tenant, requester/user, action/run/step, canonical args SHA-256,
   *   tool schema hash, human-approved status with non-null decider, unconsumed, unexpired)
   *   BEFORE updating either record.
   * - Consumes BOTH inside ONE PostgreSQL transaction using conditional UPDATEs requiring:
   *   status = 'approved' (never unapproved 'pending'), decided_by_user(_id) IS NOT NULL,
   *   consumed_at IS NULL, expires_at > now, and all binding columns.
   * - Asserts exactly 1 row updated for each table; any mismatch/error rolls back BOTH.
   * - Fails closed (503) if DB is unavailable in strictMode or if stores do not share one
   *   DatabaseManager (never simulates distributed atomicity).
   */
  public async verifyAndConsumeLinkedApprovals(input: {
    agentApprovalId: string;
    mcpApprovalId: string;
    tenantId: string;
    runId: string;
    stepId: string;
    idempotencyKey: string;
    expectedArgsSha256: string;
    expectedMcp: {
      serverId: string;
      toolId: string;
      requestedByUserId: string;
      argsSha256: string;
      toolSchemaHash: string;
    };
  }): Promise<{ agentApproval: AgentApprovalRecord; mcpApprovalId: string }> {
    if (!input.agentApprovalId || !input.mcpApprovalId) {
      throw new ForbiddenError('Both agent approvalId and linked mcpApprovalId are required');
    }

    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      if (!this.mcpPermissions || !this.mcpPermissions.sharesDatabase(this.dbManager)) {
        throw new ServiceUnavailableError(
          'Cannot consume linked approvals atomically: MCP and Agent stores do not share the same PostgreSQL connection manager (fail-closed)'
        );
      }

      try {
        return await this.dbManager.getDb().transaction(async (tx) => {
          // 1. Read BOTH approval records inside the shared transaction
          const [agentRow] = await tx
            .select()
            .from(approvalRequests)
            .where(eq(approvalRequests.id, input.agentApprovalId))
            .limit(1);
          if (!agentRow) throw new NotFoundError('Approval request not found');

          const [mcpRow] = await tx
            .select()
            .from(mcpApprovals)
            .where(eq(mcpApprovals.id, input.mcpApprovalId))
            .limit(1);
          if (!mcpRow) throw new NotFoundError('MCP approval request not found');

          // 2. Validate BOTH records completely BEFORE mutating either
          if (agentRow.tenantId !== input.tenantId || mcpRow.tenantId !== input.tenantId) {
            throw new ForbiddenError('Cross-tenant approval consumption is denied');
          }
          if (agentRow.status !== 'approved' || !agentRow.decidedByUser) {
            throw new ForbiddenError(
              `Agent approval "${agentRow.id}" is not human-approved (status: ${agentRow.status})`
            );
          }
          if (mcpRow.status !== 'approved' || !mcpRow.decidedByUserId) {
            throw new ForbiddenError(
              `MCP approval "${mcpRow.id}" is not human-approved (status: ${mcpRow.status})`
            );
          }
          if (agentRow.consumedAt) {
            throw new ConflictError(`Agent approval "${agentRow.id}" has already been consumed`);
          }
          if (mcpRow.consumedAt) {
            throw new ConflictError(`MCP approval "${mcpRow.id}" has already been consumed`);
          }
          if (agentRow.expiresAt.getTime() <= now.getTime()) {
            throw new ForbiddenError(`Agent approval "${agentRow.id}" has expired`);
          }
          if (mcpRow.expiresAt.getTime() <= now.getTime()) {
            throw new ForbiddenError(`MCP approval "${mcpRow.id}" has expired`);
          }
          if (agentRow.mcpApprovalId !== input.mcpApprovalId) {
            throw new ForbiddenError('Linked MCP approval ID mismatch');
          }
          if (agentRow.agentRunId !== input.runId || agentRow.stepId !== input.stepId) {
            throw new ForbiddenError('Agent approval does not match target run or step');
          }
          if (agentRow.idempotencyKey && agentRow.idempotencyKey !== input.idempotencyKey) {
            throw new ForbiddenError('Agent approval idempotency key mismatch');
          }
          if (agentRow.argsSha256 && agentRow.argsSha256 !== input.expectedArgsSha256) {
            throw new ForbiddenError(
              'Agent approval payload hash mismatch; arguments changed after approval'
            );
          }
          if (
            mcpRow.serverId !== input.expectedMcp.serverId ||
            mcpRow.toolId !== input.expectedMcp.toolId ||
            mcpRow.requestedByUserId !== input.expectedMcp.requestedByUserId ||
            mcpRow.argsSha256 !== input.expectedMcp.argsSha256 ||
            mcpRow.toolSchemaHash !== input.expectedMcp.toolSchemaHash
          ) {
            throw new ForbiddenError(
              'MCP approval does not match server, tool, requester, canonical args hash, or schema hash'
            );
          }

          // 3. Conditional UPDATE #1: mcp_approvals (exact 1 row required)
          const mcpUpdated = await tx
            .update(mcpApprovals)
            .set({ consumedAt: now })
            .where(
              and(
                eq(mcpApprovals.id, input.mcpApprovalId),
                eq(mcpApprovals.tenantId, input.tenantId),
                eq(mcpApprovals.serverId, input.expectedMcp.serverId),
                eq(mcpApprovals.toolId, input.expectedMcp.toolId),
                eq(mcpApprovals.requestedByUserId, input.expectedMcp.requestedByUserId),
                eq(mcpApprovals.argsSha256, input.expectedMcp.argsSha256),
                eq(mcpApprovals.toolSchemaHash, input.expectedMcp.toolSchemaHash),
                eq(mcpApprovals.status, 'approved'),
                isNotNull(mcpApprovals.decidedByUserId),
                isNull(mcpApprovals.consumedAt),
                gt(mcpApprovals.expiresAt, now)
              )
            )
            .returning();
          if (mcpUpdated.length !== 1 || !mcpUpdated[0]) {
            throw new ConflictError(
              `MCP approval "${input.mcpApprovalId}" was already consumed, revoked, or expired`
            );
          }

          // 4. Conditional UPDATE #2: approval_requests (exact 1 row required; failure rolls back #1)
          const agentConds = [
            eq(approvalRequests.id, input.agentApprovalId),
            eq(approvalRequests.tenantId, input.tenantId),
            eq(approvalRequests.agentRunId, input.runId),
            eq(approvalRequests.stepId, input.stepId),
            eq(approvalRequests.mcpApprovalId, input.mcpApprovalId),
            eq(approvalRequests.status, 'approved'),
            isNotNull(approvalRequests.decidedByUser),
            isNull(approvalRequests.consumedAt),
            gt(approvalRequests.expiresAt, now),
          ];
          if (agentRow.idempotencyKey) {
            agentConds.push(eq(approvalRequests.idempotencyKey, input.idempotencyKey));
          }
          if (agentRow.argsSha256) {
            agentConds.push(eq(approvalRequests.argsSha256, input.expectedArgsSha256));
          }
          const agentUpdated = await tx
            .update(approvalRequests)
            .set({ consumedAt: now })
            .where(and(...agentConds))
            .returning();
          if (agentUpdated.length !== 1 || !agentUpdated[0]) {
            throw new ConflictError(
              `Agent approval "${input.agentApprovalId}" was already consumed, revoked, or expired`
            );
          }

          return {
            agentApproval: mapApprovalRow(agentUpdated[0]),
            mcpApprovalId: mcpUpdated[0].id,
          };
        });
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database error during linked approval consumption transaction; rolled back (fail-closed)'
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL transaction is required for atomic linked approval consumption (fail-closed)'
      );
    }
    if (!this.mcpPermissions) {
      throw new ServiceUnavailableError(
        'MCP permission engine is required for linked approval consumption (fail-closed)'
      );
    }

    // DEV/TEST ONLY synchronous check-and-set with rollback (single-process memory store, no await!)
    const agentLatest = this.devApprovals.get(input.agentApprovalId);
    if (!agentLatest) throw new NotFoundError('Approval request not found');
    if (agentLatest.tenantId !== input.tenantId) {
      throw new ForbiddenError('Cross-tenant approval consumption is denied');
    }
    if (agentLatest.status !== 'approved' || !agentLatest.decidedByUserId) {
      throw new ForbiddenError(
        `Agent approval "${agentLatest.id}" is not human-approved (status: ${agentLatest.status})`
      );
    }
    if (agentLatest.consumedAt) {
      throw new ConflictError(`Agent approval "${agentLatest.id}" has already been consumed`);
    }
    if (Date.parse(agentLatest.expiresAt) <= now.getTime()) {
      throw new ForbiddenError(`Agent approval "${agentLatest.id}" has expired`);
    }
    if (agentLatest.mcpApprovalId !== input.mcpApprovalId) {
      throw new ForbiddenError('Linked MCP approval ID mismatch');
    }
    if (agentLatest.agentRunId !== input.runId || agentLatest.stepId !== input.stepId) {
      throw new ForbiddenError('Agent approval does not match target run or step');
    }
    if (agentLatest.idempotencyKey && agentLatest.idempotencyKey !== input.idempotencyKey) {
      throw new ForbiddenError('Agent approval idempotency key mismatch');
    }
    if (agentLatest.argsSha256 && agentLatest.argsSha256 !== input.expectedArgsSha256) {
      throw new ForbiddenError(
        'Agent approval payload hash mismatch; arguments changed after approval'
      );
    }

    const mcpCommit = this.mcpPermissions.tryConsumeApprovalMemorySync(
      input.mcpApprovalId,
      input.tenantId,
      input.expectedMcp,
      now
    );
    try {
      const consumedAgent: AgentApprovalRecord = {
        ...agentLatest,
        consumedAt: now.toISOString(),
      };
      this.devApprovals.set(agentLatest.id, consumedAgent);
      return {
        agentApproval: consumedAgent,
        mcpApprovalId: mcpCommit.consumed.id,
      };
    } catch (err) {
      this.mcpPermissions.restoreApprovalMemorySync(mcpCommit.previous);
      throw err;
    }
  }

  /**
   * Atomically verifies and consumes a single-use standalone Phase 5 approval strictly once.
   * Refuses partial consumption of linked MCP/Agent approval pairs (use verifyAndConsumeLinkedApprovals).
   */
  public async verifyAndConsumeApproval(input: {
    approvalId: string;
    tenantId: string;
    runId: string;
    stepId: string;
    idempotencyKey: string;
    expectedArgsSha256: string;
    expectedMcpApprovalId?: string | null;
  }): Promise<AgentApprovalRecord> {
    const rec = await this.validateApprovalForStep(input);
    if (rec.mcpApprovalId) {
      throw new ForbiddenError(
        'Linked MCP/Agent approval pair must be consumed atomically via verifyAndConsumeLinkedApprovals'
      );
    }
    if (input.expectedMcpApprovalId) {
      throw new ForbiddenError('Linked MCP approval ID mismatch');
    }

    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      try {
        return await this.dbManager.getDb().transaction(async (tx) => {
          const runBindingCond =
            rec.agentRunId !== null
              ? eq(approvalRequests.agentRunId, input.runId)
              : and(
                  isNull(approvalRequests.agentRunId),
                  eq(approvalRequests.sourceRefId, input.runId)
                );
          const conds = [
            eq(approvalRequests.id, rec.id),
            eq(approvalRequests.tenantId, input.tenantId),
            runBindingCond,
            eq(approvalRequests.stepId, input.stepId),
            isNull(approvalRequests.mcpApprovalId),
            eq(approvalRequests.status, 'approved'),
            isNotNull(approvalRequests.decidedByUser),
            isNull(approvalRequests.consumedAt),
            gt(approvalRequests.expiresAt, now),
          ];
          if (rec.idempotencyKey) {
            conds.push(eq(approvalRequests.idempotencyKey, input.idempotencyKey));
          }
          if (rec.argsSha256) {
            conds.push(eq(approvalRequests.argsSha256, input.expectedArgsSha256));
          }
          const updatedRows = await tx
            .update(approvalRequests)
            .set({ consumedAt: now })
            .where(and(...conds))
            .returning();
          if (updatedRows.length !== 1 || !updatedRows[0]) {
            throw new ConflictError(`Approval "${rec.id}" has already been consumed or expired`);
          }
          return mapApprovalRow(updatedRows[0]);
        });
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new ServiceUnavailableError(
          'Database error during approval consumption transaction (fail-closed)'
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL transaction is required for agent approval consumption (fail-closed)'
      );
    }

    // Synchronous atomic check-and-set in dev memory store (prevents concurrent async race)
    const latest = this.devApprovals.get(rec.id);
    if (!latest || latest.tenantId !== input.tenantId) {
      throw new NotFoundError('Approval request not found');
    }
    if (latest.mcpApprovalId) {
      throw new ForbiddenError(
        'Linked MCP/Agent approval pair must be consumed atomically via verifyAndConsumeLinkedApprovals'
      );
    }
    if (latest.status !== 'approved' || !latest.decidedByUserId) {
      throw new ForbiddenError(`Approval "${rec.id}" is not human-approved (status: ${latest.status})`);
    }
    if (latest.consumedAt) {
      throw new ConflictError(`Approval "${rec.id}" has already been consumed`);
    }
    if (Date.parse(latest.expiresAt) <= now.getTime()) {
      throw new ForbiddenError(`Approval "${rec.id}" has expired`);
    }
    const consumed: AgentApprovalRecord = { ...latest, consumedAt: now.toISOString() };
    this.devApprovals.set(rec.id, consumed);
    return consumed;
  }

  public async getApproval(approvalId: string, tenantId: string): Promise<AgentApprovalRecord> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(approvalRequests)
        .where(eq(approvalRequests.id, approvalId))
        .limit(1);
      if (!row) throw new NotFoundError('Approval request not found');
      if (row.tenantId !== tenantId) {
        throw new ForbiddenError('Cross-tenant access to approval request is denied');
      }
      return mapApprovalRow(row);
    }
    const found = this.devApprovals.get(approvalId);
    if (!found) throw new NotFoundError('Approval request not found');
    if (found.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to approval request is denied');
    }
    return found;
  }

  public async listApprovals(input: {
    tenantId: string;
    status?: ApprovalStatus;
    limit?: number;
  }): Promise<AgentApprovalRecord[]> {
    const safeLimit = Math.min(Math.max(1, input.limit ?? 50), 200);
    if (this.dbManager?.isConfigured()) {
      const whereClause = input.status
        ? and(
            eq(approvalRequests.tenantId, input.tenantId),
            eq(approvalRequests.status, input.status)
          )
        : eq(approvalRequests.tenantId, input.tenantId);
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(approvalRequests)
        .where(whereClause)
        .orderBy(desc(approvalRequests.createdAt))
        .limit(safeLimit);
      return rows.map(mapApprovalRow);
    }
    return Array.from(this.devApprovals.values())
      .filter((a) => a.tenantId === input.tenantId && (!input.status || a.status === input.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, safeLimit);
  }

  public async expireIfOverdue(
    approvalId: string,
    tenantId: string,
    now = new Date(),
    forceSlaExpire = false
  ): Promise<boolean> {
    if (this.dbManager?.isConfigured()) {
      return this.dbManager.getDb().transaction(async (tx) => {
        const whereConds = [
          eq(approvalRequests.id, approvalId),
          eq(approvalRequests.tenantId, tenantId),
          eq(approvalRequests.status, 'pending'),
        ];
        if (!forceSlaExpire) {
          whereConds.push(lte(approvalRequests.expiresAt, now));
        }
        const updated = await tx
          .update(approvalRequests)
          .set({ status: 'expired' })
          .where(and(...whereConds))
          .returning({ id: approvalRequests.id, mcpApprovalId: approvalRequests.mcpApprovalId });
        if (updated.length !== 1 || !updated[0]) return false;
        if (updated[0].mcpApprovalId && this.mcpPermissions) {
          await tx
            .update(mcpApprovals)
            .set({ status: 'expired' })
            .where(
              and(
                eq(mcpApprovals.id, updated[0].mcpApprovalId),
                eq(mcpApprovals.tenantId, tenantId),
                eq(mcpApprovals.status, 'pending')
              )
            );
        }
        return true;
      });
    }
    const found = this.devApprovals.get(approvalId);
    if (!found || found.tenantId !== tenantId || found.status !== 'pending') return false;
    if (!forceSlaExpire && Date.parse(found.expiresAt) > now.getTime()) return false;
    this.devApprovals.set(approvalId, { ...found, status: 'expired' });
    if (found.mcpApprovalId && this.mcpPermissions) {
      await this.mcpPermissions.expireIfOverdue(found.mcpApprovalId, tenantId, now, true);
    }
    return true;
  }

  private async resolveSourceMetaForCheck(
    approvalId: string,
    tenantId: string
  ): Promise<{ sourceType: string; sourceRefId: string | null } | undefined> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select({
          sourceType: approvalRequests.sourceType,
          sourceRefId: approvalRequests.sourceRefId,
        })
        .from(approvalRequests)
        .where(and(eq(approvalRequests.id, approvalId), eq(approvalRequests.tenantId, tenantId)))
        .limit(1);
      return row;
    }
    return this.devSourceMeta.get(approvalId);
  }

  private async expireApproval(approvalId: string): Promise<void> {
    if (this.dbManager?.isConfigured()) {
      await this.dbManager
        .getDb()
        .update(approvalRequests)
        .set({ status: 'expired' })
        .where(eq(approvalRequests.id, approvalId));
      return;
    }
    const found = this.devApprovals.get(approvalId);
    if (found) this.devApprovals.set(approvalId, { ...found, status: 'expired' });
  }
}

function mapApprovalRow(row: typeof approvalRequests.$inferSelect): AgentApprovalRecord {
  return {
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
    status: row.status as ApprovalStatus,
    decisionNote: row.decisionNote,
    decidedByUserId: row.decidedByUser,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    consumedAt: row.consumedAt ? row.consumedAt.toISOString() : null,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}
