import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  History,
  Layers,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_EVENT_TYPES,
  MARKETPLACE_SOURCES,
  type MarketplaceCategory,
  type MarketplaceCompatibilityReport,
  type MarketplaceEventType,
  type MarketplaceInstallationRecord,
  type MarketplacePackageEnvelope,
  type MarketplacePackageEventRecord,
  type MarketplacePackagePreview,
  type MarketplaceSource,
  type MarketplaceTemplateRecord,
  type MarketplaceTemplateVersionRecord,
  type PlatformRole,
  type WorkflowRecord,
} from '@sahar-ai/contracts';

interface MarketplaceCenterProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type TabKey = 'catalog' | 'import' | 'export' | 'installations' | 'history';

interface TemplateDetailPayload {
  template: MarketplaceTemplateRecord;
  version: MarketplaceTemplateVersionRecord | null;
  versions: MarketplaceTemplateVersionRecord[];
  compatibility: MarketplaceCompatibilityReport | null;
}

interface ExportPayload {
  envelope: MarketplacePackageEnvelope;
  canonicalJson: string;
  packageSha256: string;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mkt-install-${crypto.randomUUID()}`;
  }
  return `mkt-install-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatCategory(cat: string): string {
  return cat.replace(/_/g, ' ');
}

function statusTone(status: string): string {
  if (status === 'published' || status === 'passed' || status === 'allowed') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
  }
  if (status === 'disabled' || status === 'rejected' || status === 'denied' || status === 'error') {
    return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60';
  }
  return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
}

