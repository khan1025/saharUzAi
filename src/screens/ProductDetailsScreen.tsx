import { StoreImage } from '../components/common/StoreImage';
import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Product, ProductVariant } from '../types';
import { formatUnit } from '../i18n/translations';
import {
  ArrowLeft,
  Heart,
  Plus,
  Minus,
  ShoppingBag,
  Star,
  CheckCircle2,
  AlertCircle,
  PackageCheck,
  Barcode,
  Scale,
  Package,
} from 'lucide-react';
import { ProductCard } from '../components/product/ProductCard';
import { haptic } from '../utils/haptic';
import { getProductDisplayName } from '../utils/productNameNormalizer';

interface ProductDetailsScreenProps {
  product: Product;
  onClose: () => void;
}

interface FlavorDef {
  key: string;
  nameUz: string;
  nameRu: string;
}

const LAYS_FLAVORS: FlavorDef[] = [
  { key: 'smetana_zelen', nameUz: 'Smetana-zelen', nameRu: 'Сметана и зелень' },
  { key: 'kok_piyoz', nameUz: 'Ko‘k piyoz', nameRu: 'Зеленый лук' },
  { key: 'pishloq', nameUz: 'Pishloq', nameRu: 'Сыр' },
  { key: 'shashlik', nameUz: 'Shashlik', nameRu: 'Шашлык' },
  { key: 'smetana_piyoz', nameUz: 'Smetana-piyoz', nameRu: 'Сметана и лук' },
  { key: 'rifleniy_losos', nameUz: 'Rifleniy Losos v slivochnom souse', nameRu: 'Рифленый Лосось в сливочном соусе' },
];

