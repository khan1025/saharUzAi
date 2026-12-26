import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  RotateCcw,
  RefreshCw,
  Search,
  Plus,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Building2,
  Truck,
  User,
  ShoppingBag,
  DollarSign,
  FileText,
  Filter,
  Check,
  ChevronRight,
  Printer,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  HelpCircle,
  TrendingDown,
  Percent,
  Calendar,
  X,
  Send,
  Eye,
  AlertCircle,
  Download,
  CreditCard,
  Layers,
  Store,
  ChevronDown,
} from 'lucide-react';
import {
  CustomerReturnRecord,
  SupplierReturnRecord,
  ReturnReasonDef,
  ReturnsKPIData,
  ProductReturnCondition,
  SupplierSettlementMethod,
} from '../../../types';
import { returnsService } from '../../../services/returnsService';
import { haptic } from '../../../utils/haptic';

interface ReturnsManagementWorkspaceProps {
  onExit?: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type MainTab =
  | 'dashboard'
  | 'customer_returns'
  | 'supplier_returns'
  | 'approvals'
  | 'history'
  | 'reasons'
  | 'reports'
  | 'settings';

export const ReturnsManagementWorkspace: React.FC<ReturnsManagementWorkspaceProps> = ({
  onExit,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [kpi, setKpi] = useState<ReturnsKPIData | null>(null);

  // Customer returns list state
  const [customerReturns, setCustomerReturns] = useState<CustomerReturnRecord[]>([]);
  const [customerFilterStatus, setCustomerFilterStatus] = useState<string>('ALL');
  const [customerSearch, setCustomerSearch] = useState('');

  // Supplier returns list state
  const [supplierReturns, setSupplierReturns] = useState<SupplierReturnRecord[]>([]);
  const [supplierFilterStatus, setSupplierFilterStatus] = useState<string>('ALL');
  const [supplierSearch, setSupplierSearch] = useState('');

  // Reasons & Settings
  const [reasons, setReasons] = useState<ReturnReasonDef[]>([]);
  const [settings, setSettings] = useState<{
    approvalThresholdUzs: number;
    autoApproveSellableCustomerReturns: boolean;
    requirePhotoForDamaged: boolean;
    allowCashbackReversal: boolean;
  }>({
    approvalThresholdUzs: 500000,
    autoApproveSellableCustomerReturns: true,
    requirePhotoForDamaged: true,
    allowCashbackReversal: true,
  });

  // Modal states
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [selectedReturnDetails, setSelectedReturnDetails] = useState<any | null>(null);
  const [rejectModalData, setRejectModalData] = useState<{
    id: string;
    type: 'CUSTOMER' | 'SUPPLIER';
    isOpen: boolean;
  }>({ id: '', type: 'CUSTOMER', isOpen: false });
  const [rejectReasonText, setRejectReasonText] = useState('');

  // Customer Return Creation Form State
  const [saleSearchQuery, setSaleSearchQuery] = useState('');
  const [isSearchingSale, setIsSearchingSale] = useState(false);
  const [foundSale, setFoundSale] = useState<any | null>(null);
  const [selectedReturnItems, setSelectedReturnItems] = useState<
    Array<{
      productId: string;
      productName: string;
      barcode?: string;
      unit: string;
      originalQuantity: number;
      previouslyReturnedQuantity: number;
      availableReturnQuantity: number;
      returnQuantity: number;
      originalUnitPrice: number;
      allocatedDiscount: number;
      refundableAmount: number;
      condition: ProductReturnCondition;
      reason: string;
    }>
  >([]);
  const [customerRefundMethod, setCustomerRefundMethod] = useState<
    'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'CASHBACK' | 'ORIGINAL'
  >('ORIGINAL');
  const [customerReturnNote, setCustomerReturnNote] = useState('');
  const [customerReturnSubmitting, setCustomerReturnSubmitting] = useState(false);

  // Supplier Return Creation Form State
  const [intakeSearchQuery, setIntakeSearchQuery] = useState('');
  const [isSearchingIntake, setIsSearchingIntake] = useState(false);
  const [foundIntake, setFoundIntake] = useState<any | null>(null);
  const [selectedSupplierItems, setSelectedSupplierItems] = useState<
    Array<{
      inboundItemId: string;
      productId: string;
      productName: string;
      barcode?: string;
      unit: string;
      originalQuantity: number;
      previouslyReturnedQuantity: number;
      availableReturnQuantity: number;
      returnQuantity: number;
      unitPurchasePrice: number;
      totalReturnValue: number;
      condition: 'DAMAGED' | 'EXPIRED' | 'DEFECTIVE' | 'EXCESS' | 'QUALITY_ISSUE' | 'OTHER';
      reason: string;
    }>
  >([]);
  const [supplierSettlementMethod, setSupplierSettlementMethod] =
    useState<SupplierSettlementMethod>('DEBT_ADJUSTMENT');
  const [supplierReturnNote, setSupplierReturnNote] = useState('');
  const [supplierReturnSubmitting, setSupplierReturnSubmitting] = useState(false);

  // Load all data
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [kpiData, custData, supData, reasonsData, settingsData] = await Promise.all([
        returnsService.getKPI(),
        returnsService.getCustomerReturns({
          status: customerFilterStatus,
          search: customerSearch,
          limit: 100,
        }),
        returnsService.getSupplierReturns({
          status: supplierFilterStatus,
          search: supplierSearch,
          limit: 100,
        }),
        returnsService.getReturnReasons(),
        returnsService.getSettings(),
      ]);

      if (kpiData) setKpi(kpiData);
      if (custData) setCustomerReturns(custData.returns);
      if (supData) setSupplierReturns(supData.returns);
      if (reasonsData) setReasons(reasonsData);
      if (settingsData) setSettings(settingsData);
    } catch {
      showToast('Ma’lumotlarni yuklashda xatolik', 'warning');
    } finally {
      setLoading(false);
    }
  }, [customerFilterStatus, customerSearch, supplierFilterStatus, supplierSearch, showToast]);

  useEffect(() => {
    loadData();
    const handleSync = () => loadData();
    window.addEventListener('sahar:returns-updated', handleSync);
    return () => {
      window.removeEventListener('sahar:returns-updated', handleSync);
    };
  }, [loadData]);

  // Pending Approvals queue
  const pendingApprovals = useMemo(() => {
    const custPending = customerReturns.filter((r) => r.workflowStatus === 'PENDING_APPROVAL');
    const supPending = supplierReturns.filter((r) => r.workflowStatus === 'PENDING_APPROVAL');
    return [
      ...custPending.map((r) => ({ ...r, entityType: 'CUSTOMER' as const })),
      ...supPending.map((r) => ({ ...r, entityType: 'SUPPLIER' as const })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [customerReturns, supplierReturns]);

  // Combined History
  const returnsHistory = useMemo(() => {
    const list: Array<any> = [
      ...customerReturns.map((r) => ({ ...r, entityType: 'CUSTOMER' })),
      ...supplierReturns.map((r) => ({ ...r, entityType: 'SUPPLIER' })),
    ];
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [customerReturns, supplierReturns]);

  // Search original sale handler
  const handleSearchSale = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!saleSearchQuery.trim()) return;
    setIsSearchingSale(true);
    haptic.impact('light');
    try {
      const res = await returnsService.searchSale(saleSearchQuery);
      if (res) {
        setFoundSale(res);
        // Pre-initialize selected return items with 0 returnQuantity
        setSelectedReturnItems(
          res.items.map((it: any) => ({
            productId: it.productId,
            productName: it.productName,
            barcode: it.barcode,
            unit: it.unit,
            originalQuantity: it.originalQuantity,
            previouslyReturnedQuantity: it.previouslyReturnedQuantity,
            availableReturnQuantity: it.availableReturnQuantity,
            returnQuantity: 0,
            originalUnitPrice: it.unitPrice,
            allocatedDiscount: it.allocatedDiscount || 0,
            refundableAmount: 0,
            condition: 'SELLABLE' as ProductReturnCondition,
            reason: 'Mijoz fikrini o‘zgartirdi',
          }))
        );
      } else {
        setFoundSale(null);
        showToast('Xarid cheki yoki buyurtma topilmadi', 'warning');
      }
    } catch {
      showToast('Qidiruvda xatolik', 'warning');
    } finally {
      setIsSearchingSale(false);
    }
  };

  // Update Customer Return Item quantity
  const handleCustomerItemQtyChange = (productId: string, qty: number) => {
    setSelectedReturnItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const validQty = Math.max(0, Math.min(qty, it.availableReturnQuantity));
        const lineRefund = validQty * (it.originalUnitPrice - it.allocatedDiscount);
        return {
          ...it,
          returnQuantity: validQty,
          refundableAmount: lineRefund,
        };
      })
    );
  };

  const handleCustomerItemConditionChange = (
    productId: string,
    condition: ProductReturnCondition
  ) => {
    setSelectedReturnItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, condition } : it))
    );
  };

  const handleCustomerItemReasonChange = (productId: string, reason: string) => {
    setSelectedReturnItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, reason } : it))
    );
  };

  // Customer Return Submission
  const calculatedCustomerTotalRefund = useMemo(() => {
    return selectedReturnItems.reduce((sum, it) => sum + (it.refundableAmount || 0), 0);
  }, [selectedReturnItems]);

  const activeCustomerItemsToReturn = useMemo(() => {
    return selectedReturnItems.filter((it) => it.returnQuantity > 0);
  }, [selectedReturnItems]);

  const handleCustomerReturnSubmit = async () => {
    if (!foundSale || activeCustomerItemsToReturn.length === 0) {
      showToast('Qaytarish uchun kamida 1 ta mahsulot miqdorini kiriting', 'warning');
      return;
    }

    setCustomerReturnSubmitting(true);
    haptic.impact('medium');
    try {
      const payload = {
        type: 'CUSTOMER' as const,
        sourceType: foundSale.sourceType,
        sourceId: foundSale.transactionId,
        sourceNumber: foundSale.transactionNumber,
        customerId: foundSale.customer.id,
        customerName: foundSale.customer.name,
        customerPhone: foundSale.customer.phone,
        branch: foundSale.branch,
        cashierName: foundSale.cashierName,
        items: activeCustomerItemsToReturn.map((it, idx) => ({
          id: `item-${idx}-${Date.now()}`,
          ...it,
        })),
        totalRefundAmount: calculatedCustomerTotalRefund,
        originalTotalAmount: foundSale.totalAmount,
        originalPaymentMethod: foundSale.paymentMethod,
        refundMethod: customerRefundMethod === 'ORIGINAL' ? (foundSale.paymentMethod as any) : customerRefundMethod,
        cashbackEarnedToReverse: 0,
        cashbackRedeemedToRestore: 0,
        notes: customerReturnNote,
        createdBy: 'Super Admin',
      };

      const res = await returnsService.createCustomerReturn(payload);
      if (res.success && res.record) {
        showToast(
          res.record.workflowStatus === 'COMPLETED'
            ? `Qaytarish (${res.record.returnNumber}) muvaffaqiyatli yakunlandi!`
            : `Qaytarish (${res.record.returnNumber}) tasdiqlash uchun yuborildi!`,
          'success'
        );
        setIsCustomerModalOpen(false);
        setFoundSale(null);
        setSelectedReturnItems([]);
        setSaleSearchQuery('');
        loadData();
      } else {
        showToast(res.error || 'Qaytarishni yaratishda xatolik', 'warning');
      }
    } catch {
      showToast('Xatolik yuz berdi', 'warning');
    } finally {
      setCustomerReturnSubmitting(false);
    }
  };

  // Search Intake handler
  const handleSearchIntake = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!intakeSearchQuery.trim()) return;
    setIsSearchingIntake(true);
    haptic.impact('light');
    try {
      const res = await returnsService.searchIntake(intakeSearchQuery);
      if (res) {
        setFoundIntake(res);
        setSelectedSupplierItems(
          res.items.map((it: any) => ({
            inboundItemId: it.inboundItemId,
            productId: it.productId,
            productName: it.productName,
            barcode: it.barcode,
            unit: it.unit,
            originalQuantity: it.originalQuantity,
            previouslyReturnedQuantity: it.previouslyReturnedQuantity,
            availableReturnQuantity: it.availableReturnQuantity,
            returnQuantity: 0,
            unitPurchasePrice: it.unitPurchasePrice,
            totalReturnValue: 0,
            condition: 'DAMAGED' as const,
            reason: 'Muddati o‘tgan yoki shikastlangan',
          }))
        );
      } else {
        setFoundIntake(null);
        showToast('Tovar kirimi hujjati topilmadi', 'warning');
      }
    } catch {
      showToast('Qidiruvda xatolik', 'warning');
    } finally {
      setIsSearchingIntake(false);
    }
  };

  // Supplier items quantity change
  const handleSupplierItemQtyChange = (inboundItemId: string, qty: number) => {
    setSelectedSupplierItems((prev) =>
      prev.map((it) => {
        if (it.inboundItemId !== inboundItemId) return it;
        const validQty = Math.max(0, Math.min(qty, it.availableReturnQuantity));
        const lineTotal = validQty * it.unitPurchasePrice;
        return {
          ...it,
          returnQuantity: validQty,
          totalReturnValue: lineTotal,
        };
      })
    );
  };

  const handleSupplierItemConditionChange = (
    inboundItemId: string,
    condition: any
  ) => {
    setSelectedSupplierItems((prev) =>
      prev.map((it) => (it.inboundItemId === inboundItemId ? { ...it, condition } : it))
    );
  };

  const handleSupplierItemReasonChange = (inboundItemId: string, reason: string) => {
    setSelectedSupplierItems((prev) =>
      prev.map((it) => (it.inboundItemId === inboundItemId ? { ...it, reason } : it))
    );
  };

  const calculatedSupplierTotalValue = useMemo(() => {
    return selectedSupplierItems.reduce((sum, it) => sum + (it.totalReturnValue || 0), 0);
  }, [selectedSupplierItems]);

  const activeSupplierItemsToReturn = useMemo(() => {
    return selectedSupplierItems.filter((it) => it.returnQuantity > 0);
  }, [selectedSupplierItems]);

  const handleSupplierReturnSubmit = async () => {
    if (!foundIntake || activeSupplierItemsToReturn.length === 0) {
      showToast('Kamida 1 ta mahsulot qaytarish miqdorini belgilang', 'warning');
      return;
    }

    setSupplierReturnSubmitting(true);
    haptic.impact('medium');
    try {
      const payload = {
        type: 'SUPPLIER' as const,
        supplierId: foundIntake.supplier.id,
        supplierName: foundIntake.supplier.name,
        supplierInn: foundIntake.supplier.inn,
        inboundReceiptId: foundIntake.inboundId,
        inboundReceiptNumber: foundIntake.receiptNumber,
        invoiceNumber: foundIntake.invoiceNumber,
        branch: foundIntake.branch,
        items: activeSupplierItemsToReturn.map((it, idx) => ({
          id: `sup-it-${idx}-${Date.now()}`,
          ...it,
        })),
        totalReturnValue: calculatedSupplierTotalValue,
        settlementMethod: supplierSettlementMethod,
        notes: supplierReturnNote,
        createdBy: 'Super Admin',
      };

      const res = await returnsService.createSupplierReturn(payload);
      if (res.success && res.record) {
        showToast(
          res.record.workflowStatus === 'COMPLETED'
            ? `Firmaga qaytarish (${res.record.returnNumber}) muvaffaqiyatli amalga oshirildi!`
            : `Firmaga qaytarish (${res.record.returnNumber}) tasdiqlash uchun yuborildi!`,
          'success'
        );
        setIsSupplierModalOpen(false);
        setFoundIntake(null);
        setSelectedSupplierItems([]);
        setIntakeSearchQuery('');
        loadData();
      } else {
        showToast(res.error || 'Qaytarishda xatolik', 'warning');
      }
    } catch {
      showToast('Xatolik yuz berdi', 'warning');
    } finally {
      setSupplierReturnSubmitting(false);
    }
  };

  // Approve / Reject actions
  const handleApprove = async (id: string, type: 'CUSTOMER' | 'SUPPLIER') => {
    haptic.notification('success');
    try {
      if (type === 'CUSTOMER') {
        const res = await returnsService.approveCustomerReturn(id, 'Super Admin');
        if (res.success) {
          showToast('Mijoz qaytarishi tasdiqlandi va inventar/moliya yangilandi', 'success');
          loadData();
        } else {
          showToast(res.error || 'Xatolik', 'warning');
        }
      } else {
        const res = await returnsService.approveSupplierReturn(id, 'Super Admin');
        if (res.success) {
          showToast('Firmaga qaytarish tasdiqlandi va hisob-kitob yangilandi', 'success');
          loadData();
        } else {
          showToast(res.error || 'Xatolik', 'warning');
        }
      }
    } catch {
      showToast('Tasdiqlashda xatolik', 'warning');
    }
  };

  const handleOpenReject = (id: string, type: 'CUSTOMER' | 'SUPPLIER') => {
    setRejectModalData({ id, type, isOpen: true });
    setRejectReasonText('');
  };

  const handleConfirmReject = async () => {
    if (!rejectReasonText.trim()) {
      showToast('Rad etish sababini kiriting', 'warning');
      return;
    }
    haptic.notification('warning');
    try {
      if (rejectModalData.type === 'CUSTOMER') {
        const res = await returnsService.rejectCustomerReturn(
          rejectModalData.id,
          'Super Admin',
          rejectReasonText.trim()
        );
        if (res.success) {
          showToast('Qaytarish rad etildi', 'info');
          setRejectModalData({ id: '', type: 'CUSTOMER', isOpen: false });
          loadData();
        }
      } else {
        const res = await returnsService.rejectSupplierReturn(
          rejectModalData.id,
          'Super Admin',
          rejectReasonText.trim()
        );
        if (res.success) {
          showToast('Firmaga qaytarish rad etildi', 'info');
          setRejectModalData({ id: '', type: 'CUSTOMER', isOpen: false });
          loadData();
        }
      }
    } catch {
      showToast('Rad etishda xatolik', 'warning');
    }
  };

  return (
    <div className="space-y-4 animate-fade-in text-slate-100 max-w-7xl mx-auto pb-12">
      {/* Header Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-amber-500 via-rose-500 to-red-600 flex items-center justify-center text-white shadow-lg shadow-rose-500/20 shrink-0">
            <RotateCcw className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-white font-heading">
                Qaytarishlar Boshqaruvi
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20">
                ERP RMS v2.0
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Mijozlardan va yetkazib beruvchilarga tovar qaytarish, hisob-kitob va inventar integratsiyasi
            </p>
          </div>
        </div>

        {/* Global Quick Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <button
            type="button"
            onClick={() => {
              setIsCustomerModalOpen(true);
              setFoundSale(null);
              setSaleSearchQuery('');
            }}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>Mijoz qaytarishi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsSupplierModalOpen(true);
              setFoundIntake(null);
              setIntakeSearchQuery('');
            }}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-bold text-xs shadow-md shadow-amber-600/20 transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>Firmaga qaytarish</span>
          </button>

          <button
            type="button"
            onClick={() => loadData()}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main RMS Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-slate-900/80 border border-slate-800 rounded-2xl p-2">
        {[
          { id: 'dashboard', label: 'Dashboard', icon: TrendingDown },
          {
            id: 'customer_returns',
            label: 'Mijoz qaytarishlari',
            icon: ArrowDownLeft,
            badge: customerReturns.length,
          },
          {
            id: 'supplier_returns',
            label: 'Firmaga qaytarish',
            icon: ArrowUpRight,
            badge: supplierReturns.length,
          },
          {
            id: 'approvals',
            label: 'Tasdiqlash kutilmoqda',
            icon: ShieldCheck,
            badge: pendingApprovals.length,
            badgeColor: 'bg-amber-500 text-slate-950',
          },
          { id: 'history', label: 'Qaytarishlar tarixi', icon: Clock },
          { id: 'reasons', label: 'Qaytarish sabablari', icon: HelpCircle },
          { id: 'reports', label: 'Hisobot & Tahlil', icon: FileText },
          { id: 'settings', label: 'Sozlamalar', icon: SlidersHorizontal },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                haptic.impact('light');
                setActiveTab(tab.id as MainTab);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-2 ${
                isActive
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    tab.badgeColor || (isActive ? 'bg-white text-rose-600' : 'bg-slate-800 text-slate-400')
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' && kpi && (
        <div className="space-y-4">
          {/* KPI Cards Row */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* Total Returns */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-xs">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Jami qaytarishlar
              </div>
              <div className="text-2xl font-black text-white">{kpi.totalReturns} ta</div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <span>Bugun: {kpi.todayReturnsCount} ta</span>
              </div>
            </div>

            {/* Total Customer Refunds */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-xs">
              <div className="text-[11px] font-semibold text-rose-400 uppercase tracking-wider">
                Mijozga to‘langan
              </div>
              <div className="text-xl font-black text-rose-400">
                {kpi.totalCustomerRefundsValue.toLocaleString()} so‘m
              </div>
              <div className="text-[10px] text-slate-500">
                {kpi.customerReturnsCount} ta mijoz chekidan
              </div>
            </div>

            {/* Total Supplier Returns Value */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-xs">
              <div className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">
                Firmaga qaytarilgan
              </div>
              <div className="text-xl font-black text-amber-400">
                {kpi.totalSupplierReturnsValue.toLocaleString()} so‘m
              </div>
              <div className="text-[10px] text-slate-500">
                {kpi.supplierReturnsCount} ta nakladnoydan
              </div>
            </div>

            {/* Pending Approvals */}
            <div
              onClick={() => setActiveTab('approvals')}
              className="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 space-y-1 cursor-pointer transition-all shadow-xs"
            >
              <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>Kutilayotganlar</span>
                {kpi.pendingApprovalsCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                )}
              </div>
              <div className="text-2xl font-black text-amber-300">{kpi.pendingApprovalsCount} ta</div>
              <div className="text-[10px] text-slate-400">Ko‘rib chiqish kutilmoqda</div>
            </div>

            {/* Return Rate % */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-xs">
              <div className="text-[11px] font-semibold text-indigo-400 uppercase tracking-wider">
                Qaytarish foizi
              </div>
              <div className="text-2xl font-black text-indigo-300">{kpi.returnRatePercent}%</div>
              <div className="text-[10px] text-slate-500">Umumiy savdoga nisbatan</div>
            </div>
          </div>

          {/* Quick Analytics Breakdown & Workflow Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Condition Breakdown */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Layers className="w-4 h-4 text-rose-400" />
                <span>Tovarlar holati bo‘yicha taqsimot</span>
              </h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="flex items-center gap-2 text-emerald-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Sotuvga yaroqli (SELLABLE)
                  </span>
                  <span className="font-bold text-white">Ombor qoldig‘iga qo‘shilgan</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="flex items-center gap-2 text-rose-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    Nuqsonli / Yaroqsiz (DAMAGED)
                  </span>
                  <span className="font-bold text-white">Shikastlangan omborga</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="flex items-center gap-2 text-amber-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Muddati o‘tgan (EXPIRED)
                  </span>
                  <span className="font-bold text-white">Hisobdan chiqarilgan</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="flex items-center gap-2 text-cyan-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    Karantin / Ekspertiza (QUARANTINE)
                  </span>
                  <span className="font-bold text-white">Tekshiruv kutilmoqda</span>
                </div>
              </div>
            </div>

            {/* Recent Pending Approvals Widget */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>Tasdiqlash talab etiladigan oxirgi arizalar</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('approvals')}
                  className="text-xs text-amber-400 hover:underline font-bold"
                >
                  Barchasi ({pendingApprovals.length})
                </button>
              </div>

              {pendingApprovals.length === 0 ? (
                <div className="py-10 text-center text-slate-500 text-xs">
                  Ayni paytda tasdiqlash kutilayotgan qaytarishlar yo‘q. Barcha arizalar ko‘rib chiqilgan!
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {pendingApprovals.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-white">{item.returnNumber}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                              item.entityType === 'CUSTOMER'
                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            }`}
                          >
                            {item.entityType === 'CUSTOMER' ? 'Mijoz' : 'Firma'}
                          </span>
                        </div>
                        <p className="text-slate-400 text-[11px]">
                          {item.entityType === 'CUSTOMER'
                            ? `Xaridor: ${item.customerName} (${item.sourceNumber})`
                            : `Firma: ${item.supplierName} (${item.inboundReceiptNumber})`}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-center">
                        <span className="font-mono font-black text-rose-400">
                          {((item.entityType === 'CUSTOMER' ? item.totalRefundAmount : item.totalReturnValue) || 0).toLocaleString()} so‘m
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApprove(item.id, item.entityType)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Tasdiqlash
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenReject(item.id, item.entityType)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 font-bold text-[11px] cursor-pointer"
                          >
                            Rad etish
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CUSTOMER RETURNS */}
      {activeTab === 'customer_returns' && (
        <div className="space-y-3">
          {/* Filter & Search Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Qaytarish raqami, chek raqami, mijoz ismi yoki tel raqami..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <select
                value={customerFilterStatus}
                onChange={(e) => setCustomerFilterStatus(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
              >
                <option value="ALL">Barcha holatlar</option>
                <option value="COMPLETED">Yakunlangan (COMPLETED)</option>
                <option value="PENDING_APPROVAL">Tasdiqlash kutilmoqda</option>
                <option value="APPROVED">Tasdiqlangan</option>
                <option value="REJECTED">Rad etilgan</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsCustomerModalOpen(true);
                setFoundSale(null);
                setSaleSearchQuery('');
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi qaytarish</span>
            </button>
          </div>

          {/* List Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-3.5">Hujjat #</th>
                    <th className="py-3 px-3.5">Asl Chek / Buyurtma</th>
                    <th className="py-3 px-3.5">Mijoz</th>
                    <th className="py-3 px-3.5">Mahsulotlar</th>
                    <th className="py-3 px-3.5 text-right">Qaytarilgan summa</th>
                    <th className="py-3 px-3.5">To‘lov usuli</th>
                    <th className="py-3 px-3.5">Holat</th>
                    <th className="py-3 px-3.5 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {customerReturns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500 text-xs">
                        Mijoz qaytarishlari mavjud emas. Yuqoridagi «Yangi qaytarish» tugmasidan foydalaning.
                      </td>
                    </tr>
                  ) : (
                    customerReturns.map((ret) => (
                      <tr key={ret.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3.5 font-mono font-bold text-white whitespace-nowrap">
                          {ret.returnNumber}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="font-mono text-slate-300">{ret.sourceNumber}</span>
                          <span className="block text-[10px] text-slate-500">
                            {new Date(ret.createdAt).toLocaleDateString('uz-UZ')}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="font-medium text-white">{ret.customerName}</span>
                          {ret.customerPhone && (
                            <span className="block text-[10px] text-slate-500">{ret.customerPhone}</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="max-w-[200px] truncate" title={ret.items.map((i) => i.productName).join(', ')}>
                            {ret.items.map((i) => `${i.productName} (${i.returnQuantity} ${i.unit})`).join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono font-black text-rose-400 whitespace-nowrap">
                          {ret.totalRefundAmount.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                            {ret.refundMethod}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                              ret.workflowStatus === 'COMPLETED'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : ret.workflowStatus === 'PENDING_APPROVAL'
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : ret.workflowStatus === 'APPROVED'
                                ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                : 'bg-red-500/10 text-red-400 border border-red-500/20'
                            }`}
                          >
                            {ret.workflowStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedReturnDetails(ret)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
                            title="Batafsil"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SUPPLIER RETURNS */}
      {activeTab === 'supplier_returns' && (
        <div className="space-y-3">
          {/* Filter & Search Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={supplierSearch}
                  onChange={(e) => setSupplierSearch(e.target.value)}
                  placeholder="Qaytarish raqami, nakladnoy, firma nomi..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <select
                value={supplierFilterStatus}
                onChange={(e) => setSupplierFilterStatus(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">Barcha holatlar</option>
                <option value="COMPLETED">Yakunlangan (COMPLETED)</option>
                <option value="PENDING_APPROVAL">Tasdiqlash kutilmoqda</option>
                <option value="APPROVED">Tasdiqlangan</option>
                <option value="REJECTED">Rad etilgan</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsSupplierModalOpen(true);
                setFoundIntake(null);
                setIntakeSearchQuery('');
              }}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Firmaga qaytarish</span>
            </button>
          </div>

          {/* Supplier Returns Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-3.5">Hujjat #</th>
                    <th className="py-3 px-3.5">Nakladnoy / Kirim #</th>
                    <th className="py-3 px-3.5">Yetkazib beruvchi (Firma)</th>
                    <th className="py-3 px-3.5">Mahsulotlar</th>
                    <th className="py-3 px-3.5 text-right">Qaytarilgan qiymat</th>
                    <th className="py-3 px-3.5">Hisob-kitob turi</th>
                    <th className="py-3 px-3.5">Holat</th>
                    <th className="py-3 px-3.5 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {supplierReturns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500 text-xs">
                        Yetkazib beruvchilarga tovar qaytarish hujjati mavjud emas.
                      </td>
                    </tr>
                  ) : (
                    supplierReturns.map((ret) => (
                      <tr key={ret.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3.5 font-mono font-bold text-white whitespace-nowrap">
                          {ret.returnNumber}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="font-mono text-slate-300">{ret.inboundReceiptNumber}</span>
                          {ret.invoiceNumber && (
                            <span className="block text-[10px] text-slate-500">
                              Faktura: {ret.invoiceNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="font-medium text-white">{ret.supplierName}</span>
                          <span className="block text-[10px] text-slate-500">
                            {new Date(ret.createdAt).toLocaleDateString('uz-UZ')}
                          </span>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="max-w-[200px] truncate" title={ret.items.map((i) => i.productName).join(', ')}>
                            {ret.items.map((i) => `${i.productName} (${i.returnQuantity} ${i.unit})`).join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono font-black text-amber-400 whitespace-nowrap">
                          {ret.totalReturnValue.toLocaleString()} so‘m
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                            {ret.settlementMethod === 'DEBT_ADJUSTMENT'
                              ? 'Qarz kamaytirildi'
                              : ret.settlementMethod === 'CASH_REFUND'
                              ? 'Naqd qaytish'
                              : 'Avans/Kredit'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                              ret.workflowStatus === 'COMPLETED'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : ret.workflowStatus === 'PENDING_APPROVAL'
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : 'bg-red-500/10 text-red-400 border border-red-500/20'
                            }`}
                          >
                            {ret.workflowStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedReturnDetails(ret)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
                            title="Batafsil"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: APPROVALS */}
      {activeTab === 'approvals' && (
        <div className="space-y-3">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Tasdiqlash Navbati (Approval Workflow)</span>
              </h3>
              <p className="text-xs text-slate-400">
                Limitdan oshgan yoki shikastlangan tovarlar qaytarishi Super Admin / Menejer tasdig‘ini talab qiladi
              </p>
            </div>
            <span className="text-xs font-mono px-2.5 py-1 rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/20 font-bold">
              {pendingApprovals.length} ta navbatda
            </span>
          </div>

          <div className="space-y-3">
            {pendingApprovals.length === 0 ? (
              <div className="py-16 text-center text-slate-500 text-xs bg-slate-900 border border-slate-800 rounded-2xl">
                Tasdiqlash navbati bo‘sh!
              </div>
            ) : (
              pendingApprovals.map((item) => (
                <div
                  key={item.id}
                  className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 space-y-3 shadow-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-black text-white">{item.returnNumber}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          item.entityType === 'CUSTOMER'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {item.entityType === 'CUSTOMER' ? 'Mijoz qaytarishi' : 'Firmaga qaytarish'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-400">
                      Yaratildi: {new Date(item.createdAt).toLocaleString('uz-UZ')} • Mas’ul: {item.createdBy}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Manba:</span>
                      <span className="font-medium text-slate-200">
                        {item.entityType === 'CUSTOMER'
                          ? `Chek: ${item.sourceNumber} (${item.customerName})`
                          : `Nakladnoy: ${item.inboundReceiptNumber} (${item.supplierName})`}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 block">Summa:</span>
                      <span className="font-mono font-black text-sm text-rose-400">
                        {((item.entityType === 'CUSTOMER' ? item.totalRefundAmount : item.totalReturnValue) || 0).toLocaleString()} so‘m
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 block">Asosiy sabab:</span>
                      <span className="text-slate-200">{item.items[0]?.reason || item.notes || 'Nuqson'}</span>
                    </div>
                  </div>

                  {/* Product items preview */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-2.5 space-y-1.5 text-xs">
                    <div className="text-[11px] font-bold text-slate-400">Qaytarilayotgan tovarlar:</div>
                    <div className="divide-y divide-slate-850">
                      {item.items.map((it: any, i: number) => (
                        <div key={i} className="py-1 flex items-center justify-between text-[11px]">
                          <span className="text-slate-300 font-medium">{it.productName}</span>
                          <span className="font-mono text-slate-400">
                            {it.returnQuantity} {it.unit} • Holat: {it.condition}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenReject(item.id, item.entityType)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 font-bold text-xs cursor-pointer transition-all"
                    >
                      Rad etish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprove(item.id, item.entityType)}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-sm transition-all"
                    >
                      Tasdiqlash va Amalga oshirish
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: HISTORY */}
      {activeTab === 'history' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Barcha Qaytarishlar Jurnali (Audit History)
            </h3>
            <span className="text-xs text-slate-500 font-mono">{returnsHistory.length} ta yozuv</span>
          </div>

          <div className="divide-y divide-slate-800">
            {returnsHistory.map((item) => (
              <div key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-white">{item.returnNumber}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                        item.entityType === 'CUSTOMER'
                          ? 'bg-rose-500/10 text-rose-400'
                          : 'bg-amber-500/10 text-amber-400'
                      }`}
                    >
                      {item.entityType === 'CUSTOMER' ? 'Mijoz' : 'Firma'}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-slate-800 text-slate-400">
                      {item.workflowStatus}
                    </span>
                  </div>
                  <p className="text-slate-400 text-xs">
                    {item.entityType === 'CUSTOMER'
                      ? `Xaridor: ${item.customerName} (${item.sourceNumber})`
                      : `Firma: ${item.supplierName} (${item.inboundReceiptNumber})`}
                  </p>
                  <div className="text-[10px] text-slate-500 flex items-center gap-2">
                    <span>{new Date(item.createdAt).toLocaleString('uz-UZ')}</span>
                    <span>•</span>
                    <span>Filial: {item.branch}</span>
                    <span>•</span>
                    <span>Mas’ul: {item.createdBy}</span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-mono font-black text-sm text-slate-200">
                    {((item.totalRefundAmount || item.totalReturnValue) as number).toLocaleString()} so‘m
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedReturnDetails(item)}
                    className="text-[11px] text-rose-400 hover:underline mt-1 inline-block"
                  >
                    Batafsil ko‘rish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: REASONS */}
      {activeTab === 'reasons' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">Qaytarish Sabablari Ma’lumotnomasi</h3>
              <p className="text-xs text-slate-400">
                Xaridor yoki yetkazib beruvchidan tovar qaytarishda ko‘rsatiladigan rasmiy sabablar
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reasons.map((r) => (
              <div
                key={r.id}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{r.nameUz}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                    {r.code}
                  </span>
                </div>
                <p className="text-slate-400 text-[11px]">{r.nameRu}</p>
                <div className="flex items-center gap-2 text-[10px] text-slate-500 pt-1">
                  <span>Toifa: {r.category}</span>
                  <span>•</span>
                  <span>Standart holat: {r.defaultCondition}</span>
                  {r.requiresApproval && (
                    <>
                      <span>•</span>
                      <span className="text-amber-400">Tasdiq talab qilinadi</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: REPORTS */}
      {activeTab === 'reports' && kpi && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">Qaytarishlar Bo‘yicha Analitik Hisobot</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
              <div className="font-bold text-slate-300">Moliyaviy ko‘rsatkichlar:</div>
              <div className="flex justify-between py-1 border-b border-slate-850">
                <span className="text-slate-400">Mijozlarga to‘langan kompensatsiya:</span>
                <span className="font-mono font-bold text-rose-400">{kpi.totalCustomerRefundsValue.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-850">
                <span className="text-slate-400">Firmalarga qaytarilgan tovar qiymati:</span>
                <span className="font-mono font-bold text-amber-400">{kpi.totalSupplierReturnsValue.toLocaleString()} so‘m</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Hisobdan chiqarilgan yaroqsiz tovarlar:</span>
                <span className="font-mono font-bold text-white">{kpi.damagedGoodsValue.toLocaleString()} so‘m</span>
              </div>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
              <div className="font-bold text-slate-300">Amaliyotlar soni:</div>
              <div className="flex justify-between py-1 border-b border-slate-850">
                <span className="text-slate-400">Jami qaytarishlar soni:</span>
                <span className="font-mono font-bold text-white">{kpi.totalReturns} ta</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-850">
                <span className="text-slate-400">Mijoz qaytarishlari ulushi:</span>
                <span className="font-mono font-bold text-rose-400">{kpi.customerReturnsCount} ta</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Yetkazib beruvchi qaytarishlari:</span>
                <span className="font-mono font-bold text-amber-400">{kpi.supplierReturnsCount} ta</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: SETTINGS */}
      {activeTab === 'settings' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-white">Qaytarish Tizimi Sozlamalari (RMS Settings)</h3>
          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Super Admin tasdig‘i talab qilinadigan chegara (UZS)
              </label>
              <input
                type="number"
                value={settings.approvalThresholdUzs}
                onChange={(e) => setSettings({ ...settings, approvalThresholdUzs: Number(e.target.value) || 0 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-rose-500 font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Ushbu summadan ortiq mijoz qaytarishlari zudlik bilan ijro etilmaydi, avval tasdiqlash navbatiga o‘tadi.
              </p>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div>
                <div className="font-medium text-white">Yaroqli (SELLABLE) tovarlarni avtomatik tasdiqlash</div>
                <div className="text-[11px] text-slate-400">Chegara doirasidagi yaroqli qaytarishlar darhol omborga kirim qilinadi</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoApproveSellableCustomerReturns}
                onChange={(e) => setSettings({ ...settings, autoApproveSellableCustomerReturns: e.target.checked })}
                className="w-4 h-4 accent-rose-600 rounded"
              />
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div>
                <div className="font-medium text-white">Keshbekni mutanosib qayta hisoblash</div>
                <div className="text-[11px] text-slate-400">Qaytarilgan tovar uchun hisoblangan bonus bekor qilinadi, sarflangani tiklanadi</div>
              </div>
              <input
                type="checkbox"
                checked={settings.allowCashbackReversal}
                onChange={(e) => setSettings({ ...settings, allowCashbackReversal: e.target.checked })}
                className="w-4 h-4 accent-rose-600 rounded"
              />
            </div>

            <button
              type="button"
              onClick={async () => {
                await returnsService.updateSettings(settings);
                showToast('Sozlamalar saqlandi', 'success');
              }}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-sm"
            >
              Sozlamalarni saqlash
            </button>
          </div>
        </div>
      )}

      {/* MODAL 1: NEW CUSTOMER RETURN */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl animate-fade-in text-slate-100">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Yangi Mijoz Qaytarishi Yaratish</h3>
                  <p className="text-[11px] text-slate-400">Chek yoki buyurtmani topib tovarlarni qaytarish</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Step 1: Search Form */}
              <form onSubmit={handleSearchSale} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={saleSearchQuery}
                    onChange={(e) => setSaleSearchQuery(e.target.value)}
                    placeholder="Chek raqami (masalan: SHR-REC-99703) yoki tel raqam..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearchingSale}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shrink-0"
                >
                  {isSearchingSale ? 'Qidirilmoqda...' : 'Chekni topish'}
                </button>
              </form>

              {/* Step 2: Found Sale Header */}
              {foundSale && (
                <div className="space-y-4">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Chek raqami:</span>
                      <span className="font-mono font-bold text-white">{foundSale.transactionNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Xaridor:</span>
                      <span className="font-bold text-slate-200">{foundSale.customer.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Sana:</span>
                      <span className="text-slate-300">{new Date(foundSale.date).toLocaleDateString('uz-UZ')}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Asl to‘lov:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {foundSale.netPaidAmount.toLocaleString()} so‘m ({foundSale.paymentMethod})
                      </span>
                    </div>
                  </div>

                  {/* Step 3: Product Items List with Quantity and Condition Pickers */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Chekdagi mahsulotlar va qaytarish miqdorlari:
                    </div>

                    <div className="space-y-2">
                      {selectedReturnItems.map((it) => (
                        <div
                          key={it.productId}
                          className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-white">{it.productName}</span>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Xarid: {it.originalQuantity} {it.unit} • Allaqachon qaytarilgan: {it.previouslyReturnedQuantity} • Qolgan: {it.availableReturnQuantity} {it.unit}
                              </div>
                            </div>
                            <div className="font-mono text-xs font-bold text-slate-200">
                              {(it.originalUnitPrice - it.allocatedDiscount).toLocaleString()} so‘m / {it.unit}
                            </div>
                          </div>

                          {it.availableReturnQuantity > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-850">
                              {/* Quantity Input */}
                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Qaytarish miqdori:</label>
                                <input
                                  type="number"
                                  min="0"
                                  max={it.availableReturnQuantity}
                                  step="any"
                                  value={it.returnQuantity}
                                  onChange={(e) => handleCustomerItemQtyChange(it.productId, Number(e.target.value) || 0)}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white font-mono"
                                />
                              </div>

                              {/* Condition */}
                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Tovar holati:</label>
                                <select
                                  value={it.condition}
                                  onChange={(e) => handleCustomerItemConditionChange(it.productId, e.target.value as any)}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white"
                                >
                                  <option value="SELLABLE">Sotuvga yaroqli (SELLABLE)</option>
                                  <option value="DAMAGED">Nuqsonli / Shikastlangan (DAMAGED)</option>
                                  <option value="EXPIRED">Muddati o‘tgan (EXPIRED)</option>
                                  <option value="QUARANTINE">Karantin / Ekspertiza</option>
                                </select>
                              </div>

                              {/* Reason */}
                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Sabab:</label>
                                <select
                                  value={it.reason}
                                  onChange={(e) => handleCustomerItemReasonChange(it.productId, e.target.value)}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white"
                                >
                                  {reasons.filter((r) => r.category !== 'SUPPLIER').map((r) => (
                                    <option key={r.id} value={r.nameUz}>
                                      {r.nameUz}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 italic">
                              Ushbu mahsulot allaqachon to‘liq qaytarilgan
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Step 4: Refund Options & Summary */}
                  {activeCustomerItemsToReturn.length > 0 && (
                    <div className="bg-slate-950 border border-rose-500/30 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-white">Qaytariladigan umumiy summa:</span>
                        <span className="font-mono font-black text-rose-400 text-base">
                          {calculatedCustomerTotalRefund.toLocaleString()} so‘m
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-400 mb-1">Mablag‘ni qaytarish usuli:</label>
                          <select
                            value={customerRefundMethod}
                            onChange={(e) => setCustomerRefundMethod(e.target.value as any)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                          >
                            <option value="ORIGINAL">Asl to‘lov usuliga ({foundSale.paymentMethod})</option>
                            <option value="CASH">Kassadan naqd pul berish (CASH)</option>
                            <option value="CARD">Bank kartasiga qaytarish (CARD)</option>
                            <option value="CASHBACK">Mijoz keshbek balansiga o‘tkazish</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1">Qo‘shimcha izoh:</label>
                          <input
                            type="text"
                            value={customerReturnNote}
                            onChange={(e) => setCustomerReturnNote(e.target.value)}
                            placeholder="Qaytarish sababi bo‘yicha batafsil..."
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={customerReturnSubmitting || activeCustomerItemsToReturn.length === 0}
                onClick={handleCustomerReturnSubmit}
                className="px-6 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-xs cursor-pointer shadow-md"
              >
                {customerReturnSubmitting ? 'Qaytarilmoqda...' : 'Qaytarishni Tasdiqlash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: NEW SUPPLIER RETURN */}
      {isSupplierModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl animate-fade-in text-slate-100">
            {/* Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Yetkazib Beruvchiga Tovar Qaytarish</h3>
                  <p className="text-[11px] text-slate-400">Tovar kirimi (nakladnoy) bo‘yicha firmaga qaytarish</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSupplierModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
              <form onSubmit={handleSearchIntake} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={intakeSearchQuery}
                    onChange={(e) => setIntakeSearchQuery(e.target.value)}
                    placeholder="Nakladnoy / Kirim raqami (masalan: REC-20261027-202) yoki firma nomi..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearchingIntake}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs cursor-pointer shrink-0"
                >
                  {isSearchingIntake ? 'Qidirilmoqda...' : 'Kirimni topish'}
                </button>
              </form>

              {foundIntake && (
                <div className="space-y-4">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Kirim hujjati:</span>
                      <span className="font-mono font-bold text-white">{foundIntake.receiptNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Firma:</span>
                      <span className="font-bold text-amber-400">{foundIntake.supplier.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Kirim summasi:</span>
                      <span className="font-mono font-bold text-slate-200">
                        {foundIntake.totalCostAmount.toLocaleString()} so‘m
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Firmadan qarzimiz:</span>
                      <span className="font-mono font-bold text-red-400">
                        {foundIntake.supplier.currentDebt.toLocaleString()} so‘m
                      </span>
                    </div>
                  </div>

                  {/* Items list */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Qabul qilingan mahsulotlar va qaytarish miqdorlari:
                    </div>

                    <div className="space-y-2">
                      {selectedSupplierItems.map((it) => (
                        <div
                          key={it.inboundItemId}
                          className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-white">{it.productName}</span>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Kirim: {it.originalQuantity} {it.unit} • Qaytarish mumkin: {it.availableReturnQuantity} {it.unit}
                              </div>
                            </div>
                            <div className="font-mono text-xs font-bold text-slate-200">
                              Tannarx: {it.unitPurchasePrice.toLocaleString()} so‘m
                            </div>
                          </div>

                          {it.availableReturnQuantity > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-850">
                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Qaytarish miqdori:</label>
                                <input
                                  type="number"
                                  min="0"
                                  max={it.availableReturnQuantity}
                                  step="any"
                                  value={it.returnQuantity}
                                  onChange={(e) => handleSupplierItemQtyChange(it.inboundItemId, Number(e.target.value) || 0)}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white font-mono"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Sabab toifasi:</label>
                                <select
                                  value={it.condition}
                                  onChange={(e) => handleSupplierItemConditionChange(it.inboundItemId, e.target.value as any)}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white"
                                >
                                  <option value="DEFECTIVE">Nuqsonli tovar (DEFECTIVE)</option>
                                  <option value="EXPIRED">Muddati o‘tgan (EXPIRED)</option>
                                  <option value="DAMAGED">Shikastlangan (DAMAGED)</option>
                                  <option value="EXCESS">Ortiqcha keltirilgan (EXCESS)</option>
                                  <option value="QUALITY_ISSUE">Sifat talabiga javob bermaydi</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">Sabab matni:</label>
                                <input
                                  type="text"
                                  value={it.reason}
                                  onChange={(e) => handleSupplierItemReasonChange(it.inboundItemId, e.target.value)}
                                  placeholder="Masalan: Zavod nuqsoni aniqlandi"
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-1.5 text-white"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 italic">
                              Ushbu mahsulot allaqachon to‘liq qaytarilgan
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {activeSupplierItemsToReturn.length > 0 && (
                    <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-white">Qaytariladigan tovar qiymati:</span>
                        <span className="font-mono font-black text-amber-400 text-base">
                          {calculatedSupplierTotalValue.toLocaleString()} so‘m
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-400 mb-1">Hisob-kitob (Settlement) usuli:</label>
                          <select
                            value={supplierSettlementMethod}
                            onChange={(e) => setSupplierSettlementMethod(e.target.value as any)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                          >
                            <option value="DEBT_ADJUSTMENT">
                              Firmaga qarzimizdan chegirish (DEBT_ADJUSTMENT)
                            </option>
                            <option value="CASH_REFUND">
                              Firmadan naqd pul qabul qilish (CASH_REFUND)
                            </option>
                            <option value="ACCOUNT_CREDIT">
                              Kelgusi xaridlar uchun avans/kredit qilish (ACCOUNT_CREDIT)
                            </option>
                            <option value="FUTURE_INVOICE_OFFSET">
                              Keyingi nakladnoydan chegirish (FUTURE_INVOICE_OFFSET)
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1">Izoh / Akt raqami:</label>
                          <input
                            type="text"
                            value={supplierReturnNote}
                            onChange={(e) => setSupplierReturnNote(e.target.value)}
                            placeholder="Qaytarish akti yoki vakil ismi..."
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsSupplierModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={supplierReturnSubmitting || activeSupplierItemsToReturn.length === 0}
                onClick={handleSupplierReturnSubmit}
                className="px-6 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs cursor-pointer shadow-md"
              >
                {supplierReturnSubmitting ? 'Rasmiylashtirilmoqda...' : 'Firmaga Qaytarishni Yakunlash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: REJECT CONFIRMATION */}
      {rejectModalData.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 animate-fade-in text-slate-100 shadow-xl">
            <div className="flex items-center gap-2.5 text-rose-400 font-bold text-sm">
              <XCircle className="w-5 h-5" />
              <span>Qaytarish arizasini rad etish</span>
            </div>
            <p className="text-xs text-slate-400">
              Ushbu amal qaytarish arizasini rad etilgan (REJECTED) holatiga o‘tkazadi va sababi jurnalga yoziladi.
            </p>

            <div>
              <label className="block text-slate-400 text-xs mb-1 font-medium">Rad etish sababi *</label>
              <textarea
                rows={3}
                required
                value={rejectReasonText}
                onChange={(e) => setRejectReasonText(e.target.value)}
                placeholder="Masalan: Tovar qadog‘i ochilgan yoki xarid muddati 14 kundan oshgan..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalData({ id: '', type: 'CUSTOMER', isOpen: false })}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer shadow-sm"
              >
                Rad etishni tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: DETAILS VIEW */}
      {selectedReturnDetails && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl animate-fade-in text-slate-100">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-mono font-black text-white text-base">
                  {selectedReturnDetails.returnNumber}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                  {selectedReturnDetails.workflowStatus}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReturnDetails(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 block text-[10px]">Turi:</span>
                  <span className="font-bold text-white">
                    {selectedReturnDetails.type === 'CUSTOMER' ? 'Mijoz qaytarishi' : 'Firmaga qaytarish'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Manba:</span>
                  <span className="font-mono text-slate-300">
                    {selectedReturnDetails.sourceNumber || selectedReturnDetails.inboundReceiptNumber}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Sana:</span>
                  <span className="text-slate-300">
                    {new Date(selectedReturnDetails.createdAt).toLocaleString('uz-UZ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Tomon:</span>
                  <span className="text-slate-200">
                    {selectedReturnDetails.customerName || selectedReturnDetails.supplierName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Umumiy qiymat:</span>
                  <span className="font-mono font-black text-rose-400">
                    {((selectedReturnDetails.totalRefundAmount || selectedReturnDetails.totalReturnValue) as number).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Filial:</span>
                  <span className="text-slate-300">{selectedReturnDetails.branch}</span>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Qaytarilgan mahsulotlar:
                </div>
                <div className="divide-y divide-slate-800 bg-slate-950 rounded-xl border border-slate-800 p-2">
                  {selectedReturnDetails.items?.map((it: any, idx: number) => (
                    <div key={idx} className="py-2.5 px-2 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-white">{it.productName}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Miqdor: {it.returnQuantity} {it.unit} • Holat: {it.condition} • Sabab: {it.reason}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-slate-200 text-right">
                        {((it.refundableAmount || it.totalReturnValue) as number).toLocaleString()} so‘m
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {selectedReturnDetails.notes && (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-slate-400 text-xs">
                  <span className="font-bold text-slate-300 block mb-0.5">Izoh:</span>
                  {selectedReturnDetails.notes}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-800 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setSelectedReturnDetails(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
