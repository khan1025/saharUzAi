/**
 * SAHAR.UZ AI Recommendation Engine
 *
 * Provides real-time, cross-selling and smart complementary recommendations
 * driven by:
 * 1. Browsing history (recently viewed items & categories)
 * 2. Past orders & recurring grocery purchase patterns
 * 3. Cross-selling association rules (e.g., Tea -> Sugar/Sweets, Rice -> Oil/Meat)
 * 4. Popular trending items in related categories
 */

import { Product, Order } from '../types';
import { db } from './database';

const BROWSING_HISTORY_KEY = 'sahar_browsing_history_v1';

export interface RecommendedProduct {
  product: Product;
  score: number;
  reasonUz: string;
  reasonRu: string;
  badgeType: 'ai_pick' | 'frequently_bought' | 'recently_viewed' | 'cross_sell';
}

// Association pairs for fast grocery cross-selling
const COMPLEMENTARY_PAIRS: Record<string, { keywords: string[]; reasonUz: string; reasonRu: string }> = {
  non: { keywords: ['sut', 'qatiq', 'tuxum', 'saryog'], reasonUz: 'Non bilan ajoyib uyg‘unlik', reasonRu: 'Отлично сочетается с хлебом' },
  choy: { keywords: ['shakar', 'konfet', 'pechenye', 'novvot', 'limon'], reasonUz: 'Choy bilan birga ko‘p olinadi', reasonRu: 'Часто берут с чаем' },
  sut: { keywords: ['qatiq', 'tvorog', 'saryog', 'pishloq', 'non'], reasonUz: 'Sut mahsulotlari bilan tavsiya', reasonRu: 'Рекомендуем с молочными продуктами' },
  guruch: { keywords: ['yog', 'gosht', 'sabzi', 'piyoz', 'ziravor'], reasonUz: 'Osh tayyorlash uchun kerakli', reasonRu: 'Для приготовления плова' },
  yog: { keywords: ['un', 'shakar', 'tuxum', 'tuz'], reasonUz: 'Oshxonadagi asosiy mahsulot', reasonRu: 'Основной продукт на кухне' },
  gosht: { keywords: ['piyoz', 'ziravor', 'kartoshka', 'yog'], reasonUz: 'Go‘shtli taomlar uchun mos', reasonRu: 'Для мясных блюд' },
  kofe: { keywords: ['shakar', 'shokolad', 'sut', 'pechenye'], reasonUz: 'Kofe bilan mazali tanovul', reasonRu: 'Вкусно с кофе' },
  kir: { keywords: ['konditsioner', 'sovun', 'tozalovchi'], reasonUz: 'Uy tozaligi uchun qo‘shimcha', reasonRu: 'Для чистоты в доме' },
};

export class RecommendationEngine {
  private browsingHistory: { productId: string; timestamp: number }[] = [];

  constructor() {
    this.loadBrowsingHistory();
  }

  private loadBrowsingHistory() {
    try {
      const data = localStorage.getItem(BROWSING_HISTORY_KEY);
      if (data) {
        this.browsingHistory = JSON.parse(data);
      }
    } catch {
      this.browsingHistory = [];
    }
  }

