import React, { useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  Search,
  AlertCircle,
  CheckCircle2,
  Plus,
  Minus,
  Store,
  Globe,
} from 'lucide-react';
import { UnifiedSaleView, OfflineSaleRefundItem, PosReceiptView } from '../../types';
import { authService, safeParseJson } from '../../services/authService';
import { posAudio } from './posAudio';

interface PosReturnsTabProps {
  cashierName: string;
  initialTarget?: UnifiedSaleView | null;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onReturnCompleted?: () => void;
}

interface ReturnRowState {
  selected: boolean;
  quantity: number;
  condition: 'SELLABLE' | 'DAMAGED';
}

export const PosReturnsTab: React.FC<PosReturnsTabProps> = ({
  cashierName,
  initialTarget,
  showToast,
  onReturnCompleted,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialTarget?.documentNumber || '');
  const [candidates, setCandidates] = useState<UnifiedSaleView[]>([]);
  const [selectedSale, setSelectedSale] = useState<UnifiedSaleView | null>(initialTarget || null);
  const [rowStates, setRowStates] = useState<Record<string, ReturnRowState>>({});
  const [reason, setReason] = useState('Mijoz talabi bilan tovar qaytarildi');
  const [refundMethod, setRefundMethod] = useState<'CASH' | 'CARD' | 'ORIGINAL'>('CASH');
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [returnHistory, setReturnHistory] = useState<PosReceiptView[]>([]);

  const initRowsForSale = useCallback((sale: UnifiedSaleView) => {
    const next: Record<string, ReturnRowState> = {};
    sale.items.forEach((it) => {
      const rem = Math.max(0, Number((it.quantity - (it.refundedQuantity || 0)).toFixed(3)));
      next[it.productId] = {
        selected: rem > 0,
        quantity: rem,
        condition: 'SELLABLE',
      };
    });
    setRowStates(next);
  }, []);

  useEffect(() => {
    if (initialTarget) {
      setSelectedSale(initialTarget);
      setSearchQuery(initialTarget.documentNumber);
      initRowsForSale(initialTarget);
    }
  }, [initialTarget, initRowsForSale]);

  const fetchReturnHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/pos/receipts?type=RETURN', {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success) {
        setReturnHistory(parsed.data.receipts || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchReturnHistory();
  }, [fetchReturnHistory]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSearching(true);
    try {
      const q = searchQuery.trim();
      const res = await fetch(`/api/pos/sales-history?search=${encodeURIComponent(q)}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      const list: UnifiedSaleView[] = parsed.data?.sales || [];
      setCandidates(list);
      if (list.length > 0) {
        const exact =
          list.find((s) => s.documentNumber.toLowerCase() === q.toLowerCase() || s.id === q) || list[0];
        setSelectedSale(exact);
        initRowsForSale(exact);
      } else {
        setSelectedSale(null);
        showToast?.('Chek yoki buyurtma topilmadi', 'warning');
      }
    } catch {
      showToast?.('Qidiruvda xatolik', 'warning');
    } finally {
      setIsSearching(false);
    }
  };

  let calculatedRefund = 0;
  const itemsToRefund: OfflineSaleRefundItem[] = [];
  if (selectedSale) {
    selectedSale.items.forEach((it) => {
      const st = rowStates[it.productId];
      const rem = Math.max(0, it.quantity - (it.refundedQuantity || 0));
      if (st?.selected && st.quantity > 0 && rem > 0) {
        const qty = Math.min(rem, st.quantity);
        calculatedRefund += Math.round(qty * it.price);
        itemsToRefund.push({
          productId: it.productId,
          productName: it.productName,
          quantity: qty,
          unitPrice: it.price,
          condition: st.condition,
          reason: reason.trim(),
        });
      }
    });
  }

  const ratio =
    selectedSale && selectedSale.grossAmount > 0
      ? Math.min(1, calculatedRefund / selectedSale.grossAmount)
      : 0;
  const estimatedCashbackReversal = selectedSale?.cashbackEarned
    ? Math.round(selectedSale.cashbackEarned * ratio)
    : 0;

  const handleSubmitReturn = async () => {
    if (!selectedSale) return;
    if (!reason.trim()) {
      showToast?.('Qaytarish sababini kiriting', 'warning');
      return;
    }
    if (itemsToRefund.length === 0 || calculatedRefund <= 0) {
      showToast?.('Qaytarish uchun kamida bitta mahsulot tanlang', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/pos/returns', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          channel: selectedSale.channel,
          referenceId: selectedSale.id,
          reason: reason.trim(),
          refundMethod,
          refundAmount: calculatedRefund,
          itemsToRefund,
          restoreRedeemedPoints: true,
          reverseEarnedPoints: true,
        }),
      });
      const parsed = await safeParseJson(res);
      if (!res.ok || !parsed.data?.success) {
        posAudio.playError();
        showToast?.(parsed.data?.error || 'Qaytarishda xatolik', 'warning');
        return;
      }
      posAudio.playPaymentSuccess();
      showToast?.(`Qaytarish rasmiylashtirildi (${calculatedRefund.toLocaleString()} so‘m)`, 'success');
      await fetchReturnHistory();
      await handleSearch();
      onReturnCompleted?.();
    } catch {
      posAudio.playError();
      showToast?.('Tarmoq xatosi', 'warning');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">Qaytarishlar (Offline Chek + Online Buyurtma)</h2>
            <p className="text-xs text-slate-400">
              Qisman yoki to‘liq qaytarish, yaroqli zaxiraga qaytarish / nuqsonli spisaniye va keshbek balansini tuzatish
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chek # / Online buyurtma # / Telefon..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-hidden focus:border-rose-500"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {isSearching ? 'Qidirilmoqda...' : 'Topish'}
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
        {/* Refund Form */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
          {candidates.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {candidates.slice(0, 6).map((c) => (
                <button
                  key={`${c.channel}-${c.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedSale(c);
                    initRowsForSale(c);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono cursor-pointer whitespace-nowrap ${
                    selectedSale?.id === c.id
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  {c.channel} #{c.documentNumber}
                </button>
              ))}
            </div>
          )}

          {!selectedSale ? (
            <div className="py-16 text-center text-slate-500 space-y-2">
              <RotateCcw className="w-10 h-10 mx-auto text-slate-700" />
              <p className="text-sm">Qaytarish uchun chek raqami yoki buyurtma raqamini qidiring</p>
            </div>
          ) : (
            <>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-white font-bold">
                    {selectedSale.channel === 'OFFLINE' ? <Store className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                    {selectedSale.channel}
                  </span>
                  <span className="font-mono font-black text-white">#{selectedSale.documentNumber}</span>
                  <span className="text-slate-400">• {selectedSale.customerName}</span>
                </div>
                <div className="font-mono text-emerald-400 font-bold">
                  Jami: {selectedSale.grossAmount.toLocaleString()} so‘m (Qaytarilgan: {selectedSale.refundedAmount.toLocaleString()})
                </div>
              </div>

              {/* Items table */}
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {selectedSale.items.map((it) => {
                  const remaining = Math.max(0, Number((it.quantity - (it.refundedQuantity || 0)).toFixed(3)));
                  const st = rowStates[it.productId] || { selected: false, quantity: remaining, condition: 'SELLABLE' };
                  const isKg = (it.unit || '').toLowerCase() === 'kg';
                  const step = isKg ? 0.1 : 1;

                  return (
                    <div
                      key={it.productId}
                      className={`p-3 rounded-xl border space-y-2 ${
                        st.selected && remaining > 0
                          ? 'bg-rose-500/10 border-rose-500/30'
                          : 'bg-slate-950 border-slate-800 opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                          <input
                            type="checkbox"
                            disabled={remaining <= 0}
                            checked={st.selected && remaining > 0}
                            onChange={() =>
                              setRowStates((prev) => ({
                                ...prev,
                                [it.productId]: { ...st, selected: !st.selected },
                              }))
                            }
                            className="w-4 h-4 rounded"
                          />
                          <span>{it.productName}</span>
                        </label>
                        <span className="text-xs font-mono text-slate-300">
                          {it.price.toLocaleString()} so‘m • Qoldiq: {remaining} {it.unit || 'dona'}
                        </span>
                      </div>

                      {remaining > 0 && st.selected && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setRowStates((prev) => ({
                                  ...prev,
                                  [it.productId]: {
                                    ...st,
                                    quantity: Math.max(step, Number((st.quantity - step).toFixed(3))),
                                  },
                                }))
                              }
                              className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              step={isKg ? '0.05' : '1'}
                              value={st.quantity}
                              onChange={(e) => {
                                const val = Math.min(remaining, Math.max(0.05, Number(e.target.value) || 0));
                                setRowStates((prev) => ({
                                  ...prev,
                                  [it.productId]: { ...st, quantity: val },
                                }));
                              }}
                              className="w-16 text-center bg-slate-900 border border-slate-700 rounded-lg py-1 font-mono text-xs font-bold text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setRowStates((prev) => ({
                                  ...prev,
                                  [it.productId]: {
                                    ...st,
                                    quantity: Math.min(remaining, Number((st.quantity + step).toFixed(3))),
                                  },
                                }))
                              }
                              className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                setRowStates((prev) => ({
                                  ...prev,
                                  [it.productId]: { ...st, condition: 'SELLABLE' },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                                st.condition === 'SELLABLE'
                                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                                  : 'bg-slate-900 border-slate-800 text-slate-400'
                              }`}
                            >
                              Yaroqli (Omborga qaytadi)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRowStates((prev) => ({
                                  ...prev,
                                  [it.productId]: { ...st, condition: 'DAMAGED' },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                                st.condition === 'DAMAGED'
                                  ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                                  : 'bg-slate-900 border-slate-800 text-slate-400'
                              }`}
                            >
                              Yaroqsiz (Spisaniye)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                    Qaytarish sababi (majburiy)
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                    Pul qaytarish usuli
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white cursor-pointer"
                  >
                    <option value="CASH">Kassa naqd pulidan qaytarish</option>
                    <option value="CARD">Bank kartasiga qaytarish</option>
                    <option value="ORIGINAL">Asl to‘lov usuli bo‘yicha</option>
                  </select>
                </div>
              </div>

              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs space-y-0.5">
                  <div className="text-slate-400">
                    Qaytariladigan summa:{' '}
                    <span className="font-mono font-black text-rose-400 text-sm">
                      {calculatedRefund.toLocaleString()} so‘m
                    </span>
                  </div>
                  {estimatedCashbackReversal > 0 && (
                    <div className="text-[11px] text-amber-300">
                      Yozilgan keshbek bekor qilinadi: -{estimatedCashbackReversal.toLocaleString()} ball
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isSubmitting || calculatedRefund <= 0 || selectedSale.paymentStatus === 'REFUNDED'}
                  onClick={handleSubmitReturn}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  {isSubmitting ? 'Bajarilmoqda...' : 'Qaytarishni tasdiqlash'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Recent Returns Ledger */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col">
          <h3 className="text-xs font-bold uppercase text-slate-400 mb-3">
            So‘nggi qaytarish cheklari ({returnHistory.length})
          </h3>
          <div className="space-y-2 overflow-y-auto flex-1 max-h-[520px]">
            {returnHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-10 text-center">Qaytarish cheklari hali mavjud emas</p>
            ) : (
              returnHistory.map((rh) => (
                <div key={rh.id} className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono text-rose-400">#{rh.receiptNumber}</span>
                    <span className="font-mono text-white">-{rh.refundedAmount.toLocaleString()} so‘m</span>
                  </div>
                  <div className="text-slate-300">
                    {rh.customerName} • Mas’ul: {rh.cashierName}
                  </div>
                  {rh.reason && <div className="text-[11px] text-slate-400">Sabab: {rh.reason}</div>}
                  <div className="text-[10px] text-slate-500 font-mono">
                    {new Date(rh.createdAt).toLocaleString('uz-UZ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
