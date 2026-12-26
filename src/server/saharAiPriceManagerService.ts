import { db } from '../services/database';
import { getTashkentDateString } from '../utils/tashkentDate';
import type { PriceHistoryEntry, Product } from '../types';
import type {
  PriceRoundingDirection,
  PriceRoundingMode,
  SmartPriceChangePreviewItem,
  SmartPricePreviewReport,
} from './saharAiTypes';

export function roundPriceValue(
  rawPrice: number,
  step: PriceRoundingMode = 'NONE',
  direction: PriceRoundingDirection = 'nearest'
): number {
  const clean = Math.max(0, Number(rawPrice) || 0);
  if (step === 'NONE') return Math.round(clean);
  const stepNum = Number(step);
  if (!stepNum || stepNum <= 1) return Math.round(clean);
  if (direction === 'up') return Math.ceil(clean / stepNum) * stepNum;
  if (direction === 'down') return Math.floor(clean / stepNum) * stepNum;
  return Math.round(clean / stepNum) * stepNum;
}

export function calculateMarginAndMarkup(sellingPrice: number, costPrice?: number): {
  grossMarginPercent: number | null;
  markupPercent: number | null;
} {
  const sell = Number(sellingPrice) || 0;
  const cost = Number(costPrice) || 0;
  if (sell <= 0 || cost <= 0) {
    return { grossMarginPercent: null, markupPercent: null };
  }
  const grossMarginPercent = Math.round(((sell - cost) / sell) * 1000) / 10;
  const markupPercent = Math.round(((sell - cost) / cost) * 1000) / 10;
  return { grossMarginPercent, markupPercent };
}

function getActivePromotedProductIds(): Map<string, string> {
  const now = Date.now();
  const promos = db.getPromotions().filter((p) => {
    if (!p.isActive && p.status !== 'ACTIVE') return false;
    const start = p.startAt ? new Date(p.startAt).getTime() : 0;
    const end = p.endAt ? new Date(p.endAt).getTime() : Infinity;
    return now >= start && now <= end;
  });

  const map = new Map<string, string>();
  for (const pr of promos) {
    const ids = (pr as any).productIds || (pr as any).targetProductIds || [];
    if (Array.isArray(ids)) {
      for (const pid of ids) {
        map.set(String(pid), pr.nameUz || pr.nameRu || pr.badgeTextUz || 'Faol aksiya');
      }
    }
  }
  return map;
}

function estimateMonthlyUnitsForProduct(productId: string): number {
  const cutoff = Date.now() - 30 * 86400_000;
  let total = 0;
  for (const o of db.getOrders()) {
    if (String(o.status).toLowerCase().includes('bekor')) continue;
    if (new Date(o.created_at || (o as any).createdAt || 0).getTime() < cutoff) continue;
    for (const it of o.items || []) {
      if (String(it.product_id || it.productId) === productId) {
        total += Number(it.quantity || 0);
      }
    }
  }
  for (const s of db.getOfflineSales()) {
    if (s.status === 'CANCELLED' || s.status === 'REFUNDED') continue;
    if (new Date(s.device_created_at || s.createdAt || 0).getTime() < cutoff) continue;
    for (const it of s.items || []) {
      if (String(it.productId) === productId) total += Number(it.quantity || 0);
    }
  }
  return total;
}

