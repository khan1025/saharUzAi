import type { DatabaseManager } from '../../db/index.js';
import type { RedisManager } from '../../lib/redis.js';
import type { AgentApprovalService } from '../agents/approvals.js';
import { AgentAuditService, type AgentAuditSink } from '../agents/audit.js';
import { createAgentCoordinator, type AgentCoordinator } from '../agents/coordination.js';
import type { AgentCoreRuntime } from '../agents/runtime.js';
import type { McpSecureExecutor } from '../mcp/executor.js';
import type { RagService } from '../rag/ragService.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import {
  WorkflowExecutorService,
  type WorkflowAgentCaller,
  type WorkflowMcpCaller,
  type WorkflowModelCaller,
} from './executor.js';
import { WORKFLOW_NODE_CATALOG } from './nodeCatalog.js';
import { WorkflowRegistryService } from './registry.js';
import { WorkflowStore } from './store.js';
import type { WorkflowReferenceChecker } from './validator.js';

export interface WorkflowEngineBundle {
  store: WorkflowStore;
  registry: WorkflowRegistryService;
  executor: WorkflowExecutorService;
  coordinator: AgentCoordinator;
  nodeCatalog: typeof WORKFLOW_NODE_CATALOG;
}

export function createWorkflowEngine(deps: {
  dbManager: DatabaseManager | null;
  redisManager: RedisManager | null;
  auditService?: AgentAuditService;
  auditSink?: AgentAuditSink;
  coordinator?: AgentCoordinator;
  approvals: AgentApprovalService;
  mcpExecutor?: McpSecureExecutor;
  agentRuntime?: AgentCoreRuntime;
  ragService?: RagService;
  modelRouter?: ModelRouterService;
  usageTracker?: UsageTrackerService;
  modelCaller?: WorkflowModelCaller;
  agentCaller?: WorkflowAgentCaller;
  mcpCaller?: WorkflowMcpCaller;
  refChecker?: WorkflowReferenceChecker;
  triggersFlagEnabled: () => boolean;
  strictMode: boolean;
  leaseTtlMs?: number;
  maxConcurrentPerTenant?: number;
}): WorkflowEngineBundle {
  const store = new WorkflowStore({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
  });
  const auditService =
    deps.auditService ??
    new AgentAuditService({
      dbManager: deps.dbManager,
      strictMode: deps.strictMode,
      customSink: deps.auditSink,
    });
  const coordinator =
    deps.coordinator ??
    createAgentCoordinator({
      redisManager: deps.redisManager,
      strictMode: deps.strictMode,
    });
  const registry = new WorkflowRegistryService({
    store,
    auditService,
    triggersFlagEnabled: deps.triggersFlagEnabled,
    refChecker: deps.refChecker,
  });
  const executor = new WorkflowExecutorService({
    store,
    coordinator,
    approvals: deps.approvals,
    auditService,
    mcpExecutor: deps.mcpExecutor,
    agentRuntime: deps.agentRuntime,
    ragService: deps.ragService,
    modelRouter: deps.modelRouter,
    usageTracker: deps.usageTracker,
    modelCaller: deps.modelCaller,
    agentCaller: deps.agentCaller,
    mcpCaller: deps.mcpCaller,
    leaseTtlMs: deps.leaseTtlMs,
    maxConcurrentPerTenant: deps.maxConcurrentPerTenant,
    triggersFlagEnabled: deps.triggersFlagEnabled,
  });
  return {
    store,
    registry,
    executor,
    coordinator,
    nodeCatalog: WORKFLOW_NODE_CATALOG,
  };
}

export * from './nodeCatalog.js';
export * from './conditionEval.js';
export * from './validator.js';
export * from './dryRun.js';
export * from './store.js';
export * from './registry.js';
export * from './executor.js';
