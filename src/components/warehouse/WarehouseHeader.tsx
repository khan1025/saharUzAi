import React from 'react';
import { Package, AlertTriangle, Layers, Bell, Search, X } from 'lucide-react';
import { WarehouseStats } from '../../services/warehouseService';

interface WarehouseHeaderProps {
  stats: WarehouseStats;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onOpenNotifications?: () => void;
}

export const WarehouseHeader: React.FC<WarehouseHeaderProps> = ({
  stats,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onOpenNotifications,
}) => {
  return (
    <div className="bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 shadow-2xs">
      {/* Top App Bar */}
      <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center text-white font-black shadow-md shadow-red-600/30">
            S
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight font-heading text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <span>Sahar.uz</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400">
                Ombor
              </span>
            </h1>
            <p className="text-[11px] text-stone-400 font-medium">Professional AI Inventory</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNotifications}
          className="relative p-2 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          aria-label="Xabarnomalar"
        >
          <Bell className="w-5 h-5" />
          {stats.lowStockCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600 ring-2 ring-white dark:ring-stone-900" />
          )}
        </button>
      </div>

      {/* Global Universal Search Bar */}
      <div className="px-4 pb-3">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Mahsulot qidirish (nomi, shtrix-kod, SKU...)"
            className="w-full h-11 pl-10 pr-9 bg-stone-100 dark:bg-stone-800 rounded-2xl text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 placeholder-stone-400 border border-stone-200/80 dark:border-stone-700/80 focus:border-red-500 focus:bg-white dark:focus:bg-stone-800 focus:outline-hidden transition-all shadow-inner"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              className="absolute right-2.5 p-1 rounded-full text-stone-400 hover:text-stone-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 3 KPI Cards Matching Screenshot 1 */}
      <div className="px-4 pb-3 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 rounded-2xl border border-blue-100 dark:border-blue-900/50 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
            <Package className="w-4 h-4" />
            <span className="text-[10px] sm:text-xs font-bold truncate">Mahsulot</span>
          </div>
          <div className="mt-1 text-base sm:text-lg font-black font-heading text-stone-900 dark:text-stone-100">
            {stats.totalProducts.toLocaleString()}
          </div>
        </div>

        <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-100 dark:border-emerald-900/50 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <Layers className="w-4 h-4" />
            <span className="text-[10px] sm:text-xs font-bold truncate">Jami qoldiq</span>
          </div>
          <div className="mt-1 text-base sm:text-lg font-black font-heading text-stone-900 dark:text-stone-100">
            {stats.totalStockUnits.toLocaleString()}
          </div>
        </div>

        <div className="p-3 bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl border border-rose-100 dark:border-rose-900/50 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4" />
            <span className="text-[10px] sm:text-xs font-bold truncate">Kam qoldiq</span>
          </div>
          <div className="mt-1 text-base sm:text-lg font-black font-heading text-rose-600 dark:text-rose-400">
            {stats.lowStockCount.toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
};
