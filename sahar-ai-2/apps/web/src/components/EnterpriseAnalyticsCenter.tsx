import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  BookOpen,
  FlaskConical,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Store,
  Workflow,
  XCircle,
} from 'lucide-react';
import type {
  AnalyticsAgentsResponse,
  AnalyticsEvaluationsResponse,
  AnalyticsFiltersResponse,
  AnalyticsHitlResponse,
  AnalyticsMarketplaceResponse,
  AnalyticsMetadataResponse,
  AnalyticsNullableMetric,
  AnalyticsOverviewResponse,
  AnalyticsRagResponse,
  AnalyticsRangePreset,
  AnalyticsSourceCoverage,
  AnalyticsTrendsResponse,
  AnalyticsUsageCostResponse,
  AnalyticsWorkflowsResponse,
  PlatformRole,
} from '@sahar-ai/contracts';

interface EnterpriseAnalyticsCenterProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type TabKey =
  | 'overview'
  | 'workflows'
  | 'agents'
  | 'evaluations'
  | 'rag'
  | 'hitl'
  | 'marketplace'
  | 'metadata';

function fmtMetric(
  metric: AnalyticsNullableMetric<number> | undefined | null,
  kind: 'pct' | 'ms' | 'usd' | 'num' | 'score'
): string {
  if (!metric || metric.value === null) return 'N/A';
  const v = metric.value;
  if (kind === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (kind === 'ms') return v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${Math.round(v)}ms`;
  if (kind === 'usd') return `$${v.toFixed(4)}`;
  if (kind === 'score') return v.toFixed(3);
  return v.toLocaleString();
}

function fmtRaw(v: number | null | undefined, kind: 'pct' | 'ms' | 'usd' | 'num' | 'score'): string {
  if (v === null || v === undefined) return 'N/A';
  if (kind === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (kind === 'ms') return v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${Math.round(v)}ms`;
  if (kind === 'usd') return `$${v.toFixed(4)}`;
  if (kind === 'score') return v.toFixed(3);
  return v.toLocaleString();
}

function availTone(avail: string): string {
  if (avail === 'available' || avail === 'trusted') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
  }
  if (avail === 'partial') {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
  }
  return 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700';
}

const KpiCard: React.FC<{
  label: string;
  value: string;
  sub?: string;
  availability?: string;
}> = ({ label, value, sub, availability }) => (
  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">{label}</span>
      {availability && (
        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${availTone(availability)}`}>
          {availability}
        </span>
      )}
    </div>
    <div className="text-xl font-semibold tracking-tight">{value}</div>
    {sub && <div className="text-[11px] text-stone-500 dark:text-zinc-400">{sub}</div>}
  </div>
);

const SourceCoverageBar: React.FC<{ items: AnalyticsSourceCoverage[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-1.5">
    {items.map((item) => (
      <span
        key={item.source}
        className={`text-[10px] px-2 py-0.5 rounded border ${availTone(item.availability)}`}
        title={item.note ?? `${item.recordCount} records`}
      >
        {item.source}: {item.availability} ({item.recordCount})
      </span>
    ))}
  </div>
);

const BarRow: React.FC<{ label: string; count: number; max: number; tone?: string }> = ({
  label,
  count,
  max,
  tone = 'bg-stone-800 dark:bg-zinc-200',
}) => {
  const pct = max > 0 ? Math.max(2, Math.round((count / max) * 100)) : 0;
  return (
    <div className="space-y-1 text-xs">
      <div className="flex justify-between gap-2">
        <span className="truncate font-mono text-[11px]">{label}</span>
        <span className="text-stone-500">{count}</span>
      </div>
      <div className="h-2 rounded-full bg-stone-100 dark:bg-zinc-800 overflow-hidden">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${count > 0 ? pct : 0}%` }} />
      </div>
    </div>
  );
};

