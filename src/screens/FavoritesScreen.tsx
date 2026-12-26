/**
 * SAHAR.UZ Professional Favorites (Sevimlilar) Screen
 * Central backend-synchronized favorites with price drop alerts,
 * category filtering, stock availability tracking, and bulk cart actions.
 * "Sahardan arzon narxlar!"
 */

import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { ProductCard } from '../components/product/ProductCard';
import { SwipeToDelete } from '../components/common/SwipeToDelete';
import { favoriteService } from '../services/favoriteService';
import { FavoriteDetailed, Product } from '../types';
import {
  Heart,
  ShoppingBag,
  ArrowRight,
  TrendingDown,
  Sparkles,
  Layers,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

export const FavoritesScreen: React.FC = () => {
  const {
    products,
    categories,
    favoriteIds,
    toggleFavorite,
    customer,
    language,
    formatMoney,
    addAllFavoritesToCart,
    navigate,
    t,
  } = useApp();

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [detailedFavorites, setDetailedFavorites] = useState<FavoriteDetailed[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const favoriteKey = useMemo(() => favoriteIds.join(','), [favoriteIds]);

  // Fetch detailed favorites data (with price drop info) from server/database
  useEffect(() => {
    let isMounted = true;
    if (!customer.id) return;
    setIsLoading(true);

    favoriteService
      .getFavoritesDetailed(customer.id)
      .then((data) => {
        if (isMounted) {
          setDetailedFavorites(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoading(false);
      });

    favoriteService.trackFavoriteAnalytics('favorites_opened', {
      customerId: customer.id,
      metadata: { count: favoriteIds.length },
    });

    return () => {
      isMounted = false;
    };
  }, [customer.id, favoriteKey]);

  // Compute all favorite products
  const favoriteProducts = useMemo(() => {
    return products.filter((p) => favoriteIds.includes(p.id));
  }, [products, favoriteIds]);

  // Price dropped products count
  const priceDroppedCount = useMemo(() => {
    return favoriteProducts.filter((p) => {
      const detailed = detailedFavorites.find((df) => df.productId === p.id);
      return (
        detailed?.hasPriceDropped ||
        (p.oldPrice && p.oldPrice > p.price) ||
        (p.old_price && p.old_price > p.price)
      );
    }).length;
  }, [favoriteProducts, detailedFavorites]);

  // Available vs out of stock
  const inStockCount = useMemo(() => {
    return favoriteProducts.filter(
      (p) =>
        p.is_available !== false &&
        p.inStock !== false &&
        (p.stock_quantity === undefined || p.stock_quantity > 0)
    ).length;
  }, [favoriteProducts]);

  // Extract categories present among favorite items
  const favoriteCategories = useMemo(() => {
    const catMap = new Map<string, { id: string; name: string; count: number }>();

    favoriteProducts.forEach((p) => {
      const catId = p.categoryId || p.category_id || 'other';
      const cat = categories.find((c) => c.id === catId);
      const catName = cat
        ? language === 'uz'
          ? cat.nameUz
          : cat.nameRu
        : language === 'uz'
        ? 'Boshqa'
        : 'Другое';

      if (!catMap.has(catId)) {
        catMap.set(catId, { id: catId, name: catName, count: 0 });
      }
      const item = catMap.get(catId)!;
      item.count += 1;
    });

    return Array.from(catMap.values());
  }, [favoriteProducts, categories, language]);

  // Filtered favorite products based on selected category pill
  const displayedProducts = useMemo(() => {
    if (selectedCategory === 'all') return favoriteProducts;
    if (selectedCategory === 'price_drops') {
      return favoriteProducts.filter((p) => {
        const detailed = detailedFavorites.find((df) => df.productId === p.id);
        return (
          detailed?.hasPriceDropped ||
          (p.oldPrice && p.oldPrice > p.price) ||
          (p.old_price && p.old_price > p.price)
        );
      });
    }
    return favoriteProducts.filter(
      (p) => (p.categoryId || p.category_id) === selectedCategory
    );
  }, [favoriteProducts, selectedCategory, detailedFavorites]);

  return (
    <div className="flex-1 flex flex-col pb-32">
      <Header title={t('favoritesTitle')} showSearch={false} />

      <main className="flex-1 px-4 py-3 space-y-3.5">
        {favoriteProducts.length > 0 ? (
          <>
            {/* Price Drop Highlight Banner */}
            {priceDroppedCount > 0 && (
              <div
                onClick={() => setSelectedCategory(selectedCategory === 'price_drops' ? 'all' : 'price_drops')}
                className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between shadow-2xs ${
                  selectedCategory === 'price_drops'
                    ? 'bg-amber-500 text-stone-950 border-amber-600'
                    : 'bg-linear-to-r from-amber-50 to-orange-50 border-amber-200/80 text-amber-950 hover:bg-amber-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl ${selectedCategory === 'price_drops' ? 'bg-stone-900 text-amber-400' : 'bg-amber-500 text-stone-950 shadow-xs'}`}>
                    <TrendingDown className="w-4 h-4 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="text-xs font-black tracking-tight flex items-center gap-1.5">
                      <span>{t('priceDroppedBadge')}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-amber-200/60 text-amber-900">
                        {priceDroppedCount}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-80 font-medium">
                      {language === 'uz'
                        ? `${priceDroppedCount} ta sevimli mahsulotingiz narxi arzonlashdi!`
                        : `Цены на ${priceDroppedCount} избранных товаров снизились!`}
                    </p>
                  </div>
                </div>

                <div className="text-xs font-bold underline shrink-0 ml-2">
                  {selectedCategory === 'price_drops'
                    ? (language === 'uz' ? 'Barchasi' : 'Все')
                    : (language === 'uz' ? 'Ko‘rish' : 'Смотреть')}
                </div>
              </div>
            )}

            {/* Category Filter Pills */}
            {favoriteCategories.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-4 px-4">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all ${
                    selectedCategory === 'all'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                  }`}
                >
                  {t('all')} ({favoriteProducts.length})
                </button>

                {favoriteCategories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all ${
                      selectedCategory === cat.id
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                    }`}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </div>
            )}

            {/* Top Bar Summary & Bulk Action Button */}
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-stone-800">
                  {displayedProducts.length} {language === 'uz' ? 'ta mahsulot' : 'товаров'}
                </span>
                {inStockCount < favoriteProducts.length && (
                  <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                    {inStockCount} {t('inStock')}
                  </span>
                )}
              </div>

              {inStockCount > 0 && (
                <button
                  id="add-all-favorites-btn"
                  onClick={addAllFavoritesToCart}
                  className="text-xs font-bold text-red-600 hover:text-white hover:bg-red-600 active:scale-95 flex items-center gap-1.5 bg-red-50 px-3.5 py-1.5 rounded-xl border border-red-200 shadow-2xs transition-all cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{t('addAllToCart')}</span>
                </button>
              )}
            </div>

            {/* Products Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
              {displayedProducts.map((product) => (
                <SwipeToDelete
                  key={product.id}
                  itemId={product.id}
                  scope="favorites"
                  actionWidth={76}
                  roundedClassName="rounded-2xl"
                  deleteLabel={language === 'uz' ? 'O‘chirish' : 'Удалить'}
                  successMessage={language === 'uz' ? 'Sevimlilardan olib tashlandi' : 'Удалено из избранного'}
                  onDelete={async (id) => {
                    await toggleFavorite(id);
                  }}
                  onUndo={async () => {
                    await toggleFavorite(product.id);
                  }}
                >
                  <ProductCard product={product} />
                </SwipeToDelete>
              ))}
            </div>

            {/* Informative Footer Note */}
            <div className="pt-4 pb-2 text-center">
              <p className="text-[11px] text-stone-400 font-medium">
                {language === 'uz'
                  ? '💡 Sevimlilaringiz SAHAR.UZ hisobingizga avtomatik saqlanadi va narxlar tushganda Telegram botimiz sizga xabar beradi.'
                  : '💡 Избранное автоматически сохраняется в вашем профиле, а наш бот уведомит о снижении цен.'}
              </p>
            </div>
          </>
        ) : (
          /* Empty Favorites State with Friendly Illustration */
          <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6 space-y-5">
            <div className="relative">
              {/* Decorative background glow rings */}
              <div className="w-28 h-28 rounded-full bg-linear-to-tr from-red-100 via-rose-50 to-amber-50 dark:from-red-950/40 dark:to-amber-950/20 text-red-500 flex items-center justify-center shadow-inner border border-red-200/50 dark:border-red-900/40 animate-pulse">
                <Heart className="w-14 h-14 stroke-[1.8] fill-red-500/10 text-red-500" />
              </div>
              <div className="absolute -bottom-1 -right-1 bg-amber-400 text-stone-900 p-2 rounded-full shadow-md animate-bounce">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="absolute -top-1 -left-1 bg-red-600 text-white p-1.5 rounded-full shadow-xs">
                <ShoppingBag className="w-3.5 h-3.5" />
              </div>
            </div>

            <div className="space-y-2 max-w-xs">
              <h2 className="text-lg font-black font-heading text-stone-900 dark:text-stone-100">
                {t('emptyFavoritesTitle')}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                {language === 'uz'
                  ? 'Sizga yoqqan mahsulotlarni yurakcha tugmasini bosib saqlab qo‘ying va narxi tushganda xabardor bo‘ling!'
                  : 'Добавляйте понравившиеся товары в избранное и следите за снижением цен!'}
              </p>
            </div>

            <button
              id="empty-fav-catalog-btn"
              type="button"
              onClick={() => navigate('catalog')}
              className="px-6 py-3 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-all cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{language === 'uz' ? 'Katalogni ko‘rish' : 'Перейти в каталог'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
