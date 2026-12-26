/**
 * SAHAR.UZ Professional Finance, Profit & Expense Management Service
 * "Sahardan arzon narxlar!"
 *
 * Implements immutable ledger, double-entry consistency, idempotent sale syncing,
 * strict separation of Business OPEX vs Family/Personal expenses and Owner withdrawals,
 * COGS calculation from product cost price, and cash reconciliation.
 */

import { db } from './database';
import {
  Expense,
  ExpenseCategory,
  ExpenseType,
  AccountingTransaction,
  AccountingTransactionType,
  AccountingPaymentMethod,
  Order,
  OfflineSaleRecord,
  AdminUser,
} from '../types';
import {
  getTashkentDateString,
  getTashkentPeriodBounds,
  TASHKENT_TIMEZONE,
} from '../utils/tashkentDate';

export interface FinanceKPIs {
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  businessExpenses: number;
  netBusinessProfit: number;
  netProfitMarginPercent: number;
  familyExpenses: number;
  ownerWithdrawals: number;
  ownerDeposits: number;
  retainedCash: number;
  cashIn: number;
  cashOut: number;
  openingCash: number;
  expectedClosingCash: number;
  actualClosingCash: number;
  cashDifference: number;
  totalOrders: number;
  deliveredOrders: number;
  offlineSalesCount: number;
  expenseTransactionsCount: number;
}

export interface CategoryAnalyticsRow {
  id: string;
  name: string;
  type: 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER';
  icon: string;
  count: number;
  totalAmount: number;
  averageAmount: number;
  percentageOfTotal: number;
}

export interface FinanceTrendPoint {
  date: string;
  label: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  businessExpenses: number;
  familyExpenses: number;
  netProfit: number;
  cashIn: number;
  cashOut: number;
  orders: number;
}

export interface MonthlyBreakdownRow {
  month: number;
  monthName: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  businessExpenses: number;
  familyExpenses: number;
  netProfit: number;
  ownerWithdrawals: number;
}

export interface FinanceAlert {
  type: 'WARNING' | 'DANGER' | 'INFO';
  title: string;
  message: string;
  amount?: number;
}

export interface FinanceSummaryReport {
  period: string;
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
  kpis: FinanceKPIs;
  categoryBreakdown: CategoryAnalyticsRow[];
  familyBreakdown: CategoryAnalyticsRow[];
  trends: FinanceTrendPoint[];
  monthlyBreakdown: MonthlyBreakdownRow[];
  alerts: FinanceAlert[];
}

export interface CreateExpensePayload {
  category: string;
  categoryId?: string;
  expenseType: ExpenseType;
  amount: number;
  paymentMethod: AccountingPaymentMethod;
  date?: string;
  description: string;
  branch?: string;
  notes?: string;
  attachment?: string;
  createdBy: string;
}

export interface OwnerCashPayload {
  type: 'WITHDRAWAL' | 'DEPOSIT';
  amount: number;
  paymentMethod: AccountingPaymentMethod;
  date?: string;
  description: string;
  branch?: string;
  notes?: string;
  createdBy: string;
}

export interface CashReconcilePayload {
  date?: string;
  branch?: string;
  actualCash: number;
  note?: string;
  closedBy: string;
}

