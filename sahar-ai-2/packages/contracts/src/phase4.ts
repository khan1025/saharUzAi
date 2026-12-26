// ============================================================================
// SAHAR AI 2.0 — Phase 4 Shared Contracts: Universal MCP Integration Engine
// Zero secrets or plaintext credentials are ever represented in these DTOs.
// ============================================================================

import type { ApprovalStatus, McpPermissionMode, McpTransport, PlatformRole, RiskLevel } from './index.js';

export const MCP_SDK_PACKAGE = '@modelcontextprotocol/sdk' as const;
export const MCP_SDK_VERSION = '1.32.3' as const;
export const MCP_PROTOCOL_VERSION = '2025-11-25' as const;
export const MCP_SUPPORTED_TRANSPORTS = ['streamable_http', 'stdio'] as const;

export type McpSupportedTransport = (typeof MCP_SUPPORTED_TRANSPORTS)[number];
export type McpServerHealthStatus = 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
export type McpRuntimeState =
  | 'idle'
  | 'connecting'
  | 'initializing'
  | 'ready'
  | 'degraded'
  | 'disconnected'
  | 'error'
  | 'disabled';

export type McpToolClassification = 'read_only' | 'write' | 'destructive' | 'unknown';

export type McpCredentialAuthType =
  | 'none'
  | 'bearer_token'
  | 'api_key_header'
  | 'basic_auth'
  | 'custom_header'
  | 'stdio_env';

export type McpExecutionStatus =
  | 'pending_approval'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'cancelled'
  | 'denied'
  | 'audit_failed';

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpServerCapabilities {
  tools?: boolean;
  resources?: boolean;
  prompts?: boolean;
  logging?: boolean;
  experimental?: Record<string, unknown>;
}

export interface McpCredentialReferenceDto {
  id: string;
  serverId: string;
  tenantId: string | null;
  label: string;
  authType: McpCredentialAuthType;
  headerName: string | null;
  envVarName: string | null;
  vaultRefKey: string;
  maskedHint: string;
  keyVersion: number;
  isActive: boolean;
  lastRotatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface McpServerVersionRecord {
  id: string;
  serverId: string;
  versionNumber: number;
  protocolVersion: string;
  transport: McpTransport;
  configSnapshot: Record<string, unknown>;
  capabilitiesSnapshot: McpServerCapabilities;
  configSha256: string;
  createdBy: string | null;
  createdAt: string;
}

export interface McpServerRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  ownerTenantId: string;
  transport: McpTransport;
  endpointUrl: string | null;
  stdioCommand: string | null;
  stdioArgs: string[];
  allowedHosts: string[];
  transportConfig: Record<string, unknown>;
  protocolVersion: string;
  capabilities: McpServerCapabilities;
  authVaultRef: string | null;
  status: 'connected' | 'disconnected' | 'error';
  healthStatus: McpServerHealthStatus;
  runtimeState: McpRuntimeState;
  isEnabled: boolean;
  externalExecutionApproved: boolean;
  maxConcurrency: number;
  timeoutMs: number;
  rateLimitRpm: number;
  consecutiveFailures: number;
  activeVersionId: string | null;
  lastConnectedAt: string | null;
  lastHealthCheckAt: string | null;
  lastError: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  discoveredToolsCount?: number;
  enabledToolsCount?: number;
  credentialsCount?: number;
}

export interface McpToolRecord {
  id: string;
  serverId: string;
  serverVersionId: string | null;
  toolName: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown> | null;
  annotations: McpToolAnnotations;
  classification: McpToolClassification;
  permissionMode: McpPermissionMode;
  riskLevel: RiskLevel;
  schemaHash: string;
  isSchemaValid: boolean;
  schemaValidationErrors: string[];
  rateLimitRpm: number;
  timeoutMs: number;
  maxOutputBytes: number;
  requiresHumanApproval: boolean;
  isEnabled: boolean;
  discoveredAt: string;
  updatedAt: string;
}

