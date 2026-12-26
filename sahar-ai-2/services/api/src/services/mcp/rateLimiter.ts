import crypto from 'node:crypto';
import type { RedisManager } from '../../lib/redis.js';
import { ServiceUnavailableError } from '../../lib/errors.js';

export type McpRateLimiterMode = 'redis_distributed' | 'memory_dev_only';

export interface McpRateLimitScope {
  scope: 'tenant' | 'user' | 'server' | 'tool';
  key: string;
  maxPerMinute: number;
  windowMs?: number;
}

export interface McpRateLimitDecision {
  allowed: boolean;
  blockedScope: McpRateLimitScope['scope'] | null;
  retryAfterMs: number;
  mode: McpRateLimiterMode;
  scopes: Array<{
    scope: McpRateLimitScope['scope'];
    allowed: boolean;
    current: number;
    limit: number;
    retryAfterMs: number;
  }>;
}

export interface McpRateLimiter {
  readonly mode: McpRateLimiterMode;
  readonly productionReady: boolean;
  checkAndConsume(scopes: readonly McpRateLimitScope[]): Promise<McpRateLimitDecision>;
}

const KEY_PREFIX = 'sahar_ai2:mcp:rl';
const DEFAULT_WINDOW_MS = 60_000;

/**
 * Atomic Redis Lua sliding-window rate limiter using sorted sets.
 * Checks all expired entries before counting, adds a unique timestamped member
 * only when under the limit, and sets TTL so keys self-expire safely.
 */
const SLIDING_WINDOW_CHECK_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now - window
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryAfter = 1000
  if #oldest >= 2 then
    retryAfter = math.max(1, math.floor(tonumber(oldest[2]) + window - now))
  end
  return {0, count, retryAfter}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window + 1000)
return {1, count + 1, 0}
`;

/**
 * Atomic Redis Lua multi-scope sliding-window rate limiter.
 * Evaluates ALL scopes before recording ANY hit so a blocked tool/server scope
 * never consumes quota on broader user/tenant scopes.
 */
const MULTI_SCOPE_SLIDING_WINDOW_LUA = `
local now = tonumber(ARGV[1])
local scopeCount = tonumber(ARGV[2])
local member = ARGV[3]
local base = 4

local counts = {}
for i = 1, scopeCount do
  local key = KEYS[i]
  local window = tonumber(ARGV[base + (i - 1) * 2])
  local limit = tonumber(ARGV[base + (i - 1) * 2 + 1])
  local cutoff = now - window
  redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
  local count = redis.call('ZCARD', key)
  counts[i] = count
  if count >= limit then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    local retryAfter = 1000
    if #oldest >= 2 then
      retryAfter = math.max(1, math.floor(tonumber(oldest[2]) + window - now))
    end
    return {0, i, count, retryAfter}
  end
end

for i = 1, scopeCount do
  local key = KEYS[i]
  local window = tonumber(ARGV[base + (i - 1) * 2])
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window + 1000)
end

