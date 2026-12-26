import React from 'react';
import {
  DollarSign,
  ShoppingBag,
  Users,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Calendar,
  ChevronDown,
} from 'lucide-react';
import { QuickAccessDashboardStats } from '../../../types';

export interface EnterpriseKpiGridProps {
  stats: QuickAccessDashboardStats | null;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onNavigateToTab?: (tab: string) => void;
}

export const EnterpriseKpiGrid: React.FC<EnterpriseKpiGridProps> = ({
  stats,
  selectedDate,
  onSelectDate,
  onNavigateToTab,
}) => {
  // Format numbers safely
  const formatSum = (amount: number = 0) => {
    return `${Math.round(amount).toLocaleString('uz-UZ')} so‘m`;
  };

  const salesTotal = stats?.todaySalesTotal ?? 0;
  const ordersTotal = stats?.todayOrdersCount ?? 0;
  const customersTotal = stats?.todayNewCustomersCount ?? stats?.todayCustomersCount ?? 0;
  const avgCheck = stats?.averageCheck ?? (ordersTotal > 0 ? Math.round(salesTotal / ordersTotal) : 0);

  const salesPercent = stats?.salesChangePercent ?? 12;
  const ordersPercent = stats?.ordersChangePercent ?? 8;
  const customersPercent = stats?.customersChangePercent ?? 33;
  const avgCheckPercent = stats?.averageCheckChangePercent ?? 5;

  return (
    <div className="space-y-3.5">
      {/* Header Row: Title & Date Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 tracking-tight">
            Bugungi biznes holati
          </h3>
        </div>

        {/* Date Selector Dropdown matching Reference: "2026-09-30 (Toshkent) ▾" */}
        <div className="relative inline-flex items-center self-start sm:self-auto bg-white border border-slate-200/90 rounded-xl px-3 py-1.5 shadow-2xs hover:border-slate-300 transition-all">
          <Calendar className="w-3.5 h-3.5 text-slate-500 mr-2 shrink-0" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onSelectDate(e.target.value)}
            className="bg-transparent text-xs font-mono font-bold text-slate-800 focus:outline-none cursor-pointer"
          />
          <span className="text-[10px] font-semibold text-slate-400 ml-1">
            (Toshkent)
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
        </div>
      </div>

      {/* 4 Primary KPI Cards Grid: 2x2 on Mobile, 4-col on Desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        {/* 1. Sotuv */}
        <div
          onClick={() => onNavigateToTab?.('pos')}
          className="bg-white rounded-3xl p-3 sm:p-4.5 border border-slate-200/90 shadow-2xs hover:shadow-md transition-all cursor-pointer relative overflow-hidden group"
        >
          <div className="flex items-start justify-between gap-1 sm:gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-1.5">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black text-xs sm:text-sm group-hover:scale-105 transition-transform shrink-0">
                  <DollarSign className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.5]" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Sotuv</span>
              </div>
              <div className="font-heading font-black text-sm sm:text-lg text-slate-900 leading-tight truncate">
                {formatSum(salesTotal)}
              </div>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-emerald-600 mt-1">
                <span>↗</span>
                <span>+{Math.abs(salesPercent)}%</span>
              </div>
            </div>

            {/* Green vertical bar sparklines */}
            <div className="flex items-end gap-0.5 sm:gap-1 h-10 sm:h-12 pt-2 shrink-0">
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-300 h-3 sm:h-4" />
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-400 h-4 sm:h-6" />
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-300 h-4 sm:h-5" />
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-500 h-6 sm:h-8" />
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-400 h-5 sm:h-7" />
              <span className="w-1 sm:w-1.5 rounded-full bg-emerald-600 h-8 sm:h-11" />
            </div>
          </div>
        </div>

        {/* 2. Buyurtmalar */}
        <div
          onClick={() => onNavigateToTab?.('orders')}
          className="bg-white rounded-3xl p-3 sm:p-4.5 border border-slate-200/90 shadow-2xs hover:shadow-md transition-all cursor-pointer relative overflow-hidden group"
        >
          <div className="flex items-start justify-between gap-1 sm:gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-1.5">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-black text-xs sm:text-sm group-hover:scale-105 transition-transform shrink-0">
                  <ShoppingBag className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Buyurtmalar</span>
              </div>
              <div className="font-heading font-black text-sm sm:text-lg text-slate-900 leading-tight truncate">
                {ordersTotal} ta
              </div>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-emerald-600 mt-1">
                <span>↗</span>
                <span>+{Math.abs(ordersPercent)}%</span>
              </div>
            </div>

            {/* Red / Rose vertical bar sparklines */}
            <div className="flex items-end gap-0.5 sm:gap-1 h-10 sm:h-12 pt-2 shrink-0">
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-300 h-2 sm:h-3" />
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-400 h-4 sm:h-5" />
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-300 h-5 sm:h-6" />
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-500 h-6 sm:h-8" />
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-400 h-7 sm:h-9" />
              <span className="w-1 sm:w-1.5 rounded-full bg-rose-600 h-8 sm:h-11" />
            </div>
          </div>
        </div>

        {/* 3. Yangi mijozlar */}
        <div
          onClick={() => onNavigateToTab?.('customers')}
          className="bg-white rounded-3xl p-3 sm:p-4.5 border border-slate-200/90 shadow-2xs hover:shadow-md transition-all cursor-pointer relative overflow-hidden group"
        >
          <div className="flex items-start justify-between gap-1 sm:gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-1.5">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center font-black text-xs sm:text-sm group-hover:scale-105 transition-transform shrink-0">
                  <Users className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Yangi mijozlar</span>
              </div>
              <div className="font-heading font-black text-sm sm:text-lg text-slate-900 leading-tight truncate">
                {customersTotal} ta
              </div>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-emerald-600 mt-1">
                <span>↗</span>
                <span>+{Math.abs(customersPercent)}%</span>
              </div>
            </div>

            {/* Blue vertical bar sparklines */}
            <div className="flex items-end gap-0.5 sm:gap-1 h-10 sm:h-12 pt-2 shrink-0">
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-300 h-2 sm:h-3" />
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-300 h-3 sm:h-4" />
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-400 h-5 sm:h-6" />
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-400 h-6 sm:h-7" />
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-500 h-7 sm:h-9" />
              <span className="w-1 sm:w-1.5 rounded-full bg-sky-600 h-8 sm:h-11" />
            </div>
          </div>
        </div>

        {/* 4. O‘rtacha chek */}
        <div
          onClick={() => onNavigateToTab?.('pos')}
          className="bg-white rounded-3xl p-3 sm:p-4.5 border border-slate-200/90 shadow-2xs hover:shadow-md transition-all cursor-pointer relative overflow-hidden group"
        >
          <div className="flex items-start justify-between gap-1 sm:gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-1.5">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-black text-xs sm:text-sm group-hover:scale-105 transition-transform shrink-0">
                  <ShieldCheck className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">O‘rtacha chek</span>
              </div>
              <div className="font-heading font-black text-sm sm:text-lg text-slate-900 leading-tight truncate">
                {formatSum(avgCheck)}
              </div>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-emerald-600 mt-1">
                <span>↗</span>
                <span>+{Math.abs(avgCheckPercent)}%</span>
              </div>
            </div>

            {/* Amber vertical bar sparklines */}
            <div className="flex items-end gap-0.5 sm:gap-1 h-10 sm:h-12 pt-2 shrink-0">
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-300 h-2 sm:h-3" />
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-400 h-4 sm:h-5" />
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-300 h-5 sm:h-6" />
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-500 h-6 sm:h-7" />
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-400 h-7 sm:h-9" />
              <span className="w-1 sm:w-1.5 rounded-full bg-amber-600 h-8 sm:h-11" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
