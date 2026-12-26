import type { RedisManager } from '../../lib/redis.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import {
  AppError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9\-_:.]{1,128}$/;

interface StoredIdempotencyRecord {
  payloadSha256: string;
  statusCode: number;
  responseBody: unknown;
  expiresAtMs: number;
}

export interface IdempotencyCheckResult<T> {
  replayed: boolean;
  statusCode: number;
  body: T;
}

/**
 * Validates and enforces Idempotency-Key semantics for HITL mutations:
 * - Same key + identical canonical payload SHA-256 -> replays stored response.
 * - Same key + mismatched payload -> 409 IDEMPOTENCY_CONFLICT.
 * - Strict mode requires configured Redis (fails closed with 503).
 */
export class ApprovalIdempotencyStore {
  private readonly redisManager: RedisManager | null;
  private readonly strictMode: boolean;
  private readonly ttlSeconds: number;
  private readonly devStore = new Map<string, StoredIdempotencyRecord>();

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
      throw new ValidationError(
        'Idempotency-Key must be 1–128 chars matching [a-zA-Z0-9-_:.]'
      );
    }
    return key;
  }

  private storageKey(scope: string, key: string): string {
    return `sahar_ai2:hitl:idem:${scope}:${key}`;
  }

  public async execute<T>(input: {
    tenantId: string;
    actorUserId: string;
    operation: string;
    rawKey?: string | null;
    payload: unknown;
    successStatusCode: number;
    run: () => Promise<T>;
  }): Promise<IdempotencyCheckResult<T>> {
    const key = this.normalizeKey(input.rawKey);
    if (!key) {
      const body = await input.run();
      return { replayed: false, statusCode: input.successStatusCode, body };
    }

    const payloadSha256 = computeCanonicalSha256(input.payload ?? {});
    const scope = `${input.tenantId}:${input.actorUserId}:${input.operation}`;
    const fullKey = this.storageKey(scope, key);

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
    const record: StoredIdempotencyRecord = {
      payloadSha256,
      statusCode: input.successStatusCode,
      responseBody: body,
      expiresAtMs: Date.now() + this.ttlSeconds * 1000,
    };
    await this.writeRecord(fullKey, record);
    return { replayed: false, statusCode: input.successStatusCode, body };
  }

  private async readRecord(fullKey: string): Promise<StoredIdempotencyRecord | null> {
    if (this.redisManager?.isConfigured()) {
      try {
        const client = await this.redisManager.getClient();
        if (!client) {
          throw new Error('Redis client unavailable');
        }
        const raw = await client.get(fullKey);
        if (!raw) return null;
        return JSON.parse(raw) as StoredIdempotencyRecord;
      } catch {
        throw new ServiceUnavailableError(
          'Idempotency store unavailable; mutation halted (fail-closed)'
        );
      }
    }
    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'Redis is required for idempotent approval mutations in strict mode (fail-closed)'
      );
    }
    const found = this.devStore.get(fullKey);
    if (!found) return null;
    if (found.expiresAtMs <= Date.now()) {
      this.devStore.delete(fullKey);
      return null;
    }
    return found;
  }

  private async writeRecord(fullKey: string, record: StoredIdempotencyRecord): Promise<void> {
    if (this.redisManager?.isConfigured()) {
      try {
        const client = await this.redisManager.getClient();
        if (!client) {
          throw new Error('Redis client unavailable');
        }
        await client.set(fullKey, JSON.stringify(record), { EX: this.ttlSeconds });
        return;
      } catch {
        throw new ServiceUnavailableError(
          'Failed to persist idempotency record (fail-closed)'
        );
      }
    }
    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'Redis is required for idempotent approval mutations in strict mode (fail-closed)'
      );
    }
    this.devStore.set(fullKey, record);
  }
}
