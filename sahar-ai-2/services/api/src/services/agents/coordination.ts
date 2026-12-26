import crypto from 'node:crypto';
import type { AgentCoordinationMode } from '@sahar-ai/contracts';
import type { RedisManager } from '../../lib/redis.js';
import { ServiceUnavailableError } from '../../lib/errors.js';

export interface DistributedLease {
  key: string;
  token: string;
  expiresAtMs: number;
  mode: AgentCoordinationMode;
}

export interface AgentCoordinator {
  readonly mode: AgentCoordinationMode;
  readonly productionReady: boolean;
  acquireLease(resourceKey: string, ttlMs: number): Promise<DistributedLease | null>;
  renewLease(lease: DistributedLease, ttlMs: number): Promise<boolean>;
  releaseLease(lease: DistributedLease): Promise<boolean>;
  /** Returns true if key was newly claimed (first execution), false if already executed/in-flight. */
  claimIdempotencyKey(key: string, ttlMs: number, value?: string): Promise<boolean>;
  markIdempotencyCompleted(key: string, resultDigest: string, ttlMs: number): Promise<void>;
  /** Atomically transitions an owned in-flight idempotency key to completed:<digest>. */
  markIdempotencyCompletedIfOwned(
    key: string,
    expectedOwnerValue: string,
    resultDigest: string,
    ttlMs: number
  ): Promise<boolean>;
  getIdempotencyEntry(key: string): Promise<string | null>;
  releaseIdempotencyKey(key: string): Promise<void>;
  /** Atomically releases an idempotency key ONLY if currently held by expectedOwnerValue. */
  releaseIdempotencyKeyIfOwned(key: string, expectedOwnerValue: string): Promise<boolean>;
  /** Atomic distributed concurrency slot counter. Returns true if acquired. */
  acquireConcurrencySlot(bucket: string, maxConcurrent: number, ttlMs: number): Promise<boolean>;
  releaseConcurrencySlot(bucket: string): Promise<void>;
  /** Cooperative cross-instance cancellation flag. */
  requestCancel(runId: string, ttlMs?: number): Promise<void>;
  isCancelRequested(runId: string): Promise<boolean>;
  clearCancel(runId: string): Promise<void>;
  /** Sliding-window/fixed-window distributed budget reservation check. */
  checkRateLimit(key: string, maxRequests: number, windowMs: number): Promise<boolean>;
}

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const RENEW_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`;

const COMPLETE_IDEM_IF_OWNED_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
  return 1
end
return 0
`;

const ACQUIRE_SLOT_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local maxAllowed = tonumber(ARGV[1])
if current >= maxAllowed then
  return 0
end
local nextVal = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 1
`;

const RELEASE_SLOT_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current <= 1 then
  redis.call('DEL', KEYS[1])
  return 0
end
return redis.call('DECR', KEYS[1])
`;

