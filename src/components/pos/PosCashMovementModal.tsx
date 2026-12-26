import React, { useState } from 'react';
import {
  Banknote,
  ArrowDownRight,
  ArrowUpRight,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { posAudio } from './posAudio';
import { authService, safeParseJson } from '../../services/authService';

interface PosCashMovementModalProps {
  shiftId: string;
  cashierName: string;
  isOpen: boolean;
  onClose: () => void;
  onMovementSuccess: (movement: any) => void;
}

export const PosCashMovementModal: React.FC<PosCashMovementModalProps> = ({
  shiftId,
  cashierName,
  isOpen,
  onClose,
  onMovementSuccess,
}) => {
  const [movementType, setMovementType] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_OUT');
  const [amount, setAmount] = useState<number | ''>('');
  const [reason, setReason] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  if (!isOpen) return null;

  const quickAmounts = [50000, 100000, 200000, 500000, 1000000, 2000000];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      setErrorMsg('Summa 0 dan katta bo‘lishi kerak');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Harakat sababi yoki izoh kiritilishi shart');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/pos/shifts/movement', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          shiftId,
          type: movementType,
          amount: Number(amount),
          reason: reason.trim(),
          performedBy: cashierName,
        }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        setErrorMsg(data?.error || 'Xatolik yuz berdi');
        return;
      }

      posAudio.playPaymentSuccess();
      onMovementSuccess(data.shift);
      onClose();
    } catch (e: any) {
      posAudio.playError();
      setErrorMsg(e.message || 'Tarmoq xatosi');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none font-sans">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Kassa Harakati (Kirim / Chiqim)</h3>
              <p className="text-xs text-slate-400">Kassadagi naqd pul harakatini qayd etish</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-500/20 border border-rose-500/40 rounded-xl text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Movement Type Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setMovementType('CASH_OUT')}
              className={`py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                movementType === 'CASH_OUT'
                  ? 'bg-rose-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Chiqim (Inkassatsiya)</span>
            </button>

            <button
              type="button"
              onClick={() => setMovementType('CASH_IN')}
              className={`py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                movementType === 'CASH_IN'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownRight className="w-4 h-4" />
              <span>Kirim (Mayda pul)</span>
            </button>
          </div>

          {/* Amount input */}
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-300 mb-1">
              Summa (so‘m)
            </label>
            <div className="relative">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="100,000"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-base font-bold text-white focus:outline-hidden focus:border-red-500 font-mono"
                required
                autoFocus
              />
              <span className="pointer-events-none absolute right-4 top-3 text-xs font-bold text-[#CBD5E1]">
                SO‘M
              </span>
            </div>
          </div>

          {/* Quick preset bills */}
          <div className="grid grid-cols-3 gap-2">
            {quickAmounts.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setAmount(amt)}
                className={`py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  amount === amt
                    ? 'bg-red-500/20 border-red-500 text-red-300'
                    : 'bg-slate-800 border-slate-700/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {(amt / 1000).toLocaleString()} ming
              </button>
            ))}
          </div>

          {/* Reason input */}
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-300 mb-1">
              Harakat Sababi / Izoh
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                movementType === 'CASH_OUT'
                  ? 'Masalan: Inkassatsiya, Xo‘jalik harajati'
                  : 'Masalan: Ertalabki mayda pul to‘ldirish'
              }
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
              required
            />
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isLoading || !amount || !reason.trim()}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 active:scale-98 text-white font-bold text-xs shadow-lg shadow-red-600/30 transition-all cursor-pointer disabled:opacity-50 mt-2"
          >
            {isLoading ? 'Saqlanmoqda...' : 'Harakatni Tasdiqlash'}
          </button>
        </form>
      </div>
    </div>
  );
};
