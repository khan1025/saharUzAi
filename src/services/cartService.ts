import { db } from './database';
import { CartItem } from '../types';
import { authService } from './authService';

export const cartService = {
  getCartItems(customerId: string): CartItem[] {
    return db.getCartItems(customerId);
  },

  setItemQuantity(customerId: string, productId: string, quantity: number, variantId?: string): CartItem[] {
    return db.setCartItemQuantity(customerId, productId, quantity, variantId);
  },

  incrementItem(customerId: string, productId: string, variantId?: string): CartItem[] {
    const items = db.getCartItems(customerId);
    const existing = items.find((i) => {
      const matchProd = i.product_id === productId || i.productId === productId;
      if (!matchProd) return false;
      const ciVarId = i.variant_id || (i as any).variantId;
      return variantId ? ciVarId === variantId : !ciVarId;
    });
    const currentQty = existing ? existing.quantity : 0;
    return db.setCartItemQuantity(customerId, productId, currentQty + 1, variantId);
  },

  decrementItem(customerId: string, productId: string, variantId?: string): CartItem[] {
    const items = db.getCartItems(customerId);
    const existing = items.find((i) => {
      const matchProd = i.product_id === productId || i.productId === productId;
      if (!matchProd) return false;
      const ciVarId = i.variant_id || (i as any).variantId;
      return variantId ? ciVarId === variantId : !ciVarId;
    });
    if (!existing) return items;
    return db.setCartItemQuantity(customerId, productId, existing.quantity - 1, variantId);
  },

  removeItem(customerId: string, productId: string, variantId?: string): CartItem[] {
    return db.setCartItemQuantity(customerId, productId, 0, variantId);
  },

  clearCart(customerId: string): void {
    db.clearCart(customerId);
  },

  calculateCartSubtotal(customerId: string): number {
    const items = db.getCartItems(customerId);
    return items.reduce((acc, item) => {
      const price = item.product?.price || item.price_at_time || 0;
      return acc + price * item.quantity;
    }, 0);
  },

  async fetchCartFromServer(customerId: string): Promise<CartItem[] | null> {
    if (!customerId) return null;
    try {
      const res = await fetch('/api/cart', {
        method: 'GET',
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.items)) {
          return data.items;
        }
      }
    } catch {
      // Offline fallback to local cache
    }
    return null;
  },

  async syncCartItemToServer(productId: string, quantity: number, variantId?: string): Promise<void> {
    try {
      await fetch('/api/cart/items', {
        method: 'PUT',
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
        body: JSON.stringify({ productId, quantity, variantId }),
      });
    } catch {
      // Non-blocking sync
    }
  },

  async syncCartBatchToServer(items: Array<{ productId: string; quantity: number; variantId?: string }>): Promise<void> {
    try {
      await fetch('/api/cart/sync', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
        body: JSON.stringify({ items }),
      });
    } catch {
      // Non-blocking sync
    }
  },

  async clearCartOnServer(): Promise<void> {
    try {
      await fetch('/api/cart', {
        method: 'DELETE',
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
      });
    } catch {
      // Non-blocking
    }
  },
};
