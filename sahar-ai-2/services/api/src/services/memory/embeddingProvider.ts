import { GoogleGenAI } from '@google/genai';
import { logger } from '../../lib/logger.js';

export const REQUIRED_EMBEDDING_DIMENSIONS = 1536;

export interface EmbeddingHealthResult {
  ok: boolean;
  configured: boolean;
  provider: string;
  model: string | null;
  dimensions: number;
  message: string;
}

/**
 * Clean embedding provider abstraction for pgvector semantic memory retrieval.
 * Never fabricates fake random embeddings — returns null when unavailable or mismatched.
 */
export interface EmbeddingProvider {
  readonly isConfigured: boolean;
  readonly providerName: string;
  readonly modelName: string | null;
  readonly dimensions: number;
  embedText(text: string): Promise<number[] | null>;
  getHealth(): EmbeddingHealthResult;
}

export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i]!;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return vec;
  return vec.map((v) => v / norm);
}

export function validateEmbeddingVector(values: unknown, expectedDims = REQUIRED_EMBEDDING_DIMENSIONS): number[] | null {
  if (!Array.isArray(values) || values.length !== expectedDims) {
    return null;
  }
  for (let i = 0; i < values.length; i++) {
    if (typeof values[i] !== 'number' || !Number.isFinite(values[i])) {
      return null;
    }
  }
  return l2Normalize(values as number[]);
}

export class NullEmbeddingProvider implements EmbeddingProvider {
  public readonly isConfigured = false;
  public readonly providerName = 'none';
  public readonly modelName = null;
  public readonly dimensions = REQUIRED_EMBEDDING_DIMENSIONS;

  public async embedText(_text: string): Promise<number[] | null> {
    return null;
  }

  public getHealth(): EmbeddingHealthResult {
    return {
      ok: false,
      configured: false,
      provider: this.providerName,
      model: this.modelName,
      dimensions: this.dimensions,
      message: 'No embedding provider configured (lexical fallback active)',
    };
  }
}

export interface GeminiEmbedContentClient {
  embedContent(params: {
    model: string;
    contents: string;
    config: { outputDimensionality: number };
  }): Promise<{ embeddings?: Array<{ values?: number[] }>; embedding?: { values?: number[] } }>;
}

/**
 * Production Gemini embedding provider using @google/genai (gemini-embedding-001, 1536 dims).
 * Strictly enforces exact 1536 output dimensions + L2 normalization.
 * Returns null (never fabricated vectors) on API errors, timeouts, or dimension mismatch.
 */
export class GeminiEmbeddingProvider implements EmbeddingProvider {
  public readonly isConfigured: boolean;
  public readonly providerName = 'gemini';
  public readonly modelName: string;
  public readonly dimensions: number;
  private readonly timeoutMs: number;
  private readonly client: GeminiEmbedContentClient;

  constructor(options: {
    apiKey: string;
    model?: string;
    dimensions?: number;
    timeoutMs?: number;
    embedClient?: GeminiEmbedContentClient;
  }) {
    const dims = options.dimensions ?? REQUIRED_EMBEDDING_DIMENSIONS;
    if (dims !== REQUIRED_EMBEDDING_DIMENSIONS) {
      throw new Error(
        `GeminiEmbeddingProvider dimensions must equal ${REQUIRED_EMBEDDING_DIMENSIONS} to match pgvector schema (received ${dims}).`
      );
    }

    this.dimensions = dims;
    this.modelName = options.model?.trim() || 'gemini-embedding-001';
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.isConfigured = Boolean(options.embedClient || options.apiKey.trim().length > 0);

    if (options.embedClient) {
      this.client = options.embedClient;
    } else {
      const sdk = new GoogleGenAI({ apiKey: options.apiKey.trim() });
      this.client = sdk.models as unknown as GeminiEmbedContentClient;
    }
  }

  public async embedText(text: string): Promise<number[] | null> {
    if (!this.isConfigured) return null;
    const cleaned = text.trim();
    if (!cleaned) return null;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const callPromise = this.client.embedContent({
        model: this.modelName,
        contents: cleaned.slice(0, 8000),
        config: { outputDimensionality: this.dimensions },
      });

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Embedding request timed out')), this.timeoutMs);
      });

      const response = await Promise.race([callPromise, timeoutPromise]);
      const rawValues = response.embeddings?.[0]?.values ?? response.embedding?.values;
      const normalized = validateEmbeddingVector(rawValues, this.dimensions);

      if (!normalized) {
        logger.warn('embedding_dimension_or_value_mismatch', {
          provider: this.providerName,
          model: this.modelName,
          expectedDimensions: this.dimensions,
          actualDimensions: Array.isArray(rawValues) ? rawValues.length : null,
        });
        return null;
      }

      return normalized;
    } catch (err) {
      logger.warn('embedding_generation_failed', {
        provider: this.providerName,
        model: this.modelName,
        error: err instanceof Error ? err.message : 'Unknown embedding error',
      });
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** Zero-cost readiness check (never invokes paid embedding API on /readyz scrape). */
  public getHealth(): EmbeddingHealthResult {
    return {
      ok: this.isConfigured,
      configured: this.isConfigured,
      provider: this.providerName,
      model: this.modelName,
      dimensions: this.dimensions,
      message: this.isConfigured
        ? `Configured (${this.modelName}, ${this.dimensions}d)`
        : 'EMBEDDING_API_KEY not configured',
    };
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
