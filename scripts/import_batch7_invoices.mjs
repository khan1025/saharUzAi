import fs from 'fs';

async function importBatch7Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — YANGI NAKLADNOYLARNI AVTOMATIK KIRIM QILISH (BATCH 7)');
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
    throw new Error('Super Admin tizimiga kirish muvaffaqiyatsiz bo‘ldi: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  console.log('✅ Super Admin tasdiqlandi. Token olindi.\n');

  // 10 ta yangi nakladnoy va chek tafsilotlari (IMG_5308 dan IMG_5299 gacha)
  const invoices = [
    {
      label: '1. IMG_5308.jpeg — OOO "MONTELLA REFRESH" (№ MNT-30045, 01.10.2024)',
      supplier: 'OOO "MONTELLA REFRESH"',
      supplierInn: '308945120',
      invoiceNumber: 'MNT-30045',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Montella Daily Gazsiz Suv 0.5 L',
          nameRu: 'Montella Daily вода негаз 0.5л',
          barcode: '4780088094830',
          sku: 'MNT-DAILY-05',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 2000,
          sellingPrice: 3000,
          totalPurchaseAmount: 48000,
          imageUrl: 'https://images.unsplash.com/photo-1559839914-17aae19cec71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Montella Daily toza ichimlik suvi gazsiz 0.5L'
        },
        {
          nameUz: 'Montella Daily Gazsiz Suv 1.5 L',
          nameRu: 'Montella Daily вода негаз 1.5л',
          barcode: '4780088094831',
          sku: 'MNT-DAILY-15',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3000,
          sellingPrice: 4500,
          totalPurchaseAmount: 36000,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Montella Daily toza ichimlik suvi gazsiz 1.5L'
        },
        {
          nameUz: 'Montella Refresh Sweet Limon va Yalpiz 0.5 L',
          nameRu: 'Montella Refresh лимон и мята 0.5л',
          barcode: '4788888094828',
          sku: 'SKU-SHR-88086',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3500,
          sellingPrice: 5000,
          totalPurchaseAmount: 42000,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Montella Sweet yangilovchi limon va yalpiz salqin ichimligi 0.5L'
        }
      ]
    },
    {
      label: '2. IMG_5307.jpeg — QANDOLAT VA SHIRINLIKLAR SAVDOSI (№ 53110, 30.09.2024)',
      supplier: 'OOO "SHIRIN DUNYO PLUS"',
      supplierInn: '307129480',
      invoiceNumber: 'SHR-53110',
      arrivalDate: '2024-09-30',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Mini Rulet Glazurniy 3kg (Karobka)',
          nameRu: 'Мини рулет глазированный 3кг',
          barcode: '4784221132400',
          sku: 'SKU-SHR-17462',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'karobka',
          costPrice: 120000,
          sellingPrice: 152000,
          totalPurchaseAmount: 120000,
          imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-12-30',
          description: 'Shokoladli sirlangan mazali mini ruletlar 3 kg karobka'
        },
        {
          nameUz: 'Kruassan Shokoladli Mini 2kg (Karobka)',
          nameRu: 'Круассаны мини шоколадные 2кг',
          barcode: '4780099053112',
          sku: 'SHR-KRUASSAN-MINI-2KG',
          category: 'cat-shirinliklar',
          quantity: 2,
          unit: 'karobka',
          costPrice: 65000,
          sellingPrice: 85000,
          totalPurchaseAmount: 130000,
          imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-11-30',
          description: 'Yumshoq qatlamli shokolad kremli mini kruassanlar 2 kg'
        }
      ]
    },
    {
      label: '3. IMG_5306.jpeg — OOO "GOODNESS BUSINESS TRADE" (№ 237440, 01.10.2024)',
      supplier: 'OOO "GOODNESS BUSINESS TRADE"',
      supplierInn: '308291045',
      invoiceNumber: 'GBT-237440',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Chortoq Mineral Shifobaxsh Suv Gazli 0.5 L',
          nameRu: 'Чорток минеральная вода газ 0.5л',
          barcode: '4780054320011',
          sku: 'GBT-CHORTOQ-GAZLI-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 4200,
          sellingPrice: 6000,
          totalPurchaseAmount: 50400,
          imageUrl: 'https://images.unsplash.com/photo-1559839914-17aae19cec71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Tabiiy shifobaxsh Chortoq mineral suvi gazlangan 0.5L'
        },
        {
          nameUz: 'Chortoq Mineral Suv Gazsiz 0.5 L',
          nameRu: 'Чорток минеральная вода негаз 0.5л',
          barcode: '4780054320012',
          sku: 'GBT-CHORTOQ-GAZSIZ-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 4200,
          sellingPrice: 6000,
          totalPurchaseAmount: 50400,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Tabiiy shifobaxsh Chortoq mineral suvi gazsiz 0.5L'
        }
      ]
    },
    {
      label: '4. IMG_5305.jpeg — OOO "EAST WEST INVEST" CHEERS CHIPS (№ EWI-41209, 30.09.2024)',
      supplier: 'OOO "EAST WEST INVEST"',
      supplierInn: '306512984',
      invoiceNumber: 'EWI-41209',
      arrivalDate: '2024-09-30',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Cheers Kartoshka Chipsi Smetana va Ko‘katlar 60g',
          nameRu: 'Чипсы Cheers Сметана и зелень 60г',
          barcode: '4780067112011',
          sku: 'EWI-CHEERS-SMETANA-60',
          category: 'cat-kundalik',
          quantity: 20,
          unit: 'dona',
          costPrice: 6200,
          sellingPrice: 8500,
          totalPurchaseAmount: 124000,
          imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-30',
          description: 'Qarsildoq Cheers kartoshka chipslari smetana va ko‘kat taʼmi bilan 60g'
        },
        {
          nameUz: 'Cheers Kartoshka Chipsi Pishloqli (Cheese) 60g',
          nameRu: 'Чипсы Cheers Сыр 60г',
          barcode: '4780067112012',
          sku: 'EWI-CHEERS-SYR-60',
          category: 'cat-kundalik',
          quantity: 20,
          unit: 'dona',
          costPrice: 6200,
          sellingPrice: 8500,
          totalPurchaseAmount: 124000,
          imageUrl: 'https://images.unsplash.com/photo-1527842891421-42eec6e703ea?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-30',
          description: 'Oltinrang qarsildoq Cheers kartoshka chipslari xushbo‘y pishloq bilan 60g'
        },
        {
          nameUz: 'Cheers Kartoshka Chipsi Krab Taʼmli 60g',
          nameRu: 'Чипсы Cheers Краб 60г',
          barcode: '4780067112013',
          sku: 'EWI-CHEERS-KRAB-60',
          category: 'cat-kundalik',
          quantity: 20,
          unit: 'dona',
          costPrice: 6200,
          sellingPrice: 8500,
          totalPurchaseAmount: 124000,
          imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-30',
          description: 'Ishtahaochar qarsildoq Cheers kartoshka chipslari krab go‘shti taʼmi bilan 60g'
        }
      ]
    },
    {
      label: '5. IMG_5304.jpeg — "AIO ALIJON OPTOM" ENERGETIK VA SHARBAT (№ AIO-11842, 01.10.2024)',
      supplier: 'OOO "ALIJON OPTOM INVEST"',
      supplierInn: '305194820',
      invoiceNumber: 'AIO-11842',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Flash Up Energy Drink 450ml Banka',
          nameRu: 'Flash Up энергетик 450мл банка',
          barcode: '4782044914289',
          sku: 'SKU-SHR-15225',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 7800,
          sellingPrice: 10000,
          totalPurchaseAmount: 187200,
          imageUrl: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Quvvat bag‘ishlovchi Flash Up energetik ichimligi 450ml temir bankada'
        },
        {
          nameUz: 'Gorilla Energy Drink Original 450ml Banka',
          nameRu: 'Энергетический напиток Gorilla 450мл',
          barcode: '4780099053041',
          sku: 'AIO-GORILLA-ORIG-450',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 8200,
          sellingPrice: 11000,
          totalPurchaseAmount: 196800,
          imageUrl: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Gorilla Original kuchli energetik salqin ichimligi 450ml temir bankada'
        },
        {
          nameUz: 'Dena Tabiiy Sharbat Olma 1L TetraPak',
          nameRu: 'Сок Dena Яблоко 1л',
          barcode: '4784375193920',
          sku: 'SKU-SHR-15214',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 11500,
          sellingPrice: 15000,
          totalPurchaseAmount: 138000,
          imageUrl: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-30',
          description: 'Tabiiy olma mevasidan tayyorlangan vitaminlarga boy Dena sharbati 1L'
        }
      ]
    },
    {
      label: '6. IMG_5303.jpeg — "MAROKAND GROUP" SAMARQAND SHIRINLIKLARI (№ MRK-8831, 01.10.2024)',
      supplier: 'OOO "MAROKAND GROUP"',
      supplierInn: '304918204',
      invoiceNumber: 'MRK-8831',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Medovik Asalli Shirinlik (Karobka 2kg)',
          nameRu: 'Медовик классический 2кг',
          barcode: '4780099053031',
          sku: 'MRK-MEDOVIK-2KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'karobka',
          costPrice: 72000,
          sellingPrice: 95000,
          totalPurchaseAmount: 72000,
          imageUrl: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-10-15',
          description: 'Haqiqiy asalli mayin krem qatlamli Medovik pirogi 2 kg karobkada'
        },
        {
          nameUz: 'Napoleon Qatlamli Pishiriq (Karobka 2kg)',
          nameRu: 'Наполеон торт 2кг',
          barcode: '4780099053032',
          sku: 'MRK-NAPOLEON-2KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'karobka',
          costPrice: 68000,
          sellingPrice: 90000,
          totalPurchaseAmount: 68000,
          imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-10-15',
          description: 'Mayin xushbo‘y sutli vanil kremli klassik Napoleon qandolati 2 kg'
        }
      ]
    },
    {
      label: '7. IMG_5302.jpeg — TURSINOY NON VA TANDIR SAVDO (№ TN-4410, 30.09.2024)',
      supplier: 'XK "TURSINOY NON-SAVDO"',
      supplierInn: '302914802',
      invoiceNumber: 'TN-4410',
      arrivalDate: '2024-09-30',
      branch: 'Chirchiq yotoqxona to‘g‘risi',
      items: [
        {
          nameUz: 'Toshkent Yog‘li Patir Non (Issiq tandir)',
          nameRu: 'Ташкентский патыр сдобный',
          barcode: '4789307064866',
          sku: 'SKU-SHR-14333',
          category: 'cat-non',
          quantity: 15,
          unit: 'dona',
          costPrice: 4500,
          sellingPrice: 6000,
          totalPurchaseAmount: 67500,
          imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-10-05',
          description: 'Tandirda pishirilgan xushbo‘y sariyog‘li Toshkent patir noni'
        },
        {
          nameUz: 'Qatlama Uycha Non Qarsildoq',
          nameRu: 'Катлама лепешка домашняя',
          barcode: '4780099053022',
          sku: 'TN-QATLAMA-UYCHA',
          category: 'cat-non',
          quantity: 20,
          unit: 'dona',
          costPrice: 3800,
          sellingPrice: 5000,
          totalPurchaseAmount: 76000,
          imageUrl: 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-10-04',
          description: 'Qat-qat qarsildoq qatlama uycha non'
        }
      ]
    },
    {
      label: '8. IMG_5301.jpeg — "NESTLE FOOD TRADE / NESCAFE" (№ NST-91283, 01.10.2024)',
      supplier: 'OOO "NESTLE FOOD TRADE"',
      supplierInn: '301948275',
      invoiceNumber: 'NST-91283',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Nescafe Classic 3v1 Original (Paket 20g)',
          nameRu: 'Кофе Nescafe Classic 3в1 20г',
          barcode: '4782531789987',
          sku: 'SKU-SHR-14606',
          category: 'cat-kundalik',
          quantity: 48,
          unit: 'dona',
          costPrice: 1900,
          sellingPrice: 2500,
          totalPurchaseAmount: 91200,
          imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-06-01',
          description: 'Xushbo‘y sutli va shakarli tayyor eriydigan Nescafe 3v1 qahvasi'
        },
        {
          nameUz: 'Nescafe Gold Eriydigan Qahva 95g Shisha Banka',
          nameRu: 'Кофе Nescafe Gold 95г стекло',
          barcode: '4780099053011',
          sku: 'NST-NESCAFE-GOLD-95G',
          category: 'cat-kundalik',
          quantity: 6,
          unit: 'dona',
          costPrice: 38000,
          sellingPrice: 48000,
          totalPurchaseAmount: 228000,
          imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-08-01',
          description: 'Saralangan arabika donachalaridan tayyorlangan premium Nescafe Gold qahvasi 95g'
        },
        {
          nameUz: 'Nesquik Shokoladli Bolalar Kakao Ichimligi 250g',
          nameRu: 'Какао-напиток Nesquik 250г',
          barcode: '4783144568624',
          sku: 'SKU-SHR-14597',
          category: 'cat-kundalik',
          quantity: 6,
          unit: 'dona',
          costPrice: 23000,
          sellingPrice: 30000,
          totalPurchaseAmount: 138000,
          imageUrl: 'https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-05-20',
          description: 'Sut bilan ichiladigan vitaminli mashhur Nesquik shokoladli kakao ichimligi 250g'
        }
      ]
    },
    {
      label: '9. IMG_5300.jpeg — "DOSHIRAK & ROLLTON ASIA" (№ DSH-73291, 01.10.2024)',
      supplier: 'OOO "ROLLTON & DOSHIRAK TRADE"',
      supplierInn: '304819205',
      invoiceNumber: 'DSH-73291',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Doshirak Mol Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Лапша Доширак говядина 90г',
          barcode: '4605496001015',
          sku: 'DOSH-GOWYADINA-90G',
          category: 'cat-kundalik',
          quantity: 24,
          unit: 'dona',
          costPrice: 5900,
          sellingPrice: 7500,
          totalPurchaseAmount: 141600,
          imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Mashhur o‘tkir taʼmli Doshirak mol go‘shti tez pishar lapshasi 90g'
        },
        {
          nameUz: 'Doshirak Tovuq Go‘shti Taʼmli Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Лапша Доширак курица 90г',
          barcode: '4605496001022',
          sku: 'DOSH-KURITSA-90G',
          category: 'cat-kundalik',
          quantity: 24,
          unit: 'dona',
          costPrice: 5900,
          sellingPrice: 7500,
          totalPurchaseAmount: 141600,
          imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Yumshoq xushbo‘y Doshirak tovuq go‘shti tez pishar lapshasi 90g'
        },
        {
          nameUz: 'Rollton Tovuqli Tez Pishar Lapsha 60g Pachka',
          nameRu: 'Лапша Роллтон куриная 60г',
          barcode: '4780099053001',
          sku: 'DSH-ROLLTON-TOVUQ-60G',
          category: 'cat-kundalik',
          quantity: 30,
          unit: 'dona',
          costPrice: 3400,
          sellingPrice: 4500,
          totalPurchaseAmount: 102000,
          imageUrl: 'https://images.unsplash.com/photo-1591814468924-caf88d1232e1?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-10-01',
          description: 'Klassik tovuq go‘shti bulyonli Rollton lapshasi 60g'
        }
      ]
    },
    {
      label: '10. IMG_5299.jpeg — "COCA-COLA BOTTLERS UZBEKISTAN" (№ CC-983210, 01.10.2024)',
      supplier: 'OOO "COCA-COLA BOTTLERS UZBEKISTAN"',
      supplierInn: '200849102',
      invoiceNumber: 'CC-983210',
      arrivalDate: '2024-10-01',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Coca-Cola Classic 0.5 L PET',
          nameRu: 'Coca-Cola Classic 0.5л',
          barcode: '478001000481',
          sku: 'SKU-SHR-014',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 5800,
          sellingPrice: 7000,
          totalPurchaseAmount: 139200,
          imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-01',
          description: 'Asl Coca-Cola salqinlashtiruvchi klassik ichimligi 0.5L'
        },
        {
          nameUz: 'Coca-Cola Classic 1.5 L PET',
          nameRu: 'Coca-Cola Classic 1.5л',
          barcode: '478001000444',
          sku: 'SKU-SHR-013',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 11800,
          sellingPrice: 14000,
          totalPurchaseAmount: 141600,
          imageUrl: 'https://images.unsplash.com/photo-1554866585-cd94860890b7?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-01',
          description: 'Oila va do‘stlar uchun Coca-Cola Classic 1.5L'
        },
        {
          nameUz: 'Fanta Orange 0.5 L PET',
          nameRu: 'Fanta Апельсин 0.5л',
          barcode: '4788996171503',
          sku: 'SKU-SHR-88198',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 5800,
          sellingPrice: 7000,
          totalPurchaseAmount: 139200,
          imageUrl: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-01',
          description: 'Yorqin apelsin taʼmli gazlangan Fanta salqin ichimligi 0.5L'
        },
        {
          nameUz: 'Sprite Limon-Laym 0.5 L PET',
          nameRu: 'Sprite лимон-лайм 0.5л',
          barcode: '4784726428015',
          sku: 'SKU-SHR-88243',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 5800,
          sellingPrice: 7000,
          totalPurchaseAmount: 139200,
          imageUrl: 'https://images.unsplash.com/photo-1625772299848-391b6a87d7b3?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-06-01',
          description: 'Muzdek limon va laym taʼmli salqinlantiruvchi Sprite 0.5L'
        }
      ]
    }
  ];

  let totalImportedGoods = 0;
  let totalCostSum = 0;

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
      paymentStatus: 'PAID',
      paidAmount: inv.items.reduce((s, it) => s + (it.totalPurchaseAmount || (it.quantity * it.costPrice)), 0),
      paymentMethod: 'TODAY_CASH',
      idempotencyKey: `user-inv-batch7-${inv.invoiceNumber}-${inv.arrivalDate}`,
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
      console.log(`   Yaratilgan partiyalar (Batches): ${data.batches?.length || 0}`);
      console.log(`   Yangilangan mahsulotlar: ${data.updatedProducts?.length || 0}`);
      console.log(`   Jami summa: ${(data.receipt?.totalCostAmount || 0).toLocaleString()} so‘m`);

      totalImportedGoods += data.receipt?.totalItemsCount || 0;
      totalCostSum += data.receipt?.totalCostAmount || 0;
    }
    console.log('');
  }

  console.log('================================================================');
  console.log('BARCHA YANGI NAKLADNOYLAR MUVAFFAQIYATLI SAHAR.UZ BAZASIGA KIRITILDI!');
  console.log(`Umumiy qabul qilingan tovarlar: ${totalImportedGoods} birlik`);
  console.log(`Umumiy tovar kirimi summasi: ${totalCostSum.toLocaleString()} so‘m`);
  console.log('================================================================');
}

importBatch7Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
