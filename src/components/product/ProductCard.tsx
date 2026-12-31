import React from 'react';
import { Heart, Plus, Minus, Trash2, ShoppingBag, Package, Star, ChevronRight } from 'lucide-react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatUnit } from '../../i18n/translations';
import { getProductDisplayName } from '../../utils/productNameNormalizer';
import { packInfo, storeOffer } from '../../utils/storeOffer';
import { StoreImage } from '../common/StoreImage';

interface ProductCardProps { product: Product; layout?: 'grid' | 'horizontal' }

export const ProductCard: React.FC<ProductCardProps> = ({ product, layout = 'grid' }) => {
  const { language, formatMoney, getItemQuantity, addToCart, updateCartQuantity,
    toggleFavorite, isFavorite, openProductDetails, t } = useApp();
  const uz = language === 'uz';
  const favorite = isFavorite(product.id);
  const title = getProductDisplayName(product, language);
  const { first, price, old, options, count, weighted, available } = storeOffer(product);
  const quantity = getItemQuantity(product.id);
  const comparison = price && !weighted ? packInfo(product, price, first) : undefined;
  const sale = available && old && price && old > price ? Math.round(100 * (old - price) / old) : 0;
  const label = comparison ? comparison.size + ' ' + comparison.unit :
    first?.variantName || product.weight_volume_display || product.weightVolumeDisplay ||
    product.weight_volume || '1 ' + formatUnit(weighted ? 'kg' : product.sale_unit || product.unit, language);
  const badge = uz ? product.badgeUz : product.badgeRu;
  const show = () => openProductDetails(product);
  const atLimit = quantity + 1 > Math.min(product.stock_quantity ?? 99, product.stockQuantity ?? 99, 99);
  const choose = options || weighted;
  const unavailable = uz ? 'Mavjud emas' : 'Нет в наличии';
  const photo = first?.image || (product.image_verification_status !== 'MISSING' ? product.image || product.images?.[0] : undefined);
  return (
    <article id={`product-card-${product.id}`} className={`sahar-card group ${layout === 'horizontal' ? 'sahar-row' : ''}`}>
      <div className="sahar-photo">
        <StoreImage src={photo} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer"
          className="h-full w-full object-contain p-2" fallback={<Package className="size-10 opacity-45" strokeWidth={1.3} />} />
        {!available && <span className="sahar-sale">{unavailable}</span>}
        {available && (sale > 0 || badge) && <span className={sale ? 'sahar-sale' : 'sahar-tag'}>
          {sale ? '−' + sale + '%' : badge}
        </span>}
        <button type="button" className="sahar-heart" aria-pressed={favorite}
          aria-label={(uz ? 'Yoqtirishlar' : 'Избранное') + ' · ' + title}
          onClick={() => toggleFavorite(product.id)}>
          <Heart key={String(favorite)} size={17} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="sahar-copy">
        <h3><button type="button" className="sahar-title" onClick={show}>{title}</button></h3>
        <div className="flex items-center justify-between gap-1 text-[11px] text-stone-600 dark:text-stone-300">
          <span className="[overflow-wrap:anywhere]">{label}</span>
          {!!product.rating && product.rating > 0 && product.rating <= 5 &&
            <span className="inline-flex items-center gap-1 font-semibold"><Star size={11} fill="#d79825" stroke="none"/>{product.rating.toFixed(1)}</span>}
        </div>
        <div className="mt-auto pt-2 tabular-nums">
          <div className="sahar-price">{price && price > 0 ? <>
            {options && count > 1 && !uz && 'от '}{formatMoney(price)}{options && count > 1 && uz && ' dan'}
          </> : unavailable}</div>
          {sale > 0 && old && <del className="block text-[11px] text-stone-500 dark:text-stone-400">{formatMoney(old)}</del>}
          {comparison && comparison.per !== price &&
            <div className="text-[11px] text-stone-600 dark:text-stone-300">≈ {formatMoney(comparison.per)} / {comparison.base}</div>}
        </div>
        <div className="sahar-action">
          {!available ? <button type="button" onClick={show}>{uz ? 'Batafsil' : 'Подробнее'}<ChevronRight size={14}/></button>
            : choose ? <button id={`choose-variants-btn-${product.id}`} type="button" onClick={show}>
              {weighted ? (uz ? 'Vazn tanlash' : 'Выбрать вес') : (uz ? 'Variantlar' : 'Варианты')}<ChevronRight size={15}/>
            </button> : quantity > 0 ? <div className="sahar-step">
              <button aria-label={(uz ? 'Kamaytirish' : 'Уменьшить') + ' · ' + title} type="button"
                onClick={() => updateCartQuantity(product.id, Math.max(0, quantity - 1))}>{quantity <= 1 ? <Trash2 size={15}/> : <Minus size={16}/>}</button>
              <span aria-live="polite" className="font-bold"><span key={quantity} className="block store-price-update">{quantity}</span></span>
              <button aria-label={(uz ? 'Ko‘paytirish' : 'Увеличить') + ' · ' + title} disabled={atLimit} type="button"
                onClick={() => updateCartQuantity(product.id, quantity + 1)}><Plus size={16}/></button>
            </div> : <button id={`add-to-cart-btn-${product.id}`} type="button" aria-label={t('addToCart') + ' · ' + title}
              onClick={() => addToCart(product,1)}><ShoppingBag size={15}/>{uz ? 'Savatga' : 'В корзину'}</button>}
        </div>
      </div>
    </article>
  );
};
