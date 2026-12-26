import {
  ANALYTICS_DEFAULT_RANGE_DAYS,
  ANALYTICS_MAX_RANGE_DAYS,
  ANALYTICS_RANGE_PRESETS,
  type AnalyticsAgentItem,
  type AnalyticsAgentsResponse,
  type AnalyticsCostGroupBy,
  type AnalyticsEvaluationRunSummary,
  type AnalyticsEvaluationsResponse,
  type AnalyticsFailureDomain,
  type AnalyticsFailuresResponse,
  type AnalyticsFiltersResponse,
  type AnalyticsHitlResponse,
  type AnalyticsMarketplaceResponse,
  type AnalyticsMetadataResponse,
  type AnalyticsMetricDefinition,
  type AnalyticsOverviewResponse,
  type AnalyticsRagResponse,
  type AnalyticsRangePreset,
  type AnalyticsSourceCoverage,
  type AnalyticsTimeWindow,
  type AnalyticsTrendPoint,
  type AnalyticsTrendsResponse,
  type AnalyticsUsageCostBucket,
  type AnalyticsUsageCostResponse,
  type AnalyticsWorkflowItem,
  type AnalyticsWorkflowNodePerf,
  type AnalyticsWorkflowsResponse,
  type PlatformRole,
  type UsageRecordDto,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { ServiceUnavailableError } from '../../lib/errors.js';
import type { AgentAuditService } from '../agents/audit.js';
import type { AgentEngineBundle } from '../agents/index.js';
import type { EvaluationEngineBundle } from '../evaluations/index.js';
import type { KnowledgeEngineBundle } from '../knowledge/index.js';
import type { MarketplaceEngineBundle } from '../marketplace/index.js';
import type { McpEngineBundle } from '../mcp/index.js';
import type { RagEngineBundle } from '../rag/index.js';
import type { UsageTrackerService } from '../usage/usageTracker.js';
import type { WorkflowEngineBundle } from '../workflows/index.js';
import {
  average,
  buildEmptyBuckets,
  durationMsBetween,
  hashOperatorId,
  inWindow,
  nullableMetric,
  percentile,
  resolveTimeWindow,
  roundMetric,
  utcBucketKey,
} from './stats.js';

export interface AnalyticsActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId?: string | null;
}

export interface AnalyticsCommonFilter {
  preset?: AnalyticsRangePreset;
  from?: string;
  to?: string;
  agentId?: string;
  workflowId?: string;
  workflowVersionId?: string;
  status?: string;
  datasetId?: string;
  kbId?: string;
  templateId?: string;
  limit?: number;
  offset?: number;
}

const MAX_SCAN_LIMIT = 500;
const WORKFLOW_SUCCEEDED = new Set(['completed']);
const WORKFLOW_FAILED = new Set(['failed', 'timeout']);
const WORKFLOW_CANCELLED = new Set(['cancelled']);
const WORKFLOW_PENDING = new Set(['queued', 'running', 'awaiting_approval']);

const AGENT_SUCCEEDED = new Set(['completed']);
const AGENT_FAILED = new Set(['failed', 'budget_exceeded', 'timeout']);
const AGENT_CANCELLED = new Set(['cancelled']);
const AGENT_PENDING = new Set(['queued', 'planning', 'running', 'waiting_approval', 'awaiting_approval']);

const METRIC_DEFINITIONS: AnalyticsMetricDefinition[] = [
  {
    key: 'workflowSuccessRate',
    domain: 'workflows',
    label: 'Workflow Success Rate',
    description: 'Share of terminal workflow runs that completed successfully.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'succeeded / (succeeded + failed + cancelled)',
  },
  {
    key: 'agentSuccessRate',
    domain: 'agents',
    label: 'Agent Success Rate',
    description: 'Share of terminal agent runs that completed successfully.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'succeeded / (succeeded + failed + cancelled)',
  },
  {
    key: 'p50DurationMs',
    domain: 'executions',
    label: 'Median Execution Duration (p50)',
    description: '50th percentile elapsed time across completed executions with valid timestamps.',
    unit: 'ms',
    nullableWhenMissing: true,
    formula: 'nearest_rank_percentile(durations, 50)',
  },
  {
    key: 'p95DurationMs',
    domain: 'executions',
    label: 'Tail Execution Duration (p95)',
    description: '95th percentile elapsed time across completed executions with valid timestamps.',
    unit: 'ms',
    nullableWhenMissing: true,
    formula: 'nearest_rank_percentile(durations, 95)',
  },
  {
    key: 'combinedTrustedCostUsd',
    domain: 'usage_cost',
    label: 'Combined Trusted Cost (USD)',
    description: 'Sum of provider-reported and verified-registry estimated costs without double counting.',
    unit: 'usd',
    nullableWhenMissing: true,
    formula: 'sum(providerReported) + sum(registryEstimate) excluding unpriced calls',
  },
  {
    key: 'recallAtK',
    domain: 'evaluations',
    label: 'Recall@K',
    description: 'Average deterministic retrieval recall across completed evaluation runs.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'mean(run.summaryMetrics.deterministic.recallAtK)',
  },
  {
    key: 'mrr',
    domain: 'evaluations',
    label: 'MRR',
    description: 'Average Mean Reciprocal Rank across completed evaluation runs.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'mean(run.summaryMetrics.deterministic.mrr)',
  },
  {
    key: 'ndcgAtK',
    domain: 'evaluations',
    label: 'NDCG@K',
    description: 'Average Normalized Discounted Cumulative Gain across completed evaluation runs.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'mean(run.summaryMetrics.deterministic.ndcgAtK)',
  },
  {
    key: 'insufficientEvidenceRate',
    domain: 'rag',
    label: 'Insufficient Evidence Rate',
    description: 'Share of RAG queries flagged with insufficient grounded evidence.',
    unit: 'ratio_0_1',
    nullableWhenMissing: true,
    formula: 'insufficientCount / ragQueriesTotal',
  },
  {
    key: 'avgDecisionDurationMs',
    domain: 'hitl',
    label: 'Average Approval Decision Duration',
    description: 'Mean elapsed time between approval creation and human decision.',
    unit: 'ms',
    nullableWhenMissing: true,
    formula: 'mean(decidedAt - createdAt)',
  },
];

function paginateSlice<T>(items: T[], limit?: number, offset?: number) {
  const safeLimit = Math.min(Math.max(1, limit ?? 50), 200);
  const safeOffset = Math.max(0, offset ?? 0);
  const sliced = items.slice(safeOffset, safeOffset + safeLimit);
  return {
    items: sliced,
    page: {
      total: items.length,
      limit: safeLimit,
      offset: safeOffset,
      hasMore: safeOffset + safeLimit < items.length,
    },
  };
}

function durationBucket(ms: number): string {
  if (ms < 500) return '<500ms';
  if (ms < 2_000) return '0.5s-2s';
  if (ms < 10_000) return '2s-10s';
  if (ms < 60_000) return '10s-60s';
  return '>60s';
}

export class EnterpriseAnalyticsService {
  private readonly dbManager: DatabaseManager | null;
  private readonly agentEngine: AgentEngineBundle;
  private readonly workflowEngine: WorkflowEngineBundle;
  private readonly evalEngine: EvaluationEngineBundle;
  private readonly knowledgeEngine: KnowledgeEngineBundle;
  private readonly ragEngine: RagEngineBundle;
  private readonly marketplaceEngine: MarketplaceEngineBundle;
  private readonly mcpEngine: McpEngineBundle;
  private readonly usageTracker: UsageTrackerService;
  private readonly auditService: AgentAuditService;
  private readonly strictMode: boolean;

  constructor(deps: {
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
  }) {
    this.dbManager = deps.dbManager;
    this.agentEngine = deps.agentEngine;
    this.workflowEngine = deps.workflowEngine;
    this.evalEngine = deps.evalEngine;
    this.knowledgeEngine = deps.knowledgeEngine;
    this.ragEngine = deps.ragEngine;
    this.marketplaceEngine = deps.marketplaceEngine;
    this.mcpEngine = deps.mcpEngine;
    this.usageTracker = deps.usageTracker;
    this.auditService = deps.auditService;
    this.strictMode = deps.strictMode;
  }

  public getBackendMode(): 'postgres' | 'dev_memory_simulation' {
    return this.dbManager?.isConfigured() ? 'postgres' : 'dev_memory_simulation';
  }

