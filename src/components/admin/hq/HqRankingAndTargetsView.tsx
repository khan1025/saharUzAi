import React, { useState, useEffect, useCallback } from 'react';
import {
  Award,
  Target,
  SlidersHorizontal,
  Save,
  CheckCircle2,
  AlertTriangle,
  Info,
  Edit3,
  Lock,
  X,
} from 'lucide-react';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import type {
  BranchRankingConfig,
  BranchTargetRecord,
  HqBranchRankingResponse,
  HqBranchTargetProgressItem,
  HqBranchTargetsResponse,
  HqDateRangePreset,
  HqRankingDimensionKey,
} from '../../../types';
import { HqDateFilterBar, fmtNum, fmtUzs } from './hqShared';

interface HqRankingAndTargetsViewProps {
  initialTab?: 'ranking' | 'targets';
  isSuperAdmin: boolean;
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

const DIMENSION_LABELS: Record<HqRankingDimensionKey, string> = {
  sales_target_achievement: 'Savdo rejasini bajarish',
  net_profit_margin: 'Sof foyda marjasi',
  order_completion_rate: 'Buyurtma bajarilish %',
  average_order_value: 'O‘rtacha chek (AOV)',
  customer_retention: 'Mijozlarni saqlab qolish',
  inventory_turnover: 'Ombor aylanishi',
  stock_availability: 'Tovar mavjudligi',
  refund_cancellation_rate: 'Qaytarish/Bekor darajasi',
  customer_complaints: 'Mijozlar shikoyati',
};

export const HqRankingAndTargetsView: React.FC<HqRankingAndTargetsViewProps> = ({
  initialTab = 'targets',
  isSuperAdmin,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'ranking' | 'targets'>(initialTab);

  // Ranking state
  const [preset, setPreset] = useState<HqDateRangePreset>('this_month');
  const [startDate, setStartDate] = useState<string>(() => getTashkentDateString());
  const [endDate, setEndDate] = useState<string>(() => getTashkentDateString());
  const [rankingData, setRankingData] = useState<HqBranchRankingResponse | null>(null);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [draftConfig, setDraftConfig] = useState<BranchRankingConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Targets state
  const [periodKey, setPeriodKey] = useState<string>(() => getTashkentDateString().slice(0, 7));
  const [targetsData, setTargetsData] = useState<HqBranchTargetsResponse | null>(null);
  const [editingBranch, setEditingBranch] = useState<HqBranchTargetProgressItem | null>(null);
  const [targetForm, setTargetForm] = useState<Partial<BranchTargetRecord>>({});
  const [savingTarget, setSavingTarget] = useState(false);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = { ...authService.getAdminAuthHeaders() };
      const qs = new URLSearchParams();
      qs.set('preset', preset);
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }

      const [rkRes, tgRes] = await Promise.all([
        fetch(`/api/admin/hq/ranking?${qs.toString()}`, { credentials: 'include', headers }),
        fetch(`/api/admin/hq/targets?periodKey=${encodeURIComponent(periodKey)}`, {
          credentials: 'include',
          headers,
        }),
      ]);

      if (rkRes.ok) {
        const rk = (await rkRes.json()) as HqBranchRankingResponse;
        setRankingData(rk);
        setDraftConfig(rk.config);
      }
      if (tgRes.ok) {
        setTargetsData(await tgRes.json());
      }
    } catch (err: any) {
      showToast(err?.message || 'Ma’lumotlarni yuklashda xatolik', 'warning');
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, periodKey, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveRankingConfig = async () => {
    if (!draftConfig || !isSuperAdmin) return;
    setSavingConfig(true);
    try {
      const res = await fetch(`/api/admin/hq/ranking/config?preset=${encodeURIComponent(preset)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(draftConfig),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Saqlashda xatolik', 'warning');
        return;
      }
      if (json.ranking) setRankingData(json.ranking);
      if (json.config) setDraftConfig(json.config);
      setShowConfigDrawer(false);
      showToast('Reyting vaznlari va mezonlari saqlandi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setSavingConfig(false);
    }
  };

  const openTargetEditor = (item: HqBranchTargetProgressItem) => {
    setEditingBranch(item);
    const r = item.target_record;
    setTargetForm({
      branch_id: item.branch_id,
      period_key: item.period_key,
      monthly_sales_target: r?.monthly_sales_target ?? 0,
      daily_sales_target: r?.daily_sales_target ?? 0,
      monthly_orders_target: r?.monthly_orders_target ?? 0,
      new_customers_target: r?.new_customers_target ?? 0,
      aov_target: r?.aov_target ?? 0,
      gross_profit_target: r?.gross_profit_target ?? 0,
      inventory_turnover_target: r?.inventory_turnover_target ?? 1.5,
      completion_rate_target: r?.completion_rate_target ?? 95,
      warning_threshold_pct: r?.warning_threshold_pct ?? 75,
    });
  };

  const handleSaveTarget = async () => {
    if (!editingBranch || !isSuperAdmin) return;
    setSavingTarget(true);
    try {
      const res = await fetch('/api/admin/hq/targets', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(targetForm),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Rejani saqlashda xatolik', 'warning');
        return;
      }
      if (json.targetsState) setTargetsData(json.targetsState);
      setEditingBranch(null);
      showToast(`${editingBranch.branch_name} uchun KPI reja saqlandi`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setSavingTarget(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs">
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-900">
            Rejalar va KPI • Adolatli Filial Reytingi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Filiallar faoliyatini kunlar, maydon va ma’lumot to‘liqligiga qarab normallashtirilgan baholash hamda oylik KPI rejalar nazorati.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('targets')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'targets' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>Rejalar va KPI</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ranking')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'ranking' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Adolatli Reyting</span>
          </button>
        </div>
      </div>

      {/* TAB 1: REJALAR VA KPI */}
      {activeTab === 'targets' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-3 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-700">Reja oyi:</label>
              <input
                type="month"
                value={periodKey}
                onChange={(e) => setPeriodKey(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50"
              />
            </div>
            {!targetsData?.can_edit && (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
                <Lock className="w-3.5 h-3.5" />
                <span>Rejalarni faqat Super Admin tahrirlashi mumkin (faqat o‘qish rejimi)</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(targetsData?.branches || []).map((br) => (
              <div
                key={br.branch_id}
                className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-black text-slate-900">{br.branch_name}</h3>
                      <span className="text-[11px] font-mono text-slate-500">{br.branch_code}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {br.period_key} • {br.elapsed_days}/{br.total_days_in_month} kun • Umumiy bajarilish:{' '}
                      <strong className="text-slate-900">
                        {br.overall_achievement_pct !== null ? `${br.overall_achievement_pct}%` : 'Reja belgilanmagan'}
                      </strong>
                    </p>
                  </div>

                  {targetsData?.can_edit && (
                    <button
                      type="button"
                      onClick={() => openTargetEditor(br)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Rejani sozlash</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {br.metrics.map((m) => {
                    const pct = Math.min(100, Math.max(0, m.achievement_pct || 0));
                    const barColor =
                      m.status === 'EXCEEDED' || m.status === 'ON_TRACK'
                        ? 'bg-emerald-500'
                        : m.status === 'WARNING'
                        ? 'bg-amber-500'
                        : m.status === 'BEHIND'
                        ? 'bg-rose-500'
                        : 'bg-slate-300';
                    const isCurrency =
                      m.key.includes('sales') || m.key === 'aov' || m.key === 'gross_profit';
                    const fmtVal = (v: number | null) =>
                      v === null ? '—' : isCurrency ? fmtUzs(v) : fmtNum(v);

                    return (
                      <div key={m.key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-800">{m.label_uz}</span>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span className="font-black text-slate-900">
                              {m.achievement_pct !== null ? `${m.achievement_pct}%` : '—'}
                            </span>
                            {m.status === 'WARNING' || m.status === 'BEHIND' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            ) : m.status === 'EXCEEDED' || m.status === 'ON_TRACK' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : null}
                          </div>
                        </div>

                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full ${barColor} rounded-full`} style={{ width: `${pct}%` }} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 tabular-nums">
                          <span>
                            Amal: <strong className="text-slate-800">{fmtVal(m.actual)}</strong> / Reja:{' '}
                            <strong className="text-slate-800">{fmtVal(m.target)}</strong>
                          </span>
                          {m.remaining !== null && m.remaining > 0 && (
                            <span>Qoldi: {fmtVal(m.remaining)}</span>
                          )}
                        </div>

                        <div className="text-[10px] text-slate-500">
                          {m.forecast_available && m.forecast_value !== null ? (
                            <span className="text-blue-700 font-semibold">
                              Prognoz: {fmtVal(m.forecast_value)} ({m.forecast_note})
                            </span>
                          ) : (
                            <span className="text-slate-400">{m.forecast_note}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: FAIR BRANCH PERFORMANCE RANKING */}
      {activeTab === 'ranking' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex-1">
              <HqDateFilterBar
                preset={preset}
                startDate={startDate}
                endDate={endDate}
                periodMeta={rankingData?.period}
                loading={loading}
                onPresetChange={setPreset}
                onStartDateChange={setStartDate}
                onEndDateChange={setEndDate}
                onRefresh={loadAll}
              />
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowConfigDrawer(!showConfigDrawer)}
                className="px-3.5 py-2.5 rounded-2xl bg-[#10182B] hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>KPI vaznlari va mezonlar</span>
              </button>
            )}
          </div>

          {showConfigDrawer && draftConfig && isSuperAdmin && (
            <div className="bg-white rounded-2xl border border-slate-300 p-4 shadow-md space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Adolatli Reyting KPI Vaznlari va Normallashtirish Sozlamalari
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mavjud bo‘lmagan o‘lchovlar (masalan, kiritilmagan shikoyatlar) vazndan chiqarilib qolgan faol mezonlarga proporsional taqsimlanadi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfigDrawer(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(Object.keys(DIMENSION_LABELS) as HqRankingDimensionKey[]).map((key) => (
                  <div key={key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{DIMENSION_LABELS[key]}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draftConfig.weights[key]}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          weights: { ...draftConfig.weights, [key]: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold text-right bg-white"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.normalization.account_for_operating_days}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        normalization: {
                          ...draftConfig.normalization,
                          account_for_operating_days: e.target.checked,
                        },
                      })
                    }
                  />
                  Ish kunlari hisobi
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.normalization.account_for_branch_size}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        normalization: {
                          ...draftConfig.normalization,
                          account_for_branch_size: e.target.checked,
                        },
                      })
                    }
                  />
                  Filial maydoni (m²)
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.normalization.account_for_branch_age}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        normalization: {
                          ...draftConfig.normalization,
                          account_for_branch_age: e.target.checked,
                        },
                      })
                    }
                  />
                  Filial yoshi
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.normalization.account_for_operating_hours}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        normalization: {
                          ...draftConfig.normalization,
                          account_for_operating_hours: e.target.checked,
                        },
                      })
                    }
                  />
                  Ish soatlari
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={handleSaveRankingConfig}
                  className="px-4 py-2 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingConfig ? 'Saqlanmoqda...' : 'Vaznlarni saqlash va qayta hisoblash'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Ranking Cards */}
          <div className="space-y-3">
            {(rankingData?.rankings || []).map((r) => (
              <div
                key={r.branch_id}
                className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl font-black text-sm flex items-center justify-center shrink-0 ${
                        r.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : r.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : r.rank === 3
                          ? 'bg-orange-200 text-orange-950'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {r.rank ? `#${r.rank}` : '—'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-slate-900">{r.branch_name}</h3>
                        <span className="text-[11px] font-mono text-slate-400">{r.branch_code}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Ish kunlari: {r.normalization_context.operating_days}</span>
                        <span>Kunlik o‘rtacha: {fmtUzs(r.normalization_context.normalized_daily_sales)}</span>
                        {r.normalization_context.branch_size_sqm && (
                          <span>Maydon: {r.normalization_context.branch_size_sqm} m²</span>
                        )}
                        <span>Ma’lumot to‘liqligi: {r.data_completeness_pct}%</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-xl font-black text-slate-900 tabular-nums">
                      {r.overall_score !== null ? `${r.overall_score} / 100` : 'Baholanmadi'}
                    </div>
                    <div className="text-[11px] font-bold text-slate-500">
                      {r.rank_change !== null
                        ? `O‘rin o‘zgarishi: ${r.rank_change > 0 ? `+${r.rank_change}` : r.rank_change}`
                        : 'Oldingi o‘rin bilan taqqoslash mavjud emas'}
                    </div>
                  </div>
                </div>

                {/* Dimensions Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {r.dimensions.map((d) => (
                    <div
                      key={d.key}
                      className={`p-2.5 rounded-xl border text-xs ${
                        d.status === 'unavailable'
                          ? 'bg-slate-50/70 border-slate-200 text-slate-500'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-800 truncate">{d.label_uz}</span>
                        {d.status === 'unavailable' ? (
                          <span className="text-[10px] font-bold text-slate-400">Mavjud emas</span>
                        ) : (
                          <span className="font-black text-slate-900 tabular-nums">
                            {d.normalized_score}/100
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                        <span>
                          Qiymat: {d.raw_value !== null ? `${fmtNum(d.raw_value)} ${d.unit}` : '—'}
                        </span>
                        <span>Vazn: {d.effective_weight}%</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Rank change reasons */}
                {r.rank_change_reasons.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 text-[11px] text-blue-900 flex items-start gap-2">
                    <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Reyting sabablari: </strong>
                      {r.rank_change_reasons.join(' • ')}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Edit Branch Targets (Super Admin Only) */}
      {editingBranch && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-[#10182B] text-white">
              <div>
                <h3 className="text-sm font-black">
                  {editingBranch.branch_name} — {periodKey} Rejalari
                </h3>
                <p className="text-[11px] text-slate-300">Haqiqiy DB ko‘rsatkichlariga qarshi KPI maqsadlari</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {(
                [
                  { k: 'monthly_sales_target', label: 'Oylik savdo rejasi (UZS)' },
                  { k: 'daily_sales_target', label: 'Kunlik savdo rejasi (UZS)' },
                  { k: 'monthly_orders_target', label: 'Oylik buyurtmalar soni' },
                  { k: 'new_customers_target', label: 'Yangi mijozlar rejasi' },
                  { k: 'aov_target', label: 'O‘rtacha chek maqsadi (UZS)' },
                  { k: 'gross_profit_target', label: 'Yalpi foyda rejasi (UZS)' },
                  { k: 'inventory_turnover_target', label: 'Ombor aylanish koeff.' },
                  { k: 'completion_rate_target', label: 'Buyurtma bajarilishi (%)' },
                  { k: 'warning_threshold_pct', label: 'Ogohlantirish chegarasi (%)' },
                ] as const
              ).map((f) => (
                <label key={f.k} className="space-y-1">
                  <span className="font-bold text-slate-700 block">{f.label}</span>
                  <input
                    type="number"
                    step="any"
                    value={Number((targetForm as any)[f.k] ?? 0)}
                    onChange={(e) =>
                      setTargetForm({ ...targetForm, [f.k]: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900"
                  />
                </label>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={savingTarget}
                onClick={handleSaveTarget}
                className="px-4 py-2 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingTarget ? 'Saqlanmoqda...' : 'Rejani saqlash'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
