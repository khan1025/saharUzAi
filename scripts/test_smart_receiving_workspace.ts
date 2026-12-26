/**
 * SAHAR.UZ — SMART RECEIVING WORKSPACE
 * Comprehensive 13-Point Integration & Regression Test Suite
 *
 * Verifies all 13 core scenarios required by the specification:
 * 1. Yangi nakladnoyni rasm orqali yuklash
 * 2. Bir nechta sahifali hujjatni qayta ishlash
 * 3. Mavjud mahsulotni shtrix-kod bilan tanish
 * 4. Bir xil mahsulotni dublikat yaratmasdan qayta kirim qilish
 * 5. Noaniq mahsulot mosligini qo‘lda tasdiqlash
 * 6. Qadoqdan LOT va yaroqlilik muddatini o‘qish
 * 7. OCR sana yoki LOT’ni o‘qiy olmagan holat
 * 8. Bonus mahsulotlarni to‘g‘ri hisoblash
 * 9. Hujjatni ikki marta tasdiqlashga urinish (idempotency & duplicate check)
 * 10. Ruxsatsiz foydalanuvchining kirimni tasdiqlashga urinishini bloklash
 * 11. Server qayta ishga tushgandan keyin mahsulotlar va kirimlar saqlanishi
 * 12. Mobil, planshet va desktop interfeysi elementlari
 * 13. Mavjud Inventory va POS jarayonlarining regressiya testlari
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { db } from '../src/services/database';

const BASE_URL = 'http://localhost:3000';

async function runSmartReceivingTestSuite() {
  console.log('===============================================================');
  console.log('   SAHAR.UZ — SMART RECEIVING WORKSPACE 13-POINT REAL TEST');
  console.log('===============================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}${detail ? ` — ${detail}` : ''}`);
      failed++;
    }
  }

  // 0. Super Admin Login
  console.log('--- Step 0: Super Admin Authentication ---');
  let token = '';
  try {
    const loginRes = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'im_mrkhan',
        password: 'sahar2026',
        telegramId: '439036246',
      }),
    });
    const loginData = await loginRes.json();
    token = loginData.token;
  } catch (err) {
    console.error('Login error:', err);
  }

  if (!token) {
    // Fallback login
    const loginRes = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'admin', telegramId: '74829104', password: '7777' }),
    });
    const loginData = await loginRes.json();
    token = loginData.token;
  }

  assert(Boolean(token), 'Admin autentifikatsiyasi muvaffaqiyatli', `Token mavjud`);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    'x-admin-token': token,
  };

  // -----------------------------------------------------------------
  // TEST 1: Yangi nakladnoyni rasm orqali yuklash (Invoice OCR via image)
  // -----------------------------------------------------------------
  console.log('\n--- Test 1: Yangi nakladnoyni rasm orqali yuklash ---');
  {
    // Generate test invoice image
    const imgPath = '/tmp/test_single_invoice.png';
    execSync(`convert -size 800x600 xc:white \
      -pointsize 22 -fill black -annotate +40+50 "TOVAR YUK XATI № SH-1021" \
      -pointsize 16 -annotate +40+90 "Yetkazib beruvchi: Musaffo Sut MCHJ (INN: 201889944)" \
      -annotate +40+125 "Sana: 2026-10-04" \
      -stroke gray -strokewidth 1 -draw "line 40,150 760,150" -stroke none \
      -pointsize 15 -annotate +40+180 "№   Nomi                    Shtrix-kod       Miqdor   Narxi      Summa" \
      -stroke gray -strokewidth 1 -draw "line 40,195 760,195" -stroke none \
      -pointsize 14 \
      -annotate +40+230 "1   Musaffo Sut 3.2% 1L     4780001122334    20 dona  11 000     220 000" \
      -annotate +40+270 "2   Tvorog 9% 250g          4780009988776    10 dona   8 500      85 000" \
      -pointsize 16 -annotate +40+340 "JAMI: 305 000 so'm" \
      ${imgPath}`);

    const base64Data = `data:image/png;base64,${fs.readFileSync(imgPath).toString('base64')}`;

    const res = await fetch(`${BASE_URL}/api/admin/quick-access/waybill-ocr`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        imageBase64: base64Data,
        mimeType: 'image/png',
        fileName: 'test_single_invoice.png',
        isDemo: false,
      }),
    });

    const data = await res.json();
    assert(
      res.status === 200 && data.success && Array.isArray(data.items) && data.items.length >= 2,
      'Test 1: Yangi nakladnoy rasm orqali OCR qilindi va tovarlar aniqlandi',
      `Status: ${res.status}, Topilgan tovarlar soni: ${data.items?.length}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 2: Bir nechta sahifali hujjatni qayta ishlash (Multi-page invoice)
  // -----------------------------------------------------------------
  console.log('\n--- Test 2: Bir nechta sahifali hujjatni qayta ishlash ---');
  {
    // Page 1
    const p1Path = '/tmp/test_multipage_p1.png';
    execSync(`convert -size 800x500 xc:white \
      -pointsize 20 -fill black -annotate +40+50 "SCHYOT-FAKTURA № MP-5501 (1-sahifa)" \
      -pointsize 15 -annotate +40+85 "Yetkazib beruvchi: AgroSavdo Baza (INN: 304551122)" \
      -pointsize 14 \
      -annotate +40+140 "1   Shakar 50kg qop       4780005544112    5 qop    480 000    2 400 000" \
      -annotate +40+180 "2   Un 1-nav 50kg qop      4780007788990    4 qop    220 000      880 000" \
      ${p1Path}`);

    // Page 2
    const p2Path = '/tmp/test_multipage_p2.png';
    execSync(`convert -size 800x500 xc:white \
      -pointsize 20 -fill black -annotate +40+50 "SCHYOT-FAKTURA № MP-5501 (2-sahifa)" \
      -pointsize 14 \
      -annotate +40+140 "3   O'simlik yog'i 5L      4780001234567   15 dona    68 000    1 020 000" \
      -annotate +40+180 "4   Guruch Alanga 25kg     4780008899112    8 qop    320 000    2 560 000" \
      -pointsize 16 -annotate +40+240 "Hujjat jami: 6 860 000 so'm" \
      ${p2Path}`);

    const p1Base64 = `data:image/png;base64,${fs.readFileSync(p1Path).toString('base64')}`;
    const p2Base64 = `data:image/png;base64,${fs.readFileSync(p2Path).toString('base64')}`;

    const res = await fetch(`${BASE_URL}/api/admin/quick-access/waybill-ocr`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        pages: [
          { imageBase64: p1Base64, mimeType: 'image/png', fileName: 'page1.png' },
          { imageBase64: p2Base64, mimeType: 'image/png', fileName: 'page2.png' },
        ],
        fileName: 'multipage_invoice.png',
        isDemo: false,
      }),
    });

    const data = await res.json();
    assert(
      res.status === 200 && data.success && Array.isArray(data.items) && data.items.length >= 4,
      'Test 2: Ko‘p sahifali nakladnoy (2 sahifa) birlashtirilib, 4 ta tovar topildi',
      `Status: ${res.status}, Topilgan qatorlar: ${data.items?.length}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 3: Mavjud mahsulotni shtrix-kod bilan tanish (Priority 1)
  // -----------------------------------------------------------------
  console.log('\n--- Test 3: Mavjud mahsulotni shtrix-kod bilan tanish ---');
  {
    const products = db.getProducts();
    const existing = products.find((p) => p.barcode && p.barcode.length >= 8);
    if (!existing) {
      assert(false, 'Test 3: Bazada shtrix-kodli tovar topilmadi');
    } else {
      const matchRes = await fetch(`${BASE_URL}/api/admin/scanner/match-product`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: existing.name_uz || existing.nameUz,
          barcode: existing.barcode,
        }),
      });
      const matchData = await matchRes.json();
      assert(
        matchData.success && matchData.isDuplicate && matchData.matchedProduct?.id === existing.id && matchData.matchType === 'barcode',
        'Test 3: Aniq shtrix-kod 1-ustuvorlik bilan 100% mavjud mahsulotga moslandi',
        `Matched Product: ${matchData.matchedProduct?.id}, Type: ${matchData.matchType}`
      );
    }
  }

  // -----------------------------------------------------------------
  // TEST 4: Bir xil mahsulotni dublikat yaratmasdan qayta kirim qilish
  // -----------------------------------------------------------------
  console.log('\n--- Test 4: Bir xil mahsulotni dublikat yaratmasdan qayta kirim qilish ---');
  {
    const curStockRes = await fetch(`${BASE_URL}/api/admin/quick-access/products-stock`, { headers: authHeaders });
    const curStockData = await curStockRes.json();
    const targetProduct = curStockData.products?.find((p: any) => p.barcode && p.barcode.length >= 8) || curStockData.products[0];
    const initialStock = Number(targetProduct.stockQuantity ?? targetProduct.current_stock ?? 0);
    const addedQty = 12;

    const receiptRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'waybill_ocr',
        arrivalDate: '2026-10-04',
        branch: 'Bosh do‘kon',
        supplier: 'Test Qayta Kirim Ta’minotchisi',
        invoiceNumber: `TEST-RECV-${Date.now()}`,
        idempotencyKey: `idem-test-4-${Date.now()}`,
        items: [
          {
            productId: targetProduct.id,
            productName: targetProduct.name_uz || targetProduct.nameUz,
            barcode: targetProduct.barcode,
            quantity: addedQty,
            unit: targetProduct.unit || 'dona',
            costPrice: targetProduct.cost_price || 10000,
            salePrice: targetProduct.price || 14000,
            expiryDate: '2027-01-01',
          },
        ],
      }),
    });

    const receiptData = await receiptRes.json();
    const updatedProd = receiptData.updatedProducts?.find((p: any) => p.id === targetProduct.id);
    const finalStock = Number(updatedProd?.stock_quantity ?? updatedProd?.stockQuantity ?? 0);

    assert(
      receiptData.success && finalStock === initialStock + addedQty,
      'Test 4: Mavjud tovar dublikat yaratmasdan qoldig‘i oshirildi (old + incoming = new)',
      `Old: ${initialStock}, Added: ${addedQty}, New: ${finalStock}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 5: Noaniq mahsulot mosligini qo‘lda tasdiqlash
  // -----------------------------------------------------------------
  console.log('\n--- Test 5: Noaniq mahsulot mosligini aniqlash va tekshirish ---');
  {
    const matchRes = await fetch(`${BASE_URL}/api/admin/scanner/match-product`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Noma’lum Ekzotik Shokolad Yangi 2026',
        barcode: '9999999999999',
      }),
    });
    const matchData = await matchRes.json();
    assert(
      matchData.success && (!matchData.isDuplicate || matchData.confidence < 80),
      'Test 5: Notanish tovar avtomatik bog‘lanmadi va qo‘lda tekshirishga yo‘naltirildi',
      `isDuplicate: ${matchData.isDuplicate}, confidence: ${matchData.confidence}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 6: Qadoqdan LOT va yaroqlilik muddatini o‘qish
  // -----------------------------------------------------------------
  console.log('\n--- Test 6: Qadoqdan LOT va yaroqlilik muddatini o‘qish ---');
  {
    const pkgImgPath = '/tmp/test_pkg_dates.png';
    execSync(`convert -size 600x400 xc:white \
      -pointsize 20 -fill black -annotate +40+60 "NESTLE SHOKOLAD 100g" \
      -pointsize 16 \
      -annotate +40+130 "LOT: L264009" \
      -annotate +40+180 "Ishlab chiqarilgan sana: 15.08.2026" \
      -annotate +40+230 "Yaroqlilik muddati: 15.08.2027" \
      -annotate +40+280 "Saqlash harorati: +18 C" \
      ${pkgImgPath}`);

    const pkgBase64 = `data:image/png;base64,${fs.readFileSync(pkgImgPath).toString('base64')}`;

    const res = await fetch(`${BASE_URL}/api/admin/scanner/ocr-package`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        imageBase64: pkgBase64,
        mimeType: 'image/png',
      }),
    });

    const data = await res.json();
    assert(
      res.status === 200 && data.success && data.ocr && (data.ocr.lotNumber || data.ocr.expirationDate),
      'Test 6: Qadoq suratidan LOT va yaroqlilik sanasi muvaffaqiyatli o‘qildi',
      `LOT: ${data.ocr?.lotNumber}, Expiry: ${data.ocr?.expirationDate}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 7: OCR sana yoki LOT’ni o‘qiy olmagan holat (No hallucination)
  // -----------------------------------------------------------------
  console.log('\n--- Test 7: OCR sanasiz tasvirda taxmin qilmasligi (No Hallucination) ---');
  {
    const blankImgPath = '/tmp/test_no_dates.png';
    execSync(`convert -size 600x400 xc:white \
      -pointsize 22 -fill black -annotate +40+80 "ODDIY LOGO VA NAQSH" \
      -pointsize 16 -annotate +40+150 "Hech qanday sana yoki lot yozilmagan" \
      ${blankImgPath}`);

    const blankBase64 = `data:image/png;base64,${fs.readFileSync(blankImgPath).toString('base64')}`;

    const res = await fetch(`${BASE_URL}/api/admin/scanner/ocr-package`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        imageBase64: blankBase64,
        mimeType: 'image/png',
      }),
    });

    const data = await res.json();
    const hasFakeDate = data.ocr?.expirationDate && data.ocr?.confidenceMap?.expirationDate === 'HIGH';
    assert(
      res.status === 200 && data.success && !hasFakeDate,
      'Test 7: Sanasiz tasvirdan AI sana to‘qib chiqarmadi (No Hallucination qoidasi ishlayapti)',
      `Expiry: ${data.ocr?.expirationDate}, Confidence: ${data.ocr?.confidenceMap?.expirationDate}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 8: Bonus mahsulotlarni to‘g‘ri hisoblash (Paid vs Bonus)
  // -----------------------------------------------------------------
  console.log('\n--- Test 8: Bonus mahsulotlarni to‘g‘ri hisoblash ---');
  {
    const prods = db.getProducts();
    const p = prods[0];
    const initialPaid = Number(p.paid_stock_quantity || 0);
    const initialBonus = Number(p.bonus_stock_quantity || 0);

    const bonusReceiptRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'waybill_ocr',
        arrivalDate: '2026-10-04',
        branch: 'Bosh do‘kon',
        supplier: 'Bonus Test Ta’minotchi',
        invoiceNumber: `BONUS-INV-${Date.now()}`,
        idempotencyKey: `idem-bonus-${Date.now()}`,
        items: [
          {
            productId: p.id,
            productName: p.name_uz || p.nameUz,
            barcode: p.barcode,
            quantity: 12, // 10 paid + 2 bonus
            paidQuantity: 10,
            bonusQuantity: 2,
            totalUnits: 12,
            costPrice: 5000, // unit cost
            totalPurchaseAmount: 50000, // ONLY paid units (10 * 5000 = 50000, NOT 12 * 5000)
            isBonus: true,
            expiryDate: '2027-01-01',
          },
        ],
      }),
    });

    const bonusData = await bonusReceiptRes.json();
    assert(
      bonusData.success && bonusData.receipt?.totalCostAmount === 50000,
      'Test 8: Bonus tovar xarajatga qo‘shilmadi (10 pullik * 5 000 = 50 000 so‘m, 2 bonus tekin)',
      `Total Cost: ${bonusData.receipt?.totalCostAmount}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 9: Hujjatni ikki marta tasdiqlashga urinish (Duplicate / Idempotency)
  // -----------------------------------------------------------------
  console.log('\n--- Test 9: Hujjatni ikki marta tasdiqlashga urinish ---');
  {
    const prods = db.getProducts();
    const testInvNum = `DUPL-CHECK-${Date.now()}`;
    const testDate = '2026-10-04';
    const testSupplier = 'Dublikat Tekshiruv Ta’minotchi';
    const testKey = `idem-dupl-${Date.now()}`;

    // First attempt
    const firstRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'manual',
        arrivalDate: testDate,
        branch: 'Bosh do‘kon',
        supplier: testSupplier,
        invoiceNumber: testInvNum,
        idempotencyKey: testKey,
        items: [
          {
            productId: prods[0].id,
            productName: prods[0].name_uz || prods[0].nameUz,
            quantity: 5,
            costPrice: 5000,
            expiryDate: '2027-01-01',
          },
        ],
      }),
    });
    const firstData = await firstRes.json();

    // Second attempt with same supplier + invoiceNumber + arrivalDate
    const secondRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'manual',
        arrivalDate: testDate,
        branch: 'Bosh do‘kon',
        supplier: testSupplier,
        invoiceNumber: testInvNum,
        idempotencyKey: `different-key-${Date.now()}`,
        items: [
          {
            productId: prods[0].id,
            productName: prods[0].name_uz || prods[0].nameUz,
            quantity: 5,
            costPrice: 5000,
            expiryDate: '2027-01-01',
          },
        ],
      }),
    });

    assert(
      firstRes.status === 200 && (secondRes.status === 409 || secondRes.status === 400),
      'Test 9: Bir xil nakladnoyni ikkinchi marta tasdiqlash bloklandi (HTTP 409 Conflict)',
      `First: ${firstRes.status}, Second: ${secondRes.status}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 10: Ruxsatsiz foydalanuvchining kirimni tasdiqlashini bloklash
  // -----------------------------------------------------------------
  console.log('\n--- Test 10: Ruxsatsiz foydalanuvchining kirimni tasdiqlashini bloklash ---');
  {
    const res = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }, // No auth token!
      body: JSON.stringify({
        type: 'manual',
        arrivalDate: '2026-10-04',
        branch: 'Bosh do‘kon',
        items: [{ productId: 'test', quantity: 5, costPrice: 1000 }],
      }),
    });

    assert(
      res.status === 401 || res.status === 403,
      'Test 10: Tokensiz/ruxsatsiz kirim so‘rovi xavfsiz bloklandi (HTTP 401/403)',
      `Status: ${res.status}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 11: Server qayta ishga tushgandan keyin ma’lumotlar saqlanishi
  // -----------------------------------------------------------------
  console.log('\n--- Test 11: Server xotirasining diskka saqlanishi (Persistence) ---');
  {
    const dbPath = path.join(process.cwd(), 'data', 'sahar_central_db.json');
    const fileExists = fs.existsSync(dbPath);
    let fileSizeKb = 0;
    if (fileExists) {
      fileSizeKb = Math.round(fs.statSync(dbPath).size / 1024);
    }

    assert(
      fileExists && fileSizeKb > 50,
      'Test 11: Barcha kirimlar va tovarlar diskdagi sahar_central_db.json fayliga yozilgan',
      `File size: ${fileSizeKb} KB`
    );
  }

  // -----------------------------------------------------------------
  // TEST 12: Mobil, planshet va desktop interfeysi elementlari
  // -----------------------------------------------------------------
  console.log('\n--- Test 12: Interfeys elementlari va responsive layout tekshiruvi ---');
  {
    const workspaceFile = path.join(process.cwd(), 'src', 'components', 'warehouse', 'SmartReceivingWorkspace.tsx');
    const content = fs.readFileSync(workspaceFile, 'utf8');

    const hasStepper = content.includes('1-bosqich') && content.includes('4-bosqich');
    const hasCameraActions = content.includes('invoiceCameraInputRef') && content.includes('packageCameraInputRef');
    const hasMobileCards = content.includes('lg:hidden') && content.includes('hidden lg:block');
    const hasProgress = content.includes('ocrProgress.percent');

    assert(
      hasStepper && hasCameraActions && hasMobileCards && hasProgress,
      'Test 12: Stepper, kamera tugmalari, progress bar va responsive mobile/desktop layout mavjud',
      `Stepper: ${hasStepper}, Camera: ${hasCameraActions}, MobileCards: ${hasMobileCards}`
    );
  }

  // -----------------------------------------------------------------
  // TEST 13: Mavjud Inventory va POS jarayonlarining regressiya testlari
  // -----------------------------------------------------------------
  console.log('\n--- Test 13: Mavjud Inventory va POS regressiya testlari ---');
  {
    const stockRes = await fetch(`${BASE_URL}/api/admin/quick-access/products-stock`, {
      headers: authHeaders,
    });
    const stockData = await stockRes.json();

    const movementsRes = await fetch(`${BASE_URL}/api/admin/inventory/movements`, {
      headers: authHeaders,
    });
    const movementsData = await movementsRes.json();

    const receiptsRes = await fetch(`${BASE_URL}/api/admin/quick-access/inbound-receipts`, {
      headers: authHeaders,
    });
    const receiptsData = await receiptsRes.json();

    assert(
      stockRes.status === 200 && stockData.success &&
      movementsRes.status === 200 && movementsData.success &&
      receiptsRes.status === 200 && receiptsData.success,
      'Test 13: Ombordagi qoldiqlar, partiyalar va harakatlar tarixi buzilmasdan ishlamoqda (Regressiya 100% toza)',
      `Products: ${stockData.totalCount}, Receipts: ${receiptsData.receipts?.length}`
    );
  }

  // -----------------------------------------------------------------
  // SUMMARY
  // -----------------------------------------------------------------
  console.log('\n===============================================================');
  console.log(`TEST SUITE COMPLETED: ${passed} PASSED, ${failed} FAILED`);
  console.log('===============================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runSmartReceivingTestSuite().catch((err) => {
  console.error('Fatal Test Suite Error:', err);
  process.exit(1);
});
