/**
 * SAHAR.UZ Telegram Bot Keyboard Service
 * "Sahardan arzon narxlar!"
 */

import {
  TelegramReplyKeyboardMarkup,
  TelegramInlineKeyboardMarkup,
  TelegramInlineKeyboardButton,
} from './types';
import { vpsOrigin } from './vpsOrigin';
import { db } from '../services/database';

/**
 * Validates whether a given URL is safe and reachable for Telegram Mini App
 */
function isValidPublicWebAppUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return false;

  // Reject localhost or internal loopbacks
  if (trimmed.includes('localhost') || trimmed.includes('127.0.0.1')) return false;

  // Reject Google internal dev container URLs which require Google Workspace login & set frame-ancestors
  if (trimmed.includes('ais-dev-')) return false;

  // Reject Google pre container URLs which return 404
  if (trimmed.includes('ais-pre-')) return false;

  return true;
}

let cachedSaharUzResolvable = false;

export function setSaharUzDnsStatus(active: boolean): void {
  cachedSaharUzResolvable = active;
}

export function isSaharUzDnsActive(): boolean {
  return cachedSaharUzResolvable;
}

/**
 * Resolve the real active public HTTPS URL for Telegram Mini App
 * Prioritizes permanent production domain (sahar.uz) when DNS is active,
 * and seamlessly provides active live HTTPS URL while DNS is pending to prevent iOS white-screens.
 */
export function getEffectiveWebAppUrl(customUrl?: string): string {
  const pinned = vpsOrigin();
  if (pinned) return pinned;
  // Helper to determine if a candidate URL is safe to serve to Telegram clients right now
  const isCandidateUrlWorking = (urlStr: string): boolean => {
    if (!urlStr) return false;
    if (urlStr.includes('sahar.uz')) {
      if (process.env.FORCE_SAHAR_UZ === 'true') return true;
      return cachedSaharUzResolvable;
    }
    return isValidPublicWebAppUrl(urlStr);
  };

  // 1. Direct customUrl passed as argument if valid
  if (customUrl && isCandidateUrlWorking(customUrl)) {
    return customUrl.trim().replace(/\/$/, '');
  }

  // 2. Production Environment Variable check
  if (typeof process !== 'undefined' && process.env) {
    const envTgWebApp = (process.env.TELEGRAM_WEBAPP_URL || '').trim();
    if (isCandidateUrlWorking(envTgWebApp)) {
      return envTgWebApp.replace(/\/$/, '');
    }

    const envWebApp = (process.env.WEBAPP_URL || '').trim();
    if (isCandidateUrlWorking(envWebApp)) {
      return envWebApp.replace(/\/$/, '');
    }

    const envFrontend = (process.env.FRONTEND_URL || '').trim();
    if (isCandidateUrlWorking(envFrontend)) {
      return envFrontend.replace(/\/$/, '');
    }
  }

  // 3. Custom domain configured in Admin Database Settings
  try {
    const sys = db.getSystemSettings();
    if (sys && (sys as any).custom_webapp_url) {
      const dbUrl = String((sys as any).custom_webapp_url).trim();
      if (isCandidateUrlWorking(dbUrl)) {
        return dbUrl.replace(/\/$/, '');
      }
    }
  } catch {
    // safe ignore
  }

  // 4. Client window origin if available in browser
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (isCandidateUrlWorking(origin)) {
      return origin.replace(/\/$/, '');
    }
  }

  // 5. Active live HTTPS URL (from tunnel or cloud host)
  let liveTunnel: string | null = null;
  if (typeof globalThis !== 'undefined' && (globalThis as any).__dynamicWebAppUrl) {
    liveTunnel = String((globalThis as any).__dynamicWebAppUrl).trim();
  }
  if (!liveTunnel && typeof process !== 'undefined' && process.env?.TUNNEL_WEBAPP_URL) {
    liveTunnel = String(process.env.TUNNEL_WEBAPP_URL).trim();
  }
  if (!liveTunnel && typeof process !== 'undefined' && (process as any).activeCloudflareTunnelUrl) {
    liveTunnel = String((process as any).activeCloudflareTunnelUrl).trim();
  }

  if (!liveTunnel) {
    try {
      const fs = require('fs');
      const tunnelFilePath = '/tmp/sahar_active_tunnel_url.txt';
      if (fs.existsSync(tunnelFilePath)) {
        const fileContent = fs.readFileSync(tunnelFilePath, 'utf-8').trim();
        if (isValidPublicWebAppUrl(fileContent)) {
          liveTunnel = fileContent;
        }
      }
    } catch {
      // safe ignore
    }
  }

  // If sahar.uz DNS is confirmed active, use official production domain
  if (cachedSaharUzResolvable) {
    return 'https://sahar.uz';
  }

  // If live tunnel is ready while sahar.uz DNS is pending, use live tunnel to prevent iOS white-screen
  if (liveTunnel && isValidPublicWebAppUrl(liveTunnel)) {
    return liveTunnel.replace(/\/$/, '');
  }

  // Default fallback
  return 'https://sahar.uz';
}

