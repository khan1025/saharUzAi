import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Layers,
  Banknote,
  Users,
  Sparkles,
  RefreshCw,
  Download,
  AlertTriangle,
  Calendar,
  CreditCard,
  Plus,
  Scale,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  PieChart as PieChartIcon,
  BarChart3,
  FileText,
  Shield,
  Search,
  CheckCircle2,
  XCircle,
  HelpCircle,
  RotateCcw,
  Sliders,
  Clock,
  Printer,
  ChevronRight,
  ChevronLeft,
  X,
  Upload,
  Camera,
  Image as ImageIcon,
  Edit2,
  Trash2,
  Eye,
  Filter,
  Check,
  Building2,
  ShoppingBag,
} from 'lucide-react';
import { isSuperAdminIdentity } from '../../../types';
import { db } from '../../../services/database';
import {
  dailyExpenseService,
  DailyExpenseSummaryReport,
  CategoryBreakdownItem,
  ExpenseTrendPoint,
  CategoryComparisonRow,
} from '../../../services/expenseService';
import { Expense, ExpenseCategory, AccountingPaymentMethod } from '../../../types';
import { getTashkentDateString, getTashkentTimeString } from '../../../utils/tashkentDate';

interface DailyExpensesWorkspaceProps {
  onClose?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  isModal?: boolean;
  initialTab?: 'expenses' | 'stock_out' | 'quick_out' | 'suppliers' | 'analytics' | 'audit';
}

