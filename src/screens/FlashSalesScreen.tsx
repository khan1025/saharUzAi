import React, { useState, useEffect } from 'react';
import {
  Flame,
  Clock,
  Zap,
  ShoppingBag,
  Percent,
  Sparkles,
  ChevronRight,
  ArrowLeft,
  Share2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../services/database';
import { promotionService } from '../services/promotionService';
import { Promotion, Product, PromotionCalculationResult } from '../types';
import { haptic } from '../utils/haptic';

interface FlashSalesScreenProps {
  onBack?: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const FlashSalesScreen: React.FC<FlashSalesScreenProps> = ({
  onBack,
  onSelectProduct,
}) => {
  const { language, addToCart, showToast } = useApp();
  const [flashSales, setFlashSales] = useState<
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
    setFlashSales(list);
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    const unsub = db.subscribe(() => {
      loadData();
    });

    return () => {
      clearInterval(interval);
      unsub();
    };
  }, []);

  const formatCountdown = (endISO: string) => {
    const end = new Date(endISO).getTime();
    const diff = Math.max(0, Math.floor((end - now) / 1000));
    const hours = Math.floor(diff / 3600);
    const minutes = Math.floor((diff % 3600) / 60);
    const seconds = diff % 60;

    const pad = (n: number) => (n < 10 ? '0' + n : n);
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  const handleAddToCart = (product: Product, promo: Promotion) => {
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
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24 animate-fade-in">
      {/* Top Navigation Bar */}
      <div className="sticky top-0 z-30 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={() => {
                haptic.impact('light');
                onBack();
              }}
              className="w-9 h-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 active:scale-95 transition-all"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-orange-100 dark:bg-orange-950/80 text-orange-600 rounded-xl">
              <Flame className="w-5 h-5 animate-pulse" />
            </span>
            <div>
              <h1 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 leading-tight">
                {isUz ? '🔥 Flash Sale & Chegirmalar' : '🔥 Flash Sale и Скидки'}
              </h1>
              <p className="text-[11px] text-zinc-500">
                {isUz ? 'Sahardan arzon narxlar!' : 'Утренние свежие скидки!'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1 bg-orange-50 dark:bg-orange-950/60 border border-orange-200 dark:border-orange-800 rounded-full text-orange-600 text-xs font-black">
          <Clock className="w-3.5 h-3.5" />
          <span>{isUz ? 'Vaqt chegaralangan' : 'Время ограничено'}</span>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="p-4">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-r from-orange-600 via-red-600 to-amber-600 p-6 text-white shadow-xl shadow-orange-600/20">
          <div className="relative z-10 space-y-2 max-w-xs">
            <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[10px] font-black uppercase tracking-wider">
              ⚡ SAHAR FLASH SALE
            </span>
            <h2 className="text-2xl font-black leading-tight">
              {isUz ? 'Katta Chegirmalar Vaqti Boshlandi!' : 'Время Больших Скидок Настало!'}
            </h2>
            <p className="text-xs text-white/90">
              {isUz
                ? 'Eng sara oziq-ovqat va yangi mahsulotlar 40% gacha arzon narxlarda. Shoshiling!'
                : 'Свежие продукты со скидкой до 40%. Успейте заказать!'}
            </p>
          </div>

          <div className="absolute right-[-20px] bottom-[-20px] opacity-20 pointer-events-none">
            <Flame className="w-48 h-48 text-white" />
          </div>
        </div>
      </div>

      {/* Flash Sale Items Grid */}
      <div className="px-4 space-y-4">
        {flashSales.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-12 text-center border border-zinc-200 dark:border-zinc-800">
            <Flame className="w-12 h-12 text-zinc-300 dark:text-zinc-700 mx-auto mb-3" />
            <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
              {isUz ? 'Hozirda faol Flash Sale aksiyalari yo‘q' : 'В данный момент активных акций нет'}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              {isUz ? 'Tez orada yangi chegirmalar e’lon qilinadi!' : 'Скоро появятся новые выгодные предложения!'}
            </p>
          </div>
        ) : (
          flashSales.map(({ promotion, product, calculation, progressPercent, isSoldOut }) => {
            if (!product) return null;
            const remainingTime = formatCountdown(promotion.endAt);

            return (
              <div
                key={promotion.id}
                className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm hover:border-orange-300 dark:hover:border-orange-900/60 transition-all flex flex-col sm:flex-row gap-4"
              >
                {/* Product Image + Badges */}
                <div className="relative w-full sm:w-36 h-40 sm:h-36 rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 shrink-0">
                  <img
                    src={product.image}
                    alt={product.name_uz}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute top-2 left-2 flex flex-col gap-1">
                    <span className="px-2 py-0.5 bg-orange-600 text-white font-black text-[10px] rounded-lg shadow-sm">
                      -{calculation.discountPercentage}%
                    </span>
                    {promotion.badgeTextUz && (
                      <span className="px-2 py-0.5 bg-black/70 backdrop-blur-xs text-white font-bold text-[9px] rounded-lg">
                        {isUz ? promotion.badgeTextUz : promotion.badgeTextRu || promotion.badgeTextUz}
                      </span>
                    )}
                  </div>
                </div>

                {/* Info and Actions */}
                <div className="flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-orange-600 dark:text-orange-400 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{isUz ? 'Tugashiga:' : 'До конца:'} {remainingTime}</span>
                      </span>

                      <span className="text-[11px] text-zinc-400">
                        {product.unit}
                      </span>
                    </div>

                    <h3
                      onClick={() => onSelectProduct && onSelectProduct(product)}
                      className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 mt-1 cursor-pointer hover:text-orange-600 transition-colors line-clamp-1"
                    >
                      {isUz ? product.name_uz : product.name_ru || product.name_uz}
                    </h3>
                    <p className="text-xs text-zinc-500 line-clamp-2 mt-0.5">
                      {isUz ? product.description_uz : product.description_ru || product.description_uz}
                    </p>
                  </div>

                  {/* Stock Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-zinc-500">
                        {isUz ? 'Sotildi:' : 'Продано:'} {promotion.usageCount || 0} / {promotion.usageLimit || 100}
                      </span>
                      <span className={progressPercent > 80 ? 'text-red-500' : 'text-orange-500'}>
                        {progressPercent > 80 ? (isUz ? '🔥 Shoshiling, tugamoqda!' : '🔥 Заканчивается!') : `${progressPercent}%`}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-linear-to-r from-orange-500 to-red-500 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(5, progressPercent))}%` }}
                      />
                    </div>
                  </div>

                  {/* Pricing and Add to Cart */}
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-zinc-400 line-through">
                        {calculation.originalPrice.toLocaleString()} UZS
                      </p>
                      <p className="text-lg font-black text-orange-600 dark:text-orange-500">
                        {calculation.discountedPrice.toLocaleString()} <span className="text-xs text-zinc-500">UZS</span>
                      </p>
                    </div>

                    <button
                      onClick={() => handleAddToCart(product, promotion)}
                      disabled={isSoldOut}
                      className="flex items-center gap-2 px-5 py-2.5 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 disabled:bg-zinc-300 dark:disabled:bg-zinc-800 text-white font-black text-xs rounded-2xl shadow-md shadow-orange-600/20 active:scale-95 transition-all"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>{isSoldOut ? (isUz ? 'Tugagan' : 'Распродано') : (isUz ? 'Savatga olish' : 'В корзину')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
