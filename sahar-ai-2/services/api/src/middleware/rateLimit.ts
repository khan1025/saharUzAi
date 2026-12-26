import type { Request, Response, NextFunction } from 'express';
import type { RedisManager } from '../lib/redis.js';
import { RateLimitError, ServiceUnavailableError } from '../lib/errors.js';

interface MemoryBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  redisManager?: RedisManager | null;
  keyPrefix?: string;
  keyResolver?: (req: Request) => string;
  /** When true (staging/production), returns 503 instead of falling back to per-instance memory. */
  failClosed?: boolean;
}

const ATOMIC_INCR_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return {current, ttl}
`;

export function createRateLimiter(opts: RateLimitOptions) {
  const memoryBuckets = new Map<string, MemoryBucket>();
  const prefix = opts.keyPrefix ?? 'sahar_ai2:rl';
  const resolveKey =
    opts.keyResolver ?? ((req: Request) => req.authUser?.id || req.ip || 'unknown');

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const keyPart = resolveKey(req);
    const bucketKey = `${prefix}:${keyPart}`;

    try {
      // Use atomic Lua script when Redis is configured
      if (opts.redisManager?.isConfigured()) {
        try {
          const client = await opts.redisManager.getClient();
          const result = (await client.eval(ATOMIC_INCR_SCRIPT, {
            keys: [bucketKey],
            arguments: [String(opts.windowMs)],
          })) as [number | string, number | string];

          const current = Number(result[0]);
          const ttlMs = Number(result[1]);
          if (current > opts.maxRequests) {
            const retryAfterSec = Math.max(1, Math.ceil((ttlMs > 0 ? ttlMs : opts.windowMs) / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            next(new RateLimitError());
            return;
          }
          res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
          res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - current)));
          next();
          return;
        } catch {
          if (opts.failClosed) {
            next(new ServiceUnavailableError('Rate limiting service is unavailable'));
            return;
          }
          // Fall through to bounded in-memory limiter only in local dev/test
        }
      } else if (opts.failClosed) {
        next(new ServiceUnavailableError('Rate limiting service is not configured'));
        return;
      }

      const now = Date.now();
      if (memoryBuckets.size > 5000) {
        for (const [k, v] of memoryBuckets.entries()) {
          if (v.resetAt <= now) memoryBuckets.delete(k);
        }
      }

      const existing = memoryBuckets.get(bucketKey);
      if (!existing || existing.resetAt <= now) {
        memoryBuckets.set(bucketKey, { count: 1, resetAt: now + opts.windowMs });
        res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
        res.setHeader('X-RateLimit-Remaining', String(opts.maxRequests - 1));
        next();
        return;
      }

      existing.count += 1;
      if (existing.count > opts.maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        next(new RateLimitError());
        return;
      }

      res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - existing.count)));
      next();
    } catch (err) {
      next(err);
    }
  };
}

