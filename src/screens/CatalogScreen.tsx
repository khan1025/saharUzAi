import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { ProductCard } from '../components/product/ProductCard';
import { CatalogScreenSkeleton } from '../components/catalog/CatalogScreenSkeleton';
import { Search, SlidersHorizontal, ArrowUpDown, X } from 'lucide-react';
import { haptic } from '../utils/haptic';
import { searchStore } from '../utils/storeSearch';

type FilterType = 'all' | 'discount' | 'popular' | 'price';

const filters = new WeakMap<object, {
  category: string | null; subcat: string; type: FilterType; ascending: boolean;
  query: string; min: string; max: string; stock: boolean;
}>();

export const CatalogScreen: React.FC = () => {
  const {
    lifecyclePhase,
    categories,
    products,
    selectedCategoryId,
    setSelectedCategoryId,
    screenParams,
    language,
    t,
  } = useApp();

  const saved = filters.get(screenParams);
  const initialCat = saved ? saved.category : screenParams?.categoryId ?? selectedCategoryId ?? null;
  const [activeCategory, setActiveCategory] = useState<string | null>(initialCat);
  const [activeSubcat, setActiveSubcat] = useState(saved?.subcat ?? 'all');
  const [filterType, setFilterType] = useState<FilterType>(saved?.type ?? 'all');
  const [sortAsc, setSortAsc] = useState(saved?.ascending ?? true);
  const [searchQuery, setSearchQuery] = useState(saved?.query ?? '');
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [minPrice, setMinPrice] = useState(saved?.min ?? '');
  const [maxPrice, setMaxPrice] = useState(saved?.max ?? '');
  const [inStockOnly, setInStockOnly] = useState(saved?.stock ?? false);
  const route = React.useRef(screenParams);
  useEffect(() => {
    if (route.current !== screenParams) {
      route.current = screenParams;
      setActiveCategory(initialCat);
      setActiveSubcat(saved?.subcat ?? 'all');
      setSearchQuery(saved?.query ?? '');
      setFilterType(saved?.type ?? 'all');
      setSortAsc(saved?.ascending ?? true);
      setMinPrice(saved?.min ?? '');
      setMaxPrice(saved?.max ?? '');
      setInStockOnly(saved?.stock ?? false);
      return;
    }
    filters.set(screenParams, {category:activeCategory, subcat:activeSubcat, type:filterType,
      ascending:sortAsc, query:searchQuery, min:minPrice, max:maxPrice, stock:inStockOnly});
  }, [screenParams, activeCategory, activeSubcat, filterType, sortAsc, searchQuery, minPrice, maxPrice, inStockOnly]);

  // Unique brands / quick tags for active category
  const subcategoryPills = useMemo(() => {
    const list = [{ id: 'all', nameUz: 'Barchasi', nameRu: 'Все', icon: '✨' }];
    const catProducts = products.filter(
      (p) => !activeCategory || p.categoryId === activeCategory || p.category_id === activeCategory
    );
    const brands = Array.from(new Set(catProducts.map((p) => p.brand).filter(Boolean))) as string[];

    brands.slice(0, 10).forEach((b) => {
      list.push({
        id: `brand:${b.toLowerCase()}`,
        nameUz: b,
        nameRu: b,
        icon: '🏷️',
      });
    });

    return list;
  }, [products, activeCategory]);

  // Filter and sort products
  const {items:filteredProducts, suggestion} = useMemo(() => {
    let list = products.filter((p) => p.customer_visibility !== 'HIDDEN' && (p as any).visibility !== 'HIDDEN' && p.status !== 'archived');

    if (activeCategory) {
      list = list.filter((p) => p.categoryId === activeCategory || p.category_id === activeCategory);
    }

    if (activeSubcat !== 'all' && activeSubcat.startsWith('brand:')) {
      const brandTarget = activeSubcat.replace('brand:', '').toLowerCase();
      list = list.filter((p) => (p.brand || '').toLowerCase() === brandTarget);
    }

    if (inStockOnly) {
      list = list.filter(
        (p) =>
          p.status !== 'out_of_stock' &&
          p.is_available !== false &&
          p.inStock !== false &&
          (p.stock_quantity === undefined || p.stock_quantity > 0)
      );
    }

    const minP = Number(minPrice);
    if (minPrice.trim() && Number.isFinite(minP) && minP >= 0) {
      list = list.filter((p) => p.price >= minP);
    }

    const maxP = Number(maxPrice);
    if (maxPrice.trim() && Number.isFinite(maxP) && maxP > 0) {
      list = list.filter((p) => p.price <= maxP);
    }

    switch (filterType) {
      case 'discount':
        list = list.filter((p) => {
          const oldP = p.oldPrice ?? p.old_price;
          return typeof oldP === 'number' && oldP > p.price;
        });
        break;
      case 'popular':
        list = list.filter((p) => p.isPopular);
        break;
      case 'price':
        list.sort((a, b) => (sortAsc ? a.price - b.price : b.price - a.price));
        break;
      default:
        break;
    }

    return searchStore(list, searchQuery);
  }, [products, activeCategory, activeSubcat, filterType, sortAsc, searchQuery, inStockOnly, minPrice, maxPrice]);

  const activeCategoryObj = categories.find((c) => c.id === activeCategory);
  const activeTitle = activeCategoryObj
    ? language === 'uz'
      ? activeCategoryObj.nameUz
      : activeCategoryObj.nameRu
    : language === 'uz'
    ? 'Barcha mahsulotlar'
    : 'Все товары';

  const hasActiveAdvancedFilter = Boolean(inStockOnly || minPrice.trim() || maxPrice.trim());

  const resetAllFilters = () => {
    setActiveSubcat('all');
    setFilterType('all');
    setSearchQuery('');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
  };

  if (lifecyclePhase !== 'READY' && products.length === 0) {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header title={activeTitle} showBack={true} showSearch={false} />
        <CatalogScreenSkeleton />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-[calc(6rem+env(safe-area-inset-bottom,16px))] bg-[#FBFBFA] dark:bg-stone-950">
      <Header title={activeTitle} showBack={true} showSearch={false} />

      <main className="flex-1 px-3.5 py-2.5 space-y-3">
        {/* Search Bar */}
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeCategory
                ? language === 'uz'
                  ? 'Ushbu bo‘limda qidirish...'
                  : 'Поиск в разделе...'
                : language === 'uz'
                ? 'Katalog bo‘yicha qidirish...'
                : 'Поиск по каталогу...'
            }
            className="w-full h-11 pl-10 pr-10 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl text-xs sm:text-sm font-semibold text-stone-900 dark:text-white placeholder-stone-400 focus:outline-hidden focus:ring-1 focus:ring-red-500 shadow-2xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 p-1.5 rounded-full text-stone-400 hover:text-stone-600 cursor-pointer"
              aria-label="Tozalash"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Selector Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-3.5 px-3.5">
          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setActiveCategory(null);
              setSelectedCategoryId(null);
              setActiveSubcat('all');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
              !activeCategory
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            {language === 'uz' ? 'Barcha bo‘limlar' : 'Все разделы'}
          </button>

          {categories.map((cat) => {
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  haptic.selection();
                  setActiveCategory(cat.id);
                  setSelectedCategoryId(cat.id);
                  setActiveSubcat('all');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
                }`}
              >
                {language === 'uz' ? cat.nameUz : cat.nameRu}
              </button>
            );
          })}
        </div>

        {/* Brand Pills (if multiple brands exist) */}
        {subcategoryPills.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 -mx-3.5 px-3.5">
            {subcategoryPills.map((sub) => {
              const isSelected = activeSubcat === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    haptic.selection();
                    setActiveSubcat(sub.id);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-red-50 border-red-500 text-red-700'
                      : 'bg-white dark:bg-stone-900 border-stone-200/90 dark:border-stone-800 text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {language === 'uz' ? sub.nameUz : sub.nameRu}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Sort & Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setFilterType('all');
            }}
            className={`px-3 py-1.5 rounded-full text-[11px] font-black shrink-0 transition-all cursor-pointer ${
              filterType === 'all'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            {language === 'uz' ? 'Barchasi' : 'Все'}
          </button>

          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setFilterType(filterType === 'discount' ? 'all' : 'discount');
            }}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
              filterType === 'discount'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            {language === 'uz' ? 'Chegirmalar' : 'Скидки'}
          </button>

          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setFilterType(filterType === 'popular' ? 'all' : 'popular');
            }}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
              filterType === 'popular'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            {language === 'uz' ? 'Ommabop' : 'Популярные'}
          </button>

          <button
            type="button"
            onClick={() => {
              haptic.selection();
              if (filterType === 'price') {
                setSortAsc(!sortAsc);
              } else {
                setFilterType('price');
                setSortAsc(true);
              }
            }}
            className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold shrink-0 flex items-center gap-1 transition-all cursor-pointer ${
              filterType === 'price'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>
              {filterType === 'price'
                ? sortAsc
                  ? language === 'uz'
                    ? 'Arzonroq'
                    : 'Дешевле'
                  : language === 'uz'
                  ? 'Qimmatroq'
                  : 'Дороже'
                : language === 'uz'
                ? 'Narx'
                : 'Цена'}
            </span>
            <ArrowUpDown className="w-3 h-3 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setShowFilterDrawer(!showFilterDrawer);
            }}
            className={`relative px-2.5 h-8 rounded-full border flex items-center gap-1 text-[11px] font-bold shrink-0 cursor-pointer ml-auto transition-all ${
              showFilterDrawer || hasActiveAdvancedFilter
                ? 'bg-red-50 border-red-500 text-red-600'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
            }`}
            title="Filtrlar"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{language === 'uz' ? 'Filtr' : 'Фильтр'}</span>
            {hasActiveAdvancedFilter && <span className="w-1.5 h-1.5 rounded-full bg-red-600" />}
          </button>
        </div>

        {/* Collapsible Filter Panel */}
        {showFilterDrawer && (
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-3.5 border border-stone-200 dark:border-stone-800 shadow-xs space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-900 dark:text-white">
                {language === 'uz' ? 'Qo‘shimcha filtrlar' : 'Дополнительные фильтры'}
              </span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
              >
                {language === 'uz' ? 'Tozalash' : 'Сбросить'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {language === 'uz' ? 'Narx dan (so‘m)' : 'Цена от (сум)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 px-2.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold text-stone-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {language === 'uz' ? 'Narx gacha (so‘m)' : 'Цена до (сум)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="500 000"
                  className="w-full h-9 px-2.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold text-stone-900 dark:text-white tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center justify-between pt-1 cursor-pointer">
              <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                {language === 'uz' ? 'Faqat mavjud mahsulotlar' : 'Только в наличии'}
              </span>
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="w-4 h-4 accent-red-600 rounded cursor-pointer"
              />
            </label>
          </div>
        )}

        {/* Results Count */}
        <div className="text-[11px] font-bold text-stone-500 tabular-nums">
          {filteredProducts.length} {language === 'uz' ? 'ta mahsulot topildi' : 'товаров найдено'}
        </div>

        {/* Responsive Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-0.5">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        {filteredProducts.length === 0 && (
          <div className="text-center py-16 space-y-3 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-8 shadow-2xs">
            <div className="text-4xl">🧺</div>
            <div className="font-bold text-stone-800 dark:text-stone-200 text-sm">
              {searchQuery.trim()
                ? language === 'uz' ? 'Qidiruv bo‘yicha mahsulot topilmadi' : 'По запросу ничего не найдено'
                : t('noProductsInCategory')}
            </div>
            {suggestion && (
              <button type="button" data-suggestion={suggestion} onClick={() => setSearchQuery(suggestion)}
                className="store-search-update block mx-auto min-h-11 rounded-2xl px-4 text-sm bg-[#fff2f4] text-[#921d38] motion-safe:transition-transform motion-safe:active:scale-95">
                {language === 'uz' ? 'Balki' : 'Возможно,'} <strong>«{suggestion}»</strong>?
              </button>
            )}
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-4 py-2.5 bg-red-600 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
            >
              {language === 'uz' ? 'Filtrlarni tozalash' : 'Сбросить фильтры'}
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
