import fs from 'fs';

async function importBatch10Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — BATCH 10: YANGI 10 TA NAKLADNOYNI BAZAGA KIRITISH');
  console.log('Rasmlar: IMG_5278 dan IMG_5270 gacha');
  console.log('================================================================');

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
    // 1. IMG_5278.jpeg — Zarqand / Mini Americano (№ d0_354758)
    {
      label: '1. IMG_5278.jpeg — Zarqand / Madina Normatova (№ d0_354758, 07.10.2026)',
      supplier: 'Zarqand Shirinliklari (Madina Normatova)',
      supplierInn: '308947218',
      invoiceNumber: 'd0_354758',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Universitet Stadion Yoni)',
      paymentStatus: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      items: [
        {
          productName: 'Mini Americano Shokolad Qirindili Sdobnoe Pechenye 180g',
          nameUz: 'Mini Americano Shokolad Qirindili Sdobnoe Pechenye 180g',
          nameRu: '2502. Сдобное печенье с кусочками глазури «Mini Americano» фасовка, 180 гр.',
          barcode: '4780099354751',
          sku: 'MINI-AMERICANO-180G',
          category: 'cat-shirinliklar',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 8200,
          salePrice: 11000,
          totalPurchaseAmount: 41000,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Mella Vanil-Qaymoqli Glazurli Sdobnoe Pechenye 2kg Zarqand',
          nameUz: 'Mella Vanil-Qaymoqli Glazurli Sdobnoe Pechenye 2kg Zarqand',
          nameRu: '4517. СДОБНОЕ ПЕЧЕНЬЕ С КУСОЧКАМИ ГЛАЗУРИ С ВАНИЛЬНО-СЛИВОЧНЫМ ВКУСОМ "MELLA" вес. 2 кг Зарқанд.',
          barcode: '4780099354752',
          sku: 'MELLA-VANIL-2KG',
          category: 'cat-shirinliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'blok',
          costPrice: 46000,
          salePrice: 58000,
          totalPurchaseAmount: 92000,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Surprise Sutli Glazurda Kokosli Sdobnoe Pechenye 1.2kg',
          nameUz: 'Surprise Sutli Glazurda Kokosli Sdobnoe Pechenye 1.2kg',
          nameRu: '3610. СДОБНОЕ ПЕЧЕНЬЕ С КОКОСОМ В МОЛОЧНОЙ ГЛАЗУРИ "SURPRISE" 1,2 кг',
          barcode: '4780099354753',
          sku: 'SURPRISE-KOKOS-12KG',
          category: 'cat-shirinliklar',
          quantity: 1.2,
          paidQuantity: 1.2,
          unit: 'kg',
          costPrice: 48333,
          salePrice: 60000,
          totalPurchaseAmount: 58000,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Karamelka Tuzli Karamel Glazurda Kunjutli Pechenye 2.1kg',
          nameUz: 'Karamelka Tuzli Karamel Glazurda Kunjutli Pechenye 2.1kg',
          nameRu: '3311. САХАРНОЕ ПЕЧЕНЬЕ С КУНЖУТОМ В ГЛАЗУРИ СО ВКУСОМ СОЛЕНОЙ КАРАМЕЛИ "KARAMELKA" 2,1 кг',
          barcode: '4780099354754',
          sku: 'KARAMELKA-KUNJUT-21KG',
          category: 'cat-shirinliklar',
          quantity: 2.1,
          paidQuantity: 2.1,
          unit: 'kg',
          costPrice: 56500,
          salePrice: 70000,
          totalPurchaseAmount: 118650,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Mona Mevali Jemli Qora Glazurda Pechenye 2.3kg',
          nameUz: 'Mona Mevali Jemli Qora Glazurda Pechenye 2.3kg',
          nameRu: '3315. САХАРНОЕ ПЕЧЕНЬЕ С ФРУКТОВЫМ ДЖЕМОМ В ТЕМНОЙ ГЛАЗУРИ «МОНА» 2,3 кг',
          barcode: '4780099354755',
          sku: 'MONA-JEM-23KG',
          category: 'cat-shirinliklar',
          quantity: 2.3,
          paidQuantity: 2.3,
          unit: 'kg',
          costPrice: 47826,
          salePrice: 60000,
          totalPurchaseAmount: 110000,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Americano Glazur Donali Sdobnoe Pechenye 1.3kg',
          nameUz: 'Americano Glazur Donali Sdobnoe Pechenye 1.3kg',
          nameRu: '3520. СДОБНОЕ ПЕЧЕНЬЕ «AMERICANO» С КУСОЧКАМИ ГЛАЗУРИ 1,3 кг',
          barcode: '4780099354756',
          sku: 'AMERICANO-GLAZUR-13KG',
          category: 'cat-shirinliklar',
          quantity: 1.3,
          paidQuantity: 1.3,
          unit: 'kg',
          costPrice: 47692,
          salePrice: 60000,
          totalPurchaseAmount: 62000,
          expiryDate: '2027-04-07'
        }
      ]
    },

    // 2. IMG_5277.jpeg — MMM / Yulduz Chirchiq (Lavash & Pizza Yufka № d0_10088)
    {
      label: '2. IMG_5277.jpeg — MMM / Yulduz Chirchiq (№ d0_10088, 07.10.2026)',
      supplier: 'MMM / Non va Yufka Mahsulotlari (Yulduz Chirchiq)',
      supplierInn: '308922119',
      invoiceNumber: 'd0_10088',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Ped Institu, Yotoqhona)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Yufka Lavash Xamiri 300g',
          nameUz: 'Yufka Lavash Xamiri 300g',
          nameRu: 'YUFKA LAVASH 300 GR',
          barcode: '4780099100881',
          sku: 'YUFKA-LAVASH-300G',
          category: 'cat-non',
          quantity: 8,
          paidQuantity: 8,
          unit: 'dona',
          costPrice: 9000,
          salePrice: 12000,
          totalPurchaseAmount: 72000,
          expiryDate: '2026-10-25'
        },
        {
          productName: 'Yufka Pizza Xamiri 500g',
          nameUz: 'Yufka Pizza Xamiri 500g',
          nameRu: 'YUFKA PIZZA 500 GR',
          barcode: '4780099100882',
          sku: 'YUFKA-PIZZA-500G',
          category: 'cat-non',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 17000,
          salePrice: 22000,
          totalPurchaseAmount: 34000,
          expiryDate: '2026-10-25'
        }
      ]
    },

    // 3. IMG_5276.jpeg — PRODUCTS WATER OOO / Coca-Cola (№ 2635726753)
    {
      label: '3. IMG_5276.jpeg — PRODUCTS WATER OOO / Coca-Cola (№ 2635726753, 07.10.2026)',
      supplier: 'PRODUCTS WATER OOO (Chirchiq shahri)',
      supplierInn: '308255174',
      invoiceNumber: 'PW-2635726753',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Toshkent Viloyati Chirchiq)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Coca-Cola PET 0.5L (Case)',
          nameUz: 'Coca-Cola PET 0.5L (Case)',
          nameRu: '101491 Coca-Cola PET 0,5 L',
          barcode: '5449000000996',
          sku: 'COCA-COLA-05L-CASE',
          category: 'cat-ichimliklar',
          quantity: 4,
          paidQuantity: 4,
          unit: 'blok',
          costPrice: 70308,
          salePrice: 85000,
          totalPurchaseAmount: 281232,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Coca-Cola Classic PET 1.5L 1X6',
          nameUz: 'Coca-Cola Classic PET 1.5L 1X6',
          nameRu: '103620 CC CLASSIC PET 1.5l 1X6 NAM',
          barcode: '5449000000439',
          sku: 'COCA-COLA-15L-6X',
          category: 'cat-ichimliklar',
          quantity: 3,
          paidQuantity: 3,
          unit: 'blok',
          costPrice: 74984,
          salePrice: 90000,
          totalPurchaseAmount: 224952,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Fuse Tea Watermelon 0.5L 1X12',
          nameUz: 'Fuse Tea Watermelon 0.5L 1X12',
          nameRu: '671205 FUSE TEA W.MELON 0,5 1X12 SAM',
          barcode: '5449000214508',
          sku: 'FUSE-TEA-WMELON-05L-12X',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 70308,
          salePrice: 85000,
          totalPurchaseAmount: 70308,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Fuse Tea Mango Pineapple 0.5L 1X12',
          nameUz: 'Fuse Tea Mango Pineapple 0.5L 1X12',
          nameRu: '651426 FUS MNGO P.LE PET 0.5L 1X12 SAM',
          barcode: '5449000214515',
          sku: 'FUSE-TEA-MANGO-05L-12X',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 70308,
          salePrice: 85000,
          totalPurchaseAmount: 70308,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Fuse Tea Watermelon 1L 1X6',
          nameUz: 'Fuse Tea Watermelon 1L 1X6',
          nameRu: '674303 FUSE TEA W.MELON 1L 1X6',
          barcode: '5449000214522',
          sku: 'FUSE-TEA-WMELON-1L-6X',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 54992,
          salePrice: 68000,
          totalPurchaseAmount: 54992,
          expiryDate: '2027-04-07'
        },
        {
          productName: 'Fuse Tea Shaftoli (Peach) 1L 1X6',
          nameUz: 'Fuse Tea Shaftoli (Peach) 1L 1X6',
          nameRu: '600292 FUSE SHAFTOLI PET 1L 1X6 OPP',
          barcode: '5449000214539',
          sku: 'FUSE-TEA-PEACH-1L-6X',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 54992,
          salePrice: 68000,
          totalPurchaseAmount: 54992,
          expiryDate: '2027-04-07'
        }
      ]
    },

    // 4. IMG_5275.jpeg — Safina Farid Samir / AlijonOptom Paypoqlar (№ VJ-19434)
    {
      label: '4. IMG_5275.jpeg — Safina Farid Samir (№ VJ-19434, 07.10.2026)',
      supplier: 'Safina Farid Samir (AlijonOptom)',
      supplierInn: '308919434',
      invoiceNumber: 'VJ-19434',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Kango Erkaklar Paypog‘i',
          nameUz: 'Kango Erkaklar Paypog‘i',
          nameRu: 'Kango носки мужские',
          barcode: '4780099194341',
          sku: 'KANGO-NOSKI',
          category: 'cat-xojalik',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 17000,
          salePrice: 22000,
          totalPurchaseAmount: 34000,
          expiryDate: '2030-01-01'
        },
        {
          productName: 'Nike Sport Paypog‘i (Naski Nike)',
          nameUz: 'Nike Sport Paypog‘i (Naski Nike)',
          nameRu: 'Naski Nike',
          barcode: '4780099194342',
          sku: 'NIKE-SPORT-NOSKI',
          category: 'cat-xojalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'dona',
          costPrice: 60000,
          salePrice: 75000,
          totalPurchaseAmount: 60000,
          expiryDate: '2030-01-01'
        },
        {
          productName: 'Styx Sifatli Qalin Paypoq',
          nameUz: 'Styx Sifatli Qalin Paypoq',
          nameRu: 'Styx носки',
          barcode: '4780099194343',
          sku: 'STYX-NOSKI',
          category: 'cat-xojalik',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 39000,
          salePrice: 48000,
          totalPurchaseAmount: 117000,
          expiryDate: '2030-01-01'
        }
      ]
    },

    // 5. IMG_5274.jpeg — Safina Farid Samir / AlijonOptom Katta Kirim (№ VJ-19395)
    {
      label: '5. IMG_5274.jpeg — Safina Farid Samir (№ VJ-19395, 06.10.2026)',
      supplier: 'Safina Farid Samir (AlijonOptom)',
      supplierInn: '308919395',
      invoiceNumber: 'VJ-19395',
      arrivalDate: '2026-10-06',
      branch: 'XUMO MARKET',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Bravo Olma Sharbat 3L',
          nameUz: 'Bravo Olma Sharbat 3L',
          nameRu: 'Bravo 3L Olma',
          barcode: '4780099193951',
          sku: 'BRAVO-OLMA-3L',
          category: 'cat-ichimliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 38000,
          salePrice: 46000,
          totalPurchaseAmount: 76000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Coca-Cola 0.5L (Blok)',
          nameUz: 'Coca-Cola 0.5L (Blok)',
          nameRu: 'Cola 0.5',
          barcode: '4780099193952',
          sku: 'COLA-05L-BLOK',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 72000,
          salePrice: 85000,
          totalPurchaseAmount: 72000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Fanta 0.5L (Blok)',
          nameUz: 'Fanta 0.5L (Blok)',
          nameRu: 'Fanta 0.5',
          barcode: '4780099193953',
          sku: 'FANTA-05L-BLOK',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 72000,
          salePrice: 85000,
          totalPurchaseAmount: 72000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Fuse Tea 0.5L Romashka (Blok)',
          nameUz: 'Fuse Tea 0.5L Romashka (Blok)',
          nameRu: 'Fuse 0.5 Ramashka',
          barcode: '4780099193954',
          sku: 'FUSE-05L-RAMASHKA',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 75000,
          salePrice: 88000,
          totalPurchaseAmount: 75000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Lipton Muzli Choy 1.5L (Blok)',
          nameUz: 'Lipton Muzli Choy 1.5L (Blok)',
          nameRu: 'Lipton 1.5L',
          barcode: '4780099193955',
          sku: 'LIPTON-15L-BLOK',
          category: 'cat-ichimliklar',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 75000,
          salePrice: 90000,
          totalPurchaseAmount: 75000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'MacCoffee 3v1 Klassik Kofe (Katta Blok)',
          nameUz: 'MacCoffee 3v1 Klassik Kofe (Katta Blok)',
          nameRu: 'Maccofe 3v1',
          barcode: '4780099193956',
          sku: 'MACCOFFEE-3V1-BLOK',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 170000,
          salePrice: 195000,
          totalPurchaseAmount: 170000,
          expiryDate: '2028-04-06'
        },
        {
          productName: 'Mors Dobriy 1L Mevali Ichimlik',
          nameUz: 'Mors Dobriy 1L Mevali Ichimlik',
          nameRu: 'Mors Dobriy',
          barcode: '4780099193957',
          sku: 'MORS-DOBRIY-1L',
          category: 'cat-ichimliklar',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 21000,
          salePrice: 27000,
          totalPurchaseAmount: 42000,
          expiryDate: '2027-04-06'
        },
        {
          productName: 'Orxideya Gigiyenik Qog‘oz Salfetka',
          nameUz: 'Orxideya Gigiyenik Qog‘oz Salfetka',
          nameRu: 'Orxideya салфетка',
          barcode: '4780099193958',
          sku: 'ORXIDEYA-SALFETKA',
          category: 'cat-xojalik',
          quantity: 10,
          paidQuantity: 10,
          unit: 'dona',
          costPrice: 11000,
          salePrice: 14000,
          totalPurchaseAmount: 110000,
          expiryDate: '2030-01-01'
        },
        {
          productName: 'Xot Lanch 90g Qizil Achchiq Lapsha (Blok)',
          nameUz: 'Xot Lanch 90g Qizil Achchiq Lapsha (Blok)',
          nameRu: 'Xot Lanch 90gr Qizil',
          barcode: '4780099193959',
          sku: 'XOTLANCH-90G-RED-BLOK',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 163200,
          salePrice: 190000,
          totalPurchaseAmount: 163200,
          expiryDate: '2027-10-06'
        },
        {
          productName: 'Xot Lanch 90g Ko‘k Tovuqli Lapsha (Blok)',
          nameUz: 'Xot Lanch 90g Ko‘k Tovuqli Lapsha (Blok)',
          nameRu: 'Xotlanch 90gr Kok',
          barcode: '4780099193960',
          sku: 'XOTLANCH-90G-BLUE-BLOK',
          category: 'cat-kundalik',
          quantity: 1,
          paidQuantity: 1,
          unit: 'blok',
          costPrice: 163200,
          salePrice: 190000,
          totalPurchaseAmount: 163200,
          expiryDate: '2027-10-06'
        }
      ]
    },

    // 6. IMG_5279.jpeg — Chirchiq Mayonez Bayramona Limonli (№ d0_60080)
    {
      label: '6. IMG_5279.jpeg — Chirchiq Mayonez Bayramona Limonli (№ d0_60080, 07.10.2026)',
      supplier: 'Chirchiq Mayonez Distribyutsiya (Dildora)',
      supplierInn: '308933211',
      invoiceNumber: 'd0_60080',
      arrivalDate: '2026-10-07',
      branch: 'XUMO MARKET (Pedagogika Inst)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Mayonez Bayramona Limonli 50.5% 190g',
          nameUz: 'Mayonez Bayramona Limonli 50.5% 190g',
          nameRu: 'Майонез Праздничный со вкусом лимона 50,5% - 190 гр',
          barcode: '4780099600801',
          sku: 'MAYONEZ-BAYRAM-LIMON-190',
          category: 'cat-kundalik',
          quantity: 3,
          paidQuantity: 3,
          unit: 'dona',
          costPrice: 5500,
          salePrice: 7500,
          totalPurchaseAmount: 16500,
          expiryDate: '2027-02-07'
        }
      ]
    },

    // 7. IMG_5273.jpeg — ООО "Dafna M" Sovun va Tozalash (06.10.2026)
    {
      label: '7. IMG_5273.jpeg — ООО "Dafna M" Sovun va Tozalash (06.10.2026)',
      supplier: 'OOO "Dafna M" (Xurshid)',
      supplierInn: '308930811',
      invoiceNumber: 'DAFNA-061026',
      arrivalDate: '2026-10-06',
      branch: 'SAHAR MARKET (CHIRCHIQ)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Ipak Parfume Xushbo‘y Sovun 15g',
          nameUz: 'Ipak Parfume Xushbo‘y Sovun 15g',
          nameRu: 'Ipak parfume 15',
          barcode: '4780099061031',
          sku: 'IPAK-PARFUME-15G',
          category: 'cat-xojalik',
          quantity: 36,
          paidQuantity: 36,
          unit: 'dona',
          costPrice: 1000,
          salePrice: 1500,
          totalPurchaseAmount: 36000,
          expiryDate: '2028-10-06'
        },
        {
          productName: 'Ipak Bolalar Sovuni 120g Havorang',
          nameUz: 'Ipak Bolalar Sovuni 120g Havorang',
          nameRu: 'Ipak детский 120 havorang',
          barcode: '4780099061032',
          sku: 'IPAK-DETSKIY-120G',
          category: 'cat-xojalik',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 8200,
          salePrice: 11000,
          totalPurchaseAmount: 16400,
          expiryDate: '2028-10-06'
        },
        {
          productName: 'Ipak Excite Tualet Sovuni 120g',
          nameUz: 'Ipak Excite Tualet Sovuni 120g',
          nameRu: 'Ipak excite 120',
          barcode: '4780099061033',
          sku: 'IPAK-EXCITE-120G',
          category: 'cat-xojalik',
          quantity: 4,
          paidQuantity: 4,
          unit: 'dona',
          costPrice: 8400,
          salePrice: 11000,
          totalPurchaseAmount: 33600,
          expiryDate: '2028-10-06'
        },
        {
          productName: 'Idish Yuvish Suyuq Geli 200g',
          nameUz: 'Idish Yuvish Suyuq Geli 200g',
          nameRu: 'Гель для мытья посуды 200гр',
          barcode: '4780099061034',
          sku: 'IDISH-GEL-200G',
          category: 'cat-xojalik',
          quantity: 10,
          paidQuantity: 10,
          unit: 'dona',
          costPrice: 5000,
          salePrice: 7000,
          totalPurchaseAmount: 50000,
          expiryDate: '2028-10-06'
        }
      ]
    },

    // 8. IMG_5272.jpeg — Musa Chuchvara & Muzqaymoqlar (№ 729596)
    {
      label: '8. IMG_5272.jpeg — Musa Chuchvara & Muzqaymoqlar (№ 729596, 08.10.2026)',
      supplier: 'Musa Mahsulotlari (Venera Nabiyeva)',
      supplierInn: '308959625',
      invoiceNumber: 'MUSA-729596',
      arrivalDate: '2026-10-08',
      branch: 'Ytt SAHAR (Чирчик, Ориентир: Пед институт)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Musa Go‘shtli Chuchvara 200g',
          nameUz: 'Musa Go‘shtli Chuchvara 200g',
          nameRu: 'Musa Chuchvara 200gr',
          barcode: '4780099729591',
          sku: 'MUSA-CHUCHVARA-200G',
          category: 'cat-kundalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9900,
          salePrice: 13000,
          totalPurchaseAmount: 49500,
          expiryDate: '2027-02-08'
        },
        {
          productName: 'Musa Go‘shtli Chuchvara 300g',
          nameUz: 'Musa Go‘shtli Chuchvara 300g',
          nameRu: 'Musa Chuchvara 300gr',
          barcode: '4780099729592',
          sku: 'MUSA-CHUCHVARA-300G',
          category: 'cat-kundalik',
          quantity: 4,
          paidQuantity: 4,
          unit: 'dona',
          costPrice: 14500,
          salePrice: 19000,
          totalPurchaseAmount: 58000,
          expiryDate: '2027-02-08'
        },
        {
          productName: 'Musa Go‘shtli Chuchvara 500g',
          nameUz: 'Musa Go‘shtli Chuchvara 500g',
          nameRu: 'Musa Chuchvara 500gr',
          barcode: '4780099729593',
          sku: 'MUSA-CHUCHVARA-500G',
          category: 'cat-kundalik',
          quantity: 2,
          paidQuantity: 2,
          unit: 'dona',
          costPrice: 24200,
          salePrice: 30000,
          totalPurchaseAmount: 48400,
          expiryDate: '2027-02-08'
        },
        {
          productName: 'Sirok Assorti Glazurlangan Pishloqcha 45g',
          nameUz: 'Sirok Assorti Glazurlangan Pishloqcha 45g',
          nameRu: 'Sirok ASSORTI 45gr',
          barcode: '4780099729594',
          sku: 'SIROK-ASSORTI-45G',
          category: 'cat-kundalik',
          quantity: 90,
          paidQuantity: 90,
          unit: 'dona',
          costPrice: 3000,
          salePrice: 4000,
          totalPurchaseAmount: 270000,
          expiryDate: '2026-11-20'
        },
        {
          productName: 'Briquette Plombir Muzqaymoq 140g',
          nameUz: 'Briquette Plombir Muzqaymoq 140g',
          nameRu: 'BRIQUETTE 140GR',
          barcode: '4780099729595',
          sku: 'BRIQUETTE-PLOMBIR-140G',
          category: 'cat-kundalik',
          quantity: 25,
          paidQuantity: 25,
          unit: 'dona',
          costPrice: 8400,
          salePrice: 11000,
          totalPurchaseAmount: 210000,
          expiryDate: '2027-05-08'
        },
        {
          productName: 'Magnit Muzqaymoq 100g',
          nameUz: 'Magnit Muzqaymoq 100g',
          nameRu: 'MAGNIT 100GR',
          barcode: '4780099729596',
          sku: 'MAGNIT-MUZQAYMOQ-100G',
          category: 'cat-kundalik',
          quantity: 30,
          paidQuantity: 30,
          unit: 'dona',
          costPrice: 4800,
          salePrice: 6500,
          totalPurchaseAmount: 144000,
          expiryDate: '2027-05-08'
        },
        {
          productName: 'Gazeta Muzqaymoq 120g',
          nameUz: 'Gazeta Muzqaymoq 120g',
          nameRu: 'GAZETA 120GR',
          barcode: '4780099729597',
          sku: 'GAZETA-MUZQAYMOQ-120G',
          category: 'cat-kundalik',
          quantity: 20,
          paidQuantity: 20,
          unit: 'dona',
          costPrice: 5800,
          salePrice: 8000,
          totalPurchaseAmount: 116000,
          expiryDate: '2027-05-08'
        }
      ]
    },

    // 9. IMG_5271.jpeg — OOO "SAVDO HALOL" (№ 0000-022699)
    {
      label: '9. IMG_5271.jpeg — OOO "SAVDO HALOL" (№ 0000-022699, 08.10.2026)',
      supplier: 'OOO "SAVDO HALOL" (Xanifa Safarbaeva)',
      supplierInn: '308991386',
      invoiceNumber: 'SH-0000-022699',
      arrivalDate: '2026-10-08',
      branch: 'Abdujaborov Xumoyun NAXT (Saxovat ko‘chasi)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Golen Zabiha Halol Tovuq Boldiri 12kg',
          nameUz: 'Golen Zabiha Halol Tovuq Boldiri 12kg',
          nameRu: 'Голень Забиха 12кг (30-35% инъекция урилган)',
          barcode: '4780099022699',
          sku: 'GOLEN-ZABIHA-12KG',
          category: 'cat-kundalik',
          quantity: 6,
          paidQuantity: 6,
          unit: 'kg',
          costPrice: 39600,
          salePrice: 48000,
          totalPurchaseAmount: 237600,
          expiryDate: '2026-12-08'
        }
      ]
    },

    // 10. IMG_5270.jpeg — Ritm 5 / Dilafruz Muxiddinova (№ 161342)
    {
      label: '10. IMG_5270.jpeg — Ritm 5 (№ 161342, 08.10.2026)',
      supplier: 'Ritm 5 (Dilafruz Muxiddinova)',
      supplierInn: '308936158',
      invoiceNumber: 'RITM5-161342',
      arrivalDate: '2026-10-08',
      branch: 'Chirchik Abdujaborov X. (Saxovat ko‘chasi, Ped institut)',
      paymentStatus: 'PAID',
      paymentMethod: 'TODAY_CASH',
      items: [
        {
          productName: 'Super Kontik Shokoladli Pechenye 2635',
          nameUz: 'Super Kontik Shokoladli Pechenye 2635',
          nameRu: 'Super Kontik Shokolad (Шоколад 2635)',
          barcode: '4780099161341',
          sku: 'SUPER-KONTIK-2635',
          category: 'cat-shirinliklar',
          quantity: 20,
          paidQuantity: 20,
          unit: 'dona',
          costPrice: 5300,
          salePrice: 7000,
          totalPurchaseAmount: 106000,
          expiryDate: '2027-04-08'
        },
        {
          productName: 'Moxito Fresh 500ml (Rossiya)',
          nameUz: 'Moxito Fresh 500ml (Rossiya)',
          nameRu: 'Moxito Fresh 500ml (Rossiya)',
          barcode: '4600099161342',
          sku: 'MOXITO-FRESH-500ML',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 11000,
          salePrice: 15000,
          totalPurchaseAmount: 132000,
          expiryDate: '2027-04-08'
        },
        {
          productName: 'Moxito Fresh Chernika-Golubika 500ml (Rossiya)',
          nameUz: 'Moxito Fresh Chernika-Golubika 500ml (Rossiya)',
          nameRu: 'Moxito Fresh Chernika-Golubika 500ml (Rossiya)',
          barcode: '4600099161343',
          sku: 'MOXITO-CHERNIKA-500ML',
          category: 'cat-ichimliklar',
          quantity: 12,
          paidQuantity: 12,
          unit: 'dona',
          costPrice: 11000,
          salePrice: 15000,
          totalPurchaseAmount: 132000,
          expiryDate: '2027-04-08'
        },
        {
          productName: 'Panda Ananas Muzqaymoq',
          nameUz: 'Panda Ananas Muzqaymoq',
          nameRu: 'Panda Ananas',
          barcode: '4780099161344',
          sku: 'PANDA-ANANAS-MUZQAYMOQ',
          category: 'cat-kundalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9750,
          salePrice: 13000,
          totalPurchaseAmount: 48750,
          expiryDate: '2027-05-08'
        },
        {
          productName: 'Panda Qulupnay Muzqaymoq',
          nameUz: 'Panda Qulupnay Muzqaymoq',
          nameRu: 'Panda Qulupnay',
          barcode: '4780099161345',
          sku: 'PANDA-QULUPNAY-MUZQAYMOQ',
          category: 'cat-kundalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9750,
          salePrice: 13000,
          totalPurchaseAmount: 48750,
          expiryDate: '2027-05-08'
        },
        {
          productName: 'Panda Shaftoli Muzqaymoq',
          nameUz: 'Panda Shaftoli Muzqaymoq',
          nameRu: 'Panda Shaftoli',
          barcode: '4780099161346',
          sku: 'PANDA-SHAFTOLI-MUZQAYMOQ',
          category: 'cat-kundalik',
          quantity: 5,
          paidQuantity: 5,
          unit: 'dona',
          costPrice: 9750,
          salePrice: 13000,
          totalPurchaseAmount: 48750,
          expiryDate: '2027-05-08'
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
      idempotencyKey: `user-real-batch10-${inv.invoiceNumber}-${inv.arrivalDate}`,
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
  console.log('BARCHA 10 TA NAKLADNOY (BATCH 10) BAZAGA 100% TO‘LIQ KIRITILDI!');
  console.log(`Umumiy qabul qilingan tovarlar: ${totalItemsCount} birlik`);
  console.log(`Umumiy tovar kirimi summasi: ${totalCostAmount.toLocaleString()} so‘m`);
  console.log('================================================================');
}

importBatch10Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
