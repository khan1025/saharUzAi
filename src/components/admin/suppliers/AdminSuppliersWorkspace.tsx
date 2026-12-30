import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2, DollarSign, TrendingUp, CreditCard, Plus, Search, Filter,
  FileSpreadsheet, FileText, ChevronRight, AlertCircle, ArrowUpRight,
  ArrowDownLeft, Clock, Calendar, CheckCircle2, RefreshCw, BarChart3,
  Layers, History, Tag, Eye, ArrowUpDown, ChevronDown, Download, AlertTriangle,
  UserCheck, ShieldCheck, Scale, Wallet, Phone, Mail, MapPin, ExternalLink
} from 'lucide-react';
import {
  Supplier, InboundReceipt, SupplierPayment, SupplierAdvance,
  SupplierAdjustment, SupplierAuditLogEntry, SupplierPriceHistoryItem
} from '../../../types';
import { NewSupplierModal } from './NewSupplierModal';
import { NewSupplierPaymentModal } from './NewSupplierPaymentModal';
import { NewSupplierAdvanceModal } from './NewSupplierAdvanceModal';
import { NewSupplierAdjustmentModal } from './NewSupplierAdjustmentModal';
import { SupplierReconciliationModal } from './SupplierReconciliationModal';
import { SupplierProfileView } from './SupplierProfileView';
import { authService } from '../../../services/authService';
import { SwipeToDelete } from '../../common/SwipeToDelete';

interface AdminSuppliersWorkspaceProps {
  initialTab?: 'dashboard' | 'suppliers' | 'purchases' | 'settlements' | 'debts' | 'payments' | 'price_history' | 'reports' | 'audit';
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const AdminSuppliersWorkspace: React.FC<AdminSuppliersWorkspaceProps> = ({
  initialTab = 'suppliers',
  showToast = (msg) => console.log(msg),
}) => {
  // Navigation State
  const [activeTab, setActiveTab] = useState<'dashboard' | 'suppliers' | 'purchases' | 'settlements' | 'debts' | 'payments' | 'price_history' | 'reports' | 'audit'>(initialTab);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);

  // Data States
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [advances, setAdvances] = useState<SupplierAdvance[]>([]);
  const [adjustments, setAdjustments] = useState<SupplierAdjustment[]>([]);
  const [auditLogs, setAuditLogs] = useState<SupplierAuditLogEntry[]>([]);
  const [priceHistory, setPriceHistory] = useState<SupplierPriceHistoryItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'debtor'>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [dateRangeFilter, setDateRangeFilter] = useState<'all' | 'today' | 'yesterday' | '7days' | '30days' | 'this_month'>('all');
  const [sortField, setSortField] = useState<'name' | 'debt' | 'purchases' | 'rating'>('debt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // Modals state
  const [isNewSupplierOpen, setIsNewSupplierOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentTargetSupplier, setPaymentTargetSupplier] = useState<Supplier | null>(null);
  const [paymentTargetReceipt, setPaymentTargetReceipt] = useState<InboundReceipt | null>(null);
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [advanceTargetSupplier, setAdvanceTargetSupplier] = useState<Supplier | null>(null);
  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);
  const [adjustmentTargetSupplier, setAdjustmentTargetSupplier] = useState<Supplier | null>(null);
  const [isReconciliationModalOpen, setIsReconciliationModalOpen] = useState(false);
  const [reconciliationTargetSupplier, setReconciliationTargetSupplier] = useState<Supplier | null>(null);

  // Fetch initial data
  const loadAllData = async () => {
    try {
      setLoading(true);
      const [
        resSuppliers,
        resReceipts,
        resPayments,
        resAdvances,
        resAdjustments,
        resLogs,
        resPriceHist,
        resBranches
      ] = await Promise.all([
        fetch('/api/suppliers', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.suppliers ?? []),
        fetch('/api/inbound-receipts', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.receipts ?? []),
        fetch('/api/suppliers-payments', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.payments ?? []),
        fetch('/api/suppliers-advances', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.advances ?? []),
        fetch('/api/suppliers-adjustments', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.adjustments ?? []),
        fetch('/api/suppliers-audit-logs', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.logs ?? []),
        fetch('/api/suppliers-price-history', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.history ?? []),
        fetch('/api/branches', {headers:authService.getAdminAuthHeaders()}).then(r=>r.json()).then(d=>Array.isArray(d)?d:d.branches ?? []),
      ]);

      if (Array.isArray(resSuppliers)) setSuppliers(resSuppliers);
      if (Array.isArray(resReceipts)) setReceipts(resReceipts);
      if (Array.isArray(resPayments)) setPayments(resPayments);
      if (Array.isArray(resAdvances)) setAdvances(resAdvances);
      if (Array.isArray(resAdjustments)) setAdjustments(resAdjustments);
      if (Array.isArray(resLogs)) setAuditLogs(resLogs);
      if (Array.isArray(resPriceHist)) setPriceHistory(resPriceHist);
      if (Array.isArray(resBranches)) setBranches(resBranches);
    } catch (err: any) {
      console.error('Failed to load supplier management data:', err);
      showToast('Ma’lumotlarni yuklashda xatolik yuz berdi', 'error');
    } finally {
      setLoading(false);
    }
  };

  const archiveSupplierViaApi = async (supplier: Supplier) => {
    const res = await fetch(`/api/suppliers/${encodeURIComponent(supplier.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Yetkazib beruvchini arxivlashda xatolik');
    }
    showToast(`"${supplier.name}" arxivlandi`, 'info');
    await loadAllData();
  };

  const restoreSupplierViaApi = async (supplierId: string) => {
    const res = await fetch(`/api/suppliers/${encodeURIComponent(supplierId)}/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Yetkazib beruvchini tiklashda xatolik');
    }
    showToast('Yetkazib beruvchi qayta faollashtirildi', 'success');
    await loadAllData();
  };

  useEffect(() => {
    loadAllData();
  }, []);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Derived Financial KPIs
  const kpis = useMemo(() => {
    const totalSuppliers = suppliers.length;
    const activeSuppliers = suppliers.filter(s => s.status === 'ACTIVE' || (s.status as string) === 'active').length;
    const inactiveSuppliers = suppliers.filter(s => s.status === 'INACTIVE' || (s.status as string) === 'inactive').length;
    
    // Purchases total
    const totalPurchases = receipts.reduce((sum, r) => sum + (r.totalAmount || (r as any).total_amount || (r as any).total_cost || 0), 0);
    // Total paid (payments + allocated advances)
    const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
    // Total current debt
    const totalDebt = suppliers.reduce((sum, s) => sum + (s.current_debt || 0), 0);
    // Overdue debt
    const totalOverdue = suppliers.reduce((sum, s) => sum + (s.overdue_debt || 0), 0);
    // Total active advance balance
    const totalAdvances = suppliers.reduce((sum, s) => sum + (s.advance_balance || 0), 0);

    return {
      totalSuppliers,
      activeSuppliers,
      inactiveSuppliers,
      totalPurchases,
      totalPaid,
      totalDebt,
      totalOverdue,
      totalAdvances
    };
  }, [suppliers, receipts, payments]);

  // Filtered Suppliers List
  const filteredSuppliers = useMemo(() => {
    return suppliers.filter(s => {
      const q = searchQuery.toLowerCase();
      const taxId = s.inn || (s as any).tax_id || '';
      const matchSearch = (
        s.name.toLowerCase().includes(q) ||
        taxId.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        (s.contact_person && s.contact_person.toLowerCase().includes(q))
      );

      if (!matchSearch) return false;

      const isActive = s.status === 'ACTIVE' || (s.status as string) === 'active';
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;
      if (statusFilter === 'debtor' && (s.current_debt || 0) <= 0) return false;

      return true;
    }).sort((a, b) => {
      let valA: any = 0;
      let valB: any = 0;
      if (sortField === 'name') {
        return sortOrder === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      }
      if (sortField === 'debt') {
        valA = a.current_debt || 0;
        valB = b.current_debt || 0;
      } else if (sortField === 'purchases') {
        valA = a.total_purchases || 0;
        valB = b.total_purchases || 0;
      } else if (sortField === 'rating') {
        valA = a.rating?.overall || (a.rating as any)?.score || 0;
        valB = b.rating?.overall || (b.rating as any)?.score || 0;
      }
      return sortOrder === 'asc' ? valA - valB : valB - valA;
    });
  }, [suppliers, searchQuery, statusFilter, sortField, sortOrder]);

