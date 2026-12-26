import React, { useState } from 'react';
import {
  X,
  Scale,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { financeService } from '../../../services/financeService';
import { getTashkentDateString } from '../../../utils/tashkentDate';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  expectedCash: number;
  branch: string;
  currentAdminName: string;
}

export const CashReconciliationModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  expectedCash,
  branch,
  currentAdminName,
}) => {
  const [actualCashStr, setActualCashStr] = useState<string>('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const actualCash = Math.max(0, parseInt(actualCashStr.replace(/\D/g, ''), 10) || 0);
  const difference = actualCashStr ? actualCash - expectedCash : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actualCashStr) {
      setError('Kassadagi haqiqiy pul miqdorini kiriting');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      financeService.submitCashReconciliation({
        actualCash,
        date: getTashkentDateString(),
        branch,
        note: note.trim() || undefined,
        closedBy: currentAdminName || 'Kassir',
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Kassani solishtirishda xatolik yuz berdi');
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
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                Kassani Solishtirish (Reconciliation)
              </h3>
              <p className="text-xs text-zinc-400">{branch} • Haqiqiy qoldiqni tasdiqlash</p>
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

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs font-medium">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Expected vs Actual Box */}
          <div className="p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500 font-bold">Kutilgan kassa qoldig‘i:</span>
              <span className="text-sm font-black font-mono text-zinc-900 dark:text-zinc-100">
                {expectedCash.toLocaleString()} so‘m
              </span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Boshlang‘ich qoldiq + Barcha tushumlar - Xarajatlar va pul yechishlar natijasi
            </p>
          </div>

          {/* Actual Cash Input */}
          <div>
            <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1.5">
              Kassada sanalgan haqiqiy naqd pul (so‘m) *
            </label>
            <div className="relative">
              <input
                type="text"
                value={actualCashStr ? actualCash.toLocaleString() : ''}
                onChange={(e) => setActualCashStr(e.target.value.replace(/\D/g, ''))}
                placeholder="Kassadagi real pulni kiriting..."
                className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-2xl px-4 py-3 text-base sm:text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">
                UZS
              </span>
            </div>
          </div>

          {/* Difference Calculation Alert */}
          {actualCashStr && (
            <div
              className={`p-3.5 rounded-2xl border flex items-center justify-between animate-fade-in ${
                difference === 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : difference > 0
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500/30 text-blue-800 dark:text-blue-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-500/30 text-rose-800 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {difference === 0 ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
                <div>
                  <span className="font-extrabold block text-xs">
                    {difference === 0
                      ? 'Kassa to‘liq mos keldi! (Farq yo‘q)'
                      : difference > 0
                      ? 'Kassa ortiqchaligi (Ortiqcha pul)'
                      : 'Kassa kamomadi (Yetishmayotgan pul)'}
                  </span>
                  <span className="text-[10px] opacity-80">
                    Haqiqiy - Kutilgan
                  </span>
                </div>
              </div>

              <span className="font-black font-mono text-sm">
                {difference > 0 ? `+${difference.toLocaleString()}` : difference.toLocaleString()} so‘m
              </span>
            </div>
          )}

          {/* Note */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Farq sababi yoki izoh</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Masalan: 5 000 so‘m mayda qaytim farqi, yoki smena topshirilishi..."
              rows={2}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 text-zinc-900 dark:text-zinc-100 resize-none"
            />
          </div>

          {/* Submit */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !actualCashStr}
              className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black text-xs shadow-md shadow-indigo-600/20 cursor-pointer transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSubmitting ? (
                <span>Saqlanmoqda...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Solishtirishni Saqlash</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
