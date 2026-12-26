import type {
  ModelRegistryEntry,
  NormalizedUsage,
  ProviderAdapterType,
  ProviderCapabilities,
} from '@sahar-ai/contracts';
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
  inspectUntrustedOutput,
  normalizeHttpError,
  normalizeThrownError,
  readSseDataLines,
} from '../types.js';

export interface OpenAiCompatibleOptions {
  adapterType: ProviderAdapterType;
  defaultBaseUrl: string;
  capabilities: ProviderCapabilities;
  requireBaseUrlValidation?: boolean;
  extraHeaders?: (config: ProviderRuntimeConfig) => Record<string, string>;
  supportsStreamIncludeUsage?: boolean;
  extractProviderCostUsd?: (payload: Record<string, unknown>) => number | null;
}

/**
 * Shared engine powering independent OpenAI-compatible provider adapters
 * (OpenAI, DeepSeek, Groq, OpenRouter, Custom OpenAI-compatible).
 */
export class OpenAiCompatibleBaseAdapter implements AIProviderAdapter {
  public readonly adapterType: ProviderAdapterType;
  public readonly capabilities: ProviderCapabilities;
  private readonly options: OpenAiCompatibleOptions;
  protected config!: ProviderRuntimeConfig;

  constructor(options: OpenAiCompatibleOptions) {
    this.options = options;
    this.adapterType = options.adapterType;
    this.capabilities = options.capabilities;
  }

  public init(config: ProviderRuntimeConfig): void {
    this.config = config;
    if (this.options.requireBaseUrlValidation && config.baseUrl) {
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
    return normalizeThrownError(this.config?.slug ?? this.adapterType, err);
  }

  protected async safeFetch(url: string, init: RequestInit): Promise<Response> {
    return ssrfSafeFetch(url, init, {
      fetchImpl: this.config.fetchImpl,
      allowPrivate: this.config.allowPrivateUrls,
      requireHttpsInProd: Boolean(this.options.requireBaseUrlValidation || this.config.baseUrl),
      isProduction: this.config.isProduction,
      // Only skip live DNS resolution when a caller explicitly injects a mock fetchImpl in tests
      lookupImpl: this.config.fetchImpl
        ? async () => [{ address: '93.184.216.34', family: 4 }]
        : undefined,
    });
  }

  protected resolveBaseUrl(): string {
    const raw = (this.config.baseUrl || this.options.defaultBaseUrl || '').trim();
    if (!raw) {
      throw new ProviderNormalizedError({
        code: 'UPSTREAM_ERROR',
        message: `Base URL is required for provider "${this.config.slug}".`,
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    if (this.options.requireBaseUrlValidation) {
      validateOutboundUrl(raw, {
        allowPrivate: this.config.allowPrivateUrls,
        requireHttpsInProd: true,
        isProduction: this.config.isProduction,
      });
    }
    return raw.replace(/\/+$/, '');
  }

  protected ensureKey(): string {
    if (!this.config?.apiKey) {
      throw new ProviderNormalizedError({
        code: 'MISSING_API_KEY',
        message: `API key is not configured for provider "${this.config?.slug ?? this.adapterType}".`,
        providerSlug: this.config?.slug ?? this.adapterType,
        retryable: false,
      });
    }
    return this.config.apiKey;
  }

  protected buildHeaders(apiKey: string): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...(this.options.extraHeaders ? this.options.extraHeaders(this.config) : {}),
    };
  }

  protected buildBody(req: GenerateRequest, stream: boolean): Record<string, unknown> {
    if (req.messages.some((m) => Boolean(m.imageBase64)) && !this.capabilities.vision) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: `Provider "${this.config.slug}" does not support image input.`,
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    if (req.tools?.length && !this.capabilities.tools) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: `Provider "${this.config.slug}" does not support tool calling.`,
        providerSlug: this.config.slug,
        retryable: false,
      });
    }
    if (req.responseJsonSchema && !this.capabilities.structuredOutputs) {
      throw new ProviderNormalizedError({
        code: 'UNSUPPORTED_CAPABILITY',
        message: `Provider "${this.config.slug}" does not support structured JSON outputs.`,
        providerSlug: this.config.slug,
        retryable: false,
      });
    }

    const messages = req.messages.map((m) => {
      if (m.imageBase64) {
        return {
          role: m.role,
          content: [
            { type: 'text', text: m.content },
            {
              type: 'image_url',
              image_url: { url: `data:${m.imageMimeType ?? 'image/png'};base64,${m.imageBase64}` },
            },
          ],
        };
      }
      return { role: m.role, content: m.content };
    });

