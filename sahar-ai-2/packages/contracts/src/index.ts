// ============================================================================
// SAHAR AI 2.0 — Shared Domain Contracts (Phase 0 Foundation)
// Covers all 18 core modules with strict TypeScript types.
// ============================================================================

export type PlatformRole = 'SUPER_ADMIN' | 'ADMIN' | 'ANALYST' | 'OPERATOR' | 'USER';

export type ProviderAdapterType =
  | 'gemini'
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'groq'
  | 'openrouter'
  | 'custom_openai'
  | 'custom_http';

export type VaultScope =
  | 'provider'
  | 'voice'
  | 'mcp'
  | 'sahar_uz'
  | 'skill'
  | 'integration';

export type McpTransport = 'streamable_http' | 'stdio' | 'legacy_sse';

export type McpPermissionMode =
  | 'deny'
  | 'read_only_auto'
  | 'require_approval'
  | 'super_admin_only';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type AgentSlug =
  | 'sahar_master'
  | 'research'
  | 'business'
  | 'sales'
  | 'finance'
  | 'inventory'
  | 'marketing'
  | 'coding'
  | 'document'
  | 'security'
  | 'personal_assistant';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export type VoiceProvider = 'gemini_live' | 'elevenlabs';

export type SupportedLanguage = 'uz' | 'ru' | 'en';

export interface UserProfile {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  role: PlatformRole;
  isActive: boolean;
}

export interface ProviderConfigSummary {
  id: string;
  slug: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  baseUrl?: string;
  isEnabled: boolean;
  supportsStream: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  hasKeyConfigured: boolean;
  maskedKeyHint?: string; // NEVER expose raw/decrypted keys to frontend
}

export interface ModelDefinition {
  id: string;
  providerSlug: string;
  modelId: string;
  displayName: string;
  capabilities: {
    chat: boolean;
    reasoning: boolean;
    vision: boolean;
    coding: boolean;
    embeddings: boolean;
    liveVoice: boolean;
    tts: boolean;
  };
  inputCostPer1m: number;
  outputCostPer1m: number;
  contextWindow: number;
  routingPriority: number;
  isEnabled: boolean;
}

export interface McpServerSummary {
  id: string;
  name: string;
  transport: McpTransport;
  endpointUrl?: string;
  status: 'connected' | 'disconnected' | 'error';
  isEnabled: boolean;
  discoveredToolsCount: number;
  discoveredResourcesCount: number;
  discoveredPromptsCount: number;
  lastConnectedAt?: string;
}

export interface McpToolPolicy {
  serverId: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permissionMode: McpPermissionMode;
  riskLevel: RiskLevel;
  isEnabled: boolean;
}

export interface SkillSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  sourceType: 'manual' | 'zip' | 'github';
  activeVersion?: string;
  isEnabled: boolean;
  sandboxPolicy: {
    network: 'deny' | 'allowlist';
    fs: 'readonly' | 'none';
    timeoutMs: number;
    memoryMb: number;
  };
}

export interface AgentDefinition {
  slug: AgentSlug;
  name: string;
  description: string;
  defaultModelHint: string;
  allowedToolCategories: string[];
  requiresApprovalForWrites: boolean;
}

export interface ApprovalRequestRecord {
  id: string;
  agentRunId?: string;
  requestedByUserId: string;
  actionType: 'mcp_tool' | 'skill_exec' | 'sahar_uz_write' | 'automation' | 'policy_change';
  targetRef: string;
  payloadPreview: Record<string, unknown>;
  riskLevel: Exclude<RiskLevel, 'low'>;
  status: ApprovalStatus;
  decidedByUserId?: string; // MUST be a human; AI can never self-approve
  decidedAt?: string;
  expiresAt: string;
  createdAt: string;
}

export interface ChatStreamEvent {
  type:
    | 'meta'
    | 'text_delta'
    | 'thought_delta'
    | 'tool_call'
    | 'tool_result'
    | 'agent_step'
    | 'approval_required'
    | 'citation'
    | 'usage'
    | 'done'
    | 'error';
  data: Record<string, unknown>;
}

export interface SaharUzIntegrationContract {
  baseUrlConfigured: boolean;
  writesEnabled: boolean;
  authMode: 'service_token' | 'unconfigured';
  directDbAccessAllowed: false; // Hard invariant
}

export const PHASE_0_CORE_MODULES = [
  'universal_ai_chat',
  'ai_provider_manager',
  'model_router',
  'secure_api_key_vault',
  'universal_mcp_client',
  'skills_manager',
  'agent_orchestration_engine',
  'approval_and_permission_engine',
  'gemini_live_voice',
  'elevenlabs_voice',
  'long_term_memory',
  'knowledge_base_rag',
  'internet_research',
  'document_intelligence',
  'sahar_uz_integration_adapter',
  'usage_and_cost_analytics',
  'automation_studio',
  'security_and_audit_center',
] as const;

