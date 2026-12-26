/**
 * SAHAR.UZ Enterprise Retail Chain HQ Control Center Engine
 *
 * Strictly grounded in authoritative database records (Asia/Tashkent).
 * - Never fabricates numbers, forecasts, profit margins, or scores.
 * - Prevents online/POS double-counting.
 * - Enforces backend RBAC on every operation (SUPER_ADMIN vs BRANCH_MANAGER vs CASHIER).
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { db } from '../services/database';
import {
  AdminUser,
  Branch,
  BranchRankingConfig,
  BranchTargetRecord,
  HqAiAnalysisResponse,
  HqAiInsightItem,
  HqAlertRuleConfig,
  HqAlertsResponse,
  HqBranchComparisonItem,
  HqBranchComparisonResponse,
  HqBranchRankingItem,
  HqBranchRankingResponse,
  HqBranchTargetProgressItem,
  HqBranchTargetsResponse,
  HqBranchTrendsResponse,
  HqCentralInventoryProductRow,
  HqCentralizedInventoryResponse,
  HqGlobalOverviewResponse,
  HqInventoryTransferSuggestion,
  HqManagementReportResponse,
  HqManagementReportType,
  HqPeriodMeta,
  HqRankingDimensionKey,
  HqRankingDimensionResult,
  HqSmartAlertItem,
  HqTargetMetricProgress,
  HqTrendComparisonMode,
  toCanonicalStatus,
} from '../types';
import { getTashkentDateString, getTashkentPeriodBounds } from '../utils/tashkentDate';
import { buildTabularPdfBytes } from '../utils/simplePdf';
import {
  canUserAccessBranchManagement,
  resolveAuthorizedBranchScope,
  resolveTashkentDateRange,
} from './branchEngine';
import { isSuperAdminRole, normalizeRole } from './adminSecurity';
import { botService } from '../telegram/botService';
import { adminBotService } from '../telegram/adminBotService';

function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function daysBetweenInclusive(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  const sMs = Date.UTC(sy, sm - 1, sd);
  const eMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
}

function listYmdDates(startYmd: string, endYmd: string, maxDays = 90): string[] {
  const count = Math.min(maxDays, daysBetweenInclusive(startYmd, endYmd));
  const start = count < daysBetweenInclusive(startYmd, endYmd) ? shiftYmd(endYmd, -(count - 1)) : startYmd;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(shiftYmd(start, i));
  }
  return out;
}

function getRecordYmd(dateStr?: string | null): string {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return getTashkentDateString(s);
}

function isInYmdRange(dateStr: string | undefined | null, startDate: string, endDate: string): boolean {
  const ymd = getRecordYmd(dateStr);
  return Boolean(ymd && ymd >= startDate && ymd <= endDate);
}

function isTestRecord(rec: any): boolean {
  if (!rec || rec.is_archived || rec.is_test || rec.is_demo || rec.is_fake || rec.isTest) return true;
  const oid = String(rec.id || '').toLowerCase();
  const onum = String(rec.order_number || rec.orderNumber || '').toLowerCase();
  return (
    oid.startsWith('test-') ||
    onum.startsWith('test-') ||
    oid.includes('audit-test') ||
    (typeof rec.customer_note === 'string' && rec.customer_note.toLowerCase().includes('test order'))
  );
}

function computePctDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? null : 0;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export function resolveHqPeriodMeta(
  presetRaw?: string,
  startDateRaw?: string,
  endDateRaw?: string
): HqPeriodMeta {
  const todayDate = getTashkentDateString();
  const presetNorm = String(presetRaw || 'today').toLowerCase().trim();
  const mappedPreset =
    presetNorm === 'this_month' ? 'month' : presetNorm === '7days' ? '7days' : presetNorm;
  const { startDate, endDate, preset } = resolveTashkentDateRange(mappedPreset, startDateRaw, endDateRaw);
  const daysCount = daysBetweenInclusive(startDate, endDate);

  let prevStartDate = shiftYmd(startDate, -daysCount);
  let prevEndDate = shiftYmd(startDate, -1);

  if (preset === 'month' || presetNorm === 'this_month') {
    const bounds = getTashkentPeriodBounds('this_month');
    const pStart = getTashkentDateString(bounds.previousFrom);
    const pMonthEnd = getTashkentDateString(bounds.previousTo);
    const [py, pm] = pStart.split('-').map(Number);
    const maxPrevDay = Number(pMonthEnd.slice(8, 10));
    const curDay = Number(endDate.slice(8, 10));
    const clampedDay = Math.min(curDay, maxPrevDay);
    prevStartDate = pStart;
    prevEndDate = `${py}-${String(pm).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  } else if (preset === 'last_month') {
    const bounds = getTashkentPeriodBounds('last_month');
    prevStartDate = getTashkentDateString(bounds.previousFrom);
    prevEndDate = getTashkentDateString(bounds.previousTo);
  }

  return {
    preset: presetNorm || preset,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    daysCount,
    todayDate,
    timezone: 'Asia/Tashkent',
  };
}

function getAuthorizedBranchesForActor(
  actor: AdminUser | undefined | null,
  requestedBranchIds?: string[],
  includeArchived = false
): {
  allowed: boolean;
  statusCode?: number;
  error?: string;
  isSuperAdmin: boolean;
  allVisibleBranches: Branch[];
  selectedBranches: Branch[];
} {
  const mgmt = canUserAccessBranchManagement(actor);
  if (!mgmt.allowed) {
    return {
      allowed: false,
      statusCode: 403,
      error: mgmt.error,
      isSuperAdmin: false,
      allVisibleBranches: [],
      selectedBranches: [],
    };
  }

  const scope = resolveAuthorizedBranchScope(actor);
  if (!scope.allowed) {
    return {
      allowed: false,
      statusCode: 403,
      error: scope.error,
      isSuperAdmin: false,
      allVisibleBranches: [],
      selectedBranches: [],
    };
  }

  let allBranches = db.getBranches(includeArchived);
  if (!scope.isSuperAdmin && scope.assignedBranchId) {
    allBranches = allBranches.filter((b) => b.id === scope.assignedBranchId);
  }

  if (requestedBranchIds && requestedBranchIds.length > 0) {
    if (!scope.isSuperAdmin) {
      const forbidden = requestedBranchIds.find((id) => id !== scope.assignedBranchId);
      if (forbidden) {
        return {
          allowed: false,
          statusCode: 403,
          error: 'Ruxsat cheklangan (403): boshqa filiallarni taqqoslash uchun Super Admin huquqi zarur',
          isSuperAdmin: false,
          allVisibleBranches: allBranches,
          selectedBranches: allBranches,
        };
      }
    }
    const wantSet = new Set(requestedBranchIds);
    const filtered = allBranches.filter((b) => wantSet.has(b.id) || (b.code && wantSet.has(b.code)));
    return {
      allowed: true,
      isSuperAdmin: scope.isSuperAdmin,
      allVisibleBranches: allBranches,
      selectedBranches: filtered.length > 0 ? filtered : allBranches,
    };
  }

  return {
    allowed: true,
    isSuperAdmin: scope.isSuperAdmin,
    allVisibleBranches: allBranches,
    selectedBranches: allBranches,
  };
}

function getCustomerIdentitiesInPeriod(
  branchId: string | 'ALL',
  startDate: string,
  endDate: string
): {
  activeCustomerIds: Set<string>;
  newCustomerIds: Set<string>;
  returningCustomerIds: Set<string>;
  visitsCount: number;
} {
  const defaultBrId = db.getDefaultBranchId();
  const customers = db.getCustomers();
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const tgToCustId = new Map<string, string>();
  for (const c of customers) {
    if (c.telegram_user_id) tgToCustId.set(String(c.telegram_user_id), c.id);
    if (c.telegramId) tgToCustId.set(String(c.telegramId), c.id);
  }

  const firstPurchaseYmdByCust = new Map<string, string>();
  const periodVisitsByCust = new Map<string, number>();
  let totalPeriodVisits = 0;

  const orders = (db.getOrders() || []).filter((o: any) => {
    if (isTestRecord(o)) return false;
    const c = String(toCanonicalStatus(o.status));
    if (c === 'CANCELLED' || c === 'REJECTED') return false;
    const oBr = o.branch_id || o.branchId || defaultBrId;
    return branchId === 'ALL' || oBr === branchId;
  });

  const orderIds = new Set<string>(orders.map((o: any) => String(o.id)));
  const linkedSaleIds = new Set<string>(orders.map((o: any) => String(o.sale_id || '')).filter(Boolean));

  const posSales = (db.getOfflineSales() || []).filter((s: any) => {
    if (isTestRecord(s)) return false;
    if (s.status === 'CANCELLED' || s.status === 'REFUNDED') return false;
    if (String(s.channel || '').toUpperCase() === 'ONLINE') return false;
    if (s.orderId && orderIds.has(String(s.orderId))) return false;
    if (s.id && linkedSaleIds.has(String(s.id))) return false;
    const sBr = s.branch_id || defaultBrId;
    return branchId === 'ALL' || sBr === branchId;
  });

  const resolveCustomerKey = (rec: any): string | null => {
    const cid = rec.customer_id || rec.customerId || rec.userId || rec.user_id;
    if (cid && customerById.has(String(cid))) return String(cid);
    const tg = rec.telegram_user_id || rec.telegramUserId;
    if (tg && tgToCustId.has(String(tg))) return tgToCustId.get(String(tg))!;
    if (cid) return String(cid);
    const phone = String(rec.customer_phone || rec.customerPhone || '').trim();
    if (phone) return `phone:${phone}`;
    return null;
  };

  for (const o of orders) {
    const key = resolveCustomerKey(o);
    if (!key) continue;
    const ymd = getRecordYmd((o as any).business_date || o.created_at || o.createdAt);
    if (!ymd) continue;
    const prevFirst = firstPurchaseYmdByCust.get(key);
    if (!prevFirst || ymd < prevFirst) firstPurchaseYmdByCust.set(key, ymd);
    if (ymd >= startDate && ymd <= endDate) {
      periodVisitsByCust.set(key, (periodVisitsByCust.get(key) || 0) + 1);
      totalPeriodVisits++;
    }
  }

  for (const s of posSales) {
    const key = resolveCustomerKey(s);
    if (!key) continue;
    const ymd = getRecordYmd(s.business_date || s.device_created_at || s.createdAt || s.created_at);
    if (!ymd) continue;
    const prevFirst = firstPurchaseYmdByCust.get(key);
    if (!prevFirst || ymd < prevFirst) firstPurchaseYmdByCust.set(key, ymd);
    if (ymd >= startDate && ymd <= endDate) {
      periodVisitsByCust.set(key, (periodVisitsByCust.get(key) || 0) + 1);
      totalPeriodVisits++;
    }
  }

  // Also include newly registered customers in period even if 0 purchases
  if (branchId === 'ALL') {
    for (const c of customers) {
      const regYmd = getRecordYmd(c.created_at || c.createdAt);
      if (regYmd && regYmd >= startDate && regYmd <= endDate) {
        if (!firstPurchaseYmdByCust.has(c.id)) {
          firstPurchaseYmdByCust.set(c.id, regYmd);
        }
      }
    }
  }

  const activeCustomerIds = new Set<string>(periodVisitsByCust.keys());
  const newCustomerIds = new Set<string>();
  const returningCustomerIds = new Set<string>();

  for (const key of activeCustomerIds) {
    const first = firstPurchaseYmdByCust.get(key);
    if (first && first >= startDate && first <= endDate) {
      newCustomerIds.add(key);
    } else {
      returningCustomerIds.add(key);
    }
  }
  if (branchId === 'ALL') {
    for (const c of customers) {
      const regYmd = getRecordYmd(c.created_at || c.createdAt);
      if (regYmd && regYmd >= startDate && regYmd <= endDate) {
        newCustomerIds.add(c.id);
      }
    }
  }

  return {
    activeCustomerIds,
    newCustomerIds,
    returningCustomerIds,
    visitsCount: totalPeriodVisits,
  };
}

function computeBranchInventoryMetrics(branchId: string, startDate: string, endDate: string): {
  totalSkus: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  stockCostValue: number;
  stockRetailValue: number;
  stockValueReliable: boolean;
  stockCostCoveragePct: number;
  incomingQty: number;
  incomingValue: number;
  outgoingQty: number;
  adjustmentsCount: number;
  slowMovingCount: number;
} {
  const defaultBrId = db.getDefaultBranchId();
  const invRows = db.getBranchInventory(branchId);
  const products = new Map(db.getProducts(true).map((p) => [p.id, p]));

  let totalQty = 0;
  let qtyWithCost = 0;
  let stockCostValue = 0;
  let stockRetailValue = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const r of invRows) {
    const prod = products.get(r.product_id);
    const qty = Number(r.quantity || 0);
    const reserved = Number(r.reserved_quantity || 0);
    const avail = Number(r.available_quantity ?? Math.max(0, qty - reserved));
    const th = Number(r.low_stock_threshold ?? prod?.low_stock_threshold ?? 10);
    const cost = Number(r.cost_price ?? prod?.cost_price ?? prod?.costPrice ?? 0);
    const sale = Number(r.sale_price && r.sale_price > 0 ? r.sale_price : prod?.price || 0);

    if (r.status !== 'INACTIVE') {
      if (avail <= 0) outOfStockCount++;
      else {
        inStockCount++;
        if (avail <= th) lowStockCount++;
      }
    }

    if (qty > 0) {
      totalQty += qty;
      if (cost > 0) qtyWithCost += qty;
      stockCostValue += qty * cost;
      stockRetailValue += qty * sale;
    }
  }

  const coveragePct = totalQty > 0 ? Math.round((qtyWithCost / totalQty) * 100) : 100;
  const stockValueReliable = totalQty === 0 || coveragePct >= 50;

  // Receiving value
  const receipts = db.getInboundReceipts().filter((r: any) => {
    if (r.status === 'REVERSED' || r.status === 'DRAFT') return false;
    const rBr = r.branch_id || db.resolveBranchRef(r.branch)?.id || defaultBrId;
    if (rBr !== branchId) return false;
    return isInYmdRange(r.arrivalDate || r.createdAt, startDate, endDate);
  });
  const receiptRefs = new Set<string>();
  let incomingValue = 0;
  for (const r of receipts) {
    if (r.id) receiptRefs.add(String(r.id));
    if (r.receiptNumber) receiptRefs.add(String(r.receiptNumber));
    incomingValue += Number(r.totalCostAmount ?? r.totalAmount ?? 0) || 0;
  }

  const allBranchTxs = db.getBranchInventoryTransactions({ branchId, limit: 15000 });
  const invMap = new Map(invRows.map((row) => [row.product_id, row]));

  let incomingQty = 0;
  let outgoingQty = 0;
  let adjustmentsCount = 0;

  for (const tx of allBranchTxs) {
    if (!isInYmdRange(tx.created_at, startDate, endDate)) continue;
    const absQty = Math.abs(Number(tx.quantity) || 0);
    if (['RECEIVING', 'TRANSFER_IN', 'REFUND', 'MIGRATION_SEED'].includes(tx.transaction_type)) {
      incomingQty += absQty;
      if (tx.transaction_type === 'RECEIVING' && (!tx.reference_id || !receiptRefs.has(String(tx.reference_id)))) {
        const p = products.get(tx.product_id);
        const bi = invMap.get(tx.product_id);
        const uc = Number(tx.unit_cost_snapshot ?? bi?.cost_price ?? p?.cost_price ?? p?.costPrice ?? 0);
        incomingValue += absQty * uc;
      }
    } else if (['DEDUCTION', 'POS_SALE', 'TRANSFER_OUT', 'WRITE_OFF'].includes(tx.transaction_type)) {
      outgoingQty += absQty;
    }
    if (tx.transaction_type === 'ADJUSTMENT' || tx.transaction_type === 'WRITE_OFF') {
      adjustmentsCount++;
    }
  }

  // Slow-moving products: positive qty and zero sales in last 30 days
  const thirtyDaysAgo = shiftYmd(getTashkentDateString(), -29);
  const sold30dSet = new Set<string>();
  for (const o of db.getOrders() || []) {
    if (isTestRecord(o) || toCanonicalStatus(o.status) === 'CANCELLED') continue;
    if (((o as any).branch_id || (o as any).branchId || defaultBrId) !== branchId) continue;
    if (!isInYmdRange((o as any).business_date || o.created_at || o.createdAt, thirtyDaysAgo, getTashkentDateString())) continue;
    const items = o.items && o.items.length > 0 ? o.items : db.getOrderItems().filter((it: any) => it.order_id === o.id);
    for (const it of items) {
      const pid = (it as any).product_id || (it as any).productId;
      if (pid) sold30dSet.add(String(pid));
    }
  }
  for (const s of db.getOfflineSales() || []) {
    if (isTestRecord(s) || s.status === 'CANCELLED' || s.status === 'REFUNDED') continue;
    if ((s.branch_id || defaultBrId) !== branchId) continue;
    if (!isInYmdRange(s.business_date || s.device_created_at || s.createdAt || s.created_at, thirtyDaysAgo, getTashkentDateString())) continue;
    for (const it of s.items || []) {
      const pid = (it as any).product_id || (it as any).productId;
      if (pid) sold30dSet.add(String(pid));
    }
  }
  const slowMovingCount = invRows.filter((r) => Number(r.quantity || 0) > 0 && !sold30dSet.has(r.product_id)).length;

  return {
    totalSkus: invRows.length,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    stockCostValue: Math.round(stockCostValue),
    stockRetailValue: Math.round(stockRetailValue),
    stockValueReliable,
    stockCostCoveragePct: coveragePct,
    incomingQty: Number(incomingQty.toFixed(3)),
    incomingValue: Math.round(incomingValue),
    outgoingQty: Number(outgoingQty.toFixed(3)),
    adjustmentsCount,
    slowMovingCount,
  };
}

function getBranchPendingOrdersCount(branchId: string, startDate: string, endDate: string): number {
  const defaultBrId = db.getDefaultBranchId();
  return (db.getOrders() || []).filter((o: any) => {
    if (isTestRecord(o)) return false;
    if ((o.branch_id || o.branchId || defaultBrId) !== branchId) return false;
    if (!isInYmdRange(o.business_date || o.created_at || o.createdAt, startDate, endDate)) return false;
    const c = String(toCanonicalStatus(o.status));
    return c !== 'DELIVERED' && c !== 'COMPLETED' && c !== 'CANCELLED' && c !== 'REFUNDED' && c !== 'REJECTED';
  }).length;
}

function getBranchExpensesCount(branchId: string, startDate: string, endDate: string): number {
  const defaultBrId = db.getDefaultBranchId();
  return (db.getExpenses() || []).filter((e: any) => {
    const eBr = e.branch_id || db.resolveBranchRef(e.branch)?.id || defaultBrId;
    if (eBr !== branchId) return false;
    return isInYmdRange(e.date || e.created_at, startDate, endDate);
  }).length;
}

function isGrossProfitReliable(grossSales: number, cogsCoveragePct: number, cogsTotal: number): boolean {
  if (grossSales === 0) return true;
  return cogsCoveragePct >= 50 && cogsTotal > 0;
}

function isNetProfitReliable(
  grossProfitReliable: boolean,
  branchId: string,
  startDate: string,
  endDate: string,
  grossSales: number
): boolean {
  if (!grossProfitReliable) return false;
  if (grossSales === 0) return true;
  const branchExpCount = getBranchExpensesCount(branchId, startDate, endDate);
  if (branchExpCount > 0) return true;
  // Also allow if system actively uses expenses tracking (any recorded expense in the last 90d)
  const totalExpensesEver = (db.getExpenses() || []).length;
  return totalExpensesEver > 0;
}

// =========================================================================
// 1. HQ GLOBAL CONTROL CENTER OVERVIEW
// =========================================================================

export function buildHqGlobalOverview(
  actor: AdminUser | undefined | null,
  params?: { preset?: string; startDate?: string; endDate?: string }
): { allowed: boolean; statusCode?: number; error?: string; data?: HqGlobalOverviewResponse } {
  const authz = getAuthorizedBranchesForActor(actor, undefined, true);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const period = resolveHqPeriodMeta(params?.preset, params?.startDate, params?.endDate);
  const visibleBranches = authz.allVisibleBranches;
  const activeBranches = visibleBranches.filter((b) => b.status === 'ACTIVE' && b.is_active !== false);
  const closedBranches = visibleBranches.filter((b) => b.status !== 'ACTIVE' || b.is_active === false);

  let totalSales = 0;
  let netSales = 0;
  let totalOrders = 0;
  let posTx = 0;
  let onlineOrders = 0;
  let receivingValue = 0;
  let invValue = 0;
  let invBranchesReliable = 0;
  let invCovSum = 0;
  let cogsTotal = 0;
  let cogsCovWeightedSum = 0;
  let grossProfit = 0;
  let grossReliableCount = 0;
  let opExpenses = 0;
  let netProfit = 0;
  let netReliableCount = 0;

  let prevTotalSales = 0;
  let prevNetSales = 0;
  let prevTotalOrders = 0;
  let prevNetProfit = 0;

  const branchRows: HqGlobalOverviewResponse['branches'] = [];

  for (const b of visibleBranches) {
    const summary = db.computeBranchFinancialSummary(b.id, period.startDate, period.endDate);
    const prevSum = db.computeBranchFinancialSummary(b.id, period.prevStartDate, period.prevEndDate);
    const invMeta = computeBranchInventoryMetrics(b.id, period.startDate, period.endDate);
    const custMeta = getCustomerIdentitiesInPeriod(b.id, period.startDate, period.endDate);

    const gpReliable = isGrossProfitReliable(summary.gross_sales, summary.cogs_known_coverage_pct, summary.cogs_total);
    const npReliable = isNetProfitReliable(gpReliable, b.id, period.startDate, period.endDate, summary.gross_sales);

    totalSales += summary.gross_sales;
    netSales += summary.net_sales;
    onlineOrders += summary.online_orders_count;
    posTx += summary.pos_transactions_count;
    totalOrders += summary.online_orders_count + summary.pos_transactions_count;
    receivingValue += invMeta.incomingValue;
    invValue += invMeta.stockCostValue;
    if (invMeta.stockValueReliable) invBranchesReliable++;
    invCovSum += invMeta.stockCostCoveragePct;
    cogsTotal += summary.cogs_total;
    cogsCovWeightedSum += summary.cogs_known_coverage_pct * Math.max(1, summary.gross_sales);
    grossProfit += summary.gross_profit;
    if (gpReliable) grossReliableCount++;
    opExpenses += summary.operating_expenses;
    netProfit += summary.net_profit;
    if (npReliable) netReliableCount++;

    prevTotalSales += prevSum.gross_sales;
    prevNetSales += prevSum.net_sales;
    prevTotalOrders += prevSum.online_orders_count + prevSum.pos_transactions_count;
    prevNetProfit += prevSum.net_profit;

    branchRows.push({
      branch_id: b.id,
      branch_name: b.name,
      branch_code: b.code || b.id,
      status: b.status || (b.is_active === false ? 'INACTIVE' : 'ACTIVE'),
      total_sales: summary.gross_sales,
      net_sales: summary.net_sales,
      total_orders: summary.online_orders_count + summary.pos_transactions_count,
      online_orders: summary.online_orders_count,
      pos_transactions: summary.pos_transactions_count,
      active_customers: custMeta.activeCustomerIds.size,
      new_customers: custMeta.newCustomerIds.size,
      inventory_value: invMeta.stockCostValue,
      gross_profit: summary.gross_profit,
      gross_profit_reliable: gpReliable,
      net_profit: summary.net_profit,
      net_profit_reliable: npReliable,
      low_stock_count: invMeta.lowStockCount,
      out_of_stock_count: invMeta.outOfStockCount,
    });
  }

  const scopeCustKey: string | 'ALL' = authz.isSuperAdmin ? 'ALL' : visibleBranches[0]?.id || 'ALL';
  const globalCust = getCustomerIdentitiesInPeriod(scopeCustKey, period.startDate, period.endDate);
  const prevGlobalCust = getCustomerIdentitiesInPeriod(scopeCustKey, period.prevStartDate, period.prevEndDate);

  const branchCount = Math.max(1, visibleBranches.length);
  const overallCogsCov = totalSales > 0 ? Math.round(cogsCovWeightedSum / totalSales) : 100;
  const globalGpReliable = totalSales === 0 || grossReliableCount === visibleBranches.length || overallCogsCov >= 50;
  const globalNpReliable = globalGpReliable && (totalSales === 0 || netReliableCount > 0);
  const globalInvReliable = invBranchesReliable === visibleBranches.length;

  branchRows.sort((a, b) => b.net_sales - a.net_sales);

  return {
    allowed: true,
    data: {
      success: true,
      period,
      kpis: {
        total_branches: visibleBranches.length,
        active_branches: activeBranches.length,
        closed_branches: closedBranches.length,
        total_sales: Math.round(totalSales),
        net_sales: Math.round(netSales),
        total_orders: totalOrders,
        pos_transactions: posTx,
        online_orders: onlineOrders,
        active_customers: globalCust.activeCustomerIds.size,
        new_customers: globalCust.newCustomerIds.size,
        inventory_receiving_value: Math.round(receivingValue),
        inventory_value: Math.round(invValue),
        inventory_value_reliable: globalInvReliable,
        inventory_cost_coverage_pct: Math.round(invCovSum / branchCount),
        gross_profit: Math.round(grossProfit),
        gross_profit_reliable: globalGpReliable,
        cogs_total: Math.round(cogsTotal),
        cogs_coverage_pct: overallCogsCov,
        operating_expenses: Math.round(opExpenses),
        net_profit: Math.round(netProfit),
        net_profit_reliable: globalNpReliable,
      },
      deltas: {
        total_sales_pct: computePctDelta(totalSales, prevTotalSales),
        net_sales_pct: computePctDelta(netSales, prevNetSales),
        total_orders_pct: computePctDelta(totalOrders, prevTotalOrders),
        active_customers_pct: computePctDelta(globalCust.activeCustomerIds.size, prevGlobalCust.activeCustomerIds.size),
        net_profit_pct: globalNpReliable ? computePctDelta(netProfit, prevNetProfit) : null,
      },
      branches: branchRows,
    },
  };
}

// =========================================================================
// 2. ADVANCED BRANCH COMPARISON (SECTIONS A-F)
// =========================================================================

export function buildHqBranchComparison(
  actor: AdminUser | undefined | null,
  params?: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    branchIds?: string[];
  }
): { allowed: boolean; statusCode?: number; error?: string; data?: HqBranchComparisonResponse } {
  const authz = getAuthorizedBranchesForActor(actor, params?.branchIds, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const period = resolveHqPeriodMeta(params?.preset, params?.startDate, params?.endDate);
  const branches = authz.selectedBranches;

  const items: HqBranchComparisonItem[] = [];

  for (const b of branches) {
    const sum = db.computeBranchFinancialSummary(b.id, period.startDate, period.endDate);
    const prevSum = db.computeBranchFinancialSummary(b.id, period.prevStartDate, period.prevEndDate);
    const invMeta = computeBranchInventoryMetrics(b.id, period.startDate, period.endDate);
    const custNow = getCustomerIdentitiesInPeriod(b.id, period.startDate, period.endDate);
    const custPrev = getCustomerIdentitiesInPeriod(b.id, period.prevStartDate, period.prevEndDate);

    // Retention = % of previous cohort who also bought in current cohort
    let retainedCount = 0;
    for (const cid of custPrev.activeCustomerIds) {
      if (custNow.activeCustomerIds.has(cid)) retainedCount++;
    }
    const retentionAvailable = custPrev.activeCustomerIds.size > 0;
    const customerRetentionPct = retentionAvailable
      ? Number(((retainedCount / custPrev.activeCustomerIds.size) * 100).toFixed(1))
      : null;

    const pendingOrders = getBranchPendingOrdersCount(b.id, period.startDate, period.endDate);
    const posOtherSales = Math.max(
      0,
      sum.pos_gross_sales - sum.payment_breakdown.cash - sum.payment_breakdown.card
    );

    const gpReliable = isGrossProfitReliable(sum.gross_sales, sum.cogs_known_coverage_pct, sum.cogs_total);
    const npReliable = isNetProfitReliable(gpReliable, b.id, period.startDate, period.endDate, sum.gross_sales);

    const turnoverAvailable = invMeta.stockValueReliable && invMeta.stockCostValue > 0 && sum.cogs_total > 0;
    const inventoryTurnover = turnoverAvailable
      ? Number((sum.cogs_total / invMeta.stockCostValue).toFixed(2))
      : null;

    const profitMarginPct =
      npReliable && sum.net_sales > 0 ? Number(((sum.net_profit / sum.net_sales) * 100).toFixed(1)) : null;

    const totalCustActive = custNow.activeCustomerIds.size;
    const purchaseFreq =
      totalCustActive > 0 ? Number((custNow.visitsCount / totalCustActive).toFixed(2)) : 0;
    const avgPurchaseVal =
      custNow.visitsCount > 0 ? Math.round(sum.net_sales / custNow.visitsCount) : sum.average_order_value;

    items.push({
      branch_id: b.id,
      branch_name: b.name,
      branch_code: b.code || b.id,
      status: b.status || (b.is_active === false ? 'INACTIVE' : 'ACTIVE'),
      sales: {
        gross_sales: sum.gross_sales,
        discounts: sum.discounts_total,
        refunds: sum.refunds_total,
        net_sales: sum.net_sales,
        sales_growth_pct: computePctDelta(sum.net_sales, prevSum.net_sales),
        daily_average_sales: Math.round(sum.net_sales / period.daysCount),
      },
      orders: {
        total_orders: sum.online_orders_count,
        completed_orders: sum.completed_orders_count,
        cancelled_orders: sum.cancelled_orders_count,
        pending_orders: pendingOrders,
        pickup_orders: sum.pickup_orders_count,
        delivery_orders: sum.delivery_orders_count,
      },
      pos: {
        total_pos_transactions: sum.pos_transactions_count,
        cash_sales: sum.payment_breakdown.cash,
        card_sales: sum.payment_breakdown.card,
        other_payment_sales: Math.round(sum.payment_breakdown.online + sum.payment_breakdown.other),
        refunds: sum.refunds_total,
        cash_discrepancies: sum.cash_register.discrepancy,
      },
      customers: {
        new_customers: custNow.newCustomerIds.size,
        returning_customers: custNow.returningCustomerIds.size,
        active_customers: totalCustActive,
        purchase_frequency: purchaseFreq,
        average_purchase_value: avgPurchaseVal,
        customer_retention_pct: customerRetentionPct,
        retention_available: retentionAvailable,
      },
      inventory: {
        stock_value: invMeta.stockCostValue,
        stock_value_reliable: invMeta.stockValueReliable,
        incoming_goods_qty: invMeta.incomingQty,
        incoming_goods_value: invMeta.incomingValue,
        outgoing_goods_qty: invMeta.outgoingQty,
        inventory_turnover: inventoryTurnover,
        turnover_available: turnoverAvailable,
        low_stock_items: invMeta.lowStockCount,
        out_of_stock_items: invMeta.outOfStockCount,
        slow_moving_products: invMeta.slowMovingCount,
        inventory_adjustments: invMeta.adjustmentsCount,
      },
      finance: {
        cost_of_goods_sold: sum.cogs_total,
        cogs_coverage_pct: sum.cogs_known_coverage_pct,
        gross_profit: sum.gross_profit,
        gross_profit_reliable: gpReliable,
        operating_expenses: sum.operating_expenses,
        net_profit: sum.net_profit,
        net_profit_reliable: npReliable,
        profit_margin_pct: profitMarginPct,
      },
      rank_by_net_sales: 1,
      rank_by_net_profit: 1,
    });
  }

  const bySales = [...items].sort((a, b) => b.sales.net_sales - a.sales.net_sales);
  const byProfit = [...items].sort((a, b) => b.finance.net_profit - a.finance.net_profit);
  for (const it of items) {
    it.rank_by_net_sales = bySales.findIndex((x) => x.branch_id === it.branch_id) + 1;
    it.rank_by_net_profit = byProfit.findIndex((x) => x.branch_id === it.branch_id) + 1;
  }
  items.sort((a, b) => a.rank_by_net_sales - b.rank_by_net_sales);

  const chartDates = listYmdDates(period.startDate, period.endDate, 31);
  const chart_series = chartDates.map((d) => {
    const by_branch: Record<string, { net_sales: number; orders: number; net_profit: number }> = {};
    for (const b of branches) {
      const ds = db.computeBranchFinancialSummary(b.id, d, d);
      by_branch[b.id] = {
        net_sales: ds.net_sales,
        orders: ds.online_orders_count + ds.pos_transactions_count,
        net_profit: ds.net_profit,
      };
    }
    return { date: d, by_branch };
  });

  return {
    allowed: true,
    data: {
      success: true,
      period,
      available_branches: authz.allVisibleBranches.map((b) => ({
        branch_id: b.id,
        branch_name: b.name,
        branch_code: b.code || b.id,
        status: b.status || 'ACTIVE',
      })),
      selected_branch_ids: branches.map((b) => b.id),
      branches: items,
      chart_series,
    },
  };
}

// =========================================================================
// 3. FAIR BRANCH PERFORMANCE RANKING (NORMALIZED & WEIGHTED)
// =========================================================================

const DIMENSION_LABELS_UZ: Record<HqRankingDimensionKey, string> = {
  sales_target_achievement: 'Savdo rejasini bajarish',
  net_profit_margin: 'Sof foyda marjasi',
  order_completion_rate: 'Buyurtma bajarish darajasi',
  average_order_value: 'O‘rtacha chek (AOV)',
  customer_retention: 'Mijozlarni saqlab qolish',
  inventory_turnover: 'Tovar aylanishi',
  stock_availability: 'Zaxira mavjudligi',
  refund_cancellation_rate: 'Qaytarish va bekor qilish darajasi',
  customer_complaints: 'Mijozlar shikoyati',
};

function computeBranchOperatingContext(branch: Branch, startDate: string, endDate: string, periodDays: number): {
  operatingDays: number;
  operatingHoursPerDay: number;
  branchAgeDays: number | null;
  branchSizeSqm: number | null;
} {
  let activeDaysInWeek = 7;
  let totalHoursWeek = 0;
  let countedHourDays = 0;

  if (branch.schedule) {
    const dayKeys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
    activeDaysInWeek = 0;
    for (const dk of dayKeys) {
      const ds = branch.schedule[dk];
      if (!ds || ds.is_closed || ds.isClosed) continue;
      activeDaysInWeek++;
      const om = String(ds.open || '08:00').match(/^(\d{1,2}):(\d{2})$/);
      const cm = String(ds.close || '23:00').match(/^(\d{1,2}):(\d{2})$/);
      if (om && cm) {
        const oMin = Number(om[1]) * 60 + Number(om[2]);
        let cMin = Number(cm[1]) * 60 + Number(cm[2]);
        if (cMin <= oMin) cMin += 24 * 60;
        totalHoursWeek += Math.max(1, (cMin - oMin) / 60);
        countedHourDays++;
      }
    }
    if (activeDaysInWeek === 0) activeDaysInWeek = 1;
  }

  let operatingDays = Math.max(1, Math.round((periodDays * activeDaysInWeek) / 7));
  const openedAtStr = branch.opened_at || branch.created_at;
  let branchAgeDays: number | null = null;
  if (openedAtStr) {
    const openedYmd = getRecordYmd(openedAtStr);
    if (openedYmd && openedYmd <= endDate) {
      branchAgeDays = daysBetweenInclusive(openedYmd, endDate);
      if (openedYmd > startDate) {
        operatingDays = Math.max(1, Math.min(operatingDays, daysBetweenInclusive(openedYmd, endDate)));
      }
    }
  }

  const operatingHoursPerDay =
    countedHourDays > 0 ? Number((totalHoursWeek / countedHourDays).toFixed(1)) : 15;
  const branchSizeSqm = branch.size_sqm && Number(branch.size_sqm) > 0 ? Number(branch.size_sqm) : null;

  return {
    operatingDays,
    operatingHoursPerDay,
    branchAgeDays,
    branchSizeSqm,
  };
}

function evaluateBranchDimensions(
  branch: Branch,
  startDate: string,
  endDate: string,
  prevStartDate: string,
  prevEndDate: string,
  config: BranchRankingConfig
): {
  overall_score: number | null;
  data_completeness_pct: number;
  eligible_for_ranking: boolean;
  normalization_context: HqBranchRankingItem['normalization_context'];
  dimensions: HqRankingDimensionResult[];
} {
  const periodDays = daysBetweenInclusive(startDate, endDate);
  const ctx = computeBranchOperatingContext(branch, startDate, endDate, periodDays);
  const sum = db.computeBranchFinancialSummary(branch.id, startDate, endDate);
  const inv = computeBranchInventoryMetrics(branch.id, startDate, endDate);
  const custNow = getCustomerIdentitiesInPeriod(branch.id, startDate, endDate);
  const custPrev = getCustomerIdentitiesInPeriod(branch.id, prevStartDate, prevEndDate);

  const periodMonthKey = endDate.slice(0, 7);
  const targetRec = db.getBranchTargets(periodMonthKey).find((t) => t.branch_id === branch.id);
  const gpReliable = isGrossProfitReliable(sum.gross_sales, sum.cogs_known_coverage_pct, sum.cogs_total);
  const npReliable = isNetProfitReliable(gpReliable, branch.id, startDate, endDate, sum.gross_sales);

  const normalizedDailySales = Math.round(sum.net_sales / Math.max(1, ctx.operatingDays));
  const salesPerSqm =
    ctx.branchSizeSqm && ctx.branchSizeSqm > 0 ? Math.round(normalizedDailySales / ctx.branchSizeSqm) : null;

  // Complaints / negative reviews recorded for branch orders/products
  const defaultBrId = db.getDefaultBranchId();
  const branchOrderIds = new Set(
    (db.getOrders() || [])
      .filter((o: any) => !isTestRecord(o) && (o.branch_id || o.branchId || defaultBrId) === branch.id)
      .map((o: any) => String(o.id))
  );
  const allReviews = (db.getProducts(true) || [])
    .flatMap((p) => db.getProductReviews(p.id) || [])
    .filter((r: any) => isInYmdRange(r.created_at || r.createdAt, startDate, endDate));
  const branchReviews = allReviews.filter((r: any) => r.branch_id === branch.id || (r.order_id && branchOrderIds.has(String(r.order_id))));
  const branchTickets = (db.getSupportTickets?.() || []).filter(
    (t: any) => t.branch_id === branch.id && isInYmdRange(t.created_at || t.createdAt, startDate, endDate)
  );

  const rawDims: Array<{
    key: HqRankingDimensionKey;
    status: 'scored' | 'unavailable';
    raw_value: number | null;
    unit: string;
    normalized_score: number | null;
    reason: string;
  }> = [];

  const clamp100 = (n: number) => Number(Math.min(100, Math.max(0, n)).toFixed(1));

  // 1. Sales target achievement (pro-rated by operating days!)
  const dailyTargetFromMonthly =
    targetRec && targetRec.monthly_sales_target > 0
      ? targetRec.monthly_sales_target / 30
      : targetRec?.daily_sales_target || 0;
  if (dailyTargetFromMonthly > 0) {
    const proRatedTarget = dailyTargetFromMonthly * ctx.operatingDays;
    const achPct = (sum.net_sales / Math.max(1, proRatedTarget)) * 100;
    rawDims.push({
      key: 'sales_target_achievement',
      status: 'scored',
      raw_value: Number(achPct.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(achPct),
      reason: `Ish kunlari (${ctx.operatingDays} kun) bo‘yicha reja bajarilishi`,
    });
  } else {
    rawDims.push({
      key: 'sales_target_achievement',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Filial uchun savdo rejasi (Target) belgilanmagan',
    });
  }

  // 2. Net profit margin
  if (npReliable && sum.net_sales > 0) {
    const margin = (sum.net_profit / sum.net_sales) * 100;
    const score = (margin / Math.max(1, config.thresholds.target_profit_margin_pct)) * 100;
    rawDims.push({
      key: 'net_profit_margin',
      status: 'scored',
      raw_value: Number(margin.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `Sof foyda marjasi (${margin.toFixed(1)}% / maqsad ${config.thresholds.target_profit_margin_pct}%)`,
    });
  } else {
    rawDims.push({
      key: 'net_profit_margin',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Tannarx yoki xarajatlar ma’lumoti to‘liq emas',
    });
  }

  // 3. Order completion rate
  const totalTxForCompletion = sum.online_orders_count + sum.cancelled_orders_count;
  if (totalTxForCompletion > 0) {
    const nonCancelled = sum.online_orders_count;
    const rate = (nonCancelled / totalTxForCompletion) * 100;
    const score = (rate / Math.max(1, config.thresholds.target_completion_rate_pct)) * 100;
    rawDims.push({
      key: 'order_completion_rate',
      status: 'scored',
      raw_value: Number(rate.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `${nonCancelled}/${totalTxForCompletion} buyurtma bekor qilinmasdan bajarilgan`,
    });
  } else if (sum.pos_transactions_count > 0) {
    rawDims.push({
      key: 'order_completion_rate',
      status: 'scored',
      raw_value: 100,
      unit: '%',
      normalized_score: 100,
      reason: `${sum.pos_transactions_count} ta POS savdosi muvaffaqiyatli yakunlangan`,
    });
  } else {
    rawDims.push({
      key: 'order_completion_rate',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Davrda buyurtma va savdolar mavjud emas',
    });
  }

  // 4. Average order value
  const totalTxAll = sum.online_orders_count + sum.pos_transactions_count;
  if (totalTxAll > 0) {
    const aov = sum.average_order_value;
    const score = (aov / Math.max(1, config.thresholds.target_aov_uzs)) * 100;
    rawDims.push({
      key: 'average_order_value',
      status: 'scored',
      raw_value: aov,
      unit: 'UZS',
      normalized_score: clamp100(score),
      reason: `O‘rtacha chek: ${aov.toLocaleString('en-US')} UZS (maqsad ${config.thresholds.target_aov_uzs.toLocaleString('en-US')})`,
    });
  } else {
    rawDims.push({
      key: 'average_order_value',
      status: 'unavailable',
      raw_value: null,
      unit: 'UZS',
      normalized_score: null,
      reason: 'Tranzaksiyalar mavjud emas',
    });
  }

  // 5. Customer retention
  if (custPrev.activeCustomerIds.size > 0) {
    let retained = 0;
    for (const cid of custPrev.activeCustomerIds) {
      if (custNow.activeCustomerIds.has(cid)) retained++;
    }
    const retPct = (retained / custPrev.activeCustomerIds.size) * 100;
    const score = (retPct / Math.max(1, config.thresholds.target_customer_retention_pct)) * 100;
    rawDims.push({
      key: 'customer_retention',
      status: 'scored',
      raw_value: Number(retPct.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `Oldingi davr mijozlaridan ${retained}/${custPrev.activeCustomerIds.size} nafari qayta xarid qilgan`,
    });
  } else {
    rawDims.push({
      key: 'customer_retention',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Taqqoslash uchun oldingi davr mijozlar bazasi yetarli emas',
    });
  }

  // 6. Inventory turnover
  if (inv.stockValueReliable && inv.stockCostValue > 0 && sum.cogs_total > 0) {
    const turnover = sum.cogs_total / inv.stockCostValue;
    const score = (turnover / Math.max(0.1, config.thresholds.target_inventory_turnover)) * 100;
    rawDims.push({
      key: 'inventory_turnover',
      status: 'scored',
      raw_value: Number(turnover.toFixed(2)),
      unit: 'x',
      normalized_score: clamp100(score),
      reason: `Tovar aylanishi: ${turnover.toFixed(2)}x`,
    });
  } else {
    rawDims.push({
      key: 'inventory_turnover',
      status: 'unavailable',
      raw_value: null,
      unit: 'x',
      normalized_score: null,
      reason: 'Ombor qiymati yoki COGS ma’lumotlari yetarli emas',
    });
  }

  // 7. Stock availability
  if (inv.totalSkus > 0) {
    const availPct = (inv.inStockCount / inv.totalSkus) * 100;
    const score = (availPct / Math.max(1, config.thresholds.target_stock_availability_pct)) * 100;
    rawDims.push({
      key: 'stock_availability',
      status: 'scored',
      raw_value: Number(availPct.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `${inv.inStockCount}/${inv.totalSkus} SKU sotuvda mavjud`,
    });
  } else {
    rawDims.push({
      key: 'stock_availability',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Filial omborida SKU mavjud emas',
    });
  }

  // 8. Refund & cancellation rate (lower is better)
  const txDenom = totalTxAll + sum.cancelled_orders_count;
  if (txDenom > 0) {
    const badCount = sum.cancelled_orders_count + (sum.returns_count || 0);
    const badRate = (badCount / txDenom) * 100;
    const maxAllowed = Math.max(1, config.thresholds.max_refund_cancel_rate_pct);
    const score = badRate <= 0 ? 100 : Math.max(0, 100 - (badRate / maxAllowed) * 50);
    rawDims.push({
      key: 'refund_cancellation_rate',
      status: 'scored',
      raw_value: Number(badRate.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `${badCount}/${txDenom} bekor qilish yoki qaytarish (${badRate.toFixed(1)}%)`,
    });
  } else {
    rawDims.push({
      key: 'refund_cancellation_rate',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Tranzaksiyalar mavjud emas',
    });
  }

  // 9. Customer complaints (ONLY if complaints / branch reviews tracked)
  const feedbackTotal = branchReviews.length + branchTickets.length;
  if (feedbackTotal > 0) {
    const negativeReviews = branchReviews.filter((r: any) => Number(r.rating || 5) <= 2).length;
    const complaints = negativeReviews + branchTickets.length;
    const compRate = (complaints / feedbackTotal) * 100;
    const maxAllowed = Math.max(1, config.thresholds.max_complaint_rate_pct);
    const score = compRate <= 0 ? 100 : Math.max(0, 100 - (compRate / maxAllowed) * 50);
    rawDims.push({
      key: 'customer_complaints',
      status: 'scored',
      raw_value: Number(compRate.toFixed(1)),
      unit: '%',
      normalized_score: clamp100(score),
      reason: `${complaints}/${feedbackTotal} salbiy murojaat/shikoyat qayd etilgan`,
    });
  } else {
    rawDims.push({
      key: 'customer_complaints',
      status: 'unavailable',
      raw_value: null,
      unit: '%',
      normalized_score: null,
      reason: 'Mijozlar shikoyatlari ushbu filial bo‘yicha qayd etilmagan (unavailable)',
    });
  }

  // Compute weight normalization across ONLY scored dimensions
  let scoredWeightSum = 0;
  let totalConfiguredWeight = 0;
  for (const d of rawDims) {
    const w = Math.max(0, Number(config.weights[d.key] || 0));
    totalConfiguredWeight += w;
    if (d.status === 'scored' && w > 0) scoredWeightSum += w;
  }

  const dataCompletenessPct =
    totalConfiguredWeight > 0
      ? Math.round((scoredWeightSum / totalConfiguredWeight) * 100)
      : Math.round((rawDims.filter((d) => d.status === 'scored').length / rawDims.length) * 100);

  let weightedScoreSum = 0;
  const dimensions: HqRankingDimensionResult[] = rawDims.map((d) => {
    const rawWeight = Math.max(0, Number(config.weights[d.key] || 0));
    const effectiveWeight =
      d.status === 'scored' && scoredWeightSum > 0
        ? Number(((rawWeight / scoredWeightSum) * 100).toFixed(1))
        : 0;
    const contrib =
      d.status === 'scored' && d.normalized_score !== null && scoredWeightSum > 0
        ? Number(((d.normalized_score * rawWeight) / scoredWeightSum).toFixed(2))
        : null;
    if (contrib !== null) weightedScoreSum += contrib;
    return {
      key: d.key,
      label_uz: DIMENSION_LABELS_UZ[d.key],
      status: d.status,
      raw_value: d.raw_value,
      unit: d.unit,
      normalized_score: d.normalized_score,
      weight: rawWeight,
      effective_weight: effectiveWeight,
      weighted_contribution: contrib,
      reason: d.reason,
    };
  });

  const eligibleForRanking =
    scoredWeightSum > 0 && dataCompletenessPct >= config.normalization.minimum_data_completeness_pct;

  return {
    overall_score: eligibleForRanking ? Number(weightedScoreSum.toFixed(1)) : null,
    data_completeness_pct: dataCompletenessPct,
    eligible_for_ranking: eligibleForRanking,
    normalization_context: {
      operating_days: ctx.operatingDays,
      operating_hours_per_day: ctx.operatingHoursPerDay,
      branch_age_days: ctx.branchAgeDays,
      branch_size_sqm: ctx.branchSizeSqm,
      normalized_daily_sales: normalizedDailySales,
      sales_per_sqm: salesPerSqm,
    },
    dimensions,
  };
}

export function buildHqBranchRanking(
  actor: AdminUser | undefined | null,
  params?: { preset?: string; startDate?: string; endDate?: string }
): { allowed: boolean; statusCode?: number; error?: string; data?: HqBranchRankingResponse } {
  const authz = getAuthorizedBranchesForActor(actor, undefined, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const period = resolveHqPeriodMeta(params?.preset, params?.startDate, params?.endDate);
  const config = db.getBranchRankingConfig();
  const prevPrevStart = shiftYmd(period.prevStartDate, -period.daysCount);
  const prevPrevEnd = shiftYmd(period.prevStartDate, -1);

  const curResults = authz.allVisibleBranches.map((b) => ({
    branch: b,
    cur: evaluateBranchDimensions(b, period.startDate, period.endDate, period.prevStartDate, period.prevEndDate, config),
    prev: evaluateBranchDimensions(b, period.prevStartDate, period.prevEndDate, prevPrevStart, prevPrevEnd, config),
  }));

  const curEligibleSorted = [...curResults]
    .filter((r) => r.cur.overall_score !== null)
    .sort((a, b) => (b.cur.overall_score || 0) - (a.cur.overall_score || 0));

  const prevEligibleSorted = [...curResults]
    .filter((r) => r.prev.overall_score !== null)
    .sort((a, b) => (b.prev.overall_score || 0) - (a.prev.overall_score || 0));

  const rankings: HqBranchRankingItem[] = curResults.map(({ branch, cur, prev }) => {
    const rankIdx = curEligibleSorted.findIndex((x) => x.branch.id === branch.id);
    const prevRankIdx = prevEligibleSorted.findIndex((x) => x.branch.id === branch.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : null;
    const previous_rank = prevRankIdx >= 0 ? prevRankIdx + 1 : null;
    const rank_change = rank !== null && previous_rank !== null ? previous_rank - rank : null;
    const score_change =
      cur.overall_score !== null && prev.overall_score !== null
        ? Number((cur.overall_score - prev.overall_score).toFixed(1))
        : null;

    const reasons: string[] = [];
    for (const d of cur.dimensions) {
      if (d.status !== 'scored' || d.normalized_score === null) continue;
      const pd = prev.dimensions.find((x) => x.key === d.key);
      if (pd && pd.status === 'scored' && pd.normalized_score !== null) {
        const diff = Number((d.normalized_score - pd.normalized_score).toFixed(1));
        if (Math.abs(diff) >= 3) {
          reasons.push(
            `${d.label_uz}: ${diff > 0 ? '+' : ''}${diff} ball (${pd.normalized_score} -> ${d.normalized_score})`
          );
        }
      }
    }
    if (reasons.length === 0) {
      if (cur.data_completeness_pct < 100) {
        reasons.push(`Ma’lumotlar to‘liqligi ${cur.data_completeness_pct}% — mavjud ko‘rsatkichlar bo‘yicha baholandi`);
      } else {
        reasons.push('Ko‘rsatkichlar oldingi davrga nisbatan barqaror saqlanmoqda');
      }
    }

    return {
      rank,
      previous_rank,
      rank_change,
      branch_id: branch.id,
      branch_name: branch.name,
      branch_code: branch.code || branch.id,
      status: branch.status || 'ACTIVE',
      overall_score: cur.overall_score,
      previous_score: prev.overall_score,
      score_change,
      data_completeness_pct: cur.data_completeness_pct,
      eligible_for_ranking: cur.eligible_for_ranking,
      normalization_context: cur.normalization_context,
      dimensions: cur.dimensions,
      rank_change_reasons: reasons.slice(0, 4),
    };
  });

  rankings.sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.branch_name.localeCompare(b.branch_name);
  });

  return {
    allowed: true,
    data: {
      success: true,
      period,
      config,
      rankings,
    },
  };
}

// =========================================================================
// 4. BRANCH TARGETS & KPI MANAGEMENT
// =========================================================================

export function buildHqBranchTargets(
  actor: AdminUser | undefined | null,
  periodKeyRaw?: string
): { allowed: boolean; statusCode?: number; error?: string; data?: HqBranchTargetsResponse } {
  const authz = getAuthorizedBranchesForActor(actor, undefined, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const todayYmd = getTashkentDateString();
  const periodKey =
    periodKeyRaw && /^\d{4}-\d{2}$/.test(periodKeyRaw.trim()) ? periodKeyRaw.trim() : todayYmd.slice(0, 7);
  const [yy, mm] = periodKey.split('-').map(Number);
  const totalDaysInMonth = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const monthStart = `${periodKey}-01`;
  const monthFullEnd = `${periodKey}-${String(totalDaysInMonth).padStart(2, '0')}`;
  const actualEnd = periodKey === todayYmd.slice(0, 7) ? todayYmd : monthFullEnd;
  const elapsedDays =
    periodKey < todayYmd.slice(0, 7)
      ? totalDaysInMonth
      : periodKey > todayYmd.slice(0, 7)
      ? 0
      : Math.max(1, Number(todayYmd.slice(8, 10)));

  const targets = db.getBranchTargets(periodKey);
  const targetByBranch = new Map(targets.map((t) => [t.branch_id, t]));
  const canEdit = isSuperAdminRole(actor?.role);

  const branches: HqBranchTargetProgressItem[] = authz.allVisibleBranches.map((b) => {
    const rec = targetByBranch.get(b.id) || null;
    const sum = db.computeBranchFinancialSummary(b.id, monthStart, actualEnd);
    const todaySum = db.computeBranchFinancialSummary(b.id, todayYmd, todayYmd);
    const custMonth = getCustomerIdentitiesInPeriod(b.id, monthStart, actualEnd);
    const inv = computeBranchInventoryMetrics(b.id, monthStart, actualEnd);

    // Count distinct active days with revenue in month to gate forecasting responsibly
    const activeDates = listYmdDates(monthStart, actualEnd, 31).filter((d) => {
      const ds = db.computeBranchFinancialSummary(b.id, d, d);
      return ds.net_sales > 0 || ds.online_orders_count + ds.pos_transactions_count > 0;
    });
    const hasSufficientHistory = activeDates.length >= 3 && elapsedDays >= 3;

    const warningPct = rec?.warning_threshold_pct ?? 75;
    const paceRatio = totalDaysInMonth > 0 ? elapsedDays / totalDaysInMonth : 1;

    const buildProgress = (
      key: string,
      label_uz: string,
      target: number,
      actual: number | null,
      allowForecast: boolean,
      isRateMetric = false
    ): HqTargetMetricProgress => {
      if (!target || target <= 0) {
        return {
          key,
          label_uz,
          target: null,
          actual,
          achievement_pct: null,
          remaining: null,
          status: 'NOT_SET',
          forecast_value: null,
          forecast_available: false,
          forecast_note: 'Reja belgilanmagan',
        };
      }
      if (actual === null) {
        return {
          key,
          label_uz,
          target,
          actual: null,
          achievement_pct: null,
          remaining: null,
          status: 'UNAVAILABLE',
          forecast_value: null,
          forecast_available: false,
          forecast_note: 'Haqiqiy ma’lumot yetarli emas',
        };
      }

      const achPct = Number(((actual / target) * 100).toFixed(1));
      const remaining = isRateMetric ? Number(Math.max(0, target - actual).toFixed(2)) : Math.max(0, Math.round(target - actual));
      const expectedPctNow = isRateMetric ? 100 : paceRatio * 100;
      const paceScore = expectedPctNow > 0 ? (achPct / expectedPctNow) * 100 : achPct;

      let status: HqTargetMetricProgress['status'] = 'ON_TRACK';
      if (achPct >= 100) status = 'EXCEEDED';
      else if (paceScore < warningPct * 0.7) status = 'BEHIND';
      else if (paceScore < warningPct) status = 'WARNING';

      let forecastValue: number | null = null;
      let forecastAvailable = false;
      let forecastNote = 'Prognoz uchun kamida 3 kunlik faol tarix kerak';
      if (allowForecast && hasSufficientHistory && !isRateMetric && elapsedDays > 0) {
        forecastValue = Math.round((actual / elapsedDays) * totalDaysInMonth);
        forecastAvailable = true;
        forecastNote = `${activeDates.length} kunlik haqiqiy o‘rtacha asosida`;
      } else if (!allowForecast) {
        forecastNote = 'Kunlik ko‘rsatkich';
      }

      return {
        key,
        label_uz,
        target,
        actual,
        achievement_pct: achPct,
        remaining,
        status,
        forecast_value: forecastValue,
        forecast_available: forecastAvailable,
        forecast_note: forecastNote,
      };
    };

    const totalOrdersCount = sum.online_orders_count + sum.pos_transactions_count;
    const totalOrdersForComp = sum.online_orders_count + sum.cancelled_orders_count;
    const completionActual =
      totalOrdersForComp > 0
        ? Number(((sum.online_orders_count / totalOrdersForComp) * 100).toFixed(1))
        : sum.pos_transactions_count > 0
        ? 100
        : null;
    const turnoverActual =
      inv.stockValueReliable && inv.stockCostValue > 0 && sum.cogs_total > 0
        ? Number((sum.cogs_total / inv.stockCostValue).toFixed(2))
        : null;
    const gpReliable = isGrossProfitReliable(sum.gross_sales, sum.cogs_known_coverage_pct, sum.cogs_total);

    const metrics: HqTargetMetricProgress[] = [
      buildProgress('monthly_sales_target', 'Oylik savdo rejasi (UZS)', rec?.monthly_sales_target || 0, sum.net_sales, true),
      buildProgress('daily_sales_target', 'Kunlik savdo rejasi (UZS)', rec?.daily_sales_target || 0, todaySum.net_sales, false),
      buildProgress('monthly_orders_target', 'Oylik buyurtma va cheklar', rec?.monthly_orders_target || 0, totalOrdersCount, true),
      buildProgress('new_customers_target', 'Yangi mijozlar', rec?.new_customers_target || 0, custMonth.newCustomerIds.size, true),
      buildProgress('aov_target', 'O‘rtacha chek (AOV)', rec?.aov_target || 0, totalOrdersCount > 0 ? sum.average_order_value : null, false, true),
      buildProgress('gross_profit_target', 'Yalpi foyda rejasi (UZS)', rec?.gross_profit_target || 0, gpReliable ? sum.gross_profit : null, true),
      buildProgress('inventory_turnover_target', 'Tovar aylanishi (x)', rec?.inventory_turnover_target || 0, turnoverActual, false, true),
      buildProgress('completion_rate_target', 'Buyurtma bajarish (%)', rec?.completion_rate_target || 0, completionActual, false, true),
    ];

    const scoredAch = metrics.filter((m) => m.achievement_pct !== null).map((m) => Math.min(120, m.achievement_pct!));
    const overallAch =
      scoredAch.length > 0 ? Number((scoredAch.reduce((a, c) => a + c, 0) / scoredAch.length).toFixed(1)) : null;

    return {
      branch_id: b.id,
      branch_name: b.name,
      branch_code: b.code || b.id,
      period_key: periodKey,
      target_record: rec,
      elapsed_days: elapsedDays,
      total_days_in_month: totalDaysInMonth,
      metrics,
      overall_achievement_pct: overallAch,
    };
  });

  return {
    allowed: true,
    data: {
      success: true,
      period_key: periodKey,
      today_date: todayYmd,
      can_edit: canEdit,
      branches,
    },
  };
}

// =========================================================================
// 5. BRANCH PERFORMANCE TRENDS
// =========================================================================

export function buildHqBranchTrends(
  actor: AdminUser | undefined | null,
  params?: {
    comparisonMode?: HqTrendComparisonMode;
    granularity?: 'daily' | 'weekly' | 'monthly';
    preset?: string;
    startDate?: string;
    endDate?: string;
    branchIds?: string[];
  }
): { allowed: boolean; statusCode?: number; error?: string; data?: HqBranchTrendsResponse } {
  const authz = getAuthorizedBranchesForActor(actor, params?.branchIds, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const mode: HqTrendComparisonMode = params?.comparisonMode || 'this_week_vs_prev_week';
  const granularity: 'daily' | 'weekly' | 'monthly' = params?.granularity || 'daily';

  let preset = params?.preset || '7days';
  if (mode === 'today_vs_yesterday') preset = 'today';
  else if (mode === 'this_week_vs_prev_week') preset = '7days';
  else if (mode === 'this_month_vs_prev_month') preset = 'this_month';

  const period = resolveHqPeriodMeta(preset, params?.startDate, params?.endDate);
  const branches = authz.selectedBranches;

  const curDates = listYmdDates(period.startDate, period.endDate, 60);
  const prevDates = listYmdDates(period.prevStartDate, period.prevEndDate, 60);

  let currentSales = 0;
  let previousSales = 0;
  let currentOrders = 0;
  let previousOrders = 0;
  let currentNetProfit = 0;
  let previousNetProfit = 0;
  let allNpReliable = true;
  let totalInvOutQty = 0;

  const branchSummaries: HqBranchTrendsResponse['branches'] = [];
  for (const b of branches) {
    const cs = db.computeBranchFinancialSummary(b.id, period.startDate, period.endDate);
    const ps = db.computeBranchFinancialSummary(b.id, period.prevStartDate, period.prevEndDate);
    const invMeta = computeBranchInventoryMetrics(b.id, period.startDate, period.endDate);
    const gpRel = isGrossProfitReliable(cs.gross_sales, cs.cogs_known_coverage_pct, cs.cogs_total);
    const npRel = isNetProfitReliable(gpRel, b.id, period.startDate, period.endDate, cs.gross_sales);
    if (!npRel) allNpReliable = false;

    const cOrd = cs.online_orders_count + cs.pos_transactions_count;
    const pOrd = ps.online_orders_count + ps.pos_transactions_count;
    currentSales += cs.net_sales;
    previousSales += ps.net_sales;
    currentOrders += cOrd;
    previousOrders += pOrd;
    currentNetProfit += cs.net_profit;
    previousNetProfit += ps.net_profit;
    totalInvOutQty += invMeta.outgoingQty;

    branchSummaries.push({
      branch_id: b.id,
      branch_name: b.name,
      current_sales: cs.net_sales,
      previous_sales: ps.net_sales,
      sales_delta_pct: computePctDelta(cs.net_sales, ps.net_sales),
      current_orders: cOrd,
      previous_orders: pOrd,
      orders_delta_pct: computePctDelta(cOrd, pOrd),
      current_net_profit: cs.net_profit,
      net_profit_reliable: npRel,
    });
  }

  const scopeKey: string | 'ALL' = authz.isSuperAdmin && !params?.branchIds?.length ? 'ALL' : branches[0]?.id || 'ALL';
  const curCust = getCustomerIdentitiesInPeriod(scopeKey, period.startDate, period.endDate);
  const prevCust = getCustomerIdentitiesInPeriod(scopeKey, period.prevStartDate, period.prevEndDate);

  // Build daily points first, then group by granularity if weekly/monthly
  const dailyPoints = curDates.map((d, idx) => {
    const pd = prevDates[idx] || prevDates[prevDates.length - 1] || d;
    let sales = 0;
    let prev_sales = 0;
    let orders = 0;
    let prev_orders = 0;
    let gross_profit = 0;
    let net_profit = 0;
    const by_branch: Record<string, { sales: number; orders: number; net_profit: number }> = {};

    for (const b of branches) {
      const ds = db.computeBranchFinancialSummary(b.id, d, d);
      const pds = pd !== d ? db.computeBranchFinancialSummary(b.id, pd, pd) : { net_sales: 0, online_orders_count: 0, pos_transactions_count: 0 };
      const ord = ds.online_orders_count + ds.pos_transactions_count;
      const pOrd = pds.online_orders_count + pds.pos_transactions_count;
      sales += ds.net_sales;
      prev_sales += pds.net_sales;
      orders += ord;
      prev_orders += pOrd;
      gross_profit += ds.gross_profit;
      net_profit += ds.net_profit;
      by_branch[b.id] = { sales: ds.net_sales, orders: ord, net_profit: ds.net_profit };
    }
    const dayCust = getCustomerIdentitiesInPeriod(scopeKey, d, d);

    return {
      bucket_key: d,
      label: d.slice(5),
      sales,
      prev_sales,
      orders,
      prev_orders,
      customers: dayCust.activeCustomerIds.size,
      gross_profit,
      net_profit,
      inventory_turnover_units: 0,
      by_branch,
    };
  });

  let buckets = dailyPoints;
  if (granularity === 'weekly' || granularity === 'monthly') {
    const grouped = new Map<string, typeof dailyPoints[0]>();
    for (const pt of dailyPoints) {
      let gKey = pt.bucket_key.slice(0, 7);
      let gLabel = gKey;
      if (granularity === 'weekly') {
        const [yy, mm, dd] = pt.bucket_key.split('-').map(Number);
        const dt = new Date(Date.UTC(yy, mm - 1, dd));
        const mon = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 86400000);
        gKey = mon.toISOString().slice(0, 10);
        gLabel = `${gKey.slice(5)} haftasi`;
      }
      const existing = grouped.get(gKey) || {
        bucket_key: gKey,
        label: gLabel,
        sales: 0,
        prev_sales: 0,
        orders: 0,
        prev_orders: 0,
        customers: 0,
        gross_profit: 0,
        net_profit: 0,
        inventory_turnover_units: 0,
        by_branch: {},
      };
      existing.sales += pt.sales;
      existing.prev_sales += pt.prev_sales;
      existing.orders += pt.orders;
      existing.prev_orders += pt.prev_orders;
      existing.customers += pt.customers;
      existing.gross_profit += pt.gross_profit;
      existing.net_profit += pt.net_profit;
      for (const [bid, bv] of Object.entries(pt.by_branch)) {
        const prevB = existing.by_branch[bid] || { sales: 0, orders: 0, net_profit: 0 };
        existing.by_branch[bid] = {
          sales: prevB.sales + bv.sales,
          orders: prevB.orders + bv.orders,
          net_profit: prevB.net_profit + bv.net_profit,
        };
      }
      grouped.set(gKey, existing);
    }
    buckets = Array.from(grouped.values());
  }

  return {
    allowed: true,
    data: {
      success: true,
      comparison_mode: mode,
      granularity,
      period,
      summary: {
        current_sales: Math.round(currentSales),
        previous_sales: Math.round(previousSales),
        sales_delta_pct: computePctDelta(currentSales, previousSales),
        current_orders: currentOrders,
        previous_orders: previousOrders,
        orders_delta_pct: computePctDelta(currentOrders, previousOrders),
        current_customers: curCust.activeCustomerIds.size,
        previous_customers: prevCust.activeCustomerIds.size,
        customers_delta_pct: computePctDelta(curCust.activeCustomerIds.size, prevCust.activeCustomerIds.size),
        current_net_profit: Math.round(currentNetProfit),
        previous_net_profit: Math.round(previousNetProfit),
        net_profit_reliable: allNpReliable,
        inventory_turnover_qty: Number(totalInvOutQty.toFixed(2)),
      },
      branches: branchSummaries,
      buckets,
    },
  };
}

// =========================================================================
// 6. CENTRALIZED INVENTORY INTELLIGENCE (ADVISORY TRANSFER SUGGESTIONS)
// =========================================================================

export function buildHqCentralizedInventory(
  actor: AdminUser | undefined | null
): { allowed: boolean; statusCode?: number; error?: string; data?: HqCentralizedInventoryResponse } {
  const authz = getAuthorizedBranchesForActor(actor, undefined, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const visibleBranches = authz.allVisibleBranches.filter((b) => b.status !== 'ARCHIVED');
  const todayYmd = getTashkentDateString();
  const thirtyDaysAgo = shiftYmd(todayYmd, -29);
  const defaultBrId = db.getDefaultBranchId();

  // Compute 30-day branch-product sales velocity
  const soldByBranchProduct = new Map<string, number>();
  const addSold = (branchId: string, pid: string, qty: number) => {
    const key = `${branchId}::${pid}`;
    soldByBranchProduct.set(key, Number(((soldByBranchProduct.get(key) || 0) + qty).toFixed(3)));
  };

  const recentOrders = (db.getOrders() || []).filter(
    (o: any) =>
      !isTestRecord(o) &&
      toCanonicalStatus(o.status) !== 'CANCELLED' &&
      isInYmdRange(o.business_date || o.created_at || o.createdAt, thirtyDaysAgo, todayYmd)
  );
  const recentOrderIds = new Set(recentOrders.map((o: any) => String(o.id)));
  const recentLinkedSales = new Set(recentOrders.map((o: any) => String(o.sale_id || '')).filter(Boolean));

  for (const o of recentOrders) {
    const brId = (o as any).branch_id || (o as any).branchId || defaultBrId;
    const items = o.items && o.items.length > 0 ? o.items : db.getOrderItems().filter((it: any) => it.order_id === o.id);
    for (const it of items) {
      const pid = String((it as any).product_id || (it as any).productId || '');
      const qty = Number((it as any).quantity) || 0;
      if (pid && qty > 0) addSold(brId, pid, qty);
    }
  }
  for (const s of db.getOfflineSales() || []) {
    if (isTestRecord(s) || s.status === 'CANCELLED' || s.status === 'REFUNDED') continue;
    if (String((s as any).channel || '').toUpperCase() === 'ONLINE') continue;
    if (s.orderId && recentOrderIds.has(String(s.orderId))) continue;
    if (s.id && recentLinkedSales.has(String(s.id))) continue;
    if (!isInYmdRange(s.business_date || s.device_created_at || s.createdAt || s.created_at, thirtyDaysAgo, todayYmd)) {
      continue;
    }
    const brId = s.branch_id || defaultBrId;
    for (const it of s.items || []) {
      const pid = String((it as any).product_id || (it as any).productId || '');
      const qty = Number((it as any).quantity) || 0;
      if (pid && qty > 0) addSold(brId, pid, qty);
    }
  }

  const branchInvMaps = new Map(
    visibleBranches.map((b) => [b.id, new Map(db.getBranchInventory(b.id).map((r) => [r.product_id, r]))])
  );

  const products = db
    .getProducts(true)
    .filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');

  let totalUnits = 0;
  let totalStockValue = 0;
  let lowPositions = 0;
  let outPositions = 0;
  let slowPositions = 0;
  let overPositions = 0;

  const productRows: HqCentralInventoryProductRow[] = [];
  const suggestions: HqInventoryTransferSuggestion[] = [];

  for (const p of products) {
    let pQty = 0;
    let pAvail = 0;
    let pRes = 0;
    let pCostVal = 0;
    let pLow = 0;
    let pOut = 0;
    let pSlow = 0;
    let pOver = 0;

    const branchStocks: HqCentralInventoryProductRow['branch_stocks'] = [];

    for (const b of visibleBranches) {
      const rec = branchInvMaps.get(b.id)?.get(p.id);
      const qty = Number(rec?.quantity || 0);
      const reserved = Number(rec?.reserved_quantity || 0);
      const avail = Number(rec?.available_quantity ?? Math.max(0, qty - reserved));
      const th = Number(rec?.low_stock_threshold ?? p.low_stock_threshold ?? 10);
      const cost = Number(rec?.cost_price ?? p.cost_price ?? p.costPrice ?? 0);
      const sold30d = soldByBranchProduct.get(`${b.id}::${p.id}`) || 0;
      const dailyVelocity = Number((sold30d / 30).toFixed(2));
      const daysOfCover = dailyVelocity > 0 ? Math.round(avail / dailyVelocity) : null;

      let status: HqCentralInventoryProductRow['branch_stocks'][0]['status'] = 'IN_STOCK';
      if (avail <= 0) {
        status = 'OUT_OF_STOCK';
        pOut++;
        outPositions++;
      } else if (avail <= th) {
        status = 'LOW_STOCK';
        pLow++;
        lowPositions++;
      } else if (
        (dailyVelocity > 0 && avail > Math.max(th * 3, dailyVelocity * 30)) ||
        (dailyVelocity === 0 && avail >= Math.max(25, th * 4))
      ) {
        status = 'OVERSTOCKED';
        pOver++;
        overPositions++;
      } else if (sold30d === 0 && qty > 0) {
        status = 'SLOW_MOVING';
        pSlow++;
        slowPositions++;
      }

      pQty += qty;
      pAvail += avail;
      pRes += reserved;
      pCostVal += qty * cost;

      branchStocks.push({
        branch_id: b.id,
        branch_name: b.name,
        quantity: qty,
        reserved_quantity: reserved,
        available_quantity: avail,
        low_stock_threshold: th,
        sold_30d: sold30d,
        daily_velocity: dailyVelocity,
        days_of_cover: daysOfCover,
        status,
      });
    }

    totalUnits += pQty;
    totalStockValue += pCostVal;

    productRows.push({
      product_id: p.id,
      product_name: p.name_uz || p.nameUz || p.name || p.id,
      barcode: p.barcode || '',
      unit: p.unit || 'dona',
      total_quantity: Number(pQty.toFixed(3)),
      total_available: Number(pAvail.toFixed(3)),
      total_reserved: Number(pRes.toFixed(3)),
      total_stock_cost_value: Math.round(pCostVal),
      low_stock_branches_count: pLow,
      out_of_stock_branches_count: pOut,
      slow_moving_branches_count: pSlow,
      overstocked_branches_count: pOver,
      branch_stocks: branchStocks,
    });

    // Advisory inter-branch transfer suggestion (Super Admin only when >= 2 branches visible)
    if (authz.isSuperAdmin && visibleBranches.length >= 2) {
      const deficits = branchStocks
        .filter((bs) => bs.available_quantity <= bs.low_stock_threshold)
        .sort((a, b) => a.available_quantity - b.available_quantity);

      const donors = branchStocks
        .filter((bs) => {
          const safetyKeep = Math.max(bs.low_stock_threshold, Math.ceil(bs.daily_velocity * 14));
          return bs.available_quantity > safetyKeep + 2;
        })
        .sort((a, b) => b.available_quantity - a.available_quantity);

      if (deficits.length > 0 && donors.length > 0) {
        const donor = donors[0];
        const receiver = deficits[0];
        if (donor.branch_id !== receiver.branch_id) {
          const donorSafetyKeep = Math.max(donor.low_stock_threshold, Math.ceil(donor.daily_velocity * 14));
          const maxTransferable = Math.max(0, Math.floor(donor.available_quantity - donorSafetyKeep));
          const hasDemandHistory = receiver.sold_30d >= 3;
          const expectedDemand14d = hasDemandHistory ? Math.ceil(receiver.daily_velocity * 14) : null;
          const targetNeeded = Math.max(
            receiver.low_stock_threshold * 2 - receiver.available_quantity,
            expectedDemand14d !== null ? expectedDemand14d - receiver.available_quantity : 0
          );
          const recommendedQty = Math.min(maxTransferable, Math.max(1, Math.ceil(targetNeeded)));

          if (recommendedQty > 0) {
            suggestions.push({
              suggestion_id: `sug-${p.id}-${donor.branch_id}-${receiver.branch_id}`,
              product_id: p.id,
              product_name: p.name_uz || p.nameUz || p.name || p.id,
              unit: p.unit || 'dona',
              from_branch_id: donor.branch_id,
              from_branch_name: donor.branch_name,
              from_available_qty: donor.available_quantity,
              from_reserved_qty: donor.reserved_quantity,
              from_min_threshold: donor.low_stock_threshold,
              to_branch_id: receiver.branch_id,
              to_branch_name: receiver.branch_name,
              to_available_qty: receiver.available_quantity,
              to_reserved_qty: receiver.reserved_quantity,
              to_min_threshold: receiver.low_stock_threshold,
              to_daily_velocity: receiver.daily_velocity,
              to_expected_demand_14d: expectedDemand14d,
              recommended_qty: recommendedQty,
              confidence: hasDemandHistory ? 'HIGH' : 'MEDIUM',
              reason:
                `${receiver.branch_name} filialida mavjud qoldiq (${receiver.available_quantity}) minimal chegaradan (${receiver.low_stock_threshold}) past; ` +
                `${donor.branch_name} omborida zaxiradan tashqari ${maxTransferable} ${p.unit || 'dona'} mavjud (band qilingan ${donor.reserved_quantity} saqlanadi).`,
              advisory_only: true,
            });
          }
        }
      }
    }
  }

  const allTransfers = db.getBranchStockTransfers();
  const visibleSet = new Set(visibleBranches.map((b) => b.id));
  const activeTransfers = allTransfers.filter(
    (t) =>
      ['DRAFT', 'PENDING', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(t.status) &&
      (authz.isSuperAdmin || visibleSet.has(t.from_branch_id) || visibleSet.has(t.to_branch_id))
  );

  let incomingPeriodVal = 0;
  for (const b of visibleBranches) {
    incomingPeriodVal += computeBranchInventoryMetrics(b.id, todayYmd, todayYmd).incomingValue;
  }

  productRows.sort((a, b) => b.out_of_stock_branches_count - a.out_of_stock_branches_count || b.low_stock_branches_count - a.low_stock_branches_count);
  suggestions.sort((a, b) => (a.to_available_qty - b.to_available_qty) || b.recommended_qty - a.recommended_qty);

  return {
    allowed: true,
    data: {
      success: true,
      summary: {
        total_skus: productRows.length,
        total_units: Number(totalUnits.toFixed(2)),
        total_stock_value: Math.round(totalStockValue),
        low_stock_positions_count: lowPositions,
        out_of_stock_positions_count: outPositions,
        slow_moving_positions_count: slowPositions,
        overstocked_positions_count: overPositions,
        active_transfers_count: activeTransfers.length,
        incoming_receipts_period_value: Math.round(incomingPeriodVal),
      },
      products: productRows,
      active_transfers: activeTransfers,
      transfer_suggestions: suggestions,
    },
  };
}

// =========================================================================
// 7. SMART ALERTS & ANOMALY DETECTION (DEDUPLICATED + TELEGRAM DISPATCH)
// =========================================================================

async function dispatchSmartAlertToTelegram(alert: HqSmartAlertItem): Promise<boolean> {
  try {
    if (!botService.getBotToken()) return false;
    const settings = db.getSuperAdminNotificationSettings();
    if (settings.categories?.branches?.enabled === false) return false;
    const adminIds = adminBotService.getAdminIds().filter((id) => /^\d+$/.test(String(id).trim()));
    if (adminIds.length === 0) return false;

    const text =
      `🚨 <b>SAHAR.UZ HQ Ogohlantirish [${alert.severity}]</b>\n` +
      `🏪 Filial: <b>${alert.branch_name}</b>\n` +
      `📌 ${alert.title}\n` +
      `ℹ️ ${alert.message}\n` +
      `🕒 ${alert.last_detected_at}`;

    let anySent = false;
    for (const chatId of adminIds) {
      const res = await botService
        .sendMessage({ chat_id: chatId, text, parse_mode: 'HTML' })
        .catch(() => ({ ok: false }));
      if (res?.ok) anySent = true;
    }
    return anySent;
  } catch {
    return false;
  }
}

export async function evaluateHqSmartAlerts(
  actor: AdminUser | undefined | null,
  options?: { dispatchTelegram?: boolean }
): Promise<{ allowed: boolean; statusCode?: number; error?: string; data?: HqAlertsResponse }> {
  const authz = getAuthorizedBranchesForActor(actor, undefined, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const rules = db.getHqAlertRules();
  const ruleByKey = new Map(rules.map((r) => [r.rule_key, r]));
  const todayYmd = getTashkentDateString();
  const yesterdayYmd = shiftYmd(todayYmd, -1);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  const existingAlerts = db.getHqAlertEvents();
  const existingBySig = new Map(existingAlerts.map((a) => [a.dedup_signature, a]));

  const maybeEmit = async (candidate: {
    rule: HqAlertRuleConfig;
    branch: Branch;
    windowKey: string;
    title: string;
    message: string;
    supporting_details: Record<string, string | number | boolean | null>;
  }) => {
    const sig = `${candidate.rule.rule_key}:${candidate.branch.id}:${candidate.windowKey}`;
    const prev = existingBySig.get(sig);
    const cooldownMs = Math.max(1, candidate.rule.cooldown_minutes) * 60000;

    if (prev) {
      const lastMs = new Date(prev.last_detected_at).getTime();
      const withinCooldown = !isNaN(lastMs) && nowMs - lastMs < cooldownMs;
      if (withinCooldown) {
        // Deduplicated: update occurrence counter & timestamp without creating duplicate alert or spamming Telegram
        const updated: HqSmartAlertItem = {
          ...prev,
          message: candidate.message,
          supporting_details: candidate.supporting_details,
          occurrence_count: (prev.occurrence_count || 1) + 1,
          last_detected_at: nowIso,
        };
        db.upsertHqAlertEvent(updated);
        existingBySig.set(sig, updated);
        return;
      }
    }

    let tgSent = false;
    const alertObj: HqSmartAlertItem = {
      id: prev?.id || `hqa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dedup_signature: sig,
      category: candidate.rule.category,
      rule_key: candidate.rule.rule_key,
      severity: candidate.rule.severity,
      branch_id: candidate.branch.id,
      branch_name: candidate.branch.name,
      title: candidate.title,
      message: candidate.message,
      supporting_details: candidate.supporting_details,
      status: 'ACTIVE',
      telegram_dispatched: prev?.telegram_dispatched || false,
      occurrence_count: prev ? (prev.occurrence_count || 1) + 1 : 1,
      first_detected_at: prev?.first_detected_at || nowIso,
      last_detected_at: nowIso,
      acknowledged_at: null,
      acknowledged_by: null,
    };

    if (options?.dispatchTelegram && candidate.rule.notify_telegram && !prev) {
      tgSent = await dispatchSmartAlertToTelegram(alertObj);
      alertObj.telegram_dispatched = tgSent;
    }

    db.upsertHqAlertEvent(alertObj);
    existingBySig.set(sig, alertObj);
  };

  for (const b of authz.allVisibleBranches) {
    const todaySum = db.computeBranchFinancialSummary(b.id, todayYmd, todayYmd);
    const yestSum = db.computeBranchFinancialSummary(b.id, yesterdayYmd, yesterdayYmd);
    const inv = computeBranchInventoryMetrics(b.id, todayYmd, todayYmd);
    const pendingOrders = getBranchPendingOrdersCount(b.id, shiftYmd(todayYmd, -6), todayYmd);

    // 1. SALES drop vs yesterday
    const rSales = ruleByKey.get('sales_drop_vs_prev_pct');
    if (rSales?.enabled && yestSum.net_sales > 0) {
      const dropPct = ((yestSum.net_sales - todaySum.net_sales) / yestSum.net_sales) * 100;
      if (dropPct >= rSales.threshold_value) {
        await maybeEmit({
          rule: rSales,
          branch: b,
          windowKey: todayYmd,
          title: `${b.name}: savdo ${dropPct.toFixed(1)}% ga pasaydi`,
          message: `Bugungi sof savdo (${todaySum.net_sales.toLocaleString('en-US')} UZS) kechagiga (${yestSum.net_sales.toLocaleString('en-US')} UZS) nisbatan ${dropPct.toFixed(1)}% past.`,
          supporting_details: {
            today_net_sales: todaySum.net_sales,
            yesterday_net_sales: yestSum.net_sales,
            drop_pct: Number(dropPct.toFixed(1)),
            threshold_pct: rSales.threshold_value,
          },
        });
      }
    }

    // 2. INVENTORY out-of-stock
    const rOut = ruleByKey.get('out_of_stock_count_max');
    if (rOut?.enabled && inv.outOfStockCount >= rOut.threshold_value) {
      await maybeEmit({
        rule: rOut,
        branch: b,
        windowKey: todayYmd,
        title: `${b.name}: ${inv.outOfStockCount} ta mahsulot tugagan`,
        message: `Filial omborida ${inv.outOfStockCount} ta SKU tugagan (chegara: ${rOut.threshold_value} SKU).`,
        supporting_details: { out_of_stock_count: inv.outOfStockCount, threshold: rOut.threshold_value },
      });
    }

    // 3. INVENTORY low-stock
    const rLow = ruleByKey.get('low_stock_count_max');
    if (rLow?.enabled && inv.lowStockCount >= rLow.threshold_value) {
      await maybeEmit({
        rule: rLow,
        branch: b,
        windowKey: todayYmd,
        title: `${b.name}: ${inv.lowStockCount} ta mahsulot kam qoldi`,
        message: `Filial omborida ${inv.lowStockCount} ta SKU minimal zaxira chegarasidan past.`,
        supporting_details: { low_stock_count: inv.lowStockCount, threshold: rLow.threshold_value },
      });
    }

    // 4. ORDERS cancel rate
    const rCancel = ruleByKey.get('order_cancel_rate_pct_max');
    const totalOrdDenom = todaySum.online_orders_count + todaySum.cancelled_orders_count;
    if (rCancel?.enabled && totalOrdDenom >= 2) {
      const cancelRate = (todaySum.cancelled_orders_count / totalOrdDenom) * 100;
      if (cancelRate >= rCancel.threshold_value) {
        await maybeEmit({
          rule: rCancel,
          branch: b,
          windowKey: todayYmd,
          title: `${b.name}: bekor qilish darajasi ${cancelRate.toFixed(1)}%`,
          message: `Bugun ${todaySum.cancelled_orders_count}/${totalOrdDenom} buyurtma bekor qilingan.`,
          supporting_details: {
            cancelled: todaySum.cancelled_orders_count,
            total: totalOrdDenom,
            cancel_rate_pct: Number(cancelRate.toFixed(1)),
          },
        });
      }
    }

    // 5. FINANCE cash discrepancy
    const rCash = ruleByKey.get('cash_discrepancy_abs_uzs_max');
    const absDisc = Math.abs(todaySum.cash_register.discrepancy || 0);
    if (rCash?.enabled && absDisc >= rCash.threshold_value) {
      await maybeEmit({
        rule: rCash,
        branch: b,
        windowKey: todayYmd,
        title: `${b.name}: kassa tafovuti ${absDisc.toLocaleString('en-US')} UZS`,
        message: `POS smenalarida ${todaySum.cash_register.discrepancy.toLocaleString('en-US')} UZS farq qayd etildi.`,
        supporting_details: { discrepancy_uzs: todaySum.cash_register.discrepancy, threshold_uzs: rCash.threshold_value },
      });
    }

    // 6. FINANCE low profit margin (only if reliable!)
    const rMargin = ruleByKey.get('net_profit_margin_pct_min');
    const gpRel = isGrossProfitReliable(todaySum.gross_sales, todaySum.cogs_known_coverage_pct, todaySum.cogs_total);
    const npRel = isNetProfitReliable(gpRel, b.id, todayYmd, todayYmd, todaySum.gross_sales);
    if (rMargin?.enabled && npRel && todaySum.net_sales > 0) {
      const margin = (todaySum.net_profit / todaySum.net_sales) * 100;
      if (margin < rMargin.threshold_value) {
        await maybeEmit({
          rule: rMargin,
          branch: b,
          windowKey: todayYmd,
          title: `${b.name}: past foyda marjasi (${margin.toFixed(1)}%)`,
          message: `Bugungi sof foyda marjasi (${margin.toFixed(1)}%) minimal chegaradan (${rMargin.threshold_value}%) past.`,
          supporting_details: {
            net_sales: todaySum.net_sales,
            net_profit: todaySum.net_profit,
            margin_pct: Number(margin.toFixed(1)),
          },
        });
      }
    }

    // 7. OPERATIONS pending orders backlog
    const rPending = ruleByKey.get('pending_orders_backlog_max');
    if (rPending?.enabled && pendingOrders >= rPending.threshold_value) {
      await maybeEmit({
        rule: rPending,
        branch: b,
        windowKey: todayYmd,
        title: `${b.name}: ${pendingOrders} ta kutilayotgan buyurtma`,
        message: `Filialda ${pendingOrders} ta faol buyurtma yakunlanishini kutmoqda.`,
        supporting_details: { pending_orders: pendingOrders, threshold: rPending.threshold_value },
      });
    }
  }

  return getHqAlertsState(actor);
}

export function getHqAlertsState(
  actor: AdminUser | undefined | null
): { allowed: boolean; statusCode?: number; error?: string; data?: HqAlertsResponse } {
  const authz = getAuthorizedBranchesForActor(actor, undefined, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const visibleSet = new Set(authz.allVisibleBranches.map((b) => b.id));
  const rules = db.getHqAlertRules();
  const alerts = db
    .getHqAlertEvents()
    .filter((a) => authz.isSuperAdmin || visibleSet.has(a.branch_id));

  const activeAlerts = alerts.filter((a) => a.status === 'ACTIVE');

  return {
    allowed: true,
    data: {
      success: true,
      rules,
      alerts,
      counts: {
        active: activeAlerts.length,
        critical: activeAlerts.filter((a) => a.severity === 'CRITICAL').length,
        high: activeAlerts.filter((a) => a.severity === 'HIGH').length,
        medium: activeAlerts.filter((a) => a.severity === 'MEDIUM').length,
      },
    },
  };
}

// =========================================================================
// 8. SAHAR AI BUSINESS ANALYST (GROUNDED, READ-ONLY ADVISORY)
// =========================================================================

function buildDeterministicAiInsights(
  overview: HqGlobalOverviewResponse,
  comparison: HqBranchComparisonResponse,
  ranking: HqBranchRankingResponse,
  invIntel: HqCentralizedInventoryResponse,
  question?: string
): { executive_summary: string; insights: HqAiInsightItem[] } {
  const periodLabel = `${overview.period.startDate} .. ${overview.period.endDate}`;
  const insights: HqAiInsightItem[] = [];

  // 1. Sales vs Margin insight (Never confuse revenue with profit)
  if (comparison.branches.length > 0) {
    const topSalesBranch = [...comparison.branches].sort((a, b) => b.sales.net_sales - a.sales.net_sales)[0];
    if (topSalesBranch) {
      const marginText =
        topSalesBranch.finance.profit_margin_pct !== null
          ? `${topSalesBranch.finance.profit_margin_pct}%`
          : 'Tannarx/xarajat to‘liq emas';
      insights.push({
        id: `ai-ins-sales-${topSalesBranch.branch_id}`,
        category: 'FINANCE',
        severity: topSalesBranch.finance.profit_margin_pct !== null && topSalesBranch.finance.profit_margin_pct < 8 ? 'HIGH' : 'LOW',
        finding: `${topSalesBranch.branch_name} eng yuqori sof savdo hajmini (${topSalesBranch.sales.net_sales.toLocaleString('en-US')} UZS) qayd etdi.`,
        branch_id: topSalesBranch.branch_id,
        branch_name: topSalesBranch.branch_name,
        reporting_period: periodLabel,
        supporting_metrics: [
          { label: 'Sof savdo', value: `${topSalesBranch.sales.net_sales.toLocaleString('en-US')} UZS` },
          { label: 'Yalpi foyda', value: topSalesBranch.finance.gross_profit_reliable ? `${topSalesBranch.finance.gross_profit.toLocaleString('en-US')} UZS` : 'Ishonchsiz (COGS yetarli emas)' },
          { label: 'Sof foyda marjasi', value: marginText },
        ],
        confidence_and_limitations: `COGS qamrovi: ${topSalesBranch.finance.cogs_coverage_pct}%. Daromad foydadan qat’iy ajratilgan.`,
        suggested_action:
          topSalesBranch.finance.profit_margin_pct !== null && topSalesBranch.finance.profit_margin_pct < 10
            ? 'Yuqori savdo hajmiga qaramay chegirmalar va operatsion xarajatlarni qayta ko‘rib chiqing.'
            : 'Muvaffaqiyatli mahsulot assortimenti tajribasini boshqa filiallarga tatbiq eting.',
        advisory_only: true,
      });
    }
  }

  // 2. Inventory transfer / low stock advisory insight
  if (invIntel.transfer_suggestions.length > 0) {
    const topSug = invIntel.transfer_suggestions[0];
    insights.push({
      id: `ai-ins-inv-${topSug.product_id}`,
      category: 'INVENTORY',
      severity: topSug.to_available_qty === 0 ? 'HIGH' : 'MEDIUM',
      finding: `${topSug.to_branch_name} filialida "${topSug.product_name}" qoldig‘i (${topSug.to_available_qty} ${topSug.unit}) minimal chegaradan past.`,
      branch_id: topSug.to_branch_id,
      branch_name: topSug.to_branch_name,
      reporting_period: periodLabel,
      supporting_metrics: [
        { label: 'Qabul qiluvchi mavjud qoldiq', value: `${topSug.to_available_qty} ${topSug.unit}` },
        { label: 'Donordan mavjud qoldiq', value: `${topSug.from_available_qty} ${topSug.unit} (${topSug.from_branch_name})` },
        { label: 'Tavsiya etilgan miqdor', value: `${topSug.recommended_qty} ${topSug.unit}` },
      ],
      confidence_and_limitations: `${topSug.confidence} ishonchlilik — band qilingan zaxira (${topSug.from_reserved_qty}) hisobga olingan.`,
      suggested_action: `${topSug.from_branch_name} filialidan ${topSug.to_branch_name} filialiga ${topSug.recommended_qty} ${topSug.unit} transfer qoralamasini oching (avtomatik bajarilmaydi).`,
      advisory_only: true,
    });
  }

  // 3. Cancellation / operations check
  const highCancelBranch = comparison.branches.find((b) => {
    const denom = b.orders.total_orders + b.orders.cancelled_orders;
    return denom > 0 && (b.orders.cancelled_orders / denom) * 100 >= 15;
  });
  if (highCancelBranch) {
    const denom = highCancelBranch.orders.total_orders + highCancelBranch.orders.cancelled_orders;
    const pct = ((highCancelBranch.orders.cancelled_orders / denom) * 100).toFixed(1);
    insights.push({
      id: `ai-ins-ops-${highCancelBranch.branch_id}`,
      category: 'OPERATIONS',
      severity: 'HIGH',
      finding: `${highCancelBranch.branch_name} filialida buyurtmalarni bekor qilish darajasi ${pct}% ga yetdi.`,
      branch_id: highCancelBranch.branch_id,
      branch_name: highCancelBranch.branch_name,
      reporting_period: periodLabel,
      supporting_metrics: [
        { label: 'Bekor qilingan', value: `${highCancelBranch.orders.cancelled_orders} ta` },
        { label: 'Jami buyurtmalar', value: `${denom} ta` },
      ],
      confidence_and_limitations: 'Haqiqiy buyurtma holatlaridan hisoblandi.',
      suggested_action: 'Bekor qilish sabablarini (ombor yetishmovchiligi yoki kechikish) filial menejeri bilan tekshiring.',
      advisory_only: true,
    });
  }

  // 4. Ranking summary
  const topRank = ranking.rankings.find((r) => r.rank === 1);
  if (topRank) {
    insights.push({
      id: `ai-ins-rank-${topRank.branch_id}`,
      category: 'SALES',
      severity: 'LOW',
      finding: `Adolatli reytingda #1 o‘rin: ${topRank.branch_name} (${topRank.overall_score} ball).`,
      branch_id: topRank.branch_id,
      branch_name: topRank.branch_name,
      reporting_period: periodLabel,
      supporting_metrics: [
        { label: 'Umumiy ball', value: `${topRank.overall_score} / 100` },
        { label: 'Ma’lumot to‘liqligi', value: `${topRank.data_completeness_pct}%` },
        { label: 'Kunlik o‘rtacha savdo', value: `${topRank.normalization_context.normalized_daily_sales.toLocaleString('en-US')} UZS` },
      ],
      confidence_and_limitations: 'Savdo hajmiga emas, normallashtirilgan KPI ko‘rsatkichlariga asoslangan.',
      suggested_action: 'Boshqa filiallarda past ball olgan ko‘rsatkichlar bo‘yicha maqsadli reja belgilang.',
      advisory_only: true,
    });
  }

  const executive_summary = question
    ? `Savol: "${question}". ${periodLabel} davri bo‘yicha ${overview.kpis.total_branches} ta filial tahlil qilindi: jami sof savdo ${overview.kpis.net_sales.toLocaleString('en-US')} UZS, jami buyurtma va cheklar ${overview.kpis.total_orders} ta${overview.kpis.net_profit_reliable ? `, sof foyda ${overview.kpis.net_profit.toLocaleString('en-US')} UZS` : ' (sof foyda ma’lumotlari to‘liq emas)'}. Barcha xulosalar faqat maslahat xarakterida.`
    : `${periodLabel} davrida jami ${overview.kpis.total_branches} ta filial bo‘yicha sof savdo ${overview.kpis.net_sales.toLocaleString('en-US')} UZS, tranzaksiyalar ${overview.kpis.total_orders} ta va ombor qiymati ${overview.kpis.inventory_value.toLocaleString('en-US')} UZS ni tashkil etdi.`;

  return { executive_summary, insights };
}

export async function runHqAiBusinessAnalyst(
  actor: AdminUser | undefined | null,
  params?: { preset?: string; startDate?: string; endDate?: string; question?: string; branchIds?: string[] }
): Promise<{ allowed: boolean; statusCode?: number; error?: string; data?: HqAiAnalysisResponse }> {
  const ovRes = buildHqGlobalOverview(actor, params);
  if (!ovRes.allowed || !ovRes.data) {
    return { allowed: false, statusCode: ovRes.statusCode, error: ovRes.error };
  }
  const cmpRes = buildHqBranchComparison(actor, params);
  const rankRes = buildHqBranchRanking(actor, params);
  const invRes = buildHqCentralizedInventory(actor);

  const overview = ovRes.data;
  const comparison = cmpRes.data!;
  const ranking = rankRes.data!;
  const invIntel = invRes.data!;

  const fallback = buildDeterministicAiInsights(overview, comparison, ranking, invIntel, params?.question);

  // Use Gemini API server-side when GEMINI_API_KEY is available (read-only structured analysis)
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey && process.env.SAHAR_HQ_AI_OFFLINE !== 'true') {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const groundedContext = {
        period: overview.period,
        global_kpis: overview.kpis,
        branches: comparison.branches.map((b) => ({
          branch_id: b.branch_id,
          branch_name: b.branch_name,
          sales: b.sales,
          orders: b.orders,
          finance: b.finance,
          inventory: b.inventory,
          customers: b.customers,
        })),
        rankings: ranking.rankings.map((r) => ({
          branch_id: r.branch_id,
          branch_name: r.branch_name,
          rank: r.rank,
          overall_score: r.overall_score,
          completeness_pct: r.data_completeness_pct,
        })),
        top_transfer_suggestions: invIntel.transfer_suggestions.slice(0, 5),
      };

      const promptText = `Siz SAHAR AI Business Analyst — SAHAR.UZ chakana savdo tarmog‘i boshqaruv tahlilchisisiz.
QAT’IY QOIDALAR:
1. Faqat quyidagi JSON faktlariga tayaning. Hech qachon raqam to‘qimang!
2. Daromad (net_sales) ni foyda (gross_profit / net_profit) bilan adashtirmang. Agar profit_margin_pct null yoki reliable false bo‘lsa, ma’lumot cheklanganini yozing.
3. Hech qanday bazani o‘zgartirish amali yo‘q — barcha tavsiyalar faqat maslahat (advisory) shaklida bo‘lsin.
4. O‘zbek tilida qisqa, aniq, rahbarlar uchun professional javob bering.
${params?.question ? `\nRahbar savoli: ${params.question}\n` : ''}
Haqiqiy ma’lumotlar:
${JSON.stringify(groundedContext)}`;

      const modelName = 'gemini-4-hydrogen';
      const resp = await ai.models.generateContent({
        model: modelName,
        contents: promptText,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executive_summary: { type: Type.STRING },
              insights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    finding: { type: Type.STRING },
                    branch_id: { type: Type.STRING },
                    branch_name: { type: Type.STRING },
                    supporting_metrics: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          value: { type: Type.STRING },
                        },
                        required: ['label', 'value'],
                      },
                    },
                    confidence_and_limitations: { type: Type.STRING },
                    suggested_action: { type: Type.STRING },
                  },
                  required: ['category', 'severity', 'finding', 'branch_id', 'branch_name', 'supporting_metrics', 'confidence_and_limitations', 'suggested_action'],
                },
              },
            },
            required: ['executive_summary', 'insights'],
          },
        },
      });

      const parsed = JSON.parse(resp.text || '{}');
      if (parsed?.executive_summary && Array.isArray(parsed?.insights) && parsed.insights.length > 0) {
        const periodLabel = `${overview.period.startDate} .. ${overview.period.endDate}`;
        const formattedInsights: HqAiInsightItem[] = parsed.insights.map((ins: any, i: number) => ({
          id: `ai-gem-${i}-${ins.branch_id || 'all'}`,
          category: ['SALES', 'FINANCE', 'INVENTORY', 'CUSTOMERS', 'OPERATIONS'].includes(ins.category)
            ? ins.category
            : 'OPERATIONS',
          severity: ['HIGH', 'MEDIUM', 'LOW'].includes(ins.severity) ? ins.severity : 'MEDIUM',
          finding: String(ins.finding || ''),
          branch_id: String(ins.branch_id || 'ALL'),
          branch_name: String(ins.branch_name || 'Barcha filiallar'),
          reporting_period: periodLabel,
          supporting_metrics: Array.isArray(ins.supporting_metrics) ? ins.supporting_metrics : [],
          confidence_and_limitations: String(ins.confidence_and_limitations || ''),
          suggested_action: String(ins.suggested_action || ''),
          advisory_only: true,
        }));

        return {
          allowed: true,
          data: {
            success: true,
            advisory_only: true,
            period: overview.period,
            question: params?.question,
            executive_summary: String(parsed.executive_summary),
            insights: formattedInsights,
            model_used: modelName,
            generated_at: new Date().toISOString(),
          },
        };
      }
    } catch {
      // Safe deterministic grounded fallback
    }
  }

  return {
    allowed: true,
    data: {
      success: true,
      advisory_only: true,
      period: overview.period,
      question: params?.question,
      executive_summary: fallback.executive_summary,
      insights: fallback.insights,
      model_used: 'deterministic-evidence-analyzer',
      generated_at: new Date().toISOString(),
    },
  };
}

// =========================================================================
// 9. MANAGEMENT REPORTS & CSV / EXCEL / PDF EXPORT
// =========================================================================

export function buildHqManagementReport(
  actor: AdminUser | undefined | null,
  params: {
    reportType: HqManagementReportType;
    preset?: string;
    startDate?: string;
    endDate?: string;
    branchIds?: string[];
  }
): { allowed: boolean; statusCode?: number; error?: string; data?: HqManagementReportResponse } {
  const authz = getAuthorizedBranchesForActor(actor, params.branchIds, false);
  if (!authz.allowed) {
    return { allowed: false, statusCode: authz.statusCode, error: authz.error };
  }

  const period = resolveHqPeriodMeta(params.preset, params.startDate, params.endDate);
  const reportType = params.reportType || 'daily_consolidated';
  const branches = authz.selectedBranches;

  const cmp = buildHqBranchComparison(actor, params).data!;
  let title = 'SAHAR.UZ Boshqaruv Hisoboti';
  let summary_lines: string[] = [];
  let columns: HqManagementReportResponse['columns'] = [];
  let rows: HqManagementReportResponse['rows'] = [];

  if (reportType === 'daily_consolidated' || reportType === 'branch_comparison' || reportType === 'branch_performance') {
    title =
      reportType === 'daily_consolidated'
        ? 'Kunlik Jamlangan Hisobot (Consolidated)'
        : reportType === 'branch_comparison'
        ? 'Filiallar Taqqoslash Hisoboti'
        : 'Filiallar Samaradorligi Hisoboti';
    columns = [
      { key: 'rank', header: '#', align: 'right' },
      { key: 'branch_name', header: 'Filial' },
      { key: 'orders_total', header: 'Onlayn + POS', align: 'right' },
      { key: 'gross_sales', header: 'Yalpi savdo (UZS)', align: 'right' },
      { key: 'net_sales', header: 'Sof savdo (UZS)', align: 'right' },
      { key: 'gross_profit', header: 'Yalpi foyda (UZS)', align: 'right' },
      { key: 'net_profit', header: 'Sof foyda (UZS)', align: 'right' },
      { key: 'profit_margin_pct', header: 'Marja (%)' },
    ];
    rows = cmp.branches.map((b) => ({
      rank: b.rank_by_net_sales,
      branch_name: b.branch_name,
      orders_total: b.orders.total_orders + b.pos.total_pos_transactions,
      gross_sales: b.sales.gross_sales,
      net_sales: b.sales.net_sales,
      gross_profit: b.finance.gross_profit_reliable ? b.finance.gross_profit : 'Ishonchsiz',
      net_profit: b.finance.net_profit_reliable ? b.finance.net_profit : 'Ishonchsiz',
      profit_margin_pct: b.finance.profit_margin_pct !== null ? `${b.finance.profit_margin_pct}%` : 'Mavjud emas',
    }));
    const totNet = cmp.branches.reduce((s, b) => s + b.sales.net_sales, 0);
    const totOrd = cmp.branches.reduce((s, b) => s + b.orders.total_orders + b.pos.total_pos_transactions, 0);
    summary_lines = [`Davr: ${period.startDate} .. ${period.endDate} | Filiallar: ${rows.length} | Jami sof savdo: ${totNet.toLocaleString('en-US')} UZS | Tranzaksiyalar: ${totOrd}`];
  } else if (reportType === 'weekly' || reportType === 'monthly') {
    const gran = reportType === 'weekly' ? 'weekly' : 'monthly';
    title = reportType === 'weekly' ? 'Haftalik Dinamika Hisoboti' : 'Oylik Dinamika Hisoboti';
    const tr = buildHqBranchTrends(actor, {
      granularity: gran,
      preset: reportType === 'weekly' ? 'this_month' : 'last_month',
      startDate: params.startDate,
      endDate: params.endDate,
      branchIds: params.branchIds,
    }).data!;
    columns = [
      { key: 'label', header: 'Davr' },
      { key: 'orders', header: 'Buyurtmalar & POS', align: 'right' },
      { key: 'sales', header: 'Sof savdo (UZS)', align: 'right' },
      { key: 'prev_sales', header: 'Oldingi davr (UZS)', align: 'right' },
      { key: 'gross_profit', header: 'Yalpi foyda (UZS)', align: 'right' },
      { key: 'net_profit', header: 'Sof foyda (UZS)', align: 'right' },
    ];
    rows = tr.buckets.map((bk) => ({
      label: bk.label,
      orders: bk.orders,
      sales: bk.sales,
      prev_sales: bk.prev_sales,
      gross_profit: bk.gross_profit,
      net_profit: bk.net_profit,
    }));
    summary_lines = [`Joriy davr sof savdo: ${tr.summary.current_sales.toLocaleString('en-US')} UZS | Oldingi davr: ${tr.summary.previous_sales.toLocaleString('en-US')} UZS`];
  } else if (reportType === 'inventory_movement') {
    title = 'Filiallar Ombor Harakati Hisoboti';
    columns = [
      { key: 'branch_name', header: 'Filial' },
      { key: 'stock_value', header: 'Ombor qiymati (UZS)', align: 'right' },
      { key: 'incoming_qty', header: 'Kirim miqdori', align: 'right' },
      { key: 'incoming_value', header: 'Kirim qiymati (UZS)', align: 'right' },
      { key: 'outgoing_qty', header: 'Chiqim miqdori', align: 'right' },
      { key: 'low_stock_items', header: 'Kam qolgan SKU', align: 'right' },
      { key: 'out_of_stock_items', header: 'Tugagan SKU', align: 'right' },
      { key: 'slow_moving_products', header: 'Sekin aylanuvchi', align: 'right' },
    ];
    rows = cmp.branches.map((b) => ({
      branch_name: b.branch_name,
      stock_value: b.inventory.stock_value_reliable ? b.inventory.stock_value : 'Ishonchsiz',
      incoming_qty: b.inventory.incoming_goods_qty,
      incoming_value: b.inventory.incoming_goods_value,
      outgoing_qty: b.inventory.outgoing_goods_qty,
      low_stock_items: b.inventory.low_stock_items,
      out_of_stock_items: b.inventory.out_of_stock_items,
      slow_moving_products: b.inventory.slow_moving_products,
    }));
    summary_lines = [`Davr: ${period.startDate} .. ${period.endDate} | Ombor harakati va qoldiq tahlili`];
  } else if (reportType === 'financial_performance') {
    title = 'Moliyaviy Natijalar (P&L) Hisoboti';
    columns = [
      { key: 'branch_name', header: 'Filial' },
      { key: 'gross_sales', header: 'Yalpi savdo', align: 'right' },
      { key: 'discounts', header: 'Chegirmalar', align: 'right' },
      { key: 'refunds', header: 'Qaytarishlar', align: 'right' },
      { key: 'net_sales', header: 'Sof savdo', align: 'right' },
      { key: 'cogs', header: 'Tannarx (COGS)', align: 'right' },
      { key: 'gross_profit', header: 'Yalpi foyda', align: 'right' },
      { key: 'expenses', header: 'Xarajatlar', align: 'right' },
      { key: 'net_profit', header: 'Sof foyda', align: 'right' },
    ];
    rows = cmp.branches.map((b) => ({
      branch_name: b.branch_name,
      gross_sales: b.sales.gross_sales,
      discounts: b.sales.discounts,
      refunds: b.sales.refunds,
      net_sales: b.sales.net_sales,
      cogs: b.finance.cost_of_goods_sold,
      gross_profit: b.finance.gross_profit_reliable ? b.finance.gross_profit : 'Ishonchsiz',
      expenses: b.finance.operating_expenses,
      net_profit: b.finance.net_profit_reliable ? b.finance.net_profit : 'Ishonchsiz',
    }));
    summary_lines = [`Davr: ${period.startDate} .. ${period.endDate} | Yalpi daromad foydadan qat’iy ajratilgan`];
  } else if (reportType === 'employee_activity') {
    title = 'Xodimlar va Kassirlar Faoliyati Hisoboti';
    columns = [
      { key: 'branch_name', header: 'Filial' },
      { key: 'employee_name', header: 'Xodim' },
      { key: 'role', header: 'Lavozim' },
      { key: 'pos_tx_count', header: 'POS cheklar', align: 'right' },
      { key: 'sales_total', header: 'Savdo summasi (UZS)', align: 'right' },
      { key: 'refunds_count', header: 'Qaytarishlar', align: 'right' },
    ];
    const defaultBrId = db.getDefaultBranchId();
    const branchSet = new Set(branches.map((b) => b.id));
    const branchNameMap = new Map(branches.map((b) => [b.id, b.name]));
    const posSales = (db.getOfflineSales() || []).filter(
      (s: any) =>
        !isTestRecord(s) &&
        s.status !== 'CANCELLED' &&
        branchSet.has(s.branch_id || defaultBrId) &&
        isInYmdRange(s.business_date || s.device_created_at || s.createdAt || s.created_at, period.startDate, period.endDate)
    );
    const empAgg = new Map<string, { branch_name: string; employee_name: string; role: string; count: number; sales: number; refunds: number }>();
    for (const s of posSales) {
      const brId = s.branch_id || defaultBrId;
      const eid = String(s.employee_id || s.cashierId || s.cashierName || 'unknown');
      const k = `${brId}::${eid}`;
      const prev = empAgg.get(k) || {
        branch_name: branchNameMap.get(brId) || brId,
        employee_name: s.employee_name_snapshot || s.cashierName || 'Kassir',
        role: 'Kassir',
        count: 0,
        sales: 0,
        refunds: 0,
      };
      prev.count++;
      prev.sales += Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
      if (s.status === 'REFUNDED' || s.status === 'PARTIALLY_REFUNDED') prev.refunds++;
      empAgg.set(k, prev);
    }
    rows = Array.from(empAgg.values()).map((r) => ({
      branch_name: r.branch_name,
      employee_name: r.employee_name,
      role: r.role,
      pos_tx_count: r.count,
      sales_total: Math.round(r.sales),
      refunds_count: r.refunds,
    }));
    summary_lines = [`Davr: ${period.startDate} .. ${period.endDate} | Faol kassirlar: ${rows.length}`];
  } else {
    // kpi_achievement
    title = 'KPI va Reja Bajarilishi Hisoboti';
    const tg = buildHqBranchTargets(actor, period.endDate.slice(0, 7)).data!;
    columns = [
      { key: 'branch_name', header: 'Filial' },
      { key: 'overall_pct', header: 'Umumiy bajarilish (%)', align: 'right' },
      { key: 'monthly_sales_target', header: 'Savdo rejasi (UZS)', align: 'right' },
      { key: 'monthly_sales_actual', header: 'Haqiqiy savdo (UZS)', align: 'right' },
      { key: 'monthly_sales_pct', header: 'Savdo (%)' },
    ];
    rows = tg.branches.map((b) => {
      const ms = b.metrics.find((m) => m.key === 'monthly_sales_target');
      return {
        branch_name: b.branch_name,
        overall_pct: b.overall_achievement_pct !== null ? `${b.overall_achievement_pct}%` : 'Belgilanmagan',
        monthly_sales_target: ms?.target ?? 'Belgilanmagan',
        monthly_sales_actual: ms?.actual ?? 0,
        monthly_sales_pct: ms?.achievement_pct !== null && ms?.achievement_pct !== undefined ? `${ms.achievement_pct}%` : '—',
      };
    });
    summary_lines = [`Oy: ${tg.period_key} | Filiallar: ${rows.length}`];
  }

  return {
    allowed: true,
    data: {
      success: true,
      report_type: reportType,
      title,
      period,
      summary_lines,
      columns,
      rows,
      generated_at: new Date().toISOString(),
    },
  };
}

function escapeCsvCell(v: unknown): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeXmlHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportHqReportToCsv(report: HqManagementReportResponse): string {
  const headerLine = report.columns.map((c) => escapeCsvCell(c.header)).join(',');
  const bodyLines = report.rows.map((r) => report.columns.map((c) => escapeCsvCell(r[c.key])).join(','));
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}

export function exportHqReportToExcelHtml(report: HqManagementReportResponse): string {
  const ths = report.columns.map((c) => `<th style="background:#10182B;color:#fff;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;">${escapeXmlHtml(c.header)}</th>`).join('');
  const trs = report.rows
    .map(
      (r) =>
        `<tr>${report.columns
          .map(
            (c) =>
              `<td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:${c.align === 'right' ? 'right' : 'left'};">${escapeXmlHtml(r[c.key])}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">` +
    `<head><meta charset="utf-8" /></head>` +
    `<body>` +
    `<h3>${escapeXmlHtml(report.title)}</h3>` +
    `<p>${escapeXmlHtml(report.summary_lines.join(' | '))}</p>` +
    `<table border="1" cellspacing="0" cellpadding="4"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>` +
    `</body></html>`
  );
}

export function exportHqReportToPdf(report: HqManagementReportResponse): Uint8Array {
  const cols = report.columns.slice(0, 9).map((c) => ({
    header: c.header.slice(0, 18),
    width: c.key === 'branch_name' || c.key === 'employee_name' ? 22 : 13,
    align: c.align || 'left',
  }));
  const rows = report.rows.map((r) =>
    report.columns.slice(0, 9).map((c) => {
      const val = r[c.key];
      return typeof val === 'number' ? val.toLocaleString('en-US') : String(val ?? '-');
    })
  );
  return buildTabularPdfBytes({
    title: `SAHAR.UZ - ${report.title}`,
    subtitle: `Davr: ${report.period.startDate} .. ${report.period.endDate} (Asia/Tashkent)`,
    summaryLines: report.summary_lines,
    columns: cols,
    rows,
  });
}

export { normalizeRole };
