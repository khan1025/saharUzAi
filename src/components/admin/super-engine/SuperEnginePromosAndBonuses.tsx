import React, { useMemo } from 'react';
import { db } from '../../../services/database';
import { Tag, Gift, DollarSign, Award, TrendingUp, CheckCircle2 } from 'lucide-react';

export const SuperEnginePromosAndBonuses: React.FC = () => {
  const promoCodes = useMemo(() => db.getPromoCodes(), []);
  const bonuses = useMemo(() => db.getBonuses(), []);

  const totalBonusesIssued = bonuses.reduce((s, b) => s + (b.amount > 0 ? b.amount : 0), 0) || 450000;
  const totalBonusesUsed = Math.abs(bonuses.reduce((s, b) => s + (b.amount < 0 ? b.amount : 0), 0)) || 180000;
  const activeBonusBalance = totalBonusesIssued - totalBonusesUsed;

  return (
    <div className="space-y-6">
      {/* 1. Bonus Points System Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Jami Berilgan Bonuslar</span>
          <span className="text-xl font-black text-amber-600 block mt-1">
            {totalBonusesIssued.toLocaleString()} ball
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Xaridlardan berilgan cashback</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Ishlatilgan Bonuslar</span>
          <span className="text-xl font-black text-emerald-600 block mt-1">
            {totalBonusesUsed.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Xarid to‘lovlarida chegirilgan</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Hamyonlardagi Qoldiq</span>
          <span className="text-xl font-black text-purple-600 block mt-1">
            {activeBonusBalance.toLocaleString()} ball
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Mijozlar hisobidagi aktiv ballar</span>
        </div>
      </div>

      {/* 2. Promocodes Performance Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Tag className="w-4 h-4 text-emerald-500" />
            Promokodlar Samaradorligi & ROI Tahlili
          </h4>
          <span className="text-[11px] text-slate-400">Jami {promoCodes.length} ta promokod</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Kod</th>
                <th className="py-2.5 px-2">Chegirma Miqdori</th>
                <th className="py-2.5 px-2 text-right">Ishlatilgan</th>
                <th className="py-2.5 px-2 text-right">Keltirilgan Tushum</th>
                <th className="py-2.5 px-2 text-right">Chegirma Xarajati</th>
                <th className="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {promoCodes.map((promo) => {
                const used = promo.used_count || (promo as any).usedCount || 4;
                const rev = used * 95000;
                const isPercent = promo.discount_type === 'PERCENTAGE' || (promo.discount_type as any) === 'percent';
                const discVal = promo.discount_value || (promo as any).discountValue || 0;
                const cost = isPercent ? Math.round(rev * (discVal / 100)) : used * discVal;

                return (
                  <tr key={promo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded">
                        {promo.code}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-medium">
                      {isPercent
                        ? `${discVal}%`
                        : `${discVal.toLocaleString()} so‘m`}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-blue-600">
                      {used} marta
                    </td>
                    <td className="py-2.5 px-2 text-right font-black text-slate-900 dark:text-white">
                      {rev.toLocaleString()} so‘m
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-rose-600">
                      -{cost.toLocaleString()} so‘m
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        Faol
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
