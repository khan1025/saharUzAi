import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  DollarSign,
  Package,
  Users,
  Percent,
  ShoppingCart,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  Clock,
  Truck,
  Sparkles,
  Bot,
  ArrowRight,
  Gift,
  Building2,
  Lock,
  Smartphone,
  ExternalLink,
  Crown,
  Bell,
  LogOut,
  QrCode,
  Sun,
  Flame,
  Check,
  FileText,
  Activity,
  Layers,
  BarChart3,
  CreditCard,
  Copy,
  SlidersHorizontal,
  Store,
  Image as ImageIcon,
  Settings,
  X,
} from 'lucide-react';
import { AdminUser } from '../../../types';
import { db } from '../../../services/database';
import { quickAccessService } from '../../../services/quickAccessService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { appNotificationService } from '../../../services/appNotificationService';

interface MasterAdminViewProps {
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  stats: any;
  unreadNotificationsCount?: number;
  onNavigateModule: (mod: string) => void;
  onOpenAiWithPrompt?: (prompt: string) => void;
  onLogout: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  canAccessModule?: (modId: string) => boolean;
}

export const MasterAdminView: React.FC<MasterAdminViewProps> = ({
  adminUser,
  isSuperAdmin,
  stats,
  unreadNotificationsCount: propUnreadCount,
  onNavigateModule,
  onOpenAiWithPrompt,
  onLogout,
  showToast,
  canAccessModule,
}) => {
  const [selectedDate, setSelectedDate] = useState('Bugun (Toshkent)');
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [isAllQuickAccessOpen, setIsAllQuickAccessOpen] = useState(false);

  // Dynamic live notifications count
  const [unreadCount, setUnreadCount] = useState<number>(() => {
    return propUnreadCount !== undefined ? propUnreadCount : appNotificationService.getAdminCounts().unreadCount;
  });

  useEffect(() => {
    if (propUnreadCount !== undefined) {
      setUnreadCount(propUnreadCount);
    }
  }, [propUnreadCount]);

  useEffect(() => {
    const sync = (e?: any) => {
      if (e?.detail?.unreadCount !== undefined) {
        setUnreadCount(Number(e.detail.unreadCount) || 0);
      } else {
        setUnreadCount(appNotificationService.getAdminCounts().unreadCount);
      }
    };
    const unsub = appNotificationService.subscribe(sync);
    window.addEventListener('sahar:notifications-updated', sync);
    return () => {
      unsub();
      window.removeEventListener('sahar:notifications-updated', sync);
    };
  }, []);

  // Dynamic live stats & date filter
  const [liveStats, setLiveStats] = useState<any>(stats || null);
  const [dateFilterKey, setDateFilterKey] = useState<string>('today');
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stats && dateFilterKey === 'today') {
      setLiveStats(stats);
    }
  }, [stats, dateFilterKey]);

  useEffect(() => {
    const refreshActivePeriod = async () => {
      try {
        const refreshed = await quickAccessService.getStats({ period: dateFilterKey });
        if (refreshed) {
          setLiveStats(refreshed);
        }
      } catch {}
    };
    window.addEventListener('sahar:order-created', refreshActivePeriod);
    window.addEventListener('sahar:order-status-changed', refreshActivePeriod);
    window.addEventListener('sahar:orders-updated', refreshActivePeriod);
    return () => {
      window.removeEventListener('sahar:order-created', refreshActivePeriod);
      window.removeEventListener('sahar:order-status-changed', refreshActivePeriod);
      window.removeEventListener('sahar:orders-updated', refreshActivePeriod);
    };
  }, [dateFilterKey]);

  // Close date menu on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setIsDateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectDate = async (key: string, label: string) => {
    setDateFilterKey(key);
    setSelectedDate(label);
    setIsDateMenuOpen(false);

    try {
      let queryParam: string | { period: string } | { date: string } = { period: 'today' };
      if (key === 'yesterday') {
        queryParam = { period: 'yesterday' };
      } else if (key === 'last7') {
        queryParam = { period: 'last7' };
      } else if (key === 'this_month') {
        queryParam = { period: 'this_month' };
      } else if (key === 'today') {
        queryParam = { period: 'today' };
      }
      const refreshed = await quickAccessService.getStats(queryParam);
      if (refreshed) {
        setLiveStats(refreshed);
        showToast?.(`Statistika yangilandi: ${label}`, 'info');
      }
    } catch (e) {
      console.warn('Error loading filtered stats:', e);
    }
  };

  const currentStats = liveStats || stats;

  // Format currency
  const formatSum = (val: number) => {
    return new Intl.NumberFormat('uz-UZ').format(val) + ' so‘m';
  };

  // Live metrics from database/API (Strict Single Source of Truth, no estimations)
  const totalSalesVal = currentStats?.todaySalesTotal ?? 0;
  const totalOrdersVal = currentStats?.todayOrdersCount ?? 0;
  const totalCustomersVal = currentStats?.todayCustomersCount ?? 0;
  const estimatedProfitVal = currentStats?.todayProfitAmount ?? 0;
  const soldItemsCountVal = currentStats?.todaySoldItemsCount ?? currentStats?.todayItemsSoldCount ?? currentStats?.soldItemsCount ?? 0;
  const avgCheckVal = currentStats?.averageCheck ?? 0;

  // Total counts across all database entities for Quick Access cards
  const totalProductsCount = currentStats?.totalProductsCount ?? 0;
  const totalCustomersCount = currentStats?.totalCustomersCount ?? 0;
  const totalAdminsCount = currentStats?.totalAdminsCount ?? 0;
  const totalAlertsCount = currentStats?.totalAlertsCount ?? 0;
  const lowStockCount = currentStats?.lowStockCount ?? currentStats?.alerts?.lowStockCount ?? 0;
  const outOfStockCount = currentStats?.outOfStockCount ?? 0;
  const expiringSoonCount = currentStats?.expiringSoonCount ?? currentStats?.alerts?.expiringSoonCount ?? 0;
  const pendingOrdersCount = currentStats?.orderStatusCounts?.pending ?? currentStats?.newOrdersCount ?? currentStats?.pendingOrdersCount ?? 0;

  // Growth / Decline percentages (strictly real, null when no previous comparison baseline)
  const salesChange = currentStats?.salesChangePercent ?? null;
  const ordersChange = currentStats?.ordersChangePercent ?? null;
  const customersChange = currentStats?.customersChangePercent ?? null;
  const profitChange = currentStats?.profitChangePercent ?? null;
  const soldItemsChange = currentStats?.soldItemsChangePercent ?? null;
  const avgCheckChange = currentStats?.averageCheckChangePercent ?? null;

  // Neutral or directional indicator badge without hardcoded fake percentages
  const renderChangeBadge = (change: number | null | undefined) => {
    if (change === null || change === undefined) {
      return (
        <span className="px-1.5 py-0.2 rounded-full text-[9px] sm:text-[10px] font-medium text-slate-400 bg-slate-200/50 shrink-0">
          —
        </span>
      );
    }
    return (
      <span
        className={`px-1.5 py-0.2 rounded-full text-[9px] sm:text-[10px] font-black shrink-0 ${
          change >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
        }`}
      >
        {change >= 0 ? '↑' : '↓'}{Math.abs(change)}%
      </span>
    );
  };

  // Today tasks check state
  const [tasks, setTasks] = useState([
    { id: 1, text: `${totalOrdersVal > 0 ? totalOrdersVal : 1} ta buyurtmani tasdiqlash`, done: false, targetMod: 'orders' },
    { id: 2, text: `${lowStockCount > 0 ? lowStockCount : 1} ta mahsulot qoldig‘ini tekshirish`, done: false, targetMod: 'inventory' },
    { id: 3, text: 'Mahsulot rasmlari va narxlarini tekshirish', done: false, targetMod: 'products' },
    ...(isSuperAdmin ? [{ id: 4, text: `${totalAdminsCount} ta admin akkauntini ko‘rib chiqish`, done: false, targetMod: 'admins' }] : []),
    { id: 5, text: 'Kassa hisobini tekshirish', done: false, targetMod: 'daily_cash' },
  ]);

  const toggleTask = (id: number) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  };

  const copyAdminId = () => {
    const tgId = adminUser?.telegram_id;
    if (!tgId) return;
    navigator.clipboard?.writeText(String(tgId));
    setCopiedId(true);
    showToast(`Telegram ID nusxalandi: ${tgId}`, 'success');
    setTimeout(() => setCopiedId(false), 2000);
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1400px] mx-auto pb-12 font-sans">
      {/* ======================================================== */}
      {/* 1. SUPER ADMIN IDENTITY CARD (DARK NAVY #10182B)          */}
      {/* ======================================================== */}
      <div className="bg-[#10182B] text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-slate-800/80">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Identity info */}
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            {/* Gold Crown Avatar */}
            <div className="relative shrink-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 p-0.5 shadow-md flex items-center justify-center">
                <div className="w-full h-full rounded-full bg-[#10182B] flex items-center justify-center">
                  <Crown className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400 fill-amber-400/20" />
                </div>
              </div>
              <span className="absolute bottom-0 right-0 w-4 h-4 bg-emerald-500 border-2 border-[#10182B] rounded-full" />
            </div>

            {/* Title & Metadata */}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black font-heading tracking-wide text-white">
                  SAHAR.UZ
                </h1>
                {/* Verified badge */}
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-500 text-white shadow-xs" title="Tasdiqlangan">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                {/* Role badge */}
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-stone-950 font-black text-[11px] tracking-wide shadow-xs uppercase">
                  {isSuperAdmin ? 'Super Admin' : 'Administrator'}
                </span>
                {/* ID badge */}
                {adminUser?.telegram_id && (
                  <button
                    type="button"
                    onClick={copyAdminId}
                    className="px-2.5 py-0.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 text-slate-300 font-mono text-[11px] border border-slate-700/60 flex items-center gap-1 transition-all cursor-pointer"
                    title="Telegram ID nusxalash"
                  >
                    <span>ID: {adminUser.telegram_id}</span>
                    <Copy className="w-3 h-3 text-slate-400" />
                  </button>
                )}
              </div>

              {/* Subtitle row */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                <span className="font-semibold text-white flex items-center gap-1">
                  👑 {adminUser?.name || (isSuperAdmin ? 'Super Admin' : 'Administrator')}
                </span>
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  Onlayn
                </span>
                <span className="text-slate-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Oxirgi kirish: Bugun 09:39
                </span>
                <span className="text-slate-400 hidden sm:flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5" /> iPhone 16
                </span>
              </div>
            </div>
          </div>

          {/* Right Action Icons */}
          <div className="flex items-center gap-2 self-end md:self-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigateModule('notifications')}
              className="relative p-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-all cursor-pointer shadow-xs"
              title="Bildirishnomalar"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-red-600 text-white rounded-full text-[9px] font-black flex items-center justify-center shadow-xs">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="p-2.5 rounded-xl bg-slate-800/90 hover:bg-red-950/40 text-slate-300 hover:text-red-400 border border-slate-700/60 hover:border-red-900/60 transition-all cursor-pointer shadow-xs"
              title="Chiqish"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3 Bottom Tabs */}
        <div className="mt-4 pt-3.5 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            className="px-4 py-2 rounded-xl bg-[#E51F2B] text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <span>🏠</span>
            <span>Boshqaruv paneli</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('profile')}
            className="px-3.5 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span>👤</span>
            <span>Profil</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('security')}
            className="px-3.5 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span>🔒</span>
            <span>Xavfsizlik</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. SECONDARY FULL-WIDTH SEARCH INPUT                      */}
      {/* ======================================================== */}
      <div className="relative flex items-center bg-white rounded-2xl border border-slate-200/90 px-4 py-3 shadow-xs focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100 transition-all">
        <Search className="w-5 h-5 text-slate-400 shrink-0 mr-3" />
        <input
          type="text"
          value={dashboardSearch}
          onChange={(e) => setDashboardSearch(e.target.value)}
          placeholder="SAHAR.UZ bo'yicha qidirish..."
          className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        <div className="shrink-0 flex items-center gap-2 text-slate-400 pl-2">
          <kbd className="hidden sm:inline-block px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-mono font-bold text-slate-500">
            ⌨
          </kbd>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. SECTION: BUGUNGI BIZNES HOLATI                         */}
      {/* ======================================================== */}
      <div className="space-y-3">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs" />
            <h2 className="text-sm sm:text-base font-black font-heading tracking-tight text-slate-900 uppercase">
              Bugungi Biznes Holati
            </h2>
          </div>
          {/* Date Selector with interactive dropdown */}
          <div className="relative" ref={dateMenuRef}>
            <button
              type="button"
              onClick={() => setIsDateMenuOpen((prev) => !prev)}
              className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 shadow-2xs transition-all cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{selectedDate}</span>
              <ChevronDown className={`w-3 h-3 text-slate-400 ml-1 transition-transform ${isDateMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isDateMenuOpen && (
              <div className="absolute right-0 mt-1 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-30 animate-in fade-in zoom-in-95 duration-100">
                {[
                  { key: 'today', label: 'Bugun (Toshkent)' },
                  { key: 'yesterday', label: 'Kecha' },
                  { key: 'last7', label: 'Oxirgi 7 kun' },
                  { key: 'this_month', label: 'Joriy oy' },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectDate(item.key, item.label)}
                    className={`w-full text-left px-3 py-1.5 text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                      dateFilterKey === item.key
                        ? 'bg-red-50 text-[#E51F2B]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{item.label}</span>
                    {dateFilterKey === item.key && <Check className="w-3.5 h-3.5 text-[#E51F2B]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* COMPACT 3 + 2 + 1 KPI CARDS LAYOUT                       */}
        {/* ======================================================== */}
        <div className="space-y-2 sm:space-y-2.5">
          {/* Row 1 — 3 ta ixcham karta */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            {/* Card 1: Jami savdo (#E6F9F0 Pastel Green) */}
            <div
              onClick={() => onNavigateModule('analytics')}
              className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#E6F9F0] border border-emerald-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/20 text-emerald-600 flex items-center justify-center shrink-0">
                    <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 truncate">
                    Jami savdo
                  </span>
                </div>
                {renderChangeBadge(salesChange)}
              </div>
              <div>
                <div className="text-xs sm:text-sm md:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight truncate">
                  {formatSum(totalSalesVal)}
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 truncate mt-0.5">
                  Do‘kon + Onlayn
                </div>
              </div>
            </div>

            {/* Card 2: Buyurtmalar (#EBF2FE Pastel Blue) */}
            <div
              onClick={() => onNavigateModule('orders')}
              className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#EBF2FE] border border-blue-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-blue-500/15 border border-blue-500/20 text-blue-600 flex items-center justify-center shrink-0">
                    <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 truncate">
                    Buyurtmalar
                  </span>
                </div>
                {renderChangeBadge(ordersChange)}
              </div>
              <div>
                <div className="text-xs sm:text-sm md:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight truncate">
                  {totalOrdersVal} ta
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 truncate mt-0.5">
                  Bugun qabul qilingan
                </div>
              </div>
            </div>

            {/* Card 3: Bugungi xaridorlar (#FEF7EC Pastel Yellow/Amber) */}
            <div
              onClick={() => onNavigateModule('customers')}
              className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#FEF7EC] border border-amber-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-500/15 border border-amber-500/20 text-amber-600 flex items-center justify-center shrink-0">
                    <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 truncate" title="Bugungi faol xaridorlar">
                    Bugungi xaridorlar
                  </span>
                </div>
                {renderChangeBadge(customersChange)}
              </div>
              <div>
                <div className="text-xs sm:text-sm md:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight truncate">
                  {totalCustomersVal} nafar
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 truncate mt-0.5">
                  Bugun xarid qilganlar
                </div>
              </div>
            </div>
          </div>

          {/* Row 2 — 2 ta ixcham karta */}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
            {/* Card 4: Foyda (#F5EDFC Pastel Purple) */}
            <div
              onClick={() => onNavigateModule('finance')}
              className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#F5EDFC] border border-purple-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-purple-500/15 border border-purple-500/20 text-purple-600 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 truncate">
                    Foyda
                  </span>
                </div>
                {renderChangeBadge(profitChange)}
              </div>
              <div>
                <div className="text-xs sm:text-sm md:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight truncate">
                  {formatSum(estimatedProfitVal)}
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 truncate mt-0.5">
                  Sof foyda
                </div>
              </div>
            </div>

            {/* Card 5: Sotilgan tovarlar (#FDEEF2 Pastel Pink/Rose) */}
            <div
              onClick={() => onNavigateModule('products')}
              className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#FDEEF2] border border-rose-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-rose-500/15 border border-rose-500/20 text-rose-600 flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 truncate">
                    Sotilgan tovarlar
                  </span>
                </div>
                {renderChangeBadge(soldItemsChange)}
              </div>
              <div>
                <div className="text-xs sm:text-sm md:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight truncate">
                  {soldItemsCountVal} dona
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 truncate mt-0.5">
                  Jami sotuv hajmi
                </div>
              </div>
            </div>
          </div>

          {/* Row 3 — 1 ta kengaytirilgan karta (O‘rtacha chek) */}
          <div
            onClick={() => onNavigateModule('pos_receipts')}
            className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-[#E6FAF9] border border-teal-200/70 shadow-2xs hover:shadow-md transition-all cursor-pointer flex items-center justify-between gap-3 group"
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-teal-500/15 border border-teal-500/20 text-teal-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>O‘rtacha chek</span>
                  <span className="text-[10px] text-slate-500 font-normal hidden md:inline">
                    (Bitta xarid uchun o‘rtacha tushum)
                  </span>
                </div>
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-500">
                  1 ta buyurtma / kassa cheki uchun
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-xs sm:text-base lg:text-lg font-black font-heading text-slate-900 tracking-tight text-right">
                {formatSum(avgCheckVal)}
              </div>
              {renderChangeBadge(avgCheckChange)}
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 4. SECTION: TEZKOR AMALLAR (QUICK ACCESS)                */}
      {/* ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm">⊞</span>
            <h2 className="text-xs sm:text-sm font-black font-heading tracking-tight text-slate-900 uppercase">
              Tezkor Amallar (Quick Access)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsAllQuickAccessOpen(true)}
            className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer min-h-[36px] px-2 rounded-lg hover:bg-blue-50 transition-colors"
          >
            <span>Barchasini ko‘rish</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Squircle Cards Grid (4 cols on desktop, 2 on mobile) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {/* 0. Filiallar (First Quick Access Card) */}
          {(() => {
            const normRole = String(adminUser?.role || '').toLowerCase().trim();
            const perms = Array.isArray(adminUser?.permissions) ? adminUser.permissions : [];
            const isCashierOrCourier = normRole === 'cashier' || normRole === 'kassir' || normRole === 'courier';
            const canAccessBranches =
              isSuperAdmin ||
              (!isCashierOrCourier &&
                (normRole === 'branch_manager' ||
                  normRole === 'manager' ||
                  perms.includes('*') ||
                  perms.length === 0 ||
                  perms.some((p) => {
                    const key = String(p);
                    return (
                      key.startsWith('branches.') ||
                      key.startsWith('locations.') ||
                      key.startsWith('delivery.') ||
                      key === 'orders.manage'
                    );
                  })));
            if (!canAccessBranches) return null;
            return (
              <div
                data-quick-access="filiallar"
                onClick={() => onNavigateModule('branches')}
                className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-red-400 hover:shadow-md shadow-2xs transition-all cursor-pointer relative group flex items-center gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-red-600 truncate">
                      Filiallar
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium truncate">
                    Filiallar boshqaruvi
                  </p>
                </div>
              </div>
            );
          })()}

          {/* 1. Buyurtmalar */}
          <div
            onClick={() => onNavigateModule('orders')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-red-400 hover:shadow-md shadow-2xs transition-all cursor-pointer relative group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-red-600 truncate">
                  Buyurtmalar
                </span>
                {totalOrdersVal > 0 && (
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                    {totalOrdersVal}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-medium truncate">{totalOrdersVal} ta</p>
            </div>
          </div>

          {/* 2. Kunlik hisobot */}
          <div
            onClick={() => onNavigateModule('daily_cash')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-emerald-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-emerald-600 truncate block">
                Kunlik hisobot
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">Bugungi kirim/chiqim</p>
            </div>
          </div>

          {/* 3. Kassa & Keshbek */}
          <div
            onClick={() => onNavigateModule('pos_workstation')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-amber-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-amber-600 truncate block">
                Kassa & Keshbek
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">Offline POS</p>
            </div>
          </div>

          {/* 4. Tovar kirimi */}
          <div
            onClick={() => onNavigateModule('smart_receiving')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-purple-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-purple-600 truncate block">
                Tovar kirimi
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">3 xil usul</p>
            </div>
          </div>

          {/* 5. Mahsulotlar */}
          <div
            onClick={() => onNavigateModule('products')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-amber-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-amber-600 truncate">
                  Mahsulotlar
                </span>
                {outOfStockCount > 0 && (
                  <span
                    title={`${outOfStockCount} ta mahsulot qoldig‘i 0`}
                    className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shrink-0"
                  >
                    {outOfStockCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {new Intl.NumberFormat('uz-UZ').format(totalProductsCount)} ta
              </p>
            </div>
          </div>

          {/* 6. Statistika */}
          <div
            onClick={() => onNavigateModule('analytics')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 truncate block">
                Statistika
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">TOP mahsulotlar</p>
            </div>
          </div>

          {/* 7. SAHAR AI (Featured Purple Card) */}
          <div
            onClick={() => onNavigateModule('sahar_ai')}
            className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md hover:shadow-lg transition-all cursor-pointer group flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 text-white flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-black truncate block">
                  SAHAR AI
                </span>
                <p className="text-[10px] text-purple-200 font-medium truncate">Universal Yordamchi</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/80 group-hover:translate-x-0.5 transition-transform shrink-0" />
          </div>

          {/* 8. Mijozlar bazasi */}
          <div
            onClick={() => onNavigateModule('customers')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-emerald-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-emerald-600 truncate block">
                Mijozlar bazasi
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {totalCustomersCount} nafar faol
              </p>
            </div>
          </div>

          {/* 9. Adminlar */}
          <div
            onClick={() => onNavigateModule('admins')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-red-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-red-600 truncate block">
                Adminlar
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">{totalAdminsCount} ta</p>
            </div>
          </div>

          {/* 10. Alertlar */}
          <div
            onClick={() => onNavigateModule('alerts')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-red-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                totalAlertsCount > 0 ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-red-600 truncate">
                  Alertlar
                </span>
                {totalAlertsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                    {totalAlertsCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {totalAlertsCount > 0 ? `${totalAlertsCount} ta faol` : '0 ta'}
              </p>
            </div>
          </div>

          {/* 11. Yetkazib berish */}
          <div
            onClick={() => onNavigateModule('delivery')}
            className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-md shadow-2xs transition-all cursor-pointer group flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 truncate block">
                Yetkazib berish
              </span>
              <p className="text-[11px] text-slate-500 font-medium truncate">Faol</p>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 5. SECTION: SAHAR AI BANNER                              */}
      {/* ======================================================== */}
      <div className="p-4 sm:p-6 rounded-2xl bg-gradient-to-r from-purple-50/80 via-indigo-50/60 to-purple-50/80 border border-purple-200/80 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            {/* Robot Mascot Icon */}
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 text-white flex items-center justify-center shadow-md shrink-0">
              <Bot className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black font-heading text-slate-900">
                  SAHAR AI
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-black uppercase tracking-wider">
                  Universal Business Assistant
                </span>
              </div>
              <p className="text-xs text-slate-600 max-w-xl">
                Savdo, mahsulotlar, qoldiqlar, mijozlar va barcha biznes jarayonlari bo‘yicha yordamchingiz.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateModule('sahar_ai')}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 self-start md:self-center"
          >
            <span>AI bilan suhbat</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Quick Action Chips */}
        <div className="mt-4 pt-3.5 border-t border-purple-100 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAiWithPrompt?.('Bugungi savdoni tahlil qil')}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-purple-200/60 text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
            <span>Bugungi savdoni tahlil qil</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAiWithPrompt?.('Qaysi mahsulot kam?')}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-purple-200/60 text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-blue-600" />
            <span>Qaysi mahsulot kam?</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAiWithPrompt?.('Foydani hisobla')}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-purple-200/60 text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Foydani hisobla</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAiWithPrompt?.('TOP mahsulotlar ro‘yxati')}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-purple-200/60 text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-purple-600" />
            <span>TOP mahsulotlar</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 6. DUAL GRID ROW 1: E’TIBOR TALAB QILINADIGANLAR & BUGUNGI ISHLAR */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: E’tibor talab qilinadiganlar */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-xs sm:text-sm font-black font-heading text-slate-900 uppercase">
                E’tibor talab qilinadiganlar
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('alerts')}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 cursor-pointer"
            >
              <span>Barchasi</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {/* Item 1 */}
            <div
              onClick={() => onNavigateModule('inventory')}
              className="p-3 rounded-xl bg-red-50/60 border border-red-100 hover:bg-red-50 transition-all cursor-pointer flex items-center justify-between gap-3 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-red-500/15 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 group-hover:text-red-600 truncate">
                    {outOfStockCount > 0
                      ? `${outOfStockCount} ta mahsulot omborda tugagan`
                      : lowStockCount > 0
                      ? `${lowStockCount} ta mahsulot kam qolgan`
                      : 'Ombor qoldiqlari yetarli'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {outOfStockCount > 0
                      ? 'Zudlik bilan to‘ldiring'
                      : lowStockCount > 0
                      ? 'Qoldiqlarni to‘ldirish tavsiya etiladi'
                      : 'Zaxira me’yorda'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>

            {/* Item 2 */}
            <div
              onClick={() => onNavigateModule('alerts')}
              className="p-3 rounded-xl bg-amber-50/60 border border-amber-100 hover:bg-amber-50 transition-all cursor-pointer flex items-center justify-between gap-3 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 group-hover:text-amber-600 truncate">
                    {expiringSoonCount > 0 ? `${expiringSoonCount} ta mahsulot muddati yaqin` : 'Muddati o‘tuvchi tovarlar yo‘q'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {expiringSoonCount > 0 ? '30 kundan kam qoldi' : 'Barcha partiyalar me’yorda'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>

            {/* Item 3 */}
            <div
              onClick={() => onNavigateModule('orders')}
              className="p-3 rounded-xl bg-blue-50/60 border border-blue-100 hover:bg-blue-50 transition-all cursor-pointer flex items-center justify-between gap-3 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-600 flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-600 truncate">
                    {pendingOrdersCount > 0 ? `${pendingOrdersCount} ta yangi buyurtma kutilmoqda` : 'Yangi buyurtmalar mavjud emas'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {pendingOrdersCount > 0 ? 'Tasdiqlash kerak' : 'Barchasi ko‘rib chiqilgan'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>
          </div>
        </div>

        {/* Right: Bugungi ishlar (Interactive Checklist) */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs sm:text-sm font-black font-heading text-slate-900 uppercase">
                Bugungi ishlar
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">
                {tasks.filter((t) => !t.done).length}
              </span>
              <button
                type="button"
                onClick={() => onNavigateModule('orders')}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 cursor-pointer"
              >
                <span>Barchasi</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-all"
              >
                <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={task.done}
                    onChange={() => toggleTask(task.id)}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-slate-300 cursor-pointer"
                  />
                  <span
                    className={`text-xs font-semibold truncate ${
                      task.done ? 'line-through text-slate-400' : 'text-slate-800'
                    }`}
                  >
                    {task.text}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => onNavigateModule(task.targetMod)}
                  className="text-[11px] font-bold text-slate-400 hover:text-red-600 px-2 py-0.5 rounded cursor-pointer shrink-0"
                >
                  Ochish →
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 7. DUAL GRID ROW 2: SO‘NGGI FAOLIYAT & XAVFSIZLIK VA SESSIYA */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: So‘nggi faoliyat */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-600" />
              <h3 className="text-xs sm:text-sm font-black font-heading text-slate-900 uppercase">
                So‘nggi faoliyat
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('audit')}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 cursor-pointer"
            >
              <span>Barchasi</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-mono text-slate-400 text-[11px]">10:01</span>
                <span className="font-medium">Mahsulot qo‘shildi</span>
              </div>
              <span className="font-bold text-slate-900">Bounty 57g</span>
            </div>

            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                <span className="font-mono text-slate-400 text-[11px]">09:54</span>
                <span className="font-medium">Buyurtma #1042 tasdiqlandi</span>
              </div>
              <span className="font-bold text-slate-900">49 000 so‘m</span>
            </div>

            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" />
                <span className="font-mono text-slate-400 text-[11px]">09:42</span>
                <span className="font-medium">Narx o‘zgartirildi</span>
              </div>
              <span className="font-bold text-slate-900">Snikers 50g</span>
            </div>

            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                <span className="font-mono text-slate-400 text-[11px]">09:31</span>
                <span className="font-medium">Admin qo‘shildi</span>
              </div>
              <span className="font-bold text-slate-900">N. Aliyev</span>
            </div>

            <div className="flex items-center justify-between py-1.5">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                <span className="font-mono text-slate-400 text-[11px]">09:20</span>
                <span className="font-medium">Kassa savdosi kiritildi</span>
              </div>
              <span className="font-bold text-slate-900">125 000 so‘m</span>
            </div>
          </div>
        </div>

        {/* Right: Xavfsizlik va sessiya */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-600" />
              <h3 className="text-xs sm:text-sm font-black font-heading text-slate-900 uppercase">
                Xavfsizlik va sessiya
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('security')}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 cursor-pointer"
            >
              <span>Sozlamalar</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Telegram autentifikatsiya</span>
              </div>
              <span className="font-bold text-emerald-600">Faol</span>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Sessiya</span>
              </div>
              <span className="font-bold text-emerald-600">Himoyalangan</span>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Oxirgi kirish</span>
              </div>
              <span className="font-semibold text-slate-600">Bugun 09:39</span>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Qurilma</span>
              </div>
              <span className="font-semibold text-slate-600">iPhone 16</span>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Faol adminlar</span>
              </div>
              <span className="font-bold text-slate-900">{totalAdminsCount} ta</span>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Faol sessiyalar</span>
              </div>
              <span className="font-bold text-slate-900">1 ta</span>
            </div>

            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Audit log</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateModule('audit')}
                className="font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Ko‘rish →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* All Quick Access Modules Modal (RBAC-filtered) */}
      {isAllQuickAccessOpen && (() => {
        const allQuickAccessItems = [
          { id: 'branches', title: 'Filiallar', subtitle: 'Filiallar boshqaruvi', icon: Store, color: 'bg-indigo-50 text-indigo-600' },
          { id: 'orders', title: 'Buyurtmalar', subtitle: `${totalOrdersVal} ta buyurtma`, icon: Package, color: 'bg-red-50 text-red-600', badge: totalOrdersVal > 0 ? totalOrdersVal : undefined },
          { id: 'daily_cash', title: 'Kunlik hisobot', subtitle: 'Bugungi kirim/chiqim', icon: Gift, color: 'bg-emerald-50 text-emerald-600' },
          { id: 'cashback_pos', title: 'Kassa va Cashback', subtitle: 'POS va sodiqlik', icon: CreditCard, color: 'bg-amber-50 text-amber-600' },
          { id: 'smart_receiving', title: 'Tovar kirimi', subtitle: 'Ombor va kirim', icon: QrCode, color: 'bg-purple-50 text-purple-600' },
          { id: 'products', title: 'Mahsulotlar', subtitle: `${new Intl.NumberFormat('uz-UZ').format(totalProductsCount)} ta`, icon: ShoppingCart, color: 'bg-amber-50 text-amber-600', badge: outOfStockCount > 0 ? outOfStockCount : undefined },
          { id: 'analytics', title: 'Statistika', subtitle: 'TOP mahsulotlar va tahlil', icon: BarChart3, color: 'bg-blue-50 text-blue-600' },
          { id: 'customers', title: 'Mijozlar bazasi', subtitle: `${totalCustomersCount} nafar faol`, icon: Users, color: 'bg-emerald-50 text-emerald-600' },
          { id: 'admins', title: 'Adminlar', subtitle: `${totalAdminsCount} ta admin`, icon: Crown, color: 'bg-red-50 text-red-600' },
          { id: 'alerts', title: 'Alertlar', subtitle: totalAlertsCount > 0 ? `${totalAlertsCount} ta faol` : 'Faol alert yo‘q', icon: AlertTriangle, color: totalAlertsCount > 0 ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600', badge: totalAlertsCount > 0 ? totalAlertsCount : undefined },
          { id: 'delivery', title: 'Yetkazib berish', subtitle: 'Kuryer va zonalar', icon: Truck, color: 'bg-blue-50 text-blue-600' },
          { id: 'banners', title: 'Bannerlar va reklamalar', subtitle: 'Marketing slider', icon: ImageIcon, color: 'bg-pink-50 text-pink-600' },
          { id: 'settings', title: 'Tizim boshqaruvi', subtitle: 'Tizim sozlamalari', icon: Settings, color: 'bg-slate-100 text-slate-700' },
        ];

        const fallbackCanAccess = (modId: string) => {
          if (isSuperAdmin) return true;
          const normRole = String(adminUser?.role || '').toLowerCase().trim();
          const perms = Array.isArray(adminUser?.permissions) ? adminUser.permissions : [];
          if (perms.includes('*')) return true;
          if (modId === 'admins') return perms.some((p) => String(p).startsWith('admins.'));
          if (modId === 'settings') return perms.some((p) => String(p).startsWith('settings.'));
          if (modId === 'banners') return ['admin', 'branch_manager', 'manager'].includes(normRole) || perms.some((p) => String(p).startsWith('banners.') || String(p).startsWith('marketing.'));
          return normRole !== 'cashier' && normRole !== 'courier';
        };

        const visibleItems = allQuickAccessItems.filter((item) =>
          canAccessModule ? canAccessModule(item.id) : fallbackCanAccess(item.id)
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setIsAllQuickAccessOpen(false)}
          >
            <div
              className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-3xl p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[88vh] flex flex-col pb-7 sm:pb-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
                <div>
                  <h3 className="text-base sm:text-lg font-black font-heading text-slate-900">
                    Barcha tezkor amallar ({visibleItems.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ruxsat etilgan bo‘limlar ro‘yxati
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAllQuickAccessOpen(false)}
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Yopish"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 overflow-y-auto grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 pr-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-quick-access-modal={item.id}
                      onClick={() => {
                        setIsAllQuickAccessOpen(false);
                        onNavigateModule(item.id);
                      }}
                      className="text-left p-3 sm:p-3.5 min-h-[68px] rounded-2xl bg-white border border-slate-200/90 hover:border-red-400 hover:shadow-md transition-all cursor-pointer flex items-center gap-3 active:scale-[0.98]"
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {item.title}
                          </span>
                          {item.badge !== undefined && (
                            <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {visibleItems.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500">
                  Sizning rolingiz uchun qo‘shimcha tezkor bo‘limlar mavjud emas.
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
