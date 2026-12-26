import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../src/services/database';
import {
  canUserAccessBranchManagement,
  assertBranchAccess,
  buildBranchesOverview,
  buildBranchDetailedAnalytics,
  exportBranchAnalyticsToCsv,
  exportBranchAnalyticsToPdf,
  resolveTashkentDateRange,
} from '../src/server/branchEngine';
import { getTashkentDateString } from '../src/utils/tashkentDate';
import type { AdminUser, Product } from '../src/types';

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
}

function getIsoOffsetDays(daysAgo: number, hh = 10, mm = 0): string {
  // Tashkent is UTC+5; to construct YYYY-MM-DD HH:mm Tashkent safely -> compute Tashkent date then offset UTC
  const targetYmd = getTashkentDateString(new Date(Date.now() - daysAgo * 86400000));
  const [y, m, d] = targetYmd.split('-').map(Number);
  // hh:mm Tashkent = (hh - 5):mm UTC
  return new Date(Date.UTC(y, m - 1, d, hh - 5, mm, 0, 0)).toISOString();
}

describe('SAHAR.UZ Filiallar Quick Access & Branch Control Center (Sections A-H)', () => {
  let branch1Id: string;
  let branch2Id: string;
  let branch3ClosedId: string;
  let prodCostKnown: Product;
  let prodNoCost: Product;
  let prodLowStock: Product;
  let customerAId: string;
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

    const br1 = db.ensureDefaultMainBranch();
    branch1Id = br1.id;

    const br2 = db.saveBranch({
      id: 'cc-branch-2',
      name: 'Chilonzor Filiali',
      code: 'SHR-CHIL',
      address: 'Toshkent, Chilonzor 9',
      phone: '+998901112233',
      manager: 'Azizbek Karimov',
      manager_name: 'Azizbek Karimov',
      manager_phone: '+998901112233',
      status: 'ACTIVE',
      is_active: true,
    });
    branch2Id = br2.id;

    const br3 = db.saveBranch({
      id: 'cc-branch-3',
      name: 'Sergeli Filiali (Tamir)',
      code: 'SHR-SERG',
      address: 'Toshkent, Sergeli 5',
      phone: '+998903334455',
      manager: 'Dilshod Tursunov',
      manager_name: 'Dilshod Tursunov',
      manager_phone: '+998903334455',
      status: 'TEMPORARILY_CLOSED',
      is_active: false,
    });
    branch3ClosedId = br3.id;

    prodCostKnown = db.insertProduct({
      id: 'cc-prod-known',
      name_uz: 'Asal 500g',
      nameUz: 'Asal 500g',
      price: 50000,
      cost_price: 30000,
      stock_quantity: 20,
      stockQuantity: 20,
      unit: 'dona',
      barcode: '4782220001111',
      track_inventory: true,
      allow_backorder: false,
    });

    prodNoCost = db.insertProduct({
      id: 'cc-prod-nocost',
      name_uz: 'Yangi mahsulot (tannarxsiz)',
      nameUz: 'Yangi mahsulot (tannarxsiz)',
      price: 40000,
      cost_price: 0,
      stock_quantity: 15,
      stockQuantity: 15,
      unit: 'dona',
      barcode: '4782220002222',
      track_inventory: true,
      allow_backorder: false,
    });

    prodLowStock = db.insertProduct({
      id: 'cc-prod-low',
      name_uz: 'Tuz 1kg',
      nameUz: 'Tuz 1kg',
      price: 5000,
      cost_price: 3000,
      stock_quantity: 2,
      stockQuantity: 2,
      unit: 'dona',
      barcode: '4782220003333',
      track_inventory: true,
      allow_backorder: false,
    });

    const cust = db.insertOrUpdateCustomer({
      id: 'cc-cust-a',
      name: 'Malika Rakhimova',
      phone: '+998909998877',
      telegramId: '999888777',
    });
    customerAId = cust.id;

    superAdmin = {
      id: 'cc-super',
      username: 'cc_super',
      name: 'Super Admin',
      phone: '+998900000000',
      role: 'super_admin',
      status: 'Faol',
      is_active: true,
      permissions: ['*'],
    };

    manager1 = db.insertAdmin({
      id: 'cc-mgr-1',
      username: 'cc_mgr1',
      name: 'Bosh Menejer',
      phone: '+998900000001',
      role: 'branch_manager',
      branch_id: branch1Id,
      branch: br1.name,
      status: 'Faol',
      is_active: true,
    });

    cashier1 = db.insertAdmin({
      id: 'cc-cashier-1',
      username: 'cc_cash1',
      name: 'Kassir 1',
      phone: '+998900000002',
      role: 'cashier',
      branch_id: branch1Id,
      branch: br1.name,
      status: 'Faol',
      is_active: true,
    });

    // Seed Branch 1 receiving, inventory, POS employee, shift, orders, POS sales, expenses
    db.receiveBranchStock(
      branch1Id,
      [
        { product_id: prodCostKnown.id, quantity: 25, cost_price: 30000, sale_price: 50000 },
        { product_id: prodLowStock.id, quantity: 3, cost_price: 3000, sale_price: 5000 },
      ],
      'CC-RCV-1',
      { id: manager1.id, name: manager1.name },
      'Branch 1 receiving'
    );

    db.receiveBranchStock(
      branch2Id,
      [{ product_id: prodNoCost.id, quantity: 10, cost_price: 0, sale_price: 40000 }],
      'CC-RCV-2',
      { id: superAdmin.id, name: superAdmin.name },
      'Branch 2 receiving'
    );

    // Seed POS employee with pin_hash to verify no secret leakage
    (db as any).db.pos_employees.push({
      employee_id: 'cc-emp-pos-1',
      full_name: 'Sardor Kassir',
      role: 'CASHIER',
      phone_number: '+998901239999',
      branch_id: branch1Id,
      pin_hash: '$2a$10$SECRET_PIN_HASH_SHOULD_NEVER_LEAK',
      status: 'ACTIVE',
      permissions: { pos_access: true, discount: true },
    });

    // Seed POS shift on Branch 1 today
    (db as any).db.pos_shifts.push({
      id: 'cc-shift-1',
      shift_number: 101,
      register_id: 'REG-1',
      branch_id: branch1Id,
      cashier_id: 'cc-emp-pos-1',
      cashier_name: 'Sardor Kassir',
      status: 'CLOSED',
      opening_cash: 200000,
      expected_cash: 250000,
      actual_cash: 250000,
      discrepancy: 0,
      total_sales: 50000,
      total_transactions: 1,
      refunds_amount: 0,
      opened_at: getIsoOffsetDays(0, 9, 0),
      closed_at: getIsoOffsetDays(0, 21, 0),
    });

    // Seed today Online Order #1 on Branch 1 (100,000 sum, cost = 60,000)
    (db as any).db.orders.push({
      id: 'cc-ord-1',
      orderNumber: 'ORD-CC-1',
      userId: customerAId,
      customerId: customerAId,
      customerName: 'Malika Rakhimova',
      customerPhone: '+998909998877',
      branch_id: branch1Id,
      fulfillmentType: 'DELIVERY',
      status: 'Yakunlangan',
      paymentMethod: 'Click',
      paymentStatus: 'paid',
      total: 100000,
      subtotal: 100000,
      discount: 0,
      items: [{ productId: prodCostKnown.id, name: prodCostKnown.nameUz, price: 50000, quantity: 2 }],
      createdAt: getIsoOffsetDays(0, 12, 0),
      business_date: today,
    });

    // Duplicate mirror entry in offline_sales with channel: 'ONLINE' & orderId matching cc-ord-1
    // MUST NOT be double-counted!
    (db as any).db.offline_sales.push({
      id: 'cc-sale-mirror-online',
      receipt_number: 'CHK-MIRROR',
      branch_id: branch1Id,
      channel: 'ONLINE',
      orderId: 'cc-ord-1',
      customerId: customerAId,
      cashierId: 'cc-emp-pos-1',
      cashierName: 'Sardor Kassir',
      paymentMethod: 'Click',
      status: 'COMPLETED',
      totalAmount: 100000,
      discountAmount: 0,
      netPaidAmount: 100000,
      refundedAmount: 0,
      items: [{ productId: prodCostKnown.id, quantity: 2, price: 50000, costPrice: 30000 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 12, 0),
    });

    // Seed genuine Offline POS sale on Branch 1 today (50,000 sum, cost = 30,000)
    (db as any).db.offline_sales.push({
      id: 'cc-sale-pos-1',
      receipt_number: 'CHK-POS-1',
      branch_id: branch1Id,
      channel: 'OFFLINE',
      customerId: customerAId,
      customerName: 'Malika Rakhimova',
      cashierId: 'cc-emp-pos-1',
      cashierName: 'Sardor Kassir',
      paymentMethod: 'Naqd',
      status: 'COMPLETED',
      totalAmount: 50000,
      discountAmount: 0,
      netPaidAmount: 50000,
      refundedAmount: 0,
      items: [{ productId: prodCostKnown.id, quantity: 1, price: 50000, costPrice: 30000 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 14, 30),
    });

    // Pending Pickup order on Branch 1 today (50,000 sum)
    (db as any).db.orders.push({
      id: 'cc-ord-2-pending',
      orderNumber: 'ORD-CC-2',
      userId: customerAId,
      customerId: customerAId,
      customerName: 'Malika Rakhimova',
      customerPhone: '+998909998877',
      branch_id: branch1Id,
      fulfillmentType: 'PICKUP',
      status: 'Yangi',
      paymentMethod: 'Naqd',
      paymentStatus: 'pending',
      total: 50000,
      subtotal: 50000,
      discount: 0,
      items: [{ productId: prodCostKnown.id, name: prodCostKnown.nameUz, price: 50000, quantity: 1 }],
      createdAt: getIsoOffsetDays(0, 15, 0),
      business_date: today,
    });

    // Yesterday Online Order on Branch 1 for date filter isolation
    (db as any).db.orders.push({
      id: 'cc-ord-yesterday',
      orderNumber: 'ORD-CC-YEST',
      userId: customerAId,
      customerId: customerAId,
      customerName: 'Malika Rakhimova',
      customerPhone: '+998909998877',
      branch_id: branch1Id,
      fulfillmentType: 'DELIVERY',
      status: 'Yakunlangan',
      paymentMethod: 'Click',
      paymentStatus: 'paid',
      total: 50000,
      subtotal: 50000,
      discount: 0,
      items: [{ productId: prodCostKnown.id, name: prodCostKnown.nameUz, price: 50000, quantity: 1 }],
      createdAt: getIsoOffsetDays(1, 16, 0),
      business_date: yesterday,
    });

    // Branch 1 Expense today (15,000 sum) -> Gross profit = (100k+50k+50k) - (60k+30k+30k) = 80,000; Net profit = 80k - 15k = 65,000
    (db as any).db.expenses.push({
      id: 'cc-exp-1',
      branch_id: branch1Id,
      category: 'Kommunal',
      amount: 15000,
      payment_method: 'Naqd',
      date: today,
      note: 'Elektr energiya',
    });

    // Branch 2 sale with NO cost data (should set gross_profit_reliable = false!)
    (db as any).db.offline_sales.push({
      id: 'cc-sale-b2-nocost',
      receipt_number: 'CHK-B2-1',
      branch_id: branch2Id,
      channel: 'OFFLINE',
      customerId: customerAId,
      cashierId: 'cc-mgr-2',
      cashierName: 'Azizbek',
      paymentMethod: 'Karta',
      status: 'COMPLETED',
      totalAmount: 40000,
      discountAmount: 0,
      netPaidAmount: 40000,
      refundedAmount: 0,
      items: [{ productId: prodNoCost.id, quantity: 1, price: 40000, costPrice: 0 }],
      business_date: today,
      createdAt: getIsoOffsetDays(0, 11, 0),
    });

    db.flush();
  });

  after(() => {
    try {
      if (originalDataFile !== null) {
        fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
        fs.writeFileSync(DATA_FILE, originalDataFile, 'utf-8');
      }
      if (originalFallbackFile !== null) {
        fs.mkdirSync(path.dirname(FALLBACK_FILE), { recursive: true });
        fs.writeFileSync(FALLBACK_FILE, originalFallbackFile, 'utf-8');
      }
      db.reload();
    } catch (err) {
      console.error('Failed to restore original DB snapshot after tests:', err);
    }
  });

  test('1-3. Filiallar is FIRST Quick Access card in MasterAdminView & routes to branches in AdminEngineScreen', () => {
    const masterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/master/MasterAdminView.tsx'),
      'utf-8'
    );
    const engineSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/screens/AdminEngineScreen.tsx'),
      'utf-8'
    );

    const qaIdx = masterSrc.indexOf('Tezkor Amallar (Quick Access)');
    const filIdx = masterSrc.indexOf("onNavigateModule('branches')");
    const ordIdx = masterSrc.indexOf("onNavigateModule('orders')", qaIdx);

    assert.ok(qaIdx > 0, 'Quick Access heading must exist');
    assert.ok(filIdx > qaIdx, 'Filiallar Quick Access card must appear after Quick Access heading');
    assert.ok(filIdx < ordIdx, 'Filiallar MUST be the FIRST Quick Access card before Buyurtmalar');
    assert.ok(masterSrc.includes('Filiallar boshqaruvi'), 'Subtitle "Filiallar boshqaruvi" must exist');

    assert.ok(engineSrc.includes("case 'branches':"), 'AdminEngineScreen must route case "branches"');
    assert.ok(engineSrc.includes('<AdminLocationsTab'), 'AdminEngineScreen must render AdminLocationsTab');
  });

  test('4-5. RBAC enforcement: SUPER_ADMIN sees all, BRANCH_MANAGER sees own only, CASHIER gets 403', () => {
    assert.equal(canUserAccessBranchManagement(superAdmin).allowed, true);
    assert.equal(canUserAccessBranchManagement(manager1).allowed, true);
    assert.equal(canUserAccessBranchManagement(cashier1).allowed, false);

    const cashierOverview = buildBranchesOverview(cashier1, { preset: 'today' });
    assert.equal(cashierOverview.allowed, false);
    assert.equal(cashierOverview.statusCode, 403);

    const mgrOverview = buildBranchesOverview(manager1, { preset: 'today' });
    assert.equal(mgrOverview.allowed, true);
    assert.equal(mgrOverview.data?.branches.length, 1);
    assert.equal(mgrOverview.data?.branches[0].branch_id, branch1Id);

    assert.equal(assertBranchAccess(manager1, branch1Id).allowed, true);
    assert.equal(assertBranchAccess(manager1, branch2Id).allowed, false);

    const superOverview = buildBranchesOverview(superAdmin, { preset: 'today' });
    assert.equal(superOverview.allowed, true);
    assert.ok((superOverview.data?.branches.length || 0) >= 3);
  });

  test('6 & 8. Global KPIs and per-branch metrics match real DB without double-counting online mirror sales', () => {
    const res = buildBranchesOverview(superAdmin, { preset: 'today' });
    assert.equal(res.allowed, true);
    const data = res.data!;

    assert.equal(data.kpis.active_branches, 2);
    assert.equal(data.kpis.temporarily_closed_branches, 1);
    assert.equal(data.kpis.total_branches, 3);

    // Branch 1 today: cc-ord-1 (100k) + cc-ord-2-pending (50k) + cc-sale-pos-1 (50k) = 200k (mirror NOT counted!)
    // Branch 2 today: cc-sale-b2-nocost (40k)
    // Total today sales = 240,000; online orders = 2, pos transactions = 2, total orders = 4
    assert.equal(data.kpis.today_total_sales, 240000);
    assert.equal(data.kpis.today_total_orders, 4);
    assert.equal(data.kpis.total_online_orders, 2);
    assert.equal(data.kpis.total_pos_transactions, 2);

    const b1 = data.branches.find((b) => b.branch_id === branch1Id)!;
    assert.equal(b1.today_sales, 200000);
    assert.equal(b1.today_order_count, 3); // 2 online + 1 genuine POS (mirror excluded)
    assert.equal(b1.online_sales, 150000);
    assert.equal(b1.pos_sales, 50000);
    assert.equal(b1.pending_orders, 1);
    assert.equal(b1.low_stock_warning_count, 1); // prodLowStock has 3 <= threshold 5
  });

  test('7. Asia/Tashkent Date Filters isolate yesterday vs today vs 7days vs last_month vs custom', () => {
    const b1Today = buildBranchDetailedAnalytics(branch1Id, { preset: 'today' })!;
    const b1Yesterday = buildBranchDetailedAnalytics(branch1Id, { preset: 'yesterday' })!;
    const b1Last7 = buildBranchDetailedAnalytics(branch1Id, { preset: '7days' })!;

    assert.equal(b1Today.overview.net_sales, 200000);
    assert.equal(b1Yesterday.overview.net_sales, 50000);
    assert.equal(b1Last7.overview.net_sales, 250000);

    const custom = resolveTashkentDateRange('custom', today, yesterday); // intentionally reversed -> auto-swapped
    assert.equal(custom.startDate, yesterday);
    assert.equal(custom.endDate, today);

    const lastMonth = resolveTashkentDateRange('last_month');
    assert.match(lastMonth.startDate, /^\d{4}-\d{2}-01$/);
    assert.ok(lastMonth.startDate <= lastMonth.endDate);
  });

  test('9-10. Financial reliability (profit never fabricated from revenue alone) & accurate Branch 1 COGS/Expenses', () => {
    const b1 = buildBranchDetailedAnalytics(branch1Id, { preset: 'today' })!;
    assert.equal(b1.finance.gross_profit_reliable, true);
    assert.equal(b1.finance.net_profit_reliable, true);
    assert.equal(b1.finance.net_sales, 200000);
    assert.equal(b1.finance.cost_of_goods_sold, 120000); // 2*30k + 1*30k + 1*30k
    assert.equal(b1.finance.gross_profit, 80000);
    assert.equal(b1.finance.operating_expenses, 15000);
    assert.equal(b1.finance.net_profit, 65000);

    // Branch 2 has cost_price = 0 (unreliable) -> MUST flag gross_profit_reliable = false!
    const b2 = buildBranchDetailedAnalytics(branch2Id, { preset: 'today' })!;
    assert.equal(b2.finance.net_sales, 40000);
    assert.equal(b2.finance.gross_profit_reliable, false);
    assert.equal(b2.finance.net_profit_reliable, false);
  });

  test('11-12. Inventory, Global Customer Identity, Secret-free Employees, Pagination & Reports/Exports', () => {
    const b1Page1 = buildBranchDetailedAnalytics(branch1Id, {
      preset: 'today',
      ordersPage: 1,
      limit: 1,
    })!;
    const b1Page2 = buildBranchDetailedAnalytics(branch1Id, {
      preset: 'today',
      ordersPage: 2,
      limit: 1,
    })!;

    // Orders & Pagination
    assert.equal(b1Page1.orders.total_orders, 2);
    assert.equal(b1Page1.orders.pickup_orders, 1);
    assert.equal(b1Page1.orders.delivery_orders, 1);
    assert.equal(b1Page1.orders.items.length, 1);
    assert.equal(b1Page1.orders.pagination.totalPages, 2);
    assert.equal(b1Page2.orders.items.length, 1);
    assert.notEqual(b1Page1.orders.items[0].id, b1Page2.orders.items[0].id);

    // Inventory matches Branch 1 only (25 * 30k + 3 * 3k = 759,000)
    assert.equal(b1Page1.inventory.total_stock_cost_value, 759000);
    assert.equal(b1Page1.inventory.stock_value_reliable, true);
    assert.equal(b1Page1.inventory.low_stock_count, 1);

    // Global Customer Identity preserved across Branch 1 & Branch 2
    assert.equal(b1Page1.customers.total_branch_customers, 1);
    const custB1 = b1Page1.customers.items[0];
    assert.equal(custB1.customer_id, customerAId);
    assert.equal(custB1.branch_total_spent, 200000);
    assert.ok(custB1.branches_visited.includes(branch1Id));
    assert.ok(custB1.branches_visited.includes(branch2Id));

    // Employees: zero pin_hash or secret exposure
    const empJson = JSON.stringify(b1Page1.employees);
    assert.equal(empJson.includes('SECRET_PIN_HASH'), false);
    assert.equal(empJson.includes('pin_hash'), false);
    assert.ok(b1Page1.employees.branch_managers.some((e) => e.id === manager1.id));
    assert.ok(b1Page1.employees.cashiers.some((e) => e.id === 'cc-emp-pos-1'));

    // Reports & CSV/PDF Exports
    assert.ok(b1Page1.reports.daily.length >= 1);
    assert.ok(b1Page1.reports.cash_register_summary.length >= 1);
    const csv = exportBranchAnalyticsToCsv(b1Page1);
    assert.ok(csv.includes('Sof savdo'));
    const pdfBytes = exportBranchAnalyticsToPdf(b1Page1);
    assert.ok(pdfBytes.length > 200);
    assert.equal(Buffer.from(pdfBytes).slice(0, 4).toString('utf-8'), '%PDF');
  });
});
