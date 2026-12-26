import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AppEnv } from '../config/env.js';
import * as schema from './schema.js';
import { logger } from '../lib/logger.js';

const { Pool } = pg;

export type SaharAiDb = NodePgDatabase<typeof schema>;

export interface PostgresHealthResult {
  ok: boolean;
  configured: boolean;
  pgvector: boolean;
  message: string;
}

export class DatabaseManager {
  private pool: pg.Pool | null = null;
  private drizzleDb: SaharAiDb | null = null;
  private readonly cfg: AppEnv['sql'];

  constructor(cfg: AppEnv['sql']) {
    this.cfg = cfg;
  }

  public isConfigured(): boolean {
    return Boolean(this.cfg.host && this.cfg.database && this.cfg.user);
  }

  /** Lazy pg.Pool using discrete SQL_* parameters (zero eager startup probes). */
  public getPool(): pg.Pool {
    if (!this.pool) {
      this.pool = new Pool({
        host: this.cfg.host,
        ...(this.cfg.isUnixSocket ? {} : { port: this.cfg.port }),
        database: this.cfg.database,
        user: this.cfg.user,
        password: this.cfg.password,
        ssl: this.cfg.ssl ? { rejectUnauthorized: true } : false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2500,
      });
      this.pool.on('error', (err) => {
        logger.warn('PostgreSQL idle client notice', { error: err.message });
      });
    }
    return this.pool;
  }

  public getDb(): SaharAiDb {
    if (!this.drizzleDb) {
      this.drizzleDb = drizzle(this.getPool(), { schema });
    }
    return this.drizzleDb;
  }

  /** Runs a callback inside a PostgreSQL transaction with automatic rollback on failure. */
  public async withTransaction<T>(
    fn: (tx: Parameters<Parameters<SaharAiDb['transaction']>[0]>[0]) => Promise<T>
  ): Promise<T> {
    try {
      return await this.getDb().transaction(fn);
    } catch (error) {
      if (error && typeof error === 'object' && 'statusCode' in error && 'code' in error) {
        throw error;
      }
      logger.error('Database transaction rolled back', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new Error('Database operation failed', { cause: error });
    }
  }

  public async checkHealth(): Promise<PostgresHealthResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        configured: false,
        pgvector: false,
        message: 'PostgreSQL parameters not configured',
      };
    }
    try {
      const res = await this.getPool().query<{ extname: string }>(
        `SELECT extname FROM pg_extension WHERE extname = 'vector'`
      );
      const hasVector = res.rowCount !== null && res.rowCount > 0;
      return {
        ok: true,
        configured: true,
        pgvector: hasVector,
        message: hasVector ? 'Connected (pgvector ready)' : 'Connected (pgvector extension missing)',
      };
    } catch {
      return {
        ok: false,
        configured: true,
        pgvector: false,
        message: 'PostgreSQL unreachable',
      };
    }
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.drizzleDb = null;
    }
  }
}
