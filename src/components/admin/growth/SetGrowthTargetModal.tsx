import React, { useState } from 'react';
import { X, Target, Sparkles, Check, AlertCircle } from 'lucide-react';
import { DailyPerformanceSummary } from '../../../types';

export interface SetGrowthTargetModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: DailyPerformanceSummary;
  onSaveTarget: (newTarget: number) => Promise<void>;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const SetGrowthTargetModal: React.FC<SetGrowthTargetModalProps> = ({
  isOpen,
  onClose,
  summary,
  onSaveTarget,
  showToast,
}) => {
  const [targetInput, setTargetInput] = useState<string>(() =>
    String(summary.todayTarget || summary.recommendedTarget || '')
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(targetInput.replace(/\s+/g, ''));
    if (!val || val < 500000) {
      showToast?.('Target summasi kamida 500 000 so‘m bo‘lishi kerak', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSaveTarget(val);
      showToast?.('Bugungi savdo maqsadi muvaffaqiyatli saqlandi!', 'success');
      onClose();
    } catch (err: any) {
      showToast?.(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const setPreset = (amount: number) => {
    setTargetInput(String(amount));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-stone-800 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-stone-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
              <Target className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="font-heading font-black text-base text-slate-900 dark:text-stone-100">
                Bugungi savdo maqsadi
              </h3>
              <p className="text-xs text-slate-500 dark:text-stone-400">
                AI tavsiya qilgan yoki o‘zingiz belgilagan target
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* AI Recommendation Banner */}
        <div className="p-3 bg-amber-500/10 rounded-2xl border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>AI tavsiya qilgan target:</span>
            </span>
            <strong className="font-mono text-sm text-amber-700 dark:text-amber-300">
              {summary.recommendedTarget.toLocaleString()} so‘m
            </strong>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-stone-300">
            Kechagi savdo ({summary.yesterdayRevenue.toLocaleString()} so‘m) va oxirgi 14 kunlik trend hisobga olingan.
          </p>
          <button
            type="button"
            onClick={() => setPreset(summary.recommendedTarget)}
            className="text-[11px] font-black text-amber-700 dark:text-amber-300 underline cursor-pointer hover:text-amber-800 pt-0.5"
          >
            Tavsiya qilingan targetni tanlash ➔
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-stone-300 mb-1.5">
              Target summasi (so‘mda) *
            </label>
            <div className="relative">
              <input
                type="number"
                step="50000"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="Masalan: 10000000"
                className="w-full px-3.5 py-3 rounded-2xl border border-slate-200 dark:border-stone-700 bg-slate-50 dark:bg-stone-800 text-slate-900 dark:text-stone-100 font-mono font-black text-base focus:outline-hidden focus:ring-2 focus:ring-amber-500/30"
                required
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                so‘m
              </span>
            </div>
          </div>

          {/* Quick presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-slate-400 font-bold">Tezkor:</span>
            {[
              summary.yesterdayRevenue,
              Math.round(summary.yesterdayRevenue * 1.05 / 100000) * 100000,
              Math.round(summary.yesterdayRevenue * 1.1 / 100000) * 100000,
              summary.recommendedTarget,
            ].filter((v) => v > 0).map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setPreset(preset)}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 text-slate-700 dark:text-stone-300 text-[11px] font-mono font-bold cursor-pointer transition-colors"
              >
                {(preset / 1000000).toFixed(1)} mln
              </button>
            ))}
          </div>

          {/* Action buttons */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl font-bold text-xs text-slate-600 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 cursor-pointer transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 bg-linear-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-xl font-black text-xs shadow-md shadow-red-600/30 active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{isSubmitting ? 'Saqlanmoqda...' : 'Maqsadni saqlash'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