export const MarketplaceCenter: React.FC<MarketplaceCenterProps> = ({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}) => {
  const canAdmin = isSuperAdmin || userRole === 'ADMIN';
  const canExportWorkflow = canAdmin || userRole === 'OPERATOR';

  const [tab, setTab] = useState<TabKey>('catalog');
  const [backendMode, setBackendMode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Catalog filters & state
  const [templates, setTemplates] = useState<MarketplaceTemplateRecord[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MarketplaceCategory | ''>('');
  const [sourceFilter, setSourceFilter] = useState<MarketplaceSource | ''>('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'updated' | 'name' | 'category'>('updated');
  const [selectedDetail, setSelectedDetail] = useState<TemplateDetailPayload | null>(null);

  // Install modal state
  const [installOpen, setInstallOpen] = useState(false);
  const [installSlug, setInstallSlug] = useState('');
  const [installName, setInstallName] = useState('');

  // Import / Preview state
  const [importText, setImportText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [previewResult, setPreviewResult] = useState<MarketplacePackagePreview | null>(null);

  // Export Workflow state
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [exportWorkflowId, setExportWorkflowId] = useState('');
  const [exportCategory, setExportCategory] = useState<MarketplaceCategory>('general');
  const [exportSummary, setExportSummary] = useState('');
  const [exportSemver, setExportSemver] = useState('1.0.0');
  const [exportOutput, setExportOutput] = useState<ExportPayload | null>(null);

  // Installations & History state
  const [installations, setInstallations] = useState<MarketplaceInstallationRecord[]>([]);
  const [history, setHistory] = useState<MarketplacePackageEventRecord[]>([]);
  const [historyFilter, setHistoryFilter] = useState<MarketplaceEventType | ''>('');

  const showError = useCallback((err: unknown, fallback: string) => {
    const text = err instanceof Error ? err.message : fallback;
    setBanner({ kind: 'err', text });
  }, []);

  const readApiError = async (res: Response, fallback: string): Promise<string> => {
    try {
      const json = (await res.json()) as { error?: { message?: string; code?: string } };
      if (json?.error?.message) return `${json.error.code ? `[${json.error.code}] ` : ''}${json.error.message}`;
    } catch {
      // ignore json parse failure
    }
    return fallback;
  };

  const loadCatalog = useCallback(async () => {
    if (previewMode) return;
    setBusy(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (categoryFilter) qs.set('category', categoryFilter);
      if (sourceFilter) qs.set('source', sourceFilter);
      if (verifiedOnly) qs.set('verifiedOnly', 'true');
      qs.set('sort', sortBy);
      const res = await fetchWithAuth(`/api/v1/marketplace/templates?${qs.toString()}`);
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to load catalog'));
      const json = (await res.json()) as { data: MarketplaceTemplateRecord[]; backend?: string };
      setTemplates(Array.isArray(json.data) ? json.data : []);
      if (json.backend) setBackendMode(json.backend);
    } catch (err) {
      showError(err, 'Failed to load marketplace catalog');
    } finally {
      setBusy(false);
    }
  }, [previewMode, search, categoryFilter, sourceFilter, verifiedOnly, sortBy, fetchWithAuth, showError]);

  const loadTemplateDetail = useCallback(
    async (templateId: string) => {
      if (previewMode) return;
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetchWithAuth(`/api/v1/marketplace/templates/${templateId}`);
        if (!res.ok) throw new Error(await readApiError(res, 'Failed to load template details'));
        const json = (await res.json()) as TemplateDetailPayload;
        setSelectedDetail(json);
        setInstallSlug(`${json.template.slug}-draft`);
        setInstallName(`${json.template.name} (Draft)`);
        setInstallOpen(false);
      } catch (err) {
        showError(err, 'Failed to load template details');
      } finally {
        setBusy(false);
      }
    },
    [previewMode, fetchWithAuth, showError]
  );

  const loadInstallations = useCallback(async () => {
    if (previewMode) return;
    setBusy(true);
    try {
      const res = await fetchWithAuth('/api/v1/marketplace/installations?limit=50');
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to load installations'));
      const json = (await res.json()) as { data: MarketplaceInstallationRecord[] };
      setInstallations(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      showError(err, 'Failed to load installations');
    } finally {
      setBusy(false);
    }
  }, [previewMode, fetchWithAuth, showError]);

  const loadHistory = useCallback(async () => {
    if (previewMode) return;
    setBusy(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (historyFilter) qs.set('eventType', historyFilter);
      const res = await fetchWithAuth(`/api/v1/marketplace/history?${qs.toString()}`);
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to load history'));
      const json = (await res.json()) as { data: MarketplacePackageEventRecord[] };
      setHistory(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      showError(err, 'Failed to load history');
    } finally {
      setBusy(false);
    }
  }, [previewMode, historyFilter, fetchWithAuth, showError]);

  const loadWorkflows = useCallback(async () => {
    if (previewMode) return;
    try {
      const res = await fetchWithAuth('/api/v1/workflows?limit=50');
      if (!res.ok) return;
      const json = (await res.json()) as { data: WorkflowRecord[] };
      const list = Array.isArray(json.data) ? json.data : [];
      setWorkflows(list);
      if (!exportWorkflowId && list.length > 0) {
        setExportWorkflowId(list[0]!.id);
      }
    } catch {
      // ignore workflow list errors in marketplace export picker
    }
  }, [previewMode, exportWorkflowId, fetchWithAuth]);

  useEffect(() => {
    if (tab === 'catalog') void loadCatalog();
    if (tab === 'installations') void loadInstallations();
    if (tab === 'history') void loadHistory();
    if (tab === 'export') void loadWorkflows();
  }, [tab, loadCatalog, loadInstallations, loadHistory, loadWorkflows]);

  const parsePackageJson = (): unknown => {
    const trimmed = importText.trim();
    if (!trimmed) throw new Error('Paste a Marketplace package JSON envelope or upload a .json file.');
    return JSON.parse(trimmed);
  };

  const handleInspectPackage = async (mode: 'preview' | 'validate' | 'import') => {
    if (previewMode) return;
    setBanner(null);
    let parsed: unknown;
    try {
      parsed = parsePackageJson();
    } catch (err) {
      showError(err, 'Invalid JSON syntax');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'import') {
        const res = await fetchWithAuth('/api/v1/marketplace/templates/import', {
          method: 'POST',
          body: JSON.stringify({
            packageEnvelope: parsed,
            sourceLabel: sourceLabel.trim() || undefined,
          }),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: { message?: string; details?: { findings?: MarketplacePackagePreview['findings'] } };
          };
          if (errJson.error?.details?.findings) {
            setPreviewResult((prev) =>
              prev
                ? { ...prev, valid: false, findings: errJson.error!.details!.findings! }
                : null
            );
          }
          throw new Error(errJson.error?.message || 'Package import rejected');
        }
        const json = (await res.json()) as {
          template: MarketplaceTemplateRecord;
          preview: MarketplacePackagePreview;
        };
        setPreviewResult(json.preview);
        setBanner({
          kind: 'ok',
          text: `Imported "${json.template.name}" as draft (disabled, unverified).`,
        });
        void loadCatalog();
      } else {
        const endpoint =
          mode === 'preview'
            ? '/api/v1/marketplace/packages/preview'
            : '/api/v1/marketplace/packages/validate';
        const res = await fetchWithAuth(endpoint, {
          method: 'POST',
          body: JSON.stringify({ packageEnvelope: parsed }),
        });
        if (!res.ok) throw new Error(await readApiError(res, `Package ${mode} failed`));
        const json = (await res.json()) as MarketplacePackagePreview;
        setPreviewResult(json);
        setBanner({
          kind: json.valid ? 'ok' : 'err',
          text: json.valid
            ? `Package ${mode} passed (${json.nodeCount} nodes, SHA-256 verified: ${json.digestValid ? 'yes' : 'no'}).`
            : `Package ${mode} reported ${json.findings.filter((f) => f.severity === 'error').length} error(s).`,
        });
      }
    } catch (err) {
      showError(err, `Package ${mode} failed`);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 524_288) {
      setBanner({ kind: 'err', text: 'Package file exceeds 512 KB limit.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(typeof reader.result === 'string' ? reader.result : '');
      setBanner({ kind: 'ok', text: `Loaded ${file.name} (${file.size} bytes).` });
    };
    reader.readAsText(file);
  };

  const handleInstallTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail || previewMode) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/marketplace/templates/${selectedDetail.template.id}/install`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': makeIdempotencyKey() },
          body: JSON.stringify({
            versionId: selectedDetail.version?.id,
            slug: installSlug.trim(),
            name: installName.trim() || undefined,
          }),
        }
      );
      if (!res.ok) throw new Error(await readApiError(res, 'Template installation failed'));
      const json = (await res.json()) as {
        draftWorkflow: WorkflowRecord;
        replayed: boolean;
      };
      setInstallOpen(false);
      setBanner({
        kind: 'ok',
        text: `Installed "${json.draftWorkflow.name}" as disabled draft workflow (${json.draftWorkflow.slug}).`,
      });
      void loadInstallations();
    } catch (err) {
      showError(err, 'Template installation failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishTemplate = async (scope: 'internal' | 'platform') => {
    if (!selectedDetail?.version || previewMode) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/marketplace/templates/${selectedDetail.template.id}/publish`,
        {
          method: 'POST',
          body: JSON.stringify({
            versionId: selectedDetail.version.id,
            scope,
          }),
        }
      );
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to publish template'));
      setBanner({
        kind: 'ok',
        text: `Published version ${selectedDetail.version.versionSemver} to ${scope} catalog.`,
      });
      await loadTemplateDetail(selectedDetail.template.id);
      await loadCatalog();
    } catch (err) {
      showError(err, 'Failed to publish template');
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTemplate = async () => {
    if (!selectedDetail || previewMode) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/marketplace/templates/${selectedDetail.template.id}/disable`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'Disabled from Marketplace Center UI' }),
        }
      );
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to disable template'));
      setBanner({ kind: 'ok', text: `Template "${selectedDetail.template.name}" disabled.` });
      await loadTemplateDetail(selectedDetail.template.id);
      await loadCatalog();
    } catch (err) {
      showError(err, 'Failed to disable template');
    } finally {
      setBusy(false);
    }
  };

  const handleExportTemplate = async (templateId: string, versionId?: string) => {
    if (previewMode) return;
    setBusy(true);
    setBanner(null);
    try {
      const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
      const res = await fetchWithAuth(`/api/v1/marketplace/templates/${templateId}/export${qs}`);
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to export template'));
      const json = (await res.json()) as ExportPayload;
      setExportOutput(json);
      setTab('export');
      setBanner({ kind: 'ok', text: `Exported portable package (SHA-256: ${json.packageSha256.slice(0, 12)}…).` });
    } catch (err) {
      showError(err, 'Failed to export template');
    } finally {
      setBusy(false);
    }
  };

  const handleExportWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exportWorkflowId || previewMode) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchWithAuth('/api/v1/marketplace/workflows/export', {
        method: 'POST',
        body: JSON.stringify({
          workflowId: exportWorkflowId,
          category: exportCategory,
          versionSemver: exportSemver.trim() || '1.0.0',
          summary: exportSummary.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Failed to export workflow'));
      const json = (await res.json()) as ExportPayload;
      setExportOutput(json);
      setBanner({
        kind: 'ok',
        text: `Exported secret-stripped package (SHA-256: ${json.packageSha256.slice(0, 12)}…).`,
      });
    } catch (err) {
      showError(err, 'Failed to export workflow');
    } finally {
      setBusy(false);
    }
  };

  const downloadExport = () => {
    if (!exportOutput) return;
    const blob = new Blob([exportOutput.canonicalJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportOutput.envelope.manifest.metadata.slug}-${exportOutput.envelope.manifest.metadata.versionSemver}.sahar-pkg.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyExport = async () => {
    if (!exportOutput || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(exportOutput.canonicalJson);
      setBanner({ kind: 'ok', text: 'Copied canonical package JSON to clipboard.' });
    } catch {
      setBanner({ kind: 'err', text: 'Clipboard access denied.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-stone-700 dark:text-zinc-200" />
            <h1 className="text-xl font-semibold tracking-tight">Automation Marketplace</h1>
            {backendMode && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-stone-200 dark:border-zinc-700 text-stone-500 dark:text-zinc-400">
                {backendMode}
              </span>
            )}
          </div>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            Internal catalog and portable, secret-stripped workflow packages. Imported and installed items always start disabled as drafts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'catalog') void loadCatalog();
            if (tab === 'installations') void loadInstallations();
            if (tab === 'history') void loadHistory();
            if (tab === 'export') void loadWorkflows();
          }}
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
          <span>Read-only UI preview — authenticate with the API backend to browse, validate, import, or install templates.</span>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            banner.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="underline opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-stone-200 dark:border-zinc-800 pb-2">
        {(
          [
            { key: 'catalog', label: 'Catalog', icon: Layers },
            { key: 'import', label: 'Import / Preview', icon: Upload },
            { key: 'export', label: 'Export Workflow', icon: Download },
            { key: 'installations', label: 'Installations', icon: PackageCheck },
            { key: 'history', label: 'History', icon: History },
          ] as Array<{ key: TabKey; label: string; icon: React.FC<{ className?: string }> }>
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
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

      {/* TAB: CATALOG */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {/* Filters */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap gap-2 items-center">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search templates…"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as MarketplaceCategory | '')}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="">All categories</option>
                {MARKETPLACE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as MarketplaceSource | '')}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="">All sources</option>
                {MARKETPLACE_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'updated' | 'name' | 'category')}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="updated">Sort: Updated</option>
                <option value="name">Sort: Name</option>
                <option value="category">Sort: Category</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                />
                Verified only
              </label>
            </div>

            {templates.length === 0 ? (
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-stone-500">
                No templates match the current filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {templates.map((tpl) => {
                  const active = selectedDetail?.template.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => void loadTemplateDetail(tpl.id)}
                      className={`text-left rounded-xl border p-4 space-y-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-stone-900 dark:border-zinc-100 bg-stone-50 dark:bg-zinc-800/70'
                          : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-stone-400 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-medium text-sm">{tpl.name}</div>
                        {tpl.sourceVerified ? (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60 shrink-0">
                            <ShieldCheck className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60 shrink-0">
                            <ShieldAlert className="w-3 h-3" />
                            Unverified
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-2">{tpl.summary}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                          {formatCategory(tpl.category)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                          {tpl.source.replace(/_/g, ' ')}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border ${statusTone(tpl.status)}`}>
                          {tpl.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail panel */}
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4 h-fit">
            {!selectedDetail ? (
              <div className="py-10 text-center text-xs text-stone-500">
                Select a template to inspect capabilities, SHA-256 integrity, and compatibility.
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">{selectedDetail.template.name}</h2>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${statusTone(selectedDetail.template.status)}`}>
                      {selectedDetail.template.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-stone-400">{selectedDetail.template.slug}</div>
                  <p className="text-xs text-stone-600 dark:text-zinc-300 pt-1">
                    {selectedDetail.template.description || selectedDetail.template.summary}
                  </p>
                </div>

                {selectedDetail.version && (
                  <div className="space-y-2 border-t border-stone-100 dark:border-zinc-800 pt-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-stone-500">Version</span>
                      <span className="font-mono">{selectedDetail.version.versionSemver}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">SHA-256</span>
                      <span className="font-mono text-[10px] truncate max-w-[160px]" title={selectedDetail.version.packageSha256}>
                        {selectedDetail.version.packageSha256.slice(0, 16)}…
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Security scan</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border ${statusTone(selectedDetail.version.securityScanStatus)}`}>
                        {selectedDetail.version.securityScanStatus}
                      </span>
                    </div>
                    <div className="space-y-1 pt-1">
                      <div className="text-[11px] font-medium text-stone-500">Required Permissions</div>
                      <div className="flex flex-wrap gap-1">
                        {selectedDetail.version.manifestJson.capabilities.requiredPermissions.map((p) => (
                          <span key={p} className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 font-mono">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                    {selectedDetail.version.requiredMcpTools.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <div className="text-[11px] font-medium text-stone-500">Required MCP Tools</div>
                        <div className="flex flex-wrap gap-1">
                          {selectedDetail.version.requiredMcpTools.map((t) => (
                            <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-mono">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {selectedDetail.compatibility && (
                  <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5 text-[11px] space-y-1">
                    <div className="flex items-center justify-between font-medium">
                      <span>Compatibility</span>
                      <span className={selectedDetail.compatibility.compatible ? 'text-emerald-600' : 'text-red-600'}>
                        {selectedDetail.compatibility.compatible ? 'Compatible' : 'Needs Review'}
                      </span>
                    </div>
                    <div>DAG Valid: {selectedDetail.compatibility.dagValid ? 'Yes' : 'No'}</div>
                    <div>Approval Gate for Writes: {selectedDetail.compatibility.requiresApprovalForWrites ? 'Required' : 'Optional'}</div>
                    {selectedDetail.compatibility.missingMcpTools.length > 0 && (
                      <div className="text-amber-700 dark:text-amber-300">
                        Missing MCP tools: {selectedDetail.compatibility.missingMcpTools.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-2 border-t border-stone-100 dark:border-zinc-800">
                  {canAdmin && selectedDetail.template.status !== 'disabled' && (
                    <button
                      type="button"
                      onClick={() => setInstallOpen((v) => !v)}
                      disabled={busy || previewMode}
                      className="w-full py-2 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      Install as Disabled Draft
                    </button>
                  )}

                  {installOpen && (
                    <form onSubmit={handleInstallTemplate} className="rounded-lg border border-stone-200 dark:border-zinc-700 p-3 space-y-2">
                      <div className="text-[11px] text-stone-500">
                        Creates a disabled draft workflow (`isEnabled: false`, triggers OFF, approval gates ON).
                      </div>
                      <input
                        required
                        value={installSlug}
                        onChange={(e) => setInstallSlug(e.target.value)}
                        placeholder="workflow-slug"
                        className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-zinc-700 bg-transparent text-xs font-mono"
                      />
                      <input
                        value={installName}
                        onChange={(e) => setInstallName(e.target.value)}
                        placeholder="Workflow display name"
                        className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        Confirm Draft Install
                      </button>
                    </form>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleExportTemplate(selectedDetail.template.id, selectedDetail.version?.id)}
                    disabled={busy || previewMode}
                    className="w-full py-1.5 px-3 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Package JSON
                  </button>

                  {canAdmin && selectedDetail.version && selectedDetail.template.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => void handlePublishTemplate('internal')}
                      disabled={busy || previewMode}
                      className="w-full py-1.5 px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer disabled:opacity-50"
                    >
                      Publish to Internal Catalog
                    </button>
                  )}

                  {isSuperAdmin && selectedDetail.version && selectedDetail.template.source !== 'platform_curated' && (
                    <button
                      type="button"
                      onClick={() => void handlePublishTemplate('platform')}
                      disabled={busy || previewMode}
                      className="w-full py-1.5 px-3 rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer disabled:opacity-50"
                    >
                      Publish & Verify Globally (SUPER_ADMIN)
                    </button>
                  )}

                  {canAdmin && selectedDetail.template.status !== 'disabled' && (
                    <button
                      type="button"
                      onClick={() => void handleDisableTemplate()}
                      disabled={busy || previewMode}
                      className="w-full py-1.5 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Disable Template
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB: IMPORT / PREVIEW */}
      {tab === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Package Envelope JSON</h2>
              <label className="text-xs px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer">
                Upload .json
                <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"manifest": {...}, "packageSha256": "..."}'
              rows={14}
              className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 p-3 text-xs font-mono"
            />
            <input
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="Optional source label (e.g. Internal QA Export)"
              className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleInspectPackage('preview')}
                disabled={busy || previewMode}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview (No Write)
              </button>
              <button
                type="button"
                onClick={() => void handleInspectPackage('validate')}
                disabled={busy || previewMode}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Validate Integrity
              </button>
              {canAdmin && (
                <button
                  type="button"
                  onClick={() => void handleInspectPackage('import')}
                  disabled={busy || previewMode}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import as Unverified Draft
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <h2 className="text-sm font-semibold">Security & Integrity Inspection</h2>
            {!previewResult ? (
              <div className="py-12 text-center text-xs text-stone-500">
                Run Preview or Validate Integrity to inspect schema version, SHA-256 digest, forbidden patterns, secrets, and DAG validity.
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[10px] text-stone-500">Overall Valid</div>
                    <div className={`font-semibold ${previewResult.valid ? 'text-emerald-600' : 'text-red-600'}`}>
                      {previewResult.valid ? 'PASS' : 'REJECTED'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[10px] text-stone-500">SHA-256 Match</div>
                    <div className={`font-semibold ${previewResult.digestValid ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {previewResult.digestValid ? 'Verified' : 'Mismatch / Missing'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[10px] text-stone-500">DAG Valid</div>
                    <div className="font-semibold">{previewResult.compatibility.dagValid ? 'Yes' : 'No'}</div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[10px] text-stone-500">Nodes / Edges</div>
                    <div className="font-semibold">
                      {previewResult.nodeCount} / {previewResult.edgeCount}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5 space-y-1">
                  <div className="text-[10px] text-stone-500">Computed SHA-256</div>
                  <div className="font-mono text-[10px] break-all">{previewResult.computedSha256}</div>
                </div>

                <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-2.5 text-[11px] text-amber-800 dark:text-amber-300">
                  Import safety guarantee: <span className="font-mono">status=draft</span>,{' '}
                  <span className="font-mono">isEnabled=false</span>,{' '}
                  <span className="font-mono">sourceVerified=false</span>,{' '}
                  <span className="font-mono">triggersEnabled=false</span>.
                </div>

                <div className="space-y-1.5">
                  <div className="font-medium">Findings ({previewResult.findings.length})</div>
                  {previewResult.findings.length === 0 ? (
                    <div className="text-emerald-600 text-[11px]">No security, secret, or DAG findings.</div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto space-y-1.5">
                      {previewResult.findings.map((f, idx) => (
                        <div
                          key={`${f.code}-${idx}`}
                          className={`rounded-lg border p-2 text-[11px] ${
                            f.severity === 'error'
                              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'
                          }`}
                        >
                          <div className="font-mono font-semibold">{f.code}</div>
                          <div>{f.message}</div>
                          {f.path && <div className="font-mono opacity-75">{f.path}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: EXPORT WORKFLOW */}
      {tab === 'export' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleExportWorkflow}
            className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3 h-fit"
          >
            <h2 className="text-sm font-semibold">Export Tenant Workflow as Portable Package</h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              Strips secrets, vault references, tenant IDs, and user IDs before generating a deterministic SHA-256 package envelope.
            </p>
            <div className="space-y-1">
              <label className="text-[11px] text-stone-500">Workflow</label>
              <select
                value={exportWorkflowId}
                onChange={(e) => setExportWorkflowId(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                {workflows.length === 0 ? (
                  <option value="">No workflows available</option>
                ) : (
                  workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name} ({wf.slug})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-stone-500">Category</label>
                <select
                  value={exportCategory}
                  onChange={(e) => setExportCategory(e.target.value as MarketplaceCategory)}
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                >
                  {MARKETPLACE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {formatCategory(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-stone-500">Semver</label>
                <input
                  value={exportSemver}
                  onChange={(e) => setExportSemver(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-stone-500">Summary (optional)</label>
              <input
                value={exportSummary}
                onChange={(e) => setExportSummary(e.target.value)}
                placeholder="Portable automation package summary"
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={!canExportWorkflow || !exportWorkflowId || busy || previewMode}
              className="w-full py-2 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Generate Secret-Stripped Package
            </button>
          </form>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Exported Package Output</h2>
              {exportOutput && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyExport()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={downloadExport}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              )}
            </div>
            {!exportOutput ? (
              <div className="py-12 text-center text-xs text-stone-500">
                Export a template or tenant workflow to view canonical JSON and SHA-256 digest.
              </div>
            ) : (
              <>
                <div className="text-[10px] font-mono break-all rounded-lg border border-stone-200 dark:border-zinc-800 p-2">
                  SHA-256: {exportOutput.packageSha256}
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 p-3 text-[11px] font-mono">
                  {exportOutput.canonicalJson}
                </pre>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB: INSTALLATIONS */}
      {tab === 'installations' && (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
              <tr>
                <th className="px-4 py-2.5">Installation ID</th>
                <th className="px-4 py-2.5">Template ID</th>
                <th className="px-4 py-2.5">Draft Workflow ID</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
              {installations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                    No template installations recorded yet.
                  </td>
                </tr>
              ) : (
                installations.map((inst) => (
                  <tr key={inst.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{inst.id.slice(0, 8)}…</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{inst.templateId.slice(0, 8)}…</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {inst.installedWorkflowId ? `${inst.installedWorkflowId.slice(0, 8)}…` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] ${statusTone(inst.status)}`}>
                        {inst.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-stone-500">{new Date(inst.createdAt).toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: HISTORY */}
      {tab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value as MarketplaceEventType | '')}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">All event types</option>
              {MARKETPLACE_EVENT_TYPES.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-[11px] text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Outcome</th>
                  <th className="px-4 py-2.5">SHA-256</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                      No marketplace audit events yet.
                    </td>
                  </tr>
                ) : (
                  history.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-2.5 font-medium">{ev.eventType}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${statusTone(ev.outcome)}`}>
                          {ev.outcome}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[10px]">
                        {ev.packageSha256 ? `${ev.packageSha256.slice(0, 12)}…` : '—'}
                      </td>
                      <td className="px-4 py-2.5">{ev.actorRole}</td>
                      <td className="px-4 py-2.5 text-stone-500">{new Date(ev.createdAt).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default MarketplaceCenter;
