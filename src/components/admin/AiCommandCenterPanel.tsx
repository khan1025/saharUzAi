import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Package,
  Clock,
  Truck,
  CheckSquare,
  Lightbulb,
  Activity,
  ExternalLink,
  Calendar,
  CheckCircle2,
  FileText,
  DollarSign,
} from 'lucide-react';
import {
  saharAiClient,
  AiCommandCenterSummary,
  AlertPriorityLevel,
} from '../../services/saharAiClient';

interface AiCommandCenterPanelProps {
  onNavigateModule?: (targetTab: string, isSuperEngineTab?: boolean) => void;
  onSwitchAiTab?: (tab: 'chat' | 'command' | 'tasks' | 'approvals' | 'insights' | 'history') => void;
}

function getPriorityStyle(priority: AlertPriorityLevel): { text: string; bg: string; label: string } {
  switch (priority) {
    case 'CRITICAL':
      return {
        text: 'text-red-700 dark:text-red-400',
        bg: 'bg-red-500/10 border-red-500/30',
        label: 'CRITICAL',
      };
    case 'HIGH':
      return {
        text: 'text-orange-700 dark:text-orange-400',
        bg: 'bg-orange-500/10 border-orange-500/30',
        label: 'HIGH',
      };
    case 'MEDIUM':
      return {
        text: 'text-amber-700 dark:text-amber-400',
        bg: 'bg-amber-500/10 border-amber-500/30',
        label: 'MEDIUM',
      };
    case 'LOW':
      return {
        text: 'text-blue-700 dark:text-blue-400',
        bg: 'bg-blue-500/10 border-blue-500/30',
        label: 'LOW',
      };
    default:
      return {
        text: 'text-zinc-600 dark:text-zinc-400',
        bg: 'bg-zinc-500/10 border-zinc-500/20',
        label: 'INFO',
      };
  }
}

