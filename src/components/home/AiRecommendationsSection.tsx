import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { recommendationEngine, RecommendedProduct } from '../../services/recommendationEngine';
import { ProductCard } from '../product/ProductCard';
import { Sparkles, Zap, ArrowRight, ShoppingCart, Plus, Check } from 'lucide-react';

interface AiRecommendationsSectionProps {
  onProductClick?: (productId: string) => void;
}

export const AiRecommendationsSection: React.FC<AiRecommendationsSectionProps> = ({
  onProductClick,
}) => {
  const { products, openProductDetails, addToCart, getItemQuantity, formatMoney, language, t } = useApp();
  const [recommendations, setRecommendations] = useState<RecommendedProduct[]>([]);

  useEffect(() => {
    // Generate AI recommendations non-blockingly during idle time to keep UI responsive
    let idleHandle: any = null;
    let timerHandle: any = null;

    const generate = () => {
      const recs = recommendationEngine.getRecommendations(6);
      setRecommendations(recs);
    };

    if (typeof (window as any).requestIdleCallback === 'function') {
      idleHandle = (window as any).requestIdleCallback(generate, { timeout: 400 });
    } else {
      timerHandle = setTimeout(generate, 120);
    }

    return () => {
      if (idleHandle && typeof (window as any).cancelIdleCallback === 'function') {
        (window as any).cancelIdleCallback(idleHandle);
      }
      if (timerHandle) {
        clearTimeout(timerHandle);
      }
    };
  }, [products]);

  if (recommendations.length === 0) return null;

  return (
    <section aria-label="AI Tavsiyalar" className="space-y-3 pt-1">
      {/* Section Header with Smart AI Badge */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-linear-to-tr from-purple-600 via-indigo-600 to-red-500 text-white flex items-center justify-center shadow-md">
            <Sparkles className="w-4 h-4 fill-white" />
          </div>
          <div>
            <h3 className="font-heading font-black text-sm text-stone-900 flex items-center gap-1.5">
              <span>{language === 'uz' ? 'Siz uchun AI Tavsiyalar' : 'AI Рекомендации для вас'}</span>
              <span className="px-1.5 py-0.2 bg-purple-100 text-purple-700 text-[9px] font-black rounded-md border border-purple-200">
                SMART
              </span>
            </h3>
            <p className="text-[10px] text-stone-400 font-medium">
              {language === 'uz'
                ? 'Xarid va qiziqishlaringiz asosida saralangan'
                : 'Подобрано на основе ваших покупок и интересов'}
            </p>
          </div>
        </div>
      </div>

      {/* Horizontal Scroll / Grid of recommended items */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
        {recommendations.map(({ product, reasonUz, reasonRu, badgeType }) => {
          const qty = getItemQuantity(product.id);
          const isAdded = qty > 0;

          return (
            <div
              key={product.id}
              className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col justify-between group relative"
            >
              {/* Contextual Smart Badge */}
              <div className="px-2 py-1 bg-purple-50 border-b border-purple-100 flex items-center gap-1 text-[9px] font-extrabold text-purple-700 truncate">
                <Sparkles className="w-2.5 h-2.5 shrink-0 fill-purple-600" />
                <span className="truncate">{language === 'uz' ? reasonUz : reasonRu}</span>
              </div>

              {/* Product Image & Info */}
              <div
                onClick={() => {
                  recommendationEngine.trackView(product.id);
                  if (onProductClick) onProductClick(product.id);
                  else openProductDetails(product);
                }}
                className="p-2.5 cursor-pointer flex-1 flex flex-col"
              >
                <div className="w-full aspect-square rounded-xl bg-stone-50 overflow-hidden mb-2 relative flex items-center justify-center">
                  <img
                    src={product.image}
                    alt={product.name_uz || product.nameUz}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  {product.cashback_percent && product.cashback_percent > 0 && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-emerald-500 text-white text-[9px] font-black rounded-md shadow-xs">
                      +{product.cashback_percent}% ball
                    </span>
                  )}
                </div>

                <div className="text-[11px] font-bold text-stone-900 group-hover:text-red-600 line-clamp-2 leading-tight">
                  {language === 'uz' ? product.name_uz || product.nameUz : product.name_ru || product.nameRu}
                </div>

                <div className="mt-auto pt-2 flex items-baseline gap-1.5">
                  <span className="text-xs font-black font-mono text-stone-900">
                    {formatMoney(product.price)}
                  </span>
                  {product.old_price && product.old_price > product.price && (
                    <span className="text-[9px] line-through text-stone-400 font-mono">
                      {formatMoney(product.old_price)}
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Add To Cart Button */}
              <div className="p-2 pt-0">
                <button
                  onClick={() => {
                    addToCart(product, 1);
                    recommendationEngine.trackView(product.id);
                  }}
                  className={`w-full py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all active:scale-95 shadow-2xs ${
                    isAdded
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 hover:border-red-600'
                  }`}
                >
                  {isAdded ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{qty} ta savatda</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('addToCart')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
