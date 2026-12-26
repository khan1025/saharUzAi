/**
 * SAHAR.UZ Professional Notification Center & Push Engine
 * "Sahardan arzon narxlar!"
 */

import { Order, Product, OrderStatus, AppNotification, AppNotificationType, AppNotificationCategory, NotificationPreference } from '../types';
import { db } from './database';
import { telegramService } from './telegramService';
import { authService } from './authService';

const PUSH_PREFS_KEY = 'sahar_push_notifications_enabled';

class AppNotificationService {
  private listeners: (() => void)[] = [];
  private cachedAdminCounts: {
    totalCount: number;
    unreadCount: number;
    readCount: number;
    archivedCount: number;
  } | null = null;
  private isSyncing = false;
  private lastCountsFetchTime = 0;

  constructor() {
    // Synchronize with database updates (only when local db mutated)
    db.subscribe(() => {
      const isSuper = authService.isSuperAdmin();
      const localCounts = db.getAdminOperationalNotificationCounts(isSuper);
      this.cachedAdminCounts = localCounts;
      this.notifyListeners();
    });

    // Initial background sync with server & real-time SSE cache synchronization
    if (typeof window !== 'undefined') {
      window.addEventListener('sahar:notifications-updated', (ev: Event) => {
        const detail = (ev as CustomEvent)?.detail;
        if (detail?.source === 'sse' && typeof detail.unreadCount === 'number') {
          const prev = this.cachedAdminCounts || db.getAdminOperationalNotificationCounts(authService.isSuperAdmin());
          this.cachedAdminCounts = {
            totalCount: typeof detail.totalCount === 'number' ? detail.totalCount : prev.totalCount,
            unreadCount: Math.max(0, Number(detail.unreadCount) || 0),
            readCount: typeof detail.readCount === 'number' ? detail.readCount : prev.readCount,
            archivedCount: typeof detail.archivedCount === 'number' ? detail.archivedCount : prev.archivedCount,
          };
          this.notifyListeners();
        }
      });

      setTimeout(() => {
        this.syncWithServer();
      }, 300);
    }
  }

  public subscribe(fn: () => void) {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((fn) => fn());
  }

  public isPushEnabled(): boolean {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem(PUSH_PREFS_KEY) !== 'false';
  }

