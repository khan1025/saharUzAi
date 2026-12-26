/**
 * Telegram Mini App & Bot Integration Service for SAHAR.UZ
 * "Sahardan arzon narxlar!"
 * Target Bot: @saharUz_bot
 *
 * Architecture strictly complies with security rules:
 * - NO hardcoded bot tokens or secrets
 * - Safe environment validation
 * - WebApp InitData extraction and verification interface
 * - Real-time Telegram user sync
 * - Notification dispatch queue (ready for webhook / backend integration)
 */

import { Order, OrderStatus } from '../types';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export interface TelegramWebAppInitData {
  query_id?: string;
  user?: TelegramUser;
  auth_date?: number;
  hash?: string;
  start_param?: string;
}

export interface TelegramNotificationPayload {
  recipientTelegramId?: string;
  orderNumber: string;
  total: number;
  status: string;
  timestamp: string;
  itemsCount: number;
  deliveryAddress: string;
}

export function encodeUtf8ToBase64(input: string): string {
  if (!input) return '';
  try {
    if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(input);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      return btoa(bin);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(input, 'utf8').toString('base64');
    }
  } catch {}
  return '';
}

export function isLatin1HeaderSafe(value: string): boolean {
  if (!value) return true;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0xff || code === 0x7f) {
      return false;
    }
  }
  return true;
}

