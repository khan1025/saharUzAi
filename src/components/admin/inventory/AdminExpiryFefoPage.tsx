import React, { useState, useMemo, useEffect } from 'react';
import {
  Clock,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Search,
  Filter,
  Package,
  Layers,
  ArrowRight,
  TrendingDown,
  Percent,
  Calendar,
  ShieldAlert,
  ShieldCheck,
  Tag,
  DollarSign,
  ChevronRight,
  RefreshCw,
  X,
  Check,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/database';
import { inventoryService } from '../../../services/inventoryManagementService';
import { ProductBatch, Product } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { haptic } from '../../../utils/haptic';

interface AdminExpiryFefoPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

type ExpiryCategoryFilter = 'ALL' | 'EXPIRED' | 'CRITICAL_1_7' | 'WARNING_8_15' | 'NOTICE_16_30' | 'HEALTHY_30_PLUS';

export const AdminExpiryFefoPage: React.FC<AdminExpiryFefoPageProps> = ({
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
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<ExpiryCategoryFilter>('ALL');
  const [selectedBatchForAction, setSelectedBatchForAction] = useState<ProductBatch | null>(null);

  // Load batches from database (branch-scoped)
  useEffect(() => {
    try {
      const all = db
        .getProductBatches(undefined, effectiveBranchId === 'ALL' ? undefined : effectiveBranchId)
        .filter((b) => b.remainingQuantity > 0);
      setBatches(all);
    } catch {
      // ignore
    }
  }, [effectiveBranchId]);

  // Compute days left and tier for each batch
  const evaluatedBatches = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    return batches
      .map((batch) => {
        const exp = new Date(batch.expiryDate);
        exp.setHours(0, 0, 0, 0);
        const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

        let category: 'EXPIRED' | 'CRITICAL_1_7' | 'WARNING_8_15' | 'NOTICE_16_30' | 'HEALTHY_30_PLUS';

        if (daysLeft < 0) {
          category = 'EXPIRED';
        } else if (daysLeft <= 7) {
          category = 'CRITICAL_1_7';
        } else if (daysLeft <= 15) {
          category = 'WARNING_8_15';
        } else if (daysLeft <= 30) {
          category = 'NOTICE_16_30';
        } else {
          category = 'HEALTHY_30_PLUS';
        }

        const totalCost = batch.remainingQuantity * batch.costPrice;

        return {
          ...batch,
          daysLeft,
          category,
          totalCost,
        };
      })
      // Strictly sort by FEFO: First Expired First Out (earliest expiry first)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [batches]);

  // Aggregate Statistics
  const stats = useMemo(() => {
    let expiredCount = 0;
    let expiredCost = 0;
    let criticalCount = 0;
    let criticalCost = 0;
    let warningCount = 0;
    let warningCost = 0;
    let noticeCount = 0;
    let noticeCost = 0;
    let healthyCount = 0;
    let healthyCost = 0;

    evaluatedBatches.forEach((b) => {
      if (b.category === 'EXPIRED') {
        expiredCount++;
        expiredCost += b.totalCost;
      } else if (b.category === 'CRITICAL_1_7') {
        criticalCount++;
        criticalCost += b.totalCost;
      } else if (b.category === 'WARNING_8_15') {
        warningCount++;
        warningCost += b.totalCost;
      } else if (b.category === 'NOTICE_16_30') {
        noticeCount++;
        noticeCost += b.totalCost;
      } else {
        healthyCount++;
        healthyCost += b.totalCost;
      }
    });

    const atRiskCost = expiredCost + criticalCost;

    return {
      total: evaluatedBatches.length,
      expiredCount,
      expiredCost,
      criticalCount,
      criticalCost,
      warningCount,
      warningCost,
      noticeCount,
      noticeCost,
      healthyCount,
      healthyCost,
      atRiskCost,
    };
  }, [evaluatedBatches]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedBatches.filter((b) => {
      const matchSearch =
        !q ||
        b.productName.toLowerCase().includes(q) ||
        b.batchNumber.toLowerCase().includes(q) ||
        (b.barcode && b.barcode.toLowerCase().includes(q));

      if (!matchSearch) return false;

      if (selectedFilter !== 'ALL') {
        if (b.category !== selectedFilter) return false;
      }

      return true;
    });
  }, [evaluatedBatches, search, selectedFilter]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* 1. Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-md">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">
                  Yaroqlilik Muddati Nazorati (FEFO Engine)
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  First Expired, First Out
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Muddati yaqinlashayotgan tovarlarni avtomatik tartiblash, sotuvga birinchi chiqarish va zararni kamaytirish
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateModule?.('stock_out')}
              className="flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Sroki o‘tganlarni hisobdan chiqarish</span>
            </button>
          </div>
        </div>

        {/* 2. 5 Automatic Categorization KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6">
          {/* Expired */}
          <div
            onClick={() => setSelectedFilter('EXPIRED')}
            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
              selectedFilter === 'EXPIRED'
                ? 'bg-rose-50/80 border-rose-300 ring-2 ring-rose-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-rose-700">
              <span className="text-[11px] font-bold">☠️ Muddati O‘tgan</span>
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
            </div>
            <div className="text-xl font-black text-rose-700 mt-1">{stats.expiredCount} ta</div>
            <div className="text-[10px] text-rose-600 font-bold mt-0.5">
              -{formatMoney(stats.expiredCost)}
            </div>
          </div>

          {/* 1-7 days */}
          <div
            onClick={() => setSelectedFilter('CRITICAL_1_7')}
            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
              selectedFilter === 'CRITICAL_1_7'
                ? 'bg-orange-50/80 border-orange-300 ring-2 ring-orange-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-orange-700">
              <span className="text-[11px] font-bold">🚨 1–7 kun qolgan</span>
            </div>
            <div className="text-xl font-black text-orange-700 mt-1">{stats.criticalCount} ta</div>
            <div className="text-[10px] text-orange-600 font-bold mt-0.5">
              {formatMoney(stats.criticalCost)}
            </div>
          </div>

          {/* 8-15 days */}
          <div
            onClick={() => setSelectedFilter('WARNING_8_15')}
            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
              selectedFilter === 'WARNING_8_15'
                ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-amber-700">
              <span className="text-[11px] font-bold">🟠 8–15 kun qolgan</span>
            </div>
            <div className="text-xl font-black text-amber-700 mt-1">{stats.warningCount} ta</div>
            <div className="text-[10px] text-amber-600 font-bold mt-0.5">
              {formatMoney(stats.warningCost)}
            </div>
          </div>

          {/* 16-30 days */}
          <div
            onClick={() => setSelectedFilter('NOTICE_16_30')}
            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
              selectedFilter === 'NOTICE_16_30'
                ? 'bg-yellow-50/80 border-yellow-300 ring-2 ring-yellow-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-yellow-800">
              <span className="text-[11px] font-bold">🟡 16–30 kun qolgan</span>
            </div>
            <div className="text-xl font-black text-yellow-800 mt-1">{stats.noticeCount} ta</div>
            <div className="text-[10px] text-yellow-700 font-bold mt-0.5">
              {formatMoney(stats.noticeCost)}
            </div>
          </div>

          {/* 30+ days */}
          <div
            onClick={() => setSelectedFilter('HEALTHY_30_PLUS')}
            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
              selectedFilter === 'HEALTHY_30_PLUS'
                ? 'bg-emerald-50/80 border-emerald-300 ring-2 ring-emerald-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-[11px] font-bold">✅ &gt; 30 kun (Yaxshi)</span>
            </div>
            <div className="text-xl font-black text-emerald-700 mt-1">{stats.healthyCount} ta</div>
            <div className="text-[10px] text-emerald-600 font-bold mt-0.5">
              {formatMoney(stats.healthyCost)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Search and Category Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Mahsulot nomi yoki partiya raqami..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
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

          <button
            type="button"
            onClick={() => setSelectedFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setSelectedFilter('EXPIRED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedFilter === 'EXPIRED'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
            }`}
          >
            Muddati o‘tgan ({stats.expiredCount})
          </button>
          <button
            type="button"
            onClick={() => setSelectedFilter('CRITICAL_1_7')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedFilter === 'CRITICAL_1_7'
                ? 'bg-orange-600 text-white'
                : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200'
            }`}
          >
            1–7 kun ({stats.criticalCount})
          </button>
          <button
            type="button"
            onClick={() => setSelectedFilter('WARNING_8_15')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedFilter === 'WARNING_8_15'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            8–15 kun ({stats.warningCount})
          </button>
        </div>
      </div>

      {/* 4. FEFO Products Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">FEFO Navbati & Mahsulot</th>
                <th className="py-3.5 px-4">Partiya Raqami</th>
                <th className="py-3.5 px-4">Yaroqlilik Muddati</th>
                <th className="py-3.5 px-4 text-center">Qolgan Kunlar</th>
                <th className="py-3.5 px-4 text-center">Mavjud Miqdor</th>
                <th className="py-3.5 px-4 text-right">Birlik Tannarx</th>
                <th className="py-3.5 px-4 text-right">Umumiy Qiymat</th>
                <th className="py-3.5 px-4">Yaroqlilik Holati</th>
                <th className="py-3.5 px-4 text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Mos keladigan mahsulotlar topilmadi
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const isExpired = row.category === 'EXPIRED';
                  const isCritical = row.category === 'CRITICAL_1_7';
                  const isWarning = row.category === 'WARNING_8_15';
                  const isNotice = row.category === 'NOTICE_16_30';

                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isExpired ? 'bg-rose-50/30' : ''
                      }`}
                    >
                      {/* Priority rank and product name */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                              isExpired
                                ? 'bg-rose-600 text-white'
                                : isCritical
                                ? 'bg-orange-500 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-slate-900 leading-tight">
                              {row.productName}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                              {row.barcode || row.productId}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Batch Number */}
                      <td className="py-3 px-4 font-mono text-xs font-bold text-slate-700">
                        {row.batchNumber}
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-4 font-mono font-bold text-xs text-slate-900">
                        {row.expiryDate}
                      </td>

                      {/* Days Left */}
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`font-mono text-xs font-black px-2 py-0.5 rounded-lg inline-block ${
                            isExpired
                              ? 'bg-rose-100 text-rose-800'
                              : isCritical
                              ? 'bg-orange-100 text-orange-800'
                              : isWarning
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {row.daysLeft < 0
                            ? `-${Math.abs(row.daysLeft)} kun`
                            : `${row.daysLeft} kun`}
                        </span>
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-4 text-center font-bold text-slate-900">
                        {row.remainingQuantity} dona
                      </td>

                      {/* Cost Price */}
                      <td className="py-3 px-4 text-right font-medium text-slate-700">
                        {formatMoney(row.costPrice)}
                      </td>

                      {/* Total Cost */}
                      <td className="py-3 px-4 text-right font-black text-slate-900">
                        {formatMoney(row.totalCost)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {isExpired ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white uppercase tracking-wider">
                            ☠️ Bloklangan
                          </span>
                        ) : isCritical ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-orange-100 text-orange-800 border border-orange-200">
                            🚨 1-navbatda sotish
                          </span>
                        ) : isWarning ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            Aksiyaga tavsiya
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Muddati yaxshi
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        {isExpired ? (
                          <button
                            type="button"
                            onClick={() => onNavigateModule?.('stock_out')}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                          >
                            Spisaniye
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              showToast(`«${row.productName}» FEFO birinchi navbatga belgilandi`, 'info');
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                          >
                            FEFO Navbati
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
