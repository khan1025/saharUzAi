import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Bell,
  Send,
  Users,
  CheckCircle2,
  Sparkles,
  AlertTriangle,
  Clock,
  Radio,
  Trash2,
  CheckCheck,
  Archive,
  RefreshCw,
  Filter,
  Eye,
  PlusCircle,
  Inbox,
  Volume2,
  ArrowUpRight,
  Settings,
  UserCheck,
  Tag,
} from 'lucide-react';
import { db } from '../../services/database';
import { Customer, AppNotification } from '../../types';
import { useApp } from '../../context/AppContext';
import { appNotificationService } from '../../services/appNotificationService';
import { authService } from '../../services/authService';
import { ADMIN_NOTIFICATION_CATALOG, getCategoryMeta } from '../../config/superAdminNotificationConfig';
import { haptic } from '../../utils/haptic';
import { SwipeToDelete } from '../common/SwipeToDelete';

type NotificationTab = 'all' | 'unread' | 'read' | 'archived' | 'compose';

interface AdminNotificationsTabProps {
  onNavigateModule?: (module: string, options?: { entityId?: string }) => void;
}

export const AdminNotificationsTab: React.FC<AdminNotificationsTabProps> = ({ onNavigateModule }) => {
  const { showToast, isSuperAdmin: contextIsSuperAdmin } = useApp();
  const isSuperAdmin = Boolean(contextIsSuperAdmin || authService.isSuperAdmin());
  const isNotifRead = useCallback((n: AppNotification | undefined | null) => Boolean(n && (n.read || n.status === 'read')), []);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [branches] = useState(() => db.getBranches(false));
  const [customers, setCustomers] = useState<Customer[]>(() => db.getCustomers());
  
  // Initialize with local cache immediately to prevent blank / flashing states
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    return db.getAdminOperationalNotifications(isSuperAdmin).filter((n) => !n.isArchived);
  });
  const [counts, setCounts] = useState(() => appNotificationService.getAdminCounts());

  // Stale-While-Revalidate loading states
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  // In-flight request guards to prevent overlapping calls & duplicate reads
  const isFetchingRef = useRef(false);
  const markingIdsRef = useRef<Set<string>>(new Set());
  const isMarkingAllRef = useRef(false);
  const activeTabRef = useRef(activeTab);
  const activeCategoryRef = useRef(activeCategory);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    activeCategoryRef.current = activeCategory;
  }, [activeCategory]);

  const [form, setForm] = useState({
    target: 'ALL',
    type: 'SYSTEM_ALERT' as 'SYSTEM_ALERT' | 'PROMO' | 'SPECIAL_BONUS' | 'ORDER_UPDATE',
    titleUz: '',
    titleRu: '',
    messageUz: '',
    messageRu: '',
    actionUrl: '/catalog',
  });

  const reloadData = useCallback(
    async (options?: { background?: boolean }) => {
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;

      const currentTab = activeTabRef.current;
      const currentCategory = activeCategoryRef.current;
      const isBackground = !!options?.background;

      if (!isBackground && notifications.length === 0) {
        setIsInitialLoading(true);
      }
      setIsRefreshing(true);

      try {
        const res = await appNotificationService.fetchAdminNotifications({
          status: currentTab === 'compose' ? 'all' : (currentTab as any),
          category: currentCategory,
          branchId: isSuperAdmin ? selectedBranchId : undefined,
          limit: 100,
        });

        // Ensure we only apply if the active tab/category hasn't switched mid-flight
        if (activeTabRef.current === currentTab && activeCategoryRef.current === currentCategory) {
          setNotifications(res.notifications || []);
          if (res.counts) {
            setCounts(res.counts);
          }
        }
        setCustomers(db.getCustomers());
      } catch {
        // Local fallback with proper status & category filter
        const allNotifs = db.getAdminOperationalNotifications(isSuperAdmin);
        let filtered =
          currentTab === 'archived'
            ? allNotifs.filter((n) => !!n.isArchived)
            : allNotifs.filter((n) => !n.isArchived);
        if (currentTab === 'unread') {
          filtered = filtered.filter((n) => !isNotifRead(n));
        } else if (currentTab === 'read') {
          filtered = filtered.filter((n) => isNotifRead(n));
        }
        if (currentCategory !== 'all') {
          filtered = filtered.filter((n) => (n.data as any)?.category === currentCategory);
        }
        if (activeTabRef.current === currentTab && activeCategoryRef.current === currentCategory) {
          setNotifications(filtered);
          setCounts(db.getAdminOperationalNotificationCounts(isSuperAdmin));
        }
      } finally {
        setIsInitialLoading(false);
        setIsRefreshing(false);
        isFetchingRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [notifications.length, isSuperAdmin, isNotifRead]
  );

  const handleTabChange = useCallback(
    (newTab: NotificationTab) => {
      setActiveTab(newTab);
      activeTabRef.current = newTab;
      if (newTab !== 'compose') {
        const allNotifs = db.getAdminOperationalNotifications(isSuperAdmin);
        let immediate =
          newTab === 'archived'
            ? allNotifs.filter((n) => !!n.isArchived)
            : allNotifs.filter((n) => !n.isArchived);
        if (newTab === 'unread') {
          immediate = immediate.filter((n) => !isNotifRead(n));
        } else if (newTab === 'read') {
          immediate = immediate.filter((n) => isNotifRead(n));
        }
        if (activeCategoryRef.current !== 'all') {
          immediate = immediate.filter((n) => (n.data as any)?.category === activeCategoryRef.current);
        }
        setNotifications(immediate);
      }
    },
    [isSuperAdmin, isNotifRead]
  );

  // Synchronize on tab, category or branch change
  useEffect(() => {
    reloadData({ background: notifications.length > 0 });
  }, [activeTab, activeCategory, selectedBranchId, reloadData]);

  // Synchronize with external events safely without racing in-flight optimistic writes
  useEffect(() => {
    const handleSync = (e?: any) => {
      const detail = e?.detail;
      if (detail && typeof detail.unreadCount === 'number') {
        setCounts((prev) => ({
          totalCount: typeof detail.totalCount === 'number' ? detail.totalCount : prev.totalCount,
          unreadCount: detail.unreadCount,
          readCount: typeof detail.readCount === 'number' ? detail.readCount : prev.readCount,
          archivedCount: typeof detail.archivedCount === 'number' ? detail.archivedCount : prev.archivedCount,
        }));
      }

      // Never trigger a competing GET while our own optimistic PATCH/POST is still committing on the server
      if (detail?.source === 'optimistic' || detail?.source === 'server') {
        return;
      }

      // Real-time SSE events (new notifications or multi-admin read/archive/delete updates) refresh the list live
      reloadData({ background: true });
    };

    window.addEventListener('sahar:notifications-updated', handleSync);

    return () => {
      window.removeEventListener('sahar:notifications-updated', handleSync);
    };
  }, [reloadData]);

  const handleMarkAsRead = async (
    id: string,
    e?: React.MouseEvent,
    options?: { silentToast?: boolean }
  ) => {
    if (e) e.stopPropagation();

    // Strict idempotency guard: already read or currently being marked read -> no-op
    const target = notifications.find((n) => n.id === id);
    if ((target && isNotifRead(target)) || markingIdsRef.current.has(id)) {
      return;
    }

    markingIdsRef.current.add(id);
    haptic.impact('light');
    const nowIso = new Date().toISOString();

    // Optimistic local update (zero UI lag)
    setNotifications((prev) => {
      if (activeTabRef.current === 'unread') {
        return prev.filter((n) => n.id !== id);
      }
      return prev.map((n) =>
        n.id === id ? { ...n, read: true, status: 'read', readAt: n.readAt || nowIso } : n
      );
    });
    setCounts((prev) => ({
      ...prev,
      unreadCount: Math.max(0, prev.unreadCount - 1),
      readCount: Math.min(prev.totalCount, prev.readCount + 1),
    }));

    try {
      const res = await appNotificationService.markAsRead(id);
      if (res?.counts) {
        setCounts(res.counts);
      }
      if (!res?.success) {
        await reloadData({ background: true });
        showToast(res?.error || 'Xabarnoma holatini saqlab bo‘lmadi', 'warning');
        return;
      }
      if (!options?.silentToast && !res.alreadyRead) {
        showToast('Xabarnoma o‘qilgan deb belgilandi', 'success');
      }
    } finally {
      markingIdsRef.current.delete(id);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (isMarkingAllRef.current) return;
    const prevUnread = counts.unreadCount;
    if (prevUnread === 0) {
      showToast('O‘qilmagan xabarnomalar mavjud emas', 'info');
      return;
    }

    isMarkingAllRef.current = true;
    haptic.notification('success');
    const nowIso = new Date().toISOString();

    // Optimistic local update
    setNotifications((prev) => {
      if (activeTabRef.current === 'unread') {
        return [];
      }
      return prev.map((n) =>
        isNotifRead(n) ? n : { ...n, read: true, status: 'read', readAt: n.readAt || nowIso }
      );
    });
    setCounts((prev) => ({
      ...prev,
      unreadCount: 0,
      readCount: prev.totalCount,
    }));

    try {
      const res = await appNotificationService.markAllAsRead('admin');
      if (res?.counts) {
        setCounts(res.counts);
      }
      if (!res?.success) {
        await reloadData({ background: true });
        showToast(res?.error || 'Barcha xabarnomalarni saqlab bo‘lmadi', 'warning');
        return;
      }
      showToast(`Barcha (${prevUnread} ta) xabarnomalar o‘qilgan deb belgilandi!`, 'success');
    } finally {
      isMarkingAllRef.current = false;
    }
  };

  const handleDelete = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.notification('warning');
    if (!window.confirm('Haqiqatan ham ushbu bildirishnomani o‘chirmoqchimisiz?')) return;

    // Optimistic local update
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await appNotificationService.deleteNotification(id);
    showToast('Xabarnoma o‘chirildi', 'info');
  };

  const handleArchive = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.impact('light');

    // Optimistic local update
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await appNotificationService.archiveNotification(id);
    showToast('Xabarnoma arxivlandi', 'info');
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titleUz.trim() || !form.messageUz.trim()) return;

    setSending(true);
    haptic.impact('medium');
    try {
      const payload = {
        titleUz: form.titleUz.trim(),
        titleRu: form.titleRu.trim() || form.titleUz.trim(),
        messageUz: form.messageUz.trim(),
        messageRu: form.messageRu.trim() || form.messageUz.trim(),
        targetCustomerId: form.target === 'ALL' ? undefined : form.target,
        type: form.type,
      };

      const { authService } = await import('../../services/authService');
      const res = await fetch('/api/admin/notifications/broadcast', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        showToast(
          form.target === 'ALL'
            ? 'Barcha mijozlarga xabarnoma muvaffaqiyatli tarqatildi!'
            : 'Mijozga xabarnoma yuborildi!',
          'success'
        );
        setForm({
          target: 'ALL',
          type: 'SYSTEM_ALERT',
          titleUz: '',
          titleRu: '',
          messageUz: '',
          messageRu: '',
          actionUrl: '/catalog',
        });
        handleTabChange('all');
        reloadData();
      } else {
        showToast(data.error || 'Xatolik yuz berdi', 'warning');
      }
    } catch {
      showToast('Tarmoq xatosi', 'warning');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in text-slate-100 max-w-7xl mx-auto">
      {/* Header KPI Cards (Single Source of Truth) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Notifications */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Jami xabarnomalar
            </div>
            <div className="text-2xl font-black text-white mt-1">{counts.totalCount}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300">
            <Inbox className="w-5 h-5" />
          </div>
        </div>

        {/* Unread Notifications (Crucial SSOT Counter) */}
        <div
          onClick={() => handleTabChange('unread')}
          className="bg-slate-900/90 border border-slate-800 hover:border-red-500/50 rounded-2xl p-4 flex items-center justify-between cursor-pointer transition-all shadow-xs"
        >
          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>O‘qilmaganlar</span>
              {counts.unreadCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-500" />
              )}
            </div>
            <div className="text-2xl font-black text-red-400 mt-1 tabular-nums">{counts.unreadCount}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
            <Bell className="w-5 h-5" />
          </div>
        </div>

        {/* Read Notifications */}
        <div
          onClick={() => handleTabChange('read')}
          className="bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-4 flex items-center justify-between cursor-pointer transition-all shadow-xs"
        >
          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              O‘qilganlar
            </div>
            <div className="text-2xl font-black text-emerald-400 mt-1">{counts.readCount}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        {/* Quick Broadcast CTA */}
        <div
          onClick={() => handleTabChange('compose')}
          className="bg-gradient-to-tr from-amber-600/20 to-rose-600/20 border border-amber-500/30 hover:border-amber-400/60 rounded-2xl p-4 flex items-center justify-between cursor-pointer transition-all shadow-xs"
        >
          <div>
            <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
              Ommaviy push
            </div>
            <div className="text-sm font-bold text-white mt-1">Yangi xabarnoma</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 font-bold">
            <Send className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Tabs & Global Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => handleTabChange('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'all'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span>Barchasi</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'all' ? 'bg-slate-950 text-amber-400' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {counts.totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('unread')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'unread'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span>O‘qilmaganlar</span>
            {counts.unreadCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full font-mono bg-white text-red-600 font-black">
                {counts.unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('read')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'read'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span>O‘qilganlar</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'read' ? 'bg-slate-950 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {counts.readCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('archived')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'archived'
                ? 'bg-slate-700 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Arxivlanganlar</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'archived' ? 'bg-slate-950 text-slate-200' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {counts.archivedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('compose')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'compose'
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Xabarnoma yuborish</span>
          </button>
        </div>

        {/* Global Action: Mark All Read, Notification Settings & Refresh */}
        <div className="flex items-center gap-2 shrink-0">
          {isSuperAdmin && branches.length > 0 && activeTab !== 'compose' && (
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
              title="Filial bo‘yicha filtrlash"
            >
              <option value="ALL">Barcha filiallar</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {onNavigateModule && (
            <button
              type="button"
              onClick={() => onNavigateModule('notification_settings')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 hover:text-amber-200 transition-all cursor-pointer flex items-center gap-1.5"
              title="Markazlashgan bildirishnomalar sozlamalari"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sozlamalar</span>
            </button>
          )}

          {counts.unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllAsRead}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white transition-all cursor-pointer flex items-center gap-1.5"
              title="Barcha o‘qilmagan xabarnomalarni o‘qilgan deb belgilash"
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden xs:inline">Barchasini o‘qilgan qilish</span>
              <span className="xs:hidden">O‘qildi</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => reloadData()}
            disabled={isRefreshing}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Category Filter Strip (Operational Categories) */}
      {activeTab !== 'compose' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 border ${
              activeCategory === 'all'
                ? 'bg-slate-800 text-white border-amber-500/50'
                : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Barcha bo‘limlar
          </button>
          {ADMIN_NOTIFICATION_CATALOG.filter((cat) => isSuperAdmin || !cat.superAdminOnly).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 border ${
                activeCategory === cat.id
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {cat.shortLabelUz}
            </button>
          ))}
        </div>
      )}

      {/* Main Content Area */}
      {activeTab === 'compose' ? (
        /* Compose Broadcast Form */
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center text-slate-950 font-bold shrink-0">
              <Radio className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Ommaviy Xabarnoma Tarqatish (Broadcast)</h3>
              <p className="text-xs text-slate-400">
                Sahar.uz Mini App foydalanuvchilariga real vaqtda push va in-app bildirishnomalar yuborish
              </p>
            </div>
          </div>

          <form onSubmit={handleSendBroadcast} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Qabul qiluvchilar *</label>
                <select
                  value={form.target}
                  onChange={(e) => setForm({ ...form, target: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="ALL">📢 Barcha foydalanuvchilar ({customers.length} ta aktiv mijoz)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      👤 {c.name} ({c.phone || c.telegram_user_id || c.id})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Xabarnoma toifasi</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as any })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="SYSTEM_ALERT">⚠️ Tizim ogohlantirishi (System Alert)</option>
                  <option value="PROMO">🎉 Yangi aksiya va chegirma (Promo)</option>
                  <option value="SPECIAL_BONUS">🎁 Maxsus bonus yoki vaucher (Gift)</option>
                  <option value="ORDER_UPDATE">📦 Buyurtma xabarnomasi</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Sarlavha (O‘zbekcha) *</label>
                <input
                  type="text"
                  required
                  value={form.titleUz}
                  onChange={(e) => setForm({ ...form, titleUz: e.target.value })}
                  placeholder="Masalan: Bugun soat 18:00 gacha bepul yetkazish!"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Sarlavha (Ruscha)</label>
                <input
                  type="text"
                  value={form.titleRu}
                  onChange={(e) => setForm({ ...form, titleRu: e.target.value })}
                  placeholder="Бесплатная доставка сегодня до 18:00!"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Xabar matni (O‘zbekcha) *</label>
                <textarea
                  rows={3}
                  required
                  value={form.messageUz}
                  onChange={(e) => setForm({ ...form, messageUz: e.target.value })}
                  placeholder="Batafsil ma’lumotni yozing..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Xabar matni (Ruscha)</label>
                <textarea
                  rows={3}
                  value={form.messageRu}
                  onChange={(e) => setForm({ ...form, messageRu: e.target.value })}
                  placeholder="Подробный текст сообщения..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleTabChange('all')}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={sending}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/10 cursor-pointer"
              >
                <Send className={`w-4 h-4 ${sending ? 'animate-spin' : ''}`} />
                <span>{sending ? 'Yuborilmoqda...' : 'Xabarnomani Darhol Tarqatish'}</span>
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* Notifications List */
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <span>Xabarnomalar ro‘yxati</span>
              <span className="text-slate-500 font-normal">
                ({activeTab === 'unread' ? 'faqat o‘qilmaganlar' : activeTab === 'read' ? 'faqat o‘qilganlar' : activeTab === 'archived' ? 'arxivlanganlar' : 'barchasi'})
              </span>
            </h4>
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
              {isRefreshing && (
                <span className="flex items-center gap-1 text-[11px] text-amber-400 font-sans">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Sinxronlanmoqda...</span>
                </span>
              )}
              <span>{`${notifications.length} ta mavjud`}</span>
            </div>
          </div>

          {isInitialLoading && notifications.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs space-y-3">
              <RefreshCw className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
              <p className="text-slate-400 font-medium">Xabarnomalar serverdan yuklanmoqda...</p>
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/80 mx-auto flex items-center justify-center text-slate-400">
                <Bell className="w-6 h-6" />
              </div>
              <p className="font-medium text-slate-300">
                {activeTab === 'unread'
                  ? 'Barcha xabarnomalar o‘qilgan!'
                  : activeTab === 'read'
                  ? 'Hozircha o‘qilgan xabarnomalar mavjud emas'
                  : activeTab === 'archived'
                  ? 'Arxivlangan xabarnomalar mavjud emas'
                  : 'Hozircha operatsion bildirishnomalar yo‘q'}
              </p>
              <p className="text-[11px] text-slate-500">
                {activeTab === 'unread'
                  ? 'Yangi bildirishnomalar kelganda bu yerda aks etadi.'
                  : 'Buyurtma, ombor, moliya va xavfsizlik hodisalari real vaqtda bu yerda qayd etiladi.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {notifications.map((notif) => {
                const isUnread = !isNotifRead(notif);
                const meta = (notif.data || {}) as Record<string, any>;
                const catMeta = getCategoryMeta(meta.category);
                const targetModule = meta.targetModule || (notif.deepLink && !notif.deepLink.startsWith('/') ? notif.deepLink : undefined);
                const isCritical = notif.priority === 'CRITICAL';
                return (
                  <SwipeToDelete
                    key={notif.id}
                    itemId={notif.id}
                    scope="admin-notifications"
                    roundedClassName="rounded-xl"
                    deleteLabel="O‘chirish"
                    successMessage="Xabarnoma o‘chirildi"
                    onDelete={async () => {
                      await appNotificationService.deleteNotification(notif.id);
                      setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
                      reloadData({ background: true });
                    }}
                  >
                    <div
                      onClick={() => {
                        if (isUnread && !notif.isArchived) {
                          handleMarkAsRead(notif.id, undefined, { silentToast: true });
                        }
                      }}
                      className={`py-3.5 px-3 rounded-xl transition-all flex flex-col sm:flex-row items-start justify-between gap-3 text-xs ${
                        isUnread
                          ? 'bg-slate-900 border border-red-500/30 shadow-[inset_0_0_0_9999px_rgba(239,68,68,0.04)] cursor-pointer'
                          : 'bg-slate-900 hover:bg-slate-800/40 border border-slate-800/70'
                      }`}
                    >
                    <div className="flex items-start gap-3 w-full">
                      {/* Bell Indicator */}
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isCritical
                            ? 'bg-red-500/25 text-red-400 border border-red-500/40'
                            : isUnread
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isCritical ? <AlertTriangle className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-bold text-sm ${
                              isUnread ? 'text-white' : 'text-slate-300'
                            }`}
                          >
                            {notif.titleUz}
                          </span>

                          {isUnread && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider bg-red-600/90 text-white">
                              Yangi / O‘qilmagan
                            </span>
                          )}

                          {catMeta && (
                            <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              {catMeta.labelUz}
                            </span>
                          )}

                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-400">
                            {meta.eventLabelUz || notif.type}
                          </span>
                        </div>

                        <p className="text-slate-300 text-xs leading-relaxed whitespace-pre-line">
                          {notif.bodyUz || notif.messageUz}
                        </p>

                        {/* Metadata row: Timestamp, Branch, Actor, Target Object, Read Status */}
                        <div className="text-[11px] text-slate-400 flex items-center gap-2.5 flex-wrap pt-0.5 tabular-nums">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span>{meta.occurredAtTashkent || new Date(notif.createdAt).toLocaleString('uz-UZ')}</span>
                          </span>
                          {(meta.branchName || meta.branchId) && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="text-sky-300 font-semibold">
                                Filial: {meta.branchName || meta.branchId}
                              </span>
                            </>
                          )}
                          {meta.actorName && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="flex items-center gap-1 text-slate-300">
                                <UserCheck className="w-3 h-3 text-amber-400" />
                                <span>
                                  {meta.actorName}
                                  {meta.actorRole ? ` (${meta.actorRole})` : ''}
                                </span>
                              </span>
                            </>
                          )}
                          {(meta.entityLabel || meta.entityId) && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="flex items-center gap-1 text-slate-300">
                                <Tag className="w-3 h-3 text-sky-400" />
                                <span>{meta.entityLabel || meta.entityId}</span>
                              </span>
                            </>
                          )}
                          {!meta.actorName && !meta.entityLabel && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="flex items-center gap-1">
                                <Users className="w-3 h-3 text-slate-400" />
                                <span>
                                  {notif.customerId
                                    ? `Mijoz (${notif.customerId})`
                                    : 'Admin Engine'}
                                </span>
                              </span>
                            </>
                          )}
                          {isNotifRead(notif) && notif.readAt && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>O‘qilgan ({new Date(notif.readAt).toLocaleTimeString('uz-UZ')})</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions Toolbar */}
                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 pt-2 sm:pt-0">
                      {targetModule && onNavigateModule && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            haptic.impact('light');
                            if (isUnread && !notif.isArchived) {
                              handleMarkAsRead(notif.id, undefined, { silentToast: true });
                            }
                            onNavigateModule(targetModule, {
                              entityId: meta.orderId || meta.entityId,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                          title="Tegishli bo‘limga o‘tish"
                        >
                          <span>{targetModule === 'orders' ? 'Buyurtmani ochish' : 'Bo‘limga o‘tish'}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isUnread && !notif.isArchived && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(notif.id, e)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                          title="O‘qilgan deb belgilash"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>O‘qildi</span>
                        </button>
                      )}

                      {!notif.isArchived && (
                        <button
                          type="button"
                          onClick={(e) => handleArchive(notif.id, e)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all cursor-pointer"
                          title="Arxivlash"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => handleDelete(notif.id, e)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-all cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    </div>
                  </SwipeToDelete>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
