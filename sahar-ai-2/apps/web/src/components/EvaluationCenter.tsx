import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlaskConical,
  GitCompare,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  EvalBaselineRecord,
  EvalConfigRecord,
  EvalDatasetRecord,
  EvalDatasetVersionRecord,
  EvalRegressionComparison,
  EvalResultRecord,
  EvalRunRecord,
  EvalTargetType,
  PlatformRole,
} from '@sahar-ai/contracts';

interface EvaluationCenterProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type EvalTab = 'datasets' | 'runs' | 'metrics' | 'baselines' | 'config';

function fmtPct(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function fmtUsd(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(4)}`;
}

function GateBadge({ status }: { status: EvalRunRecord['gateStatus'] }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <CheckCircle2 className="w-3 h-3" /> PASS
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <AlertTriangle className="w-3 h-3" /> WARNING
      </span>
    );
  }
  if (status === 'fail') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
        <XCircle className="w-3 h-3" /> FAIL
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">
      PENDING
    </span>
  );
}

const DEFAULT_NEW_ITEMS_JSON = JSON.stringify(
  [
    {
      input: { query: 'How fast is standard delivery in Tashkent?' },
      expectedOutput: { answer: 'Standard delivery in Tashkent takes 24 hours.' },
      language: 'en',
      category: 'shipping',
      tags: ['delivery'],
    },
  ],
  null,
  2
);

export function EvaluationCenter({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}: EvaluationCenterProps) {
  const canRead = isSuperAdmin || userRole === 'SUPER_ADMIN' || userRole === 'ADMIN' || userRole === 'ANALYST';
  const canManage = isSuperAdmin || userRole === 'SUPER_ADMIN' || userRole === 'ADMIN';

  const [tab, setTab] = useState<EvalTab>('datasets');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [datasets, setDatasets] = useState<EvalDatasetRecord[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [versions, setVersions] = useState<EvalDatasetVersionRecord[]>([]);
  const [runs, setRuns] = useState<EvalRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [results, setResults] = useState<EvalResultRecord[]>([]);
  const [baselines, setBaselines] = useState<EvalBaselineRecord[]>([]);
  const [config, setConfig] = useState<EvalConfigRecord | null>(null);
  const [comparison, setComparison] = useState<EvalRegressionComparison | null>(null);
  const [compareBaselineRunId, setCompareBaselineRunId] = useState<string>('');

  // Create dataset / version form
  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newTargetType, setNewTargetType] = useState<EvalTargetType>('rag');
  const [newItemsJson, setNewItemsJson] = useState(DEFAULT_NEW_ITEMS_JSON);
  const [importExpectedHash, setImportExpectedHash] = useState('');

  // Launch run form
  const [runTargetType, setRunTargetType] = useState<EvalTargetType>('rag');
  const [runBudgetUsd, setRunBudgetUsd] = useState('0.50');
  const [runTopK, setRunTopK] = useState('5');
  const [runPromptVersion, setRunPromptVersion] = useState('v1.0');
  const [runModelId, setRunModelId] = useState('');
  const [runBaselineId, setRunBaselineId] = useState('');
  const [runJudgeEnabled, setRunJudgeEnabled] = useState(false);
  const [runJudgeModel, setRunJudgeModel] = useState('');

  // Baseline form
  const [baselineName, setBaselineName] = useState('');
  const [baselineNotes, setBaselineNotes] = useState('');

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? null,
    [runs, selectedRunId]
  );

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === selectedDatasetId) ?? null,
    [datasets, selectedDatasetId]
  );

  const loadAll = useCallback(async () => {
    if (previewMode || !canRead) return;
    setLoading(true);
    setError(null);
    try {
      const [dsRes, runsRes, baseRes, cfgRes] = await Promise.all([
        fetchWithAuth('/api/v1/evaluations/datasets?limit=50'),
        fetchWithAuth('/api/v1/evaluations/runs?limit=50'),
        fetchWithAuth('/api/v1/evaluations/baselines'),
        fetchWithAuth('/api/v1/evaluations/config'),
      ]);
      if (!dsRes.ok) throw new Error(`Failed to load datasets (${dsRes.status})`);
      if (!runsRes.ok) throw new Error(`Failed to load runs (${runsRes.status})`);
      if (!baseRes.ok) throw new Error(`Failed to load baselines (${baseRes.status})`);
      if (!cfgRes.ok) throw new Error(`Failed to load config (${cfgRes.status})`);

      const dsData = (await dsRes.json()) as { data: EvalDatasetRecord[] };
      const runsData = (await runsRes.json()) as { data: EvalRunRecord[] };
      const baseData = (await baseRes.json()) as { baselines: EvalBaselineRecord[] };
      const cfgData = (await cfgRes.json()) as { config: EvalConfigRecord };

      setDatasets(dsData.data);
      setRuns(runsData.data);
      setBaselines(baseData.baselines);
      setConfig(cfgData.config);

      if (!selectedDatasetId && dsData.data[0]) {
        setSelectedDatasetId(dsData.data[0].id);
      }
      if (!selectedRunId && runsData.data[0]) {
        setSelectedRunId(runsData.data[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load evaluation data.');
    } finally {
      setLoading(false);
    }
  }, [previewMode, canRead, fetchWithAuth, selectedDatasetId, selectedRunId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (previewMode || !canRead || !selectedDatasetId) {
      setVersions([]);
      return;
    }
    void (async () => {
      try {
        const res = await fetchWithAuth(`/api/v1/evaluations/datasets/${selectedDatasetId}/versions`);
        if (res.ok) {
          const data = (await res.json()) as { versions: EvalDatasetVersionRecord[] };
          setVersions(data.versions);
        }
      } catch {
        // Handled cleanly on manual refresh
      }
    })();
  }, [previewMode, canRead, selectedDatasetId, fetchWithAuth]);

  useEffect(() => {
    if (previewMode || !canRead || !selectedRunId) {
      setResults([]);
      return;
    }
    void (async () => {
      try {
        const res = await fetchWithAuth(`/api/v1/evaluations/runs/${selectedRunId}/results?limit=100`);
        if (res.ok) {
          const data = (await res.json()) as { data: EvalResultRecord[] };
          setResults(data.data);
        }
      } catch {
        // Handled cleanly on manual refresh
      }
    })();
  }, [previewMode, canRead, selectedRunId, fetchWithAuth]);

  const handleCreateDataset = async (isImport: boolean) => {
    setError(null);
    setNotice(null);
    try {
      const parsedItems = JSON.parse(newItemsJson) as unknown[];
      if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
        throw new Error('Dataset items must be a non-empty JSON array.');
      }
      const endpoint = isImport ? '/api/v1/evaluations/datasets/import' : '/api/v1/evaluations/datasets';
      const body: Record<string, unknown> = {
        slug: newSlug.trim(),
        name: newName.trim(),
        targetType: newTargetType,
        items: parsedItems,
      };
      if (isImport && importExpectedHash.trim()) {
        body.expectedSha256 = importExpectedHash.trim();
      }
      const res = await fetchWithAuth(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: { message?: string }; dataset?: EvalDatasetRecord };
      if (!res.ok) throw new Error(json.error?.message ?? `Request failed (${res.status})`);
      setNotice(`${isImport ? 'Imported' : 'Created'} dataset "${json.dataset?.name}" (v1).`);
      setNewSlug('');
      setNewName('');
      if (json.dataset) setSelectedDatasetId(json.dataset.id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset operation failed.');
    }
  };

  const handleCreateVersion = async () => {
    if (!selectedDatasetId) return;
    setError(null);
    setNotice(null);
    try {
      const parsedItems = JSON.parse(newItemsJson) as unknown[];
      const res = await fetchWithAuth(`/api/v1/evaluations/datasets/${selectedDatasetId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: parsedItems, notes: 'UI version update' }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        version?: EvalDatasetVersionRecord;
      };
      if (!res.ok) throw new Error(json.error?.message ?? `Request failed (${res.status})`);
      setNotice(`Created immutable version v${json.version?.versionNumber}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create version.');
    }
  };

  const handleExportDataset = async () => {
    if (!selectedDatasetId) return;
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/evaluations/datasets/${selectedDatasetId}/export`);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const bundle = await res.json();
      setNewItemsJson(JSON.stringify(bundle.items, null, 2));
      setImportExpectedHash(String(bundle.datasetSha256 ?? ''));
      setNotice(`Loaded portable export bundle (SHA-256: ${String(bundle.datasetSha256).slice(0, 12)}…) into editor.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleArchiveDataset = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/evaluations/datasets/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Archive failed (${res.status})`);
      setNotice('Dataset archived (soft-deleted; historical runs remain reproducible).');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive failed.');
    }
  };

  const handleLaunchRun = async () => {
    if (!selectedDatasetId) {
      setError('Select a dataset before starting an evaluation run.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const budget = Number(runBudgetUsd);
      if (!Number.isFinite(budget) || budget <= 0) {
        throw new Error('A positive USD budget cap is required.');
      }
      const res = await fetchWithAuth('/api/v1/evaluations/runs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `ui-eval-${Date.now()}`,
        },
        body: JSON.stringify({
          datasetId: selectedDatasetId,
          targetType: runTargetType,
          targetConfig: {
            promptVersion: runPromptVersion || undefined,
            modelId: runModelId || undefined,
            ragMode: 'hybrid',
          },
          baselineId: runBaselineId || undefined,
          judgeEnabled: runJudgeEnabled,
          judgeModel: runJudgeEnabled && runJudgeModel ? runJudgeModel : undefined,
          budgetUsdCap: budget,
          k: Number(runTopK) || 5,
        }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        run?: EvalRunRecord;
        comparison?: EvalRegressionComparison | null;
      };
      if (!res.ok) throw new Error(json.error?.message ?? `Run failed (${res.status})`);
      if (json.run) {
        setSelectedRunId(json.run.id);
        setNotice(`Run finished with status "${json.run.status}" (gate: ${json.run.gateStatus.toUpperCase()}).`);
      }
      if (json.comparison) setComparison(json.comparison);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start evaluation run.');
    }
  };

  const handleCancelRun = async (runId: string) => {
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/evaluations/runs/${runId}/cancel`, { method: 'POST' });
      if (!res.ok) throw new Error(`Cancel failed (${res.status})`);
      setNotice('Cancellation requested.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed.');
    }
  };

  const handleCompareRuns = async () => {
    if (!selectedRunId || !compareBaselineRunId) return;
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/evaluations/runs/${selectedRunId}/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baselineRunId: compareBaselineRunId }),
      });
      const json = (await res.json()) as EvalRegressionComparison & { error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message ?? `Comparison failed (${res.status})`);
      setComparison(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    }
  };

  const handleCreateBaseline = async () => {
    if (!selectedRunId || !baselineName.trim()) {
      setError('Select a completed run and enter a baseline name.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth('/api/v1/evaluations/baselines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evalRunId: selectedRunId,
          name: baselineName.trim(),
          notes: baselineNotes.trim() || undefined,
          activate: true,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message ?? `Baseline creation failed (${res.status})`);
      setBaselineName('');
      setBaselineNotes('');
      setNotice('Human-approved baseline saved and activated (no model/prompt auto-deployed).');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create baseline.');
    }
  };

  const handleActivateBaseline = async (id: string) => {
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/evaluations/baselines/${id}/activate`, { method: 'POST' });
      if (!res.ok) throw new Error(`Activation failed (${res.status})`);
      setNotice('Baseline version activated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed.');
    }
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth('/api/v1/evaluations/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultBudgetUsdCap: config.defaultBudgetUsdCap,
          defaultTokenBudget: config.defaultTokenBudget,
          maxConcurrency: config.maxConcurrency,
          itemTimeoutMs: config.itemTimeoutMs,
          defaultTopK: config.defaultTopK,
          llmJudgeAllowedByTenant: config.llmJudgeAllowedByTenant,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message ?? `Save failed (${res.status})`);
      setNotice('Evaluation configuration saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save config.');
    }
  };

  if (!canRead && !previewMode) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-6 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-3">
        <ShieldAlert className="w-5 h-5 shrink-0" />
        <span>AI Evaluation Center requires SUPER_ADMIN, ADMIN, or ANALYST permissions.</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-indigo-500" />
            AI Evaluation Center
          </h2>
          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
            Deterministic, reproducible quality benchmarks for models, prompts, RAG, and recorded snapshots. Zero automatic agent or MCP execution.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading || previewMode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh
        </button>
      </div>

      {/* Deterministic vs LLM-as-Judge notice */}
      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-900/60 p-3 flex flex-wrap items-center gap-3 text-[11px]">
        <span className="inline-flex items-center px-2 py-0.5 rounded font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          DETERMINISTIC
        </span>
        <span className="text-stone-600 dark:text-zinc-400">
          Recall@K, Precision@K, MRR, NDCG@K, Citation validity, Groundedness &amp; F1 are exact math (zero LLM cost).
        </span>
        <span className="inline-flex items-center px-2 py-0.5 rounded font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          LLM-AS-JUDGE (ESTIMATE)
        </span>
        <span className="text-stone-600 dark:text-zinc-400">
          Disabled by default; model estimates are <strong>not objective ground truth</strong>.
        </span>
      </div>

      {previewMode && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
          Preview mode is active. Sign in with PostgreSQL/API connected to manage datasets, execute evaluation runs, and approve baselines.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-stone-200 dark:border-zinc-800 pb-2">
        {(
          [
            ['datasets', 'Datasets & Versions', History],
            ['runs', 'Run Monitor & Compare', Play],
            ['metrics', 'RAG & Citation Metrics', FlaskConical],
            ['baselines', 'Baselines & Reports', GitCompare],
            ['config', 'Config & Thresholds', SlidersHorizontal],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === key
                ? 'bg-indigo-600 text-white'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Datasets & Versions */}
      {tab === 'datasets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Dataset Library</h3>
            {datasets.length === 0 ? (
              <p className="text-xs text-stone-500 py-4">No evaluation datasets created yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {datasets.map((ds) => (
                  <div
                    key={ds.id}
                    onClick={() => setSelectedDatasetId(ds.id)}
                    className={`rounded-lg border p-3 text-xs cursor-pointer transition-colors ${
                      selectedDatasetId === ds.id
                        ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                        : 'border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ds.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-[10px] uppercase">
                        {ds.targetType} · v{ds.latestVersionNumber}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1 flex items-center justify-between">
                      <span>{ds.itemCount} items · hash {ds.datasetSha256?.slice(0, 10)}…</span>
                      {canManage && !ds.archivedAt && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleArchiveDataset(ds.id);
                          }}
                          className="text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Archive
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {selectedDataset && (
              <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold">Version History — {selectedDataset.name}</h4>
                  <button
                    type="button"
                    onClick={() => void handleExportDataset()}
                    className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> Export Bundle
                  </button>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className="text-[11px] flex items-center justify-between rounded bg-stone-50 dark:bg-zinc-900 px-2.5 py-1.5"
                    >
                      <span>v{v.versionNumber} ({v.itemCount} items)</span>
                      <span className="font-mono text-stone-500">{v.datasetSha256.slice(0, 16)}…</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Create / Version / Import Dataset</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="dataset-slug"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Dataset name"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={newTargetType}
                onChange={(e) => setNewTargetType(e.target.value as EvalTargetType)}
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
              >
                <option value="rag">RAG Pipeline</option>
                <option value="model">Model Comparison</option>
                <option value="prompt">Prompt Comparison</option>
                <option value="agent">Agent Snapshot (Read-Only)</option>
                <option value="workflow">Workflow Snapshot (Read-Only)</option>
              </select>
              <input
                value={importExpectedHash}
                onChange={(e) => setImportExpectedHash(e.target.value)}
                placeholder="Optional expected SHA-256 (import)"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <textarea
              value={newItemsJson}
              onChange={(e) => setNewItemsJson(e.target.value)}
              rows={9}
              className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-2 text-[11px] font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canManage || previewMode}
                onClick={() => void handleCreateDataset(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Create Dataset
              </button>
              <button
                type="button"
                disabled={!canManage || previewMode}
                onClick={() => void handleCreateDataset(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Import Verified
              </button>
              {selectedDatasetId && (
                <button
                  type="button"
                  disabled={!canManage || previewMode}
                  onClick={() => void handleCreateVersion()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Save New Version
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Run Monitor & Model Comparison */}
      {tab === 'runs' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Launch Evaluation Run</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
              >
                <option value="">Select dataset…</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (v{d.latestVersionNumber})
                  </option>
                ))}
              </select>
              <select
                value={runTargetType}
                onChange={(e) => setRunTargetType(e.target.value as EvalTargetType)}
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
              >
                <option value="rag">RAG</option>
                <option value="model">Model</option>
                <option value="prompt">Prompt</option>
                <option value="agent">Agent Snapshot</option>
                <option value="workflow">Workflow Snapshot</option>
              </select>
              <input
                value={runBudgetUsd}
                onChange={(e) => setRunBudgetUsd(e.target.value)}
                placeholder="Budget USD cap"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <input
                value={runTopK}
                onChange={(e) => setRunTopK(e.target.value)}
                placeholder="Top K"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <input
                value={runPromptVersion}
                onChange={(e) => setRunPromptVersion(e.target.value)}
                placeholder="Prompt version"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <input
                value={runModelId}
                onChange={(e) => setRunModelId(e.target.value)}
                placeholder="Model ID (optional)"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <select
                  value={runBaselineId}
                  onChange={(e) => setRunBaselineId(e.target.value)}
                  className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                >
                  <option value="">No baseline gate</option>
                  {baselines.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (v{b.versionNumber})
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={runJudgeEnabled}
                    onChange={(e) => setRunJudgeEnabled(e.target.checked)}
                    disabled={!config?.llmJudgeAllowedByTenant}
                  />
                  Enable LLM-as-Judge (opt-in estimate)
                </label>
                {runJudgeEnabled && (
                  <input
                    value={runJudgeModel}
                    onChange={(e) => setRunJudgeModel(e.target.value)}
                    placeholder="Judge model"
                    className="rounded-lg border border-amber-300 dark:border-amber-700 bg-transparent px-2 py-1 text-xs"
                  />
                )}
              </div>
              <button
                type="button"
                disabled={!canManage || previewMode}
                onClick={() => void handleLaunchRun()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Start Eval Run
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Run History &amp; Model Comparison</h3>
              <div className="flex items-center gap-2">
                <select
                  value={compareBaselineRunId}
                  onChange={(e) => setCompareBaselineRunId(e.target.value)}
                  className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs"
                >
                  <option value="">Compare against run…</option>
                  {runs
                    .filter((r) => r.id !== selectedRunId)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.targetType} · {r.id.slice(0, 8)} · {r.status}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedRunId || !compareBaselineRunId}
                  onClick={() => void handleCompareRuns()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  <GitCompare className="w-3.5 h-3.5" /> Compare
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-stone-500 border-b border-stone-200 dark:border-zinc-800">
                  <tr>
                    <th className="text-left py-2 pr-2">Run</th>
                    <th className="text-left py-2 pr-2">Target</th>
                    <th className="text-left py-2 pr-2">Status</th>
                    <th className="text-left py-2 pr-2">Gate</th>
                    <th className="text-right py-2 pr-2">Recall@K</th>
                    <th className="text-right py-2 pr-2">Grounded</th>
                    <th className="text-right py-2 pr-2">Cost</th>
                    <th className="text-right py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRunId(r.id)}
                      className={`border-b border-stone-100 dark:border-zinc-900 cursor-pointer ${
                        selectedRunId === r.id ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      <td className="py-2 pr-2 font-mono text-[11px]">{r.id.slice(0, 8)}…</td>
                      <td className="py-2 pr-2 uppercase text-[10px]">
                        {r.targetType}
                        {r.reproducibilityJson?.promptVersion ? ` · ${r.reproducibilityJson.promptVersion}` : ''}
                      </td>
                      <td className="py-2 pr-2">{r.status}</td>
                      <td className="py-2 pr-2"><GateBadge status={r.gateStatus} /></td>
                      <td className="py-2 pr-2 text-right">{fmtPct(r.summaryMetricsJson?.deterministic.recallAtK)}</td>
                      <td className="py-2 pr-2 text-right">{fmtPct(r.summaryMetricsJson?.deterministic.groundedness)}</td>
                      <td className="py-2 pr-2 text-right">{fmtUsd(r.costUsdTotal)}</td>
                      <td className="py-2 text-right">
                        {canManage && r.status === 'running' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCancelRun(r.id);
                            }}
                            className="inline-flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                          >
                            <Square className="w-3 h-3" /> Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RAG & Citation Metrics */}
      {tab === 'metrics' && (
        <div className="space-y-4">
          {!selectedRun || !selectedRun.summaryMetricsJson ? (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-6 text-xs text-stone-500 text-center">
              Select a completed evaluation run in Run Monitor to inspect RAG, citation, and item-level metrics.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['Recall@K', fmtPct(selectedRun.summaryMetricsJson.deterministic.recallAtK)],
                  ['Precision@K', fmtPct(selectedRun.summaryMetricsJson.deterministic.precisionAtK)],
                  ['MRR', fmtPct(selectedRun.summaryMetricsJson.deterministic.mrr)],
                  ['NDCG@K', fmtPct(selectedRun.summaryMetricsJson.deterministic.ndcgAtK)],
                  ['Citation Precision', fmtPct(selectedRun.summaryMetricsJson.deterministic.citationPrecision)],
                  ['Citation Recall', fmtPct(selectedRun.summaryMetricsJson.deterministic.citationRecall)],
                  ['Citation Validity', fmtPct(selectedRun.summaryMetricsJson.deterministic.citationValidity)],
                  ['Groundedness', fmtPct(selectedRun.summaryMetricsJson.deterministic.groundedness)],
                ].map(([label, val]) => (
                  <div key={label} className="rounded-xl border border-stone-200 dark:border-zinc-800 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-stone-500">{label}</span>
                      <span className="text-[9px] font-semibold px-1 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        DET
                      </span>
                    </div>
                    <div className="text-lg font-semibold mt-1">{val}</div>
                  </div>
                ))}
              </div>

              {selectedRun.summaryMetricsJson.judge.enabled && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    LLM-as-Judge Estimates (NOT Objective Ground Truth)
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    {selectedRun.summaryMetricsJson.judge.disclaimer} · Model: {selectedRun.summaryMetricsJson.judge.judgeModel} · Prompt: {selectedRun.summaryMetricsJson.judge.judgePromptVersion}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                    <div>Relevance: <strong>{fmtPct(selectedRun.summaryMetricsJson.judge.avgRelevance)}</strong></div>
                    <div>Groundedness: <strong>{fmtPct(selectedRun.summaryMetricsJson.judge.avgGroundedness)}</strong></div>
                    <div>Completeness: <strong>{fmtPct(selectedRun.summaryMetricsJson.judge.avgCompleteness)}</strong></div>
                    <div>Hallucination Rate: <strong>{fmtPct(selectedRun.summaryMetricsJson.judge.hallucinationRate)}</strong></div>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-2">
                <h3 className="text-sm font-semibold">Per-Item Evaluation Drilldown</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-[11px] text-stone-500 border-b border-stone-200 dark:border-zinc-800">
                      <tr>
                        <th className="text-left py-2 pr-2">#</th>
                        <th className="text-left py-2 pr-2">Status</th>
                        <th className="text-right py-2 pr-2">Recall@K</th>
                        <th className="text-right py-2 pr-2">Cit. Valid</th>
                        <th className="text-right py-2 pr-2">Grounded</th>
                        <th className="text-right py-2 pr-2">Invalid Cites</th>
                        <th className="text-right py-2">Latency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((item) => (
                        <tr key={item.id} className="border-b border-stone-100 dark:border-zinc-900">
                          <td className="py-2 pr-2">{item.itemIndex + 1}</td>
                          <td className="py-2 pr-2">{item.status}</td>
                          <td className="py-2 pr-2 text-right">{fmtPct(item.deterministicMetrics.recallAtK)}</td>
                          <td className="py-2 pr-2 text-right">{fmtPct(item.deterministicMetrics.citationValidity)}</td>
                          <td className="py-2 pr-2 text-right">{fmtPct(item.deterministicMetrics.groundedness)}</td>
                          <td className="py-2 pr-2 text-right">{item.invalidCitationHandles.length}</td>
                          <td className="py-2 text-right">{item.latencyMs ?? 0}ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: Baselines & Regression Reports */}
      {tab === 'baselines' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Approve New Baseline (Human-Only)</h3>
            <p className="text-[11px] text-stone-500">
              Baselines never auto-deploy or auto-activate models or prompts. Only authorized human admins may approve baseline changes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={baselineName}
                onChange={(e) => setBaselineName(e.target.value)}
                placeholder="Baseline name (e.g. RAG Hybrid v1)"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <input
                value={baselineNotes}
                onChange={(e) => setBaselineNotes(e.target.value)}
                placeholder="Approval notes (optional)"
                className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={!canManage || previewMode || !selectedRunId}
                onClick={() => void handleCreateBaseline()}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Selected Run
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-2">
            <h3 className="text-sm font-semibold">Versioned Baselines</h3>
            {baselines.length === 0 ? (
              <p className="text-xs text-stone-500">No baselines approved yet.</p>
            ) : (
              <div className="space-y-2">
                {baselines.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg border border-stone-200 dark:border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold">{b.name}</span> · v{b.versionNumber} · {b.targetType}
                      <div className="text-[11px] text-stone-500 font-mono">
                        hash {b.datasetSha256.slice(0, 12)}… · run {b.evalRunId.slice(0, 8)}…
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.isActive ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-semibold">
                          ACTIVE
                        </span>
                      ) : canManage ? (
                        <button
                          type="button"
                          onClick={() => void handleActivateBaseline(b.id)}
                          className="px-2.5 py-1 rounded border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-[11px] cursor-pointer"
                        >
                          Activate
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {comparison && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Regression Comparison Report</h3>
                <GateBadge status={comparison.gateStatus} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-[11px] text-stone-500 border-b border-stone-200 dark:border-zinc-800">
                    <tr>
                      <th className="text-left py-2 pr-2">Metric</th>
                      <th className="text-right py-2 pr-2">Baseline</th>
                      <th className="text-right py-2 pr-2">Candidate</th>
                      <th className="text-right py-2 pr-2">Delta</th>
                      <th className="text-left py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.deltas.map((d) => (
                      <tr key={d.metric} className="border-b border-stone-100 dark:border-zinc-900">
                        <td className="py-1.5 pr-2 font-mono text-[11px]">{d.metric}</td>
                        <td className="py-1.5 pr-2 text-right">{d.baselineValue ?? '—'}</td>
                        <td className="py-1.5 pr-2 text-right">{d.candidateValue ?? '—'}</td>
                        <td className="py-1.5 pr-2 text-right">{d.delta ?? '—'}</td>
                        <td className="py-1.5 uppercase text-[10px] font-semibold">{d.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Config & Thresholds */}
      {tab === 'config' && config && (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-4 space-y-4">
          <h3 className="text-sm font-semibold">Tenant Evaluation Policy</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-stone-500">Default USD Budget Cap</span>
              <input
                type="number"
                step="0.01"
                value={config.defaultBudgetUsdCap}
                onChange={(e) =>
                  setConfig({ ...config, defaultBudgetUsdCap: Number(e.target.value) || 0.1 })
                }
                disabled={!canManage}
                className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-500">Max Concurrency (1–5)</span>
              <input
                type="number"
                min={1}
                max={5}
                value={config.maxConcurrency}
                onChange={(e) =>
                  setConfig({ ...config, maxConcurrency: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })
                }
                disabled={!canManage}
                className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-500">Default Top-K</span>
              <input
                type="number"
                min={1}
                max={20}
                value={config.defaultTopK}
                onChange={(e) =>
                  setConfig({ ...config, defaultTopK: Math.min(20, Math.max(1, Number(e.target.value) || 5)) })
                }
                disabled={!canManage}
                className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5"
              />
            </label>
          </div>

          <label className="flex items-start gap-2 text-xs rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-3">
            <input
              type="checkbox"
              checked={config.llmJudgeAllowedByTenant}
              onChange={(e) => setConfig({ ...config, llmJudgeAllowedByTenant: e.target.checked })}
              disabled={!canManage}
              className="mt-0.5"
            />
            <span>
              <strong>Allow opt-in LLM-as-Judge (default OFF)</strong> — Requires explicit human operator activation per run and strict USD/token budget caps. Scores are labeled as estimates, never objective ground truth.
            </span>
          </label>

          {canManage && (
            <button
              type="button"
              disabled={previewMode}
              onClick={() => void handleSaveConfig()}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              Save Policy
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default EvaluationCenter;
