/**
 * SAHAR.UZ Professional Weight Detection, Pricing & Standard Payment Constants
 */

import { UniversalPaymentCategory } from '../types';

export type SaharStandardPaymentCode = 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';

export interface SaharPaymentCodeMeta {
  code: SaharStandardPaymentCode;
  label: string;
  fullName: string;
  fullMeaning?: string;
  category: UniversalPaymentCategory;
  cashImpactDescription: string;
  isCashDrawerOutflow: boolean;
  color: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

export const SAHAR_PAYMENT_CODES: Record<SaharStandardPaymentCode, SaharPaymentCodeMeta> = {
  KAS: {
    code: 'KAS',
    label: 'KAS',
    fullName: 'Kassa — naqd pul',
    fullMeaning: 'Kassa — naqd pul',
    category: 'TODAY_CASH',
    cashImpactDescription: 'Bugungi naqd kassadan chiqim',
    isCashDrawerOutflow: true,
    color: '#10b981',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    badgeText: 'text-emerald-700 dark:text-emerald-300',
    badgeBorder: 'border-emerald-200 dark:border-emerald-800',
  },
  KLIK: {
    code: 'KLIK',
    label: 'KLIK',
    fullName: 'Click to‘lovi',
    fullMeaning: 'Click to‘lovi',
    category: 'CLICK',
    cashImpactDescription: 'Naqd kassaga ta’sir qilmaydi (Click orqali to‘lov)',
    isCashDrawerOutflow: false,
    color: '#3b82f6',
    badgeBg: 'bg-blue-50 dark:bg-blue-950/40',
    badgeText: 'text-blue-700 dark:text-blue-300',
    badgeBorder: 'border-blue-200 dark:border-blue-800',
  },
  PER: {
    code: 'PER',
    label: 'PER',
    fullName: 'Перечисление — bank orqali o‘tkazma',
    fullMeaning: 'Перечисление — bank orqali o‘tkazma',
    category: 'BANK_TRANSFER',
    cashImpactDescription: 'Bank hisobiga ta’sir qiladi (naqd kassadan emas)',
    isCashDrawerOutflow: false,
    color: '#8b5cf6',
    badgeBg: 'bg-purple-50 dark:bg-purple-950/40',
    badgeText: 'text-purple-700 dark:text-purple-300',
    badgeBorder: 'border-purple-200 dark:border-purple-800',
  },
  UY: {
    code: 'UY',
    label: 'UY',
    fullName: 'Oldingi naqd pul qoldig‘idan to‘lov',
    fullMeaning: 'Oldingi naqd pul qoldig‘idan to‘lov',
    category: 'OLD_CASH',
    cashImpactDescription: 'Oldingi naqd qoldiqdan foydalanish (bugungi kassadan ayrilmaydi)',
    isCashDrawerOutflow: false,
    color: '#f59e0b',
    badgeBg: 'bg-amber-50 dark:bg-amber-950/40',
    badgeText: 'text-amber-700 dark:text-amber-300',
    badgeBorder: 'border-amber-200 dark:border-amber-800',
  },
  QARZ: {
    code: 'QARZ',
    label: 'QARZ',
    fullName: 'Yetkazib beruvchiga qarz (kreditorlik qarzi)',
    fullMeaning: 'Yetkazib beruvchiga qarz (kreditorlik qarzi)',
    category: 'CREDIT',
    cashImpactDescription: 'Hozircha pul chiqimi emas (yetkazib beruvchiga qarz oshadi)',
    isCashDrawerOutflow: false,
    color: '#ef4444',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/40',
    badgeText: 'text-rose-700 dark:text-rose-300',
    badgeBorder: 'border-rose-200 dark:border-rose-800',
  },
};

/**
 * Normalizes payment abbreviations (e.g., "кас", "пер", "клик", "уй", "карз") to standard SAHAR codes.
 */
export function normalizePaymentMark(raw?: string | null): SaharStandardPaymentCode | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();

  if (clean.includes('кас') || clean.includes('kas') || clean.includes('налич') || clean.includes('накт') || clean.includes('naqd')) {
    return 'KAS';
  }
  if (clean.includes('клик') || clean.includes('klik') || clean.includes('click') || clean.includes('payme')) {
    return 'KLIK';
  }
  if (clean.includes('пер') || clean.includes('per') || clean.includes('перечисл') || clean.includes('банк') || clean.includes('bank')) {
    return 'PER';
  }
  if (clean.includes('уй') || clean.includes('uy') || clean.includes('старые') || clean.includes('eski')) {
    return 'UY';
  }
  if (clean.includes('карз') || clean.includes('qarz') || clean.includes('долг') || clean.includes('kredit') || clean.includes('credit')) {
    return 'QARZ';
  }

