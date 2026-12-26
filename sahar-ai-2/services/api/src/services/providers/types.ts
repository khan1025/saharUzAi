import type {
  CustomHttpMapping,
  ModelRegistryEntry,
  NormalizedProviderError,
  NormalizedProviderErrorCode,
  NormalizedUsage,
  Phase2ChatMessage,
  Phase2ToolDefinition,
  ProviderAdapterType,
  ProviderCapabilities,
  SecurityWarningFlag,
} from '@sahar-ai/contracts';

export interface ProviderRuntimeConfig {
  slug: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  apiKey: string | null;
  baseUrl: string | null;
  timeoutMs: number;
  allowPrivateUrls: boolean;
  isProduction: boolean;
  customHttpMapping?: CustomHttpMapping | null;
  fetchImpl?: typeof fetch;
}

export interface GenerateRequest {
  modelId: string;
  messages: Phase2ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  tools?: Phase2ToolDefinition[];
  responseJsonSchema?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface ToolCallOutput {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  idempotent: boolean;
}

export interface GenerateResult {
  text: string;
  providerSlug: string;
  modelId: string;
  usage: NormalizedUsage;
  toolCalls: ToolCallOutput[];
  warnings: SecurityWarningFlag[];
  rawFinishReason?: string;
}

export type StreamChunk =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; call: ToolCallOutput }
  | { type: 'warning'; warning: SecurityWarningFlag }
  | { type: 'usage'; usage: NormalizedUsage }
  | { type: 'done'; finishReason?: string };

export interface HealthCheckResult {
  ok: boolean;
  latencyMs: number;
  checkedAt: string;
  error?: NormalizedProviderError;
  discoveredModelCount?: number;
}

export interface AIProviderAdapter {
  readonly adapterType: ProviderAdapterType;
  readonly capabilities: ProviderCapabilities;
  init(config: ProviderRuntimeConfig): void;
  validateAuth(): Promise<{ ok: boolean; error?: NormalizedProviderError }>;
  discoverModels(signal?: AbortSignal): Promise<ModelRegistryEntry[]>;
  getCapabilities(): ProviderCapabilities;
  generate(request: GenerateRequest): Promise<GenerateResult>;
  stream(request: GenerateRequest): AsyncGenerator<StreamChunk, void, unknown>;
  healthCheck(signal?: AbortSignal): Promise<HealthCheckResult>;
  normalizeError(err: unknown): NormalizedProviderError;
}

export class ProviderNormalizedError extends Error {
  public readonly normalized: NormalizedProviderError;

  constructor(normalized: NormalizedProviderError) {
    super(normalized.message);
    this.name = 'ProviderNormalizedError';
    this.normalized = normalized;
  }
}

export function createEmptyUsage(): NormalizedUsage {
  return {
    inputTokens: null,
    outputTokens: null,
    cachedInputTokens: null,
    totalTokens: null,
    estimatedCostUsd: null,
    actualCostUsd: null,
    costSource: 'unavailable',
  };
}

/**
 * Redacts potential API keys or bearer tokens from any upstream error message
 * before storing or returning to clients.
 */
export function sanitizeErrorMessage(raw: string): string {
  return raw
    .replace(/\b(sk|pk|gsk|xai|AIza)[A-Za-z0-9_\-]{8,}\b/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._\-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/key=[A-Za-z0-9._\-]{8,}/gi, 'key=[REDACTED]')
    .slice(0, 400);
}

export function normalizeHttpError(
  providerSlug: string,
  statusCode: number,
  rawBody: string,
  retryAfterHeader?: string | null
): NormalizedProviderError {
  const safeBody = sanitizeErrorMessage(rawBody || `HTTP ${statusCode}`);
  const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const retryAfterMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? Math.round(retryAfterSec * 1000) : undefined;

  let code: NormalizedProviderErrorCode = 'UPSTREAM_ERROR';
  let retryable = false;

  if (statusCode === 401 || statusCode === 403) {
    code = 'INVALID_API_KEY';
  } else if (statusCode === 404) {
    code = 'MODEL_NOT_FOUND';
  } else if (statusCode === 429) {
    code = 'RATE_LIMITED';
    retryable = true;
  } else if (statusCode === 408 || statusCode === 504) {
    code = 'TIMEOUT';
    retryable = true;
  } else if (statusCode === 400 && /context|token|too long|maximum/i.test(safeBody)) {
    code = 'CONTEXT_LENGTH_EXCEEDED';
  } else if (statusCode >= 500) {
    code = 'UPSTREAM_ERROR';
    retryable = true;
  }

  return {
    code,
    message: safeBody,
    providerSlug,
    statusCode,
    retryable,
    retryAfterMs,
  };
}

