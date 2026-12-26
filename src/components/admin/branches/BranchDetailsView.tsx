import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Store,
  RefreshCw,
  Calendar,
  Download,
  FileText,
  ShoppingCart,
  DollarSign,
  Users,
  Package,
  AlertTriangle,
  Edit3,
  BarChart3,
  TrendingUp,
  Banknote,
  CreditCard,
  Globe,
  Clock,
  CheckCircle2,
  XCircle,
  Truck,
  Layers,
  ShieldCheck,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import {
  Branch,
  BranchControlCenterDatePreset,
  BranchDetailedAnalyticsResponse,
  PaginationMeta,
  AdminUser,
} from '../../../types';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';

export type BranchDetailSection =
  | 'overview'
  | 'orders'
  | 'pos'
  | 'inventory'
  | 'customers'
  | 'employees'
  | 'finance'
  | 'reports';

interface BranchDetailsViewProps {
  branchId: string;
  branches: Branch[];
  isSuperAdmin: boolean;
  adminUser?: AdminUser | null;
  initialSection?: BranchDetailSection;
  initialRange?: BranchControlCenterDatePreset;
  initialStartDate?: string;
  initialEndDate?: string;
  onBack: () => void;
  onSelectBranch: (branchId: string) => void;
  onEditBranch: (branch: Branch) => void;
  onOpenBranchInventory: (branchId: string) => void;
  onNavigateModule?: (mod: string) => void;
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
}

const fmtMoney = (val: number | undefined | null) =>
  `${Math.round(Number(val || 0)).toLocaleString('ru-RU')} so‘m`;

const fmtInt = (val: number | undefined | null) =>
  Math.round(Number(val || 0)).toLocaleString('ru-RU');

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
};

const DATE_PRESETS: Array<{ id: BranchControlCenterDatePreset; label: string }> = [
  { id: 'today', label: 'Bugun' },
  { id: 'yesterday', label: 'Kecha' },
  { id: '7days', label: 'Oxirgi 7 kun' },
  { id: 'month', label: 'Joriy oy' },
  { id: 'last_month', label: 'O‘tgan oy' },
  { id: 'custom', label: 'Maxsus oraliq' },
];

