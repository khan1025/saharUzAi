import React from 'react';

/**
 * ============================================================================
 * GS1 STANDARD EAN-13 & CODE-128 BARCODE GENERATION & UNIT-PRICE CALCULATOR
 * "Korzinka / Havas / Makro / Olma Supermarket Standard"
 * ============================================================================
 */

// EAN-13 Encoding Tables
const L_CODE = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];

const G_CODE = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];

const R_CODE = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];

const PARITIES = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

/**
 * Calculates standard GS1 EAN-13 check digit for a 12-digit string
 */
export function calculateEan13CheckDigit(first12: string): number {
  if (first12.length < 12) return 0;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(first12[i], 10) || 0;
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Validates and formats EAN-13
 */
export function validateEan13(code: string): {
  isValid: boolean;
  cleanCode: string;
  checkDigit: number;
  formatted: string;
  isCorrected: boolean;
} {
  const digits = (code || '').replace(/\D/g, '');

  if (digits.length === 12) {
    const cd = calculateEan13CheckDigit(digits);
    const complete = `${digits}${cd}`;
    return {
      isValid: true,
      cleanCode: complete,
      checkDigit: cd,
      formatted: `${complete[0]} ${complete.slice(1, 7)} ${complete.slice(7, 13)}`,
      isCorrected: true,
    };
  }

  if (digits.length === 13) {
    const expectedCd = calculateEan13CheckDigit(digits.slice(0, 12));
    const actualCd = parseInt(digits[12], 10);
    const isValid = actualCd === expectedCd;
    const cleanCode = isValid ? digits : `${digits.slice(0, 12)}${expectedCd}`;

    return {
      isValid,
      cleanCode,
      checkDigit: expectedCd,
      formatted: `${cleanCode[0]} ${cleanCode.slice(1, 7)} ${cleanCode.slice(7, 13)}`,
      isCorrected: !isValid,
    };
  }

  return {
    isValid: false,
    cleanCode: digits,
    checkDigit: 0,
    formatted: code,
    isCorrected: false,
  };
}

/**
 * Checks if code is genuine numeric EAN-13 or standard SKU
 */
export function detectBarcodeType(code: string): 'EAN13' | 'CODE128' {
  const digits = (code || '').replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && /^\d+$/.test(digits)) {
    return 'EAN13';
  }
  return 'CODE128';
}

/**
 * Generates exact boolean pattern for EAN-13 barcode (true = black bar, false = white space)
 * Returns array of 95 boolean modules
 */
export function generateEan13Modules(code: string): boolean[] | null {
  const { cleanCode, isValid, isCorrected } = validateEan13(code);
  if (!isValid && !isCorrected) return null;
  if (cleanCode.length !== 13) return null;

  const firstDigit = parseInt(cleanCode[0], 10);
  const parity = PARITIES[firstDigit] || 'LLLLLL';

  const modules: boolean[] = [];

  // 1. Left Guard Bar: 101
  modules.push(true, false, true);

  // 2. Left 6 Digits
  for (let i = 0; i < 6; i++) {
    const digit = parseInt(cleanCode[i + 1], 10);
    const patternType = parity[i];
    const bitString = patternType === 'L' ? L_CODE[digit] : G_CODE[digit];
    for (let b = 0; b < 7; b++) {
      modules.push(bitString[b] === '1');
    }
  }

  // 3. Center Guard Bar: 01010
  modules.push(false, true, false, true, false);

  // 4. Right 6 Digits (always R code)
  for (let i = 0; i < 6; i++) {
    const digit = parseInt(cleanCode[i + 7], 10);
    const bitString = R_CODE[digit];
    for (let b = 0; b < 7; b++) {
      modules.push(bitString[b] === '1');
    }
  }

  // 5. Right Guard Bar: 101
  modules.push(true, false, true);

  return modules; // Exactly 95 modules
}

