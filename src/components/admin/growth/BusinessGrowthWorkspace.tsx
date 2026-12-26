import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Target,
  Sparkles,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Clock,
  Layers,
  ShoppingBag,
  Users,
  DollarSign,
  BarChart3,
  Calendar,
  ChevronRight,
  Info,
  RefreshCw,
  MessageSquare,
  X,
  Check,
  Shield,
  Eye,
} from 'lucide-react';
import {
  DailyPerformanceSummary,
  GrowthRecommendation,
  GrowthHealthScoreBreakdown,
  AnomalyDetectionAlert,
  GrowthHistoryPoint,
} from '../../../types';
import { growthCoachService, GrowthCoachPayload } from '../../../services/growthCoachService';
import { SetGrowthTargetModal } from './SetGrowthTargetModal';
import { GrowthAiChatModal } from './GrowthAiChatModal';

export interface BusinessGrowthWorkspaceProps {
  onClose?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onNavigateModule?: (module: string) => void;
}

export const BusinessGrowthWorkspace: React.FC<BusinessGrowthWorkspaceProps> = ({
  onClose,
  showToast,
  onNavigateModule,
}) => {
  const [payload, setPayload] = useState<GrowthCoachPayload>(() =>
    growthCoachService.getGrowthPayload()
  );
  const [activeTab, setActiveTab] = useState<'today' | 'recommendations' | 'history' | 'health'>('today');
  const [historyRange, setHistoryRange] = useState<7 | 30 | 90>(30);
  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [selectedRecForDetail, setSelectedRecForDetail] = useState<GrowthRecommendation | null>(null);

  const loadData = (force: boolean = false) => {
    const data = growthCoachService.getGrowthPayload(force);
    setPayload(data);
  };

  useEffect(() => {
    loadData();
    growthCoachService
      .fetchTargetsFromServer()
      .then(() => loadData(true))
      .catch(() => {});
  }, []);

  const formatMoney = (val: number) => {
    return Math.round(val || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
  };

  const handleSaveTarget = async (newTarget: number) => {
    await growthCoachService.updateDailyTargetAsync(payload.summary.date, newTarget, 'Admin');
    showToast?.('Kunlik maqsad serverga va diskka muvaffaqiyatli saqlandi', 'success');
    loadData(true);
  };

  const handleUpdateRecStatus = (rec: GrowthRecommendation, status: GrowthRecommendation['status']) => {
    growthCoachService.updateRecommendationStatus(rec.id, status, 'Admin');
    showToast?.(`Tavsiya holati yangilandi: ${status}`, 'success');
    loadData(true);
  };

  const handleActionClick = (rec: GrowthRecommendation) => {
    if (rec.actionLink && onNavigateModule) {
      onNavigateModule(rec.actionLink.module);
      onClose?.();
    }
  };

  const { summary, healthScore, recommendations, anomalies, history } = payload;

  return (
    <div className="w-full bg-slate-50 dark:bg-stone-950 text-slate-900 dark:text-stone-100 min-h-screen flex flex-col font-sans">
      {/* 1. Header Bar */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-slate-200 dark:border-stone-800 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center font-bold shadow-md shadow-red-500/20">
            <Zap className="w-5 h-5 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-heading font-black text-base sm:text-lg text-slate-900 dark:text-stone-100 tracking-tight">
                🚀 O‘SISH MARKAZI
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                AI Growth Coach
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-stone-400">
              Biznes o‘sishi, kunlik reja, tavsiyalar va real-vaqt kassa tezligi
            </p>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          {/* Refresh */}
          <button
            type="button"
            onClick={() => loadData(true)}
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 flex items-center justify-center cursor-pointer transition-colors"
            title="Yangilash"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {/* AI Chat Advisor */}
          <button
            type="button"
            onClick={() => setIsChatModalOpen(true)}
            className="px-3 py-2 bg-slate-900 dark:bg-stone-100 hover:bg-slate-800 text-white dark:text-slate-900 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>AI Maslahatchi</span>
          </button>

          {/* Change Target */}
          <button
            type="button"
            onClick={() => setIsTargetModalOpen(true)}
            className="px-3 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 text-white rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-md shadow-red-500/20 active:scale-95 cursor-pointer"
          >
            <Target className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Maqsadni o‘zgartirish</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 flex items-center justify-center cursor-pointer transition-colors"
              title="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 p-3.5 sm:p-6 max-w-7xl mx-auto w-full space-y-5">
        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-stone-800 no-scrollbar text-xs font-bold">
          {[
            { id: 'today', label: '🚀 Bugungi o‘sish rejasi' },
            { id: 'recommendations', label: `💡 Tavsiyalar (${recommendations.length})` },
            { id: 'health', label: `🎯 Growth Health (${healthScore.overallScore}/100)` },
            { id: 'history', label: '📈 O‘sish tarixi (Trend)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl whitespace-nowrap cursor-pointer transition-all ${
                activeTab === tab.id
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-white dark:bg-stone-900 text-slate-600 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200 dark:border-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ========================================================
            TAB 1: TODAY'S PERFORMANCE & HOURLY TARGETS
        ======================================================== */}
        {activeTab === 'today' && (
          <div className="space-y-5 animate-in fade-in duration-150">
            {/* Top Overview Cards (Section 2, 5, 15) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Card 1: Bugungi Maqsad */}
              <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 dark:text-stone-400">
                    Bugungi maqsad
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                    <Target className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-stone-100">
                  {formatMoney(summary.todayTarget)}{' '}
                  <span className="text-xs text-slate-400 font-sans font-bold">so‘m</span>
                </p>
                <div className="text-[10px] text-slate-400 font-semibold pt-1">
                  Kecha: {formatMoney(summary.yesterdayRevenue)} so‘m (+{formatMoney(Math.max(0, summary.todayTarget - summary.yesterdayRevenue))} kerak)
                </div>
              </div>

              {/* Card 2: Hozirgi Tushum */}
              <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 dark:text-stone-400">
                    Hozirgi savdo
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {formatMoney(summary.currentRevenue)}{' '}
                  <span className="text-xs font-sans font-bold text-slate-400">so‘m</span>
                </p>
                <div className="text-[10px] text-slate-400 font-semibold pt-1">
                  Bajarildi: <strong>{summary.progressPercent}%</strong> ({summary.currentTransactions} ta xarid)
                </div>
              </div>

              {/* Card 3: Qolgan Summa */}
              <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 dark:text-stone-400">
                    Qolgan summa
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-black font-mono text-rose-600 dark:text-rose-400">
                  {summary.remainingAmount > 0 ? formatMoney(summary.remainingAmount) : 'Maqsad bajarildi!'}{' '}
                  {summary.remainingAmount > 0 && <span className="text-xs font-sans font-bold text-slate-400">so‘m</span>}
                </p>
                <div className="text-[10px] text-slate-400 font-semibold pt-1">
                  Qolgan vaqt: ~{summary.remainingHours} soat ({formatMoney(summary.requiredHourlyRate)} so‘m/soat)
                </div>
              </div>

              {/* Card 4: O'rtacha Chek */}
              <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 dark:text-stone-400">
                    O‘rtacha chek
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-stone-100">
                  {formatMoney(summary.currentAverageCheck)}{' '}
                  <span className="text-xs text-slate-400 font-sans font-bold">so‘m</span>
                </p>
                <div className="text-[10px] text-slate-400 font-semibold pt-1">
                  Kechagi chek: {formatMoney(summary.yesterdayAverageCheck)} so‘m
                </div>
              </div>
            </div>

            {/* Live Progress Bar with Pace Indicator (Section 5) */}
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="font-heading font-black text-sm text-slate-900 dark:text-stone-100">
                    Kunlik Progress & Tezlik
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-stone-400">
                    {summary.paceMessage}
                  </p>
                </div>
                <span className="font-mono font-black text-base text-red-600 bg-red-500/10 px-3 py-1 rounded-xl border border-red-500/20">
                  {summary.progressPercent}%
                </span>
              </div>

              <div className="w-full h-4 bg-slate-100 dark:bg-stone-800 rounded-full overflow-hidden p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    summary.progressPercent >= 100
                      ? 'bg-linear-to-r from-emerald-500 to-teal-500'
                      : 'bg-linear-to-r from-amber-500 via-rose-500 to-red-600'
                  }`}
                  style={{ width: `${Math.min(summary.progressPercent, 100)}%` }}
                />
              </div>
            </div>

            {/* Soatlik Targetlar Taqsimoti (Section 6) */}
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading font-black text-sm text-slate-900 dark:text-stone-100 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-red-600" />
                    <span>SOATLIK TARGET VA BOSQICHLAR</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-stone-400">
                    Do‘konning kun davomidagi tarixiy savdo oqimi ulushi asosida
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {summary.hourlyTargets.map((ht, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-stone-800/60 border border-slate-200 dark:border-stone-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-700 dark:text-stone-300">{ht.rangeLabel}</span>
                      <span className="font-mono text-slate-400">{ht.expectedSharePercent}%</span>
                    </div>

                    <div className="flex items-baseline justify-between">
                      <span className="text-[11px] text-slate-400 font-sans">Reja:</span>
                      <strong className="font-mono text-xs text-slate-900 dark:text-stone-100">
                        {formatMoney(ht.expectedPeriodRevenue)} so‘m
                      </strong>
                    </div>

                    <div className="flex items-baseline justify-between text-[11px]">
                      <span className="text-slate-400 font-sans">Kümülyativ:</span>
                      <span className="font-mono text-slate-600 dark:text-stone-300">
                        {formatMoney(ht.expectedCumulativeRevenue)} so‘m
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Kun Yakuni Natijasi (agar kun yopilgan bo'lsa - Section 17 & 18) */}
            {summary.isDayClosed && summary.dayClosedResult && (
              <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-stone-900 text-white rounded-3xl p-5 sm:p-6 border border-emerald-500/30 space-y-4 shadow-xl">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">🏆</span>
                    <div>
                      <h3 className="font-heading font-black text-lg text-emerald-300">
                        KUN YAKUNI: MAQSAD BAJARILDI!
                      </h3>
                      <p className="text-xs text-slate-300">
                        Jami savdo: {formatMoney(summary.dayClosedResult.actualRevenue)} so‘m ({summary.dayClosedResult.achievementPercent}%)
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/40">
                    +{formatMoney(summary.dayClosedResult.difference)} so‘m oshirildi
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
                  <div className="bg-white/5 rounded-2xl p-3 border border-white/10 space-y-1.5">
                    <span className="font-bold text-emerald-300 block">✨ Bugun nima yaxshi ishladi?</span>
                    <ul className="space-y-1 list-disc list-inside text-slate-300 text-[11px]">
                      {summary.dayClosedResult.threeWins.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-white/5 rounded-2xl p-3 border border-white/10 space-y-1.5">
                    <span className="font-bold text-amber-300 block">🎯 Ertangi maqsad tavsiyasi:</span>
                    <p className="text-xs font-mono font-bold text-white">
                      {formatMoney(summary.dayClosedResult.tomorrowRecommendedTarget)} so‘m
                    </p>
                    <ul className="space-y-1 list-disc list-inside text-slate-300 text-[11px]">
                      {summary.dayClosedResult.threeTomorrowTips.map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 2: ALL RECOMMENDATIONS (DATA -> WHY -> ACTION)
        ======================================================== */}
        {activeTab === 'recommendations' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* Anomaly Alerts if any */}
            {anomalies.length > 0 && (
              <div className="space-y-2">
                {anomalies.map((anom) => (
                  <div
                    key={anom.id}
                    className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-3 text-xs"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <strong className="text-amber-900 dark:text-amber-200 font-bold block">
                        {anom.title}
                      </strong>
                      <p className="text-amber-800 dark:text-amber-300 text-[11px]">
                        {anom.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Recommendations List */}
            <div className="space-y-3.5">
              {recommendations.map((rec) => {
                const isCompleted = rec.status === 'COMPLETED';
                const isDismissed = rec.status === 'DISMISSED';

                return (
                  <div
                    key={rec.id}
                    className={`bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border transition-all ${
                      rec.priority === 'HIGH'
                        ? 'border-red-200 dark:border-red-900/50 shadow-sm'
                        : 'border-slate-200 dark:border-stone-800 shadow-2xs'
                    } ${isCompleted ? 'opacity-70 bg-emerald-50/20' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                            rec.priority === 'HIGH'
                              ? 'bg-red-500/10 text-red-600 border border-red-500/20'
                              : rec.priority === 'MEDIUM'
                              ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                              : 'bg-blue-500/10 text-blue-600 border border-blue-500/20'
                          }`}
                        >
                          {rec.priority} PRIORITY
                        </span>
                        <span className="text-xs font-mono text-slate-400">
                          Ishonch: {rec.confidencePercent}% ({rec.confidenceLevel})
                        </span>
                      </div>

                      {/* Status Badges */}
                      <div className="flex items-center gap-1.5">
                        {isCompleted && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            ✓ Bajarildi
                          </span>
                        )}
                        {isDismissed && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold">
                            ✕ Rad etilgan
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 space-y-1.5">
                      <h4 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                        {rec.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-stone-300 leading-relaxed">
                        <strong className="text-slate-800 dark:text-stone-200 font-bold">Nima qilish kerak:</strong>{' '}
                        {rec.action}
                      </p>
                    </div>

                    {/* Problem & Why Details */}
                    <div className="mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-stone-800/60 border border-slate-100 dark:border-stone-800 text-xs space-y-1">
                      <div className="text-[11px] text-slate-500 dark:text-stone-400">
                        <strong>Muammo & Sabab:</strong> {rec.problem} {rec.reason}
                      </div>

                      {/* Evidence */}
                      <div className="flex items-center gap-2 pt-1 flex-wrap text-[10px] font-mono text-slate-400">
                        {rec.evidence.map((ev, i) => (
                          <span key={i} className="bg-white dark:bg-stone-900 px-2 py-0.5 rounded border border-slate-200 dark:border-stone-700">
                            {ev.metric}: <strong>{String(ev.todayValue || ev.yesterdayValue)}</strong>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="mt-3.5 pt-2 border-t border-slate-100 dark:border-stone-800 flex items-center justify-between gap-2 flex-wrap text-xs">
                      <div className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 text-[11px]">
                        <TrendingUp className="w-3.5 h-3.5" />
                        <span>
                          Taxminiy ta’sir: +{formatMoney(rec.expectedImpactMin)} – {formatMoney(rec.expectedImpactMax)} so‘m
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isCompleted && !isDismissed && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateRecStatus(rec, 'DISMISSED')}
                              className="px-2.5 py-1 text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
                            >
                              O‘tkazib yuborish
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateRecStatus(rec, 'COMPLETED')}
                              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Bajardim</span>
                            </button>
                          </>
                        )}

                        {rec.actionLink && (
                          <button
                            type="button"
                            onClick={() => handleActionClick(rec)}
                            className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer shadow-xs"
                          >
                            <span>{rec.actionLink.label}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 3: GROWTH HEALTH SCORE (0 - 100) (Section 20)
        ======================================================== */}
        {activeTab === 'health' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-linear-to-tr from-amber-400 via-rose-500 to-red-600 text-white font-heading font-black text-2xl flex items-center justify-center shadow-lg shadow-red-500/20">
                    {healthScore.overallScore}
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-lg text-slate-900 dark:text-stone-100">
                      Growth Health Score: {healthScore.overallScore} / 100
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-stone-400">
                      Biznes salomatligi va o‘sish ko‘rsatkichi: <strong>{healthScore.grade}</strong>
                    </p>
                  </div>
                </div>
              </div>

              {/* 5 Components Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 text-xs">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Savdo o‘sishi (25%)</span>
                    <span className="font-mono">{healthScore.salesGrowthScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div className="h-full bg-red-600 rounded-full" style={{ width: `${healthScore.salesGrowthScore}%` }} />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Xaridorlar oqimi (20%)</span>
                    <span className="font-mono">{healthScore.customerGrowthScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: `${healthScore.customerGrowthScore}%` }} />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>O‘rtacha chek (20%)</span>
                    <span className="font-mono">{healthScore.averageCheckScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-500 rounded-full" style={{ width: `${healthScore.averageCheckScore}%` }} />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Rentabellik & Marja (20%)</span>
                    <span className="font-mono">{healthScore.profitMarginScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${healthScore.profitMarginScore}%` }} />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Ombor salomatligi (15%)</span>
                    <span className="font-mono">{healthScore.inventoryHealthScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div className="h-full bg-purple-500 rounded-full" style={{ width: `${healthScore.inventoryHealthScore}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 4: GROWTH HISTORY & TREND (Section 19)
        ======================================================== */}
        {activeTab === 'history' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-stone-800 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                    O‘sish Tarixi & Target vs Actual
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-stone-400">
                    Kunlik reja bajarilishi va savdo dinamikasi
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold">
                  {[7, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setHistoryRange(d as any)}
                      className={`px-3 py-1 rounded-xl cursor-pointer ${
                        historyRange === d
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-100 dark:bg-stone-800 text-slate-600'
                      }`}
                    >
                      {d} kun
                    </button>
                  ))}
                </div>
              </div>

              {/* History Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-stone-800 text-[11px] text-slate-400 uppercase font-mono">
                      <th className="py-2.5 px-3">Sana</th>
                      <th className="py-2.5 px-3">Maqsad</th>
                      <th className="py-2.5 px-3">Amaldagi savdo</th>
                      <th className="py-2.5 px-3">Bajarilish</th>
                      <th className="py-2.5 px-3">O‘rtacha chek</th>
                      <th className="py-2.5 px-3">Xaridorlar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800/60 font-mono">
                    {history.slice(-historyRange).map((hp, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-stone-800/40">
                        <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-stone-200 font-sans">
                          {hp.date}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {formatMoney(hp.targetRevenue)} so‘m
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-600">
                          {formatMoney(hp.actualRevenue)} so‘m
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              hp.achievementPercent >= 100
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {hp.achievementPercent}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-stone-300">
                          {formatMoney(hp.averageCheck)} so‘m
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-stone-300">
                          {hp.customerCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Target Setting Modal */}
      {isTargetModalOpen && (
        <SetGrowthTargetModal
          isOpen={isTargetModalOpen}
          onClose={() => setIsTargetModalOpen(false)}
          summary={summary}
          onSaveTarget={handleSaveTarget}
          showToast={showToast}
        />
      )}

      {/* AI Advisor Chat Modal */}
      {isChatModalOpen && (
        <GrowthAiChatModal
          isOpen={isChatModalOpen}
          onClose={() => setIsChatModalOpen(false)}
          summary={summary}
          recommendations={recommendations}
        />
      )}
    </div>
  );
};
