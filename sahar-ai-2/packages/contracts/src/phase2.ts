// ============================================================================
// SAHAR AI 2.0 — Phase 2 Contracts: Universal AI Provider Engine
// ============================================================================

import type { ProviderAdapterType } from './index.js';

export type RoutingMode =
  | 'manual'
  | 'auto'
  | 'cost'
  | 'speed'
  | 'quality'
  | 'capability'
  | 'fallback';

export type ProviderKeySource = 'vault' | 'env' | 'missing';

export type ProviderConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'error'
  | 'unconfigured'
  | 'degraded';

export type CircuitBreakerState = 'closed' | 'open' | 'half_open';

export type CostSource = 'provider_reported' | 'registry_estimate' | 'unavailable';

export type ModelAvailabilityStatus =
  | 'available'
  | 'unavailable'
  | 'unverified'
  | 'deprecated';

export type NormalizedProviderErrorCode =
  | 'INVALID_API_KEY'
  | 'MISSING_API_KEY'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'UNSUPPORTED_CAPABILITY'
  | 'MALFORMED_RESPONSE'
  | 'CONTEXT_LENGTH_EXCEEDED'
  | 'CONTENT_BLOCKED'
  | 'CIRCUIT_OPEN'
  | 'SSRF_BLOCKED'
  | 'UPSTREAM_ERROR';

export interface NormalizedProviderError {
  code: NormalizedProviderErrorCode;
  message: string;
  providerSlug: string;
  statusCode?: number;
  retryable: boolean;
  retryAfterMs?: number;
}

export interface ProviderCapabilities {
  chat: boolean;
  streaming: boolean;
  vision: boolean;
  tools: boolean;
  structuredOutputs: boolean;
  reasoning: boolean;
  modelDiscovery: boolean;
  usageReporting: boolean;
}

export interface CustomHttpMapping {
  endpointPath: string;
  method: 'POST' | 'GET';
  authHeaderName?: string;
  authScheme?: 'Bearer' | 'Raw' | 'x-api-key';
  bodyTemplate: 'openai_messages' | 'prompt_object';
  responseTextPath: string; // dot-separated path, e.g. "choices.0.message.content" or "output.text"
  usageInputPath?: string;
  usageOutputPath?: string;
  customHeaders?: Record<string, string>;
}

export interface VaultKeySummary {
  scope: 'provider';
  refKey: string;
  maskedHint: string;
  keyVersion: number;
  source: 'vault';
  storageMode: 'postgres' | 'memory_ephemeral';
  updatedAt: string;
}

export interface ModelPricingMetadata {
  inputCostPer1m: number | null;
  outputCostPer1m: number | null;
  cachedInputCostPer1m: number | null;
  currency: 'USD';
  verified: boolean;
  sourceNote?: string;
}

export interface ModelRegistryEntry {
  id: string;
  providerSlug: string;
  modelId: string;
  displayName: string;
  contextWindow: number | null;
  inputModalities: Array<'text' | 'image' | 'audio' | 'file'>;
  outputModalities: Array<'text' | 'audio' | 'json'>;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsStructuredOutputs: boolean;
  supportsVision: boolean;
  supportsReasoning: boolean;
  pricing: ModelPricingMetadata;
  availabilityStatus: ModelAvailabilityStatus;
  lastVerifiedAt: string | null;
  routingPriority: number;
  speedTier: 'fast' | 'balanced' | 'slow' | 'unknown';
  qualityTier: 'high' | 'standard' | 'economy' | 'unknown';
  isEnabled: boolean;
  isManual: boolean;
}

export interface ProviderHealthSnapshot {
  status: ProviderConnectionStatus;
  latencyMs: number | null;
  lastTestedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorCode: NormalizedProviderErrorCode | null;
  circuitState: CircuitBreakerState;
  consecutiveFailures: number;
}

export interface ProviderPublicRecord {
  id: string;
  slug: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  baseUrl: string | null;
  isEnabled: boolean;
  isCustom: boolean;
  keySource: ProviderKeySource;
  maskedKeyHint: string | null;
  vaultKeyVersion: number | null;
  selectedModelId: string | null;
  capabilities: ProviderCapabilities;
  health: ProviderHealthSnapshot;
  models: ModelRegistryEntry[];
  fallbackChain: string[];
  customHttpMapping?: CustomHttpMapping | null;
  updatedAt: string;
}

export interface RoutingCandidateScore {
  providerSlug: string;
  modelId: string;
  score: number;
  eligible: boolean;
  disqualifiedReason?: string;
  reasons: string[];
}

export interface RoutingDecision {
  id: string;
  mode: RoutingMode;
  requestedProvider: string | null;
  requestedModel: string | null;
  selectedProvider: string;
  selectedModel: string;
  switchedFromPrimary: boolean;
  switchReason: string | null;
  explanation: string;
  requiredCapabilities: string[];
  candidatesConsidered: RoutingCandidateScore[];
  timestamp: string;
}

export interface NormalizedUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  actualCostUsd: number | null;
  costSource: CostSource;
}

export interface UsageRecordDto {
  id: string;
  userId: string;
  tenantId?: string;
  sessionId: string | null;
  providerSlug: string;
  modelId: string;
  routingDecisionId: string | null;
  routingMode: RoutingMode;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  estimatedCostUsd: number | null;
  actualCostUsd: number | null;
  costSource: CostSource;
  durationMs: number;
  status: 'ok' | 'error' | 'aborted';
  errorCode: string | null;
  switchedViaFallback: boolean;
  createdAt: string;
}

export interface UsageSummaryDto {
  storageMode: 'postgres' | 'memory_ephemeral';
  totalRequests: number;
  errorRequests: number;
  abortedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCachedInputTokens: number;
  totalEstimatedCostUsd: number;
  totalActualCostUsd: number;
  unpricedRequests: number;
  byProvider: Array<{
    providerSlug: string;
    requests: number;
    errors: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    actualCostUsd: number;
    avgDurationMs: number;
  }>;
  recentEvents: UsageRecordDto[];
}

export interface Phase2ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface Phase2ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** Non-idempotent tools MUST NEVER be auto-retried on network/upstream failures. */
  idempotent?: boolean;
}

export interface Phase2StreamEvent {
  type:
    | 'routing'
    | 'text_delta'
    | 'tool_call'
    | 'warning'
    | 'usage'
    | 'done'
    | 'error';
  data: Record<string, unknown>;
}

export interface SecurityWarningFlag {
  code: 'potential_prompt_injection' | 'untrusted_output_sanitized';
  message: string;
}

export interface VaultStatusDto {
  storageMode: 'postgres' | 'memory_ephemeral';
  masterKeySource: 'env' | 'ephemeral_dev';
  activeKeyVersion: number;
  previousKeyVersionsCount: number;
  entriesCount: number;
  cloudKmsReady: boolean;
}