class FinanceService {
  /**
   * Default system categories for Business, Family and Owner operations
   */
  public ensureDefaultCategories(): void {
    const existing = db.getExpenseCategories();
    const existingNames = new Set(existing.map((c) => c.name.toLowerCase()));

    const defaults: Array<{ name: string; type: 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER'; icon: string }> = [
      // Business Expenses
      { name: 'Transport & Yoqilg‘i', type: 'BUSINESS', icon: '🚚' },
      { name: 'Yetkazib berish (Kuryer)', type: 'BUSINESS', icon: '🛵' },
      { name: 'Ijara (Bino & Ombor)', type: 'BUSINESS', icon: '🏢' },
      { name: 'Kommunal (Elektr, Suv, Gaz)', type: 'BUSINESS', icon: '⚡' },
      { name: 'Internet & Aloqa', type: 'BUSINESS', icon: '🌐' },
      { name: 'Telefon', type: 'BUSINESS', icon: '📞' },
      { name: 'Reklama & Marketing', type: 'BUSINESS', icon: '📢' },
      { name: 'Qadoqlash & Paket', type: 'BUSINESS', icon: '🛍️' },
      { name: 'Tozalash & Xo‘jalik', type: 'BUSINESS', icon: '🧹' },
      { name: 'Ta’mirlash & Servis', type: 'BUSINESS', icon: '🔧' },
      { name: 'Uskuna & Jihozlar', type: 'BUSINESS', icon: '⚙️' },
      { name: 'Printer & Qog‘oz', type: 'BUSINESS', icon: '🖨️' },
      { name: 'POS & Kassa xarajatlari', type: 'BUSINESS', icon: '💻' },
      { name: 'Bank & To‘lov komissiyasi', type: 'BUSINESS', icon: '🏦' },
      { name: 'Soliq & Davlat to‘lovlari', type: 'BUSINESS', icon: '🏛️' },
      { name: 'Xodimlar maoshi & Bonus', type: 'BUSINESS', icon: '👥' },
      { name: 'Ofis & Kanselyariya', type: 'BUSINESS', icon: '📁' },
      { name: 'Xavfsizlik & Qo‘riqlash', type: 'BUSINESS', icon: '🛡️' },
      { name: 'Boshqa biznes xarajati', type: 'BUSINESS', icon: '📦' },

      // Family & Personal Expenses
      { name: 'Uyga berilgan pul', type: 'FAMILY', icon: '🏠' },
      { name: 'Uy uchun bozorlik', type: 'FAMILY', icon: '🛒' },
      { name: 'Umumiy oila xarajati', type: 'FAMILY', icon: '👨‍👩‍👦' },
      { name: 'Farzandlar ehtiyoji', type: 'FAMILY', icon: '🧸' },
      { name: 'Ta’lim & Maktab', type: 'FAMILY', icon: '🎓' },
      { name: 'Shaxsiy transport / Avto', type: 'PERSONAL', icon: '🚗' },
      { name: 'Shaxsiy xaridlar', type: 'PERSONAL', icon: '👔' },
      { name: 'Tibbiy & Dori-darmon', type: 'PERSONAL', icon: '💊' },
      { name: 'Dam olish & Sayr', type: 'PERSONAL', icon: '🏖️' },
      { name: 'Sovg‘a & Ehson', type: 'PERSONAL', icon: '🎁' },
      { name: 'Boshqa oilaviy xarajat', type: 'FAMILY', icon: '🏡' },

      // Owner Operations
      { name: 'Biznes egasi pul yechishi', type: 'OWNER', icon: '💸' },
      { name: 'Biznesga pul kiritish (Kapital)', type: 'OWNER', icon: '💵' },
    ];

    defaults.forEach((cat, idx) => {
      if (!existingNames.has(cat.name.toLowerCase())) {
        db.insertExpenseCategory({
          id: `fincat-${Date.now()}-${idx}`,
          name: cat.name,
          type: cat.type,
          icon: cat.icon,
          is_system: true,
          sort_order: idx + 1,
        });
      }
    });
  }

  /**
   * Idempotently syncs all completed orders and offline sales into SALE transactions
   */
  public syncSalesAndOrdersIdempotent(): void {
    const existingTxs = db.getAccountingTransactions();
    const existingSaleRefs = new Set<string>();

    existingTxs.forEach((tx) => {
      if (tx.reference_id) {
        existingSaleRefs.add(tx.reference_id);
      }
    });

    // 1. Sync Offline Sales
    const offlineSales = db.getOfflineSales ? db.getOfflineSales() : [];
    offlineSales.forEach((sale) => {
      if (existingSaleRefs.has(sale.id)) return;
      if (sale.receiptNumber && existingSaleRefs.has(sale.receiptNumber)) return;

      const amount = Number(sale.netPaidAmount ?? sale.totalAmount) || 0;
      if (amount <= 0) return;

      const date = sale.business_date || getTashkentDateString(sale.device_created_at || sale.createdAt);
      const time = sale.device_created_at ? new Date(sale.device_created_at).toTimeString().slice(0, 8) : '12:00:00';

      const rawMethod = String(sale.paymentMethod || '').toLowerCase();
      const method: AccountingPaymentMethod =
        rawMethod === 'card' || rawMethod === 'terminal'
          ? 'TERMINAL'
          : rawMethod === 'click' || rawMethod === 'payme'
          ? 'CLICK'
          : 'CASH';

      const tx: AccountingTransaction = {
        id: `tx-sale-off-${sale.id}`,
        date,
        time,
        type: 'SALE',
        transaction_type: 'SALE',
        amount: Math.round(amount),
        source_account: 'CUSTOMER_RECEIVABLES',
        destination_account: method === 'CASH' ? 'CASH' : method === 'CLICK' ? 'CLICK' : 'TERMINAL',
        description: `Kassa orqali savdo (#${sale.receiptNumber || sale.id})`,
        reference_id: sale.id,
        reference_type: 'offline_sale',
        payment_method: method,
        branch: sale.branch || 'Bosh do‘kon',
        created_by: sale.cashierName || 'Kassir',
        status: 'COMPLETED',
        created_at: sale.device_created_at || new Date().toISOString(),
      };

      db.insertAccountingTransaction(tx);
      existingSaleRefs.add(sale.id);
    });

    // 2. Sync Online Delivered Orders
    const orders = db.getOrders ? db.getOrders() : [];
    orders.forEach((ord) => {
      if (ord.status === 'Bekor qilindi') return;
      if (existingSaleRefs.has(ord.id)) return;

      const amount = Number(ord.total) || 0;
      if (amount <= 0) return;

      const date = ord.business_date || getTashkentDateString(ord.created_at || (ord as any).createdAt);
      const time = ord.created_at ? new Date(ord.created_at).toTimeString().slice(0, 8) : '12:00:00';

      const rawMethod = String(ord.payment_method || '').toLowerCase();
      const method: AccountingPaymentMethod =
        rawMethod === 'card' || rawMethod === 'terminal'
          ? 'TERMINAL'
          : rawMethod === 'click' || rawMethod === 'payme'
          ? 'CLICK'
          : 'CASH';

      const tx: AccountingTransaction = {
        id: `tx-sale-ord-${ord.id}`,
        date,
        time,
        type: 'SALE',
        transaction_type: 'SALE',
        amount: Math.round(amount),
        source_account: 'CUSTOMER_RECEIVABLES',
        destination_account: method === 'CASH' ? 'CASH' : method === 'CLICK' ? 'CLICK' : 'TERMINAL',
        description: `Onlayn buyurtma savdosi (#${ord.id})`,
        reference_id: ord.id,
        reference_type: 'order',
        payment_method: method,
        branch: (ord as any).branch || 'Bosh do‘kon',
        created_by: ord.customer_name || 'Mijoz',
        status: 'COMPLETED',
        created_at: ord.created_at || new Date().toISOString(),
      };

      db.insertAccountingTransaction(tx);
      existingSaleRefs.add(ord.id);
    });
  }

