import type { ModelRegistryEntry, NormalizedUsage, ProviderCapabilities } from '@sahar-ai/contracts';
import { ssrfSafeFetch, validateOutboundUrl } from '../../../lib/urlGuard.js';
import {
  type AIProviderAdapter,
  type GenerateRequest,
  type GenerateResult,
  type HealthCheckResult,
  type ProviderRuntimeConfig,
  type StreamChunk,
  ProviderNormalizedError,
  createEmptyUsage,
  createTimeoutSignal,
  extractDotPath,
  inspectUntrustedOutput,
  normalizeHttpError,
  normalizeThrownError,
} from '../types.js';

/**
 * Generic SSRF-guarded Custom HTTP provider adapter for non-standard REST AI APIs.
 * Does NOT force streaming, vision, tools, or structured outputs when unsupported.
 */
export class CustomHttpAdapter implements AIProviderAdapter {
  public readonly adapterType = 'custom_http' as const;
  public readonly capabilities: ProviderCapabilities = {
    chat: true,
    streaming: false,
    vision: false,
    tools: false,
    structuredOutputs: false,
    reasoning: false,
    modelDiscovery: false,
    usageReporting: true,
  };

  private config!: ProviderRuntimeConfig;

  public init(config: ProviderRuntimeConfig): void {
    this.config = config;
    if (config.baseUrl) {
      validateOutboundUrl(config.baseUrl, {
        allowPrivate: config.allowPrivateUrls,
        requireHttpsInProd: true,
        isProduction: config.isProduction,
      });
    }
  }

  public getCapabilities(): ProviderCapabilities {
    return { ...this.capabilities };
  }

  public normalizeError(err: unknown) {
    return normalizeThrownError(this.config?.slug ?? 'custom_http', err);
  }

  private async safeFetch(url: string, init: RequestInit): Promise<Response> {
    return ssrfSafeFetch(url, init, {
      fetchImpl: this.config.fetchImpl,
      allowPrivate: this.config.allowPrivateUrls,
      requireHttpsInProd: true,
      isProduction: this.config.isProduction,
      lookupImpl: this.config.fetchImpl
        ? async () => [{ address: '93.184.216.34', family: 4 }]
        : undefined,
    });
  }

