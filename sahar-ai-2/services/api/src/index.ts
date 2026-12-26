import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';

const { app, dbManager, redisManager, mcpEngine, agentEngine } = createApp({ env });

const server = app.listen(env.port, env.bindHost, () => {
  logger.info('SAHAR AI 2.0 API started (Phase 6)', {
    host: env.bindHost,
    port: env.port,
    phase: 6,
    allowedOrigins: env.allowedOrigins,
    firebaseConfigured: env.firebaseProjectId.length > 0,
    saharUzWritesEnabled: env.saharUzWritesEnabled,
  });
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Graceful shutdown initiated', { signal });

  const forceTimer = setTimeout(() => {
    logger.warn('Graceful shutdown deadline exceeded; forcing exit', { signal });
    process.exit(1);
  }, 15_000);
  forceTimer.unref?.();

  server.close(async () => {
    await Promise.allSettled([
      agentEngine.runtime.gracefulShutdown(5_000),
      mcpEngine.runtime.shutdown(),
    ]);
    await Promise.allSettled([dbManager.close(), redisManager.close()]);
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
