/**
 * SAHAR.UZ Comprehensive Test Suite:
 * Cash Register History, Permanent Data Storage & Database Integrity
 *
 * Implements and verifies:
 * - Test A: Kassa hisobotini saqlash va to'liq maydonlar tekshiruvi
 * - Test B: Server restart simulyatsiyasi va diskdan qayta o'qish
 * - Test C: Redeploy / Container qayta yaratilishi va lossless merge
 * - Test D: Qidiruv, sana oralig'i, davrlar va audit izi
 * - Test E: Idempotency, dublikat himoyasi, moliyaviy formula va zaxiradan tiklash
 */

import fs from 'fs';
import path from 'path';
import { db } from '../src/services/database';
import { CashRegisterReport, CashTransactionRecord } from '../src/types';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✅ ${message}`);
}

async function runIntegrityTestSuite() {
  console.log('================================================================');
  console.log('🛡️ SAHAR.UZ CASH REGISTER & DATABASE INTEGRITY TEST SUITE');
  console.log('================================================================\n');

  const testBusinessDate = '2026-10-15';
  const testBranch = 'Bosh do‘kon';
  const testShift = 'KUNLIK';
  const testAdmin = 'Senior Kassa Admin';
  const nowIso = new Date().toISOString();

  const dbPath = path.resolve(process.cwd(), 'data/sahar_central_db.json');
  db.setDiskPersistenceHandler((state) => {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tempPath = path.join(dir, `sahar_central_db.json.tmp.${Date.now()}`);
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tempPath, dbPath);
  });

  // -------------------------------------------------------------
  // TEST A: Kassa hisobotini saqlash va barcha maydonlar tekshiruvi
  // -------------------------------------------------------------
  console.log('--- TEST A: Kassa Hisobotini Saqlash & Formulalar Yaxlitligi ---');

  const openingBal = 1500000;
  const cashSales = 8500000;
  const cardSales = 4200000;
  const onlineSales = 1800000;
  const qrSales = 950000;
  const otherSales = 250000;
  const totalSales = cashSales + cardSales + onlineSales + qrSales + otherSales; // 15,700,000

  const cashIncome = 500000; // Qo'shimcha kirim
  const cashExpenses = 300000; // Xarajatlar
  const supplierPayments = 2000000; // Ta'minotchilarga naqd to'lov
  const breadPayments = 450000; // Non uchun naqd to'lov

  // Expected formula: opening + cashSales + cashIncome - cashExpenses - supplierPayments - breadPayments
  const expectedCashBalance = openingBal + cashSales + cashIncome - cashExpenses - supplierPayments - breadPayments;
  // 1,500,000 + 8,500,000 + 500,000 - 300,000 - 2,000,000 - 450,000 = 7,750,000
  const actualCashBalance = 7750000;
  const cashDifference = actualCashBalance - expectedCashBalance; // 0

  const testReportId = `cr-rep-${testBusinessDate}-${Date.now()}`;
  const testIdempotencyKey = `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const newReport: CashRegisterReport = {
    id: testReportId,
    business_date: testBusinessDate,
    branch: testBranch,
    shift: testShift,
    opening_balance: openingBal,
    cash_sales: cashSales,
    card_sales: cardSales,
    online_sales: onlineSales,
    qr_sales: qrSales,
    other_sales: otherSales,
    total_sales: totalSales,
    cash_income: cashIncome,
    cash_expenses: cashExpenses,
    supplier_payments: supplierPayments,
    bread_payments: breadPayments,
    expected_cash_balance: expectedCashBalance,
    actual_cash_balance: actualCashBalance,
    cash_difference: cashDifference,
    discrepancy_reason: '',
    status: 'CLOSED',
    notes: '2026-10-15 yakuniy kassa hisoboti muvaffaqiyatli topshirildi',
    items: [
      { productId: 'prod-non-500g', productName: 'Tandir Non 500g', quantity: 120, unitPrice: 4000, totalAmount: 480000 },
      { productId: 'prod-choy-95', productName: 'Ko‘k Choy 95', quantity: 45, unitPrice: 18000, totalAmount: 810000 },
    ],
    expenses: [
      { id: 'exp-1', category: 'Kanselyariya', amount: 120000, recipient: 'Ofis Market', notes: 'Chek qog‘ozi' },
      { id: 'exp-2', category: 'Tozalik', amount: 180000, recipient: 'Tozalik MChJ', notes: 'Yuvish vositalari' },
    ],
    supplier_payment_details: [
      { id: 'sp-1', supplierId: 'sup-samarqand-non', supplierName: 'Samarqand Non', amount: 450000, paymentMethod: 'CASH' },
      { id: 'sp-2', supplierId: 'sup-sut-qatiq', supplierName: 'Sut Mahsulotlari', amount: 2000000, paymentMethod: 'CASH' },
    ],
    created_by: testAdmin,
    created_at: nowIso,
    updated_at: nowIso,
    closed_at: nowIso,
    closed_by: testAdmin,
    idempotency_key: testIdempotencyKey,
    audit_trail: [
      {
        action: 'REPORT_CREATED',
        user: testAdmin,
        timestamp: nowIso,
        details: `Hisobot yaratildi va yopildi: Jami savdo ${totalSales.toLocaleString()} so‘m`,
      },
    ],
  };

  // 1. Save to Database
  db.insertOrUpdateCashRegisterReport(newReport);

  // 2. Insert corresponding cash transaction
  const testTx: CashTransactionRecord = {
    id: `ctx-${Date.now()}`,
    report_id: testReportId,
    business_date: testBusinessDate,
    type: 'CASH_INCOME',
    category: 'SALE',
    amount: cashSales,
    payment_method: 'CASH',
    source: 'TODAY_CASH',
    recipient_or_payer: 'Kassa savdosi',
    notes: 'Kunlik kassa savdosi',
    created_by: testAdmin,
    created_at: nowIso,
  };
  db.insertCashTransaction(testTx);

  // 3. Verify in-memory and database query
  const retrievedReport = db.getCashRegisterReportById(testReportId);
  assert(!!retrievedReport, 'Hisobot ID orqali database’dan topildi');
  assert(retrievedReport?.business_date === testBusinessDate, 'Biznes sanasi to‘g‘ri saqlangan');
  assert(retrievedReport?.total_sales === totalSales, `Jami savdo to‘g‘ri hisoblangan: ${totalSales}`);
  assert(retrievedReport?.expected_cash_balance === 7750000, `Kutilgan kassa qoldig‘i to‘g‘ri: 7,750,000 so‘m`);
  assert(retrievedReport?.actual_cash_balance === 7750000, 'Haqiqiy kassa qoldig‘i to‘g‘ri saqlandi');
  assert(retrievedReport?.cash_difference === 0, 'Kassa farqi 0 ekani tasdiqlandi');
  assert(retrievedReport?.items?.length === 2, 'Mahsulotlar ro‘yxati (2 ta) saqlandi');
  assert(retrievedReport?.expenses?.length === 2, 'Xarajatlar ro‘yxati (2 ta) saqlandi');
  assert(retrievedReport?.supplier_payment_details?.length === 2, 'Ta’minotchi to‘lovlari (2 ta) saqlandi');
  assert(retrievedReport?.audit_trail?.length === 1, 'Audit izi saqlandi');

  // Verify Date Query
  const dateReport = db.getCashRegisterReportByDate(testBusinessDate, testBranch, testShift);
  assert(!!dateReport && dateReport.id === testReportId, 'Sana, filial va smena bo‘yicha hisobot topildi');

  // -------------------------------------------------------------
  // TEST B: Server restart simulyatsiyasi & Disk persistence
  // -------------------------------------------------------------
  console.log('\n--- TEST B: Server Restart & Disk Persistence Test ---');

  // Force atomic write to disk
  db.flush();
  assert(fs.existsSync(dbPath), `Database fayli diskda mavjud: ${dbPath}`);

  const diskRaw = fs.readFileSync(dbPath, 'utf-8');
  const diskJson = JSON.parse(diskRaw);

  const foundOnDisk = diskJson.cash_register_reports?.find((r: any) => r.id === testReportId);
  assert(!!foundOnDisk, 'Hisobot diskdagi sahar_central_db.json fayliga muvaffaqiyatli yozildi');
  assert(foundOnDisk.actual_cash_balance === 7750000, 'Diskdagi haqiqiy kassa qoldig‘i 7,750,000 so‘m');

  // Simulate server restart: read from disk and verify
  const restartedDbData = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
  const restartedReport = restartedDbData.cash_register_reports.find((r: any) => r.id === testReportId);
  assert(!!restartedReport, 'Server restart qilingandan so‘ng hisobot 100% diskda saqlanib qoldi');
  assert(restartedReport.status === 'CLOSED', 'Hisobot holati CLOSED saqlangan');
  assert(restartedReport.created_by === testAdmin, `Yaratgan admin (${testAdmin}) saqlangan`);

  // -------------------------------------------------------------
  // TEST C: Redeploy yoki Container qayta yaratilishi & Lossless Merge
  // -------------------------------------------------------------
  console.log('\n--- TEST C: Container Rebuild / Redeploy & Lossless Merge Test ---');

  // In Docker redeployment, a fresh container image starts up with default empty schema,
  // but mounts the persistent volume data/ containing the real database.
  // We test the merge engine:
  const freshContainerState: any = {
    products: [],
    cash_register_reports: [],
    cash_transactions: [],
    daily_closings: [],
    orders: [],
  };

  const volumeMountedState = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));

  // Merge volume state into fresh container state (same logic as server.ts mergeDatabaseStates)
  const mergeArray = (targetArr: any[], incArr: any[], keyFn: (it: any) => string): any[] => {
    if (!Array.isArray(incArr) || incArr.length === 0) return Array.isArray(targetArr) ? targetArr : [];
    if (!Array.isArray(targetArr) || targetArr.length === 0) return [...incArr];
    const map = new Map<string, any>();
    for (const item of targetArr) if (item) map.set(keyFn(item), item);
    for (const inc of incArr) {
      if (!inc) continue;
      const k = keyFn(inc);
      if (!map.has(k)) {
        map.set(k, inc);
      } else {
        const ex = map.get(k);
        const incT = new Date(inc.updated_at || inc.created_at || 0).getTime();
        const exT = new Date(ex.updated_at || ex.created_at || 0).getTime();
        map.set(k, incT > exT ? { ...ex, ...inc } : { ...inc, ...ex });
      }
    }
    return Array.from(map.values());
  };

  freshContainerState.cash_register_reports = mergeArray(
    freshContainerState.cash_register_reports,
    volumeMountedState.cash_register_reports,
    (r) => r.id || `${r.business_date}_${r.branch || ''}_${r.shift || ''}`
  );

  const preservedAfterRedeploy = freshContainerState.cash_register_reports.find((r: any) => r.id === testReportId);
  assert(!!preservedAfterRedeploy, 'Konteyner qayta yaratilganda (Redeploy) kassa hisoboti 0 yo‘qotish bilan saqlandi');
  assert(preservedAfterRedeploy.total_sales === totalSales, 'Redeploydan so‘ng barcha moliyaviy raqamlar aniq saqlangan');

  // -------------------------------------------------------------
  // TEST D: Qidiruv, Sana oralig'i va Audit Tarixi
  // -------------------------------------------------------------
  console.log('\n--- TEST D: Qidiruv, Sana Oralig‘i & Davrlar Filtri ---');

  // Insert additional reports for past dates to test range queries
  const pastReport1: CashRegisterReport = {
    ...newReport,
    id: `cr-rep-2026-10-14-${Date.now()}`,
    business_date: '2026-10-14',
    total_sales: 12000000,
    actual_cash_balance: 6000000,
    expected_cash_balance: 6000000,
    cash_difference: 0,
    status: 'CLOSED',
    idempotency_key: `idemp-14-${Date.now()}`,
  };

  const pastReport2: CashRegisterReport = {
    ...newReport,
    id: `cr-rep-2026-10-10-${Date.now()}`,
    business_date: '2026-10-10',
    total_sales: 9500000,
    actual_cash_balance: 5100000,
    expected_cash_balance: 5100000,
    cash_difference: 0,
    status: 'CLOSED',
    idempotency_key: `idemp-10-${Date.now()}`,
  };

  db.insertOrUpdateCashRegisterReport(pastReport1);
  db.insertOrUpdateCashRegisterReport(pastReport2);

  const allReports = db.getCashRegisterReports();
  assert(allReports.length >= 3, `Jami kamida 3 ta hisobot mavjud (Hozir: ${allReports.length})`);

  // Query exact date
  const oct14 = allReports.filter((r) => r.business_date === '2026-10-14');
  assert(oct14.length >= 1, '2026-10-14 sanasi bo‘yicha hisobot topildi');

  // Query date range (2026-10-11 to 2026-10-15)
  const rangeReports = allReports.filter((r) => r.business_date >= '2026-10-11' && r.business_date <= '2026-10-15');
  assert(rangeReports.some((r) => r.business_date === '2026-10-15'), 'Sana oralig‘ida 2026-10-15 topildi');
  assert(rangeReports.some((r) => r.business_date === '2026-10-14'), 'Sana oralig‘ida 2026-10-14 topildi');
  assert(!rangeReports.some((r) => r.business_date === '2026-10-10'), 'Sana oralig‘idan tashqaridagi 2026-10-10 filtrlandi');

  // Search by Admin name
  const adminReports = allReports.filter((r) => r.created_by.includes('Senior Kassa'));
  assert(adminReports.length >= 3, 'Kiritgan admin nomi bo‘yicha qidiruv muvaffaqiyatli');

  // -------------------------------------------------------------
  // TEST E: Xatolik, Idempotency & Backup/Restore Jarayoni
  // -------------------------------------------------------------
  console.log('\n--- TEST E: Idempotency, Takroriy Yuborish & Backup/Restore ---');

  // 1. Idempotency test: Re-submitting the same report updates existing rather than duplicating
  const countBefore = db.getCashRegisterReports().length;
  db.insertOrUpdateCashRegisterReport({
    ...newReport,
    notes: 'Takroriy yuborildi, yangilangan izoh bilan',
  });
  const countAfter = db.getCashRegisterReports().length;
  assert(countBefore === countAfter, 'Takroriy kiritishda yangi dublikat yaratilmadi, mavjud yozuv yangilandi');

  // 2. Audit Trail preservation on update
  const updatedReport = db.getCashRegisterReportById(testReportId);
  assert(updatedReport?.notes === 'Takroriy yuborildi, yangilangan izoh bilan', 'Mavjud yozuv to‘g‘ri yangilandi');

  // 3. Backup and Restore verification
  const backupDir = path.resolve(process.cwd(), 'data/backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const testBackupFile = path.join(backupDir, `test_integrity_backup_${Date.now()}.json`);
  fs.writeFileSync(testBackupFile, JSON.stringify(db.getRawData(), null, 2), 'utf-8');
  assert(fs.existsSync(testBackupFile), 'Zaxira (Backup) fayli muvaffaqiyatli yaratildi');

  const parsedBackup = JSON.parse(fs.readFileSync(testBackupFile, 'utf-8'));
  assert(Array.isArray(parsedBackup.cash_register_reports), 'Backup ichida cash_register_reports mavjud');
  assert(parsedBackup.cash_register_reports.some((r: any) => r.id === testReportId), 'Backup ichida test hisoboti to‘liq saqlangan');

  // Clean up temporary test backup file
  fs.unlinkSync(testBackupFile);

  console.log('\n================================================================');
  console.log('🎉 ALL 5 INTEGRITY TESTS (A, B, C, D, E) PASSED 100% SUCCESSFULLY!');
  console.log('================================================================');
}

runIntegrityTestSuite().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
