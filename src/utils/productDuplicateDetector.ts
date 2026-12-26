/**
 * SAHAR.UZ Professional Product Normalization & Duplicate Detection Engine
 * 
 * Flow & Priority:
 * 1. BARCODE (Highest priority, O(1) exact match)
 * 2. PRODUCT ID / SKU
 * 3. EXACT NORMALIZED PRODUCT NAME
 * 4. BRAND + PRODUCT NAME + WEIGHT (e.g. "Rondo" + "kakao" + "70g")
 * 5. BRAND + PRODUCT NAME + VOLUME (e.g. "Coca-Cola" + "classic" + "1.5L")
 * 6. FUZZY PRODUCT NAME MATCH (Levenshtein / token similarity with weight guard)
 * 
 * Safety Rule: "Rondo Cocoa 70g" and "Rondo Cocoa 150g" are NEVER duplicates!
 * Existing product found -> Stock updated, existing image strictly preserved.
 */

import { Product, ProductVariant } from '../types';

export interface ParsedWeightVolume {
  value: number;
  unit: 'g' | 'kg' | 'ml' | 'l' | 'dona' | 'litr' | 'gr' | null;
  normalizedUnit: 'g' | 'kg' | 'ml' | 'l' | 'dona' | null;
  normalizedValueInBase: number; // e.g., 70 for 70g, 1000 for 1kg, 1500 for 1.5L
  standardString: string; // e.g. "70g", "1.5l", "500ml"
}

export interface NormalizedProductTokens {
  raw: string;
  normalized: string;
  brand: string | null;
  coreName: string;
  weightVolume: ParsedWeightVolume | null;
  standardKey: string;
}

export interface ProductDuplicateCheckInput {
  id?: string;
  barcode?: string;
  sku?: string;
  name: string;
  brand?: string;
  weightVolume?: string;
  price?: number;
  costPrice?: number;
  quantity?: number;
  unit?: string;
  categoryId?: string;
}

export type DuplicateMatchType =
  | 'barcode'
  | 'sku'
  | 'exact_normalized_name'
  | 'brand_name_weight'
  | 'brand_name_volume'
  | 'fuzzy_name'
  | 'none';

export interface ProductDuplicateCheckResult {
  isDuplicate: boolean;
  matchType: DuplicateMatchType;
  confidence: number; // 0 - 100
  matchedProduct?: Product;
  matchedVariant?: ProductVariant;
  currentStock: number;
  newStockAfterImport: number;
  existingImagePreserved: boolean;
  message: string;
  details: {
    barcodeMatch: boolean;
    skuMatch: boolean;
    normalizedNameMatch: boolean;
    brandMatch: boolean;
    weightVolumeMatch: boolean;
    weightVolumeMismatchWarning?: boolean;
    inputStandardKey: string;
    matchedStandardKey?: string;
    similarityScore?: number;
  };
}

