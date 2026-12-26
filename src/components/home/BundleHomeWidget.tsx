import React, { useState, useEffect } from 'react';
import { Package, ChevronRight, ShoppingBag, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../services/database';
import { bundleService } from '../../services/bundleService';
import { ProductBundle, Product } from '../../types';
import { BundleDetailModal } from '../bundles/BundleDetailModal';
import { haptic } from '../../utils/haptic';

interface BundleHomeWidgetProps {
  onOpenBundles: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const BundleHomeWidget: React.FC<BundleHomeWidgetProps> = ({
  onOpenBundles,
  onSelectProduct,
}) => {
  const { language, addBundleToCart, showToast, formatMoney } = useApp();
  const [bundles, setBundles] = useState<ProductBundle[]>([]);
  const [selectedBundle, setSelectedBundle] = useState<ProductBundle | null>(null);
  const isUz = language === 'uz';

  const loadData = () => {
    const list = db.getActiveProductBundles();
    setBundles((prev) => {
      if (prev.length === list.length && prev[0]?.id === list[0]?.id) {
        return prev;
      }
      return list;
    });
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => loadData());
    return () => unsub();
  }, []);

  if (bundles.length === 0) return null;

  const handleQuickAdd = (bundle: ProductBundle, e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.impact('medium');
    addBundleToCart(bundle, 1);
    showToast(
      isUz
        ? `📦 ${bundle.nameUz} to‘plami savatga qo‘shildi!`
        : `📦 Набор ${bundle.nameRu || bundle.nameUz} добавлен в корзину!`,
      'success'
    );
  };

  return (
    <div className="py-2 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="p-1.5 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 rounded-xl">
            <Package className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
              {isUz ? '📦 Foydali To‘plamlar (Komplektlar)' : '📦 Выгодные Наборы и Комплекты'}
            </h2>
            <p className="text-[10px] text-zinc-400">
              {isUz ? 'Birgalikda 25% gacha arzonroq' : 'Вместе дешевле до 25%'}
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            haptic.impact('light');
            onOpenBundles();
          }}
          className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-0.5"
        >
          <span>{isUz ? 'Barchasi' : 'Все'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Horizontal Carousel */}
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none snap-x -mx-4 px-4 sm:mx-0 sm:px-0 scroll-pl-4">
        {bundles.map((bundle) => {
          const profitStats = bundleService.calculateBundleProfit(bundle);
          const validation = bundleService.validateBundle(bundle.id);

          return (
            <div
              key={bundle.id}
              onClick={() => {
                haptic.impact('light');
                setSelectedBundle(bundle);
              }}
              className="w-[230px] sm:w-60 shrink-0 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 p-3 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-900/60 transition-all cursor-pointer flex flex-col justify-between snap-start"
            >
              <div>
                <div className="relative h-28 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 mb-2">
                  <img
                    src={bundle.image}
                    alt={bundle.nameUz}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                    <span className="px-1.5 py-0.5 bg-indigo-600 text-white font-black text-[9px] rounded-md shadow-xs">
                      -{profitStats.savingsPercent}% {isUz ? 'TEJAM' : 'СКИДКА'}
                    </span>
                  </div>
                </div>

                <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                  {isUz ? bundle.nameUz : bundle.nameRu || bundle.nameUz}
                </h3>
                <p className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">
                  {bundle.items.length} {isUz ? 'xil mahsulot jamlangan' : 'товаров в наборе'}
                </p>
              </div>

              <div className="pt-2 mt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] text-zinc-400 line-through truncate">
                    {formatMoney(profitStats.originalTotal)}
                  </p>
                  <p className="text-xs font-black text-indigo-600 dark:text-indigo-400 truncate">
                    {formatMoney(bundle.bundlePrice)}
                  </p>
                </div>

                <button
                  onClick={(e) => handleQuickAdd(bundle, e)}
                  disabled={validation ? !validation.isValid : false}
                  className="p-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-zinc-300 text-white rounded-xl shadow-xs active:scale-95 transition-all shrink-0"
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

      {selectedBundle && (
        <BundleDetailModal
          bundle={selectedBundle}
          isOpen={Boolean(selectedBundle)}
          onClose={() => setSelectedBundle(null)}
          onSelectProduct={onSelectProduct}
        />
      )}
    </div>
  );
};
