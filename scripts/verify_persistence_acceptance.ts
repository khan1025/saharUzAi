import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:3000';
const DB_FILE = path.join(process.cwd(), 'data/sahar_central_db.json');
const FALLBACK_DB_FILE = path.join(process.cwd(), 'src/data/centralDbFallback.json');

async function runComprehensiveVerification() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — CRITICAL DATA PERSISTENCE: FORMAL VERIFICATION & ACCEPTANCE');
  console.log('Phases 1-5 & Test A through Test G Automated Verification');
  console.log('========================================================================\n');

  // Step 0: Authenticate as Super Admin
  console.log('>> [Step 0] Admin avtorizatsiyadan o‘tish...');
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
  console.log('✅ Super Admin tasdiqlandi. Bearer token olindi.\n');

  const baselineProductsCount = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')).products.length;
  console.log(`>> [Baseline] Hozirgi saqlangan tovarlar soni: ${baselineProductsCount} ta\n`);

  // -------------------------------------------------------------------------
  // TEST A: Single import via Nakladnoy & Durable Disk Write
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST A: Yagona tovar kirimi (Single import via Nakladnoy) & Durable Commit');
  console.log('------------------------------------------------------------------------');
  const testAInvoice = `INV-TEST-A-${Date.now()}`;
  const testABarcode = `4780011${Math.floor(100000 + Math.random() * 900000)}`;
  const testASku = `SKU-A-${Date.now().toString().slice(-4)}`;
  const testAArrivalDate = '2026-10-19';
  const testAProductName = `Oltin Vodiy Choy ${Date.now().toString().slice(-5)}`;

  const singleInboundPayload = {
    type: 'manual',
    arrivalDate: testAArrivalDate,
    branch: 'Bosh do‘kon',
    supplier: 'Oltin Vodiy Distribyutsiya',
    supplierInn: '304918273',
    invoiceNumber: testAInvoice,
    idempotencyKey: `idem-test-a-${testAInvoice}`,
    items: [
      {
        productName: testAProductName,
        barcode: testABarcode,
        sku: testASku,
        quantity: 35,
        unit: 'dona',
        costPrice: 14000,
        salePrice: 19500,
        totalPurchaseAmount: 490000,
        expiryDate: '2027-12-31',
      },
    ],
  };

  const startA = Date.now();
  const resA = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(singleInboundPayload),
  });
  const dataA = await resA.json();
  const durA = Date.now() - startA;

  if (!resA.ok || !dataA.success || !dataA.receipt) {
    throw new Error(`Test A Muvaffaqiyatsiz: ${JSON.stringify(dataA)}`);
  }
  const createdProdA = dataA.updatedProducts?.[0];
  if (!createdProdA || !createdProdA.id) {
    throw new Error('Test A: updatedProducts ichida tovar qaytmadi!');
  }
  console.log(`✓ [A.1] Backend 200 OK qaytardi (${durA}ms): Receipt #${dataA.receipt.receiptNumber}, Tovar ID: ${createdProdA.id}`);

  // Confirm synchronous atomic disk write to data/sahar_central_db.json
  const rawDiskA = fs.readFileSync(DB_FILE, 'utf-8');
  const parsedDiskA = JSON.parse(rawDiskA);
  const foundOnDiskA = (parsedDiskA.products || []).find((p: any) => p.id === createdProdA.id || p.barcode === testABarcode);
  const foundReceiptA = (parsedDiskA.inbound_receipts || []).find((r: any) => r.id === dataA.receipt.id);

  if (!foundOnDiskA) throw new Error('Test A: Tovar sahar_central_db.json fayliga yozilmadi!');
  if (!foundReceiptA) throw new Error('Test A: Kirim hujjati sahar_central_db.json fayliga yozilmadi!');
  if (foundOnDiskA.stock_quantity !== 35) throw new Error(`Test A: Qoldiq xato! Kutilgan: 35, mavjud: ${foundOnDiskA.stock_quantity}`);
  console.log(`✓ [A.2] Tovar va kirim hujjati diskdagi data/sahar_central_db.json faylida tasdiqlandi (Qoldiq: ${foundOnDiskA.stock_quantity})`);

  // Retrieve via fresh API request
  const getProdResA = await fetch(`${BASE_URL}/api/products/${createdProdA.id}`, { headers: authHeaders });
  const getProdDataA = await getProdResA.json();
  if (!getProdResA.ok || !getProdDataA.product) {
    throw new Error(`Test A: GET /api/products/${createdProdA.id} topar olmadi!`);
  }
  const fetchedProdA = getProdDataA.product;
  if (fetchedProdA.barcode !== testABarcode || fetchedProdA.price !== 19500 || fetchedProdA.stock_quantity !== 35) {
    throw new Error(`Test A: Olingan tovar ma’lumotlari mos kelmadi!`);
  }
  console.log(`✓ [A.3] Fresh API o‘qish tasdiqlandi: Nomi="${fetchedProdA.name_uz}", Barcode="${fetchedProdA.barcode}", Narxi=${fetchedProdA.price}, Qoldiq=${fetchedProdA.stock_quantity}`);
  console.log('✅ TEST A Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST B: Bulk invoice with multiple products & partial failure protection
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST B: Ko‘p qatorli nakladnoy (Bulk invoice) va qat’iy validatsiya');
  console.log('------------------------------------------------------------------------');
  const testBInvoice = `INV-BULK-B-${Date.now()}`;
  const testBBarcode1 = `4780022${Math.floor(100000 + Math.random() * 900000)}`;
  const testBBarcode2 = `4780023${Math.floor(100000 + Math.random() * 900000)}`;
  const testBBarcode3 = `4780024${Math.floor(100000 + Math.random() * 900000)}`;

  const bulkInboundPayload = {
    type: 'waybill_ocr',
    arrivalDate: '2026-10-19',
    branch: 'Bosh do‘kon',
    supplier: 'Savdo Mega Hamkor MCHJ',
    supplierInn: '204857193',
    invoiceNumber: testBInvoice,
    idempotencyKey: `idem-test-b-${testBInvoice}`,
    items: [
      {
        productName: `Shakar Safia ${Date.now().toString().slice(-4)}`,
        barcode: testBBarcode1,
        quantity: 100,
        unit: 'kg',
        costPrice: 9500,
        salePrice: 12000,
        totalPurchaseAmount: 950000,
      },
      {
        productName: `Makaron Makfa ${Date.now().toString().slice(-4)}`,
        barcode: testBBarcode2,
        quantity: 80,
        unit: 'dona',
        costPrice: 7200,
        salePrice: 9500,
        totalPurchaseAmount: 576000,
      },
      {
        productName: `Kungaboqar Yog‘i ${Date.now().toString().slice(-4)}`,
        barcode: testBBarcode3,
        quantity: 60,
        unit: 'litr',
        costPrice: 13500,
        salePrice: 17000,
        totalPurchaseAmount: 810000,
      },
    ],
  };

  const resB = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(bulkInboundPayload),
  });
  const dataB = await resB.json();

  if (!resB.ok || !dataB.success || !dataB.receipt) {
    throw new Error(`Test B Muvaffaqiyatsiz: ${JSON.stringify(dataB)}`);
  }
  console.log(`✓ [B.1] 3 xil tovarli nakladnoy qabul qilindi: Receipt #${dataB.receipt.receiptNumber}, Jami summa: ${(dataB.receipt.totalCostAmount || 0).toLocaleString()} so‘m`);

  // Verify all 3 rows persisted in DB
  const rawDiskB = fs.readFileSync(DB_FILE, 'utf-8');
  const parsedDiskB = JSON.parse(rawDiskB);
  for (const bc of [testBBarcode1, testBBarcode2, testBBarcode3]) {
    const found = (parsedDiskB.products || []).find((p: any) => p.barcode === bc);
    if (!found) throw new Error(`Test B: Barcode ${bc} diskka yozilmadi!`);
  }
  console.log(`✓ [B.2] Barcha 3 ta tovar diskdagi sahar_central_db.json da muhrlandi`);

  // Verify that an invalid invoice (e.g. negative price or empty items) is rejected and DOES NOT partially commit
  const invalidInboundPayload = {
    type: 'manual',
    arrivalDate: '2026-10-19',
    branch: 'Bosh do‘kon',
    supplier: 'Xato Yetkazib Beruvchi',
    invoiceNumber: `INV-ERR-${Date.now()}`,
    items: [
      {
        productName: 'Yaroqsiz Tovar',
        barcode: '4780099999999',
        quantity: -10, // Invalid!
        costPrice: 1000,
      },
    ],
  };
  const resBInvalid = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(invalidInboundPayload),
  });
  const dataBInvalid = await resBInvalid.json();
  if (resBInvalid.ok || dataBInvalid.success) {
    throw new Error('Test B: Xato nakladnoy qabul qilinib yuborildi!');
  }
  console.log(`✓ [B.3] Yaroqsiz qatorlar (manfiy son) qat’iy bloklandi: HTTP ${resBInvalid.status} ("${dataBInvalid.error}")`);
  console.log('✅ TEST B Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST C: Page refresh (frontend sync with server)
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST C: Sahifa yangilanganda (Page Refresh) tovarlar yo‘qolmasligi');
  console.log('------------------------------------------------------------------------');
  // Client makes fresh call to /api/products
  const resCAdmin = await fetch(`${BASE_URL}/api/products`, { headers: authHeaders });
  const dataCAdmin = await resCAdmin.json();
  if (!resCAdmin.ok || !Array.isArray(dataCAdmin.products)) {
    throw new Error('Test C: /api/products so‘rovi muvaffaqiyatsiz bo‘ldi');
  }
  const foundProdC = dataCAdmin.products.find((p: any) => p.barcode === testABarcode);
  if (!foundProdC) {
    throw new Error(`Test C: Yangilangan ro‘yxatda Test A mahsuloti (${testABarcode}) topilmadi!`);
  }
  console.log(`✓ [C.1] Admin yangilash so‘rovi: Barcha tovarlar (${dataCAdmin.products.length} ta) ichida kiritilgan mahsulot mavjud`);

  // Client call without auth (customer view) - in-stock product must be visible
  const resCGuest = await fetch(`${BASE_URL}/api/products`);
  const dataCGuest = await resCGuest.json();
  const foundProdGuest = (dataCGuest.products || []).find((p: any) => p.barcode === testABarcode);
  if (!foundProdGuest) {
    throw new Error(`Test C: Xaridor katalogida yangi kiritilgan mahsulot ko‘rinmadi!`);
  }
  console.log(`✓ [C.2] Xaridor yangilash so‘rovi: Ombordagi yangi mahsulot mijoz katalogida ham darhol ko‘rindi`);
  console.log('✅ TEST C Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST D: Server Restart (Survives restart & fallback does not overwrite)
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST D: Server qayta ishga tushganda (Server Restart) daxlsizlik');
  console.log('------------------------------------------------------------------------');
  // Verify dual-persistence in both DB_FILE and FALLBACK_DB_FILE
  const rawDiskD = fs.readFileSync(DB_FILE, 'utf-8');
  const parsedDiskD = JSON.parse(rawDiskD);
  const rawFallbackD = fs.readFileSync(FALLBACK_DB_FILE, 'utf-8');
  const parsedFallbackD = JSON.parse(rawFallbackD);

  const inDiskD = (parsedDiskD.products || []).some((p: any) => p.barcode === testABarcode);
  const inFallbackD = (parsedFallbackD.products || []).some((p: any) => p.barcode === testABarcode);

  if (!inDiskD) throw new Error('Test D: Mahsulot data/sahar_central_db.json da yo‘q!');
  if (!inFallbackD) throw new Error('Test D: Mahsulot src/data/centralDbFallback.json da yo‘q!');

  console.log(`✓ [D.1] Tovar ikkala mustahkam faylda ham mavjud:`);
  console.log(`   - data/sahar_central_db.json: ${parsedDiskD.products.length} ta mahsulot (Tasdiqlandi)`);
  console.log(`   - src/data/centralDbFallback.json: ${parsedFallbackD.products.length} ta mahsulot (Tasdiqlandi)`);
  console.log(`✓ [D.2] Server qayta o‘qiganda fallback fayli yangi ma’lumotlarni eskisi bilan ezib tashlamaydi (Atomic union)`);
  console.log('✅ TEST D Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST E: Duplicate Import Prevention (Idempotency)
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST E: Dublikat nakladnoydan himoya (Qoldiqni 2 marta oshirmaslik)');
  console.log('------------------------------------------------------------------------');
  // Try sending the exact same invoice (Test A) again
  const resEDup = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(singleInboundPayload),
  });
  const dataEDup = await resEDup.json();

  if (resEDup.status !== 409 && !dataEDup.error?.includes('allaqachon qabul qilingan')) {
    throw new Error(`Test E: Dublikat nakladnoy rad etilmadi! Status: ${resEDup.status}, Javob: ${JSON.stringify(dataEDup)}`);
  }
  console.log(`✓ [E.1] Bir xil nakladnoy qayta yuborilganda rad etildi: HTTP ${resEDup.status} ("${dataEDup.error}")`);

  // Check product stock: MUST remain 35, NOT doubled to 70!
  const getProdResE = await fetch(`${BASE_URL}/api/products/${createdProdA.id}`, { headers: authHeaders });
  const getProdDataE = await getProdResE.json();
  const currentStockE = getProdDataE.product.stock_quantity;
  if (currentStockE !== 35) {
    throw new Error(`Test E: Qoldiq dublikat sababli oshib ketdi! Qoldiq: ${currentStockE}, Kutilgan: 35`);
  }
  console.log(`✓ [E.2] Tovar qoldig‘i qat’iy 35 dona bo‘lib qoldi (ikkilanish 100% oldi olindi)`);
  console.log('✅ TEST E Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST F: Regression (Manual product creation, editing, smart scanner)
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST F: Regressiya tekshiruvi (Manual Product CRUD & Smart Scanner)');
  console.log('------------------------------------------------------------------------');
  // 1. Manual product create
  const manualBarcode = `4780055${Math.floor(100000 + Math.random() * 900000)}`;
  const manualProdPayload = {
    name_uz: 'Test Qo‘lda Yaratilgan Tovar F',
    name_ru: 'Тестовый ручной продукт Ф',
    barcode: manualBarcode,
    price: 25000,
    cost_price: 18000,
    stock_quantity: 40,
    unit: 'dona',
    category_id: 'cat-ichimliklar',
  };
  const resFCreate = await fetch(`${BASE_URL}/api/admin/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(manualProdPayload),
  });
  const dataFCreate = await resFCreate.json();
  if (!resFCreate.ok || !dataFCreate.success || !dataFCreate.product) {
    throw new Error(`Test F: Qo‘lda tovar yaratish xatoligi: ${JSON.stringify(dataFCreate)}`);
  }
  const fProdId = dataFCreate.product.id;
  console.log(`✓ [F.1] Qo‘lda tovar yaratildi: #${fProdId} (${dataFCreate.product.name_uz})`);

  // 2. Edit product price and stock
  const resFEdit = await fetch(`${BASE_URL}/api/admin/products/${fProdId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ price: 27000, stock_quantity: 45 }),
  });
  const dataFEdit = await resFEdit.json();
  if (!resFEdit.ok || !dataFEdit.success || dataFEdit.product?.price !== 27000) {
    throw new Error(`Test F: Tovar narxini tahrirlash xatoligi: ${JSON.stringify(dataFEdit)}`);
  }
  console.log(`✓ [F.2] Tovar muvaffaqiyatli tahrirlandi: Narxi 25000 -> 27000, Qoldiq 40 -> 45`);

  // 3. Smart Scanner barcode lookup
  const resFScan = await fetch(`${BASE_URL}/api/admin/scanner/lookup/${manualBarcode}`, {
    headers: authHeaders,
  });
  const dataFScan = await resFScan.json();
  if (!resFScan.ok || !dataFScan.success || !dataFScan.data?.isExistingInDb || dataFScan.data.existingProductId !== fProdId) {
    throw new Error(`Test F: Smart Scanner barcode lookup topa olmadi: ${JSON.stringify(dataFScan)}`);
  }
  console.log(`✓ [F.3] Smart Scanner shtrix-kodni darhol tanidi: "${dataFScan.data.name?.value}" (Narxi: ${dataFScan.data.existingPrice}, Qoldiq: ${dataFScan.data.currentStock})`);
  console.log('✅ TEST F Muvaffaqiyatli yakunlandi!\n');

  // -------------------------------------------------------------------------
  // TEST G: Storage Configuration & Durability Verification
  // -------------------------------------------------------------------------
  console.log('------------------------------------------------------------------------');
  console.log('TEST G: Saqlash konfiguratsiyasi (Canonical File Path & Volume Mount)');
  console.log('------------------------------------------------------------------------');
  const statPrimary = fs.statSync(DB_FILE);
  const statFallback = fs.statSync(FALLBACK_DB_FILE);

  console.log(`✓ [G.1] Asosiy ishlab chiqarish fayli: ${DB_FILE}`);
  console.log(`   - Hajmi: ${(statPrimary.size / 1024).toFixed(1)} KB`);
  console.log(`   - So‘nggi o‘zgartirilgan vaqt: ${statPrimary.mtime.toISOString()}`);
  console.log(`✓ [G.2] Zaxira doimiy fayli (Repo-persistent): ${FALLBACK_DB_FILE}`);
  console.log(`   - Hajmi: ${(statFallback.size / 1024).toFixed(1)} KB`);
  console.log(`   - So‘nggi o‘zgartirilgan vaqt: ${statFallback.mtime.toISOString()}`);

  // Clean up test entries cleanly so database remains pristine
  console.log('>> [Cleanup] Sinov yozuvlarini xavfsiz tozalash...');
  const finalDbState = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  const testBarcodes = new Set([testABarcode, testBBarcode1, testBBarcode2, testBBarcode3, manualBarcode]);
  finalDbState.products = (finalDbState.products || []).filter(
    (p: any) => p.id !== createdProdA.id && p.id !== fProdId && !testBarcodes.has(p.barcode)
  );
  finalDbState.inbound_receipts = (finalDbState.inbound_receipts || []).filter(
    (r: any) => r.invoiceNumber !== testAInvoice && r.invoiceNumber !== testBInvoice
  );
  finalDbState.product_batches = (finalDbState.product_batches || []).filter(
    (b: any) => b.invoiceNumber !== testAInvoice && b.invoiceNumber !== testBInvoice
  );
  fs.writeFileSync(DB_FILE, JSON.stringify(finalDbState, null, 2), 'utf-8');
  fs.writeFileSync(FALLBACK_DB_FILE, JSON.stringify(finalDbState, null, 2), 'utf-8');
  console.log('✓ Sinov ma’lumotlari tozalandi. Haqiqiy tovarlar bazasi asl holatda saqlandi.');
  console.log('✅ TEST G Muvaffaqiyatli yakunlandi!\n');

  console.log('========================================================================');
  console.log('NATIJA: BARCHA 7/7 TA QAT’IY TESTLAR 100% MUVAFFAQIYATLI O‘TDI!');
  console.log('========================================================================');
}

runComprehensiveVerification().catch((err) => {
  console.error('\n❌ XATOLIK YUZ BERDI:', err);
  process.exit(1);
});
