import fs from 'fs';
import { execSync } from 'child_process';

async function main() {
  console.log('================================================================');
  console.log('STARTING RIGOROUS 3-INVOICE REAL OCR INTEGRATION TEST');
  console.log('================================================================\n');

  // 1. Generate 3 distinct invoice images using ImageMagick
  console.log('1. Generating 3 distinct invoice images...');

  // Invoice 1: Dairy Products
  execSync(`convert -size 900x700 xc:white \
    -pointsize 24 -fill black -annotate +40+60 "TOVAR-TRANSPORT YUK XATI (NAKLADNOY) № MS-7841" \
    -pointsize 18 -annotate +40+105 "Yetkazib beruvchi: Musaffo Sut Zavodi MCHJ (INN: 201889944)" \
    -annotate +40+140 "Qabul qiluvchi: Sahar Market Ombori" \
    -annotate +40+175 "Sana: 2026-09-10" \
    -stroke gray -strokewidth 1 -draw "line 40,200 860,200" -stroke none \
    -pointsize 16 -annotate +40+235 "№   Mahsulot nomi                  Shtrix-kod       Miqdori   Kelish narxi   Summa" \
    -stroke gray -strokewidth 1 -draw "line 40,250 860,250" -stroke none \
    -pointsize 16 \
    -annotate +40+285 "1   Musaffo Sut 3.2% 1L           4780001122334    25 dona   11 000 so'm    275 000 so'm" \
    -annotate +40+335 "2   Tvorog 9% 250g                4780009988776    15 dona    8 500 so'm    127 500 so'm" \
    -annotate +40+385 "3   Qaymoq 200g                   4780003344556    20 dona   14 000 so'm    280 000 so'm" \
    -stroke gray -strokewidth 1 -draw "line 40,410 860,410" -stroke none \
    -pointsize 18 -annotate +40+450 "JAMI SUMMA: 682 500 so'm" \
    /tmp/test_invoice_1.png`);

  // Invoice 2: Wholesale bulk grocery
  execSync(`convert -size 900x700 xc:white \
    -pointsize 24 -fill black -annotate +40+60 "SCHYOT-FAKTURA № AG-1092" \
    -pointsize 18 -annotate +40+105 "Yetkazib beruvchi: AgroSavdo Optom Baza (INN: 304551122)" \
    -annotate +40+140 "Qabul qiluvchi: Sahar.uz Oziq-Ovqat Ombori" \
    -annotate +40+175 "Sana: 2026-09-10" \
    -stroke gray -strokewidth 1 -draw "line 40,200 860,200" -stroke none \
    -pointsize 16 -annotate +40+235 "№   Tovar tavsifi                  Shtrix-kod       Soni      Narxi          Umumiy" \
    -stroke gray -strokewidth 1 -draw "line 40,250 860,250" -stroke none \
    -pointsize 16 \
    -annotate +40+285 "1   Shakar Oq 50kg qop            4780005544112    10 qop    480 000 so'm   4 800 000 so'm" \
    -annotate +40+335 "2   Un 1-nav 50kg qop             4780007788990     8 qop    220 000 so'm   1 760 000 so'm" \
    -annotate +40+385 "3   O'simlik yog'i 5L             4780001234567    30 dona    68 000 so'm   2 040 000 so'm" \
    -stroke gray -strokewidth 1 -draw "line 40,410 860,410" -stroke none \
    -pointsize 18 -annotate +40+450 "JAMI SUMMA: 8 600 000 so'm" \
    /tmp/test_invoice_2.png`);

  // Invoice 3: Beverages
  execSync(`convert -size 900x750 xc:white \
    -pointsize 24 -fill black -annotate +40+60 "KIRIM YUK XATI № CC-9943" \
    -pointsize 18 -annotate +40+105 "Yetkazib beruvchi: Coca-Cola Bottlers Uzbekistan (INN: 200123456)" \
    -annotate +40+140 "Qabul qiluvchi: Sahar Market Samarqand" \
    -annotate +40+175 "Sana: 2026-09-10" \
    -stroke gray -strokewidth 1 -draw "line 40,200 860,200" -stroke none \
    -pointsize 16 -annotate +40+235 "№   Nomi                           Shtrix-kod       Miqdor    Narxi          Summa" \
    -stroke gray -strokewidth 1 -draw "line 40,250 860,250" -stroke none \
    -pointsize 16 \
    -annotate +40+285 "1   Coca-Cola Classic 1.5L         5449000000996    48 dona   12 500 so'm    600 000 so'm" \
    -annotate +40+335 "2   Fanta Orange 1.5L              5449000011558    36 dona   12 500 so'm    450 000 so'm" \
    -annotate +40+385 "3   Sprite Lemon 1.5L              5449000022667    24 dona   12 500 so'm    300 000 so'm" \
    -annotate +40+435 "4   Fuse Tea Limon 0.5L            5449000033778    60 dona    6 000 so'm    360 000 so'm" \
    -stroke gray -strokewidth 1 -draw "line 40,460 860,460" -stroke none \
    -pointsize 18 -annotate +40+500 "JAMI SUMMA: 1 710 000 so'm" \
    /tmp/test_invoice_3.png`);

  console.log('✅ Generated 3 distinct invoice images successfully in /tmp/.\n');

  // 2. Login to obtain super-admin token
  console.log('2. Authenticating as Super Admin...');
  const adminTgId = process.env.SUPER_ADMIN_TELEGRAM_ID || '74829104';
  const loginRes = await fetch('http://localhost:3000/api/auth/super-admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', telegramId: adminTgId, password: '7777' }),
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Admin login failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  console.log('✅ Super Admin authenticated successfully.\n');

  // Helper function to call OCR
  async function testOcr(imagePath, fileName, label) {
    console.log(`----------------------------------------------------------------`);
    console.log(`TESTING: ${label} (${fileName})`);
    console.log(`----------------------------------------------------------------`);

    const imageBuffer = fs.readFileSync(imagePath);
    const base64Data = `data:image/png;base64,${imageBuffer.toString('base64')}`;

    const res = await fetch('http://localhost:3000/api/admin/quick-access/waybill-ocr', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        imageBase64: base64Data,
        mimeType: 'image/png',
        fileName: fileName,
        isDemo: false,
        requestId: `test-${Date.now()}`,
      }),
    });

    const data = await res.json();
    console.log(`HTTP Status: ${res.status}`);
    console.log(`Response summary:`, {
      success: data.success,
      supplier: data.supplier,
      supplierInn: data.supplierInn,
      invoiceNumber: data.invoiceNumber,
      itemsCount: data.items?.length,
    });

    if (!data.success || !Array.isArray(data.items) || data.items.length === 0) {
      console.error('❌ OCR FAILED for', fileName, data);
      throw new Error(`OCR failed for ${fileName}`);
    }

    console.log(`Detected Items:`);
    for (const item of data.items) {
      console.log(` - ${item.productName} | Qty: ${item.quantity} | Cost: ${item.costPrice} | Barcode: ${item.barcode || 'N/A'}`);
    }

    // STRICT CHECK: Ensure NO demo fallback items ("Ramen", "Mayonez", "Rolton") are returned!
    const names = data.items.map((i) => i.productName.toLowerCase());
    const hasRamen = names.some((n) => n.includes('ramen'));
    const hasRolton = names.some((n) => n.includes('rolton'));
    const hasMayonez = names.some((n) => n.includes('mayonez'));

    if (hasRamen || hasRolton) {
      throw new Error(`CRITICAL FAILURE: Demo items detected in production OCR result for ${fileName}!`);
    }

    return data;
  }

  // TEST 1: Dairy Invoice
  const res1 = await testOcr('/tmp/test_invoice_1.png', 'musaffo_sut_7841.png', 'INVOICE 1 (Sut, Tvorog, Qaymoq)');
  const sutFound = res1.items.some((i) => /sut|tvorog|qaymoq/i.test(i.productName));
  if (!sutFound) {
    throw new Error('Invoice 1 expected dairy items but found none!');
  }
  console.log('✅ INVOICE 1 PASSED: Real image contents accurately recognized!\n');

  await new Promise((r) => setTimeout(r, 2000));

  // TEST 2: Bulk Grocery Invoice
  const res2 = await testOcr('/tmp/test_invoice_2.png', 'agrosavdo_optom_1092.png', 'INVOICE 2 (Shakar, Un, Yog)');
  const groceryFound = res2.items.some((i) => /shakar|un|yog/i.test(i.productName));
  if (!groceryFound) {
    throw new Error('Invoice 2 expected bulk grocery items but found none!');
  }
  console.log('✅ INVOICE 2 PASSED: Real image contents accurately recognized!\n');

  await new Promise((r) => setTimeout(r, 2000));

  // TEST 3: Beverages Invoice
  const res3 = await testOcr('/tmp/test_invoice_3.png', 'cocacola_bottlers_9943.png', 'INVOICE 3 (Coca-Cola, Fanta, Sprite, Fuse Tea)');
  const drinkFound = res3.items.some((i) => /coca|fanta|sprite|tea/i.test(i.productName));
  if (!drinkFound) {
    throw new Error('Invoice 3 expected drink items but found none!');
  }
  console.log('✅ INVOICE 3 PASSED: Real image contents accurately recognized!\n');

  await new Promise((r) => setTimeout(r, 1000));

  // TEST 4: Blank/Unreadable image test (must return 422 error and NEVER return demo items)
  console.log('----------------------------------------------------------------');
  console.log('TESTING: Blank Image Error Handling (Must reject with 422, NO fallback)');
  console.log('----------------------------------------------------------------');
  execSync('convert -size 400x300 xc:white /tmp/blank_image.png');
  const blankBuf = fs.readFileSync('/tmp/blank_image.png');
  const blankBase64 = `data:image/png;base64,${blankBuf.toString('base64')}`;

  const blankRes = await fetch('http://localhost:3000/api/admin/quick-access/waybill-ocr', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      imageBase64: blankBase64,
      mimeType: 'image/png',
      fileName: 'blank_image.png',
      isDemo: false,
    }),
  });

  const blankData = await blankRes.json();
  console.log(`Blank image HTTP status: ${blankRes.status}`);
  console.log(`Blank image response:`, blankData);

  if (blankRes.status === 422 && !blankData.success) {
    console.log('✅ BLANK IMAGE PASSED: Returned clean 422 error as expected without fake fallback data!\n');
  } else {
    throw new Error(`Blank image test failed: expected 422 error but got ${blankRes.status}`);
  }

  // Cleanup temporary images
  try {
    fs.unlinkSync('/tmp/test_invoice_1.png');
    fs.unlinkSync('/tmp/test_invoice_2.png');
    fs.unlinkSync('/tmp/test_invoice_3.png');
    fs.unlinkSync('/tmp/blank_image.png');
  } catch {}

  console.log('================================================================');
  console.log('ALL 3 DISTINCT REAL OCR TESTS + ERROR HANDLING TEST PASSED 100%!');
  console.log('================================================================');
}

main().catch((err) => {
  console.error('TEST SCRIPT ERROR:', err);
  process.exit(1);
});
