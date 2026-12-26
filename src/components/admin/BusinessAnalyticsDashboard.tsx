import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  TrendingUp,
  DollarSign,
  PieChart as PieChartIcon,
  BarChart3,
  Calendar,
  Users,
  ShoppingBag,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Sparkles,
  Download,
  AlertTriangle,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Package,
  Boxes,
  HelpCircle,
  Send,
  ChevronRight,
  Filter,
  CreditCard,
  Banknote,
  Smartphone,
  Info,
  ChevronDown,
} from 'lucide-react';
import { db } from '../../services/database';
import { analyticsService } from '../../services/analyticsService';
import { useApp } from '../../context/AppContext';
import { getTashkentDateString } from '../../utils/tashkentDate';

export const BusinessAnalyticsDashboard: React.FC = () => {
  const { showToast } = useApp();

  // Period filter states
  const [timeRange, setTimeRange] = useState<string>('30d');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => getTashkentDateString());
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  // Dynamics view mode: daily, weekly, 10-day, monthly, yearly
  const [dynamicsInterval, setDynamicsInterval] = useState<'daily' | 'weekly' | '10d' | 'monthly' | 'yearly'>('daily');
  const [activeChartMetric, setActiveChartMetric] = useState<'all' | 'revenue' | 'cost' | 'profit' | 'orders'>('all');

  // Loading & Data states
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [report, setReport] = useState<any>(null);

  // Active sub-tab for products analysis
  const [productTab, setProductTab] = useState<'top' | 'bottom' | 'profitable' | 'low_stock'>('top');

  // Fetch Report Data
  const loadAnalytics = async () => {
    setIsLoading(true);
    try {
      const data = await analyticsService.fetchComprehensiveReport(
        timeRange,
        timeRange === 'custom' ? customFrom : undefined,
        timeRange === 'custom' ? customTo : undefined
      );
      setReport(data);
    } catch (err: any) {
      console.error('[Analytics] Failed to load:', err);
      showToast('Tahliliy ma’lumotlarni yuklashda xatolik', 'warning');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
    const unsubscribe = db.subscribe(() => {
      loadAnalytics();
    });
    return () => unsubscribe();
  }, [timeRange, customFrom, customTo]);

  // Authenticated CSV export with comprehensive error handling & empty state awareness
  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const result = await analyticsService.exportComprehensiveCsv(
        timeRange,
        timeRange === 'custom' ? customFrom : undefined,
        timeRange === 'custom' ? customTo : undefined
      );

      if (result.success) {
        const isDataEmpty = !report || !report.kpis || report.kpis.totalOrders === 0;
        if (isDataEmpty) {
          showToast('Tanlangan davr uchun ma’lumotlar mavjud emas (bo‘sh hisobot yuklandi)', 'info');
        } else {
          showToast('CSV hisobot muvaffaqiyatli yuklab olindi!', 'success');
        }
      } else {
        if (result.status === 401) {
          showToast('Seansingiz muddati tugagan. Iltimos, qayta kiring.', 'warning');
        } else if (result.status === 403) {
          showToast('CSV eksport qilish uchun sizda ruxsat mavjud emas.', 'warning');
        } else {
          showToast('CSV eksport qilishda vaqtinchalik xatolik yuz berdi. Qaytadan urinib ko‘ring.', 'warning');
        }
      }
    } catch (err: any) {
      console.error('[Analytics] Export CSV error:', err);
      showToast('CSV eksport qilishda vaqtinchalik xatolik yuz berdi. Qaytadan urinib ko‘ring.', 'warning');
    } finally {
      setIsExporting(false);
    }
  };

  const kpis = report?.kpis || {
    grossRevenue: 0,
    productRevenue: 0,
    deliveryRevenue: 0,
    netRevenue: 0,
    totalCogs: 0,
    netProfit: 0,
    profitMarginPercent: 0,
    totalOrders: 0,
    deliveredOrders: 0,
    cancelledOrders: 0,
    cancellationRatePercent: 0,
    averageCheck: 0,
    averageProfitPerOrder: 0,
    totalCustomers: 0,
    newCustomersCount: 0,
    activeCustomersCount: 0,
    repeatCustomersCount: 0,
    repeatPurchaseRatePercent: 0,
  };

  const inv = report?.inventoryHealth || {
    totalStockItems: 0,
    totalInventoryValueRetail: 0,
    totalInventoryValueCost: 0,
    potentialStockProfit: 0,
    outOfStockCount: 0,
    lowStockCount: 0,
  };

  const payments = report?.paymentBreakdown || {
    cash: 0,
    card: 0,
    electronic: 0,
    other: 0,
  };

  const totalPayments = (payments.cash || 0) + (payments.card || 0) + (payments.electronic || 0) + (payments.other || 0);

  const topSelling = report?.topSellingProducts || [];
  const bottomSelling = report?.bottomSellingProducts || [];
  const topProfitable = report?.topProfitableProducts || [];
  const categories = report?.categoryPerformance || [];
  const revenueTrend = report?.charts?.revenueDynamics || [];
  const hourlyData = report?.charts?.hourlySales || [];

  // Aggregated dynamics trend based on selected interval (Kunlik, Haftalik, 10 kunlik, Oylik, Yillik)
  const displayedTrend = useMemo(() => {
    if (!revenueTrend || !revenueTrend.length) return [];
    if (dynamicsInterval === 'daily') {
      return revenueTrend;
    }
    if (dynamicsInterval === 'weekly') {
      const chunkSize = 7;
      const result: any[] = [];
      for (let i = 0; i < revenueTrend.length; i += chunkSize) {
        const slice = revenueTrend.slice(i, i + chunkSize);
        const revenue = slice.reduce((acc: number, item: any) => acc + (item.revenue || 0), 0);
        const cost = slice.reduce((acc: number, item: any) => acc + (item.cost || 0), 0);
        const profit = slice.reduce((acc: number, item: any) => acc + (item.profit || 0), 0);
        const orders = slice.reduce((acc: number, item: any) => acc + (item.orders || 0), 0);
        const firstLabel = slice[0]?.label || '';
        const lastLabel = slice[slice.length - 1]?.label || '';
        const label = slice.length === 1 ? firstLabel : `${firstLabel} - ${lastLabel}`;
        const marginPercent = revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0;
        result.push({
          date: slice[0]?.date || `week-${Math.floor(i / chunkSize) + 1}`,
          label: `${Math.floor(i / chunkSize) + 1}-hafta (${label})`,
          revenue,
          cost,
          profit,
          orders,
          marginPercent,
        });
      }
      return result;
    }
    if (dynamicsInterval === '10d') {
      const chunkSize = 10;
      const result: any[] = [];
      for (let i = 0; i < revenueTrend.length; i += chunkSize) {
        const slice = revenueTrend.slice(i, i + chunkSize);
        const revenue = slice.reduce((acc: number, item: any) => acc + (item.revenue || 0), 0);
        const cost = slice.reduce((acc: number, item: any) => acc + (item.cost || 0), 0);
        const profit = slice.reduce((acc: number, item: any) => acc + (item.profit || 0), 0);
        const orders = slice.reduce((acc: number, item: any) => acc + (item.orders || 0), 0);
        const firstLabel = slice[0]?.label || '';
        const lastLabel = slice[slice.length - 1]?.label || '';
        const label = slice.length === 1 ? firstLabel : `${firstLabel} - ${lastLabel}`;
        const marginPercent = revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0;
        result.push({
          date: slice[0]?.date || `10d-${Math.floor(i / chunkSize) + 1}`,
          label: `${Math.floor(i / chunkSize) + 1}-o‘n kun (${label})`,
          revenue,
          cost,
          profit,
          orders,
          marginPercent,
        });
      }
      return result;
    }
    if (dynamicsInterval === 'monthly') {
      const chunkSize = 30;
      const result: any[] = [];
      for (let i = 0; i < revenueTrend.length; i += chunkSize) {
        const slice = revenueTrend.slice(i, i + chunkSize);
        const revenue = slice.reduce((acc: number, item: any) => acc + (item.revenue || 0), 0);
        const cost = slice.reduce((acc: number, item: any) => acc + (item.cost || 0), 0);
        const profit = slice.reduce((acc: number, item: any) => acc + (item.profit || 0), 0);
        const orders = slice.reduce((acc: number, item: any) => acc + (item.orders || 0), 0);
        const firstLabel = slice[0]?.label || '';
        const lastLabel = slice[slice.length - 1]?.label || '';
        const label = slice.length === 1 ? firstLabel : `${firstLabel} - ${lastLabel}`;
        const marginPercent = revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0;
        result.push({
          date: slice[0]?.date || `month-${Math.floor(i / chunkSize) + 1}`,
          label: `${Math.floor(i / chunkSize) + 1}-oy (${label})`,
          revenue,
          cost,
          profit,
          orders,
          marginPercent,
        });
      }
      return result;
    }
    if (dynamicsInterval === 'yearly') {
      const revenue = revenueTrend.reduce((acc: number, item: any) => acc + (item.revenue || 0), 0);
      const cost = revenueTrend.reduce((acc: number, item: any) => acc + (item.cost || 0), 0);
      const profit = revenueTrend.reduce((acc: number, item: any) => acc + (item.profit || 0), 0);
      const orders = revenueTrend.reduce((acc: number, item: any) => acc + (item.orders || 0), 0);
      const marginPercent = revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0;
      return [
        {
          date: 'yearly-current',
          label: 'Yillik jamlanma',
          revenue,
          cost,
          profit,
          orders,
          marginPercent,
        },
      ];
    }
    return revenueTrend;
  }, [revenueTrend, dynamicsInterval]);

  // Max value calculation for trend chart
  const maxRevenueInTrend = useMemo(() => {
    if (!displayedTrend.length) return 1000;
    if (activeChartMetric === 'orders') {
      return Math.max(...displayedTrend.map((d: any) => d.orders || 0), 10);
    }
    if (activeChartMetric === 'revenue') {
      return Math.max(...displayedTrend.map((d: any) => d.revenue || 0), 1000);
    }
    if (activeChartMetric === 'profit') {
      return Math.max(...displayedTrend.map((d: any) => d.profit || 0), 1000);
    }
    if (activeChartMetric === 'cost') {
      return Math.max(...displayedTrend.map((d: any) => d.cost || 0), 1000);
    }
    return Math.max(...displayedTrend.map((d: any) => Math.max(d.revenue || 0, d.cost || 0, d.profit || 0)), 1000);
  }, [displayedTrend, activeChartMetric]);

  const maxHourlyRevenue = useMemo(() => {
    if (!hourlyData.length) return 100;
    return Math.max(...hourlyData.map((h: any) => h.revenue || 0), 100);
  }, [hourlyData]);

  // Period interval sales averages
  const trendDaysCount = Math.max(1, revenueTrend.length);
  const dailyAverageSales = Math.round((kpis.grossRevenue || 0) / trendDaysCount);
  const weeklyAverageSales = Math.round(dailyAverageSales * 7);
  const tenDaysAverageSales = Math.round(dailyAverageSales * 10);
  const monthlyAverageSales = Math.round(dailyAverageSales * 30);
  const yearlyAverageSales = Math.round(dailyAverageSales * 365);

  return (
    <div className="space-y-6 animate-fade-in text-zinc-900 dark:text-zinc-100">
      {/* 1. Header with Controls & Export */}
      <div className="bg-white dark:bg-zinc-900 p-4 sm:p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-2 bg-gradient-to-tr from-emerald-600 to-teal-500 text-white rounded-2xl shadow-sm shadow-emerald-500/20">
                <BarChart3 className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg sm:text-xl font-black font-heading tracking-tight flex items-center gap-2">
                  📊 Biznes Analitikasi
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Savdo, tushum, foyda, xarajatlar va biznes dinamikasini bir joyda tahlil qilish
                </p>
              </div>
            </div>
          </div>

          {/* Actions & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Export CSV */}
            <button
              type="button"
              id="analytics-export-csv-btn"
              onClick={handleExportCsv}
              disabled={isExporting}
              className={`px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-2xl text-xs font-bold flex items-center gap-2 transition-colors border border-zinc-200/80 dark:border-zinc-700 ${
                isExporting ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title="CSV formatida hisobot yuklab olish"
            >
              <Download className={`w-4 h-4 text-emerald-600 dark:text-emerald-400 ${isExporting ? 'animate-bounce' : ''}`} />
              <span>{isExporting ? '⏳ Eksport qilinmoqda...' : 'CSV Eksport'}</span>
            </button>

            {/* Refresh */}
            <button
              type="button"
              id="analytics-refresh-btn"
              onClick={loadAnalytics}
              disabled={isLoading}
              className="p-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-2xl transition-colors cursor-pointer border border-zinc-200/80 dark:border-zinc-700"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
            </button>
          </div>
        </div>

        {/* Period Selector Tabs */}
        <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
            {[
              { id: 'today', label: 'Bugun' },
              { id: '7d', label: '7 kun' },
              { id: '10d', label: '10 kun' },
              { id: '30d', label: '30 kun' },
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
                  setTimeRange(tab.id);
                  if (tab.id === 'custom') setShowCustomPicker(true);
                  else setShowCustomPicker(false);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  timeRange === tab.id
                    ? 'bg-emerald-600 text-white shadow-xs font-black scale-[1.02]'
                    : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Active Period Label */}
          <div className="text-xs text-zinc-500 font-medium shrink-0 flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Davr: <strong>{report?.periodLabel || 'Tanlangan ko‘rsatkich'}</strong></span>
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {(timeRange === 'custom' || showCustomPicker) && (
          <div className="mt-3 p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 flex flex-wrap items-center gap-3 animate-fade-in">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-zinc-500">Boshlanish:</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-zinc-500">Tugash:</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={loadAnalytics}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl cursor-pointer shadow-xs transition-colors"
            >
              Qo‘llash
            </button>
          </div>
        )}
      </div>

      {/* 2. Primary Financial & Operational KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Umumiy Yalpi Tushum */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Umumiy Tushum</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2 font-mono tracking-tight">
            {kpis.grossRevenue?.toLocaleString()} <span className="text-xs text-zinc-400 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 flex items-center gap-1 text-[11px] font-bold">
            {kpis.grossRevenueChangePercent >= 0 ? (
              <span className="text-emerald-600 dark:text-emerald-400 flex items-center">
                <ArrowUpRight className="w-3.5 h-3.5" /> +{kpis.grossRevenueChangePercent}%
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400 flex items-center">
                <ArrowDownRight className="w-3.5 h-3.5" /> {kpis.grossRevenueChangePercent}%
              </span>
            )}
            <span className="text-zinc-400 font-normal">o‘sish/kamayish</span>
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] text-zinc-500 flex justify-between">
            <span>Mahsulot: {kpis.productRevenue?.toLocaleString()}</span>
            <span>Yetkazish: {kpis.deliveryRevenue?.toLocaleString()}</span>
          </div>
        </div>

        {/* 2. COGS (Tovar Tannarxi) */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Tovar Tannarxi (COGS)</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2 font-mono tracking-tight">
            {kpis.totalCogs?.toLocaleString()} <span className="text-xs text-zinc-400 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
            Tannarx ulushi: <strong className="text-zinc-800 dark:text-zinc-200">{kpis.grossRevenue > 0 ? ((kpis.totalCogs / kpis.grossRevenue) * 100).toFixed(1) : 0}%</strong>
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] text-zinc-400 flex justify-between">
            <span>Kirim qiymati</span>
            <span>{kpis.grossRevenue > 0 ? (100 - (kpis.totalCogs / kpis.grossRevenue) * 100).toFixed(1) : 0}% ustama</span>
          </div>
        </div>

        {/* 3. Yalpi Foyda */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-emerald-500/30 dark:border-emerald-500/20 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400">Yalpi Foyda</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 font-mono tracking-tight">
            +{(kpis.grossProfit || Math.max(0, (kpis.grossRevenue || 0) - (kpis.totalCogs || 0)))?.toLocaleString()} <span className="text-xs text-emerald-500 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] font-black text-emerald-700 dark:text-emerald-300">
            <span>Yalpi marja: {kpis.profitMarginPercent}%</span>
            <span>Tushum - Tannarx</span>
          </div>
          <div className="mt-2 pt-2 border-t border-emerald-100 dark:border-emerald-900/40 text-[10px] text-emerald-600/80 dark:text-emerald-400 flex justify-between">
            <span>Operatsion baza</span>
            <span>Xarajatlardan oldin</span>
          </div>
        </div>

        {/* 4. Biznes Xarajatlari (OPEX) */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-rose-500/20 dark:border-rose-500/20 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-400">Biznes Xarajatlari</span>
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
              <Banknote className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-rose-600 dark:text-rose-400 mt-2 font-mono tracking-tight">
            {(kpis.businessExpenses || 0)?.toLocaleString()} <span className="text-xs text-rose-400 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
            Ijara, elektr, transport, ish haqi, soliq
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] text-zinc-400 flex justify-between">
            <span>Operatsion OPEX</span>
            <span>{kpis.grossRevenue > 0 ? (((kpis.businessExpenses || 0) / kpis.grossRevenue) * 100).toFixed(1) : 0}% ulush</span>
          </div>
        </div>

        {/* 5. Oila / Shaxsiy Xarajatlar */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-purple-500/20 dark:border-purple-500/20 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-700 dark:text-purple-400">Oila / Shaxsiy Xarajatlar</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-purple-600 dark:text-purple-400 mt-2 font-mono tracking-tight">
            {(kpis.personalExpenses || 0)?.toLocaleString()} <span className="text-xs text-purple-400 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
            Oila, ro‘zg‘or va shaxsiy ehtiyojlar
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] text-zinc-400 flex justify-between">
            <span>Shaxsiy yechimlar</span>
            <span>Biznes hisobidan tashqari</span>
          </div>
        </div>

        {/* 6. Sof Foyda */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-teal-500/30 dark:border-teal-500/20 shadow-xs relative overflow-hidden group bg-gradient-to-b from-white to-teal-50/20 dark:from-zinc-900 dark:to-teal-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-teal-800 dark:text-teal-400">Sof Foyda</span>
            <div className="w-8 h-8 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-teal-600 dark:text-teal-400 mt-2 font-mono tracking-tight">
            +{((kpis.netProfit || Math.max(0, ((kpis.grossProfit || (kpis.grossRevenue - kpis.totalCogs)) - (kpis.businessExpenses || 0)))))?.toLocaleString()} <span className="text-xs text-teal-500 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] font-black text-teal-700 dark:text-teal-300">
            <span>Yalpi foyda - Biznes xarajatlari</span>
            <span>Haqiqiy foyda</span>
          </div>
          <div className="mt-2 pt-2 border-t border-teal-100 dark:border-teal-900/40 text-[10px] text-teal-600/80 dark:text-teal-400 flex justify-between">
            <span>Rentabellik</span>
            <span>{kpis.grossRevenue > 0 ? (((kpis.netProfit || 0) / kpis.grossRevenue) * 100).toFixed(1) : 0}% sof marja</span>
          </div>
        </div>

        {/* 7. Cash Flow (Sof Pul Oqimi) */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-sky-500/30 dark:border-sky-500/20 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-800 dark:text-sky-400">Cash Flow (Pul Oqimi)</span>
            <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold">
              <RefreshCw className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-sky-600 dark:text-sky-400 mt-2 font-mono tracking-tight">
            {(kpis.cashFlow !== undefined ? kpis.cashFlow : (kpis.grossRevenue - kpis.totalCogs - (kpis.businessExpenses || 0) - (kpis.personalExpenses || 0)))?.toLocaleString()} <span className="text-xs text-sky-500 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 text-[11px] text-sky-700 dark:text-sky-300 font-bold">
            Tushum - Tannarx - Jami xarajatlar
          </div>
          <div className="mt-2 pt-2 border-t border-sky-100 dark:border-sky-900/40 text-[10px] text-sky-600/80 dark:text-sky-400 flex justify-between">
            <span>Kassa & hisob holati</span>
            <span>{kpis.cashFlow >= 0 ? 'Ijobiy oqim 🟢' : 'Nazorat zarur 🔴'}</span>
          </div>
        </div>

        {/* 8. Orders & Average Check */}
        <div className="p-4 sm:p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400">O‘rtacha Chek (AOV)</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2 font-mono tracking-tight">
            {kpis.averageCheck?.toLocaleString()} <span className="text-xs text-zinc-400 font-sans font-semibold">so‘m</span>
          </p>
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            Jami: <strong className="text-zinc-800 dark:text-zinc-200 font-bold">{kpis.totalOrders} ta buyurtma</strong> ({kpis.deliveredOrders} yetkazildi)
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[10px] text-zinc-400 flex justify-between">
            <span>Bekor qilish: <strong>{kpis.cancellationRatePercent}%</strong></span>
            <span>Foyda/buyurtma: <strong>{kpis.averageProfitPerOrder?.toLocaleString()}</strong></span>
          </div>
        </div>
      </div>

      {/* 4. Customer Cohorts & Inventory Health Dual Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Customer Cohorts Card */}
        <div className="p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                  Mijozlar & Takroriy Xaridlar (Retention)
                </h4>
                <p className="text-xs text-zinc-400">Mijozlar sadoqati va oqimi</p>
              </div>
            </div>
            <span className="text-xs font-black px-2.5 py-1 bg-emerald-500/10 text-emerald-600 rounded-full">
              {kpis.repeatPurchaseRatePercent}% Takroriy
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Jami Mijozlar</span>
              <p className="text-base sm:text-xl font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1">
                {kpis.totalCustomers}
              </p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Faol Xaridor</span>
              <p className="text-base sm:text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                {kpis.activeCustomersCount}
              </p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Doimiy (2+ marta)</span>
              <p className="text-base sm:text-xl font-black text-blue-600 dark:text-blue-400 font-mono mt-1">
                {kpis.repeatCustomersCount}
              </p>
            </div>
          </div>
        </div>

        {/* Inventory Health & Valuation */}
        <div className="p-5 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <Boxes className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                  Ombor Zaxiralari Holati (Stock Valuation)
                </h4>
                <p className="text-xs text-zinc-400">Jami tovarlar qiymati va kam qolganlar</p>
              </div>
            </div>
            {(inv.outOfStockCount > 0 || inv.lowStockCount > 0) && (
              <span className="text-xs font-bold px-2.5 py-1 bg-amber-500/10 text-amber-700 dark:text-amber-400 rounded-full flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {inv.lowStockCount + inv.outOfStockCount} ogohlantirish
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Sotuv Qiymati</span>
              <p className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1 truncate">
                {(inv.totalInventoryValueRetail / 1000000).toFixed(1)} mln
              </p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Tannarx Qiymati</span>
              <p className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 font-mono mt-1 truncate">
                {(inv.totalInventoryValueCost / 1000000).toFixed(1)} mln
              </p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Kutilayotgan Foyda</span>
              <p className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1 truncate">
                +{(inv.potentialStockProfit / 1000000).toFixed(1)} mln
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Revenue & Profit Dynamics Interactive Chart */}
      <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" />
              Savdo Dinamikasi (Tushum, Tannarx va Sof Foyda)
            </h4>
            <p className="text-xs text-zinc-400">Biznes tushumi, tannarxi va sof foyda oqimini bir joyda tahlil qilish</p>
          </div>

          {/* Interval Switcher */}
          <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl text-xs font-bold overflow-x-auto no-scrollbar">
            {[
              { id: 'daily', label: 'Kunlik' },
              { id: 'weekly', label: 'Haftalik' },
              { id: '10d', label: '10 kunlik' },
              { id: 'monthly', label: 'Oylik' },
              { id: 'yearly', label: 'Yillik' },
            ].map((iv) => (
              <button
                key={iv.id}
                type="button"
                onClick={() => setDynamicsInterval(iv.id as any)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  dynamicsInterval === iv.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs font-black'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                {iv.label}
              </button>
            ))}
          </div>
        </div>

        {/* 5-Interval Summary Cards: Kunlik, Haftalik, 10 kunlik, Oylik, Yillik */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800/80">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Kunlik Savdo</span>
            <p className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1">
              {dailyAverageSales.toLocaleString()} <span className="text-[10px] font-normal text-zinc-400">so‘m</span>
            </p>
            <span className="text-[10px] text-emerald-600 font-bold block mt-0.5">O‘rtacha / kun</span>
          </div>

          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800/80">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Haftalik Savdo</span>
            <p className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1">
              {weeklyAverageSales.toLocaleString()} <span className="text-[10px] font-normal text-zinc-400">so‘m</span>
            </p>
            <span className="text-[10px] text-blue-600 font-bold block mt-0.5">7 kunlik ko‘rsatkich</span>
          </div>

          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800/80">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">10 Kunlik Savdo</span>
            <p className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1">
              {tenDaysAverageSales.toLocaleString()} <span className="text-[10px] font-normal text-zinc-400">so‘m</span>
            </p>
            <span className="text-[10px] text-indigo-600 font-bold block mt-0.5">Dekada / 10 kun</span>
          </div>

          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800/80">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Oylik Savdo</span>
            <p className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100 font-mono mt-1">
              {monthlyAverageSales.toLocaleString()} <span className="text-[10px] font-normal text-zinc-400">so‘m</span>
            </p>
            <span className="text-[10px] text-teal-600 font-bold block mt-0.5">30 kunlik hajm</span>
          </div>

          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-100 dark:border-zinc-800/80 col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Yillik Savdo</span>
            <p className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
              {yearlyAverageSales.toLocaleString()} <span className="text-[10px] font-normal text-zinc-400">so‘m</span>
            </p>
            <span className="text-[10px] text-purple-600 font-bold block mt-0.5">Yillik dinamika</span>
          </div>
        </div>

        {/* Metric Selector & Legend */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'all', label: 'Barchasi (3 ustun)' },
              { id: 'revenue', label: 'Tushum' },
              { id: 'profit', label: 'Sof Foyda' },
              { id: 'cost', label: 'Tannarx (COGS)' },
              { id: 'orders', label: 'Buyurtmalar' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveChartMetric(m.id as any)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeChartMetric === m.id
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 font-black shadow-2xs'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs font-bold shrink-0">
            {(activeChartMetric === 'all' || activeChartMetric === 'revenue') && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                <span className="text-zinc-600 dark:text-zinc-400">Tushum</span>
              </div>
            )}
            {(activeChartMetric === 'all' || activeChartMetric === 'cost') && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                <span className="text-zinc-600 dark:text-zinc-400">Tannarx (COGS)</span>
              </div>
            )}
            {(activeChartMetric === 'all' || activeChartMetric === 'profit') && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <span className="text-zinc-600 dark:text-zinc-400">Sof Foyda</span>
              </div>
            )}
            {activeChartMetric === 'orders' && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                <span className="text-zinc-600 dark:text-zinc-400">Buyurtmalar soni</span>
              </div>
            )}
          </div>
        </div>

        {/* Visual Bar Chart */}
        <div className="h-52 sm:h-60 w-full pt-4 flex items-end gap-1.5 sm:gap-2 overflow-x-auto pb-2">
          {displayedTrend.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
              Bu davr uchun dinamika ma’lumotlari topilmadi
            </div>
          ) : (
            displayedTrend.map((d: any, idx: number) => {
              const revHeight = maxRevenueInTrend > 0 ? ((d.revenue || 0) / maxRevenueInTrend) * 100 : 0;
              const costHeight = maxRevenueInTrend > 0 ? ((d.cost || 0) / maxRevenueInTrend) * 100 : 0;
              const profHeight = maxRevenueInTrend > 0 ? ((d.profit || 0) / maxRevenueInTrend) * 100 : 0;
              const ordHeight = maxRevenueInTrend > 0 ? ((d.orders || 0) / maxRevenueInTrend) * 100 : 0;

              return (
                <div
                  key={idx}
                  className="flex-1 min-w-[32px] max-w-[60px] flex flex-col items-center gap-1 h-full justify-end group relative cursor-pointer"
                >
                  {/* Tooltip on hover */}
                  <div className="absolute bottom-full mb-2 hidden group-hover:flex flex-col p-2.5 bg-zinc-900 text-white rounded-xl text-[10px] font-mono shadow-2xl z-20 whitespace-nowrap pointer-events-none border border-zinc-700">
                    <span className="font-bold text-zinc-200 border-b border-zinc-800 pb-1 mb-1">{d.label}</span>
                    <span className="text-blue-400 font-bold">Tushum: {d.revenue?.toLocaleString()} so‘m</span>
                    <span className="text-amber-400 font-bold">Tannarx: {d.cost?.toLocaleString()} so‘m</span>
                    <span className="text-emerald-400 font-black">Sof Foyda: +{d.profit?.toLocaleString()} so‘m</span>
                    <span className="text-purple-300">Buyurtmalar: {d.orders} ta</span>
                    <span className="text-zinc-400 text-[9px] mt-0.5">Marja: {d.marginPercent}%</span>
                  </div>

                  {/* Multi-pillar or single pillar bar */}
                  <div className="w-full flex items-end justify-center gap-0.5 h-40">
                    {activeChartMetric === 'all' && (
                      <>
                        {/* Revenue */}
                        <div
                          style={{ height: `${Math.max(4, revHeight)}%` }}
                          className="w-1/3 bg-blue-500 rounded-t-md opacity-85 group-hover:opacity-100 transition-all"
                        />
                        {/* Cost */}
                        <div
                          style={{ height: `${Math.max(4, costHeight)}%` }}
                          className="w-1/3 bg-amber-500 rounded-t-md opacity-85 group-hover:opacity-100 transition-all"
                        />
                        {/* Profit */}
                        <div
                          style={{ height: `${Math.max(4, profHeight)}%` }}
                          className="w-1/3 bg-emerald-500 rounded-t-md opacity-90 group-hover:opacity-100 transition-all"
                        />
                      </>
                    )}

                    {activeChartMetric === 'revenue' && (
                      <div
                        style={{ height: `${Math.max(4, revHeight)}%` }}
                        className="w-full bg-blue-500 rounded-t-md group-hover:bg-blue-400 transition-all shadow-xs"
                      />
                    )}

                    {activeChartMetric === 'cost' && (
                      <div
                        style={{ height: `${Math.max(4, costHeight)}%` }}
                        className="w-full bg-amber-500 rounded-t-md group-hover:bg-amber-400 transition-all shadow-xs"
                      />
                    )}

                    {activeChartMetric === 'profit' && (
                      <div
                        style={{ height: `${Math.max(4, profHeight)}%` }}
                        className="w-full bg-emerald-500 rounded-t-md group-hover:bg-emerald-400 transition-all shadow-xs"
                      />
                    )}

                    {activeChartMetric === 'orders' && (
                      <div
                        style={{ height: `${Math.max(4, ordHeight)}%` }}
                        className="w-full bg-purple-500 rounded-t-md group-hover:bg-purple-400 transition-all shadow-xs"
                      />
                    )}
                  </div>

                  <span className="text-[9px] text-zinc-400 font-mono truncate w-full text-center">
                    {d.label?.slice(-5)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 6. Hourly Distribution & Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Hourly Distribution (2 cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-500" />
              Soatbay Xaridlar Oqimi (00:00 - 23:00 Tashkent)
            </h4>
            <span className="text-xs text-zinc-400">Tig‘iz vaqtlar (Peak hours)</span>
          </div>

          <div className="h-32 w-full pt-2 flex items-end gap-1">
            {hourlyData.map((h: any) => {
              const barHeight = maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 100 : 0;
              return (
                <div
                  key={h.hour}
                  className="flex-1 flex flex-col items-center gap-1 h-full justify-end group relative"
                >
                  <div className="absolute bottom-full mb-1 hidden group-hover:flex flex-col p-1.5 bg-zinc-900 text-white rounded-lg text-[10px] font-mono shadow-md z-10 whitespace-nowrap pointer-events-none">
                    <span>{h.label}: {h.orders} buyurtma</span>
                    <span className="text-emerald-400">{h.revenue?.toLocaleString()} so‘m</span>
                  </div>
                  <div
                    style={{ height: `${Math.max(4, barHeight)}%` }}
                    className={`w-full rounded-t-sm transition-all ${
                      h.orders > 0
                        ? 'bg-purple-600 dark:bg-purple-500 group-hover:bg-purple-400'
                        : 'bg-zinc-200 dark:bg-zinc-800'
                    }`}
                  />
                  {h.hour % 3 === 0 && (
                    <span className="text-[8px] text-zinc-400 font-mono">{h.hour}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Payment Channels (1 col) */}
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-500" />
              To‘lov Turlari Nisbati
            </h4>
            <span className="text-xs text-zinc-400 font-mono">100%</span>
          </div>

          <div className="space-y-3 pt-1">
            {/* Cash */}
            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                  <Banknote className="w-3.5 h-3.5 text-emerald-500" /> Naqd pul
                </span>
                <span className="font-mono">
                  {payments.cash?.toLocaleString()} so‘m ({totalPayments > 0 ? Math.round((payments.cash / totalPayments) * 100) : 0}%)
                </span>
              </div>
              <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full rounded-full transition-all"
                  style={{ width: `${totalPayments > 0 ? (payments.cash / totalPayments) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Card */}
            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                  <CreditCard className="w-3.5 h-3.5 text-blue-500" /> Plastik karta (Humo/Uzcard)
                </span>
                <span className="font-mono">
                  {payments.card?.toLocaleString()} so‘m ({totalPayments > 0 ? Math.round((payments.card / totalPayments) * 100) : 0}%)
                </span>
              </div>
              <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-blue-500 h-full rounded-full transition-all"
                  style={{ width: `${totalPayments > 0 ? (payments.card / totalPayments) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Electronic */}
            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                  <Smartphone className="w-3.5 h-3.5 text-purple-500" /> Elektron (Payme / Click)
                </span>
                <span className="font-mono">
                  {payments.electronic?.toLocaleString()} so‘m ({totalPayments > 0 ? Math.round((payments.electronic / totalPayments) * 100) : 0}%)
                </span>
              </div>
              <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-purple-500 h-full rounded-full transition-all"
                  style={{ width: `${totalPayments > 0 ? (payments.electronic / totalPayments) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6.5 Filiallar Bo‘yicha Taqqoslash */}
      <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                Filiallar Bo‘yicha Taqqoslash
              </h4>
              <p className="text-xs text-zinc-400">Har bir filial va savdo nuqtasi bo‘yicha tushum va buyurtmalar ulushi</p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-full">
            Filiallar tahlili
          </span>
        </div>

        <div className="pt-1">
          {(() => {
            const branchList = report?.branchComparison && report.branchComparison.length > 0 ? report.branchComparison : [];

            if (branchList.length === 0) {
              return (
                <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
                  Hozircha filiallar bo‘yicha tushum ma’lumotlari shakllanmagan
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {branchList.map((b: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-zinc-800 dark:text-zinc-200 truncate pr-2">
                        {b.name}
                      </span>
                      <span className="text-[11px] font-mono font-black text-indigo-600 dark:text-indigo-400">
                        {b.sharePercent}% ulush
                      </span>
                    </div>
                    <p className="text-base font-black font-mono text-zinc-900 dark:text-zinc-100">
                      {b.revenue?.toLocaleString()} <span className="text-xs text-zinc-400 font-sans font-normal">so‘m</span>
                    </p>
                    <div className="w-full bg-zinc-200 dark:bg-zinc-700 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-indigo-600 h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, b.sharePercent)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-500 pt-1">
                      <span>{b.orders} ta buyurtma</span>
                      <span>O‘rtacha: {b.orders > 0 ? Math.round(b.revenue / b.orders).toLocaleString() : 0} so‘m</span>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>

      {/* 7. Category Breakdown & Product Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Category Performance */}
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-blue-500" />
              Kategoriyalar Rentabelligi & Marjasi
            </h4>
            <span className="text-xs text-zinc-400 font-semibold">{categories.length} ta kategoriya</span>
          </div>

          <div className="space-y-3">
            {categories.length === 0 ? (
              <p className="text-xs text-zinc-400 py-6 text-center">Ushbu davrda kategoriya xaridlari topilmadi</p>
            ) : (
              categories.slice(0, 7).map((cat: any) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-zinc-800 dark:text-zinc-200 truncate pr-2">{cat.name}</span>
                    <span className="font-mono text-zinc-900 dark:text-zinc-100 shrink-0">
                      {cat.revenue?.toLocaleString()} so‘m • <strong className="text-emerald-600 font-black">{cat.marginPercent}%</strong>
                    </span>
                  </div>
                  <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden flex">
                    <div
                      className="bg-gradient-to-r from-blue-500 to-emerald-500 h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          kpis.grossRevenue > 0 ? (cat.revenue / kpis.grossRevenue) * 100 : 0
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Product Rankings with Sub-Tabs */}
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-500" />
              Mahsulotlar Reytingi
            </h4>

            {/* Sub-tab pills */}
            <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setProductTab('top')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  productTab === 'top'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Top Sotuv
              </button>
              <button
                type="button"
                onClick={() => setProductTab('bottom')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  productTab === 'bottom'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Kam Sotilgan
              </button>
              <button
                type="button"
                onClick={() => setProductTab('profitable')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  productTab === 'profitable'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Eng Foydali
              </button>
            </div>
          </div>

          {/* Product Items List */}
          <div className="space-y-2">
            {(() => {
              const list =
                productTab === 'top'
                  ? topSelling
                  : productTab === 'bottom'
                  ? bottomSelling
                  : topProfitable;

              if (list.length === 0) {
                return (
                  <p className="text-xs text-zinc-400 py-6 text-center">Ma’lumot mavjud emas</p>
                );
              }

              return list.slice(0, 6).map((prod: any, idx: number) => (
                <div
                  key={prod.id}
                  className="p-2.5 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl flex items-center justify-between gap-3 text-xs border border-zinc-100 dark:border-zinc-800"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-xl bg-zinc-200 dark:bg-zinc-700 font-black text-[11px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0 font-mono">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {prod.name}
                      </p>
                      <p className="text-[10px] text-zinc-400 font-mono">
                        {prod.unitsSold} ta sotildi • Qoldiq: {prod.currentStock || 0} dona
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-black text-emerald-600 dark:text-emerald-400 font-mono">
                      +{prod.profit?.toLocaleString()} so‘m
                    </p>
                    <span className="text-[10px] font-bold text-zinc-400 font-mono">
                      {prod.marginPercent}% marja
                    </span>
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};
