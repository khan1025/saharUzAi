/**
 * SAHAR.UZ Inventory Alert Engine (Phase 20)
 * "Sahardan arzon narxlar!"
 *
 * Implements real-time low-stock, out-of-stock, and restock alerts
 * with authoritative state-transition deduplication, Telegram notifications,
 * retry queue, and in-app Alert Center.
 */

import {
  InventoryAlert,
  InventoryAlertType,
  InventoryAlertStatus,
  InventoryAlertSettings,
  Product,
  AdminUser,
} from '../types';
import { db, DEFAULT_INVENTORY_ALERT_SETTINGS } from './database';
import { adminBotService } from '../telegram/adminBotService';

class InventoryAlertService {
  /**
   * Retrieves current alert settings from the database
   */
  public getAlertSettings(): InventoryAlertSettings {
    const raw = db.getRaw();
    return raw.inventory_alert_settings || DEFAULT_INVENTORY_ALERT_SETTINGS;
  }

  /**
   * Updates global alert settings
   */
  public updateAlertSettings(
    updates: Partial<InventoryAlertSettings>
  ): InventoryAlertSettings {
    const current = this.getAlertSettings();
    const updated: InventoryAlertSettings = {
      ...current,
      ...updates,
    };
    db.updateInventoryAlertSettings(updated);
    return updated;
  }

