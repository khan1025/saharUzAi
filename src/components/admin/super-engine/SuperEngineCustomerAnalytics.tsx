import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { Users, UserCheck, UserPlus, Award, Repeat, ShieldCheck } from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineCustomerAnalytics: React.FC<Props> = ({ filter, onFilterChange }) => {
  const data = useMemo(() => {
    return superAdminEngineService.getCustomerAnalytics(filter.topLimit);
  }, [filter.topLimit]);

  return (
    <div className="space-y-6">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={true} />

      {/* Customer Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Jami Ro‘yxatdan O‘tgan</span>
          <span className="text-xl font-black text-slate-900 dark:text-white block mt-1">
            {data.totalRegistered} nafar
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Barcha Telegram foydalanuvchilari</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Faol Xaridorlar</span>
          <span className="text-xl font-black text-emerald-600 block mt-1">
            {data.activeUsers} nafar
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold block mt-1">
            Kamida 1 marta xarid qilgan
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Takroriy Xaridorlar</span>
          <span className="text-xl font-black text-blue-600 block mt-1">
            {data.returningBuyers} nafar
          </span>
          <span className="text-[10px] text-blue-600 font-semibold block mt-1">
            2 va undan ortiq xarid qilgan
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Repeat Purchase Rate</span>
          <span className="text-xl font-black text-purple-600 block mt-1">
            {data.repeatPurchaseRate}%
          </span>
          <span className="text-[10px] text-purple-600 font-semibold block mt-1">
            Takroriy xaridlar ulushi
          </span>
        </div>
      </div>

      {/* Retention Cohorts Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
          <Repeat className="w-4 h-4 text-amber-500" />
          Mijozlarni Saqlab Qolish Ko‘rsatkichi (Retention Cohorts)
        </h4>
        <p className="text-xs text-slate-500 mb-4">
          Foydalanuvchilarning birinchi tashrifdan so‘ng platformaga qaytish foizi.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-[11px] font-medium text-slate-500 block">Day 1 Retention</span>
            <span className="text-lg font-black text-emerald-600 block mt-0.5">{data.retention1Day}%</span>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-2">
              <div style={{ width: `${data.retention1Day}%` }} className="bg-emerald-500 h-1.5 rounded-full" />
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-[11px] font-medium text-slate-500 block">Day 7 Retention</span>
            <span className="text-lg font-black text-blue-600 block mt-0.5">{data.retention7Day}%</span>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-2">
              <div style={{ width: `${data.retention7Day}%` }} className="bg-blue-500 h-1.5 rounded-full" />
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-[11px] font-medium text-slate-500 block">Day 30 Retention</span>
            <span className="text-lg font-black text-purple-600 block mt-0.5">{data.retention30Day}%</span>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-2">
              <div style={{ width: `${data.retention30Day}%` }} className="bg-purple-500 h-1.5 rounded-full" />
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-[11px] font-medium text-slate-500 block">Day 90 Retention</span>
            <span className="text-lg font-black text-amber-600 block mt-0.5">{data.retention90Day}%</span>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-2">
              <div style={{ width: `${data.retention90Day}%` }} className="bg-amber-500 h-1.5 rounded-full" />
            </div>
          </div>
        </div>
      </div>

      {/* Customer Segments Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-purple-500" />
          Mijozlar Segmentatsiyasi (Customer Segments)
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.segments.map((seg, idx) => (
            <div
              key={idx}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-slate-900 dark:text-white">{seg.label}</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                  {seg.userCount} ta
                </span>
              </div>
              <div className="space-y-1 text-slate-500">
                <div className="flex justify-between">
                  <span>Jami buyurtmalar:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{seg.ordersCount} ta</span>
                </div>
                <div className="flex justify-between">
                  <span>Jami tushum:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {seg.totalRevenue.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>O‘rtacha chek:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {seg.averageCheck.toLocaleString()} so‘m
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Customers Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-500" />
            Eng Faol & Ko‘p Pul Sarflagan Mijozlar (Top {filter.topLimit})
          </h4>
          <span className="text-[11px] text-slate-400">Umumiy xarid hajmiga ko‘ra</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Mijoz</th>
                <th className="py-2.5 px-2">Telegram / Telefon</th>
                <th className="py-2.5 px-2 text-right">Buyurtmalar</th>
                <th className="py-2.5 px-2 text-right">Jami Sarflangan</th>
                <th className="py-2.5 px-2 text-right">O‘rtacha Chek</th>
                <th className="py-2.5 px-3">Segment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {data.topCustomers.map((c, idx) => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-400 w-4">{idx + 1}.</span>
                      <span className="font-bold text-slate-900 dark:text-white">{c.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-slate-500">
                    {c.phone || (c.telegramId ? `TG: ${c.telegramId}` : 'Mavjud emas')}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-blue-600">
                    {c.ordersCount} ta
                  </td>
                  <td className="py-2.5 px-2 text-right font-black text-slate-900 dark:text-white">
                    {c.totalSpent.toLocaleString()} so‘m
                  </td>
                  <td className="py-2.5 px-2 text-right font-medium">
                    {c.averageCheck.toLocaleString()} so‘m
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                      {c.segment}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
