import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { db } from '../services/database';
import type { AiEmbeddingEntry } from './saharAiTypes';

export const EMBEDDING_DIMENSIONS = 192;

const SYNONYM_BUCKETS: Array<[RegExp, string[]]> = [
  [/(tannarx|sotib\s*olish|kelish|xarid\s*narx|cost\s*price|zakup)/gi, ['cost_price', 'tannarx', 'xarid', 'purchase']],
  [/(sotuv\s*narx|sotish\s*narx|price|narxi|tsena)/gi, ['selling_price', 'narx', 'price']],
  [/(keshbek|cashback|кешбэк|sodiqlik|bonus)/gi, ['cashback', 'loyalty', 'keshbek']],
  [/(chegirma|aksiya|skidka|discount|promo)/gi, ['discount', 'promotion', 'chegirma']],
  [/(yetkazib\s*beruvchi|ta'?minotchi|postavshik|supplier|поставщик)/gi, ['supplier', 'taminotchi']],
  [/(ombor|qoldiq|zaxira|sklad|stock|inventory)/gi, ['inventory', 'stock', 'ombor']],
  [/(mijoz|klient|customer|vip)/gi, ['customer', 'mijoz']],
  [/(foyda|daromad|marja|profit|margin)/gi, ['profit', 'margin', 'foyda']],
  [/(\d+(?:[.,]\d+)?)\s*(?:litr|l\b|л\b)/gi, ['$1l', '$1litr']],
  [/(\d+(?:[.,]\d+)?)\s*(?:kilogramm|kg\b|кг\b)/gi, ['$1kg']],
  [/(\d+(?:[.,]\d+)?)\s*(?:gramm|g\b|гр\b)/gi, ['$1g']],
];

export function normalizeEmbeddingText(input: string): string {
  let clean = String(input || '')
    .toLowerCase()
    .replace(/[ʻ‘’`']/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const extraTokens: string[] = [];
  for (const [rx, tokens] of SYNONYM_BUCKETS) {
    if (rx.test(clean)) {
      rx.lastIndex = 0;
      const m = clean.match(rx);
      for (const tok of tokens) {
        if (tok.includes('$1') && m && m[0]) {
          const numMatch = m[0].match(/(\d+(?:[.,]\d+)?)/);
          if (numMatch) {
            extraTokens.push(tok.replace('$1', numMatch[1].replace(',', '.')));
          }
        } else {
          extraTokens.push(tok);
        }
      }
    }
  }

  return `${clean} ${extraTokens.join(' ')}`.trim();
}

export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 24);
}

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic multilingual local semantic vectorizer (tokens + character trigrams + domain synonyms).
 * Guarantees zero external failure and fast offline / unit-test execution.
 */
export function computeLocalEmbedding(text: string): number[] {
  const norm = normalizeEmbeddingText(text);
  const vec = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  if (!norm) return vec;

  const tokens = norm.split(/\s+/).filter((t) => t.length >= 2);
  for (const token of tokens) {
    const idx = fnv1aHash(`tok:${token}`, 0x811c9dc5) % EMBEDDING_DIMENSIONS;
    const sign = (fnv1aHash(`sgn:${token}`, 0x9e3779b1) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * (token.length >= 4 ? 2.0 : 1.3);

    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        const tri = token.slice(i, i + 3);
        const triIdx = fnv1aHash(`tri:${tri}`, 0x45d9f3b) % EMBEDDING_DIMENSIONS;
        const triSign = (fnv1aHash(`tsg:${tri}`, 0x27d4eb2f) & 1) === 0 ? 1 : -1;
        vec[triIdx] += triSign * 0.65;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    normSq += vec[i] * vec[i];
  }
  const mag = Math.sqrt(normSq);
  if (mag > 0) {
    for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
      vec[i] = Number((vec[i] / mag).toFixed(6));
    }
  }
  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom <= 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

// TTL caches for fast repeated retrieval
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const queryEmbeddingCache = new Map<string, CacheEntry<number[]>>();
const ragResponseCache = new Map<string, CacheEntry<any>>();
const CACHE_TTL_MS = 3 * 60_000;

export function getCachedRagResult<T>(key: string): T | undefined {
  const entry = ragResponseCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    ragResponseCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function setCachedRagResult<T>(key: string, value: T): void {
  ragResponseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  if (ragResponseCache.size > 300) {
    const firstKey = ragResponseCache.keys().next().value;
    if (firstKey) ragResponseCache.delete(firstKey);
  }
}

export function invalidateRagCaches(): void {
  queryEmbeddingCache.clear();
  ragResponseCache.clear();
}

export const saharAiEmbeddingService = {
  embedSync(text: string): { model: string; vector: number[]; textHash: string } {
    const norm = normalizeEmbeddingText(text);
    const key = hashText(norm);
    const cached = queryEmbeddingCache.get(key);
    if (cached && Date.now() <= cached.expiresAt) {
      return { model: 'local-multilingual-v1', vector: cached.value, textHash: key };
    }
    const vector = computeLocalEmbedding(norm);
    queryEmbeddingCache.set(key, { value: vector, expiresAt: Date.now() + CACHE_TTL_MS });
    return { model: 'local-multilingual-v1', vector, textHash: key };
  },

  upsertTargetEmbedding(targetType: 'KNOWLEDGE' | 'MEMORY', targetId: string, fullText: string): AiEmbeddingEntry {
    const { model, vector, textHash } = this.embedSync(fullText);
    const entry: AiEmbeddingEntry = {
      id: `aiemb-${targetType.toLowerCase()}-${targetId}`,
      targetType,
      targetId,
      textHash,
      model,
      dimensions: vector.length,
      vector,
      updatedAt: new Date().toISOString(),
    };
    const saved = db.upsertAiKnowledgeEmbedding(entry);

    // Optional background Gemini embedding upgrade in live server mode (skip in node:test or without API key)
    if (process.env.GEMINI_API_KEY && !process.env.NODE_TEST_CONTEXT && !process.env.SAHAR_DISABLE_ASYNC_EMBEDDINGS) {
      this.upgradeWithGeminiEmbeddingAsync(targetType, targetId, fullText, textHash).catch(() => {});
    }
    return saved;
  },

  async upgradeWithGeminiEmbeddingAsync(
    targetType: 'KNOWLEDGE' | 'MEMORY',
    targetId: string,
    fullText: string,
    textHash: string
  ): Promise<void> {
    if (!process.env.GEMINI_API_KEY) return;
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: fullText.slice(0, 2000),
      });
      const values = res?.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length > 0) {
        db.upsertAiKnowledgeEmbedding({
          id: `aiemb-${targetType.toLowerCase()}-${targetId}`,
          targetType,
          targetId,
          textHash,
          model: 'gemini-embedding-2',
          dimensions: values.length,
          vector: values,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch {
      // Fallback to local embedding silently
    }
  },

  getTargetVector(targetType: 'KNOWLEDGE' | 'MEMORY', targetId: string, fallbackText: string): number[] {
    const existing = db
      .getAiKnowledgeEmbeddings()
      .find((e) => e.targetType === targetType && e.targetId === targetId);
    if (existing && Array.isArray(existing.vector) && existing.vector.length === EMBEDDING_DIMENSIONS) {
      return existing.vector;
    }
    return this.upsertTargetEmbedding(targetType, targetId, fallbackText).vector;
  },
};
