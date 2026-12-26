import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  DollarSign,
  Tag,
  Check,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  Percent,
} from 'lucide-react';
import { db } from '../../../services/database';
import { Product } from '../../../types';

interface QuickPriceManagementModalProps {
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const QuickPriceManagementModal: React.FC<QuickPriceManagementModalProps> = ({
  onClose,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingPrices, setEditingPrices] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const products = useMemo(() => db.getProducts().filter((p) => !p.is_deleted && p.status !== 'archived'), []);

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return products.slice(0, 30);
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p) => {
      const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
      const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
      const bc = (p.barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      return nameUz.includes(q) || nameRu.includes(q) || bc.includes(q) || sku.includes(q);
    });
  }, [products, searchQuery]);

  const handlePriceChange = (productId: string, val: string) => {
    const num = parseInt(val.replace(/\D/g, ''), 10) || 0;
    setEditingPrices((prev) => ({ ...prev, [productId]: num }));
  };

  const handleSavePrice = async (product: Product) => {
    const newPrice = editingPrices[product.id];
    if (newPrice === undefined || newPrice <= 0) {
      showToast('Iltimos, to‘g‘ri narx kiriting', 'warning');
      return;
    }

    setSavingId(product.id);
    try {
      const cost = product.cost_price ?? product.costPrice ?? 0;
      db.updateProduct(product.id, {
        price: newPrice,
        old_price: product.price,
      });

      // Also record price audit log
      db.insertAuditLog({
        action: 'PRICE_UPDATE',
        target_entity: 'product',
        admin_name: 'Admin',
        details: `${product.name_uz || product.nameUz}: ${product.price?.toLocaleString()} -> ${newPrice.toLocaleString()} so‘m (Tannarx: ${cost.toLocaleString()})`,
      });

      // Clear edit state for this product
      setEditingPrices((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });

      showToast(`"${product.name_uz || product.nameUz}" narxi yangilandi!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Narxni saqlashda xatolik', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-linear-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base leading-tight">
                Narxlarni boshqarish
              </h2>
              <p className="text-[11px] text-emerald-100 font-medium">
                Sotuv narxi, tannarx va marjani tezkor o‘zgartirish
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

        {/* Search */}
        <div className="p-3.5 border-b border-slate-100 dark:border-stone-800 bg-slate-50/50 dark:bg-stone-800/50">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Mahsulot nomi yoki shtrix-kod bo‘yicha qidiring..."
              className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-700 rounded-2xl text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-stone-100"
            />
          </div>
        </div>

        {/* Product List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {filteredProducts.map((p) => {
            const cost = p.cost_price ?? p.costPrice ?? 0;
            const currentSale = p.price ?? 0;
            const entered = editingPrices[p.id] !== undefined ? editingPrices[p.id] : currentSale;
            const hasChanged = editingPrices[p.id] !== undefined && editingPrices[p.id] !== currentSale;

            const profit = entered - cost;
            const marginPercent = cost > 0 ? Math.round(((entered - cost) / cost) * 100) : 0;

            return (
              <div
                key={p.id}
                className="p-3 bg-white dark:bg-stone-900 rounded-2xl border border-slate-200 dark:border-stone-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <img
                    src={p.image}
                    alt=""
                    className="w-12 h-12 rounded-xl object-contain bg-slate-50 dark:bg-stone-800 p-0.5 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-stone-100 truncate">
                      {p.name_uz || p.nameUz}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex gap-2">
                      <span>Shtrix-kod: {p.barcode || '—'}</span>
                      <span>&bull;</span>
                      <span className="text-slate-600 dark:text-stone-300 font-semibold">
                        Tannarx: {cost.toLocaleString()} so‘m
                      </span>
                    </div>
                  </div>
                </div>

                {/* Price input & action */}
                <div className="flex items-center gap-2.5 shrink-0 justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0">
                  <div className="text-right">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={entered > 0 ? entered.toLocaleString() : ''}
                        onChange={(e) => handlePriceChange(p.id, e.target.value)}
                        placeholder="Narx"
                        className="w-28 text-right font-black text-sm p-1.5 bg-slate-50 dark:bg-stone-800 border border-slate-200 dark:border-stone-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-stone-100"
                      />
                      <span className="text-xs font-bold text-slate-400">so‘m</span>
                    </div>
                    <div className="text-[10px] mt-0.5 flex items-center justify-end gap-1 font-bold">
                      <span className={profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                        Foyda: {profit >= 0 ? '+' : ''}{profit.toLocaleString()}
                      </span>
                      <span className={marginPercent >= 15 ? 'text-emerald-500' : 'text-amber-500'}>
                        ({marginPercent}%)
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!hasChanged || savingId === p.id}
                    onClick={() => handleSavePrice(p)}
                    className={`py-2 px-3.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all cursor-pointer ${
                      hasChanged
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/30'
                        : 'bg-slate-100 dark:bg-stone-800 text-slate-400 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingId === p.id ? 'Saqlanmoqda...' : 'Tasdiqlash'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
