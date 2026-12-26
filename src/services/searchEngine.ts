/**
 * SAHAR.UZ Professional Product Search & Filter Engine
 * "Sahardan arzon narxlar!"
 *
 * Implements:
 * 1. Multilingual Tokenization (Uzbek Latin/Cyrillic, Russian, English)
 * 2. Brand & Product Phonetic Aliases (Coca/Koka/Кока, Non/Нон/Хлеб, etc.)
 * 3. Typo-Tolerance via Levenshtein Distance & Normalized Substrings
 * 4. Multi-field Weighted Scoring (Title, Category, Brand, Description, SKU)
 * 5. Dynamic Filtering (Category, Min/Max Price, In-stock, Discounts)
 * 6. Sales-backed & Relevance Sorting (Most Sold, Price Low/High, Rating, Newest)
 * 7. Search Analytics & Missing Product Intelligence
 */

import { Product, Category, Order } from '../types';
import { db } from './database';
import { matchesProductSearch } from '../utils/productNameNormalizer';

export type SearchSortOption =
  | 'popular'
  | 'price_asc'
  | 'price_desc'
  | 'newest'
  | 'rating'
  | 'discount';

export interface SearchFilterParams {
  query?: string;
  categoryId?: string;
  categorySlug?: string;
  minPrice?: number;
  maxPrice?: number;
  onlyInStock?: boolean;
  onlyDiscount?: boolean;
  onlyPopular?: boolean;
  includeArchived?: boolean; // For admin search
  sortBy?: SearchSortOption;
  page?: number;
  limit?: number;
}

export interface SearchResultPayload {
  query: string;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  products: Product[];
  appliedFilters: {
    categoryId?: string;
    categorySlug?: string;
    minPrice?: number;
    maxPrice?: number;
    onlyInStock?: boolean;
    onlyDiscount?: boolean;
    sortBy: SearchSortOption;
  };
  suggestedProducts?: Product[];
  didYouMean?: string;
}

export interface SearchAnalyticsEvent {
  id: string;
  type: 'search_started' | 'search_query' | 'search_result_view' | 'search_no_result' | 'search_product_clicked' | 'notify_request';
  query?: string;
  resultsCount?: number;
  productId?: string;
  productName?: string;
  customerId?: string;
  telegramId?: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

// In-memory analytics event store for dashboard inspection
const searchEventsLog: SearchAnalyticsEvent[] = [];

// Cyrillic to Latin mapping for Uzbek/Russian
const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j',
  з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu',
  я: 'ya', ў: 'o', ғ: 'g', қ: 'q', ҳ: 'h',
};

// Brand & semantic synonym dictionary for groceries
const SYNONYM_DICTIONARY: Record<string, string[]> = {
  coca: ['coca', 'koka', 'кола', 'кока', 'cocacola', 'coca-cola', 'кока-кола', 'ichimlik'],
  koka: ['coca', 'koka', 'кола', 'кока', 'cocacola', 'coca-cola', 'ichimlik'],
  cocacola: ['coca', 'koka', 'кола', 'кока', 'coca-cola', 'ichimlik'],
  cola: ['coca', 'koka', 'pepsi', 'кола', 'кока', 'газировка', 'ichimlik'],
  pepsi: ['pepsi', 'пепси', 'cola', 'кола', 'ichimlik'],
  fanta: ['fanta', 'фанта', 'apelsin', 'ichimlik'],
  sprite: ['sprite', 'спрайт', 'limon', 'ichimlik'],
  non: ['non', 'нон', 'tandir', 'lepeshka', 'лепешка', 'хлеб', 'issiq non', 'buxanka'],
  tandir: ['non', 'tandir', 'нон', 'тандыр', 'lepeshka', 'лепешка'],
  xleb: ['non', 'хлеб', 'нон', 'лепешка'],
  kartoshka: ['kartoshka', 'картошка', 'kartofel', 'картофель', 'qizil kartoshka', 'oq kartoshka'],
  piyoz: ['piyoz', 'пиёз', 'luk', 'лук', 'shirin piyoz'],
  semechka: ['semechka', 'семечки', 'pista', 'писта', 'djidji', 'подсолнух', 'orexi'],
  pista: ['semechka', 'семечки', 'pista', 'писта', 'djidji'],
  fairy: ['fairy', 'фери', 'фэйри', 'idish yuvish', 'gel', 'гель', 'yuvish'],
  domestos: ['domestos', 'доместос', 'dezinfeksiya', 'xlor', 'tozalash'],
  ariel: ['ariel', 'ариель', 'kapsula', 'капсулы', 'kir yuvish', 'pods'],
  kapsula: ['kapsula', 'капсулы', 'ariel', 'fairy', 'pods', 'kir yuvish', 'yuvish'],
  shirinlik: ['shirinlik', 'сладости', 'shokolad', 'шоколад', 'konfet', 'holva', 'pechenye'],
  shokolad: ['shokolad', 'шоколад', 'alpen', 'snickers', 'oreo', 'chocolates'],
  alpen: ['alpen', 'alpengold', 'альпен', 'альпен гольд', 'shokolad'],
  snickers: ['snickers', 'snikers', 'сникерс', 'batonchik', 'shokolad'],
  oreo: ['oreo', 'орео', 'pechenye', 'печенье', 'biskvit'],
  banan: ['banan', 'банан', 'бананы', 'meva', 'фрукты'],
  olma: ['olma', 'яблоко', 'яблоки', 'qizil olma', 'meva'],
  anor: ['anor', 'гранат', 'fargona', 'meva'],
  meva: ['mevalar', 'фрукты', 'olma', 'banan', 'anor'],
  ichimlik: ['ichimliklar', 'напитки', 'coca', 'fanta', 'sprite', 'pepsi', 'gazli'],
};

