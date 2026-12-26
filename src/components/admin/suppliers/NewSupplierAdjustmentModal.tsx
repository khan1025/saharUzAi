import React, { useState, useEffect } from 'react';
import {
  X,
  Sliders,
  AlertCircle,
  Building2,
  DollarSign,
  Save,
  HelpCircle,
} from 'lucide-react';
import { Supplier } from '../../../types';
import { db } from '../../../services/database';

interface NewSupplierAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdjustmentSaved: () => void;
  selectedSupplier?: Supplier | null;
  notify?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const NewSupplierAdjustmentModal: React.FC<NewSupplierAdjustmentModalProps> = ({
  isOpen,
  onClose,
  onAdjustmentSaved,
  selectedSupplier,
  notify,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState<string>('');
  const [type, setType] = useState<'DEBIT_INCREASE' | 'CREDIT_DECREASE'>('CREDIT_DECREASE');
  const [amount, setAmount] = useState<string>('');
  const [reason, setReason] = useState<string>('Chegirma / Kompensatsiya');
  const [notes, setNotes] = useState<string>('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const list = db.getSuppliers();
    setSuppliers(list);
    setSupplierId(selectedSupplier?.id || list[0]?.id || '');
    setAmount('');
    setNotes('');
    setDate(new Date().toISOString().split('T')[0]);
    setErrorMsg(null);
  }, [isOpen, selectedSupplier]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const numAmt = Number(amount);
    if (!supplierId) {
      setErrorMsg('Yetkazib beruvchi tanlanishi shart');
      return;
    }
    if (isNaN(numAmt) || numAmt <= 0) {
      setErrorMsg('Tuzatish summasi 0 dan katta bo‘lishi shart');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Tuzatish sababi kiritilishi shart');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/suppliers-adjustments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId,
          type,
          amount: Math.round(numAmt),
          reason: reason.trim(),
          notes: notes.trim() || undefined,
          date,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Tuzatish kiritishda xatolik');
      }

      const sup = suppliers.find((s) => s.id === supplierId);
      if (notify) {
        notify(
          `${sup?.name || 'Firma'} hisobiga ${type === 'DEBIT_INCREASE' ? '+' : '-'}${numAmt.toLocaleString()} so‘m tuzatish muvaffaqiyatli kiritildi!`,
          'success'
        );
      }

      onAdjustmentSaved();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Xatolik yuz berdi');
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
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center font-bold">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                Hisob-kitobga tuzatish kiritish (Adjustment)
              </h2>
              <p className="text-[11px] text-slate-500">
                Chegirmalar, penya, kompensatsiya yoki hisobdagi tafovutlarni rasmiylashtirish
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 max-h-[75dvh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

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
                  {s.name} (Qarz: {s.current_debt.toLocaleString()} so‘m)
                </option>
              ))}
            </select>
          </div>

          {/* Type Switcher */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tuzatish Yo‘nalishi
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('CREDIT_DECREASE')}
                className={`p-3 rounded-xl border text-xs font-bold transition-all text-left flex flex-col justify-between ${
                  type === 'CREDIT_DECREASE'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="font-black text-emerald-700">➖ Qarzni kamaytirish</span>
                <span className="text-[10px] text-slate-500 mt-1">
                  Chegirma, yaroqsiz mahsulot hisobidan chegirish, bonus
                </span>
              </button>

              <button
                type="button"
                onClick={() => setType('DEBIT_INCREASE')}
                className={`p-3 rounded-xl border text-xs font-bold transition-all text-left flex flex-col justify-between ${
                  type === 'DEBIT_INCREASE'
                    ? 'border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-500/20'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="font-black text-rose-700">➕ Qarzni oshirish</span>
                <span className="text-[10px] text-slate-500 mt-1">
                  Qo‘shimcha yetkazib berish xarajati, narx farqi, penya
                </span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tuzatish Summasi (so‘m) *
            </label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                required
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Masalan: 350000"
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tuzatish Sababi *
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: 12-nakladnoy bo‘yicha brak tovar hisobdan chiqarildi"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sana
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Qo‘shimcha Izoh
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Dalolatnoma №44 asosida"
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
            className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Bajarilmoqda...' : 'Tuzatishni saqlash'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
