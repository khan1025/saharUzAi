import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckSquare,
  Sunrise,
  ShoppingCart,
  CreditCard,
  Plus,
  RefreshCw,
  CheckCircle2,
  Trash2,
  Send,
  AlertTriangle,
  ExternalLink,
  Clock,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  saharAiClient,
  AiTaskRecord,
  AiTaskRecurrence,
  AiTaskStatus,
  AlertPriorityLevel,
  AiDailyBriefing,
  AiDailyBriefingConfig,
  AiSmartReorderPlan,
  AiPosClosingSummary,
  AiShiftHandoverReport,
  AiActionRequest,
} from '../../services/saharAiClient';
import { useApp } from '../../context/AppContext';

type OpsSubTab = 'tasks' | 'briefings' | 'reordering' | 'pos_closing';

interface AiTasksAndOpsPanelProps {
  onActionPrepared?: (action: AiActionRequest) => void;
  onNavigateModule?: (targetTab: string, isSuperEngineTab?: boolean) => void;
  onSwitchAiTab?: (tab: 'chat' | 'command' | 'tasks' | 'approvals' | 'insights' | 'history') => void;
}

const SUB_TABS: Array<{ id: OpsSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'tasks', label: 'Vazifalar', icon: CheckSquare },
  { id: 'briefings', label: 'Kunlik Menejer', icon: Sunrise },
  { id: 'reordering', label: 'Zaxira Rejasi', icon: ShoppingCart },
  { id: 'pos_closing', label: 'Kassa va Smena', icon: CreditCard },
];

