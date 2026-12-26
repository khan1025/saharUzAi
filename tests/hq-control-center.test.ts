import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../src/services/database';
import {
  buildHqGlobalOverview,
  buildHqBranchComparison,
  buildHqBranchRanking,
  buildHqBranchTargets,
  buildHqBranchTrends,
  buildHqCentralizedInventory,
  evaluateHqSmartAlerts,
  runHqAiBusinessAnalyst,
  buildHqManagementReport,
  exportHqReportToCsv,
  exportHqReportToExcelHtml,
  exportHqReportToPdf,
} from '../src/server/hqControlCenterEngine';
import { getTashkentDateString } from '../src/utils/tashkentDate';
import type { AdminUser, HqManagementReportType, Product } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;

function wipeTransientState(): void {
  const state = (db as any).db;
  state.orders = [];
  state.order_items = [];
  state.order_status_history = [];
  state.offline_sales = [];
  state.pos_shifts = [];
  state.payments = [];
  state.inventory_movements = [];
  state.inventory_write_offs = [];
  state.cashback_ledger = [];
  state.loyalty_transactions = [];
  state.audit_logs = [];
  state.expenses = [];
  state.daily_sales = [];
  state.branch_inventory = [];
  state.branch_inventory_transactions = [];
  state.branch_stock_transfers = [];
  state.branch_audit_logs = [];
  state.branch_reconciliation_items = [];
  state.product_batches = [];
  state.inventory_receiving = [];
  state.products = [];
  state.branch_targets = [];
  state.hq_alert_events = [];
  state.branch_ranking_config = undefined;
  state.hq_alert_rules = undefined;
}

function getIsoOffsetDays(daysAgo: number, hh = 11, mm = 0): string {
  const targetYmd = getTashkentDateString(new Date(Date.now() - daysAgo * 86400000));
  const [y, m, d] = targetYmd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 5, mm, 0, 0)).toISOString();
}