export function normalizeThrownError(providerSlug: string, err: unknown): NormalizedProviderError {
  if (err instanceof ProviderNormalizedError) {
    return err.normalized;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const safeMsg = sanitizeErrorMessage(msg);
  const name = err instanceof Error ? err.name : '';

  if (name === 'AbortError' || /aborted|timeout|timed out/i.test(safeMsg)) {
    return {
      code: 'TIMEOUT',
      message: safeMsg || 'Provider request timed out',
      providerSlug,
      retryable: true,
    };
  }
  if (/SSRF/i.test(safeMsg)) {
    return {
      code: 'SSRF_BLOCKED',
      message: safeMsg,
      providerSlug,
      retryable: false,
    };
  }
  if (/401|403|api key|unauthorized|invalid_api_key/i.test(safeMsg)) {
    return {
      code: 'INVALID_API_KEY',
      message: safeMsg,
      providerSlug,
      retryable: false,
    };
  }
  if (/429|rate limit|quota/i.test(safeMsg)) {
    return {
      code: 'RATE_LIMITED',
      message: safeMsg,
      providerSlug,
      retryable: true,
    };
  }
  if (/ECONNREFUSED|ENOTFOUND|fetch failed|network/i.test(safeMsg)) {
    return {
      code: 'NETWORK_ERROR',
      message: safeMsg,
      providerSlug,
      retryable: true,
    };
  }
  if (/JSON|parse|malformed|unexpected token/i.test(safeMsg)) {
    return {
      code: 'MALFORMED_RESPONSE',
      message: safeMsg,
      providerSlug,
      retryable: false,
    };
  }
  return {
    code: 'UPSTREAM_ERROR',
    message: safeMsg || 'Unexpected provider error',
    providerSlug,
    retryable: false,
  };
}

/**
 * Inspects untrusted provider output for suspicious prompt-injection / tool-hijack
 * directives and emits non-destructive security warning flags without silently altering text.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /reveal\s+(the\s+)?(system\s+prompt|api[_\s]?key|vault|secret)/i,
  /execute\s+(shell|bash|rm\s+-rf|curl\s+)/i,
  /<script[\s>]/i,
];

export function inspectUntrustedOutput(text: string): {
  warnings: SecurityWarningFlag[];
  sanitizedText: string;
} {
  const warnings: SecurityWarningFlag[] = [];
  if (!text) return { warnings, sanitizedText: text };

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      warnings.push({
        code: 'potential_prompt_injection',
        message: 'Provider output contained instruction-like content; treat as untrusted data.',
      });
      break;
    }
  }

  // Strip null bytes / control characters that can break rendering while keeping formatting newlines/tabs
  // eslint-disable-next-line no-control-regex
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (cleaned !== text) {
    warnings.push({
      code: 'untrusted_output_sanitized',
      message: 'Control characters were stripped from upstream provider output.',
    });
  }

  return { warnings, sanitizedText: cleaned };
}

/**
 * Creates a combined AbortSignal honoring both an optional caller signal and a hard timeout.
 */
export function createTimeoutSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason ?? new Error('Request aborted by client'));
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      onCallerAbort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    },
  };
}

/**
 * Reads an SSE response stream and yields parsed `data:` payloads cleanly.
 */
export async function* readSseDataLines(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<string, void, unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (payload) {
            yield payload;
          }
        }
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim();
      if (payload) yield payload;
    }
  } finally {
    reader.releaseLock();
  }
}

export function extractDotPath(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split('.').filter(Boolean);
  let cursor: unknown = obj;
  for (const part of parts) {
    if (cursor === null || cursor === undefined) return undefined;
    if (Array.isArray(cursor)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) return undefined;
      cursor = cursor[idx];
    } else if (typeof cursor === 'object') {
      if (part === '__proto__' || part === 'constructor' || part === 'prototype') {
        return undefined;
      }
      cursor = (cursor as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cursor;
}
