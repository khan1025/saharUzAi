import { GoogleGenAI } from '@google/genai';
import type { ModelRegistryEntry, NormalizedUsage, ProviderCapabilities } from '@sahar-ai/contracts';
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
  normalizeThrownError,
} from '../types.js';

/**
 * Google Gemini adapter powered by the modern @google/genai SDK (Interactions API).
 * Uses `store: false`, `User-Agent: aistudio-build`, and valid Gemini 4 / Helium models only.
 */
export class GeminiAdapter implements AIProviderAdapter {
  public readonly adapterType = 'gemini' as const;
  public readonly capabilities: ProviderCapabilities = {
    chat: true,
    streaming: true,
    vision: true,
    tools: true,
    structuredOutputs: true,
    reasoning: true,
    modelDiscovery: false,
    usageReporting: true,
  };

  private config!: ProviderRuntimeConfig;
  private client: GoogleGenAI | null = null;

  public init(config: ProviderRuntimeConfig): void {
    this.config = config;
    this.client = config.apiKey
      ? new GoogleGenAI({
          apiKey: config.apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        })
      : null;
  }

  public getCapabilities(): ProviderCapabilities {
    return { ...this.capabilities };
  }

  public normalizeError(err: unknown) {
    return normalizeThrownError(this.config?.slug ?? 'gemini', err);
  }

  private ensureClient(): GoogleGenAI {
    if (!this.config?.apiKey || !this.client) {
      throw new ProviderNormalizedError({
        code: 'MISSING_API_KEY',
        message: 'Gemini API key is not configured.',
        providerSlug: this.config?.slug ?? 'gemini',
        retryable: false,
      });
    }
    return this.client;
  }

  private buildInteractionPayload(req: GenerateRequest) {
    const systemMessages = req.messages.filter((m) => m.role === 'system').map((m) => m.content);
    const nonSystem = req.messages.filter((m) => m.role !== 'system');

    const hasImages = nonSystem.some((m) => Boolean(m.imageBase64));
    const input = hasImages
      ? nonSystem.flatMap((m) => {
          const blocks: Array<Record<string, unknown>> = [];
          if (m.content) {
            blocks.push({ type: 'text', text: `${m.role === 'assistant' ? 'Assistant: ' : ''}${m.content}` });
          }
          if (m.imageBase64) {
            blocks.push({
              type: 'image',
              data: m.imageBase64,
              mime_type: m.imageMimeType ?? 'image/png',
            });
          }
          return blocks;
        })
      : nonSystem
          .map((m) => (m.role === 'assistant' ? `Assistant: ${m.content}` : `User: ${m.content}`))
          .join('\n\n');

    const payload: Record<string, unknown> = {
      model: req.modelId,
      input,
      store: false,
    };

    if (systemMessages.length > 0) {
      payload.system_instruction = systemMessages.join('\n\n');
    }

    const generationConfig: Record<string, unknown> = {};
    if (typeof req.temperature === 'number') {
      generationConfig.temperature = req.temperature;
    }
    if (typeof req.maxOutputTokens === 'number') {
      generationConfig.max_output_tokens = req.maxOutputTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      payload.generation_config = generationConfig;
    }

    if (req.responseJsonSchema) {
      payload.response_format = {
        type: 'json_schema',
        json_schema: req.responseJsonSchema,
      };
    }

    if (req.tools && req.tools.length > 0) {
      payload.tools = req.tools.map((t) => ({
        type: 'function',
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      }));
    }

    return payload;
  }

  private extractUsage(raw: Record<string, unknown>): NormalizedUsage {
    const usageObj = raw.usage as Record<string, unknown> | undefined;
    if (!usageObj || typeof usageObj !== 'object') {
      return createEmptyUsage();
    }
    const inputTokens =
      typeof usageObj.total_input_tokens === 'number'
        ? usageObj.total_input_tokens
        : typeof usageObj.input_tokens === 'number'
          ? usageObj.input_tokens
          : null;
    const outputTokens =
      typeof usageObj.total_output_tokens === 'number'
        ? usageObj.total_output_tokens
        : typeof usageObj.output_tokens === 'number'
          ? usageObj.output_tokens
          : null;
    const cachedInputTokens =
      typeof usageObj.total_cached_tokens === 'number'
        ? usageObj.total_cached_tokens
        : typeof usageObj.cached_tokens === 'number'
          ? usageObj.cached_tokens
          : null;
    const totalTokens =
      inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null;

    return {
      inputTokens,
      outputTokens,
      cachedInputTokens,
      totalTokens,
      estimatedCostUsd: null,
      actualCostUsd: null,
      costSource: 'unavailable',
    };
  }

