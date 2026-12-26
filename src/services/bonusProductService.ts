import { Product, InboundReceiptItem } from '../types';

/**
 * SAHAR.UZ — AUTHORITATIVE BONUS PRODUCT & QUANTITY SERVICE
 * 
 * CORE PRINCIPLE:
 * BONUS IS NEVER A SEPARATE PRODUCT.
 * BONUS IS AN ADDITIONAL QUANTITY ADDED TO AN EXISTING BASE PRODUCT.
 * 
 * TOTAL_STOCK = PAID_QUANTITY + BONUS_QUANTITY
 */

// Cyrillic to Latin character transliteration map for Uzbek & Russian food retail
const CYRILLIC_TO_LATIN_MAP: Record<string, string> = {
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo',
  'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
  'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
  'ф': 'f', 'х': 'x', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh',
  'ъ': '', 'ы': 'i', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
  'ў': "o'", 'қ': 'q', 'ғ': "g'", 'ҳ': 'h',
};

/**
 * Transliterates Cyrillic text to Latin for unified grocery catalog matching
 */
export function transliterateCyrillicToLatin(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .split('')
    .map((char) => CYRILLIC_TO_LATIN_MAP[char] ?? char)
    .join('');
}

/**
 * Checks if a given item name or invoice row is marked as a bonus / gift
 */
export function isBonusItem(name: string, costPrice?: number, isBonusFlag?: boolean): boolean {
  if (isBonusFlag === true) return true;
  if (isBonusFlag === false) return false;
  if (costPrice !== undefined && costPrice > 0) return false;
  if (!name) return false;
  const s = name.toLowerCase();

  // "Free Style" is a brand name (hygiene pads), not a bonus gift!
  if (s.includes('free style') || s.includes('freestyle')) return false;

  // Check parenthesized or bracketed bonus phrases
  if (/\([^\)]*(bonus|бонус|подарок|sovg|акция|текин|tekin|free gift|бесплатно)[^\)]*\)/iu.test(s)) return true;
  if (/\[[^\]]*(bonus|бонус|подарок|sovg|акция|текин|tekin|free gift|бесплатно)[^\]]*\]/iu.test(s)) return true;

  // Check words separated by non-alphanumeric unicode characters
  const tokens = s.split(/[^a-z0-9а-яёўқғҳ]/iu).filter(Boolean);
  const hasKeyword = tokens.some((t, idx) => {
    if (t === 'bonus' || t === 'бонус' || t === 'акция' || t === 'подарок' || t === 'подарочный' ||
        t === 'podarok' || t === 'sovga' || t === 'sovg' || t === 'совга' || t === 'текин' ||
        t === 'tekin' || t === 'бесплатно') {
      return true;
    }
    // Only match 'free' if followed by 'gift' or preceded by 'for'
    if (t === 'free' && (tokens[idx + 1] === 'gift' || (idx > 0 && tokens[idx - 1] === 'for'))) {
      return true;
    }
    return false;
  });
  if (hasKeyword) return true;

  // If explicitly zero cost with note/name suggesting bonus or promotional gift
  if (costPrice === 0 && /\b(aksiy|sovg|daromad|tekin|podarok|bonus|бонус|promo)\b/iu.test(name)) return true;
  return false;
}

/**
 * Strips bonus markers, parentheses, brackets, and extra spaces from product name
 * Example: "Moxito klubnika 1.5 BONUS" -> "Moxito klubnika 1.5"
 * Example: "Coca Cola 1.5L (БОНУС)" -> "Coca Cola 1.5L"
 */
