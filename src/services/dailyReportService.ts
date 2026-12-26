import { db } from './database';
import {
  InboundReceipt,
  Supplier,
  SupplierPayment,
  AccountingPaymentMethod,
  UniversalPaymentCategory,
  SupplierPaymentSource,
} from '../types';
import { getTashkentDateString } from '../utils/tashkentDate';

export interface DailyReportFilters {
  startDate?: string;
  endDate?: string;
  supplierId?: string;
  supplierName?: string;
  paymentStatus?: string;
  invoiceNumber?: string;
  branch?: string;
}

export interface SupplierPeriodSummary {
  id: string;
  name: string;
  inn?: string;
  phone?: string;
  invoicesCount: number;
  totalItemsCount: number;
  uniqueProductsCount: number;
  totalPurchases: number;
  totalPaid: number;
  currentDebt: number;
  periodDebt: number;
  overdueDebt: number;
  lastReceiptDate?: string;
  receipts: InboundReceipt[];
  payments: SupplierPayment[];
}

export interface DailyReportPaymentSummaryRow {
  code: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';
  label: string;
  categoryName: string;
  amount: number;
  cashImpactText: string;
  cashImpact: boolean;
  notes?: string;
  newDebt?: number;
  paidDebt?: number;
  remainingDebt?: number;
}

export interface DayClosingValidation {
  allInvoicesConfirmed: boolean;
  paymentMethodsValidated: boolean;
  cashMatchesExpense: boolean;
  klikPerRecordedCorrectly: boolean;
  uyDeductedFromOldBalance: boolean;
  discrepancies: string[];
  canCloseDay: boolean;
  isClosed: boolean;
  closedAt?: string;
  closedBy?: string;
  closingCashCalculated?: number;
}

export interface DailyReportData {
  period: {
    startDate: string;
    endDate: string;
    today: string;
  };
  kpis: {
    totalInboundCost: number;
    totalPaid: number;
    newDebt: number;
    totalOutstandingDebt: number;
    overdueDebt: number;
    suppliersCount: number;
    invoicesCount: number;
    totalItemsCount: number;
    totalWeightKg: number;
    kasTotal: number;
    klikTotal: number;
    perTotal: number;
    uyTotal: number;
    qarzTotal: number;
    debtsPaidToday: number;
    remainingSupplierDebt: number;
    dailyCashIncome: number;
    dailyCashExpense: number;
    openingCashBalance: number;
    closingCashBalance: number;
  };
  paymentSourceBreakdown: Record<string, number>;
  paymentMethodRows: DailyReportPaymentSummaryRow[];
  supplierSummaries: SupplierPeriodSummary[];
  invoices: InboundReceipt[];
  payments: SupplierPayment[];
  dayClosing?: DayClosingValidation;
}

export interface PaySupplierDebtInput {
  supplierId: string;
  inboundReceiptId?: string;
  amount: number;
  paymentMethod?: AccountingPaymentMethod;
  sourceType: UniversalPaymentCategory | SupplierPaymentSource;
  date?: string;
  note?: string;
}

