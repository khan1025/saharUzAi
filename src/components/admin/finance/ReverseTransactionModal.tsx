import React, { useState } from 'react';
import {
  X,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { AccountingTransaction } from '../../../types';
import { financeService } from '../../../services/financeService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  transaction: AccountingTransaction | null;
  currentAdminName: string;
}

export const ReverseTransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  transaction,
  currentAdminName,
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !transaction) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Bekor qilish sababi to‘ldirilishi shart');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      financeService.reverseTransaction(transaction.id, reason.trim(), currentAdminName || 'Admin');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Tranzaksiyani bekor qilishda xatolik yuz berdi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                Tranzaksiyani Bekor Qilish (Reversal)
              </h3>
              <p className="text-xs text-zinc-400">Tarix o‘chirilmaydi, teskari yozuv kiritiladi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-2xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs font-medium">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Details */}
          <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-400">ID:</span>
              <span className="font-mono font-bold text-zinc-700 dark:text-zinc-300">{transaction.id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Turi:</span>
              <span className="font-bold text-zinc-800 dark:text-zinc-200">{transaction.type}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Summa:</span>
              <span className="font-mono font-black text-rose-600 dark:text-rose-400 text-sm">
                {transaction.amount.toLocaleString()} so‘m
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Tavsif:</span>
              <span className="text-zinc-800 dark:text-zinc-200 truncate max-w-[200px]">{transaction.description}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Sana:</span>
              <span className="font-mono text-zinc-600 dark:text-zinc-400">{transaction.date} {transaction.time}</span>
            </div>
          </div>

          {/* Reason Input */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Bekor qilish sababi (Audit uchun) *</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Summa xato kiritilgan edi, yoki kassa qaytarildi..."
              rows={3}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 text-zinc-900 dark:text-zinc-100 resize-none focus:outline-none focus:ring-2 focus:ring-amber-500"
              required
            />
          </div>

          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200/80 dark:border-amber-800/80 text-[11px] text-amber-800 dark:text-amber-300">
            ⚠️ <strong>Muhim:</strong> Moliyaviy tranzaksiyalar o‘chirilmaydi. Tizim avtomatik ravishda teskari kompensatsiya (Reversal) yozuvini kiritadi va audit jurnalida saqlab qoladi.
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-3 px-4 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-700 dark:text-zinc-300 rounded-2xl font-bold text-xs cursor-pointer"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="flex-1 py-3 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-2xl font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 shadow-xs"
            >
              {isSubmitting ? (
                <span>Bajarilmoqda...</span>
              ) : (
                <>
                  <RotateCcw className="w-4 h-4" />
                  <span>Reversal qilish</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
