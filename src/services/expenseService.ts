/**
 * SAHAR.UZ Professional Daily Expense Management Service
 * "Sahardan arzon narxlar!"
 *
 * Provides authoritative expense operations, category analytics,
 * multi-period aggregations, comparisons, immutable audit logs,
 * cash drawer integration, and CSV export.
 */

import { db } from './database';
import { financeService } from './financeService';
import { dailyCashService } from './dailyCashService';
import {
  Expense,
  ExpenseCategory,
  ExpenseType,
  AccountingPaymentMethod,
  AccountingTransaction,
  StockOutRecord,
  StockOutReason,
  InventoryMovement,
  Product,
} from '../types';
import {
  getTashkentDateString,
  getTashkentTimeString,
  getTashkentPeriodBounds,
  TASHKENT_TIMEZONE,
} from '../utils/tashkentDate';

export interface ExpenseKpiStats {
  totalAmount: number;
  count: number;
  averageAmount: number;
  largestExpense: Expense | null;
  cashAmount: number;
  cardAmount: number;
  bankAmount: number;
  otherAmount: number;
  todayTotal: number;
  todayCount: number;
  todayCashAmount: number;
  todayDigitalAmount: number;
  thisMonthTotal: number;
  todayBusinessExpense: number;
  todayPersonalConsumptionCost: number;
  todayStockOutCost: number;
  todayStockOutCount: number;
}

export interface CategoryBreakdownItem {
  id: string;
  name: string;
  icon: string;
  type: 'BUSINESS' | 'FAMILY' | 'PERSONAL';
  count: number;
  totalAmount: number;
  percentage: number;
  averageAmount: number;
}

export interface ExpenseTrendPoint {
  date: string;
  label: string;
  amount: number;
  count: number;
  businessAmount: number;
  familyAmount: number;
}

export interface MonthlyExpensePoint {
  month: number;
  monthName: string;
  amount: number;
  count: number;
}

export interface CategoryComparisonRow {
  name: string;
  icon: string;
  previousAmount: number;
  currentAmount: number;
  differenceAmount: number;
  growthPercent: number;
}

export interface ExpenseComparisonStats {
  previousTotal: number;
  previousCount: number;
  differenceAmount: number;
  growthPercent: number;
  categoryComparisons: CategoryComparisonRow[];
}

export interface CashDrawerImpact {
  cashExpenseTotal: number;
  openingCash: number;
  salesCashIn: number;
  expectedCash: number;
  actualCash: number;
  cashDifference: number;
}

export interface DailyExpenseSummaryReport {
  period: string;
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
  branch: string;
  kpis: ExpenseKpiStats;
  byCategory: CategoryBreakdownItem[];
  trend: ExpenseTrendPoint[];
  monthlyBreakdown: MonthlyExpensePoint[];
  comparison: ExpenseComparisonStats;
  cashImpact: CashDrawerImpact;
  expenses: Expense[];
  stockOutRecords: StockOutRecord[];
}

export type SpecificExpenseType =
  | 'OPERATIONAL'
  | 'SUPPLIER_PAYMENT'
  | 'SALARY'
  | 'TRANSPORT'
  | 'UTILITIES'
  | 'RENT'
  | 'MARKETING'
  | 'BANK_FEE'
  | 'BUSINESS_NEED'
  | 'OTHER';

export interface CreateExpenseInput {
  category: string;
  categoryId?: string;
  expenseType: 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER_WITHDRAWAL';
  specificExpenseType?: SpecificExpenseType;
  reason: string;
  amount: number;
  paymentMethod: AccountingPaymentMethod;
  date?: string;
  time?: string;
  branch: string;
  cashRegister?: string;
  responsiblePerson?: string;
  supplierId?: string;
  createdBy: string;
  notes?: string;
  attachment?: string;
  status?: 'APPROVED' | 'PENDING' | 'REJECTED' | 'CANCELLED';
}

export interface CreateStockOutInput {
  branch?: string;
  warehouseId?: string;
  productId: string;
  productName?: string;
  barcode?: string;
  quantity: number;
  unit?: string;
  reason: StockOutReason;
  reasonLabel?: string;
  issuedTo?: string; // Kim olib ketdi (rahbar/xodim)
  createdBy: string;
  approvedBy?: string;
  date?: string;
  time?: string;
  notes?: string;
  attachment?: string;
}

export interface UpdateExpenseInput {
  expenseId: string;
  category?: string;
  categoryId?: string;
  expenseType?: 'BUSINESS' | 'FAMILY' | 'PERSONAL';
  specificExpenseType?: SpecificExpenseType;
  reason?: string;
  amount?: number;
  paymentMethod?: AccountingPaymentMethod;
  date?: string;
  time?: string;
  branch?: string;
  cashRegister?: string;
  responsiblePerson?: string;
  notes?: string;
  attachment?: string;
  changeReason: string;
  updatedBy: string;
}

