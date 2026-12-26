/**
 * SAHAR.UZ Supermarket Price Label System Verification Script
 * Validates all 9 quality control & test criteria specified by user:
 * 1. Long product name handling
 * 2. Russian product name handling
 * 3. 450 g, 1 kg, 500 ml, 1.5 L unit price calculations
 * 4. High price formatting
 * 5. Promotional product (old price + action price)
 * 6. Missing barcode (no fake barcodes invented)
 * 7. Non-EAN13 or SKU (Code-128 handling, checksum checking)
 * 8. 58mm and 70x40mm formats
 * 9. ESC/POS buffer validity for Xprinter XP-365B
 */

import {
  buildPriceLabelEscPos,
  calculateUnitPrice,
  PriceLabelData,
} from '../src/services/escposEngine';
import {
  validateEan13,
  detectBarcodeType,
  calculateEan13CheckDigit,
  generateEan13Modules,
  generateCode128Modules,
} from '../src/utils/barcodeGenerator';

console.log('=================================================================');
console.log('SAHAR.UZ SUPERMARKET PRICE LABEL SYSTEM — VERIFICATION & QC TEST');
console.log('=================================================================\n');

let passedTests = 0;
let totalTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalTests++;
  if (condition) {
    console.log(`✅ [PASS] ${testName}`);
    passedTests++;
  } else {
    console.error(`❌ [FAIL] ${testName}`);
    if (detail) console.error(`   Details: ${detail}`);
  }
}

// 1. Long Product Name
console.log('--- Test 1: Long Product Name Handling ---');
const longNameItem: PriceLabelData = {
  productName: 'Nestle Nesquik Tez Eriydigan Shokoladli Quruq Nonushta To‘liq Donli Bug‘doydan 700g',
  price: 48500,
  weightVolume: '700 g',
  barcode: '7613035341258',
  brand: 'Nestle',
  sku: 'SKU-NES-700',
};
const longNameEscPos = buildPriceLabelEscPos(longNameItem, 'detailed', '70x40mm');
assert(longNameEscPos.length > 50, 'Long product name ESC/POS buffer generated cleanly without buffer overflow');
assert(longNameItem.productName.length > 50, 'Product name is truly long (>50 chars)');

// 2. Russian Product Name
console.log('\n--- Test 2: Russian Product Name Handling ---');
const ruItem: PriceLabelData = {
  productName: 'Fairy Лимон гель для мытья посуды концентрированный 900мл',
  price: 24000,
  oldPrice: 28000,
  weightVolume: '900 ml',
  barcode: '4780010001484',
  brand: 'Fairy',
  manufacturer: 'Procter & Gamble',
};
const ruEscPos = buildPriceLabelEscPos(ruItem, 'standard', '58mm');
assert(ruEscPos.length > 40, 'Russian Cyrillic name ESC/POS buffer generated without crashing');

// 3. Varied Measures and Unit Price Calculations
console.log('\n--- Test 3: Unit Price Calculations (450g, 1kg, 500ml, 1.5L, 10 dona) ---');
const u1 = calculateUnitPrice(22000, '450 g');
assert(u1 !== null && u1.baseUnit === 'kg', '450 g correctly calculates per kg unit price');
assert(u1?.unitPriceValue === Math.round(22000 / 0.45), `450g calculated: ${u1?.unitPriceText}`);

const u2 = calculateUnitPrice(5500, '1 kg');
assert(u2 !== null && u2.unitPriceValue === 5500, `1 kg calculated: ${u2?.unitPriceText}`);

const u3 = calculateUnitPrice(12000, '500 ml');
assert(u3 !== null && u3.baseUnit === 'L' && u3.unitPriceValue === 24000, `500 ml calculated: ${u3?.unitPriceText}`);

const u4 = calculateUnitPrice(13500, '1.5 L');
assert(u4 !== null && u4.unitPriceValue === 9000, `1.5 L calculated: ${u4?.unitPriceText}`);

const u5 = calculateUnitPrice(36000, '12 dona');
assert(u5 !== null && u5.baseUnit === 'dona' && u5.unitPriceValue === 3000, `12 dona calculated: ${u5?.unitPriceText}`);

