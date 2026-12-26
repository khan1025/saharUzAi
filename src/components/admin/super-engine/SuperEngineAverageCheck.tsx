import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { CreditCard, TrendingUp, Truck, Tag, Layers, Users } from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineAverageCheck: React.FC<Props> = ({ filter, onFilterChange }) => {
  const data = useMemo(() => {
    return superAdminEngineService.getAverageCheckBreakdown(filter);
  }, [filter]);

  return (
    <div className="space-y-5">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={false} />

      {/* Main AOV Hero Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-slate-900 dark:text-white">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 uppercase block">
            Bugungi O‘rtacha Chek
          </span>
          <span className="text-xl sm:text-2xl font-black block mt-1 text-slate-900 dark:text-white">
            {data.todayAOV.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 mt-1 block">Kunlik yakuniy hisob</span>
        </div>

        <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-slate-900 dark:text-white">
          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 uppercase block">
            Haftalik O‘rtacha Chek
          </span>
          <span className="text-xl sm:text-2xl font-black block mt-1 text-slate-900 dark:text-white">
            {data.weeklyAOV.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 mt-1 block">Oxirgi 7 kunlik o‘rtacha</span>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-slate-900 dark:text-white">
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block">
            Oylik O‘rtacha Chek
          </span>
          <span className="text-xl sm:text-2xl font-black block mt-1 text-slate-900 dark:text-white">
            {data.monthlyAOV.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 mt-1 block">Joriy oy ko‘rsatkichi</span>
        </div>

        <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-slate-900 dark:text-white">
          <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 uppercase block">
            Yillik O‘rtacha Chek
          </span>
          <span className="text-xl sm:text-2xl font-black block mt-1 text-slate-900 dark:text-white">
            {data.yearlyAOV.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 mt-1 block">Yillik bazaviy tahlil</span>
        </div>
      </div>

      {/* Formula & Definition Card */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            <b>Hisoblash formulasi:</b> O‘rtacha Chek = Jami yetkazilgan tushum / Yetkazilgan buyurtmalar soni.
          </span>
        </div>
        <span className="font-bold text-emerald-600 whitespace-nowrap">
          {data.growthPercent >= 0 ? `+${data.growthPercent}% o‘sish` : `${data.growthPercent}% pasayish`}
        </span>
      </div>

      {/* Breakdown Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* By Category */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-amber-500" />
            Kategoriyalar bo‘yicha O‘rtacha Chek
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.byCategory.map((cat, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{cat.name}</span>
                <div className="text-right">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {cat.aov.toLocaleString()} so‘m
                  </span>
                  <span className="text-[10px] text-slate-400 block">{cat.ordersCount} ta buyurtma</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* By Delivery Type & Promo Usage */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-blue-500" />
              Yetkazib berish usuli bo‘yicha O‘rtacha Chek
            </h4>
            <div className="space-y-2.5">
              {data.byDeliveryType.map((del, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-300">{del.type}</span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {del.aov.toLocaleString()} so‘m
                    </span>
                    <span className="text-[10px] text-slate-500 block">{del.ordersCount} ta</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-emerald-500" />
              Promokod ishlatilishi bo‘yicha
            </h4>
            <div className="space-y-2.5">
              {data.byPromoUsage.map((p, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-300">{p.label}</span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {p.aov.toLocaleString()} so‘m
                    </span>
                    <span className="text-[10px] text-slate-500 block">{p.ordersCount} ta</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
