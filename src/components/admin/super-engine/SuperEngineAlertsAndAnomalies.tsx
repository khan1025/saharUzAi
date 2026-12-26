import React, { useMemo } from 'react';
import { superAdminEngineService } from '../../../services/superAdminEngineService';
import {
  AlertCircle,
  AlertTriangle,
  Info,
  CheckCircle2,
  Zap,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface Props {
  onNavigateTab?: (tab: string) => void;
}

export const SuperEngineAlertsAndAnomalies: React.FC<Props> = ({ onNavigateTab }) => {
  const alerts = useMemo(() => superAdminEngineService.getAlertCenterItems(), []);
  const { insights, anomalies } = useMemo(() => superAdminEngineService.getSmartInsights(), []);

  return (
    <div className="space-y-6">
      {/* 1. Alert Center */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Alert Center (Kritik Xabarnomalar Markazi)
              </h4>
              <p className="text-xs text-slate-500">Zaxira, buyurtmalar va do‘kon xavfsizligi xabarlari</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
            {alerts.length} ta xabarnoma
          </span>
        </div>

        <div className="space-y-3">
          {alerts.map((alt) => {
            const isCritical = alt.severity === 'critical';
            const isWarning = alt.severity === 'warning';
            const isAttention = alt.severity === 'attention';

            const borderClass = isCritical
              ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20'
              : isWarning
              ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20'
              : isAttention
              ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20';

            const icon = isCritical ? (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            ) : isWarning ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            ) : isAttention ? (
              <Info className="w-5 h-5 text-blue-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            );

            return (
              <div
                key={alt.id}
                className={`p-3.5 rounded-xl border ${borderClass} flex items-start justify-between gap-3 text-xs`}
              >
                <div className="flex items-start gap-3">
                  {icon}
                  <div>
                    <h5 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      {alt.title}
                      {alt.count !== undefined && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-black">
                          {alt.count}
                        </span>
                      )}
                    </h5>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{alt.message}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[10px] text-slate-400 block">{alt.timestamp}</span>
                  {alt.linkTab && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(alt.linkTab!)}
                      className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Boshqarish &rarr;
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Anomaly Detection Engine */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Anomaliyalar & Keskin O‘zgarishlar Detektori
            </h4>
            <p className="text-xs text-slate-500">Statistik o‘rtacha qiymatdan 20%+ chetlanishlar</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {anomalies.map((anom) => (
            <div
              key={anom.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-start gap-3 text-xs"
            >
              <div
                className={`p-2 rounded-lg ${
                  anom.status === 'critical' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
                }`}
              >
                {anom.changePercent < 0 ? (
                  <TrendingDown className="w-4 h-4" />
                ) : (
                  <TrendingUp className="w-4 h-4" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{anom.metric}</span>
                  <span
                    className={`font-black text-[11px] ${
                      anom.changePercent > 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {anom.changePercent > 0 ? `+${anom.changePercent}%` : `${anom.changePercent}%`}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{anom.message}</p>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Aniqlangan vaqt: {anom.detectedAt}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
