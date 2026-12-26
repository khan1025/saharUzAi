import React, { useState } from 'react';
import {
  X,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { AccountingPaymentMethod } from '../../../types';
import { financeService } from '../../../services/financeService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { db } from '../../../services/database';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  branches?: string[];
  currentAdminName: string;
}

export const AddOwnerCashModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  branches,
  currentAdminName,
}) => {
  const dynamicBranches = branches && branches.length > 0 ? branches : db.getBranches(false).map((b) => b.name);
  const branchList = dynamicBranches.length > 0 ? dynamicBranches : ['Bosh do‘kon'];

  const [cashType, setCashType] = useState<'WITHDRAWAL' | 'DEPOSIT'>('WITHDRAWAL');
  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<AccountingPaymentMethod>('CASH');
  const [date, setDate] = useState(() => getTashkentDateString());
  const [description, setDescription] = useState('');
  const [branch, setBranch] = useState(branchList[0] || 'Bosh do‘kon');
  const [notes, setNotes] = useState('');

  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const parsedAmount = Math.max(0, parseInt(amount.replace(/\D/g, ''), 10) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (parsedAmount <= 0) {
      setError('Iltimos, to‘g‘ri summa kiriting');
      return;
    }

    setShowConfirm(true);
  };

  const handleConfirmSave = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      financeService.recordOwnerCash({
        type: cashType,
        amount: parsedAmount,
        paymentMethod,
        date,
        description: description.trim() || (cashType === 'WITHDRAWAL' ? 'Biznes egasi shaxsiy pul yechishi' : 'Biznesga qo‘shimcha pul kiritish'),
        branch,
        notes: notes.trim() || undefined,
        createdBy: currentAdminName || 'Admin',
      });

      setShowConfirm(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Xatolik yuz berdi');
      setShowConfirm(false);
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
            <div className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold ${
              cashType === 'WITHDRAWAL' ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600'
            }`}>
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                {cashType === 'WITHDRAWAL' ? 'Pul Yechish (Owner Withdrawal)' : 'Pul Kiritish (Owner Deposit)'}
              </h3>
              <p className="text-xs text-zinc-400">Biznes egasining shaxsiy kapital harakati</p>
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
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Operation Type Switcher */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Amal Turi</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCashType('WITHDRAWAL')}
                className={`py-2.5 px-3 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  cashType === 'WITHDRAWAL'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-700 dark:text-amber-300 shadow-2xs font-black'
                    : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                <ArrowUpRight className="w-4 h-4 text-amber-600" />
                <span>Pul Yechish (Chiqim)</span>
              </button>
              <button
                type="button"
                onClick={() => setCashType('DEPOSIT')}
                className={`py-2.5 px-3 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  cashType === 'DEPOSIT'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-2xs font-black'
                    : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                <span>Pul Kiritish (Kirim)</span>
              </button>
            </div>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Summa (so‘m) *</label>
            <div className="relative">
              <input
                type="text"
                value={parsedAmount > 0 ? parsedAmount.toLocaleString() : amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-4 py-3 text-base sm:text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">
                UZS
              </span>
            </div>

            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar">
              {[500000, 1000000, 2000000, 5000000, 10000000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(String(val))}
                  className="px-2.5 py-1 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-[11px] font-bold text-zinc-700 dark:text-zinc-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  +{val.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Maqsad / Tavsif</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={cashType === 'WITHDRAWAL' ? 'Masalan: Shaxsiy ehtiyojga foydadan olindi' : 'Masalan: Tovar aylanmasi uchun shaxsiy jamg‘armadan kiritildi'}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2.5 text-zinc-900 dark:text-zinc-100 font-medium"
            />
          </div>

          {/* Payment Method & Branch */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-500 font-bold mb-1.5">Kassa / Hisob</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2 text-zinc-900 dark:text-zinc-100 font-bold"
              >
                <option value="CASH">💵 Naqd pul (Kassa)</option>
                <option value="BANK">🏦 Bank hisobidan</option>
                <option value="CARD">💳 Plastik karta</option>
              </select>
            </div>

            <div>
              <label className="block text-zinc-500 font-bold mb-1.5">Filial</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2 text-zinc-900 dark:text-zinc-100 font-bold"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Sana</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2 font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className={`w-full py-3 px-4 rounded-2xl font-black text-xs text-white shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 ${
                cashType === 'WITHDRAWAL'
                  ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/20'
                  : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20'
              }`}
            >
              <span>{cashType === 'WITHDRAWAL' ? 'Pul Yechishni Saqlash' : 'Pul Kiritishni Saqlash'}</span>
            </button>
          </div>
        </form>

        {/* Confirmation Modal */}
        {showConfirm && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 max-w-sm w-full text-center space-y-4 shadow-2xl">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                cashType === 'WITHDRAWAL' ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600'
              }`}>
                <AlertCircle className="w-6 h-6" />
              </div>

              <div>
                <h4 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  {cashType === 'WITHDRAWAL' ? 'Pul Yechishni Tasdiqlang' : 'Pul Kiritishni Tasdiqlang'}
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Summa: <strong className="text-zinc-900 dark:text-zinc-100 font-mono text-sm">{parsedAmount.toLocaleString()} so‘m</strong>
                </p>
                <p className="text-[11px] text-zinc-400 mt-2">
                  {cashType === 'WITHDRAWAL'
                    ? '⚠️ Ushbu mablag‘ biznes operatsion xarajati hisoblanmaydi, sof foydadan shaxsiy foydalanishga chiqariladi.'
                    : 'ℹ️ Ushbu mablag‘ biznes daromadi (revenue) emas, kiritilgan kapital deb qayd etiladi.'}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 px-4 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-700 dark:text-zinc-300 rounded-xl font-bold text-xs cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSave}
                  disabled={isSubmitting}
                  className={`flex-1 py-2.5 px-4 text-white rounded-xl font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 ${
                    cashType === 'WITHDRAWAL' ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isSubmitting ? (
                    <span>Saqlanmoqda...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Tasdiqlash</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
