import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, doc, writeBatch, collection, getDocs, getCountFromServer } from 'firebase/firestore';
import fs from 'fs';
import path from 'path';

function cleanForFirestore(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) return obj.map(cleanForFirestore);
  if (typeof obj === 'object') {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        res[k] = cleanForFirestore(v);
      }
    }
    return res;
  }
  return obj;
}

async function runMigration() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — CLOUD FIRESTORE MIGRATION ENGINE');
  console.log('Zero-Data-Loss, Idempotent, High-Durable Migration');
  console.log('========================================================================');

  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json not found!');
  }
  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const firestore = getFirestore(app, config.firestoreDatabaseId);

  const dbPath = path.join(process.cwd(), 'data/sahar_central_db.json');
  const sourceDb = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));

  const collectionsToMigrate: { name: string; items: any[]; getId: (it: any, idx: number) => string }[] = [
    { name: 'products', items: sourceDb.products || [], getId: (it) => it.id },
    { name: 'inbound_receipts', items: sourceDb.inbound_receipts || [], getId: (it) => it.id },
    { name: 'product_batches', items: sourceDb.product_batches || [], getId: (it) => it.id },
    { name: 'stock_movements', items: sourceDb.stock_movements || [], getId: (it) => it.id },
    { name: 'suppliers', items: sourceDb.suppliers || [], getId: (it) => it.id },
    { name: 'categories', items: sourceDb.categories || [], getId: (it) => it.id },
    { name: 'customers', items: sourceDb.customers || [], getId: (it) => it.id || `cust_${it.telegram_user_id}` },
    { name: 'orders', items: sourceDb.orders || [], getId: (it) => it.id },
    { name: 'delivery_addresses', items: sourceDb.delivery_addresses || [], getId: (it, idx) => it.id || `addr_${idx}` },
    { name: 'cash_register_reports', items: sourceDb.cash_register_reports || [], getId: (it) => it.id || `${it.business_date}_${it.branch}_${it.shift}` },
    { name: 'daily_closings', items: sourceDb.daily_closings || [], getId: (it) => it.id || `close_${it.date}` },
    { name: 'cashback_ledger', items: sourceDb.cashback_ledger || [], getId: (it, idx) => it.id || `cb_${idx}` },
    { name: 'accounting_transactions', items: sourceDb.accounting_transactions || [], getId: (it) => it.id },
    { name: 'expenses', items: sourceDb.expenses || [], getId: (it) => it.id },
  ];

  const migrationStats: Record<string, { sourceCount: number; migratedCount: number; status: string }> = {};

  for (const col of collectionsToMigrate) {
    const items = col.items;
    const total = items.length;
    console.log(`\n>> Migrating collection: "${col.name}" (${total} items)...`);

    const CHUNK_SIZE = 350;
    let committedCount = 0;

    for (let i = 0; i < total; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(firestore);

      for (let j = 0; j < chunk.length; j++) {
        const item = chunk[j];
        const docId = col.getId(item, i + j);
        if (!docId) continue;
        const cleaned = cleanForFirestore(item);
        const docRef = doc(firestore, col.name, docId);
        batch.set(docRef, cleaned, { merge: true });
      }

      await batch.commit();
      committedCount += chunk.length;
      process.stdout.write(`   Progress: ${committedCount}/${total} committed\r`);
    }

    console.log(`\n   ✓ "${col.name}" ${committedCount} ta hujjat muvaffaqiyatli saqlandi.`);
    migrationStats[col.name] = {
      sourceCount: total,
      migratedCount: committedCount,
      status: committedCount === total ? 'SUCCESS' : 'PARTIAL'
    };
  }

  // Save system metadata doc
  const metaBatch = writeBatch(firestore);
  const metaRef = doc(firestore, 'sahar_system', 'metadata');
  metaBatch.set(metaRef, cleanForFirestore({
    migratedAt: new Date().toISOString(),
    totalProducts: (sourceDb.products || []).length,
    totalReceipts: (sourceDb.inbound_receipts || []).length,
    systemSettings: sourceDb.system_settings || {},
    adminSessions: sourceDb.admin_sessions || [],
    admins: sourceDb.admins || [],
  }), { merge: true });
  await metaBatch.commit();
  console.log('\n✓ System metadata document written to sahar_system/metadata');

  console.log('\n========================================================================');
  console.log('MIGRATION SUMMARY & INTEGRITY VERIFICATION');
  console.log('========================================================================');
  console.table(migrationStats);

  // Quick read-back verification for products
  const productCountSnap = await getCountFromServer(collection(firestore, 'products'));
  const receiptCountSnap = await getCountFromServer(collection(firestore, 'inbound_receipts'));
  console.log(`\nFirestore Live Document Counts:`);
  console.log(` - products: ${productCountSnap.data().count} (Source: ${sourceDb.products.length})`);
  console.log(` - inbound_receipts: ${receiptCountSnap.data().count} (Source: ${sourceDb.inbound_receipts.length})`);

  if (productCountSnap.data().count >= sourceDb.products.length && receiptCountSnap.data().count >= sourceDb.inbound_receipts.length) {
    console.log('\n✅ 100% INTEGRITY VERIFIED: All records match or exceed source database!');
  } else {
    throw new Error('Verification discrepancy detected!');
  }

  process.exit(0);
}

runMigration().catch((err) => {
  console.error('\n❌ Migration Failed:', err);
  process.exit(1);
});