  /**
   * Evaluates product stock state transition and dispatches alerts if state changed.
   * Prevents duplicate alerts for redundant decrements within the same low-stock state.
   */
  public async checkAndTriggerStockAlerts(
    productId: string,
    beforeStock: number,
    afterStock: number,
    triggerSource: 'order' | 'manual' | 'cancel' | 'import' = 'order',
    changedBy: string = 'Tizim',
    adminUser?: Partial<AdminUser>
  ): Promise<{ triggered: boolean; alert?: InventoryAlert; type?: InventoryAlertType }> {
    const product = db.getProductById(productId);
    if (!product) return { triggered: false };

    // Check if inventory tracking is disabled for this product
    if (product.track_inventory === false || product.trackInventory === false) {
      return { triggered: false };
    }

    const settings = this.getAlertSettings();
    const threshold =
      product.low_stock_threshold ??
      product.lowStockThreshold ??
      settings.default_low_stock_threshold ??
      10;

    // Calculate states
    const getStockState = (stock: number): 'OUT_OF_STOCK' | 'LOW_STOCK' | 'IN_STOCK' => {
      if (stock <= 0) return 'OUT_OF_STOCK';
      if (stock <= threshold) return 'LOW_STOCK';
      return 'IN_STOCK';
    };

    const beforeState = getStockState(beforeStock);
    const afterState = getStockState(afterStock);

    // Update product stock status in catalog
    const currentStockStatus =
      afterStock <= 0 ? 'OUT_OF_STOCK' : afterStock <= threshold ? 'LOW_STOCK' : 'IN_STOCK';
    if (product.stock_status !== currentStockStatus) {
      db.updateProduct(productId, {
        stock_status: currentStockStatus,
        stockStatus: currentStockStatus,
        inStock: afterStock > 0,
        is_available: afterStock > 0,
      });
    }

    const now = new Date().toISOString();
    let targetAlertType: InventoryAlertType | null = null;

    // State transition evaluation:
    if (afterState === 'OUT_OF_STOCK' && beforeState !== 'OUT_OF_STOCK') {
      // Transitioned to 0 (Out of stock)
      if (settings.out_of_stock_enabled) {
        targetAlertType = 'OUT_OF_STOCK';
      }
    } else if (afterState === 'LOW_STOCK' && beforeState === 'IN_STOCK') {
      // Transitioned from normal stock to low stock
      if (settings.low_stock_enabled) {
        targetAlertType = 'LOW_STOCK';
      }
    } else if (afterState === 'IN_STOCK' && (beforeState === 'OUT_OF_STOCK' || beforeState === 'LOW_STOCK')) {
      // Restocked back to healthy level
      // Auto-resolve any previous active low/out alerts for this product
      this.resolveActiveAlertsForProduct(productId, `Mahsulot qayta to‘ldirildi (${afterStock} ${product.unit || 'dona'})`);

      if (beforeState === 'OUT_OF_STOCK' && settings.restock_enabled) {
        targetAlertType = 'RESTOCKED';
      }
    }

    // If no alert type is triggered (e.g. stock 8 -> 7 which is LOW_STOCK -> LOW_STOCK, duplicate is prevented)
    if (!targetAlertType) {
      return { triggered: false };
    }

    // Create the alert record
    const alertId = `alt-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newAlert: InventoryAlert = {
      id: alertId,
      product_id: product.id,
      product_name: product.name_uz || product.nameUz || 'Mahsulot',
      product_name_ru: product.name_ru || product.nameRu,
      product_image: product.image,
      sku: product.sku,
      unit: product.unit || 'dona',
      type: targetAlertType,
      previous_stock: beforeStock,
      current_stock: afterStock,
      threshold,
      status: 'ACTIVE',
      is_read: false,
      telegram_sent: false,
      retry_count: 0,
      created_at: now,
      updated_at: now,
    };

    // Save alert to database
    db.insertInventoryAlert(newAlert);

    // Update product stock state record
    db.setProductStockState(productId, {
      productId,
      currentState: afterState,
      lastAlertSentAt: now,
      lastAlertId: alertId,
    });

    // Send Telegram Notification (Fail-safe, will not rollback or throw)
    if (settings.telegram_enabled) {
      try {
        await adminBotService.notifyInventoryAlert(newAlert, product);
        db.updateInventoryAlert(alertId, {
          telegram_sent: true,
          telegram_error: undefined,
        });
      } catch (err: any) {
        console.warn('[InventoryAlert Telegram Error]', err);
        db.updateInventoryAlert(alertId, {
          telegram_sent: false,
          telegram_error: err?.message || 'Telegram API yuborishda xatolik',
          retry_count: 1,
        });
      }
    }

    return {
      triggered: true,
      alert: newAlert,
      type: targetAlertType,
    };
  }

  /**
   * Resolves existing active alerts for a product when stock returns to healthy level
   */
  public resolveActiveAlertsForProduct(productId: string, resolutionNote?: string): void {
    const raw = db.getRaw();
    const alerts = raw.inventory_alerts || [];
    const now = new Date().toISOString();

    alerts.forEach((alt) => {
      if (alt.product_id === productId && (alt.status === 'ACTIVE' || alt.status === 'READ')) {
        db.updateInventoryAlert(alt.id, {
          status: 'RESOLVED',
          updated_at: now,
        });
      }
    });
  }

  /**
   * Returns list of inventory alerts with filtering, searching, and sorting
   */
  public getAlerts(filters?: {
    type?: InventoryAlertType | 'ALL';
    status?: InventoryAlertStatus | 'ALL';
    isRead?: boolean;
    search?: string;
    sortBy?: 'newest' | 'oldest' | 'critical_first';
  }): InventoryAlert[] {
    let list = [...db.getInventoryAlerts()];

    if (filters) {
      if (filters.type && filters.type !== 'ALL') {
        list = list.filter((a) => a.type === filters.type);
      }
      if (filters.status && filters.status !== 'ALL') {
        list = list.filter((a) => a.status === filters.status);
      }
      if (filters.isRead !== undefined) {
        list = list.filter((a) => a.is_read === filters.isRead);
      }
      if (filters.search && filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        list = list.filter(
          (a) =>
            a.product_name.toLowerCase().includes(q) ||
            (a.product_name_ru && a.product_name_ru.toLowerCase().includes(q)) ||
            (a.sku && a.sku.toLowerCase().includes(q))
        );
      }
      if (filters.sortBy === 'oldest') {
        list.sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
      } else if (filters.sortBy === 'critical_first') {
        const getPriority = (type: InventoryAlertType, status: InventoryAlertStatus) => {
          let score = 0;
          if (type === 'OUT_OF_STOCK') score += 100;
          else if (type === 'LOW_STOCK') score += 50;
          else score += 10;

          if (status === 'ACTIVE') score += 20;
          else if (status === 'READ') score += 10;
          return score;
        };
        list.sort((a, b) => {
          const pB = getPriority(b.type, b.status);
          const pA = getPriority(a.type, a.status);
          if (pB !== pA) return pB - pA;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        });
      } else {
        // default: newest first
        list.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      }
    }

    return list;
  }

  /**
   * Returns count of unread and active alerts for badge displays
   */
  public getUnreadAlertsCount(): { unread: number; activeCritical: number; totalActive: number } {
    const alerts = db.getInventoryAlerts();
    const unread = alerts.filter((a) => !a.is_read).length;
    const activeCritical = alerts.filter(
      (a) => a.type === 'OUT_OF_STOCK' && (a.status === 'ACTIVE' || !a.is_read)
    ).length;
    const totalActive = alerts.filter((a) => a.status === 'ACTIVE').length;

    return { unread, activeCritical, totalActive };
  }

  /**
   * Marks a specific alert as read or unread
   */
  public markAsRead(alertId: string, isRead: boolean = true): InventoryAlert | null {
    const alert = db.getInventoryAlertById(alertId);
    if (!alert) return null;

    const newStatus: InventoryAlertStatus =
      alert.status === 'ACTIVE' && isRead ? 'READ' : alert.status;

    return db.updateInventoryAlert(alertId, {
      is_read: isRead,
      status: newStatus,
      updated_at: new Date().toISOString(),
    });
  }

  /**
   * Marks all active/unread alerts as read
   */
  public markAllAsRead(): number {
    const alerts = db.getInventoryAlerts();
    const now = new Date().toISOString();
    let count = 0;

    alerts.forEach((alt) => {
      if (!alt.is_read) {
        count++;
        db.updateInventoryAlert(alt.id, {
          is_read: true,
          status: alt.status === 'ACTIVE' ? 'READ' : alt.status,
          updated_at: now,
        });
      }
    });

    return count;
  }

  /**
   * Acknowledges an alert by an admin (Operator/Manager/Super Admin)
   */
  public acknowledgeAlert(
    alertId: string,
    adminUser: { id: string; name: string; role?: string }
  ): InventoryAlert | null {
    const alert = db.getInventoryAlertById(alertId);
    if (!alert) return null;

    const now = new Date().toISOString();
    return db.updateInventoryAlert(alertId, {
      status: 'ACKNOWLEDGED',
      is_read: true,
      acknowledged_by: adminUser.name || 'Admin',
      acknowledged_by_id: adminUser.id,
      acknowledged_at: now,
      updated_at: now,
    });
  }

  /**
   * Resolves an alert manually
   */
  public resolveAlert(
    alertId: string,
    adminUserOrNote?: string | { id: string; name: string }
  ): InventoryAlert | null {
    const alert = db.getInventoryAlertById(alertId);
    if (!alert) return null;

    const resolvedBy =
      typeof adminUserOrNote === 'string'
        ? adminUserOrNote
        : adminUserOrNote?.name || 'Admin';

    return db.updateInventoryAlert(alertId, {
      status: 'RESOLVED',
      is_read: true,
      acknowledged_by: alert.acknowledged_by || resolvedBy,
      updated_at: new Date().toISOString(),
    });
  }

  /**
   * Retries sending all failed Telegram alerts
   */
  public async retryFailedTelegramAlerts(): Promise<{ total: number; succeeded: number; failed: number }> {
    const alerts = db.getInventoryAlerts().filter((a) => !a.telegram_sent && (a.retry_count || 0) < 5);
    let succeeded = 0;
    let failed = 0;

    for (const alt of alerts) {
      const product = db.getProductById(alt.product_id);
      if (product) {
        try {
          await adminBotService.notifyInventoryAlert(alt, product);
          db.updateInventoryAlert(alt.id, {
            telegram_sent: true,
            telegram_error: undefined,
            updated_at: new Date().toISOString(),
          });
          succeeded++;
        } catch (err: any) {
          failed++;
          db.updateInventoryAlert(alt.id, {
            retry_count: (alt.retry_count || 0) + 1,
            telegram_error: err?.message || 'Qayta urinishda xatolik',
            updated_at: new Date().toISOString(),
          });
        }
      }
    }

    return { total: alerts.length, succeeded, failed };
  }

  /**
   * Evaluates active batches and triggers alerts for:
   * - Expired products (< 0 days)
   * - Critical expiry (<= 3 days)
   * - Soon expiry (<= 7 days)
   * - Warning expiry (<= 30 days)
   */
  public checkBatchExpirationAlerts(): {
    expiredCount: number;
    expiring3DaysCount: number;
    expiring7DaysCount: number;
    expiring30DaysCount: number;
    alertsCreated: number;
  } {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const batches = db.getProductBatches().filter((b) => (b.remainingQuantity || (b as any).remaining_quantity || 0) > 0);

    let expiredCount = 0;
    let expiring3DaysCount = 0;
    let expiring7DaysCount = 0;
    let expiring30DaysCount = 0;
    let alertsCreated = 0;

    for (const batch of batches) {
      const bAny = batch as any;
      const expStr = batch.expiryDate || bAny.expiration_date || bAny.expirationDate;
      if (!expStr) continue;

      const expDate = new Date(expStr);
      if (isNaN(expDate.getTime())) continue;

      const diffDays = Math.ceil((expDate.getTime() - todayMidnight) / (24 * 60 * 60 * 1000));
      const productId = batch.productId || bAny.product_id;
      const product = db.getProductById(productId);
      if (!product) continue;

      let alertType: InventoryAlertType | null = null;
      let reasonText = '';
      const batchNum = batch.batchNumber || bAny.batch_number || batch.id;

      if (diffDays < 0) {
        expiredCount++;
        alertType = 'EXPIRED';
        reasonText = `⚠️ Diqqat: Partiya #${batchNum} muddati o‘tgan! (${Math.abs(diffDays)} kun avval tugagan: ${expStr})`;
      } else if (diffDays <= 3) {
        expiring3DaysCount++;
        alertType = 'EXPIRING_SOON';
        reasonText = `⚠️ Shoshilinch: Partiya #${batchNum} yaroqlilik muddatiga 3 kun yoki kam qoldi (${diffDays} kun: ${expStr})!`;
      } else if (diffDays <= 7) {
        expiring7DaysCount++;
        alertType = 'EXPIRING_SOON';
        reasonText = `Partiya #${batchNum} yaroqlilik muddatiga 7 kun qoldi (${diffDays} kun: ${expStr})`;
      } else if (diffDays <= 30) {
        expiring30DaysCount++;
        alertType = 'EXPIRING_SOON';
        reasonText = `Partiya #${batchNum} yaroqlilik muddatiga 30 kun qoldi (${diffDays} kun: ${expStr})`;
      }

