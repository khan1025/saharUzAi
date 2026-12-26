import React, { useState, useEffect, useMemo } from 'react';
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
  ArrowDownLeft,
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
} from 'lucide-react';
import { db } from '../../../services/database';
import { financeService, FinanceSummaryReport, FinanceKPIs } from '../../../services/financeService';
import { AccountingTransaction, Expense, ExpenseCategory } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { AddExpenseModal } from './AddExpenseModal';
import { AddOwnerCashModal } from './AddOwnerCashModal';
import { CashReconciliationModal } from './CashReconciliationModal';
import { ReverseTransactionModal } from './ReverseTransactionModal';

export const AdminFinanceDashboard: React.FC = () => {
  const { showToast } = useApp();

  // Active Tab
  const [activeTab, setActiveTab] = useState<
    | 'dashboard'
    | 'sales'
    | 'cogs'
    | 'business_expenses'
    | 'family_expenses'
    | 'owner_cash'
    | 'cash_flow'
    | 'profit_loss'
    | 'reports'
    | 'categories'
    | 'audit'
  >('dashboard');

  // Filter states
  const [period, setPeriod] = useState<string>('this_month');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => getTashkentDateString());
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');

  // Search & sub-filters
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');

  // Data states
  const [isLoading, setIsLoading] = useState(false);
  const [report, setReport] = useState<FinanceSummaryReport | null>(null);
  const [transactions, setTransactions] = useState<AccountingTransaction[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);

  // Modals state
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [isAddOwnerCashOpen, setIsAddOwnerCashOpen] = useState(false);
  const [isReconcileOpen, setIsReconcileOpen] = useState(false);
  const [selectedTxForReversal, setSelectedTxForReversal] = useState<AccountingTransaction | null>(null);

  // New Category State
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'BUSINESS' | 'FAMILY' | 'PERSONAL'>('BUSINESS');
  const [newCatIcon, setNewCatIcon] = useState('📁');

  // Current Admin
  const adminSession = db.getSettings()?.adminSession?.user;
  const currentAdminName = adminSession?.name || 'Admin';
  const currentRole = (adminSession?.role || '').toLowerCase();
  const isCashier = currentRole === 'cashier' || currentRole === 'kassir';

  // Load finance data
  const loadData = () => {
    setIsLoading(true);
    try {
      financeService.ensureDefaultCategories();
      financeService.syncSalesAndOrdersIdempotent();

      const rep = financeService.getFinanceSummary(period, customFrom, customTo, branchFilter);
      setReport(rep);
      setTransactions(db.getAccountingTransactions());
      setExpenses(db.getExpenses());
      setCategories(db.getExpenseCategories());
    } catch (err: any) {
      console.error('[Finance] Error loading data:', err);
      showToast('Moliyaviy ma’lumotlarni yuklashda xatolik', 'warning');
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
  }, [period, customFrom, customTo, branchFilter]);

  // CSV Export handler
  const handleExportCsv = () => {
    try {
      const csv = financeService.exportToCsv(period, customFrom, customTo);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `sahar_moliya_${period}_${getTashkentDateString()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Moliyaviy hisobot CSV formatida yuklab olindi!', 'success');
    } catch (err: any) {
      showToast('Eksport qilishda xatolik yuz berdi', 'warning');
    }
  };

  // Add Category handler
  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const cat = {
      id: `fincat-${Date.now()}`,
      name: newCatName.trim(),
      type: newCatType,
      icon: newCatIcon || '📁',
      is_system: false,
      sort_order: categories.length + 1,
    };
    db.insertExpenseCategory(cat);
    setNewCatName('');
    loadData();
    showToast(`"${cat.name}" kategoriyasi muvaffaqiyatli qo‘shildi!`, 'success');
  };

  const kpis: FinanceKPIs = report?.kpis || {
    revenue: 0,
    cogs: 0,
    grossProfit: 0,
    grossMarginPercent: 0,
    businessExpenses: 0,
    netBusinessProfit: 0,
    netProfitMarginPercent: 0,
    familyExpenses: 0,
    ownerWithdrawals: 0,
    ownerDeposits: 0,
    retainedCash: 0,
    cashIn: 0,
    cashOut: 0,
    openingCash: 1500000,
    expectedClosingCash: 1500000,
    actualClosingCash: 1500000,
    cashDifference: 0,
    totalOrders: 0,
    deliveredOrders: 0,
    offlineSalesCount: 0,
    expenseTransactionsCount: 0,
  };

  const branches = useMemo(() => {
    const list = db.getBranches(false).map((b) => b.name);
    return list.length > 0 ? list : ['Bosh do‘kon'];
  }, []);

  // Filtered transactions for Tab 11 (Audit / List)
  const filteredTxs = useMemo(() => {
    return transactions.filter((t) => {
      if (txTypeFilter !== 'ALL' && t.type !== txTypeFilter && t.transaction_type !== txTypeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          (t.description || '').toLowerCase().includes(q) ||
          (t.id || '').toLowerCase().includes(q) ||
          (t.category_name || '').toLowerCase().includes(q) ||
          (t.created_by || '').toLowerCase().includes(q) ||
          (t.amount || 0).toString().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [transactions, txTypeFilter, searchQuery]);

  return (
    <div className="space-y-6 text-zinc-900 dark:text-zinc-100 animate-fade-in pb-12">
      {/* 1. Global Header & Control Center */}
      <div className="bg-white dark:bg-zinc-900 p-4 sm:p-6 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="p-3 bg-gradient-to-tr from-amber-500 via-emerald-600 to-teal-700 text-white rounded-2xl shadow-sm shadow-emerald-600/20">
              <Banknote className="w-6 h-6" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black font-heading tracking-tight text-zinc-900 dark:text-zinc-100">
                  💰 MOLIYA & FOYDA BOSHQARUVI
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                  PRO FINANCIAL ENGINE
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Daromad, tovar tannarxi (COGS), operatsion xarajatlar, oilaviy mablag‘ va sof foyda hisobi
              </p>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {!isCashier && (
              <>
                <button
                  type="button"
                  onClick={() => setIsAddExpenseOpen(true)}
                  className="px-3.5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-2xl text-xs font-black flex items-center gap-2 shadow-xs cursor-pointer transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Xarajat Qo‘shish</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAddOwnerCashOpen(true)}
                  className="px-3.5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-2xl text-xs font-black flex items-center gap-2 shadow-xs cursor-pointer transition-all"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Egasi Pul Yechishi</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsReconcileOpen(true)}
              className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl text-xs font-black flex items-center gap-2 shadow-xs cursor-pointer transition-all"
            >
              <Scale className="w-4 h-4" />
              <span>Kassani Solishtirish</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="p-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-2xl transition-colors cursor-pointer border border-zinc-200 dark:border-zinc-700"
              title="CSV formatida hisobot yuklab olish"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              className="p-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-2xl transition-colors cursor-pointer border border-zinc-200 dark:border-zinc-700"
              title="Ma’lumotlarni yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
            </button>
          </div>
        </div>

        {/* Period Selector Tabs & Branch Filter */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Period selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
            {[
              { id: 'today', label: 'Bugun' },
              { id: 'yesterday', label: 'Kecha' },
              { id: '7d', label: '7 kun' },
              { id: '10d', label: '10 kun (Maxsus)' },
              { id: 'this_month', label: 'Shu oy' },
              { id: 'last_month', label: 'O‘tgan oy' },
              { id: '3m', label: '3 oy' },
              { id: '6m', label: '6 oy' },
              { id: '1y', label: 'Shu yil' },
              { id: 'custom', label: 'Maxsus sana 📅' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPeriod(tab.id);
                  if (tab.id === 'custom') setShowCustomPicker(true);
                  else setShowCustomPicker(false);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  period === tab.id
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-2xs font-black'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Branch filter */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-bold text-zinc-400">Filial:</span>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="ALL">Barcha filiallar</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom date range picker if active */}
        {(period === 'custom' || showCustomPicker) && (
          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center gap-3 animate-fade-in text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-zinc-500">Boshlanish:</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-2.5 py-1 text-xs font-mono"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-zinc-500">Tugash:</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-2.5 py-1 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black cursor-pointer shadow-xs"
            >
              Qo‘llash
            </button>
          </div>
        )}
      </div>

      {/* 2. Top Alert Banners (if discrepancy or warnings exist) */}
      {report?.alerts && report.alerts.length > 0 && (
        <div className="space-y-2">
          {report.alerts.map((al, idx) => (
            <div
              key={idx}
              className={`p-3.5 sm:p-4 rounded-2xl border flex items-start gap-3 shadow-xs animate-fade-in ${
                al.type === 'DANGER'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500/30 text-rose-900 dark:text-rose-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-500/30 text-amber-900 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${al.type === 'DANGER' ? 'text-rose-600' : 'text-amber-600'}`} />
              <div className="flex-1 min-w-0">
                <h4 className="font-extrabold text-sm tracking-tight">{al.title}</h4>
                <p className="text-xs mt-0.5 opacity-90">{al.message}</p>
              </div>
              {al.amount !== undefined && (
                <span className="font-mono font-black text-xs shrink-0 px-2 py-1 bg-white/60 dark:bg-zinc-900/60 rounded-xl">
                  {al.amount > 0 ? `+${al.amount.toLocaleString()}` : al.amount.toLocaleString()} so‘m
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 3. Horizontal Module Sub-Navigation (11 Sections) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
        {[
          { id: 'dashboard', label: '📊 Dashboard' },
          { id: 'sales', label: '💰 Daromad & Savdo' },
          { id: 'cogs', label: '📦 Tovar Tannarxi' },
          { id: 'business_expenses', label: '🏪 Biznes Xarajatlari' },
          { id: 'family_expenses', label: '🏠 Oila & Shaxsiy' },
          { id: 'owner_cash', label: '💸 Pul Chiqarish & Kiritish' },
          { id: 'cash_flow', label: '💳 Kassa Oqimi' },
          { id: 'profit_loss', label: '📈 Foyda (P&L)' },
          { id: 'reports', label: '📑 Hisobotlar' },
          { id: 'categories', label: '🏷️ Kategoriyalar' },
          { id: 'audit', label: '🛡️ Audit Log' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3 py-2 rounded-2xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-emerald-600 text-white font-black shadow-xs'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ========================================================
          TAB 1: UMUMIY MOLIYAVIY DASHBOARD
      ======================================================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Top Primary Financial KPI Grid (9 + 2 Cards) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* 1. Umumiy Yalpi Tushum */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-500">Umumiy Tushum</span>
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-zinc-900 dark:text-zinc-100">
                {kpis.revenue.toLocaleString()} <span className="text-xs text-zinc-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] text-zinc-400 pt-1">
                Jami: <strong>{kpis.totalOrders} ta savdo</strong> ({kpis.offlineSalesCount} kassa)
              </div>
            </div>

            {/* 2. Tovar Tannarxi (COGS) */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-500">Tovar Tannarxi (COGS)</span>
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                  <Layers className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-zinc-900 dark:text-zinc-100">
                {kpis.cogs.toLocaleString()} <span className="text-xs text-zinc-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] text-zinc-400 pt-1">
                Tannarx ulushi: <strong className="text-zinc-700 dark:text-zinc-300">{kpis.revenue > 0 ? ((kpis.cogs / kpis.revenue) * 100).toFixed(1) : 0}%</strong>
              </div>
            </div>

            {/* 3. Yalpi Foyda (Gross Profit) */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-emerald-500/30 dark:border-emerald-500/20 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400">Yalpi Foyda</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                +{kpis.grossProfit.toLocaleString()} <span className="text-xs text-emerald-500 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 pt-1">
                Yalpi marja: {kpis.grossMarginPercent}%
              </div>
            </div>

            {/* 4. Biznes Xarajatlari (OPEX) */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-rose-500/30 dark:border-rose-500/20 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-800 dark:text-rose-400">Biznes Xarajatlari (OPEX)</span>
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
                  <Banknote className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-rose-600 dark:text-rose-400">
                {kpis.businessExpenses.toLocaleString()} <span className="text-xs text-rose-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] text-zinc-400 pt-1">
                Ijara, maosh, transport, kommunal...
              </div>
            </div>

            {/* 5. Oila / Shaxsiy Xarajatlar */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-purple-500/30 dark:border-purple-500/20 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-800 dark:text-purple-400">Oila / Shaxsiy Xarajat</span>
                <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center font-bold">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-purple-600 dark:text-purple-400">
                {kpis.familyExpenses.toLocaleString()} <span className="text-xs text-purple-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] text-zinc-400 pt-1">
                Uyga, bolalarga va ro‘zg‘orga
              </div>
            </div>

            {/* 6. Sof Biznes Foydasi (Net Profit) */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-teal-500/30 dark:border-teal-500/20 shadow-xs space-y-1 bg-gradient-to-b from-white to-teal-50/20 dark:from-zinc-900 dark:to-teal-950/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-800 dark:text-teal-400">Sof Biznes Foydasi</span>
                <div className="w-8 h-8 rounded-xl bg-teal-500/10 text-teal-600 flex items-center justify-center font-bold">
                  <Sparkles className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-teal-600 dark:text-teal-400">
                +{kpis.netBusinessProfit.toLocaleString()} <span className="text-xs text-teal-500 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] font-bold text-teal-700 dark:text-teal-300 pt-1">
                Sof marja: {kpis.netProfitMarginPercent}%
              </div>
            </div>

            {/* 7. Retained Cash (Qolgan Sof Pul) */}
            <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-emerald-500/30 dark:border-emerald-500/20 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-500">Qolgan Sof Pul (Retained)</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {kpis.retainedCash.toLocaleString()} <span className="text-xs text-zinc-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] text-zinc-400 pt-1">
                Foyda - Oila/Shaxsiy yechimlar
              </div>
            </div>

            {/* 8. Kassa Qoldig‘i & Solishtirish */}
            <div className={`p-4 sm:p-5 rounded-3xl border shadow-xs space-y-1 ${
              kpis.cashDifference === 0
                ? 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-500/40'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-500">Kassa Qoldig‘i (Real)</span>
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold">
                  <Scale className="w-4 h-4" />
                </div>
              </div>
              <p className="text-lg sm:text-2xl font-black font-mono text-zinc-900 dark:text-zinc-100">
                {kpis.actualClosingCash.toLocaleString()} <span className="text-xs text-zinc-400 font-sans">so‘m</span>
              </p>
              <div className="text-[11px] flex items-center justify-between pt-1">
                <span className="text-zinc-400">Kutilgan: {kpis.expectedClosingCash.toLocaleString()}</span>
                {kpis.cashDifference === 0 ? (
                  <span className="text-emerald-600 font-bold">Farq yo‘q 🟢</span>
                ) : (
                  <span className="text-rose-600 font-black">Farq: {kpis.cashDifference.toLocaleString()} so‘m 🔴</span>
                )}
              </div>
            </div>
          </div>

          {/* Revenue, Expense & Profit Trend Chart */}
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-500" />
                  Moliyaviy Dinamika & Pul Oqimi ({report?.periodLabel})
                </h3>
                <p className="text-xs text-zinc-400">Tushum, Tovar tannarxi, Biznes xarajatlari va Sof foyda balansi</p>
              </div>

              <div className="flex items-center gap-3 text-xs font-bold">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-blue-500"></span>
                  <span className="text-zinc-600 dark:text-zinc-400">Tushum</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-amber-500"></span>
                  <span className="text-zinc-600 dark:text-zinc-400">COGS</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-rose-500"></span>
                  <span className="text-zinc-600 dark:text-zinc-400">Xarajatlar</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
                  <span className="text-zinc-600 dark:text-zinc-400">Sof Foyda</span>
                </div>
              </div>
            </div>

            {/* Bars */}
            <div className="h-52 w-full pt-4 flex items-end gap-1.5 sm:gap-2 overflow-x-auto pb-2">
              {(!report?.trends || report.trends.length === 0) ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                  Bu davr uchun dinamika ma’lumotlari topilmadi
                </div>
              ) : (
                report.trends.map((d, idx) => {
                  const maxVal = Math.max(
                    ...report.trends.map((t) => Math.max(t.revenue, t.cogs, t.businessExpenses, t.netProfit)),
                    1000
                  );
                  const revHeight = maxVal > 0 ? (d.revenue / maxVal) * 100 : 0;
                  const cogsHeight = maxVal > 0 ? (d.cogs / maxVal) * 100 : 0;
                  const expHeight = maxVal > 0 ? (d.businessExpenses / maxVal) * 100 : 0;
                  const profHeight = maxVal > 0 ? (d.netProfit / maxVal) * 100 : 0;

                  return (
                    <div
                      key={idx}
                      className="flex-1 min-w-[32px] max-w-[60px] flex flex-col items-center gap-1 h-full justify-end group relative cursor-pointer"
                    >
                      {/* Tooltip */}
                      <div className="absolute bottom-full mb-2 hidden group-hover:flex flex-col p-2.5 bg-zinc-900 text-white rounded-xl text-[10px] font-mono shadow-2xl z-20 whitespace-nowrap pointer-events-none border border-zinc-700">
                        <span className="font-bold text-zinc-300 border-b border-zinc-800 pb-1 mb-1">{d.label}</span>
                        <span className="text-blue-400">Tushum: {d.revenue.toLocaleString()} so‘m</span>
                        <span className="text-amber-400">COGS: {d.cogs.toLocaleString()} so‘m</span>
                        <span className="text-rose-400">Xarajat: {d.businessExpenses.toLocaleString()} so‘m</span>
                        <span className="text-emerald-400 font-black">Sof Foyda: +{d.netProfit.toLocaleString()} so‘m</span>
                      </div>

                      {/* Pillars */}
                      <div className="w-full flex items-end justify-center gap-0.5 h-36">
                        <div style={{ height: `${Math.max(4, revHeight)}%` }} className="w-1/4 bg-blue-500 rounded-t-sm" />
                        <div style={{ height: `${Math.max(4, cogsHeight)}%` }} className="w-1/4 bg-amber-500 rounded-t-sm" />
                        <div style={{ height: `${Math.max(4, expHeight)}%` }} className="w-1/4 bg-rose-500 rounded-t-sm" />
                        <div style={{ height: `${Math.max(4, profHeight)}%` }} className="w-1/4 bg-emerald-500 rounded-t-sm" />
                      </div>

                      <span className="text-[9px] text-zinc-400 font-mono truncate w-full text-center">
                        {d.label.slice(-5)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Dual Column: Top Expense Categories & Family Expenses */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Business Expense Categories */}
            <div className="p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <PieChartIcon className="w-4 h-4 text-rose-500" />
                  Biznes Xarajatlari Kategoriyalari
                </h4>
                <span className="text-xs text-zinc-400 font-mono">
                  Jami: {kpis.businessExpenses.toLocaleString()} so‘m
                </span>
              </div>

              <div className="space-y-3">
                {(!report?.categoryBreakdown || report.categoryBreakdown.length === 0) ? (
                  <p className="text-xs text-zinc-400 py-6 text-center">Ushbu davrda biznes xarajati mavjud emas</p>
                ) : (
                  report.categoryBreakdown.slice(0, 7).map((c) => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                          <span>{c.icon}</span> {c.name} ({c.count} ta)
                        </span>
                        <span className="font-mono text-zinc-900 dark:text-zinc-100">
                          {c.totalAmount.toLocaleString()} so‘m • <strong className="text-rose-600">{c.percentageOfTotal}%</strong>
                        </span>
                      </div>
                      <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-rose-500 h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, c.percentageOfTotal)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Family & Personal Expenses Breakdown */}
            <div className="p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-500" />
                  Oila & Shaxsiy Mablag‘ Chiqarish
                </h4>
                <span className="text-xs text-zinc-400 font-mono">
                  Jami: {kpis.familyExpenses.toLocaleString()} so‘m
                </span>
              </div>

              <div className="space-y-3">
                {(!report?.familyBreakdown || report.familyBreakdown.length === 0) ? (
                  <p className="text-xs text-zinc-400 py-6 text-center">Ushbu davrda oilaviy xarajatlar kiritilmagan</p>
                ) : (
                  report.familyBreakdown.slice(0, 7).map((c) => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                          <span>{c.icon}</span> {c.name} ({c.count} ta)
                        </span>
                        <span className="font-mono text-zinc-900 dark:text-zinc-100">
                          {c.totalAmount.toLocaleString()} so‘m • <strong className="text-purple-600">{c.percentageOfTotal}%</strong>
                        </span>
                      </div>
                      <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-purple-500 h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, c.percentageOfTotal)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: DAROMAD & SAVDO
      ======================================================== */}
      {activeTab === 'sales' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
              Savdo Tushumi va Kanalari ({report?.periodLabel})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">Jami Savdo</span>
                <p className="text-xl font-black font-mono text-zinc-900 dark:text-zinc-100 mt-1">
                  {kpis.revenue.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">Buyurtmalar Soni</span>
                <p className="text-xl font-black font-mono text-blue-600 mt-1">
                  {kpis.totalOrders} ta
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">O‘rtacha Chek</span>
                <p className="text-xl font-black font-mono text-emerald-600 mt-1">
                  {kpis.totalOrders > 0 ? Math.round(kpis.revenue / kpis.totalOrders).toLocaleString() : 0} so‘m
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 3: TOVAR TANNARXI (COGS)
      ======================================================== */}
      {activeTab === 'cogs' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
              Tovar Tannarxi (Cost of Goods Sold)
            </h3>
            <p className="text-xs text-zinc-500">
              Har bir sotilgan mahsulotning haqiqiy kirim tannarxi asosida hisoblangan aniq ko‘rsatkich.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">Jami Tannarx (COGS)</span>
                <p className="text-xl font-black font-mono text-amber-600 mt-1">
                  {kpis.cogs.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">Tannarx Ulushi</span>
                <p className="text-xl font-black font-mono text-zinc-900 dark:text-zinc-100 mt-1">
                  {kpis.revenue > 0 ? ((kpis.cogs / kpis.revenue) * 100).toFixed(1) : 0}%
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500 block">Qolgan Yalpi Marja</span>
                <p className="text-xl font-black font-mono text-emerald-600 mt-1">
                  {kpis.grossMarginPercent}%
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 4: BIZNES XARAJATLARI
      ======================================================== */}
      {activeTab === 'business_expenses' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  Biznes Operatsion Xarajatlari (OPEX)
                </h3>
                <p className="text-xs text-zinc-400">Jami: {kpis.businessExpenses.toLocaleString()} so‘m</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddExpenseOpen(true)}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Xarajat Qo‘shish</span>
              </button>
            </div>

            <div className="space-y-2">
              {expenses.filter((e) => e.expense_type === 'BUSINESS' || !e.expense_type).map((e) => (
                <div key={e.id} className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-zinc-200/70 dark:border-zinc-700/70 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-zinc-900 dark:text-zinc-100">{e.category}</span>
                      <span className="text-[10px] text-zinc-400 font-mono">{e.date}</span>
                    </div>
                    <p className="text-zinc-500 mt-0.5">{e.description || e.note || 'Izohsiz'}</p>
                  </div>
                  <span className="font-mono font-black text-rose-600 text-sm">
                    -{e.amount.toLocaleString()} so‘m
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 5: OILA & SHAXSIY XARAJATLAR
      ======================================================== */}
      {activeTab === 'family_expenses' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  🏠 Oila & Shaxsiy Xarajatlar Balansi
                </h3>
                <p className="text-xs text-zinc-400">
                  Biznes foydasini soxtalashtirmaydigan mustaqil oilaviy va shaxsiy hisob
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddExpenseOpen(true)}
                className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Oila Xarajatini Kiritish</span>
              </button>
            </div>

            <div className="p-4 bg-purple-50 dark:bg-purple-950/30 rounded-2xl border border-purple-200 dark:border-purple-800/50 text-xs text-purple-900 dark:text-purple-200">
              💡 <strong>Muhim Qoida:</strong> Oila va shaxsiy xarajatlar biznesning operatsion tannarxiga aralashmaydi. Ular alohida hisoblanadi va faqat yakuniy sof pul (Retained Cash) oqimidan chiqariladi.
            </div>

            <div className="space-y-2">
              {expenses.filter((e) => e.expense_type === 'FAMILY' || e.expense_type === 'PERSONAL').map((e) => (
                <div key={e.id} className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-zinc-200/70 dark:border-zinc-700/70 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-purple-700 dark:text-purple-300">{e.category}</span>
                      <span className="text-[10px] text-zinc-400 font-mono">{e.date}</span>
                    </div>
                    <p className="text-zinc-500 mt-0.5">{e.description || e.note || 'Izohsiz'}</p>
                  </div>
                  <span className="font-mono font-black text-purple-600 text-sm">
                    -{e.amount.toLocaleString()} so‘m
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 6: PUL CHIQARISH & KIRITISH (OWNER CASH)
      ======================================================== */}
      {activeTab === 'owner_cash' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  Biznes Egasi Kapital Harakati (Owner Withdrawals / Deposits)
                </h3>
                <p className="text-xs text-zinc-400">Pul yechish va kiritish operatsiyalari</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddOwnerCashOpen(true)}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi Harakat</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800/50">
                <span className="text-xs font-bold text-amber-800 dark:text-amber-400">Jami Yechilgan Pul (Withdrawals)</span>
                <p className="text-xl font-black font-mono text-amber-600 mt-1">
                  {kpis.ownerWithdrawals.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/50">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400">Jami Kiritilgan Pul (Deposits)</span>
                <p className="text-xl font-black font-mono text-emerald-600 mt-1">
                  {kpis.ownerDeposits.toLocaleString()} so‘m
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 7: KASSA OQIMI (CASH FLOW & RECONCILIATION)
      ======================================================== */}
      {activeTab === 'cash_flow' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  Kassa Oqimi va Solishtirish (Cash Flow Reconciliation)
                </h3>
                <p className="text-xs text-zinc-400">Kassa intizomi va pul kamomadlarini oldini olish</p>
              </div>
              <button
                type="button"
                onClick={() => setIsReconcileOpen(true)}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Scale className="w-4 h-4" />
                <span>Kassani Sanash</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500">Jami Kirim (Cash In)</span>
                <p className="text-lg font-black font-mono text-emerald-600 mt-1">
                  +{kpis.cashIn.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500">Jami Chiqim (Cash Out)</span>
                <p className="text-lg font-black font-mono text-rose-600 mt-1">
                  -{kpis.cashOut.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500">Kutilgan Qoldiq</span>
                <p className="text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 mt-1">
                  {kpis.expectedClosingCash.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80">
                <span className="text-xs font-bold text-zinc-500">Kassa Farqi</span>
                <p className={`text-lg font-black font-mono mt-1 ${kpis.cashDifference === 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {kpis.cashDifference === 0 ? '0 so‘m (Mos)' : `${kpis.cashDifference.toLocaleString()} so‘m`}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 8: FOYDA HISOBLASH (P&L STATEMENT)
      ======================================================== */}
      {activeTab === 'profit_loss' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4 max-w-3xl mx-auto">
            <h3 className="font-extrabold text-lg text-zinc-900 dark:text-zinc-100 text-center">
              Professional Foyda & Zarar Hisoboti (P&L Waterfall)
            </h3>
            <p className="text-xs text-zinc-400 text-center">
              Hisoblangan davr: <strong>{report?.periodLabel}</strong>
            </p>

            <div className="space-y-2 text-xs font-bold pt-2">
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center">
                <span>1. Umumiy Savdo Tushumi (Revenue)</span>
                <span className="font-mono text-sm text-blue-600">+{kpis.revenue.toLocaleString()} so‘m</span>
              </div>
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center text-amber-600">
                <span>2. Ayriladi: Tovar Tannarxi (COGS)</span>
                <span className="font-mono text-sm">-{kpis.cogs.toLocaleString()} so‘m</span>
              </div>
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-500/30 flex justify-between items-center text-emerald-700 dark:text-emerald-300">
                <span className="font-black text-sm">= YALPI FOYDA (Gross Profit)</span>
                <span className="font-mono font-black text-base">+{kpis.grossProfit.toLocaleString()} so‘m ({kpis.grossMarginPercent}%)</span>
              </div>
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center text-rose-600">
                <span>3. Ayriladi: Biznes Operatsion Xarajatlari (OPEX)</span>
                <span className="font-mono text-sm">-{kpis.businessExpenses.toLocaleString()} so‘m</span>
              </div>
              <div className="p-3.5 bg-teal-50 dark:bg-teal-950/40 rounded-2xl border border-teal-500/30 flex justify-between items-center text-teal-700 dark:text-teal-300">
                <span className="font-black text-sm">= SOF BIZNES FOYDASI (Net Operating Profit)</span>
                <span className="font-mono font-black text-base">+{kpis.netBusinessProfit.toLocaleString()} so‘m ({kpis.netProfitMarginPercent}%)</span>
              </div>
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center text-purple-600">
                <span>4. Ayriladi: Oila va Shaxsiy Xarajatlar</span>
                <span className="font-mono text-sm">-{kpis.familyExpenses.toLocaleString()} so‘m</span>
              </div>
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center text-amber-600">
                <span>5. Ayriladi: Biznes Egasi Yechgan Pul (Owner Withdrawals)</span>
                <span className="font-mono text-sm">-{kpis.ownerWithdrawals.toLocaleString()} so‘m</span>
              </div>
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl flex justify-between items-center text-emerald-600">
                <span>6. Qo‘shiladi: Egasi Kiritgan Kapital (Owner Deposits)</span>
                <span className="font-mono text-sm">+{kpis.ownerDeposits.toLocaleString()} so‘m</span>
              </div>
              <div className="p-4 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-2xl flex justify-between items-center shadow-lg">
                <span className="font-black text-sm">= BIZNES IXTIYORIDA QOLGAN SOF PUL (Retained Cash)</span>
                <span className="font-mono font-black text-lg">{kpis.retainedCash.toLocaleString()} so‘m</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 9: MOLIYAVIY HISOBOTLAR (ANNUAL & PERIODS)
      ======================================================== */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
              Yillik Oymabay Tahlil ({new Date().getFullYear()})
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 font-bold border-b border-zinc-200 dark:border-zinc-700">
                  <tr>
                    <th className="p-3">Oy</th>
                    <th className="p-3">Tushum</th>
                    <th className="p-3">COGS</th>
                    <th className="p-3">Yalpi Foyda</th>
                    <th className="p-3">Biznes Xarajati</th>
                    <th className="p-3">Oila Xarajati</th>
                    <th className="p-3">Sof Foyda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-mono">
                  {(report?.monthlyBreakdown || []).map((m) => (
                    <tr key={m.month} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                      <td className="p-3 font-sans font-bold text-zinc-800 dark:text-zinc-200">{m.monthName}</td>
                      <td className="p-3 text-blue-600">{m.revenue.toLocaleString()}</td>
                      <td className="p-3 text-amber-600">{m.cogs.toLocaleString()}</td>
                      <td className="p-3 text-emerald-600 font-bold">+{m.grossProfit.toLocaleString()}</td>
                      <td className="p-3 text-rose-600">-{m.businessExpenses.toLocaleString()}</td>
                      <td className="p-3 text-purple-600">-{m.familyExpenses.toLocaleString()}</td>
                      <td className="p-3 font-black text-teal-600">+{m.netProfit.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 10: KATEGORIYALAR BOSHQARUVI
      ======================================================== */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
              Xarajat Kategoriyalari
            </h3>

            {/* Add Category Form */}
            <form onSubmit={handleAddCategory} className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Yangi kategoriya nomi..."
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 min-w-[200px]"
                required
              />
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as any)}
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold"
              >
                <option value="BUSINESS">Biznes xarajati</option>
                <option value="FAMILY">Oila xarajati</option>
                <option value="PERSONAL">Shaxsiy xarajat</option>
              </select>
              <input
                type="text"
                value={newCatIcon}
                onChange={(e) => setNewCatIcon(e.target.value)}
                placeholder="Ikonka (masalan: 📦)"
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs w-20 text-center"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black cursor-pointer shadow-xs"
              >
                Qo‘shish
              </button>
            </form>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {categories.map((c) => (
                <div key={c.id} className="p-3 bg-zinc-50 dark:bg-zinc-800/40 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-bold text-zinc-800 dark:text-zinc-200">
                    <span>{c.icon || '📁'}</span>
                    <span>{c.name}</span>
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                    {c.type || 'BIZNES'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 11: AUDIT LOG & TRANZAKSIYALAR TARIXI
      ======================================================== */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-indigo-500" />
                  Moliyaviy Audit & Tranzaksiyalar Tarixi
                </h3>
                <p className="text-xs text-zinc-400">Har bir pul harakati, bekor qilishlar va adminlar mas’uliyati</p>
              </div>

              {/* Filters */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Qidiruv..."
                    className="pl-9 pr-3 py-1.5 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                  />
                </div>
                <select
                  value={txTypeFilter}
                  onChange={(e) => setTxTypeFilter(e.target.value)}
                  className="bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="ALL">Barcha turlar</option>
                  <option value="SALE">Savdolar (SALE)</option>
                  <option value="BUSINESS_EXPENSE">Biznes xarajati</option>
                  <option value="FAMILY_EXPENSE">Oila xarajati</option>
                  <option value="OWNER_WITHDRAWAL">Pul yechish</option>
                  <option value="OWNER_DEPOSIT">Pul kiritish</option>
                  <option value="REVERSAL">Bekor qilingan (Reversal)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              {filteredTxs.slice(0, 50).map((tx) => (
                <div
                  key={tx.id}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs gap-3 ${
                    tx.status === 'REVERSED' || tx.is_reversal
                      ? 'bg-zinc-100/60 dark:bg-zinc-800/30 border-zinc-300 dark:border-zinc-700 opacity-70'
                      : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-zinc-400">#{tx.id}</span>
                      <span className="font-black text-zinc-900 dark:text-zinc-100">{tx.description}</span>
                      {tx.status === 'REVERSED' && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-500/10 text-rose-600">
                          BEKOR QILINGAN
                        </span>
                      )}
                      {tx.is_reversal && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-500/10 text-amber-600">
                          REVERSAL
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-zinc-400 mt-0.5">
                      <span>Sana: {tx.date} {tx.time}</span>
                      <span>Admin: {tx.created_by}</span>
                      <span>To‘lov: {tx.payment_method}</span>
                      {tx.branch && <span>Filial: {tx.branch}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-black text-sm text-zinc-900 dark:text-zinc-100">
                      {tx.amount.toLocaleString()} so‘m
                    </span>

                    {!tx.is_reversal && tx.status !== 'REVERSED' && !isCashier && (
                      <button
                        type="button"
                        onClick={() => setSelectedTxForReversal(tx)}
                        className="p-1.5 bg-zinc-200 dark:bg-zinc-700 hover:bg-rose-500 hover:text-white rounded-xl text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                        title="Reversal (Bekor qilish)"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <AddExpenseModal
        isOpen={isAddExpenseOpen}
        onClose={() => setIsAddExpenseOpen(false)}
        onSuccess={() => {
          loadData();
          showToast('Xarajat muvaffaqiyatli saqlandi!', 'success');
        }}
        categories={categories}
        branches={branches}
        currentAdminName={currentAdminName}
      />

      <AddOwnerCashModal
        isOpen={isAddOwnerCashOpen}
        onClose={() => setIsAddOwnerCashOpen(false)}
        onSuccess={() => {
          loadData();
          showToast('Egasi pul harakati muvaffaqiyatli saqlandi!', 'success');
        }}
        branches={branches}
        currentAdminName={currentAdminName}
      />

      <CashReconciliationModal
        isOpen={isReconcileOpen}
        onClose={() => setIsReconcileOpen(false)}
        onSuccess={() => {
          loadData();
          showToast('Kassa solishtirish muvaffaqiyatli qayd etildi!', 'success');
        }}
        expectedCash={kpis.expectedClosingCash}
        branch={branchFilter === 'ALL' ? 'Bosh do‘kon' : branchFilter}
        currentAdminName={currentAdminName}
      />

      <ReverseTransactionModal
        isOpen={Boolean(selectedTxForReversal)}
        onClose={() => setSelectedTxForReversal(null)}
        onSuccess={() => {
          loadData();
          showToast('Tranzaksiya muvaffaqiyatli bekor qilindi (Reversal yozildi)!', 'success');
        }}
        transaction={selectedTxForReversal}
        currentAdminName={currentAdminName}
      />
    </div>
  );
};
