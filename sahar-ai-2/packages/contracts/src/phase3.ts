// ============================================================================
// SAHAR AI 2.0 — Phase 3 Contracts: Universal Conversation & Memory Engine
// ============================================================================

export type MemoryCategory =
  | 'user_preferences'
  | 'communication_preferences'
  | 'long_term_goals'
  | 'projects'
  | 'business_context'
  | 'important_decisions'
  | 'approved_personal_context'
  | 'recurring_workflows';

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  'user_preferences',
  'communication_preferences',
  'long_term_goals',
  'projects',
  'business_context',
  'important_decisions',
  'approved_personal_context',
  'recurring_workflows',
] as const;

export type MemoryVisibility = 'private' | 'workspace_shared';

export type MemoryRetentionPolicy = 'indefinite' | 'days_30' | 'days_90' | 'days_365' | 'session_only';

export type MemorySourceType = 'user_explicit' | 'extracted_candidate' | 'imported' | 'admin_note';

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export type MessageStatus = 'complete' | 'streaming' | 'failed' | 'aborted';

export type AttachmentScanStatus = 'pending' | 'clean' | 'quarantined' | 'rejected';

export interface ConversationFolderDto {
  id: string;
  ownerId: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummaryDto {
  shortTermSummary: string | null;
  longTermSummary: string | null;
  importantDecisions: string[];
  unresolvedQuestions: string[];
  currentTaskState: string | null;
  updatedAt: string | null;
}

export interface ConversationDto {
  id: string;
  ownerId: string;
  folderId: string | null;
  title: string;
  activeProvider: string | null;
  activeModel: string | null;
  isPinned: boolean;
  isArchived: boolean;
  deletedAt: string | null;
  parentConversationId: string | null;
  branchSourceMessageId: string | null;
  branchLabel: string | null;
  summary: ConversationSummaryDto;
  messageCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  rootMessageId: string;
  parentMessageId: string | null;
  sequenceNo: number;
  version: number;
  isActiveVersion: boolean;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  errorCode: string | null;
  providerUsed: string | null;
  modelUsed: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number | null;
  editedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface MemoryDto {
  id: string;
  ownerId: string;
  content: string;
  category: MemoryCategory;
  sourceType: MemorySourceType;
  sourceConversationId: string | null;
  sourceMessageId: string | null;
  confidence: number;
  importance: number;
  visibility: MemoryVisibility;
  retentionPolicy: MemoryRetentionPolicy;
  expiresAt: string | null;
  hasEmbedding: boolean;
  lastAccessedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RetrievedMemoryResult {
  memory: MemoryDto;
  score: number;
  matchType: 'hybrid' | 'semantic' | 'lexical';
}

export interface UserMemorySettingsDto {
  ownerId: string;
  memoryEnabled: boolean;
  enabledCategories: MemoryCategory[];
  defaultRetentionPolicy: MemoryRetentionPolicy;
  updatedAt: string;
}

export interface AttachmentDto {
  id: string;
  ownerId: string;
  conversationId: string | null;
  messageId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: AttachmentScanStatus;
  scanDetail: string | null;
  /** NEVER exposes raw private storage URLs. Download requires authenticated API check. */
  downloadPath: string;
  createdAt: string;
}

export interface AssembledContextResult {
  systemInstructions: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  estimatedTokens: number;
  tokenBudget: number;
  compressed: boolean;
  droppedMessageCount: number;
  includedSummary: boolean;
  retrievedMemories: RetrievedMemoryResult[];
}
