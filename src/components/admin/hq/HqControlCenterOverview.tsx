import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  CheckCircle2,
  PauseCircle,
  TrendingUp,
  ShoppingCart,
  Store,
  Globe,
  Users,
  Package,
  DollarSign,
  ArrowRight,
  GitCompare,
  Award,
  AlertTriangle,
  Bot,
  Target,
  BarChart3,
} from 'lucide-react';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import type {
  HqBranchRankingResponse,
  HqBranchTrendsResponse,
  HqDateRangePreset,
  HqGlobalOverviewResponse,
  HqTrendComparisonMode,
} from '../../../types';
import { DeltaIndicator, HqDateFilterBar, fmtCompactUzs, fmtNum, fmtUzs } from './hqShared';

interface HqControlCenterOverviewProps {
  isSuperAdmin: boolean;
  onNavigateModule: (modId: string) => void;
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

export const HqControlCenterOverview: React.FC<HqControlCenterOverviewProps> = ({
  isSuperAdmin,
  onNavigateModule,
  showToast,
}) => {
  const [preset, setPreset] = useState<HqDateRangePreset>('today');
  const [startDate, setStartDate] = useState<string>(() => getTashkentDateString());
  const [endDate, setEndDate] = useState<string>(() => getTashkentDateString());
  const [trendMode, setTrendMode] = useState<HqTrendComparisonMode>('today_vs_yesterday');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<HqGlobalOverviewResponse | null>(null);
  const [trends, setTrends] = useState<HqBranchTrendsResponse | null>(null);
  const [ranking, setRanking] = useState<HqBranchRankingResponse | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('preset', preset);
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }

      const trendQs = new URLSearchParams(qs);
      trendQs.set('comparisonMode', trendMode);
      trendQs.set('granularity', granularity);

      const headers = { ...authService.getAdminAuthHeaders() };
      const [ovRes, trRes, rkRes] = await Promise.all([
        fetch(`/api/admin/hq/overview?${qs.toString()}`, { credentials: 'include', headers }),
        fetch(`/api/admin/hq/trends?${trendQs.toString()}`, { credentials: 'include', headers }),
        fetch(`/api/admin/hq/ranking?preset=${encodeURIComponent(preset === 'today' ? 'this_month' : preset)}`, {
          credentials: 'include',
          headers,
        }),
      ]);

      const ovData = await ovRes.json();
      if (!ovRes.ok) {
        showToast(ovData.error || 'HQ ma’lumotlarini yuklashda xatolik', 'warning');
      } else {
        setOverview(ovData);
      }

