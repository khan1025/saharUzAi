import { db } from '../services/database';
import { financeService } from '../services/financeService';
import { computeComprehensiveAnalytics } from './businessAnalyticsEngine';
import { getTashkentDateString } from '../utils/tashkentDate';
import { FunctionDeclaration, Type } from '@google/genai';
import { hasAiPermission, isCashierOnlyContext } from './saharAiPermissions';
import { TOOL_REQUIRED_PERMISSION } from './saharAiToolGuard';
import { saharAiActionEngine } from './saharAiActionEngine';
import { generateAndSaveBusinessReport, runSystemIntelligenceAudit } from './saharAiReportsAndAudit';
import { findMatchingProductsNormalized } from './saharAiRagEngine';
import { superAdminNotificationEngine } from './superAdminNotificationEngine';
import { backupService } from './backupService';
import { incidentAlertService } from './incidentAlertService';
import { jarvisAppleShortcutsService } from './jarvisAppleShortcuts';
import { paymentTerminalPlatform, terminalAdapterRegistry } from './paymentTerminalPlatform';
import { getFixedStoreOriginHub } from './geoRoutingEngine';
import { sanitizeEmployeePublic } from './posEmployeeService';
import { analyzeTestData } from './testDataCleanupService';
import { cloudPersistenceService } from './cloudPersistenceService';
import {
  generateDailyBriefing,
  getCommandCenterSummary,
  isDigitalAdminContext,
  runReconciliationAudit,
  smartSearch,
} from './saharAiAdminCoreService';
import {
  createAiTask,
  generateBusinessAdvisorInsights,
  generateShiftHandoverReport,
  generateSmartReorderPlan,
  getPosClosingSummary,
  listAiTasks,
} from './saharAiOperationsService';
import {
  calculateMarginAndMarkup,
  parseAndPreviewNaturalPriceCommand,
  previewBulkPriceChange,
  roundPriceValue,
} from './saharAiPriceManagerService';
import type {
  AiActionRequest,
  AiDailyBriefing,
  AiReconciliationReport,
  AiReportRecord,
  AiReportType,
  AiSmartSearchResult,
  AiTaskRecord,
  SmartInvoiceRecord,
  SmartPricePreviewReport,
  SmartSearchDomain,
  SSoTMeta,
  UserAuthContext,
} from './saharAiTypes';

export interface ToolResult {
  tool: string;
  timestamp: string;
  data: any;
  summary: string;
  meta?: SSoTMeta;
  actionRequest?: AiActionRequest;
  reportRecord?: AiReportRecord;
  invoices?: SmartInvoiceRecord[];
  pricePreview?: SmartPricePreviewReport;
  searchResult?: AiSmartSearchResult;
  reconciliation?: AiReconciliationReport;
  dailyBriefing?: AiDailyBriefing;
  tasks?: AiTaskRecord[];
  blocked?: boolean;
}

function digitalAdminDenied(toolName: string): ToolResult {
  return {
    tool: toolName,
    timestamp: getTashkentDateString(),
    blocked: true,
    data: { error: 'Digital Administrator 2.0 funksiyalari faqat ADMIN va SUPER_ADMIN uchun (403 Forbidden).' },
    summary: `Xavfsizlik: "${toolName}" faqat Administrator va Super Admin uchun ruxsat etilgan.`,
  };
}

function buildMeta(params: {
  period?: string;
  source: string;
  methodology: string;
  comparisonPeriod?: string;
  completeness?: SSoTMeta['completeness'];
  scopedToUser?: boolean;
}): SSoTMeta {
  return {
    period: params.period || getTashkentDateString(),
    calculatedAt: new Date().toISOString(),
    source: params.source,
    methodology: params.methodology,
    comparisonPeriod: params.comparisonPeriod,
    completeness: params.completeness || 'COMPLETE',
    scopedToUser: params.scopedToUser,
  };
}