function buildPreviewItem(
  product: Product,
  newSellingPriceRaw: number,
  roundingStep: PriceRoundingMode,
  roundingDirection: PriceRoundingDirection,
  promoMap: Map<string, string>,
  categoryNameMap: Map<string, string>
): SmartPriceChangePreviewItem {
  const oldSellingPrice = Math.round(Number(product.price || 0));
  const cost = Number(product.cost_price ?? product.costPrice ?? 0);
  const costReliable = cost > 0;
  const newSellingPrice = roundPriceValue(newSellingPriceRaw, roundingStep, roundingDirection);

  const priceDiffAmount = newSellingPrice - oldSellingPrice;
  const priceDiffPercent =
    oldSellingPrice > 0 ? Math.round((priceDiffAmount / oldSellingPrice) * 1000) / 10 : 0;

  const oldMetrics = calculateMarginAndMarkup(oldSellingPrice, cost);
  const newMetrics = calculateMarginAndMarkup(newSellingPrice, cost);
  const threshold = Number(product.low_margin_threshold || 10);

  const promotionNote = promoMap.get(product.id);
  const hasActivePromotion = Boolean(promotionNote) || Boolean((product.old_price || 0) > product.price);
  const effectivePromoNote = promotionNote || ((product.old_price || 0) > product.price ? 'Chegirma narx (old_price) faol' : undefined);

  const ruleViolations: string[] = [];
  if (newSellingPrice <= 0) {
    ruleViolations.push('Sotuv narxi 0 dan katta bo‘lishi shart');
  }
  if (costReliable && newSellingPrice < cost) {
    ruleViolations.push(`Yangi narx (${newSellingPrice.toLocaleString()}) tannarxdan (${cost.toLocaleString()}) past!`);
  } else if (costReliable && newSellingPrice === cost) {
    ruleViolations.push('Nol foyda: yangi narx tannarxga teng');
  } else if (newMetrics.grossMarginPercent !== null && newMetrics.grossMarginPercent < threshold) {
    ruleViolations.push(`Past marja (${newMetrics.grossMarginPercent}% < ${threshold}%)`);
  }
  if (oldSellingPrice > 0 && Math.abs(priceDiffPercent) >= 50) {
    ruleViolations.push(`Katta narx sakrashi (${priceDiffPercent > 0 ? '+' : ''}${priceDiffPercent}%) — qayta tekshiring`);
  }

  const unchanged = newSellingPrice === oldSellingPrice;
  const marginReduced =
    oldMetrics.grossMarginPercent !== null &&
    newMetrics.grossMarginPercent !== null &&
    newMetrics.grossMarginPercent < oldMetrics.grossMarginPercent - 0.1;

  const catId = product.category_id || product.categoryId;

  return {
    productId: product.id,
    productName: product.name_uz || product.nameUz || product.id,
    barcode: product.barcode,
    sku: product.sku,
    brand: product.brand,
    categoryId: catId,
    categoryName: catId ? categoryNameMap.get(catId) : undefined,
    priceVersion: product.price_version || 1,
    hasActivePromotion,
    promotionNote: effectivePromoNote,
    previousPurchaseCost: product.last_purchase_cost,
    purchaseCost: costReliable ? cost : undefined,
    costReliable,
    oldSellingPrice,
    newSellingPrice,
    priceDiffAmount,
    priceDiffPercent,
    oldGrossMarginPercent: oldMetrics.grossMarginPercent,
    newGrossMarginPercent: newMetrics.grossMarginPercent,
    newMarkupPercent: newMetrics.markupPercent,
    valid: newSellingPrice > 0 && !(costReliable && newSellingPrice < cost),
    unchanged,
    marginReduced,
    ruleViolations,
  };
}

