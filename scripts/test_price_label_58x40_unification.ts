/**
 * SAHAR.UZ — UNIFIED 58 × 40 MM PRICE LABEL SYSTEM VERIFICATION
 * Tests Single Source of Truth, Aspect Ratio, Data Model, Canvas, PDF, TSPL, and ESC/POS
 */

import { extractPriceLabelData, getLabelDimensions, sanitizeSafeFilename } from '../src/utils/priceLabelDocGenerator';
import { buildPriceLabelTspl, buildPriceLabelEscPos } from '../src/services/escposEngine';
import { Product } from '../src/types';

let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`✅ [PASS] ${testName}`);
  } else {
    console.error(`❌ [FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
  }
}

console.log('===============================================================');
console.log('🧪 SAHAR.UZ 58 × 40 MM PRICE LABEL SYSTEM UNIFICATION TESTS');
console.log('===============================================================\n');

// Sample Product Master items
const samplePromoProduct: Product = {
  id: 'prod_azelit_001',
  name_uz: 'Azelit Oshxona tozalovchi',
  name_ru: 'Азеlit для кухни',
  brand: 'Grass',
  unit: 'dona',
  image: '/images/products/azelit.png',
  weight_volume: '600 ml',
  price: 28800,
  old_price: 34000,
  is_promo: true,
  barcode: '4780010990150',
  sku: 'GRS-AZL-600',
  category_id: 'cat_clean',
  stock: 45,
  min_stock: 5,
  cost_price: 22000,
  vat_percent: 12,
  created_at: '2026-01-01',
  updated_at: '2026-03-01',
};

const sampleRegularProduct: Product = {
  id: 'prod_chococat_002',
  name_uz: 'Chococat Sutli Shokolad',
  brand: 'Crafers',
  unit: 'dona',
  image: '/images/products/chococat.png',
  weight_volume: '100 g',
  price: 15000,
  barcode: '4780020330441',
  sku: 'CRF-CHO-100',
  category_id: 'cat_sweets',
  stock: 120,
  min_stock: 10,
  cost_price: 11000,
  vat_percent: 12,
  created_at: '2026-01-01',
  updated_at: '2026-03-01',
};

// --- SECTION 1: PHYSICAL FORMAT & ASPECT RATIO ---
console.log('--- 1. Exact Physical Dimensions (58 × 40 mm) ---');
const dims = getLabelDimensions('58x40mm');
assert(dims.widthMm === 58, '1.1 Physical width is exactly 58 mm');
assert(dims.heightMm === 40, '1.2 Physical height is exactly 40 mm');
assert(Math.abs(dims.widthMm / dims.heightMm - 1.45) < 0.001, '1.3 Aspect ratio is 58:40 = 1.45');
assert(dims.widthPt === 164.41, '1.4 Width in PDF points is 164.41 pt');
assert(dims.heightPt === 113.39, '1.5 Height in PDF points is 113.39 pt');
assert(dims.canvasWidthPx === 464, '1.6 Canvas pixel width is 464 px (8 dots/mm = 203 DPI)');
assert(dims.canvasHeightPx === 320, '1.7 Canvas pixel height is 320 px (8 dots/mm = 203 DPI)');

// --- SECTION 2: SINGLE SOURCE OF TRUTH DATA MODEL ---
console.log('\n--- 2. Single Source of Truth Data Extraction ---');
const promoData = extractPriceLabelData(samplePromoProduct, 'uz', { storeCode: 'DO‘KON #01', date: '06/10/2026' });
assert(promoData.storeName === 'SAHAR.UZ SUPERMARKET', '2.1 Store name is SAHAR.UZ SUPERMARKET');
assert(promoData.productName === 'Azelit Oshxona tozalovchi', '2.2 Product name properly extracted');
assert(promoData.brand === 'Grass', '2.3 Brand properly extracted');
assert(promoData.price === 28800, '2.4 Selling price is 28 800');
assert(promoData.oldPrice === 34000, '2.5 Old price is 34 000');
assert(promoData.isPromo === true, '2.6 Promo status is true');
assert(promoData.barcode === '4780010990150', '2.7 Barcode digits preserved');
assert(promoData.storeCode === 'DO‘KON #01', '2.8 Store code is DO‘KON #01');
assert(promoData.date === '06/10/2026', '2.9 Tashkent date is present');

const regularData = extractPriceLabelData(sampleRegularProduct, 'uz');
assert(regularData.isPromo === false, '2.10 Regular product isPromo is false');
assert(regularData.oldPrice === undefined, '2.11 Regular product has no oldPrice');
assert(regularData.price === 15000, '2.12 Regular product selling price is 15 000');

// --- SECTION 3: FILENAME SANITIZATION (IOS WEBVIEW PATTERN MATCHING) ---
console.log('\n--- 3. Filename & Share Sheet Pattern Safety ---');
const safePromoName = sanitizeSafeFilename(samplePromoProduct.name_uz, 'Azelit');
assert(/^[A-Za-z0-9_]+$/.test(safePromoName), '3.1 Transliterated filename is purely ASCII alphanumeric');
assert(!safePromoName.includes(' '), '3.2 No whitespace in safe filename');
assert(safePromoName.includes('Azelit'), '3.3 Product brand/name preserved in filename');

// --- SECTION 4: TSPL LABEL ENGINE FOR XPRINTER XP-365B ---
console.log('\n--- 4. Xprinter XP-365B Native TSPL Label Mode ---');
const tsplBytes = buildPriceLabelTspl(promoData, 1);
const tsplStr = new TextDecoder().decode(tsplBytes);
assert(tsplBytes.length > 50, '4.1 TSPL binary buffer is non-empty');
assert(tsplStr.includes('SIZE 58 mm, 40 mm'), '4.2 TSPL specifies exact SIZE 58 mm, 40 mm');
assert(tsplStr.includes('GAP 2 mm, 0 mm'), '4.3 TSPL specifies 2mm die-cut gap sensor');
assert(tsplStr.includes('SAHAR'), '4.4 TSPL contains SAHAR badge');
assert(tsplStr.includes('SAHAR.UZ SUPERMARKET'), '4.5 TSPL contains store name');
assert(tsplStr.includes('AKSIYA'), '4.6 TSPL contains AKSIYA tag');
assert(tsplStr.includes('28 800'), '4.7 TSPL contains promo price');
assert(tsplStr.includes('EAN13'), '4.8 TSPL specifies EAN13 barcode');
assert(tsplStr.includes('PRINT 1,1'), '4.9 TSPL finishes with PRINT 1,1 command');

// --- SECTION 5: ESC/POS LABEL ENGINE FOR XPRINTER XP-365B ---
console.log('\n--- 5. Xprinter XP-365B ESC/POS FormFeed Label Mode ---');
const escposBytes = buildPriceLabelEscPos(promoData, 'standard', '58x40mm');
assert(escposBytes.length > 50, '5.1 ESC/POS binary buffer is generated');
// Check formFeed byte (0x0C = FF) at the end of the buffer for die-cut label gap positioning
const hasFormFeed = escposBytes.includes(0x0C);
assert(hasFormFeed, '5.2 ESC/POS includes FF (formFeed) for 58x40mm die-cut label gap');

console.log('\n===============================================================');
console.log(`TEST SUMMARY: ${passedTests} / ${totalTests} PASSED (${Math.round((passedTests / totalTests) * 100)}%)`);
console.log('===============================================================');

if (passedTests === totalTests) {
  console.log('🎉 ALL 58 × 40 MM PRICE LABEL UNIFICATION TESTS PASSED!');
  process.exit(0);
} else {
  console.error('❌ SOME TESTS FAILED');
  process.exit(1);
}