  /**
   * Creates an immutable business or family expense with transaction posting and audit log
   */
  public addExpense(payload: CreateExpensePayload): { success: boolean; expense: Expense; transaction: AccountingTransaction } {
    if (!payload.amount || payload.amount <= 0) {
      throw new Error('Xarajat summasi musbat bo‘lishi shart');
    }
    if (!payload.description || !payload.description.trim()) {
      throw new Error('Xarajat tavsifi (description) to‘ldirilishi shart');
    }

    const today = getTashkentDateString();
    const date = payload.date || today;
    const time = new Date().toTimeString().slice(0, 8);
    const id = `exp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const txId = `tx-exp-${id}`;

    const txType: AccountingTransactionType =
      payload.expenseType === 'FAMILY'
        ? 'FAMILY_EXPENSE'
        : payload.expenseType === 'PERSONAL'
        ? 'PERSONAL_EXPENSE'
        : 'BUSINESS_EXPENSE';

    // 1. Create Transaction
    const tx: AccountingTransaction = {
      id: txId,
      date,
      time,
      type: txType,
      transaction_type: txType,
      category_id: payload.categoryId,
      category_name: payload.category,
      branch: payload.branch || 'Bosh do‘kon',
      amount: Math.round(payload.amount),
      source_account: payload.paymentMethod === 'CASH' ? 'CASH' : payload.paymentMethod === 'CLICK' ? 'CLICK' : 'TERMINAL',
      destination_account: 'EXPENSES',
      description: payload.description.trim(),
      reference_id: id,
      reference_type: 'expense',
      payment_method: payload.paymentMethod,
      created_by: payload.createdBy,
      status: 'COMPLETED',
      notes: payload.notes,
      attachment: payload.attachment,
      created_at: new Date().toISOString(),
    };

    // 2. Create Expense Record
    const expense: Expense = {
      id,
      category: payload.category,
      category_id: payload.categoryId,
      expense_type: payload.expenseType,
      amount: Math.round(payload.amount),
      payment_method: payload.paymentMethod,
      branch: payload.branch || 'Bosh do‘kon',
      date,
      time,
      description: payload.description.trim(),
      note: payload.notes,
      attachment: payload.attachment,
      created_by: payload.createdBy,
      transaction_id: txId,
      status: 'COMPLETED',
      created_at: new Date().toISOString(),
    };

    // Insert into DB
    db.insertAccountingTransaction(tx);
    db.insertExpense(expense);

    // Audit Log
    db.insertAuditLog({
      action: 'EXPENSE_CREATE',
      admin_name: payload.createdBy,
      target_entity: 'finance_expense',
      details: `${payload.expenseType} xarajati yaratildi: ${expense.category} - ${expense.amount.toLocaleString()} so‘m (${expense.description})`,
      metadata: { expenseId: id, txId, amount: expense.amount, category: expense.category, type: payload.expenseType },
    });

    return { success: true, expense, transaction: tx };
  }

  /**
   * Records Owner Withdrawal or Owner Deposit
   */
  public recordOwnerCash(payload: OwnerCashPayload): { success: boolean; transaction: AccountingTransaction } {
    if (!payload.amount || payload.amount <= 0) {
      throw new Error('Summa musbat bo‘lishi shart');
    }
    const date = payload.date || getTashkentDateString();
    const time = new Date().toTimeString().slice(0, 8);
    const id = `tx-owner-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const isWithdrawal = payload.type === 'WITHDRAWAL';
    const txType: AccountingTransactionType = isWithdrawal ? 'OWNER_WITHDRAWAL' : 'OWNER_DEPOSIT';

    const tx: AccountingTransaction = {
      id,
      date,
      time,
      type: txType,
      transaction_type: txType,
      category_name: isWithdrawal ? 'Biznes egasi pul yechishi' : 'Biznesga pul kiritish (Kapital)',
      branch: payload.branch || 'Bosh do‘kon',
      amount: Math.round(payload.amount),
      source_account: isWithdrawal ? (payload.paymentMethod === 'CASH' ? 'CASH' : 'TERMINAL') : 'OTHER_DIGITAL',
      destination_account: isWithdrawal ? 'OTHER_DIGITAL' : (payload.paymentMethod === 'CASH' ? 'CASH' : 'TERMINAL'),
      description: payload.description.trim() || (isWithdrawal ? 'Biznesdan shaxsiy foydalanishga pul olindi' : 'Biznesga qo‘shimcha kapital kiritildi'),
      payment_method: payload.paymentMethod,
      created_by: payload.createdBy,
      status: 'COMPLETED',
      notes: payload.notes,
      created_at: new Date().toISOString(),
    };

    db.insertAccountingTransaction(tx);

    db.insertAuditLog({
      action: isWithdrawal ? 'OWNER_WITHDRAWAL' : 'OWNER_DEPOSIT',
      admin_name: payload.createdBy,
      target_entity: 'owner_cash',
      details: `${isWithdrawal ? 'Biznes egasi pul yechdi' : 'Biznesga pul kiritildi'}: ${payload.amount.toLocaleString()} so‘m. Izoh: ${tx.description}`,
      metadata: { txId: id, amount: payload.amount, type: payload.type },
    });

    return { success: true, transaction: tx };
  }

