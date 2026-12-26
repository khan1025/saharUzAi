import React, { useRef, useState } from 'react';
import {
  Moon,
  BarChart3,
  Calendar,
  Clock,
  Smartphone,
  Send,
  Mail,
  Download,
  Upload,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  DAILY_REPORT_METRICS_META,
  DailyReportDispatchLog,
  DailyReportMetricKey,
  SuperAdminNotificationSettings,
} from '../../../config/superAdminNotificationConfig';
import { appNotificationService } from '../../../services/appNotificationService';
import { haptic } from '../../../utils/haptic';

interface NotificationSmartRulesPanelProps {
  settings: SuperAdminNotificationSettings;
  isSuperAdmin: boolean;
  dailyLogs: DailyReportDispatchLog[];
  weeklyLogs: DailyReportDispatchLog[];
  onChangeSettings: (updater: (prev: SuperAdminNotificationSettings) => SuperAdminNotificationSettings) => void;
  onSettingsReplaced: (nextSettings: SuperAdminNotificationSettings) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

const WEEKDAYS_UZ: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Dushanba' },
  { value: 2, label: 'Seshanba' },
  { value: 3, label: 'Chorshanba' },
  { value: 4, label: 'Payshanba' },
  { value: 5, label: 'Juma' },
  { value: 6, label: 'Shanba' },
  { value: 0, label: 'Yakshanba' },
];

