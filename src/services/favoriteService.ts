/**
 * SAHAR.UZ Professional Favorites (Sevimlilar) Service
 * Central Backend Server Source of Truth with Relational Persistence & Analytics
 * "Sahardan arzon narxlar!"
 */

import { db } from './database';
import { FavoriteDetailed, Product } from '../types';
import { authService } from './authService';

export interface ToggleFavoriteResult {
  success: boolean;
  isFavorite: boolean;
  favorites: string[];
  count: number;
  items?: FavoriteDetailed[];
  error?: string;
}

export interface FavoritesResponse {
  success: boolean;
  customerId: string;
  favorites: string[];
  count: number;
  items?: FavoriteDetailed[];
}

export interface TopFavoritedProductStat {
  product: Product;
  favoritesCount: number;
  distinctCustomersCount: number;
}

export const favoriteService = {
  /**
   * Fetch customer favorite product IDs from central backend server with database fallback
   */
  async getFavorites(customerId: string): Promise<string[]> {
    if (!customerId) return [];

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`/api/favorites?customerId=${encodeURIComponent(customerId)}`, {
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data: FavoritesResponse = await res.json();
        if (data.success && Array.isArray(data.favorites)) {
          return data.favorites;
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Backend fetch failed, falling back to local DB cache:', err);
    }

    // Authoritative fallback
    return db.getFavorites(customerId);
  },

  /**
   * Fetch hydrated favorites detailed records (with price drop & stock details)
   */
  async getFavoritesDetailed(customerId: string): Promise<FavoriteDetailed[]> {
    if (!customerId) return [];

    try {
      const res = await fetch(`/api/favorites?customerId=${encodeURIComponent(customerId)}`, {
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
      });

      if (res.ok) {
        const data: FavoritesResponse = await res.json();
        if (data.success && Array.isArray(data.items)) {
          return data.items;
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Detailed favorites backend fetch failed, using local DB:', err);
    }

    return db.getFavoritesDetailed(customerId);
  },

  /**
   * Synchronous check if product is favorited in database
   */
  isFavorite(customerId: string, productId: string): boolean {
    if (!customerId || !productId) return false;
    const list = db.getFavorites(customerId);
    return list.includes(productId);
  },

  /**
   * Toggle favorite on central server with atomic database synchronization
   */
  async toggleFavorite(customerId: string, productId: string): Promise<ToggleFavoriteResult> {
    if (!customerId || !productId) {
      return {
        success: false,
        isFavorite: false,
        favorites: [],
        count: 0,
        error: 'Mijoz yoki mahsulot IDsi topilmadi',
      };
    }

    try {
      const res = await fetch('/api/favorites/toggle', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...authService.getCustomerAuthHeaders(),
          'X-Customer-Id': customerId,
        },
        body: JSON.stringify({ customerId, productId }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          // Track analytics event asynchronously
          this.trackFavoriteAnalytics(
            data.isFavorite ? 'favorite_added' : 'favorite_removed',
            { customerId, productId }
          );

          return {
            success: true,
            isFavorite: Boolean(data.isFavorite),
            favorites: data.favorites || [],
            count: data.count || 0,
            items: data.items,
          };
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Backend toggle API failed, applying local DB update:', err);
    }

    // Central fallback to db
    const localResult = db.toggleFavorite(customerId, productId);
    const detailed = db.getFavoritesDetailed(customerId);
    const isNowFav = localResult.isFavorite;

    this.trackFavoriteAnalytics(
      isNowFav ? 'favorite_added' : 'favorite_removed',
      { customerId, productId }
    );

    return {
      success: true,
      isFavorite: isNowFav,
      favorites: localResult.favorites,
      count: localResult.favorites.length,
      items: detailed,
    };
  },

  /**
   * Add a single product to favorites
   */
  async addFavorite(customerId: string, productId: string): Promise<ToggleFavoriteResult> {
    if (!customerId || !productId) {
      return { success: false, isFavorite: false, favorites: [], count: 0 };
    }

    try {
      const res = await fetch(`/api/favorites/${encodeURIComponent(productId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...authService.getCustomerAuthHeaders(),
          'X-Customer-Id': customerId,
        },
        body: JSON.stringify({ customerId }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          this.trackFavoriteAnalytics('favorite_added', { customerId, productId });
          return {
            success: true,
            isFavorite: true,
            favorites: data.favorites || [],
            count: data.count || 0,
            items: data.items,
          };
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Backend add API failed, using DB:', err);
    }

    const result = db.addFavorite(customerId, productId);
    this.trackFavoriteAnalytics('favorite_added', { customerId, productId });
    return {
      success: result.success,
      isFavorite: result.isFavorite,
      favorites: result.favorites,
      count: result.favorites.length,
      items: db.getFavoritesDetailed(customerId),
    };
  },

  /**
   * Remove a single product from favorites
   */
  async removeFavorite(customerId: string, productId: string): Promise<ToggleFavoriteResult> {
    if (!customerId || !productId) {
      return { success: false, isFavorite: false, favorites: [], count: 0 };
    }

    try {
      const res = await fetch(`/api/favorites/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          ...authService.getCustomerAuthHeaders(),
          'X-Customer-Id': customerId,
        },
        body: JSON.stringify({ customerId }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          this.trackFavoriteAnalytics('favorite_removed', { customerId, productId });
          return {
            success: true,
            isFavorite: false,
            favorites: data.favorites || [],
            count: data.count || 0,
            items: data.items,
          };
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Backend remove API failed, using DB:', err);
    }

    const result = db.removeFavorite(customerId, productId);
    this.trackFavoriteAnalytics('favorite_removed', { customerId, productId });
    return {
      success: result.success,
      isFavorite: false,
      favorites: result.favorites,
      count: result.favorites.length,
      items: db.getFavoritesDetailed(customerId),
    };
  },

  /**
   * Fetch Super Admin Analytics for top favorited products
   */
  async getTopFavoritesAnalytics(limit = 10): Promise<TopFavoritedProductStat[]> {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const token = authService.getAdminToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`/api/admin/analytics/favorites?limit=${limit}`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.topFavorited)) {
          return data.topFavorited;
        }
      }
    } catch (err) {
      console.warn('[FavoriteService] Admin analytics fetch error, using db:', err);
    }
    return db.getTopFavoritedProducts(limit);
  },

  /**
   * Track client favorite analytics event for conversion metrics
   */
  trackFavoriteAnalytics(
    eventType: 'favorite_added' | 'favorite_removed' | 'favorites_opened' | 'favorite_product_clicked' | 'favorite_add_to_cart',
    payload: { customerId?: string; productId?: string; metadata?: Record<string, any> }
  ): void {
    try {
      fetch('/api/analytics/favorite-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: eventType,
          customerId: payload.customerId,
          productId: payload.productId,
          metadata: payload.metadata,
          timestamp: new Date().toISOString(),
        }),
      }).catch(() => {});
    } catch {
      // Non-blocking
    }
  },
};
