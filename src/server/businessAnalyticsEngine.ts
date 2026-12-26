import { db } from '../services/database';
import { AnalyticsPeriod, Order, OrderItem, Product, OfflineSaleRecord } from '../types';
import {
  getTashkentPeriodBounds,
  getTashkentHour,
  getTashkentDateString,
  getUtcIsoString,
  TASHKENT_TIMEZONE,
} from '../utils/tashkentDate';

export interface DetailedAnalyticsReport {
  period: AnalyticsPeriod | string;
  periodLabel: string;
  previousPeriodLabel: string;
  dateFrom: string;
  dateTo: string;
  kpis: {
    grossRevenue: number;
    productRevenue: number;
    deliveryRevenue: number;
    discountsTotal: number;
    netRevenue: number;
    totalCogs: number;
    grossProfit: number;
    businessExpenses: number;
    personalExpenses: number;
    totalExpenses: number;
    cashFlow: number;
    netProfit: number;
    profitMarginPercent: number;
    totalOrders: number;
    deliveredOrders: number;
    pendingOrders: number;
    cancelledOrders: number;
    cancellationRatePercent: number;
    averageCheck: number;
    averageProfitPerOrder: number;
    totalCustomers: number;
    newCustomersCount: number;
    activeCustomersCount: number;
    repeatCustomersCount: number;
    repeatPurchaseRatePercent: number;
    botVisitsCount: number;
    appOpenCount: number;
    searchQueriesCount: number;
    orderConversionRatePercent: number;

    // Comparisons with previous period
    grossRevenueChangePercent: number;
    grossRevenueTrend: 'up' | 'down' | 'neutral';
    netProfitChangePercent: number;
    netProfitTrend: 'up' | 'down' | 'neutral';
    totalOrdersChangePercent: number;
    totalOrdersTrend: 'up' | 'down' | 'neutral';
    averageCheckChangePercent: number;
    averageCheckTrend: 'up' | 'down' | 'neutral';
  };
  inventoryHealth: {
    totalStockItems: number;
    totalInventoryValueRetail: number;
    totalInventoryValueCost: number;
    potentialStockProfit: number;
    outOfStockCount: number;
    lowStockCount: number;
  };
  paymentBreakdown: {
    cash: number;
    card: number;
    electronic: number;
    other: number;
  };
  topSellingProducts: Array<{
    id: string;
    name: string;
    category: string;
    image: string;
    unitsSold: number;
    revenue: number;
    profit: number;
    currentStock: number;
    marginPercent: number;
  }>;
  bottomSellingProducts: Array<{
    id: string;
    name: string;
    category: string;
    image: string;
    unitsSold: number;
    revenue: number;
    currentStock: number;
  }>;
  topProfitableProducts: Array<{
    id: string;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
    profit: number;
    marginPercent: number;
  }>;
  lowMarginProducts: Array<{
    id: string;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
    profit: number;
    marginPercent: number;
  }>;
  categoryPerformance: Array<{
    id: string;
    name: string;
    unitsSold: number;
    revenue: number;
    cost: number;
    profit: number;
    marginPercent: number;
    sharePercent: number;
  }>;
  topCustomers: Array<{
    id: string;
    name: string;
    phone: string;
    orderCount: number;
    totalSpent: number;
    averageOrderValue: number;
  }>;
  charts: {
    revenueDynamics: Array<{
      date: string;
      label: string;
      revenue: number;
      cost: number;
      profit: number;
      orders: number;
      marginPercent: number;
    }>;
    hourlySales: Array<{ hour: number; label: string; orders: number; revenue: number }>;
    statusBreakdown: Array<{ status: string; count: number; percentage: number }>;
    paymentChannels: Array<{ channel: string; label: string; amount: number; percentage: number }>;
  };
  financials?: {
    grossRevenue: number;
    totalCogs: number;
    grossProfit: number;
    businessExpenses: number;
    personalExpenses: number;
    totalExpenses: number;
    netProfit: number;
    cashFlow: number;
    profitMarginPercent: number;
    expenseBreakdown: Record<string, number>;
  };
  branchComparison?: Array<{
    name: string;
    revenue: number;
    orders: number;
    sharePercent: number;
  }>;
  recentAuditLogs: Array<{
    id: string;
    adminName: string;
    action: string;
    details: string;
    timestamp: string;
  }>;
  eventSummary: Record<string, number>;
}

