import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  RefreshCw,
  RotateCw,
  CheckCircle2,
  XCircle,
  SkipForward,
  Clock,
  AlertTriangle,
  History,
} from 'lucide-react';
import {
  ADMIN_NOTIFICATION_CATALOG,
  NotificationHistoryEntry,
  getCategoryMeta,
} from '../../../config/superAdminNotificationConfig';
import { appNotificationService } from '../../../services/appNotificationService';
import { haptic } from '../../../utils/haptic';

interface NotificationHistoryPanelProps {
  branches: Array<{ id: string; name: string; code?: string }>;
  isSuperAdmin: boolean;
  assignedBranchId?: string | null;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onStatsUpdated?: (stats: {
    total: number;
    sent: number;
    failed: number;
    retrying: number;
    skipped: number;
    pending: number;
    duplicatesSuppressed?: number;
  }) => void;
}

const STATUS_FILTERS = [
  { id: 'ALL', label: 'Barchasi' },
  { id: 'SENT', label: 'Yuborildi' },
  { id: 'FAILED', label: 'Xatolik' },
  { id: 'RETRYING', label: 'Qayta urinish' },
  { id: 'SKIPPED', label: 'O‘tkazib yuborilgan' },
  { id: 'PENDING', label: 'Kutilmoqda' },
];