function finalizePreviewReport(params: {
  scopeType: SmartPricePreviewReport['scopeType'];
  scopeLabel: string;
  adjustmentDescription: string;
  roundingStep: PriceRoundingMode;
  roundingDirection: PriceRoundingDirection;
  items: SmartPriceChangePreviewItem[];
  missingIdentifiers?: string[];
  duplicateIdentifiers?: string[];
  clarificationNeeded?: string;
}): SmartPricePreviewReport {
  const { items } = params;
  const affected = items.filter((i) => !i.unchanged);
  const unchangedCount = items.filter((i) => i.unchanged).length;
  const invalidCount = items.filter((i) => !i.valid).length;
  const reducedMarginCount = items.filter((i) => i.marginReduced).length;
  const ruleViolationCount = items.filter((i) => i.ruleViolations.length > 0).length;

  let monthlyDelta = 0;
  let hasSalesSignal = false;
  for (const it of affected) {
    const units = estimateMonthlyUnitsForProduct(it.productId);
    if (units > 0) {
      hasSalesSignal = true;
      monthlyDelta += units * it.priceDiffAmount;
    }
  }

  return {
    id: `aiprv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    scopeType: params.scopeType,
    scopeLabel: params.scopeLabel,
    adjustmentDescription: params.adjustmentDescription,
    roundingStep: params.roundingStep,
    roundingDirection: params.roundingDirection,
    summary: {
      totalMatched: items.length,
      affectedCount: affected.length,
      unchangedCount,
      invalidCount,
      reducedMarginCount,
      ruleViolationCount,
      missingIdentifiers: params.missingIdentifiers || [],
      duplicateIdentifiers: params.duplicateIdentifiers || [],
      estimatedMonthlyRevenueDeltaUzs: hasSalesSignal ? Math.round(monthlyDelta) : null,
    },
    items,
    clarificationNeeded: params.clarificationNeeded,
    createdAt: new Date().toISOString(),
  };
}

function getAllActiveProducts(): Product[] {
  return db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');
}

function getCategoryMap(): { byId: Map<string, string>; list: ReturnType<typeof db.getCategories> } {
  const list = db.getCategories(true);
  const byId = new Map<string, string>();
  for (const c of list) {
    byId.set(c.id, c.name_uz || c.nameUz || c.id);
  }
  return { byId, list };
}

function collectCategoryIdsWithChildren(rootCategoryId: string, includeSubcategories: boolean): Set<string> {
  const categories = db.getCategories(true);
  const result = new Set<string>([rootCategoryId]);
  if (!includeSubcategories) return result;
  let added = true;
  while (added) {
    added = false;
    for (const c of categories) {
      const parentId = (c as any).parent_id || (c as any).parentId;
      if (parentId && result.has(parentId) && !result.has(c.id)) {
        result.add(c.id);
        added = true;
      }
    }
  }
  return result;
}

export interface PriceAdjustmentSpec {
  mode: 'FIXED_PRICE' | 'PERCENT_CHANGE' | 'FIXED_DELTA' | 'TARGET_MARGIN' | 'TARGET_MARKUP';
  value: number;
  roundingStep?: PriceRoundingMode;
  roundingDirection?: PriceRoundingDirection;
}

function computeAdjustedPrice(product: Product, spec: PriceAdjustmentSpec): number {
  const oldPrice = Number(product.price || 0);
  const cost = Number(product.cost_price ?? product.costPrice ?? 0);

  switch (spec.mode) {
    case 'FIXED_PRICE':
      return spec.value;
    case 'PERCENT_CHANGE':
      return oldPrice * (1 + spec.value / 100);
    case 'FIXED_DELTA':
      return oldPrice + spec.value;
    case 'TARGET_MARGIN': {
      // SellingPrice = Cost / (1 - Margin%/100)
      if (cost <= 0 || spec.value >= 95) return oldPrice;
      return cost / (1 - spec.value / 100);
    }
    case 'TARGET_MARKUP': {
      // SellingPrice = Cost * (1 + Markup%/100)
      if (cost <= 0) return oldPrice;
      return cost * (1 + spec.value / 100);
    }
    default:
      return oldPrice;
  }
}

export function previewBulkPriceChange(params: {
  scopeType: 'INDIVIDUAL' | 'BRAND' | 'CATEGORY' | 'BULK_CSV' | 'COST_BASED';
  productQuery?: string;
  brand?: string;
  categoryId?: string;
  categoryQuery?: string;
  includeSubcategories?: boolean;
  excludeProductIds?: string[];
  excludeNames?: string[];
  csvText?: string;
  rows?: Array<{ identifier?: string; productId?: string; barcode?: string; sku?: string; newPrice: number }>;
  adjustment?: PriceAdjustmentSpec;
}): SmartPricePreviewReport {
  const products = getAllActiveProducts();
  const promoMap = getActivePromotedProductIds();
  const { byId: categoryNameMap, list: categories } = getCategoryMap();
  const roundingStep = params.adjustment?.roundingStep || 'NONE';
  const roundingDirection = params.adjustment?.roundingDirection || 'nearest';

  const excludedIds = new Set((params.excludeProductIds || []).map((x) => String(x)));
  const excludedNamesLower = (params.excludeNames || []).map((x) => x.toLowerCase().trim()).filter(Boolean);
  const isExcluded = (p: Product) => {
    if (excludedIds.has(p.id)) return true;
    const n = (p.name_uz || p.nameUz || '').toLowerCase();
    return excludedNamesLower.some((ex) => n.includes(ex));
  };

  // A. BULK / CSV
  if (params.scopeType === 'BULK_CSV') {
    const parsedRows: Array<{ identifier: string; newPrice: number }> = [];
    if (Array.isArray(params.rows)) {
      for (const r of params.rows) {
        const ident = String(r.identifier || r.productId || r.barcode || r.sku || '').trim();
        if (ident) parsedRows.push({ identifier: ident, newPrice: Number(r.newPrice) });
      }
    } else if (params.csvText) {
      const lines = params.csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (let idx = 0; idx < lines.length; idx++) {
        const parts = lines[idx].split(/[;,\t]/).map((c) => c.trim().replace(/^["']|["']$/g, ''));
        if (parts.length < 2) continue;
        // Skip header row if second column isn't numeric
        const num = Number(parts[1].replace(/\s/g, ''));
        if (idx === 0 && !isFinite(num)) continue;
        parsedRows.push({ identifier: parts[0], newPrice: num });
      }
    }

    const seenIdentifiers = new Map<string, number>();
    const duplicateIdentifiers: string[] = [];
    const missingIdentifiers: string[] = [];
    const items: SmartPriceChangePreviewItem[] = [];

    for (const row of parsedRows) {
      const key = row.identifier.toLowerCase();
      seenIdentifiers.set(key, (seenIdentifiers.get(key) || 0) + 1);
      if (seenIdentifiers.get(key)! > 1) {
        if (!duplicateIdentifiers.includes(row.identifier)) duplicateIdentifiers.push(row.identifier);
        continue;
      }
      const match = products.find(
        (p) =>
          p.id.toLowerCase() === key ||
          (p.barcode && p.barcode.trim().toLowerCase() === key) ||
          (p.sku && p.sku.trim().toLowerCase() === key)
      );
      if (!match) {
        missingIdentifiers.push(row.identifier);
        continue;
      }
      if (isExcluded(match)) continue;
      items.push(buildPreviewItem(match, row.newPrice, roundingStep, roundingDirection, promoMap, categoryNameMap));
    }

    return finalizePreviewReport({
      scopeType: 'BULK_CSV',
      scopeLabel: `CSV / Jadval yuklash (${parsedRows.length} qator)`,
      adjustmentDescription: `Ommaviy narx yuklash (yaxlitlash: ${roundingStep})`,
      roundingStep,
      roundingDirection,
      items,
      missingIdentifiers,
      duplicateIdentifiers,
      clarificationNeeded:
        missingIdentifiers.length > 0
          ? `${missingIdentifiers.length} ta identifikator bazada topilmadi: ${missingIdentifiers.slice(0, 5).join(', ')}`
          : undefined,
    });
  }

  // B. INDIVIDUAL
  if (params.scopeType === 'INDIVIDUAL') {
    const q = String(params.productQuery || '').trim().toLowerCase();
    const matched = products.filter(
      (p) =>
        p.id.toLowerCase() === q ||
        (p.barcode && p.barcode.trim().toLowerCase() === q) ||
        (p.sku && p.sku.trim().toLowerCase() === q) ||
        (p.name_uz || '').toLowerCase().includes(q) ||
        (p.name_ru || '').toLowerCase().includes(q)
    );
    const items = matched
      .filter((p) => !isExcluded(p))
      .slice(0, 20)
      .map((p) =>
        buildPreviewItem(
          p,
          params.adjustment ? computeAdjustedPrice(p, params.adjustment) : p.price,
          roundingStep,
          roundingDirection,
          promoMap,
          categoryNameMap
        )
      );

    return finalizePreviewReport({
      scopeType: 'INDIVIDUAL',
      scopeLabel: `Mahsulot: ${params.productQuery || '-'}`,
      adjustmentDescription: params.adjustment
        ? `${params.adjustment.mode}: ${params.adjustment.value}`
        : 'Narx ko‘rish',
      roundingStep,
      roundingDirection,
      items,
      clarificationNeeded: items.length === 0 ? `"${params.productQuery}" bo‘yicha mahsulot topilmadi.` : undefined,
    });
  }

  // C. BRAND
  if (params.scopeType === 'BRAND') {
    const bq = String(params.brand || '').trim().toLowerCase();
    const matched = products.filter((p) => {
      if (isExcluded(p)) return false;
      const brand = (p.brand || '').toLowerCase();
      const name = (p.name_uz || p.nameUz || '').toLowerCase();
      return (brand && brand.includes(bq)) || name.includes(bq);
    });
    const items = matched.map((p) =>
      buildPreviewItem(
        p,
        params.adjustment ? computeAdjustedPrice(p, params.adjustment) : p.price,
        roundingStep,
        roundingDirection,
        promoMap,
        categoryNameMap
      )
    );
    return finalizePreviewReport({
      scopeType: 'BRAND',
      scopeLabel: `Brend: ${params.brand}`,
      adjustmentDescription: params.adjustment ? `${params.adjustment.mode} (${params.adjustment.value})` : 'Brend bo‘yicha narx',
      roundingStep,
      roundingDirection,
      items,
      clarificationNeeded: items.length === 0 ? `"${params.brand}" brendida mahsulot topilmadi.` : undefined,
    });
  }

  // D. CATEGORY
  if (params.scopeType === 'CATEGORY') {
    let catId = params.categoryId;
    let catLabel = params.categoryQuery || catId || 'Kategoriya';
    if (!catId && params.categoryQuery) {
      const cq = params.categoryQuery.toLowerCase().trim();
      const cat = categories.find(
        (c) =>
          c.id.toLowerCase() === cq ||
          (c.name_uz || c.nameUz || '').toLowerCase().includes(cq) ||
          (c.name_ru || c.nameRu || '').toLowerCase().includes(cq)
      );
      if (cat) {
        catId = cat.id;
        catLabel = cat.name_uz || cat.nameUz || cat.id;
      }
    } else if (catId && categoryNameMap.has(catId)) {
      catLabel = categoryNameMap.get(catId)!;
    }

    const validCats = catId ? collectCategoryIdsWithChildren(catId, params.includeSubcategories !== false) : new Set<string>();
    const matched = catId
      ? products.filter((p) => !isExcluded(p) && validCats.has(String(p.category_id || p.categoryId || '')))
      : [];

    const items = matched.map((p) =>
      buildPreviewItem(
        p,
        params.adjustment ? computeAdjustedPrice(p, params.adjustment) : p.price,
        roundingStep,
        roundingDirection,
        promoMap,
        categoryNameMap
      )
    );
    return finalizePreviewReport({
      scopeType: 'CATEGORY',
      scopeLabel: `Kategoriya: ${catLabel}`,
      adjustmentDescription: params.adjustment ? `${params.adjustment.mode} (${params.adjustment.value})` : 'Kategoriya narxlari',
      roundingStep,
      roundingDirection,
      items,
      clarificationNeeded: items.length === 0 ? `"${catLabel}" kategoriyasida mos mahsulot topilmadi.` : undefined,
    });
  }

  // E. COST_BASED
  const matched = products
    .filter((p) => !isExcluded(p) && Number(p.cost_price ?? p.costPrice ?? 0) > 0)
    .filter((p) => {
      if (params.brand && !(p.brand || '').toLowerCase().includes(params.brand.toLowerCase())) return false;
      if (params.categoryId && String(p.category_id || p.categoryId) !== params.categoryId) return false;
      if (params.productQuery && !(p.name_uz || '').toLowerCase().includes(params.productQuery.toLowerCase())) return false;
      return true;
    })
    .slice(0, 60);

  const spec: PriceAdjustmentSpec = params.adjustment || { mode: 'TARGET_MARGIN', value: 20, roundingStep, roundingDirection };
  const items = matched.map((p) =>
    buildPreviewItem(p, computeAdjustedPrice(p, spec), roundingStep, roundingDirection, promoMap, categoryNameMap)
  );

  return finalizePreviewReport({
    scopeType: 'COST_BASED',
    scopeLabel: 'Tannarx asosida narx tavsiyasi',
    adjustmentDescription:
      spec.mode === 'TARGET_MARGIN'
        ? `Maqsadli marja: ${spec.value}% (Yaxlitlash: ${roundingStep})`
        : `Maqsadli ustama (markup): ${spec.value}% (Yaxlitlash: ${roundingStep})`,
    roundingStep,
    roundingDirection,
    items,
  });
}

export function parseAndPreviewNaturalPriceCommand(text: string): SmartPricePreviewReport {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();

  // Rounding
  let roundingStep: PriceRoundingMode = 'NONE';
  if (/(1\s*000|1000)\s*(so‘m|som|ga)?\s*(gacha\s*)?yaxlit|округл.*1000/i.test(lower)) roundingStep = '1000';
  else if (/500\s*(so‘m|som|ga)?\s*(gacha\s*)?yaxlit|округл.*500/i.test(lower)) roundingStep = '500';
  else if (/100\s*(so‘m|som|ga)?\s*(gacha\s*)?yaxlit|округл.*100/i.test(lower)) roundingStep = '100';

  let roundingDirection: PriceRoundingDirection = 'nearest';
  if (/(yuqoriga|tepa|вверх)/i.test(lower)) roundingDirection = 'up';
  else if (/(pastga|tushirib|вниз)/i.test(lower)) roundingDirection = 'down';

  // Adjustment spec
  const pctMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:%|foiz|процент)/i);
  const isDecrease = /(tushir|kamaytir|pasaytir|chegirma|arzonlashtir|скид|сниз|уменьш)/i.test(lower);
  const isMargin = /(marja|марж)/i.test(lower);
  const isMarkup = /(ustama|natsenka|наценк)/i.test(lower);

  let adjustment: PriceAdjustmentSpec = { mode: 'PERCENT_CHANGE', value: 0, roundingStep, roundingDirection };
  if (pctMatch) {
    const val = parseFloat(pctMatch[1].replace(',', '.'));
    if (isMargin) {
      adjustment = { mode: 'TARGET_MARGIN', value: val, roundingStep, roundingDirection };
    } else if (isMarkup) {
      adjustment = { mode: 'TARGET_MARKUP', value: val, roundingStep, roundingDirection };
    } else {
      adjustment = { mode: 'PERCENT_CHANGE', value: isDecrease ? -val : val, roundingStep, roundingDirection };
    }
  } else {
    const fixedNums = [...clean.matchAll(/(\d[\d\s,._]{2,})/g)].map((m) => Number(m[1].replace(/[\s,._]/g, ''))).filter((n) => n >= 100);
    if (fixedNums.length > 0) {
      const val = fixedNums[fixedNums.length - 1];
      if (/(qo['‘`]?sh|oshir|plus|\+|ayir|tushir|-)/i.test(lower) && !/(qil|o['‘`]?zgartir|belgila|qo['‘`]?y)/i.test(lower)) {
        adjustment = { mode: 'FIXED_DELTA', value: isDecrease ? -val : val, roundingStep, roundingDirection };
      } else {
        adjustment = { mode: 'FIXED_PRICE', value: val, roundingStep, roundingDirection };
      }
    }
  }

  // Match Category
  const categories = db.getCategories(true);
  const matchedCat = categories.find((c) => {
    const u = (c.name_uz || c.nameUz || '').toLowerCase();
    const r = (c.name_ru || c.nameRu || '').toLowerCase();
    return (u.length >= 3 && lower.includes(u)) || (r.length >= 3 && lower.includes(r));
  });
  if (matchedCat || /(kategoriya|bo['‘`]?lim|категори)/i.test(lower)) {
    if (matchedCat) {
      return previewBulkPriceChange({
        scopeType: 'CATEGORY',
        categoryId: matchedCat.id,
        includeSubcategories: true,
        adjustment,
      });
    }
  }

  // Match Brand
  const brands = Array.from(new Set(getAllActiveProducts().map((p) => (p.brand || '').trim()).filter((b) => b.length >= 2)));
  const matchedBrand = brands.find((b) => lower.includes(b.toLowerCase()));
  if (matchedBrand || /(brend|бренду|марк)/i.test(lower)) {
    const brandName = matchedBrand || clean.match(/(?:brend\w*|бренду?)\s+([a-z0-9а-яё_-]+)/i)?.[1];
    if (brandName) {
      return previewBulkPriceChange({
        scopeType: 'BRAND',
        brand: brandName,
        adjustment,
      });
    }
  }

  // Individual product
  const quoted = clean.match(/["«»]([^"«»]{2,60})["«»]/)?.[1];
  let prodQ = quoted || '';
  if (!prodQ) {
    const tokens = clean
      .replace(/(\d[\d\s,._]*%?)/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !/(narx\w*|o['‘`]?zgartir\w*|qil\w*|yaxlit\w*|oshir\w*|tushir\w*|so['‘`]?m|som|foiz|marja|barcha|mahsulot\w*)/i.test(w));
    const directProd = getAllActiveProducts().find((p) =>
      tokens.some((t) => (p.name_uz || '').toLowerCase().includes(t.toLowerCase()) || (p.barcode || '') === t)
    );
    prodQ = directProd?.id || tokens[0] || '';
  }

  return previewBulkPriceChange({
    scopeType: 'INDIVIDUAL',
    productQuery: prodQ,
    adjustment,
  });
}

// =========================================================================
// SEARCHABLE PRICE HISTORY (8 FILTERS) & SAFE RESTORATION PREVIEW
// =========================================================================
export function getSearchablePriceHistory(filters?: {
  productId?: string;
  categoryId?: string;
  brand?: string;
  changedBy?: string;
  source?: string;
  dateFrom?: string;
  dateTo?: string;
  direction?: 'up' | 'down';
  query?: string;
  limit?: number;
}) {
  const products = db.getProducts(true);
  const prodMap = new Map(products.map((p) => [p.id, p]));
  const combined: Array<{
    id: string;
    productId: string;
    productName: string;
    brand?: string;
    categoryId?: string;
    oldPrice: number;
    newPrice: number;
    costPrice?: number;
    diffAmount: number;
    diffPercent: number;
    changedBy: string;
    source: string;
    reason?: string;
    createdAt: string;
  }> = [];

  const seenIds = new Set<string>();
  for (const h of db.getPriceHistory(undefined, 300)) {
    seenIds.add(h.id);
    const p = prodMap.get(h.product_id);
    const oldP = Number(h.old_selling_price || 0);
    const newP = Number(h.new_selling_price || 0);
    combined.push({
      id: h.id,
      productId: h.product_id,
      productName: h.product_name || p?.name_uz || h.product_id,
      brand: p?.brand,
      categoryId: p?.category_id || p?.categoryId,
      oldPrice: oldP,
      newPrice: newP,
      costPrice: h.new_cost_price ?? h.old_cost_price ?? p?.cost_price,
      diffAmount: newP - oldP,
      diffPercent: oldP > 0 ? Math.round(((newP - oldP) / oldP) * 1000) / 10 : 0,
      changedBy: h.changed_by || 'Admin',
      source: h.comment || (h.reason?.toLowerCase().includes('ai') ? 'SAHAR_AI' : 'MANUAL'),
      reason: h.reason,
      createdAt: h.created_at,
    });
  }

  for (const p of products) {
    for (const h of p.price_history || []) {
      if (seenIds.has(h.id)) continue;
      seenIds.add(h.id);
      const oldP = Number(h.oldPrice || 0);
      const newP = Number(h.newPrice || 0);
      combined.push({
        id: h.id,
        productId: p.id,
        productName: p.name_uz || p.nameUz || p.id,
        brand: p.brand,
        categoryId: p.category_id || p.categoryId,
        oldPrice: oldP,
        newPrice: newP,
        costPrice: h.costPrice ?? p.cost_price,
        diffAmount: newP - oldP,
        diffPercent: oldP > 0 ? Math.round(((newP - oldP) / oldP) * 1000) / 10 : 0,
        changedBy: h.changedBy || 'Admin',
        source: h.reason?.toLowerCase().includes('ai') ? 'SAHAR_AI' : 'MANUAL',
        reason: h.reason,
        createdAt: h.changedAt,
      });
    }
  }

  combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const f = filters || {};
  const qLower = (f.query || '').trim().toLowerCase();

  return combined
    .filter((entry) => {
      if (f.productId && entry.productId !== f.productId) return false;
      if (f.categoryId && entry.categoryId !== f.categoryId) return false;
      if (f.brand && !(entry.brand || '').toLowerCase().includes(f.brand.toLowerCase())) return false;
      if (f.changedBy && !entry.changedBy.toLowerCase().includes(f.changedBy.toLowerCase())) return false;
      if (f.source && entry.source.toLowerCase() !== f.source.toLowerCase()) return false;
      const entryDate = getTashkentDateString(entry.createdAt);
      if (f.dateFrom && entryDate < f.dateFrom) return false;
      if (f.dateTo && entryDate > f.dateTo) return false;
      if (f.direction === 'up' && entry.diffAmount <= 0) return false;
      if (f.direction === 'down' && entry.diffAmount >= 0) return false;
      if (qLower && !entry.productName.toLowerCase().includes(qLower) && !(entry.reason || '').toLowerCase().includes(qLower)) {
        return false;
      }
      return true;
    })
    .slice(0, f.limit || 100);
}

export function preparePriceRestorationPreview(historyIds: string[]): SmartPricePreviewReport {
  const history = getSearchablePriceHistory({ limit: 300 });
  const selected = history.filter((h) => historyIds.includes(h.id));
  const promoMap = getActivePromotedProductIds();
  const { byId: categoryNameMap } = getCategoryMap();

  const items: SmartPriceChangePreviewItem[] = [];
  const missingIdentifiers: string[] = [];

  for (const h of selected) {
    const prod = db.getProductById(h.productId);
    if (!prod) {
      missingIdentifiers.push(h.productId);
      continue;
    }
    items.push(buildPreviewItem(prod, h.oldPrice, 'NONE', 'nearest', promoMap, categoryNameMap));
  }

  return finalizePreviewReport({
    scopeType: 'RESTORE',
    scopeLabel: `Narxlarni tiklash (${selected.length} ta tarix yozuvi)`,
    adjustmentDescription: 'Oldingi tasdiqlangan narxga xavfsiz qaytarish (yangi audit yozuvi yaratiladi)',
    roundingStep: 'NONE',
    roundingDirection: 'nearest',
    items,
    missingIdentifiers,
  });
}
