import type { AppEnv } from '../../config/env.js';
import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import type { MasterKeyProvider } from '../vault/kmsProvider.js';
import { McpAuditService, type McpAuditSink } from './audit.js';
import { McpClientManager } from './clientManager.js';
import { McpContextBridge } from './contextBridge.js';
import { McpCredentialsService } from './credentials.js';
import { McpSecureExecutor } from './executor.js';
import { McpHealthMonitor } from './healthMonitor.js';
import { McpPermissionEngine } from './permissions.js';
import { createMcpRateLimiter, type McpRateLimiter } from './rateLimiter.js';
import { McpCoreRuntime } from './runtime.js';
import { McpServerRegistryService } from './serverRegistry.js';
import { McpToolRegistryService } from './toolRegistry.js';
import { SdkMcpTransportFactory, type McpTransportFactory } from './transports.js';

export interface McpEngineBundle {
  runtime: McpCoreRuntime;
  auditService: McpAuditService;
  credentials: McpCredentialsService;
  serverRegistry: McpServerRegistryService;
  toolRegistry: McpToolRegistryService;
  permissions: McpPermissionEngine;
  healthMonitor: McpHealthMonitor;
  clientManager: McpClientManager;
  rateLimiter: McpRateLimiter;
  executor: McpSecureExecutor;
  contextBridge: McpContextBridge;
}

export function createMcpEngine(deps: {
  env: AppEnv;
  dbManager: DatabaseManager | null;
  redisManager?: RedisManager | null;
  masterKeyProvider: MasterKeyProvider;
  strictMode: boolean;
  transportFactory?: McpTransportFactory;
  auditSink?: McpAuditSink;
  rateLimiter?: McpRateLimiter;
}): McpEngineBundle {
  const runtime = new McpCoreRuntime({
    externalExecutionEnabled: deps.env.mcp.externalExecutionEnabled,
    allowStdio: deps.env.mcpAllowStdio,
    stdioAllowedCommands: deps.env.mcp.stdioAllowedCommands,
    globalAllowedHosts: deps.env.mcp.allowedHosts,
    defaultTimeoutMs: deps.env.mcp.defaultTimeoutMs,
    maxOutputBytes: deps.env.mcp.maxOutputBytes,
    maxConcurrentExecutions: deps.env.mcp.maxConcurrentExecutions,
    approvalTtlSeconds: deps.env.mcp.approvalTtlSeconds,
  });

  const auditService = new McpAuditService({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
    customSink: deps.auditSink,
  });

  const credentials = new McpCredentialsService({
    dbManager: deps.dbManager,
    masterKeyProvider: deps.masterKeyProvider,
    auditService,
    strictMode: deps.strictMode,
  });

  const transportPolicy = {
    allowStdio: deps.env.mcpAllowStdio,
    stdioAllowedCommands: deps.env.mcp.stdioAllowedCommands,
    globalAllowedHosts: deps.env.mcp.allowedHosts,
    isStrictEnv: deps.strictMode,
  };

  const serverRegistry = new McpServerRegistryService({
    dbManager: deps.dbManager,
    auditService,
    transportPolicy,
    strictMode: deps.strictMode,
  });

  const toolRegistry = new McpToolRegistryService({
    dbManager: deps.dbManager,
    auditService,
    strictMode: deps.strictMode,
  });

  const permissions = new McpPermissionEngine({
    dbManager: deps.dbManager,
    auditService,
    strictMode: deps.strictMode,
    defaultApprovalTtlSeconds: deps.env.mcp.approvalTtlSeconds,
  });

  const healthMonitor = new McpHealthMonitor();
  const transportFactory =
    deps.transportFactory ?? new SdkMcpTransportFactory(transportPolicy);

  const clientManager = new McpClientManager({
    runtime,
    serverRegistry,
    credentials,
    transportFactory,
    healthMonitor,
  });

  const rateLimiter = createMcpRateLimiter({
    redisManager: deps.redisManager ?? null,
    strictMode: deps.strictMode,
    customRateLimiter: deps.rateLimiter,
  });

  const executor = new McpSecureExecutor({
    runtime,
    serverRegistry,
    toolRegistry,
    permissions,
    clientManager,
    auditService,
    rateLimiter,
  });

  const contextBridge = new McpContextBridge({
    runtime,
    serverRegistry,
    toolRegistry,
  });

  return {
    runtime,
    auditService,
    credentials,
    serverRegistry,
    toolRegistry,
    permissions,
    healthMonitor,
    clientManager,
    rateLimiter,
    executor,
    contextBridge,
  };
}

export * from './audit.js';
export * from './clientManager.js';
export * from './contextBridge.js';
export * from './credentials.js';
export * from './executor.js';
export * from './healthMonitor.js';
export * from './permissions.js';
export * from './rateLimiter.js';
export * from './runtime.js';
export * from './serverRegistry.js';
export * from './toolRegistry.js';
export * from './transports.js';