  return null;
}

/**
 * Packaging pattern information for beverage and boxed products (e.g. 1X6, 1X12, 1X24)
 */
export interface ProductPackagingInfo {
  isPackagedProduct: boolean;
  isBeverage: boolean;
  unitsPerPackage: number;
  packageType: 'block' | 'box' | 'pack' | 'item';
  baseUnit: 'dona' | 'kg' | 'litr';
  volumeOrWeightString?: string;
  volumeLiters?: number;
  detectionSource: 'name_pattern' | 'unit_field' | 'product_master';
  confidence: number;
}

/**
 * Detects if product is a beverage or bottled liquid where volume (e.g. 1LT, 1.5L, 500ML)
 * must NEVER be confused with kg weight.
 */
export function isPackagedBeverage(name: string, rawUnit?: string): boolean {
  if (!name) return false;
  const n = name.toUpperCase();
  const u = (rawUnit || '').toUpperCase();

  const beverageKeywords = [
    'COCA-COLA', 'COCA COLA', 'COKE', 'SPRITE', 'FANTA', 'FUSE', 'FUSETEA',
    'CAPPY', 'PEPSI', 'MIRINDA', '7UP', 'DIROL', 'RED BULL', 'FLASH', 'GORILLA',
    'ADRENALIN', 'HYDRA', 'DENA', 'BLISS', 'SOCHNAYA', 'ARCTIC', 'SUVI',
    'WATER', 'SMRKD', 'PET', 'CAN', 'RB', 'UTC', 'NAM', 'SAM', 'NF'
  ];

  const hasBeverageWord = beverageKeywords.some((w) => n.includes(w));
  const hasLiquidVolume = /\b(\d+(?:[.,]\d+)?)\s*(?:LT|L|ML|Л|МЛ|LITR|LITER)\b/i.test(name);
  const hasMultiplier = /\b\d+\s*[xX*]\s*\d+\b/.test(name);
  const isCaseUnit = u === 'CASE' || u.includes('БЛОК') || u.includes('BLOCK') || u.includes('УПАК');

  return (hasBeverageWord && (hasLiquidVolume || hasMultiplier || isCaseUnit)) ||
         (hasLiquidVolume && (hasMultiplier || isCaseUnit)) ||
         (hasBeverageWord && hasLiquidVolume);
}

/**
 * Extracts packaging multiplier from product name or unit (e.g. "SPRITE PET 1LT 1X6 NF" -> 6 units per block)
 */
export function extractPackagingPattern(name: string, rawUnit?: string): ProductPackagingInfo | null {
  if (!name && !rawUnit) return null;
  const cleanName = (name || '').trim();
  const u = (rawUnit || '').trim().toLowerCase();
  const isBev = isPackagedBeverage(cleanName, rawUnit);

  // Match patterns like: 1X6, 1X12, 1X24, 1*6, 1x12, 1X4, 1X8, 1X10, 1X15, 1X20, 1X30
  const multiplierRegex = /(?:^|\s|[(\[,_-])(?:1|[0-9]+)\s*[xX*]\s*([0-9]+)(?:$|\s|[)\].,_-])/;
  const match = cleanName.match(multiplierRegex);

  let unitsPerPackage = 1;
  let hasExplicitPattern = false;

  if (match && match[1]) {
    const parsed = parseInt(match[1], 10);
    if (!isNaN(parsed) && parsed > 1 && parsed <= 200) {
      unitsPerPackage = parsed;
      hasExplicitPattern = true;
    }
  }

  // Common Case / Block detection
  const isCase = u === 'case' || u === 'блок' || u === 'blok' || u === 'block' || u === 'упак' || u === 'упаковка';
  const isBox = u === 'box' || u === 'karobka' || u === 'коробка' || u === 'quti';
  const isPack = u === 'pack' || u === 'pachka' || u === 'пачка';

  if (!hasExplicitPattern && !isBev && !isCase && !isBox && !isPack) {
    return null;
  }

  // If beverage in case/block without explicit pattern, default to typical packaging
  if (unitsPerPackage === 1) {
    if (cleanName.includes('1.5L') || cleanName.includes('1.5 L') || cleanName.includes('1,5 L') || cleanName.includes('1,5L')) {
      unitsPerPackage = 6;
    } else if (cleanName.includes('1LT') || cleanName.includes('1L') || cleanName.includes('1 L')) {
      unitsPerPackage = 6;
    } else if (cleanName.includes('0.5L') || cleanName.includes('500ML') || cleanName.includes('0,5L')) {
      unitsPerPackage = 12;
    } else if (cleanName.includes('250ML')) {
      unitsPerPackage = 24;
    } else if (isCase || isBev) {
      unitsPerPackage = 12; // Standard fallback for beverage cases
    }
  }

  // Extract volume string if present (e.g. "1LT", "500ML", "1.5L")
  const volMatch = cleanName.match(/\b(\d+(?:[.,]\d+)?)\s*(LT|L|ML|Л|МЛ|LITR)\b/i);
  let volumeOrWeightString: string | undefined = undefined;
  let volumeLiters: number | undefined = undefined;

  if (volMatch) {
    volumeOrWeightString = volMatch[0];
    const val = parseFloat(volMatch[1].replace(',', '.'));
    const unitStr = volMatch[2].toUpperCase();
    if (unitStr === 'ML' || unitStr === 'МЛ') {
      volumeLiters = val / 1000;
    } else {
      volumeLiters = val;
    }
  }

  const packageType: 'block' | 'box' | 'pack' | 'item' = isBox ? 'box' : (isPack ? 'pack' : 'block');

  return {
    isPackagedProduct: true,
    isBeverage: isBev,
    unitsPerPackage,
    packageType,
    baseUnit: 'dona',
    volumeOrWeightString,
    volumeLiters,
    detectionSource: hasExplicitPattern ? 'name_pattern' : (isCase ? 'unit_field' : 'name_pattern'),
    confidence: hasExplicitPattern ? 0.98 : (isCase ? 0.92 : 0.85),
  };
}

