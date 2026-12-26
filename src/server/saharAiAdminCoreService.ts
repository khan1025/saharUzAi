import { db } from '../services/database';
import { computeComprehensiveAnalytics } from './businessAnalyticsEngine';
import { runSystemIntelligenceAudit } from './saharAiReportsAndAudit';
import { hasAiPermission } from './saharAiPermissions';
import { normalizeRole } from './adminSecurity';
import { getTashkentDateString, getTashkentTimeString } from '../utils/tashkentDate';
import { superAdminNotificationEngine } from './superAdminNotificationEngine';
import { runAiTaskSchedulerOnce } from './saharAiOperationsService';
import {
  AiCommandCenterAlertItem,
  AiCommandCenterSummary,
  AiDailyBriefing,
  AiDailyBriefingConfig,
  AiReconciliationReport,
  AiRecommendationItem,
  AiSmartSearchHit,
  AiSmartSearchResult,
  AlertPriorityLevel,
  ReconciliationDiscrepancy,
  SmartSearchDomain,
  UserAuthContext,
} from './saharAiTypes';

let briefingSchedulerStarted = false;
let lastTaskReminderCheckMinute = '';

export function isDigitalAdminContext(authContext?: UserAuthContext): boolean {
  const role = normalizeRole(authContext?.userRole);
  return role === 'super_admin' || role === 'admin';
}

function getYesterdayTashkentDateString(): string {
  const todayStr = getTashkentDateString();
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) - 86400_000);
  return dt.toISOString().slice(0, 10);
}

const CYRILLIC_TO_LATIN_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '',
  э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

