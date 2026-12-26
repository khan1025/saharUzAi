import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  EngineTimePeriod,
} from '../../../services/superAdminEngineService';
import { Eye, Smartphone, Filter, ArrowDown, Clock, Activity } from 'lucide-react';

interface Props {
  period: EngineTimePeriod;
}

export const SuperEngineVisitorTraffic: React.FC<Props> = ({ period }) => {
  const { funnel, totalVisitors, uniqueVisitors, sessionsCount, avgSessionDuration, bounceRatePercent } =
    useMemo(() => {
      return superAdminEngineService.getTrafficFunnel(period);
    }, [period]);

  return (
    <div className="space-y-6">
      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Jami Tashriflar</span>
          <span className="text-xl font-black text-slate-900 dark:text-white block mt-1">
            {totalVisitors} kishi
          </span>
          <span className="text-[10px] text-cyan-600 font-semibold block mt-1">Bot va Mini App orqali</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Unique Visitors</span>
          <span className="text-xl font-black text-purple-600 block mt-1">
            {uniqueVisitors} nafar
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Noyob Telegram foydalanuvchilari</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">O‘rtacha Sessiya</span>
          <span className="text-xl font-black text-amber-600 block mt-1">
            {avgSessionDuration}
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Platformada o‘tkazilgan vaqt</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Bounce Rate</span>
          <span className="text-xl font-black text-emerald-600 block mt-1">
            {bounceRatePercent}%
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold block mt-1">Past tashlab ketish darajasi</span>
        </div>
      </div>

      {/* Traffic Conversion Funnel Visualizer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-amber-500" />
              Sahar.uz Savdo Voronkasi (Traffic & Sales Funnel)
            </h4>
            <p className="text-xs text-slate-500">
              Mijozning birinchi kirishidan boshlab buyurtma muvaffaqiyatli yetkazilguncha bosqichma-bosqich konversiyasi.
            </p>
          </div>
        </div>

        <div className="space-y-4 max-w-3xl mx-auto">
          {funnel.map((step, idx) => {
            const isLast = idx === funnel.length - 1;
            const widthPercent = Math.max(18, Math.round((step.count / funnel[0].count) * 100));

            return (
              <div key={step.step} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] text-slate-600 dark:text-slate-400">
                      {idx + 1}
                    </span>
                    {step.label}
                  </span>

                  <div className="flex items-center gap-3">
                    <span className="font-black text-slate-900 dark:text-white">
                      {step.count.toLocaleString()} ta
                    </span>
                    <span className="text-[11px] font-bold text-emerald-600">
                      {step.conversionPercent}% konversiya
                    </span>
                  </div>
                </div>

                {/* Funnel Bar */}
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-6 rounded-xl overflow-hidden p-0.5">
                  <div
                    style={{ width: `${widthPercent}%` }}
                    className="h-full rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 flex items-center justify-end px-2 transition-all"
                  >
                    <span className="text-[10px] font-bold text-white whitespace-nowrap">
                      {widthPercent}%
                    </span>
                  </div>
                </div>

                {!isLast && (
                  <div className="flex justify-center -my-1 text-slate-300 dark:text-slate-700">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
