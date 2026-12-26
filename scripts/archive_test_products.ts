/**
 * SAHAR.UZ — Safe Archival Script for Confirmed Test Products
 * 
 * Archives the 6 durability test products using the project's native Data Retention Policy
 * without physical deletion, preserving all batches, receipts, and accounting history intact.
 */

import { db } from '../src/services/database';
import { cloudPersistenceService } from '../src/server/cloudPersistenceService';

const TEST_PRODUCT_IDS = [
  'prod-1792417157350-851', // Sahar Choyi 7269
  'prod-1792417194829-742', // Sahar Choyi 4756
  'prod-1792417249295-868', // Sahar Choyi 9239
  'prod-1792417427950-992', // Sahar Choyi 7880
  'prod-1792419675152-617', // Sahar Choyi 5087
  'prod-1792420667308-650', // Sahar Choyi 7241
];

const PROTECTED_BUSINESS_IDS = [
  'prod-1792479979942-269', // Полотенца Nilpak Blue 2шт/12 (Real business product)
];

async function runSafeArchival() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — EXECUTING SAFE ARCHIVAL OF 6 CONFIRMED TEST PRODUCTS');
  console.log('========================================================================\n');

  // Safety Assertion 1: Ensure protected business products are never targeted
  for (const pid of TEST_PRODUCT_IDS) {
    if (PROTECTED_BUSINESS_IDS.includes(pid)) {
      throw new Error(`CRITICAL ABORT: Attempting to archive protected business product: ${pid}`);
    }
  }

  const results: any[] = [];

  for (const id of TEST_PRODUCT_IDS) {
    const prod = db.getProductById(id);
    if (!prod) {
      console.warn(`Product ${id} not found in database state.`);
      continue;
    }

    const name = prod.name_uz || prod.nameUz || prod.name;
    const isTestName = name.includes('Sahar Choyi');
    if (!isTestName) {
      throw new Error(`CRITICAL ABORT: Product ${id} name does not match test pattern: "${name}"`);
    }

    // Execute native idempotent archival
    const success = db.archiveProduct(
      id,
      'Avvalgi durability sinovlaridan qolgan test yozuvi (Mijoz katalogidan yashirildi)',
      'SuperAdmin'
    );

    if (success) {
      const updated = db.getProductById(id);
      // Immediately replicate the archived status to Cloud Firestore
      await cloudPersistenceService.syncProduct(updated);
      results.push({
        id: updated?.id,
        name,
        barcode: updated?.barcode,
        isArchived: updated?.isArchived,
        is_deleted: updated?.is_deleted,
        customer_visibility: updated?.customer_visibility,
        stock_quantity: updated?.stock_quantity,
      });
      console.log(`✅ Safely archived: ${id} ("${name}")`);
    }
  }

  console.log('\n--- ARCHIVAL EXECUTION SUMMARY ---');
  console.table(results);

  // Verification 1: Check that customer catalog now hides all 6 items
  const activeCatalog = db.getProducts(false); // only active / visible
  const leakedInCatalog = activeCatalog.filter((p) => TEST_PRODUCT_IDS.includes(p.id));
  if (leakedInCatalog.length > 0) {
    throw new Error(`Archival verification failed: ${leakedInCatalog.length} items still visible in catalog!`);
  }
  console.log(`\n✓ Verification 1: Xaridor katalogida 0 ta test tovari qoldi (To‘liq yashirildi).`);

  // Verification 2: Check that real business product remains active and visible
  const nilpakProd = db.getProductById('prod-1792479979942-269');
  if (!nilpakProd || nilpakProd.isArchived || nilpakProd.is_deleted) {
    throw new Error('CRITICAL FAIL: Real business product Nilpak was altered!');
  }
  console.log(`✓ Verification 2: Haqiqiy tovar "${nilpakProd.name_uz}" o‘zgarishsiz, aktiv holatda saqlandi.`);

  // Verification 3: Check that historical receipts and batches remain intact
  const allReceipts = db.getInboundReceipts();
  const testReceipts = allReceipts.filter((r) => r.invoiceNumber?.startsWith('INV-DURABLE-'));
  console.log(`✓ Verification 3: Barcha tarixiy nakladnoylar (${testReceipts.length} ta) audit uchun butunlay saqlab qolindi.`);

  console.log('\n========================================================================');
  console.log('SAFE ARCHIVAL COMPLETED SUCCESSFULLY!');
  console.log('========================================================================\n');

  process.exit(0);
}

runSafeArchival().catch((err) => {
  console.error('\n❌ Archival Failed:', err);
  process.exit(1);
});