  public async validateAuth(signal?: AbortSignal): Promise<{ ok: boolean; error?: ReturnType<GeminiAdapter['normalizeError']> }> {
    const timeout = createTimeoutSignal(this.config.timeoutMs, signal);
    try {
      const ai = this.ensureClient();
      const probeModel = process.env.GEMINI_HEALTH_MODEL?.trim() || 'gemini-3.5-flash-lite';
      await (
        ai.interactions as unknown as {
          create: (p: Record<string, unknown>, opts?: { signal?: AbortSignal }) => Promise<unknown>;
        }
      ).create(
        {
          model: probeModel,
          input: 'ping',
          store: false,
          generation_config: { max_output_tokens: 4 },
        },
        { signal: timeout.signal }
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: this.normalizeError(err) };
    } finally {
      timeout.cleanup();
    }
  }

  public async discoverModels(): Promise<ModelRegistryEntry[]> {
    // Interactions API does not provide a pricing/availability discovery endpoint;
    // return an empty array so callers rely on explicitly curated or manually added entries.
    return [];
  }

  public async generate(request: GenerateRequest): Promise<GenerateResult> {
    const ai = this.ensureClient();
    const payload = this.buildInteractionPayload(request);

    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);
    try {
      const interaction = (await (
        ai.interactions as unknown as {
          create: (p: Record<string, unknown>, opts?: { signal?: AbortSignal }) => Promise<Record<string, unknown>>;
        }
      ).create(payload, { signal: timeout.signal })) as Record<string, unknown>;

      const rawText = typeof interaction.output_text === 'string' ? interaction.output_text : '';
      const { warnings, sanitizedText } = inspectUntrustedOutput(rawText);

      const toolCalls: GenerateResult['toolCalls'] = [];
      const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
      for (const item of outputs) {
        if (item && typeof item === 'object' && (item as Record<string, unknown>).type === 'function_call') {
          const fc = item as Record<string, unknown>;
          const toolName = String(fc.name ?? '');
          const def = request.tools?.find((t) => t.name === toolName);
          toolCalls.push({
            id: String(fc.id ?? `call_${toolCalls.length}`),
            name: toolName,
            arguments:
              fc.arguments && typeof fc.arguments === 'object'
                ? (fc.arguments as Record<string, unknown>)
                : {},
            idempotent: Boolean(def?.idempotent),
          });
        }
      }

      return {
        text: sanitizedText,
        providerSlug: this.config.slug,
        modelId: request.modelId,
        usage: this.extractUsage(interaction),
        toolCalls,
        warnings,
      };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async *stream(request: GenerateRequest): AsyncGenerator<StreamChunk, void, unknown> {
    const ai = this.ensureClient();
    const payload = { ...this.buildInteractionPayload(request), stream: true };

    const timeout = createTimeoutSignal(this.config.timeoutMs, request.signal);
    try {
      const responseStream = (await (
        ai.interactions as unknown as {
          create: (
            p: Record<string, unknown>,
            opts?: { signal?: AbortSignal }
          ) => Promise<AsyncIterable<Record<string, unknown>>>;
        }
      ).create(payload, { signal: timeout.signal })) as AsyncIterable<Record<string, unknown>>;

      let aggregated = '';
      let finalUsage: NormalizedUsage | null = null;

      for await (const event of responseStream) {
        if (timeout.signal.aborted) {
          throw new Error('Request aborted or timed out');
        }
        const eventType = event.event_type;
        if (eventType === 'content.delta' && event.delta && typeof event.delta === 'object') {
          const delta = event.delta as Record<string, unknown>;
          if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
            aggregated += delta.text;
            yield { type: 'text_delta', text: delta.text };
          }
        } else if (eventType === 'interaction.completed' && event.interaction && typeof event.interaction === 'object') {
          finalUsage = this.extractUsage(event.interaction as Record<string, unknown>);
        }
      }

      const { warnings } = inspectUntrustedOutput(aggregated);
      for (const w of warnings) {
        yield { type: 'warning', warning: w };
      }
      if (finalUsage) {
        yield { type: 'usage', usage: finalUsage };
      }
      yield { type: 'done' };
    } catch (err) {
      throw new ProviderNormalizedError(this.normalizeError(err));
    } finally {
      timeout.cleanup();
    }
  }

  public async healthCheck(): Promise<HealthCheckResult> {
    const started = Date.now();
    const check = await this.validateAuth();
    return {
      ok: check.ok,
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString(),
      ...(check.error ? { error: check.error } : {}),
    };
  }
}
