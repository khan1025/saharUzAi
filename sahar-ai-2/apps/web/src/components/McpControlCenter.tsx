import React, { useCallback, useEffect, useState } from 'react';
import {
  Wrench,
  Server,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Activity,
  History,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  RefreshCw,
  Power,
  Lock,
  Trash2,
  Search,
  Check,
  X,
} from 'lucide-react';
import type {
  McpApprovalRecord,
  McpCredentialAuthType,
  McpCredentialReferenceDto,
  McpEngineStatusDto,
  McpExecutionEventRecord,
  McpExecutionRecord,
  McpPermissionMode,
  McpServerRecord,
  McpToolRecord,
} from '@sahar-ai/contracts';

interface Props {
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type TabKey = 'servers' | 'tools' | 'credentials' | 'approvals' | 'executions' | 'health';

function badgeTone(val: string): string {
  switch (val) {
    case 'healthy':
    case 'ready':
    case 'connected':
    case 'succeeded':
    case 'approved':
    case 'read_only':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60';
    case 'degraded':
    case 'pending':
    case 'write':
    case 'require_approval':
    case 'timed_out':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-900/60';
    case 'error':
    case 'unhealthy':
    case 'failed':
    case 'rejected':
    case 'destructive':
    case 'critical':
    case 'denied':
    case 'audit_failed':
      return 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-900/60';
    default:
      return 'bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-400 border-stone-200 dark:border-zinc-700';
  }
}

export const McpControlCenter: React.FC<Props> = ({
  fetchWithAuth,
  isSuperAdmin,
  previewMode,
}) => {
  const [tab, setTab] = useState<TabKey>('servers');
  const [health, setHealth] = useState<McpEngineStatusDto | null>(null);
  const [servers, setServers] = useState<McpServerRecord[]>([]);
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [tools, setTools] = useState<McpToolRecord[]>([]);
  const [credentials, setCredentials] = useState<McpCredentialReferenceDto[]>([]);
  const [approvals, setApprovals] = useState<McpApprovalRecord[]>([]);
  const [executions, setExecutions] = useState<McpExecutionRecord[]>([]);
  const [expandedExecId, setExpandedExecId] = useState<string | null>(null);
  const [execEvents, setExecEvents] = useState<McpExecutionEventRecord[]>([]);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add server draft
  const [showAddServer, setShowAddServer] = useState(false);
  const [serverDraft, setServerDraft] = useState({
    name: '',
    slug: '',
    description: '',
    transport: 'streamable_http' as 'streamable_http' | 'stdio',
    endpointUrl: '',
    stdioCommand: '',
    allowedHosts: '',
    timeoutMs: '15000',
    rateLimitRpm: '30',
    maxConcurrency: '2',
  });

  // Credential draft (write-only, never stored in localStorage)
  const [credDraft, setCredDraft] = useState({
    label: '',
    authType: 'bearer_token' as Exclude<McpCredentialAuthType, 'none'>,
    headerName: '',
    envVarName: '',
    secretValue: '',
  });

  // Granular permission draft
  const [permDraft, setPermDraft] = useState({
    toolId: '',
    subjectType: 'role' as 'role' | 'user' | 'tenant',
    subjectId: 'USER',
    canRead: true,
    canWrite: false,
    decision: 'require_approval' as 'allow' | 'deny' | 'require_approval',
    rateLimitRpmOverride: '',
  });

  const [decisionNote, setDecisionNote] = useState('');

  const loadCore = useCallback(async () => {
    if (!isSuperAdmin || previewMode) return;
    setBusy(true);
    try {
      const [hRes, sRes, aRes, eRes] = await Promise.all([
        fetchWithAuth('/api/v1/mcp/health'),
        fetchWithAuth('/api/v1/mcp/servers'),
        fetchWithAuth('/api/v1/mcp/approvals?limit=50'),
        fetchWithAuth('/api/v1/mcp/executions?limit=50'),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (sRes.ok) {
        const d = await sRes.json();
        const list = Array.isArray(d.servers) ? d.servers : [];
        setServers(list);
        if (list.length > 0 && !selectedServerId) {
          setSelectedServerId(list[0].id);
        }
      }
      if (aRes.ok) {
        const d = await aRes.json();
        setApprovals(Array.isArray(d.approvals) ? d.approvals : []);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        setExecutions(Array.isArray(d.executions) ? d.executions : []);
      }
    } catch {
      setBanner({ type: 'error', text: 'Failed to load MCP engine status.' });
    } finally {
      setBusy(false);
    }
  }, [isSuperAdmin, previewMode, fetchWithAuth, selectedServerId]);

  const loadServerDetails = useCallback(
    async (serverId: string) => {
      if (!serverId || !isSuperAdmin || previewMode) return;
      try {
        const [tRes, cRes] = await Promise.all([
          fetchWithAuth(`/api/v1/mcp/servers/${serverId}/tools`),
          fetchWithAuth(`/api/v1/mcp/servers/${serverId}/credentials`),
        ]);
        if (tRes.ok) {
          const d = await tRes.json();
          setTools(Array.isArray(d.tools) ? d.tools : []);
        }
        if (cRes.ok) {
          const d = await cRes.json();
          setCredentials(Array.isArray(d.credentials) ? d.credentials : []);
        }
      } catch {
        setTools([]);
        setCredentials([]);
      }
    },
    [isSuperAdmin, previewMode, fetchWithAuth]
  );

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (selectedServerId) {
      loadServerDetails(selectedServerId);
    }
  }, [selectedServerId, loadServerDetails]);

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const body: Record<string, unknown> = {
      name: serverDraft.name.trim(),
      ...(serverDraft.slug.trim() ? { slug: serverDraft.slug.trim() } : {}),
      description: serverDraft.description.trim(),
      transport: serverDraft.transport,
      allowedHosts: serverDraft.allowedHosts
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean),
      timeoutMs: Number(serverDraft.timeoutMs) || 15000,
      rateLimitRpm: Number(serverDraft.rateLimitRpm) || 30,
      maxConcurrency: Number(serverDraft.maxConcurrency) || 2,
    };
    if (serverDraft.transport === 'streamable_http') {
      body.endpointUrl = serverDraft.endpointUrl.trim();
    } else {
      body.stdioCommand = serverDraft.stdioCommand.trim();
    }
    const res = await fetchWithAuth('/api/v1/mcp/servers', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Failed to register MCP server.' });
      return;
    }
    setBanner({
      type: 'ok',
      text: `Server "${data.server.name}" registered in DISABLED state (external execution remains blocked).`,
    });
    setShowAddServer(false);
    setServerDraft({
      name: '',
      slug: '',
      description: '',
      transport: 'streamable_http',
      endpointUrl: '',
      stdioCommand: '',
      allowedHosts: '',
      timeoutMs: '15000',
      rateLimitRpm: '30',
      maxConcurrency: '2',
    });
    setSelectedServerId(data.server.id);
    await loadCore();
  };

  const handleToggleServerEnabled = async (srv: McpServerRecord) => {
    const res = await fetchWithAuth(`/api/v1/mcp/servers/${srv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled: !srv.isEnabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Update failed.' });
      return;
    }
    await loadCore();
  };

  const handleDisconnectServer = async (srv: McpServerRecord) => {
    const res = await fetchWithAuth(`/api/v1/mcp/servers/${srv.id}/disconnect`, { method: 'POST' });
    if (res.ok) {
      setBanner({ type: 'ok', text: `Disconnected server "${srv.name}".` });
      await loadCore();
    }
  };

  const handleDiscoverTools = async (serverId: string) => {
    setBanner(null);
    const res = await fetchWithAuth(`/api/v1/mcp/servers/${serverId}/discover`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({
        type: 'error',
        text: data?.error?.message || 'Discovery blocked by policy (external execution disabled).',
      });
      return;
    }
    setBanner({
      type: 'ok',
      text: `Discovered ${data.validCount} valid and ${data.invalidCount} invalid tools (defaulting to deny/disabled).`,
    });
    await loadServerDetails(serverId);
    await loadCore();
  };

  const handleUpdateTool = async (
    tool: McpToolRecord,
    patch: { permissionMode?: McpPermissionMode; isEnabled?: boolean }
  ) => {
    const res = await fetchWithAuth(`/api/v1/mcp/servers/${tool.serverId}/tools/${tool.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Failed to update tool policy.' });
      return;
    }
    await loadServerDetails(tool.serverId);
  };

  const handleUpsertCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServerId || !credDraft.secretValue) return;
    setBanner(null);
    const res = await fetchWithAuth(`/api/v1/mcp/servers/${selectedServerId}/credentials`, {
      method: 'POST',
      body: JSON.stringify({
        label: credDraft.label.trim(),
        authType: credDraft.authType,
        ...(credDraft.headerName.trim() ? { headerName: credDraft.headerName.trim() } : {}),
        ...(credDraft.envVarName.trim() ? { envVarName: credDraft.envVarName.trim() } : {}),
        secretValue: credDraft.secretValue,
      }),
    });
    const data = await res.json().catch(() => ({}));
    // Clear secret input immediately from React state
    setCredDraft((d) => ({ ...d, secretValue: '' }));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Failed to store credential reference.' });
      return;
    }
    setBanner({
      type: 'ok',
      text: `Encrypted credential reference "${data.credential.label}" saved (${data.credential.maskedHint}).`,
    });
    await loadServerDetails(selectedServerId);
  };

  const handleRevokeCredential = async (credId: string) => {
    const res = await fetchWithAuth(
      `/api/v1/mcp/servers/${selectedServerId}/credentials/${credId}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      setBanner({ type: 'ok', text: 'Credential reference revoked and encrypted entry deleted.' });
      await loadServerDetails(selectedServerId);
    }
  };

  const handleSavePermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServerId || !permDraft.toolId) return;
    const res = await fetchWithAuth(
      `/api/v1/mcp/servers/${selectedServerId}/tools/${permDraft.toolId}/permissions`,
      {
        method: 'PUT',
        body: JSON.stringify({
          subjectType: permDraft.subjectType,
          subjectId: permDraft.subjectId.trim(),
          canRead: permDraft.canRead,
          canWrite: permDraft.canWrite,
          decision: permDraft.decision,
          ...(permDraft.rateLimitRpmOverride
            ? { rateLimitRpmOverride: Number(permDraft.rateLimitRpmOverride) }
            : {}),
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Permission rule rejected.' });
      return;
    }
    setBanner({ type: 'ok', text: 'Granular MCP tool permission rule saved.' });
  };

  const handleDecideApproval = async (approvalId: string, decision: 'approved' | 'rejected') => {
    const res = await fetchWithAuth(`/api/v1/mcp/approvals/${approvalId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, decisionNote: decisionNote.trim() || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message || 'Approval decision failed.' });
      return;
    }
    setDecisionNote('');
    setBanner({ type: 'ok', text: `Approval request marked "${decision}".` });
    await loadCore();
  };

  const handleInspectExecution = async (execId: string) => {
    if (expandedExecId === execId) {
      setExpandedExecId(null);
      setExecEvents([]);
      return;
    }
    setExpandedExecId(execId);
    const res = await fetchWithAuth(`/api/v1/mcp/executions/${execId}/events`);
    if (res.ok) {
      const d = await res.json();
      setExecEvents(Array.isArray(d.events) ? d.events : []);
    }
  };

  if (!isSuperAdmin && !previewMode) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-5 text-sm text-red-700 dark:text-red-300 flex items-center gap-2.5">
        <Lock className="w-4 h-4 shrink-0" />
        <span>MCP Control Center requires verified human SUPER_ADMIN access.</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Global Safety Posture */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-stone-700 dark:text-zinc-200" />
            <h1 className="text-xl font-semibold tracking-tight">Universal MCP Integration Engine</h1>
          </div>
          <p className="text-xs text-stone-500 dark:text-zinc-400">
            Phase 4 isolated module · Official SDK <code>{health?.sdkPackage ?? '@modelcontextprotocol/sdk'}</code>{' '}
            v{health?.sdkVersion ?? '1.32.3'} · Protocol {health?.protocolVersion ?? '2025-11-25'} · Phase 3 Live Acceptance remains BLOCKED.
          </p>
        </div>
        <button
          type="button"
          onClick={loadCore}
          disabled={busy || previewMode}
          className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Security Posture Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
          <div className="text-[10px] uppercase tracking-wider text-stone-400">External Execution</div>
          <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
            {health?.externalExecutionEnabled ? (
              <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> ENABLED
              </span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> DISABLED (Safe Default)
              </span>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
          <div className="text-[10px] uppercase tracking-wider text-stone-400">stdio Transport</div>
          <div className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {health?.stdioAllowed ? `ALLOWLIST (${health.stdioAllowlistCount})` : 'DISABLED'}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
          <div className="text-[10px] uppercase tracking-wider text-stone-400">Servers / Tools</div>
          <div className="mt-1 text-xs font-semibold">
            {health?.totalServers ?? 0} servers · {health?.totalTools ?? 0} tools
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
          <div className="text-[10px] uppercase tracking-wider text-stone-400">Audit & Pending</div>
          <div className="mt-1 text-xs font-semibold">
            Fail-Closed · {health?.pendingApprovals ?? 0} pending
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-stone-200 dark:border-zinc-800 pb-2">
        {(
          [
            ['servers', 'Server Registry', Server],
            ['tools', 'Tools & Policies', Wrench],
            ['credentials', 'Credentials & Grants', KeyRound],
            ['approvals', 'Approvals', ShieldAlert],
            ['executions', 'Executions & Logs', History],
            ['health', 'Health & Errors', Activity],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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

      {/* Tab: Servers */}
      {tab === 'servers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Registered MCP Servers (Disabled by Default)</h2>
            <button
              type="button"
              disabled={previewMode}
              onClick={() => setShowAddServer((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Server
            </button>
          </div>

          {showAddServer && (
            <form
              onSubmit={handleCreateServer}
              className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={serverDraft.name}
                  onChange={(e) => setServerDraft({ ...serverDraft, name: e.target.value })}
                  placeholder="Server display name"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
                <input
                  value={serverDraft.slug}
                  onChange={(e) => setServerDraft({ ...serverDraft, slug: e.target.value })}
                  placeholder="Slug (optional, e.g. crm-readonly)"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
                <select
                  value={serverDraft.transport}
                  onChange={(e) =>
                    setServerDraft({
                      ...serverDraft,
                      transport: e.target.value as 'streamable_http' | 'stdio',
                    })
                  }
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                >
                  <option value="streamable_http">Streamable HTTP (Recommended, SSRF-Guarded)</option>
                  <option value="stdio">stdio (Disabled by Default — Allowlist Only)</option>
                </select>
                {serverDraft.transport === 'streamable_http' ? (
                  <input
                    required
                    value={serverDraft.endpointUrl}
                    onChange={(e) => setServerDraft({ ...serverDraft, endpointUrl: e.target.value })}
                    placeholder="https://mcp.example.com/mcp"
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                ) : (
                  <input
                    required
                    value={serverDraft.stdioCommand}
                    onChange={(e) => setServerDraft({ ...serverDraft, stdioCommand: e.target.value })}
                    placeholder="Allowlisted executable (no shell)"
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                )}
                <input
                  value={serverDraft.allowedHosts}
                  onChange={(e) => setServerDraft({ ...serverDraft, allowedHosts: e.target.value })}
                  placeholder="Allowed hosts CSV (e.g. mcp.example.com)"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={serverDraft.timeoutMs}
                    onChange={(e) => setServerDraft({ ...serverDraft, timeoutMs: e.target.value })}
                    placeholder="Timeout ms"
                    className="px-2 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                  <input
                    type="number"
                    value={serverDraft.rateLimitRpm}
                    onChange={(e) => setServerDraft({ ...serverDraft, rateLimitRpm: e.target.value })}
                    placeholder="RPM"
                    className="px-2 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                  <input
                    type="number"
                    value={serverDraft.maxConcurrency}
                    onChange={(e) => setServerDraft({ ...serverDraft, maxConcurrency: e.target.value })}
                    placeholder="Conc."
                    className="px-2 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                </div>
              </div>
              <input
                value={serverDraft.description}
                onChange={(e) => setServerDraft({ ...serverDraft, description: e.target.value })}
                placeholder="Description / purpose"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
              />
              <div className="flex items-center justify-between text-[11px] text-stone-500">
                <span>New servers always start disabled without external execution approval.</span>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer"
                >
                  Save Disabled Server
                </button>
              </div>
            </form>
          )}

          {servers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-8 text-center text-xs text-stone-500">
              No MCP servers registered. External servers are never auto-activated.
            </div>
          ) : (
            <div className="space-y-2.5">
              {servers.map((srv) => (
                <div
                  key={srv.id}
                  onClick={() => setSelectedServerId(srv.id)}
                  className={`rounded-xl border p-4 bg-white dark:bg-zinc-900 cursor-pointer transition-colors ${
                    selectedServerId === srv.id
                      ? 'border-stone-900 dark:border-zinc-400'
                      : 'border-stone-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold">{srv.name}</span>
                        <span className="text-[10px] font-mono text-stone-500">{srv.slug}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(srv.runtimeState)}`}>
                          {srv.runtimeState}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700">
                          {srv.transport}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-500 truncate">
                        {srv.endpointUrl || srv.stdioCommand || 'No endpoint'} · Timeout {srv.timeoutMs}ms · {srv.rateLimitRpm} RPM · {srv.discoveredToolsCount ?? 0} tools
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleToggleServerEnabled(srv)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Power className="w-3 h-3" />
                        {srv.isEnabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDisconnectServer(srv)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] cursor-pointer"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Tools & Policies */}
      {tab === 'tools' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={selectedServerId}
              onChange={(e) => setSelectedServerId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            >
              <option value="">Select MCP server...</option>
              {servers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.slug})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedServerId || previewMode}
              onClick={() => handleDiscoverTools(selectedServerId)}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              Discover Tools
            </button>
          </div>

          {tools.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-8 text-center text-xs text-stone-500">
              No discovered tools for this server yet. Newly discovered tools always default to deny & disabled.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tools.map((tool) => (
                <div
                  key={tool.id}
                  className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-mono font-semibold">{tool.toolName}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(tool.classification)}`}>
                        {tool.classification}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(tool.riskLevel)}`}>
                        risk: {tool.riskLevel}
                      </span>
                      <span className="text-[10px] inline-flex items-center gap-1">
                        {tool.isSchemaValid ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <XCircle className="w-3 h-3 text-red-600" />
                        )}
                        {tool.isSchemaValid ? 'schema ok' : 'invalid schema'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={tool.permissionMode}
                        onChange={(e) =>
                          handleUpdateTool(tool, {
                            permissionMode: e.target.value as McpPermissionMode,
                          })
                        }
                        className="px-2 py-1 rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px]"
                      >
                        <option value="deny">deny</option>
                        <option value="read_only_auto">read_only_auto</option>
                        <option value="require_approval">require_approval</option>
                        <option value="super_admin_only">super_admin_only</option>
                      </select>
                      <button
                        type="button"
                        disabled={!tool.isSchemaValid && !tool.isEnabled}
                        onClick={() => handleUpdateTool(tool, { isEnabled: !tool.isEnabled })}
                        className="px-2.5 py-1 rounded border border-stone-200 dark:border-zinc-700 text-[11px] cursor-pointer disabled:opacity-40"
                      >
                        {tool.isEnabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-stone-500">{tool.description || 'No description provided.'}</p>
                  {!tool.isSchemaValid && tool.schemaValidationErrors.length > 0 && (
                    <div className="text-[11px] text-red-600 dark:text-red-400">
                      Schema errors: {tool.schemaValidationErrors.join('; ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Credentials & Granular Grants */}
      {tab === 'credentials' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <h2 className="text-sm font-semibold">Encrypted Credential References (Write-Only)</h2>
            <form onSubmit={handleUpsertCredential} className="space-y-2.5">
              <input
                required
                value={credDraft.label}
                onChange={(e) => setCredDraft({ ...credDraft, label: e.target.value })}
                placeholder="Label (e.g. primary-token)"
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
              />
              <select
                value={credDraft.authType}
                onChange={(e) =>
                  setCredDraft({
                    ...credDraft,
                    authType: e.target.value as Exclude<McpCredentialAuthType, 'none'>,
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="bearer_token">Bearer Token</option>
                <option value="api_key_header">API Key Header</option>
                <option value="custom_header">Custom Header</option>
                <option value="basic_auth">Basic Auth</option>
                <option value="stdio_env">stdio Env Var</option>
              </select>
              {(credDraft.authType === 'api_key_header' || credDraft.authType === 'custom_header') && (
                <input
                  required
                  value={credDraft.headerName}
                  onChange={(e) => setCredDraft({ ...credDraft, headerName: e.target.value })}
                  placeholder="Header name (e.g. X-API-Key)"
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              )}
              {credDraft.authType === 'stdio_env' && (
                <input
                  required
                  value={credDraft.envVarName}
                  onChange={(e) => setCredDraft({ ...credDraft, envVarName: e.target.value })}
                  placeholder="Env var name (e.g. SERVICE_TOKEN)"
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              )}
              <input
                required
                type="password"
                autoComplete="new-password"
                value={credDraft.secretValue}
                onChange={(e) => setCredDraft({ ...credDraft, secretValue: e.target.value })}
                placeholder="Secret value (AES-256-GCM encrypted; never returned)"
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
              />
              <button
                type="submit"
                disabled={!selectedServerId || previewMode}
                className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Save Encrypted Reference
              </button>
            </form>
            <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-zinc-800">
              {credentials.map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {c.label} <span className="font-mono text-stone-500">{c.maskedHint}</span>
                    </div>
                    <div className="text-[10px] text-stone-500">
                      {c.authType} · key v{c.keyVersion}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeCredential(c.id)}
                    className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <h2 className="text-sm font-semibold">Granular Read/Write Tool Permissions</h2>
            <form onSubmit={handleSavePermission} className="space-y-2.5">
              <select
                required
                value={permDraft.toolId}
                onChange={(e) => setPermDraft({ ...permDraft, toolId: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="">Select tool...</option>
                {tools.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.toolName} ({t.classification})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={permDraft.subjectType}
                  onChange={(e) =>
                    setPermDraft({
                      ...permDraft,
                      subjectType: e.target.value as 'role' | 'user' | 'tenant',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                >
                  <option value="role">role</option>
                  <option value="user">user</option>
                  <option value="tenant">tenant</option>
                </select>
                <input
                  required
                  value={permDraft.subjectId}
                  onChange={(e) => setPermDraft({ ...permDraft, subjectId: e.target.value })}
                  placeholder="Subject ID (e.g. ANALYST)"
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              </div>
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={permDraft.canRead}
                    onChange={(e) => setPermDraft({ ...permDraft, canRead: e.target.checked })}
                  />
                  can_read
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={permDraft.canWrite}
                    onChange={(e) => setPermDraft({ ...permDraft, canWrite: e.target.checked })}
                  />
                  can_write
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={permDraft.decision}
                  onChange={(e) =>
                    setPermDraft({
                      ...permDraft,
                      decision: e.target.value as 'allow' | 'deny' | 'require_approval',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                >
                  <option value="deny">deny</option>
                  <option value="require_approval">require_approval</option>
                  <option value="allow">allow</option>
                </select>
                <input
                  type="number"
                  value={permDraft.rateLimitRpmOverride}
                  onChange={(e) => setPermDraft({ ...permDraft, rateLimitRpmOverride: e.target.value })}
                  placeholder="RPM override"
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={!permDraft.toolId || previewMode}
                className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Save Permission Rule
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tab: Human Approvals */}
      {tab === 'approvals' && (
        <div className="space-y-3">
          <input
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            placeholder="Optional decision note for audit log..."
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
          />
          {approvals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-8 text-center text-xs text-stone-500">
              No approval requests recorded. Sensitive and destructive operations always require human approval.
            </div>
          ) : (
            approvals.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-mono font-semibold">{a.toolName}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(a.status)}`}>
                      {a.status}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(a.riskLevel)}`}>
                      {a.riskLevel}
                    </span>
                    <span className="text-[10px] font-mono text-stone-400">
                      sha256:{a.argsSha256.slice(0, 12)}
                    </span>
                  </div>
                  {a.status === 'pending' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDecideApproval(a.id, 'approved')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecideApproval(a.id, 'rejected')}
                        className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </div>
                  )}
                </div>
                <pre className="text-[11px] bg-stone-50 dark:bg-zinc-950 rounded-lg p-2.5 overflow-x-auto text-stone-700 dark:text-zinc-300">
                  {JSON.stringify(a.argsPreviewRedacted, null, 2)}
                </pre>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Executions & Immutable Events */}
      {tab === 'executions' && (
        <div className="space-y-2.5">
          {executions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-8 text-center text-xs text-stone-500">
              No MCP executions recorded yet.
            </div>
          ) : (
            executions.map((ex) => (
              <div
                key={ex.id}
                className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2"
              >
                <button
                  type="button"
                  onClick={() => handleInspectExecution(ex.id)}
                  className="w-full text-left flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-semibold">{ex.toolName}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(ex.status)}`}>
                      {ex.status}
                    </span>
                    {ex.injectionWarning && (
                      <span className="text-[10px] px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        injection fenced
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500">
                    {ex.durationMs ?? '-'}ms · {ex.outputBytes}B {ex.outputTruncated ? '(truncated)' : ''}
                  </div>
                </button>
                {expandedExecId === ex.id && (
                  <div className="pt-2 border-t border-stone-100 dark:border-zinc-800 space-y-1.5">
                    {ex.errorMessageRedacted && (
                      <div className="text-[11px] text-red-600 dark:text-red-400">
                        {ex.errorCode}: {ex.errorMessageRedacted}
                      </div>
                    )}
                    {execEvents.map((evt) => (
                      <div key={evt.id} className="text-[11px] flex items-center gap-2 text-stone-600 dark:text-zinc-400">
                        <span className="font-mono text-[10px] text-stone-400">{evt.eventType}</span>
                        <span>{evt.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Health & Redacted Errors */}
      {tab === 'health' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(health?.servers ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-8 text-center text-xs text-stone-500 md:col-span-2">
              No MCP server health telemetry yet.
            </div>
          ) : (
            (health?.servers ?? []).map((snap) => (
              <div
                key={snap.serverId}
                className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">{snap.serverName}</div>
                  <span className={`text-[10px] px-2 py-0.5 rounded border ${badgeTone(snap.healthStatus)}`}>
                    {snap.healthStatus}
                  </span>
                </div>
                <div className="text-[11px] text-stone-500">
                  State: {snap.runtimeState} · Latency: {snap.lastPingLatencyMs ?? '-'}ms · Failures:{' '}
                  {snap.consecutiveFailures} · Circuit: {snap.circuitBreakerOpen ? 'OPEN' : 'CLOSED'}
                </div>
                {snap.recentErrors.length > 0 && (
                  <div className="pt-2 border-t border-stone-100 dark:border-zinc-800 space-y-1">
                    {snap.recentErrors.map((err, i) => (
                      <div key={i} className="text-[11px] text-red-600 dark:text-red-400 truncate">
                        [{err.code}] {err.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
