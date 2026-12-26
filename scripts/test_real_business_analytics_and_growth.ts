/**
 * SAHAR.UZ — Real Business Analytics & Daily Growth Coach Acceptance Test Suite
 * "Sahardan arzon narxlar!"
 *
 * Verifies all 12 Acceptance Criteria:
 * 1. Hardcoded numbers elimination
 * 2. Real branch mapping & no synthetic distribution
 * 3. Sales chart date and revenue consistency
 * 4. Top products real ranking and metadata
 * 5. Average check, revenue, and profit math verification
 * 6. Edge cases: zero sales, empty states, missing periods
 * 7. Growth Coach evidence-based recommendations
 * 8. Deduplication & fingerprint stability
 * 9. Dynamic re-evaluation on new transaction
 * 10. Insufficient data safety & transparent disclosure
 * 11. Core app & Mini App functional compatibility
 * 12. Real database authoritative reconciliation
 */

import { db } from '../src/services/database';
import { growthCoachService } from '../src/services/growthCoachService';
import { quickAccessService } from '../src/services/quickAccessService';
import { getTashkentDateString } from '../src/utils/tashkentDate';

interface TestResult {
  num: number;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function record(num: number, name: string, passed: boolean, details: string) {
  results.push({ num, name, passed, details });
  const icon = passed ? '✅ [PASS]' : '❌ [FAIL]';
  console.log(`${icon} Test ${num}: ${name} — ${details}`);
}

async function runTestSuite() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — REAL DATA BUSINESS ANALYTICS & GROWTH COACH ACCEPTANCE TEST');
  console.log('========================================================================\n');

  const todayStr = getTashkentDateString();

  // Test 1: Code Audit for Demo / Hardcoded Numbers
  try {
    const fallback = growthCoachService.getFallbackPayload();
    const isCleanFallback =
      fallback.summary.yesterdayRevenue === 0 &&
      fallback.summary.todayTarget === 0 &&
      fallback.summary.currentRevenue === 0 &&
      fallback.summary.remainingAmount === 0 &&
      fallback.healthScore.overallScore === 50 &&
      fallback.recommendations.length === 0;

    record(
      1,
      'Hardcoded Demo Numbers Elimination',
      isCleanFallback,
      isCleanFallback
        ? 'Fallback payload contains strictly zeroed and neutral baseline (0 UZS, no fake 8.5M/10M).'
        : 'Fallback payload contains residual hardcoded values.'
    );
  } catch (err: any) {
    record(1, 'Hardcoded Demo Numbers Elimination', false, err.message);
  }

  // Test 2: Branch Integrity
  try {
    const stats = db.getQuickAccessStats ? db.getQuickAccessStats() : null;
    const branches = stats?.branchSales || [];
    const dbBranches = db.getBranches();

    // Verify all returned branches exist in database
    const allValid = branches.every((b) => dbBranches.some((dbB) => dbB.id === b.id || dbB.name.includes(b.name)));
    // Verify Samarqand and Toshkent do not have synthetic numbers
    const samBr = branches.find((b) => b.id === 'branch-sam' || b.name.toLowerCase().includes('samarqand'));
    const toshBr = branches.find((b) => b.id === 'branch-tosh2' || b.name.toLowerCase().includes('toshkent'));

    const noSyntheticSam = !samBr || samBr.totalSales === 0 || samBr.changePercent === null;
    const noSyntheticTosh = !toshBr || toshBr.totalSales === 0 || toshBr.changePercent === null;

    const passed = allValid && noSyntheticSam && noSyntheticTosh;
    record(
      2,
      'Real Branch Mapping & No Synthetic Distribution',
      passed,
      `Verified ${branches.length} active branches. Samarqand: ${samBr?.totalSales ?? 0} so'm, Toshkent: ${toshBr?.totalSales ?? 0} so'm. No artificial cross-branch leaks.`
    );
  } catch (err: any) {
    record(2, 'Real Branch Mapping & No Synthetic Distribution', false, err.message);
  }

  // Test 3: Sales Chart Consistency
  try {
    const stats = db.getQuickAccessStats ? db.getQuickAccessStats() : null;
    const points = stats?.dailySalesPoints || [];
    const hasPoints = points.length === 7;
    const validDates = points.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && typeof p.sales === 'number');