return {1, 0, 0, 0}
`;

// Retain single-scope script export for unit tests & direct inspection
export { SLIDING_WINDOW_CHECK_LUA, MULTI_SCOPE_SLIDING_WINDOW_LUA };

/**
 * Production Redis-backed atomic distributed MCP rate limiter.
 * Shared across all API/worker replicas; fails closed (503) if Redis is unavailable.
 */
export class RedisMcpRateLimiter implements McpRateLimiter {
  public readonly mode: McpRateLimiterMode = 'redis_distributed';
  public readonly productionReady = true;
  private readonly redisManager: RedisManager;

  constructor(redisManager: RedisManager) {
    this.redisManager = redisManager;
  }

  public async checkAndConsume(scopes: readonly McpRateLimitScope[]): Promise<McpRateLimitDecision> {
    if (scopes.length === 0) {
      return {
        allowed: true,
        blockedScope: null,
        retryAfterMs: 0,
        mode: this.mode,
        scopes: [],
      };
    }

    if (!this.redisManager.isConfigured()) {
      throw new ServiceUnavailableError(
        'Redis distributed MCP rate limiter is required but Redis is not configured (fail-closed)'
      );
    }

    let client;
    try {
      client = await this.redisManager.getClient();
    } catch {
      throw new ServiceUnavailableError(
        'Redis distributed MCP rate limiter is unreachable (fail-closed)'
      );
    }

    const now = Date.now();
    const member = `${now}:${crypto.randomUUID()}`;
    const keys = scopes.map((s) => `${KEY_PREFIX}:${s.scope}:${s.key}`);
    const args: string[] = [String(now), String(scopes.length), member];
    for (const s of scopes) {
      args.push(String(Math.max(1000, s.windowMs ?? DEFAULT_WINDOW_MS)));
      args.push(String(Math.max(1, Math.floor(s.maxPerMinute))));
    }

    let rawResult: unknown;
    try {
      rawResult = await client.eval(MULTI_SCOPE_SLIDING_WINDOW_LUA, {
        keys,
        arguments: args,
      });
    } catch {
      throw new ServiceUnavailableError(
        'Redis distributed MCP rate limit check failed (fail-closed)'
      );
    }

    const arr = Array.isArray(rawResult) ? rawResult : [0, 1, 0, 1000];
    const allowed = Number(arr[0]) === 1;
    const blockedIndex = Number(arr[1]) - 1;
    const blockedCount = Number(arr[2] ?? 0);
    const retryAfterMs = Number(arr[3] ?? 0);

    const blockedScopeObj = !allowed && blockedIndex >= 0 ? scopes[blockedIndex] ?? null : null;
    return {
      allowed,
      blockedScope: blockedScopeObj?.scope ?? null,
      retryAfterMs: allowed ? 0 : Math.max(1, retryAfterMs),
      mode: this.mode,
      scopes: scopes.map((s, idx) => ({
        scope: s.scope,
        allowed: allowed || idx !== blockedIndex,
        current: !allowed && idx === blockedIndex ? blockedCount : 0,
        limit: Math.max(1, Math.floor(s.maxPerMinute)),
        retryAfterMs: !allowed && idx === blockedIndex ? Math.max(1, retryAfterMs) : 0,
      })),
    };
  }
}

/**
 * Single-process sliding-window rate limiter strictly for local development and tests.
 * NEVER selected in staging/production; explicitly marked `productionReady: false`.
 */
export class InMemoryDevMcpRateLimiter implements McpRateLimiter {
  public readonly mode: McpRateLimiterMode = 'memory_dev_only';
  public readonly productionReady = false;
  private readonly buckets = new Map<string, number[]>();

  public async checkAndConsume(scopes: readonly McpRateLimitScope[]): Promise<McpRateLimitDecision> {
    const now = Date.now();
    const evaluated: McpRateLimitDecision['scopes'] = [];

    // First pass: prune & evaluate all scopes atomically without mutating quotas
    let blockedScope: McpRateLimitScope['scope'] | null = null;
    let blockedRetryMs = 0;

    for (const s of scopes) {
      const windowMs = Math.max(1000, s.windowMs ?? DEFAULT_WINDOW_MS);
      const limit = Math.max(1, Math.floor(s.maxPerMinute));
      const fullKey = `${s.scope}:${s.key}`;
      const cutoff = now - windowMs;
      const prev = (this.buckets.get(fullKey) ?? []).filter((t) => t > cutoff);
      this.buckets.set(fullKey, prev);

      if (prev.length >= limit) {
        const oldest = prev[0] ?? now;
        const retryAfterMs = Math.max(1, oldest + windowMs - now);
        if (blockedScope === null) {
          blockedScope = s.scope;
          blockedRetryMs = retryAfterMs;
        }
        evaluated.push({
          scope: s.scope,
          allowed: false,
          current: prev.length,
          limit,
          retryAfterMs,
        });
      } else {
        evaluated.push({
          scope: s.scope,
          allowed: true,
          current: prev.length,
          limit,
          retryAfterMs: 0,
        });
      }
    }

    if (blockedScope !== null) {
      return {
        allowed: false,
        blockedScope,
        retryAfterMs: blockedRetryMs,
        mode: this.mode,
        scopes: evaluated,
      };
    }

    // Second pass: record hit across all scopes
    for (let i = 0; i < scopes.length; i++) {
      const s = scopes[i]!;
      const fullKey = `${s.scope}:${s.key}`;
      const arr = this.buckets.get(fullKey) ?? [];
      arr.push(now);
      this.buckets.set(fullKey, arr);
      evaluated[i]!.current = arr.length;
    }

    return {
      allowed: true,
      blockedScope: null,
      retryAfterMs: 0,
      mode: this.mode,
      scopes: evaluated,
    };
  }
}

/**
 * Selects atomic Redis Lua MCP rate limiting whenever Redis is configured and
 * ALWAYS fails closed in staging/production when Redis is unavailable.
 */
export function createMcpRateLimiter(deps: {
  redisManager: RedisManager | null;
  strictMode: boolean;
  customRateLimiter?: McpRateLimiter;
}): McpRateLimiter {
  if (deps.customRateLimiter) {
    if (deps.strictMode && !deps.customRateLimiter.productionReady) {
      throw new ServiceUnavailableError(
        'Non-distributed MCP rate limiter is forbidden in staging/production'
      );
    }
    return deps.customRateLimiter;
  }
  if (deps.redisManager?.isConfigured()) {
    return new RedisMcpRateLimiter(deps.redisManager);
  }
  if (deps.strictMode) {
    throw new ServiceUnavailableError(
      'Redis-backed distributed MCP rate limiting is required in staging/production (fail-closed)'
    );
  }
  return new InMemoryDevMcpRateLimiter();
}
