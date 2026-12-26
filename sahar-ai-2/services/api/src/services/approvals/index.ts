import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import type { AgentApprovalService } from '../agents/approvals.js';
import type { AgentAuditService } from '../agents/audit.js';
import type { McpPermissionEngine } from '../mcp/permissions.js';
import { ApprovalEscalationService } from './escalationService.js';
import { ApprovalIdempotencyStore } from './idempotencyStore.js';
import {
  HitlWorkspaceService,
  type OnApprovalDecidedHook,
  type WorkspaceAssigneeResolver,
} from './workspaceService.js';

export interface HitlWorkspaceEngineBundle {
  workspace: HitlWorkspaceService;
  escalation: ApprovalEscalationService;
  idempotency: ApprovalIdempotencyStore;
}

export function createHitlWorkspaceEngine(deps: {
  dbManager: DatabaseManager | null;
  redisManager: RedisManager | null;
  agentApprovals: AgentApprovalService;
  mcpPermissions: McpPermissionEngine;
  auditService: AgentAuditService;
  strictMode: boolean;
  onApprovalDecided?: OnApprovalDecidedHook;
  assigneeResolver?: WorkspaceAssigneeResolver;
}): HitlWorkspaceEngineBundle {
  const idempotency = new ApprovalIdempotencyStore({
    redisManager: deps.redisManager,
    strictMode: deps.strictMode,
  });

  const escalation = new ApprovalEscalationService({
    dbManager: deps.dbManager,
    auditService: deps.auditService,
    agentApprovals: deps.agentApprovals,
    mcpPermissions: deps.mcpPermissions,
    strictMode: deps.strictMode,
  });

  const workspace = new HitlWorkspaceService({
    dbManager: deps.dbManager,
    agentApprovals: deps.agentApprovals,
    mcpPermissions: deps.mcpPermissions,
    auditService: deps.auditService,
    escalationService: escalation,
    strictMode: deps.strictMode,
    onApprovalDecided: deps.onApprovalDecided,
    assigneeResolver: deps.assigneeResolver,
  });

  return { workspace, escalation, idempotency };
}

export { ApprovalEscalationService } from './escalationService.js';
export { ApprovalIdempotencyStore } from './idempotencyStore.js';
export {
  HitlWorkspaceService,
  type OnApprovalDecidedHook,
  type WorkspaceAssigneeResolver,
} from './workspaceService.js';