/**
 * Extracts weight in kg from product name (e.g., "Qarsildo Toshkent 2.5kg", "SNIKERS (3kg)", "Lochira choko 3,5 kg")
 * Strictly ensures liquids and beverages (e.g. "SPRITE PET 1LT 1X6 NF") are NEVER extracted as kg weight!
 */
export function extractWeightFromProductName(name: string): number | null {
  if (!name) return null;

  // CRITICAL SAFEGUARD: If this is a beverage or liquid product with volume (LT, L, ML) or package multiplier (1X6, 1X12),
  // it is NEVER a weight product!
  if (isPackagedBeverage(name)) {
    return null;
  }

  // Match patterns strictly like: (2.5kg), 2.5 kg, 3кг, 3,5 kg, 5kg
  const patterns = [
    /(?:^|\s|\()(\d+(?:[.,]\d+)?)\s*(?:kg|кг|kilo|кило)(?:\)|\s|$)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:kg|кг)\b/i,
  ];

  for (const regex of patterns) {
    const match = name.match(regex);
    if (match && match[1]) {
      const num = parseFloat(match[1].replace(',', '.'));
      if (!isNaN(num) && num > 0) {
        return Math.round(num * 1000) / 1000;
      }
    }
  }

  return null;
}

/**
 * Rounds a number upwards to the nearest integer >= price ending in 8.
 * Formula:
 * Examples:
 * - 36 400 -> 36 408
 * - 36 408 -> 36 408
 * - 36 409 -> 36 418
 * - 41 600 -> 41 608
 */
export function roundToNearestEndingInEight(price: number): number {
  if (!price || isNaN(price) || price <= 0) return 8;
  const ceilPrice = Math.ceil(price);
  const remainder = ceilPrice % 10;
  if (remainder <= 8) {
    return ceilPrice + (8 - remainder);
  }
  return ceilPrice + (18 - remainder);
}

/**
 * Computes standard selling price with 30% markup and rounding to end in 8.
 */
export function calculateStandardSalePrice(
  costPrice: number,
  markupPercent: number = 30
): {
  costPrice: number;
  markupPercent: number;
  markupAmount: number;
  calculatedPrice: number;
  roundedSalePrice: number;
} {
  const safeCost = Math.max(0, Number(costPrice) || 0);
  const safeMarkup = typeof markupPercent === 'number' && !isNaN(markupPercent) ? markupPercent : 30;
  const markupAmount = Math.round(safeCost * (safeMarkup / 100));
  const calculatedPrice = safeCost + markupAmount;
  const roundedSalePrice = roundToNearestEndingInEight(calculatedPrice);

  return {
    costPrice: safeCost,
    markupPercent: safeMarkup,
    markupAmount,
    calculatedPrice,
    roundedSalePrice,
  };
}

/**
 * SAHAR.UZ Unified Price Calculator
 * Handles handwritten prices, manual override prices, and 27-30% markup ending in 8.
 */
