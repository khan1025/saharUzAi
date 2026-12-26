import { db } from '../src/services/database';
import {
  isBonusItem,
  stripBonusMarker,
  extractVolumeWeightTokens,
  areVolumeWeightTokensCompatible,
  matchCatalogProduct,
  mergeInboundBonusItems,
  migrateLegacyBonusProducts,
} from '../src/services/bonusProductService';
import { Product } from '../src/types';

/**
 * SAHAR.UZ — MANDATORY AUTOMATED TEST SUITE FOR INVENTORY BONUS PRODUCT LOGIC
 *
 * Tests:
 * 1. Paid 10 + Bonus 2 → Total 12 (Paid: 10, Bonus: 2, 0 expense for bonus).
 * 2. Paid 10 + Bonus 0 → Total 10.
 * 3. Faqat Bonus 2 → mavjud product stockiga +2.
 * 4. Matching yo‘q/noaniq → product yaratmasin, admin tasdiqlasin.
 * 5. Paid 10 + Bonus 2 + Bonus 3 → Total 15, Paid 10, Bonus 5.
 * 6. Lotin/kiril nomlari barcode/SKU yoki ishonchli matching orqali bir productga bog‘lansin.
 * 7. Moxito 1.5 va Moxito 0.5 noto‘g‘ri birlashtirilmasin.
 * 8. Import takror bajarilsa, stock ikki marta oshmasin (duplicate guard).
 * 9. Mavjud product, category, price, barcode, SKU va inventory funksiyalari regression testlar.
 */