export const NotificationHistoryPanel: React.FC<NotificationHistoryPanelProps> = ({
  branches,
  isSuperAdmin,
  assignedBranchId,
  showToast,
  onStatsUpdated,
}) => {
  const [items, setItems] = useState<NotificationHistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<{
    total: number;
    sent: number;
    failed: number;
    retrying: number;
    skipped: number;
    pending: number;
    duplicatesSuppressed?: number;
  }>({
    total: 0,
    sent: 0,
    failed: 0,
    retrying: 0,
    skipped: 0,
    pending: 0,
    duplicatesSuppressed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryingAll, setRetryingAll] = useState(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState(() => (!isSuperAdmin && assignedBranchId ? assignedBranchId : 'ALL'));
  const [searchQuery, setSearchQuery] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await appNotificationService.fetchNotificationHistory({
        status: statusFilter,
        category: categoryFilter,
        channel: channelFilter,
        branchId: isSuperAdmin ? branchFilter : assignedBranchId || undefined,
        q: searchQuery,
        limit: 100,
        offset: 0,
      });
      if (!res.success) {
        setError(res.error || 'Tarixni yuklashda xatolik');
        return;
      }
      setItems(Array.isArray(res.items) ? res.items : []);
      setTotal(Number(res.total) || 0);
      if (res.stats) {
        setStats(res.stats);
        onStatsUpdated?.(res.stats);
      }
    } catch {
      setError('Server bilan ulanishda xatolik');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, channelFilter, branchFilter, searchQuery, isSuperAdmin, assignedBranchId, onStatsUpdated]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleRetrySingle = async (entryId: string) => {
    haptic.impact('medium');
    setRetryingId(entryId);
    try {
      const res = await appNotificationService.retryNotificationHistory(entryId);
      if (res.success) {
        showToast('Bildirishnoma qayta yuborildi!', 'success');
      } else {
        showToast(res.error || 'Qayta yuborish muvaffaqiyatsiz tugadi', 'warning');
      }
      await loadHistory();
    } finally {
      setRetryingId(null);
    }
  };

  const handleRetryAllFailed = async () => {
    haptic.impact('medium');
    setRetryingAll(true);
    try {
      const res = await appNotificationService.retryAllFailedNotifications();
      if (res.success) {
        showToast(
          `Qayta yuborish yakunlandi: ${res.succeeded || 0} ta yuborildi, ${res.failed || 0} ta xato`,
          (res.failed || 0) > 0 ? 'warning' : 'success'
        );
        await loadHistory();
      } else {
        showToast(res.error || 'Xatolarni qayta yuborishda xatolik', 'warning');
      }
    } finally {
      setRetryingAll(false);
    }
  };

  const renderStatusLabel = (status: string) => {
    switch (status) {
      case 'SENT':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>SENT</span>
          </span>
        );
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600">
            <XCircle className="w-3.5 h-3.5" />
            <span>FAILED</span>
          </span>
        );
      case 'RETRYING':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
            <RotateCw className="w-3.5 h-3.5" />
            <span>RETRYING</span>
          </span>
        );
      case 'SKIPPED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
            <SkipForward className="w-3.5 h-3.5" />
            <span>SKIPPED</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700">
            <Clock className="w-3.5 h-3.5" />
            <span>{status}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Monitoring Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 tabular-nums">
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-slate-500">Jami yozuvlar</div>
          <div className="text-lg font-black text-slate-900 mt-0.5">{stats.total}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-emerald-700">Yuborildi (SENT)</div>
          <div className="text-lg font-black text-emerald-700 mt-0.5">{stats.sent}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-red-600">Xato (FAILED)</div>
          <div className="text-lg font-black text-red-600 mt-0.5">{stats.failed}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-amber-700">Qayta navbatda</div>
          <div className="text-lg font-black text-amber-700 mt-0.5">{stats.retrying}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-slate-500">O‘tkazilgan (SKIPPED)</div>
          <div className="text-lg font-black text-slate-700 mt-0.5">{stats.skipped}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <div className="text-[11px] font-semibold text-purple-700">Bloklangan dublikat</div>
          <div className="text-lg font-black text-purple-700 mt-0.5">{stats.duplicatesSuppressed || 0}</div>
        </div>
      </div>

      {/* Filters & Batch Retry Toolbar */}
      <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {STATUS_FILTERS.map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => setStatusFilter(sf.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                  statusFilter === sf.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(stats.failed > 0 || stats.retrying > 0) && (
              <button
                type="button"
                onClick={handleRetryAllFailed}
                disabled={retryingAll}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${retryingAll ? 'animate-spin' : ''}`} />
                <span>Barchasini qayta yuborish ({stats.failed + stats.retrying})</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadHistory}
              disabled={loading}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Yangilash"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Hodisa, qabul qiluvchi, xato..."
              className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-slate-400"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
          >
            <option value="all">Barcha kategoriyalar</option>
            {ADMIN_NOTIFICATION_CATALOG.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelUz}
              </option>
            ))}
          </select>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
          >
            <option value="all">Barcha kanallar</option>
            <option value="telegram">Telegram</option>
            <option value="inApp">Admin Panel</option>
            <option value="email">Email</option>
          </select>

          {isSuperAdmin ? (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Barcha filiallar</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 flex items-center">
              Filial: {branches.find((b) => b.id === assignedBranchId)?.name || assignedBranchId || 'Joriy filial'}
            </div>
          )}
        </div>
      </div>

      {/* History List / Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-slate-400" />
            <span>Yuborish tarixi yuklanmoqda...</span>
          </div>
        ) : error ? (
          <div className="py-10 text-center text-xs text-red-600 flex flex-col items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            <span>{error}</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <History className="w-6 h-6 text-slate-300" />
            <span className="font-semibold text-slate-700">Tanlangan filtrlar bo‘yicha yozuv topilmadi</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((entry) => {
              const catMeta = getCategoryMeta(entry.category);
              const canRetry = entry.status === 'FAILED' || entry.status === 'RETRYING';
              return (
                <div
                  key={entry.id}
                  className="p-3.5 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {renderStatusLabel(entry.status)}
                      <span className="text-slate-300">•</span>
                      <span className="font-bold text-slate-900">{entry.eventLabelUz || entry.title}</span>
                      <span className="text-[11px] text-slate-500">
                        ({catMeta?.shortLabelUz || entry.category})
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 uppercase">
                        [{entry.channel}] • {entry.priority}
                      </span>
                      {entry.isTest && (
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                          TEST
                        </span>
                      )}
                      {entry.isDuplicate && (
                        <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
                          DUPLICATE
                        </span>
                      )}
                      {entry.taskId && (
                        <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          Task: {entry.taskId}
                        </span>
                      )}
                      {entry.orderId && (
                        <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          Order: {entry.orderId}
                        </span>
                      )}
                      {entry.occurrenceId && (
                        <span className="text-[10px] font-mono text-slate-500 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                          Occ: {entry.occurrenceId}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-600 line-clamp-1">{entry.title} — {entry.body}</div>

                    <div className="text-[11px] text-slate-500 flex items-center gap-2.5 flex-wrap tabular-nums">
                      <span>Qabul qiluvchi: <strong className="text-slate-700">{entry.recipientLabel}</strong></span>
                      {entry.branchName || entry.branchId ? (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>Filial: <strong className="text-slate-700">{entry.branchName || entry.branchId}</strong></span>
                        </>
                      ) : null}
                      <span className="text-slate-300">•</span>
                      <span>{new Date(entry.createdAt).toLocaleString('uz-UZ')}</span>
                      {entry.retryCount > 0 && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>Urinish: {entry.retryCount}/{entry.maxRetries}</span>
                        </>
                      )}
                    </div>

                    {(entry.errorReason || entry.skipReason) && (
                      <div
                        className={`text-[11px] font-medium ${
                          entry.errorReason ? 'text-red-600' : 'text-slate-500'
                        }`}
                      >
                        {entry.errorReason ? `Sabab: ${entry.errorReason}` : `O‘tkazilgan: ${entry.skipReason}`}
                      </div>
                    )}
                  </div>

                  {canRetry && (
                    <button
                      type="button"
                      disabled={retryingId === entry.id}
                      onClick={() => handleRetrySingle(entry.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${retryingId === entry.id ? 'animate-spin' : ''}`} />
                      <span>Qayta yuborish</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {total > items.length && (
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 tabular-nums">
            Ko‘rsatilmoqda: {items.length} / {total} ta yozuv
          </div>
        )}
      </div>
    </div>
  );
};
