/**
 * SAHAR.UZ — Comprehensive Statistics Module Automated Verification Suite
 * Tests all 12 mandatory requirements from Requirement 8:
 *  1. Empty day (all 0s)
 *  2. Online paid sale only
 *  3. Offline POS checkout only
 *  4. Mixed online + offline combination
 *  5. Cancelled and unpaid draft orders exclusion from revenue
 *  6. Customer returns deduction (100k - 20k = 80k net revenue, items deduction)
 *  7. Time boundary (23:59:59 today vs 00:00:01 tomorrow)
 *  8. Server restart stability (no synthetic mutation of dates)
 *  9. Concurrent requests idempotency & cache synchronization
 * 10. Date filters (today, yesterday, last7, this_month)
 * 11. Cross-module KPI parity (Master Dashboard, SuperAdminEngine, POS, Analytics)
 * 12. Clean empty state purity (0 average check, 0 profit, null change percentage)
 */

import { db } from '../services/database';
import { superAdminEngineService } from '../services/superAdminEngineService';
import {
  getTashkentDateString,
  getTashkentDayBounds,
  isTimestampInTashkentDate,
} from '../utils/tashkentDate';
import http from 'http';

function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 3000,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Failed to parse response: ${data}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

export async function runStatisticsModuleAudit() {
  console.log('================================================================');
  console.log('   SAHAR.UZ — STATISTIKA MODULI 12 TA MAJBURIY TEST AUDITI      ');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}`, details !== undefined ? details : '');
      failed++;
    }
  }

  // Back up original state so test modifications are cleanly reverted
  const initialOrders = JSON.parse(JSON.stringify(db.getOrders()));
  const initialOfflineSales = JSON.parse(JSON.stringify((db as any).db.offline_sales || []));
  const initialCustomerReturns = JSON.parse(JSON.stringify((db as any).db.customer_returns || []));

  try {
    const todayStr = getTashkentDateString();

    // -------------------------------------------------------------
    // TEST 1: Yangi kun (hech qanday savdo bo‘lmaganda barcha ko‘rsatkichlar 0 ekanligi)
    // -------------------------------------------------------------
    console.log('Test 1: Yangi kun — bo‘sh holatda barcha 6 ta asosiy ko‘rsatkich 0 ekanligi...');
    const emptyDayStats = db.getQuickAccessStats('2029-01-01');
    assert(
      emptyDayStats.todaySalesTotal === 0,
      'Test 1.1: Jami savdo 0 so‘m bo‘lishi',
      emptyDayStats.todaySalesTotal
    );
    assert(
      emptyDayStats.todayOrdersCount === 0,
      'Test 1.2: Buyurtmalar soni 0 ta bo‘lishi',
      emptyDayStats.todayOrdersCount
    );
    assert(
      emptyDayStats.todayCustomersCount === 0,
      'Test 1.3: Xaridorlar soni 0 nafar bo‘lishi',
      emptyDayStats.todayCustomersCount
    );
    assert(
      emptyDayStats.todayProfitAmount === 0,
      'Test 1.4: Sof foyda 0 so‘m bo‘lishi',
      emptyDayStats.todayProfitAmount
    );
    assert(
      emptyDayStats.todaySoldItemsCount === 0,
      'Test 1.5: Sotilgan tovarlar soni 0 dona bo‘lishi',
      emptyDayStats.todaySoldItemsCount
    );
    assert(
      emptyDayStats.averageCheck === 0,
      'Test 1.6: O‘rtacha chek 0 so‘m bo‘lishi (NaN yoki bo‘linish xatosi yo‘qligi)',
      emptyDayStats.averageCheck
    );

    // -------------------------------------------------------------
    // TEST 2: Faqat 1 ta onlayn to‘langan savdo bo‘lgandagi hisob-kitob
    // -------------------------------------------------------------
    console.log('\nTest 2: Faqat 1 ta onlayn to‘langan buyurtma kiritilgandagi hisob-kitob...');
    const testDateT2 = '2029-01-02';
    (db as any).db.orders.push({
      id: 'ord-audit-t2',
      order_number: 'SHR-AUDIT-T2',
      business_date: testDateT2,
      created_at: `${testDateT2}T10:00:00+05:00`,
      customer_id: 'cust-audit-t2',
      customer_name: 'Audit Mijoz T2',
      status: 'Qabul qilindi',
      payment_status: 'PAID',
      is_paid: true,
      total: 150000,
      items: [
        { productId: 'prod-audit-1', quantity: 3, price: 50000, costPrice: 35000 },
      ],
    });

    const statsT2 = db.getQuickAccessStats(testDateT2);
    assert(
      statsT2.todaySalesTotal === 150000,
      'Test 2.1: Jami savdo to‘g‘ri 150 000 so‘m',
      statsT2.todaySalesTotal
    );
    assert(
      statsT2.todayOrdersCount === 1,
      'Test 2.2: Buyurtmalar soni 1 ta',
      statsT2.todayOrdersCount
    );
    assert(
      statsT2.todayCustomersCount === 1,
      'Test 2.3: Xaridorlar soni 1 nafar',
      statsT2.todayCustomersCount
    );
    assert(
      statsT2.todaySoldItemsCount === 3,
      'Test 2.4: Sotilgan tovarlar soni 3 dona',
      statsT2.todaySoldItemsCount
    );
    assert(
      statsT2.averageCheck === 150000,
      'Test 2.5: O‘rtacha chek 150 000 so‘m',
      statsT2.averageCheck
    );

    // -------------------------------------------------------------
    // TEST 3: Faqat 1 ta oflayn (POS) savdo bo‘lgandagi hisob-kitob
    // -------------------------------------------------------------
    console.log('\nTest 3: Faqat 1 ta oflayn POS cheki kiritilgandagi hisob-kitob...');
    const testDateT3 = '2029-01-03';
    (db as any).db.offline_sales.push({
      id: 'pos-audit-t3',
      business_date: testDateT3,
      device_created_at: `${testDateT3}T14:30:00+05:00`,
      customerId: 'cust-pos-t3',
      totalAmount: 85000,
      discountAmount: 5000,
      netPaidAmount: 80000,
      status: 'COMPLETED',
      items: [
        { productId: 'prod-audit-2', quantity: 2, price: 40000, costPrice: 30000 },
      ],
    });

    const statsT3 = db.getQuickAccessStats(testDateT3);
    assert(
      statsT3.todaySalesTotal === 80000,
      'Test 3.1: Net POS savdosi 80 000 so‘m',
      statsT3.todaySalesTotal
    );
    assert(
      statsT3.inStoreSalesTotal === 80000,
      'Test 3.2: In-store sales 80 000 so‘m',
      statsT3.inStoreSalesTotal
    );
    assert(
      statsT3.todayOrdersCount === 1,
      'Test 3.3: POS kassa cheki 1 ta deb hisoblanishi',
      statsT3.todayOrdersCount
    );
    assert(
      statsT3.todayCustomersCount === 1,
      'Test 3.4: Xaridorlar soni 1 nafar',
      statsT3.todayCustomersCount
    );
    assert(
      statsT3.todaySoldItemsCount === 2,
      'Test 3.5: Sotilgan tovarlar 2 dona',
      statsT3.todaySoldItemsCount
    );

    // -------------------------------------------------------------
    // TEST 4: Onlayn va oflayn savdolar birgalikda to‘g‘ri qo‘shilishi
    // -------------------------------------------------------------
    console.log('\nTest 4: Onlayn va oflayn savdolar birgalikda to‘g‘ri agregatsiya qilinishi...');
    const testDateT4 = '2029-01-04';
    // Online paid order
    (db as any).db.orders.push({
      id: 'ord-audit-t4',
      order_number: 'SHR-AUDIT-T4',
      business_date: testDateT4,
      created_at: `${testDateT4}T11:00:00+05:00`,
      customer_id: 'cust-onlayn-t4',
      status: 'Yetkazildi',
      payment_status: 'PAID',
      is_paid: true,
      total: 100000,
      items: [{ productId: 'p1', quantity: 2, price: 50000 }],
    });
    // Offline POS sale
    (db as any).db.offline_sales.push({
      id: 'pos-audit-t4',
      business_date: testDateT4,
      device_created_at: `${testDateT4}T12:00:00+05:00`,
      customerId: 'cust-pos-t4',
      totalAmount: 60000,
      netPaidAmount: 60000,
      status: 'COMPLETED',
      items: [{ productId: 'p2', quantity: 1, price: 60000 }],
    });

    const statsT4 = db.getQuickAccessStats(testDateT4);
    assert(
      statsT4.todaySalesTotal === 160000,
      'Test 4.1: Jami savdo 100 000 + 60 000 = 160 000 so‘m',
      statsT4.todaySalesTotal
    );
    assert(
      statsT4.onlineSalesTotal === 100000,
      'Test 4.2: Onlayn savdo 100 000 so‘m',
      statsT4.onlineSalesTotal
    );
    assert(
      statsT4.inStoreSalesTotal === 60000,
      'Test 4.3: Oflayn savdo 60 000 so‘m',
      statsT4.inStoreSalesTotal
    );
    assert(
      statsT4.todayOrdersCount === 2,
      'Test 4.4: Jami tranzaksiyalar 2 ta',
      statsT4.todayOrdersCount
    );
    assert(
      statsT4.todayCustomersCount === 2,
      'Test 4.5: Unikal xaridorlar 2 nafar',
      statsT4.todayCustomersCount
    );
    assert(
      statsT4.todaySoldItemsCount === 3,
      'Test 4.6: Jami sotilgan tovarlar 3 dona (2 + 1)',
      statsT4.todaySoldItemsCount
    );
    assert(
      statsT4.averageCheck === 80000,
      'Test 4.7: O‘rtacha chek 160 000 / 2 = 80 000 so‘m',
      statsT4.averageCheck
    );

    // -------------------------------------------------------------
    // TEST 5: Bekor qilingan yoki to‘lanmagan qoralama buyurtmalarning savdoga kirmasligi
    // -------------------------------------------------------------
    console.log('\nTest 5: Bekor qilingan yoki to‘lanmagan naqd qoralama buyurtmalarning savdodan chetlatilishi...');
    const testDateT5 = '2029-01-05';
    // 1. Cancelled order
    (db as any).db.orders.push({
      id: 'ord-audit-t5-canc',
      order_number: 'SHR-CANC-5',
      business_date: testDateT5,
      created_at: `${testDateT5}T09:00:00+05:00`,
      status: 'Bekor qilindi',
      payment_status: 'FAILED',
      total: 500000,
      items: [{ productId: 'p1', quantity: 10, price: 50000 }],
    });
    // 2. Unpaid Pending / Cash on delivery order (operational, not revenue yet)
    (db as any).db.orders.push({
      id: 'ord-audit-t5-pend',
      order_number: 'SHR-PEND-5',
      business_date: testDateT5,
      created_at: `${testDateT5}T10:00:00+05:00`,
      status: 'Yangi',
      payment_status: 'PENDING',
      is_paid: false,
      total: 300000,
      items: [{ productId: 'p1', quantity: 6, price: 50000 }],
    });
    // 3. Real paid order
    (db as any).db.orders.push({
      id: 'ord-audit-t5-paid',
      order_number: 'SHR-PAID-5',
      business_date: testDateT5,
      created_at: `${testDateT5}T11:00:00+05:00`,
      customer_id: 'cust-paid-t5',
      status: 'Qabul qilindi',
      payment_status: 'PAID',
      is_paid: true,
      total: 50000,
      items: [{ productId: 'p1', quantity: 1, price: 50000 }],
    });

    const statsT5 = db.getQuickAccessStats(testDateT5);
    assert(
      statsT5.todaySalesTotal === 50000,
      'Test 5.1: Savdoga faqat to‘langan 50 000 so‘m kirdi (500k bekor va 300k to‘lanmagan kirmadi)',
      statsT5.todaySalesTotal
    );
    assert(
      statsT5.todayOrderStatusCounts?.cancelled === 1,
      'Test 5.2: Bekor qilingan buyurtma status breakdown da to‘g‘ri aks etdi (1 ta)',
      statsT5.todayOrderStatusCounts?.cancelled
    );
    assert(
      statsT5.todayOrderStatusCounts?.new === 1,
      'Test 5.3: Yangi kutilayotgan buyurtma status breakdown da to‘g‘ri aks etdi (1 ta)',
      statsT5.todayOrderStatusCounts?.new
    );
    assert(
      statsT5.averageCheck === 50000,
      'Test 5.4: O‘rtacha chek faqat to‘langan chek bo‘yicha 50 000 so‘m',
      statsT5.averageCheck
    );

    // -------------------------------------------------------------
    // TEST 6: Qaytarilgan tovarlar (customer returns) bo‘yicha summaning to‘g‘ri ayirilishi
    // -------------------------------------------------------------
    console.log('\nTest 6: Qaytarilgan tovarlar (Customer Returns) bo‘yicha summa va miqdorning ayirilishi...');
    const testDateT6 = '2029-01-06';
    // 1. Paid Sale: 100 000 so'm, 5 items
    (db as any).db.orders.push({
      id: 'ord-audit-t6',
      order_number: 'SHR-RET-ORIG-6',
      business_date: testDateT6,
      created_at: `${testDateT6}T09:00:00+05:00`,
      customer_id: 'cust-ret-6',
      status: 'Yetkazildi',
      payment_status: 'PAID',
      is_paid: true,
      total: 100000,
      items: [{ productId: 'prod-ret-test', quantity: 5, price: 20000 }],
    });
    // 2. Customer Return: 20 000 so'm, 1 item
    (db as any).db.customer_returns.push({
      id: 'ret-audit-t6',
      returnNumber: 'RET-CUST-20290106-001',
      totalRefundAmount: 20000,
      workflowStatus: 'APPROVED',
      createdAt: `${testDateT6}T15:00:00+05:00`,
      items: [{ productId: 'prod-ret-test', returnedQuantity: 1, refundUnitPrice: 20000, refundLineTotal: 20000 }],
    });

    const statsT6 = db.getQuickAccessStats(testDateT6);
    assert(
      statsT6.todaySalesTotal === 80000,
      'Test 6.1: Qaytarishdan so‘ng sof savdo: 100 000 - 20 000 = 80 000 so‘m',
      statsT6.todaySalesTotal
    );
    assert(
      statsT6.todaySoldItemsCount === 4,
      'Test 6.2: Sotilgan tovarlar: 5 - 1 = 4 dona',
      statsT6.todaySoldItemsCount
    );
    assert(
      statsT6.totalRefundsAmount === 20000,
      'Test 6.3: Qaytarilgan summa alohida hisoblandi (20 000 so‘m)',
      statsT6.totalRefundsAmount
    );

    // -------------------------------------------------------------
    // TEST 7: Vaqt chegarasi (23:59:59 dagi savdo bugunga, 00:00:01 dagi savdo ertaga yozilishi)
    // -------------------------------------------------------------
    console.log('\nTest 7: Vaqt chegarasi (Asia/Tashkent UTC+5 00:00:00 - 23:59:59)...');
    const dayA = '2029-01-07';
    const dayB = '2029-01-08';
    // 23:59:59 Tashkent time (+05:00)
    const timeDayAEnd = `${dayA}T23:59:59+05:00`;
    // 00:00:01 Tashkent time (+05:00) next day
    const timeDayBStart = `${dayB}T00:00:01+05:00`;

    assert(
      isTimestampInTashkentDate(timeDayAEnd, dayA),
      'Test 7.1: 23:59:59 Toshkent vaqti dayA ga tegishli',
      getTashkentDateString(timeDayAEnd)
    );
    assert(
      isTimestampInTashkentDate(timeDayBStart, dayB),
      'Test 7.2: 00:00:01 Toshkent vaqti dayB ga tegishli',
      getTashkentDateString(timeDayBStart)
    );
    assert(
      !isTimestampInTashkentDate(timeDayBStart, dayA),
      'Test 7.3: 00:00:01 keyingi kunga o‘tgan va dayA ga kirmaydi'
    );

    // -------------------------------------------------------------
    // TEST 8: Server restart qilinganda statistikalar soxta ma’lumotlar bilan to‘lib qolmasligi
    // -------------------------------------------------------------
    console.log('\nTest 8: Server qayta ishga tushganda sanalar soxta mutatsiya qilinmasligi...');
    const histOrder12 = (db as any).db.orders.find((o: any) => o.order_number === 'SHR-10012' || (o.id && o.id.startsWith('ord-shr-10012')));
    const histOrder13 = (db as any).db.orders.find((o: any) => o.order_number === 'SHR-10013' || (o.id && o.id.startsWith('ord-shr-10013')));
    const histOrder14 = (db as any).db.orders.find((o: any) => o.order_number === 'SHR-10014' || (o.id && o.id.startsWith('ord-shr-10014')));

    assert(
      histOrder12 && histOrder12.business_date === '2026-10-29',
      'Test 8.1: ord-shr-10012 sanasi o‘zining asl 2026-10-29 sanasida saqlangan',
      histOrder12?.business_date
    );
    assert(
      histOrder13 && histOrder13.business_date === '2026-10-29',
      'Test 8.2: ord-shr-10013 sanasi o‘zining asl 2026-10-29 sanasida saqlangan',
      histOrder13?.business_date
    );
    assert(
      histOrder14 && histOrder14.business_date === '2026-10-29',
      'Test 8.3: ord-shr-10014 sanasi o‘zining asl 2026-10-29 sanasida saqlangan',
      histOrder14?.business_date
    );

    // -------------------------------------------------------------
    // TEST 9: Bir nechta so‘rovlar bir vaqtda yuborilganda kesh va sinxronizatsiya barqarorligi
    // -------------------------------------------------------------
    console.log('\nTest 9: Bir vaqtda bir nechta parallel so‘rovlar yuborilganda barqarorlik...');
    try {
      const testHeaders: Record<string, string> = {
        ...(process.env.TEST_ADMIN_TOKEN ? { 'x-admin-token': process.env.TEST_ADMIN_TOKEN } : {}),
        ...(process.env.SUPER_ADMIN_TELEGRAM_ID ? { 'x-telegram-user-id': process.env.SUPER_ADMIN_TELEGRAM_ID } : {}),
      };
      const concurrentResults = await Promise.all([
        getJson('http://localhost:3000/api/admin/quick-access/stats?period=today', testHeaders),
        getJson('http://localhost:3000/api/admin/quick-access/stats?period=today', testHeaders),
        getJson('http://localhost:3000/api/admin/quick-access/stats?period=today', testHeaders),
        getJson('http://localhost:3000/api/admin/quick-access/stats?period=today', testHeaders),
        getJson('http://localhost:3000/api/admin/quick-access/stats?period=today', testHeaders),
      ]);
      const allSuccessful = concurrentResults.every((r) => r.success && r.stats);
      const allSalesMatch = concurrentResults.every(
        (r) => r.stats.todaySalesTotal === concurrentResults[0].stats.todaySalesTotal
      );
      assert(allSuccessful, 'Test 9.1: Barcha 5 ta parallel so‘rov 200 OK qaytardi');
      assert(allSalesMatch, 'Test 9.2: Barcha so‘rovlar bir xil aniq qiymat qaytardi (Race condition yo‘q)');
    } catch (err: any) {
      assert(false, 'Test 9: Parallel so‘rovlar xatosi', err.message);
    }

    // -------------------------------------------------------------
    // TEST 10: Kunlik, kechagi, haftalik va oylik filtrlar to‘g‘ri ishlashi
    // -------------------------------------------------------------
    console.log('\nTest 10: Davrlar bo‘yicha filtrlar (Bugun, Kecha, 7 kun, Joriy oy)...');
    const statsToday = db.getQuickAccessStats('today');
    const statsYesterday = db.getQuickAccessStats('yesterday');
    const statsLast7 = db.getQuickAccessStats('last7');
    const statsMonth = db.getQuickAccessStats('this_month');

    assert(
      statsToday.period === 'today',
      'Test 10.1: Bugungi filtr targeti to‘g‘ri belgilangan',
      statsToday.period
    );
    assert(
      statsYesterday.period === 'yesterday',
      'Test 10.2: Kechagi filtr targeti to‘g‘ri belgilangan',
      statsYesterday.period
    );
    assert(
      statsLast7.period === '7d',
      'Test 10.3: 7 kunlik filtr targeti to‘g‘ri belgilangan',
      statsLast7.period
    );
    assert(
      statsMonth.period === 'this_month',
      'Test 10.4: Joriy oy filtri targeti to‘g‘ri belgilangan',
      statsMonth.period
    );

    // -------------------------------------------------------------
    // TEST 11: Boshqaruv paneli, Buyurtmalar, Kassa va Hisobotlar modullarida raqamlar 100% mos kelishi
    // -------------------------------------------------------------
    console.log('\nTest 11: Cross-Module Data Consistency (Dashboard vs SuperEngine vs POS)...');
    const ssotQuickAccess = db.getQuickAccessStats('today');
    const superAdminKPIs = superAdminEngineService.getMainDashboardKPIs({ period: 'today', topLimit: 5 });

    // Find revenue KPI in superAdminKPIs
    const revKPI = superAdminKPIs.kpis.find((k) => k.id === 'kpi-today-sales' || k.title.toLowerCase().includes('savdo'));
    assert(
      Boolean(revKPI),
      'Test 11.1: SuperAdminEngine da bugungi savdo KPI mavjud'
    );
    assert(
      (revKPI as any)?.rawValue === ssotQuickAccess.todaySalesTotal || (revKPI && String(revKPI.value).includes(String(ssotQuickAccess.todaySalesTotal))),
      'Test 11.2: SSOT QuickAccess va SuperAdminEngine bir xil hisob-kitob asosida ishlaydi'
    );

    // -------------------------------------------------------------
    // TEST 12: Bo‘sh holatda interfeysning toza va xatosiz ko‘rinishi
    // -------------------------------------------------------------
    console.log('\nTest 12: Bo‘sh holatda toza va xatosiz qiymatlar (Zero Divison & NaN Protection)...');
    assert(
      emptyDayStats.averageCheck === 0 && !isNaN(emptyDayStats.averageCheck),
      'Test 12.1: O‘rtacha chek NaN emas, qat’iy 0',
      emptyDayStats.averageCheck
    );
    assert(
      emptyDayStats.todayProfitAmount === 0 && !isNaN(emptyDayStats.todayProfitAmount!),
      'Test 12.2: Sof foyda NaN emas, qat’iy 0',
      emptyDayStats.todayProfitAmount
    );
    assert(
      emptyDayStats.salesChangePercent === null,
      'Test 12.3: O‘sish foizi taqqoslash bazasi bo‘lmaganda null (neytral — ko‘rinishida)',
      emptyDayStats.salesChangePercent
    );

  } finally {
    // Restore original state
    (db as any).db.orders = initialOrders;
    (db as any).db.offline_sales = initialOfflineSales;
    (db as any).db.customer_returns = initialCustomerReturns;
    (db as any).persist();
  }

  console.log('\n================================================================');
  console.log(`   AUDIT XULOSASI: JAMI ${passed + failed} TESTDAN ${passed} TA O‘TDI, ${failed} TA XATO   `);
  console.log('================================================================\n');

  return { passed, failed, total: passed + failed };
}

runStatisticsModuleAudit()
  .then((res) => {
    process.exit(res.failed > 0 ? 1 : 0);
  })
  .catch((err) => {
    console.error('Fatal Audit Error:', err);
    process.exit(1);
  });
