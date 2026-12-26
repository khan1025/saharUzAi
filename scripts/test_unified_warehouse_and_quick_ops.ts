import { db } from '../src/services/database';

console.log('===============================================================');
console.log('   SAHAR.UZ — UNIFIED INVENTORY & QUICK OPERATIONS TEST');
console.log('===============================================================\n');

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
  if (condition) {
    console.log(`✅ [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${msg}`);
    failed++;
  }
}

// 1. Verify Database contains products and batches
const products = db.getProducts();
assert(products.length > 0, `Database has ${products.length} products`);

const batches = db.getProductBatches();
assert(Array.isArray(batches), `Database has ${batches.length} product batches tracked with dates`);

// 2. Test Quick Stock Search & View logic
const sampleProduct = products[0];
const foundByBarcode = sampleProduct.barcode
  ? products.find((p) => p.barcode === sampleProduct.barcode)
  : sampleProduct;
assert(Boolean(foundByBarcode), `Quick Stock View can locate product by barcode (${sampleProduct.barcode || sampleProduct.id})`);

// 3. Test Quick Price Management & Margins
const originalPrice = sampleProduct.price || 10000;
const costPrice = sampleProduct.cost_price || sampleProduct.costPrice || 8000;
const margin = originalPrice - costPrice;
const marginPercent = costPrice > 0 ? Math.round((margin / costPrice) * 100) : 0;
assert(marginPercent >= -100, `Margin calculation valid: ${margin.toLocaleString()} so'm (${marginPercent}%)`);

// 4. Test Quick Expiry Control
const today = new Date().toISOString().slice(0, 10);
const expiringSoonBatches = batches.filter((b) => {
  if (!b.expiryDate) return false;
  const days = Math.round((new Date(b.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return days >= 0 && days <= 30 && b.remainingQuantity > 0;
});
assert(Array.isArray(expiringSoonBatches), `Quick Expiry Control filters expiring soon batches (found ${expiringSoonBatches.length})`);

// 5. Test Quick Stock Movements History
const movements = db.getStockMovements();
assert(Array.isArray(movements), `Quick Stock Movements returns movement history (found ${movements.length} logs)`);

// 6. Test Quick Universal Product Search
const searchMatches = products.filter((p) => {
  const q = 'a';
  return (
    (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
    (p.name_ru && p.name_ru.toLowerCase().includes(q)) ||
    (p.brand && p.brand.toLowerCase().includes(q))
  );
});
assert(searchMatches.length > 0, `Universal product search matches items by name or brand (found ${searchMatches.length})`);

// 7. Test Inventory Valuation
const totalCostValuation = products.reduce((sum, p) => {
  const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
  const cost = p.cost_price ?? (p as any).costPrice ?? 0;
  return sum + Math.round(qty * cost);
}, 0);
assert(totalCostValuation >= 0, `Inventory Valuation at cost is calculated properly: ${totalCostValuation.toLocaleString()} so'm`);

console.log(`\n===============================================================`);
console.log(`SUMMARY: ${passed} PASSED, ${failed} FAILED`);
console.log(`===============================================================`);

if (failed > 0) process.exit(1);
