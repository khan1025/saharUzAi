/**
 * SAHAR.UZ Centralized Pricing & Profit Management Engine (Phase 21)
 * "Sahardan arzon narxlar!"
 *
 * Implements authoritative price & cost management, profit & margin calculation,
 * historical price snapshotting, audit logs, RBAC permissions, and privacy filters.
 */

import {
  Product,
  OrderItem,
  Order,
  AdminUser,
  AdminPermission,
  PriceStatus,
  PriceHistoryEntry,
  ProductPricingAnalysis,
  ProductPricingOverview,
  ProfitAnalyticsSummary,
  BulkPriceUpdatePayload,
  PriceChangeReason,
} from '../types';
import { db } from './database';

export class PricingService {
  /**
   * Calculate unit gross profit, margin %, markup %, and price status
   * Uses safe integer math and avoids division-by-zero errors.
   */
  public calculateProductProfit(
    sellingPrice: number,
    costPrice: number,
    lowMarginThreshold: number = 10
  ): {
    unitGrossProfit: number;
    profitMarginPercent: number;
    markupPercent: number;
    status: PriceStatus;
  } {
    const sell = Math.round(Number(sellingPrice) || 0);
    const cost = Math.round(Number(costPrice) || 0);

    const unitGrossProfit = sell - cost;

    // Profit margin = ((Selling Price - Cost Price) / Selling Price) * 100
    const profitMarginPercent =
      sell > 0 ? Number((((sell - cost) / sell) * 100).toFixed(2)) : 0;

    // Markup = ((Selling Price - Cost Price) / Cost Price) * 100
    const markupPercent =
      cost > 0 ? Number((((sell - cost) / cost) * 100).toFixed(2)) : 0;

    let status: PriceStatus = 'healthy';

    if (sell <= 0 || cost <= 0) {
      status = 'unpriced';
    } else if (sell < cost) {
      status = 'negative_profit';
    } else if (sell === cost) {
      status = 'zero_profit';
    } else if (profitMarginPercent < lowMarginThreshold) {
      status = 'low_margin';
    } else {
      status = 'healthy';
    }

    return {
      unitGrossProfit,
      profitMarginPercent,
      markupPercent,
      status,
    };
  }

  /**
   * Check if an admin user has a required permission
   */
  public hasPermission(
    user: AdminUser | null | undefined,
    permission: AdminPermission
  ): boolean {
    if (!user) return false;
    if (user.role === 'super_admin') return true;

    // Super Admin has all permissions
    if (user.permissions && user.permissions.includes(permission)) {
      return true;
    }

    // Default permissions based on standard roles
    if (user.role === 'manager') {
      const managerAllowed: AdminPermission[] = [
        'pricing.read',
        'pricing.update',
        'cost_price.read',
        'profit.read',
        'pricing.bulk_update',
        'inventory.manage',
        'orders.manage',
        'catalog.manage',
      ];
      return managerAllowed.includes(permission);
    }

    if (user.role === 'operator') {
      const operatorAllowed: AdminPermission[] = [
        'pricing.read',
        'orders.manage',
        'catalog.manage',
      ];
      return operatorAllowed.includes(permission);
    }

    return false;
  }

  /**
   * Customer Privacy Guard: Strip confidential cost & profit data from product response
   */
  public sanitizeProductForCustomer(product: Product): Product {
    const sanitized = { ...product };
    delete (sanitized as any).cost_price;
    delete (sanitized as any).costPrice;
    delete (sanitized as any).purchasePrice;
    delete (sanitized as any).supplier_name;
    delete (sanitized as any).supplier_code;
    delete (sanitized as any).profit;
    delete (sanitized as any).profitMargin;
    return sanitized;
  }

  private isSuperAdmin(user: AdminUser): boolean {
    if (user.role === 'super_admin') return true;
    const envId = (typeof process !== 'undefined' && (process.env?.SUPER_ADMIN_ID || process.env?.SUPER_ADMIN_TELEGRAM_ID) || '').trim();
    return Boolean(envId && String(user.telegram_id || '').trim() === envId);
  }

  public canViewCostPrice(user: AdminUser | null | undefined): boolean {
    if (!user) return false;
    if (this.isSuperAdmin(user)) return true;
    const perms = user.permissions || [];
    return perms.includes('PRODUCT_COST_VIEW') || perms.includes('cost_price.read');
  }

