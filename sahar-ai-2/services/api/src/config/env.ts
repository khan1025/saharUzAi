import 'dotenv/config';
import { z } from 'zod';

const parseCsvSet = (raw?: string): Set<string> => {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean)
  );
};

const parseCsvExactSet = (raw?: string): Set<string> => {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
  );
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.string().default('local'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  BIND_HOST: z.string().default('127.0.0.1'),
  WEB_ORIGIN: z.string().default('http://localhost:5175'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // Discrete PostgreSQL parameters (supports TCP + Cloud SQL Unix socket)
  SQL_HOST: z.string().default('localhost'),
  SQL_PORT: z.coerce.number().int().min(1).max(65535).default(5433),
  SQL_DB_NAME: z.string().default('sahar_ai_2'),
  SQL_USER: z.string().default('sahar_ai_app'),
  SQL_PASSWORD: z.string().default(''),
  SQL_SSL: z.string().default('false'),

  // Redis parameters
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6380),
  REDIS_PASSWORD: z.string().default(''),
  REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),

  // Firebase Auth (server-side token verification)
  FIREBASE_PROJECT_ID: z.string().default(''),
  SUPER_ADMIN_EMAILS: z.string().default(''),
  SUPER_ADMIN_FIREBASE_UIDS: z.string().default(''),

  // Security & Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(120),
  SAHAR_UZ_ENABLE_WRITES: z.string().default('false'),
  MCP_ALLOW_STDIO: z.string().default('false'),

  // Phase 2: Secret Vault (master key kept strictly outside PostgreSQL)
  VAULT_MASTER_KEY: z.string().default(''),
  VAULT_MASTER_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  VAULT_PREVIOUS_MASTER_KEYS: z.string().default(''), // format: "1:base64key,2:base64key"

  // Phase 2: Optional environment-supplied provider API keys (never returned to client)
  GEMINI_API_KEY: z.string().default(''),
  ANTHROPIC_API_KEY: z.string().default(''),
  OPENAI_API_KEY: z.string().default(''),
  DEEPSEEK_API_KEY: z.string().default(''),
  GROQ_API_KEY: z.string().default(''),
  OPENROUTER_API_KEY: z.string().default(''),

  // Phase 2: Provider resilience & SSRF controls
  AI_DEFAULT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(45000),
  AI_ALLOW_PRIVATE_URLS: z.string().default('false'),

  // Phase 3: Redis TLS with Memorystore CA certificate validation
  REDIS_TLS: z.string().default('false'),
  REDIS_TLS_CA_CERT_PEM: z.string().default(''),
  REDIS_TLS_CA_CERT_PATH: z.string().default(''),
  REDIS_TLS_SERVERNAME: z.string().default(''),

  // Phase 3: Private GCS attachment storage (mandatory in staging/prod)
  ATTACHMENT_STORAGE_BACKEND: z.enum(['memory', 'gcs']).default('memory'),
  GCS_ATTACHMENTS_BUCKET: z.string().default(''),
  GCS_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(120),

  // Phase 3: Private ClamAV clamd TCP malware scanner (fail-closed)
  MALWARE_SCANNER_MODE: z.enum(['signature_only', 'clamd']).default('signature_only'),
  CLAMD_HOST: z.string().default(''),
  CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  CLAMD_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(10000),

  // Phase 3: Real embedding provider (exact 1536 dims to match vector(1536))
  EMBEDDING_PROVIDER: z.enum(['none', 'gemini']).default('none'),
  EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().min(1).max(8192).default(1536),
  EMBEDDING_API_KEY: z.string().default(''),
  EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // Phase 4: Universal MCP Integration Engine (external execution disabled by default)
  MCP_EXTERNAL_EXECUTION_ENABLED: z.string().default('false'),
  MCP_STDIO_ALLOWED_COMMANDS: z.string().default(''),
  MCP_ALLOWED_HOSTS: z.string().default(''),
  MCP_DEFAULT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),
  MCP_MAX_OUTPUT_BYTES: z.coerce.number().int().min(1024).max(2_097_152).default(262_144),
  MCP_MAX_CONCURRENT_EXECUTIONS: z.coerce.number().int().min(1).max(50).default(10),
  MCP_APPROVAL_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(600),

  // Phase 5: Autonomous AI Agent Engine (safe bounded defaults)
  AGENT_SCHEDULER_ENABLED: z.string().default('false'),
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(50).default(12),
  AGENT_MAX_DURATION_MS: z.coerce.number().int().min(1000).max(600_000).default(120_000),
  AGENT_MAX_INPUT_TOKENS: z.coerce.number().int().min(500).max(1_000_000).default(50_000),
  AGENT_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(200).max(200_000).default(16_000),
  AGENT_MAX_COST_USD: z.coerce.number().min(0).max(100).default(1.0),
  AGENT_MAX_SUB_AGENTS: z.coerce.number().int().min(0).max(10).default(4),
  AGENT_MAX_DELEGATION_DEPTH: z.coerce.number().int().min(0).max(5).default(2),
  AGENT_MAX_CONCURRENT_RUNS: z.coerce.number().int().min(1).max(50).default(5),
  AGENT_LEASE_TTL_MS: z.coerce.number().int().min(5000).max(120_000).default(30_000),
  AGENT_APPROVAL_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
  AGENT_DAILY_TENANT_COST_CAP_USD: z.coerce.number().min(0).max(1000).default(10.0),

  // Phase 6: Default-disabled high-risk automation flags (Sub-Phase 6.0 foundation)
  WORKFLOW_TRIGGERS_ENABLED: z.string().default('false'),
  MARKETPLACE_EXTERNAL_EXECUTION_ENABLED: z.string().default('false'),
  // Phase 6.7: Optional HMAC key for aggregate HITL operator pseudonyms
  ANALYTICS_PSEUDONYM_SECRET: z.string().default(''),
});

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  appEnv: string;
  port: number;
  bindHost: string;
  allowedOrigins: string[];
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  sql: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
    ssl: boolean;
    isUnixSocket: boolean;
  };
  redis: {
    host: string;
    port: number;
    password: string;
    db: number;
    tls: boolean;
    tlsCaCertPem: string;
    tlsCaCertPath: string;
    tlsServername: string;
  };
  firebaseProjectId: string;
  superAdminEmails: Set<string>;
  superAdminFirebaseUids: Set<string>;
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  saharUzWritesEnabled: boolean;
  mcpAllowStdio: boolean;
  vault: {
    masterKeyB64: string;
    activeKeyVersion: number;
    previousKeys: Array<{ version: number; keyB64: string }>;
  };
  providerEnvKeys: Record<string, string>;
  aiDefaultTimeoutMs: number;
  aiAllowPrivateUrls: boolean;
  attachments: {
    backend: 'memory' | 'gcs';
    gcsBucket: string;
    signedUrlTtlSeconds: number;
  };
  malwareScanner: {
    mode: 'signature_only' | 'clamd';
    clamdHost: string;
    clamdPort: number;
    clamdTimeoutMs: number;
  };
  embeddings: {
    provider: 'none' | 'gemini';
    model: string;
    dimensions: number;
    apiKey: string;
    timeoutMs: number;
  };
  mcp: {
    externalExecutionEnabled: boolean;
    stdioAllowedCommands: string[];
    allowedHosts: string[];
    defaultTimeoutMs: number;
    maxOutputBytes: number;
    maxConcurrentExecutions: number;
    approvalTtlSeconds: number;
  };
  agents: {
    schedulerEnabled: boolean;
    maxSteps: number;
    maxDurationMs: number;
    maxInputTokens: number;
    maxOutputTokens: number;
    maxCostUsd: number;
    maxSubAgents: number;
    maxDelegationDepth: number;
    maxConcurrentRuns: number;
    leaseTtlMs: number;
    approvalTtlSeconds: number;
    dailyTenantCostCapUsd: number;
  };
  phase6: {
    workflowTriggersEnabled: boolean;
    marketplaceExternalExecutionEnabled: boolean;
    analyticsPseudonymSecret: string;
  };
}

