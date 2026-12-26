import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStrictEnvironment, loadEnv, type AppEnv } from '../config/env.js';
import { DatabaseManager } from './index.js';
import { logger } from '../lib/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolves migration runner PostgreSQL credentials, preferring dedicated
 * SQL_ADMIN_USER / SQL_ADMIN_PASSWORD (matching drizzle.config.ts) and falling
 * back to SQL_USER / SQL_PASSWORD. Fails closed in strict environments when
 * required parameters or password are missing.
 */
export function resolveMigrationSqlConfig(
  source: NodeJS.ProcessEnv = process.env
): AppEnv['sql'] {
  const cfg = loadEnv(source);
  const adminUser = source.SQL_ADMIN_USER?.trim();
  const adminPassword = source.SQL_ADMIN_PASSWORD?.trim();
  const sqlCfg: AppEnv['sql'] = {
    ...cfg.sql,
    user: adminUser || cfg.sql.user,
    password: adminPassword || cfg.sql.password,
  };

  if (isStrictEnvironment(cfg)) {
    const missing: string[] = [];
    if (!sqlCfg.host) missing.push('SQL_HOST');
    if (!sqlCfg.database) missing.push('SQL_DB_NAME');
    if (!sqlCfg.user) missing.push('SQL_ADMIN_USER/SQL_USER');
    if (!sqlCfg.password) missing.push('SQL_ADMIN_PASSWORD/SQL_PASSWORD');
    if (missing.length > 0) {
      throw new Error(
        `Migration runner staging/production credential validation failed: missing ${missing.join(', ')}`
      );
    }
  }

  return sqlCfg;
}

async function runMigrations(): Promise<void> {
  const sqlCfg = resolveMigrationSqlConfig();
  const dbManager = new DatabaseManager(sqlCfg);
  const pool = dbManager.getPool();
  const migrationsDir = path.join(__dirname, 'migrations');

  try {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          filename   TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);

      const files = (await fs.readdir(migrationsDir))
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const file of files) {
        const applied = await client.query(
          'SELECT 1 FROM schema_migrations WHERE filename = $1',
          [file]
        );
        if (applied.rowCount && applied.rowCount > 0) {
          logger.info('Migration already applied', { file });
          continue;
        }

        const fullPath = path.resolve(migrationsDir, file);
        if (!fullPath.startsWith(migrationsDir + path.sep)) {
          throw new Error('Invalid migration path');
        }
        const sqlText = await fs.readFile(fullPath, 'utf8');

        await client.query('BEGIN');
        try {
          await client.query(sqlText);
          await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
          await client.query('COMMIT');
          logger.info('Migration applied cleanly', { file });
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }
    } finally {
      client.release();
    }
  } finally {
    await dbManager.close();
  }
}

const isMainEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainEntry) {
  runMigrations().catch((err) => {
    logger.error('Migration runner failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
