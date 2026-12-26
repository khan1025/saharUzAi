import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CheckSquare,
  Square,
  Download,
  ExternalLink,
  Award,
  TrendingUp,
} from 'lucide-react';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import type {
  HqBranchComparisonItem,
  HqBranchComparisonResponse,
  HqDateRangePreset,
} from '../../../types';
import {
  DeltaIndicator,
  HqDateFilterBar,
  fmtCompactUzs,
  fmtNum,
  fmtUzs,
  triggerHqReportDownload,
} from './hqShared';

type ComparisonTab = 'sales' | 'orders' | 'pos' | 'customers' | 'inventory' | 'finance';

interface HqBranchComparisonViewProps {
  isSuperAdmin: boolean;
  onNavigateModule: (modId: string) => void;
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

export const HqBranchComparisonView: React.FC<HqBranchComparisonViewProps> = ({
  isSuperAdmin,
  onNavigateModule,
  showToast,
}) => {
  const [preset, setPreset] = useState<HqDateRangePreset>('this_month');
  const [startDate, setStartDate] = useState<string>(() => getTashkentDateString());
  const [endDate, setEndDate] = useState<string>(() => getTashkentDateString());
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ComparisonTab>('sales');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<HqBranchComparisonResponse | null>(null);

  const loadComparison = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('preset', preset);
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      if (selectedBranchIds.length > 0) {
        qs.set('branchIds', selectedBranchIds.join(','));
      }
      const res = await fetch(`/api/admin/hq/comparison?${qs.toString()}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Taqqoslash ma’lumotlarini yuklashda xatolik', 'warning');
        return;
      }
      setData(json);
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, selectedBranchIds, showToast]);

  useEffect(() => {
    loadComparison();
  }, [loadComparison]);

  const toggleBranch = (branchId: string) => {
    setSelectedBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  const branches: HqBranchComparisonItem[] = data?.branches || [];
  const maxSales = Math.max(1, ...branches.map((b) => b.sales.net_sales));

  const handleExport = async (format: 'csv' | 'excel' | 'pdf') => {
    const res = await triggerHqReportDownload({
      reportType: 'branch_comparison',
      format,
      preset,
      startDate,
      endDate,
      branchIds: selectedBranchIds.length > 0 ? selectedBranchIds : undefined,
    });
    if (!res.ok) showToast(res.error || 'Eksport xatosi', 'warning');
    else showToast('Taqqoslash hisoboti yuklab olindi', 'success');
  };

  const tabItems: Array<{ id: ComparisonTab; label: string }> = useMemo(
    () => [
      { id: 'sales', label: 'A. Savdo' },
      { id: 'orders', label: 'B. Buyurtmalar' },
      { id: 'pos', label: 'C. POS va Kassa' },
      { id: 'customers', label: 'D. Mijozlar' },
      { id: 'inventory', label: 'E. Ombor' },
      { id: 'finance', label: 'F. Moliya va Foyda' },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs">
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-900">
            Filiallar Taqqoslash (Side-by-Side Analytics)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Savdo, buyurtmalar, POS, mijozlar, ombor va sof foyda bo‘yicha aniq filiallararo taqqoslash. Onlayn va POS ikki marta hisoblanmaydi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
        </div>
      </div>

      <HqDateFilterBar
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        periodMeta={data?.period}
        loading={loading}
        onPresetChange={setPreset}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onRefresh={loadComparison}
      />

      {/* Exact Branch Selector */}
      {isSuperAdmin && data && data.available_branches.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              Taqqoslash uchun filiallarni tanlang ({selectedBranchIds.length === 0 ? 'Barchasi tanlangan' : `${selectedBranchIds.length} ta tanlangan`})
            </span>
            {selectedBranchIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedBranchIds([])}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Barchasini ko‘rsatish
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {data.available_branches.map((br) => {
              const checked = selectedBranchIds.includes(br.branch_id);
              return (
                <button
                  key={br.branch_id}
                  type="button"
                  onClick={() => toggleBranch(br.branch_id)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                    checked
                      ? 'bg-[#10182B] text-white border-[#10182B]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{br.branch_name}</span>
                  <span className="text-[10px] opacity-70 font-mono">{br.branch_code}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Visual Chart & Ranking Strip */}
      {branches.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#E51F2B]" />
              <h2 className="text-sm font-black text-slate-900">Sof Savdo va Foyda Marjasi Diagrammasi</h2>
            </div>
            <span className="text-[11px] text-slate-500">Yalpi/Sof savdo ≠ Sof foyda</span>
          </div>
          <div className="space-y-2.5">
            {branches.map((br) => {
              const pct = Math.max(2, Math.round((br.sales.net_sales / maxSales) * 100));
              return (
                <div key={br.branch_id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-black text-[10px]">
                        #{br.rank_by_net_sales}
                      </span>
                      <span className="font-bold text-slate-900">{br.branch_name}</span>
                      <span className="text-[11px] text-slate-400 font-mono">{br.branch_code}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="font-black text-slate-900">{fmtUzs(br.sales.net_sales)}</span>
                      <DeltaIndicator delta={br.sales.sales_growth_pct} />
                    </div>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#E51F2B] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* A-F Section Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-wrap gap-1.5 bg-slate-50/70">
          {tabItems.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                activeTab === t.id
                  ? 'bg-[#10182B] text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'sales' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">Yalpi savdo</th>
                  <th className="text-right px-3 py-2.5">Chegirmalar</th>
                  <th className="text-right px-3 py-2.5">Qaytarishlar</th>
                  <th className="text-right px-3 py-2.5">Sof savdo</th>
                  <th className="text-right px-3 py-2.5">O‘sish</th>
                  <th className="text-right px-3 py-2.5">Kunlik o‘rtacha</th>
                  <th className="text-right px-3 py-2.5">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-500" />
                        <span>{b.branch_name}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">{b.branch_code}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.sales.gross_sales)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700">{fmtUzs(b.sales.discounts)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-600">{fmtUzs(b.sales.refunds)}</td>
                    <td className="px-3 py-2.5 text-right font-black text-slate-900">{fmtUzs(b.sales.net_sales)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <DeltaIndicator delta={b.sales.sales_growth_pct} />
                    </td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.sales.daily_average_sales)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigateModule('branches')}
                        className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-bold cursor-pointer"
                      >
                        <span>Batafsil</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'orders' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">Jami</th>
                  <th className="text-right px-3 py-2.5">Yakunlangan</th>
                  <th className="text-right px-3 py-2.5">Kutilmoqda</th>
                  <th className="text-right px-3 py-2.5">Bekor qilingan</th>
                  <th className="text-right px-3 py-2.5">Olib ketish</th>
                  <th className="text-right px-3 py-2.5">Yetkazib berish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{b.branch_name}</td>
                    <td className="px-3 py-2.5 text-right font-bold">{fmtNum(b.orders.total_orders)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-bold">{fmtNum(b.orders.completed_orders)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(b.orders.pending_orders)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-600">{fmtNum(b.orders.cancelled_orders)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.orders.pickup_orders)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.orders.delivery_orders)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'pos' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">POS cheklar</th>
                  <th className="text-right px-3 py-2.5">Naqd</th>
                  <th className="text-right px-3 py-2.5">Karta</th>
                  <th className="text-right px-3 py-2.5">Boshqa</th>
                  <th className="text-right px-3 py-2.5">Qaytarish</th>
                  <th className="text-right px-3 py-2.5">Kassa farqi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{b.branch_name}</td>
                    <td className="px-3 py-2.5 text-right font-bold">{fmtNum(b.pos.total_pos_transactions)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.pos.cash_sales)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.pos.card_sales)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.pos.other_payment_sales)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-600">{fmtUzs(b.pos.refunds)}</td>
                    <td
                      className={`px-3 py-2.5 text-right font-bold ${
                        Math.abs(b.pos.cash_discrepancies) > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {fmtUzs(b.pos.cash_discrepancies)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'customers' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">Yangi mijozlar</th>
                  <th className="text-right px-3 py-2.5">Qaytgan mijozlar</th>
                  <th className="text-right px-3 py-2.5">Faol mijozlar</th>
                  <th className="text-right px-3 py-2.5">Xarid chastotasi</th>
                  <th className="text-right px-3 py-2.5">O‘rtacha chek</th>
                  <th className="text-right px-3 py-2.5">Saqlab qolish (Retention)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{b.branch_name}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-bold">{fmtNum(b.customers.new_customers)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.customers.returning_customers)}</td>
                    <td className="px-3 py-2.5 text-right font-bold">{fmtNum(b.customers.active_customers)}</td>
                    <td className="px-3 py-2.5 text-right">{b.customers.purchase_frequency}x</td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.customers.average_purchase_value)}</td>
                    <td className="px-3 py-2.5 text-right">
                      {b.customers.retention_available && b.customers.customer_retention_pct !== null
                        ? `${b.customers.customer_retention_pct}%`
                        : 'Yetarli emas'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'inventory' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">Ombor qiymati</th>
                  <th className="text-right px-3 py-2.5">Kirim</th>
                  <th className="text-right px-3 py-2.5">Chiqim</th>
                  <th className="text-right px-3 py-2.5">Aylanish</th>
                  <th className="text-right px-3 py-2.5">Kam qoldiq</th>
                  <th className="text-right px-3 py-2.5">Tugagan</th>
                  <th className="text-right px-3 py-2.5">Sekin harakat</th>
                  <th className="text-right px-3 py-2.5">Tuzatishlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{b.branch_name}</td>
                    <td className="px-3 py-2.5 text-right">
                      {b.inventory.stock_value_reliable ? fmtCompactUzs(b.inventory.stock_value) : 'Ishonchsiz'}
                    </td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.inventory.incoming_goods_qty)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.inventory.outgoing_goods_qty)}</td>
                    <td className="px-3 py-2.5 text-right">
                      {b.inventory.inventory_turnover !== null ? `${b.inventory.inventory_turnover}x` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-amber-700 font-bold">{fmtNum(b.inventory.low_stock_items)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-600 font-bold">{fmtNum(b.inventory.out_of_stock_items)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.inventory.slow_moving_products)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtNum(b.inventory.inventory_adjustments)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'finance' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Filial</th>
                  <th className="text-right px-3 py-2.5">Tannarx (COGS)</th>
                  <th className="text-right px-3 py-2.5">Yalpi foyda</th>
                  <th className="text-right px-3 py-2.5">Operatsion xarajat</th>
                  <th className="text-right px-3 py-2.5">Sof foyda</th>
                  <th className="text-right px-3 py-2.5">Foyda marjasi</th>
                  <th className="text-right px-3 py-2.5">COGS qamrovi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {branches.map((b) => (
                  <tr key={b.branch_id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{b.branch_name}</td>
                    <td className="px-3 py-2.5 text-right">{fmtUzs(b.finance.cost_of_goods_sold)}</td>
                    <td className="px-3 py-2.5 text-right font-bold">
                      {b.finance.gross_profit_reliable ? fmtUzs(b.finance.gross_profit) : 'Ishonchsiz'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-rose-700">{fmtUzs(b.finance.operating_expenses)}</td>
                    <td className="px-3 py-2.5 text-right font-black text-emerald-700">
                      {b.finance.net_profit_reliable ? fmtUzs(b.finance.net_profit) : 'Ma’lumot to‘liq emas'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold">
                      {b.finance.profit_margin_pct !== null ? `${b.finance.profit_margin_pct}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{b.finance.cogs_coverage_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