  public canEditCostPrice(user: AdminUser | null | undefined): boolean {
    if (!user) return false;
    if (this.isSuperAdmin(user)) return true;
    const perms = user.permissions || [];
    return perms.includes('PRODUCT_COST_EDIT') || perms.includes('cost_price.update');
  }

  public canViewProfit(user: AdminUser | null | undefined): boolean {
    if (!user) return false;
    if (this.isSuperAdmin(user)) return true;
    const perms = user.permissions || [];
    return perms.includes('PROFIT_VIEW') || perms.includes('profit.read');
  }

  public canViewFinance(user: AdminUser | null | undefined): boolean {
    if (!user) return false;
    if (this.isSuperAdmin(user)) return true;
    const perms = user.permissions || [];
    return perms.includes('FINANCE_VIEW') || perms.includes('pricing.read');
  }

  public sanitizeProductForUser(product: Product, user?: AdminUser | null): Product {
    if (!user) return this.sanitizeProductForCustomer(product);
    const canCost = this.canViewCostPrice(user);
    const canProfit = this.canViewProfit(user);

    const sanitized = { ...product };
    if (!canCost) {
      delete (sanitized as any).cost_price;
      delete (sanitized as any).costPrice;
      delete (sanitized as any).purchasePrice;
      delete (sanitized as any).supplier_name;
      delete (sanitized as any).supplier_code;
    }
    if (!canProfit) {
      delete (sanitized as any).profit;
      delete (sanitized as any).profitMargin;
      delete (sanitized as any).unitGrossProfit;
      delete (sanitized as any).profitMarginPercent;
      delete (sanitized as any).markupPercent;
    }
    return sanitized;
  }

  /**
   * Customer Privacy Guard: Strip confidential cost & profit data from order item response
   */
  public sanitizeOrderItemForCustomer(item: OrderItem): OrderItem {
    const sanitized = { ...item };
    delete sanitized.unit_cost_snapshot;
    delete sanitized.unitCost;
    delete sanitized.unit_profit_snapshot;
    delete sanitized.unitProfit;
    delete sanitized.total_profit;
    delete sanitized.totalProfit;
    return sanitized;
  }

  /**
   * Get rich pricing analysis for a single product
   */
  public getProductPricing(productId: string): ProductPricingAnalysis | null {
    const product = db.getProductById(productId);
    if (!product) return null;

    const categories = db.getCategories();
    const category = categories.find((c) => c.id === product.category_id || c.id === product.categoryId);

    const costPrice = product.cost_price !== undefined ? product.cost_price : (product.costPrice || 0);
    const sellingPrice = product.price;
    const threshold = product.low_margin_threshold || 10;

    const { unitGrossProfit, profitMarginPercent, markupPercent, status } =
      this.calculateProductProfit(sellingPrice, costPrice, threshold);

    const stock = product.stock_quantity !== undefined ? product.stock_quantity : (product.stockQuantity || 0);
    const stockCostValue = stock * costPrice;
    const stockSellingValue = stock * sellingPrice;
    const stockPotentialProfit = stock * unitGrossProfit;

    return {
      productId: product.id,
      productNameUz: product.name_uz || product.nameUz || '',
      productNameRu: product.name_ru || product.nameRu,
      sku: product.sku || `SKU-${product.id.replace('prod-', '').toUpperCase()}`,
      barcode: product.barcode || `47800${product.id.replace(/\D/g, '').padEnd(8, '0').slice(0, 8)}`,
      image: product.image,
      categoryName: category?.name_uz || category?.nameUz || 'Boshqa',
      costPrice,
      sellingPrice,
      oldPrice: product.old_price || product.oldPrice,
      unitGrossProfit,
      profitMarginPercent,
      markupPercent,
      status,
      isAvailable: product.is_available !== false && product.inStock !== false,
      stockQuantity: stock,
      stockCostValue,
      stockSellingValue,
      stockPotentialProfit,
      cashbackPercent: product.cashback_percent !== undefined ? product.cashback_percent : (product.cashbackPercent || 2),
      lowMarginThreshold: threshold,
      priceVersion: product.price_version || 1,
      effectiveAt: product.effective_at,
      updatedAt: product.updated_at,
    };
  }