class DailyExpenseService {
  /**
   * Initializes standard 14 starter categories from Section 6
   */
  public ensureDefaultCategories(): void {
    const existing = db.getExpenseCategories();
    const existingMap = new Map(existing.map((c) => [c.name.toLowerCase().trim(), c]));

    const defaultCategories: Array<{
      name: string;
      icon: string;
      type: 'BUSINESS' | 'FAMILY' | 'PERSONAL';
      sortOrder: number;
      description: string;
    }> = [
      { name: 'Transport', icon: '🚕', type: 'BUSINESS', sortOrder: 1, description: 'Yoqilg‘i, taksi, logistika va transport xarajatlari' },
      { name: 'Kommunal to‘lovlar', icon: '💡', type: 'BUSINESS', sortOrder: 2, description: 'Elektr, suv, gaz, isitish va bino to‘lovlari' },
      { name: 'Ijara', icon: '🏪', type: 'BUSINESS', sortOrder: 3, description: 'Do‘kon, ombor va ofis ijara to‘lovlari' },
      { name: 'Ish haqi', icon: '👨‍💼', type: 'BUSINESS', sortOrder: 4, description: 'Xodimlar maoshi, keshbek va kunlik oyliklar' },
      { name: 'Tozalash', icon: '🧹', type: 'BUSINESS', sortOrder: 5, description: 'Klinig, tozalik vositalari va gigiyena buyumlari' },
      { name: 'Ta’mirlash', icon: '🔧', type: 'BUSINESS', sortOrder: 6, description: 'Bino, texnika va stellajlarni sozlash' },
      { name: 'Yetkazib berish', icon: '📦', type: 'BUSINESS', sortOrder: 7, description: 'Kuryerlik xizmatlari va jo‘natma to‘lovlari' },
      { name: 'Internet / Telefon', icon: '📱', type: 'BUSINESS', sortOrder: 8, description: 'Internet provayder, aloqa va mobil to‘lovlar' },
      { name: 'Paket / Qadoqlash', icon: '🛍️', type: 'BUSINESS', sortOrder: 9, description: 'Xarid paketlari, skotch, yorliq va upakovka' },
      { name: 'Printer / Kassa xarajatlari', icon: '🖨️', type: 'BUSINESS', sortOrder: 10, description: '80mm chek qog‘ozi, kartrij va POS jihozlari' },
      { name: 'Reklama / Marketing', icon: '📢', type: 'BUSINESS', sortOrder: 11, description: 'Target, bannerlar, reklama va aksiyalar' },
      { name: 'Soliq / Bank / Komissiya', icon: '🧾', type: 'BUSINESS', sortOrder: 12, description: 'Bank komissiyalari, terminal foizi va soliqlar' },
      { name: 'Xodimlar uchun xarajat', icon: '☕', type: 'BUSINESS', sortOrder: 13, description: 'Tushlik, choyxona va xodimlar rag‘bati' },
      { name: 'Boshqa xarajatlar', icon: '📦', type: 'BUSINESS', sortOrder: 14, description: 'Kutilmagan va qo‘shimcha biznes xarajatlari' },

      // Family Categories (Explicitly separated per prompt)
      { name: 'Otamga berilgan pul', icon: '👴', type: 'FAMILY', sortOrder: 15, description: 'Biznes kassasidan otamga berilgan mablag‘' },
      { name: 'Onamga berilgan pul', icon: '👵', type: 'FAMILY', sortOrder: 16, description: 'Biznes kassasidan onamga berilgan mablag‘' },
      { name: 'Turmush o‘rtog‘imga berilgan pul', icon: '💍', type: 'FAMILY', sortOrder: 17, description: 'Biznes kassasidan turmush o‘rtog‘imga berilgan mablag‘' },
      { name: 'Bolalar harajatlari', icon: '🧸', type: 'FAMILY', sortOrder: 18, description: 'Bolalar bog‘chasi, o‘yinchoq, kiyim va ehtiyojlari' },
      { name: 'Uy uchun harajatlar', icon: '🏠', type: 'FAMILY', sortOrder: 19, description: 'Ro‘zg‘or, uy mebeli va uy ta’miri xarajatlari' },
      { name: 'Oziq-ovqat', icon: '🛒', type: 'FAMILY', sortOrder: 20, description: 'Oila uchun oziq-ovqat va bozorlik xarajatlari' },
      { name: 'Dori-darmon', icon: '💊', type: 'FAMILY', sortOrder: 21, description: 'Dorixona va tibbiy davolanish xarajatlari' },
      { name: 'Boshqa oilaviy harajatlar', icon: '👨‍👩‍👦', type: 'FAMILY', sortOrder: 22, description: 'Qo‘shimcha oilaviy xarajatlar' },

      // Personal & Vehicle Categories
      { name: 'Mashina yoqilg‘isi', icon: '⛽', type: 'PERSONAL', sortOrder: 23, description: 'Avtomobil benzini, propan yoki metan' },
      { name: 'Mashina ta’miri', icon: '🚗', type: 'PERSONAL', sortOrder: 24, description: 'Avto ehtiyot qismlari, moy va usta haqi' },
      { name: 'Avtoturargoh & transport', icon: '🅿️', type: 'PERSONAL', sortOrder: 25, description: 'Stoyanka, moyka va yo‘l xarajatlari' },
      { name: 'Shaxsiy harajatlar', icon: '👔', type: 'PERSONAL', sortOrder: 26, description: 'Shaxsiy kiyim, telefon va ehtiyojlar' },
      { name: 'Boshqa shaxsiy harajatlar', icon: '👤', type: 'PERSONAL', sortOrder: 27, description: 'Boshqa shaxsiy xarajatlar' },
    ];

    defaultCategories.forEach((cat) => {
      const key = cat.name.toLowerCase().trim();
      if (!existingMap.has(key)) {
        db.insertExpenseCategory({
          id: `fincat-${cat.sortOrder}-${Date.now()}`,
          name: cat.name,
          icon: cat.icon,
          type: cat.type,
          description: cat.description,
          active: true,
          sort_order: cat.sortOrder,
          is_system: true,
        });
      }
    });
  }

