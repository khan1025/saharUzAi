import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  Trash2,
  ShieldCheck,
  Search,
  Activity,
  GitBranch,
  BarChart3,
  Power,
} from 'lucide-react';
import type {
  ProviderPublicRecord,
  RoutingDecision,
  UsageSummaryDto,
  VaultStatusDto,
} from '@sahar-ai/contracts';

interface Props {
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

const PROVIDER_MONOGRAMS: Record<string, string> = {
  gemini: 'G',
  anthropic: 'A',
  openai: 'O',
  deepseek: 'D',
  groq: 'Gq',
  openrouter: 'OR',
};

function statusBadgeClasses(status: string): string {
  switch (status) {
    case 'connected':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60';
    case 'error':
      return 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-900/60';
    case 'degraded':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-900/60';
    case 'disconnected':
      return 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200 dark:border-sky-900/60';
    default:
      return 'bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-400 border-stone-200 dark:border-zinc-700';
  }
}

export const ProvidersControlCenter: React.FC<Props> = ({
  fetchWithAuth,
  isSuperAdmin,
  previewMode,
}) => {
  const [providers, setProviders] = useState<ProviderPublicRecord[]>([]);
  const [vaultStatus, setVaultStatus] = useState<VaultStatusDto | null>(null);
  const [usage, setUsage] = useState<UsageSummaryDto | null>(null);
  const [routingLogs, setRoutingLogs] = useState<RoutingDecision[]>([]);
  const [loading, setLoading] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Write-only API key inputs (NEVER persisted to browser storage)
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);

  // Add manual model state
  const [manualModelDraft, setManualModelDraft] = useState({
    modelId: '',
    displayName: '',
    contextWindow: '',
    inputCostPer1m: '',
    outputCostPer1m: '',
    pricingVerified: false,
  });

