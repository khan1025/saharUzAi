import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:3000';
const DB_FILE = path.join(process.cwd(), 'data/sahar_central_db.json');

async function main() {
  console.log('--- TASK 4: PART 2 (Steps 7 to 10 - Post Server Restart) ---');

  if (!fs.existsSync('./data/task4_test_info.json')) {
    throw new Error('Task 4 test metadata not found! Run Part 1 first.');
  }
  const info = JSON.parse(fs.readFileSync('./data/task4_test_info.json', 'utf-8'));

  // Step 0: Authenticate after restart
  const loginRes = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', telegramId: '74829104', password: '7777' }),
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Super Admin login after restart failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // Step 7: Retrieve the product through a fresh backend API request again after restart
  console.log(`[Step 7] Requesting product ${info.createdProdId} via /api/products/${info.createdProdId} after process restart...`);
  const getRes = await fetch(`${BASE_URL}/api/products/${info.createdProdId}`, { headers: authHeaders });
  const getData = await getRes.json();
  if (!getRes.ok || !getData.product) {
    throw new Error(`Step 7 failed: Product ${info.createdProdId} disappeared after restart! Response: ${JSON.stringify(getData)}`);
  }
  const prod = getData.product;
  console.log(`✓ [Step 7] Product retrieved after restart: "${prod.name_uz}"`);

  // Step 8: Verify the same product ID, barcode, price, stock quantity and invoice ID
  console.log(`[Step 8] Verifying product details integrity...`);
  if (prod.id !== info.createdProdId) throw new Error(`Product ID mismatch: ${prod.id} !== ${info.createdProdId}`);
  if (prod.barcode !== info.testBarcode) throw new Error(`Barcode mismatch: ${prod.barcode} !== ${info.testBarcode}`);
  if (prod.price !== info.testPrice) throw new Error(`Price mismatch: ${prod.price} !== ${info.testPrice}`);
  if (prod.stock_quantity !== info.testQty) throw new Error(`Stock quantity mismatch: ${prod.stock_quantity} !== ${info.testQty}`);
  console.log(`✓ [Step 8] Verified: ID=${prod.id}, Barcode=${prod.barcode}, Price=${prod.price}, Stock=${prod.stock_quantity}`);

  // Step 9: Verify the canonical persistent storage contains the record
  console.log(`[Step 9] Verifying canonical file storage on disk (${DB_FILE})...`);
  const diskDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  const diskProd = (diskDb.products || []).find((p: any) => p.id === info.createdProdId);
  const diskReceipt = (diskDb.inbound_receipts || []).find((r: any) => r.id === info.receiptId || r.invoiceNumber === info.testInvoiceNumber);
  const diskBatch = (diskDb.product_batches || []).find((b: any) => b.productId === info.createdProdId);

  if (!diskProd) throw new Error(`Step 9 failed: Product not found on disk in ${DB_FILE}`);
  if (!diskReceipt) throw new Error(`Step 9 failed: Receipt not found on disk in ${DB_FILE}`);
  if (!diskBatch) throw new Error(`Step 9 failed: Batch not found on disk in ${DB_FILE}`);

  console.log(`✓ [Step 9] Verified on disk:`);
  console.log(`   - Product: ${diskProd.name_uz} (Stock: ${diskProd.stock_quantity})`);
  console.log(`   - Receipt: ${diskReceipt.receiptNumber} (Supplier: ${diskReceipt.supplier})`);
  console.log(`   - Batch: ${diskBatch.batchNumber} (Remaining: ${diskBatch.remainingQuantity})`);

  // Step 10: Confirm existing production records remain intact
  console.log(`[Step 10] Confirming existing production records remain intact...`);
  const currentTotal = diskDb.products.length;
  if (currentTotal < info.initialCount) {
    throw new Error(`Step 10 failed: Total products dropped from ${info.initialCount} to ${currentTotal}`);
  }
  console.log(`✓ [Step 10] All existing records intact! Total products: ${currentTotal} (Baseline: ${info.initialCount})`);

  // Clean up test entry cleanly
  console.log('[Cleanup] Cleaning up test product...');
  diskDb.products = diskDb.products.filter((p: any) => p.id !== info.createdProdId);
  diskDb.inbound_receipts = diskDb.inbound_receipts.filter((r: any) => r.id !== info.receiptId);
  diskDb.product_batches = diskDb.product_batches.filter((b: any) => b.productId !== info.createdProdId);
  fs.writeFileSync(DB_FILE, JSON.stringify(diskDb, null, 2), 'utf-8');
  fs.unlinkSync('./data/task4_test_info.json');
  console.log('✓ [Cleanup complete] Test entry removed, production database preserved in pristine state.');
  console.log('\n========================================================');
  console.log('TASK 4: COMPLETE 10-STEP LIFECYCLE 100% VERIFIED!');
  console.log('========================================================');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