export const EnterpriseAnalyticsCenter: React.FC<EnterpriseAnalyticsCenterProps> = ({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}) => {
  const canFullAnalytics = isSuperAdmin || userRole === 'ADMIN' || userRole === 'ANALYST';
  const [tab, setTab] = useState<TabKey>(canFullAnalytics ? 'overview' : 'workflows');
  const [preset, setPreset] = useState<AnalyticsRangePreset>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // Optional filters
  const [workflowId, setWorkflowId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [datasetId, setDatasetId] = useState('');
  const [kbId, setKbId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<AnalyticsFiltersResponse | null>(null);

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [trends, setTrends] = useState<AnalyticsTrendsResponse | null>(null);
  const [usageCost, setUsageCost] = useState<AnalyticsUsageCostResponse | null>(null);
  const [workflowsData, setWorkflowsData] = useState<AnalyticsWorkflowsResponse | null>(null);
  const [agentsData, setAgentsData] = useState<AnalyticsAgentsResponse | null>(null);
  const [evalsData, setEvalsData] = useState<AnalyticsEvaluationsResponse | null>(null);
  const [ragData, setRagData] = useState<AnalyticsRagResponse | null>(null);
  const [hitlData, setHitlData] = useState<AnalyticsHitlResponse | null>(null);
  const [mktData, setMktData] = useState<AnalyticsMarketplaceResponse | null>(null);
  const [metaData, setMetaData] = useState<AnalyticsMetadataResponse | null>(null);

  const buildQs = useCallback(() => {
    const qs = new URLSearchParams();
    qs.set('preset', preset);
    if (preset === 'custom') {
      if (customFrom) qs.set('from', new Date(customFrom).toISOString());
      if (customTo) qs.set('to', new Date(customTo).toISOString());
    }
    if (workflowId) qs.set('workflowId', workflowId);
    if (agentId) qs.set('agentId', agentId);
    if (datasetId) qs.set('datasetId', datasetId);
    if (kbId) qs.set('kbId', kbId);
    if (templateId) qs.set('templateId', templateId);
    if (statusFilter) qs.set('status', statusFilter);
    return qs.toString();
  }, [preset, customFrom, customTo, workflowId, agentId, datasetId, kbId, templateId, statusFilter]);

  const readJsonOrThrow = useCallback(
    async <T,>(path: string): Promise<T> => {
      const res = await fetchWithAuth(path);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
        throw new Error(err?.error?.message || `Request failed (${res.status})`);
      }
      return (await res.json()) as T;
    },
    [fetchWithAuth]
  );

  const loadFilters = useCallback(async () => {
    if (previewMode) return;
    try {
      const f = await readJsonOrThrow<AnalyticsFiltersResponse>('/api/v1/analytics/filters');
      setFilters(f);
    } catch {
      // keep UI functional even if filter catalog unavailable
    }
  }, [previewMode, readJsonOrThrow]);

  const loadActiveTab = useCallback(async () => {
    if (previewMode) return;
    setBusy(true);
    setError(null);
    const qs = buildQs();
    try {
      if (tab === 'overview' && canFullAnalytics) {
        const [ov, tr, uc] = await Promise.all([
          readJsonOrThrow<AnalyticsOverviewResponse>(`/api/v1/analytics/overview?${qs}`),
          readJsonOrThrow<AnalyticsTrendsResponse>(`/api/v1/analytics/trends?${qs}`),
          readJsonOrThrow<AnalyticsUsageCostResponse>(`/api/v1/analytics/usage-cost?${qs}`),
        ]);
        setOverview(ov);
        setTrends(tr);
        setUsageCost(uc);
      } else if (tab === 'workflows') {
        setWorkflowsData(await readJsonOrThrow<AnalyticsWorkflowsResponse>(`/api/v1/analytics/workflows?${qs}`));
      } else if (tab === 'agents' && canFullAnalytics) {
        setAgentsData(await readJsonOrThrow<AnalyticsAgentsResponse>(`/api/v1/analytics/agents?${qs}`));
      } else if (tab === 'evaluations' && canFullAnalytics) {
        setEvalsData(await readJsonOrThrow<AnalyticsEvaluationsResponse>(`/api/v1/analytics/evaluations?${qs}`));
      } else if (tab === 'rag' && canFullAnalytics) {
        setRagData(await readJsonOrThrow<AnalyticsRagResponse>(`/api/v1/analytics/rag?${qs}`));
      } else if (tab === 'hitl') {
        setHitlData(await readJsonOrThrow<AnalyticsHitlResponse>(`/api/v1/analytics/hitl?${qs}`));
      } else if (tab === 'marketplace' && canFullAnalytics) {
        setMktData(await readJsonOrThrow<AnalyticsMarketplaceResponse>(`/api/v1/analytics/marketplace?${qs}`));
      } else if (tab === 'metadata') {
        setMetaData(await readJsonOrThrow<AnalyticsMetadataResponse>('/api/v1/analytics/metadata'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics data');
    } finally {
      setBusy(false);
    }
  }, [previewMode, tab, canFullAnalytics, buildQs, readJsonOrThrow]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  const tabs: Array<{ key: TabKey; label: string; icon: React.FC<{ className?: string }>; adminOnly?: boolean }> = [
    { key: 'overview', label: 'Executive', icon: BarChart3, adminOnly: true },
    { key: 'workflows', label: 'Workflows', icon: Workflow },
    { key: 'agents', label: 'Agents', icon: Bot, adminOnly: true },
    { key: 'evaluations', label: 'Evaluations', icon: FlaskConical, adminOnly: true },
    { key: 'rag', label: 'RAG & KB', icon: BookOpen, adminOnly: true },
    { key: 'hitl', label: 'HITL', icon: ShieldCheck },
    { key: 'marketplace', label: 'Marketplace', icon: Store, adminOnly: true },
    { key: 'metadata', label: 'Metadata', icon: Info },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || canFullAnalytics);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-stone-700 dark:text-zinc-200" />
            <h1 className="text-xl font-semibold tracking-tight">Enterprise Analytics</h1>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-stone-200 dark:border-zinc-700 text-stone-500 dark:text-zinc-400">
              Read-Only · UTC
            </span>
          </div>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            Privacy-preserving operational metrics aggregated from existing platform records. Missing data is shown as N/A, never fabricated as zero.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadActiveTab()}
          disabled={busy || previewMode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh
        </button>
      </div>

      {previewMode && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Read-only UI preview — authenticate with the backend API to query live tenant-scoped analytics.</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Time range & filters */}
      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {(['24h', '7d', '30d', '90d', 'custom'] as AnalyticsRangePreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                preset === p
                  ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <>
            <input
              type="datetime-local"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
            />
            <input
              type="datetime-local"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
            />
          </>
        )}

        {filters && (
          <div className="flex flex-wrap gap-2 ml-auto">
            <select
              value={workflowId}
              onChange={(e) => setWorkflowId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All workflows</option>
              {filters.workflows.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All agents</option>
              {filters.agents.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <select
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All datasets</option>
              {filters.datasets.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              value={kbId}
              onChange={(e) => setKbId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All KBs</option>
              {filters.knowledgeBases.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All templates</option>
              {filters.marketplaceTemplates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All statuses</option>
              {filters.statuses.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-stone-200 dark:border-zinc-800 pb-2">
        {visibleTabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              tab === key
                ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB: EXECUTIVE OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              label="Total Executions"
              value={overview.totals.executionsTotal.toLocaleString()}
              sub={`${overview.totals.workflowRunsTotal} workflow · ${overview.totals.agentRunsTotal} agent`}
            />
            <KpiCard
              label="Workflow Success Rate"
              value={fmtMetric(overview.rates.workflowSuccessRate, 'pct')}
              availability={overview.rates.workflowSuccessRate.availability}
              sub={`${overview.rates.workflowSuccessRate.sampleCount} terminal runs`}
            />
            <KpiCard
              label="Execution Duration (p50 / p95)"
              value={`${fmtMetric(overview.duration.p50DurationMs, 'ms')} / ${fmtMetric(overview.duration.p95DurationMs, 'ms')}`}
              availability={overview.duration.avgDurationMs.availability}
              sub={`Avg: ${fmtMetric(overview.duration.avgDurationMs, 'ms')}`}
            />
            <KpiCard
              label="Trusted Cost (USD)"
              value={fmtMetric(overview.usage.estimatedCostUsd, 'usd')}
              availability={overview.usage.costTrustStatus}
              sub={`Unpriced calls: ${overview.usage.unpricedCalls}`}
            />
            <KpiCard label="Pending HITL Approvals" value={overview.totals.pendingApprovals.toLocaleString()} />
            <KpiCard
              label="Knowledge Documents"
              value={overview.knowledge.documentsCount.toLocaleString()}
              sub={`${overview.knowledge.basesCount} bases · ${overview.knowledge.ingestionFailed} failed jobs`}
            />
            <KpiCard
              label="RAG Avg Latency"
              value={fmtMetric(overview.rag.avgLatencyMs, 'ms')}
              availability={overview.rag.avgLatencyMs.availability}
              sub={`${overview.rag.queriesTotal} queries`}
            />
            <KpiCard
              label="Latest Eval (Recall / MRR)"
              value={`${fmtMetric(overview.evaluations.latestRecallAtK, 'score')} / ${fmtMetric(overview.evaluations.latestMrr, 'score')}`}
              availability={overview.evaluations.latestRecallAtK.availability}
              sub={`NDCG: ${fmtMetric(overview.evaluations.latestNdcgAtK, 'score')}`}
            />
          </div>

          {trends && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Execution Trend ({trends.window.bucketGranularity} buckets, UTC)</h2>
                <span className="text-[11px] text-stone-500">{trends.backendMode}</span>
              </div>
              <div className="flex items-end gap-1 h-28 pt-2">
                {(() => {
                  const maxVal = Math.max(
                    1,
                    ...trends.series.map((pt) => pt.workflowRunsTotal + pt.agentRunsTotal)
                  );
                  return trends.series.map((pt) => {
                    const total = pt.workflowRunsTotal + pt.agentRunsTotal;
                    const h = total > 0 ? Math.max(8, Math.round((total / maxVal) * 100)) : 2;
                    return (
                      <div
                        key={pt.bucketUtc}
                        className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                        title={`${pt.bucketUtc}: ${total} executions (${pt.workflowRunsTotal} wf, ${pt.agentRunsTotal} agent)`}
                      >
                        <div
                          className={`w-full rounded-t ${total > 0 ? 'bg-stone-800 dark:bg-zinc-200' : 'bg-stone-200 dark:bg-zinc-800'}`}
                          style={{ height: `${h}%` }}
                        />
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {usageCost && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Usage & Cost Source Breakdown</h2>
                <span className="text-[10px] font-mono text-stone-500">{usageCost.deduplicationStrategy}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {usageCost.costSourceBreakdown.map((cs) => (
                  <div key={cs.costSource} className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                    <div className="font-mono text-[10px] text-stone-500">{cs.costSource}</div>
                    <div className="font-semibold">{cs.calls} calls · {fmtRaw(cs.costUsd, 'usd')}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <SourceCoverageBar items={overview.sourceCoverage} />
        </div>
      )}

      {/* TAB: WORKFLOWS */}
      {tab === 'workflows' && workflowsData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Workflow Runs" value={workflowsData.summary.runsTotal.toLocaleString()} />
            <KpiCard
              label="Success Rate"
              value={fmtMetric(workflowsData.summary.successRate, 'pct')}
              availability={workflowsData.summary.successRate.availability}
            />
            <KpiCard
              label="p50 / p95 Duration"
              value={`${fmtMetric(workflowsData.summary.p50DurationMs, 'ms')} / ${fmtMetric(workflowsData.summary.p95DurationMs, 'ms')}`}
              availability={workflowsData.summary.avgDurationMs.availability}
            />
            <KpiCard
              label="Retries / Cancellations"
              value={`${workflowsData.summary.retriesTotal} / ${workflowsData.summary.cancellationsTotal}`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h2 className="text-sm font-semibold">Duration Distribution</h2>
              {workflowsData.durationDistribution.map((b) => (
                <BarRow
                  key={b.bucketLabel}
                  label={b.bucketLabel}
                  count={b.count}
                  max={Math.max(1, ...workflowsData.durationDistribution.map((x) => x.count))}
                />
              ))}
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h2 className="text-sm font-semibold">Failure Categories</h2>
              {workflowsData.failureCategories.length === 0 ? (
                <div className="text-xs text-stone-500 py-6 text-center">No workflow failures in selected window.</div>
              ) : (
                workflowsData.failureCategories.map((f) => (
                  <BarRow
                    key={f.code}
                    label={f.code}
                    count={f.count}
                    max={Math.max(1, ...workflowsData.failureCategories.map((x) => x.count))}
                    tone="bg-red-600 dark:bg-red-400"
                  />
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Workflow</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Runs</th>
                  <th className="px-4 py-2.5">Success</th>
                  <th className="px-4 py-2.5">Failed</th>
                  <th className="px-4 py-2.5">Success Rate</th>
                  <th className="px-4 py-2.5">Avg Duration</th>
                  <th className="px-4 py-2.5">Retries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {workflowsData.byWorkflow.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-stone-500">No workflow executions in selected window.</td></tr>
                ) : (
                  workflowsData.byWorkflow.map((w) => (
                    <tr key={`${w.workflowId}-${w.versionNumber}`}>
                      <td className="px-4 py-2.5 font-medium">{w.name}</td>
                      <td className="px-4 py-2.5 font-mono">{w.versionNumber ? `v${w.versionNumber}` : '—'}</td>
                      <td className="px-4 py-2.5">{w.runsTotal}</td>
                      <td className="px-4 py-2.5">{w.succeeded}</td>
                      <td className="px-4 py-2.5">{w.failed}</td>
                      <td className="px-4 py-2.5">{fmtRaw(w.successRate, 'pct')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(w.avgDurationMs, 'ms')}</td>
                      <td className="px-4 py-2.5">{w.retriesTotal}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <SourceCoverageBar items={workflowsData.sourceCoverage} />
        </div>
      )}

      {/* TAB: AGENTS */}
      {tab === 'agents' && agentsData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Agent Runs" value={agentsData.summary.runsTotal.toLocaleString()} sub={`${agentsData.summary.agentsTotal} definitions`} />
            <KpiCard label="Success Rate" value={fmtMetric(agentsData.summary.successRate, 'pct')} availability={agentsData.summary.successRate.availability} />
            <KpiCard label="Avg Duration" value={fmtMetric(agentsData.summary.avgDurationMs, 'ms')} availability={agentsData.summary.avgDurationMs.availability} />
            <KpiCard label="Tokens / Cost" value={`${fmtMetric(agentsData.summary.totalTokens, 'num')} · ${fmtMetric(agentsData.summary.estimatedCostUsd, 'usd')}`} availability={agentsData.summary.estimatedCostUsd.availability} />
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Agent</th>
                  <th className="px-4 py-2.5">Runs</th>
                  <th className="px-4 py-2.5">Success Rate</th>
                  <th className="px-4 py-2.5">Avg Duration</th>
                  <th className="px-4 py-2.5">Tokens</th>
                  <th className="px-4 py-2.5">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {agentsData.byAgent.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-500">No agent executions in selected window.</td></tr>
                ) : (
                  agentsData.byAgent.map((a) => (
                    <tr key={a.agentDefinitionId}>
                      <td className="px-4 py-2.5 font-medium">{a.name}</td>
                      <td className="px-4 py-2.5">{a.runsTotal}</td>
                      <td className="px-4 py-2.5">{fmtRaw(a.successRate, 'pct')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(a.avgDurationMs, 'ms')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(a.totalTokens, 'num')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(a.estimatedCostUsd, 'usd')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <SourceCoverageBar items={agentsData.sourceCoverage} />
        </div>
      )}

      {/* TAB: EVALUATIONS */}
      {tab === 'evaluations' && evalsData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Eval Runs" value={evalsData.summary.runsTotal.toLocaleString()} sub={`${evalsData.summary.datasetsTotal} datasets`} />
            <KpiCard label="Avg Recall@K" value={fmtMetric(evalsData.summary.avgRecallAtK, 'score')} availability={evalsData.summary.avgRecallAtK.availability} />
            <KpiCard label="Avg MRR" value={fmtMetric(evalsData.summary.avgMrr, 'score')} availability={evalsData.summary.avgMrr.availability} />
            <KpiCard label="Avg NDCG@K" value={fmtMetric(evalsData.summary.avgNdcgAtK, 'score')} availability={evalsData.summary.avgNdcgAtK.availability} />
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Dataset</th>
                  <th className="px-4 py-2.5">Target</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Recall@K</th>
                  <th className="px-4 py-2.5">MRR</th>
                  <th className="px-4 py-2.5">NDCG@K</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {evalsData.runs.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-500">No evaluation runs in selected window.</td></tr>
                ) : (
                  evalsData.runs.map((r) => (
                    <tr key={r.runId}>
                      <td className="px-4 py-2.5 font-medium">{r.datasetName}</td>
                      <td className="px-4 py-2.5">{r.targetType}</td>
                      <td className="px-4 py-2.5">{r.status}</td>
                      <td className="px-4 py-2.5">{fmtRaw(r.recallAtK, 'score')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(r.mrr, 'score')}</td>
                      <td className="px-4 py-2.5">{fmtRaw(r.ndcgAtK, 'score')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <SourceCoverageBar items={evalsData.sourceCoverage} />
        </div>
      )}

      {/* TAB: RAG & KNOWLEDGE */}
      {tab === 'rag' && ragData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="RAG Queries" value={ragData.rag.queriesTotal.toLocaleString()} />
            <KpiCard label="Avg / p95 Latency" value={`${fmtMetric(ragData.rag.avgLatencyMs, 'ms')} / ${fmtMetric(ragData.rag.p95LatencyMs, 'ms')}`} availability={ragData.rag.avgLatencyMs.availability} />
            <KpiCard label="Insufficient Evidence" value={fmtMetric(ragData.rag.insufficientEvidenceRate, 'pct')} availability={ragData.rag.insufficientEvidenceRate.availability} />
            <KpiCard label="KB Documents" value={ragData.knowledge.documentsTotal.toLocaleString()} sub={`${ragData.knowledge.ingestionSucceeded} ok / ${ragData.knowledge.ingestionFailed} failed`} />
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Knowledge Base</th>
                  <th className="px-4 py-2.5">Documents</th>
                  <th className="px-4 py-2.5">Indexed</th>
                  <th className="px-4 py-2.5">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {ragData.knowledge.byBase.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-stone-500">No knowledge bases found.</td></tr>
                ) : (
                  ragData.knowledge.byBase.map((b) => (
                    <tr key={b.kbId}>
                      <td className="px-4 py-2.5 font-medium">{b.name}</td>
                      <td className="px-4 py-2.5">{b.documentCount}</td>
                      <td className="px-4 py-2.5">{b.indexedCount}</td>
                      <td className="px-4 py-2.5">{b.failedCount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <SourceCoverageBar items={ragData.sourceCoverage} />
        </div>
      )}

      {/* TAB: HITL */}
      {tab === 'hitl' && hitlData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Pending Backlog" value={hitlData.summary.pendingCount.toLocaleString()} sub={`${hitlData.summary.overdueCount} overdue`} />
            <KpiCard label="Approved / Rejected" value={`${hitlData.summary.approvedCount} / ${hitlData.summary.rejectedCount}`} />
            <KpiCard label="Changes Req / Expired" value={`${hitlData.summary.changesRequestedCount} / ${hitlData.summary.expiredCount}`} />
            <KpiCard label="Avg Decision Duration" value={fmtMetric(hitlData.summary.avgDecisionDurationMs, 'ms')} availability={hitlData.summary.avgDecisionDurationMs.availability} />
          </div>
          {hitlData.operatorActivity && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
              <h2 className="text-sm font-semibold">Operator Activity (Pseudonymized)</h2>
              {hitlData.operatorActivity.length === 0 ? (
                <div className="text-xs text-stone-500 py-4 text-center">No decided approvals in selected window.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {hitlData.operatorActivity.map((op) => (
                    <div key={op.operatorHash} className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                      <div className="font-mono text-[11px]">{op.operatorHash}</div>
                      <div className="text-stone-500">{op.decisionsCount} decisions ({op.approvedCount} ok / {op.rejectedCount} rejected)</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <SourceCoverageBar items={hitlData.sourceCoverage} />
        </div>
      )}

      {/* TAB: MARKETPLACE */}
      {tab === 'marketplace' && mktData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Templates / Installs" value={`${mktData.summary.templatesTotal} / ${mktData.summary.installationsTotal}`} />
            <KpiCard label="Imports / Exports" value={`${mktData.summary.importsTotal} / ${mktData.summary.exportsTotal}`} />
            <KpiCard label="Previews / Validations" value={`${mktData.summary.previewsTotal} / ${mktData.summary.validationsTotal}`} />
            <KpiCard label="Validation Failures" value={mktData.summary.validationFailuresTotal.toLocaleString()} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h2 className="text-sm font-semibold">Top Imported Templates</h2>
              {mktData.topImportedTemplates.length === 0 ? (
                <div className="text-xs text-stone-500 py-4 text-center">No import activity in selected window.</div>
              ) : (
                mktData.topImportedTemplates.map((t) => (
                  <BarRow
                    key={t.templateId}
                    label={`${t.name} (${t.importCount} imp / ${t.installCount} inst)`}
                    count={t.importCount + t.installCount}
                    max={Math.max(1, ...mktData.topImportedTemplates.map((x) => x.importCount + x.installCount))}
                  />
                ))
              )}
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h2 className="text-sm font-semibold">Security Rejection Categories</h2>
              {mktData.securityRejectionsByCategory.length === 0 ? (
                <div className="text-xs text-stone-500 py-4 text-center">No security rejections in selected window.</div>
              ) : (
                mktData.securityRejectionsByCategory.map((c) => (
                  <BarRow
                    key={c.category}
                    label={c.category}
                    count={c.count}
                    max={Math.max(1, ...mktData.securityRejectionsByCategory.map((x) => x.count))}
                    tone="bg-amber-600 dark:bg-amber-400"
                  />
                ))
              )}
            </div>
          </div>
          <SourceCoverageBar items={mktData.sourceCoverage} />
        </div>
      )}

      {/* TAB: METADATA & PRIVACY */}
      {tab === 'metadata' && metaData && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2 text-xs">
            <h2 className="text-sm font-semibold">Privacy & Integrity Guarantees</h2>
            <ul className="list-disc pl-5 space-y-1 text-stone-600 dark:text-zinc-300">
              {metaData.privacyGuarantees.map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Metric</th>
                  <th className="px-4 py-2.5">Domain</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5">Formula</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {metaData.metrics.map((m) => (
                  <tr key={m.key}>
                    <td className="px-4 py-2.5 font-medium">{m.label}</td>
                    <td className="px-4 py-2.5">{m.domain}</td>
                    <td className="px-4 py-2.5 font-mono">{m.unit}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-stone-500">{m.formula}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default EnterpriseAnalyticsCenter;
