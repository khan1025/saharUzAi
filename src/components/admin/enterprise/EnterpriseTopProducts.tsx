import React from 'react';
import { Package, ShoppingBag } from 'lucide-react';

export interface TopProductItem {
  id: string;
  rank?: number;
  name: string;
  soldCount: number;
  unit?: string;
  price?: number;
  image?: string;
  category?: string;
}

export interface EnterpriseTopProductsProps {
  products?: TopProductItem[];
  onViewAll?: () => void;
  onSelectProduct?: (productId: string) => void;
}

export const EnterpriseTopProducts: React.FC<EnterpriseTopProductsProps> = ({
  products = [],
  onViewAll,
  onSelectProduct,
}) => {
  const validProducts = Array.isArray(products) ? products.filter((p) => p && p.soldCount > 0) : [];

  return (
    <div className="bg-white rounded-3xl p-3 sm:p-5 border border-slate-200/90 shadow-2xs space-y-2.5 sm:space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="text-amber-500 text-sm sm:text-base">🏆</span>
          <h3 className="font-heading font-black text-xs sm:text-base text-slate-900 tracking-tight truncate">
            Top mahsulotlar
          </h3>
        </div>

        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[11px] sm:text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 sm:gap-1 cursor-pointer group shrink-0"
          >
            <span>Barchasi</span>
            <span className="group-hover:translate-x-0.5 transition-transform">➔</span>
          </button>
        )}
      </div>

      {/* Product Rows or Real Empty State */}
      {validProducts.length === 0 ? (
        <div className="py-8 px-4 text-center rounded-2xl bg-slate-50 border border-slate-200/60 flex flex-col items-center justify-center gap-2">
          <div className="w-10 h-10 rounded-full bg-slate-200/60 flex items-center justify-center text-slate-400">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-700">
              Tanlangan sanada hali savdo amalga oshirilmadi
            </p>
            <p className="text-[11px] text-slate-400 max-w-xs mt-0.5">
              Kassadan yoki onlayn buyurtmalardan tovar sotilganda, real reyting bu yerda ko‘rinadi.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-1 sm:space-y-2">
          {validProducts.map((item, index) => {
            const rankNum = item.rank || index + 1;
            return (
              <div
                key={item.id || index}
                onClick={() => onSelectProduct?.(item.id)}
                className="flex items-center justify-between p-1.5 sm:p-2 rounded-xl sm:rounded-2xl hover:bg-slate-50 active:scale-99 transition-all cursor-pointer group"
              >
                {/* Left: Rank, Image, Name & Sold Count */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                  {/* Rank Badge */}
                  <div
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg flex items-center justify-center text-[10px] sm:text-xs font-black shrink-0 ${
                      rankNum === 1
                        ? 'bg-rose-100 text-rose-700'
                        : rankNum === 2
                        ? 'bg-amber-100 text-amber-800'
                        : rankNum === 3
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {rankNum}
                  </div>

                  {/* Product Thumbnail */}
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <Package className="w-4 h-4 text-slate-400" />
                    )}
                  </div>

                  {/* Name & Sold Quantity with proper units (dona, kg) */}
                  <div className="min-w-0 flex-1 pr-1">
                    <p className="text-[11px] sm:text-xs font-bold text-slate-900 truncate group-hover:text-red-600 transition-colors">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-slate-500 font-medium truncate">
                      {item.soldCount} {item.unit || 'dona'} sotildi
                    </p>
                  </div>
                </div>

                {/* Right: Price */}
                {item.price !== undefined && item.price > 0 && (
                  <div className="text-right shrink-0 pl-1">
                    <span className="font-heading font-black text-xs sm:text-sm text-slate-900">
                      {item.price.toLocaleString('uz-UZ')}
                    </span>
                    <span className="text-[10px] text-slate-500 block">so‘m</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
