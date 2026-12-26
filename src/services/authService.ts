import { db } from './database';
import { Customer, AdminUser, DeliveryAddress } from '../types';
import { telegramService } from './telegramService';

export interface AdminCredentials {
  username: string;
  pinOrPassword: string;
  telegramId?: string | number;
}

const ADMIN_TOKEN_KEY = 'sahar_admin_auth_token';
const CUSTOMER_TOKEN_KEY = 'sahar_customer_token';

function getOrCreateGuestDeviceId(): string {
  if (typeof window === 'undefined') return 'cust-guest-device';
  try {
    let id = localStorage.getItem('sahar_guest_device_id');
    if (!id) {
      id = `cust-device-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
      localStorage.setItem('sahar_guest_device_id', id);
    }
    return id;
  } catch {
    return 'cust-guest-device';
  }
}

function sanitizeHeaderValue(value: unknown): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\xFF]/g, '')
    .trim();
}

export async function safeParseJson<T = any>(res: Response): Promise<{ ok: boolean; data: T | null }> {
  try {
    const text = await res.text();
    if (!text || !text.trim()) {
      return { ok: false, data: null };
    }
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, data: null };
  }
}

export const authService = {
  // Customer Token Management
  getCustomerToken(): string | null {
    try {
      if (typeof window !== 'undefined') {
        return (
          localStorage.getItem(CUSTOMER_TOKEN_KEY) ||
          sessionStorage.getItem(CUSTOMER_TOKEN_KEY)
        );
      }
    } catch {
      // ignore
    }
    return null;
  },

  setCustomerToken(token: string | null): void {
    try {
      if (typeof window !== 'undefined') {
        if (token) {
          localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
          sessionStorage.setItem(CUSTOMER_TOKEN_KEY, token);
        } else {
          localStorage.removeItem(CUSTOMER_TOKEN_KEY);
          sessionStorage.removeItem(CUSTOMER_TOKEN_KEY);
        }
      }
    } catch {
      // ignore
    }
  },

  getCustomerAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const token = sanitizeHeaderValue(this.getCustomerToken());
    if (token) {
      headers['X-Customer-Token'] = token;
    }
    Object.assign(headers, telegramService.getInitDataHeaders());
    const tgUser = telegramService.getTelegramUser();
    if (tgUser?.id) {
      headers['X-Telegram-User-Id'] = sanitizeHeaderValue(tgUser.id);
    }
    const cust = this.getCurrentCustomer();
    if (cust?.id) {
      headers['X-Customer-Id'] = sanitizeHeaderValue(cust.id);
    }
    return headers;
  },

  // Customer Session strictly isolated per user
  getCurrentCustomer(): Customer {
    let savedSession: Customer | null = null;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = localStorage.getItem('sahar_customer_session');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id && parsed.id !== 'cust-849201') {
            savedSession = parsed;
          }
        }
      } catch {}
    }

    // 1. Check if running inside Telegram Mini App with active Telegram user
    const tgUser = telegramService.getTelegramUser();
    if (tgUser && tgUser.id) {
      const tgIdStr = String(tgUser.id);
      const existing =
        db.getCustomerByTelegramId(tgIdStr) ||
        (savedSession?.telegram_user_id === tgIdStr ? savedSession : undefined);
      if (existing) {
        if (savedSession?.phone && !existing.phone) {
          existing.phone = savedSession.phone;
        }
        if (savedSession?.name && savedSession.name !== 'Foydalanuvchi' && existing.name === 'Foydalanuvchi') {
          existing.name = savedSession.name;
        }
        db.insertOrUpdateCustomer(existing);
        try {
          localStorage.setItem('sahar_customer_session', JSON.stringify(existing));
        } catch {}
        return existing;
      }

      const fullName =
        savedSession?.name && savedSession.name !== 'Foydalanuvchi' && savedSession.name !== 'Telegram Foydalanuvchisi'
          ? savedSession.name
          : [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || tgUser.first_name || 'Telegram Foydalanuvchisi';
      const lang = tgUser.language_code?.startsWith('ru') ? 'ru' : 'uz';
      const created = db.insertOrUpdateCustomer({
        id: `cust-tg-${tgIdStr}`,
        telegram_user_id: tgIdStr,
        telegramId: tgIdStr,
        name: fullName,
        firstName: tgUser.first_name || savedSession?.firstName,
        lastName: tgUser.last_name || savedSession?.lastName || '',
        username: tgUser.username || savedSession?.username,
        language: lang || savedSession?.language,
        phone: savedSession?.phone || '',
        role: 'user',
        addresses: savedSession?.addresses || [],
      });
      try {
        localStorage.setItem('sahar_customer_session', JSON.stringify(created));
      } catch {}
      return created;
    }

    // 2. Check localStorage session for an authenticated customer
    if (savedSession) {
      const inDb =
        db.getCustomerById(savedSession.id) ||
        (savedSession.telegram_user_id ? db.getCustomerByTelegramId(savedSession.telegram_user_id) : undefined);
      if (inDb) {
        if (savedSession.phone && !inDb.phone) {
          inDb.phone = savedSession.phone;
          db.insertOrUpdateCustomer(inDb);
        }
        return inDb;
      }
      db.insertOrUpdateCustomer(savedSession);
      return savedSession;
    }

    // 3. Stable device guest session — strictly isolated per device
    const deviceId = getOrCreateGuestDeviceId();
    const guestCustomer: Customer = {
      id: deviceId,
      telegram_user_id: '',
      telegramId: '',
      name: 'Foydalanuvchi',
      phone: '',
      role: 'user',
      preferredLanguage: 'uz',
      language: 'uz',
      addresses: [],
      createdAt: new Date().toISOString(),
    };
    return guestCustomer;
  },

  setCurrentCustomerId(id: string): void {
    db.setActiveCustomerId(id);
  },

  /**
   * Bootstrap or restore an authoritative guest session & signed customer token from server
   */
  async bootstrapGuestSession(preferredLanguage: 'uz' | 'ru' = 'uz'): Promise<{
    success: boolean;
    customer: Customer;
    customerToken?: string;
    error?: string;
  }> {
    const current = this.getCurrentCustomer();
    const deviceId = getOrCreateGuestDeviceId();
    const existingToken = this.getCustomerToken();

    try {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(existingToken ? { 'X-Customer-Token': existingToken } : {}),
        },
        body: JSON.stringify({
          guestId: deviceId,
          customerId: current?.id && current.id !== 'guest-local' ? current.id : deviceId,
          language: current?.language || preferredLanguage,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.customer) {
          if (data.customerToken) {
            this.setCustomerToken(data.customerToken);
          }
          const savedCust = db.insertOrUpdateCustomer(data.customer);
          db.setActiveCustomerId(savedCust.id);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('sahar_customer_session', JSON.stringify(savedCust));
            } catch {}
          }
          return {
            success: true,
            customer: savedCust,
            customerToken: data.customerToken,
          };
        }
      }
    } catch {
      // Fallback to isolated local guest
    }

    return {
      success: false,
      customer: current,
    };
  },

  async authenticateWithTelegram(
    initData?: string,
    fallbackUser?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    }
  ): Promise<{
    success: boolean;
    customer: Customer;
    role?: string;
    adminUser?: AdminUser;
    adminToken?: string;
    customerToken?: string;
    favorites: string[];
    favoritesDetailed: any[];
    addresses?: DeliveryAddress[];
    orders?: any[];
    defaultAddress?: DeliveryAddress | null;
    cashbackLedger?: any[];
    loyaltyBalance?: number;
    bonuses?: any[];
    courierProfile?: any;
    error?: string;
  }> {
    try {
      const activeTgUser = fallbackUser || telegramService.getTelegramUser() || undefined;
      const activeInitData = initData || telegramService.getTelegramInitData() || '';
      const tgUserId = activeTgUser?.id ? String(activeTgUser.id) : telegramService.getTelegramUserId();

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      let localCustomerId = '';
      let localCustomerPhone = '';
      if (typeof window !== 'undefined') {
        try {
          const s = localStorage.getItem('sahar_customer_session');
          if (s) {
            const p = JSON.parse(s);
            if (p?.id && p.id !== 'guest-local') localCustomerId = p.id;
            if (p?.phone && p.phone.replace(/\D/g, '').length >= 7) localCustomerPhone = p.phone;
          }
        } catch {}
      }

      const existingCustToken = this.getCustomerToken();

      const res = await fetch('/api/auth/telegram', {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...telegramService.getInitDataHeaders(activeInitData),
          ...(tgUserId ? { 'X-Telegram-User-Id': sanitizeHeaderValue(tgUserId) } : {}),
          ...(localCustomerId ? { 'X-Customer-Id': sanitizeHeaderValue(localCustomerId) } : {}),
          ...(existingCustToken ? { 'X-Customer-Token': sanitizeHeaderValue(existingCustToken) } : {}),
        },
        body: JSON.stringify({
          initData: activeInitData,
          telegramUser: activeTgUser,
          telegramUserId: tgUserId,
          customerId: localCustomerId,
          phone: localCustomerPhone,
        }),
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.customer) {
          let cust = data.customer;
          const issuedCustToken = data.customerToken || data.token;
          if (issuedCustToken) {
            this.setCustomerToken(issuedCustToken);
          }

          if ((!cust.phone || cust.phone.trim() === '') && localCustomerPhone) {
            cust = { ...cust, phone: localCustomerPhone };
            fetch('/api/customer/profile', {
              method: 'PUT',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                'X-Customer-Id': cust.id,
                ...(tgUserId ? { 'X-Telegram-User-Id': tgUserId } : {}),
                ...(issuedCustToken ? { 'X-Customer-Token': issuedCustToken } : {}),
              },
              body: JSON.stringify(cust),
            }).catch(() => {});
          }

          db.batch(() => {
            db.insertOrUpdateCustomer(cust);
            if (Array.isArray(data.favorites)) {
              db.syncFavorites(cust.id, data.favorites);
            }
            if (Array.isArray(data.addresses)) {
              data.addresses.forEach((a: DeliveryAddress) => {
                if (db.getAddressById(a.id)) {
                  db.updateAddress(a.id, a);
                } else {
                  db.insertAddress(a);
                }
              });
            }

            if (Array.isArray(data.orders)) {
              data.orders.forEach((ord: any) => {
                db.upsertOrder(ord);
              });
            }

            const resolvedRole = String(data.role || '').toLowerCase();
            if (data.adminToken && data.adminUser) {
              this.setAdminToken(data.adminToken);
              db.setAdminSession(true, data.adminUser);
            } else if (data.adminUser && (resolvedRole === 'admin' || resolvedRole === 'super_admin' || resolvedRole === 'cashier')) {
              db.setAdminSession(true, data.adminUser);
            } else if (resolvedRole === 'customer' || resolvedRole === 'user' || resolvedRole === 'courier') {
              this.setAdminToken(null);
              db.setAdminSession(false, null);
            }
          });

          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('sahar_customer_session', JSON.stringify(cust));
            } catch {
              // safe
            }
          }

            return {
            success: true,
            customer: cust,
            role: data.role || cust.role || 'customer',
            adminUser: data.adminUser,
            adminToken: data.adminToken,
            customerToken: issuedCustToken,
            favorites: data.favorites || [],
            favoritesDetailed: data.favoritesDetailed || [],
            addresses: data.addresses || [],
            orders: data.orders || [],
            defaultAddress: data.defaultAddress || null,
            cashbackLedger: data.cashbackLedger || [],
            loyaltyBalance: data.loyaltyBalance ?? data.cashbackBalance ?? cust.loyaltyPoints ?? 0,
            bonuses: data.bonuses || [],
            courierProfile: data.courierProfile || null,
          };
        }
      } else if (res.status === 401) {
        const errData = await res.json().catch(() => null);
        if (errData?.code === 'hmac_mismatch' || errData?.code === 'missing_hash' || errData?.code === 'malformed_user') {
          telegramService.clearCachedInitDataIfStale();
        }
      }
    } catch (err) {
      console.warn('[authService] Backend Telegram auth failed:', err);
    }

    return {
      success: false,
      customer: this.getCurrentCustomer(),
      favorites: [],
      favoritesDetailed: [],
      error: 'Telegram authentication failed',
    };
  },

  async getMe(tgUserId?: string | number, customerId?: string): Promise<{
    success: boolean;
    id?: string;
    telegramId?: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    role?: string;
    canonicalRole?: string;
    status?: string;
    profile?: any;
    adminUser?: AdminUser;
    adminToken?: string;
    courierProfile?: any;
    error?: string;
  }> {
    try {
      const activeTgId = tgUserId ? String(tgUserId) : telegramService.getTelegramUserId();
      const params = new URLSearchParams();
      if (activeTgId) params.set('telegramId', activeTgId);
      if (customerId) params.set('customerId', customerId);

      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...telegramService.getInitDataHeaders(),
      };
      if (activeTgId) headers['X-Telegram-User-Id'] = sanitizeHeaderValue(activeTgId);
      if (customerId) headers['X-Customer-Id'] = sanitizeHeaderValue(customerId);
      const custToken = this.getCustomerToken();
      if (custToken) headers['X-Customer-Token'] = sanitizeHeaderValue(custToken);
      const adminToken = this.getAdminToken();
      if (adminToken) headers['Authorization'] = `Bearer ${sanitizeHeaderValue(adminToken)}`;

      const res = await fetch(`/api/auth/me${params.toString() ? `?${params.toString()}` : ''}`, {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        return await res.json();
      }
      return { success: false, error: `HTTP ${res.status}` };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  },

  loginOrRegisterTelegramUser(tgUser: {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    language_code?: string;
  }): Customer {
    const tgIdStr = String(tgUser.id);
    const existing = db.getCustomerByTelegramId(tgIdStr);

    const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ');
    const lang = tgUser.language_code?.startsWith('ru') ? 'ru' : 'uz';

    if (existing) {
      const updated = db.insertOrUpdateCustomer({
        id: existing.id,
        telegram_user_id: tgIdStr,
        name: fullName || existing.name,
        username: tgUser.username || existing.username,
        language: lang,
      });
      db.setActiveCustomerId(updated.id);
      try {
        localStorage.setItem('sahar_customer_session', JSON.stringify(updated));
      } catch {}
      return updated;
    } else {
      const newCustomer = db.insertOrUpdateCustomer({
        telegram_user_id: tgIdStr,
        name: fullName || 'Telegram Foydalanuvchisi',
        username: tgUser.username,
        language: lang,
        phone: '',
      });
      db.setActiveCustomerId(newCustomer.id);
      try {
        localStorage.setItem('sahar_customer_session', JSON.stringify(newCustomer));
      } catch {}
      return newCustomer;
    }
  },

  // Admin Token Management
  getAdminToken(): string | null {
    try {
      if (typeof window !== 'undefined') {
        return (
          localStorage.getItem(ADMIN_TOKEN_KEY) ||
          localStorage.getItem('sahar_admin_token') ||
          sessionStorage.getItem(ADMIN_TOKEN_KEY) ||
          sessionStorage.getItem('sahar_admin_token')
        );
      }
    } catch {
      // ignore
    }
    return null;
  },

  setAdminToken(token: string | null): void {
    try {
      if (typeof window !== 'undefined') {
        if (token) {
          localStorage.setItem(ADMIN_TOKEN_KEY, token);
          localStorage.setItem('sahar_admin_token', token);
        } else {
          localStorage.removeItem(ADMIN_TOKEN_KEY);
          localStorage.removeItem('sahar_admin_token');
        }
      }
    } catch {
      // ignore
    }
  },

  getActiveAdminBranchId(): string {
    try {
      if (typeof window !== 'undefined') {
        return localStorage.getItem('sahar_active_admin_branch_id') || 'ALL';
      }
    } catch {}
    return 'ALL';
  },

  setActiveAdminBranchId(branchId: string): void {
    const next = String(branchId || 'ALL').trim() || 'ALL';
    try {
      if (typeof window !== 'undefined') {
        if (next === 'ALL') {
          localStorage.removeItem('sahar_active_admin_branch_id');
        } else {
          localStorage.setItem('sahar_active_admin_branch_id', next);
        }
        window.dispatchEvent(new CustomEvent('sahar:active-branch-changed', { detail: { branchId: next } }));
      }
    } catch {}
  },

  getAdminAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const token = sanitizeHeaderValue(this.getAdminToken());
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Admin-Token'] = token;
    }
    const activeBranch = sanitizeHeaderValue(this.getActiveAdminBranchId());
    if (activeBranch && activeBranch !== 'ALL') {
      headers['X-Branch-Id'] = activeBranch;
    }
    Object.assign(headers, telegramService.getInitDataHeaders(undefined, true));
    const tgUser = telegramService.getTelegramUser();
    if (tgUser?.id) {
      headers['x-telegram-user-id'] = sanitizeHeaderValue(tgUser.id);
    }
    if (tgUser?.username) {
      const cleanUsername = sanitizeHeaderValue(tgUser.username);
      if (cleanUsername) headers['x-telegram-username'] = cleanUsername;
    }
    const cust = this.getCurrentCustomer();
    if (cust?.id) {
      const cleanCustId = sanitizeHeaderValue(cust.id);
      if (cleanCustId) headers['x-customer-id'] = cleanCustId;
    }
    return headers;
  },

  getPosAuthHeaders(): Record<string, string> {
    const headers = this.getAdminAuthHeaders();
    try {
      if (typeof window !== 'undefined') {
        const posToken = sanitizeHeaderValue(localStorage.getItem('sahar_pos_token') || '');
        if (posToken) {
          headers['X-Admin-Token'] = posToken;
          if (!headers['Authorization']) {
            headers['Authorization'] = `Bearer ${posToken}`;
          }
        }
      }
    } catch {
      // ignore
    }
    return headers;
  },

  async recoverStaffSession(clearStaleTokens = true): Promise<{ recovered: boolean; role?: string }> {
    if (clearStaleTokens && typeof window !== 'undefined') {
      try {
        localStorage.removeItem('sahar_pos_token');
      } catch {}
    }

    try {
      const initData = telegramService.getTelegramInitData();
      const tgUser = telegramService.getTelegramUser();
      if (initData) {
        const tgRes = await this.authenticateWithTelegram(initData, tgUser || undefined);
        if (tgRes.success && tgRes.role) {
          const r = String(tgRes.role).toLowerCase();
          if (r === 'super_admin' || r === 'admin' || r === 'cashier' || r === 'operator' || r === 'warehouse') {
            return { recovered: true, role: r };
          }
        }
      }

      // Fallback: call /api/auth/me (also works via HttpOnly cookie or customer token + verified identity)
      const me = await this.getMe(tgUser?.id ? String(tgUser.id) : undefined);
      if (me.success && me.role) {
        const r = String(me.role).toLowerCase();
        if (me.adminToken) {
          this.setAdminToken(me.adminToken);
        }
        if (me.adminUser && (r === 'super_admin' || r === 'admin' || r === 'cashier')) {
          db.setAdminSession(true, me.adminUser);
        }
        if (r === 'super_admin' || r === 'admin' || r === 'cashier' || r === 'operator' || r === 'warehouse') {
          return { recovered: true, role: r };
        }
      } else if (clearStaleTokens) {
        // Clear dead admin token if server rejected both /api/auth/telegram and /api/auth/me
        this.setAdminToken(null);
      }
    } catch {
      // non-blocking recovery
    }

    return { recovered: false };
  },

  // Check Telegram ID Eligibility for Super Admin via backend
  async checkSuperAdminEligibility(telegramId?: string | number): Promise<{
    isSuperAdminTelegram: boolean;
    configuredTelegramId: string;
  }> {
    try {
      const res = await fetch('/api/auth/super-admin/check-telegram', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramId }),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          isSuperAdminTelegram: Boolean(data.isSuperAdminTelegram),
          configuredTelegramId: data.configuredTelegramId || '',
        };
      }
    } catch {
      // Ignore network failure
    }

    return {
      isSuperAdminTelegram: false,
      configuredTelegramId: '',
    };
  },

  // Authoritative Server Admin Authentication (NO offline password backdoors)
  async verifyAdminCredentials(creds: AdminCredentials): Promise<{
    success: boolean;
    user?: AdminUser;
    error?: string;
  }> {
    const cleanUser = creds.username.trim();
    const cleanPass = creds.pinOrPassword.trim();
    const cleanTgId = creds.telegramId ? String(creds.telegramId).trim() : undefined;

    if (!cleanUser || !cleanPass) {
      return { success: false, error: 'Login va parolni kiriting' };
    }

    try {
      const res = await fetch('/api/auth/super-admin/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          login: cleanUser,
          password: cleanPass,
          telegramId: cleanTgId,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.user) {
        if (data.token) {
          this.setAdminToken(data.token);
        }
        db.setAdminSession(true, data.user);
        return { success: true, user: data.user };
      }

      return {
        success: false,
        error: data?.error || 'Noto‘g‘ri login yoki parol',
      };
    } catch {
      return {
        success: false,
        error: 'Server bilan ulanishda xatolik. Qayta urinib ko‘ring.',
      };
    }
  },

  getAdminSession(): { isAuthenticated: boolean; user: AdminUser | null } {
    const session = db.getSettings().adminSession;
    return {
      isAuthenticated: session.isAuthenticated,
      user: session.user as AdminUser | null,
    };
  },

  isSuperAdmin(): boolean {
    const session = this.getAdminSession();
    return Boolean(
      session.isAuthenticated &&
      String(session.user?.role || '').toLowerCase().trim() === 'super_admin'
    );
  },

  async logoutAdmin(): Promise<void> {
    const token = this.getAdminToken();
    if (token) {
      try {
        await fetch('/api/auth/super-admin/logout', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // ignore
      }
    }
    this.setAdminToken(null);
    db.setAdminSession(false, null);
  },

  async logoutCustomer(): Promise<void> {
    const headers = this.getCustomerAuthHeaders();
    try {
      await fetch('/api/customer/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {
      // non-blocking network error
    }

    this.setCustomerToken(null);
    this.setAdminToken(null);
    db.setAdminSession(false, null);

    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('sahar_customer_session');
        localStorage.removeItem('sahar_selected_address_id');
        localStorage.removeItem('sahar_user_role');
        localStorage.removeItem('sahar_app_mode');
        localStorage.removeItem('sahar_view_as_customer');
        localStorage.removeItem('sahar_pos_cashier');
        localStorage.removeItem('sahar_pos_token');
        localStorage.removeItem('sahar_pos_branch');
        localStorage.removeItem('sahar_pos_register');
        localStorage.removeItem('sahar_tg_init_data');
        localStorage.removeItem('sahar_tg_user');
        sessionStorage.removeItem('sahar_tg_init_data');
        sessionStorage.removeItem('sahar_tg_user');
      } catch {
        // ignore
      }
    }
  },

  async changeSuperAdminCredentials(currentPassword: string, newLogin?: string, newPassword?: string): Promise<{
    success: boolean;
    message?: string;
    error?: string;
  }> {
    const token = this.getAdminToken();
    try {
      const res = await fetch('/api/auth/super-admin/change-credentials', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          currentPassword,
          newLogin,
          newPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return { success: true, message: data.message };
      }
      return { success: false, error: data.error || 'Parolni o‘zgartirib bo‘lmadi' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Server bilan ulanishda xatolik' };
    }
  },
};
