/**
 * SAHAR.UZ Telegram Notification Service
 * Sends customer notifications when order status changes
 * Target Bot: @saharUz_bot
 * Slogan: "Sahardan arzon narxlar!"
 */

import { Order, OrderStatus, toCanonicalStatus } from '../types';
import { botService } from './botService';
import { keyboardService, getEffectiveWebAppUrl } from './keyboardService';
import { db } from '../services/database';

export interface CentralizedNotificationBridge {
  checkCustomerTelegramPolicy: (
    eventKey: string,
    branchId?: string
  ) => {
    allowed: boolean;
    skipReason?: string;
    priority?: string;
    branchName?: string;
  };
  recordHistoryEntry: (entry: Record<string, any>) => void;
  dispatchTargetedTelegram: (params: {
    category: string;
    eventKey: string;
    chatId: string | number;
    recipientRole: 'CUSTOMER' | string;
    recipientId?: string;
    recipientLabel: string;
    titleUz: string;
    htmlText: string;
    plainBodyUz?: string;
    replyMarkup?: any;
    branchId?: string;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; skipped?: boolean; error?: string }>;
}

export class TelegramNotificationService {
  // In-memory active dispatches map to handle microsecond-level concurrency
  private activeOrderDispatches = new Map<string, Promise<boolean>>();
  private centralizedBridge: CentralizedNotificationBridge | null = null;

  public setCentralizedBridge(bridge: CentralizedNotificationBridge | null): void {
    this.centralizedBridge = bridge;
  }