export interface McpToolPermissionRecord {
  id: string;
  toolId: string;
  serverId: string;
  tenantId: string;
  subjectType: 'role' | 'user' | 'tenant';
  subjectId: string;
  canRead: boolean;
  canWrite: boolean;
  decision: 'allow' | 'deny' | 'require_approval';
  rateLimitRpmOverride: number | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface McpApprovalRecord {
  id: string;
  tenantId: string;
  serverId: string;
  toolId: string;
  toolName: string;
  requestedByUserId: string;
  conversationId: string | null;
  argsPreviewRedacted: Record<string, unknown>;
  argsSha256: string;
  toolSchemaHash: string;
  classification: McpToolClassification;
  riskLevel: RiskLevel;
  reason: string | null;
  status: ApprovalStatus;
  decisionNote: string | null;
  decidedByUserId: string | null;
  decidedAt: string | null;
  consumedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface McpExecutionRecord {
  id: string;
  tenantId: string;
  userId: string;
  serverId: string;
  toolId: string;
  toolName: string;
  conversationId: string | null;
  approvalId: string | null;
  requestId: string | null;
  status: McpExecutionStatus;
  classification: McpToolClassification;
  argsRedacted: Record<string, unknown>;
  outputPreviewRedacted: string | null;
  outputBytes: number;
  outputTruncated: boolean;
  injectionWarning: boolean;
  durationMs: number | null;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  auditEventId: string | null;
  startedAt: string;
  finishedAt: string | null;
  createdAt: string;
}

export interface McpExecutionEventRecord {
  id: string;
  executionId: string;
  tenantId: string;
  serverId: string;
  eventType: string;
  severity: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  detailsRedacted: Record<string, unknown>;
  createdAt: string;
}

export interface McpHealthSnapshot {
  serverId: string;
  serverSlug: string;
  serverName: string;
  transport: McpTransport;
  runtimeState: McpRuntimeState;
  healthStatus: McpServerHealthStatus;
  isEnabled: boolean;
  externalExecutionApproved: boolean;
  consecutiveFailures: number;
  circuitBreakerOpen: boolean;
  lastPingLatencyMs: number | null;
  lastHealthCheckAt: string | null;
  lastConnectedAt: string | null;
  recentErrors: Array<{ ts: string; code: string; message: string }>;
}

export interface McpEngineStatusDto {
  phase: 4;
  sdkPackage: typeof MCP_SDK_PACKAGE;
  sdkVersion: typeof MCP_SDK_VERSION;
  protocolVersion: typeof MCP_PROTOCOL_VERSION;
  externalExecutionEnabled: boolean;
  stdioAllowed: boolean;
  stdioAllowlistCount: number;
  supportedTransports: readonly McpSupportedTransport[];
  deprecatedTransportsDisabled: string[];
  totalServers: number;
  enabledServers: number;
  healthyServers: number;
  totalTools: number;
  pendingApprovals: number;
  activeExecutions: number;
  storageMode: 'postgres' | 'memory_ephemeral';
  auditFailClosed: true;
  servers: McpHealthSnapshot[];
}

export interface McpToolContextDescriptor {
  serverSlug: string;
  toolName: string;
  qualifiedName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  classification: McpToolClassification;
  requiresApproval: boolean;
  riskLevel: RiskLevel;
}

export interface McpPermissionEvaluation {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
  code:
    | 'ALLOWED'
    | 'ALLOWED_WITH_APPROVAL'
    | 'APPROVAL_REQUIRED'
    | 'DENIED_TOOL_DISABLED'
    | 'DENIED_SERVER_DISABLED'
    | 'DENIED_KILL_SWITCH'
    | 'DENIED_SCHEMA_INVALID'
    | 'DENIED_POLICY'
    | 'DENIED_RBAC'
    | 'DENIED_WRITE_SEPARATION'
    | 'DENIED_TENANT_MISMATCH'
    | 'DENIED_APPROVAL_INVALID'
    | 'DENIED_APPROVAL_EXPIRED'
    | 'DENIED_APPROVAL_USED'
    | 'DENIED_APPROVAL_MISMATCH';
  effectiveRateLimitRpm: number;
}

export interface McpServerPermissionSubject {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
}
