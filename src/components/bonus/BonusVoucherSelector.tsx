import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Gift, ChevronRight, X, Check, Sparkles, Tag } from 'lucide-react';
import { BonusCard } from './BonusCard';

export const BonusVoucherSelector: React.FC = () => {
  const {
    activeBonuses,
    selectedBonusId,
    appliedBonus,
    bonusDiscount,
    selectBonus,
    subtotal,
    formatMoney,
    language,
    setIsBonusCenterOpen,
  } = useApp();

  const [isOpen, setIsOpen] = useState(false);

  if (activeBonuses.length === 0) {
    return null;
  }

  const eligibleBonuses = activeBonuses.filter(
    (b) => !b.minOrderAmount || subtotal >= b.minOrderAmount
  );

  return (
    <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-3">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <Gift className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
              <span>{language === 'uz' ? 'Maxsus Bonus Vaucherlar' : 'Специальные Бонус Ваучеры'}</span>
              <span className="px-1.5 py-0.2 bg-red-100 text-red-700 text-[10px] font-black rounded-full">
                {activeBonuses.length}
              </span>
            </div>
            <p className="text-[10px] text-stone-500">
              {appliedBonus
                ? language === 'uz'
                  ? `Chegirma: ${formatMoney(bonusDiscount)}`
                  : `Скидка: ${formatMoney(bonusDiscount)}`
                : language === 'uz'
                ? 'Buyurtmaga qo‘shimcha chegirma tanlang'
                : 'Выберите скидку для заказа'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 px-2 py-1 rounded-lg hover:bg-red-50 transition-colors"
        >
          <span>{isOpen ? (language === 'uz' ? 'Yopish' : 'Скрыть') : (language === 'uz' ? 'Tanlash' : 'Выбрать')}</span>
          <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
        </button>
      </div>

      {/* Applied Bonus preview banner */}
      {appliedBonus && !isOpen && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Tag className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <div className="truncate">
              <span className="font-bold text-stone-900">
                {language === 'uz' ? appliedBonus.titleUz : appliedBonus.titleRu}
              </span>
              <span className="text-[10px] text-red-600 font-bold ml-1.5">
                (-{formatMoney(bonusDiscount)})
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => selectBonus(null)}
            className="p-1 text-stone-400 hover:text-red-600 transition-colors"
            title="Bekor qilish"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expandable list of active bonuses */}
      {isOpen && (
        <div className="space-y-2.5 pt-2 border-t border-stone-100 animate-in fade-in duration-150">
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {activeBonuses.map((bonus) => {
              const isSelected = selectedBonusId === bonus.id;
              return (
                <BonusCard
                  key={bonus.id}
                  bonus={bonus}
                  language={language}
                  isSelected={isSelected}
                  isSelectable
                  orderSubtotal={subtotal}
                  onApply={(b) => {
                    if (isSelected) {
                      selectBonus(null);
                    } else {
                      selectBonus(b.id);
                    }
                  }}
                />
              );
            })}
          </div>

          <div className="pt-1 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => setIsBonusCenterOpen(true)}
              className="text-stone-500 hover:text-stone-800 font-semibold underline"
            >
              {language === 'uz' ? 'Barcha bonuslar tarixi' : 'История всех бонусов'}
            </button>
            {selectedBonusId && (
              <button
                type="button"
                onClick={() => selectBonus(null)}
                className="text-red-600 font-bold hover:underline"
              >
                {language === 'uz' ? 'Vaucherni olib tashlash' : 'Снять ваучер'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
