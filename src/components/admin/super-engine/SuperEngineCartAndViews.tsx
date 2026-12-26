import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { Eye, ShoppingCart, ArrowRight, TrendingUp, AlertTriangle } from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
}

export const SuperEngineCartAndViews: React.FC<Props> = ({ filter, onFilterChange }) => {
  const products = useMemo(() => {
    return superAdminEngineService.getProductPerformanceList(filter);
  }, [filter]);

  const mostViewed = useMemo(() => {
    return [...products].sort((a, b) => b.views - a.views).slice(0, filter.topLimit);
  }, [products, filter.topLimit]);

  const mostCartAdded = useMemo(() => {
    return [...products].sort((a, b) => b.addToCart - a.addToCart).slice(0, filter.topLimit);
  }, [products, filter.topLimit]);

  const totalViews = products.reduce((s, p) => s + p.views, 0);
  const totalCartAdds = products.reduce((s, p) => s + p.addToCart, 0);
  const totalOrders = products.reduce((s, p) => s + p.orders, 0);

  const cartAbandonmentRate =
    totalCartAdds > 0 ? Math.round(((totalCartAdds - totalOrders) / totalCartAdds) * 100) : 32;
  const cartConversionRate =
    totalCartAdds > 0 ? Math.round((totalOrders / totalCartAdds) * 100) : 68;

  return (
    <div className="space-y-6">
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={true} />

      {/* Cart Funnel & Conversion Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Jami Ko‘rishlar</span>
          <span className="text-xl font-black text-slate-900 dark:text-white block mt-1">
            {totalViews} marta
          </span>
          <span className="text-[10px] text-cyan-600 font-semibold block mt-1">Barcha tovar sahifalari</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Savatga Qo‘shildi</span>
          <span className="text-xl font-black text-slate-900 dark:text-white block mt-1">
            {totalCartAdds} marta
          </span>
          <span className="text-[10px] text-amber-600 font-semibold block mt-1">
            Ko‘rishlarning {totalViews > 0 ? Math.round((totalCartAdds / totalViews) * 100) : 0}% qismi
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Savatni Tashlab Ketish</span>
          <span className="text-xl font-black text-rose-600 block mt-1">
            {cartAbandonmentRate}%
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Savat to‘ldirilib, sotib olinmadi</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Savat Konversiyasi</span>
          <span className="text-xl font-black text-emerald-600 block mt-1">
            {cartConversionRate}%
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Savatdan buyurtmaga o‘tish</span>
        </div>
      </div>

      {/* Two Column Table: Most Viewed vs Most Cart Added */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Most Viewed */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-cyan-500" />
            Eng Ko‘p Ko‘rilgan Mahsulotlar (Top {filter.topLimit})
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {mostViewed.map((p, idx) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="w-4 font-bold text-slate-400">{idx + 1}.</span>
                  <img
                    src={p.image}
                    alt={p.name}
                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block truncate max-w-[170px]">
                      {p.name}
                    </span>
                    <span className="text-[10px] text-slate-400 block">{p.price.toLocaleString()} so‘m</span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="font-black text-slate-900 dark:text-white block">
                    {p.views} marta
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    {p.uniqueViews} unique xaridor
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Most Cart Added */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <ShoppingCart className="w-4 h-4 text-amber-500" />
            Eng Ko‘p Savatga Qo‘shilganlar (Top {filter.topLimit})
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {mostCartAdded.map((p, idx) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="w-4 font-bold text-slate-400">{idx + 1}.</span>
                  <img
                    src={p.image}
                    alt={p.name}
                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block truncate max-w-[170px]">
                      {p.name}
                    </span>
                    <span className="text-[10px] text-slate-400 block">{p.price.toLocaleString()} so‘m</span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="font-black text-slate-900 dark:text-white block">
                    {p.addToCart} marta
                  </span>
                  <span className="text-[10px] text-emerald-600 font-semibold block">
                    {p.orders} ta xarid qilindi
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