  /**
   * Dispatches status update notification to the customer's Telegram account
   * Protected with strict transactional idempotency and database-backed deduplication.
   */
  public async notifyCustomerOrderStatus(
    order: Order,
    newStatus: OrderStatus,
    options?: { transitionId?: string; idempotencyKey?: string }
  ): Promise<boolean> {
    if (!order || !order.id) {
      return false;
    }

    const orderNum = String(order.order_number || order.orderNumber || order.id);
    const canonicalStatus = toCanonicalStatus(newStatus);
    const transitionId =
      options?.transitionId ||
      order.status_history?.slice(-1)[0]?.id ||
      `transition_${order.id}_${canonicalStatus}`;

    const effectiveKey =
      options?.idempotencyKey || `${order.id}:${canonicalStatus}`;

    // 1. In-memory concurrency deduplication (prevents duplicate requests in the same process tick)
    if (this.activeOrderDispatches.has(effectiveKey)) {
      console.warn(
        `[IDEMPOTENT_NOTIFICATION_GUARD] 🛡️ In-memory lock active for Order #${orderNum} status=${newStatus}. Awaiting existing dispatch...`
      );
      try {
        return await this.activeOrderDispatches.get(effectiveKey)!;
      } catch {
        return true;
      }
    }

    let telegramUserId =
      order.telegram_user_id ||
      (order as any).telegramUserId ||
      order.customer?.telegram_user_id ||
      order.customer?.telegramId;

    if (!telegramUserId || !/^\d+$/.test(String(telegramUserId))) {
      const cust =
        (order.customer_id ? db.getCustomerById(order.customer_id) : undefined) ||
        (order.customerId ? db.getCustomerById(order.customerId) : undefined);
      if (cust?.telegram_user_id && /^\d+$/.test(String(cust.telegram_user_id))) {
        telegramUserId = cust.telegram_user_id;
      }
    }

    if (!telegramUserId || !/^\d+$/.test(String(telegramUserId))) {
      console.info(
        `[IDEMPOTENT_NOTIFICATION_GUARD] Order #${orderNum} has no valid numerical Telegram ID (${telegramUserId}). Skipping bot message.`
      );
      return false;
    }

    const orderBranchId = (order as any).branch_id || (order as any).branchId;
    if (this.centralizedBridge) {
      const policyCheck = this.centralizedBridge.checkCustomerTelegramPolicy('customer_order_status_tg', orderBranchId);
      if (!policyCheck.allowed) {
        this.centralizedBridge.recordHistoryEntry({
          eventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          idempotencyKey: `op:customers:order_tg:${effectiveKey}`,
          category: 'customers',
          eventKey: 'customer_order_status_tg',
          eventLabelUz: 'Mijozga buyurtma holati (Telegram)',
          priority: policyCheck.priority || 'HIGH',
          branchId: orderBranchId,
          branchName: policyCheck.branchName,
          recipientRole: 'CUSTOMER',
          recipientId: order.customer_id || order.customerId,
          recipientLabel: order.customer_name || order.customerName || String(telegramUserId),
          channel: 'telegram',
          status: 'SKIPPED',
          title: `Buyurtma #${orderNum} (${newStatus})`,
          body: `Mijozga "${newStatus}" Telegram xabari sozlamalar bo‘yicha o‘tkazib yuborildi.`,
          skipReason: policyCheck.skipReason || 'disabled_by_settings',
          retryCount: 0,
          maxRetries: 0,
        });
        return false;
      }
    }

    // 2. Database-backed atomic lock check
    const lock = db.acquireNotificationLock({
      orderId: order.id,
      orderNumber: orderNum,
      customerTelegramId: telegramUserId,
      status: newStatus,
      canonicalStatus,
      statusTransitionId: transitionId,
      idempotencyKey: effectiveKey,
    });

    if (!lock.acquired) {
      if (lock.reason === 'ALREADY_SENT') {
        console.warn(
          `[IDEMPOTENT_NOTIFICATION_GUARD] 🛡️ Duplicate suppressed for Order #${orderNum} status="${newStatus}". Already sent at ${lock.notification.sent_at} (Telegram message_id=${lock.notification.telegram_message_id}).`
        );
      } else if (lock.reason === 'IN_PROGRESS') {
        console.warn(
          `[IDEMPOTENT_NOTIFICATION_GUARD] 🛡️ Duplicate suppressed for Order #${orderNum} status="${newStatus}". Another worker dispatch in progress.`
        );
      }
      return true;
    }

    // 3. Execute outbound Telegram dispatch with dispatch promise tracker
    const dispatchPromise = (async (): Promise<boolean> => {
      try {
        const lang = order.customer?.language || order.customer?.preferredLanguage || 'uz';
        const totalStr = (order.total || 0).toLocaleString();

    let title = '';
    let body = '';

    if (lang === 'ru') {
      switch (newStatus) {
        case 'Qabul qilindi':
          title = `📦 Заказ #${orderNum}\n\nВаш заказ принят ✅`;
          body = `Ваш заказ принят оператором. Ожидается начало сборки.`;
          break;
        case 'Tayyorlanmoqda':
          title = `📦 Заказ #${orderNum}\n\nЗаказ собирается 👨‍🍳`;
          body = `Ваш заказ готовится. Товары собираются и проверяются.`;
          break;
        case 'Tayyor':
          title = `📦 Заказ #${orderNum} готов! ✅`;
          body = `Ваш заказ готов. Ожидается передача курьеру.`;
          break;
        case 'Kuryerga berildi':
        case 'Kuryer biriktirildi' as any:
          title = `🛵 Заказ #${orderNum} — Назначен курьер!`;
          body = `Для вашего заказа назначен курьер.`;
          break;
        case 'Yetkazib berilmoqda':
          title = `🚚 Заказ #${orderNum} — Курьер в пути!`;
          body = `Ваш курьер в пути. Время прибытия регулярно обновляется.\nСумма к оплате: <b>${totalStr} сум</b> при получении.`;
          break;
        case 'Yetkazildi':
          title = `🎉 Заказ #${orderNum} успешно доставлен!`;
          body = `Ваш заказ успешно доставлен. Спасибо, что выбрали SAHAR.UZ!\nSahardan arzon narxlar!`;
          break;
        case 'Bekor qilindi':
          title = `❌ Заказ #${orderNum} отменен.`;
          body = `Ваш заказ отменен. Если у вас есть вопросы, свяжитесь с поддержкой: ☎️ +998 70 715 00 11`;
          break;
        case 'Yangi':
        default:
          title = `🆕 Заказ #${orderNum} отправлен!`;
          body = `Ваш заказ отправлен. Ожидается рассмотрение оператором.`;
          break;
      }
    } else {
      // Uzbek (default)
      switch (newStatus) {
        case 'Qabul qilindi':
          title = `📦 Buyurtma #${orderNum}\n\nBuyurtmangiz qabul qilindi ✅`;
          body = `Buyurtmangiz operator tomonidan qabul qilindi. Tayyorlash boshlanishi kutilmoqda.`;
          break;
        case 'Tayyorlanmoqda':
          title = `📦 Buyurtma #${orderNum}\n\nBuyurtmangiz tayyorlanmoqda 👨‍🍳`;
          body = `Buyurtmangiz tayyorlanmoqda. Mahsulotlar yig‘ilib, tekshirilmoqda.`;
          break;
        case 'Tayyor':
          title = `📦 Buyurtma #${orderNum} tayyor! ✅`;
          body = `Buyurtmangiz tayyor. Kuryerga topshirish kutilmoqda.`;
          break;
        case 'Kuryerga berildi':
        case 'Kuryer biriktirildi' as any:
          title = `🛵 Buyurtma #${orderNum} uchun kuryer tayinlandi!`;
          body = `Buyurtmangiz uchun kuryer tayinlandi.`;
          break;
        case 'Yetkazib berilmoqda':
          title = `🚚 Buyurtma #${orderNum} — Kuryer yo‘lda!`;
          body = `Kuryeringiz yo‘lda. Yetib kelish vaqti muntazam yangilanadi.\nTo‘lov summasi: <b>${totalStr} so‘m</b> (Yetkazib berilganda).`;
          break;
        case 'Yetkazildi':
          title = `🎉 Buyurtma #${orderNum} muvaffaqiyatli yetkazildi!`;
          body = `Buyurtmangiz muvaffaqiyatli yetkazildi. SAHAR.UZ’ni tanlaganingiz uchun rahmat!\nSahardan arzon narxlar!`;
          break;
        case 'Bekor qilindi':
          title = `❌ Buyurtma #${orderNum} bekor qilindi.`;
          body = `Buyurtmangiz bekor qilindi. Savollar bo‘lsa, mijozlarni qo‘llab-quvvatlash xizmati bilan bog‘laning: ☎️ +998 70 715 00 11`;
          break;
        case 'Yangi':
        default:
          title = `🆕 Buyurtma #${orderNum} yuborildi!`;
          body = `Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.`;
          break;
      }
    }

    const messageText = `<b>${title}</b>\n\n${body}`;
    const keyboard = keyboardService.getOrderCardInlineKeyboard(order.id, lang);

        const result = await botService.sendMessage({
          chat_id: telegramUserId,
          text: messageText,
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });

        if (result.ok) {
          const msgId = result.result?.message_id;
          db.markNotificationSent(lock.notification.id, msgId);
          this.centralizedBridge?.recordHistoryEntry({
            eventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            idempotencyKey: `op:customers:order_tg:${effectiveKey}`,
            category: 'customers',
            eventKey: 'customer_order_status_tg',
            eventLabelUz: 'Mijozga buyurtma holati (Telegram)',
            priority: 'HIGH',
            branchId: orderBranchId,
            recipientRole: 'CUSTOMER',
            recipientId: order.customer_id || order.customerId,
            recipientLabel: order.customer_name || order.customerName || String(telegramUserId),
            channel: 'telegram',
            status: 'SENT',
            title: `Buyurtma #${orderNum} (${newStatus})`,
            body: body.replace(/<[^>]+>/g, ''),
            retryCount: 0,
            maxRetries: 3,
            sentAt: new Date().toISOString(),
            metadata: { messageId: msgId, orderId: order.id },
          });
          console.log(
            `[IDEMPOTENT_NOTIFICATION_GUARD] ✅ Delivered 1 Telegram notification for Order #${orderNum} (status="${newStatus}", message_id=${msgId})`
          );
          return true;
        } else {
          const errDesc = result.description || 'Telegram API send error';
          db.markNotificationFailed(lock.notification.id, errDesc);
          this.centralizedBridge?.recordHistoryEntry({
            eventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            idempotencyKey: `op:customers:order_tg:${effectiveKey}`,
            category: 'customers',
            eventKey: 'customer_order_status_tg',
            eventLabelUz: 'Mijozga buyurtma holati (Telegram)',
            priority: 'HIGH',
            branchId: orderBranchId,
            recipientRole: 'CUSTOMER',
            recipientId: order.customer_id || order.customerId,
            recipientLabel: order.customer_name || order.customerName || String(telegramUserId),
            channel: 'telegram',
            status: 'RETRYING',
            title: `Buyurtma #${orderNum} (${newStatus})`,
            body: body.replace(/<[^>]+>/g, ''),
            errorReason: errDesc,
            retryCount: 0,
            maxRetries: 3,
            nextRetryAt: new Date(Date.now() + 30_000).toISOString(),
            metadata: { chatId: String(telegramUserId), htmlText: messageText, replyMarkup: keyboard },
          });
          console.warn(
            `[IDEMPOTENT_NOTIFICATION_GUARD] ⚠️ Telegram send failed for Order #${orderNum}: ${result.description}`
          );
          return false;
        }
      } catch (err: any) {
        db.markNotificationFailed(
          lock.notification.id,
          err?.message || 'Unexpected notification exception'
        );
        console.error(
          `[IDEMPOTENT_NOTIFICATION_GUARD] ❌ Exception during dispatch for Order #${orderNum}:`,
          err
        );
        return false;
      } finally {
        this.activeOrderDispatches.delete(effectiveKey);
      }
    })();

    this.activeOrderDispatches.set(effectiveKey, dispatchPromise);
    return await dispatchPromise;
  }