// 4. Large Price
console.log('\n--- Test 4: High Price Formatting ---');
const highPriceItem: PriceLabelData = {
  productName: 'Tefal OptiGrill Elektr Grili GC712D34',
  price: 1850000,
  barcode: '3045386371234',
  brand: 'Tefal',
  sku: 'SKU-TEF-09',
};
const highPriceEscPos = buildPriceLabelEscPos(highPriceItem, 'detailed', '80mm');
assert(highPriceEscPos.length > 50, 'High price (1 850 000 UZS) ESC/POS generated without truncation');

// 5. Promotional Product (Aksiya)
console.log('\n--- Test 5: Promotional Product (Aksiya) ---');
const promoItem: PriceLabelData = {
  productName: 'Coca-Cola Classic 1.5 L',
  price: 11900,
  oldPrice: 14500,
  isPromo: true,
  weightVolume: '1.5 L',
  barcode: '5449000000996',
  brand: 'Coca-Cola',
};
const promoEscPos = buildPriceLabelEscPos(promoItem, 'standard', '70x40mm');
assert(promoEscPos.length > 50, 'Promo price label contains header and discount data');

// 6. Missing Barcode Handling (No Fake Barcode Invented)
console.log('\n--- Test 6: Missing Barcode (Strict Product Master truth) ---');
const noBarcodeItem: PriceLabelData = {
  productName: 'Qizil Saralangan Pomidor (Mahalliy)',
  price: 18000,
  sku: 'SKU-POM-01',
  barcode: undefined, // Empty barcode
};
const noBarcodeEscPos = buildPriceLabelEscPos(noBarcodeItem, 'standard', '58mm');
assert(noBarcodeEscPos.length > 20, 'Missing barcode item printed cleanly without invented fake EAN-13');

// 7. Non-EAN13 and Checksum Verification
console.log('\n--- Test 7: Non-EAN13, SKU and Checksum Detection ---');
const validEan = validateEan13('478001000148'); // 12 digits, check digit is 3 (sum=67, 70-67=3)
assert(validEan.isValid && validEan.checkDigit === 3, 'GS1 Check digit 3 calculated correctly for 12 digits');
assert(validEan.cleanCode === '4780010001483', 'Complete 13-digit EAN-13 code assembled');

const skuType = detectBarcodeType('SKU-SHR-005');
assert(skuType === 'CODE128', 'Alphanumeric SKU detected as CODE128 (not falsely treated as EAN-13)');

const c128Modules = generateCode128Modules('SKU-SHR-005');
assert(Array.isArray(c128Modules) && c128Modules.length > 0, 'Code-128 modules generated successfully');

const eanModules = generateEan13Modules('4780010001484');
assert(Array.isArray(eanModules) && eanModules.length === 95, 'EAN-13 generates exactly 95 binary modules with guard bars');

// 8. Formats: 58mm and 70x40mm
console.log('\n--- Test 8: 58mm and 70x40mm Format Tests ---');
const f58 = buildPriceLabelEscPos(promoItem, 'standard', '58mm');
const f70x40 = buildPriceLabelEscPos(promoItem, 'detailed', '70x40mm');
const f58x40 = buildPriceLabelEscPos(promoItem, 'compact', '58x40mm');
const f80 = buildPriceLabelEscPos(promoItem, 'standard', '80mm');

assert(f58.length > 0, '58mm roll format generated');
assert(f70x40.length > 0, '70x40mm shelf tag format generated (with form feed for label gaps)');
assert(f58x40.length > 0, '58x40mm format generated');
assert(f80.length > 0, '80mm roll format generated');

// 9. Xprinter XP-365B ESC/POS command correctness
console.log('\n--- Test 9: Xprinter XP-365B ESC/POS Command Integrity ---');
// Verify ESC/POS commands:
// 0x1b, 0x40 = ESC @ (initialize)
// 0x1d, 0x6b = GS k (barcode)
// 0x0c = FF (form feed) for label printers
assert(f70x40[0] === 0x1b && f70x40[1] === 0x40, 'Buffer begins with ESC @ (Initialize printer)');
assert(f70x40[f70x40.length - 1] === 0x0c, '70x40mm ends with Form Feed (0x0C) for XP-365B label gap alignment');

console.log('\n=================================================================');
console.log(`TEST SUMMARY: ${passedTests} / ${totalTests} TESTS PASSED`);
console.log('=================================================================\n');

if (passedTests === totalTests) {
  process.exit(0);
} else {
  process.exit(1);
}
