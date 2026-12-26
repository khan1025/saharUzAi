import React from 'react';
import {
  X,
  Package,
  CheckCircle2,
  AlertTriangle,
  ShoppingBag,
  Sparkles,
  Percent,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { bundleService } from '../../services/bundleService';
import { ProductBundle, BundleValidationResult, Product } from '../../types';
import { haptic } from '../../utils/haptic';

interface BundleDetailModalProps {
  bundle: ProductBundle;
  isOpen: boolean;
  onClose: () => void;
  onSelectProduct?: (product: Product) => void;
}

export const BundleDetailModal: React.FC<BundleDetailModalProps> = ({
  bundle,
  isOpen,
  onClose,
  onSelectProduct,
}) => {
  const { language, addBundleToCart, showToast } = useApp();
  const isUz = language === 'uz';

  if (!isOpen) return null;

  const validation: BundleValidationResult | null = bundleService.validateBundle(bundle.id);
  const profitStats = bundleService.calculateBundleProfit(bundle);

  const handleAddToCart = () => {
    haptic.impact('medium');
    addBundleToCart(bundle, 1);
    showToast(
      isUz
        ? `📦 ${bundle.nameUz} to‘plami savatga qo‘shildi!`
        : `📦 Набор ${bundle.nameRu || bundle.nameUz} добавлен в корзину!`,
      'success'
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Top Image Banner */}
        <div className="relative h-48 sm:h-56 bg-zinc-100 dark:bg-zinc-800 shrink-0">
          <img
            src={bundle.image}
            alt={bundle.nameUz}
            className="w-full h-full object-cover"
          />
          <button
            onClick={onClose}
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/70 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-3 left-3 flex items-center gap-2">
            <span className="px-3 py-1 bg-indigo-600 text-white text-xs font-black rounded-full shadow-md">
              -{profitStats.savingsPercent}% {isUz ? 'TEJAM' : 'СКИДКА'}
            </span>
            {bundle.badgeUz && (
              <span className="px-3 py-1 bg-black/70 backdrop-blur-md text-white text-xs font-bold rounded-full">
                {isUz ? bundle.badgeUz : bundle.badgeRu || bundle.badgeUz}
              </span>
            )}
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-5 flex-1">
          <div>
            <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">
              {isUz ? bundle.nameUz : bundle.nameRu || bundle.nameUz}
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              {isUz ? bundle.descriptionUz : bundle.descriptionRu || bundle.descriptionUz}
            </p>
          </div>

          {/* Included Products List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              {isUz ? 'To‘plam tarkibidagi mahsulotlar:' : 'Состав набора:'}
            </h3>

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl p-3 border border-zinc-200/60 dark:border-zinc-700/60">
              {bundle.items.map((item, idx) => {
                const prod = item.product;
                return (
                  <div
                    key={idx}
                    className="py-2 flex items-center justify-between gap-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-3">
                      {prod?.image && (
                        <img
                          src={prod.image}
                          alt={prod.name_uz}
                          className="w-10 h-10 rounded-xl object-cover bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shrink-0"
                        />
                      )}
                      <div>
                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {isUz ? prod?.name_uz : prod?.name_ru || prod?.name_uz || `Mahsulot #${item.productId}`}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {item.quantity} {prod?.unit || 'dona'} × {(prod?.price || 0).toLocaleString()} UZS
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">
                      {((prod?.price || 0) * item.quantity).toLocaleString()} UZS
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stock Status Notice */}
          {validation && !validation.isAllInStock && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-2xl flex items-center gap-2 text-red-700 dark:text-red-300 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
              <span>
                {isUz
                  ? 'To‘plam tarkibidagi ayrim mahsulotlar zaxirada yetarli emas'
                  : 'Некоторые товары из набора временно отсутствуют'}
              </span>
            </div>
          )}

          {/* Savings Calculation Summary */}
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-emerald-900 dark:text-emerald-300">
              <span>{isUz ? 'Alohida xarid qilinsa:' : 'По отдельности:'}</span>
              <span className="line-through text-zinc-400 font-semibold">
                {profitStats.originalTotal.toLocaleString()} UZS
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {isUz ? 'Sizning umumiy tejamkorligingiz:' : 'Ваша чистая выгода:'}
              </span>
              <span>+{profitStats.totalSavings.toLocaleString()} UZS</span>
            </div>
          </div>
        </div>

        {/* Footer Checkout Bar */}
        <div className="p-4 bg-zinc-50 dark:bg-zinc-850 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] text-zinc-500 font-medium">
              {isUz ? 'To‘plam maxsus narxi:' : 'Специальная цена набора:'}
            </p>
            <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
              {bundle.bundlePrice.toLocaleString()} <span className="text-xs font-bold text-zinc-500">UZS</span>
            </p>
          </div>

          <button
            onClick={handleAddToCart}
            disabled={validation ? !validation.isValid : false}
            className="flex-1 py-3.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-zinc-300 dark:disabled:bg-zinc-800 text-white font-black text-sm rounded-2xl shadow-lg shadow-indigo-600/20 active:scale-95 transition-all flex items-center justify-center gap-2"
          >
            <ShoppingBag className="w-5 h-5" />
            <span>{isUz ? 'To‘plamni savatga olish' : 'Купить набор'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
