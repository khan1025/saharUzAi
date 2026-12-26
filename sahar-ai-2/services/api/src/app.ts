import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { eq } from 'drizzle-orm';
import {
  assertStagingProdSecurityConfig,
  isStrictEnvironment,
  type AppEnv,
} from './config/env.js';
import { DatabaseManager } from './db/index.js';
import { conversations, messages } from './db/schema.js';
import { RedisManager } from './lib/redis.js';
import { AppError, ForbiddenError, NotFoundError, ServiceUnavailableError } from './lib/errors.js';
import { logger } from './lib/logger.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import {
  createAuthMiddleware,
  FirebaseAdminTokenVerifier,
  type TokenVerifier,
} from './middleware/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createAdminRouter } from './routes/admin.js';
import { createChatRouter } from './routes/chat.js';
import { createProvidersRouter } from './routes/providers.js';
import { createConversationsRouter } from './routes/conversations.js';
import { createMemoriesRouter } from './routes/memories.js';
import { createAttachmentsRouter } from './routes/attachments.js';
import { createMcpRouter } from './routes/mcp.js';
import { createAgentsRouter } from './routes/agents.js';
import { createApprovalsRouter } from './routes/approvals.js';
import { createKnowledgeRouter } from './routes/knowledge.js';
import { createRagRouter } from './routes/rag.js';
import { createEvaluationsRouter } from './routes/evaluations.js';
import { createWorkflowsRouter } from './routes/workflows.js';
import { createMarketplaceRouter } from './routes/marketplace.js';
import { createAnalyticsRouter } from './routes/analytics.js';
import { createMcpEngine, type McpEngineBundle } from './services/mcp/index.js';
import {
  createAgentEngine,
  type AgentAuditSink,
  type AgentCoordinator,
  type AgentEngineBundle,
  type AgentModelCaller,
} from './services/agents/index.js';
import type { McpTransportFactory } from './services/mcp/transports.js';
import type { McpAuditSink } from './services/mcp/audit.js';
import {
  createHitlWorkspaceEngine,
  type HitlWorkspaceEngineBundle,
  type OnApprovalDecidedHook,
  type WorkspaceAssigneeResolver,
} from './services/approvals/index.js';
import {
  createKnowledgeEngine,
  type KnowledgeAuditSink,
  type KnowledgeEngineBundle,
  type KnowledgeTxFaultHook,
  type PdfTextExtractor,
} from './services/knowledge/index.js';
import {
  createRagEngine,
  type RagEngineBundle,
  type RagModelCaller,
  type RagReranker,
} from './services/rag/index.js';
import {
  createEvaluationEngine,
  type EvalJudgeCaller,
  type EvalModelCaller,
  type EvaluationEngineBundle,
} from './services/evaluations/index.js';
import {
  createWorkflowEngine,
  type WorkflowAgentCaller,
  type WorkflowEngineBundle,
  type WorkflowMcpCaller,
  type WorkflowModelCaller,
  type WorkflowReferenceChecker,
} from './services/workflows/index.js';
import {
  createMarketplaceEngine,
  type MarketplaceEngineBundle,
} from './services/marketplace/index.js';
import {
  createAnalyticsEngine,
  type AnalyticsEngineBundle,
} from './services/analytics/index.js';
import { AgentAuditService } from './services/agents/audit.js';
import { EnvMasterKeyProvider } from './services/vault/kmsProvider.js';
import { SecretVaultService } from './services/vault/secretVault.js';
import { ProviderRegistryService } from './services/providers/registry.js';
import { UsageTrackerService } from './services/usage/usageTracker.js';
import { ModelRouterService } from './services/router/modelRouter.js';
import {
  PostgresConversationRepository,
  type IConversationRepository,
} from './services/conversations/conversationService.js';
import {
  PostgresMemoryRepository,
  type IMemoryRepository,
} from './services/memory/memoryService.js';
import {
  AttachmentSecurityService,
  ClamdMalwareScanner,
  DefaultSignatureScanner,
  GcsPrivateStorage,
  InMemoryAttachmentMetadataRepository,
  InMemoryPrivateStorage,
  PostgresAttachmentMetadataRepository,
} from './services/storage/objectStorage.js';
import {
  GeminiEmbeddingProvider,
  NullEmbeddingProvider,
  type EmbeddingProvider,
} from './services/memory/embeddingProvider.js';

