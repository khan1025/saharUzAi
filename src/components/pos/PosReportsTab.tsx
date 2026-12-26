import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  RefreshCw,
  Store,
  Globe,
  Banknote,
  CreditCard,
  Smartphone,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { PosDashboardReport } from '../../types';
import { authService, safeParseJson } from '../../services/authService';

interface PosReportsTabProps {
  branchName: string;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

const getTodayTashkent = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

export const PosReportsTab: React.FC<PosReportsTabProps> = ({ branchName, showToast }) => {
  const [report, setReport] = useState<PosDashboardReport | null>(null);
  const [startDate, setStartDate] = useState<string>(getTodayTashkent());
  const [endDate, setEndDate] = useState<string>(getTodayTashkent());
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (branchName && branchName !== 'Barcha filiallar') {
        params.set('branch', branchName);
      }
      const res = await fetch(`/api/pos/dashboard?${params.toString()}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success && parsed.data.dashboard) {
        setReport(parsed.data.dashboard);
      }
    } catch {
      showToast?.('Hisobotni yuklashda xatolik', 'warning');
    } finally {
      setIsLoading(false);
    }
  }, [startDate, endDate, branchName, showToast]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">Kassa Hisoboti (Single Source of Truth)</h2>
            <p className="text-xs text-slate-400">
              Asia/Tashkent vaqti bo‘yicha haqiqiy tushum • Bekor qilingan va to‘lanmagan buyurtmalar qo‘shilmaydi
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const t = getTodayTashkent();
              setStartDate(t);
              setEndDate(t);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-bold text-white cursor-pointer"
          >
            Bugun
          </button>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white"
          />
          <span className="text-slate-500">—</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white"
          />
          <button
            type="button"
            onClick={fetchReport}
            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {report && (
        <>
          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Jami Haqiqiy Tushum</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-400">
                {report.totals.realizedRevenue.toLocaleString()} so‘m
              </div>
              <div className="text-[11px] text-slate-400">
                Tranzaksiyalar: {report.totals.totalTransactions} ta • O‘rtacha chek: {report.totals.averageCheck.toLocaleString()} so‘m
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Offline POS Savdo</span>
                <Store className="w-4 h-4 text-white" />
              </div>
              <div className="text-xl font-black font-mono text-white">
                {report.offline.revenue.toLocaleString()} so‘m
              </div>
              <div className="text-[11px] text-slate-400">
                Cheklar soni: {report.offline.transactionsCount} ta • Sotilgan dona/kg: {report.totals.soldItemsCount}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Online Haqiqiy Savdo</span>
                <Globe className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-xl font-black font-mono text-sky-400">
                {report.online.realizedRevenue.toLocaleString()} so‘m
              </div>
              <div className="text-[11px] text-slate-400">
                To‘langan: {report.online.realizedOrdersCount} ta • Kutilayotgan (to‘lanmagan): {report.online.unpaidPendingAmount.toLocaleString()} so‘m
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Qaytarilgan Mablag‘lar</span>
                <RotateCcw className="w-4 h-4 text-rose-400" />
              </div>
              <div className="text-xl font-black font-mono text-rose-400">
                -{report.totals.refundedAmount.toLocaleString()} so‘m
              </div>
              <div className="text-[11px] text-slate-400">
                Offline: {report.offline.refundsAmount.toLocaleString()} • Online: {report.online.refundsAmount.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Payment Methods Breakdown & Online Order Counters */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-400">To‘lov turlari bo‘yicha tushum</h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-300"><Banknote className="w-4 h-4 text-emerald-400" /> Naqd pul</span>
                  <span className="font-mono font-black text-white">{report.totals.cashAmount.toLocaleString()}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-300"><CreditCard className="w-4 h-4 text-sky-400" /> Bank karta</span>
                  <span className="font-mono font-black text-white">{report.totals.cardAmount.toLocaleString()}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-300"><Smartphone className="w-4 h-4 text-cyan-400" /> Click</span>
                  <span className="font-mono font-black text-white">{report.totals.clickAmount.toLocaleString()}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-300"><Smartphone className="w-4 h-4 text-teal-400" /> Payme</span>
                  <span className="font-mono font-black text-white">{report.totals.paymeAmount.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-400 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-red-400" />
                Online Buyurtmalar Holati ({report.startDate} — {report.endDate})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px] uppercase">Yangi</span>
                  <span className="text-lg font-black font-mono text-blue-400">{report.online.newOrdersCount}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px] uppercase">Jarayonda</span>
                  <span className="text-lg font-black font-mono text-amber-400">{report.online.pendingOrdersCount}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px] uppercase">Yetkazilgan</span>
                  <span className="text-lg font-black font-mono text-emerald-400">{report.online.deliveredOrdersCount}</span>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px] uppercase">Bekor qilingan</span>
                  <span className="text-lg font-black font-mono text-rose-400">{report.online.cancelledOrdersCount}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
