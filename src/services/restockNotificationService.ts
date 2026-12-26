import { db } from './database';
import { Product, ProductRestockSubscription } from '../types';
import { appNotificationService } from './appNotificationService';
import { telegramService } from './telegramService';

export const restockNotificationService = {
  /**
   * Subscribe customer to receive alert when product is back in stock
   */
  subscribe(customerId: string, productId: string): ProductRestockSubscription {
    const sub = db.addRestockSubscription(customerId, productId);
    return sub;
  },

  /**
   * Unsubscribe from restock notifications
   */
  unsubscribe(customerId: string, productId: string): boolean {
    return db.cancelRestockSubscription(customerId, productId);
  },

  /**
   * Check if customer is actively subscribed to a product
   */
  isSubscribed(customerId: string, productId: string): boolean {
    return db.isCustomerSubscribedToRestock(customerId, productId);
  },

  /**
   * Get all active restock subscriptions for a customer
   */
  getCustomerSubscriptions(customerId: string): Array<{
    subscription: ProductRestockSubscription;
    product?: Product;
  }> {
    const subs = db.getCustomerRestockSubscriptions(customerId);
    const allProducts = db.getProducts();

    return subs.map((sub) => ({
      subscription: sub,
      product: allProducts.find((p) => p.id === sub.productId),
    }));
  },

  /**
   * Handle stock transition: when stock changes from 0 to > 0
   * Triggers restock notifications to all active subscribers.
   */
  handleStockIncrease(product: Product, oldStock: number, newStock: number): number {
    if (oldStock <= 0 && newStock > 0) {
      const activeSubs = db.getRestockSubscriptions(product.id);
      if (activeSubs.length === 0) return 0;

      const prodNameUz = product.name_uz || product.nameUz || 'Mahsulot';
      const prodNameRu = product.name_ru || product.nameRu || 'Товар';
      const priceText = product.price.toLocaleString() + ' so‘m';

      let notifiedCount = 0;

      activeSubs.forEach((sub) => {
        // Mark subscription as notified
        db.markRestockSubscriptionNotified(sub.id);

        // 1. In-App Notification
        appNotificationService.sendNotification({
          customerId: sub.customerId,
          type: 'PRODUCT_BACK_IN_STOCK',
          titleUz: `🔔 "${prodNameUz}" yana sotuvda mavjud!`,
          titleRu: `🔔 "${prodNameRu}" снова в наличии!`,
          bodyUz: `Siz kutgan mahsulot omborimizga qaytdi (${priceText}). Shoshiling, zaxira cheklangan!`,
          bodyRu: `Товар, который вы ждали, снова доступен (${priceText}). Поспешите, количество ограничено!`,
          deepLink: `product:${product.id}`,
          priority: 'HIGH',
          data: {
            productId: product.id,
            productName: prodNameUz,
            image: product.image,
            price: product.price,
          },
        });

        // 2. Haptic/Telegram notification
        telegramService.haptic('success');
        notifiedCount++;
      });

      return notifiedCount;
    }
    return 0;
  },
};