export const saharAiTools = {
  /**
   * 1. Today's real sales figures (Cashier is strictly scoped to own shift/POS sales with zero profit exposure)
   */
  get_today_sales: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    const today = getTashkentDateString();

    if (isCashierOnlyContext(authContext)) {
      const cashierId = authContext?.userId || '';
      const pos = db.getPosDashboardReport({
        date: today,
        cashierId,
        role: 'cashier',
      });
      const cashierSales = db
        .getOfflineSales({ startDate: today, endDate: today })
        .filter((s) => s.cashierId === cashierId && s.status !== 'CANCELLED' && s.status !== 'REFUNDED');

      return {
        tool: 'get_today_sales',
        timestamp: today,
        meta: buildMeta({
          period: today,
          source: 'pos_dashboard_report (cashier_scoped)',
          methodology: 'Faqat joriy kassirning shaxsiy kassa cheklari va smena tushumi (foyda/tannarx ko‘rsatilmaydi)',
          scopedToUser: true,
        }),
        data: {
          date: today,
          scopedToCashier: authContext?.userName || cashierId,
          grossRevenue: pos.offline.revenue,
          totalOrders: pos.offline.transactionsCount,
          averageCheck: pos.offline.transactionsCount > 0 ? Math.round(pos.offline.revenue / pos.offline.transactionsCount) : 0,
          refundsAmount: pos.offline.refundsAmount,
          paymentBreakdown: {
            cash: pos.totals.cashAmount,
            card: pos.totals.cardAmount,
            electronic: (pos.totals.clickAmount || 0) + (pos.totals.paymeAmount || 0),
          },
          activeShift: pos.activeShift
            ? {
                shiftNumber: pos.activeShift.shift_number,
                status: pos.activeShift.status,
                openingCash: pos.activeShift.opening_cash,
                expectedCash: pos.activeShift.expected_cash,
                totalSales: pos.activeShift.total_sales,
              }
            : null,
          recentChecksCount: cashierSales.length,
        },
        summary: `Bugun (${today}) shaxsiy kassa savdongiz: ${pos.offline.revenue.toLocaleString()} so‘m, ${pos.offline.transactionsCount} ta chek.`,
      };
    }

    const report = computeComprehensiveAnalytics('today');
    return {
      tool: 'get_today_sales',
      timestamp: today,
      meta: buildMeta({
        period: today,
        source: 'businessAnalyticsEngine',
        methodology: 'Online (bekor qilinmagan) + Offline POS savdolar (Asia/Tashkent)',
        comparisonPeriod: report.periodLabel,
      }),
      data: {
        date: today,
        grossRevenue: report.kpis.grossRevenue,
        netRevenue: report.kpis.netRevenue,
        netProfit: report.kpis.netProfit,
        profitMarginPercent: report.kpis.profitMarginPercent,
        totalOrders: report.kpis.totalOrders,
        deliveredOrders: report.kpis.deliveredOrders,
        pendingOrders: report.kpis.pendingOrders,
        cancelledOrders: report.kpis.cancelledOrders,
        cancellationRatePercent: report.kpis.cancellationRatePercent,
        averageCheck: report.kpis.averageCheck,
        paymentBreakdown: report.paymentBreakdown,
        topSellingToday: report.topSellingProducts.slice(0, 5).map((p) => ({
          name: p.name,
          unitsSold: p.unitsSold,
          revenue: p.revenue,
          currentStock: p.currentStock,
        })),
      },
      summary: `Bugun (${today}): Jami tushum ${report.kpis.grossRevenue.toLocaleString()} so‘m, sof foyda ${report.kpis.netProfit.toLocaleString()} so‘m (${report.kpis.profitMarginPercent}%), ${report.kpis.totalOrders} ta buyurtma, o‘rtacha chek: ${report.kpis.averageCheck.toLocaleString()} so‘m.`,
    };
  },

  /**
   * 2. Get sales for a specific date (YYYY-MM-DD)
   */
  get_sales_by_date: (args: { date?: string }): ToolResult => {
    const date = args.date || getTashkentDateString();
    const report = computeComprehensiveAnalytics('custom', date, date);
    return {
      tool: 'get_sales_by_date',
      timestamp: date,
      meta: buildMeta({
        period: date,
        source: 'businessAnalyticsEngine',
        methodology: 'Aniq sana bo‘yicha kunlik tushum va foyda tahlili',
      }),
      data: {
        date,
        grossRevenue: report.kpis.grossRevenue,
        netProfit: report.kpis.netProfit,
        profitMarginPercent: report.kpis.profitMarginPercent,
        totalOrders: report.kpis.totalOrders,
        deliveredOrders: report.kpis.deliveredOrders,
        cancelledOrders: report.kpis.cancelledOrders,
        averageCheck: report.kpis.averageCheck,
        paymentBreakdown: report.paymentBreakdown,
      },
      summary: `${date} sanasidagi savdo: Tushum ${report.kpis.grossRevenue.toLocaleString()} so‘m, foyda ${report.kpis.netProfit.toLocaleString()} so‘m, ${report.kpis.totalOrders} ta buyurtma.`,
    };
  },

  /**
   * 3. Get sales by predefined period
   */
  get_sales_by_period: (args: { period?: string; fromDate?: string; toDate?: string }): ToolResult => {
    const period = args.period || '30d';
    const report = computeComprehensiveAnalytics(period as any, args.fromDate, args.toDate);
    return {
      tool: 'get_sales_by_period',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        period: report.periodLabel,
        source: 'businessAnalyticsEngine',
        methodology: 'Davriy yalpi tushum, COGS va oldingi davr bilan dinamik solishtirma',
        comparisonPeriod: report.periodLabel,
      }),
      data: {
        period: report.periodLabel,
        dateFrom: report.dateFrom.slice(0, 10),
        dateTo: report.dateTo.slice(0, 10),
        grossRevenue: report.kpis.grossRevenue,
        grossRevenueChangePercent: report.kpis.grossRevenueChangePercent,
        grossRevenueTrend: report.kpis.grossRevenueTrend,
        totalCogs: report.kpis.totalCogs,
        netProfit: report.kpis.netProfit,
        profitMarginPercent: report.kpis.profitMarginPercent,
        totalOrders: report.kpis.totalOrders,
        averageCheck: report.kpis.averageCheck,
        repeatPurchaseRatePercent: report.kpis.repeatPurchaseRatePercent,
        cancellationRatePercent: report.kpis.cancellationRatePercent,
        dailyDynamics: (report.charts.revenueDynamics || []).slice(-14),
      },
      summary: `${report.periodLabel} davri: Jami tushum ${report.kpis.grossRevenue.toLocaleString()} so‘m (${report.kpis.grossRevenueTrend === 'up' ? '+' : ''}${report.kpis.grossRevenueChangePercent}% o‘zgarish), sof foyda ${report.kpis.netProfit.toLocaleString()} so‘m (${report.kpis.profitMarginPercent}% marja), ${report.kpis.totalOrders} ta buyurtma.`,
    };
  },

  /**
   * 4. Daily profit & COGS
   */
  get_daily_profit: (args: { date?: string }): ToolResult => {
    const date = args.date || getTashkentDateString();
    const report = computeComprehensiveAnalytics('custom', date, date);
    return {
      tool: 'get_daily_profit',
      timestamp: date,
      meta: buildMeta({
        period: date,
        source: 'businessAnalyticsEngine',
        methodology: 'Tushum minus tovarlar tannarxi (COGS)',
      }),
      data: {
        date,
        grossRevenue: report.kpis.grossRevenue,
        totalCogs: report.kpis.totalCogs,
        netProfit: report.kpis.netProfit,
        profitMarginPercent: report.kpis.profitMarginPercent,
        averageProfitPerOrder: report.kpis.averageProfitPerOrder,
        totalOrders: report.kpis.totalOrders,
      },
      summary: `${date} sanasidagi sof foyda: ${report.kpis.netProfit.toLocaleString()} so‘m (Tushum: ${report.kpis.grossRevenue.toLocaleString()} so‘m, Tannarx: ${report.kpis.totalCogs.toLocaleString()} so‘m, Marja: ${report.kpis.profitMarginPercent}%).`,
    };
  },

  /**
   * 5. Monthly profit
   */
  get_monthly_profit: (args: { month?: string }): ToolResult => {
    const period = args.month === 'last' ? 'last_month' : 'this_month';
    const report = computeComprehensiveAnalytics(period);
    return {
      tool: 'get_monthly_profit',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        period: report.periodLabel,
        source: 'businessAnalyticsEngine',
        methodology: 'Oylik tushum, COGS va foyda marjasi',
      }),
      data: {
        period: report.periodLabel,
        grossRevenue: report.kpis.grossRevenue,
        totalCogs: report.kpis.totalCogs,
        netProfit: report.kpis.netProfit,
        profitMarginPercent: report.kpis.profitMarginPercent,
        totalOrders: report.kpis.totalOrders,
        averageCheck: report.kpis.averageCheck,
      },
      summary: `${report.periodLabel} bo‘yicha sof foyda: ${report.kpis.netProfit.toLocaleString()} so‘m (Marja: ${report.kpis.profitMarginPercent}%, Tushum: ${report.kpis.grossRevenue.toLocaleString()} so‘m).`,
    };
  },

  /**
   * 6. Full Finance Summary (Revenue - COGS - Business OPEX vs Family/Owner flows)
   */
  get_financial_summary: (args: { period?: string; fromDate?: string; toDate?: string }): ToolResult => {
    const period = args.period || 'this_month';
    const summary = financeService.getFinanceSummary(period, args.fromDate, args.toDate);
    return {
      tool: 'get_financial_summary',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        period: summary.periodLabel,
        source: 'financeService',
        methodology: 'Tushum - Tannarx (COGS) = Yalpi foyda; Yalpi foyda - Biznes OPEX = Sof biznes foydasi (shaxsiy/oilaviy xarajatlar alohida)',
      }),
      data: {
        period: summary.periodLabel,
        revenue: summary.kpis.revenue,
        cogs: summary.kpis.cogs,
        grossProfit: summary.kpis.grossProfit,
        grossMarginPercent: summary.kpis.grossMarginPercent,
        businessExpenses: summary.kpis.businessExpenses,
        familyExpenses: summary.kpis.familyExpenses,
        ownerWithdrawals: summary.kpis.ownerWithdrawals,
        netBusinessProfit: summary.kpis.netBusinessProfit,
        netProfitMarginPercent: summary.kpis.netProfitMarginPercent,
        topExpenseCategories: summary.categoryBreakdown.slice(0, 8),
        familyBreakdown: summary.familyBreakdown.slice(0, 5),
      },
      summary: `${summary.periodLabel} moliyasi: Tushum ${summary.kpis.revenue.toLocaleString()} so‘m, COGS ${summary.kpis.cogs.toLocaleString()} so‘m, Biznes OPEX ${summary.kpis.businessExpenses.toLocaleString()} so‘m, Sof biznes foydasi ${summary.kpis.netBusinessProfit.toLocaleString()} so‘m (${summary.kpis.netProfitMarginPercent}%).`,
    };
  },

  /**
   * 7. Top selling products
   */
  get_top_selling_products: (args: { limit?: number; period?: string }): ToolResult => {
    const limit = Math.min(30, Math.max(1, Number(args.limit) || 10));
    const period = args.period || '30d';
    const report = computeComprehensiveAnalytics(period as any);
    const top = report.topSellingProducts.slice(0, limit);
    return {
      tool: 'get_top_selling_products',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        period: report.periodLabel,
        source: 'businessAnalyticsEngine',
        methodology: 'Sotilgan dona va tushum bo‘yicha reyting',
      }),
      data: {
        period: report.periodLabel,
        count: top.length,
        products: top.map((p, idx) => ({
          rank: idx + 1,
          id: p.id,
          name: p.name,
          category: p.category,
          unitsSold: p.unitsSold,
          revenue: p.revenue,
          profit: p.profit,
          marginPercent: p.marginPercent,
          currentStock: p.currentStock,
        })),
      },
      summary: `${report.periodLabel} bo‘yicha eng ko‘p sotilgan top-${top.length} tovar: ${top.slice(0, 3).map((p, i) => `#${i + 1} ${p.name} (${p.unitsSold} dona)`).join(', ')}.`,
    };
  },

  /**
   * 8. Low selling products
   */
  get_low_selling_products: (args: { limit?: number; period?: string }): ToolResult => {
    const limit = Math.min(30, Math.max(1, Number(args.limit) || 10));
    const period = args.period || '30d';
    const report = computeComprehensiveAnalytics(period as any);
    const bottom = report.bottomSellingProducts.slice(0, limit);
    return {
      tool: 'get_low_selling_products',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: report.periodLabel, source: 'businessAnalyticsEngine', methodology: 'Eng kam sotilgan mahsulotlar' }),
      data: {
        period: report.periodLabel,
        count: bottom.length,
        products: bottom.map((p, idx) => ({
          rank: idx + 1,
          id: p.id,
          name: p.name,
          category: p.category,
          unitsSold: p.unitsSold,
          revenue: p.revenue,
          currentStock: p.currentStock,
        })),
      },
      summary: `${report.periodLabel} davrida eng kam sotilgan ${bottom.length} ta mahsulot aniqlandi.`,
    };
  },

  /**
   * 9. Low stock alert products
   */
  get_low_stock_products: (args: { threshold?: number }, authContext?: UserAuthContext): ToolResult => {
    const threshold = Number(args.threshold) || 5;
    const isCashier = isCashierOnlyContext(authContext);
    const allProducts = db.getProducts();
    const lowStock = allProducts
      .filter((p) => !p.is_deleted && (p.stock_quantity || 0) <= threshold)
      .sort((a, b) => (a.stock_quantity || 0) - (b.stock_quantity || 0))
      .slice(0, 25);

    return {
      tool: 'get_low_stock_products',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'products', methodology: `Qoldiq <= ${threshold}`, scopedToUser: isCashier }),
      data: {
        threshold,
        totalLowStockFound: lowStock.length,
        items: lowStock.map((p) => ({
          id: p.id,
          name: p.name_uz || (p as any).name,
          barcode: p.barcode || 'Mavjud emas',
          stockQuantity: p.stock_quantity || 0,
          unit: p.unit || 'dona',
          price: p.price,
          ...(isCashier ? {} : { costPrice: p.cost_price }),
          status: (p.stock_quantity || 0) === 0 ? 'TUGAGAN (0)' : 'KAM QOLGAN',
        })),
      },
      summary: `Omborda ${lowStock.length} ta tovar zaxirasi ${threshold} donadan kam yoki tugagan.`,
    };
  },

  /**
   * 10. Slow moving products
   */
  get_slow_moving_products: (args: { days?: number }): ToolResult => {
    const days = Number(args.days) || 14;
    const report = computeComprehensiveAnalytics(`${days}d` as any);
    const slow = report.bottomSellingProducts.filter((p) => p.currentStock > 5).slice(0, 15);
    return {
      tool: 'get_slow_moving_products',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: `${days}d`, source: 'businessAnalyticsEngine', methodology: 'Zaxira > 5, aylanma past' }),
      data: {
        days,
        count: slow.length,
        items: slow.map((p) => ({
          name: p.name,
          category: p.category,
          unitsSold: p.unitsSold,
          currentStock: p.currentStock,
        })),
      },
      summary: `Oxirgi ${days} kun ichida zaxirasi ko‘p, lekin deyarli sotilmagan ${slow.length} ta tovar mavjud.`,
    };
  },

  /**
   * 11. Inventory Movements & Expiring Batches
   */
  get_inventory_movements_and_expiry: (args: { daysToExpire?: number; limit?: number }): ToolResult => {
    const daysToExpire = Math.max(1, Number(args.daysToExpire) || 14);
    const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));
    const today = getTashkentDateString();
    const cutoffIso = new Date(Date.now() + daysToExpire * 86400000).toISOString().slice(0, 10);

    const batches = db.getProductBatches();
    const expired = batches.filter((b) => (b.remainingQuantity || 0) > 0 && b.expiryDate && b.expiryDate < today);
    const expiringSoon = batches.filter(
      (b) => (b.remainingQuantity || 0) > 0 && b.expiryDate && b.expiryDate >= today && b.expiryDate <= cutoffIso
    );
    const writeOffs = db.getWriteOffs().slice(0, limit);
    const movements = db.getInventoryMovements(undefined, limit);

    return {
      tool: 'get_inventory_movements_and_expiry',
      timestamp: today,
      meta: buildMeta({
        period: `${today} .. ${cutoffIso}`,
        source: 'product_batches & inventory_movements & write_offs',
        methodology: `Muddati o‘tgan va keyingi ${daysToExpire} kunda tugaydigan partiyalar + harakatlar`,
      }),
      data: {
        expiredBatchesCount: expired.length,
        expiredBatches: expired.slice(0, 10),
        expiringSoonCount: expiringSoon.length,
        expiringSoon: expiringSoon.slice(0, 12),
        recentWriteOffsCount: writeOffs.length,
        recentWriteOffs: writeOffs.slice(0, 8),
        recentMovementsCount: movements.length,
        recentMovements: movements.slice(0, 10),
      },
      summary: `Partiyalar nazorati: ${expired.length} ta muddati o‘tgan, ${expiringSoon.length} ta keyingi ${daysToExpire} kunda tugaydigan partiya. Oxirgi ${writeOffs.length} ta hisobdan chiqarish va ${movements.length} ta ombor harakati qayd etilgan.`,
    };
  },

  /**
   * 12. Product search analytics
   */
  get_product_search_statistics: (): ToolResult => {
    const searches = typeof (db as any).getSearchHistory === 'function' ? (db as any).getSearchHistory() : [];
    const queryCounts: Record<string, number> = {};
    searches.forEach((s: any) => {
      const q = (s.query || '').trim().toLowerCase();
      if (q) queryCounts[q] = (queryCounts[q] || 0) + 1;
    });

    const topSearches = Object.entries(queryCounts)
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    return {
      tool: 'get_product_search_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'search_history', methodology: 'Mijozlar qidiruv jurnali chastotasi' }),
      data: {
        totalSearchLogs: searches.length,
        topSearches,
      },
      summary: `Mijozlar tomonidan eng ko‘p qidirilgan so‘rovlar: ${topSearches.slice(0, 5).map((s) => `"${s.query}" (${s.count} marta)`).join(', ') || 'Hozircha qidiruv tarixi bo‘sh'}.`,
    };
  },

  /**
   * 13. Customer statistics (+ aliases get_top_customers & get_customer_retention_metrics)
   */
  get_customer_statistics: (): ToolResult => {
    const customers = db.getCustomers();
    const orders = db.getOrders().filter((o) => o.status !== 'Bekor qilindi');
    const custMap: Record<string, { ordersCount: number; totalSpent: number; lastOrder: string }> = {};

    orders.forEach((o) => {
      const cid = o.customer_id;
      if (cid) {
        if (!custMap[cid]) custMap[cid] = { ordersCount: 0, totalSpent: 0, lastOrder: '' };
        custMap[cid].ordersCount += 1;
        custMap[cid].totalSpent += o.total || 0;
        if (!custMap[cid].lastOrder || o.created_at > custMap[cid].lastOrder) {
          custMap[cid].lastOrder = o.created_at;
        }
      }
    });

    const topVip = customers
      .map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        ordersCount: custMap[c.id]?.ordersCount || c.orderCount || (c as any).orders_count || 0,
        totalSpent: custMap[c.id]?.totalSpent || c.totalSpent || (c as any).total_spent || 0,
        cashbackBalance: c.loyaltyPoints || (c as any).cashback_balance || 0,
      }))
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 10);

    const repeatCount = Object.values(custMap).filter((c) => c.ordersCount > 1).length;
    const activeCount = Object.keys(custMap).length;
    const repeatRate = activeCount > 0 ? Math.round((repeatCount / activeCount) * 100) : 0;

    return {
      tool: 'get_customer_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'customers & orders', methodology: 'Faol va takroriy xarid qiluvchilar tahlili' }),
      data: {
        totalRegistered: customers.length,
        activeCustomersWithOrders: activeCount,
        repeatCustomers: repeatCount,
        repeatCustomerRatePercent: repeatRate,
        topVipCustomers: topVip,
      },
      summary: `Jami ${customers.length} ta mijoz ro‘yxatdan o‘tgan. Ulardan ${activeCount} nafari faol xarid qilgan, takroriy xarid foizi: ${repeatRate}%.`,
    };
  },

  get_top_customers: (args: { limit?: number } = {}): ToolResult => {
    const res = saharAiTools.get_customer_statistics();
    const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
    const list = (res.data?.topVipCustomers || []).slice(0, limit);
    return {
      ...res,
      tool: 'get_top_customers',
      data: { topVipCustomers: list, totalRegistered: res.data?.totalRegistered },
      summary: `Eng yirik top-${list.length} VIP mijozlar ro‘yxati olindi.`,
    };
  },

  get_customer_retention_metrics: (): ToolResult => {
    const res = saharAiTools.get_customer_statistics();
    return {
      ...res,
      tool: 'get_customer_retention_metrics',
    };
  },

  get_customer_details: (args: { query?: string }): ToolResult => {
    const q = (args.query || '').trim().toLowerCase();
    if (!q) {
      return {
        tool: 'get_customer_details',
        timestamp: getTashkentDateString(),
        data: { found: 0, customers: [] },
        summary: 'Mijoz ismi, telefoni yoki ID kiritilmadi.',
      };
    }
    const customers = db.getCustomers();
    const matches = customers
      .filter(
        (c) =>
          (c.id || '').toLowerCase().includes(q) ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        ordersCount: c.orderCount ?? (c as any).orders_count ?? 0,
        totalSpent: c.totalSpent ?? (c as any).total_spent ?? 0,
        cashbackBalance: c.loyaltyPoints ?? (c as any).cashback_balance ?? 0,
        telegramId: c.telegramId || (c as any).telegram_id || null,
      }));
    return {
      tool: 'get_customer_details',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'customers', methodology: 'Mijoz profili qidiruvi' }),
      data: { query: q, found: matches.length, customers: matches },
      summary:
        matches.length > 0
          ? `"${q}" bo‘yicha ${matches.length} ta mijoz topildi: ${matches[0].name} (Keshbek: ${matches[0].cashbackBalance.toLocaleString()} so‘m).`
          : `"${q}" bo‘yicha mijoz topilmadi.`,
    };
  },

  /**
   * 14. Order statistics (+ alias get_orders_summary)
   */
  get_order_statistics: (args: { period?: string }): ToolResult => {
    const period = args.period || '30d';
    const report = computeComprehensiveAnalytics(period as any);
    return {
      tool: 'get_order_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: report.periodLabel, source: 'businessAnalyticsEngine', methodology: 'Online + POS buyurtmalar status kesimi' }),
      data: {
        period: report.periodLabel,
        totalOrders: report.kpis.totalOrders,
        deliveredOrders: report.kpis.deliveredOrders,
        pendingOrders: report.kpis.pendingOrders,
        cancelledOrders: report.kpis.cancelledOrders,
        cancellationRatePercent: report.kpis.cancellationRatePercent,
        averageCheck: report.kpis.averageCheck,
      },
      summary: `${report.periodLabel} davrida jami ${report.kpis.totalOrders} ta buyurtma qayd etilgan (${report.kpis.deliveredOrders} tasi yetkazilgan, ${report.kpis.cancelledOrders} tasi bekor qilingan - ${report.kpis.cancellationRatePercent}%).`,
    };
  },

  get_orders_summary: (args: { period?: string }): ToolResult => {
    const base = saharAiTools.get_order_statistics(args);
    return {
      ...base,
      tool: 'get_orders_summary',
    };
  },

  /**
   * 15. Bot visitors & conversion
   */
  get_bot_visitors: (): ToolResult => {
    const report = computeComprehensiveAnalytics('30d');
    const customers = db.getCustomers();
    const tgLinked = customers.filter((c) => c.telegramId || (c as any).telegram_id).length;
    return {
      tool: 'get_bot_visitors',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: '30d', source: 'analytics_events & customers', methodology: 'Bot tashriflari va konversiya' }),
      data: {
        botVisitsCount: report.kpis.botVisitsCount,
        appOpenCount: report.kpis.appOpenCount,
        telegramLinkedUsers: tgLinked,
        orderConversionRatePercent: report.kpis.orderConversionRatePercent,
      },
      summary: `Oxirgi 30 kunda Telegram botga tashriflar: ${report.kpis.botVisitsCount}, Ilova ochilishi: ${report.kpis.appOpenCount}, Konversiya: ${report.kpis.orderConversionRatePercent}%.`,
    };
  },

  /**
   * 16. Average order value
   */
  get_average_order_value: (args: { period?: string }): ToolResult => {
    const period = args.period || '30d';
    const report = computeComprehensiveAnalytics(period as any);
    return {
      tool: 'get_average_order_value',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: report.periodLabel, source: 'businessAnalyticsEngine', methodology: 'Tushum / jami buyurtmalar' }),
      data: {
        period: report.periodLabel,
        averageCheck: report.kpis.averageCheck,
        averageProfitPerOrder: report.kpis.averageProfitPerOrder,
        totalOrders: report.kpis.totalOrders,
        grossRevenue: report.kpis.grossRevenue,
      },
      summary: `${report.periodLabel} bo‘yicha o‘rtacha chek miqdori: ${report.kpis.averageCheck.toLocaleString()} so‘m (Har bir buyurtmadan o‘rtacha sof foyda: ${report.kpis.averageProfitPerOrder.toLocaleString()} so‘m).`,
    };
  },

  /**
   * 17. Cashback statistics (+ alias get_cashback_analytics)
   */
  get_cashback_statistics: (): ToolResult => {
    const customers = db.getCustomers();
    const txs = db.getLoyaltyTransactions();
    const totalCashbackHeld = customers.reduce(
      (sum, c) => sum + (c.loyaltyPoints || (c as any).cashback_balance || 0),
      0
    );
    const usersWithCashback = customers.filter(
      (c) => (c.loyaltyPoints || (c as any).cashback_balance || 0) > 0
    ).length;

    const totalEarned = txs.filter((t) => t.points > 0).reduce((s, t) => s + t.points, 0);
    const totalRedeemed = Math.abs(txs.filter((t) => t.points < 0).reduce((s, t) => s + t.points, 0));

    return {
      tool: 'get_cashback_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'customers & loyalty_transactions', methodology: 'Faol keshbek balansi va tranzaksiyalar jami' }),
      data: {
        totalCashbackInCirculation: totalCashbackHeld,
        usersWithActiveCashback: usersWithCashback,
        averageCashbackPerUser: usersWithCashback > 0 ? Math.round(totalCashbackHeld / usersWithCashback) : 0,
        totalTransactionsCount: txs.length,
        totalEarnedHistory: totalEarned,
        totalRedeemedHistory: totalRedeemed,
        standardCashbackRatePercent: 1.5,
      },
      summary: `Mijozlar hisobidagi jami faol keshbek: ${totalCashbackHeld.toLocaleString()} so‘m (${usersWithCashback} ta mijozda). Jami tranzaksiyalar: ${txs.length} ta.`,
    };
  },

  get_cashback_analytics: (): ToolResult => {
    const base = saharAiTools.get_cashback_statistics();
    return { ...base, tool: 'get_cashback_analytics' };
  },

  /**
   * 18. Inventory valuation statistics (+ alias get_inventory_summary)
   */
  get_inventory_statistics: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    const report = computeComprehensiveAnalytics('today');
    const isCashier = isCashierOnlyContext(authContext);
    return {
      tool: 'get_inventory_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'businessAnalyticsEngine', methodology: 'Ombor qoldiqlari jami', scopedToUser: isCashier }),
      data: {
        totalStockItems: report.inventoryHealth.totalStockItems,
        outOfStockCount: report.inventoryHealth.outOfStockCount,
        lowStockCount: report.inventoryHealth.lowStockCount,
        ...(isCashier
          ? {}
          : {
              totalInventoryValueRetail: report.inventoryHealth.totalInventoryValueRetail,
              totalInventoryValueCost: report.inventoryHealth.totalInventoryValueCost,
              potentialStockProfit: report.inventoryHealth.potentialStockProfit,
            }),
      },
      summary: isCashier
        ? `Ombor qoldig‘i: ${report.inventoryHealth.totalStockItems.toLocaleString()} dona tovar (Kam qolgan: ${report.inventoryHealth.lowStockCount}, Tugagan: ${report.inventoryHealth.outOfStockCount}).`
        : `Ombor tahlili: Jami ${report.inventoryHealth.totalStockItems.toLocaleString()} dona mahsulot mavjud. Tannarx qiymati: ${report.inventoryHealth.totalInventoryValueCost.toLocaleString()} so‘m, Sotuv qiymati: ${report.inventoryHealth.totalInventoryValueRetail.toLocaleString()} so‘m, Kutilayotgan potensial foyda: ${report.inventoryHealth.potentialStockProfit.toLocaleString()} so‘m.`,
    };
  },

  get_inventory_summary: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    const base = saharAiTools.get_inventory_statistics(args, authContext);
    return { ...base, tool: 'get_inventory_summary' };
  },

  /**
   * 19. Product info lookup (strips costPrice & margin for Cashiers) (+ alias get_product_details)
   */
  get_product_info: (args: { query?: string }, authContext?: UserAuthContext): ToolResult => {
    const q = (args.query || '').trim().toLowerCase();
    const isCashier = isCashierOnlyContext(authContext);
    if (!q) {
      return {
        tool: 'get_product_info',
        timestamp: getTashkentDateString(),
        data: null,
        summary: 'Mahsulot nomi yoki shtrix-kodi kiritilmadi.',
      };
    }

    const allProducts = db.getProducts();
    const directMatches = allProducts.filter(
      (p) =>
        (p.name_uz || '').toLowerCase().includes(q) ||
        ((p as any).name || '').toLowerCase().includes(q) ||
        (p.barcode || '').includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
    );
    const normMatches = findMatchingProductsNormalized(args.query || '');
    const seenIds = new Set<string>();
    const matches = [...directMatches, ...normMatches].filter((p) => {
      if (seenIds.has(p.id)) return false;
      seenIds.add(p.id);
      return true;
    });

    if (matches.length === 0) {
      return {
        tool: 'get_product_info',
        timestamp: getTashkentDateString(),
        data: { query: q, found: 0, items: [] },
        summary: `"${q}" so‘rovi bo‘yicha bazada hech qanday mahsulot topilmadi.`,
      };
    }

    const batches = db.getProductBatches();
    const results = matches.slice(0, 5).map((p) => {
      const prodBatches = batches.filter((b) => b.productId === p.id);
      const baseItem: Record<string, any> = {
        id: p.id,
        name: p.name_uz || (p as any).name,
        category: p.category_id,
        barcode: p.barcode || 'Mavjud emas',
        sku: p.sku || 'Mavjud emas',
        price: p.price,
        stockQuantity: p.stock_quantity || 0,
        unit: p.unit || 'dona',
        batchesCount: prodBatches.length,
        nearestExpiryDate: prodBatches[0]?.expiryDate || 'Noma‘lum',
      };
      if (!isCashier) {
        baseItem.costPrice = p.cost_price;
        baseItem.marginAmount = Math.max(0, p.price - (p.cost_price || 0));
        baseItem.marginPercent = p.price > 0 ? Math.round(((p.price - (p.cost_price || 0)) / p.price) * 100) : 0;
      }
      return baseItem;
    });

    const first = results[0];
    return {
      tool: 'get_product_info',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'products & batches', methodology: 'Mahsulot qidiruvi', scopedToUser: isCashier }),
      data: { query: q, found: matches.length, items: results },
      summary: isCashier
        ? `"${q}" bo‘yicha ${matches.length} ta mahsulot topildi: ${first.name} (Sotuv narxi: ${first.price.toLocaleString()} so‘m, Qoldiq: ${first.stockQuantity} ${first.unit}).`
        : `"${q}" bo‘yicha ${matches.length} ta mahsulot topildi: ${first.name} (Narxi: ${first.price.toLocaleString()} so‘m, Tannarx: ${(first.costPrice || 0).toLocaleString()} so‘m, Qoldiq: ${first.stockQuantity} ${first.unit}).`,
    };
  },

  get_product_details: (args: { query?: string }, authContext?: UserAuthContext): ToolResult => {
    const base = saharAiTools.get_product_info(args, authContext);
    return { ...base, tool: 'get_product_details' };
  },

  /**
   * 20. Category performance (+ alias get_category_analytics)
   */
  get_category_statistics: (): ToolResult => {
    const report = computeComprehensiveAnalytics('30d');
    return {
      tool: 'get_category_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ period: report.periodLabel, source: 'businessAnalyticsEngine', methodology: 'Kategoriyalar bo‘yicha daromad va marja' }),
      data: {
        period: report.periodLabel,
        categories: report.categoryPerformance.map((c) => ({
          name: c.name,
          revenue: c.revenue,
          profit: c.profit,
          marginPercent: c.marginPercent,
          unitsSold: c.unitsSold,
          sharePercent: c.sharePercent,
        })),
      },
      summary: `Kategoriyalar bo‘yicha tahlil (${report.categoryPerformance.length} ta): ${report.categoryPerformance.slice(0, 3).map((c) => `${c.name} (${c.marginPercent}%)`).join(', ')}.`,
    };
  },

  get_category_analytics: (): ToolResult => {
    const base = saharAiTools.get_category_statistics();
    return { ...base, tool: 'get_category_analytics' };
  },

  /**
   * 21. Branch statistics
   */
  get_branch_statistics: (): ToolResult => {
    const dailySales = db.getDailySales();
    const branchStats: Record<string, { totalRevenue: number; cash: number; card: number; electronic: number; daysCount: number }> = {};

    dailySales.forEach((s) => {
      const b = s.branch || 'Bosh do‘kon';
      if (!branchStats[b]) branchStats[b] = { totalRevenue: 0, cash: 0, card: 0, electronic: 0, daysCount: 0 };
      branchStats[b].totalRevenue += s.totalAmount || 0;
      branchStats[b].cash += s.cashAmount || 0;
      branchStats[b].card += s.cardAmount || 0;
      branchStats[b].electronic += s.electronicAmount || 0;
      branchStats[b].daysCount += 1;
    });

    return {
      tool: 'get_branch_statistics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'daily_sales', methodology: 'Filiallar kesimida savdo' }),
      data: {
        branches: Object.entries(branchStats).map(([name, data]) => ({
          name,
          totalRevenue: data.totalRevenue,
          cash: data.cash,
          card: data.card,
          electronic: data.electronic,
          salesDaysCount: data.daysCount,
        })),
      },
      summary: `Filiallar bo‘yicha ko‘rsatkichlar hisoblandi (${Object.keys(branchStats).length} ta filial).`,
    };
  },

  /**
   * 22. Order lookup by ID/Number/Phone
   */
  get_order_status: (args: { query?: string }): ToolResult => {
    const rawQ = (args.query || '').trim();
    if (!rawQ) {
      return {
        tool: 'get_order_status',
        timestamp: getTashkentDateString(),
        data: null,
        summary: 'Buyurtma raqami yoki qidiruv so‘rovi kiritilmadi.',
      };
    }

    const cleanQ = rawQ.replace(/^[#№]/, '').toLowerCase();
    const allOrders = db.getOrders();
    const couriers = db.getCouriers();

    const matches = allOrders.filter((o) => {
      const idStr = String(o.id || '').toLowerCase();
      const numStr = String(o.orderNumber || (o as any).order_number || '').toLowerCase();
      const custName = String(o.customer_name || (o as any).customerName || '').toLowerCase();
      const custPhone = String(o.customer_phone || (o as any).customerPhone || '').toLowerCase();
      return idStr.includes(cleanQ) || numStr.includes(cleanQ) || custName.includes(cleanQ) || custPhone.includes(cleanQ);
    });

    if (matches.length === 0) {
      return {
        tool: 'get_order_status',
        timestamp: getTashkentDateString(),
        data: { query: rawQ, found: 0, orders: [] },
        summary: `"${rawQ}" bo‘yicha bazada hech qanday buyurtma topilmadi.`,
      };
    }

    const formatted = matches.slice(0, 5).map((o) => {
      const courier = o.courier_id ? couriers.find((c) => c.id === o.courier_id) : null;
      return {
        id: o.id,
        orderNumber: o.orderNumber || (o as any).order_number || o.id,
        status: o.status,
        canonicalStatus: (o as any).canonical_status || o.status,
        customerName: o.customer_name || (o as any).customerName || 'Noma‘lum',
        customerPhone: o.customer_phone || (o as any).customerPhone || '',
        deliveryAddress: o.delivery_address || (o as any).deliveryAddress || 'Manzil ko‘rsatilmagan',
        total: o.total || 0,
        itemsCount: (o.items || []).length,
        itemsSummary: (o.items || []).map((i: any) => `${i.product_name || i.name} (${i.quantity}x)`).join(', '),
        createdAt: o.created_at,
        assignedCourier: courier
          ? { id: courier.id, name: courier.fullName || (courier as any).name || 'Kuryer', phone: courier.phone || courier.phoneNumber || '' }
          : null,
      };
    });

    const top = formatted[0];
    const courierInfo = top.assignedCourier
      ? `Biriktirilgan kuryer: ${top.assignedCourier.name} (${top.assignedCourier.phone}).`
      : 'Hozircha kuryer biriktirilmagan.';

    return {
      tool: 'get_order_status',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'orders & couriers', methodology: 'Buyurtma holati qidiruvi' }),
      data: { query: rawQ, found: matches.length, orders: formatted },
      summary: `Buyurtma #${top.orderNumber}: Holati "${top.status}", Jami: ${top.total.toLocaleString()} so‘m. Manzil: ${top.deliveryAddress}. ${courierInfo}`,
    };
  },

  /**
   * 23. Courier assignments & Delivery metrics
   */
  get_courier_assignments: (args: { query?: string }): ToolResult => {
    const couriers = db.getCouriers();
    const orders = db.getOrders();
    const activeStatuses = ['Kuryerga berildi', 'Kuryer qabul qildi', 'Ombordan olindi', 'Yetkazib berilmoqda', 'READY_FOR_COURIER', 'ASSIGNED_TO_COURIER', 'COURIER_ACCEPTED', 'PICKED_UP', 'ON_THE_WAY'];

    const courierData = couriers.map((c) => {
      const assignedOrders = orders.filter((o) => o.courier_id === c.id && activeStatuses.includes(o.status));
      const isOnline = c.status === 'ONLINE' || Boolean((c as any).is_online) || Boolean(c.isActive);
      const courierName = c.fullName || (c as any).name || 'Kuryer';
      const courierPhone = c.phone || c.phoneNumber || '';

      return {
        id: c.id,
        name: courierName,
        phone: courierPhone,
        status: c.status || (isOnline ? 'online' : 'offline'),
        isOnline,
        activeOrdersCount: assignedOrders.length,
        orders: assignedOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber || (o as any).order_number || o.id,
          status: o.status,
          total: o.total,
          deliveryAddress: o.delivery_address,
          customerName: o.customer_name,
        })),
      };
    });

    const q = (args.query || '').trim().toLowerCase();
    const filtered = q ? courierData.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)) : courierData;
    const totalActiveOrders = courierData.reduce((sum, c) => sum + c.activeOrdersCount, 0);
    const onlineCount = courierData.filter((c) => c.isOnline).length;

    return {
      tool: 'get_courier_assignments',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'couriers & orders', methodology: 'Faol kuryer va buyurtma taqsimoti' }),
      data: {
        totalCouriers: couriers.length,
        onlineCouriers: onlineCount,
        totalActiveDeliveringOrders: totalActiveOrders,
        couriers: filtered,
      },
      summary: `Jami ${couriers.length} ta kuryer mavjud (${onlineCount} tasi onlayn). Hozirda kuryerlarda ${totalActiveOrders} ta faol buyurtma bor.`,
    };
  },

  get_delivery_metrics: (): ToolResult => {
    const base = saharAiTools.get_courier_assignments({});
    const orders = db.getOrders();
    const delivered = orders.filter(
      (o) =>
        (o.status as string) === 'Yetkazib berildi' ||
        (o.status as string) === 'Yakunlandi' ||
        (o as any).canonical_status === 'DELIVERED'
    ).length;
    return {
      ...base,
      tool: 'get_delivery_metrics',
      data: {
        ...base.data,
        totalDeliveredAllTime: delivered,
      },
    };
  },

  /**
   * 24. POS & Shift Analytics (Scoped for Cashier)
   */
  get_pos_shift_analytics: (args: { date?: string; cashierId?: string } = {}, authContext?: UserAuthContext): ToolResult => {
    const today = args.date || getTashkentDateString();
    const isCashier = isCashierOnlyContext(authContext);
    const targetCashierId = isCashier ? authContext?.userId : args.cashierId;

    const shifts = db.getPosShifts({ cashierId: targetCashierId || undefined });
    const scopedShifts = isCashier ? shifts.filter((s) => s.cashier_id === authContext?.userId) : shifts;
    const pos = db.getPosDashboardReport({
      date: today,
      cashierId: targetCashierId,
      role: isCashier ? 'cashier' : authContext?.userRole,
    });

    const openShifts = scopedShifts.filter((s) => s.status === 'OPEN');
    const closedShifts = scopedShifts.filter((s) => s.status === 'CLOSED');

    return {
      tool: 'get_pos_shift_analytics',
      timestamp: today,
      meta: buildMeta({
        period: today,
        source: 'pos_shifts & pos_dashboard_report',
        methodology: isCashier ? 'Faqat joriy kassirning shaxsiy smena ko‘rsatkichlari' : 'Barcha kassa smenalari va naqd/karta taqsimoti',
        scopedToUser: isCashier,
      }),
      data: {
        date: today,
        totalRealizedRevenue: isCashier ? pos.offline.revenue : pos.totals.realizedRevenue,
        offlineRevenue: pos.offline.revenue,
        offlineTxCount: pos.offline.transactionsCount,
        ...(isCashier ? {} : { onlineRealizedRevenue: pos.online.realizedRevenue, onlinePendingUnpaid: pos.online.unpaidPendingAmount }),
        paymentBreakdown: {
          cash: pos.totals.cashAmount,
          card: pos.totals.cardAmount,
          click: pos.totals.clickAmount,
          payme: pos.totals.paymeAmount,
        },
        openShiftsCount: openShifts.length,
        closedShiftsCount: closedShifts.length,
        recentShifts: scopedShifts.slice(0, 10).map((s) => ({
          id: s.id,
          shiftNumber: s.shift_number,
          date: s.business_date,
          cashierName: s.cashier_name,
          status: s.status,
          totalSales: s.total_sales,
          expectedCash: s.expected_cash,
          actualCash: s.actual_cash,
          variance: s.actual_cash !== undefined ? s.actual_cash - s.expected_cash : 0,
        })),
      },
      summary: isCashier
        ? `Sizning bugungi (${today}) kassa smenangiz: ${pos.offline.revenue.toLocaleString()} so‘m savdo, ${pos.offline.transactionsCount} ta chek.`
        : `POS va Smenalar (${today}): Realizatsiya ${pos.totals.realizedRevenue.toLocaleString()} so‘m (${pos.totals.totalTransactions} ta tranzaksiya). Ochiq smenalar: ${openShifts.length} ta.`,
    };
  },

  /**
   * 25. Suppliers & Payables Analytics
   */
  get_supplier_analytics: (args: { query?: string; onlyWithDebt?: boolean } = {}): ToolResult => {
    let suppliers = db.getSuppliers();
    const pos = db.getPurchaseOrders();
    const returns = db.getSupplierReturns();

    if (args.query) {
      const q = args.query.trim().toLowerCase();
      suppliers = suppliers.filter((s) => s.name.toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q));
    }
    if (args.onlyWithDebt) {
      suppliers = suppliers.filter((s) => (s.current_debt || 0) > 0);
    }

    const totalDebt = suppliers.reduce((s, x) => s + (x.current_debt || 0), 0);
    const totalAdvance = suppliers.reduce((s, x) => s + (x.advance_balance || 0), 0);

    return {
      tool: 'get_supplier_analytics',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'suppliers & purchase_orders & supplier_returns', methodology: 'Ta’minotchi qarzlari va xarid buyurtmalari' }),
      data: {
        suppliersCount: suppliers.length,
        totalDebtUzs: totalDebt,
        totalAdvanceUzs: totalAdvance,
        openPurchaseOrdersCount: pos.filter((p) => p.status !== 'RECEIVED' && p.status !== 'CANCELLED').length,
        totalReturnsCount: returns.total ?? returns.returns.length,
        suppliers: suppliers.slice(0, 20).map((s) => ({
          id: s.id,
          name: s.name,
          phone: s.phone,
          category: s.category,
          currentDebt: s.current_debt || 0,
          advanceBalance: s.advance_balance || 0,
          totalPurchases: s.total_purchases || 0,
        })),
      },
      summary: `Yetkazib beruvchilar: ${suppliers.length} ta hamkor, jami kreditor qarzi ${totalDebt.toLocaleString()} so‘m, avans ${totalAdvance.toLocaleString()} so‘m.`,
    };
  },

  /**
   * 26. System Health & SSoT Audit Tool
   */
  get_system_health_and_audit: (): ToolResult => {
    const audit = runSystemIntelligenceAudit();
    return {
      tool: 'get_system_health_and_audit',
      timestamp: audit.checkedAt,
      meta: buildMeta({ source: 'system_audit_engine', methodology: 'SSoT moslik, ombor, partiya, kassa smena va xavfsizlik tekshiruvi' }),
      data: audit,
      summary: `Tizim auditi (${audit.status}): SSoT farq ${audit.ssotCheck.differenceUzs.toLocaleString()} so‘m, ${audit.anomalies.length} ta anomaliya topildi (manfiy qoldiq: ${audit.inventoryChecks.negativeStockProducts}, muddati o‘tgan partiya: ${audit.inventoryChecks.expiredBatchesWithQty}).`,
    };
  },

  /**
   * 27. Sales & Demand Forecast (with strict data-completeness honesty)
   */
  get_sales_and_demand_forecast: (args: { daysAhead?: number } = {}): ToolResult => {
    const daysAhead = Math.min(30, Math.max(1, Number(args.daysAhead) || 7));
    const report = computeComprehensiveAnalytics('30d');
    const dynamics = report.charts.revenueDynamics || [];
    const activeDays = dynamics.filter((d) => (d.revenue || 0) > 0 || (d.orders || 0) > 0);
    const activeCount = activeDays.length;

    const recentSlice = activeDays.slice(-7);
    const avgDailyRevenue =
      recentSlice.length > 0
        ? Math.round(recentSlice.reduce((s, d) => s + (d.revenue || 0), 0) / recentSlice.length)
        : 0;
    const avgDailyOrders =
      recentSlice.length > 0
        ? Number((recentSlice.reduce((s, d) => s + (d.orders || 0), 0) / recentSlice.length).toFixed(1))
        : 0;

    const projectedRevenue = avgDailyRevenue * daysAhead;
    const stockoutRisks = report.topSellingProducts
      .map((p) => {
        const avgDailyUnits = (p.unitsSold || 0) / 30;
        const daysRemaining = avgDailyUnits > 0 ? Math.round((p.currentStock || 0) / avgDailyUnits) : 999;
        return {
          name: p.name,
          currentStock: p.currentStock,
          avgDailyUnits: Number(avgDailyUnits.toFixed(2)),
          estimatedDaysLeft: daysRemaining,
        };
      })
      .filter((p) => p.avgDailyUnits > 0 && p.estimatedDaysLeft <= daysAhead + 3)
      .sort((a, b) => a.estimatedDaysLeft - b.estimatedDaysLeft)
      .slice(0, 10);

    const isSufficient = activeCount >= 7;

    return {
      tool: 'get_sales_and_demand_forecast',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        period: `Keyingi ${daysAhead} kun [PROGNOZ]`,
        source: 'businessAnalyticsEngine (30d tarix)',
        methodology: isSufficient
          ? 'Oxirgi 7 faol kun o‘rtacha harakatlanuvchi qiymati (Simple Moving Average)'
          : 'Ma’lumot kam (< 7 faol savdo kuni) — taxminiy orientir [PROGNOZ]',
        completeness: isSufficient ? 'COMPLETE' : 'INSUFFICIENT_DATA',
      }),
      data: {
        isForecast: true,
        tag: '[PROGNOZ]',
        daysAhead,
        activeHistoryDaysCount: activeCount,
        historySufficient: isSufficient,
        avgDailyRevenue,
        avgDailyOrders,
        projectedRevenue,
        stockoutRisks,
      },
      summary: isSufficient
        ? `[PROGNOZ] Keyingi ${daysAhead} kun uchun taxminiy tushum: ~${projectedRevenue.toLocaleString()} so‘m (kuniga o‘rtacha ${avgDailyRevenue.toLocaleString()} so‘m). Zaxira tugash xavfi bor tovarlar: ${stockoutRisks.length} ta.`
        : `[PROGNOZ — MA’LUMOT KAM] Bazada faqat ${activeCount} kunlik faol savdo tarixi mavjud (aniq prognoz uchun kamida 7 kun kerak). Mavjud o‘rtacha asosida taxmin: ~${projectedRevenue.toLocaleString()} so‘m.`,
    };
  },

  /**
   * 28. Generate & save downloadable Business Report
   */
  generate_business_report: (args: { reportType?: AiReportType; period?: string }, authContext?: UserAuthContext): ToolResult => {
    const validTypes: AiReportType[] = [
      'KUNLIK',
      'HAFTALIK',
      'OYLIK',
      'SOF_FOYDA',
      'OMBOR',
      'MAHSULOTLAR',
      'KASSIRLAR',
      'YETKAZIB_BERUVCHILAR',
      'MIJOZLAR',
      'CASHBACK',
      'SYSTEM_AUDIT',
    ];
    const requested = String(args.reportType || 'KUNLIK').toUpperCase() as AiReportType;
    const reportType: AiReportType = validTypes.includes(requested) ? requested : 'KUNLIK';

    const report = generateAndSaveBusinessReport({
      reportType,
      period: args.period,
      actorId: authContext?.userId || 'admin',
      actorName: authContext?.userName || 'Administrator',
      actorRole: authContext?.userRole || 'admin',
    });

    return {
      tool: 'generate_business_report',
      timestamp: report.createdAt,
      meta: report.meta,
      reportRecord: report,
      data: {
        reportId: report.id,
        reportType: report.reportType,
        title: report.title,
        period: report.period,
        kpis: report.kpis,
        rowsCount: report.rows.length,
        downloadFormats: ['csv', 'xlsx', 'json', 'html'],
      },
      summary: `Hisobot yaratildi: "${report.title}" (${report.rows.length} qator). Yuklab olish tayyor (CSV, Excel, PDF/Chop etish).`,
    };
  },

  /**
   * 29. Pure financial calculation
   */
  calculate_financial_metrics: (args: { amount?: number; percent?: number }): ToolResult => {
    const amount = Number(args.amount) || 0;
    const percent = Number(args.percent) || 0;
    const calculatedValue = Math.round((amount * percent) / 100);

    return {
      tool: 'calculate_financial_metrics',
      timestamp: getTashkentDateString(),
      data: {
        amount,
        percent,
        calculatedValue,
        remainingValue: amount - calculatedValue,
        addedValue: amount + calculatedValue,
      },
      summary: `${amount.toLocaleString()} so‘mning ${percent}% miqdori: ${calculatedValue.toLocaleString()} so‘m.`,
    };
  },

  /**
   * 30. Smart Invoice Analysis Lookup & Follow-up Inspection
   */
  get_smart_invoice_analysis: (
    args: { invoiceId?: string; conversationId?: string; filter?: string } = {},
    authContext?: UserAuthContext,
    conversationId?: string
  ): ToolResult => {
    if (isCashierOnlyContext(authContext) || (authContext && !hasAiPermission(authContext, 'ai.inventory.adjust'))) {
      return {
        tool: 'get_smart_invoice_analysis',
        timestamp: getTashkentDateString(),
        blocked: true,
        data: { error: 'Nakladnoy va tannarx tahlili faqat Administrator / Ombor ruxsati uchun.' },
        summary: 'Nakladnoy va kirim tahlilini ko‘rish huquqi yo‘q.',
      };
    }

    const filter = String(args.filter || 'all').toLowerCase();
    const convId = args.conversationId || conversationId;
    const all = db.getAiSmartInvoices(40);
    let selected = args.invoiceId
      ? all.filter((inv) => inv.id === args.invoiceId || inv.invoiceNumber === args.invoiceId)
      : convId
      ? all.filter((inv) => inv.conversationId === convId)
      : [];

    if (selected.length === 0 && all.length > 0) {
      selected = all.slice(0, 3);
    }

    if (selected.length === 0) {
      return {
        tool: 'get_smart_invoice_analysis',
        timestamp: getTashkentDateString(),
        meta: buildMeta({ source: 'ai_smart_invoices', methodology: 'Smart Invoice tahlil jurnali' }),
        data: { found: 0, filter, invoices: [] },
        summary: 'Hozircha yuklangan nakladnoylar topilmadi. Chatdagi fayl tugmasi orqali rasm yoki PDF nakladnoy yuklang.',
      };
    }

    const filteredLines = selected.flatMap((inv) =>
      inv.lines
        .filter((l) => {
          if (filter === 'new_products') return l.matchStatus === 'NEW_PRODUCT' || l.createAsNewProduct;
          if (filter === 'price_increased') return l.priceDirection === 'INCREASED' || l.priceDirection === 'DECREASED' || Boolean(l.supplierPriceVarianceNote);
          if (filter === 'errors') return l.validationIssues.length > 0 || l.lineMathMismatch || l.unitErrors.length > 0;
          if (filter === 'ambiguous') return l.matchStatus === 'AMBIGUOUS';
          return true;
        })
        .map((l) => ({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber || inv.fileName,
          supplier: inv.matchedSupplierName || inv.supplierName || 'Noma‘lum',
          lineNumber: l.lineNumber,
          rawName: l.rawName,
          barcode: l.barcode || l.matchedBarcode || '-',
          quantity: l.quantity,
          unit: l.unit,
          convertedBaseQuantity: l.convertedBaseQuantity,
          convertedBaseUnit: l.convertedBaseUnit,
          previousCostPrice: l.previousCostPrice,
          newCostPrice: l.newCostPrice,
          costDiffPercent: l.costDiffPercent,
          priceDirection: l.priceDirection,
          lineTotal: l.lineTotal,
          matchStatus: l.matchStatus,
          matchedProductName: l.matchedProductName,
          salePriceWarning: l.salePriceWarning,
          supplierPriceVarianceNote: l.supplierPriceVarianceNote,
          validationIssues: l.validationIssues,
        }))
    );

    const summaries = selected.map((inv) => ({
      id: inv.id,
      fileName: inv.fileName,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      supplierName: inv.matchedSupplierName || inv.supplierName || 'Noma‘lum',
      supplierMatchStatus: inv.supplierMatchStatus,
      status: inv.status,
      totalLines: inv.validationSummary.totalLines,
      totalQuantity: inv.validationSummary.totalQuantity,
      calculatedGrandTotal: inv.calculatedGrandTotal,
      statedGrandTotal: inv.statedGrandTotal,
      grandTotalMismatch: inv.grandTotalMismatch,
      newProductsCount: inv.validationSummary.newProductsCount,
      ambiguousCount: inv.validationSummary.ambiguousCount,
      priceIncreaseCount: inv.validationSummary.priceIncreaseCount,
      priceDecreaseCount: inv.validationSummary.priceDecreaseCount,
      mathErrorsCount: inv.validationSummary.mathErrorsCount,
      isDuplicate: inv.duplicateCheck.isDuplicate,
      duplicateReason: inv.duplicateCheck.duplicateReason,
      criticalIssues: inv.validationSummary.criticalIssues,
      warnings: inv.validationSummary.warnings,
    }));

    return {
      tool: 'get_smart_invoice_analysis',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'ai_smart_invoices & products & inbound_receipts', methodology: `Nakladnoy OCR + katalog va tannarx tahlili (${filter})` }),
      invoices: selected,
      data: {
        found: selected.length,
        filter,
        invoices: summaries,
        filteredLinesCount: filteredLines.length,
        lines: filteredLines.slice(0, 50),
      },
      summary: `${selected.length} ta nakladnoy tahlili topildi (${filteredLines.length} ta mos qator). Jami: ${selected.reduce((s, x) => s + x.calculatedGrandTotal, 0).toLocaleString()} so‘m.`,
    };
  },

  // =========================================================================
  // 31. DIGITAL ADMINISTRATOR 2.0 TOOLS (STRICTLY ADMIN / SUPER_ADMIN)
  // =========================================================================
  get_command_center_summary: (args: { date?: string } = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_command_center_summary');
    const summary = getCommandCenterSummary(authContext || {}, args.date);
    return {
      tool: 'get_command_center_summary',
      timestamp: summary.lastSyncedAt,
      meta: buildMeta({ source: 'saharAiAdminCoreService (10 jonli bo‘lim)', methodology: 'Real-time cross-module alerts, approvals & health' }),
      data: summary,
      summary: `Boshqaruv markazi (${summary.dateFilter}): ${summary.counts.pendingApprovals} ta kutilayotgan amal, ${summary.counts.criticalTotal} ta muhim ogohlantirish, ${summary.counts.delayedOrders} ta kechikkan buyurtma, ${summary.counts.uncompletedTasks} ta ochiq vazifa.`,
    };
  },

  get_daily_briefing: (args: { date?: string } = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_daily_briefing');
    const briefing = generateDailyBriefing(authContext, args.date);
    return {
      tool: 'get_daily_briefing',
      timestamp: briefing.generatedAt,
      meta: buildMeta({ period: briefing.targetSalesDate, source: 'saharAiAdminCoreService', methodology: 'Kunlik boshqaruv brifingi (kechagi yakun + 5 e’tibor nuqtasi)' }),
      dailyBriefing: briefing,
      data: briefing,
      summary: `Kunlik brifing (${briefing.targetSalesDate}): Tushum ${briefing.metrics.yesterdayRevenue.toLocaleString()} so‘m, ${briefing.metrics.orderCount} ta buyurtma, ${briefing.topAttentionPoints.length} ta muhim nuqta.`,
    };
  },

  smart_search_business: (args: { query?: string; domain?: SmartSearchDomain } = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('smart_search_business');
    const q = String(args.query || '').trim();
    const res = smartSearch(q, authContext || {}, (args.domain || 'ALL') as SmartSearchDomain);
    return {
      tool: 'smart_search_business',
      timestamp: res.searchedAt,
      meta: buildMeta({ source: 'smartSearch (15 domen)', methodology: 'UZ/RU normalizatsiya + aniq/yaqin moslik + RBAC filtr' }),
      searchResult: res,
      data: res,
      summary: `"${q}" bo‘yicha ${res.totalHits} ta natija topildi (Aniq: ${res.exactCount}, Yaqin: ${res.approximateCount}).`,
    };
  },

  run_reconciliation_audit: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('run_reconciliation_audit');
    const report = runReconciliationAudit();
    return {
      tool: 'run_reconciliation_audit',
      timestamp: report.checkedAt,
      meta: buildMeta({ source: 'saharAiAdminCoreService (10 tekshiruv sohasi)', methodology: 'Modullararo real tafovut auditi (avtomatik o‘zgartirishsiz)' }),
      reconciliation: report,
      data: report,
      summary: `Reconciliation (${report.areasChecked} soha): ${report.consistentAreas} tasi to‘liq mos, ${report.discrepancyCount} ta tafovut aniqlandi (${report.status}).`,
    };
  },

  manage_ai_tasks: (
    args: { mode?: 'list' | 'create'; title?: string; priority?: any; dueDate?: string } = {},
    authContext?: UserAuthContext
  ): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('manage_ai_tasks');
    if (args.mode === 'create' || (args.title && args.title.trim().length > 0)) {
      const created = createAiTask({ title: String(args.title || 'Yangi vazifa'), priority: args.priority, dueDate: args.dueDate }, authContext || {});
      const all = listAiTasks();
      return {
        tool: 'manage_ai_tasks',
        timestamp: created.createdAt,
        meta: buildMeta({ source: 'ai_tasks', methodology: 'Vazifa yaratish va muddat nazorati' }),
        tasks: all,
        data: { created, tasks: all },
        summary: `Vazifa yaratildi: "${created.title}" (Muddat: ${created.dueDate} ${created.dueTime}, Muhimlik: ${created.priority}).`,
      };
    }
    const tasks = listAiTasks();
    return {
      tool: 'manage_ai_tasks',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ source: 'ai_tasks', methodology: 'Barcha operatsion vazifalar ro‘yxati' }),
      tasks,
      data: { total: tasks.length, tasks },
      summary: `Jami ${tasks.length} ta vazifa mavjud (Ochiq/Kechikkan: ${tasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED').length} ta).`,
    };
  },

  get_smart_reorder_plan: (args: { horizonDays?: number } = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_smart_reorder_plan');
    const plan = generateSmartReorderPlan(Number(args.horizonDays) || 14);
    return {
      tool: 'get_smart_reorder_plan',
      timestamp: plan.generatedAt,
      meta: buildMeta({ source: 'orders + offline_sales + purchase_orders + inbound_receipts', methodology: `${plan.horizonDays} kunlik [TAXMIN] zaxira rejasi` }),
      data: plan,
      summary: `${plan.horizonDays} kunlik zaxira rejasi: ${plan.itemsCount} ta tovar buyurtma qilinishi tavsiya etiladi (taxminiy budjet: ${plan.totalEstimatedCostUzs.toLocaleString()} so‘m).`,
    };
  },

  get_pos_closing_and_handover: (
    args: { date?: string; actualCash?: number; createHandoverDraft?: boolean; notes?: string } = {},
    authContext?: UserAuthContext
  ): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_pos_closing_and_handover');
    const closing = getPosClosingSummary(args.date, args.actualCash);
    const handover = args.createHandoverDraft ? generateShiftHandoverReport(authContext || {}, args.notes, args.date) : undefined;
    return {
      tool: 'get_pos_closing_and_handover',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ period: closing.date, source: 'pos_shifts + offline_sales + orders', methodology: 'Kassa yakuni va smena topshirish tahlili' }),
      data: { closing, handover },
      summary: `Kassa (${closing.date}): Realizatsiya ${closing.totals.realizedRevenue.toLocaleString()} so‘m | Kutilgan naqd: ${closing.totals.expectedDrawerCash.toLocaleString()} so‘m | Farq: ${closing.totals.cashDiscrepancyUzs.toLocaleString()} so‘m.`,
    };
  },

  get_business_advisor_insights: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_business_advisor_insights');
    const res = generateBusinessAdvisorInsights();
    return {
      tool: 'get_business_advisor_insights',
      timestamp: res.generatedAt,
      meta: buildMeta({ period: res.periodAnalyzed, source: 'businessAnalyticsEngine + inventory + margins', methodology: '5 qismli biznes maslahat tahlili' }),
      data: res,
      summary: `Biznes maslahatchi (${res.insights.length} ta tavsiya): ${res.insights.map((i) => i.title).slice(0, 3).join('; ')}.`,
    };
  },

  preview_smart_price_change: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('preview_smart_price_change');
    const preview = args.commandText
      ? parseAndPreviewNaturalPriceCommand(String(args.commandText))
      : previewBulkPriceChange({
          scopeType: args.scopeType || 'INDIVIDUAL',
          productQuery: args.productQuery,
          brand: args.brand,
          categoryId: args.categoryId,
          categoryQuery: args.categoryQuery,
          includeSubcategories: args.includeSubcategories,
          excludeProductIds: args.excludeProductIds,
          excludeNames: args.excludeNames,
          csvText: args.csvText,
          rows: args.rows,
          adjustment: args.adjustment,
        });
    return {
      tool: 'preview_smart_price_change',
      timestamp: preview.createdAt,
      meta: buildMeta({ source: 'Module 24 Smart Price Manager', methodology: 'Preview only (bazaga yozilmaydi, marja va aksiya tekshiruvi bilan)' }),
      pricePreview: preview,
      data: preview,
      summary: `Narx o‘zgarishi ko‘rib chiqilmoqda (${preview.scopeLabel}): ${preview.summary.affectedCount} ta mahsulot o‘zgaradi, ${preview.summary.ruleViolationCount} ta ogohlantirish.`,
    };
  },

  // =========================================================================
  // HUMAN-IN-THE-LOOP ACTION PREPARATION TOOLS (NEVER EXECUTE WITHOUT APPROVE)
  // =========================================================================
  prepare_create_product: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_product', 'CREATE_PRODUCT', args, authContext, conversationId),

  prepare_update_product: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_product', 'UPDATE_PRODUCT', args, authContext, conversationId),

  prepare_change_price: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_change_price', 'CHANGE_PRICE', args, authContext, conversationId),

  prepare_bulk_price_update: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    isDigitalAdminContext(authContext)
      ? prepareToolWrapper('prepare_bulk_price_update', 'BULK_PRICE_UPDATE', args, authContext, conversationId)
      : digitalAdminDenied('prepare_bulk_price_update'),

  prepare_inventory_inbound: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_inventory_inbound', 'INVENTORY_INBOUND', args, authContext, conversationId),

  prepare_inventory_writeoff: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_inventory_writeoff', 'INVENTORY_WRITEOFF', args, authContext, conversationId),

  prepare_order_status_change: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_order_status_change', 'CHANGE_ORDER_STATUS', args, authContext, conversationId),

  prepare_create_promo: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_promo', 'CREATE_PROMO_CODE', args, authContext, conversationId),

  prepare_cashback_adjustment: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_cashback_adjustment', 'ADJUST_CASHBACK', args, authContext, conversationId),

  prepare_supplier_po: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_supplier_po', 'PREPARE_SUPPLIER_PO', args, authContext, conversationId),

  prepare_marketing_campaign: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_marketing_campaign', 'PREPARE_MARKETING_CAMPAIGN', args, authContext, conversationId),

  get_banners_list: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_banners_list');
    const banners = db.getBanners().map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      status: b.status,
      discount_label: b.discount_label,
      target_type: b.target_type,
      target_url: b.target_url,
      display_order: b.display_order,
    }));
    const activeCount = banners.filter((b) => b.status === 'ACTIVE').length;
    return {
      tool: 'get_banners_list',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR.UZ Banners SSoT', methodology: 'Barcha bannerlar ro‘yxati' }),
      data: { total: banners.length, activeCount, inactiveCount: banners.length - activeCount, banners },
      summary: `Jami ${banners.length} ta banner (${activeCount} ta faol, ${banners.length - activeCount} ta o‘chiq).`,
    };
  },

  scan_low_margin_products: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('scan_low_margin_products');
    const minMargin = Number.isFinite(Number(args.minMarginPercent)) ? Number(args.minMarginPercent) : 12;
    const targetMargin = Math.min(80, Math.max(5, Number.isFinite(Number(args.targetMarginPercent)) ? Number(args.targetMarginPercent) : 20));
    const limit = Math.min(50, Math.max(5, Math.round(Number(args.limit) || 20)));
    const products = db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');

    const flagged: Array<Record<string, any>> = [];
    for (const p of products) {
      const sell = Number(p.price || 0);
      const cost = Number(p.cost_price ?? p.costPrice ?? 0);
      const lastCost = Number(p.last_purchase_cost ?? 0);
      if (sell <= 0 || cost <= 0) continue;
      const effectiveCost = Math.max(cost, lastCost);
      const { grossMarginPercent } = calculateMarginAndMarkup(sell, effectiveCost);
      const costIncreased = lastCost > 0 && lastCost > cost;
      const isLoss = sell < effectiveCost;
      const isLowMargin = grossMarginPercent !== null && grossMarginPercent < minMargin;
      if (!isLoss && !isLowMargin && !costIncreased) continue;

      const rawRecommended = effectiveCost / (1 - targetMargin / 100);
      const recommendedPrice = roundPriceValue(rawRecommended, '500', 'up');
      flagged.push({
        productId: p.id,
        productName: p.name_uz || p.nameUz || p.id,
        oldPrice: Math.round(sell),
        costPrice: Math.round(cost),
        lastPurchaseCost: lastCost > 0 ? Math.round(lastCost) : undefined,
        currentMarginPercent: grossMarginPercent,
        recommendedPrice,
        priceDiff: recommendedPrice - Math.round(sell),
        severity: isLoss ? 'LOSS' : costIncreased ? 'COST_INCREASED' : 'LOW_MARGIN',
      });
    }

    flagged.sort((a, b) => {
      const sevOrder: Record<string, number> = { LOSS: 0, COST_INCREASED: 1, LOW_MARGIN: 2 };
      const diff = (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9);
      if (diff !== 0) return diff;
      return (a.currentMarginPercent ?? 0) - (b.currentMarginPercent ?? 0);
    });

    const topItems = flagged.slice(0, limit);
    const suggestedBulkItems = topItems
      .filter((it) => it.recommendedPrice > it.oldPrice)
      .map((it) => ({ productId: it.productId, newPrice: it.recommendedPrice }));
    const lossCount = flagged.filter((it) => it.severity === 'LOSS').length;
    const costIncCount = flagged.filter((it) => it.severity === 'COST_INCREASED').length;

    return {
      tool: 'scan_low_margin_products',
      timestamp: new Date().toISOString(),
      meta: buildMeta({
        source: 'Product Cost & Margin Scanner',
        methodology: `Minimal marja: ${minMargin}%, maqsadli marja: ${targetMargin}%, 500 so‘mga yuqoriga yaxlitlangan`,
      }),
      data: {
        totalFlagged: flagged.length,
        lossCount,
        costIncreasedCount: costIncCount,
        minMarginPercent: minMargin,
        targetMarginPercent: targetMargin,
        items: topItems,
        suggestedBulkItems,
      },
      summary: `${flagged.length} ta tovar aniqlandi (zararda: ${lossCount} ta, tannarxi oshgan: ${costIncCount} ta). ${suggestedBulkItems.length} ta mahsulot uchun narx oshirish taklifi tayyor.`,
    };
  },

  prepare_create_banner: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_banner', 'CREATE_BANNER', args, authContext, conversationId),

  prepare_update_banner: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_banner', 'UPDATE_BANNER', args, authContext, conversationId),

  prepare_delete_banner: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_delete_banner', 'DELETE_BANNER', args, authContext, conversationId),

  prepare_create_flash_sale: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_flash_sale', 'CREATE_FLASH_SALE', args, authContext, conversationId),

  prepare_telegram_broadcast: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_telegram_broadcast', 'SEND_TELEGRAM_BROADCAST', args, authContext, conversationId),

  prepare_close_pos_shift: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    isDigitalAdminContext(authContext)
      ? prepareToolWrapper('prepare_close_pos_shift', 'CLOSE_POS_SHIFT', args, authContext, conversationId)
      : digitalAdminDenied('prepare_close_pos_shift'),

  get_bundles_list: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_bundles_list');
    const bundles = db.getProductBundles().map((b) => ({
      id: b.id,
      nameUz: b.nameUz,
      status: b.status,
      bundlePrice: b.bundlePrice,
      originalPriceTotal: b.originalPriceTotal,
      itemsCount: b.items?.length || 0,
    }));
    return {
      tool: 'get_bundles_list',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR.UZ Product Bundles', methodology: 'Barcha kombo to‘plamlar' }),
      data: { total: bundles.length, bundles },
      summary: `Jami ${bundles.length} ta kombo to‘plam mavjud.`,
    };
  },

  get_categories_list: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_categories_list');
    const categories = db.getCategories(true).map((c) => ({
      id: c.id,
      name_uz: c.name_uz || c.nameUz,
      name_ru: c.name_ru || c.nameRu,
      icon: c.icon,
      is_active: c.is_active !== false,
    }));
    return {
      tool: 'get_categories_list',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR.UZ Categories', methodology: 'Barcha katalog bo‘limlari' }),
      data: { total: categories.length, categories },
      summary: `Jami ${categories.length} ta kategoriya mavjud.`,
    };
  },

  get_couriers_and_delivery_config: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_couriers_and_delivery_config');
    const config = db.getDeliveryConfig();
    const couriers = db.getCouriers().map((c) => ({
      id: c.id,
      name: (c as any).fullName || (c as any).name || (c as any).username || c.id,
      phone: (c as any).phoneNumber || (c as any).phone,
      status: c.status,
    }));
    return {
      tool: 'get_couriers_and_delivery_config',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR.UZ Delivery & Couriers', methodology: 'Yetkazib berish tariflari va kuryerlar' }),
      data: {
        deliveryConfig: {
          standardDeliveryFee: config.standardDeliveryFee,
          expressDeliveryFee: config.expressDeliveryFee,
          freeDeliveryThreshold: config.freeDeliveryThreshold,
          minOrderAmount: config.minOrderAmount,
          perKmFee: config.perKmFee,
          baseDeliveryFee: config.baseDeliveryFee,
          maxDeliveryRadiusKm: config.maxDeliveryRadiusKm,
        },
        totalCouriers: couriers.length,
        couriers,
      },
      summary: `${couriers.length} ta kuryer. Standart dostavka: ${Number(config.standardDeliveryFee || 0).toLocaleString()} so‘m, bepul chegarasi: ${Number(config.freeDeliveryThreshold || 0).toLocaleString()} so‘m.`,
    };
  },

  get_customer_reviews: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_customer_reviews');
    const maxRating = args.maxRating !== undefined ? Number(args.maxRating) : undefined;
    const statusFilter = args.status ? String(args.status).toUpperCase() : undefined;
    const limit = Math.min(30, Math.max(5, Math.round(Number(args.limit) || 15)));
    let reviews = db.getAllReviews(statusFilter ? { status: statusFilter as any } : undefined);
    if (Number.isFinite(maxRating)) {
      reviews = reviews.filter((r) => r.rating <= (maxRating as number));
    }
    if (args.unansweredOnly) {
      reviews = reviews.filter((r) => !r.adminResponse?.message);
    }
    const items = reviews.slice(0, limit).map((r) => ({
      id: r.id,
      productName: r.productName,
      customerName: r.customerName,
      rating: r.rating,
      comment: r.comment,
      status: r.status,
      hasReply: Boolean(r.adminResponse?.message),
      createdAt: r.createdAt,
    }));
    const lowCount = reviews.filter((r) => r.rating <= 3).length;
    return {
      tool: 'get_customer_reviews',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR.UZ Product Reviews', methodology: 'Mijoz sharhlari ro‘yxati' }),
      data: { total: reviews.length, lowRatingCount: lowCount, items },
      summary: `${reviews.length} ta sharh topildi (${lowCount} tasi 3⭐ va past).`,
    };
  },

  send_daily_briefing_telegram_now: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('send_daily_briefing_telegram_now');
    const today = getTashkentDateString();
    const briefing = generateDailyBriefing(authContext || { userRole: 'super_admin', userId: 'admin', userName: 'Admin' });
    const products = db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');
    let lossCount = 0;
    let lowMarginCount = 0;
    for (const p of products) {
      const sell = Number(p.price || 0);
      const cost = Math.max(Number(p.cost_price ?? p.costPrice ?? 0), Number(p.last_purchase_cost ?? 0));
      if (sell <= 0 || cost <= 0) continue;
      if (sell < cost) lossCount++;
      else {
        const m = calculateMarginAndMarkup(sell, cost).grossMarginPercent;
        if (m !== null && m < 12) lowMarginCount++;
      }
    }
    const tgBody =
      `Sana: ${briefing.targetSalesDate}\n` +
      `Tushum: ${briefing.metrics.yesterdayRevenue.toLocaleString()} so‘m\n` +
      `Buyurtmalar: ${briefing.metrics.orderCount} ta\n` +
      `Ombor: Tugagan ${briefing.metrics.outOfStockCount} | Kam ${briefing.metrics.lowStockCount}\n` +
      `Marja nazorati: Zararda ${lossCount} ta | Past marja ${lowMarginCount} ta\n\n` +
      `Asosiy nuqtalar:\n` +
      briefing.topAttentionPoints.map((pt, i) => `${i + 1}. [${pt.priority}] ${pt.text}`).join('\n');

    void superAdminNotificationEngine.emit({
      category: 'ai',
      eventKey: 'ai_daily_briefing_manual',
      titleUz: `📊 SAHAR AI — Kunlik Hisobot (${today})`,
      bodyUz: tgBody,
      actor: { id: authContext?.userId || 'admin', name: authContext?.userName || 'SAHAR AI', role: authContext?.userRole || 'super_admin' },
      actionLabel: 'Qo‘lda yuborilgan AI hisobot',
      entityType: 'ai_briefing',
      entityId: `${today}-${Date.now()}`,
      entityLabel: `Hisobot ${today}`,
      targetModule: 'sahar_ai',
      priority: 'MEDIUM',
      idempotencyKey: `op:ai:manual_briefing:${Date.now()}`,
    });

    const cfg = db.getAiBriefingConfig();
    return {
      tool: 'send_daily_briefing_telegram_now',
      timestamp: new Date().toISOString(),
      meta: buildMeta({ source: 'SAHAR AI Briefing + Telegram', methodology: 'Super Admin Telegram botga yuborildi' }),
      data: {
        sentToQueue: true,
        scheduleConfig: { enabled: cfg.enabled, sendTelegram: cfg.sendTelegram, scheduleTimeHHMM: cfg.scheduleTimeHHMM },
        metrics: briefing.metrics,
        lossCount,
        lowMarginCount,
      },
      summary: `Kunlik hisobot @saharUz_bot orqali Super Admin Telegramiga yuborildi (Tushum: ${briefing.metrics.yesterdayRevenue.toLocaleString()} so‘m, zararda: ${lossCount} ta, past marja: ${lowMarginCount} ta).`,
    };
  },

  prepare_create_bundle: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_bundle', 'CREATE_BUNDLE', args, authContext, conversationId),

  prepare_create_category: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_category', 'CREATE_CATEGORY', args, authContext, conversationId),

  prepare_update_category: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_category', 'UPDATE_CATEGORY', args, authContext, conversationId),

  prepare_toggle_product_availability: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_toggle_product_availability', 'TOGGLE_PRODUCT_AVAILABILITY', args, authContext, conversationId),

  prepare_assign_courier: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_assign_courier', 'ASSIGN_COURIER', args, authContext, conversationId),

  prepare_update_delivery_config: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_delivery_config', 'UPDATE_DELIVERY_CONFIG', args, authContext, conversationId),

  prepare_moderate_review: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_moderate_review', 'MODERATE_REVIEW', args, authContext, conversationId),

  prepare_configure_daily_briefing: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_configure_daily_briefing', 'CONFIGURE_DAILY_BRIEFING', args, authContext, conversationId),

  compare_price_list_csv: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('compare_price_list_csv');
    const csvText = String(args.csvText || '').trim();
    if (!csvText) {
      return {
        tool: 'compare_price_list_csv',
        timestamp: new Date().toISOString(),
        data: { error: 'CSV/narxlar matni (sku/shtrix-kod/id, yangi narx) kiritilishi shart.' },
        summary: 'CSV matni kiritilmagan.',
      };
    }
    const roundingStep = ['100', '500', '1000'].includes(String(args.roundingStep || ''))
      ? (String(args.roundingStep) as '100' | '500' | '1000')
      : 'NONE';
    const preview = previewBulkPriceChange({
      scopeType: 'BULK_CSV',
      csvText,
      adjustment: { mode: 'FIXED_PRICE', value: 0, roundingStep, roundingDirection: 'nearest' },
    });
    const suggestedBulkItems = preview.items
      .filter((it) => !it.unchanged && it.valid)
      .map((it) => ({ productId: it.productId, newPrice: it.newSellingPrice }));

    return {
      tool: 'compare_price_list_csv',
      timestamp: preview.createdAt,
      meta: buildMeta({
        source: 'CSV Price List Comparator',
        methodology: `Solishtirildi: ${preview.summary.totalMatched} ta mos, ${preview.summary.affectedCount} ta o‘zgaradi`,
      }),
      pricePreview: preview,
      data: {
        summary: preview.summary,
        items: preview.items.slice(0, 40),
        suggestedBulkItems,
      },
      summary: `${preview.summary.totalMatched} ta mahsulot mos keldi (${preview.summary.affectedCount} tasining narxi o‘zgaradi, ${preview.summary.missingIdentifiers.length} ta topilmadi, ${preview.summary.duplicateIdentifiers.length} ta dublikat).`,
    };
  },

  get_inactive_customers_for_winback: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_inactive_customers_for_winback');
    const daysInactive = Math.min(365, Math.max(7, Math.round(Number(args.daysInactive) || 30)));
    const cutoff = Date.now() - daysInactive * 86400_000;
    const recentOrderByCustomer = new Map<string, number>();
    const spendByCustomer = new Map<string, number>();
    for (const o of db.getOrders()) {
      const cid = String(o.customer_id || (o as any).customerId || '');
      if (!cid) continue;
      const ts = new Date(o.created_at || (o as any).createdAt || 0).getTime();
      if (ts > (recentOrderByCustomer.get(cid) || 0)) recentOrderByCustomer.set(cid, ts);
      if (!String(o.status || '').toLowerCase().includes('bekor')) {
        spendByCustomer.set(cid, (spendByCustomer.get(cid) || 0) + Number(o.total || (o as any).totalAmount || 0));
      }
    }

    const inactive = db
      .getCustomers()
      .filter((c) => {
        const lastTs = recentOrderByCustomer.get(c.id) || 0;
        return lastTs < cutoff;
      })
      .map((c) => {
        const rawTg = (c as any).telegram_user_id || c.telegramId || (c as any).telegram_id;
        const lastTs = recentOrderByCustomer.get(c.id) || 0;
        return {
          id: c.id,
          name: c.name || 'Mijoz',
          phone: c.phone,
          hasTelegram: Boolean(rawTg),
          historicalSpend: Math.round(spendByCustomer.get(c.id) || Number((c as any).total_spent || 0)),
          daysSinceLastOrder: lastTs > 0 ? Math.floor((Date.now() - lastTs) / 86400_000) : null,
        };
      })
      .sort((a, b) => b.historicalSpend - a.historicalSpend);

    const tgCount = inactive.filter((c) => c.hasTelegram).length;
    return {
      tool: 'get_inactive_customers_for_winback',
      timestamp: new Date().toISOString(),
      meta: buildMeta({
        source: 'Customer Churn / Win-back Scanner',
        methodology: `Oxirgi ${daysInactive} kunda buyurtma bermagan mijozlar`,
      }),
      data: {
        daysInactive,
        totalInactive: inactive.length,
        telegramReachableCount: tgCount,
        topInactive: inactive.slice(0, 20),
        recommendedBroadcastAudience: 'INACTIVE_30D',
      },
      summary: `Oxirgi ${daysInactive} kunda xarid qilmagan ${inactive.length} ta mijoz topildi (shundan ${tgCount} tasiga Telegram orqali xabar yuborish mumkin).`,
    };
  },

  find_products_missing_descriptions: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('find_products_missing_descriptions');
    const minLen = Math.max(5, Math.min(80, Math.round(Number(args.minLength) || 15)));
    const limit = Math.min(40, Math.max(5, Math.round(Number(args.limit) || 15)));
    const products = db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');
    const missing = products
      .filter((p) => {
        const uz = String((p as any).description_uz || (p as any).descriptionUz || '').trim();
        const ru = String((p as any).description_ru || (p as any).descriptionRu || '').trim();
        return uz.length < minLen || ru.length < minLen;
      })
      .map((p) => ({
        productId: p.id,
        nameUz: p.name_uz || p.nameUz || p.id,
        nameRu: p.name_ru || p.nameRu,
        brand: p.brand,
        price: Math.round(Number(p.price || 0)),
        unit: p.unit || 'dona',
        currentDescriptionUz: String((p as any).description_uz || (p as any).descriptionUz || '').trim(),
        currentDescriptionRu: String((p as any).description_ru || (p as any).descriptionRu || '').trim(),
      }));

    return {
      tool: 'find_products_missing_descriptions',
      timestamp: new Date().toISOString(),
      meta: buildMeta({
        source: 'Catalog Quality / SEO Audit',
        methodology: `Tavsifi ${minLen} belgidan qisqa bo‘lgan mahsulotlar`,
      }),
      data: { totalMissing: missing.length, totalActiveProducts: products.length, items: missing.slice(0, limit) },
      summary: `Jami ${products.length} ta faol mahsulotdan ${missing.length} tasida tavsif yo‘q yoki juda qisqa.`,
    };
  },

  prepare_pay_supplier_debt: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_pay_supplier_debt', 'PAY_SUPPLIER_DEBT', args, authContext, conversationId),

  prepare_create_expense: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_expense', 'CREATE_EXPENSE_FROM_DOC', args, authContext, conversationId),

  prepare_confirm_shift_handover: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    isDigitalAdminContext(authContext)
      ? prepareToolWrapper('prepare_confirm_shift_handover', 'CONFIRM_SHIFT_HANDOVER', args, authContext, conversationId)
      : digitalAdminDenied('prepare_confirm_shift_handover'),

  // =========================================================================
  // Round 4: Expiry, Supplier PO Drafts, Image/Duplicate Audit, Loyalty, Cashier Audit & Backup
  // =========================================================================

  get_expiring_products: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_expiring_products');
    const daysAhead = Math.min(180, Math.max(1, Number(args.daysAhead) || 30));
    const includeExpired = args.includeExpired !== false;
    const limit = Math.min(50, Math.max(5, Number(args.limit) || 25));
    const now = Date.now();
    const productsById = new Map(db.getProducts(false).map((p) => [p.id, p]));

    const items: Array<{
      productId: string;
      productName: string;
      batchId?: string;
      expiryDate: string;
      daysLeft: number;
      quantity: number;
      currentPrice: number;
      recommendedDiscountPercent: number;
      recommendedPrice: number;
      status: 'EXPIRED' | 'URGENT_3D' | 'SOON_7D' | 'UPCOMING';
    }> = [];

    const batches = typeof db.getProductBatches === 'function' ? db.getProductBatches() : [];
    const seenProducts = new Set<string>();

    for (const b of batches) {
      const expStr = (b as any).expiryDate || (b as any).expirationDate || (b as any).expiresAt;
      const qty = Number((b as any).remainingQuantity ?? (b as any).quantity ?? 0);
      if (!expStr || qty <= 0) continue;
      const expMs = new Date(expStr).getTime();
      if (!isFinite(expMs)) continue;
      const daysLeft = Math.ceil((expMs - now) / (24 * 3600 * 1000));
      if (daysLeft > daysAhead) continue;
      if (!includeExpired && daysLeft < 0) continue;

      const prod = productsById.get(b.productId);
      if (!prod) continue;
      seenProducts.add(prod.id);
      const currentPrice = Number(prod.price || 0);
      const recommendedDiscountPercent = daysLeft < 0 ? 50 : daysLeft <= 3 ? 30 : daysLeft <= 7 ? 20 : daysLeft <= 14 ? 15 : 10;
      items.push({
        productId: prod.id,
        productName: prod.name_uz || prod.nameUz || prod.id,
        batchId: b.id,
        expiryDate: String(expStr).slice(0, 10),
        daysLeft,
        quantity: qty,
        currentPrice,
        recommendedDiscountPercent,
        recommendedPrice: Math.max(100, Math.round((currentPrice * (1 - recommendedDiscountPercent / 100)) / 100) * 100),
        status: daysLeft < 0 ? 'EXPIRED' : daysLeft <= 3 ? 'URGENT_3D' : daysLeft <= 7 ? 'SOON_7D' : 'UPCOMING',
      });
    }

    // Fallback check on product variants with expiryDate
    for (const prod of productsById.values()) {
      if (seenProducts.has(prod.id)) continue;
      const varExps = (Array.isArray((prod as any).variants) ? (prod as any).variants : [])
        .map((v: any) => ({ exp: v.expiryDate, qty: Number(v.stock_quantity ?? v.stock ?? 0) }))
        .filter((x: any) => x.exp && x.qty > 0);
      const directExp = (prod as any).expiryDate || (prod as any).expirationDate;
      const candidateExp = directExp || varExps[0]?.exp;
      if (!candidateExp) continue;
      const expMs = new Date(candidateExp).getTime();
      if (!isFinite(expMs)) continue;
      const daysLeft = Math.ceil((expMs - now) / (24 * 3600 * 1000));
      if (daysLeft > daysAhead || (!includeExpired && daysLeft < 0)) continue;
      const qty = varExps.length > 0 ? varExps.reduce((s: number, x: any) => s + x.qty, 0) : Number((prod as any).stock_quantity ?? prod.stock ?? 0);
      if (qty <= 0) continue;
      const currentPrice = Number(prod.price || 0);
      const recommendedDiscountPercent = daysLeft < 0 ? 50 : daysLeft <= 3 ? 30 : daysLeft <= 7 ? 20 : daysLeft <= 14 ? 15 : 10;
      items.push({
        productId: prod.id,
        productName: prod.name_uz || prod.nameUz || prod.id,
        expiryDate: String(candidateExp).slice(0, 10),
        daysLeft,
        quantity: qty,
        currentPrice,
        recommendedDiscountPercent,
        recommendedPrice: Math.max(100, Math.round((currentPrice * (1 - recommendedDiscountPercent / 100)) / 100) * 100),
        status: daysLeft < 0 ? 'EXPIRED' : daysLeft <= 3 ? 'URGENT_3D' : daysLeft <= 7 ? 'SOON_7D' : 'UPCOMING',
      });
    }

    items.sort((a, b) => a.daysLeft - b.daysLeft);
    const sliced = items.slice(0, limit);
    const expiredCount = items.filter((i) => i.status === 'EXPIRED').length;
    const urgentCount = items.filter((i) => i.status === 'URGENT_3D' || i.status === 'SOON_7D').length;

    return {
      tool: 'get_expiring_products',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'Product Batches & Expiry Scanner',
        methodology: `Keyingi ${daysAhead} kun ichida muddati tugaydigan partiyalar`,
      }),
      data: {
        totalFound: items.length,
        expiredCount,
        urgentCount,
        items: sliced,
        suggestedBulkPriceItems: sliced
          .filter((i) => i.daysLeft >= 0)
          .slice(0, 20)
          .map((i) => ({ productId: i.productId, newPrice: i.recommendedPrice })),
      },
      summary:
        items.length === 0
          ? `Keyingi ${daysAhead} kun ichida muddati yaqinlashayotgan partiyalar topilmadi.`
          : `${items.length} ta muddati yaqin/o‘tgan tovar aniqlandi (muddati o‘tgan: ${expiredCount} ta, 7 kun ichida: ${urgentCount} ta).`,
    };
  },

  get_low_stock_grouped_by_supplier: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_low_stock_grouped_by_supplier');
    const maxStock = isFinite(Number(args.maxStock)) && Number(args.maxStock) >= 0 ? Number(args.maxStock) : undefined;
    const limit = Math.min(100, Math.max(5, Number(args.limit) || 50));

    const products = db.getProducts(false);
    const suppliers = db.getSuppliers();
    const supplierById = new Map(suppliers.map((s) => [s.id, s]));
    const supplierByName = new Map(suppliers.map((s) => [s.name.toLowerCase(), s]));

    // Map productId -> most recent supplier from purchase orders / purchases
    const lastSupplierForProduct = new Map<string, { id?: string; name: string; phone?: string }>();
    const pos = typeof db.getPurchaseOrders === 'function' ? db.getPurchaseOrders() : [];
    for (const po of pos) {
      for (const it of po.items || []) {
        if (it.productId && !lastSupplierForProduct.has(it.productId)) {
          const sup = supplierById.get(po.supplierId);
          lastSupplierForProduct.set(it.productId, {
            id: po.supplierId,
            name: po.supplierName || sup?.name || 'Ta’minotchi',
            phone: po.supplierPhone || sup?.phone,
          });
        }
      }
    }

    const lowStock = products
      .filter((p) => {
        if (p.is_available === false) return false;
        const stock = Number((p as any).stock_quantity ?? p.stock ?? 0);
        const threshold = maxStock !== undefined ? maxStock : Number((p as any).low_stock_threshold ?? (p as any).minStock ?? 5);
        return stock <= threshold;
      })
      .slice(0, limit);

    const groupsMap = new Map<string, {
      supplierId?: string;
      supplierName: string;
      supplierPhone?: string;
      estimatedTotal: number;
      items: Array<{ productId: string; name: string; currentStock: number; reorderQty: number; unitCost: number; lineTotal: number }>;
    }>();

    for (const prod of lowStock) {
      const stock = Number((prod as any).stock_quantity ?? prod.stock ?? 0);
      const reorderQty = Math.max(10, Math.round(Number((prod as any).minStock ?? 10) * 2 - stock));
      const unitCost = Number((prod as any).cost_price ?? (prod as any).costPrice ?? Math.round((prod.price || 0) * 0.7));
      const directSupName = String((prod as any).supplier || (prod as any).supplierName || '').trim();
      const matchedSup =
        lastSupplierForProduct.get(prod.id) ||
        (directSupName ? { id: supplierByName.get(directSupName.toLowerCase())?.id, name: directSupName, phone: supplierByName.get(directSupName.toLowerCase())?.phone } : undefined) ||
        { id: undefined, name: 'Biriktirilmagan ta’minotchi', phone: undefined };

      const key = matchedSup.id || matchedSup.name;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          supplierId: matchedSup.id,
          supplierName: matchedSup.name,
          supplierPhone: matchedSup.phone,
          estimatedTotal: 0,
          items: [],
        });
      }
      const g = groupsMap.get(key)!;
      const lineTotal = reorderQty * unitCost;
      g.estimatedTotal += lineTotal;
      g.items.push({
        productId: prod.id,
        name: prod.name_uz || prod.nameUz || prod.id,
        currentStock: stock,
        reorderQty,
        unitCost,
        lineTotal,
      });
    }

    const groups = [...groupsMap.values()].map((g) => {
      const messageLines = [
        `Assalomu alaykum, ${g.supplierName}!`,
        `SAHAR.UZ do‘koniga quyidagi mahsulotlarga buyurtma beramiz:`,
        ...g.items.map((it, idx) => `${idx + 1}. ${it.name} — ${it.reorderQty} dona`),
        `Taxminiy summa: ${g.estimatedTotal.toLocaleString()} so‘m`,
        `Yetkazib berish vaqtini tasdiqlab yuboring, iltimos.`,
      ];
      return {
        ...g,
        itemCount: g.items.length,
        telegramDraft: messageLines.join('\n'),
      };
    });

    groups.sort((a, b) => b.itemCount - a.itemCount);

    return {
      tool: 'get_low_stock_grouped_by_supplier',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'Inventory + Purchase Orders',
        methodology: 'Kam qolgan tovarlarni ta’minotchi bo‘yicha guruhlash',
      }),
      data: {
        totalLowStockProducts: lowStock.length,
        supplierGroupCount: groups.length,
        groups,
      },
      summary: `${lowStock.length} ta kam qolgan mahsulot ${groups.length} ta ta’minotchi guruhiga ajratildi va buyurtma xatlari tayyorlandi.`,
    };
  },

  audit_catalog_images_and_duplicates: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('audit_catalog_images_and_duplicates');
    const limit = Math.min(50, Math.max(5, Number(args.limit) || 25));
    const products = db.getProducts(false);

    const missingImages: Array<{ productId: string; name: string; barcode?: string; currentImage?: string }> = [];
    const byBarcode = new Map<string, Array<{ id: string; name: string; price: number }>>();
    const byNormName = new Map<string, Array<{ id: string; name: string; price: number }>>();

    for (const p of products) {
      const name = String(p.name_uz || p.nameUz || '').trim();
      const img = String(p.image || (Array.isArray(p.images) ? p.images[0] : '') || '').trim();
      const isPlaceholder =
        !img ||
        img.includes('placeholder') ||
        img.includes('default') ||
        img.includes('no-image') ||
        p.image_verification_status === 'MISSING';

      if (isPlaceholder && missingImages.length < limit) {
        missingImages.push({ productId: p.id, name, barcode: p.barcode, currentImage: img || undefined });
      }

      const bc = String(p.barcode || '').trim();
      if (bc && bc.length >= 6) {
        const arr = byBarcode.get(bc) || [];
        arr.push({ id: p.id, name, price: Number(p.price || 0) });
        byBarcode.set(bc, arr);
      }

      const norm = name.toLowerCase().replace(/[^a-z0-9а-яёoʻgʻ]/gi, '');
      if (norm.length >= 4) {
        const arr = byNormName.get(norm) || [];
        arr.push({ id: p.id, name, price: Number(p.price || 0) });
        byNormName.set(norm, arr);
      }
    }

    const totalMissingImages = products.filter((p) => {
      const img = String(p.image || (Array.isArray(p.images) ? p.images[0] : '') || '').trim();
      return !img || img.includes('placeholder') || img.includes('default') || img.includes('no-image') || p.image_verification_status === 'MISSING';
    }).length;

    const duplicateBarcodes = [...byBarcode.entries()]
      .filter(([, arr]) => arr.length > 1)
      .slice(0, limit)
      .map(([barcode, items]) => ({ barcode, count: items.length, items }));

    const duplicateNames = [...byNormName.entries()]
      .filter(([, arr]) => arr.length > 1)
      .slice(0, limit)
      .map(([key, items]) => ({ key, count: items.length, items }));

    return {
      tool: 'audit_catalog_images_and_duplicates',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'Catalog Quality Audit',
        methodology: 'Rasmsiz/placeholder mahsulotlar hamda shtrix-kod/nom dublikatlari',
      }),
      data: {
        totalActiveProducts: products.length,
        totalMissingImages,
        missingImages,
        duplicateBarcodeCount: [...byBarcode.values()].filter((a) => a.length > 1).length,
        duplicateBarcodes,
        duplicateNameCount: [...byNormName.values()].filter((a) => a.length > 1).length,
        duplicateNames,
      },
      summary: `${products.length} ta faol tovardan ${totalMissingImages} tasida rasm yo‘q/standart, ${duplicateBarcodes.length} ta shtrix-kod dublikati va ${duplicateNames.length} ta o‘xshash nomli dublikat guruhi aniqlandi.`,
    };
  },

  get_loyalty_and_referral_settings: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_loyalty_and_referral_settings');
    const cashback = db.getCashbackSettings();
    const referral = db.getReferralSettings();
    const promos = db.getPromoCodes();
    const activePromos = promos.filter((p: any) => p.isActive !== false && p.status !== 'INACTIVE');

    return {
      tool: 'get_loyalty_and_referral_settings',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        methodology: 'Amaldagi bonus va aksiya sozlamalari', source: 'Cashback, Referral & Promo Settings',
      }),
      data: {
        cashback,
        referral,
        totalPromoCodes: promos.length,
        activePromoCodes: activePromos.length,
        samplePromos: activePromos.slice(0, 10).map((p: any) => ({
          code: p.code,
          discountType: p.discountType,
          discountValue: p.discountValue,
          minOrderAmount: p.minOrderAmount,
          usageCount: p.usageCount ?? p.usedCount ?? 0,
        })),
      },
      summary: `Cashback: ${cashback.isEnabled ? 'YOQIQ' : 'O‘CHIQ'} (${cashback.defaultEarnPercent}% standart), Referal: ${referral.isActive ? 'YOQIQ' : 'O‘CHIQ'} (${referral.referrerBonusAmount.toLocaleString()}/${referral.referredBonusAmount.toLocaleString()} so‘m), Faol promo-kodlar: ${activePromos.length} ta.`,
    };
  },

  audit_cashier_shifts_and_cancellations: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('audit_cashier_shifts_and_cancellations');
    const days = Math.min(90, Math.max(1, Number(args.days) || 7));
    const limit = Math.min(50, Math.max(5, Number(args.limit) || 20));
    const cutoffMs = Date.now() - days * 24 * 3600 * 1000;

    const shifts = typeof db.getPosShifts === 'function' ? db.getPosShifts() : [];
    const recentShifts = shifts.filter((s: any) => {
      const t = new Date(s.openedAt || s.startedAt || s.createdAt || 0).getTime();
      return !isFinite(t) || t >= cutoffMs;
    });
    const discrepancies = recentShifts
      .map((s: any) => ({
        shiftId: s.id,
        cashierName: s.cashierName || s.openedByName || 'Kassir',
        status: s.status,
        openedAt: s.openedAt || s.startedAt,
        difference: Number(s.cashDifference ?? s.discrepancy ?? 0),
        expectedCash: Number(s.expectedCash ?? 0),
        actualCash: Number(s.closingCash ?? s.actualCash ?? 0),
      }))
      .filter((s) => Math.abs(s.difference) > 0)
      .slice(0, limit);

    const openShifts = shifts.filter((s: any) => s.status === 'OPEN').map((s: any) => ({
      shiftId: s.id,
      cashierName: s.cashierName || s.openedByName || 'Kassir',
      openedAt: s.openedAt || s.startedAt,
    }));

    const orders = db.getOrders();
    const cancelledOrders = orders
      .filter((o: any) => {
        const status = String(o.status || '').toUpperCase();
        if (status !== 'CANCELLED' && status !== 'REFUNDED') return false;
        const t = new Date(o.createdAt || o.updatedAt || 0).getTime();
        return isFinite(t) && t >= cutoffMs;
      })
      .slice(0, limit)
      .map((o: any) => ({
        orderId: o.id,
        orderNumber: o.orderNumber || o.id,
        status: o.status,
        total: Number(o.totalAmount ?? o.total ?? 0),
        reason: o.cancelReason || o.notes || '',
        date: o.createdAt,
      }));

    const returnsKpi = typeof db.getReturnsKPI === 'function' ? db.getReturnsKPI() : null;
    const backups = backupService.getBackupsList().slice(0, 5);

    return {
      tool: 'audit_cashier_shifts_and_cancellations',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'POS Shifts, Orders, Returns & Backups',
        methodology: `Oxirgi ${days} kunlik smena tafovutlari, bekor qilingan buyurtmalar va backup holati`,
      }),
      data: {
        days,
        totalRecentShifts: recentShifts.length,
        openShiftCount: openShifts.length,
        openShifts,
        discrepancyCount: discrepancies.length,
        discrepancies,
        cancelledOrderCount: cancelledOrders.length,
        cancelledOrders,
        returnsKpi,
        backupCount: backups.length,
        latestBackup: backups[0] || null,
      },
      summary: `Oxirgi ${days} kunda ${recentShifts.length} ta smena (${openShifts.length} ta ochiq, ${discrepancies.length} tasida kassa tafovuti), ${cancelledOrders.length} ta bekor/qaytarilgan buyurtma va ${backups.length} ta zaxira nusxa qayd etilgan.`,
    };
  },

  prepare_find_product_images: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_find_product_images', 'FIND_PRODUCT_IMAGE_SUGGESTIONS', args, authContext, conversationId),

  prepare_update_cashback_settings: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_cashback_settings', 'UPDATE_CASHBACK_SETTINGS', args, authContext, conversationId),

  prepare_update_referral_settings: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_referral_settings', 'UPDATE_REFERRAL_SETTINGS', args, authContext, conversationId),

  prepare_create_backup: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_create_backup', 'CREATE_SYSTEM_BACKUP', args, authContext, conversationId),

  // =========================================================================
  // Round 5: Returns wrapper, Branch Comparison, ABC/Peak Hours/Dead Stock,
  // Incidents & Printers Status, Apple Shortcuts Setup
  // =========================================================================

  prepare_record_return: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_record_return', 'RECORD_RETURN_DOC', args, authContext, conversationId),

  get_branches_daily_comparison: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_branches_daily_comparison');
    const days = Math.min(90, Math.max(1, Number(args.days) || 1));
    const cutoffMs = Date.now() - days * 24 * 3600 * 1000;
    const branches = typeof db.getBranches === 'function' ? db.getBranches(false) : [];
    const orders = db.getOrders().filter((o: any) => {
      const s = String(o.status || '').toUpperCase();
      if (s === 'CANCELLED' || s === 'REFUNDED') return false;
      const t = new Date(o.createdAt || o.date || 0).getTime();
      return !isFinite(t) || t >= cutoffMs;
    });
    const products = db.getProducts(false);

    const rows = (branches.length > 0 ? branches : [{ id: 'default', name: 'Asosiy filial' } as any]).map((b: any) => {
      const branchOrders = orders.filter((o: any) => {
        if (branches.length <= 1) return true;
        const bid = o.branchId || o.branch_id || o.branch || 'default';
        return bid === b.id || String(bid).toLowerCase() === String(b.name || '').toLowerCase();
      });
      const revenue = branchOrders.reduce((s: number, o: any) => s + Number(o.totalAmount ?? o.total ?? 0), 0);
      const count = branchOrders.length;
      const avgCheck = count > 0 ? Math.round(revenue / count) : 0;
      const lowStockCount = products.filter((p: any) => {
        const st = Number(p.stock_quantity ?? p.stock ?? 0);
        const th = Number(p.low_stock_threshold ?? p.minStock ?? 5);
        return st <= th;
      }).length;
      return {
        branchId: b.id,
        branchName: b.name || b.id,
        ordersCount: count,
        revenue: Math.round(revenue),
        avgCheck,
        lowStockCount,
      };
    });

    rows.sort((a, b) => b.revenue - a.revenue);
    const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);

    return {
      tool: 'get_branches_daily_comparison',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'Branches & Orders SSoT',
        methodology: `Oxirgi ${days} kun bo‘yicha filiallar savdo va o‘rtacha chek taqqoslovi`,
      }),
      data: { days, totalBranches: rows.length, totalRevenue, branches: rows },
      summary: `${rows.length} ta filial taqqoslandi (oxirgi ${days} kun): jami tushum ${totalRevenue.toLocaleString()} so‘m.`,
    };
  },

  get_abc_peak_hours_and_dead_stock: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_abc_peak_hours_and_dead_stock');
    const days = Math.min(90, Math.max(7, Number(args.days) || 30));
    const cutoffMs = Date.now() - days * 24 * 3600 * 1000;
    const orders = db.getOrders().filter((o: any) => {
      const s = String(o.status || '').toUpperCase();
      if (s === 'CANCELLED' || s === 'REFUNDED') return false;
      const t = new Date(o.createdAt || o.date || 0).getTime();
      return !isFinite(t) || t >= cutoffMs;
    });

    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, revenue: 0 }));
    const revByProduct = new Map<string, { productId: string; name: string; revenue: number; qty: number }>();

    for (const o of orders as any[]) {
      const dt = new Date(o.createdAt || o.date || Date.now());
      const tashkentHour = (dt.getUTCHours() + 5) % 24;
      hourBuckets[tashkentHour].orders += 1;
      hourBuckets[tashkentHour].revenue += Number(o.totalAmount ?? o.total ?? 0);

      for (const it of o.items || []) {
        const pid = it.productId || it.id || it.name;
        if (!pid) continue;
        const cur = revByProduct.get(pid) || { productId: String(pid), name: String(it.name || it.productName || pid), revenue: 0, qty: 0 };
        const qty = Number(it.quantity || 1);
        const lineRev = Number(it.total ?? (Number(it.price || 0) * qty));
        cur.revenue += lineRev;
        cur.qty += qty;
        revByProduct.set(pid, cur);
      }
    }

    const sortedProds = [...revByProduct.values()].sort((a, b) => b.revenue - a.revenue);
    const totalRev = sortedProds.reduce((s, x) => s + x.revenue, 0);
    let cum = 0;
    const abcCounts = { A: 0, B: 0, C: 0 };
    const classA: Array<{ productId: string; name: string; revenue: number; qty: number }> = [];
    for (const p of sortedProds) {
      cum += p.revenue;
      const share = totalRev > 0 ? (cum / totalRev) * 100 : 100;
      if (share <= 80) {
        abcCounts.A += 1;
        if (classA.length < 10) classA.push(p);
      } else if (share <= 95) {
        abcCounts.B += 1;
      } else {
        abcCounts.C += 1;
      }
    }

    const peakHours = [...hourBuckets]
      .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue)
      .slice(0, 5)
      .filter((h) => h.orders > 0)
      .map((h) => ({ hourLabel: `${String(h.hour).padStart(2, '0')}:00–${String((h.hour + 1) % 24).padStart(2, '0')}:00`, orders: h.orders, revenue: Math.round(h.revenue) }));

    const activeProducts = db.getProducts(false);
    const deadStock = activeProducts
      .filter((p: any) => {
        const stock = Number(p.stock_quantity ?? p.stock ?? 0);
        return stock > 0 && !revByProduct.has(p.id);
      })
      .map((p: any) => {
        const stock = Number(p.stock_quantity ?? p.stock ?? 0);
        const cost = Number(p.cost_price ?? p.costPrice ?? Math.round((p.price || 0) * 0.7));
        return {
          productId: p.id,
          name: p.name_uz || p.nameUz || p.id,
          stock,
          frozenCapital: Math.round(stock * cost),
          price: Number(p.price || 0),
        };
      })
      .sort((a, b) => b.frozenCapital - a.frozenCapital);

    const totalFrozenCapital = deadStock.reduce((s, d) => s + d.frozenCapital, 0);

    return {
      tool: 'get_abc_peak_hours_and_dead_stock',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        source: 'Orders & Catalog Analytics',
        methodology: `Oxirgi ${days} kunlik ABC Pareto (80/15/5), eng band soatlar va o‘lik zaxira`,
      }),
      data: {
        days,
        abcCounts,
        topClassA: classA,
        peakHours,
        deadStockCount: deadStock.length,
        totalFrozenCapital,
        topDeadStock: deadStock.slice(0, 15),
      },
      summary: `Oxirgi ${days} kun: A-sinf ${abcCounts.A} ta, B-sinf ${abcCounts.B} ta, C-sinf ${abcCounts.C} ta; sotilmagan «o‘lik zaxira» ${deadStock.length} ta (muzlagan mablag‘: ${totalFrozenCapital.toLocaleString()} so‘m).`,
    };
  },

  get_system_incidents_and_printers_status: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_system_incidents_and_printers_status');
    const activeIncidents = typeof incidentAlertService.getActiveIncidents === 'function' ? incidentAlertService.getActiveIncidents() : [];
    const recentIncidents = typeof incidentAlertService.getIncidentHistory === 'function' ? incidentAlertService.getIncidentHistory(10) : [];
    const serviceSnapshots = typeof incidentAlertService.getServiceSnapshots === 'function' ? incidentAlertService.getServiceSnapshots() : [];
    const printers = typeof db.getPrinters === 'function' ? db.getPrinters() : [];
    const backups = backupService.getBackupsList().slice(0, 3);

    return {
      tool: 'get_system_incidents_and_printers_status',
      timestamp: getTashkentDateString(),
      meta: buildMeta({
        methodology: 'Ogohlantirishlar va qurilmalar holati', source: 'Incident Alert Service, POS Printers & Backups',
      }),
      data: {
        activeIncidentCount: activeIncidents.length,
        activeIncidents,
        recentIncidents,
        serviceSnapshots,
        printerCount: printers.length,
        printers: printers.map((p: any) => ({
          id: p.id,
          name: p.name,
          type: p.type,
          connectionType: p.connectionType,
          ipAddress: p.ipAddress,
          isDefault: p.isDefault,
          status: p.status || 'CONFIGURED',
        })),
        latestBackup: backups[0] || null,
      },
      summary: `Faol xatoliklar (incidents): ${activeIncidents.length} ta, sozlangan printerlar: ${printers.length} ta, tizim servislari: ${serviceSnapshots.length} ta.`,
    };
  },

  get_shortcuts_and_quick_templates: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_shortcuts_and_quick_templates');
    const baseUrl = process.env.APP_URL || 'https://sahar.uz';
    const shortcutsInfo = jarvisAppleShortcutsService.getShortcutsSetupInfo(baseUrl);
    return {
      tool: 'get_shortcuts_and_quick_templates',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Ovozli buyruqlar ro‘yxati', source: 'Apple Shortcuts & Quick Voice Templates' }),
      data: {
        shortcutsInfo,
        quickVoiceCommands: [
          'Bugungi savdo va sof foydani ayt',
          'Muddati yaqinlashayotgan tovarlarni tekshir',
          'Kam qolgan tovarlar bo‘yicha PO xatini tayyorla',
          'Filiallarni solishtirib ber',
          'Bazadan zaxira nusxa ol',
        ],
      },
      summary: 'iPhone Apple Shortcuts sozlamalari va tezkor ovozli buyruqlar shablonlari tayyor.',
    };
  },

  // =========================================================================
  // Round 6: Owner Macros, Direct Customer Telegram, Store Settings
  // =========================================================================

  run_owner_macro: (args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('run_owner_macro');
    const raw = String(args.macroType || 'MORNING_CHECK').toUpperCase();
    const macroType = raw.includes('WEEK') || raw.includes('HAFTA') ? 'WEEKLY_CONTROL' : 'MORNING_CHECK';

    if (macroType === 'MORNING_CHECK') {
      const sales = saharAiTools.get_today_sales({}, authContext);
      const lowStock = saharAiTools.get_low_stock_products({ threshold: 5 }, authContext);
      const expiring = saharAiTools.get_expiring_products({ daysAhead: 7, includeExpired: true, limit: 10 }, authContext);
      const sys = saharAiTools.get_system_incidents_and_printers_status({}, authContext);
      return {
        tool: 'run_owner_macro',
        timestamp: getTashkentDateString(),
        meta: buildMeta({ methodology: 'Ertalabki nazorat ko‘rsatkichlari', source: 'SAHAR AI Macro: Ertalabki tekshiruv' }),
        data: {
          macroType: 'MORNING_CHECK',
          salesSummary: sales.summary,
          salesData: sales.data,
          lowStockSummary: lowStock.summary,
          expiringSummary: expiring.summary,
          expiringCount: expiring.data?.totalFound ?? 0,
          expiredCount: expiring.data?.expiredCount ?? 0,
          systemSummary: sys.summary,
          activeIncidents: sys.data?.activeIncidentCount ?? 0,
          printerCount: sys.data?.printerCount ?? 0,
        },
        summary: `Ertalabki tekshiruv tayyor: ${sales.summary} | ${lowStock.summary} | ${expiring.summary} | ${sys.summary}`,
      };
    }

    const sales7d = saharAiTools.get_sales_by_period({ period: '7d' });
    const lowMargin = saharAiTools.scan_low_margin_products({ limit: 15 }, authContext);
    const abc = saharAiTools.get_abc_peak_hours_and_dead_stock({ days: 30 }, authContext);
    const winback = saharAiTools.get_inactive_customers_for_winback({ inactiveDays: 30, limit: 10 }, authContext);
    const suppliers = saharAiTools.get_supplier_analytics({ onlyWithDebt: true });

    return {
      tool: 'run_owner_macro',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: '7 kunlik savdo va 30 kunlik mahsulot tahlili', source: 'SAHAR AI Macro: Haftalik nazorat' }),
      data: {
        macroType: 'WEEKLY_CONTROL',
        sales7dSummary: sales7d.summary,
        lowMarginSummary: lowMargin.summary,
        abcDeadStockSummary: abc.summary,
        winbackSummary: winback.summary,
        supplierDebtSummary: suppliers.summary,
      },
      summary: `Haftalik nazorat tayyor: ${sales7d.summary} | ${lowMargin.summary} | ${abc.summary} | ${winback.summary} | ${suppliers.summary}`,
    };
  },

  get_store_settings_summary: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_store_settings_summary');
    const s = db.getSystemSettings();
    const safe = {
      store_name: s.store_name || 'SAHAR.UZ',
      slogan: s.slogan || '',
      support_phone: s.support_phone || '',
      store_address: s.store_address || '',
      delivery_working_hours: s.delivery_working_hours || '06:00 - 23:00',
      working_hours: (s as any).working_hours || '08:00 - 23:00',
      store_closed_for_maintenance: Boolean((s as any).store_closed_for_maintenance),
      bot_username: s.bot_username || '@saharUz_bot',
      currency: s.currency || 'UZS',
    };
    return {
      tool: 'get_store_settings_summary',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Ochiq sozlamalar', source: 'Store System Settings (public non-secret fields)' }),
      data: safe,
      summary: `${safe.store_name} | Ish vaqti: ${safe.working_hours} (yetkazib berish: ${safe.delivery_working_hours}) | Tel: ${safe.support_phone || 'kiritilmagan'} | Profilaktika: ${safe.store_closed_for_maintenance ? 'YOQIQ' : 'O‘CHIQ'}.`,
    };
  },

  prepare_send_direct_telegram: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_send_direct_telegram', 'SEND_DIRECT_TELEGRAM_MESSAGE', args, authContext, conversationId),

  prepare_update_store_settings: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_store_settings', 'UPDATE_STORE_SETTINGS', args, authContext, conversationId),

  // =========================================================================
  // Round 7: Terminals/Deliveries, Auto-Print, Staff Directory/Status,
  // Test Cleanup & Cloud Sync Status, Waybill OCR Guide, Business Rules
  // =========================================================================

  get_terminals_and_live_deliveries: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_terminals_and_live_deliveries');
    const capabilities = typeof terminalAdapterRegistry.listCapabilities === 'function' ? terminalAdapterRegistry.listCapabilities() : [];
    const reconciliation = typeof paymentTerminalPlatform.getReconciliationReport === 'function' ? paymentTerminalPlatform.getReconciliationReport() : null;
    const hub = getFixedStoreOriginHub();

    const activeOrders = db.getOrders().filter((o: any) => {
      const s = String(o.status || '').toUpperCase();
      return ['NEW', 'CONFIRMED', 'PREPARING', 'READY', 'PICKED_UP', 'DELIVERING', 'ON_THE_WAY'].includes(s);
    });
    const now = Date.now();
    const delayedOrders = activeOrders.filter((o: any) => {
      const t = new Date(o.createdAt || o.date || now).getTime();
      return isFinite(t) && (now - t) > 45 * 60 * 1000;
    });
    const couriers = db.getCouriers();
    const onlineCouriers = couriers.filter((c: any) => ['ONLINE', 'AVAILABLE', 'DELIVERING', 'PICKED_UP', 'BUSY'].includes(String(c.status || '').toUpperCase()));

    return {
      tool: 'get_terminals_and_live_deliveries',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'To‘lov va yetkazish sozlamalari', source: 'Payment Terminal Platform & Geo Routing Hub' }),
      data: {
        storeHub: { name: hub.name, lat: hub.latitude, lon: hub.longitude },
        terminalProviders: capabilities,
        terminalReconciliation: reconciliation,
        activeOrderCount: activeOrders.length,
        delayedOrderCount: delayedOrders.length,
        delayedOrders: delayedOrders.slice(0, 10).map((o: any) => ({
          id: o.id,
          orderNumber: o.orderNumber || o.id,
          status: o.status,
          total: Number(o.totalAmount ?? o.total ?? 0),
        })),
        totalCouriers: couriers.length,
        onlineCourierCount: onlineCouriers.length,
        onlineCouriers: onlineCouriers.slice(0, 15).map((c: any) => ({ id: c.id, name: c.name, status: c.status, phone: c.phone })),
      },
      summary: `Terminallar: ${capabilities.length} ta adapter | Faol buyurtmalar: ${activeOrders.length} ta (kechikayotgan >45 daq: ${delayedOrders.length} ta) | Onlayn kuryerlar: ${onlineCouriers.length}/${couriers.length}.`,
    };
  },

  get_staff_directory: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_staff_directory');
    const couriers = db.getCouriers().map((c: any) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      status: c.status,
      vehicle: c.vehicle || c.vehicleType,
    }));
    const employees = db.getPosEmployees().map((e) => sanitizeEmployeePublic(e));
    return {
      tool: 'get_staff_directory',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Xodimlar ro‘yxati', source: 'Couriers & POS Employees Directory (sanitized)' }),
      data: {
        courierCount: couriers.length,
        couriers: couriers.slice(0, 30),
        employeeCount: employees.length,
        employees: employees.slice(0, 30),
      },
      summary: `Kuryerlar: ${couriers.length} ta | POS xodimlar/kassirlar: ${employees.length} ta.`,
    };
  },

  get_cleanup_and_cloud_status: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_cleanup_and_cloud_status');
    const analysis = analyzeTestData();
    const totalTestRecords =
      (analysis.testOrderIds?.size || 0) +
      (analysis.testOfflineSaleIds?.size || 0) +
      (analysis.testCustomerIds?.size || 0) +
      (analysis.testCourierIds?.size || 0) +
      (analysis.testSupportTicketIds?.size || 0);
    const cloudConnected = typeof cloudPersistenceService.isConnected === 'function' ? cloudPersistenceService.isConnected() : false;
    const cloudAuthMode = typeof cloudPersistenceService.getServerAuthMode === 'function' ? cloudPersistenceService.getServerAuthMode() : 'unknown';
    const cloudWriteAllowed = typeof cloudPersistenceService.isCloudWriteAllowed === 'function' ? cloudPersistenceService.isCloudWriteAllowed() : false;

    return {
      tool: 'get_cleanup_and_cloud_status',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Takrorlanmas test yozuvlari soni', source: 'Test Data Cleanup & Cloud Persistence Service' }),
      data: {
        testDataCandidates: {
          orders: analysis.testOrderIds?.size || 0,
          offlineSales: analysis.testOfflineSaleIds?.size || 0,
          customers: analysis.testCustomerIds?.size || 0,
          couriers: analysis.testCourierIds?.size || 0,
          tickets: analysis.testSupportTicketIds?.size || 0,
          total: totalTestRecords,
        },
        cloud: {
          connected: cloudConnected,
          authMode: cloudAuthMode,
          writeAllowed: cloudWriteAllowed,
        },
      },
      summary: `Test yozuvlar: ${totalTestRecords} ta (buyurtma: ${analysis.testOrderIds?.size || 0}, POS: ${analysis.testOfflineSaleIds?.size || 0}, mijoz: ${analysis.testCustomerIds?.size || 0}) | Bulut sinxronizatsiyasi: ${cloudConnected ? 'ULANGAN' : 'LOKAL'} (${cloudAuthMode}).`,
    };
  },

  get_business_rules_and_memory: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_business_rules_and_memory');
    const items = db.getAiKnowledgeItems().filter((k) => k.isActive && !k.archived);
    const adminRules = items.filter((k) => !k.isSystem).slice(0, 20);
    const systemPolicies = items.filter((k) => k.isSystem).slice(0, 10);
    return {
      tool: 'get_business_rules_and_memory',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Saqlangan biznes qoidalari', source: 'SAHAR AI Knowledge Base & Permanent Rules' }),
      data: {
        totalActiveItems: items.length,
        adminRuleCount: adminRules.length,
        adminRules: adminRules.map((r) => ({ id: r.id, title: r.title, content: r.content, category: r.category })),
        systemPolicies: systemPolicies.map((r) => ({ id: r.id, title: r.title, category: r.category })),
      },
      summary: `AI xotirasida ${adminRules.length} ta shaxsiy biznes qoidasi va ${systemPolicies.length} ta tizim siyosati faol.`,
    };
  },

  get_waybill_ocr_status: (_args: Record<string, any> = {}, authContext?: UserAuthContext): ToolResult => {
    if (!isDigitalAdminContext(authContext)) return digitalAdminDenied('get_waybill_ocr_status');
    const recentInvoices = typeof db.getAiSmartInvoices === 'function' ? db.getAiSmartInvoices().slice(0, 10) : [];
    return {
      tool: 'get_waybill_ocr_status',
      timestamp: getTashkentDateString(),
      meta: buildMeta({ methodology: 'Hujjatni tanish jarayoni holati', source: 'Waybill / Invoice OCR Pipeline' }),
      data: {
        supportedFormats: ['JPG', 'PNG', 'WEBP', 'PDF'],
        recentCount: recentInvoices.length,
        recentInvoices: recentInvoices.map((inv: any) => ({
          id: inv.id,
          supplierName: inv.supplierName,
          status: inv.status,
          totalAmount: inv.totalAmount,
          itemCount: Array.isArray(inv.items) ? inv.items.length : 0,
        })),
        instruction: 'Nakladnoy rasmini yoki PDF faylini chatdagi skrepka/kamera tugmasi orqali yuklang — AI tovarlarni o‘qib, kirim va narx yangilash kartalarini tayyorlaydi.',
      },
      summary: `Waybill OCR tayyor (JPG/PNG/WEBP/PDF). Oxirgi tahlil qilingan nakladnoylar: ${recentInvoices.length} ta.`,
    };
  },

  prepare_print_job: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_print_job', 'TRIGGER_PRINT_JOB', args, authContext, conversationId),

  prepare_update_staff_status: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_update_staff_status', 'UPDATE_STAFF_STATUS', args, authContext, conversationId),

  prepare_cleanup_test_data: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_cleanup_test_data', 'CLEANUP_TEST_DATA', args, authContext, conversationId),

  prepare_save_business_rule: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    prepareToolWrapper('prepare_save_business_rule', 'SAVE_BUSINESS_RULE', args, authContext, conversationId),
};

