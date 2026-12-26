import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart3,
  Package,
  Plus,
  RefreshCw,
  Search,
  Users,
  FileSpreadsheet,
  Send,
  Download,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowDownToLine,
  ArrowLeftRight,
  Building2,
  X,
  TrendingUp,
  Layers,
  ClipboardCheck,
  ShieldAlert,
  Truck,
  Check,
  Ban,
  Printer,
} from 'lucide-react';
import { buildTabularPdfBytes, triggerPdfDownload } from '../../../utils/simplePdf';
import {
  Branch,
  BranchInventoryTransaction,
  BranchFinancialSummary,
  BranchStockTransfer,
  BranchReconciliationItem,
  DailyBranchReport,
  DailyConsolidatedReport,
  AdminUser,
  Product,
} from '../../../types';
import { authService } from '../../../services/authService';
import { quickAccessService } from '../../../services/quickAccessService';
import { db } from '../../../services/database';
import { getTashkentDateString, getTashkentPeriodBounds } from '../../../utils/tashkentDate';

interface SharedPanelProps {
  branches: Branch[];
  adminUser?: AdminUser | null;
  isSuperAdmin: boolean;
  initialBranchId?: string;
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
}

interface BranchInventoryRow {
  branch_id: string;
  warehouse_id?: string;
  product_id: string;
  product_name?: string;
  barcode?: string;
  unit?: string;
  price?: number;
  sale_price?: number;
  cost_price?: number;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  low_stock_threshold: number;
  stock_cost_value?: number;
  status?: string;
  branch_status?: string;
  updated_at?: string | null;
}

const fmtMoney = (val: number | undefined | null) =>
  `${Math.round(Number(val || 0)).toLocaleString('ru-RU')} so‘m`;

const getRelativeDate = (daysAgo: number): string => {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return getTashkentDateString(d);
};

