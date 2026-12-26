import type { AgentBudgetConfig } from '@sahar-ai/contracts';
import type { AppEnv } from '../../config/env.js';
import type { DatabaseManager } from '../../db/index.js';
import { ServiceUnavailableError } from '../../lib/errors.js';
import type { RedisManager } from '../../lib/redis.js';
import type { McpEngineBundle } from '../mcp/index.js';
import type { IMemoryRepository } from '../memory/memoryService.js';
import type { ProviderRegistryService } from '../providers/registry.js';
import type { ModelRouterService } from '../router/modelRouter.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import { AgentApprovalService } from './approvals.js';
import { AgentAuditService, type AgentAuditSink } from './audit.js';
import { AgentBudgetManager } from './budgets.js';
import { AgentCheckpointStore } from './checkpoints.js';
import { createAgentCoordinator, type AgentCoordinator } from './coordination.js';
import { AgentMemoryBridge } from './memoryBridge.js';
import { createRoutedAgentModelCaller } from './modelCaller.js';
import { MultiAgentOrchestrator } from './orchestrator.js';
import { AgentPlanner, type AgentModelCaller } from './planner.js';
import { AgentRegistryService } from './registry.js';
import { AgentCoreRuntime } from './runtime.js';
import { AgentSchedulerService } from './scheduler.js';
import { AgentMcpToolBridge } from './toolBridge.js';

export interface AgentEngineBundle {
  coordinator: AgentCoordinator;
  auditService: AgentAuditService;
  budgetManager: AgentBudgetManager;
  registry: AgentRegistryService;
  checkpoints: AgentCheckpointStore;
  approvals: AgentApprovalService;
  memoryBridge: AgentMemoryBridge;
  toolBridge: AgentMcpToolBridge;
  planner: AgentPlanner;
  orchestrator: MultiAgentOrchestrator;
  scheduler: AgentSchedulerService;
  runtime: AgentCoreRuntime;
}

export function createAgentEngine(deps: {
  env: AppEnv;
  dbManager: DatabaseManager | null;
  redisManager: RedisManager | null;
  mcpEngine: McpEngineBundle;
  memoryRepo: IMemoryRepository | null;
  strictMode: boolean;
  customCoordinator?: AgentCoordinator;
  auditSink?: AgentAuditSink;
  modelCaller?: AgentModelCaller | null;
  modelRouter?: ModelRouterService | null;
  providerRegistry?: ProviderRegistryService | null;
  usageTracker?: UsageTrackerService | null;
}): AgentEngineBundle {
  const defaultBudgets: AgentBudgetConfig = {
    maxSteps: deps.env.agents.maxSteps,
    maxDurationMs: deps.env.agents.maxDurationMs,
    maxInputTokens: deps.env.agents.maxInputTokens,
    maxOutputTokens: deps.env.agents.maxOutputTokens,
    maxTotalTokens: deps.env.agents.maxInputTokens + deps.env.agents.maxOutputTokens,
    maxCostUsd: deps.env.agents.maxCostUsd,
    maxSubAgents: deps.env.agents.maxSubAgents,
    maxDelegationDepth: deps.env.agents.maxDelegationDepth,
    maxRetriesPerIdempotentStep: 2,
    requireVerifiedPricingForAutoRun: true,
  };

  const coordinator = createAgentCoordinator({
    redisManager: deps.redisManager,
    strictMode: deps.strictMode,
    customCoordinator: deps.customCoordinator,
  });

  const auditService = new AgentAuditService({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
    customSink: deps.auditSink,
  });

  const budgetManager = new AgentBudgetManager({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
    dailyTenantCostCapUsd: deps.env.agents.dailyTenantCostCapUsd,
  });

  const registry = new AgentRegistryService({
    dbManager: deps.dbManager,
    auditService,
    budgetManager,
    budgetCeilings: defaultBudgets,
    strictMode: deps.strictMode,
  });

  const checkpoints = new AgentCheckpointStore({
    dbManager: deps.dbManager,
    strictMode: deps.strictMode,
  });

  const approvals = new AgentApprovalService({
    dbManager: deps.dbManager,
    auditService,
    mcpPermissions: deps.mcpEngine.permissions,
    strictMode: deps.strictMode,
    defaultTtlSeconds: deps.env.agents.approvalTtlSeconds,
  });

  const memoryBridge = new AgentMemoryBridge(deps.memoryRepo, {
    strictMode: deps.strictMode,
  });
  const toolBridge = new AgentMcpToolBridge({
    mcpEngine: deps.mcpEngine,
    coordinator,
    auditService,
  });
  const planner = new AgentPlanner();
  const orchestrator = new MultiAgentOrchestrator({
    registry,
    budgetManager,
  });
  const scheduler = new AgentSchedulerService({
    dbManager: deps.dbManager,
    coordinator,
    auditService,
    schedulerEnabled: deps.env.agents.schedulerEnabled,
    strictMode: deps.strictMode,
  });

  let resolvedModelCaller: AgentModelCaller | null = null;
  if (deps.modelCaller !== undefined) {
    resolvedModelCaller = deps.modelCaller;
  } else if (deps.modelRouter && deps.providerRegistry && deps.usageTracker) {
    resolvedModelCaller = createRoutedAgentModelCaller({
      modelRouter: deps.modelRouter,
      registry: deps.providerRegistry,
      usageTracker: deps.usageTracker,
      strictMode: deps.strictMode,
    });
  } else if (deps.strictMode) {
    throw new ServiceUnavailableError(
      'Agent engine requires Phase 2 ModelRouterService wiring in staging/production (fail-closed)'
    );
  }

  const runtime = new AgentCoreRuntime({
    coordinator,
    auditService,
    budgetManager,
    registry,
    checkpoints,
    approvals,
    memoryBridge,
    toolBridge,
    planner,
    orchestrator,
    scheduler,
    defaultBudgets,
    maxConcurrentRuns: deps.env.agents.maxConcurrentRuns,
    leaseTtlMs: deps.env.agents.leaseTtlMs,
    modelCaller: resolvedModelCaller,
    strictMode: deps.strictMode,
  });

  return {
    coordinator,
    auditService,
    budgetManager,
    registry,
    checkpoints,
    approvals,
    memoryBridge,
    toolBridge,
    planner,
    orchestrator,
    scheduler,
    runtime,
  };
}

export * from './approvals.js';
export * from './audit.js';
export * from './budgets.js';
export * from './checkpoints.js';
export * from './coordination.js';
export * from './memoryBridge.js';
export * from './modelCaller.js';
export * from './orchestrator.js';
export * from './planner.js';
export * from './registry.js';
export * from './resilience.js';
export * from './runtime.js';
export * from './scheduler.js';
export * from './toolBridge.js';
