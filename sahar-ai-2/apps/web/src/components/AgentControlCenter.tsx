import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AgentApprovalRecord,
  AgentDefinitionRecord,
  AgentEngineStatusDto,
  AgentRunEventRecord,
  AgentRunRecord,
  AgentScheduleRecord,
  AgentUsageLedgerRecord,
} from '@sahar-ai/contracts';

type TabKey = 'runs' | 'definitions' | 'approvals' | 'schedules' | 'events' | 'budgets';

interface AgentControlCenterProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  isSuperAdmin: boolean;
  dark: boolean;
}

const STATUS_STYLES: Record<string, string> = {
  completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  running: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  planning: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  awaiting_approval: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  failed: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  cancelled: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  timed_out: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  budget_exceeded: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  audit_failed: 'bg-red-600/20 text-red-400 border-red-500/40',
};

export const AgentControlCenter: React.FC<AgentControlCenterProps> = ({
  fetchWithAuth,
  isSuperAdmin,
  dark,
}) => {
  const [tab, setTab] = useState<TabKey>('runs');
  const [status, setStatus] = useState<AgentEngineStatusDto | null>(null);
  const [definitions, setDefinitions] = useState<AgentDefinitionRecord[]>([]);
  const [runs, setRuns] = useState<AgentRunRecord[]>([]);
  const [approvals, setApprovals] = useState<AgentApprovalRecord[]>([]);
  const [schedules, setSchedules] = useState<AgentScheduleRecord[]>([]);
  const [events, setEvents] = useState<AgentRunEventRecord[]>([]);
  const [usageEntries, setUsageEntries] = useState<AgentUsageLedgerRecord[]>([]);
  const [dailySpendUsd, setDailySpendUsd] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Simple create-agent builder form (always defaults disabled / no shell / no MCP)
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrompt, setNewPrompt] = useState('');

  // Simple schedule form (always defaults disabled / requiresApproval=true)
  const [schedName, setSchedName] = useState('');
  const [schedCron, setSchedCron] = useState('@daily');
  const [schedGoal, setSchedGoal] = useState('');

  const cardCls = dark
    ? 'bg-slate-900/70 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = dark
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400';

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, dRes, rRes, aRes, sRes, eRes, uRes] = await Promise.all([
        fetchWithAuth('/api/v1/agents/health'),
        fetchWithAuth('/api/v1/agents/definitions'),
        fetchWithAuth('/api/v1/agents/runs?limit=50'),
        fetchWithAuth('/api/v1/agents/approvals?limit=50'),
        fetchWithAuth('/api/v1/agents/schedules'),
        fetchWithAuth('/api/v1/agents/events?limit=80'),
        fetchWithAuth('/api/v1/agents/usage?limit=80'),
      ]);
      if (hRes.ok) setStatus(await hRes.json());
      if (dRes.ok) setDefinitions(((await dRes.json()) as { definitions: AgentDefinitionRecord[] }).definitions ?? []);
      if (rRes.ok) setRuns(((await rRes.json()) as { runs: AgentRunRecord[] }).runs ?? []);
      if (aRes.ok) setApprovals(((await aRes.json()) as { approvals: AgentApprovalRecord[] }).approvals ?? []);
      if (sRes.ok) setSchedules(((await sRes.json()) as { schedules: AgentScheduleRecord[] }).schedules ?? []);
      if (eRes.ok) setEvents(((await eRes.json()) as { events: AgentRunEventRecord[] }).events ?? []);
      if (uRes.ok) {
        const u = (await uRes.json()) as { dailySpendUsd: number; entries: AgentUsageLedgerRecord[] };
        setDailySpendUsd(u.dailySpendUsd ?? 0);
        setUsageEntries(u.entries ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agent console data');
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateDefinition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    setNotice(null);
    const res = await fetchWithAuth('/api/v1/agents/definitions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newName.trim(),
        description: newDesc.trim(),
        systemPrompt: newPrompt.trim(),
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Failed to create agent (${res.status})`);
      return;
    }
    setNewName('');
    setNewDesc('');
    setNewPrompt('');
    setNotice('Agent created in disabled safe state (no shell, no filesystem, MCP denied).');
    await loadAll();
  };

  const handleApprovalDecision = async (approvalId: string, decision: 'approved' | 'rejected') => {
    setError(null);
    setNotice(null);
    const res = await fetchWithAuth(`/api/v1/agents/approvals/${approvalId}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Decision failed (${res.status})`);
      return;
    }
    setNotice(`Approval ${decision}.`);
    await loadAll();
  };

  const handleCancelRun = async (runId: string) => {
    setError(null);
    const res = await fetchWithAuth(`/api/v1/agents/runs/${runId}/cancel`, { method: 'POST' });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Cancel failed (${res.status})`);
      return;
    }
    setNotice('Cancellation requested.');
    await loadAll();
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedGoal.trim()) return;
    setError(null);
    setNotice(null);
    const res = await fetchWithAuth('/api/v1/agents/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: schedName.trim(),
        cronExpression: schedCron.trim(),
        goal: schedGoal.trim(),
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Failed to create schedule (${res.status})`);
      return;
    }
    setSchedName('');
    setSchedGoal('');
    setNotice('Schedule created disabled by default with human approval enforced.');
    await loadAll();
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'runs', label: `Runs (${runs.length})`, icon: <Play className="w-3.5 h-3.5" /> },
    { key: 'definitions', label: `Builder (${definitions.length})`, icon: <Bot className="w-3.5 h-3.5" /> },
    { key: 'approvals', label: `Approvals (${approvals.filter((a) => a.status === 'pending').length})`, icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { key: 'schedules', label: `Schedules (${schedules.length})`, icon: <CalendarClock className="w-3.5 h-3.5" /> },
    { key: 'events', label: 'Audit Events', icon: <Activity className="w-3.5 h-3.5" /> },
    { key: 'budgets', label: 'Budgets & Usage', icon: <DollarSign className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-400" />
            Autonomous AI Agent Engine
          </h2>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            Phase 5 isolated console — MCP external execution disabled by default; human approval enforced for sensitive actions.
          </p>
        </div>
        <button
          onClick={() => void loadAll()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${cardCls} hover:opacity-90`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Status strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Coordination</div>
          <div className="text-sm font-semibold mt-1">
            {status?.coordinationMode ?? '—'}
          </div>
          <div className={`text-[11px] mt-0.5 ${status?.coordinationProductionReady ? 'text-emerald-400' : 'text-amber-400'}`}>
            {status?.coordinationProductionReady ? 'Multi-instance ready' : 'Dev/test single-instance only'}
          </div>
        </div>
        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>MCP Execution</div>
          <div className="text-sm font-semibold mt-1">
            {status?.mcpExternalExecutionEnabled ? 'Enabled' : 'Disabled (Safe Default)'}
          </div>
          <div className={`text-[11px] mt-0.5 ${mutedCls}`}>Fail-closed audit active</div>
        </div>
        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Pending Approvals</div>
          <div className="text-sm font-semibold mt-1">{status?.pendingApprovalsCount ?? 0}</div>
          <div className={`text-[11px] mt-0.5 ${mutedCls}`}>Human operators only</div>
        </div>
        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Daily Spend</div>
          <div className="text-sm font-semibold mt-1">${dailySpendUsd.toFixed(4)}</div>
          <div className={`text-[11px] mt-0.5 ${mutedCls}`}>
            Max ${status?.defaultBudgets.maxCostUsd.toFixed(2) ?? '1.00'} / run
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800/60 pb-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === t.key
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : `${mutedCls} hover:text-slate-200 border border-transparent`
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'runs' && (
        <div className={`rounded-xl border overflow-x-auto ${cardCls}`}>
          <table className="w-full text-xs text-left">
            <thead className={`border-b border-slate-800/60 ${mutedCls}`}>
              <tr>
                <th className="p-3">Agent</th>
                <th className="p-3">Goal</th>
                <th className="p-3">Status</th>
                <th className="p-3">Steps / Tokens / Cost</th>
                <th className="p-3">Checkpoints</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={6} className={`p-6 text-center ${mutedCls}`}>
                    No agent runs recorded yet.
                  </td>
                </tr>
              ) : (
                runs.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 font-mono">{r.agentSlug}</td>
                    <td className="p-3 max-w-xs truncate">{r.goal}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded border text-[11px] ${STATUS_STYLES[r.status] ?? 'border-slate-700'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono">
                      {r.usage.stepsExecuted}/{r.budgets.maxSteps} · {r.usage.totalTokens} tok · ${r.usage.totalCostUsd.toFixed(4)}
                    </td>
                    <td className="p-3 font-mono">#{r.checkpointSeq}</td>
                    <td className="p-3 text-right">
                      {['running', 'planning', 'awaiting_approval', 'paused'].includes(r.status) && (
                        <button
                          onClick={() => void handleCancelRun(r.id)}
                          className="text-rose-400 hover:underline text-[11px]"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'definitions' && (
        <div className="space-y-4">
          {isSuperAdmin && (
            <form onSubmit={(e) => void handleCreateDefinition(e)} className={`rounded-xl border p-4 space-y-3 ${cardCls}`}>
              <div className="text-sm font-semibold">Create Agent Definition (Safe Disabled Default)</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Agent name (e.g. Sales Analyst)"
                  className={`rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                  required
                />
                <input
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Description"
                  className={`rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                />
              </div>
              <textarea
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                placeholder="System instructions (no shell, filesystem, or unrestricted network granted)"
                rows={2}
                className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium">
                Register Disabled Agent
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {definitions.map((d) => (
              <div key={d.id} className={`rounded-xl border p-4 space-y-2 ${cardCls}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm">{d.name}</div>
                    <div className={`text-[11px] font-mono ${mutedCls}`}>{d.slug}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded border text-[11px] ${d.isEnabled ? 'border-emerald-500/40 text-emerald-400' : 'border-slate-700 text-slate-400'}`}>
                    {d.isEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <p className={`text-xs ${mutedCls}`}>{d.description || 'No description'}</p>
                <div className={`flex flex-wrap gap-3 text-[11px] ${mutedCls}`}>
                  <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3 h-3 text-emerald-400" /> No shell / FS</span>
                  <span>MCP: {d.allowMcpTools ? 'allowlisted' : 'off'}</span>
                  <span>Max cost: ${d.budgets.maxCostUsd}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'approvals' && (
        <div className="space-y-3">
          {approvals.length === 0 ? (
            <div className={`rounded-xl border p-6 text-center text-xs ${cardCls} ${mutedCls}`}>
              No approval requests yet. Autonomous approvals are strictly disabled.
            </div>
          ) : (
            approvals.map((a) => (
              <div key={a.id} className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
                <div className="space-y-1">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <span>{a.targetRef}</span>
                    <span className="px-2 py-0.5 rounded border border-amber-500/40 text-amber-400 text-[10px] uppercase">{a.riskLevel}</span>
                  </div>
                  <div className={`text-xs ${mutedCls}`}>
                    Status: {a.status} · Action: {a.actionType} · Step: {a.stepId ?? '—'}
                  </div>
                </div>
                {a.status === 'pending' && isSuperAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleApprovalDecision(a.id, 'approved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => void handleApprovalDecision(a.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'schedules' && (
        <div className="space-y-4">
          {isSuperAdmin && (
            <form onSubmit={(e) => void handleCreateSchedule(e)} className={`rounded-xl border p-4 space-y-3 ${cardCls}`}>
              <div className="text-sm font-semibold">Create Scheduled Task (Defaults Disabled)</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="Schedule name"
                  className={`rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                  required
                />
                <input
                  value={schedCron}
                  onChange={(e) => setSchedCron(e.target.value)}
                  placeholder="@daily, @hourly, every:30m, 0 9 * * *"
                  className={`rounded-lg border px-3 py-2 text-xs font-mono ${inputCls}`}
                  required
                />
              </div>
              <input
                value={schedGoal}
                onChange={(e) => setSchedGoal(e.target.value)}
                placeholder="Authorized task goal"
                className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                required
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium">
                Save Disabled Schedule
              </button>
            </form>
          )}
          <div className={`rounded-xl border overflow-x-auto ${cardCls}`}>
            <table className="w-full text-xs text-left">
              <thead className={`border-b border-slate-800/60 ${mutedCls}`}>
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Schedule</th>
                  <th className="p-3">Enabled</th>
                  <th className="p-3">Approval</th>
                  <th className="p-3">Next Run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {schedules.length === 0 ? (
                  <tr><td colSpan={5} className={`p-6 text-center ${mutedCls}`}>No scheduled tasks configured.</td></tr>
                ) : (
                  schedules.map((s) => (
                    <tr key={s.id}>
                      <td className="p-3 font-medium">{s.name}</td>
                      <td className="p-3 font-mono">{s.cronExpression ?? '—'}</td>
                      <td className="p-3">{s.isEnabled ? 'Yes' : 'No (Safe)'}</td>
                      <td className="p-3">{s.requiresApproval ? 'Required' : 'Bypass'}</td>
                      <td className="p-3 font-mono">{s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className={`rounded-xl border overflow-x-auto ${cardCls}`}>
          <table className="w-full text-xs text-left">
            <thead className={`border-b border-slate-800/60 ${mutedCls}`}>
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Event</th>
                <th className="p-3">Severity</th>
                <th className="p-3">Message (Redacted)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {events.length === 0 ? (
                <tr><td colSpan={4} className={`p-6 text-center ${mutedCls}`}>No immutable audit events recorded yet.</td></tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="p-3 font-mono whitespace-nowrap">{new Date(ev.createdAt).toLocaleTimeString()}</td>
                    <td className="p-3 font-mono">{ev.eventType}</td>
                    <td className="p-3 uppercase text-[10px]">{ev.severity}</td>
                    <td className="p-3">{ev.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'budgets' && (
        <div className={`rounded-xl border overflow-x-auto ${cardCls}`}>
          <div className={`p-4 border-b border-slate-800/60 flex justify-between items-center text-xs`}>
            <span>Tenant Daily Spend: <strong className="font-mono">${dailySpendUsd.toFixed(6)}</strong></span>
            <span className={mutedCls}>Unverified pricing fails closed for autonomous runs</span>
          </div>
          <table className="w-full text-xs text-left">
            <thead className={`border-b border-slate-800/60 ${mutedCls}`}>
              <tr>
                <th className="p-3">Provider / Model</th>
                <th className="p-3">Tokens (in/out)</th>
                <th className="p-3">Cost</th>
                <th className="p-3">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {usageEntries.length === 0 ? (
                <tr><td colSpan={4} className={`p-6 text-center ${mutedCls}`}>No agent model usage recorded yet.</td></tr>
              ) : (
                usageEntries.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-mono">{u.providerSlug} / {u.modelId}</td>
                    <td className="p-3 font-mono">{u.inputTokens} / {u.outputTokens}</td>
                    <td className="p-3 font-mono">${(u.actualCostUsd ?? u.estimatedCostUsd ?? 0).toFixed(6)}</td>
                    <td className="p-3">{u.costSource}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