    const body: Record<string, unknown> = {
      model: req.modelId,
      messages,
      stream,
    };

    if (stream && this.options.supportsStreamIncludeUsage) {
      body.stream_options = { include_usage: true };
    }
    if (typeof req.temperature === 'number') body.temperature = req.temperature;
    if (typeof req.maxOutputTokens === 'number') body.max_tokens = req.maxOutputTokens;
    if (req.tools && req.tools.length > 0) {
      body.tools = req.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }
    if (req.responseJsonSchema) {
      body.response_format = {
        type: 'json_schema',
        json_schema: { name: 'structured_output', schema: req.responseJsonSchema },
      };
    }

    return body;
  }

  protected parseUsage(payload: Record<string, unknown>): NormalizedUsage {
    const u = payload.usage as Record<string, unknown> | undefined;
    if (!u || typeof u !== 'object') {
      return createEmptyUsage();
    }
    const inputTokens = typeof u.prompt_tokens === 'number' ? u.prompt_tokens : null;
    const outputTokens = typeof u.completion_tokens === 'number' ? u.completion_tokens : null;
    const totalTokens =
      typeof u.total_tokens === 'number'
        ? u.total_tokens
        : inputTokens !== null && outputTokens !== null
          ? inputTokens + outputTokens
          : null;
    const promptDetails = u.prompt_tokens_details as Record<string, unknown> | undefined;
    const cachedInputTokens =
      promptDetails && typeof promptDetails.cached_tokens === 'number'
        ? promptDetails.cached_tokens
        : null;

    const actualCostUsd = this.options.extractProviderCostUsd
      ? this.options.extractProviderCostUsd(payload)
      : null;

    return {
      inputTokens,
      outputTokens,
      cachedInputTokens,
      totalTokens,
      estimatedCostUsd: null,
      actualCostUsd,
      costSource: actualCostUsd !== null ? 'provider_reported' : 'unavailable',
    };
  }

  public async validateAuth(): Promise<{ ok: boolean; error?: ReturnType<OpenAiCompatibleBaseAdapter['normalizeError']> }> {
    try {
      await this.discoverModels();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: this.normalizeError(err) };
    }
  }

  public async discoverModels(signal?: AbortSignal): Promise<ModelRegistryEntry[]> {
    const apiKey = this.ensureKey();
    const baseUrl = this.resolveBaseUrl();
    const timeout = createTimeoutSignal(this.config.timeoutMs, signal);

    try {
      const res = await this.safeFetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: this.buildHeaders(apiKey),
        signal: timeout.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw new ProviderNormalizedError(
          normalizeHttpError(this.config.slug, res.status, rawText, res.headers.get('retry-after'))
        );
      }

      const json = JSON.parse(rawText) as { data?: Array<Record<string, unknown>> };
      if (!Array.isArray(json.data)) {
        throw new ProviderNormalizedError({
          code: 'MALFORMED_RESPONSE',
          message: `Provider "${this.config.slug}" /models response missing data array.`,
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      const now = new Date().toISOString();
      return json.data
        .filter((m) => typeof m.id === 'string' && m.id.length > 0)
        .map((m) => {
          const contextLength =
            typeof m.context_length === 'number'
              ? m.context_length
              : typeof m.context_window === 'number'
                ? m.context_window
                : null;
          const pricingObj = m.pricing as Record<string, unknown> | undefined;
          const promptPerToken = pricingObj ? Number(pricingObj.prompt) : NaN;
          const completionPerToken = pricingObj ? Number(pricingObj.completion) : NaN;
          const hasPricing =
            Number.isFinite(promptPerToken) &&
            Number.isFinite(completionPerToken) &&
            promptPerToken >= 0 &&
            completionPerToken >= 0;

          return {
            id: `${this.config.slug}:${m.id}`,
            providerSlug: this.config.slug,
            modelId: String(m.id),
            displayName: typeof m.name === 'string' ? m.name : String(m.id),
            contextWindow: contextLength,
            inputModalities: this.capabilities.vision ? ['text', 'image'] : ['text'],
            outputModalities: ['text'],
            supportsStreaming: this.capabilities.streaming,
            supportsTools: this.capabilities.tools,
            supportsStructuredOutputs: this.capabilities.structuredOutputs,
            supportsVision: this.capabilities.vision,
            supportsReasoning: this.capabilities.reasoning,
            pricing: {
              inputCostPer1m: hasPricing ? Number((promptPerToken * 1_000_000).toFixed(6)) : null,
              outputCostPer1m: hasPricing ? Number((completionPerToken * 1_000_000).toFixed(6)) : null,
              cachedInputCostPer1m: null,
              currency: 'USD',
              verified: hasPricing,
              ...(hasPricing ? { sourceNote: 'Reported by provider /models endpoint' } : {}),
            },
            availabilityStatus: 'available',
            lastVerifiedAt: now,
            routingPriority: 100,
            speedTier: this.adapterType === 'groq' ? 'fast' : 'unknown',
            qualityTier: 'unknown',
            isEnabled: true,
            isManual: false,
          };
        });
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async generate(request: GenerateRequest): Promise<GenerateResult> {
    const apiKey = this.ensureKey();
    const baseUrl = this.resolveBaseUrl();
    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);

    try {
      const res = await this.safeFetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(apiKey),
        body: JSON.stringify(this.buildBody(request, false)),
        signal: timeout.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw new ProviderNormalizedError(
          normalizeHttpError(this.config.slug, res.status, rawText, res.headers.get('retry-after'))
        );
      }

      const json = JSON.parse(rawText) as Record<string, unknown>;
      const choices = json.choices;
      if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== 'object') {
        throw new ProviderNormalizedError({
          code: 'MALFORMED_RESPONSE',
          message: `Provider "${this.config.slug}" returned malformed chat completion payload.`,
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      const firstChoice = choices[0] as Record<string, unknown>;
      const message = (firstChoice.message ?? {}) as Record<string, unknown>;
      const content = typeof message.content === 'string' ? message.content : '';
      const { warnings, sanitizedText } = inspectUntrustedOutput(content);

      const toolCalls: GenerateResult['toolCalls'] = [];
      if (Array.isArray(message.tool_calls)) {
        for (const tc of message.tool_calls) {
          if (!tc || typeof tc !== 'object') continue;
          const tcObj = tc as Record<string, unknown>;
          const fn = (tcObj.function ?? {}) as Record<string, unknown>;
          const name = typeof fn.name === 'string' ? fn.name : '';
          let args: Record<string, unknown> = {};
          if (typeof fn.arguments === 'string') {
            try {
              const parsed = JSON.parse(fn.arguments);
              if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
            } catch {
              args = {};
            }
          }
          const def = request.tools?.find((t) => t.name === name);
          toolCalls.push({
            id: String(tcObj.id ?? `call_${toolCalls.length}`),
            name,
            arguments: args,
            idempotent: Boolean(def?.idempotent),
          });
        }
      }

      return {
        text: sanitizedText,
        providerSlug: this.config.slug,
        modelId: request.modelId,
        usage: this.parseUsage(json),
        toolCalls,
        warnings,
        rawFinishReason:
          typeof firstChoice.finish_reason === 'string' ? firstChoice.finish_reason : undefined,
      };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async *stream(request: GenerateRequest): AsyncGenerator<StreamChunk, void, unknown> {
    const apiKey = this.ensureKey();
    const baseUrl = this.resolveBaseUrl();
    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);

    try {
      const res = await this.safeFetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(apiKey),
        body: JSON.stringify(this.buildBody(request, true)),
        signal: timeout.signal,
      });

      if (!res.ok) {
        const rawText = await res.text();
        throw new ProviderNormalizedError(
          normalizeHttpError(this.config.slug, res.status, rawText, res.headers.get('retry-after'))
        );
      }

      if (!res.body) {
        throw new ProviderNormalizedError({
          code: 'MALFORMED_RESPONSE',
          message: `Provider "${this.config.slug}" stream returned empty body.`,
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      let aggregated = '';
      let lastUsage: NormalizedUsage | null = null;

      for await (const line of readSseDataLines(res.body)) {
        if (line === '[DONE]') break;
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
        const first = choices[0] as Record<string, unknown> | undefined;
        const delta = first?.delta as Record<string, unknown> | undefined;
        if (delta && typeof delta.content === 'string' && delta.content.length > 0) {
          aggregated += delta.content;
          yield { type: 'text_delta', text: delta.content };
        }
        if (parsed.usage && typeof parsed.usage === 'object') {
          lastUsage = this.parseUsage(parsed);
        }
      }

      const { warnings } = inspectUntrustedOutput(aggregated);
      for (const w of warnings) yield { type: 'warning', warning: w };
      if (lastUsage) yield { type: 'usage', usage: lastUsage };
      yield { type: 'done' };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async healthCheck(signal?: AbortSignal): Promise<HealthCheckResult> {
    const started = Date.now();
    try {
      const models = await this.discoverModels(signal);
      return {
        ok: true,
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
        discoveredModelCount: models.length,
      };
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