function parsePreviousMasterKeys(raw: string): Array<{ version: number; keyB64: string }> {
  if (!raw.trim()) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf(':');
      if (idx <= 0) return null;
      const version = Number(entry.slice(0, idx));
      const keyB64 = entry.slice(idx + 1).trim();
      if (!Number.isInteger(version) || version < 1 || !keyB64) return null;
      return { version, keyB64 };
    })
    .filter((item): item is { version: number; keyB64: string } => item !== null);
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(source);
  const allowedOrigins = parsed.WEB_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return {
    nodeEnv: parsed.NODE_ENV,
    appEnv: parsed.APP_ENV,
    port: parsed.PORT,
    bindHost: parsed.BIND_HOST,
    allowedOrigins,
    logLevel: parsed.LOG_LEVEL,
    sql: {
      host: parsed.SQL_HOST,
      port: parsed.SQL_PORT,
      database: parsed.SQL_DB_NAME,
      user: parsed.SQL_USER,
      password: parsed.SQL_PASSWORD,
      ssl: parsed.SQL_SSL === 'true',
      isUnixSocket: parsed.SQL_HOST.startsWith('/'),
    },
    redis: {
      host: parsed.REDIS_HOST,
      port: parsed.REDIS_PORT,
      password: parsed.REDIS_PASSWORD,
      db: parsed.REDIS_DB,
      tls: parsed.REDIS_TLS === 'true',
      tlsCaCertPem: parsed.REDIS_TLS_CA_CERT_PEM.trim(),
      tlsCaCertPath: parsed.REDIS_TLS_CA_CERT_PATH.trim(),
      tlsServername: parsed.REDIS_TLS_SERVERNAME.trim(),
    },
    firebaseProjectId: parsed.FIREBASE_PROJECT_ID.trim(),
    superAdminEmails: parseCsvSet(parsed.SUPER_ADMIN_EMAILS),
    superAdminFirebaseUids: parseCsvExactSet(parsed.SUPER_ADMIN_FIREBASE_UIDS),
    rateLimit: {
      windowMs: parsed.RATE_LIMIT_WINDOW_MS,
      maxRequests: parsed.RATE_LIMIT_MAX_REQUESTS,
    },
    // Hard safety default: business writes remain disabled until approved phase
    saharUzWritesEnabled: parsed.SAHAR_UZ_ENABLE_WRITES === 'true',
    mcpAllowStdio: parsed.MCP_ALLOW_STDIO === 'true',
    vault: {
      masterKeyB64: parsed.VAULT_MASTER_KEY.trim(),
      activeKeyVersion: parsed.VAULT_MASTER_KEY_VERSION,
      previousKeys: parsePreviousMasterKeys(parsed.VAULT_PREVIOUS_MASTER_KEYS),
    },
    providerEnvKeys: {
      gemini: parsed.GEMINI_API_KEY.trim(),
      anthropic: parsed.ANTHROPIC_API_KEY.trim(),
      openai: parsed.OPENAI_API_KEY.trim(),
      deepseek: parsed.DEEPSEEK_API_KEY.trim(),
      groq: parsed.GROQ_API_KEY.trim(),
      openrouter: parsed.OPENROUTER_API_KEY.trim(),
    },
    aiDefaultTimeoutMs: parsed.AI_DEFAULT_TIMEOUT_MS,
    aiAllowPrivateUrls: parsed.AI_ALLOW_PRIVATE_URLS === 'true',
    attachments: {
      backend: parsed.ATTACHMENT_STORAGE_BACKEND,
      gcsBucket: parsed.GCS_ATTACHMENTS_BUCKET.trim(),
      signedUrlTtlSeconds: parsed.GCS_SIGNED_URL_TTL_SECONDS,
    },
    malwareScanner: {
      mode: parsed.MALWARE_SCANNER_MODE,
      clamdHost: parsed.CLAMD_HOST.trim(),
      clamdPort: parsed.CLAMD_PORT,
      clamdTimeoutMs: parsed.CLAMD_TIMEOUT_MS,
    },
    embeddings: {
      provider: parsed.EMBEDDING_PROVIDER,
      model: parsed.EMBEDDING_MODEL.trim(),
      dimensions: parsed.EMBEDDING_DIMENSIONS,
      apiKey: parsed.EMBEDDING_API_KEY.trim(),
      timeoutMs: parsed.EMBEDDING_TIMEOUT_MS,
    },
    mcp: {
      externalExecutionEnabled: parsed.MCP_EXTERNAL_EXECUTION_ENABLED === 'true',
      stdioAllowedCommands: Array.from(parseCsvExactSet(parsed.MCP_STDIO_ALLOWED_COMMANDS)),
      allowedHosts: Array.from(parseCsvSet(parsed.MCP_ALLOWED_HOSTS)),
      defaultTimeoutMs: parsed.MCP_DEFAULT_TIMEOUT_MS,
      maxOutputBytes: parsed.MCP_MAX_OUTPUT_BYTES,
      maxConcurrentExecutions: parsed.MCP_MAX_CONCURRENT_EXECUTIONS,
      approvalTtlSeconds: parsed.MCP_APPROVAL_TTL_SECONDS,
    },
    agents: {
      schedulerEnabled: parsed.AGENT_SCHEDULER_ENABLED === 'true',
      maxSteps: parsed.AGENT_MAX_STEPS,
      maxDurationMs: parsed.AGENT_MAX_DURATION_MS,
      maxInputTokens: parsed.AGENT_MAX_INPUT_TOKENS,
      maxOutputTokens: parsed.AGENT_MAX_OUTPUT_TOKENS,
      maxCostUsd: parsed.AGENT_MAX_COST_USD,
      maxSubAgents: parsed.AGENT_MAX_SUB_AGENTS,
      maxDelegationDepth: parsed.AGENT_MAX_DELEGATION_DEPTH,
      maxConcurrentRuns: parsed.AGENT_MAX_CONCURRENT_RUNS,
      leaseTtlMs: parsed.AGENT_LEASE_TTL_MS,
      approvalTtlSeconds: parsed.AGENT_APPROVAL_TTL_SECONDS,
      dailyTenantCostCapUsd: parsed.AGENT_DAILY_TENANT_COST_CAP_USD,
    },
    phase6: {
      workflowTriggersEnabled: parsed.WORKFLOW_TRIGGERS_ENABLED === 'true',
      marketplaceExternalExecutionEnabled:
        parsed.MARKETPLACE_EXTERNAL_EXECUTION_ENABLED === 'true',
      analyticsPseudonymSecret: parsed.ANALYTICS_PSEUDONYM_SECRET.trim(),
    },
  };
}