export const AiCommandCenterPanel: React.FC<AiCommandCenterPanelProps> = ({
  onNavigateModule,
  onSwitchAiTab,
}) => {
  const [dateFilter, setDateFilter] = useState<string>('');
  const [summary, setSummary] = useState<AiCommandCenterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCommandCenter = useCallback(async (overrideDate?: string) => {
    setLoading(true);
    setErrorMsg(null);
    const targetDate = overrideDate !== undefined ? overrideDate : dateFilter;
    const res = await saharAiClient.getCommandCenter(targetDate || undefined);
    if (res.success && res.commandCenter) {
      setSummary(res.commandCenter);
    } else {
      setErrorMsg(res.error || 'Command Center ma’lumotlarini yuklab bo‘lmadi');
    }
    setLoading(false);
  }, [dateFilter]);

  useEffect(() => {
    loadCommandCenter();
  }, [loadCommandCenter]);

  const handleNavigate = (targetTab?: string, isSuperEngineTab?: boolean) => {
    if (!targetTab) return;
    if (targetTab === 'sahar_ai') {
      onSwitchAiTab?.('approvals');
      return;
    }
    if (onNavigateModule) {
      onNavigateModule(targetTab, isSuperEngineTab);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-zinc-50/40 dark:bg-zinc-950">
      {/* Header & Controls */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
            AI Command Center — Yagona Boshqaruv Markazi
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
            {summary
              ? `Sana: ${summary.dateFilter} · Oxirgi sinxron: ${new Date(summary.lastSyncedAt).toLocaleTimeString('uz-UZ', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}`
              : 'Real baza ma’lumotlari yuklanmoqda...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs">
            <Calendar className="w-3.5 h-3.5 text-zinc-500" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-transparent text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => loadCommandCenter()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {summary && (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <button
              type="button"
              onClick={() => onSwitchAiTab?.('approvals')}
              className="text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 hover:border-purple-400 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-medium text-zinc-500">Tasdiq kutmoqda</div>
              <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
                {summary.counts.pendingApprovals}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-purple-600 dark:text-purple-400 mt-0.5">
                Nakladnoy: {summary.counts.pendingInvoices}
              </div>
            </button>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
              <div className="text-[11px] font-medium text-zinc-500">Kritik ogohlantirish</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                  summary.counts.criticalTotal > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {summary.counts.criticalTotal}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                Jami alert: {summary.counts.businessAlerts}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
              <div className="text-[11px] font-medium text-zinc-500">Ombor xavfi</div>
              <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {summary.counts.inventoryWarnings}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">Kam yoki tugagan</div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
              <div className="text-[11px] font-medium text-zinc-500">Kechikkan buyurtma</div>
              <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
                {summary.counts.delayedOrders}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">Faol kechikishlar</div>
            </div>

            <button
              type="button"
              onClick={() => onSwitchAiTab?.('tasks')}
              className="text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 hover:border-purple-400 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-medium text-zinc-500">Faol vazifalar</div>
              <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
                {summary.counts.uncompletedTasks}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                Muddati o‘tgan: {summary.counts.overdueTasks}
              </div>
            </button>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
              <div className="text-[11px] font-medium text-zinc-500">Tizim SSoT Holati</div>
              <div
                className={`text-sm font-bold mt-1.5 ${
                  summary.systemHealth.status === 'HEALTHY'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : summary.systemHealth.status === 'CRITICAL'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {summary.systemHealth.status}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                Farq: {summary.systemHealth.differenceUzs.toLocaleString()} so‘m
              </div>
            </div>
          </div>

          {/* 10 Live Sections in Clean 2-Column SaaS Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Pending Approvals & 2. Pending Invoices */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  <span>Tasdiqlash navbati & Nakladnoylar</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchAiTab?.('approvals')}
                  className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Barchasini ochish</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-4 font-mono tabular-nums">
                <span>Kutilayotgan amallar: {summary.counts.pendingApprovals}</span>
                <span>·</span>
                <span>Kutilayotgan nakladnoylar: {summary.counts.pendingInvoices}</span>
              </div>
              {summary.pendingApprovals.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">Tasdiq kutayotgan amal yo‘q.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {summary.pendingApprovals.slice(0, 5).map((act) => (
                    <div key={act.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{act.title}</div>
                        <div className="text-[11px] font-mono text-zinc-500 truncate">{act.actionType} · {act.requestedByName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSwitchAiTab?.('approvals')}
                        className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Ko‘rish
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Business Alerts (Deduplicated) */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <span>Biznes Ogohlantirishlari ({summary.businessAlerts.length})</span>
                </div>
              </div>
              {summary.businessAlerts.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">Muhim biznes ogohlantirishlari aniqlanmadi.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-64 overflow-y-auto">
                  {summary.businessAlerts.slice(0, 8).map((al) => {
                    const st = getPriorityStyle(al.priority);
                    return (
                      <div key={al.id} className="py-2 flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${st.bg} ${st.text}`}>
                              {st.label}
                            </span>
                            <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{al.title}</span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{al.details}</p>
                        </div>
                        {al.targetTab && (
                          <button
                            type="button"
                            onClick={() => handleNavigate(al.targetTab, al.isSuperEngineTab)}
                            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0 cursor-pointer"
                            title="Tegishli bo‘limga o‘tish"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4. Inventory Warnings */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <Package className="w-4 h-4 text-amber-600" />
                  <span>Ombor qoldiq xavflari ({summary.inventoryWarnings.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('inventory', true)}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <span>Ombor</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              {summary.inventoryWarnings.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">Ombor qoldiqlari barqaror.</p>
              ) : (
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                        <th className="text-left py-1.5 font-semibold">Mahsulot</th>
                        <th className="text-right py-1.5 font-semibold">Qoldiq</th>
                        <th className="text-right py-1.5 font-semibold">Minimal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {summary.inventoryWarnings.slice(0, 8).map((w) => (
                        <tr key={w.productId}>
                          <td className="py-1.5 pr-2 font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[190px]">
                            {w.name}
                          </td>
                          <td
                            className={`py-1.5 text-right font-mono tabular-nums font-bold ${
                              w.currentStock <= 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {w.currentStock} {w.unit}
                          </td>
                          <td className="py-1.5 text-right font-mono tabular-nums text-zinc-400">
                            {w.threshold} {w.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 5. Delayed Orders */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <Clock className="w-4 h-4 text-orange-600" />
                  <span>Kechikayotgan buyurtmalar ({summary.delayedOrders.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('orders', true)}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <span>Buyurtmalar</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              {summary.delayedOrders.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">Kechikayotgan buyurtmalar yo‘q.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-56 overflow-y-auto">
                  {summary.delayedOrders.slice(0, 6).map((ord) => (
                    <div key={ord.orderId} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          #{ord.orderNumber} · {ord.customerName}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                          {ord.status} · {ord.ageMinutes} daqiqa kutmoqda
                        </div>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                        {ord.total.toLocaleString()} so‘m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 6. Financial Warnings & 7. Supplier Obligations */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Moliya va Yetkazib beruvchi qarzlar</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('finance', true)}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1 cursor-pointer"
                >
                  <span>Moliya</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {summary.financialWarnings.length > 0 && (
                <div className="space-y-1.5">
                  {summary.financialWarnings.slice(0, 4).map((fw) => (
                    <div key={fw.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2 text-xs">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{fw.title}</div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">{fw.details}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Yetkazib beruvchi majburiyatlari ({summary.supplierObligations.length})</span>
                </div>
                {summary.supplierObligations.length === 0 ? (
                  <p className="text-xs text-zinc-400">Ochiq qarzlar yo‘q.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {summary.supplierObligations.slice(0, 5).map((sup) => (
                      <div key={sup.supplierId} className="py-1.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{sup.name}</span>
                        <span className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400 shrink-0">
                          {sup.currentDebt.toLocaleString()} so‘m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 8. Uncompleted Tasks & 9. AI Advisor Recommendations */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <CheckSquare className="w-4 h-4 text-blue-600" />
                  <span>Vazifalar ({summary.uncompletedTasks.length}) & AI Tavsiyalar</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchAiTab?.('tasks')}
                  className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                >
                  Vazifalarga o‘tish
                </button>
              </div>

              {summary.uncompletedTasks.length > 0 ? (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {summary.uncompletedTasks.slice(0, 4).map((t) => (
                    <div key={t.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{t.title}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] shrink-0 ${
                          t.status === 'OVERDUE' ? 'text-red-600 font-bold' : 'text-zinc-500'
                        }`}
                      >
                        {t.dueDate} {t.dueTime}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-400">Tugallanmagan vazifalar yo‘q.</p>
              )}

              {summary.recommendations.length > 0 && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                      AI Maslahatchi ({summary.recommendations.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => onSwitchAiTab?.('insights')}
                      className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                    >
                      Batafsil
                    </button>
                  </div>
                  {summary.recommendations.slice(0, 2).map((rec) => (
                    <div key={rec.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2 text-xs">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{rec.title}</div>
                      <div className="text-[11px] text-zinc-500 mt-0.5 line-clamp-2">{rec.recommendedAction}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 10. System Health & Recent AI Activity */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                <Activity className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
                <span>Tizim salomatligi & So‘nggi AI harakatlari</span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  SSoT: {summary.systemHealth.ssotConsistent ? 'MOS' : 'TAFOVUT'}
                </span>
                <span>Anomaliyalar: {summary.systemHealth.anomaliesCount}</span>
                <span>AI Xatolar: {summary.systemHealth.recentAiErrorsCount}</span>
              </div>
            </div>

            {summary.recentAiActivities.length === 0 ? (
              <div className="text-xs text-zinc-400 flex items-center gap-2 py-2">
                <FileText className="w-3.5 h-3.5" />
                <span>Hali AI audit faoliyati qayd etilmagan.</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                      <th className="text-left py-1.5 font-semibold">Hodisa</th>
                      <th className="text-left py-1.5 font-semibold">Xodim</th>
                      <th className="text-left py-1.5 font-semibold">Tafsilot</th>
                      <th className="text-right py-1.5 font-semibold">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {summary.recentAiActivities.slice(0, 8).map((log) => (
                      <tr key={log.id}>
                        <td className="py-1.5 pr-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                          {log.eventType}
                        </td>
                        <td className="py-1.5 pr-2 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="py-1.5 pr-2 text-zinc-600 dark:text-zinc-400 max-w-md truncate">
                          {log.details}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleTimeString('uz-UZ', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
