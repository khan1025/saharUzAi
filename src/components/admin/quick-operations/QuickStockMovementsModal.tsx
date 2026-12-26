import React, { useState, useMemo } from 'react';
import {
  X,
  History,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  RefreshCw,
  Search,
  Filter,
  Package,
} from 'lucide-react';
import { db } from '../../../services/database';
import { StockMovement } from '../../../types';

interface QuickStockMovementsModalProps {
  onClose: () => void;
}

export const QuickStockMovementsModal: React.FC<QuickStockMovementsModalProps> = ({
  onClose,
}) => {
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const movements = useMemo(() => db.getStockMovements(), []);

  const filtered = useMemo(() => {
    return movements.filter((m) => {
      if (filterType !== 'ALL' && m.type !== filterType) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const pName = (m.product_name || (m as any).productName || '').toLowerCase();
        const ref = (m.reference_id || '').toLowerCase();
        return pName.includes(q) || ref.includes(q);
      }
      return true;
    });
  }, [movements, filterType, searchQuery]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-linear-to-r from-purple-600 to-indigo-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <History className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base leading-tight">
                Ombor harakati
              </h2>
              <p className="text-[11px] text-purple-100 font-medium">
                Kirim, chiqim, savdo va qaytarishlar jurnali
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

        {/* Filters */}
        <div className="p-3 bg-slate-50 dark:bg-stone-800/50 border-b border-slate-100 dark:border-stone-800 flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'ALL', label: 'Barchasi' },
            { id: 'PURCHASE_IN', label: 'Kirimlar' },
            { id: 'SALE_OUT', label: 'Savdo chiqimi' },
            { id: 'RETURN_IN', label: 'Qaytarish' },
            { id: 'ADJUSTMENT', label: 'Tuzatish' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterType(f.id)}
              className={`py-1.5 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                filterType === f.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-white dark:bg-stone-800 text-slate-700 dark:text-stone-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="p-3 border-b border-slate-100 dark:border-stone-800">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Mahsulot nomi yoki hujjat raqami bo‘yicha qidiring..."
            className="w-full px-3.5 py-2 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500 text-slate-900 dark:text-stone-100"
          />
        </div>

        {/* Movement Rows */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-stone-400">
              Ombor harakatlari topilmadi.
            </div>
          ) : (
            filtered.map((m) => {
              const isPositive = m.type === 'PURCHASE_IN' || m.type === 'RETURN_IN';
              return (
                <div
                  key={m.id}
                  className="p-3 bg-white dark:bg-stone-900 rounded-2xl border border-slate-200 dark:border-stone-800 shadow-2xs flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPositive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isPositive ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-stone-100 truncate">
                        {m.product_name || (m as any).productName || 'Mahsulot'}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-2">
                        <span>
                          {m.type === 'PURCHASE_IN'
                            ? 'Tovar qabuli'
                            : m.type === 'SALE_OUT'
                            ? 'Sotuv'
                            : m.type === 'RETURN_IN'
                            ? 'Mijoz qaytarishi'
                            : m.type}
                        </span>
                        <span>&bull;</span>
                        <span>{m.date || m.created_at?.slice(0, 10) || 'Bugun'}</span>
                        {m.created_by && (
                          <>
                            <span>&bull;</span>
                            <span>{m.created_by}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`font-black text-sm ${
                        isPositive ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {isPositive ? '+' : '-'}{Math.abs(m.quantity)}
                    </span>
                    <div className="text-[10px] text-slate-500">
                      Qoldiq: {m.balance_after ?? '—'}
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
