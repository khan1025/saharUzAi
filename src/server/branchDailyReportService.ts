/**
 * SAHAR.UZ Automated Daily Multi-Branch & Consolidated Reporting Engine
 *
 * Responsibilities (Extension Sections 23, 24, 25):
 * - Runs inside the EXISTING superAdminNotificationEngine scheduler (no duplicate scheduler)
 * - Generates one DailyBranchReport per active branch for a completed Asia/Tashkent calendar day
 *   (including branches with zero activity — explicitly shown as 0, never silently omitted)
 * - Generates one DailyConsolidatedReport aggregating all branches (never confuses revenue with profit)
 * - Strictly idempotent per (report_date, branch_id): retries Telegram delivery without duplicating reports
 * - Dispatches formatted Uzbek Telegram summary to Super Admin + alerts Super Admin on any failure
 * - Exports Excel-compatible UTF-8 BOM CSV for Super Admin accounting
 */

import { db } from '../services/database';
import { DailyBranchReport, DailyConsolidatedReport, toCanonicalStatus } from '../types';
import { getTashkentDateString } from '../utils/tashkentDate';
import { getTashkentClock, superAdminNotificationEngine } from './superAdminNotificationEngine';

function getPreviousTashkentDateYmd(now: Date = new Date()): string {
  const todayYmd = getTashkentDateString(now);
  const [y, m, d] = todayYmd.split('-').map(Number);
  const utcMidday = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  utcMidday.setUTCDate(utcMidday.getUTCDate() - 1);
  return utcMidday.toISOString().slice(0, 10);
}

function fmtMoney(n: number): string {
  return `${Math.round(Number(n) || 0).toLocaleString('uz-UZ')} so‘m`;
}