const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return current
`;

const KEY_PREFIX = 'sahar_ai2:agent';

/**
 * Production-grade Redis-backed distributed coordinator.
 * Uses atomic SET NX PX and Lua compare-and-swap scripts so multiple API/worker
 * instances never double-execute non-idempotent steps, double-trigger schedules,
 * or bypass concurrency limits.
 */
export class RedisAgentCoordinator implements AgentCoordinator {
  public readonly mode: AgentCoordinationMode = 'redis_distributed';
  public readonly productionReady = true;
  private readonly redisManager: RedisManager;

  constructor(redisManager: RedisManager) {
    this.redisManager = redisManager;
  }

  private async client() {
    if (!this.redisManager.isConfigured()) {
      throw new ServiceUnavailableError(
        'Redis distributed coordinator is required in staging/production but Redis is not configured'
      );
    }
    try {
      return await this.redisManager.getClient();
    } catch {
      throw new ServiceUnavailableError('Redis distributed coordination service is unreachable');
    }
  }

  public async acquireLease(resourceKey: string, ttlMs: number): Promise<DistributedLease | null> {
    const c = await this.client();
    const key = `${KEY_PREFIX}:lease:${resourceKey}`;
    const token = crypto.randomUUID();
    const result = await c.set(key, token, { NX: true, PX: ttlMs });
    if (result !== 'OK') return null;
    return { key, token, expiresAtMs: Date.now() + ttlMs, mode: this.mode };
  }

  public async renewLease(lease: DistributedLease, ttlMs: number): Promise<boolean> {
    if (!lease?.key || !lease?.token || !Number.isFinite(ttlMs) || ttlMs <= 0) {
      return false;
    }
    const c = await this.client();
    const res = await c.eval(RENEW_LOCK_LUA, {
      keys: [lease.key],
      arguments: [lease.token, String(Math.floor(ttlMs))],
    });
    const ok = Number(res) === 1;
    if (ok) lease.expiresAtMs = Date.now() + Math.floor(ttlMs);
    return ok;
  }

  public async releaseLease(lease: DistributedLease): Promise<boolean> {
    if (!lease?.key || !lease?.token) return false;
    const c = await this.client();
    const res = await c.eval(RELEASE_LOCK_LUA, {
      keys: [lease.key],
      arguments: [lease.token],
    });
    return Number(res) === 1;
  }

  public async claimIdempotencyKey(
    key: string,
    ttlMs: number,
    value = 'in_flight'
  ): Promise<boolean> {
    const c = await this.client();
    const res = await c.set(`${KEY_PREFIX}:idem:${key}`, value, { NX: true, PX: ttlMs });
    return res === 'OK';
  }

  public async markIdempotencyCompleted(
    key: string,
    resultDigest: string,
    ttlMs: number
  ): Promise<void> {
    const c = await this.client();
    await c.set(`${KEY_PREFIX}:idem:${key}`, `completed:${resultDigest}`, { PX: ttlMs });
  }

  public async markIdempotencyCompletedIfOwned(
    key: string,
    expectedOwnerValue: string,
    resultDigest: string,
    ttlMs: number
  ): Promise<boolean> {
    const c = await this.client();
    const res = await c.eval(COMPLETE_IDEM_IF_OWNED_LUA, {
      keys: [`${KEY_PREFIX}:idem:${key}`],
      arguments: [expectedOwnerValue, `completed:${resultDigest}`, String(Math.floor(ttlMs))],
    });
    return Number(res) === 1;
  }

  public async getIdempotencyEntry(key: string): Promise<string | null> {
    const c = await this.client();
    return c.get(`${KEY_PREFIX}:idem:${key}`);
  }

  public async releaseIdempotencyKey(key: string): Promise<void> {
    const c = await this.client();
    await c.del(`${KEY_PREFIX}:idem:${key}`);
  }

  public async releaseIdempotencyKeyIfOwned(
    key: string,
    expectedOwnerValue: string
  ): Promise<boolean> {
    const c = await this.client();
    const res = await c.eval(RELEASE_LOCK_LUA, {
      keys: [`${KEY_PREFIX}:idem:${key}`],
      arguments: [expectedOwnerValue],
    });
    return Number(res) === 1;
  }

  public async acquireConcurrencySlot(
    bucket: string,
    maxConcurrent: number,
    ttlMs: number
  ): Promise<boolean> {
    const c = await this.client();
    const res = await c.eval(ACQUIRE_SLOT_LUA, {
      keys: [`${KEY_PREFIX}:conc:${bucket}`],
      arguments: [String(maxConcurrent), String(ttlMs)],
    });
    return Number(res) === 1;
  }

  public async releaseConcurrencySlot(bucket: string): Promise<void> {
    const c = await this.client();
    await c.eval(RELEASE_SLOT_LUA, {
      keys: [`${KEY_PREFIX}:conc:${bucket}`],
      arguments: [],
    });
  }

  public async requestCancel(runId: string, ttlMs = 3_600_000): Promise<void> {
    const c = await this.client();
    await c.set(`${KEY_PREFIX}:cancel:${runId}`, '1', { PX: ttlMs });
  }

  public async isCancelRequested(runId: string): Promise<boolean> {
    const c = await this.client();
    const val = await c.get(`${KEY_PREFIX}:cancel:${runId}`);
    return val === '1';
  }

  public async clearCancel(runId: string): Promise<void> {
    const c = await this.client();
    await c.del(`${KEY_PREFIX}:cancel:${runId}`);
  }

  public async checkRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<boolean> {
    const c = await this.client();
    const count = Number(
      await c.eval(RATE_LIMIT_LUA, {
        keys: [`${KEY_PREFIX}:rl:${key}`],
        arguments: [String(windowMs)],
      })
    );
    return count <= maxRequests;
  }
}

/**
 * Single-process coordinator strictly for local development and mocked unit tests.
 * NEVER selected in staging/production; explicitly flagged `productionReady: false`.
 */
export class InMemoryDevAgentCoordinator implements AgentCoordinator {
  public readonly mode: AgentCoordinationMode = 'memory_dev_only';
  public readonly productionReady = false;

  private readonly leases = new Map<string, { token: string; expiresAtMs: number }>();
  private readonly idempotency = new Map<string, { value: string; expiresAtMs: number }>();
  private readonly slots = new Map<string, { count: number; expiresAtMs: number }>();
  private readonly cancellations = new Map<string, number>();
  private readonly rateLimits = new Map<string, { count: number; expiresAtMs: number }>();

  public async acquireLease(resourceKey: string, ttlMs: number): Promise<DistributedLease | null> {
    const now = Date.now();
    const key = `${KEY_PREFIX}:lease:${resourceKey}`;
    const existing = this.leases.get(key);
    if (existing && existing.expiresAtMs > now) return null;
    const token = crypto.randomUUID();
    const expiresAtMs = now + ttlMs;
    this.leases.set(key, { token, expiresAtMs });
    return { key, token, expiresAtMs, mode: this.mode };
  }

  public async renewLease(lease: DistributedLease, ttlMs: number): Promise<boolean> {
    if (!lease?.key || !lease?.token || !Number.isFinite(ttlMs) || ttlMs <= 0) {
      return false;
    }
    const existing = this.leases.get(lease.key);
    if (!existing || existing.token !== lease.token || existing.expiresAtMs <= Date.now()) {
      return false;
    }
    const expiresAtMs = Date.now() + Math.floor(ttlMs);
    existing.expiresAtMs = expiresAtMs;
    lease.expiresAtMs = expiresAtMs;
    return true;
  }

  public async releaseLease(lease: DistributedLease): Promise<boolean> {
    if (!lease?.key || !lease?.token) return false;
    const existing = this.leases.get(lease.key);
    if (!existing || existing.token !== lease.token) return false;
    this.leases.delete(lease.key);
    return true;
  }

  public async claimIdempotencyKey(
    key: string,
    ttlMs: number,
    value = 'in_flight'
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.idempotency.get(key);
    if (existing && existing.expiresAtMs > now) return false;
    this.idempotency.set(key, { value, expiresAtMs: now + ttlMs });
    return true;
  }

  public async markIdempotencyCompleted(
    key: string,
    resultDigest: string,
    ttlMs: number
  ): Promise<void> {
    this.idempotency.set(key, {
      value: `completed:${resultDigest}`,
      expiresAtMs: Date.now() + ttlMs,
    });
  }

  public async markIdempotencyCompletedIfOwned(
    key: string,
    expectedOwnerValue: string,
    resultDigest: string,
    ttlMs: number
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.idempotency.get(key);
    if (!existing || existing.expiresAtMs <= now || existing.value !== expectedOwnerValue) {
      return false;
    }
    this.idempotency.set(key, {
      value: `completed:${resultDigest}`,
      expiresAtMs: now + Math.floor(ttlMs),
    });
    return true;
  }

  public async getIdempotencyEntry(key: string): Promise<string | null> {
    const existing = this.idempotency.get(key);
    if (!existing || existing.expiresAtMs <= Date.now()) {
      this.idempotency.delete(key);
      return null;
    }
    return existing.value;
  }

  public async releaseIdempotencyKey(key: string): Promise<void> {
    this.idempotency.delete(key);
  }

  public async releaseIdempotencyKeyIfOwned(
    key: string,
    expectedOwnerValue: string
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.idempotency.get(key);
    if (!existing || existing.expiresAtMs <= now) {
      this.idempotency.delete(key);
      return false;
    }
    if (existing.value !== expectedOwnerValue) {
      return false;
    }
    this.idempotency.delete(key);
    return true;
  }

  public async acquireConcurrencySlot(
    bucket: string,
    maxConcurrent: number,
    ttlMs: number
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.slots.get(bucket);
    const active = existing && existing.expiresAtMs > now ? existing.count : 0;
    if (active >= maxConcurrent) return false;
    this.slots.set(bucket, { count: active + 1, expiresAtMs: now + ttlMs });
    return true;
  }

  public async releaseConcurrencySlot(bucket: string): Promise<void> {
    const existing = this.slots.get(bucket);
    if (!existing) return;
    if (existing.count <= 1) this.slots.delete(bucket);
    else existing.count -= 1;
  }

  public async requestCancel(runId: string, ttlMs = 3_600_000): Promise<void> {
    this.cancellations.set(runId, Date.now() + ttlMs);
  }

  public async isCancelRequested(runId: string): Promise<boolean> {
    const exp = this.cancellations.get(runId);
    if (!exp || exp <= Date.now()) {
      this.cancellations.delete(runId);
      return false;
    }
    return true;
  }

  public async clearCancel(runId: string): Promise<void> {
    this.cancellations.delete(runId);
  }

  public async checkRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.rateLimits.get(key);
    if (!existing || existing.expiresAtMs <= now) {
      this.rateLimits.set(key, { count: 1, expiresAtMs: now + windowMs });
      return 1 <= maxRequests;
    }
    existing.count += 1;
    return existing.count <= maxRequests;
  }
}

/**
 * Selects Redis-backed coordination whenever configured and ALWAYS fails closed
 * in staging/production when Redis is absent.
 */
export function createAgentCoordinator(deps: {
  redisManager: RedisManager | null;
  strictMode: boolean;
  customCoordinator?: AgentCoordinator;
}): AgentCoordinator {
  if (deps.customCoordinator) {
    if (deps.strictMode && !deps.customCoordinator.productionReady) {
      throw new ServiceUnavailableError(
        'Non-distributed agent coordinator is forbidden in staging/production'
      );
    }
    return deps.customCoordinator;
  }
  if (deps.redisManager?.isConfigured()) {
    return new RedisAgentCoordinator(deps.redisManager);
  }
  if (deps.strictMode) {
    throw new ServiceUnavailableError(
      'Redis-backed distributed coordination is required in staging/production'
    );
  }
  return new InMemoryDevAgentCoordinator();
}