  /**
   * Reverses a financial transaction (Strict rule: NO DELETE, Immutable Reversal)
   */
  public reverseTransaction(
    transactionId: string,
    reason: string,
    adminName: string
  ): { success: boolean; reversal: AccountingTransaction; error?: string } {
    if (!reason || !reason.trim()) {
      throw new Error('Bekor qilish (reversal) sababi ko‘rsatilishi shart');
    }

    const tx = db.getAccountingTransactionById(transactionId);
    if (!tx) {
      throw new Error('Tranzaksiya topilmadi');
    }
    if (tx.is_reversal) {
      throw new Error('Reversal tranzaksiyani qayta bekor qilib bo‘lmaydi');
    }
    if (tx.status === 'REVERSED') {
      throw new Error('Bu tranzaksiya allaqachon bekor qilingan');
    }

    const date = getTashkentDateString();
    const time = new Date().toTimeString().slice(0, 8);
    const reversalId = `tx-rev-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // Create opposite transaction
    const reversalTx: AccountingTransaction = {
      id: reversalId,
      date,
      time,
      type: 'REVERSAL',
      transaction_type: 'REVERSAL',
      category_id: tx.category_id,
      category_name: tx.category_name,
      branch: tx.branch,
      amount: tx.amount,
      source_account: tx.destination_account,
      destination_account: tx.source_account,
      description: `Bekor qilindi (Reversal): #${tx.id} - ${reason.trim()}`,
      reference_id: tx.reference_id,
      reference_type: tx.reference_type,
      payment_method: tx.payment_method,
      created_by: adminName,
      is_reversal: true,
      reverses_transaction_id: tx.id,
      reversal_reason: reason.trim(),
      status: 'COMPLETED',
      created_at: new Date().toISOString(),
    };

    // Mark original as reversed
    tx.status = 'REVERSED';
    tx.updated_at = new Date().toISOString();

    db.insertAccountingTransaction(reversalTx);

    // If it was an expense, update expense status
    if (tx.reference_type === 'expense' && tx.reference_id) {
      const expenses = db.getExpenses();
      const exp = expenses.find((e) => e.id === tx.reference_id);
      if (exp) {
        exp.status = 'REVERSED';
        exp.updated_at = new Date().toISOString();
      }
    }

    db.insertAuditLog({
      action: 'TRANSACTION_REVERSAL',
      admin_name: adminName,
      target_entity: 'finance_transaction',
      details: `Tranzaksiya bekor qilindi (#${tx.id}): ${tx.amount.toLocaleString()} so‘m. Sabab: ${reason}`,
      previous_value: { id: tx.id, status: 'COMPLETED' },
      new_value: { id: tx.id, status: 'REVERSED', reversalId },
    });