function computeBranchTopProducts(
  branchId: string,
  dateYmd: string,
  limit: number = 5
): Array<{ product_id: string; product_name: string; quantity: number; revenue: number }> {
  const defaultBrId = db.getDefaultBranchId();
  const productMap = new Map<string, { product_id: string; product_name: string; quantity: number; revenue: number }>();

  const addItem = (pid: string, name: string, qty: number, unitPrice: number) => {
    if (!pid || qty <= 0) return;
    const prev = productMap.get(pid);
    if (prev) {
      prev.quantity = Number((prev.quantity + qty).toFixed(3));
      prev.revenue = Math.round(prev.revenue + unitPrice * qty);
    } else {
      productMap.set(pid, {
        product_id: pid,
        product_name: name || pid,
        quantity: Number(qty.toFixed(3)),
        revenue: Math.round(unitPrice * qty),
      });
    }
  };

  for (const o of db.getOrders() as any[]) {
    if (o.is_archived || o.is_test || o.isTest || o.is_demo || o.isDemo || o.is_fake || o.isFake) continue;
    const c = String(toCanonicalStatus(o.status));
    if (c === 'CANCELLED' || c === 'REJECTED') continue;
    const oBr = o.branch_id || o.branchId || defaultBrId;
    if (oBr !== branchId) continue;
    const oDate = o.business_date || getTashkentDateString(o.created_at || o.createdAt);
    if (oDate !== dateYmd) continue;
    for (const it of o.items || []) {
      const pid = it.product_id || it.productId;
      const prod = pid ? db.getProductById(pid) : undefined;
      addItem(
        pid,
        it.product_name || it.productName || prod?.name_uz || prod?.name || pid,
        Number(it.quantity) || 0,
        Number(it.price ?? it.unit_price ?? prod?.price ?? 0)
      );
    }
  }

  for (const s of db.getOfflineSales({ businessDate: dateYmd, branchId }) as any[]) {
    if (s.status === 'CANCELLED' || s.status === 'REFUNDED' || s.is_test || s.isTest || s.is_demo || s.isDemo || s.is_fake || s.isFake) continue;
    for (const it of s.items || []) {
      const pid = it.productId;
      const prod = pid ? db.getProductById(pid) : undefined;
      addItem(
        pid,
        it.productName || prod?.name_uz || prod?.name || pid,
        Number(it.quantity) || 0,
        Number(it.price ?? prod?.price ?? 0)
      );
    }
  }

  return Array.from(productMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function formatConsolidatedTelegramSummaryUz(consolidated: DailyConsolidatedReport): string {
  const t = consolidated.totals;
  const lines: string[] = [
    `📊 SAHAR.UZ — Kunlik Filiallar Hisoboti (${consolidated.report_date})`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🏢 Faol filiallar: ${consolidated.active_branches_count} ta`,
    `💰 Jami savdo (Gross): ${fmtMoney(t.total_sales)}`,
    `💵 Sof savdo (Net): ${fmtMoney(t.net_sales)}`,
    `  • Online: ${fmtMoney(t.online_sales)} (${t.total_orders} ta: ${t.delivery_orders} yetkazish / ${t.pickup_orders} olib ketish)`,
    `  • POS Kassa: ${fmtMoney(t.pos_sales)} (${t.pos_transactions} ta chek)`,
    `  • Chegirmalar: -${fmtMoney(t.discounts_total)} | Qaytarishlar: -${fmtMoney(t.refunds_total)}`,
    `📈 Yalpi foyda: ${fmtMoney(t.gross_profit)} | Xarajatlar: ${fmtMoney(t.operating_expenses)}`,
    `🏦 Sof foyda: ${fmtMoney(t.net_profit)}`,
    `💳 To‘lovlar: Naqd ${fmtMoney(t.payment_breakdown.cash)} | Karta ${fmtMoney(t.payment_breakdown.card)} | Online ${fmtMoney(t.payment_breakdown.online)} | Eshikda ${fmtMoney(t.payment_breakdown.cod)}`,
  ];

  if (t.cancelled_orders > 0) {
    lines.push(`❌ Bekor qilingan buyurtmalar: ${t.cancelled_orders} ta`);
  }

  lines.push('', `🏬 FILIALLAR KESIMIDA:`);
  for (const b of consolidated.branch_summaries) {
    lines.push(
      `• ${b.branch_name}${b.branch_code ? ` (${b.branch_code})` : ''}: Sof savdo ${fmtMoney(b.net_sales)} | Online: ${b.online_orders_count} ta | POS: ${b.pos_transactions_count} ta | Sof foyda: ${fmtMoney(b.net_profit)}`
    );
  }

  if (consolidated.top_branch) {
    lines.push(
      '',
      `🏆 Eng yuqori natija: ${consolidated.top_branch.branch_name} (${fmtMoney(consolidated.top_branch.net_sales)})`
    );
  }

  if (t.out_of_stock_total > 0 || t.low_stock_total > 0) {
    lines.push(
      `⚠️ Ombor ogohlantirishlari: ${t.out_of_stock_total} ta tugagan, ${t.low_stock_total} ta kam qolgan`
    );
  }

  if (t.cash_discrepancy_total !== 0) {
    lines.push(`🧾 Kassa tafovuti: ${fmtMoney(t.cash_discrepancy_total)}`);
  }

  const completenessWarnings: string[] = Array.isArray((consolidated as any).data_completeness?.warnings)
    ? (consolidated as any).data_completeness.warnings
    : [];
  if (completenessWarnings.length > 0) {
    lines.push('', `📋 Ma’lumot to‘liqligi tekshiruvi:`);
    for (const w of completenessWarnings) {
      lines.push(`  • ${w}`);
    }
  }

  return lines.join('\n');
}

export interface GenerateMultiBranchDailyReportResult {
  success: boolean;
  reportDate: string;
  branchReports: DailyBranchReport[];
  consolidated: DailyConsolidatedReport;
  dispatched: boolean;
  telegramSent: boolean;
  telegramError?: string;
  reusedExisting?: boolean;
}

/**
 * Generates (or idempotently retries dispatch for) all active branch daily reports
 * and the consolidated Super Admin daily report for a specific Asia/Tashkent calendar day.
 */
export async function generateAndDispatchMultiBranchDailyReport(
  reportDateYmd: string,
  options?: {
    forceRegenerate?: boolean;
    sendNotification?: boolean;
    persistCallback?: () => void;
    overrideTelegramSender?: (text: string) => Promise<{ ok: boolean; error?: string }>;
  }
): Promise<GenerateMultiBranchDailyReportResult> {
  const lockOwner = `mbr-${process.pid}-${Math.random().toString(36).slice(2, 6)}:${reportDateYmd}`;
  if (!db.acquireSchedulerLock('multibranch_daily_report', lockOwner, 55_000)) {
    const existing = db.getDailyConsolidatedReportByDate(reportDateYmd);
    const existingBranches = db.getDailyBranchReports({ date: reportDateYmd });
    return {
      success: Boolean(existing),
      reportDate: reportDateYmd,
      branchReports: existingBranches,
      consolidated: existing as DailyConsolidatedReport,
      dispatched: false,
      telegramSent: false,
      telegramError: 'locked_by_another_instance',
      reusedExisting: true,
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const existingConsolidated = db.getDailyConsolidatedReportByDate(reportDateYmd);
    const shouldSend = options?.sendNotification !== false;
    const baseIdempotencyKey = `multibranch_daily:${reportDateYmd}:v1`;

    // Idempotency: if already generated and NOT forceRegenerate, reuse stored reports and only retry Telegram if needed
    if (existingConsolidated && !options?.forceRegenerate) {
      const existingBranchReports = db.getDailyBranchReports({ date: reportDateYmd });
      if (
        existingConsolidated.delivery_status === 'SENT' ||
        !shouldSend ||
        db.hasNotificationIdempotencyKey(baseIdempotencyKey)
      ) {
        return {
          success: true,
          reportDate: reportDateYmd,
          branchReports: existingBranchReports,
          consolidated: existingConsolidated,
          dispatched: existingConsolidated.delivery_status === 'SENT',
          telegramSent: existingConsolidated.delivery_status === 'SENT',
          reusedExisting: true,
        };
      }

      // Retry delivery ONLY (without duplicating reports!)
      const summaryText =
        existingConsolidated.telegram_message_preview ||
        formatConsolidatedTelegramSummaryUz(existingConsolidated);

      let telegramSent = false;
      let telegramError: string | undefined;

      if (options?.overrideTelegramSender) {
        const sendRes = await options.overrideTelegramSender(summaryText);
        telegramSent = sendRes.ok;
        telegramError = sendRes.error;
      } else {
        const emitRes = await superAdminNotificationEngine.emit({
          category: 'daily_report',
          eventKey: 'daily_summary_report',
          titleUz: `📊 Kunlik Filiallar Hisoboti — ${reportDateYmd}`,
          bodyUz: summaryText,
          actionLabel: 'Kunlik ko‘p-filial hisoboti (qayta yuborish)',
          entityType: 'daily_consolidated_report',
          entityId: existingConsolidated.id,
          entityLabel: `SAHAR.UZ ${reportDateYmd}`,
          targetModule: 'reports',
          priority: 'HIGH',
          superAdminOnly: true,
          idempotencyKey: `multibranch_daily:${reportDateYmd}:retry_${existingConsolidated.retry_count + 1}`,
        });
        telegramSent = emitRes.telegramSent;
        telegramError = emitRes.telegramError;
      }

      existingConsolidated.retry_count = (existingConsolidated.retry_count || 0) + 1;
      existingConsolidated.delivery_status = telegramSent ? 'SENT' : 'FAILED';
      existingConsolidated.last_error = telegramSent ? null : telegramError || 'Telegram yuborishda xatolik';
      existingConsolidated.delivered_at = telegramSent ? nowIso : existingConsolidated.delivered_at;
      existingConsolidated.updated_at = nowIso;
      db.saveDailyConsolidatedReport(existingConsolidated);

      for (const br of existingBranchReports) {
        br.delivery_status = existingConsolidated.delivery_status;
        br.retry_count = existingConsolidated.retry_count;
        br.last_error = existingConsolidated.last_error;
        br.delivered_at = existingConsolidated.delivered_at;
        br.updated_at = nowIso;
        db.saveDailyBranchReport(br);
      }

      options?.persistCallback?.();
      return {
        success: true,
        reportDate: reportDateYmd,
        branchReports: existingBranchReports,
        consolidated: existingConsolidated,
        dispatched: telegramSent,
        telegramSent,
        telegramError,
        reusedExisting: true,
      };
    }

  // Generate fresh reports for EVERY active branch (including zero-activity branches)
  const activeBranches = db.getBranches(false);
  const branchReports: DailyBranchReport[] = [];
  const failedBranches: Array<{ branchId: string; branchName: string; error: string }> = [];

  for (const branch of activeBranches) {
    try {
      const metrics = db.computeBranchFinancialSummary(branch.id, reportDateYmd, reportDateYmd);
      const topProducts = computeBranchTopProducts(branch.id, reportDateYmd, 5);
      const report: DailyBranchReport = {
        id: `dbr-${reportDateYmd}-${branch.id}`,
        report_date: reportDateYmd,
        timezone: 'Asia/Tashkent',
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        manager_name: branch.manager_name || branch.manager || '',
        metrics,
        top_products: topProducts,
        status: 'GENERATED',
        delivery_status: shouldSend ? 'PENDING' : 'SKIPPED',
        retry_count: 0,
        last_error: null,
        generated_at: nowIso,
        delivered_at: null,
        updated_at: nowIso,
      };
      db.saveDailyBranchReport(report);
      branchReports.push(report);
    } catch (err: any) {
      const errMsg = err?.message || 'Hisobot hisoblashda xatolik';
      failedBranches.push({ branchId: branch.id, branchName: branch.name, error: errMsg });
      const failedRep: DailyBranchReport = {
        id: `dbr-${reportDateYmd}-${branch.id}`,
        report_date: reportDateYmd,
        timezone: 'Asia/Tashkent',
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        manager_name: branch.manager_name || branch.manager || '',
        metrics: db.computeBranchFinancialSummary(branch.id, reportDateYmd, reportDateYmd),
        top_products: [],
        status: 'FAILED',
        delivery_status: 'FAILED',
        retry_count: 0,
        last_error: errMsg,
        generated_at: nowIso,
        delivered_at: null,
        updated_at: nowIso,
      };
      db.saveDailyBranchReport(failedRep);
      branchReports.push(failedRep);
    }
  }

  // Aggregate Consolidated Totals
  const totals = {
    total_sales: 0,
    online_sales: 0,
    pos_sales: 0,
    discounts_total: 0,
    refunds_total: 0,
    net_sales: 0,
    cogs_total: 0,
    gross_profit: 0,
    operating_expenses: 0,
    net_profit: 0,
    total_orders: 0,
    delivery_orders: 0,
    pickup_orders: 0,
    pos_transactions: 0,
    cancelled_orders: 0,
    average_order_value: 0,
    payment_breakdown: { cash: 0, card: 0, online: 0, cod: 0, other: 0 },
    cash_discrepancy_total: 0,
    low_stock_total: 0,
    out_of_stock_total: 0,
  };

  const branchSummaries: DailyConsolidatedReport['branch_summaries'] = [];
  let topBranch: { branch_id: string; branch_name: string; net_sales: number } | null = null;

  for (const br of branchReports) {
    const m = br.metrics;
    totals.total_sales += m.gross_sales;
    totals.online_sales += m.online_gross_sales;
    totals.pos_sales += m.pos_gross_sales;
    totals.discounts_total += m.discounts_total;
    totals.refunds_total += m.refunds_total;
    totals.net_sales += m.net_sales;
    totals.cogs_total += m.cogs_total;
    totals.gross_profit += m.gross_profit;
    totals.operating_expenses += m.operating_expenses;
    totals.net_profit += m.net_profit;
    totals.total_orders += m.online_orders_count;
    totals.delivery_orders += m.delivery_orders_count;
    totals.pickup_orders += m.pickup_orders_count;
    totals.pos_transactions += m.pos_transactions_count;
    totals.cancelled_orders += m.cancelled_orders_count;
    totals.payment_breakdown.cash += m.payment_breakdown.cash;
    totals.payment_breakdown.card += m.payment_breakdown.card;
    totals.payment_breakdown.online += m.payment_breakdown.online;
    totals.payment_breakdown.cod += m.payment_breakdown.cod;
    totals.payment_breakdown.other += m.payment_breakdown.other;
    totals.cash_discrepancy_total += m.cash_register.discrepancy;
    totals.low_stock_total += m.inventory_snapshot.low_stock_count;
    totals.out_of_stock_total += m.inventory_snapshot.out_of_stock_count;

    branchSummaries.push({
      branch_id: br.branch_id,
      branch_name: br.branch_name,
      branch_code: br.branch_code,
      total_sales: m.gross_sales,
      net_sales: m.net_sales,
      online_orders_count: m.online_orders_count,
      pos_transactions_count: m.pos_transactions_count,
      delivery_orders_count: m.delivery_orders_count,
      pickup_orders_count: m.pickup_orders_count,
      cancelled_orders_count: m.cancelled_orders_count,
      refunds_total: m.refunds_total,
      gross_profit: m.gross_profit,
      operating_expenses: m.operating_expenses,
      net_profit: m.net_profit,
      low_stock_count: m.inventory_snapshot.low_stock_count,
      out_of_stock_count: m.inventory_snapshot.out_of_stock_count,
      status: br.status,
    });

    if (!topBranch || m.net_sales > topBranch.net_sales) {
      topBranch = { branch_id: br.branch_id, branch_name: br.branch_name, net_sales: m.net_sales };
    }
  }

  const totalTx = totals.total_orders + totals.pos_transactions;
  totals.average_order_value = totalTx > 0 ? Math.round(totals.net_sales / totalTx) : 0;

  // Data completeness checks across branches (never silently pretend missing records = complete)
  const zeroActivityBranches = branchSummaries
    .filter((b) => b.online_orders_count === 0 && b.pos_transactions_count === 0)
    .map((b) => b.branch_name);
  const openShiftsCount = (db.getPosShifts?.() || []).filter(
    (sh: any) => sh.status === 'OPEN' && (!sh.business_date || sh.business_date <= reportDateYmd)
  ).length;
  const zeroCostProductsCount = db
    .getProducts()
    .filter((p: any) => !p.is_deleted && p.is_active !== false && (!p.cost_price || p.cost_price <= 0)).length;

  const completenessWarnings: string[] = [];
  if (totalTx === 0) {
    completenessWarnings.push(`${reportDateYmd} sanasi uchun birorta ham online yoki POS savdo qayd etilmagan.`);
  } else if (zeroActivityBranches.length > 0) {
    completenessWarnings.push(`Savdo qayd etilmagan filiallar (${zeroActivityBranches.length} ta): ${zeroActivityBranches.join(', ')}.`);
  }
  if (openShiftsCount > 0) {
    completenessWarnings.push(`${openShiftsCount} ta POS smena hali yopilmagan.`);
  }
  if (zeroCostProductsCount > 0) {
    completenessWarnings.push(`${zeroCostProductsCount} ta faol mahsulotda tannarx (cost_price) kiritilmagan.`);
  }

  const consolidated: DailyConsolidatedReport & { data_completeness?: any } = {
    id: `dcr-${reportDateYmd}`,
    report_date: reportDateYmd,
    timezone: 'Asia/Tashkent',
    active_branches_count: activeBranches.length,
    branch_report_ids: branchReports.map((r) => r.id),
    branch_summaries: branchSummaries,
    totals,
    top_branch: topBranch,
    status: failedBranches.length === 0 ? 'GENERATED' : failedBranches.length === activeBranches.length ? 'FAILED' : 'PARTIAL',
    delivery_status: shouldSend ? 'PENDING' : 'SKIPPED',
    retry_count: 0,
    last_error: failedBranches.length > 0 ? failedBranches.map((f) => `${f.branchName}: ${f.error}`).join('; ') : null,
    generated_at: nowIso,
    delivered_at: null,
    updated_at: nowIso,
    data_completeness: {
      is_complete: completenessWarnings.length === 0,
      zero_activity_branches: zeroActivityBranches,
      open_shifts_count: openShiftsCount,
      zero_cost_products_count: zeroCostProductsCount,
      warnings: completenessWarnings,
    },
  };

  consolidated.telegram_message_preview = formatConsolidatedTelegramSummaryUz(consolidated);

  let telegramSent = false;
  let telegramError: string | undefined;
  const alreadyDeliveredToday =
    existingConsolidated?.delivery_status === 'SENT' ||
    Boolean(db.hasNotificationIdempotencyKey(baseIdempotencyKey));

  if (shouldSend && !alreadyDeliveredToday) {
    if (options?.overrideTelegramSender) {
      const sendRes = await options.overrideTelegramSender(consolidated.telegram_message_preview);
      telegramSent = sendRes.ok;
      telegramError = sendRes.error;
    } else {
      const emitRes = await superAdminNotificationEngine.emit({
        category: 'daily_report',
        eventKey: 'daily_summary_report',
        titleUz: `📊 Kunlik Filiallar Hisoboti — ${reportDateYmd}`,
        bodyUz: consolidated.telegram_message_preview,
        actionLabel: 'Avtomatik kunlik ko‘p-filial hisoboti',
        entityType: 'daily_consolidated_report',
        entityId: consolidated.id,
        entityLabel: `SAHAR.UZ ${reportDateYmd}`,
        targetModule: 'reports',
        priority: 'HIGH',
        superAdminOnly: true,
        idempotencyKey: baseIdempotencyKey,
      });
      telegramSent = emitRes.telegramSent;
      telegramError = emitRes.telegramError;
    }

    consolidated.delivery_status = telegramSent ? 'SENT' : 'FAILED';
    consolidated.last_error = telegramSent ? consolidated.last_error : telegramError || 'Telegram yuborilmadi';
    consolidated.delivered_at = telegramSent ? new Date().toISOString() : null;
    consolidated.updated_at = new Date().toISOString();

    for (const br of branchReports) {
      br.delivery_status = consolidated.delivery_status;
      br.last_error = br.status === 'FAILED' ? br.last_error : consolidated.last_error;
      br.delivered_at = consolidated.delivered_at;
      br.updated_at = consolidated.updated_at;
      db.saveDailyBranchReport(br);
    }
  } else if (alreadyDeliveredToday) {
    consolidated.delivery_status = 'SENT';
    consolidated.delivered_at = existingConsolidated?.delivered_at || nowIso;
    telegramSent = true;
  }

  db.saveDailyConsolidatedReport(consolidated);

  // Notify Super Admin explicitly if any branch failed generation
  if (failedBranches.length > 0 && !options?.overrideTelegramSender) {
    superAdminNotificationEngine.emitAsync({
      category: 'system',
      eventKey: 'system_error',
      titleUz: `⚠️ Kunlik filial hisobotida xatolik (${reportDateYmd})`,
      bodyUz: failedBranches.map((f) => `${f.branchName}: ${f.error}`).join('\n'),
      actionLabel: 'Hisobot yaratish xatosi',
      entityType: 'daily_consolidated_report',
      entityId: consolidated.id,
      priority: 'CRITICAL',
      superAdminOnly: true,
      idempotencyKey: `multibranch_daily_err:${reportDateYmd}`,
    });
  }

  options?.persistCallback?.();

  return {
    success: true,
    reportDate: reportDateYmd,
    branchReports,
    consolidated,
    dispatched: telegramSent,
    telegramSent,
    telegramError,
  };
  } finally {
    db.releaseSchedulerLock('multibranch_daily_report', lockOwner);
  }
}

/**
 * Scheduled tick called inside the existing superAdminNotificationEngine scheduler.
 * Generates & dispatches previous Asia/Tashkent calendar day's reports at or after 00:05.
 * Retries failed Telegram delivery up to 3 times without duplicating stored reports.
 */
export async function checkAndRunScheduledMultiBranchDailyReport(options?: {
  now?: Date;
  scheduledHHmm?: string;
  persistCallback?: () => void;
}): Promise<{ ran: boolean; reason?: string; reportDate?: string }> {
  const now = options?.now || new Date();
  const clock = getTashkentClock(now);
  const targetTime = options?.scheduledHHmm || '00:05';

  if (clock.timeHHmm < targetTime) {
    return { ran: false, reason: 'before_scheduled_time' };
  }

  const yesterdayYmd = getPreviousTashkentDateYmd(now);
  const existing = db.getDailyConsolidatedReportByDate(yesterdayYmd);

  if (existing) {
    if (existing.delivery_status === 'SENT') {
      return { ran: false, reason: 'already_sent', reportDate: yesterdayYmd };
    }
    if ((existing.retry_count || 0) >= 3) {
      return { ran: false, reason: 'max_retries_reached', reportDate: yesterdayYmd };
    }
  }

  await generateAndDispatchMultiBranchDailyReport(yesterdayYmd, {
    forceRegenerate: false,
    sendNotification: true,
    persistCallback: options?.persistCallback,
  });

  return { ran: true, reportDate: yesterdayYmd };
}

export function exportDailyReportToCsv(dateYmd: string): string {
  const consolidated = db.getDailyConsolidatedReportByDate(dateYmd);
  const branchReports = db.getDailyBranchReports({ date: dateYmd });

  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Sana',
    'Filial',
    'Kod',
    'Online buyurtmalar',
    'Yetkazish',
    'Olib ketish',
    'Bekor qilingan',
    'POS cheklar',
    'Jami savdo (Gross)',
    'Chegirmalar',
    'Qaytarishlar',
    'Sof savdo (Net)',
    'Tannarx (COGS)',
    'Yalpi foyda',
    'Xarajatlar',
    'Sof foyda',
    'Naqd',
    'Karta',
    'Online tolov',
    'Eshikda tolov',
    'Kassa tafovuti',
    'Kam qolgan SKU',
    'Tugagan SKU',
  ];

  const rows: string[] = [headers.map(esc).join(',')];

  for (const r of branchReports) {
    const m = r.metrics;
    rows.push(
      [
        r.report_date,
        r.branch_name,
        r.branch_code || '',
        m.online_orders_count,
        m.delivery_orders_count,
        m.pickup_orders_count,
        m.cancelled_orders_count,
        m.pos_transactions_count,
        m.gross_sales,
        m.discounts_total,
        m.refunds_total,
        m.net_sales,
        m.cogs_total,
        m.gross_profit,
        m.operating_expenses,
        m.net_profit,
        m.payment_breakdown.cash,
        m.payment_breakdown.card,
        m.payment_breakdown.online,
        m.payment_breakdown.cod,
        m.cash_register.discrepancy,
        m.inventory_snapshot.low_stock_count,
        m.inventory_snapshot.out_of_stock_count,
      ]
        .map(esc)
        .join(',')
    );
  }

  if (consolidated) {
    const t = consolidated.totals;
    rows.push(
      [
        consolidated.report_date,
        'JAMI (BARCHA FILIALLAR)',
        'ALL',
        t.total_orders,
        t.delivery_orders,
        t.pickup_orders,
        t.cancelled_orders,
        t.pos_transactions,
        t.total_sales,
        t.discounts_total,
        t.refunds_total,
        t.net_sales,
        t.cogs_total,
        t.gross_profit,
        t.operating_expenses,
        t.net_profit,
        t.payment_breakdown.cash,
        t.payment_breakdown.card,
        t.payment_breakdown.online,
        t.payment_breakdown.cod,
        t.cash_discrepancy_total,
        t.low_stock_total,
        t.out_of_stock_total,
      ]
        .map(esc)
        .join(',')
    );
  }

  return '\uFEFF' + rows.join('\n');
}
