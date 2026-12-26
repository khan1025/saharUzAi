import { db } from './database';
import { DeliveryAddress } from '../types';
import { telegramService } from './telegramService';
import { authService } from './authService';

const LOCAL_STORAGE_PREFIX = 'sahar_delivery_addresses_cache_';

const getAddressHeaders = (): Record<string, string> => {
  return authService.getCustomerAuthHeaders();
};

const getScopedCacheKey = (customerId?: string): string | null => {
  const clean = String(customerId || '').trim();
  if (!clean) return null;
  return `${LOCAL_STORAGE_PREFIX}${clean}`;
};

const filterActiveAddresses = (list: DeliveryAddress[]): DeliveryAddress[] =>
  (Array.isArray(list) ? list : []).filter(
    (a) => a && a.id && a.is_active !== false && a.is_deleted !== true
  );

const persistScopedCache = (
  customerId: string | undefined,
  addresses: DeliveryAddress[],
  defaultAddress: DeliveryAddress | null
): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const cacheKey = getScopedCacheKey(customerId);
  if (!cacheKey) return;
  try {
    if (addresses.length === 0) {
      localStorage.removeItem(cacheKey);
      const selected = localStorage.getItem('sahar_selected_address_id');
      if (selected) {
        localStorage.removeItem('sahar_selected_address_id');
      }
    } else {
      localStorage.setItem(cacheKey, JSON.stringify({ addresses, defaultAddress }));
      const selected = localStorage.getItem('sahar_selected_address_id');
      if (defaultAddress?.id) {
        localStorage.setItem('sahar_selected_address_id', defaultAddress.id);
      } else if (selected && !addresses.some((a) => a.id === selected)) {
        localStorage.removeItem('sahar_selected_address_id');
      }
    }
  } catch {
    // Storage quota warning ignored
  }
};

