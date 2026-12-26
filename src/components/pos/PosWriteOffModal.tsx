import React, { useState, useEffect } from 'react';
import {
  Trash2,
  Search,
  Barcode,
  AlertTriangle,
  CheckCircle2,
  X,
  Package,
  CalendarX,
  FileText,
  DollarSign,
} from 'lucide-react';
import { Product } from '../../types';
import { posAudio } from './posAudio';
import { authService, safeParseJson } from '../../services/authService';

interface PosWriteOffModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  cashierName: string;
  branch: string;
  branchId?: string;
  posSessionToken?: string;
  onWriteOffSuccess?: (productId: string, writtenOffQty: number) => void;
}

export const PosWriteOffModal: React.FC<PosWriteOffModalProps> = ({
  isOpen,
  onClose,
  products,
  cashierName,
  branch,
  branchId,
  posSessionToken,
  onWriteOffSuccess,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState<string>('1');
  const [reason, setReason] = useState<string>('EXPIRED');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setSelectedProduct(null);
      setQuantity('1');
      setReason('EXPIRED');
      setNotes('');
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Filter products by search query
  const filteredProducts = searchQuery.trim()
    ? products
        .filter((p) => {
          const q = searchQuery.toLowerCase();
          const nameMatch = (p.name_uz || p.name || '').toLowerCase().includes(q);
          const barMatch = (p.barcode || '').includes(q);
          const skuMatch = (p.sku || '').toLowerCase().includes(q);
          return nameMatch || barMatch || skuMatch;
        })
        .slice(0, 8)
    : [];

  const handleSelectProduct = (prod: Product) => {
    setSelectedProduct(prod);
    setSearchQuery('');
    setErrorMsg('');
    setSuccessMsg('');
    posAudio.playScanBeep();
  };

  const handleBarcodeLookup = (code: string) => {
    const exact = products.find((p) => p.barcode === code.trim());
    if (exact) {
      handleSelectProduct(exact);
    }
  };

  const currentStock = selectedProduct
    ? (selectedProduct.available_quantity ?? selectedProduct.stock_quantity ?? selectedProduct.stockQuantity ?? 0)
    : 0;
  const isKg = selectedProduct?.unit === 'kg' || (selectedProduct as any)?.is_weighted;
  const numQty = Number(quantity) || 0;
  const unitCost = selectedProduct?.cost_price || selectedProduct?.price || 0;
  const totalLoss = Math.round(numQty * unitCost);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      setErrorMsg('Hisobdan chiqarish uchun mahsulotni tanlang');
      return;
    }
    if (numQty <= 0) {
      setErrorMsg('Miqdor noldan katta bo‘lishi shart');
      return;
    }
    if (numQty > currentStock) {
      setErrorMsg(`Omborda faqat ${currentStock} ${selectedProduct.unit || 'dona'} mavjud`);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const headers: Record<string, string> = {
        ...authService.getPosAuthHeaders(),
        ...(posSessionToken ? { 'X-Pos-Session-Token': posSessionToken } : {}),
      };
      const res = await fetch('/api/pos/write-offs', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          productId: selectedProduct.id,
          quantity: numQty,
          reason,
          notes: notes.trim(),
          writtenOffBy: cashierName,
          branch,
          branch_id: branchId || undefined,
        }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        setErrorMsg(data?.error || 'Hisobdan chiqarishda xatolik yuz berdi');
        return;
      }

      posAudio.playPaymentSuccess();
      setSuccessMsg(`Mahsulot (${numQty} ${selectedProduct.unit || 'dona'}) muvaffaqiyatli hisobdan chiqarildi!`);
      onWriteOffSuccess?.(selectedProduct.id, numQty);

      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      posAudio.playError();
      setErrorMsg(err.message || 'Server bilan bog‘lanishda xatolik');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150 max-h-[90vh]">
        {/* Header */}
        <div className="p-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-red-600 text-white flex items-center justify-center shadow-lg">
              <CalendarX className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Yaroqsiz Mahsulotlarni Hisobdan Chiqarish
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  Spisaniye
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Srogi o‘tgan, buzilgan yoki zararlangan tovarlarni ombordan hisobdan chiqarish
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-5 flex-1 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Product Search & Barcode input */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300 block">
              Mahsulotni tanlang (Shtrix-kod skanerlang yoki nomini yozing):
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  handleBarcodeLookup(e.target.value);
                }}
                placeholder="Mahsulot nomi, barcode yoki SKU..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-red-500"
              />
            </div>

            {/* Filtered Dropdown list */}
            {filteredProducts.length > 0 && !selectedProduct && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/80 max-h-48 overflow-y-auto shadow-xl">
                {filteredProducts.map((p) => {
                  const stock = p.available_quantity ?? p.stock_quantity ?? p.stockQuantity ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProduct(p)}
                      className="w-full text-left p-2.5 hover:bg-slate-900 flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt=""
                            className="w-9 h-9 rounded-lg object-cover bg-slate-800 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <p className="text-xs font-bold text-white leading-tight">
                            {p.name_uz || p.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {p.barcode || p.sku} • {p.price.toLocaleString()} so‘m
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-400">
                        Qoldiq: {stock} {p.unit || 'dona'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Product Card */}
          {selectedProduct && (
            <div className="p-3.5 bg-slate-950/80 rounded-xl border border-red-500/30 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {selectedProduct.image_url ? (
                  <img
                    src={selectedProduct.image_url}
                    alt=""
                    className="w-12 h-12 rounded-xl object-cover bg-slate-800 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-6 h-6" />
                  </div>
                )}
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {selectedProduct.name_uz || selectedProduct.name}
                  </h4>
                  <p className="text-[11px] text-slate-400 font-mono">
                    Shtrix-kod: {selectedProduct.barcode || '-'}
                  </p>
                  <p className="text-[11px] text-amber-400 font-semibold">
                    Ombor qoldig‘i: {currentStock} {selectedProduct.unit || 'dona'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
              >
                O‘zgartirish
              </button>
            </div>
          )}

          {/* Quantity and Reason */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300 block">
                Hisobdan chiqariladigan miqdor ({selectedProduct?.unit || 'dona'}):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step={isKg ? '0.01' : '1'}
                  min="0.01"
                  max={currentStock || undefined}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white focus:outline-hidden focus:border-red-500"
                />
                {isKg && (
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setQuantity('0.5')}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300"
                    >
                      0.5kg
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantity('1')}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300"
                    >
                      1kg
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300 block">
                Chiqarish sababi:
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500 cursor-pointer"
              >
                <option value="EXPIRED">Muddati o‘tgan (Expired)</option>
                <option value="DAMAGED">Buzilgan / Aynigan</option>
                <option value="PACKAGE_DEFECT">Qadoqlanishi shikastlangan</option>
                <option value="QUALITY_ISSUE">Sifati yomonlashgan</option>
                <option value="OTHER">Boshqa sabab</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-300 block">
              Qo‘shimcha izoh / Akt tafsilotlari:
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Masalan: Qutisi ochilgan paytda ezilgan holatda topildi..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-red-500 resize-none"
            />
          </div>

          {/* Loss Calculation Summary */}
          {selectedProduct && numQty > 0 && (
            <div className="p-3 bg-red-950/30 rounded-xl border border-red-500/30 flex items-center justify-between text-xs">
              <span className="text-slate-300">Hisobdan chiqariladigan zarar summasi:</span>
              <span className="text-sm font-bold text-rose-400 font-mono">
                {totalLoss.toLocaleString()} so‘m
              </span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedProduct || numQty <= 0}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-tr from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-40 text-white text-xs font-bold shadow-lg shadow-red-950/40 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Saqlanmoqda...' : 'Hisobdan chiqarishni tasdiqlash'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
