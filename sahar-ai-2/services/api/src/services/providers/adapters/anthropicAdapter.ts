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
  inspectUntrustedOutput,
  normalizeHttpError,
  normalizeThrownError,
  readSseDataLines,
} from '../types.js';

const ANTHROPIC_DEFAULT_BASE_URL = 'https://api.anthropic.com';
const ANTHROPIC_VERSION = '2023-06-01';

/**
 * Anthropic Claude Messages API adapter (/v1/messages).
 * Supports multi-turn, streaming SSE, vision images, tools, and cached token reporting.
 */
export class AnthropicAdapter implements AIProviderAdapter {
  public readonly adapterType = 'anthropic' as const;
  public readonly capabilities: ProviderCapabilities = {
    chat: true,
    streaming: true,
    vision: true,
    tools: true,
    structuredOutputs: false,
    reasoning: true,
    modelDiscovery: true,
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
    return normalizeThrownError(this.config?.slug ?? 'anthropic', err);
  }

  private async safeFetch(url: string, init: RequestInit): Promise<Response> {
    return ssrfSafeFetch(url, init, {
      fetchImpl: this.config.fetchImpl,
      allowPrivate: this.config.allowPrivateUrls,
      requireHttpsInProd: true,
      isProduction: this.config.isProduction,
      // Only skip live DNS resolution when a caller explicitly injects a mock fetchImpl in tests
      lookupImpl: this.config.fetchImpl
        ? async () => [{ address: '93.184.216.34', family: 4 }]
        : undefined,
    });
  }

  private get baseUrl(): string {
    const raw = (this.config.baseUrl || ANTHROPIC_DEFAULT_BASE_URL).trim();
    if (this.config.baseUrl) {
      validateOutboundUrl(raw, {
        allowPrivate: this.config.allowPrivateUrls,
        requireHttpsInProd: true,
        isProduction: this.config.isProduction,
      });
    }
    return raw.replace(/\/+$/, '');
  }

  private ensureKey(): string {
    if (!this.config?.apiKey) {
      throw new ProviderNormalizedError({
        code: 'MISSING_API_KEY',
        message: 'Anthropic API key is not configured.',
        providerSlug: this.config?.slug ?? 'anthropic',
        retryable: false,
      });
    }
    return this.config.apiKey;
  }

