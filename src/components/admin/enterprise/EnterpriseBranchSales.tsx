import React from 'react';
import { MapPin, Store } from 'lucide-react';

export interface BranchSaleItem {
  id: string;
  name: string;
  address: string;
  totalSales: number;
  ordersCount: number;
  changePercent?: number | null;
  status: 'active' | 'busy' | 'closed';
}

export interface EnterpriseBranchSalesProps {
  branches?: BranchSaleItem[];
  onSelectBranch?: (branchId: string) => void;
}

export const EnterpriseBranchSales: React.FC<EnterpriseBranchSalesProps> = ({
  branches = [],
  onSelectBranch,
}) => {
  if (!branches || branches.length === 0) {
    return (
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Store className="w-4.5 h-4.5 text-red-600" />
          <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 tracking-tight">
            Filiallar bo‘yicha savdo
          </h3>
        </div>
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/60 text-center text-xs text-slate-500 font-medium">
          Hozirda ro‘yxatdan o‘tgan filiallar ma’lumotlari yuklanmoqda...
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Store className="w-4.5 h-4.5 text-red-600" />
          <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 tracking-tight">
            Filiallar bo‘yicha savdo
          </h3>
        </div>
        <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
          {branches.length} ta filial
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {branches.map((br) => {
          const hasComparison = typeof br.changePercent === 'number' && !isNaN(br.changePercent);
          const isPositive = hasComparison && (br.changePercent || 0) >= 0;

          return (
            <div
              key={br.id}
              onClick={() => onSelectBranch?.(br.id)}
              className="p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 transition-all cursor-pointer space-y-2 group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate group-hover:text-red-600 transition-colors">
                    {br.name}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{br.address}</span>
                  </p>
                </div>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 mt-1 ${
                    br.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                  title={br.status === 'active' ? 'Filial faol' : 'Yopiq'}
                />
              </div>

              <div className="flex items-baseline justify-between pt-1 border-t border-slate-200/60">
                <div>
                  <span className="font-heading font-black text-sm text-slate-900">
                    {(br.totalSales || 0).toLocaleString('uz-UZ')} so‘m
                  </span>
                  <span className="block text-[10px] text-slate-500 font-medium">
                    {br.ordersCount || 0} ta buyurtma
                  </span>
                </div>

                {hasComparison ? (
                  <span
                    className={`text-[11px] font-bold ${
                      isPositive ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {isPositive ? '↗ +' : '↘ '}
                    {br.changePercent}%
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-medium">
                    {br.totalSales > 0 ? 'Ma’lumot yetarli emas' : 'Sotuv yo‘q'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
