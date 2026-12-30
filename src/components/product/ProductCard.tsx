import React, { useState, useEffect } from 'react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatUnit } from '../../i18n/translations';
import { Heart, Plus, Sparkles, Package, ShoppingBag } from 'lucide-react';
import { QuantityControl } from './QuantityControl';
import { haptic } from '../../utils/haptic';
import { getProductDisplayName } from '../../utils/productNameNormalizer';

interface ProductCardProps {
  product: Product;
  layout?: 'grid' | 'horizontal';
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  layout = 'grid',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [product.image]);

  const {
    language,
    formatMoney,
    getItemQuantity,
    addToCart,
    updateCartQuantity,
    toggleFavorite,
    isFavorite,
    openProductDetails,
    t,
  } = useApp();

  const quantity = getItemQuantity(product.id);
  const favorite = isFavorite(product.id);
  const title = getProductDisplayName(product, language);
  const unitText = formatUnit(product.unit, language);
  const hasVariants = Boolean(
    product.has_variants ||
      product.hasVariants ||
      (Array.isArray(product.variants) && product.variants.length > 0)
  );
  const displayPrice = hasVariants
    ? product.min_variant_price || product.minVariantPrice || product.price
    : product.price;

  const effectiveOldPrice = product.oldPrice ?? product.old_price;
  const discountPercent =
    effectiveOldPrice && effectiveOldPrice > displayPrice
      ? Math.round(((effectiveOldPrice - displayPrice) / effectiveOldPrice) * 100)
      : null;

  const imageSrc =
    product.image || (product.images && product.images[0]) || '';

  const isOutOfStock =
    product.status === 'out_of_stock' ||
    (product.stock_quantity !== undefined && product.stock_quantity <= 0) ||
    (product.stockQuantity !== undefined && product.stockQuantity <= 0) ||
    product.is_available === false ||
    product.inStock === false;

  const outOfStockText = language === 'uz' ? 'Mavjud emas' : 'Нет в наличии';

  const subtitleLabel = hasVariants
    ? language === 'uz'
      ? 'Assortiment'
      : 'Ассортимент'
    : product.weight_volume_display ||
      (product.brand ? `${product.brand} · 1 ${unitText}` : `1 ${unitText}`);

  const hasValidRating =
    typeof product.rating === 'number' && Number.isFinite(product.rating) && product.rating > 0;

  if (layout === 'horizontal') {
    return (
      <div
        id={`product-card-${product.id}`}
        onClick={() => openProductDetails(product)}
        className="bg-white dark:bg-stone-900 rounded-2xl p-3 border border-stone-200/80 dark:border-stone-800 shadow-2xs hover:shadow-md transition-all flex items-center gap-3 cursor-pointer group active:scale-[0.99]"
      >
        <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-stone-50 dark:bg-stone-800 shrink-0 flex items-center justify-center">
          {!imgError && imageSrc && product.image_verification_status !== 'MISSING' ? (
            <img
              src={imageSrc}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-400 p-1 text-center select-none">
              <Package className="w-6 h-6 text-stone-300 mb-0.5" />
              <span className="text-[8px] font-bold text-stone-400">SAHAR.UZ</span>
            </div>
          )}
          {discountPercent && discountPercent > 0 && !isOutOfStock && (
            <span className="absolute top-1 left-1 bg-red-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md tabular-nums">
              -{discountPercent}%
            </span>
          )}
          {isOutOfStock && (
            <span className="absolute inset-0 bg-stone-900/60 flex items-center justify-center text-white text-[10px] font-bold text-center px-1">
              {outOfStockText}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-stone-400 truncate">
            {subtitleLabel}
          </div>
          <h4 className="text-xs font-bold text-stone-800 dark:text-stone-100 line-clamp-2 leading-snug">
            {title}
          </h4>
          <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
            <span className="text-sm font-extrabold text-red-600 font-heading tabular-nums">
              {formatMoney(displayPrice)} {hasVariants ? (language === 'uz' ? 'dan' : 'от') : ''}
            </span>
            {!hasVariants && effectiveOldPrice && effectiveOldPrice > displayPrice && (
              <span className="text-[11px] text-stone-400 line-through tabular-nums">
                {formatMoney(effectiveOldPrice)}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-end gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              haptic.impact('light');
              toggleFavorite(product.id);
            }}
            className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
              favorite ? 'text-red-600 bg-red-50' : 'text-stone-300 hover:text-red-500'
            }`}
            aria-label={(language === 'uz' ? 'Yoqtirishlar' : 'Избранное') + ' · ' + title}
          >
            <Heart className={`w-4 h-4 ${favorite ? 'fill-red-600' : ''}`} />
          </button>

          {hasVariants ? (
            <button
              type="button"
              onClick={() => {
                haptic.impact('light');
                openProductDetails(product);
              }}
              className="px-3 py-1.5 min-h-[36px] bg-red-600 hover:bg-red-700 active:scale-90 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{language === 'uz' ? 'Variantlar' : 'Варианты'}</span>
            </button>
          ) : isOutOfStock ? (
            <span className="px-2.5 py-1.5 bg-stone-100 text-stone-400 text-xs font-semibold rounded-xl border border-stone-200/80">
              {outOfStockText}
            </span>
          ) : quantity > 0 ? (
            <QuantityControl
              quantity={quantity}
              onIncrement={() => {
                haptic.impact('light');
                updateCartQuantity(product.id, quantity + 1);
              }}
              onDecrement={() => {
                haptic.impact('light');
                updateCartQuantity(product.id, quantity - 1);
              }}
              size="sm"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                haptic.impact('medium');
                addToCart(product, 1);
              }}
              className="px-3 py-1.5 min-h-[36px] bg-red-600 hover:bg-red-700 active:scale-90 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addToCart')}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      id={`product-card-${product.id}`}
      onClick={() => openProductDetails(product)}
      className="bg-white dark:bg-stone-900 rounded-2xl p-2 sm:p-2.5 border border-stone-200/80 dark:border-stone-800 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between cursor-pointer group active:scale-[0.99] relative min-w-0 w-full overflow-hidden"
    >
      {/* Image container */}
      <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-stone-50 dark:bg-stone-800/60 mb-1.5 flex items-center justify-center">
        {!imgError && imageSrc && product.image_verification_status !== 'MISSING' ? (
          <img
            src={imageSrc}
            alt={title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-400 p-2 text-center select-none">
            <Package className="w-8 h-8 text-stone-300 mb-1" />
            <span className="text-[9px] font-bold text-stone-400 tracking-wider">SAHAR.UZ</span>
          </div>
        )}

        {/* Favorite heart button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            haptic.impact('light');
            toggleFavorite(product.id);
          }}
          className={`absolute top-1 right-1 w-8 h-8 rounded-full backdrop-blur-xs flex items-center justify-center transition-all active:scale-75 z-10 cursor-pointer ${
            favorite
              ? 'bg-white text-red-600 shadow-xs'
              : 'bg-white/85 text-stone-400 hover:text-red-500 hover:bg-white'
          }`}
          aria-label={(language === 'uz' ? 'Yoqtirishlar' : 'Избранное') + ' · ' + title}
        >
          <Heart className={`w-4 h-4 ${favorite ? 'fill-red-600' : ''}`} />
        </button>

        {/* Discount or Real Badge */}
        <div className="absolute top-1.5 left-1.5 flex flex-col gap-0.5 z-10 max-w-[calc(100%-38px)]">
          {discountPercent && discountPercent > 0 && !isOutOfStock ? (
            <span className="bg-red-600 text-white text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-xs tabular-nums">
              -{discountPercent}%
            </span>
          ) : product.badgeUz && !isOutOfStock ? (
            <span className="bg-amber-500 text-stone-950 text-[9px] font-black px-1.5 py-0.5 rounded-md shadow-xs flex items-center gap-0.5 truncate">
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{language === 'uz' ? product.badgeUz : product.badgeRu}</span>
            </span>
          ) : null}
        </div>

        {/* Out of stock overlay */}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-stone-950/45 backdrop-blur-[1px] flex items-center justify-center z-10 p-1 text-center">
            <span className="bg-stone-900/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-lg shadow-sm border border-white/20">
              {outOfStockText}
            </span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 flex flex-col justify-between min-w-0">
        <div className="space-y-0.5">
          <h3 className="text-[11px] sm:text-xs font-bold text-stone-900 dark:text-stone-100 line-clamp-2 min-h-[28px] sm:min-h-[32px] leading-snug group-hover:text-red-600 transition-colors break-words">
            {title}
          </h3>
          <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] text-stone-400 font-medium">
            <span className="truncate">{subtitleLabel}</span>
            {hasValidRating && (
              <span className="flex items-center gap-0.5 shrink-0 text-stone-500 font-bold tabular-nums">
                <span className="text-amber-500">★</span>
                <span>{Number(product.rating).toFixed(1)}</span>
              </span>
            )}
          </div>
        </div>

        <div className="mt-1.5 pt-1.5 border-t border-stone-100 dark:border-stone-800 min-w-0">
          {/* Price + Compact Add Button row matching clean supermarket mockup */}
          {hasVariants ? (
            <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-baseline gap-1 flex-wrap">
                <span className="text-xs sm:text-sm font-black text-red-600 font-heading tracking-tight leading-none tabular-nums">
                  {formatMoney(displayPrice)} {language === 'uz' ? 'dan' : 'от'}
                </span>
              </div>
              <button
                id={`choose-variants-btn-${product.id}`}
                type="button"
                onClick={() => {
                  haptic.impact('light');
                  openProductDetails(product);
                }}
                className="w-full h-8 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-[10px] font-black rounded-xl shadow-xs transition-all flex items-center justify-center gap-1 cursor-pointer px-1.5"
              >
                <ShoppingBag className="w-3 h-3 stroke-[2.2] shrink-0" />
                <span className="truncate">{language === 'uz' ? 'Variantlar' : 'Варианты'}</span>
              </button>
            </div>
          ) : isOutOfStock ? (
            <div className="space-y-1">
              <div className="text-xs font-bold text-stone-400 tabular-nums">{formatMoney(displayPrice)}</div>
              <button
                type="button"
                disabled
                className="w-full h-7 bg-stone-100 dark:bg-stone-800 text-stone-400 text-[9.5px] font-bold rounded-lg border border-stone-200/80 dark:border-stone-700 cursor-not-allowed flex items-center justify-center"
              >
                <span>{outOfStockText}</span>
              </button>
            </div>
          ) : quantity > 0 ? (
            <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-baseline gap-1 flex-wrap">
                <span className="text-xs sm:text-sm font-black text-red-600 font-heading tracking-tight leading-none tabular-nums">
                  {formatMoney(displayPrice)}
                </span>
                {effectiveOldPrice && effectiveOldPrice > displayPrice && (
                  <span className="text-[9px] sm:text-[10px] text-stone-400 line-through tabular-nums">
                    {formatMoney(effectiveOldPrice)}
                  </span>
                )}
              </div>
              <QuantityControl
                quantity={quantity}
                onIncrement={() => {
                  haptic.impact('light');
                  updateCartQuantity(product.id, quantity + 1);
                }}
                onDecrement={() => {
                  haptic.impact('light');
                  updateCartQuantity(product.id, quantity - 1);
                }}
                size="sm"
                className="w-full h-8"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
              <div className="min-w-0 flex flex-col">
                <span className="text-xs sm:text-sm font-black text-red-600 font-heading tracking-tight leading-tight tabular-nums [overflow-wrap:anywhere]">
                  {formatMoney(displayPrice)}
                </span>
                {effectiveOldPrice && effectiveOldPrice > displayPrice && (
                  <span className="text-[9px] sm:text-[10px] text-stone-400 line-through leading-tight tabular-nums [overflow-wrap:anywhere]">
                    {formatMoney(effectiveOldPrice)}
                  </span>
                )}
              </div>

              <button
                id={`add-to-cart-btn-${product.id}`}
                type="button"
                onClick={() => {
                  haptic.impact('medium');
                  addToCart(product, 1);
                }}
                className="w-11 h-11 rounded-full bg-red-600 hover:bg-red-700 active:scale-90 text-white shadow-sm shadow-red-600/25 transition-all flex items-center justify-center cursor-pointer shrink-0"
                aria-label={t('addToCart') + ' · ' + title}
              >
                <Plus className="w-4 h-4 stroke-[2.8]" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