export function calculateSaharSalePrice(
  costPrice: number,
  handwrittenPrice?: number | null,
  manualSalePrice?: number | null,
  markupPercent: number = 27
): {
  salePrice: number;
  roundedSalePrice: number;
  costPrice: number;
  priceSource: 'manual' | 'handwritten' | 'auto_markup_800' | 'existing';
  markupPercent: number;
  markupAmount: number;
  calculatedPrice: number;
  calculatedInitial: number;
} {
  const safeCost = Math.max(0, Number(costPrice) || 0);

  if (manualSalePrice && manualSalePrice > 0) {
    return {
      salePrice: Math.round(manualSalePrice),
      roundedSalePrice: Math.round(manualSalePrice),
      costPrice: safeCost,
      priceSource: 'manual',
      markupPercent: safeCost > 0 ? Math.round(((manualSalePrice - safeCost) / safeCost) * 100) : 0,
      markupAmount: Math.max(0, manualSalePrice - safeCost),
      calculatedPrice: manualSalePrice,
      calculatedInitial: manualSalePrice,
    };
  }

  if (handwrittenPrice && handwrittenPrice > 0) {
    return {
      salePrice: Math.round(handwrittenPrice),
      roundedSalePrice: Math.round(handwrittenPrice),
      costPrice: safeCost,
      priceSource: 'handwritten',
      markupPercent: safeCost > 0 ? Math.round(((handwrittenPrice - safeCost) / safeCost) * 100) : 0,
      markupAmount: Math.max(0, handwrittenPrice - safeCost),
      calculatedPrice: handwrittenPrice,
      calculatedInitial: handwrittenPrice,
    };
  }

  const standard = calculateStandardSalePrice(safeCost, markupPercent);
  return {
    salePrice: standard.roundedSalePrice,
    roundedSalePrice: standard.roundedSalePrice,
    costPrice: safeCost,
    priceSource: 'auto_markup_800',
    markupPercent: standard.markupPercent,
    markupAmount: standard.markupAmount,
    calculatedPrice: standard.calculatedPrice,
    calculatedInitial: standard.calculatedPrice,
  };
}

export interface ChainDiscountStep {
  stepIndex: number;
  discountPercent: number;
  multiplier: number;
  discountAmount: number;
  priceAfterDiscount: number;
}

export interface ChainDiscountResult {
  initialPrice: number;
  discountPercentages: number[];
  steps: ChainDiscountStep[];
  compoundMultiplier: number;
  finalPrice: number;
  totalDiscountAmount: number;
  effectiveDiscountPercent: number;
  formulaString: string;
}

/**
 * Calculates compound chain discounts (e.g. 85,300 with discounts 8% + 4% + 1%).
 * Step 1: 85,300 * 0.92 = 78,476
 * Step 2: 78,476 * 0.96 = 75,336.96
 * Step 3: 75,336.96 * 0.99 = 74,583.59 -> 74,584
 * Also supports manual override if invoice shows specific rounded net price (e.g. 74,211).
 */
export function calculateChainDiscounts(
  initialPrice: number,
  discountsInput: string | number[]
): ChainDiscountResult {
  const safeInitial = Math.max(0, Number(initialPrice) || 0);
  let percentages: number[] = [];

  if (Array.isArray(discountsInput)) {
    percentages = discountsInput.filter((n) => typeof n === 'number' && !isNaN(n) && n > 0 && n < 100);
  } else if (typeof discountsInput === 'string') {
    const matches = discountsInput.match(/\d+(?:[.,]\d+)?/g);
    if (matches) {
      percentages = matches
        .map((m) => parseFloat(m.replace(',', '.')))
        .filter((n) => !isNaN(n) && n > 0 && n < 100);
    }
  }

  if (percentages.length === 0 || safeInitial <= 0) {
    return {
      initialPrice: safeInitial,
      discountPercentages: [],
      steps: [],
      compoundMultiplier: 1,
      finalPrice: safeInitial,
      totalDiscountAmount: 0,
      effectiveDiscountPercent: 0,
      formulaString: '',
    };
  }

  let current = safeInitial;
  const steps: ChainDiscountStep[] = [];
  let compoundMultiplier = 1;

  for (let i = 0; i < percentages.length; i++) {
    const pct = percentages[i];
    const multiplier = (100 - pct) / 100;
    compoundMultiplier *= multiplier;
    const prev = current;
    current = current * multiplier;
    steps.push({
      stepIndex: i + 1,
      discountPercent: pct,
      multiplier,
      discountAmount: Math.round(prev - current),
      priceAfterDiscount: Math.round(current * 100) / 100,
    });
  }

  const finalPrice = Math.round(current);
  const totalDiscountAmount = Math.max(0, safeInitial - finalPrice);
  const effectiveDiscountPercent = safeInitial > 0
    ? Math.round(((safeInitial - finalPrice) / safeInitial) * 1000) / 10
    : 0;
  const formulaString = percentages.map((p) => `${p}%`).join(' + ');

  return {
    initialPrice: safeInitial,
    discountPercentages: percentages,
    steps,
    compoundMultiplier,
    finalPrice,
    totalDiscountAmount,
    effectiveDiscountPercent,
    formulaString,
  };
}