      if (alertType) {
        const alertId = `exp-alert-${batch.id}-${diffDays <= 0 ? 'exp' : diffDays}`;
        const existingAlerts = db.getInventoryAlerts();
        const alreadyExists = existingAlerts.some((a) => a.id === alertId);

        if (!alreadyExists) {
          const remainingQty = batch.remainingQuantity ?? bAny.remaining_quantity ?? 0;
          const newAlert: InventoryAlert = {
            id: alertId,
            product_id: product.id,
            product_name: product.name_uz || product.nameUz || batch.productName || 'Mahsulot',
            product_name_ru: product.name_ru || product.nameRu,
            product_image: product.image,
            sku: product.sku || batchNum,
            unit: (product.unit as any) || 'dona',
            type: alertType,
            previous_stock: remainingQty,
            current_stock: remainingQty,
            threshold: diffDays,
            status: 'ACTIVE',
            is_read: false,
            telegram_sent: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };

          db.insertInventoryAlert(newAlert);
          alertsCreated++;
        }
      }
    }

    return {
      expiredCount,
      expiring3DaysCount,
      expiring7DaysCount,
      expiring30DaysCount,
      alertsCreated,
    };
  }

  /**
   * Simulates a test alert for testing and demonstration in the Admin Center
   */
  public async simulateTestAlert(
    productId: string,
    type: InventoryAlertType = 'LOW_STOCK'
  ): Promise<InventoryAlert | null> {
    const product = db.getProductById(productId);
    if (!product) return null;

    const threshold = product.low_stock_threshold || 10;
    let before = 25;
    let after = 5;

    if (type === 'OUT_OF_STOCK') {
      before = 5;
      after = 0;
    } else if (type === 'RESTOCKED') {
      before = 0;
      after = 40;
    }

    const result = await this.checkAndTriggerStockAlerts(
      productId,
      before,
      after,
      'manual',
      'Admin Test Trigger'
    );

    return result.alert || null;
  }
}

export const inventoryAlertService = new InventoryAlertService();
