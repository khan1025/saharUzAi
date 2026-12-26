import React, { useState, useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
  ProductPerformanceItem,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import {
  Package,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Search,
  Eye,
  ShoppingCart,
  DollarSign,
  Activity,
  Flame,
} from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineProductAnalytics: React.FC<Props> = ({ filter, onFilterChange }) => {
  const [subTab, setSubTab] = useState<'all' | 'top_selling' | 'low_selling' | 'profitability' | 'opportunities'>('all');
  const [sortBy, setSortBy] = useState<'unitsSold' | 'revenue' | 'profit' | 'healthScore' | 'searches'>('unitsSold');

  const allProducts = useMemo(() => {
    return superAdminEngineService.getProductPerformanceList(filter);
  }, [filter]);

  const displayedProducts = useMemo(() => {
    let list = [...allProducts];

    if (filter.categoryId && filter.categoryId !== 'ALL') {
      list = list.filter((p) => p.categoryId === filter.categoryId);
    }

    if (subTab === 'top_selling') {
      list = list.filter((p) => p.unitsSold > 0).sort((a, b) => b[sortBy] - a[sortBy]);
    } else if (subTab === 'low_selling') {
      list = list.filter((p) => p.unitsSold <= 2).sort((a, b) => a.unitsSold - b.unitsSold || b.currentStock - a.currentStock);
    } else if (subTab === 'profitability') {
      list = list.sort((a, b) => b.profit - a.profit);
    } else if (subTab === 'opportunities') {
      list = list.filter((p) => p.opportunityTags.length > 0);
    } else {
      list = list.sort((a, b) => b[sortBy] - a[sortBy]);
    }

    return list.slice(0, filter.topLimit);
  }, [allProducts, subTab, sortBy, filter.topLimit, filter.categoryId]);

  return (
    <div className="space-y-5">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={true} />

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSubTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              subTab === 'all'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Barcha Mahsulotlar ({allProducts.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('top_selling');
              setSortBy('unitsSold');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              subTab === 'top_selling'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" /> Top Sotilgan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('low_selling')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              subTab === 'low_selling'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" /> Kam Sotilgan
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('profitability');
              setSortBy('profit');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              subTab === 'profitability'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" /> Rentabellik
          </button>
          <button
            type="button"
            onClick={() => setSubTab('opportunities')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              subTab === 'opportunities'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Activity className="w-3.5 h-3.5" /> Imkoniyatlar & Teglar
          </button>
        </div>

        {/* Sort Options */}
        <div className="flex items-center gap-1 text-xs">
          <span className="text-slate-500 text-[11px] font-medium">Saralash:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 font-semibold border-none text-xs"
          >
            <option value="unitsSold">Sotilgan dona bo‘yicha</option>
            <option value="revenue">Tushum bo‘yicha</option>
            <option value="profit">Sof foyda bo‘yicha</option>
            <option value="searches">Qidiruvlar soni</option>
            <option value="healthScore">Health Score bo‘yicha</option>
          </select>
        </div>
      </div>

      {/* Product List Cards & Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-3">Mahsulot</th>
                <th className="py-3 px-2">Kategoriya</th>
                <th className="py-3 px-2 text-right">Narx / Tannarx</th>
                <th className="py-3 px-2 text-right">Zaxira</th>
                <th className="py-3 px-2 text-right">Ko‘rish / Qidiruv</th>
                <th className="py-3 px-2 text-right">Sotildi</th>
                <th className="py-3 px-2 text-right">Tushum</th>
                <th className="py-3 px-2 text-right">Foyda / Margin</th>
                <th className="py-3 px-2 text-center">Health Score</th>
                <th className="py-3 px-3">Status / Teglar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {displayedProducts.map((p) => {
                const isLossMaking = p.profit < 0;
                const isOutOfStock = p.currentStock <= 0;

                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                      isLossMaking ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
                    }`}
                  >
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate max-w-[160px] sm:max-w-[220px]">
                            {p.name}
                          </p>
                          <p className="text-[10px] text-slate-400">ID: {p.id}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {p.category}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right">
                      <span className="font-bold text-slate-900 dark:text-white block">
                        {p.price.toLocaleString()} so‘m
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        Tannarx: {p.costPrice.toLocaleString()}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right">
                      <span
                        className={`font-bold inline-block px-1.5 py-0.5 rounded text-[11px] ${
                          isOutOfStock
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                            : p.currentStock <= p.minStock
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {p.currentStock} dona
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        {p.daysRemaining < 99 ? `~${p.daysRemaining} kunga` : 'Yetarli'}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right">
                      <div className="flex items-center justify-end gap-1.5 text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-0.5">
                          <Eye className="w-3 h-3 text-cyan-500" /> {p.views}
                        </span>
                        <span className="text-slate-400">/</span>
                        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-0.5">
                          <Search className="w-3 h-3 text-indigo-500" /> {p.searches}
                        </span>
                      </div>
                      <span className="text-[10px] text-purple-600 block mt-0.5">
                        Konversiya: {p.conversionPercent}%
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right font-black text-slate-900 dark:text-white">
                      {p.unitsSold} ta
                      <span className="text-[10px] text-slate-400 font-normal block">
                        {p.orders} buyurtmada
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right font-bold text-slate-900 dark:text-white">
                      {p.revenue.toLocaleString()} so‘m
                    </td>

                    <td className="py-3 px-2 text-right">
                      <span
                        className={`font-bold block ${
                          isLossMaking ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {p.profit.toLocaleString()} so‘m
                      </span>
                      <span
                        className={`text-[10px] font-semibold ${
                          isLossMaking ? 'text-rose-500' : 'text-slate-400'
                        }`}
                      >
                        {isLossMaking ? '🔴 Zarar!' : `Margin: ${p.marginPercent}%`}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-center">
                      <span
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-full font-bold text-xs ${
                          p.healthScore >= 80
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : p.healthScore >= 60
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {p.healthScore}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1 max-w-[150px]">
                        {p.opportunityTags.map((tag, tIdx) => (
                          <span
                            key={tIdx}
                            className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
