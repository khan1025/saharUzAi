/**
 * SAHAR.UZ Professional Product Bundles / Sets Engine (Phase 9)
 * "Sahardan arzon narxlar!"
 *
 * Implements:
 * - Server-authoritative bundle validation & pricing
 * - Stock dependency: Bundle is in-stock ONLY if all item components are in stock
 * - Bundle savings calculation (Fixed Price vs. Percentage Discount)
 * - Atomic Cart & Order snapshotting for historical integrity
 * - Margin, profit and revenue analytics across bundle items
 */

import { db } from './database';
import {
  ProductBundle,
  ProductBundleItem,
  BundleValidationResult,
  Product,
} from '../types';

export class BundleService {
  /**
   * Validates a bundle's products, stock availability, and calculated savings
   */
  public validateBundle(bundleId: string): BundleValidationResult | null {
    const bundle = db.getProductBundleById(bundleId);
    if (!bundle) return null;

    let originalTotal = 0;
    let isAllInStock = true;
    let maxAvailableQuantity = 999;
    const outOfStockItems: Array<{ productId: string; productName: string; required: number; available: number }> = [];

    (bundle.items || []).forEach((item) => {
      const product = item.product || db.getProductById(item.productId);
      const productName = product?.name_uz || product?.nameUz || `Mahsulot #${item.productId}`;
      const price = product?.price || 0;
      const stock = product ? (product.stock_quantity ?? (product as any).stockQuantity ?? 0) : 0;
      const required = item.quantity || 1;

      originalTotal += price * required;

      if (stock < required) {
        isAllInStock = false;
        outOfStockItems.push({
          productId: item.productId,
          productName,
          required,
          available: stock,
        });
      }

      const canMake = Math.floor(stock / required);
      if (canMake < maxAvailableQuantity) {
        maxAvailableQuantity = canMake;
      }
    });

    if (bundle.items.length === 0) {
      isAllInStock = false;
      maxAvailableQuantity = 0;
    }

    // Determine final bundle selling price
    let bundlePrice = bundle.bundlePrice;
    if (bundle.pricingType === 'PERCENTAGE_DISCOUNT' && bundle.discountValue) {
      const discountAmount = Math.round((originalTotal * bundle.discountValue) / 100);
      bundlePrice = Math.max(1000, originalTotal - discountAmount);
    } else if (!bundlePrice || bundlePrice <= 0) {
      bundlePrice = originalTotal;
    }

    const totalSavings = Math.max(0, originalTotal - bundlePrice);
    const savingsPercentage = originalTotal > 0 ? Math.round((totalSavings / originalTotal) * 100) : 0;

    return {
      isValid: bundle.status === 'ACTIVE' && isAllInStock,
      bundle: {
        ...bundle,
        bundlePrice,
        originalPriceTotal: originalTotal,
      },
      originalTotal,
      bundlePrice,
      totalSavings,
      savingsPercentage,
      isAllInStock,
      outOfStockItems,
      maxAvailableQuantity: Math.max(0, maxAvailableQuantity),
    };
  }

  /**
   * Calculates profit, cost, and margin for an entire bundle
   */
  public calculateBundleProfit(bundle: ProductBundle): {
    originalTotal: number;
    bundlePrice: number;
    totalCost: number;
    totalProfit: number;
    marginPercent: number;
    totalSavings: number;
    savingsPercent: number;
  } {
    let originalTotal = 0;
    let totalCost = 0;

    (bundle.items || []).forEach((item) => {
      const product = item.product || db.getProductById(item.productId);
      const price = product?.price || 0;
      const cost = (product as any)?.cost_price ?? (product as any)?.costPrice ?? Math.round(price * 0.76);
      const qty = item.quantity || 1;

      originalTotal += price * qty;
      totalCost += cost * qty;
    });

    let bundlePrice = bundle.bundlePrice;
    if (bundle.pricingType === 'PERCENTAGE_DISCOUNT' && bundle.discountValue) {
      const disc = Math.round((originalTotal * bundle.discountValue) / 100);
      bundlePrice = Math.max(1000, originalTotal - disc);
    }

    const totalProfit = bundlePrice - totalCost;
    const marginPercent =
      bundlePrice > 0 ? Number((((bundlePrice - totalCost) / bundlePrice) * 100).toFixed(1)) : 0;
    const totalSavings = Math.max(0, originalTotal - bundlePrice);
    const savingsPercent = originalTotal > 0 ? Math.round((totalSavings / originalTotal) * 100) : 0;

    return {
      originalTotal,
      bundlePrice,
      totalCost,
      totalProfit,
      marginPercent,
      totalSavings,
      savingsPercent,
    };
  }

  /**
   * Get all active bundles with detailed stock validation
   */
  public getActiveBundlesWithValidation(): Array<BundleValidationResult> {
    const bundles = db.getActiveProductBundles();
    const results: BundleValidationResult[] = [];

    bundles.forEach((b) => {
      const res = this.validateBundle(b.id);
      if (res) results.push(res);
    });

    return results;
  }
}

export const bundleService = new BundleService();
