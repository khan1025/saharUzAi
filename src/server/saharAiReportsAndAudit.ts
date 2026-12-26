import { db } from '../services/database';
import { financeService } from '../services/financeService';
import { computeComprehensiveAnalytics } from './businessAnalyticsEngine';
import { sanitizeAuditMetadata, redactSensitiveText } from './saharAiPermissions';
import { AiReportRecord, AiReportType, SSoTMeta } from './saharAiTypes';
import { getTashkentDateString } from '../utils/tashkentDate';

export interface SystemAnomalyItem {
  id: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  category: 'STOCK' | 'FINANCE_CONSISTENCY' | 'POS_SHIFT' | 'DATA_INTEGRITY' | 'SECURITY';
  title: string;
  details: string;
  affectedCount: number;
}

export interface SystemAuditReport {
  checkedAt: string;
  status: 'HEALTHY' | 'ATTENTION_REQUIRED' | 'CRITICAL';
  ssotCheck: {
    analyticsTodayRevenue: number;
    posReportTodayRevenue: number;
    differenceUzs: number;
    consistent: boolean;
  };
  inventoryChecks: {
    negativeStockProducts: number;
    zeroCostActiveProducts: number;
    duplicateBarcodesCount: number;
    expiredBatchesWithQty: number;
  };
  posShiftChecks: {
    openShiftsCount: number;
    staleOpenShiftsOver24h: number;
    shiftsWithVarianceCount: number;
  };
  securityChecks: {
    recentAiErrorsCount: number;
    blockedInjectionCount: number;
    recentHighRiskEvents: Array<{
      id: string;
      action: string;
      actor: string;
      details: string;
      timestamp: string;
    }>;
  };
  anomalies: SystemAnomalyItem[];
}