export function normalizeSearchString(input?: string): string {
  const raw = String(input || '')
    .toLowerCase()
    .replace(/[‘’`ʻ'"]/g, '')
    .trim();
  let transliterated = '';
  for (const ch of raw) {
    transliterated += CYRILLIC_TO_LATIN_MAP[ch] ?? ch;
  }
  return transliterated.replace(/[^a-z0-9\s.#-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function computePriorityOrder(p: AlertPriorityLevel): number {
  switch (p) {
    case 'CRITICAL': return 0;
    case 'HIGH': return 1;
    case 'MEDIUM': return 2;
    case 'LOW': return 3;
    default: return 4;
  }
}

function deduplicateAlerts(items: AiCommandCenterAlertItem[]): AiCommandCenterAlertItem[] {
  const seen = new Map<string, AiCommandCenterAlertItem>();
  for (const item of items) {
    const key = `${item.category}:${item.title.toLowerCase()}:${item.recordId || ''}`;
    const existing = seen.get(key);
    if (!existing || computePriorityOrder(item.priority) < computePriorityOrder(existing.priority)) {
      seen.set(key, item);
    }
  }
  return Array.from(seen.values()).sort((a, b) => computePriorityOrder(a.priority) - computePriorityOrder(b.priority));
}

export function getCommandCenterSummary(
  authContext: UserAuthContext,
  dateFilter?: string
): AiCommandCenterSummary {
  const today = getTashkentDateString();
  const effectiveDate = dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter) ? dateFilter : today;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // 1. Pending Approvals
  const allActions = db.getAiActionRequests();
  const pendingApprovals = allActions.filter((a) => {
    if (a.status !== 'PENDING') return false;
    if (new Date(a.expiresAt).getTime() < nowMs) {
      a.status = 'EXPIRED';
      db.upsertAiActionRequest(a);
      return false;
    }
    return true;
  });

  // 2. Pending Invoices
  const pendingInvoices = db
    .getAiSmartInvoices(100)
    .filter((inv) => ['ANALYZED', 'NEEDS_REVIEW', 'DUPLICATE_DETECTED', 'PENDING_APPROVAL'].includes(inv.status));

  // 3. Inventory Warnings
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.is_active !== false);
  const inventoryWarnings = products
    .map((p) => {
      const stock = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
      const threshold = Number((p as any).low_stock_threshold ?? (p as any).min_stock_threshold ?? 5);
      if (stock <= 0) {
        return {
          productId: p.id,
          name: p.name_uz || p.nameUz || 'Mahsulot',
          currentStock: stock,
          threshold,
          unit: p.unit || 'dona',
          severity: 'CRITICAL' as AlertPriorityLevel,
        };
      }
      if (stock <= threshold) {
        return {
          productId: p.id,
          name: p.name_uz || p.nameUz || 'Mahsulot',
          currentStock: stock,
          threshold,
          unit: p.unit || 'dona',
          severity: (stock <= 2 ? 'HIGH' : 'MEDIUM') as AlertPriorityLevel,
        };
      }
      return null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => computePriorityOrder(a.severity) - computePriorityOrder(b.severity))
    .slice(0, 40);

  // 4. Delayed Orders
  const activeOrders = db.getOrders().filter((o) => {
    const st = String(o.status || '').toLowerCase();
    return !st.includes('yetkazildi') && !st.includes('yetkazib berildi') && !st.includes('bekor') && !st.includes('yakunlan') && !st.includes('delivered') && !st.includes('cancelled') && !st.includes('refunded');
  });

  const delayedOrders = activeOrders
    .map((o) => {
      const createdTs = new Date(o.created_at || (o as any).createdAt || nowMs).getTime();
      const ageMinutes = Math.max(0, Math.round((nowMs - createdTs) / 60000));
      return {
        orderId: o.id,
        orderNumber: String(o.orderNumber || o.order_number || o.id),
        customerName: o.customer?.name || o.customerName || 'Mijoz',
        status: o.status,
        total: Number(o.total || 0),
        ageMinutes,
        createdAt: o.created_at || (o as any).createdAt || nowIso,
      };
    })
    .filter((o) => o.ageMinutes >= 45)
    .sort((a, b) => b.ageMinutes - a.ageMinutes)
    .slice(0, 25);

  // 5. Financial Warnings & System Health
  const systemAudit = runSystemIntelligenceAudit();
  const financialWarningsRaw: AiCommandCenterAlertItem[] = [];
  const analyticsToday = computeComprehensiveAnalytics(effectiveDate === today ? 'today' : 'custom', effectiveDate, effectiveDate);

  const zeroCostCount = products.filter((p) => !p.cost_price || p.cost_price <= 0).length;
  if (zeroCostCount > 0) {
    financialWarningsRaw.push({
      id: 'fin-zero-cost',
      priority: zeroCostCount > 10 ? 'HIGH' : 'MEDIUM',
      category: 'COST_COMPLETENESS',
      title: 'Tannarxi kiritilmagan faol mahsulotlar',
      details: `${zeroCostCount} ta faol mahsulotda tannarx (cost_price) 0 so‘m — foyda marjasi to‘liq hisoblanmayapti.`,
      count: zeroCostCount,
      targetTab: 'pricing',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  const lossProducts = products.filter((p) => (p.cost_price || 0) > 0 && p.price <= (p.cost_price || 0));
  if (lossProducts.length > 0) {
    financialWarningsRaw.push({
      id: 'fin-negative-margin',
      priority: 'CRITICAL',
      category: 'MARGIN_RISK',
      title: 'Zarar yoki nol foydali mahsulotlar',
      details: `${lossProducts.length} ta mahsulotning sotuv narxi tannarxdan past yoki teng (${lossProducts.slice(0, 3).map((p) => p.name_uz).join(', ')}).`,
      count: lossProducts.length,
      targetTab: 'pricing',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (!systemAudit.ssotCheck.consistent) {
    financialWarningsRaw.push({
      id: 'fin-ssot-diff',
      priority: 'HIGH',
      category: 'RECONCILIATION',
      title: 'Analytics va POS bugungi tushumida tafovut',
      details: `Tafovut: ${systemAudit.ssotCheck.differenceUzs.toLocaleString()} so‘m (Tekshiruv bo‘limida solishtirish mumkin).`,
      count: 1,
      targetTab: 'sahar_ai',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (analyticsToday.kpis.netProfit < 0) {
    financialWarningsRaw.push({
      id: 'fin-neg-profit',
      priority: 'HIGH',
      category: 'PROFITABILITY',
      title: `${effectiveDate} kunlik sof biznes foydasi manfiy`,
      details: `Tushum ${analyticsToday.kpis.grossRevenue.toLocaleString()} so‘m, xarajatlar hisobiga sof foyda ${analyticsToday.kpis.netProfit.toLocaleString()} so‘m.`,
      count: 1,
      targetTab: 'finance',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  // 6. Supplier Obligations
  const supplierObligations = db
    .getSuppliers()
    .filter((s) => Number(s.current_debt || 0) > 0)
    .map((s) => ({
      supplierId: s.id,
      name: s.name,
      currentDebt: Number(s.current_debt || 0),
      overdueDebt: Number((s as any).overdue_debt || 0),
      phone: s.phone,
    }))
    .sort((a, b) => b.currentDebt - a.currentDebt);

  // 7. Uncompleted & Overdue Tasks
  const currentHHMM = getTashkentTimeString().slice(0, 5);
  const allTasks = db.getAiTasks().map((t) => {
    if ((t.status === 'TODO' || t.status === 'IN_PROGRESS') && (t.dueDate < today || (t.dueDate === today && t.dueTime < currentHHMM))) {
      const updated = { ...t, status: 'OVERDUE' as const, updatedAt: nowIso };
      db.upsertAiTask(updated);
      return updated;
    }
    return t;
  });
  const uncompletedTasks = allTasks.filter((t) => t.status === 'TODO' || t.status === 'IN_PROGRESS' || t.status === 'OVERDUE');
  const overdueTasks = uncompletedTasks.filter((t) => t.status === 'OVERDUE');

  // 8. Combined Business Alerts (Deduplicated)
  const rawAlerts: AiCommandCenterAlertItem[] = [...financialWarningsRaw];

  if (pendingApprovals.length > 0) {
    rawAlerts.push({
      id: 'alert-pending-approvals',
      priority: 'HIGH',
      category: 'APPROVALS',
      title: 'Tasdiqlashni kutayotgan AI amallar',
      details: `${pendingApprovals.length} ta AI amal tasdiqlash kutilmoqda.`,
      count: pendingApprovals.length,
      targetTab: 'sahar_ai',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (pendingInvoices.length > 0) {
    rawAlerts.push({
      id: 'alert-pending-invoices',
      priority: 'HIGH',
      category: 'INVOICES',
      title: 'Tekshirilishi kerak bo‘lgan nakladnoy/hujjatlar',
      details: `${pendingInvoices.length} ta yuklangan nakladnoy kirim tasdiqlanishini kutmoqda.`,
      count: pendingInvoices.length,
      targetTab: 'intake',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  const outOfStockCount = inventoryWarnings.filter((w) => w.currentStock <= 0).length;
  if (outOfStockCount > 0) {
    rawAlerts.push({
      id: 'alert-out-of-stock',
      priority: 'CRITICAL',
      category: 'INVENTORY',
      title: 'Omborda tugagan mahsulotlar mavjud',
      details: `${outOfStockCount} ta mahsulot qoldig‘i 0 ga teng.`,
      count: outOfStockCount,
      targetTab: 'inventory',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (delayedOrders.length > 0) {
    rawAlerts.push({
      id: 'alert-delayed-orders',
      priority: 'HIGH',
      category: 'ORDERS',
      title: 'Kechikayotgan faol buyurtmalar',
      details: `${delayedOrders.length} ta buyurtma 45 daqiqadan ortiq vaqtdan beri yakunlanmagan.`,
      count: delayedOrders.length,
      targetTab: 'orders',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (overdueTasks.length > 0) {
    rawAlerts.push({
      id: 'alert-overdue-tasks',
      priority: 'HIGH',
      category: 'TASKS',
      title: 'Muddati o‘tgan vazifalar',
      details: `${overdueTasks.length} ta admin vazifasi belgilangan vaqtdan o‘tib ketgan.`,
      count: overdueTasks.length,
      targetTab: 'sahar_ai',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  if (systemAudit.posShiftChecks.staleOpenShiftsOver24h > 0) {
    rawAlerts.push({
      id: 'alert-stale-pos-shifts',
      priority: 'HIGH',
      category: 'POS',
      title: '24 soatdan ortiq ochiq qolgan kassa smenasi',
      details: `${systemAudit.posShiftChecks.staleOpenShiftsOver24h} ta smena Z-hisobot bilan yopilmagan.`,
      count: systemAudit.posShiftChecks.staleOpenShiftsOver24h,
      targetTab: 'cash_register',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  for (const anom of systemAudit.anomalies) {
    rawAlerts.push({
      id: anom.id,
      priority: anom.severity === 'CRITICAL' ? 'CRITICAL' : anom.severity === 'WARNING' ? 'MEDIUM' : 'LOW',
      category: anom.category,
      title: anom.title,
      details: anom.details,
      count: anom.affectedCount,
      targetTab: anom.category === 'STOCK' ? 'inventory' : anom.category === 'POS_SHIFT' ? 'cash_register' : 'sahar_ai',
      isSuperEngineTab: true,
      createdAt: nowIso,
    });
  }

  const businessAlerts = deduplicateAlerts(rawAlerts);
  const financialWarnings = deduplicateAlerts(financialWarningsRaw);

  // 9. Recommendations
  const recommendations: AiRecommendationItem[] = [];
  if (outOfStockCount > 0) {
    recommendations.push({
      id: 'rec-restock',
      priority: 'CRITICAL',
      title: 'Tugagan mahsulotlarga shoshilinch buyurtma tayyorlash',
      observation: `${outOfStockCount} ta mahsulot qoldig‘i tugagan, ${inventoryWarnings.length - outOfStockCount} tasi kam qoldiq chegarasida.`,
      supportingData: `Top xavf: ${inventoryWarnings.slice(0, 3).map((i) => `${i.name} (${i.currentStock} ${i.unit})`).join(', ')}`,
      businessImpact: 'Sotuv yo‘qolishi va mijozlar savatdan voz kechish xavfi yuqori.',
      recommendedAction: 'Smart Reordering bo‘limidan yetkazib beruvchiga xarid buyurtmasi (PO) loyihasini tayyorlang.',
      expectedResult: '[TAXMIN] 24-48 soatda javon zaxirasi tiklanadi.',
      isEstimate: true,
      targetTab: 'intake',
      isSuperEngineTab: true,
    });
  }
  if (lossProducts.length > 0) {
    recommendations.push({
      id: 'rec-margin-fix',
      priority: 'CRITICAL',
      title: 'Zarar bilan sotilayotgan narxlarni tuzatish',
      observation: `${lossProducts.length} ta mahsulot tannarxidan past narxda turibdi.`,
      supportingData: `${lossProducts.slice(0, 3).map((p) => `${p.name_uz}: ${p.price} <= ${p.cost_price}`).join('; ')}`,
      businessImpact: 'Har bir sotuv do‘konga bevosita zarar keltiradi.',
      recommendedAction: 'Narxlar Menejeri (Module 24) orqali tannarxdan kelib chiqib marjani tiklang.',
      expectedResult: 'Manfiy marja to‘liq bartaraf etiladi.',
      isEstimate: false,
      targetTab: 'pricing',
      isSuperEngineTab: true,
    });
  }
  if (supplierObligations.length > 0) {
    const totalDebt = supplierObligations.reduce((s, x) => s + x.currentDebt, 0);
    recommendations.push({
      id: 'rec-supplier-debt',
      priority: 'MEDIUM',
      title: 'Ta’minotchilar oldidagi kreditor qarzini rejalashtirish',
      observation: `${supplierObligations.length} ta ta’minotchi oldida jami ${totalDebt.toLocaleString()} so‘m qarz mavjud.`,
      supportingData: `Eng yirik: ${supplierObligations.slice(0, 2).map((s) => `${s.name} (${s.currentDebt.toLocaleString()} so‘m)`).join(', ')}`,
      businessImpact: 'To‘lov intizomi navbatdagi partiya narxiga chegirma olishga yordam beradi.',
      recommendedAction: 'Moliya bo‘limida to‘lov grafigini tasdiqlang.',
      expectedResult: 'Yetkazib berish uzluksizligi saqlanadi.',
      isEstimate: true,
      targetTab: 'suppliers',
      isSuperEngineTab: true,
    });
  }

  // 10. Recent AI Activities (filtered by role & optional date)
  const auditLogs = db
    .getAiAuditLogs(40)
    .filter((l) => !dateFilter || !/^\d{4}-\d{2}-\d{2}$/.test(dateFilter) || l.createdAt.startsWith(effectiveDate))
    .slice(0, 20);

  const criticalTotal =
    businessAlerts.filter((a) => a.priority === 'CRITICAL').length +
    overdueTasks.length;

  return {
    dateFilter: effectiveDate,
    lastSyncedAt: nowIso,
    counts: {
      pendingApprovals: pendingApprovals.length,
      pendingInvoices: pendingInvoices.length,
      businessAlerts: businessAlerts.length,
      inventoryWarnings: inventoryWarnings.length,
      delayedOrders: delayedOrders.length,
      financialWarnings: financialWarnings.length,
      supplierObligations: supplierObligations.length,
      uncompletedTasks: uncompletedTasks.length,
      overdueTasks: overdueTasks.length,
      recommendations: recommendations.length,
      criticalTotal,
    },
    pendingApprovals,
    businessAlerts,
    inventoryWarnings,
    delayedOrders,
    financialWarnings,
    supplierObligations,
    uncompletedTasks,
    recommendations,
    systemHealth: {
      status: systemAudit.status,
      ssotConsistent: systemAudit.ssotCheck.consistent,
      differenceUzs: systemAudit.ssotCheck.differenceUzs,
      anomaliesCount: systemAudit.anomalies.length,
      recentAiErrorsCount: systemAudit.securityChecks.recentAiErrorsCount,
    },
    recentAiActivities: auditLogs,
  };
}

export function generateDailyBriefing(
  authContext?: UserAuthContext,
  targetDate?: string
): AiDailyBriefing {
  const briefingDate = getTashkentDateString();
  const salesDate = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : getYesterdayTashkentDateString();

  const analytics = computeComprehensiveAnalytics('custom', salesDate, salesDate);
  const analytics7d = computeComprehensiveAnalytics('7d');
  const posReport = db.getPosDashboardReport({ date: salesDate });
  const returnsKpi = db.getReturnsKPI();

  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.is_active !== false);
  const zeroCostCount = products.filter((p) => !p.cost_price || p.cost_price <= 0).length;
  const outOfStockCount = products.filter((p) => Number(p.stock_quantity ?? p.stockQuantity ?? 0) <= 0).length;
  const lowStockCount = products.filter((p) => {
    const st = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
    return st > 0 && st <= Number((p as any).low_stock_threshold ?? 5);
  }).length;

  const cmd = getCommandCenterSummary(authContext || { userRole: 'admin', userId: 'scheduler', userName: 'Daily Scheduler' }, briefingDate);
  const supplierDebtTotal = cmd.supplierObligations.reduce((s, x) => s + x.currentDebt, 0);

  // Declining products (last 7d vs prior 7d)
  const orders = db.getOrders().filter((o) => !String(o.status).toLowerCase().includes('bekor') && !String(o.status).toLowerCase().includes('cancel'));
  const offline = db.getOfflineSales().filter((s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED');
  const nowMs = Date.now();
  const d7Ms = nowMs - 7 * 86400_000;
  const d14Ms = nowMs - 14 * 86400_000;

  const recentUnitsMap = new Map<string, number>();
  const priorUnitsMap = new Map<string, number>();
  for (const o of orders) {
    const t = new Date(o.created_at || (o as any).createdAt || 0).getTime();
    if (t < d14Ms) continue;
    const targetMap = t >= d7Ms ? recentUnitsMap : priorUnitsMap;
    for (const it of o.items || []) {
      const pid = String(it.product_id || it.productId || '');
      if (pid) targetMap.set(pid, (targetMap.get(pid) || 0) + Number(it.quantity || 0));
    }
  }
  for (const s of offline) {
    const t = new Date(s.device_created_at || s.createdAt || 0).getTime();
    if (t < d14Ms) continue;
    const targetMap = t >= d7Ms ? recentUnitsMap : priorUnitsMap;
    for (const it of s.items || []) {
      const pid = String(it.productId || '');
      if (pid) targetMap.set(pid, (targetMap.get(pid) || 0) + Number(it.quantity || 0));
    }
  }

  const decliningProducts = products
    .map((p) => {
      const recent = recentUnitsMap.get(p.id) || 0;
      const prior = priorUnitsMap.get(p.id) || 0;
      if (prior < 3) return null;
      const changePct = Math.round(((recent - prior) / prior) * 100);
      if (changePct > -20) return null;
      return {
        productId: p.id,
        name: p.name_uz || p.nameUz || 'Mahsulot',
        recentUnits: recent,
        priorUnits: prior,
        changePercent: changePct,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => a.changePercent - b.changePercent)
    .slice(0, 5);

  // Returns on target date
  const customerReturnsOnDate = db
    .getCustomerReturns()
    .returns.filter((r) => (r.createdAt || '').startsWith(salesDate) && r.workflowStatus !== 'REJECTED');
  const returnsCount = customerReturnsOnDate.length;
  const returnsAmount = customerReturnsOnDate.reduce((s, r) => s + Number(r.totalRefundAmount || 0), 0);

  const onlineSales = Math.round(posReport.online.realizedRevenue || 0);
  const offlineSales = Math.round(posReport.offline.revenue || 0);
  const yesterdayRevenue = Math.round(analytics.kpis.grossRevenue || 0);
  const yesterdayGrossProfit = Math.round(analytics.kpis.grossProfit || 0);
  const netProfitReliable = zeroCostCount === 0;
  const yesterdayNetProfit = netProfitReliable ? Math.round(analytics.kpis.netProfit || 0) : null;

  // Build exactly 5 top data-backed attention points
  const topAttentionPoints: AiDailyBriefing['topAttentionPoints'] = [];
  if (outOfStockCount > 0 || lowStockCount > 0) {
    topAttentionPoints.push({
      priority: outOfStockCount > 0 ? 'CRITICAL' : 'HIGH',
      text: `Ombor holati: ${outOfStockCount} ta mahsulot tugagan, ${lowStockCount} tasi kam qoldiqda — zaxira to‘ldirish zarur.`,
      targetTab: 'inventory',
    });
  }
  if (cmd.counts.pendingApprovals > 0 || cmd.counts.pendingInvoices > 0) {
    topAttentionPoints.push({
      priority: 'HIGH',
      text: `${cmd.counts.pendingApprovals} ta AI amal va ${cmd.counts.pendingInvoices} ta nakladnoy administrator tasdig‘ini kutmoqda.`,
      targetTab: 'sahar_ai',
    });
  }
  if (cmd.counts.delayedOrders > 0) {
    topAttentionPoints.push({
      priority: 'HIGH',
      text: `${cmd.counts.delayedOrders} ta faol buyurtma 45+ daqiqadan beri yakunlanmagan — kuryer/operator nazorati kerak.`,
      targetTab: 'orders',
    });
  }
  if (supplierDebtTotal > 0) {
    topAttentionPoints.push({
      priority: 'MEDIUM',
      text: `Ta’minotchilar oldidagi joriy kreditor qarzi ${supplierDebtTotal.toLocaleString()} so‘mni tashkil etadi.`,
      targetTab: 'suppliers',
    });
  }
  if (returnsCount > 0 || returnsKpi.pendingApprovalsCount > 0) {
    topAttentionPoints.push({
      priority: 'MEDIUM',
      text: `${salesDate} sanasida ${returnsCount} ta qaytarish (${returnsAmount.toLocaleString()} so‘m), kutilayotgan qaytarishlar: ${returnsKpi.pendingApprovalsCount} ta.`,
      targetTab: 'returns',
    });
  }
  if (!netProfitReliable) {
    topAttentionPoints.push({
      priority: 'MEDIUM',
      text: `${zeroCostCount} ta faol mahsulotda tannarx (cost_price) 0 bo‘lgani uchun sof foyda to‘liq aniq emas.`,
      targetTab: 'pricing',
    });
  }
  if (cmd.counts.overdueTasks > 0) {
    topAttentionPoints.push({
      priority: 'HIGH',
      text: `${cmd.counts.overdueTasks} ta vazifa muddati o‘tgan holatda.`,
      targetTab: 'sahar_ai',
    });
  }
  while (topAttentionPoints.length < 5) {
    if (topAttentionPoints.length === 0) {
      topAttentionPoints.push({
        priority: 'INFO',
        text: `${salesDate} sanasida jami savdo ${yesterdayRevenue.toLocaleString()} so‘m (${analytics.kpis.totalOrders} ta buyurtma) bo‘ldi.`,
        targetTab: 'overview',
      });
    } else if (decliningProducts.length > 0 && !topAttentionPoints.some((p) => p.text.includes('pasayish'))) {
      const topDec = decliningProducts[0];
      topAttentionPoints.push({
        priority: 'LOW',
        text: `Talab pasayishi: "${topDec.name}" oxirgi 7 kunda ${topDec.changePercent}% kamaydi (${topDec.priorUnits} -> ${topDec.recentUnits}).`,
        targetTab: 'products',
      });
    } else {
      topAttentionPoints.push({
        priority: 'INFO',
        text: `7 kunlik umumiy savdo ${Math.round(analytics7d.kpis.grossRevenue).toLocaleString()} so‘m — tizim holati: ${cmd.systemHealth.status}.`,
        targetTab: 'statistics',
      });
    }
  }

  const trimmedAttention = topAttentionPoints.slice(0, 5);
  const greetingHeadline = `Xayrli tong! SAHAR.UZ Kunlik Boshqaruv Brifingi (${briefingDate})`;

  const summaryMarkdown =
    `### 🌅 ${greetingHeadline}\n` +
    `**Tahlil sanasi (kechagi yakun):** \`${salesDate}\`\n\n` +
    `• **Jami tushum:** **${yesterdayRevenue.toLocaleString()} so‘m** (Online: ${onlineSales.toLocaleString()} | Offline POS: ${offlineSales.toLocaleString()})\n` +
    `• **Buyurtmalar / Cheklar:** ${analytics.kpis.totalOrders} ta (O‘rtacha chek: ${Math.round(analytics.kpis.averageCheck).toLocaleString()} so‘m)\n` +
    `• **Yalpi foyda:** ${yesterdayGrossProfit.toLocaleString()} so‘m` +
    (netProfitReliable && yesterdayNetProfit !== null
      ? ` | **Sof foyda:** ${yesterdayNetProfit.toLocaleString()} so‘m\n`
      : ` | *Sof foyda: ${zeroCostCount} ta tovarda tannarx yo‘qligi sababli to‘liq emas*\n`) +
    `• **Qaytarishlar:** ${returnsCount} ta (${returnsAmount.toLocaleString()} so‘m)\n\n` +
    `#### 🎯 Bugun e’tibor qaratish kerak bo‘lgan 5 asosiy nuqta:\n` +
    trimmedAttention.map((p, idx) => `${idx + 1}. **[${p.priority}]** ${p.text}`).join('\n');

  const briefing: AiDailyBriefing = {
    id: `aibrf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    briefingDate,
    targetSalesDate: salesDate,
    generatedAt: new Date().toISOString(),
    greetingHeadline,
    topAttentionPoints: trimmedAttention,
    metrics: {
      yesterdayRevenue,
      yesterdayGrossProfit,
      yesterdayNetProfit,
      netProfitReliable,
      onlineSales,
      offlineSales,
      orderCount: analytics.kpis.totalOrders,
      averageOrderValue: Math.round(analytics.kpis.averageCheck || 0),
      returnsCount,
      returnsAmount,
      lowStockCount,
      outOfStockCount,
      delayedOrdersCount: cmd.counts.delayedOrders,
      supplierDebtTotal,
      pendingApprovalsCount: cmd.counts.pendingApprovals,
    },
    topSellingProducts: analytics.topSellingProducts.slice(0, 5).map((p) => ({
      productId: p.id,
      name: p.name,
      units: p.unitsSold,
      revenue: p.revenue,
    })),
    decliningProducts,
    systemAlerts: cmd.businessAlerts.slice(0, 8),
    summaryMarkdown,
  };

  db.insertAiBriefing(briefing);
  return briefing;
}

export function getBriefingConfig(): AiDailyBriefingConfig {
  return db.getAiBriefingConfig();
}

export function updateBriefingConfig(
  patch: Partial<AiDailyBriefingConfig>,
  updatedBy: string
): AiDailyBriefingConfig {
  return db.updateAiBriefingConfig(patch, updatedBy);
}

async function runSchedulerTick(): Promise<void> {
  try {
    const today = getTashkentDateString();
    const hhmm = getTashkentTimeString().slice(0, 5);
    const minuteKey = `${today} ${hhmm}`;
    if (minuteKey === lastTaskReminderCheckMinute) return;
    lastTaskReminderCheckMinute = minuteKey;

    const cfg = db.getAiBriefingConfig();
    if (cfg.enabled && cfg.lastDeliveredDate !== today && hhmm >= (cfg.scheduleTimeHHMM || '09:00')) {
      const briefing = generateDailyBriefing({ userRole: 'super_admin', userId: 'scheduler', userName: 'SAHAR AI Scheduler' });
      let delivered = false;
      if (cfg.sendTelegram) {
        const tgBody =
          `Kechagi sana: ${briefing.targetSalesDate}\n` +
          `Tushum: ${briefing.metrics.yesterdayRevenue.toLocaleString()} so‘m\n` +
          `Buyurtmalar: ${briefing.metrics.orderCount} ta\n` +
          `Ombor ogohlantirish: Tugagan ${briefing.metrics.outOfStockCount} | Kam ${briefing.metrics.lowStockCount}\n\n` +
          `5 asosiy e’tibor nuqtasi:\n` +
          briefing.topAttentionPoints.map((pt, i) => `${i + 1}. [${pt.priority}] ${pt.text}`).join('\n');

        const emitRes = await superAdminNotificationEngine.emit({
          category: 'ai',
          eventKey: 'ai_daily_briefing',
          titleUz: `🌅 SAHAR AI — Kunlik Boshqaruv Brifingi (${today})`,
          bodyUz: tgBody,
          actor: { id: 'scheduler', name: 'SAHAR AI', role: 'super_admin' },
          actionLabel: 'AI kunlik brifing',
          entityType: 'ai_briefing',
          entityId: today,
          entityLabel: `Brifing ${today}`,
          targetModule: 'sahar_ai',
          priority: 'MEDIUM',
          idempotencyKey: `op:ai:daily_briefing:${today}`,
        });
        delivered = emitRes.dispatched || emitRes.telegramSent;
      }
      db.updateAiBriefingConfig({ lastDeliveredDate: today }, 'Scheduler');
      if (delivered) {
        briefing.deliveredViaTelegram = true;
        db.insertAiBriefing(briefing);
      }
    }

    // Due/Overdue task reminders routed via idempotent lock-protected AI Task Scheduler
    await runAiTaskSchedulerOnce();
  } catch (err) {
    console.warn('[SAHAR AI Scheduler] Non-fatal tick warning:', err);
  }
}

export function startDailyBriefingScheduler(): void {
  if (briefingSchedulerStarted) return;
  briefingSchedulerStarted = true;
  const timer = setInterval(() => {
    void runSchedulerTick();
  }, 60_000);
  if (typeof (timer as any).unref === 'function') {
    (timer as any).unref();
  }
}

// =========================================================================
// AI SMART SEARCH — 15 DOMAINS, UZ/RU, EXACT VS APPROXIMATE, RBAC
// =========================================================================
export function smartSearch(
  rawQuery: string,
  authContext: UserAuthContext,
  domainFilter: SmartSearchDomain = 'ALL'
): AiSmartSearchResult {
  const query = String(rawQuery || '').trim();
  const normQ = normalizeSearchString(query);
  const rawLower = query.toLowerCase();
  const hits: AiSmartSearchHit[] = [];
  const canFinance = hasAiPermission(authContext, 'ai.finance.read');

  if (!normQ) {
    return {
      query,
      domain: domainFilter,
      totalHits: 0,
      exactCount: 0,
      approximateCount: 0,
      hits: [],
      searchedAt: new Date().toISOString(),
    };
  }

  const shouldSearch = (d: SmartSearchDomain) => domainFilter === 'ALL' || domainFilter === d;

  // 1. PRODUCTS
  if (shouldSearch('PRODUCTS') || shouldSearch('INVENTORY')) {
    for (const p of db.getProducts(true).filter((it) => !it.is_deleted)) {
      const bc = (p.barcode || '').trim();
      const sku = (p.sku || '').trim();
      const nUz = normalizeSearchString(p.name_uz || p.nameUz);
      const nRu = normalizeSearchString(p.name_ru || p.nameRu);
      const brand = normalizeSearchString(p.brand);

      const isExact =
        (bc && bc === query) ||
        (sku && sku.toLowerCase() === rawLower) ||
        p.id.toLowerCase() === rawLower ||
        nUz === normQ ||
        (nRu && nRu === normQ);

      const isApprox =
        !isExact &&
        (nUz.includes(normQ) ||
          nRu.includes(normQ) ||
          brand.includes(normQ) ||
          (bc && bc.includes(query)) ||
          (sku && sku.toLowerCase().includes(rawLower)));

      if (isExact || isApprox) {
        const stock = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
        const meta: Record<string, string | number> = {
          Narx: `${Number(p.price || 0).toLocaleString()} so‘m`,
          Qoldiq: `${stock} ${p.unit || 'dona'}`,
        };
        if (bc) meta.Barcode = bc;
        if (canFinance) {
          meta.Tannarx = `${Number(p.cost_price ?? 0).toLocaleString()} so‘m`;
        }
        hits.push({
          domain: domainFilter === 'INVENTORY' ? 'INVENTORY' : 'PRODUCTS',
          recordId: p.id,
          title: p.name_uz || p.nameUz || 'Mahsulot',
          subtitle: `${p.brand ? `${p.brand} · ` : ''}${Number(p.price || 0).toLocaleString()} so‘m · Qoldiq: ${stock} ${p.unit || 'dona'}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 1 : 0.72,
          targetTab: domainFilter === 'INVENTORY' ? 'inventory' : 'products',
          isSuperEngineTab: true,
          metadata: meta,
        });
      }
    }
  }

  // 2. CATEGORIES
  if (shouldSearch('CATEGORIES')) {
    for (const c of db.getCategories(true)) {
      const nUz = normalizeSearchString(c.name_uz || c.nameUz);
      const nRu = normalizeSearchString(c.name_ru || c.nameRu);
      const isExact = c.id.toLowerCase() === rawLower || nUz === normQ || (nRu && nRu === normQ);
      const isApprox = !isExact && (nUz.includes(normQ) || nRu.includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'CATEGORIES',
          recordId: c.id,
          title: c.name_uz || c.nameUz || c.id,
          subtitle: `Kategoriya (${c.id})`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.98 : 0.7,
          targetTab: 'categories',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 3. ORDERS
  if (shouldSearch('ORDERS')) {
    const cleanOrdQ = rawLower.replace(/^[#№]/, '');
    for (const o of db.getOrders()) {
      const ordNum = String(o.orderNumber || o.order_number || '').toLowerCase();
      const custName = normalizeSearchString(o.customer?.name || o.customerName);
      const phone = String(o.customer?.phone || o.customerPhone || '').replace(/\D/g, '');
      const cleanDigits = query.replace(/\D/g, '');

      const isExact =
        o.id.toLowerCase() === cleanOrdQ ||
        (ordNum && ordNum === cleanOrdQ) ||
        (cleanDigits.length >= 5 && phone.endsWith(cleanDigits));
      const isApprox =
        !isExact &&
        (ordNum.includes(cleanOrdQ) ||
          custName.includes(normQ) ||
          normalizeSearchString(o.status).includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'ORDERS',
          recordId: o.id,
          title: `Buyurtma #${o.orderNumber || o.order_number || o.id}`,
          subtitle: `${o.customer?.name || o.customerName || 'Mijoz'} · ${Number(o.total || 0).toLocaleString()} so‘m · ${o.status}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.99 : 0.68,
          targetTab: 'orders',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 4. CUSTOMERS & CASHBACK
  if (shouldSearch('CUSTOMERS') || shouldSearch('CASHBACK')) {
    for (const c of db.getCustomers()) {
      const nName = normalizeSearchString(c.name);
      const phone = String(c.phone || '').replace(/\D/g, '');
      const cleanDigits = query.replace(/\D/g, '');
      const isExact =
        c.id.toLowerCase() === rawLower ||
        (cleanDigits.length >= 6 && phone.endsWith(cleanDigits)) ||
        nName === normQ;
      const isApprox = !isExact && (nName.includes(normQ) || (cleanDigits.length >= 4 && phone.includes(cleanDigits)));
      if (isExact || isApprox) {
        const cb = db.getCashbackBalance(c.id);
        hits.push({
          domain: domainFilter === 'CASHBACK' ? 'CASHBACK' : 'CUSTOMERS',
          recordId: c.id,
          title: c.name || c.phone || c.id,
          subtitle: `Tel: ${c.phone || '-'} · Keshbek: ${cb.toLocaleString()} so‘m`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.97 : 0.69,
          targetTab: domainFilter === 'CASHBACK' ? 'cashback' : 'customers',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 5. SUPPLIERS
  if (shouldSearch('SUPPLIERS')) {
    for (const s of db.getSuppliers()) {
      const nName = normalizeSearchString(s.name);
      const isExact = s.id.toLowerCase() === rawLower || nName === normQ || (s.inn && s.inn === query);
      const isApprox = !isExact && (nName.includes(normQ) || normalizeSearchString(s.phone).includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'SUPPLIERS',
          recordId: s.id,
          title: s.name,
          subtitle: `Tel: ${s.phone || '-'} · Qarz: ${Number(s.current_debt || 0).toLocaleString()} so‘m`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.97 : 0.7,
          targetTab: 'suppliers',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 6. PURCHASES (POs + Inbound Receipts)
  if (shouldSearch('PURCHASES')) {
    for (const po of db.getPurchaseOrders()) {
      const num = String(po.orderNumber || '').toLowerCase();
      const sup = normalizeSearchString(po.supplierName);
      const isExact = po.id.toLowerCase() === rawLower || num === rawLower;
      const isApprox = !isExact && (num.includes(rawLower) || sup.includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'PURCHASES',
          recordId: po.id,
          title: `Xarid buyurtmasi ${po.orderNumber}`,
          subtitle: `${po.supplierName} · ${Number(po.totalExpectedAmount || 0).toLocaleString()} so‘m · ${po.status}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.96 : 0.67,
          targetTab: 'intake',
          isSuperEngineTab: true,
        });
      }
    }
    for (const rec of db.getInboundReceipts().slice(0, 200)) {
      const num = String(rec.receiptNumber || rec.invoiceNumber || '').toLowerCase();
      const sup = normalizeSearchString(rec.supplier);
      const isExact = rec.id.toLowerCase() === rawLower || num === rawLower;
      const isApprox = !isExact && (num.includes(rawLower) || sup.includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'PURCHASES',
          recordId: rec.id,
          title: `Kirim ${rec.receiptNumber}${rec.invoiceNumber ? ` (${rec.invoiceNumber})` : ''}`,
          subtitle: `${rec.supplier} · ${rec.arrivalDate} · ${Number(rec.totalCostAmount || 0).toLocaleString()} so‘m`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.96 : 0.66,
          targetTab: 'intake',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 7. POS
  if (shouldSearch('POS')) {
    for (const sale of db.getOfflineSales().slice(0, 200)) {
      const rNum = String(sale.receiptNumber || '').toLowerCase();
      const cName = normalizeSearchString(sale.cashierName);
      const isExact = sale.id.toLowerCase() === rawLower || rNum === rawLower;
      const isApprox = !isExact && (rNum.includes(rawLower) || cName.includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'POS',
          recordId: sale.id,
          title: `POS Chek #${sale.receiptNumber || sale.id}`,
          subtitle: `${sale.cashierName || 'Kassir'} · ${Number(sale.totalAmount || 0).toLocaleString()} so‘m · ${sale.paymentMethod}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.98 : 0.68,
          targetTab: 'cash_register',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 8. RETURNS
  if (shouldSearch('RETURNS')) {
    for (const ret of db.getCustomerReturns().returns) {
      const num = String(ret.returnNumber || '').toLowerCase();
      const cust = normalizeSearchString(ret.customerName);
      const isExact = ret.id.toLowerCase() === rawLower || num === rawLower;
      const isApprox = !isExact && (num.includes(rawLower) || cust.includes(normQ));
      if (isExact || isApprox) {
        hits.push({
          domain: 'RETURNS',
          recordId: ret.id,
          title: `Mijoz qaytarishi ${ret.returnNumber}`,
          subtitle: `${ret.customerName || 'Mijoz'} · ${Number(ret.totalRefundAmount || 0).toLocaleString()} so‘m · ${ret.workflowStatus}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.96 : 0.67,
          targetTab: 'returns',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 9. EXPENSES & FINANCE
  if ((shouldSearch('EXPENSES') || shouldSearch('FINANCE')) && canFinance) {
    for (const exp of db.getExpenses().slice(0, 150)) {
      const desc = normalizeSearchString(`${exp.category || ''} ${exp.description || ''} ${exp.note || ''}`);
      const isExact = exp.id.toLowerCase() === rawLower;
      const isApprox = !isExact && desc.includes(normQ);
      if (isExact || isApprox) {
        hits.push({
          domain: domainFilter === 'FINANCE' ? 'FINANCE' : 'EXPENSES',
          recordId: exp.id,
          title: `${exp.category || 'Xarajat'} (${exp.date})`,
          subtitle: `${Number(exp.amount || 0).toLocaleString()} so‘m · ${exp.description || exp.note || ''}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.95 : 0.65,
          targetTab: 'finance',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 10. EMPLOYEES (Admins + Couriers + Employees)
  if (shouldSearch('EMPLOYEES')) {
    for (const adm of db.getAdmins()) {
      const n = normalizeSearchString(`${adm.name} ${adm.username || ''} ${adm.role}`);
      const isExact = adm.id.toLowerCase() === rawLower || normalizeSearchString(adm.name) === normQ;
      const isApprox = !isExact && n.includes(normQ);
      if (isExact || isApprox) {
        hits.push({
          domain: 'EMPLOYEES',
          recordId: adm.id,
          title: adm.name,
          subtitle: `Rol: ${adm.role} · Holat: ${adm.status || 'Faol'}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.96 : 0.68,
          targetTab: 'staff',
          isSuperEngineTab: true,
        });
      }
    }
    for (const cr of db.getCouriers()) {
      const cName = cr.fullName || [cr.first_name, cr.last_name].filter(Boolean).join(' ') || cr.id;
      const n = normalizeSearchString(`${cName} ${cr.phone || cr.phoneNumber || ''}`);
      const isExact = cr.id.toLowerCase() === rawLower || normalizeSearchString(cName) === normQ;
      const isApprox = !isExact && n.includes(normQ);
      if (isExact || isApprox) {
        hits.push({
          domain: 'EMPLOYEES',
          recordId: cr.id,
          title: `Kuryer: ${cName}`,
          subtitle: `Tel: ${cr.phone || cr.phoneNumber || '-'} · Holat: ${cr.status || 'active'}`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.95 : 0.66,
          targetTab: 'delivery',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 11. REPORTS
  if (shouldSearch('REPORTS')) {
    for (const rep of db.getAiReports(40)) {
      const n = normalizeSearchString(`${rep.title} ${rep.reportType} ${rep.period}`);
      const isExact = rep.id.toLowerCase() === rawLower;
      const isApprox = !isExact && n.includes(normQ);
      if (isExact || isApprox) {
        hits.push({
          domain: 'REPORTS',
          recordId: rep.id,
          title: rep.title,
          subtitle: `${rep.reportType} · ${rep.period} (${rep.rows.length} qator)`,
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.95 : 0.65,
          targetTab: 'sahar_ai',
          isSuperEngineTab: true,
        });
      }
    }
  }

  // 12. AUDIT
  if (shouldSearch('AUDIT')) {
    for (const log of db.getAuditLogs(60)) {
      const n = normalizeSearchString(`${log.action} ${log.admin_name} ${log.details}`);
      const isExact = log.id.toLowerCase() === rawLower;
      const isApprox = !isExact && n.includes(normQ);
      if (isExact || isApprox) {
        hits.push({
          domain: 'AUDIT',
          recordId: log.id,
          title: `${log.action} (${log.admin_name || log.admin_id})`,
          subtitle: String(log.details || '').slice(0, 120),
          matchType: isExact ? 'EXACT' : 'APPROXIMATE',
          score: isExact ? 0.94 : 0.62,
          targetTab: 'security',
          isSuperEngineTab: true,
        });
      }
    }
  }

  hits.sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === 'EXACT' ? -1 : 1;
    return b.score - a.score;
  });

  const sliced = hits.slice(0, 60);
  return {
    query,
    domain: domainFilter,
    totalHits: sliced.length,
    exactCount: sliced.filter((h) => h.matchType === 'EXACT').length,
    approximateCount: sliced.filter((h) => h.matchType === 'APPROXIMATE').length,
    hits: sliced,
    searchedAt: new Date().toISOString(),
  };
}

// =========================================================================
// SMART RECONCILIATION ENGINE (10 AREAS, ZERO AUTO-MUTATION!)
// =========================================================================
export function runReconciliationAudit(): AiReconciliationReport {
  const detectedAt = new Date().toISOString();
  const today = getTashkentDateString();
  const discrepancies: ReconciliationDiscrepancy[] = [];
  const areaSummaries: AiReconciliationReport['areaSummaries'] = [];

  const orders = db.getOrders();
  const orderItems = db.getOrderItems();
  const offlineSales = db.getOfflineSales();
  const products = db.getProducts(true).filter((p) => !p.is_deleted);
  const shifts = db.getPosShifts();
  const posToday = db.getPosDashboardReport({ date: today });
  const analyticsToday = computeComprehensiveAnalytics('today');
  const receipts = db.getInboundReceipts();
  const smartInvoices = db.getAiSmartInvoices(200);
  const payments = db.getPayments();
  const movements = db.getInventoryMovements(undefined, 500);

  // 1. ORDERS_VS_DASHBOARD
  const todayOrders = orders.filter((o) => (o.business_date || getTashkentDateString(o.created_at || (o as any).createdAt)) === today);
  const posTodayOrdersCount = posToday.online.totalOrdersCount;
  const ordDashDiff = Math.abs(todayOrders.length - posTodayOrdersCount);
  if (ordDashDiff > 0) {
    discrepancies.push({
      id: 'rec-orders-dash',
      area: 'ORDERS_VS_DASHBOARD',
      areaLabel: 'Buyurtmalar vs Dashboard',
      severity: 'HIGH',
      affectedRecords: todayOrders.slice(0, 3).map((o) => ({ type: 'order', id: o.id, label: `#${o.orderNumber || o.id}` })),
      expectedValue: todayOrders.length,
      actualValue: posTodayOrdersCount,
      difference: ordDashDiff,
      possibleRootCause: 'Buyurtma business_date maydoni yoki branch filtri tafovuti.',
      detectedAt,
      recommendedCorrection: 'Buyurtma sanalarini Asia/Tashkent bo‘yicha tekshirish.',
      targetTab: 'orders',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'ORDERS_VS_DASHBOARD',
    label: 'Buyurtmalar vs Dashboard',
    consistent: ordDashDiff === 0,
    discrepanciesCount: ordDashDiff > 0 ? 1 : 0,
    expectedSummary: `${todayOrders.length} ta`,
    actualSummary: `${posTodayOrdersCount} ta`,
  });

  // 2. ONLINE_ORDERS_VS_SALES
  const realizedOnlineExpected = todayOrders
    .filter((o) => db.isOnlineOrderRealizedPaid(o))
    .reduce((s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.refunded_amount || 0)), 0);
  const realizedOnlineActual = Math.round(posToday.online.realizedRevenue || 0);
  const onlineDiff = Math.abs(realizedOnlineExpected - realizedOnlineActual);
  if (onlineDiff > 100) {
    discrepancies.push({
      id: 'rec-online-sales',
      area: 'ONLINE_ORDERS_VS_SALES',
      areaLabel: 'Online buyurtmalar vs Savdo',
      severity: 'HIGH',
      affectedRecords: [],
      expectedValue: realizedOnlineExpected,
      actualValue: realizedOnlineActual,
      difference: onlineDiff,
      possibleRootCause: 'Qaytarilgan summa yoki to‘lov holati sinxronizatsiyasi.',
      detectedAt,
      recommendedCorrection: 'Online to‘lovlar va buyurtma summalarini tekshirish.',
      targetTab: 'orders',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'ONLINE_ORDERS_VS_SALES',
    label: 'Online buyurtmalar vs Savdo',
    consistent: onlineDiff <= 100,
    discrepanciesCount: onlineDiff > 100 ? 1 : 0,
    expectedSummary: `${realizedOnlineExpected.toLocaleString()} so‘m`,
    actualSummary: `${realizedOnlineActual.toLocaleString()} so‘m`,
  });

  // 3. OFFLINE_VS_POS_RECORDS
  const todayOfflineRaw = offlineSales
    .filter((s) => (s.business_date || getTashkentDateString(s.device_created_at || s.createdAt)) === today && s.status !== 'CANCELLED' && s.status !== 'REFUNDED')
    .reduce((sum, s) => sum + Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)), 0);
  const posOfflineActual = Math.round(posToday.offline.revenue || 0);
  const offlineDiff = Math.abs(todayOfflineRaw - posOfflineActual);
  const staleShifts = shifts.filter((s) => s.status === 'CLOSED' && Math.abs((s.actual_cash ?? s.expected_cash) - s.expected_cash) > 5000);
  if (offlineDiff > 100 || staleShifts.length > 0) {
    discrepancies.push({
      id: 'rec-offline-pos',
      area: 'OFFLINE_VS_POS_RECORDS',
      areaLabel: 'Offline savdo vs POS yozuvlari',
      severity: staleShifts.length > 0 ? 'MEDIUM' : 'HIGH',
      affectedRecords: staleShifts.slice(0, 4).map((s) => ({ type: 'pos_shift', id: s.id, label: `Smena #${s.shift_number} (${s.cashier_name})` })),
      expectedValue: todayOfflineRaw,
      actualValue: posOfflineActual,
      difference: offlineDiff > 100 ? offlineDiff : `${staleShifts.length} smenada kassa farqi`,
      possibleRootCause: staleShifts.length > 0 ? 'Smena yopilishida kutilgan va haqiqiy naqd o‘rtasida tafovut qayd etilgan.' : 'Offline cheklar va POS agregatori farqi.',
      detectedAt,
      recommendedCorrection: 'POS smena hisoboti va naqd qoldiqni tekshirish.',
      targetTab: 'cash_register',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'OFFLINE_VS_POS_RECORDS',
    label: 'Offline savdo vs POS yozuvlari',
    consistent: offlineDiff <= 100 && staleShifts.length === 0,
    discrepanciesCount: offlineDiff > 100 || staleShifts.length > 0 ? 1 : 0,
    expectedSummary: `${todayOfflineRaw.toLocaleString()} so‘m`,
    actualSummary: `${posOfflineActual.toLocaleString()} so‘m`,
  });

  // 4. INVENTORY_VS_MOVEMENTS
  const negProducts = products.filter((p) => Number(p.stock_quantity ?? p.stockQuantity ?? 0) < 0);
  const movMismatchProducts: Array<{ product: any; expected: number; actual: number }> = [];
  for (const p of products.slice(0, 300)) {
    const latestMov = movements.find((m) => m.product_id === p.id);
    if (latestMov && latestMov.after_quantity !== undefined) {
      const cur = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
      if (Math.abs(cur - Number(latestMov.after_quantity)) > 0.01) {
        movMismatchProducts.push({ product: p, expected: Number(latestMov.after_quantity), actual: cur });
      }
    }
  }
  const invIssuesCount = negProducts.length + movMismatchProducts.length;
  if (invIssuesCount > 0) {
    const firstNeg = negProducts[0];
    const firstMis = movMismatchProducts[0];
    discrepancies.push({
      id: 'rec-inv-mov',
      area: 'INVENTORY_VS_MOVEMENTS',
      areaLabel: 'Ombor qoldig‘i vs Harakat jurnali',
      severity: negProducts.length > 0 ? 'CRITICAL' : 'MEDIUM',
      affectedRecords: [
        ...negProducts.slice(0, 3).map((p) => ({ type: 'product', id: p.id, label: `${p.name_uz} (${p.stock_quantity})` })),
        ...movMismatchProducts.slice(0, 3).map((m) => ({ type: 'product', id: m.product.id, label: `${m.product.name_uz} (${m.actual} vs ${m.expected})` })),
      ],
      expectedValue: firstMis ? firstMis.expected : 0,
      actualValue: firstNeg ? Number(firstNeg.stock_quantity ?? 0) : firstMis?.actual ?? 0,
      difference: `${invIssuesCount} ta mahsulot`,
      possibleRootCause: 'To‘g‘ridan-to‘g‘ri qoldiq tahriri yoki manfiy qoldiqda sotuv o‘tgani.',
      detectedAt,
      recommendedCorrection: firstNeg
        ? `"${firstNeg.name_uz}" qoldig‘ini 0 ga tuzatish (Tasdiqlash orqali).`
        : 'Ombor inventarizatsiyasi orqali harakat jurnalini sinxronlash.',
      targetTab: 'inventory',
      isSuperEngineTab: true,
      canPrepareAction: Boolean(firstNeg || firstMis),
      proposedActionType: (firstNeg || firstMis) ? 'RECONCILIATION_CORRECTION' : undefined,
      proposedPayload: firstNeg
        ? {
            correctionKind: 'FIX_PRODUCT_STOCK',
            productId: firstNeg.id,
            productName: firstNeg.name_uz,
            targetStock: 0,
            reason: 'Manfiy ombor qoldig‘ini 0 ga tekislash (Reconciliation)',
          }
        : firstMis
        ? {
            correctionKind: 'FIX_PRODUCT_STOCK',
            productId: firstMis.product.id,
            productName: firstMis.product.name_uz,
            targetStock: firstMis.expected,
            reason: 'Harakat jurnalidagi oxirgi qoldiqqa moslashtirish (Reconciliation)',
          }
        : undefined,
    });
  }
  areaSummaries.push({
    area: 'INVENTORY_VS_MOVEMENTS',
    label: 'Ombor qoldig‘i vs Harakat jurnali',
    consistent: invIssuesCount === 0,
    discrepanciesCount: invIssuesCount > 0 ? 1 : 0,
    expectedSummary: `${products.length} ta tovar nazorati`,
    actualSummary: invIssuesCount === 0 ? 'Mos' : `${invIssuesCount} ta tafovut`,
  });

  // 5. INVOICES_VS_RECEIPTS
  const approvedAiInvoices = smartInvoices.filter((i) => i.status === 'APPROVED_AND_RECEIVED');
  const unlinkedApprovedInvoices = approvedAiInvoices.filter(
    (inv) => !inv.goodsReceiptId || !receipts.some((r) => r.id === inv.goodsReceiptId)
  );
  if (unlinkedApprovedInvoices.length > 0) {
    discrepancies.push({
      id: 'rec-inv-rcpt',
      area: 'INVOICES_VS_RECEIPTS',
      areaLabel: 'Nakladnoylar vs Ombor kirimlari',
      severity: 'HIGH',
      affectedRecords: unlinkedApprovedInvoices.map((i) => ({ type: 'smart_invoice', id: i.id, label: i.invoiceNumber || i.fileName })),
      expectedValue: approvedAiInvoices.length,
      actualValue: approvedAiInvoices.length - unlinkedApprovedInvoices.length,
      difference: unlinkedApprovedInvoices.length,
      possibleRootCause: 'Tasdiqlangan nakladnoy bog‘langan kirim hujjati bazada topilmadi.',
      detectedAt,
      recommendedCorrection: 'Ombor kirimlari jadvalidan hujjat raqamini tekshiring.',
      targetTab: 'intake',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'INVOICES_VS_RECEIPTS',
    label: 'Nakladnoylar vs Ombor kirimlari',
    consistent: unlinkedApprovedInvoices.length === 0,
    discrepanciesCount: unlinkedApprovedInvoices.length,
    expectedSummary: `${approvedAiInvoices.length} ta tasdiqlangan`,
    actualSummary: `${approvedAiInvoices.length - unlinkedApprovedInvoices.length} ta bog‘langan`,
  });

  // 6. RETURNS_VS_FINANCE
  const executedReturns = db.getCustomerReturns().returns.filter((r) => r.workflowStatus === 'COMPLETED' || r.workflowStatus === 'APPROVED');
  const brokenReturns = executedReturns.filter((r) => r.financialStatus === 'FAILED' || r.inventoryStatus === 'FAILED');
  if (brokenReturns.length > 0) {
    discrepancies.push({
      id: 'rec-ret-fin',
      area: 'RETURNS_VS_FINANCE',
      areaLabel: 'Qaytarishlar vs Moliya',
      severity: 'HIGH',
      affectedRecords: brokenReturns.map((r) => ({ type: 'return', id: r.id, label: r.returnNumber })),
      expectedValue: executedReturns.length,
      actualValue: executedReturns.length - brokenReturns.length,
      difference: brokenReturns.length,
      possibleRootCause: 'Qaytarish moliyaviy yoki ombor bosqichida yakunlanmay qolgan.',
      detectedAt,
      recommendedCorrection: 'Qaytarishlar bo‘limida yarim qolgan yozuvni tekshiring.',
      targetTab: 'returns',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'RETURNS_VS_FINANCE',
    label: 'Qaytarishlar vs Moliya',
    consistent: brokenReturns.length === 0,
    discrepanciesCount: brokenReturns.length,
    expectedSummary: `${executedReturns.length} ta qaytarish`,
    actualSummary: brokenReturns.length === 0 ? 'Barchasi muvofiq' : `${brokenReturns.length} ta muammoli`,
  });

  // 7. CASHBACK_BALANCES_VS_LEDGER
  const customers = db.getCustomers();
  const mismatchedCustomers: Array<{ id: string; name: string; stored: number; computed: number }> = [];
  for (const c of customers.slice(0, 300)) {
    const recon = db.reconcileCustomerLoyalty(c.id);
    const stored = Number(c.loyaltyPoints ?? (c as any).cashback_balance ?? recon.account?.points_balance ?? 0);
    if (Math.abs(stored - recon.calculatedBalance) > 10) {
      mismatchedCustomers.push({ id: c.id, name: c.name || c.phone || c.id, stored, computed: recon.calculatedBalance });
    }
  }
  if (mismatchedCustomers.length > 0) {
    const first = mismatchedCustomers[0];
    discrepancies.push({
      id: 'rec-cashback-ledger',
      area: 'CASHBACK_BALANCES_VS_LEDGER',
      areaLabel: 'Keshbek balanslari vs Ledger',
      severity: 'MEDIUM',
      affectedRecords: mismatchedCustomers.slice(0, 5).map((m) => ({ type: 'customer', id: m.id, label: `${m.name}: ${m.stored} vs ${m.computed}` })),
      expectedValue: first.computed,
      actualValue: first.stored,
      difference: `${mismatchedCustomers.length} ta mijoz`,
      possibleRootCause: 'Mijoz balans maydoni va loyalty tranzaksiyalar yig‘indisi o‘rtasida sinxronizatsiya farqi.',
      detectedAt,
      recommendedCorrection: 'Mijozlar keshbek hisobini tranzaksiya jurnali bilan tekislash (Tasdiqlash orqali).',
      targetTab: 'cashback',
      isSuperEngineTab: true,
      canPrepareAction: true,
      proposedActionType: 'RECONCILIATION_CORRECTION',
      proposedPayload: {
        correctionKind: 'RECONCILE_CUSTOMER_LOYALTY',
        customerIds: mismatchedCustomers.map((m) => m.id),
        reason: 'Keshbek balanslarini tranzaksiya jurnali bilan tekislash',
      },
    });
  }
  areaSummaries.push({
    area: 'CASHBACK_BALANCES_VS_LEDGER',
    label: 'Keshbek balanslari vs Ledger',
    consistent: mismatchedCustomers.length === 0,
    discrepanciesCount: mismatchedCustomers.length,
    expectedSummary: 'Tranzaksiyalar jami',
    actualSummary: mismatchedCustomers.length === 0 ? 'Mos' : `${mismatchedCustomers.length} ta farq`,
  });

  // 8. DAILY_SALES_VS_FINANCE
  const analyticsRev = Math.round(analyticsToday.kpis.grossRevenue || 0);
  const posRev = Math.round(posToday.totals.realizedRevenue || 0);
  const dailyFinDiff = Math.abs(analyticsRev - posRev);
  if (dailyFinDiff > 100 && (analyticsToday.kpis.totalOrders > 0 || posToday.totals.totalTransactions > 0)) {
    discrepancies.push({
      id: 'rec-daily-fin',
      area: 'DAILY_SALES_VS_FINANCE',
      areaLabel: 'Kunlik savdo vs Moliya SSoT',
      severity: 'MEDIUM',
      affectedRecords: [],
      expectedValue: analyticsRev,
      actualValue: posRev,
      difference: dailyFinDiff,
      possibleRootCause: 'Yetkazilayotgan, lekin hali to‘lanmagan online buyurtmalar tushumga kirishi.',
      detectedAt,
      recommendedCorrection: 'To‘lov holati kutilayotgan online buyurtmalarni ko‘rib chiqish.',
      targetTab: 'finance',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'DAILY_SALES_VS_FINANCE',
    label: 'Kunlik savdo vs Moliya SSoT',
    consistent: dailyFinDiff <= 100,
    discrepanciesCount: dailyFinDiff > 100 ? 1 : 0,
    expectedSummary: `${analyticsRev.toLocaleString()} so‘m`,
    actualSummary: `${posRev.toLocaleString()} so‘m`,
  });

  // 9. PAYMENTS_VS_ORDER_STATUS
  const paidPaymentMismatches = payments.filter((pay) => {
    if (String(pay.status).toUpperCase() !== 'PAID' && String(pay.status).toUpperCase() !== 'SUCCESS') return false;
    const ord = orders.find((o) => o.id === pay.order_id);
    if (!ord) return false;
    const ps = String(ord.payment_status || ord.paymentStatus || '').toLowerCase();
    return ps !== 'paid' && ps !== 'to‘langan';
  });
  if (paidPaymentMismatches.length > 0) {
    discrepancies.push({
      id: 'rec-pay-ord',
      area: 'PAYMENTS_VS_ORDER_STATUS',
      areaLabel: 'To‘lovlar vs Buyurtma statusi',
      severity: 'HIGH',
      affectedRecords: paidPaymentMismatches.slice(0, 4).map((p) => ({ type: 'order', id: p.order_id, label: `Buyurtma ${p.order_id}` })),
      expectedValue: 'PAID',
      actualValue: `${paidPaymentMismatches.length} ta buyurtmada PAID emas`,
      difference: paidPaymentMismatches.length,
      possibleRootCause: 'To‘lov muvaffaqiyatli yakunlangan, biroq buyurtma payment_status yangilanmay qolgan.',
      detectedAt,
      recommendedCorrection: 'Buyurtma to‘lov holatini PAID ga moslashtirish (Tasdiqlash orqali).',
      targetTab: 'orders',
      isSuperEngineTab: true,
      canPrepareAction: true,
      proposedActionType: 'RECONCILIATION_CORRECTION',
      proposedPayload: {
        correctionKind: 'SYNC_PAID_ORDER_STATUS',
        orderId: paidPaymentMismatches[0].order_id,
        reason: 'To‘langan payment yozuviga asosan buyurtma to‘lov statusini PAID qilish',
      },
    });
  }
  areaSummaries.push({
    area: 'PAYMENTS_VS_ORDER_STATUS',
    label: 'To‘lovlar vs Buyurtma statusi',
    consistent: paidPaymentMismatches.length === 0,
    discrepanciesCount: paidPaymentMismatches.length,
    expectedSummary: 'To‘lov va status mos',
    actualSummary: paidPaymentMismatches.length === 0 ? 'Mos' : `${paidPaymentMismatches.length} ta nomuvofiqlik`,
  });

  // 10. DB_VS_AGGREGATES
  const itemsByOrder = new Map<string, number>();
  for (const it of orderItems) {
    const oid = String(it.order_id || '');
    const sub = Number(it.subtotal ?? (Number(it.realized_unit_price || it.price || it.price_snapshot || 0) * Number(it.quantity || 0)));
    itemsByOrder.set(oid, (itemsByOrder.get(oid) || 0) + sub);
  }
  const orderSubtotalMismatches = orders.filter((o) => {
    const calc = itemsByOrder.get(o.id);
    if (calc === undefined || calc === 0) return false;
    const expectedSub = Number(o.subtotal ?? o.total ?? 0);
    return Math.abs(calc - expectedSub) > 500 && Math.abs(calc - Number(o.total || 0)) > 500;
  });
  if (orderSubtotalMismatches.length > 0) {
    discrepancies.push({
      id: 'rec-db-aggr',
      area: 'DB_VS_AGGREGATES',
      areaLabel: 'DB yozuvlari vs Agregatlar',
      severity: 'LOW',
      affectedRecords: orderSubtotalMismatches.slice(0, 4).map((o) => ({ type: 'order', id: o.id, label: `#${o.orderNumber || o.id}` })),
      expectedValue: 'Order items jami = Subtotal',
      actualValue: `${orderSubtotalMismatches.length} ta buyurtmada farq`,
      difference: orderSubtotalMismatches.length,
      possibleRootCause: 'Chegirma, promo-kod yoki yetkazib berish to‘lovi subtotalga qo‘shilib hisoblangan.',
      detectedAt,
      recommendedCorrection: 'Buyurtma tafsilotlari va chegirma hisobini tekshiring.',
      targetTab: 'orders',
      isSuperEngineTab: true,
      canPrepareAction: false,
    });
  }
  areaSummaries.push({
    area: 'DB_VS_AGGREGATES',
    label: 'DB yozuvlari vs Agregatlar',
    consistent: orderSubtotalMismatches.length === 0,
    discrepanciesCount: orderSubtotalMismatches.length,
    expectedSummary: 'Qatorlar yig‘indisi mos',
    actualSummary: orderSubtotalMismatches.length === 0 ? 'Mos' : `${orderSubtotalMismatches.length} ta farq`,
  });

  const consistentAreas = areaSummaries.filter((a) => a.consistent).length;
  return {
    checkedAt: detectedAt,
    areasChecked: areaSummaries.length,
    consistentAreas,
    discrepancyCount: discrepancies.length,
    status: discrepancies.length === 0 ? 'CLEAN' : 'DISCREPANCIES_FOUND',
    areaSummaries,
    discrepancies,
  };
}