  /**
   * Adds an expense with validation and dual persistence (Expense record + Immutable Accounting Tx)
   */
  public addExpense(payload: CreateExpenseInput): { success: boolean; expense: Expense; error?: string } {
    this.ensureDefaultCategories();

    // 1. Validation
    if (!payload.category || !payload.category.trim()) {
      throw new Error('Xarajat kategoriyasi tanlanishi shart');
    }
    const amount = Math.round(Number(payload.amount));
    if (isNaN(amount) || amount <= 0) {
      throw new Error('Xarajat summasi 0 dan katta butun son bo‘lishi shart');
    }

    const reason = (payload.reason || '').trim();
    if (!reason) {
      throw new Error('Xarajat sababi to‘ldirilishi shart');
    }

    // Special validation: if category is "Boshqa xarajatlar", reason is strictly required with >= 3 chars
    if (payload.category.toLowerCase().includes('boshqa') && reason.length < 3) {
      throw new Error('"Boshqa xarajatlar" uchun aniq xarajat sababi kiritilishi shart');
    }

    const date = payload.date || getTashkentDateString();
    const time = payload.time || getTashkentTimeString();
    const branch = payload.branch || 'Bosh do‘kon';
    const createdBy = payload.createdBy || 'Admin';

    // 2. Delegate to financeService to record accounting transaction + persistent expense
    const res = financeService.addExpense({
      category: payload.category,
      categoryId: payload.categoryId,
      expenseType: payload.expenseType,
      amount,
      paymentMethod: payload.paymentMethod,
      date,
      branch,
      description: reason,
      notes: payload.notes,
      attachment: payload.attachment,
      createdBy,
    });

    // 3. Ensure reason & audit trail are saved on the expense record
    const createdExpense = res.expense;
    createdExpense.reason = reason;
    createdExpense.time = time;
    createdExpense.responsible_person = payload.responsiblePerson;
    createdExpense.cash_register = payload.cashRegister || 'Kassa 1';
    createdExpense.supplier_id = payload.supplierId;
    createdExpense.approval_status = payload.status || 'APPROVED';

    if (payload.specificExpenseType === 'SUPPLIER_PAYMENT' && payload.supplierId) {
      try {
        const sourceType = payload.paymentMethod === 'CASH' ? 'TODAY_CASH' : payload.paymentMethod === 'CLICK' ? 'CLICK' : 'BANK_TRANSFER';
        dailyCashService.paySupplier({
          supplierId: payload.supplierId,
          amount,
          sourceType,
          note: `Xarajat moduli orqali firma to‘lovi: ${reason}`,
          cashier: createdBy,
          date,
        });
      } catch (err) {
        console.warn('Supplier payment sync notice:', err);
      }
    }

    createdExpense.audit_trail = [
      {
        action: 'CREATE',
        timestamp: new Date().toISOString(),
        user: createdBy,
        reason: 'Yangi xarajat yaratildi',
        after: {
          category: payload.category,
          amount,
          paymentMethod: payload.paymentMethod,
          reason,
          branch,
          responsiblePerson: payload.responsiblePerson,
          cashRegister: payload.cashRegister,
        },
      },
    ];

    db.updateExpense(createdExpense);

    return { success: true, expense: createdExpense };
  }

  /**
   * Updates an existing expense while preserving audit trail (BEFORE, AFTER, USER, DATE, REASON)
   */
  public updateExpenseWithAudit(payload: UpdateExpenseInput): { success: boolean; expense: Expense } {
    const existing = db.getExpenseById(payload.expenseId);
    if (!existing) {
      throw new Error('Tahrirlanayotgan xarajat topilmadi');
    }

    if (existing.status === 'REVERSED') {
      throw new Error('Bekor qilingan (Reversed) xarajatni tahrirlab bo‘lmaydi');
    }

    if (!payload.changeReason || !payload.changeReason.trim()) {
      throw new Error('Tahrirlash sababi (Audit reason) ko‘rsatilishi shart');
    }

    const beforeState = {
      category: existing.category,
      amount: existing.amount,
      paymentMethod: existing.payment_method,
      reason: existing.reason || existing.description,
      branch: existing.branch,
      date: existing.date,
    };

    const newAmount = payload.amount !== undefined ? Math.round(Number(payload.amount)) : existing.amount;
    if (newAmount <= 0) {
      throw new Error('Xarajat summasi 0 dan katta bo‘lishi shart');
    }

    const newCategory = payload.category?.trim() || existing.category;
    const newReason = payload.reason?.trim() || existing.reason || existing.description || '';

    if (newCategory.toLowerCase().includes('boshqa') && newReason.length < 3) {
      throw new Error('"Boshqa xarajatlar" uchun aniq xarajat sababi kiritilishi shart');
    }

    const afterState = {
      category: newCategory,
      amount: newAmount,
      paymentMethod: payload.paymentMethod || existing.payment_method,
      reason: newReason,
      branch: payload.branch || existing.branch,
      date: payload.date || existing.date,
    };

    const auditTrail = Array.isArray(existing.audit_trail) ? [...existing.audit_trail] : [];
    auditTrail.push({
      action: 'UPDATE',
      timestamp: new Date().toISOString(),
      user: payload.updatedBy,
      reason: payload.changeReason.trim(),
      before: beforeState,
      after: afterState,
    });

    const updatedExpense: Expense = {
      ...existing,
      category: newCategory,
      category_id: payload.categoryId || existing.category_id,
      expense_type: payload.expenseType || existing.expense_type,
      amount: newAmount,
      payment_method: payload.paymentMethod || existing.payment_method,
      reason: newReason,
      description: newReason,
      branch: payload.branch || existing.branch,
      date: payload.date || existing.date,
      time: payload.time || existing.time || getTashkentTimeString(),
      note: payload.notes !== undefined ? payload.notes : existing.note,
      attachment: payload.attachment !== undefined ? payload.attachment : existing.attachment,
      audit_trail: auditTrail,
      updated_at: new Date().toISOString(),
    };

    db.updateExpense(updatedExpense);

    // Update associated accounting transaction if it exists
    if (existing.transaction_id) {
      const tx = db.getAccountingTransactionById(existing.transaction_id);
      if (tx) {
        tx.amount = newAmount;
        tx.category_name = newCategory;
        tx.description = newReason;
        tx.branch = updatedExpense.branch;
        tx.payment_method = updatedExpense.payment_method;
        tx.notes = `Tahrirlandi: ${payload.changeReason.trim()}`;
        tx.updated_at = new Date().toISOString();
      }
    }

    db.insertAuditLog({
      action: 'EXPENSE_UPDATE',
      admin_name: payload.updatedBy,
      target_entity: 'finance_expense',
      details: `Xarajat tahrirlandi (#${existing.id}): ${beforeState.amount.toLocaleString()} so‘m → ${newAmount.toLocaleString()} so‘m. Sabab: ${payload.changeReason.trim()}`,
      previous_value: beforeState,
      new_value: afterState,
    });

    return { success: true, expense: updatedExpense };
  }