export function runSystemIntelligenceAudit(): SystemAuditReport {
  const checkedAt = new Date().toISOString();
  const today = getTashkentDateString();

  // 1. SSoT Consistency Check (Analytics Engine vs POS Dashboard Report)
  const analyticsToday = computeComprehensiveAnalytics('today');
  const posToday = db.getPosDashboardReport({ date: today });
  const analyticsTodayRevenue = Math.round(analyticsToday.kpis.grossRevenue || 0);
  const posReportTodayRevenue = Math.round(posToday.totals.realizedRevenue || 0);
  const differenceUzs = Math.abs(analyticsTodayRevenue - posReportTodayRevenue);
  // Allow tiny rounding variance (< 100 UZS), otherwise flag inconsistency if both active
  const consistent = differenceUzs <= 100 || (analyticsToday.kpis.totalOrders === 0 && posToday.totals.totalTransactions === 0);

  // 2. Inventory Integrity Checks
  const products = db.getProducts();
  const negativeStock = products.filter((p) => (p.stock_quantity ?? p.stockQuantity ?? 0) < 0);
  const zeroCostActive = products.filter(
    (p) => (p.is_active !== false && !p.is_deleted) && (!p.cost_price || p.cost_price <= 0)
  );

  const barcodeCounts = new Map<string, number>();
  for (const p of products) {
    const bc = (p.barcode || '').trim();
    if (bc) barcodeCounts.set(bc, (barcodeCounts.get(bc) || 0) + 1);
  }
  const duplicateBarcodes = Array.from(barcodeCounts.values()).filter((c) => c > 1).length;

  const batches = db.getProductBatches();
  const expiredBatchesWithQty = batches.filter(
    (b) => (b.remainingQuantity || 0) > 0 && b.expiryDate && b.expiryDate < today && b.status !== 'EXPIRED'
  );

  // 3. POS Shift Checks
  const shifts = db.getPosShifts();
  const openShifts = shifts.filter((s) => s.status === 'OPEN');
  const nowMs = Date.now();
  const staleShifts = openShifts.filter((s) => nowMs - new Date(s.opened_at).getTime() > 24 * 3600 * 1000);
  const varianceShifts = shifts.filter(
    (s) => s.status === 'CLOSED' && Math.abs((s.actual_cash ?? s.expected_cash) - s.expected_cash) > 10000
  );

  // 4. Security & AI Usage Error Checks (Strict secret redaction!)
  const usageLogs = db.getAiUsageLogs(200);
  const recentAiErrorsCount = usageLogs.filter((u) => !u.success).length;
  const aiAuditLogs = db.getAiAuditLogs(100);
  const blockedInjectionCount = aiAuditLogs.filter((l) => l.eventType === 'SECURITY_BLOCKED').length;

  const sysAuditLogs = db.getAuditLogs(20);
  const recentHighRiskEvents = sysAuditLogs.slice(0, 8).map((l) => ({
    id: l.id,
    action: l.action,
    actor: l.admin_name || l.admin_id,
    details: redactSensitiveText(String(l.details || '')),
    timestamp: l.timestamp,
  }));

  // Build Anomalies List
  const anomalies: SystemAnomalyItem[] = [];

  if (!consistent) {
    anomalies.push({
      id: 'anom-ssot-diff',
      severity: 'WARNING',
      category: 'FINANCE_CONSISTENCY',
      title: 'Analytics va POS bugungi tushumida tafovut',
      details: `Analytics: ${analyticsTodayRevenue.toLocaleString()} so‘m, POS: ${posReportTodayRevenue.toLocaleString()} so‘m (farq: ${differenceUzs.toLocaleString()} so‘m — yetkazilmagan to‘lanmagan buyurtmalar sababli bo‘lishi mumkin).`,
      affectedCount: 1,
    });
  }

  if (negativeStock.length > 0) {
    anomalies.push({
      id: 'anom-neg-stock',
      severity: 'CRITICAL',
      category: 'STOCK',
      title: 'Manfiy ombor qoldig‘i aniqlandi',
      details: `${negativeStock.length} ta mahsulotda zaxira 0 dan past: ${negativeStock.slice(0, 3).map((p) => p.name_uz).join(', ')}`,
      affectedCount: negativeStock.length,
    });
  }

  if (expiredBatchesWithQty.length > 0) {
    anomalies.push({
      id: 'anom-expired-batches',
      severity: 'WARNING',
      category: 'STOCK',
      title: 'Muddati o‘tgan partiyalarda qoldiq mavjud',
      details: `${expiredBatchesWithQty.length} ta partiyaning yaroqlilik muddati o‘tgan, hisobdan chiqarish (Write-off) tekshirilishi kerak.`,
      affectedCount: expiredBatchesWithQty.length,
    });
  }

  if (duplicateBarcodes > 0) {
    anomalies.push({
      id: 'anom-dup-barcode',
      severity: 'WARNING',
      category: 'DATA_INTEGRITY',
      title: 'Takrorlangan shtrix-kodlar topildi',
      details: `${duplicateBarcodes} ta shtrix-kod bir nechta mahsulot kartochkasida takrorlangan.`,
      affectedCount: duplicateBarcodes,
    });
  }

  if (staleShifts.length > 0) {
    anomalies.push({
      id: 'anom-stale-shift',
      severity: 'WARNING',
      category: 'POS_SHIFT',
      title: '24 soatdan ortiq yopilmagan kassa smenasi',
      details: `${staleShifts.length} ta ochiq smena 1 sutkadan ko‘p vaqtdan beri yopilmagan.`,
      affectedCount: staleShifts.length,
    });
  }

  if (varianceShifts.length > 0) {
    anomalies.push({
      id: 'anom-cash-variance',
      severity: 'WARNING',
      category: 'POS_SHIFT',
      title: 'Yopilgan smenalarda kassa farqi',
      details: `${varianceShifts.length} ta smenada kutilgan va haqiqiy naqd o‘rtasida 10 000 so‘mdan ortiq farq qayd etilgan.`,
      affectedCount: varianceShifts.length,
    });
  }

  if (zeroCostActive.length > 0) {
    anomalies.push({
      id: 'anom-zero-cost',
      severity: 'INFO',
      category: 'FINANCE_CONSISTENCY',
      title: 'Tannarxi (cost_price) kiritilmagan faol mahsulotlar',
      details: `${zeroCostActive.length} ta faol mahsulotda tannarx 0 ko‘rsatilgan — bu foyda marjasi aniqligiga ta’sir qiladi.`,
      affectedCount: zeroCostActive.length,
    });
  }

  if (blockedInjectionCount > 0) {
    anomalies.push({
      id: 'anom-sec-blocked',
      severity: 'WARNING',
      category: 'SECURITY',
      title: 'Bloklangan xavfsizlik / injection urinishlari',
      details: `Oxirgi audit davrida ${blockedInjectionCount} ta shubhali so‘rov avtomatik to‘xtatildi.`,
      affectedCount: blockedInjectionCount,
    });
  }

  const hasCritical = anomalies.some((a) => a.severity === 'CRITICAL');
  const hasWarning = anomalies.some((a) => a.severity === 'WARNING');

  return {
    checkedAt,
    status: hasCritical ? 'CRITICAL' : hasWarning ? 'ATTENTION_REQUIRED' : 'HEALTHY',
    ssotCheck: {
      analyticsTodayRevenue,
      posReportTodayRevenue,
      differenceUzs,
      consistent,
    },
    inventoryChecks: {
      negativeStockProducts: negativeStock.length,
      zeroCostActiveProducts: zeroCostActive.length,
      duplicateBarcodesCount: duplicateBarcodes,
      expiredBatchesWithQty: expiredBatchesWithQty.length,
    },
    posShiftChecks: {
      openShiftsCount: openShifts.length,
      staleOpenShiftsOver24h: staleShifts.length,
      shiftsWithVarianceCount: varianceShifts.length,
    },
    securityChecks: {
      recentAiErrorsCount,
      blockedInjectionCount,
      recentHighRiskEvents: sanitizeAuditMetadata(recentHighRiskEvents),
    },
    anomalies,
  };
}

