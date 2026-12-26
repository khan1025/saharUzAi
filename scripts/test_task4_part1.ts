import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:3000';
const DB_FILE = path.join(process.cwd(), 'data/sahar_central_db.json');

async function main() {
  console.log('--- TASK 4: PART 1 (Steps 1 to 5) ---');

  // Step 0: Authenticate
  const loginRes = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', telegramId: '74829104', password: '7777' }),
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Super Admin login failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // Step 1: Record existing product count
  const initialDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  const initialCount = initialDb.products.length;
  console.log(`[Step 1] Baseline product count: ${initialCount}`);

  // Step 2 & 3: Enter uniquely identifiable test product through actual Nakladnoy admin interface (/api/admin/quick-access/inbound)
  const uniqueTimestamp = Date.now();
  const testInvoiceNumber = `INV-T4-${uniqueTimestamp}`;
  const testBarcode = `4789901${Math.floor(100000 + Math.random() * 900000)}`;
  const testProductName = `Sahar Sinov Choyi Task4 ${uniqueTimestamp}`;
  const testPrice = 23000;
  const testCostPrice = 16000;
  const testQty = 42;

  const inboundPayload = {
    type: 'manual',
    arrivalDate: '2026-10-19',
    branch: 'Bosh do‘kon',
    supplier: 'Task4 Sinov Hamkor MCHJ',
    supplierInn: '987654321',
    invoiceNumber: testInvoiceNumber,
    idempotencyKey: `idem-t4-${uniqueTimestamp}`,
    items: [
      {
        productName: testProductName,
        barcode: testBarcode,
        sku: `SKU-T4-${uniqueTimestamp.toString().slice(-4)}`,
        quantity: testQty,
        unit: 'dona',
        costPrice: testCostPrice,
        salePrice: testPrice,
        totalPurchaseAmount: testCostPrice * testQty,
        expiryDate: '2027-06-30',
      },
    ],
  };

  console.log(`[Step 2] Sending inbound request for "${testProductName}" (Barcode: ${testBarcode}, Qty: ${testQty})...`);
  const postRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(inboundPayload),
  });
  const postData = await postRes.json();
  if (!postRes.ok || !postData.success || !postData.receipt) {
    throw new Error(`Inbound failed: ${JSON.stringify(postData)}`);
  }
  const createdProdId = postData.updatedProducts?.[0]?.id;
  const receiptId = postData.receipt.id;
  console.log(`[Step 3] Backend save finished! Created Product ID: ${createdProdId}, Receipt: ${postData.receipt.receiptNumber}`);

  // Step 4: Retrieve product through fresh backend API request
  const getRes1 = await fetch(`${BASE_URL}/api/products/${createdProdId}`, { headers: authHeaders });
  const getData1 = await getRes1.json();
  if (!getRes1.ok || !getData1.product) {
    throw new Error(`Step 4 failed: Product not found by ID ${createdProdId}`);
  }
  console.log(`[Step 4] Fresh backend API retrieved product: "${getData1.product.name_uz}", Stock: ${getData1.product.stock_quantity}`);

  // Step 5: Refresh admin interface simulation (fresh /api/products request)
  const getListRes = await fetch(`${BASE_URL}/api/products`, { headers: authHeaders });
  const getListData = await getListRes.json();
  const foundInList = (getListData.products || []).find((p: any) => p.id === createdProdId);
  if (!foundInList) {
    throw new Error(`Step 5 failed: Product not in /api/products list`);
  }
  console.log(`[Step 5] Admin list retrieved product after refresh: "${foundInList.name_uz}", Stock: ${foundInList.stock_quantity}`);

  // Save artifact for Part 2 verification across process restart
  const testInfo = {
    createdProdId,
    receiptId,
    testInvoiceNumber,
    testBarcode,
    testProductName,
    testPrice,
    testCostPrice,
    testQty,
    initialCount,
  };
  fs.writeFileSync('./data/task4_test_info.json', JSON.stringify(testInfo, null, 2), 'utf-8');
  console.log('[Step 5 complete] Saved test metadata to ./data/task4_test_info.json for post-restart verification.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