export const AGENT_REGISTRY_BLUEPRINT: readonly AgentDefinition[] = [
  {
    slug: 'sahar_master',
    name: 'SAHAR MASTER AGENT',
    description: 'Top-level planner that coordinates specialized agents, memory, tools, and approvals.',
    defaultModelHint: 'gemini-4-neon',
    allowedToolCategories: ['planning', 'delegation', 'rag', 'memory', 'read_only_business'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'research',
    name: 'Research Agent',
    description: 'Web research, cross-source verification, and citation-backed synthesis.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['web_search', 'url_context', 'rag'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'business',
    name: 'Business Agent',
    description: 'Executive KPI review, branch comparisons, and operational diagnostics.',
    defaultModelHint: 'gemini-4-neon',
    allowedToolCategories: ['sahar_uz_read', 'rag', 'memory'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'sales',
    name: 'Sales Agent',
    description: 'Order velocity analysis, basket insights, and customer retention analysis.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['sahar_uz_read', 'analytics_read'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'finance',
    name: 'Finance Agent',
    description: 'Revenue/expense summary, margin checks, and reconciliation analysis (strict approval for writes).',
    defaultModelHint: 'gemini-4-carbon',
    allowedToolCategories: ['finance_read', 'document_read'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'inventory',
    name: 'Inventory Agent',
    description: 'Stock health monitoring, reorder recommendations, and supplier price trends.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['inventory_read', 'supplier_read'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'marketing',
    name: 'Marketing Agent',
    description: 'Campaign briefs, promo copywriting (UZ/RU/EN), and banner performance analysis.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['rag', 'analytics_read', 'web_search'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'coding',
    name: 'Coding Agent',
    description: 'Architecture, code review, TypeScript/SQL generation, and test authoring.',
    defaultModelHint: 'gemini-4-neon',
    allowedToolCategories: ['sandbox_exec', 'rag'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'document',
    name: 'Document Agent',
    description: 'PDF/DOCX/XLSX/CSV/image extraction, structured parsing, and citation indexing.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['document_read', 'rag'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'security',
    name: 'Security Agent',
    description: 'Audit log inspection, policy verification, MCP/skill risk checks.',
    defaultModelHint: 'gemini-4-carbon',
    allowedToolCategories: ['audit_read', 'policy_read'],
    requiresApprovalForWrites: true,
  },
  {
    slug: 'personal_assistant',
    name: 'Personal Assistant',
    description: 'Scheduling notes, drafting messages, memory recall, and voice companionship.',
    defaultModelHint: 'gemini-helium',
    allowedToolCategories: ['memory', 'rag', 'web_search'],
    requiresApprovalForWrites: true,
  },
] as const;

export type {
  AuthMeResponse,
  HealthCheckDetail,
  ReadinessResponse,
  AuditLogEntryDto,
  ModuleStatusDto,
  ApiErrorResponse,
} from './phase1.js';

export type {
  RoutingMode,
  ProviderKeySource,
  ProviderConnectionStatus,
  CircuitBreakerState,
  CostSource,
  ModelAvailabilityStatus,
  NormalizedProviderErrorCode,
  NormalizedProviderError,
  ProviderCapabilities,
  CustomHttpMapping,
  VaultKeySummary,
  ModelPricingMetadata,
  ModelRegistryEntry,
  ProviderHealthSnapshot,
  ProviderPublicRecord,
  RoutingCandidateScore,
  RoutingDecision,
  NormalizedUsage,
  UsageRecordDto,
  UsageSummaryDto,
  Phase2ChatMessage,
  Phase2ToolDefinition,
  Phase2StreamEvent,
  SecurityWarningFlag,
  VaultStatusDto,
} from './phase2.js';

export { MEMORY_CATEGORIES } from './phase3.js';
export type {
  MemoryCategory,
  MemoryVisibility,
  MemoryRetentionPolicy,
  MemorySourceType,
  MessageRole,
  MessageStatus,
  AttachmentScanStatus,
  ConversationFolderDto,
  ConversationSummaryDto,
  ConversationDto,
  MessageDto,
  MemoryDto,
  RetrievedMemoryResult,
  UserMemorySettingsDto,
  AttachmentDto,
  AssembledContextResult,
} from './phase3.js';
export {
  MCP_SDK_PACKAGE,
  MCP_SDK_VERSION,
  MCP_PROTOCOL_VERSION,
  MCP_SUPPORTED_TRANSPORTS,
} from './phase4.js';
export type {
  McpSupportedTransport,
  McpServerHealthStatus,
  McpRuntimeState,
  McpToolClassification,
  McpCredentialAuthType,
  McpExecutionStatus,
  McpToolAnnotations,
  McpServerCapabilities,
  McpCredentialReferenceDto,
  McpServerVersionRecord,
  McpServerRecord,
  McpToolRecord,
  McpToolPermissionRecord,
  McpApprovalRecord,
  McpExecutionRecord,
  McpExecutionEventRecord,
  McpHealthSnapshot,
  McpEngineStatusDto,
  McpToolContextDescriptor,
  McpPermissionEvaluation,
  McpServerPermissionSubject,
} from './phase4.js';

export {
  AGENT_ENGINE_PHASE,
  AGENT_RUN_STATUSES,
  AGENT_STEP_TYPES,
  AGENT_STEP_STATUSES,
  DEFAULT_AGENT_SANDBOX_POLICY,
  DEFAULT_AGENT_BUDGET_CONFIG,
} from './phase5.js';
export type {
  AgentRunStatus,
  AgentStepType,
  AgentStepStatus,
  AgentCoordinationMode,
  AgentScheduleOverlapPolicy,
  AgentSandboxPolicy,
  AgentBudgetConfig,
  AgentUsageSnapshot,
  AgentDefinitionRecord,
  AgentDefinitionVersionRecord,
  AgentPlanStep,
  AgentPlanDocument,
  AgentRunRecord,
  AgentTaskStepRecord,
  AgentCheckpointRecord,
  AgentApprovalRecord,
  AgentRunEventRecord,
  AgentScheduleRecord,
  AgentUsageLedgerRecord,
  AgentEngineStatusDto,
  AgentActorContext,
} from './phase5.js';

export {
  PHASE6_PERMISSION_KEYS,
  WORKFLOW_NODE_ALLOWLIST,
  KNOWLEDGE_VISIBILITIES,
  RAG_MODES,
  EVAL_TARGET_TYPES,
  MARKETPLACE_SOURCES,
  APPROVAL_TARGET_TYPES,
  APPROVAL_SOURCE_TYPES,
  APPROVAL_INBOX_STATUSES,
  APPROVAL_COMMENT_TYPES,
  APPROVAL_ESCALATION_ACTIONS,
  APPROVAL_POLICY_RISK_LEVELS,
  KNOWLEDGE_DOCUMENT_STATUSES,
  KNOWLEDGE_INGESTION_JOB_STATUSES,
  KNOWLEDGE_MEMBERSHIP_SUBJECT_TYPES,
  KNOWLEDGE_MEMBERSHIP_LEVELS,
  KNOWLEDGE_SUPPORTED_MIME_TYPES,
  RAG_ANSWER_MODES,
  RAG_RETRIEVAL_METHODS,
  RAG_BACKENDS,
  EVAL_RUN_STATUSES,
  EVAL_ITEM_STATUSES,
  EVAL_GATE_STATUSES,
  EVAL_METRIC_ORIGINS,
  WORKFLOW_MAX_NODES,
  WORKFLOW_MAX_EDGES,
  WORKFLOW_MAX_DEPTH,
  WORKFLOW_MAX_DURATION_MS,
  WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE,
  WORKFLOW_FORBIDDEN_NODE_TYPES,
  WORKFLOW_STATUSES,
  WORKFLOW_VERSION_STATUSES,
  WORKFLOW_TRIGGER_TYPES,
  WORKFLOW_RUN_STATUSES,
  WORKFLOW_NODE_RUN_STATUSES,
  WORKFLOW_ERROR_POLICIES,
  WORKFLOW_CONDITION_OPERATORS,
  MARKETPLACE_PACKAGE_SCHEMA_VERSION,
  MARKETPLACE_MAX_PACKAGE_BYTES,
  MARKETPLACE_TEMPLATE_STATUSES,
  MARKETPLACE_SECURITY_SCAN_STATUSES,
  MARKETPLACE_INSTALLATION_STATUSES,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_EVENT_TYPES,
  ANALYTICS_RANGE_PRESETS,
  ANALYTICS_MAX_RANGE_DAYS,
  ANALYTICS_DEFAULT_RANGE_DAYS,
  ANALYTICS_DATA_AVAILABILITY,
  ANALYTICS_COST_GROUP_BY,
  ANALYTICS_FAILURE_DOMAINS,
} from './phase6.js';
export type {
  Phase6PermissionKey,
  WorkflowNodeType,
  KnowledgeVisibility,
  RagMode,
  EvalTargetType,
  MarketplaceSource,
  IdempotencyKeyState,
  RagCitationHandle,
  RagSearchPortResult,
  RagSearchPort,
  ApprovalTargetType,
  ApprovalSourceType,
  ApprovalInboxStatus,
  ApprovalCommentType,
  ApprovalEscalationAction,
  ApprovalPolicyRiskLevel,
  UnifiedApprovalItem,
  ApprovalReviewCommentRecord,
  ApprovalEscalationRecord,
  ApprovalEscalationPolicyRecord,
  ApprovalAuditTimelineEntry,
  ApprovalCursorPage,
  KnowledgeDocumentStatus,
  KnowledgeIngestionJobStatus,
  KnowledgeMembershipSubjectType,
  KnowledgeMembershipLevel,
  KnowledgeSupportedMimeType,
  KnowledgeBaseRecord,
  KnowledgeBaseStats,
  KnowledgeBaseMembershipRecord,
  KnowledgeDocumentRecord,
  KnowledgeDocumentVersionRecord,
  KnowledgeChunkRecord,
  KnowledgeIngestionJobRecord,
  KnowledgeCursorPage,
  RagAnswerMode,
  RagRetrievalMethod,
  RagBackend,
  RagExtendedCitation,
  RagRetrievedChunk,
  RagTimingMetrics,
  RagDiagnostics,
  RagSearchResponse,
  RagContextResponse,
  RagQueryResponse,
  RagCitationResolution,
  RagConfigRecord,
  RagRetrievalLogRecord,
  RagCursorPage,
  EvalRunStatus,
  EvalItemStatus,
  EvalGateStatus,
  EvalMetricOrigin,
  EvalThresholdRule,
  EvalRegressionThresholds,
  EvalDatasetItemInput,
  EvalDatasetRecord,
  EvalDatasetVersionRecord,
  EvalDatasetItemRecord,
  EvalConfigRecord,
  EvalJudgeMetrics,
  EvalDeterministicMetrics,
  EvalSummaryMetrics,
  EvalReproducibilityMetadata,
  EvalRunRecord,
  EvalResultRecord,
  EvalBaselineRecord,
  EvalMetricDelta,
  EvalRegressionComparison,
  EvalCursorPage,
  WorkflowStatus,
  WorkflowVersionStatus,
  WorkflowTriggerType,
  WorkflowRunStatus,
  WorkflowNodeRunStatus,
  WorkflowErrorPolicy,
  WorkflowConditionOperator,
  WorkflowConditionExpr,
  WorkflowTransformMapping,
  WorkflowNodePosition,
  WorkflowNodeConfig,
  WorkflowNode,
  WorkflowEdge,
  WorkflowDefinition,
  WorkflowTriggerConfig,
  WorkflowValidationIssue,
  WorkflowValidationResult,
  WorkflowRecord,
  WorkflowVersionRecord,
  WorkflowDryRunStep,
  WorkflowDryRunResult,
  WorkflowRunRecord,
  WorkflowNodeRunRecord,
  WorkflowCheckpointRecord,
  WorkflowRunEventRecord,
  WorkflowNodeCatalogEntry,
  WorkflowCursorPage,
  MarketplaceTemplateStatus,
  MarketplaceSecurityScanStatus,
  MarketplaceInstallationStatus,
  MarketplaceCategory,
  MarketplaceEventType,
  MarketplaceSecurityFinding,
  MarketplacePackageParameterDef,
  MarketplacePackageManifest,
  MarketplacePackageEnvelope,
  MarketplaceCompatibilityReport,
  MarketplaceTemplateRecord,
  MarketplaceTemplateVersionRecord,
  MarketplaceInstallationRecord,
  MarketplacePackageEventRecord,
  MarketplacePackagePreview,
  MarketplaceCursorPage,
  AnalyticsRangePreset,
  AnalyticsDataAvailability,
  AnalyticsCostGroupBy,
  AnalyticsFailureDomain,
  AnalyticsTimeWindow,
  AnalyticsSourceCoverage,
  AnalyticsNullableMetric,
  AnalyticsTrendPoint,
  AnalyticsOverviewResponse,
  AnalyticsTrendsResponse,
  AnalyticsWorkflowItem,
  AnalyticsWorkflowNodePerf,
  AnalyticsWorkflowsResponse,
  AnalyticsAgentItem,
  AnalyticsAgentsResponse,
  AnalyticsEvaluationRunSummary,
  AnalyticsEvaluationsResponse,
  AnalyticsRagResponse,
  AnalyticsHitlResponse,
  AnalyticsMarketplaceResponse,
  AnalyticsUsageCostBucket,
  AnalyticsUsageCostResponse,
  AnalyticsFailuresResponse,
  AnalyticsFiltersResponse,
  AnalyticsMetricDefinition,
  AnalyticsMetadataResponse,
} from './phase6.js';