// =========================================================================
// 1. SUPER ADMIN MARKAZIY MULTI-BRANCH DASHBOARD & LEGACY RECONCILIATION
// =========================================================================
export const MultiBranchCentralDashboardPanel: React.FC<SharedPanelProps> = ({
  branches,
  showToast,
}) => {
  const [preset, setPreset] = useState<'today' | 'yesterday' | '7d' | 'month' | 'last_month' | '30d' | 'custom'>('today');
  const [startDate, setStartDate] = useState<string>(() => getRelativeDate(0));
  const [endDate, setEndDate] = useState<string>(() => getRelativeDate(0));
  const [loading, setLoading] = useState(false);
  const [consolidated, setConsolidated] = useState<any>(null);
  const [branchRows, setBranchRows] = useState<
    Array<
      BranchFinancialSummary & {
        sales_share_pct?: number;
        profit_margin_pct?: number;
        rank_by_sales?: number;
        rank_by_profit?: number;
      }
    >
  >([]);
  const [pendingTransfersCount, setPendingTransfersCount] = useState<number>(0);
  const [reconciliationPendingCount, setReconciliationPendingCount] = useState<number>(0);
  const [showReconciliation, setShowReconciliation] = useState(false);
  const [reconItems, setReconItems] = useState<BranchReconciliationItem[]>([]);
  const [reconStatusFilter, setReconStatusFilter] = useState<'NEEDS_REVIEW' | 'RESOLVED' | 'DISMISSED'>('NEEDS_REVIEW');
  const [reconLoading, setReconLoading] = useState(false);
  const [reconAssignMap, setReconAssignMap] = useState<Record<string, string>>({});

  const activeBranches = useMemo(
    () => branches.filter((b) => b.status !== 'ARCHIVED'),
    [branches]
  );

  const applyPreset = (p: 'today' | 'yesterday' | '7d' | 'month' | 'last_month' | '30d') => {
    setPreset(p);
    if (p === 'today') {
      const t = getRelativeDate(0);
      setStartDate(t);
      setEndDate(t);
    } else if (p === 'yesterday') {
      const y = getRelativeDate(1);
      setStartDate(y);
      setEndDate(y);
    } else if (p === '7d') {
      setStartDate(getRelativeDate(6));
      setEndDate(getRelativeDate(0));
    } else if (p === 'month') {
      const bounds = getTashkentPeriodBounds('this_month');
      setStartDate(getTashkentDateString(new Date(bounds.currentFrom)));
      setEndDate(getTashkentDateString(new Date(bounds.currentTo)));
    } else if (p === 'last_month') {
      const bounds = getTashkentPeriodBounds('last_month');
      setStartDate(getTashkentDateString(new Date(bounds.currentFrom)));
      setEndDate(getTashkentDateString(new Date(bounds.currentTo)));
    } else if (p === '30d') {
      setStartDate(getRelativeDate(29));
      setEndDate(getRelativeDate(0));
    }
  };

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, compRes] = await Promise.all([
        fetch(
          `/api/admin/multi-branch/dashboard?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
          {
            credentials: 'include',
            headers: { ...authService.getAdminAuthHeaders() },
          }
        ),
        fetch(
          `/api/admin/multi-branch/comparison?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
          {
            credentials: 'include',
            headers: { ...authService.getAdminAuthHeaders() },
          }
        ).catch(() => null),
      ]);
      const data = await dashRes.json();
      if (!dashRes.ok || !data.success) {
        throw new Error(data.error || 'Dashboard ma’lumotlarini yuklab bo‘lmadi');
      }
      const compJson = compRes && compRes.ok ? await compRes.json().catch(() => null) : null;
      const comparison = compJson?.success ? compJson.comparison : null;

      setConsolidated(comparison?.totals || data.consolidated || null);
      setBranchRows(
        Array.isArray(comparison?.branches)
          ? comparison.branches
          : Array.isArray(data.branches)
          ? data.branches
          : []
      );
      setPendingTransfersCount(
        Number(comparison?.pending_transfers_count ?? data.pendingTransfersCount ?? 0)
      );
      setReconciliationPendingCount(
        Number(comparison?.reconciliation_pending_count ?? data.reconciliationPendingCount ?? 0)
      );
    } catch (err: any) {
      showToast(err?.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, showToast]);

  const loadReconciliation = useCallback(async () => {
    setReconLoading(true);
    try {
      const items = await quickAccessService.getReconciliationItems(reconStatusFilter);
      setReconItems(items);
    } catch (err: any) {
      showToast(err?.message || 'Muvofiqlashtirish ro‘yxatini yuklab bo‘lmadi', 'error');
    } finally {
      setReconLoading(false);
    }
  }, [reconStatusFilter, showToast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (showReconciliation) {
      loadReconciliation();
    }
  }, [showReconciliation, loadReconciliation]);

  const handleExportComparisonCsv = async () => {
    try {
      const res = await fetch(
        `/api/admin/multi-branch/comparison/export?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
        {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }
      );
      if (!res.ok) throw new Error('CSV yuklab olishda xatolik');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sahar_filiallar_taqqoslash_${startDate}_${endDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Filiallar taqqoslash CSV yuklab olindi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'CSV yuklab olishda xatolik', 'error');
    }
  };

  const handleExportComparisonPdf = async () => {
    try {
      const res = await fetch(
        `/api/admin/multi-branch/comparison/export-pdf?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
        {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }
      );
      if (res.ok && (res.headers.get('content-type') || '').includes('application/pdf')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sahar_filiallar_taqqoslash_${startDate}_${endDate}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Filiallar taqqoslash PDF yuklab olindi', 'success');
        return;
      }
      if (branchRows.length > 0) {
        const pdfBytes = buildTabularPdfBytes({
          title: 'SAHAR.UZ - Filiallar Taqqoslash Hisoboti',
          subtitle: `Davr: ${startDate} .. ${endDate}`,
          columns: [
            { header: '#', width: 3, align: 'right' },
            { header: 'Filial', width: 24, align: 'left' },
            { header: 'Sof savdo', width: 14, align: 'right' },
            { header: 'Yalpi foyda', width: 13, align: 'right' },
            { header: 'Sof foyda', width: 13, align: 'right' },
            { header: 'Chek', width: 6, align: 'right' },
          ],
          rows: branchRows.map((b: any, idx: number) => [
            b.rank_by_sales ?? idx + 1,
            b.branch_name || b.branch_id,
            Number(b.net_sales || 0).toLocaleString('en-US'),
            Number(b.gross_profit || 0).toLocaleString('en-US'),
            Number(b.net_profit || 0).toLocaleString('en-US'),
            (b.online_orders_count || 0) + (b.pos_transactions_count || 0),
          ]),
        });
        triggerPdfDownload(`sahar_filiallar_taqqoslash_${startDate}_${endDate}.pdf`, pdfBytes);
        showToast('Filiallar taqqoslash PDF yuklab olindi', 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'PDF yuklab olishda xatolik', 'error');
    }
  };

  const handleResolveRecon = async (item: BranchReconciliationItem) => {
    const branchId = reconAssignMap[item.id] || activeBranches[0]?.id;
    if (!branchId) {
      showToast('Filialni tanlang', 'error');
      return;
    }
    try {
      await quickAccessService.resolveReconciliationItem(item.id, branchId, 'Admin paneldan biriktirildi');
      showToast('Yozuv filialga biriktirildi', 'success');
      await Promise.all([loadReconciliation(), fetchDashboard()]);
    } catch (err: any) {
      showToast(err?.message || 'Biriktirishda xatolik', 'error');
    }
  };

  const handleDismissRecon = async (item: BranchReconciliationItem) => {
    try {
      await quickAccessService.dismissReconciliationItem(item.id, 'Tekshirildi — arxiv yozuvi');
      showToast('Yozuv yopildi (DISMISSED)', 'info');
      await Promise.all([loadReconciliation(), fetchDashboard()]);
    } catch (err: any) {
      showToast(err?.message || 'Bekor qilishda xatolik', 'error');
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Date Filters & Actions */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'today', label: 'Bugun' },
            { id: 'yesterday', label: 'Kecha' },
            { id: '7d', label: '7 kun' },
            { id: 'month', label: 'Joriy oy' },
            { id: 'last_month', label: 'O‘tgan oy' },
            { id: '30d', label: '30 kun' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => applyPreset(btn.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                preset === btn.id
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPreset('custom');
              setStartDate(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
          />
          <span className="text-stone-400">—</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPreset('custom');
              setEndDate(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
          />
          <button
            type="button"
            onClick={handleExportComparisonCsv}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Export
          </button>
          <button
            type="button"
            onClick={handleExportComparisonPdf}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF Export
          </button>
          <button
            type="button"
            onClick={fetchDashboard}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-stone-900 dark:bg-stone-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      {/* Operational Alerts Strip (Pending Transfers + Legacy Reconciliation) */}
      {(pendingTransfersCount > 0 || reconciliationPendingCount > 0 || showReconciliation) && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-indigo-600" />
              <span className="text-stone-500">Jarayondagi transferlar:</span>
              <span className="font-mono font-black tabular-nums text-stone-900 dark:text-stone-100">
                {pendingTransfersCount} ta
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldAlert className={`w-4 h-4 ${reconciliationPendingCount > 0 ? 'text-amber-500' : 'text-emerald-600'}`} />
              <span className="text-stone-500">Filialga biriktirilmagan eski yozuvlar (NEEDS_REVIEW):</span>
              <span className={`font-mono font-black tabular-nums ${reconciliationPendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {reconciliationPendingCount} ta
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowReconciliation((v) => !v)}
            className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
              showReconciliation
                ? 'bg-stone-900 text-white dark:bg-stone-700'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            {showReconciliation ? 'Tekshiruv jadvalini yopish' : 'Eski yozuvlarni tekshirish'}
          </button>
        </div>
      )}

      {/* Consolidated Financial KPIs (Revenue != Profit strict separation) */}
      {consolidated && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Yalpi savdo (Gross)</span>
            <div className="text-lg font-black text-stone-900 dark:text-stone-100 mt-1 font-mono tabular-nums">
              {fmtMoney(consolidated.gross_sales)}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              Chegirma: -{fmtMoney(consolidated.discounts_total)} • Qaytarish: -{fmtMoney(consolidated.refunds_total)}
            </div>
          </div>

          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Sof savdo (Net Sales)</span>
            <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1 font-mono tabular-nums">
              {fmtMoney(consolidated.net_sales)}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              Onlayn: {consolidated.online_orders_count} • POS chek: {consolidated.pos_transactions_count}
            </div>
          </div>

          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Tannarx (COGS) & Yalpi foyda</span>
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
              {fmtMoney(consolidated.gross_profit)}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              Tannarx: {fmtMoney(consolidated.cogs_total)}
            </div>
          </div>

          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Sof foyda (Net Profit)</span>
            <div
              className={`text-lg font-black mt-1 font-mono tabular-nums ${
                Number(consolidated.net_profit) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fmtMoney(consolidated.net_profit)}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              Xarajatlar: -{fmtMoney(consolidated.operating_expenses)}
            </div>
          </div>
        </div>
      )}

      {/* Legacy Reconciliation Queue (Optional Drawer/Section) */}
      {showReconciliation && (
        <div className="bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-black">Eski yozuvlarni filialga biriktirish (Reconciliation)</h3>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(['NEEDS_REVIEW', 'RESOLVED', 'DISMISSED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReconStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    reconStatusFilter === st
                      ? 'bg-stone-900 text-white dark:bg-stone-700'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {st === 'NEEDS_REVIEW' ? 'Kutilmoqda' : st === 'RESOLVED' ? 'Biriktirilgan' : 'Rad etilgan'}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-xs text-left">
              <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2 px-3">Turi / ID</th>
                  <th className="py-2 px-3">Tavsif</th>
                  <th className="py-2 px-3">Eski filial belgisi</th>
                  <th className="py-2 px-3 text-right">Summa / Miqdor</th>
                  <th className="py-2 px-3">Maqsadli filial</th>
                  <th className="py-2 px-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {reconItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-stone-400">
                      {reconLoading ? 'Yuklanmoqda...' : 'Ushbu holatda yozuvlar topilmadi'}
                    </td>
                  </tr>
                ) : (
                  reconItems.slice(0, 60).map((it) => (
                    <tr key={it.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                      <td className="py-2.5 px-3 font-mono">
                        <div className="font-bold text-stone-800 dark:text-stone-200">{it.entity_type}</div>
                        <div className="text-[10px] text-stone-400">{it.entity_id}</div>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs truncate">{it.summary}</td>
                      <td className="py-2.5 px-3 font-mono text-stone-500">{it.legacy_branch_label || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {it.amount_or_qty !== undefined ? it.amount_or_qty.toLocaleString('ru-RU') : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        {it.status === 'NEEDS_REVIEW' ? (
                          <select
                            value={reconAssignMap[it.id] || activeBranches[0]?.id || ''}
                            onChange={(e) =>
                              setReconAssignMap((prev) => ({ ...prev, [it.id]: e.target.value }))
                            }
                            className="px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-semibold"
                          >
                            {activeBranches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono text-stone-500">{it.resolved_branch_id || it.note || '—'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {it.status === 'NEEDS_REVIEW' ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleResolveRecon(it)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              Biriktirish
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissRecon(it)}
                              className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-600 dark:text-stone-300 font-bold text-[11px] cursor-pointer"
                            >
                              Yopish
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-mono text-stone-400">{it.status}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Branch Comparison Table */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <h3 className="text-sm font-black flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-red-600" />
            Filiallar kesimida moliyaviy va operatsion taqqoslash ({branchRows.length} ta)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3"># / Filial</th>
                <th className="py-2.5 px-3 text-right">Yetkazish / Olib ketish / POS</th>
                <th className="py-2.5 px-3 text-right">Sof savdo / Ulush</th>
                <th className="py-2.5 px-3 text-right">Tannarx (COGS)</th>
                <th className="py-2.5 px-3 text-right">Yalpi foyda</th>
                <th className="py-2.5 px-3 text-right">Xarajat</th>
                <th className="py-2.5 px-3 text-right">Sof foyda / Marja</th>
                <th className="py-2.5 px-3 text-right">Ombor qiymati / Kam qoldiq</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {branchRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    {loading ? 'Yuklanmoqda...' : 'Ma’lumot topilmadi'}
                  </td>
                </tr>
              ) : (
                branchRows.map((row) => (
                  <tr key={row.branch_id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="py-3 px-3 font-bold">
                      <div className="flex items-center gap-2">
                        {row.rank_by_sales !== undefined && (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-stone-100 dark:bg-stone-800 font-mono text-[10px] font-bold text-stone-600 dark:text-stone-300">
                            {row.rank_by_sales}
                          </span>
                        )}
                        <div>
                          <div>{row.branch_name}</div>
                          <div className="text-[10px] text-stone-400 font-mono">{row.branch_id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <span className="text-blue-600 font-bold">{row.delivery_orders_count}</span> /{' '}
                      <span className="text-amber-600 font-bold">{row.pickup_orders_count}</span> /{' '}
                      <span className="text-emerald-600 font-bold">{row.pos_transactions_count}</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-bold">{fmtMoney(row.net_sales)}</div>
                      {row.sales_share_pct !== undefined && (
                        <div className="text-[10px] text-stone-400">{row.sales_share_pct}% ulush</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-500">
                      {fmtMoney(row.cogs_total)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-600">
                      {fmtMoney(row.gross_profit)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-500">
                      -{fmtMoney(row.operating_expenses)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className={`font-black ${row.net_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {fmtMoney(row.net_profit)}
                      </div>
                      {row.profit_margin_pct !== undefined && (
                        <div className="text-[10px] text-stone-400">{row.profit_margin_pct}% marja</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <div className="font-mono text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                        {fmtMoney(row.inventory_snapshot.stock_cost_value)}
                      </div>
                      <span
                        className={`inline-block mt-0.5 px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          row.inventory_snapshot.low_stock_count > 0
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        }`}
                      >
                        Kam: {row.inventory_snapshot.low_stock_count} ta
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. FILIAL OMBORI, INVENTARIZATSIYA & KIRIM (BRANCH INVENTORY)
// =========================================================================
export const BranchInventoryPanel: React.FC<SharedPanelProps> = ({
  branches,
  adminUser,
  isSuperAdmin,
  initialBranchId,
  showToast,
}) => {
  const activeBranches = useMemo(
    () => branches.filter((b) => b.status !== 'ARCHIVED'),
    [branches]
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () =>
      ((isSuperAdmin || adminUser?.branch_id === initialBranchId) && initialBranchId) ||
      (!isSuperAdmin && adminUser?.branch_id) ||
      activeBranches.find((b) => b.is_default_branch)?.id ||
      activeBranches[0]?.id ||
      ''
  );

  useEffect(() => {
    if (initialBranchId && (isSuperAdmin || adminUser?.branch_id === initialBranchId)) {
      setSelectedBranchId(initialBranchId);
    }
  }, [initialBranchId, isSuperAdmin, adminUser?.branch_id]);
  const [inventory, setInventory] = useState<BranchInventoryRow[]>([]);
  const [transactions, setTransactions] = useState<BranchInventoryTransaction[]>([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  // Edit / Adjustment Modal
  const [editingRow, setEditingRow] = useState<BranchInventoryRow | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editMinThreshold, setEditMinThreshold] = useState('5');
  const [editCostPrice, setEditCostPrice] = useState('');
  const [editSalePrice, setEditSalePrice] = useState('');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'INACTIVE' | 'OUT_OF_STOCK'>('ACTIVE');
  const [editNote, setEditNote] = useState('');

  // Receive Stock Modal
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [receiveProductId, setReceiveProductId] = useState('');
  const [receiveQty, setReceiveQty] = useState('');
  const [receiveCost, setReceiveCost] = useState('');
  const [receiveSalePrice, setReceiveSalePrice] = useState('');
  const [receiveSupplier, setReceiveSupplier] = useState('');
  const [receiveDocNo, setReceiveDocNo] = useState('');
  const [receiveNote, setReceiveNote] = useState('');

  // Stocktake Mode
  const [stocktakeMode, setStocktakeMode] = useState(false);
  const [stocktakeCounts, setStocktakeCounts] = useState<Record<string, string>>({});
  const [stocktakeNote, setStocktakeNote] = useState('');
  const [stocktakeSubmitting, setStocktakeSubmitting] = useState(false);

  const [products, setProducts] = useState<Product[]>(() => db.getProducts(true));

  useEffect(() => {
    if (!selectedBranchId && activeBranches.length > 0) {
      setSelectedBranchId(
        (!isSuperAdmin && adminUser?.branch_id) ||
          activeBranches.find((b) => b.is_default_branch)?.id ||
          activeBranches[0].id
      );
    }
  }, [activeBranches, adminUser?.branch_id, isSuperAdmin, selectedBranchId]);

  const loadInventory = useCallback(async () => {
    if (!selectedBranchId) return;
    setLoading(true);
    try {
      const [invRes, txRes] = await Promise.all([
        fetch(`/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory`, {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
        fetch(`/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory/transactions?limit=30`, {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
      ]);
      const invJson = await invRes.json();
      if (!invRes.ok || !invJson.success) {
        throw new Error(invJson.error || 'Filial omborini yuklab bo‘lmadi');
      }
      const list: BranchInventoryRow[] = Array.isArray(invJson.items)
        ? invJson.items
        : Array.isArray(invJson.inventory)
        ? invJson.inventory
        : [];
      setInventory(list);
      if (txRes.ok) {
        const txJson = await txRes.json();
        if (txJson.success && Array.isArray(txJson.transactions)) {
          setTransactions(txJson.transactions);
        }
      }
      setProducts(db.getProducts(true));
    } catch (err: any) {
      showToast(err?.message || 'Ombor ma’lumotlarini yuklashda xatolik', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, showToast]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((row) => {
      const prod = productMap.get(row.product_id);
      const avail = Number(row.available_quantity ?? Math.max(0, Number(row.quantity) - Number(row.reserved_quantity || 0)));
      if (lowStockOnly && avail > (row.low_stock_threshold ?? 5)) return false;
      if (!q) return true;
      const name = (row.product_name || prod?.name_uz || prod?.nameUz || prod?.name || row.product_id).toLowerCase();
      const sku = (row.barcode || prod?.sku || prod?.barcode || '').toLowerCase();
      return name.includes(q) || sku.includes(q) || row.product_id.toLowerCase().includes(q);
    });
  }, [inventory, productMap, search, lowStockOnly]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !selectedBranchId) return;
    const qty = Number(editQty);
    if (!Number.isFinite(qty) || qty < 0) {
      showToast('Miqdor 0 dan kichik bo‘lishi mumkin emas', 'error');
      return;
    }
    try {
      const payload: Record<string, any> = {
        quantity: qty,
        low_stock_threshold: Number(editMinThreshold) || 5,
        status: editStatus,
        note: editNote.trim() || 'Admin tomonidan filial qoldig‘i va narxlari yangilandi',
      };
      if (editCostPrice !== '' && Number.isFinite(Number(editCostPrice))) {
        payload.cost_price = Number(editCostPrice);
      }
      if (editSalePrice !== '' && Number.isFinite(Number(editSalePrice))) {
        payload.sale_price = Number(editSalePrice);
      }
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory/${encodeURIComponent(editingRow.product_id)}`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Saqlashda xatolik');
      }
      showToast('Filial qoldig‘i va narxlari saqlandi', 'success');
      setEditingRow(null);
      await loadInventory();
    } catch (err: any) {
      showToast(err?.message || 'Xatolik', 'error');
    }
  };

  const handleReceiveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId || !receiveProductId || Number(receiveQty) <= 0) {
      showToast('Mahsulot va musbat miqdorni kiriting', 'error');
      return;
    }
    try {
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory/receive`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify({
            supplierName: receiveSupplier.trim() || undefined,
            invoiceNumber: receiveDocNo.trim() || undefined,
            note: receiveNote.trim() || undefined,
            items: [
              {
                product_id: receiveProductId,
                quantity: Number(receiveQty),
                cost_price: receiveCost ? Number(receiveCost) : undefined,
                sale_price: receiveSalePrice ? Number(receiveSalePrice) : undefined,
              },
            ],
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Kirim qilishda xatolik');
      }
      showToast('Filial omboriga kirim muvaffaqiyatli bajarildi', 'success');
      setIsReceiveOpen(false);
      setReceiveProductId('');
      setReceiveQty('');
      setReceiveCost('');
      setReceiveSalePrice('');
      setReceiveSupplier('');
      setReceiveDocNo('');
      setReceiveNote('');
      await loadInventory();
    } catch (err: any) {
      showToast(err?.message || 'Kirim qilishda xatolik', 'error');
    }
  };

  const handleExportInventoryCsv = async () => {
    if (!selectedBranchId) return;
    try {
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory/export`,
        {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }
      );
      if (!res.ok) throw new Error('Ombor CSV yuklab olishda xatolik');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sahar_ombor_${selectedBranchId}_${getTashkentDateString()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Filial ombori CSV yuklab olindi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'CSV yuklab olishda xatolik', 'error');
    }
  };

  const handleExportInventoryPdf = async () => {
    if (!selectedBranchId) return;
    try {
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory/export-pdf`,
        {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }
      );
      if (res.ok && (res.headers.get('content-type') || '').includes('application/pdf')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sahar_ombor_${selectedBranchId}_${getTashkentDateString()}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Filial ombori PDF yuklab olindi', 'success');
        return;
      }
      const brName = activeBranches.find((b) => b.id === selectedBranchId)?.name || selectedBranchId;
      const pdfBytes = buildTabularPdfBytes({
        title: `SAHAR.UZ - Ombor Qoldiqlari: ${brName}`,
        subtitle: `Sana: ${getTashkentDateString()}`,
        columns: [
          { header: 'Mahsulot', width: 30, align: 'left' },
          { header: 'Shtrix-kod', width: 15, align: 'left' },
          { header: 'Mavjud', width: 9, align: 'right' },
          { header: 'Tannarx', width: 11, align: 'right' },
          { header: 'Sotuv', width: 11, align: 'right' },
        ],
        rows: filteredInventory.map((it: any) => [
          it.product_name || it.productName || it.product_id,
          it.barcode || '-',
          it.available_quantity ?? it.quantity ?? 0,
          Number(it.cost_price || 0).toLocaleString('en-US'),
          Number(it.sale_price || 0).toLocaleString('en-US'),
        ]),
      });
      triggerPdfDownload(`sahar_ombor_${selectedBranchId}_${getTashkentDateString()}.pdf`, pdfBytes);
      showToast('Filial ombori PDF yuklab olindi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'PDF yuklab olishda xatolik', 'error');
    }
  };

  const handleSubmitStocktake = async () => {
    if (!selectedBranchId) return;
    const entries = Object.entries(stocktakeCounts)
      .filter(([, raw]) => raw !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0)
      .map(([product_id, raw]) => ({
        product_id,
        counted_quantity: Number(raw),
      }));
    if (entries.length === 0) {
      showToast('Kamida 1 ta mahsulot uchun sanoq kiriting', 'error');
      return;
    }
    setStocktakeSubmitting(true);
    try {
      const res = await quickAccessService.performBranchStocktake(
        selectedBranchId,
        entries,
        stocktakeNote.trim() || 'Filial inventarizatsiyasi'
      );
      showToast(`Inventarizatsiya yakunlandi (${res.adjustedCount ?? entries.length} ta tovar yangilandi)`, 'success');
      setStocktakeMode(false);
      setStocktakeCounts({});
      setStocktakeNote('');
      await loadInventory();
    } catch (err: any) {
      showToast(err?.message || 'Inventarizatsiyada xatolik', 'error');
    } finally {
      setStocktakeSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Toolbar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <select
            value={selectedBranchId}
            disabled={!isSuperAdmin}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold disabled:opacity-75"
          >
            {activeBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} {b.code ? `(${b.code})` : ''}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mahsulot nomi yoki shtrix-kod bo‘yicha qidirish..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="rounded text-red-600"
            />
            Faqat kam qolganlar
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadInventory}
            disabled={loading}
            className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportInventoryCsv}
            className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportInventoryPdf}
            className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => {
              setStocktakeMode((v) => !v);
              setStocktakeCounts({});
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              stocktakeMode
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            {stocktakeMode ? 'Sanoqni bekor qilish' : 'Inventarizatsiya'}
          </button>
          <button
            type="button"
            onClick={() => setIsReceiveOpen(true)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <ArrowDownToLine className="w-4 h-4" />
            Filialga kirim
          </button>
        </div>
      </div>

      {/* Stocktake Save Bar */}
      {stocktakeMode && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex-1 min-w-[220px]">
            <input
              type="text"
              value={stocktakeNote}
              onChange={(e) => setStocktakeNote(e.target.value)}
              placeholder="Inventarizatsiya sababi / akt izohi..."
              className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-stone-900"
            />
          </div>
          <button
            type="button"
            disabled={stocktakeSubmitting}
            onClick={handleSubmitStocktake}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {stocktakeSubmitting ? 'Saqlanmoqda...' : 'Sanoqni tasdiqlash'}
          </button>
        </div>
      )}

      {/* Inventory Table */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 dark:bg-stone-800/70 text-stone-500 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="py-2.5 px-3">Mahsulot</th>
                <th className="py-2.5 px-3 text-right">Tannarx</th>
                <th className="py-2.5 px-3 text-right">Sotuv narx</th>
                <th className="py-2.5 px-3 text-right">Jami qoldiq</th>
                <th className="py-2.5 px-3 text-right">Band</th>
                <th className="py-2.5 px-3 text-right">Mavjud</th>
                {stocktakeMode && <th className="py-2.5 px-3 text-right">Haqiqiy sanoq</th>}
                <th className="py-2.5 px-3 text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filteredInventory.slice(0, 150).map((row) => {
                const prod = productMap.get(row.product_id);
                const avail = Number(
                  row.available_quantity ?? Math.max(0, Number(row.quantity) - Number(row.reserved_quantity || 0))
                );
                const isLow = avail <= (row.low_stock_threshold ?? 5);
                const prodName = row.product_name || prod?.name_uz || prod?.nameUz || prod?.name || row.product_id;
                const prodCode = row.barcode || prod?.barcode || prod?.sku || row.product_id;
                const prodUnit = row.unit || prod?.unit || 'dona';
                const rowCost = Number(row.cost_price ?? prod?.cost_price ?? 0);
                const rowSale = Number(row.sale_price ?? row.price ?? prod?.price ?? 0);
                return (
                  <tr key={row.product_id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-stone-900 dark:text-stone-100">{prodName}</div>
                      <div className="text-[10px] text-stone-400 font-mono">
                        {prodCode} • {prodUnit} • min {row.low_stock_threshold ?? 5}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-300">
                      {rowCost.toLocaleString('ru-RU')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                      {rowSale.toLocaleString('ru-RU')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">{row.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600">
                      {row.reserved_quantity || 0}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span
                        className={`px-2 py-0.5 rounded-lg font-mono tabular-nums font-black ${
                          row.branch_status === 'INACTIVE'
                            ? 'bg-stone-100 text-stone-500'
                            : isLow
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        }`}
                      >
                        {avail}
                      </span>
                    </td>
                    {stocktakeMode && (
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder={String(row.quantity)}
                          value={stocktakeCounts[row.product_id] ?? ''}
                          onChange={(e) =>
                            setStocktakeCounts((prev) => ({
                              ...prev,
                              [row.product_id]: e.target.value,
                            }))
                          }
                          className="w-20 px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-800 text-right font-mono font-bold"
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRow(row);
                          setEditQty(String(row.quantity));
                          setEditMinThreshold(String(row.low_stock_threshold ?? 5));
                          setEditCostPrice(String(rowCost));
                          setEditSalePrice(String(rowSale));
                          setEditStatus((row.branch_status as any) || 'ACTIVE');
                          setEditNote('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-red-600 hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        Tahrir
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredInventory.length === 0 && (
                <tr>
                  <td colSpan={stocktakeMode ? 8 : 7} className="py-8 text-center text-stone-400">
                    {loading ? 'Yuklanmoqda...' : 'Bu filial omborida mos mahsulot topilmadi'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Transactions */}
      {transactions.length > 0 && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
          <h4 className="text-xs font-black uppercase tracking-wider text-stone-500 mb-3 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-red-600" />
            So‘nggi ombor harakatlari (Audit log)
          </h4>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {transactions.slice(0, 15).map((tx) => {
              const prod = productMap.get(tx.product_id);
              const isPositive = ['RECEIVING', 'TRANSFER_IN', 'REFUND', 'RELEASE', 'MIGRATION_SEED'].includes(tx.transaction_type);
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {prod?.name_uz || prod?.nameUz || tx.product_id}
                    </div>
                    <div className="text-[10px] text-stone-500">
                      {tx.transaction_type} • {tx.note || tx.reference_id || '—'} • {tx.administrator_name || 'Tizim'}
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <span
                      className={`font-mono font-black tabular-nums ${
                        isPositive ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {isPositive ? `+${tx.quantity}` : `-${Math.abs(tx.quantity)}`}
                    </span>
                    <div className="text-[10px] text-stone-400 font-mono tabular-nums">
                      {tx.previous_quantity ?? '—'} → {tx.new_quantity ?? '—'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit Row Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdjustment}
            className="bg-white dark:bg-stone-900 rounded-2xl max-w-md w-full p-5 space-y-4 border border-stone-200 dark:border-stone-800 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">
                Filial tovarini sozlash: {editingRow.product_name || productMap.get(editingRow.product_id)?.name_uz || editingRow.product_id}
              </h3>
              <button type="button" onClick={() => setEditingRow(null)} className="p-1 text-stone-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-500 mb-1">Yangi qoldiq miqdori</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Min ogohlantirish chegarasi</label>
                <input
                  type="number"
                  min="0"
                  value={editMinThreshold}
                  onChange={(e) => setEditMinThreshold(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Filial tannarxi (so‘m)</label>
                <input
                  type="number"
                  min="0"
                  value={editCostPrice}
                  onChange={(e) => setEditCostPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Filial sotuv narxi (so‘m)</label>
                <input
                  type="number"
                  min="0"
                  value={editSalePrice}
                  onChange={(e) => setEditSalePrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-500 mb-1">Holati</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
                >
                  <option value="ACTIVE">Faol</option>
                  <option value="OUT_OF_STOCK">Tugagan</option>
                  <option value="INACTIVE">Nofaol</option>
                </select>
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Sabab / Izoh</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Masalan: Narx yangilandi"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive Stock Modal */}
      {isReceiveOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleReceiveStock}
            className="bg-white dark:bg-stone-900 rounded-2xl max-w-lg w-full p-5 space-y-4 border border-stone-200 dark:border-stone-800 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm flex items-center gap-2">
                <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
                Filial omboriga mahsulot kirimi
              </h3>
              <button type="button" onClick={() => setIsReceiveOpen(false)} className="p-1 text-stone-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-stone-500 mb-1">Mahsulotni tanlang *</label>
                <select
                  required
                  value={receiveProductId}
                  onChange={(e) => setReceiveProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
                >
                  <option value="">Mahsulot tanlang...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name_uz || p.nameUz || p.name} ({p.unit || 'dona'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-500 mb-1">Kirim miqdori *</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={receiveQty}
                    onChange={(e) => setReceiveQty(e.target.value)}
                    placeholder="50"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-500 mb-1">Tannarx (so‘m)</label>
                  <input
                    type="number"
                    min="0"
                    value={receiveCost}
                    onChange={(e) => setReceiveCost(e.target.value)}
                    placeholder="Ixtiyoriy"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-500 mb-1">Sotuv narx (so‘m)</label>
                  <input
                    type="number"
                    min="0"
                    value={receiveSalePrice}
                    onChange={(e) => setReceiveSalePrice(e.target.value)}
                    placeholder="Ixtiyoriy"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-500 mb-1">Yetkazib beruvchi</label>
                  <input
                    type="text"
                    value={receiveSupplier}
                    onChange={(e) => setReceiveSupplier(e.target.value)}
                    placeholder="Masalan: Bosh ulgurji baza"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block text-stone-500 mb-1">Hujjat / Faktura raqami</label>
                  <input
                    type="text"
                    value={receiveDocNo}
                    onChange={(e) => setReceiveDocNo(e.target.value)}
                    placeholder="INV-2026-001"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Izoh</label>
                <input
                  type="text"
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  placeholder="Qo‘shimcha ma’lumot..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReceiveOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Kirimni tasdiqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 3. KUNLIK AVTOMATIK HISOBOTLAR (DAILY REPORTS & TELEGRAM DISPATCH)
// =========================================================================
export const DailyBranchReportsPanel: React.FC<SharedPanelProps> = ({
  isSuperAdmin,
  showToast,
}) => {
  const [reportDate, setReportDate] = useState<string>(() => getRelativeDate(0));
  const [branchReports, setBranchReports] = useState<DailyBranchReport[]>([]);
  const [consolidatedReport, setConsolidatedReport] = useState<DailyConsolidatedReport | null>(null);
  const [historyDates, setHistoryDates] = useState<DailyConsolidatedReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const [dayRes, histRes] = await Promise.all([
        fetch(`/api/admin/daily-reports/${encodeURIComponent(reportDate)}`, {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
        fetch('/api/admin/daily-reports/history?limit=14', {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
      ]);
      if (dayRes.ok) {
        const d = await dayRes.json();
        if (d.success) {
          const list = d.branchReports || d.branch_reports;
          setBranchReports(Array.isArray(list) ? list : []);
          setConsolidatedReport(d.consolidated || d.consolidated_report || null);
        }
      }
      if (histRes.ok) {
        const h = await histRes.json();
        const histList = h.consolidated || h.consolidated_reports;
        if (h.success && Array.isArray(histList)) {
          setHistoryDates(histList);
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'Hisobotlarni yuklab bo‘lmadi', 'error');
    } finally {
      setLoading(false);
    }
  }, [reportDate, showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleGenerate = async (sendTelegram: boolean) => {
    setGenerating(true);
    try {
      const res = await fetch('/api/admin/daily-reports/generate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({ date: reportDate, sendTelegram }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Hisobot yaratishda xatolik');
      }
      showToast(
        sendTelegram
          ? `${reportDate} kunlik hisobot yaratildi va Telegram yuborish tekshirildi`
          : `${reportDate} kunlik hisobot yaratildi`,
        'success'
      );
      await loadReports();
    } catch (err: any) {
      showToast(err?.message || 'Hisobot yaratishda xatolik', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch(`/api/admin/daily-reports/${encodeURIComponent(reportDate)}/export`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      if (!res.ok) throw new Error('CSV yuklab olishda xatolik');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sahar_daily_report_${reportDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('CSV hisobot yuklab olindi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'CSV yuklab olishda xatolik', 'error');
    }
  };

  const handleExportDailyPdf = () => {
    const rowsToExport = branchReports || [];
    const pdfBytes = buildTabularPdfBytes({
      title: `SAHAR.UZ - Kunlik Filiallar Moliyaviy Hisoboti (${reportDate})`,
      subtitle: consolidatedReport
        ? `Jami sof savdo: ${Number(consolidatedReport.totals?.net_sales || 0).toLocaleString('en-US')} UZS`
        : undefined,
      columns: [
        { header: 'Filial', width: 26, align: 'left' },
        { header: 'Yalpi savdo', width: 13, align: 'right' },
        { header: 'Qaytarish', width: 11, align: 'right' },
        { header: 'Sof savdo', width: 13, align: 'right' },
        { header: 'Yalpi foyda', width: 13, align: 'right' },
        { header: 'Xarajatlar', width: 12, align: 'right' },
        { header: 'Sof natija', width: 13, align: 'right' },
      ],
      rows: rowsToExport.map((r: any) => [
        r.branch_name || r.branch_id,
        Number(r.gross_sales || 0).toLocaleString('en-US'),
        Number(r.refunds_total || 0).toLocaleString('en-US'),
        Number(r.net_sales || 0).toLocaleString('en-US'),
        Number(r.gross_profit || 0).toLocaleString('en-US'),
        Number(r.operating_expenses || 0).toLocaleString('en-US'),
        Number(r.net_profit || 0).toLocaleString('en-US'),
      ]),
    });
    triggerPdfDownload(`sahar_daily_report_${reportDate}.pdf`, pdfBytes);
    showToast('Kunlik PDF hisobot yuklab olindi', 'success');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-stone-600 dark:text-stone-300">Hisobot sanasi:</span>
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
          />
          <button
            type="button"
            onClick={loadReports}
            disabled={loading}
            className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate(false)}
                className="px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Hisobotni shakllantirish
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate(true)}
                className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Yaratish va Telegramga yuborish
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Export
          </button>
          <button
            type="button"
            onClick={handleExportDailyPdf}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF Export
          </button>
        </div>
      </div>

      {consolidatedReport && (
        <div className="bg-stone-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 border border-stone-700">
          <div>
            <div className="text-xs text-stone-400">Umumiy yig‘ma hisobot ({consolidatedReport.report_date})</div>
            <div className="text-lg font-black font-mono mt-0.5">
              Sof savdo: {fmtMoney(consolidatedReport.totals.net_sales)} • Sof foyda:{' '}
              <span className="text-emerald-400">{fmtMoney(consolidatedReport.totals.net_profit)}</span>
            </div>
            <div className="text-[11px] text-stone-300 mt-1">
              Filiallar: {consolidatedReport.active_branches_count} ta • Telegram yuborish holati:{' '}
              <span className="font-mono font-bold">{consolidatedReport.delivery_status}</span>
              {consolidatedReport.last_error ? ` (${consolidatedReport.last_error})` : ''}
            </div>
          </div>
          <div className="text-right text-xs font-mono">
            <div>Tannarx (COGS): {fmtMoney(consolidatedReport.totals.cogs_total)}</div>
            <div>Xarajatlar: {fmtMoney(consolidatedReport.totals.operating_expenses)}</div>
          </div>
        </div>
      )}

      {/* Per-branch Reports Table */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Filial</th>
                <th className="py-2.5 px-3 text-right">Buyurtma / POS</th>
                <th className="py-2.5 px-3 text-right">Yalpi savdo</th>
                <th className="py-2.5 px-3 text-right">Sof savdo</th>
                <th className="py-2.5 px-3 text-right">Yalpi foyda</th>
                <th className="py-2.5 px-3 text-right">Xarajat</th>
                <th className="py-2.5 px-3 text-right">Sof foyda</th>
                <th className="py-2.5 px-3 text-right">Telegram</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {branchReports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    Ushbu sana uchun hisobot hali shakllantirilmagan. Yuqoridagi tugma orqali yarating.
                  </td>
                </tr>
              ) : (
                branchReports.map((r) => (
                  <tr key={r.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="py-3 px-3 font-bold">{r.branch_name}</td>
                    <td className="py-3 px-3 text-right font-mono">
                      {r.metrics.online_orders_count} / {r.metrics.pos_transactions_count}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{fmtMoney(r.metrics.gross_sales)}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{fmtMoney(r.metrics.net_sales)}</td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-600 font-bold">
                      {fmtMoney(r.metrics.gross_profit)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-red-500">
                      -{fmtMoney(r.metrics.operating_expenses)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-black">
                      {fmtMoney(r.metrics.net_profit)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          r.delivery_status === 'SENT'
                            ? 'bg-emerald-100 text-emerald-700'
                            : r.delivery_status === 'FAILED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {r.delivery_status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* History Quick Chips */}
      {historyDates.length > 0 && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-stone-500 mb-2">Oldingi kunlik hisobotlar tarixi:</div>
          <div className="flex flex-wrap gap-2">
            {historyDates.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setReportDate(h.report_date)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                  h.report_date === reportDate
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 hover:border-red-400'
                }`}
              >
                {h.report_date} • {fmtMoney(h.totals.net_sales)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 4. FILIAL MIJOZLARI (BRANCH CRM — ZERO DUPLICATE ACCOUNTS)
// =========================================================================
export const BranchCrmPanel: React.FC<SharedPanelProps> = ({
  branches,
  adminUser,
  isSuperAdmin,
  initialBranchId,
  showToast,
}) => {
  const activeBranches = useMemo(
    () => branches.filter((b) => b.status !== 'ARCHIVED'),
    [branches]
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () =>
      ((isSuperAdmin || adminUser?.branch_id === initialBranchId) && initialBranchId) ||
      (!isSuperAdmin && adminUser?.branch_id) ||
      activeBranches.find((b) => b.is_default_branch)?.id ||
      activeBranches[0]?.id ||
      ''
  );
  const [customers, setCustomers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialBranchId && (isSuperAdmin || adminUser?.branch_id === initialBranchId)) {
      setSelectedBranchId(initialBranchId);
    }
  }, [initialBranchId, isSuperAdmin, adminUser?.branch_id]);

  useEffect(() => {
    if (!selectedBranchId && activeBranches.length > 0) {
      setSelectedBranchId(
        (!isSuperAdmin && adminUser?.branch_id) ||
          activeBranches.find((b) => b.is_default_branch)?.id ||
          activeBranches[0].id
      );
    }
  }, [activeBranches, adminUser?.branch_id, isSuperAdmin, selectedBranchId]);

  const loadCustomers = useCallback(async () => {
    if (!selectedBranchId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(selectedBranchId)}/customers`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Filial mijozlarini yuklab bo‘lmadi');
      }
      setCustomers(Array.isArray(data.customers) ? data.customers : []);
    } catch (err: any) {
      showToast(err?.message || 'Xatolik', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, showToast]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((row) => {
      const cust = row.customer || row;
      return (
        (cust.name || '').toLowerCase().includes(q) ||
        (cust.phone || '').includes(q) ||
        (cust.username || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search]);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <select
            value={selectedBranchId}
            disabled={!isSuperAdmin}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold disabled:opacity-75"
          >
            {activeBranches.map((b) => (
              <option key={b.id} value={b.id}>
                🏢 {b.name}
              </option>
            ))}
          </select>
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mijoz ismi yoki telefoni..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={loadCustomers}
          disabled={loading}
          className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Mijoz (Yagona profil)</th>
                <th className="py-2.5 px-3">Telefon</th>
                <th className="py-2.5 px-3 text-right">Filialdagi xaridlar</th>
                <th className="py-2.5 px-3 text-right">Filialdagi summa</th>
                <th className="py-2.5 px-3 text-right">Jami tarmoq bo‘yicha</th>
                <th className="py-2.5 px-3 text-right">Cashback balans</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-stone-400">
                    {loading ? 'Yuklanmoqda...' : 'Ushbu filialda hali xarid qilgan mijozlar yo‘q'}
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const cust = row.customer || row;
                  const rowId = cust.id || row.customer_id || row.id;
                  const posCount = row.branch_pos_sales_count ?? row.branch_pos_count ?? 0;
                  const ordersCount = row.branch_orders_count ?? 0;
                  const visits = row.branch_total_visits ?? (posCount + ordersCount);
                  return (
                    <tr key={rowId} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                      <td className="py-3 px-3 font-bold">
                        <div>{cust.name || 'Mijoz'}</div>
                        {cust.username && <div className="text-[10px] text-stone-400 font-mono">@{cust.username}</div>}
                      </td>
                      <td className="py-3 px-3 font-mono">{cust.phone || '—'}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold">
                        {visits} marta{' '}
                        <span className="text-[10px] text-stone-400">
                          ({ordersCount} onlayn / {posCount} POS)
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-indigo-600">
                        {fmtMoney(row.branch_total_spent)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-stone-500">
                        {fmtMoney(row.global_total_spent ?? cust.totalSpent ?? 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">
                        {fmtMoney(row.cashback_balance ?? cust.cashbackBalance ?? 0)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. FILIALLARARO RASMIY TRANSFERLAR (INTER-BRANCH STOCK TRANSFERS)
// =========================================================================
export const BranchTransfersPanel: React.FC<SharedPanelProps> = ({
  branches,
  adminUser,
  isSuperAdmin,
  showToast,
}) => {
  const activeBranches = useMemo(
    () => branches.filter((b) => b.status !== 'ARCHIVED'),
    [branches]
  );
  const [branchFilter, setBranchFilter] = useState<string>(
    () => (!isSuperAdmin && adminUser?.branch_id ? adminUser.branch_id : '')
  );
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'OUTGOING' | 'INCOMING'>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [transfers, setTransfers] = useState<BranchStockTransfer[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [fromBranchId, setFromBranchId] = useState<string>(
    () => (!isSuperAdmin && adminUser?.branch_id) || activeBranches[0]?.id || ''
  );
  const [toBranchId, setToBranchId] = useState<string>(
    () => activeBranches.find((b) => b.id !== ((!isSuperAdmin && adminUser?.branch_id) || activeBranches[0]?.id))?.id || ''
  );
  const [transferReason, setTransferReason] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [draftItems, setDraftItems] = useState<Array<{ product_id: string; requested_qty: string }>>([
    { product_id: '', requested_qty: '1' },
  ]);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Partial/Full Receive Modal
  const [receiveTarget, setReceiveTarget] = useState<BranchStockTransfer | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [submittingReceive, setSubmittingReceive] = useState(false);

  const products = useMemo(() => db.getProducts(true).filter((p) => !p.is_deleted), []);

  const loadTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await quickAccessService.getTransfers({
        branchId: branchFilter || undefined,
        direction: directionFilter,
        status: statusFilter,
      });
      setTransfers(list);
    } catch (err: any) {
      showToast(err?.message || 'Transferlarni yuklab bo‘lmadi', 'error');
    } finally {
      setLoading(false);
    }
  }, [branchFilter, directionFilter, statusFilter, showToast]);

  useEffect(() => {
    loadTransfers();
  }, [loadTransfers]);

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromBranchId || !toBranchId || fromBranchId === toBranchId) {
      showToast('Jo‘natuvchi va qabul qiluvchi filial har xil bo‘lishi shart', 'error');
      return;
    }
    const items = draftItems
      .map((it) => ({
        product_id: it.product_id.trim(),
        requested_qty: Number(it.requested_qty),
      }))
      .filter((it) => it.product_id && Number.isFinite(it.requested_qty) && it.requested_qty > 0);
    if (items.length === 0) {
      showToast('Kamida 1 ta mahsulot va musbat miqdor kiriting', 'error');
      return;
    }
    setSubmittingCreate(true);
    try {
      await quickAccessService.createTransfer({
        from_branch_id: fromBranchId,
        to_branch_id: toBranchId,
        items,
        reason: transferReason.trim() || 'Filiallararo taqsimot',
        notes: transferNotes.trim() || undefined,
        auto_submit: autoSubmit,
        idempotency_key: `tr:${fromBranchId}:${toBranchId}:${Date.now()}`,
      });
      showToast(
        autoSubmit ? 'Transfer yaratildi va rezervga qo‘yildi' : 'Transfer qoralamasi (DRAFT) saqlandi',
        'success'
      );
      setIsCreateOpen(false);
      setTransferReason('');
      setTransferNotes('');
      setDraftItems([{ product_id: '', requested_qty: '1' }]);
      await loadTransfers();
    } catch (err: any) {
      showToast(err?.message || 'Transfer yaratishda xatolik', 'error');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleAction = async (
    action: () => Promise<any>,
    successMessage: string
  ) => {
    try {
      await action();
      showToast(successMessage, 'success');
      await loadTransfers();
    } catch (err: any) {
      showToast(err?.message || 'Amalda xatolik', 'error');
    }
  };

  const openReceiveModal = (tr: BranchStockTransfer) => {
    const initial: Record<string, string> = {};
    tr.items.forEach((it) => {
      const remaining = Math.max(0, (it.shipped_qty ?? it.requested_qty) - (it.received_qty || 0));
      initial[it.product_id] = String(remaining);
    });
    setReceiveQtyMap(initial);
    setReceiveTarget(tr);
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget) return;
    const items = receiveTarget.items
      .map((it) => ({
        product_id: it.product_id,
        received_qty: Number(receiveQtyMap[it.product_id] ?? 0),
      }))
      .filter((it) => Number.isFinite(it.received_qty) && it.received_qty > 0);
    if (items.length === 0) {
      showToast('Qabul qilinadigan musbat miqdor kiriting', 'error');
      return;
    }
    setSubmittingReceive(true);
    try {
      await quickAccessService.receiveTransfer(
        receiveTarget.id,
        items,
        `recv:${receiveTarget.id}:${Date.now()}`
      );
      showToast('Transfer tovarlari qabul qilindi', 'success');
      setReceiveTarget(null);
      await loadTransfers();
    } catch (err: any) {
      showToast(err?.message || 'Qabul qilishda xatolik', 'error');
    } finally {
      setSubmittingReceive(false);
    }
  };

  const statusBadge = (status: BranchStockTransfer['status']) => {
    const map: Record<string, string> = {
      DRAFT: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
      PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
      IN_TRANSIT: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
      PARTIALLY_RECEIVED: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
      RECEIVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
      REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
      CANCELLED: 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400',
    };
    return map[status] || 'bg-stone-100 text-stone-700';
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Toolbar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isSuperAdmin && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
            >
              <option value="">Barcha filiallar</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
          >
            <option value="ALL">Barcha yo‘nalishlar</option>
            <option value="OUTGOING">Chiquvchi (Jo‘natilgan)</option>
            <option value="INCOMING">Kiruvchi (Kutilayotgan)</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
          >
            <option value="ALL">Barcha holatlar</option>
            <option value="DRAFT">Qoralama (DRAFT)</option>
            <option value="PENDING">Tasdiqlangan (PENDING)</option>
            <option value="IN_TRANSIT">Yo‘lda (IN_TRANSIT)</option>
            <option value="PARTIALLY_RECEIVED">Qisman qabul</option>
            <option value="RECEIVED">Qabul qilindi</option>
            <option value="REJECTED">Rad etildi</option>
            <option value="CANCELLED">Bekor qilindi</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTransfers}
            disabled={loading}
            className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Yangi transfer
          </button>
        </div>
      </div>

      {/* Transfers Table */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 dark:bg-stone-800/70 text-stone-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Hujjat №</th>
                <th className="py-2.5 px-3">Yo‘nalish</th>
                <th className="py-2.5 px-3">Mahsulotlar</th>
                <th className="py-2.5 px-3">Holati</th>
                <th className="py-2.5 px-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-stone-400">
                    {loading ? 'Yuklanmoqda...' : 'Filiallararo transferlar topilmadi'}
                  </td>
                </tr>
              ) : (
                transfers.map((tr) => {
                  const canFrom = isSuperAdmin || !adminUser?.branch_id || adminUser.branch_id === tr.from_branch_id;
                  const canTo = isSuperAdmin || !adminUser?.branch_id || adminUser.branch_id === tr.to_branch_id;
                  return (
                    <tr key={tr.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-stone-900 dark:text-stone-100">
                          {tr.transferNumber}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          {new Date(tr.createdAt).toLocaleString('uz-UZ')}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold">
                          {tr.from_branch_name} → {tr.to_branch_name}
                        </div>
                        {tr.reason && <div className="text-[10px] text-stone-500">{tr.reason}</div>}
                      </td>
                      <td className="py-3 px-3">
                        <div className="space-y-0.5">
                          {tr.items.slice(0, 3).map((it) => (
                            <div key={it.product_id} className="text-[11px] font-mono">
                              <span className="font-sans font-semibold">{it.product_name}</span>:{' '}
                              <span>so‘rov {it.requested_qty}</span>
                              {it.shipped_qty !== undefined && ` / jo‘natildi ${it.shipped_qty}`}
                              {it.received_qty !== undefined && ` / qabul ${it.received_qty}`}
                            </div>
                          ))}
                          {tr.items.length > 3 && (
                            <div className="text-[10px] text-stone-400">
                              + yana {tr.items.length - 3} xil mahsulot
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${statusBadge(tr.status)}`}>
                          {tr.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {tr.status === 'DRAFT' && canFrom && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(
                                    () => quickAccessService.submitTransfer(tr.id),
                                    'Transfer tasdiqlandi va zaxira band qilindi'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Tasdiqlash
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(
                                    () => quickAccessService.cancelTransfer(tr.id, 'Qoralama bekor qilindi'),
                                    'Transfer bekor qilindi'
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold text-[11px] cursor-pointer"
                              >
                                Bekor
                              </button>
                            </>
                          )}
                          {tr.status === 'PENDING' && (
                            <>
                              {canFrom && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(
                                      () => quickAccessService.dispatchTransfer(tr.id),
                                      'Transfer yo‘lga chiqarildi (IN_TRANSIT)'
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Truck className="w-3 h-3" />
                                  Jo‘natish
                                </button>
                              )}
                              {canFrom && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(
                                      () => quickAccessService.cancelTransfer(tr.id, 'Jo‘natish bekor qilindi'),
                                      'Transfer bekor qilindi va band yechildi'
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold text-[11px] cursor-pointer"
                                >
                                  Bekor
                                </button>
                              )}
                              {canTo && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(
                                      () => quickAccessService.rejectTransfer(tr.id, 'Qabul qiluvchi filial rad etdi'),
                                      'Transfer rad etildi'
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                                >
                                  Rad etish
                                </button>
                              )}
                            </>
                          )}
                          {(tr.status === 'IN_TRANSIT' || tr.status === 'PARTIALLY_RECEIVED') && canTo && (
                            <>
                              <button
                                type="button"
                                onClick={() => openReceiveModal(tr)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Qabul qilish
                              </button>
                              {tr.status === 'IN_TRANSIT' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(
                                      () => quickAccessService.rejectTransfer(tr.id, 'Yuk rad etildi'),
                                      'Transfer rad etildi'
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                                >
                                  Rad etish
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Transfer Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTransfer}
            className="bg-white dark:bg-stone-900 rounded-2xl max-w-xl w-full p-5 space-y-4 border border-stone-200 dark:border-stone-800 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-red-600" />
                Yangi filiallararo transfer yaratish
              </h3>
              <button type="button" onClick={() => setIsCreateOpen(false)} className="p-1 text-stone-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-500 mb-1">Jo‘natuvchi filial *</label>
                <select
                  value={fromBranchId}
                  disabled={!isSuperAdmin && Boolean(adminUser?.branch_id)}
                  onChange={(e) => setFromBranchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold disabled:opacity-75"
                >
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Qabul qiluvchi filial *</label>
                <select
                  value={toBranchId}
                  onChange={(e) => setToBranchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-bold"
                >
                  {activeBranches
                    .filter((b) => b.id !== fromBranchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-700 dark:text-stone-300">Mahsulotlar ro‘yxati *</span>
                <button
                  type="button"
                  onClick={() => setDraftItems((prev) => [...prev, { product_id: '', requested_qty: '1' }])}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 font-bold text-[11px] cursor-pointer"
                >
                  + Qator qo‘shish
                </button>
              </div>
              {draftItems.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    required
                    value={row.product_id}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, product_id: e.target.value } : x))
                      )
                    }
                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-semibold"
                  >
                    <option value="">Mahsulot tanlang...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name_uz || p.nameUz || p.name} ({p.unit || 'dona'})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={row.requested_qty}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, requested_qty: e.target.value } : x))
                      )
                    }
                    className="w-24 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold text-right"
                  />
                  {draftItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-500 mb-1">Sabab</label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Masalan: Filial zaxirasini to‘ldirish"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Izoh</label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Ixtiyoriy eslatma"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={autoSubmit}
                onChange={(e) => setAutoSubmit(e.target.checked)}
                className="rounded text-red-600"
              />
              Darhol tasdiqlab zaxirani band qilish (PENDING)
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={submittingCreate}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingCreate ? 'Saqlanmoqda...' : 'Transfer yaratish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive Transfer Modal */}
      {receiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReceive}
            className="bg-white dark:bg-stone-900 rounded-2xl max-w-lg w-full p-5 space-y-4 border border-stone-200 dark:border-stone-800 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">
                Transferni qabul qilish: {receiveTarget.transferNumber}
              </h3>
              <button type="button" onClick={() => setReceiveTarget(null)} className="p-1 text-stone-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {receiveTarget.items.map((it) => {
                const maxRemain = Math.max(0, (it.shipped_qty ?? it.requested_qty) - (it.received_qty || 0));
                return (
                  <div
                    key={it.product_id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{it.product_name}</div>
                      <div className="text-[10px] text-stone-500 font-mono">
                        Jo‘natilgan: {it.shipped_qty ?? it.requested_qty} • Qolgan: {maxRemain}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={maxRemain}
                      step="any"
                      value={receiveQtyMap[it.product_id] ?? String(maxRemain)}
                      onChange={(e) =>
                        setReceiveQtyMap((prev) => ({
                          ...prev,
                          [it.product_id]: e.target.value,
                        }))
                      }
                      className="w-24 px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono font-bold text-right"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiveTarget(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={submittingReceive}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingReceive ? 'Qabul qilinmoqda...' : 'Omborga kirim qilish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