// Common Brands in SAHAR.UZ Catalog
const KNOWN_BRANDS: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: 'Coca-Cola', aliases: ['coca-cola', 'coca cola', 'cocacola', 'coke', 'кока-кола', 'кока кола'] },
  { canonical: 'Pepsi', aliases: ['pepsi', 'pepsico', 'пепси'] },
  { canonical: 'Fanta', aliases: ['fanta', 'фанта'] },
  { canonical: 'Sprite', aliases: ['sprite', 'спрайт'] },
  { canonical: 'Rondo', aliases: ['rondo', 'рондо'] },
  { canonical: 'Nestle', aliases: ['nestle', 'нестле', 'nesquik', 'несквик'] },
  { canonical: "Lay's", aliases: ['lays', "lay's", 'лейс'] },
  { canonical: 'Pringles', aliases: ['pringles', 'принглс'] },
  { canonical: 'Chortoq', aliases: ['chortoq', 'chortok', 'чорток'] },
  { canonical: 'Hydrolife', aliases: ['hydrolife', 'hydro life', 'гидролайф'] },
  { canonical: 'Montella', aliases: ['montella', 'монтелла'] },
  { canonical: 'Dinay', aliases: ['dinay', 'динай'] },
  { canonical: 'Bliss', aliases: ['bliss', 'блисс'] },
  { canonical: 'Dena', aliases: ['dena', 'дена'] },
  { canonical: 'Doshirak', aliases: ['doshirak', 'доширак'] },
  { canonical: 'Rollton', aliases: ['rollton', 'rolton', 'роллтон'] },
  { canonical: 'President', aliases: ['president', 'президент'] },
  { canonical: 'Musaffo', aliases: ['musaffo', 'мусаффо'] },
  { canonical: 'Kamilka', aliases: ['kamilka', 'камилка'] },
  { canonical: 'Sladovitsa', aliases: ['sladovitsa', 'сладовица'] },
  { canonical: 'Shedevr', aliases: ['shedevr', 'шедевр'] },
  { canonical: 'Borjomi', aliases: ['borjomi', 'боржоми'] },
  { canonical: 'Red Bull', aliases: ['red bull', 'ред булл', 'redbull'] },
  { canonical: 'Flash', aliases: ['flash', 'flash up', 'флеш'] },
  { canonical: 'Gorilla', aliases: ['gorilla', 'горилла'] },
  { canonical: 'Adrenaline Rush', aliases: ['adrenaline rush', 'adrenalin', 'адреналин'] },
  { canonical: 'Oreo', aliases: ['oreo', 'орео'] },
  { canonical: 'Snickers', aliases: ['snickers', 'сникерс'] },
  { canonical: 'Twix', aliases: ['twix', 'твикс'] },
  { canonical: 'Bounty', aliases: ['bounty', 'баунти'] },
  { canonical: 'KitKat', aliases: ['kitkat', 'kit kat', 'киткат'] },
  { canonical: 'Alpen Gold', aliases: ['alpen gold', 'альпен гольд'] },
  { canonical: 'Milka', aliases: ['milka', 'милка'] },
  { canonical: 'Nutella', aliases: ['nutella', 'нутелла'] },
  { canonical: 'Tashkent Tea', aliases: ['tashkent tea', 'ташкентский чай'] },
  { canonical: 'Ahmad Tea', aliases: ['ahmad tea', 'ахмад чай', 'ахмад'] },
  { canonical: 'Greenfield', aliases: ['greenfield', 'гринфилд'] },
  { canonical: 'MacCoffee', aliases: ['maccoffee', 'маккофе'] },
  { canonical: 'Jacobs', aliases: ['jacobs', 'якобс'] },
  { canonical: 'Nescafe', aliases: ['nescafe', 'нескафе'] },
];

// Product Terminology Normalization Map (Uzbek / Russian / English synonyms)
const SYNONYMS_MAP: Array<{ canonical: string; variants: string[] }> = [
  { canonical: 'kakao', variants: ['kakao', 'какао', 'cocoa', 'cacao'] },
  { canonical: 'shakar', variants: ['shakar', 'сахар', 'sugar'] },
  { canonical: 'sut', variants: ['sut', 'молоко', 'milk'] },
  { canonical: 'suv', variants: ['suv', 'вода', 'water'] },
  { canonical: 'choy', variants: ['choy', 'чай', 'tea'] },
  { canonical: 'non', variants: ['non', 'хлеб', 'bread'] },
  { canonical: 'yog', variants: ['yog‘', "yog'", 'yog', 'масло', 'oil'] },
  { canonical: 'un', variants: ['un', 'мука', 'flour'] },
  { canonical: 'tuxum', variants: ['tuxum', 'яйцо', 'яйца', 'egg', 'eggs'] },
  { canonical: 'pishloq', variants: ['pishloq', 'сыр', 'cheese'] },
  { canonical: 'kolbasa', variants: ['kolbasa', 'колбаса', 'sausage'] },
  { canonical: 'sosiska', variants: ['sosiska', 'сосиски', 'сосиска'] },
  { canonical: 'shokolad', variants: ['shokolad', 'шоколад', 'chocolate'] },
  { canonical: 'sharbat', variants: ['sharbat', 'сок', 'juice'] },
  { canonical: 'pechene', variants: ['pechene', 'печенье', 'cookies', 'biscuit'] },
  { canonical: 'kartoshka', variants: ['kartoshka', 'картофель', 'картошка', 'potato'] },
  { canonical: 'piyoz', variants: ['piyoz', 'лук', 'onion'] },
  { canonical: 'sabzi', variants: ['sabzi', 'морковь', 'carrot'] },
  { canonical: 'pomidor', variants: ['pomidor', 'помидор', 'томат', 'tomato'] },
  { canonical: 'bodring', variants: ['bodring', 'огурец', 'огурцы', 'cucumber'] },
  { canonical: 'guruch', variants: ['guruch', 'рис', 'rice'] },
  { canonical: 'makaron', variants: ['makaron', 'макароны', 'pasta'] },
  { canonical: 'tuz', variants: ['tuz', 'соль', 'salt'] },
];