function prepareToolWrapper(
  toolName: string,
  actionType: any,
  args: Record<string, any>,
  authContext?: UserAuthContext,
  conversationId?: string
): ToolResult {
  const res = saharAiActionEngine.prepareAction({
    actionType,
    payload: args || {},
    authContext: authContext || { userRole: 'unknown', userId: 'unknown' },
    conversationId,
  });

  if (!res.success || !res.actionRequest) {
    return {
      tool: toolName,
      timestamp: getTashkentDateString(),
      blocked: res.statusCode === 403,
      data: { success: false, error: res.error },
      summary: `Amalni tayyorlash rad etildi: ${res.error}`,
    };
  }

  return {
    tool: toolName,
    timestamp: res.actionRequest.createdAt,
    actionRequest: res.actionRequest,
    data: {
      status: 'PENDING_APPROVAL',
      actionRequestId: res.actionRequest.id,
      title: res.actionRequest.title,
      summary: res.actionRequest.summary,
      impactPreview: res.actionRequest.impactPreview,
      expiresAt: res.actionRequest.expiresAt,
    },
    summary: `Tasdiqlash kutilmoqda (${res.actionRequest.id}): ${res.actionRequest.summary}. Bazaga hali yozilmadi — foydalanuvchi tasdiqlashi talab etiladi.`,
  };
}

