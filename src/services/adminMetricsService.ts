/**
 * SAHAR.UZ Centralized Authoritative Metrics & Counter Service
 * Single Source of Truth (SSOT) for all Admin Engine modules, KPIs, sidebars, and badges.
 * "Sahardan arzon narxlar!"
 */

import { db } from './database';
import { AppNotification, toCanonicalStatus } from '../types';
import { authService } from './authService';

export interface AuthoritativeOrdersBreakdown {
  total: number;
  today: number;
  new: number;
  accepted: number;
  preparing: number;
  delivering: number;
  completed: number;
  cancelled: number;
  actionRequired: number;
}

export interface AuthoritativeBadges {
  orders: number;
  notifications: number;
  smart_receiving: number;
  inventory_alerts: number;
  returns: number;
}

export interface AuthoritativeMetrics {
  timestamp: string;
  businessDate: string;
  orders: AuthoritativeOrdersBreakdown;
  todayOrderStatusCounts: {
    new: number;
    accepted: number;
    preparing: number;
    delivery: number;
    completed: number;
    cancelled: number;
  };
  notifications: {
    total: number;
    unread: number;
    read: number;
    archived: number;
  };
  products: {
    total: number;
    lowStock: number;
    outOfStock: number;
    expiringSoon: number;
  };
  customers: {
    total: number;
    today: number;
    active: number;
  };
  sales: {
    todayTotal: number;
    todayProfit: number;
    todayItemsSold: number;
    averageCheck: number;
    onlineTotal: number;
    inStoreTotal: number;
  };
  warehouse: {
    draftReceiptsCount: number;
  };
  returns: {
    pendingCount: number;
    totalCount: number;
  };
  suppliers: {
    totalCount: number;
    totalDebt: number;
  };
  badges: AuthoritativeBadges;
}

class AdminMetricsService {
  private listeners: Array<(metrics: AuthoritativeMetrics) => void> = [];
  private cachedMetrics: AuthoritativeMetrics | null = null;
  private isSyncing = false;
  private pendingForceSync = false;
  private lastSyncTime = 0;

