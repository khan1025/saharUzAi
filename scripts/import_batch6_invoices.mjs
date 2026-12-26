import fs from 'fs';

async function importBatch6Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — YANGI NAKLADNOYLARNI AVTOMATIK KIRIM QILISH (BATCH 6)');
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

  // 10 ta yangi nakladnoy va chek tafsilotlari (IMG_5318 dan IMG_5309 gacha)
  const invoices = [
    {
      label: '1. IMG_5318.jpeg — DARA TUXUM (№ 185, 27.09.2024)',
      supplier: 'DARA / DORI-DARMON Savdo',
      supplierInn: '307849120',
      invoiceNumber: 'DARA-185',
      arrivalDate: '2024-09-27',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Tuxum Yangi Oq (Dara 1 karobka)',
          nameRu: 'Яйцо куриное столовое (Дара)',
          barcode: '4780099018501',
          sku: 'DARA-TUXUM-YANGI',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'karobka',
          costPrice: 375000,
          sellingPrice: 420000,
          totalPurchaseAmount: 375000,
          imageUrl: 'https://images.unsplash.com/photo-1506976785307-8732e854ad03?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2024-10-27',
          description: 'Yangi yetishtirilgan tovuq tuxumi (DARA korxonasi)'
        }
      ]
    },
    {
      label: '2. IMG_5317.jpeg — OOO "FAMILY GROUP TRADE" (№ 646960, 27.09.2024)',
      supplier: 'OOO "FAMILY GROUP TRADE"',
      supplierInn: '309855142',
      invoiceNumber: 'FGT-646960',
      arrivalDate: '2024-09-27',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Family AirPET Suv Gazsiz 0.5 L',
          nameRu: 'Family AirPET негаз 0.5л',
          barcode: '478001000101',
          sku: 'FGT-AIRPET-05',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 2000,
          sellingPrice: 2500,
          totalPurchaseAmount: 48000,
          imageUrl: 'https://images.unsplash.com/photo-1559839914-17aae19cec71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'Toza ichimlik suvi Family AirPET gazsiz 0.5L'
        },
        {
          nameUz: 'Family AirPET Suv Gazsiz 1.0 L',
          nameRu: 'Family AirPET негаз 1.0л',
          barcode: '478001000102',
          sku: 'FGT-AIRPET-10',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 2500,
          sellingPrice: 3500,
          totalPurchaseAmount: 30000,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'Toza ichimlik suvi Family AirPET gazsiz 1.0L'
        },
        {
          nameUz: 'Family Time Gazli Ichimlik Olma 0.5 L',
          nameRu: 'Family Time яблоко 0.5л',
          barcode: '478001000103',
          sku: 'FGT-TIME-OLMA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 2800,
          sellingPrice: 4000,
          totalPurchaseAmount: 33600,
          imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'Salqinlashtiruvchi olma taʼmli Family Time gazli ichimlik 0.5L'
        },
        {
          nameUz: 'Family Time Gazli Ichimlik Klyukva 0.5 L',
          nameRu: 'Family Time клюква 0.5л',
          barcode: '478001000104',
          sku: 'FGT-TIME-KLYUKVA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 2800,
          sellingPrice: 4000,
          totalPurchaseAmount: 33600,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'Salqinlashtiruvchi klyukva taʼmli Family Time gazli ichimlik 0.5L'
        },
        {
          nameUz: 'ArkTea Yashil Choy Shaftoli 0.5 L',
          nameRu: 'ArkTea персик 0.5л',
          barcode: '478001000106',
          sku: 'FGT-ARKTEA-SHAFTOLI-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3200,
          sellingPrice: 4500,
          totalPurchaseAmount: 38400,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'ArkTea muzdek shaftoli taʼmli yashil choy 0.5L'
        },
        {
          nameUz: 'Flavis Gazli Ichimlik Ko‘k Malina (Blueberry) 0.5 L',
          nameRu: 'Flavis голубая малина 0.5л',
          barcode: '478001000109',
          sku: 'FGT-FLAVIS-BLUE-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3000,
          sellingPrice: 4500,
          totalPurchaseAmount: 36000,
          imageUrl: 'https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-27',
          description: 'Flavis salqinlashtiruvchi ko‘k malina ichimligi 0.5L'
        }
      ]
    },
    {
      label: '3. IMG_5316.jpeg — KRUG Distribyutsiya Kantselyariya va Xo‘jalik (№ 120924)',
      supplier: 'KRUG Distribyutsiya (Tursinoy)',
      supplierInn: '304918201',
      invoiceNumber: 'KRUG-120924',
      arrivalDate: '2024-09-25',
      branch: 'Chirchiq yotoqxona to‘g‘risi',
      items: [
        {
          nameUz: 'Ruchka ALBA Moviy 50 dona quti',
          nameRu: 'Ручка ALBA 50шт упаковка',
          barcode: '4780083210224',
          sku: 'KRUG-RUCHKA-ALBA-50',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'quti',
          costPrice: 30300,
          sellingPrice: 42000,
          totalPurchaseAmount: 60600,
          imageUrl: 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'ALBA sifatli yozuv ruchkalari 50 dona quti'
        },
        {
          nameUz: 'Kley Karandash 15g Elmers/Standart',
          nameRu: 'Клей-карандаш 15г',
          barcode: '4780099018502',
          sku: 'KRUG-KLEY-KARANDASH-15',
          category: 'cat-xojalik',
          quantity: 12,
          unit: 'dona',
          costPrice: 2800,
          sellingPrice: 4500,
          totalPurchaseAmount: 33600,
          imageUrl: 'https://images.unsplash.com/photo-1588854337236-6889d631faa8?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2028-12-31',
          description: 'Kley karandash qog‘oz va karton uchun 15g'
        },
        {
          nameUz: 'Skotch Katta Shaffof 48mm x 100m',
          nameRu: 'Скотч прозрачный большой 48мм',
          barcode: '4780099018503',
          sku: 'KRUG-SKOTCH-48-100',
          category: 'cat-xojalik',
          quantity: 6,
          unit: 'dona',
          costPrice: 8500,
          sellingPrice: 12000,
          totalPurchaseAmount: 51000,
          imageUrl: 'https://images.unsplash.com/photo-1585751119414-ef2636f8aede?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Katta sifatli mustahkam qadoqlash skotchi'
        },
        {
          nameUz: 'Fayl Papka A4 100 dona to‘plam',
          nameRu: 'Файлы для документов А4 100шт',
          barcode: '4780099018504',
          sku: 'KRUG-FAYL-A4-100',
          category: 'cat-xojalik',
          quantity: 2,
          unit: 'pachka',
          costPrice: 16500,
          sellingPrice: 23000,
          totalPurchaseAmount: 33000,
          imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'A4 hujjatlar uchun shaffof fayllar to‘plami 100 talik'
        }
      ]
    },
    {
      label: '4. IMG_5315.jpeg — OOO "FAMILY GROUP TRADE" (№ 646720, 26.09.2024)',
      supplier: 'OOO "FAMILY GROUP TRADE"',
      supplierInn: '309855142',
      invoiceNumber: 'FGT-646720',
      arrivalDate: '2024-09-26',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Family AirPET Suv Gazsiz 1.5 L',
          nameRu: 'Family AirPET негаз 1.5л',
          barcode: '478001000105',
          sku: 'FGT-AIRPET-15',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3000,
          sellingPrice: 4000,
          totalPurchaseAmount: 36000,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-26',
          description: 'Toza ichimlik suvi Family AirPET gazsiz 1.5L'
        },
        {
          nameUz: 'Family Time Gazli Ichimlik Limon-Laym 0.5 L',
          nameRu: 'Family Time лимон-лайм 0.5л',
          barcode: '478001000107',
          sku: 'FGT-TIME-LIMON-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 2800,
          sellingPrice: 4000,
          totalPurchaseAmount: 33600,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-26',
          description: 'Family Time tetiklashtiruvchi limon va laym gazli ichimlik 0.5L'
        },
        {
          nameUz: 'ArkTea Yashil Choy O‘rmon Mevalari 0.5 L',
          nameRu: 'ArkTea лесные ягоды 0.5л',
          barcode: '478001000108',
          sku: 'FGT-ARKTEA-YAGODA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3200,
          sellingPrice: 4500,
          totalPurchaseAmount: 38400,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-26',
          description: 'ArkTea tetiklantiruvchi o‘rmon mevalari yashil choyi 0.5L'
        },
        {
          nameUz: 'Flavis Gazli Ichimlik Mojito 0.5 L',
          nameRu: 'Flavis мохито 0.5л',
          barcode: '478001000110',
          sku: 'FGT-FLAVIS-MOJITO-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3000,
          sellingPrice: 4500,
          totalPurchaseAmount: 36000,
          imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-26',
          description: 'Flavis muzdek mexiko mojito gazli ichimlik 0.5L'
        }
      ]
    },
    {
      label: '5. IMG_5314.jpeg — CHORTOQ MINERAL WATER (№ CH-6084, 25.09.2024)',
      supplier: 'OOO "CHORTOQ MINERAL WATER"',
      supplierInn: '302918844',
      invoiceNumber: 'CH-6084',
      arrivalDate: '2024-09-25',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Chortoq Tabiiy Mineral Suv Gazli 0.5 L Shisha',
          nameRu: 'Чорток природная минеральная вода газ 0.5л стекло',
          barcode: '4780053120014',
          sku: 'CHORTOQ-MIN-05-ST',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 4200,
          sellingPrice: 6000,
          totalPurchaseAmount: 100800,
          imageUrl: 'https://images.unsplash.com/photo-1560023907-5f339617ea30?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-09-25',
          description: 'Tabiiy shifobaxsh Chortoq mineral suvi gazlangan 0.5L shisha idishda'
        },
        {
          nameUz: 'Chortoq Tabiiy Mineral Suv Gazsiz 0.5 L Shisha',
          nameRu: 'Чорток минеральная вода негаз 0.5л стекло',
          barcode: '4780053120021',
          sku: 'CHORTOQ-MIN-05-NEGAZ',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 4200,
          sellingPrice: 6000,
          totalPurchaseAmount: 100800,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-09-25',
          description: 'Tabiiy shifobaxsh Chortoq mineral suvi gazsiz 0.5L shisha idishda'
        },
        {
          nameUz: 'Chortoq Tabiiy Mineral Suv PET 1.0 L',
          nameRu: 'Чорток минеральная вода ПЭТ 1.0л',
          barcode: '4780053120038',
          sku: 'CHORTOQ-MIN-10-PET',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3800,
          sellingPrice: 5500,
          totalPurchaseAmount: 45600,
          imageUrl: 'https://images.unsplash.com/photo-1559839914-17aae19cec71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-09-25',
          description: 'Chortoq tabiiy shifobaxsh mineral suvi PET 1.0L'
        }
      ]
    },
    {
      label: '6. IMG_5313.jpeg — MAROKAND WATER & JUICE (№ MRK-5296, 24.09.2024)',
      supplier: 'OOO "MAROKAND BOTTLERS"',
      supplierInn: '306129841',
      invoiceNumber: 'MRK-5296',
      arrivalDate: '2024-09-24',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Marokand Toza Tabiiy Ichimlik Suvi 0.5 L Gazsiz',
          nameRu: 'Marokand вода питьевая негаз 0.5л',
          barcode: '4780099018505',
          sku: 'MRK-VODA-05-NEGAZ',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 1800,
          sellingPrice: 2500,
          totalPurchaseAmount: 43200,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Marokand tog‘ bulog‘i toza ichimlik suvi 0.5L'
        },
        {
          nameUz: 'Marokand Toza Tabiiy Ichimlik Suvi 1.5 L Gazsiz',
          nameRu: 'Marokand вода питьевая негаз 1.5л',
          barcode: '4780099018506',
          sku: 'MRK-VODA-15-NEGAZ',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 2700,
          sellingPrice: 3800,
          totalPurchaseAmount: 32400,
          imageUrl: 'https://images.unsplash.com/photo-1559839914-17aae19cec71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Marokand tog‘ bulog‘i toza ichimlik suvi 1.5L'
        },
        {
          nameUz: 'Marokand Muzdek Choy Limon 0.5 L',
          nameRu: 'Marokand чай холодный лимон 0.5л',
          barcode: '4780099018507',
          sku: 'MRK-TEA-LIMON-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3200,
          sellingPrice: 4500,
          totalPurchaseAmount: 38400,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Marokand muzdek choyi tabiiy limon taʼmi bilan 0.5L'
        }
      ]
    },
    {
      label: '7. IMG_5312.jpeg — MAROKAND WATER & JUICE (№ MRK-5297, 24.09.2024)',
      supplier: 'OOO "MAROKAND BOTTLERS"',
      supplierInn: '306129841',
      invoiceNumber: 'MRK-5297',
      arrivalDate: '2024-09-24',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Marokand Muzdek Choy Shaftoli 0.5 L',
          nameRu: 'Marokand чай холодный персик 0.5л',
          barcode: '4780099018508',
          sku: 'MRK-TEA-SHAFTOLI-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3200,
          sellingPrice: 4500,
          totalPurchaseAmount: 38400,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Marokand muzdek choyi xushbo‘y shaftoli taʼmi bilan 0.5L'
        },
        {
          nameUz: 'Marokand Toza Ichimlik Suvi Gazli 0.5 L',
          nameRu: 'Marokand вода газ 0.5л',
          barcode: '4780099018509',
          sku: 'MRK-VODA-05-GAZ',
          category: 'cat-ichimliklar',
          quantity: 24,
          unit: 'dona',
          costPrice: 1800,
          sellingPrice: 2500,
          totalPurchaseAmount: 43200,
          imageUrl: 'https://images.unsplash.com/photo-1560023907-5f339617ea30?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Marokand toza gazlangan ichimlik suvi 0.5L'
        },
        {
          nameUz: 'Marokand Toza Ichimlik Suvi 5.0 L Baklajka',
          nameRu: 'Marokand вода питьевая 5.0л',
          barcode: '4780099018510',
          sku: 'MRK-VODA-50-BAK',
          category: 'cat-ichimliklar',
          quantity: 6,
          unit: 'dona',
          costPrice: 7500,
          sellingPrice: 10000,
          totalPurchaseAmount: 45000,
          imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-24',
          description: 'Oila va ofis uchun qulay Marokand 5 litr toza ichimlik suvi'
        }
      ]
    },
    {
      label: '8. IMG_5311.jpeg — NESTLE & OZIQ-OVQAT SAVDO (№ NES-5320, 23.09.2024)',
      supplier: 'OOO "NESTLE UZBEKISTAN" Distribyutsiya',
      supplierInn: '301298492',
      invoiceNumber: 'NES-5320',
      arrivalDate: '2024-09-23',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Nescafe Classic Kofe Shisha Idishda 95g',
          nameRu: 'Кофе Nescafe Classic гранулированный 95г банка',
          barcode: '4600680010952',
          sku: 'NES-CLASSIC-95G',
          category: 'cat-kundalik',
          quantity: 6,
          unit: 'dona',
          costPrice: 28500,
          sellingPrice: 36000,
          totalPurchaseAmount: 171000,
          imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-08-20',
          description: 'Tabiiy tez eriydigan Nescafe Classic qahvasi 95g shisha bankada'
        },
        {
          nameUz: 'Nescafe Gold Kofe Shisha Idishda 95g',
          nameRu: 'Кофе Nescafe Gold сублимированный 95г банка',
          barcode: '4600680011959',
          sku: 'NES-GOLD-95G',
          category: 'cat-kundalik',
          quantity: 6,
          unit: 'dona',
          costPrice: 42000,
          sellingPrice: 52000,
          totalPurchaseAmount: 252000,
          imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-08-20',
          description: 'Sifatli elita Nescafe Gold tez eriydigan qahvasi 95g shisha bankada'
        },
        {
          nameUz: 'Nesquik Shokoladli Kakao Qorishmasi 250g',
          nameRu: 'Какао-напиток Nesquik быстрорастворимый 250г',
          barcode: '4600680012253',
          sku: 'NES-NESQUIK-250G',
          category: 'cat-kundalik',
          quantity: 8,
          unit: 'dona',
          costPrice: 22000,
          sellingPrice: 29000,
          totalPurchaseAmount: 176000,
          imageUrl: 'https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-06-15',
          description: 'Vitaminlarga boy Nesquik shokoladli bolalar kakao ichimligi 250g'
        }
      ]
    },
    {
      label: '9. IMG_5310.jpeg — TEZKOR OZIQ-OVQAT VA DOSHIRAK (№ DOSH-8941, 23.09.2024)',
      supplier: 'OOO "ROLLTON & DOSHIRAK TRADE"',
      supplierInn: '304819205',
      invoiceNumber: 'DOSH-8941',
      arrivalDate: '2024-09-23',
      branch: 'Bosh do‘kon',
      items: [
        {
          nameUz: 'Doshirak Mol Go‘shti Taʼmli Tez Pishar Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Лапша Доширак со вкусом говядины 90г',
          barcode: '4605496001015',
          sku: 'DOSH-GOWYADINA-90G',
          category: 'cat-kundalik',
          quantity: 24,
          unit: 'dona',
          costPrice: 5800,
          sellingPrice: 7500,
          totalPurchaseAmount: 139200,
          imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-23',
          description: 'Mashhur o‘tkir taʼmli Doshirak mol go‘shti lapshasi 90g'
        },
        {
          nameUz: 'Doshirak Tovuq Go‘shti Taʼmli Tez Pishar Lapsha 90g (Kvadrat Qutida)',
          nameRu: 'Лапша Доширак со вкусом курицы 90г',
          barcode: '4605496001022',
          sku: 'DOSH-KURITSA-90G',
          category: 'cat-kundalik',
          quantity: 24,
          unit: 'dona',
          costPrice: 5800,
          sellingPrice: 7500,
          totalPurchaseAmount: 139200,
          imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-23',
          description: 'Yumshoq mazali Doshirak tovuq go‘shti lapshasi 90g'
        },
        {
          nameUz: 'Doshirak Kvishti Achchiq Kimchi Lapshasi 70g (Pachkada)',
          nameRu: 'Лапша Доширак Квисти 70г',
          barcode: '4605496001039',
          sku: 'DOSH-KVISTI-70G',
          category: 'cat-kundalik',
          quantity: 30,
          unit: 'dona',
          costPrice: 2900,
          sellingPrice: 4000,
          totalPurchaseAmount: 87000,
          imageUrl: 'https://images.unsplash.com/photo-1591814468924-caf88d1232e1?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2025-09-23',
          description: 'Hamyonbop tez pishar Doshirak Kvisti lapshasi 70g'
        }
      ]
    },
    {
      label: '10. IMG_5309.jpeg — KRUG Distribyutsiya Maishiy Xo‘jalik (№ 120923, 22.09.2024)',
      supplier: 'KRUG Distribyutsiya (Tursinoy)',
      supplierInn: '304918201',
      invoiceNumber: 'KRUG-120923-B',
      arrivalDate: '2024-09-22',
      branch: 'Chirchiq yotoqxona to‘g‘risi',
      items: [
        {
          nameUz: 'Salfetki Verita Qog‘oz Salfetka 100 talik',
          nameRu: 'Салфетки Верита 100 шт',
          barcode: '4780083210200',
          sku: 'KRUG-SALF-VERITA',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 7100,
          sellingPrice: 10000,
          totalPurchaseAmount: 71000,
          imageUrl: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2029-12-31',
          description: 'Sifatli yumshoq Verita qog‘oz salfetkalari'
        },
        {
          nameUz: 'Oshxona Gubkasi (Gubka posuda 5 dona to‘plam)',
          nameRu: 'Губка для посуды 5 шт упаковка',
          barcode: '4780099018511',
          sku: 'KRUG-GUBKA-POSUDA-5',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'pachka',
          costPrice: 3800,
          sellingPrice: 6000,
          totalPurchaseAmount: 38000,
          imageUrl: 'https://images.unsplash.com/photo-1585670210693-e7fdd16b142e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Idish yuvish uchun 5 talik mustahkam ko‘pikli gubka'
        },
        {
          nameUz: 'Chiqindi Qoplari 30L Qora 30 dona o‘ram',
          nameRu: 'Мешки для мусора 30л 30 шт',
          barcode: '4780099018512',
          sku: 'KRUG-MURA-30L-30',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'rulet',
          costPrice: 4200,
          sellingPrice: 6500,
          totalPurchaseAmount: 42000,
          imageUrl: 'https://images.unsplash.com/photo-1610557892470-55d9e80c0bce?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Mustahkam uy-ro‘zg‘or chiqindi paketlari 30 litr'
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
      idempotencyKey: `user-inv-batch6-${inv.invoiceNumber}-${inv.arrivalDate}`,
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

importBatch6Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
