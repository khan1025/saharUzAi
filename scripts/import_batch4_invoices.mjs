import fs from 'fs';

async function importBatch4Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — YANGI NAKLADNOYLARNI AVTOMATIK KIRIM QILISH (BATCH 4)');
  console.log('================================================================\n');

  // 1. Authenticate as Super Admin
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

  // Invoices 1 to 10
  const invoices = [
    {
      label: '1. IMG_5338.jpeg — TB24 Sevara / HUMO MARKET (№ d0_161681)',
      supplier: 'TB24 Sevara Ichimliklar (Chirchiq)',
      supplierInn: '307123981',
      invoiceNumber: 'd0_161681',
      arrivalDate: '2026-09-24',
      branch: 'HUMO MARKET (Chirchiq)',
      items: [
        {
          nameUz: 'Moxito Laym 1.5L Gazli Salqin Ichimlik',
          nameRu: 'Мохито Лайм 1.5л',
          barcode: '4780084530018',
          sku: 'MOX-LIME-1500',
          category: 'cat-ichimliklar',
          quantity: 24, // 18 asosiy + 6 bonus
          unit: 'dona',
          costPrice: 3750, // 90,000 / 24
          sellingPrice: 7500,
          totalPurchaseAmount: 90000,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-24',
          description: 'Moxito Laym 1.5L gazlangan ichimlik (3 blok zakaz + 1 blok bepul bonus)'
        },
        {
          nameUz: 'Moxito Qulupnay (Klubnika) 1.5L Gazli Salqin Ichimlik',
          nameRu: 'Мохито Клубника 1.5л',
          barcode: '4780084530025',
          sku: 'MOX-STRAW-1500',
          category: 'cat-ichimliklar',
          quantity: 42, // 36 asosiy + 6 bonus
          unit: 'dona',
          costPrice: 4285, // 180,000 / 42
          sellingPrice: 7500,
          totalPurchaseAmount: 180000,
          imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-24',
          description: 'Moxito Klubnika 1.5L gazlangan ichimlik (6 blok zakaz + 1 blok bepul bonus)'
        },
        {
          nameUz: 'Moxito Ananas 1.5L Gazli Salqin Ichimlik',
          nameRu: 'Мохито Ананас 1.5л',
          barcode: '4780084530032',
          sku: 'MOX-PINE-1500',
          category: 'cat-ichimliklar',
          quantity: 6,
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 7500,
          totalPurchaseAmount: 30000,
          imageUrl: 'https://images.unsplash.com/photo-1546173159-315724a31696?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-24',
          description: 'Moxito Ananas 1.5L gazlangan ichimlik (1 blok)'
        }
      ]
    },
    {
      label: '2. IMG_5337.jpeg — IRISMETOVA MALIKABONU / ADILOV ABDULLA (Ped inst)',
      supplier: 'IRISMETOVA MALIKABONU Gigiyena Mahsulotlari',
      supplierInn: '304918274',
      invoiceNumber: 'MALIKA-20260925-1',
      arrivalDate: '2026-09-25',
      branch: 'Ped institut (Xo‘jalik & Gigiyena)',
      items: [
        {
          nameUz: 'Selen ECONOM Qog‘oz Sochiq (Полотенце 10 метр)',
          nameRu: 'Полотенце Selen ECONOM (10 метр)',
          barcode: '4780083210101',
          sku: 'SELEN-ECONOM-10M',
          category: 'cat-xojalik',
          quantity: 12,
          unit: 'dona',
          costPrice: 8344,
          sellingPrice: 11000,
          totalPurchaseAmount: 100128,
          imageUrl: 'https://images.unsplash.com/photo-1584556812952-905ffd0c611a?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2029-12-31',
          description: 'Selen ECONOM sifatli qogoz sochiq rulon 10 metr'
        },
        {
          nameUz: 'Gala 100 Qog‘oz Salfetka (Салфетки Gala 100)',
          nameRu: 'Салфетки Gala 100',
          barcode: '4780083210118',
          sku: 'SALF-GALA-100',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 3668,
          sellingPrice: 5000,
          totalPurchaseAmount: 36680,
          imageUrl: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2029-12-31',
          description: 'Gala 100 dona qadoqli dasturxon salfetkalari'
        },
        {
          nameUz: 'Polo 50 Qog‘oz Salfetka (Салфетки Polo 50)',
          nameRu: 'Салфетки Polo 50',
          barcode: '4780083210125',
          sku: 'SALF-POLO-50',
          category: 'cat-xojalik',
          quantity: 14,
          unit: 'dona',
          costPrice: 1932,
          sellingPrice: 3000,
          totalPurchaseAmount: 27048,
          imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2029-12-31',
          description: 'Polo 50 dona qadoqli ixcham salfetkalar'
        }
      ]
    },
    {
      label: '3. IMG_5336.jpeg — Love is BANAN-STRAWBERRY (Т/п-Чирчик - ML)',
      supplier: 'Love is Distribyutsiya (ML)',
      supplierInn: '308945612',
      invoiceNumber: 'LOVEIS-20260926-1',
      arrivalDate: '2026-09-26',
      branch: 'Xumoyun Saxar Market Chirchiq',
      items: [
        {
          nameUz: 'Love is Banan-Qulupnay Saqich Blok (20x420g)',
          nameRu: 'Love is БАНАН-КЛУБНИКА 20*420гр',
          barcode: '8690504112345',
          sku: 'LOVE-IS-BAN-STR-BLOK',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'blok',
          costPrice: 40040,
          sellingPrice: 49000,
          totalPurchaseAmount: 40040,
          imageUrl: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-06-30',
          description: 'Love is Banan va Qulupnay ta’mli saqich blok (20x420g), 9% chegirma bilan'
        }
      ]
    },
    {
      label: '4. IMG_5335.jpeg — AiO AlijonOptom / Safina Farid Samir (Bill #VJ-18982)',
      supplier: 'AiO AlijonOptom (Safina Farid Samir)',
      supplierInn: '301298457',
      invoiceNumber: 'VJ-18982',
      arrivalDate: '2026-09-23',
      branch: 'Humoyun (Ilyos) / Ped institut',
      items: [
        {
          nameUz: 'Albom 16 List Rasm Daftari (Albom 16)',
          nameRu: 'Альбом 16 листов',
          barcode: '4780098710011',
          sku: 'AIO-ALBOM-16',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 3500,
          sellingPrice: 5000,
          totalPurchaseAmount: 17500,
          imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: '16 varaqli rasm chizish albomi'
        },
        {
          nameUz: 'Bravo O‘simlik Yog‘i 3L (Bravo 3L)',
          nameRu: 'Масло растительное Bravo 3L',
          barcode: '4780098710028',
          sku: 'AIO-BRAVO-3L',
          category: 'cat-kundalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 38000,
          sellingPrice: 44000,
          totalPurchaseAmount: 76000,
          imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-01',
          description: 'Bravo tozalangan va xidsizlantirilgan kungaboqar yogi 3 litr'
        },
        {
          nameUz: 'Bruni Shokolad Konfet 2kg (Bruni 2kg)',
          nameRu: 'Конфеты Bruni 2кг коробка',
          barcode: '4780098710035',
          sku: 'AIO-BRUNI-2KG',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 100000,
          sellingPrice: 118000,
          totalPurchaseAmount: 100000,
          imageUrl: 'https://images.unsplash.com/photo-1548741487-18d16a14264c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-01',
          description: 'Bruni sifatli shokoladli konfetlar 2kg qadoq'
        },
        {
          nameUz: 'Bruni Shokoladli Qadoq 48 dona (Bruni 48sht)',
          nameRu: 'Шоколад Bruni 48шт',
          barcode: '4780098710042',
          sku: 'AIO-BRUNI-48SHT',
          category: 'cat-shirinliklar',
          quantity: 2,
          unit: 'blok',
          costPrice: 100000,
          sellingPrice: 118000,
          totalPurchaseAmount: 200000,
          imageUrl: 'https://images.unsplash.com/photo-1575372587186-50020b3a7895?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-01',
          description: 'Bruni 48 donali shokoladli blok'
        },
        {
          nameUz: 'Bruni Kopcha Shokolad Konfet (Bruni Kopcha)',
          nameRu: 'Конфеты Bruni Kopcha',
          barcode: '4780098710059',
          sku: 'AIO-BRUNI-KOPCHA',
          category: 'cat-shirinliklar',
          quantity: 18,
          unit: 'dona',
          costPrice: 10500,
          sellingPrice: 13000,
          totalPurchaseAmount: 189000,
          imageUrl: 'https://images.unsplash.com/photo-1526081347589-7fa3cb41b4b2?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-01',
          description: 'Bruni qadoqli shokolad konfeti'
        },
        {
          nameUz: 'Hayot Tozalangan Paxta Yog‘i 10L (Hayot 10L)',
          nameRu: 'Масло Hayot 10л',
          barcode: '4780098710066',
          sku: 'AIO-HAYOT-10L',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 7000,
          sellingPrice: 8500,
          totalPurchaseAmount: 70000,
          imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-01',
          description: 'Hayot tozalangan yog 10L baklajka'
        },
        {
          nameUz: 'Hayot Tozalangan Paxta Yog‘i 5L (Hayot 5L)',
          nameRu: 'Масло Hayot 5л',
          barcode: '4780098710073',
          sku: 'AIO-HAYOT-5L',
          category: 'cat-kundalik',
          quantity: 30,
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 6500,
          totalPurchaseAmount: 150000,
          imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-01',
          description: 'Hayot tozalangan yog 5L baklajka'
        },
        {
          nameUz: 'Mors Dobriy Mevali Ichimlik (Mors Dobriy)',
          nameRu: 'Морс Добрый',
          barcode: '4780098710080',
          sku: 'AIO-MORS-DOBRIY',
          category: 'cat-ichimliklar',
          quantity: 2,
          unit: 'dona',
          costPrice: 21000,
          sellingPrice: 25000,
          totalPurchaseAmount: 42000,
          imageUrl: 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-06-01',
          description: 'Mors Dobriy rezavor mevali tabiiy ichimlik'
        },
        {
          nameUz: 'Orxideya Kungaboqar Yog‘i (Orxideya)',
          nameRu: 'Масло растительное Орхидея',
          barcode: '4780098710097',
          sku: 'AIO-ORXIDEYA-YOG',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 11000,
          sellingPrice: 13500,
          totalPurchaseAmount: 110000,
          imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-01',
          description: 'Orxideya tozalangan sifatli kungaboqar yogi'
        },
        {
          nameUz: 'Paket Qadoqlash 1kg (Paket Kg)',
          nameRu: 'Пакеты упаковочные 1кг',
          barcode: '4780098710103',
          sku: 'AIO-PAKET-KG',
          category: 'cat-xojalik',
          quantity: 1.835,
          unit: 'kg',
          costPrice: 27000,
          sellingPrice: 32000,
          totalPurchaseAmount: 49545,
          imageUrl: 'https://images.unsplash.com/photo-1530587191325-3db32d826c18?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Kilo bilan sotiladigan polietilen savdo paketlari'
        },
        {
          nameUz: 'Sancho Mayonez 900gr (Sancho 900gr)',
          nameRu: 'Майонез Санчо 900гр',
          barcode: '4780098710110',
          sku: 'AIO-SANCHO-900',
          category: 'cat-kundalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 53000,
          sellingPrice: 62000,
          totalPurchaseAmount: 106000,
          imageUrl: 'https://images.unsplash.com/photo-1528750997573-59b89d56f4f7?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-02-01',
          description: 'Sancho 900gr quyuq mayonez sousi'
        },
        {
          nameUz: 'Sennik Oq Qandolat Shirinligi (Sennik Oq)',
          nameRu: 'Сенник Белый кондитерский',
          barcode: '4780098710127',
          sku: 'AIO-SENNIK-OQ',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 12000,
          sellingPrice: 15000,
          totalPurchaseAmount: 12000,
          imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-01',
          description: 'Sennik oq qandolat shirinligi'
        }
      ]
    },
    {
      label: '5. IMG_5334.jpeg — BRAVO MOBILE Aksessuarlar (№ 95075)',
      supplier: 'BRAVO MOBILE Elektronika & Aksessuarlar',
      supplierInn: '309871234',
      invoiceNumber: '95075',
      arrivalDate: '2026-09-22',
      branch: 'Chirchiq Aksessuarlar Bo‘limi (74 DONA)',
      items: [
        {
          nameUz: 'Simli Quloqchin Naushnik Box 1 LSEF BZ',
          nameRu: 'Наушники проводные Box 1 LSEF BZ',
          barcode: '6977479004011',
          sku: 'ACC-EARPHONE-LSEF',
          category: 'cat-xojalik',
          quantity: 15,
          unit: 'dona',
          costPrice: 5451,
          sellingPrice: 15000,
          totalPurchaseAmount: 81765,
          imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Klassik simli quloqchin mikrofon bilan'
        },
        {
          nameUz: 'Uy Quvvatlagich Home Adapter iPhone PD 35W 3PIN',
          nameRu: 'Адаптер iPhone PD 35W 3PIN',
          barcode: '6977479004028',
          sku: 'ACC-CHG-IPH-35W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 27966,
          sellingPrice: 50000,
          totalPurchaseAmount: 139830,
          imageUrl: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'iPhone tezkor zaryadka bloki PD 35W 3PIN'
        },
        {
          nameUz: 'Tezkor Kabel iPhone i17 Orange Silikon',
          nameRu: 'Кабель iPhone i17 Orange',
          barcode: '6977479004035',
          sku: 'ACC-CAB-IPH-ORG',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 7110,
          sellingPrice: 20000,
          totalPurchaseAmount: 35550,
          imageUrl: 'https://images.unsplash.com/photo-1609081219090-a6d8173087ec?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Chidamli silikon zaryad kabeli iPhone uchun'
        },
        {
          nameUz: 'Tezkor Kabel IMS-C35-CC 65W Type-C to Type-C',
          nameRu: 'Кабель IMS-C35-CC 65W Type-C',
          barcode: '6977479004935',
          sku: 'ACC-CAB-IMS-65W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 7940,
          sellingPrice: 20000,
          totalPurchaseAmount: 39698,
          imageUrl: 'https://images.unsplash.com/photo-1544816155-12df9643f363?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Type-C to Type-C 65W tezkor quvvatlash kabeli'
        },
        {
          nameUz: 'Simsiz Quloqchin Airbuds IMS-ET032 Black',
          nameRu: 'Беспроводные наушники Airbuds IMS-ET032 Black',
          barcode: '6977479004706',
          sku: 'ACC-BUDS-ET032',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 54866,
          sellingPrice: 99000,
          totalPurchaseAmount: 109731,
          imageUrl: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Bluetooth simsiz naushnik qora rang'
        },
        {
          nameUz: 'Simsiz Quloqchin Airbuds IMS-FT040 White',
          nameRu: 'Беспроводные наушники Airbuds IMS-FT040 White',
          barcode: '6977479004775',
          sku: 'ACC-BUDS-FT040',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 51429,
          sellingPrice: 95000,
          totalPurchaseAmount: 102858,
          imageUrl: 'https://images.unsplash.com/photo-1606220588913-b3aacb4d2f46?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Bluetooth simsiz naushnik oq rang'
        },
        {
          nameUz: 'Simsiz Quloqchin Airbuds IMS-ET041 White/Black',
          nameRu: 'Беспроводные наушники Airbuds IMS-ET041',
          barcode: '6977479004782',
          sku: 'ACC-BUDS-ET041',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 47045,
          sellingPrice: 89000,
          totalPurchaseAmount: 94089,
          imageUrl: 'https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Ixcham simsiz naushnik'
        },
        {
          nameUz: 'Simsiz Quloqchin Airbuds IMS-E2011 Pro Stereo',
          nameRu: 'Наушники Airbuds IMS-E2011 Pro',
          barcode: '6977479001262',
          sku: 'ACC-BUDS-E2011',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 88520,
          sellingPrice: 149000,
          totalPurchaseAmount: 177039,
          imageUrl: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Yuqori sifatli Hi-Fi simsiz quloqchin'
        },
        {
          nameUz: 'Simsiz Quloqchin Airbuds IMS-E2014 ANC Bass',
          nameRu: 'Наушники Airbuds IMS-E2014 ANC',
          barcode: '6977479001293',
          sku: 'ACC-BUDS-E2014',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 92549,
          sellingPrice: 159000,
          totalPurchaseAmount: 185097,
          imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Shovqinni bekor qiluvchi ANC Airbuds'
        },
        {
          nameUz: 'Kabel WiWU Classic 100W 1.2M Fast Charge (Wi-C008)',
          nameRu: 'Кабель WiWU Classic 100W',
          barcode: '6976195091359',
          sku: 'ACC-CAB-WIWU-100W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 20145,
          sellingPrice: 38000,
          totalPurchaseAmount: 100725,
          imageUrl: 'https://images.unsplash.com/photo-1544816155-12df9643f363?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Original WiWU 100W Type-C tezkor kabel'
        },
        {
          nameUz: 'Home Adapter iPhone PD 2Pin 20W Fast Charger',
          nameRu: 'Адаптер iPhone PD 20W 2Pin',
          barcode: '6977479004042',
          sku: 'ACC-CHG-IPH-20W',
          category: 'cat-xojalik',
          quantity: 4,
          unit: 'dona',
          costPrice: 11850,
          sellingPrice: 25000,
          totalPurchaseAmount: 47400,
          imageUrl: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: '20W PD iPhone tez zaryadlovchi golovka'
        },
        {
          nameUz: 'Quvvatlagich Blok Charger Mi 33W 2-in-1 Dual Port',
          nameRu: 'Адаптер Charger Mi 33W 2-in-1',
          barcode: '6977479004059',
          sku: 'ACC-CHG-MI-33W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 16590,
          sellingPrice: 35000,
          totalPurchaseAmount: 82950,
          imageUrl: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Mi 33W tezkor adapter ikkitalik port bilan'
        },
        {
          nameUz: 'Quvvatlagich Blok Charger Mi 67W 2-in-1 Super Fast',
          nameRu: 'Адаптер Charger Mi 67W 2-in-1',
          barcode: '6977479004066',
          sku: 'ACC-CHG-MI-67W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 17775,
          sellingPrice: 38000,
          totalPurchaseAmount: 88875,
          imageUrl: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Mi 67W super tez zaryad adapteri'
        },
        {
          nameUz: 'Original Kabel Samsung S26 ORG 1.8m Type-C',
          nameRu: 'Кабель Samsung S26 ORG 1.8m',
          barcode: '6977479004073',
          sku: 'ACC-CAB-SAM-S26',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 18012,
          sellingPrice: 35000,
          totalPurchaseAmount: 90060,
          imageUrl: 'https://images.unsplash.com/photo-1609081219090-a6d8173087ec?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Samsung original 1.8 metr Type-C kabel'
        },
        {
          nameUz: 'Kabel BC 16 iP7 20W C-to-Lightning Fast Cable',
          nameRu: 'Кабель BC 16 iP7 20W',
          barcode: '6977479004080',
          sku: 'ACC-CAB-BC16-20W',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 8532,
          sellingPrice: 20000,
          totalPurchaseAmount: 42660,
          imageUrl: 'https://images.unsplash.com/photo-1544816155-12df9643f363?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Lightning to Type-C 20W kabel'
        },
        {
          nameUz: 'Charger iPhone PD 2Pin 25W Yashil Qadoq Green',
          nameRu: 'Адаптер iPhone PD 2Pin 25W Green',
          barcode: '6977479004097',
          sku: 'ACC-CHG-IPH-25W-GRN',
          category: 'cat-xojalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 16590,
          sellingPrice: 35000,
          totalPurchaseAmount: 82950,
          imageUrl: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'iPhone 25W tezkor adapter yashil quti'
        }
      ]
    },
    {
      label: '6. IMG_5333.jpeg — GORILLA ENERGY (№ BV-CH000102077)',
      supplier: 'GORILLA ENERGY Distribyutsiya',
      supplierInn: '307849120',
      invoiceNumber: 'BV-CH000102077',
      arrivalDate: '2026-09-26',
      branch: 'YTT ABDIJABBAROV XUMOYUN TOHIR O‘G‘LI (Chirchik)',
      items: [
        {
          nameUz: 'Gorilla Energetik Ichimlik Klassicheskaya KZ 0.45L (temir banka)',
          nameRu: 'ГОРИЛЛА Классическая KZ ж/б 0.45л',
          barcode: '4870022003305',
          sku: 'GORILLA-CLASSIC-450',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 9996,
          sellingPrice: 13000,
          totalPurchaseAmount: 239904,
          imageUrl: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-09-01',
          description: 'Gorilla Classic baquvvat energetik ichimlik 0.45L banka (1 blok = 24 dona)'
        }
      ]
    },
    {
      label: '7. IMG_5332.jpeg — AiO AlijonOptom (Bill #VJ-19176)',
      supplier: 'AiO AlijonOptom (Safina Farid Samir)',
      supplierInn: '301298457',
      invoiceNumber: 'VJ-19176',
      arrivalDate: '2026-09-29',
      branch: 'Humoyun (Ilyos) / Chirchiq',
      items: [
        {
          nameUz: 'Mexanik Qo‘l Nasosi (Nasos)',
          nameRu: 'Насос механический ручной',
          barcode: '4780098710202',
          sku: 'AIO-NASOS-MEX',
          category: 'cat-xojalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 16000,
          sellingPrice: 24000,
          totalPurchaseAmount: 16000,
          imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Universal qol nasosi'
        },
        {
          nameUz: 'Yumos Konditsioner Matolar Uchun 1440ml (Yumosh 1440ml)',
          nameRu: 'Кондиционер для белья Yumos 1440ml',
          barcode: '8690637854123',
          sku: 'YUMOS-CONFORT-1440',
          category: 'cat-xojalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 56000,
          sellingPrice: 68000,
          totalPurchaseAmount: 56000,
          imageUrl: 'https://images.unsplash.com/photo-1585670270608-b404fb880c71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-09-01',
          description: 'Yumos xushboy mato yumshatgich konditsioner 1440ml'
        }
      ]
    },
    {
      label: '8. IMG_5330.jpeg — Montella Daily Gazlanmagan Suv (№ 387121)',
      supplier: 'Montella Daily Suv Distribyutsiya',
      supplierInn: '306789123',
      invoiceNumber: '387121',
      arrivalDate: '2026-09-26',
      branch: 'Toshkent viloyati Chirchiq shahri ximpasolka (ABDIJABBAROV XUMOYUN)',
      items: [
        {
          nameUz: 'Montella Daily Gazlanmagan Ichimlik Suvi 0.5L (blokda 12 dona)',
          nameRu: 'Вода Montella Daily негазированная 0.5л',
          barcode: '4780077881122',
          sku: 'MONT-DAILY-05L',
          category: 'cat-ichimliklar',
          quantity: 120, // 10 blok x 12 dona
          unit: 'dona',
          costPrice: 2500,
          sellingPrice: 3500,
          totalPurchaseAmount: 300000,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-09-01',
          description: 'Montella Daily toza tabiiy buloq suvi 0.5L (10 blok = 120 dona)'
        }
      ]
    },
    {
      label: '9. IMG_5329.jpeg — Sektor 1 Saydullo Tulqinboyev / Go‘sht va Kolbasa (26.09.2026)',
      supplier: 'Sektor 1 Saydullo Tulqinboyev Go‘sht & Kolbasa Baza',
      supplierInn: '302456789',
      invoiceNumber: 'SAYDULLO-20260926-1',
      arrivalDate: '2026-09-26',
      branch: 'ABDIJABBAROV XUMOYUN TOHIR O‘G‘LI (Chirchiq)',
      items: [
        {
          nameUz: 'P/k Moskovskaya AT Kolbasa 0.73kg',
          nameRu: 'Колбаса п/к Московская АТ 0.73кг',
          barcode: '4780056123019',
          sku: 'KOLB-MOSK-073',
          category: 'cat-kundalik',
          quantity: 0.6,
          unit: 'kg',
          costPrice: 88761,
          sellingPrice: 110000,
          totalPurchaseAmount: 53257,
          imageUrl: 'https://images.unsplash.com/photo-1624726175512-19b9baf9fbd1?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-11-26',
          description: 'Moskovskaya yarim dudlangan navli kolbasa'
        },
        {
          nameUz: 'P/k Chimkentskaya Shodlik v/u Kolbasa 0.2kg',
          nameRu: 'Колбаса п/к Чимкентская Шодлик в/у 0.2кг',
          barcode: '4780056123026',
          sku: 'KOLB-CHIMK-02',
          category: 'cat-kundalik',
          quantity: 1.1,
          unit: 'kg',
          costPrice: 32413,
          sellingPrice: 42000,
          totalPurchaseAmount: 35655,
          imageUrl: 'https://images.unsplash.com/photo-1595257841889-eca2678454e2?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-11-26',
          description: 'Chimkentskaya Shodlik sifatli kolbasa vakuumni qadoqda'
        },
        {
          nameUz: 'P/k Krakovskaya Sara Gazli Qadoq 2kg',
          nameRu: 'Колбаса п/к Краковская Сара 2кг',
          barcode: '4780056123033',
          sku: 'KOLB-KRAK-2KG',
          category: 'cat-kundalik',
          quantity: 3.9,
          unit: 'kg',
          costPrice: 41686,
          sellingPrice: 52000,
          totalPurchaseAmount: 162579,
          imageUrl: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-11-26',
          description: 'Krakovskaya Sara dudlangan kolbasa gaz qadoqda'
        }
      ]
    },
    {
      label: '10. IMG_5328.jpeg — AiO AlijonOptom (Bill #VJ-19108)',
      supplier: 'AiO AlijonOptom (Safina Farid Samir)',
      supplierInn: '301298457',
      invoiceNumber: 'VJ-19108',
      arrivalDate: '2026-09-26',
      branch: 'Ilyos Ped Institut / Chirchiq',
      items: [
        {
          nameUz: 'Bounty Shokoladli Batonchik (Bounty)',
          nameRu: 'Батончик Bounty шоколадный',
          barcode: '5000159461122',
          sku: 'CHOC-BOUNTY-ORIG',
          category: 'cat-shirinliklar',
          quantity: 15,
          unit: 'dona',
          costPrice: 8000,
          sellingPrice: 10000,
          totalPurchaseAmount: 120000,
          imageUrl: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-08-01',
          description: 'Bounty kokosli mashhur shokolad batonchik'
        },
        {
          nameUz: 'Snickers Shokoladli Batonchik 50g',
          nameRu: 'Батончик Snickers 50г',
          barcode: '5000159462211',
          sku: 'CHOC-SNICKERS-50G',
          category: 'cat-shirinliklar',
          quantity: 15,
          unit: 'dona',
          costPrice: 7000,
          sellingPrice: 9000,
          totalPurchaseAmount: 105000,
          imageUrl: 'https://images.unsplash.com/photo-1548741487-18d16a14264c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-08-01',
          description: 'Snickers yeryongoqli baquvvat shokolad 50g'
        },
        {
          nameUz: 'Snickers Shokoladli Super Batonchik 75g',
          nameRu: 'Батончик Snickers Super 75г',
          barcode: '5000159462228',
          sku: 'CHOC-SNICKERS-75G',
          category: 'cat-shirinliklar',
          quantity: 15,
          unit: 'dona',
          costPrice: 10500,
          sellingPrice: 13000,
          totalPurchaseAmount: 157500,
          imageUrl: 'https://images.unsplash.com/photo-1548741487-18d16a14264c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-08-01',
          description: 'Snickers Super katta hajm 75g'
        },
        {
          nameUz: 'Twix Shokoladli Peçenye Kichkina',
          nameRu: 'Печенье Twix мини',
          barcode: '5000159463317',
          sku: 'CHOC-TWIX-KICHKINA',
          category: 'cat-shirinliklar',
          quantity: 15,
          unit: 'dona',
          costPrice: 8000,
          sellingPrice: 10000,
          totalPurchaseAmount: 120000,
          imageUrl: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-08-01',
          description: 'Twix karamelli qarsildoq pechenye'
        },
        {
          nameUz: 'Zizi Mevali Saqich 200 dona (Zizi 200sht)',
          nameRu: 'Жвачка Zizi 200шт банка',
          barcode: '8690504998811',
          sku: 'GUM-ZIZI-200SHT',
          category: 'cat-shirinliklar',
          quantity: 3,
          unit: 'quti',
          costPrice: 44000,
          sellingPrice: 55000,
          totalPurchaseAmount: 132000,
          imageUrl: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-09-01',
          description: 'Zizi sharsimon mevali saqich 200 donali banka'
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
      idempotencyKey: `user-inv-batch4-${inv.invoiceNumber}-${inv.arrivalDate}`,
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

importBatch4Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