  constructor() {
    // Initial local baseline
    this.cachedMetrics = this.computeLocalMetrics();

    // Listen to local database updates
    db.subscribe(() => {
      this.cachedMetrics = this.computeLocalMetrics();
      this.notifyListeners();
    });

    // Background sync on load if in browser
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        this.syncWithServer();
      }, 200);

      // Listen to cross-module lifecycle events (force refresh immediately on real-time events)
      const handleEvent = () => {
        this.syncWithServer(true);
      };

      const handleNotificationsEvent = (ev: Event) => {
        const detail = (ev as CustomEvent)?.detail;
        if (detail && typeof detail.unreadCount === 'number') {
          this.applyNotificationCounts(detail);
          // Do NOT fire a racing GET /metrics/counters while an optimistic PATCH/POST is still in flight
          if (detail.source === 'optimistic' || detail.source === 'server' || detail.source === 'sse') {
            return;
          }
        }
        if (detail?.source === 'optimistic') {
          return;
        }
        this.syncWithServer(true);
      };

      window.addEventListener('sahar:order-created', handleEvent);
      window.addEventListener('sahar:order-status-changed', handleEvent);
      window.addEventListener('sahar:orders-updated', handleEvent);
      window.addEventListener('sahar:notifications-updated', handleNotificationsEvent);
      window.addEventListener('sahar:inventory-updated', handleEvent);
      window.addEventListener('sahar:returns-updated', handleEvent);
      window.addEventListener('sahar:sales-updated', handleEvent);
    }
  }

  public applyNotificationCounts(counts: {
    totalCount?: number;
    unreadCount: number;
    readCount?: number;
    archivedCount?: number;
  }): void {
    const base = this.cachedMetrics || this.computeLocalMetrics();
    const unread = Math.max(0, Number(counts.unreadCount) || 0);
    this.cachedMetrics = {
      ...base,
      timestamp: new Date().toISOString(),
      notifications: {
        total: counts.totalCount !== undefined ? Math.max(0, Number(counts.totalCount) || 0) : base.notifications.total,
        unread,
        read: counts.readCount !== undefined ? Math.max(0, Number(counts.readCount) || 0) : base.notifications.read,
        archived:
          counts.archivedCount !== undefined ? Math.max(0, Number(counts.archivedCount) || 0) : base.notifications.archived,
      },
      badges: {
        ...base.badges,
        notifications: unread,
      },
    };
    this.notifyListeners();
  }

  public subscribe(fn: (metrics: AuthoritativeMetrics) => void): () => void {
    this.listeners.push(fn);
    if (this.cachedMetrics) {
      fn(this.cachedMetrics);
    }
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private notifyListeners(): void {
    if (!this.cachedMetrics) return;
    this.listeners.forEach((fn) => {
      try {
        fn(this.cachedMetrics!);
      } catch (e) {
        console.error('[AdminMetricsService] Listener error:', e);
      }
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sahar:metrics-updated', { detail: this.cachedMetrics })
      );
    }
  }

  /**
   * Get current authoritative metrics synchronously
   */
  public getMetrics(): AuthoritativeMetrics {
    if (!this.cachedMetrics) {
      this.cachedMetrics = this.computeLocalMetrics();
    }
    return this.cachedMetrics;
  }

  /**
   * Synchronize authoritative metrics with backend API
   */
  public async syncWithServer(force = false): Promise<AuthoritativeMetrics> {
    if (typeof window === 'undefined') {
      return this.getMetrics();
    }

    const now = Date.now();
    if (this.isSyncing) {
      if (force) {
        this.pendingForceSync = true;
      }
      return this.getMetrics();
    }
    if (!force && now - this.lastSyncTime < 1500) {
      return this.getMetrics();
    }

    this.isSyncing = true;
    this.pendingForceSync = false;
    this.lastSyncTime = now;

    try {
      let res = await fetch('/api/admin/metrics/counters', {
        credentials: 'include',
        cache: 'no-store',
        headers: authService.getAdminAuthHeaders(),
      });

      if (res.status === 401) {
        const recovered = await authService.recoverStaffSession(true).catch(() => false);
        if (recovered) {
          res = await fetch('/api/admin/metrics/counters', {
            credentials: 'include',
            cache: 'no-store',
            headers: authService.getAdminAuthHeaders(),
          });
        }
      }

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.metrics) {
          this.cachedMetrics = data.metrics;
          this.notifyListeners();
          return this.cachedMetrics!;
        }
      }
    } catch {
      // Fallback to local
    } finally {
      this.isSyncing = false;
      if (this.pendingForceSync) {
        this.pendingForceSync = false;
        setTimeout(() => {
          this.syncWithServer(true);
        }, 50);
      }
    }

    this.cachedMetrics = this.computeLocalMetrics();
    return this.cachedMetrics;
  }

  /**
   * Compute metrics using local DB engine (guaranteed consistent fallback)
   */
  private computeLocalMetrics(): AuthoritativeMetrics {
    const stats = db.getQuickAccessStats();
    const notifCounts = db.getAdminOperationalNotificationCounts(authService.isSuperAdmin());
    const orders = db.getOrders();

    const todayStr = stats.business_date || stats.targetDate;

    const newOrders = orders.filter((o) => toCanonicalStatus(o.status) === 'NEW');
    const acceptedOrders = orders.filter((o) => toCanonicalStatus(o.status) === 'ACCEPTED');
    const preparingOrders = orders.filter((o) => toCanonicalStatus(o.status) === 'PREPARING');
    const deliveringOrders = orders.filter((o) => {
      const c = toCanonicalStatus(o.status);
      return c === 'OUT_FOR_DELIVERY' || c === 'DELIVERING' || c === 'ON_THE_WAY' || c === 'ASSIGNED_TO_COURIER' || c === 'COURIER_ACCEPTED' || c === 'PICKED_UP' || c === 'COURIER_GOING_TO_STORE' || c === 'COURIER_ARRIVED_AT_STORE' || c === 'PICKUP_CONFIRMED';
    });
    const completedOrders = orders.filter((o) => {
      const c = toCanonicalStatus(o.status);
      return c === 'DELIVERED' || c === 'COMPLETED';
    });
    const cancelledOrders = orders.filter((o) => toCanonicalStatus(o.status) === 'CANCELLED');

    // Operator action required count = unreviewed new orders
    const actionRequired = newOrders.length;

    const draftsCount = (db.getIntakeDrafts ? db.getIntakeDrafts() : []).filter(
      (d: any) => !d.is_posted
    ).length;

    const rawReturns = db.getCustomerReturns ? db.getCustomerReturns() : [];
    const returnsList = Array.isArray(rawReturns) ? rawReturns : (rawReturns?.returns || []);
    const pendingReturnsCount = returnsList.filter((r: any) => r.workflowStatus === 'PENDING' || r.status === 'PENDING' || r.status === 'DRAFT').length;

    const suppliers = db.getSuppliers ? db.getSuppliers() : [];
    let totalDebt = 0;
    suppliers.forEach((s: any) => {
      const bal = s.current_balance ?? s.currentBalance ?? 0;
      if (bal < 0) totalDebt += Math.abs(bal);
    });

    const metrics: AuthoritativeMetrics = {
      timestamp: new Date().toISOString(),
      businessDate: todayStr,
      orders: {
        total: stats.totalOrdersCount || orders.length,
        today: stats.todayOrdersCount || 0,
        new: newOrders.length,
        accepted: acceptedOrders.length,
        preparing: preparingOrders.length,
        delivering: deliveringOrders.length,
        completed: completedOrders.length,
        cancelled: cancelledOrders.length,
        actionRequired,
      },
      todayOrderStatusCounts: {
        new: stats.orderStatusCounts?.pending || 0,
        accepted: (stats.orderStatusCounts as any)?.accepted || 0,
        preparing: stats.orderStatusCounts?.preparing || 0,
        delivery: stats.orderStatusCounts?.delivery || 0,
        completed: stats.orderStatusCounts?.completed || 0,
        cancelled: stats.orderStatusCounts?.cancelled || 0,
      },
      notifications: {
        total: notifCounts.totalCount,
        unread: notifCounts.unreadCount,
        read: notifCounts.readCount,
        archived: notifCounts.archivedCount,
      },
      products: {
        total: stats.totalProductsCount || 0,
        lowStock: stats.lowStockCount || 0,
        outOfStock: stats.outOfStockCount || 0,
        expiringSoon: stats.expiringSoonCount || 0,
      },
      customers: {
        total: stats.totalCustomersCount || 0,
        today: stats.todayCustomersCount || 0,
        active: stats.totalCustomersCount || 0,
      },
      sales: {
        todayTotal: stats.todaySalesTotal || 0,
        todayProfit: stats.todayProfitAmount || 0,
        todayItemsSold: stats.todaySoldItemsCount || 0,
        averageCheck: stats.averageCheck || 0,
        onlineTotal: stats.onlineSalesTotal || 0,
        inStoreTotal: stats.inStoreSalesTotal || 0,
      },
      warehouse: {
        draftReceiptsCount: draftsCount,
      },
      returns: {
        pendingCount: pendingReturnsCount,
        totalCount: returnsList.length,
      },
      suppliers: {
        totalCount: suppliers.length,
        totalDebt,
      },
      badges: {
        orders: actionRequired,
        notifications: notifCounts.unreadCount,
        smart_receiving: draftsCount,
        inventory_alerts: (stats.lowStockCount || 0) + (stats.expiringSoonCount || 0),
        returns: pendingReturnsCount,
      },
    };

    return metrics;
  }
}

export const adminMetricsService = new AdminMetricsService();
