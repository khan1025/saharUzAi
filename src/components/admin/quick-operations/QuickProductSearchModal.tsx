import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  Package,
  Barcode,
  Layers,
  ChevronRight,
  ExternalLink,
  DollarSign,
  Tag,
  Eye,
} from 'lucide-react';
import { db } from '../../../services/database';
import { Product } from '../../../types';

interface QuickProductSearchModalProps {
  onClose: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const QuickProductSearchModal: React.FC<QuickProductSearchModalProps> = ({
  onClose,
  onSelectProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const products = useMemo(() => db.getProducts().filter((p) => !p.is_deleted && p.status !== 'archived'), []);

  const results = useMemo(() => {
    if (!searchQuery.trim()) return products.slice(0, 20);
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p) => {
      const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
      const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
      const bc = (p.barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const brand = (p.brand || '').toLowerCase();
      return nameUz.includes(q) || nameRu.includes(q) || bc.includes(q) || sku.includes(q) || brand.includes(q);
    }).slice(0, 30);
  }, [products, searchQuery]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-linear-to-r from-red-600 via-rose-600 to-amber-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Search className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base leading-tight">
                Tezkor mahsulot qidirish
              </h2>
              <p className="text-[11px] text-red-100 font-medium">
                Nom, shtrix-kod yoki SKU bo‘yicha to‘liq ma’lumot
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

        {/* Input */}
        <div className="p-3.5 border-b border-slate-100 dark:border-stone-800 bg-slate-50/50 dark:bg-stone-800/50">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Qidirish: Mahsulot nomi, shtrix-kod yoki SKU..."
              className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-700 rounded-2xl text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-red-500 text-slate-900 dark:text-stone-100"
            />
          </div>
        </div>

        {/* Result list */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {selectedProduct ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
              >
                <span>← Ro‘yxatga qaytish</span>
              </button>

              <div className="p-4 bg-slate-50 dark:bg-stone-800 rounded-2xl border border-slate-200 dark:border-stone-700 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={selectedProduct.image}
                    alt=""
                    className="w-16 h-16 rounded-2xl object-contain bg-white dark:bg-stone-900 p-1 border border-slate-200 dark:border-stone-700 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="font-heading font-black text-sm text-slate-900 dark:text-stone-100">
                      {selectedProduct.name_uz || selectedProduct.nameUz}
                    </h3>
                    {selectedProduct.brand && (
                      <div className="text-xs text-slate-500 font-medium mt-0.5">
                        Brend: {selectedProduct.brand}
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Shtrix-kod: {selectedProduct.barcode || '—'} | SKU: {selectedProduct.sku || '—'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Sotuv narxi</div>
                    <div className="text-sm font-black text-slate-900 dark:text-stone-100">
                      {(selectedProduct.price || 0).toLocaleString()} so‘m
                    </div>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Kirim tannarxi</div>
                    <div className="text-sm font-black text-slate-600 dark:text-stone-300">
                      {(selectedProduct.cost_price || selectedProduct.costPrice || 0).toLocaleString()} so‘m
                    </div>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Ombor qoldig‘i</div>
                    <div className="text-sm font-black text-blue-600 dark:text-blue-400">
                      {selectedProduct.stock_quantity ?? selectedProduct.stockQuantity ?? 0} {selectedProduct.unit}
                    </div>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">O‘lchov birligi</div>
                    <div className="text-sm font-black text-slate-700 dark:text-stone-300">
                      {selectedProduct.unit} {selectedProduct.weight_volume ? `(${selectedProduct.weight_volume})` : ''}
                    </div>
                  </div>
                </div>

                {selectedProduct.ingredients && (
                  <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700 text-xs">
                    <span className="font-bold text-slate-700 dark:text-stone-300">Tarkibi: </span>
                    <span className="text-slate-500">{selectedProduct.ingredients}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {results.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Mos mahsulot topilmadi
                </div>
              ) : (
                results.map((p) => {
                  const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedProduct(p);
                        if (onSelectProduct) onSelectProduct(p);
                      }}
                      className="w-full p-2.5 bg-white dark:bg-stone-900 hover:bg-slate-50 dark:hover:bg-stone-800 rounded-2xl border border-slate-200/80 dark:border-stone-800 flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.image}
                          alt=""
                          className="w-10 h-10 rounded-xl object-contain bg-slate-50 dark:bg-stone-800 p-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-stone-100 truncate group-hover:text-red-600 transition-colors">
                            {p.name_uz || p.nameUz}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {p.barcode || p.sku}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <span className="font-black text-xs text-slate-900 dark:text-stone-100">
                            {(p.price || 0).toLocaleString()} so‘m
                          </span>
                          <div className="text-[10px] text-slate-500">
                            Qoldiq: {stock} {p.unit}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
