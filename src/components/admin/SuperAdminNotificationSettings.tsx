import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  Send,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  MessageSquare,
  Mail,
  Search,
  Sliders,
  History,
  Lock,
  Building2,
  FlaskConical,
  Power,
  PowerOff,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ADMIN_NOTIFICATION_CATALOG,
  AdminNotificationCategory,
  BranchNotificationOverride,
  DailyReportDispatchLog,
  NOTIFICATION_ROLES_META,
  NotificationChannelType,
  NotificationPriority,
  NotificationRecipientRole,
  NotificationScheduleFrequency,
  SuperAdminNotificationSettings as SettingsType,
  getDefaultSuperAdminNotificationSettings,
  isCriticalPolicyProtectedEvent,
} from '../../config/superAdminNotificationConfig';
import { appNotificationService } from '../../services/appNotificationService';
import { useApp } from '../../context/AppContext';
import { haptic } from '../../utils/haptic';
import { NotificationSmartRulesPanel } from './notifications/NotificationSmartRulesPanel';
import { NotificationHistoryPanel } from './notifications/NotificationHistoryPanel';

interface TelegramStatusInfo {
  configured: boolean;
  superAdminLinked: boolean;
  superAdminChatIdMasked: string | null;
  healthy: boolean;
  lastError: string | null;
  lastSuccessAt: string | null;
}

interface BranchOption {
  id: string;
  name: string;
  code?: string;
}

interface ViewerScopeInfo {
  isSuperAdmin: boolean;
  canEditGlobal: boolean;
  canOverrideCritical: boolean;
  assignedBranchId: string | null;
}

type CenterSubTab = 'events' | 'rules' | 'history';

const PRIORITY_OPTIONS: Array<{ value: NotificationPriority; label: string; colorClass: string }> = [
  { value: 'CRITICAL', label: 'Kritik', colorClass: 'text-red-700' },
  { value: 'HIGH', label: 'Yuqori', colorClass: 'text-amber-700' },
  { value: 'MEDIUM', label: 'O‘rtacha', colorClass: 'text-slate-700' },
  { value: 'LOW', label: 'Past', colorClass: 'text-slate-500' },
];

const SCHEDULE_OPTIONS: Array<{ value: NotificationScheduleFrequency; label: string }> = [
  { value: 'realtime', label: 'Real vaqtda' },
  { value: 'daily_digest', label: 'Kunlik xulosa' },
  { value: 'weekly_digest', label: 'Haftalik xulosa' },
];

