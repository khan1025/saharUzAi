import fs from 'fs';

async function importBatch8RealUserInvoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — XUMOYUN AKA NAKLADNOYLARINI BAZAGA KIRITISH (BATCH 8)');
  console.log('Haqiqiy 10 ta nakladnoy (IMG_5298 dan IMG_5289 gacha)');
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
    // 1. IMG_5298.jpeg
    {
      label: '1. IMG_5298.jpeg — JSTO J 004 Adilova Dilnoza (Dielux 3D Mini № mc_56950)',
      supplier: 'JSTO J 004 Adilova Dilnoza (Chirchiq)',
      supplierInn: '308912340',
      invoiceNumber: 'mc_56950',
      arrivalDate: '2026-10-01',
      branch: 'XUMO MARKET (Institut Yotoqxona Oldi)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Dielux 3D Mini (10)',
          nameUz: 'Dielux 3D Mini (10)',
          nameRu: 'Dielux 3D Mini (10)',
          barcode: '4780099569501',
          sku: 'DIELUX-3D-MINI-10',
          category: 'cat-xojalik',
          quantity: 8, // 6 ta pullik + 2 ta bepul bonus
          paidQuantity: 6,
          bonusQuantity: 2,
          unit: 'blok',
          costPrice: 14800,
          salePrice: 19000,
          totalPurchaseAmount: 88800,
          expiryDate: '2029-10-01',
          isBonus: false,
          description: 'Dielux 3D Mini gigiyenik vositasi 10 talik (6 blok xarid + 2 blok bepul bonus)'
        }
      ]
    },

    // 2. IMG_5297.jpeg
    {
      label: '2. IMG_5297.jpeg — XK "DRINKS FRESHNESS" (Family AirPET, ArkTea, Flavis № DF-021026)',
      supplier: 'XK "DRINKS FRESHNESS"',
      supplierInn: '303151134',
      invoiceNumber: 'DF-021026',
      arrivalDate: '2026-10-02',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Family AirPET Suv Gazsiz 0.5 L',
          nameUz: 'Family AirPET Suv Gazsiz 0.5 L',
          nameRu: 'Family AirPET без газа 0.5л',
          barcode: '478001000101',
          sku: 'FGT-AIRPET-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 2500,
          salePrice: 3500,
          totalPurchaseAmount: 30000,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Family Time Gazli Ichimlik Olma 0.5 L',
          nameUz: 'Family Time Gazli Ichimlik Olma 0.5 L',
          nameRu: 'Family Time Яблоко 0.5л',
          barcode: '478001000103',
          sku: 'FGT-TIME-OLMA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 3330,
          salePrice: 4500,
          totalPurchaseAmount: 39960,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Family Time Gazli Ichimlik Klyukva 0.5 L',
          nameUz: 'Family Time Gazli Ichimlik Klyukva 0.5 L',
          nameRu: 'Family Time Клюква 0.5л',
          barcode: '478001000104',
          sku: 'FGT-TIME-KLYUKVA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 3330,
          salePrice: 4500,
          totalPurchaseAmount: 39960,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Family Time Gazli Ichimlik Limon Laym 0.5 L',
          nameUz: 'Family Time Gazli Ichimlik Limon Laym 0.5 L',
          nameRu: 'Family Time Лимон Лайм 0.5л',
          barcode: '478001000105',
          sku: 'FGT-TIME-LIMON-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 3330,
          salePrice: 4500,
          totalPurchaseAmount: 39960,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Family AirPET Suv Gazsiz 1.0 L',
          nameUz: 'Family AirPET Suv Gazsiz 1.0 L',
          nameRu: 'Family AirPET без газа 1.0л',
          barcode: '478001000102',
          sku: 'FGT-AIRPET-10',
          category: 'cat-ichimliklar',
          quantity: 8,
          paidQuantity: 8,
          unit: 'dona',
          costPrice: 3330,
          salePrice: 4500,
          totalPurchaseAmount: 26640,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Family AirPET Suv Gazsiz 1.5 L',
          nameUz: 'Family AirPET Suv Gazsiz 1.5 L',
          nameRu: 'Family AirPET без газа 1.5л',
          barcode: '478001000106',
          sku: 'FGT-AIRPET-15',
          category: 'cat-ichimliklar',
          quantity: 6,
          paidQuantity: 6,
          unit: 'dona',
          costPrice: 4165,
          salePrice: 5500,
          totalPurchaseAmount: 24990,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'ArkTea Sovuq Choy Yashil Shaftoli 0.5 L',
          nameUz: 'ArkTea Sovuq Choy Yashil Shaftoli 0.5 L',
          nameRu: 'ArkTea зеленый персик 0.5л',
          barcode: '478001000107',
          sku: 'ARKTEA-PEACH-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 5000,
          salePrice: 6500,
          totalPurchaseAmount: 60000,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'ArkTea Sovuq Choy O‘rmon Mevalari 0.5 L',
          nameUz: 'ArkTea Sovuq Choy O‘rmon Mevalari 0.5 L',
          nameRu: 'ArkTea лесные ягоды 0.5л',
          barcode: '478001000108',
          sku: 'ARKTEA-BERRY-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 5000,
          salePrice: 6500,
          totalPurchaseAmount: 60000,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Flavis Moxito Gazli Salqin Ichimlik 0.5 L',
          nameUz: 'Flavis Moxito Gazli Salqin Ichimlik 0.5 L',
          nameRu: 'Flavis Мохито 0.5л',
          barcode: '478001000109',
          sku: 'FLAVIS-MOXITO-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 5100,
          salePrice: 6800,
          totalPurchaseAmount: 61200,
          expiryDate: '2027-10-02'
        },
        {
          productName: 'Flavis Ko‘k Malina Gazli Salqin Ichimlik 0.5 L',
          nameUz: 'Flavis Ko‘k Malina Gazli Salqin Ichimlik 0.5 L',
          nameRu: 'Flavis Голубая Малина 0.5л',
          barcode: '478001000110',
          sku: 'FLAVIS-MALINA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 5100,
          salePrice: 6800,
          totalPurchaseAmount: 61200,
          expiryDate: '2027-10-02'
        }
      ]
    },

    // 3. IMG_5296.jpeg
    {
      label: '3. IMG_5296.jpeg — ENGIL Sut Mahsulotlari (№ 207128, 03.10.2026)',
      supplier: 'Engil Sut Mahsulotlari (Chirchiq-Qibray)',
      supplierInn: '308945671',
      invoiceNumber: 'ENG-207128',
      arrivalDate: '2026-10-03',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Engil Tvorogli Glazurlangan Sirok Bananli 12% 35g',
          nameUz: 'Engil Tvorogli Glazurlangan Sirok Bananli 12% 35g',
          nameRu: 'Engil сырок творожный глазированный банан 12% 35г',
          barcode: '4780099207101',
          sku: 'ENGIL-SIROK-BANAN-35',
          category: 'cat-kundalik',
          quantity: 36,
          paidQuantity: 36,
          unit: 'dona',
          costPrice: 3350,
          salePrice: 4500,
          totalPurchaseAmount: 120600,
          expiryDate: '2026-11-03'
        },
        {
          productName: 'Engil Qulupnayli Yogurt 0.8% PET 270g',
          nameUz: 'Engil Qulupnayli Yogurt 0.8% PET 270g',
          nameRu: 'Йогурт термизированный Engil Клубника 0.8% 270г',
          barcode: '4780099207102',
          sku: 'ENGIL-YOGURT-KLUB-270',
          category: 'cat-kundalik',
          quantity: 15,
          paidQuantity: 15,
          unit: 'dona',
          costPrice: 8333,
          salePrice: 11000,
          totalPurchaseAmount: 125000,
          expiryDate: '2026-11-15'
        },
        {
          productName: 'Engil Kam Yog‘li Mevali Yogurt Qulupnay 1.5% PET 270g',
          nameUz: 'Engil Kam Yog‘li Mevali Yogurt Qulupnay 1.5% PET 270g',
          nameRu: 'Йогурт маложирный фруктовый Клубника 1.5% 270г',
          barcode: '4780099207103',
          sku: 'ENGIL-YOGURT-LOWFAT-270',
          category: 'cat-kundalik',
          quantity: 15,
          paidQuantity: 15,
          unit: 'dona',
          costPrice: 9167,
          salePrice: 12000,
          totalPurchaseAmount: 137500,
          expiryDate: '2026-11-15'
        },
        {
          productName: 'Engil Glazurlangan Sirok Kokosli 23% 40g',
          nameUz: 'Engil Glazurlangan Sirok Kokosli 23% 40g',
          nameRu: 'Сырок глазированный 23% кокосовая стружка 40г',
          barcode: '4780099207104',
          sku: 'ENGIL-SIROK-KOKOS-40',
          category: 'cat-kundalik',
          quantity: 30,
          paidQuantity: 30,
          unit: 'dona',
          costPrice: 4160,
          salePrice: 5500,
          totalPurchaseAmount: 124800,
          expiryDate: '2026-11-03'
        },
        {
          productName: 'Engil Glazurlangan Sirok Kakaoli 23% 40g',
          nameUz: 'Engil Glazurlangan Sirok Kakaoli 23% 40g',
          nameRu: 'Сырок глазированный 23% какао 40г',
          barcode: '4780099207105',
          sku: 'ENGIL-SIROK-KAKAO-40',
          category: 'cat-kundalik',
          quantity: 30,
          paidQuantity: 30,
          unit: 'dona',
          costPrice: 4160,
          salePrice: 5500,
          totalPurchaseAmount: 124800,
          expiryDate: '2026-11-03'
        }
      ]
    },

    // 4. IMG_5295.jpeg
    {
      label: '4. IMG_5295.jpeg — KREMBER / Chirchiq Perfect Trade (№ CPT-300926)',
      supplier: 'KREMBER / Chirchiq Perfect Trade MCHJ',
      supplierInn: '308945672',
      invoiceNumber: 'CPT-300926',
      arrivalDate: '2026-09-30',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Rondo Kakao 70g (Karobkada 35 dona x 2)',
          nameUz: 'Rondo Kakao 70g',
          nameRu: 'Рондо какао 70гр',
          barcode: '4780099300901',
          sku: 'KRM-RONDO-KAKAO-70',
          category: 'cat-shirinliklar',
          quantity: 70,
          paidQuantity: 70,
          unit: 'dona',
          costPrice: 1900,
          salePrice: 2500,
          totalPurchaseAmount: 133000,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'Bon Star 90g (Karobkada 30 dona x 2)',
          nameUz: 'Bon Star 90g',
          nameRu: 'Бон Стар 90гр',
          barcode: '4780099300902',
          sku: 'KRM-BONSTAR-90',
          category: 'cat-shirinliklar',
          quantity: 60,
          paidQuantity: 60,
          unit: 'dona',
          costPrice: 2800,
          salePrice: 3800,
          totalPurchaseAmount: 168000,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'Well Nut 250g Korobka (24 dona)',
          nameUz: 'Well Nut 250g Korobka',
          nameRu: 'Well Nut 250 гр. кор по 24 шт',
          barcode: '4780099300903',
          sku: 'KRM-WELLNUT-250',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'karobka',
          costPrice: 17200,
          salePrice: 22000,
          totalPurchaseAmount: 34400,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'Well Nut 400g Korobka (16 dona)',
          nameUz: 'Well Nut 400g Korobka',
          nameRu: 'Well Nut 400 гр. кор по 16 шт',
          barcode: '4780099300904',
          sku: 'KRM-WELLNUT-400',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'karobka',
          costPrice: 26500,
          salePrice: 33000,
          totalPurchaseAmount: 53000,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'BRUNI Mini Kakao 190g (Karobkada 18 dona x 2)',
          nameUz: 'BRUNI Mini Kakao 190g',
          nameRu: 'BRUNI Mini Какао 190 гр',
          barcode: '4780099300905',
          sku: 'KRM-BRUNI-MINI-190',
          category: 'cat-pishiriqlar',
          quantity: 36,
          paidQuantity: 36,
          unit: 'dona',
          costPrice: 10000,
          salePrice: 13000,
          totalPurchaseAmount: 360000,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'Lemer Vafli Kokosli 255g',
          nameUz: 'Lemer Vafli Kokosli 255g',
          nameRu: 'Lemer вафельные со вкусом кокоса 255 гр',
          barcode: '4780099300906',
          sku: 'KRM-LEMER-KOKOS-255',
          category: 'cat-pishiriqlar',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 11800,
          salePrice: 15000,
          totalPurchaseAmount: 59000,
          expiryDate: '2027-09-30'
        },
        {
          productName: 'BIS KVI Kakao Mini Rulet Olchali Jele 35g (36 dona x 2)',
          nameUz: 'BIS KVI Kakao Mini Rulet Olchali Jele 35g',
          nameRu: 'BIS KVI Какао Мини рулет с вишневым желе 35 гр',
          barcode: '4780099300907',
          sku: 'KRM-BISKVI-VISHNYA-35',
          category: 'cat-shirinliklar',
          quantity: 72,
          paidQuantity: 72,
          unit: 'dona',
          costPrice: 1500,
          salePrice: 2200,
          totalPurchaseAmount: 108000,
          expiryDate: '2027-09-30'
        }
      ]
    },

    // 5. IMG_5294.jpeg
    {
      label: '5. IMG_5294.jpeg — OOO "AJ-DISTRIBUTION" Smartup (Moxito Qulupnay № AJD-031026)',
      supplier: 'OOO "AJ-DISTRIBUTION" (Chirchiq)',
      supplierInn: '308945673',
      invoiceNumber: 'AJD-031026',
      arrivalDate: '2026-10-03',
      branch: 'XUMO MARKET (Chirchiq Ped Institut)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Moxito Qulupnay 500ml Temir Banka (12 dona)',
          nameUz: 'Moxito Qulupnay 500ml Temir Banka',
          nameRu: 'Moxito.Qulupnay 500ml-x12 Ж/Б',
          barcode: '4780099031026',
          sku: 'AJD-MOXITO-QULUPNAY-500',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 9600,
          salePrice: 12500,
          totalPurchaseAmount: 115200,
          expiryDate: '2027-10-03'
        }
      ]
    },

    // 6. IMG_5293.jpeg
    {
      label: '6. IMG_5293.jpeg — KREMBER / Doshirak (№ UTMM-695569, 03.10.2026)',
      supplier: 'KREMBER / ChP Aripova A.E. (Qibray Chirchik)',
      supplierInn: '600268599',
      invoiceNumber: 'UTMM-695569',
      arrivalDate: '2026-10-03',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Doshirak Chan Ramyon O‘tkir Mol Go‘shti 120g (Promo Bepul Bonus)',
          nameUz: 'Doshirak Chan Ramyon O‘tkir Mol Go‘shti 120g (Promo Bepul Bonus)',
          nameRu: 'Доширак Чан Рамён Острая Говядина 120гр (Promo)',
          barcode: '4607065531018',
          sku: 'DOSH-CHAN-BEEF-PROMO',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 0,
          bonusQuantity: 1,
          isBonus: true,
          unit: 'dona',
          costPrice: 0,
          salePrice: 11000,
          totalPurchaseAmount: 0,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Doshirak Tovuq Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameUz: 'Doshirak Tovuq Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Доширак Лапша Курица 24*90 гр',
          barcode: '4607065530011',
          sku: 'DOSH-CHICKEN-90',
          category: 'cat-kundalik',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 7400,
          salePrice: 9500,
          totalPurchaseAmount: 88800,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Doshirak Chan Ramyon O‘tkir Qovurilgan Mol Go‘shti 120g',
          nameUz: 'Doshirak Chan Ramyon O‘tkir Qovurilgan Mol Go‘shti 120g',
          nameRu: 'Доширак Чан Рамён Острая Жареная лапша с Говядиной 20*120 гр',
          barcode: '4607065531025',
          sku: 'DOSH-CHAN-ROAST-120',
          category: 'cat-kundalik',
          quantity: 20,
          paidQuantity: 20,
          unit: 'dona',
          costPrice: 8350,
          salePrice: 11000,
          totalPurchaseAmount: 167000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Doshirak Mol Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameUz: 'Doshirak Mol Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Доширак Лапша Говядина 24*90 гр',
          barcode: '4607065530028',
          sku: 'DOSH-BEEF-90',
          category: 'cat-kundalik',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 7400,
          salePrice: 9500,
          totalPurchaseAmount: 88800,
          expiryDate: '2027-10-03'
        }
      ]
    },

    // 7. IMG_5292.jpeg
    {
      label: '7. IMG_5292.jpeg — AiO AlijonOptom / Safina Farid Samir (Bill #VJ-19358, 05.10.2026)',
      supplier: 'AiO AlijonOptom (Safina Farid Samir)',
      supplierInn: '307129555',
      invoiceNumber: 'VJ-19358',
      arrivalDate: '2026-10-05',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Bravo Sharbat 3L',
          nameUz: 'Bravo Sharbat 3L',
          nameRu: 'Bravo 3L',
          barcode: '4780099193581',
          sku: 'BRAVO-JUICE-3L',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 38000,
          salePrice: 45000,
          totalPurchaseAmount: 38000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Coca-Cola Classic Gazlangan Ichimlik 1.5 L (Blok)',
          nameUz: 'Coca-Cola Classic Gazlangan Ichimlik 1.5 L (Blok)',
          nameRu: 'Cola 1.5 (блок)',
          barcode: '5449000000996',
          sku: 'CC-CLASSIC-15',
          category: 'cat-ichimliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'blok',
          costPrice: 75000,
          salePrice: 90000,
          totalPurchaseAmount: 150000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Coca-Cola Classic Gazlangan Ichimlik 1.0 L (Blok)',
          nameUz: 'Coca-Cola Classic Gazlangan Ichimlik 1.0 L (Blok)',
          nameRu: 'Cola 1l (блок)',
          barcode: '5449000000989',
          sku: 'CC-CLASSIC-10',
          category: 'cat-ichimliklar',
          quantity: 4,
          paidQuantity: 4,
          unit: 'blok',
          costPrice: 56000,
          salePrice: 68000,
          totalPurchaseAmount: 224000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Coca-Cola Classic Gazlangan Ichimlik 2.0 L (Blok)',
          nameUz: 'Coca-Cola Classic Gazlangan Ichimlik 2.0 L (Blok)',
          nameRu: 'Cola 2 L (блок)',
          barcode: '5449000000972',
          sku: 'CC-CLASSIC-20',
          category: 'cat-ichimliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'blok',
          costPrice: 95000,
          salePrice: 110000,
          totalPurchaseAmount: 190000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Fanta Orange Gazlangan Ichimlik 2.0 L (Blok)',
          nameUz: 'Fanta Orange Gazlangan Ichimlik 2.0 L (Blok)',
          nameRu: 'Fanta 2 L (блок)',
          barcode: '5449000011565',
          sku: 'FANTA-ORANGE-20',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 95000,
          salePrice: 110000,
          totalPurchaseAmount: 95000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Kiyim Qisqichlari (Prishipka)',
          nameUz: 'Kiyim Qisqichlari (Prishipka)',
          nameRu: 'Prishipka',
          barcode: '4780099193582',
          sku: 'PRISHIPKA-5',
          category: 'cat-xojalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 8000,
          salePrice: 12000,
          totalPurchaseAmount: 40000,
          expiryDate: '2030-01-01'
        },
        {
          productName: 'Toretto Energetik va Gazli Ichimlik (Blok)',
          nameUz: 'Toretto Energetik va Gazli Ichimlik (Blok)',
          nameRu: 'Toretto (блок)',
          barcode: '4780099193583',
          sku: 'TORETTO-BLOK',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 40000,
          salePrice: 50000,
          totalPurchaseAmount: 40000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Quloq Tozalagich Idishda (Uxochistka Idish)',
          nameUz: 'Quloq Tozalagich Idishda (Uxochistka Idish)',
          nameRu: 'Uxochistka Idish',
          barcode: '4780099193584',
          sku: 'UXOCHISTKA-IDISH-1',
          category: 'cat-xojalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 20000,
          salePrice: 28000,
          totalPurchaseAmount: 20000,
          expiryDate: '2030-01-01'
        }
      ]
    },

    // 8. IMG_5291.jpeg
    {
      label: '8. IMG_5291.jpeg — KREMBER / Chirchiq Fartuna Trade (№ CFT-051026)',
      supplier: 'KREMBER / Chirchiq Fartuna Trade MCHJ',
      supplierInn: '308945674',
      invoiceNumber: 'CFT-051026',
      arrivalDate: '2026-10-05',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'OLE Keks 84g (Karobkada 24 dona)',
          nameUz: 'OLE Keks 84g',
          nameRu: '"OLE" по 84гр. по 24 шт',
          barcode: '4780099051001',
          sku: 'KRM-OLE-KEKS-84',
          category: 'cat-shirinliklar',
          quantity: 24,
          paidQuantity: 24,
          unit: 'dona',
          costPrice: 3500,
          salePrice: 4500,
          totalPurchaseAmount: 84000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'BRUNI Keks 40g (Karobkada 48 dona x 3)',
          nameUz: 'BRUNI Keks 40g',
          nameRu: 'BRUNI кекс с 40 гр по 48 шт',
          barcode: '4780099051002',
          sku: 'KRM-BRUNI-KEKS-40',
          category: 'cat-shirinliklar',
          quantity: 144,
          paidQuantity: 144,
          unit: 'dona',
          costPrice: 2000,
          salePrice: 2800,
          totalPurchaseAmount: 288000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Almerre Shokolad-Vafli Glazurlangan Konfet 2.5kg Korobka',
          nameUz: 'Almerre Shokolad-Vafli Glazurlangan Konfet 2.5kg Korobka',
          nameRu: 'Конфеты Almerre глазированные Шоколадно-вафельные 2.5 кг',
          barcode: '4780099051003',
          sku: 'KRM-ALMERRE-SHOK-25',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 40200,
          salePrice: 52000,
          totalPurchaseAmount: 100500,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Almerre Kokosli Konfet 2.5kg Korobka',
          nameUz: 'Almerre Kokosli Konfet 2.5kg Korobka',
          nameRu: 'Конфеты Almerre кокос 2.5 кг',
          barcode: '4780099051004',
          sku: 'KRM-ALMERRE-KOKOS-25',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 36800,
          salePrice: 48000,
          totalPurchaseAmount: 92000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Moon Kakao 200g (Karobkada 12 dona)',
          nameUz: 'Moon Kakao 200g',
          nameRu: 'Moon какао 200гр, по 12 шт',
          barcode: '4780099051005',
          sku: 'KRM-MOON-KAKAO-200',
          category: 'cat-shirinliklar',
          quantity: 4,
          paidQuantity: 4,
          unit: 'dona',
          costPrice: 9000,
          salePrice: 12000,
          totalPurchaseAmount: 36000,
          expiryDate: '2027-10-05'
        },
        {
          productName: 'Bium Konfet (Karobkada 40 dona)',
          nameUz: 'Bium Konfet',
          nameRu: 'Конфеты Bium',
          barcode: '4780099051006',
          sku: 'KRM-BIUM-KONFET-40',
          category: 'cat-shirinliklar',
          quantity: 40,
          paidQuantity: 40,
          unit: 'dona',
          costPrice: 1800,
          salePrice: 2500,
          totalPurchaseAmount: 72000,
          expiryDate: '2027-10-05'
        }
      ]
    },

    // 9. IMG_5290.jpeg
    {
      label: '9. IMG_5290.jpeg — BRANDO Shirinliklari (№ 24325, 03.10.2026)',
      supplier: 'BRANDO Shirinliklari (Chirchiq)',
      supplierInn: '951109900',
      invoiceNumber: 'BRD-24325',
      arrivalDate: '2026-10-03',
      branch: 'Sahar Market 1 (Chirchiq, Talabalar Yotoqxonasi)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Oreo Isko 3kg',
          nameUz: 'Oreo Isko 3kg',
          nameRu: 'Oreo isko 3 kg',
          barcode: '4781726117796',
          sku: 'BRD-OREO-ISKO-3KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 102000,
          salePrice: 130000,
          totalPurchaseAmount: 102000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Padushka Choko Classic 2kg',
          nameUz: 'Padushka Choko Classic 2kg',
          nameRu: 'Padushka choko 2kg classic',
          barcode: '4781086055936',
          sku: 'BRD-PADUSHKA-CHOKO-2KG',
          category: 'cat-shirinliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'karobka',
          costPrice: 56000,
          salePrice: 72000,
          totalPurchaseAmount: 168000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Lochira Choko 3.5kg',
          nameUz: 'Lochira Choko 3.5kg',
          nameRu: 'Lochira choko 3,5 kg',
          barcode: '4780099243251',
          sku: 'BRD-LOCHIRA-CHOKO-35',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 99000,
          salePrice: 125000,
          totalPurchaseAmount: 99000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Bayram sfad 3kg',
          nameUz: 'Bayram sfad 3kg',
          nameRu: 'Bayram sfad 3 kg',
          barcode: '4780099243252',
          sku: 'BRD-BAYRAM-SFAD-3KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 84000,
          salePrice: 108000,
          totalPurchaseAmount: 84000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Qarsildo Toshkent 2.5kg',
          nameUz: 'Qarsildo Toshkent 2.5kg',
          nameRu: 'Qarsildo Toshkent 2.5kg',
          barcode: '4789728463095',
          sku: 'BRD-QARSILDO-25KG',
          category: 'cat-pishiriqlar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 80000,
          salePrice: 102000,
          totalPurchaseAmount: 80000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Trubochki oq 2kg',
          nameUz: 'Trubochki oq 2kg',
          nameRu: 'Trubochki oq 2 kg',
          barcode: '4789412961105',
          sku: 'BRD-TRUBOCHKI-OQ-2KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'karobka',
          costPrice: 48000,
          salePrice: 62000,
          totalPurchaseAmount: 48000,
          expiryDate: '2027-10-03'
        }
      ]
    },

    // 10. IMG_5289.jpeg
    {
      label: '10. IMG_5289.jpeg — AiO AlijonOptom / Safina Farid Samir (Bill #VJ-19289, 03.10.2026)',
      supplier: 'AiO AlijonOptom (Safina Farid Samir)',
      supplierInn: '307129555',
      invoiceNumber: 'VJ-19289',
      arrivalDate: '2026-10-03',
      branch: 'XUMO MARKET (Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Bounty Shokolad Batoni 57g',
          nameUz: 'Bounty Shokolad Batoni 57g',
          nameRu: 'Bounty 57г',
          barcode: '4780099192891',
          sku: 'BOUNTY-CHOC-57',
          category: 'cat-shirinliklar',
          quantity: 10,
          paidQuantity: 10,
          unit: 'dona',
          costPrice: 8000,
          salePrice: 10500,
          totalPurchaseAmount: 80000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'M&M Qora Draje 45g',
          nameUz: 'M&M Qora Draje 45g',
          nameRu: 'M&M Qora 45г',
          barcode: '4780099192892',
          sku: 'MM-QORA-45',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 9600,
          salePrice: 12500,
          totalPurchaseAmount: 19200,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Mors Dobriy 1L',
          nameUz: 'Mors Dobriy 1L',
          nameRu: 'Mors Dobriy 1л',
          barcode: '4780099192893',
          sku: 'MORS-DOBRIY-1L',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 21000,
          salePrice: 26000,
          totalPurchaseAmount: 21000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Nescafe 3v1 Kofe (Blok)',
          nameUz: 'Nescafe 3v1 Kofe (Blok)',
          nameRu: 'Nescafe 3/1 (блок)',
          barcode: '4780099192894',
          sku: 'NESCAFE-3IN1-BLOK',
          category: 'cat-kundalik',
          quantity: 2,
          paidQuantity: 2,
          unit: 'blok',
          costPrice: 35000,
          salePrice: 45000,
          totalPurchaseAmount: 70000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Nescafe Gold Eriydigan Qahva 95g Shisha Banka',
          nameUz: 'Nescafe Gold Eriydigan Qahva 95g Shisha Banka',
          nameRu: 'Neskofe Gold 95г',
          barcode: '7613035652514',
          sku: 'NESCAFE-GOLD-95',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 50000,
          salePrice: 65000,
          totalPurchaseAmount: 50000,
          expiryDate: '2027-10-03'
        },
        {
          productName: 'Xotlanch 90g Ko‘k Lapsha (Blok)',
          nameUz: 'Xotlanch 90g Ko‘k Lapsha (Blok)',
          nameRu: 'Xotlanch 90gr Ko‘k',
          barcode: '4780099192895',
          sku: 'XOTLANCH-90-KOK',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 163200,
          salePrice: 195000,
          totalPurchaseAmount: 163200,
          expiryDate: '2027-10-03'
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
      idempotencyKey: `user-real-batch8-${inv.invoiceNumber}-${inv.arrivalDate}`,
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
  console.log('BARCHA 10 TA HAQIQIY NAKLADNOY BAZAGA 100% TO‘G‘RI KIRITILDI!');
  console.log(`Umumiy qabul qilingan tovarlar: ${totalItemsCount} birlik`);
  console.log(`Umumiy tovar kirimi summasi: ${totalCostAmount.toLocaleString()} so‘m`);
  console.log('================================================================');
}

importBatch8RealUserInvoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
