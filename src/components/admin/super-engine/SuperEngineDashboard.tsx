import React, { useMemo } from 'react';
import {
  superAdminEngineService,
  GlobalFilterState,
} from '../../../services/superAdminEngineService';
import { SuperEngineGlobalFilterBar } from './SuperEngineGlobalFilterBar';
import { SuperEngineKPIGrid } from './SuperEngineKPIGrid';
import { db } from '../../../services/database';
import {
  Shield,
  Activity,
  Zap,
  Flame,
  AlertTriangle,
  ArrowRight,
  Sparkles,
  TrendingUp,
  BarChart3,
  Clock,
  Send,
  Package,
  Banknote,
} from 'lucide-react';

interface Props {
  filter: GlobalFilterState;
  onFilterChange: (f: GlobalFilterState) => void;
  onNavigateTab: (tabId: string) => void;
}

export const SuperEngineDashboard: React.FC<Props> = ({
  filter,
  onFilterChange,
  onNavigateTab,
}) => {
  const { kpis, healthScore, healthStatus } = useMemo(() => {
    return superAdminEngineService.getMainDashboardKPIs(filter);
  }, [filter]);

  const { insights } = useMemo(() => {
    return superAdminEngineService.getSmartInsights();
  }, []);

  const alerts = useMemo(() => {
    return superAdminEngineService.getAlertCenterItems().slice(0, 3);
  }, []);

  // Live real-time activity feed from audit logs & events
  const liveFeed = useMemo(() => {
    const logs = db.getAuditLogs(6);
    return logs.map((l) => ({
      id: l.id,
      admin: l.admin_name,
      action: l.action,
      details: l.details,
      time: new Date(l.timestamp).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
    }));
  }, []);

  return (
    <div className="space-y-6">
      {/* 1. Executive Header */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white rounded-3xl p-5 sm:p-7 border border-slate-800 shadow-sm relative overflow-hidden">
        {/* Background glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-wrap items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-400 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 border border-amber-500/30">
                👑 SUPER ADMIN ENGINE v3.0
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-[11px] font-bold border border-emerald-500/30 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Control Center
              </span>
            </div>

            <h2 className="text-xl sm:text-3xl font-black text-white mt-2 tracking-tight">
              Sahar.uz Boshqaruv Markazi
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">
              Professional Marketplace & Business Intelligence. Markaziy Super Admin boshqaruv tizimi.
            </p>
          </div>

          {/* Business Health Score Widget */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex items-center gap-4 min-w-[240px]">
            <div className="relative w-14 h-14 flex items-center justify-center">
              <svg className="w-14 h-14 transform -rotate-90">
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  stroke="currentColor"
                  strokeWidth="4"
                  className="text-slate-800"
                  fill="transparent"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeDasharray="150"
                  strokeDashoffset={150 - (150 * healthScore) / 100}
                  className="text-amber-500 transition-all duration-1000"
                  fill="transparent"
                />
              </svg>
              <span className="absolute font-black text-sm text-white">{healthScore}</span>
            </div>

            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Business Health Score
              </span>
              <span className="text-xs font-bold text-emerald-400 block mt-0.5">
                {healthStatus}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 block">0-100 kompleks baholash</span>
            </div>
          </div>
        </div>

        {/* Quick Module Navigation Pills */}
        <div className="flex flex-wrap items-center gap-2 mt-6 pt-5 border-t border-slate-800/80 relative z-10 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('finance')}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-semibold flex items-center gap-1.5 transition-all border border-emerald-500/30"
          >
            <Banknote className="w-3.5 h-3.5 text-emerald-400" /> 💰 Moliya & Foyda
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('analytics')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 transition-all"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-400" /> Biznes Analitikasi
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('product_analytics')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 transition-all"
          >
            <Package className="w-3.5 h-3.5 text-blue-400" /> Mahsulotlar & Top
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('search_analytics')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 transition-all"
          >
            <Zap className="w-3.5 h-3.5 text-indigo-400" /> Qidiruv & Zero-Result
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('inventory')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 transition-all"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" /> Zaxira & Restock
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-bold flex items-center gap-1.5 transition-all shadow-xs"
          >
            <Send className="w-3.5 h-3.5" /> Kunlik Telegram Hisobot
          </button>
        </div>
      </div>

      {/* 2. Global Filter Bar */}
      <SuperEngineGlobalFilterBar filter={filter} onChange={onFilterChange} showTopLimit={false} />

      {/* 3. 22 Core Key Performance Indicators */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
            📊 Asosiy Ko‘rsatkichlar (22 ta KPI)
          </h3>
          <span className="text-xs text-slate-500">
            Davr: <b>{filter.period.toUpperCase()}</b>
          </span>
        </div>
        <SuperEngineKPIGrid kpis={kpis} />
      </div>

      {/* 4. Smart Insights & Alert Center Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Smart Insights */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Smart Business Insights & Tavsiyalar
            </h4>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-600">
              AI Powered
            </span>
          </div>

          <div className="space-y-3">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-900 dark:text-white">{ins.title}</span>
                  {ins.metric && (
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {ins.metric}
                    </span>
                  )}
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {ins.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Alerts & Real-time Feed */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-rose-500" />
              Jonli Faoliyat Tasmasi & Xabarlar
            </h4>
            <button
              type="button"
              onClick={() => onNavigateTab('alerts')}
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-0.5"
            >
              Hammasi &rarr;
            </button>
          </div>

          <div className="space-y-2.5">
            {liveFeed.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {item.details}
                    </span>
                    <span className="text-[10px] text-slate-400 block">{item.admin}</span>
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">{item.time}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
