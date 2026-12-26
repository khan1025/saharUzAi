import React, { useState, useMemo, useEffect } from 'react';
import {
  Layers,
  Search,
  Filter,
  Calendar,
  Package,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Eye,
  FileText,
  DollarSign,
  TrendingDown,
  RefreshCw,
  X,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
  Tag,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/database';
import { ProductBatch, Product } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { haptic } from '../../../utils/haptic';

interface AdminBatchManagementPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const AdminBatchManagementPage: React.FC<AdminBatchManagementPageProps> = ({
  onNavigateModule,
  showToast: propShowToast,
}) => {
  const { showToast: appShowToast, adminUser, products } = useApp();

  const showToast = (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => {
    if (propShowToast) propShowToast(msg, type);
    else appShowToast(msg, type === 'error' ? 'warning' : (type || 'info'));
  };

  const isSuperAdmin = adminUser?.role === 'super_admin';
  const activeBranches = useMemo(() => db.getBranches(false), []);
  const initialBranch = isSuperAdmin ? 'ALL' : (adminUser?.branch_id || activeBranches[0]?.id || db.getDefaultBranchId());
  const [selectedBranchId, setSelectedBranchId] = useState<string>(initialBranch);
  const effectiveBranchId = isSuperAdmin ? selectedBranchId : (adminUser?.branch_id || initialBranch);

  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Search & Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SOLD_OUT' | 'EXPIRING' | 'EXPIRED'>('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'THIS_MONTH' | 'LAST_30' | 'OLD'>('ALL');

  // Selected batch for detail modal
  const [selectedBatch, setSelectedBatch] = useState<ProductBatch | null>(null);

  // Load batches from central db (branch-scoped)
  useEffect(() => {
    try {
      const all = db.getProductBatches(undefined, effectiveBranchId === 'ALL' ? undefined : effectiveBranchId);
      setBatches(all);
    } catch {
      // ignore
    }
  }, [refreshTrigger, effectiveBranchId]);

  // Unique suppliers list
  const suppliers = useMemo(() => {
    const set = new Set<string>();
    batches.forEach((b) => {
      if (b.supplier && b.supplier.trim()) {
        set.add(b.supplier.trim());
      }
    });
    return Array.from(set).sort();
  }, [batches]);

  // Filtered batches
  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    return batches.filter((b) => {
      // Search
      const matchesSearch =
        !q ||
        b.batchNumber.toLowerCase().includes(q) ||
        b.productName.toLowerCase().includes(q) ||
        (b.barcode && b.barcode.toLowerCase().includes(q)) ||
        (b.supplier && b.supplier.toLowerCase().includes(q)) ||
        (b.invoiceNumber && b.invoiceNumber.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      // Status
      const isSoldOut = b.remainingQuantity <= 0;
      const expDate = new Date(b.expiryDate);
      expDate.setHours(0, 0, 0, 0);
      const isExpired = !isSoldOut && expDate.getTime() < now.getTime();
      const daysLeft = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const isExpiring = !isSoldOut && !isExpired && daysLeft <= 14;

      if (statusFilter === 'ACTIVE') {
        if (isSoldOut || isExpired) return false;
      } else if (statusFilter === 'SOLD_OUT') {
        if (!isSoldOut) return false;
      } else if (statusFilter === 'EXPIRING') {
        if (!isExpiring) return false;
      } else if (statusFilter === 'EXPIRED') {
        if (!isExpired) return false;
      }

      // Supplier
      if (supplierFilter !== 'ALL') {
        if (b.supplier !== supplierFilter) return false;
      }

      // Date Filter
      if (dateFilter !== 'ALL' && b.arrivalDate) {
        const arr = new Date(b.arrivalDate);
        const diffDays = (now.getTime() - arr.getTime()) / (1000 * 60 * 60 * 24);
        if (dateFilter === 'THIS_MONTH' && diffDays > 30) return false;
        if (dateFilter === 'LAST_30' && diffDays > 30) return false;
        if (dateFilter === 'OLD' && diffDays <= 30) return false;
      }

      return true;
    });
  }, [batches, search, statusFilter, supplierFilter, dateFilter]);

  // Overall Statistics
  const stats = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    let totalBatches = batches.length;
    let activeBatches = 0;
    let soldOutBatches = 0;
    let expiringBatches = 0;
    let expiredBatches = 0;

    let totalRemainingUnits = 0;
    let totalStockValue = 0;

    batches.forEach((b) => {
      const isSoldOut = b.remainingQuantity <= 0;
      const expDate = new Date(b.expiryDate);
      expDate.setHours(0, 0, 0, 0);
      const isExpired = !isSoldOut && expDate.getTime() < now.getTime();
      const daysLeft = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const isExpiring = !isSoldOut && !isExpired && daysLeft <= 14;

      if (isSoldOut) {
        soldOutBatches++;
      } else {
        activeBatches++;
        totalRemainingUnits += b.remainingQuantity;
        totalStockValue += (b.remainingQuantity * b.costPrice);

        if (isExpired) expiredBatches++;
        else if (isExpiring) expiringBatches++;
      }
    });

    return {
      totalBatches,
      activeBatches,
      soldOutBatches,
      expiringBatches,
      expiredBatches,
      totalRemainingUnits,
      totalStockValue,
    };
  }, [batches]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* 1. Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-700 text-white flex items-center justify-center shadow-md">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">
                  Partiyalar Boshqaruvi (Batch Management)
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Batch & FEFO
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Kirim qilingan tovar partiyalari, tannarxlari, yetkazib beruvchilar va partiya qoldiqlari nazorati
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-stretch sm:self-auto">
            <button
              type="button"
              onClick={() => onNavigateModule?.('smart_receiving')}
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Package className="w-4 h-4 text-emerald-400" />
              <span>Yangi partiya qabul qilish</span>
            </button>
          </div>
        </div>

        {/* 2. KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
          <div
            onClick={() => setStatusFilter('ALL')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-indigo-50/60 border-indigo-300 ring-2 ring-indigo-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold">Jami Partiyalar</span>
              <Layers className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1">{stats.totalBatches} ta</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {stats.activeBatches} ta faol, {stats.soldOutBatches} ta tugagan
            </div>
          </div>

          <div
            onClick={() => setStatusFilter('ACTIVE')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              statusFilter === 'ACTIVE'
                ? 'bg-emerald-50/60 border-emerald-300 ring-2 ring-emerald-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-xs font-semibold">Faol Qoldiq</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              {stats.totalRemainingUnits.toLocaleString()} dona
            </div>
            <div className="text-[11px] text-emerald-600 mt-0.5">
              Omborda sotuvga tayyor
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold">Partiyalar Tannarxi</span>
              <DollarSign className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {formatMoney(stats.totalStockValue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Mavjud tovarlar tannarx qiymati</div>
          </div>

          <div
            onClick={() => setStatusFilter('EXPIRING')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              statusFilter === 'EXPIRING'
                ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-amber-700">
              <span className="text-xs font-semibold">Sroki Yaqin / O‘tgan</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700 mt-1">
              {stats.expiringBatches + stats.expiredBatches} ta
            </div>
            <div className="text-[11px] text-amber-600 mt-0.5">
              {stats.expiredBatches > 0 ? `${stats.expiredBatches} ta sroki o‘tgan 🚨` : 'FEFO nazoratida'}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Search and Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Partiya raqami, tovar nomi yoki nakladnoy..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          {/* Branch filter */}
          <select
            value={effectiveBranchId}
            disabled={!isSuperAdmin}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 border border-slate-200 text-slate-700 focus:outline-none disabled:opacity-75"
          >
            {isSuperAdmin && <option value="ALL">Barcha filiallar</option>}
            {activeBranches.map((b) => (
              <option key={b.id} value={b.id}>
                🏪 {b.name} {b.code ? `(${b.code})` : ''}
              </option>
            ))}
          </select>

          {/* Supplier filter */}
          {suppliers.length > 0 && (
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 border border-slate-200 text-slate-700 focus:outline-none"
            >
              <option value="ALL">Barcha yetkazib beruvchilar</option>
              {suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}

          {/* Status buttons */}
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.totalBatches})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === 'ACTIVE'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            Faol ({stats.activeBatches})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('EXPIRING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === 'EXPIRING'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            Sroki yaqin ({stats.expiringBatches})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('SOLD_OUT')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === 'SOLD_OUT'
                ? 'bg-slate-700 text-white'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
            }`}
          >
            Tugagan ({stats.soldOutBatches})
          </button>
        </div>
      </div>

      {/* 4. Batches Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">Partiya ID</th>
                <th className="py-3.5 px-4">Mahsulot nomi</th>
                <th className="py-3.5 px-4">Yetkazib beruvchi</th>
                <th className="py-3.5 px-4 text-center">Boshlang‘ich / Qoldiq</th>
                <th className="py-3.5 px-4 text-right">Birlik Tannarx</th>
                <th className="py-3.5 px-4 text-right">Umumiy Qiymat</th>
                <th className="py-3.5 px-4">Yaroqlilik Muddati</th>
                <th className="py-3.5 px-4">Holat</th>
                <th className="py-3.5 px-4 text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Mos keladigan tovar partiyalari topilmadi
                  </td>
                </tr>
              ) : (
                filteredBatches.map((batch) => {
                  const isSoldOut = batch.remainingQuantity <= 0;
                  const now = new Date();
                  now.setHours(0, 0, 0, 0);
                  const exp = new Date(batch.expiryDate);
                  exp.setHours(0, 0, 0, 0);
                  const daysToExpiry = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                  const isExpired = !isSoldOut && daysToExpiry < 0;
                  const isExpiringSoon = !isSoldOut && !isExpired && daysToExpiry <= 14;

                  const soldQty = Math.max(0, (batch.quantity || 0) - (batch.remainingQuantity || 0));
                  const totalCost = batch.remainingQuantity * batch.costPrice;

                  return (
                    <tr key={batch.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Batch ID */}
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-md inline-block">
                          {batch.batchNumber}
                        </span>
                        {batch.invoiceNumber && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Nakladnoy: {batch.invoiceNumber}
                          </div>
                        )}
                      </td>

                      {/* Product Name */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 leading-tight">
                          {batch.productName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                          {batch.barcode || batch.productId}
                        </div>
                      </td>

                      {/* Supplier */}
                      <td className="py-3 px-4">
                        <span className="text-xs text-slate-700 font-medium">
                          {batch.supplier || 'Noma’lum'}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          Kirim: {batch.arrivalDate || batch.createdAt?.slice(0, 10)}
                        </div>
                      </td>

                      {/* Quantities */}
                      <td className="py-3 px-4 text-center">
                        <div className="font-bold text-slate-900">
                          {batch.remainingQuantity} dona
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Boshlang‘ich: {batch.quantity} | Sotildi: {soldQty}
                        </div>
                      </td>

                      {/* Unit Cost */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800">
                        {formatMoney(batch.costPrice)}
                      </td>

                      {/* Total Value */}
                      <td className="py-3 px-4 text-right font-black text-slate-900">
                        {formatMoney(totalCost)}
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-bold text-slate-800">
                          {batch.expiryDate}
                        </div>
                        {!isSoldOut && (
                          <div
                            className={`text-[10px] font-bold mt-0.5 ${
                              isExpired
                                ? 'text-red-600'
                                : isExpiringSoon
                                ? 'text-amber-600'
                                : 'text-slate-400'
                            }`}
                          >
                            {isExpired
                              ? `O‘tgan (${Math.abs(daysToExpiry)} kun oldin)`
                              : `${daysToExpiry} kun qoldi`}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {isSoldOut ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            Tugagan
                          </span>
                        ) : isExpired ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">
                            Sroki o‘tgan
                          </span>
                        ) : isExpiringSoon ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            Sroki yaqin
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Faol
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedBatch(batch)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Tafsilot</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. BATCH DETAIL MODAL */}
      {selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden p-6 animate-scale-up space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="font-mono text-xs font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                  {selectedBatch.batchNumber}
                </span>
                <h3 className="font-extrabold text-base text-slate-900 mt-1 font-heading">
                  {selectedBatch.productName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBatch(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Yetkazib beruvchi:</span>
                <span className="font-bold text-slate-900">{selectedBatch.supplier || 'Noma’lum'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Kirim sanasi:</span>
                <span className="font-bold text-slate-900">{selectedBatch.arrivalDate || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Ishlab chiqarilgan sana:</span>
                <span className="font-bold text-slate-900">{selectedBatch.manufactureDate || 'Ko‘rsatilmagan'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Yaroqlilik muddati:</span>
                <span className="font-mono font-bold text-slate-900">{selectedBatch.expiryDate}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Boshlang‘ich miqdor:</span>
                <span className="font-bold text-slate-900">{selectedBatch.quantity} dona</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Qolgan miqdor:</span>
                <span className="font-bold text-emerald-700">{selectedBatch.remainingQuantity} dona</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Birlik tannarxi:</span>
                <span className="font-bold text-slate-900">{formatMoney(selectedBatch.costPrice)}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block mb-0.5">Partiya umumiy tannarxi:</span>
                <span className="font-black text-slate-900">
                  {formatMoney(selectedBatch.remainingQuantity * selectedBatch.costPrice)}
                </span>
              </div>
            </div>

            {selectedBatch.notes && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="text-slate-500 block mb-0.5">Izoh:</span>
                <span className="text-slate-800">{selectedBatch.notes}</span>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedBatch(null)}
                className="px-5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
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
