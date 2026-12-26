import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  ShoppingBag,
  Plus,
  Minus,
  Check,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FrequentPurchasedProduct, Product } from '../types';
import { reorderService } from '../services/reorderService';

interface FrequentPurchasesSectionProps {
  onProductClick?: (productId: string) => void;
  className?: string;
}

export const FrequentPurchasesSection: React.FC<FrequentPurchasesSectionProps> = ({
  onProductClick,
  className = '',
}) => {
  const {
    t,
    formatMoney,
    language,
    customer,
    orders,
    cart,
    addToCart,
    updateCartQuantity,
    showToast,
  } = useApp();

  const [frequentItems, setFrequentItems] = useState<FrequentPurchasedProduct[]>([]);

  useEffect(() => {
    const items = reorderService.getFrequentPurchases(customer.id, 8);
    setFrequentItems(items);
  }, [orders, customer.id]);

  if (frequentItems.length === 0) {
    return null;
  }

  const getItemCartQuantity = (productId: string): number => {
    const found = cart.find(
      (ci) => ci.productId === productId || ci.product_id === productId
    );
    return found ? found.quantity : 0;
  };

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Section Header */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
            <RotateCcw className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900 font-heading">
              {t('frequentPurchasesTitle')}
            </h3>
            <p className="text-[10px] text-stone-500 font-medium">
              {t('frequentPurchasesSubtitle')}
            </p>
          </div>
        </div>
      </div>

      {/* Horizontal Carousel */}
      <div className="flex gap-3 overflow-x-auto pb-2 pt-1 no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
        {frequentItems.map(({ product, purchaseCount }) => {
          const inCartQty = getItemCartQuantity(product.id);
          const name = language === 'uz' ? (product.nameUz || product.name_uz) : (product.nameRu || product.name_ru);
          const stock = product.stockQuantity !== undefined ? product.stockQuantity : (product.stock_quantity !== undefined ? product.stock_quantity : 100);
          const isOutOfStock = product.is_available === false || stock <= 0;

          return (
            <div
              key={product.id}
              onClick={() => onProductClick?.(product.id)}
              className="w-40 sm:w-44 shrink-0 bg-white rounded-2xl p-3 border border-stone-200 shadow-2xs flex flex-col justify-between cursor-pointer hover:border-red-300 transition-all group"
            >
              {/* Product Visual */}
              <div className="relative aspect-square rounded-xl bg-stone-50 overflow-hidden mb-2">
                <img
                  src={product.image}
                  alt={name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  referrerPolicy="no-referrer"
                />

                {/* Repeat badge */}
                <div className="absolute top-1.5 left-1.5 bg-stone-900/80 backdrop-blur-xs text-amber-400 text-[9px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-1">
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>{purchaseCount}×</span>
                </div>

                {product.oldPrice && product.price < product.oldPrice && (
                  <div className="absolute top-1.5 right-1.5 bg-red-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md">
                    %
                  </div>
                )}
              </div>

              {/* Title & Info */}
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-stone-900 line-clamp-2 leading-tight">
                  {name}
                </h4>
                <div className="text-[10px] text-stone-400 font-medium">
                  {product.unit}
                </div>

                {/* Price */}
                <div className="pt-0.5">
                  <div className="text-xs font-black text-stone-900">
                    {formatMoney(product.price)}
                  </div>
                  {product.oldPrice && (
                    <div className="text-[10px] text-stone-400 line-through">
                      {formatMoney(product.oldPrice)}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-2.5 pt-2 border-t border-stone-100" onClick={(e) => e.stopPropagation()}>
                {isOutOfStock ? (
                  <button
                    disabled
                    className="w-full py-1.5 bg-stone-100 text-stone-400 text-[11px] font-bold rounded-xl"
                  >
                    {t('outOfStockWarning')}
                  </button>
                ) : inCartQty > 0 ? (
                  <div className="flex items-center justify-between bg-stone-100 p-0.5 rounded-xl border border-stone-200">
                    <button
                      onClick={() => updateCartQuantity(product.id, inCartQty - 1)}
                      className="w-7 h-7 rounded-lg bg-white text-stone-700 hover:bg-stone-50 flex items-center justify-center font-bold text-xs shadow-2xs"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-bold text-stone-900 px-1">
                      {inCartQty}
                    </span>
                    <button
                      onClick={() => updateCartQuantity(product.id, inCartQty + 1)}
                      className="w-7 h-7 rounded-lg bg-white text-stone-700 hover:bg-stone-50 flex items-center justify-center font-bold text-xs shadow-2xs"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      addToCart(product);
                      showToast(`${name} ${t('inCart')}`, 'success');
                    }}
                    className="w-full py-1.5 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold rounded-xl flex items-center justify-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addToCart')}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
