import React, { useState, useEffect } from 'react';
import {
  X,
  History,
  Search,
  Filter,
  RefreshCw,
  RotateCcw,
  Eye,
  CheckCircle,
  AlertTriangle,
  FileText,
  Calendar,
  Building,
  User,
  Package,
} from 'lucide-react';
import { InboundReceipt } from '../../../../types';
import { quickAccessService } from '../../../../services/quickAccessService';

interface InboundReceiptsHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onDataChanged?: () => void;
}

export const InboundReceiptsHistoryModal: React.FC<InboundReceiptsHistoryModalProps> = ({
  isOpen,
  onClose,
  showToast,
  onDataChanged,
}) => {
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'REVERSED'>('ALL');
  const [selectedReceipt, setSelectedReceipt] = useState<InboundReceipt | null>(null);

  // Reversal dialog state
  const [reversalTarget, setReversalTarget] = useState<InboundReceipt | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversing, setReversing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadReceipts();
    }
  }, [isOpen]);

  const loadReceipts = async () => {
    setLoading(true);
    try {
      const data = await quickAccessService.getInboundReceipts();
      setReceipts(data || []);
    } catch {
      showToast('Kirimlar tarixini yuklashda xatolik', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteReversal = async () => {
    if (!reversalTarget) return;
    if (!reversalReason.trim()) {
      showToast('Bekor qilish sababini yozish majburiy!', 'error');
      return;
    }

    setReversing(true);
    try {
      const res = await quickAccessService.reverseInboundReceipt(
        reversalTarget.id,
        reversalReason.trim()
      );
      if (res.success) {
        showToast(`Kirim (${reversalTarget.receiptNumber}) bekor qilindi. Qoldiqlar qaytarildi!`, 'success');
        setReversalTarget(null);
        setReversalReason('');
        await loadReceipts();
        onDataChanged?.();
      } else {
        showToast(res.error || 'Bekor qilishda xatolik yuz berdi', 'error');
      }
    } finally {
      setReversing(false);
    }
  };

  if (!isOpen) return null;

  const filteredReceipts = receipts.filter((r) => {
    if (statusFilter !== 'ALL' && (r.status || 'CONFIRMED') !== statusFilter) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      r.receiptNumber.toLowerCase().includes(q) ||
      (r.invoiceNumber && r.invoiceNumber.toLowerCase().includes(q)) ||
      (r.supplier && r.supplier.toLowerCase().includes(q)) ||
      r.arrivalDate.includes(q) ||
      r.branch.toLowerCase().includes(q) ||
      (r.items || []).some((it) => it.productName.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-4xl w-full shadow-2xl space-y-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-200">
          <div>
            <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
              <History className="w-5 h-5 text-purple-600" />
              <span>Kirim Hujjatlari Tarixi (Inbound Receipts Log)</span>
            </h3>
            <p className="text-xs text-stone-500">
              Barcha qabul qilingan nakladnoylarni ko‘rish, nazorat qilish va bekor qilish
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 rounded-xl hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-center gap-2">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Qidiruv: Nakladnoy №, Yetkazib beruvchi, Mahsulot..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-purple-500"
            />
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusFilter === 'ALL'
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              Barchasi ({receipts.length})
            </button>
            <button
              onClick={() => setStatusFilter('CONFIRMED')}
              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusFilter === 'CONFIRMED'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              Tasdiqlangan
            </button>
            <button
              onClick={() => setStatusFilter('REVERSED')}
              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusFilter === 'REVERSED'
                  ? 'bg-rose-600 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              Bekor qilingan
            </button>
            <button
              onClick={loadReceipts}
              className="p-2 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl cursor-pointer"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* List Table */}
        <div className="flex-1 overflow-y-auto border border-stone-200 rounded-2xl">
          {loading ? (
            <div className="p-12 text-center text-stone-400">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-purple-600" />
              <span>Yuklanmoqda...</span>
            </div>
          ) : filteredReceipts.length === 0 ? (
            <div className="p-12 text-center text-stone-400">
              <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <span>Hech qanday kirim hujjati topilmadi</span>
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {filteredReceipts.map((r) => {
                const isReversed = r.status === 'REVERSED';
                return (
                  <div
                    key={r.id}
                    className={`p-3.5 sm:p-4 hover:bg-stone-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isReversed ? 'bg-rose-50/40 opacity-75' : 'bg-white'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs text-stone-900">
                          {r.receiptNumber}
                        </span>
                        {r.invoiceNumber && (
                          <span className="px-2 py-0.5 bg-stone-100 text-stone-600 text-[10px] font-bold rounded-md">
                            Faktura #{r.invoiceNumber}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                            r.type === 'barcode'
                              ? 'bg-blue-100 text-blue-800'
                              : r.type === 'waybill_ocr'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {r.type === 'barcode'
                            ? 'Shtrix-kod'
                            : r.type === 'waybill_ocr'
                            ? 'AI Nakladnoy'
                            : 'Qo‘lda'}
                        </span>

                        {isReversed ? (
                          <span className="px-2 py-0.5 bg-rose-100 text-rose-800 text-[10px] font-black rounded-full flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            BEKOR QILINGAN (REVERSED)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-black rounded-full flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            TASDIQLANGAN
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-stone-600 flex items-center gap-3 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Building className="w-3.5 h-3.5 text-stone-400" />
                          <b className="text-stone-800">{r.supplier || 'Noma’lum'}</b>
                        </span>
                        <span className="flex items-center gap-1 text-stone-500">
                          <Calendar className="w-3.5 h-3.5 text-stone-400" />
                          {r.arrivalDate}
                        </span>
                        <span className="text-stone-500">• Filial: {r.branch}</span>
                        {r.createdBy && (
                          <span className="flex items-center gap-1 text-stone-500">
                            <User className="w-3.5 h-3.5 text-stone-400" />
                            {r.createdBy}
                          </span>
                        )}
                      </div>

                      {isReversed && r.reversalReason && (
                        <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded-lg mt-1">
                          <b>Bekor qilish sababi:</b> {r.reversalReason} ({r.reversedBy || 'Admin'} tomonidan)
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                      <div className="text-left sm:text-right">
                        <div className="text-xs text-stone-500 font-medium">
                          {r.items?.length || 0} xil ({r.totalItemsCount || 0} dona)
                        </div>
                        <div className="text-sm font-black text-stone-900">
                          {r.totalCostAmount.toLocaleString('uz-UZ')} so‘m
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(r)}
                          className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Tafsilotlarni ko‘rish"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Ko‘rish</span>
                        </button>

                        {!isReversed && (
                          <button
                            type="button"
                            onClick={() => {
                              setReversalTarget(r);
                              setReversalReason('');
                            }}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            title="Kirimni bekor qilish (Reversal)"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Bekor qilish</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* DETAILS SUB-MODAL */}
        {selectedReceipt && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-5 max-w-2xl w-full shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-2 border-b border-stone-200">
                <div>
                  <h4 className="font-black text-stone-900 text-sm flex items-center gap-2">
                    <Package className="w-4 h-4 text-purple-600" />
                    <span>Nakladnoy #{selectedReceipt.receiptNumber}</span>
                  </h4>
                  <div className="text-xs text-stone-500">
                    Yetkazib beruvchi: {selectedReceipt.supplier} • Sana: {selectedReceipt.arrivalDate}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedReceipt(null)}
                  className="p-1 text-stone-400 hover:text-stone-600 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
                <div className="bg-stone-50 p-2.5 grid grid-cols-12 text-[11px] font-bold text-stone-500 uppercase">
                  <span className="col-span-5">Tovar</span>
                  <span className="col-span-2 text-center">Miqdor</span>
                  <span className="col-span-2 text-right">Kelish</span>
                  <span className="col-span-3 text-right">Jami</span>
                </div>
                {selectedReceipt.items?.map((it, idx) => (
                  <div key={idx} className="p-2.5 grid grid-cols-12 text-xs items-center">
                    <div className="col-span-5">
                      <div className="font-bold text-stone-900">{it.productName}</div>
                      <div className="text-[10px] font-mono text-stone-400">
                        {it.barcode || 'Shtrix-kod yo‘q'} • Muddati: {it.expiryDate || 'Noma’lum'}
                      </div>
                    </div>
                    <div className="col-span-2 text-center font-bold">
                      {it.quantity} {it.unit || 'dona'}
                    </div>
                    <div className="col-span-2 text-right text-stone-600">
                      {it.costPrice.toLocaleString('uz-UZ')}
                    </div>
                    <div className="col-span-3 text-right font-black text-stone-900">
                      {(it.quantity * it.costPrice).toLocaleString('uz-UZ')} so‘m
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center bg-stone-50 p-3 rounded-xl">
                <span className="text-xs font-bold text-stone-600">Jami qabul qilingan summa:</span>
                <span className="text-base font-black text-stone-900">
                  {selectedReceipt.totalCostAmount.toLocaleString('uz-UZ')} so‘m
                </span>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Yopish
                </button>
              </div>
            </div>
          </div>
        )}

        {/* REVERSAL CONFIRMATION MODAL */}
        {reversalTarget && (
          <div className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-5 max-w-md w-full shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertTriangle className="w-5 h-5" />
                <h4 className="font-black text-stone-900 text-sm">
                  Kirimni bekor qilish (Reversal)
                </h4>
              </div>

              <p className="text-xs text-stone-600 leading-relaxed">
                Siz haqiqatan ham <b>{reversalTarget.receiptNumber}</b> raqamli kirimni bekor qilmoqchimisiz?
                Ushbu tovarlarning qoldig‘i ombordan avtomatik kamaytiriladi, lekin audit tarixi saqlanib qoladi.
              </p>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Bekor qilish sababi * (majburiy)
                </label>
                <textarea
                  required
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Masalan: Tovar xato sanada kiritildi, yetkazib beruvchi noto'g'ri tanlandi..."
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={reversing}
                  onClick={() => setReversalTarget(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  disabled={reversing || !reversalReason.trim()}
                  onClick={handleExecuteReversal}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  {reversing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Tasdiqlash va Bekor Qilish</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
