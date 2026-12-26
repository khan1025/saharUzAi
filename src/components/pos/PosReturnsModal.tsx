import React, { useState } from 'react';
import {
  RotateCcw,
  Search,
  Receipt,
  AlertCircle,
  CheckCircle2,
  X,
  Package,
  ArrowRight,
  ShieldAlert,
  Coins,
  Check,
  Plus,
  Minus,
} from 'lucide-react';
import { OfflineSaleRecord, OfflineSaleRefundItem } from '../../types';
import { posAudio } from './posAudio';
import { authService, safeParseJson } from '../../services/authService';

interface PosReturnsModalProps {
  cashierName: string;
  isOpen: boolean;
  onClose: () => void;
  onRefundCompleted: (updatedSale: OfflineSaleRecord) => void;
}

interface ReturnItemState {
  selected: boolean;
  quantity: number;
  condition: 'SELLABLE' | 'DAMAGED';
  reason: string;
}

export const PosReturnsModal: React.FC<PosReturnsModalProps> = ({
  cashierName,
  isOpen,
  onClose,
  onRefundCompleted,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [foundSale, setFoundSale] = useState<OfflineSaleRecord | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [itemStates, setItemStates] = useState<Record<string, ReturnItemState>>({});
  const [generalReason, setGeneralReason] = useState('Xaridor talabi bilan tovar qaytarildi');
  const [isRefunding, setIsRefunding] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleSearchReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setErrorMsg('');
    setSuccessMsg('');
    setFoundSale(null);

    try {
      const clean = searchQuery.trim();
      const res = await fetch(`/api/offline-sales?search=${encodeURIComponent(clean)}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success && Array.isArray(data.sales) && data.sales.length > 0) {
        const exact =
          data.sales.find(
            (s: OfflineSaleRecord) =>
              s.receiptNumber.toLowerCase() === clean.toLowerCase() ||
              s.id === clean
          ) || data.sales[0];

        setFoundSale(exact);

        // Initialize item return states
        const initialStates: Record<string, ReturnItemState> = {};
        (exact.items || []).forEach((it: any) => {
          const already = it.refundedQuantity || 0;
          const remaining = Math.max(0, it.quantity - already);
          initialStates[it.productId] = {
            selected: remaining > 0,
            quantity: remaining,
            condition: 'SELLABLE',
            reason: 'Mijozga yoqmadi',
          };
        });
        setItemStates(initialStates);
      } else {
        setErrorMsg('Ushbu chek raqami yoki telefon bo‘yicha xarid topilmadi');
        posAudio.playError();
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Xatolik yuz berdi');
      posAudio.playError();
    } finally {
      setIsSearching(false);
    }
  };

  // Toggle item selection
  const toggleItemSelection = (prodId: string) => {
    setItemStates((prev) => ({
      ...prev,
      [prodId]: {
        ...prev[prodId],
        selected: !prev[prodId]?.selected,
      },
    }));
  };

  // Adjust item quantity
  const updateItemQty = (prodId: string, delta: number, maxQty: number) => {
    setItemStates((prev) => {
      const cur = prev[prodId];
      if (!cur) return prev;
      const next = Math.min(maxQty, Math.max(0.1, Number((cur.quantity + delta).toFixed(2))));
      return {
        ...prev,
        [prodId]: {
          ...cur,
          quantity: next,
        },
      };
    });
  };

  // Update condition
  const updateItemCondition = (prodId: string, condition: 'SELLABLE' | 'DAMAGED') => {
    setItemStates((prev) => {
      const cur = prev[prodId];
      if (!cur) return prev;
      return {
        ...prev,
        [prodId]: {
          ...cur,
          condition,
        },
      };
    });
  };

  // Update item reason
  const updateItemReason = (prodId: string, reason: string) => {
    setItemStates((prev) => {
      const cur = prev[prodId];
      if (!cur) return prev;
      return {
        ...prev,
        [prodId]: {
          ...cur,
          reason,
        },
      };
    });
  };

  // Calculate total return sum
  let calculatedRefundTotal = 0;
  let selectedItemsCount = 0;
  const itemsToRefundPayload: OfflineSaleRefundItem[] = [];

  if (foundSale?.items) {
    foundSale.items.forEach((it) => {
      const st = itemStates[it.productId];
      if (st && st.selected && st.quantity > 0) {
        const lineRefund = st.quantity * (it.price || 0);
        calculatedRefundTotal += lineRefund;
        selectedItemsCount += 1;
        itemsToRefundPayload.push({
          productId: it.productId,
          productName: it.productName,
          quantity: st.quantity,
          unitPrice: it.price,
          condition: st.condition,
          reason: st.reason,
        });
      }
    });
  }

  // Calculate proportional cashback reversal estimate
  const baseTotal = foundSale ? (foundSale.netPaidAmount || foundSale.totalAmount || 1) : 1;
  const refundRatio = Math.min(1, Math.max(0, calculatedRefundTotal / baseTotal));
  const estimatedCashbackReversal = foundSale?.cashbackEarned
    ? Math.round(foundSale.cashbackEarned * refundRatio)
    : 0;

  const handleProcessRefund = async () => {
    if (!foundSale) return;
    if (foundSale.status === 'REFUNDED') {
      setErrorMsg('Ushbu chek allaqachon to‘liq qaytarilgan');
      return;
    }
    if (itemsToRefundPayload.length === 0) {
      setErrorMsg('Qaytarish uchun kamida bitta mahsulotni tanlang');
      return;
    }

    setIsRefunding(true);
    setErrorMsg('');

    try {
      const res = await fetch(`/api/offline-sales/${foundSale.id}/refund`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          reason: generalReason.trim(),
          refundAmount: calculatedRefundTotal,
          itemsToRefund: itemsToRefundPayload,
          restoreRedeemedPoints: true,
          reverseEarnedPoints: true,
          refundedBy: cashierName,
        }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        setErrorMsg(data?.error || 'Qaytarishni amalga oshirib bo‘lmadi');
        return;
      }

      posAudio.playPaymentSuccess();
      setSuccessMsg(
        `Qaytarish muvaffaqiyatli amalga oshirildi! Qaytarilgan summa: ${calculatedRefundTotal.toLocaleString()} so‘m`
      );
      onRefundCompleted(data.sale);

      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (e: any) {
      posAudio.playError();
      setErrorMsg(e.message || 'Serverda xatolik yuz berdi');
    } finally {
      setIsRefunding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150 max-h-[92vh]">
        {/* Header */}
        <div className="p-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-red-600 text-white flex items-center justify-center shadow-lg">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Mahsulotlarni Qaytarish (POS Return)
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  Qisman yoki To‘liq
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Chek raqami bo‘yicha tovar holati va qoldiqlarini boshqarish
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
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Search Form */}
          <form onSubmit={handleSearchReceipt} className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300 block">
              Xarid cheki raqamini yoki xaridor telefonini kiriting:
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Receipt className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Masalan: SHR-000123 yoki +99890..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-hidden focus:border-red-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching || !searchQuery.trim()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isSearching ? 'Izlanmoqda...' : 'Topish'}</span>
              </button>
            </div>
          </form>

          {/* Found Receipt Details */}
          {foundSale && (
            <div className="space-y-4">
              {/* Receipt Header Badge */}
              <div className="p-3.5 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block">Chek raqami:</span>
                  <span className="font-mono font-bold text-white text-sm">
                    #{foundSale.receiptNumber}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Sana va vaqt:</span>
                  <span className="text-slate-200">
                    {foundSale.createdAt ? new Date(foundSale.createdAt).toLocaleString('uz-UZ') : '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Xaridor:</span>
                  <span className="text-slate-200 font-semibold">
                    {foundSale.customerName || 'Oddiy xaridor'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">To‘langan:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    {(foundSale.netPaidAmount || foundSale.totalAmount).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Holati:</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      foundSale.status === 'COMPLETED'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : foundSale.status === 'PARTIALLY_REFUNDED'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    {foundSale.status === 'COMPLETED'
                      ? 'To‘langan'
                      : foundSale.status === 'PARTIALLY_REFUNDED'
                      ? 'Qisman qaytarilgan'
                      : 'Qaytarilgan'}
                  </span>
                </div>
              </div>

              {/* Items List with Return Controls */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-300 px-1">
                  <span>Qaytariladigan mahsulotlarni tanlang:</span>
                  <span className="text-slate-400 font-normal">
                    {selectedItemsCount} ta tanlandi
                  </span>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {foundSale.items?.map((it) => {
                    const alreadyRefunded = it.refundedQuantity || 0;
                    const remainingQty = Math.max(0, it.quantity - alreadyRefunded);
                    const isFullyReturned = remainingQty <= 0;
                    const st = itemStates[it.productId] || {
                      selected: false,
                      quantity: remainingQty,
                      condition: 'SELLABLE',
                      reason: 'Mijozga yoqmadi',
                    };

                    return (
                      <div
                        key={it.productId}
                        className={`p-3 rounded-xl border transition-all ${
                          isFullyReturned
                            ? 'bg-slate-950/40 border-slate-800/60 opacity-60'
                            : st.selected
                            ? 'bg-slate-900 border-red-500/40 shadow-sm'
                            : 'bg-slate-950/60 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          {/* Checkbox and Product Name */}
                          <div className="flex items-start gap-2.5 flex-1">
                            <input
                              type="checkbox"
                              disabled={isFullyReturned}
                              checked={st.selected && !isFullyReturned}
                              onChange={() => toggleItemSelection(it.productId)}
                              className="mt-0.5 rounded border-slate-700 text-red-600 focus:ring-red-500 cursor-pointer"
                            />
                            <div>
                              <p className="text-xs font-bold text-white">{it.productName}</p>
                              <p className="text-[11px] text-slate-400 font-mono">
                                Narxi: {it.price.toLocaleString()} so‘m • Sotilgan: {it.quantity} {it.unit || 'ta'}
                                {alreadyRefunded > 0 && (
                                  <span className="text-amber-400 ml-1">
                                    (Qaytarilgan: {alreadyRefunded})
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          {/* Quantity stepper (if selectable) */}
                          {!isFullyReturned && st.selected && (
                            <div className="flex items-center gap-1.5 shrink-0 bg-slate-950 border border-slate-800 rounded-lg p-1">
                              <button
                                type="button"
                                onClick={() => updateItemQty(it.productId, -1, remainingQty)}
                                disabled={st.quantity <= 0.1}
                                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer text-xs"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-10 text-center text-xs font-bold font-mono text-white">
                                {st.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateItemQty(it.productId, 1, remainingQty)}
                                disabled={st.quantity >= remainingQty}
                                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer text-xs"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          {isFullyReturned && (
                            <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                              To‘liq qaytarilgan
                            </span>
                          )}
                        </div>

                        {/* Condition and Reason (if selected) */}
                        {!isFullyReturned && st.selected && (
                          <div className="mt-2.5 pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className="text-[10px] text-slate-400 block mb-1">
                                Mahsulot holati:
                              </span>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => updateItemCondition(it.productId, 'SELLABLE')}
                                  className={`py-1 px-2 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                    st.condition === 'SELLABLE'
                                      ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500'
                                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                                  }`}
                                >
                                  ✓ Sotuvga yaroqli (Omborga)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateItemCondition(it.productId, 'DAMAGED')}
                                  className={`py-1 px-2 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                    st.condition === 'DAMAGED'
                                      ? 'bg-rose-600/30 text-rose-300 border-rose-500'
                                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                                  }`}
                                >
                                  ⚠ Shikastlangan (Zararga)
                                </button>
                              </div>
                            </div>

                            <div>
                              <span className="text-[10px] text-slate-400 block mb-1">
                                Qaytarish sababi:
                              </span>
                              <select
                                value={st.reason}
                                onChange={(e) => updateItemReason(it.productId, e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-hidden focus:border-red-500"
                              >
                                <option value="Mijozga yoqmadi">Mijozga yoqmadi</option>
                                <option value="Noto‘g‘ri mahsulot berilgan">Noto‘g‘ri mahsulot berilgan</option>
                                <option value="Mahsulot sifati yomon">Mahsulot sifati yomon</option>
                                <option value="Mahsulot shikastlangan">Mahsulot shikastlangan</option>
                                <option value="Boshqa sabab">Boshqa sabab</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* General Reason */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300 block">
                  Umumiy qaytarish izohi:
                </label>
                <input
                  type="text"
                  value={generalReason}
                  onChange={(e) => setGeneralReason(e.target.value)}
                  placeholder="Xaridor talabi bilan..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
                />
              </div>

              {/* Refund Summary Calculation Card */}
              <div className="p-4 bg-gradient-to-tr from-slate-950 to-slate-900 rounded-xl border border-red-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Xaridorga qaytariladigan summa:</span>
                  <span className="text-lg font-bold font-mono text-rose-400">
                    {calculatedRefundTotal.toLocaleString()} so‘m
                  </span>
                </div>

                {estimatedCashbackReversal > 0 && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
                    <span className="text-slate-400 flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5 text-amber-400" />
                      Bekor qilinadigan keshbek:
                    </span>
                    <span className="font-mono text-amber-400 font-semibold">
                      -{estimatedCashbackReversal.toLocaleString()} ball
                    </span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={handleProcessRefund}
                  disabled={isRefunding || calculatedRefundTotal <= 0}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-tr from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-40 text-white text-xs font-bold shadow-lg shadow-red-950/40 flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {isRefunding
                      ? 'Qaytarilmoqda...'
                      : `Qaytarishni tasdiqlash (${calculatedRefundTotal.toLocaleString()} so‘m)`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
