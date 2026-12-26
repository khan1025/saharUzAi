import type { DatabaseManager } from '../../db/index.js';
import type { AgentEngineBundle } from '../agents/index.js';
import type { AgentAuditService } from '../agents/audit.js';
import type { EvaluationEngineBundle } from '../evaluations/index.js';
import type { KnowledgeEngineBundle } from '../knowledge/index.js';
import type { MarketplaceEngineBundle } from '../marketplace/index.js';
import type { McpEngineBundle } from '../mcp/index.js';
import type { RagEngineBundle } from '../rag/index.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import type { WorkflowEngineBundle } from '../workflows/index.js';
import { EnterpriseAnalyticsService } from './analyticsService.js';

export interface AnalyticsEngineBundle {
  service: EnterpriseAnalyticsService;
}

export function createAnalyticsEngine(deps: {
  dbManager: DatabaseManager | null;
  agentEngine: AgentEngineBundle;
  workflowEngine: WorkflowEngineBundle;
  evalEngine: EvaluationEngineBundle;
  knowledgeEngine: KnowledgeEngineBundle;
  ragEngine: RagEngineBundle;
  marketplaceEngine: MarketplaceEngineBundle;
  mcpEngine: McpEngineBundle;
  usageTracker: UsageTrackerService;
  auditService: AgentAuditService;
  strictMode: boolean;
}): AnalyticsEngineBundle {
  const service = new EnterpriseAnalyticsService(deps);
  return { service };
}

export * from './stats.js';
export * from './analyticsService.js';