class DailyReportService {
  private getAuthHeaders(): HeadersInit {
    const token =
      (typeof window !== 'undefined' &&
        (localStorage.getItem('sahar_admin_auth_token') ||
          localStorage.getItem('sahar_admin_token') ||
          sessionStorage.getItem('sahar_admin_auth_token'))) ||
      '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  /**
   * Fetch daily / period report from authoritative backend API
   */
  public async getDailyReport(filters: DailyReportFilters): Promise<{ success: boolean; report?: DailyReportData; error?: string }> {
    try {
      const query = new URLSearchParams();
      if (filters.startDate) query.set('startDate', filters.startDate);
      if (filters.endDate) query.set('endDate', filters.endDate);
      if (filters.supplierId) query.set('supplierId', filters.supplierId);
      if (filters.supplierName) query.set('supplierName', filters.supplierName);
      if (filters.paymentStatus) query.set('paymentStatus', filters.paymentStatus);
      if (filters.invoiceNumber) query.set('invoiceNumber', filters.invoiceNumber);
      if (filters.branch) query.set('branch', filters.branch);

      const res = await fetch(`/api/admin/reports/daily?${query.toString()}`, {
        method: 'GET',
        headers: this.getAuthHeaders(),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success && data.report) {
        return { success: true, report: data.report };
      }

      // Fallback to local DB calculation if backend route temporarily unavailable
      const localReport = db.getDailyReport(filters);
      return { success: true, report: localReport as DailyReportData };
    } catch (err: any) {
      console.warn('[dailyReportService.getDailyReport Error, fallback to local]', err);
      try {
        const localReport = db.getDailyReport(filters);
        return { success: true, report: localReport as DailyReportData };
      } catch (localErr: any) {
        return { success: false, error: err?.message || 'Hisobotni yuklashda xatolik yuz berdi' };
      }
    }
  }

  /**
   * Pay / settle supplier debt (Qarzni yopish)
   */
  public async payDebt(input: PaySupplierDebtInput): Promise<{
    success: boolean;
    payment?: SupplierPayment;
    supplier?: Supplier;
    receipt?: InboundReceipt;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/admin/supplier-ledger/pay-debt', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(input),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
          window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          window.dispatchEvent(new CustomEvent('sahar:daily-cash-updated'));
        }
        return {
          success: true,
          payment: data.payment,
          supplier: data.supplier,
          receipt: data.receipt,
        };
      }

      return { success: false, error: data.error || 'Qarzni yopishda xatolik yuz berdi' };
    } catch (err: any) {
      console.error('[dailyReportService.payDebt Error]', err);
      // Fallback to local db.paySupplierDebt
      try {
        const res = db.paySupplierDebt(input);
        return { success: true, ...res };
      } catch (dbErr: any) {
        return { success: false, error: err.message || dbErr.message || 'Tarmoq xatoligi' };
      }
    }
  }

  /**
   * Fetch all open debts (Suppliers & Invoices)
   */
  public async getDebts(): Promise<{
    success: boolean;
    today?: string;
    suppliers?: Supplier[];
    invoices?: InboundReceipt[];
    error?: string;
  }> {
    try {
      const res = await fetch('/api/admin/supplier-ledger/debts', {
        method: 'GET',
        headers: this.getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return {
          success: true,
          today: data.today,
          suppliers: data.suppliers,
          invoices: data.invoices,
        };
      }
      return { success: false, error: data.error };
    } catch (err: any) {
      console.warn('[dailyReportService.getDebts Error]', err);
      const today = getTashkentDateString();
      const suppliers = db.getSuppliers().filter((s) => (s.current_debt || 0) > 0);
      const invoices = db.getInboundReceipts().filter((r) => r.status !== 'REVERSED' && (r.remainingDebt || 0) > 0);
      return { success: true, today, suppliers, invoices };
    }
  }

  /**
   * Close the business day (Kunni yopish - Section 10)
   */
  public async closeDay(params: {
    date: string;
    actualCash?: number;
    actualClosingCash?: number;
    notes?: string;
    closingNotes?: string;
  }): Promise<{ success: boolean; validation?: DayClosingValidation; message?: string; closing?: any; error?: string }> {
    try {
      const payload = {
        date: params.date,
        actualCash: params.actualCash ?? params.actualClosingCash,
        notes: params.notes ?? params.closingNotes,
      };
      const res = await fetch('/api/admin/reports/daily/close-day', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:daily-cash-updated'));
        }
        return { success: true, validation: data.validation, message: data.message, closing: data.closing };
      }
      return { success: false, error: data.error || 'Kunni yopishda xatolik yuz berdi' };
    } catch (err: any) {
      console.error('[dailyReportService.closeDay Error]', err);
      return { success: false, error: err.message || 'Tarmoq xatoligi' };
    }
  }

  /**
   * Edit invoice / inbound receipt with audit logging (Tahrirlash - Section 8)
   */
  public async editInvoice(
    invoiceId: string,
    updates: any,
    reason: string
  ): Promise<{ success: boolean; receipt?: InboundReceipt; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/inbound/${invoiceId}`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ ...updates, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
          window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          window.dispatchEvent(new CustomEvent('sahar:daily-cash-updated'));
        }
        return { success: true, receipt: data.receipt };
      }
      return { success: false, error: data.error || 'Nakladnoyni tahrirlashda xatolik yuz berdi' };
    } catch (err: any) {
      console.error('[dailyReportService.editInvoice Error]', err);
      return { success: false, error: err.message || 'Tarmoq xatoligi' };
    }
  }

  /**
   * Export Daily Report to CSV and trigger browser download
   */
  public exportToCsv(report: DailyReportData): void {
    let csv = '\uFEFF'; // UTF-8 BOM
    csv += 'SAHAR.UZ — KUNLIK HISOBOT VA FIRMALAR BILAN HISOB-KITOB\n';
    csv += `Davr:,"${report.period.startDate} dan ${report.period.endDate} gacha"\n`;
    csv += `Bugungi sana:,"${report.period.today}"\n\n`;

    csv += 'ASOSIY KO‘RSATKICHLAR (KPI)\n';
    csv += 'Ko‘rsatkich,Qiymat (so‘m)\n';
    csv += `"Jami tovar kirimi",${report.kpis.totalInboundCost}\n`;
    csv += `"Jami to‘langan summa",${report.kpis.totalPaid}\n`;
    csv += `"Yangi qarzdorlik",${report.kpis.newDebt}\n`;
    csv += `"Jami ochiq qarzdorlik",${report.kpis.totalOutstandingDebt}\n`;
    csv += `"Muddati o‘tgan qarzdorlik",${report.kpis.overdueDebt}\n`;
    csv += `"Yetkazib beruvchi firmalar soni",${report.kpis.suppliersCount}\n`;
    csv += `"Nakladnoylar soni",${report.kpis.invoicesCount}\n\n`;

    csv += 'FIRMALAR BO‘YICHA HISOBOT\n';
    csv += 'Firma nomi,STIR (INN),Telefon,Nakladnoylar soni,Jami mahsulotlar (dona/kg),Noyob tovarlar,Jami xarid (so‘m),To‘langan (so‘m),Amaldagi jami qarz (so‘m),Muddati o‘tgan qarz (so‘m),Oxirgi qabul sanasi\n';
    report.supplierSummaries.forEach((s) => {
      csv += `"${s.name}","${s.inn || ''}","${s.phone || ''}",${s.invoicesCount},${s.totalItemsCount},${s.uniqueProductsCount},${s.totalPurchases},${s.totalPaid},${s.currentDebt},${s.overdueDebt},"${s.lastReceiptDate || ''}"\n`;
    });
    csv += '\n';

    csv += 'NAKLADNOYLAR RO‘YXATI\n';
    csv += 'Nakladnoy №,Kirim kodi,Firma,Qabul sanasi,Filial,Tovar soni,Jami summa (so‘m),To‘langan (so‘m),Qolgan qarz (so‘m),To‘lov holati,To‘lov muddati\n';
    report.invoices.forEach((inv) => {
      csv += `"${inv.invoiceNumber || ''}","${inv.receiptNumber}","${inv.supplier || ''}","${inv.arrivalDate}","${inv.branch}",${inv.totalItemsCount},${inv.totalCostAmount},${inv.paidAmount || 0},${inv.remainingDebt || 0},"${inv.paymentStatus || 'CREDIT'}","${inv.dueDate || ''}"\n`;
    });
    csv += '\n';

    if (Array.isArray(report.payments) && report.payments.length > 0) {
      csv += 'TO‘LOVLAR TARIXI\n';
      csv += 'To‘lov ID,Firma,Summa (so‘m),To‘lov usuli,Manba,Sana,Vaqt,Kassa ta’siri,Izoh,Kassir\n';
      report.payments.forEach((p) => {
        csv += `"${p.id}","${p.supplier_name}",${p.amount},"${p.payment_method}","${p.source_type}","${p.date}","${p.time || ''}","${p.cash_impact ? 'Kassadan chiqim' : 'Kassaga daxlsiz'}","${(p.note || '').replace(/"/g, '""')}","${p.created_by || ''}"\n`;
      });
    }

    const filename = `sahar_kunlik_hisobot_${report.period.startDate}_${report.period.endDate}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });

    // iOS WebKit & Telegram WebApp share support
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).canShare && typeof File !== 'undefined') {
        const file = new File([blob], filename, { type: 'text/csv' });
        if ((navigator as any).canShare({ files: [file] })) {
          (navigator as any).share({
            files: [file],
            title: 'SAHAR.UZ Kunlik hisobot',
            text: `SAHAR.UZ Kunlik hisobot (${report.period.startDate} - ${report.period.endDate})`,
          }).catch(() => {
            this.downloadBlobViaAnchor(blob, filename);
          });
          return;
        }
      }
    } catch (shareErr) {
      console.warn('[WebShare API failed, falling back to anchor download]', shareErr);
    }

    this.downloadBlobViaAnchor(blob, filename);
  }

  private downloadBlobViaAnchor(blob: Blob, filename: string): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      try {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch (cleanErr) {
        // Ignored
      }
    }, 2500);
  }
}

export const dailyReportService = new DailyReportService();
