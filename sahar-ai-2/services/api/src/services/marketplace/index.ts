import type { DatabaseManager } from '../../db/index.js';
import { AgentAuditService, type AgentAuditSink } from '../agents/audit.js';
import type { WorkflowReferenceChecker, WorkflowRegistryService } from '../workflows/index.js';
import { MarketplaceService } from './service.js';
import { MarketplaceStore } from './store.js';

export interface MarketplaceEngineBundle {
  store: MarketplaceStore;
  service: MarketplaceService;
}

export function createMarketplaceEngine(deps: {
  dbManager: DatabaseManager | null;
  workflowRegistry: WorkflowRegistryService;
  auditService?: AgentAuditService;
  auditSink?: AgentAuditSink;
  refChecker?: WorkflowReferenceChecker;
  strictMode: boolean;
}): MarketplaceEngineBundle {
  const store = new MarketplaceStore({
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
  const service = new MarketplaceService({
    store,
    workflowRegistry: deps.workflowRegistry,
    auditService,
    refChecker: deps.refChecker,
  });
  return { store, service };
}

export * from './securityScanner.js';
export * from './store.js';
export * from './service.js';
