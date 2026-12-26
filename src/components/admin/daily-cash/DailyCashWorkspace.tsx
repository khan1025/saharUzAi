import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Coins,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Calendar,
  Building2,
  User,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  Printer,
  Share2,
  Send,
  Copy,
  Plus,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  RefreshCw,
  Clock,
  CreditCard,
  Smartphone,
  Store,
  Truck,
  FileText,
  Check,
  ChevronRight,
  Info,
  Scale,
  Layers,
  ShoppingBag,
  X,
  ChevronDown,
  ChevronUp,
  Calculator,
  AlertTriangle,
  RotateCcw,
  Receipt,
  Download,
  CheckCircle,
  Trash2,
  Eye,
  BookOpen,
} from 'lucide-react';
import { isSuperAdminIdentity } from '../../../types';
import { db } from '../../../services/database';
import {
  dailyCashService,
  DailyCashSummary,
  DailyCashOperation,
} from '../../../services/dailyCashService';
import {
  Supplier,
  SupplierPayment,
  SupplierPaymentSource,
  AccountingPaymentMethod,
  UniversalPaymentCategory,
  InboundPaymentStatus,
  InboundReceipt,
  BreadReceiptRecord,
  CashRegisterReport,
} from '../../../types';
import { getTashkentDateString, getTashkentTimeString } from '../../../utils/tashkentDate';
import { triggerHapticFeedback } from '../../../utils/haptic';

interface DailyCashWorkspaceProps {
  onClose?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  isModal?: boolean;
  initialTab?: 'unified_report' | 'inbound_history' | 'bread' | 'suppliers_debt' | 'cash_drawer' | 'operations' | 'reports_history';
}

