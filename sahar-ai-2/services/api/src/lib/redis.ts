import fs from 'node:fs';
import { createClient, type RedisClientType } from 'redis';
import type { AppEnv } from '../config/env.js';
import { logger } from './logger.js';

export interface RedisHealthResult {
  ok: boolean;
  configured: boolean;
  tls?: boolean;
  message: string;
}

const PEM_CERT_REGEX = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

/**
 * Loads one or more PEM-encoded CA certificates (supports concatenated dual-CA bundles
 * during zero-downtime Memorystore CA rotation). NEVER returns an empty trust store when TLS is enabled.
 */
export function resolveRedisCaPem(cfg: Pick<AppEnv['redis'], 'tlsCaCertPem' | 'tlsCaCertPath'>): string {
  let raw = '';
  if (cfg.tlsCaCertPem && cfg.tlsCaCertPem.trim().length > 0) {
    raw = cfg.tlsCaCertPem.replace(/\\n/g, '\n').trim();
  } else if (cfg.tlsCaCertPath && cfg.tlsCaCertPath.trim().length > 0) {
    raw = fs.readFileSync(cfg.tlsCaCertPath.trim(), 'utf8').trim();
  } else {
    throw new Error('Redis TLS is enabled, but no CA certificate (REDIS_TLS_CA_CERT_PEM or REDIS_TLS_CA_CERT_PATH) was provided.');
  }

  const matches = raw.match(PEM_CERT_REGEX);
  if (!matches || matches.length === 0) {
    throw new Error('Configured Redis TLS CA certificate does not contain a valid PEM CERTIFICATE block.');
  }
  return matches.join('\n');
}

export class RedisManager {
  private client: RedisClientType | null = null;
  private connectPromise: Promise<RedisClientType> | null = null;
  private readonly cfg: AppEnv['redis'];

  constructor(cfg: AppEnv['redis']) {
    this.cfg = cfg;
  }

  public isConfigured(): boolean {
    return Boolean(this.cfg.host && this.cfg.port > 0);
  }

  public buildSocketOptions() {
    const base = {
      host: this.cfg.host,
      port: this.cfg.port,
      connectTimeout: 2500,
      reconnectStrategy: false as const,
    };

    if (!this.cfg.tls) {
      return base;
    }

    const caPem = resolveRedisCaPem(this.cfg);
    return {
      ...base,
      tls: true as const,
      ca: caPem,
      // Strict CA verification — NEVER set rejectUnauthorized: false
      rejectUnauthorized: true as const,
      ...(this.cfg.tlsServername ? { servername: this.cfg.tlsServername } : {}),
    };
  }

  /** Lazy connect — NO tight reconnect loop and NO eager startup probe. */
  public async getClient(): Promise<RedisClientType> {
    if (this.client?.isReady) return this.client;
    if (this.connectPromise) return this.connectPromise;

    const socketOptions = this.buildSocketOptions();
    const client: RedisClientType = createClient({
      socket: socketOptions,
      password: this.cfg.password || undefined,
      database: this.cfg.db,
    });

    client.on('error', (err) => {
      logger.warn('Redis client notice', { error: err.message });
    });

    this.connectPromise = client
      .connect()
      .then(() => {
        this.client = client;
        return client;
      })
      .catch((err) => {
        this.client = null;
        throw err;
      })
      .finally(() => {
        this.connectPromise = null;
      });

    return this.connectPromise;
  }

  public async checkHealth(): Promise<RedisHealthResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        configured: false,
        tls: this.cfg.tls,
        message: 'Redis host/port not configured',
      };
    }

    if (this.cfg.tls) {
      try {
        resolveRedisCaPem(this.cfg);
      } catch (err) {
        return {
          ok: false,
          configured: true,
          tls: true,
          message:
            err instanceof Error
              ? err.message
              : 'Redis TLS CA certificate validation failed',
        };
      }
    }

    try {
      const client = await this.getClient();
      const pong = await client.ping();
      return {
        ok: pong === 'PONG',
        configured: true,
        tls: this.cfg.tls,
        message: pong === 'PONG' ? (this.cfg.tls ? 'Connected (TLS CA verified)' : 'Connected') : `Unexpected response: ${pong}`,
      };
    } catch {
      return {
        ok: false,
        configured: true,
        tls: this.cfg.tls,
        message: this.cfg.tls ? 'Redis TLS unreachable or certificate rejected' : 'Redis unreachable',
      };
    }
  }

  /** Cleanly drops the active client so the next call re-reads rotated CA certs / reconnects. */
  public async close(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      } finally {
        this.client = null;
      }
    }
  }
}
