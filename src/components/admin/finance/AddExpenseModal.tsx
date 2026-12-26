import React, { useState } from 'react';
import {
  X,
  Plus,
  DollarSign,
  Calendar,
  Building,
  CreditCard,
  FileText,
  AlertCircle,
  CheckCircle2,
  Paperclip,
} from 'lucide-react';
import { ExpenseType, AccountingPaymentMethod } from '../../../types';
import { financeService } from '../../../services/financeService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { db } from '../../../services/database';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  categories: Array<{ id: string; name: string; type?: string; icon?: string }>;
  branches?: string[];
  currentAdminName: string;
}

export const AddExpenseModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  categories,
  branches,
  currentAdminName,
}) => {
  const dynamicBranches = branches && branches.length > 0 ? branches : db.getBranches(false).map((b) => b.name);
  const branchList = dynamicBranches.length > 0 ? dynamicBranches : ['Bosh do‘kon'];

  const [expenseType, setExpenseType] = useState<ExpenseType>('BUSINESS');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<AccountingPaymentMethod>('CASH');
  const [date, setDate] = useState(() => getTashkentDateString());
  const [description, setDescription] = useState('');
  const [branch, setBranch] = useState(branchList[0] || 'Bosh do‘kon');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState('');

  // Confirmation state
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  // Filter categories by type
  const filteredCategories = categories.filter((c) => {
    if (expenseType === 'BUSINESS') return !c.type || c.type === 'BUSINESS';
    if (expenseType === 'FAMILY') return c.type === 'FAMILY';
    if (expenseType === 'PERSONAL') return c.type === 'PERSONAL';
    return true;
  });

  const parsedAmount = Math.max(0, parseInt(amount.replace(/\D/g, ''), 10) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (parsedAmount <= 0) {
      setError('Iltimos, to‘g‘ri summa kiriting');
      return;
    }
    if (!category.trim()) {
      setError('Kategoriya tanlanishi shart');
      return;
    }
    if (!description.trim()) {
      setError('Xarajat tavsifi (description) to‘ldirilishi shart');
      return;
    }

    // Show Confirmation step
    setShowConfirm(true);
  };

  const handleConfirmSave = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      financeService.addExpense({
        category: category.trim(),
        expenseType,
        amount: parsedAmount,
        paymentMethod,
        date,
        description: description.trim(),
        branch,
        notes: notes.trim() || undefined,
        attachment: attachment.trim() || undefined,
        createdBy: currentAdminName || 'Admin',
      });

      setShowConfirm(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Xarajatni saqlashda xatolik');
      setShowConfirm(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="relative w-full max-w-lg bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                Yangi Xarajat Qo‘shish
              </h3>
              <p className="text-xs text-zinc-400">Biznes, Oila yoki Shaxsiy xarajatni qayd etish</p>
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

        {/* Content / Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs font-medium">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Xarajat turi (Expense Type) */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Xarajat Turi (Muhim)</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setExpenseType('BUSINESS');
                  setCategory('');
                }}
                className={`py-2 px-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                  expenseType === 'BUSINESS'
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-700 dark:text-rose-300 shadow-2xs font-black'
                    : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                🏪 Biznes OPEX
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpenseType('FAMILY');
                  setCategory('');
                }}
                className={`py-2 px-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                  expenseType === 'FAMILY'
                    ? 'bg-purple-50 dark:bg-purple-950/50 border-purple-500 text-purple-700 dark:text-purple-300 shadow-2xs font-black'
                    : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                🏠 Oila / Ro‘zg‘or
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpenseType('PERSONAL');
                  setCategory('');
                }}
                className={`py-2 px-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                  expenseType === 'PERSONAL'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-700 dark:text-amber-300 shadow-2xs font-black'
                    : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                👤 Shaxsiy
              </button>
            </div>
            <p className="text-[10px] text-zinc-400 mt-1">
              {expenseType === 'BUSINESS'
                ? 'ℹ️ Biznes operatsion xarajati sof biznes foydasini (Net Profit) kamaytiradi.'
                : 'ℹ️ Oila va Shaxsiy xarajat sof operatsion foydadan ayrilmaydi, faqat Cash Flow va Retained Cash’da hisoblanadi.'}
            </p>
          </div>

          {/* 2. Summa (Amount) */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Summa (so‘m) *</label>
            <div className="relative">
              <input
                type="text"
                value={parsedAmount > 0 ? parsedAmount.toLocaleString() : amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-4 py-3 text-base sm:text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                required
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">
                UZS
              </span>
            </div>

            {/* Quick buttons */}
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar">
              {[50000, 100000, 200000, 500000, 1000000, 2000000].map((val) => (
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

          {/* 3. Kategoriya */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Kategoriya *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-zinc-900 dark:text-zinc-100 font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
              required
            >
              <option value="">-- Kategoriyani tanlang --</option>
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.icon || '📁'} {c.name}
                </option>
              ))}
              <option value="Boshqa xarajat">📦 Boshqa xarajat</option>
            </select>
          </div>

          {/* 4. Tavsif (Description) */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Xarajat tavsifi (nimaga sarflandi) *</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Masalan: Ofis uchun qog‘oz va toner, yoki Uyga go‘sht va sabzavot"
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2.5 text-zinc-900 dark:text-zinc-100 font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
              required
            />
          </div>

          {/* 5. To‘lov usuli & Filial */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-500 font-bold mb-1.5">To‘lov Usuli</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-zinc-900 dark:text-zinc-100 font-bold"
              >
                <option value="CASH">💵 Naqd pul (Kassa)</option>
                <option value="CARD">💳 Plastik karta</option>
                <option value="CLICK">📱 Click / Payme</option>
                <option value="BANK">🏦 Bank hisobidan</option>
              </select>
            </div>

            <div>
              <label className="block text-zinc-500 font-bold mb-1.5">Filial / Nuqta</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-zinc-900 dark:text-zinc-100 font-bold"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 6. Sana */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Xarajat Sanasi</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2 font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* 7. Qo‘shimcha Izoh (Notes) */}
          <div>
            <label className="block text-zinc-500 font-bold mb-1.5">Qo‘shimcha Izoh (Ixtiyoriy)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Chek raqami, yetkazuvchi yoki boshqa ma’lumot..."
              rows={2}
              className="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 text-zinc-900 dark:text-zinc-100 resize-none"
            />
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-3.5 px-4 bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white rounded-2xl font-black text-sm shadow-md shadow-rose-600/20 cursor-pointer transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Xarajatni Kiritish</span>
            </button>
          </div>
        </form>

        {/* Confirmation Modal Overlay */}
        {showConfirm && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 max-w-sm w-full text-center space-y-4 shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>

              <div>
                <h4 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  Xarajatni Tasdiqlash
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Haqiqatan ham <strong className="text-rose-600 font-mono text-sm">{parsedAmount.toLocaleString()} so‘m</strong> miqdoridagi xarajatni saqlashni xohlaysizmi?
                </p>
                <div className="mt-3 p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl text-[11px] text-left space-y-1 border border-zinc-100 dark:border-zinc-800">
                  <p><strong>Turi:</strong> {expenseType === 'BUSINESS' ? 'Biznes xarajati' : 'Oila/Shaxsiy'}</p>
                  <p><strong>Kategoriya:</strong> {category}</p>
                  <p><strong>Tavsif:</strong> {description}</p>
                  <p><strong>To‘lov:</strong> {paymentMethod}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 px-4 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-700 dark:text-zinc-300 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSave}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-black text-xs transition-colors shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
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
