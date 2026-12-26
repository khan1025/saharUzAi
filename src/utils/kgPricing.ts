/**
 * SAHAR.UZ — Kilogram (KG) Product Detection & Precision Pricing Utilities
 *
 * Strictly scoped to kilogram-based products (`kg`, `кг`, `kilogramm`, `kilogram`).
 * Uses integer-gram arithmetic (weightGrams = Math.round(weightKg * 1000)) so
 * decimal weights like 0.250 kg, 1.250 kg, and 2.375 kg never suffer from
 * IEEE-754 floating-point drift.
 */

export interface KgCapableProductLike {
  unit?: string | null;
  measurement_unit?: string | null;
  unit_type?: string | null;
}

const KG_UNIT_SET = new Set([
  'kg',
  'кг',
  'kilogram',
  'kilogramm',
  'килограмм',
  'килограм',
]);

/**
 * Returns true ONLY if the provided unit string explicitly represents kilograms.
 * Non-KG units (dona, litr, blok, pachka, quti, pcs, etc.) always return false.
 */
export function isKgUnitString(raw?: string | null): boolean {
  if (!raw) return false;
  const cleaned = String(raw).trim().toLowerCase().replace(/\.+$/, '');
  return KG_UNIT_SET.has(cleaned);
}

/**
 * Checks whether a product is sold by kilogram using `measurement_unit`,
 * `unit_type`, or `unit`.
 */
export function isKgProduct(product?: KgCapableProductLike | null): boolean {
  if (!product) return false;
  const candidate = product.measurement_unit || product.unit_type || product.unit;
  return isKgUnitString(candidate);
}

export interface KgWeightParseResult {
  valid: boolean;
  value: number;
  grams: number;
  normalized: string;
  error?: string;
}

export interface PositiveAmountParseResult {
  valid: boolean;
  value: number;
  error?: string;
}

/**
 * Strictly parses and validates a kilogram weight input (UI or API).
 * Accepts dot and comma decimal separators (e.g. 0.050, 0.125, 0.63, 0.630, 0,630, 0.825, 1.375, 2.450, 5.675).
 * Rejects empty strings, zero, negative numbers, invalid characters, multiple separators, or values < 0.001 kg.
 * Normalizes to exact integer-gram precision (`grams / 1000`).
 */
export function parseKgWeightInput(raw: number | string | null | undefined): KgWeightParseResult {
  if (raw === null || raw === undefined) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Og‘irlik kiritilishi shart (masalan: 0.630 yoki 1.250 kg).',
    };
  }

  const rawStr = typeof raw === 'number' ? (Number.isFinite(raw) ? String(raw) : '') : String(raw);
  const trimmed = rawStr.trim().replace(/\s+/g, '');

  if (!trimmed) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Og‘irlik kiritilishi shart (masalan: 0.630 yoki 1.250 kg).',
    };
  }

  if (trimmed.startsWith('-')) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Og‘irlik manfiy bo‘lishi mumkin emas. 0 dan katta son kiriting.',
    };
  }

  const normalizedDot = trimmed.replace(/,/g, '.');
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalizedDot)) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Og‘irlik noto‘g‘ri formatda. Faqat musbat raqam va nuqta/vergul kiriting (masalan: 0.630).',
    };
  }

  const parsed = Number(normalizedDot);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Og‘irlik 0 dan katta bo‘lishi kerak (masalan: 0.250 yoki 0.630 kg).',
    };
  }

  const grams = Math.round(parsed * 1000);
  if (grams < 1) {
    return {
      valid: false,
      value: 0,
      grams: 0,
      normalized: '',
      error: 'Minimal og‘irlik 0.001 kg (1 gramm) bo‘lishi kerak.',
    };
  }

  const value = grams / 1000;
  return {
    valid: true,
    value,
    grams,
    normalized: value.toFixed(3),
  };
}

/**
 * Strictly parses a positive currency amount in UZS (1 kg price or manual final total).
 */