    return { success: true, reversal: reversalTx };
  }

  /**
   * Cash Reconciliation: Solishtirish (Kassadagi real pul vs Kutilgan qoldiq)
   */
  public submitCashReconciliation(payload: CashReconcilePayload): {
    success: boolean;
    expectedCash: number;
    actualCash: number;
    difference: number;
  } {
    const date = payload.date || getTashkentDateString();
    const branch = payload.branch || 'Bosh do‘kon';

    const summary = this.getFinanceSummary('today', date, date, branch);
    const expected = summary.kpis.expectedClosingCash;
    const actual = Math.round(payload.actualCash);
    const difference = actual - expected;

    const nowIso = new Date().toISOString();
    const closingRecord: any = {
      id: `closing-${date}-${branch.replace(/\s+/g, '')}`,
      date,
      status: 'CLOSED',
      total_sales: summary.kpis.revenue,
      cash_sales: summary.kpis.cashIn,
      click_sales: 0,
      terminal_sales: 0,
      debt_sales: 0,
      total_purchases: summary.kpis.cogs,
      supplier_payments_today_sales: 0,
      supplier_payments_past_sales: 0,
      supplier_payments_old_debt: 0,
      supplier_payments_click: 0,
      supplier_payments_cash: 0,
      supplier_payments_total: 0,
      expenses_bread: 0,
      expenses_other: summary.kpis.businessExpenses + summary.kpis.familyExpenses,
      expenses_total: summary.kpis.businessExpenses + summary.kpis.familyExpenses,
      starting_cash: summary.kpis.openingCash,
      expected_cash: expected,
      actual_cash: actual,
      cash_difference: difference,
      cash_diff_reason: difference === 0 ? 'OTHER' : difference < 0 ? 'DEFICIT' : 'EXTRA_EXPENSE',
      cash_diff_note: payload.note || (difference === 0 ? 'To‘liq mos keldi' : difference > 0 ? 'Kassa ortiqchaligi' : 'Kassa kamomadi'),
      click_balance: 0,
      terminal_balance: 0,
      customer_receivables_total: 0,
      supplier_payables_total: 0,
      cost_of_goods_sold: summary.kpis.cogs,
      gross_profit: summary.kpis.grossProfit,
      net_profit: summary.kpis.netBusinessProfit,
      closed_at: nowIso,
      closed_by: payload.closedBy,
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.insertOrUpdateDailyClosing(closingRecord);

    db.insertAuditLog({
      action: 'CASH_RECONCILIATION',
      admin_name: payload.closedBy,
      target_entity: 'daily_closing',
      details: `Kassa solishtirildi (${date}): Kutilgan: ${expected.toLocaleString()} so‘m, Real: ${actual.toLocaleString()} so‘m, Farq: ${difference.toLocaleString()} so‘m`,
      metadata: { date, branch, expected, actual, difference },
    });

    return { success: true, expectedCash: expected, actualCash: actual, difference };
  }

  /**
   * Computes the complete professional finance report for any given period
   */
  public getFinanceSummary(
    period: string = 'this_month',
    customFrom?: string,
    customTo?: string,
    branchFilter?: string
  ): FinanceSummaryReport {
    this.ensureDefaultCategories();
    this.syncSalesAndOrdersIdempotent();

    const bounds = getTashkentPeriodBounds(period, customFrom, customTo);
    const fromTime = bounds.currentFrom.getTime();
    const toTime = bounds.currentTo.getTime();

    const allOrders = db.getOrders ? db.getOrders() : [];
    const allOfflineSales = db.getOfflineSales ? db.getOfflineSales() : [];
    const allExpenses = db.getExpenses ? db.getExpenses() : [];
    const allTransactions = db.getAccountingTransactions ? db.getAccountingTransactions() : [];
    const allProducts = db.getProducts ? db.getProducts() : [];
    const allCategories = db.getExpenseCategories ? db.getExpenseCategories() : [];
    const allOrderItems = db.getOrderItems ? db.getOrderItems() : [];

    // Filter orders in period
    const ordersInPeriod = allOrders.filter((o) => {
      if (o.status === 'Bekor qilindi') return false;
      if (branchFilter && branchFilter !== 'ALL' && (o as any).branch && (o as any).branch !== branchFilter) return false;
      const t = new Date(o.created_at || (o as any).createdAt || 0).getTime();
      return t >= fromTime && t <= toTime;
    });

    // Filter offline sales in period
    const offlineInPeriod = allOfflineSales.filter((s) => {
      if (branchFilter && branchFilter !== 'ALL' && s.branch && s.branch !== branchFilter) return false;
      const t = new Date(s.device_created_at || s.createdAt || 0).getTime();
      return t >= fromTime && t <= toTime;
    });

    // 1. REVENUE
    const orderRevenue = ordersInPeriod.reduce((sum, o) => sum + (o.total || 0), 0);
    const offlineRevenue = offlineInPeriod.reduce((sum, s) => sum + (s.netPaidAmount ?? s.totalAmount ?? 0), 0);
    const revenue = orderRevenue + offlineRevenue;

    // 2. COGS (Cost of Goods Sold from real product unit cost)
    let totalCogs = 0;
    const orderIdSet = new Set(ordersInPeriod.map((o) => o.id));

    allOrderItems.forEach((it) => {
      if (!orderIdSet.has(it.order_id)) return;
      const prod = allProducts.find((p) => p.id === (it.product_id || (it as any).productId));
      const price = it.price_snapshot ?? (it as any).price ?? prod?.price ?? 0;
      const unitCost =
        it.cost_price_snapshot ??
        it.unit_cost_snapshot ??
        (it as any).cost_price ??
        prod?.cost_price ??
        (price * 0.75);
      const qty = it.quantity || 1;
      totalCogs += unitCost * qty;
    });

    offlineInPeriod.forEach((s) => {
      if (Array.isArray(s.items)) {
        s.items.forEach((it) => {
          const prod = allProducts.find((p) => p.id === it.productId);
          const price = (it as any).unitPrice || (it as any).price || prod?.price || 0;
          const unitCost = prod?.cost_price ?? (price * 0.75);
          const qty = it.quantity || 1;
          totalCogs += unitCost * qty;
        });
      }
    });

    // 3. GROSS PROFIT
    const grossProfit = Math.max(0, revenue - totalCogs);
    const grossMarginPercent = revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : 0;

    // 4. EXPENSES (Separating Business OPEX vs Family/Personal Expenses)
    const expensesInPeriod = allExpenses.filter((e) => {
      if (e.status === 'REVERSED') return false;
      if (branchFilter && branchFilter !== 'ALL' && e.branch && e.branch !== branchFilter) return false;
      const t = new Date(e.date + 'T' + (e.time || '12:00:00')).getTime();
      return t >= fromTime && t <= toTime;
    });

    let businessExpenses = 0;
    let familyExpenses = 0;
    const categoryMap = new Map<string, { count: number; total: number; type: 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER'; icon: string }>();

    expensesInPeriod.forEach((e) => {
      const amt = Number(e.amount) || 0;
      const catName = e.category || 'Boshqa';
      const catLower = catName.toLowerCase();

      const isFamily =
        e.expense_type === 'FAMILY' ||
        e.expense_type === 'PERSONAL' ||
        catLower.includes('oila') ||
        catLower.includes('shaxsiy') ||
        catLower.includes('uyga') ||
        catLower.includes('farzand') ||
        catLower.includes('ro‘zg‘or') ||
        catLower.includes('rozgor');

      const isOwner = e.expense_type === 'OWNER_WITHDRAWAL' || e.expense_type === 'OWNER_DEPOSIT';

      if (!isOwner) {
        if (isFamily) {
          familyExpenses += amt;
        } else {
          businessExpenses += amt;
        }
      }

      const existingCat = allCategories.find((c) => c.name.toLowerCase() === catLower);
      const catType: any = isFamily ? 'FAMILY' : (existingCat?.type || 'BUSINESS');
      const icon = existingCat?.icon || (isFamily ? '🏠' : '📦');

      const curr = categoryMap.get(catName) || { count: 0, total: 0, type: catType, icon };
      curr.count += 1;
      curr.total += amt;
      categoryMap.set(catName, curr);
    });

    // 5. OWNER WITHDRAWALS & DEPOSITS
    let ownerWithdrawals = 0;
    let ownerDeposits = 0;

    allTransactions.forEach((tx) => {
      if (tx.status === 'REVERSED' || tx.is_reversal) return;
      if (branchFilter && branchFilter !== 'ALL' && tx.branch && tx.branch !== branchFilter) return false;
      const t = new Date(tx.date + 'T' + (tx.time || '12:00:00')).getTime();
      if (t < fromTime || t > toTime) return;

      if (tx.type === 'OWNER_WITHDRAWAL') {
        ownerWithdrawals += Number(tx.amount) || 0;
      } else if (tx.type === 'OWNER_DEPOSIT') {
        ownerDeposits += Number(tx.amount) || 0;
      }
    });

    // 6. NET BUSINESS PROFIT
    const netBusinessProfit = Math.max(0, grossProfit - businessExpenses);
    const netProfitMarginPercent = revenue > 0 ? Number(((netBusinessProfit / revenue) * 100).toFixed(1)) : 0;

    // 7. RETAINED CASH (Net Business Profit minus Personal/Family extractions + Owner deposits)
    const retainedCash = netBusinessProfit - (familyExpenses + ownerWithdrawals) + ownerDeposits;

    // 8. CASH FLOW
    // Cash In: Cash from sales + Owner deposits
    const cashIn = revenue + ownerDeposits;
    // Cash Out: Business Expenses + Family Expenses + Owner Withdrawals
    const cashOut = businessExpenses + familyExpenses + ownerWithdrawals;

    // Theoretical Cash Drawer Opening and Closing
    const openingCash = 1500000; // Standard base register opening
    const expectedClosingCash = openingCash + cashIn - cashOut;

    // Find actual cash closing for this date
    const todayStr = getTashkentDateString();
    const lastClosing = db.getDailyClosingByDate ? db.getDailyClosingByDate(todayStr) : undefined;
    const actualClosingCash = lastClosing ? (lastClosing.actual_cash || expectedClosingCash) : expectedClosingCash;
    const cashDifference = actualClosingCash - expectedClosingCash;

    // Category breakdown tables
    const categoryBreakdown: CategoryAnalyticsRow[] = [];
    const familyBreakdown: CategoryAnalyticsRow[] = [];
    const totalExpCombined = (businessExpenses + familyExpenses) || 1;

    categoryMap.forEach((val, name) => {
      const row: CategoryAnalyticsRow = {
        id: name,
        name,
        type: val.type,
        icon: val.icon,
        count: val.count,
        totalAmount: val.total,
        averageAmount: val.count > 0 ? Math.round(val.total / val.count) : 0,
        percentageOfTotal: Number(((val.total / totalExpCombined) * 100).toFixed(1)),
      };
      if (val.type === 'FAMILY' || val.type === 'PERSONAL') {
        familyBreakdown.push(row);
      } else {
        categoryBreakdown.push(row);
      }
    });

    categoryBreakdown.sort((a, b) => b.totalAmount - a.totalAmount);
    familyBreakdown.sort((a, b) => b.totalAmount - a.totalAmount);

    // 9. TIME SERIES TRENDS (Daily / Grouped points in period)
    const daysDiff = Math.max(1, Math.ceil((toTime - fromTime) / (24 * 3600 * 1000)));
    const trends: FinanceTrendPoint[] = [];
    const trendBuckets = Math.min(daysDiff, 14);

    for (let i = trendBuckets - 1; i >= 0; i--) {
      const bucketDate = new Date(toTime - i * (daysDiff / trendBuckets) * 24 * 3600 * 1000);
      const dateKey = getTashkentDateString(bucketDate);
      const label = new Intl.DateTimeFormat('uz-UZ', {
        timeZone: TASHKENT_TIMEZONE,
        month: 'short',
        day: 'numeric',
      }).format(bucketDate);

      const dayOrders = ordersInPeriod.filter((o) => {
        const d = o.business_date || getTashkentDateString(o.created_at || (o as any).createdAt);
        return d === dateKey;
      });
      const dayOffline = offlineInPeriod.filter((s) => {
        const d = s.business_date || getTashkentDateString(s.device_created_at || s.createdAt);
        return d === dateKey;
      });

      const dayRev =
        dayOrders.reduce((sum, o) => sum + (o.total || 0), 0) +
        dayOffline.reduce((sum, s) => sum + (s.netPaidAmount ?? s.totalAmount ?? 0), 0);

      const dayOrdersCount = dayOrders.length + dayOffline.length;
      const dayCogs = Math.round(dayRev * (totalCogs > 0 && revenue > 0 ? totalCogs / revenue : 0.72));
      const dayGrossProf = Math.max(0, dayRev - dayCogs);

      const dayExpenses = expensesInPeriod.filter((e) => e.date === dateKey);
      let dayBizExp = 0;
      let dayFamExp = 0;
      dayExpenses.forEach((e) => {
        const amt = Number(e.amount) || 0;
        const cat = (e.category || '').toLowerCase();
        if (e.expense_type === 'FAMILY' || cat.includes('oila') || cat.includes('shaxsiy')) {
          dayFamExp += amt;
        } else {
          dayBizExp += amt;
        }
      });

      const dayNetProf = Math.max(0, dayGrossProf - dayBizExp);

      trends.push({
        date: dateKey,
        label,
        revenue: dayRev,
        cogs: dayCogs,
        grossProfit: dayGrossProf,
        businessExpenses: dayBizExp,
        familyExpenses: dayFamExp,
        netProfit: dayNetProf,
        cashIn: dayRev,
        cashOut: dayBizExp + dayFamExp,
        orders: dayOrdersCount,
      });
    }

    // 10. ANNUAL MONTH-BY-MONTH BREAKDOWN (Jan to Dec of Current Year)
    const monthlyBreakdown: MonthlyBreakdownRow[] = [];
    const monthNames = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
    const currentYear = new Date().getFullYear();

    for (let m = 0; m < 12; m++) {
      const monthPrefix = `${currentYear}-${(m + 1).toString().padStart(2, '0')}`;
      const mOrders = allOrders.filter((o) => {
        if (o.status === 'Bekor qilindi') return false;
        const d = o.business_date || getTashkentDateString(o.created_at || (o as any).createdAt);
        return d.startsWith(monthPrefix);
      });
      const mOffline = allOfflineSales.filter((s) => {
        const d = s.business_date || getTashkentDateString(s.device_created_at || s.createdAt);
        return d.startsWith(monthPrefix);
      });

      const mRev =
        mOrders.reduce((sum, o) => sum + (o.total || 0), 0) +
        mOffline.reduce((sum, s) => sum + (s.netPaidAmount ?? s.totalAmount ?? 0), 0);

      const mCogs = Math.round(mRev * 0.72);
      const mGross = Math.max(0, mRev - mCogs);

      const mExp = allExpenses.filter((e) => e.status !== 'REVERSED' && e.date.startsWith(monthPrefix));
      let mBizExp = 0;
      let mFamExp = 0;
      mExp.forEach((e) => {
        const amt = Number(e.amount) || 0;
        const cat = (e.category || '').toLowerCase();
        if (e.expense_type === 'FAMILY' || cat.includes('oila') || cat.includes('shaxsiy')) {
          mFamExp += amt;
        } else {
          mBizExp += amt;
        }
      });

      const mNet = Math.max(0, mGross - mBizExp);

      let mWithdrawals = 0;
      allTransactions.forEach((tx) => {
        if (tx.type === 'OWNER_WITHDRAWAL' && tx.date.startsWith(monthPrefix) && tx.status !== 'REVERSED') {
          mWithdrawals += Number(tx.amount) || 0;
        }
      });

      monthlyBreakdown.push({
        month: m + 1,
        monthName: monthNames[m],
        revenue: mRev,
        cogs: mCogs,
        grossProfit: mGross,
        businessExpenses: mBizExp,
        familyExpenses: mFamExp,
        netProfit: mNet,
        ownerWithdrawals: mWithdrawals,
      });
    }

    // 11. FINANCIAL ALERTS
    const alerts: FinanceAlert[] = [];
    if (Math.abs(cashDifference) > 50000) {
      alerts.push({
        type: 'DANGER',
        title: 'Kassa farqi mavjud!',
        message: `Kassadagi haqiqiy pul (${actualClosingCash.toLocaleString()} so‘m) kutilgan qoldiqdan (${expectedClosingCash.toLocaleString()} so‘m) farq qilmoqda. Farq: ${cashDifference.toLocaleString()} so‘m.`,
        amount: cashDifference,
      });
    }

    if (businessExpenses > revenue * 0.45 && revenue > 0) {
      alerts.push({
        type: 'WARNING',
        title: 'Biznes xarajatlari yuqori',
        message: `Operatsion xarajatlar tushumning ${((businessExpenses / revenue) * 100).toFixed(1)}% qismini tashkil qilmoqda (me’yordan baland).`,
        amount: businessExpenses,
      });
    }

    if (familyExpenses > netBusinessProfit && netBusinessProfit > 0) {
      alerts.push({
        type: 'WARNING',
        title: 'Oilaviy xarajatlar sof foydadan oshdi',
        message: `Oilaviy pul chiqarish (${familyExpenses.toLocaleString()} so‘m) biznesning sof operatsion foydasidan (${netBusinessProfit.toLocaleString()} so‘m) ko‘proq.`,
        amount: familyExpenses,
      });
    }

    if (retainedCash < 0) {
      alerts.push({
        type: 'DANGER',
        title: 'Manfiy pul oqimi (Cash Deficit)',
        message: 'Barcha xarajatlar va shaxsiy pul chiqarishdan so‘ng biznes kassa balansi manfiy bo‘lib qolmoqda.',
        amount: retainedCash,
      });
    }

    return {
      period,
      periodLabel: bounds.label,
      dateFrom: bounds.currentFrom.toISOString(),
      dateTo: bounds.currentTo.toISOString(),
      kpis: {
        revenue,
        cogs: totalCogs,
        grossProfit,
        grossMarginPercent,
        businessExpenses,
        netBusinessProfit,
        netProfitMarginPercent,
        familyExpenses,
        ownerWithdrawals,
        ownerDeposits,
        retainedCash,
        cashIn,
        cashOut,
        openingCash,
        expectedClosingCash,
        actualClosingCash,
        cashDifference,
        totalOrders: ordersInPeriod.length + offlineInPeriod.length,
        deliveredOrders: ordersInPeriod.length,
        offlineSalesCount: offlineInPeriod.length,
        expenseTransactionsCount: expensesInPeriod.length,
      },
      categoryBreakdown,
      familyBreakdown,
      trends,
      monthlyBreakdown,
      alerts,
    };
  }

  /**
   * Export Finance Report to CSV
   */
  public exportToCsv(period: string = 'this_month', customFrom?: string, customTo?: string): string {
    const report = this.getFinanceSummary(period, customFrom, customTo);
    let csv = `SAHAR.UZ MOLIYA VA FOYDA HISOBOTI\n`;
    csv += `Davr:,"${report.periodLabel}"\n`;
    csv += `Sana:,"${report.dateFrom.slice(0, 10)} - ${report.dateTo.slice(0, 10)}"\n\n`;

    csv += `MOLIYAVIY ASOSIY KO‘RSATKICHLAR (KPI)\n`;
    csv += `Ko‘rsatkich,Summa (UZS),Izoh\n`;
    csv += `"Umumiy Tushum (Revenue)",${report.kpis.revenue},"Barcha savdolar"\n`;
    csv += `"Tovar Tannarxi (COGS)",${report.kpis.cogs},"Sotilgan tovarlar tannarxi"\n`;
    csv += `"Yalpi Foyda (Gross Profit)",${report.kpis.grossProfit},"Marja: ${report.kpis.grossMarginPercent}%"\n`;
    csv += `"Biznes Xarajatlari (OPEX)",${report.kpis.businessExpenses},"Ijara, maosh, transport, soliq..."\n`;
    csv += `"Sof Biznes Foydasi",${report.kpis.netBusinessProfit},"Sof marja: ${report.kpis.netProfitMarginPercent}%"\n`;
    csv += `"Oila / Shaxsiy Xarajatlar",${report.kpis.familyExpenses},"Uyga va shaxsiy ehtiyojga"\n`;
    csv += `"Biznes Egasi Yechgan Pul",${report.kpis.ownerWithdrawals},"Owner Withdrawals"\n`;
    csv += `"Biznesga Kiritilgan Pul",${report.kpis.ownerDeposits},"Owner Deposits"\n`;
    csv += `"Qolgan Sof Pul (Retained Cash)",${report.kpis.retainedCash},"Biznes ixtiyorida qolgan"\n`;
    csv += `"Kutilgan Kassa Qoldig‘i",${report.kpis.expectedClosingCash},"Theoretical Cash"\n`;
    csv += `"Kassadagi Haqiqiy Pul",${report.kpis.actualClosingCash},"Actual Count"\n`;
    csv += `"Kassa Farqi",${report.kpis.cashDifference},"${report.kpis.cashDifference === 0 ? 'To‘liq mos' : 'Farq aniqlandi'}"\n\n`;

    csv += `XARAJAT KATEGORIYALARI BO‘YICHA TAHLIL\n`;
    csv += `Kategoriya,Turi,Tranzaksiyalar soni,Jami summa (UZS),O‘rtacha summa,Ulush (%)\n`;
    report.categoryBreakdown.forEach((c) => {
      csv += `"${c.name}","${c.type}",${c.count},${c.totalAmount},${c.averageAmount},${c.percentageOfTotal}%\n`;
    });
    report.familyBreakdown.forEach((c) => {
      csv += `"${c.name}","OILA/SHAXSIY",${c.count},${c.totalAmount},${c.averageAmount},${c.percentageOfTotal}%\n`;
    });

    return csv;
  }
}

export const financeService = new FinanceService();
