import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  RefreshCw,
  Send,
  Save,
  X,
} from 'lucide-react';
import { authService } from '../../../services/authService';
import type {
  HqAlertCategory,
  HqAlertRuleConfig,
  HqAlertsResponse,
  HqSmartAlertItem,
} from '../../../types';

interface HqSmartAlertsViewProps {
  isSuperAdmin: boolean;
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

export const HqSmartAlertsView: React.FC<HqSmartAlertsViewProps> = ({
  isSuperAdmin,
  showToast,
}) => {
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [data, setData] = useState<HqAlertsResponse | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | HqAlertCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED'>('ACTIVE');
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [draftRules, setDraftRules] = useState<HqAlertRuleConfig[]>([]);
  const [savingRules, setSavingRules] = useState(false);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/hq/alerts', {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Ogohlantirishlarni yuklashda xatolik', 'warning');
        return;
      }
      setData(json);
      setDraftRules(json.rules || []);
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleEvaluateWithTelegram = async () => {
    setEvaluating(true);
    try {
      const res = await fetch('/api/admin/hq/alerts/evaluate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({ dispatchTelegram: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Tekshirishda xatolik', 'warning');
        return;
      }
      setData(json);
      showToast('Anomaliyalar tekshirildi va kerakli Telegram xabarnomalar yuborildi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setEvaluating(false);
    }
  };

  const handleStatusChange = async (alert: HqSmartAlertItem, status: 'ACKNOWLEDGED' | 'RESOLVED' | 'ACTIVE') => {
    try {
      const res = await fetch(`/api/admin/hq/alerts/${encodeURIComponent(alert.id)}/status`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Holatni yangilashda xatolik', 'warning');
        return;
      }
      loadAlerts();
      showToast(
        status === 'RESOLVED' ? 'Ogohlantirish hal etilgan deb belgilandi' : 'Ogohlantirish tasdiqlandi',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    }
  };

  const handleSaveRules = async () => {
    if (!isSuperAdmin) return;
    setSavingRules(true);
    try {
      const res = await fetch('/api/admin/hq/alerts/rules', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({ rules: draftRules }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Qoidalarni saqlashda xatolik', 'warning');
        return;
      }
      setShowRulesModal(false);
      showToast('Ogohlantirish qoidalari va cooldown sozlamalari saqlandi', 'success');
      loadAlerts();
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setSavingRules(false);
    }
  };

  const filteredAlerts = useMemo(() => {
    return (data?.alerts || []).filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      return true;
    });
  }, [data?.alerts, categoryFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-900">
            Aqlli Ogohlantirishlar va Anomaliyalar (Smart Alerts)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Savdo pasayishi, tugagan zaxira, yuqori bekor qilish, kassa tafovuti va navbat anomaliyalari. Cooldown orqali dublikat spam oldi olingan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Qoidalar</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleEvaluateWithTelegram}
            disabled={evaluating}
            className="px-3 py-2 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{evaluating ? 'Tekshirilmoqda...' : 'Tekshirish & Telegramga yuborish'}</span>
          </button>
          <button
            type="button"
            onClick={loadAlerts}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-[#10182B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Counts & Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Faol ogohlantirishlar</div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">{data?.counts.active ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Kritik (CRITICAL)</div>
          <div className="text-xl font-black text-rose-600 mt-1 tabular-nums">{data?.counts.critical ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Yuqori (HIGH)</div>
          <div className="text-xl font-black text-amber-600 mt-1 tabular-nums">{data?.counts.high ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">O‘rta (MEDIUM)</div>
          <div className="text-xl font-black text-blue-600 mt-1 tabular-nums">{data?.counts.medium ?? 0}</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'SALES', 'INVENTORY', 'ORDERS', 'FINANCE', 'OPERATIONS'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                categoryFilter === cat ? 'bg-[#10182B] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {cat === 'ALL' ? 'Barcha toifalar' : cat}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'ACTIVE', label: 'Faol' },
              { id: 'ACKNOWLEDGED', label: 'Ko‘rib chiqilgan' },
              { id: 'RESOLVED', label: 'Hal qilingan' },
              { id: 'ALL', label: 'Barchasi' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                statusFilter === st.id ? 'bg-[#E51F2B] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Alerts List */}
      <div className="space-y-2.5">
        {filteredAlerts.map((alert) => (
          <div
            key={alert.id}
            className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black ${
                    alert.severity === 'CRITICAL'
                      ? 'bg-rose-100 text-rose-800'
                      : alert.severity === 'HIGH'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {alert.severity}
                </span>
                <span className="text-[11px] font-mono text-slate-500">{alert.category}</span>
                <span className="text-xs font-black text-slate-900">{alert.branch_name}</span>
                {alert.occurrence_count > 1 && (
                  <span className="text-[11px] font-bold text-slate-500">
                    ({alert.occurrence_count}x marta qayd etilgan)
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{alert.title}</span>
              </div>
              <p className="text-xs text-slate-600">{alert.message}</p>
              <div className="text-[11px] text-slate-400">
                Aniqlangan: {new Date(alert.last_detected_at).toLocaleString('uz-UZ')}
                {alert.telegram_dispatched ? ' • Telegramga yuborilgan' : ''}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {alert.status === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => handleStatusChange(alert, 'ACKNOWLEDGED')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Qabul qilish
                </button>
              )}
              {alert.status !== 'RESOLVED' && (
                <button
                  type="button"
                  onClick={() => handleStatusChange(alert, 'RESOLVED')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Hal qilindi</span>
                </button>
              )}
            </div>
          </div>
        ))}
        {filteredAlerts.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-8 text-center text-xs text-slate-500">
            Tanlangan filtr bo‘yicha faol anomaliya topilmadi.
          </div>
        )}
      </div>

      {/* Rules Modal (Super Admin Only) */}
      {showRulesModal && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-[#10182B] text-white">
              <h3 className="text-sm font-black">Ogohlantirish Qoidalari va Cooldown</h3>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5">
              {draftRules.map((rule, idx) => (
                <div key={rule.rule_key} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => {
                          const next = [...draftRules];
                          next[idx] = { ...rule, enabled: e.target.checked };
                          setDraftRules(next);
                        }}
                      />
                      <span>{rule.title_uz}</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.notify_telegram}
                        onChange={(e) => {
                          const next = [...draftRules];
                          next[idx] = { ...rule, notify_telegram: e.target.checked };
                          setDraftRules(next);
                        }}
                      />
                      Telegram
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">Chegara ({rule.unit})</span>
                      <input
                        type="number"
                        value={rule.threshold_value}
                        onChange={(e) => {
                          const next = [...draftRules];
                          next[idx] = { ...rule, threshold_value: Number(e.target.value) || 0 };
                          setDraftRules(next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">Cooldown (daqiqa)</span>
                      <input
                        type="number"
                        value={rule.cooldown_minutes}
                        onChange={(e) => {
                          const next = [...draftRules];
                          next[idx] = { ...rule, cooldown_minutes: Math.max(1, Number(e.target.value) || 60) };
                          setDraftRules(next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="button"
                disabled={savingRules}
                onClick={handleSaveRules}
                className="px-4 py-2 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingRules ? 'Saqlanmoqda...' : 'Qoidalarni saqlash'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