export function parsePositiveAmountInput(
  raw: number | string | null | undefined,
  fieldLabel = 'Narx'
): PositiveAmountParseResult {
  if (raw === null || raw === undefined) {
    return { valid: false, value: 0, error: `${fieldLabel} kiritilishi shart.` };
  }
  const rawStr = typeof raw === 'number' ? (Number.isFinite(raw) ? String(raw) : '') : String(raw);
  const trimmed = rawStr.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return { valid: false, value: 0, error: `${fieldLabel} kiritilishi shart.` };
  }
  if (trimmed.startsWith('-')) {
    return { valid: false, value: 0, error: `${fieldLabel} manfiy bo‘lishi mumkin emas.` };
  }
  const normalizedDot = trimmed.replace(/,/g, '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalizedDot)) {
    return {
      valid: false,
      value: 0,
      error: `${fieldLabel} faqat musbat raqamlardan iborat bo‘lishi kerak.`,
    };
  }
  const parsed = Number(normalizedDot);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, value: 0, error: `${fieldLabel} 0 dan katta bo‘lishi kerak.` };
  }
  const rounded = Math.round(parsed);
  if (rounded <= 0) {
    return { valid: false, value: 0, error: `${fieldLabel} kamida 1 so‘m bo‘lishi kerak.` };
  }
  return { valid: true, value: rounded };
}

/**
 * Normalizes a weight input (number or string with '.' or ',') to a finite
 * non-negative kg quantity with 3 decimal places (gram precision).
 */
export function normalizeKgWeight(raw: number | string | null | undefined): number {
  const res = parseKgWeightInput(raw);
  return res.valid ? res.value : 0;
}

/**
 * Formats a KG weight cleanly to 3 decimal places (e.g. 1.250, 0.250, 2.375).
 */
export function formatKgWeight(weightKg: number): string {
  const safe = Number.isFinite(weightKg) && weightKg >= 0 ? weightKg : 0;
  return safe.toFixed(3);
}

/**
 * Computes exact decimal line total without IEEE-754 floating-point drift:
 * `(weightGrams * unitPricePerKg) / 1000` (e.g. 0.825 kg * 4500 = 3712.5).
 */
export function calculateExactKgLineTotalDecimal(weightKg: number, unitPricePerKg: number): number {
  const grams = Math.round(normalizeKgWeight(weightKg) * 1000);
  const price = Math.round(Number(unitPricePerKg) || 0);
  if (grams <= 0 || price <= 0) return 0;
  return (grams * price) / 1000;
}

/**
 * Computes exact line total in UZS (whole so'm) using integer-gram arithmetic:
 * `Math.round((weightGrams * unitPricePerKg) / 1000)`
 * Consistent across frontend, backend, and receipt.
 */
export function calculateKgLineTotal(weightKg: number, unitPricePerKg: number): number {
  const grams = Math.round(normalizeKgWeight(weightKg) * 1000);
  const price = Math.round(Number(unitPricePerKg) || 0);
  if (grams <= 0 || price <= 0) return 0;
  return Math.round((grams * price) / 1000);
}

/**
 * Derives an equivalent 1 kg unit rate from a manual final total and weight.
 * Used for receipt/display clarity when cashier enters a manual final sum
 * (e.g. 1.250 kg + 5 600 so'm => 4 480 so'm/kg).
 */
export function deriveUnitPriceFromManualTotal(weightKg: number, manualFinalTotal: number): number {
  const grams = Math.round(normalizeKgWeight(weightKg) * 1000);
  const total = Math.round(Number(manualFinalTotal) || 0);
  if (grams <= 0 || total <= 0) return 0;
  return Math.round((total * 1000) / grams);
}

/**
 * Determines whether an employee/admin actor has permission to edit KG prices.
 * SUPER_ADMIN / MANAGER / ADMIN always have access; cashiers rely on
 * `permissions.can_edit_kg_price` (defaulting to true unless explicitly revoked).
 */
export function canActorEditKgPrice(
  permissions?: { can_edit_kg_price?: boolean } | null,
  role?: string | null
): boolean {
  const normRole = String(role || '').trim().toUpperCase();
  if (normRole === 'SUPER_ADMIN' || normRole === 'MANAGER' || normRole === 'ADMIN') {
    return true;
  }
  if (permissions && typeof permissions.can_edit_kg_price === 'boolean') {
    return permissions.can_edit_kg_price;
  }
  return true;
}
