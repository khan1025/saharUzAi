import fs from 'fs';

async function importBatch5Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — YANGI NAKLADNOYLARNI AVTOMATIK KIRIM QILISH (BATCH 5)');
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

  // 10 ta yangi nakladnoy va chek tafsilotlari (IMG_5327 dan IMG_5319 gacha + takrorlanmagan aniq cheklar)
  const invoices = [
    {
      label: '1. IMG_5327.jpeg — KRUG Kantselyariya va Maishiy (№ 121349)',
      supplier: 'KRUG Distribyutsiya (Tursinoy)',
      supplierInn: '304918201',
      invoiceNumber: 'KRUG-121349',
      arrivalDate: '2026-09-26',
      branch: 'Chirchiq yotoqxona to‘g‘risi (943363999)',
      items: [
        {
          nameUz: 'Salfetki Verita Qog‘oz Salfetka',
          nameRu: 'Салфетки Верита',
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
          nameUz: 'Cho‘tka Dazmol Katta (Shchyotka dazmol kotta)',
          nameRu: 'Щётка дазмол котта',
          barcode: '4780083210217',
          sku: 'KRUG-SHCHETKA-KOTTA',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 5400,
          sellingPrice: 8500,
          totalPurchaseAmount: 54000,
          imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Katta qulay tutqichli dazmol cho‘tkasi'
        },
        {
          nameUz: 'Svetocopy A4 Qog‘oz Standart 500 varaq',
          nameRu: 'Бумага Svetocopy (Стандарт) А4',
          barcode: '4607008130018',
          sku: 'KRUG-SVETOCOPY-A4',
          category: 'cat-xojalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 45000,
          sellingPrice: 55000,
          totalPurchaseAmount: 45000,
          imageUrl: 'https://images.unsplash.com/photo-1589330694653-dad6d3240a2b?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Standart Svetocopy A4 printer qog‘ozi (500 list)'
        },
        {
          nameUz: 'Ruchka ALBA Moviy 50 dona quti (Ruchka ALBA 50sht)',
          nameRu: 'Ручка ALBA 50шт упаковка',
          barcode: '4780083210224',
          sku: 'KRUG-RUCHKA-ALBA-50',
          category: 'cat-xojalik',
          quantity: 1,
          unit: 'quti',
          costPrice: 30300,
          sellingPrice: 42000,
          totalPurchaseAmount: 30300,
          imageUrl: 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'ALBA sifatli yozuv ruchkalari 50 dona quti'
        },
        {
          nameUz: 'Ruchka Obama India 50 dona quti (Obama India 50sht)',
          nameRu: 'Ручки Obama India 50шт',
          barcode: '4780083210231',
          sku: 'KRUG-RUCHKA-OBAMA-50',
          category: 'cat-xojalik',
          quantity: 1,
          unit: 'quti',
          costPrice: 47600,
          sellingPrice: 62000,
          totalPurchaseAmount: 47600,
          imageUrl: 'https://images.unsplash.com/photo-1585336261026-62c72b25a331?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Obama India silliq yozuvchi ruchkalar 50talik quti'
        },
        {
          nameUz: 'Daftar 48 varaq 10 dona bog‘lam (Tetrad 48# 10sht)',
          nameRu: 'Тетрадь 48 листов 10шт пачка',
          barcode: '4780083210248',
          sku: 'KRUG-TETRAD-48-10',
          category: 'cat-xojalik',
          quantity: 10,
          unit: 'bog‘lam',
          costPrice: 18600,
          sellingPrice: 25000,
          totalPurchaseAmount: 186000,
          imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2030-01-01',
          description: 'Umumiy daftar 48 varaq (10 donalik bog‘lam)'
        }
      ]
    },
    {
      label: '2. IMG_5326.jpeg — Turapova Dilnoza / Shirinliklar (Zakaz d0_32)',
      supplier: 'Turapova Dilnoza Shirinlik Distribyutsiya (+998990124258)',
      supplierInn: '305612349',
      invoiceNumber: 'DILNOZA-d0_32',
      arrivalDate: '2026-09-28',
      branch: 'A Temuriy Ko‘chasi 78, Ped Universitet Yotoqxona',
      items: [
        {
          nameUz: '20239. Karamel Yogurtli 1kg x 6 dona (Karamel s yogustom)',
          nameRu: '20239. Карамель с йогуртом 1 кг х 6 шт',
          barcode: '4780045610011',
          sku: 'TURAP-KARAMEL-YOGURT',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 38000,
          sellingPrice: 48000,
          totalPurchaseAmount: 38000,
          imageUrl: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Yogurtli mayin karamel 1kg x 6 dona quti'
        },
        {
          nameUz: 'Konfet Xrustalnoye Ozero 500g x 8 dona',
          nameRu: 'Конфеты Хрустальное озеро 500 гр х 8 шт',
          barcode: '4780045610028',
          sku: 'TURAP-XRUSTAL-OZERO',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 34000,
          sellingPrice: 45000,
          totalPurchaseAmount: 34000,
          imageUrl: 'https://images.unsplash.com/photo-1548741487-18d16a14264c?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Xrustalnoye ozero shokoladli konfetlari 500g x 8 dona'
        },
        {
          nameUz: 'Konfet Batonchik Akkond 1kg x 4 dona',
          nameRu: 'Конфеты Батончик Акконд 1 кг х 4 шт',
          barcode: '4780045610035',
          sku: 'TURAP-BATON-AKKOND',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 65000,
          sellingPrice: 84800,
          totalPurchaseAmount: 65000,
          imageUrl: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Akkond sifatli batonchik shokoladli konfeti 1kg x 4 dona'
        },
        {
          nameUz: '50074. Konfet Vecher 1kg x 6 dona (Vecher)',
          nameRu: '50074 Конфеты Вечер 1 кг х 6 шт',
          barcode: '4780045610042',
          sku: 'TURAP-KONFET-VECHER',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 40000,
          sellingPrice: 52800,
          totalPurchaseAmount: 40000,
          imageUrl: 'https://images.unsplash.com/photo-1575372587186-50020b3a7895?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Klassik Vecher shokoladli konfetlar 1kg x 6 dona'
        },
        {
          nameUz: '20115. Karamel Boom 1kg x 6 dona (Karamel Boom)',
          nameRu: '20115. Карамель Воом 1 кг х 6 шт',
          barcode: '4780045610059',
          sku: 'TURAP-KARAMEL-BOOM',
          category: 'cat-shirinliklar',
          quantity: 1,
          unit: 'quti',
          costPrice: 38000,
          sellingPrice: 48000,
          totalPurchaseAmount: 38000,
          imageUrl: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Boom shovqinli mevali nordon karamel 1kg x 6 dona'
        }
      ]
    },
    {
      label: '3. IMG_5325.jpeg — LMJTO-Y Nortojiyeva Nodira / Lalaku Mama (№ wn_56089)',
      supplier: 'LMJTO-Y NORTOJIYEVA NODIRA (Chirchiq)',
      supplierInn: '308761234',
      invoiceNumber: 'wn_56089',
      arrivalDate: '2026-09-26',
      branch: 'XUMO MARKET (Institut Yotoqxona Oldi)',
      items: [
        {
          nameUz: 'Lalaku Mama Ayollar Gigiyenik Qadog‘i (Prokladki 10 dona)',
          nameRu: 'Lalaku Mama (Prokladki 10шт)',
          barcode: '4780067123450',
          sku: 'LALAKU-MAMA-10',
          category: 'cat-xojalik',
          quantity: 10, // 8 ta pullik + 2 ta BEPUL BONUS
          unit: 'blok',
          costPrice: 11840, // 118,400 / 10 ta
          sellingPrice: 18000,
          totalPurchaseAmount: 118400,
          imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2029-09-26',
          description: 'Lalaku Mama ayollar qulay gigiyenik prokladkasi (8 blok xarid + 2 blok bepul bonus)'
        }
      ]
    },
    {
      label: '4. IMG_5324.jpeg — KREMBER / ChP Aripova A.E. / Doshirak (№ UTMM-654203)',
      supplier: 'KREMBER / ChP Aripova A.E. (Qibray Chirchik 1 - L)',
      supplierInn: '600268599',
      invoiceNumber: 'UTMM-654203',
      arrivalDate: '2026-09-28',
      branch: 'Xumoyun Saxar Market (Chirchiq)',
      items: [
        {
          nameUz: 'Doshirak Chan Ramyon O‘tkir Mol Go‘shti 120g (Promo Bepul Bonus)',
          nameRu: 'Доширак Чан Рамён Острая Говядина 120гр (Promo)',
          barcode: '4607065531018',
          sku: 'DOSH-CHAN-BEEF-PROMO',
          category: 'cat-kundalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 0,
          sellingPrice: 11000,
          totalPurchaseAmount: 0,
          imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: '100% BEPUL Promo Bonus Chan Ramyon 120g x 5 dona'
        },
        {
          nameUz: 'Doshirak Chan Ramyon O‘tkir Mol Go‘shti 20*120g blok',
          nameRu: 'Доширак Чан Рамён Острая Говядина 20*120гр',
          barcode: '4607065531025',
          sku: 'DOSH-CHAN-BEEF-20',
          category: 'cat-kundalik',
          quantity: 20,
          unit: 'dona',
          costPrice: 8350,
          sellingPrice: 11000,
          totalPurchaseAmount: 167000,
          imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Doshirak Chan Ramyon achchiq mol goshti 120g'
        },
        {
          nameUz: 'Doshirak Chan Ramyon Qovurilgan Mol Go‘shti 20*120g blok',
          nameRu: 'Доширак Чан Рамён Жареная лапша Говядина 20*120гр',
          barcode: '4607065531032',
          sku: 'DOSH-CHAN-FRIED-BEEF-20',
          category: 'cat-kundalik',
          quantity: 40,
          unit: 'dona',
          costPrice: 8350,
          sellingPrice: 11000,
          totalPurchaseAmount: 334000,
          imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Chan Ramyon qovurilgan maxsus lapsha mol goshti bilan 120g'
        },
        {
          nameUz: 'Doshirak Chan Ramyon Tovuqli 20*120g blok',
          nameRu: 'Доширак Чан Рамён с Курицей 20*120гр',
          barcode: '4607065531049',
          sku: 'DOSH-CHAN-CHICKEN-20',
          category: 'cat-kundalik',
          quantity: 20,
          unit: 'dona',
          costPrice: 8350,
          sellingPrice: 11000,
          totalPurchaseAmount: 167000,
          imageUrl: 'https://images.unsplash.com/photo-1552611052-33e04de081de?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Chan Ramyon tovuq gushti tamli koreyscha tez tayyor lanadigan lapsha'
        }
      ]
    },
    {
      label: '5. IMG_5323.jpeg — MASELKO NEW RETAIL Yog‘ va Qaymoq (№ A0009334)',
      supplier: 'Maselko New Retail MChJ (Olmazor Tumani, Toshkent)',
      supplierInn: '309379859',
      invoiceNumber: 'MASELKO-A0009334',
      arrivalDate: '2026-09-28',
      branch: 'Chirchiq shahar A.Temur ko‘chasi 72-uy orqasi',
      items: [
        {
          nameUz: 'Maselko Sariyoq 82.5% (200g)',
          nameRu: 'Наше-маселко 82.5% (200гр) масло сливочное',
          barcode: '4780076540019',
          sku: 'MAS-MASELKO-825',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 8250, // QQS bilan
          sellingPrice: 10500,
          totalPurchaseAmount: 82500,
          imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-28',
          description: 'Maselko 82.5% haqiqiy tabiiy o‘simlik-sutli sariyoq 200g'
        },
        {
          nameUz: 'Volynskoye Sariyog‘i 72.5% (200g)',
          nameRu: 'Волынское 72.5% (200гр) масло',
          barcode: '4780076540026',
          sku: 'MAS-VOLYNSKOYE-725',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 9800,
          sellingPrice: 12800,
          totalPurchaseAmount: 98000,
          imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-28',
          description: 'Volynskoye 72.5% mayin sariyog‘ 200g'
        },
        {
          nameUz: 'Derevenskoye Sariyog‘i 82.5% (200g)',
          nameRu: 'Деревенское 82.5% (200гр) масло',
          barcode: '4780076540033',
          sku: 'MAS-DEREVENSKOYE-825',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 10800,
          sellingPrice: 13800,
          totalPurchaseAmount: 108000,
          imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-03-28',
          description: 'Derevenskoye yuqori yog‘lilikdagi qishloqcha sariyog‘'
        },
        {
          nameUz: 'Qatlama Pishiriq Uchun Margarin 72% (200g)',
          nameRu: 'Для слоеной выпечки -72% (200гр) маргарин',
          barcode: '4780076540040',
          sku: 'MAS-SLOYONAYA-72',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 6800,
          sellingPrice: 8800,
          totalPurchaseAmount: 68000,
          imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-06-28',
          description: 'Sloyoni xamir va pishiriqlar uchun maxsus 72% margarin'
        },
        {
          nameUz: 'Desert Margarin 40% (200g)',
          nameRu: 'Десертный -40% (200гр) маргарин',
          barcode: '4780076540057',
          sku: 'MAS-DESERTNY-40',
          category: 'cat-kundalik',
          quantity: 10,
          unit: 'dona',
          costPrice: 4700,
          sellingPrice: 7800,
          totalPurchaseAmount: 47000,
          imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-06-28',
          description: 'Desert pishiriqlari uchun yengil margarin 40%'
        },
        {
          nameUz: 'Zayka Quyuqlashtirilgan Sut Sgushonka 8.5% 250g',
          nameRu: 'Зайка 8.5% (250гр) сгущенное молоко с сахаром',
          barcode: '4780076540064',
          sku: 'MAS-SGUSH-ZAYKA-250',
          category: 'cat-kundalik',
          quantity: 12,
          unit: 'dona',
          costPrice: 6200,
          sellingPrice: 7800,
          totalPurchaseAmount: 74400,
          imageUrl: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Zayka klassik shirin quyultirilgan sut 250g'
        },
        {
          nameUz: 'Lakomka Qaynatilgan Varenaya Sgushonka 8.5% 250g',
          nameRu: 'Лакомка 8.5% (250гр) молоко сгущенное вареное',
          barcode: '4780076540071',
          sku: 'MAS-SGUSH-LAKOMKA-250',
          category: 'cat-kundalik',
          quantity: 12,
          unit: 'dona',
          costPrice: 6200,
          sellingPrice: 7800,
          totalPurchaseAmount: 74400,
          imageUrl: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Lakomka quyultirilgan qaynatilgan varenka sut 250g'
        },
        {
          nameUz: 'Lakomka Varenaya Sgushonka 8.5% 320g',
          nameRu: 'Лакомка 8.5% (320гр) сгущенное вареное',
          barcode: '4780076540088',
          sku: 'MAS-SGUSH-LAKOMKA-320',
          category: 'cat-kundalik',
          quantity: 2,
          unit: 'dona',
          costPrice: 7300,
          sellingPrice: 9800,
          totalPurchaseAmount: 14600,
          imageUrl: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Lakomka varenka shirin sut 320g qadoq'
        },
        {
          nameUz: 'Lakomka Varenaya Sgushonka 8.5% 550g Katta Hajm',
          nameRu: 'Лакомка 8.5% (550гр) сгущенное вареное',
          barcode: '4780076540095',
          sku: 'MAS-SGUSH-LAKOMKA-550',
          category: 'cat-kundalik',
          quantity: 3,
          unit: 'dona',
          costPrice: 11600,
          sellingPrice: 14800,
          totalPurchaseAmount: 34800,
          imageUrl: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Lakomka varenka katta 550g banka'
        }
      ]
    },
    {
      label: '6. IMG_5322.jpeg — CHIR-4 Montella & Tropic & Chay Ays (№ 391645)',
      supplier: 'CHIR-4 Salqin Ichimliklar Baza (Tulkinov Abdullox 77-707-73-67)',
      supplierInn: '307981245',
      invoiceNumber: 'CHIR4-391645',
      arrivalDate: '2026-09-29',
      branch: 'Toshkent viloyati Chirchiq ximpasolka',
      items: [
        {
          nameUz: 'Chay Ays O‘rmon Mevalari Sovuq Choyi 0.5L (3 blok)',
          nameRu: 'Чай Айс лесные ягоды 0.5л',
          barcode: '4780099880017',
          sku: 'AYS-TEA-BERRY-05',
          category: 'cat-ichimliklar',
          quantity: 36, // 3 blok x 12
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 7000,
          totalPurchaseAmount: 180000,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays rezavor o‘rmon mevalari sovuq choyi 0.5L (3 blok)'
        },
        {
          nameUz: 'Chay Ays Shaftoli Yashil Choy 0.5L (3 blok)',
          nameRu: 'Чай Айс персик зеленый 0.5л',
          barcode: '4780099880024',
          sku: 'AYS-TEA-PEACH-GRN-05',
          category: 'cat-ichimliklar',
          quantity: 36, // 3 blok x 12
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 7000,
          totalPurchaseAmount: 180000,
          imageUrl: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays xushbo‘y shaftoli va yashil choy 0.5L'
        },
        {
          nameUz: 'Chay Ays Shaftoli Qora Choy 0.5L (2 blok)',
          nameRu: 'Чай Айс персик черный 0.5л',
          barcode: '4780099880031',
          sku: 'AYS-TEA-PEACH-BLK-05',
          category: 'cat-ichimliklar',
          quantity: 24, // 2 blok x 12
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 7000,
          totalPurchaseAmount: 120000,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays qora choy va shaftoli 0.5L'
        },
        {
          nameUz: 'Chay Ays Mango va Romashka 0.5L (1 blok)',
          nameRu: 'Чай Айс манго и ромашка 0.5л',
          barcode: '4780099880048',
          sku: 'AYS-TEA-MANGO-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 5000,
          sellingPrice: 7000,
          totalPurchaseAmount: 60000,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays mango va moychechak salqin ichimlik 0.5L'
        },
        {
          nameUz: 'Chay Ays O‘rmon Mevalari 1.25L Katta (3 blok)',
          nameRu: 'Чай Айс лесные ягоды 1.25л',
          barcode: '4780099880055',
          sku: 'AYS-TEA-BERRY-125',
          category: 'cat-ichimliklar',
          quantity: 18, // 3 blok x 6 dona
          unit: 'dona',
          costPrice: 8333,
          sellingPrice: 11000,
          totalPurchaseAmount: 149994,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays mevali sovuq choy 1.25L'
        },
        {
          nameUz: 'Chay Ays Shaftoli Yashil Choy 1.25L Katta (3 blok)',
          nameRu: 'Чай Айс персик зеленый 1.25л',
          barcode: '4780099880062',
          sku: 'AYS-TEA-PEACH-GRN-125',
          category: 'cat-ichimliklar',
          quantity: 18,
          unit: 'dona',
          costPrice: 8333,
          sellingPrice: 11000,
          totalPurchaseAmount: 149994,
          imageUrl: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays shaftoli va ko‘k choy 1.25L'
        },
        {
          nameUz: 'Chay Ays Mango Romashka 1.25L (2 blok)',
          nameRu: 'Чай Айс манго ромашка 1.25л',
          barcode: '4780099880079',
          sku: 'AYS-TEA-MANGO-125',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 8333,
          sellingPrice: 11000,
          totalPurchaseAmount: 99996,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays mango 1.25L'
        },
        {
          nameUz: 'Chay Ays Shaftoli Qora Choy 1.25L (1 blok)',
          nameRu: 'Чай Айс персик черный 1.25л',
          barcode: '4780099880086',
          sku: 'AYS-TEA-PEACH-BLK-125',
          category: 'cat-ichimliklar',
          quantity: 6,
          unit: 'dona',
          costPrice: 8333,
          sellingPrice: 11000,
          totalPurchaseAmount: 49998,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Chay Ays shaftoli qora choy 1.25L'
        },
        {
          nameUz: 'Tropic Multifrukt 0.5L Tropik Sharbat',
          nameRu: 'Tropic MULTIFRUKT 0.5л',
          barcode: '4780099880093',
          sku: 'TROPIC-MULTI-05',
          category: 'cat-ichimliklar',
          quantity: 8,
          unit: 'dona',
          costPrice: 5833,
          sellingPrice: 8000,
          totalPurchaseAmount: 46664,
          imageUrl: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Tropic polivitamin mevali nektar 0.5L'
        },
        {
          nameUz: 'Tropic Banan 0.5L Tropik Sharbat',
          nameRu: 'Tropic BANAN 0.5л',
          barcode: '4780099880109',
          sku: 'TROPIC-BANAN-05',
          category: 'cat-ichimliklar',
          quantity: 8,
          unit: 'dona',
          costPrice: 5833,
          sellingPrice: 8000,
          totalPurchaseAmount: 46664,
          imageUrl: 'https://images.unsplash.com/photo-1550258987-190a2d41a8ba?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Tropic quyuq bananli meva sharbati 0.5L'
        },
        {
          nameUz: 'Tropic Kivi 0.5L Tropik Sharbat',
          nameRu: 'Tropic KIWI 0.5л',
          barcode: '4780099880116',
          sku: 'TROPIC-KIWI-05',
          category: 'cat-ichimliklar',
          quantity: 8,
          unit: 'dona',
          costPrice: 5833,
          sellingPrice: 8000,
          totalPurchaseAmount: 46664,
          imageUrl: 'https://images.unsplash.com/photo-1618897996318-5a901fa6ca71?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Tropic nordon-shirin kivi sharbati 0.5L'
        },
        {
          nameUz: 'Tropic Mango 0.5L Tropik Sharbat',
          nameRu: 'Tropic MANGO 0.5л',
          barcode: '4780099880123',
          sku: 'TROPIC-MANGO-05',
          category: 'cat-ichimliklar',
          quantity: 8,
          unit: 'dona',
          costPrice: 5833,
          sellingPrice: 8000,
          totalPurchaseAmount: 46664,
          imageUrl: 'https://images.unsplash.com/photo-1546173159-315724a31696?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Tropic xushbo‘y mango sharbati 0.5L'
        },
        {
          nameUz: 'Montella Sweet Limon va Yalpiz 0.5L (3 blok)',
          nameRu: 'Montella SWEET-лимон и мята 0.5л',
          barcode: '4780077881139',
          sku: 'MONT-SWEET-LEMON-05',
          category: 'cat-ichimliklar',
          quantity: 36, // 3 blok x 12
          unit: 'dona',
          costPrice: 3335,
          sellingPrice: 5000,
          totalPurchaseAmount: 120060,
          imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Montella Sweet yangi uzilgan limon va yalpizli salqin ichimlik 0.5L'
        },
        {
          nameUz: 'Montella Sweet Malina 0.5L (1 blok)',
          nameRu: 'Montella SWEET- малина 0.5л',
          barcode: '4780077881146',
          sku: 'MONT-SWEET-MALINA-05',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 3335,
          sellingPrice: 5000,
          totalPurchaseAmount: 40020,
          imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Montella Sweet shirin malina ta’mli ichimlik 0.5L'
        },
        {
          nameUz: 'Montella Sweet Shaftoli 0.5L (8 blok)',
          nameRu: 'Montella SWEET- персик 0.5л',
          barcode: '4780077881153',
          sku: 'MONT-SWEET-PEACH-05',
          category: 'cat-ichimliklar',
          quantity: 80, // 8 x 10/12
          unit: 'dona',
          costPrice: 3335,
          sellingPrice: 5000,
          totalPurchaseAmount: 266800,
          imageUrl: 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-29',
          description: 'Montella Sweet shaftoli salqin ichimligi 0.5L'
        }
      ]
    },
    {
      label: '7. IMG_5321.jpeg — BALANDDA CHIMGAN OK / Muzy Ichimliklar (№ 12 / Sahor M)',
      supplier: 'BALANDDA CHIMGAN OK (Savdo vakili: +998981245678)',
      supplierInn: '306512398',
      invoiceNumber: 'CHIMGAN-MUZY-12',
      arrivalDate: '2026-09-28',
      branch: 'Sahar Market Chirchiq',
      items: [
        {
          nameUz: 'Muzy Qora Choy Shaftoli Ta’mli 0.9L (1 quti)',
          nameRu: 'Напиток чайный черный со вкусом Персика Muzy 0.9л',
          barcode: '4780091230013',
          sku: 'MUZY-TEA-BLK-PEACH-09',
          category: 'cat-ichimliklar',
          quantity: 6,
          unit: 'dona',
          costPrice: 9173,
          sellingPrice: 12000,
          totalPurchaseAmount: 55040,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Muzy katta shishali qora choy shaftoli 0.9L'
        },
        {
          nameUz: 'Muzy Yashil Choy 0.9L (1 quti)',
          nameRu: 'Напиток чайный зеленый Muzy 0.9л',
          barcode: '4780091230020',
          sku: 'MUZY-TEA-GRN-09',
          category: 'cat-ichimliklar',
          quantity: 6,
          unit: 'dona',
          costPrice: 9173,
          sellingPrice: 12000,
          totalPurchaseAmount: 55040,
          imageUrl: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Muzy chanqovbosti yashil sovuq choy 0.9L'
        },
        {
          nameUz: 'Muzy Yashil Choy Malinali 0.45L (1 quti)',
          nameRu: 'Напиток чайный зеленый со вкусом Малины Muzy 0.45л',
          barcode: '4780091230037',
          sku: 'MUZY-TEA-GRN-MALINA-045',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 4128,
          sellingPrice: 6500,
          totalPurchaseAmount: 49536,
          imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Muzy yashil choy xushbo‘y malina 0.45L'
        },
        {
          nameUz: 'Muzy Qora Choy Shaftoli 0.45L (1 quti)',
          nameRu: 'Напиток чайный черный со вкусом Персика Muzy 0.45л',
          barcode: '4780091230044',
          sku: 'MUZY-TEA-BLK-PEACH-045',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 4128,
          sellingPrice: 6500,
          totalPurchaseAmount: 49536,
          imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Muzy qora choy shaftoli 0.45L'
        },
        {
          nameUz: 'Sochnaya Dolina Ananas va Olma Nektari 0.45L (1 quti)',
          nameRu: 'Ананасовый нектар с доб.яблока Сочная Долина 0.45л',
          barcode: '4780091230051',
          sku: 'SOCH-DOLINA-PINE-APPLE-045',
          category: 'cat-ichimliklar',
          quantity: 12,
          unit: 'dona',
          costPrice: 5736,
          sellingPrice: 8500,
          totalPurchaseAmount: 68834,
          imageUrl: 'https://images.unsplash.com/photo-1546173159-315724a31696?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Sochnaya Dolina ananas va olma quyuq mevali nektar 0.45L'
        }
      ]
    },
    {
      label: '8. IMG_5320.jpeg — FOREVER SPACE MCHJ / Sochnaya Dolina (№ 18)',
      supplier: 'FOREVER SPACE MCHJ (Sochka Verx: +998909812272)',
      supplierInn: '308912470',
      invoiceNumber: 'FOREVER-SPACE-18',
      arrivalDate: '2026-09-28',
      branch: 'Sahar M Ped institut Chirchiq',
      items: [
        {
          nameUz: 'Sochnaya Dolina Shaftoli-Olma Nektari 1L Prizma',
          nameRu: 'Персиково-Яблочный нектар Сочная Долина (Prizma) 1л',
          barcode: '4780031201011',
          sku: 'SOCH-DOLINA-PEACH-1L',
          category: 'cat-ichimliklar',
          quantity: 4,
          unit: 'dona',
          costPrice: 12500,
          sellingPrice: 16000,
          totalPurchaseAmount: 50000,
          imageUrl: 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Sochnaya Dolina lazzatli shaftoli-olma prizma tetrapack 1L'
        },
        {
          nameUz: 'Sochnaya Dolina O‘rik Nektari 1L Prizma',
          nameRu: 'Абрикосовый нектар Сочная Долина (Prizma) 1л',
          barcode: '4780031201028',
          sku: 'SOCH-DOLINA-APRICOT-1L',
          category: 'cat-ichimliklar',
          quantity: 4,
          unit: 'dona',
          costPrice: 12500,
          sellingPrice: 16000,
          totalPurchaseAmount: 50000,
          imageUrl: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Sochnaya Dolina quyuq o‘rik sharbati 1L'
        },
        {
          nameUz: 'Sochnaya Dolina Pomidor Sharbat Tuz bilan 1L Prizma',
          nameRu: 'Томатный сок с солью Сочная Долина (Prizma) 1л',
          barcode: '4780031201035',
          sku: 'SOCH-DOLINA-TOMATO-1L',
          category: 'cat-ichimliklar',
          quantity: 4,
          unit: 'dona',
          costPrice: 12500,
          sellingPrice: 16000,
          totalPurchaseAmount: 50000,
          imageUrl: 'https://images.unsplash.com/photo-1592417817098-8f3d6ef23a07?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Sochnaya Dolina tabiiy qizil pomidor sharbati 1L'
        },
        {
          nameUz: 'Sochnaya Dolina Multifrukt Nektari 0.2L Mid (27 dona)',
          nameRu: 'Мультифруктовый нектар Соч. Дол. 0.2л mid',
          barcode: '4780031201042',
          sku: 'SOCH-DOLINA-MULTI-02L',
          category: 'cat-ichimliklar',
          quantity: 27,
          unit: 'dona',
          costPrice: 2920,
          sellingPrice: 4000,
          totalPurchaseAmount: 78840,
          imageUrl: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2027-09-28',
          description: 'Sochnaya Dolina bolalar uchun naychali 0.2L multifrukt'
        }
      ]
    },
    {
      label: '9. IMG_5319.jpeg — HILOL / Funny Milk MCHJ Sut Mahsulotlari (№ 79386)',
      supplier: 'Funny Milk MCHJ (Brend: HILOL / Malika 977294134)',
      supplierInn: '301817136',
      invoiceNumber: 'HILOL-79386',
      arrivalDate: '2026-09-29',
      branch: 'Sahar.uz (Ped institut yotoqxonasi)',
      items: [
        {
          nameUz: 'Hilol Qaymoqli Shokoladli Tvorog 400g (Slivochniy shokolad)',
          nameRu: 'Творог сливочный шоколад 400гр',
          barcode: '4780023450012',
          sku: 'HILOL-TVOROG-CHOC-400',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 15000,
          sellingPrice: 19000,
          totalPurchaseAmount: 15000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol shirin qaymoqli shokolad tvorog massasi 400g'
        },
        {
          nameUz: 'Hilol Shokoladli Tvorog 400g',
          nameRu: 'Творог шоколад 400гр',
          barcode: '4780023450029',
          sku: 'HILOL-TVOROG-SHOK-400',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 15000,
          sellingPrice: 19000,
          totalPurchaseAmount: 15000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol shirin shokoladli tvorog 400g'
        },
        {
          nameUz: 'Hilol Tabiiy Malinali Tvorog 400g',
          nameRu: 'Творог натурал Малина 400гр',
          barcode: '4780023450036',
          sku: 'HILOL-TVOROG-MALINA-400',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 15000,
          sellingPrice: 19000,
          totalPurchaseAmount: 15000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol tabiiy malinali tvorog 400g'
        },
        {
          nameUz: 'Hilol Baunti Tvorog 400g Kokosli',
          nameRu: 'Творог Баунти 400гр',
          barcode: '4780023450043',
          sku: 'HILOL-TVOROG-BOUNTY-400',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 15000,
          sellingPrice: 19000,
          totalPurchaseAmount: 15000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol shirin Baunti kokosli tvorog 400g'
        },
        {
          nameUz: 'Hilol Snikers Tvorog 400g Yeryong‘oqli',
          nameRu: 'Творог Сникерс 400гр',
          barcode: '4780023450050',
          sku: 'HILOL-TVOROG-SNIKERS-400',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 15000,
          sellingPrice: 19000,
          totalPurchaseAmount: 15000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol Snikers yeryong‘oqli karamelli tvorog 400g'
        },
        {
          nameUz: 'Hilol Shokoladli Tvorog 200g Ixcham',
          nameRu: 'Творог Шоколадный 200гр',
          barcode: '4780023450067',
          sku: 'HILOL-TVOROG-CHOC-200',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 9000,
          sellingPrice: 12000,
          totalPurchaseAmount: 9000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol shokoladli tvorog 200g'
        },
        {
          nameUz: 'Hilol Malinali Tvorog 200g Ixcham',
          nameRu: 'Творог Малиновый 200гр',
          barcode: '4780023450074',
          sku: 'HILOL-TVOROG-MALINA-200',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 9000,
          sellingPrice: 12000,
          totalPurchaseAmount: 9000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol malinali tvorog 200g'
        },
        {
          nameUz: 'Hilol Bananli Tvorog 200g Ixcham',
          nameRu: 'Творог Банановый 200гр',
          barcode: '4780023450081',
          sku: 'HILOL-TVOROG-BANAN-200',
          category: 'cat-kundalik',
          quantity: 1,
          unit: 'dona',
          costPrice: 9000,
          sellingPrice: 12000,
          totalPurchaseAmount: 9000,
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-15',
          description: 'Hilol shirin bananli tvorog 200g'
        },
        {
          nameUz: 'Hilol Malinali Ichimlik Yogurti 300g (5 dona)',
          nameRu: 'Yogurt malinoviy 300gr (5шт)',
          barcode: '4780023450098',
          sku: 'HILOL-YOGURT-MALINA-300',
          category: 'cat-kundalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 7500,
          sellingPrice: 10000,
          totalPurchaseAmount: 37500,
          imageUrl: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-20',
          description: 'Hilol malinali tabiiy ichimlik yogurti 300g'
        },
        {
          nameUz: 'Hilol Bananli Ichimlik Yogurti 300g (5 dona)',
          nameRu: 'Yogurt bananoviy 300gr (5шт)',
          barcode: '4780023450104',
          sku: 'HILOL-YOGURT-BANAN-300',
          category: 'cat-kundalik',
          quantity: 5,
          unit: 'dona',
          costPrice: 7500,
          sellingPrice: 10000,
          totalPurchaseAmount: 37500,
          imageUrl: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600&auto=format&fit=crop&q=80',
          expiryDate: '2026-10-20',
          description: 'Hilol bananli mayin ichimlik yogurti 300g'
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
      idempotencyKey: `user-inv-batch5-${inv.invoiceNumber}-${inv.arrivalDate}`,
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

importBatch5Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
