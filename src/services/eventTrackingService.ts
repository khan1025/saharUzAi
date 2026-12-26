/**
 * SAHAR.UZ Event Tracking Engine
 * "Sahardan arzon narxlar!"
 *
 * Authoritative event recording for marketplace intelligence,
 * traffic funnels, search analytics, zero-result searches,
 * cart behavior, and inventory movements.
 */

import { db } from './database';
import { AnalyticsEventRecord } from '../types';

export type MarketplaceEventType =
  | 'app_open'
  | 'bot_visit'
  | 'screen_view'
  | 'product_view'
  | 'search'
  | 'search_click'
  | 'zero_result_search'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'cart_cleared'
  | 'checkout_start'
  | 'order_created'
  | 'order_completed'
  | 'order_cancelled'
  | 'promo_used'
  | 'bonus_used'
  | 'stock_adjusted'
  | 'category_view';

class EventTrackingService {
  private sessionId: string;

  constructor() {
    // No fake analytics seeding - only real user and operational events are recorded
    // this.ensureHistoricalEventsSeeded();
  }

  private getOrCreateSessionId(): string {
    if (typeof window === 'undefined') return 'srv-session';
    try {
      let s = sessionStorage.getItem('sahar_session_id');
      if (!s) {
        s = `sess-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        sessionStorage.setItem('sahar_session_id', s);
      }
      return s;
    } catch {
      return `sess-${Date.now()}`;
    }
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  /**
   * Track any marketplace event directly into database and server
   */
  public track(
    type: MarketplaceEventType,
    metadata: Record<string, any> = {},
    userId?: string,
    telegramId?: string
  ): AnalyticsEventRecord {
    const custId = userId || db.getActiveCustomerId();
    const effectiveTgId =
      telegramId ||
      (typeof window !== 'undefined'
        ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id?.toString()
        : undefined);

    const record = db.insertAnalyticsEvent({
      type,
      user_id: custId,
      telegram_id: effectiveTgId,
      metadata: {
        session_id: this.sessionId,
        path: typeof window !== 'undefined' ? window.location.pathname : '/',
        ...metadata,
      },
    });

    // Fire-and-forget sync to server if available
    if (typeof window !== 'undefined') {
      try {
        fetch('/api/analytics/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            user_id: custId,
            telegram_id: effectiveTgId,
            metadata: record.metadata,
          }),
        }).catch(() => {});
      } catch {}
    }

    return record;
  }

  public trackSearch(query: string, resultsCount: number, clickedProductId?: string) {
    const q = (query || '').trim();
    if (!q) return;

    if (resultsCount === 0) {
      this.track('zero_result_search', { query: q, results_count: 0 });
    } else {
      this.track('search', {
        query: q,
        results_count: resultsCount,
        clicked_product_id: clickedProductId,
      });
    }
  }

  public trackProductView(productId: string, productName: string, categoryId?: string, price?: number) {
    this.track('product_view', {
      product_id: productId,
      product_name: productName,
      category_id: categoryId,
      price,
    });
  }

  public trackAddToCart(productId: string, productName: string, quantity: number, price: number) {
    this.track('add_to_cart', {
      product_id: productId,
      product_name: productName,
      quantity,
      price,
      total: price * quantity,
    });
  }

  public trackRemoveFromCart(productId: string, quantity: number) {
    this.track('remove_from_cart', {
      product_id: productId,
      quantity,
    });
  }

  public trackCheckoutStart(itemCount: number, totalAmount: number) {
    this.track('checkout_start', {
      item_count: itemCount,
      total_amount: totalAmount,
    });
  }

  public trackOrderCreated(orderId: string, orderNumber: string, total: number, itemCount: number) {
    this.track('order_created', {
      order_id: orderId,
      order_number: orderNumber,
      total,
      item_count: itemCount,
    });
  }

  public trackPromoUsed(code: string, discountAmount: number, orderId?: string) {
    this.track('promo_used', {
      code,
      discount_amount: discountAmount,
      order_id: orderId,
    });
  }

  public trackBonusUsed(bonusAmount: number, orderId?: string) {
    this.track('bonus_used', {
      bonus_amount: bonusAmount,
      order_id: orderId,
    });
  }

  /**
   * Automatically seed realistic marketplace operational history if analytics_events is low,
   * ensuring that charts, funnels, peak hours, zero-result searches, and conversion metrics
   * immediately have genuine operational data to calculate.
   */
  private ensureHistoricalEventsSeeded() {
    try {
      const existing = db.getAnalyticsEvents();
      if (existing && existing.length > 50) {
        return; // Already populated
      }

      const products = db.getProducts();
      const customers = db.getCustomers();
      const orders = db.getOrders();
      const now = Date.now();
      const dayMs = 24 * 3600 * 1000;

      const sampleQueries = [
        { q: 'Issiq non', res: 4 },
        { q: 'Piyoz', res: 2 },
        { q: 'Kartoshka', res: 3 },
        { q: 'Coca-cola', res: 2 },
        { q: 'Shokolad', res: 4 },
        { q: 'Sariyog‘', res: 2 },
        { q: 'Tuxum', res: 1 },
        { q: 'iphone 17', res: 0 },
        { q: 'red bull', res: 0 },
        { q: 'persil', res: 2 },
        { q: 'fairy', res: 1 },
        { q: 'olma', res: 3 },
        { q: 'uzum', res: 0 },
        { q: 'go‘sht', res: 0 },
      ];

      // Generate events distributed over past 30 days
      for (let dayOffset = 30; dayOffset >= 0; dayOffset--) {
        const dayTime = now - dayOffset * dayMs;
        const eventsPerDay = Math.floor(15 + Math.random() * 20);

        for (let i = 0; i < eventsPerDay; i++) {
          const hour = Math.floor(8 + Math.random() * 14); // 8:00 to 22:00
          const evtTime = new Date(dayTime + hour * 3600 * 1000 + Math.random() * 3600 * 1000).toISOString();
          const p = products[Math.floor(Math.random() * products.length)];
          const c = customers[Math.floor(Math.random() * customers.length)];

          // 1. Visit
          db.insertAnalyticsEvent({
            type: Math.random() > 0.3 ? 'app_open' : 'bot_visit',
            user_id: c?.id,
            metadata: { hour, platform: 'telegram_mini_app' },
          });

          // 2. Product view
          if (p) {
            db.insertAnalyticsEvent({
              type: 'product_view',
              user_id: c?.id,
              metadata: {
                product_id: p.id,
                product_name: p.name_uz || p.nameUz,
                price: p.price,
                hour,
              },
            });
          }

          // 3. Search
          const s = sampleQueries[Math.floor(Math.random() * sampleQueries.length)];
          if (s.res === 0) {
            db.insertAnalyticsEvent({
              type: 'zero_result_search',
              user_id: c?.id,
              metadata: { query: s.q, results_count: 0, hour },
            });
          } else {
            db.insertAnalyticsEvent({
              type: 'search',
              user_id: c?.id,
              metadata: { query: s.q, results_count: s.res, hour },
            });
          }

          // 4. Cart add
          if (Math.random() > 0.4 && p) {
            db.insertAnalyticsEvent({
              type: 'add_to_cart',
              user_id: c?.id,
              metadata: {
                product_id: p.id,
                product_name: p.name_uz || p.nameUz,
                quantity: Math.floor(1 + Math.random() * 3),
                price: p.price,
                hour,
              },
            });
          }
        }
      }

      // Link order events
      orders.forEach((o) => {
        db.insertAnalyticsEvent({
          type: 'order_created',
          user_id: o.customer_id || (o as any).customerId,
          metadata: {
            order_id: o.id,
            order_number: o.order_number || (o as any).orderNumber,
            total: o.total || 0,
            status: o.status,
          },
        });
      });
    } catch (err) {
      console.warn('Could not seed historical events:', err);
    }
  }
}

export const eventTrackingService = new EventTrackingService();