export type TashkentAnalyticsPeriod =
  | 'today'
  | 'yesterday'
  | '7d'
  | 'this_week'
  | '30d'
  | 'this_month'
  | '90d'
  | 'this_year'
  | '1y'
  | 'all'
  | 'custom';

export function computeComprehensiveAnalytics(
  period: AnalyticsPeriod | string = '30d',
  customFrom?: string,
  customTo?: string,
  branch?: string
): DetailedAnalyticsReport {
  const allOrders = db.getOrders().filter((o: any) => !o?.is_test && !o?.isTest && !o?.is_demo && !o?.isDemo && !o?.is_fake && !o?.isFake);
  const allOrderItems = db.getOrderItems();
  const allProducts = db.getProducts();
  const allCategories = db.getCategories();
  const allCustomers = db.getCustomers().filter((c: any) => !c?.is_test && !c?.isTest && !c?.is_demo && !c?.isDemo && !c?.is_fake && !c?.isFake);
  const allEvents = db.getAnalyticsEvents();
  const allOfflineSales = (db.getOfflineSales ? db.getOfflineSales() : []).filter((s: any) => !s?.is_test && !s?.isTest && !s?.is_demo && !s?.isDemo && !s?.is_fake && !s?.isFake);
  const allLogs = db.getAuditLogs(15);

  // Authoritative bounds in Asia/Tashkent (+05:00)
  const bounds = getTashkentPeriodBounds(period, customFrom, customTo);
  const fromTime = bounds.currentFrom.getTime();
  const toTime = bounds.currentTo.getTime();

  const prevFromTime = bounds.previousFrom.getTime();
  const prevToTime = bounds.previousTo.getTime();

  // Helper to aggregate an order set in a timeframe
  const aggregatePeriodData = (fTime: number, tTime: number) => {
    const ordersInPeriod = allOrders.filter((ord) => {
      const time = new Date(ord.created_at || (ord as any).createdAt || 0).getTime();
      if (time < fTime || time > tTime) return false;
      if (branch && branch !== 'all' && branch !== 'ALL') {
        const ordBranch = ((ord as any).branch || (ord as any).branch_name || (ord as any).branchName || '').toLowerCase();
        const b = branch.toLowerCase();
        if (!ordBranch.includes(b) && (ord as any).branch_id !== branch && (ord as any).branchId !== branch) {
          return false;
        }
      }
      return true;
    });

    const offlineInPeriod = allOfflineSales.filter((sale) => {
      if (sale.status === 'REFUNDED' || sale.status === 'CANCELLED') return false;
      const time = new Date(sale.device_created_at || sale.createdAt || 0).getTime();
      if (time < fTime || time > tTime) return false;
      if (branch && branch !== 'all' && branch !== 'ALL') {
        const saleBranch = (sale.branch || '').toLowerCase();
        if (!saleBranch.includes(branch.toLowerCase()) && (sale as any).branchId !== branch && (sale as any).branch_id !== branch) {
          return false;
        }
      }
      return true;
    });

    let grossRevenue = 0;
    let deliveryRevenue = 0;
    let productRevenue = 0;
    let discountsTotal = 0;
    let totalCogs = 0;
    let deliveredOrders = 0;
    let pendingOrders = 0;
    let cancelledOrders = 0;
    let realizedOnlineCount = 0;

    let cashAmount = 0;
    let cardAmount = 0;
    let electronicAmount = 0;
    let otherAmount = 0;

    const validOrderIds = new Set<string>();

    ordersInPeriod.forEach((o) => {
      const orderTotal = o.total || 0;
      const delFee = o.delivery_fee ?? (o as any).deliveryFee ?? 0;
      const disc = o.discount_amount ?? (o as any).discountAmount ?? 0;

      const stLower = String(o.status || '').toLowerCase();
      const isCancelledOrRefunded =
        o.status === 'Bekor qilindi' ||
        stLower === 'cancelled' ||
        stLower === 'rejected' ||
        stLower === 'refunded' ||
        o.status === 'Qaytarildi';

      if (isCancelledOrRefunded) {
        cancelledOrders++;
        return;
      }

      const isRealized = db.isOnlineOrderRealizedPaid(o);
      if (!isRealized) {
        pendingOrders++;
        return;
      }

      const refundedAmt = Number(o.refunded_amount || 0);
      const netRealized = Math.max(0, orderTotal - refundedAmt);
      if (netRealized <= 0) {
        cancelledOrders++;
        return;
      }

      discountsTotal += disc;
      validOrderIds.add(o.id);
      realizedOnlineCount++;
      grossRevenue += netRealized;

      const ratio = orderTotal > 0 ? netRealized / orderTotal : 1;
      const netDelivery = Math.round(delFee * ratio);
      deliveryRevenue += netDelivery;
      productRevenue += Math.max(0, netRealized - netDelivery);

      const payMethod = String(o.payment_method || 'cash_on_delivery').toUpperCase();
      if (payMethod.includes('CLICK') || payMethod.includes('PAYME') || payMethod.includes('ONLINE')) {
        electronicAmount += netRealized;
      } else if (payMethod.includes('CARD') || payMethod.includes('TERMINAL') || payMethod.includes('KARTA')) {
        cardAmount += netRealized;
      } else {
        cashAmount += netRealized;
      }

      if (o.status === 'Yetkazildi' || stLower === 'delivered' || stLower === 'completed') {
        deliveredOrders++;
      } else {
        pendingOrders++;
      }
    });

    // Add offline in-store sales (net of partial refunds)
    offlineInPeriod.forEach((s) => {
      const gross = Number(s.netPaidAmount ?? s.totalAmount ?? 0);
      const refundedAmt = Number(s.refundedAmount || 0);
      const net = Math.max(0, gross - refundedAmt);
      if (net <= 0) return;

      grossRevenue += net;
      productRevenue += net;
      deliveredOrders++;

      const ratio = gross > 0 ? net / gross : 1;
      const saleAny = s as any;
      const pm = String(s.paymentMethod || saleAny.paymentMethod || 'CASH').toUpperCase();

      if (pm === 'SPLIT' && s.splitDetails) {
        cashAmount += Math.round((Number(s.splitDetails.cashAmount) || 0) * ratio);
        cardAmount += Math.round((Number(s.splitDetails.cardAmount) || 0) * ratio);
        electronicAmount += Math.round((Number(s.splitDetails.electronicAmount || s.splitDetails.qrAmount) || 0) * ratio);
      } else if (pm === 'CASH') {
        cashAmount += net;
      } else if (pm === 'CARD' || pm === 'TERMINAL') {
        cardAmount += net;
      } else if (pm === 'CLICK' || pm === 'PAYME' || pm === 'ELECTRONIC') {
        electronicAmount += net;
      } else {
        cashAmount += Math.round((Number(saleAny.cashAmount) || 0) * ratio);
        cardAmount += Math.round((Number(saleAny.cardAmount) || 0) * ratio);
        electronicAmount += Math.round((Number(saleAny.electronicAmount) || 0) * ratio);
        const accounted = Number(saleAny.cashAmount || 0) + Number(saleAny.cardAmount || 0) + Number(saleAny.electronicAmount || 0);
        if (accounted <= 0) otherAmount += net;
      }

      discountsTotal += Number(saleAny.discountsTotal || saleAny.discountAmount || 0);
    });

    // Items COGS (net of refunded quantities)
    allOrderItems.forEach((it) => {
      if (!validOrderIds.has(it.order_id)) return;
      const refundedQty = Number((it as any).refundedQuantity || 0);
      const qty = Math.max(0, (it.quantity || 1) - refundedQty);
      if (qty <= 0) return;
      const prod = allProducts.find((p) => p.id === (it.product_id || (it as any).productId));
      const price = it.price_snapshot ?? (it as any).price ?? prod?.price ?? 0;
      const unitCost =
        it.unit_cost_snapshot ??
        it.cost_price_snapshot ??
        (it as any).unitCost ??
        prod?.cost_price ??
        (price * 0.75);

      totalCogs += unitCost * qty;
    });

    offlineInPeriod.forEach((s) => {
      if (Array.isArray(s.items)) {
        s.items.forEach((it) => {
          const refundedQty = Number(it.refundedQuantity || 0);
          const qty = Math.max(0, (it.quantity || 1) - refundedQty);
          if (qty <= 0) return;
          const prod = allProducts.find((p) => p.id === it.productId);
          const price = (it as any).unitPrice || (it as any).price || prod?.price || 0;
          const unitCost = prod?.cost_price ?? (price * 0.75);
          totalCogs += unitCost * qty;
        });
      }
    });

    const netProfit = Math.max(0, grossRevenue - totalCogs);
    const profitMarginPercent = grossRevenue > 0 ? Number(((netProfit / grossRevenue) * 100).toFixed(1)) : 0;
    const completedOrders = realizedOnlineCount + offlineInPeriod.filter((s) => Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)) > 0).length;
    const averageCheck = completedOrders > 0 ? Math.round(grossRevenue / completedOrders) : 0;

    return {
      grossRevenue,
      deliveryRevenue,
      productRevenue,
      discountsTotal,
      totalCogs,
      netProfit,
      profitMarginPercent,
      totalOrders: completedOrders,
      deliveredOrders,
      pendingOrders,
      cancelledOrders,
      averageCheck,
      cashAmount,
      cardAmount,
      electronicAmount,
      otherAmount,
      ordersInPeriod,
      offlineInPeriod,
      validOrderIds,
    };
  };

  // 1. Current Period Data
  const cur = aggregatePeriodData(fromTime, toTime);

  // 2. Previous Period Data (for trend & delta)
  const prev = aggregatePeriodData(prevFromTime, prevToTime);

  // Growth & trend calculator
  const calcTrend = (current: number, previous: number) => {
    if (previous <= 0) {
      if (current > 0) return { percent: 100, trend: 'up' as const };
      return { percent: 0, trend: 'neutral' as const };
    }
    const diff = current - previous;
    const pct = Number(((diff / previous) * 100).toFixed(1));
    const trend = pct > 0 ? ('up' as const) : pct < 0 ? ('down' as const) : ('neutral' as const);
    return { percent: Math.abs(pct), trend };
  };

  const revTrend = calcTrend(cur.grossRevenue, prev.grossRevenue);
  const profTrend = calcTrend(cur.netProfit, prev.netProfit);
  const ordTrend = calcTrend(cur.totalOrders, prev.totalOrders);
  const aovTrend = calcTrend(cur.averageCheck, prev.averageCheck);

  // 3. Customer Cohorts & Repeat Rate
  const customerOrderCounts = new Map<string, { name: string; phone: string; count: number; spent: number }>();
  allCustomers.forEach((c) => {
    customerOrderCounts.set(c.id, {
      name: c.name || 'Mijoz',
      phone: c.phone || '',
      count: 0,
      spent: 0,
    });
  });

  cur.ordersInPeriod.forEach((o) => {
    if (!cur.validOrderIds.has(o.id)) return;
    const cId = o.customer_id || (o as any).customerId;
    const existing = customerOrderCounts.get(cId) || {
      name: o.customer_name || 'Mijoz',
      phone: o.customer_phone || '',
      count: 0,
      spent: 0,
    };
    existing.count += 1;
    existing.spent += Math.max(0, (o.total || 0) - (o.refunded_amount || 0));
    customerOrderCounts.set(cId, existing);
  });

  const customerList = Array.from(customerOrderCounts.values());
  const activeCustomersCount = customerList.filter((c) => c.count > 0).length;
  const repeatCustomersCount = customerList.filter((c) => c.count > 1).length;
  const repeatPurchaseRatePercent = activeCustomersCount > 0
    ? Number(((repeatCustomersCount / activeCustomersCount) * 100).toFixed(1))
    : 0;

  const topCustomers = [...customerList]
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 8)
    .map((c, idx) => ({
      id: `cust-${idx}`,
      name: c.name,
      phone: c.phone,
      orderCount: c.count,
      totalSpent: c.spent,
      averageOrderValue: c.count > 0 ? Math.round(c.spent / c.count) : 0,
    }));

  const newCustomersCount = allCustomers.filter((c) => {
    const time = new Date(c.created_at || (c as any).createdAt || 0).getTime();
    return time >= fromTime && time <= toTime;
  }).length;

  // 4. Products & Categories aggregation
  const productStatsMap = new Map<
    string,
    {
      productId: string;
      name: string;
      categoryId: string;
      category: string;
      image: string;
      unitsSold: number;
      revenue: number;
      cogs: number;
      profit: number;
      currentStock: number;
    }
  >();

  allProducts.forEach((p) => {
    const cat = allCategories.find((c) => c.id === p.category_id || c.id === (p as any).categoryId);
    productStatsMap.set(p.id, {
      productId: p.id,
      name: p.name_uz || (p as any).nameUz || 'Mahsulot',
      categoryId: p.category_id || (p as any).categoryId || 'cat_all',
      category: cat?.name_uz || (cat as any)?.nameUz || 'Boshqa',
      image: (p as any).image_url || (p as any).imageUrl || (p as any).image || '',
      unitsSold: 0,
      revenue: 0,
      cogs: 0,
      profit: 0,
      currentStock: p.stock_quantity ?? (p as any).stockQuantity ?? 0,
    });
  });

  allOrderItems.forEach((it) => {
    if (!cur.validOrderIds.has(it.order_id)) return;
    const pId = it.product_id || (it as any).productId;
    const refundedQty = Number((it as any).refundedQuantity || 0);
    const qty = Math.max(0, (it.quantity || 1) - refundedQty);
    if (qty <= 0) return;
    const prod = allProducts.find((p) => p.id === pId);
    const price = it.price_snapshot ?? (it as any).price ?? prod?.price ?? 0;
    const unitCost =
      it.unit_cost_snapshot ??
      it.cost_price_snapshot ??
      (it as any).unitCost ??
      prod?.cost_price ??
      (price * 0.75);

    const rev = price * qty;
    const cost = unitCost * qty;
    const prof = rev - cost;

    const existing = productStatsMap.get(pId);
    if (existing) {
      existing.unitsSold += qty;
      existing.revenue += rev;
      existing.cogs += cost;
      existing.profit += prof;
    }
  });

  cur.offlineInPeriod.forEach((s) => {
    if (Array.isArray(s.items)) {
      s.items.forEach((it) => {
        const pId = it.productId;
        const refundedQty = Number(it.refundedQuantity || 0);
        const qty = Math.max(0, (it.quantity || 1) - refundedQty);
        if (qty <= 0) return;
        const prod = allProducts.find((p) => p.id === pId);
        const price = (it as any).unitPrice || (it as any).price || prod?.price || 0;
        const rev = price * qty;
        const unitCost = prod?.cost_price ?? (price * 0.75);
        const cost = unitCost * qty;
        const prof = rev - cost;

        const existing = productStatsMap.get(pId);
        if (existing) {
          existing.unitsSold += qty;
          existing.revenue += rev;
          existing.cogs += cost;
          existing.profit += prof;
        }
      });
    }
  });

  const productList = Array.from(productStatsMap.values());

  const topSelling = [...productList]
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, 10)
    .map((p) => ({
      id: p.productId,
      name: p.name,
      category: p.category,
      image: p.image,
      unitsSold: p.unitsSold,
      revenue: p.revenue,
      profit: p.profit,
      currentStock: p.currentStock,
      marginPercent: p.revenue > 0 ? Number(((p.profit / p.revenue) * 100).toFixed(1)) : 0,
    }));

  const bottomSelling = [...productList]
    .filter((p) => p.unitsSold < 3)
    .sort((a, b) => a.unitsSold - b.unitsSold)
    .slice(0, 10)
    .map((p) => ({
      id: p.productId,
      name: p.name,
      category: p.category,
      image: p.image,
      unitsSold: p.unitsSold,
      revenue: p.revenue,
      currentStock: p.currentStock,
    }));

  const topProfitable = [...productList]
    .filter((p) => p.unitsSold > 0)
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 10)
    .map((p) => ({
      id: p.productId,
      name: p.name,
      category: p.category,
      unitsSold: p.unitsSold,
      revenue: p.revenue,
      profit: p.profit,
      marginPercent: p.revenue > 0 ? Number(((p.profit / p.revenue) * 100).toFixed(1)) : 0,
    }));

  const lowMarginProducts = [...productList]
    .filter((p) => p.unitsSold > 0 && p.revenue > 0)
    .map((p) => ({
      id: p.productId,
      name: p.name,
      category: p.category,
      unitsSold: p.unitsSold,
      revenue: p.revenue,
      profit: p.profit,
      marginPercent: Number(((p.profit / p.revenue) * 100).toFixed(1)),
    }))
    .filter((p) => p.marginPercent < 18)
    .sort((a, b) => a.marginPercent - b.marginPercent)
    .slice(0, 8);

  // Category breakdown
  const categoryMap = new Map<
    string,
    { id: string; name: string; unitsSold: number; revenue: number; cost: number; profit: number }
  >();

  allCategories.forEach((cat) => {
    categoryMap.set(cat.id, {
      id: cat.id,
      name: cat.name_uz || (cat as any).nameUz || 'Kategoriya',
      unitsSold: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    });
  });

  productList.forEach((p) => {
    const existing = categoryMap.get(p.categoryId) || {
      id: p.categoryId,
      name: p.category,
      unitsSold: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    };
    existing.unitsSold += p.unitsSold;
    existing.revenue += p.revenue;
    existing.cost += p.cogs;
    existing.profit += p.profit;
    categoryMap.set(p.categoryId, existing);
  });

  const categoryPerformance = Array.from(categoryMap.values())
    .filter((c) => c.revenue > 0 || c.unitsSold > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => ({
      ...c,
      marginPercent: c.revenue > 0 ? Number(((c.profit / c.revenue) * 100).toFixed(1)) : 0,
      sharePercent: cur.grossRevenue > 0 ? Number(((c.revenue / cur.grossRevenue) * 100).toFixed(1)) : 0,
    }));

  // 5. Inventory Health & Valuation
  let totalStockItems = 0;
  let totalInventoryValueRetail = 0;
  let totalInventoryValueCost = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;

  allProducts.forEach((p) => {
    const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
    const price = p.price || 0;
    const cost = p.cost_price ?? (price * 0.75);

    totalStockItems += qty;
    totalInventoryValueRetail += qty * price;
    totalInventoryValueCost += qty * cost;

    if (qty <= 0) {
      outOfStockCount++;
    } else if (qty < (p.low_stock_threshold || 5)) {
      lowStockCount++;
    }
  });

  const potentialStockProfit = Math.max(0, totalInventoryValueRetail - totalInventoryValueCost);

  // 6. Time series dynamics (Tashkent Date Buckets)
  const daysDiff = Math.max(1, Math.ceil((toTime - fromTime) / (24 * 3600 * 1000)));
  const revenueDynamics: Array<{
    date: string;
    label: string;
    revenue: number;
    cost: number;
    profit: number;
    orders: number;
    marginPercent: number;
  }> = [];

  const dayBuckets = Math.min(daysDiff, 14);
  for (let i = dayBuckets - 1; i >= 0; i--) {
    const bucketDate = new Date(toTime - i * (daysDiff / dayBuckets) * 24 * 3600 * 1000);
    const dateKey = getTashkentDateString(bucketDate);
    const label = new Intl.DateTimeFormat('uz-UZ', {
      timeZone: TASHKENT_TIMEZONE,
      month: 'short',
      day: 'numeric',
    }).format(bucketDate);

    const dayOrders = cur.ordersInPeriod.filter((o) => {
      if (!cur.validOrderIds.has(o.id)) return false;
      const bDate = o.business_date || getTashkentDateString(o.created_at || (o as any).createdAt);
      return bDate === dateKey;
    });

    const dayOffline = cur.offlineInPeriod.filter((s) => {
      const bDate = s.business_date || getTashkentDateString(s.device_created_at || s.createdAt);
      return bDate === dateKey;
    });

    const dayRev =
      dayOrders.reduce((sum, ord) => sum + Math.max(0, (ord.total || 0) - (ord.refunded_amount || 0)), 0) +
      dayOffline.reduce((sum, s) => sum + Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)), 0);
    const dayCount = dayOrders.length + dayOffline.length;
    const dayProf = Math.round(dayRev * (cur.profitMarginPercent / 100));
    const dayCost = Math.max(0, dayRev - dayProf);
    const dayMargin = dayRev > 0 ? Number(((dayProf / dayRev) * 100).toFixed(1)) : 0;

    revenueDynamics.push({
      date: dateKey,
      label,
      revenue: dayRev,
      cost: dayCost,
      profit: dayProf,
      orders: dayCount,
      marginPercent: dayMargin,
    });
  }

  // 7. Hourly sales distribution (0 to 23 in Asia/Tashkent Timezone)
  const hourlySales: Array<{ hour: number; label: string; orders: number; revenue: number }> = [];
  for (let h = 0; h < 24; h += 2) {
    let hourRevenue = 0;
    let hourCount = 0;

    cur.ordersInPeriod.forEach((o) => {
      if (!cur.validOrderIds.has(o.id)) return;
      const hour = getTashkentHour(o.created_at || (o as any).createdAt);
      if (hour >= h && hour < h + 2) {
        hourCount++;
        hourRevenue += Math.max(0, (o.total || 0) - (o.refunded_amount || 0));
      }
    });

    cur.offlineInPeriod.forEach((s) => {
      const net = Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
      if (net <= 0) return;
      const hour = getTashkentHour(s.device_created_at || s.createdAt);
      if (hour >= h && hour < h + 2) {
        hourCount++;
        hourRevenue += net;
      }
    });

    hourlySales.push({
      hour: h,
      label: `${h.toString().padStart(2, '0')}:00`,
      orders: hourCount,
      revenue: hourRevenue,
    });
  }

  // 8. Event summary & traffic
  const eventSummary: Record<string, number> = {};
  allEvents.forEach((e) => {
    eventSummary[e.type] = (eventSummary[e.type] || 0) + 1;
  });

  const botVisitsCount = allEvents.filter((e) => e.type === 'bot_visit' || e.type === 'app_open').length;
  const appOpenCount = allEvents.filter((e) => e.type === 'app_open').length;
  const searchQueriesCount = allEvents.filter((e) => e.type === 'search_query').length;
  const orderConversionRatePercent = botVisitsCount > 0
    ? Number(((cur.totalOrders / botVisitsCount) * 100).toFixed(1))
    : 0;

  const statusBreakdown = [
    {
      status: 'Yetkazildi (Bajarildi)',
      count: cur.deliveredOrders,
      percentage: cur.totalOrders ? Math.round((cur.deliveredOrders / cur.totalOrders) * 100) : 0,
    },
    {
      status: 'Kutilmoqda / Tayyorlanmoqda',
      count: cur.pendingOrders,
      percentage: cur.totalOrders ? Math.round((cur.pendingOrders / cur.totalOrders) * 100) : 0,
    },
    {
      status: 'Bekor qilindi',
      count: cur.cancelledOrders,
      percentage: (cur.ordersInPeriod.length + cur.offlineInPeriod.length)
        ? Math.round((cur.cancelledOrders / (cur.ordersInPeriod.length + cur.offlineInPeriod.length)) * 100)
        : 0,
    },
  ];

  const totalPay = cur.cashAmount + cur.cardAmount + cur.electronicAmount + cur.otherAmount || 1;
  const paymentChannels = [
    { channel: 'cash', label: 'Naqd pul (Kassa / Kuryer)', amount: cur.cashAmount, percentage: Math.round((cur.cashAmount / totalPay) * 100) },
    { channel: 'card', label: 'Bank kartasi (Humo / Uzcard)', amount: cur.cardAmount, percentage: Math.round((cur.cardAmount / totalPay) * 100) },
    { channel: 'electronic', label: 'Elektron to‘lov (Click / Payme)', amount: cur.electronicAmount, percentage: Math.round((cur.electronicAmount / totalPay) * 100) },
    { channel: 'other', label: 'Boshqa usullar', amount: cur.otherAmount, percentage: Math.round((cur.otherAmount / totalPay) * 100) },
  ];

  const cancellationRatePercent = (cur.ordersInPeriod.length + cur.offlineInPeriod.length) > 0
    ? Number(((cur.cancelledOrders / (cur.ordersInPeriod.length + cur.offlineInPeriod.length)) * 100).toFixed(1))
    : 0;

  // Expenses & Cash Flow
  const allExpenses = db.getExpenses ? db.getExpenses() : [];
  const expensesInPeriod = allExpenses.filter((e) => {
    const time = new Date(e.date + 'T' + (e.time || '12:00:00')).getTime();
    return time >= fromTime && time <= toTime;
  });

  let businessExpenses = 0;
  let personalExpenses = 0;
  const expenseBreakdown: Record<string, number> = {};

  expensesInPeriod.forEach((e) => {
    const cat = (e.category || '').toLowerCase();
    const isPersonal =
      cat.includes('oila') || cat.includes('shaxsiy') || cat.includes('oilaviy') || cat.includes('uy');
    const amt = Number(e.amount) || 0;
    if (isPersonal) {
      personalExpenses += amt;
    } else {
      businessExpenses += amt;
    }
    const catName = e.category || 'Boshqa xarajat';
    expenseBreakdown[catName] = (expenseBreakdown[catName] || 0) + amt;
  });

  const totalExpenses = businessExpenses + personalExpenses;
  const grossProfit = Math.max(0, cur.grossRevenue - cur.totalCogs);
  const netProfitWithExpenses = Math.max(0, grossProfit - businessExpenses);
  const cashFlow = cur.grossRevenue - cur.totalCogs - totalExpenses;

  // Branch comparison
  const branchMap = new Map<string, { name: string; revenue: number; orders: number }>();
  cur.ordersInPeriod.forEach((o) => {
    if (!cur.validOrderIds.has(o.id)) return;
    const bName = (o as any).branch || (o as any).branch_name || (o as any).branchName || 'Bosh do‘kon';
    const ex = branchMap.get(bName) || { name: bName, revenue: 0, orders: 0 };
    ex.revenue += Math.max(0, (o.total || 0) - (o.refunded_amount || 0));
    ex.orders += 1;
    branchMap.set(bName, ex);
  });
  cur.offlineInPeriod.forEach((s) => {
    const net = Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
    if (net <= 0) return;
    const bName = s.branch || 'Bosh do‘kon';
    const ex = branchMap.get(bName) || { name: bName, revenue: 0, orders: 0 };
    ex.revenue += net;
    ex.orders += 1;
    branchMap.set(bName, ex);
  });

  const branchComparison = Array.from(branchMap.values()).map((b) => ({
    ...b,
    sharePercent: cur.grossRevenue > 0 ? Number(((b.revenue / cur.grossRevenue) * 100).toFixed(1)) : 0,
  })).sort((a, b) => b.revenue - a.revenue);

  return {
    period,
    periodLabel: bounds.label,
    previousPeriodLabel: bounds.previousLabel,
    dateFrom: bounds.currentFrom.toISOString(),
    dateTo: bounds.currentTo.toISOString(),
    kpis: {
      grossRevenue: cur.grossRevenue,
      productRevenue: cur.productRevenue,
      deliveryRevenue: cur.deliveryRevenue,
      discountsTotal: cur.discountsTotal,
      netRevenue: Math.max(0, cur.grossRevenue - cur.discountsTotal),
      totalCogs: cur.totalCogs,
      grossProfit,
      businessExpenses,
      personalExpenses,
      totalExpenses,
      netProfit: netProfitWithExpenses > 0 ? netProfitWithExpenses : cur.netProfit,
      cashFlow,
      profitMarginPercent: cur.profitMarginPercent,
      totalOrders: cur.totalOrders,
      deliveredOrders: cur.deliveredOrders,
      pendingOrders: cur.pendingOrders,
      cancelledOrders: cur.cancelledOrders,
      cancellationRatePercent,
      averageCheck: cur.averageCheck,
      averageProfitPerOrder: cur.totalOrders > 0 ? Math.round(cur.netProfit / cur.totalOrders) : 0,
      totalCustomers: allCustomers.length,
      newCustomersCount,
      activeCustomersCount,
      repeatCustomersCount,
      repeatPurchaseRatePercent,
      botVisitsCount,
      appOpenCount,
      searchQueriesCount,
      orderConversionRatePercent,

      grossRevenueChangePercent: revTrend.percent,
      grossRevenueTrend: revTrend.trend,
      netProfitChangePercent: profTrend.percent,
      netProfitTrend: profTrend.trend,
      totalOrdersChangePercent: ordTrend.percent,
      totalOrdersTrend: ordTrend.trend,
      averageCheckChangePercent: aovTrend.percent,
      averageCheckTrend: aovTrend.trend,
    },
    financials: {
      grossRevenue: cur.grossRevenue,
      totalCogs: cur.totalCogs,
      grossProfit,
      businessExpenses,
      personalExpenses,
      totalExpenses,
      netProfit: netProfitWithExpenses > 0 ? netProfitWithExpenses : cur.netProfit,
      cashFlow,
      profitMarginPercent: cur.profitMarginPercent,
      expenseBreakdown,
    },
    branchComparison,
    inventoryHealth: {
      totalStockItems,
      totalInventoryValueRetail,
      totalInventoryValueCost,
      potentialStockProfit,
      outOfStockCount,
      lowStockCount,
    },
    paymentBreakdown: {
      cash: cur.cashAmount,
      card: cur.cardAmount,
      electronic: cur.electronicAmount,
      other: cur.otherAmount,
    },
    topSellingProducts: topSelling,
    bottomSellingProducts: bottomSelling,
    topProfitableProducts: topProfitable,
    lowMarginProducts,
    categoryPerformance,
    topCustomers,
    charts: {
      revenueDynamics,
      hourlySales,
      statusBreakdown,
      paymentChannels,
    },
    recentAuditLogs: (allLogs || []).map((l) => ({
      id: l.id,
      adminName: l.admin_name || (l as any).adminName || 'Admin',
      action: l.action,
      details: l.details || '',
      timestamp: l.created_at || (l as any).createdAt || getUtcIsoString(),
    })),
    eventSummary,
  };
}