export const SuperAdminNotificationSettings: React.FC = () => {
  const { showToast, isSuperAdmin: ctxIsSuperAdmin } = useApp();
  const [activeSubTab, setActiveSubTab] = useState<CenterSubTab>('events');

  const [settings, setSettings] = useState<SettingsType>(() => getDefaultSuperAdminNotificationSettings());
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatusInfo | null>(null);
  const [dailyLogs, setDailyLogs] = useState<DailyReportDispatchLog[]>([]);
  const [weeklyLogs, setWeeklyLogs] = useState<DailyReportDispatchLog[]>([]);
  const [historyStats, setHistoryStats] = useState({
    total: 0,
    sent: 0,
    failed: 0,
    retrying: 0,
    skipped: 0,
    pending: 0,
    duplicatesSuppressed: 0,
  });
  const [viewerScope, setViewerScope] = useState<ViewerScopeInfo>({
    isSuperAdmin: Boolean(ctxIsSuperAdmin),
    canEditGlobal: Boolean(ctxIsSuperAdmin),
    canOverrideCritical: Boolean(ctxIsSuperAdmin),
    assignedBranchId: null,
  });

  const [selectedBranchScope, setSelectedBranchScope] = useState<string>('GLOBAL');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({ orders: true });
  const [expandedEventDetails, setExpandedEventDetails] = useState<Record<string, boolean>>({});

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Critical Policy Confirm Dialog State
  const [criticalConfirmModal, setCriticalConfirmModal] = useState<{
    mode: 'save' | 'bulk';
    attempts: Array<{ category: string; eventKey?: string; labelUz: string }>;
    bulkAction?: string;
    message?: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await appNotificationService.getSuperAdminNotificationSettings();
      if (res.success && res.settings) {
        setSettings(res.settings);
        if (Array.isArray(res.branches)) setBranches(res.branches);
        if (res.telegramStatus) setTelegramStatus(res.telegramStatus);
        if (Array.isArray(res.dailyReportLogs)) setDailyLogs(res.dailyReportLogs);
        if (Array.isArray(res.weeklyDigestLogs)) setWeeklyLogs(res.weeklyDigestLogs);
        if (res.historyStats) {
          setHistoryStats({ duplicatesSuppressed: 0, ...res.historyStats });
        }
        if (res.viewerScope) {
          setViewerScope(res.viewerScope);
          if (!res.viewerScope.isSuperAdmin && res.viewerScope.assignedBranchId) {
            setSelectedBranchScope(res.viewerScope.assignedBranchId);
          }
        }
        setIsDirty(false);
      } else {
        setLoadError(res.error || 'Bildirishnoma sozlamalarini yuklashda xatolik');
      }
    } catch {
      setLoadError('Server bilan ulanishda xatolik yuz berdi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const isGlobalScope = viewerScope.isSuperAdmin && selectedBranchScope === 'GLOBAL';
  const activeBranchId = isGlobalScope
    ? undefined
    : viewerScope.isSuperAdmin
    ? selectedBranchScope
    : viewerScope.assignedBranchId || undefined;

  const ensureBranchOverride = (
    prev: SettingsType,
    branchId: string
  ): BranchNotificationOverride => {
    const existing = prev.branchOverrides?.[branchId];
    if (existing) return existing;
    const branchObj = branches.find((b) => b.id === branchId);
    return {
      branchId,
      branchName: branchObj?.name,
      enabled: true,
      categories: {},
      updatedAt: new Date().toISOString(),
    };
  };

  // Effective category reader for UI rendering (Global or Branch Override layered on Global)
  const getEffectiveCategoryView = useCallback(
    (catId: AdminNotificationCategory) => {
      const globalCat = settings.categories[catId];
      if (!activeBranchId) {
        return {
          enabled: globalCat?.enabled !== false,
          channels: globalCat?.channels || { inApp: true, telegram: true, email: false },
          events: globalCat?.events || {},
          eventConfigs: globalCat?.eventConfigs || {},
        };
      }
      const brOv = settings.branchOverrides?.[activeBranchId];
      const brCat = brOv?.categories?.[catId];
      const branchMasterOn = brOv ? brOv.enabled !== false : true;
      return {
        enabled: branchMasterOn && (brCat?.enabled ?? globalCat?.enabled ?? true),
        channels: {
          inApp: brCat?.channels?.inApp ?? globalCat?.channels?.inApp ?? true,
          telegram: brCat?.channels?.telegram ?? globalCat?.channels?.telegram ?? true,
          email: brCat?.channels?.email ?? globalCat?.channels?.email ?? false,
        },
        events: { ...(globalCat?.events || {}), ...(brCat?.events || {}) },
        eventConfigs: globalCat?.eventConfigs || {},
        branchEventConfigs: brCat?.eventConfigs || {},
      };
    },
    [settings, activeBranchId]
  );

  // Analytics summary
  const summaryStats = useMemo(() => {
    let totalEvents = 0;
    let activeEvents = 0;
    let disabledEvents = 0;
    let activeCategories = 0;

    for (const cat of ADMIN_NOTIFICATION_CATALOG) {
      const view = getEffectiveCategoryView(cat.id);
      if (view.enabled) activeCategories++;
      for (const ev of cat.events) {
        totalEvents++;
        const evEnabled = view.enabled && view.events?.[ev.key] !== false;
        if (evEnabled) activeEvents++;
        else disabledEvents++;
      }
    }
    return {
      totalCategories: ADMIN_NOTIFICATION_CATALOG.length,
      activeCategories,
      totalEvents,
      activeEvents,
      disabledEvents,
    };
  }, [getEffectiveCategoryView]);

  const handleBranchScopeEnabledToggle = () => {
    if (!activeBranchId) return;
    haptic.impact('light');
    setSettings((prev) => {
      const curOv = ensureBranchOverride(prev, activeBranchId);
      return {
        ...prev,
        branchOverrides: {
          ...prev.branchOverrides,
          [activeBranchId]: {
            ...curOv,
            enabled: curOv.enabled === false ? true : false,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setIsDirty(true);
  };

  const toggleCategoryEnabled = (catId: AdminNotificationCategory) => {
    const isRestrictedForManager =
      !viewerScope.isSuperAdmin && ['system', 'security', 'admins', 'reports'].includes(catId);
    if (isRestrictedForManager) {
      showToast('Ushbu kategoriyani faqat Super Admin boshqara oladi', 'warning');
      return;
    }

    haptic.impact('light');
    setSettings((prev) => {
      if (!activeBranchId) {
        const nextEnabled = !prev.categories[catId].enabled;
        return {
          ...prev,
          categories: {
            ...prev.categories,
            [catId]: { ...prev.categories[catId], enabled: nextEnabled },
          },
        };
      }
      const curOv = ensureBranchOverride(prev, activeBranchId);
      const curCatOv = curOv.categories?.[catId] || {};
      const currentVal = curCatOv.enabled ?? prev.categories[catId]?.enabled ?? true;
      return {
        ...prev,
        branchOverrides: {
          ...prev.branchOverrides,
          [activeBranchId]: {
            ...curOv,
            categories: {
              ...curOv.categories,
              [catId]: { ...curCatOv, enabled: !currentVal },
            },
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setIsDirty(true);
  };

  const toggleCategoryChannel = (catId: AdminNotificationCategory, channel: NotificationChannelType) => {
    const isRestrictedForManager =
      !viewerScope.isSuperAdmin && ['system', 'security', 'admins', 'reports'].includes(catId);
    if (isRestrictedForManager) {
      showToast('Ushbu kategoriyani faqat Super Admin boshqara oladi', 'warning');
      return;
    }

    haptic.impact('light');
    setSettings((prev) => {
      if (!activeBranchId) {
        const curCat = prev.categories[catId];
        const nextVal = !curCat.channels[channel];
        const nextEventConfigs = { ...curCat.eventConfigs };
        for (const evKey of Object.keys(nextEventConfigs)) {
          nextEventConfigs[evKey] = {
            ...nextEventConfigs[evKey],
            channels: { ...nextEventConfigs[evKey].channels, [channel]: nextVal },
          };
        }
        return {
          ...prev,
          categories: {
            ...prev.categories,
            [catId]: {
              ...curCat,
              channels: { ...curCat.channels, [channel]: nextVal },
              eventConfigs: nextEventConfigs,
            },
          },
        };
      }

      const curOv = ensureBranchOverride(prev, activeBranchId);
      const curCatOv = curOv.categories?.[catId] || {};
      const currentVal = curCatOv.channels?.[channel] ?? prev.categories[catId]?.channels?.[channel] ?? true;
      return {
        ...prev,
        branchOverrides: {
          ...prev.branchOverrides,
          [activeBranchId]: {
            ...curOv,
            categories: {
              ...curOv.categories,
              [catId]: {
                ...curCatOv,
                channels: { ...(curCatOv.channels || {}), [channel]: !currentVal },
              },
            },
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setIsDirty(true);
  };

  const toggleEventEnabled = (catId: AdminNotificationCategory, eventKey: string) => {
    const isRestrictedForManager =
      !viewerScope.isSuperAdmin && ['system', 'security', 'admins', 'reports'].includes(catId);
    if (isRestrictedForManager) {
      showToast('Ushbu hodisani faqat Super Admin boshqara oladi', 'warning');
      return;
    }

    haptic.impact('light');
    setSettings((prev) => {
      if (!activeBranchId) {
        const curCat = prev.categories[catId];
        const nextEnabled = !(curCat.events[eventKey] !== false);
        const curEvCfg = curCat.eventConfigs?.[eventKey];
        return {
          ...prev,
          categories: {
            ...prev.categories,
            [catId]: {
              ...curCat,
              events: { ...curCat.events, [eventKey]: nextEnabled },
              eventConfigs: {
                ...curCat.eventConfigs,
                [eventKey]: {
                  ...(curEvCfg || {
                    enabled: nextEnabled,
                    channels: { ...curCat.channels },
                    priority: 'MEDIUM',
                    roles: ['SUPER_ADMIN'],
                    branchIds: [],
                    schedule: 'realtime',
                  }),
                  enabled: nextEnabled,
                },
              },
            },
          },
        };
      }

      const curOv = ensureBranchOverride(prev, activeBranchId);
      const curCatOv = curOv.categories?.[catId] || {};
      const curVal =
        curCatOv.events?.[eventKey] ??
        curCatOv.eventConfigs?.[eventKey]?.enabled ??
        prev.categories[catId]?.events?.[eventKey] ??
        true;
      return {
        ...prev,
        branchOverrides: {
          ...prev.branchOverrides,
          [activeBranchId]: {
            ...curOv,
            categories: {
              ...curOv.categories,
              [catId]: {
                ...curCatOv,
                events: { ...(curCatOv.events || {}), [eventKey]: !curVal },
                eventConfigs: {
                  ...(curCatOv.eventConfigs || {}),
                  [eventKey]: { ...(curCatOv.eventConfigs?.[eventKey] || {}), enabled: !curVal },
                },
              },
            },
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setIsDirty(true);
  };

  const updateEventConfig = (
    catId: AdminNotificationCategory,
    eventKey: string,
    patch: {
      channelToggle?: NotificationChannelType;
      priority?: NotificationPriority;
      toggleRole?: NotificationRecipientRole;
      toggleBranchId?: string | 'ALL';
      schedule?: NotificationScheduleFrequency;
      templateUz?: string;
    }
  ) => {
    setSettings((prev) => {
      const globalCat = prev.categories[catId];
      const baseEvCfg = globalCat.eventConfigs[eventKey] || {
        enabled: globalCat.events[eventKey] !== false,
        channels: { ...globalCat.channels },
        priority: 'MEDIUM' as NotificationPriority,
        roles: ['SUPER_ADMIN'] as NotificationRecipientRole[],
        branchIds: [],
        schedule: 'realtime' as NotificationScheduleFrequency,
      };

      if (!activeBranchId) {
        const nextCfg = { ...baseEvCfg };
        if (patch.channelToggle) {
          nextCfg.channels = {
            ...nextCfg.channels,
            [patch.channelToggle]: !nextCfg.channels[patch.channelToggle],
          };
        }
        if (patch.priority) nextCfg.priority = patch.priority;
        if (patch.schedule) nextCfg.schedule = patch.schedule;
        if (typeof patch.templateUz === 'string') nextCfg.templateUz = patch.templateUz;
        if (patch.toggleRole) {
          const exists = nextCfg.roles.includes(patch.toggleRole);
          const nextRoles = exists
            ? nextCfg.roles.filter((r) => r !== patch.toggleRole)
            : [...nextCfg.roles, patch.toggleRole];
          if (nextRoles.length > 0) nextCfg.roles = nextRoles;
        }
        if (patch.toggleBranchId) {
          if (patch.toggleBranchId === 'ALL') {
            nextCfg.branchIds = [];
          } else {
            const exists = nextCfg.branchIds.includes(patch.toggleBranchId);
            nextCfg.branchIds = exists
              ? nextCfg.branchIds.filter((b) => b !== patch.toggleBranchId)
              : [...nextCfg.branchIds, patch.toggleBranchId];
          }
        }

        return {
          ...prev,
          categories: {
            ...prev.categories,
            [catId]: {
              ...globalCat,
              eventConfigs: { ...globalCat.eventConfigs, [eventKey]: nextCfg },
            },
          },
        };
      }

      const curOv = ensureBranchOverride(prev, activeBranchId);
      const curCatOv = curOv.categories?.[catId] || {};
      const curEvOv = curCatOv.eventConfigs?.[eventKey] || {};
      const nextEvOv = { ...curEvOv };

      if (patch.channelToggle) {
        const curVal =
          curEvOv.channels?.[patch.channelToggle] ??
          curCatOv.channels?.[patch.channelToggle] ??
          baseEvCfg.channels[patch.channelToggle];
        nextEvOv.channels = { ...(nextEvOv.channels || {}), [patch.channelToggle]: !curVal };
      }
      if (patch.priority) nextEvOv.priority = patch.priority;
      if (patch.schedule) nextEvOv.schedule = patch.schedule;
      if (typeof patch.templateUz === 'string') nextEvOv.templateUz = patch.templateUz;
      if (patch.toggleRole) {
        const curRoles = curEvOv.roles || baseEvCfg.roles;
        const exists = curRoles.includes(patch.toggleRole);
        const nextRoles = exists ? curRoles.filter((r) => r !== patch.toggleRole) : [...curRoles, patch.toggleRole];
        if (nextRoles.length > 0) nextEvOv.roles = nextRoles;
      }

      return {
        ...prev,
        branchOverrides: {
          ...prev.branchOverrides,
          [activeBranchId]: {
            ...curOv,
            categories: {
              ...curOv.categories,
              [catId]: {
                ...curCatOv,
                eventConfigs: { ...(curCatOv.eventConfigs || {}), [eventKey]: nextEvOv },
              },
            },
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setIsDirty(true);
  };

  const handleSave = async (confirmCriticalOverride = false) => {
    setSaving(true);
    haptic.impact('medium');
    try {
      const payload = viewerScope.isSuperAdmin
        ? { ...settings, ...(confirmCriticalOverride ? { confirmCriticalOverride: true } : {}) }
        : {
            branchOverrides: {
              [viewerScope.assignedBranchId || '']:
                settings.branchOverrides?.[viewerScope.assignedBranchId || ''] || {
                  branchId: viewerScope.assignedBranchId,
                  enabled: true,
                  categories: {},
                },
            },
          };

      const res = await appNotificationService.updateSuperAdminNotificationSettings(payload);
      if (res.code === 'CRITICAL_POLICY_CONFIRM_REQUIRED') {
        setCriticalConfirmModal({
          mode: 'save',
          attempts: res.protectedAttempts || [],
          message: res.error,
        });
        return;
      }

      if (res.success && res.settings) {
        setSettings(res.settings);
        if (res.telegramStatus) setTelegramStatus(res.telegramStatus);
        if (res.historyStats) setHistoryStats(res.historyStats);
        setIsDirty(false);
        setCriticalConfirmModal(null);
        showToast('Bildirishnomalar markazi sozlamalari saqlandi va kuchga kirdi!', 'success');
      } else {
        showToast(res.error || 'Sozlamalarni saqlashda xatolik', 'warning');
      }
    } catch {
      showToast('Server bilan ulanishda xatolik', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAction = async (
    action: 'enable_all' | 'disable_all',
    confirmCriticalOverride = false
  ) => {
    haptic.impact('medium');
    setBulkBusy(true);
    try {
      const res = await appNotificationService.bulkUpdateNotificationSettings({
        action,
        branchId: activeBranchId,
        ...(confirmCriticalOverride ? { confirmCriticalOverride: true } : {}),
      });
      if (res.code === 'CRITICAL_POLICY_CONFIRM_REQUIRED') {
        setCriticalConfirmModal({
          mode: 'bulk',
          bulkAction: action,
          attempts: [{ category: 'system', labelUz: 'Tizim va Xavfsizlik ogohlantirishlari' }],
          message: res.error,
        });
        return;
      }
      if (res.success && res.settings) {
        setSettings(res.settings);
        setIsDirty(false);
        setCriticalConfirmModal(null);
        showToast(
          action === 'enable_all' ? 'Barcha ruxsat etilgan bildirishnomalar yoqildi' : 'Bildirishnomalar o‘chirildi',
          'success'
        );
      } else {
        showToast(res.error || 'Ommaviy o‘zgartirishda xatolik', 'warning');
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSendTest = async (catId: AdminNotificationCategory, eventKey: string) => {
    haptic.impact('light');
    setTestingKey(`${catId}:${eventKey}`);
    try {
      const res = await appNotificationService.sendTestNotification({
        category: catId,
        eventKey,
        channel: 'both',
        branchId: activeBranchId,
      });
      if (res.success) {
        if (res.telegramStatus) setTelegramStatus(res.telegramStatus);
        if (res.historyStats) setHistoryStats(res.historyStats);
        const r = res.result;
        if (r?.skipped) {
          showToast(`Test o‘tkazib yuborildi (${r.reason || 'policy'}) — Tarixga SKIPPED yozildi`, 'info');
        } else {
          showToast(
            `Test yuborildi: Admin ${r?.inAppSent ? 'OK' : 'OFF'} / Telegram ${r?.telegramSent ? 'OK' : r?.telegramError || 'OFF'}`,
            r?.telegramSent || r?.inAppSent ? 'success' : 'warning'
          );
        }
      } else {
        showToast(res.error || 'Test yuborishda xatolik', 'warning');
      }
    } finally {
      setTestingKey(null);
    }
  };

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ADMIN_NOTIFICATION_CATALOG.filter((cat) => {
      if (categoryFilter !== 'all' && cat.id !== categoryFilter) return false;
      if (!viewerScope.isSuperAdmin && cat.superAdminOnly) return false;
      const view = getEffectiveCategoryView(cat.id);
      const matchingEvents = cat.events.filter((ev) => {
        const evCfg = view.eventConfigs?.[ev.key];
        const brEvCfg = (view as any).branchEventConfigs?.[ev.key];
        const evPriority = brEvCfg?.priority || evCfg?.priority || ev.priority;
        const evActive = view.enabled && view.events?.[ev.key] !== false;

        if (priorityFilter !== 'ALL' && evPriority !== priorityFilter) return false;
        if (statusFilter === 'ACTIVE' && !evActive) return false;
        if (statusFilter === 'DISABLED' && evActive) return false;
        if (q) {
          const hay = `${cat.labelUz} ${ev.labelUz} ${ev.descriptionUz} ${ev.key}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return matchingEvents.length > 0;
    });
  }, [categoryFilter, priorityFilter, statusFilter, searchQuery, viewerScope.isSuperAdmin, getEffectiveCategoryView]);

  const branchMasterEnabled = activeBranchId ? settings.branchOverrides?.[activeBranchId]?.enabled !== false : true;

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-5">
      {/* Header & Save Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-black text-slate-900 font-heading flex items-center gap-2">
              <Bell className="w-4 h-4 text-red-600" />
              <span>Markazlashgan Aqlli Bildirishnomalar Markazi</span>
            </h3>
            <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
              <span>{viewerScope.isSuperAdmin ? 'Super Admin' : 'Filial boshqaruvi'}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Telegram va Admin Panel bildirishnomalari, filial kesimi, rollar, sokit soatlar va yuborish tarixi yagona markazda
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {branches.length > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
              <Building2 className="w-3.5 h-3.5 text-slate-500" />
              {viewerScope.isSuperAdmin ? (
                <select
                  value={selectedBranchScope}
                  onChange={(e) => setSelectedBranchScope(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="GLOBAL">Barcha filiallar (Global)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-bold text-slate-800">
                  {branches.find((b) => b.id === activeBranchId)?.name || activeBranchId || 'Mening filialim'}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {activeSubTab !== 'history' && (
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving || loading}
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                isDirty ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? 'Saqlanmoqda...' : isDirty ? 'Saqlash' : 'Saqlangan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI & Channel Status Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
          <div className="text-[11px] font-semibold text-slate-500">Hodisalar holati</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900">{summaryStats.activeEvents}</span>
            <span className="text-xs text-slate-500">faol / {summaryStats.disabledEvents} o‘chirilgan</span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
          <div className="text-[11px] font-semibold text-slate-500">Kanallar ulanishi</div>
          <div className="mt-1 text-xs font-bold text-slate-800 flex items-center gap-2 flex-wrap">
            <span className={telegramStatus?.configured && telegramStatus?.superAdminLinked ? 'text-emerald-700' : 'text-amber-700'}>
              Telegram: {telegramStatus?.configured && telegramStatus?.superAdminLinked ? 'Tayyor' : 'Tekshirish kerak'}
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-emerald-700">Admin: ON</span>
          </div>
          {telegramStatus?.superAdminChatIdMasked && (
            <div className="text-[10px] font-mono text-slate-500 mt-0.5">ID: {telegramStatus.superAdminChatIdMasked}</div>
          )}
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
          <div className="text-[11px] font-semibold text-slate-500">Yetkazish natijalari</div>
          <div className="mt-1 text-xs font-bold flex items-center gap-2 flex-wrap">
            <span className="text-emerald-700">{historyStats.sent} yuborilgan</span>
            <span className="text-slate-300">/</span>
            <span className={historyStats.failed + historyStats.retrying > 0 ? 'text-red-600' : 'text-slate-500'}>
              {historyStats.failed + historyStats.retrying} xato
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-500">{historyStats.skipped} skip</span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
          <div className="text-[11px] font-semibold text-slate-500">Sokit soatlar va Hisobot</div>
          <div className="mt-1 text-xs font-bold text-slate-800">
            <span>{settings.quietHours.enabled ? `Sokit: ${settings.quietHours.startTime}-${settings.quietHours.endTime}` : 'Sokit soat: OFF'}</span>
            <span className="text-slate-300 mx-1.5">•</span>
            <span>{settings.dailyReport.enabled ? `Hisobot ${settings.dailyReport.time}` : 'Hisobot OFF'}</span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 flex-wrap">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSubTab('events')}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'events'
                ? 'border-red-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Kanallar va Hodisalar ({summaryStats.totalCategories})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('rules')}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'rules'
                ? 'border-red-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Aqlli Qoidalar va Hisobotlar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'history'
                ? 'border-red-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Yuborish Tarixi va Xatolar</span>
            {historyStats.failed + historyStats.retrying > 0 && (
              <span className="text-[10px] font-mono font-bold text-red-600 tabular-nums">
                ({historyStats.failed + historyStats.retrying})
              </span>
            )}
          </button>
        </div>

        {activeBranchId && (
          <div className="pb-2 flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Filial bildirishnomalari:</span>
            <button
              type="button"
              onClick={handleBranchScopeEnabledToggle}
              className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                branchMasterEnabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              {branchMasterEnabled ? 'YOQILGAN' : 'O‘CHIRILGAN'}
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      {loading && !settings.updatedAt ? (
        <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-red-500" />
          <span>Markazlashgan bildirishnomalar yuklanmoqda...</span>
        </div>
      ) : loadError ? (
        <div className="py-10 text-center text-xs text-red-600 flex flex-col items-center gap-2">
          <AlertTriangle className="w-5 h-5" />
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadSettings}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold cursor-pointer"
          >
            Qayta urinish
          </button>
        </div>
      ) : activeSubTab === 'rules' ? (
        <NotificationSmartRulesPanel
          settings={settings}
          isSuperAdmin={viewerScope.isSuperAdmin}
          dailyLogs={dailyLogs}
          weeklyLogs={weeklyLogs}
          onChangeSettings={(updater) => {
            setSettings(updater);
            setIsDirty(true);
          }}
          onSettingsReplaced={(next) => {
            setSettings(next);
            setIsDirty(false);
          }}
          showToast={showToast}
        />
      ) : activeSubTab === 'history' ? (
        <NotificationHistoryPanel
          branches={branches}
          isSuperAdmin={viewerScope.isSuperAdmin}
          assignedBranchId={viewerScope.assignedBranchId}
          showToast={showToast}
          onStatsUpdated={(st) => setHistoryStats({ duplicatesSuppressed: 0, ...st })}
        />
      ) : (
        <div className="space-y-4">
          {/* Search, Filters & Bulk Actions Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Hodisa yoki kalit so‘z..."
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <option value="all">Barcha kategoriyalar (13)</option>
                {ADMIN_NOTIFICATION_CATALOG.filter((c) => viewerScope.isSuperAdmin || !c.superAdminOnly).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.labelUz}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Barcha muhimliklar</option>
                <option value="CRITICAL">Kritik (Critical)</option>
                <option value="HIGH">Yuqori (High)</option>
                <option value="MEDIUM">O‘rtacha (Medium)</option>
                <option value="LOW">Past (Low)</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Holat: Barchasi</option>
                <option value="ACTIVE">Faqat yoqilganlar</option>
                <option value="DISABLED">Faqat o‘chirilganlar</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('enable_all')}
                className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Barchasini yoqish</span>
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('disable_all')}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>Barchasini o‘chirish</span>
              </button>
            </div>
          </div>

          {/* 13 Categories Accordion List */}
          {filteredCategories.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
              Filtr bo‘yicha mos hodisa topilmadi.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCategories.map((cat) => {
                const view = getEffectiveCategoryView(cat.id);
                const isExpanded = Boolean(expandedCategories[cat.id] || searchQuery.trim());
                const enabledCount = cat.events.filter((e) => view.events?.[e.key] !== false).length;
                const isRestricted = !viewerScope.isSuperAdmin && Boolean(cat.criticalPolicyProtected || cat.superAdminOnly);

                const matchingEvents = cat.events.filter((ev) => {
                  const evCfg = view.eventConfigs?.[ev.key];
                  const brEvCfg = (view as any).branchEventConfigs?.[ev.key];
                  const evPriority = brEvCfg?.priority || evCfg?.priority || ev.priority;
                  const evActive = view.enabled && view.events?.[ev.key] !== false;
                  if (priorityFilter !== 'ALL' && evPriority !== priorityFilter) return false;
                  if (statusFilter === 'ACTIVE' && !evActive) return false;
                  if (statusFilter === 'DISABLED' && evActive) return false;
                  if (searchQuery.trim()) {
                    const q = searchQuery.trim().toLowerCase();
                    return `${cat.labelUz} ${ev.labelUz} ${ev.descriptionUz} ${ev.key}`.toLowerCase().includes(q);
                  }
                  return true;
                });

                return (
                  <div
                    key={cat.id}
                    className={`rounded-xl border transition-colors ${
                      view.enabled ? 'border-slate-200 bg-white' : 'border-slate-200/80 bg-slate-50/70 opacity-80'
                    }`}
                  >
                    {/* Category Header */}
                    <div className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          disabled={isRestricted}
                          onClick={() => toggleCategoryEnabled(cat.id)}
                          role="switch"
                          aria-checked={view.enabled}
                          className={`mt-0.5 w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-40 ${
                            view.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              view.enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-900">{cat.labelUz}</span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500">
                              {enabledCount}/{cat.events.length} faol
                            </span>
                            {cat.criticalPolicyProtected && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800">
                                <Lock className="w-3 h-3" />
                                <span>Himoyalangan</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{cat.descriptionUz}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(['inApp', 'telegram', 'email'] as NotificationChannelType[]).map((ch) => {
                          const on = Boolean(view.channels[ch]);
                          return (
                            <button
                              key={ch}
                              type="button"
                              disabled={!view.enabled || isRestricted}
                              onClick={() => toggleCategoryChannel(cat.id, ch)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                on
                                  ? ch === 'telegram'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : ch === 'inApp'
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-white text-slate-400 border-slate-200'
                              }`}
                            >
                              {ch === 'inApp' ? (
                                <Smartphone className="w-3 h-3" />
                              ) : ch === 'telegram' ? (
                                <MessageSquare className="w-3 h-3" />
                              ) : (
                                <Mail className="w-3 h-3" />
                              )}
                              <span>{ch === 'inApp' ? 'Admin' : ch === 'telegram' ? 'Telegram' : 'Email'}</span>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => setExpandedCategories((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                          className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer"
                          title="Hodisalarni ochish"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Event Rows (Hairline dividers, clean single elevation) */}
                    {isExpanded && (
                      <div className="border-t border-slate-100 divide-y divide-slate-100">
                        {matchingEvents.map((ev) => {
                          const evEnabled = view.events?.[ev.key] !== false;
                          const globalEvCfg = view.eventConfigs?.[ev.key];
                          const brEvCfg = (view as any).branchEventConfigs?.[ev.key];

                          const effectivePriority: NotificationPriority =
                            brEvCfg?.priority || globalEvCfg?.priority || ev.priority;
                          const effectiveRoles: NotificationRecipientRole[] =
                            brEvCfg?.roles || globalEvCfg?.roles || ev.defaultRoles;
                          const effectiveSchedule: NotificationScheduleFrequency =
                            brEvCfg?.schedule || globalEvCfg?.schedule || 'realtime';
                          const effectiveChannels = {
                            inApp: brEvCfg?.channels?.inApp ?? globalEvCfg?.channels?.inApp ?? view.channels.inApp,
                            telegram:
                              brEvCfg?.channels?.telegram ?? globalEvCfg?.channels?.telegram ?? view.channels.telegram,
                            email: brEvCfg?.channels?.email ?? globalEvCfg?.channels?.email ?? view.channels.email,
                          };
                          const effectiveBranchIds: string[] = globalEvCfg?.branchIds || [];
                          const effectiveTemplateUz = brEvCfg?.templateUz ?? globalEvCfg?.templateUz ?? '';

                          const detailOpen = Boolean(expandedEventDetails[`${cat.id}:${ev.key}`]);
                          const isProtectedEv = isCriticalPolicyProtectedEvent(cat.id, ev.key);
                          const testingThis = testingKey === `${cat.id}:${ev.key}`;

                          return (
                            <div key={ev.key} className="px-4 py-3 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-slate-900">{ev.labelUz}</span>
                                    {isProtectedEv && <Lock className="w-3 h-3 text-amber-600 shrink-0" />}
                                    <span
                                      className={`text-[10px] font-bold uppercase ${
                                        PRIORITY_OPTIONS.find((p) => p.value === effectivePriority)?.colorClass ||
                                        'text-slate-500'
                                      }`}
                                    >
                                      {effectivePriority}
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      • {SCHEDULE_OPTIONS.find((s) => s.value === effectiveSchedule)?.label}
                                    </span>
                                    <span className="text-[10px] text-slate-400 truncate">
                                      • {effectiveRoles.length} rol
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">{ev.descriptionUz}</div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                  {/* Quick per-event channel icons */}
                                  {(['inApp', 'telegram', 'email'] as NotificationChannelType[]).map((ch) => {
                                    const chOn = effectiveChannels[ch];
                                    return (
                                      <button
                                        key={ch}
                                        type="button"
                                        disabled={!view.enabled || !evEnabled || isRestricted}
                                        onClick={() => updateEventConfig(cat.id, ev.key, { channelToggle: ch })}
                                        title={`${ch === 'inApp' ? 'Admin Panel' : ch === 'telegram' ? 'Telegram' : 'Email'}: ${
                                          chOn ? 'ON' : 'OFF'
                                        }`}
                                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-35 ${
                                          chOn
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-400 border-slate-200'
                                        }`}
                                      >
                                        {ch === 'inApp' ? (
                                          <Smartphone className="w-3 h-3" />
                                        ) : ch === 'telegram' ? (
                                          <MessageSquare className="w-3 h-3" />
                                        ) : (
                                          <Mail className="w-3 h-3" />
                                        )}
                                      </button>
                                    );
                                  })}

                                  <button
                                    type="button"
                                    disabled={testingThis}
                                    onClick={() => handleSendTest(cat.id, ev.key)}
                                    title="Sinov xabari yuborish"
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    {testingThis ? (
                                      <RefreshCw className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <FlaskConical className="w-3 h-3" />
                                    )}
                                    <span>Test</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedEventDetails((prev) => ({
                                        ...prev,
                                        [`${cat.id}:${ev.key}`]: !prev[`${cat.id}:${ev.key}`],
                                      }))
                                    }
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-600 cursor-pointer"
                                  >
                                    {detailOpen ? 'Yopish' : 'Sozlash'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={!view.enabled || isRestricted}
                                    onClick={() => toggleEventEnabled(cat.id, ev.key)}
                                    role="switch"
                                    aria-checked={evEnabled}
                                    className={`w-9 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-40 ${
                                      evEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                                        evEnabled ? 'translate-x-4' : 'translate-x-0'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Granular Event Policy Editor */}
                              {detailOpen && (
                                <div className="pt-2.5 mt-1 border-t border-slate-100 bg-slate-50/70 rounded-lg p-3 space-y-3 text-xs">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                        Xabar muhimligi (Priority)
                                      </label>
                                      <select
                                        disabled={isRestricted}
                                        value={effectivePriority}
                                        onChange={(e) =>
                                          updateEventConfig(cat.id, ev.key, {
                                            priority: e.target.value as NotificationPriority,
                                          })
                                        }
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                                      >
                                        {PRIORITY_OPTIONS.map((p) => (
                                          <option key={p.value} value={p.value}>
                                            {p.label} ({p.value})
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                        Yuborish chastotasi
                                      </label>
                                      <select
                                        disabled={isRestricted}
                                        value={effectiveSchedule}
                                        onChange={(e) =>
                                          updateEventConfig(cat.id, ev.key, {
                                            schedule: e.target.value as NotificationScheduleFrequency,
                                          })
                                        }
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                                      >
                                        {SCHEDULE_OPTIONS.map((s) => (
                                          <option key={s.value} value={s.value}>
                                            {s.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>

                                  {/* Role-Based Recipients */}
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                                      Qabul qiluvchi rollar
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                      {NOTIFICATION_ROLES_META.map((roleMeta) => {
                                        const selected = effectiveRoles.includes(roleMeta.id);
                                        return (
                                          <button
                                            key={roleMeta.id}
                                            type="button"
                                            disabled={isRestricted}
                                            onClick={() => updateEventConfig(cat.id, ev.key, { toggleRole: roleMeta.id })}
                                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                              selected
                                                ? 'bg-slate-900 text-white border-slate-900'
                                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                          >
                                            {roleMeta.labelUz}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  {/* Branch Filter (Global mode only) */}
                                  {isGlobalScope && branches.length > 0 && (
                                    <div>
                                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                                        Filiallar qamrovi
                                      </label>
                                      <div className="flex flex-wrap gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => updateEventConfig(cat.id, ev.key, { toggleBranchId: 'ALL' })}
                                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                            effectiveBranchIds.length === 0
                                              ? 'bg-emerald-600 text-white border-emerald-600'
                                              : 'bg-white text-slate-600 border-slate-200'
                                          }`}
                                        >
                                          Barcha filiallar
                                        </button>
                                        {branches.map((b) => {
                                          const sel = effectiveBranchIds.includes(b.id);
                                          return (
                                            <button
                                              key={b.id}
                                              type="button"
                                              onClick={() => updateEventConfig(cat.id, ev.key, { toggleBranchId: b.id })}
                                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                                sel
                                                  ? 'bg-slate-900 text-white border-slate-900'
                                                  : 'bg-white text-slate-600 border-slate-200'
                                              }`}
                                            >
                                              {b.name}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  {/* Notification Template */}
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                      Maxsus shablon (ixtiyoriy — o‘zgaruvchilar: {'{{orderNumber}}'}, {'{{branchName}}'}, {'{{amount}}'})
                                    </label>
                                    <input
                                      type="text"
                                      disabled={isRestricted}
                                      value={effectiveTemplateUz}
                                      onChange={(e) =>
                                        updateEventConfig(cat.id, ev.key, { templateUz: e.target.value })
                                      }
                                      placeholder="Bo‘sh qoldirilsa standart tizim matni ishlatiladi"
                                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom Save Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <span className="text-[11px] text-slate-500 tabular-nums">
              {settings.updatedAt
                ? `Oxirgi yangilanish: ${new Date(settings.updatedAt).toLocaleString('uz-UZ')}${
                    settings.updatedBy ? ` (${settings.updatedBy})` : ''
                  }`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Critical Policy Confirmation Modal */}
      {criticalConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">Kritik ogohlantirish siyosati</h4>
                <p className="text-xs text-slate-600 mt-1">
                  {criticalConfirmModal.message ||
                    'Tizim va xavfsizlik ogohlantirishlarini o‘chirish maxsus Super Admin tasdiqini talab qiladi.'}
                </p>
              </div>
            </div>

            {criticalConfirmModal.attempts.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-bold">Himoyalangan elementlar:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {criticalConfirmModal.attempts.map((a, idx) => (
                    <li key={idx}>{a.labelUz}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCriticalConfirmModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={saving || bulkBusy}
                onClick={() => {
                  if (criticalConfirmModal.mode === 'save') {
                    handleSave(true);
                  } else if (criticalConfirmModal.bulkAction) {
                    handleBulkAction(criticalConfirmModal.bulkAction as any, true);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Tasdiqlash (Super Admin ruxsati)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