  /**
   * Immutably voids / reverses an expense with mandatory reason
   */
  public reverseExpense(expenseId: string, reason: string, adminName: string): { success: boolean } {
    if (!reason || !reason.trim()) {
      throw new Error('Xarajatni bekor qilish sababi ko‘rsatilishi shart');
    }

    const exp = db.getExpenseById(expenseId);
    if (!exp) {
      throw new Error('Xarajat topilmadi');
    }

    if (exp.status === 'REVERSED') {
      throw new Error('Bu xarajat allaqachon bekor qilingan');
    }

    // If it has an accounting transaction, call financeService.reverseTransaction
    if (exp.transaction_id) {
      financeService.reverseTransaction(exp.transaction_id, reason.trim(), adminName);
    }

    const auditTrail = Array.isArray(exp.audit_trail) ? [...exp.audit_trail] : [];
    auditTrail.push({
      action: 'REVERSE',
      timestamp: new Date().toISOString(),
      user: adminName,
      reason: reason.trim(),
      before: { status: exp.status || 'COMPLETED', amount: exp.amount },
      after: { status: 'REVERSED', amount: exp.amount },
    });

    exp.status = 'REVERSED';
    exp.reversed_by = adminName;
    exp.reversal_reason = reason.trim();
    exp.reversal_date = new Date().toISOString();
    exp.audit_trail = auditTrail;
    exp.updated_at = new Date().toISOString();

    db.updateExpense(exp);

    db.insertAuditLog({
      action: 'EXPENSE_REVERSED',
      admin_name: adminName,
      target_entity: 'finance_expense',
      details: `Xarajat bekor qilindi (#${exp.id}): ${exp.category} - ${exp.amount.toLocaleString()} so‘m. Sabab: ${reason.trim()}`,
    });

    return { success: true };
  }