export const ProductDetailsScreen: React.FC<ProductDetailsScreenProps> = ({
  product,
  onClose,
}) => {
  const {
    language,
    formatMoney,
    getItemQuantity,
    addToCart,
    toggleFavorite,
    isFavorite,
    products,
    cartItemsCount,
    cashbackRate,
    navigate,
    t,
  } = useApp();

  const isLaysMaster = product.id === 'prod-lays-master';
  const hasVariants = Boolean(
    product.has_variants ||
    product.hasVariants ||
    (Array.isArray(product.variants) && product.variants.length > 0)
  );

  // Truly weighted produce (kartoshka, sabzi, piyoz, tarozili meva-sabzavot/go'sht)
  const isWeighted = Boolean(
    (product.is_weighted ||
      product.isWeighted ||
      product.sale_unit === 'kg' ||
      product.unit === 'kg') &&
      !hasVariants
  );

  // 1. LAY'S CHIPSLARI VARIANT LOGIC (2-Step: Weight + 6 Flavors)
  const laysWeights = useMemo(() => {
    if (Array.isArray(product.available_weights) && product.available_weights.length > 0) {
      return product.available_weights;
    }
    if (Array.isArray(product.availableWeights) && product.availableWeights.length > 0) {
      return product.availableWeights;
    }
    return ['20 g', '50 g', '70 g', '140 g', '225 g'];
  }, [product]);

  const [laysWeight, setLaysWeight] = useState<string>(() => {
    if (!isLaysMaster) return '';
    if (Array.isArray(product.variants)) {
      const firstInStock = product.variants.find((v) => v.isAvailable && v.stockQuantity > 0);
      if (firstInStock?.weight) return firstInStock.weight;
    }
    return laysWeights[0] || '20 g';
  });

  const [laysFlavorKey, setLaysFlavorKey] = useState<string>(() => {
    if (!isLaysMaster) return '';
    if (Array.isArray(product.variants)) {
      const matched = product.variants.find(
        (v) => v.weight === laysWeight && v.isAvailable && v.stockQuantity > 0
      );
      if (matched?.flavor) {
        const foundDef = LAYS_FLAVORS.find((f) => f.nameUz.toLowerCase() === matched.flavor?.toLowerCase());
        if (foundDef) return foundDef.key;
      }
    }
    return LAYS_FLAVORS[0].key;
  });

  // 2. GENERAL MASTER PRODUCT VARIANT SELECTION (Coca-Cola, Fanta, Pepsi, Chococream, etc.)
  const [selectedVariantId, setSelectedVariantId] = useState<string>(() => {
    if (!hasVariants || isLaysMaster) return '';
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      const firstInStock = product.variants.find((v) => v.isAvailable && v.stockQuantity > 0);
      return firstInStock ? firstInStock.id : product.variants[0].id;
    }
    return '';
  });

  // Active Variant resolution
  const activeVariant: ProductVariant | undefined = useMemo(() => {
    if (!hasVariants || !Array.isArray(product.variants) || product.variants.length === 0) {
      return undefined;
    }
    if (isLaysMaster) {
      const currentFlavorDef = LAYS_FLAVORS.find((f) => f.key === laysFlavorKey);
      if (!currentFlavorDef) return undefined;
      return product.variants.find((v) => {
        const matchWeight = v.weight === laysWeight;
        const matchFlavor =
          v.flavor === currentFlavorDef.nameUz ||
          v.flavorRu === currentFlavorDef.nameRu ||
          (v.variantName && v.variantName.toLowerCase().includes(currentFlavorDef.nameUz.toLowerCase()));
        return matchWeight && matchFlavor;
      });
    }
    return product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  }, [isLaysMaster, hasVariants, product.variants, laysFlavorKey, laysWeight, selectedVariantId]);

  // 3. WEIGHTED PRODUCE SELECTION (0.5 kg, 1 kg, 1.5 kg, 2 kg, 3 kg)
  const weightedPresetOptions = [0.5, 1, 1.5, 2, 3];
  const [weightedQty, setWeightedKg] = useState<number>(1);

  // 4. STANDARD QUANTITY STEPPER (1, 2, 3...)
  const currentCartQty = getItemQuantity(product.id, activeVariant?.id);
  const [localQty, setLocalQty] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  React.useEffect(() => {
    setActiveImageIndex(0);
    setLocalQty(1);
    setWeightedKg(1);
  }, [product.id, activeVariant?.id]);
  const favorite = isFavorite(product.id);

  const title = getProductDisplayName(product, language);
  const description =
    language === 'uz'
      ? product.descriptionUz || product.description_uz || 'SAHAR.UZ sifatli va kafolatlangan mahsuloti.'
      : product.descriptionRu || product.description_ru || 'Качественный и сертифицированный продукт SAHAR.UZ.';

  const unitText = formatUnit(product.sale_unit || product.unit || 'dona', language);

  // Stock & Out of stock calculations
  const isVariantPending = hasVariants && (!activeVariant || activeVariant.status === 'pending');
  const isVariantOutOfStock = hasVariants && Boolean(activeVariant && (activeVariant.stockQuantity <= 0 || activeVariant.status === 'out_of_stock'));
  const isVariantAvailable = hasVariants && Boolean(activeVariant && activeVariant.stockQuantity > 0 && activeVariant.status !== 'pending');

  const isOutOfStock = hasVariants
    ? !isVariantAvailable
    : product.status === 'out_of_stock' ||
      (product.stock_quantity !== undefined && product.stock_quantity <= 0) ||
      (product.stockQuantity !== undefined && product.stockQuantity <= 0) ||
      product.is_available === false ||
      product.inStock === false;

  // Current Unit Price
  const baseUnitPrice = hasVariants
    ? activeVariant?.price || product.min_variant_price || product.price
    : product.price;

  // Effective Total for Add to Cart
  const currentTotal = isWeighted
    ? Math.round(baseUnitPrice * weightedQty)
    : baseUnitPrice * localQty;

  const effectiveOldPrice = product.oldPrice ?? product.old_price;
  const discountPercent =
    effectiveOldPrice && effectiveOldPrice > baseUnitPrice
      ? Math.round(((effectiveOldPrice - baseUnitPrice) / effectiveOldPrice) * 100)
      : product.discount_percent || null;

  const outOfStockText = isVariantPending
    ? (language === 'uz' ? 'Hozircha mavjud emas' : 'Пока нет в наличии')
    : isVariantOutOfStock
    ? (language === 'uz' ? 'Omborda qolmagan' : 'Нет на складе')
    : (language === 'uz' ? 'Hozirda sotuvda mavjud emas' : 'Временно нет в наличии');

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    haptic.impact('medium');
    const finalQty = isWeighted ? weightedQty : localQty;
    addToCart(product, finalQty, activeVariant);
  };

  const gallery = Array.from(new Set([activeVariant?.image, product.image, ...(product.images ?? [])]
    .filter((src): src is string => typeof src === 'string' && !!src.trim())));
  const index = activeImageIndex < gallery.length ? activeImageIndex : 0;
  const displayImage = gallery[index];

  // Similar products in same category
  const similarProducts = products
    .filter((p) => (p.categoryId === product.categoryId || p.category_id === product.category_id) && p.id !== product.id && !p.is_variant_child)
    .slice(0, 3);
  const fallbackSimilar = similarProducts.length >= 3 ? similarProducts : products.filter((p) => p.id !== product.id && !p.is_variant_child).slice(0, 3);

  // Packaging badge text
  const packageDisplayLabel = useMemo(() => {
    if (product.weight_volume_display) {
      return `1 ${unitText} — ${product.weight_volume_display}`;
    }
    if (product.net_volume) {
      return `1 ${unitText} — ${product.net_volume} ${product.net_volume_unit === 'ml' ? 'ml' : 'L'}`;
    }
    if (product.net_weight) {
      return `1 ${unitText} — ${product.net_weight} ${product.net_weight_unit || 'g'}`;
    }
    if (product.items_per_package) {
      return `1 ${unitText} (${product.items_per_package} dona)`;
    }
    return `1 ${unitText}`;
  }, [product, unitText]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-center items-end sm:items-center animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 w-full max-w-md max-h-[95vh] sm:rounded-3xl rounded-t-[32px] overflow-hidden flex flex-col shadow-2xl animate-in slide-in-from-bottom duration-300">
        
        {/* Top Navigation Bar: [← Back] [♡ Favorite] [🛒 Cart] */}
        <div className="sticky top-0 z-20 px-4 py-3 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md flex items-center justify-between border-b border-stone-100 dark:border-stone-800">
          <button
            onClick={() => {
              haptic.impact('light');
              onClose();
            }}
            className="w-9 h-9 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 active:scale-95 flex items-center justify-center text-stone-700 dark:text-stone-300 cursor-pointer transition-transform"
            aria-label="Orqaga"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
            {product.categorySlug || 'Mahsulot'}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                haptic.impact('light');
                toggleFavorite(product.id);
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                favorite
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
              aria-label="Sevimlilar"
            >
              <Heart className={`w-5 h-5 ${favorite ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>

            <button
              onClick={() => {
                haptic.impact('light');
                onClose();
                navigate('cart');
              }}
              className="w-9 h-9 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 active:scale-95 flex items-center justify-center text-stone-700 dark:text-stone-300 relative cursor-pointer"
              aria-label="Savat"
            >
              <ShoppingBag className="w-5 h-5" />
              {cartItemsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-stone-900 shadow-xs">
                  {cartItemsCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          
          {/* Main Product Image */}
          <div className="relative aspect-square w-full rounded-3xl bg-stone-50 dark:bg-stone-800/50 flex items-center justify-center overflow-hidden border border-stone-100 dark:border-stone-800">
            <StoreImage
              src={displayImage}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain object-center transition-transform duration-300 hover:scale-105"
            />

            {/* Discount Badge */}
            {discountPercent && discountPercent > 0 && (
              <div className="absolute top-3 left-3 bg-red-600 text-white text-xs font-black px-2.5 py-1 rounded-xl shadow-md">
                -{discountPercent}%
              </div>
            )}

            {/* Out of Stock Overlay */}
            {isOutOfStock && (
              <div className="absolute inset-0 bg-stone-900/50 backdrop-blur-2xs flex items-center justify-center p-4">
                <span className="bg-stone-900/90 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-md border border-white/20">
                  {outOfStockText}
                </span>
              </div>
            )}

            {gallery.length > 1 && (
              <div className="absolute bottom-1 flex max-w-full overflow-x-auto rounded-full bg-white/90">
                {gallery.map((src, idx) => (
                  <button key={src} type="button" onClick={() => setActiveImageIndex(idx)}
                    className="grid w-10 h-10 shrink-0 place-items-center"
                    aria-current={index === idx ? 'true' : undefined}
                    aria-label={(language === 'uz' ? 'Rasm ' : 'Фото ') + (idx + 1)}>
                    <span className={index === idx ? 'rounded-full w-2 h-2 bg-red-600' : 'rounded-full w-2 h-2 bg-stone-400'} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Header Info: Title, Rating, Package Specification */}
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black font-heading text-stone-900 dark:text-white leading-tight">
              {title}
            </h1>

            <div className="flex items-center gap-2 text-xs text-stone-500 pt-0.5 flex-wrap">
              {typeof product.rating === 'number' && product.rating > 0 && (
                <>
                  <span className="flex items-center gap-1 font-bold text-amber-500 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>{product.rating.toFixed(1)}</span>
                  </span>
                  {typeof product.reviewsCount === 'number' && product.reviewsCount > 0 && (
                    <span>({product.reviewsCount} ta baho)</span>
                  )}
                  <span>·</span>
                </>
              )}

              {/* Exact Packaging / Unit Indicator */}
              <span className="inline-flex items-center gap-1 font-bold text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded-md">
                <Package className="w-3 h-3 text-stone-400" />
                <span>
                  {hasVariants && activeVariant
                    ? activeVariant.variantName
                    : packageDisplayLabel}
                </span>
              </span>

              {activeVariant?.barcode && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-500 bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded">
                    <Barcode className="w-3 h-3 text-stone-400" />
                    <span>{activeVariant.barcode}</span>
                  </span>
                </>
              )}
            </div>

            {/* Price Box & Cashback Tag */}
            <div className="flex items-baseline gap-2 pt-2 flex-wrap">
              {isVariantPending ? (
                <span className="text-lg font-bold text-stone-500 italic">
                  {language === 'uz' ? 'Narx kutilmoqda' : 'Цена уточняется'}
                </span>
              ) : (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black font-heading text-red-600">
                    {formatMoney(currentTotal)}
                  </span>
                  {isWeighted && (
                    <span className="text-xs font-semibold text-stone-500">
                      ({formatMoney(baseUnitPrice)} / kg)
                    </span>
                  )}
                </div>
              )}

              {!isVariantPending && effectiveOldPrice && effectiveOldPrice > baseUnitPrice && (
                <span className="text-sm font-semibold text-stone-400 line-through">
                  {formatMoney(isWeighted ? Math.round(effectiveOldPrice * weightedQty) : effectiveOldPrice * localQty)}
                </span>
              )}

              {(product.cashback_percent ?? cashbackRate) > 0 && (
                <span className="ml-auto inline-flex items-center gap-0.5 bg-amber-50 text-amber-900 text-[10px] font-black px-2 py-0.5 rounded-md border border-amber-200/80 tabular-nums">
                  <span className="text-amber-500">👑</span>
                  <span>+{product.cashback_percent ?? cashbackRate}% keshbek</span>
                </span>
              )}
            </div>

            {/* Live Stock Status Indicator */}
            {hasVariants && activeVariant && (
              <div className="pt-1 flex items-center gap-2">
                {activeVariant.stockQuantity > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/80">
                    <PackageCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{language === 'uz' ? `Omborda mavjud: ${activeVariant.stockQuantity} dona` : `В наличии: ${activeVariant.stockQuantity} шт`}</span>
                  </span>
                ) : activeVariant.status === 'pending' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200">
                    <AlertCircle className="w-3.5 h-3.5 text-stone-400" />
                    <span>{language === 'uz' ? 'Ushbu variant hozircha mavjud emas' : 'Этот вариант пока недоступен'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200/80">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                    <span>{language === 'uz' ? 'Omborda tugagan' : 'Закончился на складе'}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* ======================================================== */}
          {/* OPTION 1: LAY'S MASTER PRODUCT 2-STEP VARIANT SELECTOR   */}
          {/* ======================================================== */}
          {isLaysMaster && (
            <div className="space-y-4 pt-2 border-t border-stone-100 dark:border-stone-800">
              {/* STEP 1: Gramm / Hajm Tanlash */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-stone-700 dark:text-stone-300">
                    {language === 'uz' ? '1. Hajm / Gramm tanlang:' : '1. Выберите вес:'}
                  </span>
                  <span className="text-[11px] font-bold text-red-600">
                    {laysWeight}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {laysWeights.map((wt) => {
                    const isSelected = laysWeight === wt;
                    const hasStockForWeight = (product.variants || []).some(
                      (v) => v.weight === wt && v.isAvailable && v.stockQuantity > 0
                    );

                    return (
                      <button
                        key={wt}
                        type="button"
                        onClick={() => {
                          haptic.selection();
                          setLaysWeight(wt);
                        }}
                        className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center relative ${
                          isSelected
                            ? 'border-red-600 bg-red-600 text-white shadow-xs'
                            : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-800 dark:text-stone-200 hover:border-red-300'
                        }`}
                      >
                        <div>{wt}</div>
                        {hasStockForWeight && !isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 absolute top-1 right-1" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 2: 6 Standart Ta'm Tanlash */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-stone-700 dark:text-stone-300">
                    {language === 'uz' ? '2. Ta’mni tanlang (6 ta ta’m):' : '2. Выберите вкус (6 вкусов):'}
                  </span>
                  <span className="text-[11px] font-medium text-stone-500">
                    {language === 'uz' ? 'Barcha gramm uchun bir xil' : 'Для всех размеров'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {LAYS_FLAVORS.map((flavorDef) => {
                    const isSelected = laysFlavorKey === flavorDef.key;
                    const variantForThis = (product.variants || []).find((v) => {
                      const matchW = v.weight === laysWeight;
                      const matchF =
                        v.flavor === flavorDef.nameUz ||
                        v.flavorRu === flavorDef.nameRu ||
                        (v.variantName && v.variantName.toLowerCase().includes(flavorDef.nameUz.toLowerCase()));
                      return matchW && matchF;
                    });

                    const inStock = Boolean(variantForThis && variantForThis.stockQuantity > 0 && variantForThis.status !== 'pending');
                    const isPending = !variantForThis || variantForThis.status === 'pending';

                    return (
                      <button
                        key={flavorDef.key}
                        type="button"
                        onClick={() => {
                          haptic.selection();
                          setLaysFlavorKey(flavorDef.key);
                        }}
                        className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[68px] relative ${
                          isSelected
                            ? 'border-red-600 bg-red-50/70 dark:bg-red-950/30 ring-1 ring-red-600 shadow-2xs'
                            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:border-red-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1 w-full">
                          <span className={`text-xs font-bold leading-tight ${isSelected ? 'text-red-700 dark:text-red-400' : 'text-stone-800 dark:text-stone-200'}`}>
                            {language === 'uz' ? flavorDef.nameUz : flavorDef.nameRu}
                          </span>
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-0.5" />
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px]">
                          {inStock ? (
                            <>
                              <span className="font-extrabold text-stone-900 dark:text-white">
                                {formatMoney(variantForThis!.price)}
                              </span>
                              <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                                {language === 'uz' ? `${variantForThis!.stockQuantity} ta` : `${variantForThis!.stockQuantity} шт`}
                              </span>
                            </>
                          ) : isPending ? (
                            <span className="text-[10px] text-stone-400 italic">
                              {language === 'uz' ? 'Mavjud emas' : 'Недоступно'}
                            </span>
                          ) : (
                            <span className="text-[10px] text-rose-600 font-medium">
                              {language === 'uz' ? 'Qolmagan' : 'Закончился'}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* OPTION 2: GENERAL MASTER PRODUCTS (Coca-Cola, Fanta, etc)*/}
          {/* ======================================================== */}
          {hasVariants && !isLaysMaster && Array.isArray(product.variants) && (
            <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-stone-700 dark:text-stone-300">
                  {language === 'uz' ? 'Variantni tanlang:' : 'Выберите вариант:'}
                </span>
                <span className="text-[11px] font-bold text-red-600">
                  {activeVariant?.variantName}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {product.variants.map((v) => {
                  const isSelected = activeVariant?.id === v.id;
                  const inStock = v.isAvailable && v.stockQuantity > 0;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        haptic.selection();
                        setSelectedVariantId(v.id);
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between relative ${
                        isSelected
                          ? 'border-red-600 bg-red-50/70 dark:bg-red-950/30 ring-1 ring-red-600 shadow-2xs'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:border-red-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1 w-full">
                        <span className={`text-xs font-bold leading-tight ${isSelected ? 'text-red-700 dark:text-red-400' : 'text-stone-800 dark:text-stone-200'}`}>
                          {v.variantName}
                        </span>
                        {isSelected && (
                          <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-0.5" />
                        )}
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="font-extrabold text-stone-900 dark:text-white">
                          {formatMoney(v.price)}
                        </span>
                        {inStock ? (
                          <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                            {language === 'uz' ? `${v.stockQuantity} dona` : `${v.stockQuantity} шт`}
                          </span>
                        ) : (
                          <span className="text-[10px] text-rose-500 font-medium">
                            {language === 'uz' ? 'Qolmagan' : 'Закончился'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* OPTION 3: TRULY WEIGHTED PRODUCE (Kartoshka, Sabzi, etc) */}
          {/* ======================================================== */}
          {isWeighted && (
            <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-stone-700 dark:text-stone-300 flex items-center gap-1">
                  <Scale className="w-3.5 h-3.5 text-stone-500" />
                  <span>{language === 'uz' ? 'Vaznni tanlang (kg):' : 'Выберите вес (кг):'}</span>
                </span>
                <span className="text-[11px] font-bold text-red-600">
                  {weightedQty} kg ({formatMoney(baseUnitPrice * weightedQty)})
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {weightedPresetOptions.map((wt) => {
                  const isSelected = weightedQty === wt;
                  return (
                    <button
                      key={wt}
                      type="button"
                      onClick={() => {
                        haptic.selection();
                        setWeightedKg(wt);
                      }}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        isSelected
                          ? 'border-red-600 bg-red-600 text-white shadow-xs'
                          : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-800 dark:text-stone-200 hover:border-red-300'
                      }`}
                    >
                      {wt} kg
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* OPTION 4: STANDARD PACKAGED PRODUCTS (Dona / Pachka / etc)*/}
          {/* (NO FAKE 0.5kg/1kg/2kg WEIGHT BUTTONS!)                   */}
          {/* ======================================================== */}
          {!hasVariants && !isWeighted && (
            <div className="py-2 px-3 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-stone-500" />
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                  {language === 'uz' ? 'Qadoq va sotuv birligi:' : 'Упаковка и единица:'}
                </span>
              </div>
              <span className="text-xs font-extrabold text-stone-900 dark:text-white bg-white dark:bg-stone-800 px-2.5 py-1 rounded-xl border border-stone-200/80 dark:border-stone-700">
                {packageDisplayLabel}
              </span>
            </div>
          )}

          {/* Mahsulot haqida (Description & Trust Badges) */}
          <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <h3 className="font-bold text-xs text-stone-900 dark:text-stone-100">
              {language === 'uz' ? 'Mahsulot haqida' : 'О товаре'}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {description}
            </p>

            <div className="flex items-center gap-3 pt-1 flex-wrap text-[11px] text-stone-700 dark:text-stone-300 font-semibold">
              <span className="flex items-center gap-1 text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5 fill-emerald-100 text-emerald-600" />
                <span>{language === 'uz' ? 'Sifat kafolati' : 'Гарантия качества'}</span>
              </span>
              <span className="flex items-center gap-1 text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5 fill-emerald-100 text-emerald-600" />
                <span>{language === 'uz' ? 'Tezkor yetkazib berish' : 'Быстрая доставка'}</span>
              </span>
            </div>
          </div>

          {currentCartQty > 0 && (
            <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">
              {language === 'uz' ? 'Savatda bor' : 'Уже в корзине'} · {currentCartQty} {isWeighted ? 'kg' : ''}
            </p>
          )}
          {/* Miqdori Stepper (Customized for Weighted vs Packaged) */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
              {isWeighted
                ? language === 'uz' ? 'Umumiy og‘irligi' : 'Общий вес'
                : language === 'uz' ? 'Qo‘shish miqdori' : 'Добавить'}
            </span>

            {isWeighted ? (
              /* Fractional Stepper for weighted produce (0.5 kg steps) */
              <div className="flex items-center gap-2 bg-stone-100 dark:bg-stone-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    haptic.impact('light');
                    setWeightedKg(Math.max(0.5, Number((weightedQty - 0.5).toFixed(1))));
                  }}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-stone-700 hover:bg-stone-200 active:scale-90 flex items-center justify-center font-bold text-stone-800 dark:text-white shadow-2xs cursor-pointer"
                  aria-label="Kamaytirish"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-[48px] text-center font-black text-sm text-stone-900 dark:text-white">
                  {weightedQty} kg
                </span>
                <button
                  type="button"
                  onClick={() => {
                    haptic.impact('light');
                    setWeightedKg(Math.min(50, Number((weightedQty + 0.5).toFixed(1))));
                  }}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-stone-700 hover:bg-stone-200 active:scale-90 flex items-center justify-center font-bold text-stone-800 dark:text-white shadow-2xs cursor-pointer"
                  aria-label="Ko‘paytirish"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              /* Standard Piece/Pack Stepper */
              <div className="flex items-center gap-3 bg-stone-100 dark:bg-stone-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    haptic.impact('light');
                    setLocalQty(Math.max(1, localQty - 1));
                  }}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-stone-700 hover:bg-stone-200 active:scale-90 flex items-center justify-center font-bold text-stone-800 dark:text-white shadow-2xs cursor-pointer"
                  aria-label="Kamaytirish"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-[24px] text-center font-black text-sm text-stone-900 dark:text-white">
                  {localQty}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    haptic.impact('light');
                    const maxAllowed = activeVariant ? (activeVariant.stockQuantity || 99) : 99;
                    setLocalQty(Math.min(maxAllowed, localQty + 1));
                  }}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-stone-700 hover:bg-stone-200 active:scale-90 flex items-center justify-center font-bold text-stone-800 dark:text-white shadow-2xs cursor-pointer"
                  aria-label="Ko‘paytirish"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Large Red CTA button */}
          <div className="pt-2">
            <button
              id="details-add-to-cart-btn"
              onClick={() => {
                handleAddToCart();
                onClose();
              }}
              disabled={isOutOfStock}
              className={`w-full h-12 text-white rounded-2xl font-black text-sm shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isOutOfStock
                  ? 'bg-stone-300 dark:bg-stone-700 cursor-not-allowed text-stone-500 shadow-none'
                  : 'bg-red-600 hover:bg-red-700 active:scale-[0.98] shadow-red-600/30'
              }`}
            >
              <ShoppingBag className="w-4 h-4 stroke-[2.2]" />
              <span>
                {isOutOfStock
                  ? outOfStockText
                  : language === 'uz'
                  ? `Savatga qo‘shish (${formatMoney(currentTotal)})`
                  : `В корзину (${formatMoney(currentTotal)})`}
              </span>
            </button>
          </div>

          {/* O'xshash mahsulotlar 3-column grid */}
          <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <h3 className="font-bold text-xs text-stone-900 dark:text-stone-100">
              {language === 'uz' ? 'O‘xshash mahsulotlar' : 'Похожие товары'}
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {fallbackSimilar.map((simProd) => (
                <ProductCard key={simProd.id} product={simProd} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
