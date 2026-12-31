/**
 * SAHAR.UZ - Reorder (Qayta buyurtma) Service Layer
 * "Sahardan arzon narxlar!"
 *
 * Authoritative Reorder validation, stock verification, live price comparison,
 * cart merge/replace execution, and customer repeat purchase analytics.
 */

import { db } from './database';
import { authService } from './authService';
import {
  Order,
  ReorderValidationResponse,
  ReorderRequestPayload,
  ReorderResult,
  FrequentPurchasedProduct,
  ReorderAnalyticsSummary,
} from '../types';

class ReorderService {
  /**
   * Validates if an order can be reordered against live catalog data
   */
  public async validateReorder(
    orderId: string,
    customerId?: string
  ): Promise<ReorderValidationResponse> {
    try {
      const activeCustomerId = customerId || db.getActiveCustomerId();

      // Try server endpoint first
      const res = await fetch(`/api/orders/${orderId}/reorder/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-customer-id': activeCustomerId,
          ...authService.getCustomerAuthHeaders(),
        },
        body: JSON.stringify({ customerId: activeCustomerId }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.validation) return data.validation;
      throw new Error(data.error || 'Buyurtmani tekshirib bo‘lmadi');
    } catch (error) {
      if (typeof window === 'undefined') return db.validateReorder(orderId, customerId);
      throw error;
    }
  }

  /**
   * Executes the reorder by adding verified items to the customer's cart
   */
  public async executeReorder(
    payload: ReorderRequestPayload
  ): Promise<ReorderResult> {
    try {
      const activeCustomerId = payload.customerId || db.getActiveCustomerId();

      // Track analytics event: reorder_started
      this.trackEvent('reorder_started', {
        orderId: payload.orderId,
        mode: payload.mode,
        selectedCount: payload.selectedProductIds?.length,
      });

      // Try server endpoint
      const res = await fetch(`/api/orders/${payload.orderId}/reorder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-customer-id': activeCustomerId,
          ...authService.getCustomerAuthHeaders(),
        },
        body: JSON.stringify({
          ...payload,
          customerId: activeCustomerId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.result) throw new Error(data.error || 'Savat yangilanmadi');
      const result: ReorderResult = data.result;
      if (result.success) {
        // Mirror the accepted basket, never add the previous order twice.
        if (!Array.isArray(result.cart) || !result.cart.length ||
          result.cart.some(line => !db.getProductById(line.product_id || line.productId || ''))) {
          throw new Error('Mahsulotlarni yangilang va savatni tekshiring');
        }
        db.clearCart(activeCustomerId);
        for (const line of result.cart) {
          db.setCartItemQuantity(activeCustomerId, (line.product_id || line.productId)!,
            line.quantity, line.variant_id || line.variantId);
        }
        this.trackEvent('reorder_cart_added', { orderId: payload.orderId, addedCount: result.addedCount });
      }
      return result;
    } catch (error) {
      if (typeof window === 'undefined') return db.executeReorder(payload);
      throw error;
    }
  }

  /**
   * Retrieves the customer's most recent delivered order for the Home/Profile widget
   */
  public getLastDeliveredOrder(customerId?: string): Order | undefined {
    return db.getLastDeliveredOrder(customerId);
  }

  /**
   * Retrieves frequent repeat purchases for the customer based on real delivered orders
   */
  public getFrequentPurchases(
    customerId?: string,
    limit: number = 8
  ): FrequentPurchasedProduct[] {
    return db.getFrequentPurchasedProducts(customerId, limit);
  }

  /**
   * Retrieves a map of purchased products and quantities for badges
   */
  public getCustomerPurchasedStats(customerId?: string): Record<string, number> {
    return db.getCustomerPurchasedProductStats(customerId);
  }

  /**
   * Retrieves Super Admin reorder analytics (synchronous database engine query)
   */
  public getReorderAnalytics(
    period: 'day' | 'week' | 'month' | 'all' = 'all'
  ): ReorderAnalyticsSummary {
    return db.getReorderAnalytics(period);
  }

  /**
   * Retrieves Super Admin reorder analytics (async API query with local fallback)
   */
  public async getAdminAnalytics(
    period: 'day' | 'week' | 'month' | 'all' = 'all'
  ): Promise<ReorderAnalyticsSummary> {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const token = authService.getAdminToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`/api/admin/analytics/reorders?period=${period}`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.summary) {
          return data.summary;
        }
      }
    } catch (e) {
      console.warn('[ReorderService] Admin analytics fallback', e);
    }

    return db.getReorderAnalytics(period);
  }

  /**
   * Track reorder analytics events
   */
  public trackEvent(type: string, metadata?: Record<string, any>): void {
    const customerId = db.getActiveCustomerId();
    try {
      fetch('/api/analytics/reorder-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          customerId,
          timestamp: new Date().toISOString(),
          metadata,
        }),
      }).catch(() => {});
    } catch {
      // ignore
    }
  }
}

export const reorderService = new ReorderService();
