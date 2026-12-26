import React, { useState, useEffect } from 'react';
import {
  X,
  BarChart2,
  TrendingUp,
  CreditCard,
  Coins,
  Smartphone,
  Layers,
  Building2,
  Users,
  ShoppingBag,
  RefreshCw,
  Calendar,
  DollarSign,
} from 'lucide-react';
import { quickAccessService } from '../../../services/quickAccessService';

interface DailySaleAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DailySaleAnalyticsModal: React.FC<DailySaleAnalyticsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [activePeriod, setActivePeriod] = useState<'7days' | '30days' | 'monthly'>('7days');

  useEffect(() => {
    if (!isOpen) return;
    loadAnalytics();
  }, [isOpen]);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const res = await quickAccessService.getDailySalesAnalytics();
      setData(res);
    } catch {
      // fallback
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const today = data?.today || {};
  const branchComparison = data?.branchComparison || [];
  const paymentDistribution = data?.paymentDistribution || [];
  const trendData =
    activePeriod === '7days'
      ? data?.sevenDays || []
      : activePeriod === '30days'
      ? data?.thirtyDays || []
      : data?.monthlyTrend || [];

  const maxTrendVal = Math.max(...trendData.map((t: any) => t.grossTotal || 1), 1);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white rounded-3xl p-5 max-w-2xl w-full shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <BarChart2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm text-stone-900">
                Savdo Tahlili va Grafiklar
              </h3>
              <p className="text-[11px] text-stone-500">
                Filiallar taqqoslashi, dinamika va to‘lov turlari bo‘yicha tahlil
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-xl hover:bg-stone-100 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-stone-400 gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-600" />
            <span className="text-xs font-semibold">Tahliliy ma’lumotlar yuklanmoqda...</span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Top Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <span className="text-[10px] font-bold text-stone-400 uppercase block">Bugungi yalpi</span>
                <span className="text-sm font-black text-stone-900 block font-heading">
                  {(today.grossTotal || 0).toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-emerald-600 font-semibold">
                  Sof: {(today.netTotal || 0).toLocaleString()} so‘m
                </span>
              </div>

              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <span className="text-[10px] font-bold text-stone-400 uppercase block">O‘rtacha chek</span>
                <span className="text-sm font-black text-stone-900 block font-heading">
                  {(today.averageCheck || 0).toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-stone-500 font-semibold">
                  {today.orderCount || 0} ta chek
                </span>
              </div>

              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <span className="text-[10px] font-bold text-stone-400 uppercase block">Chiqim & Qaytarish</span>
                <span className="text-sm font-black text-red-600 block font-heading">
                  -{(today.expenses || 0).toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-amber-600 font-semibold">
                  Vozvrat: {(today.returns || 0).toLocaleString()} so‘m
                </span>
              </div>

              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <span className="text-[10px] font-bold text-stone-400 uppercase block">Mijozlar oqimi</span>
                <span className="text-sm font-black text-stone-900 block font-heading">
                  {today.customerCount || 0} nafar
                </span>
                <span className="text-[10px] text-blue-600 font-semibold">
                  Qaytgan: {today.returningCustomerCount || 0} nafar
                </span>
              </div>
            </div>

            {/* Savdo Dinamikasi (Trend Bar Chart) */}
            <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Savdo dinamikasi</span>
                </span>
                <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActivePeriod('7days')}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-lg cursor-pointer transition-all ${
                      activePeriod === '7days' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-stone-500'
                    }`}
                  >
                    7 kun
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePeriod('30days')}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-lg cursor-pointer transition-all ${
                      activePeriod === '30days' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-stone-500'
                    }`}
                  >
                    30 kun
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePeriod('monthly')}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-lg cursor-pointer transition-all ${
                      activePeriod === 'monthly' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-stone-500'
                    }`}
                  >
                    Oylik
                  </button>
                </div>
              </div>

              {/* Bar visualization */}
              <div className="pt-2">
                {trendData.length === 0 ? (
                  <p className="text-center py-6 text-stone-400 text-xs">Ma’lumot topilmadi</p>
                ) : (
                  <div className="flex items-end gap-1.5 h-32 pt-4 px-1">
                    {trendData.map((item: any, idx: number) => {
                      const heightPercent = Math.max(8, Math.round((item.grossTotal / maxTrendVal) * 100));
                      const label = item.date ? item.date.slice(5) : item.month || '';
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group">
                          <div
                            className="w-full rounded-t-md bg-emerald-500 hover:bg-emerald-600 transition-all cursor-pointer relative"
                            style={{ height: `${heightPercent}%` }}
                          >
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-stone-900 text-white text-[9px] font-bold py-1 px-1.5 rounded whitespace-nowrap pointer-events-none z-10 shadow-lg">
                              {item.grossTotal.toLocaleString()} so‘m
                            </div>
                          </div>
                          <span className="text-[9px] text-stone-400 truncate w-full text-center">
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Filiallar Taqqoslashi va To'lov turlari taqsimoti */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Filiallar */}
              <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-2.5 shadow-2xs">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Filiallar ulushi (Reyting)</span>
                </span>
                <div className="space-y-2">
                  {branchComparison.map((b: any, idx: number) => (
                    <div key={idx} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-700 truncate max-w-[140px]">
                          {idx + 1}. {b.branch}
                        </span>
                        <div className="text-right">
                          <span className="font-bold text-stone-900">
                            {b.totalSales.toLocaleString()} so‘m
                          </span>
                          <span className="text-[10px] text-stone-400 ml-1">({b.share}%)</span>
                        </div>
                      </div>
                      <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-blue-600 h-full rounded-full"
                          style={{ width: `${b.share}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* To'lov turlari taqsimoti */}
              <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-2.5 shadow-2xs">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                  <span>To‘lov turlari taqsimoti</span>
                </span>
                <div className="space-y-2">
                  {paymentDistribution.map((p: any, idx: number) => (
                    <div key={idx} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-700">{p.name}</span>
                        <div className="text-right">
                          <span className="font-bold text-stone-900">
                            {p.amount.toLocaleString()} so‘m
                          </span>
                          <span className="text-[10px] text-stone-400 ml-1">({p.percentage}%)</span>
                        </div>
                      </div>
                      <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            idx === 0
                              ? 'bg-emerald-500'
                              : idx === 1
                              ? 'bg-blue-500'
                              : idx === 2
                              ? 'bg-purple-500'
                              : 'bg-stone-500'
                          }`}
                          style={{ width: `${p.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold hover:bg-stone-200 cursor-pointer transition-colors"
              >
                Yopish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