  // Deduplication cache: key -> timestamp
  private sentNotifications = new Map<string, number>();

  /**
   * Notifies customer about a price drop on a product they favorited
   */
  public async notifyFavoritePriceDrop(
    telegramUserId: string | number,
    product: {
      id: string;
      nameUz: string;
      nameRu?: string;
      price: number;
      oldPrice?: number;
      unit?: string;
    },
    oldPrice: number,
    newPrice: number,
    lang: 'uz' | 'ru' = 'uz'
  ): Promise<boolean> {
    if (!telegramUserId) return false;

    // Deduplicate within 12 hours
    const dedupKey = `price_drop_${telegramUserId}_${product.id}_${newPrice}`;
    const lastSent = this.sentNotifications.get(dedupKey);
    if (lastSent && Date.now() - lastSent < 12 * 60 * 60 * 1000) {
      return false;
    }

    const discountAmount = Math.max(0, oldPrice - newPrice);
    const discountPercent = Math.round((discountAmount / oldPrice) * 100);
    const title = lang === 'uz' ? product.nameUz : (product.nameRu || product.nameUz);

    let messageText = '';
    if (lang === 'ru') {
      messageText =
        `🔥 <b>Снижение цены на товар из Избранного!</b>\n\n` +
        `<b>${title}</b>\n` +
        `<s>${oldPrice.toLocaleString()} сум</s> ➡️ <b>${newPrice.toLocaleString()} сум</b> ` +
        (discountPercent > 0 ? `(-${discountPercent}%)` : '') +
        `\n\n🛒 Успейте заказать по выгодной цене!\nSahardan arzon narxlar!`;
    } else {
      messageText =
        `🔥 <b>Sevimli mahsulotingiz narxi tushdi!</b>\n\n` +
        `<b>${title}</b>\n` +
        `<s>${oldPrice.toLocaleString()} so‘m</s> ➡️ <b>${newPrice.toLocaleString()} so‘m</b> ` +
        (discountPercent > 0 ? `(-${discountPercent}%)` : '') +
        `\n\n🛒 Hozir xarid qilishga ulgurib qoling!\nSahardan arzon narxlar!`;
    }

    const baseAppUrl = getEffectiveWebAppUrl();
    const productUrl = baseAppUrl.includes('?')
      ? `${baseAppUrl}&openProduct=${product.id}`
      : `${baseAppUrl}?openProduct=${product.id}`;

    const keyboard = {
      inline_keyboard: [
        [
          {
            text: lang === 'uz' ? '🛍 Mini App orqali xarid qilish' : '🛍 Купить в Mini App',
            web_app: { url: productUrl },
          },
        ],
      ],
    };

    let ok = false;
    if (this.centralizedBridge) {
      const res = await this.centralizedBridge.dispatchTargetedTelegram({
        category: 'customers',
        eventKey: 'customer_favorite_price_drop',
        chatId: telegramUserId,
        recipientRole: 'CUSTOMER',
        recipientLabel: String(telegramUserId),
        titleUz: `🔥 Narx tushdi: ${title}`,
        htmlText: messageText,
        plainBodyUz: `${title}: ${oldPrice.toLocaleString()} -> ${newPrice.toLocaleString()} so‘m`,
        replyMarkup: keyboard,
        idempotencyKey: `op:customers:${dedupKey}`,
      });
      ok = Boolean(res.ok);
    } else {
      const result = await botService.sendMessage({
        chat_id: telegramUserId,
        text: messageText,
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
      ok = Boolean(result.ok);
    }

    if (ok) {
      this.sentNotifications.set(dedupKey, Date.now());
    }

    return ok;
  }

  /**
   * Notifies customer that an out-of-stock favorited product is back in stock
   */
  public async notifyFavoriteBackInStock(
    telegramUserId: string | number,
    product: {
      id: string;
      nameUz: string;
      nameRu?: string;
      price: number;
      unit?: string;
    },
    lang: 'uz' | 'ru' = 'uz'
  ): Promise<boolean> {
    if (!telegramUserId) return false;

    // Deduplicate within 24 hours
    const dedupKey = `back_in_stock_${telegramUserId}_${product.id}`;
    const lastSent = this.sentNotifications.get(dedupKey);
    if (lastSent && Date.now() - lastSent < 24 * 60 * 60 * 1000) {
      return false;
    }

    const title = lang === 'uz' ? product.nameUz : (product.nameRu || product.nameUz);

    let messageText = '';
    if (lang === 'ru') {
      messageText =
        `🟢 <b>Товар из Избранного снова в продаже!</b>\n\n` +
        `<b>${title}</b>\n` +
        `Цена: <b>${product.price.toLocaleString()} сум</b>\n\n` +
        `📦 Товар поступил на склад и доступен для заказа!`;
    } else {
      messageText =
        `🟢 <b>Sevimli mahsulotingiz yana sotuvda!</b>\n\n` +
        `<b>${title}</b>\n` +
        `Narxi: <b>${product.price.toLocaleString()} so‘m</b>\n\n` +
        `📦 Mahsulot omborimizga yetib keldi va buyurtma berishga tayyor!`;
    }

    const baseAppUrl = getEffectiveWebAppUrl();
    const productUrl = baseAppUrl.includes('?')
      ? `${baseAppUrl}&openProduct=${product.id}`
      : `${baseAppUrl}?openProduct=${product.id}`;

    const keyboard = {
      inline_keyboard: [
        [
          {
            text: lang === 'uz' ? '🛍 Savatga qo‘shish' : '🛍 В корзину',
            web_app: { url: productUrl },
          },
        ],
      ],
    };

    let ok = false;
    if (this.centralizedBridge) {
      const res = await this.centralizedBridge.dispatchTargetedTelegram({
        category: 'customers',
        eventKey: 'customer_favorite_back_in_stock',
        chatId: telegramUserId,
        recipientRole: 'CUSTOMER',
        recipientLabel: String(telegramUserId),
        titleUz: `🟢 Yana sotuvda: ${title}`,
        htmlText: messageText,
        plainBodyUz: `${title} (${product.price.toLocaleString()} so‘m) yana omborda mavjud.`,
        replyMarkup: keyboard,
        idempotencyKey: `op:customers:${dedupKey}`,
      });
      ok = Boolean(res.ok);
    } else {
      const result = await botService.sendMessage({
        chat_id: telegramUserId,
        text: messageText,
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
      ok = Boolean(result.ok);
    }

    if (ok) {
      this.sentNotifications.set(dedupKey, Date.now());
    }

    return ok;
  }
}

export const notificationService = new TelegramNotificationService();
