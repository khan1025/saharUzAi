import React from 'react';
import {
  Coins,
  Package,
  BarChart3,
  ClipboardList,
  DollarSign,
  Search,
  Banknote,
  Tag,
  ArrowUpRight,
  Truck,
  Share2,
  FileSpreadsheet,
} from 'lucide-react';

export interface EnterpriseQuickActionsProps {
  onOpenDailyCash: () => void;
  onOpenInbound: () => void;
  onOpenDailyReport?: () => void;
  onOpenStockOut?: () => void;
  onOpenStockView: () => void;
  onOpenOrders: () => void;
  onOpenPriceManagement?: () => void;
  onOpenProductSearch?: () => void;
  onOpenDailyExpenses: () => void;
  onOpenPriceLabels: () => void;
  onOpenCouriers: () => void;
  onOpenQuickScan?: () => void;
  onViewAll?: () => void;
}

export const EnterpriseQuickActions: React.FC<EnterpriseQuickActionsProps> = ({
  onOpenDailyCash,
  onOpenInbound,
  onOpenDailyReport,
  onOpenStockOut,
  onOpenStockView,
  onOpenOrders,
  onOpenPriceManagement,
  onOpenProductSearch,
  onOpenDailyExpenses,
  onOpenPriceLabels,
  onOpenCouriers,
  onOpenQuickScan,
  onViewAll,
}) => {
  // Essential Daily Operations: Exactly 8 actions
  const actions = [
    {
      id: 'daily_cash',
      title: 'Kunlik\nkassa',
      icon: Coins,
      gradient: 'from-[#FF9500] to-[#E65100]',
      shadow: 'shadow-amber-500/25',
      onClick: onOpenDailyCash,
    },
    {
      id: 'daily_report',
      title: 'Kunlik\nhisobot',
      icon: FileSpreadsheet,
      gradient: 'from-[#4F46E5] to-[#3730A3]',
      shadow: 'shadow-indigo-500/25',
      onClick: onOpenDailyReport,
    },
    {
      id: 'inbound',
      title: 'Tovar\nkirimi',
      icon: Package,
      gradient: 'from-[#0A84FF] to-[#0066CC]',
      shadow: 'shadow-blue-500/25',
      onClick: onOpenInbound,
    },
    {
      id: 'daily_expenses',
      title: 'Kundalik\nxarajat',
      icon: Banknote,
      gradient: 'from-[#FF3B30] to-[#E02424]',
      shadow: 'shadow-red-500/25',
      onClick: onOpenDailyExpenses,
    },
    {
      id: 'stock_view',
      title: 'Ombor\nqoldig‘i',
      icon: BarChart3,
      gradient: 'from-[#AF52DE] to-[#7B2CBF]',
      shadow: 'shadow-purple-500/25',
      onClick: onOpenStockView,
    },
    {
      id: 'couriers',
      title: 'Kuryerlar',
      icon: Truck,
      gradient: 'from-[#06B6D4] to-[#0891B2]',
      shadow: 'shadow-cyan-500/25',
      onClick: onOpenCouriers,
    },
    {
      id: 'orders',
      title: 'Buyurtmalar',
      icon: ClipboardList,
      gradient: 'from-[#34C759] to-[#248A3D]',
      shadow: 'shadow-emerald-500/25',
      onClick: onOpenOrders,
    },
    {
      id: 'price_labels',
      title: 'Narx\nyorlig‘i',
      icon: Tag,
      gradient: 'from-[#5856D6] to-[#3634A3]',
      shadow: 'shadow-indigo-500/25',
      onClick: onOpenPriceLabels,
    },
  ];

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-stone-800 shadow-xs space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-red-600">⚡</span>
          <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100 tracking-tight">
            Tezkor amallar
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">Kundalik operatsiyalar</span>
        </div>

        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer group"
          >
            <span>Barchasi</span>
            <span className="group-hover:translate-x-0.5 transition-transform">➔</span>
          </button>
        )}
      </div>

      {/* 8 Squircle Buttons in responsive 4-col on mobile (2 rows of 4), 8-col on desktop */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 sm:gap-2.5 pt-1">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className="flex flex-col items-center text-center p-1.5 sm:p-2 rounded-2xl hover:bg-slate-50 dark:hover:bg-stone-800 active:scale-95 transition-all cursor-pointer group min-w-0"
            >
              {/* Glossy Gradient Squircle Container */}
              <div
                className={`w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-gradient-to-tr ${act.gradient} text-white flex items-center justify-center shadow-md ${act.shadow} group-hover:scale-105 transition-transform duration-200 mb-1 border border-white/25 shrink-0`}
              >
                <Icon className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.2]" />
              </div>

              {/* Title */}
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-800 dark:text-stone-200 leading-tight whitespace-pre-line group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors h-7 flex items-start justify-center text-center">
                {act.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
