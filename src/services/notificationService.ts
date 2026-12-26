/**
 * SAHAR.UZ Unified Notification Service
 * Bridges customer and administrator alerts across Mini App, Server API, and Telegram
 * Slogan: "Sahardan arzon narxlar!"
 */

import { Order, OrderStatus } from '../types';
import { notificationService as telegramNotificationService } from '../telegram/notificationService';
import { adminBotService } from '../telegram/adminBotService';

export const notificationService = {
  /**
   * Dispatches new order notification to all configured administrators
   */
  async notifyAdminsOfNewOrder(order: Order): Promise<void> {
    try {
      await adminBotService.notifyAdminsNewOrder(order);
    } catch (err) {
      console.warn('[SAHAR.UZ Notifications] Error dispatching admin order alert:', err);
    }
  },

  /**
   * Dispatches status update notification to the customer
   */
  async notifyCustomerStatusChange(order: Order, newStatus: OrderStatus): Promise<boolean> {
    try {
      // 1. If running in browser with server backend API available, delegate to backend SSOT
      if (typeof window !== 'undefined') {
        try {
          const res = await fetch('/api/telegram/notify-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: order.id, status: newStatus }),
          });
          if (res.ok) {
            const data = await res.json();
            return Boolean(data.success);
          }
        } catch {
          // Fallback to direct client sender only if offline / server unreachable
        }
      }

      // 2. Direct Telegram notification execution (server environment or offline fallback)
      return await telegramNotificationService.notifyCustomerOrderStatus(order, newStatus);
    } catch (err) {
      console.warn('[SAHAR.UZ Notifications] Error sending customer status notification:', err);
      return false;
    }
  },
};
