// ============================================================================
// SAHAR AI 2.0 — Phase 5 Contracts: Autonomous AI Agent Engine
// ============================================================================

import type {
  AgentSlug,
  ApprovalStatus,
  PlatformRole,
  RiskLevel,
} from './index.js';

export const AGENT_ENGINE_PHASE = 5 as const;

export const AGENT_RUN_STATUSES = [
  'pending',
  'planning',
  'running',
  'paused',
  'awaiting_approval',
  'recovering',
  'completed',
  'cancelled',
  'failed',
  'timed_out',
  'budget_exceeded',
  'audit_failed',
] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const AGENT_STEP_TYPES = [
  'llm_reasoning',
  'memory_recall',
  'mcp_tool',
  'sub_agent',
  'approval_gate',
  'synthesis',
] as const;
export type AgentStepType = (typeof AGENT_STEP_TYPES)[number];

export const AGENT_STEP_STATUSES = [
  'pending',
  'ready',
  'running',
  'awaiting_approval',
  'retrying',
  'completed',
  'failed',
  'skipped',
  'cancelled',
  'timed_out',
] as const;
export type AgentStepStatus = (typeof AGENT_STEP_STATUSES)[number];

export type AgentCoordinationMode = 'redis_distributed' | 'memory_dev_only';

export type AgentScheduleOverlapPolicy = 'skip' | 'queue';

export interface AgentSandboxPolicy {
  /** Hard invariants: autonomous agents NEVER receive unrestricted host access. */
  allowShell: false;
  allowFilesystem: false;
  allowUnrestrictedNetwork: false;
  allowMemoryRead: boolean;
  allowMemoryWriteProposal: boolean;
  allowSubAgentDelegation: boolean;
}

export interface AgentBudgetConfig {
  maxSteps: number;
  maxDurationMs: number;
  maxInputTokens: number;
  maxOutputTokens: number;
  maxTotalTokens: number;
  maxCostUsd: number;
  maxSubAgents: number;
  maxDelegationDepth: number;
  maxRetriesPerIdempotentStep: number;
  requireVerifiedPricingForAutoRun: boolean;
}

export interface AgentUsageSnapshot {
  stepsExecuted: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  actualCostUsd: number;
  totalCostUsd: number;
  unpricedCalls: number;
  subAgentsSpawned: number;
  elapsedMs: number;
}