export function generateAndSaveBusinessReport(params: {
  reportType: AiReportType;
  period?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
}): AiReportRecord {
  const reportType = params.reportType || 'KUNLIK';
  const period =
    params.period ||
    (reportType === 'KUNLIK' ? 'today' : reportType === 'HAFTALIK' ? '7d' : reportType === 'OYLIK' ? 'this_month' : '30d');
  const now = new Date().toISOString();

  let title = `SAHAR.UZ Biznes Hisoboti (${reportType})`;
  let source = 'businessAnalyticsEngine';
  let methodology = 'Asia/Tashkent (+05:00) yagona savdo va operatsion bazasi asosida';
  let kpis: AiReportRecord['kpis'] = [];
  let columns: string[] = [];
  let rows: Array<Array<string | number>> = [];
  let summaryMarkdown = '';

  if (reportType === 'KUNLIK' || reportType === 'HAFTALIK' || reportType === 'OYLIK') {
    const rep = computeComprehensiveAnalytics(period);
    title =
      reportType === 'KUNLIK'
        ? `Kunlik Savdo Hisoboti (${rep.periodLabel})`
        : reportType === 'HAFTALIK'
          ? `Haftalik Savdo Hisoboti (${rep.periodLabel})`
          : `Oylik Savdo Hisoboti (${rep.periodLabel})`;
    kpis = [
      { label: 'Jami tushum', value: `${rep.kpis.grossRevenue.toLocaleString()} so‘m` },
      { label: 'Sof foyda', value: `${rep.kpis.netProfit.toLocaleString()} so‘m`, hint: `${rep.kpis.profitMarginPercent}% marja` },
      { label: 'Buyurtma va cheklar', value: rep.kpis.totalOrders },
      { label: 'O‘rtacha chek', value: `${rep.kpis.averageCheck.toLocaleString()} so‘m` },
    ];
    columns = ['Sana', 'Savdolar soni', 'Tushum (so‘m)', 'Tannarx (so‘m)', 'Foyda (so‘m)', 'Marja %'];
    rows = (rep.charts.revenueDynamics || []).map((d) => [
      d.date,
      d.orders,
      Math.round(d.revenue),
      Math.round(d.cost),
      Math.round(d.profit),
      `${d.marginPercent}%`,
    ]);
    summaryMarkdown = `### ${title}\n- **Jami tushum:** ${rep.kpis.grossRevenue.toLocaleString()} so‘m\n- **Sof foyda:** ${rep.kpis.netProfit.toLocaleString()} so‘m (${rep.kpis.profitMarginPercent}%)\n- **Buyurtmalar:** ${rep.kpis.totalOrders} ta (O‘rtacha chek: ${rep.kpis.averageCheck.toLocaleString()} so‘m)`;
  } else if (reportType === 'SOF_FOYDA') {
    const fin = financeService.getFinanceSummary(period === 'today' ? 'this_month' : period);
    source = 'financeService';
    methodology = 'Yalpi tushum - COGS - Biznes OPEX (shaxsiy/oilaviy xarajatlar alohida ajratilgan)';
    title = `Moliya va Sof Foyda Hisoboti (${fin.periodLabel})`;
    kpis = [
      { label: 'Tushum', value: `${fin.kpis.revenue.toLocaleString()} so‘m` },
      { label: 'Tannarx (COGS)', value: `${fin.kpis.cogs.toLocaleString()} so‘m` },
      { label: 'Biznes OPEX', value: `${fin.kpis.businessExpenses.toLocaleString()} so‘m` },
      { label: 'Sof biznes foydasi', value: `${fin.kpis.netBusinessProfit.toLocaleString()} so‘m`, hint: `${fin.kpis.netProfitMarginPercent}%` },
    ];
    columns = ['Xarajat Kategoriyasi', 'Turi', 'Amallar soni', 'Jami summa (so‘m)', 'Ulush %'];
    rows = [...fin.categoryBreakdown, ...fin.familyBreakdown].map((c) => [
      c.name,
      c.type,
      c.count,
      Math.round(c.totalAmount),
      `${c.percentageOfTotal}%`,
    ]);
    summaryMarkdown = `### ${title}\n- **Tushum:** ${fin.kpis.revenue.toLocaleString()} so‘m | **COGS:** ${fin.kpis.cogs.toLocaleString()} so‘m\n- **Yalpi foyda:** ${fin.kpis.grossProfit.toLocaleString()} so‘m | **Biznes xarajatlari:** ${fin.kpis.businessExpenses.toLocaleString()} so‘m\n- **Sof biznes foydasi:** **${fin.kpis.netBusinessProfit.toLocaleString()} so‘m**`;
  } else if (reportType === 'OMBOR' || reportType === 'MAHSULOTLAR') {
    const rep = computeComprehensiveAnalytics(period);
    const prods = db.getProducts().filter((p) => !p.is_deleted);
    title = reportType === 'OMBOR' ? 'Ombor Zaxiralari va Qiymati Hisoboti' : 'Mahsulotlar Sotuv va Marja Hisoboti';
    kpis = [
      { label: 'Jami ombor birligi', value: rep.inventoryHealth.totalStockItems },
      { label: 'Tannarx qiymati', value: `${rep.inventoryHealth.totalInventoryValueCost.toLocaleString()} so‘m` },
      { label: 'Sotuv qiymati', value: `${rep.inventoryHealth.totalInventoryValueRetail.toLocaleString()} so‘m` },
      { label: 'Kam/tugagan tovarlar', value: rep.inventoryHealth.lowStockCount + rep.inventoryHealth.outOfStockCount },
    ];
    if (reportType === 'OMBOR') {
      columns = ['Mahsulot', 'Shtrix-kod', 'Qoldiq', 'Birlik', 'Tannarx', 'Sotuv narxi', 'Holati'];
      rows = prods.slice(0, 100).map((p) => {
        const qty = p.stock_quantity ?? p.stockQuantity ?? 0;
        return [
          p.name_uz || (p as any).name || p.id,
          p.barcode || '-',
          qty,
          p.unit || 'dona',
          p.cost_price || 0,
          p.price || 0,
          qty <= 0 ? 'TUGAGAN' : qty <= 5 ? 'KAM QOLGAN' : 'YETARLI',
        ];
      });
    } else {
      columns = ['Mahsulot', 'Kategoriya', 'Sotilgan soni', 'Tushum (so‘m)', 'Foyda (so‘m)', 'Marja %', 'Qoldiq'];
      rows = rep.topSellingProducts.map((p) => [
        p.name,
        p.category,
        p.unitsSold,
        Math.round(p.revenue),
        Math.round(p.profit),
        `${p.marginPercent}%`,
        p.currentStock,
      ]);
    }
    summaryMarkdown = `### ${title}\n- **Jami faol mahsulotlar:** ${prods.length} ta\n- **Ombor tannarx qiymati:** ${rep.inventoryHealth.totalInventoryValueCost.toLocaleString()} so‘m\n- **Kutilayotgan potensial foyda:** ${rep.inventoryHealth.potentialStockProfit.toLocaleString()} so‘m`;
  } else if (reportType === 'KASSIRLAR') {
    const shifts = db.getPosShifts();
    source = 'pos_shifts & cash_register';
    title = 'Kassa Smenalari va Kassirlar Hisoboti';
    const closed = shifts.filter((s) => s.status === 'CLOSED');
    const totalSales = shifts.reduce((acc, s) => acc + (s.total_sales || 0), 0);
    kpis = [
      { label: 'Jami smenalar', value: shifts.length },
      { label: 'Ochiq smenalar', value: shifts.filter((s) => s.status === 'OPEN').length },
      { label: 'Yopilgan smenalar', value: closed.length },
      { label: 'Smenalar jami savdosi', value: `${totalSales.toLocaleString()} so‘m` },
    ];
    columns = ['Smena #', 'Sana', 'Kassir', 'Kassa', 'Holati', 'Savdo (so‘m)', 'Kutilgan naqd', 'Haqiqiy naqd', 'Farq'];
    rows = shifts.slice(0, 60).map((s) => [
      s.shift_number,
      s.business_date,
      s.cashier_name,
      s.register_id || s.branch,
      s.status,
      Math.round(s.total_sales || 0),
      Math.round(s.expected_cash || 0),
      s.actual_cash !== undefined ? Math.round(s.actual_cash) : '-',
      s.actual_cash !== undefined ? Math.round(s.actual_cash - (s.expected_cash || 0)) : 0,
    ]);
    summaryMarkdown = `### ${title}\n- **Jami smenalar:** ${shifts.length} ta | **Jami POS savdo:** ${totalSales.toLocaleString()} so‘m`;
  } else if (reportType === 'YETKAZIB_BERUVCHILAR') {
    const sups = db.getSuppliers();
    const pos = db.getPurchaseOrders();
    source = 'suppliers & inbound_receipts';
    title = 'Yetkazib Beruvchilar va Qarzlar Hisoboti';
    const totalDebt = sups.reduce((sum, s) => sum + (s.current_debt || 0), 0);
    const totalAdvances = sups.reduce((sum, s) => sum + (s.advance_balance || 0), 0);
    kpis = [
      { label: 'Faol hamkorlar', value: sups.length },
      { label: 'Jami kreditor qarzi', value: `${totalDebt.toLocaleString()} so‘m` },
      { label: 'Jami avans balansi', value: `${totalAdvances.toLocaleString()} so‘m` },
      { label: 'Xarid buyurtmalari (PO)', value: pos.length },
    ];
    columns = ['Ta’minotchi', 'Kategoriya', 'Telefon', 'Joriy qarz (so‘m)', 'Avans (so‘m)', 'Jami xaridlar', 'Holati'];
    rows = sups.map((s) => [
      s.name,
      s.category || '-',
      s.phone || '-',
      Math.round(s.current_debt || 0),
      Math.round(s.advance_balance || 0),
      Math.round(s.total_purchases || 0),
      s.status || 'ACTIVE',
    ]);
    summaryMarkdown = `### ${title}\n- **Jami hamkorlar:** ${sups.length} ta\n- **Jami qarz:** ${totalDebt.toLocaleString()} so‘m | **Avans:** ${totalAdvances.toLocaleString()} so‘m`;
  } else if (reportType === 'MIJOZLAR' || reportType === 'CASHBACK') {
    const customers = db.getCustomers();
    const totalCb = customers.reduce((s, c) => s + (c.loyaltyPoints || (c as any).cashback_balance || 0), 0);
    source = 'customers & loyalty_ledger';
    title = reportType === 'CASHBACK' ? 'Keshbek va Sodiqlik Hisoboti' : 'Mijozlar Bazasi Hisoboti';
    kpis = [
      { label: 'Jami mijozlar', value: customers.length },
      { label: 'Faol keshbek balansi', value: `${totalCb.toLocaleString()} so‘m` },
      { label: 'Telegram bog‘langan', value: customers.filter((c) => c.telegramId || (c as any).telegram_id).length },
    ];
    columns = ['Mijoz', 'Telefon', 'Buyurtmalar', 'Jami xarid (so‘m)', 'Keshbek balansi (so‘m)'];
    rows = customers
      .slice()
      .sort((a, b) => (b.totalSpent ?? (b as any).total_spent ?? 0) - (a.totalSpent ?? (a as any).total_spent ?? 0))
      .slice(0, 80)
      .map((c) => [
        c.name || 'Mijoz',
        c.phone || '-',
        c.orderCount ?? (c as any).orders_count ?? 0,
        Math.round(c.totalSpent ?? (c as any).total_spent ?? 0),
        Math.round(c.loyaltyPoints || (c as any).cashback_balance || 0),
      ]);
    summaryMarkdown = `### ${title}\n- **Ro‘yxatdan o‘tgan mijozlar:** ${customers.length} ta\n- **Mijozlar hisobidagi jami keshbek:** ${totalCb.toLocaleString()} so‘m`;
  } else {
    const audit = runSystemIntelligenceAudit();
    source = 'system_audit_engine';
    title = 'Tizim Sog‘lig‘i va Ma’lumotlar Audit Hisoboti';
    kpis = [
      { label: 'Holat', value: audit.status },
      { label: 'SSoT Farq', value: `${audit.ssotCheck.differenceUzs.toLocaleString()} so‘m` },
      { label: 'Anomaliyalar', value: audit.anomalies.length },
      { label: 'Bloklangan injection', value: audit.securityChecks.blockedInjectionCount },
    ];
    columns = ['Daraja', 'Kategoriya', 'Sarlavha', 'Tafsilotlar', 'Soni'];
    rows = audit.anomalies.map((a) => [a.severity, a.category, a.title, a.details, a.affectedCount]);
    summaryMarkdown = `### ${title}\n- **Umumiy holat:** ${audit.status}\n- **Topilgan anomaliyalar:** ${audit.anomalies.length} ta`;
  }

  const meta: SSoTMeta = {
    period,
    calculatedAt: now,
    source,
    methodology,
    completeness: rows.length > 0 ? 'COMPLETE' : 'PARTIAL',
  };

  const reportRecord: AiReportRecord = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    reportType,
    title,
    period,
    generatedById: params.actorId,
    generatedByName: params.actorName,
    generatedByRole: params.actorRole,
    meta,
    kpis,
    columns,
    rows,
    summaryMarkdown,
    createdAt: now,
  };

  db.insertAiReport(reportRecord);
  db.insertAiAuditLog({
    eventType: 'REPORT_GENERATED',
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    details: `Hisobot yaratildi: ${title} (${reportRecord.id})`,
    metadata: { reportId: reportRecord.id, reportType, period, rowsCount: rows.length },
  });

  return reportRecord;
}