export const AiTasksAndOpsPanel: React.FC<AiTasksAndOpsPanelProps> = ({
  onActionPrepared,
  onNavigateModule,
  onSwitchAiTab,
}) => {
  const { showToast } = useApp();
  const [subTab, setSubTab] = useState<OpsSubTab>('tasks');

  // --- Tasks state ---
  const [tasks, setTasks] = useState<AiTaskRecord[]>([]);
  const [taskFilterStatus, setTaskFilterStatus] = useState<AiTaskStatus | 'ALL'>('ALL');
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskDueTime, setNewTaskDueTime] = useState('18:00');
  const [newTaskPriority, setNewTaskPriority] = useState<AlertPriorityLevel>('MEDIUM');
  const [newTaskRecurrence, setNewTaskRecurrence] = useState<AiTaskRecurrence>('NONE');
  const [creatingTask, setCreatingTask] = useState(false);

  // --- Daily Manager (Briefings) state ---
  const [briefings, setBriefings] = useState<AiDailyBriefing[]>([]);
  const [briefingConfig, setBriefingConfig] = useState<AiDailyBriefingConfig | null>(null);
  const [loadingBriefings, setLoadingBriefings] = useState(false);
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [savingBriefingCfg, setSavingBriefingCfg] = useState(false);

  // --- Smart Reordering state ---
  const [horizonDays, setHorizonDays] = useState<7 | 14 | 30>(14);
  const [reorderPlan, setReorderPlan] = useState<AiSmartReorderPlan | null>(null);
  const [loadingReorder, setLoadingReorder] = useState(false);
  const [preparingPoFor, setPreparingPoFor] = useState<string | null>(null);

  // --- POS Closing & Shift Handover state ---
  const [closingDate, setClosingDate] = useState('');
  const [actualCashInput, setActualCashInput] = useState('');
  const [posClosing, setPosClosing] = useState<AiPosClosingSummary | null>(null);
  const [shiftReports, setShiftReports] = useState<AiShiftHandoverReport[]>([]);
  const [handoverNotes, setHandoverNotes] = useState('');
  const [loadingPos, setLoadingPos] = useState(false);
  const [generatingHandover, setGeneratingHandover] = useState(false);
  const [preparingPosAction, setPreparingPosAction] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoadingTasks(true);
    const list = await saharAiClient.listTasks(
      taskFilterStatus === 'ALL' ? undefined : { status: taskFilterStatus }
    );
    setTasks(list);
    setLoadingTasks(false);
  }, [taskFilterStatus]);

  const loadBriefings = useCallback(async () => {
    setLoadingBriefings(true);
    const res = await saharAiClient.getBriefings(14);
    if (res.success) {
      setBriefings(res.briefings || []);
      if (res.config) setBriefingConfig(res.config);
    }
    setLoadingBriefings(false);
  }, []);

  const loadReorder = useCallback(async () => {
    setLoadingReorder(true);
    const res = await saharAiClient.getReorderPlan(horizonDays);
    if (res.success && res.plan) {
      setReorderPlan(res.plan);
    }
    setLoadingReorder(false);
  }, [horizonDays]);

  const loadPosClosing = useCallback(async () => {
    setLoadingPos(true);
    const parsedCash = actualCashInput.trim() ? Number(actualCashInput.replace(/\s+/g, '')) : undefined;
    const [closingRes, reportsList] = await Promise.all([
      saharAiClient.getPosClosing(closingDate || undefined, parsedCash),
      saharAiClient.listShiftReports(15),
    ]);
    if (closingRes.success && closingRes.closing) {
      setPosClosing(closingRes.closing);
    }
    setShiftReports(reportsList);
    setLoadingPos(false);
  }, [closingDate, actualCashInput]);

  useEffect(() => {
    if (subTab === 'tasks') loadTasks();
    if (subTab === 'briefings') loadBriefings();
    if (subTab === 'reordering') loadReorder();
    if (subTab === 'pos_closing') loadPosClosing();
  }, [subTab, loadTasks, loadBriefings, loadReorder, loadPosClosing]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const res = await saharAiClient.createTask({
        title: newTaskTitle.trim(),
        ...(newTaskDueDate ? { dueDate: newTaskDueDate } : {}),
        ...(newTaskDueTime ? { dueTime: newTaskDueTime } : {}),
        priority: newTaskPriority,
        recurrence: newTaskRecurrence,
      });
      if (res.success && res.task) {
        showToast('Vazifa yaratildi', 'success');
        setNewTaskTitle('');
        await loadTasks();
      } else {
        showToast(res.error || 'Vazifa yaratishda xatolik', 'warning');
      }
    } finally {
      setCreatingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (id: string, status: AiTaskStatus) => {
    const res = await saharAiClient.updateTask(id, { status });
    if (res.success) {
      showToast(status === 'COMPLETED' ? 'Vazifa bajarildi' : 'Holat yangilandi', 'success');
      await loadTasks();
    } else {
      showToast(res.error || 'Yangilashda xatolik', 'warning');
    }
  };

  const handleDeleteTask = async (id: string) => {
    const res = await saharAiClient.deleteTask(id);
    if (res.success) {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      showToast('Vazifa o‘chirildi', 'info');
    } else {
      showToast(res.error || 'O‘chirib bo‘lmadi', 'warning');
    }
  };

  const handleGenerateBriefing = async () => {
    setGeneratingBriefing(true);
    try {
      const res = await saharAiClient.generateBriefing();
      if (res.success && res.briefing) {
        showToast('Kunlik brifing tayyorlandi', 'success');
        setBriefings((prev) => [res.briefing!, ...prev.filter((b) => b.id !== res.briefing!.id)]);
      } else {
        showToast(res.error || 'Brifing yaratishda xatolik', 'warning');
      }
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleSaveBriefingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!briefingConfig) return;
    setSavingBriefingCfg(true);
    try {
      const res = await saharAiClient.updateBriefingConfig({
        enabled: briefingConfig.enabled,
        scheduleTimeHHMM: briefingConfig.scheduleTimeHHMM,
        sendTelegram: briefingConfig.sendTelegram,
        includeZeroMetrics: briefingConfig.includeZeroMetrics,
      });
      if (res.success && res.config) {
        setBriefingConfig(res.config);
        showToast('Kunlik brifing jadvali saqlandi', 'success');
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'warning');
      }
    } finally {
      setSavingBriefingCfg(false);
    }
  };

  const handlePrepareSupplierPo = async (supplierGroupKey: string, supplierName: string, items: any[]) => {
    setPreparingPoFor(supplierGroupKey);
    try {
      const res = await saharAiClient.prepareAction('PREPARE_SUPPLIER_PO', {
        supplierId: items[0]?.preferredSupplierId || undefined,
        supplierName,
        items: items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          quantity: Math.max(1, Math.round(it.recommendedPurchaseQty)),
          unitCostPrice: it.latestPurchasePrice || 0,
        })),
        notes: `AI Zaxira rejasi (${horizonDays} kun) asosida`,
      });
      if (res.success && res.action) {
        showToast('Xarid buyurtmasi (PO) tasdiq navbatiga yuborildi', 'success');
        onActionPrepared?.(res.action);
        onSwitchAiTab?.('approvals');
      } else {
        showToast(res.error || 'PO tayyorlashda xatolik', 'warning');
      }
    } finally {
      setPreparingPoFor(null);
    }
  };

  const handleGenerateShiftHandover = async () => {
    setGeneratingHandover(true);
    try {
      const res = await saharAiClient.generateShiftReport(handoverNotes.trim() || undefined, closingDate || undefined);
      if (res.success && res.report) {
        showToast('Smena topshirish qoralamasi yaratildi', 'success');
        setHandoverNotes('');
        await loadPosClosing();
      } else {
        showToast(res.error || 'Hisobot yaratishda xatolik', 'warning');
      }
    } finally {
      setGeneratingHandover(false);
    }
  };

  const handlePrepareClosePosShift = async () => {
    if (!posClosing?.activeShift) return;
    setPreparingPosAction(true);
    try {
      const parsedCash = actualCashInput.trim() ? Number(actualCashInput.replace(/\s+/g, '')) : undefined;
      const res = await saharAiClient.prepareAction('CLOSE_POS_SHIFT', {
        shiftId: posClosing.activeShift.id,
        ...(parsedCash !== undefined && !Number.isNaN(parsedCash) ? { actualCash: parsedCash } : {}),
        notes: 'AI Kassa Yopish Yordamchisi orqali tayyorlandi',
      });
      if (res.success && res.action) {
        showToast('Kassa smenasini yopish amali tasdiq navbatiga yuborildi', 'success');
        onActionPrepared?.(res.action);
        onSwitchAiTab?.('approvals');
      } else {
        showToast(res.error || 'Amal tayyorlashda xatolik', 'warning');
      }
    } finally {
      setPreparingPosAction(false);
    }
  };

  const handlePrepareConfirmHandover = async (handoverId: string) => {
    setPreparingPosAction(true);
    try {
      const res = await saharAiClient.prepareAction('CONFIRM_SHIFT_HANDOVER', { handoverId });
      if (res.success && res.action) {
        showToast('Smena topshirishni tasdiqlash navbatiga yuborildi', 'success');
        onActionPrepared?.(res.action);
        onSwitchAiTab?.('approvals');
      } else {
        showToast(res.error || 'Tasdiq tayyorlashda xatolik', 'warning');
      }
    } finally {
      setPreparingPosAction(false);
    }
  };

  const latestBriefing = briefings[0] || null;

  // Group reorder items by supplier for 1-click PO preparation
  const groupedReorderSuppliers = React.useMemo(() => {
    if (!reorderPlan?.items) return [];
    const map = new Map<string, { supplierName: string; items: typeof reorderPlan.items; totalCost: number }>();
    for (const item of reorderPlan.items) {
      const name = item.preferredSupplierName || 'Asosiy yetkazib beruvchi';
      const existing = map.get(name) || { supplierName: name, items: [], totalCost: 0 };
      existing.items.push(item);
      existing.totalCost += item.estimatedPurchaseCost || 0;
      map.set(name, existing);
    }
    return Array.from(map.entries());
  }, [reorderPlan]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-zinc-50/40 dark:bg-zinc-950">
      {/* Sub-navigation */}
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-purple-600 text-white'
                  : 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
        {/* 1. TASK MANAGER */}
        {subTab === 'tasks' && (
          <>
            <form
              onSubmit={handleCreateTask}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    AI Vazifalar va Eslatmalar
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Tabiiy tilda yozing (masalan: «Ertaga soat 10:00 da Coca-Cola qoldig‘ini tekshir har hafta») yoki maydonlarni tanlang
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Vazifa matni..."
                  className="sm:col-span-3 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:border-purple-500"
                />
                <input
                  type="date"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
                />
                <input
                  type="time"
                  value={newTaskDueTime}
                  onChange={(e) => setNewTaskDueTime(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
                />
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as AlertPriorityLevel)}
                  className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-500">Takrorlanish:</span>
                  <select
                    value={newTaskRecurrence}
                    onChange={(e) => setNewTaskRecurrence(e.target.value as AiTaskRecurrence)}
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                  >
                    <option value="NONE">Bir martalik</option>
                    <option value="DAILY">Har kuni</option>
                    <option value="WEEKLY">Har hafta</option>
                    <option value="MONTHLY">Har oy</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={creatingTask || !newTaskTitle.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{creatingTask ? 'Saqlanmoqda...' : 'Vazifa qo‘shish'}</span>
                </button>
              </div>
            </form>

            {/* Filter & List */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['ALL', 'PENDING', 'UPCOMING', 'DUE', 'OVERDUE', 'COMPLETED', 'CANCELLED', 'ARCHIVED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTaskFilterStatus(st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        taskFilterStatus === st
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={loadTasks}
                  className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>

              {tasks.length === 0 ? (
                <p className="text-xs text-zinc-400 text-center py-6">Ushbu filtr bo‘yicha vazifalar yo‘q.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {tasks.map((task) => (
                    <div key={task.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-bold ${
                              task.status === 'COMPLETED' || task.status === 'CANCELLED' || task.status === 'ARCHIVED'
                                ? 'line-through text-zinc-400'
                                : 'text-zinc-900 dark:text-zinc-100'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">
                            {task.priority} · {task.relatedModule}
                            {task.recurrence !== 'NONE' ? ` · ${task.recurrence}` : ''}
                            {task.occurrenceId ? ` · #${task.occurrenceId}` : ''}
                          </span>
                          {task.staleSuppressed && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-semibold">
                              Karantin: {task.staleReason || 'Eski muddat'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5 flex flex-wrap items-center gap-2">
                          <Clock className="w-3 h-3" />
                          <span>{task.dueDate} {task.dueTime} (Toshkent)</span>
                          <span
                            className={
                              task.status === 'OVERDUE'
                                ? 'text-red-600 font-bold'
                                : task.status === 'DUE'
                                ? 'text-amber-600 font-bold'
                                : task.status === 'COMPLETED'
                                ? 'text-emerald-600 font-semibold'
                                : task.status === 'CANCELLED' || task.status === 'ARCHIVED'
                                ? 'text-zinc-400'
                                : 'text-zinc-600 dark:text-zinc-300'
                            }
                          >
                            [{task.status}]
                          </span>
                          {task.lastReminderError && (
                            <span className="text-red-500 text-[10px]">
                              Xato: {task.lastReminderError}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {task.status !== 'COMPLETED' && task.status !== 'CANCELLED' && task.status !== 'ARCHIVED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateTaskStatus(task.id, 'COMPLETED')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Bajarildi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateTaskStatus(task.id, 'CANCELLED')}
                              className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Bekor
                            </button>
                          </>
                        )}
                        {task.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateTaskStatus(task.id, 'ARCHIVED')}
                            className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 text-[11px] cursor-pointer"
                          >
                            Arxiv
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.id)}
                          className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:text-red-600 text-zinc-500 cursor-pointer"
                          title="O‘chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* 2. DAILY MANAGER (BRIEFINGS + SCHEDULER CONFIG) */}
        {subTab === 'briefings' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  AI Kunlik Menejer (Daily Business Briefing)
                </h3>
                <p className="text-xs text-zinc-500">
                  Kechagi yakuniy savdo, sof foyda, muammoli tovarlar va 5 ta asosiy e’tibor nuqtasi (+05:00 Tashkent)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={generatingBriefing}
                  onClick={handleGenerateBriefing}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generatingBriefing ? 'animate-spin' : ''}`} />
                  <span>{generatingBriefing ? 'Tayyorlanmoqda...' : 'Hozir brifing yaratish'}</span>
                </button>
              </div>
            </div>

            {briefingConfig && (
              <form
                onSubmit={handleSaveBriefingConfig}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={briefingConfig.enabled}
                      onChange={(e) => setBriefingConfig({ ...briefingConfig, enabled: e.target.checked })}
                    />
                    <span>Avtomatik jadval faol</span>
                  </label>

                  <label className="inline-flex items-center gap-2">
                    <span className="text-zinc-500">Vaqt (Toshkent):</span>
                    <input
                      type="time"
                      value={briefingConfig.scheduleTimeHHMM}
                      onChange={(e) => setBriefingConfig({ ...briefingConfig, scheduleTimeHHMM: e.target.value })}
                      className="px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={briefingConfig.sendTelegram}
                      onChange={(e) => setBriefingConfig({ ...briefingConfig, sendTelegram: e.target.checked })}
                    />
                    <span>Telegram botga yuborish</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={savingBriefingCfg}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingBriefingCfg ? 'Saqlanmoqda...' : 'Jadvalni saqlash'}</span>
                </button>
              </form>
            )}

            {loadingBriefings && !latestBriefing ? (
              <div className="p-8 text-center text-xs text-zinc-400">Yuklanmoqda...</div>
            ) : latestBriefing ? (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {latestBriefing.greetingHeadline}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                      Savdo sanasi: {latestBriefing.targetSalesDate} · Brifing: {latestBriefing.briefingDate}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[11px] text-zinc-500">Kechagi tushum</div>
                    <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                      {latestBriefing.metrics.yesterdayRevenue.toLocaleString()} so‘m
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[11px] text-zinc-500">Yalpi / Sof foyda</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {latestBriefing.metrics.yesterdayGrossProfit.toLocaleString()} /{' '}
                      {latestBriefing.metrics.yesterdayNetProfit !== null
                        ? latestBriefing.metrics.yesterdayNetProfit.toLocaleString()
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[11px] text-zinc-500">Cheklar · O‘rtacha</div>
                    <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                      {latestBriefing.metrics.orderCount} ta · {latestBriefing.metrics.averageOrderValue.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                    <div className="text-[11px] text-zinc-500">Kam/Tugagan tovar</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-amber-600 mt-0.5">
                      {latestBriefing.metrics.lowStockCount} / {latestBriefing.metrics.outOfStockCount}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Bugungi asosiy e’tibor nuqtalari
                  </div>
                  <div className="space-y-1.5">
                    {latestBriefing.topAttentionPoints.map((pt, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-mono text-[10px] font-bold text-purple-600 mr-2">
                            [{pt.priority}]
                          </span>
                          <span className="text-zinc-800 dark:text-zinc-200">{pt.text}</span>
                        </div>
                        {pt.targetTab && onNavigateModule && (
                          <button
                            type="button"
                            onClick={() => onNavigateModule(pt.targetTab!, true)}
                            className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-xs text-zinc-400">
                Hali kunlik brifing yaratilmagan. Yuqoridagi tugma orqali generatsiya qiling.
              </div>
            )}
          </>
        )}

        {/* 3. SMART REORDERING */}
        {subTab === 'reordering' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Aqlli Zaxira va Xarid Rejalashtirish
                </h3>
                <p className="text-xs text-zinc-500">
                  7/30 kunlik sotuv tezligi, kutilayotgan kirimlar va yetkazib beruvchi narx farqiga asoslangan [TAXMIN] tavsiya
                </p>
              </div>
              <div className="flex items-center gap-2">
                {([7, 14, 30] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizonDays(h)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                      horizonDays === h
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {h} kun
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadReorder}
                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingReorder ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {reorderPlan && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums px-1">
                  <span>Tavsiya etilgan pozitsiyalar: {reorderPlan.itemsCount} ta</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">
                    Jami kutilayotgan summa: {reorderPlan.totalEstimatedCostUzs.toLocaleString()} so‘m
                  </span>
                </div>

                {groupedReorderSuppliers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {groupedReorderSuppliers.map(([supName, grp]) => (
                      <button
                        key={supName}
                        type="button"
                        disabled={preparingPoFor === supName}
                        onClick={() => handlePrepareSupplierPo(supName, supName, grp.items)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          PO tayyorlash: {supName} ({grp.items.length} ta · {grp.totalCost.toLocaleString()} so‘m)
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
                  {reorderPlan.items.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-400">
                      Hozircha shoshilinch zaxira buyurtmasi talab qiluvchi tovarlar yo‘q.
                    </div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                          <th className="text-left px-3 py-2 font-semibold">Mahsulot</th>
                          <th className="text-right px-3 py-2 font-semibold">Qoldiq / Yo‘lda</th>
                          <th className="text-right px-3 py-2 font-semibold">Kunlik sotuv</th>
                          <th className="text-right px-3 py-2 font-semibold">[TAXMIN] Qolgan kun</th>
                          <th className="text-right px-3 py-2 font-semibold">Tavsiya xarid</th>
                          <th className="text-right px-3 py-2 font-semibold">Summa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                        {reorderPlan.items.map((it) => (
                          <tr key={it.productId}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-zinc-900 dark:text-zinc-100">{it.productName}</div>
                              <div className="text-[11px] text-zinc-500">
                                {it.preferredSupplierName || 'Ta’minotchi belgilanmagan'} · {it.urgency}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {it.currentQuantity} {it.unit}
                              {it.pendingInboundQty > 0 && (
                                <span className="text-emerald-600"> (+{it.pendingInboundQty})</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {it.recent7dDailyVelocity} {it.unit}/kun
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-amber-600">
                              {it.estimatedDaysRemaining !== null ? `${it.estimatedDaysRemaining} kun` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-purple-600 dark:text-purple-400">
                              +{it.recommendedPurchaseQty} {it.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {it.estimatedPurchaseCost.toLocaleString()} so‘m
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* 4. POS CLOSING & SHIFT HANDOVER */}
        {subTab === 'pos_closing' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    Kassa Yopish (Z-Hisobot) va Smena Topshirish
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Kassirlar kesimi, kutilgan naqd pul tafovuti va tasdiqlash orqali xavfsiz smena yopish
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={closingDate}
                    onChange={(e) => setClosingDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
                  />
                  <input
                    type="number"
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    placeholder="Kassadagi haqiqiy naqd..."
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono tabular-nums w-48"
                  />
                  <button
                    type="button"
                    onClick={loadPosClosing}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingPos ? 'animate-spin' : ''}`} />
                    <span>Tekshirish</span>
                  </button>
                </div>
              </div>

              {posClosing && (
                <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <div className="text-[11px] text-zinc-500">Jami tushum ({posClosing.date})</div>
                      <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                        {posClosing.totals.realizedRevenue.toLocaleString()} so‘m
                      </div>
                    </div>
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <div className="text-[11px] text-zinc-500">Naqd / Karta / E-to‘lov</div>
                      <div className="text-xs font-mono tabular-nums font-bold mt-1">
                        {posClosing.totals.cashAmount.toLocaleString()} / {posClosing.totals.cardAmount.toLocaleString()} /{' '}
                        {posClosing.totals.electronicAmount.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <div className="text-[11px] text-zinc-500">Kutilgan kassa naqd</div>
                      <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                        {posClosing.totals.expectedDrawerCash.toLocaleString()} so‘m
                      </div>
                    </div>
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <div className="text-[11px] text-zinc-500">Kassa tafovuti</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          posClosing.totals.cashDiscrepancyUzs !== 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {posClosing.totals.cashDiscrepancyUzs >= 0 ? '+' : ''}
                        {posClosing.totals.cashDiscrepancyUzs.toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>

                  {posClosing.discrepancies.length > 0 && (
                    <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1 text-xs text-amber-800 dark:text-amber-200">
                      {posClosing.discrepancies.map((d, i) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{d}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {posClosing.cashierBreakdown.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                            <th className="text-left px-3 py-1.5 font-semibold">Kassir</th>
                            <th className="text-right px-3 py-1.5 font-semibold">Cheklar</th>
                            <th className="text-right px-3 py-1.5 font-semibold">Naqd</th>
                            <th className="text-right px-3 py-1.5 font-semibold">Karta</th>
                            <th className="text-right px-3 py-1.5 font-semibold">Jami</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                          {posClosing.cashierBreakdown.map((c) => (
                            <tr key={c.cashierId}>
                              <td className="px-3 py-1.5 font-medium">{c.cashierName}</td>
                              <td className="px-3 py-1.5 text-right font-mono tabular-nums">{c.checksCount}</td>
                              <td className="px-3 py-1.5 text-right font-mono tabular-nums">{c.cashAmount.toLocaleString()}</td>
                              <td className="px-3 py-1.5 text-right font-mono tabular-nums">{c.cardAmount.toLocaleString()}</td>
                              <td className="px-3 py-1.5 text-right font-mono tabular-nums font-bold">{c.totalSales.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {posClosing.activeShift && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-zinc-600 dark:text-zinc-300 font-mono">
                        Ochiq smena: #{posClosing.activeShift.shift_number} ({posClosing.activeShift.cashier_name})
                      </span>
                      <button
                        type="button"
                        disabled={preparingPosAction}
                        onClick={handlePrepareClosePosShift}
                        className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Z-hisobot bilan smenani yopish (Tasdiqqa)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Shift Handover Reports */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Smena Topshirish Aktlari (Shift Handover)
              </h4>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="Keyingi smenaga operatsion izoh (ixtiyoriy)..."
                  className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                />
                <button
                  type="button"
                  disabled={generatingHandover}
                  onClick={handleGenerateShiftHandover}
                  className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {generatingHandover ? 'Yaratilmoqda...' : 'Smena aktini tayyorlash'}
                </button>
              </div>

              {shiftReports.length === 0 ? (
                <p className="text-xs text-zinc-400">Hali smena topshirish aktlari yo‘q.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {shiftReports.map((sr) => (
                    <div key={sr.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {sr.shiftDate} · {sr.salesDuringShift.toLocaleString()} so‘m ({sr.transactionsCount} chek)
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500">
                          {sr.preparedByName} · Holat: {sr.status} · Muammolar: {sr.unresolvedIssues.length}
                        </div>
                      </div>
                      {sr.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={preparingPosAction}
                          onClick={() => handlePrepareConfirmHandover(sr.id)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Tasdiqlashga yuborish
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