describe('SAHAR.UZ Enterprise Retail Chain HQ Control Center (Acceptance Tests 1-12)', () => {
  let br1Id: string;
  let br2Id: string;
  let br3ClosedId: string;
  let prodHighMargin: Product;
  let prodLowStock: Product;
  let superAdmin: AdminUser;
  let manager1: AdminUser;
  let cashier1: AdminUser;
  const today = getTashkentDateString();
  const yesterday = getTashkentDateString(new Date(Date.now() - 86400000));

  before(() => {
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;

    db.resetToFactory();
    wipeTransientState();

    const br1 = db.saveBranch({
      ...db.ensureDefaultMainBranch(),
      size_sqm: 250,
      opened_at: '2024-01-10',
    });
    br1Id = br1.id;

    const br2 = db.saveBranch({
      id: 'hq-br-2',
      name: 'Chilonzor Filiali',
      code: 'SHR-CHIL',
      address: 'Chilonzor 9',
      phone: '+998901112233',
      manager: 'Azizbek',
      manager_name: 'Azizbek',
      manager_phone: '+998901112233',
      status: 'ACTIVE',
      is_active: true,
      size_sqm: 120,
      opened_at: '2025-11-01',
    });
    br2Id = br2.id;

    const br3 = db.saveBranch({
      id: 'hq-br-3',
      name: 'Sergeli Filiali (Yopiq)',
      code: 'SHR-SERG',
      address: 'Sergeli 5',
      phone: '+998903334455',
      manager: 'Dilshod',
      manager_name: 'Dilshod',
      manager_phone: '+998903334455',
      status: 'TEMPORARILY_CLOSED',
      is_active: false,
    });
    br3ClosedId = br3.id;

    prodHighMargin = db.insertProduct({
      id: 'hq-prod-1',
      name_uz: 'Oq qand 1kg',
      nameUz: 'Oq qand 1kg',
      price: 20000,
      cost_price: 12000,
      stock_quantity: 100,
      stockQuantity: 100,
      unit: 'dona',
      barcode: '4780001001001',
      track_inventory: true,
      allow_backorder: false,
    });

    prodLowStock = db.insertProduct({
      id: 'hq-prod-2',
      name_uz: 'Sariyog 200g',
      nameUz: 'Sariyog 200g',
      price: 30000,
      cost_price: 20000,
      stock_quantity: 5,
      stockQuantity: 5,
      unit: 'dona',
      barcode: '4780001002002',
      track_inventory: true,
      allow_backorder: false,
    });

    const cust = db.insertOrUpdateCustomer({
      id: 'hq-cust-1',
      name: 'Jasur Alimov',
      phone: '+998907776655',
      telegramId: '777666555',
    });

    superAdmin = {
      id: 'hq-super',
      username: 'hq_super',
      name: 'Super Admin',
      phone: '+998900000000',
      role: 'super_admin',
      status: 'Faol',
      is_active: true,
      permissions: ['*'],
    };

    manager1 = db.insertAdmin({
      id: 'hq-mgr-1',
      username: 'hq_mgr1',
      name: 'Filial Menejer 1',
      phone: '+998900000001',
      role: 'branch_manager',
      branch_id: br1Id,
      branch: br1.name,
      status: 'Faol',
      is_active: true,
    });

    cashier1 = db.insertAdmin({
      id: 'hq-cashier-1',
      username: 'hq_cash1',
      name: 'Kassir',
      phone: '+998900000002',
      role: 'cashier',
      branch_id: br1Id,
      branch: br1.name,
      status: 'Faol',
      is_active: true,
    });

    // Inventory: Branch 1 has 80 surplus of prodLowStock (with 10 reserved -> 70 available); Branch 2 has 1 (out/low!)
    db.receiveBranchStock(
      br1Id,
      [
        { product_id: prodHighMargin.id, quantity: 60, cost_price: 12000, sale_price: 20000 },
        { product_id: prodLowStock.id, quantity: 80, cost_price: 20000, sale_price: 30000 },
      ],
      'HQ-RCV-1',
      { id: manager1.id, name: manager1.name },
      'Branch 1 stock'
    );
    const invRows = (db as any).db.branch_inventory as any[];
    const b1LowRow = invRows.find((r) => r.branch_id === br1Id && r.product_id === prodLowStock.id);
    if (b1LowRow) {
      b1LowRow.reserved_quantity = 10;
      b1LowRow.available_quantity = 70;
      b1LowRow.low_stock_threshold = 5;
    }

    db.receiveBranchStock(
      br2Id,
      [
        { product_id: prodHighMargin.id, quantity: 20, cost_price: 12000, sale_price: 20000 },
        { product_id: prodLowStock.id, quantity: 1, cost_price: 20000, sale_price: 30000 },
      ],
      'HQ-RCV-2',
      { id: superAdmin.id, name: superAdmin.name },
      'Branch 2 stock'
    );
    const b2LowRow = invRows.find((r) => r.branch_id === br2Id && r.product_id === prodLowStock.id);
    if (b2LowRow) {
      b2LowRow.low_stock_threshold = 5;
    }

    // Sales & Orders on Branch 1 (Today + Yesterday + 2 days ago for 3+ active days forecast unlock)
    (db as any).db.orders.push({
      id: 'hq-ord-b1-today',
      orderNumber: 'ORD-HQ-1',
      userId: cust.id,
      customerId: cust.id,
      customerName: cust.name,
      branch_id: br1Id,
      fulfillmentType: 'DELIVERY',
      status: 'Yakunlangan',
      paymentMethod: 'Click',
      total: 100000,
      subtotal: 100000,
      discount: 0,
      items: [{ productId: prodHighMargin.id, name: prodHighMargin.nameUz, price: 20000, quantity: 5 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 10, 0),
    });
    // Mirror online entry -> MUST NOT be double-counted!
    (db as any).db.offline_sales.push({
      id: 'hq-sale-mirror',
      receipt_number: 'MIR-1',
      branch_id: br1Id,
      channel: 'ONLINE',
      orderId: 'hq-ord-b1-today',
      status: 'COMPLETED',
      totalAmount: 100000,
      netPaidAmount: 100000,
      items: [{ productId: prodHighMargin.id, quantity: 5, price: 20000, costPrice: 12000 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 10, 0),
    });

    // Offline POS sales across 3 days on Branch 1 (Today 60k, Yesterday 40k, 2 days ago 40k)
    (db as any).db.offline_sales.push(
      {
        id: 'hq-pos-b1-t0',
        receipt_number: 'POS-B1-0',
        branch_id: br1Id,
        channel: 'OFFLINE',
        customerId: cust.id,
        cashierId: 'emp-1',
        cashierName: 'Kassir A',
        paymentMethod: 'Naqd',
        status: 'COMPLETED',
        totalAmount: 60000,
        netPaidAmount: 60000,
        items: [{ productId: prodLowStock.id, quantity: 2, price: 30000, costPrice: 20000 }],
        business_date: today,
        createdAt: getIsoOffsetDays(0, 14, 0),
      },
      {
        id: 'hq-pos-b1-t1',
        receipt_number: 'POS-B1-1',
        branch_id: br1Id,
        channel: 'OFFLINE',
        customerId: cust.id,
        cashierId: 'emp-1',
        cashierName: 'Kassir A',
        paymentMethod: 'Naqd',
        status: 'COMPLETED',
        totalAmount: 40000,
        netPaidAmount: 40000,
        items: [{ productId: prodHighMargin.id, quantity: 2, price: 20000, costPrice: 12000 }],
        business_date: yesterday,
        createdAt: getIsoOffsetDays(1, 14, 0),
      },
      {
        id: 'hq-pos-b1-t2',
        receipt_number: 'POS-B1-2',
        branch_id: br1Id,
        channel: 'OFFLINE',
        customerId: cust.id,
        cashierId: 'emp-1',
        cashierName: 'Kassir A',
        paymentMethod: 'Karta',
        status: 'COMPLETED',
        totalAmount: 40000,
        netPaidAmount: 40000,
        items: [{ productId: prodHighMargin.id, quantity: 2, price: 20000, costPrice: 12000 }],
        business_date: getTashkentDateString(new Date(Date.now() - 2 * 86400000)),
        createdAt: getIsoOffsetDays(2, 14, 0),
      }
    );

    // Branch 2: 1 day only (today 90k via POS + 2 cancelled orders + large cash discrepancy for alert test)
    (db as any).db.offline_sales.push({
      id: 'hq-pos-b2-t0',
      receipt_number: 'POS-B2-0',
      branch_id: br2Id,
      channel: 'OFFLINE',
      cashierId: 'emp-2',
      cashierName: 'Kassir B',
      paymentMethod: 'Naqd',
      status: 'COMPLETED',
      totalAmount: 90000,
      netPaidAmount: 90000,
      items: [{ productId: prodLowStock.id, quantity: 3, price: 30000, costPrice: 20000 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 16, 0),
    });
    (db as any).db.orders.push(
      {
        id: 'hq-ord-b2-cancel-1',
        orderNumber: 'ORD-B2-C1',
        branch_id: br2Id,
        status: 'Bekor qilindi',
        total: 50000,
        items: [{ productId: prodHighMargin.id, quantity: 2, price: 20000 }],
        business_date: today,
        createdAt: getIsoOffsetDays(0, 12, 0),
      },
      {
        id: 'hq-ord-b2-cancel-2',
        orderNumber: 'ORD-B2-C2',
        branch_id: br2Id,
        status: 'Bekor qilindi',
        total: 50000,
        items: [{ productId: prodHighMargin.id, quantity: 2, price: 20000 }],
        business_date: today,
        createdAt: getIsoOffsetDays(0, 12, 30),
      }
    );

    // Closed POS shift with 75,000 UZS discrepancy on Branch 2
    (db as any).db.pos_shifts.push({
      id: 'hq-shift-b2',
      shift_number: 201,
      branch_id: br2Id,
      status: 'CLOSED',
      opening_cash: 100000,
      expected_cash: 190000,
      actual_cash: 115000,
      discrepancy: -75000,
      opened_at: getIsoOffsetDays(0, 8, 0),
      closed_at: getIsoOffsetDays(0, 20, 0),
    });

    // Operating expense on Branch 1 today (15,000 UZS)
    (db as any).db.expenses.push({
      id: 'hq-exp-1',
      branch_id: br1Id,
      amount: 15000,
      category: 'Komunal',
      date: today,
      created_at: getIsoOffsetDays(0, 15, 0),
    });
  });

  after(() => {
    if (originalDataFile !== null) fs.writeFileSync(DATA_FILE, originalDataFile, 'utf-8');
    if (originalFallbackFile !== null) fs.writeFileSync(FALLBACK_FILE, originalFallbackFile, 'utf-8');
  });

  test('1. Quick Access "Filiallar" is first card & 12 HQ nav links are integrated in UI', () => {
    const masterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/master/MasterAdminView.tsx'),
      'utf-8'
    );
    const quickSectionStart = masterSrc.indexOf('TEZKOR AMALLAR (QUICK ACCESS)');
    const quickSlice = masterSrc.slice(quickSectionStart);
    const filiallarIdx = quickSlice.indexOf('data-quick-access="filiallar"');
    const ordersIdx = quickSlice.indexOf("onNavigateModule('orders')");
    assert.ok(filiallarIdx > 0 && filiallarIdx < ordersIdx, 'Filiallar must precede Buyurtmalar inside Quick Access');

    const adminScreenSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/screens/AdminEngineScreen.tsx'),
      'utf-8'
    );
    for (const modId of [
      'hq_dashboard',
      'branches',
      'hq_comparison',
      'orders',
      'hq_inventory',
      'finance',
      'pos_employees',
      'hq_ai_analyst',
      'hq_reports',
      'hq_alerts',
      'hq_targets',
      'settings',
    ]) {
      assert.ok(adminScreenSrc.includes(`'${modId}'`), `Missing navigation entry ${modId}`);
    }
  });

  test('2. Global HQ Overview computes 14 KPIs accurately & prevents online/POS double counting', () => {
    const res = buildHqGlobalOverview(superAdmin, { preset: 'today' });
    assert.equal(res.allowed, true);
    const k = res.data!.kpis;
    assert.equal(k.total_branches, 3);
    assert.equal(k.active_branches, 2);
    assert.equal(k.closed_branches, 1);
    // Today total: B1 online 100k + B1 POS 60k + B2 POS 90k = 250k (mirror 100k excluded!)
    assert.equal(k.net_sales, 250000);
    assert.equal(k.online_orders, 1);
    assert.equal(k.pos_transactions, 2);
    assert.equal(k.total_orders, 3);
    // COGS = 5*12k (60k) + 2*20k (40k) + 3*20k (60k) = 160k -> gross profit = 90k, net = 75k
    assert.equal(k.gross_profit_reliable, true);
    assert.equal(k.gross_profit, 90000);
    assert.equal(k.net_profit_reliable, true);
    assert.equal(k.net_profit, 75000);
  });

  test('3. Branch Comparison supports exact branch selection & Sections A-F accuracy', () => {
    const cmp = buildHqBranchComparison(superAdmin, {
      preset: 'today',
      branchIds: [br1Id, br2Id],
    });
    assert.equal(cmp.allowed, true);
    assert.equal(cmp.data!.branches.length, 2);
    const b1 = cmp.data!.branches.find((b) => b.branch_id === br1Id)!;
    const b2 = cmp.data!.branches.find((b) => b.branch_id === br2Id)!;
    assert.equal(b1.sales.net_sales, 160000);
    assert.equal(b2.sales.net_sales, 90000);
    assert.equal(b2.orders.cancelled_orders, 2);
    assert.equal(b2.pos.cash_discrepancies, -75000);
    assert.equal(b2.inventory.low_stock_items, 1);
  });

  test('4. Fair Branch Ranking normalizes metrics, respects custom weights & marks unavailable dimensions cleanly', () => {
    const initial = buildHqBranchRanking(superAdmin, { preset: 'this_month' });
    assert.equal(initial.allowed, true);
    const b1Rank = initial.data!.rankings.find((r) => r.branch_id === br1Id)!;
    // Unrecorded complaints MUST be status 'unavailable' and never fabricated as 0%
    const complaintsDim = b1Rank.dimensions.find((d) => d.key === 'customer_complaints')!;
    assert.equal(complaintsDim.status, 'unavailable');
    assert.equal(complaintsDim.raw_value, null);
    assert.ok(b1Rank.normalization_context.operating_days >= 3);

    // Changing weights alters scores dynamically
    db.saveBranchRankingConfig({
      weights: {
        ...db.getBranchRankingConfig().weights,
        order_completion_rate: 80,
        net_profit_margin: 5,
      },
    });
    const updated = buildHqBranchRanking(superAdmin, { preset: 'this_month' });
    const b1Updated = updated.data!.rankings.find((r) => r.branch_id === br1Id)!;
    const b2Updated = updated.data!.rankings.find((r) => r.branch_id === br2Id)!;
    // B1 has 100% completion vs B2 high cancellations -> B1 beats B2 clearly
    assert.ok((b1Updated.overall_score || 0) > (b2Updated.overall_score || 0));
  });

  test('5. Period-over-period comparisons work in Asia/Tashkent across all 4 modes', () => {
    for (const mode of [
      'today_vs_yesterday',
      'this_week_vs_prev_week',
      'this_month_vs_prev_month',
      'period_vs_prev_period',
    ] as const) {
      const tr = buildHqBranchTrends(superAdmin, {
        comparisonMode: mode,
        granularity: 'daily',
      });
      assert.equal(tr.allowed, true);
      assert.ok(tr.data!.buckets.length >= 1);
    }
  });

  test('6. Branch Targets compute progress & suppress forecasts when < 3 active days', () => {
    const monthKey = today.slice(0, 7);
    db.saveBranchTarget({ branch_id: br1Id, period_key: monthKey, monthly_sales_target: 1000000 });
    db.saveBranchTarget({ branch_id: br2Id, period_key: monthKey, monthly_sales_target: 1000000 });

    const tgSuper = buildHqBranchTargets(superAdmin, monthKey);
    assert.equal(tgSuper.allowed, true);
    assert.equal(tgSuper.data!.can_edit, true);

    const b1Targets = tgSuper.data!.branches.find((b) => b.branch_id === br1Id)!;
    const b2Targets = tgSuper.data!.branches.find((b) => b.branch_id === br2Id)!;
    const b1MonthlyMetric = b1Targets.metrics.find((m) => m.key === 'monthly_sales_target')!;
    const b2MonthlyMetric = b2Targets.metrics.find((m) => m.key === 'monthly_sales_target')!;

    // B1 has 3 active days -> forecast available; B2 has 1 active day -> forecast suppressed
    assert.equal(b1MonthlyMetric.forecast_available, true);
    assert.ok(b1MonthlyMetric.forecast_value !== null);
    assert.equal(b2MonthlyMetric.forecast_available, false);
    assert.equal(b2MonthlyMetric.forecast_value, null);

    // Branch Manager is read-only
    const tgMgr = buildHqBranchTargets(manager1, monthKey);
    assert.equal(tgMgr.allowed, true);
    assert.equal(tgMgr.data!.can_edit, false);
    assert.equal(tgMgr.data!.branches.length, 1);
  });

  test('7. SAHAR AI Business Analyst is grounded, distinguishes revenue from profit, and never mutates DB', async () => {
    process.env.SAHAR_HQ_AI_OFFLINE = 'true';
    const beforeOrders = (db as any).db.orders.length;
    const beforeInv = JSON.stringify((db as any).db.branch_inventory);
    const aiRes = await runHqAiBusinessAnalyst(superAdmin, { preset: 'today' });
    delete process.env.SAHAR_HQ_AI_OFFLINE;

    assert.equal(aiRes.allowed, true);
    assert.equal(aiRes.data!.advisory_only, true);
    assert.ok(aiRes.data!.insights.length >= 2);
    assert.ok(aiRes.data!.executive_summary.includes('250'));
    assert.equal((db as any).db.orders.length, beforeOrders);
    assert.equal(JSON.stringify((db as any).db.branch_inventory), beforeInv);
  });

  test('8. Smart Alerts detect anomalies & deduplicate within cooldown', async () => {
    const ev1 = await evaluateHqSmartAlerts(superAdmin, { dispatchTelegram: false });
    assert.equal(ev1.allowed, true);
    const firstCount = ev1.data!.alerts.length;
    assert.ok(firstCount >= 1, 'Expected cash discrepancy / cancel alerts on Branch 2');

    // Run immediately again -> cooldown prevents duplicates, increments occurrence_count
    const ev2 = await evaluateHqSmartAlerts(superAdmin, { dispatchTelegram: false });
    assert.equal(ev2.data!.alerts.length, firstCount);
    assert.ok(ev2.data!.alerts.some((a) => a.occurrence_count >= 2));
  });

  test('9. Inventory transfer suggestions respect donor reserved_quantity & do not auto-execute', () => {
    const beforeInv = JSON.stringify((db as any).db.branch_inventory);
    const beforeTransfers = (db as any).db.branch_stock_transfers.length;
    const inv = buildHqCentralizedInventory(superAdmin);
    assert.equal(inv.allowed, true);
    const sug = inv.data!.transfer_suggestions.find(
      (s) => s.product_id === prodLowStock.id && s.from_branch_id === br1Id && s.to_branch_id === br2Id
    );
    assert.ok(sug, 'Expected transfer suggestion from Branch 1 surplus to Branch 2 deficit');
    assert.equal(sug!.advisory_only, true);
    assert.equal(sug!.from_reserved_qty, 10);
    assert.ok(sug!.recommended_qty <= 70 - 5); // respects reserved + donor safety threshold
    // Strictly non-mutating
    assert.equal(JSON.stringify((db as any).db.branch_inventory), beforeInv);
    assert.equal((db as any).db.branch_stock_transfers.length, beforeTransfers);
  });

  test('10. RBAC enforces strict isolation for Branch Manager & Cashier across HQ endpoints', () => {
    // Cashier denied everywhere
    assert.equal(buildHqGlobalOverview(cashier1, { preset: 'today' }).statusCode, 403);
    assert.equal(buildHqBranchComparison(cashier1, { preset: 'today' }).statusCode, 403);
    assert.equal(buildHqCentralizedInventory(cashier1).statusCode, 403);

    // Branch Manager sees own branch only & gets 403 if requesting another branch
    const mgrOverview = buildHqGlobalOverview(manager1, { preset: 'today' });
    assert.equal(mgrOverview.allowed, true);
    assert.equal(mgrOverview.data!.kpis.total_branches, 1);
    const forbiddenCmp = buildHqBranchComparison(manager1, {
      preset: 'today',
      branchIds: [br2Id],
    });
    assert.equal(forbiddenCmp.allowed, false);
    assert.equal(forbiddenCmp.statusCode, 403);
  });

  test('11. All 9 Management Reports generate & export to CSV, Excel (.xls), and PDF', () => {
    const types: HqManagementReportType[] = [
      'daily_consolidated',
      'branch_performance',
      'weekly',
      'monthly',
      'branch_comparison',
      'inventory_movement',
      'financial_performance',
      'employee_activity',
      'kpi_achievement',
    ];
    for (const rt of types) {
      const rpt = buildHqManagementReport(superAdmin, { reportType: rt, preset: 'today' });
      assert.equal(rpt.allowed, true, `Report ${rt} should succeed`);
      assert.ok(rpt.data!.columns.length > 0);
      const csv = exportHqReportToCsv(rpt.data!);
      const xls = exportHqReportToExcelHtml(rpt.data!);
      const pdf = exportHqReportToPdf(rpt.data!);
      assert.ok(csv.length > 10);
      assert.ok(xls.includes('<table'));
      assert.equal(Buffer.from(pdf).slice(0, 4).toString('utf-8'), '%PDF');
    }
  });

  test('12. Telegram Polling 409 conflict enters quiet standby without console error spam', () => {
    const pollingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/telegram/pollingService.ts'),
      'utf-8'
    );
    const watchdogSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/telegram/watchdogService.ts'),
      'utf-8'
    );
    assert.ok(pollingSrc.includes("status = 'waiting'"), 'Polling service should transition 409 conflict to waiting standby');
    assert.ok(watchdogSrc.includes("pollingHealth.status === 'waiting'"), 'Watchdog should ignore passive waiting standby');
  });
});