export const telegramService = {
  /**
   * Build Fetch-safe HTTP headers carrying intact Telegram initData
   * without throwing non-ISO-8859-1 TypeErrors or stripping Unicode bytes.
   */
  getInitDataHeaders(rawInitData?: string, lowercaseKeys = false): Record<string, string> {
    const val = (rawInitData !== undefined ? rawInitData : this.getTelegramInitData()).trim();
    if (!val) return {};
    const headers: Record<string, string> = {};
    const b64Key = lowercaseKeys ? 'x-telegram-init-data-b64' : 'X-Telegram-Init-Data-B64';
    const rawKey = lowercaseKeys ? 'x-telegram-init-data' : 'X-Telegram-Init-Data';
    const b64 = encodeUtf8ToBase64(val);
    if (b64) {
      headers[b64Key] = b64;
    }
    if (isLatin1HeaderSafe(val)) {
      headers[rawKey] = val;
    }
    return headers;
  },

  /**
   * Check if running inside Telegram WebApp environment
   */
  isTelegramEnvironment(): boolean {
    return typeof window !== 'undefined' && !!window.Telegram?.WebApp;
  },

  getWebApp() {
    if (this.isTelegramEnvironment()) {
      return window.Telegram!.WebApp;
    }
    return null;
  },

  /**
   * Initializes Telegram WebApp UI (Expands, sets header color, calls ready())
   */
  init(): void {
    const webApp = this.getWebApp();
    if (webApp) {
      try {
        if (typeof webApp.ready === 'function') {
          webApp.ready();
        }
        if (typeof webApp.expand === 'function') {
          webApp.expand();
        }
        if (typeof webApp.setHeaderColor === 'function') {
          webApp.setHeaderColor('#DC2626'); // SAHAR.UZ Red
        } else if ('headerColor' in webApp) {
          try {
            (webApp as any).headerColor = '#DC2626';
          } catch {
            // safe ignore
          }
        }
        if (typeof (webApp as any).setBackgroundColor === 'function') {
          (webApp as any).setBackgroundColor('#FDFBF7');
        }
        if (typeof (webApp as any).enableClosingConfirmation === 'function') {
          (webApp as any).enableClosingConfirmation();
        }
      } catch (err) {
        console.warn('[SAHAR.UZ Telegram WebApp init notice]', err);
      }
    }
  },

  /**
   * Get Telegram User object if opened inside Telegram or restored from session
   */
  getTelegramUser(): TelegramUser | null {
    // 1. Live Telegram WebApp SDK object
    const webApp = this.getWebApp();
    if (webApp?.initDataUnsafe?.user?.id) {
      const user = webApp.initDataUnsafe.user;
      try {
        localStorage.setItem('sahar_tg_user', JSON.stringify(user));
        sessionStorage.setItem('sahar_tg_user', JSON.stringify(user));
      } catch {}
      return user;
    }

    // 2. Extract from initData string
    const initData = this.getTelegramInitData();
    if (initData) {
      try {
        const params = new URLSearchParams(initData);
        const userRaw = params.get('user');
        if (userRaw) {
          let parsed: any = null;
          try {
            parsed = JSON.parse(userRaw);
          } catch {
            try {
              parsed = JSON.parse(decodeURIComponent(userRaw));
            } catch {}
          }
          if (parsed && parsed.id) {
            try {
              localStorage.setItem('sahar_tg_user', JSON.stringify(parsed));
              sessionStorage.setItem('sahar_tg_user', JSON.stringify(parsed));
            } catch {}
            return parsed;
          }
        }
      } catch {}
    }

    // 3. Fallback to localStorage / sessionStorage
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('sahar_tg_user') || sessionStorage.getItem('sahar_tg_user');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.id) return parsed;
        }
      } catch {}

      // 4. Fallback from customer session
      try {
        const custSess = localStorage.getItem('sahar_customer_session');
        if (custSess) {
          const parsedCust = JSON.parse(custSess);
          const tgId = parsedCust?.telegram_user_id || parsedCust?.telegramId;
          if (tgId && tgId !== 'undefined') {
            return {
              id: Number(tgId),
              first_name: parsedCust.firstName || parsedCust.name || 'Telegram User',
              last_name: parsedCust.lastName || '',
              username: parsedCust.username || '',
              language_code: parsedCust.language || 'uz',
            };
          }
        }
      } catch {}
    }

    return null;
  },

  /**
   * Safe helper to extract Telegram user ID as string
   */
  getTelegramUserId(): string {
    const user = this.getTelegramUser();
    if (user && user.id) return String(user.id).trim();
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('sahar_tg_user') || sessionStorage.getItem('sahar_tg_user');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.id) return String(parsed.id).trim();
        }
      } catch {}
    }
    return '';
  },

  /**
   * Helper to normalize Telegram usernames (removes @, lowercases, trims)
   */
  normalizeUsername(username?: string | null): string {
    if (!username) return '';
    return String(username).trim().replace(/^@+/, '').toLowerCase();
  },

  /**
   * Safe helper to extract Telegram username
   */
  getTelegramUsername(): string {
    // 1. Direct WebApp object
    const webApp = this.getWebApp();
    if (webApp?.initDataUnsafe?.user?.username) {
      return String(webApp.initDataUnsafe.user.username).trim();
    }

    // 2. Extracted user
    const user = this.getTelegramUser();
    if (user && user.username) return String(user.username).trim();

    // 3. Cached storage
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('sahar_tg_user') || sessionStorage.getItem('sahar_tg_user');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.username) return String(parsed.username).trim();
        }
      } catch {}
    }
    return '';
  },

  /**
   * Super Admin status is determined strictly by the backend server (never in frontend env/code)
   */
  isSuperAdmin(): boolean {
    return false;
  },

  /**
   * Get raw initData string from Telegram WebApp, URL hash/search, or persistent cache
   */
  getTelegramInitData(): string {
    const webApp = this.getWebApp();
    if (webApp?.initData && typeof webApp.initData === 'string' && webApp.initData.trim()) {
      try {
        localStorage.setItem('sahar_tg_init_data', webApp.initData.trim());
        sessionStorage.setItem('sahar_tg_init_data', webApp.initData.trim());
      } catch {}
      return webApp.initData.trim();
    }

    const extractParamExact = (rawQuery: string, key: string): string => {
      if (!rawQuery) return '';
      for (const part of rawQuery.split('&')) {
        const eq = part.indexOf('=');
        const k = eq >= 0 ? part.slice(0, eq) : part;
        if (k === key) {
          const v = eq >= 0 ? part.slice(eq + 1) : '';
          try {
            return decodeURIComponent(v);
          } catch {
            return v;
          }
        }
      }
      return '';
    };

    const normalizeInitDataParam = (raw: string): string => {
      if (!raw) return '';
      if (raw.includes('hash=') && raw.includes('=')) {
        return raw;
      }
      if (raw.includes('%3D') || raw.includes('%26')) {
        try {
          return decodeURIComponent(raw);
        } catch {
          return raw;
        }
      }
      return raw;
    };

    if (typeof window !== 'undefined') {
      // Check URL Hash (#tgWebAppData=...)
      if (window.location.hash) {
        try {
          const hashClean = window.location.hash.replace(/^#/, '');
          const tgData = extractParamExact(hashClean, 'tgWebAppData');
          if (tgData) {
            const decoded = normalizeInitDataParam(tgData);
            try {
              localStorage.setItem('sahar_tg_init_data', decoded);
              sessionStorage.setItem('sahar_tg_init_data', decoded);
            } catch {}
            return decoded;
          }
          if (hashClean.includes('user=') && hashClean.includes('hash=')) {
            return hashClean;
          }
        } catch {}
      }

      // Check URL Search (?tgWebAppData=...)
      if (window.location.search) {
        try {
          const searchClean = window.location.search.replace(/^\?/, '');
          const tgData = extractParamExact(searchClean, 'tgWebAppData');
          if (tgData) {
            const decoded = normalizeInitDataParam(tgData);
            try {
              localStorage.setItem('sahar_tg_init_data', decoded);
              sessionStorage.setItem('sahar_tg_init_data', decoded);
            } catch {}
            return decoded;
          }
          if (searchClean.includes('user=') && searchClean.includes('hash=')) {
            return searchClean;
          }
        } catch {}
      }

      // Fallback from localStorage / sessionStorage
      try {
        const cached = localStorage.getItem('sahar_tg_init_data') || sessionStorage.getItem('sahar_tg_init_data');
        if (cached && cached.trim()) {
          return cached.trim();
        }
      } catch {}
    }

    return '';
  },

  clearCachedInitDataIfStale(): void {
    if (typeof window === 'undefined') return;
    const webApp = this.getWebApp();
    if (webApp?.initData && typeof webApp.initData === 'string' && webApp.initData.trim()) {
      return;
    }
    try {
      localStorage.removeItem('sahar_tg_init_data');
      sessionStorage.removeItem('sahar_tg_init_data');
    } catch {}
  },

  /**
   * Validate Telegram initData signature
   * In a production server, this computes HMAC-SHA256 with the bot secret key.
   * On client/frontend, it validates structure safely without exposing any secret.
   */
  validateTelegramInitData(initDataStr?: string): {
    valid: boolean;
    data?: TelegramWebAppInitData;
    error?: string;
  } {
    const rawData = initDataStr || this.getTelegramInitData();
    if (!rawData) {
      return {
        valid: false,
        error: 'No Telegram initData found (Application opened in standard browser)',
      };
    }

    try {
      const params = new URLSearchParams(rawData);
      const userStr = params.get('user');
      const authDate = params.get('auth_date');
      const hash = params.get('hash');

      if (!hash) {
        return { valid: false, error: 'Missing security hash signature in initData' };
      }

      const parsedUser = userStr ? (JSON.parse(userStr) as TelegramUser) : undefined;

      return {
        valid: true,
        data: {
          query_id: params.get('query_id') || undefined,
          user: parsedUser,
          auth_date: authDate ? parseInt(authDate, 10) : undefined,
          hash,
          start_param: params.get('start_param') || undefined,
        },
      };
    } catch (e) {
      return {
        valid: false,
        error: 'Failed to parse Telegram initData',
      };
    }
  },

  /**
   * Send Order Confirmation Notification to Telegram Bot queue
   */
  sendOrderNotification(order: Order): void {
    const payload: TelegramNotificationPayload = {
      recipientTelegramId: order.customer?.telegram_user_id || order.customer?.telegramId,
      orderNumber: order.order_number || order.orderNumber || '',
      total: order.total,
      status: order.status,
      timestamp: new Date().toISOString(),
      itemsCount: order.items?.length || 0,
      deliveryAddress: order.delivery_address?.street || order.deliveryAddress?.street || 'Toshkent',
    };

    // Log notification event for bot integration verification
    console.info(
      `[SAHAR.UZ Telegram Bridge] Order Notification queued for @saharUz_bot:`,
      payload
    );

    // If WebApp sendData is available in Telegram context:
    const webApp = this.getWebApp();
    if (webApp?.sendData) {
      try {
        webApp.sendData(JSON.stringify({ type: 'NEW_ORDER', orderNumber: payload.orderNumber }));
      } catch (err) {
        console.warn('Telegram sendData error:', err);
      }
    }
  },

  /**
   * Send Order Status Update Notification
   */
  sendOrderStatusNotification(order: Order, newStatus: OrderStatus): void {
    console.info(
      `[SAHAR.UZ Telegram Bridge] Status update for Order #${order.order_number || order.orderNumber} -> "${newStatus}"`
    );
  },

  /**
   * Haptic feedback wrapper
   */
  haptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' | 'selection' = 'light'): void {
    const webApp = this.getWebApp();
    if (!webApp?.HapticFeedback) return;

    try {
      if (type === 'success' || type === 'warning' || type === 'error') {
        webApp.HapticFeedback.notificationOccurred(type);
      } else if (type === 'selection') {
        webApp.HapticFeedback.selectionChanged();
      } else {
        webApp.HapticFeedback.impactOccurred(type);
      }
    } catch {
      // safe ignore
    }
  },

  /**
   * Show or hide Telegram WebApp native BackButton safely
   */
  setBackButtonVisible(visible: boolean): void {
    const backBtn = this.getWebApp()?.BackButton;
    if (!backBtn) return;
    try {
      if (visible) {
        if (typeof backBtn.show === 'function') backBtn.show();
      } else {
        if (typeof backBtn.hide === 'function') backBtn.hide();
      }
    } catch {
      // safe ignore on unsupported versions
    }
  },

  /**
   * Subscribe to Telegram WebApp native BackButton click with cleanup
   */
  onBackButtonClick(callback: () => void): () => void {
    const backBtn = this.getWebApp()?.BackButton;
    if (!backBtn || typeof backBtn.onClick !== 'function') {
      return () => {};
    }
    try {
      backBtn.onClick(callback);
    } catch {
      return () => {};
    }
    return () => {
      try {
        if (typeof backBtn.offClick === 'function') {
          backBtn.offClick(callback);
        }
      } catch {
        // safe ignore
      }
    };
  },

  /**
   * Open official bot link
   */
  openBotChat(): void {
    const botUrl = 'https://t.me/saharUz_bot';
    const webApp = this.getWebApp();
    if (webApp?.openTelegramLink) {
      webApp.openTelegramLink(botUrl);
    } else if (typeof window !== 'undefined') {
      window.location.href = botUrl;
    }
  },
};

// Aliases for compatibility
export const TelegramService = telegramService;