export interface AppDependencies {
  env: AppEnv;
  dbManager?: DatabaseManager;
  redisManager?: RedisManager;
  tokenVerifier?: TokenVerifier;
  fetchImpl?: typeof fetch;
  conversationRepo?: IConversationRepository;
  memoryRepo?: IMemoryRepository;
  attachmentService?: AttachmentSecurityService;
  embeddingProvider?: EmbeddingProvider;
  mcpTransportFactory?: McpTransportFactory;
  mcpAuditSink?: McpAuditSink;
  agentCoordinator?: AgentCoordinator;
  agentAuditSink?: AgentAuditSink;
  agentModelCaller?: AgentModelCaller | null;
  onApprovalDecided?: OnApprovalDecidedHook;
  approvalAssigneeResolver?: WorkspaceAssigneeResolver;
  knowledgeAuditSink?: KnowledgeAuditSink;
  knowledgePdfExtractor?: PdfTextExtractor;
  knowledgeTxFaultHook?: KnowledgeTxFaultHook;
  ragAuditSink?: KnowledgeAuditSink;
  ragModelCaller?: RagModelCaller;
  ragReranker?: RagReranker;
  evalAuditSink?: KnowledgeAuditSink;
  evalModelCaller?: EvalModelCaller;
  evalJudgeCaller?: EvalJudgeCaller;
  workflowAuditSink?: AgentAuditSink;
  workflowModelCaller?: WorkflowModelCaller;
  workflowAgentCaller?: WorkflowAgentCaller;
  workflowMcpCaller?: WorkflowMcpCaller;
  workflowRefChecker?: WorkflowReferenceChecker;
  workflowLeaseTtlMs?: number;
  marketplaceAuditSink?: AgentAuditSink;
  analyticsAuditSink?: AgentAuditSink;
}