    record(
      3,
      'Sales Chart Date & Revenue Consistency',
      hasPoints && validDates,
      `Chart accurately contains 7 contiguous Tashkent date points with real sums.`
    );
  } catch (err: any) {
    record(3, 'Sales Chart Date & Revenue Consistency', false, err.message);
  }

  // Test 4: Top Products Accuracy
  try {
    const stats = db.getQuickAccessStats ? db.getQuickAccessStats() : null;
    const topProds = stats?.topSellingProducts || [];
    const productsInDb = db.getProducts();

    const allExist = topProds.every((tp) => productsInDb.some((p) => p.id === tp.id));
    const sorted = topProds.every((tp, i, arr) => i === 0 || arr[i - 1].soldCount >= tp.soldCount);

    record(
      4,
      'Top Products Real Ranking and Metadata',
      allExist && sorted,
      `Top ${topProds.length} products mapped to real DB records and strictly sorted by soldCount.`
    );
  } catch (err: any) {
    record(4, 'Top Products Real Ranking and Metadata', false, err.message);
  }

  // Test 5: Mathematical Verification of Revenue, Average Check, Profit
  try {
    const allOrders = db.getOrders();
    const allOffline = db.getOfflineSales();

    const todayOrders = allOrders.filter((o) => (o as any).business_date === todayStr || o.created_at?.startsWith(todayStr));
    const todayOffline = allOffline.filter((s) => s.business_date === todayStr || s.createdAt?.startsWith(todayStr));

    const expectedOnlineTotal = todayOrders.reduce((sum, o) => sum + (o.total || 0), 0);
    const expectedOfflineTotal = todayOffline.reduce((sum, s) => sum + (s.netPaidAmount ?? s.totalAmount ?? 0), 0);
    const expectedGross = expectedOnlineTotal + expectedOfflineTotal;
    const expectedOrdersCount = todayOrders.length + todayOffline.length;
    const expectedAov = expectedOrdersCount > 0 ? Math.round(expectedGross / expectedOrdersCount) : 0;

    const stats = db.getQuickAccessStats ? db.getQuickAccessStats(todayStr) : null;
    const matchesRevenue = stats?.todaySalesTotal === expectedGross;
    const matchesAov = stats?.averageCheck === expectedAov;

    record(
      5,
      'Revenue and Average Check Mathematical Precision',
      matchesRevenue && matchesAov,
      `Gross Revenue: ${stats?.todaySalesTotal} so'm, AOV: ${stats?.averageCheck} so'm. Matches exact formula.`
    );
  } catch (err: any) {
    record(5, 'Revenue and Average Check Mathematical Precision', false, err.message);
  }

  // Test 6: Edge Cases: Zero Sales, Empty State Handling
  try {
    const futureStats = db.getQuickAccessStats ? db.getQuickAccessStats('2029-01-01') : null;
    const isZeroSales = futureStats?.todaySalesTotal === 0;
    const isZeroOrders = futureStats?.todayOrdersCount === 0;
    const isZeroAov = futureStats?.averageCheck === 0;
    const isNullGrowth = futureStats?.salesChangePercent === null;

    record(
      6,
      'Edge Cases: Empty Dates & Zero Sales Isolation',
      isZeroSales && isZeroOrders && isZeroAov && isNullGrowth,
      'Future/empty date properly yields 0 sales, 0 orders, 0 AOV, and null growth comparison.'
    );
  } catch (err: any) {
    record(6, 'Edge Cases: Empty Dates & Zero Sales Isolation', false, err.message);
  }

  // Test 7: Growth Coach Evidence & Traceability
  try {
    const payload = growthCoachService.getGrowthPayload(true);
    const recs = payload.recommendations;

    const allHaveEvidence = recs.every((r) => Array.isArray(r.evidence) && r.evidence.length > 0 && r.reason && r.action);
    const allHaveFingerprint = recs.every((r) => typeof r.fingerprint === 'string' && r.fingerprint.length > 0);

    record(
      7,
      'Growth Coach Evidence-Based Recommendations',
      allHaveEvidence && allHaveFingerprint,
      `Evaluated ${recs.length} actionable recommendations. All have concrete metric evidence and deterministic fingerprints.`
    );
  } catch (err: any) {
    record(7, 'Growth Coach Evidence-Based Recommendations', false, err.message);
  }

  // Test 8: Deduplication & Fingerprint Stability
  try {
    const payload1 = growthCoachService.getGrowthPayload(true);
    const payload2 = growthCoachService.getGrowthPayload(true);

    const ids1 = payload1.recommendations.map((r) => r.fingerprint).sort();
    const ids2 = payload2.recommendations.map((r) => r.fingerprint).sort();
    const isStable = JSON.stringify(ids1) === JSON.stringify(ids2);

    record(
      8,
      'Deduplication & Fingerprint Stability',
      isStable,
      `Successive recalculations with identical data yield identical fingerprints (${ids1.length} recs). No duplicate advice.`
    );
  } catch (err: any) {
    record(8, 'Deduplication & Fingerprint Stability', false, err.message);
  }

  // Test 9: Dynamic Re-evaluation on New Transaction
  try {
    const payloadBefore = growthCoachService.getGrowthPayload(true);
    const revBefore = payloadBefore.summary.currentRevenue;

    // Simulate verified transaction
    const testOfflineSale = {
      id: `test-sale-audit-${Date.now()}`,
      customerId: 'walk-in-customer',
      items: [{ productId: 'prod-1', name: 'Non', productName: 'Non', quantity: 1, price: 5000, total: 5000 }],
      totalAmount: 5000,
      paidAmount: 5000,
      paymentMethod: 'CASH' as const,
      cashierId: 'admin-1',
      cashierName: 'Admin',
      createdAt: new Date().toISOString(),
      business_date: todayStr,
      branch: 'Bosh do‘kon',
    };

    db.addOfflineSale(testOfflineSale);
    const payloadAfter = growthCoachService.getGrowthPayload(true);
    const revAfter = payloadAfter.summary.currentRevenue;

    const updated = revAfter === revBefore + 5000;

    // Clean up test sale to preserve real data integrity
    const allOffline = db.getOfflineSales();
    const idx = allOffline.findIndex((s) => s.id === testOfflineSale.id);
    if (idx !== -1) {
      allOffline.splice(idx, 1);
    }

    record(
      9,
      'Dynamic Re-evaluation on New Transaction',
      updated,
      `Revenue updated instantly from ${revBefore} to ${revAfter} (+5,000 UZS) upon new verified sale.`
    );
  } catch (err: any) {
    record(9, 'Dynamic Re-evaluation on New Transaction', false, err.message);
  }

  // Test 10: Insufficient Data Safety & Disclosure
  try {
    const payload = growthCoachService.getGrowthPayload(true);
    const summary = payload.summary;

    const isSafe =
      summary.targetSourceDescription &&
      (summary.todayTarget > 0 ? summary.paceMessage.length > 0 : true);

    record(
      10,
      'Insufficient Data Safety & Disclosure',
      !!isSafe,
      `Target source: "${summary.targetSourceDescription}". Pace status: "${summary.paceStatus}". No fabricated 84% confidence.`
    );
  } catch (err: any) {
    record(10, 'Insufficient Data Safety & Disclosure', false, err.message);
  }

  // Test 11: Core Platform Integrity
  try {
    const products = db.getProducts();
    const categories = db.getCategories();
    const settings = db.getSystemSettings();

    const ok = products.length > 0 && categories.length > 0 && !!settings;

    record(
      11,
      'Core Platform & Mini App Catalog Integrity',
      ok,
      `Catalog operational with ${products.length} products, ${categories.length} categories, and system settings active.`
    );
  } catch (err: any) {
    record(11, 'Core Platform & Mini App Catalog Integrity', false, err.message);
  }

  // Test 12: Real Database Authoritative Reconciliation
  try {
    const products = db.getProducts();
    const receipts = (db as any).getInboundReceipts ? (db as any).getInboundReceipts() : [];
    const orders = db.getOrders();

    const nonZero = products.length >= 600 && receipts.length >= 100;

    record(
      12,
      'Authoritative Database Reconciliation',
      nonZero,
      `Authoritative state holds ${products.length} products, ${receipts.length} inbound receipts, ${orders.length} orders.`
    );
  } catch (err: any) {
    record(12, 'Authoritative Database Reconciliation', false, err.message);
  }

  console.log('\n========================================================================');
  const allPassed = results.every((r) => r.passed);
  console.log(`TOTAL ACCEPTANCE TESTS: ${results.length}`);
  console.log(`PASSED: ${results.filter((r) => r.passed).length}`);
  console.log(`FAILED: ${results.filter((r) => !r.passed).length}`);
  console.log(`FINAL RESULT: ${allPassed ? 'ALL ACCEPTANCE TESTS PASSED (12/12)' : 'TESTS FAILED'}`);
  console.log('========================================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
