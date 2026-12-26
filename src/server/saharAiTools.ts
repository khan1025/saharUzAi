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
  parseAndPreviewNaturalPriceCommand,
  previewBulkPriceChange,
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

  prepare_close_pos_shift: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    isDigitalAdminContext(authContext)
      ? prepareToolWrapper('prepare_close_pos_shift', 'CLOSE_POS_SHIFT', args, authContext, conversationId)
      : digitalAdminDenied('prepare_close_pos_shift'),

  prepare_confirm_shift_handover: (args: Record<string, any>, authContext?: UserAuthContext, conversationId?: string): ToolResult =>
    isDigitalAdminContext(authContext)
      ? prepareToolWrapper('prepare_confirm_shift_handover', 'CONFIRM_SHIFT_HANDOVER', args, authContext, conversationId)
      : digitalAdminDenied('prepare_confirm_shift_handover'),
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
    name: 'prepare_confirm_shift_handover',
    description: 'Smena topshirish hisobotini tasdiqlash uchun tayyorlash.',
    parameters: {
      type: Type.OBJECT,
      properties: { handoverId: { type: Type.STRING }, notes: { type: Type.STRING } },
      required: ['handoverId'],
    },
  },
];
