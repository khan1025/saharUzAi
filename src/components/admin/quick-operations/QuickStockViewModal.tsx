import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  Package,
  Layers,
  Calendar,
  AlertTriangle,
  ChevronRight,
  TrendingDown,
  Building2,
  Tag,
  DollarSign,
} from 'lucide-react';
import { db } from '../../../services/database';
import { Product, ProductBatch } from '../../../types';

interface QuickStockViewModalProps {
  onClose: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const QuickStockViewModal: React.FC<QuickStockViewModalProps> = ({
  onClose,
  onSelectProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const products = useMemo(() => db.getProducts().filter((p) => !p.is_deleted && p.status !== 'archived'), []);
  const batches = useMemo(() => db.getProductBatches(), []);

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return products.slice(0, 30);
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p) => {
      const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
      const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
      const bc = (p.barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const brand = (p.brand || '').toLowerCase();
      return nameUz.includes(q) || nameRu.includes(q) || bc.includes(q) || sku.includes(q) || brand.includes(q);
    });
  }, [products, searchQuery]);

  const selectedProduct = useMemo(() => {
    if (!selectedProductId) return null;
    return products.find((p) => p.id === selectedProductId) || null;
  }, [products, selectedProductId]);

  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return batches.filter((b) => b.productId === selectedProductId);
  }, [batches, selectedProductId]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-linear-to-r from-blue-600 to-indigo-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Package className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base leading-tight">
                Ombor qoldig‘ini ko‘rish
              </h2>
              <p className="text-[11px] text-blue-100 font-medium">
                Mavjud miqdor, partiyalar va zaxira ma’lumotlari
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

        {/* Search Bar */}
        <div className="p-3.5 border-b border-slate-100 dark:border-stone-800 bg-slate-50/50 dark:bg-stone-800/50">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Mahsulot nomi, shtrix-kod yoki SKU bo‘yicha qidiring..."
              className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-700 rounded-2xl text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-stone-100"
            />
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {selectedProduct ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setSelectedProductId(null)}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
              >
                <span>← Barcha natijalarga qaytish</span>
              </button>

              <div className="p-4 bg-slate-50 dark:bg-stone-800/60 rounded-2xl border border-slate-200/80 dark:border-stone-700 flex flex-col sm:flex-row gap-4 items-start">
                <img
                  src={selectedProduct.image}
                  alt=""
                  className="w-20 h-20 rounded-2xl object-contain bg-white dark:bg-stone-900 p-1 border border-slate-200 dark:border-stone-700 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-stone-100">
                    {selectedProduct.name_uz || selectedProduct.nameUz}
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-500 dark:text-stone-400">
                    {selectedProduct.brand && (
                      <span className="font-semibold text-slate-700 dark:text-stone-300">
                        Brend: {selectedProduct.brand}
                      </span>
                    )}
                    <span>&bull;</span>
                    <span className="font-mono">Shtrix-kod: {selectedProduct.barcode || '—'}</span>
                    <span>&bull;</span>
                    <span className="font-mono">SKU: {selectedProduct.sku || '—'}</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
                    <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                      <div className="text-[10px] text-slate-500 dark:text-stone-400 font-bold uppercase">Mavjud qoldiq</div>
                      <div className="text-base font-black text-blue-600 dark:text-blue-400">
                        {selectedProduct.stock_quantity ?? selectedProduct.stockQuantity ?? 0} {selectedProduct.unit}
                      </div>
                    </div>
                    <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                      <div className="text-[10px] text-slate-500 dark:text-stone-400 font-bold uppercase">Sotuv narxi</div>
                      <div className="text-base font-black text-slate-900 dark:text-stone-100">
                        {(selectedProduct.price || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                    <div className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-700">
                      <div className="text-[10px] text-slate-500 dark:text-stone-400 font-bold uppercase">Tannarx</div>
                      <div className="text-base font-black text-slate-600 dark:text-stone-300">
                        {(selectedProduct.cost_price || selectedProduct.costPrice || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Batches breakdown */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-stone-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-600" />
                    <span>Ombordagi partiyalar ({productBatches.length})</span>
                  </h3>
                </div>

                {productBatches.length === 0 ? (
                  <div className="p-4 bg-slate-50 dark:bg-stone-800 rounded-xl text-center text-xs text-slate-500 dark:text-stone-400">
                    Aktiv partiyalar topilmadi (umumiy qoldiq asosiy zaxirada).
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {productBatches.map((b) => {
                      const isExpired = b.expiryDate && new Date(b.expiryDate) < new Date();
                      return (
                        <div
                          key={b.id}
                          className="p-3 bg-white dark:bg-stone-900 rounded-xl border border-slate-200 dark:border-stone-800 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-stone-100 flex items-center gap-2">
                              <span>Partiya #{b.batchNumber}</span>
                              {isExpired ? (
                                <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-black">
                                  Muddati o‘tgan
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                  Faol
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5 flex gap-2">
                              <span>Kirim: {b.arrivalDate || '—'}</span>
                              <span>&bull;</span>
                              <span>Muddati: {b.expiryDate || 'Cheksiz'}</span>
                              {b.supplier && (
                                <>
                                  <span>&bull;</span>
                                  <span>Yetkazuvchi: {b.supplier}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="font-black text-slate-900 dark:text-stone-100">
                              {b.remainingQuantity ?? b.quantity} {selectedProduct.unit}
                            </span>
                            <div className="text-[10px] text-slate-500">
                              Tannarx: {(b.costPrice || 0).toLocaleString()} so‘m
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-stone-400">
                  Mos mahsulot topilmadi
                </div>
              ) : (
                filteredProducts.map((p) => {
                  const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedProductId(p.id);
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
                          <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-stone-100 truncate group-hover:text-blue-600 transition-colors">
                            {p.name_uz || p.nameUz}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2">
                            <span>{p.barcode || p.sku}</span>
                            {p.brand && <span>&bull; {p.brand}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-lg text-xs font-black ${
                              stock <= 0
                                ? 'bg-rose-100 text-rose-700'
                                : stock <= 10
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {stock} {p.unit}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {(p.price || 0).toLocaleString()} so‘m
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