export const DailyExpensesWorkspace: React.FC<DailyExpensesWorkspaceProps> = ({
  onClose,
  showToast: propShowToast,
  isModal = false,
  initialTab,
}) => {
  const showToast = (msg: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    if (propShowToast) propShowToast(msg, type);
  };

  // Admin Session
  const adminSession = db.getSettings()?.adminSession?.user;
  const currentAdminName = adminSession?.name || adminSession?.username || 'Admin';
  const currentRole = (adminSession?.role || '').toLowerCase();
  const isSuperAdmin =
    currentRole === 'super_admin' ||
    isSuperAdminIdentity({ telegramId: adminSession?.telegram_id, username: adminSession?.username });
  const isCashier = currentRole === 'cashier' || currentRole === 'kassir';

  // Period filter states
  const [period, setPeriod] = useState<string>('today');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 10);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => getTashkentDateString());
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  // Secondary filters
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'BUSINESS' | 'FAMILY' | 'PERSONAL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [minAmount, setMinAmount] = useState<string>('');
  const [maxAmount, setMaxAmount] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Active view tab (Dinamika / Kategoriyalar / Yillik / Taqqoslash)
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'trend' | 'categories' | 'monthly' | 'comparison'>('trend');

  // Report & data states
  const [isLoading, setIsLoading] = useState(false);
  const [report, setReport] = useState<DailyExpenseSummaryReport | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);

  // Dialog states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isReverseModalOpen, setIsReverseModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);

  // Selected expense for actions
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  // Load data
  const loadData = () => {
    setIsLoading(true);
    try {
      dailyExpenseService.ensureDefaultCategories();
      const rep = dailyExpenseService.getExpenseSummary(
        period,
        period === 'custom' ? customFrom : undefined,
        period === 'custom' ? customTo : undefined,
        branchFilter,
        typeFilter
      );
      setReport(rep);
      setCategories(db.getExpenseCategories());
    } catch (err: any) {
      console.error('[Expense] Error loading data:', err);
      showToast('Xarajatlar ma’lumotlarini yuklashda xatolik yuz berdi', 'warning');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      loadData();
    });
    return () => unsub();
  }, [period, customFrom, customTo, branchFilter, typeFilter]);

  // Handle Export CSV
  const handleExportCsv = () => {
    try {
      const csv = dailyExpenseService.exportToCsv(
        period,
        period === 'custom' ? customFrom : undefined,
        period === 'custom' ? customTo : undefined,
        branchFilter
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `sahar_xarajatlar_${period}_${getTashkentDateString()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Xarajatlar hisoboti CSV formatida yuklab olindi!', 'success');
    } catch (err: any) {
      showToast('Eksport qilishda xatolik yuz berdi', 'error');
    }
  };

  // Dynamic Branches list from real database
  const branches = useMemo(() => {
    const list = db.getBranches(false).map((b) => b.name);
    return list.length > 0 ? list : ['Bosh do‘kon'];
  }, []);

  // Filtered Expense History List
  const filteredExpenses = useMemo(() => {
    if (!report?.expenses) return [];
    return report.expenses.filter((e) => {
      // Category filter
      if (categoryFilter !== 'ALL' && (e.category || '').toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      // Payment method filter
      if (paymentFilter !== 'ALL' && e.payment_method !== paymentFilter) {
        return false;
      }
      // Min/Max amount filter
      const amt = Number(e.amount) || 0;
      if (minAmount && amt < Number(minAmount)) return false;
      if (maxAmount && amt > Number(maxAmount)) return false;

      // Text search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          (e.reason || '').toLowerCase().includes(q) ||
          (e.description || '').toLowerCase().includes(q) ||
          (e.category || '').toLowerCase().includes(q) ||
          (e.created_by || '').toLowerCase().includes(q) ||
          (e.date || '').toLowerCase().includes(q) ||
          String(e.amount).includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [report?.expenses, categoryFilter, paymentFilter, minAmount, maxAmount, searchQuery]);

  const kpis = report?.kpis || {
    totalAmount: 0,
    count: 0,
    averageAmount: 0,
    largestExpense: null,
    cashAmount: 0,
    cardAmount: 0,
    bankAmount: 0,
    otherAmount: 0,
  };

  const comparison = report?.comparison || {
    previousTotal: 0,
    previousCount: 0,
    differenceAmount: 0,
    growthPercent: 0,
    categoryComparisons: [],
  };

  const cashImpact = report?.cashImpact || {
    cashExpenseTotal: 0,
    openingCash: 1500000,
    salesCashIn: 0,
    expectedCash: 1500000,
    actualCash: 1500000,
    cashDifference: 0,
  };

  return (
    <div className="w-full bg-slate-50 dark:bg-stone-950 text-slate-900 dark:text-stone-100 min-h-screen flex flex-col font-sans">
      {/* 1. Header Bar */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-slate-200 dark:border-stone-800 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center font-bold shadow-md shadow-red-500/20">
            <Banknote className="w-5 h-5 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-heading font-black text-base sm:text-lg text-slate-900 dark:text-stone-100 tracking-tight">
                Kundalik xarajatlar
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                Moliya & Nazorat
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-stone-400">
              Chiqimlar tahlili, kassa balansi, audit va davrlar solishtiruvi
            </p>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          {/* Export CSV Button */}
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-stone-700"
            title="Excel / CSV eksport"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Eksport CSV</span>
          </button>

          {/* Add Category Button (Admin/Super Admin only) */}
          {!isCashier && (
            <button
              type="button"
              onClick={() => setIsNewCategoryModalOpen(true)}
              className="px-3 py-2 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-stone-700"
              title="Yangi toifa"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Toifa</span>
            </button>
          )}

          {/* Prominent + Xarajat qo'shish Button */}
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-md shadow-red-500/20 active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>+ Xarajat qo‘shish</span>
          </button>

          {/* Close button if rendered in modal */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 flex items-center justify-center cursor-pointer transition-colors"
              title="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      <div className="flex-1 p-3.5 sm:p-6 max-w-7xl mx-auto w-full space-y-5">
        {/* 2. Date Period Selector (Section 4) */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl p-3 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Davr tanlash:
            </span>

            {/* Branch selector dropdown */}
            <div className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="bg-slate-100 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-stone-200 cursor-pointer focus:outline-hidden"
              >
                <option value="ALL">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Period Buttons Bar (10 kun is prominently included!) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
            {[
              { id: 'today', label: 'Bugun' },
              { id: 'yesterday', label: 'Kecha' },
              { id: '7d', label: '7 kun' },
              { id: '10d', label: '⚡ 10 kun' },
              { id: '30d', label: '30 kun' },
              { id: 'this_month', label: 'Shu oy' },
              { id: 'last_month', label: 'O‘tgan oy' },
              { id: 'this_year', label: '1 yil' },
              { id: 'custom', label: 'Maxsus davr' },
            ].map((p) => {
              const isActive = period === p.id;
              const isTenDay = p.id === '10d';
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPeriod(p.id);
                    if (p.id === 'custom') setShowCustomPicker(true);
                    else setShowCustomPicker(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap cursor-pointer transition-all ${
                    isActive
                      ? 'bg-red-600 text-white shadow-xs'
                      : isTenDay
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20'
                      : 'bg-slate-100 dark:bg-stone-800 text-slate-600 dark:text-stone-300 hover:bg-slate-200 dark:hover:bg-stone-700'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Custom Date Range Picker */}
          {showCustomPicker && (
            <div className="p-3 bg-slate-50 dark:bg-stone-800/60 rounded-xl border border-slate-200 dark:border-stone-700 flex flex-wrap items-center gap-3 text-xs animate-fade-in">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-500">Boshlanish:</span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl px-2.5 py-1 text-xs font-mono font-bold"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-500">Tugash:</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl px-2.5 py-1 text-xs font-mono font-bold"
                />
              </div>
              <button
                type="button"
                onClick={loadData}
                className="px-3 py-1 bg-red-600 text-white rounded-xl font-bold cursor-pointer hover:bg-red-500 shadow-2xs"
              >
                Qo‘llash
              </button>
            </div>
          )}
        </div>

        {/* 3. TOP 4 KPI CARDS (Section 3) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Card 1: Jami Xarajat */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-stone-400">Jami xarajat</span>
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                <DollarSign className="w-4 h-4 stroke-[2.2]" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-stone-100">
              {kpis.totalAmount.toLocaleString()} <span className="text-xs text-slate-400 font-sans font-bold">so‘m</span>
            </p>
            <div className="flex items-center gap-2 text-[10px] text-slate-400 pt-1 font-semibold flex-wrap">
              <span>Naqd: <strong>{kpis.cashAmount.toLocaleString()}</strong></span>
              <span>•</span>
              <span>Karta: <strong>{kpis.cardAmount.toLocaleString()}</strong></span>
            </div>
          </div>

          {/* Card 2: Xarajatlar Soni */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-stone-400">Xarajatlar soni</span>
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                <FileText className="w-4 h-4 stroke-[2.2]" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-stone-100">
              {kpis.count} <span className="text-xs text-slate-400 font-sans font-bold">ta</span>
            </p>
            <div className="text-[10px] text-slate-400 pt-1">
              Tanlangan davrda {kpis.count} marta to‘lov qilingan
            </div>
          </div>

          {/* Card 3: O'rtacha Xarajat */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-stone-400">O‘rtacha xarajat</span>
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                <Scale className="w-4 h-4 stroke-[2.2]" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-stone-100">
              {kpis.averageAmount.toLocaleString()} <span className="text-xs text-slate-400 font-sans font-bold">so‘m</span>
            </p>
            <div className="text-[10px] text-slate-400 pt-1">
              Formula: Jami / Xarajatlar soni
            </div>
          </div>

          {/* Card 4: Eng Katta Xarajat (Clickable for detail per Section 13) */}
          <div
            onClick={() => {
              if (kpis.largestExpense) {
                setSelectedExpense(kpis.largestExpense);
                setIsDetailModalOpen(true);
              }
            }}
            className={`bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1 relative overflow-hidden transition-all ${
              kpis.largestExpense ? 'cursor-pointer hover:border-amber-500/50 hover:bg-amber-50/20 dark:hover:bg-amber-950/20' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <span>🔥</span> Eng katta xarajat
              </span>
              <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center font-bold">
                <ArrowUpRight className="w-4 h-4 stroke-[2.2]" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-amber-600 dark:text-amber-400 truncate">
              {kpis.largestExpense ? Number(kpis.largestExpense.amount).toLocaleString() : '0'} <span className="text-xs font-sans font-bold">so‘m</span>
            </p>
            <div className="text-[10px] text-slate-500 dark:text-stone-400 truncate pt-1 flex items-center justify-between">
              <span className="truncate">{kpis.largestExpense ? (kpis.largestExpense.reason || kpis.largestExpense.category) : 'Mavjud emas'}</span>
              {kpis.largestExpense && <span className="text-amber-600 text-[10px] font-bold">Batafsil ➔</span>}
            </div>
          </div>
        </div>

        {/* 4. TAQQOSLASH (Comparison with previous period per Section 19 & 20) */}
        {comparison.previousTotal > 0 && (
          <div className="bg-gradient-to-r from-slate-900 via-stone-900 to-slate-950 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-md">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
                  Davrlar taqqoslashi ({report?.periodLabel})
                </span>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <span className="text-xs text-slate-300 font-semibold">
                    Oldingi davr: <strong className="font-mono text-white">{comparison.previousTotal.toLocaleString()} so‘m</strong> ({comparison.previousCount} ta)
                  </span>
                  <span className="text-slate-500">➔</span>
                  <span className="text-xs text-slate-300 font-semibold">
                    Hozirgi: <strong className="font-mono text-white">{kpis.totalAmount.toLocaleString()} so‘m</strong> ({kpis.count} ta)
                  </span>
                </div>
              </div>

              {/* Difference Badge */}
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1.5 rounded-xl font-mono text-xs font-black flex items-center gap-1 ${
                    comparison.differenceAmount > 0
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  }`}
                >
                  {comparison.differenceAmount > 0 ? (
                    <>
                      <TrendingUp className="w-3.5 h-3.5" />
                      +{comparison.differenceAmount.toLocaleString()} so‘m (+{comparison.growthPercent}%)
                    </>
                  ) : (
                    <>
                      <TrendingDown className="w-3.5 h-3.5" />
                      {comparison.differenceAmount.toLocaleString()} so‘m ({comparison.growthPercent}%)
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 5. KASSA BILAN INTEGRATSIYA BANNER (Section 26 & 27) */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-slate-200 dark:border-stone-800 shadow-2xs">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                <Wallet className="w-4 h-4 stroke-[2.2]" />
              </div>
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-stone-100">
                  Kassa ta’siri (Naqd pul harakati)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-stone-400">
                  Kassadan chiqqan naqd: <strong className="font-mono text-rose-600">-{kpis.cashAmount.toLocaleString()} so‘m</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono">
              <div className="text-right">
                <span className="text-[10px] text-slate-400 font-sans block">Kutilgan kassa</span>
                <span className="font-black text-slate-800 dark:text-stone-200">
                  {cashImpact.expectedCash.toLocaleString()} so‘m
                </span>
              </div>

              {cashImpact.cashDifference !== 0 && (
                <div className="px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-black flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Farq: {cashImpact.cashDifference > 0 ? `+${cashImpact.cashDifference.toLocaleString()}` : cashImpact.cashDifference.toLocaleString()} so‘m</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6. CHARTS & ANALYTICS SECTION (Section 10, 18, 20, 21) */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-4">
          {/* Sub tabs navigation */}
          <div className="flex items-center justify-between gap-3 flex-wrap border-b border-slate-100 dark:border-stone-800 pb-3">
            <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-bold no-scrollbar">
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('trend')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  analyticsSubTab === 'trend'
                    ? 'bg-slate-900 text-white dark:bg-stone-100 dark:text-slate-900 font-black'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-stone-200'
                }`}
              >
                📊 Dinamika grafigi
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('categories')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  analyticsSubTab === 'categories'
                    ? 'bg-slate-900 text-white dark:bg-stone-100 dark:text-slate-900 font-black'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-stone-200'
                }`}
              >
                📂 Kategoriya tahlili ({report?.byCategory.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('monthly')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  analyticsSubTab === 'monthly'
                    ? 'bg-slate-900 text-white dark:bg-stone-100 dark:text-slate-900 font-black'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-stone-200'
                }`}
              >
                📅 Yillik (12 oy)
              </button>
              {comparison.categoryComparisons.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAnalyticsSubTab('comparison')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    analyticsSubTab === 'comparison'
                      ? 'bg-slate-900 text-white dark:bg-stone-100 dark:text-slate-900 font-black'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-stone-200'
                  }`}
                >
                  ⚖️ Taqqoslash jadvali
                </button>
              )}
            </div>

            {/* Type Filter Pills: All / Business / Family */}
            <div className="flex items-center gap-1 text-[11px] font-bold bg-slate-100 dark:bg-stone-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setTypeFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  typeFilter === 'ALL' ? 'bg-white dark:bg-stone-700 shadow-2xs text-slate-900 dark:text-stone-100' : 'text-slate-500'
                }`}
              >
                Barchasi
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('BUSINESS')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  typeFilter === 'BUSINESS' ? 'bg-white dark:bg-stone-700 shadow-2xs text-slate-900 dark:text-stone-100' : 'text-slate-500'
                }`}
              >
                🏪 Biznes
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('FAMILY')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  typeFilter === 'FAMILY' ? 'bg-white dark:bg-stone-700 shadow-2xs text-slate-900 dark:text-stone-100' : 'text-slate-500'
                }`}
              >
                🏠 Oila / Shaxsiy
              </button>
            </div>
          </div>

          {/* Sub Tab 1: Trend Bar Chart */}
          {analyticsSubTab === 'trend' && (
            <div className="space-y-3">
              {report?.trend && report.trend.length > 0 ? (
                <div>
                  <div className="h-48 sm:h-56 w-full flex items-end gap-1 sm:gap-2 pt-6 pb-2 overflow-x-auto no-scrollbar">
                    {(() => {
                      const maxVal = Math.max(...report.trend.map((t) => t.amount), 1);
                      return report.trend.map((pt) => {
                        const heightPct = Math.max(8, Math.round((pt.amount / maxVal) * 100));
                        return (
                          <div
                            key={pt.date}
                            className="flex-1 min-w-[32px] sm:min-w-[44px] flex flex-col items-center gap-1.5 group relative"
                          >
                            {/* Hover tooltip */}
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-10 bg-slate-900 text-white text-[10px] px-2 py-1 rounded-lg font-mono whitespace-nowrap z-20 pointer-events-none shadow-md">
                              {pt.date}: {pt.amount.toLocaleString()} so‘m ({pt.count} ta)
                            </div>

                            {/* Bar container */}
                            <div className="w-full h-36 sm:h-44 flex items-end justify-center">
                              <div
                                style={{ height: `${heightPct}%` }}
                                className="w-full max-w-[28px] bg-gradient-to-t from-red-600 to-rose-400 rounded-t-lg transition-all group-hover:brightness-110 shadow-xs flex items-center justify-center"
                              />
                            </div>

                            {/* Label */}
                            <span className="text-[9px] sm:text-[10px] font-mono text-slate-400 truncate max-w-full">
                              {pt.label}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-400 font-medium">
                  Bu davrda xarajatlar dinamikasi mavjud emas
                </div>
              )}
            </div>
          )}

          {/* Sub Tab 2: Category Breakdown (Section 10) */}
          {analyticsSubTab === 'categories' && (
            <div className="space-y-3">
              {report?.byCategory && report.byCategory.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
                  {report.byCategory.map((cat) => (
                    <div
                      key={cat.id}
                      className="p-3 bg-slate-50 dark:bg-stone-800/60 rounded-xl border border-slate-200 dark:border-stone-700/80 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{cat.icon}</span>
                          <span className="text-slate-800 dark:text-stone-200">{cat.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-slate-200 dark:bg-stone-700 text-slate-600 dark:text-stone-300 font-mono">
                            {cat.count} ta
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-black text-slate-900 dark:text-stone-100">
                            {cat.totalAmount.toLocaleString()} so‘m
                          </span>
                          <span className="text-[10px] text-slate-400 block font-normal">
                            {cat.percentage}% • o‘rtacha: {cat.averageAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Visual progress bar */}
                      <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.max(3, cat.percentage))}%` }}
                          className="h-full bg-gradient-to-r from-red-600 to-rose-400 rounded-full"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-400 font-medium">
                  Bu davrda kategoriya bo‘yicha xarajatlar mavjud emas
                </div>
              )}
            </div>
          )}

          {/* Sub Tab 3: Monthly Breakdown (Section 18) */}
          {analyticsSubTab === 'monthly' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {report?.monthlyBreakdown.map((m) => (
                  <div
                    key={m.month}
                    className="p-3 bg-slate-50 dark:bg-stone-800/60 rounded-xl border border-slate-200 dark:border-stone-700 text-center space-y-1"
                  >
                    <span className="text-xs font-bold text-slate-400 block">{m.monthName}</span>
                    <span className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-stone-100 block">
                      {m.amount.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {m.count} ta chiqim
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub Tab 4: Comparison Table (Section 20) */}
          {analyticsSubTab === 'comparison' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-stone-700 text-slate-400 text-[10px] uppercase font-bold">
                    <th className="py-2 px-2">Kategoriya</th>
                    <th className="py-2 px-2 text-right">Oldingi davr</th>
                    <th className="py-2 px-2 text-right">Hozirgi davr</th>
                    <th className="py-2 px-2 text-right">Farq (so‘m)</th>
                    <th className="py-2 px-2 text-right">O‘sish %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-stone-800">
                  {comparison.categoryComparisons.map((row) => (
                    <tr key={row.name} className="hover:bg-slate-50 dark:hover:bg-stone-800/40">
                      <td className="py-2 px-2 font-bold flex items-center gap-1.5">
                        <span>{row.icon}</span>
                        <span>{row.name}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-500">
                        {row.previousAmount.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-slate-900 dark:text-stone-100">
                        {row.currentAmount.toLocaleString()}
                      </td>
                      <td className={`py-2 px-2 text-right font-mono font-bold ${row.differenceAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {row.differenceAmount > 0 ? `+${row.differenceAmount.toLocaleString()}` : row.differenceAmount.toLocaleString()}
                      </td>
                      <td className={`py-2 px-2 text-right font-mono font-bold ${row.growthPercent > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {row.growthPercent > 0 ? `+${row.growthPercent}%` : `${row.growthPercent}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 7. XARAJATLAR TARIXI (EXPENSE HISTORY TABLE & SEARCH) */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-4">
          {/* Search & Filter Header */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100 tracking-tight">
                📋 Xarajatlar tarixi ({filteredExpenses.length})
              </h2>
            </div>

            {/* Quick Filter Controls */}
            <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
              {/* Search Box */}
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Sabab, toifa, summa..."
                  className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-stone-200 placeholder:text-slate-400 focus:outline-hidden"
                />
              </div>

              {/* Toggle Advanced Filters Button */}
              <button
                type="button"
                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                className={`p-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  showAdvancedFilters
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-slate-100 dark:bg-stone-800 text-slate-600 dark:text-stone-300 border-slate-200 dark:border-stone-700'
                }`}
                title="Qo‘shimcha filtrlar"
              >
                <Filter className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Advanced Filter Row (Category, Payment, Min/Max) */}
          {showAdvancedFilters && (
            <div className="p-3 bg-slate-50 dark:bg-stone-800/60 rounded-xl border border-slate-200 dark:border-stone-700 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs animate-fade-in">
              <div>
                <span className="text-[10px] text-slate-400 font-bold block mb-1">Toifa:</span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl p-1.5 font-bold"
                >
                  <option value="ALL">Barchasi</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.icon} {c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 font-bold block mb-1">To‘lov turi:</span>
                <select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className="w-full bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl p-1.5 font-bold"
                >
                  <option value="ALL">Barchasi</option>
                  <option value="CASH">💵 Naqd</option>
                  <option value="TERMINAL">💳 Karta / Terminal</option>
                  <option value="BANK">🏦 Bank o‘tkazmasi</option>
                  <option value="CLICK">📱 Click / Payme</option>
                </select>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 font-bold block mb-1">Min summa:</span>
                <input
                  type="number"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  placeholder="0"
                  className="w-full bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl p-1.5 font-mono"
                />
              </div>

              <div>
                <span className="text-[10px] text-slate-400 font-bold block mb-1">Max summa:</span>
                <input
                  type="number"
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                  placeholder="Cheksiz"
                  className="w-full bg-white dark:bg-stone-900 border border-slate-300 dark:border-stone-700 rounded-xl p-1.5 font-mono"
                />
              </div>
            </div>
          )}

          {/* Expense History List / Cards */}
          {filteredExpenses.length > 0 ? (
            <div className="space-y-2">
              {filteredExpenses.map((exp) => {
                const isReversed = exp.status === 'REVERSED';
                const isFamily = exp.expense_type === 'FAMILY' || exp.expense_type === 'PERSONAL';
                const catMeta = categories.find((c) => c.name.toLowerCase() === (exp.category || '').toLowerCase());
                const icon = catMeta?.icon || (isFamily ? '🏠' : '📦');

                return (
                  <div
                    key={exp.id}
                    className={`p-3.5 sm:p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isReversed
                        ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40 opacity-70'
                        : 'bg-white dark:bg-stone-900 hover:bg-slate-50 dark:hover:bg-stone-850 border-slate-200 dark:border-stone-800'
                    }`}
                  >
                    {/* Left details */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-stone-800 flex items-center justify-center text-lg shrink-0">
                        {icon}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-heading font-black text-xs sm:text-sm text-slate-900 dark:text-stone-100">
                            {exp.category}
                          </span>
                          {isFamily && (
                            <span className="px-1.5 py-0.2 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[9px] font-black uppercase">
                              Oila / Shaxsiy
                            </span>
                          )}
                          {isReversed && (
                            <span className="px-1.5 py-0.2 rounded-md bg-rose-500/20 text-rose-600 text-[9px] font-black uppercase">
                              Bekor qilingan
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400 font-mono">
                            {exp.date} {exp.time ? `• ${exp.time}` : ''}
                          </span>
                        </div>

                        {/* Reason / Sabab */}
                        <p className="text-xs text-slate-600 dark:text-stone-300 font-medium truncate">
                          {exp.reason || exp.description || 'Izohsiz xarajat'}
                        </p>

                        {/* Sub metadata */}
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                          <span>Filial: <strong>{exp.branch || 'Bosh do‘kon'}</strong></span>
                          <span>•</span>
                          <span>To‘lov: <strong>{exp.payment_method === 'CASH' ? 'Naqd' : exp.payment_method === 'TERMINAL' ? 'Karta' : exp.payment_method}</strong></span>
                          <span>•</span>
                          <span>Kiritdi: <strong>{exp.created_by || 'Admin'}</strong></span>
                          {exp.attachment && (
                            <>
                              <span>•</span>
                              <span className="text-blue-500 font-bold flex items-center gap-0.5">
                                <ImageIcon className="w-3 h-3" /> Chek biriktirilgan
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right Amount & Action buttons */}
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-stone-800">
                      <div className="text-left sm:text-right">
                        <span className={`font-mono font-black text-sm sm:text-base block ${isReversed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-stone-100'}`}>
                          {Number(exp.amount).toLocaleString()} <span className="text-xs font-sans font-bold">so‘m</span>
                        </span>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1">
                        {/* Detail button */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedExpense(exp);
                            setIsDetailModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 cursor-pointer"
                          title="Batafsil ko‘rish"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* Edit button (Super admin / authorized admin only, and not reversed) */}
                        {!isReversed && (isSuperAdmin || !isCashier) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedExpense(exp);
                              setIsEditModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 cursor-pointer"
                            title="Tahrirlash"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Reversal / Void button (Section 25) */}
                        {!isReversed && (isSuperAdmin || !isCashier) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedExpense(exp);
                              setIsReverseModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 dark:text-rose-400 cursor-pointer"
                            title="Bekor qilish (Reversal)"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-16 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-stone-800 text-slate-400 flex items-center justify-center mx-auto text-xl">
                💸
              </div>
              <h3 className="font-bold text-sm text-slate-700 dark:text-stone-300">
                Bu davrda xarajatlar mavjud emas
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Boshqa davrni tanlang yoki yuqoridagi "+ Xarajat qo‘shish" tugmasi orqali yangi chiqim kiriting.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================
          SUB-MODALS (Add, Edit, Reversal, Detail, New Category)
      ======================================================== */}

      {/* 1. Add Expense Modal */}
      {isAddModalOpen && (
        <AddExpenseDialog
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          categories={categories}
          branches={branches}
          currentAdminName={currentAdminName}
          onSuccess={() => {
            setIsAddModalOpen(false);
            loadData();
            showToast('Xarajat muvaffaqiyatli saqlandi va kassa yangilandi!', 'success');
          }}
          showToast={showToast}
        />
      )}

      {/* 2. Edit Expense Modal with Mandatory Change Reason */}
      {isEditModalOpen && selectedExpense && (
        <EditExpenseDialog
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setSelectedExpense(null);
          }}
          expense={selectedExpense}
          categories={categories}
          branches={branches}
          currentAdminName={currentAdminName}
          onSuccess={() => {
            setIsEditModalOpen(false);
            setSelectedExpense(null);
            loadData();
            showToast('Xarajat muvaffaqiyatli tahrirlandi va audit qayd etildi!', 'success');
          }}
          showToast={showToast}
        />
      )}

      {/* 3. Reversal Modal (Section 25) */}
      {isReverseModalOpen && selectedExpense && (
        <ReverseExpenseDialog
          isOpen={isReverseModalOpen}
          onClose={() => {
            setIsReverseModalOpen(false);
            setSelectedExpense(null);
          }}
          expense={selectedExpense}
          currentAdminName={currentAdminName}
          onSuccess={() => {
            setIsReverseModalOpen(false);
            setSelectedExpense(null);
            loadData();
            showToast('Xarajat bekor qilindi (Reversal yozildi)!', 'info');
          }}
          showToast={showToast}
        />
      )}

      {/* 4. Detail Modal with Audit Trail & Attachments */}
      {isDetailModalOpen && selectedExpense && (
        <ExpenseDetailDialog
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedExpense(null);
          }}
          expense={selectedExpense}
        />
      )}

      {/* 5. New Category Modal */}
      {isNewCategoryModalOpen && (
        <NewCategoryDialog
          isOpen={isNewCategoryModalOpen}
          onClose={() => setIsNewCategoryModalOpen(false)}
          onSuccess={() => {
            setIsNewCategoryModalOpen(false);
            loadData();
            showToast('Yangi kategoriya yaratildi!', 'success');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
};

/* =========================================================================
   ADD EXPENSE DIALOG COMPONENT (Section 5, 6, 7, 8)
========================================================================= */

interface AddExpenseDialogProps {
  isOpen: boolean;
  onClose: () => void;
  categories: ExpenseCategory[];
  branches: string[];
  currentAdminName: string;
  onSuccess: () => void;
  showToast: (msg: string, type?: any) => void;
}

const AddExpenseDialog: React.FC<AddExpenseDialogProps> = ({
  isOpen,
  onClose,
  categories,
  branches,
  currentAdminName,
  onSuccess,
  showToast,
}) => {
  const [category, setCategory] = useState(categories[0]?.name || 'Transport');
  const [expenseType, setExpenseType] = useState<'BUSINESS' | 'FAMILY' | 'PERSONAL'>('BUSINESS');
  const [reason, setReason] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<AccountingPaymentMethod>('CASH');
  const [date, setDate] = useState(() => getTashkentDateString());
  const [time, setTime] = useState(() => getTashkentTimeString().slice(0, 5));
  const [branch, setBranch] = useState(branches[0] || 'Bosh do‘kon');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // When category changes, auto-suggest expense type
  const handleCategoryChange = (catName: string) => {
    setCategory(catName);
    const meta = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
    if (meta?.type === 'FAMILY' || meta?.type === 'PERSONAL') {
      setExpenseType(meta.type);
    } else {
      setExpenseType('BUSINESS');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast('Fayl hajmi 5MB dan oshmasligi kerak', 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAttachment(reader.result as string);
      showToast('Chek / faktura rasmi yuklandi', 'info');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amountStr.replace(/\D/g, ''));
    if (!amount || amount <= 0) {
      showToast('Xarajat summasi 0 dan katta bo‘lishi shart', 'warning');
      return;
    }

    if (!reason.trim()) {
      showToast('Xarajat sababi to‘ldirilishi shart', 'warning');
      return;
    }

    if (category.toLowerCase().includes('boshqa') && reason.trim().length < 3) {
      showToast('"Boshqa xarajatlar" uchun aniq xarajat sababi kiritilishi shart', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedMeta = categories.find((c) => c.name.toLowerCase() === category.toLowerCase());
      dailyExpenseService.addExpense({
        category,
        categoryId: selectedMeta?.id,
        expenseType,
        reason: reason.trim(),
        amount,
        paymentMethod,
        date,
        time: time ? `${time}:00` : getTashkentTimeString(),
        branch,
        createdBy: currentAdminName,
        notes: notes.trim() || undefined,
        attachment,
      });

      onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Xarajatni saqlashda xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4 my-8 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-500/10 text-red-600 flex items-center justify-center font-bold">
              <Plus className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                Yangi xarajat qo‘shish
              </h3>
              <p className="text-[11px] text-slate-400">Chiqim operatsiyasi va kassa ta’siri</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* 1. Category Selection */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Xarajat kategoriyasi *
            </label>
            <select
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-bold text-slate-900 dark:text-stone-100 focus:outline-hidden"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.icon} {c.name} {c.type === 'FAMILY' ? '(Oila)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Expense Type Toggle (Section 29 & 30) */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-stone-800 rounded-xl text-center font-bold">
            <button
              type="button"
              onClick={() => setExpenseType('BUSINESS')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                expenseType === 'BUSINESS'
                  ? 'bg-red-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-stone-300 hover:text-slate-900'
              }`}
            >
              🏪 Biznes
            </button>
            <button
              type="button"
              onClick={() => setExpenseType('FAMILY')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                expenseType === 'FAMILY'
                  ? 'bg-purple-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-stone-300 hover:text-slate-900'
              }`}
            >
              🏠 Oila
            </button>
            <button
              type="button"
              onClick={() => setExpenseType('PERSONAL')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                expenseType === 'PERSONAL'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-stone-300 hover:text-slate-900'
              }`}
            >
              👤 Shaxsiy
            </button>
          </div>

          {/* 3. Reason / Sabab (Mandatory, especially for "Boshqa") */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Xarajat sababi (nima uchun sarflandi?) *
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Tovar olib kelish uchun taksi yoki 80mm kassa lentasi"
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-medium text-slate-900 dark:text-stone-100 placeholder:text-slate-400 focus:outline-hidden"
              required
            />
          </div>

          {/* 4. Amount Input */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Xarajat summasi (so‘m) *
            </label>
            <div className="relative">
              <input
                type="text"
                value={amountStr}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '');
                  setAmountStr(raw ? Number(raw).toLocaleString() : '');
                }}
                placeholder="0"
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 pr-14 font-mono font-black text-sm text-slate-900 dark:text-stone-100 focus:outline-hidden"
                required
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                so‘m
              </span>
            </div>
          </div>

          {/* 5. Payment Method & Branch Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                To‘lov turi *
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-bold focus:outline-hidden"
              >
                <option value="CASH">💵 Naqd (Kassadan)</option>
                <option value="TERMINAL">💳 Karta / Terminal</option>
                <option value="BANK">🏦 Bank o‘tkazmasi</option>
                <option value="CLICK">📱 Click / Payme</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                Filial *
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-bold focus:outline-hidden"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 6. Date & Time Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                Sana *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-mono font-bold focus:outline-hidden"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                Vaqt
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-mono font-bold focus:outline-hidden"
              />
            </div>
          </div>

          {/* 7. Notes & Attachment */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Qo‘shimcha izoh
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Chek raqami, yetkazuvchi ismi..."
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-medium focus:outline-hidden"
            />
          </div>

          {/* Attachment (Chek / Faktura rasmi) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Chek / Faktura rasmi (JPG, PNG, PDF)
            </label>
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*,.pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
            {attachment ? (
              <div className="p-2.5 bg-slate-100 dark:bg-stone-800 rounded-xl flex items-center justify-between gap-2 border border-slate-300 dark:border-stone-700">
                <div className="flex items-center gap-2 min-w-0">
                  <img src={attachment} alt="Chek" className="w-10 h-10 object-cover rounded-lg shrink-0 border" />
                  <span className="text-[11px] font-bold text-slate-700 dark:text-stone-300 truncate">Rasm yuklandi</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachment(undefined)}
                  className="p-1 rounded-lg hover:bg-slate-200 text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 border border-dashed border-slate-300 dark:border-stone-600 rounded-xl flex items-center justify-center gap-2 text-slate-600 dark:text-stone-300 font-bold cursor-pointer transition-colors"
              >
                <Camera className="w-4 h-4 text-slate-400" />
                <span>Chek yoki kvitansiya rasmini biriktirish</span>
              </button>
            )}
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs rounded-xl shadow-md shadow-red-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saqlanmoqda...' : 'Xarajatni saqlash'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================================
   EDIT EXPENSE DIALOG WITH AUDIT TRAIL (Section 24)
========================================================================= */

interface EditExpenseDialogProps {
  isOpen: boolean;
  onClose: () => void;
  expense: Expense;
  categories: ExpenseCategory[];
  branches: string[];
  currentAdminName: string;
  onSuccess: () => void;
  showToast: (msg: string, type?: any) => void;
}

const EditExpenseDialog: React.FC<EditExpenseDialogProps> = ({
  isOpen,
  onClose,
  expense,
  categories,
  branches,
  currentAdminName,
  onSuccess,
  showToast,
}) => {
  const [category, setCategory] = useState(expense.category);
  const [reason, setReason] = useState(expense.reason || expense.description || '');
  const [amountStr, setAmountStr] = useState(String(expense.amount || ''));
  const [paymentMethod, setPaymentMethod] = useState<AccountingPaymentMethod>(expense.payment_method);
  const [branch, setBranch] = useState(expense.branch || branches[0]);
  const [notes, setNotes] = useState(expense.note || '');
  const [changeReason, setChangeReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amountStr.replace(/\D/g, ''));
    if (!amount || amount <= 0) {
      showToast('Summa 0 dan katta bo‘lishi shart', 'warning');
      return;
    }
    if (!reason.trim()) {
      showToast('Sabab to‘ldirilishi shart', 'warning');
      return;
    }
    if (!changeReason.trim()) {
      showToast('Tahrirlash sababi (Audit reason) kiritilishi majburiy!', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      dailyExpenseService.updateExpenseWithAudit({
        expenseId: expense.id,
        category,
        reason: reason.trim(),
        amount,
        paymentMethod,
        branch,
        notes: notes.trim() || undefined,
        changeReason: changeReason.trim(),
        updatedBy: currentAdminName,
      });

      onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Xarajatni yangilashda xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4 my-8 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
              <Edit2 className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                Xarajatni tahrirlash (#{expense.id})
              </h3>
              <p className="text-[11px] text-slate-400">Audit jurnali va oldingi/keyingi holat saqlanadi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Kategoriya
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-bold"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>{c.icon} {c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Xarajat sababi
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-medium"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Summa (so‘m)
            </label>
            <input
              type="text"
              value={amountStr}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, '');
                setAmountStr(raw ? Number(raw).toLocaleString() : '');
              }}
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-mono font-black text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                To‘lov turi
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-bold"
              >
                <option value="CASH">💵 Naqd</option>
                <option value="TERMINAL">💳 Karta / Terminal</option>
                <option value="BANK">🏦 Bank</option>
                <option value="CLICK">📱 Click / Payme</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                Filial
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-bold"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Mandatory Change Reason for Audit (Section 24) */}
          <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800/40 rounded-xl space-y-1">
            <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-300">
              ⚠️ Tahrirlash sababi (Audit uchun majburiy) *
            </label>
            <input
              type="text"
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="Masalan: Chekdagi xatolik to‘g‘rilandi yoki noto‘g‘ri toifa tuzatildi"
              className="w-full bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700 rounded-lg p-2 text-xs font-bold"
              required
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-slate-900 dark:bg-stone-100 text-white dark:text-stone-900 font-black text-xs rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================================
   REVERSE / CORRECTION EXPENSE DIALOG (Section 25)
========================================================================= */

interface ReverseExpenseDialogProps {
  isOpen: boolean;
  onClose: () => void;
  expense: Expense;
  currentAdminName: string;
  onSuccess: () => void;
  showToast: (msg: string, type?: any) => void;
}

const ReverseExpenseDialog: React.FC<ReverseExpenseDialogProps> = ({
  isOpen,
  onClose,
  expense,
  currentAdminName,
  onSuccess,
  showToast,
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleReverse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      showToast('Bekor qilish sababini yozish majburiy!', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      dailyExpenseService.reverseExpense(expense.id, reason.trim(), currentAdminName);
      onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Bekor qilishda xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center gap-3 text-rose-600">
          <div className="w-10 h-10 rounded-2xl bg-rose-500/10 flex items-center justify-center font-bold shrink-0">
            <RotateCcw className="w-5 h-5 stroke-[2.2]" />
          </div>
          <div>
            <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
              Xarajatni bekor qilish (Reversal)
            </h3>
            <p className="text-[11px] text-slate-400">Tranzaksiya o‘chirilmaydi, teskari yozuv bilan qaytariladi</p>
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-1 text-xs">
          <div className="flex justify-between text-slate-500">
            <span>Toifa:</span>
            <strong className="text-slate-800 dark:text-stone-200">{expense.category}</strong>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>Sabab:</span>
            <strong className="text-slate-800 dark:text-stone-200 truncate">{expense.reason || expense.description}</strong>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>Summa:</span>
            <strong className="text-rose-600 font-mono text-sm">{Number(expense.amount).toLocaleString()} so‘m</strong>
          </div>
        </div>

        <form onSubmit={handleReverse} className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Bekor qilish sababi (Majburiy) *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Adashib kiritilgan yoki kassa cheki bekor qilingan..."
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 h-20 text-xs focus:outline-hidden"
              required
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-slate-100 dark:bg-stone-800 text-slate-600 dark:text-stone-300 font-bold rounded-xl cursor-pointer hover:bg-slate-200"
            >
              Ortga
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Bekor qilinmoqda...' : 'Tasdiqlash (Reversal)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================================
   EXPENSE DETAIL DIALOG WITH AUDIT HISTORY (Section 22 & 34)
========================================================================= */

interface ExpenseDetailDialogProps {
  isOpen: boolean;
  onClose: () => void;
  expense: Expense;
}

const ExpenseDetailDialog: React.FC<ExpenseDetailDialogProps> = ({
  isOpen,
  onClose,
  expense,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4 my-8 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold">
              <FileText className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                Xarajat tafsilotlari
              </h3>
              <p className="text-[10px] text-slate-400 font-mono">ID: #{expense.id}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Amount & Status banner */}
        <div className="p-4 bg-slate-50 dark:bg-stone-800/60 rounded-2xl border border-slate-200 dark:border-stone-700/80 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Summa</span>
            <span className="font-mono font-black text-xl text-slate-900 dark:text-stone-100">
              {Number(expense.amount).toLocaleString()} so‘m
            </span>
          </div>
          <div>
            <span
              className={`px-3 py-1 rounded-xl text-xs font-black uppercase ${
                expense.status === 'REVERSED'
                  ? 'bg-rose-500/20 text-rose-600 border border-rose-500/30'
                  : 'bg-emerald-500/20 text-emerald-600 border border-emerald-500/30'
              }`}
            >
              {expense.status || 'COMPLETED'}
            </span>
          </div>
        </div>

        {/* Primary Metadata Table */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">Kategoriya:</span>
            <span className="font-bold text-slate-800 dark:text-stone-200">{expense.category}</span>
          </div>
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">To‘lov turi:</span>
            <span className="font-bold text-slate-800 dark:text-stone-200">{expense.payment_method}</span>
          </div>
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">Sana va vaqt:</span>
            <span className="font-mono font-bold text-slate-800 dark:text-stone-200">{expense.date} {expense.time || ''}</span>
          </div>
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">Filial:</span>
            <span className="font-bold text-slate-800 dark:text-stone-200">{expense.branch || 'Bosh do‘kon'}</span>
          </div>
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">Kiritdi:</span>
            <span className="font-bold text-slate-800 dark:text-stone-200">{expense.created_by || 'Admin'}</span>
          </div>
          <div className="p-2.5 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-0.5">
            <span className="text-[10px] text-slate-400 font-bold block">Turi:</span>
            <span className="font-bold text-slate-800 dark:text-stone-200">{expense.expense_type || 'BUSINESS'}</span>
          </div>
        </div>

        {/* Reason / Sabab */}
        <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-1 text-xs">
          <span className="text-[10px] text-slate-400 font-bold block">Xarajat sababi:</span>
          <p className="font-medium text-slate-800 dark:text-stone-200">
            {expense.reason || expense.description || 'Sabab ko‘rsatilmagan'}
          </p>
          {expense.note && (
            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 dark:border-stone-700">
              Izoh: {expense.note}
            </p>
          )}
        </div>

        {/* Attachment preview if exists */}
        {expense.attachment && (
          <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl space-y-1.5 text-xs">
            <span className="text-[10px] text-slate-400 font-bold block">Biriktirilgan chek / faktura:</span>
            <img
              src={expense.attachment}
              alt="Chek faktura"
              className="max-h-48 w-auto rounded-lg border border-slate-300 dark:border-stone-700 object-contain mx-auto"
            />
          </div>
        )}

        {/* Reversal info if reversed */}
        {expense.status === 'REVERSED' && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900/40 space-y-1 text-xs text-rose-900 dark:text-rose-200">
            <span className="font-bold block">Bekor qilinganligi haqida:</span>
            <p>Kim tomonidan: <strong>{expense.reversed_by || 'Admin'}</strong></p>
            <p>Sabab: <strong>{expense.reversal_reason || 'Sabab yozilmagan'}</strong></p>
            {expense.reversal_date && <p className="font-mono text-[10px]">Sana: {expense.reversal_date}</p>}
          </div>
        )}

        {/* Audit Trail List (Section 34) */}
        {expense.audit_trail && expense.audit_trail.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-stone-800">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              🛡️ Audit tarixi
            </span>
            <div className="space-y-1.5 max-h-36 overflow-y-auto text-[11px]">
              {expense.audit_trail.map((at, idx) => (
                <div key={idx} className="p-2 bg-slate-50 dark:bg-stone-800 rounded-lg space-y-0.5">
                  <div className="flex justify-between font-bold text-slate-700 dark:text-stone-300">
                    <span>{at.action} by {at.user}</span>
                    <span className="font-mono text-[9px] text-slate-400">{new Date(at.timestamp).toLocaleString()}</span>
                  </div>
                  {at.reason && <p className="text-slate-500 italic">Sabab: {at.reason}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
   NEW CATEGORY DIALOG (Section 6)
========================================================================= */

interface NewCategoryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, type?: any) => void;
}

const NewCategoryDialog: React.FC<NewCategoryDialogProps> = ({
  isOpen,
  onClose,
  onSuccess,
  showToast,
}) => {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📁');
  const [type, setType] = useState<'BUSINESS' | 'FAMILY' | 'PERSONAL'>('BUSINESS');
  const [description, setDescription] = useState('');

  const availableIcons = ['🚕', '💡', '🏪', '👨‍💼', '🧹', '🔧', '📦', '📱', '🛍️', '🖨️', '📢', '🧾', '☕', '🏠', '🛒', '👨‍👩‍👦', '🧸', '🎓', '🚗', '👔', '💊', '🏖️', '🎁', '📁', '⚙️', '🛡️'];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Kategoriya nomi to‘ldirilishi shart', 'warning');
      return;
    }

    const categories = db.getExpenseCategories();
    const newCat: ExpenseCategory = {
      id: `fincat-${Date.now()}`,
      name: name.trim(),
      icon: icon || '📁',
      type,
      description: description.trim() || undefined,
      active: true,
      sort_order: categories.length + 1,
      is_system: false,
    };

    db.insertExpenseCategory(newCat);
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">{icon}</span>
            <h3 className="font-heading font-black text-sm text-slate-900 dark:text-stone-100">
              Yangi kategoriya
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Kategoriya nomi *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masalan: Logistika, Reklama..."
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2.5 font-bold focus:outline-hidden"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Belgi (Icon)
            </label>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
              {availableIcons.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 cursor-pointer ${
                    icon === ic ? 'bg-red-600 text-white shadow-2xs' : 'bg-slate-100 dark:bg-stone-800 hover:bg-slate-200'
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Toifa turi
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 font-bold focus:outline-hidden"
            >
              <option value="BUSINESS">🏪 Biznes xarajati</option>
              <option value="FAMILY">🏠 Oila xarajati</option>
              <option value="PERSONAL">👤 Shaxsiy xarajat</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
              Tavsif (ixtiyoriy)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kategoriya maqsadi..."
              className="w-full bg-slate-100 dark:bg-stone-800 border border-slate-300 dark:border-stone-700 rounded-xl p-2 text-xs"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-2.5 bg-red-600 hover:bg-red-500 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition-colors"
            >
              Kategoriyani saqlash
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