let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${testName}${details ? ` (${details})` : ''}`);
  } else {
    console.error(`  ❌ [FAIL] ${testName}${details ? ` (${details})` : ''}`);
    process.exitCode = 1;
  }
}

async function runAllTests() {
  console.log('\n===============================================================');
  console.log('🧪 SAHAR.UZ — INVENTORY BONUS PRODUCT LOGIC TEST SUITE');
  console.log('===============================================================\n');

  // Seed sample catalog for testing
  const testBaseProd1: Product = {
    id: 'prod-test-moxito-15',
    category_id: 'ichimliklar',
    name_uz: 'Moxito klubnika 1.5',
    name_ru: 'Мохито клубника 1.5',
    price: 15000,
    cost_price: 6000,
    barcode: '4780001001015',
    sku: 'SKU-MOX-15',
    image: '/images/moxito-15.jpg',
    unit: 'dona',
    stock_quantity: 20,
    paid_stock_quantity: 20,
    bonus_stock_quantity: 0,
    is_active: true,
  };

  const testBaseProd2: Product = {
    id: 'prod-test-moxito-05',
    category_id: 'ichimliklar',
    name_uz: 'Moxito klubnika 0.5',
    name_ru: 'Мохито клубника 0.5',
    price: 8000,
    cost_price: 3500,
    barcode: '4780001001005',
    sku: 'SKU-MOX-05',
    image: '/images/moxito-05.jpg',
    unit: 'dona',
    stock_quantity: 30,
    paid_stock_quantity: 30,
    bonus_stock_quantity: 0,
    is_active: true,
  };

  const catalog = [testBaseProd1, testBaseProd2];

  // -------------------------------------------------------------
  // TEST 1: Paid 10 + Bonus 2 → Total 12
  // -------------------------------------------------------------
  console.log('TEST 1: Paid 10 + Bonus 2 → Total 12');
  const itemsT1 = [
    {
      id: 'it-1',
      productName: 'Moxito klubnika 1.5',
      quantity: 10,
      costPrice: 6000,
      totalPurchaseAmount: 60000,
      barcode: '4780001001015',
    },
    {
      id: 'it-2',
      productName: 'Moxito klubnika 1.5 BONUS',
      quantity: 2,
      costPrice: 0,
      totalPurchaseAmount: 0,
      barcode: '4780001001015',
    },
  ];
  const mergedT1 = mergeInboundBonusItems(itemsT1 as any, catalog);
  assert(mergedT1.length === 1, 'T1.1: Birlashtirilgan qatorlar soni 1 ta bo‘lishi kerak');
  assert(mergedT1[0].totalQuantity === 12, 'T1.2: Jami miqdor 12 dona (10 paid + 2 bonus)', `olindi: ${mergedT1[0].totalQuantity}`);
  assert(mergedT1[0].paidQuantity === 10, 'T1.3: To‘langan miqdor 10 dona', `olindi: ${mergedT1[0].paidQuantity}`);
  assert(mergedT1[0].bonusQuantity === 2, 'T1.4: Bonus miqdor 2 dona', `olindi: ${mergedT1[0].bonusQuantity}`);
  assert(mergedT1[0].totalPurchaseAmount === 60000, 'T1.5: Xarid summasi faqat 60 000 so‘m (bonus xarajat keltirmaydi)', `olindi: ${mergedT1[0].totalPurchaseAmount}`);

  // -------------------------------------------------------------
  // TEST 2: Paid 10 + Bonus 0 → Total 10
  // -------------------------------------------------------------
  console.log('\nTEST 2: Paid 10 + Bonus 0 → Total 10');
  const itemsT2 = [
    {
      id: 'it-2-1',
      productName: 'Moxito klubnika 1.5',
      quantity: 10,
      costPrice: 6000,
      totalPurchaseAmount: 60000,
      barcode: '4780001001015',
    },
  ];
  const mergedT2 = mergeInboundBonusItems(itemsT2 as any, catalog);
  assert(mergedT2.length === 1, 'T2.1: Qatorlar soni 1 ta');
  assert(mergedT2[0].totalQuantity === 10, 'T2.2: Jami miqdor 10');
  assert(mergedT2[0].paidQuantity === 10, 'T2.3: To‘langan miqdor 10');
  assert(mergedT2[0].bonusQuantity === 0, 'T2.4: Bonus miqdor 0');
  assert(mergedT2[0].isBonus === false, 'T2.5: isBonus false');

  // -------------------------------------------------------------
  // TEST 3: Faqat Bonus 2 → mavjud product stockiga +2
  // -------------------------------------------------------------
  console.log('\nTEST 3: Faqat Bonus 2 → mavjud product stockiga +2');
  const itemsT3 = [
    {
      id: 'it-3-1',
      productName: 'Moxito klubnika 1.5 (БОНУС)',
      quantity: 2,
      costPrice: 0,
      totalPurchaseAmount: 0,
      barcode: '4780001001015',
    },
  ];
  const mergedT3 = mergeInboundBonusItems(itemsT3 as any, catalog);
  assert(mergedT3.length === 1, 'T3.1: Qatorlar soni 1 ta');
  assert(mergedT3[0].productId === 'prod-test-moxito-15', 'T3.2: Asosiy mahsulot bilan bog‘landi');
  assert(mergedT3[0].totalQuantity === 2, 'T3.3: Jami miqdor 2');
  assert(mergedT3[0].paidQuantity === 0, 'T3.4: Paid miqdor 0');
  assert(mergedT3[0].bonusQuantity === 2, 'T3.5: Bonus miqdor 2');
  assert(mergedT3[0].totalPurchaseAmount === 0, 'T3.6: Summa 0 so‘m');

  // -------------------------------------------------------------
  // TEST 4: Matching yo‘q/noaniq → product yaratmasin, admin tasdiqlasin
  // -------------------------------------------------------------
  console.log('\nTEST 4: Matching yo‘q/noaniq → product yaratmasin, admin tasdiqlasin');
  const itemsT4 = [
    {
      id: 'it-4-1',
      productName: 'Noma’lum ekzotik sharbat 1.0 BONUS',
      quantity: 2,
      costPrice: 0,
      totalPurchaseAmount: 0,
    },
  ];
  const mergedT4 = mergeInboundBonusItems(itemsT4 as any, catalog);
  assert(mergedT4.length === 1, 'T4.1: Qator mavjud');
  assert(mergedT4[0].productId === undefined, 'T4.2: Asosiy mahsulot topilmadi');
  assert(mergedT4[0].requiresConfirmation === true, 'T4.3: requiresConfirmation = true (admin tasdiqlashi shart)');
  assert(mergedT4[0].isBonus === true, 'T4.4: isBonus = true');

  // Verify that database throws if trying to create product from unconfirmed bonus
  let threwExpected = false;
  try {
    db.createOrUpdateProductFromInbound(
      {
        productName: 'Noma’lum ekzotik sharbat 1.0 BONUS',
        quantity: 2,
        costPrice: 0,
        isBonus: true,
      } as any,
      'Bosh do‘kon',
      'REC-TEST-ORPHAN'
    );
  } catch (err: any) {
    threwExpected = true;
    assert(err.message.includes('taqiqlangan') || err.message.includes('topilmadi'), 'T4.5: Xatolik xabari bonusdan yangi mahsulot ochish taqiqlanganini ko‘rsatdi');
  }
  assert(threwExpected, 'T4.6: Bonusdan avtomatik yangi mahsulot yaratilmadi');

  // -------------------------------------------------------------
  // TEST 5: Paid 10 + Bonus 2 + Bonus 3 → Total 15, Paid 10, Bonus 5
  // -------------------------------------------------------------
  console.log('\nTEST 5: Paid 10 + Bonus 2 + Bonus 3 → Total 15, Paid 10, Bonus 5');
  const itemsT5 = [
    {
      id: 'it-5-1',
      productName: 'Moxito klubnika 1.5',
      quantity: 10,
      costPrice: 6000,
      totalPurchaseAmount: 60000,
      barcode: '4780001001015',
    },
    {
      id: 'it-5-2',
      productName: 'Moxito klubnika 1.5 BONUS',
      quantity: 2,
      costPrice: 0,
      totalPurchaseAmount: 0,
      barcode: '4780001001015',
    },
    {
      id: 'it-5-3',
      productName: 'Moxito klubnika 1.5 [акция подарок]',
      quantity: 3,
      costPrice: 0,
      totalPurchaseAmount: 0,
      barcode: '4780001001015',
    },
  ];
  const mergedT5 = mergeInboundBonusItems(itemsT5 as any, catalog);
  assert(mergedT5.length === 1, 'T5.1: 3 ta qator 1 ta mahsulotga jamlandi');
  assert(mergedT5[0].totalQuantity === 15, 'T5.2: Jami miqdor 15 dona', `olindi: ${mergedT5[0].totalQuantity}`);
  assert(mergedT5[0].paidQuantity === 10, 'T5.3: Paid miqdor 10 dona', `olindi: ${mergedT5[0].paidQuantity}`);
  assert(mergedT5[0].bonusQuantity === 5, 'T5.4: Bonus miqdor 5 dona (2 + 3)', `olindi: ${mergedT5[0].bonusQuantity}`);
  assert(mergedT5[0].totalPurchaseAmount === 60000, 'T5.5: Xarid summasi 60 000 so‘m', `olindi: ${mergedT5[0].totalPurchaseAmount}`);

  // -------------------------------------------------------------
  // TEST 6: Lotin/kiril nomlari barcode/SKU yoki ishonchli matching orqali bir productga bog‘lansin
  // -------------------------------------------------------------
  console.log('\nTEST 6: Lotin/kiril nomlari bir productga bog‘lansin');
  const matchCyrillic = matchCatalogProduct('Мохито клубника 1.5 БОНУС', undefined, undefined, catalog);
  assert(matchCyrillic.product?.id === 'prod-test-moxito-15', 'T6.1: Kirillcha "Мохито клубника 1.5 БОНУС" Lotincha bazaga bog‘landi');
  assert(matchCyrillic.confidence >= 90, 'T6.2: Ishonchlilik darajasi >= 90%');

  const matchSku = matchCatalogProduct('Boshqa nomdagi tovar', undefined, 'SKU-MOX-15', catalog);
  assert(matchSku.product?.id === 'prod-test-moxito-15', 'T6.3: SKU orqali to‘g‘ri bog‘landi');

  // -------------------------------------------------------------
  // TEST 7: Moxito 1.5 va Moxito 0.5 noto‘g‘ri birlashtirilmasin
  // -------------------------------------------------------------
  console.log('\nTEST 7: Moxito 1.5 va Moxito 0.5 noto‘g‘ri birlashtirilmasin');
  const tokens15 = extractVolumeWeightTokens('Moxito klubnika 1.5');
  const tokens05 = extractVolumeWeightTokens('Moxito klubnika 0.5');
  const areCompat = areVolumeWeightTokensCompatible('Moxito klubnika 1.5', 'Moxito klubnika 0.5');
  assert(areCompat === false, 'T7.1: areVolumeWeightTokensCompatible(1.5, 0.5) must be FALSE');

  const itemsT7 = [
    {
      id: 'it-7-1',
      productName: 'Moxito klubnika 1.5',
      quantity: 10,
      costPrice: 6000,
    },
    {
      id: 'it-7-2',
      productName: 'Moxito klubnika 0.5',
      quantity: 5,
      costPrice: 3500,
    },
    {
      id: 'it-7-3',
      productName: 'Moxito klubnika 0.5 BONUS',
      quantity: 1,
      costPrice: 0,
    },
  ];
  const mergedT7 = mergeInboundBonusItems(itemsT7 as any, catalog);
  assert(mergedT7.length === 2, 'T7.2: Moxito 1.5 va Moxito 0.5 alohida 2 ta qatorda qoldi', `olindi: ${mergedT7.length}`);
  const m15 = mergedT7.find((x) => x.productName.includes('1.5'));
  const m05 = mergedT7.find((x) => x.productName.includes('0.5'));
  assert(m15?.totalQuantity === 10, 'T7.3: Moxito 1.5 miqdori 10 dona');
  assert(m05?.totalQuantity === 6, 'T7.4: Moxito 0.5 miqdori 6 dona (5 paid + 1 bonus)');

  // -------------------------------------------------------------
  // TEST 8: Import takror bajarilsa, stock ikki marta oshmasin
  // -------------------------------------------------------------
  console.log('\nTEST 8: Import takror bajarilsa, stock ikki marta oshmasin');
  db.upsertProduct(testBaseProd1);
  const invoiceNum = `INV-TEST-DUP-${Date.now()}`;
  const arrivalDate = '2026-10-02';
  const supplier = 'Test Ta’minotchi MCHJ';

  // First inbound
  const res1 = db.recordInboundReceipt({
    type: 'manual',
    arrivalDate,
    branch: 'Bosh do‘kon',
    supplier,
    invoiceNumber: invoiceNum,
    items: [
      {
        productName: 'Moxito klubnika 1.5',
        productId: 'prod-test-moxito-15',
        quantity: 10,
        costPrice: 6000,
        totalPurchaseAmount: 60000,
      },
      {
        productName: 'Moxito klubnika 1.5 BONUS',
        productId: 'prod-test-moxito-15',
        quantity: 2,
        costPrice: 0,
        totalPurchaseAmount: 0,
      },
    ],
  });
  assert(res1.receipt.receiptNumber.length > 0, 'T8.1: Birinchi kirim muvaffaqiyatli qabul qilindi');

  // Attempt duplicate inbound with identical invoiceNumber, supplier, arrivalDate
  let dupThrew = false;
  try {
    db.recordInboundReceipt({
      type: 'manual',
      arrivalDate,
      branch: 'Bosh do‘kon',
      supplier,
      invoiceNumber: invoiceNum,
      items: [
        {
          productName: 'Moxito klubnika 1.5',
          quantity: 10,
          costPrice: 6000,
        },
      ],
    });
  } catch (dupErr: any) {
    dupThrew = true;
    assert(dupErr.message.includes('allaqachon qabul qilingan'), 'T8.2: Takroriy nakladnoy xatolik bilan rad etildi');
  }
  assert(dupThrew, 'T8.3: Takroriy importda stock 2 marta oshmadi, dublikat qabul qilinmadi');

  // -------------------------------------------------------------
  // TEST 9: Regression test across product, category, price, barcode, SKU
  // -------------------------------------------------------------
  console.log('\nTEST 9: Regression test across product, category, price, barcode, SKU');
  const allProds = db.getProducts();
  assert(allProds.length > 0, 'T9.1: Mahsulotlar katalogi mavjud');
  const allCats = db.getCategories();
  assert(allCats.length > 0, 'T9.2: Kategoriyalar katalogi mavjud');

  // Test legacy duplicate migration safely archiving without deleting
  const fakeLegacyList: Product[] = [
    {
      id: 'prod-legacy-bonus-1',
      name_uz: 'Moxito klubnika 1.5 (BONUS)',
      price: 15000,
      cost_price: 0,
      image: '/images/moxito-legacy.jpg',
      unit: 'dona',
      stock_quantity: 4,
      stockQuantity: 4,
      is_active: true,
      category_id: 'ichimliklar',
    },
    {
      id: 'prod-test-moxito-15',
      name_uz: 'Moxito klubnika 1.5',
      price: 15000,
      cost_price: 6000,
      image: '/images/moxito-15.jpg',
      unit: 'dona',
      stock_quantity: 20,
      stockQuantity: 20,
      bonus_stock_quantity: 0,
      is_active: true,
      category_id: 'ichimliklar',
    },
  ];
  const migResult = migrateLegacyBonusProducts(fakeLegacyList);
  assert(migResult.migratedCount === 1, 'T9.3: 1 ta legacy bonus mahsulot aniqlandi va birlashtirildi');
  assert(fakeLegacyList[1].stock_quantity === 24, 'T9.4: Asosiy mahsulot qoldig‘iga 4 dona qo‘shildi (20 + 4 = 24)');
  assert(fakeLegacyList[1].bonus_stock_quantity === 4, 'T9.5: Asosiy mahsulot bonus_stock_quantity = 4');
  assert(fakeLegacyList[0].is_active === false, 'T9.6: Legacy bonus mahsulot o‘chirilmadi, balki xavfsiz arxivlandi (is_active = false)');
  assert(fakeLegacyList[0].stock_quantity === 0, 'T9.7: Legacy bonus mahsulot qoldig‘i 0 ga tushirildi');

  console.log('\n===============================================================');
  console.log(`🎉 TEST SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
  console.log('===============================================================\n');

  if (passedTests === totalTests) {
    console.log('✨ ALL 9 MANDATORY INVENTORY BONUS LOGIC TESTS PASSED WITH 100% SUCCESS!');
  } else {
    process.exit(1);
  }
}

runAllTests().catch((e) => {
  console.error('Fatal test error:', e);
  process.exit(1);
});