export const NotificationSmartRulesPanel: React.FC<NotificationSmartRulesPanelProps> = ({
  settings,
  isSuperAdmin,
  dailyLogs,
  weeklyLogs,
  onChangeSettings,
  onSettingsReplaced,
  showToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmRestoreDefaults, setConfirmRestoreDefaults] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showAuditReview, setShowAuditReview] = useState(false);
  const [monitoringIssues, setMonitoringIssues] = useState<{
    staleDelayedOrders: any[];
    staleTasks: any[];
  } | null>(null);
  const [cleanupPreview, setCleanupPreview] = useState<any | null>(null);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);
  const [confirmCleanupRun, setConfirmCleanupRun] = useState(false);

  const loadAuditAndCleanupReview = async () => {
    setBusyAction('audit_load');
    try {
      const [issuesRes, cleanupRes] = await Promise.all([
        appNotificationService.fetchMonitoringIssues(),
        appNotificationService.previewTestDataCleanup(),
      ]);
      if (issuesRes.success) {
        setMonitoringIssues({
          staleDelayedOrders: issuesRes.staleDelayedOrders || [],
          staleTasks: issuesRes.staleTasks || [],
        });
      }
      if (cleanupRes.success && cleanupRes.preview) {
        setCleanupPreview(cleanupRes.preview);
      }
      setShowAuditReview(true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunCleanupWithBackup = async () => {
    setBusyAction('cleanup_exec');
    try {
      const bRes = await appNotificationService.createDatabaseBackup('pre-ui-cleanup');
      if (!bRes.success) {
        showToast(bRes.error || 'Backup yaratishda xatolik — tozalash bekor qilindi', 'warning');
        return;
      }
      if (bRes.backupPath) setLastBackupPath(bRes.backupPath);
      const execRes = await appNotificationService.executeTestDataCleanup();
      if (execRes.success) {
        setConfirmCleanupRun(false);
        showToast('Tasdiqlangan test ma’lumotlari xavfsiz tozalandi!', 'success');
        await loadAuditAndCleanupReview();
      } else {
        showToast(execRes.error || 'Tozalashda xatolik', 'warning');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollbackCleanup = async () => {
    if (!lastBackupPath) return;
    setBusyAction('cleanup_rollback');
    try {
      const res = await appNotificationService.rollbackTestDataCleanup(lastBackupPath);
      if (res.success) {
        showToast('Oxirgi backupdan ma’lumotlar bazasi tiklandi', 'success');
        await loadAuditAndCleanupReview();
      } else {
        showToast(res.error || 'Rollback xatosi', 'warning');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const toggleDailyMetric = (key: DailyReportMetricKey) => {
    haptic.impact('light');
    onChangeSettings((prev) => ({
      ...prev,
      dailyReport: {
        ...prev.dailyReport,
        metrics: { ...prev.dailyReport.metrics, [key]: !prev.dailyReport.metrics[key] },
      },
    }));
  };

  const toggleWeeklyMetric = (key: DailyReportMetricKey) => {
    haptic.impact('light');
    onChangeSettings((prev) => ({
      ...prev,
      weeklyDigest: {
        ...prev.weeklyDigest,
        metrics: { ...prev.weeklyDigest.metrics, [key]: !prev.weeklyDigest.metrics[key] },
      },
    }));
  };

  const handleExportBackup = async () => {
    setBusyAction('export');
    try {
      const res = await appNotificationService.exportNotificationSettingsBackup();
      if (!res.success || !res.backup) {
        showToast(res.error || 'Zaxira nusxasini olishda xatolik', 'warning');
        return;
      }
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `sahar-notification-settings-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Bildirishnoma sozlamalari zaxira fayli yuklab olindi', 'success');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction('import');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await appNotificationService.restoreNotificationSettingsBackup(parsed);
      if (res.success && res.settings) {
        onSettingsReplaced(res.settings);
        showToast('Zaxira faylidan sozlamalar muvaffaqiyatli tiklandi!', 'success');
      } else {
        showToast(res.error || 'Zaxira faylini tiklashda xatolik', 'warning');
      }
    } catch {
      showToast('Noto‘g‘ri JSON zaxira fayli', 'warning');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreDefaults = async () => {
    setBusyAction('restore_defaults');
    try {
      const res = await appNotificationService.restoreDefaultNotificationSettings();
      if (res.success && res.settings) {
        onSettingsReplaced(res.settings);
        setConfirmRestoreDefaults(false);
        showToast('Barcha bildirishnoma sozlamalari standart holatga tiklandi!', 'success');
      } else {
        showToast(res.error || 'Standart holatga tiklashda xatolik', 'warning');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {!isSuperAdmin && (
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Global sokit soatlar, kunlik/haftalik xulosalar va zaxira boshqaruvi faqat Super Admin tomonidan tahrirlanadi.
          </span>
        </div>
      )}

      {/* 1. Quiet Hours & Operational Thresholds */}
      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              disabled={!isSuperAdmin}
              onClick={() => {
                haptic.impact('light');
                onChangeSettings((prev) => ({
                  ...prev,
                  quietHours: { ...prev.quietHours, enabled: !prev.quietHours.enabled },
                }));
              }}
              role="switch"
              aria-checked={settings.quietHours.enabled}
              className={`mt-0.5 w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-40 ${
                settings.quietHours.enabled ? 'bg-slate-900' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  settings.quietHours.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <div>
              <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-slate-700" />
                <span>Sokit soatlar (Quiet Hours — Asia/Tashkent)</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Belgilangan tungi vaqt oralig‘ida oddiy (LOW/MEDIUM/HIGH) xabarlar to‘xtatilib, tarixda SKIPPED qayd etiladi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums">
              <span className="text-[11px] font-sans text-slate-500">Dan:</span>
              <input
                type="time"
                disabled={!isSuperAdmin || !settings.quietHours.enabled}
                value={settings.quietHours.startTime}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    quietHours: { ...prev.quietHours, startTime: e.target.value },
                  }))
                }
                className="font-bold text-slate-900 bg-transparent focus:outline-none disabled:opacity-50"
              />
              <span className="text-slate-300">—</span>
              <span className="text-[11px] font-sans text-slate-500">Gacha:</span>
              <input
                type="time"
                disabled={!isSuperAdmin || !settings.quietHours.enabled}
                value={settings.quietHours.endTime}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    quietHours: { ...prev.quietHours, endTime: e.target.value },
                  }))
                }
                className="font-bold text-slate-900 bg-transparent focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>
        </div>

        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isSuperAdmin}
              checked={settings.quietHours.allowCriticalOverride}
              onChange={(e) =>
                onChangeSettings((prev) => ({
                  ...prev,
                  quietHours: { ...prev.quietHours, allowCriticalOverride: e.target.checked },
                }))
              }
              className="w-4 h-4 accent-red-600 rounded cursor-pointer"
            />
            <span className="font-semibold text-slate-700">
              CRITICAL darajali server va xavfsizlik ogohlantirishlari sokit soatlarda ham yuborilsin
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span>Buyurtma kechikish chegarasi:</span>
              <input
                type="number"
                min={5}
                max={1440}
                disabled={!isSuperAdmin}
                value={settings.delayedOrderThresholdMinutes}
                onChange={(e) => {
                  const safeMin = Math.max(5, Math.min(1440, Number(e.target.value) || 30));
                  onChangeSettings((prev) => ({ ...prev, delayedOrderThresholdMinutes: safeMin }));
                }}
                className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums font-bold text-slate-900 text-center disabled:opacity-50"
              />
              <span>daq</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span>Takroriy eslatma intervali (0 = bir marta):</span>
              <input
                type="number"
                min={0}
                max={1440}
                disabled={!isSuperAdmin}
                value={settings.delayedOrderRepeatIntervalMinutes ?? 0}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const safeVal = Number.isFinite(raw) ? Math.max(0, Math.min(1440, raw)) : 0;
                  onChangeSettings((prev) => ({ ...prev, delayedOrderRepeatIntervalMinutes: safeVal }));
                }}
                className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums font-bold text-slate-900 text-center disabled:opacity-50"
              />
              <span>daq</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span>Eski buyurtma chegarasi:</span>
              <input
                type="number"
                min={2}
                max={168}
                disabled={!isSuperAdmin}
                value={settings.delayedOrderStaleCutoffHours ?? 24}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const safeH = Number.isFinite(raw) ? Math.max(2, Math.min(168, raw)) : 24;
                  onChangeSettings((prev) => ({ ...prev, delayedOrderStaleCutoffHours: safeH }));
                }}
                className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums font-bold text-slate-900 text-center disabled:opacity-50"
              />
              <span>soat</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Daily Digest Configuration */}
      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              disabled={!isSuperAdmin}
              onClick={() => {
                haptic.impact('light');
                onChangeSettings((prev) => ({
                  ...prev,
                  dailyReport: { ...prev.dailyReport, enabled: !prev.dailyReport.enabled },
                }));
              }}
              role="switch"
              aria-checked={settings.dailyReport.enabled}
              className={`mt-0.5 w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-40 ${
                settings.dailyReport.enabled ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  settings.dailyReport.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <div>
              <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Kunlik xulosa (Daily Digest)</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Har kuni belgilangan Toshkent vaqtida barcha ko‘rsatkichlar bo‘yicha 1 marta avtomatik hisobot
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="time"
                disabled={!isSuperAdmin || !settings.dailyReport.enabled}
                value={settings.dailyReport.time}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    dailyReport: { ...prev.dailyReport, time: e.target.value },
                  }))
                }
                className="text-xs font-mono tabular-nums font-bold text-slate-900 bg-transparent focus:outline-none disabled:opacity-50"
              />
            </div>

            {(['inApp', 'telegram', 'email'] as const).map((ch) => {
              const active = Boolean(settings.dailyReport.channels[ch]);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={!isSuperAdmin || !settings.dailyReport.enabled}
                  onClick={() =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      dailyReport: {
                        ...prev.dailyReport,
                        channels: { ...prev.dailyReport.channels, [ch]: !prev.dailyReport.channels[ch] },
                      },
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-500 border-slate-200'
                  }`}
                >
                  {ch === 'inApp' ? <Smartphone className="w-3 h-3" /> : ch === 'telegram' ? <Send className="w-3 h-3" /> : <Mail className="w-3 h-3" />}
                  <span>{ch === 'inApp' ? 'Admin' : ch === 'telegram' ? 'Telegram' : 'Email'}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DAILY_REPORT_METRICS_META.map((metric) => {
            const active = settings.dailyReport.metrics[metric.key] !== false;
            return (
              <label
                key={metric.key}
                className={`flex items-start gap-2 text-xs cursor-pointer py-1 ${
                  active ? 'text-slate-800' : 'text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin || !settings.dailyReport.enabled}
                  checked={active}
                  onChange={() => toggleDailyMetric(metric.key)}
                  className="mt-0.5 accent-indigo-600 w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span className="font-medium leading-snug">{metric.labelUz}</span>
              </label>
            );
          })}
        </div>

        {dailyLogs.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50/70 text-[11px] text-slate-600 flex items-center justify-between flex-wrap gap-2 tabular-nums">
            <span>
              Oxirgi kunlik xulosa: <strong className="font-mono text-slate-900">{dailyLogs[0].date}</strong> (
              {new Date(dailyLogs[0].sentAt).toLocaleString('uz-UZ')})
            </span>
            <span className="flex items-center gap-2 font-semibold">
              <span className={dailyLogs[0].inAppSent ? 'text-emerald-700' : 'text-slate-400'}>
                Admin: {dailyLogs[0].inAppSent ? 'OK' : 'OFF'}
              </span>
              <span className="text-slate-300">/</span>
              <span className={dailyLogs[0].telegramSent ? 'text-emerald-700' : 'text-amber-700'}>
                Telegram: {dailyLogs[0].telegramSent ? 'OK' : dailyLogs[0].telegramError || 'Yuborilmadi'}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* 3. Weekly Digest Configuration */}
      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              disabled={!isSuperAdmin}
              onClick={() => {
                haptic.impact('light');
                onChangeSettings((prev) => ({
                  ...prev,
                  weeklyDigest: { ...prev.weeklyDigest, enabled: !prev.weeklyDigest.enabled },
                }));
              }}
              role="switch"
              aria-checked={settings.weeklyDigest.enabled}
              className={`mt-0.5 w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-40 ${
                settings.weeklyDigest.enabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  settings.weeklyDigest.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <div>
              <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                <span>Haftalik xulosa (Weekly Digest)</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Haftaning tanlangan kunida 7 kunlik jamlangan tahlil va filiallar natijalari yuboriladi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              disabled={!isSuperAdmin || !settings.weeklyDigest.enabled}
              value={settings.weeklyDigest.dayOfWeek}
              onChange={(e) =>
                onChangeSettings((prev) => ({
                  ...prev,
                  weeklyDigest: { ...prev.weeklyDigest, dayOfWeek: Number(e.target.value) },
                }))
              }
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 disabled:opacity-50"
            >
              {WEEKDAYS_UZ.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="time"
                disabled={!isSuperAdmin || !settings.weeklyDigest.enabled}
                value={settings.weeklyDigest.time}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    weeklyDigest: { ...prev.weeklyDigest, time: e.target.value },
                  }))
                }
                className="text-xs font-mono tabular-nums font-bold text-slate-900 bg-transparent focus:outline-none disabled:opacity-50"
              />
            </div>

            {(['inApp', 'telegram', 'email'] as const).map((ch) => {
              const active = Boolean(settings.weeklyDigest.channels[ch]);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={!isSuperAdmin || !settings.weeklyDigest.enabled}
                  onClick={() =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      weeklyDigest: {
                        ...prev.weeklyDigest,
                        channels: { ...prev.weeklyDigest.channels, [ch]: !prev.weeklyDigest.channels[ch] },
                      },
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-500 border-slate-200'
                  }`}
                >
                  {ch === 'inApp' ? <Smartphone className="w-3 h-3" /> : ch === 'telegram' ? <Send className="w-3 h-3" /> : <Mail className="w-3 h-3" />}
                  <span>{ch === 'inApp' ? 'Admin' : ch === 'telegram' ? 'Telegram' : 'Email'}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DAILY_REPORT_METRICS_META.map((metric) => {
            const active = settings.weeklyDigest.metrics[metric.key] !== false;
            return (
              <label
                key={metric.key}
                className={`flex items-start gap-2 text-xs cursor-pointer py-1 ${
                  active ? 'text-slate-800' : 'text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin || !settings.weeklyDigest.enabled}
                  checked={active}
                  onChange={() => toggleWeeklyMetric(metric.key)}
                  className="mt-0.5 accent-emerald-600 w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span className="font-medium leading-snug">{metric.labelUz}</span>
              </label>
            );
          })}
        </div>

        {weeklyLogs.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50/70 text-[11px] text-slate-600 flex items-center justify-between flex-wrap gap-2 tabular-nums">
            <span>
              Oxirgi haftalik xulosa: <strong className="font-mono text-slate-900">{weeklyLogs[0].date}</strong> (
              {new Date(weeklyLogs[0].sentAt).toLocaleString('uz-UZ')})
            </span>
            <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Yuborilgan</span>
            </span>
          </div>
        )}
      </div>

      {/* 4. Backup, Restore & Restore Defaults (Super Admin only) */}
      {isSuperAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h4 className="text-xs font-black text-slate-900">Sozlamalar zaxirasi (Backup & Restore)</h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Barcha kategoriya, kanal, filial va shablon sozlamalarini JSON ko‘rinishida saqlang yoki standart holatga qaytaring
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportBackup}
              disabled={busyAction !== null}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'export' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>JSON Eksport</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busyAction !== null}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'import' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>Zaxiradan tiklash</span>
            </button>

            {!confirmRestoreDefaults ? (
              <button
                type="button"
                onClick={() => setConfirmRestoreDefaults(true)}
                className="px-3 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Standartga tiklash</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 px-2.5 py-1.5 rounded-lg">
                <span className="text-[11px] font-bold text-red-800">Tasdiqlaysizmi?</span>
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  disabled={busyAction !== null}
                  className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  {busyAction === 'restore_defaults' ? '...' : 'Ha, tiklash'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRestoreDefaults(false)}
                  className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                >
                  Bekor
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* 5. Monitoring Stale Issues & Data Cleanup Audit (Super Admin only) */}
      {isSuperAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black text-slate-900">
                Eski muammolar va test ma’lumotlari nazorati
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Telegram spamdan ajratilgan eski vazifa/buyurtmalarni ko‘rish va noaniq yozuvlarga tegmasdan test ma’lumotlarni tekshirish
              </p>
            </div>
            <button
              type="button"
              onClick={loadAuditAndCleanupReview}
              disabled={busyAction !== null}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'audit_load' ? 'animate-spin' : ''}`} />
              <span>{showAuditReview ? 'Auditi yangilash' : 'Audit & Eski muammolarni ko‘rish'}</span>
            </button>
          </div>

          {showAuditReview && (
            <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1.5">
                  <div className="font-bold text-amber-900">
                    Karantindagi eski buyurtmalar ({monitoringIssues?.staleDelayedOrders.length || 0})
                  </div>
                  {(monitoringIssues?.staleDelayedOrders || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500">Eski kechikkan buyurtmalar yo‘q.</div>
                  ) : (
                    monitoringIssues!.staleDelayedOrders.slice(0, 6).map((o: any) => (
                      <div key={o.orderId} className="text-[11px] font-mono text-slate-700">
                        #{o.orderNumber} · {o.status} · {o.minutesDelayed} daq ({o.staleReason || 'eski'})
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1.5">
                  <div className="font-bold text-amber-900">
                    Karantindagi eski AI vazifalar ({monitoringIssues?.staleTasks.length || 0})
                  </div>
                  {(monitoringIssues?.staleTasks || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500">Eski AI vazifalar yo‘q.</div>
                  ) : (
                    monitoringIssues!.staleTasks.slice(0, 6).map((t: any) => (
                      <div key={t.id} className="text-[11px] text-slate-700">
                        <span className="font-semibold">{t.title}</span>{' '}
                        <span className="font-mono text-[10px] text-slate-500">({t.dueDate} {t.dueTime})</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {cleanupPreview && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-800">
                      Test ma’lumotlar audit xulosasi:
                      {' '}
                      <span className="text-red-600 font-mono">
                        {cleanupPreview.summary?.confirmedTestOrders || 0} ta test buyurtma
                      </span>
                      {' · '}
                      <span className="text-amber-700 font-mono">
                        {cleanupPreview.summary?.ambiguousOrders || 0} ta noaniq
                      </span>
                      {' · '}
                      <span className="text-emerald-700 font-mono">
                        {cleanupPreview.summary?.confirmedRealOrders || 0} ta haqiqiy
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {lastBackupPath && (
                        <button
                          type="button"
                          onClick={handleRollbackCleanup}
                          disabled={busyAction !== null}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          Rollback (Tiklash)
                        </button>
                      )}
                      {(cleanupPreview.summary?.confirmedTestOrders || 0) > 0 && !confirmCleanupRun && (
                        <button
                          type="button"
                          onClick={() => setConfirmCleanupRun(true)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Backup + Test ma’lumotlarni tozalash
                        </button>
                      )}
                      {confirmCleanupRun && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleRunCleanupWithBackup}
                            disabled={busyAction !== null}
                            className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {busyAction === 'cleanup_exec' ? 'Bajarilmoqda...' : 'Tasdiqlash'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCleanupRun(false)}
                            className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] cursor-pointer"
                          >
                            Bekor
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
