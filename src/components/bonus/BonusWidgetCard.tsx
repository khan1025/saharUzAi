import React from 'react';
import { useApp } from '../../context/AppContext';
import { Gift, Sparkles, ChevronRight, Award, Coins } from 'lucide-react';

export const BonusWidgetCard: React.FC = () => {
  const { activeBonuses, loyaltyBalance, language, setIsBonusCenterOpen, formatMoney } = useApp();

  const totalBonusValue = activeBonuses.reduce((acc, b) => acc + (b.amount || 0), 0);

  return (
    <div
      onClick={() => setIsBonusCenterOpen(true)}
      className="group cursor-pointer rounded-2xl bg-gradient-to-br from-stone-900 via-stone-800 to-stone-900 text-white p-4 shadow-sm border border-stone-800 hover:border-red-500/40 transition-all active:scale-[0.99]"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-red-600/30 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>

          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white">
                {language === 'uz' ? 'Sahar Bonus & Mukofotlar' : 'Бонусы и Награды'}
              </span>
              {activeBonuses.length > 0 && (
                <span className="px-1.5 py-0.2 bg-red-600 text-white text-[10px] font-black rounded-full animate-pulse">
                  {activeBonuses.length} {language === 'uz' ? 'ta faol' : 'активно'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 mt-1 text-[11px] text-stone-300">
              <span className="flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <strong className="text-white font-bold">{loyaltyBalance.toLocaleString()}</strong> ball
              </span>
              {totalBonusValue > 0 && (
                <span className="flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-red-400" />
                  <strong className="text-white font-bold">{totalBonusValue.toLocaleString()}</strong> so‘m vaucher
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-stone-300 group-hover:text-white group-hover:bg-red-600 transition-all shrink-0">
          <ChevronRight className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
};
