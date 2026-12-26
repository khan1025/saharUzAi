import fs from 'fs';

async function importBatch9Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — BATCH 9: YANGI 10 TA NAKLADNOYNI BAZAGA KIRITISH');
  console.log('Rasmlar: IMG_5288 dan IMG_5279 gacha');
  console.log('================================================================\n');

  // 1. Super Admin tizimiga kirish
  const adminTgId = process.env.SUPER_ADMIN_TELEGRAM_ID || '74829104';
  const loginRes = await fetch('http://localhost:3000/api/auth/super-admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', telegramId: adminTgId, password: '7777' }),
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Super Admin tizimiga kirish muvaffaqiyatsiz: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  console.log('✅ Super Admin tasdiqlandi. Token olindi.\n');

  const invoices = [
    // 1. IMG_5288.jpeg — OOO IMKON PLYUS (Muzqaymoqlar № НФНФ-043060)
    {
      label: '1. IMG_5288.jpeg — OOO IMKON PLYUS (Muzqaymoqlar № НФНФ-043060)',
      supplier: 'OOO "IMKON PLYUS"',
      supplierInn: '202130623',
      invoiceNumber: 'НФНФ-043060',
      arrivalDate: '2026-10-03',
      branch: 'XUMO MARKET (Institut Yotoqxona Oldi)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Frustick Muzqaymoq Kivi (Meva muzli)',
          nameUz: 'Frustick Muzqaymoq Kivi (Meva muzli)',
          nameRu: 'Мороженое сливочное Frustick киви фруктовый лед',
          barcode: '478004306001',
          sku: 'FRUSTICK-KIWI',
          category: 'cat-shirinliklar',
          quantity: 56,
          paidQuantity: 56,
          unit: 'dona',
          costPrice: 2330,
          salePrice: 3500,
          totalPurchaseAmount: 130480,
          expiryDate: '2027-04-03',
          description: 'OOO IMKON PLYUS Frustick kivi meva muzli qaymoqli muzqaymoq'
        },
        {
          productName: 'DODA Muzqaymoq Malinali Jem 450g',
          nameUz: 'DODA Muzqaymoq Malinali Jem 450g',
          nameRu: 'Мороженое DODA с наполнителем малиновый джем 450 гр',
          barcode: '478004306002',
          sku: 'DODA-MALINA-450',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 19300,
          salePrice: 25000,
          totalPurchaseAmount: 57900,
          expiryDate: '2027-04-03'
        },
        {
          productName: 'Grand Muzqaymoq Plombir Vafli Konusda Vanilli',
          nameUz: 'Grand Muzqaymoq Plombir Vafli Konusda Vanilli',
          nameRu: 'Мороженое пломбир Grand со вкусом ванили в конусе',
          barcode: '478004306003',
          sku: 'GRAND-PLOMBIR-KONUS',
          category: 'cat-shirinliklar',
          quantity: 20,
          paidQuantity: 20,
          unit: 'dona',
          costPrice: 5100,
          salePrice: 7000,
          totalPurchaseAmount: 102000,
          expiryDate: '2027-04-03'
        },
        {
          productName: 'DODA Qaymoqli Muzqaymoq Qulupnay Jemli',
          nameUz: 'DODA Qaymoqli Muzqaymoq Qulupnay Jemli',
          nameRu: 'Мороженое сливочное DODA ваниль с клубничным джемом',
          barcode: '478004306004',
          sku: 'DODA-QULUPNAY-VANIL',
          category: 'cat-shirinliklar',
          quantity: 20,
          paidQuantity: 20,
          unit: 'dona',
          costPrice: 6500,
          salePrice: 8500,
          totalPurchaseAmount: 130000,
          expiryDate: '2027-04-03'
        },
        {
          productName: 'DODA Muzqaymoq Olchali Jem 450g',
          nameUz: 'DODA Muzqaymoq Olchali Jem 450g',
          nameRu: 'Мороженое DODA с наполнителем вишневый джем 450 гр',
          barcode: '478004306005',
          sku: 'DODA-OLCHA-450',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 19300,
          salePrice: 25000,
          totalPurchaseAmount: 57900,
          expiryDate: '2027-04-03'
        }
      ]
    },

    // 2. IMG_5287.jpeg — Foreyer Space MCHJ (MacCoffee 3in1 № 26054)
    {
      label: '2. IMG_5287.jpeg — Foreyer Space MCHJ (MacCoffee 3in1 № 26054)',
      supplier: 'Foreyer Space MCHJ',
      supplierInn: '394372',
      invoiceNumber: 'FS-26054',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'MacCoffee 3in1 Kofe (20g x 100 dona blok)',
          nameUz: 'MacCoffee 3in1 Kofe (20g x 100 dona blok)',
          nameRu: 'MacCoffee 3in1 (20г x 100шт)',
          barcode: '8887010100100',
          sku: 'MACCOFFEE-3IN1-100',
          category: 'cat-ichimliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'blok',
          costPrice: 165000,
          salePrice: 195000,
          totalPurchaseAmount: 330000,
          expiryDate: '2028-10-01',
          description: 'MacCoffee 3in1 20g 100 talik qutida (TP-2 Tolboboyev Otabek)'
        }
      ]
    },

    // 3. IMG_5286.jpeg — GOODNESS BUSINESS TRADE (All Ways & Free Style gigiyena № 237637)
    {
      label: '3. IMG_5286.jpeg — GOODNESS BUSINESS TRADE (All Ways & Free Style № 237637)',
      supplier: 'GOODNESS BUSINESS TRADE (Chirchiq 1)',
      supplierInn: '307892110',
      invoiceNumber: 'GBT-237637',
      arrivalDate: '2026-10-02',
      branch: 'XUMO MARKET (Chirchiq 2)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'All Ways EVERY DAY Roza Xushbo‘y Gigiyenik Taglik 20 talik',
          nameUz: 'All Ways EVERY DAY Roza Xushbo‘y Gigiyenik Taglik 20 talik',
          nameRu: 'All Ways EVERY DAY запах с ароматом Розы 20 шт',
          barcode: '478002376301',
          sku: 'ALLWAYS-ROZA-20',
          category: 'cat-xojalik',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 9000,
          salePrice: 12000,
          totalPurchaseAmount: 27000,
          expiryDate: '2029-10-01'
        },
        {
          productName: 'All Ways EVERY DAY Yengil Xushbo‘y Gigiyenik Taglik 20 talik',
          nameUz: 'All Ways EVERY DAY Yengil Xushbo‘y Gigiyenik Taglik 20 talik',
          nameRu: 'All Ways EVERY DAY Лёгкий запах 20 шт',
          barcode: '478002376302',
          sku: 'ALLWAYS-LIGHT-20',
          category: 'cat-xojalik',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 9000,
          salePrice: 12000,
          totalPurchaseAmount: 27000,
          expiryDate: '2029-10-01'
        },
        {
          productName: 'All Ways Sensitive Super Gigiyenik Taglik 10 talik',
          nameUz: 'All Ways Sensitive Super Gigiyenik Taglik 10 talik',
          nameRu: 'All ways Sensetive (super) 10 шт',
          barcode: '478002376303',
          sku: 'ALLWAYS-SUPER-10',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 10350,
          salePrice: 14000,
          totalPurchaseAmount: 51750,
          expiryDate: '2029-10-01'
        },
        {
          productName: 'All Ways Sensitive Ultra Absorb Taglik 8 talik',
          nameUz: 'All Ways Sensitive Ultra Absorb Taglik 8 talik',
          nameRu: 'All ways Sensetive (Ultra absorb) 8 шт',
          barcode: '478002376304',
          sku: 'ALLWAYS-ULTRA-8',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 7675,
          salePrice: 10500,
          totalPurchaseAmount: 38375,
          expiryDate: '2029-10-01'
        },
        {
          productName: 'Free Style Atirgul Gigiyenik Taglik 10 talik',
          nameUz: 'Free Style Atirgul Gigiyenik Taglik 10 talik',
          nameRu: 'Free Style Atirgul 10 шт',
          barcode: '478002376305',
          sku: 'FREESTYLE-ATIRGUL-10',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 8375,
          salePrice: 11500,
          totalPurchaseAmount: 41875,
          expiryDate: '2029-10-01'
        },
        {
          productName: 'Free Style Atirgul Classic Super Taglik 10 talik (Ko‘k)',
          nameUz: 'Free Style Atirgul Classic Super Taglik 10 talik (Ko‘k)',
          nameRu: 'Free Style Atirgul Classic Super 10 шт. кук',
          barcode: '478002376306',
          sku: 'FREESTYLE-CLASSIC-10',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9300,
          salePrice: 12500,
          totalPurchaseAmount: 46500,
          expiryDate: '2029-10-01'
        }
      ]
    },

    // 4. IMG_5285.jpeg — Miray Waffle Cake (№ OC21337)
    {
      label: '4. IMG_5285.jpeg — Miray Waffle Cake (№ OC21337, 05.10.2026)',
      supplier: 'Miray Waffle / Dostavka Chirchiq',
      supplierInn: '308971205',
      invoiceNumber: 'OC21337',
      arrivalDate: '2026-10-05',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Biskvit WAFFLE CAKE MIRAY 1.8 kg (40 dona qutida)',
          nameUz: 'Biskvit WAFFLE CAKE MIRAY 1.8 kg (40 dona qutida)',
          nameRu: 'Бисквит WAFFLE CAKE MIRAY 1,8 кг (40 шт)',
          barcode: '4780099213371',
          sku: 'MIRAY-WAFFLE-CAKE-18',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'karobka',
          costPrice: 95000,
          salePrice: 120000,
          totalPurchaseAmount: 190000,
          expiryDate: '2027-04-05'
        }
      ]
    },

    // 5. IMG_5284.jpeg — Mars / Wrigley Distribution (№ УТММ-711716)
    {
      label: '5. IMG_5284.jpeg — Mars / Wrigley Distribution (№ УТММ-711716, 06.10.2026)',
      supplier: 'Mars / Wrigley Distribution (MW Arsen Aliyev)',
      supplierInn: '32510995630065',
      invoiceNumber: 'UTMM-711716',
      arrivalDate: '2026-10-06',
      branch: 'XUMO MARKET 2 (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Orbit White Bubblemint Saqich (KZ) 20x30x13.6g',
          nameUz: 'Orbit White Bubblemint Saqich (KZ) 20x30x13.6g',
          nameRu: 'Orbit White Bubblemint (KZ) 20*30*13,6г',
          barcode: '4009900392751',
          sku: 'ORBIT-WHITE-BUBBLEMINT',
          category: 'cat-shirinliklar',
          quantity: 30,
          paidQuantity: 30,
          unit: 'dona',
          costPrice: 3100,
          salePrice: 4500,
          totalPurchaseAmount: 93000,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Orbit Sershira Tarvuz (Sochniy Arbuz) Saqich 20x30x13.6g',
          nameUz: 'Orbit Sershira Tarvuz (Sochniy Arbuz) Saqich 20x30x13.6g',
          nameRu: 'Orbit Сочный Арбуз (KZ) 20*30*13,6г',
          barcode: '4009900392768',
          sku: 'ORBIT-SOCHNIY-ARBUZ',
          category: 'cat-shirinliklar',
          quantity: 30,
          paidQuantity: 30,
          unit: 'dona',
          costPrice: 3100,
          salePrice: 4500,
          totalPurchaseAmount: 93000,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Skittles Mevali Draje (EU) 14x38g',
          nameUz: 'Skittles Mevali Draje (EU) 14x38g',
          nameRu: 'Skittles Фрукты (EU) 14*38г',
          barcode: '4009900392812',
          sku: 'SKITTLES-FRUKTI-38',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 5840,
          salePrice: 8000,
          totalPurchaseAmount: 11680,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Skittles Nordon Draje (Kislomiks EU) 14x38g',
          nameUz: 'Skittles Nordon Draje (Kislomiks EU) 14x38g',
          nameRu: 'Skittles Кисломикс (EU) 14*38г',
          barcode: '4009900392829',
          sku: 'SKITTLES-KISLOMIKS-38',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 5840,
          salePrice: 8000,
          totalPurchaseAmount: 11680,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Skittles O‘rmon Mevalari Draje (EU) 14x38g',
          nameUz: 'Skittles O‘rmon Mevalari Draje (EU) 14x38g',
          nameRu: 'Skittles Лесные Ягоды (EU) 14*38г',
          barcode: '4009900392836',
          sku: 'SKITTLES-BERRY-38',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 5840,
          salePrice: 8000,
          totalPurchaseAmount: 5840,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Bounty Standart Shokolad Batoni (KZ) 55g',
          nameUz: 'Bounty Standart Shokolad Batoni (KZ) 55g',
          nameRu: 'Bounty Стандарт (KZ) 6*32*55г',
          barcode: '4009900392867',
          sku: 'BOUNTY-STD-55',
          category: 'cat-shirinliklar',
          quantity: 10,
          paidQuantity: 10,
          unit: 'dona',
          costPrice: 7500,
          salePrice: 10000,
          totalPurchaseAmount: 75000,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'M&M‘s Yong‘oqli Draje (Araxis KZ) 45g',
          nameUz: 'M&M‘s Yong‘oqli Draje (Araxis KZ) 45g',
          nameRu: 'M&M\'s арахис (KZ) 5*32*45г',
          barcode: '4009900392874',
          sku: 'MMS-ARAXIS-45',
          category: 'cat-shirinliklar',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9190,
          salePrice: 12000,
          totalPurchaseAmount: 45950,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'M&M‘s Sutli Shokolad Draje (KZ) 45g',
          nameUz: 'M&M‘s Sutli Shokolad Draje (KZ) 45g',
          nameRu: 'M&M\'s мол. шок. (KZ) 6*32*45г',
          barcode: '4009900392881',
          sku: 'MMS-MILK-45',
          category: 'cat-shirinliklar',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9190,
          salePrice: 12000,
          totalPurchaseAmount: 45950,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Mars Standart Shokolad Batoni (KZ) 50g',
          nameUz: 'Mars Standart Shokolad Batoni (KZ) 50g',
          nameRu: 'Mars Стандарт (KZ) 8*36*50г',
          barcode: '4009900392898',
          sku: 'MARS-STD-50',
          category: 'cat-shirinliklar',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 7500,
          salePrice: 10000,
          totalPurchaseAmount: 37500,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Milky Way Standart Shokolad (KZ) 26g',
          nameUz: 'Milky Way Standart Shokolad (KZ) 26g',
          nameRu: 'Milky Way Стандарт (KZ) 6*36*26г',
          barcode: '4009900392904',
          sku: 'MILKYWAY-STD-26',
          category: 'cat-shirinliklar',
          quantity: 10,
          paidQuantity: 10,
          unit: 'dona',
          costPrice: 4590,
          salePrice: 6000,
          totalPurchaseAmount: 45900,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Snickers Super Shokolad Batoni (KZ) 80g',
          nameUz: 'Snickers Super Shokolad Batoni (KZ) 80g',
          nameRu: 'Snickers Super (KZ) 4*32*80г',
          barcode: '4009900392911',
          sku: 'SNICKERS-SUPER-80',
          category: 'cat-shirinliklar',
          quantity: 33,
          paidQuantity: 32,
          bonusQuantity: 1,
          unit: 'dona',
          costPrice: 10000,
          salePrice: 13000,
          totalPurchaseAmount: 320000,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Snickers Standart Shokolad Batoni (KZ) 50.5g',
          nameUz: 'Snickers Standart Shokolad Batoni (KZ) 50.5g',
          nameRu: 'Snickers Стандарт (KZ) 6*48*50.5г',
          barcode: '4009900392928',
          sku: 'SNICKERS-STD-505',
          category: 'cat-shirinliklar',
          quantity: 50,
          paidQuantity: 48,
          bonusQuantity: 2,
          unit: 'dona',
          costPrice: 6700,
          salePrice: 9000,
          totalPurchaseAmount: 321600,
          expiryDate: '2027-10-06'
        }
      ]
    },

    // 6. IMG_5283.jpeg — Frito-Lay / Lay‘s Chips (№ УТММ-708153)
    {
      label: '6. IMG_5283.jpeg — Frito-Lay / Lay‘s Chips (№ УТММ-708153, 06.10.2026)',
      supplier: 'Frito-Lay / PepsiCo (Chirchiq 4)',
      supplierInn: '307021206',
      invoiceNumber: 'UTMM-708153',
      arrivalDate: '2026-10-06',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Lay‘s Yashil Piyoz Chipsi 50g',
          nameUz: 'Lay‘s Yashil Piyoz Chipsi 50g',
          nameRu: 'Lay\'s - Зелёный лук 32*50гр',
          barcode: '4600648110501',
          sku: 'LAYS-LUK-50',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 8350,
          salePrice: 11000,
          totalPurchaseAmount: 25050,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Qisqichbaqa (Krab) Chipsi 50g',
          nameUz: 'Lay‘s Qisqichbaqa (Krab) Chipsi 50g',
          nameRu: 'Lay\'s - Краб 32*50гр',
          barcode: '4600648110502',
          sku: 'LAYS-KRAB-50',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 8350,
          salePrice: 11000,
          totalPurchaseAmount: 25050,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Yashil Piyoz Chipsi 70g',
          nameUz: 'Lay‘s Yashil Piyoz Chipsi 70g',
          nameRu: 'Lay\'s - Зелёный лук 25*70гр',
          barcode: '4600648110701',
          sku: 'LAYS-LUK-70',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 12500,
          salePrice: 16000,
          totalPurchaseAmount: 37500,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Smetana va Ko‘katlar Chipsi 70g',
          nameUz: 'Lay‘s Smetana va Ko‘katlar Chipsi 70g',
          nameRu: 'Lay\'s - Сметана зелень 25*70гр',
          barcode: '4600648110702',
          sku: 'LAYS-SMETANA-70',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 12500,
          salePrice: 16000,
          totalPurchaseAmount: 37500,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Shashlik Chipsi 140g',
          nameUz: 'Lay‘s Shashlik Chipsi 140g',
          nameRu: 'Lay\'s - Шашлык 19*140гр',
          barcode: '4600648111401',
          sku: 'LAYS-SHASHLIK-140',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 20850,
          salePrice: 26000,
          totalPurchaseAmount: 41700,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Smetana va Ko‘katlar Chipsi 140g',
          nameUz: 'Lay‘s Smetana va Ko‘katlar Chipsi 140g',
          nameRu: 'Lay\'s - Сметана зелень 19*140гр',
          barcode: '4600648111402',
          sku: 'LAYS-SMETANA-140',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 20850,
          salePrice: 26000,
          totalPurchaseAmount: 41700,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Smetana va Ko‘katlar Chipsi 225g',
          nameUz: 'Lay‘s Smetana va Ko‘katlar Chipsi 225g',
          nameRu: 'Lay\'s - Сметана зелень 14*225гр',
          barcode: '4600648112251',
          sku: 'LAYS-SMETANA-225',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 29200,
          salePrice: 36000,
          totalPurchaseAmount: 29200,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Smetana va Piyoz Chipsi 225g',
          nameUz: 'Lay‘s Smetana va Piyoz Chipsi 225g',
          nameRu: 'Lay\'s - Сметана лук 14*225гр',
          barcode: '4600648112252',
          sku: 'LAYS-SMETLUK-225',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 29200,
          salePrice: 36000,
          totalPurchaseAmount: 29200,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lay‘s Pishloq (Syr) Chipsi 225g',
          nameUz: 'Lay‘s Pishloq (Syr) Chipsi 225g',
          nameRu: 'Lay\'s - Сыр 14*225гр',
          barcode: '4600648112253',
          sku: 'LAYS-SYR-225',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 29200,
          salePrice: 36000,
          totalPurchaseAmount: 29200,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'XrusTeam Smetana Qarsildoq Non 60g',
          nameUz: 'XrusTeam Smetana Qarsildoq Non 60g',
          nameRu: 'ХрусTeam - Сметана 24*60гр',
          barcode: '4600648110601',
          sku: 'XRUSTEAM-SMETANA-60',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 4200,
          salePrice: 6000,
          totalPurchaseAmount: 12600,
          expiryDate: '2027-04-06'
        }
      ]
    },

    // 7. IMG_5282.jpeg — Oren O‘simlik Yog‘i & SIM-Kartalar (№ OREN-061026)
    {
      label: '7. IMG_5282.jpeg — Oren O‘simlik Yog‘i & SIM-Kartalar (06.10.2026)',
      supplier: 'Oren / Yog‘ va Aloqa Distribyutsiyasi (Shukurova Rayhon)',
      supplierInn: '308941019',
      invoiceNumber: 'OREN-061026',
      arrivalDate: '2026-10-06',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Oren O‘simlik Yog‘i 1L (15 talik blok)',
          nameUz: 'Oren O‘simlik Yog‘i 1L (15 talik blok)',
          nameRu: 'Масло подсол. Oren 1 л. (15 шт.)',
          barcode: '4780099061026',
          sku: 'OREN-OIL-1L-BLOK',
          category: 'cat-kundalik',
          quantity: 4,
          paidQuantity: 4,
          unit: 'blok',
          costPrice: 297000,
          salePrice: 345000,
          totalPurchaseAmount: 1188000,
          expiryDate: '2028-04-06',
          description: 'Oren 1L tozalangan pista yog‘i (har bir blokda 15 shisha, litri 19,800 so‘m)'
        },
        {
          productName: 'SIM-KARTA BEELINE',
          nameUz: 'SIM-KARTA BEELINE',
          nameRu: 'SIM-KARTA (BEELINE)',
          barcode: '4780099061027',
          sku: 'SIM-BEELINE',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          bonusQuantity: 0,
          unit: 'dona',
          costPrice: 0,
          salePrice: 5000,
          totalPurchaseAmount: 0,
          expiryDate: '2029-01-01',
          isBonus: false
        },
        {
          productName: 'SIM-KARTA OQ',
          nameUz: 'SIM-KARTA OQ',
          nameRu: 'SIM-KARTA (OQ)',
          barcode: '4780099061028',
          sku: 'SIM-OQ',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          bonusQuantity: 0,
          unit: 'dona',
          costPrice: 0,
          salePrice: 5000,
          totalPurchaseAmount: 0,
          expiryDate: '2029-01-01',
          isBonus: false
        },
        {
          productName: 'SIM-KARTA UCELL',
          nameUz: 'SIM-KARTA UCELL',
          nameRu: 'SIM-KARTA (UCELL)',
          barcode: '4780099061029',
          sku: 'SIM-UCELL',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          bonusQuantity: 0,
          unit: 'dona',
          costPrice: 0,
          salePrice: 5000,
          totalPurchaseAmount: 0,
          expiryDate: '2029-01-01',
          isBonus: false
        },
        {
          productName: 'SIM-KARTA UZTELECOM',
          nameUz: 'SIM-KARTA UZTELECOM',
          nameRu: 'SIM-KARTA (UZTELECOM)',
          barcode: '4780099061030',
          sku: 'SIM-UZTELECOM',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          bonusQuantity: 0,
          unit: 'dona',
          costPrice: 0,
          salePrice: 5000,
          totalPurchaseAmount: 0,
          expiryDate: '2029-01-01',
          isBonus: false
        }
      ]
    },

    // 8. IMG_5281.jpeg — CHIRCHIQ PERFECT TRADE / KREMBER (№ CPT-081026)
    {
      label: '8. IMG_5281.jpeg — CHIRCHIQ PERFECT TRADE / KREMBER (08.10.2026)',
      supplier: 'CHIRCHIQ PERFECT TRADE MCHJ (KREMBER)',
      supplierInn: '308912340',
      invoiceNumber: 'CPT-081026',
      arrivalDate: '2026-10-08',
      branch: 'XUMO MARKET (Yotoqxona To‘g‘risida)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Well Nut 150g Korobka (36 dona)',
          nameUz: 'Well Nut 150g Korobka (36 dona)',
          nameRu: 'Well Nut 150 гр. кор по 36 шт',
          barcode: '478009908101',
          sku: 'WELLNUT-150G-36',
          category: 'cat-shirinliklar',
          quantity: 6,
          paidQuantity: 6,
          unit: 'dona',
          costPrice: 11400,
          salePrice: 15000,
          totalPurchaseAmount: 68400,
          expiryDate: '2027-10-08'
        },
        {
          productName: 'Well Nut 250g Korobka (24 dona)',
          nameUz: 'Well Nut 250g Korobka (24 dona)',
          nameRu: 'Well Nut 250 гр. кор по 24 шт',
          barcode: '478009908102',
          sku: 'WELLNUT-250G-24',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 17200,
          salePrice: 22000,
          totalPurchaseAmount: 34400,
          expiryDate: '2027-10-08'
        },
        {
          productName: 'BRUNI Mini Kakao 190g (18 talik korobka x 2)',
          nameUz: 'BRUNI Mini Kakao 190g (18 talik korobka x 2)',
          nameRu: 'BRUNI Mini Какао 190 гр по 18 шт',
          barcode: '478009908103',
          sku: 'BRUNI-MINI-KAKAO-190-2',
          category: 'cat-shirinliklar',
          quantity: 36,
          paidQuantity: 36,
          unit: 'dona',
          costPrice: 10000,
          salePrice: 13000,
          totalPurchaseAmount: 360000,
          expiryDate: '2027-10-08'
        },
        {
          productName: 'BIS KVI Kakao Mini Rulet Olchali Jele 35g (36 talik korobka)',
          nameUz: 'BIS KVI Kakao Mini Rulet Olchali Jele 35g (36 talik korobka)',
          nameRu: 'BIS KVI Какао Мини рулет с вишневым желе 35 гр, 36 шт',
          barcode: '478009908104',
          sku: 'BISKVI-MINI-RULET-35-OLCHA',
          category: 'cat-shirinliklar',
          quantity: 36,
          paidQuantity: 36,
          unit: 'dona',
          costPrice: 1500,
          salePrice: 2200,
          totalPurchaseAmount: 54000,
          expiryDate: '2027-10-08'
        }
      ]
    },

    // 9. IMG_5280.jpeg — Andalus Halol Go‘sht Mahsulotlari (№ ANDALUS-071026)
    {
      label: '9. IMG_5280.jpeg — Andalus Halol Go‘sht Mahsulotlari (07.10.2026)',
      supplier: 'Andalus / Halol Go‘sht Mahsulotlari (Abduqodirov Ilhom)',
      supplierInn: '308955219',
      invoiceNumber: 'ANDALUS-071026',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Andalus Barskaya Shodlik Yari Dudlangan Kolbasa 0.4kg',
          nameUz: 'Andalus Barskaya Shodlik Yari Dudlangan Kolbasa 0.4kg',
          nameRu: 'Андалус п/к Барская Шодлик в/у 0,4',
          barcode: '478009907101',
          sku: 'ANDALUS-BARSKAYA-04',
          category: 'cat-kundalik',
          quantity: 1.9,
          paidQuantity: 1.9,
          unit: 'kg',
          costPrice: 74586,
          salePrice: 95000,
          totalPurchaseAmount: 141714,
          expiryDate: '2026-11-20'
        },
        {
          productName: 'Andalus Moskovskaya AT Kolbasa 0.73kg',
          nameUz: 'Andalus Moskovskaya AT Kolbasa 0.73kg',
          nameRu: 'Андалус п/к Московская АТ 0,73',
          barcode: '478009907102',
          sku: 'ANDALUS-MOSKOVSKAYA-073',
          category: 'cat-kundalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 15215,
          salePrice: 20000,
          totalPurchaseAmount: 76073,
          expiryDate: '2026-11-20'
        },
        {
          productName: 'Andalus Chimkentskaya Shodlik Kolbasa 0.2kg',
          nameUz: 'Andalus Chimkentskaya Shodlik Kolbasa 0.2kg',
          nameRu: 'Андалус п/к Чимкентская Шодлик в/у 0,2',
          barcode: '478009907103',
          sku: 'ANDALUS-CHIMKENT-02',
          category: 'cat-kundalik',
          quantity: 1.3,
          paidQuantity: 1.3,
          unit: 'kg',
          costPrice: 96272,
          salePrice: 115000,
          totalPurchaseAmount: 125153,
          expiryDate: '2026-11-20'
        },
        {
          productName: 'Andalus Krakovskaya Sara Dudlangan Kolbasa 2kg Gazda',
          nameUz: 'Andalus Krakovskaya Sara Dudlangan Kolbasa 2kg Gazda',
          nameRu: 'Андалус п/к Краковская Сара 2кг в газе',
          barcode: '478009907104',
          sku: 'ANDALUS-KRAKOVSKAYA-2KG',
          category: 'cat-kundalik',
          quantity: 3.9,
          paidQuantity: 3.9,
          unit: 'kg',
          costPrice: 41272,
          salePrice: 52000,
          totalPurchaseAmount: 160960,
          expiryDate: '2026-11-20'
        },
        {
          productName: 'Andalus Servelat Sara Kolbasa 2kg Gazda',
          nameUz: 'Andalus Servelat Sara Kolbasa 2kg Gazda',
          nameRu: 'Андалус Сервелат Сара 2кг в газе',
          barcode: '478009907105',
          sku: 'ANDALUS-SERVELAT-2KG',
          category: 'cat-kundalik',
          quantity: 3.9,
          paidQuantity: 3.9,
          unit: 'kg',
          costPrice: 29292,
          salePrice: 38000,
          totalPurchaseAmount: 114240,
          expiryDate: '2026-11-20'
        }
      ]
    },

    // 10. IMG_5279.jpeg — Chirchiq Mayonez (№ d0_60068)
    {
      label: '10. IMG_5279.jpeg — Chirchiq Mayonez (№ d0_60068, 07.10.2026)',
      supplier: 'Chirchiq Mayonez Distribyutsiya (Dildora)',
      supplierInn: '308933211',
      invoiceNumber: 'd0_60068',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Pedagogika Inst)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Mayonez Uyda Tayyorlangan Bedana Tuxumli (Perepeliniy) 67% 190g',
          nameUz: 'Mayonez Uyda Tayyorlangan Bedana Tuxumli (Perepeliniy) 67% 190g',
          nameRu: 'Майонез Домашний перепелиный 67% - 190 гр',
          barcode: '4780099600681',
          sku: 'MAYONEZ-PEREPEL-190',
          category: 'cat-kundalik',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 5700,
          salePrice: 7500,
          totalPurchaseAmount: 17100,
          expiryDate: '2027-02-07'
        }
      ]
    }
  ];

  let totalItemsCount = 0;
  let totalCostAmount = 0;

  for (let idx = 0; idx < invoices.length; idx++) {
    const inv = invoices[idx];
    console.log(`[${idx + 1}/${invoices.length}] Kiritilmoqda: ${inv.label}`);
    console.log(`Ta’minotchi: ${inv.supplier} | Hujjat №: ${inv.invoiceNumber} | Sana: ${inv.arrivalDate}`);
    console.log(`Tovarlar soni: ${inv.items.length}`);

    const payload = {
      type: 'waybill_ocr',
      arrivalDate: inv.arrivalDate,
      branch: inv.branch || 'Bosh do‘kon',
      supplier: inv.supplier,
      supplierInn: inv.supplierInn,
      invoiceNumber: inv.invoiceNumber,
      items: inv.items.map((it) => ({
        ...it,
        isNewProduct: true,
      })),
      paymentStatus: inv.paymentStatus || 'PAID',
      paidAmount: inv.items.reduce((s, it) => s + (it.totalPurchaseAmount || (it.quantity * it.costPrice)), 0),
      paymentMethod: inv.paymentMethod || 'TODAY_CASH',
      idempotencyKey: `user-real-batch9-${inv.invoiceNumber}-${inv.arrivalDate}`,
    };

    const res = await fetch('http://localhost:3000/api/admin/quick-access/inbound', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      if (res.status === 409) {
        console.log(`ℹ️ Ushbu nakladnoy allaqachon mavjud: ${data.error}`);
      } else {
        console.error(`❌ Xatolik yuz berdi:`, data);
        throw new Error(`Kirim xatosi: ${inv.label} - ${data.error}`);
      }
    } else {
      console.log(`✅ Qabul qilindi! Kirim hujjati №: ${data.receipt?.receiptNumber}`);
      console.log(`   Yaratilgan partiyalar: ${data.batches?.length || 0}`);
      console.log(`   Yangilangan tovarlar: ${data.updatedProducts?.length || 0}`);
      console.log(`   Jami summa: ${(data.receipt?.totalCostAmount || 0).toLocaleString()} so‘m\n`);

      totalItemsCount += data.receipt?.totalItemsCount || 0;
      totalCostAmount += data.receipt?.totalCostAmount || 0;
    }
  }

  console.log('================================================================');
  console.log('BARCHA 10 TA NAKLADNOY (BATCH 9) BAZAGA 100% TO‘LIQ KIRITILDI!');
  console.log(`Umumiy qabul qilingan tovarlar: ${totalItemsCount} birlik`);
  console.log(`Umumiy tovar kirimi summasi: ${totalCostAmount.toLocaleString()} so‘m`);
  console.log('================================================================');
}

importBatch9Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
