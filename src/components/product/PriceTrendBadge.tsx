import React from 'react';
import { TrendingDown, Sparkles, Tag } from 'lucide-react';
import { Product, Language } from '../../types';

interface PriceTrendBadgeProps {
  product: Product;
  language?: Language;
  variant?: 'compact' | 'detailed' | 'pill';
  className?: string;
}

export const PriceTrendBadge: React.FC<PriceTrendBadgeProps> = ({
  product,
  language = 'uz',
  variant = 'compact',
  className = '',
}) => {
  const hasDiscount = product.oldPrice && product.oldPrice > product.price;
  const oldPrice = product.oldPrice || (product as any).old_price || 0;
  const currentPrice = product.price;

  if (!hasDiscount && !product.isPopular) {
    return null;
  }

  const dropAmount = oldPrice > currentPrice ? oldPrice - currentPrice : 0;
  const dropPercent = oldPrice > currentPrice ? Math.round((dropAmount / oldPrice) * 100) : 0;

  if (variant === 'pill') {
    if (dropPercent > 0) {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 ${className}`}
        >
          <TrendingDown className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
          <span>-{dropPercent}%</span>
        </span>
      );
    }
    return null;
  }

  if (variant === 'detailed') {
    if (dropPercent > 0) {
      return (
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-linear-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold ${className}`}
        >
          <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="flex flex-col">
            <span className="font-bold text-[11px] leading-tight">
              {language === 'uz'
                ? `Narx ${dropPercent}% ga arzonlashdi`
                : `Цена снизилась на ${dropPercent}%`}
            </span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">
              {language === 'uz'
                ? `Tejovingiz: ${dropAmount.toLocaleString()} so‘m`
                : `Экономия: ${dropAmount.toLocaleString()} сум`}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-300 text-[11px] font-semibold ${className}`}
      >
        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
        <span>
          {language === 'uz' ? 'Sahardan eng arzon narx kafolati!' : 'Гарантия лучшей цены!'}
        </span>
      </div>
    );
  }

  // Compact variant for product cards
  if (dropPercent > 0) {
    return (
      <div
        className={`flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 ${className}`}
      >
        <TrendingDown className="w-3 h-3" />
        <span>
          {language === 'uz' ? `-${dropPercent}% arzonlashdi` : `-${dropPercent}% скидка`}
        </span>
      </div>
    );
  }

  return null;
};
