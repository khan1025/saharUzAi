import React, { useState } from 'react';
import {
  TrendingUp,
  Sparkles,
  ArrowRight,
  ChevronRight,
  Target,
  Edit3,
  Clock,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { DailyPerformanceSummary, GrowthRecommendation } from '../../../types';

export interface GrowthCoachHeroCardProps {
  summary?: DailyPerformanceSummary;
  primaryRecommendation?: GrowthRecommendation;
  onOpenDetails: () => void;
  onEditTarget: () => void;
  onExecuteRecommendation?: (rec: GrowthRecommendation) => void;
}

export const GrowthCoachHeroCard: React.FC<GrowthCoachHeroCardProps> = ({
  summary: incomingSummary,
  primaryRecommendation,
  onOpenDetails,
  onEditTarget,
  onExecuteRecommendation,
}) => {
  const [isExplaining, setIsExplaining] = useState(false);

  const summary: DailyPerformanceSummary = incomingSummary || {
    date: '',
    yesterdayRevenue: 0,
    yesterdayCustomerCount: 0,
    yesterdayAverageCheck: 0,
    todayTarget: 0,
    recommendedTarget: 0,
    isManualOverride: false,
    targetSourceDescription: 'Savdo tarixi yetarli emas',
    currentRevenue: 0,
    progressPercent: 0,
    remainingAmount: 0,
    paceStatus: 'AHEAD',
    paceMessage: '⚪ Maqsad belgilanmagan — Maqsadni qo‘lda kiriting',
    currentCustomerCount: 0,
    currentAverageCheck: 0,
    currentTransactions: 0,
    currentProfit: 0,
    currentExpenses: 0,
    hourlyTargets: [],
    remainingHours: 0,
    requiredHourlyRate: 0,
    isDayClosed: false,
  };

  const formatMoney = (val: number) => {
    return Math.round(val || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
  };

  // Determine Pace badge
  const getPaceBadge = () => {
    switch (summary?.paceStatus) {
      case 'AHEAD':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Rejadan oldinda
          </span>
        );
      case 'SLIGHTLY_BEHIND':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            Rejadan biroz ortda
          </span>
        );
      case 'NEEDS_ACCELERATION':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/25 text-rose-300 border border-rose-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            Tezlikni oshirish kerak
          </span>
        );
    }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-slate-950 via-stone-900 to-slate-900 text-white p-4 sm:p-5 shadow-xl border border-slate-800/80 transition-all">
      {/* Decorative ambient glowing accents */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-rose-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-3 flex-wrap relative z-10 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-linear-to-tr from-rose-500 to-red-600 flex items-center justify-center shadow-md shadow-red-500/30 text-white shrink-0">
            <Zap className="w-4.5 h-4.5 stroke-[2.4]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-black text-sm sm:text-base tracking-tight text-white flex items-center gap-1.5">
                <span>🚀</span>
                <span>O‘SISH MARKAZI</span>
              </h2>
              {getPaceBadge()}
            </div>
            <p className="text-[11px] text-slate-300 font-medium">
              Daily Growth Coach & Performance Intelligence
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEditTarget}
            className="px-2.5 py-1 bg-white/10 hover:bg-white/15 active:scale-95 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-2xs"
            title="Maqsadni o‘zgartirish"
          >
            <Edit3 className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">Maqsadni o‘zgartirish</span>
          </button>

          <button
            type="button"
            onClick={onOpenDetails}
            className="px-3 py-1 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-xl text-xs font-black transition-all flex items-center gap-1 shadow-md shadow-red-600/30 active:scale-95 cursor-pointer"
          >
            <span>Batafsil tahlil</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main KPI & Target Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3.5 relative z-10">
        {/* Yesterday */}
        <div className="bg-white/5 rounded-2xl p-2.5 sm:p-3 border border-white/5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Kecha
          </span>
          <p className="font-heading font-black text-sm sm:text-base text-slate-200 mt-0.5 font-mono truncate">
            {formatMoney(summary.yesterdayRevenue)}{' '}
            <span className="text-[10px] text-slate-400 font-sans font-bold">so‘m</span>
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            {summary.yesterdayCustomerCount} xaridor • {formatMoney(summary.yesterdayAverageCheck)} o‘rtacha
          </span>
        </div>

        {/* Today Target */}
        <div className="bg-white/5 rounded-2xl p-2.5 sm:p-3 border border-white/5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold block">
              Bugungi maqsad
            </span>
            {summary.isManualOverride && (
              <span className="text-[9px] text-amber-400 font-mono font-bold bg-amber-400/20 px-1 rounded">
                Manual
              </span>
            )}
          </div>
          <p className="font-heading font-black text-sm sm:text-base text-amber-300 mt-0.5 font-mono truncate">
            {formatMoney(summary.todayTarget)}{' '}
            <span className="text-[10px] text-slate-400 font-sans font-bold">so‘m</span>
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            Kerak: +{formatMoney(Math.max(0, summary.todayTarget - summary.yesterdayRevenue))} so‘m
          </span>
        </div>

        {/* Current Revenue */}
        <div className="bg-white/5 rounded-2xl p-2.5 sm:p-3 border border-white/5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Hozirgi savdo
          </span>
          <p className="font-heading font-black text-sm sm:text-base text-emerald-400 mt-0.5 font-mono truncate">
            {formatMoney(summary.currentRevenue)}{' '}
            <span className="text-[10px] text-slate-400 font-sans font-bold">so‘m</span>
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            {summary.currentTransactions} ta chek • {summary.currentCustomerCount} xaridor
          </span>
        </div>

        {/* Remaining Amount */}
        <div className="bg-white/5 rounded-2xl p-2.5 sm:p-3 border border-white/5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Qolgan summa
          </span>
          <p className="font-heading font-black text-sm sm:text-base text-rose-300 mt-0.5 font-mono truncate">
            {summary.remainingAmount > 0 ? formatMoney(summary.remainingAmount) : 'Bajarildi 🎉'}{' '}
            {summary.remainingAmount > 0 && (
              <span className="text-[10px] text-slate-400 font-sans font-bold">so‘m</span>
            )}
          </p>
          <span className="text-[10px] text-slate-400 block mt-0.5 truncate">
            {summary.remainingHours} soat • ~{formatMoney(summary.requiredHourlyRate)} so‘m/soat
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1 relative z-10 pt-1 pb-3">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="text-slate-300 flex items-center gap-1.5 text-[11px]">
            <span>Progress:</span>
            <strong className="text-white font-mono">{formatMoney(summary.currentRevenue)}</strong>
            <span className="text-slate-500">/</span>
            <span className="text-slate-300 font-mono">{formatMoney(summary.todayTarget)} so‘m</span>
          </span>
          <span
            className={`font-mono font-black text-xs px-2 py-0.5 rounded-lg ${
              summary.progressPercent >= 100
                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
            }`}
          >
            {summary.progressPercent}%
          </span>
        </div>

        <div className="w-full h-3 bg-white/10 rounded-full overflow-hidden p-0.5 border border-white/10">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              summary.progressPercent >= 100
                ? 'bg-linear-to-r from-emerald-500 to-teal-400 shadow-sm shadow-emerald-500/50'
                : summary.progressPercent >= 60
                ? 'bg-linear-to-r from-amber-500 via-rose-500 to-red-500 shadow-sm shadow-red-500/50'
                : 'bg-linear-to-r from-rose-600 to-red-600 shadow-sm shadow-rose-600/50'
            }`}
            style={{ width: `${Math.min(summary.progressPercent, 100)}%` }}
          />
        </div>
      </div>

      {/* Primary Actionable Recommendation (Section 2 & 8) */}
      {primaryRecommendation && (
        <div className="bg-linear-to-r from-white/10 via-white/5 to-white/10 rounded-2xl p-3.5 border border-white/15 relative z-10 space-y-2 mt-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center text-xs font-bold">
                💡
              </div>
              <span className="font-heading font-black text-xs text-amber-300 uppercase tracking-wide">
                BUGUNGI ASOSIY TAVSIYA
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/10 text-slate-300">
                Ishonch: {primaryRecommendation.confidencePercent}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsExplaining(!isExplaining)}
              className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer transition-colors"
            >
              {isExplaining ? 'Asosni yashirish ▲' : 'Nima uchun? ▼'}
            </button>
          </div>

          <p className="text-xs text-slate-100 font-medium leading-relaxed">
            <strong className="text-white font-bold">{primaryRecommendation.title}:</strong>{' '}
            {primaryRecommendation.action}
          </p>

          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap text-[11px]">
            <div className="text-emerald-300 font-bold flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {primaryRecommendation.expectedImpactMax > 0
                  ? `Taxminiy ta’sir: +${formatMoney(primaryRecommendation.expectedImpactMin)} – ${formatMoney(primaryRecommendation.expectedImpactMax)} so‘m`
                  : (primaryRecommendation.impactDescription || 'Ta’sirni oldindan aniq baholab bo‘lmaydi')}
              </span>
            </div>

            {primaryRecommendation.actionLink && onExecuteRecommendation && (
              <button
                type="button"
                onClick={() => onExecuteRecommendation(primaryRecommendation)}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-900 rounded-lg text-[11px] font-black transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-xs"
              >
                <span>{primaryRecommendation.actionLink.label}</span>
              </button>
            )}
          </div>

          {/* Explanation Dropdown (Section 12) */}
          {isExplaining && (
            <div className="p-3 bg-black/40 rounded-xl border border-white/10 text-xs text-slate-300 space-y-1.5 animate-in fade-in duration-150">
              <span className="font-bold text-amber-300 block text-[11px]">
                📊 AI Tahlil Asosi & Sababi:
              </span>
              <p className="text-[11px] text-slate-300">{primaryRecommendation.reason}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 text-[10px] font-mono">
                {primaryRecommendation.evidence.map((ev, i) => (
                  <div key={i} className="bg-white/5 p-1.5 rounded-lg border border-white/5">
                    <span className="text-slate-400 block">{ev.metric}:</span>
                    <span className="text-white font-bold">{String(ev.todayValue || ev.yesterdayValue)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