  // Paginated Suppliers
  const paginatedSuppliers = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredSuppliers.slice(start, start + itemsPerPage);
  }, [filteredSuppliers, currentPage]);

  const totalPages = Math.ceil(filteredSuppliers.length / itemsPerPage) || 1;

  // Selected Supplier object if profile open
  const selectedSupplier = useMemo(() => {
    if (!selectedSupplierId) return null;
    return suppliers.find(s => s.id === selectedSupplierId) || null;
  }, [selectedSupplierId, suppliers]);

  // Export to CSV / Excel
  const exportSuppliersToCSV = () => {
    const headers = ['Firma nomi', 'STIR/INN', 'Telefon', 'Aloqachi', 'Jami Xaridlar', 'Jami To‘langan', 'Joriy Qarz', 'Avans Qoldig‘i', 'Holati'];
    const rows = filteredSuppliers.map(s => [
      `"${s.name.replace(/"/g, '""')}"`,
      s.inn || (s as any).tax_id || '',
      s.phone || '',
      `"${(s.contact_person || '').replace(/"/g, '""')}"`,
      s.total_purchases || 0,
      s.total_paid || 0,
      s.current_debt || 0,
      s.advance_balance || 0,
      (s.status === 'ACTIVE' || (s.status as string) === 'active') ? 'Faol' : 'Nofaol'
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Sahar_Yetkazib_beruvchilar_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Yetkazib beruvchilar jadvali CSV shaklida yuklandi', 'success');
  };

  return (
    <div className="w-full min-w-0 max-w-full overflow-hidden bg-slate-950 text-slate-100 flex flex-col rounded-2xl shadow-xl border border-slate-900">
      {/* Top Header — Responsive for Mobile & Desktop */}
      <div className="bg-slate-900 border-b border-slate-800 px-3 sm:px-6 py-3 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 text-indigo-400 rounded-lg border border-indigo-500/20 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold tracking-tight text-white flex items-center gap-2 flex-wrap">
                <span>Firmalar (Yetkazib beruvchilar)</span>
                <span className="text-[10px] sm:text-xs px-2 py-0.5 rounded-full bg-indigo-900/40 text-indigo-300 border border-indigo-700/50 hidden xs:inline-flex shrink-0">
                  ERP Accounts Payable
                </span>
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Xaridlar, tovar kirimlari, qarzdorliklar, to‘lovlar va hisob-kitoblar markazi
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons — Responsive Grid on Mobile */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full lg:w-auto">
          <button
            onClick={() => {
              setPaymentTargetSupplier(null);
              setPaymentTargetReceipt(null);
              setIsPaymentModalOpen(true);
            }}
            className="px-2.5 py-2 sm:px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span>To‘lov qilish</span>
          </button>

          <button
            onClick={() => {
              setAdvanceTargetSupplier(null);
              setIsAdvanceModalOpen(true);
            }}
            className="px-2.5 py-2 sm:px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span>Avans berish</span>
          </button>

          <button
            onClick={() => {
              setEditingSupplier(null);
              setIsNewSupplierOpen(true);
            }}
            className="col-span-2 sm:col-span-1 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Yangi yetkazib beruvchi</span>
          </button>

          <button
            onClick={loadAllData}
            disabled={loading}
            className="hidden sm:flex p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 border border-slate-700 transition items-center justify-center shrink-0"
            title="Yangilash"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Tabs Navigation — Smooth Horizontal Scrolling on Mobile */}
      <div className="bg-slate-900/80 border-b border-slate-800 px-2 sm:px-6 overflow-x-auto no-scrollbar scroll-smooth">
        <div className="flex items-center gap-1 min-w-max py-2">
          {[
            { id: 'dashboard', label: 'Boshqaruv (KPI)', icon: BarChart3 },
            { id: 'suppliers', label: `Firmalar (${suppliers.length})`, icon: Building2 },
            { id: 'purchases', label: `Kirimlar (${receipts.length})`, icon: Layers },
            { id: 'settlements', label: 'Hisob-kitob & Solishtirma', icon: Scale },
            { id: 'debts', label: `Qarzlar (${suppliers.filter(s => (s.current_debt || 0) > 0).length})`, icon: TrendingUp },
            { id: 'payments', label: `To‘lovlar (${payments.length})`, icon: CreditCard },
            { id: 'price_history', label: 'Narxlar tarixi', icon: Tag },
            { id: 'reports', label: 'Hisobotlar (10)', icon: FileSpreadsheet },
            { id: 'audit', label: 'Audit tarixi', icon: History },
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSelectedSupplierId(null);
                  setActiveTab(tab.id as any);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-2.5 sm:p-5 lg:p-6 flex-1 min-w-0 w-full overflow-hidden">
        {selectedSupplier ? (
          /* Profile Detail View */
          <SupplierProfileView
            supplierId={selectedSupplier.id}
            onBack={() => setSelectedSupplierId(null)}
            onEditSupplier={(s) => {
              setEditingSupplier(s);
              setIsNewSupplierOpen(true);
            }}
            onOpenPaymentModal={(s, r) => {
              setPaymentTargetSupplier(s);
              setPaymentTargetReceipt(r || null);
              setIsPaymentModalOpen(true);
            }}
            onOpenAdvanceModal={(s) => {
              setAdvanceTargetSupplier(s);
              setIsAdvanceModalOpen(true);
            }}
            onOpenAdjustmentModal={(s) => {
              setAdjustmentTargetSupplier(s);
              setIsAdjustmentModalOpen(true);
            }}
            onOpenReconciliationModal={(s) => {
              setReconciliationTargetSupplier(s);
              setIsReconciliationModalOpen(true);
            }}
            notify={(msg, type) => showToast(msg, type)}
          />
        ) : (
          <>
            {/* TAB 1: DASHBOARD */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6">
                {/* Real KPI Cards — Responsive Grid on Mobile */}
                <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {/* Total Suppliers */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-5 relative overflow-hidden">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] sm:text-xs font-medium text-slate-400">Jami yetkazib beruvchilar</span>
                      <Building2 className="w-4.5 h-4.5 text-indigo-400 shrink-0" />
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1.5">
                      <span className="text-xl sm:text-2xl font-bold text-white">{kpis.totalSuppliers}</span>
                      <span className="text-[11px] text-slate-400">tashkilot</span>
                    </div>
                    <div className="mt-2 text-[11px] flex items-center gap-1.5 text-slate-400 flex-wrap">
                      <span className="text-emerald-400 font-medium">{kpis.activeSuppliers} faol</span>
                      <span>•</span>
                      <span className="text-slate-500">{kpis.inactiveSuppliers} nofaol</span>
                    </div>
                  </div>

                  {/* Total Purchases */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-5 relative overflow-hidden">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] sm:text-xs font-medium text-slate-400">Jami xaridlar (Kirimlar)</span>
                      <Layers className="w-4.5 h-4.5 text-blue-400 shrink-0" />
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
                      <span className="text-lg sm:text-2xl font-bold text-white truncate">
                        {kpis.totalPurchases.toLocaleString('uz-UZ')}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0">so‘m</span>
                    </div>
                    <div className="mt-2 text-[11px] text-slate-400 truncate">
                      Jami <span className="text-white font-medium">{receipts.length}</span> ta kirim hujjati
                    </div>
                  </div>

                  {/* Total Debt (Accounts Payable) */}
                  <div className="bg-slate-900 border border-amber-900/40 rounded-xl p-3.5 sm:p-5 relative overflow-hidden bg-gradient-to-br from-slate-900 to-amber-950/20">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] sm:text-xs font-medium text-amber-300">Joriy qarzdorlik (Bizdan)</span>
                      <TrendingUp className="w-4.5 h-4.5 text-amber-400 shrink-0" />
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
                      <span className="text-lg sm:text-2xl font-bold text-amber-400 truncate">
                        {kpis.totalDebt.toLocaleString('uz-UZ')}
                      </span>
                      <span className="text-[11px] text-amber-300/70 shrink-0">so‘m</span>
                    </div>
                    <div className="mt-2 text-[11px] flex items-center gap-1.5 text-amber-400/80 truncate">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="truncate">O‘tgan: <strong className="text-rose-400">{kpis.totalOverdue.toLocaleString('uz-UZ')}</strong></span>
                    </div>
                  </div>

                  {/* Total Paid & Advances */}
                  <div className="bg-slate-900 border border-emerald-900/40 rounded-xl p-3.5 sm:p-5 relative overflow-hidden bg-gradient-to-br from-slate-900 to-emerald-950/20">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] sm:text-xs font-medium text-emerald-300">To‘langan & Avanslar</span>
                      <DollarSign className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
                      <span className="text-lg sm:text-2xl font-bold text-emerald-400 truncate">
                        {kpis.totalPaid.toLocaleString('uz-UZ')}
                      </span>
                      <span className="text-[11px] text-emerald-300/70 shrink-0">so‘m</span>
                    </div>
                    <div className="mt-2 text-[11px] text-emerald-400/80 flex items-center gap-1.5 truncate">
                      <Wallet className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">Avans: <strong className="text-blue-300">{kpis.totalAdvances.toLocaleString('uz-UZ')}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Dashboard Lists & Trends */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Top Debtors */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-400" />
                        Eng ko‘p qarzdorlik mavjud firmalar
                      </h2>
                      <button
                        onClick={() => {
                          setStatusFilter('debtor');
                          setActiveTab('suppliers');
                        }}
                        className="text-xs text-indigo-400 hover:text-indigo-300"
                      >
                        Barchasini ko‘rish →
                      </button>
                    </div>

                    <div className="space-y-3">
                      {suppliers
                        .filter(s => (s.current_debt || 0) > 0)
                        .sort((a, b) => (b.current_debt || 0) - (a.current_debt || 0))
                        .slice(0, 5)
                        .map(s => (
                          <div
                            key={s.id}
                            onClick={() => setSelectedSupplierId(s.id)}
                            className="p-3 rounded-lg bg-slate-800/60 border border-slate-800 hover:border-slate-700 cursor-pointer flex items-center justify-between transition"
                          >
                            <div className="min-w-0 pr-3">
                              <p className="text-xs font-semibold text-white truncate">{s.name}</p>
                              <p className="text-[11px] text-slate-400">
                                STIR: {s.inn || (s as any).tax_id || 'Nomaʼlum'} • Tel: {s.phone || 'Nomaʼlum'}
                              </p>
                            </div>
                            <div className="text-right whitespace-nowrap">
                              <p className="text-xs font-bold text-amber-400">
                                {(s.current_debt || 0).toLocaleString('uz-UZ')} so‘m
                              </p>
                              <span className="text-[10px] text-slate-500">
                                Xarid: {(s.total_purchases || 0).toLocaleString('uz-UZ')} so‘m
                              </span>
                            </div>
                          </div>
                        ))}
                      {suppliers.filter(s => (s.current_debt || 0) > 0).length === 0 && (
                        <p className="text-center py-6 text-xs text-slate-500">
                          Hozirda hech qaysi yetkazib beruvchidan qarzdorlik mavjud emas.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Top Suppliers by Volume */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-indigo-400" />
                        Eng yirik hajmda tovar yetkazib berganlar
                      </h2>
                      <button
                        onClick={() => {
                          setSortField('purchases');
                          setSortOrder('desc');
                          setActiveTab('suppliers');
                        }}
                        className="text-xs text-indigo-400 hover:text-indigo-300"
                      >
                        Barchasini ko‘rish →
                      </button>
                    </div>

                    <div className="space-y-3">
                      {suppliers
                        .slice()
                        .sort((a, b) => (b.total_purchases || 0) - (a.total_purchases || 0))
                        .slice(0, 5)
                        .map(s => (
                          <div
                            key={s.id}
                            onClick={() => setSelectedSupplierId(s.id)}
                            className="p-3 rounded-lg bg-slate-800/60 border border-slate-800 hover:border-slate-700 cursor-pointer flex items-center justify-between transition"
                          >
                            <div className="min-w-0 pr-3">
                              <p className="text-xs font-semibold text-white truncate">{s.name}</p>
                              <p className="text-[11px] text-slate-400">
                                To‘langan: {(s.total_paid || 0).toLocaleString('uz-UZ')} so‘m
                              </p>
                            </div>
                            <div className="text-right whitespace-nowrap">
                              <p className="text-xs font-bold text-white">
                                {(s.total_purchases || 0).toLocaleString('uz-UZ')} so‘m
                              </p>
                              <span className="text-[10px] text-emerald-400">
                                {(s.status === 'ACTIVE' || (s.status as string) === 'active') ? '● Faol hamkor' : '○ Nofaol'}
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Recent Payments & Audit Logs in Dashboard */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-400" />
                      So‘nggi amalga oshirilgan to‘lovlar
                    </h2>
                    <button
                      onClick={() => setActiveTab('payments')}
                      className="text-xs text-indigo-400 hover:text-indigo-300"
                    >
                      Barcha to‘lovlar →
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2.5 px-3">Sana</th>
                          <th className="py-2.5 px-3">Yetkazib beruvchi</th>
                          <th className="py-2.5 px-3">To‘lov summasi</th>
                          <th className="py-2.5 px-3">Usuli / Manba</th>
                          <th className="py-2.5 px-3">Maqsad / Hujjat</th>
                          <th className="py-2.5 px-3">Izoh</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {payments.slice(0, 5).map(p => {
                          const supp = suppliers.find(s => s.id === p.supplier_id);
                          return (
                            <tr key={p.id} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                                {p.date || (p as any).payment_date || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-white">
                                {supp ? supp.name : (p.supplier_name || p.supplier_id)}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-emerald-400">
                                {(p.amount || 0).toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-2.5 px-3 text-slate-300">
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px]">
                                  {p.payment_method === 'CASH' ? '💵 Naqd pul' :
                                   (p.payment_method === 'BANK' || (p.payment_method as string) === 'bank_transfer') ? '🏦 Bank o‘tkazmasi' :
                                   '💳 Karta'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-400">
                                {p.inbound_receipt_id ? `Kirim #${p.inbound_receipt_id.slice(-6)}` : 'Umumiy qarz yopish'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-400 max-w-xs truncate">
                                {p.note || (p as any).notes || '—'}
                              </td>
                            </tr>
                          );
                        })}
                        {payments.length === 0 && (
                          <tr>
                            <td colSpan={6} className="text-center py-6 text-slate-500">
                              Hali to‘lovlar amalga oshirilmagan
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: SUPPLIERS LIST */}
            {activeTab === 'suppliers' && (
              <div className="space-y-4">
                {/* Control Bar: Search, Filters, Export */}
                {/* Control Bar: Search, Filters, Export — Responsive */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col gap-2.5 sm:gap-3">
                  {/* Search Bar (100% on all devices) */}
                  <div className="relative w-full">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Nomi, STIR/INN, telefon yoki aloqachi bo‘yicha qidirish..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Filters & Export Row */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-1">
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as any)}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="all">Barcha holatlar</option>
                        <option value="active">Faqat faollar</option>
                        <option value="inactive">Nofaollar</option>
                        <option value="debtor">Faqat qarzdorlar</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        <select
                          value={sortField}
                          onChange={(e) => setSortField(e.target.value as any)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="debt">Qarz bo‘yicha</option>
                          <option value="purchases">Xarid bo‘yicha</option>
                          <option value="name">Nomi bo‘yicha</option>
                          <option value="rating">Reyting bo‘yicha</option>
                        </select>

                        <button
                          onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                          className="p-1.5 sm:p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white shrink-0"
                          title="Saralash tartibini o‘zgartirish"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="text-[11px] text-slate-400 sm:hidden">
                        Jami: <strong className="text-white">{filteredSuppliers.length}</strong> ta
                      </span>
                      <button
                        onClick={exportSuppliersToCSV}
                        className="px-3 py-1.5 sm:py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-700 transition w-auto"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Eksport (CSV)</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mobile View: High-density Card List (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {paginatedSuppliers.map(s => {
                    const hasDebt = (s.current_debt || 0) > 0;
                    const isInactive = !(s.status === 'ACTIVE' || (s.status as string) === 'active');
                    return (
                      <SwipeToDelete
                        key={s.id}
                        itemId={s.id}
                        scope="admin-suppliers-mobile"
                        disabled={isInactive}
                        confirmRequired
                        isSoftDelete
                        confirmTitle="Yetkazib beruvchini arxivlash"
                        confirmMessage={`"${s.name}" tashkilotini arxivlamoqchimisiz? Hisob-kitob va qarz tarixi saqlanib qoladi.`}
                        deleteLabel="Arxivlash"
                        successMessage="Yetkazib beruvchi arxivlandi"
                        roundedClassName="rounded-xl"
                        onDelete={() => archiveSupplierViaApi(s)}
                        onUndo={() => restoreSupplierViaApi(s.id)}
                      >
                      <div
                        className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5 shadow-sm"
                      >
                        {/* Header: Name, Rating & Status */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div
                              onClick={() => setSelectedSupplierId(s.id)}
                              className="font-bold text-sm text-white hover:text-indigo-400 cursor-pointer flex items-center gap-1.5 flex-wrap"
                            >
                              <span>{s.name}</span>
                              {s.rating && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 shrink-0">
                                  ★ {(s.rating.overall || (s.rating as any).score || 0).toFixed(1)}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {s.contact_person || 'Aloqachi ko‘rsatilmagan'}
                            </div>
                          </div>

                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                            (s.status === 'ACTIVE' || (s.status as string) === 'active')
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                          }`}>
                            {(s.status === 'ACTIVE' || (s.status as string) === 'active') ? 'Faol' : 'Nofaol'}
                          </span>
                        </div>

                        {/* Middle: Details (STIR & Phone) */}
                        <div className="flex items-center justify-between text-[11px] text-slate-300 pt-1 border-t border-slate-800/60">
                          <span className="font-mono text-slate-400">
                            STIR: <strong className="text-slate-200">{s.inn || (s as any).tax_id || '—'}</strong>
                          </span>
                          {s.phone ? (
                            <a
                              href={`tel:${s.phone}`}
                              className="flex items-center gap-1 text-indigo-400 hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{s.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-500">Tel yo‘q</span>
                          )}
                        </div>

                        {/* Financial Matrix (2x2 Grid) */}
                        <div className="grid grid-cols-2 gap-2 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80 text-[11px]">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Jami Xaridlar:</span>
                            <span className="font-semibold text-slate-200">
                              {(s.total_purchases || 0).toLocaleString('uz-UZ')} so‘m
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">To‘langan:</span>
                            <span className="font-semibold text-emerald-400">
                              {(s.total_paid || 0).toLocaleString('uz-UZ')} so‘m
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Joriy Qarz:</span>
                            {hasDebt ? (
                              <span className="font-bold text-amber-400">
                                {(s.current_debt || 0).toLocaleString('uz-UZ')} so‘m
                              </span>
                            ) : (
                              <span className="text-slate-500 font-medium">0 so‘m</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Avans qoldig‘i:</span>
                            {(s.advance_balance || 0) > 0 ? (
                              <span className="font-semibold text-blue-400">
                                {(s.advance_balance || 0).toLocaleString('uz-UZ')} so‘m
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </div>
                        </div>

                        {/* Bottom Actions Row */}
                        <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-800/60">
                          <button
                            onClick={() => setSelectedSupplierId(s.id)}
                            className="py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium flex items-center justify-center gap-1 transition"
                            title="Profilni ko‘rish"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Profil</span>
                          </button>

                          <button
                            onClick={() => {
                              setPaymentTargetSupplier(s);
                              setPaymentTargetReceipt(null);
                              setIsPaymentModalOpen(true);
                            }}
                            className="py-1.5 px-2 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-800/50 text-[11px] font-medium flex items-center justify-center gap-1 transition"
                            title="To‘lov qilish"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            <span>To‘lov</span>
                          </button>

                          <button
                            onClick={() => {
                              setAdvanceTargetSupplier(s);
                              setIsAdvanceModalOpen(true);
                            }}
                            className="py-1.5 px-2 rounded-lg bg-blue-950/60 hover:bg-blue-900/80 text-blue-300 border border-blue-800/50 text-[11px] font-medium flex items-center justify-center gap-1 transition"
                            title="Avans berish"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Avans</span>
                          </button>

                          <button
                            onClick={() => {
                              setEditingSupplier(s);
                              setIsNewSupplierOpen(true);
                            }}
                            className="py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium flex items-center justify-center gap-1 transition"
                            title="Tahrirlash"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Tahrir</span>
                          </button>
                        </div>
                      </div>
                      </SwipeToDelete>
                    );
                  })}

                  {paginatedSuppliers.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Qidiruv bo‘yicha yetkazib beruvchilar topilmadi
                    </div>
                  )}
                </div>

                {/* Desktop View: Swipeable Grid Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <div className="min-w-[920px] text-left text-xs">
                      <div className="grid grid-cols-12 items-center border-b border-slate-800 bg-slate-900/80 text-slate-400 font-medium px-4 py-3 gap-2">
                        <div className="col-span-2">Tashkilot / Firma</div>
                        <div className="col-span-1">STIR</div>
                        <div className="col-span-2">Kontaktlar</div>
                        <div className="col-span-1 text-right">Xaridlar</div>
                        <div className="col-span-1 text-right">To‘langan</div>
                        <div className="col-span-1 text-right">Qarz</div>
                        <div className="col-span-1 text-right">Avans</div>
                        <div className="col-span-1 text-center">Holati</div>
                        <div className="col-span-2 text-center">Amallar</div>
                      </div>
                      <div className="divide-y divide-slate-800/80">
                        {paginatedSuppliers.map(s => {
                          const hasDebt = (s.current_debt || 0) > 0;
                          const isInactive = !(s.status === 'ACTIVE' || (s.status as string) === 'active');
                          return (
                            <SwipeToDelete
                              key={s.id}
                              itemId={s.id}
                              scope="admin-suppliers-desktop"
                              disabled={isInactive}
                              confirmRequired
                              isSoftDelete
                              confirmTitle="Yetkazib beruvchini arxivlash"
                              confirmMessage={`"${s.name}" tashkilotini arxivlamoqchimisiz? Hisob-kitob va qarz tarixi saqlanib qoladi.`}
                              deleteLabel="Arxivlash"
                              successMessage="Yetkazib beruvchi arxivlandi"
                              roundedClassName="rounded-none"
                              onDelete={() => archiveSupplierViaApi(s)}
                              onUndo={() => restoreSupplierViaApi(s.id)}
                            >
                            <div
                              className="grid grid-cols-12 items-center bg-slate-900 hover:bg-slate-800/40 transition group px-4 py-3 gap-2"
                            >
                              <div className="col-span-2 font-semibold text-white min-w-0">
                                <div
                                  onClick={() => setSelectedSupplierId(s.id)}
                                  className="cursor-pointer hover:text-indigo-400 flex items-center gap-1.5 truncate"
                                >
                                  <span className="truncate">{s.name}</span>
                                  {s.rating && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 shrink-0">
                                      ★ {(s.rating.overall || (s.rating as any).score || 0).toFixed(1)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-normal text-slate-400 truncate">
                                  {s.contact_person || 'Aloqachi ko‘rsatilmagan'}
                                </div>
                              </div>

                              <div className="col-span-1 text-slate-300 font-mono text-[11px] truncate">
                                {s.inn || (s as any).tax_id || '—'}
                              </div>

                              <div className="col-span-2 text-slate-300 truncate">
                                {s.phone ? (
                                  <div className="flex items-center gap-1 truncate">
                                    <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                                    <span className="truncate">{s.phone}</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </div>

                              <div className="col-span-1 text-right text-slate-200 font-medium truncate">
                                {(s.total_purchases || 0).toLocaleString('uz-UZ')}
                              </div>

                              <div className="col-span-1 text-right text-emerald-400 font-medium truncate">
                                {(s.total_paid || 0).toLocaleString('uz-UZ')}
                              </div>

                              <div className="col-span-1 text-right font-bold truncate">
                                {hasDebt ? (
                                  <span className="text-amber-400">
                                    {(s.current_debt || 0).toLocaleString('uz-UZ')}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">0</span>
                                )}
                              </div>

                              <div className="col-span-1 text-right text-blue-400 font-medium truncate">
                                {(s.advance_balance || 0) > 0 ? (
                                  `${(s.advance_balance || 0).toLocaleString('uz-UZ')}`
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </div>

                              <div className="col-span-1 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                  !isInactive
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}>
                                  {!isInactive ? 'Faol' : 'Nofaol'}
                                </span>
                              </div>

                              <div className="col-span-2 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => setSelectedSupplierId(s.id)}
                                    className="p-1.5 rounded-md hover:bg-slate-700 text-slate-300 hover:text-white"
                                    title="Profilni ochish"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => {
                                      setPaymentTargetSupplier(s);
                                      setPaymentTargetReceipt(null);
                                      setIsPaymentModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-md hover:bg-emerald-900/40 text-emerald-400 hover:text-emerald-300"
                                    title="To‘lov qilish"
                                  >
                                    <DollarSign className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => {
                                      setAdvanceTargetSupplier(s);
                                      setIsAdvanceModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-md hover:bg-blue-900/40 text-blue-400 hover:text-blue-300"
                                    title="Avans berish"
                                  >
                                    <Wallet className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => {
                                      setEditingSupplier(s);
                                      setIsNewSupplierOpen(true);
                                    }}
                                    className="p-1.5 rounded-md hover:bg-slate-700 text-slate-400 hover:text-slate-200"
                                    title="Tahrirlash"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                            </SwipeToDelete>
                          );
                        })}

                        {paginatedSuppliers.length === 0 && (
                          <div className="text-center py-12 text-slate-500">
                            Qidiruv bo‘yicha yetkazib beruvchilar topilmadi
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Pagination */}
                  <div className="p-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-slate-900/60">
                    <div>
                      Jami: <strong className="text-white">{filteredSuppliers.length}</strong> ta firma
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 disabled:opacity-40"
                      >
                        Avvalgi
                      </button>
                      <span>
                        Sahifa {currentPage} / {totalPages}
                      </span>
                      <button
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 disabled:opacity-40"
                      >
                        Keyingi
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: PURCHASES & RECEIPTS */}
            {activeTab === 'purchases' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-indigo-400" />
                    Barcha kirim hujjatlari va nakladnoylar
                  </h2>
                  <span className="text-xs text-slate-400">
                    Jami: <strong className="text-white">{receipts.length}</strong> ta kirim
                  </span>
                </div>

                {/* Mobile View: Receipts Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {receipts.map(r => {
                    const supp = suppliers.find(s => s.id === r.supplierId || s.name === r.supplier);
                    const cost = r.totalAmount || (r as any).total_cost || 0;
                    const paid = r.paidAmount || (r as any).amount_paid || 0;
                    const debt = Math.max(0, cost - paid);
                    const itemsCount = (r as any).items?.length || r.totalItemsCount || 0;

                    return (
                      <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-xs text-white block">
                              {r.receiptNumber || (r as any).receipt_number || `#${r.id.slice(-6)}`}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(r.createdAt || (r as any).created_at || r.arrivalDate).toLocaleDateString('uz-UZ')}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium border shrink-0 ${
                            (r.status === 'CONFIRMED' || (r.status as string) === 'completed')
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          }`}>
                            {(r.status === 'CONFIRMED' || (r.status as string) === 'completed') ? 'Kirim qilingan' : r.status}
                          </span>
                        </div>

                        <div className="text-xs text-slate-300 font-medium">
                          {supp ? (
                            <button
                              onClick={() => setSelectedSupplierId(supp.id)}
                              className="text-indigo-400 hover:underline text-left"
                            >
                              {supp.name}
                            </button>
                          ) : (
                            r.supplier || r.supplierId || '—'
                          )}
                          <span className="text-slate-500 text-[11px] ml-2">({itemsCount} xil tovar)</span>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 bg-slate-950/70 p-2 rounded-lg border border-slate-800/80 text-[11px]">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Jami:</span>
                            <span className="font-semibold text-white">{cost.toLocaleString('uz-UZ')}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">To‘langan:</span>
                            <span className="font-semibold text-emerald-400">{paid.toLocaleString('uz-UZ')}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Qoldiq qarz:</span>
                            <span className={`font-bold ${debt > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                              {debt > 0 ? debt.toLocaleString('uz-UZ') : '0'}
                            </span>
                          </div>
                        </div>

                        {debt > 0 && supp && (
                          <button
                            onClick={() => {
                              setPaymentTargetSupplier(supp);
                              setPaymentTargetReceipt(r);
                              setIsPaymentModalOpen(true);
                            }}
                            className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center justify-center gap-1 shadow-sm"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            <span>Qarzni to‘lash ({debt.toLocaleString('uz-UZ')} so‘m)</span>
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {receipts.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Hozircha kirim hujjatlari mavjud emas
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 font-medium">
                          <th className="py-3 px-4">Kirim / Nakladnoy №</th>
                          <th className="py-3 px-3">Sana</th>
                          <th className="py-3 px-3">Yetkazib beruvchi</th>
                          <th className="py-3 px-3 text-center">Tovarlar</th>
                          <th className="py-3 px-3 text-right">Umumiy Summa</th>
                          <th className="py-3 px-3 text-right">To‘langan</th>
                          <th className="py-3 px-3 text-right">Qoldiq Qarz</th>
                          <th className="py-3 px-3 text-center">Holati</th>
                          <th className="py-3 px-4 text-center">To‘lov</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {receipts.map(r => {
                          const supp = suppliers.find(s => s.id === r.supplierId || s.name === r.supplier);
                          const cost = r.totalAmount || (r as any).total_cost || 0;
                          const paid = r.paidAmount || (r as any).amount_paid || 0;
                          const debt = Math.max(0, cost - paid);
                          const itemsCount = (r as any).items?.length || r.totalItemsCount || 0;

                          return (
                            <tr key={r.id} className="hover:bg-slate-800/40">
                              <td className="py-3 px-4 font-mono font-medium text-white">
                                {r.receiptNumber || (r as any).receipt_number || `#${r.id.slice(-6)}`}
                              </td>
                              <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                                {new Date(r.createdAt || (r as any).created_at || r.arrivalDate).toLocaleDateString('uz-UZ')}
                              </td>
                              <td className="py-3 px-3 font-medium text-white">
                                {supp ? (
                                  <button
                                    onClick={() => setSelectedSupplierId(supp.id)}
                                    className="hover:text-indigo-400 text-left"
                                  >
                                    {supp.name}
                                  </button>
                                ) : (
                                  r.supplier || r.supplierId || '—'
                                )}
                              </td>
                              <td className="py-3 px-3 text-center text-slate-300">
                                {itemsCount} xil
                              </td>
                              <td className="py-3 px-3 text-right font-medium text-white">
                                {cost.toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-3 text-right text-emerald-400 font-medium">
                                {paid.toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-3 text-right font-bold">
                                {debt > 0 ? (
                                  <span className="text-amber-400">{debt.toLocaleString('uz-UZ')} so‘m</span>
                                ) : (
                                  <span className="text-emerald-400">To‘liq to‘langan</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                                  (r.status === 'CONFIRMED' || (r.status as string) === 'completed')
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                }`}>
                                  {(r.status === 'CONFIRMED' || (r.status as string) === 'completed') ? 'Kirim qilingan' : r.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-center">
                                {debt > 0 && supp && (
                                  <button
                                    onClick={() => {
                                      setPaymentTargetSupplier(supp);
                                      setPaymentTargetReceipt(r);
                                      setIsPaymentModalOpen(true);
                                    }}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                                  >
                                    To‘lash
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {receipts.length === 0 && (
                          <tr>
                            <td colSpan={9} className="text-center py-10 text-slate-500">
                              Hozircha kirim hujjatlari mavjud emas
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: SETTLEMENTS & RECONCILIATION */}
            {activeTab === 'settlements' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                        <Scale className="w-5 h-5 text-indigo-400 shrink-0" />
                        <span>Solishtirma Dalolatnomalari (Reconciliation)</span>
                      </h2>
                      <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                        Yetkazib beruvchi bilan o‘zaro hisob-kitoblar, tovar kirimlari va to‘lovlar taqqoslanmasi
                      </p>
                    </div>

                    <div className="w-full sm:w-auto">
                      <select
                        onChange={(e) => {
                          const target = suppliers.find(s => s.id === e.target.value);
                          if (target) {
                            setReconciliationTargetSupplier(target);
                            setIsReconciliationModalOpen(true);
                          }
                        }}
                        defaultValue=""
                        className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg px-3 py-2 cursor-pointer focus:outline-none"
                      >
                        <option value="" disabled>Firma tanlang va Dalolatnoma tuzing</option>
                        {suppliers.map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Mobile View: Settlement Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {suppliers.slice(0, 25).map(s => (
                    <div key={s.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-white block truncate">{s.name}</span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            STIR: {s.inn || (s as any).tax_id || '—'}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium border shrink-0 ${
                          (s.current_debt || 0) > 0
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        }`}>
                          {(s.current_debt || 0) > 0 ? 'Qarz bor' : 'Hisob teng'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 bg-slate-950/70 p-2 rounded-lg border border-slate-800/80 text-[11px]">
                        <div>
                          <span className="text-[10px] text-slate-500 block">Xaridlar:</span>
                          <span className="font-semibold text-slate-200">
                            {(s.total_purchases || 0).toLocaleString('uz-UZ')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">To‘langan:</span>
                          <span className="font-semibold text-emerald-400">
                            {(s.total_paid || 0).toLocaleString('uz-UZ')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Qarz (Saldo):</span>
                          <span className={`font-bold ${(s.current_debt || 0) > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                            {(s.current_debt || 0).toLocaleString('uz-UZ')}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setReconciliationTargetSupplier(s);
                          setIsReconciliationModalOpen(true);
                        }}
                        className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 flex items-center justify-center gap-1.5 transition"
                      >
                        <Scale className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Dalolatnoma ochish / Chop etish</span>
                      </button>
                    </div>
                  ))}

                  {suppliers.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Yetkazib beruvchilar mavjud emas
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="p-3.5 border-b border-slate-800 font-semibold text-xs text-white">
                    Tezkor solishtirma holati (Hisob-kitoblar balansi)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                          <th className="py-2.5 px-4">Tashkilot</th>
                          <th className="py-2.5 px-3">STIR</th>
                          <th className="py-2.5 px-3 text-right">Jami Xaridlar</th>
                          <th className="py-2.5 px-3 text-right">Jami To‘langan</th>
                          <th className="py-2.5 px-3 text-right">Qarzdorlik (Saldo)</th>
                          <th className="py-2.5 px-4 text-center">Dalolatnoma</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {suppliers.slice(0, 20).map(s => (
                          <tr key={s.id} className="hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-semibold text-white">{s.name}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-300">{s.inn || (s as any).tax_id || '—'}</td>
                            <td className="py-2.5 px-3 text-right text-slate-200">
                              {(s.total_purchases || 0).toLocaleString('uz-UZ')} so‘m
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-400">
                              {(s.total_paid || 0).toLocaleString('uz-UZ')} so‘m
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-amber-400">
                              {(s.current_debt || 0).toLocaleString('uz-UZ')} so‘m
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              <button
                                onClick={() => {
                                  setReconciliationTargetSupplier(s);
                                  setIsReconciliationModalOpen(true);
                                }}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] border border-slate-700"
                              >
                                Dalolatnoma ochish
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: DEBTS & ACCOUNTS PAYABLE */}
            {activeTab === 'debts' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-amber-900/40 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-amber-400 flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>Qarzlar (Accounts Payable) Nazorati</span>
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                      SAHAR.UZ do‘koni tomonidan yetkazib beruvchilarga to‘lanishi kerak bo‘lgan jami qarzdorliklar
                    </p>
                  </div>
                  <div className="sm:text-right pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                    <div className="text-xl sm:text-2xl font-bold text-amber-400">
                      {kpis.totalDebt.toLocaleString('uz-UZ')} so‘m
                    </div>
                    <div className="text-[11px] sm:text-xs text-rose-400">
                      Muddati o‘tgan: {kpis.totalOverdue.toLocaleString('uz-UZ')} so‘m
                    </div>
                  </div>
                </div>

                {/* Mobile View: Debt Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {suppliers
                    .filter(s => (s.current_debt || 0) > 0)
                    .sort((a, b) => (b.current_debt || 0) - (a.current_debt || 0))
                    .map(s => (
                      <div key={s.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              onClick={() => setSelectedSupplierId(s.id)}
                              className="font-bold text-sm text-white hover:text-indigo-400 text-left truncate block"
                            >
                              {s.name}
                            </button>
                            <span className="text-[11px] text-slate-400 font-mono">
                              STIR: {s.inn || (s as any).tax_id || '—'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded shrink-0">
                            {(s.current_debt || 0).toLocaleString('uz-UZ')} so‘m
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 bg-slate-950/70 p-2 rounded-lg border border-slate-800/80 text-[11px]">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Jami Xaridlar:</span>
                            <span className="font-semibold text-slate-200">
                              {(s.total_purchases || 0).toLocaleString('uz-UZ')}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">To‘langan:</span>
                            <span className="font-semibold text-emerald-400">
                              {(s.total_paid || 0).toLocaleString('uz-UZ')}
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            setPaymentTargetSupplier(s);
                            setPaymentTargetReceipt(null);
                            setIsPaymentModalOpen(true);
                          }}
                          className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center justify-center gap-1 shadow-sm transition"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          <span>To‘lov qilish</span>
                        </button>
                      </div>
                    ))}

                  {suppliers.filter(s => (s.current_debt || 0) > 0).length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Hozirda hech qanday qarzdorlik mavjud emas!
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                          <th className="py-3 px-4">Yetkazib beruvchi</th>
                          <th className="py-3 px-3">STIR</th>
                          <th className="py-3 px-3">Telefon</th>
                          <th className="py-3 px-3 text-right">Jami Xaridlar</th>
                          <th className="py-3 px-3 text-right">To‘langan</th>
                          <th className="py-3 px-3 text-right">Qarzdorlik</th>
                          <th className="py-3 px-4 text-center">To‘lov amali</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {suppliers
                          .filter(s => (s.current_debt || 0) > 0)
                          .sort((a, b) => (b.current_debt || 0) - (a.current_debt || 0))
                          .map(s => (
                            <tr key={s.id} className="hover:bg-slate-800/40">
                              <td className="py-3 px-4 font-semibold text-white">
                                <button
                                  onClick={() => setSelectedSupplierId(s.id)}
                                  className="hover:text-indigo-400 text-left"
                                >
                                  {s.name}
                                </button>
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-400">{s.inn || (s as any).tax_id || '—'}</td>
                              <td className="py-3 px-3 text-slate-300">{s.phone || '—'}</td>
                              <td className="py-3 px-3 text-right text-slate-300">
                                {(s.total_purchases || 0).toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-3 text-right text-emerald-400">
                                {(s.total_paid || 0).toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-amber-400">
                                {(s.current_debt || 0).toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  onClick={() => {
                                    setPaymentTargetSupplier(s);
                                    setPaymentTargetReceipt(null);
                                    setIsPaymentModalOpen(true);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-sm"
                                >
                                  To‘lov qilish
                                </button>
                              </td>
                            </tr>
                          ))}
                        {suppliers.filter(s => (s.current_debt || 0) > 0).length === 0 && (
                          <tr>
                            <td colSpan={7} className="text-center py-12 text-slate-500">
                              Hozirda hech qanday qarzdorlik mavjud emas!
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: PAYMENTS HISTORY */}
            {activeTab === 'payments' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h2 className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Amalga oshirilgan to‘lovlar va avanslar daftari</span>
                  </h2>
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                    <button
                      onClick={() => {
                        setPaymentTargetSupplier(null);
                        setPaymentTargetReceipt(null);
                        setIsPaymentModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1"
                    >
                      <span>+ Yangi to‘lov</span>
                    </button>
                    <button
                      onClick={() => {
                        setAdvanceTargetSupplier(null);
                        setIsAdvanceModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center justify-center gap-1"
                    >
                      <span>+ Avans berish</span>
                    </button>
                  </div>
                </div>

                {/* Mobile View: Payments Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {payments.map(p => {
                    const supp = suppliers.find(s => s.id === p.supplier_id);
                    return (
                      <div key={p.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-sm text-white block truncate">
                              {supp ? supp.name : (p.supplier_name || p.supplier_id)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {p.date || (p as any).payment_date || '—'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded shrink-0">
                            +{(p.amount || 0).toLocaleString('uz-UZ')} so‘m
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-slate-300">
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                            {p.payment_method === 'CASH' ? '💵 Naqd' :
                             (p.payment_method === 'BANK' || (p.payment_method as string) === 'bank_transfer') ? '🏦 Bank' :
                             '💳 Karta'}
                          </span>
                          <span className="text-slate-400 truncate">
                            {p.source_type || 'Kassa'} • {p.inbound_receipt_id ? `#${p.inbound_receipt_id.slice(-6)}` : 'Qarz'}
                          </span>
                        </div>

                        {p.note && (
                          <p className="text-[11px] text-slate-400 italic bg-slate-950/60 p-1.5 rounded border border-slate-800/60 truncate">
                            {p.note}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {payments.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      To‘lovlar yozuvlari topilmadi
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                          <th className="py-3 px-4">Sana</th>
                          <th className="py-3 px-3">Yetkazib beruvchi</th>
                          <th className="py-3 px-3">Summa</th>
                          <th className="py-3 px-3">To‘lov usuli</th>
                          <th className="py-3 px-3">Hisob / Kassa</th>
                          <th className="py-3 px-3">Bog‘langan hujjat</th>
                          <th className="py-3 px-3">Masʼul shaxs</th>
                          <th className="py-3 px-4">Izoh</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {payments.map(p => {
                          const supp = suppliers.find(s => s.id === p.supplier_id);
                          return (
                            <tr key={p.id} className="hover:bg-slate-800/40">
                              <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                                {p.date || (p as any).payment_date || '—'}
                              </td>
                              <td className="py-3 px-3 font-medium text-white">
                                {supp ? supp.name : (p.supplier_name || p.supplier_id)}
                              </td>
                              <td className="py-3 px-3 font-bold text-emerald-400">
                                {(p.amount || 0).toLocaleString('uz-UZ')} so‘m
                              </td>
                              <td className="py-3 px-3">
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[11px]">
                                  {p.payment_method === 'CASH' ? '💵 Naqd pul' :
                                   (p.payment_method === 'BANK' || (p.payment_method as string) === 'bank_transfer') ? '🏦 Bank o‘tkazmasi' :
                                   '💳 Karta'}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-slate-400 font-mono text-[11px]">
                                {p.source_type || (p as any).source_account || 'Asosiy kassa'}
                              </td>
                              <td className="py-3 px-3 text-slate-400">
                                {p.inbound_receipt_id ? `Kirim #${p.inbound_receipt_id.slice(-6)}` : 'Umumiy qarzdorlik'}
                              </td>
                              <td className="py-3 px-3 text-slate-400">
                                {p.created_by || 'Admin'}
                              </td>
                              <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                                {p.note || (p as any).notes || '—'}
                              </td>
                            </tr>
                          );
                        })}
                        {payments.length === 0 && (
                          <tr>
                            <td colSpan={8} className="text-center py-10 text-slate-500">
                              To‘lovlar yozuvlari topilmadi
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 7: PRICE HISTORY & COMPARISON */}
            {activeTab === 'price_history' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4">
                  <h2 className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                    <Tag className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>Mahsulotlar tannarxi dinamikasi va taqqoslash</span>
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                    Barcha kirim nakladnoylari asosida mahsulotlarning yetkazib beruvchilardan qabul qilingan narxlari
                  </p>
                </div>

                {/* Mobile View: Price Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {priceHistory.map((item, idx) => (
                    <div key={idx} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-white block truncate">
                            {item.productName || (item as any).product_name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {item.supplierName || (item as any).supplier_name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded shrink-0">
                          {(item.costPrice || (item as any).unit_cost || 0).toLocaleString('uz-UZ')} so‘m
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60">
                        <span>Sana: <strong className="text-slate-300">{new Date(item.purchaseDate || (item as any).receipt_date).toLocaleDateString('uz-UZ')}</strong></span>
                        <span>Miqdor: <strong className="text-slate-300">{item.quantity} dona</strong></span>
                        <span className="font-mono text-slate-400">{item.receiptNumber || (item as any).receipt_number || '—'}</span>
                      </div>
                    </div>
                  ))}

                  {priceHistory.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Narxlar tarixi yozuvlari mavjud emas
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                          <th className="py-3 px-4">Sana</th>
                          <th className="py-3 px-3">Mahsulot nomi</th>
                          <th className="py-3 px-3">Yetkazib beruvchi</th>
                          <th className="py-3 px-3 text-center">Miqdori</th>
                          <th className="py-3 px-3 text-right">Birlik tannarxi</th>
                          <th className="py-3 px-4">Nakladnoy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {priceHistory.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-800/40">
                            <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                              {new Date(item.purchaseDate || (item as any).receipt_date).toLocaleDateString('uz-UZ')}
                            </td>
                            <td className="py-3 px-3 font-medium text-white">
                              {item.productName || (item as any).product_name}
                            </td>
                            <td className="py-3 px-3 text-slate-300">
                              {item.supplierName || (item as any).supplier_name}
                            </td>
                            <td className="py-3 px-3 text-center text-slate-400">
                              {item.quantity} dona
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-indigo-400">
                              {(item.costPrice || (item as any).unit_cost || 0).toLocaleString('uz-UZ')} so‘m
                            </td>
                            <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                              {item.receiptNumber || (item as any).receipt_number || '—'}
                            </td>
                          </tr>
                        ))}
                        {priceHistory.length === 0 && (
                          <tr>
                            <td colSpan={6} className="text-center py-10 text-slate-500">
                              Narxlar tarixi yozuvlari mavjud emas
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 8: 10 ANALYTICAL REPORTS */}
            {activeTab === 'reports' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                    Yetkazib beruvchilar va Xaridlar bo‘yicha 10 ta ERP Hisobot
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Barcha hisobotlar real maʼlumotlar bazasi asosida avtomatik shakllantiriladi va CSV/Excel shaklida eksport qilinadi
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { id: 'rep1', title: '1. Yetkazib beruvchilar jami balansi', desc: 'Barcha firmalar bo‘yicha xaridlar, to‘lovlar va yakuniy qoldiqlar balansi' },
                    { id: 'rep2', title: '2. Muddati o‘tgan qarzdorliklar', desc: 'To‘lov muddati buzilgan barcha schyot-faktura va nakladnoylar tahlili' },
                    { id: 'rep3', title: '3. Kirim qilingan tovarlar xulosasi', desc: 'Tanlangan davr mobaynida kirim qilingan tovarlar kategoriyalari va hajmi' },
                    { id: 'rep4', title: '4. To‘lovlar va pul oqimi (Cash Flow)', desc: 'Bank hisob raqamlari va kassalardan yetkazib beruvchilarga to‘langan mablag‘lar' },
                    { id: 'rep5', title: '5. Berilgan avanslar va yopilish holati', desc: 'Hali tovar bilan qoplanmagan oldindan to‘lovlar harakati' },
                    { id: 'rep6', title: '6. Firmalar bo‘yicha narx o‘zgarishlari', desc: 'Oylik xarid narxlarining o‘sish va pasayish dinamikasi tahlili' },
                    { id: 'rep7', title: '7. Yetkazib beruvchilar reyting hisoboti', desc: 'Muddati, mahsulot sifati va narx barqarorligi bo‘yicha baholash' },
                    { id: 'rep8', title: '8. Debet/Kredit tuzatishlar jurnali', desc: 'Qaytarilgan tovarlar, kamomadlar va schyot tuzatishlari ro‘yxati' },
                    { id: 'rep9', title: '9. Filiallar kesimida taqsimlangan xaridlar', desc: 'Har bir do‘kon filiali tomonidan qabul qilingan tovarlar statistikasi' },
                    { id: 'rep10', title: '10. Yillik xaridlar va xarajatlar tahlili', desc: '12 oylik xaridlar hajmi, oylik to‘lovlar va eng faol hamkorlar' }
                  ].map(rep => (
                    <div key={rep.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
                      <div>
                        <h3 className="text-xs font-bold text-white mb-1.5">{rep.title}</h3>
                        <p className="text-[11px] text-slate-400 mb-4">{rep.desc}</p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                        <span className="text-[10px] text-emerald-400 font-mono">Avtomatik hisoblangan</span>
                        <button
                          onClick={exportSuppliersToCSV}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 border border-slate-700"
                        >
                          <Download className="w-3 h-3" />
                          Yuklab olish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 9: AUDIT LOGS */}
            {activeTab === 'audit' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 flex items-center justify-between">
                  <h2 className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                    <History className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>O‘zgartirilmas audit loglari (Audit Trail)</span>
                  </h2>
                  <span className="text-[11px] sm:text-xs text-slate-400">
                    Jami: <strong className="text-white">{auditLogs.length}</strong> ta
                  </span>
                </div>

                {/* Mobile View: Audit Cards (block md:hidden) */}
                <div className="block md:hidden space-y-2.5">
                  {auditLogs.map(log => {
                    const supp = suppliers.find(s => s.id === log.supplier_id);
                    return (
                      <div key={log.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 text-[10px] font-mono shrink-0">
                            {log.action || (log as any).action_type}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {new Date(log.created_at).toLocaleString('uz-UZ')}
                          </span>
                        </div>

                        <div className="text-slate-300">
                          <span className="font-semibold text-white">{log.user_name || 'Admin'}</span>
                          {supp && <span className="text-slate-400 ml-1.5">• {supp.name}</span>}
                        </div>

                        {log.details && (
                          <div className="font-mono text-[10px] text-slate-400 bg-slate-950/70 p-2 rounded border border-slate-800/80 overflow-x-auto">
                            {typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details)}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {auditLogs.length === 0 && (
                    <div className="text-center py-10 bg-slate-900 rounded-xl border border-slate-800 text-slate-500 text-xs">
                      Audit yozuvlari mavjud emas
                    </div>
                  )}
                </div>

                {/* Desktop View: Full Data Table (hidden md:block) */}
                <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                          <th className="py-3 px-4">Vaqt</th>
                          <th className="py-3 px-3">Foydalanuvchi</th>
                          <th className="py-3 px-3">Yetkazib beruvchi</th>
                          <th className="py-3 px-3">Amal turi</th>
                          <th className="py-3 px-4">Tafsilotlar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {auditLogs.map(log => {
                          const supp = suppliers.find(s => s.id === log.supplier_id);
                          return (
                            <tr key={log.id} className="hover:bg-slate-800/40">
                              <td className="py-3 px-4 text-slate-300 font-mono whitespace-nowrap text-[11px]">
                                {new Date(log.created_at).toLocaleString('uz-UZ')}
                              </td>
                              <td className="py-3 px-3 font-medium text-white">
                                {log.user_name || 'Admin'}
                              </td>
                              <td className="py-3 px-3 text-slate-300">
                                {supp ? supp.name : log.supplier_id}
                              </td>
                              <td className="py-3 px-3">
                                <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 text-[10px] font-mono">
                                  {log.action || (log as any).action_type}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-slate-400">
                                {log.details ? (
                                  <pre className="font-mono text-[10px] max-w-md truncate">
                                    {typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details)}
                                  </pre>
                                ) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                        {auditLogs.length === 0 && (
                          <tr>
                            <td colSpan={5} className="text-center py-10 text-slate-500">
                              Audit yozuvlari mavjud emas
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* MODALS */}
      {/* 1. New / Edit Supplier Modal */}
      <NewSupplierModal
        isOpen={isNewSupplierOpen}
        onClose={() => {
          setIsNewSupplierOpen(false);
          setEditingSupplier(null);
        }}
        onSaved={() => {
          loadAllData();
          setIsNewSupplierOpen(false);
          setEditingSupplier(null);
        }}
        initialSupplier={editingSupplier}
        notify={(msg, type) => showToast(msg, type)}
      />

      {/* 2. New Payment Modal */}
      <NewSupplierPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentTargetSupplier(null);
          setPaymentTargetReceipt(null);
        }}
        onPaymentSaved={() => {
          loadAllData();
          setIsPaymentModalOpen(false);
          setPaymentTargetSupplier(null);
          setPaymentTargetReceipt(null);
        }}
        selectedSupplier={paymentTargetSupplier}
        selectedReceipt={paymentTargetReceipt}
        notify={(msg, type) => showToast(msg, type)}
      />

      {/* 3. New Advance Modal */}
      <NewSupplierAdvanceModal
        isOpen={isAdvanceModalOpen}
        onClose={() => {
          setIsAdvanceModalOpen(false);
          setAdvanceTargetSupplier(null);
        }}
        onAdvanceSaved={() => {
          loadAllData();
          setIsAdvanceModalOpen(false);
          setAdvanceTargetSupplier(null);
        }}
        selectedSupplier={advanceTargetSupplier}
        notify={(msg, type) => showToast(msg, type)}
      />

      {/* 4. New Adjustment Modal */}
      <NewSupplierAdjustmentModal
        isOpen={isAdjustmentModalOpen}
        onClose={() => {
          setIsAdjustmentModalOpen(false);
          setAdjustmentTargetSupplier(null);
        }}
        onAdjustmentSaved={() => {
          loadAllData();
          setIsAdjustmentModalOpen(false);
          setAdjustmentTargetSupplier(null);
        }}
        selectedSupplier={adjustmentTargetSupplier}
        notify={(msg, type) => showToast(msg, type)}
      />

      {/* 5. Reconciliation Statement Modal */}
      <SupplierReconciliationModal
        isOpen={isReconciliationModalOpen}
        onClose={() => {
          setIsReconciliationModalOpen(false);
          setReconciliationTargetSupplier(null);
        }}
        supplier={reconciliationTargetSupplier}
      />
    </div>
  );
};

export default AdminSuppliersWorkspace;
