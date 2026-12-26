import React, { useState, useEffect } from 'react';
import {
  Package,
  ArrowLeft,
  Sparkles,
  ShoppingBag,
  Percent,
  CheckCircle2,
  ChevronRight,
  AlertTriangle,
  Flame,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../services/database';
import { bundleService } from '../services/bundleService';
import { ProductBundle, BundleValidationResult, Product } from '../types';
import { BundleDetailModal } from '../components/bundles/BundleDetailModal';
import { haptic } from '../utils/haptic';

interface BundlesScreenProps {
  onBack?: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const BundlesScreen: React.FC<BundlesScreenProps> = ({
  onBack,
  onSelectProduct,
}) => {
  const { language, addBundleToCart, showToast } = useApp();
  const [bundles, setBundles] = useState<ProductBundle[]>([]);
  const [selectedBundle, setSelectedBundle] = useState<ProductBundle | null>(null);
  const isUz = language === 'uz';

  const loadData = () => {
    setBundles(db.getActiveProductBundles());
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      loadData();
    });
    return () => unsub();
  }, []);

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
            <span className="p-1.5 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 rounded-xl">
              <Package className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 leading-tight">
                {isUz ? '📦 Foydali Komplektlar & To‘plamlar' : '📦 Выгодные Наборы и Комплекты'}
              </h1>
              <p className="text-[11px] text-zinc-500">
                {isUz ? 'Barchasi birgalikda arzonroq!' : 'Вместе дешевле!'}
              </p>
            </div>
          </div>
        </div>

        <span className="px-3 py-1 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-full text-indigo-600 text-xs font-black">
          {bundles.length} {isUz ? 'ta to‘plam' : 'наборов'}
        </span>
      </div>

      {/* Hero Banner */}
      <div className="p-4">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-r from-indigo-600 via-blue-600 to-sky-600 p-6 text-white shadow-xl shadow-indigo-600/20">
          <div className="relative z-10 space-y-2 max-w-xs">
            <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[10px] font-black uppercase tracking-wider">
              🎁 MAXSUS PAKETLAR
            </span>
            <h2 className="text-2xl font-black leading-tight">
              {isUz ? 'Tayyor To‘plamlar Bilan Vaqt va Pulni Tejang!' : 'Экономьте Время и Деньги с Наборами!'}
            </h2>
            <p className="text-xs text-white/90">
              {isUz
                ? 'Nonushta, kechki ovqat va oilaviy ratsion uchun maxsus jamlangan to‘plamlar.'
                : 'Готовые наборы для завтрака, ужина и всей семьи со скидкой.'}
            </p>
          </div>

          <div className="absolute right-[-15px] bottom-[-15px] opacity-20 pointer-events-none">
            <Package className="w-48 h-48 text-white" />
          </div>
        </div>
      </div>

      {/* Bundles Grid */}
      <div className="px-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        {bundles.length === 0 ? (
          <div className="col-span-2 bg-white dark:bg-zinc-900 rounded-3xl p-12 text-center border border-zinc-200 dark:border-zinc-800">
            <Package className="w-12 h-12 text-zinc-300 dark:text-zinc-700 mx-auto mb-3" />
            <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
              {isUz ? 'Hozircha faol to‘plamlar mavjud emas' : 'В данный момент активных наборов нет'}
            </p>
          </div>
        ) : (
          bundles.map((bundle) => {
            const validation = bundleService.validateBundle(bundle.id);
            const profitStats = bundleService.calculateBundleProfit(bundle);

            return (
              <div
                key={bundle.id}
                onClick={() => {
                  haptic.impact('light');
                  setSelectedBundle(bundle);
                }}
                className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm hover:border-indigo-300 dark:hover:border-indigo-900/60 transition-all cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  {/* Image container */}
                  <div className="relative h-44 bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <img
                      src={bundle.image}
                      alt={bundle.nameUz}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-3 left-3 flex flex-col gap-1">
                      <span className="px-2.5 py-1 bg-indigo-600 text-white font-black text-xs rounded-xl shadow-md">
                        -{profitStats.savingsPercent}% {isUz ? 'TEJAM' : 'СКИДКА'}
                      </span>
                      {bundle.badgeUz && (
                        <span className="px-2.5 py-1 bg-black/70 backdrop-blur-md text-white font-bold text-[10px] rounded-xl">
                          {isUz ? bundle.badgeUz : bundle.badgeRu || bundle.badgeUz}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 space-y-3">
                    <div>
                      <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 line-clamp-1 group-hover:text-indigo-600 transition-colors">
                        {isUz ? bundle.nameUz : bundle.nameRu || bundle.nameUz}
                      </h3>
                      <p className="text-xs text-zinc-500 line-clamp-2 mt-0.5">
                        {isUz ? bundle.descriptionUz : bundle.descriptionRu || bundle.descriptionUz}
                      </p>
                    </div>

                    {/* Included mini products pill list */}
                    <div className="p-2.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl space-y-1 text-xs">
                      <p className="text-[10px] font-extrabold text-zinc-500 uppercase tracking-wider">
                        {isUz ? 'Tarkib:' : 'В комплекте:'} ({bundle.items.length} ta mahsulot)
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {bundle.items.slice(0, 3).map((item, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-zinc-800 dark:text-zinc-200 text-[10px] font-semibold rounded-lg"
                          >
                            {item.quantity}x {item.product?.name_uz || `Mahsulot #${item.productId}`}
                          </span>
                        ))}
                        {bundle.items.length > 3 && (
                          <span className="px-2 py-0.5 bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-[10px] font-bold rounded-lg">
                            +{bundle.items.length - 3} ta yana
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pricing & Add button footer */}
                <div className="p-4 pt-0 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2 mt-2">
                  <div>
                    <p className="text-xs text-zinc-400 line-through">
                      {profitStats.originalTotal.toLocaleString()} UZS
                    </p>
                    <p className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                      {bundle.bundlePrice.toLocaleString()} <span className="text-xs font-bold text-zinc-500">UZS</span>
                    </p>
                  </div>

                  <button
                    onClick={(e) => handleQuickAdd(bundle, e)}
                    disabled={validation ? !validation.isValid : false}
                    className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-zinc-300 dark:disabled:bg-zinc-800 text-white font-black text-xs rounded-xl shadow-md shadow-indigo-600/20 active:scale-95 transition-all"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>{isUz ? 'Savatga' : 'В корзину'}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bundle Detail Modal */}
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