export function stripBonusMarker(name: string): string {
  if (!name) return '';
  const lower = name.toLowerCase();
  if (lower.includes('free style') || lower.includes('freestyle')) {
    return name.trim();
  }
  const s = name
    .replace(/\([^\)]*(bonus|бонус|подарок|sovg|акция|текин|tekin|free gift|gift|бесплатно)[^\)]*\)/giu, ' ')
    .replace(/\[[^\]]*(bonus|бонус|подарок|sovg|акция|теkin|free gift|gift|бесплатно)[^\]]*\]/giu, ' ');

  const words = s.split(/\s+/);
  const filtered = words.filter((w, idx) => {
    const cleanWord = w.toLowerCase().replace(/[^a-z0-9а-яёўқғҳ]/giu, '');
    return !(
      cleanWord === 'bonus' ||
      cleanWord === 'бонус' ||
      cleanWord === 'акция' ||
      cleanWord === 'подарок' ||
      cleanWord === 'подарочный' ||
      cleanWord === 'podarok' ||
      cleanWord === 'sovga' ||
      cleanWord === 'совга' ||
      cleanWord === 'текин' ||
      cleanWord === 'tekin' ||
      cleanWord === 'бесплатно' ||
      cleanWord === 'бп'
    );
  });

  return filtered
    .join(' ')
    .replace(/[+\-_:]\s*$/g, '')
    .replace(/^\s*[+\-_:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts volume and weight numeric specifications (e.g. 1.5L, 0.5, 500ml, 1kg)
 * This prevents Moxito 1.5 from ever matching Moxito 0.5!
 */
export function extractVolumeWeightTokens(name: string): string[] {
  if (!name) return [];
  const clean = name.toLowerCase().replace(/,/g, '.');
  const tokens: string[] = [];

  // Match numbers followed by units: 1.5l, 0.5l, 500ml, 1kg, 200g, etc.
  const regexUnit = /\b(\d+(?:\.\d+)?)\s*(l|л|litr|литр|ml|мл|kg|кг|kilo|кило|g|г|gr|гр)\b/gi;
  let match;
  while ((match = regexUnit.exec(clean)) !== null) {
    tokens.push(`${match[1]}${match[2].toLowerCase()}`);
  }

  // Match standalone decimals that denote volume: 1.5, 0.5, 0.33, 1.25, 2.0
  const regexDecimal = /\b(\d+\.\d+)\b/g;
  while ((match = regexDecimal.exec(clean)) !== null) {
    if (!tokens.some((t) => t.startsWith(match![1]))) {
      tokens.push(match[1]);
    }
  }

  return tokens.sort();
}

/**
 * Check if two names have compatible volume / weight tokens
 * Returns false if both have volume tokens and they disagree (e.g. 1.5 vs 0.5)
 */
export function areVolumeWeightTokensCompatible(name1: string, name2: string): boolean {
  const tokens1 = extractVolumeWeightTokens(name1);
  const tokens2 = extractVolumeWeightTokens(name2);

  // If either has no explicit volume token, compatibility is undetermined (pass to text matching)
  if (tokens1.length === 0 || tokens2.length === 0) {
    return true;
  }

  // If both have volume/weight numbers, they must have at least one common specification
  // e.g. "1.5" must match "1.5" or "1.5l", but cannot match "0.5"
  const numbers1 = tokens1.map((t) => parseFloat(t.replace(/[^0-9.]/g, ''))).filter((n) => !isNaN(n));
  const numbers2 = tokens2.map((t) => parseFloat(t.replace(/[^0-9.]/g, ''))).filter((n) => !isNaN(n));

  if (numbers1.length > 0 && numbers2.length > 0) {
    const hasOverlap = numbers1.some((n1) => numbers2.some((n2) => Math.abs(n1 - n2) < 0.01));
    return hasOverlap;
  }

  return true;
}

/**
 * Deep normalize product name for comparison:
 * Strips bonus, transliterates to Latin, removes punctuation, standardizes whitespace
 */
export function normalizeProductName(name: string): string {
  if (!name) return '';
  const withoutBonus = stripBonusMarker(name);
  const latin = transliterateCyrillicToLatin(withoutBonus);
  return latin
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()'"«»?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MatchResult {
  product?: Product;
  confidence: number; // 0 - 100
  matchType?: 'barcode' | 'sku' | 'exact_name' | 'normalized_name' | 'fuzzy';
  isAmbiguous: boolean;
  cleanName: string;
}

/**
 * Authoritative matching of an inbound item against existing catalog products
 */
export function matchCatalogProduct(
  itemName: string,
  barcode?: string,
  sku?: string,
  catalog: Product[] = []
): MatchResult {
  const cleanName = stripBonusMarker(itemName);
  const normCleanName = normalizeProductName(cleanName);
  const cleanBc = barcode ? String(barcode).replace(/[^0-9A-Za-z]/g, '').trim() : '';
  const cleanSku = sku ? String(sku).trim().toLowerCase() : '';

  // 1. Barcode Match (100% confidence)
  if (cleanBc) {
    const p = catalog.find((prod) => prod.barcode && prod.barcode.trim() === cleanBc);
    if (p) {
      return { product: p, confidence: 100, matchType: 'barcode', isAmbiguous: false, cleanName };
    }
    // Check variant barcodes
    for (const prod of catalog) {
      if (prod.variants && prod.variants.some((v) => v.barcode && v.barcode.trim() === cleanBc)) {
        return { product: prod, confidence: 100, matchType: 'barcode', isAmbiguous: false, cleanName };
      }
    }
  }

  // 2. SKU Match (98% confidence)
  if (cleanSku) {
    const p = catalog.find((prod) => prod.sku && prod.sku.trim().toLowerCase() === cleanSku);
    if (p) {
      return { product: p, confidence: 98, matchType: 'sku', isAmbiguous: false, cleanName };
    }
  }

  // 3. Exact Stripped Name Match (96% confidence)
  const lowerClean = cleanName.toLowerCase();
  const exactMatch = catalog.find((p) => {
    const pUz = (p.name_uz || p.nameUz || '').trim().toLowerCase();
    const pRu = (p.name_ru || p.nameRu || '').trim().toLowerCase();
    return pUz === lowerClean || pRu === lowerClean;
  });
  if (exactMatch) {
    return { product: exactMatch, confidence: 96, matchType: 'exact_name', isAmbiguous: false, cleanName };
  }

  // 4. Normalized Latin/Cyrillic Name Match with Volume Check (90-95% confidence)
  const candidates = catalog.filter((p) => {
    const pUzNorm = normalizeProductName(p.name_uz || p.nameUz || '');
    const pRuNorm = normalizeProductName(p.name_ru || p.nameRu || '');

    // Strict volume / weight check: Moxito 1.5 vs Moxito 0.5 must NEVER match!
    const uzCompat = areVolumeWeightTokensCompatible(cleanName, p.name_uz || p.nameUz || '');
    const ruCompat = areVolumeWeightTokensCompatible(cleanName, p.name_ru || p.nameRu || '');

    if (!uzCompat && !ruCompat) return false;

    if (pUzNorm === normCleanName || pRuNorm === normCleanName) return true;

    // Compact without spaces
    const compactTarget = normCleanName.replace(/\s+/g, '');
    if (pUzNorm.replace(/\s+/g, '') === compactTarget || pRuNorm.replace(/\s+/g, '') === compactTarget) {
      return true;
    }

    return false;
  });

  if (candidates.length === 1) {
    return { product: candidates[0], confidence: 92, matchType: 'normalized_name', isAmbiguous: false, cleanName };
  } else if (candidates.length > 1) {
    // Ambiguous: multiple products match the normalized query
    return { product: undefined, confidence: 70, isAmbiguous: true, cleanName };
  }

  // 5. Token Similarity Match (Only if volume/weight compatible)
  const wordsTarget = new Set(normCleanName.split(' ').filter((w) => w.length > 2));
  let bestProduct: Product | undefined;
  let bestSim = 0;

  for (const p of catalog) {
    if (!areVolumeWeightTokensCompatible(cleanName, p.name_uz || p.nameUz || '')) {
      continue;
    }

    const pUzNorm = normalizeProductName(p.name_uz || p.nameUz || '');
    const wordsP = new Set(pUzNorm.split(' ').filter((w) => w.length > 2));
    if (wordsP.size === 0 || wordsTarget.size === 0) continue;

    let overlap = 0;
    for (const w of wordsTarget) {
      if (wordsP.has(w)) overlap++;
    }

    const sim = (2 * overlap) / (wordsTarget.size + wordsP.size);
    if (sim > bestSim) {
      bestSim = sim;
      bestProduct = p;
    }
  }

  if (bestProduct && bestSim >= 0.85) {
    return {
      product: bestProduct,
      confidence: Math.round(bestSim * 100),
      matchType: 'fuzzy',
      isAmbiguous: false,
      cleanName,
    };
  }

  // No safe match found -> Do NOT create a new product automatically if it looks like a bonus!
  return { product: undefined, confidence: 0, isAmbiguous: false, cleanName };
}

export interface MergedInboundItemResult extends InboundReceiptItem {
  paidQuantity: number;
  bonusQuantity: number;
  totalQuantity: number;
  isBonus: boolean;
  bonusOriginalName?: string;
  bonusNormalizedName?: string;
  bonusMatchingConfidence?: number;
  requiresConfirmation?: boolean;
}

/**
 * Merges paid and bonus lines for identical products within a single waybill / invoice.
 * 
 * Rules:
 * 1. Paid 10 + Bonus 2 -> Total 12, Paid 10, Bonus 2.
 * 2. Paid 10 + Bonus 0 -> Total 10, Paid 10, Bonus 0.
 * 3. Faqat Bonus 2 -> Total 2, Paid 0, Bonus 2 (links to existing product).
 * 4. Paid 10 + Bonus 2 + Bonus 3 -> Total 15, Paid 10, Bonus 5.
 * 5. Cost price is calculated ONLY on paid units (no separate purchase expense for bonus).
 */
export function mergeInboundBonusItems(
  items: InboundReceiptItem[],
  catalog: Product[] = []
): MergedInboundItemResult[] {
  if (!items || items.length === 0) return [];

  // Intermediate bucket keyed by either:
  // - matched product ID (if found in catalog)
  // - barcode (if barcode exists)
  // - normalized clean name (if no barcode/product ID)
  interface ItemGroup {
    key: string;
    targetProduct?: Product;
    cleanName: string;
    originalNames: string[];
    barcode: string;
    sku: string;
    unit: string;
    paidQuantity: number;
    bonusQuantity: number;
    totalQuantity: number;
    highestCostPrice: number;
    totalPaidAmount: number;
    salePrice: number;
    expiryDate: string;
    minStock?: number;
    category?: string;
    confidence?: number;
    requiresConfirmation: boolean;
    hasBonus: boolean;
    unitType?: string;
    packageQuantity?: number;
    unitsPerPackage?: number;
    baseUnit?: string;
    priceAppliesTo?: string;
    purchasePrice?: number;
    purchasePriceUnit?: string;
    originalPrice?: number;
    discountPercent?: number;
    discountAmount?: number;
    discountFormula?: string;
    brand?: string;
    weightVolume?: string;
    boxWeightKg?: number;
    totalWeightKg?: number;
    rawItem?: InboundReceiptItem;
  }

  const groups = new Map<string, ItemGroup>();

  for (const it of items) {
    const rawQtyStr = String(it.totalUnits ?? it.quantity ?? 1).replace(',', '.');
    const qty = Math.max(0, parseFloat(rawQtyStr) || 1);
    const cost = Math.max(0, Number(it.costPrice) || 0);
    const lineTotal = Number(it.totalPurchaseAmount) || (cost > 0 ? Math.round(qty * cost) : 0);

    const rawName = String(
      it.productName || (it as any).name || (it as any).nameUz || (it as any).name_uz || (it as any).title || ''
    ).trim();
    const isBonusLine = isBonusItem(rawName, cost, it.isBonus);
    const cleanName = stripBonusMarker(rawName);

    // Find match in catalog
    const match = matchCatalogProduct(rawName, it.barcode, it.sku, catalog);
    const matchedProd = match.product;

    // Build deduplication key:
    // If matched to a catalog product -> use product.id
    // If barcode exists -> use barcode
    // Otherwise -> use normalized name + volume tokens
    let groupKey: string;
    if (matchedProd) {
      groupKey = `prod:${matchedProd.id}`;
    } else if (it.barcode && it.barcode.trim()) {
      groupKey = `bc:${it.barcode.trim()}`;
    } else {
      const volTokens = extractVolumeWeightTokens(cleanName).join('-');
      groupKey = `name:${normalizeProductName(cleanName)}:${volTokens}:${it.unit || 'dona'}`;
    }

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        key: groupKey,
        targetProduct: matchedProd,
        cleanName: matchedProd ? (matchedProd.name_uz || matchedProd.nameUz || cleanName) : cleanName,
        originalNames: [it.productName],
        barcode: it.barcode || matchedProd?.barcode || '',
        sku: it.sku || matchedProd?.sku || '',
        unit: it.unit || matchedProd?.unit || 'dona',
        paidQuantity: typeof it.paidQuantity === 'number'
          ? it.paidQuantity
          : (isBonusLine ? 0 : qty),
        bonusQuantity: typeof it.bonusQuantity === 'number'
          ? it.bonusQuantity
          : (isBonusLine ? qty : 0),
        totalQuantity: typeof it.totalQuantity === 'number'
          ? it.totalQuantity
          : (typeof it.paidQuantity === 'number' && typeof it.bonusQuantity === 'number'
              ? it.paidQuantity + it.bonusQuantity
              : qty),
        highestCostPrice: cost,
        totalPaidAmount: typeof it.totalPurchaseAmount === 'number'
          ? it.totalPurchaseAmount
          : (isBonusLine ? 0 : (typeof it.paidQuantity === 'number' ? Math.round(it.paidQuantity * cost) : lineTotal)),
        salePrice: it.salePrice || (matchedProd?.price || 0),
        expiryDate: it.expiryDate || '',
        minStock: it.minStock,
        category: it.category || matchedProd?.category_id,
        confidence: match.confidence,
        requiresConfirmation: isBonusLine && !matchedProd, // If bonus line has no matching product in catalog -> require confirmation!
        hasBonus: isBonusLine,
        unitType: it.unitType || (it.unit === 'kg' ? 'kg' : (matchedProd?.package_type || 'dona')),
        packageQuantity: it.packageQuantity,
        unitsPerPackage: it.unitsPerPackage || (matchedProd?.units_per_package || 1),
        baseUnit: it.baseUnit || it.unit || (matchedProd?.base_unit || (it.unit === 'kg' ? 'kg' : 'dona')),
        priceAppliesTo: (it as any).priceAppliesTo || (it as any).price_applies_to || (matchedProd?.price_applies_to || 'unit'),
        purchasePrice: it.purchasePrice,
        purchasePriceUnit: it.purchasePriceUnit,
        originalPrice: (it as any).originalPrice || (it as any).original_price,
        discountPercent: (it as any).discountPercent || (it as any).discount_percent,
        discountAmount: (it as any).discountAmount || (it as any).discount_amount,
        discountFormula: (it as any).discountFormula || (it as any).discount_formula,
        brand: (it as any).brand,
        weightVolume: (it as any).weightVolume,
        boxWeightKg: (it as any).boxWeightKg,
        totalWeightKg: (it as any).totalWeightKg,
        rawItem: it,
      });
    } else {
      const g = groups.get(groupKey)!;
      g.originalNames.push(it.productName);
      if (isBonusLine) {
        g.bonusQuantity = Math.round((g.bonusQuantity + qty) * 1000) / 1000;
        g.hasBonus = true;
      } else {
        g.paidQuantity = Math.round((g.paidQuantity + qty) * 1000) / 1000;
        g.totalPaidAmount += lineTotal;
        if (cost > 0) g.highestCostPrice = cost;
        // When a valid paid line is present, the item is legitimate inventory (not an unconfirmed orphaned bonus)
        g.requiresConfirmation = false;
        if (!g.unitType && it.unitType) g.unitType = it.unitType;
        if (!g.unitsPerPackage && it.unitsPerPackage) g.unitsPerPackage = it.unitsPerPackage;
        if (!g.packageQuantity && it.packageQuantity) g.packageQuantity = it.packageQuantity;
        if (!g.priceAppliesTo && (it as any).priceAppliesTo) g.priceAppliesTo = (it as any).priceAppliesTo;
      }
      g.totalQuantity = Math.round((g.paidQuantity + g.bonusQuantity) * 1000) / 1000;
      if (!g.barcode && it.barcode) g.barcode = it.barcode;
      if (!g.sku && it.sku) g.sku = it.sku;
      if (!g.expiryDate && it.expiryDate) g.expiryDate = it.expiryDate;
      if (it.salePrice && it.salePrice > g.salePrice) g.salePrice = it.salePrice;
    }
  }

  // Convert groups into final merged InboundReceiptItems
  return Array.from(groups.values()).map((g, idx) => {
    const finalCostPrice = g.highestCostPrice > 0
      ? g.highestCostPrice
      : (g.paidQuantity > 0 && g.totalPaidAmount > 0 ? Math.round(g.totalPaidAmount / g.paidQuantity) : 0);

    const isNew = !g.targetProduct;

    return {
      ...(g.rawItem || {}),
      id: `inbound-item-${idx}-${Date.now()}`,
      productId: g.targetProduct?.id || g.rawItem?.productId,
      productName: g.cleanName,
      nameUz: g.cleanName,
      nameRu: g.targetProduct?.name_ru || g.targetProduct?.nameRu || g.cleanName,
      barcode: g.barcode || g.targetProduct?.barcode || '',
      sku: g.sku || g.targetProduct?.sku || '',
      quantity: g.totalQuantity,
      paidQuantity: g.paidQuantity,
      bonusQuantity: g.bonusQuantity,
      totalQuantity: g.totalQuantity,
      isBonus: g.hasBonus,
      unit: g.unit,
      unitType: g.unitType || g.rawItem?.unitType || (g.targetProduct?.package_type || 'dona'),
      packageQuantity: g.packageQuantity || g.rawItem?.packageQuantity,
      unitsPerPackage: g.unitsPerPackage || g.rawItem?.unitsPerPackage || (g.targetProduct?.units_per_package || 1),
      baseUnit: g.baseUnit || g.rawItem?.baseUnit || (g.targetProduct?.base_unit || 'dona'),
      priceAppliesTo: g.priceAppliesTo || (g.rawItem as any)?.priceAppliesTo || (g.targetProduct?.price_applies_to || 'unit'),
      purchasePrice: g.purchasePrice || g.rawItem?.purchasePrice,
      purchasePriceUnit: g.purchasePriceUnit || g.rawItem?.purchasePriceUnit,
      originalPrice: g.originalPrice || (g.rawItem as any)?.originalPrice,
      discountPercent: g.discountPercent || (g.rawItem as any)?.discountPercent,
      discountAmount: g.discountAmount || (g.rawItem as any)?.discountAmount,
      discountFormula: g.discountFormula || (g.rawItem as any)?.discountFormula,
      costPrice: finalCostPrice,
      salePrice: g.salePrice > 0 ? g.salePrice : Math.round(finalCostPrice * 1.25),
      expiryDate: g.expiryDate,
      totalPurchaseAmount: g.totalPaidAmount,
      totalUnits: g.totalQuantity,
      category: g.category || g.targetProduct?.category_id,
      isNewProduct: isNew,
      isMatched: Boolean(g.targetProduct),
      matchScore: g.confidence,
      bonusOriginalName: g.originalNames.join(' + '),
      bonusNormalizedName: g.cleanName,
      bonusMatchingConfidence: g.confidence,
      requiresConfirmation: g.requiresConfirmation,
      notes: g.hasBonus
        ? `Bonus qo‘shilgan: Asosiy ${g.paidQuantity} + Bonus ${g.bonusQuantity} = ${g.totalQuantity} dona (Tannarx summasi: ${g.totalPaidAmount.toLocaleString('uz-UZ')} so‘m)`
        : g.rawItem?.notes,
    };
  });
}

