import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import { AppError, ServiceUnavailableError, ValidationError } from '../../lib/errors.js';
import type { RedisManager } from '../../lib/redis.js';

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9\-_:.]{1,128}$/;

interface StoredRecord {
  payloadSha256: string;
  statusCode: number;
  responseBody: unknown;
  expiresAtMs: number;
}

export interface KnowledgeIdempotencyResult<T> {
  replayed: boolean;
  statusCode: number;
  body: T;
}

/**
 * Layer L2 Idempotency-Key store for Knowledge Base Engine mutations.
 * Uses node-redis v5 `{ EX: ttl }` options syntax in strict mode (fail-closed 503)
 * and a bounded in-memory map in non-strict local dev/test mode.
 */
export class KnowledgeIdempotencyStore {
  private readonly redisManager: RedisManager | null;
  private readonly strictMode: boolean;
  private readonly ttlSeconds: number;
  private readonly devStore = new Map<string, StoredRecord>();

  constructor(deps: {
    redisManager: RedisManager | null;
    strictMode: boolean;
    ttlSeconds?: number;
  }) {
    this.redisManager = deps.redisManager;
    this.strictMode = deps.strictMode;
    this.ttlSeconds = Math.max(60, deps.ttlSeconds ?? 24 * 60 * 60);
  }

  public normalizeKey(rawKey?: string | null): string | null {
    if (rawKey === undefined || rawKey === null || rawKey.trim() === '') {
      return null;
    }
    const key = rawKey.trim();
    if (!IDEMPOTENCY_KEY_RE.test(key)) {
      throw new ValidationError('Idempotency-Key must be 1–128 chars matching [a-zA-Z0-9-_:.]');
    }
    return key;
  }

  private buildRedisKey(scope: string, key: string): string {
    return `sahar_ai2:kb:idem:${scope}:${key}`;
  }

  public async execute<T>(input: {
    tenantId: string;
    actorUserId: string;
    operation: string;
    rawKey?: string | null;
    payload: unknown;
    successStatusCode: number;
    run: () => Promise<T>;
  }): Promise<KnowledgeIdempotencyResult<T>> {
    const key = this.normalizeKey(input.rawKey);
    if (!key) {
      const body = await input.run();
      return { replayed: false, statusCode: input.successStatusCode, body };
    }

    const payloadSha256 = computeCanonicalSha256(input.payload ?? {});
    const scope = `${input.tenantId}:${input.actorUserId}:${input.operation}`;
    const fullKey = this.buildRedisKey(scope, key);

    const existing = await this.readRecord(fullKey);
    if (existing) {
      if (existing.payloadSha256 !== payloadSha256) {
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key was already used with a different request payload'
        );
      }
      return {
        replayed: true,
        statusCode: existing.statusCode,
        body: existing.responseBody as T,
      };
    }

    const body = await input.run();
    const record: StoredRecord = {
      payloadSha256,
      statusCode: input.successStatusCode,
      responseBody: body,
      expiresAtMs: Date.now() + this.ttlSeconds * 1000,
    };
    await this.writeRecord(fullKey, record);
    return { replayed: false, statusCode: input.successStatusCode, body };
  }

  private async readRecord(fullKey: string): Promise<StoredRecord | null> {
    if (this.redisManager?.isConfigured()) {
      try {
        const client = await this.redisManager.getClient();
        const raw = await client.get(fullKey);
        if (!raw) return null;
        return JSON.parse(raw) as StoredRecord;
      } catch (err) {
        if (this.strictMode) {
          throw new ServiceUnavailableError(
            'Redis idempotency store is unavailable. Mutation blocked.'
          );
        }
        void err;
      }
    } else if (this.strictMode) {
      throw new ServiceUnavailableError(
        'Redis idempotency store is required in staging/production.'
      );
    }

    const mem = this.devStore.get(fullKey);
    if (!mem) return null;
    if (mem.expiresAtMs <= Date.now()) {
      this.devStore.delete(fullKey);
      return null;
    }
    return mem;
  }

  private async writeRecord(fullKey: string, record: StoredRecord): Promise<void> {
    if (this.redisManager?.isConfigured()) {
      try {
        const client = await this.redisManager.getClient();
        await client.set(fullKey, JSON.stringify(record), { EX: this.ttlSeconds });
        return;
      } catch (err) {
        if (this.strictMode) {
          throw new ServiceUnavailableError(
            'Redis idempotency store write failed. Mutation blocked.'
          );
        }
        void err;
      }
    } else if (this.strictMode) {
      throw new ServiceUnavailableError(
        'Redis idempotency store is required in staging/production.'
      );
    }

    this.devStore.set(fullKey, record);
    if (this.devStore.size > 5000) {
      const now = Date.now();
      for (const [k, v] of this.devStore.entries()) {
        if (v.expiresAtMs <= now) this.devStore.delete(k);
      }
    }
  }
}
