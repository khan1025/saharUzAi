/**
 * SAHAR.UZ Complete Test Data Detection, Backup, Cleanup & Real Data Preservation Service
 *
 * Strictly distinguishes:
 *  - CONFIRMED_TEST: explicit test/demo/seed flags, IDs, or verified synthetic test patterns
 *  - AMBIGUOUS_REVIEW: uncertain / mixed signals (NEVER auto-deleted, surfaced for manual review)
 *  - CONFIRMED_REAL: real customer orders, Telegram subscribers, POS sales, cashback, inventory, financials
 */

import fs from 'fs';
import path from 'path';
import { db } from '../services/database';
import { getTashkentClock } from './superAdminNotificationEngine';
import { cloudPersistenceService } from './cloudPersistenceService';

export type CleanupClassification = 'CONFIRMED_TEST' | 'CONFIRMED_REAL' | 'AMBIGUOUS_REVIEW';

export interface ClassifiedRecordPreview {
  id: string;
  collection: string;
  classification: CleanupClassification;
  reason: string;
  summary: string;
  linkedCustomerId?: string;
  linkedOrderId?: string;
}

export interface CleanupPreviewReport {
  generatedAt: string;
  timezone: 'Asia/Tashkent';
  summary: {
    totalOrdersScanned: number;
    confirmedTestOrders: number;
    ambiguousOrders: number;
    confirmedRealOrders: number;
    totalCustomersScanned: number;
    confirmedTestCustomers: number;
    ambiguousCustomers: number;
    confirmedRealCustomers: number;
    confirmedTestCouriers: number;
    confirmedTestOfflineSales: number;
    confirmedTestCashbackLedger: number;
    confirmedTestLoyaltyTransactions: number;
    confirmedTestReviews: number;
    confirmedTestNotifications: number;
    confirmedTestAuditLogs: number;
    confirmedTestAnalyticsEvents: number;
    confirmedTestSupportTickets: number;
  };
  dashboardStatsBefore: DashboardMetricsSnapshot;
  dashboardStatsAfterProjected: DashboardMetricsSnapshot;
  confirmedTest: {
    orders: ClassifiedRecordPreview[];
    customers: ClassifiedRecordPreview[];
    couriers: ClassifiedRecordPreview[];
    offlineSales: ClassifiedRecordPreview[];
    supportTickets: ClassifiedRecordPreview[];
  };
  ambiguousReview: {
    orders: ClassifiedRecordPreview[];
    customers: ClassifiedRecordPreview[];
    couriers: ClassifiedRecordPreview[];
  };
  preservedRealSummary: {
    orderIds: string[];
    telegramIds: string[];
    offlineSalesCount: number;
  };
}

export interface DashboardMetricsSnapshot {
  ordersCount: number;
  activeOrdersCount: number;
  deliveredOrdersCount: number;
  totalOnlineRevenueUzs: number;
  customersCount: number;
  telegramSubscribersCount: number;
  offlineSalesCount: number;
  offlineSalesRevenueUzs: number;
}

export interface CleanupExecutionAudit {
  id: string;
  executedAt: string;
  actor: string;
  backupPath: string;
  rolledBack: boolean;
  deletedCounts: Record<string, number>;
  deletedOrderIds: string[];
  deletedCustomerIds: string[];
  deletedOfflineSaleIds: string[];
  deletedCourierIds: string[];
  preservedAmbiguousOrderIds: string[];
  preservedAmbiguousCustomerIds: string[];
  preservedRealOrdersCount: number;
  preservedRealCustomersCount: number;
  dashboardBefore: DashboardMetricsSnapshot;
  dashboardAfter: DashboardMetricsSnapshot;
  referentialIntegrityOk: boolean;
  danglingReferencesCount: number;
}

