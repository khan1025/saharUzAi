import React, { useState, useMemo } from 'react';
import {
  X,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Layers,
  Filter,
  Package,
  ShieldAlert,
} from 'lucide-react';
import { db } from '../../../services/database';
import { ProductBatch, Product } from '../../../types';

interface QuickExpiryControlModalProps {
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const QuickExpiryControlModal: React.FC<QuickExpiryControlModalProps> = ({
  onClose,
  showToast,
}) => {
  const [activeFilter, setActiveFilter] = useState<'EXPIRING_SOON' | 'EXPIRED' | 'ALL'>('EXPIRING_SOON');
  const [searchQuery, setSearchQuery] = useState('');

  const batches = useMemo(() => db.getProductBatches(), []);
  const products = useMemo(() => db.getProducts(), []);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const now = new Date();
  const next30Days = new Date(Date.now() + 30 * 86400000);
  const next90Days = new Date(Date.now() + 90 * 86400000);

  const categorizedBatches = useMemo(() => {
    return batches.map((b) => {
      let status: 'EXPIRED' | 'CRITICAL' | 'EXPIRING_SOON' | 'HEALTHY' = 'HEALTHY';
      let daysRemaining = 9999;

      if (b.expiryDate) {
        const exp = new Date(b.expiryDate);
        const diffMs = exp.getTime() - now.getTime();
        daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        if (daysRemaining < 0) {
          status = 'EXPIRED';
        } else if (daysRemaining <= 15) {
          status = 'CRITICAL';
        } else if (daysRemaining <= 60) {
          status = 'EXPIRING_SOON';
        } else {
          status = 'HEALTHY';
        }
      }

      const prod = productMap.get(b.productId);

      return {
        ...b,
        status,
        daysRemaining,
        product: prod,
      };
    });
  }, [batches, productMap, now]);

  const filtered = useMemo(() => {
    return categorizedBatches.filter((b) => {
      if (activeFilter === 'EXPIRED' && b.status !== 'EXPIRED') return false;
      if (activeFilter === 'EXPIRING_SOON' && b.status !== 'EXPIRING_SOON' && b.status !== 'CRITICAL') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const pName = (b.productName || b.product?.name_uz || '').toLowerCase();
        const bNum = (b.batchNumber || '').toLowerCase();
        const sup = (b.supplier || '').toLowerCase();
        return pName.includes(q) || bNum.includes(q) || sup.includes(q);
      }
      return true;
    });
  }, [categorizedBatches, activeFilter, searchQuery]);

  const counts = useMemo(() => {
    const expiredCount = categorizedBatches.filter((b) => b.status === 'EXPIRED').length;
    const expiringCount = categorizedBatches.filter((b) => b.status === 'CRITICAL' || b.status === 'EXPIRING_SOON').length;
    return { expiredCount, expiringCount, total: categorizedBatches.length };
  }, [categorizedBatches]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-linear-to-r from-amber-500 to-orange-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Clock className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base leading-tight">
                Yaroqlilik muddatini nazorat qilish
              </h2>
              <p className="text-[11px] text-amber-100 font-medium">
                Muddati yaqinlashayotgan va o‘tgan partiyalar monitoringi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="p-3 bg-slate-50 dark:bg-stone-800/50 border-b border-slate-100 dark:border-stone-800 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveFilter('EXPIRING_SOON')}
            className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeFilter === 'EXPIRING_SOON'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'bg-white dark:bg-stone-800 text-slate-700 dark:text-stone-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Muddati yaqin ({counts.expiringCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('EXPIRED')}
            className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeFilter === 'EXPIRED'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-800 text-slate-700 dark:text-stone-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Muddati o‘tgan ({counts.expiredCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('ALL')}
            className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeFilter === 'ALL'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white dark:bg-stone-800 text-slate-700 dark:text-stone-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Barcha partiyalar ({counts.total})</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="p-3 border-b border-slate-100 dark:border-stone-800">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Mahsulot nomi yoki partiya raqami bo‘yicha qidiring..."
            className="w-full px-3.5 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-stone-100"
          />
        </div>

        {/* Batches List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-stone-400">
              Bu toifada hech qanday partiya topilmadi.
            </div>
          ) : (
            filtered.map((b) => {
              const isExpired = b.status === 'EXPIRED';
              const isCritical = b.status === 'CRITICAL';
              return (
                <div
                  key={b.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                    isExpired
                      ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900'
                      : isCritical
                      ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
                      : 'bg-white dark:bg-stone-900 border-slate-200 dark:border-stone-800'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-heading font-black text-slate-900 dark:text-stone-100 truncate">
                        {b.productName || b.product?.name_uz || 'Mahsulot'}
                      </span>
                      {isExpired ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-black text-[10px]">
                          Muddati o‘tgan
                        </span>
                      ) : isCritical ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-black text-[10px]">
                          {b.daysRemaining} kun qoldi
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          Yaroqli ({b.daysRemaining} kun)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5 flex flex-wrap gap-2">
                      <span>Partiya: #{b.batchNumber}</span>
                      <span>&bull;</span>
                      <span>Tugash: {b.expiryDate || '—'}</span>
                      {b.supplier && (
                        <>
                          <span>&bull;</span>
                          <span>Ta’minotchi: {b.supplier}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-black text-slate-900 dark:text-stone-100">
                      {b.remainingQuantity ?? b.quantity} {b.product?.unit || 'dona'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Tannarx: {(b.costPrice || 0).toLocaleString()} so‘m
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