  /**
   * Get full pricing overview metrics for admin dashboard
   */
  public getPricingOverview(): ProductPricingOverview {
    const products = db.getProducts();

    let totalInventoryCost = 0;
    let totalInventorySellingValue = 0;
    let potentialGrossProfit = 0;
    let marginSum = 0;
    let healthyCount = 0;
    let lowMarginCount = 0;
    let zeroProfitCount = 0;
    let negativeProfitCount = 0;
    let unpricedCount = 0;

    for (const prod of products) {
      const cost = prod.cost_price !== undefined ? prod.cost_price : (prod.costPrice || 0);
      const sell = prod.price || 0;
      const stock = prod.stock_quantity !== undefined ? prod.stock_quantity : (prod.stockQuantity || 0);
      const threshold = prod.low_margin_threshold || 10;

      const { profitMarginPercent, status } = this.calculateProductProfit(sell, cost, threshold);

      totalInventoryCost += stock * cost;
      totalInventorySellingValue += stock * sell;
      potentialGrossProfit += stock * (sell - cost);
      marginSum += profitMarginPercent;

      if (status === 'healthy') healthyCount++;
      else if (status === 'low_margin') lowMarginCount++;
      else if (status === 'zero_profit') zeroProfitCount++;
      else if (status === 'negative_profit') negativeProfitCount++;
      else if (status === 'unpriced') unpricedCount++;
    }

    const averageMargin = products.length > 0 ? Number((marginSum / products.length).toFixed(2)) : 0;

    return {
      totalProductsCount: products.length,
      totalInventoryCost,
      totalInventorySellingValue,
      potentialGrossProfit,
      averageMargin,
      healthyCount,
      lowMarginCount,
      zeroProfitCount,
      negativeProfitCount,
      unpricedCount,
    };
  }

  /**
   * Get all products with pricing analysis & optional filtering
   */
  public getAllProductsPricing(options?: {
    categoryId?: string;
    status?: PriceStatus | 'all';
    searchQuery?: string;
    sortBy?: 'margin_asc' | 'margin_desc' | 'profit_asc' | 'profit_desc' | 'price_asc' | 'price_desc' | 'name';
  }): ProductPricingAnalysis[] {
    const products = db.getProducts();
    let analysisList: ProductPricingAnalysis[] = [];

    for (const prod of products) {
      const item = this.getProductPricing(prod.id);
      if (item) analysisList.push(item);
    }

    // Filter by Category
    if (options?.categoryId && options.categoryId !== 'all') {
      const targetCategory = db.getCategoryById(options.categoryId);
      if (targetCategory) {
        analysisList = analysisList.filter((item) => {
          const p = db.getProductById(item.productId);
          return p?.category_id === targetCategory.id || p?.categoryId === targetCategory.id;
        });
      }
    }

    // Filter by Price Status
    if (options?.status && options.status !== 'all') {
      analysisList = analysisList.filter((item) => item.status === options.status);
    }

    // Search query filter
    if (options?.searchQuery && options.searchQuery.trim()) {
      const q = options.searchQuery.toLowerCase().trim();
      analysisList = analysisList.filter(
        (item) =>
          item.productNameUz.toLowerCase().includes(q) ||
          (item.productNameRu && item.productNameRu.toLowerCase().includes(q)) ||
          (item.sku && item.sku.toLowerCase().includes(q)) ||
          (item.barcode && item.barcode.includes(q))
      );
    }

    // Sorting
    if (options?.sortBy) {
      switch (options.sortBy) {
        case 'margin_asc':
          analysisList.sort((a, b) => a.profitMarginPercent - b.profitMarginPercent);
          break;
        case 'margin_desc':
          analysisList.sort((a, b) => b.profitMarginPercent - a.profitMarginPercent);
          break;
        case 'profit_asc':
          analysisList.sort((a, b) => a.unitGrossProfit - b.unitGrossProfit);
          break;
        case 'profit_desc':
          analysisList.sort((a, b) => b.unitGrossProfit - a.unitGrossProfit);
          break;
        case 'price_asc':
          analysisList.sort((a, b) => a.sellingPrice - b.sellingPrice);
          break;
        case 'price_desc':
          analysisList.sort((a, b) => b.sellingPrice - a.sellingPrice);
          break;
        case 'name':
        default:
          analysisList.sort((a, b) => a.productNameUz.localeCompare(b.productNameUz));
          break;
      }
    }

    return analysisList;
  }