/**
 * 1. Parse and canonicalize weight/volume units (Requirement 4)
 * Examples:
 * "70 gr", "70g", "70 г", "70 грамм" -> 70g (base: 70)
 * "1.5 l", "1,5 litr", "1.5 л" -> 1.5l (base: 1500)
 * "500 ml", "500 мл" -> 500ml (base: 500)
 * "1 kg", "1 кг", "1 kilo" -> 1kg (base: 1000)
 */
export function parseWeightVolume(rawText: string): ParsedWeightVolume | null {
  if (!rawText || typeof rawText !== 'string') return null;

  const text = rawText.toLowerCase();

  // Regex looking for numbers followed by unit
  // e.g. 70g, 70 gr, 70 грамм, 1.5l, 1,5 л, 500ml
  const match = text.match(
    /(\d+[\.,]?\d*)\s*(l|л|litr|литр|ml|мл|миллилитр|kg|кг|kilo|кило|килограмм|kilogramm?|g|г|gr|гр|грамм|грам|dona|шт|ta)\b/i
  );

  if (!match) return null;

  const rawNumStr = match[1].replace(',', '.');
  const numVal = parseFloat(rawNumStr);
  if (isNaN(numVal) || numVal <= 0) return null;

  const rawUnit = match[2].toLowerCase();

  // Canonicalize unit
  if (rawUnit === 'kg' || rawUnit === 'кг' || rawUnit.startsWith('kilo') || rawUnit.startsWith('кило')) {
    return {
      value: numVal,
      unit: 'kg',
      normalizedUnit: 'kg',
      normalizedValueInBase: Math.round(numVal * 1000), // grams
      standardString: `${numVal}kg`,
    };
  }

  if (rawUnit === 'g' || rawUnit === 'г' || rawUnit.startsWith('gr') || rawUnit.startsWith('гр') || rawUnit.startsWith('грам')) {
    return {
      value: numVal,
      unit: 'g',
      normalizedUnit: 'g',
      normalizedValueInBase: Math.round(numVal), // grams
      standardString: `${numVal}g`,
    };
  }

  if (rawUnit === 'l' || rawUnit === 'л' || rawUnit.startsWith('lit') || rawUnit.startsWith('лит')) {
    return {
      value: numVal,
      unit: 'l',
      normalizedUnit: 'l',
      normalizedValueInBase: Math.round(numVal * 1000), // ml
      standardString: `${numVal}l`,
    };
  }

  if (rawUnit === 'ml' || rawUnit === 'мл' || rawUnit.startsWith('мил')) {
    return {
      value: numVal,
      unit: 'ml',
      normalizedUnit: 'ml',
      normalizedValueInBase: Math.round(numVal), // ml
      standardString: `${numVal}ml`,
    };
  }

  if (rawUnit === 'dona' || rawUnit === 'шт' || rawUnit === 'ta') {
    return {
      value: numVal,
      unit: 'dona',
      normalizedUnit: 'dona',
      normalizedValueInBase: numVal,
      standardString: `${numVal}dona`,
    };
  }

  return null;
}