const PaginationBar: React.FC<{
  meta?: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}> = ({ meta, onPageChange }) => {
  if (!meta || meta.total <= meta.limit) return null;
  const hasPrev = meta.page > 1;
  const hasNext = meta.page < meta.totalPages;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 text-xs">
      <span className="text-stone-500">
        Jami <strong className="text-stone-800 dark:text-stone-200">{meta.total}</strong> ta yozuv • Sahifa{' '}
        <strong className="text-stone-800 dark:text-stone-200">{meta.page}</strong> / {meta.totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={() => onPageChange(meta.page - 1)}
          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-bold disabled:opacity-40 hover:bg-stone-100 cursor-pointer flex items-center gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Oldingi
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onPageChange(meta.page + 1)}
          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-bold disabled:opacity-40 hover:bg-stone-100 cursor-pointer flex items-center gap-1"
        >
          Keyingi <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const BranchDetailsView: React.FC<BranchDetailsViewProps> = ({
  branchId,
  branches,
  isSuperAdmin,
  initialSection = 'overview',
  initialRange = 'today',
  initialStartDate,
  initialEndDate,
  onBack,
  onSelectBranch,
  onEditBranch,
  onOpenBranchInventory,
  onNavigateModule,
  showToast,
}) => {
  const [section, setSection] = useState<BranchDetailSection>(initialSection);
  const [range, setRange] = useState<BranchControlCenterDatePreset>(initialRange);
  const [customStart, setCustomStart] = useState<string>(
    () => initialStartDate || getTashkentDateString()
  );
  const [customEnd, setCustomEnd] = useState<string>(
    () => initialEndDate || getTashkentDateString()
  );
  const [analytics, setAnalytics] = useState<BranchDetailedAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pagination states
  const [ordersPage, setOrdersPage] = useState(1);
  const [posPage, setPosPage] = useState(1);
  const [shiftsPage, setShiftsPage] = useState(1);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [adjustmentsPage, setAdjustmentsPage] = useState(1);
  const [receivingPage, setReceivingPage] = useState(1);
  const [customersPage, setCustomersPage] = useState(1);
  const [employeesPosPage, setEmployeesPosPage] = useState(1);
  const [expensesPage, setExpensesPage] = useState(1);

  // Report sub-tab
  const [reportTab, setReportTab] = useState<
    'daily' | 'weekly' | 'monthly' | 'custom' | 'inventory_movement' | 'cash_register' | 'employee_activity'
  >('daily');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setOrdersPage(1);
    setPosPage(1);
    setShiftsPage(1);
    setInventoryPage(1);
    setAdjustmentsPage(1);
    setReceivingPage(1);
    setCustomersPage(1);
    setEmployeesPosPage(1);
    setExpensesPage(1);
  }, [branchId, range, customStart, customEnd]);

  const fetchAnalytics = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        range,
        limit: '15',
        ordersPage: String(ordersPage),
        posPage: String(posPage),
        shiftsPage: String(shiftsPage),
        inventoryPage: String(inventoryPage),
        adjustmentsPage: String(adjustmentsPage),
        receivingPage: String(receivingPage),
        customersPage: String(customersPage),
        employeesPosPage: String(employeesPosPage),
        expensesPage: String(expensesPage),
      });
      if (range === 'custom') {
        qs.set('startDate', customStart);
        qs.set('endDate', customEnd);
      }
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(branchId)}/analytics?${qs.toString()}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Filial ma’lumotlarini yuklashda xatolik (${res.status})`);
      }
      setAnalytics(json as BranchDetailedAnalyticsResponse);
    } catch (err: any) {
      const msg = err?.message || 'Filial analitikasini yuklab bo‘lmadi';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [
    branchId,
    range,
    customStart,
    customEnd,
    ordersPage,
    posPage,
    shiftsPage,
    inventoryPage,
    adjustmentsPage,
    receivingPage,
    customersPage,
    employeesPosPage,
    expensesPage,
    showToast,
  ]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExport = async (kind: 'csv' | 'pdf') => {
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom') {
        qs.set('startDate', customStart);
        qs.set('endDate', customEnd);
      }
      const url = `/api/admin/branches/${encodeURIComponent(branchId)}/analytics/${
        kind === 'pdf' ? 'export-pdf' : 'export'
      }?${qs.toString()}`;
      const res = await fetch(url, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      if (!res.ok) {
        throw new Error(`Eksportda xatolik (${res.status})`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      const periodStart = analytics?.period?.startDate || customStart;
      const periodEnd = analytics?.period?.endDate || customEnd;
      a.download = `sahar_filial_${branchId}_${periodStart}_${periodEnd}.${kind}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      showToast(kind === 'pdf' ? 'PDF hisobot yuklab olindi' : 'CSV hisobot yuklab olindi', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Hisobotni yuklab olishda xatolik', 'error');
    }
  };

  const activeBranches = branches.filter((b) => b.status !== 'ARCHIVED');
  const branchObj = analytics?.branch || branches.find((b) => b.id === branchId);

  const sectionTabs: Array<{ id: BranchDetailSection; label: string; icon: any }> = [
    { id: 'overview', label: 'A. Umumiy', icon: BarChart3 },
    { id: 'orders', label: 'B. Buyurtmalar', icon: ShoppingCart },
    { id: 'pos', label: 'C. POS & Kassa', icon: Banknote },
    { id: 'inventory', label: 'D. Ombor', icon: Package },
    { id: 'customers', label: 'E. Mijozlar', icon: Users },
    { id: 'employees', label: 'F. Xodimlar', icon: UserCheck },
    { id: 'finance', label: 'G. Moliya', icon: DollarSign },
    { id: 'reports', label: 'H. Hisobotlar', icon: FileText },
  ];

  return (
    <div className="space-y-5 animate-fade-in text-stone-900 dark:text-stone-100 pb-16">
      {/* Top Header & Navigation */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-800 to-stone-900 border border-stone-700/80 rounded-3xl p-5 md:p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 transition-all cursor-pointer shrink-0"
              title="Filiallar ro‘yxatiga qaytish"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-red-600 text-white font-mono text-[11px] font-bold">
                  {branchObj?.code || branchId}
                </span>
                <h2 className="text-lg md:text-2xl font-black tracking-tight truncate">
                  {branchObj?.name || 'Filial tafsilotlari'}
                </h2>
                {branchObj?.status === 'ACTIVE' ? (
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                    Faol
                  </span>
                ) : branchObj?.status === 'TEMPORARILY_CLOSED' ? (
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                    Vaqtincha yopiq
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-stone-300">
                {branchObj?.address || branchObj?.city || 'Manzil ko‘rsatilmagan'} • Menejer:{' '}
                <strong className="text-white">{branchObj?.manager_name || branchObj?.manager || '—'}</strong> (
                {branchObj?.manager_phone || branchObj?.phone || '—'})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && activeBranches.length > 1 && (
              <select
                aria-label="Filialni almashtirish"
                value={branchId}
                onChange={(e) => onSelectBranch(e.target.value)}
                className="px-3 py-2 rounded-2xl bg-stone-800 border border-stone-700 text-xs font-bold text-white cursor-pointer"
              >
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code || b.id})
                  </option>
                ))}
              </select>
            )}
            {branchObj && (
              <button
                type="button"
                onClick={() => onEditBranch(branchObj)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" /> Tahrirlash
              </button>
            )}
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={fetchAnalytics}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Date Filter Bar (Asia/Tashkent) */}
        <div className="mt-5 pt-4 border-t border-stone-700/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-stone-400 flex items-center gap-1 mr-1">
              <Calendar className="w-3.5 h-3.5" /> Sana (Asia/Tashkent):
            </span>
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setRange(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  range === p.id
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-stone-800/80 text-stone-300 hover:bg-stone-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-stone-800 border border-stone-700 text-white font-mono"
              />
              <span className="text-stone-400">—</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-stone-800 border border-stone-700 text-white font-mono"
              />
            </div>
          )}

          {analytics?.period && (
            <span className="text-[11px] font-mono text-stone-400">
              {analytics.period.startDate} — {analytics.period.endDate} ({analytics.period.timezone})
            </span>
          )}
        </div>
      </div>

      {/* Section Navigation Tabs (A - H) */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-stone-900 p-2 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs">
        {sectionTabs.map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && !analytics && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-12 text-center text-xs text-stone-500">
          Filial analitikasi yuklanmoqda...
        </div>
      )}

      {analytics && (
        <>
          {/* SECTION A: OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Jami savdo (Gross)</span>
                  <span className="text-base md:text-lg font-black font-mono text-stone-900 dark:text-white mt-1 block">
                    {fmtMoney(analytics.overview.total_sales)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Sof savdo (Net Sales)</span>
                  <span className="text-base md:text-lg font-black font-mono text-emerald-600 mt-1 block">
                    {fmtMoney(analytics.overview.net_sales)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Jami buyurtma va cheklar</span>
                  <span className="text-base md:text-lg font-black font-mono text-stone-900 dark:text-white mt-1 block">
                    {fmtInt(analytics.overview.total_orders)} ta
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">O‘rtacha chek (AOV)</span>
                  <span className="text-base md:text-lg font-black font-mono text-indigo-600 mt-1 block">
                    {fmtMoney(analytics.overview.average_order_value)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Onlayn savdo</span>
                  <span className="text-base md:text-lg font-black font-mono text-blue-600 mt-1 block">
                    {fmtMoney(analytics.overview.online_sales)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Oflayn POS savdo</span>
                  <span className="text-base md:text-lg font-black font-mono text-amber-600 mt-1 block">
                    {fmtMoney(analytics.overview.offline_pos_sales)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Jami mijozlar</span>
                  <span className="text-base md:text-lg font-black font-mono text-stone-900 dark:text-white mt-1 block">
                    {fmtInt(analytics.overview.total_customers)} nafar
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Yangi mijozlar</span>
                  <span className="text-base md:text-lg font-black font-mono text-emerald-600 mt-1 block">
                    {fmtInt(analytics.overview.new_customers)} nafar
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-stone-500">Yalpi foyda</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                        analytics.overview.gross_profit_reliable
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {analytics.overview.cogs_known_coverage_pct}% tannarx
                    </span>
                  </div>
                  <span className="text-base md:text-lg font-black font-mono text-stone-900 dark:text-white mt-1 block">
                    {analytics.overview.gross_profit_reliable
                      ? fmtMoney(analytics.overview.gross_profit)
                      : 'Tannarx to‘liq emas'}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-stone-500">Sof foyda</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                        analytics.overview.net_profit_reliable
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {analytics.overview.expenses_records_count} xarajat
                    </span>
                  </div>
                  <span className="text-base md:text-lg font-black font-mono text-stone-900 dark:text-white mt-1 block">
                    {analytics.overview.net_profit_reliable
                      ? fmtMoney(analytics.overview.net_profit)
                      : 'Ma’lumot yetarli emas'}
                  </span>
                </div>
              </div>

              {(!analytics.overview.gross_profit_reliable || !analytics.overview.net_profit_reliable) && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Foyda tushumdan mustaqil hisoblanadi: tannarx (COGS qamrovi:{' '}
                    {analytics.overview.cogs_known_coverage_pct}%) yoki operatsion xarajat yozuvlari to‘liq bo‘lmaganda foyda taxminiy chiqarilmaydi.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* SECTION B: ORDERS */}
          {section === 'orders' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Jami onlayn buyurtmalar</span>
                  <strong className="text-lg font-mono font-black">{fmtInt(analytics.orders.total_orders)}</strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Yakunlangan</span>
                  <strong className="text-lg font-mono font-black text-emerald-600">
                    {fmtInt(analytics.orders.completed_orders)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Kutilayotgan / Jarayonda</span>
                  <strong className="text-lg font-mono font-black text-amber-600">
                    {fmtInt(analytics.orders.pending_orders)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Bekor qilingan</span>
                  <strong className="text-lg font-mono font-black text-rose-600">
                    {fmtInt(analytics.orders.cancelled_orders)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Olib ketish (Pickup)</span>
                  <strong className="text-lg font-mono font-black text-indigo-600">
                    {fmtInt(analytics.orders.pickup_orders)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Yetkazib berish (Delivery)</span>
                  <strong className="text-lg font-mono font-black text-blue-600">
                    {fmtInt(analytics.orders.delivery_orders)}
                  </strong>
                </div>
              </div>

              {/* Status Breakdown */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                <h4 className="text-xs font-bold uppercase text-stone-500 mb-2.5">
                  Buyurtma holatlari bo‘yicha taqsimot
                </h4>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(analytics.orders.status_breakdown || {}).length === 0 ? (
                    <span className="text-xs text-stone-400">Tanlangan oraliqda buyurtmalar mavjud emas</span>
                  ) : (
                    Object.entries(analytics.orders.status_breakdown).map(([statusKey, count]) => (
                      <div
                        key={statusKey}
                        className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold flex items-center gap-2"
                      >
                        <span>{statusKey}</span>
                        <span className="font-mono text-red-600">{count} ta</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Orders Table */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Buyurtma №</th>
                        <th className="py-2.5 px-3">Mijoz</th>
                        <th className="py-2.5 px-3">Turi</th>
                        <th className="py-2.5 px-3">To‘lov</th>
                        <th className="py-2.5 px-3">Holat</th>
                        <th className="py-2.5 px-3 text-right">Summa</th>
                        <th className="py-2.5 px-3 text-right">Sana</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.orders.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-stone-400">
                            Buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.orders.items.map((o) => (
                          <tr key={o.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3 font-mono font-bold">#{o.order_number}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold">{o.customer_name || 'Mijoz'}</div>
                              <div className="text-[10px] text-stone-400 font-mono">{o.customer_phone}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 font-bold text-[10px]">
                                {o.fulfillment_type === 'PICKUP' ? 'Olib ketish' : 'Yetkazish'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">{o.payment_method}</td>
                            <td className="py-2.5 px-3 font-bold">{o.canonical_status || o.status}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(o.total)}</td>
                            <td className="py-2.5 px-3 text-right text-stone-500 font-mono">
                              {fmtDateTime(o.created_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.orders.pagination} onPageChange={setOrdersPage} />
              </div>
            </div>
          )}

          {/* SECTION C: POS & CASH REGISTER */}
          {section === 'pos' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Naqd savdo</span>
                  <strong className="text-base font-mono font-black block">
                    {fmtMoney(analytics.pos_cash_register.cash_transactions.amount)}
                  </strong>
                  <span className="text-[10px] text-stone-400">
                    {analytics.pos_cash_register.cash_transactions.count} ta chek
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Karta (Terminal)</span>
                  <strong className="text-base font-mono font-black block text-indigo-600">
                    {fmtMoney(analytics.pos_cash_register.card_transactions.amount)}
                  </strong>
                  <span className="text-[10px] text-stone-400">
                    {analytics.pos_cash_register.card_transactions.count} ta chek
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Onlayn to‘lovlar</span>
                  <strong className="text-base font-mono font-black block text-blue-600">
                    {fmtMoney(analytics.pos_cash_register.online_payment_transactions.amount)}
                  </strong>
                  <span className="text-[10px] text-stone-400">
                    {analytics.pos_cash_register.online_payment_transactions.count} ta
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Jami POS cheklar</span>
                  <strong className="text-base font-mono font-black block text-emerald-600">
                    {fmtInt(analytics.pos_cash_register.total_pos_transactions)} ta
                  </strong>
                  <span className="text-[10px] text-stone-400">
                    {fmtMoney(analytics.pos_cash_register.total_pos_amount)}
                  </span>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Ochilish naqd qoldig‘i</span>
                  <strong className="text-base font-mono font-black">
                    {fmtMoney(analytics.pos_cash_register.opening_cash_balance)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Yopilish naqd qoldig‘i</span>
                  <strong className="text-base font-mono font-black">
                    {fmtMoney(analytics.pos_cash_register.closing_cash_balance)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Kassa farqi (Discrepancy)</span>
                  <strong
                    className={`text-base font-mono font-black ${
                      analytics.pos_cash_register.cash_differences === 0 ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {fmtMoney(analytics.pos_cash_register.cash_differences)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Qaytarishlar (Refunds)</span>
                  <strong className="text-base font-mono font-black text-rose-600 block">
                    {fmtMoney(analytics.pos_cash_register.refunds_amount)}
                  </strong>
                  <span className="text-[10px] text-stone-400">
                    {analytics.pos_cash_register.refunds_count} ta chek
                  </span>
                </div>
              </div>

              {/* Cashier Activity */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                <h4 className="text-xs font-bold uppercase text-stone-500 mb-3">Kassirlar faolligi</h4>
                {analytics.pos_cash_register.cashier_activity.length === 0 ? (
                  <p className="text-xs text-stone-400">Tanlangan davrda kassir faolligi qayd etilmagan</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {analytics.pos_cash_register.cashier_activity.map((c) => (
                      <div
                        key={c.cashier_id}
                        className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/80 dark:border-stone-700 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-bold">{c.cashier_name}</div>
                          <div className="text-[11px] text-stone-500">
                            {c.transactions_count} ta chek • {c.refunds_count} ta qaytarish
                          </div>
                        </div>
                        <div className="font-mono font-black text-emerald-600">{fmtMoney(c.sales_amount)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* POS Transactions Table */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  POS tranzaksiyalar ro‘yxati
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Chek №</th>
                        <th className="py-2.5 px-3">Kassir</th>
                        <th className="py-2.5 px-3">Mijoz</th>
                        <th className="py-2.5 px-3">Usul</th>
                        <th className="py-2.5 px-3">Holat</th>
                        <th className="py-2.5 px-3 text-right">To‘landi</th>
                        <th className="py-2.5 px-3 text-right">Sana</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.pos_cash_register.transactions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-stone-400">
                            POS tranzaksiyalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.pos_cash_register.transactions.map((t) => (
                          <tr key={t.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3 font-mono font-bold">{t.receipt_number || t.id}</td>
                            <td className="py-2.5 px-3">{t.cashier_name}</td>
                            <td className="py-2.5 px-3">{t.customer_name || 'Noma’lum'}</td>
                            <td className="py-2.5 px-3">{t.payment_method}</td>
                            <td className="py-2.5 px-3 font-bold">{t.status}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">
                              {fmtMoney(t.net_paid_amount)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-stone-500 font-mono">
                              {fmtDateTime(t.created_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.pos_cash_register.transactions_pagination} onPageChange={setPosPage} />
              </div>

              {/* Shifts Table */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  Kassa smenalari
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Smena №</th>
                        <th className="py-2.5 px-3">Kassir</th>
                        <th className="py-2.5 px-3">Holat</th>
                        <th className="py-2.5 px-3 text-right">Ochilish</th>
                        <th className="py-2.5 px-3 text-right">Savdo</th>
                        <th className="py-2.5 px-3 text-right">Yopilish</th>
                        <th className="py-2.5 px-3 text-right">Farq</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.pos_cash_register.shifts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-stone-400">
                            Kassa smenalari topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.pos_cash_register.shifts.map((s) => (
                          <tr key={s.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3 font-mono font-bold">#{s.shift_number}</td>
                            <td className="py-2.5 px-3">{s.cashier_name}</td>
                            <td className="py-2.5 px-3">{s.status}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(s.opening_cash)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(s.total_sales)}</td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {s.actual_cash !== null ? fmtMoney(s.actual_cash) : 'Ochiq'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(s.discrepancy)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.pos_cash_register.shifts_pagination} onPageChange={setShiftsPage} />
              </div>
            </div>
          )}

          {/* SECTION D: INVENTORY */}
          {section === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 flex-1">
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Jami SKU</span>
                    <strong className="text-base font-mono font-black">{fmtInt(analytics.inventory.total_skus)}</strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Ombor tannarx qiymati</span>
                    <strong className="text-sm font-mono font-black text-indigo-600 block">
                      {analytics.inventory.stock_value_reliable
                        ? fmtMoney(analytics.inventory.total_stock_cost_value)
                        : 'Tannarx to‘liq emas'}
                    </strong>
                    <span className="text-[10px] text-stone-400">
                      {analytics.inventory.stock_cost_coverage_pct}% qamrov
                    </span>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Kirim (Incoming)</span>
                    <strong className="text-sm font-mono font-black text-emerald-600 block">
                      +{fmtInt(analytics.inventory.incoming_goods_qty)}
                    </strong>
                    <span className="text-[10px] text-stone-400">
                      {fmtMoney(analytics.inventory.incoming_goods_value)}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Chiqim (Outgoing)</span>
                    <strong className="text-base font-mono font-black text-amber-600">
                      -{fmtInt(analytics.inventory.outgoing_goods_qty)}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Kam qoldiq</span>
                    <strong className="text-base font-mono font-black text-amber-600">
                      {fmtInt(analytics.inventory.low_stock_count)}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Tugagan (Out of Stock)</span>
                    <strong className="text-base font-mono font-black text-rose-600">
                      {fmtInt(analytics.inventory.out_of_stock_count)}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                    <span className="text-[10px] text-stone-500 block">Qabul / Tuzatish</span>
                    <strong className="text-base font-mono font-black">
                      {fmtInt(analytics.inventory.receiving_records_count)} / {fmtInt(analytics.inventory.adjustments_count)}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenBranchInventory(branchId)}
                  className="px-4 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Package className="w-4 h-4" /> Ombor boshqaruvini ochish
                </button>
              </div>

              {/* Current Inventory Table */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  Joriy filial ombori qoldiqlari
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Mahsulot</th>
                        <th className="py-2.5 px-3 text-right">Jami</th>
                        <th className="py-2.5 px-3 text-right">Band</th>
                        <th className="py-2.5 px-3 text-right">Mavjud</th>
                        <th className="py-2.5 px-3 text-right">Tannarx</th>
                        <th className="py-2.5 px-3 text-right">Ombor qiymati</th>
                        <th className="py-2.5 px-3">Holat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.inventory.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-stone-400">
                            Ombor yozuvlari topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.inventory.items.map((item) => (
                          <tr key={item.product_id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3 font-bold">
                              {item.product_name}
                              {item.barcode && (
                                <span className="block text-[10px] text-stone-400 font-mono">{item.barcode}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">{item.quantity} {item.unit}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-stone-500">{item.reserved_quantity}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{item.available_quantity}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(item.cost_price)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(item.stock_cost_value)}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  item.status === 'OUT_OF_STOCK'
                                    ? 'bg-rose-50 text-rose-600'
                                    : item.status === 'LOW_STOCK'
                                    ? 'bg-amber-50 text-amber-600'
                                    : 'bg-emerald-50 text-emerald-600'
                                }`}
                              >
                                {item.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.inventory.items_pagination} onPageChange={setInventoryPage} />
              </div>

              {/* Supplier Receiving Records & Inventory Adjustments */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                    Yetkazib beruvchilardan qabul nakladnoylari
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2 px-3">Hujjat</th>
                          <th className="py-2 px-3">Firma</th>
                          <th className="py-2 px-3 text-right">Summa</th>
                          <th className="py-2 px-3 text-right">Sana</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.inventory.receiving_records.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-stone-400">
                              Qabul hujjatlari topilmadi
                            </td>
                          </tr>
                        ) : (
                          analytics.inventory.receiving_records.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2 px-3 font-mono font-bold">{r.receipt_number || r.id}</td>
                              <td className="py-2 px-3">{r.supplier || '—'}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold">{fmtMoney(r.total_cost_amount)}</td>
                              <td className="py-2 px-3 text-right font-mono text-stone-500">{r.arrival_date}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar meta={analytics.inventory.receiving_pagination} onPageChange={setReceivingPage} />
                </div>

                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                    Ombor tuzatishlari (Adjustments / Inventarizatsiya)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2 px-3">Mahsulot</th>
                          <th className="py-2 px-3">Turi</th>
                          <th className="py-2 px-3 text-right">Farq</th>
                          <th className="py-2 px-3 text-right">Sana</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.inventory.adjustments.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-stone-400">
                              Ombor tuzatishlari topilmadi
                            </td>
                          </tr>
                        ) : (
                          analytics.inventory.adjustments.map((a) => {
                            const prodLabel =
                              (a as any).product_name ||
                              analytics.inventory.items.find((it) => it.product_id === a.product_id)?.product_name ||
                              a.product_id;
                            const diffQty = Number((a as any).quantity_change ?? a.quantity ?? 0);
                            return (
                              <tr key={a.id}>
                                <td className="py-2 px-3 font-semibold">{prodLabel}</td>
                                <td className="py-2 px-3">{a.transaction_type}</td>
                                <td className="py-2 px-3 text-right font-mono font-bold">
                                  {diffQty > 0 ? `+${diffQty}` : diffQty}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-stone-500">
                                  {fmtDateTime(a.created_at)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar meta={analytics.inventory.adjustments_pagination} onPageChange={setAdjustmentsPage} />
                </div>
              </div>
            </div>
          )}

          {/* SECTION E: CUSTOMERS */}
          {section === 'customers' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Filial mijozlari</span>
                  <strong className="text-lg font-mono font-black">
                    {fmtInt(analytics.customers.total_branch_customers)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Yangi mijozlar</span>
                  <strong className="text-lg font-mono font-black text-emerald-600">
                    {fmtInt(analytics.customers.new_customers)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Qaytgan mijozlar</span>
                  <strong className="text-lg font-mono font-black text-indigo-600">
                    {fmtInt(analytics.customers.returning_customers)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Xarid chastotasi</span>
                  <strong className="text-lg font-mono font-black">
                    {analytics.customers.purchase_frequency.toFixed(2)}x
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">Jami xaridlar soni</span>
                  <strong className="text-lg font-mono font-black">
                    {fmtInt(analytics.customers.total_purchases)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                  <span className="text-[11px] text-stone-500 block">O‘rtacha mijoz xaridi</span>
                  <strong className="text-base font-mono font-black text-blue-600">
                    {fmtMoney(analytics.customers.average_customer_purchase_value)}
                  </strong>
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Mijoz (Yagona profil)</th>
                        <th className="py-2.5 px-3">Telefon</th>
                        <th className="py-2.5 px-3 text-right">Filial tashriflari</th>
                        <th className="py-2.5 px-3 text-right">Filialdagi xarid</th>
                        <th className="py-2.5 px-3 text-right">Global jami xarid</th>
                        <th className="py-2.5 px-3 text-right">Cashback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.customers.items.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-stone-400">
                            Ushbu oraliqda filial mijozlari topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.customers.items.map((c) => (
                          <tr key={c.customer_id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3 font-bold">
                              <span>{c.name || 'Mijoz'}</span>
                              {c.is_new_in_period && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px]">
                                  Yangi
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono">{c.phone || '—'}</td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {c.branch_total_visits} ({c.branch_orders_count} onlayn / {c.branch_pos_count} POS)
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-600">
                              {fmtMoney(c.branch_total_spent)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-stone-500">
                              {fmtMoney(c.global_total_spent)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                              {fmtMoney(c.cashback_balance)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.customers.pagination} onPageChange={setCustomersPage} />
              </div>
            </div>
          )}

          {/* SECTION F: EMPLOYEES */}
          {section === 'employees' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                    <span className="text-[11px] text-stone-500 block">Filial menejerlari</span>
                    <strong className="text-lg font-mono font-black">
                      {analytics.employees.branch_managers.length}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                    <span className="text-[11px] text-stone-500 block">Kassirlar</span>
                    <strong className="text-lg font-mono font-black text-indigo-600">
                      {analytics.employees.cashiers.length}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                    <span className="text-[11px] text-stone-500 block">Ombor boshqaruvchilari</span>
                    <strong className="text-lg font-mono font-black text-amber-600">
                      {analytics.employees.warehouse_managers.length}
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5">
                    <span className="text-[11px] text-stone-500 block">Yetkazib beruvchilar (Kuryer)</span>
                    <strong className="text-lg font-mono font-black text-blue-600">
                      {analytics.employees.delivery_operators.length}
                    </strong>
                  </div>
                </div>
                {onNavigateModule && (
                  <button
                    type="button"
                    onClick={() => onNavigateModule('pos_employees')}
                    className="px-4 py-2.5 rounded-2xl bg-stone-900 dark:bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Xodimlar boshqaruvi
                  </button>
                )}
              </div>

              {/* Employee Activity & Permissions Table */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  Xodimlar ro‘yxati, ruxsatlar va savdo faolligi ({analytics.employees.total_employees_count} nafar)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Xodim</th>
                        <th className="py-2.5 px-3">Lavozim</th>
                        <th className="py-2.5 px-3">Ruxsatlar</th>
                        <th className="py-2.5 px-3 text-right">POS cheklar</th>
                        <th className="py-2.5 px-3 text-right">POS savdo</th>
                        <th className="py-2.5 px-3 text-right">Holat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.employees.employee_activity.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-stone-400">
                            Ushbu filialga biriktirilgan xodimlar topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.employees.employee_activity.map((emp) => (
                          <tr key={emp.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 px-3">
                              <div className="font-bold">{emp.name}</div>
                              <div className="text-[10px] text-stone-400 font-mono">{emp.phone || '—'}</div>
                            </td>
                            <td className="py-2.5 px-3 font-semibold">{emp.role}</td>
                            <td className="py-2.5 px-3 max-w-xs">
                              <div className="flex flex-wrap gap-1">
                                {(emp.permissions || []).slice(0, 4).map((p) => (
                                  <span
                                    key={p}
                                    className="px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-[10px] font-mono"
                                  >
                                    {p}
                                  </span>
                                ))}
                                {(emp.permissions || []).length > 4 && (
                                  <span className="text-[10px] text-stone-400">
                                    +{emp.permissions.length - 4}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{emp.pos_transactions_count}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                              {fmtMoney(emp.pos_sales_total)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  emp.status === 'ACTIVE' || emp.status === 'Faol'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-stone-100 text-stone-500'
                                }`}
                              >
                                {emp.status || 'Faol'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Individual POS Transactions by Employee */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  Xodimlar kesimida individual POS tranzaksiyalar
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Chek №</th>
                        <th className="py-2.5 px-3">Xodim</th>
                        <th className="py-2.5 px-3">Usul</th>
                        <th className="py-2.5 px-3">Holat</th>
                        <th className="py-2.5 px-3 text-right">Summa</th>
                        <th className="py-2.5 px-3 text-right">Sana</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.employees.individual_pos_transactions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-stone-400">
                            Tranzaksiyalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.employees.individual_pos_transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2 px-3 font-mono font-bold">{tx.receipt_number || tx.id}</td>
                            <td className="py-2 px-3 font-semibold">{tx.employee_name}</td>
                            <td className="py-2 px-3">{tx.payment_method}</td>
                            <td className="py-2 px-3">{tx.status}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold">
                              {fmtMoney(tx.net_paid_amount)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-stone-500">
                              {fmtDateTime(tx.created_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  meta={analytics.employees.individual_pos_pagination}
                  onPageChange={setEmployeesPosPage}
                />
              </div>
            </div>
          )}

          {/* SECTION G: FINANCE */}
          {section === 'finance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Yalpi savdo (Gross Sales)</span>
                  <strong className="text-base font-mono font-black">{fmtMoney(analytics.finance.gross_sales)}</strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Chegirmalar (Discounts)</span>
                  <strong className="text-base font-mono font-black text-amber-600">
                    -{fmtMoney(analytics.finance.discounts)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Qaytarishlar (Refunds)</span>
                  <strong className="text-base font-mono font-black text-rose-600">
                    -{fmtMoney(analytics.finance.refunds)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Sof savdo (Net Sales)</span>
                  <strong className="text-base font-mono font-black text-emerald-600">
                    {fmtMoney(analytics.finance.net_sales)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">
                    Tannarx (COGS • {analytics.finance.cogs_known_coverage_pct}%)
                  </span>
                  <strong className="text-base font-mono font-black">
                    {fmtMoney(analytics.finance.cost_of_goods_sold)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Yalpi foyda (Gross Profit)</span>
                  <strong className="text-base font-mono font-black text-indigo-600">
                    {analytics.finance.gross_profit_reliable
                      ? fmtMoney(analytics.finance.gross_profit)
                      : 'Tannarx to‘liq emas'}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">
                    Operatsion xarajatlar ({analytics.finance.expenses_records_count})
                  </span>
                  <strong className="text-base font-mono font-black text-rose-600">
                    -{fmtMoney(analytics.finance.operating_expenses)}
                  </strong>
                </div>
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                  <span className="text-[11px] text-stone-500 block">Sof foyda (Net Profit)</span>
                  <strong className="text-base font-mono font-black text-emerald-700">
                    {analytics.finance.net_profit_reliable
                      ? fmtMoney(analytics.finance.net_profit)
                      : 'Tannarx/xarajat to‘liq emas'}
                  </strong>
                </div>
              </div>

              {/* Payment Breakdown */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4">
                <h4 className="text-xs font-bold uppercase text-stone-500 mb-3">To‘lov turlari taqsimoti</h4>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-500 block">Naqd</span>
                    <strong className="font-mono font-black">{fmtMoney(analytics.finance.payment_breakdown.cash)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-500 block">Karta</span>
                    <strong className="font-mono font-black">{fmtMoney(analytics.finance.payment_breakdown.card)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-500 block">Onlayn</span>
                    <strong className="font-mono font-black">{fmtMoney(analytics.finance.payment_breakdown.online)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-500 block">Yetkazishda (COD)</span>
                    <strong className="font-mono font-black">{fmtMoney(analytics.finance.payment_breakdown.cod)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-500 block">Boshqa</span>
                    <strong className="font-mono font-black">{fmtMoney(analytics.finance.payment_breakdown.other)}</strong>
                  </div>
                </div>
              </div>

              {/* Operating Expenses List */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 font-bold text-xs">
                  Filial operatsion xarajatlari jurnali
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Kategoriya</th>
                        <th className="py-2.5 px-3">Izoh</th>
                        <th className="py-2.5 px-3">To‘lov usuli</th>
                        <th className="py-2.5 px-3 text-right">Summa</th>
                        <th className="py-2.5 px-3 text-right">Sana</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {analytics.finance.expenses_list.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-stone-400">
                            Operatsion xarajat yozuvlari topilmadi
                          </td>
                        </tr>
                      ) : (
                        analytics.finance.expenses_list.map((ex) => (
                          <tr key={ex.id}>
                            <td className="py-2.5 px-3 font-bold">{ex.category}</td>
                            <td className="py-2.5 px-3 text-stone-500">{ex.note || '—'}</td>
                            <td className="py-2.5 px-3">{ex.payment_method}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                              {fmtMoney(ex.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-stone-500">{ex.date}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar meta={analytics.finance.expenses_pagination} onPageChange={setExpensesPage} />
              </div>
            </div>
          )}

          {/* SECTION H: REPORTS */}
          {section === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-stone-900 p-3 rounded-2xl border border-stone-200 dark:border-stone-800">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      ['daily', 'Kunlik hisobot'],
                      ['weekly', 'Haftalik hisobot'],
                      ['monthly', 'Oylik hisobot'],
                      ['custom', 'Tanlangan davr'],
                      ['inventory_movement', 'Ombor harakati'],
                      ['cash_register', 'Kassa hisoboti'],
                      ['employee_activity', 'Xodimlar hisoboti'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setReportTab(id)}
                      className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                        reportTab === id
                          ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {reportTab === 'daily' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Sana</th>
                          <th className="py-2.5 px-3 text-right">Onlayn</th>
                          <th className="py-2.5 px-3 text-right">POS</th>
                          <th className="py-2.5 px-3 text-right">Sof savdo</th>
                          <th className="py-2.5 px-3 text-right">Yalpi foyda</th>
                          <th className="py-2.5 px-3 text-right">Xarajat</th>
                          <th className="py-2.5 px-3 text-right">Sof foyda</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.daily.map((r) => (
                          <tr key={r.date}>
                            <td className="py-2.5 px-3 font-mono font-bold">{r.date}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{r.online_orders}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{r.pos_transactions}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(r.net_sales)}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(r.gross_profit)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-rose-600">{fmtMoney(r.expenses)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                              {fmtMoney(r.net_profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {reportTab === 'weekly' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Hafta</th>
                          <th className="py-2.5 px-3 text-right">Onlayn</th>
                          <th className="py-2.5 px-3 text-right">POS</th>
                          <th className="py-2.5 px-3 text-right">Sof savdo</th>
                          <th className="py-2.5 px-3 text-right">Sof foyda</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.weekly.map((w) => (
                          <tr key={w.week_label}>
                            <td className="py-2.5 px-3 font-bold">{w.week_label} ({w.start_date}..{w.end_date})</td>
                            <td className="py-2.5 px-3 text-right font-mono">{w.online_orders}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{w.pos_transactions}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(w.net_sales)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                              {fmtMoney(w.net_profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {reportTab === 'monthly' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Oy</th>
                          <th className="py-2.5 px-3 text-right">Onlayn</th>
                          <th className="py-2.5 px-3 text-right">POS</th>
                          <th className="py-2.5 px-3 text-right">Sof savdo</th>
                          <th className="py-2.5 px-3 text-right">Sof foyda</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.monthly.map((m) => (
                          <tr key={m.month}>
                            <td className="py-2.5 px-3 font-mono font-bold">{m.month}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{m.online_orders}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{m.pos_transactions}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(m.net_sales)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                              {fmtMoney(m.net_profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {reportTab === 'custom' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-stone-500 block">Davr</span>
                    <strong className="font-mono">
                      {analytics.reports.custom_summary.start_date} — {analytics.reports.custom_summary.end_date}
                    </strong>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Onlayn / POS</span>
                    <strong className="font-mono">
                      {analytics.reports.custom_summary.online_orders} / {analytics.reports.custom_summary.pos_transactions}
                    </strong>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Sof savdo</span>
                    <strong className="font-mono text-emerald-600">
                      {fmtMoney(analytics.reports.custom_summary.net_sales)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Sof foyda</span>
                    <strong className="font-mono">
                      {analytics.finance.net_profit_reliable
                        ? fmtMoney(analytics.reports.custom_summary.net_profit)
                        : 'Tannarx/xarajat to‘liq emas'}
                    </strong>
                  </div>
                </div>
              )}

              {reportTab === 'inventory_movement' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Harakat turi</th>
                          <th className="py-2.5 px-3 text-right">Amallar soni</th>
                          <th className="py-2.5 px-3 text-right">Jami miqdor</th>
                          <th className="py-2.5 px-3 text-right">Jami summa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.inventory_movement_summary.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-stone-400">
                              Ombor harakati qayd etilmagan
                            </td>
                          </tr>
                        ) : (
                          analytics.reports.inventory_movement_summary.map((im) => (
                            <tr key={im.transaction_type}>
                              <td className="py-2.5 px-3 font-bold">{im.transaction_type}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{im.count}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{im.total_quantity}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(im.total_value)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {reportTab === 'cash_register' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Kassa ID</th>
                          <th className="py-2.5 px-3 text-right">Smenalar</th>
                          <th className="py-2.5 px-3 text-right">Ochilish</th>
                          <th className="py-2.5 px-3 text-right">Savdo</th>
                          <th className="py-2.5 px-3 text-right">Kutilgan</th>
                          <th className="py-2.5 px-3 text-right">Haqiqiy</th>
                          <th className="py-2.5 px-3 text-right">Farq</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.cash_register_summary.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-6 text-center text-stone-400">
                              Kassa hisoboti topilmadi
                            </td>
                          </tr>
                        ) : (
                          analytics.reports.cash_register_summary.map((cr) => (
                            <tr key={cr.register_id}>
                              <td className="py-2.5 px-3 font-mono font-bold">{cr.register_id}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{cr.shifts_count}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(cr.opening_cash)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(cr.total_sales)}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(cr.expected_cash)}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(cr.actual_cash)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(cr.discrepancy)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {reportTab === 'employee_activity' && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Xodim</th>
                          <th className="py-2.5 px-3">Lavozim</th>
                          <th className="py-2.5 px-3 text-right">Tranzaksiyalar</th>
                          <th className="py-2.5 px-3 text-right">Savdo</th>
                          <th className="py-2.5 px-3 text-right">Qaytarishlar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {analytics.reports.employee_activity_summary.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-stone-400">
                              Xodimlar faolligi topilmadi
                            </td>
                          </tr>
                        ) : (
                          analytics.reports.employee_activity_summary.map((ea) => (
                            <tr key={ea.employee_id}>
                              <td className="py-2.5 px-3 font-bold">{ea.name}</td>
                              <td className="py-2.5 px-3">{ea.role}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{ea.transactions_count}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(ea.sales_amount)}</td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-600">{ea.refunds_count}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