export const addressService = {
  /**
   * Synchronous local cache access: get all active addresses for customer
   */
  getCustomerAddresses(customerId: string): DeliveryAddress[] {
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;
    return filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId));
  },

  /**
   * Synchronous local cache access: get single address by ID
   */
  getAddressById(id: string): DeliveryAddress | undefined {
    const addr = db.getAddressById(id);
    if (!addr || addr.is_deleted === true || addr.is_active === false) return undefined;
    return addr;
  },

  /**
   * Synchronous local cache access: get customer's explicit default address (no auto-fallback to list[0])
   */
  getDefaultAddress(customerId: string): DeliveryAddress | undefined {
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;
    const cust = db.getCustomerById(customerId) || (tgId ? db.getCustomerByTelegramId(tgId) : undefined);
    if (cust?.defaultAddressId) {
      const direct = db.getAddressById(cust.defaultAddressId);
      if (direct && direct.is_deleted !== true && direct.is_active !== false) {
        return direct;
      }
    }
    return db.getDefaultAddress(customerId, tgId);
  },

  /**
   * Authoritative fetch from Server Central Database (with Telegram initData / user verification).
   * Never creates addresses on GET. Trusts empty [] response from server and clears stale local cache.
   */
  async fetchAddressesFromServer(customerId?: string): Promise<{
    addresses: DeliveryAddress[];
    defaultAddress: DeliveryAddress | null;
    fromServer: boolean;
  }> {
    const targetCustId = customerId || authService.getCurrentCustomer()?.id || db.getActiveCustomerId();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;

    try {
      const headers = getAddressHeaders();
      const queryParams = new URLSearchParams();
      if (targetCustId) queryParams.set('customerId', targetCustId);
      if (tgId) queryParams.set('telegramUserId', tgId);
      const queryStr = queryParams.toString() ? `?${queryParams.toString()}` : '';

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`/api/addresses${queryStr}`, {
        method: 'GET',
        credentials: 'include',
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const data = await response.json();
      if (data.success && Array.isArray(data.addresses)) {
        const addresses = filterActiveAddresses(data.addresses);
        const defaultAddress: DeliveryAddress | null =
          (data.defaultAddress &&
          data.defaultAddress.is_active !== false &&
          data.defaultAddress.is_deleted !== true &&
          addresses.some((a) => a.id === data.defaultAddress.id)
            ? data.defaultAddress
            : addresses.find((a) => a.is_default || a.isDefault)) || null;

        // Authoritatively replace local cache for this customer (zero insertAddress side effects)
        db.syncAddressesCache(targetCustId, addresses, tgId);
        persistScopedCache(targetCustId, addresses, defaultAddress);

        return { addresses, defaultAddress, fromServer: true };
      }
    } catch (err) {
      console.warn('[AddressService] Server fetch failed, using customer-scoped local cache:', err);
    }

    // Offline/error fallback ONLY — strictly scoped to targetCustId
    let addresses = filterActiveAddresses(db.getAddressesByCustomer(targetCustId, tgId));
    let defaultAddress = db.getDefaultAddress(targetCustId, tgId) || null;

    if (addresses.length === 0 && typeof window !== 'undefined' && window.localStorage) {
      const cacheKey = getScopedCacheKey(targetCustId);
      if (cacheKey) {
        try {
          const cachedRaw = localStorage.getItem(cacheKey);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (Array.isArray(cached.addresses)) {
              const cleanCached = filterActiveAddresses(cached.addresses);
              if (cleanCached.length > 0) {
                addresses = cleanCached;
                defaultAddress =
                  (cached.defaultAddress && cleanCached.some((a) => a.id === cached.defaultAddress.id)
                    ? cached.defaultAddress
                    : cleanCached.find((a) => a.is_default || a.isDefault)) || null;
                db.syncAddressesCache(targetCustId, cleanCached, tgId);
              }
            }
          }
        } catch {
          // Ignore cache parsing error
        }
      }
    }

    return { addresses, defaultAddress, fromServer: false };
  },

  /**
   * Create and permanently persist address to Server Central Database (Async).
   * Strictly server-authoritative: NEVER writes a ghost local address if the server rejects or fails.
   */
  async createAddressAsync(
    customerId: string,
    data: Partial<DeliveryAddress>,
    options?: { idempotencyKey?: string }
  ): Promise<{
    success: boolean;
    duplicate?: boolean;
    address: DeliveryAddress | null;
    addresses: DeliveryAddress[];
    defaultAddress?: DeliveryAddress | null;
    error?: string;
  }> {
    const baseHeaders = getAddressHeaders();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;
    const idempotencyKey = String(
      options?.idempotencyKey || data.idempotency_key || ''
    ).trim() || undefined;

    const headers: Record<string, string> = {
      ...baseHeaders,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    };

    const payload: Partial<DeliveryAddress> = {
      title: data.title,
      city: data.city,
      street: data.street,
      house: data.house,
      apartment: data.apartment,
      floor: data.floor,
      entrance: data.entrance,
      landmark: data.landmark,
      latitude: data.latitude,
      longitude: data.longitude,
      phone: data.phone,
      fullAddress: data.fullAddress || data.full_address,
      full_address: data.full_address || data.fullAddress,
      distanceKm: data.distanceKm,
      route_distance_km: data.route_distance_km,
      durationMinutes: data.durationMinutes,
      route_duration_minutes: data.route_duration_minutes,
      durationText: data.durationText,
      hubName: data.hubName,
      hub_name: data.hub_name,
      accuracy: data.accuracy,
      is_default: Boolean(data.is_default ?? data.isDefault),
      isDefault: Boolean(data.is_default ?? data.isDefault),
      customer_id: customerId,
      customerId,
      telegram_user_id: tgId || data.telegram_user_id || data.telegramUserId,
      telegramUserId: tgId || data.telegram_user_id || data.telegramUserId,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    };

    try {
      const res = await fetch('/api/addresses', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.address) {
        return {
          success: false,
          address: null,
          addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
          error: json.error || `Server HTTP ${res.status}`,
        };
      }

      const savedAddress: DeliveryAddress = json.address;
      const allAddresses = filterActiveAddresses(
        Array.isArray(json.addresses) && json.addresses.length > 0
          ? json.addresses
          : [savedAddress]
      );
      const defaultAddress: DeliveryAddress | null =
        (json.defaultAddress &&
        allAddresses.some((a) => a.id === json.defaultAddress.id)
          ? json.defaultAddress
          : allAddresses.find((a) => a.is_default || a.isDefault)) || null;

      db.syncAddressesCache(customerId, allAddresses, tgId);
      persistScopedCache(customerId, allAddresses, defaultAddress);

      return {
        success: true,
        duplicate: Boolean(json.duplicate),
        address: savedAddress,
        addresses: allAddresses,
        defaultAddress,
      };
    } catch (err: any) {
      console.error('[AddressService] Server save failed:', err);
      return {
        success: false,
        address: null,
        addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
        error: err?.message || 'Serverga saqlashda xatolik yuz berdi',
      };
    }
  },

  /**
   * Update existing address on Server Central Database (server-authoritative)
   */
  async updateAddress(id: string, updates: Partial<DeliveryAddress>): Promise<DeliveryAddress | null> {
    const headers = getAddressHeaders();
    const customerId = authService.getCurrentCustomer()?.id || db.getActiveCustomerId();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;

    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        return null;
      }

      const json = await res.json().catch(() => ({}));
      if (json.success && json.address) {
        if (Array.isArray(json.addresses)) {
          const clean = filterActiveAddresses(json.addresses);
          const def =
            (json.defaultAddress && clean.some((a) => a.id === json.defaultAddress.id)
              ? json.defaultAddress
              : clean.find((a) => a.is_default || a.isDefault)) || null;
          db.syncAddressesCache(customerId, clean, tgId);
          persistScopedCache(customerId, clean, def);
        } else {
          db.updateAddress(id, json.address);
        }
        return json.address;
      }
    } catch (err) {
      console.warn('[AddressService] Network update error:', err);
    }

    return null;
  },

  /**
   * Atomically mark address as default on Server Central Database
   */
  async setDefaultAddress(customerId: string, addressId: string): Promise<DeliveryAddress | null> {
    const headers = getAddressHeaders();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;

    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(addressId)}/default`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ customerId }),
      });

      if (!res.ok) {
        return null;
      }

      const json = await res.json().catch(() => ({}));
      if (json.success) {
        if (Array.isArray(json.addresses)) {
          const clean = filterActiveAddresses(json.addresses);
          const def =
            (json.defaultAddress && clean.some((a) => a.id === json.defaultAddress.id)
              ? json.defaultAddress
              : clean.find((a) => a.is_default || a.isDefault)) || null;
          db.syncAddressesCache(customerId, clean, tgId);
          persistScopedCache(customerId, clean, def);
          return def;
        }
        if (json.defaultAddress) {
          db.setDefaultAddress(addressId, customerId, tgId);
          return json.defaultAddress;
        }
      }
    } catch (err) {
      console.warn('[AddressService] Network setDefaultAddress error:', err);
    }

    return null;
  },

  /**
   * Soft-delete address on Server Central Database (with explicit nextDefaultId / clearDefault choice)
   */
  async deleteAddress(
    id: string,
    opts?: { nextDefaultId?: string; clearDefault?: boolean }
  ): Promise<{
    success: boolean;
    addresses: DeliveryAddress[];
    defaultAddress: DeliveryAddress | null;
    error?: string;
  }> {
    const headers = getAddressHeaders();
    const customerId = authService.getCurrentCustomer()?.id || db.getActiveCustomerId();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;

    const params = new URLSearchParams();
    if (opts?.nextDefaultId) params.set('nextDefaultId', opts.nextDefaultId);
    if (opts?.clearDefault) params.set('clearDefault', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';

    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(id)}${qs}`, {
        method: 'DELETE',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          nextDefaultId: opts?.nextDefaultId,
          clearDefault: opts?.clearDefault,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        return {
          success: false,
          addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
          defaultAddress: db.getDefaultAddress(customerId, tgId) || null,
          error: json.error || `Server HTTP ${res.status}`,
        };
      }

      const remaining = filterActiveAddresses(Array.isArray(json.addresses) ? json.addresses : []);
      const defaultAddress: DeliveryAddress | null =
        (json.defaultAddress && remaining.some((a) => a.id === json.defaultAddress.id)
          ? json.defaultAddress
          : remaining.find((a) => a.is_default || a.isDefault)) || null;

      db.syncAddressesCache(customerId, remaining, tgId);
      persistScopedCache(customerId, remaining, defaultAddress);

      return { success: true, addresses: remaining, defaultAddress };
    } catch (err: any) {
      console.warn('[AddressService] Network delete error:', err);
      return {
        success: false,
        addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
        defaultAddress: db.getDefaultAddress(customerId, tgId) || null,
        error: err?.message || 'Manzilni o‘chirishda xatolik yuz berdi',
      };
    }
  },

  /**
   * Restore a soft-deleted address by ID (safe Undo without creating duplicate rows)
   */
  async restoreAddress(id: string): Promise<{
    success: boolean;
    address: DeliveryAddress | null;
    addresses: DeliveryAddress[];
    defaultAddress: DeliveryAddress | null;
    error?: string;
  }> {
    const headers = getAddressHeaders();
    const customerId = authService.getCurrentCustomer()?.id || db.getActiveCustomerId();
    const tgUser = telegramService.getTelegramUser();
    const tgId = tgUser?.id ? String(tgUser.id) : undefined;

    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
        credentials: 'include',
        headers,
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        return {
          success: false,
          address: null,
          addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
          defaultAddress: db.getDefaultAddress(customerId, tgId) || null,
          error: json.error || `Server HTTP ${res.status}`,
        };
      }

      const addresses = filterActiveAddresses(Array.isArray(json.addresses) ? json.addresses : []);
      const defaultAddress: DeliveryAddress | null =
        (json.defaultAddress && addresses.some((a) => a.id === json.defaultAddress.id)
          ? json.defaultAddress
          : addresses.find((a) => a.is_default || a.isDefault)) || null;

      db.syncAddressesCache(customerId, addresses, tgId);
      persistScopedCache(customerId, addresses, defaultAddress);

      return {
        success: true,
        address: json.address || null,
        addresses,
        defaultAddress,
      };
    } catch (err: any) {
      return {
        success: false,
        address: null,
        addresses: filterActiveAddresses(db.getAddressesByCustomer(customerId, tgId)),
        defaultAddress: db.getDefaultAddress(customerId, tgId) || null,
        error: err?.message || 'Manzilni tiklab bo‘lmadi',
      };
    }
  },
};