  private buildBody(req: GenerateRequest, stream: boolean): Record<string, unknown> {
    const systemPrompt = req.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const messages = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.imageBase64) {
          return {
            role: m.role,
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: m.imageMimeType ?? 'image/png',
                  data: m.imageBase64,
                },
              },
              { type: 'text', text: m.content },
            ],
          };
        }
        return { role: m.role, content: m.content };
      });

    const body: Record<string, unknown> = {
      model: req.modelId,
      max_tokens: req.maxOutputTokens ?? 1024,
      messages,
      stream,
    };

    if (systemPrompt) body.system = systemPrompt;
    if (typeof req.temperature === 'number') body.temperature = req.temperature;
    if (req.tools && req.tools.length > 0) {
      body.tools = req.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));
    }

    return body;
  }

  private parseUsage(raw: unknown): NormalizedUsage {
    if (!raw || typeof raw !== 'object') return createEmptyUsage();
    const u = raw as Record<string, unknown>;
    const inputTokens = typeof u.input_tokens === 'number' ? u.input_tokens : null;
    const outputTokens = typeof u.output_tokens === 'number' ? u.output_tokens : null;
    const cachedInputTokens =
      typeof u.cache_read_input_tokens === 'number' ? u.cache_read_input_tokens : null;
    return {
      inputTokens,
      outputTokens,
      cachedInputTokens,
      totalTokens:
        inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null,
      estimatedCostUsd: null,
      actualCostUsd: null,
      costSource: 'unavailable',
    };
  }

  public async validateAuth(): Promise<{ ok: boolean; error?: ReturnType<AnthropicAdapter['normalizeError']> }> {
    try {
      const models = await this.discoverModels();
      return { ok: models.length >= 0 };
    } catch (err) {
      return { ok: false, error: this.normalizeError(err) };
    }
  }

  public async discoverModels(signal?: AbortSignal): Promise<ModelRegistryEntry[]> {
    const apiKey = this.ensureKey();
    const timeout = createTimeoutSignal(this.config.timeoutMs, signal);
    try {
      const res = await this.safeFetch(`${this.baseUrl}/v1/models`, {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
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
          message: 'Anthropic models endpoint returned unexpected JSON shape.',
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      const now = new Date().toISOString();
      return json.data
        .filter((m) => typeof m.id === 'string')
        .map((m) => ({
          id: `${this.config.slug}:${m.id}`,
          providerSlug: this.config.slug,
          modelId: String(m.id),
          displayName: typeof m.display_name === 'string' ? m.display_name : String(m.id),
          contextWindow: null,
          inputModalities: ['text', 'image'],
          outputModalities: ['text'],
          supportsStreaming: true,
          supportsTools: true,
          supportsStructuredOutputs: false,
          supportsVision: true,
          supportsReasoning: true,
          pricing: {
            inputCostPer1m: null,
            outputCostPer1m: null,
            cachedInputCostPer1m: null,
            currency: 'USD',
            verified: false,
          },
          availabilityStatus: 'available',
          lastVerifiedAt: now,
          routingPriority: 100,
          speedTier: 'unknown',
          qualityTier: 'unknown',
          isEnabled: true,
          isManual: false,
        }));
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async generate(request: GenerateRequest): Promise<GenerateResult> {
    const apiKey = this.ensureKey();
    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);
    try {
      const res = await this.safeFetch(`${this.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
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
      if (!Array.isArray(json.content)) {
        throw new ProviderNormalizedError({
          code: 'MALFORMED_RESPONSE',
          message: 'Anthropic response missing content array.',
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      const textParts: string[] = [];
      const toolCalls: GenerateResult['toolCalls'] = [];

      for (const block of json.content) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'text' && typeof b.text === 'string') {
          textParts.push(b.text);
        } else if (b.type === 'tool_use' && typeof b.name === 'string') {
          const def = request.tools?.find((t) => t.name === b.name);
          toolCalls.push({
            id: String(b.id ?? `tool_${toolCalls.length}`),
            name: b.name,
            arguments: b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {},
            idempotent: Boolean(def?.idempotent),
          });
        }
      }

      const { warnings, sanitizedText } = inspectUntrustedOutput(textParts.join(''));
      return {
        text: sanitizedText,
        providerSlug: this.config.slug,
        modelId: request.modelId,
        usage: this.parseUsage(json.usage),
        toolCalls,
        warnings,
        rawFinishReason: typeof json.stop_reason === 'string' ? json.stop_reason : undefined,
      };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async *stream(request: GenerateRequest): AsyncGenerator<StreamChunk, void, unknown> {
    const apiKey = this.ensureKey();
    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);
    try {
      const res = await this.safeFetch(`${this.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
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
          message: 'Anthropic stream returned an empty body.',
          providerSlug: this.config.slug,
          retryable: false,
        });
      }

      let aggregated = '';
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      let cachedInputTokens: number | null = null;

      for await (const line of readSseDataLines(res.body)) {
        if (line === '[DONE]') break;
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const type = parsed.type;
        if (type === 'message_start' && parsed.message && typeof parsed.message === 'object') {
          const msg = parsed.message as Record<string, unknown>;
          const u = msg.usage as Record<string, unknown> | undefined;
          if (u && typeof u.input_tokens === 'number') inputTokens = u.input_tokens;
          if (u && typeof u.cache_read_input_tokens === 'number') {
            cachedInputTokens = u.cache_read_input_tokens;
          }
        } else if (type === 'content_block_delta' && parsed.delta && typeof parsed.delta === 'object') {
          const d = parsed.delta as Record<string, unknown>;
          if (d.type === 'text_delta' && typeof d.text === 'string') {
            aggregated += d.text;
            yield { type: 'text_delta', text: d.text };
          }
        } else if (type === 'message_delta' && parsed.usage && typeof parsed.usage === 'object') {
          const u = parsed.usage as Record<string, unknown>;
          if (typeof u.output_tokens === 'number') outputTokens = u.output_tokens;
        }
      }

      const { warnings } = inspectUntrustedOutput(aggregated);
      for (const w of warnings) yield { type: 'warning', warning: w };

      if (inputTokens !== null || outputTokens !== null) {
        yield {
          type: 'usage',
          usage: {
            inputTokens,
            outputTokens,
            cachedInputTokens,
            totalTokens:
              inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null,
            estimatedCostUsd: null,
            actualCostUsd: null,
            costSource: 'unavailable',
          },
        };
      }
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