/**
 * Migration utility for legacy duplicate bonus products currently in the database.
 * Does NOT delete anything destructively; safely archives duplicates and transfers remaining stock.
 */
export function migrateLegacyBonusProducts(products: Product[]): {
  migratedCount: number;
  mergedList: Array<{ bonusProductId: string; bonusName: string; targetProductId: string; targetName: string; stockTransferred: number }>;
  ambiguousList: Array<{ bonusProductId: string; bonusName: string; reason: string }>;
} {
  const mergedList: Array<{ bonusProductId: string; bonusName: string; targetProductId: string; targetName: string; stockTransferred: number }> = [];
  const ambiguousList: Array<{ bonusProductId: string; bonusName: string; reason: string }> = [];

  const bonusProducts = products.filter((p) => {
    if (p.is_deleted || p.status === 'archived' || p.is_active === false) return false;
    const name = (p.name_uz || p.nameUz || p.name_ru || p.nameRu || '');
    return isBonusItem(name);
  });

  for (const bp of bonusProducts) {
    const rawName = bp.name_uz || bp.nameUz || bp.name_ru || bp.nameRu || '';
    const cleanName = stripBonusMarker(rawName);
    const remainingStock = Number(bp.stock_quantity ?? bp.stockQuantity ?? 0) || 0;

    // Search for base product excluding the bonus product itself
    const otherProducts = products.filter((p) => p.id !== bp.id);
    const match = matchCatalogProduct(rawName, bp.barcode, bp.sku, otherProducts);

    if (match.product) {
      const target = match.product;

      // Transfer stock safely
      if (remainingStock > 0) {
        const oldTargetStock = Number(target.stock_quantity ?? target.stockQuantity ?? 0) || 0;
        const newTargetStock = oldTargetStock + remainingStock;
        target.stock_quantity = newTargetStock;
        target.stockQuantity = newTargetStock;
        target.bonus_stock_quantity = (target.bonus_stock_quantity || 0) + remainingStock;
      }

      // Mark legacy bonus product as archived / inactive
      bp.is_active = false;
      bp.status = 'archived';
      bp.lifecycle_status = 'ARCHIVED';
      bp.customer_visibility = 'HIDDEN';
      bp.is_available = false;
      bp.stock_quantity = 0;
      bp.stockQuantity = 0;
      bp.archived_at = new Date().toISOString();
      bp.archived_by = 'system_bonus_migration';
      (bp as any).merged_into_product_id = target.id;
      (bp as any).migration_notes = `Stock (${remainingStock} dona) asosiy mahsulot #${target.id} ga o‘tkazildi`;

      mergedList.push({
        bonusProductId: bp.id,
        bonusName: rawName,
        targetProductId: target.id,
        targetName: target.name_uz || target.nameUz || '',
        stockTransferred: remainingStock,
      });
    } else {
      ambiguousList.push({
        bonusProductId: bp.id,
        bonusName: rawName,
        reason: 'Asosiy mahsulot avtomatik aniqlanmadi (admin tekshiruvi talab qilinadi)',
      });
    }
  }

  return {
    migratedCount: mergedList.length,
    mergedList,
    ambiguousList,
  };
}
