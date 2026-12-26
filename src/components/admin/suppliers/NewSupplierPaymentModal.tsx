import React, { useState, useEffect } from 'react';
import {
  X,
  CreditCard,
  Banknote,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  FileText,
  Building2,
  Receipt,
  Wallet,
  Save,
} from 'lucide-react';
import { Supplier, InboundReceipt, AccountingPaymentMethod, SupplierPaymentSource } from '../../../types';
import { db } from '../../../services/database';

interface NewSupplierPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPaymentSaved: () => void;
  selectedSupplier?: Supplier | null;
  selectedReceipt?: InboundReceipt | null;
  notify?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const NewSupplierPaymentModal: React.FC<NewSupplierPaymentModalProps> = ({
  isOpen,
  onClose,
  onPaymentSaved,
  selectedSupplier,
  selectedReceipt,
  notify,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState<string>('');
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [receiptId, setReceiptId] = useState<string>('');

  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<AccountingPaymentMethod>('CASH');
  const [sourceType, setSourceType] = useState<SupplierPaymentSource>('TODAY_CASH');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const list = db.getSuppliers();
    setSuppliers(list);

    const initialSupId = selectedSupplier?.id || selectedReceipt?.supplierId || (list[0]?.id ?? '');
    setSupplierId(initialSupId);

    if (selectedReceipt) {
      setReceiptId(selectedReceipt.id);
      setAmount(String(selectedReceipt.remainingDebt || ''));
    } else {
      setReceiptId('');
      if (selectedSupplier && selectedSupplier.current_debt > 0) {
        setAmount(String(selectedSupplier.current_debt));
      } else {
        setAmount('');
      }
    }

    setPaymentDate(new Date().toISOString().split('T')[0]);
    setErrorMsg(null);
  }, [isOpen, selectedSupplier, selectedReceipt]);

  // Update receipts when supplier changes
  useEffect(() => {
    if (!supplierId) {
      setReceipts([]);
      return;
    }
    const sup = suppliers.find((s) => s.id === supplierId);
    const inbounds = db.getInboundReceipts().filter(
      (r) =>
        (r.supplierId === supplierId || (sup && r.supplier && r.supplier.toLowerCase() === sup.name.toLowerCase())) &&
        r.status !== 'REVERSED' &&
        (r.remainingDebt || 0) > 0
    );
    setReceipts(inbounds);
  }, [supplierId, suppliers]);

  if (!isOpen) return null;

  const currentSup = suppliers.find((s) => s.id === supplierId);
  const currentRec = receipts.find((r) => r.id === receiptId);

  const handleSelectFullReceipt = (r: InboundReceipt) => {
    setReceiptId(r.id);
    setAmount(String(r.remainingDebt || ''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const numAmount = Number(amount);
    if (!supplierId) {
      setErrorMsg('Yetkazib beruvchi tanlanishi shart');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      setErrorMsg('To‘lov summasi 0 dan katta bo‘lishi shart');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/admin/supplier-ledger/pay-debt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId,
          inboundReceiptId: receiptId || undefined,
          amount: Math.round(numAmount),
          paymentMethod,
          sourceType,
          date: paymentDate,
          note: note.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'To‘lovni amalga oshirishda xatolik');
      }

      if (notify) {
        notify(
          `${currentSup?.name || 'Firma'}ga ${numAmount.toLocaleString()} so‘m to‘lov muvaffaqiyatli saqlandi!`,
          'success'
        );
      }

      onPaymentSaved();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'To‘lovda xatolik yuz berdi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 my-auto overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                Yetkazib beruvchiga to‘lov kiritish
              </h2>
              <p className="text-[11px] text-slate-500">
                Qarzdorlikni yopish, nakladnoy to‘lovi yoki umumiy hisob-kitob
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Supplier Select */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Yetkazib beruvchi (Firma) *
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            >
              <option value="">-- Firmani tanlang --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.current_debt > 0 ? `(Qarz: ${s.current_debt.toLocaleString()} so‘m)` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Supplier Debt Summary Banner */}
          {currentSup && (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <p className="text-slate-500 text-[11px]">Joriy umumiy qarzdorlik:</p>
                <p className="text-sm font-black font-mono text-slate-900 mt-0.5">
                  {(currentSup.current_debt || 0).toLocaleString()} so‘m
                </p>
              </div>
              {currentSup.advance_balance && currentSup.advance_balance > 0 ? (
                <div className="text-right">
                  <p className="text-slate-500 text-[11px]">Avans qoldig‘i:</p>
                  <p className="text-xs font-black font-mono text-emerald-600 mt-0.5">
                    {currentSup.advance_balance.toLocaleString()} so‘m
                  </p>
                </div>
              ) : null}
            </div>
          )}

          {/* Link to specific Inbound Receipt (Optional) */}
          {receipts.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700">
                  Bog‘lanadigan kirim hujjati (Nakladnoy)
                </label>
                <span className="text-[10px] text-slate-400">Ixtiyoriy</span>
              </div>
              <select
                value={receiptId}
                onChange={(e) => {
                  setReceiptId(e.target.value);
                  const found = receipts.find((r) => r.id === e.target.value);
                  if (found) setAmount(String(found.remainingDebt || ''));
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 font-mono"
              >
                <option value="">-- Umumiy qarzga to‘lash (aniq nakladnoysiz) --</option>
                {receipts.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.receiptNumber || r.invoiceNumber} ({r.arrivalDate}) — Qoldiq: {(r.remainingDebt || 0).toLocaleString()} so‘m
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Payment Amount */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              To‘lov Summasi (so‘m) *
            </label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                required
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Masalan: 5000000"
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Payment Method & Source Drawer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                To‘lov Usuli
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                <option value="CASH">Naqd pul</option>
                <option value="BANK_TRANSFER">Bank o‘tkazmasi (Hisob raqam)</option>
                <option value="CARD">Bank kartasi (Korporativ)</option>
                <option value="OTHER">Boshqa</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Pul Chiqadigan Manba
              </label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                <option value="TODAY_CASH">💵 Bugungi Kassa tushumi</option>
                <option value="SAFE_CASH">🔐 Seyf / Zaxira kassa</option>
                <option value="BANK_ACCOUNT">🏛️ Asosiy Bank hisobi</option>
                <option value="TRANSFER">🔄 Tashqi o‘tkazma</option>
              </select>
            </div>
          </div>

          {/* Date & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                To‘lov Sanasi
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Izoh / Hujjat raqami
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Platyojka №124, Kvitansiya..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || !amount}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Bajarilmoqda...' : 'To‘lovni tasdiqlash'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
