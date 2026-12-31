import React, { useState, useEffect } from 'react';
import {
  Store,
  QrCode,
  Search,
  Receipt,
  Coins,
  ArrowLeft,
  RefreshCw,
  UserCheck,
  TrendingUp,
  ShieldCheck,
  LogOut,
  Sparkles,
  Calendar,
  Clock,
  ShoppingBag,
  CreditCard,
  BarChart3,
  Bell,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminCashbackPosView } from '../components/admin/AdminCashbackPosView';
import { CashierOnlineOrdersView } from '../components/cashier/CashierOnlineOrdersView';
import { DailyCashWorkspace } from '../components/admin/daily-cash/DailyCashWorkspace';
import { authService } from '../services/authService';
import { haptic } from '../utils/haptic';

export const CashierDashboardScreen: React.FC = () => {
  const {
    customer,
    adminUser,
    userRole,
    navigate,
    showToast,
    screenParams,
  } = useApp();

  // Primary workspace tabs - Kunlik Kassa is first and primary
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'DAILY_CASH' | 'POS' | 'ONLINE_ORDERS' | 'SUMMARY'>(() => {
    if (screenParams?.tab === 'pos') return 'POS';
    if (screenParams?.tab === 'orders') return 'ONLINE_ORDERS';
    if (screenParams?.tab === 'summary') return 'SUMMARY';
    return 'DAILY_CASH';
  });

  const [stats, setStats] = useState<{
    totalSalesAmount: number;
    totalCashbackGiven: number;
    totalCashbackRedeemed: number;
    totalOrdersCount: number;
  }>({
    totalSalesAmount: 0,
    totalCashbackGiven: 0,
    totalCashbackRedeemed: 0,
    totalOrdersCount: 0,
  });

  const [onlinePendingCount, setOnlinePendingCount] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [shiftDate, setShiftDate] = useState<string>('');

  const cashierName = adminUser?.name || customer?.name || 'Kassir';
  const cashierId = adminUser?.id || customer?.id || 'kassir-1';
  const branchName = adminUser?.branch || 'Bosh Do‘kon';

  const fetchStats = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/cashier/stats', {
        headers: {
          'X-Admin-Token': authService.getAdminToken() || '',
          'X-Telegram-Id': customer?.telegram_user_id || customer?.telegramId || '',
        },
      });
      const data = await res.json();
      if (data.success && data.stats) {
        setStats(data.stats);
        if (data.todayDate) {
          setShiftDate(data.todayDate);
        }
      }

      // Also check online order queue count
      const ordRes = await fetch(`/api/cashier/orders?branch=${encodeURIComponent(branchName)}&status=new`, {
        headers: {
          'X-Admin-Token': authService.getAdminToken() || '',
        },
      });
      const ordData = await ordRes.json();
      if (ordData.success && ordData.counts) {
        setOnlinePendingCount(ordData.counts.new || 0);
      }
    } catch (err) {
      console.warn('[CashierDashboard] Stats fetch error:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 15000); // 15 sec poll
    return () => clearInterval(interval);
  }, [branchName]);

  const handleRefresh = () => {
    haptic.impact('light');
    fetchStats();
    showToast('Kassa ma’lumotlari yangilandi', 'info');
  };

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 pb-24 transition-colors">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-800 shadow-sm px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => navigate('home')}
              className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors"
              title="Do‘konga qaytish"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-base tracking-tight text-red-600 dark:text-red-500">
                  SAHAR POS
                </span>
                <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/40">
                  Kassa Ish Stoli
                </span>
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-2">
                <span>{cashierName}</span>
                <span>•</span>
                <span>{branchName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/sahar-admin/kassa"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition-colors"
              title="Yangilangan Kassa 9.3.7"
            >
              <span>Kassa 9.3.7</span>
            </a>
            <a
              href="/sahar-admin/smena"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition-colors"
              title="Smena ochish/yopish (Kupyura sanash)"
            >
              <span>Smena</span>
            </a>
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors active:scale-95"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-red-600' : ''}`} />
            </button>
            <button
              onClick={() => navigate('profile')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors"
            >
              <Store className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Do‘konga o‘tish</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-4 space-y-4">
        {/* Cashier Workspace Nav Tabs */}
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-1.5 shadow-xs flex items-center justify-between gap-1 sm:gap-2">
          <button
            onClick={() => {
              haptic.impact('light');
              setActiveWorkspaceTab('DAILY_CASH');
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeWorkspaceTab === 'DAILY_CASH'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>Kunlik Kassa</span>
          </button>

          <button
            onClick={() => {
              haptic.impact('light');
              setActiveWorkspaceTab('POS');
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeWorkspaceTab === 'POS'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>POS / Terminal</span>
          </button>

          <button
            onClick={() => {
              haptic.impact('light');
              setActiveWorkspaceTab('ONLINE_ORDERS');
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeWorkspaceTab === 'ONLINE_ORDERS'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden sm:inline">Online Buyurtmalar</span>
            <span className="sm:hidden">Buyurtmalar</span>
            {onlinePendingCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  activeWorkspaceTab === 'ONLINE_ORDERS'
                    ? 'bg-white text-red-600'
                    : 'bg-red-600 text-white animate-pulse'
                }`}
              >
                {onlinePendingCount}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              haptic.impact('light');
              setActiveWorkspaceTab('SUMMARY');
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              activeWorkspaceTab === 'SUMMARY'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Smena / Xulosa</span>
          </button>
        </div>

        {/* Tab 0: Primary Kunlik Kassa Workspace */}
        {activeWorkspaceTab === 'DAILY_CASH' && (
          <DailyCashWorkspace
            isModal={false}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : type)}
          />
        )}

        {/* Tab 1: Online Orders Processing View */}
        {activeWorkspaceTab === 'ONLINE_ORDERS' && (
          <CashierOnlineOrdersView
            cashierName={cashierName}
            cashierId={cashierId}
            branchName={branchName}
            showToast={showToast}
          />
        )}

        {/* Tab 2: POS Offline Checkout & Cashback */}
        {activeWorkspaceTab === 'POS' && (
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl shadow-sm overflow-hidden">
            <AdminCashbackPosView
              cashierName={cashierName}
              cashierId={cashierId}
              branchName={branchName}
              showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : type)}
            />
          </div>
        )}

        {/* Tab 3: Today's Shift & KPI Summary */}
        {activeWorkspaceTab === 'SUMMARY' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
                <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 text-xs mb-1 font-medium">
                  <span>Offline Savdo</span>
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="text-lg sm:text-xl font-black text-stone-900 dark:text-stone-100">
                  {stats.totalSalesAmount.toLocaleString()} <span className="text-xs font-bold text-stone-500">so‘m</span>
                </div>
                <div className="text-[10px] text-emerald-600 font-semibold mt-0.5">
                  Kassa cheklari bo‘yicha
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
                <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 text-xs mb-1 font-medium">
                  <span>Berilgan Cashback</span>
                  <Coins className="w-3.5 h-3.5 text-amber-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400">
                  +{stats.totalCashbackGiven.toLocaleString()} <span className="text-xs font-bold text-stone-500">so‘m</span>
                </div>
                <div className="text-[10px] text-stone-400 font-medium mt-0.5">
                  Mijozlarga hisoblangan
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
                <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 text-xs mb-1 font-medium">
                  <span>Yechilgan Cashback</span>
                  <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-blue-600 dark:text-blue-400">
                  -{stats.totalCashbackRedeemed.toLocaleString()} <span className="text-xs font-bold text-stone-500">so‘m</span>
                </div>
                <div className="text-[10px] text-stone-400 font-medium mt-0.5">
                  Chekdan chegirma qilingan
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
                <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 text-xs mb-1 font-medium">
                  <span>Kassa Cheklari</span>
                  <Receipt className="w-3.5 h-3.5 text-red-600" />
                </div>
                <div className="text-lg sm:text-xl font-black text-stone-900 dark:text-stone-100">
                  {stats.totalOrdersCount} <span className="text-xs font-bold text-stone-500">dona</span>
                </div>
                <div className="text-[10px] text-stone-400 font-medium mt-0.5">
                  {shiftDate || 'Bugun'} smenasida
                </div>
              </div>
            </div>

            {/* Shift info details card */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Smena Ma’lumotlari
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60">
                  <div className="text-stone-400 font-medium mb-0.5">Mas’ul Kassir</div>
                  <div className="font-bold text-stone-900 dark:text-stone-100 text-sm">{cashierName}</div>
                  <div className="text-[11px] text-stone-500 font-mono mt-0.5">ID: {cashierId}</div>
                </div>
                <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60">
                  <div className="text-stone-400 font-medium mb-0.5">Filial</div>
                  <div className="font-bold text-stone-900 dark:text-stone-100 text-sm">{branchName}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">Avtorizatsiya: POS Kassir</div>
                </div>
                <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60">
                  <div className="text-stone-400 font-medium mb-0.5">Smena sanasi</div>
                  <div className="font-bold text-stone-900 dark:text-stone-100 text-sm">{shiftDate || 'Bugun'}</div>
                  <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">Smena faol</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

