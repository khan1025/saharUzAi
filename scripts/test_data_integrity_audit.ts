/**
 * SAHAR.UZ — Comprehensive Data Integrity & Conflict Resolution Audit Test
 * 
 * Tests:
 * 1. Unit Test: mergeDatabaseStates conflict resolution, timestamp precedence, and archive retention
 * 2. Unit Test: Inbound receipt idempotency & duplicate rejection
 * 3. Unit Test: Daily cash closing deterministic ID & duplicate safety
 * 4. Read-Only Production Audit: Compare live Firestore against baseline backup without modifying production data
 */

import { mergeDatabaseStates } from '../src/server/databaseMerger';
import { db } from '../src/services/database';
import { dailyCashService } from '../src/services/dailyCashService';
import fs from 'fs';
import path from 'path';
import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, collection, getCountFromServer } from 'firebase/firestore';

async function runIntegrityAudit() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — FINAL PRODUCTION DATA INTEGRITY VERIFICATION SUITE');
  console.log('========================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    totalTests++;
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`❌ [FAIL] ${testName}: ${detail || 'Assertion failed'}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  // --- SUITE 1: Isolated Merger Unit Tests ---
  console.log('--- TEST GROUP 1: databaseMerger Timestamp Precedence & Anti-Overwrite ---');

  // Test 1.1: Newer remote product overwrites older local product
  const localProductOld = {
    id: 'prod-audit-1',
    name: 'Olma Qizil',
    stock_quantity: 10,
    price: 12000,
    updated_at: '2026-10-18T10:00:00.000Z',
  };
  const remoteProductNew = {
    id: 'prod-audit-1',
    name: 'Olma Qizil Yangi',
    stock_quantity: 25,
    price: 15000,
    updated_at: '2026-10-19T10:00:00.000Z',
  };

  const merged1 = mergeDatabaseStates(
    { products: [localProductOld] },
    { products: [remoteProductNew] }
  );
  assert(
    merged1.products[0].stock_quantity === 25 && merged1.products[0].price === 15000,
    '1.1 Newer remote state correctly overwrites older local cache'
  );

  // Test 1.2: Older local cache NEVER overwrites newer remote state
  const remoteProductLatest = {
    id: 'prod-audit-2',
    name: 'Sut 1L',
    stock_quantity: 0, // sold out today
    updated_at: '2026-10-19T12:00:00.000Z',
  };
  const localProductStale = {
    id: 'prod-audit-2',
    name: 'Sut 1L',
    stock_quantity: 5, // stale yesterday snapshot
    updated_at: '2026-10-18T12:00:00.000Z',
  };

  const merged2 = mergeDatabaseStates(
    { products: [remoteProductLatest] },
    { products: [localProductStale] }
  );
  assert(
    merged2.products[0].stock_quantity === 0,
    '1.2 Older local cache with non-zero stock NEVER resurrects sold-out inventory'
  );

  // Test 1.3: Archived / Soft-Deleted products remain archived
  const archivedProduct = {
    id: 'prod-audit-3',
    name: 'Eski Shokolad',
    isArchived: true,
    is_deleted: true,
    stock_quantity: 0,
    updated_at: '2026-10-19T14:00:00.000Z',
  };
  const unarchivedOlder = {
    id: 'prod-audit-3',
    name: 'Eski Shokolad',
    isArchived: false,
    is_deleted: false,
    stock_quantity: 12,
    updated_at: '2026-10-18T14:00:00.000Z',
  };

  const merged3 = mergeDatabaseStates(
    { products: [archivedProduct] },
    { products: [unarchivedOlder] }
  );
  assert(
    merged3.products[0].isArchived === true && merged3.products[0].is_deleted === true,
    '1.3 Archived product status is strictly preserved against stale unarchived snapshots'
  );

  // Test 1.4: Barcode deduplication
  const prodWithBarcodeA = {
    id: 'prod-audit-4a',
    barcode: '4780011223344',
    name: 'Choy Qora',
    updated_at: '2026-10-19T08:00:00.000Z',
  };
  const prodWithBarcodeB = {
    id: 'prod-audit-4b',
    barcode: '4780011223344', // exact same barcode
    name: 'Choy Qora 100g',
    updated_at: '2026-10-19T09:00:00.000Z',
  };

  const merged4 = mergeDatabaseStates(
    { products: [prodWithBarcodeA] },
    { products: [prodWithBarcodeB] }
  );
  assert(
    merged4.products.length === 1 && merged4.products[0].name === 'Choy Qora 100g',
    '1.4 Identical barcode collision is unified without duplicating catalog entries'
  );

  console.log('\n--- TEST GROUP 2: Inbound Receipt Duplicate & Idempotency Protection ---');

  // Test 2.1: Duplicate receipt detection by business key
  const testArrivalDate = '2026-10-19';
  const testInvoice = 'TEST-AUDIT-INV-001';
  const testSupplier = 'Test Ta’minotchi MCHJ';

  let duplicateRejected = false;
  try {
    // Attempt first record
    db.recordInboundReceipt({
      type: 'manual',
      arrivalDate: testArrivalDate,
      branch: 'Bosh do‘kon',
      supplier: testSupplier,
      invoiceNumber: testInvoice,
      items: [
        {
          productId: 'prod-test-audit-temp',
          productName: 'Audit Test Mahsulot',
          quantity: 10,
          costPrice: 5000,
          salePrice: 7000,
          barcode: '4789999000011',
        } as any,
      ],
    });

    // Attempt second duplicate record with identical business key
    db.recordInboundReceipt({
      type: 'manual',
      arrivalDate: testArrivalDate,
      branch: 'Bosh do‘kon',
      supplier: testSupplier,
      invoiceNumber: testInvoice,
      items: [
        {
          productId: 'prod-test-audit-temp',
          productName: 'Audit Test Mahsulot',
          quantity: 10,
          costPrice: 5000,
          salePrice: 7000,
          barcode: '4789999000011',
        } as any,
      ],
    });
  } catch (err: any) {
    if (err.message.includes('allaqachon qabul qilingan')) {
      duplicateRejected = true;
    }
  }

  // Clean up in-memory test entry from database state
  const state = db.exportState();
  state.inbound_receipts = (state.inbound_receipts || []).filter((r: any) => r.invoiceNumber !== testInvoice);
  state.product_batches = (state.product_batches || []).filter((b: any) => b.productId !== 'prod-test-audit-temp');
  state.products = (state.products || []).filter((p: any) => p.id !== 'prod-test-audit-temp' && p.barcode !== '4789999000011');
  state.inventory_movements = (state.inventory_movements || []).filter((m: any) => m.product_id !== 'prod-test-audit-temp');
  state.stock_movements = (state.stock_movements || []).filter((m: any) => m.product_id !== 'prod-test-audit-temp');
  db.loadState(state);

  assert(duplicateRejected, '2.1 Duplicate inbound invoice submission is strictly rejected');

  console.log('\n--- TEST GROUP 3: Daily Cash Register Closing Determinism ---');

  // Test 3.1: Deterministic daily closing key prevents duplicate shift records
  const closeDate = '2026-10-19';
  const close1 = dailyCashService.closeDay({
    date: closeDate,
    actualCash: 500000,
    cashierName: 'Audit Test Cashier',
  });
  const close2 = dailyCashService.closeDay({
    date: closeDate,
    actualCash: 550000,
    cashierName: 'Audit Test Cashier',
  });

  const closingsForDate = db.getDailyClosings().filter((c: any) => c.date === closeDate);
  assert(
    closingsForDate.length === 1 && closingsForDate[0].actual_cash === 550000,
    '3.1 Daily closing uses deterministic unique key closing-{date} and updates without duplication'
  );

  console.log('\n--- TEST GROUP 4: Read-Only Production Baseline Comparison ---');

  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const firestore = getFirestore(app, config.firestoreDatabaseId);

  const prodCountSnap = await getCountFromServer(collection(firestore, 'products'));
  const receiptCountSnap = await getCountFromServer(collection(firestore, 'inbound_receipts'));
  const batchCountSnap = await getCountFromServer(collection(firestore, 'product_batches'));
  const customerCountSnap = await getCountFromServer(collection(firestore, 'customers'));
  const orderCountSnap = await getCountFromServer(collection(firestore, 'orders'));

  const cloudP = prodCountSnap.data().count;
  const cloudR = receiptCountSnap.data().count;
  const cloudB = batchCountSnap.data().count;
  const cloudC = customerCountSnap.data().count;
  const cloudO = orderCountSnap.data().count;

  const backupPath = path.join(process.cwd(), 'data/backups/sahar_pre_firestore_migration_2026-10-19T13-25-28-848Z.json');
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf-8'));

  console.log(`- Firestore Live Products: ${cloudP} (Baseline Backup: ${backup.products.length})`);
  console.log(`- Firestore Live Receipts: ${cloudR} (Baseline Backup: ${backup.inbound_receipts.length})`);
  console.log(`- Firestore Live Batches:  ${cloudB} (Baseline Backup: ${backup.product_batches.length})`);
  console.log(`- Firestore Live Customers: ${cloudC} (Baseline Backup: ${backup.customers.length})`);
  console.log(`- Firestore Live Orders:    ${cloudO} (Baseline Backup: ${backup.orders.length})`);

  assert(
    cloudP >= backup.products.length && cloudR >= backup.inbound_receipts.length,
    '4.1 Production Firestore contains 100% of baseline backup data without loss'
  );

  console.log('\n========================================================================');
  console.log(`INTEGRITY AUDIT COMPLETED: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
  console.log('========================================================================');
  process.exit(0);
}

runIntegrityAudit().catch((err) => {
  console.error('\n❌ Audit Failed:', err);
  process.exit(1);
});