  private assertReady(): void {
    if (this.strictMode && !this.dbManager?.isConfigured()) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for Enterprise Analytics in staging/production (fail-closed)'
      );
    }
  }

  private async auditAccess(
    actor: AnalyticsActorContext,
    endpoint: string,
    window: AnalyticsTimeWindow
  ): Promise<void> {
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'analytics.read',
      resourceType: 'analytics',
      resourceId: endpoint,
      outcome: 'allowed',
      requestId: actor.requestId ?? null,
      details: {
        preset: window.preset,
        from: window.from,
        to: window.to,
        timezone: window.timezone,
      },
    });
  }

  private async fetchUsageEventsInWindow(
    tenantId: string,
    window: AnalyticsTimeWindow
  ): Promise<UsageRecordDto[]> {
    const result = await this.usageTracker.listEventsInWindow({
      tenantId,
      fromIso: window.from,
      toIso: window.to,
      limit: MAX_SCAN_LIMIT,
    });
    return result.events;
  }

  private async fetchTenantWorkflowRuns(
    tenantId: string,
    window: AnalyticsTimeWindow,
    filter: AnalyticsCommonFilter
  ) {
    const wfPage = await this.workflowEngine.store.listWorkflows({
      tenantId,
      includeArchived: true,
      limit: 100,
    });
    const workflows = filter.workflowId
      ? wfPage.data.filter((w) => w.id === filter.workflowId)
      : wfPage.data;

    const runsByWf = await Promise.all(
      workflows.map((wf) =>
        this.workflowEngine.store.listRuns({
          tenantId,
          workflowId: wf.id,
          limit: 100,
        })
      )
    );
    const runs = runsByWf
      .flatMap((p) => p.data)
      .filter((r) => inWindow(r.createdAt, window))
      .filter((r) => !filter.workflowVersionId || r.workflowVersionId === filter.workflowVersionId)
      .filter((r) => !filter.status || r.status === filter.status);

    return { workflows: wfPage.data, runs };
  }

  private async fetchTenantKnowledgeSnapshot(
    tenantId: string,
    window: AnalyticsTimeWindow,
    kbIdFilter?: string
  ) {
    const bases = await this.knowledgeEngine.store.listBases(tenantId, true);
    const targetBases = kbIdFilter ? bases.filter((b) => b.id === kbIdFilter) : bases;
    const docsPerBase = await Promise.all(
      targetBases.map((b) =>
        this.knowledgeEngine.store.listDocuments({
          tenantId,
          kbId: b.id,
          includeArchived: true,
        })
      )
    );
    const documents = docsPerBase.flat();
    const allJobs = await this.knowledgeEngine.store.listJobs({
      tenantId,
      kbId: kbIdFilter,
    });
    const jobsInWindow = allJobs.filter((j) => inWindow(j.createdAt, window));
    return { bases, targetBases, documents, jobsInWindow, totalJobs: allJobs.length };
  }

  private async fetchTenantApprovals(tenantId: string, window: AnalyticsTimeWindow) {
    const [agentApprovals, mcpApprovals] = await Promise.all([
      this.agentEngine.approvals.listApprovals({ tenantId, limit: 200 }),
      this.mcpEngine.permissions.listApprovals({ tenantId, limit: 200 }),
    ]);

    const normalized = [
      ...agentApprovals.map((a) => ({
        id: a.id,
        status: a.status as string,
        createdAt: a.createdAt,
        decidedAt: a.decidedAt ?? null,
        expiresAt: a.expiresAt ?? null,
        decidedByUserId: a.decidedByUserId ?? null,
        source: 'agent_or_workflow',
      })),
      ...mcpApprovals.map((m) => ({
        id: m.id,
        status: m.status as string,
        createdAt: m.createdAt,
        decidedAt: m.decidedAt ?? null,
        expiresAt: m.expiresAt ?? null,
        decidedByUserId: m.decidedByUserId ?? null,
        source: 'mcp',
      })),
    ];

    return {
      all: normalized,
      inWindow: normalized.filter((a) => inWindow(a.createdAt, window)),
    };
  }

  private async fetchRagLogsInWindow(
    tenantId: string,
    window: AnalyticsTimeWindow,
    kbIdFilter?: string
  ) {
    const page = await this.ragEngine.telemetry.listLogs({
      tenantId,
      from: new Date(window.from),
      to: new Date(window.to),
      limit: 100,
    });
    const logs = kbIdFilter
      ? page.data.filter((l) => l.kbIds.includes(kbIdFilter))
      : page.data;
    return logs;
  }

  private computeUsageCostTotals(
    usageEvents: UsageRecordDto[],
    agentLedger: Array<{
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number | null;
      actualCostUsd: number | null;
      costSource: 'provider_reported' | 'registry_estimate' | 'unavailable';
    }>
  ) {
    let providerReported = 0;
    let providerReportedCount = 0;
    let registryEstimate = 0;
    let registryEstimateCount = 0;
    let unpricedCalls = 0;
    let totalTokens = 0;
    let tokenSampleCount = 0;
    let fallbackCount = 0;

    for (const ev of usageEvents) {
      if (ev.switchedViaFallback) fallbackCount += 1;
      const evTokens = (ev.inputTokens ?? 0) + (ev.outputTokens ?? 0);
      if (ev.inputTokens !== null || ev.outputTokens !== null) {
        totalTokens += evTokens;
        tokenSampleCount += 1;
      }
      if (ev.actualCostUsd !== null) {
        providerReported += ev.actualCostUsd;
        providerReportedCount += 1;
      } else if (ev.estimatedCostUsd !== null && ev.costSource === 'registry_estimate') {
        registryEstimate += ev.estimatedCostUsd;
        registryEstimateCount += 1;
      } else {
        unpricedCalls += 1;
      }
    }

    for (const entry of agentLedger) {
      totalTokens += entry.inputTokens + entry.outputTokens;
      tokenSampleCount += 1;
      if (entry.actualCostUsd !== null) {
        providerReported += entry.actualCostUsd;
        providerReportedCount += 1;
      } else if (entry.estimatedCostUsd !== null && entry.costSource === 'registry_estimate') {
        registryEstimate += entry.estimatedCostUsd;
        registryEstimateCount += 1;
      } else {
        unpricedCalls += 1;
      }
    }

    const totalCalls = usageEvents.length + agentLedger.length;
    const trustedCount = providerReportedCount + registryEstimateCount;
    const costTrustStatus: 'trusted' | 'partial' | 'unavailable' =
      trustedCount === 0 ? 'unavailable' : unpricedCalls > 0 ? 'partial' : 'trusted';

    return {
      totalCalls,
      providerReported: providerReportedCount > 0 ? roundMetric(providerReported, 6) : null,
      providerReportedCount,
      registryEstimate: registryEstimateCount > 0 ? roundMetric(registryEstimate, 6) : null,
      registryEstimateCount,
      combinedTrusted:
        trustedCount > 0 ? roundMetric(providerReported + registryEstimate, 6) : null,
      trustedCount,
      unpricedCalls,
      totalTokens: tokenSampleCount > 0 ? totalTokens : null,
      tokenSampleCount,
      fallbackCount,
      costTrustStatus,
    };
  }

  public async getOverview(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsOverviewResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'overview', window);

    const [
      agentDefs,
      agentRunsAll,
      agentLedgerAll,
      usageEvents,
      wfSnapshot,
      evalRunsPage,
      kbSnapshot,
      ragLogs,
      approvals,
      mktTemplatesPage,
      mktInstallsPage,
      mktHistoryPage,
    ] = await Promise.all([
      this.agentEngine.registry.listDefinitions(actor.tenantId),
      this.agentEngine.checkpoints.listRuns(actor.tenantId, 200),
      this.agentEngine.budgetManager.listUsage(actor.tenantId, 200),
      this.fetchUsageEventsInWindow(actor.tenantId, window),
      this.fetchTenantWorkflowRuns(actor.tenantId, window, filter),
      this.evalEngine.store.listRuns(actor.tenantId, {
        datasetId: filter.datasetId,
        limit: 100,
      }),
      this.fetchTenantKnowledgeSnapshot(actor.tenantId, window, filter.kbId),
      this.fetchRagLogsInWindow(actor.tenantId, window, filter.kbId),
      this.fetchTenantApprovals(actor.tenantId, window),
      this.marketplaceEngine.store.listTemplates({ tenantId: actor.tenantId, limit: 100 }),
      this.marketplaceEngine.store.listInstallations({ tenantId: actor.tenantId, limit: 100 }),
      this.marketplaceEngine.store.listHistory({ tenantId: actor.tenantId, limit: 100 }),
    ]);

    const agentRuns = agentRunsAll
      .filter((r) => inWindow(r.createdAt, window))
      .filter((r) => !filter.agentId || r.agentDefinitionId === filter.agentId)
      .filter((r) => !filter.status || r.status === filter.status);
    const agentLedger = agentLedgerAll.filter((l) => inWindow(l.createdAt, window));
    const wfRuns = wfSnapshot.runs;

    const wfSucceeded = wfRuns.filter((r) => WORKFLOW_SUCCEEDED.has(r.status)).length;
    const wfFailed = wfRuns.filter((r) => WORKFLOW_FAILED.has(r.status)).length;
    const wfCancelled = wfRuns.filter((r) => WORKFLOW_CANCELLED.has(r.status)).length;
    const wfPending = wfRuns.filter((r) => WORKFLOW_PENDING.has(r.status)).length;
    const wfTerminal = wfSucceeded + wfFailed + wfCancelled;

    const agSucceeded = agentRuns.filter((r) => AGENT_SUCCEEDED.has(r.status)).length;
    const agFailed = agentRuns.filter((r) => AGENT_FAILED.has(r.status)).length;
    const agCancelled = agentRuns.filter((r) => AGENT_CANCELLED.has(r.status)).length;
    const agPending = agentRuns.filter((r) => AGENT_PENDING.has(r.status)).length;
    const agTerminal = agSucceeded + agFailed + agCancelled;

    const durations = [
      ...wfRuns.map((r) => durationMsBetween(r.startedAt, r.completedAt)),
      ...agentRuns.map((r) => durationMsBetween(r.startedAt, r.finishedAt)),
    ].filter((d): d is number => d !== null);

    const costTotals = this.computeUsageCostTotals(usageEvents, agentLedger);

    const completedEvals = evalRunsPage.data
      .filter((r) => inWindow(r.createdAt, window) && r.status === 'completed' && r.summaryMetricsJson)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latestEval = completedEvals[0]?.summaryMetricsJson?.deterministic ?? null;

    const ragLatencies = ragLogs.map((l) => l.totalLatencyMs).filter((n) => Number.isFinite(n));
    const insufficientCount = ragLogs.filter((l) => l.insufficientEvidence).length;
    const degradedCount = ragLogs.filter((l) => l.degradedMode === 'lexical_only').length;

    const mktEvents = mktHistoryPage.data
      .filter((e) => inWindow(e.createdAt, window))
      .filter((e) => !filter.templateId || e.templateId === filter.templateId);
    const importsCount = mktEvents.filter((e) => e.eventType === 'import' && e.outcome === 'allowed').length;
    const exportsCount = mktEvents.filter((e) => e.eventType === 'export' && e.outcome === 'allowed').length;
    const validationFailuresCount = mktEvents.filter(
      (e) => (e.eventType === 'validate' || e.eventType === 'import') && e.outcome === 'denied'
    ).length;

    const pendingApprovals = approvals.all.filter((a) => a.status === 'pending').length;
    const ingSucceeded = kbSnapshot.jobsInWindow.filter((j) => j.status === 'completed').length;
    const ingFailed = kbSnapshot.jobsInWindow.filter((j) => j.status === 'failed').length;

    const sourceCoverage: AnalyticsSourceCoverage[] = [
      { source: 'workflows', availability: wfRuns.length > 0 ? 'available' : 'unavailable', recordCount: wfRuns.length },
      { source: 'agents', availability: agentRuns.length > 0 ? 'available' : 'unavailable', recordCount: agentRuns.length },
      { source: 'usage_cost', availability: costTotals.costTrustStatus === 'unavailable' ? 'unavailable' : costTotals.costTrustStatus === 'partial' ? 'partial' : 'available', recordCount: costTotals.totalCalls },
      { source: 'evaluations', availability: completedEvals.length > 0 ? 'available' : 'unavailable', recordCount: completedEvals.length },
      { source: 'rag', availability: ragLogs.length > 0 ? 'available' : 'unavailable', recordCount: ragLogs.length },
      { source: 'knowledge', availability: kbSnapshot.documents.length > 0 ? 'available' : 'unavailable', recordCount: kbSnapshot.documents.length },
      { source: 'hitl', availability: approvals.all.length > 0 ? 'available' : 'unavailable', recordCount: approvals.all.length },
      { source: 'marketplace', availability: mktEvents.length > 0 ? 'available' : 'unavailable', recordCount: mktEvents.length },
    ];

    return {
      window,
      backendMode: this.getBackendMode(),
      totals: {
        agentsCount: agentDefs.length,
        workflowsCount: wfSnapshot.workflows.length,
        workflowRunsTotal: wfRuns.length,
        agentRunsTotal: agentRuns.length,
        executionsTotal: wfRuns.length + agentRuns.length,
        succeededExecutions: wfSucceeded + agSucceeded,
        failedExecutions: wfFailed + agFailed,
        cancelledExecutions: wfCancelled + agCancelled,
        pendingExecutions: wfPending + agPending,
        pendingApprovals,
        knowledgeDocumentsTotal: kbSnapshot.documents.length,
        marketplaceImports: importsCount,
        marketplaceExports: exportsCount,
      },
      rates: {
        workflowSuccessRate: nullableMetric(
          wfTerminal > 0 ? roundMetric(wfSucceeded / wfTerminal, 4) : null,
          wfTerminal
        ),
        agentSuccessRate: nullableMetric(
          agTerminal > 0 ? roundMetric(agSucceeded / agTerminal, 4) : null,
          agTerminal
        ),
      },
      duration: {
        avgDurationMs: nullableMetric(average(durations), durations.length),
        p50DurationMs: nullableMetric(percentile(durations, 50), durations.length),
        p95DurationMs: nullableMetric(percentile(durations, 95), durations.length),
      },
      usage: {
        totalTokens: nullableMetric(costTotals.totalTokens, costTotals.tokenSampleCount),
        estimatedCostUsd: nullableMetric(costTotals.combinedTrusted, costTotals.trustedCount, {
          partial: costTotals.costTrustStatus === 'partial',
          unavailableReason: 'No verified provider-reported or registry-estimated pricing available',
        }),
        providerReportedCostUsd: nullableMetric(costTotals.providerReported, costTotals.providerReportedCount),
        registryEstimatedCostUsd: nullableMetric(costTotals.registryEstimate, costTotals.registryEstimateCount),
        unpricedCalls: costTotals.unpricedCalls,
        costTrustStatus: costTotals.costTrustStatus,
      },
      knowledge: {
        basesCount: kbSnapshot.bases.length,
        documentsCount: kbSnapshot.documents.length,
        ingestionSucceeded: ingSucceeded,
        ingestionFailed: ingFailed,
      },
      rag: {
        queriesTotal: ragLogs.length,
        avgLatencyMs: nullableMetric(average(ragLatencies), ragLatencies.length),
        insufficientEvidenceRate: nullableMetric(
          ragLogs.length > 0 ? roundMetric(insufficientCount / ragLogs.length, 4) : null,
          ragLogs.length
        ),
        degradedModeRate: nullableMetric(
          ragLogs.length > 0 ? roundMetric(degradedCount / ragLogs.length, 4) : null,
          ragLogs.length
        ),
      },
      evaluations: {
        runsTotal: evalRunsPage.data.filter((r) => inWindow(r.createdAt, window)).length,
        latestRecallAtK: nullableMetric(latestEval?.recallAtK ?? null, completedEvals.length),
        latestMrr: nullableMetric(latestEval?.mrr ?? null, completedEvals.length),
        latestNdcgAtK: nullableMetric(latestEval?.ndcgAtK ?? null, completedEvals.length),
      },
      marketplace: {
        templatesCount: mktTemplatesPage.data.length,
        installationsCount: mktInstallsPage.data.length,
        importsCount,
        exportsCount,
        validationFailuresCount,
      },
      sourceCoverage,
    };
  }

  public async getTrends(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsTrendsResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'trends', window);

    const includesCost = actor.role !== 'OPERATOR';
    const [wfSnapshot, agentRunsAll, ragLogs, approvals, mktHistory, agentLedgerAll, usageEvents] =
      await Promise.all([
        this.fetchTenantWorkflowRuns(actor.tenantId, window, filter),
        this.agentEngine.checkpoints.listRuns(actor.tenantId, 200),
        this.fetchRagLogsInWindow(actor.tenantId, window, filter.kbId),
        this.fetchTenantApprovals(actor.tenantId, window),
        this.marketplaceEngine.store.listHistory({ tenantId: actor.tenantId, limit: 100 }),
        includesCost ? this.agentEngine.budgetManager.listUsage(actor.tenantId, 200) : Promise.resolve([]),
        includesCost ? this.fetchUsageEventsInWindow(actor.tenantId, window) : Promise.resolve([]),
      ]);

    const bucketMap = new Map<string, AnalyticsTrendPoint>();
    for (const key of buildEmptyBuckets(window)) {
      bucketMap.set(key, {
        bucketUtc: key,
        workflowRunsTotal: 0,
        workflowSucceeded: 0,
        workflowFailed: 0,
        workflowCancelled: 0,
        workflowPending: 0,
        agentRunsTotal: 0,
        agentSucceeded: 0,
        agentFailed: 0,
        ragQueriesTotal: 0,
        hitlDecisionsTotal: 0,
        marketplaceEventsTotal: 0,
        ...(includesCost ? { estimatedCostUsd: null } : {}),
      });
    }

    const ensureBucket = (iso: string): AnalyticsTrendPoint => {
      const k = utcBucketKey(iso, window.bucketGranularity);
      let pt = bucketMap.get(k);
      if (!pt) {
        pt = {
          bucketUtc: k,
          workflowRunsTotal: 0,
          workflowSucceeded: 0,
          workflowFailed: 0,
          workflowCancelled: 0,
          workflowPending: 0,
          agentRunsTotal: 0,
          agentSucceeded: 0,
          agentFailed: 0,
          ragQueriesTotal: 0,
          hitlDecisionsTotal: 0,
          marketplaceEventsTotal: 0,
          ...(includesCost ? { estimatedCostUsd: null } : {}),
        };
        bucketMap.set(k, pt);
      }
      return pt;
    };

    for (const r of wfSnapshot.runs) {
      const pt = ensureBucket(r.createdAt);
      pt.workflowRunsTotal += 1;
      if (WORKFLOW_SUCCEEDED.has(r.status)) pt.workflowSucceeded += 1;
      else if (WORKFLOW_FAILED.has(r.status)) pt.workflowFailed += 1;
      else if (WORKFLOW_CANCELLED.has(r.status)) pt.workflowCancelled += 1;
      else pt.workflowPending += 1;
    }

    const agentRuns = agentRunsAll.filter((r) => inWindow(r.createdAt, window));
    for (const r of agentRuns) {
      const pt = ensureBucket(r.createdAt);
      pt.agentRunsTotal += 1;
      if (AGENT_SUCCEEDED.has(r.status)) pt.agentSucceeded += 1;
      else if (AGENT_FAILED.has(r.status)) pt.agentFailed += 1;
    }

    for (const l of ragLogs) {
      ensureBucket(l.createdAt).ragQueriesTotal += 1;
    }
    for (const a of approvals.all) {
      if (a.decidedAt && inWindow(a.decidedAt, window)) {
        ensureBucket(a.decidedAt).hitlDecisionsTotal += 1;
      }
    }
    for (const m of mktHistory.data.filter((e) => inWindow(e.createdAt, window))) {
      ensureBucket(m.createdAt).marketplaceEventsTotal += 1;
    }

    if (includesCost) {
      for (const l of agentLedgerAll.filter((x) => inWindow(x.createdAt, window))) {
        const val = l.actualCostUsd ?? (l.costSource === 'registry_estimate' ? l.estimatedCostUsd : null);
        if (val !== null) {
          const pt = ensureBucket(l.createdAt);
          pt.estimatedCostUsd = roundMetric((pt.estimatedCostUsd ?? 0) + val, 6);
        }
      }
      for (const u of usageEvents) {
        const val = u.actualCostUsd ?? (u.costSource === 'registry_estimate' ? u.estimatedCostUsd : null);
        if (val !== null) {
          const pt = ensureBucket(u.createdAt);
          pt.estimatedCostUsd = roundMetric((pt.estimatedCostUsd ?? 0) + val, 6);
        }
      }
    }

    const series = Array.from(bucketMap.values()).sort((a, b) => a.bucketUtc.localeCompare(b.bucketUtc));

    return {
      window,
      backendMode: this.getBackendMode(),
      includesCost,
      series,
      sourceCoverage: [
        { source: 'workflows', availability: wfSnapshot.runs.length > 0 ? 'available' : 'unavailable', recordCount: wfSnapshot.runs.length },
        { source: 'agents', availability: agentRuns.length > 0 ? 'available' : 'unavailable', recordCount: agentRuns.length },
        { source: 'rag', availability: ragLogs.length > 0 ? 'available' : 'unavailable', recordCount: ragLogs.length },
      ],
    };
  }

  public async getWorkflowAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsWorkflowsResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'workflows', window);

    const { workflows, runs } = await this.fetchTenantWorkflowRuns(actor.tenantId, window, filter);
    const wfMap = new Map(workflows.map((w) => [w.id, w]));

    const allDurations: number[] = [];
    const failureCounts = new Map<string, number>();
    const durationDist = new Map<string, number>([
      ['<500ms', 0],
      ['0.5s-2s', 0],
      ['2s-10s', 0],
      ['10s-60s', 0],
      ['>60s', 0],
    ]);

    const perWorkflow = new Map<string, {
      workflowId: string;
      slug: string;
      name: string;
      versionNumber: number | null;
      runsTotal: number;
      succeeded: number;
      failed: number;
      cancelled: number;
      pending: number;
      durations: number[];
      retriesTotal: number;
    }>();

    // Fetch node runs for up to 100 runs to keep bounded read performance
    const nodeRunsNested = await Promise.all(
      runs.slice(0, 100).map((r) => this.workflowEngine.store.listNodeRuns(actor.tenantId, r.id))
    );
    const nodePerfMap = new Map<string, {
      nodeType: string;
      nodeId: string;
      executionsTotal: number;
      failedCount: number;
      latencies: number[];
      retryCount: number;
    }>();
    let totalRetries = 0;
    const retriesByRun = new Map<string, number>();

    for (const nr of nodeRunsNested.flat()) {
      const retriesForNode = nr.attempt > 1 ? 1 : 0;
      if (retriesForNode > 0) {
        totalRetries += 1;
        retriesByRun.set(nr.workflowRunId, (retriesByRun.get(nr.workflowRunId) ?? 0) + 1);
      }
      const key = `${nr.nodeType}::${nr.nodeId}`;
      let entry = nodePerfMap.get(key);
      if (!entry) {
        entry = {
          nodeType: nr.nodeType,
          nodeId: nr.nodeId,
          executionsTotal: 0,
          failedCount: 0,
          latencies: [],
          retryCount: 0,
        };
        nodePerfMap.set(key, entry);
      }
      entry.executionsTotal += 1;
      if (nr.status === 'failed' || nr.status === 'timeout') entry.failedCount += 1;
      if (nr.latencyMs !== null && Number.isFinite(nr.latencyMs)) entry.latencies.push(nr.latencyMs);
      entry.retryCount += retriesForNode;
    }

    let succeeded = 0;
    let failed = 0;
    let cancelled = 0;
    let pending = 0;

    for (const r of runs) {
      const wf = wfMap.get(r.workflowId);
      const groupKey = `${r.workflowId}::${r.workflowVersionNumber}`;
      let g = perWorkflow.get(groupKey);
      if (!g) {
        g = {
          workflowId: r.workflowId,
          slug: wf?.slug ?? 'unknown',
          name: wf?.name ?? 'Unknown Workflow',
          versionNumber: r.workflowVersionNumber,
          runsTotal: 0,
          succeeded: 0,
          failed: 0,
          cancelled: 0,
          pending: 0,
          durations: [],
          retriesTotal: 0,
        };
        perWorkflow.set(groupKey, g);
      }
      g.runsTotal += 1;
      g.retriesTotal += retriesByRun.get(r.id) ?? 0;

      if (WORKFLOW_SUCCEEDED.has(r.status)) {
        succeeded += 1;
        g.succeeded += 1;
      } else if (WORKFLOW_FAILED.has(r.status)) {
        failed += 1;
        g.failed += 1;
        const code = r.errorCode ?? 'WORKFLOW_FAILED';
        failureCounts.set(code, (failureCounts.get(code) ?? 0) + 1);
      } else if (WORKFLOW_CANCELLED.has(r.status)) {
        cancelled += 1;
        g.cancelled += 1;
      } else {
        pending += 1;
        g.pending += 1;
      }

      const dur = durationMsBetween(r.startedAt, r.completedAt);
      if (dur !== null) {
        allDurations.push(dur);
        g.durations.push(dur);
        const bk = durationBucket(dur);
        durationDist.set(bk, (durationDist.get(bk) ?? 0) + 1);
      }
    }

    const byWorkflowAll: AnalyticsWorkflowItem[] = Array.from(perWorkflow.values())
      .map((g) => {
        const term = g.succeeded + g.failed + g.cancelled;
        return {
          workflowId: g.workflowId,
          slug: g.slug,
          name: g.name,
          versionNumber: g.versionNumber,
          runsTotal: g.runsTotal,
          succeeded: g.succeeded,
          failed: g.failed,
          cancelled: g.cancelled,
          pending: g.pending,
          successRate: term > 0 ? roundMetric(g.succeeded / term, 4) : null,
          avgDurationMs: average(g.durations),
          p50DurationMs: percentile(g.durations, 50),
          p95DurationMs: percentile(g.durations, 95),
          retriesTotal: g.retriesTotal,
        };
      })
      .sort((a, b) => b.runsTotal - a.runsTotal);

    const paged = paginateSlice(byWorkflowAll, filter.limit, filter.offset);
    const terminal = succeeded + failed + cancelled;

    const nodePerformance: AnalyticsWorkflowNodePerf[] = Array.from(nodePerfMap.values())
      .map((n) => ({
        nodeType: n.nodeType,
        nodeId: n.nodeId,
        executionsTotal: n.executionsTotal,
        failedCount: n.failedCount,
        avgLatencyMs: average(n.latencies),
        retryCount: n.retryCount,
      }))
      .sort((a, b) => b.executionsTotal - a.executionsTotal)
      .slice(0, 50);

    return {
      window,
      backendMode: this.getBackendMode(),
      summary: {
        workflowsTotal: workflows.length,
        runsTotal: runs.length,
        succeeded,
        failed,
        cancelled,
        pending,
        successRate: nullableMetric(terminal > 0 ? roundMetric(succeeded / terminal, 4) : null, terminal),
        avgDurationMs: nullableMetric(average(allDurations), allDurations.length),
        p50DurationMs: nullableMetric(percentile(allDurations, 50), allDurations.length),
        p95DurationMs: nullableMetric(percentile(allDurations, 95), allDurations.length),
        retriesTotal: totalRetries,
        cancellationsTotal: cancelled,
      },
      byWorkflow: paged.items,
      nodePerformance,
      failureCategories: Array.from(failureCounts.entries())
        .map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count),
      durationDistribution: Array.from(durationDist.entries()).map(([bucketLabel, count]) => ({
        bucketLabel,
        count,
      })),
      page: paged.page,
      sourceCoverage: [
        { source: 'workflow_runs', availability: runs.length > 0 ? 'available' : 'unavailable', recordCount: runs.length },
        { source: 'workflow_node_runs', availability: nodePerformance.length > 0 ? 'available' : 'unavailable', recordCount: nodeRunsNested.flat().length },
      ],
    };
  }

  public async getAgentAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsAgentsResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'agents', window);

    const [defs, allRuns] = await Promise.all([
      this.agentEngine.registry.listDefinitions(actor.tenantId),
      this.agentEngine.checkpoints.listRuns(actor.tenantId, 200),
    ]);
    const defMap = new Map(defs.map((d) => [d.id, d]));

    const runs = allRuns
      .filter((r) => inWindow(r.createdAt, window))
      .filter((r) => !filter.agentId || r.agentDefinitionId === filter.agentId)
      .filter((r) => !filter.status || r.status === filter.status);

    let succeeded = 0;
    let failed = 0;
    let cancelled = 0;
    let pending = 0;
    let totalTokens = 0;
    let tokenCount = 0;
    let totalCost = 0;
    let costCount = 0;
    const allDurations: number[] = [];

    const byAgentMap = new Map<string, {
      id: string;
      slug: string;
      name: string;
      runsTotal: number;
      succeeded: number;
      failed: number;
      cancelled: number;
      pending: number;
      durations: number[];
      tokens: number;
      hasTokens: boolean;
      cost: number;
      hasCost: boolean;
    }>();

    const trendMap = new Map<string, { bucketUtc: string; runsTotal: number; succeeded: number; failed: number }>();
    for (const k of buildEmptyBuckets(window)) {
      trendMap.set(k, { bucketUtc: k, runsTotal: 0, succeeded: 0, failed: 0 });
    }

    for (const r of runs) {
      const def = r.agentDefinitionId ? defMap.get(r.agentDefinitionId) : undefined;
      const key = r.agentDefinitionId ?? `slug:${r.agentSlug}`;
      let g = byAgentMap.get(key);
      if (!g) {
        g = {
          id: r.agentDefinitionId ?? r.agentSlug,
          slug: r.agentSlug,
          name: def?.name ?? r.agentSlug,
          runsTotal: 0,
          succeeded: 0,
          failed: 0,
          cancelled: 0,
          pending: 0,
          durations: [],
          tokens: 0,
          hasTokens: false,
          cost: 0,
          hasCost: false,
        };
        byAgentMap.set(key, g);
      }
      g.runsTotal += 1;

      const bk = utcBucketKey(r.createdAt, window.bucketGranularity);
      const tPt = trendMap.get(bk) ?? { bucketUtc: bk, runsTotal: 0, succeeded: 0, failed: 0 };
      tPt.runsTotal += 1;

      if (AGENT_SUCCEEDED.has(r.status)) {
        succeeded += 1;
        g.succeeded += 1;
        tPt.succeeded += 1;
      } else if (AGENT_FAILED.has(r.status)) {
        failed += 1;
        g.failed += 1;
        tPt.failed += 1;
      } else if (AGENT_CANCELLED.has(r.status)) {
        cancelled += 1;
        g.cancelled += 1;
      } else {
        pending += 1;
        g.pending += 1;
      }
      trendMap.set(bk, tPt);

      const dur = durationMsBetween(r.startedAt, r.finishedAt);
      if (dur !== null) {
        allDurations.push(dur);
        g.durations.push(dur);
      }
      const runTokens = r.usage.totalTokens;
      if (Number.isFinite(runTokens) && runTokens > 0) {
        totalTokens += runTokens;
        tokenCount += 1;
        g.tokens += runTokens;
        g.hasTokens = true;
      }
      const runCost = r.usage.totalCostUsd;
      if (Number.isFinite(runCost) && runCost > 0) {
        totalCost += runCost;
        costCount += 1;
        g.cost += runCost;
        g.hasCost = true;
      }
    }

    const byAgentAll: AnalyticsAgentItem[] = Array.from(byAgentMap.values())
      .map((g) => {
        const term = g.succeeded + g.failed + g.cancelled;
        return {
          agentDefinitionId: g.id,
          slug: g.slug,
          name: g.name,
          runsTotal: g.runsTotal,
          succeeded: g.succeeded,
          failed: g.failed,
          cancelled: g.cancelled,
          pending: g.pending,
          successRate: term > 0 ? roundMetric(g.succeeded / term, 4) : null,
          avgDurationMs: average(g.durations),
          totalTokens: g.hasTokens ? g.tokens : null,
          estimatedCostUsd: g.hasCost ? roundMetric(g.cost, 6) : null,
        };
      })
      .sort((a, b) => b.runsTotal - a.runsTotal);

    const paged = paginateSlice(byAgentAll, filter.limit, filter.offset);
    const terminal = succeeded + failed + cancelled;

    return {
      window,
      backendMode: this.getBackendMode(),
      summary: {
        agentsTotal: defs.length,
        runsTotal: runs.length,
        succeeded,
        failed,
        cancelled,
        pending,
        successRate: nullableMetric(terminal > 0 ? roundMetric(succeeded / terminal, 4) : null, terminal),
        avgDurationMs: nullableMetric(average(allDurations), allDurations.length),
        totalTokens: nullableMetric(tokenCount > 0 ? totalTokens : null, tokenCount),
        estimatedCostUsd: nullableMetric(
          costCount > 0 ? roundMetric(totalCost, 6) : null,
          costCount,
          { unavailableReason: 'No verified agent cost data recorded in window' }
        ),
      },
      byAgent: paged.items,
      activityTrend: Array.from(trendMap.values()).sort((a, b) => a.bucketUtc.localeCompare(b.bucketUtc)),
      page: paged.page,
      sourceCoverage: [
        { source: 'agent_definitions', availability: defs.length > 0 ? 'available' : 'unavailable', recordCount: defs.length },
        { source: 'agent_runs', availability: runs.length > 0 ? 'available' : 'unavailable', recordCount: runs.length },
      ],
    };
  }

  public async getEvaluationAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsEvaluationsResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'evaluations', window);

    const [datasetsPage, runsPage] = await Promise.all([
      this.evalEngine.store.listDatasets(actor.tenantId, { limit: 100 }),
      this.evalEngine.store.listRuns(actor.tenantId, {
        datasetId: filter.datasetId,
        limit: 100,
      }),
    ]);

    const dsMap = new Map(datasetsPage.data.map((d) => [d.id, d.name]));
    const runs = runsPage.data.filter((r) => inWindow(r.createdAt, window));
    const completed = runs.filter((r) => r.status === 'completed' && r.summaryMetricsJson);
    const failed = runs.filter((r) => r.status === 'failed' || r.status === 'budget_exceeded');

    const recalls: number[] = [];
    const mrrs: number[] = [];
    const ndcgs: number[] = [];
    const groundeds: number[] = [];
    const trendBuckets = new Map<string, { recalls: number[]; mrrs: number[]; ndcgs: number[]; count: number }>();

    const summaries: AnalyticsEvaluationRunSummary[] = runs.map((r) => {
      const det = r.summaryMetricsJson?.deterministic ?? null;
      if (r.status === 'completed' && det) {
        if (det.recallAtK !== null) recalls.push(det.recallAtK);
        if (det.mrr !== null) mrrs.push(det.mrr);
        if (det.ndcgAtK !== null) ndcgs.push(det.ndcgAtK);
        if (det.groundedness !== null) groundeds.push(det.groundedness);

        const bk = utcBucketKey(r.createdAt, window.bucketGranularity);
        const tb = trendBuckets.get(bk) ?? { recalls: [], mrrs: [], ndcgs: [], count: 0 };
        tb.count += 1;
        if (det.recallAtK !== null) tb.recalls.push(det.recallAtK);
        if (det.mrr !== null) tb.mrrs.push(det.mrr);
        if (det.ndcgAtK !== null) tb.ndcgs.push(det.ndcgAtK);
        trendBuckets.set(bk, tb);
      }
      return {
        runId: r.id,
        datasetId: r.datasetId,
        datasetName: dsMap.get(r.datasetId) ?? 'Dataset',
        targetType: r.targetType,
        status: r.status,
        gateStatus: r.gateStatus,
        recallAtK: det?.recallAtK ?? null,
        mrr: det?.mrr ?? null,
        ndcgAtK: det?.ndcgAtK ?? null,
        groundedness: det?.groundedness ?? null,
        createdAt: r.createdAt,
      };
    });

    const paged = paginateSlice(summaries, filter.limit, filter.offset);

    return {
      window,
      backendMode: this.getBackendMode(),
      summary: {
        datasetsTotal: datasetsPage.data.length,
        runsTotal: runs.length,
        completedRuns: completed.length,
        failedRuns: failed.length,
        avgRecallAtK: nullableMetric(average(recalls, 4), recalls.length),
        avgMrr: nullableMetric(average(mrrs, 4), mrrs.length),
        avgNdcgAtK: nullableMetric(average(ndcgs, 4), ndcgs.length),
        avgGroundedness: nullableMetric(average(groundeds, 4), groundeds.length),
      },
      runs: paged.items,
      trends: Array.from(trendBuckets.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([bucketUtc, tb]) => ({
          bucketUtc,
          recallAtK: average(tb.recalls, 4),
          mrr: average(tb.mrrs, 4),
          ndcgAtK: average(tb.ndcgs, 4),
          runsCount: tb.count,
        })),
      page: paged.page,
      sourceCoverage: [
        { source: 'eval_datasets', availability: datasetsPage.data.length > 0 ? 'available' : 'unavailable', recordCount: datasetsPage.data.length },
        { source: 'eval_runs', availability: runs.length > 0 ? 'available' : 'unavailable', recordCount: runs.length },
      ],
    };
  }

  public async getRagAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsRagResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'rag', window);

    const [logs, kbSnapshot] = await Promise.all([
      this.fetchRagLogsInWindow(actor.tenantId, window, filter.kbId),
      this.fetchTenantKnowledgeSnapshot(actor.tenantId, window, filter.kbId),
    ]);

    const latencies = logs.map((l) => l.totalLatencyMs).filter((v) => Number.isFinite(v));
    const scores = logs.map((l) => l.topScore).filter((v): v is number => v !== null && Number.isFinite(v));
    const insufficient = logs.filter((l) => l.insufficientEvidence).length;
    const degraded = logs.filter((l) => l.degradedMode === 'lexical_only').length;
    const injections = logs.reduce((acc, l) => acc + l.injectionWarningCount, 0);
    const posFeedback = logs.filter((l) => l.feedbackRating === 1).length;
    const negFeedback = logs.filter((l) => l.feedbackRating === -1).length;

    const ragTrendMap = new Map<string, { latencies: number[]; scores: number[]; count: number; insuf: number }>();
    for (const l of logs) {
      const bk = utcBucketKey(l.createdAt, window.bucketGranularity);
      const b = ragTrendMap.get(bk) ?? { latencies: [], scores: [], count: 0, insuf: 0 };
      b.count += 1;
      if (Number.isFinite(l.totalLatencyMs)) b.latencies.push(l.totalLatencyMs);
      if (l.topScore !== null && Number.isFinite(l.topScore)) b.scores.push(l.topScore);
      if (l.insufficientEvidence) b.insuf += 1;
      ragTrendMap.set(bk, b);
    }

    const byStatusMap = new Map<string, number>();
    const bySourceMap = new Map<string, number>();
    const byBaseMap = new Map<string, { kbId: string; name: string; documentCount: number; indexedCount: number; failedCount: number }>();
    for (const b of kbSnapshot.targetBases) {
      byBaseMap.set(b.id, { kbId: b.id, name: b.name, documentCount: 0, indexedCount: 0, failedCount: 0 });
    }
    for (const d of kbSnapshot.documents) {
      byStatusMap.set(d.status, (byStatusMap.get(d.status) ?? 0) + 1);
      bySourceMap.set(d.mimeType, (bySourceMap.get(d.mimeType) ?? 0) + 1);
      const bb = d.kbId ? byBaseMap.get(d.kbId) : undefined;
      if (bb) {
        bb.documentCount += 1;
        if (d.status === 'indexed') bb.indexedCount += 1;
        if (d.status === 'failed' || d.status === 'quarantined') bb.failedCount += 1;
      }
    }

    const ingSucceeded = kbSnapshot.jobsInWindow.filter((j) => j.status === 'completed').length;
    const ingFailed = kbSnapshot.jobsInWindow.filter((j) => j.status === 'failed').length;
    const ingPending = kbSnapshot.jobsInWindow.filter((j) => j.status === 'running').length;

    return {
      window,
      backendMode: this.getBackendMode(),
      rag: {
        queriesTotal: logs.length,
        avgLatencyMs: nullableMetric(average(latencies), latencies.length),
        p50LatencyMs: nullableMetric(percentile(latencies, 50), latencies.length),
        p95LatencyMs: nullableMetric(percentile(latencies, 95), latencies.length),
        avgTopScore: nullableMetric(average(scores, 4), scores.length),
        insufficientEvidenceRate: nullableMetric(
          logs.length > 0 ? roundMetric(insufficient / logs.length, 4) : null,
          logs.length
        ),
        degradedModeRate: nullableMetric(
          logs.length > 0 ? roundMetric(degraded / logs.length, 4) : null,
          logs.length
        ),
        injectionWarningsTotal: injections,
        positiveFeedbackCount: posFeedback,
        negativeFeedbackCount: negFeedback,
        trends: Array.from(ragTrendMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([bucketUtc, b]) => ({
            bucketUtc,
            queriesTotal: b.count,
            avgLatencyMs: average(b.latencies),
            avgTopScore: average(b.scores, 4),
            insufficientCount: b.insuf,
          })),
      },
      knowledge: {
        basesCount: kbSnapshot.targetBases.length,
        documentsTotal: kbSnapshot.documents.length,
        byStatus: Array.from(byStatusMap.entries()).map(([status, count]) => ({ status, count })),
        ingestionJobsTotal: kbSnapshot.jobsInWindow.length,
        ingestionSucceeded: ingSucceeded,
        ingestionFailed: ingFailed,
        ingestionPending: ingPending,
        bySourceType: Array.from(bySourceMap.entries()).map(([sourceType, count]) => ({ sourceType, count })),
        byBase: Array.from(byBaseMap.values()),
      },
      sourceCoverage: [
        { source: 'rag_retrieval_logs', availability: logs.length > 0 ? 'available' : 'unavailable', recordCount: logs.length },
        { source: 'knowledge_documents', availability: kbSnapshot.documents.length > 0 ? 'available' : 'unavailable', recordCount: kbSnapshot.documents.length },
        { source: 'knowledge_ingestion_jobs', availability: kbSnapshot.jobsInWindow.length > 0 ? 'available' : 'unavailable', recordCount: kbSnapshot.jobsInWindow.length },
      ],
    };
  }

  public async getHitlAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsHitlResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'hitl', window);

    const approvals = await this.fetchTenantApprovals(actor.tenantId, window);
    const nowMs = Date.now();
    const pendingCount = approvals.all.filter((a) => a.status === 'pending').length;
    const overdueCount = approvals.all.filter(
      (a) => a.status === 'pending' && a.expiresAt && Date.parse(a.expiresAt) < nowMs
    ).length;

    let approved = 0;
    let rejected = 0;
    let changesRequested = 0;
    let expired = 0;
    const decisionDurations: number[] = [];
    const trendMap = new Map<string, { approved: number; rejected: number; changesRequested: number; expired: number }>();
    const opMap = new Map<string, { decisionsCount: number; approvedCount: number; rejectedCount: number }>();

    for (const a of approvals.inWindow) {
      const refTime = a.decidedAt ?? a.createdAt;
      const bk = utcBucketKey(refTime, window.bucketGranularity);
      const t = trendMap.get(bk) ?? { approved: 0, rejected: 0, changesRequested: 0, expired: 0 };

      if (a.status === 'approved') {
        approved += 1;
        t.approved += 1;
      } else if (a.status === 'rejected') {
        rejected += 1;
        t.rejected += 1;
      } else if (a.status === 'changes_requested') {
        changesRequested += 1;
        t.changesRequested += 1;
      } else if (a.status === 'expired') {
        expired += 1;
        t.expired += 1;
      }
      trendMap.set(bk, t);

      const dur = durationMsBetween(a.createdAt, a.decidedAt);
      if (dur !== null) decisionDurations.push(dur);

      if (a.decidedByUserId) {
        const hash = hashOperatorId(actor.tenantId, a.decidedByUserId);
        const op = opMap.get(hash) ?? { decisionsCount: 0, approvedCount: 0, rejectedCount: 0 };
        op.decisionsCount += 1;
        if (a.status === 'approved') op.approvedCount += 1;
        if (a.status === 'rejected') op.rejectedCount += 1;
        opMap.set(hash, op);
      }
    }

    const canSeeOperatorBreakdown = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';

    return {
      window,
      backendMode: this.getBackendMode(),
      summary: {
        pendingCount,
        approvedCount: approved,
        rejectedCount: rejected,
        changesRequestedCount: changesRequested,
        expiredCount: expired,
        overdueCount,
        avgDecisionDurationMs: nullableMetric(average(decisionDurations), decisionDurations.length),
        p50DecisionDurationMs: nullableMetric(percentile(decisionDurations, 50), decisionDurations.length),
        p95DecisionDurationMs: nullableMetric(percentile(decisionDurations, 95), decisionDurations.length),
      },
      trends: Array.from(trendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([bucketUtc, v]) => ({ bucketUtc, ...v })),
      operatorActivity: canSeeOperatorBreakdown
        ? Array.from(opMap.entries())
            .map(([operatorHash, stats]) => ({ operatorHash, ...stats }))
            .sort((a, b) => b.decisionsCount - a.decisionsCount)
        : null,
      sourceCoverage: [
        { source: 'approval_requests_and_mcp', availability: approvals.all.length > 0 ? 'available' : 'unavailable', recordCount: approvals.all.length },
      ],
    };
  }

  public async getMarketplaceAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter
  ): Promise<AnalyticsMarketplaceResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    await this.auditAccess(actor, 'marketplace', window);

    const [templatesPage, installsPage, historyPage] = await Promise.all([
      this.marketplaceEngine.store.listTemplates({ tenantId: actor.tenantId, limit: 100 }),
      this.marketplaceEngine.store.listInstallations({ tenantId: actor.tenantId, limit: 100 }),
      this.marketplaceEngine.store.listHistory({ tenantId: actor.tenantId, limit: 100 }),
    ]);

    const tplMap = new Map(templatesPage.data.map((t) => [t.id, t]));
    const events = historyPage.data
      .filter((e) => inWindow(e.createdAt, window))
      .filter((e) => !filter.templateId || e.templateId === filter.templateId);

    const importsTotal = events.filter((e) => e.eventType === 'import' && e.outcome === 'allowed').length;
    const exportsTotal = events.filter((e) => e.eventType === 'export' && e.outcome === 'allowed').length;
    const previewsTotal = events.filter((e) => e.eventType === 'preview').length;
    const validationsTotal = events.filter((e) => e.eventType === 'validate').length;
    const validationFailuresTotal = events.filter(
      (e) => (e.eventType === 'validate' || e.eventType === 'import') && e.outcome === 'denied'
    ).length;

    const topMap = new Map<string, { templateId: string; slug: string; name: string; importCount: number; installCount: number }>();
    const rejectionMap = new Map<string, number>();

    for (const e of events) {
      if (e.templateId && (e.eventType === 'import' || e.eventType === 'install') && e.outcome === 'allowed') {
        const tpl = tplMap.get(e.templateId);
        const rec = topMap.get(e.templateId) ?? {
          templateId: e.templateId,
          slug: tpl?.slug ?? String(e.summaryRedactedJson?.slug ?? 'template'),
          name: tpl?.name ?? 'Template',
          importCount: 0,
          installCount: 0,
        };
        if (e.eventType === 'import') rec.importCount += 1;
        if (e.eventType === 'install') rec.installCount += 1;
        topMap.set(e.templateId, rec);
      }

      if (e.outcome === 'denied') {
        const codes = Array.isArray(e.summaryRedactedJson?.errorCodes)
          ? (e.summaryRedactedJson.errorCodes as unknown[])
          : [];
        if (codes.length === 0) {
          const fallback = String(e.summaryRedactedJson?.reason ?? 'VALIDATION_REJECTED');
          rejectionMap.set(fallback, (rejectionMap.get(fallback) ?? 0) + 1);
        } else {
          for (const c of codes) {
            const codeStr = String(c);
            rejectionMap.set(codeStr, (rejectionMap.get(codeStr) ?? 0) + 1);
          }
        }
      }
    }

    return {
      window,
      backendMode: this.getBackendMode(),
      summary: {
        templatesTotal: templatesPage.data.length,
        installationsTotal: installsPage.data.length,
        importsTotal,
        exportsTotal,
        previewsTotal,
        validationsTotal,
        validationFailuresTotal,
      },
      topImportedTemplates: Array.from(topMap.values())
        .sort((a, b) => b.importCount + b.installCount - (a.importCount + a.installCount))
        .slice(0, 10),
      securityRejectionsByCategory: Array.from(rejectionMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
      sourceCoverage: [
        { source: 'marketplace_templates', availability: templatesPage.data.length > 0 ? 'available' : 'unavailable', recordCount: templatesPage.data.length },
        { source: 'marketplace_package_events', availability: events.length > 0 ? 'available' : 'unavailable', recordCount: events.length },
      ],
    };
  }

  public async getUsageCostAnalytics(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter & { groupBy?: AnalyticsCostGroupBy }
  ): Promise<AnalyticsUsageCostResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    const groupBy: AnalyticsCostGroupBy = filter.groupBy ?? 'provider';
    await this.auditAccess(actor, 'usage-cost', window);

    const [usageEvents, agentLedgerAll] = await Promise.all([
      this.fetchUsageEventsInWindow(actor.tenantId, window),
      this.agentEngine.budgetManager.listUsage(actor.tenantId, MAX_SCAN_LIMIT),
    ]);
    const agentLedger = agentLedgerAll.filter((l) => inWindow(l.createdAt, window));
    const totals = this.computeUsageCostTotals(usageEvents, agentLedger);

    const bucketMap = new Map<string, {
      calls: number;
      inTok: number;
      outTok: number;
      hasTok: boolean;
      provCost: number;
      hasProvCost: boolean;
      regCost: number;
      hasRegCost: boolean;
      unpriced: number;
    }>();

    const addBucket = (
      key: string,
      inTok: number | null,
      outTok: number | null,
      actualCost: number | null,
      estCost: number | null,
      costSource: string
    ) => {
      const b = bucketMap.get(key) ?? {
        calls: 0,
        inTok: 0,
        outTok: 0,
        hasTok: false,
        provCost: 0,
        hasProvCost: false,
        regCost: 0,
        hasRegCost: false,
        unpriced: 0,
      };
      b.calls += 1;
      if (inTok !== null || outTok !== null) {
        b.inTok += inTok ?? 0;
        b.outTok += outTok ?? 0;
        b.hasTok = true;
      }
      if (actualCost !== null) {
        b.provCost += actualCost;
        b.hasProvCost = true;
      } else if (estCost !== null && costSource === 'registry_estimate') {
        b.regCost += estCost;
        b.hasRegCost = true;
      } else {
        b.unpriced += 1;
      }
      bucketMap.set(key, b);
    };

    for (const ev of usageEvents) {
      const k =
        groupBy === 'model'
          ? ev.modelId
          : groupBy === 'modality'
            ? 'chat_or_rag'
            : ev.providerSlug;
      addBucket(k, ev.inputTokens, ev.outputTokens, ev.actualCostUsd, ev.estimatedCostUsd, ev.costSource);
    }
    for (const l of agentLedger) {
      const k = groupBy === 'model' ? l.modelId : groupBy === 'modality' ? 'agent' : l.providerSlug;
      addBucket(k, l.inputTokens, l.outputTokens, l.actualCostUsd, l.estimatedCostUsd, l.costSource);
    }

    const buckets: AnalyticsUsageCostBucket[] = Array.from(bucketMap.entries())
      .map(([key, b]) => ({
        key,
        callsCount: b.calls,
        inputTokens: b.hasTok ? b.inTok : null,
        outputTokens: b.hasTok ? b.outTok : null,
        totalTokens: b.hasTok ? b.inTok + b.outTok : null,
        providerReportedCostUsd: b.hasProvCost ? roundMetric(b.provCost, 6) : null,
        registryEstimatedCostUsd: b.hasRegCost ? roundMetric(b.regCost, 6) : null,
        unpricedCalls: b.unpriced,
      }))
      .sort((a, b) => b.callsCount - a.callsCount);

    return {
      window,
      backendMode: this.getBackendMode(),
      groupBy,
      deduplicationStrategy: 'separate_ledgers_no_double_counting',
      totals: {
        chatAndRagCalls: usageEvents.length,
        agentLedgerCalls: agentLedger.length,
        totalTokens: nullableMetric(totals.totalTokens, totals.tokenSampleCount),
        providerReportedCostUsd: nullableMetric(totals.providerReported, totals.providerReportedCount),
        registryEstimatedCostUsd: nullableMetric(totals.registryEstimate, totals.registryEstimateCount),
        combinedTrustedCostUsd: nullableMetric(totals.combinedTrusted, totals.trustedCount, {
          partial: totals.costTrustStatus === 'partial',
          unavailableReason: 'No verified pricing available in selected window',
        }),
        unpricedCalls: totals.unpricedCalls,
        fallbackRate: nullableMetric(
          usageEvents.length > 0 ? roundMetric(totals.fallbackCount / usageEvents.length, 4) : null,
          usageEvents.length
        ),
      },
      costSourceBreakdown: [
        { costSource: 'provider_reported', calls: totals.providerReportedCount, costUsd: totals.providerReported },
        { costSource: 'registry_estimate', calls: totals.registryEstimateCount, costUsd: totals.registryEstimate },
        { costSource: 'unavailable', calls: totals.unpricedCalls, costUsd: null },
      ],
      buckets,
      sourceCoverage: [
        { source: 'usage_events', availability: usageEvents.length > 0 ? 'available' : 'unavailable', recordCount: usageEvents.length },
        { source: 'agent_usage_ledger', availability: agentLedger.length > 0 ? 'available' : 'unavailable', recordCount: agentLedger.length },
      ],
    };
  }

  public async getFailures(
    actor: AnalyticsActorContext,
    filter: AnalyticsCommonFilter & { domain?: AnalyticsFailureDomain }
  ): Promise<AnalyticsFailuresResponse> {
    this.assertReady();
    const window = resolveTimeWindow(filter);
    const domain: AnalyticsFailureDomain = filter.domain ?? 'all';
    await this.auditAccess(actor, 'failures', window);

    const [wfSnapshot, agentRunsAll, kbSnapshot, mktHistory, ragLogs] = await Promise.all([
      domain === 'all' || domain === 'workflow'
        ? this.fetchTenantWorkflowRuns(actor.tenantId, window, filter)
        : Promise.resolve({ workflows: [], runs: [] }),
      domain === 'all' || domain === 'agent'
        ? this.agentEngine.checkpoints.listRuns(actor.tenantId, 200)
        : Promise.resolve([]),
      domain === 'all' || domain === 'ingestion'
        ? this.fetchTenantKnowledgeSnapshot(actor.tenantId, window, filter.kbId)
        : Promise.resolve({ bases: [], targetBases: [], documents: [], jobsInWindow: [], totalJobs: 0 }),
      domain === 'all' || domain === 'marketplace'
        ? this.marketplaceEngine.store.listHistory({ tenantId: actor.tenantId, limit: 100 })
        : Promise.resolve({ data: [], page: { nextCursor: null, hasMore: false } }),
      domain === 'all' || domain === 'rag'
        ? this.fetchRagLogsInWindow(actor.tenantId, window, filter.kbId)
        : Promise.resolve([]),
    ]);

    const catMap = new Map<string, number>();
    const bump = (dom: string, code: string) => {
      const k = `${dom}::${code}`;
      catMap.set(k, (catMap.get(k) ?? 0) + 1);
    };

    for (const r of wfSnapshot.runs) {
      if (WORKFLOW_FAILED.has(r.status)) bump('workflow', r.errorCode ?? 'WORKFLOW_FAILED');
    }
    for (const r of agentRunsAll.filter((x) => inWindow(x.createdAt, window))) {
      if (AGENT_FAILED.has(r.status)) bump('agent', r.errorCode ?? 'AGENT_FAILED');
    }
    for (const j of kbSnapshot.jobsInWindow) {
      if (j.status === 'failed') bump('ingestion', j.lastErrorCode ?? 'INGESTION_FAILED');
    }
    for (const e of mktHistory.data.filter((x) => inWindow(x.createdAt, window))) {
      if (e.outcome === 'denied' || e.outcome === 'error') {
        bump('marketplace', String(e.summaryRedactedJson?.reason ?? 'PACKAGE_REJECTED'));
      }
    }
    for (const l of ragLogs) {
      if (l.degradedMode === 'lexical_only') bump('rag', 'RAG_DEGRADED_LEXICAL_ONLY');
      if (l.injectionWarningCount > 0) bump('rag', 'PROMPT_INJECTION_WARNING');
    }

    const categories = Array.from(catMap.entries())
      .map(([k, count]) => {
        const [dom, code] = k.split('::');
        return { domain: dom!, code: code!, count };
      })
      .sort((a, b) => b.count - a.count);

    return {
      window,
      backendMode: this.getBackendMode(),
      domain,
      totalFailures: categories.reduce((acc, c) => acc + c.count, 0),
      categories,
      sourceCoverage: [
        { source: 'failure_aggregates', availability: categories.length > 0 ? 'available' : 'unavailable', recordCount: categories.length },
      ],
    };
  }

  public async getFilters(actor: AnalyticsActorContext): Promise<AnalyticsFiltersResponse> {
    this.assertReady();
    await this.auditAccess(actor, 'filters', resolveTimeWindow({ preset: '7d' }));
    const [agentDefs, workflowsPage, datasetsPage, kbs, templatesPage] = await Promise.all([
      this.agentEngine.registry.listDefinitions(actor.tenantId),
      this.workflowEngine.store.listWorkflows({ tenantId: actor.tenantId, includeArchived: true, limit: 100 }),
      this.evalEngine.store.listDatasets(actor.tenantId, { limit: 100 }),
      this.knowledgeEngine.store.listBases(actor.tenantId, true),
      this.marketplaceEngine.store.listTemplates({ tenantId: actor.tenantId, limit: 100 }),
    ]);

    const workflowsWithVersions = await Promise.all(
      workflowsPage.data.slice(0, 50).map(async (wf) => {
        const versions = await this.workflowEngine.store.listVersions(actor.tenantId, wf.id);
        return {
          id: wf.id,
          slug: wf.slug,
          name: wf.name,
          versions: versions.map((v) => ({ id: v.id, versionNumber: v.versionNumber })),
        };
      })
    );

    return {
      agents: agentDefs.map((d) => ({ id: d.id, slug: d.slug, name: d.name })),
      workflows: workflowsWithVersions,
      datasets: datasetsPage.data.map((d) => ({ id: d.id, name: d.name })),
      knowledgeBases: kbs.map((b) => ({ id: b.id, name: b.name })),
      marketplaceTemplates: templatesPage.data.map((t) => ({ id: t.id, slug: t.slug, name: t.name })),
      statuses: ['queued', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'timeout'],
      rangePresets: ANALYTICS_RANGE_PRESETS,
      maxRangeDays: ANALYTICS_MAX_RANGE_DAYS,
    };
  }

  public async getMetadata(actor: AnalyticsActorContext): Promise<AnalyticsMetadataResponse> {
    this.assertReady();
    await this.auditAccess(actor, 'metadata', resolveTimeWindow({ preset: '7d' }));
    const [wfCount, agCount, evCount, kbCount, mktCount] = await Promise.all([
      this.workflowEngine.store.listWorkflows({ tenantId: actor.tenantId, limit: 1 }),
      this.agentEngine.registry.listDefinitions(actor.tenantId),
      this.evalEngine.store.listDatasets(actor.tenantId, { limit: 1 }),
      this.knowledgeEngine.store.listBases(actor.tenantId, true),
      this.marketplaceEngine.store.listTemplates({ tenantId: actor.tenantId, limit: 1 }),
    ]);

    return {
      timezone: 'UTC',
      maxRangeDays: ANALYTICS_MAX_RANGE_DAYS,
      defaultRangeDays: ANALYTICS_DEFAULT_RANGE_DAYS,
      readOnly: true,
      backendMode: this.getBackendMode(),
      privacyGuarantees: [
        'Strict tenant isolation enforced on every analytics query.',
        'Read-only aggregations — zero mutations to workflows, agents, MCP tools, approvals, or marketplace.',
        'Zero raw prompts, private documents, credentials, tokens, emails, or sensitive payloads exposed.',
        'Missing or unpriced metrics return null with explicit availability status rather than fabricated zeroes.',
        'Operator HITL activity uses HMAC-SHA256 pseudonyms and is restricted to ADMIN/SUPER_ADMIN.',
      ],
      sourceCoverage: [
        { source: 'workflows', availability: wfCount.data.length > 0 ? 'available' : 'unavailable', recordCount: wfCount.data.length },
        { source: 'agents', availability: agCount.length > 0 ? 'available' : 'unavailable', recordCount: agCount.length },
        { source: 'evaluations', availability: evCount.data.length > 0 ? 'available' : 'unavailable', recordCount: evCount.data.length },
        { source: 'knowledge', availability: kbCount.length > 0 ? 'available' : 'unavailable', recordCount: kbCount.length },
        { source: 'marketplace', availability: mktCount.data.length > 0 ? 'available' : 'unavailable', recordCount: mktCount.data.length },
      ],
      metrics: METRIC_DEFINITIONS,
    };
  }
}
