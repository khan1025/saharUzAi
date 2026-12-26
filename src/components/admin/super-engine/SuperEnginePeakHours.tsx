import React, { useMemo } from 'react';
import { superAdminEngineService } from '../../../services/superAdminEngineService';
import { Clock, Calendar, TrendingUp, Users, ShoppingCart, Search } from 'lucide-react';

export const SuperEnginePeakHours: React.FC = () => {
  const { hourly, weekday } = useMemo(() => {
    return superAdminEngineService.getPeakHoursData();
  }, []);

  const maxHourlyOrders = Math.max(...hourly.map((h) => h.orders), 1);
  const maxHourlyVisits = Math.max(...hourly.map((h) => h.visitors), 1);
  const maxWeekdayOrders = Math.max(...weekday.map((w) => w.ordersCount), 1);

  return (
    <div className="space-y-6">
      {/* 1. 24-Hour Peak Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-500" />
              24 Soatlik Faollik Taqsimoti (00:00 — 23:00)
            </h4>
            <p className="text-xs text-slate-500">
              Platformaga kirishlar, savatga qo‘shishlar va eng qizg‘in xarid vaqtlari.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-bold">
            <span className="flex items-center gap-1 text-slate-500">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> Tashriflar
            </span>
            <span className="flex items-center gap-1 text-slate-500">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Buyurtmalar
            </span>
          </div>
        </div>

        {/* 24 bars */}
        <div className="h-48 sm:h-56 w-full flex items-end gap-1 sm:gap-1.5 pt-6 pb-2 border-b border-slate-100 dark:border-slate-800">
          {hourly.map((h) => {
            const visitHeight = Math.max(6, Math.round((h.visitors / maxHourlyVisits) * 100));
            const orderHeight = Math.max(6, Math.round((h.orders / maxHourlyOrders) * 100));

            return (
              <div key={h.hour} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                {/* Tooltip */}
                <div className="absolute -top-12 z-20 hidden group-hover:flex flex-col items-center bg-slate-900 text-white text-[10px] rounded-lg px-2 py-1 shadow-lg whitespace-nowrap pointer-events-none">
                  <span className="font-bold">{h.label}</span>
                  <span>{h.visitors} tashrif • {h.orders} buyurtma</span>
                </div>

                <div className="w-full flex items-end justify-center gap-0.5 h-full">
                  <div
                    style={{ height: `${visitHeight}%` }}
                    className="w-1.5 sm:w-2 bg-cyan-300 dark:bg-cyan-600 rounded-t-sm"
                  />
                  <div
                    style={{ height: `${orderHeight}%` }}
                    className="w-1.5 sm:w-2 bg-amber-500 rounded-t-sm"
                  />
                </div>

                <span className="text-[8px] text-slate-400 mt-2">
                  {h.hour % 3 === 0 ? h.label : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Weekday Distribution */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-purple-500" />
          Hafta Kunlari Bo‘yicha Savdo Hajmi (Dushanba — Yakshanba)
        </h4>

        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2.5">
          {weekday.map((w) => {
            const height = Math.max(15, Math.round((w.ordersCount / maxWeekdayOrders) * 100));
            return (
              <div
                key={w.dayIndex}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex flex-col justify-between text-xs"
              >
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">{w.dayName}</span>
                  <span className="text-[11px] font-black text-amber-600 block mt-1">
                    {w.ordersCount} buyurtma
                  </span>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-700 text-[10px] text-slate-500">
                  <span className="font-semibold block text-slate-700 dark:text-slate-300">
                    {w.revenue.toLocaleString()} so‘m
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
