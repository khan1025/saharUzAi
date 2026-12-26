import React, { useState, useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { DollarSign, ShoppingCart, TrendingUp, Calendar, ArrowUpRight, ArrowDownRight } from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineSalesAnalytics: React.FC<Props> = ({ filter, onFilterChange }) => {
  const [activeMetric, setActiveMetric] = useState<'revenue' | 'orders' | 'profit' | 'averageCheck'>('revenue');

  const timeSeries = useMemo(() => {
    return superAdminEngineService.getSalesTimeSeries(filter.period, filter.customFrom, filter.customTo);
  }, [filter.period, filter.customFrom, filter.customTo]);

  const maxVal = useMemo(() => {
    if (!timeSeries.length) return 1;
    return Math.max(...timeSeries.map((d) => d[activeMetric] || 0), 1);
  }, [timeSeries, activeMetric]);

  const totalRevenue = timeSeries.reduce((s, d) => s + d.revenue, 0);
  const totalOrders = timeSeries.reduce((s, d) => s + d.orders, 0);
  const totalProfit = timeSeries.reduce((s, d) => s + d.profit, 0);
  const avgCheck = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  return (
    <div className="space-y-5">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={false} />

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveMetric('revenue')}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            activeMetric === 'revenue'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-100 ring-2 ring-amber-500/20'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 block uppercase">Jami Tushum</span>
          <span className="text-base sm:text-lg font-black block mt-1 text-slate-900 dark:text-white">
            {totalRevenue.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5 mt-1">
            <ArrowUpRight className="w-3 h-3" /> Faol ko‘rsatkich
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMetric('orders')}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            activeMetric === 'orders'
              ? 'bg-blue-500/10 border-blue-500/30 text-blue-900 dark:text-blue-100 ring-2 ring-blue-500/20'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 block uppercase">Buyurtmalar</span>
          <span className="text-base sm:text-lg font-black block mt-1 text-slate-900 dark:text-white">
            {totalOrders} ta
          </span>
          <span className="text-[10px] text-blue-600 font-semibold flex items-center gap-0.5 mt-1">
            <ShoppingCart className="w-3 h-3" /> Muvaffaqiyatli
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMetric('profit')}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            activeMetric === 'profit'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-100 ring-2 ring-emerald-500/20'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 block uppercase">Sof Foyda (Est.)</span>
          <span className="text-base sm:text-lg font-black block mt-1 text-slate-900 dark:text-white">
            {totalProfit.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5 mt-1">
            <DollarSign className="w-3 h-3" /> Margin ~24%
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMetric('averageCheck')}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            activeMetric === 'averageCheck'
              ? 'bg-purple-500/10 border-purple-500/30 text-purple-900 dark:text-purple-100 ring-2 ring-purple-500/20'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 block uppercase">O‘rtacha Chek</span>
          <span className="text-base sm:text-lg font-black block mt-1 text-slate-900 dark:text-white">
            {avgCheck.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-purple-600 font-semibold flex items-center gap-0.5 mt-1">
            <TrendingUp className="w-3 h-3" /> Har xaridda
          </span>
        </button>
      </div>

      {/* Visual Chart Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-500" />
              Savdo Dinamikasi & Grafik ({filter.period.toUpperCase()})
            </h3>
            <p className="text-xs text-slate-500">
              Tanlangan ko‘rsatkich: <b className="capitalize text-slate-700 dark:text-slate-300">{activeMetric}</b>
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveMetric('revenue')}
              className={`px-2.5 py-1 rounded-lg ${activeMetric === 'revenue' ? 'bg-amber-500 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Tushum
            </button>
            <button
              type="button"
              onClick={() => setActiveMetric('orders')}
              className={`px-2.5 py-1 rounded-lg ${activeMetric === 'orders' ? 'bg-blue-500 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Buyurtma
            </button>
            <button
              type="button"
              onClick={() => setActiveMetric('profit')}
              className={`px-2.5 py-1 rounded-lg ${activeMetric === 'profit' ? 'bg-emerald-500 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Foyda
            </button>
            <button
              type="button"
              onClick={() => setActiveMetric('averageCheck')}
              className={`px-2.5 py-1 rounded-lg ${activeMetric === 'averageCheck' ? 'bg-purple-500 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              AOV
            </button>
          </div>
        </div>

        {/* Bar & Line Visualizer */}
        <div className="h-56 sm:h-64 w-full flex items-end gap-1 sm:gap-2 pt-6 pb-2 border-b border-slate-100 dark:border-slate-800">
          {timeSeries.map((pt, idx) => {
            const val = pt[activeMetric] || 0;
            const heightPercent = maxVal > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 8;

            return (
              <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                {/* Tooltip */}
                <div className="absolute -top-12 z-20 hidden group-hover:flex flex-col items-center bg-slate-900 text-white text-[10px] rounded-lg px-2 py-1 shadow-lg whitespace-nowrap pointer-events-none">
                  <span className="font-bold">{pt.label}</span>
                  <span>
                    {activeMetric === 'orders' ? `${val} ta` : `${val.toLocaleString()} so‘m`}
                  </span>
                </div>

                {/* Bar */}
                <div
                  style={{ height: `${heightPercent}%` }}
                  className={`w-full max-w-[28px] rounded-t-lg transition-all group-hover:brightness-110 ${
                    activeMetric === 'revenue'
                      ? 'bg-amber-500'
                      : activeMetric === 'orders'
                      ? 'bg-blue-500'
                      : activeMetric === 'profit'
                      ? 'bg-emerald-500'
                      : 'bg-purple-500'
                  }`}
                />

                <span className="text-[9px] text-slate-400 mt-2 truncate w-full text-center group-hover:text-slate-800 dark:group-hover:text-white font-medium">
                  {pt.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Table representation */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold">
                <th className="py-2 px-2">Sana / Vaqt</th>
                <th className="py-2 px-2 text-right">Tushum</th>
                <th className="py-2 px-2 text-right">Buyurtmalar</th>
                <th className="py-2 px-2 text-right">Sof Foyda</th>
                <th className="py-2 px-2 text-right">O‘rtacha chek</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {timeSeries.slice(-8).reverse().map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2 px-2 font-medium">{row.label}</td>
                  <td className="py-2 px-2 text-right font-bold">{row.revenue.toLocaleString()} so‘m</td>
                  <td className="py-2 px-2 text-right">{row.orders} ta</td>
                  <td className="py-2 px-2 text-right text-emerald-600 font-semibold">{row.profit.toLocaleString()} so‘m</td>
                  <td className="py-2 px-2 text-right font-medium">{row.averageCheck.toLocaleString()} so‘m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
