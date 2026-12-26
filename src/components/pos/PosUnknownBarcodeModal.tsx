import React, { useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Search,
  Plus,
  X,
  Check,
  Package,
} from 'lucide-react';
import { Product } from '../../types';

interface PosUnknownBarcodeModalProps {
  barcode: string;
  catalogProducts: Product[];
  isOpen: boolean;
  onClose: () => void;
  onAddCustomItem: (item: { name: string; price: number; barcode: string }) => void;
  onAttachBarcodeToProduct: (productId: string, barcode: string) => void;
}

export const PosUnknownBarcodeModal: React.FC<PosUnknownBarcodeModalProps> = ({
  barcode,
  catalogProducts,
  isOpen,
  onClose,
  onAddCustomItem,
  onAttachBarcodeToProduct,
}) => {
  const [activeTab, setActiveTab] = useState<'SEARCH' | 'QUICK_ADD'>('SEARCH');
  const [searchName, setSearchName] = useState('');
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState<number | ''>('');

  if (!isOpen) return null;

  const filteredProducts = searchName.trim()
    ? catalogProducts.filter((p) =>
        (p.name_uz || p.name || '').toLowerCase().includes(searchName.toLowerCase().trim())
      ).slice(0, 8)
    : [];

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customPrice || Number(customPrice) <= 0) return;
    onAddCustomItem({
      name: customName.trim(),
      price: Number(customPrice),
      barcode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none font-sans">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Noma’lum Shtrix-kod</h3>
              <p className="text-xs text-amber-400 font-mono font-bold mt-0.5">{barcode}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="p-4 border-b border-slate-800 flex items-center gap-2 bg-slate-900/60">
          <button
            type="button"
            onClick={() => setActiveTab('SEARCH')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'SEARCH'
                ? 'bg-red-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Katalogdan biriktirish</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('QUICK_ADD')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'QUICK_ADD'
                ? 'bg-red-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Tezkor tovar qo‘shish</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {activeTab === 'SEARCH' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Ushbu shtrix-kodni bazadagi mavjud tovarga biriktirish uchun tovar nomini qidiring:
              </p>
              <div className="relative">
                <input
                  type="text"
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                  placeholder="Tovar nomini kiriting (masalan: Coca-Cola, Non, Shokolad)..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-hidden focus:border-red-500"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {filteredProducts.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => {
                      onAttachBarcodeToProduct(p.id, barcode);
                      onClose();
                    }}
                    className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 hover:border-emerald-500/50 flex items-center justify-between cursor-pointer transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-700 flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="truncate">
                        <h4 className="text-xs font-bold text-white truncate">
                          {p.name_uz || p.name}
                        </h4>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {p.price.toLocaleString()} so‘m • {p.unit || 'dona'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white shrink-0"
                    >
                      Biriktirish
                    </button>
                  </div>
                ))}
                {searchName.trim() && filteredProducts.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Bunday nomli tovar topilmadi.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateCustom} className="space-y-3">
              <p className="text-xs text-slate-400">
                Ushbu tovar nomini va narxini kiritib joriy chek savdosiga darhol qo‘shing:
              </p>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-300 mb-1">
                  Tovar Nomi
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Masalan: Maxsus mahsulot / Ichimlik"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-300 mb-1">
                  Sotuv Narxi (so‘m)
                </label>
                <input
                  type="number"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="15000"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500 font-mono"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={!customName.trim() || !customPrice}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white font-bold text-xs transition-all cursor-pointer disabled:opacity-50 mt-2"
              >
                Savatchaga qo‘shish
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