export const keyboardService = {
  getEffectiveWebAppUrl,
  /**
   * Main Reply Keyboard for Customers
   * Exact layout:
   * Row 1: [ 🛒 Buyurtma berish ] (Full width)
   * Row 2: [ 👤 Profil ] [ ☎️ Operator bilan bog‘lanish ] (Equal 50/50 split)
   * Row 3: [ 🇺🇿 O‘zbekcha ] [ 🇷🇺 Русский ] (Equal 50/50 split)
   */
  getMainKeyboard(
    lang: 'uz' | 'ru' = 'uz',
    webAppUrl?: string
  ): TelegramReplyKeyboardMarkup {
    const targetUrl = getEffectiveWebAppUrl(webAppUrl);
    const isRu = lang === 'ru';

    // Primary Mini App button
    const orderBtn: any = { text: isRu ? '🛒 Сделать заказ' : '🛒 Buyurtma berish' };

    if (targetUrl) {
      orderBtn.web_app = { url: targetUrl };
    }

    if (isRu) {
      return {
        keyboard: [
          [
            orderBtn,
          ],
          [
            { text: '👤 Профиль' },
            { text: '☎️ Связаться с оператором' },
          ],
          [
            { text: '🇺🇿 O‘zbekcha' },
            { text: '🇷🇺 Русский' },
          ],
        ],
        resize_keyboard: true,
        is_persistent: true,
        input_field_placeholder: 'Выберите раздел...',
      };
    }

    return {
      keyboard: [
        [
          orderBtn,
        ],
        [
          { text: '👤 Profil' },
          { text: '☎️ Operator bilan bog‘lanish' },
        ],
        [
          { text: '🇺🇿 O‘zbekcha' },
          { text: '🇷🇺 Русский' },
        ],
      ],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Bo‘limni tanlang...',
    };
  },

  /**
   * Phone Number / Contact Request Keyboard for User Registration
   */
  getContactRequestKeyboard(lang: 'uz' | 'ru' = 'uz'): TelegramReplyKeyboardMarkup {
    if (lang === 'ru') {
      return {
        keyboard: [
          [{ text: '📱 Отправить номер телефона', request_contact: true }],
          [{ text: '❌ Пропустить' }],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
        input_field_placeholder: 'Нажмите кнопку ниже для отправки номера...',
      };
    }

    return {
      keyboard: [
        [{ text: '📱 Telefon raqamni yuborish', request_contact: true }],
        [{ text: '❌ O‘tkazib yuborish' }],
      ],
      resize_keyboard: true,
      one_time_keyboard: true,
      input_field_placeholder: 'Telefon raqamingizni yuboring...',
    };
  },

  /**
   * Direct Start Message Inline Keyboard with Mini App Button
   */
  getStartInlineKeyboard(
    lang: 'uz' | 'ru' = 'uz',
    webAppUrl?: string
  ): TelegramInlineKeyboardMarkup {
    const targetUrl = getEffectiveWebAppUrl(webAppUrl);
    const orderBtnText = lang === 'ru' ? '🛍️ Сделать заказ' : '🛍️ Buyurtma berish';
    const profileBtnText = lang === 'ru' ? '👤 Профиль' : '👤 Profil';
    const contactBtnText = lang === 'ru' ? '☎️ Связаться с оператором' : '☎️ Operator bilan bog‘lanish';

    return {
      inline_keyboard: [
        [
          {
            text: orderBtnText,
            web_app: { url: targetUrl },
          },
        ],
        [
          {
            text: profileBtnText,
            web_app: { url: `${targetUrl}/profile` },
          },
          {
            text: contactBtnText,
            callback_data: 'cmd_contact_operator',
          },
        ],
        [
          {
            text: '🇺🇿 O‘zbekcha / 🇷🇺 Русский',
            callback_data: 'cmd_change_lang',
          },
        ],
      ],
    };
  },

  /**
   * Language Selection Inline Keyboard
   */
  getLanguageInlineKeyboard(): TelegramInlineKeyboardMarkup {
    return {
      inline_keyboard: [
        [
          { text: '🇺🇿 O‘zbekcha', callback_data: 'lang_set_uz' },
          { text: '🇷🇺 Русский', callback_data: 'lang_set_ru' },
        ],
      ],
    };
  },

  /**
   * Inline Keyboard for an individual order in customer order list
   */
  getOrderCardInlineKeyboard(
    orderId: string,
    lang: 'uz' | 'ru' = 'uz',
    webAppUrl?: string
  ): TelegramInlineKeyboardMarkup {
    const targetUrl = getEffectiveWebAppUrl(webAppUrl);

    if (lang === 'ru') {
      return {
        inline_keyboard: [
          [
            {
              text: '🔎 Посмотреть заказ',
              callback_data: `order_view_${orderId}`,
            },
            {
              text: '🛍 В магазин',
              web_app: { url: targetUrl },
            },
          ],
        ],
      };
    }

    return {
      inline_keyboard: [
        [
          {
            text: '🔎 Buyurtmani ko‘rish',
            callback_data: `order_view_${orderId}`,
          },
          {
            text: '🛍️ Buyurtma berish',
            web_app: { url: targetUrl },
          },
        ],
      ],
    };
  },

  /**
   * Admin Panel Main Reply Keyboard
   */
  getAdminMenuKeyboard(): TelegramReplyKeyboardMarkup {
    return {
      keyboard: [
        [{ text: '📊 Statistika' }, { text: '📦 Buyurtmalar' }],
        [{ text: '💰 Hisob-kitob' }, { text: '🛍 Mahsulotlar' }],
        [{ text: '📂 Kategoriyalar' }, { text: '👥 Mijozlar' }],
        [{ text: '⚙️ Sozlamalar' }, { text: '🛒 Asosiy do‘konga qaytish' }],
      ],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Admin buyrug‘ini tanlang...',
    };
  },

  /**
   * Admin Interactive Status Buttons for an Order
   */
  getAdminOrderActionsKeyboard(
    orderId: string,
    currentStatus: string
  ): TelegramInlineKeyboardMarkup {
    const buttons: TelegramInlineKeyboardButton[][] = [];

    // Next step progression buttons
    if (currentStatus === 'Yangi') {
      buttons.push([
        {
          text: '✅ Qabul qilindi',
          callback_data: `admin_status_Qabul qilindi_${orderId}`,
        },
        {
          text: '❌ Bekor qilindi',
          callback_data: `admin_status_Bekor qilindi_${orderId}`,
        },
      ]);
    } else if (currentStatus === 'Qabul qilindi') {
      buttons.push([
        {
          text: '👨🍳 Tayyorlanmoqda',
          callback_data: `admin_status_Tayyorlanmoqda_${orderId}`,
        },
        {
          text: '❌ Bekor qilindi',
          callback_data: `admin_status_Bekor qilindi_${orderId}`,
        },
      ]);
    } else if (currentStatus === 'Tayyorlanmoqda') {
      buttons.push([
        {
          text: '🚚 Yetkazib berilmoqda',
          callback_data: `admin_status_Yetkazib berilmoqda_${orderId}`,
        },
        {
          text: '❌ Bekor qilindi',
          callback_data: `admin_status_Bekor qilindi_${orderId}`,
        },
      ]);
    } else if (currentStatus === 'Yetkazib berilmoqda') {
      buttons.push([
        {
          text: '🎉 Yetkazildi',
          callback_data: `admin_status_Yetkazildi_${orderId}`,
        },
        {
          text: '❌ Bekor qilindi',
          callback_data: `admin_status_Bekor qilindi_${orderId}`,
        },
      ]);
    }

    // Secondary row: Detail view & refresh
    buttons.push([
      {
        text: '🔎 To‘liq ma’lumot',
        callback_data: `admin_order_view_${orderId}`,
      },
      {
        text: '🔄 Yangilash',
        callback_data: `admin_order_refresh_${orderId}`,
      },
    ]);

    return {
      inline_keyboard: buttons,
    };
  },

  /**
   * Admin Interactive Alert Keyboard for Inventory Stock Notifications
   */
  getAdminInventoryAlertKeyboard(productId: string): TelegramInlineKeyboardMarkup {
    const webAppUrl = getEffectiveWebAppUrl();
    return {
      inline_keyboard: [
        [
          {
            text: '📦 Omborni ko‘rish',
            web_app: { url: webAppUrl },
          },
          {
            text: '✅ Ko‘rib chiqildi',
            callback_data: `admin_alert_ack_${productId}`,
          },
        ],
      ],
    };
  },
};