// Code-128 Patterns for basic alphanumeric representation
const C128_PATTERNS: Record<number, string> = {
  0: '212222', 1: '222122', 2: '222221', 3: '121223', 4: '121322',
  5: '131222', 6: '122213', 7: '122312', 8: '132212', 9: '221213',
  10: '221312', 11: '231212', 12: '112232', 13: '122132', 14: '122231',
  15: '113222', 16: '123122', 17: '123221', 18: '223211', 19: '221132',
  20: '221231', 21: '213212', 22: '223112', 23: '312131', 24: '311222',
  25: '321122', 26: '321221', 27: '312212', 28: '322112', 29: '322211',
  30: '212123', 31: '212321', 32: '232121', 33: '111323', 34: '131123',
  35: '131321', 36: '112313', 37: '132113', 38: '132311', 39: '211313',
  40: '231113', 41: '231311', 42: '112133', 43: '112331', 44: '132131',
  45: '113123', 46: '113321', 47: '133121', 48: '313121', 49: '211331',
  50: '231131', 51: '213113', 52: '213311', 53: '213131', 54: '311123',
  55: '311321', 56: '331121', 57: '312113', 58: '312311', 59: '332111',
  60: '314111', 61: '221411', 62: '431111', 63: '111224', 64: '111422',
  65: '121124', 66: '121421', 67: '141122', 68: '141221', 69: '112214',
  70: '112412', 71: '122114', 72: '122411', 73: '142112', 74: '142211',
  75: '241211', 76: '221114', 77: '413111', 78: '241112', 79: '134111',
  80: '111242', 81: '121142', 82: '121241', 83: '114212', 84: '124112',
  85: '124211', 86: '411212', 87: '421112', 88: '421211', 89: '212141',
  90: '214121', 91: '412121', 92: '111143', 93: '111341', 94: '131141',
  95: '114113', 96: '114311', 97: '411113', 98: '411311', 99: '113141',
  100: '114131', 101: '311141', 102: '411131', 103: '211412', // START A
  104: '211214', // START B
  105: '211232', // START C
  106: '2331112', // STOP
};

/**
 * Generates Code-128 binary modules for arbitrary alphanumeric string (SKU, internal codes)
 */
export function generateCode128Modules(code: string): boolean[] {
  const clean = (code || 'SKU-001').toUpperCase().slice(0, 30);
  const values: number[] = [104]; // Start B

  for (let i = 0; i < clean.length; i++) {
    const charCode = clean.charCodeAt(i);
    // ASCII 32 - 126
    const val = charCode - 32;
    if (val >= 0 && val <= 94) {
      values.push(val);
    } else {
      values.push(0);
    }
  }

  // Checksum: (Start + sum(val * pos)) % 103
  let checksum = values[0];
  for (let i = 1; i < values.length; i++) {
    checksum += values[i] * i;
  }
  values.push(checksum % 103);
  values.push(106); // Stop

  const modules: boolean[] = [];
  for (const val of values) {
    const pattern = C128_PATTERNS[val] || '211214';
    let isBar = true;
    for (let i = 0; i < pattern.length; i++) {
      const width = parseInt(pattern[i], 10);
      for (let w = 0; w < width; w++) {
        modules.push(isBar);
      }
      isBar = !isBar;
    }
  }

  return modules;
}

/**
 * Supermarket Unit Price Calculator
 * Calculates price per 1 kg, 1 L, or per piece accurately.
 * Never invents units or weights; only computes if data is legitimately present.
 */
