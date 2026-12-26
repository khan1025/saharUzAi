// ============================================================================
// SAHAR AI 2.0 — Phase 6 Shared Contracts (Sub-Phase 6.0 Foundation)
// Zero runtime dependencies; defines shared permissions, feature constants,
// and narrow L0 ports to guarantee acyclic L0 -> L6 architecture.
// ============================================================================

import type { PlatformRole } from './index.js';

export const PHASE6_PERMISSION_KEYS = [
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
] as const;

export type Phase6PermissionKey = (typeof PHASE6_PERMISSION_KEYS)[number];

export const WORKFLOW_NODE_ALLOWLIST = [
  'trigger',
  'condition',
  'switch',
  'parallel_join',
  'ai_prompt',
  'rag_retrieve',
  'agent_run',
  'mcp_tool',
  'human_approval',
  'transform_template',
  'notify_internal',
  'end',
] as const;

export type WorkflowNodeType = (typeof WORKFLOW_NODE_ALLOWLIST)[number];

export const KNOWLEDGE_VISIBILITIES = [
  'private',
  'team',
  'tenant',
  'role_restricted',
] as const;

export type KnowledgeVisibility = (typeof KNOWLEDGE_VISIBILITIES)[number];

export const RAG_MODES = ['hybrid', 'semantic', 'lexical'] as const;

export type RagMode = (typeof RAG_MODES)[number];

export const EVAL_TARGET_TYPES = [
  'model',
  'prompt',
  'rag',
  'agent',
  'workflow',
] as const;

export type EvalTargetType = (typeof EVAL_TARGET_TYPES)[number];

export const MARKETPLACE_SOURCES = [
  'internal',
  'platform_curated',
  'imported',
] as const;

export type MarketplaceSource = (typeof MARKETPLACE_SOURCES)[number];

export type IdempotencyKeyState = 'in_flight' | 'completed' | 'released';

export interface RagCitationHandle {
  handle: string;
  documentId: string;
  versionId: string;
  chunkId: string;
  title: string;
  pageNumber: number | null;
  headingPath: string | null;
  snippet: string;
  score: number;
}

export interface RagSearchPortResult {
  fencedContextText: string;
  citations: RagCitationHandle[];
  insufficientEvidence: boolean;
  degradedMode: 'lexical_only' | null;
  retrievalLogId: string | null;
}

/**
 * Narrow L0 dependency-inversion port allowing Phase 5 (L3) agents to query
 * Phase 6.3 RAG 2.0 (L2) without introducing reverse imports.
 */