export interface AgentDefinitionRecord {
  id: string;
  tenantId: string;
  slug: string;
  baseBlueprintSlug: AgentSlug | null;
  name: string;
  description: string;
  systemPrompt: string;
  defaultProviderSlug: string | null;
  defaultModelId: string | null;
  allowedMcpToolNames: string[];
  allowedDelegateSlugs: string[];
  sandboxPolicy: AgentSandboxPolicy;
  budgets: AgentBudgetConfig;
  requiresApprovalForWrites: boolean;
  allowMcpTools: boolean;
  autoExecutionEnabled: boolean;
  isEnabled: boolean;
  activeVersionId: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDefinitionVersionRecord {
  id: string;
  definitionId: string;
  versionNumber: number;
  configSnapshot: Record<string, unknown>;
  configSha256: string;
  createdBy: string | null;
  createdAt: string;
}

export interface AgentPlanStep {
  stepId: string;
  order: number;
  title: string;
  description: string;
  type: AgentStepType;
  dependsOn: string[];
  riskLevel: RiskLevel;
  idempotent: boolean;
  requiresApproval: boolean;
  serverId?: string;
  toolId?: string;
  toolQualifiedName?: string;
  toolArgs?: Record<string, unknown>;
  delegateAgentSlug?: string;
  delegateGoal?: string;
  prompt?: string;
  timeoutMs: number;
  maxRetries: number;
}

export interface AgentPlanDocument {
  planId: string;
  goal: string;
  plannerMode: 'model_router' | 'deterministic_template' | 'provided_plan';
  steps: AgentPlanStep[];
  createdAt: string;
}

export interface AgentRunRecord {
  id: string;
  tenantId: string;
  conversationId: string | null;
  ownerId: string;
  agentDefinitionId: string | null;
  agentVersionId: string | null;
  agentSlug: string;
  goal: string;
  parentRunId: string | null;
  rootRunId: string | null;
  delegationDepth: number;
  idempotencyKey: string | null;
  planJson: AgentPlanStep[];
  status: AgentRunStatus;
  budgets: AgentBudgetConfig;
  usage: AgentUsageSnapshot;
  resultSummary: string | null;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  checkpointSeq: number;
  leaseOwnerId: string | null;
  leaseExpiresAt: string | null;
  deadlineAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentTaskStepRecord {
  id: string;
  runId: string;
  tenantId: string;
  stepId: string;
  stepOrder: number;
  title: string;
  type: AgentStepType;
  status: AgentStepStatus;
  idempotent: boolean;
  idempotencyKey: string;
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  approvalId: string | null;
  mcpExecutionId: string | null;
  subRunId: string | null;
  attemptCount: number;
  maxRetries: number;
  inputRedacted: Record<string, unknown>;
  outputRedacted: string | null;
  injectionWarning: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentCheckpointRecord {
  id: string;
  runId: string;
  tenantId: string;
  checkpointSeq: number;
  status: AgentRunStatus;
  completedStepIds: string[];
  executedIdempotencyKeys: string[];
  stateSnapshotRedacted: Record<string, unknown>;
  usageSnapshot: AgentUsageSnapshot;
  snapshotSha256: string;
  createdAt: string;
}

export interface AgentApprovalRecord {
  id: string;
  tenantId: string;
  agentRunId: string | null;
  stepId: string | null;
  requestedByUserId: string;
  actionType: 'mcp_tool' | 'skill_exec' | 'sahar_uz_write' | 'automation' | 'policy_change';
  targetRef: string;
  payloadPreviewRedacted: Record<string, unknown>;
  argsSha256: string | null;
  idempotencyKey: string | null;
  mcpApprovalId: string | null;
  riskLevel: 'medium' | 'high' | 'critical';
  status: ApprovalStatus;
  decisionNote: string | null;
  decidedByUserId: string | null;
  decidedAt: string | null;
  consumedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface AgentRunEventRecord {
  id: string;
  runId: string;
  tenantId: string;
  stepId: string | null;
  eventType: string;
  severity: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  detailsRedacted: Record<string, unknown>;
  createdAt: string;
}

export interface AgentScheduleRecord {
  id: string;
  tenantId: string;
  ownerId: string;
  agentDefinitionId: string | null;
  name: string;
  triggerType: 'manual' | 'schedule' | 'webhook' | 'event';
  cronExpression: string | null;
  timezone: string;
  triggerConfig: Record<string, unknown>;
  workflowSteps: unknown[];
  requiresApproval: boolean;
  isEnabled: boolean;
  maxConcurrentRuns: number;
  overlapPolicy: AgentScheduleOverlapPolicy;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunId: string | null;
  lastErrorRedacted: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentUsageLedgerRecord {
  id: string;
  tenantId: string;
  runId: string;
  userId: string;
  providerSlug: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number | null;
  actualCostUsd: number | null;
  costSource: 'provider_reported' | 'registry_estimate' | 'unavailable';
  createdAt: string;
}

export interface AgentEngineStatusDto {
  phase: 5;
  coordinationMode: AgentCoordinationMode;
  coordinationProductionReady: boolean;
  storageMode: 'postgres' | 'memory_dev_only';
  mcpExternalExecutionEnabled: boolean;
  auditFailClosed: boolean;
  schedulerEnabled: boolean;
  activeRunsCount: number;
  totalDefinitions: number;
  pendingApprovalsCount: number;
  enabledSchedulesCount: number;
  defaultBudgets: AgentBudgetConfig;
}

export interface AgentActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId?: string | null;
}

export const DEFAULT_AGENT_SANDBOX_POLICY: AgentSandboxPolicy = {
  allowShell: false,
  allowFilesystem: false,
  allowUnrestrictedNetwork: false,
  allowMemoryRead: true,
  allowMemoryWriteProposal: false,
  allowSubAgentDelegation: true,
};

export const DEFAULT_AGENT_BUDGET_CONFIG: AgentBudgetConfig = {
  maxSteps: 12,
  maxDurationMs: 120_000,
  maxInputTokens: 50_000,
  maxOutputTokens: 16_000,
  maxTotalTokens: 66_000,
  maxCostUsd: 1.0,
  maxSubAgents: 4,
  maxDelegationDepth: 2,
  maxRetriesPerIdempotentStep: 2,
  requireVerifiedPricingForAutoRun: true,
};
