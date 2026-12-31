/**
 * SAHAR.UZ Telegram Webhook & Update Processing Service
 * Handles incoming bot messages, commands, and callback queries
 * Target Bot: @saharUz_bot
 * Slogan: "Sahardan arzon narxlar!"
 */

import {bridgeDay,bridgeAlerts} from '../server/saharAdminBridge';
import { db } from '../services/database';
import { adminReports } from './adminReports';
import { createDirector } from './director';
import { searchEngine } from '../services/searchEngine';
import { TelegramUpdate, TelegramUser } from './types';
import { botService } from './botService';
import { keyboardService } from './keyboardService';
import { adminBotService } from './adminBotService';
import { accountingBotService } from './accountingBotService';
import { cashbackService } from '../services/cashbackService';
import { formatTashkentDateTime } from '../utils/tashkentDate';
import { jarvisTelegramBridge } from '../server/jarvisTelegramBridge';

export const director = createDirector(process.env, date => ({
  ...db.getPosDashboardReport({date}),
  bridge:bridgeDay(date),
  books:{closings:db.getDailyClosings(), registers:db.getCashRegisterReports(), entries:db.getAccountingTransactions()}
}),
  id => adminBotService.isAdmin(id), fetch, Date.now, adminReports(process.env), () => [...db.getAppNotifications(),...bridgeAlerts()]);