export function calculateUnitPrice(
  price: number,
  weightVolume?: string,
  unit?: string
): {
  unitPriceText: string;
  baseUnit: string;
  unitPriceValue: number;
} | null {
  if (!price || price <= 0) return null;

  const raw = `${weightVolume || ''} ${unit || ''}`.trim().toLowerCase();
  if (!raw) return null;

  // 1. Grams: e.g. "450 g", "450g", "250 gr", "800 gramm"
  const gramMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramm|гр|г)\b/);
  if (gramMatch) {
    const grams = parseFloat(gramMatch[1].replace(',', '.'));
    if (grams > 0 && grams < 100000) {
      const kg = grams / 1000;
      const unitPrice = Math.round(price / kg);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/kg`,
        baseUnit: 'kg',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 2. Kilograms: e.g. "1 kg", "2.5 kg", "1.25 кг"
  const kgMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilogramm|кг)\b/);
  if (kgMatch) {
    const kg = parseFloat(kgMatch[1].replace(',', '.'));
    if (kg > 0) {
      const unitPrice = Math.round(price / kg);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/kg`,
        baseUnit: 'kg',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 3. Milliliters: e.g. "500 ml", "250 ml", "330 мл"
  const mlMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:ml|миллилитр|мл)\b/);
  if (mlMatch) {
    const ml = parseFloat(mlMatch[1].replace(',', '.'));
    if (ml > 0 && ml < 100000) {
      const liters = ml / 1000;
      const unitPrice = Math.round(price / liters);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/L`,
        baseUnit: 'L',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 4. Liters: e.g. "1 L", "1.5 l", "2 litr", "1 л"
  const literMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:l|litr|литр|л)\b/);
  if (literMatch) {
    const liters = parseFloat(literMatch[1].replace(',', '.'));
    if (liters > 0) {
      const unitPrice = Math.round(price / liters);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/L`,
        baseUnit: 'L',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 5. Piece / Pack: e.g. "10 dona", "12 dona", "24 pcs", "10 шт"
  const pcsMatch = raw.match(/(\d+)\s*(?:dona|pcs|sht|шт)\b/);
  if (pcsMatch) {
    const count = parseInt(pcsMatch[1], 10);
    if (count > 1) {
      const unitPrice = Math.round(price / count);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/dona`,
        baseUnit: 'dona',
        unitPriceValue: unitPrice,
      };
    }
  }

  return null;
}

/**
 * Supermarket Crisp Scalable Barcode Component
 * Generates vector SVG with exact guard marks, crisp bars, and human-readable text.
 */
export interface BarcodeDisplayProps {
  code: string;
  type?: 'EAN13' | 'CODE128' | 'AUTO';
  height?: number;
  width?: string | number;
  showText?: boolean;
  className?: string;
  fontSize?: number;
}

export const BarcodeDisplay: React.FC<BarcodeDisplayProps> = ({
  code,
  type = 'AUTO',
  height = 42,
  width = '100%',
  showText = true,
  className = '',
  fontSize = 9,
}) => {
  const resolvedType = type === 'AUTO' ? detectBarcodeType(code) : type;

  let modules: boolean[] | null = null;
  let displayText = code || '0000000000000';

  if (resolvedType === 'EAN13') {
    const validation = validateEan13(code);
    modules = generateEan13Modules(code);
    displayText = validation.formatted;
  }

  if (!modules || modules.length === 0) {
    modules = generateCode128Modules(code);
    displayText = code || 'SKU-001';
  }

  const totalModules = modules.length;
  const viewBoxWidth = totalModules;
  const barHeight = showText ? height - fontSize - 4 : height;

  return (
    <div className={`flex flex-col items-center justify-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${viewBoxWidth} ${barHeight}`}
        preserveAspectRatio="none"
        style={{ width: typeof width === 'number' ? `${width}px` : width, height: `${barHeight}px` }}
        className="block overflow-visible"
      >
        {modules.map((isBlack, index) => {
          if (!isBlack) return null;
          return (
            <rect
              key={index}
              x={index}
              y={0}
              width={1}
              height={barHeight}
              fill="#000000"
              shapeRendering="crispEdges"
            />
          );
        })}
      </svg>

      {showText && (
        <span
          className="font-mono font-bold tracking-widest text-black block mt-0.5 leading-none text-center"
          style={{ fontSize: `${fontSize}px` }}
        >
          {displayText}
        </span>
      )}
    </div>
  );
};
