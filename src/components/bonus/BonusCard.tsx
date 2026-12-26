import React from 'react';
import { Bonus, Language } from '../../types';
import { Gift, Sparkles, Clock, AlertCircle, CheckCircle2, Copy, Check } from 'lucide-react';
import { TASHKENT_TIMEZONE } from '../../utils/tashkentDate';

interface BonusCardProps {
  bonus: Bonus;
  language: Language;
  onApply?: (bonus: Bonus) => void;
  isSelected?: boolean;
  isSelectable?: boolean;
  orderSubtotal?: number;
}

export const BonusCard: React.FC<BonusCardProps> = ({
  bonus,
  language,
  onApply,
  isSelected,
  isSelectable,
  orderSubtotal = 0,
}) => {
  const isExpired = bonus.status === 'EXPIRED' || new Date(bonus.expiresAt) <= new Date();
  const isUsed = bonus.status === 'USED';
  const isActive = bonus.status === 'ACTIVE' && !isExpired;

  const isMinOrderMet = !orderSubtotal || orderSubtotal >= bonus.minOrderAmount;
  const canApply = isActive && isMinOrderMet;

  const title = language === 'uz' ? bonus.titleUz : bonus.titleRu;
  const desc = language === 'uz' ? bonus.descriptionUz : bonus.descriptionRu;

  // Calculate days left
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(bonus.expiresAt).getTime() - Date.now()) / (1000 * 3600 * 24))
  );

  const getBadge = () => {
    if (isUsed) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-stone-100 text-stone-500 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          {language === 'uz' ? 'Ishlatilgan' : 'Использован'}
        </span>
      );
    }
    if (isExpired) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-100 text-red-600 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          {language === 'uz' ? 'Muddati o‘tgan' : 'Истек'}
        </span>
      );
    }
    if (daysLeft <= 3) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-100 text-amber-700 animate-pulse flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {language === 'uz' ? `${daysLeft} kun qoldi!` : `Осталось ${daysLeft} дн!`}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-700 flex items-center gap-1">
        <Sparkles className="w-3 h-3" />
        {language === 'uz' ? 'Faol' : 'Активен'}
      </span>
    );
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border transition-all ${
        isSelected
          ? 'bg-red-50/50 border-red-500 shadow-md ring-2 ring-red-500/20'
          : isActive
          ? 'bg-white border-stone-200 hover:border-red-300 hover:shadow-xs'
          : 'bg-stone-50/70 border-stone-200/80 opacity-70'
      }`}
    >
      {/* Decorative side ticket notches */}
      <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-stone-100 border border-stone-200" />
      <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-stone-100 border border-stone-200" />

      <div className="p-3.5 pl-4 pr-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <span className="text-sm font-black text-red-600 tracking-tight">
              {bonus.discountType === 'PERCENTAGE'
                ? `${bonus.amount}% CHEGIRMA`
                : `${bonus.amount.toLocaleString()} SO‘M`}
            </span>
          </div>
          {getBadge()}
        </div>

        {/* Title and Description */}
        <h4 className="text-xs font-bold text-stone-900 mb-1">{title}</h4>
        {desc && <p className="text-[11px] text-stone-500 leading-relaxed line-clamp-2">{desc}</p>}

        {/* Conditions */}
        <div className="mt-2.5 pt-2 border-t border-dashed border-stone-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500">
          <div>
            {bonus.minOrderAmount > 0 ? (
              <span
                className={`font-semibold ${
                  orderSubtotal > 0 && orderSubtotal < bonus.minOrderAmount
                    ? 'text-amber-600'
                    : 'text-stone-600'
                }`}
              >
                {language === 'uz'
                  ? `Min. buyurtma: ${bonus.minOrderAmount.toLocaleString()} so‘m`
                  : `Мин. заказ: ${bonus.minOrderAmount.toLocaleString()} сум`}
              </span>
            ) : (
              <span className="text-emerald-600 font-semibold">
                {language === 'uz' ? 'Cheklovsiz' : 'Без ограничений'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 font-medium text-stone-400">
            <Clock className="w-3 h-3" />
            <span>
              {new Intl.DateTimeFormat(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
                timeZone: TASHKENT_TIMEZONE,
                month: 'short',
                day: 'numeric',
              }).format(new Date(bonus.expiresAt))}
            </span>
          </div>
        </div>

        {/* Action Button if Selectable in Cart/Checkout */}
        {isSelectable && isActive && (
          <div className="mt-3">
            {canApply ? (
              <button
                type="button"
                onClick={() => onApply && onApply(bonus)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  isSelected
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-stone-900 hover:bg-stone-800 text-white active:scale-98'
                }`}
              >
                {isSelected ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{language === 'uz' ? 'Tanlandi' : 'Выбран'}</span>
                  </>
                ) : (
                  <span>{language === 'uz' ? 'Qo‘llash' : 'Применить'}</span>
                )}
              </button>
            ) : (
              <div className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-800 text-center font-medium">
                {language === 'uz'
                  ? `Yana ${(bonus.minOrderAmount - orderSubtotal).toLocaleString()} so‘mlik mahsulot qo‘shing`
                  : `Добавьте товаров еще на ${(bonus.minOrderAmount - orderSubtotal).toLocaleString()} сум`}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
