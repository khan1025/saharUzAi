import React from 'react';
import { Clock } from 'lucide-react';

export interface OrderStatusBreakdown {
  pending: number; // Yangi
  preparing: number; // Tayyorlanmoqda
  delivering?: number; // Yetkazilmoqda
  delivery?: number;
  delivered?: number; // Yetkazildi
  completed?: number;
  cancelled: number; // Bekor qilingan
}

export interface EnterpriseOrderStatusDonutProps {
  counts?: OrderStatusBreakdown;
  onSelectStatus?: (statusKey: string) => void;
}

export const EnterpriseOrderStatusDonut: React.FC<EnterpriseOrderStatusDonutProps> = ({
  counts,
  onSelectStatus,
}) => {
  const safePending = Number(counts?.pending ?? 0);
  const safePreparing = Number(counts?.preparing ?? 0);
  const safeDelivering = Number(counts?.delivering ?? counts?.delivery ?? 0);
  const safeDelivered = Number(counts?.delivered ?? counts?.completed ?? 0);
  const safeCancelled = Number(counts?.cancelled ?? 0);

  const total = safePending + safePreparing + safeDelivering + safeDelivered + safeCancelled;

  const items = [
    {
      id: 'Yangi',
      label: 'Yangi',
      count: safePending,
      percent: total > 0 ? Math.round((safePending / total) * 100) : 0,
      color: '#0A84FF', // Blue
    },
    {
      id: 'Tayyorlanmoqda',
      label: 'Tayyorlanmoqda',
      count: safePreparing,
      percent: total > 0 ? Math.round((safePreparing / total) * 100) : 0,
      color: '#FF9500', // Amber
    },
    {
      id: 'Yetkazilmoqda',
      label: 'Yetkazilmoqda',
      count: safeDelivering,
      percent: total > 0 ? Math.round((safeDelivering / total) * 100) : 0,
      color: '#30D158', // Green
    },
    {
      id: 'Yetkazildi',
      label: 'Yetkazildi',
      count: safeDelivered,
      percent: total > 0 ? Math.round((safeDelivered / total) * 100) : 0,
      color: '#BF5AF2', // Purple
    },
    {
      id: 'Bekor qilingan',
      label: 'Bekor qilingan',
      count: safeCancelled,
      percent: total > 0 ? Math.round((safeCancelled / total) * 100) : 0,
      color: '#FF453A', // Red
    },
  ];

  // SVG Donut calculations
  const radius = 60;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * radius;
  let accumulatedPercent = 0;

  return (
    <div className="bg-white rounded-3xl p-3 sm:p-5 border border-slate-200/90 shadow-2xs space-y-2.5 sm:space-y-4">
      {/* Header */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />
        <h3 className="font-heading font-black text-xs sm:text-base text-slate-900 tracking-tight truncate">
          Buyurtmalar holati
        </h3>
      </div>

      {/* Donut Chart Visual */}
      <div className="flex flex-col items-center justify-center pt-1">
        <div className="relative w-32 h-32 sm:w-44 sm:h-44 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 160 160">
            {items.map((item, idx) => {
              const strokeDasharray = `${(item.percent / 100) * circumference} ${circumference}`;
              const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
              accumulatedPercent += item.percent;

              return (
                <circle
                  key={idx}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="transparent"
                  stroke={item.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-300 hover:opacity-85 cursor-pointer"
                  onClick={() => onSelectStatus?.(item.id)}
                />
              );
            })}
          </svg>

          {/* Central Label matching Reference: "186 Jami buyurtma" */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="font-heading font-black text-lg sm:text-2xl text-slate-900 leading-none">
              {total}
            </span>
            <span className="text-[8px] sm:text-[10px] text-slate-400 font-semibold mt-0.5">
              Jami buyurtma
            </span>
          </div>
        </div>
      </div>

      {/* Legend Table matching Reference screenshot */}
      <div className="space-y-1 sm:space-y-1.5 pt-0.5 sm:pt-1">
        {items.map((item) => (
          <div
            key={item.id}
            onClick={() => onSelectStatus?.(item.id)}
            className="flex items-center justify-between py-0.5 sm:py-1 px-1.5 sm:px-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer text-[10px] sm:text-xs"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="font-medium text-slate-700 truncate">{item.label}</span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 font-mono">
              <span className="font-bold text-slate-900">{item.count}</span>
              <span className="text-slate-400 w-6 sm:w-7 text-right">{item.percent}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
