import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Filter,
  History,
  Inbox,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  ApprovalAuditTimelineEntry,
  ApprovalCursorPage,
  ApprovalEscalationPolicyRecord,
  ApprovalEscalationRecord,
  ApprovalInboxStatus,
  ApprovalReviewCommentRecord,
  ApprovalSourceType,
  PlatformRole,
  UnifiedApprovalItem,
} from '@sahar-ai/contracts';

interface ApprovalInboxProps {
  fetchWithAuth: (path: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type WorkspaceTab = 'inbox' | 'history' | 'mine' | 'policies';

interface DetailPayload {
  item: UnifiedApprovalItem;
  comments: ApprovalReviewCommentRecord[];
  escalations: ApprovalEscalationRecord[];
  auditEvents: ApprovalAuditTimelineEntry[];
}

const RISK_STYLES: Record<string, string> = {
  critical: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300 border-red-200 dark:border-red-900',
  high: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-900',
  medium: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border-sky-200 dark:border-sky-900',
  low: 'bg-stone-100 text-stone-700 dark:bg-zinc-800 dark:text-zinc-300 border-stone-200 dark:border-zinc-700',
};

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  changes_requested: 'bg-violet-50 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  approved: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  rejected: 'bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  expired: 'bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-400',
};

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `hitl-${crypto.randomUUID()}`;
  }
  return `hitl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

function shortHash(value: string | null): string {
  if (!value) return '—';
  return value.length > 16 ? `${value.slice(0, 12)}…${value.slice(-6)}` : value;
}

const ApprovalInbox: React.FC<ApprovalInboxProps> = ({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}) => {
  const canView =
    previewMode || userRole === 'SUPER_ADMIN' || userRole === 'ADMIN' || userRole === 'OPERATOR';
  const canDecide = !previewMode && (userRole === 'SUPER_ADMIN' || userRole === 'ADMIN');

  const [tab, setTab] = useState<WorkspaceTab>('inbox');
  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalInboxStatus>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | ApprovalSourceType>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | 'low' | 'medium' | 'high' | 'critical'>('all');
  const [tenantFilter, setTenantFilter] = useState('');
  const [requesterFilter, setRequesterFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [items, setItems] = useState<UnifiedApprovalItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedRef, setSelectedRef] = useState<{ targetType: UnifiedApprovalItem['targetType']; id: string } | null>(null);
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [policies, setPolicies] = useState<ApprovalEscalationPolicyRecord[]>([]);
  const [loadingPolicies, setLoadingPolicies] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [evalMessage, setEvalMessage] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [confirmModal, setConfirmModal] = useState<'approved' | 'rejected' | null>(null);
  const [decisionRationale, setDecisionRationale] = useState('');
  const [changeRequestNote, setChangeRequestNote] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [assigneeId, setAssigneeId] = useState('');

  const tenantHeaders = useMemo(() => {
    const h: Record<string, string> = {};
    if (isSuperAdmin && tenantFilter.trim()) {
      h['X-Tenant-Id'] = tenantFilter.trim();
    }
    return h;
  }, [isSuperAdmin, tenantFilter]);

  const loadList = useCallback(
    async (cursor?: string | null) => {
      if (previewMode || !canView || tab === 'policies') return;
      setLoadingList(true);
      setListError(null);
      try {
        const qs = new URLSearchParams();
        qs.set('limit', '25');
        if (statusFilter !== 'all') qs.set('status', statusFilter);
        if (sourceFilter !== 'all') qs.set('sourceType', sourceFilter);
        if (riskFilter !== 'all') qs.set('riskLevel', riskFilter);
        if (requesterFilter.trim()) qs.set('requestedByUserId', requesterFilter.trim());
        if (fromDate) qs.set('from', new Date(`${fromDate}T00:00:00.000Z`).toISOString());
        if (toDate) qs.set('to', new Date(`${toDate}T23:59:59.999Z`).toISOString());
        if (tab === 'mine') qs.set('decidedByMe', 'true');
        if (cursor) qs.set('cursor', cursor);

        const endpoint = tab === 'inbox' ? '/api/v1/approvals/inbox' : '/api/v1/approvals/history';
        const res = await fetchWithAuth(`${endpoint}?${qs.toString()}`, {
          headers: tenantHeaders,
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(payload?.error?.message || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as ApprovalCursorPage<UnifiedApprovalItem>;
        setItems((prev) => (cursor ? [...prev, ...data.data] : data.data));
        setNextCursor(data.page.nextCursor);
        setHasMore(data.page.hasMore);
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Unable to load approvals');
      } finally {
        setLoadingList(false);
      }
    },
    [
      previewMode,
      canView,
      tab,
      statusFilter,
      sourceFilter,
      riskFilter,
      requesterFilter,
      fromDate,
      toDate,
      fetchWithAuth,
      tenantHeaders,
    ]
  );

  const loadDetail = useCallback(
    async (targetType: UnifiedApprovalItem['targetType'], id: string) => {
      if (previewMode || !canView) return;
      setLoadingDetail(true);
      setDetailError(null);
      setActionError(null);
      setActionNotice(null);
      try {
        const res = await fetchWithAuth(`/api/v1/approvals/${targetType}/${id}`, {
          headers: tenantHeaders,
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(payload?.error?.message || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as DetailPayload;
        setDetail(data);
        setAssigneeId(data.item.assignedToUserId ?? '');
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : 'Unable to load approval details');
        setDetail(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [previewMode, canView, fetchWithAuth, tenantHeaders]
  );

  const loadPolicies = useCallback(async () => {
    if (previewMode || !canView) return;
    setLoadingPolicies(true);
    setPolicyError(null);
    try {
      const res = await fetchWithAuth('/api/v1/approvals/policies', {
        headers: tenantHeaders,
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error?.message || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { policies: ApprovalEscalationPolicyRecord[] };
      setPolicies(data.policies ?? []);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : 'Unable to load SLA policies');
    } finally {
      setLoadingPolicies(false);
    }
  }, [previewMode, canView, fetchWithAuth, tenantHeaders]);

  useEffect(() => {
    if (tab === 'policies') {
      void loadPolicies();
    } else {
      void loadList(null);
    }
  }, [tab, loadList, loadPolicies]);

  useEffect(() => {
    if (selectedRef) {
      void loadDetail(selectedRef.targetType, selectedRef.id);
    }
  }, [selectedRef, loadDetail]);

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!detail) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/approvals/${detail.item.targetType}/${detail.item.id}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(),
            ...tenantHeaders,
          },
          body: JSON.stringify({
            decision,
            rationale: decisionRationale.trim() || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || `HTTP ${res.status}`);
      }
      setConfirmModal(null);
      setDecisionRationale('');
      setActionNotice(
        decision === 'approved'
          ? 'Decision recorded: APPROVED. Note: approval permits one bound execution attempt and does not guarantee execution succeeds.'
          : 'Decision recorded: REJECTED.'
      );
      await Promise.all([loadDetail(detail.item.targetType, detail.item.id), loadList(null)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to record decision');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || changeRequestNote.trim().length < 3) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/approvals/${detail.item.targetType}/${detail.item.id}/request-changes`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(),
            ...tenantHeaders,
          },
          body: JSON.stringify({ note: changeRequestNote.trim() }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || `HTTP ${res.status}`);
      }
      setChangeRequestNote('');
      setActionNotice(
        'Change request logged. Approval remains PENDING and has NOT been approved or executed.'
      );
      await Promise.all([loadDetail(detail.item.targetType, detail.item.id), loadList(null)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to request changes');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !commentBody.trim()) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/approvals/${detail.item.targetType}/${detail.item.id}/comments`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(),
            ...tenantHeaders,
          },
          body: JSON.stringify({ body: commentBody.trim() }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || `HTTP ${res.status}`);
      }
      setCommentBody('');
      await loadDetail(detail.item.targetType, detail.item.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !assigneeId.trim()) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/approvals/${detail.item.targetType}/${detail.item.id}/assign`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(),
            ...tenantHeaders,
          },
          body: JSON.stringify({ assignedToUserId: assigneeId.trim() }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || `HTTP ${res.status}`);
      }
      setActionNotice('Reviewer assignment updated.');
      await Promise.all([loadDetail(detail.item.targetType, detail.item.id), loadList(null)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to assign reviewer');
    } finally {
      setActionBusy(false);
    }
  };

  const handleEvaluateEscalations = async () => {
    setActionBusy(true);
    setPolicyError(null);
    setEvalMessage(null);
    try {
      const res = await fetchWithAuth('/api/v1/approvals/escalations/evaluate', {
        method: 'POST',
        headers: tenantHeaders,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      const r = data.result as { warned: number; escalated: number; expiredDenied: number };
      setEvalMessage(
        `Evaluated pending approvals: ${r.warned} warned, ${r.escalated} escalated, ${r.expiredDenied} expired (fail-closed deny).`
      );
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setActionBusy(false);
    }
  };

  if (!canView) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-6 text-sm text-red-700 dark:text-red-300 flex items-start gap-3">
        <Lock className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">Permission denied</div>
          <p className="text-xs opacity-90">
            Access to the Human-in-the-loop Approval Workspace requires OPERATOR, ADMIN, or SUPER_ADMIN role.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-stone-700 dark:text-zinc-200" />
            <h1 className="text-xl font-semibold tracking-tight">Human-in-the-loop Workspace</h1>
          </div>
          <p className="text-xs text-stone-500 dark:text-zinc-400">
            Unified review queue over existing MCP and Agent approvals. Decisions are human-only, atomic, and audited.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (tab === 'policies' ? void loadPolicies() : void loadList(null))}
          disabled={previewMode || loadingList || loadingPolicies}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingList || loadingPolicies ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Explicit approval != execution safety banner */}
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Approval is not execution:</strong> approving a request authorizes one execution attempt bound to exact canonical argument and schema hashes. Execution may still be blocked by expiry, policy changes, kill switches, or downstream failures.
        </span>
      </div>

      {previewMode && (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-900 px-4 py-3 text-xs text-stone-600 dark:text-zinc-300">
          UI preview mode is active (unauthenticated). Sign in with a verified account to view live tenant approvals or record decisions.
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 dark:border-zinc-800 pb-2">
        {(
          [
            { id: 'inbox', label: 'Approval Inbox', icon: Inbox },
            { id: 'history', label: 'Review History', icon: History },
            { id: 'mine', label: 'My Decisions', icon: UserCheck },
            { id: 'policies', label: 'SLA Policies', icon: Clock },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              if (id === 'policies') setSelectedRef(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === id
                ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'policies' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              All timeout policies are DB-enforced to <strong>expire_deny</strong> (timeout never auto-approves).
            </p>
            {canDecide && (
              <button
                type="button"
                onClick={() => void handleEvaluateEscalations()}
                disabled={actionBusy}
                className="px-3 py-1.5 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                Evaluate Overdue Approvals
              </button>
            )}
          </div>
          {evalMessage && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              {evalMessage}
            </div>
          )}
          {policyError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {policyError}
            </div>
          )}
          {loadingPolicies ? (
            <div className="py-10 text-center text-xs text-stone-500">Loading SLA policies…</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {policies.map((p) => (
                <div
                  key={p.riskLevel}
                  className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${RISK_STYLES[p.riskLevel] || RISK_STYLES.low}`}>
                      {p.riskLevel}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                      onTimeout: {p.onTimeout}
                    </span>
                  </div>
                  <div className="text-xs space-y-1 text-stone-600 dark:text-zinc-400">
                    <div>Warn after: <strong className="text-stone-900 dark:text-zinc-100">{p.warnAfterSeconds}s</strong></div>
                    <div>Escalate after: <strong className="text-stone-900 dark:text-zinc-100">{p.escalateAfterSeconds}s</strong> → {p.escalateToRole}</div>
                    <div>Max TTL: <strong className="text-stone-900 dark:text-zinc-100">{p.maxTtlSeconds}s</strong></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-stone-500 sm:col-span-2 lg:col-span-6 pb-1">
              <Filter className="w-3.5 h-3.5" />
              <span className="font-medium uppercase tracking-wider text-[10px]">Filters</span>
            </div>
            <select
              aria-label="Status filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ApprovalInboxStatus)}
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
            </select>
            <select
              aria-label="Type filter"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | ApprovalSourceType)}
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            >
              <option value="all">All sources</option>
              <option value="agent">Agent</option>
              <option value="mcp_tool">MCP Tool</option>
              <option value="workflow">Workflow</option>
            </select>
            <select
              aria-label="Risk filter"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as typeof riskFilter)}
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            >
              <option value="all">All risks</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <input
              type="text"
              value={requesterFilter}
              onChange={(e) => setRequesterFilter(e.target.value)}
              placeholder="Requester ID"
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            {isSuperAdmin && (
              <input
                type="text"
                value={tenantFilter}
                onChange={(e) => setTenantFilter(e.target.value)}
                placeholder="Tenant ID override (SUPER_ADMIN)"
                className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent sm:col-span-2 lg:col-span-2"
              />
            )}
          </div>

          {listError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{listError}</span>
            </div>
          )}

          {/* Responsive split pane */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* List column */}
            <div className={`lg:col-span-5 space-y-2 ${selectedRef ? 'hidden lg:block' : 'block'}`}>
              {loadingList && items.length === 0 ? (
                <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                  Loading approvals…
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500 space-y-1">
                  <Inbox className="w-6 h-6 mx-auto opacity-40" />
                  <div>No matching approval requests found.</div>
                </div>
              ) : (
                items.map((item) => {
                  const selected =
                    selectedRef !== null &&
                    selectedRef.id === item.id &&
                    selectedRef.targetType === item.targetType;
                  return (
                    <button
                      key={`${item.targetType}:${item.id}`}
                      type="button"
                      onClick={() => setSelectedRef({ targetType: item.targetType, id: item.id })}
                      className={`w-full text-left rounded-xl border p-3.5 space-y-2 transition-colors cursor-pointer ${
                        selected
                          ? 'border-stone-900 dark:border-zinc-200 bg-stone-50 dark:bg-zinc-800/80'
                          : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{item.targetRef}</div>
                          <div className="text-[11px] text-stone-500 dark:text-zinc-400 truncate">
                            {item.sourceType} · {item.actionType}
                          </div>
                        </div>
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded capitalize shrink-0 ${STATUS_STYLES[item.workspaceStatus] || STATUS_STYLES.pending}`}>
                          {item.workspaceStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded border font-semibold uppercase ${RISK_STYLES[item.riskLevel] || RISK_STYLES.low}`}>
                          {item.riskLevel}
                        </span>
                        {item.mcpApprovalId && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                            MCP Linked
                          </span>
                        )}
                        {item.isOverdue && (
                          <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                            Overdue
                          </span>
                        )}
                        {item.escalationLevel > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Esc L{item.escalationLevel}
                          </span>
                        )}
                        <span className="ml-auto text-stone-400">
                          Exp: {formatDate(item.expiresAt)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}

              {hasMore && nextCursor && (
                <button
                  type="button"
                  onClick={() => void loadList(nextCursor)}
                  disabled={loadingList}
                  className="w-full py-2 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {loadingList ? 'Loading…' : 'Load more'}
                </button>
              )}
            </div>

            {/* Detail column */}
            <div className={`lg:col-span-7 ${selectedRef ? 'block' : 'hidden lg:block'}`}>
              {!selectedRef ? (
                <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-10 text-center text-xs text-stone-500">
                  Select an approval item to inspect payload preview, hashes, SLA metadata, and audit history.
                </div>
              ) : loadingDetail ? (
                <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-10 text-center text-xs text-stone-500">
                  Loading approval details…
                </div>
              ) : detailError ? (
                <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-700 dark:text-red-300 space-y-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRef(null)}
                    className="lg:hidden inline-flex items-center gap-1 text-stone-600 dark:text-zinc-300 mb-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <div>{detailError}</div>
                </div>
              ) : detail ? (
                <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
                  <button
                    type="button"
                    onClick={() => setSelectedRef(null)}
                    className="lg:hidden inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to inbox
                  </button>

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold">{detail.item.targetRef}</h2>
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                        {detail.item.targetType} · {detail.item.id}
                      </div>
                    </div>
                    <span className={`text-xs font-medium px-2.5 py-1 rounded capitalize ${STATUS_STYLES[detail.item.workspaceStatus] || STATUS_STYLES.pending}`}>
                      {detail.item.workspaceStatus.replace('_', ' ')}
                    </span>
                  </div>

                  {/* Metadata grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-stone-50 dark:bg-zinc-800/50 rounded-lg p-3">
                    <div><span className="text-stone-500">Tenant:</span> <span className="font-mono">{detail.item.tenantId}</span></div>
                    <div><span className="text-stone-500">Risk:</span> <span className="uppercase font-semibold">{detail.item.riskLevel}</span></div>
                    <div><span className="text-stone-500">Requester:</span> <span className="font-mono">{detail.item.requestedByUserId}</span></div>
                    <div><span className="text-stone-500">Reviewer:</span> <span className="font-mono">{detail.item.decidedByUserId ?? 'Unreviewed'}</span></div>
                    <div><span className="text-stone-500">Assignee:</span> <span className="font-mono">{detail.item.assignedToUserId ?? 'Unassigned'}</span></div>
                    <div><span className="text-stone-500">Expires:</span> {formatDate(detail.item.expiresAt)}</div>
                    <div><span className="text-stone-500">Args SHA-256:</span> <span className="font-mono">{shortHash(detail.item.argsSha256)}</span></div>
                    <div><span className="text-stone-500">Schema Hash:</span> <span className="font-mono">{shortHash(detail.item.toolSchemaHash)}</span></div>
                    {detail.item.consumedAt && (
                      <div className="sm:col-span-2 text-emerald-700 dark:text-emerald-300">
                        Consumed for execution attempt at: {formatDate(detail.item.consumedAt)}
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2">
                    {detail.item.executionNote}
                  </div>

                  {/* Redacted payload */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Redacted Action Context
                    </div>
                    <pre className="text-[11px] font-mono bg-stone-950 text-stone-100 rounded-lg p-3 overflow-x-auto max-h-48">
                      {JSON.stringify(detail.item.payloadPreviewRedacted, null, 2)}
                    </pre>
                  </div>

                  {actionError && (
                    <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                      {actionError}
                    </div>
                  )}
                  {actionNotice && (
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                      {actionNotice}
                    </div>
                  )}

                  {/* Admin Decision Buttons */}
                  {detail.item.status === 'pending' && !detail.item.consumedAt && (
                    <div className="space-y-3 pt-1">
                      {canDecide ? (
                        <>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmModal('approved')}
                              disabled={actionBusy}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              Approve Action
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmModal('rejected')}
                              disabled={actionBusy}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-4 h-4" />
                              Reject Action
                            </button>
                          </div>

                          {/* Request Changes */}
                          <form onSubmit={(e) => void handleRequestChanges(e)} className="space-y-2 border-t border-stone-200 dark:border-zinc-800 pt-3">
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 block">
                              Request Changes (keeps status PENDING — never approves)
                            </label>
                            <textarea
                              rows={2}
                              value={changeRequestNote}
                              onChange={(e) => setChangeRequestNote(e.target.value)}
                              placeholder="Explain what must be modified before you can approve…"
                              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                            />
                            <button
                              type="submit"
                              disabled={actionBusy || changeRequestNote.trim().length < 3}
                              className="px-3 py-1.5 rounded-lg border border-violet-300 dark:border-violet-800 text-violet-800 dark:text-violet-300 text-xs font-medium hover:bg-violet-50 dark:hover:bg-violet-950/40 disabled:opacity-50 cursor-pointer"
                            >
                              Submit Change Request
                            </button>
                          </form>

                          {/* Assign reviewer */}
                          <form onSubmit={(e) => void handleAssign(e)} className="flex gap-2 border-t border-stone-200 dark:border-zinc-800 pt-3">
                            <input
                              type="text"
                              value={assigneeId}
                              onChange={(e) => setAssigneeId(e.target.value)}
                              placeholder="Assign reviewer user ID"
                              className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                            />
                            <button
                              type="submit"
                              disabled={actionBusy || !assigneeId.trim()}
                              className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
                            >
                              Assign
                            </button>
                          </form>
                        </>
                      ) : (
                        <div className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800/40 px-3 py-2 text-xs text-stone-600 dark:text-zinc-300 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>Only human ADMIN or SUPER_ADMIN reviewers can approve, reject, request changes, or assign.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Comments Thread */}
                  <div className="border-t border-stone-200 dark:border-zinc-800 pt-3 space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Review Comments ({detail.comments.length})
                    </div>
                    {detail.comments.length === 0 ? (
                      <div className="text-xs text-stone-400">No comments yet.</div>
                    ) : (
                      <div className="space-y-2">
                        {detail.comments.map((c) => (
                          <div key={c.id} className="rounded-lg border border-stone-200 dark:border-zinc-800 p-2.5 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500">
                              <span className="font-semibold uppercase">{c.commentType.replace('_', ' ')}</span>
                              <span>{c.authorRole} · {c.authorUserId} · {formatDate(c.createdAt)}</span>
                            </div>
                            <p className="whitespace-pre-wrap">{c.bodyRedacted}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {!previewMode && (
                      <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
                        <input
                          type="text"
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          placeholder="Add an internal review note…"
                          className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                        />
                        <button
                          type="submit"
                          disabled={actionBusy || !commentBody.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                          Post
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Escalations & Audit Timeline */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-stone-200 dark:border-zinc-800 pt-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        Escalations ({detail.escalations.length})
                      </div>
                      {detail.escalations.length === 0 ? (
                        <div className="text-xs text-stone-400">No escalations recorded.</div>
                      ) : (
                        detail.escalations.map((esc) => (
                          <div key={esc.id} className="rounded-lg bg-stone-50 dark:bg-zinc-800/50 p-2 text-[11px] space-y-0.5">
                            <div className="font-semibold">{esc.actionTaken} (L{esc.fromLevel}→L{esc.toLevel})</div>
                            <div className="text-stone-500">{esc.reason}</div>
                            <div className="text-[10px] text-stone-400">{formatDate(esc.createdAt)}</div>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        Audit Timeline ({detail.auditEvents.length})
                      </div>
                      {detail.auditEvents.length === 0 ? (
                        <div className="text-xs text-stone-400">No audit entries returned.</div>
                      ) : (
                        detail.auditEvents.map((ev) => (
                          <div key={ev.id} className="rounded-lg bg-stone-50 dark:bg-zinc-800/50 p-2 text-[11px] space-y-0.5">
                            <div className="font-mono font-medium">{ev.eventType} ({ev.outcome})</div>
                            <div className="text-stone-500">{ev.actorRole ?? 'system'} · {formatDate(ev.createdAt)}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}

      {/* Confirmation Dialog for Approve / Reject */}
      {confirmModal && detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-xl"
          >
            <div className="space-y-1">
              <h3 className="text-base font-semibold">
                {confirmModal === 'approved' ? 'Confirm Human Approval' : 'Confirm Rejection'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                {confirmModal === 'approved'
                  ? 'This authorizes one bound execution attempt matching the exact canonical arguments and schema hashes. It does not guarantee execution succeeds.'
                  : 'This permanently rejects this approval request and blocks execution.'}
              </p>
            </div>
            <div className="text-xs bg-stone-50 dark:bg-zinc-800 rounded-lg p-3 space-y-1">
              <div><strong>Target:</strong> {detail.item.targetRef}</div>
              <div><strong>Risk:</strong> <span className="uppercase">{detail.item.riskLevel}</span></div>
              <div className="font-mono text-[11px] truncate">SHA-256: {detail.item.argsSha256 ?? '—'}</div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium block">
                Reviewer Rationale {(confirmModal === 'rejected' || detail.item.riskLevel === 'high' || detail.item.riskLevel === 'critical') ? '(required)' : '(optional)'}
              </label>
              <textarea
                rows={3}
                value={decisionRationale}
                onChange={(e) => setDecisionRationale(e.target.value)}
                placeholder="Document why you are making this decision…"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmModal(null);
                  setDecisionRationale('');
                }}
                disabled={actionBusy}
                className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDecision(confirmModal)}
                disabled={
                  actionBusy ||
                  ((confirmModal === 'rejected' ||
                    detail.item.riskLevel === 'high' ||
                    detail.item.riskLevel === 'critical') &&
                    decisionRationale.trim().length < 3)
                }
                className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-medium disabled:opacity-50 cursor-pointer ${
                  confirmModal === 'approved'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {actionBusy
                  ? 'Saving…'
                  : confirmModal === 'approved'
                    ? 'Confirm Approve'
                    : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApprovalInbox;
