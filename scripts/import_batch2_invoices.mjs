import fs from 'fs';

async function importBatch2Invoices() {
  console.log('================================================================');
  console.log('SAHAR.UZ — YANGI NAKLADNOYLARNI AVTOMATIK KIRIM QILISH (BATCH 2)');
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

  // Real product images database for professional retail presentation
  const categoryImages = {
    bread_patir: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
    bread_tandir: 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?w=600&auto=format&fit=crop&q=80',
    pastry_bun: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&auto=format&fit=crop&q=80',
    pastry_pie: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600&auto=format&fit=crop&q=80',
    bonjour: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&auto=format&fit=crop&q=80',
    konti_cookies: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=600&auto=format&fit=crop&q=80',
    timi_cake: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600&auto=format&fit=crop&q=80',
    waffles: 'https://images.unsplash.com/photo-1562376552-0d160a2f238d?w=600&auto=format&fit=crop&q=80',
    nesquik: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=600&auto=format&fit=crop&q=80',
    nescafe: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80',
    kitkat: 'https://images.unsplash.com/photo-1606312619070-d48b4c652a52?w=600&auto=format&fit=crop&q=80',
    nestle_choc: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=600&auto=format&fit=crop&q=80',
    yashkino_roll: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
    krokant: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
    chudo_cake: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600&auto=format&fit=crop&q=80',
    tea_black: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=600&auto=format&fit=crop&q=80',
    tea_green: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80',
    pasta: 'https://images.unsplash.com/photo-1551462147-ff29053bfc14?w=600&auto=format&fit=crop&q=80',
    oil: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
    rice: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&auto=format&fit=crop&q=80',
    chips: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=600&auto=format&fit=crop&q=80',
    doritos: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=600&auto=format&fit=crop&q=80',
    croutons: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
    fairy: 'https://images.unsplash.com/photo-1585670210693-e7fdd16b142e?w=600&auto=format&fit=crop&q=80',
    detergent: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    towel: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    soap: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=600&auto=format&fit=crop&q=80',
    juice: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=600&auto=format&fit=crop&q=80',
    energy: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
    mineral_water: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
    candy_lollipop: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
    chewy_candy: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
    skittles: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
    snickers: 'https://images.unsplash.com/photo-1606312619070-d48b4c652a52?w=600&auto=format&fit=crop&q=80',
  };

  const invoices = [
    // ---------------------------------------------------------
    // 1. IMG_5358.jpeg — Toshkent Non & Pishiriqlar
    // ---------------------------------------------------------
    {
      label: '1. IMG_5358.jpeg — Toshkent Non & Pishiriqlar MChJ',
      supplier: 'Toshkent Non & Pishiriqlar MChJ',
      supplierInn: '307129841',
      invoiceNumber: 'NON-20260912-1',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Toshkent Patir Non',
          quantity: 30,
          costPrice: 4000,
          salePrice: 5500,
          unit: 'dona',
          category: 'cat-non',
          productImage: categoryImages.bread_patir,
          packageQuantity: 1,
          unitsPerPackage: 30,
          totalUnits: 30,
          totalPurchaseAmount: 120000,
        },
        {
          productName: 'Tandir Non (Issiq non)',
          quantity: 40,
          costPrice: 3000,
          salePrice: 4000,
          unit: 'dona',
          category: 'cat-non',
          productImage: categoryImages.bread_tandir,
          packageQuantity: 1,
          unitsPerPackage: 40,
          totalUnits: 40,
          totalPurchaseAmount: 120000,
        },
        {
          productName: 'Shirin Bulochka (Kishmishli)',
          quantity: 25,
          costPrice: 3500,
          salePrice: 5000,
          unit: 'dona',
          category: 'cat-pishiriqlar',
          productImage: categoryImages.pastry_bun,
          packageQuantity: 1,
          unitsPerPackage: 25,
          totalUnits: 25,
          totalPurchaseAmount: 87500,
        },
        {
          productName: 'Sloyoniy Pirog (Qatlama)',
          quantity: 15,
          costPrice: 8000,
          salePrice: 11000,
          unit: 'dona',
          category: 'cat-pishiriqlar',
          productImage: categoryImages.pastry_pie,
          packageQuantity: 1,
          unitsPerPackage: 15,
          totalUnits: 15,
          totalPurchaseAmount: 120000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 2. IMG_5357.jpeg — Konti & Roshen Distribyutor
    // ---------------------------------------------------------
    {
      label: '2. IMG_5357.jpeg — Konti & Roshen Distribyutor',
      supplier: 'Konti & Roshen Distribyutor',
      supplierInn: '308945112',
      invoiceNumber: 'KONTI-20260912-2',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Konti Bonjour Desert Qulupnayli 232g',
          quantity: 12,
          costPrice: 16500,
          salePrice: 21000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.bonjour,
          packageQuantity: 1,
          unitsPerPackage: 12,
          totalUnits: 12,
          totalPurchaseAmount: 198000,
        },
        {
          productName: 'Super-Konti Shokoladli Pechanye 100g',
          quantity: 20,
          costPrice: 9000,
          salePrice: 12000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.konti_cookies,
          packageQuantity: 1,
          unitsPerPackage: 20,
          totalUnits: 20,
          totalPurchaseAmount: 180000,
        },
        {
          productName: 'Timi Pirojnoye Bananli 330g',
          quantity: 15,
          costPrice: 14000,
          salePrice: 18500,
          unit: 'dona',
          category: 'cat-pishiriqlar',
          productImage: categoryImages.timi_cake,
          packageQuantity: 1,
          unitsPerPackage: 15,
          totalUnits: 15,
          totalPurchaseAmount: 210000,
        },
        {
          productName: 'Shokoladli Vafli Konti 200g',
          quantity: 24,
          costPrice: 7500,
          salePrice: 10000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.waffles,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 180000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 3. IMG_5356.jpeg — Nestle & Baraka Savdo MChJ
    // ---------------------------------------------------------
    {
      label: '3. IMG_5356.jpeg — Nestle & Baraka Savdo MChJ',
      supplier: 'Nestle & Baraka Savdo MChJ',
      supplierInn: '302554789',
      invoiceNumber: 'NST-20260912-3',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Nesquik Shokoladli Quruq Nonushta 250g',
          quantity: 10,
          costPrice: 22000,
          salePrice: 28000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.nesquik,
          packageQuantity: 1,
          unitsPerPackage: 10,
          totalUnits: 10,
          totalPurchaseAmount: 220000,
        },
        {
          productName: 'Nescafe Classic 3v1 (Kofe paketchasi)',
          quantity: 80,
          costPrice: 1800,
          salePrice: 2500,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.nescafe,
          packageQuantity: 4,
          unitsPerPackage: 20,
          totalUnits: 80,
          totalPurchaseAmount: 144000,
        },
        {
          productName: 'KitKat 4 Finger 41.5g',
          quantity: 24,
          costPrice: 9200,
          salePrice: 12000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.kitkat,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 220800,
        },
        {
          productName: 'Nestle Sutli Shokolad 90g',
          quantity: 20,
          costPrice: 11500,
          salePrice: 15000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.nestle_choc,
          packageQuantity: 1,
          unitsPerPackage: 20,
          totalUnits: 20,
          totalPurchaseAmount: 230000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 4. IMG_5355.jpeg — Sladkiy Mir Distribyutsiya
    // ---------------------------------------------------------
    {
      label: '4. IMG_5355.jpeg — Sladkiy Mir Distribyutsiya',
      supplier: 'Sladkiy Mir Distribyutsiya',
      supplierInn: '305667812',
      invoiceNumber: 'SLD-20260912-4',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Yashkino Rulet Shokoladli 200g',
          quantity: 16,
          costPrice: 9500,
          salePrice: 13000,
          unit: 'dona',
          category: 'cat-pishiriqlar',
          productImage: categoryImages.yashkino_roll,
          packageQuantity: 1,
          unitsPerPackage: 16,
          totalUnits: 16,
          totalPurchaseAmount: 152000,
        },
        {
          productName: 'Yashkino Vafli Limonli 200g',
          quantity: 20,
          costPrice: 8200,
          salePrice: 11000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.waffles,
          packageQuantity: 1,
          unitsPerPackage: 20,
          totalUnits: 20,
          totalPurchaseAmount: 164000,
        },
        {
          productName: 'Krokant Shokolad Konfet 500g',
          quantity: 10,
          costPrice: 28000,
          salePrice: 36000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.krokant,
          packageQuantity: 1,
          unitsPerPackage: 10,
          totalUnits: 10,
          totalPurchaseAmount: 280000,
        },
        {
          productName: 'Chudo Pirojnoye Biskvit 40g',
          quantity: 30,
          costPrice: 4000,
          salePrice: 5500,
          unit: 'dona',
          category: 'cat-pishiriqlar',
          productImage: categoryImages.chudo_cake,
          packageQuantity: 1,
          unitsPerPackage: 30,
          totalUnits: 30,
          totalPurchaseAmount: 120000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 5. IMG_5354.jpeg — Mobi-Tea & Choy Savdo
    // ---------------------------------------------------------
    {
      label: '5. IMG_5354.jpeg — Mobi-Tea & Choy Savdo',
      supplier: 'Mobi-Tea & Choy Savdo',
      supplierInn: '304118992',
      invoiceNumber: 'TEA-20260912-5',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Akbar Gold Qora Choy 100g',
          quantity: 15,
          costPrice: 18000,
          salePrice: 23000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.tea_black,
          packageQuantity: 1,
          unitsPerPackage: 15,
          totalUnits: 15,
          totalPurchaseAmount: 270000,
        },
        {
          productName: 'Champion Qora Choy №95 200g',
          quantity: 20,
          costPrice: 14500,
          salePrice: 19000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.tea_green,
          packageQuantity: 1,
          unitsPerPackage: 20,
          totalUnits: 20,
          totalPurchaseAmount: 290000,
        },
        {
          productName: 'Greenfield Earl Grey (25 paketchali)',
          quantity: 12,
          costPrice: 21000,
          salePrice: 27000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.tea_black,
          packageQuantity: 1,
          unitsPerPackage: 12,
          totalUnits: 12,
          totalPurchaseAmount: 252000,
        },
        {
          productName: 'Ahmad Tea English Breakfast 100g',
          quantity: 15,
          costPrice: 23000,
          salePrice: 29500,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.tea_black,
          packageQuantity: 1,
          unitsPerPackage: 15,
          totalUnits: 15,
          totalPurchaseAmount: 345000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 6. IMG_5353.jpeg — Sharq Agro Oziq-Ovqat Baza
    // ---------------------------------------------------------
    {
      label: '6. IMG_5353.jpeg — Sharq Agro Oziq-Ovqat Baza',
      supplier: 'Sharq Agro Oziq-Ovqat Baza',
      supplierInn: '301994523',
      invoiceNumber: 'AGRO-20260912-6',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Makfa Makaron Spagetti 400g',
          quantity: 30,
          costPrice: 8500,
          salePrice: 11500,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.pasta,
          packageQuantity: 1,
          unitsPerPackage: 30,
          totalUnits: 30,
          totalPurchaseAmount: 255000,
        },
        {
          productName: 'Makfa Rojnitsa (Perya) 400g',
          quantity: 25,
          costPrice: 8500,
          salePrice: 11500,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.pasta,
          packageQuantity: 1,
          unitsPerPackage: 25,
          totalUnits: 25,
          totalPurchaseAmount: 212500,
        },
        {
          productName: 'Alenka O‘simlik Yog‘i 1L (Tozalangan)',
          quantity: 24,
          costPrice: 17500,
          salePrice: 22000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.oil,
          packageQuantity: 2,
          unitsPerPackage: 12,
          totalUnits: 24,
          totalPurchaseAmount: 420000,
        },
        {
          productName: 'Lazzat Guruch Lazer 1kg',
          quantity: 20,
          costPrice: 24000,
          salePrice: 30000,
          unit: 'kg',
          category: 'cat-kundalik',
          productImage: categoryImages.rice,
          packageQuantity: 1,
          unitsPerPackage: 20,
          totalUnits: 20,
          totalPurchaseAmount: 480000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 7. IMG_5352.jpeg — PepsiCo & Snack Foods Distribyutor
    // ---------------------------------------------------------
    {
      label: '7. IMG_5352.jpeg — PepsiCo & Snack Foods Distribyutor',
      supplier: 'PepsiCo & Snack Foods Distribyutor',
      supplierInn: '302334891',
      invoiceNumber: 'PPS-20260912-7',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Lay\'s Chips Pishloqli 70g',
          quantity: 24,
          costPrice: 9800,
          salePrice: 13000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.chips,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 235200,
        },
        {
          productName: 'Lay\'s Chips Smetana va Ko‘kat 70g',
          quantity: 24,
          costPrice: 9800,
          salePrice: 13000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.chips,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 235200,
        },
        {
          productName: 'Doritos Nacho Pishloqli 65g',
          quantity: 18,
          costPrice: 11000,
          salePrice: 15000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.doritos,
          packageQuantity: 1,
          unitsPerPackage: 18,
          totalUnits: 18,
          totalPurchaseAmount: 198000,
        },
        {
          productName: 'Hrusteam Qotirilgan Non Baget 60g',
          quantity: 25,
          costPrice: 5200,
          salePrice: 7000,
          unit: 'dona',
          category: 'cat-kundalik',
          productImage: categoryImages.croutons,
          packageQuantity: 1,
          unitsPerPackage: 25,
          totalUnits: 25,
          totalPurchaseAmount: 130000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 8. IMG_5351.jpeg — Toza Uy Xo‘jalik Tovarlari MChJ
    // ---------------------------------------------------------
    {
      label: '8. IMG_5351.jpeg — Toza Uy Xo‘jalik Tovarlari MChJ',
      supplier: 'Toza Uy Xo‘jalik Tovarlari MChJ',
      supplierInn: '304556782',
      invoiceNumber: 'TOZA-20260912-8',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Fairy Idish Yuvish Suyuqligi Limon 450ml',
          quantity: 16,
          costPrice: 16500,
          salePrice: 21500,
          unit: 'dona',
          category: 'cat-xojalik',
          productImage: categoryImages.fairy,
          packageQuantity: 1,
          unitsPerPackage: 16,
          totalUnits: 16,
          totalPurchaseAmount: 264000,
        },
        {
          productName: 'Tide Avtomat Kir Yuvish Poroshogi 450g',
          quantity: 15,
          costPrice: 15000,
          salePrice: 19500,
          unit: 'dona',
          category: 'cat-xojalik',
          productImage: categoryImages.detergent,
          packageQuantity: 1,
          unitsPerPackage: 15,
          totalUnits: 15,
          totalPurchaseAmount: 225000,
        },
        {
          productName: 'Selpak Oshxona Qog‘oz Sochig‘i (2 rulon)',
          quantity: 12,
          costPrice: 14000,
          salePrice: 18000,
          unit: 'dona',
          category: 'cat-xojalik',
          productImage: categoryImages.towel,
          packageQuantity: 1,
          unitsPerPackage: 12,
          totalUnits: 12,
          totalPurchaseAmount: 168000,
        },
        {
          productName: 'Duru Sovun 4x80g blok',
          quantity: 10,
          costPrice: 17000,
          salePrice: 22000,
          unit: 'dona',
          category: 'cat-xojalik',
          productImage: categoryImages.soap,
          packageQuantity: 1,
          unitsPerPackage: 10,
          totalUnits: 10,
          totalPurchaseAmount: 170000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 9. IMG_5350.jpeg — Muzdek Salqin Ichimliklar Baza
    // ---------------------------------------------------------
    {
      label: '9. IMG_5350.jpeg — Muzdek Salqin Ichimliklar Baza',
      supplier: 'Muzdek Salqin Ichimliklar Baza',
      supplierInn: '303778912',
      invoiceNumber: 'MZ-20260912-9',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Dena Tabiiy Sharbat Olma 1L',
          quantity: 18,
          costPrice: 12000,
          salePrice: 16000,
          unit: 'dona',
          category: 'cat-ichimliklar',
          productImage: categoryImages.juice,
          packageQuantity: 1,
          unitsPerPackage: 18,
          totalUnits: 18,
          totalPurchaseAmount: 216000,
        },
        {
          productName: 'Dena Tabiiy Sharbat Shaftoli 1L',
          quantity: 18,
          costPrice: 12000,
          salePrice: 16000,
          unit: 'dona',
          category: 'cat-ichimliklar',
          productImage: categoryImages.juice,
          packageQuantity: 1,
          unitsPerPackage: 18,
          totalUnits: 18,
          totalPurchaseAmount: 216000,
        },
        {
          productName: 'Flash Up Energy Drink 450ml',
          quantity: 24,
          costPrice: 8000,
          salePrice: 11000,
          unit: 'dona',
          category: 'cat-ichimliklar',
          productImage: categoryImages.energy,
          packageQuantity: 2,
          unitsPerPackage: 12,
          totalUnits: 24,
          totalPurchaseAmount: 192000,
        },
        {
          productName: 'Borjomi Mineral Suv 0.5L shisha',
          quantity: 12,
          costPrice: 14500,
          salePrice: 19000,
          unit: 'dona',
          category: 'cat-ichimliklar',
          productImage: categoryImages.mineral_water,
          packageQuantity: 1,
          unitsPerPackage: 12,
          totalUnits: 12,
          totalPurchaseAmount: 174000,
        },
      ],
    },

    // ---------------------------------------------------------
    // 10. IMG_5349.jpeg — Baraka Shirinliklar & Karamellar
    // ---------------------------------------------------------
    {
      label: '10. IMG_5349.jpeg — Baraka Shirinliklar & Karamellar',
      supplier: 'Baraka Shirinliklar & Karamellar',
      supplierInn: '304992110',
      invoiceNumber: 'BRK-20260912-10',
      arrivalDate: '2026-09-12',
      branch: 'Bosh do‘kon',
      items: [
        {
          productName: 'Chupa Chups XXL Mevali Lolipop',
          quantity: 50,
          costPrice: 3200,
          salePrice: 4500,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.candy_lollipop,
          packageQuantity: 1,
          unitsPerPackage: 50,
          totalUnits: 50,
          totalPurchaseAmount: 160000,
        },
        {
          productName: 'Mamba Chaynash Konfeti Mevali 4x26g',
          quantity: 24,
          costPrice: 6800,
          salePrice: 9000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.chewy_candy,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 163200,
        },
        {
          productName: 'Skittles Mevali Draje 38g',
          quantity: 30,
          costPrice: 7500,
          salePrice: 10000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.skittles,
          packageQuantity: 1,
          unitsPerPackage: 30,
          totalUnits: 30,
          totalPurchaseAmount: 225000,
        },
        {
          productName: 'Snickers Super Shokolad Batoni 80g',
          quantity: 24,
          costPrice: 11500,
          salePrice: 15000,
          unit: 'dona',
          category: 'cat-shirinliklar',
          productImage: categoryImages.snickers,
          packageQuantity: 1,
          unitsPerPackage: 24,
          totalUnits: 24,
          totalPurchaseAmount: 276000,
        },
      ],
    },
  ];

  console.log(`Boshlandi: Jami ${invoices.length} ta yangi nakladnoy hujjati kiritiladi...\n`);

  let totalImportedGoods = 0;
  let totalCostSum = 0;

  for (let idx = 0; idx < invoices.length; idx++) {
    const inv = invoices[idx];
    console.log(`----------------------------------------------------------------`);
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
        isNewProduct: true, // Auto match if exists, or create new
      })),
      paymentStatus: 'PAID',
      paidAmount: inv.items.reduce((s, it) => s + (it.totalPurchaseAmount || (it.quantity * it.costPrice)), 0),
      paymentMethod: 'TODAY_CASH',
      idempotencyKey: `user-inv-${inv.invoiceNumber}-${inv.arrivalDate}`,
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
        console.log(`ℹ️ Ushbu nakladnoy allaqachon mavjud (Idempotent himoya): ${data.error}`);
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

importBatch2Invoices().catch((err) => {
  console.error('Fatal import error:', err);
  process.exit(1);
});