export const DailyCashWorkspace: React.FC<DailyCashWorkspaceProps> = ({
  onClose,
  showToast: propShowToast,
  isModal = false,
  initialTab,
}) => {
  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
      if (propShowToast) propShowToast(msg, type);
    },
    [propShowToast]
  );

  // Admin User
  const adminSession = db.getSettings()?.adminSession?.user;
  const currentAdminName = adminSession?.name || adminSession?.username || 'Ali Valiyev';
  const isSuperAdmin =
    (adminSession?.role || '').toLowerCase() === 'super_admin' ||
    isSuperAdminIdentity({ telegramId: adminSession?.telegram_id, username: adminSession?.username });

  // Primary State
  const [selectedDate, setSelectedDate] = useState<string>(() => getTashkentDateString());
  const availableBranches = useMemo(() => {
    const list = db.getBranches(false).map((b) => b.name);
    return list.length > 0 ? list : ['Bosh do‘kon'];
  }, []);
  const [selectedBranch, setSelectedBranch] = useState<string>(() => availableBranches[0]);
  const [activeTab, setActiveTab] = useState<
    'unified_report' | 'inbound_history' | 'bread' | 'suppliers_debt' | 'cash_drawer' | 'operations' | 'reports_history'
  >(() => initialTab || 'unified_report');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const [summary, setSummary] = useState<DailyCashSummary | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Reports History & Search States (Requirement 5)
  const [historyReports, setHistoryReports] = useState<CashRegisterReport[]>([]);
  const [historyPeriod, setHistoryPeriod] = useState<'today' | 'yesterday' | 'this_week' | 'this_month' | 'all'>('this_month');
  const [historyStartDate, setHistoryStartDate] = useState<string>('');
  const [historyEndDate, setHistoryEndDate] = useState<string>('');
  const [historySearchQuery, setHistorySearchQuery] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historyBranchFilter, setHistoryBranchFilter] = useState<string>('Barcha filiallar');
  const [selectedReportDetail, setSelectedReportDetail] = useState<CashRegisterReport | null>(null);
  const [historyTotals, setHistoryTotals] = useState<any>(null);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(false);

  // Modals state
  const [isAddIncomeModalOpen, setIsAddIncomeModalOpen] = useState(false);
  const [isAddGoodsInboundModalOpen, setIsAddGoodsInboundModalOpen] = useState(false);
  const [isAddBreadInboundModalOpen, setIsAddBreadInboundModalOpen] = useState(false);
  const [isSupplierPaymentModalOpen, setIsSupplierPaymentModalOpen] = useState(false);
  const [isCountCashModalOpen, setIsCountCashModalOpen] = useState(false);
  const [isCloseRegisterModalOpen, setIsCloseRegisterModalOpen] = useState(false);
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isStartingCashModalOpen, setIsStartingCashModalOpen] = useState(false);
  const [startingCashInput, setStartingCashInput] = useState<string>('');
  const [isAddExpenseModalOpen, setIsAddExpenseModalOpen] = useState(false);
  const [expAmount, setExpAmount] = useState<string>('');
  const [expCategory, setExpCategory] = useState<string>('Do‘kon xarajati');
  const [expMethod, setExpMethod] = useState<'CASH' | 'OLD_CASH' | 'CLICK' | 'BANK'>('CASH');
  const [expRecipient, setExpRecipient] = useState<string>('');
  const [expNote, setExpNote] = useState<string>('');
  const [deriveCashFromClosing, setDeriveCashFromClosing] = useState<boolean>(false);
  const [selectedSupplierForDetails, setSelectedSupplierForDetails] = useState<Supplier | null>(null);

  // Form states - Add Income (Payme and Terminal REMOVED per user spec!)
  const [incAmount, setIncAmount] = useState<string>('');
  const [incChannel, setIncChannel] = useState<'CASH' | 'CLICK' | 'UZCARD' | 'HUMO' | 'QR' | 'FIRMA' | 'OTHER'>('CASH');
  const [incCategory, setIncCategory] = useState<string>('Boshqa kirim');
  const [incNote, setIncNote] = useState<string>('');

  // Form states - Multi-Item Goods Inbound
  const [inboundSupplier, setInboundSupplier] = useState<string>('UNO');
  const [inboundInvoiceNum, setInboundInvoiceNum] = useState<string>('');
  const [inboundItems, setInboundItems] = useState<
    Array<{ productName: string; quantity: number; unit: string; costPrice: number }>
  >([
    { productName: 'UNO Cappuccino', quantity: 4, unit: 'dona', costPrice: 43000 },
    { productName: 'Lavash xamiri', quantity: 80, unit: 'dona', costPrice: 9000 },
    { productName: 'Pizza xamiri', quantity: 2, unit: 'dona', costPrice: 17000 },
  ]);
  const [inboundPaymentStatus, setInboundPaymentStatus] = useState<InboundPaymentStatus>('CREDIT');
  const [inboundPaymentMethod, setInboundPaymentMethod] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [inboundPaidAmount, setInboundPaidAmount] = useState<string>('0');

  // Form states - Bread Inbound
  const [breadType, setBreadType] = useState<string>('Oddiy Patir Non');
  const [breadSupplier, setBreadSupplier] = useState<string>('Samarqand Non Markazi');
  const [breadQty, setBreadQty] = useState<string>('100');
  const [breadCostPrice, setBreadCostPrice] = useState<string>('4000');
  const [breadPaymentStatus, setBreadPaymentStatus] = useState<InboundPaymentStatus>('PAID');
  const [breadPaymentMethod, setBreadPaymentMethod] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [breadPaidAmount, setBreadPaidAmount] = useState<string>('300000');
  const [breadNote, setBreadNote] = useState<string>('');

  // Form states - Supplier Payment (Strict 4 Categories)
  const [supPaymentSupplierId, setSupPaymentSupplierId] = useState<string>('');
  const [supPaymentAmount, setSupPaymentAmount] = useState<string>('');
  const [supPaymentSourceType, setSupPaymentSourceType] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [supPaymentNote, setSupPaymentNote] = useState<string>('');

  // Denominations for Real Cash Count
  const [cashDenominations, setCashDenominations] = useState<{ [key: number]: number }>({
    200000: 0,
    100000: 0,
    50000: 0,
    20000: 0,
    10000: 0,
    5000: 0,
    2000: 0,
    1000: 0,
  });
  const [manualCountAmount, setManualCountAmount] = useState<string>('');
  const [countMode, setCountMode] = useState<'calculator' | 'manual'>('calculator');
  const [countNotes, setCountNotes] = useState<string>('');

  // Bulk Cash Register Entry Modal State
  const [isBulkRegisterModalOpen, setIsBulkRegisterModalOpen] = useState(false);
  const [bulkOpeningCash, setBulkOpeningCash] = useState<string>('');
  const [bulkCashSales, setBulkCashSales] = useState<string>('');
  const [bulkUzcardSales, setBulkUzcardSales] = useState<string>('');
  const [bulkHumoSales, setBulkHumoSales] = useState<string>('');
  const [bulkClickSales, setBulkClickSales] = useState<string>('');
  const [bulkPaymeSales, setBulkPaymeSales] = useState<string>('');
  const [bulkTerminalSales, setBulkTerminalSales] = useState<string>('');
  const [bulkQrSales, setBulkQrSales] = useState<string>('');
  const [bulkOtherIncome, setBulkOtherIncome] = useState<string>('');
  const [bulkCashExpenses, setBulkCashExpenses] = useState<string>('');
  const [bulkActualCash, setBulkActualCash] = useState<string>('');
  const [bulkNotes, setBulkNotes] = useState<string>('');
  const [bulkCloseDay, setBulkCloseDay] = useState<boolean>(false);
  const [isSubmittingBulk, setIsSubmittingBulk] = useState<boolean>(false);

  // Operations filter
  const [opTypeFilter, setOpTypeFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [opSearchQuery, setOpSearchQuery] = useState<string>('');

  const fetchRequestIdRef = React.useRef(0);

  // Load summary data
  const loadData = useCallback(() => {
    fetchRequestIdRef.current += 1;
    const currentReqId = fetchRequestIdRef.current;

    try {
      dailyCashService.ensureDefaultSuppliers();
      const s = dailyCashService.getDailySummary(selectedDate, selectedBranch, { deriveCashFromClosing });
      setSummary(s);
      setSuppliers(db.getSuppliers());
      setStartingCashInput(String(s.startingCash));
      if (s.actualCash) {
        setManualCountAmount(String(s.actualCash));
      } else {
        setManualCountAmount(String(s.expectedCash >= 0 ? s.expectedCash : 0));
      }
    } catch (err: any) {
      showToast(err.message || 'Ma’lumotlarni yuklashda xatolik', 'error');
    }

    // Authoritative backend sync (keeps data intact across refreshes and restarts)
    dailyCashService.fetchDailySummaryFromServer(selectedDate, selectedBranch)
      .then((serverSummary) => {
        if (currentReqId !== fetchRequestIdRef.current) return;
        if (serverSummary) {
          setSummary((localPrev) => {
            // Guard: If local has recorded sales/income but server returned empty 0s, preserve local
            if (localPrev && (localPrev.totalSales > 0 || localPrev.salesCash > 0) && serverSummary.totalSales === 0) {
              return localPrev;
            }
            return serverSummary;
          });
          if (serverSummary.actualCash) {
            setManualCountAmount(String(serverSummary.actualCash));
          }
        }
      })
      .catch(() => {
        // Silent fallback in offline mode
      });
  }, [selectedDate, selectedBranch, deriveCashFromClosing, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load History Reports (Requirement 5)
  const loadHistoryReports = useCallback(async () => {
    setIsHistoryLoading(true);
    try {
      const res = await dailyCashService.fetchCashRegisterReports({
        period: historyPeriod,
        startDate: historyStartDate || undefined,
        endDate: historyEndDate || undefined,
        search: historySearchQuery || undefined,
        status: historyStatusFilter,
        branch: historyBranchFilter !== 'Barcha filiallar' ? historyBranchFilter : undefined,
      });
      if (res && res.success) {
        setHistoryReports(res.reports || []);
        setHistoryTotals(res.summaryTotals || null);
      }
    } catch (e) {
      console.warn('Load history reports error:', e);
    } finally {
      setIsHistoryLoading(false);
    }
  }, [historyPeriod, historyStartDate, historyEndDate, historySearchQuery, historyStatusFilter, historyBranchFilter]);

  useEffect(() => {
    if (activeTab === 'reports_history') {
      loadHistoryReports();
    }
  }, [activeTab, loadHistoryReports]);

  // Handle Create Backup (Requirement 8)
  const handleCreateBackup = async () => {
    setIsBackingUp(true);
    try {
      const token = localStorage.getItem('sahar_admin_auth_token') || localStorage.getItem('sahar_admin_token') || '';
      const res = await fetch('/api/admin/cash-register/backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json();
      if (data && data.success) {
        triggerHapticFeedback('notificationSuccess');
        showToast(data.message || 'Database zaxira nusxasi muvaffaqiyatli olindi! 🛡️', 'success');
      } else {
        showToast(data.error || 'Zaxira nusxa olishda xatolik', 'error');
      }
    } catch {
      showToast('Aloqa xatoligi', 'error');
    } finally {
      setIsBackingUp(false);
    }
  };

  // Total amount of inbound items
  const inboundTotalSum = useMemo(() => {
    return inboundItems.reduce((sum, it) => sum + (it.quantity || 0) * (it.costPrice || 0), 0);
  }, [inboundItems]);

  // Denominations total
  const calculatedDenominationTotal = useMemo(() => {
    return Object.entries(cashDenominations).reduce((sum, [denom, qty]) => {
      return sum + Number(denom) * (qty || 0);
    }, 0);
  }, [cashDenominations]);

  const activeCountedCash = useMemo(() => {
    if (countMode === 'calculator') {
      return calculatedDenominationTotal;
    }
    return Number(manualCountAmount) || 0;
  }, [countMode, calculatedDenominationTotal, manualCountAmount]);

  const liveCashDifference = useMemo(() => {
    if (!summary) return 0;
    return activeCountedCash - summary.expectedCash;
  }, [activeCountedCash, summary]);

  // Handle Add Income (Manual income form: QR, Click, Cash, Uzcard, Humo)
  const handleAddIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(incAmount);
    if (!amount || amount <= 0) {
      showToast('Kirim summasini to‘g‘ri kiriting', 'warning');
      return;
    }

    try {
      const finalCategory = incCategory.trim() || (incChannel === 'QR' ? 'QR tushumi' : 'Kassa kirimi');
      await dailyCashService.addIncome({
        category: finalCategory,
        amount,
        paymentMethod: incChannel,
        note: incNote.trim() || undefined,
        cashier: currentAdminName,
        branch: selectedBranch,
        date: selectedDate,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast(
        incChannel === 'QR'
          ? `QR tushumi muvaffaqiyatli saqlandi: ${amount.toLocaleString()} so‘m`
          : 'Kirim muvaffaqiyatli saqlandi',
        'success'
      );
      setIsAddIncomeModalOpen(false);
      setIncAmount('');
      setIncNote('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Add Goods Inbound (Separates Goods Arrival from Payment!)
  const handleAddGoodsInbound = (e: React.FormEvent) => {
    e.preventDefault();
    if (inboundItems.length === 0) {
      showToast('Kamida 1 ta mahsulot kiriting', 'warning');
      return;
    }

    const paid =
      inboundPaymentStatus === 'PAID'
        ? inboundTotalSum
        : inboundPaymentStatus === 'PARTIALLY_PAID'
        ? Number(inboundPaidAmount) || 0
        : 0;

    try {
      dailyCashService.recordGoodsInbound({
        supplier: inboundSupplier,
        arrivalDate: selectedDate,
        branch: selectedBranch,
        items: inboundItems,
        paymentStatus: inboundPaymentStatus,
        paymentMethod: inboundPaymentMethod,
        paidAmount: paid,
        invoiceNumber: inboundInvoiceNum || undefined,
        cashier: currentAdminName,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast('Tovar kirimi qabul qilindi va inventarga qo‘shildi', 'success');
      setIsAddGoodsInboundModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Add Bread Inbound
  const handleAddBreadInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(breadQty);
    const costPrice = Number(breadCostPrice);
    if (!qty || qty <= 0 || !costPrice || costPrice <= 0) {
      showToast('Miqdor va narxni to‘g‘ri kiriting', 'warning');
      return;
    }

    const total = qty * costPrice;
    const paid =
      breadPaymentStatus === 'PAID'
        ? total
        : breadPaymentStatus === 'PARTIALLY_PAID'
        ? Number(breadPaidAmount) || 0
        : 0;

    try {
      await dailyCashService.recordBreadInboundAsync({
        breadType,
        supplier: breadSupplier,
        quantity: qty,
        unitCostPrice: costPrice,
        paymentStatus: breadPaymentStatus,
        paymentMethod: breadPaymentMethod,
        paidAmount: paid,
        date: selectedDate,
        note: breadNote,
        cashier: currentAdminName,
        branch: selectedBranch,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast('Non kirimi muvaffaqiyatli qayd etildi va saqlandi! 💾', 'success');
      setIsAddBreadInboundModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Supplier Payment (Strict 4 Categories)
  const handleSupplierPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supPaymentSupplierId) {
      showToast('Firmani tanlang', 'warning');
      return;
    }
    const amt = Number(supPaymentAmount);
    if (!amt || amt <= 0) {
      showToast('To‘lov summasini kiriting', 'warning');
      return;
    }

    try {
      await dailyCashService.paySupplierAsync({
        supplierId: supPaymentSupplierId,
        amount: amt,
        sourceType: supPaymentSourceType,
        note: supPaymentNote,
        cashier: currentAdminName,
        date: selectedDate,
        branch: selectedBranch,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast('Firma to‘lovi amalga oshirildi va bazaga saqlandi! 💾', 'success');
      setIsSupplierPaymentModalOpen(false);
      setSupPaymentAmount('');
      setSupPaymentNote('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Save Starting Cash
  const handleSaveStartingCash = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(startingCashInput);
    try {
      await dailyCashService.setStartingCashAsync(selectedDate, val, currentAdminName);
      triggerHapticFeedback('notificationSuccess');
      showToast('Kun boshidagi naqd qoldiq doimiy saqlandi! 💾', 'success');
      setIsStartingCashModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Add General Expense
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(expAmount);
    if (!val || val <= 0) {
      showToast('Xarajat summasini to‘g‘ri kiriting', 'warning');
      return;
    }
    try {
      await dailyCashService.addExpenseAsync({
        category: expCategory,
        amount: val,
        paymentMethod: expMethod as any,
        recipient: expRecipient,
        note: expNote,
        cashier: currentAdminName,
        branch: selectedBranch,
        date: selectedDate,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast('Xarajat muvaffaqiyatli saqlandi! 💾', 'success');
      setIsAddExpenseModalOpen(false);
      setExpAmount('');
      setExpNote('');
      setExpRecipient('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Load Test Case 10
  const handleLoadTestCase10 = () => {
    try {
      dailyCashService.seedTestCase10Data('2026-10-10');
      setSelectedDate('2026-10-10');
      triggerHapticFeedback('notificationSuccess');
      showToast('Test 10 senariysi yuklandi (2026-10-10): Jami savdo 9 460 000 so‘m', 'success');
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Open Bulk Register Entry Modal
  const handleOpenBulkRegisterModal = () => {
    triggerHapticFeedback('selection');
    const s = summary || dailyCashService.getDailySummary(selectedDate, selectedBranch);
    setBulkOpeningCash(s.startingCash > 0 ? String(s.startingCash) : '');
    setBulkCashSales(s.salesCash > 0 ? String(s.salesCash) : '');
    setBulkUzcardSales(s.salesUzcard > 0 ? String(s.salesUzcard) : '');
    setBulkHumoSales(s.salesHumo > 0 ? String(s.salesHumo) : '');
    setBulkClickSales(s.salesClick > 0 ? String(s.salesClick) : '');
    setBulkPaymeSales(s.incomePayme > 0 ? String(s.incomePayme) : '');
    setBulkTerminalSales(s.salesTerminal > 0 ? String(s.salesTerminal) : '');
    setBulkQrSales(s.salesQr > 0 ? String(s.salesQr) : '');
    setBulkOtherIncome(s.todayOtherCashIncome > 0 ? String(s.todayOtherCashIncome) : '');
    setBulkCashExpenses(s.totalCashOutToday > 0 ? String(s.totalCashOutToday) : '');
    setBulkActualCash(s.actualCash > 0 ? String(s.actualCash) : '');
    setBulkNotes('');
    setBulkCloseDay(Boolean(s.isClosed));
    setIsBulkRegisterModalOpen(true);
  };

  // Save Bulk Register Entry
  const handleSaveBulkRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingBulk(true);
    try {
      const openBal = Number(bulkOpeningCash) || 0;
      const cSales = Number(bulkCashSales) || 0;
      const uzcard = Number(bulkUzcardSales) || 0;
      const humo = Number(bulkHumoSales) || 0;
      const click = Number(bulkClickSales) || 0;
      const payme = Number(bulkPaymeSales) || 0;
      const term = Number(bulkTerminalSales) || 0;
      const qr = Number(bulkQrSales) || 0;
      const otherInc = Number(bulkOtherIncome) || 0;
      const expenses = Number(bulkCashExpenses) || 0;
      const actual = bulkActualCash !== '' ? Number(bulkActualCash) : undefined;

      const cardSales = uzcard + humo + term;
      const expBal = openBal + cSales + otherInc - expenses;
      const finalActual = actual !== undefined ? actual : expBal;

      const res = await dailyCashService.saveDailyCashRegisterBulk({
        date: selectedDate,
        branch: selectedBranch,
        shift: 'kunlik',
        cashierName: currentAdminName,
        openingBalance: openBal,
        cashSales: cSales,
        cardSales,
        uzcardSales: uzcard,
        humoSales: humo,
        onlineSales: click,
        paymeSales: payme,
        qrSales: qr,
        otherSales: term,
        cashIncome: otherInc,
        cashExpenses: expenses,
        actualCash: finalActual,
        notes: bulkNotes.trim() || undefined,
        status: bulkCloseDay ? 'CLOSED' : 'OPEN',
      });

      triggerHapticFeedback('notificationSuccess');
      showToast('Kunlik kassa kirimlari muvaffaqiyatli saqlandi va bazada mustahkamlandi! 💾', 'success');
      setIsBulkRegisterModalOpen(false);
      setSummary(res.summary);
      setManualCountAmount(String(res.summary.actualCash));
      setStartingCashInput(String(res.summary.startingCash));
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Kassani saqlashda xatolik', 'error');
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  // Handle Save Cash Count
  const handleSaveCashCount = async () => {
    try {
      const diff = await dailyCashService.recordActualCashCountAsync(
        selectedDate,
        activeCountedCash,
        countNotes
      );
      triggerHapticFeedback('notificationSuccess');
      if (diff.difference === 0) {
        showToast('Kassa sanaldi: Kassa to‘liq mos keldi 🟢 (Bazaga saqlandi)', 'success');
      } else if (diff.difference < 0) {
        showToast(`Kamomad: -${Math.abs(diff.difference).toLocaleString()} so‘m 🔴 (Bazaga saqlandi)`, 'warning');
      } else {
        showToast(`Ortiqcha: +${diff.difference.toLocaleString()} so‘m 🟢 (Bazaga saqlandi)`, 'info');
      }
      setIsCountCashModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Close Register
  const handleCloseRegister = async () => {
    if (!summary) return;
    try {
      const actualToClose = summary.actualCash !== undefined ? summary.actualCash : summary.expectedCash;
      await dailyCashService.closeDayAsync({
        date: selectedDate,
        actualCash: actualToClose,
        cashierName: currentAdminName,
        notes: countNotes || 'Kunlik smena muvaffaqiyatli yopildi',
        branch: selectedBranch,
      });
      triggerHapticFeedback('notificationSuccess');
      showToast('Kunlik kassa muvaffaqiyatli yopildi va serverda doimiy saqlandi! 🔒', 'success');
      setIsCloseRegisterModalOpen(false);
      loadData();
      setIsTelegramModalOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Xatolik', 'error');
    }
  };

  // Handle Reopen Register (Super Admin)
  const handleReopenRegister = async () => {
    if (!isSuperAdmin) {
      showToast('Faqat Super Admin kassani qayta ocha oladi!', 'error');
      return;
    }
    if (confirm(`${selectedDate} sanasi kassasini qayta ochishni tasdiqlaysizmi?`)) {
      try {
        await dailyCashService.reopenDayAsync(selectedDate, currentAdminName);
        triggerHapticFeedback('medium');
        showToast('Kassa qayta ochildi va serverda yangilandi 🟢', 'success');
        loadData();
      } catch (err: any) {
        showToast(err.message || 'Xatolik', 'error');
      }
    }
  };

  // Telegram report text
  const telegramReportText = useMemo(() => {
    if (!summary) return '';
    return dailyCashService.generateTelegramReportText(summary);
  }, [summary]);

  const handleCopyTelegramText = () => {
    if (!telegramReportText) return;
    navigator.clipboard.writeText(telegramReportText);
    triggerHapticFeedback('light');
    showToast('Telegram hisoboti nusxalandi 📋', 'success');
  };

  const handleShareTelegramUrl = () => {
    if (!telegramReportText) return;
    const encoded = encodeURIComponent(telegramReportText);
    window.open(`https://t.me/share/url?url=&text=${encoded}`, '_blank');
  };

  if (!summary) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] p-6 space-y-4">
        <div className="w-10 h-10 border-4 border-red-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-stone-600 dark:text-stone-300">
          Kunlik kassa va tovar hisoboti yuklanmoqda...
        </p>
      </div>
    );
  }

  const isClosed = summary.isClosed;
  const isMatch = summary.cashDifference === 0;
  const isDeficit = summary.cashDifference < 0;

  // Quick Action Dispatcher
  const handleTriggerQuickAction = (key: string) => {
    triggerHapticFeedback('selection');
    switch (key) {
      case 'income_cash':
        setIncChannel('CASH');
        setIncCategory('Naqd savdo kirimi');
        setIsAddIncomeModalOpen(true);
        break;
      case 'income_click':
        setIncChannel('CLICK');
        setIncCategory('Click tushumi');
        setIsAddIncomeModalOpen(true);
        break;
      case 'income_humo':
        setIncChannel('HUMO');
        setIncCategory('HUMO tushumi');
        setIsAddIncomeModalOpen(true);
        break;
      case 'income_uzcard':
        setIncChannel('UZCARD');
        setIncCategory('Uzcard tushumi');
        setIsAddIncomeModalOpen(true);
        break;
      case 'income_qr':
        setIncChannel('QR');
        setIncCategory('QR tushumi');
        setIncAmount('');
        setIncNote('');
        setIsAddIncomeModalOpen(true);
        break;
      case 'goods_inbound':
        setIsAddGoodsInboundModalOpen(true);
        break;
      case 'bread_inbound':
        setIsAddBreadInboundModalOpen(true);
        break;
      case 'pay_firm_today_cash':
        setSupPaymentSourceType('TODAY_CASH');
        setIsSupplierPaymentModalOpen(true);
        break;
      case 'pay_firm_click':
        setSupPaymentSourceType('CLICK');
        setIsSupplierPaymentModalOpen(true);
        break;
      case 'pay_firm_old_cash':
        setSupPaymentSourceType('OLD_CASH');
        setIsSupplierPaymentModalOpen(true);
        break;
      case 'pay_firm_bank':
        setSupPaymentSourceType('BANK_TRANSFER');
        setIsSupplierPaymentModalOpen(true);
        break;
      case 'add_expense':
      case 'add_expense_cash':
        setExpMethod('CASH');
        setExpCategory('Do‘konning boshqa xarajatlari');
        setIsAddExpenseModalOpen(true);
        break;
      case 'pay_bread_today_cash':
        setBreadPaymentMethod('TODAY_CASH');
        setIsAddBreadInboundModalOpen(true);
        break;
      case 'pay_bread_old_cash':
        setBreadPaymentMethod('OLD_CASH');
        setIsAddBreadInboundModalOpen(true);
        break;
      case 'pay_debt':
        setIsSupplierPaymentModalOpen(true);
        break;
      case 'count_cash':
        setIsCountCashModalOpen(true);
        break;
      case 'check_discrepancy':
        setActiveTab('cash_drawer');
        break;
      case 'z_report':
      case 'print_receipt':
        setIsPrintModalOpen(true);
        break;
      case 'telegram_report':
        setIsTelegramModalOpen(true);
        break;
      case 'close_register':
        setIsCloseRegisterModalOpen(true);
        break;
      default:
        break;
    }
  };

  const totalSupplierPaid =
    summary.supplierPaidTodayCash +
    summary.supplierPaidOldCash +
    summary.supplierPaidClick +
    summary.supplierPaidBank;

  const totalStoreExpenses =
    (summary.expensePaidCash || 0) + (summary.expensePaidClick || 0) || (summary.expenseStore || 0);

  const totalBreadPaid =
    summary.breadPaidTodayCash + summary.breadPaidOldCash;

  const totalOldCashSpent =
    summary.supplierPaidOldCash + summary.breadPaidOldCash + (summary.expensePaidOldCash || 0);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-24 px-2 sm:px-4">
      {/* ========================================================
          1. HEADER & TOP MANAGEMENT BAR
      ======================================================== */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Brand & Kassa Status */}
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-red-600 to-rose-700 flex items-center justify-center text-white shadow-md shadow-red-500/20">
                <Coins className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-heading font-black text-xl sm:text-2xl text-stone-900 dark:text-white tracking-tight">
                    KUNLIK KASSA
                  </h1>
                  {isClosed ? (
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-stone-500" />
                      Yopilgan 🔒
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-1.5 animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Kassa ochiq 🟢
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">
                  Savdo tushumlari, tovar kirimi, non balansi, firma to‘lovlari va kassa auditi
                </p>
              </div>
            </div>
          </div>

          {/* Quick Date, Branch & Controls */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Quick Today Button */}
            <button
              type="button"
              onClick={() => {
                triggerHapticFeedback('light');
                setSelectedDate(getTashkentDateString());
              }}
              className={`px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-all border ${
                selectedDate === getTashkentDateString()
                  ? 'bg-red-600 text-white border-red-600 shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-200'
              }`}
            >
              📅 Bugun
            </button>

            {/* Date Picker */}
            <div className="flex items-center gap-1.5 bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 px-3 py-1.5 rounded-2xl text-xs font-semibold">
              <Calendar className="w-3.5 h-3.5 text-stone-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent border-none text-stone-800 dark:text-stone-200 focus:outline-none text-xs font-bold cursor-pointer"
              />
            </div>

            {/* Branch Selector */}
            <div className="flex items-center gap-1.5 bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 px-3 py-1.5 rounded-2xl text-xs font-semibold">
              <Building2 className="w-3.5 h-3.5 text-stone-500" />
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="bg-transparent border-none text-stone-800 dark:text-stone-200 focus:outline-none text-xs font-bold cursor-pointer"
              >
                {availableBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              title="Yangilash"
              className="p-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 rounded-2xl transition-all cursor-pointer active:scale-95"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-red-600' : ''}`} />
            </button>

            {/* Direct Bulk Register Entry Button */}
            <button
              type="button"
              onClick={handleOpenBulkRegisterModal}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Kassa kirimlari</span>
            </button>

            {/* Close / Reopen Register Quick Button */}
            {!isClosed ? (
              <button
                type="button"
                onClick={() => setIsCloseRegisterModalOpen(true)}
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Kunni yopish</span>
              </button>
            ) : (
              isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleReopenRegister}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Qayta ochish</span>
                </button>
              )
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-700 rounded-2xl transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* OGOHLANTIRISH BANNERI: MANFIY QOLDIQ YOKI NOMUVOFIQLIK */}
      {summary.isNegativeExpectedCash && (
        <div className="bg-red-50 dark:bg-red-950/40 border-2 border-red-500/80 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading font-black text-sm sm:text-base text-red-900 dark:text-red-200">
                  ⚠️ DIQQAT: KASSA HISOB-KITOBIDA NOMUVOFIQLIK BOR!
                </h3>
                <span className="px-2.5 py-1 rounded-full text-xs font-mono font-black bg-red-600 text-white">
                  Kutilgan naqd: {summary.expectedCash.toLocaleString()} so‘m
                </span>
              </div>
              <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
                Mavjud naqd mablag‘ (Kun boshidagi <b>{summary.startingCash.toLocaleString()} so‘m</b> + Naqd savdo <b>{summary.salesCash.toLocaleString()} so‘m</b> = <b>{(summary.startingCash + summary.salesCash).toLocaleString()} so‘m</b>) bugungi naqd chiqimlardan (<b>{summary.totalCashOutToday.toLocaleString()} so‘m</b>) kam bo‘lib chiqdi! Farq: <b className="font-mono">{summary.expectedCash.toLocaleString()} so‘m</b>.
              </p>
              <div className="pt-2 border-t border-red-200 dark:border-red-800/60 text-[11px] text-red-700 dark:text-red-300 grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-white/70 dark:bg-stone-900/60 border border-red-200 dark:border-red-800">
                  <div className="font-bold text-red-900 dark:text-red-100">💡 1-Ehtimol: Kun oxiridagi qoldiq</div>
                  <div>Agar {summary.salesCash.toLocaleString()} so‘m kun oxiridagi qoldiq bo‘lsa, naqd savdo formulaga ko‘ra <b>{summary.salesCashDerived.toLocaleString()} so‘m</b> bo‘lishi kerak edi.</div>
                  <button
                    type="button"
                    onClick={() => setDeriveCashFromClosing(!deriveCashFromClosing)}
                    className="mt-2 px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition-all flex items-center gap-1"
                  >
                    <Calculator className="w-3 h-3" />
                    <span>{deriveCashFromClosing ? '✓ Formuladan hisoblanmoqda (Qaytish)' : '🔄 Formuladan naqd savdoni hisoblash'}</span>
                  </button>
                </div>
                <div className="p-2.5 rounded-xl bg-white/70 dark:bg-stone-900/60 border border-red-200 dark:border-red-800">
                  <div className="font-bold text-red-900 dark:text-red-100">💡 2-Ehtimol: To‘lov manbalari</div>
                  <div>Agar firmalarga yoki nonga to‘langan pullar eski kassa zaxirasidan yoki Click/Bankdan to‘langan bo‘lsa, ularning to‘lov manbasini (Eski pul / Click / Bank) to‘g‘rilang.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TEST 10 SENARIYSI BANNERI */}
      {selectedDate === '2026-10-10' && (
        <div className="bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 rounded-3xl p-4 sm:p-5 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">🧪</span>
              <h3 className="font-heading font-black text-xs sm:text-sm text-purple-900 dark:text-purple-200">
                USER TALABI BO‘YICHA TEST 10 SENARIYSI (9 460 000 SO‘M)
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-mono font-black bg-purple-600 text-white">
              Jami savdo: 9 460 000 so‘m
            </span>
          </div>
          <p className="text-xs text-purple-800 dark:text-purple-300 leading-relaxed">
            Hisoblash formulasi: <b>550 000</b> (Naqd) + <b>2 664 000</b> (Click) + <b>1 240 000</b> (HUMO) + <b>944 000</b> (Uzcard) + <b>210 000</b> (QR) + <b>1 586 000</b> (Firma bugungi naqd) + <b>2 016 000</b> (Non bugungi naqd) + <b>250 000</b> (Boshqa naqd rasxod) = <b className="text-purple-950 dark:text-purple-100 underline decoration-purple-500 font-mono">9 460 000 so‘m</b>.
          </p>
        </div>
      )}

      {/* ========================================================
          2. ASOSIY 19 TA KPI KARTALARI (3 STRUKTURALI BO‘LIMDA)
      ======================================================== */}
      <div className="space-y-4">
        {/* BO'LIM 1: SAVDO VA TUSHUMLAR (6 KARTA) */}
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-xs font-black uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
              <span>💰</span>
              <span>1. Savdo va Tushumlar</span>
            </span>
            <span className="text-xs font-mono font-black text-emerald-600">
              Jami savdo: {summary.totalSales.toLocaleString()} so‘m
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {/* 1. JAMI SAVDO */}
            <div className="bg-white dark:bg-stone-900 border-2 border-emerald-300 dark:border-emerald-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-black text-stone-600 dark:text-stone-300 uppercase flex items-center justify-between">
                <span>Jami savdo</span>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <div className="text-base sm:text-lg font-black text-emerald-600 font-mono mt-1">
                {summary.totalSales.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Barcha to‘lov & chiqimlar</div>
            </div>

            {/* 2. NAQD SAVDO */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Naqd savdo</span>
                <span>💵</span>
              </div>
              <div className="text-base sm:text-lg font-black text-stone-900 dark:text-stone-100 font-mono mt-1">
                {summary.salesCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Kassaga tushgan</div>
            </div>

            {/* 3. CLICK TUSHUMI */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Click tushumi</span>
                <span>📱</span>
              </div>
              <div className="text-base sm:text-lg font-black text-sky-600 font-mono mt-1">
                {summary.salesClick.toLocaleString()}
              </div>
              <div className="text-[10px] text-sky-600 font-medium mt-0.5">Click orqali</div>
            </div>

            {/* 4. HUMO TUSHUMI */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>HUMO tushumi</span>
                <span>💳</span>
              </div>
              <div className="text-base sm:text-lg font-black text-amber-600 font-mono mt-1">
                {summary.salesHumo.toLocaleString()}
              </div>
              <div className="text-[10px] text-amber-600 font-medium mt-0.5">HUMO karta</div>
            </div>

            {/* 5. UZCARD TUSHUMI */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Uzcard tushumi</span>
                <span>💳</span>
              </div>
              <div className="text-base sm:text-lg font-black text-indigo-600 font-mono mt-1">
                {summary.salesUzcard.toLocaleString()}
              </div>
              <div className="text-[10px] text-indigo-600 font-medium mt-0.5">Uzcard karta</div>
            </div>

            {/* 6. QR TUSHUMI */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>QR tushumi</span>
                <span>📲</span>
              </div>
              <div className="text-base sm:text-lg font-black text-purple-600 font-mono mt-1">
                {summary.salesQr.toLocaleString()}
              </div>
              <div className="text-[10px] text-purple-600 font-medium mt-0.5">QR-online / Terminal</div>
            </div>
          </div>
        </div>

        {/* BO'LIM 2: TO'LOVLAR VA XARAJATLAR (7 KARTA) */}
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-xs font-black uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
              <span>🏢</span>
              <span>2. To‘lovlar va Xarajatlar</span>
            </span>
            <span className="text-xs font-mono font-bold text-rose-600">
              Jami naqd chiqimlar: {summary.totalCashOutToday.toLocaleString()} so‘m
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
            {/* 7. Firmalarga bugungi naqd to‘lov */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Firma (Bugungi naqd)</span>
                <span>💵</span>
              </div>
              <div className="text-base sm:text-lg font-black text-stone-900 dark:text-stone-100 font-mono mt-1">
                {summary.supplierPaidTodayCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-rose-600 font-semibold mt-0.5">Kassadan chiqim</div>
            </div>

            {/* 8. Firmalarga Click orqali to‘lov */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Firma (Click)</span>
                <span>📱</span>
              </div>
              <div className="text-base sm:text-lg font-black text-sky-600 font-mono mt-1">
                {summary.supplierPaidClick.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Click orqali to‘langan</div>
            </div>

            {/* 9. Firmalarga bank hisob raqamdan to‘lov */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Firma (Bank hisob)</span>
                <span>🏦</span>
              </div>
              <div className="text-base sm:text-lg font-black text-slate-700 dark:text-slate-300 font-mono mt-1">
                {summary.supplierPaidBank.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Perechisleniya</div>
            </div>

            {/* 10. Non uchun to‘lov */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Non to‘lovi</span>
                <span>🥖</span>
              </div>
              <div className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-400 font-mono mt-1">
                {summary.breadPaidTodayCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">
                Kirim: {summary.breadTotalCost.toLocaleString()}
              </div>
            </div>

            {/* 11. Do‘kon xarajatlari */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Do‘kon xarajati</span>
                <span>🧾</span>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-600 font-mono mt-1">
                {summary.expenseStore.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Ijara, kommunal, paket</div>
            </div>

            {/* 12. Boshqa chiqimlar */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Boshqa chiqimlar</span>
                <span>💰</span>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-600 font-mono mt-1">
                {summary.expenseOtherCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Uy, shaxsiy, ro‘zg‘or</div>
            </div>

            {/* 13. Jami naqd chiqimlar */}
            <div className="bg-white dark:bg-stone-900 border-2 border-rose-300 dark:border-rose-900 rounded-2xl p-3 shadow-xs col-span-2 sm:col-span-1">
              <div className="text-[11px] font-black text-rose-700 dark:text-rose-400 uppercase flex items-center justify-between">
                <span>Jami naqd chiqim</span>
                <span>💸</span>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-600 font-mono mt-1">
                {summary.totalCashOutToday.toLocaleString()}
              </div>
              <div className="text-[10px] text-rose-500 font-semibold mt-0.5">Firma + Non + Rasxod</div>
            </div>
          </div>
        </div>

        {/* BO'LIM 3: KASSANING HAQIQIY HOLATI (6 KARTA) */}
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-xs font-black uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
              <span>💵</span>
              <span>3. Kassaning Haqiqiy Holati</span>
            </span>
            <span className="text-xs font-bold text-stone-500">
              Kassa tortmasi auditi
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {/* 14. Kun boshidagi naqd qoldiq */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Boshlang‘ich qoldiq</span>
                <button
                  type="button"
                  onClick={() => setIsStartingCashModalOpen(true)}
                  className="text-[10px] text-blue-600 hover:underline font-bold"
                >
                  O‘rnatish ✏️
                </button>
              </div>
              <div className="text-base sm:text-lg font-black text-stone-900 dark:text-stone-100 font-mono mt-1">
                {summary.startingCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Oldingi kundan qolgan</div>
            </div>

            {/* 15. Bugungi naqd savdo */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Bugungi naqd savdo</span>
                <span>💵</span>
              </div>
              <div className="text-base sm:text-lg font-black text-emerald-600 font-mono mt-1">
                +{summary.salesCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Kassaga tushgan savdo</div>
            </div>

            {/* 16. Bugungi naqd chiqimlar */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Bugungi chiqimlar</span>
                <span>💸</span>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-600 font-mono mt-1">
                -{summary.totalCashOutToday.toLocaleString()}
              </div>
              <div className="text-[10px] text-rose-500 font-medium mt-0.5">Kassadan berilgan jami</div>
            </div>

            {/* 17. Hisob-kitob bo‘yicha kassa qoldig‘i */}
            <div className={`border rounded-2xl p-3 shadow-xs ${
              summary.isNegativeExpectedCash
                ? 'bg-red-50/70 border-red-400 dark:bg-red-950/30 dark:border-red-800'
                : 'bg-white dark:bg-stone-900 border-blue-200 dark:border-blue-900'
            }`}>
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Kutilgan qoldiq</span>
                <span className={`text-[10px] font-bold px-1 rounded ${
                  summary.isNegativeExpectedCash ? 'bg-red-600 text-white' : 'bg-blue-100 text-blue-700'
                }`}>
                  Hisob bo‘yicha
                </span>
              </div>
              <div className={`text-base sm:text-lg font-black font-mono mt-1 ${
                summary.isNegativeExpectedCash ? 'text-red-600' : 'text-blue-600'
              }`}>
                {summary.expectedCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Boshlang‘ich + Savdo - Chiqim</div>
            </div>

            {/* 18. Kassir kiritgan haqiqiy naqd pul */}
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs">
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Haqiqiy naqd pul</span>
                <button
                  type="button"
                  onClick={() => setIsCountCashModalOpen(true)}
                  className="text-[10px] text-emerald-600 hover:underline font-bold"
                >
                  Sanash 🧮
                </button>
              </div>
              <div className="text-base sm:text-lg font-black text-stone-900 dark:text-stone-100 font-mono mt-1">
                {summary.actualCash.toLocaleString()}
              </div>
              <div className="text-[10px] text-stone-400 font-medium mt-0.5">Kassir sanagan pul</div>
            </div>

            {/* 19. Kassa farqi: ortiqcha yoki kamomad */}
            <div className={`border rounded-2xl p-3 shadow-xs ${
              summary.cashDifference === 0
                ? 'bg-emerald-50/60 border-emerald-300 dark:bg-emerald-950/20 dark:border-emerald-800'
                : summary.cashDifference < 0
                ? 'bg-red-50/60 border-red-300 dark:bg-red-950/20 dark:border-red-800'
                : 'bg-emerald-50/60 border-emerald-300 dark:bg-emerald-950/20 dark:border-emerald-800'
            }`}>
              <div className="text-[11px] font-bold text-stone-500 uppercase flex items-center justify-between">
                <span>Kassa farqi</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                  summary.cashDifference === 0
                    ? 'bg-emerald-600 text-white'
                    : summary.cashDifference < 0
                    ? 'bg-red-600 text-white'
                    : 'bg-emerald-600 text-white'
                }`}>
                  {summary.cashDifference === 0 ? 'Mos 🟢' : summary.cashDifference < 0 ? 'Kamomad 🔴' : 'Ortiqcha 🟢'}
                </span>
              </div>
              <div className={`text-base sm:text-lg font-black font-mono mt-1 ${
                summary.cashDifference === 0 ? 'text-emerald-600' : summary.cashDifference < 0 ? 'text-red-600' : 'text-emerald-600'
              }`}>
                {summary.cashDifference === 0
                  ? '0 so‘m'
                  : summary.cashDifference < 0
                  ? `-${Math.abs(summary.cashDifference).toLocaleString()}`
                  : `+${summary.cashDifference.toLocaleString()}`}
              </div>
              <div className="text-[10px] font-semibold mt-0.5">
                {summary.cashDifference === 0 ? 'Hisob to‘liq mos' : summary.cashDifference < 0 ? 'Haqiqiy < Kutilgan' : 'Haqiqiy > Kutilgan'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          3. TEZKOR AMALLAR (MANTIQIY 3 GURUHDA)
      ======================================================== */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
          <div>
            <h3 className="font-heading font-black text-sm sm:text-base text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>⚡</span>
              <span>TEZKOR AMALLAR PANELI</span>
            </h3>
            <p className="text-[11px] text-stone-500">
              Barcha kassa operatsiyalarini shu yerdan bitta bosish orqali bajaring
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTelegramModalOpen(true)}
              className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-sky-600" />
              <span>Telegram</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPrintModalOpen(true)}
              className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Chek (Z-Report)</span>
            </button>
          </div>
        </div>

        {/* GURUH 1: SAVDO VA KIRIM */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Savdo va Kirim amallari</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            <button
              type="button"
              disabled={isClosed}
              onClick={handleOpenBulkRegisterModal}
              className="p-2.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-md hover:shadow-lg text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer col-span-2 sm:col-span-1"
            >
              <div className="text-base">📑</div>
              <div className="font-black text-xs mt-1">Kassa kirimlari</div>
              <div className="text-[10px] text-emerald-100 font-medium">Barcha to‘lovlar</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('income_cash')}
              className="p-2.5 rounded-2xl bg-emerald-50/80 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50 text-emerald-900 dark:text-emerald-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">💵</div>
              <div className="font-black text-xs mt-1">Naqd kirim</div>
              <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Bugungi naqd</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('income_click')}
              className="p-2.5 rounded-2xl bg-sky-50/80 hover:bg-sky-100 dark:bg-sky-950/30 dark:hover:bg-sky-950/50 border border-sky-200 dark:border-sky-800/50 text-sky-900 dark:text-sky-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">📱</div>
              <div className="font-black text-xs mt-1">Click kirim</div>
              <div className="text-[10px] text-sky-700 dark:text-sky-400">Click orqali</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('income_humo')}
              className="p-2.5 rounded-2xl bg-amber-50/80 hover:bg-amber-100 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">💳</div>
              <div className="font-black text-xs mt-1">HUMO kirim</div>
              <div className="text-[10px] text-amber-700 dark:text-amber-400">HUMO karta</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('income_uzcard')}
              className="p-2.5 rounded-2xl bg-indigo-50/80 hover:bg-indigo-100 dark:bg-indigo-950/30 dark:hover:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/50 text-indigo-900 dark:text-indigo-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">💳</div>
              <div className="font-black text-xs mt-1">Uzcard kirim</div>
              <div className="text-[10px] text-indigo-700 dark:text-indigo-400">Uzcard karta</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('income_qr')}
              className="p-2.5 rounded-2xl bg-purple-50/80 hover:bg-purple-100 dark:bg-purple-950/30 dark:hover:bg-purple-950/50 border border-purple-200 dark:border-purple-800/50 text-purple-900 dark:text-purple-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">📲</div>
              <div className="font-black text-xs mt-1">QR kirim</div>
              <div className="text-[10px] text-purple-700 dark:text-purple-400">QR / Terminal</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('goods_inbound')}
              className="p-2.5 rounded-2xl bg-blue-50/80 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-800/50 text-blue-900 dark:text-blue-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">📦</div>
              <div className="font-black text-xs mt-1">Tovar kirimi</div>
              <div className="text-[10px] text-blue-700 dark:text-blue-400">Yetkazib beruvchi</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('bread_inbound')}
              className="p-2.5 rounded-2xl bg-amber-50/80 hover:bg-amber-100 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🥖</div>
              <div className="font-black text-xs mt-1">Non kirimi</div>
              <div className="text-[10px] text-amber-700 dark:text-amber-400">Kunlik non</div>
            </button>
          </div>
        </div>

        {/* GURUH 2: TO'LOVLAR */}
        <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span>To‘lovlar amallari</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_firm_today_cash')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🏢</div>
              <div className="font-black text-xs mt-1">Firma (Bugungi naqd)</div>
              <div className="text-[10px] text-emerald-600 font-semibold">Kassadan chiqim</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_firm_click')}
              className="p-2.5 rounded-2xl bg-sky-50/80 hover:bg-sky-100 dark:bg-sky-950/30 dark:hover:bg-sky-950/50 border border-sky-200 dark:border-sky-800/50 text-sky-900 dark:text-sky-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">📱</div>
              <div className="font-black text-xs mt-1">Firma (Click)</div>
              <div className="text-[10px] text-sky-700 dark:text-sky-400">Click orqali</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_firm_old_cash')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">💼</div>
              <div className="font-black text-xs mt-1">Firma (Eski pul)</div>
              <div className="text-[10px] text-stone-500">Kassaga kirmaydi</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_firm_bank')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🏦</div>
              <div className="font-black text-xs mt-1">Perechisleniya</div>
              <div className="text-[10px] text-blue-600">Bank hisobidan</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_bread_today_cash')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🥖</div>
              <div className="font-black text-xs mt-1">Non (Bugungi naqd)</div>
              <div className="text-[10px] text-emerald-600 font-semibold">Kassadan chiqim</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_bread_old_cash')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🥖</div>
              <div className="font-black text-xs mt-1">Non (Eski pul)</div>
              <div className="text-[10px] text-stone-500">Kassaga kirmaydi</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('add_expense')}
              className="p-2.5 rounded-2xl bg-rose-50/80 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-800/50 text-rose-900 dark:text-rose-200 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">🧾</div>
              <div className="font-black text-xs mt-1">Boshqa xarajat</div>
              <div className="text-[10px] text-rose-700 dark:text-rose-400">Uy, shaxsiy, do‘kon</div>
            </button>

            <button
              type="button"
              disabled={isClosed}
              onClick={() => handleTriggerQuickAction('pay_debt')}
              className="p-2.5 rounded-2xl bg-stone-50 hover:bg-stone-100 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <div className="text-base">📒</div>
              <div className="font-black text-xs mt-1">Qarz to‘lovi</div>
              <div className="text-[10px] text-indigo-600">Firma / Harajat</div>
            </button>
          </div>
        </div>

        {/* GURUH 3: NAZORAT VA HISOBOT */}
        <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span>Nazorat va Hisobot amallari</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <button
              type="button"
              onClick={() => handleTriggerQuickAction('count_cash')}
              className="p-2.5 rounded-2xl bg-amber-50/80 hover:bg-amber-100 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50 text-amber-950 dark:text-amber-200 text-left transition-all active:scale-95 cursor-pointer"
            >
              <div className="text-base">🧮</div>
              <div className="font-black text-xs mt-1">Real kassani sanash</div>
              <div className="text-[10px] text-amber-700 dark:text-amber-400">Kupura kalkulyatori</div>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerQuickAction('check_discrepancy')}
              className="p-2.5 rounded-2xl bg-blue-50/80 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-800/50 text-blue-950 dark:text-blue-200 text-left transition-all active:scale-95 cursor-pointer"
            >
              <div className="text-base">⚖️</div>
              <div className="font-black text-xs mt-1">Kassa tafovuti</div>
              <div className="text-[10px] text-blue-700 dark:text-blue-400">Kamomad / Ortiqcha</div>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerQuickAction('z_report')}
              className="p-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 cursor-pointer"
            >
              <div className="text-base">📑</div>
              <div className="font-black text-xs mt-1">Z-Report</div>
              <div className="text-[10px] text-stone-500">Yakuniy hisobot</div>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerQuickAction('print_receipt')}
              className="p-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-left transition-all active:scale-95 cursor-pointer"
            >
              <div className="text-base">🖨️</div>
              <div className="font-black text-xs mt-1">Chek chop etish</div>
              <div className="text-[10px] text-stone-500">Termal printer</div>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerQuickAction('telegram_report')}
              className="p-2.5 rounded-2xl bg-sky-50/80 hover:bg-sky-100 dark:bg-sky-950/30 dark:hover:bg-sky-950/50 border border-sky-200 dark:border-sky-800/50 text-sky-950 dark:text-sky-200 text-left transition-all active:scale-95 cursor-pointer"
            >
              <div className="text-base">✈️</div>
              <div className="font-black text-xs mt-1">Telegram hisoboti</div>
              <div className="text-[10px] text-sky-700 dark:text-sky-400">Kanal / Guruhga</div>
            </button>

            {!isClosed ? (
              <button
                type="button"
                onClick={() => handleTriggerQuickAction('close_register')}
                className="p-2.5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white text-left transition-all active:scale-95 cursor-pointer shadow-sm"
              >
                <div className="text-base">🔒</div>
                <div className="font-black text-xs mt-1">Kunni yopish</div>
                <div className="text-[10px] text-red-100">Smenani yopish</div>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReopenRegister}
                className="p-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-left transition-all active:scale-95 cursor-pointer shadow-sm"
              >
                <div className="text-base">🔓</div>
                <div className="font-black text-xs mt-1">Qayta ochish</div>
                <div className="text-[10px] text-amber-100">Kassani ochish</div>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================
          3. TAB NAVIGATION (6 KEY MODULES)
      ======================================================== */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-stone-200 dark:border-stone-800 no-scrollbar">
        {[
          { id: 'unified_report', label: '📊 Kunlik to‘liq hisobot' },
          { id: 'inbound_history', label: '📦 Tovar kirimlari tarixi', count: summary.inboundReceipts.length },
          { id: 'bread', label: '🥖 Non hisobi', count: summary.breadTotalReceivedCount },
          { id: 'suppliers_debt', label: '📒 Yetkazib beruvchilar va qarz', count: suppliers.length },
          { id: 'cash_drawer', label: '💵 Naqd kassa balansi' },
          { id: 'operations', label: '📋 Barcha kassa harakatlari', count: summary.operations.length },
          { id: 'reports_history', label: '🗄️ Hisobotlar tarixi & Qidiruv', count: historyReports.length },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-400 hover:text-stone-900 border border-stone-200/80 dark:border-stone-800'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-stone-100 dark:bg-stone-800 text-stone-600'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ========================================================
          4. TAB 1: UNIFIED REPORT (THE 1-PAGE SUMMARY, SECTIONS 19 & 45)
      ======================================================== */}
      {activeTab === 'unified_report' && (
        <div className="space-y-4 sm:space-y-6">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
              <div>
                <h3 className="font-heading font-black text-lg sm:text-xl text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <span>📅</span>
                  <span>{selectedDate} — KUNLIK UMUMIY KASSA VA MOLIYA HISOBOTI</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Filial: {selectedBranch} • Kassir: {summary.cashierName} • Barcha modullar bitta oynada
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyTelegramText}
                  className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Matnni nusxalash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="px-3.5 py-2 bg-stone-900 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chek chiqarish</span>
                </button>
              </div>
            </div>

            {/* 6 Unified Sections Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* BLOCK A: SAVDO */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-emerald-100 text-emerald-700 text-xs">💰</span>
                    SAVDO TUSHUMLARI
                  </h4>
                  <span className="font-heading font-black text-sm text-emerald-600">
                    Jami: {summary.totalSales.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="divide-y divide-stone-200/60 dark:divide-stone-700/60 text-xs">
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">💵 Naqd savdo:</span>
                    <span className="font-bold font-mono">{summary.salesCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">📱 Click savdo:</span>
                    <span className="font-bold font-mono">{summary.salesClick.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">💳 Uzcard savdo:</span>
                    <span className="font-bold font-mono">{summary.salesUzcard.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">💳 Humo savdo:</span>
                    <span className="font-bold font-mono">{summary.salesHumo.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">📟 Terminal savdo:</span>
                    <span className="font-bold font-mono">{summary.salesTerminal.toLocaleString()} so‘m</span>
                  </div>
                </div>
              </div>

              {/* BLOCK B: NON HISOBI */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-amber-100 text-amber-700 text-xs">🥖</span>
                    NON HISOBOTI
                  </h4>
                  <span className="font-heading font-black text-sm text-amber-700">
                    Jami: {summary.breadTotalCost.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  {summary.breadItems.map((bi) => (
                    <div key={bi.breadType} className="p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                      <div className="flex justify-between font-bold text-stone-800 dark:text-stone-200">
                        <span>{bi.breadType}</span>
                        <span className="text-amber-700">{bi.receivedAmount.toLocaleString()} so‘m</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-stone-500 mt-1">
                        <span>Kelgan: {bi.receivedQty} dona ({bi.unitCostPrice.toLocaleString()} so‘mdan)</span>
                        <span>Sotilgan: {bi.soldQty} | Qolgan: <b className="text-stone-800 dark:text-stone-200">{bi.remainingStock}</b></span>
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 border-t border-stone-200 dark:border-stone-700 text-[11px] flex flex-wrap gap-2 text-stone-600">
                    <span>💵 Bugungi kassadan: <b>{summary.breadPaidTodayCash.toLocaleString()}</b></span>
                    <span>• Eski pul: <b>{summary.breadPaidOldCash.toLocaleString()}</b></span>
                    <span>• Click: <b>{summary.breadPaidClick.toLocaleString()}</b></span>
                    <span>• Qarz: <b className="text-red-600">{summary.breadDebtIncurred.toLocaleString()}</b></span>
                  </div>
                </div>
              </div>

              {/* BLOCK C: TOVAR KIRIMI */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-blue-100 text-blue-700 text-xs">📦</span>
                    TOVAR KIRIMI (BOSHQA)
                  </h4>
                  <span className="font-heading font-black text-sm text-blue-600">
                    Jami: {summary.inboundTotalAmount.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  {summary.inboundReceipts.length === 0 ? (
                    <p className="text-stone-400 py-2">Ushbu kunda tovar kirimi qabul qilinmagan.</p>
                  ) : (
                    summary.inboundReceipts.map((rec) => (
                      <div key={rec.id} className="p-2.5 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 space-y-1.5">
                        <div className="flex justify-between font-bold">
                          <span>{rec.supplier || 'Firma'}</span>
                          <span className="text-blue-600">{rec.totalCostAmount.toLocaleString()} so‘m</span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {rec.items.map((it) => `${it.productName} (${it.quantity} dona x ${it.costPrice.toLocaleString()})`).join(', ')}
                        </div>
                        <div className="flex justify-between text-[10px] font-semibold pt-1 border-t border-stone-100 dark:border-stone-700">
                          <span className="text-emerald-600">To‘landi: {rec.paidAmount?.toLocaleString() || 0} so‘m ({rec.paymentMethod || 'CASH'})</span>
                          <span className="text-red-600">Qarz: {rec.remainingDebt?.toLocaleString() || 0} so‘m</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* BLOCK D: YETKAZIB BERUVCHILARGA TO‘LOV */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-indigo-100 text-indigo-700 text-xs">🏢</span>
                    YETKAZIB BERUVCHILARGA TO‘LOV
                  </h4>
                  <span className="font-heading font-black text-sm text-indigo-600">
                    Jami: {summary.supplierPaymentsTotal.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="divide-y divide-stone-200/60 dark:divide-stone-700/60 text-xs">
                  <div className="py-1.5 flex justify-between">
                    <span className="text-emerald-700 font-medium">💵 Naqd — Bugungi pul:</span>
                    <span className="font-bold font-mono text-emerald-700">{summary.supplierPaidTodayCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">💵 Naqd — Eski pul:</span>
                    <span className="font-bold font-mono">{summary.supplierPaidOldCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-sky-700 font-medium">💳 Click orqali:</span>
                    <span className="font-bold font-mono text-sky-700">{summary.supplierPaidClick.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-purple-700 font-medium">🏦 Bank hisobidan (Perechisleniya):</span>
                    <span className="font-bold font-mono text-purple-700">{summary.supplierPaidBank.toLocaleString()} so‘m</span>
                  </div>
                </div>
              </div>

              {/* BLOCK E: QARZDORLIK */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-red-100 text-red-700 text-xs">📒</span>
                    QARZDORLIK HOLATI
                  </h4>
                  <span className="font-heading font-black text-sm text-red-600">
                    Qoldiq qarz: {summary.totalRemainingDebt.toLocaleString()} so‘m
                  </span>
                </div>
                <div className="divide-y divide-stone-200/60 dark:divide-stone-700/60 text-xs">
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">Bugun yangi qarzga olingan:</span>
                    <span className="font-bold text-red-600 font-mono">+{summary.todayNewDebtIncurred.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">Bugun eski qarzlar bo‘yicha to‘langan:</span>
                    <span className="font-bold text-emerald-600 font-mono">-{summary.todayOldDebtPaid.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">Faol qarzdor firmalar soni:</span>
                    <span className="font-bold">{suppliers.filter((s) => s.current_debt > 0).length} ta firma</span>
                  </div>
                </div>
              </div>

              {/* BLOCK F: KASSA YAKUNI / REAL KASSA FORMULASI */}
              <div className="bg-stone-50 dark:bg-stone-800/40 rounded-2xl p-4 sm:p-5 border border-stone-200/80 dark:border-stone-700/60 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-blue-100 text-blue-700 text-xs">💵</span>
                    KASSA YAKUNI (REAL NAQD FORMULASI)
                  </h4>
                  <span className={`font-heading font-black text-sm ${isMatch ? 'text-emerald-600' : isDeficit ? 'text-red-600' : 'text-emerald-600'}`}>
                    Farq: {summary.cashDifference === 0 ? '0 (Mos)' : summary.cashDifference < 0 ? `-${Math.abs(summary.cashDifference).toLocaleString()}` : `+${summary.cashDifference.toLocaleString()}`}
                  </span>
                </div>
                <div className="divide-y divide-stone-200/60 dark:divide-stone-700/60 text-xs">
                  <div className="py-1 flex justify-between">
                    <span className="text-stone-500">1. Boshlang‘ich kassa:</span>
                    <span className="font-mono font-bold">{summary.startingCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1 flex justify-between text-emerald-600">
                    <span>2. + Bugungi naqd savdo:</span>
                    <span className="font-mono font-bold">+{summary.salesCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1 flex justify-between text-rose-600">
                    <span>3. - Bugungi kassadan firma to‘lovi:</span>
                    <span className="font-mono font-bold">-{summary.supplierPaidTodayCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1 flex justify-between text-rose-600">
                    <span>4. - Bugungi kassadan non to‘lovi:</span>
                    <span className="font-mono font-bold">-{summary.breadPaidTodayCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1 flex justify-between text-rose-600">
                    <span>5. - O‘sha kungi naqd xarajatlar:</span>
                    <span className="font-mono font-bold">-{summary.otherCashOut.toLocaleString()} so‘m</span>
                  </div>
                  {summary.todayOtherCashIncome > 0 && (
                    <div className="py-1 flex justify-between text-emerald-600">
                      <span>+ Boshqa naqd tushumlar:</span>
                      <span className="font-mono font-bold">+{summary.todayOtherCashIncome.toLocaleString()} so‘m</span>
                    </div>
                  )}
                  <div className="py-1.5 flex justify-between font-bold bg-white dark:bg-stone-900 px-2 rounded-lg">
                    <span>KUTILAYOTGAN NAQD:</span>
                    <span className={`font-mono text-sm ${summary.expectedCash < 0 ? 'text-red-600' : 'text-blue-600'}`}>{summary.expectedCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="py-1.5 flex justify-between font-bold bg-white dark:bg-stone-900 px-2 rounded-lg">
                    <span>REAL SANALGAN NAQD:</span>
                    <span className="text-stone-900 dark:text-white font-mono text-sm">{summary.actualCash.toLocaleString()} so‘m</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          5. TAB 2: INBOUND HISTORY (TOVAR KIRIMLARI TARIXI JADVALI, SECTION 20)
      ======================================================== */}
      {activeTab === 'inbound_history' && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100">
                Tovar kirimlari tarixi ({selectedDate})
              </h3>
              <p className="text-xs text-stone-500">
                Kun davomida qabul qilingan barcha mahsulotlar va to‘lov holati
              </p>
            </div>
            <button
              type="button"
              disabled={isClosed}
              onClick={() => setIsAddGoodsInboundModalOpen(true)}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tovar kirimi qo‘shish</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase text-[10px] font-bold">
                  <th className="py-3 px-3">Mahsulot</th>
                  <th className="py-3 px-3">Firma</th>
                  <th className="py-3 px-3 text-center">Miqdor</th>
                  <th className="py-3 px-3 text-right">Kelish narxi</th>
                  <th className="py-3 px-3 text-right">Jami</th>
                  <th className="py-3 px-3 text-center">To‘lov holati</th>
                  <th className="py-3 px-3 text-right">Qarz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {summary.inboundReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-stone-400">
                      Ushbu sanada tovar kirimlari mavjud emas.
                    </td>
                  </tr>
                ) : (
                  summary.inboundReceipts.flatMap((rec) =>
                    rec.items.map((it, idx) => (
                      <tr key={`${rec.id}-${idx}`} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                        <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                          {it.productName}
                        </td>
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-400">
                          {rec.supplier || 'Noma’lum'}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {it.quantity} {it.unit || 'dona'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {it.costPrice.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-blue-600">
                          {(it.quantity * it.costPrice).toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              rec.paymentStatus === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rec.paymentStatus === 'PARTIALLY_PAID'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {rec.paymentStatus === 'PAID'
                              ? 'To‘langan'
                              : rec.paymentStatus === 'PARTIALLY_PAID'
                              ? 'Qisman'
                              : 'Qarzdor'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-red-600">
                          {(rec.remainingDebt || 0).toLocaleString()} so‘m
                        </td>
                      </tr>
                    ))
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================
          6. TAB 3: BREAD ACCOUNTING (NON HISOBI, SECTION 30-48)
      ======================================================== */}
      {activeTab === 'bread' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl">🥖</span>
                <h3 className="font-heading font-black text-lg text-stone-900 dark:text-stone-100">
                  Non ta’minoti va qoldiq monitoringi
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                Ertalabki non partiyalari kelishi, kunlik sotuvlar va real qoldiq
              </p>
            </div>
            <button
              type="button"
              disabled={isClosed}
              onClick={() => setIsAddBreadInboundModalOpen(true)}
              className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-2xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>+ Non kirimi qo‘shish</span>
            </button>
          </div>

          {/* Bread Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {summary.breadItems.map((bi) => (
              <div
                key={bi.breadType}
                className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🍞</span>
                    <h4 className="font-heading font-black text-base text-stone-900 dark:text-stone-100">
                      {bi.breadType}
                    </h4>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 font-mono font-bold text-xs">
                    {bi.unitCostPrice.toLocaleString()} so‘m / dona
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center text-xs pt-2 border-t border-stone-100 dark:border-stone-800">
                  <div className="p-2 bg-stone-50 dark:bg-stone-800 rounded-xl">
                    <div className="text-[10px] text-stone-400">Boshlang‘ich</div>
                    <div className="font-bold text-sm font-mono mt-0.5">{bi.startingStock}</div>
                  </div>
                  <div className="p-2 bg-blue-50 dark:bg-blue-950/40 text-blue-700 rounded-xl">
                    <div className="text-[10px]">Kelgan</div>
                    <div className="font-black text-sm font-mono mt-0.5">+{bi.receivedQty}</div>
                  </div>
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 rounded-xl">
                    <div className="text-[10px]">Sotilgan</div>
                    <div className="font-black text-sm font-mono mt-0.5">-{bi.soldQty}</div>
                  </div>
                  <div className="p-2 bg-amber-50 dark:bg-amber-950/40 text-amber-800 rounded-xl">
                    <div className="text-[10px]">Qoldiq</div>
                    <div className="font-black text-sm font-mono mt-0.5">{bi.remainingStock}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          7. TAB 4: SUPPLIERS & DEBT (YETKAZIB BERUVCHILAR VA QARZ, SECTION 11, 21)
      ======================================================== */}
      {activeTab === 'suppliers_debt' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100">
                Yetkazib beruvchilar va qarzdorlik balansi
              </h3>
              <p className="text-xs text-stone-500">
                Barcha firmalar bo‘yicha tovar xaridi, to‘langan va jami qarz saldosi
              </p>
            </div>
            <button
              type="button"
              disabled={isClosed}
              onClick={() => setIsSupplierPaymentModalOpen(true)}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>+ Firma to‘lovi kiritish</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {suppliers.map((sup) => (
              <div
                key={sup.id}
                className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                      {sup.name}
                    </h4>
                    <p className="text-[11px] text-stone-500">{sup.category || 'Oziq-ovqat'}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      (sup.current_debt || 0) > 0 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {(sup.current_debt || 0) > 0 ? 'Qarzdor' : 'Qarzsiz'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs pt-2 border-t border-stone-100 dark:border-stone-800">
                  <div className="flex justify-between text-stone-500">
                    <span>Jami xarid:</span>
                    <span className="font-bold text-stone-800 dark:text-stone-200 font-mono">
                      {(sup.total_purchases || 0).toLocaleString()} so‘m
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-500">
                    <span>To‘langan:</span>
                    <span className="font-bold text-emerald-600 font-mono">
                      {(sup.total_paid || 0).toLocaleString()} so‘m
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-800 dark:text-stone-200 font-bold pt-1 border-t border-stone-100 dark:border-stone-800">
                    <span>Amaldagi qarz:</span>
                    <span className="font-black text-red-600 font-mono text-sm">
                      {(sup.current_debt || 0).toLocaleString()} so‘m
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedSupplierForDetails(sup)}
                    className="flex-1 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-all text-center cursor-pointer"
                  >
                    Qarz tafsilotlari
                  </button>
                  <button
                    type="button"
                    disabled={isClosed}
                    onClick={() => {
                      setSupPaymentSupplierId(sup.id);
                      setIsSupplierPaymentModalOpen(true);
                    }}
                    className="py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    To‘lash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          8. TAB 5: PHYSICAL CASH DRAWER
      ======================================================== */}
      {activeTab === 'cash_drawer' && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
            <div>
              <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100">
                Jismoniy naqd kassa balansi
              </h3>
              <p className="text-xs text-stone-500">
                Faqat "Bugungi puldan" to‘langan firma va non chiqimlari naqd tortmaga ta’sir qiladi
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCountCashModalOpen(true)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Calculator className="w-4 h-4" />
              <span>Kassani sanash</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800 space-y-2.5">
              <div className="font-bold text-stone-700 dark:text-stone-300 uppercase text-[11px]">
                Kassa tortmasi formulasi
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200">
                <span>Boshlang‘ich kassa:</span>
                <span className="font-bold font-mono">{summary.startingCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200 text-emerald-700">
                <span>+ Bugungi naqd savdo:</span>
                <span className="font-bold font-mono">+{summary.salesCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200 text-rose-700">
                <span>- Bugungi kassadan firma to‘lovi:</span>
                <span className="font-bold font-mono">-{summary.supplierPaidTodayCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200 text-rose-700">
                <span>- Bugungi kassadan non to‘lovi:</span>
                <span className="font-bold font-mono">-{summary.breadPaidTodayCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200 text-rose-700">
                <span>- O‘sha kungi naqd xarajatlar:</span>
                <span className="font-bold font-mono">-{summary.otherCashOut.toLocaleString()} so‘m</span>
              </div>
              {summary.todayOtherCashIncome > 0 && (
                <div className="flex justify-between py-1 border-b border-stone-200 text-emerald-700">
                  <span>+ Boshqa naqd tushumlar:</span>
                  <span className="font-bold font-mono">+{summary.todayOtherCashIncome.toLocaleString()} so‘m</span>
                </div>
              )}
              <div className="flex justify-between py-1.5 font-black text-sm bg-white dark:bg-stone-900 px-3 rounded-xl border">
                <span>KUTILAYOTGAN NAQD:</span>
                <span className={`font-mono ${summary.expectedCash < 0 ? 'text-red-600' : 'text-blue-600'}`}>{summary.expectedCash.toLocaleString()} so‘m</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800 space-y-2.5">
              <div className="font-bold text-stone-700 dark:text-stone-300 uppercase text-[11px]">
                Audit va tekshiruv
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200">
                <span>Real sanalgan naqd:</span>
                <span className="font-bold font-mono text-sm">{summary.actualCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-stone-200">
                <span>Farq:</span>
                <span className={`font-black font-mono text-sm ${isMatch ? 'text-emerald-600' : isDeficit ? 'text-red-600' : 'text-emerald-600'}`}>
                  {summary.cashDifference === 0 ? '0 so‘m' : summary.cashDifference < 0 ? `-${Math.abs(summary.cashDifference).toLocaleString()} so‘m` : `+${summary.cashDifference.toLocaleString()} so‘m`}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-stone-900 border text-xs font-semibold">
                {isMatch ? (
                  <span className="text-emerald-600 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4" /> Kassa to‘liq mos keldi!
                  </span>
                ) : isDeficit ? (
                  <span className="text-red-600 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Kassada kamomad aniqlandi!
                  </span>
                ) : (
                  <span className="text-emerald-600 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4" /> Kassada ortiqcha mablag‘ mavjud!
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          9. TAB 6: OPERATIONS TIMELINE
      ======================================================== */}
      {activeTab === 'operations' && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
              Kunlik barcha harakatlar auditi ({summary.operations.length})
            </h3>
            <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setOpTypeFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg ${opTypeFilter === 'ALL' ? 'bg-white font-bold shadow-xs' : 'text-stone-500'}`}
              >
                Hammasi
              </button>
              <button
                type="button"
                onClick={() => setOpTypeFilter('INCOME')}
                className={`px-2.5 py-1 rounded-lg ${opTypeFilter === 'INCOME' ? 'bg-emerald-600 text-white font-bold' : 'text-stone-500'}`}
              >
                Kirim
              </button>
              <button
                type="button"
                onClick={() => setOpTypeFilter('EXPENSE')}
                className={`px-2.5 py-1 rounded-lg ${opTypeFilter === 'EXPENSE' ? 'bg-red-600 text-white font-bold' : 'text-stone-500'}`}
              >
                Chiqim
              </button>
            </div>
          </div>

          <div className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
            {summary.operations
              .filter((o) => opTypeFilter === 'ALL' || o.type === opTypeFilter)
              .map((op) => (
                <div key={op.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base">{op.categoryIcon || '💰'}</span>
                    <div>
                      <div className="font-bold text-stone-900 dark:text-stone-100">{op.category}</div>
                      <div className="text-[11px] text-stone-400">
                        {op.time} • {op.cashier} • {op.paymentMethod} {op.note && `• ${op.note}`}
                      </div>
                    </div>
                  </div>
                  <div className={`font-mono font-bold text-sm ${op.type === 'INCOME' ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {op.type === 'INCOME' ? '+' : '-'}{op.amount.toLocaleString()} so‘m
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ========================================================
          10. TAB 7: REPORTS HISTORY & AUDIT SEARCH (REQUIREMENT 5)
      ======================================================== */}
      {activeTab === 'reports_history' && (
        <div className="space-y-4">
          {/* Header & Backup Controls */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
              <div>
                <h3 className="font-heading font-black text-lg text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <span>🗄️</span>
                  <span>KUNLIK KASSA HISOBOTLARI TARIXI VA AUDIT QIDIRUVI</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Har qanday sanadagi hisobotni qidirish, kassa farqi, kiritgan admin va audit izlarini ko‘rish
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateBackup}
                  disabled={isBackingUp}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <span>🛡️</span>
                  <span>{isBackingUp ? 'Zaxira olinmoqda...' : 'Zaxira (Backup) olish'}</span>
                </button>
                <button
                  type="button"
                  onClick={loadHistoryReports}
                  disabled={isHistoryLoading}
                  className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isHistoryLoading ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="space-y-3">
              {/* Quick Period Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-stone-500 mr-1">Davr:</span>
                {[
                  { id: 'today', label: 'Bugun' },
                  { id: 'yesterday', label: 'Kecha' },
                  { id: 'this_week', label: 'Bu hafta' },
                  { id: 'this_month', label: 'Bu oy' },
                  { id: 'all', label: 'Barchasi' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setHistoryPeriod(p.id as any);
                      setHistoryStartDate('');
                      setHistoryEndDate('');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      historyPeriod === p.id && !historyStartDate && !historyEndDate
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Advanced Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 mb-1">Boshlanish sanasi</label>
                  <input
                    type="date"
                    value={historyStartDate}
                    onChange={(e) => setHistoryStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-500 mb-1">Tugash sanasi</label>
                  <input
                    type="date"
                    value={historyEndDate}
                    onChange={(e) => setHistoryEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-500 mb-1">Holat</label>
                  <select
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs"
                  >
                    <option value="ALL">Barcha holatlar</option>
                    <option value="CLOSED">🔒 Yopilgan</option>
                    <option value="OPEN">🟢 Ochiq</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-500 mb-1">Filial</label>
                  <select
                    value={historyBranchFilter}
                    onChange={(e) => setHistoryBranchFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs"
                  >
                    <option value="Barcha filiallar">Barcha filiallar</option>
                    {availableBranches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="ID, sana, kassir admin yoki izoh bo‘yicha qidirish..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs focus:ring-2 focus:ring-red-500 focus:outline-none"
                />
              </div>
            </div>

            {/* KPI Summary Banner */}
            {historyTotals && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                <div className="bg-stone-50 dark:bg-stone-800/50 p-2.5 rounded-2xl border border-stone-200/50 dark:border-stone-800">
                  <div className="text-[10px] font-bold text-stone-400">JAMI SAVDO</div>
                  <div className="font-mono font-bold text-sm text-stone-900 dark:text-stone-100">
                    {(historyTotals.totalSales || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/20 p-2.5 rounded-2xl border border-emerald-200/50 dark:border-emerald-800/30">
                  <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">NAQD SAVDO</div>
                  <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300">
                    {(historyTotals.totalCashSales || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div className="bg-sky-50 dark:bg-sky-950/20 p-2.5 rounded-2xl border border-sky-200/50 dark:border-sky-800/30">
                  <div className="text-[10px] font-bold text-sky-600 dark:text-sky-400">KARTA / CLICK</div>
                  <div className="font-mono font-bold text-sm text-sky-700 dark:text-sky-300">
                    {(historyTotals.totalCardSales || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/20 p-2.5 rounded-2xl border border-rose-200/50 dark:border-rose-800/30">
                  <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">XARAJATLAR</div>
                  <div className="font-mono font-bold text-sm text-rose-700 dark:text-rose-300">
                    {(historyTotals.totalExpenses || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div className="bg-amber-50 dark:bg-amber-950/20 p-2.5 rounded-2xl border border-amber-200/50 dark:border-amber-800/30">
                  <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">FIRMALA GA BERILGAN</div>
                  <div className="font-mono font-bold text-sm text-amber-700 dark:text-amber-300">
                    {(historyTotals.totalSupplierPayments || 0).toLocaleString()} so‘m
                  </div>
                </div>
                <div className={`p-2.5 rounded-2xl border ${
                  historyTotals.totalDifference === 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200/50 text-emerald-700 dark:text-emerald-300'
                    : historyTotals.totalDifference < 0
                    ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200/50 text-rose-700 dark:text-rose-300'
                    : 'bg-blue-50 dark:bg-blue-950/20 border-blue-200/50 text-blue-700 dark:text-blue-300'
                }`}>
                  <div className="text-[10px] font-bold opacity-80">JAMI KASSA FARQI</div>
                  <div className="font-mono font-bold text-sm">
                    {historyTotals.totalDifference > 0 ? '+' : ''}{(historyTotals.totalDifference || 0).toLocaleString()} so‘m
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Reports List */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <span>Topilgan hisobotlar:</span>
                <span className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-xs font-mono font-bold">
                  {historyReports.length} ta
                </span>
              </h4>
            </div>

            {historyReports.length === 0 ? (
              <div className="py-12 text-center text-stone-400 space-y-2">
                <div className="text-3xl">📭</div>
                <p className="text-xs">Tanlangan mezonlar bo‘yicha kassa hisoboti topilmadi</p>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryPeriod('all');
                    setHistoryStartDate('');
                    setHistoryEndDate('');
                    setHistorySearchQuery('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  Filtrlarni tozalash
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-100 dark:border-stone-800 text-[11px] font-bold text-stone-400">
                      <th className="pb-2.5 font-bold">SANA / FILIAL</th>
                      <th className="pb-2.5 font-bold">JAMI SAVDO</th>
                      <th className="pb-2.5 font-bold">NAQD SAVDO</th>
                      <th className="pb-2.5 font-bold">KUTILGAN KASSA</th>
                      <th className="pb-2.5 font-bold">REAL SANALGAN</th>
                      <th className="pb-2.5 font-bold">FARQ</th>
                      <th className="pb-2.5 font-bold">HOLAT</th>
                      <th className="pb-2.5 font-bold">KASSIR</th>
                      <th className="pb-2.5 font-bold text-right">AMALLAR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {historyReports.map((rep) => {
                      const diff = rep.cash_difference || 0;
                      return (
                        <tr key={rep.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3">
                            <div className="font-bold text-stone-900 dark:text-stone-100 font-mono">
                              {rep.business_date}
                            </div>
                            <div className="text-[10px] text-stone-400">
                              {rep.branch} • {rep.shift || 'kunlik'}
                            </div>
                          </td>
                          <td className="py-3 font-mono font-bold text-stone-900 dark:text-stone-100">
                            {(rep.total_sales || 0).toLocaleString()} so‘m
                          </td>
                          <td className="py-3 font-mono text-emerald-600 font-bold">
                            {(rep.cash_sales || 0).toLocaleString()} so‘m
                          </td>
                          <td className="py-3 font-mono text-stone-600 dark:text-stone-300">
                            {(rep.expected_cash_balance || 0).toLocaleString()} so‘m
                          </td>
                          <td className="py-3 font-mono font-bold text-stone-900 dark:text-stone-100">
                            {(rep.actual_cash_balance || 0).toLocaleString()} so‘m
                          </td>
                          <td className="py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                                diff === 0
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : diff < 0
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                                  : 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                              }`}
                            >
                              {diff === 0 ? 'Mos 🟢' : `${diff > 0 ? '+' : ''}${diff.toLocaleString()} so‘m`}
                            </span>
                          </td>
                          <td className="py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                rep.status === 'CLOSED'
                                  ? 'bg-stone-100 text-stone-800 dark:bg-stone-800 dark:text-stone-200'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              }`}
                            >
                              {rep.status === 'CLOSED' ? '🔒 Yopilgan' : '🟢 Ochiq'}
                            </span>
                          </td>
                          <td className="py-3 text-stone-600 dark:text-stone-300">
                            {rep.created_by || 'Admin'}
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedReportDetail(rep)}
                              className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-bold transition-all cursor-pointer"
                            >
                              Ko‘rish 🔍
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detailed Modal for Selected Report */}
          {selectedReportDetail && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
              <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-stone-200 dark:border-stone-800 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
                  <div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      <span>📑</span>
                      <span>KASSA HISOBOTI: {selectedReportDetail.business_date}</span>
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      ID: {selectedReportDetail.id} • Filial: {selectedReportDetail.branch} • Kassir: {selectedReportDetail.created_by}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedReportDetail(null)}
                    className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-800">
                    <div className="text-[10px] font-bold text-stone-400">BOSHLANG‘ICH QOLDIQ</div>
                    <div className="font-mono font-bold text-sm text-stone-900 dark:text-stone-100 mt-0.5">
                      {(selectedReportDetail.opening_balance || 0).toLocaleString()} so‘m
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30">
                    <div className="text-[10px] font-bold text-emerald-600">JAMI SAVDO</div>
                    <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {(selectedReportDetail.total_sales || 0).toLocaleString()} so‘m
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-800">
                    <div className="text-[10px] font-bold text-stone-400">NAQD SAVDO</div>
                    <div className="font-mono font-bold text-sm text-stone-900 dark:text-stone-100 mt-0.5">
                      {(selectedReportDetail.cash_sales || 0).toLocaleString()} so‘m
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-800">
                    <div className="text-[10px] font-bold text-stone-400">KARTA / CLICK / QR</div>
                    <div className="font-mono font-bold text-sm text-stone-900 dark:text-stone-100 mt-0.5">
                      {((selectedReportDetail.card_sales || 0) + (selectedReportDetail.online_sales || 0) + (selectedReportDetail.qr_sales || 0)).toLocaleString()} so‘m
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-800/30">
                    <div className="text-[10px] font-bold text-rose-600">CHIQIMLAR + FIRMALAR</div>
                    <div className="font-mono font-bold text-sm text-rose-700 dark:text-rose-300 mt-0.5">
                      {((selectedReportDetail.cash_expenses || 0) + (selectedReportDetail.supplier_payments || 0) + (selectedReportDetail.bread_payments || 0)).toLocaleString()} so‘m
                    </div>
                  </div>

                  <div className={`p-3 rounded-2xl border ${
                    selectedReportDetail.cash_difference === 0
                      ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200/50 text-emerald-800 dark:text-emerald-200'
                      : selectedReportDetail.cash_difference < 0
                      ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200/50 text-rose-800 dark:text-rose-200'
                      : 'bg-blue-50 dark:bg-blue-950/20 border-blue-200/50 text-blue-800 dark:text-blue-200'
                  }`}>
                    <div className="text-[10px] font-bold opacity-80">KASSA FARQI</div>
                    <div className="font-mono font-bold text-sm mt-0.5">
                      {selectedReportDetail.cash_difference > 0 ? '+' : ''}{(selectedReportDetail.cash_difference || 0).toLocaleString()} so‘m
                    </div>
                  </div>
                </div>

                {/* Expected vs Actual Drawer Breakdown */}
                <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 space-y-2 text-xs">
                  <div className="font-bold text-stone-800 dark:text-stone-200">Kassa tortmasi balansi:</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-stone-500">Hisob-kitob bo‘yicha kutilgan kassa:</span>
                      <div className="font-mono font-bold text-stone-900 dark:text-stone-100">
                        {(selectedReportDetail.expected_cash_balance || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                    <div>
                      <span className="text-stone-500">Haqiqiy sanalgan naqd qoldiq:</span>
                      <div className="font-mono font-bold text-stone-900 dark:text-stone-100">
                        {(selectedReportDetail.actual_cash_balance || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>
                  {selectedReportDetail.notes && (
                    <div className="text-[11px] text-stone-500 border-t border-stone-200/50 pt-1.5">
                      <span className="font-bold">Izoh:</span> {selectedReportDetail.notes}
                    </div>
                  )}
                </div>

                {/* Audit Trail Timeline */}
                {Array.isArray(selectedReportDetail.audit_trail) && selectedReportDetail.audit_trail.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="font-bold text-xs text-stone-600 dark:text-stone-300">
                      Audit tarixi & O‘zgarishlar ({selectedReportDetail.audit_trail.length}):
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selectedReportDetail.audit_trail.map((entry, idx) => (
                        <div key={idx} className="p-2 rounded-xl bg-stone-50 dark:bg-stone-800 text-[11px] flex items-center justify-between">
                          <div>
                            <span className="font-bold text-stone-700 dark:text-stone-200">{entry.action}</span>
                            <span className="text-stone-400 ml-1.5">({entry.user})</span>
                            {entry.details && <div className="text-stone-500 text-[10px] mt-0.5">{entry.details}</div>}
                          </div>
                          <div className="text-[10px] font-mono text-stone-400 whitespace-nowrap">
                            {new Date(entry.timestamp).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Modal Footer Controls */}
                <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(selectedReportDetail.business_date);
                      setSelectedBranch(selectedReportDetail.branch);
                      setActiveTab('unified_report');
                      setSelectedReportDetail(null);
                    }}
                    className="px-4 py-2 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-black transition-all cursor-pointer"
                  >
                    Ushbu kunga o‘tish 📅
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReportDetail(null)}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Yopish
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          MODALS
      ======================================================== */}

      {/* 0. BULK CASH REGISTER REPORT MODAL (Persistent Multi-payment Entry) */}
      {isBulkRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-stone-200 dark:border-stone-800 my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 text-lg">
                  📑
                </div>
                <div>
                  <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100">
                    KUNLIK KASSA KIRIMLARI VA HISOBOTI
                  </h3>
                  <p className="text-[11px] text-stone-500 font-medium">
                    Sana: {selectedDate} | Filial: {selectedBranch}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkRegisterModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto pr-1 space-y-4 text-xs">
              {/* Informational banner */}
              <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <span className="text-base shrink-0">🛡️</span>
                <p className="text-[11px] leading-relaxed">
                  <strong>Doimiy saqlash kafolati:</strong> Kiritilgan barcha to‘lovlar server va ma’lumotlar bazasiga tranzaksiya orqali mustahkam yoziladi. Sahifadan chiqib qaytsangiz yoki server qayta ishga tushsa ham summalar 0 ga aylanmaydi.
                </p>
              </div>

              {/* Section 1: Starting Cash */}
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/60 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-black text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                    <span>🏦</span> <span>Kassaning boshlang‘ich qoldig‘i (Ertalabki pul)</span>
                  </label>
                  <span className="text-[10px] text-stone-500 font-mono">so‘m</span>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  value={bulkOpeningCash}
                  onChange={(e) => setBulkOpeningCash(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-black rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 focus:outline-emerald-500"
                />
              </div>

              {/* Section 2: Cash & Non-cash Sales */}
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Kunlik tushumlar va to‘lov turlari</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Naqd savdo */}
                  <div className="p-2.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-1">
                    <label className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1">
                      <span>💵</span> <span>Naqd savdo (Kassa)</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkCashSales}
                      onChange={(e) => setBulkCashSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Boshqa naqd kirim */}
                  <div className="p-2.5 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-200/80 dark:border-emerald-800/40 space-y-1">
                    <label className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1">
                      <span>💰</span> <span>Boshqa naqd kirimlar</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkOtherIncome}
                      onChange={(e) => setBulkOtherIncome(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Uzcard */}
                  <div className="p-2.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/60 space-y-1">
                    <label className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1">
                      <span>💳</span> <span>Uzcard to‘lovlari</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkUzcardSales}
                      onChange={(e) => setBulkUzcardSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Humo */}
                  <div className="p-2.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 space-y-1">
                    <label className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1">
                      <span>💳</span> <span>Humo to‘lovlari</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkHumoSales}
                      onChange={(e) => setBulkHumoSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Click */}
                  <div className="p-2.5 rounded-2xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800/60 space-y-1">
                    <label className="font-bold text-sky-900 dark:text-sky-300 flex items-center gap-1">
                      <span>📱</span> <span>Click to‘lovlari</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkClickSales}
                      onChange={(e) => setBulkClickSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Payme */}
                  <div className="p-2.5 rounded-2xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800/60 space-y-1">
                    <label className="font-bold text-teal-900 dark:text-teal-300 flex items-center gap-1">
                      <span>🟢</span> <span>Payme to‘lovlari</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkPaymeSales}
                      onChange={(e) => setBulkPaymeSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* Terminal / POS */}
                  <div className="p-2.5 rounded-2xl bg-violet-50/60 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/60 space-y-1">
                    <label className="font-bold text-violet-900 dark:text-violet-300 flex items-center gap-1">
                      <span>📠</span> <span>Terminal (POS umumiy)</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkTerminalSales}
                      onChange={(e) => setBulkTerminalSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-stone-900"
                    />
                  </div>

                  {/* QR to'lov */}
                  <div className="p-2.5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/60 space-y-1">
                    <label className="font-bold text-purple-900 dark:text-purple-300 flex items-center gap-1">
                      <span>📲</span> <span>QR to‘lov</span>
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={bulkQrSales}
                      onChange={(e) => setBulkQrSales(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-stone-900"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Expenses and Actual Cash */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Chiqimlar */}
                <div className="p-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/60 space-y-1">
                  <label className="font-bold text-rose-900 dark:text-rose-300 flex items-center gap-1">
                    <span>💸</span> <span>Kunlik naqd chiqimlar (Xarajatlar)</span>
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={bulkCashExpenses}
                    onChange={(e) => setBulkCashExpenses(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-stone-900"
                  />
                  <span className="text-[10px] text-rose-600 block">Kassadan chiqarilgan naqd summa</span>
                </div>

                {/* Kassir sanagan haqiqiy naqd pul */}
                <div className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 space-y-1">
                  <label className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1">
                    <span>🧮</span> <span>Sanalgan haqiqiy naqd pul (Kassir hisobi)</span>
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={bulkActualCash}
                    onChange={(e) => setBulkActualCash(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 text-xs font-black rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-900"
                  />
                  <span className="text-[10px] text-amber-600 block">Kassa tortmasida mavjud naqd pul</span>
                </div>
              </div>

              {/* Section 4: Live Math & Financial Integrity Formula */}
              {(() => {
                const open = Number(bulkOpeningCash) || 0;
                const cSales = Number(bulkCashSales) || 0;
                const oInc = Number(bulkOtherIncome) || 0;
                const exp = Number(bulkCashExpenses) || 0;
                const expCash = open + cSales + oInc - exp;
                const actCash = Number(bulkActualCash) || 0;
                const diff = actCash - expCash;
                const nonCash = (Number(bulkUzcardSales) || 0) + (Number(bulkHumoSales) || 0) + (Number(bulkClickSales) || 0) + (Number(bulkPaymeSales) || 0) + (Number(bulkTerminalSales) || 0) + (Number(bulkQrSales) || 0);
                const turnover = cSales + oInc + nonCash;

                return (
                  <div className="p-3.5 rounded-2xl bg-stone-100 dark:bg-stone-800/70 border border-stone-200 dark:border-stone-700 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-black uppercase text-stone-600 dark:text-stone-300">
                      <span>Aniq moliyaviy hisob-kitob (Formula):</span>
                      <span className="font-mono text-emerald-600 font-bold">Jami savdo: {turnover.toLocaleString()} so‘m</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border">
                        <div className="text-[10px] text-stone-500">Boshlang‘ich</div>
                        <div className="font-black text-xs font-mono">{open.toLocaleString()}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border">
                        <div className="text-[10px] text-stone-500">Naqd kirimlar</div>
                        <div className="font-black text-xs font-mono text-emerald-600">+{(cSales + oInc).toLocaleString()}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border">
                        <div className="text-[10px] text-stone-500">Naqd chiqimlar</div>
                        <div className="font-black text-xs font-mono text-rose-600">-{(exp).toLocaleString()}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border">
                        <div className="text-[10px] text-stone-500">Kutilgan naqd qoldiq</div>
                        <div className="font-black text-xs font-mono text-stone-800 dark:text-stone-100">{expCash.toLocaleString()}</div>
                      </div>
                    </div>

                    {/* Diff banner */}
                    <div className={`p-2.5 rounded-xl border flex items-center justify-between font-bold text-xs ${
                      diff === 0
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : diff < 0
                        ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                        : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                    }`}>
                      <div className="flex items-center gap-1.5">
                        <span>{diff === 0 ? '🟢' : diff < 0 ? '🔴' : '🔵'}</span>
                        <span>
                          {diff === 0
                            ? 'Kassa to‘liq mos: Kamomad yoki ortiqchalik yo‘q'
                            : diff < 0
                            ? `Kamomad (Yetishmayotgan naqd pul):`
                            : `Ortiqcha naqd pul:`}
                        </span>
                      </div>
                      <div className="font-mono text-sm font-black">
                        {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Section 5: Notes & Daily closing */}
              <div className="space-y-2">
                <div>
                  <label className="block font-bold mb-1 text-stone-600 dark:text-stone-300">
                    Izoh yoki kassir qaydlari
                  </label>
                  <input
                    type="text"
                    value={bulkNotes}
                    onChange={(e) => setBulkNotes(e.target.value)}
                    placeholder="Masalan: 1-smena yakuniy hisoboti, terminal cheklari solishtirildi"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>

                <label className="flex items-center gap-2 p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={bulkCloseDay}
                    onChange={(e) => setBulkCloseDay(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="font-black text-stone-800 dark:text-stone-200">
                      Kunni rasman yopish (Daily Close)
                    </div>
                    <div className="text-[10px] text-stone-500">
                      Belgilansa, hisobot tasdiqlanadi va kassa holati «YOPILGAN» deb qayd etiladi.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Modal actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t shrink-0">
              <button
                type="button"
                onClick={() => setIsBulkRegisterModalOpen(false)}
                className="px-4 py-2 rounded-xl text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 font-bold transition-all cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isSubmittingBulk}
                onClick={handleSaveBulkRegister}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmittingBulk ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saqlanmoqda...</span>
                  </>
                ) : (
                  <>
                    <span>💾</span>
                    <span>Bazaga doimiy saqlash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. ADD INCOME MODAL (Payme & Terminal REMOVED!) */}
      {isAddIncomeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg">💰 KIRIM QO‘SHISH</h3>
              <button type="button" onClick={() => setIsAddIncomeModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>
            <form onSubmit={handleAddIncome} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1.5 text-stone-600">Kirim turi (To‘lov kanali) *</label>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'CASH', label: '💵 Naqd', activeColor: 'bg-emerald-600 border-emerald-600' },
                    { id: 'CLICK', label: '📱 Click', activeColor: 'bg-sky-600 border-sky-600' },
                    { id: 'UZCARD', label: '💳 Uzcard', activeColor: 'bg-indigo-600 border-indigo-600' },
                    { id: 'HUMO', label: '💳 Humo', activeColor: 'bg-amber-600 border-amber-600' },
                    { id: 'QR', label: '📲 QR to‘lov', activeColor: 'bg-purple-600 border-purple-600' },
                    { id: 'FIRMA', label: '🏢 Firma', activeColor: 'bg-teal-600 border-teal-600' },
                    { id: 'OTHER', label: '💰 Boshqa', activeColor: 'bg-stone-600 border-stone-600' },
                  ].map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setIncChannel(ch.id as any);
                        if (ch.id === 'QR' && (!incCategory || incCategory === 'Boshqa kirim' || incCategory === 'Kassa kirimi')) {
                          setIncCategory('QR tushumi');
                        }
                      }}
                      className={`py-2 px-2 rounded-xl font-bold border transition-all text-center text-xs ${
                        incChannel === ch.id
                          ? `${ch.activeColor} text-white shadow-xs`
                          : 'bg-stone-50 border-stone-200 hover:bg-stone-100 text-stone-700'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600">Summa (so‘m) *</label>
                <input
                  type="number"
                  value={incAmount}
                  onChange={(e) => setIncAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-2xl border font-mono font-bold text-base focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600">Kirim sababi / Tavsif</label>
                <input
                  type="text"
                  value={incCategory}
                  onChange={(e) => setIncCategory(e.target.value)}
                  placeholder="Masalan: Tovar qaytarishdan kirim"
                  className="w-full px-3.5 py-2 rounded-2xl border text-xs"
                />
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600">Izoh</label>
                <input
                  type="text"
                  value={incNote}
                  onChange={(e) => setIncNote(e.target.value)}
                  placeholder="Qo‘shimcha izoh..."
                  className="w-full px-3.5 py-2 rounded-2xl border text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddIncomeModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  KIRIMNI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. ADD GOODS INBOUND MODAL (MULTI-ITEM, SECTIONS 2, 3, 4) */}
      {isAddGoodsInboundModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border my-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2">
                <span>📦</span>
                <span>TOVAR KIRIMI (YETKAZIB BERUVCHIDAN QABUL QILISH)</span>
              </h3>
              <button type="button" onClick={() => setIsAddGoodsInboundModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleAddGoodsInbound} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-stone-600">Yetkazib beruvchi / Firma *</label>
                  <input
                    type="text"
                    value={inboundSupplier}
                    onChange={(e) => setInboundSupplier(e.target.value)}
                    placeholder="Masalan: UNO, Coca-Cola..."
                    className="w-full px-3 py-2 rounded-xl border font-bold text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-stone-600">Sana *</label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border font-bold text-xs"
                    required
                  />
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-700">Mahsulotlar ro‘yxati:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setInboundItems((prev) => [
                        ...prev,
                        { productName: '', quantity: 1, unit: 'dona', costPrice: 0 },
                      ])
                    }
                    className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Mahsulot qo‘shish</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {inboundItems.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-2 bg-stone-50 dark:bg-stone-800 rounded-xl border">
                      <input
                        type="text"
                        placeholder="Mahsulot nomi (e.g. UNO Cappuccino)"
                        value={item.productName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInboundItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, productName: val } : it))
                          );
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold bg-white dark:bg-stone-700"
                        required
                      />
                      <input
                        type="number"
                        placeholder="Miqdor"
                        value={item.quantity || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setInboundItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, quantity: val } : it))
                          );
                        }}
                        className="w-20 px-2 py-1.5 rounded-lg border text-xs font-mono font-bold text-center bg-white dark:bg-stone-700"
                        required
                      />
                      <input
                        type="number"
                        placeholder="Narx"
                        value={item.costPrice || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setInboundItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, costPrice: val } : it))
                          );
                        }}
                        className="w-24 px-2 py-1.5 rounded-lg border text-xs font-mono font-bold text-right bg-white dark:bg-stone-700"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setInboundItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-stone-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-between font-black text-sm p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl text-blue-900 dark:text-blue-200">
                  <span>JAMI TOVAR KIRIMI:</span>
                  <span className="font-mono">{inboundTotalSum.toLocaleString()} so‘m</span>
                </div>
              </div>

              {/* Payment Status & Strict 4 Categories */}
              <div className="space-y-3 pt-2 border-t">
                <div>
                  <label className="block font-bold mb-1.5 text-stone-600">To‘lov holati *</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'PAID', label: 'To‘langan' },
                      { id: 'PARTIALLY_PAID', label: 'Qisman to‘langan' },
                      { id: 'CREDIT', label: 'Qarzdor (100% Qarz)' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setInboundPaymentStatus(st.id as any)}
                        className={`py-2 rounded-xl font-bold border text-center ${
                          inboundPaymentStatus === st.id
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-stone-50 border-stone-200 hover:bg-stone-100 text-stone-700'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {inboundPaymentStatus !== 'CREDIT' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1 text-stone-600">To‘lov turi (4 ta kategoriya) *</label>
                      <select
                        value={inboundPaymentMethod}
                        onChange={(e) => setInboundPaymentMethod(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl border font-bold text-xs"
                      >
                        <option value="TODAY_CASH">💵 Naqd — Bugungi pul (Kassadan)</option>
                        <option value="OLD_CASH">💵 Naqd — Eski pul (Zaxiradan)</option>
                        <option value="CLICK">💳 Click</option>
                        <option value="BANK_TRANSFER">🏦 Bank hisobidan (Perechisleniya)</option>
                      </select>
                    </div>

                    {inboundPaymentStatus === 'PARTIALLY_PAID' && (
                      <div>
                        <label className="block font-bold mb-1 text-stone-600">To‘langan summa (so‘m) *</label>
                        <input
                          type="number"
                          value={inboundPaidAmount}
                          onChange={(e) => setInboundPaidAmount(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs"
                          required
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddGoodsInboundModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  TOVAR KIRIMINI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. ADD BREAD INBOUND MODAL */}
      {isAddBreadInboundModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2">
                <span>🥖</span>
                <span>NON KIRIMI VA TO‘LOVI</span>
              </h3>
              <button type="button" onClick={() => setIsAddBreadInboundModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleAddBreadInbound} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1 text-stone-600">Non turi *</label>
                <select
                  value={breadType}
                  onChange={(e) => setBreadType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border font-bold text-xs"
                >
                  <option value="Oddiy Patir Non">Oddiy Patir Non</option>
                  <option value="Bulka Non">Bulka Non</option>
                  <option value="Issiq tandir noni (Katta)">Issiq tandir noni (Katta)</option>
                  <option value="Samarqand patir noni">Samarqand patir noni</option>
                  <option value="Oq qolipli non (Buxanka)">Oq qolipli non (Buxanka)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1 text-stone-600">Yetkazib beruvchi *</label>
                <input
                  type="text"
                  value={breadSupplier}
                  onChange={(e) => setBreadSupplier(e.target.value)}
                  placeholder="Masalan: Samarqand Non Markazi"
                  className="w-full px-3 py-2 rounded-xl border font-bold text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-stone-600">Miqdor (dona) *</label>
                  <input
                    type="number"
                    value={breadQty}
                    onChange={(e) => setBreadQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-stone-600">Bir dona narxi (so‘m) *</label>
                  <input
                    type="number"
                    value={breadCostPrice}
                    onChange={(e) => setBreadCostPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs"
                    required
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl flex justify-between font-black text-amber-900">
                <span>JAMI SUMMA:</span>
                <span className="font-mono">{((Number(breadQty) || 0) * (Number(breadCostPrice) || 0)).toLocaleString()} so‘m</span>
              </div>

              {/* Bread Payment Method */}
              <div>
                <label className="block font-bold mb-1 text-stone-600">To‘lov turi *</label>
                <select
                  value={breadPaymentMethod}
                  onChange={(e) => setBreadPaymentMethod(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl border font-bold text-xs"
                >
                  <option value="TODAY_CASH">💵 Naqd — BUGUNGI KASSA (Bugungi kassadan ayriladi)</option>
                  <option value="OLD_CASH">💵 Naqd — ESKI PUL (Kassaga ta’sir qilmaydi)</option>
                  <option value="CLICK">💳 CLICK</option>
                  <option value="CREDIT">📒 QARZ</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddBreadInboundModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  NON KIRIMINI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. SUPPLIER PAYMENT MODAL (STRICT 4 CATEGORIES) */}
      {isSupplierPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2">
                <span>🏢</span>
                <span>YETKAZIB BERUVCHIGA TO‘LOV QILISH</span>
              </h3>
              <button type="button" onClick={() => setIsSupplierPaymentModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <form onSubmit={handleSupplierPaymentSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1 text-stone-600">Yetkazib beruvchi / Firma *</label>
                <select
                  value={supPaymentSupplierId}
                  onChange={(e) => setSupPaymentSupplierId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border font-bold text-xs"
                  required
                >
                  <option value="">-- Firmani tanlang --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Qarz: {(s.current_debt || 0).toLocaleString()} so‘m)
                    </option>
                  ))}
                </select>
              </div>

              {/* 4 STRICT CATEGORIES */}
              <div>
                <label className="block font-bold mb-1.5 text-stone-600">To‘lov kategoriyasi (4 ta qat’iy usul) *</label>
                <div className="space-y-2">
                  {[
                    {
                      id: 'TODAY_CASH',
                      title: '1. 💵 Naqd — BUGUNGI PUL',
                      desc: 'Bugun kassaga tushgan naqd puldan beriladi (Bugungi kassa chiqimiga qo‘shiladi)',
                    },
                    {
                      id: 'OLD_CASH',
                      title: '2. 💵 Naqd — ESKI PUL',
                      desc: 'Oldingi kunlardan qolgan puldan beriladi (Bugungi naqd kassaga ta’sir qilmaydi)',
                    },
                    {
                      id: 'CLICK',
                      title: '3. 💳 CLICK',
                      desc: 'Click orqali to‘lanadi (Bugungi naqd kassaga ta’sir qilmaydi)',
                    },
                    {
                      id: 'BANK_TRANSFER',
                      title: '4. 🏦 BANK HISOB RAQAMIDAN / PERECHISLENIYA',
                      desc: 'Bank hisobidan o‘tkaziladi (Bugungi naqd kassaga ta’sir qilmaydi)',
                    },
                  ].map((cat) => (
                    <label
                      key={cat.id}
                      className={`p-3 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                        supPaymentSourceType === cat.id
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 shadow-xs'
                          : 'border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_source"
                        checked={supPaymentSourceType === cat.id}
                        onChange={() => setSupPaymentSourceType(cat.id as any)}
                        className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div>
                        <div className="font-bold text-stone-900 dark:text-stone-100">{cat.title}</div>
                        <div className="text-[11px] text-stone-500 mt-0.5">{cat.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1 text-stone-600">To‘lov summasi (so‘m) *</label>
                <input
                  type="number"
                  value={supPaymentAmount}
                  onChange={(e) => setSupPaymentAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-2xl border font-mono font-bold text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1 text-stone-600">Izoh</label>
                <input
                  type="text"
                  value={supPaymentNote}
                  onChange={(e) => setSupPaymentNote(e.target.value)}
                  placeholder="Masalan: 7-oktabrdagi invoice uchun to‘lov"
                  className="w-full px-3.5 py-2 rounded-2xl border text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSupplierPaymentModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  TO‘LOVNI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. SUPPLIER DEBT DRILLDOWN MODAL */}
      {selectedSupplierForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-heading font-black text-lg">{selectedSupplierForDetails.name}</h3>
                <p className="text-xs text-stone-500">Qarz tafsilotlari va to‘lovlar tarixi</p>
              </div>
              <button type="button" onClick={() => setSelectedSupplierForDetails(null)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-3 bg-stone-50 rounded-xl">
                <div className="text-stone-400">Jami xarid</div>
                <div className="font-bold text-sm font-mono mt-0.5">
                  {(selectedSupplierForDetails.total_purchases || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-800 rounded-xl">
                <div>To‘langan</div>
                <div className="font-black text-sm font-mono mt-0.5">
                  {(selectedSupplierForDetails.total_paid || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 bg-red-50 text-red-800 rounded-xl">
                <div>Qolgan qarz</div>
                <div className="font-black text-sm font-mono mt-0.5">
                  {(selectedSupplierForDetails.current_debt || 0).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-xs text-stone-700">Firma bo‘yicha to‘lovlar tarixi:</div>
              <div className="divide-y text-xs max-h-48 overflow-y-auto">
                {db
                  .getSupplierPayments()
                  .filter((sp) => sp.supplier_id === selectedSupplierForDetails.id)
                  .map((sp) => (
                    <div key={sp.id} className="py-2 flex justify-between">
                      <div>
                        <span className="font-semibold">{sp.date}</span> — {sp.note || 'To‘lov'}
                        <div className="text-[10px] text-stone-400">Manba: {sp.source_type}</div>
                      </div>
                      <span className="font-mono font-bold text-emerald-600">
                        {sp.amount.toLocaleString()} so‘m
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedSupplierForDetails(null)}
                className="px-5 py-2 bg-stone-900 text-white rounded-xl text-xs font-bold"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. REAL CASH COUNT (DENOMINATION CALCULATOR) MODAL */}
      {isCountCashModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border my-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg">🧮 REAL KASSANI SANASH</h3>
              <button type="button" onClick={() => setIsCountCashModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-stone-100 p-1 rounded-2xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setCountMode('calculator')}
                className={`flex-1 py-1.5 rounded-xl ${countMode === 'calculator' ? 'bg-white shadow-xs' : 'text-stone-500'}`}
              >
                🧮 Kupura sanagich
              </button>
              <button
                type="button"
                onClick={() => setCountMode('manual')}
                className={`flex-1 py-1.5 rounded-xl ${countMode === 'manual' ? 'bg-white shadow-xs' : 'text-stone-500'}`}
              >
                💵 Umumiy summa kiritish
              </button>
            </div>

            {countMode === 'calculator' ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {[200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000].map((denom) => {
                  const qty = cashDenominations[denom] || 0;
                  return (
                    <div key={denom} className="flex items-center justify-between gap-3 p-2 bg-stone-50 rounded-xl border text-xs">
                      <span className="font-mono font-bold min-w-[90px]">{denom.toLocaleString()} so‘m</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-stone-400">x</span>
                        <input
                          type="number"
                          min="0"
                          value={qty || ''}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value) || 0);
                            setCashDenominations((prev) => ({ ...prev, [denom]: val }));
                          }}
                          placeholder="0"
                          className="w-16 px-2 py-1 rounded-lg border text-center font-mono font-bold bg-white"
                        />
                      </div>
                      <span className="font-mono font-bold min-w-[90px] text-right">
                        {(denom * qty).toLocaleString()} so‘m
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold mb-1 text-stone-600">Sanalgan naqd pul summasi:</label>
                <input
                  type="number"
                  value={manualCountAmount}
                  onChange={(e) => setManualCountAmount(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border font-mono font-black text-xl text-center"
                />
              </div>
            )}

            <div className="p-4 rounded-2xl bg-stone-100 border text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-stone-500">Kutilayotgan naqd:</span>
                <span className="font-bold font-mono">{summary.expectedCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Real sanalgan:</span>
                <span className="text-blue-600 font-mono text-sm">{activeCountedCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between pt-1 border-t font-black text-sm">
                <span>Farq:</span>
                <span className={liveCashDifference === 0 ? 'text-emerald-600' : liveCashDifference < 0 ? 'text-red-600' : 'text-emerald-600'}>
                  {liveCashDifference === 0 ? '0 so‘m (Mos 🟢)' : liveCashDifference < 0 ? `Kamomad: -${Math.abs(liveCashDifference).toLocaleString()} so‘m 🔴` : `Ortiqcha: +${liveCashDifference.toLocaleString()} so‘m 🟢`}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setIsCountCashModalOpen(false)} className="px-4 py-2 font-bold text-stone-500">
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveCashCount}
                className="px-6 py-2.5 bg-emerald-600 text-white rounded-2xl font-bold shadow-md cursor-pointer"
              >
                SANASHNI SAQLASH
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. CLOSE REGISTER MODAL */}
      {isCloseRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2 text-red-600">
                <Lock className="w-5 h-5" />
                <span>KUNLIK KASSANI YOPISH</span>
              </h3>
              <button type="button" onClick={() => setIsCloseRegisterModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <div className="bg-stone-50 p-4 rounded-2xl space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b">
                <span>Sana:</span>
                <span className="font-bold">{summary.date}</span>
              </div>
              <div className="flex justify-between py-1 border-b">
                <span>Jami savdo:</span>
                <span className="font-bold text-emerald-600 font-mono">+{summary.totalSales.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b">
                <span>Kutilgan naqd:</span>
                <span className="font-bold text-blue-600 font-mono">{summary.expectedCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b">
                <span>Real naqd:</span>
                <span className="font-bold font-mono">{summary.actualCash.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 font-black">
                <span>Farq:</span>
                <span className={summary.cashDifference === 0 ? 'text-emerald-600' : summary.cashDifference < 0 ? 'text-red-600' : 'text-emerald-600'}>
                  {summary.cashDifference === 0 ? '0 (Mos)' : summary.cashDifference < 0 ? `Kamomad: -${Math.abs(summary.cashDifference).toLocaleString()}` : `Ortiqcha: +${summary.cashDifference.toLocaleString()}`}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 text-xs font-bold">
              <button type="button" onClick={() => setIsCloseRegisterModalOpen(false)} className="px-4 py-2 text-stone-500">
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleCloseRegister}
                className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-2xl shadow-md cursor-pointer flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>TASDIQLASH VA YOPISH</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STARTING CASH MODAL (KUN BOSHIDAGI QOLDIQNI O‘RNATISH) */}
      {isStartingCashModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2">
                <span>💵</span>
                <span>Kun boshidagi naqd qoldiq</span>
              </h3>
              <button type="button" onClick={() => setIsStartingCashModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>
            <form onSubmit={handleSaveStartingCash} className="space-y-4 text-xs">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs">
                Kun boshidagi kassa qoldig‘i oldingi kundan qolgan yoki ertalab kassaga kiritilgan naqd puldir. Ushbu mablag‘ bugungi savdoga qo‘shilmaydi, faqat kassa yakuniy qoldig‘iga ta’sir qiladi.
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  Kun boshidagi naqd summa (so‘m) *
                </label>
                <input
                  type="number"
                  value={startingCashInput}
                  onChange={(e) => setStartingCashInput(e.target.value)}
                  placeholder={summary.startingCash.toString()}
                  className="w-full px-3.5 py-2.5 rounded-2xl border font-mono font-bold text-base focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  autoFocus
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsStartingCashModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  QOLDIQNI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD GENERAL EXPENSE MODAL (BOSHQA XARAJATLAR / DO'KON / UY / SHAXSIY) */}
      {isAddExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border my-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2">
                <span>🧾</span>
                <span>XARAJAT / CHIQIM QO‘SHISH</span>
              </h3>
              <button type="button" onClick={() => setIsAddExpenseModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>
            <form onSubmit={handleAddExpense} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  Xarajat toifasi *
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl border font-bold text-xs"
                  required
                >
                  <option value="Do‘konning boshqa xarajatlari">Do‘konning boshqa xarajatlari (ijara, kommunal, ta’mir)</option>
                  <option value="Uy uchun olingan mahsulotlar / ro‘zg‘or">Uy uchun olingan mahsulotlar / ro‘zg‘or</option>
                  <option value="Shaxsiy ehtiyojlar uchun olingan pul">Shaxsiy ehtiyojlar uchun olingan pul</option>
                  <option value="Boshqa naqd chiqimlar">Boshqa naqd chiqimlar</option>
                  <option value="Xodimlar maoshi / avans">Xodimlar maoshi / avans</option>
                  <option value="Transport va yoqilg‘i">Transport va yoqilg‘i</option>
                  <option value="Xo‘jalik / paket / qadoq">Xo‘jalik / paket / qadoq</option>
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  To‘lov usuli va manbasi *
                </label>
                <div className="space-y-2">
                  {[
                    {
                      id: 'CASH',
                      title: '💵 1. Bugungi kassa naqdi (CASH)',
                      desc: 'Bugun savdodan tushgan kassadan to‘lanadi. Kassa naqd qoldig‘ini kamaytiradi.',
                    },
                    {
                      id: 'OLD_CASH',
                      title: '💼 2. Eski pul zaxirasi (OLD_CASH)',
                      desc: 'Oldingi kunlardan qolgan puldan beriladi. Bugungi kassa qoldig‘iga ta’sir qilmaydi.',
                    },
                    {
                      id: 'CLICK',
                      title: '💳 3. Click orqali (CLICK)',
                      desc: 'Click hamyonidan to‘lanadi. Kassa naqd puliga ta’sir qilmaydi.',
                    },
                    {
                      id: 'BANK',
                      title: '🏦 4. Bank hisobidan (BANK)',
                      desc: 'Bank hisob raqamidan o‘tkaziladi. Kassa naqd puliga ta’sir qilmaydi.',
                    },
                  ].map((m) => (
                    <label
                      key={m.id}
                      className={`p-2.5 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                        expMethod === m.id
                          ? 'border-red-600 bg-red-50 dark:bg-red-950/40 shadow-xs'
                          : 'border-stone-200 hover:bg-stone-50 dark:border-stone-800'
                      }`}
                    >
                      <input
                        type="radio"
                        name="expense_method"
                        checked={expMethod === m.id}
                        onChange={() => setExpMethod(m.id as any)}
                        className="mt-0.5 text-red-600 focus:ring-red-500"
                      />
                      <div>
                        <div className="font-bold text-stone-900 dark:text-stone-100">{m.title}</div>
                        <div className="text-[11px] text-stone-500 mt-0.5">{m.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  Chiqim summasi (so‘m) *
                </label>
                <input
                  type="number"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-2xl border font-mono font-bold text-base focus:ring-2 focus:ring-red-500 focus:outline-none"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  Kimga / Kim olgan (masalan: Kassir, Ota, Ona, O‘zim)
                </label>
                <input
                  type="text"
                  value={expRecipient}
                  onChange={(e) => setExpRecipient(e.target.value)}
                  placeholder="Masalan: Uy ro‘zg‘ori uchun"
                  className="w-full px-3.5 py-2 rounded-2xl border text-xs"
                />
              </div>

              <div>
                <label className="block font-bold mb-1.5 text-stone-600 dark:text-stone-300">
                  Izoh
                </label>
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="Xarajat sababi..."
                  className="w-full px-3.5 py-2 rounded-2xl border text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddExpenseModalOpen(false)}
                  className="px-4 py-2 font-bold text-stone-500 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-bold shadow-md cursor-pointer"
                >
                  CHIQIMNI SAQLASH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. TELEGRAM REPORT MODAL */}
      {isTelegramModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-heading font-black text-base sm:text-lg flex items-center gap-2 text-sky-600">
                <Send className="w-5 h-5" />
                <span>TELEGRAM HISOBOTI</span>
              </h3>
              <button type="button" onClick={() => setIsTelegramModalOpen(false)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>

            <pre className="bg-stone-50 dark:bg-stone-800 p-4 rounded-2xl text-[12px] font-mono whitespace-pre-wrap max-h-72 overflow-y-auto border leading-relaxed">
              {telegramReportText}
            </pre>

            <div className="flex items-center justify-between gap-2 pt-2 text-xs font-bold">
              <button
                type="button"
                onClick={handleCopyTelegramText}
                className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-2xl flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Nusxa olish</span>
              </button>

              <button
                type="button"
                onClick={handleShareTelegramUrl}
                className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-2xl shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Telegramda ochish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. PRINT THERMAL RECEIPT MODAL */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl border my-auto">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-heading font-bold text-sm">Z-Hisobot Chek (80mm)</h3>
              <button type="button" onClick={() => setIsPrintModalOpen(false)}>
                <X className="w-4 h-4 text-stone-400" />
              </button>
            </div>

            <div className="bg-white text-black p-4 rounded-xl border border-dashed border-stone-300 font-mono text-[11px] space-y-2 shadow-inner">
              <div className="text-center space-y-0.5">
                <div className="font-black text-sm">SAHAR.UZ</div>
                <div className="text-[10px]">"Sahardan arzon narxlar!"</div>
                <div className="text-[10px] font-bold">KUNLIK KASSA Z-HISOBOTI</div>
                <div className="text-[9px] text-stone-500">
                  Sana: {summary.date} • {summary.branch}
                </div>
                <div className="text-[9px] text-stone-500">Kassir: {summary.cashierName}</div>
              </div>

              <div className="border-t border-dashed pt-2 space-y-1">
                <div className="font-bold">SAVDO:</div>
                <div className="flex justify-between">
                  <span>Naqd:</span>
                  <span>{summary.salesCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Click:</span>
                  <span>{summary.salesClick.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Uzcard/Humo:</span>
                  <span>{(summary.salesUzcard + summary.salesHumo).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Terminal:</span>
                  <span>{summary.salesTerminal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-dotted pt-0.5">
                  <span>JAMI SAVDO:</span>
                  <span>{summary.totalSales.toLocaleString()} UZS</span>
                </div>
              </div>

              <div className="border-t border-dashed pt-2 space-y-1">
                <div className="font-bold">NON, FIRMA VA BOSHQA CHIQIMLAR:</div>
                <div className="flex justify-between">
                  <span>Firma (Bugungi kassa):</span>
                  <span>{summary.supplierPaidTodayCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Non (Bugungi kassa):</span>
                  <span>{summary.breadPaidTodayCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Boshqa xarajatlar:</span>
                  <span>{summary.otherCashOut.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Firma (Eski pul):</span>
                  <span>{summary.supplierPaidOldCash.toLocaleString()}</span>
                </div>
              </div>

              <div className="border-t border-dashed pt-2 space-y-1">
                <div className="font-bold">KASSA QOLDIG‘I:</div>
                <div className="flex justify-between">
                  <span>Boshlang‘ich kassa:</span>
                  <span>{summary.startingCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kutilgan naqd:</span>
                  <span>{summary.expectedCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Real sanalgan:</span>
                  <span>{summary.actualCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-black text-xs pt-1 border-t border-dotted">
                  <span>FARQ:</span>
                  <span>
                    {summary.cashDifference === 0
                      ? '0 UZS (Mos)'
                      : summary.cashDifference < 0
                      ? `-${Math.abs(summary.cashDifference).toLocaleString()} UZS`
                      : `+${summary.cashDifference.toLocaleString()} UZS`}
                  </span>
                </div>
              </div>

              <div className="text-center text-[9px] text-stone-500 pt-2 border-t border-dashed">
                Holat: {summary.isClosed ? 'YOPILDI 🔒' : 'OCHIQ 🟢'} • {getTashkentTimeString()}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1 text-xs font-bold">
              <button type="button" onClick={() => setIsPrintModalOpen(false)} className="px-3 py-2 text-stone-600">
                Yopish
              </button>
              <button
                type="button"
                onClick={() => {
                  window.print();
                  showToast('Chek chiqarishga yuborildi', 'info');
                }}
                className="px-4 py-2 bg-stone-900 text-white rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Chop etish</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
