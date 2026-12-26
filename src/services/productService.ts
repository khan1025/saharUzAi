import { db } from './database';
import { Product, UnitType } from '../types';
import { INITIAL_PRODUCTS } from '../data/mockData';
import { searchEngine, SearchFilterParams, SearchResultPayload } from './searchEngine';
import { restockNotificationService } from './restockNotificationService';
import { authService } from './authService';
import { matchesProductSearch } from '../utils/productNameNormalizer';

export interface ProductFilterOptions {
  categoryId?: string;
  categorySlug?: string;
  searchQuery?: string;
  onlyInStock?: boolean;
  includeOutOfStock?: boolean;
  includeArchived?: boolean;
  onlyPopular?: boolean;
  onlyFeatured?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'popular' | 'price_asc' | 'price_desc' | 'discount' | 'newest';
}

export const productService = {
  searchProducts(params: SearchFilterParams): SearchResultPayload {
    return searchEngine.search(params);
  },

  getAllProducts(options?: ProductFilterOptions): Product[] {
    const shouldIncludeAll = Boolean(options?.includeArchived || options?.includeOutOfStock);
    let products = db.getProducts(shouldIncludeAll);
    if (!products || products.length === 0) {
      products = [...INITIAL_PRODUCTS];
    }

    if (!options?.includeArchived) {
      products = products.filter((p) => !p.is_variant_child && !p.isVariantChild);
    }

    if (options?.categoryId && options.categoryId !== 'all') {
      products = products.filter((p) => p.category_id === options.categoryId || p.categoryId === options.categoryId);
    }

    if (options?.categorySlug && options.categorySlug !== 'all') {
      const cat = db.getCategories().find((c) => c.slug === options.categorySlug);
      if (cat) {
        products = products.filter((p) => p.category_id === cat.id || p.categoryId === cat.id);
      }
    }

    if (options?.onlyInStock) {
      products = products.filter((p) => (p.is_available !== false && p.inStock !== false) && ((p.stock_quantity ?? p.stockQuantity ?? 0) > 0));
    }

    if (options?.onlyPopular) {
      products = products.filter((p) => p.is_popular || p.isPopular);
    }

    if (options?.onlyFeatured) {
      products = products.filter((p) => p.is_featured || p.isFeatured || (p.discount_percent && p.discount_percent > 0));
    }

    if (options?.searchQuery && options.searchQuery.trim()) {
      const q = options.searchQuery.trim();
      products = products.filter((p) => matchesProductSearch(p, q));
    }

    // Sorting
    if (options?.sortBy) {
      switch (options.sortBy) {
        case 'price_asc':
          products.sort((a, b) => a.price - b.price);
          break;
        case 'price_desc':
          products.sort((a, b) => b.price - a.price);
          break;
        case 'discount':
          products.sort((a, b) => (b.discount_percent || 0) - (a.discount_percent || 0));
          break;
        case 'newest':
          products.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
          break;
        case 'popular':
        default:
          products.sort((a, b) => (b.is_popular ? 1 : 0) - (a.is_popular ? 1 : 0));
          break;
      }
    }

    return products;
  },

  getProductById(id: string): Product | undefined {
    return db.getProductById(id);
  },

  createProduct(data: {
    category_id: string;
    name_uz: string;
    name_ru?: string;
    description_uz?: string;
    description_ru?: string;
    image: string;
    price: number;
    old_price?: number;
    unit: UnitType;
    stock_quantity: number;
    is_available?: boolean;
    is_popular?: boolean;
    is_featured?: boolean;
    sku?: string;
    barcode?: string;
    cost_price?: number;
  }): Product {
    const newProd = db.insertProduct({
      category_id: data.category_id,
      name_uz: data.name_uz.trim(),
      name_ru: (data.name_ru || data.name_uz).trim(),
      description_uz: data.description_uz || 'SAHAR.UZ sifatli mahsuloti.',
      description_ru: data.description_ru || 'Качественный продукт SAHAR.UZ.',
      image: data.image,
      price: Number(data.price),
      old_price: data.old_price ? Number(data.old_price) : undefined,
      cost_price: data.cost_price ? Number(data.cost_price) : Math.round(Number(data.price) * 0.75),
      unit: data.unit,
      stock_quantity: Number(data.stock_quantity) || 100,
      is_available: data.is_available !== undefined ? data.is_available : true,
      is_popular: !!data.is_popular,
      is_featured: !!data.is_featured,
      sku: data.sku,
      barcode: data.barcode,
    });

    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch('/api/admin/products', {
        method: 'POST',
        headers,
        body: JSON.stringify(newProd),
      })
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.product) {
            db.updateProduct(newProd.id, json.product);
            window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          }
        })
        .catch((e) => console.warn('[productService.createProduct Server Sync Notice]', e));
    }

    return newProd;
  },

  async createProductAsync(data: {
    category_id: string;
    name_uz: string;
    name_ru?: string;
    description_uz?: string;
    description_ru?: string;
    image: string;
    price: number;
    old_price?: number;
    unit: UnitType;
    stock_quantity: number;
    is_available?: boolean;
    is_popular?: boolean;
    is_featured?: boolean;
    sku?: string;
    barcode?: string;
    cost_price?: number;
  }): Promise<Product> {
    const payload = {
      category_id: data.category_id,
      name_uz: data.name_uz.trim(),
      name_ru: (data.name_ru || data.name_uz).trim(),
      description_uz: data.description_uz || 'SAHAR.UZ sifatli mahsuloti.',
      description_ru: data.description_ru || 'Качественный продукт SAHAR.UZ.',
      image: data.image,
      price: Number(data.price),
      old_price: data.old_price ? Number(data.old_price) : undefined,
      cost_price: data.cost_price ? Number(data.cost_price) : Math.round(Number(data.price) * 0.75),
      unit: data.unit,
      stock_quantity: Number(data.stock_quantity) || 100,
      is_available: data.is_available !== undefined ? data.is_available : true,
      is_popular: !!data.is_popular,
      is_featured: !!data.is_featured,
      sku: data.sku,
      barcode: data.barcode,
    };

    try {
      const headers = authService.getAdminAuthHeaders();
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.product) {
          db.insertProduct(json.product);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          }
          return json.product;
        }
      }
    } catch (err) {
      console.warn('[productService.createProductAsync Network Warning]', err);
    }

    // Local fallback if offline
    return db.insertProduct(payload);
  },

  updateProduct(id: string, updates: Partial<Product>): Product | null {
    const existing = db.getProductById(id);
    const oldStock = existing?.stock_quantity ?? 0;
    const res = db.updateProduct(id, updates);
    if (res && updates.stock_quantity !== undefined) {
      const newStock = Number(updates.stock_quantity);
      restockNotificationService.handleStockIncrease(res, oldStock, newStock);
    }

    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(updates),
      })
        .then((r) => r.json())
        .then((json) => {
          if (json.success && json.product) {
            db.updateProduct(id, json.product);
            window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          }
        })
        .catch((e) => console.warn('[productService.updateProduct Server Sync Notice]', e));
    }

    return res;
  },

  deleteProduct(id: string): boolean {
    const res = db.deleteProduct(id);

    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers,
      }).catch((e) => console.warn('[productService.deleteProduct Server Sync Notice]', e));
    }

    return res;
  },

  archiveProduct(id: string, reason?: string, by?: string): boolean {
    const res = db.archiveProduct(id, reason, by);
    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ reason, by }),
      })
        .then(() => window.dispatchEvent(new CustomEvent('sahar:products-updated')))
        .catch((e) => console.warn('[productService.archiveProduct Server Sync Notice]', e));
    }
    return res;
  },

  unarchiveProduct(id: string, by?: string): boolean {
    const res = db.unarchiveProduct(id, by);
    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}/unarchive`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ by }),
      })
        .then(() => window.dispatchEvent(new CustomEvent('sahar:products-updated')))
        .catch((e) => console.warn('[productService.unarchiveProduct Server Sync Notice]', e));
    }
    return res;
  },

  restoreProduct(id: string, by?: string): boolean {
    const res = db.restoreProduct(id, by);
    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}/restore`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ by }),
      })
        .then(() => window.dispatchEvent(new CustomEvent('sahar:products-updated')))
        .catch((e) => console.warn('[productService.restoreProduct Server Sync Notice]', e));
    }
    return res;
  },

  setCustomerVisibility(id: string, visibility: 'VISIBLE' | 'HIDDEN'): boolean {
    const res = db.setProductCustomerVisibility(id, visibility);
    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ customer_visibility: visibility, customerVisibility: visibility }),
      })
        .then(() => window.dispatchEvent(new CustomEvent('sahar:products-updated')))
        .catch((e) => console.warn('[productService.setCustomerVisibility Server Sync Notice]', e));
    }
    return res;
  },

  toggleAvailability(id: string): Product | null {
    const prod = db.getProductById(id);
    if (!prod) return null;
    const newAvail = !prod.is_available;
    return this.updateProduct(id, { is_available: newAvail });
  },

  updateStock(id: string, quantity: number): Product | null {
    const existing = db.getProductById(id);
    const oldStock = existing?.stock_quantity ?? 0;
    const res = db.updateProduct(id, { stock_quantity: quantity, is_available: quantity > 0 });
    if (res) {
      restockNotificationService.handleStockIncrease(res, oldStock, quantity);
    }
    if (typeof window !== 'undefined') {
      const headers = authService.getAdminAuthHeaders();
      fetch(`/api/admin/products/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ stock_quantity: quantity, is_available: quantity > 0 }),
      }).catch((e) => console.warn('[productService.updateStock Server Sync Notice]', e));
    }
    return res;
  },

  async fetchProductsFromServer(): Promise<Product[]> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const headers = authService.getAdminAuthHeaders();
      const res = await fetch('/api/products', { signal: controller.signal, headers });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.products) && data.products.length > 0) {
          db.syncProducts(data.products);
          return data.products;
        }
      }
    } catch {
      // offline fallback
    }
    const current = db.getProducts();
    return current && current.length > 0 ? current : [...INITIAL_PRODUCTS];
  },
};