export class TelegramWebhookService {
  /**
   * Syncs Telegram user data with the SAHAR.UZ Database Customer entity
   */
  public syncCustomer(telegramUser: TelegramUser, preferredLang?: 'uz' | 'ru') {
    const existing = db.getCustomerByTelegramId(String(telegramUser.id));

    const fullName = [telegramUser.first_name, telegramUser.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() || 'Telegram Foydalanuvchisi';

    const lang = preferredLang || (telegramUser.language_code?.startsWith('ru') ? 'ru' : 'uz');

    if (existing) {
      const qrToken = existing.qr_token || (existing as any).qrToken || db.getOrCreateCustomerQrToken(existing.id);
      return db.insertOrUpdateCustomer({
        id: existing.id,
        telegram_user_id: String(telegramUser.id),
        username: telegramUser.username || existing.username,
        name: existing.name || fullName,
        language: preferredLang || existing.language || lang,
        qr_token: qrToken,
        qrToken: qrToken,
        registration_status: existing.registration_status || (existing as any).registrationStatus || 'BASIC_REGISTERED',
        is_active: true,
      });
    }

    // New customer instant registration via Telegram /start or interaction
    const newCust = db.insertOrUpdateCustomer({
      telegram_user_id: String(telegramUser.id),
      username: telegramUser.username,
      name: fullName,
      phone: '',
      language: lang,
      registration_status: 'BASIC_REGISTERED',
      is_active: true,
    });

    if (!newCust.qr_token) {
      newCust.qr_token = db.getOrCreateCustomerQrToken(newCust.id);
      newCust.qrToken = newCust.qr_token;
    }

    return newCust;
  }

  /**
   * Main Dispatcher for incoming Telegram webhook updates
   */
  public async processUpdate(update: TelegramUpdate, trustedTelegram = false): Promise<{ success: boolean; handled: boolean }> {
    try {
      // 1. Process Callback Queries (Inline Button clicks)
      if (update.callback_query) {
        return await this.handleCallbackQuery(update.callback_query);
      }

      // 2. Process Incoming Messages
      if (update.message) {
        const msg = update.message;
        const owner = (process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();
        if (trustedTelegram && /^(?:\/ai|\/muammo|\/direktor)$/i.test(msg.text?.trim() || '') &&
            msg.chat.type === 'private' && msg.from && !msg.from.is_bot && owner && String(msg.from.id) === owner &&
            String(msg.chat.id) === owner && adminBotService.isAdmin(owner) &&
            (process.env.SAHAR_DIRECTOR !== 'yes' || process.env.SAHAR_OWNER_ID?.trim() !== owner)) {
          await botService.sendMessage({chat_id:msg.chat.id,
            text:'SAHAR AI ulanmagan. Serverda SAHAR_DIRECTOR=yes va SAHAR_OWNER_ID ni SUPER_ADMIN_ID bilan bir xil qilib sozlang. So‘ng serverni qayta ishga tushiring.'});
          return {success:true,handled:true};
        }
        if (trustedTelegram && await director.handle(update.message)) return {success: true, handled: true};
        return await this.handleMessage(update.message);
      }

      return { success: true, handled: false };
    } catch (err) {
      console.error('[SAHAR.UZ Telegram Webhook] Error processing update:', err);
      return { success: false, handled: false };
    }
  }

  /**
   * Message Handler
   */
  private async handleMessage(message: NonNullable<TelegramUpdate['message']>) {
    const chatId = message.chat.id;
    const text = message.text?.trim() || '';
    const fromUser = message.from;

    if (!fromUser) return { success: true, handled: false };

    // Handle Telegram Mini App web_app_data event (when user submits order via WebApp)
    if (message.web_app_data) {
      return await this.handleWebAppData(chatId, fromUser, message.web_app_data);
    }

    // Handle Admin Voice Message via JARVIS Personal AI
    if ((message as any).voice || (message as any).audio) {
      if (adminBotService.isAdmin(fromUser.id, fromUser.username)) {
        const fileId = (message as any).voice?.file_id || (message as any).audio?.file_id;
        if (fileId) {
          const handled = await jarvisTelegramBridge.handleTelegramMessage(chatId, fromUser, { voiceFileId: fileId });
          if (handled) return { success: true, handled: true };
        }
      }
    }

    // Handle /jarvis command or direct JARVIS executive talk
    if (adminBotService.isAdmin(fromUser.id, fromUser.username)) {
      const lowerText = text.toLowerCase();
      if (
        text.startsWith('/jarvis') ||
        text.includes('?') ||
        lowerText.includes('savdo') ||
        lowerText.includes('kassa') ||
        lowerText.includes('tushum') ||
        lowerText.includes('xarajat') ||
        lowerText.includes('qoldiq') ||
        lowerText.includes('narx') ||
        lowerText.includes('maqsad') ||
        lowerText.includes('foyda') ||
        lowerText.includes('tovar') ||
        lowerText.includes('admin') ||
        lowerText.includes('ombor') ||
        lowerText.includes('farq') ||
        lowerText.includes('tavsiya') ||
        lowerText.includes('bestseller')
      ) {
        const handled = await jarvisTelegramBridge.handleTelegramMessage(chatId, fromUser, { text });
        if (handled) return { success: true, handled: true };
      }
    }

    // Sync Telegram user in database before any early-return branch (role is preserved)
    const customer = this.syncCustomer(fromUser);
    const lang = customer.language || 'uz';

    // Check if this is an Admin Command, Accounting interaction, or Admin interaction
    if (
      text.startsWith('/admin') ||
      text.startsWith('/hisob') ||
      text.startsWith('/kassa') ||
      text.startsWith('/savdo') ||
      text.startsWith('/prixod') ||
      text.startsWith('/xarajat') ||
      text.startsWith('/zreport') ||
      text.startsWith('/qarz') ||
      text.startsWith('/test') ||
      text.startsWith('/nakladnoy') ||
      text.startsWith('/ombor') ||
      text.startsWith('/click') ||
      text.startsWith('/terminal') ||
      text.startsWith('/foyda') ||
      text === '📊 Statistika' ||
      text === '📦 Buyurtmalar' ||
      text === '💰 Hisob-kitob' ||
      text === '📊 Kunlik savdo' ||
      text === '➕ Tovar kirimi' ||
      text === '➕ Tovar kirimi (Prixod)' ||
      text === '📦 Ombor' ||
      text === '💵 Kassa' ||
      text === '💵 Kassa holati' ||
      text === '📱 Click' ||
      text === '📱 Click hisobi' ||
      text === '💳 Terminal' ||
      text === '💳 Terminal hisobi' ||
      text === '🏢 Firmalar' ||
      text === '🏢 Firmalarga to‘lov' ||
      text === '👥 Mijoz qarzlari' ||
      text === '💸 Xarajatlar' ||
      text === '💸 Xarajat kiritish' ||
      text === '📈 Foyda' ||
      text === '📈 Moliyaviy hisobot' ||
      text === '📊 Hisobotlar' ||
      text === '📜 Operatsiyalar tarixi' ||
      text === '📜 Audit & Tranzaksiyalar' ||
      text === '🔒 Kunni yopish (Z-Otchyot)' ||
      text === '🧪 8 ta Buxgalteriya Testi' ||
      text === '🧪 Buxgalteriya Testlari' ||
      text === '🔙 Asosiy admin menyu' ||
      text === '🛍 Mahsulotlar' ||
      text === '📂 Kategoriyalar' ||
      text === '👥 Mijozlar' ||
      text === '⚙️ Sozlamalar' ||
      text === '🛒 Asosiy do‘konga qaytish' ||
      accountingBotService.getState(fromUser.id) !== undefined
    ) {
      if (adminBotService.isAdmin(fromUser.id, fromUser.username)) {
        await adminBotService.handleAdminMessage(chatId, text, fromUser.id, fromUser.username);
        return { success: true, handled: true };
      }
    }

    // Handle Courier GPS Location from Telegram (Live Location or Location pin)
    if (message.location) {
      const activeCouriers = db.getCouriers();
      const courier = activeCouriers.find(
        (c) =>
          (c.telegramId && String(c.telegramId) === String(fromUser.id)) ||
          (c.telegramUsername && fromUser.username && c.telegramUsername.toLowerCase() === fromUser.username.toLowerCase())
      );

      if (courier) {
        db.updateCourierPosition(
          courier.id,
          message.location.latitude,
          message.location.longitude
        );

        await botService.sendMessage({
          chat_id: chatId,
          text: `🛵 <b>GPS koordinatalar qabul qilindi!</b>\n\n` +
            `📍 Kenglik: <code>${message.location.latitude}</code>\n` +
            `📍 Uzunlik: <code>${message.location.longitude}</code>\n` +
            `⏰ Yangilandi: <code>${formatTashkentDateTime(new Date().toISOString())}</code>\n\n` +
            `<i>Admin va mijozlar xaritasida jonli translatsiya qilinmoqda.</i>`,
          parse_mode: 'HTML',
        });
        return { success: true, handled: true };
      }
    }

    // Handle Courier Telegram Command: /kuryer, /courier
    if (text === '/kuryer' || text === '/courier' || text === '🛵 Kuryer') {
      const activeCouriers = db.getCouriers();
      const courier = activeCouriers.find(
        (c) =>
          (c.telegramId && String(c.telegramId) === String(fromUser.id)) ||
          (c.telegramUsername && fromUser.username && c.telegramUsername.toLowerCase() === fromUser.username.toLowerCase())
      );

      const webAppUrl = keyboardService.getEffectiveWebAppUrl().replace(/\/$/, '');
      const courierAppUrl = `${webAppUrl}?startapp=courier`;

      const courierMsg = `🛵 <b>SAHAR.UZ Kuryer Tizimi</b>\n\n` +
        (courier
          ? `Salom, <b>${courier.fullName}</b>! Siz tizimda ro‘yxatdan o‘tgan kuryersiz.\n` +
            `Holatingiz: <b>${courier.status === 'busy' ? 'Yo‘lda (Band)' : 'Faol'}</b>\n\n` +
            `Biriktirilgan buyurtmalarni boshqarish, xaritada marshrutni ko‘rish va GPS kuzatuvni faollashtirish uchun quyidagi tugmani bosing:`
          : `Assalomu alaykum! Siz hali tizimda kuryer sifatida belgilanmagansiz. Administratorga murojaat qiling yoki pastdagi tugma orqali kuryer portalini oching:`);

      await botService.sendMessage({
        chat_id: chatId,
        text: courierMsg,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '🛵 Kuryer Portalini ochish',
                web_app: { url: courierAppUrl },
              },
            ],
          ],
        },
      });
      return { success: true, handled: true };
    }

    // Handle Contact message (Phone Number registration via Request Contact button)
    if (message.contact) {
      let rawPhone = message.contact.phone_number || '';
      if (!rawPhone.startsWith('+')) {
        rawPhone = '+' + rawPhone;
      }

      const updatedName = [message.contact.first_name, message.contact.last_name].filter(Boolean).join(' ') || customer.name;
      db.insertOrUpdateCustomer({
        id: customer.id,
        telegram_user_id: String(fromUser.id),
        name: updatedName,
        phone: rawPhone,
        username: fromUser.username || customer.username,
        registration_status: 'FULLY_REGISTERED',
        is_active: true,
      });

      const confirmedMsgUz = `✅ <b>Rahmat, ${fromUser.first_name}!</b>
Telefon raqamingiz muvaffaqiyatli saqlandi: <code>${rawPhone}</code>

Endi siz SAHAR.UZ orqali xarid qilishingiz mumkin. Quyidagi <b>"🛍 Buyurtma berish"</b> tugmasini bosing:`;

      const confirmedMsgRu = `✅ <b>Спасибо, ${fromUser.first_name}!</b>
Ваш номер телефона успешно сохранен: <code>${rawPhone}</code>

Теперь вы можете совершать покупки в SAHAR.UZ. Нажмите <b>"🛍 Сделать заказ"</b>:`;

      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? confirmedMsgRu : confirmedMsgUz,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard(lang),
      });

      return { success: true, handled: true };
    }

    // 1. /start command
    if (text.startsWith('/start')) {
      const userName = fromUser.first_name || customer.name || 'Mijoz';

      const welcomeTextUz = `🛒 <b>SAHAR.UZ</b>
• <i>Sahardan arzon narxlar!</i>

Assalomu alaykum, <b>${userName}</b>! 💜

🎉 <b>Siz SAHAR.UZ mijozlar tizimida muvaffaqiyatli ro‘yxatdan o‘tdingiz!</b>
💳 <b>Shaxsiy QR bonus-kartangiz:</b> faollashtirildi. Do‘konlarimizda xarid qilayotganda kassirga profilingizdagi QR kodni ko‘rsatib, har bir xariddan keshbek to‘plang!

⚡ <b>Bizning afzalliklarimiz:</b>
• Sahardan arzon narxlar
• 15–30 daqiqada tezkor yetkazib berish
• Kassa va onlayn xaridlarda keshbek tizimi
• To‘lovni eshik oldida naqd yoki karta orqali amalga oshirish

Katalog va QR kartangizni ko‘rish uchun quyidagi tugmani bosing 👇`;

      const welcomeTextRu = `🛒 <b>SAHAR.UZ</b>
• <i>Sahardan arzon narxlar!</i>

Здравствуйте, <b>${userName}</b>! 💜

🎉 <b>Вы успешно зарегистрированы в системе SAHAR.UZ!</b>
💳 <b>Ваша личная QR бонус-карта:</b> активирована. Показывайте QR-код кассиру в магазинах и накапливайте кешбэк с каждой покупки!

⚡ <b>Наши преимущества:</b>
• Sahardan arzon narxlar
• 15–30 daqiqada tezkor yetkazib berish
• Кешбэк-система на кассе и онлайн
• Оплата при получении наличными или картой

Нажмите кнопку ниже, чтобы открыть каталог и карту лояльности 👇`;

      const welcomeMsg = lang === 'ru' ? welcomeTextRu : welcomeTextUz;
      const mainKeyboard = keyboardService.getMainKeyboard(lang);

      // Reset any stale per-chat menu button override so this chat tracks the live global default WebApp URL
      botService.setChatMenuButton(chatId, undefined).catch(() => {});

      // Send single message with persistent bottom reply keyboard (NO INLINE KEYBOARD)
      await botService.sendMessage({
        chat_id: chatId,
        text: welcomeMsg,
        parse_mode: 'HTML',
        reply_markup: mainKeyboard,
      });

      return { success: true, handled: true };
    }

    // 2. Language switch triggers via Reply Keyboard or commands
    if (
      text === '🇺🇿 O‘zbekcha' ||
      text === '/uz' ||
      (text.includes('O‘zbekcha') && !text.includes('Русский'))
    ) {
      this.syncCustomer(fromUser, 'uz');
      const confirmMsg = `✅ Xizmat ko‘rsatish tili <b>🇺🇿 O‘zbekcha</b>ga o‘zgartirildi.`;
      await botService.sendMessage({
        chat_id: chatId,
        text: confirmMsg,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard('uz'),
      });
      return { success: true, handled: true };
    }

    if (
      text === '🇷🇺 Русский' ||
      text === '/ru' ||
      (text.includes('Русский') && !text.includes('O‘zbekcha'))
    ) {
      this.syncCustomer(fromUser, 'ru');
      const confirmMsg = `✅ Язык обслуживания успешно изменен на <b>🇷🇺 Русский</b>.`;
      await botService.sendMessage({
        chat_id: chatId,
        text: confirmMsg,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard('ru'),
      });
      return { success: true, handled: true };
    }

    if (text === '/lang') {
      const langPrompt =
        lang === 'ru'
          ? '🌐 Выберите язык обслуживания:'
          : '🌐 Xizmat ko‘rsatish tilini tanlang:';

      await botService.sendMessage({
        chat_id: chatId,
        text: langPrompt,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard(lang),
      });
      return { success: true, handled: true };
    }

    // 3. 📦 Buyurtmalarim / Мои заказы
    if (text === '📦 Buyurtmalarim' || text === '📦 Мои заказы' || text === '/orders') {
      const orders = db.getOrdersByCustomer(customer.id, String(fromUser.id));

      if (orders.length === 0) {
        const noOrdersMsg =
          lang === 'ru'
            ? `📦 У вас пока нет оформленных заказов.\n\nНажмите <b>"🛍 Сделать заказ"</b>, чтобы выбрать свежие продукты по выгодным ценам!`
            : `📦 Sizda hozircha buyurtmalar mavjud emas.\n\nBirinchi buyurtmangizni berish uchun <b>"🛍 Buyurtma berish"</b> tugmasini bosing!`;

        await botService.sendMessage({
          chat_id: chatId,
          text: noOrdersMsg,
          parse_mode: 'HTML',
          reply_markup: keyboardService.getMainKeyboard(lang),
        });
        return { success: true, handled: true };
      }

      const headerText =
        lang === 'ru'
          ? `📦 <b>Ваши последние заказы (${orders.length} шт):</b>`
          : `📦 <b>Sizning oxirgi buyurtmalaringiz (${orders.length} ta):</b>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: headerText,
        parse_mode: 'HTML',
      });

      // Show recent 5 orders
      for (const ord of orders.slice(0, 5)) {
        const orderNum = ord.order_number || ord.orderNumber || ord.id;
        const total = (ord.total || 0).toLocaleString();
        const dateStr = formatTashkentDateTime(ord.created_at || ord.createdAt || '');

        const statusEmoji = this.getStatusEmoji(ord.status);

        const cardText =
          lang === 'ru'
            ? `📦 <b>Заказ #${orderNum}</b>
📅 <b>Дата:</b> ${dateStr}
💰 <b>Сумма:</b> ${total} сум
📍 <b>Статус:</b> ${statusEmoji} <b>${ord.status}</b>`
            : `📦 <b>Buyurtma #${orderNum}</b>
📅 <b>Sana:</b> ${dateStr}
💰 <b>Summa:</b> ${total} so‘m
📍 <b>Holat:</b> ${statusEmoji} <b>${ord.status}</b>`;

        const keyboard = keyboardService.getOrderCardInlineKeyboard(ord.id, lang);

        await botService.sendMessage({
          chat_id: chatId,
          text: cardText,
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });
      }

      return { success: true, handled: true };
    }

    // 4. ❤️ Sevimlilar / Избранное
    if (text === '❤️ Sevimlilar' || text === '❤️ Избранное') {
      const favIds = db.getFavorites(customer.id);
      const favProducts = favIds
        .map((pid) => db.getProductById(pid))
        .filter(Boolean);

      if (favProducts.length === 0) {
        const emptyMsg =
          lang === 'ru'
            ? `❤️ Список избранных товаров пуст.\n\nНажмите сердечко на товарах в каталоге, чтобы быстро находить их здесь!`
            : `❤️ Sevimli mahsulotlar ro‘yxati bo‘sh.\n\nKatalogdagi mahsulotlarni yurakcha belgisini bosib, bu yerga saqlab qo‘yishingiz mumkin!`;

        await botService.sendMessage({
          chat_id: chatId,
          text: emptyMsg,
          parse_mode: 'HTML',
        });
        return { success: true, handled: true };
      }

      let favText =
        lang === 'ru'
          ? `❤️ <b>Ваши избранные товары (${favProducts.length} шт):</b>\n\n`
          : `❤️ <b>Sevimli mahsulotlaringiz (${favProducts.length} ta):</b>\n\n`;

      favProducts.forEach((p, idx) => {
        const name = lang === 'ru' ? p!.name_ru || p!.nameRu : p!.name_uz || p!.nameUz;
        const price = (p!.price || 0).toLocaleString();
        favText += `${idx + 1}. <b>${name}</b> — <i>${price} ${lang === 'ru' ? 'сум' : 'so‘m'}</i>\n`;
      });

      favText += `\n🛒 <i>Mahsulotlarni savatchaga qo‘shish uchun "🛍 Buyurtma berish" tugmasini bosing.</i>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: favText,
        parse_mode: 'HTML',
      });
      return { success: true, handled: true };
    }

    // 5. 👤 Profil / Профиль (Telegram bot ichida ma'lumotlarni ko'rsatadi, Mini App ochmaydi)
    if (
      text === '👤 Profil' ||
      text === '👤 Профиль' ||
      text === 'Profil' ||
      text === 'Профиль' ||
      text === '/profile'
    ) {
      const addresses = db.getAddressesByCustomer(customer.id);
      const orders = db.getOrdersByCustomer(customer.id);
      const cashbackBal = db.getCashbackBalance(customer.id);
      const tier = (customer as any)?.loyaltyTier || (cashbackBal > 20000 ? 'GOLD' : cashbackBal > 5000 ? 'SILVER' : 'BRONZE');

      const profileTextUz = `👤 <b>Mening profilim</b>

• <b>Ism:</b> ${customer.name || fromUser.first_name}
• <b>Telegram:</b> ${fromUser.username ? '@' + fromUser.username : '<i>mavjud emas</i>'}
• <b>Telegram ID:</b> <code>${fromUser.id}</code>
• <b>Telefon:</b> ${customer.phone || '<i>Kiritilmagan</i>'}
• <b>Tanlangan til:</b> ${lang === 'ru' ? '🇷🇺 Русский' : '🇺🇿 O‘zbekcha'}
• <b>💰 Keshbek balansi:</b> <b>${cashbackBal.toLocaleString()} so‘m</b> (${tier})
• <b>Saqlangan manzillar:</b> ${addresses.length} ta
• <b>Bajarilgan buyurtmalar:</b> ${orders.length} ta

🎁 <i>Do‘konda kassada xarid qilganda keshbek yig‘ish yoki sarflash uchun quyidagi QR kod tugmasini bosing:</i>`;

      const profileTextRu = `👤 <b>Мой профиль</b>

• <b>Имя:</b> ${customer.name || fromUser.first_name}
• <b>Telegram:</b> ${fromUser.username ? '@' + fromUser.username : '<i>не указан</i>'}
• <b>Telegram ID:</b> <code>${fromUser.id}</code>
• <b>Телефон:</b> ${customer.phone || '<i>Не указан</i>'}
• <b>Язык:</b> ${lang === 'ru' ? '🇷🇺 Русский' : '🇺🇿 O‘zbekcha'}
• <b>💰 Баланс кэшбэка:</b> <b>${cashbackBal.toLocaleString()} сум</b> (${tier})
• <b>Сохраненные адреса:</b> ${addresses.length} шт
• <b>Всего заказов:</b> ${orders.length} шт

🎁 <i>Нажмите кнопку ниже, чтобы получить QR-код для начисления или списания кэшбэка на кассе:</i>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? profileTextRu : profileTextUz,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: lang === 'ru' ? '🎁 Мой QR-код кэшбэка' : '🎁 Mening Keshbek QR kodim',
                callback_data: 'cmd_show_cashback_qr',
              },
            ],
          ],
        },
      });
      return { success: true, handled: true };
    }

    // 5.1 🎁 Keshbek / QR Code handler
    if (
      text === '/cashback' ||
      text === '/keshbek' ||
      text === '/qr' ||
      text.toLowerCase() === 'keshbek' ||
      text.toLowerCase() === 'кэшбэк'
    ) {
      return await this.sendCashbackQrCard(chatId, customer, fromUser, lang);
    }

    // 6. ☎️ Operator bilan bog‘lanish / Связаться с оператором
    if (
      text.includes('Operator') ||
      text.includes('bog‘lanish') ||
      text.includes('bog\'lanish') ||
      text.includes('boglanish') ||
      text.includes('Связаться с оператором') ||
      text.includes('оператор') ||
      text === '/support' ||
      text === '/operator'
    ) {
      const supportPhone = db.getSupportPhone();
      const cleanSupportPhone = db.getCleanSupportPhone();
      const settings = db.getSystemSettings();
      const rawHandle = (settings?.bot_username || '@saharUz_bot').trim();
      const handleWithAt = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
      const handleClean = handleWithAt.replace(/^@+/, '');

      const contactTextUz = `☎️ <b>SAHAR.UZ Qo‘llab-quvvatlash xizmati</b>

☎️ Call markaz: <a href="tel:${cleanSupportPhone}">${supportPhone}</a>
💬 Telegram qo‘llab-quvvatlash: <a href="https://t.me/${handleClean}">${handleWithAt}</a>

Savollar, takliflar yoki buyurtma holati bo‘yicha istalgan vaqtda murojaat qilishingiz mumkin.

🛒 <i>Sahardan arzon narxlar!</i>`;

      const contactTextRu = `☎️ <b>Служба поддержки SAHAR.UZ</b>

☎️ Call markaz: <a href="tel:${cleanSupportPhone}">${supportPhone}</a>
💬 Telegram поддержка: <a href="https://t.me/${handleClean}">${handleWithAt}</a>

Вы можете связаться с нами по любым вопросам, предложениям или статусу заказа.

🛒 <i>Sahardan arzon narxlar!</i>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? contactTextRu : contactTextUz,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard(lang),
      });
      return { success: true, handled: true };
    }

    // 7. 🛍️ Unified Shop & Order Flow (both "🛍 Do‘kon" and "🛍 Buyurtma berish")
    const isShopOrOrder =
      text.includes('Do‘kon') ||
      text.includes('Do\'kon') ||
      text.includes('Dokon') ||
      text.includes('Do`kon') ||
      text.includes('Buyurtma berish') ||
      text.includes('Сделать заказ') ||
      text.includes('Магазин') ||
      text.includes('Заказ') ||
      text === '/order' ||
      text === '/shop' ||
      text === '/store' ||
      text === '/dokon' ||
      text === '/buyurtma';

    if (isShopOrOrder) {
      return await this.handleShopAndOrderFlow(chatId, lang);
    }

    // 8. 🔍 Mahsulot qidiruvi (Umumiy mahsulotlar qidiruvi yoki shtrix-kod)
    const searchQuery = text.replace(/^\/(search|qidir|find)\s*/i, '').trim();
    if (searchQuery.length >= 2 && !text.startsWith('/')) {
      const searchRes = searchEngine.search({ query: searchQuery, limit: 5 });
      const effectiveUrl = keyboardService.getEffectiveWebAppUrl();

      if (searchRes.products && searchRes.products.length > 0) {
        let resultMsg =
          lang === 'ru'
            ? `🔍 <b>Результаты поиска по запросу "${searchQuery}" (${searchRes.products.length} шт):</b>\n\n`
            : `🔍 <b>"${searchQuery}" bo‘yicha topilgan mahsulotlar (${searchRes.products.length} ta):</b>\n\n`;

        searchRes.products.slice(0, 5).forEach((p, idx) => {
          const name = lang === 'ru' ? p.name_ru || p.nameRu : p.name_uz || p.nameUz;
          const price = (p.price || 0).toLocaleString();
          const unit = p.unit || 'dona';
          const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
          const status = p.is_available !== false && stock > 0 ? (lang === 'ru' ? 'В наличии' : 'Mavjud') : (lang === 'ru' ? 'Нет в наличии' : 'Tugagan');

          resultMsg += `${idx + 1}. <b>${name}</b>\n`;
          resultMsg += `   💵 <i>${price} ${lang === 'ru' ? 'сум' : 'so‘m'}</i> / 1 ${unit}\n`;
          resultMsg += `   📦 <i>${status} (${stock} ${unit})</i>\n\n`;
        });

        resultMsg +=
          lang === 'ru'
            ? `🛒 <i>Для оформления заказа откройте каталог SAHAR.UZ 👇</i>`
            : `🛒 <i>Buyurtma qilish uchun SAHAR.UZ katalogini oching 👇</i>`;

        if (effectiveUrl) {
          await botService.sendMessage({
            chat_id: chatId,
            text: resultMsg,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: lang === 'ru' ? '🛍️ Открыть в SAHAR.UZ' : '🛍️ SAHAR.UZ da ochish',
                    web_app: { url: effectiveUrl },
                  },
                ],
              ],
            },
          });
        } else {
          await botService.sendMessage({
            chat_id: chatId,
            text: resultMsg,
            parse_mode: 'HTML',
            reply_markup: keyboardService.getMainKeyboard(lang),
          });
        }

        return { success: true, handled: true };
      }
    }

    // Fallback default response
    const fallbackText =
      lang === 'ru'
        ? `🛒 SAHAR.UZ бот приветствует вас! Используйте кнопки меню ниже для управления заказами.`
        : `🛒 SAHAR.UZ xizmatiga xush kelibsiz! Quyidagi tugmalar orqali buyurtma bering yoki profilingizni boshqaring.`;

    await botService.sendMessage({
      chat_id: chatId,
      text: fallbackText,
      parse_mode: 'HTML',
      reply_markup: keyboardService.getMainKeyboard(lang),
    });

    return { success: true, handled: true };
  }

  /**
   * Unified Handler for both "🛍 Do‘kon" and "🛍 Buyurtma berish"
   * Opens or provides the direct Mini App link for shopping & ordering
   */
  public async handleShopAndOrderFlow(
    chatId: number | string,
    lang: 'uz' | 'ru' = 'uz'
  ): Promise<{ success: boolean; handled: boolean }> {
    const effectiveUrl = keyboardService.getEffectiveWebAppUrl();

    const orderPromptUz = `🛍️ <b>SAHAR.UZ do‘koniga xush kelibsiz!</b>

15–30 daqiqada tezkor yetkazib berish va sahordan arzon narxlarda xarid qilish uchun quyidagi tugmani bosing 👇`;

    const orderPromptRu = `🛍️ <b>Добро пожаловать в интернет-магазин SAHAR.UZ!</b>

Для быстрого заказа за 15–30 минут по выгодным ценам нажмите кнопку ниже 👇`;

    const btnTextUz = '🛍️ SAHAR.UZ do‘konini ochish';
    const btnTextRu = '🛍️ Открыть SAHAR.UZ';

    if (effectiveUrl) {
      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? orderPromptRu : orderPromptUz,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: lang === 'ru' ? btnTextRu : btnTextUz,
                web_app: { url: effectiveUrl },
              },
            ],
          ],
        },
      });
    } else {
      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? orderPromptRu : orderPromptUz,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard(lang),
      });
    }
    return { success: true, handled: true };
  }

  /**
   * Callback Query Handler (inline buttons)
   */
  private async handleCallbackQuery(callbackQuery: NonNullable<TelegramUpdate['callback_query']>) {
    const data = callbackQuery.data || '';
    const chatId = callbackQuery.message?.chat.id || callbackQuery.from.id;
    const messageId = callbackQuery.message?.message_id;
    const fromUser = callbackQuery.from;
    const customer = this.syncCustomer(fromUser);
    const lang = (customer.language || 'uz') as 'uz' | 'ru';

    // Check if this is an Admin or Accounting callback
    if (data.startsWith('admin_') || data.startsWith('acc_')) {
      const handled = await adminBotService.handleAdminCallback(
        chatId,
        messageId,
        data,
        fromUser.id,
        callbackQuery.id
      );
      if (handled) return { success: true, handled: true };
    }

    // Handle JARVIS Telegram quick action callbacks
    if (data.startsWith('jarvis_')) {
      if (adminBotService.isAdmin(fromUser.id, fromUser.username)) {
        let cmd = 'Bugungi savdo ko‘rsatkichlarini ber';
        if (data === 'jarvis_quick_sales') cmd = 'Bugungi savdo qancha?';
        else if (data === 'jarvis_quick_target') cmd = 'Bugungi maqsad va o‘sish qanday?';
        else if (data === 'jarvis_quick_cash') cmd = 'Kassada qancha naqd pul bor?';
        else if (data === 'jarvis_quick_stock') cmd = 'Omborda kam qolgan tovarlar';
        else if (data === 'jarvis_quick_compare') cmd = 'Kechagi savdo bilan bugungi savdo o‘rtasida qanday farq bor?';
        else if (data === 'jarvis_quick_top') cmd = 'Qaysi mahsulotlar ko‘p sotilmoqda?';
        else if (data === 'jarvis_quick_reorder') cmd = 'Qaysi tovarlarni buyurtma qilish kerak?';
        else if (data === 'jarvis_quick_advice') cmd = 'Bugun savdoni oshirish uchun nima qilamiz?';

        await jarvisTelegramBridge.handleTelegramMessage(chatId, fromUser, { text: cmd });
        return { success: true, handled: true };
      }
    }

    // 0. Unified Shop & Order Callback (handles both Do'kon and Buyurtma berish buttons)
    if (
      data === 'cmd_shop' ||
      data === 'cmd_order' ||
      data === 'btn_order' ||
      data === 'btn_shop' ||
      data === 'open_shop' ||
      data === 'open_store' ||
      data === 'order_now' ||
      data === 'buyurtma' ||
      data === 'dokon' ||
      data === 'order_create' ||
      data === 'order_new'
    ) {
      await botService.answerCallbackQuery(callbackQuery.id);
      return await this.handleShopAndOrderFlow(chatId, lang);
    }

    // 0. Operator contact callback
    if (data === 'cmd_contact_operator') {
      const supportPhone = db.getSupportPhone();
      const cleanSupportPhone = db.getCleanSupportPhone();
      const settings = db.getSystemSettings();
      const rawHandle = (settings?.bot_username || '@saharUz_bot').trim();
      const handleWithAt = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
      const handleClean = handleWithAt.replace(/^@+/, '');

      const contactTextUz = `☎️ <b>SAHAR.UZ Qo‘llab-quvvatlash xizmati</b>

☎️ Call markaz: <a href="tel:${cleanSupportPhone}">${supportPhone}</a>
💬 Telegram qo‘llab-quvvatlash: <a href="https://t.me/${handleClean}">${handleWithAt}</a>

Savollar, takliflar yoki buyurtma holati bo‘yicha istalgan vaqtda murojaat qilishingiz mumkin.

🛒 <i>Sahardan arzon narxlar!</i>`;

      const contactTextRu = `☎️ <b>Служба поддержки SAHAR.UZ</b>

☎️ Call markaz: <a href="tel:${cleanSupportPhone}">${supportPhone}</a>
💬 Telegram поддержка: <a href="https://t.me/${handleClean}">${handleWithAt}</a>

Вы можете связаться с нами по любым вопросам, предложениям или статусу заказа.

🛒 <i>Sahardan arzon narxlar!</i>`;

      await botService.answerCallbackQuery(callbackQuery.id);
      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? contactTextRu : contactTextUz,
        parse_mode: 'HTML',
      });
      return { success: true, handled: true };
    }

    // 0.05 Show Cashback QR Code callback
    if (data === 'cmd_show_cashback_qr') {
      await botService.answerCallbackQuery(callbackQuery.id);
      return await this.sendCashbackQrCard(chatId, customer, fromUser, lang);
    }

    // 0.1 Change language callback
    if (data === 'cmd_change_lang') {
      await botService.answerCallbackQuery(callbackQuery.id);
      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? '🌐 Выберите язык обслуживания:' : '🌐 Xizmat ko‘rsatish tilini tanlang:',
        parse_mode: 'HTML',
        reply_markup: keyboardService.getLanguageInlineKeyboard(),
      });
      return { success: true, handled: true };
    }

    // 1. Language switch callback: lang_set_uz or lang_set_ru
    if (data === 'lang_set_uz' || data === 'lang_set_ru') {
      const selectedLang: 'uz' | 'ru' = data === 'lang_set_ru' ? 'ru' : 'uz';
      this.syncCustomer(fromUser, selectedLang);

      const confirmText =
        selectedLang === 'ru'
          ? `✅ Язык успешно изменен на <b>Русский</b>.`
          : `✅ Xizmat ko‘rsatish tili <b>O‘zbekcha</b>ga o‘zgartirildi.`;

      await botService.answerCallbackQuery(
        callbackQuery.id,
        selectedLang === 'ru' ? 'Язык изменен' : 'Til o‘zgartirildi',
        false
      );

      await botService.sendMessage({
        chat_id: chatId,
        text: confirmText,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getMainKeyboard(selectedLang),
      });

      return { success: true, handled: true };
    }

    // 2. View Order Details: order_view_<orderId>
    if (data.startsWith('order_view_')) {
      const orderId = data.replace('order_view_', '');
      const order = db.getOrderById(orderId);

      if (!order) {
        await botService.answerCallbackQuery(
          callbackQuery.id,
          'Buyurtma topilmadi',
          true
        );
        return { success: true, handled: true };
      }

      const customer = db.getCustomerByTelegramId(String(fromUser.id));
      const lang = customer?.language || 'uz';

      const orderNum = order.order_number || order.orderNumber || order.id;
      const addr = order.delivery_address || order.deliveryAddress;
      const addressStr = addr
        ? `${addr.city || 'Toshkent'}, ${addr.street} ${addr.house}${
            addr.apartment ? `, kv. ${addr.apartment}` : ''
          }`
        : 'Toshkent shahri';

      const itemsText = (order.items || [])
        .map((it) => {
          const name =
            lang === 'ru'
              ? it.product_name_ru_snapshot || it.nameRu || 'Товар'
              : it.product_name_snapshot || it.nameUz || 'Mahsulot';
          const price = (it.price_snapshot || it.price || 0).toLocaleString();
          const subtotal = (it.subtotal || it.total || 0).toLocaleString();
          return `• <b>${name}</b>: ${it.quantity} ${it.unit_snapshot || it.unit || 'dona'} × ${price} = <b>${subtotal} so‘m</b>`;
        })
        .join('\n');

      const statusEmoji = this.getStatusEmoji(order.status);

      const whEtaMin = (order as any).estimated_delivery_minutes || (order as any).delivery_duration_minutes;
      const whDistKm = (order as any).distance_km ?? (order as any).delivery_distance_km;
      const whDistStrUz = typeof whDistKm === 'number' && whDistKm >= 0 ? (whDistKm < 0.05 ? 'Do‘kon yonida' : `${whDistKm} km`) : '';
      const whEtaStrUz = (order as any).delivery_duration_text || (whEtaMin ? `~${whEtaMin} min` : (order.delivery_method === 'express_30min' ? '15–20 min' : '~20–30 min'));
      const deliveryMethodUz = order.delivery_method === 'express_30min'
        ? `⚡️ Tezkor (${whEtaStrUz}${whDistStrUz ? `, ${whDistStrUz}` : ''})`
        : `🛵 Standart (${whEtaStrUz}${whDistStrUz ? `, ${whDistStrUz}` : ''})`;

      const whDistStrRu = typeof whDistKm === 'number' && whDistKm >= 0 ? (whDistKm < 0.05 ? 'Рядом с филиалом' : `${whDistKm} км`) : '';
      const whEtaStrRu = (order as any).delivery_duration_text || (whEtaMin ? `~${whEtaMin} мин` : (order.delivery_method === 'express_30min' ? '15–20 мин' : '~20–30 мин'));
      const deliveryMethodRu = order.delivery_method === 'express_30min'
        ? `⚡️ Экспресс (${whEtaStrRu}${whDistStrRu ? `, ${whDistStrRu}` : ''})`
        : `🛵 Стандартная (${whEtaStrRu}${whDistStrRu ? `, ${whDistStrRu}` : ''})`;

      const detailsTextUz = `📑 <b>BUYURTMA #${orderNum} TAFSILOTLARI</b>

📍 <b>Holati:</b> ${statusEmoji} <b>${order.status}</b>
🚚 <b>Yetkazish manzili:</b> ${addressStr}
🛵 <b>Yetkazish turi:</b> ${deliveryMethodUz}
💵 <b>To‘lov:</b> Yetkazib berilganda naqd / karta

📦 <b>Mahsulotlar:</b>
${itemsText}

💰 <b>Mahsulotlar summasi:</b> ${(order.subtotal || 0).toLocaleString()} so‘m
🛵 <b>Yetkazish xizmati:</b> ${(order.delivery_fee ?? order.deliveryFee ?? 0).toLocaleString()} so‘m
💎 <b>Jami to‘lov:</b> <b>${(order.total || 0).toLocaleString()} so‘m</b>`;

      const detailsTextRu = `📑 <b>ДЕТАЛИ ЗАКАЗА #${orderNum}</b>

📍 <b>Статус:</b> ${statusEmoji} <b>${order.status}</b>
🚚 <b>Адрес доставки:</b> ${addressStr}
🛵 <b>Способ доставки:</b> ${deliveryMethodRu}
💵 <b>Оплата:</b> При получении наличными / картой

📦 <b>Товары:</b>
${itemsText}

💰 <b>Сумма товаров:</b> ${(order.subtotal || 0).toLocaleString()} сум
🛵 <b>Стоимость доставки:</b> ${(order.delivery_fee ?? order.deliveryFee ?? 0).toLocaleString()} сум
💎 <b>Итого к оплате:</b> <b>${(order.total || 0).toLocaleString()} сум</b>`;

      await botService.sendMessage({
        chat_id: chatId,
        text: lang === 'ru' ? detailsTextRu : detailsTextUz,
        parse_mode: 'HTML',
        reply_markup: keyboardService.getOrderCardInlineKeyboard(order.id, lang),
      });

      await botService.answerCallbackQuery(callbackQuery.id);
      return { success: true, handled: true };
    }

    await botService.answerCallbackQuery(callbackQuery.id);
    return { success: true, handled: false };
  }

  /**
   * Generates and sends customer's official SAHAR.UZ loyalty QR code card
   */
  public async sendCashbackQrCard(
    chatId: number | string,
    customer: any,
    fromUser: TelegramUser,
    lang: 'uz' | 'ru' = 'uz'
  ): Promise<{ success: boolean; handled: boolean }> {
    const balance = db.getCashbackBalance(customer.id);
    const tier = (customer as any)?.loyaltyTier || (balance > 20000 ? 'GOLD' : balance > 5000 ? 'SILVER' : 'BRONZE');
    const qrPayload = cashbackService.generateQrPayload(customer.id);
    const shortCode = customer.id.replace('cust-', '').toUpperCase();

    // High-resolution QR code image for Telegram mobile screen
    const qrImgUrl = `https://quickchart.io/qr?text=${encodeURIComponent(qrPayload)}&size=300&ecLevel=H`;

    const captionUz = `🎁 <b>SAHAR.UZ Keshbek Kartangiz</b>

👤 <b>Mijoz:</b> ${customer.name || fromUser.first_name}
🆔 <b>Mijoz kodi:</b> <code>${shortCode}</code>
💰 <b>Keshbek balansi:</b> <b>${balance.toLocaleString()} so‘m</b>
🎖 <b>Daraja:</b> <b>${tier}</b> (xaridlardan 1%–3% keshbek)

🏪 <b>Qanday ishlatiladi?</b>
1. SAHAR.UZ do‘konimizga tashrif buyuring.
2. Kassada to‘lov qilishdan oldin ushbu QR kodni kassirga ko‘rsating.
3. Xaridingizdan keshbek yig‘ing yoki mavjud balansingizdan chegirib to‘lang!

🛒 <i>Online va Offline bitta umumiy keshbek hamyoni!</i>`;

    const captionRu = `🎁 <b>Ваша карта кэшбэка SAHAR.UZ</b>

👤 <b>Клиент:</b> ${customer.name || fromUser.first_name}
🆔 <b>Код клиента:</b> <code>${shortCode}</code>
💰 <b>Баланс кэшбэка:</b> <b>${balance.toLocaleString()} сум</b>
🎖 <b>Уровень:</b> <b>${tier}</b> (кэшбэк 1%–3% от покупок)

🏪 <b>Как использовать?</b>
1. Приходите в магазин SAHAR.UZ.
2. Покажите этот QR-код кассиру перед оплатой.
3. Копите кэшбэк или оплачивайте покупки накопленными баллами!

🛒 <i>Единый кошелек кэшбэка Онлайн и Оффлайн!</i>`;

    const effectiveUrl = keyboardService.getEffectiveWebAppUrl();

    await botService.sendPhoto({
      chat_id: chatId,
      photo: qrImgUrl,
      caption: lang === 'ru' ? captionRu : captionUz,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: lang === 'ru' ? '🛍️ Каталог SAHAR.UZ' : '🛍️ SAHAR.UZ Katalogi',
              web_app: { url: effectiveUrl },
            },
          ],
        ],
      },
    });

    return { success: true, handled: true };
  }

  /**
   * Handles incoming web_app_data sent from Telegram WebApp
   */
  private async handleWebAppData(
    chatId: number,
    fromUser: TelegramUser,
    webAppData: { data: string; button_text: string }
  ): Promise<{ success: boolean; handled: boolean }> {
    const customer = this.syncCustomer(fromUser);
    const lang = customer.language || 'uz';

    try {
      let parsed: any = null;
      try {
        parsed = JSON.parse(webAppData.data);
      } catch {
        parsed = { text: webAppData.data };
      }

      if (parsed?.type === 'NEW_ORDER' || parsed?.orderNumber || parsed?.order_number || parsed?.orderId) {
        const orderNum = parsed.orderNumber || parsed.order_number || parsed.orderId;
        const tgIdStr = String(fromUser.id);

        let order = db.getOrders().find(
          (o) =>
            o.order_number === orderNum ||
            (o as any).orderNumber === orderNum ||
            o.id === orderNum ||
            (parsed.orderId && o.id === parsed.orderId)
        );

        if (order) {
          order.telegram_user_id = tgIdStr;
          (order as any).telegramUserId = tgIdStr;

          if (order.customer_id && order.customer_id !== customer.id) {
            db.mergeCustomerAccounts(order.customer_id, customer.id);
          }
          order.customer_id = customer.id;
          order.customerId = customer.id;

          const totalStr = (order.total || 0).toLocaleString();
          const address = order.delivery_address?.street || (order.delivery_address as any)?.fullAddress || 'Ko‘rsatilgan manzil';

          const orderMsg =
            lang === 'ru'
              ? `✅ <b>Заказ принят!</b>\n\n` +
                `📦 <b>Номер заказа:</b> #${order.order_number || orderNum}\n` +
                `💰 <b>Сумма к оплате:</b> ${totalStr} сум\n` +
                `📍 <b>Адрес доставки:</b> ${address}\n` +
                `⏰ <b>Статус:</b> 🟡 Новый (Скоро начнем сборку)\n\n` +
                `<i>Вы можете отслеживать статус заказа в разделе "📦 Мои заказы" или в приложении.</i>`
              : `✅ <b>Buyurtmangiz muvaffaqiyatli qabul qilindi!</b>\n\n` +
                `📦 <b>Buyurtma raqami:</b> #${order.order_number || orderNum}\n` +
                `💰 <b>To‘lov summasi:</b> ${totalStr} so‘m\n` +
                `📍 <b>Yetkazish manzili:</b> ${address}\n` +
                `⏰ <b>Holat:</b> 🟡 Yangi (Tez orada yig‘iladi)\n\n` +
                `<i>Buyurtmangiz holatini botdagi "📦 Buyurtmalarim" bo‘limida yoki ilovada kuzatishingiz mumkin.</i>`;

          const keyboard = keyboardService.getOrderCardInlineKeyboard(order.id, lang);

          await botService.sendMessage({
            chat_id: chatId,
            text: orderMsg,
            parse_mode: 'HTML',
            reply_markup: keyboard,
          });

          return { success: true, handled: true };
        }
      }
    } catch (e) {
      console.warn('[handleWebAppData] Error processing web_app_data:', e);
    }

    return { success: true, handled: true };
  }

  private getStatusEmoji(status: string): string {
    switch (status) {
      case 'Yangi':
        return '🆕';
      case 'Qabul qilindi':
        return '✅';
      case 'Tayyorlanmoqda':
        return '👨🍳';
      case 'Yetkazib berilmoqda':
        return '🚚';
      case 'Yetkazildi':
        return '🎉';
      case 'Bekor qilindi':
        return '❌';
      default:
        return '📦';
    }
  }
}

export const webhookService = new TelegramWebhookService();
