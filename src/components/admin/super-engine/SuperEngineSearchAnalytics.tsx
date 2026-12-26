import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { Search, AlertCircle, Lightbulb, TrendingUp, ShoppingCart, Eye } from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineSearchAnalytics: React.FC<Props> = ({ filter, onFilterChange }) => {
  const { topSearches, zeroResultSearches, highSearchLowSales } = useMemo(() => {
    return superAdminEngineService.getSearchIntelligence(filter.topLimit);
  }, [filter.topLimit]);

  return (
    <div className="space-y-6">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={true} />

      {/* Hero Banner: Search Intelligence */}
      <div className="bg-gradient-to-r from-amber-500/10 via-indigo-500/10 to-purple-500/10 border border-amber-500/20 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
          <Search className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Qidiruv Intelligence & Natijasiz Qidiruvlar (Demand Opportunity)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Foydalanuvchilar do‘konda nimalarni qidirayotgani, topolmagan tovarlari va eng yuqori talabga ega kalit so‘zlarning chuqur tahlili.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Top Searched Queries */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Search className="w-4 h-4 text-indigo-500" />
              Eng Ko‘p Qidirilgan So‘zlar (Top {filter.topLimit})
            </h4>
            <span className="text-[11px] text-slate-400">Qidiruvlar soni</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {topSearches.map((item, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-5 text-[11px] font-bold text-slate-400">{idx + 1}.</span>
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white capitalize">
                      «{item.query}»
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {item.uniqueUsers} foydalanuvchi • {item.resultsFound} ta tovar topildi
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="font-black text-slate-900 dark:text-white block">
                    {item.searchCount} marta
                  </span>
                  <span className="text-[10px] text-emerald-600 font-semibold block">
                    Konversiya: {item.conversionPercent}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Zero-Result Searches (Demand Opportunity) */}
        <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/40 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Lightbulb className="w-4 h-4 text-amber-500" />
              Natijasiz Qidiruvlar (Katalogga Qo‘shish Zarur)
            </h4>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
              0 Natija
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {zeroResultSearches.length > 0 ? (
              zeroResultSearches.map((item, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-5 text-[11px] font-bold text-rose-500">{idx + 1}.</span>
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white capitalize">
                        «{item.query}»
                      </span>
                      <span className="text-[10px] text-rose-500 block mt-0.5">
                        Xaridorlar qidirdi, lekin do‘konda topilmadi
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="font-black text-rose-600 dark:text-rose-400 block">
                      {item.searchCount} marta
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {item.uniqueUsers} kishi
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">Natijasiz qidiruvlar topilmadi</p>
            )}
          </div>
        </div>
      </div>

      {/* 3. High Demand / Low Conversion Analyzer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 text-amber-500" />
          Ko‘p Qidirilayotgan, lekin Kam Sotilayotgan Mahsulotlar (Muammolar Tahlili)
        </h4>
        <p className="text-xs text-slate-500 mb-4">
          Xaridorlar tovarlarni faol qidirmoqda, ammo xarid qilmayapti. Sababi: narx yuqoriligi, zaxira tugaganligi yoki yetkazib berish shartlari.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Mahsulot</th>
                <th className="py-2.5 px-2 text-right">Qidiruvlar</th>
                <th className="py-2.5 px-2 text-right">Ko‘rishlar</th>
                <th className="py-2.5 px-2 text-right">Sotildi</th>
                <th className="py-2.5 px-2 text-right">Zaxira</th>
                <th className="py-2.5 px-3">Tavsiya etilgan chora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {highSearchLowSales.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                    {p.name}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-indigo-600">
                    {p.searches} marta
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-600 dark:text-slate-400">
                    {p.views} marta
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-rose-600">
                    {p.unitsSold} dona
                  </td>
                  <td className="py-2.5 px-2 text-right font-medium">
                    {p.currentStock} dona
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                      {p.currentStock <= 0
                        ? 'Zaxirani to‘ldiring'
                        : p.price > 50000
                        ? 'Chegirma yoki aksiya qo‘shing'
                        : 'Foto va tavsifni yaxshilang'}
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