/**
 * Normalize raw input string into lowercase Latin alphanumeric tokens
 */
export function normalizeSearchString(text: string): string {
  if (!text) return '';
  let str = text.toLowerCase().trim();

  // Replace common Uzbek apostrophe variants (o', g', etc.)
  str = str.replace(/['`‘ʼʻ]/g, '');

  // Convert Cyrillic letters to Latin
  let converted = '';
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    converted += CYRILLIC_TO_LATIN[char] !== undefined ? CYRILLIC_TO_LATIN[char] : char;
  }

  // Remove non-alphanumeric punctuation except spaces and digits
  return converted.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Calculate Levenshtein distance between two normalized tokens
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Score a product against search tokens
 */
function calculateProductSearchScore(
  product: Product,
  queryTokens: string[],
  normalizedFullQuery: string,
  rawQuery: string = ''
): number {
  const nameUz = normalizeSearchString(product.nameUz || (product as any).name_uz || '');
  const nameRu = normalizeSearchString(product.nameRu || (product as any).name_ru || '');
  const descUz = normalizeSearchString(product.descriptionUz || (product as any).description_uz || '');
  const descRu = normalizeSearchString(product.descriptionRu || (product as any).description_ru || '');
  const catSlug = normalizeSearchString(product.categorySlug || (product as any).category_slug || '');
  const slug = normalizeSearchString(product.slug || product.id || '');
  const barcode = (product.barcode || '').toLowerCase().trim();
  const sku = (product.sku || '').toLowerCase().trim();
  const cleanFullQuery = normalizedFullQuery.replace(/\s+/g, '');

  let score = 0;

  // 0. Universal Latin <-> Cyrillic search matching (SAHAR.UZ Universal Normalizer)
  if (rawQuery && matchesProductSearch(product, rawQuery)) {
    score += 180;
  }

  // 1. Exact barcode match -> top priority
  if (barcode && cleanFullQuery && (barcode === cleanFullQuery || barcode.includes(cleanFullQuery))) {
    score += 250;
  }

  // Exact SKU match
  if (sku && cleanFullQuery && (sku === cleanFullQuery || sku.includes(cleanFullQuery))) {
    score += 200;
  }

  // 2. Exact full query phrase match
  if (nameUz.includes(normalizedFullQuery) || nameRu.includes(normalizedFullQuery)) {
    score += 120;
    if (nameUz.startsWith(normalizedFullQuery) || nameRu.startsWith(normalizedFullQuery)) {
      score += 50;
    }
  }

  // 3. Token by token matching with weights & typo-tolerance
  for (const token of queryTokens) {
    if (token.length < 2) continue;

    let tokenMatched = false;

    // Check direct barcode / sku match
    if (barcode && token.length >= 3 && barcode.includes(token)) {
      score += 150;
      tokenMatched = true;
    }
    if (sku && token.length >= 3 && sku.includes(token)) {
      score += 120;
      tokenMatched = true;
    }

    // Check direct name match
    if (nameUz.includes(token) || nameRu.includes(token)) {
      score += 40;
      tokenMatched = true;
      if (nameUz.split(' ').some((w) => w.startsWith(token)) || nameRu.split(' ').some((w) => w.startsWith(token))) {
        score += 20;
      }
    }

    // Check slug or category
    if (catSlug.includes(token) || slug.includes(token)) {
      score += 25;
      tokenMatched = true;
    }

    // Check descriptions
    if (descUz.includes(token) || descRu.includes(token)) {
      score += 15;
      tokenMatched = true;
    }

    // Check Synonyms & Aliases
    const synonyms = SYNONYM_DICTIONARY[token];
    if (synonyms) {
      for (const syn of synonyms) {
        const normSyn = normalizeSearchString(syn);
        if (nameUz.includes(normSyn) || nameRu.includes(normSyn) || descUz.includes(normSyn) || descRu.includes(normSyn) || catSlug.includes(normSyn)) {
          score += 35;
          tokenMatched = true;
          break;
        }
      }
    }

    // Check Typo / Levenshtein if no direct match and token length >= 4
    if (!tokenMatched && token.length >= 4) {
      const allProductWords = [...nameUz.split(' '), ...nameRu.split(' ')].filter((w) => w.length >= 3);
      for (const word of allProductWords) {
        const maxAllowedDist = token.length > 5 ? 2 : 1;
        const dist = levenshteinDistance(token, word);
        if (dist <= maxAllowedDist) {
          score += 25 - dist * 5;
          tokenMatched = true;
          break;
        }
      }
    }
  }

  // Boost for popular, featured, and high rating items if query matched
  if (score > 0) {
    if (product.isPopular || (product as any).is_popular) score += 10;
    if (product.isFeatured || (product as any).is_featured || product.isSpecialOffer) score += 5;
    if (product.rating && product.rating >= 4.8) score += 5;
  }

  return score;
}

/**
 * Real order statistics map to rank "Eng ko'p sotilgan" (Most sold) accurately
 */
function getProductSalesCountMap(): Record<string, number> {
  const map: Record<string, number> = {};
  try {
    const orders = db.getOrders();
    for (const ord of orders) {
      // Exclude cancelled orders from sales calculation
      if (ord.status === 'Bekor qilindi') continue;

      if (Array.isArray(ord.items)) {
        for (const item of ord.items) {
          const pId = item.productId || item.product_id;
          if (pId) {
            map[pId] = (map[pId] || 0) + (Number(item.quantity) || 1);
          }
        }
      }
    }
  } catch {
    // safe fallback
  }
  return map;
}

export const searchEngine = {
  /**
   * Main Search & Filter execution engine
   */
  search(params: SearchFilterParams = {}): SearchResultPayload {
    const rawQuery = (params.query || '').trim();
    const normalizedQuery = normalizeSearchString(rawQuery);
    const queryTokens = normalizedQuery.split(' ').filter(Boolean);

    let allProducts = db.getProducts(params.includeArchived);
    if (!params.includeArchived) {
      allProducts = allProducts.filter((p) => !p.is_variant_child && !p.isVariantChild);
    }
    const categories = db.getCategories();
    const salesMap = getProductSalesCountMap();

    // 1. Initial Category Filter
    if (params.categoryId && params.categoryId !== 'all') {
      allProducts = allProducts.filter(
        (p) => p.category_id === params.categoryId || p.categoryId === params.categoryId
      );
    } else if (params.categorySlug && params.categorySlug !== 'all') {
      const foundCat = categories.find((c) => c.slug === params.categorySlug);
      if (foundCat) {
        allProducts = allProducts.filter(
          (p) => p.category_id === foundCat.id || p.categoryId === foundCat.id
        );
      }
    }

    // 2. Price Range Filter
    if (typeof params.minPrice === 'number' && !isNaN(params.minPrice) && params.minPrice > 0) {
      allProducts = allProducts.filter((p) => p.price >= params.minPrice!);
    }
    if (typeof params.maxPrice === 'number' && !isNaN(params.maxPrice) && params.maxPrice > 0) {
      allProducts = allProducts.filter((p) => p.price <= params.maxPrice!);
    }

    // 3. Stock Filter
    if (params.onlyInStock) {
      allProducts = allProducts.filter(
        (p) =>
          (p.is_available !== false && (p.inStock !== false)) &&
          (p.stock_quantity !== undefined ? p.stock_quantity > 0 : (p.stockQuantity ?? 10) > 0)
      );
    }

    // 4. Discount Filter
    if (params.onlyDiscount) {
      allProducts = allProducts.filter(
        (p) =>
          (p.oldPrice && p.oldPrice > p.price) ||
          (p.old_price && p.old_price > p.price) ||
          (p.discount_percent && p.discount_percent > 0)
      );
    }

    // 5. Query Scoring & Filtering
    let matchedProducts: { product: Product; score: number }[] = [];

    if (queryTokens.length > 0) {
      for (const prod of allProducts) {
        const score = calculateProductSearchScore(prod, queryTokens, normalizedQuery, rawQuery);
        if (score > 0) {
          matchedProducts.push({ product: prod, score });
        }
      }
    } else {
      matchedProducts = allProducts.map((p) => ({ product: p, score: 10 }));
    }

    // 6. Sorting
    const sortBy = params.sortBy || 'popular';
    matchedProducts.sort((a, b) => {
      switch (sortBy) {
        case 'price_asc':
          return a.product.price - b.product.price;
        case 'price_desc':
          return b.product.price - a.product.price;
        case 'newest': {
          const timeA = new Date(a.product.created_at || (a.product as any).createdAt || 0).getTime();
          const timeB = new Date(b.product.created_at || (b.product as any).createdAt || 0).getTime();
          return timeB - timeA;
        }
        case 'rating': {
          const ratA = a.product.rating || 4.5;
          const ratB = b.product.rating || 4.5;
          return ratB - ratA;
        }
        case 'discount': {
          const discA = a.product.discount_percent || (a.product.oldPrice ? ((a.product.oldPrice - a.product.price) / a.product.oldPrice) * 100 : 0);
          const discB = b.product.discount_percent || (b.product.oldPrice ? ((b.product.oldPrice - b.product.price) / b.product.oldPrice) * 100 : 0);
          return discB - discA;
        }
        case 'popular':
        default: {
          // If search query is present, score has major weight, modulated by real sales
          if (queryTokens.length > 0) {
            const scoreDiff = b.score - a.score;
            if (Math.abs(scoreDiff) > 15) return scoreDiff;
          }
          const salesA = salesMap[a.product.id] || ((a.product.isPopular || (a.product as any).is_popular) ? 10 : 0);
          const salesB = salesMap[b.product.id] || ((b.product.isPopular || (b.product as any).is_popular) ? 10 : 0);
          if (salesB !== salesA) return salesB - salesA;
          return (b.product.rating || 4.8) - (a.product.rating || 4.8);
        }
      }
    });

    const finalProducts = matchedProducts.map((m) => m.product);

    // 7. Pagination
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(params.limit) || 30));
    const total = finalProducts.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const paginatedProducts = finalProducts.slice((page - 1) * limit, page * limit);

    // 8. No-Result Suggestions (if zero results)
    let suggestedProducts: Product[] | undefined;
    if (finalProducts.length === 0 && rawQuery.length > 0) {
      // Find top popular or relevant products
      const fallbackList = db.getProducts();
      suggestedProducts = fallbackList
        .filter((p) => p.isPopular || (p as any).is_popular || p.isSpecialOffer)
        .slice(0, 6);

      // Record no result event
      this.trackEvent({
        type: 'search_no_result',
        query: rawQuery,
        resultsCount: 0,
      });
    } else if (rawQuery.length > 0) {
      this.trackEvent({
        type: 'search_result_view',
        query: rawQuery,
        resultsCount: total,
      });
    }

    return {
      query: rawQuery,
      total,
      page,
      limit,
      totalPages,
      products: paginatedProducts,
      appliedFilters: {
        categoryId: params.categoryId,
        categorySlug: params.categorySlug,
        minPrice: params.minPrice,
        maxPrice: params.maxPrice,
        onlyInStock: params.onlyInStock,
        onlyDiscount: params.onlyDiscount,
        sortBy,
      },
      suggestedProducts,
    };
  },

  /**
   * Log analytics events
   */
  trackEvent(data: Omit<SearchAnalyticsEvent, 'id' | 'timestamp'>): void {
    const event: SearchAnalyticsEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...data,
    };
    searchEventsLog.unshift(event);
    if (searchEventsLog.length > 1000) {
      searchEventsLog.pop();
    }
  },

  /**
   * Get search analytics overview for Super Admin
   */
  getAnalyticsSummary(): {
    totalSearches: number;
    topQueries: Array<{ query: string; count: number }>;
    noResultQueries: Array<{ query: string; count: number; lastSearched: string }>;
    recentEvents: SearchAnalyticsEvent[];
  } {
    const queryCounts: Record<string, number> = {};
    const noResultMap: Record<string, { count: number; lastSearched: string }> = {};

    let totalSearches = 0;

    for (const ev of searchEventsLog) {
      if (ev.query && (ev.type === 'search_query' || ev.type === 'search_result_view' || ev.type === 'search_no_result')) {
        totalSearches++;
        const q = ev.query.trim().toLowerCase();
        queryCounts[q] = (queryCounts[q] || 0) + 1;

        if (ev.type === 'search_no_result') {
          if (!noResultMap[q]) {
            noResultMap[q] = { count: 1, lastSearched: ev.timestamp };
          } else {
            noResultMap[q].count++;
            noResultMap[q].lastSearched = ev.timestamp;
          }
        }
      }
    }

    const topQueries = Object.entries(queryCounts)
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const noResultQueries = Object.entries(noResultMap)
      .map(([query, data]) => ({ query, count: data.count, lastSearched: data.lastSearched }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      totalSearches,
      topQueries,
      noResultQueries,
      recentEvents: searchEventsLog.slice(0, 20),
    };
  },

  /**
   * Save customer notification request when out-of-stock or missing product is requested
   */
  requestProductNotification(productNameOrQuery: string, contactPhone?: string): boolean {
    this.trackEvent({
      type: 'notify_request',
      query: productNameOrQuery,
      metadata: { contactPhone },
    });
    return true;
  },
};
