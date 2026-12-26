import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Calendar,
  Search,
  Filter,
  DollarSign,
  Package,
  Building2,
  FileText,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  RefreshCw,
  Plus,
  ArrowUpRight,
  TrendingUp,
  CreditCard,
  Banknote,
  Coins,
  ChevronRight,
  ChevronDown,
  X,
  ExternalLink,
  ShieldCheck,
  Tag,
  ArrowRight,
  SlidersHorizontal,
  Edit3,
  Scale,
  Lock,
  Save,
  Layers,
  Info,
} from 'lucide-react';
import {
  DailyReportData,
  SupplierPeriodSummary,
  dailyReportService,
} from '../../../services/dailyReportService';
import {
  InboundReceipt,
  InboundReceiptItem,
  Supplier,
  SupplierPayment,
  AccountingPaymentMethod,
  UniversalPaymentCategory,
  SupplierPaymentSource,
} from '../../../types';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { calculateStandardSalePrice } from '../../../utils/saharWeightAndPricing';

interface DailyReportWorkspaceProps {
  onClose?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  isModal?: boolean;
}

export const DailyReportWorkspace: React.FC<DailyReportWorkspaceProps> = ({
  onClose,
  showToast: propShowToast,
  isModal = false,
}) => {
  const propShowToastRef = useRef(propShowToast);
  propShowToastRef.current = propShowToast;

  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      if (propShowToastRef.current) propShowToastRef.current(msg, type);
    },
    []
  );

  const today = getTashkentDateString();

  // Date Filters
  const [dateRangePreset, setDateRangePreset] = useState<'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom'>('today');
  const [startDate, setStartDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>(today);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState<string>('ALL');
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');

  // Active Tab: 'suppliers' | 'invoices' | 'payments'
  const [activeTab, setActiveTab] = useState<'suppliers' | 'invoices' | 'payments'>('suppliers');

  // Loading & Action states
  const [isLoading, setIsLoading] = useState(false);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const isLoadingRef = useRef(false);
  const [reportData, setReportData] = useState<DailyReportData | null>(null);

  // Modals & Drawers
  const [selectedSupplierDetails, setSelectedSupplierDetails] = useState<SupplierPeriodSummary | null>(null);
  const [selectedInvoiceDetails, setSelectedInvoiceDetails] = useState<InboundReceipt | null>(null);

  // Pay Debt Modal state
  const [isPayDebtModalOpen, setIsPayDebtModalOpen] = useState(false);
  const [payDebtSupplierId, setPayDebtSupplierId] = useState('');
  const [payDebtReceiptId, setPayDebtReceiptId] = useState('');
  const [payDebtAmount, setPayDebtAmount] = useState<number | ''>('');
  const [payDebtSourceType, setPayDebtSourceType] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [payDebtDate, setPayDebtDate] = useState<string>(today);
  const [payDebtNote, setPayDebtNote] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  // Edit Invoice Modal state (Section 8)
  const [selectedInvoiceForEdit, setSelectedInvoiceForEdit] = useState<InboundReceipt | null>(null);
  const [editArrivalDate, setEditArrivalDate] = useState<string>(today);
  const [editInvoiceNumber, setEditInvoiceNumber] = useState<string>('');
  const [editSupplier, setEditSupplier] = useState<string>('');
  const [editItems, setEditItems] = useState<InboundReceiptItem[]>([]);
  const [editKasAmount, setEditKasAmount] = useState<number>(0);
  const [editKlikAmount, setEditKlikAmount] = useState<number>(0);
  const [editPerAmount, setEditPerAmount] = useState<number>(0);
  const [editUyAmount, setEditUyAmount] = useState<number>(0);
  const [editQarzAmount, setEditQarzAmount] = useState<number>(0);
  const [editReason, setEditReason] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Day Closing Modal state (Section 10)
  const [isDayClosingModalOpen, setIsDayClosingModalOpen] = useState<boolean>(false);
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [dayClosingNotes, setDayClosingNotes] = useState<string>('');
  const [isClosingDay, setIsClosingDay] = useState<boolean>(false);

  // Apply Date Preset
  const handleSelectPreset = (preset: 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom') => {
    setDateRangePreset(preset);
    const now = new Date();
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === 'yesterday') {
      const y = new Date(Date.now() - 86400000);
      const yStr = y.toISOString().slice(0, 10);
      setStartDate(yStr);
      setEndDate(yStr);
    } else if (preset === 'this_week') {
      const day = now.getDay() || 7;
      const monday = new Date(now);
      monday.setDate(now.getDate() - day + 1);
      setStartDate(monday.toISOString().slice(0, 10));
      setEndDate(today);
    } else if (preset === 'this_month') {
      const firstDay = `${today.slice(0, 7)}-01`;
      setStartDate(firstDay);
      setEndDate(today);
    }
  };

  // Fetch Report Data with debouncing & prevention of duplicate requests
  const loadReport = useCallback(
    async (isSilent = false) => {
      if (isLoadingRef.current) return;
      isLoadingRef.current = true;
      setIsLoading(true);
      try {
        const res = await dailyReportService.getDailyReport({
          startDate,
          endDate,
          supplierId: selectedSupplierId || undefined,
          paymentStatus: selectedPaymentStatus !== 'ALL' ? selectedPaymentStatus : undefined,
          branch: selectedBranch !== 'ALL' ? selectedBranch : undefined,
        });

        if (res.success && res.report) {
          setReportData(res.report);
        } else {
          if (!isSilent) showToast(res.error || 'Hisobotni yuklab bo‘lmadi', 'error');
        }
      } catch (err: any) {
        if (!isSilent) showToast('Xatolik: ' + err.message, 'error');
      } finally {
        setIsLoading(false);
        isLoadingRef.current = false;
      }
    },
    [startDate, endDate, selectedSupplierId, selectedPaymentStatus, selectedBranch, showToast]
  );

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  // Synchronize when financial or inventory events occur in other tabs
  useEffect(() => {
    const handleSync = () => {
      loadReport(true);
    };
    window.addEventListener('sahar:inventory-updated', handleSync);
    window.addEventListener('sahar:daily-cash-updated', handleSync);
    return () => {
      window.removeEventListener('sahar:inventory-updated', handleSync);
      window.removeEventListener('sahar:daily-cash-updated', handleSync);
    };
  }, [loadReport]);

  // Manual Refresh Handler
  const handleManualRefresh = async () => {
    if (isManualRefreshing || isLoading) return;
    setIsManualRefreshing(true);
    try {
      const res = await dailyReportService.getDailyReport({
        startDate,
        endDate,
        supplierId: selectedSupplierId || undefined,
        paymentStatus: selectedPaymentStatus !== 'ALL' ? selectedPaymentStatus : undefined,
        branch: selectedBranch !== 'ALL' ? selectedBranch : undefined,
      });

      if (res.success && res.report) {
        setReportData(res.report);
        showToast('✅ Hisobot ma’lumotlari muvaffaqiyatli yangilandi', 'success');
      } else {
        showToast(res.error || 'Hisobotni yangilab bo‘lmadi', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + (err?.message || 'Serverga ulanib bo‘lmadi'), 'error');
    } finally {
      setIsManualRefreshing(false);
    }
  };

  // CSV Export Handler
  const handleExportCsv = () => {
    if (!reportData) {
      showToast('Eksport qilish uchun hisobot ma’lumotlari mavjud emas', 'warning');
      return;
    }
    setIsExporting(true);
    try {
      dailyReportService.exportToCsv(reportData);
      showToast('✅ Hisobot Excel / CSV formatida yuklab olindi', 'success');
    } catch (err: any) {
      console.error('[Export CSV Error]', err);
      showToast('Eksport xatoligi: ' + (err?.message || 'Faylni yuklab bo‘lmadi'), 'error');
    } finally {
      setTimeout(() => setIsExporting(false), 1000);
    }
  };

  // Print Handler
  const handlePrint = () => {
    const isTg = typeof window !== 'undefined' && Boolean((window as any).Telegram?.WebApp?.initData);
    if (isTg) {
      showToast('Telegram Mini App ichida chop etish cheklangan. Hisobotni Excel / CSV orqali yuklab oling.', 'info');
      return;
    }
    try {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      } else {
        showToast('Chop etish funksiyasi brauzerda qo‘llab-quvvatlanmadi. Excel / CSV yuklab oling.', 'warning');
      }
    } catch (e: any) {
      showToast('Chop etishda xatolik: ' + (e?.message || 'Amal bajarilmadi'), 'error');
    }
  };

  // Open Pay Debt Modal prefilled
  const handleOpenPayDebt = (supplierId: string, receiptId?: string, defaultAmount?: number) => {
    setPayDebtSupplierId(supplierId);
    setPayDebtReceiptId(receiptId || '');
    setPayDebtAmount(defaultAmount || '');
    setPayDebtDate(today);
    setPayDebtNote(receiptId ? `Hujjat uchun to‘lov` : `Qarzni yopish`);
    setIsPayDebtModalOpen(true);
  };

  // Submit Pay Debt
  const handleSubmitPayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebtSupplierId) {
      showToast('Firmani tanlang', 'warning');
      return;
    }
    const amt = Number(payDebtAmount);
    if (!amt || amt <= 0) {
      showToast('To‘lov summasini musbat sonda kiriting', 'warning');
      return;
    }

    setIsSubmittingPayment(true);
    try {
      const res = await dailyReportService.payDebt({
        supplierId: payDebtSupplierId,
        inboundReceiptId: payDebtReceiptId || undefined,
        amount: amt,
        sourceType: payDebtSourceType,
        date: payDebtDate,
        note: payDebtNote,
      });

      if (res.success) {
        showToast(`✅ Qarz to‘lovi muvaffaqiyatli saqlandi: ${amt.toLocaleString()} so‘m!`, 'success');
        setIsPayDebtModalOpen(false);
        setPayDebtAmount('');
        setPayDebtReceiptId('');
        loadReport();
      } else {
        showToast(res.error || 'Qarzni to‘lashda xatolik', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Open Edit Invoice Modal (Section 8)
  const handleOpenEditInvoice = (inv: InboundReceipt) => {
    setSelectedInvoiceForEdit(inv);
    setEditArrivalDate(inv.arrivalDate || today);
    setEditInvoiceNumber(inv.invoiceNumber || '');
    setEditSupplier(inv.supplier || '');
    setEditItems(JSON.parse(JSON.stringify(inv.items || [])));
    setEditKasAmount(inv.kasAmount ?? (inv.paymentStatus === 'PAID' ? inv.paidAmount || 0 : 0));
    setEditKlikAmount(inv.klikAmount ?? 0);
    setEditPerAmount(inv.perAmount ?? 0);
    setEditUyAmount(inv.uyAmount ?? 0);
    setEditQarzAmount(inv.qarzAmount ?? (inv.remainingDebt ?? 0));
    setEditReason('');
  };

  // Save Edit Invoice (Section 8)
  const handleSaveEditInvoice = async () => {
    if (!selectedInvoiceForEdit) return;
    if (!editReason.trim()) {
      showToast('Iltimos, tahrirlash sababini ko‘rsating (audit uchun majburiy)', 'warning');
      return;
    }

    setIsSavingEdit(true);
    try {
      const updates = {
        arrivalDate: editArrivalDate,
        invoiceNumber: editInvoiceNumber,
        supplier: editSupplier,
        items: editItems,
        kasAmount: Number(editKasAmount) || 0,
        klikAmount: Number(editKlikAmount) || 0,
        perAmount: Number(editPerAmount) || 0,
        uyAmount: Number(editUyAmount) || 0,
        qarzAmount: Number(editQarzAmount) || 0,
      };

      const res = await dailyReportService.editInvoice(
        selectedInvoiceForEdit.id,
        updates,
        editReason.trim()
      );

      if (res.success) {
        showToast('✅ Nakladnoy muvaffaqiyatli tahrirlandi va kassa/qarzlar qayta hisoblandi!', 'success');
        setSelectedInvoiceForEdit(null);
        loadReport();
      } else {
        showToast(res.error || 'Nakladnoyni tahrirlashda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Open Day Closing Modal (Section 10)
  const handleOpenDayClosing = () => {
    setActualCashInput(reportData?.kpis.closingCashBalance ? String(reportData.kpis.closingCashBalance) : '');
    setDayClosingNotes('');
    setIsDayClosingModalOpen(true);
  };

  // Submit Day Closing
  const handleCloseDaySubmit = async () => {
    setIsClosingDay(true);
    try {
      const actualNum = actualCashInput !== '' ? Number(actualCashInput) : undefined;
      const res = await dailyReportService.closeDay({
        date: startDate,
        actualCash: actualNum,
        notes: dayClosingNotes,
      });

      if (res.success) {
        showToast(`✅ ${startDate} sanasi bo‘yicha kun rasman muvaffaqiyatli yopildi!`, 'success');
        setIsDayClosingModalOpen(false);
        loadReport();
      } else {
        showToast(res.error || 'Kunni yopishda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsClosingDay(false);
    }
  };

  // Filtered Suppliers for tab 1
  const filteredSuppliers = useMemo(() => {
    if (!reportData) return [];
    let list = reportData.supplierSummaries;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.inn && s.inn.toLowerCase().includes(q)) ||
          (s.phone && s.phone.includes(q))
      );
    }
    return list;
  }, [reportData, searchQuery]);

  // Filtered Invoices for tab 2
  const filteredInvoices = useMemo(() => {
    if (!reportData) return [];
    let list = reportData.invoices;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (inv) =>
          (inv.supplier && inv.supplier.toLowerCase().includes(q)) ||
          (inv.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(q)) ||
          inv.receiptNumber.toLowerCase().includes(q) ||
          inv.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    }
    return list;
  }, [reportData, searchQuery]);

  // Filtered Payments for tab 3
  const filteredPayments = useMemo(() => {
    if (!reportData) return [];
    let list = reportData.payments;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.supplier_name.toLowerCase().includes(q) ||
          (p.note && p.note.toLowerCase().includes(q)) ||
          (p.created_by && p.created_by.toLowerCase().includes(q))
      );
    }
    return list;
  }, [reportData, searchQuery]);

  // Target Supplier in Pay Modal for debt checks
  const targetSupplierForPay = useMemo(() => {
    if (!reportData || !payDebtSupplierId) return null;
    return reportData.supplierSummaries.find((s) => s.id === payDebtSupplierId) || null;
  }, [reportData, payDebtSupplierId]);

  const targetReceiptForPay = useMemo(() => {
    if (!reportData || !payDebtReceiptId) return null;
    return reportData.invoices.find((r) => r.id === payDebtReceiptId) || null;
  }, [reportData, payDebtReceiptId]);

  return (
    <div className="w-full h-full flex flex-col min-h-0 bg-slate-50 dark:bg-stone-950 text-slate-800 dark:text-stone-100 font-sans overflow-hidden print:h-auto print:overflow-visible print:bg-white print:text-black">
      {/* PRINT-ONLY BUSINESS HEADER */}
      <div className="hidden print:block p-4 border-b-2 border-black">
        <h1 className="text-xl font-black text-black">SAHAR.UZ — Kunlik hisobot & Firmalar hisob-kitobi</h1>
        <p className="text-xs text-black mt-1">
          Davr: {startDate} dan {endDate} gacha | Bugungi sana: {today}
        </p>
      </div>

      {/* 1. TOP HEADER & ACTIONS - FIXED AT TOP */}
      <header className="shrink-0 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-slate-200 dark:border-stone-800 px-4 sm:px-6 py-3.5 shadow-xs z-30 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black text-lg shadow-md shadow-indigo-600/30 shrink-0">
              📊
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-heading font-black text-base sm:text-lg text-slate-900 dark:text-stone-100 tracking-tight">
                  Kunlik hisobot & Firmalar hisob-kitobi
                </h1>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                  Ledger & Debts
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-stone-400">
                Tovar kirimlari, to‘lovlar, qarzlar saldosi va kassa integratsiyasi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={handleOpenDayClosing}
              disabled={isLoading || !reportData}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 select-none ${
                reportData?.dayClosing?.isClosed
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
              title="Kunni yopish va kassa tekshiruvi (Section 10)"
            >
              <Lock className="w-4 h-4" />
              <span>{reportData?.dayClosing?.isClosed ? 'Kun yopilgan ✓' : 'Kunni yopish'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!reportData || isLoading || isExporting}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none"
              title="Hisobotni Excel / CSV formatida yuklab olish"
            >
              <Download className={`w-4 h-4 ${isExporting ? 'animate-bounce text-emerald-200' : ''}`} />
              <span>{isExporting ? 'Yuklanmoqda...' : 'Excel / CSV'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isLoading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 select-none"
              title="Hisobotni chop etish"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Chop etish</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isLoading || isManualRefreshing}
              className="p-2 bg-slate-100 hover:bg-slate-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-300 rounded-xl transition-all cursor-pointer disabled:opacity-50 select-none"
              title="Hisobot ma’lumotlarini yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isManualRefreshing || isLoading ? 'animate-spin text-indigo-600' : ''}`} />
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 hover:bg-slate-100 dark:hover:bg-stone-800 text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* 2. DATE PRESETS & CONTROLS */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 mt-3 border-t border-slate-100 dark:border-stone-800/80">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'today', label: 'Bugun' },
              { id: 'yesterday', label: 'Kecha' },
              { id: 'this_week', label: 'Bu hafta' },
              { id: 'this_month', label: 'Bu oy' },
              { id: 'custom', label: 'Maxsus sana' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  dateRangePreset === p.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-600 dark:text-stone-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-stone-800 px-3 py-1 rounded-xl border border-slate-200/80 dark:border-stone-700">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDateRangePreset('custom');
                }}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-hidden"
              />
              <span className="text-slate-400 text-xs">➔</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDateRangePreset('custom');
                }}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-hidden"
              />
            </div>
          </div>
        </div>
      </header>

      {/* 2. SCROLLABLE MAIN CONTAINER (Smooth vertical touch scrolling on mobile) */}
      <main
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 sm:p-6 pb-28 md:pb-10 max-w-7xl mx-auto w-full space-y-5 print:overflow-visible print:p-0 print:space-y-4"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y',
        }}
      >
        {/* 3. KPI CARDS (Section 7.1) */}
        <section className="space-y-3">
          {/* Row 1: Asosiy kirim va qarzlar ko‘rsatkichlari */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Card 1: Jami tovar kirimi */}
            <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-stone-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Jami tovar kirimi</span>
                <div className="w-7 h-7 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
              </div>
              <div className="font-heading font-black text-lg sm:text-xl text-slate-900 dark:text-stone-100 font-mono">
                {(reportData?.kpis.totalInboundCost || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-1.5 font-medium">
                <span>{reportData?.kpis.invoicesCount || 0} ta nakladnoy</span>
                <span>•</span>
                <span>{reportData?.kpis.totalItemsCount || 0} ta tovar</span>
                {(reportData?.kpis.totalWeightKg || 0) > 0 && (
                  <>
                    <span>•</span>
                    <span className="text-indigo-600 dark:text-indigo-400 font-bold">⚖️ {(reportData?.kpis.totalWeightKg || 0).toLocaleString()} kg</span>
                  </>
                )}
              </div>
            </div>

            {/* Card 2: Jami to'langan summa */}
            <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-stone-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">To‘langan summa</span>
                <div className="w-7 h-7 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="font-heading font-black text-lg sm:text-xl text-emerald-600 font-mono">
                {(reportData?.kpis.totalPaid || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
              </div>
              <div className="text-[11px] text-emerald-600/80 mt-1">
                Kirim va qarz to‘lovlari
              </div>
            </div>

            {/* Card 3: Yangi qarzdorlik */}
            <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-stone-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Yangi qarzdorlik</span>
                <div className="w-7 h-7 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="font-heading font-black text-lg sm:text-xl text-amber-600 font-mono">
                {(reportData?.kpis.newDebt || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
              </div>
              <div className="text-[11px] text-amber-600/80 mt-1">
                Ushbu davrdagi nasiyalar
              </div>
            </div>

            {/* Card 4: Jami ochiq qarzdorlik */}
            <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-stone-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Jami ochiq qarz</span>
                <div className="w-7 h-7 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 flex items-center justify-center">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
              <div className="font-heading font-black text-lg sm:text-xl text-purple-600 font-mono">
                {(reportData?.kpis.totalOutstandingDebt || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
              </div>
              <div className="text-[11px] text-purple-600/80 mt-1">
                Barcha firmalar umumiy saldosi
              </div>
            </div>

            {/* Card 5: Muddati o'tgan qarzdorlik */}
            <div className="bg-white dark:bg-stone-900 border border-red-200 dark:border-red-900/60 rounded-2xl p-4 shadow-xs col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between text-red-500 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Muddati o‘tgan</span>
                <div className="w-7 h-7 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <div className="font-heading font-black text-lg sm:text-xl text-red-600 font-mono">
                {(reportData?.kpis.overdueDebt || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
              </div>
              <div className="text-[11px] text-red-500 mt-1 font-medium">
                To‘lov muddati yetib kelgan
              </div>
            </div>
          </div>

          {/* Row 2: To‘lov usullari bo‘yicha 5 ta asosiy ko‘rsatkich (KAS, KLIK, PER, UY, QARZ) */}
          {reportData && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {/* KAS */}
              <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono bg-emerald-600 text-white uppercase">KAS</span>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold">Kassadan</span>
                </div>
                <div className="font-mono font-black text-base text-emerald-800 dark:text-emerald-300 mt-1">
                  {(reportData.kpis.kasTotal || 0).toLocaleString()} <span className="text-[10px] font-normal">so‘m</span>
                </div>
                <div className="text-[10px] text-emerald-600 mt-0.5">Bugungi naqd kassa chiqimi</div>
              </div>

              {/* KLIK */}
              <div className="p-3 rounded-2xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono bg-purple-600 text-white uppercase">KLIK</span>
                  <span className="text-[10px] text-purple-700 dark:text-purple-400 font-bold">Click</span>
                </div>
                <div className="font-mono font-black text-base text-purple-800 dark:text-purple-300 mt-1">
                  {(reportData.kpis.klikTotal || 0).toLocaleString()} <span className="text-[10px] font-normal">so‘m</span>
                </div>
                <div className="text-[10px] text-purple-600 mt-0.5">Kassaga ta’sir qilmaydi</div>
              </div>

              {/* PER */}
              <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono bg-blue-600 text-white uppercase">PER</span>
                  <span className="text-[10px] text-blue-700 dark:text-blue-400 font-bold">Bank o‘tkazmasi</span>
                </div>
                <div className="font-mono font-black text-base text-blue-800 dark:text-blue-300 mt-1">
                  {(reportData.kpis.perTotal || 0).toLocaleString()} <span className="text-[10px] font-normal">so‘m</span>
                </div>
                <div className="text-[10px] text-blue-600 mt-0.5">Perechisleniye hisobi</div>
              </div>

              {/* UY */}
              <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono bg-amber-600 text-white uppercase">UY</span>
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold">Eski naqd</span>
                </div>
                <div className="font-mono font-black text-base text-amber-800 dark:text-amber-300 mt-1">
                  {(reportData.kpis.uyTotal || 0).toLocaleString()} <span className="text-[10px] font-normal">so‘m</span>
                </div>
                <div className="text-[10px] text-amber-600 mt-0.5">Oldingi qoldiqdan to‘langan</div>
              </div>

              {/* QARZ */}
              <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 shadow-2xs col-span-2 sm:col-span-1">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono bg-rose-600 text-white uppercase">QARZ</span>
                  <span className="text-[10px] text-rose-700 dark:text-rose-400 font-bold">Nasiya</span>
                </div>
                <div className="font-mono font-black text-base text-rose-800 dark:text-rose-300 mt-1">
                  {(reportData.kpis.qarzTotal || 0).toLocaleString()} <span className="text-[10px] font-normal">so‘m</span>
                </div>
                <div className="text-[10px] text-rose-600 mt-0.5">To‘lanishi kerak bo‘lgan qarz</div>
              </div>
            </div>
          )}

          {/* Row 3: Kunlik Naqd Kassa Qoldig‘i va Harakati (Section 4 & 7.1) */}
          {reportData && (
            <div className="p-3.5 rounded-2xl bg-slate-900 text-white shadow-xs">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5 mb-2.5">
                <div className="flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-emerald-400" />
                  <span className="font-black text-xs uppercase tracking-wider text-slate-200">
                    Kunlik Kassa Balansi (Naqd pul harakati)
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {reportData.period.startDate === reportData.period.endDate ? `${reportData.period.startDate} holatiga` : `${reportData.period.startDate} — ${reportData.period.endDate}`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-400 text-[11px]">Kun boshidagi kassa:</div>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">
                    {(reportData.kpis.openingCashBalance || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div>
                  <div className="text-emerald-400 text-[11px]">Naqd savdo tushumi (+):</div>
                  <div className="font-mono font-bold text-emerald-400 mt-0.5">
                    +{(reportData.kpis.dailyCashIncome || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div>
                  <div className="text-rose-400 text-[11px]">Kassa to‘lovlari chiqimi (-):</div>
                  <div className="font-mono font-bold text-rose-400 mt-0.5">
                    -{(reportData.kpis.dailyCashExpense || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Hisobiy yopilish qoldig‘i (=):</div>
                  <div className="font-mono font-black text-sm text-amber-300 mt-0.5">
                    {(reportData.kpis.closingCashBalance || 0).toLocaleString()} so‘m
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4. SECTION 7.2 STANDART TO‘LOV USULLARI JADVALI */}
        {reportData && Array.isArray(reportData.paymentMethodRows) && reportData.paymentMethodRows.length > 0 && (
          <section className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-indigo-600" />
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-stone-200">
                  Standart to‘lov usullari jadvali (Section 7.2)
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Moliyaviy ta’sir va kassa daxlsizligi qoidalari
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-stone-800/60 text-slate-500 dark:text-stone-400 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-stone-800">
                  <tr>
                    <th className="py-2.5 px-3">Kod & Nomi</th>
                    <th className="py-2.5 px-3">Kategoriya</th>
                    <th className="py-2.5 px-3 text-right">Summa (so‘m)</th>
                    <th className="py-2.5 px-3 text-center">Kassaga ta’siri</th>
                    <th className="py-2.5 px-3">Izoh va tushuntirish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-stone-800 font-medium">
                  {reportData.paymentMethodRows.map((row) => (
                    <tr key={row.code} className="hover:bg-slate-50/80 dark:hover:bg-stone-800/40 transition-colors">
                      <td className="py-2.5 px-3 font-bold flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-black text-[10px] uppercase ${
                            row.code === 'KAS'
                              ? 'bg-emerald-600 text-white'
                              : row.code === 'KLIK'
                              ? 'bg-purple-600 text-white'
                              : row.code === 'PER'
                              ? 'bg-blue-600 text-white'
                              : row.code === 'UY'
                              ? 'bg-amber-600 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {row.code}
                        </span>
                        <span className="text-slate-800 dark:text-stone-200">{row.label}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-stone-400">{row.categoryName}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-stone-100">
                        {row.amount.toLocaleString()} so‘m
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {row.cashImpact ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {row.cashImpactText}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-stone-800 dark:text-stone-400">
                            {row.cashImpactText}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 text-[11px]">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 5. SEARCH & FILTER CONTROLS (Requirement 3) */}
        <section className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Firma nomi, STIR, nakladnoy raqami yoki mahsulot bo‘yicha qidiruv..."
                className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-stone-800 rounded-xl text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-hidden border border-slate-200 dark:border-stone-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={selectedPaymentStatus}
                onChange={(e) => setSelectedPaymentStatus(e.target.value)}
                className="px-3 py-2 bg-slate-50 dark:bg-stone-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-stone-700 text-slate-700 dark:text-stone-300"
              >
                <option value="ALL">To‘lov holati: Barchasi</option>
                <option value="PAID">To‘liq to‘langan</option>
                <option value="PARTIALLY_PAID">Qisman to‘langan</option>
                <option value="CREDIT">Qarzga olingan</option>
                <option value="OVERDUE">🚨 Muddati o‘tgan</option>
              </select>

              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="px-3 py-2 bg-slate-50 dark:bg-stone-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-stone-700 text-slate-700 dark:text-stone-300"
              >
                <option value="ALL">Filial: Barchasi</option>
                <option value="Bosh do‘kon">Bosh do‘kon</option>
                <option value="2-filial">2-filial</option>
              </select>
            </div>
          </div>

          {/* TAB HEADERS */}
          <div className="flex border-b border-slate-200 dark:border-stone-800 pt-2 gap-2">
            {[
              { id: 'suppliers', label: '🏢 Firmalar bo‘yicha hisobot', count: filteredSuppliers.length },
              { id: 'invoices', label: '📦 Nakladnoylar ro‘yxati', count: filteredInvoices.length },
              { id: 'payments', label: '💸 To‘lovlar tarixi', count: filteredPayments.length },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === tab.id
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-stone-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 dark:bg-stone-800 text-slate-600 dark:text-stone-400">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 6. TAB 1: FIRMALAR BO'YICHA HISOBOT (Requirement 4) */}
        {activeTab === 'suppliers' && (
          <section className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden">
            {filteredSuppliers.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <Building2 className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-xs font-medium">Ushbu davrda yetkazib beruvchilar topilmadi</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-stone-800/60 text-slate-500 dark:text-stone-400 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-stone-800">
                    <tr>
                      <th className="py-3 px-4">Firma nomi</th>
                      <th className="py-3 px-3 text-center">Nakladnoylar</th>
                      <th className="py-3 px-3 text-center">Tovar soni</th>
                      <th className="py-3 px-3 text-right">Jami xarid</th>
                      <th className="py-3 px-3 text-right">To‘langan</th>
                      <th className="py-3 px-3 text-right">Amaldagi qarz</th>
                      <th className="py-3 px-3 text-right">Muddati o‘tgan</th>
                      <th className="py-3 px-3">Oxirgi qabul</th>
                      <th className="py-3 px-4 text-center">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800 font-medium">
                    {filteredSuppliers.map((sup) => (
                      <tr key={sup.id} className="hover:bg-slate-50/80 dark:hover:bg-stone-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 dark:text-stone-100">{sup.name}</div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                            {sup.inn && <span>STIR: {sup.inn}</span>}
                            {sup.phone && <span>Tel: {sup.phone}</span>}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-bold">{sup.invoicesCount} ta</td>
                        <td className="py-3 px-3 text-center font-mono">
                          {sup.totalItemsCount.toLocaleString()} dona
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-800 dark:text-stone-200">
                          {sup.totalPurchases.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">
                          {sup.totalPaid.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          {sup.currentDebt > 0 ? (
                            <span className="text-red-600">{sup.currentDebt.toLocaleString()} so‘m</span>
                          ) : (
                            <span className="text-emerald-600">0 so‘m</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {sup.overdueDebt > 0 ? (
                            <span className="text-red-600 font-bold bg-red-50 dark:bg-red-950/60 px-2 py-0.5 rounded-lg">
                              {sup.overdueDebt.toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-500 text-[11px]">
                          {sup.lastReceiptDate || '—'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedSupplierDetails(sup)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-stone-800 text-slate-700 dark:text-stone-300 rounded-lg text-xs font-bold cursor-pointer transition-colors"
                            >
                              Tafsilotlar
                            </button>
                            {sup.currentDebt > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenPayDebt(sup.id, undefined, sup.currentDebt)}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs transition-colors"
                              >
                                Qarzni yopish
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 7. TAB 2: NAKLADNOYLAR RO'YXATI (Requirement 5 & 6) */}
        {activeTab === 'invoices' && (
          <section className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden">
            {filteredInvoices.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <FileText className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-xs font-medium">Ushbu filtr bo‘yicha nakladnoylar topilmadi</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-stone-800/60 text-slate-500 dark:text-stone-400 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-stone-800">
                    <tr>
                      <th className="py-3 px-4">Nakladnoy № / Kod</th>
                      <th className="py-3 px-3">Firma</th>
                      <th className="py-3 px-3">Qabul sanasi</th>
                      <th className="py-3 px-3 text-center">Tovarlar</th>
                      <th className="py-3 px-3 text-center">Vazn</th>
                      <th className="py-3 px-3 text-right">Jami summa</th>
                      <th className="py-3 px-3 text-center">To‘lovlar (KAS / KLIK / PER / UY / QARZ)</th>
                      <th className="py-3 px-3 text-right">Qolgan qarz</th>
                      <th className="py-3 px-3 text-center">Holati</th>
                      <th className="py-3 px-3">To‘lov muddati</th>
                      <th className="py-3 px-4 text-center">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800 font-medium">
                    {filteredInvoices.map((inv) => {
                      const isOverdue = (inv.remainingDebt || 0) > 0 && inv.dueDate && inv.dueDate < today;
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-stone-100 font-mono">
                              {inv.invoiceNumber || inv.receiptNumber}
                            </div>
                            <div className="text-[10px] text-slate-400">{inv.receiptNumber}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-800 dark:text-stone-200">{inv.supplier || '—'}</span>
                          </td>
                          <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">{inv.arrivalDate}</td>
                          <td className="py-3 px-3 text-center font-bold font-mono">
                            {inv.items?.length || 0} xil ({inv.totalItemsCount || 0} dona)
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-[11px]">
                            {inv.totalWeightKg ? (
                              <span className="font-bold text-indigo-600 dark:text-indigo-400">⚖️ {inv.totalWeightKg} kg</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-800 dark:text-stone-200">
                            {inv.totalCostAmount.toLocaleString()} so‘m
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex flex-wrap items-center justify-center gap-1 max-w-[220px] mx-auto">
                              {inv.kasAmount ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" title="KAS: Naqd kassa chiqimi">
                                  KAS: {inv.kasAmount.toLocaleString()}
                                </span>
                              ) : null}
                              {inv.klikAmount ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300" title="KLIK: Click to‘lovi">
                                  KLIK: {inv.klikAmount.toLocaleString()}
                                </span>
                              ) : null}
                              {inv.perAmount ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300" title="PER: Bank o‘tkazmasi">
                                  PER: {inv.perAmount.toLocaleString()}
                                </span>
                              ) : null}
                              {inv.uyAmount ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" title="UY: Eski naqd qoldiq">
                                  UY: {inv.uyAmount.toLocaleString()}
                                </span>
                              ) : null}
                              {inv.qarzAmount ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" title="QARZ: Yetkazib beruvchiga qarz">
                                  QARZ: {inv.qarzAmount.toLocaleString()}
                                </span>
                              ) : null}
                              {!inv.kasAmount && !inv.klikAmount && !inv.perAmount && !inv.uyAmount && !inv.qarzAmount && (
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {inv.paidAmount ? `To‘langan: ${inv.paidAmount.toLocaleString()}` : 'Qarz'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            {(inv.remainingDebt || 0) > 0 ? (
                              <span className="text-red-600">{(inv.remainingDebt || 0).toLocaleString()} so‘m</span>
                            ) : (
                              <span className="text-emerald-600">0 so‘m</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                inv.paymentStatus === 'PAID'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                  : inv.paymentStatus === 'PARTIALLY_PAID'
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                                  : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                              }`}
                            >
                              {inv.paymentStatus === 'PAID'
                                ? 'To‘langan'
                                : inv.paymentStatus === 'PARTIALLY_PAID'
                                ? 'Qisman'
                                : 'Qarzga'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                            {inv.dueDate ? (
                              <span className={isOverdue ? 'text-red-600 font-bold bg-red-50 dark:bg-red-950/60 px-1.5 py-0.5 rounded' : ''}>
                                {inv.dueDate} {isOverdue && '⚠️'}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedInvoiceDetails(inv)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-stone-800 text-slate-700 dark:text-stone-300 rounded-lg text-xs font-bold cursor-pointer"
                                title="Batafsil ko‘rish"
                              >
                                Ko‘rish
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditInvoice(inv)}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 rounded-lg text-xs font-bold cursor-pointer border border-amber-200 dark:border-amber-800 flex items-center gap-1"
                                title="Nakladnoyni tahrirlash (Sana, tovarlar, vazn, to‘lov taqsimoti)"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Tahrirlash</span>
                              </button>
                              {(inv.remainingDebt || 0) > 0 && inv.supplierId && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPayDebt(inv.supplierId!, inv.id, inv.remainingDebt)}
                                  className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs"
                                  title="Qarzni to‘lash"
                                >
                                  To‘lash
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 8. TAB 3: TO'LOVLAR TARIXI (Requirement 6 & 7) */}
        {activeTab === 'payments' && (
          <section className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden">
            {filteredPayments.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <DollarSign className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-xs font-medium">Ushbu davrda firma to‘lovlari amalga oshirilmagan</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-stone-800/60 text-slate-500 dark:text-stone-400 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-stone-800">
                    <tr>
                      <th className="py-3 px-4">Sana va vaqt</th>
                      <th className="py-3 px-3">Firma</th>
                      <th className="py-3 px-3 text-right">Summa</th>
                      <th className="py-3 px-3 text-center">To‘lov manbasi</th>
                      <th className="py-3 px-3 text-center">Kassa ta’siri</th>
                      <th className="py-3 px-3">Mas’ul xodim</th>
                      <th className="py-3 px-4">Izoh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800 font-medium">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-stone-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono text-[11px]">
                          {p.date} <span className="text-slate-400">{p.time}</span>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-800 dark:text-stone-200">
                          {p.supplier_name}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 text-sm">
                          {p.amount.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-stone-800 text-slate-700 dark:text-stone-300">
                            {p.source_type}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {p.cash_impact ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                              Kassadan chiqdi
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                              Kassaga daxlsiz
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-500">{p.created_by || 'Admin'}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-stone-300">{p.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* ========================================================
          MODAL 1: PAY DEBT (QARZNI YOPISH - Requirement 6)
      ======================================================== */}
      {isPayDebtModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-stone-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
                  💳
                </div>
                <div>
                  <h3 className="font-heading font-black text-base text-slate-900 dark:text-stone-100">
                    Firma qarzini yopish (To‘lov)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {targetSupplierForPay?.name || 'Yetkazib beruvchi'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPayDebtModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Debt Balances Banner */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl">
                <span className="text-slate-500 text-[11px]">Firmaning jami qarzi:</span>
                <div className="font-mono font-black text-sm text-red-600 mt-0.5">
                  {(targetSupplierForPay?.currentDebt || 0).toLocaleString()} so‘m
                </div>
              </div>
              {targetReceiptForPay && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200/60">
                  <span className="text-amber-800 dark:text-amber-300 text-[11px]">Ushbu nakladnoy qarzi:</span>
                  <div className="font-mono font-black text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                    {(targetReceiptForPay.remainingDebt || 0).toLocaleString()} so‘m
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleSubmitPayDebt} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1 text-slate-700 dark:text-stone-300">
                  To‘lov summasi (so‘m) *
                </label>
                <input
                  type="number"
                  value={payDebtAmount}
                  onChange={(e) => setPayDebtAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Summani kiriting..."
                  max={targetReceiptForPay ? targetReceiptForPay.remainingDebt : targetSupplierForPay?.currentDebt}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-stone-700 font-mono font-black text-base text-slate-900 dark:text-stone-100 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  required
                />
                {/* Quick percentage buttons */}
                <div className="flex gap-1.5 mt-1.5">
                  {[
                    { label: '100% To‘liq yopish', pct: 1.0 },
                    { label: '50%', pct: 0.5 },
                    { label: '25%', pct: 0.25 },
                  ].map((btn, idx) => {
                    const maxAmt = targetReceiptForPay ? (targetReceiptForPay.remainingDebt || 0) : (targetSupplierForPay?.currentDebt || 0);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPayDebtAmount(Math.round(maxAmt * btn.pct))}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-stone-800 text-[10px] font-bold rounded-lg text-slate-600 dark:text-stone-400 cursor-pointer"
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1 text-slate-700 dark:text-stone-300">
                  To‘lov manbasi (Pul qayerdan beriladi?) *
                </label>
                <select
                  value={payDebtSourceType}
                  onChange={(e) => setPayDebtSourceType(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-stone-700 font-bold text-xs bg-white dark:bg-stone-800 text-slate-800 dark:text-stone-200"
                >
                  <option value="TODAY_CASH">🟢 Bugungi kassa naqdi (Kassadan chiqim qilinadi)</option>
                  <option value="OLD_CASH">💵 Kassadan tashqari naqd pul (Shaxsiy / Eski mablag‘)</option>
                  <option value="BANK_TRANSFER">🏦 Bank hisobidan (Perechisleniya)</option>
                  <option value="CLICK">📱 Click orqali</option>
                  <option value="HUMO">💳 HUMO karta orqali</option>
                  <option value="UZCARD">💳 Uzcard karta orqali</option>
                  <option value="TERMINAL">💳 Savdo terminali</option>
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  {payDebtSourceType === 'TODAY_CASH'
                    ? '⚠️ Ushbu summa bugungi kunlik kassa qoldig‘idan kamayadi.'
                    : 'ℹ️ Kassadan tashqari to‘lov jismoniy naqd tortmaga ta’sir qilmaydi.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-stone-300">Sana</label>
                  <input
                    type="date"
                    value={payDebtDate}
                    onChange={(e) => setPayDebtDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-stone-700 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-stone-300">Izoh</label>
                  <input
                    type="text"
                    value={payDebtNote}
                    onChange={(e) => setPayDebtNote(e.target.value)}
                    placeholder="Izoh kiritish..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-stone-700 text-xs"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsPayDebtModalOpen(false)}
                  className="px-4 py-2 font-bold text-slate-500 hover:text-slate-700 text-xs cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPayment}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl font-bold shadow-md text-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {isSubmittingPayment && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>TO‘LOVNI TASDIQLASH</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 2: SUPPLIER DETAILS & DRILLDOWN (Requirement 4)
      ======================================================== */}
      {selectedSupplierDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-stone-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
              <div>
                <h3 className="font-heading font-black text-lg text-slate-900 dark:text-stone-100">
                  {selectedSupplierDetails.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedSupplierDetails.inn ? `STIR: ${selectedSupplierDetails.inn} | ` : ''}
                  {selectedSupplierDetails.phone ? `Tel: ${selectedSupplierDetails.phone} | ` : ''}
                  Davrdagi nakladnoylar va qarz tafsilotlari
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSupplierDetails(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl">
                <span className="text-slate-400 text-[11px]">Jami xarid:</span>
                <div className="font-mono font-bold text-sm text-slate-800 dark:text-stone-200 mt-0.5">
                  {selectedSupplierDetails.totalPurchases.toLocaleString()} so‘m
                </div>
              </div>
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 rounded-xl">
                <span className="text-[11px]">To‘langan:</span>
                <div className="font-mono font-bold text-sm text-emerald-600 mt-0.5">
                  {selectedSupplierDetails.totalPaid.toLocaleString()} so‘m
                </div>
              </div>
              <div className="p-3 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 rounded-xl">
                <span className="text-[11px]">Qolgan qarz:</span>
                <div className="font-mono font-black text-sm text-red-600 mt-0.5">
                  {selectedSupplierDetails.currentDebt.toLocaleString()} so‘m
                </div>
              </div>
            </div>

            {/* Receipts from this supplier */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-500 tracking-wider">
                Davrdagi nakladnoylar ({selectedSupplierDetails.receipts.length} ta)
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-stone-800 border rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                {selectedSupplierDetails.receipts.map((r) => (
                  <div key={r.id} className="p-3 text-xs flex items-center justify-between hover:bg-slate-50">
                    <div>
                      <div className="font-bold text-slate-800 dark:text-stone-200 font-mono">
                        {r.invoiceNumber || r.receiptNumber}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Sana: {r.arrivalDate} | {r.items?.length || 0} xil tovar
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold">{r.totalCostAmount.toLocaleString()} so‘m</div>
                      <div className="text-[11px]">
                        {(r.remainingDebt || 0) > 0 ? (
                          <span className="text-red-600 font-bold">Qarz: {(r.remainingDebt || 0).toLocaleString()}</span>
                        ) : (
                          <span className="text-emerald-600 font-bold">To‘langan</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Payments history */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-500 tracking-wider">
                To‘lovlar tarixi ({selectedSupplierDetails.payments.length} ta)
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-stone-800 border rounded-2xl overflow-hidden max-h-40 overflow-y-auto">
                {selectedSupplierDetails.payments.map((p) => (
                  <div key={p.id} className="p-2.5 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold">{p.date}</span> — {p.note || 'To‘lov'}
                      <div className="text-[10px] text-slate-400">Manba: {p.source_type}</div>
                    </div>
                    <span className="font-mono font-bold text-emerald-600">
                      {p.amount.toLocaleString()} so‘m
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 flex justify-between items-center border-t border-slate-100 dark:border-stone-800">
              {selectedSupplierDetails.currentDebt > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleOpenPayDebt(selectedSupplierDetails.id, undefined, selectedSupplierDetails.currentDebt);
                    setSelectedSupplierDetails(null);
                  }}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Qarzni yopish
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedSupplierDetails(null)}
                className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold ml-auto cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 3: INVOICE DETAILS & ITEMS (Requirement 5)
      ======================================================== */}
      {selectedInvoiceDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-stone-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
              <div>
                <h3 className="font-heading font-black text-lg text-slate-900 dark:text-stone-100 font-mono">
                  {selectedInvoiceDetails.invoiceNumber || selectedInvoiceDetails.receiptNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedInvoiceDetails.supplier} | {selectedInvoiceDetails.arrivalDate} | {selectedInvoiceDetails.branch}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoiceDetails(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="p-3 bg-slate-50 dark:bg-stone-800 rounded-xl">
                <span className="text-slate-400 text-[11px]">Jami qiymati:</span>
                <div className="font-mono font-bold text-sm mt-0.5">
                  {selectedInvoiceDetails.totalCostAmount.toLocaleString()} so‘m
                </div>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-800 rounded-xl">
                <span className="text-[11px]">To‘langan:</span>
                <div className="font-mono font-bold text-sm mt-0.5">
                  {(selectedInvoiceDetails.paidAmount || 0).toLocaleString()} so‘m
                </div>
              </div>
              <div className="p-3 bg-red-50 text-red-800 rounded-xl">
                <span className="text-[11px]">Qolgan qarz:</span>
                <div className="font-mono font-black text-sm mt-0.5 text-red-600">
                  {(selectedInvoiceDetails.remainingDebt || 0).toLocaleString()} so‘m
                </div>
              </div>
            </div>

            {/* Items Table */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-500 tracking-wider">
                Mahsulotlar ro‘yxati ({selectedInvoiceDetails.items?.length || 0} xil)
              </h4>
              <div className="border border-slate-200 dark:border-stone-800 rounded-2xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-stone-800/80 text-[10px] uppercase font-bold text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Mahsulot</th>
                      <th className="py-2.5 px-3 text-center">Miqdori</th>
                      <th className="py-2.5 px-3 text-right">Kelish narxi</th>
                      <th className="py-2.5 px-3 text-right">Jami summa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800 font-medium">
                    {selectedInvoiceDetails.items?.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-800 dark:text-stone-200">{it.productName}</div>
                          {it.barcode && <div className="text-[10px] text-slate-400 font-mono">{it.barcode}</div>}
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-bold">
                          {it.quantity} {it.unit || 'dona'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-stone-300">
                          {it.costPrice.toLocaleString()} so‘m
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 dark:text-stone-100">
                          {(it.quantity * it.costPrice).toLocaleString()} so‘m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="pt-3 flex justify-between items-center border-t border-slate-100 dark:border-stone-800">
              {(selectedInvoiceDetails.remainingDebt || 0) > 0 && selectedInvoiceDetails.supplierId && (
                <button
                  type="button"
                  onClick={() => {
                    handleOpenPayDebt(
                      selectedInvoiceDetails.supplierId!,
                      selectedInvoiceDetails.id,
                      selectedInvoiceDetails.remainingDebt
                    );
                    setSelectedInvoiceDetails(null);
                  }}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Ushbu nakladnoy qarzini yopish
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedInvoiceDetails(null)}
                className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold ml-auto cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: EDIT INVOICE (TAHRIRLASH - SECTION 8)             */}
      {/* ======================================================== */}
      {selectedInvoiceForEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-3xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-amber-500/20">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base sm:text-lg text-slate-900 dark:text-stone-100">
                    Nakladnoyni tahrirlash #{selectedInvoiceForEdit.invoiceNumber || selectedInvoiceForEdit.receiptNumber}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ma’lumotlar, tovarlar ro‘yxati, vazn va to‘lov taqsimotini tahrirlash (Audit saqlanadi)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoiceForEdit(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-stone-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* General Info Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                  Qabul sanasi
                </label>
                <input
                  type="date"
                  value={editArrivalDate}
                  onChange={(e) => setEditArrivalDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs font-bold text-slate-900 dark:text-stone-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                  Nakladnoy raqami
                </label>
                <input
                  type="text"
                  value={editInvoiceNumber}
                  onChange={(e) => setEditInvoiceNumber(e.target.value)}
                  placeholder="№ 12345"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs font-bold text-slate-900 dark:text-stone-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                  Yetkazib beruvchi (Firma)
                </label>
                <input
                  type="text"
                  value={editSupplier}
                  onChange={(e) => setEditSupplier(e.target.value)}
                  placeholder="Firma nomi"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs font-bold text-slate-900 dark:text-stone-100"
                />
              </div>
            </div>

            {/* Items Table with Weight & Price editing */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Tovarlar va og‘irlik ({editItems.length} ta)</span>
                </h4>
                <span className="text-xs font-mono font-bold text-slate-500">
                  Jami vazn: {editItems.reduce((sum, it) => sum + (it.totalWeightKg || (it.boxWeightKg ? it.quantity * it.boxWeightKg : 0)), 0)} kg
                </span>
              </div>

              <div className="border border-slate-200 dark:border-stone-800 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-stone-800 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-stone-700">
                    <tr>
                      <th className="py-2 px-3">Mahsulot</th>
                      <th className="py-2 px-2 text-center">Miqdor (dona/quti)</th>
                      <th className="py-2 px-2 text-center">1 quti vazni (kg)</th>
                      <th className="py-2 px-2 text-center">Jami vazn (kg)</th>
                      <th className="py-2 px-2 text-right">Kelish narxi</th>
                      <th className="py-2 px-2 text-right">Sotish narxi</th>
                      <th className="py-2 px-3 text-right">Jami summa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-stone-800">
                    {editItems.map((it, idx) => {
                      const lineTotal = Math.round((Number(it.quantity) || 0) * (Number(it.costPrice) || 0));
                      const totalWeight = it.boxWeightKg ? Math.round((Number(it.quantity) || 0) * Number(it.boxWeightKg) * 100) / 100 : (it.totalWeightKg || 0);

                      return (
                        <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-stone-800/40">
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={it.productName}
                              onChange={(e) => {
                                const copy = [...editItems];
                                copy[idx].productName = e.target.value;
                                setEditItems(copy);
                              }}
                              className="w-full px-2 py-1 bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-lg text-xs font-bold"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="number"
                              step="any"
                              value={it.quantity}
                              onChange={(e) => {
                                const copy = [...editItems];
                                const val = parseFloat(e.target.value) || 0;
                                copy[idx].quantity = val;
                                copy[idx].lineTotal = Math.round(val * (copy[idx].costPrice || 0));
                                if (copy[idx].boxWeightKg) {
                                  copy[idx].totalWeightKg = Math.round(val * copy[idx].boxWeightKg! * 100) / 100;
                                }
                                setEditItems(copy);
                              }}
                              className="w-20 px-2 py-1 bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-lg text-xs font-mono text-center font-bold"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="kg"
                              value={it.boxWeightKg ?? ''}
                              onChange={(e) => {
                                const copy = [...editItems];
                                const val = parseFloat(e.target.value) || 0;
                                copy[idx].boxWeightKg = val;
                                copy[idx].totalWeightKg = Math.round((copy[idx].quantity || 0) * val * 100) / 100;
                                copy[idx].isWeightItem = val > 0;
                                setEditItems(copy);
                              }}
                              className="w-18 px-2 py-1 bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-lg text-xs font-mono text-center"
                            />
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold text-indigo-600">
                            {totalWeight > 0 ? `${totalWeight} kg` : '—'}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              value={it.costPrice}
                              onChange={(e) => {
                                const copy = [...editItems];
                                const val = parseFloat(e.target.value) || 0;
                                copy[idx].costPrice = val;
                                copy[idx].lineTotal = Math.round((copy[idx].quantity || 0) * val);
                                if (!copy[idx].salePrice || copy[idx].salePrice <= val) {
                                  copy[idx].salePrice = calculateStandardSalePrice(val, 30).roundedSalePrice;
                                }
                                setEditItems(copy);
                              }}
                              className="w-24 px-2 py-1 bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-lg text-xs font-mono text-right font-bold"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              value={it.salePrice || ''}
                              onChange={(e) => {
                                const copy = [...editItems];
                                copy[idx].salePrice = parseFloat(e.target.value) || 0;
                                setEditItems(copy);
                              }}
                              className="w-24 px-2 py-1 bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-lg text-xs font-mono text-right text-emerald-600 font-bold"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-black text-slate-800 dark:text-stone-200">
                            {lineTotal.toLocaleString()} so‘m
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment Splits Section (Section 5 & 8) */}
            {(() => {
              const itemsCostTotal = editItems.reduce((sum, it) => sum + (it.lineTotal || (it.quantity * it.costPrice)), 0);
              const allocatedTotal = (Number(editKasAmount) || 0) + (Number(editKlikAmount) || 0) + (Number(editPerAmount) || 0) + (Number(editUyAmount) || 0) + (Number(editQarzAmount) || 0);
              const diff = itemsCostTotal - allocatedTotal;

              return (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-stone-700 pb-2.5">
                    <div>
                      <span className="font-black text-xs uppercase tracking-wider text-slate-800 dark:text-stone-200 flex items-center gap-1.5">
                        <Banknote className="w-4 h-4 text-emerald-600" />
                        <span>To‘lov usullari taqsimoti (KAS, KLIK, PER, UY, QARZ)</span>
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Summalar aniq to‘lov kodi bo‘yicha ajratilishi shart
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditKasAmount(itemsCostTotal);
                          setEditKlikAmount(0);
                          setEditPerAmount(0);
                          setEditUyAmount(0);
                          setEditQarzAmount(0);
                        }}
                        className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold cursor-pointer"
                      >
                        Hammasi KAS
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditQarzAmount(itemsCostTotal);
                          setEditKasAmount(0);
                          setEditKlikAmount(0);
                          setEditPerAmount(0);
                          setEditUyAmount(0);
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold cursor-pointer"
                      >
                        To‘liq QARZ
                      </button>
                      {diff !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditQarzAmount((prev) => Math.max(0, prev + diff));
                          }}
                          className="px-2 py-1 rounded-lg bg-indigo-100 text-indigo-800 text-[10px] font-bold cursor-pointer"
                        >
                          Farqni QARZga (+{diff.toLocaleString()})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 5 Input Fields */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                        KAS (Naqd kassa chiqimi)
                      </label>
                      <input
                        type="number"
                        value={editKasAmount || ''}
                        onChange={(e) => setEditKasAmount(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-emerald-300 rounded-xl font-mono font-bold"
                      />
                      <span className="text-[9px] text-emerald-600 block mt-0.5">Kassadan chiqadi</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-purple-700 dark:text-purple-400 mb-1">
                        KLIK (Click to‘lovi)
                      </label>
                      <input
                        type="number"
                        value={editKlikAmount || ''}
                        onChange={(e) => setEditKlikAmount(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-purple-300 rounded-xl font-mono font-bold"
                      />
                      <span className="text-[9px] text-purple-600 block mt-0.5">Kassaga daxlsiz</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-blue-700 dark:text-blue-400 mb-1">
                        PER (Perechisleniye)
                      </label>
                      <input
                        type="number"
                        value={editPerAmount || ''}
                        onChange={(e) => setEditPerAmount(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-blue-300 rounded-xl font-mono font-bold"
                      />
                      <span className="text-[9px] text-blue-600 block mt-0.5">Bank hisobidan</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-1">
                        UY (Eski naqd pul)
                      </label>
                      <input
                        type="number"
                        value={editUyAmount || ''}
                        onChange={(e) => setEditUyAmount(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-amber-300 rounded-xl font-mono font-bold"
                      />
                      <span className="text-[9px] text-amber-600 block mt-0.5">Bugungi kassadan emas</span>
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] font-bold text-rose-700 dark:text-rose-400 mb-1">
                        QARZ (Yetkazib beruvchiga)
                      </label>
                      <input
                        type="number"
                        value={editQarzAmount || ''}
                        onChange={(e) => setEditQarzAmount(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-rose-300 rounded-xl font-mono font-bold"
                      />
                      <span className="text-[9px] text-rose-600 block mt-0.5">Qolgan qarzdorlik</span>
                    </div>
                  </div>

                  {/* Math Balance Check Card */}
                  <div className="flex items-center justify-between text-xs font-mono pt-2 border-t border-slate-200 dark:border-stone-700">
                    <span className="text-slate-600 dark:text-stone-400">
                      Jami tovarlar: <strong className="text-slate-900 dark:text-stone-100">{itemsCostTotal.toLocaleString()}</strong> so‘m
                    </span>
                    <span className="text-slate-600 dark:text-stone-400">
                      Taqsimlangan: <strong className="text-slate-900 dark:text-stone-100">{allocatedTotal.toLocaleString()}</strong> so‘m
                    </span>
                    <span className={diff === 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                      {diff === 0 ? '✓ To‘liq teng' : `Farq: ${diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()} so‘m`}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Mandatory Reason for Audit Log */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                Tahrirlash sababi (Audit log uchun majburiy) *
              </label>
              <textarea
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Masalan: Tovar kelish narxi va og‘irligi nakladnoy bo‘yicha qayta to‘g‘rilandi..."
                rows={2}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs text-slate-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setSelectedInvoiceForEdit(null)}
                className="px-4 py-2 font-bold text-slate-500 hover:text-slate-700 text-xs cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveEditInvoice}
                disabled={isSavingEdit || !editReason.trim()}
                className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingEdit ? 'Saqlanmoqda...' : 'Saqlash va qayta hisoblash'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: DAY CLOSING (KUNNI YOPISH - SECTION 10)           */}
      {/* ======================================================== */}
      {isDayClosingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-indigo-600/20">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base text-slate-900 dark:text-stone-100">
                    Kunni yopish va kassa tekshiruvi (Section 10)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sana: <strong className="text-slate-700 dark:text-stone-300 font-mono">{startDate}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDayClosingModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Calculations Card */}
            <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-2 text-xs">
              <div className="flex justify-between items-center text-slate-400">
                <span>Hisoblangan yopilish qoldig‘i:</span>
                <span className="font-mono font-black text-amber-300 text-base">
                  {(reportData?.kpis.closingCashBalance || 0).toLocaleString()} so‘m
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-400 border-t border-slate-800 pt-1.5">
                <span>Ochilish kassa: {(reportData?.kpis.openingCashBalance || 0).toLocaleString()}</span>
                <span>Naqd savdo (+): {(reportData?.kpis.dailyCashIncome || 0).toLocaleString()}</span>
                <span>KAS to‘lov (-): {(reportData?.kpis.dailyCashExpense || 0).toLocaleString()}</span>
              </div>
            </div>

            {/* Actual Cash Input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                Kassadagi haqiqiy sanab chiqilgan naqd pul (so‘m)
              </label>
              <input
                type="number"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                placeholder={String(reportData?.kpis.closingCashBalance || 0)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-stone-100"
              />
            </div>

            {/* Difference / Discrepancy feedback */}
            {actualCashInput !== '' && (() => {
              const expected = reportData?.kpis.closingCashBalance || 0;
              const actual = Number(actualCashInput) || 0;
              const diff = actual - expected;

              return (
                <div
                  className={`p-3 rounded-2xl border text-xs font-bold ${
                    diff === 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                  }`}
                >
                  {diff === 0 ? (
                    <span>✅ Kassa hisob-kitobi 100% to‘g‘ri keldi! (Farq yo‘q)</span>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="font-mono">
                        Farq: {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()} so‘m
                      </div>
                      <p className="text-[11px] font-normal">
                        {diff > 0 ? '⚠️ Kassada hisobdandagidan ko‘proq naqd pul mavjud.' : '⚠️ Kassada kamomad aniqlandi.'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Validation Checklist */}
            <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-stone-800 text-xs text-slate-600 dark:text-stone-400">
              <div className="font-bold text-slate-800 dark:text-stone-200 text-[11px] uppercase mb-1">
                Kun yopish tekshiruvi (Checklist)
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Barcha KAS to‘lovlari kunlik naqd kassa chiqimiga yozilgan</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>KLIK va PER to‘lovlari kassa daxlsizligida saqlangan</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>UY to‘lovlari oldingi qoldiqqa bog‘langan</span>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1">
                Kassir / Admin izohi (ixtiyoriy)
              </label>
              <input
                type="text"
                value={dayClosingNotes}
                onChange={(e) => setDayClosingNotes(e.target.value)}
                placeholder="Kun yopilishi bo‘yicha izoh..."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs text-slate-900 dark:text-stone-100"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setIsDayClosingModalOpen(false)}
                className="px-4 py-2 font-bold text-slate-500 hover:text-slate-700 text-xs cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleCloseDaySubmit}
                disabled={isClosingDay}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>{isClosingDay ? 'Yopilmoqda...' : 'Kunni rasman yopish'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
