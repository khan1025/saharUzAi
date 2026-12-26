import React from 'react';
import { KPICardData } from '../../../services/superAdminEngineService';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  DollarSign,
  ShoppingCart,
  Users,
  Eye,
  Search,
  AlertTriangle,
  Package,
  Activity,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  kpis: KPICardData[];
}

export const SuperEngineKPIGrid: React.FC<Props> = ({ kpis }) => {
  const getIcon = (id: string, category?: string) => {
    if (id.includes('sales') || id.includes('profit') || id.includes('check') || id.includes('aov')) {
      return <DollarSign className="w-4 h-4 text-emerald-500" />;
    }
    if (id.includes('order')) {
      return <ShoppingCart className="w-4 h-4 text-blue-500" />;
    }
    if (id.includes('customer')) {
      return <Users className="w-4 h-4 text-purple-500" />;
    }
    if (id.includes('view') || id.includes('bot')) {
      return <Eye className="w-4 h-4 text-cyan-500" />;
    }
    if (id.includes('search')) {
      return <Search className="w-4 h-4 text-indigo-500" />;
    }
    if (id.includes('cart')) {
      return <Activity className="w-4 h-4 text-amber-500" />;
    }
    if (id.includes('stock') || id.includes('cancelled')) {
      return <AlertTriangle className="w-4 h-4 text-rose-500" />;
    }
    return <Package className="w-4 h-4 text-slate-500" />;
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
      {kpis.map((kpi) => {
        const isPositive = kpi.trend === 'up';
        const isNegative = kpi.trend === 'down';

        // For cancellations and out-of-stock, going up is usually negative
        const isAlertMetric = kpi.id.includes('cancelled') || kpi.id.includes('out_of_stock');
        const badgeColor = isAlertMetric
          ? isPositive
            ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
            : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400'
          : isPositive
          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400'
          : isNegative
          ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
          : 'bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

        return (
          <div
            key={kpi.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-sm transition-all relative overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-1 mb-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate uppercase tracking-wider">
                  {kpi.title}
                </span>
                <div className="p-1 rounded-lg bg-slate-50 dark:bg-slate-800 shrink-0">
                  {getIcon(kpi.id, kpi.category)}
                </div>
              </div>

              <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight leading-snug">
                {kpi.value}
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
              <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-bold ${badgeColor}`}>
                {isPositive && <TrendingUp className="w-3 h-3 shrink-0" />}
                {isNegative && <TrendingDown className="w-3 h-3 shrink-0" />}
                {!isPositive && !isNegative && <Minus className="w-3 h-3 shrink-0" />}
                <span>
                  {isPositive ? '+' : ''}
                  {kpi.changePercent ?? 0}%
                </span>
              </span>

              <span className="text-[10px] text-slate-400 truncate max-w-[55%] text-right font-medium">
                {kpi.comparisonText}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
