/**
 * SAHAR.UZ Authoritative Pricing & Rounding Rules
 *
 * Rules:
 * 1. Default markup for inbound waybills: 27% (x 1.27)
 * 2. If handwritten price exists on waybill, keep handwritten price as sale price without 27% markup
 * 3. SAHAR.UZ Rounding Rule:
 *    Always round UP (ceil) to the next available value ending in ...800.
 *    Examples:
 *    - 11 200 -> 11 800
 *    - 10 500 -> 10 800
 *    - 46 300 -> 46 800
 *    - 87 700 -> 87 800
 *    - 46 800 -> 46 800
 *    - 46 801 -> 47 800
 */

export const SAHAR_DEFAULT_MARKUP_PERCENT = 30;
export const SAHAR_STANDARD_MARKUP_PERCENT = 30;

export {
  roundToNearestEndingInEight,
  calculateStandardSalePrice,
} from './saharWeightAndPricing';

/**
 * Rounds a number upwards to the next thousand ending in 800.
 * Never rounds down below the input price.
 */
export function roundToSahar800Rule(price: number): number {
  if (!price || isNaN(price) || price <= 0) return 800;
  const roundedCeil = Math.ceil(price);
  const thousands = Math.floor(roundedCeil / 1000);
  const candidate = thousands * 1000 + 800;
  if (candidate >= roundedCeil) {
    return candidate;
  }
  return (thousands + 1) * 1000 + 800;
}

export type PriceSourceType = 'handwritten' | 'auto_markup_800' | 'manual';

export interface CalculatedPriceResult {
  salePrice: number;
  priceSource: PriceSourceType;
  calculatedInitial: number;
  markupPercent: number;
  isHandwritten: boolean;
  requiresReview?: boolean;
}

/**
 * Computes the official SAHAR.UZ sale price for a product.
 * - If handwritten price is provided and > 0, it takes highest precedence.
 * - Otherwise, applies 27% markup and rounds up to ...800.
 */
export function calculateSaharSalePrice(
  costPrice: number,
  handwrittenPrice?: number | null,
  manualSalePrice?: number | null
): CalculatedPriceResult {
  const safeCost = Math.max(0, Number(costPrice) || 0);

  // 1. Manual user override
  if (manualSalePrice !== undefined && manualSalePrice !== null && manualSalePrice > 0) {
    const safeManual = Math.round(Number(manualSalePrice));
    return {
      salePrice: safeManual,
      priceSource: 'manual',
      calculatedInitial: safeManual,
      markupPercent: safeCost > 0 ? Math.round(((safeManual - safeCost) / safeCost) * 100) : 0,
      isHandwritten: false,
      requiresReview: false,
    };
  }

  // 2. Handwritten price on waybill row (e.g. 4000 written with pen at the end of row)
  if (handwrittenPrice !== undefined && handwrittenPrice !== null && Number(handwrittenPrice) > 0) {
    const safeHandwritten = Math.round(Number(handwrittenPrice));
    return {
      salePrice: safeHandwritten,
      priceSource: 'handwritten',
      calculatedInitial: safeHandwritten,
      markupPercent: safeCost > 0 ? Math.round(((safeHandwritten - safeCost) / safeCost) * 100) : 0,
      isHandwritten: true,
      requiresReview: false,
    };
  }

  // 3. Automatic 27% markup + ...800 rounding rule
  const initialCalculated = safeCost * (1 + SAHAR_DEFAULT_MARKUP_PERCENT / 100);
  const roundedSalePrice = roundToSahar800Rule(initialCalculated);

  return {
    salePrice: roundedSalePrice,
    priceSource: 'auto_markup_800',
    calculatedInitial: Math.round(initialCalculated),
    markupPercent: safeCost > 0 ? Math.round(((roundedSalePrice - safeCost) / safeCost) * 100) : SAHAR_DEFAULT_MARKUP_PERCENT,
    isHandwritten: false,
    requiresReview: safeCost <= 0,
  };
}