export interface RagSearchPort {
  searchContext(input: {
    tenantId: string;
    userId: string;
    userRole: string;
    query: string;
    kbIds?: string[];
    topK?: number;
    tokenBudget?: number;
    requestId?: string | null;
  }): Promise<RagSearchPortResult>;
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.5 — Unified Human-in-the-loop (HITL) Workspace Contracts
// Facade strictly over existing Phase 4 (mcp_approvals) & Phase 5 (approval_requests)
// ----------------------------------------------------------------------------

export const APPROVAL_TARGET_TYPES = ['approval_request', 'mcp_approval'] as const;
export type ApprovalTargetType = (typeof APPROVAL_TARGET_TYPES)[number];

export const APPROVAL_SOURCE_TYPES = ['agent', 'mcp_tool', 'workflow'] as const;
export type ApprovalSourceType = (typeof APPROVAL_SOURCE_TYPES)[number];

export const APPROVAL_INBOX_STATUSES = [
  'pending',
  'changes_requested',
  'approved',
  'rejected',
  'expired',
] as const;
export type ApprovalInboxStatus = (typeof APPROVAL_INBOX_STATUSES)[number];

export const APPROVAL_COMMENT_TYPES = [
  'note',
  'change_request',
  'escalation_note',
  'decision_rationale',
] as const;
export type ApprovalCommentType = (typeof APPROVAL_COMMENT_TYPES)[number];

export const APPROVAL_ESCALATION_ACTIONS = [
  'warned',
  'escalated',
  'expired_denied',
] as const;
export type ApprovalEscalationAction = (typeof APPROVAL_ESCALATION_ACTIONS)[number];

export const APPROVAL_POLICY_RISK_LEVELS = ['medium', 'high', 'critical'] as const;
export type ApprovalPolicyRiskLevel = (typeof APPROVAL_POLICY_RISK_LEVELS)[number];

export interface UnifiedApprovalItem {
  id: string;
  targetType: ApprovalTargetType;
  tenantId: string;
  sourceType: ApprovalSourceType;
  sourceRefId: string | null;
  agentRunId: string | null;
  stepId: string | null;
  mcpApprovalId: string | null;
  serverId: string | null;
  toolId: string | null;
  toolName: string | null;
  actionType: string;
  targetRef: string;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  workspaceStatus: ApprovalInboxStatus;
  hasChangeRequest: boolean;
  changeRequestCount: number;
  commentCount: number;
  payloadPreviewRedacted: Record<string, unknown>;
  argsSha256: string | null;
  toolSchemaHash: string | null;
  idempotencyKey: string | null;
  requestedByUserId: string;
  assignedToUserId: string | null;
  escalationLevel: number;
  slaDueAt: string | null;
  isOverdue: boolean;
  decisionNote: string | null;
  decidedByUserId: string | null;
  decidedAt: string | null;
  consumedAt: string | null;
  expiresAt: string;
  createdAt: string;
  /** Explicit safety reminder: approval grants one bound attempt, never guarantees execution. */
  executionNote: string;
}

export interface ApprovalReviewCommentRecord {
  id: string;
  tenantId: string;
  approvalTargetType: ApprovalTargetType;
  approvalTargetId: string;
  authorUserId: string;
  authorRole: string;
  commentType: ApprovalCommentType;
  bodyRedacted: string;
  createdAt: string;
}

export interface ApprovalEscalationRecord {
  id: string;
  tenantId: string;
  approvalTargetType: ApprovalTargetType;
  approvalTargetId: string;
  fromLevel: number;
  toLevel: number;
  escalatedToRole: 'ADMIN' | 'SUPER_ADMIN';
  reason: string;
  actionTaken: ApprovalEscalationAction;
  createdAt: string;
}

export interface ApprovalEscalationPolicyRecord {
  id: string;
  tenantId: string;
  riskLevel: ApprovalPolicyRiskLevel;
  warnAfterSeconds: number;
  escalateAfterSeconds: number;
  maxTtlSeconds: number;
  escalateToRole: 'ADMIN' | 'SUPER_ADMIN';
  /** Fail-closed invariant: timeout can ONLY expire/deny, never auto-approve. */
  onTimeout: 'expire_deny';
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalAuditTimelineEntry {
  id: string;
  eventType: string;
  actorUserId: string | null;
  actorRole: string | null;
  resourceType: string;
  resourceId: string | null;
  outcome: string;
  requestId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ApprovalCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.2 — Knowledge Base Engine Contracts
// Extends existing Phase 3 attachments, knowledge_documents, and knowledge_chunks
// ----------------------------------------------------------------------------

export const KNOWLEDGE_DOCUMENT_STATUSES = [
  'uploaded',
  'scanning',
  'clean',
  'queued',
  'processing',
  'indexing',
  'indexed',
  'ready',
  'rejected',
  'quarantined',
  'failed',
  'archived',
] as const;
export type KnowledgeDocumentStatus = (typeof KNOWLEDGE_DOCUMENT_STATUSES)[number];

export const KNOWLEDGE_INGESTION_JOB_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
] as const;
export type KnowledgeIngestionJobStatus = (typeof KNOWLEDGE_INGESTION_JOB_STATUSES)[number];

export const KNOWLEDGE_MEMBERSHIP_SUBJECT_TYPES = ['user', 'role'] as const;
export type KnowledgeMembershipSubjectType = (typeof KNOWLEDGE_MEMBERSHIP_SUBJECT_TYPES)[number];

export const KNOWLEDGE_MEMBERSHIP_LEVELS = ['reader', 'editor', 'manager'] as const;
export type KnowledgeMembershipLevel = (typeof KNOWLEDGE_MEMBERSHIP_LEVELS)[number];

export const KNOWLEDGE_SUPPORTED_MIME_TYPES = [
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;
export type KnowledgeSupportedMimeType = (typeof KNOWLEDGE_SUPPORTED_MIME_TYPES)[number];

export interface KnowledgeBaseRecord {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description: string;
  visibility: KnowledgeVisibility;
  allowedRoles: string[];
  embeddingModel: string;
  embeddingDimensions: number;
  chunkSizeTokens: number;
  chunkOverlapTokens: number;
  retentionDays: number | null;
  ownerUserId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface KnowledgeBaseStats {
  totalDocuments: number;
  indexedDocuments: number;
  pendingDocuments: number;
  failedDocuments: number;
  archivedDocuments: number;
  totalChunks: number;
  injectionWarningChunks: number;
}

export interface KnowledgeBaseMembershipRecord {
  id: string;
  tenantId: string;
  kbId: string;
  subjectType: KnowledgeMembershipSubjectType;
  subjectId: string;
  permissionLevel: KnowledgeMembershipLevel;
  grantedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentRecord {
  id: string;
  tenantId: string;
  kbId: string | null;
  ownerId: string;
  attachmentId: string | null;
  activeVersionId: string | null;
  title: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  contentSha256: string | null;
  visibility: KnowledgeVisibility;
  allowedRoles: string[];
  status: KnowledgeDocumentStatus;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface KnowledgeDocumentVersionRecord {
  id: string;
  tenantId: string;
  documentId: string;
  versionNumber: number;
  attachmentId: string | null;
  sha256: string;
  contentSha256: string | null;
  mimeType: string;
  byteSize: number;
  status: KnowledgeDocumentStatus;
  embeddingProvider: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  chunkCount: number;
  injectionWarningCount: number;
  metadata: Record<string, unknown>;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  createdByUserId: string;
  createdAt: string;
  indexedAt: string | null;
}

export interface KnowledgeChunkRecord {
  id: string;
  tenantId: string;
  documentId: string;
  versionId: string | null;
  chunkIndex: number;
  isActiveVersion: boolean;
  content: string;
  contentSha256: string | null;
  headingPath: string | null;
  pageNumber: number | null;
  sheetRange: string | null;
  charStart: number | null;
  charEnd: number | null;
  tokenCount: number | null;
  injectionWarning: boolean;
  injectionPatterns: string[];
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  metadata: Record<string, unknown>;
  archivedAt: string | null;
}

export interface KnowledgeIngestionJobRecord {
  id: string;
  tenantId: string;
  kbId: string;
  documentId: string;
  versionId: string;
  idempotencyKey: string | null;
  status: KnowledgeIngestionJobStatus;
  stage: string;
  attempt: number;
  maxAttempts: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  nextRunAt: string;
  lastErrorCode: string | null;
  lastErrorRedacted: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface KnowledgeCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.3 — RAG 2.0 Advanced Retrieval & Grounded Answer Engine
// ----------------------------------------------------------------------------

export const RAG_ANSWER_MODES = ['strict', 'labeled_inference'] as const;
export type RagAnswerMode = (typeof RAG_ANSWER_MODES)[number];

export const RAG_RETRIEVAL_METHODS = ['semantic', 'lexical', 'hybrid'] as const;
export type RagRetrievalMethod = (typeof RAG_RETRIEVAL_METHODS)[number];

export const RAG_BACKENDS = ['postgres_pgvector', 'dev_memory_simulation'] as const;
export type RagBackend = (typeof RAG_BACKENDS)[number];

export interface RagExtendedCitation extends RagCitationHandle {
  kbId: string;
  versionNumber: number | null;
  sheetRange: string | null;
  retrievalMethod: RagRetrievalMethod;
  semanticRank: number | null;
  lexicalRank: number | null;
  semanticScore: number | null;
  lexicalScore: number | null;
  rrfScore: number;
  rerankScore: number;
  injectionWarning: boolean;
  injectionPatterns: string[];
}

export interface RagRetrievedChunk extends RagExtendedCitation {
  content: string;
  tokenCount: number;
  chunkIndex: number;
  contentSha256: string | null;
}

export interface RagTimingMetrics {
  aclMs: number;
  embedMs: number;
  semanticMs: number;
  lexicalMs: number;
  fusionMs: number;
  rerankMs: number;
  contextMs: number;
  generationMs: number;
  totalMs: number;
}

export interface RagDiagnostics {
  backend: RagBackend;
  mode: RagMode;
  requestedKbCount: number;
  allowedKbCount: number;
  semanticCount: number;
  lexicalCount: number;
  fusedCount: number;
  deduplicatedCount: number;
  returnedCount: number;
  droppedBelowMinScore: number;
  droppedForBudget: number;
  contextTokenEstimate: number;
  tokenBudget: number;
  topScore: number | null;
  injectionWarningCount: number;
  embeddingProvider: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  degradedMode: 'lexical_only' | null;
  timingMs: RagTimingMetrics;
}

export interface RagSearchResponse {
  chunks: RagRetrievedChunk[];
  citations: RagExtendedCitation[];
  insufficientEvidence: boolean;
  degradedMode: 'lexical_only' | null;
  diagnostics: RagDiagnostics;
  retrievalLogId: string | null;
  requestId: string | null;
}

export interface RagContextResponse {
  fencedContextText: string;
  citations: RagExtendedCitation[];
  tokenEstimate: number;
  tokenBudget: number;
  insufficientEvidence: boolean;
  degradedMode: 'lexical_only' | null;
  diagnostics: RagDiagnostics;
  retrievalLogId: string | null;
  requestId: string | null;
}

export interface RagQueryResponse {
  answer: string;
  answerMode: RagAnswerMode;
  grounded: boolean;
  insufficientEvidence: boolean;
  containsLabeledInference: boolean;
  citations: RagExtendedCitation[];
  citedHandles: string[];
  rejectedCitationHandles: string[];
  degradedMode: 'lexical_only' | null;
  provider: {
    providerSlug: string;
    modelId: string;
    routingDecisionId: string | null;
    switchedViaFallback: boolean;
    inputTokens: number | null;
    outputTokens: number | null;
    estimatedCostUsd: number | null;
  } | null;
  diagnostics: RagDiagnostics;
  retrievalLogId: string | null;
  requestId: string | null;
}

export interface RagCitationResolution {
  chunkId: string;
  kbId: string;
  documentId: string;
  versionId: string | null;
  versionNumber: number | null;
  title: string;
  mimeType: string;
  pageNumber: number | null;
  headingPath: string | null;
  sheetRange: string | null;
  chunkIndex: number;
  charStart: number | null;
  charEnd: number | null;
  tokenCount: number | null;
  injectionWarning: boolean;
  injectionPatterns: string[];
  content: string;
  archived: boolean;
  activeVersion: boolean;
}

export interface RagConfigRecord {
  tenantId: string;
  defaultTopK: number;
  minScore: number;
  maxContextTokens: number;
  defaultAnswerMode: RagAnswerMode;
  rrfK: number;
  semanticWeight: number;
  lexicalWeight: number;
  requireSemantic: boolean;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface RagRetrievalLogRecord {
  id: string;
  tenantId: string;
  userId: string;
  userRole: string;
  requestId: string | null;
  querySha256: string;
  kbIds: string[];
  mode: RagMode;
  answerMode: RagAnswerMode | null;
  backend: RagBackend;
  semanticCount: number;
  lexicalCount: number;
  rrfCount: number;
  returnedCount: number;
  semanticLatencyMs: number | null;
  lexicalLatencyMs: number | null;
  rerankLatencyMs: number | null;
  totalLatencyMs: number;
  contextTokenEstimate: number;
  providerSlug: string | null;
  modelId: string | null;
  citationCount: number;
  topScore: number | null;
  insufficientEvidence: boolean;
  degradedMode: 'lexical_only' | null;
  injectionWarningCount: number;
  citedChunkIds: string[];
  failureCategory: string | null;
  feedbackRating: -1 | 1 | null;
  createdAt: string;
}

export interface RagCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.4 — AI Evaluation Engine (Deterministic + Opt-In LLM-as-Judge)
// ----------------------------------------------------------------------------

export const EVAL_RUN_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
  'budget_exceeded',
] as const;
export type EvalRunStatus = (typeof EVAL_RUN_STATUSES)[number];

export const EVAL_ITEM_STATUSES = ['passed', 'failed', 'error', 'skipped_budget'] as const;
export type EvalItemStatus = (typeof EVAL_ITEM_STATUSES)[number];

export const EVAL_GATE_STATUSES = ['pending', 'pass', 'warning', 'fail'] as const;
export type EvalGateStatus = (typeof EVAL_GATE_STATUSES)[number];

export const EVAL_METRIC_ORIGINS = ['deterministic', 'llm_judge'] as const;
export type EvalMetricOrigin = (typeof EVAL_METRIC_ORIGINS)[number];

export interface EvalThresholdRule {
  direction: 'higher_is_better' | 'lower_is_better';
  warnDelta: number;
  failDelta: number;
}

export interface EvalRegressionThresholds {
  recallAtK?: EvalThresholdRule;
  precisionAtK?: EvalThresholdRule;
  mrr?: EvalThresholdRule;
  ndcgAtK?: EvalThresholdRule;
  citationPrecision?: EvalThresholdRule;
  citationRecall?: EvalThresholdRule;
  citationValidity?: EvalThresholdRule;
  answerCorrectness?: EvalThresholdRule;
  answerRelevance?: EvalThresholdRule;
  groundedness?: EvalThresholdRule;
  unsupportedClaimRate?: EvalThresholdRule;
  insufficientEvidenceAccuracy?: EvalThresholdRule;
  latencyP95Ms?: EvalThresholdRule;
  costUsdTotal?: EvalThresholdRule;
}

export interface EvalDatasetItemInput {
  input: Record<string, unknown>;
  expectedOutput?: Record<string, unknown> | null;
  expectedCitationDocIds?: string[];
  expectedChunkIds?: string[];
  expectedInsufficientEvidence?: boolean;
  language?: 'uz' | 'ru' | 'en' | 'multi';
  category?: string | null;
  tags?: string[];
}

export interface EvalDatasetRecord {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description: string | null;
  targetType: EvalTargetType;
  activeVersionId: string | null;
  latestVersionNumber: number;
  datasetSha256: string | null;
  itemCount: number;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface EvalDatasetVersionRecord {
  id: string;
  tenantId: string;
  datasetId: string;
  versionNumber: number;
  schemaVersion: number;
  datasetSha256: string;
  itemCount: number;
  notes: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface EvalDatasetItemRecord {
  id: string;
  tenantId: string;
  datasetId: string;
  datasetVersionId: string;
  itemIndex: number;
  inputJson: Record<string, unknown>;
  expectedOutputJson: Record<string, unknown> | null;
  expectedCitationDocIds: string[];
  expectedChunkIds: string[];
  expectedInsufficientEvidence: boolean;
  language: string;
  category: string | null;
  tags: string[];
  itemSha256: string;
  createdAt: string;
}

export interface EvalConfigRecord {
  tenantId: string;
  defaultBudgetUsdCap: number;
  defaultTokenBudget: number;
  maxConcurrency: number;
  itemTimeoutMs: number;
  maxItemsPerRun: number;
  defaultTopK: number;
  llmJudgeAllowedByTenant: boolean;
  thresholds: EvalRegressionThresholds;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface EvalJudgeMetrics {
  origin: 'llm_judge';
  disclaimer: string;
  relevance: number | null;
  groundedness: number | null;
  completeness: number | null;
  hallucinationFlag: boolean | null;
  rationaleRedacted: string | null;
  judgeProvider: string;
  judgeModel: string;
  judgePromptVersion: string;
  judgePromptSha256: string;
}

export interface EvalDeterministicMetrics {
  origin: 'deterministic';
  k: number;
  exactMatch: number | null;
  answerCorrectness: number | null;
  answerRelevance: number | null;
  recallAtK: number | null;
  precisionAtK: number | null;
  mrr: number | null;
  ndcgAtK: number | null;
  citationPrecision: number | null;
  citationRecall: number | null;
  citationValidity: number | null;
  citationCoverage: number | null;
  groundedness: number | null;
  unsupportedClaimCount: number;
  unsupportedClaimRate: number | null;
  insufficientEvidenceExpected: boolean;
  insufficientEvidenceActual: boolean;
  insufficientEvidenceCorrect: boolean | null;
}

export interface EvalSummaryMetrics {
  totalItems: number;
  completedItems: number;
  passedItems: number;
  failedItems: number;
  errorItems: number;
  skippedBudgetItems: number;
  k: number;
  deterministic: {
    exactMatch: number | null;
    answerCorrectness: number | null;
    answerRelevance: number | null;
    recallAtK: number | null;
    precisionAtK: number | null;
    mrr: number | null;
    ndcgAtK: number | null;
    citationPrecision: number | null;
    citationRecall: number | null;
    citationValidity: number | null;
    citationCoverage: number | null;
    groundedness: number | null;
    unsupportedClaimRate: number | null;
    insufficientEvidenceAccuracy: number | null;
  };
  judge: {
    enabled: boolean;
    disclaimer: string | null;
    judgeModel: string | null;
    judgePromptVersion: string | null;
    avgRelevance: number | null;
    avgGroundedness: number | null;
    avgCompleteness: number | null;
    hallucinationRate: number | null;
  };
  performance: {
    latencyP50Ms: number | null;
    latencyP95Ms: number | null;
    tokensTotal: number;
    costUsdTotal: number;
  };
}

export interface EvalReproducibilityMetadata {
  engineVersion: string;
  datasetId: string;
  datasetVersionId: string;
  datasetVersionNumber: number;
  datasetSha256: string;
  targetType: EvalTargetType;
  targetConfigSha256: string;
  k: number;
  providerSlug: string | null;
  modelId: string | null;
  promptVersion: string | null;
  ragMode: RagMode | null;
  judgeEnabled: boolean;
  judgeModel: string | null;
  judgePromptVersion: string | null;
  judgePromptSha256: string | null;
  executionBackend: 'postgres' | 'dev_memory_simulation';
  metricFormulasVersion: string;
}

export interface EvalRunRecord {
  id: string;
  tenantId: string;
  datasetId: string;
  datasetVersionId: string;
  datasetSha256: string;
  baselineId: string | null;
  baselineRunId: string | null;
  targetType: EvalTargetType;
  targetConfigJson: Record<string, unknown>;
  reproducibilityJson: EvalReproducibilityMetadata;
  judgeEnabled: boolean;
  judgeModel: string | null;
  judgePromptVersion: string | null;
  judgeConfigJson: Record<string, unknown> | null;
  status: EvalRunStatus;
  gateStatus: EvalGateStatus;
  budgetUsdCap: number;
  tokenBudget: number;
  costUsdTotal: number;
  tokenTotal: number;
  summaryMetricsJson: EvalSummaryMetrics | null;
  regressionDetected: boolean;
  cancelRequested: boolean;
  errorRedacted: string | null;
  createdByUserId: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface EvalResultRecord {
  id: string;
  tenantId: string;
  evalRunId: string;
  datasetItemId: string;
  itemIndex: number;
  outputRedactedJson: Record<string, unknown> | null;
  deterministicMetrics: EvalDeterministicMetrics;
  judgeMetrics: EvalJudgeMetrics | null;
  citedHandles: string[];
  invalidCitationHandles: string[];
  latencyMs: number | null;
  tokensUsed: number;
  costUsd: number;
  status: EvalItemStatus;
  errorRedacted: string | null;
  createdAt: string;
}

export interface EvalBaselineRecord {
  id: string;
  tenantId: string;
  datasetId: string;
  datasetSha256: string;
  targetType: EvalTargetType;
  name: string;
  versionNumber: number;
  evalRunId: string;
  isActive: boolean;
  thresholds: EvalRegressionThresholds;
  summaryMetrics: EvalSummaryMetrics;
  notes: string | null;
  approvedByUserId: string;
  approvedAt: string;
  createdAt: string;
}

export interface EvalMetricDelta {
  metric: string;
  origin: EvalMetricOrigin | 'performance';
  baselineValue: number | null;
  candidateValue: number | null;
  delta: number | null;
  direction: 'higher_is_better' | 'lower_is_better';
  warnDelta: number | null;
  failDelta: number | null;
  status: 'pass' | 'warning' | 'fail' | 'skipped';
}

export interface EvalRegressionComparison {
  baselineRunId: string;
  candidateRunId: string;
  datasetSha256: string;
  gateStatus: Exclude<EvalGateStatus, 'pending'>;
  regressionDetected: boolean;
  deltas: EvalMetricDelta[];
  regressions: EvalMetricDelta[];
  warnings: EvalMetricDelta[];
  autoActivated: false;
  comparedAt: string;
}

export interface EvalCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.1 — Visual Workflow Builder & Execution Engine
// ----------------------------------------------------------------------------

export const WORKFLOW_MAX_NODES = 40 as const;
export const WORKFLOW_MAX_EDGES = 80 as const;
export const WORKFLOW_MAX_DEPTH = 8 as const;
export const WORKFLOW_MAX_DURATION_MS = 300_000 as const;
export const WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE = 3 as const;

export const WORKFLOW_FORBIDDEN_NODE_TYPES = [
  'shell',
  'bash',
  'exec',
  'eval',
  'script',
  'code',
  'function',
  'raw_http',
  'http',
  'fetch',
  'network',
  'filesystem',
  'fs',
  'dynamic_import',
  'module_load',
  'sql_raw',
] as const;

export const WORKFLOW_STATUSES = [
  'draft',
  'validated',
  'published',
  'enabled',
  'disabled',
  'archived',
] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const WORKFLOW_VERSION_STATUSES = ['draft', 'validated', 'published', 'deprecated'] as const;
export type WorkflowVersionStatus = (typeof WORKFLOW_VERSION_STATUSES)[number];

export const WORKFLOW_TRIGGER_TYPES = ['manual', 'schedule', 'event', 'webhook'] as const;
export type WorkflowTriggerType = (typeof WORKFLOW_TRIGGER_TYPES)[number];

export const WORKFLOW_RUN_STATUSES = [
  'queued',
  'running',
  'awaiting_approval',
  'completed',
  'failed',
  'cancelled',
  'timeout',
] as const;
export type WorkflowRunStatus = (typeof WORKFLOW_RUN_STATUSES)[number];

export const WORKFLOW_NODE_RUN_STATUSES = [
  'pending',
  'running',
  'awaiting_approval',
  'completed',
  'failed',
  'skipped',
  'cancelled',
  'timeout',
] as const;
export type WorkflowNodeRunStatus = (typeof WORKFLOW_NODE_RUN_STATUSES)[number];

export const WORKFLOW_ERROR_POLICIES = ['fail', 'pause', 'continue_with_error'] as const;
export type WorkflowErrorPolicy = (typeof WORKFLOW_ERROR_POLICIES)[number];

export const WORKFLOW_CONDITION_OPERATORS = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'contains',
  'exists',
  'and',
  'or',
  'not',
] as const;
export type WorkflowConditionOperator = (typeof WORKFLOW_CONDITION_OPERATORS)[number];

export interface WorkflowConditionExpr {
  op: WorkflowConditionOperator;
  path?: string;
  value?: unknown;
  args?: WorkflowConditionExpr[];
}

export interface WorkflowTransformMapping {
  targetKey: string;
  sourcePath?: string;
  literal?: unknown;
  template?: string;
}

export interface WorkflowNodePosition {
  x: number;
  y: number;
}

export interface WorkflowNodeConfig {
  // trigger
  triggerType?: WorkflowTriggerType;
  // condition / switch
  expression?: WorkflowConditionExpr;
  switchPath?: string;
  cases?: Array<{ value: string; edgeLabel: string }>;
  defaultEdgeLabel?: string;
  // ai_prompt
  systemPrompt?: string;
  userPromptTemplate?: string;
  providerSlug?: string;
  modelId?: string;
  routingMode?: 'auto' | 'manual' | 'cost' | 'speed' | 'quality';
  estimatedCostUsd?: number;
  // rag_retrieve
  queryTemplate?: string;
  kbIds?: string[];
  topK?: number;
  ragMode?: RagMode;
  requireSemantic?: boolean;
  // agent_run
  agentDefinitionId?: string;
  goalTemplate?: string;
  agentBudgetUsdCap?: number;
  // mcp_tool
  mcpServerId?: string;
  mcpToolId?: string;
  mcpToolName?: string;
  toolClassification?: 'read' | 'write' | 'destructive';
  argsTemplate?: Record<string, unknown>;
  idempotent?: boolean;
  // human_approval
  approvalTitle?: string;
  approvalRiskLevel?: 'medium' | 'high' | 'critical';
  approvalTtlSeconds?: number;
  // transform_template
  mappings?: WorkflowTransformMapping[];
  // notify_internal
  channel?: 'audit_only' | 'in_app_admin';
  messageTemplate?: string;
  // end
  outputMappings?: WorkflowTransformMapping[];
  // metadata
  description?: string;
  [key: string]: unknown;
}

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  label: string;
  position: WorkflowNodePosition;
  config: WorkflowNodeConfig;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  onError?: WorkflowErrorPolicy;
  idempotent?: boolean;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  condition?: 'true' | 'false' | 'default' | string;
}

export interface WorkflowDefinition {
  schemaVersion: 1;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  metadata?: {
    tags?: string[];
    notes?: string;
  };
}

export interface WorkflowTriggerConfig {
  type: WorkflowTriggerType;
  cron?: string;
  eventName?: string;
  enabled?: boolean;
}

export interface WorkflowValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    maxDepth: number;
    topologicalOrder: string[];
    hasApprovalGate: boolean;
    writeMcpNodeCount: number;
  };
}

export interface WorkflowRecord {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description: string | null;
  status: WorkflowStatus;
  activeVersionId: string | null;
  latestVersionNumber: number;
  isEnabled: boolean;
  triggersEnabled: boolean;
  requiresApprovalForWrites: boolean;
  sourceTemplateVersionId: string | null;
  createdByUserId: string;
  updatedByUserId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface WorkflowVersionRecord {
  id: string;
  tenantId: string;
  workflowId: string;
  versionNumber: number;
  status: WorkflowVersionStatus;
  schemaVersion: number;
  definitionJson: WorkflowDefinition;
  inputSchemaJson: Record<string, unknown> | null;
  definitionSha256: string;
  triggerConfigJson: WorkflowTriggerConfig;
  validationJson: WorkflowValidationResult | null;
  createdByUserId: string;
  publishedByUserId: string | null;
  createdAt: string;
  publishedAt: string | null;
}

export interface WorkflowDryRunStep {
  nodeId: string;
  nodeType: WorkflowNodeType;
  label: string;
  status: 'simulated_completed' | 'simulated_skipped' | 'simulated_approval_pending' | 'simulated_error';
  simulated: true;
  branchTaken?: string | null;
  inputPreview: Record<string, unknown>;
  outputPreview: Record<string, unknown>;
  estimatedCostUsd: number;
  note: string;
}

export interface WorkflowDryRunResult {
  simulated: true;
  workflowId: string;
  workflowVersionId: string;
  definitionSha256: string;
  valid: boolean;
  trace: WorkflowDryRunStep[];
  finalOutput: Record<string, unknown>;
  estimatedCostUsd: number;
  sideEffectsExecuted: 0;
  warnings: string[];
  executedAt: string;
}

export interface WorkflowRunRecord {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersionId: string;
  workflowVersionNumber: number;
  definitionSha256: string;
  triggerType: WorkflowTriggerType;
  triggerEventId: string | null;
  idempotencyKey: string;
  status: WorkflowRunStatus;
  currentNodeId: string | null;
  initiatedByUserId: string;
  initiatedByRole: string;
  inputJson: Record<string, unknown>;
  outputJson: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  maxDurationMs: number;
  budgetUsdCap: number | null;
  costUsdTotal: number;
  pendingApprovalRequestId: string | null;
  cancelRequested: boolean;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowNodeRunRecord {
  id: string;
  tenantId: string;
  workflowRunId: string;
  nodeId: string;
  nodeType: WorkflowNodeType;
  attempt: number;
  status: WorkflowNodeRunStatus;
  inputRedactedJson: Record<string, unknown> | null;
  outputRedactedJson: Record<string, unknown> | null;
  linkedAgentRunId: string | null;
  linkedMcpExecutionId: string | null;
  linkedApprovalRequestId: string | null;
  errorCode: string | null;
  errorMessageRedacted: string | null;
  latencyMs: number | null;
  costUsd: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface WorkflowCheckpointRecord {
  id: string;
  tenantId: string;
  workflowRunId: string;
  sequenceNumber: number;
  completedNodeIds: string[];
  skippedNodeIds: string[];
  pendingNodeId: string | null;
  nodeOutputsRedactedJson: Record<string, Record<string, unknown>>;
  checkpointSha256: string;
  createdAt: string;
}

export interface WorkflowRunEventRecord {
  id: string;
  tenantId: string;
  workflowRunId: string;
  nodeRunId: string | null;
  eventType: string;
  payloadRedactedJson: Record<string, unknown>;
  actorType: 'system' | 'human' | 'workflow';
  actorId: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface WorkflowNodeCatalogEntry {
  type: WorkflowNodeType;
  category: 'trigger' | 'logic' | 'ai' | 'knowledge' | 'agent' | 'tool' | 'governance' | 'data' | 'output';
  label: string;
  description: string;
  supportsRetry: boolean;
  requiresApprovalForWrites: boolean;
  defaultTimeoutMs: number;
  maxInputs: number | 'unlimited';
  maxOutputs: number | 'unlimited';
  requiredPermission: Phase6PermissionKey | null;
}

export interface WorkflowCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.6 — Automation Marketplace (Portable Packages & Internal Catalog)
// ----------------------------------------------------------------------------

export const MARKETPLACE_PACKAGE_SCHEMA_VERSION = '1.0' as const;
export const MARKETPLACE_MAX_PACKAGE_BYTES = 524_288 as const; // 512 KB

export const MARKETPLACE_TEMPLATE_STATUSES = [
  'draft',
  'published',
  'disabled',
  'archived',
] as const;
export type MarketplaceTemplateStatus = (typeof MARKETPLACE_TEMPLATE_STATUSES)[number];

export const MARKETPLACE_SECURITY_SCAN_STATUSES = [
  'pending',
  'passed',
  'rejected',
] as const;
export type MarketplaceSecurityScanStatus = (typeof MARKETPLACE_SECURITY_SCAN_STATUSES)[number];

export const MARKETPLACE_INSTALLATION_STATUSES = [
  'draft_disabled',
  'active',
  'disabled',
  'uninstalled',
] as const;
export type MarketplaceInstallationStatus = (typeof MARKETPLACE_INSTALLATION_STATUSES)[number];

export const MARKETPLACE_CATEGORIES = [
  'operations',
  'customer_support',
  'knowledge_rag',
  'sales_crm',
  'finance',
  'governance',
  'general',
] as const;
export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export const MARKETPLACE_EVENT_TYPES = [
  'export',
  'preview',
  'validate',
  'import',
  'install',
  'publish',
  'disable',
  'archive',
] as const;
export type MarketplaceEventType = (typeof MARKETPLACE_EVENT_TYPES)[number];

export interface MarketplaceSecurityFinding {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  path?: string;
  nodeId?: string;
}

export interface MarketplacePackageParameterDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'kb_ref' | 'mcp_tool_ref' | 'vault_ref_id';
  required: boolean;
  description?: string;
}

export interface MarketplacePackageManifest {
  packageSchemaVersion: typeof MARKETPLACE_PACKAGE_SCHEMA_VERSION;
  metadata: {
    slug: string;
    name: string;
    summary: string;
    description?: string;
    category: MarketplaceCategory;
    versionSemver: string;
    authorLabel: string;
    tags: string[];
  };
  compatibility: {
    minPlatformVersion: string;
    workflowSchemaVersion: 1;
    embeddingDimensionsRequired: 1536 | null;
    requiresHumanApprovalForWrites: true;
  };
  capabilities: {
    nodeTypes: WorkflowNodeType[];
    requiredMcpTools: string[];
    requiredRoles: PlatformRole[];
    requiredPermissions: Phase6PermissionKey[];
    usesExternalNetwork: false;
    usesExecutableCode: false;
  };
  parameters: MarketplacePackageParameterDef[];
  workflowDefinition: WorkflowDefinition;
  provenance: {
    exportedAt: string;
    sourceType: 'workflow_export' | 'platform_curated' | 'internal_template';
    sourceLabel: string;
    definitionSha256: string;
  };
}

export interface MarketplacePackageEnvelope {
  manifest: MarketplacePackageManifest;
  packageSha256: string;
}

export interface MarketplaceCompatibilityReport {
  compatible: boolean;
  dagValid: boolean;
  securityStatus: MarketplaceSecurityScanStatus;
  missingMcpTools: string[];
  unavailableAgents: string[];
  unsupportedNodeTypes: string[];
  embeddingDimensionMismatch: boolean;
  requiresApprovalForWrites: boolean;
  findings: MarketplaceSecurityFinding[];
  warnings: string[];
}

export interface MarketplaceTemplateRecord {
  id: string;
  tenantId: string | null;
  slug: string;
  name: string;
  summary: string;
  description: string | null;
  category: MarketplaceCategory;
  source: MarketplaceSource;
  status: MarketplaceTemplateStatus;
  sourceVerified: boolean;
  isEnabled: boolean;
  activeVersionId: string | null;
  tags: string[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface MarketplaceTemplateVersionRecord {
  id: string;
  templateId: string;
  tenantId: string | null;
  versionSemver: string;
  manifestJson: MarketplacePackageManifest;
  requiredMcpTools: string[];
  requiredRoles: string[];
  embeddingDimensionsRequired: number | null;
  packageSha256: string;
  securityScanStatus: MarketplaceSecurityScanStatus;
  securityFindingsJson: MarketplaceSecurityFinding[];
  publishedByUserId: string | null;
  createdAt: string;
  publishedAt: string | null;
}

export interface MarketplaceInstallationRecord {
  id: string;
  tenantId: string;
  templateId: string;
  templateVersionId: string;
  installedWorkflowId: string | null;
  parameterBindingsJson: Record<string, unknown>;
  status: MarketplaceInstallationStatus;
  idempotencyKey: string | null;
  installedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplacePackageEventRecord {
  id: string;
  tenantId: string;
  eventType: MarketplaceEventType;
  templateId: string | null;
  templateVersionId: string | null;
  workflowId: string | null;
  packageSha256: string | null;
  outcome: 'allowed' | 'denied' | 'error';
  actorUserId: string;
  actorRole: string;
  requestId: string | null;
  summaryRedactedJson: Record<string, unknown>;
  createdAt: string;
}

export interface MarketplacePackagePreview {
  valid: boolean;
  digestValid: boolean;
  computedSha256: string;
  declaredSha256: string | null;
  packageSchemaVersion: string | null;
  metadata: MarketplacePackageManifest['metadata'] | null;
  capabilities: MarketplacePackageManifest['capabilities'] | null;
  compatibility: MarketplaceCompatibilityReport;
  nodeCount: number;
  edgeCount: number;
  findings: MarketplaceSecurityFinding[];
  willCreateAs: {
    status: 'draft';
    isEnabled: false;
    sourceVerified: false;
    triggersEnabled: false;
  };
}

export interface MarketplaceCursorPage<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
}

// ----------------------------------------------------------------------------
// Sub-Phase 6.7 — Enterprise Analytics (Read-Only Privacy-Preserving Engine)
// ----------------------------------------------------------------------------

export const ANALYTICS_RANGE_PRESETS = ['24h', '7d', '30d', '90d', 'custom'] as const;
export type AnalyticsRangePreset = (typeof ANALYTICS_RANGE_PRESETS)[number];

export const ANALYTICS_MAX_RANGE_DAYS = 90 as const;
export const ANALYTICS_DEFAULT_RANGE_DAYS = 7 as const;

export const ANALYTICS_DATA_AVAILABILITY = ['available', 'partial', 'unavailable'] as const;
export type AnalyticsDataAvailability = (typeof ANALYTICS_DATA_AVAILABILITY)[number];

export const ANALYTICS_COST_GROUP_BY = ['provider', 'model', 'modality'] as const;
export type AnalyticsCostGroupBy = (typeof ANALYTICS_COST_GROUP_BY)[number];

export const ANALYTICS_FAILURE_DOMAINS = [
  'all',
  'workflow',
  'agent',
  'ingestion',
  'marketplace',
  'rag',
] as const;
export type AnalyticsFailureDomain = (typeof ANALYTICS_FAILURE_DOMAINS)[number];

export interface AnalyticsTimeWindow {
  preset: AnalyticsRangePreset;
  from: string; // UTC ISO-8601
  to: string; // UTC ISO-8601
  timezone: 'UTC';
  bucketGranularity: 'hour' | 'day';
  daysSpan: number;
}

export interface AnalyticsSourceCoverage {
  source: string;
  availability: AnalyticsDataAvailability;
  recordCount: number;
  note?: string;
}

export interface AnalyticsNullableMetric<T = number> {
  value: T | null;
  availability: AnalyticsDataAvailability;
  sampleCount: number;
  reason?: string;
}

export interface AnalyticsTrendPoint {
  bucketUtc: string;
  workflowRunsTotal: number;
  workflowSucceeded: number;
  workflowFailed: number;
  workflowCancelled: number;
  workflowPending: number;
  agentRunsTotal: number;
  agentSucceeded: number;
  agentFailed: number;
  ragQueriesTotal: number;
  hitlDecisionsTotal: number;
  marketplaceEventsTotal: number;
  estimatedCostUsd?: number | null;
}

export interface AnalyticsOverviewResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  totals: {
    agentsCount: number;
    workflowsCount: number;
    workflowRunsTotal: number;
    agentRunsTotal: number;
    executionsTotal: number;
    succeededExecutions: number;
    failedExecutions: number;
    cancelledExecutions: number;
    pendingExecutions: number;
    pendingApprovals: number;
    knowledgeDocumentsTotal: number;
    marketplaceImports: number;
    marketplaceExports: number;
  };
  rates: {
    workflowSuccessRate: AnalyticsNullableMetric;
    agentSuccessRate: AnalyticsNullableMetric;
  };
  duration: {
    avgDurationMs: AnalyticsNullableMetric;
    p50DurationMs: AnalyticsNullableMetric;
    p95DurationMs: AnalyticsNullableMetric;
  };
  usage: {
    totalTokens: AnalyticsNullableMetric;
    estimatedCostUsd: AnalyticsNullableMetric;
    providerReportedCostUsd: AnalyticsNullableMetric;
    registryEstimatedCostUsd: AnalyticsNullableMetric;
    unpricedCalls: number;
    costTrustStatus: 'trusted' | 'partial' | 'unavailable';
  };
  knowledge: {
    basesCount: number;
    documentsCount: number;
    ingestionSucceeded: number;
    ingestionFailed: number;
  };
  rag: {
    queriesTotal: number;
    avgLatencyMs: AnalyticsNullableMetric;
    insufficientEvidenceRate: AnalyticsNullableMetric;
    degradedModeRate: AnalyticsNullableMetric;
  };
  evaluations: {
    runsTotal: number;
    latestRecallAtK: AnalyticsNullableMetric;
    latestMrr: AnalyticsNullableMetric;
    latestNdcgAtK: AnalyticsNullableMetric;
  };
  marketplace: {
    templatesCount: number;
    installationsCount: number;
    importsCount: number;
    exportsCount: number;
    validationFailuresCount: number;
  };
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsTrendsResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  includesCost: boolean;
  series: AnalyticsTrendPoint[];
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsWorkflowItem {
  workflowId: string;
  slug: string;
  name: string;
  versionNumber: number | null;
  runsTotal: number;
  succeeded: number;
  failed: number;
  cancelled: number;
  pending: number;
  successRate: number | null;
  avgDurationMs: number | null;
  p50DurationMs: number | null;
  p95DurationMs: number | null;
  retriesTotal: number;
}

export interface AnalyticsWorkflowNodePerf {
  nodeType: string;
  nodeId: string;
  executionsTotal: number;
  failedCount: number;
  avgLatencyMs: number | null;
  retryCount: number;
}

export interface AnalyticsWorkflowsResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  summary: {
    workflowsTotal: number;
    runsTotal: number;
    succeeded: number;
    failed: number;
    cancelled: number;
    pending: number;
    successRate: AnalyticsNullableMetric;
    avgDurationMs: AnalyticsNullableMetric;
    p50DurationMs: AnalyticsNullableMetric;
    p95DurationMs: AnalyticsNullableMetric;
    retriesTotal: number;
    cancellationsTotal: number;
  };
  byWorkflow: AnalyticsWorkflowItem[];
  nodePerformance: AnalyticsWorkflowNodePerf[];
  failureCategories: Array<{ code: string; count: number }>;
  durationDistribution: Array<{ bucketLabel: string; count: number }>;
  page: { total: number; limit: number; offset: number; hasMore: boolean };
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsAgentItem {
  agentDefinitionId: string;
  slug: string;
  name: string;
  runsTotal: number;
  succeeded: number;
  failed: number;
  cancelled: number;
  pending: number;
  successRate: number | null;
  avgDurationMs: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
}

export interface AnalyticsAgentsResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  summary: {
    agentsTotal: number;
    runsTotal: number;
    succeeded: number;
    failed: number;
    cancelled: number;
    pending: number;
    successRate: AnalyticsNullableMetric;
    avgDurationMs: AnalyticsNullableMetric;
    totalTokens: AnalyticsNullableMetric;
    estimatedCostUsd: AnalyticsNullableMetric;
  };
  byAgent: AnalyticsAgentItem[];
  activityTrend: Array<{ bucketUtc: string; runsTotal: number; succeeded: number; failed: number }>;
  page: { total: number; limit: number; offset: number; hasMore: boolean };
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsEvaluationRunSummary {
  runId: string;
  datasetId: string;
  datasetName: string;
  targetType: string;
  status: string;
  gateStatus: string;
  recallAtK: number | null;
  mrr: number | null;
  ndcgAtK: number | null;
  groundedness: number | null;
  createdAt: string;
}

export interface AnalyticsEvaluationsResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  summary: {
    datasetsTotal: number;
    runsTotal: number;
    completedRuns: number;
    failedRuns: number;
    avgRecallAtK: AnalyticsNullableMetric;
    avgMrr: AnalyticsNullableMetric;
    avgNdcgAtK: AnalyticsNullableMetric;
    avgGroundedness: AnalyticsNullableMetric;
  };
  runs: AnalyticsEvaluationRunSummary[];
  trends: Array<{
    bucketUtc: string;
    recallAtK: number | null;
    mrr: number | null;
    ndcgAtK: number | null;
    runsCount: number;
  }>;
  page: { total: number; limit: number; offset: number; hasMore: boolean };
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsRagResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  rag: {
    queriesTotal: number;
    avgLatencyMs: AnalyticsNullableMetric;
    p50LatencyMs: AnalyticsNullableMetric;
    p95LatencyMs: AnalyticsNullableMetric;
    avgTopScore: AnalyticsNullableMetric;
    insufficientEvidenceRate: AnalyticsNullableMetric;
    degradedModeRate: AnalyticsNullableMetric;
    injectionWarningsTotal: number;
    positiveFeedbackCount: number;
    negativeFeedbackCount: number;
    trends: Array<{
      bucketUtc: string;
      queriesTotal: number;
      avgLatencyMs: number | null;
      avgTopScore: number | null;
      insufficientCount: number;
    }>;
  };
  knowledge: {
    basesCount: number;
    documentsTotal: number;
    byStatus: Array<{ status: string; count: number }>;
    ingestionJobsTotal: number;
    ingestionSucceeded: number;
    ingestionFailed: number;
    ingestionPending: number;
    bySourceType: Array<{ sourceType: string; count: number }>;
    byBase: Array<{ kbId: string; name: string; documentCount: number; indexedCount: number; failedCount: number }>;
  };
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsHitlResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  summary: {
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    changesRequestedCount: number;
    expiredCount: number;
    overdueCount: number;
    avgDecisionDurationMs: AnalyticsNullableMetric;
    p50DecisionDurationMs: AnalyticsNullableMetric;
    p95DecisionDurationMs: AnalyticsNullableMetric;
  };
  trends: Array<{
    bucketUtc: string;
    approved: number;
    rejected: number;
    changesRequested: number;
    expired: number;
  }>;
  /** Only included for ADMIN/SUPER_ADMIN using privacy-preserving hashed operator identifiers. */
  operatorActivity: Array<{
    operatorHash: string;
    decisionsCount: number;
    approvedCount: number;
    rejectedCount: number;
  }> | null;
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsMarketplaceResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  summary: {
    templatesTotal: number;
    installationsTotal: number;
    importsTotal: number;
    exportsTotal: number;
    previewsTotal: number;
    validationsTotal: number;
    validationFailuresTotal: number;
  };
  topImportedTemplates: Array<{
    templateId: string;
    slug: string;
    name: string;
    importCount: number;
    installCount: number;
  }>;
  securityRejectionsByCategory: Array<{
    category: string;
    count: number;
  }>;
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsUsageCostBucket {
  key: string;
  callsCount: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  providerReportedCostUsd: number | null;
  registryEstimatedCostUsd: number | null;
  unpricedCalls: number;
}

export interface AnalyticsUsageCostResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  groupBy: AnalyticsCostGroupBy;
  deduplicationStrategy: 'separate_ledgers_no_double_counting';
  totals: {
    chatAndRagCalls: number;
    agentLedgerCalls: number;
    totalTokens: AnalyticsNullableMetric;
    providerReportedCostUsd: AnalyticsNullableMetric;
    registryEstimatedCostUsd: AnalyticsNullableMetric;
    combinedTrustedCostUsd: AnalyticsNullableMetric;
    unpricedCalls: number;
    fallbackRate: AnalyticsNullableMetric;
  };
  costSourceBreakdown: Array<{ costSource: string; calls: number; costUsd: number | null }>;
  buckets: AnalyticsUsageCostBucket[];
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsFailuresResponse {
  window: AnalyticsTimeWindow;
  backendMode: 'postgres' | 'dev_memory_simulation';
  domain: AnalyticsFailureDomain;
  totalFailures: number;
  categories: Array<{ domain: string; code: string; count: number }>;
  sourceCoverage: AnalyticsSourceCoverage[];
}

export interface AnalyticsFiltersResponse {
  agents: Array<{ id: string; slug: string; name: string }>;
  workflows: Array<{
    id: string;
    slug: string;
    name: string;
    versions: Array<{ id: string; versionNumber: number }>;
  }>;
  datasets: Array<{ id: string; name: string }>;
  knowledgeBases: Array<{ id: string; name: string }>;
  marketplaceTemplates: Array<{ id: string; slug: string; name: string }>;
  statuses: string[];
  rangePresets: readonly AnalyticsRangePreset[];
  maxRangeDays: number;
}

export interface AnalyticsMetricDefinition {
  key: string;
  domain: string;
  label: string;
  description: string;
  unit: string;
  nullableWhenMissing: true;
  formula: string;
}

export interface AnalyticsMetadataResponse {
  timezone: 'UTC';
  maxRangeDays: number;
  defaultRangeDays: number;
  readOnly: true;
  backendMode: 'postgres' | 'dev_memory_simulation';
  privacyGuarantees: string[];
  sourceCoverage: AnalyticsSourceCoverage[];
  metrics: AnalyticsMetricDefinition[];
}