      if (trRes.ok) {
        setTrends(await trRes.json());
      }
      if (rkRes.ok) {
        setRanking(await rkRes.json());
      }
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, trendMode, granularity, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const k = overview?.kpis;
  const maxTrendSale = Math.max(
    1,
    ...(trends?.buckets || []).map((t) => Math.max(t.sales, t.prev_sales))
  );

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-[#10182B] text-white rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border border-slate-800 shadow-sm">
        <div>
          <div className="text-[11px] font-black uppercase tracking-wider text-rose-400">
            SAHAR.UZ Retail Chain HQ Control Center
          </div>
          <h1 className="text-lg sm:text-xl font-black tracking-tight mt-0.5">
            {isSuperAdmin
              ? 'Markaziy Tarmoq Boshqaruv Markazi'
              : 'Filial Boshqaruv va BI Ko‘rsatkichlari'}
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Haqiqiy ma’lumotlar bazasiga asoslangan savdo, buyurtmalar, ombor va sof foyda nazorati (Toshkent vaqti).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => onNavigateModule('hq_comparison')}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <GitCompare className="w-4 h-4" />
              <span>Filiallar taqqoslash</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateModule('hq_ai_analyst')}
            className="px-3 py-2 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>AI Business Analyst</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('branches')}
            className="px-3 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Store className="w-4 h-4" />
            <span>Filiallar boshqaruvi</span>
          </button>
        </div>
      </div>

      {/* Date Filter */}
      <HqDateFilterBar
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        periodMeta={overview?.period}
        loading={loading}
        onPresetChange={setPreset}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onRefresh={loadData}
      />

      {/* 14 Global KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {/* 1-3: Branches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Jami filiallar</span>
            <Building2 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {k ? fmtNum(k.total_branches) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Tizimdagi filiallar</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Faol filiallar</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-black text-emerald-600 mt-1 tabular-nums">
            {k ? fmtNum(k.active_branches) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Ishlamoqda</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Yopiq filiallar</span>
            <PauseCircle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600 mt-1 tabular-nums">
            {k ? fmtNum(k.closed_branches) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Vaqtincha / nofaol</div>
        </div>

        {/* 4-5: Gross & Net Sales */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Jami savdo</span>
            <TrendingUp className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1 tabular-nums truncate" title={fmtUzs(k?.total_sales)}>
            {k ? fmtCompactUzs(k.total_sales) : '—'}
          </div>
          <div className="mt-1">
            <DeltaIndicator delta={overview?.deltas.total_sales_pct} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Sof savdo</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1 tabular-nums truncate" title={fmtUzs(k?.net_sales)}>
            {k ? fmtCompactUzs(k.net_sales) : '—'}
          </div>
          <div className="mt-1">
            <DeltaIndicator delta={overview?.deltas.net_sales_pct} />
          </div>
        </div>

        {/* 6-8: Orders, POS, Online */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Jami buyurtmalar</span>
            <ShoppingCart className="w-4 h-4 text-orange-500" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {k ? fmtNum(k.total_orders) : '—'}
          </div>
          <div className="mt-1">
            <DeltaIndicator delta={overview?.deltas.total_orders_pct} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>POS cheklar</span>
            <Store className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {k ? fmtNum(k.pos_transactions) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Kassa sotuvi</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Onlayn buyurtma</span>
            <Globe className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {k ? fmtNum(k.online_orders) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Ikki hisobsiz</div>
        </div>

        {/* 9-10: Active & New Customers */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Faol mijozlar</span>
            <Users className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {k ? fmtNum(k.active_customers) : '—'}
          </div>
          <div className="mt-1">
            <DeltaIndicator delta={overview?.deltas.active_customers_pct} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Yangi mijozlar</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
            {k ? fmtNum(k.new_customers) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Birinchi xarid</div>
        </div>

        {/* 11-12: Inventory receiving & Stock value */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Tovar kirimi</span>
            <Package className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1 tabular-nums truncate" title={fmtUzs(k?.inventory_receiving_value)}>
            {k ? fmtCompactUzs(k.inventory_receiving_value) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Kirim qiymati</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Ombor qiymati</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1 tabular-nums truncate" title={fmtUzs(k?.inventory_value)}>
            {k ? (k.inventory_value_reliable ? fmtCompactUzs(k.inventory_value) : 'Ishonchsiz') : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {k ? `Tannarx qamrovi: ${k.inventory_cost_coverage_pct}%` : '—'}
          </div>
        </div>

        {/* 13-14: Gross & Net Profit */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Yalpi foyda</span>
            <BarChart3 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1 tabular-nums truncate" title={fmtUzs(k?.gross_profit)}>
            {k ? (k.gross_profit_reliable ? fmtCompactUzs(k.gross_profit) : 'Ma’lumot yetarli emas') : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {k ? `COGS: ${k.cogs_coverage_pct}%` : '—'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Sof foyda</span>
            <DollarSign className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-base sm:text-lg font-black text-emerald-700 mt-1 tabular-nums truncate" title={fmtUzs(k?.net_profit)}>
            {k ? (k.net_profit_reliable ? fmtCompactUzs(k.net_profit) : 'Xarajat to‘liq emas') : '—'}
          </div>
          <div className="mt-1">
            {k?.net_profit_reliable ? (
              <DeltaIndicator delta={overview?.deltas.net_profit_pct} />
            ) : (
              <span className="text-[11px] text-amber-600 font-semibold">Ishonchsiz</span>
            )}
          </div>
        </div>
      </div>

      {/* Trends Chart + Period-over-period Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900">Tarmoq Savdo Dinamikasi va Taqqoslash</h2>
              <p className="text-xs text-slate-500">
                {trends
                  ? `${trends.period.startDate}..${trends.period.endDate} vs ${trends.period.prevStartDate}..${trends.period.prevEndDate}`
                  : 'Davrlar kesimida o‘sish va pasayish'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'today_vs_yesterday', label: 'Bugun vs Kecha' },
                  { id: 'this_week_vs_prev_week', label: 'Shu hafta vs Oldingi' },
                  { id: 'this_month_vs_prev_month', label: 'Shu oy vs Oldingi' },
                  { id: 'period_vs_prev_period', label: 'Tanlangan davr' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTrendMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    trendMode === m.id
                      ? 'bg-[#E51F2B] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <select
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as any)}
                className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 bg-slate-50"
              >
                <option value="daily">Kunlik</option>
                <option value="weekly">Haftalik</option>
                <option value="monthly">Oylik</option>
              </select>
            </div>
          </div>

          {trends && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-semibold">Sof savdo</div>
                <div className="text-sm font-black text-slate-900 tabular-nums mt-0.5">
                  {fmtCompactUzs(trends.summary.current_sales)}
                </div>
                <DeltaIndicator delta={trends.summary.sales_delta_pct} />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-semibold">Buyurtmalar</div>
                <div className="text-sm font-black text-slate-900 tabular-nums mt-0.5">
                  {fmtNum(trends.summary.current_orders)} ta
                </div>
                <DeltaIndicator delta={trends.summary.orders_delta_pct} />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-semibold">Mijozlar</div>
                <div className="text-sm font-black text-slate-900 tabular-nums mt-0.5">
                  {fmtNum(trends.summary.current_customers)} ta
                </div>
                <DeltaIndicator delta={trends.summary.customers_delta_pct} />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-semibold">Ombor chiqimi</div>
                <div className="text-sm font-black text-slate-900 tabular-nums mt-0.5">
                  {fmtNum(trends.summary.inventory_turnover_qty)} birlik
                </div>
                <span className="text-[11px] text-slate-400">Davr bo‘yicha</span>
              </div>
            </div>
          )}

          {/* Clean Bar Comparison Chart */}
          <div className="pt-2">
            {trends && trends.buckets.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#E51F2B] inline-block" />
                    Joriy davr
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                    Oldingi davr
                  </span>
                </div>
                <div className="h-44 flex items-end gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
                  {trends.buckets.map((pt) => {
                    const curH = Math.max(4, Math.round((pt.sales / maxTrendSale) * 140));
                    const prevH = Math.max(4, Math.round((pt.prev_sales / maxTrendSale) * 140));
                    return (
                      <div
                        key={pt.bucket_key}
                        className="flex-1 min-w-[28px] flex flex-col items-center justify-end gap-1 group"
                        title={`${pt.label}\nJoriy: ${fmtUzs(pt.sales)}\nOldingi: ${fmtUzs(pt.prev_sales)}`}
                      >
                        <div className="flex items-end gap-0.5 h-36">
                          <div
                            style={{ height: `${prevH}px` }}
                            className="w-2.5 bg-slate-300 rounded-t-xs transition-all"
                          />
                          <div
                            style={{ height: `${curH}px` }}
                            className="w-2.5 bg-[#E51F2B] rounded-t-xs transition-all"
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 truncate max-w-full">
                          {pt.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Tanlangan davr uchun dinamika ma’lumotlari topilmadi
              </div>
            )}
          </div>
        </div>

        {/* Fair Branch Performance Ranking Snapshot */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4.5 h-4.5 text-amber-500" />
                <h2 className="text-sm font-black text-slate-900">Adolatli Filial Reytingi</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateModule('hq_targets')}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
              >
                <span>Batafsil</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              {(ranking?.rankings || []).slice(0, 5).map((r) => (
                <div
                  key={r.branch_id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                        r.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : r.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {r.rank ?? '—'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{r.branch_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        To‘liqlik: {r.data_completeness_pct}% • {r.normalization_context.operating_days} kun
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-slate-900 tabular-nums">
                      {r.overall_score !== null ? r.overall_score : '—'}
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      {r.score_change !== null
                        ? `${r.score_change >= 0 ? '+' : ''}${r.score_change} ball`
                        : 'ball'}
                    </div>
                  </div>
                </div>
              ))}
              {(!ranking || ranking.rankings.length === 0) && (
                <div className="py-8 text-center text-xs text-slate-400">Reyting ma’lumoti yuklanmoqda</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigateModule('hq_alerts')}
              className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Ogohlantirishlar</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('hq_targets')}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Target className="w-3.5 h-3.5" />
              <span>Rejalar va KPI</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
