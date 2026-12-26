import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Phone,
  MapPin,
  Send,
  ShoppingBag,
  Calendar,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Wallet,
  X,
  RotateCcw,
  Store,
  Filter,
  AlertCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { useApp } from '../../context/AppContext';
import { SwipeToDelete } from '../common/SwipeToDelete';

type CustomerStatusFilter =
  | 'ACTIVE'
  | 'WITH_ORDERS'
  | 'NO_ORDERS'
  | 'INACTIVE'
  | 'ARCHIVED'
  | 'GUEST_WEB';

interface CustomerCashbackSummary {
  points_balance: number;
  lifetime_earned: number;
  lifetime_redeemed: number;
  ledger?: Array<{
    id: string;
    type?: string;
    amount?: number;
    descriptionUz?: string;
    receiptNumber?: string;
    createdAt?: string;
  }>;
}

interface AdminCustomerRow {
  id: string;
  name: string;
  username?: string;
  phone?: string;
  telegram_user_id?: string;
  language?: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderDate?: string | null;
  addressesCount?: number;
  branchIds?: string[];
  branchNames?: string[];
  bonusBalance?: number;
  loyaltyPoints?: number;
  cashback?: CustomerCashbackSummary;
  isActive?: boolean;
  is_active?: boolean;
  is_archived?: boolean;
  classification?: string;
  created_at?: string;
  createdAt?: string;
  orders?: Array<any>;
  addresses?: Array<any>;
}

interface BranchOption {
  id: string;
  name: string;
}

interface CustomerSummary {
  realActiveCount: number;
  realInactiveCount: number;
  realArchivedCount: number;
  guestWebCount: number;
  excludedStaffCount: number;
  excludedTestCount: number;
  withOrdersCount: number;
}

const PAGE_LIMIT = 20;

const STATUS_OPTIONS: Array<{ value: CustomerStatusFilter; label: string }> = [
  { value: 'ACTIVE', label: 'Faol mijozlar' },
  { value: 'WITH_ORDERS', label: 'Buyurtma berganlar' },
  { value: 'NO_ORDERS', label: 'Buyurtma bermaganlar' },
  { value: 'INACTIVE', label: 'Nofaol' },
  { value: 'ARCHIVED', label: 'Arxivlangan' },
  { value: 'GUEST_WEB', label: 'Veb mehmonlar' },
];