  /**
   * Update a product's price, cost price, and record audit history
   */
  public updateProductPricing(
    productId: string,
    payload: {
      sellingPrice?: number;
      costPrice?: number;
      oldPrice?: number;
      cashbackPercent?: number;
      lowMarginThreshold?: number;
      effectiveAt?: string;
      reason: string;
      comment?: string;
    },
    user: AdminUser
  ): {
    success: boolean;
    product?: Product;
    historyEntry?: PriceHistoryEntry;
    error?: string;
    warning?: string;
  } {
    // 1. Permission check
    if (!this.hasPermission(user, 'pricing.update')) {
      return { success: false, error: 'Narxlarni o‘zgartirish uchun ruxsat berilmagan (pricing.update required)' };
    }

    if (payload.costPrice !== undefined && !this.hasPermission(user, 'cost_price.update') && user.role !== 'super_admin') {
      return { success: false, error: 'Tannarxni o‘zgartirish uchun ruxsat berilmagan (cost_price.update required)' };
    }

    // 2. Fetch existing product
    const product = db.getProductById(productId);
    if (!product) {
      return { success: false, error: 'Mahsulot topilmadi' };
    }

    const oldCost = product.cost_price !== undefined ? product.cost_price : (product.costPrice || 0);
    const oldSelling = product.price;

    const newSelling = payload.sellingPrice !== undefined ? Math.round(Number(payload.sellingPrice)) : oldSelling;
    const newCost = payload.costPrice !== undefined ? Math.round(Number(payload.costPrice)) : oldCost;

    // 3. Validation
    if (newSelling <= 0) {
      return { success: false, error: 'Sotuv narxi 0 dan katta bo‘lishi shart' };
    }
    if (newCost < 0) {
      return { success: false, error: 'Tannarx 0 yoki undan katta bo‘lishi shart' };
    }

    let warning: string | undefined;
    if (newSelling < newCost) {
      warning = 'DIQQAT: Mahsulot sotuv narxi tannarxidan past (zarar bilan sotilmoqda)!';
    } else if (newSelling === newCost) {
      warning = 'DIQQAT: Mahsulot tannarxida sotilmoqda (foyda 0 so‘m)!';
    }

    const oldProfit = oldSelling - oldCost;
    const newProfit = newSelling - newCost;

    const oldMargin = oldSelling > 0 ? Number((((oldSelling - oldCost) / oldSelling) * 100).toFixed(2)) : 0;
    const newMargin = newSelling > 0 ? Number((((newSelling - newCost) / newSelling) * 100).toFixed(2)) : 0;

    const now = new Date().toISOString();
    const historyId = `prc-hist-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    // 4. Create Price History Entry
    const historyEntry: PriceHistoryEntry = {
      id: historyId,
      product_id: product.id,
      product_name: product.name_uz || product.nameUz || 'Mahsulot',
      product_name_ru: product.name_ru || product.nameRu,
      sku: product.sku,
      old_cost_price: oldCost,
      new_cost_price: newCost,
      old_selling_price: oldSelling,
      new_selling_price: newSelling,
      old_margin: oldMargin,
      new_margin: newMargin,
      old_profit: oldProfit,
      new_profit: newProfit,
      changed_by: user.name || user.username,
      changed_by_id: user.id,
      changed_by_role: user.role,
      reason: payload.reason || 'Narx qayta ko‘rib chiqildi',
      comment: payload.comment,
      created_at: now,
      effective_at: payload.effectiveAt || now,
    };

    // 5. Update Product in Database
    const currentVersion = product.price_version || 1;
    const updatedProduct = db.updateProduct(product.id, {
      price: newSelling,
      cost_price: newCost,
      costPrice: newCost,
      old_price: payload.oldPrice !== undefined ? Math.round(Number(payload.oldPrice)) : product.old_price,
      oldPrice: payload.oldPrice !== undefined ? Math.round(Number(payload.oldPrice)) : product.oldPrice,
      cashback_percent: payload.cashbackPercent !== undefined ? Number(payload.cashbackPercent) : product.cashback_percent,
      low_margin_threshold: payload.lowMarginThreshold !== undefined ? Number(payload.lowMarginThreshold) : product.low_margin_threshold,
      effective_at: payload.effectiveAt || now,
      price_version: currentVersion + 1,
      updated_at: now,
    });

    // 6. Save history to database engine
    db.insertPriceHistory(historyEntry);

    return {
      success: true,
      product: updatedProduct || undefined,
      historyEntry,
      warning,
    };
  }

  /**
   * Bulk Price Update: update selling prices or cost prices for a collection of products
   */
  public bulkUpdatePricing(
    payload: BulkPriceUpdatePayload,
    user: AdminUser
  ): {
    success: boolean;
    updatedCount: number;
    entries: PriceHistoryEntry[];
    error?: string;
  } {
    if (!this.hasPermission(user, 'pricing.bulk_update') && user.role !== 'super_admin') {
      return { success: false, updatedCount: 0, entries: [], error: 'Ommaviy narx yangilash uchun ruxsat berilmagan' };
    }

    let targetProducts = db.getProducts();

    if (payload.categoryId && payload.categoryId !== 'all') {
      targetProducts = targetProducts.filter(
        (p) => p.category_id === payload.categoryId || p.categoryId === payload.categoryId
      );
    }

    if (payload.productIds && payload.productIds.length > 0) {
      const idSet = new Set(payload.productIds);
      targetProducts = targetProducts.filter((p) => idSet.has(p.id));
    }

    if (targetProducts.length === 0) {
      return { success: false, updatedCount: 0, entries: [], error: 'Yangilash uchun mahsulotlar topilmadi' };
    }

    const entries: PriceHistoryEntry[] = [];
    const now = new Date().toISOString();

    for (const prod of targetProducts) {
      const oldSelling = prod.price;
      const oldCost = prod.cost_price !== undefined ? prod.cost_price : (prod.costPrice || 0);

      let newSelling = oldSelling;
      let newCost = oldCost;

      // Calculate adjustments based on payload type
      if (payload.target === 'selling_price' || payload.target === 'both') {
        if (payload.type === 'percentage') {
          newSelling = Math.round(oldSelling * (1 + payload.value / 100));
        } else if (payload.type === 'fixed_amount') {
          newSelling = Math.round(oldSelling + payload.value);
        } else if (payload.type === 'target_margin') {
          // Desired margin %: sellingPrice = costPrice / (1 - targetMargin / 100)
          const targetMargin = Math.min(95, Math.max(1, payload.value));
          newSelling = Math.round(oldCost / (1 - targetMargin / 100));
        }
      }

      if (payload.target === 'cost_price' || payload.target === 'both') {
        if (payload.type === 'percentage') {
          newCost = Math.round(oldCost * (1 + payload.value / 100));
        } else if (payload.type === 'fixed_amount') {
          newCost = Math.round(oldCost + payload.value);
        }
      }

      // Apply rounding
      if (payload.rounding === '100') {
        newSelling = Math.round(newSelling / 100) * 100;
        newCost = Math.round(newCost / 100) * 100;
      } else if (payload.rounding === '500') {
        newSelling = Math.round(newSelling / 500) * 500;
        newCost = Math.round(newCost / 500) * 500;
      } else if (payload.rounding === '1000') {
        newSelling = Math.round(newSelling / 1000) * 1000;
        newCost = Math.round(newCost / 1000) * 1000;
      }

      newSelling = Math.max(100, newSelling);
      newCost = Math.max(0, newCost);

      const oldMargin = oldSelling > 0 ? Number((((oldSelling - oldCost) / oldSelling) * 100).toFixed(2)) : 0;
      const newMargin = newSelling > 0 ? Number((((newSelling - newCost) / newSelling) * 100).toFixed(2)) : 0;

      const historyEntry: PriceHistoryEntry = {
        id: `prc-bulk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        product_id: prod.id,
        product_name: prod.name_uz || prod.nameUz || 'Mahsulot',
        product_name_ru: prod.name_ru || prod.nameRu,
        sku: prod.sku,
        old_cost_price: oldCost,
        new_cost_price: newCost,
        old_selling_price: oldSelling,
        new_selling_price: newSelling,
        old_margin: oldMargin,
        new_margin: newMargin,
        old_profit: oldSelling - oldCost,
        new_profit: newSelling - newCost,
        changed_by: user.name || user.username,
        changed_by_id: user.id,
        changed_by_role: user.role,
        reason: payload.reason || 'Ommaviy narx yangilanishi',
        comment: payload.comment,
        created_at: now,
      };

