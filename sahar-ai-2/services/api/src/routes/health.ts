import { Router } from 'express';
import {
  AGENT_REGISTRY_BLUEPRINT,
  PHASE_0_CORE_MODULES,
  type ReadinessResponse,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../db/index.js';
import type { RedisManager } from '../lib/redis.js';
import type { TokenVerifier } from '../middleware/auth.js';
import type { AttachmentSecurityService } from '../services/storage/objectStorage.js';
import type { EmbeddingProvider } from '../services/memory/embeddingProvider.js';

export const CURRENT_PLATFORM_PHASE = 6;

export function createHealthRouter(deps: {
  dbManager: DatabaseManager;
  redisManager: RedisManager;
  tokenVerifier: TokenVerifier;
  attachmentService?: AttachmentSecurityService;
  embeddingProvider?: EmbeddingProvider;
}) {
  const router = Router();

  router.get('/healthz', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sahar-ai-2-api',
      phase: CURRENT_PLATFORM_PHASE,
      isolatedFromSaharUz: true,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/readyz', async (_req, res) => {
    const [pgSettled, redisSettled, storageSettled, scannerSettled] = await Promise.allSettled([
      deps.dbManager.checkHealth(),
      deps.redisManager.checkHealth(),
      deps.attachmentService
        ? deps.attachmentService.checkStorageHealth()
        : Promise.resolve({ ok: false, configured: false, message: 'Attachment storage not wired' }),
      deps.attachmentService
        ? deps.attachmentService.checkScannerHealth()
        : Promise.resolve({ ok: false, configured: false, message: 'Malware scanner not wired' }),
    ]);

    const pgHealth =
      pgSettled.status === 'fulfilled'
        ? pgSettled.value
        : { ok: false, configured: true, pgvector: false, message: 'PostgreSQL health check failed' };
    const redisHealth =
      redisSettled.status === 'fulfilled'
        ? redisSettled.value
        : { ok: false, configured: true, tls: false, message: 'Redis health check failed' };
    const storageHealth =
      storageSettled.status === 'fulfilled'
        ? storageSettled.value
        : { ok: false, configured: true, message: 'Attachment storage health check failed' };
    const scannerHealth =
      scannerSettled.status === 'fulfilled'
        ? scannerSettled.value
        : { ok: false, configured: true, message: 'Malware scanner health check failed' };
    const embeddingHealth = deps.embeddingProvider
      ? deps.embeddingProvider.getHealth()
      : {
          ok: false,
          configured: false,
          provider: 'none',
          model: null,
          dimensions: 1536,
          message: 'Embedding provider not wired',
        };

    const fbConfigured = deps.tokenVerifier.isConfigured();
    const allOk =
      pgHealth.ok &&
      pgHealth.pgvector &&
      redisHealth.ok &&
      fbConfigured &&
      storageHealth.ok &&
      scannerHealth.ok &&
      embeddingHealth.configured;
    const anyOk =
      pgHealth.ok ||
      redisHealth.ok ||
      fbConfigured ||
      storageHealth.ok ||
      scannerHealth.ok ||
      embeddingHealth.configured;

    const payload: ReadinessResponse = {
      status: allOk ? 'ready' : anyOk ? 'degraded' : 'not_ready',
      service: 'sahar-ai-2-api',
      phase: CURRENT_PLATFORM_PHASE,
      checks: {
        postgres: {
          ok: pgHealth.ok,
          configured: pgHealth.configured,
          pgvector: pgHealth.pgvector,
          message: pgHealth.message,
        },
        redis: {
          ok: redisHealth.ok,
          configured: redisHealth.configured,
          tls: redisHealth.tls,
          message: redisHealth.message,
        },
        firebaseAuth: {
          ok: fbConfigured,
          configured: fbConfigured,
          message: fbConfigured
            ? 'Configured (projectId set)'
            : 'FIREBASE_PROJECT_ID not configured',
        },
        gcsStorage: storageHealth,
        malwareScanner: scannerHealth,
        embeddings: embeddingHealth,
      },
      timestamp: new Date().toISOString(),
    };

    res.status(allOk ? 200 : 503).json(payload);
  });

  router.get('/api/v1/meta/architecture', (_req, res) => {
    res.json({
      platform: 'SAHAR AI 2.0',
      phase: CURRENT_PLATFORM_PHASE,
      modules: PHASE_0_CORE_MODULES,
      agentsCount: AGENT_REGISTRY_BLUEPRINT.length,
      saharUzDirectDbAccess: false,
      aiSelfApprovalAllowed: false,
    });
  });

  return router;
}