function formatDateUz(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('uz-UZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function formatDateTimeUz(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uz-UZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminCustomersTab: React.FC = () => {
  const { formatMoney } = useApp();

  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchScopeGlobal, setBranchScopeGlobal] = useState(true);
  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>('ACTIVE');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomerRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [showAddAddrForm, setShowAddAddrForm] = useState(false);
  const [addrTitle, setAddrTitle] = useState('Uy');
  const [addrCity, setAddrCity] = useState('Chirchiq shahri');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrHouse, setAddrHouse] = useState('');
  const [addrApartment, setAddrApartment] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(false);
  const [addrSubmitting, setAddrSubmitting] = useState(false);
  const [addrError, setAddrError] = useState<string | null>(null);
  const [confirmDeleteAddrId, setConfirmDeleteAddrId] = useState<string | null>(null);
  const [addrDeletingId, setAddrDeletingId] = useState<string | null>(null);
  const addrIdempotencyKeyRef = useRef<string>('');
  const addrSubmitLockRef = useRef(false);

  const listAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  const adminSession = authService.getAdminSession();
  const canManageCustomers =
    authService.isSuperAdmin() ||
    (adminSession.isAuthenticated &&
      adminSession.user?.role !== 'cashier' &&
      adminSession.user?.role !== 'courier');

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchCustomers = useCallback(async () => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(PAGE_LIMIT));
      params.set('status', statusFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (branchFilter && branchFilter !== 'ALL') params.set('branchId', branchFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/customers?${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || `Server xatosi (${res.status})`);
      }

      setCustomers(Array.isArray(data.customers) ? data.customers : []);
      setTotalCount(Number(data.totalCount ?? 0));
      setFilteredCount(Number(data.filteredCount ?? data.totalCount ?? 0));
      setTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
      if (Number(data.page) > 0 && Number(data.page) !== page) {
        setPage(Number(data.page));
      }
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.branches)) setBranches(data.branches);
      if (data.branchScope) {
        setBranchScopeGlobal(Boolean(data.branchScope.isGlobal));
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setErrorMsg(err?.message || 'Mijozlar bazasini yuklab bo‘lmadi');
    } finally {
      if (listAbortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [page, statusFilter, debouncedQuery, branchFilter, dateFrom, dateTo]);

  useEffect(() => {
    fetchCustomers();
    return () => {
      listAbortRef.current?.abort();
    };
  }, [fetchCustomers]);

  const openCustomerDetail = async (cust: AdminCustomerRow) => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;

    setSelectedCustomer(cust);
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/admin/customers/${encodeURIComponent(cust.id)}`, {
        method: 'GET',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Mijoz ma’lumotlarini yuklab bo‘lmadi');
      }
      if (data.customer) {
        setSelectedCustomer((prev) =>
          prev && prev.id === cust.id ? { ...prev, ...data.customer } : data.customer
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setDetailError(err?.message || 'Batafsil ma’lumotlarni yuklab bo‘lmadi');
    } finally {
      if (detailAbortRef.current === controller) {
        setDetailLoading(false);
      }
    }
  };

  const resetAddressForm = () => {
    setAddrTitle('Uy');
    setAddrCity('Chirchiq shahri');
    setAddrStreet('');
    setAddrHouse('');
    setAddrApartment('');
    setAddrLandmark('');
    setAddrPhone('');
    setAddrIsDefault(false);
    setAddrError(null);
    addrIdempotencyKeyRef.current = '';
  };

  const closeDetailModal = () => {
    detailAbortRef.current?.abort();
    setSelectedCustomer(null);
    setDetailError(null);
    setShowAddAddrForm(false);
    setConfirmDeleteAddrId(null);
    resetAddressForm();
  };

  const handleAdminAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || addrSubmitLockRef.current) return;
    if (!addrCity.trim() || !addrStreet.trim() || !addrHouse.trim()) {
      setAddrError('Shahar, ko‘cha va uy raqami kiritilishi shart');
      return;
    }
    addrSubmitLockRef.current = true;
    if (!addrIdempotencyKeyRef.current) {
      addrIdempotencyKeyRef.current = `adm-addr-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    }
    setAddrSubmitting(true);
    setAddrError(null);
    try {
      const res = await fetch(`/api/admin/customers/${encodeURIComponent(selectedCustomer.id)}/addresses`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...authService.getAdminAuthHeaders(),
          'Content-Type': 'application/json',
          'Idempotency-Key': addrIdempotencyKeyRef.current,
        },
        body: JSON.stringify({
          title: addrTitle.trim() || 'Uy',
          city: addrCity.trim(),
          street: addrStreet.trim(),
          house: addrHouse.trim(),
          apartment: addrApartment.trim() || undefined,
          landmark: addrLandmark.trim() || undefined,
          phone: addrPhone.trim() || selectedCustomer.phone || '',
          is_default: addrIsDefault,
          idempotency_key: addrIdempotencyKeyRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Manzilni qo‘shib bo‘lmadi');
      }
      setSelectedCustomer((prev) =>
        prev && prev.id === selectedCustomer.id
          ? {
              ...prev,
              addresses: Array.isArray(data.addresses) ? data.addresses : prev.addresses,
              addressesCount: Array.isArray(data.addresses) ? data.addresses.length : prev.addressesCount,
            }
          : prev
      );
      resetAddressForm();
      setShowAddAddrForm(false);
    } catch (err: any) {
      setAddrError(err?.message || 'Manzilni qo‘shib bo‘lmadi');
    } finally {
      addrSubmitLockRef.current = false;
      setAddrSubmitting(false);
    }
  };

  const handleAdminDeleteAddress = async (addressId: string) => {
    if (!selectedCustomer || addrDeletingId) return;
    setAddrDeletingId(addressId);
    setAddrError(null);
    try {
      const res = await fetch(
        `/api/admin/customers/${encodeURIComponent(selectedCustomer.id)}/addresses/${encodeURIComponent(addressId)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Manzilni o‘chirib bo‘lmadi');
      }
      setSelectedCustomer((prev) =>
        prev && prev.id === selectedCustomer.id
          ? {
              ...prev,
              addresses: Array.isArray(data.addresses) ? data.addresses : [],
              addressesCount: Array.isArray(data.addresses) ? data.addresses.length : 0,
            }
          : prev
      );
      setConfirmDeleteAddrId(null);
    } catch (err: any) {
      setAddrError(err?.message || 'Manzilni o‘chirib bo‘lmadi');
    } finally {
      setAddrDeletingId(null);
    }
  };

  const handleArchiveCustomer = async (cust: AdminCustomerRow) => {
    const res = await fetch(`/api/admin/customers/${encodeURIComponent(cust.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Mijozni arxivlab bo‘lmadi');
    }
    try {
      db.archiveCustomer(cust.id);
    } catch {
      // client cache sync is optional
    }
    if (selectedCustomer?.id === cust.id) closeDetailModal();
    setActionMsg({ type: 'success', text: `"${cust.name}" arxivlandi` });
    await fetchCustomers();
  };

  const handleRestoreCustomer = async (custId: string, custName?: string) => {
    const res = await fetch(`/api/admin/customers/${encodeURIComponent(custId)}/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      setActionMsg({ type: 'error', text: data.error || 'Mijozni tiklab bo‘lmadi' });
      return;
    }
    try {
      db.restoreCustomer(custId);
    } catch {
      // client cache sync is optional
    }
    setActionMsg({
      type: 'success',
      text: custName ? `"${custName}" qayta tiklandi` : 'Mijoz qayta tiklandi',
    });
    await fetchCustomers();
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setBranchFilter('ALL');
    setStatusFilter('ACTIVE');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedQuery) ||
    branchFilter !== 'ALL' ||
    statusFilter !== 'ACTIVE' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const rangeStart = filteredCount === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const rangeEnd = Math.min(filteredCount, page * PAGE_LIMIT);

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">
            Mijozlar bazasi ({totalCount})
          </h3>
          <p className="text-xs text-zinc-500">
            Haqiqiy mijozlar (xodimlar, Super Admin va test yozuvlar chiqarilgan)
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              showFilters || hasActiveFilters
                ? 'bg-red-50 border-red-200 text-red-600 dark:bg-red-950/40 dark:border-red-900 dark:text-red-400'
                : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filtrlar</span>
          </button>
          <button
            type="button"
            onClick={fetchCustomers}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Yangilash</span>
          </button>
        </div>
      </div>

      {/* Compact Stats Bar */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[11px] font-semibold text-zinc-500">Faol mijozlar</div>
            <div className="text-lg font-black text-zinc-900 dark:text-zinc-100">
              {summary.realActiveCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[11px] font-semibold text-zinc-500">Buyurtma bergan</div>
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">
              {summary.withOrdersCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[11px] font-semibold text-zinc-500">Arxivlangan</div>
            <div className="text-lg font-black text-zinc-600 dark:text-zinc-300">
              {summary.realArchivedCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[11px] font-semibold text-zinc-500">Veb mehmonlar</div>
            <div className="text-lg font-black text-amber-600 dark:text-amber-400">
              {summary.guestWebCount}
            </div>
          </div>
        </div>
      )}

      {/* Action toast banner */}
      {actionMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${
            actionMsg.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
              : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Ism, telefon, Telegram ID yoki @username bo‘yicha qidirish..."
          className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
            aria-label="Qidiruvni tozalash"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Status Quick Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {STATUS_OPTIONS.map((opt) => {
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Extended Filters Panel */}
      {showFilters && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {branchScopeGlobal && branches.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-500">Filial</label>
              <select
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
              >
                <option value="ALL">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-500">Ro‘yxatdan o‘tgan (dan)</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-500">Ro‘yxatdan o‘tgan (gacha)</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {hasActiveFilters && (
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Filtrlarni tozalash
              </button>
            </div>
          )}
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={fetchCustomers}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Qayta urinish
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && customers.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-36 rounded-2xl bg-zinc-100 dark:bg-zinc-800/60 animate-pulse border border-zinc-200 dark:border-zinc-800"
            />
          ))}
        </div>
      ) : customers.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-white dark:bg-zinc-900 border border-dashed border-zinc-300 dark:border-zinc-700 space-y-2">
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            Mos mijozlar topilmadi
          </p>
          <p className="text-xs text-zinc-500">
            Qidiruv so‘rovini yoki filtrlarni o‘zgartirib ko‘ring.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
            >
              Barcha faol mijozlarni ko‘rsatish
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {customers.map((cust) => {
            const initials = (cust.name || 'MJ').trim().substring(0, 2).toUpperCase();
            const balance = Number(cust.cashback?.points_balance ?? cust.bonusBalance ?? 0);
            const isArchived = cust.is_archived === true;

            return (
              <SwipeToDelete
                key={cust.id}
                itemId={cust.id}
                scope="admin-customers"
                disabled={!canManageCustomers || isArchived || statusFilter === 'GUEST_WEB'}
                confirmRequired
                isSoftDelete
                confirmTitle="Mijozni arxivlash"
                confirmMessage={`"${cust.name}" mijoz profilini arxivlamoqchimisiz? Buyurtma va keshbek tarixi xavfsiz saqlanib qoladi.`}
                confirmLabel="Arxivlash"
                deleteLabel="Arxivlash"
                successMessage={`"${cust.name}" arxivlandi`}
                roundedClassName="rounded-2xl"
                onDelete={() => handleArchiveCustomer(cust)}
                onUndo={() => handleRestoreCustomer(cust.id, cust.name)}
              >
                <div
                  onClick={() => openCustomerDetail(cust)}
                  className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3 cursor-pointer hover:border-red-300 dark:hover:border-red-800 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-red-500/10 text-red-600 font-bold flex items-center justify-center text-sm shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                          {cust.name}
                        </h4>
                        {cust.username ? (
                          <p className="text-xs text-blue-500 font-medium truncate">
                            @{cust.username}
                          </p>
                        ) : (
                          <p className="text-[11px] text-zinc-400 truncate font-mono">{cust.id}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isArchived ? (
                        <span className="px-2 py-0.5 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[10px] font-bold rounded-md">
                          Arxiv
                        </span>
                      ) : cust.is_active === false ? (
                        <span className="px-2 py-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold rounded-md">
                          Nofaol
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 text-[10px] font-bold rounded-md">
                          {(cust.language || 'uz').toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {cust.phone || 'Telefon kiritilmagan'}
                      </span>
                    </div>

                    {cust.telegram_user_id && (
                      <div className="flex items-center gap-2">
                        <Send className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <span className="text-zinc-500 font-mono">
                          TG ID: {cust.telegram_user_id}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <Calendar className="w-3 h-3 text-zinc-400" />
                        {formatDateUz(cust.created_at || cust.createdAt)}
                      </span>
                      {cust.branchNames && cust.branchNames.length > 0 && (
                        <span className="flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400">
                          <Store className="w-3 h-3" />
                          {cust.branchNames[0]}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs gap-2">
                    <span className="text-zinc-500">
                      {cust.ordersCount} ta buyurtma
                      {balance > 0 && (
                        <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                          • {formatMoney(balance)}
                        </span>
                      )}
                    </span>
                    <span className="font-bold text-red-600 dark:text-red-400 shrink-0">
                      {formatMoney(cust.totalSpent)}
                    </span>
                  </div>

                  {isArchived && canManageCustomers && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRestoreCustomer(cust.id, cust.name);
                      }}
                      className="w-full py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Qayta tiklash
                    </button>
                  )}
                </div>
              </SwipeToDelete>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
        <p className="text-xs text-zinc-500">
          Ko‘rsatilmoqda: <span className="font-bold text-zinc-800 dark:text-zinc-200">{rangeStart}–{rangeEnd}</span> /{' '}
          <span className="font-bold text-zinc-800 dark:text-zinc-200">{filteredCount}</span> ta
        </p>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Oldingi
            </button>
            <span className="px-2.5 text-xs font-bold text-zinc-700 dark:text-zinc-300">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              Keyingi
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          onClick={closeDetailModal}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-5 sm:p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[88vh] overflow-y-auto pb-8 sm:pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-zinc-100 dark:border-zinc-800 sticky top-0 bg-white dark:bg-zinc-900 z-10">
              <div>
                <h3 className="font-bold text-base">Mijoz kartochkasi</h3>
                <p className="text-[11px] text-zinc-500 font-mono">{selectedCustomer.id}</p>
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-800 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              {detailError && (
                <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">
                  {detailError}
                </div>
              )}

              {/* Profile summary */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Ism-familiya:</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100 text-right">
                    {selectedCustomer.name}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Telefon:</span>
                  <span className="font-bold text-red-600">
                    {selectedCustomer.phone || 'Kiritilmagan'}
                  </span>
                </div>
                {selectedCustomer.username && (
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Username:</span>
                    <span className="font-semibold text-blue-500">@{selectedCustomer.username}</span>
                  </div>
                )}
                {selectedCustomer.telegram_user_id && (
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Telegram ID:</span>
                    <span className="font-mono text-blue-500">
                      {selectedCustomer.telegram_user_id}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Ro‘yxatdan o‘tgan:</span>
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                    {formatDateTimeUz(selectedCustomer.created_at || selectedCustomer.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Jami xarid summasi:</span>
                  <span className="font-extrabold text-red-600 text-sm">
                    {formatMoney(selectedCustomer.totalSpent)}
                  </span>
                </div>
              </div>

              {/* Cashback / Loyalty */}
              <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/70 dark:border-emerald-900 space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                  <Wallet className="w-4 h-4" />
                  <span>Keshbek va sodiqlik balansi</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70">
                    <div className="text-[10px] text-zinc-500">Balans</div>
                    <div className="font-black text-emerald-600 dark:text-emerald-400">
                      {formatMoney(
                        Number(
                          selectedCustomer.cashback?.points_balance ??
                            selectedCustomer.bonusBalance ??
                            0
                        )
                      )}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70">
                    <div className="text-[10px] text-zinc-500">Yig‘ilgan</div>
                    <div className="font-bold text-zinc-800 dark:text-zinc-200">
                      {formatMoney(Number(selectedCustomer.cashback?.lifetime_earned ?? 0))}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70">
                    <div className="text-[10px] text-zinc-500">Ishlatilgan</div>
                    <div className="font-bold text-zinc-800 dark:text-zinc-200">
                      {formatMoney(Number(selectedCustomer.cashback?.lifetime_redeemed ?? 0))}
                    </div>
                  </div>
                </div>
                {Array.isArray(selectedCustomer.cashback?.ledger) &&
                  selectedCustomer.cashback.ledger.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-emerald-700/80 dark:text-emerald-400">
                        Oxirgi keshbek amallari
                      </div>
                      {selectedCustomer.cashback.ledger.slice(0, 5).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 text-[11px] bg-white/70 dark:bg-zinc-900/50 rounded-lg px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                              {entry.descriptionUz || entry.receiptNumber || entry.type || 'Amal'}
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              {formatDateUz(entry.createdAt)}
                            </div>
                          </div>
                          <span
                            className={`font-bold shrink-0 ${
                              String(entry.type || '').toUpperCase() === 'REDEEM'
                                ? 'text-red-600'
                                : 'text-emerald-600'
                            }`}
                          >
                            {String(entry.type || '').toUpperCase() === 'REDEEM' ? '-' : '+'}
                            {formatMoney(Math.abs(Number(entry.amount || 0)))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>

              {/* Purchase History (Orders) */}
              <div>
                <h4 className="font-bold text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Xaridlar tarixi ({selectedCustomer.orders?.length ?? selectedCustomer.ordersCount})
                </h4>
                {detailLoading && !selectedCustomer.orders ? (
                  <div className="h-16 rounded-xl bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
                ) : !selectedCustomer.orders || selectedCustomer.orders.length === 0 ? (
                  <p className="text-zinc-400 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40">
                    Hozircha buyurtmalar mavjud emas
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {selectedCustomer.orders.map((ord: any) => (
                      <div
                        key={ord.id}
                        className="p-2.5 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            #{ord.orderNumber || ord.id}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {formatDateTimeUz(ord.created_at || ord.createdAt)} • {ord.status || '—'}
                          </div>
                        </div>
                        <span className="font-bold text-red-600 shrink-0">
                          {formatMoney(Number(ord.total || 0))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Addresses */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    Saqlangan manzillari ({selectedCustomer.addresses?.length || 0})
                  </h4>
                  {canManageCustomers && !showAddAddrForm && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddrPhone(selectedCustomer.phone || '');
                        setAddrError(null);
                        setShowAddAddrForm(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Manzil qo‘shish</span>
                    </button>
                  )}
                </div>

                {addrError && (
                  <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-[11px]">
                    {addrError}
                  </div>
                )}

                {showAddAddrForm && canManageCustomers && (
                  <form
                    onSubmit={handleAdminAddAddress}
                    className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={addrTitle}
                        onChange={(e) => setAddrTitle(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      >
                        <option value="Uy">Uy</option>
                        <option value="Ishxona">Ishxona</option>
                        <option value="Boshqa">Boshqa</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={addrCity}
                        onChange={(e) => setAddrCity(e.target.value)}
                        placeholder="Shahar"
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={addrStreet}
                        onChange={(e) => setAddrStreet(e.target.value)}
                        placeholder="Ko‘cha*"
                        className="col-span-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={addrHouse}
                        onChange={(e) => setAddrHouse(e.target.value)}
                        placeholder="Uy*"
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={addrApartment}
                        onChange={(e) => setAddrApartment(e.target.value)}
                        placeholder="Xonadon"
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                      <input
                        type="text"
                        value={addrPhone}
                        onChange={(e) => setAddrPhone(e.target.value)}
                        placeholder="Telefon"
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      value={addrLandmark}
                      onChange={(e) => setAddrLandmark(e.target.value)}
                      placeholder="Mo‘ljal (ixtiyoriy)"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                    />
                    <label className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={addrIsDefault}
                        onChange={(e) => setAddrIsDefault(e.target.checked)}
                        className="accent-red-600"
                      />
                      <span>Asosiy manzil sifatida belgilash</span>
                    </label>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          resetAddressForm();
                          setShowAddAddrForm(false);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-[11px] cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                      <button
                        type="submit"
                        disabled={addrSubmitting}
                        className="flex-1 py-1.5 rounded-lg bg-red-600 text-white font-bold text-[11px] disabled:opacity-60 cursor-pointer"
                      >
                        {addrSubmitting ? 'Saqlanmoqda...' : 'Saqlash'}
                      </button>
                    </div>
                  </form>
                )}

                {detailLoading && !selectedCustomer.addresses ? (
                  <div className="h-14 rounded-xl bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
                ) : !selectedCustomer.addresses || selectedCustomer.addresses.length === 0 ? (
                  <p className="text-zinc-400 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40">
                    Manzillar mavjud emas
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedCustomer.addresses.map((addr: any) => {
                      const source = String(addr.creation_source || '');
                      const sourceLabel =
                        source === 'admin_manual'
                          ? 'Admin kiritgan'
                          : source === 'user_manual'
                          ? 'Mijoz kiritgan'
                          : 'Eski yozuv';
                      const sourceCls =
                        source === 'admin_manual'
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : source === 'user_manual'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300';
                      const isConfirming = confirmDeleteAddrId === addr.id;
                      return (
                        <div
                          key={addr.id}
                          className="p-2.5 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-100 dark:border-zinc-800 flex items-start justify-between gap-2"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-zinc-900 dark:text-zinc-100">
                                  {addr.title || 'Manzil'} {(addr.is_default || addr.isDefault) ? '(Asosiy)' : ''}
                                </span>
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${sourceCls}`}>
                                  {sourceLabel}
                                </span>
                              </div>
                              <div className="text-zinc-500">
                                {addr.full_address ||
                                  addr.fullAddress ||
                                  `${addr.city || ''}, ${addr.street || ''} ${addr.house || ''}${
                                    addr.apartment ? `, ${addr.apartment}-xonadon` : ''
                                  }`}
                              </div>
                              {addr.created_by && (
                                <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                                  Kim yaratgan: {addr.created_by}
                                </div>
                              )}
                            </div>
                          </div>

                          {canManageCustomers && (
                            <div className="shrink-0">
                              {isConfirming ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={addrDeletingId === addr.id}
                                    onClick={() => handleAdminDeleteAddress(addr.id)}
                                    className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    {addrDeletingId === addr.id ? '...' : 'Ha'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAddrId(null)}
                                    className="px-2 py-1 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-[10px] font-bold cursor-pointer"
                                  >
                                    Yo‘q
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAddrId(addr.id)}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                  title="Manzilni o‘chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