  private saveBrowsingHistory() {
    try {
      // Keep last 30 items
      const trimmed = this.browsingHistory.slice(0, 30);
      localStorage.setItem(BROWSING_HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      // safe fallback
    }
  }

  /**
   * Track when a customer views a product
   */
  public trackView(productId: string) {
    this.browsingHistory = this.browsingHistory.filter((i) => i.productId !== productId);
    this.browsingHistory.unshift({
      productId,
      timestamp: Date.now(),
    });
    this.saveBrowsingHistory();
  }

  public getRecentViewedIds(): string[] {
    return this.browsingHistory.map((h) => h.productId);
  }

  /**
   * Generate personalized recommendations
   */
  public getRecommendations(limit = 6): RecommendedProduct[] {
    const allProducts = db.getProducts().filter((p) => p.is_available !== false);
    const orders = db.getOrders();
    const productMap = new Map<string, Product>();
    allProducts.forEach((p) => productMap.set(p.id, p));

    // 1. Collect past purchased products
    const purchasedProductIds = new Set<string>();
    orders.forEach((o) => {
      o.items.forEach((item) => purchasedProductIds.add(item.productId));
    });

    // 2. Collect recently viewed product names/categories
    const viewedIds = this.getRecentViewedIds();
    const viewedProducts = viewedIds
      .map((id) => productMap.get(id))
      .filter((p): p is Product => !!p);

    const scoredMap = new Map<string, RecommendedProduct>();

    // Strategy A: Complementary items based on browsing & orders
    const referenceProducts = [...viewedProducts, ...orders.flatMap((o) => o.items.map((i) => productMap.get(i.productId)).filter(Boolean)) as Product[]];

    for (const ref of referenceProducts) {
      if (!ref) continue;
      const refName = (ref.name_uz || ref.nameUz || '').toLowerCase();

      for (const [key, complement] of Object.entries(COMPLEMENTARY_PAIRS)) {
        if (refName.includes(key)) {
          // Find products matching keywords
          allProducts.forEach((cand) => {
            if (cand.id === ref.id) return;
            const candName = (cand.name_uz || cand.nameUz || '').toLowerCase();
            const matches = complement.keywords.some((kw) => candName.includes(kw));

            if (matches) {
              const prev = scoredMap.get(cand.id);
              const score = (prev?.score || 0) + 15;
              scoredMap.set(cand.id, {
                product: cand,
                score,
                reasonUz: complement.reasonUz,
                reasonRu: complement.reasonRu,
                badgeType: 'cross_sell',
              });
            }
          });
        }
      }
    }

    // Strategy B: Category affinity from viewed products
    const categoryCounts: Record<string, number> = {};
    viewedProducts.forEach((vp) => {
      const catId = vp.category_id || vp.categoryId;
      if (catId) categoryCounts[catId] = (categoryCounts[catId] || 0) + 1;
    });

    allProducts.forEach((cand) => {
      const catId = cand.category_id || cand.categoryId;
      if (catId && categoryCounts[catId] && !viewedIds.slice(0, 3).includes(cand.id)) {
        const prev = scoredMap.get(cand.id);
        const score = (prev?.score || 0) + categoryCounts[catId] * 8;
        if (!prev) {
          scoredMap.set(cand.id, {
            product: cand,
            score,
            reasonUz: 'Qiziqishlaringizga asoslangan tavsiya',
            reasonRu: 'Рекомендовано на основе ваших интересов',
            badgeType: 'ai_pick',
          });
        }
      }
    });

    // Strategy C: High discount & popular booster
    allProducts.forEach((cand) => {
      if (cand.is_popular || cand.isPopular || (cand.old_price && cand.old_price > cand.price)) {
        const prev = scoredMap.get(cand.id);
        const score = (prev?.score || 0) + (cand.is_popular ? 6 : 4);
        if (!prev) {
          scoredMap.set(cand.id, {
            product: cand,
            score,
            reasonUz: 'Ko‘p xarid qilinadigan mahsulot',
            reasonRu: 'Популярный выбор покупателей',
            badgeType: 'frequently_bought',
          });
        }
      }
    });

    // Sort by final score descending
    const sorted = Array.from(scoredMap.values()).sort((a, b) => b.score - a.score);

    // Fallback if low matches
    if (sorted.length < limit) {
      allProducts.slice(0, limit).forEach((p) => {
        if (!sorted.some((s) => s.product.id === p.id)) {
          sorted.push({
            product: p,
            score: 1,
            reasonUz: 'Siz uchun maxsus taklif',
            reasonRu: 'Специальное предложение',
            badgeType: 'ai_pick',
          });
        }
      });
    }

    return sorted.slice(0, limit);
  }
}

export const recommendationEngine = new RecommendationEngine();
