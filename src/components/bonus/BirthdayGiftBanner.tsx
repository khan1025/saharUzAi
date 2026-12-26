import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { calculateBirthdayStatus } from '../../services/birthdayRewardService';
import { db } from '../../services/database';
import { BirthdayRewardStatus } from '../../types';
import { Gift, Sparkles, Cake, CheckCircle2, Loader2, X, ShoppingBag } from 'lucide-react';

export const BirthdayGiftBanner: React.FC = () => {
  const { customer, language, showToast, setIsBonusCenterOpen, updateCustomer } = useApp();
  const [isDismissed, setIsDismissed] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [status, setStatus] = useState<BirthdayRewardStatus>(() =>
    calculateBirthdayStatus(customer, db.getSystemSettings())
  );

  // Sync status with server and database whenever customer changes
  const refreshStatus = useCallback(async () => {
    if (!customer?.id) return;
    try {
      // 1. Local calculation with Asia/Tashkent
      const localStatus = calculateBirthdayStatus(customer, db.getSystemSettings());
      setStatus(localStatus);

      // If customer is not verified or not eligible locally, do NOT make unnecessary backend call
      if (!localStatus || !localStatus.eligible) {
        return;
      }

      // 2. Authoritative check from backend API
      const res = await fetch(`/api/birthday-reward/status?customerId=${encodeURIComponent(customer.id)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.birthdayFeature) {
          setStatus(data.birthdayFeature);
        }
      }
    } catch {
      // Fallback to local calculation
      setStatus(calculateBirthdayStatus(customer, db.getSystemSettings()));
    }
  }, [customer]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // If user dismissed in this session, don't show
  if (isDismissed) return null;

  // RULE 7: If eligible === false, DO NOT render anything at all!
  // No empty space, no container, no margin.
  if (!status || !status.eligible) {
    return null;
  }

  // Handle claiming the birthday bonus securely via backend
  const handleClaimReward = async () => {
    if (isClaiming) return;
    setIsClaiming(true);

    try {
      const res = await fetch('/api/birthday-reward/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: customer.id }),
      });

      const data = await res.json();

      if (data.success && data.customer) {
        // Update customer in context
        updateCustomer(data.customer);
        if (data.birthdayFeature) {
          setStatus(data.birthdayFeature);
        } else {
          setStatus((prev) => ({
            ...prev,
            rewardAvailable: false,
            rewardClaimed: true,
          }));
        }

        const successMsg =
          language === 'uz'
            ? 'Tabriklaymiz! Tug‘ilgan kun bonusi muvaffaqiyatli qabul qilindi 🎁'
            : 'Поздравляем! Праздничный бонус успешно начислен 🎁';
        showToast(successMsg, 'success');
      } else {
        const errMsg = data.error || (language === 'uz' ? 'Bonusni olishda xatolik' : 'Ошибка получения бонуса');
        showToast(errMsg, 'warning');
      }
    } catch (err: any) {
      showToast(err.message || 'Server bilan bog‘lanishda xatolik', 'warning');
    } finally {
      setIsClaiming(false);
    }
  };

  const isUz = language === 'uz';
  const amountStr = (status.bonusAmount || 20000).toLocaleString();

  // STATE A: Eligible and Reward is Available to Claim
  if (status.rewardAvailable) {
    return (
      <div className="relative overflow-hidden rounded-3xl bg-linear-to-r from-amber-500 via-rose-500 to-red-500 p-4 text-white shadow-lg animate-in fade-in duration-300">
        {/* Decorative elements */}
        <div className="absolute -right-6 -bottom-6 w-28 h-28 rounded-full bg-white/10 blur-xl pointer-events-none" />
        <div className="absolute right-4 top-2 text-white/20 pointer-events-none text-4xl select-none">
          {status.birthdayToday ? '🎉' : '🎂'}
        </div>

        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 shadow-inner">
              {status.birthdayToday ? (
                <Sparkles className="w-6 h-6 text-amber-200 animate-spin-slow" />
              ) : (
                <Cake className="w-6 h-6 text-amber-200" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/25 text-white">
                  {status.birthdayToday
                    ? isUz
                      ? '🎉 Tug‘ilgan kuningiz muborak!'
                      : '🎉 С Днём Рождения!'
                    : isUz
                    ? `🎂 Tug‘ilgan kuningiz yaqinlashmoqda (${status.daysUntilBirthday} kundan so‘ng)!`
                    : `🎂 День рождения приближается (через ${status.daysUntilBirthday} дн.)!`}
                </span>
              </div>

              <h3 className="text-sm font-black mt-1 font-heading leading-snug">
                {status.birthdayToday
                  ? isUz
                    ? `Sahar.uz sizni maxsus bonus bilan tabriklaydi 🎁`
                    : `Sahar.uz поздравляет вас специальным бонусом 🎁`
                  : isUz
                  ? `Sahar.uz siz uchun maxsus bonus tayyorladi 🎁`
                  : `Sahar.uz приготовил для вас специальный бонус 🎁`}
              </h3>

              <p className="text-xs text-white/90 mt-1 max-w-sm leading-relaxed font-medium">
                {isUz
                  ? `Sizga ${amountStr} so‘mlik bayramona sovg‘a vaucheri taqdim etiladi. Hoziroq qabul qiling!`
                  : `Вам подготовлен праздничный ваучер на ${amountStr} сум. Получите его прямо сейчас!`}
              </p>

              <div className="mt-3.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={isClaiming}
                  onClick={handleClaimReward}
                  className="px-4 py-2.5 bg-white text-stone-900 font-black text-xs rounded-xl shadow-md hover:bg-stone-50 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-75 cursor-pointer"
                >
                  {isClaiming ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                      <span>{isUz ? 'Yuklanmoqda...' : 'Загрузка...'}</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-4 h-4 text-red-500" />
                      <span>{isUz ? '🎁 Bonusni olish' : '🎁 Получить бонус'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/20 transition-colors shrink-0"
            title="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // STATE B: Eligible and Reward Already Claimed for this Birthday Cycle
  if (status.rewardClaimed) {
    return (
      <div className="relative overflow-hidden rounded-3xl bg-linear-to-r from-emerald-600 via-teal-600 to-emerald-700 p-4 text-white shadow-md animate-in fade-in duration-300">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-200" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/25 text-white">
                  {isUz ? 'Bonus qabul qilingan' : 'Бонус получен'}
                </span>
              </div>

              <h3 className="text-xs font-black mt-1 font-heading">
                {isUz
                  ? `🎁 Sizning ${amountStr} so‘mlik tug‘ilgan kun bonusingiz faol!`
                  : `🎁 Ваш праздничный бонус ${amountStr} сум активен!`}
              </h3>

              <p className="text-[11px] text-white/90 mt-0.5 leading-relaxed">
                {isUz
                  ? `Buyurtma rasmiylashtirish vaqtida ushbu chegirmadan foydalanishingiz mumkin.`
                  : `Вы можете применить эту скидку при оформлении заказа.`}
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsBonusCenterOpen(true)}
                  className="px-3.5 py-1.5 bg-white text-emerald-900 font-bold text-xs rounded-xl shadow-xs hover:bg-emerald-50 active:scale-95 transition-all flex items-center gap-1.5"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{isUz ? 'Bonuslarimni ko‘rish' : 'Мои бонусы'}</span>
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/20 transition-colors shrink-0"
            title="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Otherwise, render nothing
  return null;
};