export function isStrictEnvironment(cfg: Pick<AppEnv, 'nodeEnv' | 'appEnv'>): boolean {
  const normalizedAppEnv = cfg.appEnv.trim().toLowerCase();
  return (
    cfg.nodeEnv === 'production' ||
    normalizedAppEnv === 'staging' ||
    normalizedAppEnv === 'production'
  );
}

/**
 * Fails closed at startup in staging/production if mandatory security or
 * persistence backing services are missing or downgraded to local/memory modes.
 */
export function assertStagingProdSecurityConfig(cfg: AppEnv): void {
  if (!isStrictEnvironment(cfg)) return;

  const violations: string[] = [];

  if (!cfg.firebaseProjectId) {
    violations.push('FIREBASE_PROJECT_ID must be set');
  }
  if (!cfg.vault.masterKeyB64) {
    violations.push('VAULT_MASTER_KEY must be set');
  }
  if (!cfg.sql.host || !cfg.sql.database || !cfg.sql.user || !cfg.sql.password) {
    violations.push('PostgreSQL credentials (SQL_HOST, SQL_DB_NAME, SQL_USER, SQL_PASSWORD) must be set');
  }
  if (!cfg.redis.host || cfg.redis.port <= 0) {
    violations.push('REDIS_HOST and REDIS_PORT must be configured');
  }
  if (!cfg.redis.tls) {
    violations.push('REDIS_TLS must be true');
  }
  if (!cfg.redis.tlsCaCertPem && !cfg.redis.tlsCaCertPath) {
    violations.push('REDIS_TLS_CA_CERT_PEM or REDIS_TLS_CA_CERT_PATH must be provided when REDIS_TLS=true');
  }
  if (cfg.attachments.backend !== 'gcs') {
    violations.push('ATTACHMENT_STORAGE_BACKEND must be "gcs"');
  }
  if (!cfg.attachments.gcsBucket) {
    violations.push('GCS_ATTACHMENTS_BUCKET must be set');
  }
  if (cfg.malwareScanner.mode !== 'clamd') {
    violations.push('MALWARE_SCANNER_MODE must be "clamd"');
  }
  if (!cfg.malwareScanner.clamdHost) {
    violations.push('CLAMD_HOST must be set');
  }
  if (cfg.embeddings.provider !== 'gemini') {
    violations.push('EMBEDDING_PROVIDER must be "gemini"');
  }
  if (!cfg.embeddings.apiKey) {
    violations.push('EMBEDDING_API_KEY must be set');
  }
  if (cfg.embeddings.dimensions !== 1536) {
    violations.push('EMBEDDING_DIMENSIONS must be exactly 1536');
  }
  if (cfg.aiAllowPrivateUrls) {
    violations.push('AI_ALLOW_PRIVATE_URLS must be false');
  }
  if (!cfg.phase6.analyticsPseudonymSecret) {
    violations.push('ANALYTICS_PSEUDONYM_SECRET must be set');
  }
  if (cfg.mcpAllowStdio && cfg.mcp.stdioAllowedCommands.length === 0) {
    violations.push('MCP_STDIO_ALLOWED_COMMANDS must be non-empty when stdio transport is enabled');
  }

  if (violations.length > 0) {
    throw new Error(
      `Staging/production startup security validation failed:\n- ${violations.join('\n- ')}`
    );
  }
}

export const env = loadEnv();