      db.updateProduct(prod.id, {
        price: newSelling,
        cost_price: newCost,
        costPrice: newCost,
        price_version: (prod.price_version || 1) + 1,
        updated_at: now,
      });

      db.insertPriceHistory(historyEntry);
      entries.push(historyEntry);
    }

    return {
      success: true,
      updatedCount: entries.length,
      entries,
    };
  }

  /**
   * Get Price Change Audit History
   */
  public getPriceHistory(productId?: string, limit = 50): PriceHistoryEntry[] {
    return db.getPriceHistory(productId, limit);
  }

  /**
   * Get Authoritative Profit Analytics from real orders and historical snapshots
   */
  public getProfitAnalytics(period: 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all' = 'all'): ProfitAnalyticsSummary {
    const orders = db.getOrders();
    const now = new Date();

    // Filter orders by period (completed or active orders)
    const validOrders = orders.filter((ord) => {
      if (ord.status === 'Bekor qilindi') return false;
      if (period === 'all') return true;

      const orderDate = new Date(ord.created_at || (ord as any).createdAt || '');
      const diffDays = (now.getTime() - orderDate.getTime()) / (1000 * 3600 * 24);

      if (period === 'today') return diffDays <= 1;
      if (period === 'week') return diffDays <= 7;
      if (period === 'month') return diffDays <= 30;
      if (period === 'quarter') return diffDays <= 90;
      if (period === 'year') return diffDays <= 365;
      return true;
    });

    let totalRevenue = 0;
    let totalCOGS = 0;
    let totalUnitsSold = 0;

    const productSalesMap: Record<
      string,
      {
        productId: string;
        productName: string;
        image: string;
        unitsSold: number;
        revenue: number;
        cogs: number;
        grossProfit: number;
      }
    > = {};

    for (const ord of validOrders) {
      totalRevenue += ord.subtotal || (ord.total - (ord.delivery_fee || 0));

      const items = ord.items || [];
      for (const item of items) {
        const qty = item.quantity || 1;
        const sellingPrice = item.price_snapshot || item.price || 0;

        // If historical cost was saved use it; otherwise fallback to product cost or standard 78% baseline
        const product = db.getProductById(item.product_id || item.productId || '');
        const costPrice =
          item.unit_cost_snapshot !== undefined
            ? item.unit_cost_snapshot
            : product?.cost_price !== undefined
            ? product.cost_price
            : Math.round(sellingPrice * 0.78 / 100) * 100;

        const lineRevenue = sellingPrice * qty;
        const lineCOGS = costPrice * qty;
        const lineProfit = lineRevenue - lineCOGS;

        totalCOGS += lineCOGS;
        totalUnitsSold += qty;

        const pId = item.product_id || item.productId || 'unknown';
        if (!productSalesMap[pId]) {
          productSalesMap[pId] = {
            productId: pId,
            productName: item.product_name_snapshot || item.nameUz || product?.name_uz || 'Mahsulot',
            image: item.image_snapshot || item.image || product?.image || '',
            unitsSold: 0,
            revenue: 0,
            cogs: 0,
            grossProfit: 0,
          };
        }

        productSalesMap[pId].unitsSold += qty;
        productSalesMap[pId].revenue += lineRevenue;
        productSalesMap[pId].cogs += lineCOGS;
        productSalesMap[pId].grossProfit += lineProfit;
      }
    }

    const totalGrossProfit = totalRevenue - totalCOGS;
    const grossMarginPercent =
      totalRevenue > 0 ? Number(((totalGrossProfit / totalRevenue) * 100).toFixed(2)) : 0;
    const averageOrderProfit =
      validOrders.length > 0 ? Math.round(totalGrossProfit / validOrders.length) : 0;

    // Top Profitable Products
    const topProfitableProducts = Object.values(productSalesMap)
      .map((p) => ({
        ...p,
        marginPercent: p.revenue > 0 ? Number(((p.grossProfit / p.revenue) * 100).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.grossProfit - a.grossProfit)
      .slice(0, 10);

    // Low margin & Negative profit catalog warnings
    const allProducts = this.getAllProductsPricing();
    const lowMarginProducts = allProducts
      .filter((p) => p.status === 'low_margin')
      .map((p) => ({
        productId: p.productId,
        productName: p.productNameUz,
        image: p.image,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        unitProfit: p.unitGrossProfit,
        marginPercent: p.profitMarginPercent,
      }))
      .slice(0, 10);

    const negativeProfitProducts = allProducts
      .filter((p) => p.status === 'negative_profit')
      .map((p) => ({
        productId: p.productId,
        productName: p.productNameUz,
        image: p.image,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        unitLoss: Math.abs(p.unitGrossProfit),
        marginPercent: p.profitMarginPercent,
      }))
      .slice(0, 10);

    return {
      period,
      totalRevenue,
      totalCOGS,
      totalGrossProfit,
      grossMarginPercent,
      totalUnitsSold,
      ordersCount: validOrders.length,
      averageOrderProfit,
      topProfitableProducts,
      lowMarginProducts,
      negativeProfitProducts,
    };
  }
}

export const pricingService = new PricingService();