export function createApp(deps: AppDependencies) {
  const strictEnv = isStrictEnvironment(deps.env);
  assertStagingProdSecurityConfig(deps.env);

  const app = express();
  const dbManager = deps.dbManager ?? new DatabaseManager(deps.env.sql);
  const redisManager = deps.redisManager ?? new RedisManager(deps.env.redis);
  const tokenVerifier =
    deps.tokenVerifier ?? new FirebaseAdminTokenVerifier(deps.env.firebaseProjectId);

  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: deps.env.vault.masterKeyB64,
    activeKeyVersion: deps.env.vault.activeKeyVersion,
    previousKeys: deps.env.vault.previousKeys,
    nodeEnv: deps.env.nodeEnv,
  });
  const vault = new SecretVaultService({ dbManager, masterKeyProvider });
  const registry = new ProviderRegistryService({
    env: deps.env,
    dbManager,
    vault,
    fetchImpl: deps.fetchImpl,
  });
  const usageTracker = new UsageTrackerService(dbManager, { strictMode: strictEnv });
  const modelRouter = new ModelRouterService({ registry, dbManager });
  const mcpEngine: McpEngineBundle = createMcpEngine({
    env: deps.env,
    dbManager,
    redisManager,
    masterKeyProvider,
    strictMode: strictEnv,
    transportFactory: deps.mcpTransportFactory,
    auditSink: deps.mcpAuditSink,
  });
  const embeddingProvider: EmbeddingProvider =
    deps.embeddingProvider ??
    (deps.env.embeddings.provider === 'gemini'
      ? new GeminiEmbeddingProvider({
          apiKey: deps.env.embeddings.apiKey,
          model: deps.env.embeddings.model,
          dimensions: deps.env.embeddings.dimensions,
          timeoutMs: deps.env.embeddings.timeoutMs,
        })
      : new NullEmbeddingProvider());

  let attachmentService!: AttachmentSecurityService;

  const conversationRepo =
    deps.conversationRepo ??
    new PostgresConversationRepository(dbManager, {
      onDeleteConversationAttachments: async (ownerId, conversationId) => {
        if (attachmentService) {
          await attachmentService.deleteBlobsForConversation(ownerId, conversationId);
        }
      },
    });
  const memoryRepo =
    deps.memoryRepo ?? new PostgresMemoryRepository(dbManager, embeddingProvider);

  const agentEngine: AgentEngineBundle = createAgentEngine({
    env: deps.env,
    dbManager,
    redisManager,
    mcpEngine,
    memoryRepo,
    strictMode: strictEnv,
    customCoordinator: deps.agentCoordinator,
    auditSink: deps.agentAuditSink,
    modelCaller: deps.agentModelCaller,
    modelRouter,
    providerRegistry: registry,
    usageTracker,
  });

  let workflowEngineRef: WorkflowEngineBundle | null = null;
  const hitlEngine: HitlWorkspaceEngineBundle = createHitlWorkspaceEngine({
    dbManager,
    redisManager,
    agentApprovals: agentEngine.approvals,
    mcpPermissions: mcpEngine.permissions,
    auditService: agentEngine.auditService,
    strictMode: strictEnv,
    // Inverted L6 callback so HITL (L3) never imports Workflows (L4)
    onApprovalDecided: async (event) => {
      if (deps.onApprovalDecided) {
        await deps.onApprovalDecided(event);
      }
      if (workflowEngineRef) {
        await workflowEngineRef.executor.handleApprovalDecided(event);
      }
    },
    assigneeResolver: deps.approvalAssigneeResolver,
  });

  attachmentService =
    deps.attachmentService ??
    (() => {
      const storage =
        deps.env.attachments.backend === 'gcs'
          ? new GcsPrivateStorage({
              bucketName: deps.env.attachments.gcsBucket,
              signedUrlTtlSeconds: deps.env.attachments.signedUrlTtlSeconds,
            })
          : new InMemoryPrivateStorage();
      const metadataRepo =
        deps.env.attachments.backend === 'gcs'
          ? new PostgresAttachmentMetadataRepository(dbManager)
          : new InMemoryAttachmentMetadataRepository();
      const scanner =
        deps.env.malwareScanner.mode === 'clamd'
          ? new ClamdMalwareScanner({
              host: deps.env.malwareScanner.clamdHost,
              port: deps.env.malwareScanner.clamdPort,
              timeoutMs: deps.env.malwareScanner.clamdTimeoutMs,
            })
          : new DefaultSignatureScanner();
      return new AttachmentSecurityService({
        storage,
        scanner,
        metadataRepo,
        ownershipVerifier: async ({ ownerId, conversationId, messageId }) => {
          if (conversationId) {
            await conversationRepo.getConversation(ownerId, conversationId);
          }
          if (messageId) {
            if (!dbManager.isConfigured()) {
              throw new ServiceUnavailableError('PostgreSQL is required to verify message ownership.');
            }
            const [row] = await dbManager
              .getDb()
              .select({
                msgId: messages.id,
                convId: messages.conversationId,
                ownerId: conversations.ownerId,
              })
              .from(messages)
              .innerJoin(conversations, eq(messages.conversationId, conversations.id))
              .where(eq(messages.id, messageId))
              .limit(1);
            if (!row) throw new NotFoundError('Referenced message not found');
            if (row.ownerId !== ownerId) {
              throw new ForbiddenError('Access denied to the referenced message');
            }
            if (conversationId && row.convId !== conversationId) {
              throw new ForbiddenError('Message does not belong to the specified conversation');
            }
          }
        },
      });
    })();

  const knowledgeEngine: KnowledgeEngineBundle = createKnowledgeEngine({
    dbManager,
    redisManager,
    attachmentService,
    embeddingProvider,
    usageTracker,
    strictMode: strictEnv,
    auditSink: deps.knowledgeAuditSink,
    pdfExtractor: deps.knowledgePdfExtractor,
    txFaultHook: deps.knowledgeTxFaultHook,
  });

  const ragEngine: RagEngineBundle = createRagEngine({
    dbManager,
    redisManager,
    knowledgeEngine,
    embeddingProvider,
    modelRouter,
    providerRegistry: registry,
    usageTracker,
    strictMode: strictEnv,
    auditSink: deps.ragAuditSink,
    modelCaller: deps.ragModelCaller,
    reranker: deps.ragReranker,
  });

  const evalEngine: EvaluationEngineBundle = createEvaluationEngine({
    dbManager,
    redisManager,
    ragService: ragEngine.service,
    modelRouter,
    providerRegistry: registry,
    usageTracker,
    strictMode: strictEnv,
    auditSink: deps.evalAuditSink,
    modelCaller: deps.evalModelCaller,
    judgeCaller: deps.evalJudgeCaller,
  });

  const workflowEngine: WorkflowEngineBundle = createWorkflowEngine({
    dbManager,
    redisManager,
    auditService: deps.workflowAuditSink ? undefined : agentEngine.auditService,
    auditSink: deps.workflowAuditSink,
    coordinator: agentEngine.coordinator,
    approvals: agentEngine.approvals,
    mcpExecutor: mcpEngine.executor,
    agentRuntime: agentEngine.runtime,
    ragService: ragEngine.service,
    modelRouter,
    usageTracker,
    modelCaller: deps.workflowModelCaller,
    agentCaller: deps.workflowAgentCaller,
    mcpCaller: deps.workflowMcpCaller,
    refChecker: deps.workflowRefChecker,
    triggersFlagEnabled: () => deps.env.phase6.workflowTriggersEnabled,
    strictMode: strictEnv,
    leaseTtlMs: deps.workflowLeaseTtlMs,
  });
  workflowEngineRef = workflowEngine;

  const marketplaceEngine: MarketplaceEngineBundle = createMarketplaceEngine({
    dbManager,
    workflowRegistry: workflowEngine.registry,
    auditService: deps.marketplaceAuditSink ? undefined : agentEngine.auditService,
    auditSink: deps.marketplaceAuditSink,
    refChecker: deps.workflowRefChecker,
    strictMode: strictEnv,
  });

  const analyticsAuditService = deps.analyticsAuditSink
    ? new AgentAuditService({
        dbManager,
        strictMode: strictEnv,
        customSink: deps.analyticsAuditSink,
      })
    : agentEngine.auditService;

  const analyticsEngine: AnalyticsEngineBundle = createAnalyticsEngine({
    dbManager,
    agentEngine,
    workflowEngine,
    evalEngine,
    knowledgeEngine,
    ragEngine,
    marketplaceEngine,
    mcpEngine,
    usageTracker,
    auditService: analyticsAuditService,
    strictMode: strictEnv,
  });

  app.disable('x-powered-by');
  // Trust the single Cloud Run / reverse-proxy hop so req.ip reflects the real client IP
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));

  // Strict CORS allowlist — never wildcard '*' on authenticated endpoints
  const allowedOriginSet = new Set(deps.env.allowedOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOriginSet.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(new ForbiddenError(`Origin not allowed by CORS policy: ${normalized}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key', 'X-Tenant-Id'],
    })
  );

  // Scoped JSON payload limits: large limit only on upload/chat image endpoints
  app.use('/api/v1/attachments', express.json({ limit: '16mb' }));
  app.use('/api/v1/chat', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestContextMiddleware);

  const ipRateLimiter = createRateLimiter({
    windowMs: deps.env.rateLimit.windowMs,
    maxRequests: deps.env.rateLimit.maxRequests,
    redisManager,
    keyPrefix: 'sahar_ai2:rl:ip',
    keyResolver: (req) => req.ip || 'unknown',
    failClosed: strictEnv,
  });

  const userRateLimiter = createRateLimiter({
    windowMs: deps.env.rateLimit.windowMs,
    maxRequests: deps.env.rateLimit.maxRequests,
    redisManager,
    keyPrefix: 'sahar_ai2:rl:user',
    keyResolver: (req) => req.authUser?.id || req.ip || 'unknown',
    failClosed: strictEnv,
  });

  const auth = createAuthMiddleware({
    env: deps.env,
    dbManager,
    tokenVerifier,
  });

  // Public health + metadata (un-throttled liveness)
  app.use(
    createHealthRouter({
      dbManager,
      redisManager,
      tokenVerifier,
      attachmentService,
      embeddingProvider,
    })
  );

  // Versioned API v1
  const v1 = express.Router();
  // Pre-auth IP rate limit protects token verification & public endpoints
  v1.use(ipRateLimiter);
  v1.use('/auth', createAuthRouter({ dbManager, requireAuth: auth.requireAuth }));
  v1.use(
    '/admin',
    auth.requireAuth,
    userRateLimiter,
    createAdminRouter({
      env: deps.env,
      dbManager,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/providers',
    auth.requireAuth,
    userRateLimiter,
    createProvidersRouter({
      dbManager,
      registry,
      vault,
      usageTracker,
      modelRouter,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/conversations',
    auth.requireAuth,
    userRateLimiter,
    createConversationsRouter({
      conversationRepo,
      requireAuth: auth.requireAuth,
    })
  );
  v1.use(
    '/memories',
    auth.requireAuth,
    userRateLimiter,
    createMemoriesRouter({
      memoryRepo,
      requireAuth: auth.requireAuth,
    })
  );
  v1.use(
    '/attachments',
    auth.requireAuth,
    userRateLimiter,
    createAttachmentsRouter({
      attachmentService,
      requireAuth: auth.requireAuth,
    })
  );
  v1.use(
    '/chat',
    auth.requireAuth,
    userRateLimiter,
    createChatRouter({
      dbManager,
      registry,
      modelRouter,
      usageTracker,
      conversationRepo,
      memoryRepo,
      strictEnv,
      requireAuth: auth.requireAuth,
    })
  );
  v1.use(
    '/mcp',
    auth.requireAuth,
    userRateLimiter,
    createMcpRouter({
      mcpEngine,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/agents',
    auth.requireAuth,
    userRateLimiter,
    createAgentsRouter({
      agentEngine,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/approvals',
    auth.requireAuth,
    userRateLimiter,
    createApprovalsRouter({
      hitlEngine,
      auditService: agentEngine.auditService,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/knowledge',
    auth.requireAuth,
    userRateLimiter,
    createKnowledgeRouter({
      knowledgeEngine,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/rag',
    auth.requireAuth,
    userRateLimiter,
    createRagRouter({
      ragEngine,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/evaluations',
    auth.requireAuth,
    userRateLimiter,
    createEvaluationsRouter({
      evalEngine,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/workflows',
    auth.requireAuth,
    userRateLimiter,
    createWorkflowsRouter({
      workflowEngine,
      auditService: agentEngine.auditService,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/marketplace',
    auth.requireAuth,
    userRateLimiter,
    createMarketplaceRouter({
      marketplaceEngine,
      auditService: agentEngine.auditService,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
      requireHumanOperator: auth.requireHumanOperator,
    })
  );
  v1.use(
    '/analytics',
    auth.requireAuth,
    userRateLimiter,
    createAnalyticsRouter({
      analyticsEngine,
      auditService: analyticsAuditService,
      requireAuth: auth.requireAuth,
      requireRole: auth.requireRole,
    })
  );

  app.use('/api/v1', v1);

  // 404 handler
  app.use((_req, _res, next) => {
    next(new NotFoundError('API endpoint not found'));
  });

  // Centralized sanitized error handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          requestId: req.requestId,
          ...(err.details ? { details: err.details } : {}),
        },
      });
      return;
    }

    logger.error('unhandled_api_error', {
      requestId: req.requestId,
      error: err instanceof Error ? err.message : String(err),
    });

    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred',
        requestId: req.requestId,
      },
    });
  });

  return {
    app,
    dbManager,
    redisManager,
    tokenVerifier,
    vault,
    registry,
    usageTracker,
    modelRouter,
    conversationRepo,
    memoryRepo,
    attachmentService,
    embeddingProvider,
    mcpEngine,
    agentEngine,
    hitlEngine,
    knowledgeEngine,
    ragEngine,
    evalEngine,
    workflowEngine,
    marketplaceEngine,
    analyticsEngine,
  };
}
