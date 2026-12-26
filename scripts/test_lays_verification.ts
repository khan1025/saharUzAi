import fs from 'fs';
import path from 'path';
import { db } from '../src/services/database';
import { productService } from '../src/services/productService';
import { cartService } from '../src/services/cartService';

function runTests() {
  console.log('--- 1. Testing Search "Lays" ---');
  const latinResults = productService.searchProducts({ query: 'Lays' });
  const laysLatinCards = latinResults.products.filter(p => (p.name_uz || p.name || '').toLowerCase().includes('lay'));
  console.log(`Query "Lays" returned ${latinResults.total} total products, Lay's cards count: ${laysLatinCards.length}`);
  if (laysLatinCards.length !== 1 || laysLatinCards[0].id !== 'prod-lays-master') {
    throw new Error(`Expected exactly 1 master Lay's card for "Lays", found ${laysLatinCards.length}`);
  }
  console.log('✅ Query "Lays" returns exactly 1 master card ("Lay’s chipslari")');

  console.log('--- 2. Testing Cyrillic Search "лейс" ---');
  const cyrillicResults = productService.searchProducts({ query: 'лейс' });
  const laysCyrillicCards = cyrillicResults.products.filter(p => p.id === 'prod-lays-master');
  console.log(`Query "лейс" found master product: ${laysCyrillicCards.length > 0}`);
  if (laysCyrillicCards.length !== 1) {
    throw new Error(`Expected master product to be found for "лейс"`);
  }
  console.log('✅ Query "лейс" finds master product');

  console.log('--- 3. Testing Variant Search "lays shashlik" ---');
  const shashlikResults = productService.searchProducts({ query: 'lays shashlik' });
  const hasMasterForShashlik = shashlikResults.products.some(p => p.id === 'prod-lays-master');
  console.log(`Query "lays shashlik" found master product: ${hasMasterForShashlik}`);
  if (!hasMasterForShashlik) {
    throw new Error('Query "lays shashlik" should find master product');
  }
  console.log('✅ Query "lays shashlik" successfully found master product');

  console.log('--- 4. Testing Barcode Search for 140g Pishloq (4785784597255) ---');
  const barcodeResults = productService.searchProducts({ query: '4785784597255' });
  const hasMasterForBarcode = barcodeResults.products.some(p => p.id === 'prod-lays-master');
  console.log(`Query "4785784597255" found master product: ${hasMasterForBarcode}`);
  if (!hasMasterForBarcode) {
    throw new Error('Barcode search should find master product');
  }
  console.log('✅ Barcode search finds master product');

  console.log('--- 5. Checking Master Product Variants ---');
  const master = db.getProductById('prod-lays-master');
  if (!master) throw new Error('Master product prod-lays-master not found in database');
  console.log(`Master product: ${master.name_uz}, Variants count: ${master.variants?.length}`);
  if (!master.variants || master.variants.length !== 30) {
    throw new Error(`Expected 30 variants (5 weights x 6 flavors), got ${master.variants?.length}`);
  }

  // Check starting price
  console.log(`Min variant price: ${master.min_variant_price} UZS`);
  if (master.min_variant_price !== 6000) {
    throw new Error(`Expected min variant price 6000, got ${master.min_variant_price}`);
  }
  console.log('✅ Starting price is 6 000 UZS');

  // Check pending variants have no fake price
  const pendingVariants = master.variants.filter(v => v.status === 'pending');
  console.log(`Pending variants count: ${pendingVariants.length}`);
  const hasFakePriceOnPending = pendingVariants.some(v => v.price > 0 || v.barcode.length > 0);
  if (hasFakePriceOnPending) {
    throw new Error('Pending variants should not have fake prices or barcodes');
  }
  console.log('✅ Pending variants have no fake prices or fake barcodes');

  console.log('--- 6. Testing Cart & Order Stock Deduction on Variant ---');
  const testCustId = 'test-cust-verification';
  const targetVariant = master.variants.find(v => v.weight === '140 g' && v.flavor === 'Pishloq');
  if (!targetVariant) throw new Error('140g Pishloq variant not found');
  const stockBefore = targetVariant.stockQuantity;
  console.log(`Target variant before stock: ${stockBefore}`);

  // Add to cart
  const cartAfterAdd = cartService.setItemQuantity(testCustId, master.id, 1, targetVariant.id);
  const cartItem = cartAfterAdd.find(i => (i.variant_id || (i as any).variantId) === targetVariant.id);
  if (!cartItem) throw new Error('Cart item for variant not found');
  console.log(`Cart item added with price: ${cartItem.price_at_time} (Expected ${targetVariant.price})`);

  // Place order
  const orderRes = db.insertOrder(
    {
      customer_id: testCustId,
      subtotal: targetVariant.price,
      total: targetVariant.price,
      status: 'Yangi',
      delivery_method: 'standard',
    },
    [
      {
        productId: master.id,
        quantity: 1,
        variantId: targetVariant.id,
        variantName: targetVariant.variantName,
      }
    ]
  );

  console.log(`Order placed: ${orderRes.order.order_number}`);
  const masterAfter = db.getProductById('prod-lays-master');
  const variantAfter = masterAfter?.variants?.find(v => v.id === targetVariant.id);
  console.log(`Target variant after stock: ${variantAfter?.stockQuantity} (Expected: ${stockBefore - 1})`);
  if (variantAfter?.stockQuantity !== stockBefore - 1) {
    throw new Error('Variant stock was not decremented correctly upon order placement');
  }
  console.log('✅ Variant stock decremented correctly upon order placement');

  // Cleanup cart
  cartService.clearCart(testCustId);

  console.log('\n=======================================');
  console.log('🎉 ALL 6 VERIFICATION CHECKS PASSED!');
  console.log('=======================================');
}

runTests();
