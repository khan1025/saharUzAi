import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import { db } from '../src/services/database';
import {
  resolveAuthorizedBranchScope,
  assertBranchAccess,
  assertSaleBranchAccess,
  assertTransferBranchAccess,
  buildConsolidatedComparison,
  exportConsolidatedComparisonToCsv,
  exportConsolidatedComparisonToPdf,
  exportBranchInventoryToPdf,
  initializeMultiBranchEngine,
} from '../src/server/branchEngine';
import { mergeDatabaseStates } from '../src/server/databaseMerger';
import { createAdminSession, validateSessionToken, normalizeRole } from '../src/server/adminSecurity';
import { getTashkentDateString } from '../src/utils/tashkentDate';
import type { AdminUser, Product } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;

function wipeTransientMultiBranchState(): void {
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
}

describe('SAHAR.UZ Professional Multi-Branch Inventory & Sales Suite (14 Scenarios)', () => {
  let branch1Id: string;
  let branch2Id: string;
  let branch1Name: string;
  let branch2Name: string;
  let prodTea: Product;
  let prodCoffee: Product;
  let prodWater: Product;
  let customerId: string;
  let superAdmin: AdminUser;
  let manager1: AdminUser;
  let manager2: AdminUser;
  let cashier1: AdminUser;
  let cashier2: AdminUser;
  let warehouse1: AdminUser;
  const today = getTashkentDateString();

  before(() => {
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;

    db.resetToFactory();
    wipeTransientMultiBranchState();

    const mainBr = db.ensureDefaultMainBranch();
    branch1Id = mainBr.id;
    branch1Name = mainBr.name;

    const br2 = db.saveBranch({
      id: 'br-test-yunusobod',
      name: 'Yunusobod Filiali',
      code: 'SHR-YUN',
      address: 'Toshkent, Yunusobod 4-mavze',
      phone: '+998901230002',
      status: 'ACTIVE',
      is_active: true,
    });
    branch2Id = br2.id;
    branch2Name = br2.name;

    prodTea = db.insertProduct({
      id: 'mb-prod-tea',
      name_uz: 'Ko‘k choy 200g',
      nameUz: 'Ko‘k choy 200g',
      price: 25000,
      cost_price: 15000,
      stock_quantity: 0,
      stockQuantity: 0,
      unit: 'dona',
      barcode: '4781110001111',
      track_inventory: true,
      allow_backorder: false,
    });

    prodCoffee = db.insertProduct({
      id: 'mb-prod-coffee',
      name_uz: 'Jacobs Qahva 190g',
      nameUz: 'Jacobs Qahva 190g',
      price: 75000,
      cost_price: 55000,
      stock_quantity: 0,
      stockQuantity: 0,
      unit: 'dona',
      barcode: '4781110002222',
      track_inventory: true,
      allow_backorder: false,
    });

    prodWater = db.insertProduct({
      id: 'mb-prod-water',
      name_uz: 'Chortoq Suv 1.5L',
      nameUz: 'Chortoq Suv 1.5L',
      price: 8000,
      cost_price: 5000,
      stock_quantity: 0,
      stockQuantity: 0,
      unit: 'dona',
      barcode: '4781110003333',
      track_inventory: true,
      allow_backorder: false,
    });

    const cust = db.insertOrUpdateCustomer({
      id: 'mb-cust-1',
      name: 'Sardorbek Olimov',
      phone: '+998907771122',
      telegramId: '888111222',
    });
    customerId = cust.id;

    superAdmin = {
      id: 'adm-super',
      username: 'mb_super',
      name: 'Super Admin',
      phone: '+998900000001',
      role: 'super_admin',
      status: 'Faol',
      is_active: true,
      permissions: ['*'],
    };

    manager1 = db.insertAdmin({
      id: 'mb-manager-1',
      username: 'mb_mgr1',
      name: 'Menejer Filial 1',
      phone: '+998900000011',
      role: 'branch_manager',
      branch_id: branch1Id,
      branch: branch1Name,
      status: 'Faol',
      is_active: true,
    });

    manager2 = db.insertAdmin({
      id: 'mb-manager-2',
      username: 'mb_mgr2',
      name: 'Menejer Filial 2',
      phone: '+998900000022',
      role: 'branch_manager',
      branch_id: branch2Id,
      branch: branch2Name,
      status: 'Faol',
      is_active: true,
    });

    cashier1 = db.insertAdmin({
      id: 'mb-cashier-1',
      username: 'mb_cash1',
      name: 'Kassir Filial 1',
      phone: '+998900000031',
      role: 'cashier',
      branch_id: branch1Id,
      branch: branch1Name,
      pos_register_id: 'KASSA-F1',
      status: 'Faol',
      is_active: true,
    });

    cashier2 = db.insertAdmin({
      id: 'mb-cashier-2',
      username: 'mb_cash2',
      name: 'Kassir Filial 2',
      phone: '+998900000032',
      role: 'cashier',
      branch_id: branch2Id,
      branch: branch2Name,
      pos_register_id: 'KASSA-F2',
      status: 'Faol',
      is_active: true,
    });

    warehouse1 = db.insertAdmin({
      id: 'mb-wh-1',
      username: 'mb_wh1',
      name: 'Omborchi Filial 1',
      phone: '+998900000041',
      role: 'warehouse_manager',
      branch_id: branch1Id,
      branch: branch1Name,
      status: 'Faol',
      is_active: true,
    });

    db.flush();
    if (fs.existsSync(DATA_FILE)) {
      fs.mkdirSync(path.dirname(FALLBACK_FILE), { recursive: true });
      fs.writeFileSync(FALLBACK_FILE, fs.readFileSync(DATA_FILE, 'utf-8'), 'utf-8');
    }
  });

  after(() => {
    try {
      if (originalDataFile !== null) {
        fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
        fs.writeFileSync(DATA_FILE, originalDataFile, 'utf-8');
      } else if (fs.existsSync(DATA_FILE)) {
        fs.unlinkSync(DATA_FILE);
      }

      if (originalFallbackFile !== null) {
        fs.mkdirSync(path.dirname(FALLBACK_FILE), { recursive: true });
        fs.writeFileSync(FALLBACK_FILE, originalFallbackFile, 'utf-8');
      }
      db.reload();
    } catch (err) {
      console.error('Failed to restore original DB snapshot after multi-branch tests:', err);
    }
  });

  test('1. Inbound stock on Branch 1 increases ONLY Branch 1 inventory', () => {
    const res = db.receiveBranchStock(
      branch1Id,
      [{ product_id: prodTea.id, quantity: 40, cost_price: 15000, sale_price: 25000 }],
      'IN-F1-001',
      { id: warehouse1.id, name: warehouse1.name },
      '1-filialga boshlang‘ich kirim'
    );
    assert.equal(res.success, true);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity, 40);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodTea.id).available_quantity, 0);
  });

  test('2. Inbound stock on Branch 2 increases ONLY Branch 2 inventory with independent pricing/cost', () => {
    const res = db.receiveBranchStock(
      branch2Id,
      [{ product_id: prodTea.id, quantity: 25, cost_price: 17000, sale_price: 28000 }],
      'IN-F2-001',
      { id: manager2.id, name: manager2.name },
      '2-filialga mustaqil narx bilan kirim'
    );
    assert.equal(res.success, true);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodTea.id).available_quantity, 25);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity, 40);

    const view1 = db.getProductBranchView(branch1Id, prodTea.id)!;
    const view2 = db.getProductBranchView(branch2Id, prodTea.id)!;
    assert.equal(view1.price, 25000);
    assert.equal(view1.cost_price, 15000);
    assert.equal(view2.price, 28000);
    assert.equal(view2.cost_price, 17000);
  });

  test('3. Branch 1 POS sale deducts ONLY Branch 1 stock and freezes historical cost_price_snapshot', () => {
    const shift1 = db.openPosShift({
      cashierId: cashier1.id,
      cashierName: cashier1.name,
      branch: branch1Name,
      branch_id: branch1Id,
      registerId: 'KASSA-F1',
      openingCash: 100000,
    });
    assert.equal(shift1.branch_id, branch1Id);

    const sale1 = db.addOfflineSale({
      idempotencyKey: 'mb-sale-f1-1',
      customerId,
      cashierId: cashier1.id,
      cashierName: cashier1.name,
      branch: branch1Name,
      branch_id: branch1Id,
      register_id: 'KASSA-F1',
      items: [
        {
          productId: prodTea.id,
          productName: prodTea.name_uz!,
          quantity: 4,
          price: 25000,
          total: 100000,
          costPrice: 15000,
        },
      ],
      totalAmount: 100000,
      paymentMethod: 'CASH',
    });

    assert.equal(sale1.success, true);
    assert.equal(sale1.sale!.branch_id, branch1Id);
    assert.ok(sale1.sale!.warehouse_id);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity, 36);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodTea.id).available_quantity, 25);

    // Update Branch 1 cost later to 21000 -> historical profit MUST still use 15000 snapshot
    db.receiveBranchStock(
      branch1Id,
      [{ product_id: prodTea.id, quantity: 4, cost_price: 21000, sale_price: 25000 }],
      'IN-F1-COST-UPDATE',
      { id: warehouse1.id, name: warehouse1.name }
    );
    const fin1 = db.computeBranchFinancialSummary(branch1Id, today, today);
    assert.equal(fin1.net_sales, 100000);
    assert.equal(fin1.cogs_total, 60000); // 4 * 15000
    assert.equal(fin1.gross_profit, 40000);
  });

  test('4. Branch 2 sales NEVER leak into Branch 1 financial reports', () => {
    const shift2 = db.openPosShift({
      cashierId: cashier2.id,
      cashierName: cashier2.name,
      branch: branch2Name,
      branch_id: branch2Id,
      registerId: 'KASSA-F2',
      openingCash: 50000,
    });
    assert.equal(shift2.branch_id, branch2Id);

    const sale2 = db.addOfflineSale({
      idempotencyKey: 'mb-sale-f2-1',
      customerId,
      cashierId: cashier2.id,
      cashierName: cashier2.name,
      branch: branch2Name,
      branch_id: branch2Id,
      register_id: 'KASSA-F2',
      items: [
        {
          productId: prodTea.id,
          productName: prodTea.name_uz!,
          quantity: 5,
          price: 28000,
          total: 140000,
          costPrice: 17000,
        },
      ],
      totalAmount: 140000,
      paymentMethod: 'CLICK',
    });

    assert.equal(sale2.success, true);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodTea.id).available_quantity, 20);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity, 40);

    const fin1 = db.computeBranchFinancialSummary(branch1Id, today, today);
    const fin2 = db.computeBranchFinancialSummary(branch2Id, today, today);
    assert.equal(fin1.net_sales, 100000);
    assert.equal(fin1.pos_transactions_count, 1);
    assert.equal(fin2.net_sales, 140000);
    assert.equal(fin2.cogs_total, 85000);
    assert.equal(fin2.gross_profit, 55000);
    assert.equal(fin2.pos_transactions_count, 1);
  });

  test('5 & 6. Separate shifts, receipts, and CASH vs CLICK payment breakdown per branch', () => {
    const receipts1 = db.getPosReceipts({ branchId: branch1Id });
    const receipts2 = db.getPosReceipts({ branchId: branch2Id });
    assert.equal(receipts1.length, 1);
    assert.equal(receipts2.length, 1);
    assert.equal(receipts1[0].branch_id, branch1Id);
    assert.equal(receipts2[0].branch_id, branch2Id);

    const dash1 = db.getPosDashboardReport({ startDate: today, endDate: today, branchId: branch1Id });
    const dash2 = db.getPosDashboardReport({ startDate: today, endDate: today, branchId: branch2Id });
    assert.equal(dash1.totals.cashAmount, 100000);
    assert.equal(dash1.totals.clickAmount, 0);
    assert.equal(dash2.totals.cashAmount, 0);
    assert.equal(dash2.totals.clickAmount, 140000);

    const active1 = db.getActivePosShift(cashier1.id, branch1Name);
    const active2 = db.getActivePosShift(cashier2.id, branch2Name);
    assert.ok(active1 && active2);
    assert.notEqual(active1.id, active2.id);
    // Branch 1 had 100,000 opening + 100,000 CASH sale = 200,000 expected_cash
    assert.equal(active1.expected_cash, 200000);
    // Branch 2 had 50,000 opening + 140,000 CLICK (non-cash) = 50,000 expected_cash
    assert.equal(active2.expected_cash, 50000);
  });

  test('7. Inter-branch transfer lifecycle (DRAFT -> PENDING -> IN_TRANSIT -> RECEIVED + REJECTED + idempotency)', () => {
    db.receiveBranchStock(
      branch1Id,
      [{ product_id: prodCoffee.id, quantity: 20, cost_price: 55000, sale_price: 75000 }],
      'IN-F1-COFFEE',
      { id: warehouse1.id, name: warehouse1.name }
    );

    const draft = db.createTransferDraft(
      {
        from_branch_id: branch1Id,
        to_branch_id: branch2Id,
        items: [{ product_id: prodCoffee.id, requested_qty: 8, unit_cost: 55000 }],
        idempotency_key: 'tr-idem-coffee-1',
      },
      { id: warehouse1.id, name: warehouse1.name }
    );
    assert.equal(draft.success, true);
    const trId = draft.transfer!.id;

    // Submit reserves 8 units in Branch 1 without moving into Branch 2 yet
    const submitted = db.submitTransfer(trId, { id: manager1.id, name: manager1.name });
    assert.equal(submitted.success, true);
    assert.equal(submitted.transfer!.status, 'PENDING');
    assert.equal(db.getProductBranchAvailability(branch1Id, prodCoffee.id).reserved_quantity, 8);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodCoffee.id).available_quantity, 12);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity, 0);

    // Dispatch moves out from Branch 1, still IN_TRANSIT before Branch 2 confirms receipt
    const dispatched = db.dispatchTransfer(trId, undefined, { id: warehouse1.id, name: warehouse1.name });
    assert.equal(dispatched.success, true);
    assert.equal(dispatched.transfer!.status, 'IN_TRANSIT');
    assert.equal(db.getProductBranchAvailability(branch1Id, prodCoffee.id).quantity, 12);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity, 0);

    // Receive on Branch 2 + duplicate idempotency check
    const rec1 = db.receiveTransferItems(
      trId,
      [{ product_id: prodCoffee.id, received_qty: 8 }],
      'recv-idem-1',
      { id: manager2.id, name: manager2.name }
    );
    assert.equal(rec1.success, true);
    assert.equal(rec1.transfer!.status, 'RECEIVED');
    assert.equal(db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity, 8);

    const recDup = db.receiveTransferItems(
      trId,
      [{ product_id: prodCoffee.id, received_qty: 8 }],
      'recv-idem-1',
      { id: manager2.id, name: manager2.name }
    );
    assert.equal(recDup.deduplicated, true);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity, 8);

    // Test REJECTED rollback restores reserved/shipped stock to source branch
    const draftRej = db.createTransferDraft(
      {
        from_branch_id: branch1Id,
        to_branch_id: branch2Id,
        items: [{ product_id: prodCoffee.id, requested_qty: 3 }],
      },
      { id: warehouse1.id, name: warehouse1.name }
    );
    db.submitTransfer(draftRej.transfer!.id, { id: manager1.id, name: manager1.name });
    assert.equal(db.getProductBranchAvailability(branch1Id, prodCoffee.id).available_quantity, 9);
    const rejRes = db.rejectTransfer(draftRej.transfer!.id, 'Shikastlangan', { id: manager2.id, name: manager2.name });
    assert.equal(rejRes.success, true);
    assert.equal(rejRes.transfer!.status, 'REJECTED');
    assert.equal(db.getProductBranchAvailability(branch1Id, prodCoffee.id).available_quantity, 12);
  });

  test('8. RBAC isolation: Branch 1 manager/cashier blocked (403) from Branch 2 endpoints & data', async () => {
    assert.equal(assertBranchAccess(manager1, branch1Id).allowed, true);
    assert.equal(assertBranchAccess(manager1, branch2Id).allowed, false);
    assert.equal(assertBranchAccess(superAdmin, branch2Id).allowed, true);
    assert.equal(
      assertTransferBranchAccess(manager2, { from_branch_id: branch1Id, to_branch_id: branch2Id }, 'RECEIVE').allowed,
      true
    );
    assert.equal(
      assertTransferBranchAccess(cashier1, { from_branch_id: branch1Id, to_branch_id: branch2Id }, 'RECEIVE').allowed,
      false
    );

    const saleOnBr2 = db.getOfflineSales({ branchId: branch2Id })[0];
    assert.equal(assertSaleBranchAccess(manager1, saleOnBr2).allowed, false);
    assert.equal(assertSaleBranchAccess(manager2, saleOnBr2).allowed, true);

    const mgr1Sess = createAdminSession(manager1);
    const superSess = createAdminSession(superAdmin);

    const app = express();
    app.use(express.json());
    const authMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const h = req.headers.authorization;
      const tok = h?.startsWith('Bearer ') ? h.slice(7).trim() : '';
      const v = validateSessionToken(tok);
      if (!v.valid || !v.user) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }
      (req as any).adminUser = v.user;
      next();
    };

    app.get('/api/admin/branches/:id/inventory', authMiddleware, (req, res) => {
      const actor = (req as any).adminUser as AdminUser;
      const check = assertBranchAccess(actor, req.params.id);
      if (!check.allowed) {
        res.status(403).json({ success: false, error: check.error });
        return;
      }
      res.json({ success: true, branchId: req.params.id, items: db.getBranchInventory(req.params.id) });
    });

    app.get('/api/pos/sales-history', authMiddleware, (req, res) => {
      const actor = (req as any).adminUser as AdminUser;
      const scope = resolveAuthorizedBranchScope(actor, req.query.branchId as string | undefined);
      if (!scope.allowed) {
        res.status(403).json({ success: false, error: scope.error });
        return;
      }
      res.json({
        success: true,
        sales: db.getUnifiedSalesHistory({
          branchId: scope.effectiveBranchId === 'ALL' ? undefined : scope.effectiveBranchId,
        }),
      });
    });

    const srv = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    try {
      const port = (srv.address() as any).port;
      const base = `http://127.0.0.1:${port}`;

      // Branch 1 manager requesting Branch 2 inventory -> 403
      const mgr1Inv2 = await fetch(`${base}/api/admin/branches/${branch2Id}/inventory`, {
        headers: { Authorization: `Bearer ${mgr1Sess.token}` },
      });
      assert.equal(mgr1Inv2.status, 403);

      // Branch 1 manager requesting Branch 2 sales history -> 403
      const mgr1Sales2 = await fetch(`${base}/api/pos/sales-history?branchId=${branch2Id}`, {
        headers: { Authorization: `Bearer ${mgr1Sess.token}` },
      });
      assert.equal(mgr1Sales2.status, 403);

      // Branch 1 manager requesting Branch 1 inventory -> 200
      const mgr1Inv1 = await fetch(`${base}/api/admin/branches/${branch1Id}/inventory`, {
        headers: { Authorization: `Bearer ${mgr1Sess.token}` },
      });
      assert.equal(mgr1Inv1.status, 200);

      // Super Admin requesting Branch 2 inventory -> 200
      const superInv2 = await fetch(`${base}/api/admin/branches/${branch2Id}/inventory`, {
        headers: { Authorization: `Bearer ${superSess.token}` },
      });
      assert.equal(superInv2.status, 200);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  test('9. Super Admin consolidated comparison, rankings, CSV & PDF exports', () => {
    const comparison = buildConsolidatedComparison(today, today);
    assert.ok(comparison.branches.length >= 2);
    assert.equal(comparison.totals.net_sales, 240000);
    assert.equal(comparison.totals.gross_profit, 95000);
    assert.equal(comparison.top_branches[0].branch_id, branch2Id); // 140k > 100k

    const csv = exportConsolidatedComparisonToCsv(comparison);
    assert.ok(csv.includes(branch1Name));
    assert.ok(csv.includes(branch2Name));

    const compPdf = exportConsolidatedComparisonToPdf(comparison);
    const compPdfStr = Buffer.from(compPdf).toString('latin1');
    assert.ok(compPdfStr.startsWith('%PDF-1.4'));
    assert.ok(compPdfStr.includes('%%EOF'));

    const invPdf = exportBranchInventoryToPdf(branch1Id);
    const invPdfStr = Buffer.from(invPdf).toString('latin1');
    assert.ok(invPdfStr.startsWith('%PDF-1.4'));
    assert.ok(invPdfStr.includes('%%EOF'));
  });

  test('10. Cashback ledger entries are attributed to the originating branch_id', () => {
    const ledger = db.getCashbackLedger(customerId);
    const f1Earn = ledger.find((e) => e.branch_id === branch1Id && e.type === 'EARN');
    const f2Earn = ledger.find((e) => e.branch_id === branch2Id && e.type === 'EARN');
    assert.ok(f1Earn, 'Branch 1 sale must record EARN ledger entry with branch_id');
    assert.ok(f2Earn, 'Branch 2 sale must record EARN ledger entry with branch_id');
    assert.notEqual(f1Earn!.id, f2Earn!.id);
  });

  test('11. Persistence across simulated server restart (flush + reload)', () => {
    db.flush();
    const expectedBr1Stock = db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity;
    const expectedBr2Coffee = db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity;

    db.reload();

    assert.equal(db.getProductBranchAvailability(branch1Id, prodTea.id).available_quantity, expectedBr1Stock);
    assert.equal(db.getProductBranchAvailability(branch2Id, prodCoffee.id).available_quantity, expectedBr2Coffee);
    const reloadedComp = buildConsolidatedComparison(today, today);
    assert.equal(reloadedComp.totals.net_sales, 240000);
  });

  test('12. Cloud Firestore + Local JSON dual-sync merge preserves multi-branch inventory & sales without data loss', () => {
    const localSnapshot = db.exportState();
    const remoteSnapshot = JSON.parse(JSON.stringify(localSnapshot));

    // Simulate a remote Firestore update on Branch 2 coffee inventory & a new offline sale on Branch 2
    const now = new Date(Date.now() + 5000).toISOString();
    const remoteCoffee = remoteSnapshot.branch_inventory.find(
      (i: any) => i.branch_id === branch2Id && i.product_id === prodCoffee.id
    );
    assert.ok(remoteCoffee);
    remoteCoffee.quantity = 10;
    remoteCoffee.available_quantity = 10;
    remoteCoffee.updated_at = now;

    remoteSnapshot.offline_sales.unshift({
      id: 'remote-firestore-sale-1',
      receiptNumber: 'FS-REC-001',
      customerId,
      customerName: 'Sardorbek Olimov',
      cashierId: cashier2.id,
      cashierName: cashier2.name,
      branch: branch2Name,
      branch_id: branch2Id,
      warehouse_id: `wh-${branch2Id}`,
      items: [{ productId: prodCoffee.id, productName: prodCoffee.name_uz, quantity: 1, price: 75000, total: 75000 }],
      totalAmount: 75000,
      discountAmount: 0,
      cashbackRedeemed: 0,
      cashbackEarned: 750,
      netPaidAmount: 75000,
      paymentMethod: 'CARD',
      status: 'COMPLETED',
      createdAt: now,
      device_created_at: now,
      business_date: today,
    });

    const merged = mergeDatabaseStates(localSnapshot, remoteSnapshot);
    const mergedCoffeeBr2 = merged.branch_inventory.find(
      (i: any) => i.branch_id === branch2Id && i.product_id === prodCoffee.id
    );
    assert.equal(mergedCoffeeBr2.quantity, 10);
    assert.ok(merged.offline_sales.some((s: any) => s.id === 'remote-firestore-sale-1' && s.branch_id === branch2Id));
    // Ensure Branch 1 inventory was preserved untouched
    const mergedTeaBr1 = merged.branch_inventory.find(
      (i: any) => i.branch_id === branch1Id && i.product_id === prodTea.id
    );
    assert.equal(mergedTeaBr1.quantity, 40);
  });

  test('13. Parallel concurrent sales & duplicate idempotency keys never corrupt branch inventory', async () => {
    db.receiveBranchStock(
      branch1Id,
      [{ product_id: prodWater.id, quantity: 5, cost_price: 5000, sale_price: 8000 }],
      'IN-F1-WATER',
      { id: warehouse1.id, name: warehouse1.name }
    );

    const attemptSale = (idx: number, idemKey: string) =>
      db.withBranchStockLocks([{ branchId: branch1Id, productId: prodWater.id }], () =>
        db.addOfflineSale({
          idempotencyKey: idemKey,
          customerId,
          cashierId: cashier1.id,
          cashierName: cashier1.name,
          branch: branch1Name,
          branch_id: branch1Id,
          items: [
            {
              productId: prodWater.id,
              productName: prodWater.name_uz!,
              quantity: 2,
              price: 8000,
              total: 16000,
            },
          ],
          totalAmount: 16000,
          paymentMethod: 'CASH',
        })
      );

    // Fire 3 concurrent sales of 2 qty each against 5 available + 1 duplicate idempotency retry
    const [r1, r2, r3, r1Dup] = await Promise.all([
      attemptSale(1, 'conc-water-1'),
      attemptSale(2, 'conc-water-2'),
      attemptSale(3, 'conc-water-3'),
      attemptSale(4, 'conc-water-1'),
    ]);

    const succeededUnique = [r1, r2, r3].filter((r) => r.success);
    const failedUnique = [r1, r2, r3].filter((r) => !r.success);
    assert.equal(succeededUnique.length, 2);
    assert.equal(failedUnique.length, 1);
    assert.equal(r1Dup.success, true);
    assert.equal(r1Dup.sale!.id, r1.sale!.id);
    assert.equal(db.getProductBranchAvailability(branch1Id, prodWater.id).available_quantity, 1);
  });

  test('14. Historical backfill resolves attributed legacy records and queues ambiguous records to NEEDS_REVIEW', () => {
    const state = (db as any).db;
    state.offline_sales.push(
      {
        id: 'legacy-attributed-sale',
        receiptNumber: 'LEG-001',
        customerId,
        cashierId: cashier2.id,
        cashierName: cashier2.name,
        branch: branch2Name,
        items: [],
        totalAmount: 10000,
        discountAmount: 0,
        cashbackRedeemed: 0,
        cashbackEarned: 0,
        netPaidAmount: 10000,
        paymentMethod: 'CASH',
        status: 'COMPLETED',
        createdAt: new Date().toISOString(),
        business_date: today,
      },
      {
        id: 'legacy-ambiguous-sale',
        receiptNumber: 'LEG-002',
        customerId,
        cashierId: 'unknown',
        cashierName: 'Unknown',
        branch: 'Nomalum Eski Dokon',
        items: [],
        totalAmount: 12000,
        discountAmount: 0,
        cashbackRedeemed: 0,
        cashbackEarned: 0,
        netPaidAmount: 12000,
        paymentMethod: 'CASH',
        status: 'COMPLETED',
        createdAt: new Date().toISOString(),
        business_date: today,
      }
    );

    const mig1 = initializeMultiBranchEngine();
    assert.ok(mig1.backfilledOfflineSalesCount >= 1);
    const attributed = db.getOfflineSaleById('legacy-attributed-sale')!;
    const ambiguous = db.getOfflineSaleById('legacy-ambiguous-sale')!;
    assert.equal(attributed.branch_id, branch2Id);
    assert.equal(ambiguous.branch_id, undefined);

    const reconItems = db.getBranchReconciliationItems('NEEDS_REVIEW');
    assert.ok(reconItems.some((it) => it.entity_id === 'legacy-ambiguous-sale'));

    // Idempotent second run
    const mig2 = initializeMultiBranchEngine();
    assert.equal(mig2.backfilledOfflineSalesCount, 0);
  });
});