  /**
   * Fetches comprehensive aggregated report for any given period
   */
  public getExpenseSummary(
    period: string = 'today',
    customFrom?: string,
    customTo?: string,
    branchFilter: string = 'ALL',
    typeFilter: 'ALL' | 'BUSINESS' | 'FAMILY' | 'PERSONAL' = 'ALL'
  ): DailyExpenseSummaryReport {
    this.ensureDefaultCategories();

    const bounds = getTashkentPeriodBounds(period, customFrom, customTo);
    const fromTime = bounds.currentFrom.getTime();
    const toTime = bounds.currentTo.getTime();
    const prevFromTime = bounds.previousFrom.getTime();
    const prevToTime = bounds.previousTo.getTime();

    const allExpenses = db.getExpenses();
    const allCategories = db.getExpenseCategories();

    // 1. Current Period Filter
    const currentExpenses = allExpenses.filter((e) => {
      if (e.status === 'REVERSED') return false;
      if (branchFilter !== 'ALL' && e.branch && e.branch !== branchFilter) return false;
      if (typeFilter !== 'ALL' && e.expense_type && e.expense_type !== typeFilter) return false;

      const t = new Date(e.date + 'T' + (e.time || '12:00:00')).getTime();
      return t >= fromTime && t <= toTime;
    });

    // 2. Previous Period Filter (for comparison)
    const prevExpenses = allExpenses.filter((e) => {
      if (e.status === 'REVERSED') return false;
      if (branchFilter !== 'ALL' && e.branch && e.branch !== branchFilter) return false;
      if (typeFilter !== 'ALL' && e.expense_type && e.expense_type !== typeFilter) return false;

      const t = new Date(e.date + 'T' + (e.time || '12:00:00')).getTime();
      return t >= prevFromTime && t <= prevToTime;
    });

    // 3. Primary KPI Calculations
    let totalAmount = 0;
    let cashAmount = 0;
    let cardAmount = 0;
    let bankAmount = 0;
    let otherAmount = 0;
    let largestExpense: Expense | null = null;

    currentExpenses.forEach((e) => {
      const amt = Number(e.amount) || 0;
      totalAmount += amt;

      const method = e.payment_method;
      if (method === 'CASH') cashAmount += amt;
      else if (method === 'TERMINAL') cardAmount += amt;
      else if (method === 'BANK' || method === 'CLICK') bankAmount += amt;
      else otherAmount += amt;

      if (!largestExpense || amt > (largestExpense.amount || 0)) {
        largestExpense = e;
      }
    });

    const count = currentExpenses.length;
    const averageAmount = count > 0 ? Math.round(totalAmount / count) : 0;

    // Today & Month-to-date metrics
    const todayStr = getTashkentDateString();
    const todayExpenses = allExpenses.filter((e) => e.status !== 'REVERSED' && e.date === todayStr);
    const todayTotal = todayExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const todayCount = todayExpenses.length;
    const todayCashAmount = todayExpenses
      .filter((e) => e.payment_method === 'CASH')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const todayDigitalAmount = todayTotal - todayCashAmount;

    const thisMonthPrefix = todayStr.slice(0, 7);
    const thisMonthTotal = allExpenses
      .filter((e) => e.status !== 'REVERSED' && (e.date || '').startsWith(thisMonthPrefix))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const todayBusinessExpense = todayExpenses
      .filter((e) => e.expense_type === 'BUSINESS' || !e.expense_type)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    // Stock Out (Tovar chiqimi) integration
    const allStockOuts = db.getStockOutRecords();
    const currentStockOuts = allStockOuts.filter((s) => {
      if (s.status === 'CANCELLED' || s.status === 'REJECTED') return false;
      if (branchFilter !== 'ALL' && s.branch && s.branch !== branchFilter) return false;
      const t = new Date(s.date + 'T' + (s.time || '12:00:00')).getTime();
      return t >= fromTime && t <= toTime;
    });

    const todayStockOuts = allStockOuts.filter(
      (s) => s.status !== 'CANCELLED' && s.status !== 'REJECTED' && s.date === todayStr
    );
    const todayPersonalConsumptionCost = todayStockOuts
      .filter((s) => s.reason === 'PERSONAL_CONSUMPTION')
      .reduce((sum, s) => sum + (Number(s.total_cost) || 0), 0);
    const todayStockOutCost = todayStockOuts.reduce((sum, s) => sum + (Number(s.total_cost) || 0), 0);
    const todayStockOutCount = todayStockOuts.length;

    const kpis: ExpenseKpiStats = {
      totalAmount,
      count,
      averageAmount,
      largestExpense,
      cashAmount,
      cardAmount,
      bankAmount,
      otherAmount,
      todayTotal,
      todayCount,
      todayCashAmount,
      todayDigitalAmount,
      thisMonthTotal,
      todayBusinessExpense,
      todayPersonalConsumptionCost,
      todayStockOutCost,
      todayStockOutCount,
    };

    // 4. Category Breakdown
    const catMap = new Map<string, { count: number; total: number; icon: string; type: any }>();
    currentExpenses.forEach((e) => {
      const catName = e.category || 'Boshqa';
      const existingMeta = allCategories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      const icon = existingMeta?.icon || '📦';
      const type = (existingMeta?.type as any) || e.expense_type || 'BUSINESS';

      const row = catMap.get(catName) || { count: 0, total: 0, icon, type };
      row.count += 1;
      row.total += Number(e.amount) || 0;
      catMap.set(catName, row);
    });

    const byCategory: CategoryBreakdownItem[] = Array.from(catMap.entries())
      .map(([name, data]) => ({
        id: name,
        name,
        icon: data.icon,
        type: data.type,
        count: data.count,
        totalAmount: data.total,
        percentage: totalAmount > 0 ? Number(((data.total / totalAmount) * 100).toFixed(1)) : 0,
        averageAmount: data.count > 0 ? Math.round(data.total / data.count) : 0,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // 5. Daily Trend Generation
    const dayMap = new Map<string, { amount: number; count: number; business: number; family: number }>();
    const diffDays = Math.max(1, Math.round((toTime - fromTime) / (24 * 60 * 60 * 1000)));

    currentExpenses.forEach((e) => {
      const d = e.date;
      const amt = Number(e.amount) || 0;
      const cur = dayMap.get(d) || { amount: 0, count: 0, business: 0, family: 0 };
      cur.amount += amt;
      cur.count += 1;
      if (e.expense_type === 'FAMILY' || e.expense_type === 'PERSONAL') {
        cur.family += amt;
      } else {
        cur.business += amt;
      }
      dayMap.set(d, cur);
    });

    const trend: ExpenseTrendPoint[] = Array.from(dayMap.entries())
      .map(([date, d]) => ({
        date,
        label: date.slice(5),
        amount: d.amount,
        count: d.count,
        businessAmount: d.business,
        familyAmount: d.family,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // 6. Annual 12 Months Breakdown
    const monthNames = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
    const currentYear = new Date().getFullYear();
    const monthlyMap = new Map<number, { amount: number; count: number }>();

    for (let m = 1; m <= 12; m++) {
      monthlyMap.set(m, { amount: 0, count: 0 });
    }

    allExpenses.forEach((e) => {
      if (e.status === 'REVERSED') return;
      if (branchFilter !== 'ALL' && e.branch && e.branch !== branchFilter) return;
      const d = new Date(e.date);
      if (d.getFullYear() === currentYear) {
        const m = d.getMonth() + 1;
        const cur = monthlyMap.get(m)!;
        cur.amount += Number(e.amount) || 0;
        cur.count += 1;
      }
    });

    const monthlyBreakdown: MonthlyExpensePoint[] = Array.from(monthlyMap.entries()).map(([m, data]) => ({
      month: m,
      monthName: monthNames[m - 1],
      amount: data.amount,
      count: data.count,
    }));

    // 7. Comparison with Previous Period
    let previousTotal = 0;
    const prevCatMap = new Map<string, number>();
    prevExpenses.forEach((e) => {
      const amt = Number(e.amount) || 0;
      previousTotal += amt;
      const cat = e.category || 'Boshqa';
      prevCatMap.set(cat, (prevCatMap.get(cat) || 0) + amt);
    });

    const previousCount = prevExpenses.length;
    const differenceAmount = totalAmount - previousTotal;
    const growthPercent =
      previousTotal > 0
        ? Number((((totalAmount - previousTotal) / previousTotal) * 100).toFixed(1))
        : totalAmount > 0
        ? 100
        : 0;

    // Category-by-category comparison
    const allCatNames = new Set([...catMap.keys(), ...prevCatMap.keys()]);
    const categoryComparisons: CategoryComparisonRow[] = Array.from(allCatNames).map((name) => {
      const curAmt = catMap.get(name)?.total || 0;
      const prevAmt = prevCatMap.get(name) || 0;
      const diff = curAmt - prevAmt;
      const diffPct =
        prevAmt > 0
          ? Number((((curAmt - prevAmt) / prevAmt) * 100).toFixed(1))
          : curAmt > 0
          ? 100
          : 0;

      const meta = allCategories.find((c) => c.name.toLowerCase() === name.toLowerCase());
      return {
        name,
        icon: meta?.icon || '📁',
        previousAmount: prevAmt,
        currentAmount: curAmt,
        differenceAmount: diff,
        growthPercent: diffPct,
      };
    }).sort((a, b) => b.currentAmount - a.currentAmount);

    const comparison: ExpenseComparisonStats = {
      previousTotal,
      previousCount,
      differenceAmount,
      growthPercent,
      categoryComparisons,
    };

    // 8. Cash Drawer Impact
    const finSummary = financeService.getFinanceSummary(period, customFrom, customTo, branchFilter);
    const openingCash = finSummary.kpis.openingCash || 1500000;
    const salesCashIn = finSummary.kpis.cashIn || 0;
    const expectedCash = openingCash + salesCashIn - cashAmount;
    const actualCash = finSummary.kpis.actualClosingCash || expectedCash;
    const cashDifference = actualCash - expectedCash;

    const cashImpact: CashDrawerImpact = {
      cashExpenseTotal: cashAmount,
      openingCash,
      salesCashIn,
      expectedCash,
      actualCash,
      cashDifference,
    };

    return {
      period,
      periodLabel: bounds.label,
      dateFrom: bounds.dateStr,
      dateTo: bounds.dateStr,
      branch: branchFilter,
      kpis,
      byCategory,
      trend,
      monthlyBreakdown,
      comparison,
      cashImpact,
      expenses: currentExpenses,
      stockOutRecords: currentStockOuts,
    };
  }

  /**
   * Records a professional stock out / write-off (Tovar Chiqimi & Shaxsiy iste'mol)
   * Section 5, 6, 7, 8, 9, 19
   */
  public recordStockOut(payload: CreateStockOutInput): { success: boolean; record: StockOutRecord } {
    if (!payload.productId) {
      throw new Error('Chiqim qilinadigan mahsulot tanlanishi shart');
    }
    const qty = Number(payload.quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error('Chiqim miqdori 0 dan katta bo‘lishi shart');
    }

    const product = db.getProductById(payload.productId) || db.getProducts().find((p) => p.barcode === payload.barcode);
    if (!product) {
      throw new Error('Mahsulot ma’lumotlar bazasidan topilmadi');
    }

    const currentStock = Number(product.stock) || 0;
    if (currentStock < qty) {
      throw new Error(`Ushbu mahsulotdan omborda yetarli qoldiq mavjud emas! (Mavjud: ${currentStock} ${product.unit || 'dona'})`);
    }

    const date = payload.date || getTashkentDateString();
    const time = payload.time || getTashkentTimeString();
    const branch = payload.branch || 'Bosh do‘kon';
    const costPrice = Number(product.cost_price) > 0 ? Number(product.cost_price) : Math.round(Number(product.price || 0) * 0.7);
    const totalCost = Math.round(qty * costPrice);

    // 1. Atomic reduction of product stock (Section 8)
    const newStock = Number((currentStock - qty).toFixed(3));
    product.stock = newStock;
    product.stock_quantity = newStock;
    db.updateProduct(product.id, { stock_quantity: newStock, stock: newStock });

    // 2. Insert InventoryMovement (type OUT / MANUAL_DECREASE per Section 8)
    const movId = `mov-out-${Date.now()}-${Math.floor(Math.random() * 100)}`;
    const reasonLabels: Record<StockOutReason, string> = {
      PERSONAL_CONSUMPTION: '🏠 Shaxsiy iste’mol',
      BUSINESS_USE: '🏪 Biznes ehtiyoji',
      GIFT_PROMO: '🎁 Sovg‘a / reklama',
      SPOILED: '❌ Buzilgan mahsulot',
      EXPIRED: '⏰ Muddati o‘tgan',
      OPERATIONAL: '🔧 Ish jarayonida foydalanilgan',
      SAMPLE: '📦 Namuna',
      OTHER: '🔄 Boshqa',
    };
    const label = payload.reasonLabel || reasonLabels[payload.reason] || 'Tovar chiqimi';
    const prodName = product.name_uz || (product as any).name || 'Noma’lum mahsulot';

    db.insertInventoryMovement({
      id: movId,
      product_id: product.id,
      product_name: prodName,
      type: payload.reason === 'SPOILED' || payload.reason === 'EXPIRED' ? 'DAMAGE' : 'MANUAL_DECREASE',
      quantity: -qty,
      before_quantity: currentStock,
      after_quantity: newStock,
      reason: `${label}: ${payload.issuedTo ? `Kimga: ${payload.issuedTo}. ` : ''}${payload.notes || ''}`.trim(),
      reference_type: 'manual',
      created_by: payload.createdBy,
      created_at: new Date().toISOString(),
      unit: product.unit,
    });

    // 3. Create persistent StockOutRecord
    const stockOutId = `sto-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const record: StockOutRecord = {
      id: stockOutId,
      branch,
      warehouse_id: payload.warehouseId || 'main-warehouse',
      product_id: product.id,
      product_name: prodName,
      barcode: product.barcode || payload.barcode,
      quantity: qty,
      unit: product.unit || payload.unit || 'dona',
      cost_price: costPrice,
      total_cost: totalCost,
      sale_price: product.price,
      reason: payload.reason,
      reason_label: label,
      issued_to: payload.issuedTo,
      created_by: payload.createdBy,
      approved_by: payload.approvedBy || payload.createdBy,
      date,
      time,
      notes: payload.notes,
      attachment: payload.attachment,
      status: 'APPROVED',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    db.insertStockOutRecord(record);

    // 4. Immutable Audit Log (Section 15)
    db.insertAuditLog({
      action: 'STOCK_OUT_RECORDED',
      admin_name: payload.createdBy,
      target_entity: 'inventory_stock_out',
      details: `Tovar chiqimi (${label}): ${prodName} - ${qty} ${product.unit || 'dona'} (Tannarx: ${totalCost.toLocaleString()} so‘m). Kimga: ${payload.issuedTo || 'Ko‘rsatilmagan'}`,
      previous_value: { stock: currentStock },
      new_value: { stock: newStock, stockOutId, totalCost },
    });

    return { success: true, record };
  }

  /**
   * Reverses / voids a stock out record and restores inventory stock
   */
  public reverseStockOut(recordId: string, reason: string, adminName: string): { success: boolean } {
    const record = db.getStockOutRecordById(recordId);
    if (!record) {
      throw new Error('Chiqim hujjati topilmadi');
    }
    if (record.status === 'CANCELLED') {
      throw new Error('Ushbu chiqim allaqachon bekor qilingan');
    }

    const product = db.getProductById(record.product_id);
    if (product) {
      const prevStock = Number(product.stock ?? (product as any).stock_quantity) || 0;
      const restoredStock = Number((prevStock + record.quantity).toFixed(3));
      product.stock = restoredStock;
      product.stock_quantity = restoredStock;
      db.updateProduct(product.id, { stock_quantity: restoredStock, stock: restoredStock });

      db.insertInventoryMovement({
        id: `mov-rev-${Date.now()}`,
        product_id: product.id,
        product_name: product.name_uz || (product as any).name || 'Mahsulot',
        type: 'ADJUSTMENT',
        quantity: record.quantity,
        before_quantity: prevStock,
        after_quantity: restoredStock,
        reason: `Bekor qilingan chiqim (#${record.id}) qaytarildi: ${reason.trim()}`,
        reference_type: 'reversal',
        reference_id: record.id,
        created_by: adminName,
        created_at: new Date().toISOString(),
        unit: product.unit,
      });
    }

    record.status = 'CANCELLED';
    record.notes = `${record.notes || ''} [BEKOR QILINDI: ${reason.trim()} (${adminName})]`.trim();
    record.updated_at = new Date().toISOString();
    db.updateStockOutRecord(record);

    db.insertAuditLog({
      action: 'STOCK_OUT_CANCELLED',
      admin_name: adminName,
      target_entity: 'inventory_stock_out',
      details: `Tovar chiqimi bekor qilindi (#${record.id}): ${record.product_name} (+${record.quantity} ${record.unit}). Sabab: ${reason.trim()}`,
    });

    return { success: true };
  }

  /**
   * Approves a pending expense (Section 14)
   */
  public approveExpense(expenseId: string, adminName: string): { success: boolean } {
    const exp = db.getExpenseById(expenseId);
    if (!exp) throw new Error('Xarajat topilmadi');
    exp.approval_status = 'APPROVED';
    exp.approved_by = adminName;
    exp.status = 'COMPLETED';
    exp.updated_at = new Date().toISOString();
    db.updateExpense(exp);

    db.insertAuditLog({
      action: 'EXPENSE_APPROVED',
      admin_name: adminName,
      target_entity: 'finance_expense',
      details: `Xarajat tasdiqlandi (#${exp.id}): ${exp.category} - ${exp.amount.toLocaleString()} so‘m`,
    });
    return { success: true };
  }

  /**
   * Rejects an expense (Section 14)
   */
  public rejectExpense(expenseId: string, reason: string, adminName: string): { success: boolean } {
    const exp = db.getExpenseById(expenseId);
    if (!exp) throw new Error('Xarajat topilmadi');
    exp.approval_status = 'REJECTED';
    exp.status = 'REVERSED';
    exp.reversal_reason = reason;
    exp.reversed_by = adminName;
    exp.updated_at = new Date().toISOString();
    db.updateExpense(exp);

    db.insertAuditLog({
      action: 'EXPENSE_REJECTED',
      admin_name: adminName,
      target_entity: 'finance_expense',
      details: `Xarajat rad etildi (#${exp.id}): Sabab: ${reason}`,
    });
    return { success: true };
  }

  /**
   * Seeds demo stock-out & expense data if empty (Section 5, 27)
   */
  public ensureSampleData(): void {
    this.ensureDefaultCategories();

    // 1. Seed demo stock-out if empty
    const existingStockOuts = db.getStockOutRecords();
    if (existingStockOuts.length === 0) {
      const today = getTashkentDateString();
      const products = db.getProducts();

      const findProd = (query: string) =>
        products.find((p) => (p.name_uz || (p as any).name || '').toLowerCase().includes(query.toLowerCase()));

      const nonProd = findProd('non') || findProd('patir') || products[0];
      const kartoshkaProd = findProd('kartoshka') || products[1] || products[0];
      const piyozProd = findProd('piyoz') || products[2] || products[0];
      const sutProd = findProd('sut') || products[3] || products[0];

      const sampleStockOuts: Array<{
        product: typeof products[0];
        quantity: number;
        reason: StockOutReason;
        reason_label: string;
        issued_to: string;
        notes: string;
        cost_price: number;
      }> = [
        {
          product: nonProd,
          quantity: 2,
          reason: 'PERSONAL_CONSUMPTION',
          reason_label: '🏠 Shaxsiy iste’mol',
          issued_to: 'Rahbar (Ali Valiyev)',
          notes: 'Uyga olib ketilgan non (issiq patir)',
          cost_price: 4000,
        },
        {
          product: kartoshkaProd,
          quantity: 3,
          reason: 'PERSONAL_CONSUMPTION',
          reason_label: '🏠 Shaxsiy iste’mol',
          issued_to: 'Khumoyunbek',
          notes: 'Oshxona va ro‘zg‘or uchun kartoshka',
          cost_price: 5000,
        },
        {
          product: piyozProd,
          quantity: 2.5,
          reason: 'PERSONAL_CONSUMPTION',
          reason_label: '🏠 Shaxsiy iste’mol',
          issued_to: 'Khumoyunbek',
          notes: 'Ro‘zg‘or uchun piyoz',
          cost_price: 3500,
        },
        {
          product: sutProd,
          quantity: 2,
          reason: 'PERSONAL_CONSUMPTION',
          reason_label: '🏠 Shaxsiy iste’mol',
          issued_to: 'Dilshod aka',
          notes: 'Sut mahsuloti',
          cost_price: 12000,
        },
      ];

      sampleStockOuts.forEach((item, idx) => {
        if (item.product) {
          const cost = item.cost_price || item.product.cost_price || 5000;
          db.insertStockOutRecord({
            id: `sto-seed-${idx + 1}`,
            branch: 'Bosh do‘kon',
            warehouse_id: 'main-warehouse',
            product_id: item.product.id,
            product_name: item.product.name_uz || (item.product as any).name || 'Mahsulot',
            barcode: item.product.barcode || '478000000001',
            quantity: item.quantity,
            unit: item.product.unit || 'dona',
            cost_price: cost,
            total_cost: Math.round(item.quantity * cost),
            sale_price: item.product.price,
            reason: item.reason,
            reason_label: item.reason_label,
            issued_to: item.issued_to,
            created_by: 'Ali Valiyev',
            approved_by: 'Super Admin',
            date: today,
            time: '11:30:00',
            notes: item.notes,
            status: 'APPROVED',
            created_at: new Date().toISOString(),
          });
        }
      });
    }

    // 2. Ensure sample expenses matching user spec if empty
    const existingExpenses = db.getExpenses();
    if (existingExpenses.length === 0) {
      const today = getTashkentDateString();
      this.addExpense({
        category: 'Ta’mirlash',
        expenseType: 'BUSINESS',
        reason: 'Do‘kon stellajlarini ta’mirlash va tozalik vositalari',
        amount: 650000,
        paymentMethod: 'CASH',
        branch: 'Bosh do‘kon',
        createdBy: 'Admin',
        date: today,
        responsiblePerson: 'Usta Bobur',
      });
      this.addExpense({
        category: 'Kommunal to‘lovlar',
        expenseType: 'BUSINESS',
        reason: 'Do‘kon elektr energiyasi va internet provayder to‘lovi',
        amount: 600000,
        paymentMethod: 'CLICK',
        branch: 'Bosh do‘kon',
        createdBy: 'Admin',
        date: today,
        responsiblePerson: 'Sherzod aka',
      });
    }
  }

  /**
   * Generates formatted CSV for Excel / Sheets download
   */
  public exportToCsv(
    period: string = 'today',
    customFrom?: string,
    customTo?: string,
    branchFilter: string = 'ALL'
  ): string {
    const summary = this.getExpenseSummary(period, customFrom, customTo, branchFilter);

    const headers = [
      'ID',
      'Sana',
      'Vaqt',
      'Kategoriya',
      'Turi',
      'Sababi',
      'Summa (so‘m)',
      'To‘lov turi',
      'Filial',
      'Kim kiritdi',
      'Status',
      'Izoh',
    ];

    const rows = summary.expenses.map((e) => [
      `"${e.id}"`,
      `"${e.date}"`,
      `"${e.time || ''}"`,
      `"${(e.category || '').replace(/"/g, '""')}"`,
      `"${e.expense_type || 'BUSINESS'}"`,
      `"${(e.reason || e.description || '').replace(/"/g, '""')}"`,
      Number(e.amount) || 0,
      `"${e.payment_method}"`,
      `"${(e.branch || '').replace(/"/g, '""')}"`,
      `"${(e.created_by || '').replace(/"/g, '""')}"`,
      `"${e.status || 'COMPLETED'}"`,
      `"${(e.note || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [
      `SAHAR.UZ KUNDALIK XARAJATLAR HISOBOTI`,
      `Davr: ${summary.periodLabel} (${period})`,
      `Jami xarajat: ${summary.kpis.totalAmount.toLocaleString()} so‘m, Xarajatlar soni: ${summary.kpis.count} ta`,
      '',
      headers.join(';'),
      ...rows.map((r) => r.join(';')),
    ].join('\r\n');

    // UTF-8 BOM for Excel Cyrillic/Uzbek support
    return '\uFEFF' + csvContent;
  }
}

export const dailyExpenseService = new DailyExpenseService();
export const expenseService = dailyExpenseService;
