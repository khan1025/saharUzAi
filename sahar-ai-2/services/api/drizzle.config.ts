import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const sqlHost = process.env.SQL_HOST ?? 'localhost';
const sqlPort = Number(process.env.SQL_PORT ?? 5433);
const isUnixSocket = sqlHost.startsWith('/');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dbCredentials: {
    host: sqlHost,
    ...(isUnixSocket ? {} : { port: sqlPort }),
    user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || 'sahar_ai_app',
    password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '',
    database: process.env.SQL_DB_NAME || 'sahar_ai_2',
    ssl: process.env.SQL_SSL === 'true',
  },
  strict: true,
  verbose: true,
});