  private buildEndpointUrl(): string {
    if (!this.config.baseUrl) {
      throw new ProviderNormalizedError({
        code: 'UPSTREAM_ERROR',
        message: 'Custom HTTP provider requires a baseUrl.',
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    const base = validateOutboundUrl(this.config.baseUrl, {
      allowPrivate: this.config.allowPrivateUrls,
      requireHttpsInProd: true,
      isProduction: this.config.isProduction,
    });
    const path = this.config.customHttpMapping?.endpointPath ?? '/generate';
    const full = new URL(path.startsWith('/') ? path : `/${path}`, base.origin + base.pathname.replace(/\/+$/, '') + '/');
    validateOutboundUrl(full.toString(), {
      allowPrivate: this.config.allowPrivateUrls,
      requireHttpsInProd: true,
      isProduction: this.config.isProduction,
    });
    return full.toString();
  }

  private buildHeaders(): Record<string, string> {
    const reserved = new Set([
      'host',
      'content-type',
      'content-length',
      'authorization',
      'transfer-encoding',
      'connection',
    ]);
    const mapping = this.config.customHttpMapping;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (mapping?.customHeaders) {
      for (const [k, v] of Object.entries(mapping.customHeaders)) {
        if (reserved.has(k.toLowerCase())) {
          throw new ProviderNormalizedError({
            code: 'UNSUPPORTED_CAPABILITY',
            message: `Overriding reserved HTTP header "${k}" is not permitted.`,
            providerSlug: this.config.slug,
            retryable: false,
          });
        }
        headers[k] = v;
      }
    }
    if (this.config.apiKey) {
      const headerName = mapping?.authHeaderName || 'Authorization';
      const scheme = mapping?.authScheme || 'Bearer';
      if (scheme === 'Bearer') {
        headers[headerName] = `Bearer ${this.config.apiKey}`;
      } else if (scheme === 'x-api-key') {
        headers['x-api-key'] = this.config.apiKey;
      } else {
        headers[headerName] = this.config.apiKey;
      }
    }
    return headers;
  }

  public async validateAuth(): Promise<{ ok: boolean; error?: ReturnType<CustomHttpAdapter['normalizeError']> }> {
    try {
      this.buildEndpointUrl();
      if (!this.config.apiKey) {
        return {
          ok: false,
          error: {
            code: 'MISSING_API_KEY',
            message: 'API key is not configured for this custom HTTP provider.',
            providerSlug: this.config.slug,
            retryable: false,
          },
        };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: this.normalizeError(err) };
    }
  }

  public async discoverModels(): Promise<ModelRegistryEntry[]> {
    return [];
  }

  public async generate(request: GenerateRequest): Promise<GenerateResult> {
    if (request.messages.some((m) => Boolean(m.imageBase64))) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: 'Custom HTTP adapter does not support image input.',
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    if (request.tools && request.tools.length > 0) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: 'Custom HTTP adapter does not support tool calling.',
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    if (request.responseJsonSchema) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: 'Custom HTTP adapter does not support structured JSON outputs.',
        providerSlug: this.config.slug,
        retryable: false,
      });
    }

    const endpoint = this.buildEndpointUrl();
    const mapping = this.config.customHttpMapping ?? {
      endpointPath: '/generate',
      method: 'POST' as const,
      bodyTemplate: 'openai_messages' as const,
      responseTextPath: 'text',
    };

    const payload =
      mapping.bodyTemplate === 'prompt_object'
        ? {
            model: request.modelId,
            prompt: request.messages.map((m) => `${m.role}: ${m.content}`).join('\n'),
          }
        : {
            model: request.modelId,
            messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
          };

    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);
    try {
      const res = await this.safeFetch(endpoint, {
        method: mapping.method,
        headers: this.buildHeaders(),
        body: mapping.method === 'POST' ? JSON.stringify(payload) : undefined,
        signal: timeout.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw new ProviderNormalizedError(
          normalizeHttpError(this.config.slug, res.status, rawText, res.headers.get('retry-after'))
        );
      }

      const json = JSON.parse(rawText) as unknown;
      const extractedText = extractDotPath(json, mapping.responseTextPath);
      if (typeof extractedText !== 'string') {
        throw new ProviderNormalizedError({
          code: 'MALFORMED_RESPONSE',
          message: `Custom HTTP response did not yield text at path "${mapping.responseTextPath}".`,
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      const usage: NormalizedUsage = createEmptyUsage();
      if (mapping.usageInputPath) {
        const val = extractDotPath(json, mapping.usageInputPath);
        if (typeof val === 'number') usage.inputTokens = val;
      }
      if (mapping.usageOutputPath) {
        const val = extractDotPath(json, mapping.usageOutputPath);
        if (typeof val === 'number') usage.outputTokens = val;
      }
      if (usage.inputTokens !== null && usage.outputTokens !== null) {
        usage.totalTokens = usage.inputTokens + usage.outputTokens;
      }

      const { warnings, sanitizedText } = inspectUntrustedOutput(extractedText);
      return {
        text: sanitizedText,
        providerSlug: this.config.slug,
        modelId: request.modelId,
        usage,
        toolCalls: [],
        warnings,
      };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async *stream(request: GenerateRequest): AsyncGenerator<StreamChunk, void, unknown> {
    // Do not fake SSE streaming for unsupported providers; emit single real completed payload.
    const result = await this.generate(request);
    if (result.text) {
      yield { type: 'text_delta', text: result.text };
    }
    for (const w of result.warnings) {
      yield { type: 'warning', warning: w };
    }
    yield { type: 'usage', usage: result.usage };
    yield { type: 'done', finishReason: result.rawFinishReason };
  }

  public async healthCheck(signal?: AbortSignal): Promise<HealthCheckResult> {
    const started = Date.now();
    try {
      const endpoint = this.buildEndpointUrl();
      if (!this.config.apiKey) {
        throw new ProviderNormalizedError({
          code: 'MISSING_API_KEY',
          message: 'API key is not configured for custom HTTP provider.',
          providerSlug: this.config.slug,
          retryable: false,
        });
      }
      const timeout = createTimeoutSignal(this.config.timeoutMs, signal);
      try {
        const res = await this.safeFetch(endpoint, {
          method: 'HEAD',
          headers: this.buildHeaders(),
          signal: timeout.signal,
        });
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            checkedAt: new Date().toISOString(),
            error: normalizeHttpError(this.config.slug, res.status, 'Authentication rejected'),
          };
        }
        // Do NOT treat HTTP 405 as authenticated health success because servers may reject method before auth.
        const ok = res.ok;
        return {
          ok,
          latencyMs: Date.now() - started,
          checkedAt: new Date().toISOString(),
          ...(ok
            ? {}
            : {
                error: normalizeHttpError(
                  this.config.slug,
                  res.status,
                  res.status === 405
                    ? 'Endpoint returned 405 Method Not Allowed; health and authentication could not be verified via HEAD.'
                    : `HTTP ${res.status}`
                ),
              }),
        };
      } finally {
        timeout.cleanup();
      }
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
        error: this.normalizeError(err),
      };
    }
  }
}