export function formatReportExport(
  report: AiReportRecord,
  format: 'json' | 'csv' | 'xlsx' | 'html'
): { content: string; contentType: string; filename: string } {
  const safeSlug = report.reportType.toLowerCase();

  if (format === 'json') {
    return {
      content: JSON.stringify(report, null, 2),
      contentType: 'application/json; charset=utf-8',
      filename: `sahar-report-${safeSlug}-${report.id}.json`,
    };
  }

  if (format === 'xlsx') {
    // SpreadsheetML (.xls) opens cleanly in Microsoft Excel & LibreOffice with UTF-8 Cyrillic/Uzbek support
    const escXml = (v: any) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const headerRow = `<Row>${report.columns.map((c) => `<Cell><Data ss:Type="String">${escXml(c)}</Data></Cell>`).join('')}</Row>`;
    const bodyRows = report.rows
      .map(
        (r) =>
          `<Row>${r
            .map((cell) => {
              const isNum = typeof cell === 'number' && !isNaN(cell);
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escXml(cell)}</Data></Cell>`;
            })
            .join('')}</Row>`
      )
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="SAHAR_AI_Report">
  <Table>
   <Row><Cell><Data ss:Type="String">${escXml(report.title)}</Data></Cell></Row>
   <Row><Cell><Data ss:Type="String">Davr: ${escXml(report.period)} | Yaratilgan: ${escXml(report.createdAt)}</Data></Cell></Row>
   <Row/>
   ${headerRow}
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`;
    return {
      content: xml,
      contentType: 'application/vnd.ms-excel; charset=utf-8',
      filename: `sahar-report-${safeSlug}-${report.id}.xls`,
    };
  }

  if (format === 'html') {
    const escHtml = (v: any) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const html = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8" />
<title>${escHtml(report.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; margin: 28px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .meta { font-size: 12px; color: #52525b; margin-bottom: 18px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin-bottom: 20px; }
  .kpi { border: 1px solid #e4e4e7; border-radius: 10px; padding: 10px 12px; }
  .kpi-label { font-size: 11px; color: #71717a; }
  .kpi-val { font-size: 16px; font-weight: 700; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #e4e4e7; padding: 7px 10px; text-align: left; }
  th { background: #f4f4f5; font-weight: 700; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <h1>${escHtml(report.title)}</h1>
  <div class="meta">Manba: ${escHtml(report.meta.source)} • Davr: ${escHtml(report.period)} • Sana: ${escHtml(report.createdAt)}</div>
  <div class="kpis">
    ${report.kpis.map((k) => `<div class="kpi"><div class="kpi-label">${escHtml(k.label)}</div><div class="kpi-val">${escHtml(k.value)}</div></div>`).join('')}
  </div>
  <table>
    <thead><tr>${report.columns.map((c) => `<th>${escHtml(c)}</th>`).join('')}</tr></thead>
    <tbody>${report.rows.map((r) => `<tr>${r.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>
</body>
</html>`;
    return {
      content: html,
      contentType: 'text/html; charset=utf-8',
      filename: `sahar-report-${safeSlug}-${report.id}.html`,
    };
  }

  // Default CSV with UTF-8 BOM for clean Uzbek/Cyrillic rendering in Excel
  const csvEscape = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    csvEscape(report.title),
    `Davr,${csvEscape(report.period)},Manba,${csvEscape(report.meta.source)},Sana,${csvEscape(report.createdAt)}`,
    '',
    ...report.kpis.map((k) => `${csvEscape(k.label)},${csvEscape(k.value)},${csvEscape(k.hint || '')}`),
    '',
    report.columns.map(csvEscape).join(','),
    ...report.rows.map((r) => r.map(csvEscape).join(',')),
  ];
  return {
    content: '\uFEFF' + lines.join('\n'),
    contentType: 'text/csv; charset=utf-8',
    filename: `sahar-report-${safeSlug}-${report.id}.csv`,
  };
}