  public setPushEnabled(enabled: boolean) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(PUSH_PREFS_KEY, enabled ? 'true' : 'false');
      if (enabled && 'Notification' in window && Notification.permission === 'default') {
        try {
          Notification.requestPermission();
        } catch {
          // ignore
        }
      }
    }
    this.notifyListeners();
  }

  private async fetchWithAdminAuth(url: string, init: RequestInit = {}): Promise<Response> {
    const buildInit = (): RequestInit => ({
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(init.headers || {}),
        ...authService.getAdminAuthHeaders(),
      },
    });

    let res = await fetch(url, buildInit());
    if (res.status === 401) {
      const recovered = await authService.recoverStaffSession(true).catch(() => false);
      if (recovered) {
        res = await fetch(url, buildInit());
      }
    }
    return res;
  }

  private emitCountsUpdated(
    counts: { totalCount: number; unreadCount: number; readCount: number; archivedCount: number } | null,
    meta: { source: 'optimistic' | 'server' | 'sse'; action?: string; notificationId?: string }
  ) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('sahar:notifications-updated', {
        detail: {
          ...(counts || this.getAdminCounts()),
          ...meta,
        },
      })
    );
  }

  /**
   * Authoritative background sync with server
   */
  public async syncWithServer(): Promise<{
    totalCount: number;
    unreadCount: number;
    readCount: number;
    archivedCount: number;
  }> {
    if (typeof window === 'undefined' || this.isSyncing) {
      return this.getAdminCounts();
    }
    this.isSyncing = true;
    try {
      const adminToken = authService.getAdminToken();
      if (adminToken) {
        const res = await this.fetchWithAdminAuth('/api/admin/notifications?status=all&limit=200');
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.notifications)) {
            db.setAppNotifications(data.notifications, false);
          }
          if (data.counts) {
            const newCounts = {
              totalCount: Number(data.counts.totalCount) || 0,
              unreadCount: Number(data.counts.unreadCount) || 0,
              readCount: Number(data.counts.readCount) || 0,
              archivedCount: Number(data.counts.archivedCount) || 0,
            };
            const changed =
              !this.cachedAdminCounts ||
              this.cachedAdminCounts.unreadCount !== newCounts.unreadCount ||
              this.cachedAdminCounts.totalCount !== newCounts.totalCount ||
              this.cachedAdminCounts.readCount !== newCounts.readCount ||
              this.cachedAdminCounts.archivedCount !== newCounts.archivedCount;

            this.cachedAdminCounts = newCounts;
            if (changed) {
              this.notifyListeners();
              this.emitCountsUpdated(this.cachedAdminCounts, { source: 'server', action: 'sync' });
            }
            return this.cachedAdminCounts;
          }
        }
      } else {
        await this.fetchCustomerNotifications();
      }
    } catch {
      // offline fallback
    } finally {
      this.isSyncing = false;
    }
    return this.getAdminCounts();
  }

  /**
   * Fetch notifications for the authenticated customer from /api/customer/notifications
   */
  public async fetchCustomerNotifications(params?: {
    category?: AppNotificationCategory;
    limit?: number;
  }): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
    const cust = authService.getCurrentCustomer();
    try {
      const q = new URLSearchParams();
      if (params?.limit) q.set('limit', String(params.limit));
      const res = await fetch(`/api/customer/notifications${q.toString() ? `?${q.toString()}` : ''}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: authService.getCustomerAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.notifications)) {
          db.setAppNotifications(data.notifications, false);
          this.notifyListeners();
          const list = this.getNotifications(cust?.id, params?.category || 'ALL');
          return {
            notifications: list,
            unreadCount: Number(data.unreadCount ?? this.getUnreadCount(cust?.id)) || 0,
          };
        }
      }
    } catch {
      // fallback
    }
    return {
      notifications: this.getNotifications(cust?.id, params?.category || 'ALL'),
      unreadCount: this.getUnreadCount(cust?.id),
    };
  }

  /**
   * Get all notifications for current active customer
   */
  public getNotifications(customerId?: string, category: AppNotificationCategory = 'ALL'): AppNotification[] {
    const list = db.getAppNotifications(customerId).filter((n) => !n.isArchived);

    switch (category) {
      case 'UNREAD':
        return list.filter((n) => !(n.read || n.status === 'read'));
      case 'ORDERS':
        return list.filter((n) => n.type === 'ORDER_UPDATE');
      case 'PROMOS':
        return list.filter((n) =>
          [
            'SPECIAL_PROMO',
            'PRICE_DROP',
            'SPECIAL_BONUS',
            'BIRTHDAY_BONUS',
            'FLASH_SALE',
            'PERSONALIZED_OFFER',
            'PRODUCT_DISCOUNT',
            'NEW_PRODUCT',
            'CASHBACK_REWARD',
            'REFERRAL_UPDATE',
          ].includes(n.type)
        );
      case 'SYSTEM':
        return list.filter((n) =>
          ['SYSTEM', 'PRODUCT_BACK_IN_STOCK', 'ADMIN_LOW_STOCK', 'ADMIN_OUT_OF_STOCK', 'LOYALTY_LEVEL_UP'].includes(
            n.type
          )
        );
      case 'ALL':
      default:
        return list;
    }
  }

  public getUnreadCount(customerId?: string): number {
    return db.getAppNotifications(customerId).filter((n) => !(n.read || n.status === 'read') && !n.isArchived).length;
  }

  /**
   * Single Source of Truth: Get unified notification counts for Admin
   */
  public getAdminCounts(): {
    totalCount: number;
    unreadCount: number;
    readCount: number;
    archivedCount: number;
  } {
    if (this.cachedAdminCounts) {
      return this.cachedAdminCounts;
    }

    const counts = db.getAdminOperationalNotificationCounts(authService.isSuperAdmin());
    this.cachedAdminCounts = counts;

    // Asynchronously verify with backend API ONLY when authenticated as admin
    const now = Date.now();
    const adminToken = authService.getAdminToken();
    if (typeof window !== 'undefined' && adminToken && !this.isSyncing && now - this.lastCountsFetchTime > 10000) {
      this.lastCountsFetchTime = now;
      this.fetchWithAdminAuth('/api/admin/notifications/counts')
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            const newCounts = {
              totalCount: Number(data.totalCount) || 0,
              unreadCount: Number(data.unreadCount) || 0,
              readCount: Number(data.readCount) || 0,
              archivedCount: Number(data.archivedCount) || 0,
            };
            const changed =
              !this.cachedAdminCounts ||
              this.cachedAdminCounts.unreadCount !== newCounts.unreadCount ||
              this.cachedAdminCounts.totalCount !== newCounts.totalCount ||
              this.cachedAdminCounts.readCount !== newCounts.readCount ||
              this.cachedAdminCounts.archivedCount !== newCounts.archivedCount;

            this.cachedAdminCounts = newCounts;
            if (changed) {
              this.notifyListeners();
              this.emitCountsUpdated(this.cachedAdminCounts, { source: 'server', action: 'counts' });
            }
          }
        })
        .catch(() => {
          // offline/fallback to local db
        });
    }

    return counts;
  }

  /**
   * Fetch admin notifications with optional status / type filters
   * NOTE: This is a passive READ operation. It must NOT emit change events to prevent infinite loops.
   */
  public async fetchAdminNotifications(params?: {
    status?: 'all' | 'unread' | 'read' | 'archived';
    category?: string;
    branchId?: string;
    type?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ notifications: AppNotification[]; counts: { totalCount: number; unreadCount: number; readCount: number; archivedCount: number } }> {
    const isSuper = authService.isSuperAdmin();
    try {
      const q = new URLSearchParams();
      if (params?.status) q.set('status', params.status);
      if (params?.category && params.category !== 'all') q.set('category', params.category);
      if (params?.branchId && params.branchId !== 'ALL') q.set('branchId', params.branchId);
      if (params?.type) q.set('type', params.type);
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.offset) q.set('offset', String(params.offset));

      const res = await this.fetchWithAdminAuth(`/api/admin/notifications?${q.toString()}`);
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.counts) {
          this.cachedAdminCounts = {
            totalCount: Number(data.counts.totalCount) || 0,
            unreadCount: Number(data.counts.unreadCount) || 0,
            readCount: Number(data.counts.readCount) || 0,
            archivedCount: Number(data.counts.archivedCount) || 0,
          };
        }
        if ((!params?.status || params.status === 'all') && (!params?.category || params.category === 'all') && (!params?.branchId || params.branchId === 'ALL')) {
          if (Array.isArray(data.notifications)) {
            // Update local DB silently without triggering notifications loop
            db.setAppNotifications(data.notifications, false);
          }
        }
        return {
          notifications: data.notifications || [],
          counts: this.cachedAdminCounts || db.getAdminOperationalNotificationCounts(isSuper),
        };
      }
    } catch {
      // fallback
    }

    // Local DB fallback (RBAC + noise filtered)
    const counts = db.getAdminOperationalNotificationCounts(isSuper);
    let list = db.getAdminOperationalNotifications(isSuper);
    if (params?.status === 'unread') {
      list = list.filter((n) => !(n.read || n.status === 'read') && !n.isArchived);
    } else if (params?.status === 'read') {
      list = list.filter((n) => Boolean(n.read || n.status === 'read') && !n.isArchived);
    } else if (params?.status === 'archived') {
      list = list.filter((n) => !!n.isArchived);
    } else {
      list = list.filter((n) => !n.isArchived);
    }
    if (params?.category && params.category !== 'all') {
      list = list.filter((n) => (n.data as any)?.category === params.category);
    }
    if (params?.branchId && params.branchId !== 'ALL') {
      list = list.filter((n) => (n.data as any)?.branchId === params.branchId);
    }
    if (params?.type && params.type !== 'ALL') {
      list = list.filter((n) => n.type === params.type);
    }
    return { notifications: list, counts };
  }

  public async getSuperAdminNotificationSettings(): Promise<{
    success: boolean;
    settings?: any;
    catalog?: any[];
    branches?: Array<{ id: string; name: string; code?: string }>;
    telegramStatus?: any;
    dailyReportLogs?: any[];
    weeklyDigestLogs?: any[];
    historyStats?: {
      total: number;
      sent: number;
      failed: number;
      retrying: number;
      skipped: number;
      pending: number;
      duplicatesSuppressed?: number;
    };
    viewerScope?: {
      isSuperAdmin: boolean;
      canEditGlobal: boolean;
      canOverrideCritical: boolean;
      assignedBranchId: string | null;
    };
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings');
    const data = await res.json();
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async updateSuperAdminNotificationSettings(settings: any): Promise<{
    success: boolean;
    code?: string;
    protectedAttempts?: Array<{ category: string; eventKey?: string; labelUz: string }>;
    settings?: any;
    telegramStatus?: any;
    historyStats?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(settings),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        code: data?.code,
        protectedAttempts: data?.protectedAttempts,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return data;
  }

  public async bulkUpdateNotificationSettings(payload: {
    action: string;
    categoryId?: string;
    channel?: string;
    branchId?: string;
    confirmCriticalOverride?: boolean;
  }): Promise<{
    success: boolean;
    code?: string;
    settings?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        code: data?.code,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return data;
  }

  public async restoreDefaultNotificationSettings(): Promise<{
    success: boolean;
    settings?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings/restore-defaults', {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async exportNotificationSettingsBackup(): Promise<{
    success: boolean;
    backup?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings/backup');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async restoreNotificationSettingsBackup(backupData: any): Promise<{
    success: boolean;
    settings?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backupData),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async sendTestNotification(payload: {
    category?: string;
    eventKey?: string;
    channel?: 'both' | 'telegram' | 'inApp';
    branchId?: string;
  }): Promise<{
    success: boolean;
    result?: any;
    telegramStatus?: any;
    historyStats?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-settings/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async fetchNotificationHistory(params?: {
    status?: string;
    category?: string;
    branchId?: string;
    channel?: string;
    priority?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    success: boolean;
    items?: any[];
    total?: number;
    stats?: {
      total: number;
      sent: number;
      failed: number;
      retrying: number;
      skipped: number;
      pending: number;
      duplicatesSuppressed?: number;
    };
    error?: string;
  }> {
    const q = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') q.set('status', params.status);
    if (params?.category && params.category !== 'all') q.set('category', params.category);
    if (params?.branchId && params.branchId !== 'ALL') q.set('branchId', params.branchId);
    if (params?.channel && params.channel !== 'all') q.set('channel', params.channel);
    if (params?.priority && params.priority !== 'ALL') q.set('priority', params.priority);
    if (params?.q && params.q.trim()) q.set('q', params.q.trim());
    if (params?.limit) q.set('limit', String(params.limit));
    if (typeof params?.offset === 'number') q.set('offset', String(params.offset));

    const res = await this.fetchWithAdminAuth(`/api/admin/notification-history?${q.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async retryNotificationHistory(historyId: string): Promise<{
    success: boolean;
    entry?: any;
    stats?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth(
      `/api/admin/notification-history/${encodeURIComponent(historyId)}/retry`,
      { method: 'POST' }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async retryAllFailedNotifications(): Promise<{
    success: boolean;
    processed?: number;
    succeeded?: number;
    failed?: number;
    stats?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notification-history/retry-failed', {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async fetchNotificationAnalytics(): Promise<{
    success: boolean;
    analytics?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notifications/analytics');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async fetchMonitoringIssues(): Promise<{
    success: boolean;
    staleDelayedOrders?: Array<{
      orderId: string;
      orderNumber: string;
      status: string;
      minutesDelayed: number;
      branchId?: string;
      staleReason?: string;
    }>;
    staleTasks?: Array<{
      id: string;
      title: string;
      dueDate: string;
      dueTime: string;
      status: string;
      occurrenceId?: string;
      staleReason?: string;
      lastReminderError?: string;
    }>;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/notifications/monitoring-issues');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async previewTestDataCleanup(): Promise<{
    success: boolean;
    preview?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/data-cleanup/preview');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async createDatabaseBackup(label = 'manual'): Promise<{
    success: boolean;
    backupPath?: string;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/data-cleanup/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async executeTestDataCleanup(): Promise<{
    success: boolean;
    audit?: any;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/data-cleanup/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async rollbackTestDataCleanup(backupPath: string): Promise<{
    success: boolean;
    error?: string;
  }> {
    const res = await this.fetchWithAdminAuth('/api/admin/data-cleanup/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backupPath }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  }

  public async markAsRead(
    id: string,
    customerId?: string
  ): Promise<{
    success: boolean;
    alreadyRead?: boolean;
    counts: { totalCount: number; unreadCount: number; readCount: number; archivedCount: number };
    error?: string;
  }> {
    const existing = db.getAppNotifications().find((n) => n.id === id);
    if (existing && (existing.read || existing.status === 'read')) {
      return { success: true, alreadyRead: true, counts: this.getAdminCounts() };
    }

    const prevCounts = this.cachedAdminCounts ? { ...this.cachedAdminCounts } : null;
    const mutatedLocally = Boolean(existing) && db.markNotificationAsRead(id, customerId || 'admin');

    // Note: if mutatedLocally is true, db.subscribe ALREADY recomputed this.cachedAdminCounts!
    // Only apply a single optimistic decrement when the item wasn't in local DB yet.
    if (!mutatedLocally && prevCounts) {
      this.cachedAdminCounts = {
        ...prevCounts,
        unreadCount: Math.max(0, prevCounts.unreadCount - 1),
        readCount: Math.min(prevCounts.totalCount, prevCounts.readCount + 1),
      };
    }

    const optimisticCounts = this.getAdminCounts();
    this.notifyListeners();
    this.emitCountsUpdated(optimisticCounts, {
      source: 'optimistic',
      action: 'read',
      notificationId: id,
    });

    if (typeof window !== 'undefined') {
      try {
        const isCustomerScope = Boolean(customerId) && customerId !== 'admin' && !authService.getAdminToken();
        const res = isCustomerScope
          ? await fetch(`/api/customer/notifications/${encodeURIComponent(id)}/read`, {
              method: 'PATCH',
              credentials: 'include',
              cache: 'no-store',
              headers: authService.getCustomerAuthHeaders(),
            })
          : await this.fetchWithAdminAuth(`/api/admin/notifications/${encodeURIComponent(id)}/read`, {
              method: 'PATCH',
            });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          if (data.notification && data.notification.id) {
            db.upsertAppNotification(data.notification, false);
          }
          if (data.counts) {
            this.cachedAdminCounts = {
              totalCount: Number(data.counts.totalCount) || 0,
              unreadCount: Number(data.counts.unreadCount) || 0,
              readCount: Number(data.counts.readCount) || 0,
              archivedCount: Number(data.counts.archivedCount) || 0,
            };
          }
          const finalCounts = this.getAdminCounts();
          this.notifyListeners();
          this.emitCountsUpdated(finalCounts, {
            source: 'server',
            action: 'read',
            notificationId: id,
          });
          return {
            success: true,
            alreadyRead: Boolean(data.alreadyRead),
            counts: finalCounts,
          };
        }

        // Backend rejected/failed: resync authoritative state to avoid phantom UI counters
        const syncedCounts = await this.syncWithServer();
        return {
          success: false,
          counts: syncedCounts,
          error: data?.error || `HTTP ${res.status}`,
        };
      } catch (err: any) {
        const syncedCounts = await this.syncWithServer();
        return {
          success: false,
          counts: syncedCounts,
          error: err?.message || 'Tarmoq xatoligi',
        };
      }
    }

    return { success: true, counts: optimisticCounts };
  }

  public async markAllAsRead(customerId?: string): Promise<{
    success: boolean;
    updatedCount?: number;
    counts: { totalCount: number; unreadCount: number; readCount: number; archivedCount: number };
    error?: string;
  }> {
    const isSuper = authService.isSuperAdmin();
    const isCustomerScope = Boolean(customerId) && customerId !== 'admin' && !authService.getAdminToken();

    if (isCustomerScope) {
      db.markAllNotificationsAsRead(customerId);
    } else {
      db.markAllAdminOperationalNotificationsAsRead(isSuper);
    }

    const baseCounts = this.cachedAdminCounts || db.getAdminOperationalNotificationCounts(isSuper);
    this.cachedAdminCounts = {
      ...baseCounts,
      unreadCount: 0,
      readCount: baseCounts.totalCount,
    };

    const optimisticCounts = this.getAdminCounts();
    this.notifyListeners();
    this.emitCountsUpdated(optimisticCounts, {
      source: 'optimistic',
      action: 'mark_all_read',
    });

    if (typeof window !== 'undefined') {
      try {
        const res = isCustomerScope
          ? await fetch('/api/customer/notifications/mark-all-read', {
              method: 'POST',
              credentials: 'include',
              cache: 'no-store',
              headers: authService.getCustomerAuthHeaders(),
            })
          : await this.fetchWithAdminAuth('/api/admin/notifications/mark-all-read', {
              method: 'POST',
            });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          if (data.counts) {
            this.cachedAdminCounts = {
              totalCount: Number(data.counts.totalCount) || 0,
              unreadCount: Number(data.counts.unreadCount) || 0,
              readCount: Number(data.counts.readCount) || 0,
              archivedCount: Number(data.counts.archivedCount) || 0,
            };
          }
          const finalCounts = this.getAdminCounts();
          this.notifyListeners();
          this.emitCountsUpdated(finalCounts, {
            source: 'server',
            action: 'mark_all_read',
          });
          return {
            success: true,
            updatedCount: Number(data.updatedCount) || 0,
            counts: finalCounts,
          };
        }

        const syncedCounts = await this.syncWithServer();
        return {
          success: false,
          counts: syncedCounts,
          error: data?.error || `HTTP ${res.status}`,
        };
      } catch (err: any) {
        const syncedCounts = await this.syncWithServer();
        return {
          success: false,
          counts: syncedCounts,
          error: err?.message || 'Tarmoq xatoligi',
        };
      }
    }

    return { success: true, counts: optimisticCounts };
  }

  public async archiveNotification(id: string, customerId?: string) {
    db.archiveNotification(id, customerId || 'admin');
    this.notifyListeners();
    if (typeof window !== 'undefined' && (!customerId || customerId === 'admin' || authService.getAdminToken())) {
      this.emitCountsUpdated(this.getAdminCounts(), {
        source: 'optimistic',
        action: 'archive',
        notificationId: id,
      });
      try {
        const res = await this.fetchWithAdminAuth(`/api/admin/notifications/${encodeURIComponent(id)}/archive`, {
          method: 'POST',
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.counts) {
          this.cachedAdminCounts = data.counts;
          this.notifyListeners();
          this.emitCountsUpdated(this.cachedAdminCounts, {
            source: 'server',
            action: 'archive',
            notificationId: id,
          });
        } else if (!res.ok) {
          await this.syncWithServer();
        }
      } catch {
        await this.syncWithServer();
      }
    }
  }

  public async deleteNotification(id: string, customerId?: string) {
    db.deleteAppNotification(id, customerId || 'admin');
    this.notifyListeners();
    if (typeof window !== 'undefined' && (!customerId || customerId === 'admin' || authService.getAdminToken())) {
      this.emitCountsUpdated(this.getAdminCounts(), {
        source: 'optimistic',
        action: 'delete',
        notificationId: id,
      });
      try {
        const res = await this.fetchWithAdminAuth(`/api/admin/notifications/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.counts) {
          this.cachedAdminCounts = data.counts;
          this.notifyListeners();
          this.emitCountsUpdated(this.cachedAdminCounts, {
            source: 'server',
            action: 'delete',
            notificationId: id,
          });
        } else if (!res.ok) {
          await this.syncWithServer();
        }
      } catch {
        await this.syncWithServer();
      }
    }
  }

  // Preferences
  public getPreferences(customerId: string): NotificationPreference {
    return db.getNotificationPreferences(customerId);
  }

  public savePreferences(pref: NotificationPreference): NotificationPreference {
    const res = db.saveNotificationPreferences(pref);
    this.notifyListeners();
    return res;
  }

  /**
   * Send In-App + Browser Push Notification
   */
  public sendNotification(payload: {
    customerId?: string;
    type: AppNotificationType;
    titleUz: string;
    titleRu: string;
    bodyUz: string;
    bodyRu: string;
    data?: Record<string, any>;
    deepLink?: string;
    priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  }): AppNotification {
    const existingIds = new Set(db.getAppNotifications().map((n) => n.id));
    const created = db.addAppNotification(payload);
    const isNewlyCreated = !existingIds.has(created.id);

    if (isNewlyCreated) {
      // Browser Notification API
      if (this.isPushEnabled() && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(payload.titleUz, {
            body: payload.bodyUz,
            icon: '/favicon.ico',
          });
        } catch {
          // safe fallback
        }
      }

      telegramService.haptic('medium');
      this.notifyListeners();
    }
    return created;
  }

  /**
   * Order status update push & in-app
   */
  public notifyOrderStatusChange(order: Order, newStatus: OrderStatus) {
    const orderNum = order.orderNumber || order.order_number || order.id;
    let titleUz = `📦 Buyurtma ${orderNum}`;
    let titleRu = `📦 Заказ ${orderNum}`;
    let bodyUz = '';
    let bodyRu = '';

    switch (newStatus) {
      case 'Yangi':
      case 'Qabul qilindi':
        bodyUz = 'Buyurtmangiz tasdiqlandi va omborda yig‘ilmoqda.';
        bodyRu = 'Ваш заказ подтвержден и собирается на складе.';
        break;
      case 'Tayyorlanmoqda':
        bodyUz = 'Buyurtmangiz sifat nazoratidan o‘tib, kuryerga topshirilmoqda.';
        bodyRu = 'Заказ проверен и передается курьеру.';
        break;
      case 'Yetkazib berilmoqda':
        titleUz = `🚗 Kuryer yo‘lda! (${orderNum})`;
        titleRu = `🚗 Курьер в пути! (${orderNum})`;
        bodyUz = 'Kuryer buyurtmangizni yetkazish uchun yo‘lga chiqdi (15-20 daqiqa).';
        bodyRu = 'Курьер выехал на доставку вашего заказа (15-20 минут).';
        break;
      case 'Yetkazildi':
        titleUz = `✅ Buyurtma yetkazildi! (${orderNum})`;
        titleRu = `✅ Заказ доставлен! (${orderNum})`;
        bodyUz = 'Buyurtma muvaffaqiyatli topshirildi. Xaridingiz uchun rahmat!';
        bodyRu = 'Заказ успешно доставлен. Спасибо за покупку!';
        break;
      case 'Bekor qilindi':
        titleUz = `❌ Buyurtma bekor qilindi (${orderNum})`;
        titleRu = `❌ Заказ отменен (${orderNum})`;
        bodyUz = 'Buyurtmangiz bekor qilindi. Batafsil ma’lumot uchun qo‘llab-quvvatlash bilan bog‘laning.';
        bodyRu = 'Ваш заказ был отменен. Обратитесь в поддержку для деталей.';
        break;
      default:
        bodyUz = `Buyurtma holati yangilandi: ${newStatus}`;
        bodyRu = `Статус заказа обновлен: ${newStatus}`;
    }

    this.sendNotification({
      customerId: order.customerId || order.customer_id,
      type: 'ORDER_UPDATE',
      titleUz,
      titleRu,
      bodyUz,
      bodyRu,
      deepLink: 'orders',
      priority: 'CRITICAL',
      data: { orderId: order.id, status: newStatus },
    });
  }

  /**
   * Price drop on favorited item push
   */
  public notifyPriceDrop(product: Product, oldPrice: number, newPrice: number, customerId?: string) {
    const diff = oldPrice - newPrice;
    if (diff <= 0) return;

    const prodNameUz = product.name_uz || product.nameUz || 'Mahsulot';
    const prodNameRu = product.name_ru || product.nameRu || 'Товар';

    this.sendNotification({
      customerId,
      type: 'PRICE_DROP',
      titleUz: `🔥 Narx tushdi! "${prodNameUz}"`,
      titleRu: `🔥 Снижение цены! "${prodNameRu}"`,
      bodyUz: `Sizning sevimlilaringizdagi mahsulot narxi ${newPrice.toLocaleString()} so‘mga tushdi (Tejov: ${diff.toLocaleString()} so‘m)!`,
      bodyRu: `Товар из избранного подешевел до ${newPrice.toLocaleString()} сум (Выгода: ${diff.toLocaleString()} сум)!`,
      deepLink: `product:${product.id}`,
      priority: 'NORMAL',
      data: { productId: product.id, oldPrice, newPrice },
    });
  }

  /**
   * Send Special Bonus Notification
   */
  public sendSpecialBonusNotification(
    customerId: string,
    titleUz: string,
    titleRu: string,
    bodyUz: string,
    bodyRu: string,
    data?: Record<string, any>
  ) {
    this.sendNotification({
      customerId,
      type: 'SPECIAL_BONUS',
      titleUz,
      titleRu,
      bodyUz,
      bodyRu,
      data,
      deepLink: 'bonuses',
      priority: 'HIGH',
    });
  }
}

export const appNotificationService = new AppNotificationService();
