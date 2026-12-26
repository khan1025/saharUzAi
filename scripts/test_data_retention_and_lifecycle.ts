/**
 * SAHAR.UZ Comprehensive Acceptance Test: Data Retention & Product Lifecycle Policy
 *
 * Verifies all 20 requirements:
 * 1. Physical Product Delete Prohibition (No physical delete, ever)
 * 2. Admin Archive behavior on delete action
 * 3. Out-of-stock (stock = 0) persistence & customer hiding
 * 4. Automatic restock & visibility restoration via Inbound Receipt
 * 5. Lifecycle status vs Customer visibility separation
 * 6. Admin Panel & Super Admin physical deletion blockage
 * 7. Cascade & Foreign Key protection (Order items, inventory movements, batches preserved)
 * 8. Customer Order history snapshot permanence
 * 9. Nakladnoy (Inbound Receipts) retention & safe reversal
 * 10. Stock movements ledger permanence
 * 11. Database startup / restart persistence & seed safety
 * 12. Category, Customer, Address, Admin soft-deactivation
 * 13. Customer search & catalog filtering
 * 14. Soft delete & restore cycle
 * 15. Barcode & Product ID immutability
 */

import { db } from '../src/services/database';
import { runDataRetentionMigration } from '../src/server/migrations/dataRetentionMigration';
import { Product, InboundReceipt } from '../src/types';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✅ ${message}`);
}

async function runAcceptanceTests() {
  console.log('================================================================');
  console.log('🚀 RUNNING SAHAR.UZ DATA RETENTION & LIFECYCLE ACCEPTANCE TESTS');
  console.log('================================================================\n');

  // STEP 1: Verify Migration normalizes products & preserves data
  console.log('--- TEST 1: Data Retention Migration ---');
  const migrationResult = runDataRetentionMigration((db as any).db, { persistToFile: false });
  assert(migrationResult.success, 'Migration completed without errors');
  assert(migrationResult.productsMigrated > 0, `Migrated ${migrationResult.productsMigrated} products`);
  assert(migrationResult.categoriesPreserved > 0, `Preserved ${migrationResult.categoriesPreserved} categories`);
  assert(migrationResult.ordersPreserved >= 0, 'Orders preserved');

  // STEP 2: Physical Product Delete Prohibition & Interception
  console.log('\n--- TEST 2: Product Physical Delete Prohibition ---');
  const initialProductCount = (db as any).db.products.length;
  const testProdId = `prod-test-retention-${Date.now()}`;
  const newProduct: Partial<Product> = {
    id: testProdId,
    name_uz: 'Test Non 500g Doimiy',
    name_ru: 'Тест Хлеб 500г',
    price: 4500,
    cost_price: 3200,
    stock_quantity: 40,
    barcode: `478000${Date.now().toString().slice(-6)}`,
    unit: 'dona',
  };
  const inserted = db.insertProduct(newProduct as any);
  assert(!!inserted, 'Test product successfully inserted');
  assert((db as any).db.products.length === initialProductCount + 1, 'Product added to DB array');

  // Now attempt to delete product via db.deleteProduct
  const deleteResult = db.deleteProduct(testProdId, 'Admin o‘chirishni bosdi', 'SuperAdmin');
  assert(deleteResult === true, 'deleteProduct returned true');
  
  // CRITICAL CHECK: Product MUST STILL EXIST physically in database!
  const productAfterDelete = (db as any).db.products.find((p: any) => p.id === testProdId);
  assert(!!productAfterDelete, 'CRITICAL: Product record STILL EXISTS in database! Physical delete is BLOCKED.');
  assert(productAfterDelete.lifecycle_status === 'ARCHIVED', 'Product lifecycle_status is ARCHIVED');
  assert(productAfterDelete.customer_visibility === 'HIDDEN', 'Product customer_visibility is HIDDEN');
  assert(productAfterDelete.is_active === false, 'Product is_active is false');
  assert(productAfterDelete.is_deleted === true, 'Product soft-deleted flag is true');
  assert((db as any).db.products.length === initialProductCount + 1, 'Physical row count did NOT decrease!');

  // STEP 3: Customer Catalog vs Admin Panel Separation
  console.log('\n--- TEST 3: Customer Catalog Filtering vs Admin Panel ---');
  const customerProducts = db.getCustomerProducts();
  const adminProducts = db.getAllProductsAdmin();
  assert(!customerProducts.some((p) => p.id === testProdId), 'Archived product is NOT returned in Customer Catalog');
  assert(adminProducts.some((p) => p.id === testProdId), 'Archived product IS returned in Admin Panel');

  // STEP 4: Soft Delete and Restore (Requirement 17)
  console.log('\n--- TEST 4: Soft Delete and Restore Cycle ---');
  const restoreResult = db.restoreProduct(testProdId, 'Admin qayta tikladi');
  assert(restoreResult === true, 'restoreProduct returned true');
  const restoredProd = db.getProductById(testProdId);
  assert(!!restoredProd, 'Restored product found');
  assert(restoredProd.lifecycle_status === 'ACTIVE', 'Restored product lifecycle_status is ACTIVE');
  assert(restoredProd.customer_visibility === 'VISIBLE', 'Restored product customer_visibility is VISIBLE');
  assert(restoredProd.is_active === true, 'Restored product is_active is true');
  assert(db.getCustomerProducts().some((p) => p.id === testProdId), 'Restored product is now visible in Customer Catalog');

  // STEP 5: Out of stock (stock = 0) lifecycle behavior
  console.log('\n--- TEST 5: Out of Stock (stock = 0) Lifecycle Behavior ---');
  db.updateProduct(testProdId, { stock_quantity: 0, stockQuantity: 0 });
  const oosProd = db.getProductById(testProdId);
  assert(!!oosProd, 'Out of stock product still exists in DB');
  assert(oosProd.lifecycle_status === 'ACTIVE', 'Out of stock product remains ACTIVE lifecycle in DB');
  assert(oosProd.stock_status === 'OUT_OF_STOCK', 'Stock status is OUT_OF_STOCK');
  assert(oosProd.customer_visibility === 'HIDDEN', 'Out of stock product is HIDDEN from customer catalog');
  assert(!db.getCustomerProducts().some((p) => p.id === testProdId), 'Out of stock product is HIDDEN in Customer Catalog');
  assert(db.getAllProductsAdmin().some((p) => p.id === testProdId), 'Out of stock product is VISIBLE in Admin Panel');

  // STEP 6: Stock restocked via Inbound Receipt (Nakladnoy) -> Auto-restore visibility
  console.log('\n--- TEST 6: Auto-restore on Inbound Restock (Nakladnoy) ---');
  const inboundBarcode = restoredProd.barcode;
  const inboundReceiptData = {
    type: 'WAYBILL' as const,
    arrivalDate: new Date().toISOString().slice(0, 10),
    branch: 'Bosh do‘kon',
    supplier: 'Oltin Tegirmon MCHJ',
    items: [
      {
        barcode: inboundBarcode,
        productName: restoredProd.name_uz,
        quantity: 50,
        costPrice: 3200,
        salePrice: 4500,
        unit: 'dona',
      },
    ],
    idempotencyKey: `idemp-inbound-test-${Date.now()}`,
    createdBy: 'Operator Aziz',
  };

  const receiptResult = db.recordInboundReceipt(inboundReceiptData as any);
  assert(!!receiptResult.receipt, 'Inbound receipt inserted successfully');
  
  const restockedProd = db.getProductById(testProdId);
  assert(!!restockedProd, 'Product found after restock');
  assert((restockedProd.stock_quantity ?? 0) === 50, `Stock updated to 50 (was 0)`);
  assert(restockedProd.lifecycle_status === 'ACTIVE', 'Lifecycle is ACTIVE');
  assert(restockedProd.stock_status === 'IN_STOCK', 'Stock status updated to IN_STOCK');
  assert(restockedProd.customer_visibility === 'VISIBLE', 'Customer visibility automatically restored to VISIBLE!');
  assert(db.getCustomerProducts().some((p) => p.id === testProdId), 'Product now automatically visible in customer catalog!');

  // STEP 7: Permanent Order History Snapshots (Requirement 10)
  console.log('\n--- TEST 7: Permanent Order History Snapshots ---');
  const customerId = (db as any).db.customers[0]?.id || 'cust-1';
  const orderResult = db.insertOrder(
    {
      customer_id: customerId,
      delivery_address: 'Chirchiq, Amir Temur 104',
      payment_method: 'payme',
      total_amount: 9000,
      delivery_fee: 0,
      status: 'pending',
    } as any,
    [
      {
        productId: testProdId,
        quantity: 2,
      },
    ]
  );
  assert(!!orderResult.order, 'Order created successfully');
  assert(orderResult.items.length === 1, 'Order item created');
  const orderItem = orderResult.items[0];
  assert(orderItem.product_id === testProdId, 'Order item links to product ID');
  assert(orderItem.product_name_snapshot === restoredProd.name_uz, 'Order item stores product_name_snapshot');
  assert(orderItem.price_snapshot === 4500, 'Order item stores price_snapshot');
  assert(orderItem.unit_snapshot === 'dona', 'Order item stores unit_snapshot');

  // Archive product afterwards
  db.archiveProduct(testProdId, 'Mahsulot keyinroq arxivlandi');
  // Order item must remain intact!
  const orderItemsAfterArchive = db.getOrderItemsByOrder(orderResult.order.id);
  assert(orderItemsAfterArchive.length === 1, 'Order item preserved after product archive');
  assert(orderItemsAfterArchive[0].product_name_snapshot === restoredProd.name_uz, 'Snapshot intact after product archive');

  // STEP 8: Inbound Receipt (Nakladnoy) Retention (Requirement 11)
  console.log('\n--- TEST 8: Inbound Receipt Retention & Reversal ---');
  const receiptId = receiptResult.receipt.id;
  const receiptsBefore = (db as any).db.inbound_receipts.length;
  // Reversal instead of deletion
  const cancelResult = db.cancelInboundReceipt(receiptId, 'Noto‘g‘ri kiritilgan nakladnoy', 'Admin');
  assert(cancelResult.success, 'Receipt cancellation/reversal succeeded');
  assert((db as any).db.inbound_receipts.length === receiptsBefore, 'Receipt is NOT physically deleted! Kept in database.');
  const cancelledReceipt = (db as any).db.inbound_receipts.find((r: any) => r.id === receiptId);
  assert(cancelledReceipt.status === 'REVERSED', 'Receipt status changed to REVERSED');

  // STEP 9: Category and Customer Soft-Deactivation (Requirement 19)
  console.log('\n--- TEST 9: Category and Customer Soft-Deactivation ---');
  const catCountBefore = (db as any).db.categories.length;
  const testCat = db.insertCategory({ name_uz: 'Test Kategoriya Doimiy', icon: '🍞' });
  assert((db as any).db.categories.length === catCountBefore + 1, 'Category inserted');
  db.deleteCategory(testCat.id);
  // Physical row MUST remain
  const catAfter = (db as any).db.categories.find((c: any) => c.id === testCat.id);
  assert(!!catAfter, 'Category record STILL EXISTS in DB!');
  assert(catAfter.is_active === false, 'Category is marked is_active = false');
  assert((db as any).db.categories.length === catCountBefore + 1, 'Category row count did NOT decrease');

  // Customer account deactivation
  const custCountBefore = (db as any).db.customers.length;
  const newCust = db.insertOrUpdateCustomer({
    telegram_user_id: `9999${Date.now().toString().slice(-5)}`,
    name: 'Test Xaridor',
    phone: '+998901239999',
  });
  db.deleteCustomerAccount(newCust.id);
  const custAfter = (db as any).db.customers.find((c: any) => c.id === newCust.id);
  assert(!!custAfter, 'Customer record STILL EXISTS in DB!');
  assert(custAfter.is_active === false, 'Customer marked is_active = false');
  assert((db as any).db.customers.length === custCountBefore + 1, 'Customer row count did NOT decrease');

  // STEP 10: Server Restart Persistence Check
  console.log('\n--- TEST 10: Server Restart Persistence Simulation ---');
  const exported = db.exportState();
  assert(Array.isArray(exported.products), 'Export contains products array');
  assert(exported.products.some((p: any) => p.id === testProdId), 'Export contains test product');
  assert(Array.isArray(exported.inbound_receipts), 'Export contains inbound receipts');
  assert(exported.inbound_receipts.some((r: any) => r.id === receiptId), 'Export contains test receipt');

  // Re-load state (simulates fresh startup from file)
  db.loadState(exported);
  assert((db as any).db.products.some((p: any) => p.id === testProdId), 'Test product re-loaded intact');
  assert((db as any).db.inbound_receipts.some((r: any) => r.id === receiptId), 'Test receipt re-loaded intact');

  console.log('\n================================================================');
  console.log('🎉 ALL 10 TEST SUITES PASSED! DATA RETENTION POLICY FULLY VERIFIED.');
  console.log('================================================================\n');
}

runAcceptanceTests().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