/**
 * 2. Normalize product name layer (Requirement 4)
 * - Lowercase
 * - Remove redundant punctuation (except letters, numbers, basic spaces)
 * - Canonicalize units: "70 gr" -> "70g", "1,5 litr" -> "1.5l"
 * - Map terminology synonyms: "какао" -> "kakao", "cocoa" -> "kakao"
 * - Collapse multiple spaces
 */
export function normalizeProductName(rawName: string): string {
  if (!rawName || typeof rawName !== 'string') return '';

  let str = rawName.toLowerCase();

  // 1. Replace commas in numbers with dot (e.g. 1,5 -> 1.5)
  str = str.replace(/(\d+),(\d+)/g, '$1.$2');

  // 2. Normalize punctuation: replace quotes, brackets, semicolons with space
  str = str.replace(/[«»""''`\(\)\[\]\{\};:!?/\\|\-_+*#]/g, ' ');

  // 3. Normalize units with numbers
  // 70 gr / 70 г / 70 грамм -> 70g
  str = str.replace(/(\d+[\.]?\d*)\s*(грамм|грам|гр|gr|г)\b/gi, '$1g');
  // 500 мл / 500 ml -> 500ml
  str = str.replace(/(\d+[\.]?\d*)\s*(миллилитр|мл|ml)\b/gi, '$1ml');
  // 1 кг / 1 kg / 1 кило -> 1kg
  str = str.replace(/(\d+[\.]?\d*)\s*(килограмм|кило|kilo|кг|kg)\b/gi, '$1kg');
  // 1.5 л / 1.5 litr / 1.5 l -> 1.5l
  str = str.replace(/(\d+[\.]?\d*)\s*(литр|litr|л|l)\b/gi, '$1l');
  // dona / шт -> dona
  str = str.replace(/(\d+[\.]?\d*)\s*(шт|dona|ta)\b/gi, '$1dona');

  // 4. Word-by-word synonym normalization
  const words = str.split(/\s+/).filter(Boolean);
  const normalizedWords = words.map((w) => {
    for (const syn of SYNONYMS_MAP) {
      if (syn.variants.includes(w)) {
        return syn.canonical;
      }
    }
    return w;
  });

  return normalizedWords.join(' ').trim();
}

/**
 * 3. Extract Brand, Core Name and Weight/Volume Tokens (Requirement 5)
 */
export function tokenizeProduct(name: string, explicitBrand?: string, explicitWeight?: string): NormalizedProductTokens {
  const raw = (name || '').trim();
  const normalized = normalizeProductName(raw);

  // 1. Detect Brand
  let detectedBrand: string | null = explicitBrand ? explicitBrand.trim() : null;
  const lowerNorm = ` ${normalized} `;

  if (!detectedBrand) {
    for (const b of KNOWN_BRANDS) {
      for (const alias of b.aliases) {
        if (lowerNorm.includes(` ${alias} `) || lowerNorm.includes(` ${alias.toLowerCase()} `)) {
          detectedBrand = b.canonical;
          break;
        }
      }
      if (detectedBrand) break;
    }
  }

  // 2. Detect Weight / Volume
  const wvFromText = parseWeightVolume(normalized) || parseWeightVolume(raw);
  const wvExplicit = explicitWeight ? parseWeightVolume(explicitWeight) : null;
  const finalWeightVolume = wvExplicit || wvFromText;

  // 3. Core Name without brand & weight
  let core = normalized;
  if (detectedBrand) {
    const brandLower = detectedBrand.toLowerCase();
    core = core.replace(new RegExp(`\\b${brandLower}\\b`, 'gi'), ' ');
  }
  if (finalWeightVolume) {
    core = core.replace(new RegExp(`\\b${finalWeightVolume.standardString}\\b`, 'gi'), ' ');
    core = core.replace(new RegExp(`\\b${finalWeightVolume.value}\\s*${finalWeightVolume.unit}\\b`, 'gi'), ' ');
  }
  core = core.replace(/\s+/g, ' ').trim();

  // 4. Standard composite key: brand + coreName + weightVolume
  const brandKey = (detectedBrand || 'nobrand').toLowerCase().replace(/\s+/g, '');
  const coreKey = core.replace(/\s+/g, '');
  const wvKey = finalWeightVolume ? finalWeightVolume.standardString : 'nowv';
  const standardKey = `${brandKey}__${coreKey}__${wvKey}`;

  return {
    raw,
    normalized,
    brand: detectedBrand,
    coreName: core,
    weightVolume: finalWeightVolume,
    standardKey,
  };
}

/**
 * String similarity algorithm (Levenshtein + Token Overlap)
 * Returns 0.0 - 1.0
 */
export function calculateStringSimilarity(s1: string, s2: string): number {
  const str1 = normalizeProductName(s1);
  const str2 = normalizeProductName(s2);

  if (!str1 || !str2) return 0;
  if (str1 === str2) return 1.0;

  // Token Jaccard similarity
  const tokens1 = new Set(str1.split(' ').filter(Boolean));
  const tokens2 = new Set(str2.split(' ').filter(Boolean));

  let intersection = 0;
  tokens1.forEach((t) => {
    if (tokens2.has(t)) intersection++;
  });
  const union = new Set([...tokens1, ...tokens2]).size;
  const jaccard = union > 0 ? intersection / union : 0;

  // Levenshtein distance on short strings
  const len1 = str1.length;
  const len2 = str2.length;
  if (Math.abs(len1 - len2) > Math.max(len1, len2) * 0.4) {
    return jaccard;
  }

  const matrix: number[][] = [];
  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // deletion
        matrix[i][j - 1] + 1, // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }

  const levDist = matrix[len1][len2];
  const maxLen = Math.max(len1, len2);
  const levSim = maxLen > 0 ? (maxLen - levDist) / maxLen : 1;

  // Weighted combination
  return Math.round((jaccard * 0.6 + levSim * 0.4) * 100) / 100;
}

/**
 * 4. Master Product Duplicate Check Function
 * Strictly follows the required priority order:
 * 1. BARCODE (Highest Priority)
 * 2. PRODUCT ID / SKU
 * 3. EXACT NORMALIZED PRODUCT NAME
 * 4. BRAND + PRODUCT NAME + WEIGHT (Guard: 70g != 150g)
 * 5. BRAND + PRODUCT NAME + VOLUME
 * 6. FUZZY PRODUCT NAME MATCH
 */
export function checkProductDuplicate(
  input: ProductDuplicateCheckInput,
  products: Product[]
): ProductDuplicateCheckResult {
  const cleanBarcode = input.barcode ? String(input.barcode).replace(/[^0-9A-Za-z]/g, '').trim() : '';
  const cleanSku = input.sku ? String(input.sku).trim().toLowerCase() : '';
  const cleanId = input.id ? String(input.id).trim() : '';
  const importQuantity = Number(input.quantity) > 0 ? Number(input.quantity) : 1;

  const inputTokens = tokenizeProduct(input.name, input.brand, input.weightVolume);

  // Helper to format success return
  const createDuplicateResult = (
    matchType: DuplicateMatchType,
    confidence: number,
    matchedProduct: Product,
    matchedVariant?: ProductVariant,
    customMessage?: string
  ): ProductDuplicateCheckResult => {
    const currentStock = Number(matchedProduct.stock_quantity ?? matchedProduct.stockQuantity ?? 0);
    const newStock = Math.round((currentStock + importQuantity) * 1000) / 1000;

    const pName = matchedProduct.name_uz || matchedProduct.nameUz || matchedProduct.barcode || 'Mahsulot';
    const defaultMsg = customMessage || `Mavjud mahsulot topildi: "${pName}". Yangi yaratilmaydi, qoldiq ${currentStock} dan ${newStock} ga oshiriladi va mavjud rasm saqlanadi.`;

    return {
      isDuplicate: true,
      matchType,
      confidence,
      matchedProduct,
      matchedVariant,
      currentStock,
      newStockAfterImport: newStock,
      existingImagePreserved: true,
      message: defaultMsg,
      details: {
        barcodeMatch: matchType === 'barcode',
        skuMatch: matchType === 'sku',
        normalizedNameMatch: matchType === 'exact_normalized_name',
        brandMatch: Boolean(inputTokens.brand && (matchedProduct.brand?.toLowerCase() === inputTokens.brand.toLowerCase())),
        weightVolumeMatch: matchType === 'brand_name_weight' || matchType === 'brand_name_volume',
        inputStandardKey: inputTokens.standardKey,
      },
    };
  };

  // =========================================================================
  // PRIORITY 1: BARCODE MATCH (Eng yuqori priority)
  // =========================================================================
  if (cleanBarcode) {
    for (const p of products) {
      // Direct product barcode
      if (p.barcode && p.barcode.replace(/[^0-9A-Za-z]/g, '').trim() === cleanBarcode) {
        return createDuplicateResult(
          'barcode',
          100,
          p,
          undefined,
          `✅ Shtrix-kod bo‘yicha to‘liq moslik: ${cleanBarcode} -> "${p.name_uz || p.nameUz}". Yangi tovar ochilmaydi, qoldiq oshiriladi va mavjud rasm saqlanadi.`
        );
      }
      // Product variants barcode
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        const matchedVar = p.variants.find(
          (v) => v.barcode && v.barcode.replace(/[^0-9A-Za-z]/g, '').trim() === cleanBarcode
        );
        if (matchedVar) {
          return createDuplicateResult(
            'barcode',
            100,
            p,
            matchedVar,
            `✅ Shtrix-kod bo‘yicha variant mosligi: ${cleanBarcode} -> "${p.name_uz || p.nameUz}" (${matchedVar.variantName}). Qoldiq oshiriladi.`
          );
        }
      }
    }
  }

  // =========================================================================
  // PRIORITY 2: PRODUCT ID / SKU MATCH
  // =========================================================================
  if (cleanId) {
    const matchedById = products.find((p) => p.id === cleanId);
    if (matchedById) {
      return createDuplicateResult(
        'sku',
        100,
        matchedById,
        undefined,
        `✅ Mahsulot ID bo‘yicha moslik topildi: ID ${cleanId}. Qoldiq oshiriladi, rasm o‘zgarmaydi.`
      );
    }
  }

  if (cleanSku) {
    for (const p of products) {
      if (p.sku && p.sku.trim().toLowerCase() === cleanSku) {
        return createDuplicateResult(
          'sku',
          98,
          p,
          undefined,
          `✅ SKU/Artikul bo‘yicha moslik: ${cleanSku} -> "${p.name_uz || p.nameUz}". Qoldiq oshiriladi.`
        );
      }
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        const matchedVar = p.variants.find((v) => v.sku && v.sku.trim().toLowerCase() === cleanSku);
        if (matchedVar) {
          return createDuplicateResult(
            'sku',
            98,
            p,
            matchedVar,
            `✅ SKU bo‘yicha variant mosligi: ${cleanSku} -> "${p.name_uz || p.nameUz}" (${matchedVar.variantName}).`
          );
        }
      }
    }
  }

  // =========================================================================
  // PRIORITY 3, 4, 5: NORMALIZED NAME, BRAND + PRODUCT + WEIGHT/VOLUME MATCH
  // =========================================================================
  const inputNorm = inputTokens.normalized;

  for (const p of products) {
    const pNameUz = p.name_uz || p.nameUz || '';
    const pNameRu = p.name_ru || p.nameRu || '';
    const pTokens = tokenizeProduct(pNameUz, p.brand, p.weight_volume || (p as any).weightVolume);

    // CRITICAL GUARD (Requirement 5):
    // If brand and name match, BUT weights differ (e.g. 70g vs 150g), they are NOT duplicates!
    const bothHaveWeight = Boolean(inputTokens.weightVolume && pTokens.weightVolume);
    const weightMismatch =
      bothHaveWeight &&
      inputTokens.weightVolume!.normalizedValueInBase !== pTokens.weightVolume!.normalizedValueInBase;

    if (weightMismatch) {
      // Do not consider this product a duplicate!
      continue;
    }

    // Exact normalized name match
    if (
      inputNorm === pTokens.normalized ||
      (pNameRu && inputNorm === normalizeProductName(pNameRu))
    ) {
      return createDuplicateResult(
        'exact_normalized_name',
        98,
        p,
        undefined,
        `✅ Normallashtirilgan nom bo‘yicha aniq moslik: "${pNameUz}". Qoldiq oshiriladi, rasm saqlanadi.`
      );
    }

    // Brand + Core Name + Weight / Volume Match
    if (
      inputTokens.brand &&
      pTokens.brand &&
      inputTokens.brand.toLowerCase() === pTokens.brand.toLowerCase() &&
      inputTokens.coreName &&
      pTokens.coreName &&
      (inputTokens.coreName === pTokens.coreName || inputTokens.coreName.includes(pTokens.coreName) || pTokens.coreName.includes(inputTokens.coreName))
    ) {
      if (bothHaveWeight && inputTokens.weightVolume!.normalizedValueInBase === pTokens.weightVolume!.normalizedValueInBase) {
        const isVol = inputTokens.weightVolume!.unit === 'l' || inputTokens.weightVolume!.unit === 'ml';
        return createDuplicateResult(
          isVol ? 'brand_name_volume' : 'brand_name_weight',
          96,
          p,
          undefined,
          `✅ Brend + Mahsulot + ${isVol ? 'Hajm' : 'Og‘irlik'} bo‘yicha to‘liq moslik: "${pNameUz}" (${inputTokens.weightVolume!.standardString}).`
        );
      }
    }
  }

  // =========================================================================
  // PRIORITY 6: FUZZY PRODUCT NAME MATCH (>= 85% similarity with Weight Guard)
  // =========================================================================
  let bestFuzzyMatch: { product: Product; score: number } | null = null;

  for (const p of products) {
    const pName = p.name_uz || p.nameUz || '';
    const pTokens = tokenizeProduct(pName, p.brand, p.weight_volume || (p as any).weightVolume);

    // Guard: Weight mismatch check
    const bothHaveWeight = Boolean(inputTokens.weightVolume && pTokens.weightVolume);
    if (
      bothHaveWeight &&
      inputTokens.weightVolume!.normalizedValueInBase !== pTokens.weightVolume!.normalizedValueInBase
    ) {
      continue;
    }

    const sim = calculateStringSimilarity(inputNorm, pTokens.normalized);
    if (sim >= 0.85) {
      if (!bestFuzzyMatch || sim > bestFuzzyMatch.score) {
        bestFuzzyMatch = { product: p, score: sim };
      }
    }
  }

  if (bestFuzzyMatch && bestFuzzyMatch.score >= 0.85) {
    const conf = Math.round(bestFuzzyMatch.score * 100);
    return createDuplicateResult(
      'fuzzy_name',
      conf,
      bestFuzzyMatch.product,
      undefined,
      `🔍 O‘xshash mahsulot topildi (${conf}% o‘xshashlik): "${bestFuzzyMatch.product.name_uz || bestFuzzyMatch.product.nameUz}". Qoldiq oshiriladi.`
    );
  }

  // =========================================================================
  // NO DUPLICATE FOUND: NEW PRODUCT FLOW
  // =========================================================================
  return {
    isDuplicate: false,
    matchType: 'none',
    confidence: 0,
    currentStock: 0,
    newStockAfterImport: importQuantity,
    existingImagePreserved: false,
    message: `✨ Yangi mahsulot! Bazada dublikat topilmadi. Yangi Product yaratiladi va internetdan real mahsulot rasmi qidiriladi.`,
    details: {
      barcodeMatch: false,
      skuMatch: false,
      normalizedNameMatch: false,
      brandMatch: false,
      weightVolumeMatch: false,
      inputStandardKey: inputTokens.standardKey,
    },
  };
}

// Convenient alias for server & backend imports
export const detectProductDuplicate = checkProductDuplicate;
