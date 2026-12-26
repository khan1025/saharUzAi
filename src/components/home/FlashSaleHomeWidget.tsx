import React, { useState, useEffect } from 'react';
import { Flame, Clock, ChevronRight, ShoppingBag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../services/database';
import { promotionService } from '../../services/promotionService';
import { Promotion, Product, PromotionCalculationResult } from '../../types';
import { haptic } from '../../utils/haptic';

interface FlashSaleHomeWidgetProps {
  onOpenFlashSales: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const FlashSaleHomeWidget: React.FC<FlashSaleHomeWidgetProps> = ({
  onOpenFlashSales,
  onSelectProduct,
}) => {
  const { language, addToCart, showToast, formatMoney } = useApp();
  const [activeFlashSales, setActiveFlashSales] = useState<
    Array<{
      promotion: Promotion;
      product?: Product;
      calculation: PromotionCalculationResult;
      progressPercent: number;
      isSoldOut: boolean;
    }>
  >([]);
  const [now, setNow] = useState(Date.now());
  const isUz = language === 'uz';

  const loadData = () => {
    const list = promotionService.getActiveFlashSalesWithDetails();
    setActiveFlashSales((prev) => {
      if (prev.length === list.length && prev[0]?.promotion?.id === list[0]?.promotion?.id) {
        return prev;
      }
      return list;
    });
  };

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const unsub = db.subscribe(() => loadData());
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, []);

  if (activeFlashSales.length === 0) return null;

  const formatCountdown = (endISO: string) => {
    const end = new Date(endISO).getTime();
    const diff = Math.max(0, Math.floor((end - now) / 1000));
    const hours = Math.floor(diff / 3600);
    const minutes = Math.floor((diff % 3600) / 60);
    const seconds = diff % 60;
    const pad = (n: number) => (n < 10 ? '0' + n : n);
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  const handleAddToCart = (product: Product, promo: Promotion, e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.impact('medium');
    addToCart(product, 1);
    showToast(
      isUz
        ? `🔥 ${product.name_uz} aksiya narxida savatga qo‘shildi!`
        : `🔥 ${product.name_ru || product.name_uz} добавлено по акции!`,
      'success'
    );
  };

  return (
    <div className="py-2 space-y-3">
      {/* Header with Title and Countdown */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="p-1.5 bg-orange-100 dark:bg-orange-950/80 text-orange-600 rounded-xl">
            <Flame className="w-4 h-4 animate-bounce" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
                {isUz ? '🔥 Flash Sale Chegirmalari' : '🔥 Flash Sale Скидки'}
              </h2>
              <span className="px-2 py-0.5 bg-orange-500 text-white font-black text-[10px] rounded-full">
                {formatCountdown(activeFlashSales[0]?.promotion.endAt)}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400">
              {isUz ? 'Vaqt va miqdor chegaralangan' : 'Ограниченное предложение'}
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            haptic.impact('light');
            onOpenFlashSales();
          }}
          className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-0.5"
        >
          <span>{isUz ? 'Barchasi' : 'Все'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Horizontal Carousel */}
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none snap-x -mx-4 px-4 sm:mx-0 sm:px-0 scroll-pl-4">
        {activeFlashSales.map(({ promotion, product, calculation, progressPercent, isSoldOut }) => {
          if (!product) return null;

          return (
            <div
              key={promotion.id}
              onClick={() => onSelectProduct && onSelectProduct(product)}
              className="w-40 sm:w-44 shrink-0 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 p-3 shadow-2xs hover:border-orange-300 dark:hover:border-orange-900/60 transition-all cursor-pointer flex flex-col justify-between snap-start"
            >
              <div>
                <div className="relative h-28 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 mb-2">
                  <img
                    src={product.image}
                    alt={product.name_uz}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                    <span className="px-1.5 py-0.5 bg-orange-600 text-white font-black text-[9px] rounded-md shadow-xs">
                      -{calculation.discountPercentage}%
                    </span>
                  </div>
                </div>

                <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                  {isUz ? product.name_uz : product.name_ru || product.name_uz}
                </h3>
                <p className="text-[10px] text-zinc-400">
                  {product.unit}
                </p>

                {/* Mini Stock Progress */}
                <div className="mt-2 space-y-0.5">
                  <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-orange-500 to-red-500 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(10, progressPercent))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 mt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] text-zinc-400 line-through truncate">
                    {formatMoney(calculation.originalPrice)}
                  </p>
                  <p className="text-xs font-black text-orange-600 dark:text-orange-500 truncate">
                    {formatMoney(calculation.discountedPrice)}
                  </p>
                </div>

                <button
                  onClick={(e) => handleAddToCart(product, promotion, e)}
                  disabled={isSoldOut}
                  className="p-2 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 disabled:bg-zinc-300 text-white rounded-xl shadow-xs active:scale-95 transition-all shrink-0"
                  aria-label={isUz ? "Savatga qo'shish" : 'В корзину'}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
        <div className="w-1 shrink-0" />
      </div>
    </div>
  );
};