  // Add custom provider modal state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customDraft, setCustomDraft] = useState({
    slug: '',
    displayName: '',
    adapterType: 'custom_openai' as 'custom_openai' | 'custom_http',
    baseUrl: '',
    apiKey: '',
    selectedModelId: '',
    endpointPath: '/generate',
    responseTextPath: 'text',
  });

  const loadAll = useCallback(async () => {
    if (!isSuperAdmin || previewMode) return;
    setLoading(true);
    try {
      const [provRes, usageRes, routeRes] = await Promise.all([
        fetchWithAuth('/api/v1/providers'),
        fetchWithAuth('/api/v1/providers/usage/summary'),
        fetchWithAuth('/api/v1/providers/routing/logs'),
      ]);
      if (provRes.ok) {
        const data = await provRes.json();
        setProviders(Array.isArray(data.providers) ? data.providers : []);
        setVaultStatus(data.vault ?? null);
      } else {
        const err = await provRes.json().catch(() => null);
        setBanner({ type: 'error', text: err?.error?.message ?? 'Failed to load providers.' });
      }
      if (usageRes.ok) {
        setUsage(await usageRes.json());
      }
      if (routeRes.ok) {
        const r = await routeRes.json();
        setRoutingLogs(Array.isArray(r.decisions) ? r.decisions : []);
      }
    } catch {
      setBanner({ type: 'error', text: 'API server is unreachable.' });
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth, isSuperAdmin, previewMode]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveKey = async (slug: string) => {
    const apiKey = (keyDrafts[slug] ?? '').trim();
    if (apiKey.length < 4) {
      setBanner({ type: 'error', text: 'API key must be at least 4 characters.' });
      return;
    }
    setBusySlug(slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}/key`, {
        method: 'PUT',
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ type: 'error', text: data?.error?.message ?? 'Failed to store API key.' });
        return;
      }
      // Clear plaintext draft immediately after write-only upload
      setKeyDrafts((prev) => ({ ...prev, [slug]: '' }));
      setBanner({ type: 'ok', text: `API key encrypted and stored in Vault (${data?.key?.maskedHint}).` });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleDeleteKey = async (slug: string) => {
    setBusySlug(slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}/key`, { method: 'DELETE' });
      if (!res.ok) {
        setBanner({ type: 'error', text: 'Failed to delete key from Vault.' });
        return;
      }
      setBanner({ type: 'ok', text: `Removed Vault key for ${slug}.` });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleToggleEnabled = async (provider: ProviderPublicRecord) => {
    setBusySlug(provider.slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${provider.slug}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !provider.isEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setBanner({ type: 'error', text: data?.error?.message ?? 'Failed to update provider state.' });
        return;
      }
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleSelectModel = async (slug: string, modelId: string) => {
    setBusySlug(slug);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}`, {
        method: 'PATCH',
        body: JSON.stringify({ selectedModelId: modelId || null }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleTestConnection = async (slug: string) => {
    setBusySlug(slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}/test`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (data?.result?.ok) {
        setBanner({
          type: 'ok',
          text: `${slug} connection verified (${data.result.latencyMs}ms).`,
        });
      } else {
        setBanner({
          type: 'error',
          text: `${slug}: ${data?.result?.error?.message ?? data?.error?.message ?? 'Connection test failed.'}`,
        });
      }
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleDiscoverModels = async (slug: string) => {
    setBusySlug(slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}/discover-models`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ type: 'error', text: data?.error?.message ?? 'Model discovery failed.' });
        return;
      }
      setBanner({
        type: 'ok',
        text: data.supported
          ? `Discovered ${data.discoveredCount} model(s) from ${slug}.`
          : `${slug} does not support live model discovery; add models manually.`,
      });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleAddManualModel = async (slug: string) => {
    if (!manualModelDraft.modelId.trim() || !manualModelDraft.displayName.trim()) {
      setBanner({ type: 'error', text: 'Model ID and display name are required.' });
      return;
    }
    setBusySlug(slug);
    setBanner(null);
    try {
      const res = await fetchWithAuth(`/api/v1/providers/${slug}/models`, {
        method: 'POST',
        body: JSON.stringify({
          modelId: manualModelDraft.modelId.trim(),
          displayName: manualModelDraft.displayName.trim(),
          contextWindow: manualModelDraft.contextWindow
            ? Number(manualModelDraft.contextWindow)
            : null,
          inputCostPer1m: manualModelDraft.inputCostPer1m
            ? Number(manualModelDraft.inputCostPer1m)
            : null,
          outputCostPer1m: manualModelDraft.outputCostPer1m
            ? Number(manualModelDraft.outputCostPer1m)
            : null,
          pricingVerified: manualModelDraft.pricingVerified,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ type: 'error', text: data?.error?.message ?? 'Failed to add model.' });
        return;
      }
      setManualModelDraft({
        modelId: '',
        displayName: '',
        contextWindow: '',
        inputCostPer1m: '',
        outputCostPer1m: '',
        pricingVerified: false,
      });
      setBanner({ type: 'ok', text: `Model registered for ${slug}.` });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleRotateVault = async () => {
    setBusySlug('__vault__');
    setBanner(null);
    try {
      const res = await fetchWithAuth('/api/v1/providers/vault/rotate', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ type: 'error', text: data?.error?.message ?? 'Vault rotation failed.' });
        return;
      }
      setBanner({
        type: 'ok',
        text: `Re-encrypted ${data.rotatedCount} vault entry(ies) under key v${data.activeKeyVersion}.`,
      });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  const handleCreateCustomProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusySlug('__custom__');
    setBanner(null);
    try {
      const payload: Record<string, unknown> = {
        slug: customDraft.slug.trim().toLowerCase(),
        displayName: customDraft.displayName.trim(),
        adapterType: customDraft.adapterType,
        baseUrl: customDraft.baseUrl.trim(),
        ...(customDraft.apiKey.trim() ? { apiKey: customDraft.apiKey.trim() } : {}),
        ...(customDraft.selectedModelId.trim()
          ? { selectedModelId: customDraft.selectedModelId.trim() }
          : {}),
      };
      if (customDraft.adapterType === 'custom_http') {
        payload.customHttpMapping = {
          endpointPath: customDraft.endpointPath.trim() || '/generate',
          method: 'POST',
          bodyTemplate: 'openai_messages',
          responseTextPath: customDraft.responseTextPath.trim() || 'text',
        };
      }
      const res = await fetchWithAuth('/api/v1/providers/custom', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ type: 'error', text: data?.error?.message ?? 'Failed to add custom provider.' });
        return;
      }
      setCustomDraft({
        slug: '',
        displayName: '',
        adapterType: 'custom_openai',
        baseUrl: '',
        apiKey: '',
        selectedModelId: '',
        endpointPath: '/generate',
        responseTextPath: 'text',
      });
      setShowCustomForm(false);
      setBanner({ type: 'ok', text: `Custom provider "${data.provider.slug}" added.` });
      await loadAll();
    } finally {
      setBusySlug(null);
    }
  };

  if (previewMode || !isSuperAdmin) {
    return (
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
        Provider configuration, API Key Vault, and routing analytics require an authenticated SUPER_ADMIN session.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">AI Providers &amp; Secure Vault</h2>
          <p className="text-xs text-stone-500 dark:text-zinc-400">
            Write-only AES-256-GCM envelope encryption. Keys are never echoed back to the browser.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Provider
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Vault Status + Usage Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Secret Vault (AES-256-GCM)</span>
            </div>
            {vaultStatus ? (
              <div className="text-[11px] text-stone-500 dark:text-zinc-400 space-y-0.5">
                <div>
                  Storage: <span className="font-mono text-stone-700 dark:text-zinc-200">{vaultStatus.storageMode}</span> · Key:{' '}
                  <span className="font-mono text-stone-700 dark:text-zinc-200">{vaultStatus.masterKeySource}</span> (v{vaultStatus.activeKeyVersion})
                </div>
                <div>{vaultStatus.entriesCount} encrypted secret(s)</div>
              </div>
            ) : (
              <div className="text-[11px] text-stone-400">Loading vault status…</div>
            )}
          </div>
          <button
            type="button"
            onClick={handleRotateVault}
            disabled={busySlug === '__vault__'}
            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer disabled:opacity-50"
          >
            Rotate Keys
          </button>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <BarChart3 className="w-4 h-4 text-stone-600 dark:text-zinc-300" />
            <span>Usage &amp; Cost Telemetry</span>
          </div>
          {usage ? (
            <div className="text-[11px] text-stone-500 dark:text-zinc-400 grid grid-cols-2 gap-x-4 gap-y-0.5">
              <div>Requests: <span className="font-mono text-stone-800 dark:text-zinc-200">{usage.totalRequests}</span> ({usage.errorRequests} err)</div>
              <div>Tokens: <span className="font-mono text-stone-800 dark:text-zinc-200">{usage.totalInputTokens + usage.totalOutputTokens}</span></div>
              <div>Actual: <span className="font-mono text-stone-800 dark:text-zinc-200">${usage.totalActualCostUsd.toFixed(4)}</span></div>
              <div>Est.: <span className="font-mono text-stone-800 dark:text-zinc-200">${usage.totalEstimatedCostUsd.toFixed(4)}</span></div>
            </div>
          ) : (
            <div className="text-[11px] text-stone-400">No usage recorded yet.</div>
          )}
        </div>
      </div>

      {/* Custom Provider Creation Form */}
      {showCustomForm && (
        <form
          onSubmit={handleCreateCustomProvider}
          className="rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 space-y-3"
        >
          <div className="text-xs font-semibold">Register Custom Provider (SSRF-Guarded)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <input
              required
              placeholder="slug (e.g. my-vllm)"
              value={customDraft.slug}
              onChange={(e) => setCustomDraft({ ...customDraft, slug: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              required
              placeholder="Display Name"
              value={customDraft.displayName}
              onChange={(e) => setCustomDraft({ ...customDraft, displayName: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <select
              value={customDraft.adapterType}
              onChange={(e) =>
                setCustomDraft({
                  ...customDraft,
                  adapterType: e.target.value as 'custom_openai' | 'custom_http',
                })
              }
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="custom_openai">Custom OpenAI-Compatible</option>
              <option value="custom_http">Custom HTTP Endpoint</option>
            </select>
            <input
              required
              placeholder="https://api.example.com/v1"
              value={customDraft.baseUrl}
              onChange={(e) => setCustomDraft({ ...customDraft, baseUrl: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              type="password"
              autoComplete="off"
              placeholder="API Key (optional, stored write-only in Vault)"
              value={customDraft.apiKey}
              onChange={(e) => setCustomDraft({ ...customDraft, apiKey: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              placeholder="Default model ID (optional)"
              value={customDraft.selectedModelId}
              onChange={(e) => setCustomDraft({ ...customDraft, selectedModelId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            {customDraft.adapterType === 'custom_http' && (
              <>
                <input
                  placeholder="Endpoint Path (/generate)"
                  value={customDraft.endpointPath}
                  onChange={(e) => setCustomDraft({ ...customDraft, endpointPath: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
                />
                <input
                  placeholder="Response Text Dot-Path (e.g. output.text)"
                  value={customDraft.responseTextPath}
                  onChange={(e) =>
                    setCustomDraft({ ...customDraft, responseTextPath: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
                />
              </>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busySlug === '__custom__'}
              className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Create Provider
            </button>
          </div>
        </form>
      )}

      {/* Provider Cards */}
      <div className="space-y-3">
        {providers.map((p) => {
          const isBusy = busySlug === p.slug;
          const expanded = expandedSlug === p.slug;
          return (
            <div
              key={p.slug}
              className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold text-xs flex items-center justify-center shrink-0">
                    {PROVIDER_MONOGRAMS[p.adapterType] ?? p.slug.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{p.displayName}</span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md border uppercase ${statusBadgeClasses(
                          p.health.status
                        )}`}
                      >
                        {p.health.status}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                        key:{p.keySource}
                        {p.maskedKeyHint ? ` ${p.maskedKeyHint}` : ''}
                      </span>
                      {p.health.circuitState !== 'closed' && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                          circuit:{p.health.circuitState}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5">
                      adapter: <span className="font-mono">{p.adapterType}</span>
                      {p.health.lastSuccessAt && (
                        <> · Last OK: {new Date(p.health.lastSuccessAt).toLocaleTimeString()}</>
                      )}
                      {p.health.latencyMs !== null && <> · {p.health.latencyMs}ms</>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleTestConnection(p.slug)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    Test
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleEnabled(p)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                      p.isEnabled
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-400'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {p.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              {p.health.lastError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-[11px] text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {p.health.lastErrorCode ? `[${p.health.lastErrorCode}] ` : ''}
                    {p.health.lastError}
                  </span>
                </div>
              )}

              {/* Capabilities */}
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {Object.entries(p.capabilities)
                  .filter(([, enabled]) => enabled)
                  .map(([cap]) => (
                    <span
                      key={cap}
                      className="px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300 font-medium"
                    >
                      {cap}
                    </span>
                  ))}
              </div>

              {/* Write-only API Key + Selected Model */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-stone-100 dark:border-zinc-800">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <KeyRound className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      autoComplete="off"
                      placeholder={
                        p.keySource === 'vault'
                          ? `Replace Vault key (${p.maskedKeyHint})`
                          : 'Paste API key (write-only)'
                      }
                      value={keyDrafts[p.slug] ?? ''}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({ ...prev, [p.slug]: e.target.value }))
                      }
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || !(keyDrafts[p.slug] ?? '').trim()}
                    onClick={() => handleSaveKey(p.slug)}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    Save
                  </button>
                  {p.keySource === 'vault' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteKey(p.slug)}
                      title="Delete Vault key"
                      className="p-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-stone-500 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={p.selectedModelId ?? ''}
                    onChange={(e) => handleSelectModel(p.slug, e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  >
                    <option value="">— No default model —</option>
                    {p.models.map((m) => (
                      <option key={m.modelId} value={m.modelId}>
                        {m.displayName} ({m.modelId})
                      </option>
                    ))}
                  </select>
                  {p.capabilities.modelDiscovery && (
                    <button
                      type="button"
                      disabled={isBusy || p.keySource === 'missing'}
                      onClick={() => handleDiscoverModels(p.slug)}
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs inline-flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                    >
                      <Search className="w-3 h-3" />
                      Discover
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpandedSlug(expanded ? null : p.slug)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Models ({p.models.length})
                  </button>
                </div>
              </div>

              {/* Expanded Model Registry + Manual Registration */}
              {expanded && (
                <div className="pt-3 border-t border-stone-100 dark:border-zinc-800 space-y-2.5">
                  <div className="text-[11px] font-medium text-stone-600 dark:text-zinc-300">
                    Registered Models ({p.models.length})
                  </div>
                  <div className="space-y-1">
                    {p.models.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-stone-50 dark:bg-zinc-800/60 text-[11px]"
                      >
                        <div>
                          <span className="font-mono font-medium">{m.modelId}</span>
                          <span className="text-stone-500 dark:text-zinc-400"> · {m.displayName}</span>
                          {m.contextWindow && (
                            <span className="text-stone-400"> · {(m.contextWindow / 1000).toFixed(0)}k ctx</span>
                          )}
                        </div>
                        <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                          {m.pricing.verified && m.pricing.inputCostPer1m !== null
                            ? `$${m.pricing.inputCostPer1m}/$${m.pricing.outputCostPer1m} per 1M`
                            : 'pricing unverified'}
                          {' · '}
                          {m.availabilityStatus}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1">
                    <input
                      placeholder="Manual model ID"
                      value={manualModelDraft.modelId}
                      onChange={(e) =>
                        setManualModelDraft({ ...manualModelDraft, modelId: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
                    />
                    <input
                      placeholder="Display name"
                      value={manualModelDraft.displayName}
                      onChange={(e) =>
                        setManualModelDraft({ ...manualModelDraft, displayName: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAddManualModel(p.slug)}
                      className="px-2.5 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium cursor-pointer"
                    >
                      + Add Model
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Explainable Routing Decisions Log */}
      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <GitBranch className="w-4 h-4 text-stone-600 dark:text-zinc-300" />
          <span>Recent Routing Decisions ({routingLogs.length})</span>
        </div>
        {routingLogs.length === 0 ? (
          <p className="text-[11px] text-stone-500 dark:text-zinc-400">
            No routing decisions recorded yet. Decisions appear here once real chat requests execute.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {routingLogs.map((log) => (
              <div
                key={log.id}
                className="text-[11px] px-2.5 py-2 rounded-lg bg-stone-50 dark:bg-zinc-800/60 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium">
                    {log.mode} → {log.selectedProvider}/{log.selectedModel}
                  </span>
                  {log.switchedFromPrimary && (
                    <span className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                      fallback switch
                    </span>
                  )}
                </div>
                <div className="text-stone-500 dark:text-zinc-400">{log.explanation}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