/**
 * Executes a tool by name with RBAC defense-in-depth and authContext propagation
 */
export function executeSaharAiTool(
  toolName: string,
  args: Record<string, any> = {},
  authContext?: UserAuthContext,
  conversationId?: string
): ToolResult {
  const requiredPerm = TOOL_REQUIRED_PERMISSION[toolName];
  if (authContext && requiredPerm && !hasAiPermission(authContext, requiredPerm)) {
    db.insertAiAuditLog({
      eventType: 'TOOL_BLOCKED',
      actorId: authContext.userId || 'unknown',
      actorName: authContext.userName || 'Xodim',
      actorRole: authContext.userRole || 'unknown',
      toolName,
      details: `RBAC vositani blokladi: ${toolName} (${requiredPerm} huquqi yo‘q)`,
    });
    return {
      tool: toolName,
      timestamp: getTashkentDateString(),
      blocked: true,
      data: { error: `Ruxsat berilmagan (${requiredPerm})` },
      summary: `Xavfsizlik: "${toolName}" funksiyasidan foydalanish uchun "${requiredPerm}" ruxsati talab qilinadi.`,
    };
  }

  const toolFn = (saharAiTools as any)[toolName];
  if (typeof toolFn === 'function') {
    try {
      return toolFn(args, authContext, conversationId);
    } catch (err: any) {
      console.error(`[SaharAiTools] Error executing ${toolName}:`, err);
      return {
        tool: toolName,
        timestamp: getTashkentDateString(),
        data: null,
        summary: `Tool bajarilishida xatolik: ${err.message}`,
      };
    }
  }

  return {
    tool: toolName,
    timestamp: getTashkentDateString(),
    data: null,
    summary: `Noma'lum tool: ${toolName}`,
  };
}

