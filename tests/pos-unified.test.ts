import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import { db } from '../src/services/database';
import { computeComprehensiveAnalytics } from '../src/server/businessAnalyticsEngine';
import {
  createAdminSession,
  validateSessionToken,
  normalizeRole,
  canRoleAccessAdminEngine,
  isAdminRole,
  isCashierRole,
} from '../src/server/adminSecurity';
import { getTashkentDateString } from '../src/utils/tashkentDate';
import type { AdminUser, Product } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;

function wipeTodayTransientStateForCleanTestRun(): void {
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
}

describe('SAHAR.UZ Unified POS & Analytics Integration Suite (20 Scenarios)', () => {
  let prodPiece: Product;
  let prodBarcode: Product;
  let prodWeighted: Product;
  let prodLowStock: Product;
  let customerAId: string;
  let cashierUser: AdminUser;
  let cashierUser2: AdminUser;
  let adminUser: AdminUser;
  let superAdminUser: AdminUser;

  before(() => {
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;

    db.resetToFactory();
    wipeTodayTransientStateForCleanTestRun();

    prodPiece = db.insertProduct({
      id: 'test-prod-piece',
      name_uz: 'Ahmad Tea 100g',
      nameUz: 'Ahmad Tea 100g',
      price: 25000,
      cost_price: 18000,
      stock_quantity: 50,
      stockQuantity: 50,
      unit: 'dona',
      barcode: '4780001112221',
      track_inventory: true,
      allow_backorder: false,
    });

    prodBarcode = db.insertProduct({
      id: 'test-prod-barcode',
      name_uz: 'J7 Apelsin 1L',
      nameUz: 'J7 Apelsin 1L',
      price: 20000,
      cost_price: 14000,
      stock_quantity: 30,
      stockQuantity: 30,
      unit: 'dona',
      barcode: '4780009998887',
      track_inventory: true,
      allow_backorder: false,
    });

    prodWeighted = db.insertProduct({
      id: 'test-prod-kg',
      name_uz: 'Keltis Pishloq',
      nameUz: 'Keltis Pishloq',
      price: 80000,
      cost_price: 60000,
      stock_quantity: 10,
      stockQuantity: 10,
      unit: 'kg',
      barcode: '2000000001234',
      track_inventory: true,
      allow_backorder: false,
    });

    prodLowStock = db.insertProduct({
      id: 'test-prod-low',
      name_uz: 'Kam qolgan mahsulot',
      nameUz: 'Kam qolgan mahsulot',
      price: 15000,
      cost_price: 10000,
      stock_quantity: 2,
      stockQuantity: 2,
      unit: 'dona',
      barcode: '4780005554443',
      track_inventory: true,
      allow_backorder: false,
    });

    const cust = db.insertOrUpdateCustomer({
      id: 'test-cust-1',
      name: 'Aziza Karimova',
      phone: '+998901234567',
      telegramId: '900112233',
    });
    customerAId = cust.id;

    // Give customer initial cashback points so spend/restore tests work cleanly
    db.addCashbackLedgerEntry({
      customerId: customerAId,
      type: 'BONUS',
      source: 'ADMIN_ADJUSTMENT',
      amount: 10000,
      descriptionUz: 'Test bonus',
      descriptionRu: 'Тест бонус',
    });

    cashierUser = db.insertAdmin({
      id: 'test-cashier-1',
      username: 'kassir_test1',
      name: 'Kassir Ali',
      phone: '+998901112233',
      role: 'cashier',
      status: 'Faol',
      is_active: true,
      branch: 'Bosh do‘kon (Chirchiq)',
      pos_register_id: 'KASSA-01',
    });

    cashierUser2 = db.insertAdmin({
      id: 'test-cashier-2',
      username: 'kassir_test2',
      name: 'Kassir Vali',
      phone: '+998901112244',
      role: 'cashier',
      status: 'Faol',
      is_active: true,
      branch: 'Bosh do‘kon (Chirchiq)',
      pos_register_id: 'KASSA-02',
    });

    adminUser = db.insertAdmin({
      id: 'test-admin-1',
      username: 'admin_test',
      name: 'Admin Dilshod',
      phone: '+998909998877',
      role: 'admin',
      status: 'Faol',
      is_active: true,
    });

    superAdminUser = {
      id: 'adm-super',
      username: 'super_admin',
      name: 'Super Admin',
      phone: '+998900000000',
      role: 'super_admin',
      status: 'Faol',
      is_active: true,
      permissions: ['*'],
    };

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
      console.error('Failed to restore original DB snapshot in test teardown:', err);
    }
  });

  test('20a. Clean day baseline: KPIs are exact 0 when zero realized sales exist', () => {
    const posDash = db.getPosDashboardReport();
    const analytics = computeComprehensiveAnalytics('today');

    assert.equal(posDash.totals.realizedRevenue, 0);
    assert.equal(posDash.totals.totalTransactions, 0);
    assert.equal(posDash.totals.averageCheck, 0);
    assert.equal(analytics.kpis.grossRevenue, 0);
    assert.equal(analytics.kpis.totalOrders, 0);
    assert.equal(analytics.kpis.averageCheck, 0);
  });

  test('1 & 14a. Open shift -> Offline POS sale deducts stock, logs InventoryMovement, and updates shift cash drawer', () => {
    const shift = db.openPosShift({
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      registerId: 'KASSA-01',
      openingCash: 500000,
    });
    assert.equal(shift.status, 'OPEN');
    assert.equal(shift.expected_cash, 500000);

    const stockBefore = db.getProductById(prodPiece.id)!.stock_quantity!;
    const saleRes = db.addOfflineSale({
      idempotencyKey: 'idem-test-1',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: prodPiece.id,
          productName: prodPiece.name_uz!,
          quantity: 2,
          price: 25000,
          total: 50000,
          unit: 'dona',
        },
      ],
      totalAmount: 50000,
      paymentMethod: 'CASH',
    });

    assert.equal(saleRes.success, true);
    assert.ok(saleRes.sale);
    assert.equal(saleRes.sale!.netPaidAmount, 50000);

    const stockAfter = db.getProductById(prodPiece.id)!.stock_quantity!;
    assert.equal(stockAfter, stockBefore - 2);

    const movements = db.getInventoryMovements(prodPiece.id);
    assert.ok(movements.some((m) => m.type === 'SALE' && m.quantity === -2 && m.reference_id === saleRes.sale!.receiptNumber));

    const updatedShift = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    assert.equal(updatedShift.cash_sales, 50000);
    assert.equal(updatedShift.offline_sales_total, 50000);
    assert.equal(updatedShift.expected_cash, 550000);
  });

  test('2. Barcode lookup resolves exact product and records CARD sale without inflating physical cash drawer', () => {
    const found = db.getProductByBarcode('4780009998887');
    assert.ok(found);
    assert.equal(found!.id, prodBarcode.id);

    const shiftBefore = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    const expectedCashBefore = shiftBefore.expected_cash;

    const res = db.addOfflineSale({
      idempotencyKey: 'idem-barcode-2',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: found!.id,
          productName: found!.name_uz!,
          quantity: 3,
          price: found!.price,
          total: 60000,
          unit: 'dona',
        },
      ],
      totalAmount: 60000,
      paymentMethod: 'CARD',
    });

    assert.equal(res.success, true);
    assert.equal(db.getProductById(prodBarcode.id)!.stock_quantity, 27);
    const shiftAfter = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    assert.equal(shiftAfter.card_sales, 60000);
    assert.equal(shiftAfter.expected_cash, expectedCashBefore); // CARD does not add to cash drawer
  });

  test('3. Weighted kg fractional sale (0.35 kg) calculates rounded total and deducts exact fraction', () => {
    const stockBefore = db.getProductById(prodWeighted.id)!.stock_quantity!;
    const total = Math.round(0.35 * 80000); // 28,000 UZS

    const res = db.addOfflineSale({
      idempotencyKey: 'idem-kg-3',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: prodWeighted.id,
          productName: prodWeighted.name_uz!,
          quantity: 0.35,
          price: 80000,
          total,
          unit: 'kg',
        },
      ],
      totalAmount: total,
      paymentMethod: 'CASH',
    });

    assert.equal(res.success, true);
    assert.equal(db.getProductById(prodWeighted.id)!.stock_quantity, Number((stockBefore - 0.35).toFixed(3)));
  });

  test('4 & 5. Split payment accuracy & strict oversell prevention', () => {
    // Attempt overselling prodLowStock (stock is 2, request 5) -> must block
    const oversell = db.addOfflineSale({
      idempotencyKey: 'idem-oversell-block',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: prodLowStock.id,
          productName: prodLowStock.name_uz!,
          quantity: 5,
          price: 15000,
          total: 75000,
        },
      ],
      totalAmount: 75000,
      paymentMethod: 'CASH',
    });
    assert.equal(oversell.success, false);
    assert.equal(db.getProductById(prodLowStock.id)!.stock_quantity, 2);

    const shiftBefore = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    const cashBefore = shiftBefore.cash_sales;
    const cardBefore = shiftBefore.card_sales;
    const clickBefore = shiftBefore.click_sales;
    const drawerBefore = shiftBefore.expected_cash;

    const splitRes = db.addOfflineSale({
      idempotencyKey: 'idem-split-5',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: prodPiece.id,
          productName: prodPiece.name_uz!,
          quantity: 4,
          price: 25000,
          total: 100000,
        },
      ],
      totalAmount: 100000,
      paymentMethod: 'SPLIT',
      splitDetails: {
        cashAmount: 40000,
        cardAmount: 35000,
        electronicAmount: 25000,
      },
    });

    assert.equal(splitRes.success, true);
    const shiftAfter = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    assert.equal(shiftAfter.cash_sales, cashBefore + 40000);
    assert.equal(shiftAfter.card_sales, cardBefore + 35000);
    assert.equal(shiftAfter.click_sales, clickBefore + 25000);
    assert.equal(shiftAfter.expected_cash, drawerBefore + 40000);
  });

  test('18. Duplicate transaction prevention via idempotencyKey', () => {
    const stockBefore = db.getProductById(prodPiece.id)!.stock_quantity!;
    const shiftSalesBefore = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!.total_sales;

    const first = db.addOfflineSale({
      idempotencyKey: 'idem-unique-18',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [{ productId: prodPiece.id, productName: prodPiece.name_uz!, quantity: 1, price: 25000, total: 25000 }],
      totalAmount: 25000,
      paymentMethod: 'CASH',
    });
    assert.equal(first.success, true);
    assert.equal(first.deduplicated, undefined);

    const replay = db.addOfflineSale({
      idempotencyKey: 'idem-unique-18',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [{ productId: prodPiece.id, productName: prodPiece.name_uz!, quantity: 1, price: 25000, total: 25000 }],
      totalAmount: 25000,
      paymentMethod: 'CASH',
    });
    assert.equal(replay.success, true);
    assert.equal(replay.deduplicated, true);
    assert.equal(replay.sale!.id, first.sale!.id);
    assert.equal(db.getProductById(prodPiece.id)!.stock_quantity, stockBefore - 1);
    assert.equal(db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!.total_sales, shiftSalesBefore + 25000);
  });

  test('6, 7 & 8. Online order creation, POS workflow (NEW->ACCEPTED->PREPARING->READY->DELIVERED) & 409 anti-concurrency guard', () => {
    const lowBefore = db.getProductById(prodLowStock.id)!.stock_quantity!;
    const created = db.insertOrder(
      {
        customer_id: customerAId,
        delivery_method: 'pickup',
        delivery_fee: 0,
        subtotal: 30000,
        total: 30000,
        payment_method: 'click',
        payment_status: 'PENDING',
        branch_name: 'Bosh do‘kon (Chirchiq)',
        status: 'Yangi',
      } as any,
      [{ productId: prodLowStock.id, quantity: 2 }]
    );

    const ord = created.order;
    assert.equal(ord.payment_status, 'PENDING');
    assert.equal(ord.stock_deducted, true);
    assert.equal(db.getProductById(prodLowStock.id)!.stock_quantity, lowBefore - 2);

    // Concurrency test: Cashier 1 accepts first; Cashier 2 attempts to accept same NEW order -> conflict: true
    const acc1 = db.acceptOrderByCashier(
      ord.id,
      { id: cashierUser.id, name: cashierUser.name, branch: 'Bosh do‘kon (Chirchiq)', role: 'cashier' },
      'Yangi'
    );
    assert.equal(acc1.success, true);
    assert.equal(acc1.order!.accepted_by_user_id, cashierUser.id);

    const acc2 = db.acceptOrderByCashier(
      ord.id,
      { id: cashierUser2.id, name: cashierUser2.name, branch: 'Bosh do‘kon (Chirchiq)', role: 'cashier' },
      'Yangi'
    );
    assert.equal(acc2.success, false);
    assert.equal(acc2.conflict, true);

    // Prepare -> Ready -> Deliver
    const prep = db.prepareOrderByCashier(ord.id, { id: cashierUser.id, name: cashierUser.name, role: 'cashier' }, { [prodLowStock.id]: true }, 'Qabul qilindi');
    assert.equal(prep.success, true);
    assert.equal(prep.order!.status, 'Tayyorlanmoqda');

    const ready = db.readyOrderByCashier(ord.id, { id: cashierUser.id, name: cashierUser.name, role: 'cashier' }, 'Yig‘ildi', 'Tayyorlanmoqda');
    assert.equal(ready.success, true);
    assert.equal(ready.order!.status, 'Tayyor');

    // Before payment confirmation, order is STILL unpaid -> check unpaidPendingAmount & exclude from realized revenue
    const dashUnpaid = db.getPosDashboardReport();
    assert.equal(dashUnpaid.online.realizedRevenue, 0);
    assert.ok(dashUnpaid.online.unpaidPendingAmount >= 30000);

    // Deliver
    const deliv = db.deliverOrderByCashier(ord.id, { id: cashierUser.id, name: cashierUser.name, role: 'cashier' }, 'Tayyor');
    assert.equal(deliv.success, true);
    assert.equal(deliv.order!.status, 'Yetkazildi');
  });

  test('9, 11 & 14b. Confirm online payment once -> double payment blocked (ALREADY_PAID); prepaid CLICK never inflates expected_cash', () => {
    const orders = db.getOrders();
    const clickOrder = orders.find((o) => o.payment_method === 'click' && o.total === 30000)!;
    assert.ok(clickOrder);

    const shiftBefore = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    const expectedCashBefore = shiftBefore.expected_cash;
    const clickSalesBefore = shiftBefore.click_sales;
    const onlineTotalBefore = shiftBefore.online_sales_total || 0;

    // 1st payment confirmation (CLICK)
    const pay1 = db.confirmOrderPaymentByPos(clickOrder.id, {
      method: 'CLICK',
      amount: 30000,
      actor: { id: cashierUser.id, name: cashierUser.name, role: 'cashier' },
      branch: 'Bosh do‘kon (Chirchiq)',
    });
    assert.equal(pay1.success, true);
    assert.equal(pay1.order!.payment_status, 'PAID');
    assert.ok(pay1.payment);

    // 2nd payment confirmation -> MUST be blocked with ALREADY_PAID
    const pay2 = db.confirmOrderPaymentByPos(clickOrder.id, {
      method: 'CASH',
      amount: 30000,
      actor: { id: cashierUser.id, name: cashierUser.name, role: 'cashier' },
      branch: 'Bosh do‘kon (Chirchiq)',
    });
    assert.equal(pay2.success, false);
    assert.equal(pay2.code, 'ALREADY_PAID');

    const shiftAfter = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    // Prepaid CLICK must NOT enter physical expected_cash drawer!
    assert.equal(shiftAfter.expected_cash, expectedCashBefore);
    assert.equal(shiftAfter.click_sales, clickSalesBefore + 30000);
    assert.equal(shiftAfter.online_sales_total, onlineTotalBefore + 30000);

    // Verify unified sales history & realized revenue inclusion
    const unifiedOnline = db.getUnifiedSalesHistory({ channel: 'ONLINE' });
    assert.ok(
      unifiedOnline.some(
        (u) => u.id === clickOrder.id && u.paymentStatus === 'PAID' && u.netRealizedAmount === 30000
      )
    );

    const dash = db.getPosDashboardReport();
    assert.equal(dash.online.realizedRevenue, 30000);
  });

  test('10. Cancelled online order restores stock idempotently and is excluded from realized revenue', () => {
    const stockBefore = db.getProductById(prodBarcode.id)!.stock_quantity!;
    const res = db.insertOrder(
      {
        customer_id: customerAId,
        delivery_method: 'standard',
        delivery_fee: 0,
        subtotal: 40000,
        total: 40000,
        payment_method: 'cash_on_delivery',
        payment_status: 'PENDING',
        branch_name: 'Bosh do‘kon (Chirchiq)',
        status: 'Yangi',
      } as any,
      [{ productId: prodBarcode.id, quantity: 2 }]
    );

    const ordId = res.order.id;
    assert.equal(db.getProductById(prodBarcode.id)!.stock_quantity, stockBefore - 2);

    const rej = db.rejectOrderByCashier(ordId, { id: cashierUser.id, name: cashierUser.name, role: 'cashier' }, 'Mijoz rad etdi', 'Yangi');
    assert.equal(rej.success, true);
    assert.equal(rej.order!.status, 'Bekor qilindi');
    assert.equal(rej.order!.stock_restored, true);
    assert.equal(db.getProductById(prodBarcode.id)!.stock_quantity, stockBefore);

    // Calling reject/cancel again should NOT double-restore stock
    db.updateOrderStatus(ordId, 'Bekor qilindi', 'Qayta urinish');
    assert.equal(db.getProductById(prodBarcode.id)!.stock_quantity, stockBefore);

    const dash = db.getPosDashboardReport();
    const analytics = computeComprehensiveAnalytics('today');
    assert.equal(dash.online.realizedRevenue, 30000); // Still only the 30k paid Click order
    assert.equal(analytics.kpis.grossRevenue, dash.totals.realizedRevenue);
  });

  test('12 & 13. Partial & Full Returns (SELLABLE vs DAMAGED), cashback reversal/restore, cash drawer & revenue adjustments', () => {
    // Create a fresh sale using 5,000 cashback redeemed + 45,000 cash paid (total 50,000 -> 2x Ahmad Tea)
    const balBeforeSale = db.getCashbackBalance(customerAId);
    const teaStockBeforeSale = db.getProductById(prodPiece.id)!.stock_quantity!;
    const shiftBefore = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    const drawerBeforeSale = shiftBefore.expected_cash;

    const saleRes = db.addOfflineSale({
      idempotencyKey: 'idem-return-target',
      customerId: customerAId,
      cashierId: cashierUser.id,
      cashierName: cashierUser.name,
      branch: 'Bosh do‘kon (Chirchiq)',
      items: [
        {
          productId: prodPiece.id,
          productName: prodPiece.name_uz!,
          quantity: 2,
          price: 25000,
          total: 50000,
        },
      ],
      totalAmount: 50000,
      cashbackRedeemed: 5000,
      paymentMethod: 'CASH',
    });

    assert.equal(saleRes.success, true);
    const sale = saleRes.sale!;
    assert.equal(sale.netPaidAmount, 45000);
    assert.equal(db.getProductById(prodPiece.id)!.stock_quantity, teaStockBeforeSale - 2);
    assert.equal(db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!.expected_cash, drawerBeforeSale + 45000);

    const revBeforeReturn = db.getPosDashboardReport().totals.realizedRevenue;

    // 12. Partial return: 1 unit DAMAGED (must go to damaged_stock + write_offs, NOT sellable stock)
    const damagedBefore = db.getProductById(prodPiece.id)!.damaged_stock || 0;
    const partRet = db.refundOfflineSale(sale.id, {
      reason: 'Qadoq yirtilgan',
      refundedBy: cashierUser.name,
      refundAmount: 22500,
      itemsToRefund: [
        {
          productId: prodPiece.id,
          productName: prodPiece.name_uz!,
          quantity: 1,
          unitPrice: 22500,
          condition: 'DAMAGED',
          reason: 'Yaroqsiz',
        },
      ],
    });
    assert.equal(partRet.success, true);
    assert.equal(partRet.sale!.status, 'PARTIALLY_REFUNDED');
    assert.equal(db.getProductById(prodPiece.id)!.stock_quantity, teaStockBeforeSale - 2); // NOT restocked
    assert.equal(db.getProductById(prodPiece.id)!.damaged_stock, damagedBefore + 1);
    assert.ok(db.getWriteOffs().some((w) => w.productId === prodPiece.id && w.quantity === 1));
    assert.equal(db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!.expected_cash, drawerBeforeSale + 45000 - 22500);
    assert.equal(db.getPosDashboardReport().totals.realizedRevenue, revBeforeReturn - 22500);

    // 13. Second return for remaining 1 unit SELLABLE -> sale becomes REFUNDED, stock increases by 1, cashback fully settled
    const fullRet = db.refundOfflineSale(sale.id, {
      reason: 'Mijoz qaytardi',
      refundedBy: cashierUser.name,
      refundAmount: 22500,
      itemsToRefund: [
        {
          productId: prodPiece.id,
          productName: prodPiece.name_uz!,
          quantity: 1,
          unitPrice: 22500,
          condition: 'SELLABLE',
          reason: 'Yaroqli',
        },
      ],
    });
    assert.equal(fullRet.success, true);
    assert.equal(fullRet.sale!.status, 'REFUNDED');
    assert.equal(db.getProductById(prodPiece.id)!.stock_quantity, teaStockBeforeSale - 1);
    assert.equal(db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!.expected_cash, drawerBeforeSale);

    // Verify customer cashback returned to original baseline (both REVERSE_EARNED and RESTORE_SPENT executed!)
    const balAfterFullReturn = db.getCashbackBalance(customerAId);
    assert.equal(balAfterFullReturn, balBeforeSale);

    // Also test Online Order partial refund
    const orders = db.getOrders();
    const clickOrder = orders.find((o) => o.payment_method === 'click' && o.total === 30000)!;
    const lowStockBeforeRet = db.getProductById(prodLowStock.id)!.stock_quantity!;
    const ordRef = db.refundOnlineOrder(clickOrder.id, {
      reason: '1 dona qaytarildi',
      refundedBy: cashierUser.name,
      actorId: cashierUser.id,
      itemsToRefund: [
        {
          productId: prodLowStock.id,
          productName: prodLowStock.name_uz!,
          quantity: 1,
          unitPrice: 15000,
          condition: 'SELLABLE',
          reason: 'Mijoz xohlamadi',
        },
      ],
    });
    assert.equal(ordRef.success, true);
    assert.equal(ordRef.refundAmount, 15000);
    assert.equal(db.getProductById(prodLowStock.id)!.stock_quantity, lowStockBeforeRet + 1);
    assert.equal(db.getPosDashboardReport().online.realizedRevenue, 15000);
  });

  test('14c. Shift Cash In / Cash Out & Close Shift with Z-report and discrepancy calculation', () => {
    const activeShift = db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)')!;
    const beforeDrawer = activeShift.expected_cash;

    const cashIn = db.addPosCashMovement(activeShift.id, {
      type: 'CASH_IN',
      amount: 100000,
      reason: 'Mayda pul kiritildi',
      performedBy: cashierUser.name,
    });
    assert.equal(cashIn.success, true);
    assert.equal(cashIn.shift!.expected_cash, beforeDrawer + 100000);

    const cashOut = db.addPosCashMovement(activeShift.id, {
      type: 'CASH_OUT',
      amount: 30000,
      reason: 'Inkassatsiya',
      performedBy: cashierUser.name,
    });
    assert.equal(cashOut.success, true);
    assert.equal(cashOut.shift!.expected_cash, beforeDrawer + 70000);

    const expectedClose = cashOut.shift!.expected_cash;
    const closed = db.closePosShift(activeShift.id, expectedClose - 5000, 'Mayda pul farqi', 'Test smena yopildi');
    assert.equal(closed.success, true);
    assert.equal(closed.shift!.status, 'CLOSED');
    assert.equal(closed.shift!.discrepancy, -5000);
    assert.ok(closed.shift!.z_report_number?.startsWith('Z-'));
    assert.equal(db.getActivePosShift(cashierUser.id, 'Bosh do‘kon (Chirchiq)'), null);
  });

  test('15. Unified receipts center returns OFFLINE_SALE, ONLINE_ORDER, and RETURN receipts', () => {
    const allReceipts = db.getPosReceipts();
    const types = new Set(allReceipts.map((r) => r.type));
    assert.ok(types.has('OFFLINE_SALE'));
    assert.ok(types.has('ONLINE_ORDER'));
    assert.ok(types.has('RETURN'));

    const returnOnly = db.getPosReceipts({ type: 'RETURN' });
    assert.ok(returnOnly.length >= 2);
    assert.ok(returnOnly.every((r) => r.type === 'RETURN' && r.receiptNumber.startsWith('RET-')));
  });

  test('16 & 17. RBAC verification: CASHIER allowed on POS, blocked (403) on Admin endpoints; ADMIN allowed on both', async () => {
    assert.equal(isCashierRole(cashierUser.role), true);
    assert.equal(canRoleAccessAdminEngine(cashierUser.role), false);
    assert.equal(isAdminRole(adminUser.role), true);
    assert.equal(canRoleAccessAdminEngine(adminUser.role), true);
    assert.equal(canRoleAccessAdminEngine(superAdminUser.role), true);

    const cashierSess = createAdminSession(cashierUser);
    const adminSess = createAdminSession(adminUser);

    // Mount isolated Express RBAC test router mirroring server.ts requireRole guards
    const app = express();
    app.use(express.json());

    const requireRoleGuard = (...allowed: string[]) => {
      const normAllowed = allowed.map((r) => normalizeRole(r));
      return (req: express.Request, res: express.Response, next: express.NextFunction) => {
        const authHeader = req.headers.authorization;
        const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const auth = validateSessionToken(token);
        if (!auth.valid || !auth.user) {
          res.status(401).json({ success: false, error: 'Unauthorized' });
          return;
        }
        const role = normalizeRole(auth.user.role);
        if (role === 'super_admin' || normAllowed.includes(role)) {
          next();
          return;
        }
        res.status(403).json({ success: false, error: 'Forbidden' });
      };
    };

    app.get('/api/pos/dashboard', requireRoleGuard('super_admin', 'admin', 'cashier'), (_req, res) => {
      res.json({ success: true, dashboard: db.getPosDashboardReport() });
    });
    app.get('/api/pos/audit-logs', requireRoleGuard('super_admin', 'admin'), (_req, res) => {
      res.json({ success: true, logs: db.getAuditLogs(10) });
    });
    app.post('/api/admin/products', requireRoleGuard('super_admin', 'admin'), (_req, res) => {
      res.json({ success: true });
    });

    const srv = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const addr = srv.address() as any;
      const base = `http://127.0.0.1:${addr.port}`;

      // Unauthenticated -> 401
      const unauthRes = await fetch(`${base}/api/pos/dashboard`);
      assert.equal(unauthRes.status, 401);

      // Cashier -> POS 200, Admin Audit Logs 403, Admin Product Create 403
      const cashierPos = await fetch(`${base}/api/pos/dashboard`, {
        headers: { Authorization: `Bearer ${cashierSess.token}` },
      });
      assert.equal(cashierPos.status, 200);

      const cashierAudit = await fetch(`${base}/api/pos/audit-logs`, {
        headers: { Authorization: `Bearer ${cashierSess.token}` },
      });
      assert.equal(cashierAudit.status, 403);

      const cashierProd = await fetch(`${base}/api/admin/products`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cashierSess.token}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(cashierProd.status, 403);

      // Admin -> POS 200, Admin Audit Logs 200, Admin Product Create 200
      const adminPos = await fetch(`${base}/api/pos/dashboard`, {
        headers: { Authorization: `Bearer ${adminSess.token}` },
      });
      assert.equal(adminPos.status, 200);

      const adminAudit = await fetch(`${base}/api/pos/audit-logs`, {
        headers: { Authorization: `Bearer ${adminSess.token}` },
      });
      assert.equal(adminAudit.status, 200);

      const adminProd = await fetch(`${base}/api/admin/products`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminSess.token}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(adminProd.status, 200);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  test('19 & 20b. Cross-module KPI consistency & disk persistence across db.reload()', () => {
    const posDash = db.getPosDashboardReport();
    const analytics = computeComprehensiveAnalytics('today');

    // Cross-module SSoT revenue parity
    assert.equal(posDash.totals.realizedRevenue, analytics.kpis.grossRevenue);
    assert.ok(posDash.totals.realizedRevenue > 0);
    assert.ok(posDash.totals.totalTransactions > 0);

    // Flush to disk and reload fresh from disk
    db.flush();
    const expectedRev = posDash.totals.realizedRevenue;
    const beforeAuditLogs = db.getAuditLogs(200);
    assert.ok(beforeAuditLogs.length > 0);
    const expectedLogIds = new Set(beforeAuditLogs.map((l) => l.id));

    db.reload();
    const reloadedDash = db.getPosDashboardReport();
    assert.equal(reloadedDash.totals.realizedRevenue, expectedRev);
    const afterLogIds = new Set(db.getAuditLogs(500).map((l) => l.id));
    for (const id of expectedLogIds) {
      assert.ok(afterLogIds.has(id), `Expected audit log ${id} to persist across reload`);
    }
    assert.equal(getTashkentDateString(), reloadedDash.businessDate);
  });
});
