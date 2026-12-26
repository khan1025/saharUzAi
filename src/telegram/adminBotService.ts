/**
 * SAHAR.UZ Admin Telegram Bot Service
 * Manages protected admin workflows, order broadcasting, and status changes
 * "Sahardan arzon narxlar!"
 */

import { db } from '../services/database';
import { Order, OrderStatus, Product, InventoryAlert } from '../types';
import { botService } from './botService';
import { keyboardService } from './keyboardService';
import { notificationService } from './notificationService';
import { accountingBotService } from './accountingBotService';
import {
  formatTashkentDateTime,
  getTashkentDateString,
  getTashkentTimeString,
} from '../utils/tashkentDate';

export class AdminBotService {
  /**
   * Retrieves configured admin Telegram IDs from database and environment,
   * strictly filtering out revoked or inactive admins.
   */
  public getAdminIds(): string[] {
    const raw = process.env.TELEGRAM_ADMIN_IDS || '';
    const superId = String(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();
    const envIds = raw
      .split(/[\s,;]+/)
      .map((id) => id.trim().replace(/^@/, ''))
      .filter((id) => id.length > 0);

    const dbAdmins = db.getAdmins();
    const dbAdminIds = dbAdmins
      .filter((a) => a.status !== 'Nofaol' && a.is_active !== false && a.telegram_id && !db.isRevokedAdmin(a.telegram_id))
      .map((a) => String(a.telegram_id).trim());

    const combined = Array.from(new Set([...(superId ? [superId] : []), ...envIds, ...dbAdminIds]));
    return combined.filter((id) => !db.isRevokedAdmin(id));
  }

  /**
   * Validates if a given Telegram User ID or username is an authorized administrator.
   * STRICT SECURITY:
   * 1. If revoked or deleted, ALWAYS returns false.
   * 2. Super Admin (configured via env) always has access.
   * 3. Database admins: only those explicitly present in db.getAdmins() with is_active !== false and status !== 'Nofaol'.
   * 4. NEVER default to true!
   */
  public isAdmin(
    telegramUserId: number | string,
    telegramUsername?: string
  ): boolean {
    const idStr = String(telegramUserId || '').trim();
    const uname = (telegramUsername || '').replace(/^@/, '').toLowerCase().trim();

    if (!idStr && !uname) return false;

    // Check revocation blacklist
    if (idStr && db.isRevokedAdmin(idStr)) {
      return false;
    }

    // 1. Env-configured Super Admin check
    const superId = String(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();
    const superUname = (process.env.SUPER_ADMIN_TELEGRAM_USERNAME || '').replace(/^@/, '').toLowerCase().trim();
    if ((superId && idStr === superId) || (superUname && uname === superUname)) {
      return true;
    }

    // 2. Active Database Admins check
    const activeAdmins = db.getAdmins();
    const isDbAdmin = activeAdmins.some((admin) => {
      if (admin.status === 'Nofaol' || admin.is_active === false) return false;
      const matchId = admin.telegram_id && String(admin.telegram_id).trim() === idStr;
      const matchUname = admin.username && admin.username.toLowerCase().replace(/^@/, '').trim() === uname;
      return Boolean(matchId || (uname && matchUname));
    });

    if (isDbAdmin) return true;

    // 3. TELEGRAM_ADMIN_IDS env check (explicitly defined IDs only, NEVER permissive when empty)
    const rawEnv = process.env.TELEGRAM_ADMIN_IDS || '';
    if (rawEnv.trim()) {
      const envList = rawEnv
        .split(/[\s,;]+/)
        .map((id) => id.trim().replace(/^@/, '').toLowerCase())
        .filter((id) => id.length > 0);

      const inEnv = envList.some((entry) => entry === idStr.toLowerCase() || (uname && entry === uname));
      if (inEnv) return true;
    }

    return false;
  }

  /**
   * Broadcast a new order notification to all configured administrators with interactive action buttons
   */
  public async notifyAdminsNewOrder(order: Order): Promise<void> {
    const adminIds = this.getAdminIds();
    const orderNum = order.order_number || order.orderNumber || order.id;
    const customerName = order.customer?.name || order.customerName || 'Mijoz';
    const customerPhone = order.customer?.phone || order.customerPhone || 'Raqam kiritilmagan';

    const addr = order.delivery_address || order.deliveryAddress;
    const addressStr = addr
      ? `${addr.city || 'Toshkent'}, ${addr.street} ${addr.house}${
          addr.apartment ? `, kv. ${addr.apartment}` : ''
        }${addr.landmark ? ` (${addr.landmark})` : ''}`
      : 'Toshkent shahri';

    const itemsText = (order.items || [])
      .map((it) => {
        const name = it.product_name_snapshot || it.nameUz || 'Mahsulot';
        const qty = it.quantity;
        const unit = it.unit_snapshot || it.unit || 'dona';
        const price = (it.price_snapshot || it.price || 0).toLocaleString();
        return `• <b>${name}</b> × ${qty} ${unit} (<i>${price} so‘m</i>)`;
      })
      .join('\n');

    const totalStr = (order.total || 0).toLocaleString();
    const deliveryFeeStr = (order.delivery_fee ?? order.deliveryFee ?? 0).toLocaleString();
    const etaMin = (order as any).estimated_delivery_minutes || (order as any).delivery_duration_minutes;
    const distKm = (order as any).distance_km ?? (order as any).delivery_distance_km;
    const distStr = typeof distKm === 'number' && distKm >= 0 ? (distKm < 0.05 ? 'Do‘kon yonida' : `${distKm} km`) : '';
    const etaStr = (order as any).delivery_duration_text || (etaMin ? `~${etaMin} daqiqa` : ((order as any).delivery_method === 'express_30min' ? '15–20 daqiqa' : '~20–30 daqiqa'));
    const deliveryMethodStr =
      order.delivery_method === 'express_30min' || order.deliveryMethod === 'express_30min'
        ? `⚡️ Tezkor (${etaStr}${distStr ? `, ${distStr}` : ''})`
        : `🛵 Standart (${etaStr}${distStr ? `, ${distStr}` : ''})`;

    const messageText = `🔔 <b>YANGI BUYURTMA</b>

<b>Buyurtma:</b> #${orderNum}
<b>Mijoz:</b> ${customerName}
<b>Telefon:</b> <code>${customerPhone}</code>
<b>Manzil:</b> ${addressStr}
<b>Yetkazish:</b> ${deliveryMethodStr} (${deliveryFeeStr} so‘m)
<b>To‘lov:</b> 💵 Yetkazib berilganda

<b>Mahsulotlar:</b>
${itemsText || '<i>Savatcha ma’lumotlari mavjud</i>'}

<b>Jami to‘lov:</b> 💰 <b>${totalStr} so‘m</b>
${order.comment ? `\n💬 <b>Izoh:</b> <i>"${order.comment}"</i>` : ''}

<i>Holatni o‘zgartirish uchun quyidagi tugmalardan birini bosing:</i>`;

    const keyboard = keyboardService.getAdminOrderActionsKeyboard(order.id, order.status);

    // If admins are configured, send to each admin; otherwise send to default chat if in test
    if (adminIds.length > 0) {
      for (const adminId of adminIds) {
        await botService.sendMessage({
          chat_id: adminId,
          text: messageText,
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });
      }
    } else {
      console.info(
        `[SAHAR.UZ Admin Bot] New order notification #${orderNum} queued for administrators.`
      );
    }
  }

  /**
   * Broadcasts a real-time Inventory Alert (Low Stock, Out of Stock, Restocked) to administrators
   */
  public async notifyInventoryAlert(alert: InventoryAlert, product: Product): Promise<void> {
    const adminIds = this.getAdminIds();
    const productName = alert.product_name || product.name_uz || product.nameUz || 'Mahsulot';
    const sku = alert.sku || product.sku || 'SKU-000';
    const unit = alert.unit || product.unit || 'dona';
    const currentStock = alert.current_stock;
    const threshold = alert.threshold;
    const timeStr = formatTashkentDateTime(new Date(), { timeOnly: true, showSeconds: true });

    let headerEmoji = '⚠️';
    let statusText = '⚠️ <b>Kam qoldi</b>';
    let title = 'OMBOR OGOHLANTIRISHI';

    if (alert.type === 'OUT_OF_STOCK') {
      headerEmoji = '🚨';
      statusText = '❌ <b>Sotuvda tugadi (0 dona)</b>';
      title = 'MAHSULOT TUGADI';
    } else if (alert.type === 'RESTOCKED') {
      headerEmoji = '📦';
      statusText = '🟢 <b>Qayta sotuvda mavjud</b>';
      title = 'MAHSULOT QAYTA KELDI';
    }

    const messageText = `${headerEmoji} <b>SAHAR.UZ • ${title}</b>

🏷 <b>Mahsulot:</b> <b>${productName}</b>
🔢 <b>SKU:</b> <code>${sku}</code>
📊 <b>Qoldiq:</b> <b>${currentStock} ${unit}</b>
🎯 <b>Minimal chegara:</b> ${threshold} ${unit}

📌 <b>Holat:</b> ${statusText}
🕐 <b>Vaqt:</b> ${timeStr}

<i>Iltimos, yetkazib beruvchiga buyurtma berishni rejalashtiring yoki ombor qoldig‘ini yangilang.</i>`;

    const keyboard = keyboardService.getAdminInventoryAlertKeyboard(alert.product_id);

    if (adminIds.length > 0) {
      for (const adminId of adminIds) {
        await botService.sendMessage({
          chat_id: adminId,
          text: messageText,
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });
      }
    } else {
      console.info(
        `[SAHAR.UZ Admin Bot] Inventory Alert (${alert.type}) for ${productName} (Stock: ${currentStock}) logged.`
      );
    }
  }

  /**
   * Handles admin commands and menu buttons
   */
  public async handleAdminMessage(
    chatId: number | string,
    text: string,
    adminUserId: number | string,
    username?: string
  ): Promise<boolean> {
    if (!this.isAdmin(adminUserId, username)) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `⛔️ <b>Ruxsat berilmagan!</b>\n\nSiz SAHAR.UZ administratorlari ro‘yxatida emassiz. Agar bu xatolik bo‘lsa, tizim administratori bilan bog‘laning.`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const cleanText = text.trim();

    // Check if user has an active accounting input session or is sending an accounting command
    if (
      accountingBotService.getState(adminUserId) ||
      cleanText.startsWith('/hisob') ||
      cleanText.startsWith('/kassa') ||
      cleanText.startsWith('/savdo') ||
      cleanText.startsWith('/prixod') ||
      cleanText.startsWith('/xarajat') ||
      cleanText.startsWith('/zreport') ||
      cleanText.startsWith('/qarz') ||
      cleanText.startsWith('/test') ||
      cleanText.startsWith('/nakladnoy') ||
      cleanText.startsWith('/ombor') ||
      cleanText.startsWith('/click') ||
      cleanText.startsWith('/terminal') ||
      cleanText.startsWith('/foyda') ||
      cleanText === '💰 Hisob-kitob' ||
      cleanText === '📊 Kunlik savdo' ||
      cleanText === '➕ Tovar kirimi' ||
      cleanText === '➕ Tovar kirimi (Prixod)' ||
      cleanText === '📦 Ombor' ||
      cleanText === '💵 Kassa' ||
      cleanText === '💵 Kassa holati' ||
      cleanText === '📱 Click' ||
      cleanText === '📱 Click hisobi' ||
      cleanText === '💳 Terminal' ||
      cleanText === '💳 Terminal hisobi' ||
      cleanText === '🏢 Firmalar' ||
      cleanText === '🏢 Firmalarga to‘lov' ||
      cleanText === '👥 Mijoz qarzlari' ||
      cleanText === '💸 Xarajatlar' ||
      cleanText === '💸 Xarajat kiritish' ||
      cleanText === '📈 Foyda' ||
      cleanText === '📈 Moliyaviy hisobot' ||
      cleanText === '📊 Hisobotlar' ||
      cleanText === '📜 Operatsiyalar tarixi' ||
      cleanText === '📜 Audit & Tranzaksiyalar' ||
      cleanText === '🔒 Kunni yopish (Z-Otchyot)' ||
      cleanText === '🧪 8 ta Buxgalteriya Testi' ||
      cleanText === '🧪 Buxgalteriya Testlari' ||
      cleanText === '🔙 Asosiy admin menyu'
    ) {
      const handled = await accountingBotService.handleAccountingMessage(chatId, cleanText, adminUserId, username);
      if (handled) return true;
    }

    // 1. /admin command or main menu request
    if (cleanText === '/admin' || cleanText === '⚙️ Admin Panel') {
      const menuText = `👑 <b>SAHAR.UZ • Administrator Paneli</b>\n\nQuyidagi bo‘limlardan birini tanlang:`;
      await botService.sendMessage({
        chat_id: chatId,
        text: menuText,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getAdminMenuKeyboard(),
      });
      return true;
    }

    // 2. 📊 Statistika
    if (cleanText === '📊 Statistika') {
      const allOrders = db.getOrders();
      const allCustomers = db.getCustomers();
      const allProducts = db.getProducts();

      const todayStr = getTashkentDateString();
      const todayOrders = allOrders.filter(
        (o) => (o.business_date || getTashkentDateString(o.created_at || o.createdAt)) === todayStr
      );

      const todayRevenue = todayOrders
        .filter((o) => o.status !== 'Bekor qilindi')
        .reduce((sum, o) => sum + (o.total || 0), 0);

      const totalRevenue = allOrders
        .filter((o) => o.status !== 'Bekor qilindi')
        .reduce((sum, o) => sum + (o.total || 0), 0);

      const countByStatus = {
        Yangi: allOrders.filter((o) => o.status === 'Yangi').length,
        QabulQilindi: allOrders.filter((o) => o.status === 'Qabul qilindi').length,
        Tayyorlanmoqda: allOrders.filter((o) => o.status === 'Tayyorlanmoqda').length,
        Yetkazilmoqda: allOrders.filter((o) => o.status === 'Yetkazib berilmoqda').length,
        Yetkazildi: allOrders.filter((o) => o.status === 'Yetkazildi').length,
        BekorQilindi: allOrders.filter((o) => o.status === 'Bekor qilindi').length,
      };

      const statsText = `📊 <b>SAHAR.UZ • SAVDO STATISTIKASI</b>

📅 <b>Bugungi ko‘rsatkichlar (${todayStr}):</b>
• Buyurtmalar soni: <b>${todayOrders.length} ta</b>
• Bugungi tushum: <b>${todayRevenue.toLocaleString()} so‘m</b>

📈 <b>Umumiy ko‘rsatkichlar:</b>
• Jami buyurtmalar: <b>${allOrders.length} ta</b>
• Jami tushum: <b>${totalRevenue.toLocaleString()} so‘m</b>
• Jami mijozlar: <b>${allCustomers.length} nafar</b>
• Katalogdagi mahsulotlar: <b>${allProducts.length} ta</b>

📦 <b>Buyurtmalar holati:</b>
🆕 Yangi: <b>${countByStatus.Yangi} ta</b>
✅ Qabul qilindi: <b>${countByStatus.QabulQilindi} ta</b>
👨🍳 Tayyorlanmoqda: <b>${countByStatus.Tayyorlanmoqda} ta</b>
🚚 Yetkazilmoqda: <b>${countByStatus.Yetkazilmoqda} ta</b>
🎉 Yetkazildi: <b>${countByStatus.Yetkazildi} ta</b>
❌ Bekor qilindi: <b>${countByStatus.BekorQilindi} ta</b>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: statsText,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getAdminMenuKeyboard(),
      });
      return true;
    }

    // 3. 📦 Buyurtmalar (Recent Orders List)
    if (cleanText === '📦 Buyurtmalar') {
      const orders = db.getOrders().slice(0, 5);

      if (orders.length === 0) {
        await botService.sendMessage({
          chat_id: chatId,
          text: `📦 Hozircha buyurtmalar mavjud emas.`,
          parse_mode: 'HTML',
        });
        return true;
      }

      await botService.sendMessage({
        chat_id: chatId,
        text: `📦 <b>Oxirgi ${orders.length} ta buyurtma:</b>`,
        parse_mode: 'HTML',
      });

      for (const ord of orders) {
        const orderNum = ord.order_number || ord.orderNumber || ord.id;
        const total = (ord.total || 0).toLocaleString();
        const dateStr = formatTashkentDateTime(ord.created_at || ord.createdAt || '');
        const customerName = ord.customer?.name || ord.customerName || 'Mijoz';

        const orderCard = `📦 <b>Buyurtma #${orderNum}</b>
👤 <b>Mijoz:</b> ${customerName}
💰 <b>Summa:</b> ${total} so‘m
📅 <b>Vaqt:</b> ${dateStr}
📍 <b>Holat:</b> <b>${ord.status}</b>`;

        const keyboard = keyboardService.getAdminOrderActionsKeyboard(ord.id, ord.status);

        await botService.sendMessage({
          chat_id: chatId,
          text: orderCard,
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });
      }
      return true;
    }

    // 4. 🛍 Mahsulotlar (Product Summary & Low Stock)
    if (cleanText === '🛍 Mahsulotlar') {
      const products = db.getProducts();
      const lowStock = products.filter((p) => (p.stock_quantity ?? p.stockQuantity ?? 0) <= 10);
      const unavailable = products.filter((p) => p.is_available === false || p.inStock === false);

      let textMsg = `🛍 <b>SAHAR.UZ Mahsulotlar katalogi</b>

• Jami mahsulotlar: <b>${products.length} ta</b>
• Sotuvda mavjud: <b>${products.length - unavailable.length} ta</b>
• Mavjud emas: <b>${unavailable.length} ta</b>
• Kam qolgan mahsulotlar: <b>${lowStock.length} ta</b>`;

      if (lowStock.length > 0) {
        textMsg += `\n\n⚠️ <b>Kam qolgan mahsulotlar (<= 10 dona):</b>\n`;
        lowStock.slice(0, 8).forEach((p) => {
          const qty = p.stock_quantity ?? p.stockQuantity ?? 0;
          textMsg += `• ${p.name_uz || p.nameUz}: <b>${qty} ${p.unit}</b>\n`;
        });
      }

      await botService.sendMessage({
        chat_id: chatId,
        text: textMsg,
        parse_mode: 'HTML',
      });
      return true;
    }

    // 5. 📂 Kategoriyalar
    if (cleanText === '📂 Kategoriyalar') {
      const categories = db.getCategories();
      let textMsg = `📂 <b>Kategoriyalar ro‘yxati (${categories.length} ta):</b>\n\n`;

      categories.forEach((c, idx) => {
        const count = db.getProductsByCategory(c.id).length;
        textMsg += `${idx + 1}. <b>${c.name_uz || c.nameUz}</b> (${count} ta mahsulot)\n`;
      });

      await botService.sendMessage({
        chat_id: chatId,
        text: textMsg,
        parse_mode: 'HTML',
      });
      return true;
    }

    // 6. 👥 Mijozlar
    if (cleanText === '👥 Mijozlar') {
      const customers = db.getCustomers();
      let textMsg = `👥 <b>Ro‘yxatdan o‘tgan mijozlar (${customers.length} nafar):</b>\n\n`;

      customers.slice(0, 8).forEach((cust, idx) => {
        const ordersCount = db.getOrdersByCustomer(cust.id).length;
        textMsg += `${idx + 1}. <b>${cust.name}</b> (${cust.phone || 'Tel yo‘q'})\n   ├ Telegram ID: <code>${cust.telegram_user_id || cust.telegramId || 'Mavjud emas'}</code>\n   └ Buyurtmalar: ${ordersCount} ta\n`;
      });

      await botService.sendMessage({
        chat_id: chatId,
        text: textMsg,
        parse_mode: 'HTML',
      });
      return true;
    }

    // 7. ⚙️ Sozlamalar
    if (cleanText === '⚙️ Sozlamalar') {
      const deliveryConfig = db.getDeliveryConfig();
      const configText = `⚙️ <b>SAHAR.UZ Tizim Sozlamalari</b>

• Minimal buyurtma: <b>${deliveryConfig.minOrderAmount.toLocaleString()} so‘m</b>
• Standart yetkazish narxi: <b>${deliveryConfig.standardDeliveryFee.toLocaleString()} so‘m</b>
• Bepul yetkazish chegarasi: <b>${deliveryConfig.freeDeliveryThreshold.toLocaleString()} so‘m</b>
• Tezkor yetkazish (30 min): <b>${deliveryConfig.expressDeliveryFee.toLocaleString()} so‘m</b>

🤖 <b>Telegram Bot:</b> @saharUz_bot
🔐 <b>Admin IDlar soni:</b> ${this.getAdminIds().length} ta`;

      await botService.sendMessage({
        chat_id: chatId,
        text: configText,
        parse_mode: 'HTML',
      });
      return true;
    }

    // 8. 🛒 Asosiy do‘konga qaytish
    if (cleanText === '🛒 Asosiy do‘konga qaytish') {
      await botService.sendMessage({
        chat_id: chatId,
        text: `🛒 SAHAR.UZ mijoz menyusiga o‘tildi.`,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard('uz'),
      });
      return true;
    }

    return false;
  }

  /**
   * Handle admin callback queries (e.g. clicking ✅ Qabul qilish, 👨🍳 Tayyorlanmoqda, etc.)
   */
  public async handleAdminCallback(
    chatId: number | string,
    messageId: number | undefined,
    callbackData: string,
    adminUserId: number | string,
    queryId: string
  ): Promise<boolean> {
    if (!this.isAdmin(adminUserId)) {
      await botService.answerCallbackQuery(
        queryId,
        '⛔️ Bu amalni bajarish uchun admin ruxsati kerak!',
        true
      );
      return true;
    }

    // 0. Accounting callbacks
    if (callbackData.startsWith('acc_')) {
      return await accountingBotService.handleAccountingCallback(
        chatId,
        messageId,
        callbackData,
        adminUserId,
        queryId
      );
    }

    // Pattern: admin_status_<STATUS>_<ORDER_ID>
    if (callbackData.startsWith('admin_status_')) {
      const parts = callbackData.replace('admin_status_', '').split('_');
      const newStatus = parts[0] as OrderStatus;
      const orderId = parts.slice(1).join('_');

      const existingOrder = db.getOrderById(orderId);
      if (!existingOrder) {
        await botService.answerCallbackQuery(queryId, 'Buyurtma topilmadi!', true);
        return true;
      }

      // Update in database with status history
      const updatedOrder = db.updateOrderStatus(
        existingOrder.id,
        newStatus,
        `Admin (@${adminUserId}) tomonidan o‘zgartirildi`,
        `Изменено администратором (@${adminUserId})`
      );

      if (updatedOrder) {
        // Send notification to customer via Telegram with idempotency
        const transitionId = updatedOrder.status_history?.slice(-1)[0]?.id;
        await notificationService.notifyCustomerOrderStatus(updatedOrder, newStatus, { transitionId });

        // Acknowledge callback query
        await botService.answerCallbackQuery(
          queryId,
          `✅ Holat "${newStatus}" ga o‘zgartirildi!`,
          false
        );

        // Update the admin message in Telegram to show the new status
        if (messageId) {
          const orderNum = updatedOrder.order_number || updatedOrder.orderNumber || updatedOrder.id;
          const totalStr = (updatedOrder.total || 0).toLocaleString();
          const customerName = updatedOrder.customer?.name || updatedOrder.customerName || 'Mijoz';
          const customerPhone = updatedOrder.customer?.phone || updatedOrder.customerPhone || '';
          const updatedTime = formatTashkentDateTime(new Date(), { timeOnly: true });

          const updatedText = `📦 <b>BUYURTMA #${orderNum}</b>

👤 <b>Mijoz:</b> ${customerName} (${customerPhone})
💰 <b>Summa:</b> ${totalStr} so‘m
📍 <b>Yangi holat:</b> <b>${newStatus}</b>
🕒 <b>Yangilandi:</b> ${updatedTime} (Admin: <code>${adminUserId}</code>)`;

          const newKeyboard = keyboardService.getAdminOrderActionsKeyboard(
            updatedOrder.id,
            updatedOrder.status
          );

          await botService.editMessageText({
            chat_id: chatId,
            message_id: messageId,
            text: updatedText,
            parse_mode: 'HTML',
            reply_markup: newKeyboard,
          });
        }
      }
      return true;
    }

    // Pattern: admin_order_view_<ORDER_ID>
    if (callbackData.startsWith('admin_order_view_')) {
      const orderId = callbackData.replace('admin_order_view_', '');
      const order = db.getOrderById(orderId);

      if (!order) {
        await botService.answerCallbackQuery(queryId, 'Buyurtma topilmadi!', true);
        return true;
      }

      const orderNum = order.order_number || order.orderNumber || order.id;
      const customerName = order.customer?.name || order.customerName || 'Mijoz';
      const customerPhone = order.customer?.phone || order.customerPhone || '';
      const addr = order.delivery_address || order.deliveryAddress;
      const addressStr = addr
        ? `${addr.city || 'Toshkent'}, ${addr.street} ${addr.house}${
            addr.apartment ? `, kv. ${addr.apartment}` : ''
          }${addr.landmark ? ` (${addr.landmark})` : ''}`
        : 'Toshkent shahri';

      const itemsText = (order.items || [])
        .map((it) => {
          const name = it.product_name_snapshot || it.nameUz || 'Mahsulot';
          const qty = it.quantity;
          const unit = it.unit_snapshot || it.unit || 'dona';
          const price = (it.price_snapshot || it.price || 0).toLocaleString();
          const subtotal = (it.subtotal || it.total || 0).toLocaleString();
          return `• <b>${name}</b>: ${qty} ${unit} × ${price} = <b>${subtotal} so‘m</b>`;
        })
        .join('\n');

      const historyText = (order.status_history || order.statusHistory || [])
        .map((h) => {
          const time = formatTashkentDateTime(h.created_at || h.timestamp || '', { timeOnly: true });
          return `⏱ [${time}] <b>${h.status}</b>: <i>${h.comment || h.noteUz || ''}</i>`;
        })
        .join('\n');

      const orderEtaMin = (order as any).estimated_delivery_minutes || (order as any).delivery_duration_minutes;
      const orderDistKm = (order as any).distance_km ?? (order as any).delivery_distance_km;
      const orderDistStr = typeof orderDistKm === 'number' && orderDistKm >= 0 ? (orderDistKm < 0.05 ? 'Do‘kon yonida' : `${orderDistKm} km`) : '';
      const orderEtaStr = (order as any).delivery_duration_text || (orderEtaMin ? `~${orderEtaMin} min` : (order.delivery_method === 'express_30min' ? '15–20 min' : '~20–30 min'));
      const fullDeliveryType = order.delivery_method === 'express_30min'
        ? `⚡️ Tezkor (${orderEtaStr}${orderDistStr ? `, ${orderDistStr}` : ''})`
        : `🛵 Standart (${orderEtaStr}${orderDistStr ? `, ${orderDistStr}` : ''})`;

      const fullDetails = `📑 <b>BUYURTMA TAFSILOTLARI #${orderNum}</b>

👤 <b>Mijoz:</b> ${customerName}
📞 <b>Telefon:</b> <code>${customerPhone}</code>
📍 <b>Manzil:</b> ${addressStr}
🚚 <b>Yetkazish turi:</b> ${fullDeliveryType}
💵 <b>To‘lov:</b> Yetkazib berilganda (${order.paymentStatus || 'pending'})
📍 <b>Joriy holat:</b> <b>${order.status}</b>

📦 <b>Tarkib:</b>
${itemsText}

💰 <b>Mahsulotlar:</b> ${(order.subtotal || 0).toLocaleString()} so‘m
🛵 <b>Yetkazish:</b> ${(order.delivery_fee ?? order.deliveryFee ?? 0).toLocaleString()} so‘m
💎 <b>Jami:</b> <b>${(order.total || 0).toLocaleString()} so‘m</b>

📜 <b>Holatlar tarixi:</b>
${historyText || '<i>Tarix yozuvi mavjud emas</i>'}`;

      await botService.sendMessage({
        chat_id: chatId,
        text: fullDetails,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getAdminOrderActionsKeyboard(order.id, order.status),
      });

      await botService.answerCallbackQuery(queryId);
      return true;
    }

    // Pattern: admin_order_refresh_<ORDER_ID>
    if (callbackData.startsWith('admin_order_refresh_')) {
      const orderId = callbackData.replace('admin_order_refresh_', '');
      const order = db.getOrderById(orderId);

      if (!order) {
        await botService.answerCallbackQuery(queryId, 'Buyurtma topilmadi!', true);
        return true;
      }

      await botService.answerCallbackQuery(queryId, '🔄 Yangilandi', false);

      if (messageId) {
        const orderNum = order.order_number || order.orderNumber || order.id;
        const totalStr = (order.total || 0).toLocaleString();
        const customerName = order.customer?.name || order.customerName || 'Mijoz';
        const customerPhone = order.customer?.phone || order.customerPhone || '';
        const updatedTime = formatTashkentDateTime(new Date(), { timeOnly: true });

        const updatedText = `📦 <b>BUYURTMA #${orderNum}</b>

👤 <b>Mijoz:</b> ${customerName} (${customerPhone})
💰 <b>Summa:</b> ${totalStr} so‘m
📍 <b>Joriy holat:</b> <b>${order.status}</b>
🕒 <b>Oxirgi yangilanish:</b> ${updatedTime}`;

        const newKeyboard = keyboardService.getAdminOrderActionsKeyboard(
          order.id,
          order.status
        );

        await botService.editMessageText({
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          parse_mode: 'HTML',
          reply_markup: newKeyboard,
        });
      }
      return true;
    }

    // Pattern: admin_alert_ack_<PRODUCT_ID>
    if (callbackData.startsWith('admin_alert_ack_')) {
      const productId = callbackData.replace('admin_alert_ack_', '');
      const product = db.getProductById(productId);
      const alerts = db.getInventoryAlerts().filter(
        (a) => a.product_id === productId && a.status === 'ACTIVE'
      );

      alerts.forEach((alt) => {
        db.updateInventoryAlert(alt.id, {
          status: 'ACKNOWLEDGED',
          is_read: true,
          acknowledged_by: `Telegram Admin (@${adminUserId})`,
          acknowledged_at: new Date().toISOString(),
        });
      });

      await botService.answerCallbackQuery(
        queryId,
        `✅ ${product?.name_uz || 'Mahsulot'} ogohlantirishi ko‘rib chiqildi deb belgilandi!`,
        false
      );
      return true;
    }

    return false;
  }
}


export const adminBotService = new AdminBotService();