/**
 * Complete Tool Declarations for Gemini Function Calling
 */
export const saharAiFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_today_sales',
    description: 'SAHAR.UZ ning bugungi real savdo ko‘rsatkichlari: yalpi tushum, buyurtmalar soni, o‘rtacha chek va to‘lov turlari (kassir uchun faqat shaxsiy kassa).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_sales_by_date',
    description: 'Aniq bir sana (YYYY-MM-DD) bo‘yicha savdo va buyurtmalar ko‘rsatkichlarini olish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Sana formati: YYYY-MM-DD' },
      },
    },
  },
  {
    name: 'get_sales_by_period',
    description: 'Belgilangan davr (today, yesterday, 7d, 30d, this_month, last_month, 3m, 1y) bo‘yicha savdo tahlili.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING, description: 'Davr nomi: today, yesterday, 7d, 30d, this_month, last_month, 3m, 1y' },
        fromDate: { type: Type.STRING, description: 'Boshlanish sanasi (YYYY-MM-DD)' },
        toDate: { type: Type.STRING, description: 'Tugash sanasi (YYYY-MM-DD)' },
      },
    },
  },
  {
    name: 'get_daily_profit',
    description: 'Bugungi yoki ko‘rsatilgan kundagi sof foyda, tannarx (COGS) va marja (%).',
    parameters: {
      type: Type.OBJECT,
      properties: { date: { type: Type.STRING, description: 'Sana (YYYY-MM-DD)' } },
    },
  },
  {
    name: 'get_monthly_profit',
    description: 'Joriy oy yoki o‘tgan oylik sof foyda, tushum va rentabellik marjasi.',
    parameters: {
      type: Type.OBJECT,
      properties: { month: { type: Type.STRING, description: "'current' yoki 'last'" } },
    },
  },
  {
    name: 'get_financial_summary',
    description: 'To‘liq moliyaviy hisobot (Tushum, COGS, Yalpi foyda, Biznes OPEX, Oilaviy xarajatlar, Sof biznes foydasi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING, description: 'today, 7d, this_month, last_month, 30d' },
        fromDate: { type: Type.STRING },
        toDate: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_top_selling_products',
    description: 'Eng ko‘p sotilgan mahsulotlar ro‘yxati, tushumi va foydasi.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Mahsulotlar soni limiti (standart: 10)' },
        period: { type: Type.STRING, description: 'Davr (today, 7d, 30d, this_month)' },
      },
    },
  },
  {
    name: 'get_low_selling_products',
    description: 'Eng kam sotilgan yoki deyarli sotilmay turgan tovarlar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER },
        period: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_low_stock_products',
    description: 'Omborda qoldig‘i kam qolgan yoki tugagan tovarlar ro‘yxati.',
    parameters: {
      type: Type.OBJECT,
      properties: { threshold: { type: Type.NUMBER, description: 'Minimal chegara (standart: 5)' } },
    },
  },
  {
    name: 'get_slow_moving_products',
    description: 'Omborda ko‘p yotgan, sekin aylanayotgan tovarlar.',
    parameters: {
      type: Type.OBJECT,
      properties: { days: { type: Type.NUMBER } },
    },
  },
  {
    name: 'get_inventory_movements_and_expiry',
    description: 'Muddati o‘tgan yoki yaqin kunlarda tugaydigan partiyalar, write-off va ombor harakatlari.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysToExpire: { type: Type.NUMBER, description: 'Necha kun ichida muddati tugaydi (standart: 14)' },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'get_product_search_statistics',
    description: 'Mijozlar tomonidan ilovada eng ko‘p qidirilgan so‘rovlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_customer_statistics',
    description: 'Mijozlar bazasi statistikasi, takroriy xarid foizi va VIP xaridorlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_top_customers',
    description: 'Eng ko‘p xarid qilgan VIP mijozlar ro‘yxati.',
    parameters: {
      type: Type.OBJECT,
      properties: { limit: { type: Type.NUMBER } },
    },
  },
  {
    name: 'get_customer_retention_metrics',
    description: 'Mijozlarning qaytish (retention) ko‘rsatkichlari.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_customer_details',
    description: 'Aniq mijoz profili, telefoni va keshbek balansini topish.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING, description: 'Mijoz ismi, telefoni yoki ID' } },
      required: ['query'],
    },
  },
  {
    name: 'get_order_statistics',
    description: 'Buyurtmalar holati: yetkazilgan, kutilayotgan, bekor qilinganlar.',
    parameters: {
      type: Type.OBJECT,
      properties: { period: { type: Type.STRING } },
    },
  },
  {
    name: 'get_orders_summary',
    description: 'Buyurtmalar umumiy statistikasi.',
    parameters: {
      type: Type.OBJECT,
      properties: { period: { type: Type.STRING } },
    },
  },
  {
    name: 'get_bot_visitors',
    description: 'Telegram bot tashriflari va konversiya.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_average_order_value',
    description: 'O‘rtacha chek (AOV) miqdori.',
    parameters: {
      type: Type.OBJECT,
      properties: { period: { type: Type.STRING } },
    },
  },
  {
    name: 'get_cashback_statistics',
    description: 'Jami faol keshbek balansi va sodiqlik tranzaksiyalari.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_cashback_analytics',
    description: 'Keshbek aylanmasi tahlili.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_inventory_statistics',
    description: 'Ombordagi jami tovarlar soni va qiymati.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_inventory_summary',
    description: 'Ombor zaxirasi xulosasi.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_product_info',
    description: 'Aniq bir mahsulot narxi, qoldig‘i va shtrix-kodini topish.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING, description: 'Mahsulot nomi yoki shtrix-kodi' } },
      required: ['query'],
    },
  },
  {
    name: 'get_product_details',
    description: 'Mahsulot tafsilotlarini qidirish.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING } },
      required: ['query'],
    },
  },
  {
    name: 'get_category_statistics',
    description: 'Kategoriyalar bo‘yicha sotuv va marja.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_category_analytics',
    description: 'Kategoriyalar tahlili.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_branch_statistics',
    description: 'Filiallar bo‘yicha savdo taqsimoti.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_order_status',
    description: 'Buyurtma raqami (#1234, SHR-10005), mijoz ismi yoki telefoni bo‘yicha buyurtma holatini topish.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING } },
      required: ['query'],
    },
  },
  {
    name: 'get_courier_assignments',
    description: 'Kuryerlarning onlayn holati va faol buyurtmalari.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING } },
    },
  },
  {
    name: 'get_delivery_metrics',
    description: 'Yetkazib berish statistikasi va faol kuryerlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_pos_shift_analytics',
    description: 'Kassa (POS) smenalari, naqd/karta taqsimoti va kassir savdolari.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        cashierId: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_supplier_analytics',
    description: 'Yetkazib beruvchilar, kreditor qarzlari, avanslar va xarid buyurtmalari (PO).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        onlyWithDebt: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'get_system_health_and_audit',
    description: 'Tizim sog‘lig‘i, SSoT mosligi, manfiy qoldiqlar, muddati o‘tgan partiyalar va xavfsizlik anomaliyalari auditi.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_sales_and_demand_forecast',
    description: 'Oxirgi faol savdo tarixi asosida savdo prognozi [PROGNOZ] va zaxira tugash xavfini hisoblash.',
    parameters: {
      type: Type.OBJECT,
      properties: { daysAhead: { type: Type.NUMBER, description: 'Prognoz kunlari (standart: 7)' } },
    },
  },
  {
    name: 'generate_business_report',
    description: 'Yuklab olinadigan biznes hisobot (KUNLIK, HAFTALIK, OYLIK, SOF_FOYDA, OMBOR, MAHSULOTLAR, KASSIRLAR, YETKAZIB_BERUVCHILAR, MIJOZLAR, CASHBACK, SYSTEM_AUDIT) yaratish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reportType: { type: Type.STRING, description: 'KUNLIK | HAFTALIK | OYLIK | SOF_FOYDA | OMBOR | MAHSULOTLAR | KASSIRLAR | YETKAZIB_BERUVCHILAR | MIJOZLAR | CASHBACK | SYSTEM_AUDIT' },
        period: { type: Type.STRING },
      },
      required: ['reportType'],
    },
  },
  {
    name: 'calculate_financial_metrics',
    description: 'Foiz va moliyaviy hisob-kitoblar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER },
        percent: { type: Type.NUMBER },
      },
      required: ['amount', 'percent'],
    },
  },
  {
    name: 'get_smart_invoice_analysis',
    description: 'Yuklangan nakladnoylar va hisob-fakturalar tahlilini ko‘rish: yangi mahsulotlarni ajratish, narxi oshgan/tushgan tovarlarni oldingi kirim bilan solishtirish, xatolar va dublikatlarni tekshirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        invoiceId: { type: Type.STRING, description: 'Aniq nakladnoy ID yoki raqami' },
        filter: { type: Type.STRING, description: 'all | new_products | price_increased | errors | ambiguous' },
      },
    },
  },
  // Action Engine Prepare Declarations
  {
    name: 'prepare_change_price',
    description: 'Mahsulot sotuv yoki sotib olish (tannarx) narxini o‘zgartirish so‘rovini tayyorlash (Human-in-the-Loop tasdiqlash kartasini yaratadi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Mahsulot nomi, ID yoki shtrix-kodi' },
        priceType: { type: Type.STRING, description: 'SELLING (sotuv narxi) | COST (sotib olish narxi / tannarx)' },
        newPrice: { type: Type.NUMBER, description: 'Yangi sotuv narxi (so‘m)' },
        newCostPrice: { type: Type.NUMBER, description: 'Yangi sotib olish narxi / tannarx (so‘m)' },
        reason: { type: Type.STRING, description: 'O‘zgartirish sababi' },
      },
      required: ['query'],
    },
  },
  {
    name: 'prepare_create_product',
    description: 'Katalogga yangi mahsulot qo‘shish so‘rovini tayyorlash (tasdiqlash uchun).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name_uz: { type: Type.STRING },
        price: { type: Type.NUMBER },
        cost_price: { type: Type.NUMBER },
        stock_quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        barcode: { type: Type.STRING },
      },
      required: ['name_uz', 'price'],
    },
  },
  {
    name: 'prepare_update_product',
    description: 'Mavjud mahsulot ma’lumotlarini yangilash so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Mahsulot ID yoki nomi' },
        name_uz: { type: Type.STRING },
        price: { type: Type.NUMBER },
        cost_price: { type: Type.NUMBER },
        is_available: { type: Type.BOOLEAN },
        description_uz: { type: Type.STRING, description: 'O‘zbekcha sotuvchi tavsif' },
        description_ru: { type: Type.STRING, description: 'Ruscha sotuvchi tavsif' },
        brand: { type: Type.STRING },
        unit: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'prepare_inventory_inbound',
    description: 'Omborga tovar kirimi (nakladnoy) so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Mahsulot nomi yoki ID' },
        quantity: { type: Type.NUMBER, description: 'Kirim miqdori' },
        costPrice: { type: Type.NUMBER, description: 'Birlik kelish narxi' },
        supplier: { type: Type.STRING, description: 'Yetkazib beruvchi nomi' },
      },
      required: ['query', 'quantity'],
    },
  },
  {
    name: 'prepare_inventory_writeoff',
    description: 'Buzilgan yoki muddati o‘tgan tovarni hisobdan chiqarish (Write-off) so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Mahsulot nomi yoki ID' },
        quantity: { type: Type.NUMBER },
        reason: { type: Type.STRING, description: 'EXPIRED | DAMAGED | LOST' },
        notes: { type: Type.STRING },
      },
      required: ['query', 'quantity'],
    },
  },
  {
    name: 'prepare_order_status_change',
    description: 'Buyurtma statusini o‘zgartirish so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: { type: Type.STRING, description: 'Buyurtma raqami yoki ID' },
        targetStatus: { type: Type.STRING, description: 'Yangi status' },
        comment: { type: Type.STRING },
      },
      required: ['orderId', 'targetStatus'],
    },
  },
  {
    name: 'prepare_create_promo',
    description: 'Yangi chegirma promo-kodi yaratish so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: 'Masalan: BAHOR15' },
        discountType: { type: Type.STRING, description: 'PERCENTAGE yoki FIXED_AMOUNT' },
        discountValue: { type: Type.NUMBER },
        minOrderAmount: { type: Type.NUMBER },
        daysValid: { type: Type.NUMBER },
      },
      required: ['code', 'discountValue'],
    },
  },
  {
    name: 'prepare_cashback_adjustment',
    description: 'Mijoz keshbek balansiga qo‘shish yoki ayirish so‘rovini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Mijoz telefoni, ismi yoki ID' },
        amount: { type: Type.NUMBER, description: 'Keshbek summasi (+ yoki -)' },
        reason: { type: Type.STRING },
      },
      required: ['query', 'amount'],
    },
  },
  {
    name: 'prepare_supplier_po',
    description: 'Yetkazib beruvchiga xarid buyurtmasi (PO) tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        supplierName: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              productId: { type: Type.STRING },
              productName: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
              unitCostPrice: { type: Type.NUMBER },
            },
          },
        },
        notes: { type: Type.STRING },
      },
      required: ['supplierName', 'items'],
    },
  },
  {
    name: 'prepare_marketing_campaign',
    description: 'Yangi marketing aksiya kampaniyasi tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        titleUz: { type: Type.STRING },
        descriptionUz: { type: Type.STRING },
        discountType: { type: Type.STRING },
        discountValue: { type: Type.NUMBER },
        daysValid: { type: Type.NUMBER },
      },
      required: ['titleUz', 'discountValue'],
    },
  },
  {
    name: 'prepare_create_banner',
    description: 'Bosh sahifa uchun yangi reklama/aksiya bannerini tayyorlash (admin tasdig‘idan so‘ng saqlanadi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Banner sarlavhasi (masalan: Bahorgi 20% chegirma)' },
        subtitle: { type: Type.STRING, description: 'Qisqa izoh matni' },
        image: { type: Type.STRING, description: 'Rasm URL manzili (ixtiyoriy, https:// yoki /assets/...)' },
        button_text: { type: Type.STRING, description: 'Tugma matni (masalan: Xarid qilish)' },
        discount_label: { type: Type.STRING, description: 'Chegirma nishoni (masalan: -20%)' },
        target_type: { type: Type.STRING, description: 'PRODUCT | CATEGORY | URL | NONE' },
        target_id: { type: Type.STRING },
        target_url: { type: Type.STRING },
        status: { type: Type.STRING, description: 'INACTIVE (qoralama, default) yoki ACTIVE' },
      },
      required: ['title'],
    },
  },
  {
    name: 'get_banners_list',
    description: 'Mavjud reklama bannerlari ro‘yxatini (ID, sarlavha, ACTIVE/INACTIVE holat) olish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_update_banner',
    description: 'Mavjud bannerni tahrirlash yoki ACTIVE/INACTIVE holatini o‘zgartirish (admin tasdig‘idan so‘ng qo‘llanadi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bannerId: { type: Type.STRING, description: 'Banner ID yoki sarlavhasi' },
        query: { type: Type.STRING },
        newTitle: { type: Type.STRING },
        subtitle: { type: Type.STRING },
        image: { type: Type.STRING },
        button_text: { type: Type.STRING },
        discount_label: { type: Type.STRING },
        target_type: { type: Type.STRING },
        target_url: { type: Type.STRING },
        status: { type: Type.STRING, description: 'ACTIVE yoki INACTIVE' },
      },
      required: ['bannerId'],
    },
  },
  {
    name: 'prepare_delete_banner',
    description: 'Mavjud bannerni o‘chirish uchun tasdiqlash kartasini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bannerId: { type: Type.STRING, description: 'O‘chiriladigan banner ID yoki nomi' },
        query: { type: Type.STRING },
      },
      required: ['bannerId'],
    },
  },
  {
    name: 'prepare_create_flash_sale',
    description: 'Vaqt bilan cheklangan Flash Sale aksiyasini yaratish (admin tasdig‘idan so‘ng saqlanadi, max 50% chegirma).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameUz: { type: Type.STRING, description: 'Aksiya nomi' },
        descriptionUz: { type: Type.STRING },
        discountType: { type: Type.STRING, description: 'PERCENTAGE yoki FIXED_AMOUNT' },
        discountValue: { type: Type.NUMBER, description: 'Chegirma qiymati (foiz yoki so‘m)' },
        durationHours: { type: Type.NUMBER, description: 'Davomiyligi soatlarda (default 24)' },
        productQuery: { type: Type.STRING, description: 'Aksiya qo‘llanadigan mahsulot nomi (ixtiyoriy)' },
        badgeTextUz: { type: Type.STRING },
        minOrderAmount: { type: Type.NUMBER },
        usageLimit: { type: Type.NUMBER },
      },
      required: ['nameUz', 'discountValue'],
    },
  },
  {
    name: 'prepare_telegram_broadcast',
    description: '@saharUz_bot orqali mijozlarga Telegram xabarnoma yuborishni tayyorlash (admin tasdig‘isiz yuborilmaydi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Telegram xabar matni' },
        imageUrl: { type: Type.STRING, description: 'Ixtiyoriy rasm URL (https://)' },
        audience: { type: Type.STRING, description: 'ALL | VIP | ACTIVE_30D | INACTIVE_30D | SINGLE_TEST' },
        testChatId: { type: Type.STRING, description: 'Faqat SINGLE_TEST uchun Telegram chat ID' },
      },
      required: ['text'],
    },
  },
  {
    name: 'scan_low_margin_products',
    description: 'Zararda sotilayotgan, past marjali yoki tannarxi oshgan mahsulotlarni topish va suggestedBulkItems narx oshirish taklifini qaytarish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        minMarginPercent: { type: Type.NUMBER, description: 'Minimal marja foizi (default 12)' },
        targetMarginPercent: { type: Type.NUMBER, description: 'Tavsiya etiladigan maqsadli marja % (default 20)' },
        limit: { type: Type.NUMBER, description: 'Natija limiti (default 20)' },
      },
    },
  },
  // Digital Administrator 2.0 & Module 24 Declarations
  {
    name: 'get_command_center_summary',
    description: 'Boshqaruv markazi: 10 ta jonli biznes bo‘limi, muhim ogohlantirishlar, kechikkan buyurtmalar va kutilayotgan tasdiqlashlar.',
    parameters: {
      type: Type.OBJECT,
      properties: { date: { type: Type.STRING, description: 'YYYY-MM-DD' } },
    },
  },
  {
    name: 'get_daily_briefing',
    description: 'Kunlik boshqaruv brifingi: kechagi savdo yakuni va 5 ta muhim e’tibor nuqtasi.',
    parameters: {
      type: Type.OBJECT,
      properties: { date: { type: Type.STRING } },
    },
  },
  {
    name: 'smart_search_business',
    description: '15 ta biznes domenidan universal qidiruv (mahsulotlar, buyurtmalar, mijozlar, yetkazib beruvchilar, kassa, xarajatlar).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        domain: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'run_reconciliation_audit',
    description: '10 ta moliyaviy va operatsion sohada modullararo tafovutlarni tekshirish (avtomatik o‘zgartirmaydi).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'manage_ai_tasks',
    description: 'Operatsion vazifa va eslatmalarni ko‘rish yoki tabiiy tilda yaratish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING, description: 'list | create' },
        title: { type: Type.STRING },
        priority: { type: Type.STRING },
        dueDate: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_smart_reorder_plan',
    description: '7/30 kunlik savdo tezligiga ko‘ra zaxira buyurtma rejasi [TAXMIN].',
    parameters: {
      type: Type.OBJECT,
      properties: { horizonDays: { type: Type.NUMBER } },
    },
  },
  {
    name: 'get_pos_closing_and_handover',
    description: 'Kassa yakuni, naqd tafovut va smena topshirish loyihasi.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING },
        actualCash: { type: Type.NUMBER },
        createHandoverDraft: { type: Type.BOOLEAN },
        notes: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_business_advisor_insights',
    description: '5 qismli biznes tahliliy maslahatlar (Kuzatuv, Ma’lumot, Ta’sir, Tavsiya, Natija).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'preview_smart_price_change',
    description: 'Module 24 Smart Price Manager: mahsulot, brend, kategoriya yoki tabiiy buyruq bo‘yicha narx o‘zgarishi, marja va yaxlitlashni oldindan ko‘rish (bazani o‘zgartirmaydi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        commandText: { type: Type.STRING, description: 'Masalan: Coca-Cola brendidagi barcha ichimliklarni 5% oshirib 500 so‘mga yaxlitla' },
        scopeType: { type: Type.STRING },
        productQuery: { type: Type.STRING },
        brand: { type: Type.STRING },
        categoryQuery: { type: Type.STRING },
      },
    },
  },
  {
    name: 'prepare_bulk_price_update',
    description: 'Ommaviy narx yangilash amalini tasdiqlash navbatiga tayyorlash (Human-in-the-Loop).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: { type: Type.ARRAY, items: { type: Type.OBJECT } },
        reason: { type: Type.STRING },
      },
      required: ['items'],
    },
  },
  {
    name: 'prepare_close_pos_shift',
    description: 'Kassa smenasini Z-hisobot bilan yopish amalini tasdiqlash uchun tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: { shiftId: { type: Type.STRING }, actualCash: { type: Type.NUMBER }, notes: { type: Type.STRING } },
    },
  },
  {
    name: 'get_bundles_list',
    description: 'Mavjud kombo (to‘plam) mahsulotlar ro‘yxatini olish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_create_bundle',
    description: 'Bir nechta mahsulotdan chegirmali kombo (to‘plam) yaratish (admin tasdig‘idan so‘ng saqlanadi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameUz: { type: Type.STRING, description: 'Kombo nomi (masalan: Nonushta kombo)' },
        descriptionUz: { type: Type.STRING },
        discountPercent: { type: Type.NUMBER, description: 'Foiz chegirma (masalan 10)' },
        bundlePrice: { type: Type.NUMBER, description: 'Yakuniy qat’iy narx (ixtiyoriy)' },
        badgeUz: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              productId: { type: Type.STRING, description: 'Mahsulot ID yoki nomi' },
              quantity: { type: Type.NUMBER },
            },
          },
        },
      },
      required: ['nameUz', 'items'],
    },
  },
  {
    name: 'get_categories_list',
    description: 'Katalog kategoriyalari (bo‘limlari) ro‘yxatini olish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_create_category',
    description: 'Yangi kategoriya yaratish (tasdiqlash kartasi bilan).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name_uz: { type: Type.STRING },
        name_ru: { type: Type.STRING },
        icon: { type: Type.STRING },
        description_uz: { type: Type.STRING },
      },
      required: ['name_uz'],
    },
  },
  {
    name: 'prepare_update_category',
    description: 'Mavjud kategoriyani tahrirlash yoki faol/yashirin holatini o‘zgartirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        categoryId: { type: Type.STRING, description: 'Kategoriya ID yoki nomi' },
        newNameUz: { type: Type.STRING },
        newNameRu: { type: Type.STRING },
        icon: { type: Type.STRING },
        is_active: { type: Type.BOOLEAN },
      },
      required: ['categoryId'],
    },
  },
  {
    name: 'prepare_toggle_product_availability',
    description: 'Mahsulotni sotuvdan vaqtincha yashirish yoki qayta sotuvga chiqarish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Mahsulot ID yoki nomi' },
        isAvailable: { type: Type.BOOLEAN },
        reason: { type: Type.STRING },
      },
      required: ['productId', 'isAvailable'],
    },
  },
  {
    name: 'get_couriers_and_delivery_config',
    description: 'Kuryerlar ro‘yxati va joriy yetkazib berish tariflari/bepul chegarasini olish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_assign_courier',
    description: 'Buyurtmaga kuryer biriktirish (tasdiqlash kartasi bilan).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: { type: Type.STRING, description: 'Buyurtma ID yoki raqami' },
        courierId: { type: Type.STRING, description: 'Kuryer ID yoki ismi' },
      },
      required: ['orderId', 'courierId'],
    },
  },
  {
    name: 'prepare_update_delivery_config',
    description: 'Yetkazib berish narxi, bepul yetkazib berish chegarasi yoki minimal buyurtma summasini o‘zgartirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        standardDeliveryFee: { type: Type.NUMBER },
        expressDeliveryFee: { type: Type.NUMBER },
        freeDeliveryThreshold: { type: Type.NUMBER },
        minOrderAmount: { type: Type.NUMBER },
        perKmFee: { type: Type.NUMBER },
        baseDeliveryFee: { type: Type.NUMBER },
        maxDeliveryRadiusKm: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'get_customer_reviews',
    description: 'Mijoz sharhlari (otzivlar) ro‘yxatini olish (past baholi yoki javobsiz sharhlarni filtrlash mumkin).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxRating: { type: Type.NUMBER },
        status: { type: Type.STRING, description: 'PUBLISHED | HIDDEN | FLAGGED' },
        unansweredOnly: { type: Type.BOOLEAN },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'prepare_moderate_review',
    description: 'Mijoz sharhiga javob yozish yoki holatini (PUBLISHED / HIDDEN / FLAGGED) o‘zgartirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reviewId: { type: Type.STRING },
        status: { type: Type.STRING, description: 'PUBLISHED | HIDDEN | FLAGGED' },
        replyMessage: { type: Type.STRING, description: 'Mijozga muloyim javob matni' },
      },
      required: ['reviewId'],
    },
  },
  {
    name: 'send_daily_briefing_telegram_now',
    description: 'Bugungi savdo, ombor va zararda/kam marjadagi tovarlar hisobotini hozirning o‘zida Super Admin Telegramiga yuborish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_configure_daily_briefing',
    description: 'Ertalabki/kechki avtomatik Telegram kunlik hisobot vaqtini va yoqish/o‘chirish holatini sozlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN },
        sendTelegram: { type: Type.BOOLEAN },
        scheduleTimeHHMM: { type: Type.STRING, description: 'Masalan: 09:00 yoki 21:00' },
      },
    },
  },
  {
    name: 'compare_price_list_csv',
    description: 'Excel/CSV narxlar ro‘yxatini (id/sku/barcode, yangi narx) joriy baza bilan solishtirib, suggestedBulkItems qaytarish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        csvText: { type: Type.STRING, description: 'Qatorma-qator CSV/TSV narxlar matni' },
        roundingStep: { type: Type.STRING, description: 'NONE | 100 | 500 | 1000' },
      },
      required: ['csvText'],
    },
  },
  {
    name: 'get_inactive_customers_for_winback',
    description: 'Oxirgi 30+ kunda xarid qilmagan (yo‘qolgan) mijozlar va ularning Telegram sonini aniqlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysInactive: { type: Type.NUMBER, description: 'Necha kun faolsiz (default 30)' },
      },
    },
  },
  {
    name: 'find_products_missing_descriptions',
    description: 'Tavsifi yo‘q yoki qisqa bo‘lgan mahsulotlarni topish (SEO/katalog sifatini oshirish uchun).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        minLength: { type: Type.NUMBER, description: 'Minimal tavsif uzunligi (default 15)' },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'prepare_pay_supplier_debt',
    description: 'Yetkazib beruvchi qarzini atomik to‘lash uchun tasdiqlash kartasini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        supplierId: { type: Type.STRING, description: 'Ta’minotchi ID yoki nomi' },
        amount: { type: Type.NUMBER, description: 'To‘lov summasi (so‘m)' },
        sourceType: { type: Type.STRING, description: 'TODAY_CASH | BANK_TRANSFER | CLICK | HUMO | UZCARD | TERMINAL | OTHER' },
        note: { type: Type.STRING },
      },
      required: ['supplierId', 'amount'],
    },
  },
  {
    name: 'prepare_create_expense',
    description: 'Do‘kon xarajatini (ijara, svet, maosh, mayda xarajat) tasdiqlash kartasi orqali kiritish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Xarajat turi (masalan: Elektr energiya, Ijara)' },
        amount: { type: Type.NUMBER, description: 'Summa (so‘m)' },
        paymentMethod: { type: Type.STRING, description: 'CASH | CARD | BANK_TRANSFER' },
        description: { type: Type.STRING },
      },
      required: ['amount'],
    },
  },
  {
    name: 'prepare_confirm_shift_handover',
    description: 'Smena topshirish hisobotini tasdiqlash uchun tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: { handoverId: { type: Type.STRING }, notes: { type: Type.STRING } },
      required: ['handoverId'],
    },
  },
  {
    name: 'get_expiring_products',
    description: 'Muddati o‘tgan yoki yaqinlashayotgan partiya/mahsulotlarni topib, chegirma (markdown) taklifini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysAhead: { type: Type.NUMBER, description: 'Necha kun oldinga tekshirilsin (default 30)' },
        includeExpired: { type: Type.BOOLEAN },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'get_low_stock_grouped_by_supplier',
    description: 'Kam qolgan tovarlarni ta’minotchi bo‘yicha guruhlab, Telegram/WhatsApp buyurtma (PO) xatlarini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxStock: { type: Type.NUMBER },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'audit_catalog_images_and_duplicates',
    description: 'Rasmsiz/placeholder mahsulotlarni hamda shtrix-kod va nom bo‘yicha dublikatlarni aniqlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'get_loyalty_and_referral_settings',
    description: 'Joriy cashback, referal bonus sozlamalari va faol promo-kod/vaucherlar holatini olish.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'audit_cashier_shifts_and_cancellations',
    description: 'Kassir smenalari tafovutlari, ochiq smenalar, bekor qilingan buyurtmalar va backup holatini tekshirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: 'Necha kunlik audit (default 7)' },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'prepare_find_product_images',
    description: 'Tanlangan mahsulot uchun bepul rasm qidirish va "Rasm tasdiqlash" navbatiga qo‘yish (tasdiqlash kartasi bilan).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Mahsulot ID, nomi yoki shtrix-kodi' },
        customQuery: { type: Type.STRING, description: 'Ixtiyoriy aniqroq qidiruv matni' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'prepare_update_cashback_settings',
    description: 'Cashback foizlari va qoidalarini tasdiqlash kartasi orqali yangilash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        isEnabled: { type: Type.BOOLEAN },
        defaultEarnPercent: { type: Type.NUMBER },
        goldEarnPercent: { type: Type.NUMBER },
        silverEarnPercent: { type: Type.NUMBER },
        bronzeEarnPercent: { type: Type.NUMBER },
        maxRedeemPercentPerOrder: { type: Type.NUMBER },
        minRedeemPoints: { type: Type.NUMBER },
        minPurchaseAmountForEarn: { type: Type.NUMBER },
        expirationDays: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'prepare_update_referral_settings',
    description: 'Referal dasturi bonuslari va shartlarini tasdiqlash kartasi orqali yangilash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        isActive: { type: Type.BOOLEAN },
        referrerBonusAmount: { type: Type.NUMBER },
        referredBonusAmount: { type: Type.NUMBER },
        minQualifyingOrderAmount: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'prepare_create_backup',
    description: 'Ma’lumotlar bazasining zaxira nusxasini (backup) yaratish uchun tasdiqlash kartasini tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, description: 'MANUAL | DAILY | WEEKLY' },
        note: { type: Type.STRING },
      },
    },
  },
  {
    name: 'prepare_record_return',
    description: 'Buyurtma yoki chek bo‘yicha qaytarish (return) hujjatini tasdiqlash kartasi orqali qayd etish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: { type: Type.STRING, description: 'Buyurtma ID yoki raqami' },
        receiptNumber: { type: Type.STRING },
        productId: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        amount: { type: Type.NUMBER, description: 'Qaytarilgan summa (so‘m)' },
        reason: { type: Type.STRING, description: 'Qaytarish sababi' },
      },
      required: ['amount', 'reason'],
    },
  },
  {
    name: 'get_branches_daily_comparison',
    description: 'Barcha filiallarning savdosi, buyurtmalar soni, o‘rtacha cheki va kam qolgan tovarlarini taqqoslash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: 'Necha kunlik taqqoslash (default 1)' },
      },
    },
  },
  {
    name: 'get_abc_peak_hours_and_dead_stock',
    description: 'ABC Pareto tahlil, savdoning eng band soatlari va sotilmayotgan «o‘lik zaxira» (muzlagan mablag‘) hisoboti.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: 'Necha kunlik tahlil (default 30)' },
      },
    },
  },
  {
    name: 'get_system_incidents_and_printers_status',
    description: 'Tizim xatoliklari (incidents), POS printerlar ro‘yxati, servislar salomatligi va oxirgi backup holatini tekshirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_shortcuts_and_quick_templates',
    description: 'iPhone Apple Shortcuts orqali tezkor ovozli buyruq ulash yo‘riqnomasi va shablonlari.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'run_owner_macro',
    description: 'Bir nechta muhim ko‘rsatkichni bitta javobda chiqaruvchi makro-tekshiruv (MORNING_CHECK = Ertalabki tekshiruv, WEEKLY_CONTROL = Haftalik nazorat).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        macroType: { type: Type.STRING, description: 'MORNING_CHECK | WEEKLY_CONTROL' },
      },
      required: ['macroType'],
    },
  },
  {
    name: 'get_store_settings_summary',
    description: 'Do‘kon nomi, shiori, telefoni, manzili, ish vaqti va profilaktika rejimini ko‘rish (maxfiy kalitlarsiz).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'prepare_send_direct_telegram',
    description: 'Bitta aniq mijozga (ID, ism, telefon yoki chatId) shaxsiy Telegram xabar yuborish uchun tasdiqlash kartasi tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerId: { type: Type.STRING },
        customerName: { type: Type.STRING },
        phone: { type: Type.STRING },
        chatId: { type: Type.STRING },
        text: { type: Type.STRING, description: 'Yuboriladigan xabar matni' },
      },
      required: ['text'],
    },
  },
  {
    name: 'prepare_update_store_settings',
    description: 'Do‘kon asosiy sozlamalarini (nom, shior, telefon, manzil, ish vaqti, profilaktika rejimi) tasdiqlash kartasi bilan yangilash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        store_name: { type: Type.STRING },
        slogan: { type: Type.STRING },
        support_phone: { type: Type.STRING },
        store_address: { type: Type.STRING },
        delivery_working_hours: { type: Type.STRING },
        working_hours: { type: Type.STRING },
        store_closed_for_maintenance: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'get_terminals_and_live_deliveries',
    description: 'To‘lov terminallari holati, solishtirma hisoboti, faol/kechikayotgan buyurtmalar va onlayn kuryerlarni ko‘rish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_staff_directory',
    description: 'Kuryerlar va POS xodimlar/kassirlar ro‘yxati hamda ularning holatini ko‘rish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_cleanup_and_cloud_status',
    description: 'Bazadagi test ma’lumotlari soni va bulut sinxronizatsiyasi holatini tekshirish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_business_rules_and_memory',
    description: 'AI xotirasidagi doimiy biznes qoidalari va tizim siyosatlarini ko‘rish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_waybill_ocr_status',
    description: 'Qog‘oz nakladnoy (Waybill) OCR holati va oxirgi o‘qilgan nakladnoylar ro‘yxatini ko‘rish.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_print_job',
    description: 'Test chek, onlayn buyurtma yoki POS savdo chekini tasdiqlash kartasi bilan avto-chop etishga yuborish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        jobType: { type: Type.STRING, description: 'TEST_PRINT | ONLINE_ORDER | POS_SALE' },
        orderId: { type: Type.STRING },
        saleId: { type: Type.STRING },
        printerName: { type: Type.STRING },
      },
      required: ['jobType'],
    },
  },
  {
    name: 'prepare_update_staff_status',
    description: 'Kuryer (ONLINE/AVAILABLE/OFFLINE/SUSPENDED) yoki POS xodim (ACTIVE/INACTIVE/BLOCKED) holatini tasdiqlash kartasi bilan o‘zgartirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        staffType: { type: Type.STRING, description: 'COURIER | POS_EMPLOYEE' },
        staffId: { type: Type.STRING },
        name: { type: Type.STRING },
        phone: { type: Type.STRING },
        targetStatus: { type: Type.STRING },
      },
      required: ['staffType', 'targetStatus'],
    },
  },
  {
    name: 'prepare_cleanup_test_data',
    description: 'Avtomatik backup olib, test buyurtmalari/mijozlari/kuryerlarini xavfsiz tozalash uchun tasdiqlash kartasi tayyorlash.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'prepare_save_business_rule',
    description: 'AI xotirasiga doimiy biznes qoidasini (masalan, minimal marja yoki chegirma qoidasi) tasdiqlash kartasi bilan saqlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Qoida sarlavhasi' },
        content: { type: Type.STRING, description: 'Qoida matni' },
        category: { type: Type.STRING },
      },
      required: ['title', 'content'],
    },
  },
];
