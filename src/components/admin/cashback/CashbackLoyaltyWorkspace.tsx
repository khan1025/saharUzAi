import React, { useState, useMemo, useEffect } from 'react';
import {
  Coins,
  Users,
  Sliders,
  History,
  QrCode,
  BarChart3,
  Search,
  Plus,
  Minus,
  Edit,
  Save,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  X,
  Phone,
  Calendar,
  Gift,
  Award,
  TrendingUp,
  Percent,
  Clock,
  Building2,
  Filter,
} from 'lucide-react';
import { db } from '../../../services/database';
import { Customer, Branch, OfflineSaleRecord, Order } from '../../../types';

interface CashbackLoyaltyWorkspaceProps {
  onExit?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type LoyaltyTab = 'DASHBOARD' | 'CUSTOMERS' | 'RULES' | 'OPERATIONS' | 'QR_LOOKUP' | 'REPORTS';

export const CashbackLoyaltyWorkspace: React.FC<CashbackLoyaltyWorkspaceProps> = ({
  onExit,
  showToast = (msg) => console.log(msg),
}) => {
  const [activeTab, setActiveTab] = useState<LoyaltyTab>('DASHBOARD');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [sales, setSales] = useState<OfflineSaleRecord[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'BRONZE' | 'SILVER' | 'GOLD' | 'VIP'>('ALL');

  // Customer Details Modal
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Manual Adjustment Modal
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustCustomer, setAdjustCustomer] = useState<Customer | null>(null);
  const [adjustType, setAdjustType] = useState<'ADD' | 'DEDUCT'>('ADD');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('Rag‘batlantirish / Bonus');
  const [isSavingAdjust, setIsSavingAdjust] = useState(false);

  // Rules State (Super Admin configurable)
  const [defaultRate, setDefaultRate] = useState('2');
  const [minOrderSum, setMinOrderSum] = useState('30000');
  const [maxCashbackPerOrder, setMaxCashbackPerOrder] = useState('100000');
  const [expiryDays, setExpiryDays] = useState('180');
  const [chirchiqRate, setChirchiqRate] = useState('2.5');
  const [centralRate, setCentralRate] = useState('2.0');
  const [isSavingRules, setIsSavingRules] = useState(false);

  // Load Real Data
  const loadData = () => {
    setIsLoading(true);
    try {
      const custs = db.getCustomers() || [];
      const brs = db.getBranches(false) || [];
      const sls = db.getOfflineSales() || [];
      const ords = db.getOrders() || [];
      const settings = db.getSettings();

      setCustomers(custs);
      setBranches(brs);
      setSales(sls);
      setOrders(ords);

      // Initialize rules from settings if present
      const cbSettings = db.getCashbackSettings();
      if (cbSettings) {
        setDefaultRate(String(cbSettings.defaultEarnPercent || 2));
        setMinOrderSum(String(cbSettings.minPurchaseAmountForEarn || 30000));
        setMaxCashbackPerOrder('100000');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Compute Core Loyalty Metrics
  const metrics = useMemo(() => {
    const totalCustomers = customers.length;
    // Total redeemable balance across all active customers
    const totalActiveBalance = customers.reduce(
      (sum, c) => sum + (c.cashback_balance ?? c.cashbackBalance ?? (c as any).loyaltyPoints ?? 0),
      0
    );

    // Total points earned historically (from sales & orders)
    let totalEarnedHistory = 0;
    let totalRedeemedHistory = 0;
    let todayEarned = 0;
    const todayStr = new Date().toISOString().split('T')[0];

    sales.forEach((s) => {
      const earned = s.cashbackEarned || 0;
      const redeemed = s.cashbackRedeemed || 0;
      totalEarnedHistory += earned;
      totalRedeemedHistory += redeemed;
      if (s.business_date === todayStr || (s.device_created_at || s.createdAt || '').startsWith(todayStr)) {
        todayEarned += earned;
      }
    });

    orders.forEach((o) => {
      const earned = (o as any).cashback_earned || 0;
      const redeemed = (o as any).cashback_used || 0;
      totalEarnedHistory += earned;
      totalRedeemedHistory += redeemed;
      if (o.business_date === todayStr || (o.created_at || '').startsWith(todayStr)) {
        todayEarned += earned;
      }
    });

    // If history has baseline from customers
    if (totalEarnedHistory === 0 && totalActiveBalance > 0) {
      totalEarnedHistory = totalActiveBalance;
    }

    return {
      totalCustomers,
      totalActiveBalance,
      totalEarnedHistory,
      totalRedeemedHistory,
      todayEarned,
      avgBalancePerCustomer: totalCustomers > 0 ? Math.round(totalActiveBalance / totalCustomers) : 0,
    };
  }, [customers, sales, orders]);

  // Filtered Loyalty Customers
  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      const balance = c.cashback_balance ?? c.cashbackBalance ?? (c as any).loyaltyPoints ?? 0;
      if (tierFilter === 'BRONZE' && balance > 5000) return false;
      if (tierFilter === 'SILVER' && (balance <= 5000 || balance > 20000)) return false;
      if (tierFilter === 'GOLD' && (balance <= 20000 || balance > 100000)) return false;
      if (tierFilter === 'VIP' && balance <= 100000) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (c.name || '').toLowerCase().includes(q);
        const matchPhone = (c.phone || '').includes(q);
        const matchId = (c.id || '').toLowerCase().includes(q);
        const matchQr = ((c as any).qr_token || (c as any).qrCode || '').toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchId && !matchQr) return false;
      }
      return true;
    }).sort((a, b) => {
      const bBal = b.cashback_balance ?? b.cashbackBalance ?? (b as any).loyaltyPoints ?? 0;
      const aBal = a.cashback_balance ?? a.cashbackBalance ?? (a as any).loyaltyPoints ?? 0;
      return bBal - aBal;
    });
  }, [customers, tierFilter, searchQuery]);

  // Recent Loyalty Transactions stream
  const transactionsStream = useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      customerName: string;
      customerPhone: string;
      type: 'EARN' | 'REDEEM' | 'ADJUST';
      points: number;
      source: string;
      note?: string;
    }> = [];

    sales.forEach((s) => {
      if (s.cashbackEarned && s.cashbackEarned > 0) {
        list.push({
          id: `sl-e-${s.id}`,
          date: s.device_created_at || s.createdAt || new Date().toISOString(),
          customerName: s.customerName || 'Mijoz',
          customerPhone: s.customerPhone || '—',
          type: 'EARN',
          points: s.cashbackEarned,
          source: `Kassa Chek #${s.receiptNumber || s.id.slice(-6)}`,
        });
      }
      if (s.cashbackRedeemed && s.cashbackRedeemed > 0) {
        list.push({
          id: `sl-r-${s.id}`,
          date: s.device_created_at || s.createdAt || new Date().toISOString(),
          customerName: s.customerName || 'Mijoz',
          customerPhone: s.customerPhone || '—',
          type: 'REDEEM',
          points: -s.cashbackRedeemed,
          source: `Keshbek ishlatildi (Chek #${s.receiptNumber || s.id.slice(-6)})`,
        });
      }
    });

    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 50);
  }, [sales]);

  // Handle Manual Cashback Adjustment
  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustCustomer || !adjustAmount || Number(adjustAmount) <= 0) {
      showToast('Miqdorni to‘g‘ri kiriting', 'error');
      return;
    }

    setIsSavingAdjust(true);
    try {
      const delta = Number(adjustAmount) * (adjustType === 'ADD' ? 1 : -1);
      const current = adjustCustomer.cashback_balance ?? adjustCustomer.cashbackBalance ?? (adjustCustomer as any).loyaltyPoints ?? 0;
      const newBalance = Math.max(0, current + delta);

      // Update in central DB
      db.insertOrUpdateCustomer({
        id: adjustCustomer.id,
        cashback_balance: newBalance,
        cashbackBalance: newBalance,
        loyaltyPoints: newBalance,
        loyalty_points: newBalance,
      });

      // Audit log entry
      db.recordAuditLog({
        id: `aud-cb-${Date.now()}`,
        action: 'CASHBACK_ADJUSTMENT',
        user: 'Super Admin',
        target: `${adjustCustomer.name} (${adjustCustomer.phone})`,
        details: `${adjustType === 'ADD' ? '+' : '-'}${adjustAmount} ball. Sabab: ${adjustReason}. Yangi balans: ${newBalance}`,
        timestamp: new Date().toISOString(),
      });

      showToast(`Mijoz balansi yangilandi: ${newBalance} ball`, 'success');
      loadData();
      setIsAdjustModalOpen(false);
      setAdjustCustomer(null);
      setAdjustAmount('');
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSavingAdjust(false);
    }
  };

  // Handle Save Loyalty Rules
  const handleSaveRules = async () => {
    setIsSavingRules(true);
    try {
      db.updateCashbackSettings({
        isEnabled: true,
        defaultEarnPercent: Number(defaultRate) || 2,
        minPurchaseAmountForEarn: Number(minOrderSum) || 30000,
      }, 'Super Admin');

      showToast('Keshbek qoidalari muvaffaqiyatli saqlandi', 'success');
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSavingRules(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-900 text-stone-100 min-h-screen">
      {/* 1. Header with back navigation */}
      <div className="bg-stone-950 border-b border-stone-800 px-4 py-3 sm:px-6 sm:py-4 sticky top-0 z-20">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="w-9 h-9 rounded-xl bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-300 transition-colors"
                title="Admin Engine'ga qaytish"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/20">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-heading font-black text-white">
                  Keshbek va Sodiqlik Tizimi
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  Boshqaruv Markazi (CRM)
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Sodiqlik mijozlari, keshbek qoidalari, ballar hisobi va QR identifikatsiya
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-purple-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* 2. Sub-Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pt-3 border-t border-stone-800/80 mt-3 no-scrollbar">
          {[
            { id: 'DASHBOARD', label: '📊 Dashboard', icon: BarChart3 },
            { id: 'CUSTOMERS', label: `👥 Sodiqlik Mijozlari (${customers.length})`, icon: Users },
            { id: 'RULES', label: '⚙️ Keshbek Qoidalari', icon: Sliders },
            { id: 'OPERATIONS', label: '💳 Operatsiyalar & Audit', icon: History },
            { id: 'QR_LOOKUP', label: '📱 Sodiqlik QR Qidiruv', icon: QrCode },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as LoyaltyTab)}
              className={`min-h-[40px] py-2 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30 font-black'
                  : 'bg-stone-900 text-stone-400 hover:text-white hover:bg-stone-800'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Content Sections based on Active Tab */}
      <div className="flex-1 p-4 sm:px-6">
        {/* TAB 1: DASHBOARD */}
        {activeTab === 'DASHBOARD' && (
          <div className="space-y-4">
            {/* 6 Key Loyalty KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Sodiqlik Mijozlari
                </span>
                <span className="text-xl font-black text-white mt-1 block">
                  {metrics.totalCustomers} ta
                </span>
              </div>

              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Faol Keshbek Balansi
                </span>
                <span className="text-base sm:text-lg font-black text-purple-400 mt-1 block font-mono">
                  {metrics.totalActiveBalance.toLocaleString()} ball
                </span>
              </div>

              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Jami Berilgan Keshbek
                </span>
                <span className="text-base sm:text-lg font-black text-emerald-400 mt-1 block font-mono">
                  {metrics.totalEarnedHistory.toLocaleString()} ball
                </span>
              </div>

              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Ishlatilgan Keshbek
                </span>
                <span className="text-base sm:text-lg font-black text-amber-300 mt-1 block font-mono">
                  {metrics.totalRedeemedHistory.toLocaleString()} ball
                </span>
              </div>

              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Bugungi Keshbek
                </span>
                <span className="text-base sm:text-lg font-black text-pink-400 mt-1 block font-mono">
                  +{metrics.todayEarned.toLocaleString()} ball
                </span>
              </div>

              <div className="p-3 bg-stone-950/80 rounded-2xl border border-stone-800">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  O‘rtacha Ball / Mijoz
                </span>
                <span className="text-base sm:text-lg font-black text-blue-400 mt-1 block font-mono">
                  {metrics.avgBalancePerCustomer.toLocaleString()} ball
                </span>
              </div>
            </div>

            {/* Quick Actions & Recent Stream */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Left 2 Cols: Recent Transactions Stream */}
              <div className="lg:col-span-2 bg-stone-950/80 rounded-2xl border border-stone-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white flex items-center gap-2">
                    <History className="w-4 h-4 text-purple-400" />
                    <span>Oxirgi Keshbek Harakatlari Oqimi</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('OPERATIONS')}
                    className="text-[11px] text-purple-400 hover:text-purple-300 font-bold"
                  >
                    Barchasini ko‘rish →
                  </button>
                </div>

                {transactionsStream.length === 0 ? (
                  <p className="text-xs text-stone-500 py-6 text-center">Hali keshbek tranzaksiyalari mavjud emas</p>
                ) : (
                  <div className="divide-y divide-stone-800/80 max-h-[380px] overflow-y-auto">
                    {transactionsStream.slice(0, 8).map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div className="space-y-0.5">
                          <p className="font-bold text-stone-200">{tx.customerName}</p>
                          <p className="text-[10px] text-stone-400 font-mono">
                            {tx.customerPhone} &bull; {tx.source}
                          </p>
                        </div>
                        <div className="text-right">
                          <span
                            className={`font-mono font-black text-xs ${
                              tx.type === 'EARN' ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {tx.type === 'EARN' ? '+' : ''}{tx.points.toLocaleString()} ball
                          </span>
                          <span className="block text-[9px] text-stone-500">
                            {new Date(tx.date).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Col: Top Loyalty Rules Summary & Tier Thresholds */}
              <div className="bg-stone-950/80 rounded-2xl border border-stone-800 p-4 space-y-3">
                <h3 className="text-xs font-bold text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Sodiqlik Bosqichlari (Tiers)</span>
                </h3>

                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-amber-600 block">🥉 Bronze</span>
                      <span className="text-[10px] text-stone-400">0 – 5,000 ball</span>
                    </div>
                    <span className="font-bold text-white font-mono">1.0%</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-300 block">🥈 Silver</span>
                      <span className="text-[10px] text-stone-400">5,000 – 20,000 ball</span>
                    </div>
                    <span className="font-bold text-white font-mono">2.0%</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-yellow-400 block">🥇 Gold</span>
                      <span className="text-[10px] text-stone-400">20,000 – 100,000 ball</span>
                    </div>
                    <span className="font-bold text-white font-mono">3.0%</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-purple-950/40 border border-purple-800/50 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-purple-300 block">👑 Platinum VIP</span>
                      <span className="text-[10px] text-purple-400">100,000+ ball</span>
                    </div>
                    <span className="font-bold text-purple-300 font-mono">5.0%</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('RULES')}
                  className="w-full py-2 bg-stone-900 hover:bg-stone-800 text-stone-200 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-stone-800"
                >
                  Qoidalarni sozlash →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SODIQLIK MIJOZLARI */}
        {activeTab === 'CUSTOMERS' && (
          <div className="space-y-3">
            {/* Search and Tier filter */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-stone-950/80 p-3 rounded-2xl border border-stone-800">
              <div className="flex-1 min-w-[240px] relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mijoz ismi, telefon raqami (+998...) yoki QR kodi..."
                  className="w-full pl-9 pr-3 py-1.5 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-100 placeholder-stone-500 focus:outline-hidden focus:border-purple-500"
                />
              </div>

              <div className="flex items-center gap-1 bg-stone-900 p-1 rounded-xl border border-stone-800">
                {(['ALL', 'BRONZE', 'SILVER', 'GOLD', 'VIP'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTierFilter(t)}
                    className={`px-2.5 py-1 text-[10px] font-bold rounded-lg transition-all ${
                      tierFilter === t ? 'bg-purple-600 text-white' : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {t === 'ALL' ? 'Barchasi' : t}
                  </button>
                ))}
              </div>
            </div>

            {/* Customers Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredCustomers.map((cust) => {
                const balance = cust.cashback_balance ?? cust.cashbackBalance ?? (cust as any).loyaltyPoints ?? 0;
                const tierName =
                  balance > 100000 ? 'VIP' : balance > 20000 ? 'GOLD' : balance > 5000 ? 'SILVER' : 'BRONZE';

                return (
                  <div
                    key={cust.id}
                    className="bg-stone-950/80 hover:bg-stone-950 border border-stone-800 hover:border-purple-500/40 rounded-2xl p-4 transition-all space-y-3 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-linear-to-tr from-purple-600 to-pink-600 flex items-center justify-center text-white font-bold text-sm">
                          {cust.name ? cust.name[0]?.toUpperCase() : 'M'}
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-white truncate max-w-[150px]">
                            {cust.name || 'Noma’lum mijoz'}
                          </h4>
                          <span className="text-[11px] text-stone-400 font-mono">
                            {cust.phone || '—'}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                          tierName === 'VIP'
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            : tierName === 'GOLD'
                            ? 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30'
                            : tierName === 'SILVER'
                            ? 'bg-slate-500/20 text-slate-300 border border-slate-500/30'
                            : 'bg-amber-600/20 text-amber-500 border border-amber-600/30'
                        }`}
                      >
                        {tierName}
                      </span>
                    </div>

                    <div className="bg-stone-900/60 rounded-xl p-2.5 border border-stone-800/80 flex items-center justify-between">
                      <span className="text-[10px] text-stone-400">Keshbek balansi:</span>
                      <span className="text-base font-black text-purple-400 font-mono">
                        {balance.toLocaleString()} ball
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-stone-900">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(cust)}
                        className="flex-1 py-1.5 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-bold rounded-xl transition-colors cursor-pointer border border-stone-800"
                      >
                        Profil & Tarix
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustCustomer(cust);
                          setIsAdjustModalOpen(true);
                        }}
                        className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
                      >
                        +/- Ball
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: KESHBЕK QOIDALARI */}
        {activeTab === 'RULES' && (
          <div className="max-w-2xl mx-auto bg-stone-950/80 border border-stone-800 rounded-3xl p-6 space-y-6">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2 font-heading">
                <Sliders className="w-5 h-5 text-purple-400" />
                <span>Keshbek Stavkalari va Qoidalari (Super Admin)</span>
              </h3>
              <p className="text-xs text-stone-400 mt-1">
                Ushbu parametrlar barcha kassa (POS) va onlayn xaridlar uchun avtomatik ravishda qo‘llaniladi.
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  Standart Keshbek Foizi (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={defaultRate}
                  onChange={(e) => setDefaultRate(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                />
                <span className="text-[10px] text-stone-500 mt-0.5 block">
                  Standart xaridorlar uchun hisoblanadigan stavka (masalan: 2.0%)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    Chirchiq Filiali Stavka (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={chirchiqRate}
                    onChange={(e) => setChirchiqRate(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    Toshkent Hub Stavka (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={centralRate}
                    onChange={(e) => setCentralRate(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  Minimal Xarid Summasi (so‘m)
                </label>
                <input
                  type="number"
                  value={minOrderSum}
                  onChange={(e) => setMinOrderSum(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                />
                <span className="text-[10px] text-stone-500 mt-0.5 block">
                  Ushbu summadan kam bo‘lgan xaridlarga keshbek hisoblanmaydi
                </span>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  Bitta Xaridda Maksimal Keshbek (so‘m)
                </label>
                <input
                  type="number"
                  value={maxCashbackPerOrder}
                  onChange={(e) => setMaxCashbackPerOrder(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  Ballarning Amal Qilish Muddati (kun)
                </label>
                <input
                  type="number"
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-stone-100 font-mono"
                />
                <span className="text-[10px] text-stone-500 mt-0.5 block">
                  Belgilangan kun davomida ishlatilmagan ballar avtomatik bekor qilinadi (0 = muddatsiz)
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-800 flex justify-end">
              <button
                type="button"
                onClick={handleSaveRules}
                disabled={isSavingRules}
                className="px-6 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingRules ? 'Saqlanmoqda...' : 'Qoidalarni saqlash'}</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: OPERATSIYALAR & AUDIT */}
        {activeTab === 'OPERATIONS' && (
          <div className="bg-stone-950/80 rounded-2xl border border-stone-800 p-4 space-y-3">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-purple-400" />
              <span>Barcha Keshbek Amallari va Audit Tarixi</span>
            </h3>

            {transactionsStream.length === 0 ? (
              <p className="text-xs text-stone-500 py-6 text-center">Hali operatsiyalar mavjud emas</p>
            ) : (
              <div className="divide-y divide-stone-800/80">
                {transactionsStream.map((tx) => (
                  <div key={tx.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-stone-200">{tx.customerName}</span>
                      <span className="text-[11px] text-stone-400 block font-mono">{tx.customerPhone}</span>
                      <span className="text-[10px] text-stone-500">{tx.source}</span>
                    </div>

                    <div className="text-right">
                      <span
                        className={`font-mono font-black text-sm ${
                          tx.type === 'EARN' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {tx.type === 'EARN' ? '+' : ''}{tx.points.toLocaleString()} ball
                      </span>
                      <span className="block text-[10px] text-stone-400">
                        {new Date(tx.date).toLocaleString('uz-UZ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: QR IDENTIFIKATSIYA */}
        {activeTab === 'QR_LOOKUP' && (
          <div className="max-w-md mx-auto bg-stone-950/80 border border-stone-800 rounded-3xl p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-purple-600/20 text-purple-400 flex items-center justify-center mx-auto">
              <QrCode className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white font-heading">
                Sodiqlik QR Kod Tekshiruvi
              </h3>
              <p className="text-xs text-stone-400 mt-1">
                Mijozning QR kodini kiriting yoki telefon raqami orqali individual sodiqlik kartasini oching
              </p>
            </div>

            <div className="relative">
              <input
                type="text"
                placeholder="sqr_... yoki +9989..."
                className="w-full px-4 py-2.5 bg-stone-900 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 font-mono text-center"
              />
            </div>

            <p className="text-[11px] text-stone-500">
              Offline kassa va onlayn do‘kondagi xaridlar yagona mijoz QR orqali avtomatik bitta hisobga bog‘lanadi.
            </p>
          </div>
        )}
      </div>

      {/* 4. Manual Adjustment Modal */}
      {isAdjustModalOpen && adjustCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="text-sm font-bold text-white font-heading">
                Ball Qo‘shish / Yechish
              </h3>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-900 flex items-center justify-center text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-1">
              <span className="text-stone-400 block">Mijoz:</span>
              <p className="font-bold text-white">{adjustCustomer.name}</p>
              <p className="text-stone-400 font-mono">{adjustCustomer.phone}</p>
            </div>

            <form onSubmit={handleSaveAdjustment} className="space-y-3 text-xs">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustType('ADD')}
                  className={`flex-1 py-2 rounded-xl font-bold transition-all ${
                    adjustType === 'ADD' ? 'bg-emerald-600 text-white' : 'bg-stone-900 text-stone-400'
                  }`}
                >
                  + Qo‘shish
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustType('DEDUCT')}
                  className={`flex-1 py-2 rounded-xl font-bold transition-all ${
                    adjustType === 'DEDUCT' ? 'bg-red-600 text-white' : 'bg-stone-900 text-stone-400'
                  }`}
                >
                  - Yechish
                </button>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">Miqdor (ball)</label>
                <input
                  type="number"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  placeholder="Masalan: 500"
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">Sabab / Izoh</label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Kompensatsiya, xush kelibsiz bonusi..."
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
                  className="flex-1 py-2 bg-stone-900 text-stone-300 rounded-xl font-bold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdjust}
                  className="flex-1 py-2 bg-purple-600 text-white rounded-xl font-bold shadow-md"
                >
                  {isSavingAdjust ? 'Saqlanmoqda...' : 'Tasdiqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Customer Profile Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="text-sm font-bold text-white font-heading">
                Sodiqlik Profili
              </h3>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="w-7 h-7 rounded-full bg-stone-900 flex items-center justify-center text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-linear-to-tr from-purple-600 to-pink-600 text-white font-black flex items-center justify-center text-lg">
                  {selectedCustomer.name ? selectedCustomer.name[0]?.toUpperCase() : 'M'}
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">{selectedCustomer.name}</h4>
                  <p className="text-stone-400 font-mono">{selectedCustomer.phone}</p>
                </div>
              </div>

              <div className="bg-stone-900/60 rounded-xl p-3 border border-stone-800 space-y-2">
                <div className="flex justify-between">
                  <span className="text-stone-400">Joriy keshbek balansi:</span>
                  <span className="font-mono font-bold text-purple-400">
                    {(selectedCustomer.cashback_balance ?? selectedCustomer.cashbackBalance ?? (selectedCustomer as any).loyaltyPoints ?? 0).toLocaleString()} ball
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-400">QR token:</span>
                  <span className="font-mono text-[10px] text-stone-300">
                    {(selectedCustomer as any).qr_token || 'sqr_standard'}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-4 py-2 bg-stone-900 text-stone-300 rounded-xl text-xs font-bold"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