const BACKUPS_DIR = path.join(process.cwd(), 'data', 'backups');
const PRIMARY_DB_PATH = path.join(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_DB_PATH = path.join(process.cwd(), 'src', 'data', 'centralDbFallback.json');

// Explicit known seed / synthetic IDs from initial database.ts fixtures
const KNOWN_SEED_ORDER_IDS = new Set(['ord-shr-10001', 'ord-shr-10002']);
const KNOWN_SEED_COURIER_IDS = new Set([
  'courier-ali',
  'courier-vali',
  'courier-hasan',
  'courier-javohir',
  'courier-rustam',
  'courier-sherzod',
]);
const KNOWN_SEED_CUSTOMER_IDS = new Set([
  'cust-demo-1',
  'cust-tg-74829104',
  'cust_unauth_test',
  'cust-test-e2e-suite',
  'cust-test',
  'cust-test-1',
  'test-cust-verification',
  'guest-init',
  'cust-tg-99887766',
  'cust-tg-998877665',
  'cust_999111222',
]);
const KNOWN_SYNTHETIC_TG_IDS = new Set([
  '123456',
  '789012',
  '555555',
  '987654',
  '456789',
  '654321',
  '74829104',
  '99887766',
  '998877665',
  '999111222',
  '9988776655',
]);

// Known E2E order creation burst pattern on 2026-11-19 ("Mijoz A" / "Alisher Karimov" / "Bad Order")
const KNOWN_E2E_BURST_ORDER_IDS = new Set([
  'ord-shr-100004-1795063581363',
  'ord-shr-100005-1795063584330',
  'ord-shr-100006-1795063764000',
  'ord-shr-100007-1795063766937',
]);

function str(v: any): string {
  return v == null ? '' : String(v).trim();
}

function lower(v: any): string {
  return str(v).toLowerCase();
}

function getOrderTotal(o: any): number {
  return Number(o?.totalAmount ?? o?.total_amount ?? o?.total ?? 0) || 0;
}

function getOrderCustomerId(o: any): string {
  return str(o?.customerId || o?.customer_id);
}

function getCustomerTgId(c: any): string {
  return str(c?.telegram_user_id ?? c?.telegramId ?? c?.telegram_id);
}

function writeJsonAtomic(targetPath: string, data: any): void {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${targetPath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(data, null, 2), 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, targetPath);
}

export function createFullDatabaseBackup(label = 'manual'): {
  backupPath: string;
  createdAt: string;
  sizeBytes: number;
} {
  const state = db.exportState();
  const createdAt = new Date().toISOString();
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'backup';
  const stamp = createdAt.replace(/[:.]/g, '-');
  const fileName = `backup-${stamp}-${safeLabel}.json`;
  const backupPath = path.join(BACKUPS_DIR, fileName);
  writeJsonAtomic(backupPath, {
    meta: {
      createdAt,
      label: safeLabel,
      timezone: 'Asia/Tashkent',
      tashkentDate: getTashkentClock().dateYmd,
    },
    state,
  });
  const stats = fs.statSync(backupPath);
  return { backupPath, createdAt, sizeBytes: stats.size };
}

function classifyOrderRecord(order: any, customerById: Map<string, any>): ClassifiedRecordPreview {
  const id = str(order?.id);
  const idLow = id.toLowerCase();
  const orderNum = str(order?.orderNumber || order?.order_number);
  const orderNumLow = orderNum.toLowerCase();
  const custId = getOrderCustomerId(order);
  const cust = custId ? customerById.get(custId) : undefined;
  const custName = str(order?.customerName || order?.customer_name || cust?.full_name || cust?.name);
  const custPhone = str(order?.customerPhone || order?.customer_phone || cust?.phone);
  const addrTgId = str(order?.deliveryAddress?.telegramUserId || order?.deliveryAddress?.telegram_user_id || order?.address?.telegramUserId);
  const summary = `#${orderNum || id} | ${custName || 'Noma’lum'} | ${custPhone || '-'} | ${getOrderTotal(order).toLocaleString()} so‘m (${str(order?.status)})`;

  // 1. Explicit test / fake / demo flags or synthetic IDs
  if (order?.is_test === true || order?.isTest === true || order?.is_demo === true || order?.isDemo === true || order?.is_fake === true || order?.isFake === true) {
    return { id, collection: 'orders', classification: 'CONFIRMED_TEST', reason: 'is_test/is_demo/is_fake flag belgilangan', summary, linkedCustomerId: custId };
  }
  if (idLow.startsWith('test-') || orderNumLow.includes('test')) {
    return { id, collection: 'orders', classification: 'CONFIRMED_TEST', reason: 'Test ID yoki test buyurtma raqami', summary, linkedCustomerId: custId };
  }
  if (
    custId === 'cust-test' ||
    custId === 'cust-test-1' ||
    custId === 'test-cust-verification' ||
    custId === 'cust-test-e2e-suite' ||
    custId === 'cust_unauth_test'
  ) {
    return { id, collection: 'orders', classification: 'CONFIRMED_TEST', reason: `Test customer (${custId}) ga bog‘langan`, summary, linkedCustomerId: custId };
  }
  if (KNOWN_SEED_ORDER_IDS.has(id)) {
    return { id, collection: 'orders', classification: 'CONFIRMED_TEST', reason: 'Dastlabki demo seed buyurtma (INITIAL_ORDERS)', summary, linkedCustomerId: custId };
  }
  if (KNOWN_E2E_BURST_ORDER_IDS.has(id)) {
    return { id, collection: 'orders', classification: 'CONFIRMED_TEST', reason: 'Avtomatlashtirilgan E2E test seriyasi (Mijoz A / Alisher Karimov 2-sekundlik burst)', summary, linkedCustomerId: custId };
  }

  // 2. Ambiguous: linked to cust-1790228242611 ("Test Foydalanuvchi", tg: 123456),
  //    but carries real customer phone/name/TG address (Khumoyunbek, +998943363999, tg 439036246)
  if (cust && (lower(cust.full_name || cust.name).includes('test') || getCustomerTgId(cust) === '123456')) {
    if (custPhone === '+998943363999' || addrTgId === '439036246' || lower(custName).includes('khumoyunbek')) {
      return {
        id,
        collection: 'orders',
        classification: 'AMBIGUOUS_REVIEW',
        reason: 'Test profilga (cust-1790228242611) bog‘langan, lekin haqiqiy mijoz telefoni va Telegram manziliga ega — qo‘lda tekshirish talab etiladi',
        summary,
        linkedCustomerId: custId,
      };
    }
    return {
      id,
      collection: 'orders',
      classification: 'AMBIGUOUS_REVIEW',
      reason: 'Shubhali profilga bog‘langan buyurtma — avtomatik o‘chirilmaydi',
      summary,
      linkedCustomerId: custId,
    };
  }

  // 3. Confirmed Real
  return { id, collection: 'orders', classification: 'CONFIRMED_REAL', reason: 'Haqiqiy mijoz buyurtmasi', summary, linkedCustomerId: custId };
}

function classifyOfflineSaleRecord(sale: any): ClassifiedRecordPreview {
  const id = str(sale?.id);
  const idLow = id.toLowerCase();
  const total = Number(sale?.totalAmount ?? sale?.total ?? 0) || 0;
  const custId = str(sale?.customerId || sale?.customer_id);
  const summary = `${id} | ${total.toLocaleString()} so‘m | ${str(sale?.createdAt || sale?.created_at)}`;

  if (sale?.is_test === true || sale?.isTest === true || sale?.is_demo === true || idLow.startsWith('test-')) {
    return { id, collection: 'offline_sales', classification: 'CONFIRMED_TEST', reason: 'Test POS savdo yozuvi (test-sale-audit-*)', summary, linkedCustomerId: custId };
  }
  return { id, collection: 'offline_sales', classification: 'CONFIRMED_REAL', reason: 'Haqiqiy kassa/POS savdosi', summary, linkedCustomerId: custId };
}

function computeDashboardMetricsFromState(state: any): DashboardMetricsSnapshot {
  const orders = Array.isArray(state.orders) ? state.orders : [];
  const customers = Array.isArray(state.customers) ? state.customers : [];
  const offlineSales = Array.isArray(state.offline_sales) ? state.offline_sales : [];

  const activeStatuses = new Set(['Yangi', 'Qabul qilindi', 'Tayyorlanmoqda', 'Tayyor', 'Kuryer qabul qildi', 'Kuryer do‘konda', 'Yetkazib berilmoqda', 'NEW', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'COURIER_ACCEPTED', 'COURIER_ARRIVED_AT_STORE', 'ON_THE_WAY']);
  const deliveredStatuses = new Set(['Yetkazildi', 'DELIVERED']);

  const telegramIds = new Set<string>();
  for (const c of customers) {
    const tg = getCustomerTgId(c);
    if (tg && !KNOWN_SYNTHETIC_TG_IDS.has(tg)) {
      telegramIds.add(tg);
    }
  }

  return {
    ordersCount: orders.length,
    activeOrdersCount: orders.filter((o: any) => activeStatuses.has(str(o?.status))).length,
    deliveredOrdersCount: orders.filter((o: any) => deliveredStatuses.has(str(o?.status))).length,
    totalOnlineRevenueUzs: orders
      .filter((o: any) => !['Bekor qilindi', 'Rad etildi', 'Qaytarildi', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(str(o?.status)))
      .reduce((acc: number, o: any) => acc + getOrderTotal(o), 0),
    customersCount: customers.length,
    telegramSubscribersCount: telegramIds.size,
    offlineSalesCount: offlineSales.length,
    offlineSalesRevenueUzs: offlineSales.reduce((acc: number, s: any) => acc + (Number(s?.totalAmount ?? s?.total ?? 0) || 0), 0),
  };
}

export function analyzeTestData(customState?: any): {
  preview: CleanupPreviewReport;
  testOrderIds: Set<string>;
  testOfflineSaleIds: Set<string>;
  testCustomerIds: Set<string>;
  testCourierIds: Set<string>;
  testSupportTicketIds: Set<string>;
  realCustomerIdsWithRealActivity: Set<string>;
  ambiguousCustomerIds: Set<string>;
} {
  const state = customState || db.exportState();
  const orders = Array.isArray(state.orders) ? state.orders : [];
  const customers = Array.isArray(state.customers) ? state.customers : [];
  const couriers = Array.isArray(state.couriers) ? state.couriers : [];
  const offlineSales = Array.isArray(state.offline_sales) ? state.offline_sales : [];
  const cashbackLedger = Array.isArray(state.cashback_ledger) ? state.cashback_ledger : [];
  const loyaltyTx = Array.isArray(state.loyalty_transactions) ? state.loyalty_transactions : [];
  const reviews = Array.isArray(state.product_reviews) ? state.product_reviews : [];
  const notificationHistory = Array.isArray(state.notification_history) ? state.notification_history : [];
  const appNotifications = Array.isArray(state.app_notifications) ? state.app_notifications : [];
  const auditLogs = Array.isArray(state.audit_logs) ? state.audit_logs : [];
  const analyticsEvents = Array.isArray(state.analytics_events) ? state.analytics_events : [];
  const supportTickets = Array.isArray(state.support_tickets) ? state.support_tickets : [];

  const customerById = new Map<string, any>();
  for (const c of customers) {
    if (c?.id) customerById.set(str(c.id), c);
  }

  const orderPreviews: ClassifiedRecordPreview[] = orders.map((o: any) => classifyOrderRecord(o, customerById));
  const testOrderIds = new Set<string>(orderPreviews.filter((p) => p.classification === 'CONFIRMED_TEST').map((p) => p.id));
  const ambiguousOrderIds = new Set<string>(orderPreviews.filter((p) => p.classification === 'AMBIGUOUS_REVIEW').map((p) => p.id));
  const realOrderIds = new Set<string>(orderPreviews.filter((p) => p.classification === 'CONFIRMED_REAL').map((p) => p.id));

  const offlineSalePreviews: ClassifiedRecordPreview[] = offlineSales.map((s: any) => classifyOfflineSaleRecord(s));
  const testOfflineSaleIds = new Set<string>(offlineSalePreviews.filter((p) => p.classification === 'CONFIRMED_TEST').map((p) => p.id));

  // Protect customers who have ANY real order, ambiguous order, real offline sale, or real cashback
  const realCustomerIdsWithRealActivity = new Set<string>();
  const ambiguousCustomerIds = new Set<string>();
  for (const p of orderPreviews) {
    if (!p.linkedCustomerId) continue;
    if (p.classification === 'CONFIRMED_REAL') realCustomerIdsWithRealActivity.add(p.linkedCustomerId);
    if (p.classification === 'AMBIGUOUS_REVIEW') ambiguousCustomerIds.add(p.linkedCustomerId);
  }
  for (const s of offlineSales) {
    const cid = str(s?.customerId || s?.customer_id);
    if (cid && !testOfflineSaleIds.has(str(s?.id))) {
      realCustomerIdsWithRealActivity.add(cid);
    }
  }
  for (const cb of cashbackLedger) {
    const cid = str(cb?.customerId || cb?.customer_id);
    const oid = str(cb?.orderId || cb?.order_id);
    if (cid && !KNOWN_SEED_CUSTOMER_IDS.has(cid) && !testOrderIds.has(oid) && !testOfflineSaleIds.has(oid)) {
      realCustomerIdsWithRealActivity.add(cid);
    }
  }

  // Classify customers
  const customerPreviews: ClassifiedRecordPreview[] = [];
  for (const c of customers) {
    const id = str(c?.id);
    const tgId = getCustomerTgId(c);
    const name = str(c?.full_name || c?.name);
    const phone = str(c?.phone);
    const summary = `${id} | ${name || 'Noma’lum'} | ${phone || '-'} | tg:${tgId || '-'}`;

    if (realCustomerIdsWithRealActivity.has(id) || id === 'cust-guest-anonymous') {
      customerPreviews.push({ id, collection: 'customers', classification: 'CONFIRMED_REAL', reason: 'Haqiqiy buyurtma yoki kassa operatsiyasiga bog‘langan', summary });
      continue;
    }

    if (ambiguousCustomerIds.has(id)) {
      customerPreviews.push({ id, collection: 'customers', classification: 'AMBIGUOUS_REVIEW', reason: 'Noaniq buyurtmalarga bog‘langan — qo‘lda tekshirish talab etiladi', summary });
      continue;
    }

    if (c?.is_test === true || c?.isTest === true || c?.is_demo === true || c?.is_fake === true || KNOWN_SEED_CUSTOMER_IDS.has(id) || (tgId && KNOWN_SYNTHETIC_TG_IDS.has(tgId))) {
      customerPreviews.push({ id, collection: 'customers', classification: 'CONFIRMED_TEST', reason: 'Seed/test customer yoki sun’iy Telegram ID', summary });
      continue;
    }

    // Synthetic E2E customer created specifically with test orders
    if (id.startsWith('cust-web-') && (lower(name) === 'bad order' || lower(name) === 'mijoz a' || lower(name) === 'alisher karimov')) {
      customerPreviews.push({ id, collection: 'customers', classification: 'CONFIRMED_TEST', reason: 'E2E test buyurtmasi bilan yaratilgan profil', summary });
      continue;
    }

    // Empty ephemeral guest web session shells with zero orders, zero phone, zero TG ID
    if (id.startsWith('cust-web-') && !tgId && !phone && (lower(name) === 'mehmon foydalanuvchi' || !name)) {
      customerPreviews.push({ id, collection: 'customers', classification: 'CONFIRMED_TEST', reason: 'Buyurtmasiz va kontaktsiz bo‘sh mehmon sessiyasi (cust-web-*)', summary });
      continue;
    }

    // Real Telegram registered users or customers with phone numbers
    if (tgId || phone) {
      customerPreviews.push({ id, collection: 'customers', classification: 'CONFIRMED_REAL', reason: 'Ro‘yxatdan o‘tgan haqiqiy mijoz/Telegram foydalanuvchi', summary });
      continue;
    }

    customerPreviews.push({ id, collection: 'customers', classification: 'AMBIGUOUS_REVIEW', reason: 'Ma’lumotlari noaniq — qo‘lda tekshirishga qoldirildi', summary });
  }

  const testCustomerIds = new Set(customerPreviews.filter((p) => p.classification === 'CONFIRMED_TEST').map((p) => p.id));

  // Classify couriers
  const realOrderCourierIds = new Set(
    orders
      .filter((o: any) => !testOrderIds.has(str(o?.id)))
      .map((o: any) => str(o?.courierId || o?.courier_id))
      .filter(Boolean)
  );
  const courierPreviews: ClassifiedRecordPreview[] = [];
  for (const cr of couriers) {
    const id = str(cr?.id);
    const tg = str(cr?.telegramId ?? cr?.telegram_user_id);
    const name = str(cr?.fullName || cr?.name);
    const summary = `${id} | ${name || '-'} | tg:${tg || '-'}`;
    if (realOrderCourierIds.has(id)) {
      courierPreviews.push({ id, collection: 'couriers', classification: 'CONFIRMED_REAL', reason: 'Haqiqiy yoki noaniq buyurtmaga biriktirilgan kuryer', summary });
    } else if (KNOWN_SEED_COURIER_IDS.has(id) || (tg && KNOWN_SYNTHETIC_TG_IDS.has(tg))) {
      courierPreviews.push({ id, collection: 'couriers', classification: 'CONFIRMED_TEST', reason: 'Dastlabki demo seed kuryer', summary });
    } else {
      courierPreviews.push({ id, collection: 'couriers', classification: 'CONFIRMED_REAL', reason: 'Haqiqiy/tizim kuryeri', summary });
    }
  }
  const testCourierIds = new Set(courierPreviews.filter((p) => p.classification === 'CONFIRMED_TEST').map((p) => p.id));

  // Support tickets (demo tick-1 / tick-2 with no customerId and seeded phrasing)
  const ticketPreviews: ClassifiedRecordPreview[] = [];
  for (const t of supportTickets) {
    const id = str(t?.id);
    const cid = str(t?.customerId || t?.customer_id);
    if ((id === 'tick-1' || id === 'tick-2') && (!cid || KNOWN_SEED_CUSTOMER_IDS.has(cid))) {
      ticketPreviews.push({ id, collection: 'support_tickets', classification: 'CONFIRMED_TEST', reason: 'Dastlabki demo support ticket', summary: `${id} | ${str(t?.subject)}` });
    }
  }
  const testSupportTicketIds = new Set(ticketPreviews.map((p) => p.id));

  const confirmedTestCashback = cashbackLedger.filter((cb: any) => {
    const cid = str(cb?.customerId || cb?.customer_id);
    const oid = str(cb?.orderId || cb?.order_id);
    return testOrderIds.has(oid) || testOfflineSaleIds.has(oid) || (cid !== '' && testCustomerIds.has(cid));
  });
  const confirmedTestLoyalty = loyaltyTx.filter((ltx: any) => {
    const cid = str(ltx?.customer_id);
    const ref = str(ltx?.reference_id);
    return testOrderIds.has(ref) || testOfflineSaleIds.has(ref) || (cid !== '' && testCustomerIds.has(cid));
  });
  const confirmedTestReviews = reviews.filter((r: any) => testOrderIds.has(str(r?.orderId || r?.order_id)));
  const confirmedTestNotificationsCount =
    notificationHistory.filter((n: any) => Boolean(n?.isTest) || testOrderIds.has(str(n?.orderId))).length +
    appNotifications.filter((n: any) => testOrderIds.has(str(n?.data?.orderId)) || testCustomerIds.has(str(n?.customerId))).length;
  const confirmedTestAuditLogsCount = auditLogs.filter((a: any) => {
    const targetId = str(a?.target_id || a?.order_id);
    return testOrderIds.has(targetId) || testOfflineSaleIds.has(targetId);
  }).length;
  const confirmedTestAnalyticsCount = analyticsEvents.filter((e: any) => {
    const uid = str(e?.user_id || e?.customerId);
    const oid = str(e?.metadata?.orderId || e?.orderId);
    return testCustomerIds.has(uid) || testOrderIds.has(oid);
  }).length;

  // Projected dashboard after deleting ONLY CONFIRMED_TEST
  const projectedState = {
    orders: orders.filter((o: any) => !testOrderIds.has(str(o?.id))),
    customers: customers.filter((c: any) => !testCustomerIds.has(str(c?.id))),
    offline_sales: offlineSales.filter((s: any) => !testOfflineSaleIds.has(str(s?.id))),
  };

  const realTelegramIds: string[] = Array.from(
    new Set<string>(
      projectedState.customers
        .map((c: any) => getCustomerTgId(c))
        .filter((tg: string) => tg !== '' && !KNOWN_SYNTHETIC_TG_IDS.has(tg))
    )
  );

  const preview: CleanupPreviewReport = {
    generatedAt: new Date().toISOString(),
    timezone: 'Asia/Tashkent',
    summary: {
      totalOrdersScanned: orders.length,
      confirmedTestOrders: testOrderIds.size,
      ambiguousOrders: ambiguousOrderIds.size,
      confirmedRealOrders: realOrderIds.size,
      totalCustomersScanned: customers.length,
      confirmedTestCustomers: testCustomerIds.size,
      ambiguousCustomers: customerPreviews.filter((p) => p.classification === 'AMBIGUOUS_REVIEW').length,
      confirmedRealCustomers: customerPreviews.filter((p) => p.classification === 'CONFIRMED_REAL').length,
      confirmedTestCouriers: testCourierIds.size,
      confirmedTestOfflineSales: testOfflineSaleIds.size,
      confirmedTestCashbackLedger: confirmedTestCashback.length,
      confirmedTestLoyaltyTransactions: confirmedTestLoyalty.length,
      confirmedTestReviews: confirmedTestReviews.length,
      confirmedTestNotifications: confirmedTestNotificationsCount,
      confirmedTestAuditLogs: confirmedTestAuditLogsCount,
      confirmedTestAnalyticsEvents: confirmedTestAnalyticsCount,
      confirmedTestSupportTickets: testSupportTicketIds.size,
    },
    dashboardStatsBefore: computeDashboardMetricsFromState(state),
    dashboardStatsAfterProjected: computeDashboardMetricsFromState(projectedState),
    confirmedTest: {
      orders: orderPreviews.filter((p) => p.classification === 'CONFIRMED_TEST'),
      customers: customerPreviews.filter((p) => p.classification === 'CONFIRMED_TEST'),
      couriers: courierPreviews.filter((p) => p.classification === 'CONFIRMED_TEST'),
      offlineSales: offlineSalePreviews.filter((p) => p.classification === 'CONFIRMED_TEST'),
      supportTickets: ticketPreviews,
    },
    ambiguousReview: {
      orders: orderPreviews.filter((p) => p.classification === 'AMBIGUOUS_REVIEW'),
      customers: customerPreviews.filter((p) => p.classification === 'AMBIGUOUS_REVIEW'),
      couriers: courierPreviews.filter((p) => p.classification === 'AMBIGUOUS_REVIEW'),
    },
    preservedRealSummary: {
      orderIds: Array.from(realOrderIds),
      telegramIds: realTelegramIds,
      offlineSalesCount: projectedState.offline_sales.length,
    },
  };

  return {
    preview,
    testOrderIds,
    testOfflineSaleIds,
    testCustomerIds,
    testCourierIds,
    testSupportTicketIds,
    realCustomerIdsWithRealActivity,
    ambiguousCustomerIds,
  };
}

export async function executeConfirmedTestDataCleanup(options?: {
  backupPath?: string;
  actor?: string;
}): Promise<CleanupExecutionAudit> {
  const actor = options?.actor || 'Super Admin';
  const backupInfo = options?.backupPath
    ? { backupPath: options.backupPath }
    : createFullDatabaseBackup('pre-cleanup');

  const analysis = analyzeTestData();
  const {
    preview,
    testOrderIds,
    testOfflineSaleIds,
    testCustomerIds,
    testCourierIds,
    testSupportTicketIds,
  } = analysis;

  const deletedCounts: Record<string, number> = {};

  const txResult = db.transaction(() => {
    const state = db.exportState();

    const filterCount = <T>(key: string, arr: T[] | undefined, keepFn: (item: T) => boolean): T[] => {
      const list = Array.isArray(arr) ? arr : [];
      const next = list.filter(keepFn);
      deletedCounts[key] = list.length - next.length;
      return next;
    };

    state.orders = filterCount('orders', state.orders, (o: any) => !testOrderIds.has(str(o?.id)));
    state.order_items = filterCount('order_items', state.order_items, (it: any) => !testOrderIds.has(str(it?.order_id || it?.orderId)));
    state.order_status_history = filterCount('order_status_history', state.order_status_history, (h: any) => !testOrderIds.has(str(h?.order_id || h?.orderId)));
    state.order_notifications = filterCount('order_notifications', state.order_notifications, (n: any) => !testOrderIds.has(str(n?.order_id || n?.orderId)));
    state.order_audit_logs = filterCount('order_audit_logs', state.order_audit_logs, (l: any) => !testOrderIds.has(str(l?.order_id || l?.orderId)));
    state.payments = filterCount('payments', state.payments, (p: any) => !testOrderIds.has(str(p?.order_id || p?.orderId)));
    state.courier_assignments = filterCount('courier_assignments', state.courier_assignments, (a: any) => !testOrderIds.has(str(a?.order_id || a?.orderId)) && !testCourierIds.has(str(a?.courier_id || a?.courierId)));
    state.courier_order_offers = filterCount('courier_order_offers', state.courier_order_offers, (a: any) => !testOrderIds.has(str(a?.order_id || a?.orderId)) && !testCourierIds.has(str(a?.courier_id || a?.courierId)));
    state.courier_reject_logs = filterCount('courier_reject_logs', state.courier_reject_logs, (a: any) => !testOrderIds.has(str(a?.order_id || a?.orderId)) && !testCourierIds.has(str(a?.courier_id || a?.courierId)));
    state.courier_locations = filterCount('courier_locations', state.courier_locations, (l: any) => !testCourierIds.has(str(l?.courier_id || l?.courierId)));
    state.couriers = filterCount('couriers', state.couriers, (c: any) => !testCourierIds.has(str(c?.id)));

    state.offline_sales = filterCount('offline_sales', state.offline_sales, (s: any) => !testOfflineSaleIds.has(str(s?.id)));
    state.cashback_ledger = filterCount('cashback_ledger', state.cashback_ledger, (cb: any) => {
      const cid = str(cb?.customerId || cb?.customer_id);
      const oid = str(cb?.orderId || cb?.order_id);
      return !testOrderIds.has(oid) && !testOfflineSaleIds.has(oid) && !(cid !== '' && testCustomerIds.has(cid));
    });
    state.loyalty_transactions = filterCount('loyalty_transactions', state.loyalty_transactions, (ltx: any) => {
      const cid = str(ltx?.customer_id);
      const ref = str(ltx?.reference_id);
      return !testOrderIds.has(ref) && !testOfflineSaleIds.has(ref) && !(cid !== '' && testCustomerIds.has(cid));
    });
    state.customer_loyalty_accounts = filterCount('customer_loyalty_accounts', state.customer_loyalty_accounts, (cla: any) => !testCustomerIds.has(str(cla?.customer_id)));

    // Only remove accounting/cash transactions directly tied to deleted test orders or test offline sales
    state.accounting_transactions = filterCount('accounting_transactions', state.accounting_transactions, (tx: any) => {
      const ref = str(tx?.reference_id);
      return !testOrderIds.has(ref) && !testOfflineSaleIds.has(ref);
    });
    state.cash_transactions = filterCount('cash_transactions', state.cash_transactions, (tx: any) => {
      const ref = str(tx?.reference_id || tx?.order_id);
      return !testOrderIds.has(ref) && !testOfflineSaleIds.has(ref);
    });

    state.customers = filterCount('customers', state.customers, (c: any) => !testCustomerIds.has(str(c?.id)));
    state.delivery_addresses = filterCount('delivery_addresses', state.delivery_addresses, (a: any) => !testCustomerIds.has(str(a?.customerId || a?.customer_id)));
    state.carts = filterCount('carts', state.carts, (c: any) => !testCustomerIds.has(str(c?.customerId || c?.customer_id)));
    state.cart_items = filterCount('cart_items', state.cart_items, (c: any) => !testCustomerIds.has(str(c?.customerId || c?.customer_id)));
    state.favorites = filterCount('favorites', state.favorites, (f: any) => !testCustomerIds.has(str(f?.customerId || f?.customer_id)));
    state.customer_promo_code_usages = filterCount('customer_promo_code_usages', state.customer_promo_code_usages, (u: any) => !testCustomerIds.has(str(u?.customerId || u?.customer_id)) && !testOrderIds.has(str(u?.orderId || u?.order_id)));
    state.customer_saved_promos = filterCount('customer_saved_promos', state.customer_saved_promos, (p: any) => !testCustomerIds.has(str(p?.customerId || p?.customer_id)));
    state.bonuses = filterCount('bonuses', state.bonuses, (b: any) => !testCustomerIds.has(str(b?.customerId || b?.customer_id)));
    state.bonus_transactions = filterCount('bonus_transactions', state.bonus_transactions, (b: any) => !testCustomerIds.has(str(b?.customerId || b?.customer_id)) && !testOrderIds.has(str(b?.orderId || b?.order_id)));
    state.product_reviews = filterCount('product_reviews', state.product_reviews, (r: any) => !testOrderIds.has(str(r?.orderId || r?.order_id)));
    state.support_tickets = filterCount('support_tickets', state.support_tickets, (t: any) => !testSupportTicketIds.has(str(t?.id)) && !testCustomerIds.has(str(t?.customerId || t?.customer_id)));

    state.notification_history = filterCount('notification_history', state.notification_history, (n: any) => !n?.isTest && !testOrderIds.has(str(n?.orderId)));
    state.app_notifications = filterCount('app_notifications', state.app_notifications, (n: any) => {
      const oid = str(n?.data?.orderId);
      const cid = str(n?.customerId);
      return !testOrderIds.has(oid) && !(cid !== '' && cid !== 'admin' && testCustomerIds.has(cid));
    });
    state.audit_logs = filterCount('audit_logs', state.audit_logs, (a: any) => {
      const tid = str(a?.target_id || a?.order_id);
      return !testOrderIds.has(tid) && !testOfflineSaleIds.has(tid);
    });
    state.analytics_events = filterCount('analytics_events', state.analytics_events, (e: any) => {
      const uid = str(e?.user_id || e?.customerId);
      const oid = str(e?.metadata?.orderId || e?.orderId);
      return !testCustomerIds.has(uid) && !testOrderIds.has(oid);
    });

    // Clear order_delay_monitor_state for deleted orders
    if (state.order_delay_monitor_state && typeof state.order_delay_monitor_state === 'object') {
      let clearedDelay = 0;
      for (const oid of Object.keys(state.order_delay_monitor_state)) {
        if (testOrderIds.has(oid)) {
          delete state.order_delay_monitor_state[oid];
          clearedDelay++;
        }
      }
      deletedCounts.order_delay_monitor_state = clearedDelay;
    }

    // Recalculate real customer order statistics (total_orders, total_spent) from surviving real orders + offline sales
    const orderStatsByCust = new Map<string, { count: number; spent: number }>();
    for (const o of state.orders || []) {
      const cid = getOrderCustomerId(o);
      if (!cid) continue;
      const cur = orderStatsByCust.get(cid) || { count: 0, spent: 0 };
      const cancelled = ['Bekor qilindi', 'Rad etildi', 'Qaytarildi', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(str(o?.status));
      cur.count += 1;
      if (!cancelled) cur.spent += getOrderTotal(o);
      orderStatsByCust.set(cid, cur);
    }
    for (const s of (state.offline_sales || []) as any[]) {
      const cid = str(s?.customerId || s?.customer_id);
      if (!cid || cid === 'cust-guest-anonymous') continue;
      const cur = orderStatsByCust.get(cid) || { count: 0, spent: 0 };
      cur.count += 1;
      cur.spent += Number(s?.totalAmount ?? s?.total ?? 0) || 0;
      orderStatsByCust.set(cid, cur);
    }
    for (const c of state.customers || []) {
      const cid = str(c?.id);
      const st = orderStatsByCust.get(cid) || { count: 0, spent: 0 };
      (c as any).total_orders = st.count;
      (c as any).total_spent = st.spent;
    }

    // Verify referential integrity among surviving records
    const remainingOrderIds = new Set((state.orders || []).map((o: any) => str(o?.id)));
    const remainingCustomerIds = new Set((state.customers || []).map((c: any) => str(c?.id)));
    let dangling = 0;
    for (const o of state.orders || []) {
      const cid = getOrderCustomerId(o);
      if (cid && !remainingCustomerIds.has(cid)) dangling++;
    }
    for (const oi of state.order_items || []) {
      const oid = str((oi as any)?.order_id || (oi as any)?.orderId);
      if (oid && !remainingOrderIds.has(oid)) dangling++;
    }

    db.applySanitizedState(state);

    // Sync primary disk DB & centralDbFallback.json atomically so test data cannot resurrect
    const finalState = db.exportState();
    writeJsonAtomic(PRIMARY_DB_PATH, finalState);
    writeJsonAtomic(FALLBACK_DB_PATH, finalState);

    return {
      dashboardAfter: computeDashboardMetricsFromState(finalState),
      dangling,
      remainingOrdersCount: (finalState.orders || []).length,
      remainingCustomersCount: (finalState.customers || []).length,
    };
  });

  // Clean up deleted test couriers from cloud if Firestore is connected
  if (cloudPersistenceService.isConnected()) {
    for (const crId of Array.from(testCourierIds)) {
      cloudPersistenceService.deleteCourierFromCloud(crId).catch(() => {});
    }
  }

  const audit: CleanupExecutionAudit = {
    id: `cleanup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    executedAt: new Date().toISOString(),
    actor,
    backupPath: backupInfo.backupPath,
    rolledBack: false,
    deletedCounts,
    deletedOrderIds: Array.from(testOrderIds),
    deletedCustomerIds: Array.from(testCustomerIds),
    deletedOfflineSaleIds: Array.from(testOfflineSaleIds),
    deletedCourierIds: Array.from(testCourierIds),
    preservedAmbiguousOrderIds: preview.ambiguousReview.orders.map((o) => o.id),
    preservedAmbiguousCustomerIds: preview.ambiguousReview.customers.map((c) => c.id),
    preservedRealOrdersCount: preview.summary.confirmedRealOrders,
    preservedRealCustomersCount: preview.summary.confirmedRealCustomers,
    dashboardBefore: preview.dashboardStatsBefore,
    dashboardAfter: txResult.dashboardAfter,
    referentialIntegrityOk: txResult.dangling === 0,
    danglingReferencesCount: txResult.dangling,
  };

  db.recordTestDataCleanupAudit(audit);
  const persisted = db.exportState();
  writeJsonAtomic(PRIMARY_DB_PATH, persisted);
  writeJsonAtomic(FALLBACK_DB_PATH, persisted);

  return audit;
}

export function rollbackTestDataCleanup(backupPath: string): {
  success: boolean;
  restoredFrom: string;
  ordersCount: number;
  customersCount: number;
} {
  const resolved = path.resolve(backupPath);
  const resolvedBackupsDir = path.resolve(BACKUPS_DIR);
  if (!resolved.startsWith(resolvedBackupsDir) || !fs.existsSync(resolved)) {
    throw new Error('Yaroqli backup fayli topilmadi');
  }
  const parsed = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
  const snapshot = parsed?.state || parsed;
  if (!snapshot || !Array.isArray(snapshot.products)) {
    throw new Error('Backup fayli tuzilishi noto‘g‘ri');
  }

  db.transaction(() => {
    db.applySanitizedState(snapshot);
    const state = db.exportState();
    writeJsonAtomic(PRIMARY_DB_PATH, state);
    writeJsonAtomic(FALLBACK_DB_PATH, state);
  });

  const finalState = db.exportState();
  return {
    success: true,
    restoredFrom: resolved,
    ordersCount: (finalState.orders || []).length,
    customersCount: (finalState.customers || []).length,
  };
}
