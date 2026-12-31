import { StoreImage } from '../components/common/StoreImage';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp, BannerItem } from '../context/AppContext';
import { useVisualViewport } from '../hooks/useVisualViewport';
import { Header } from '../components/common/Header';
import { ProductCard } from '../components/product/ProductCard';
import { AiRecommendationsSection } from '../components/home/AiRecommendationsSection';
import { BirthdayGiftBanner } from '../components/bonus/BirthdayGiftBanner';
import { FlashSaleHomeWidget } from '../components/home/FlashSaleHomeWidget';
import { BundleHomeWidget } from '../components/home/BundleHomeWidget';
import { HomeScreenSkeleton } from '../components/home/HomeScreenSkeleton';
import { UniversalBarcodeScannerModal } from '../components/common/UniversalBarcodeScannerModal';
import { searchStore } from '../utils/storeSearch';
import { validateBannerTargetUrl } from '../utils/bannerValidation';
import { telegramService } from '../services/telegramService';
import {
  Search,
  Camera,
  X,
  Sparkles,
  Zap,
  ArrowRight,
  Flame,
  ThumbsUp,
  ShieldCheck,
  Tag,
  ChevronRight,
  Clock,
  Star,
} from 'lucide-react';
import { haptic } from '../utils/haptic';
import { Category, ScreenType } from '../types';

const getCategoryVisual = (cat: Category): { icon: string; bg: string } => {
  const key = `${cat.slug || ''} ${cat.id || ''} ${cat.nameUz || ''}`.toLowerCase();
  if (cat.icon && cat.icon.length <= 4) {
    return { icon: cat.icon, bg: 'from-stone-100 to-stone-50 text-stone-800' };
  }
  if (key.includes('ichimlik') || key.includes('drink') || key.includes('gazli')) {
    return { icon: '🥤', bg: 'from-sky-100 to-indigo-100 text-sky-900' };
  }
  if (key.includes('suv') || key.includes('water')) {
    return { icon: '💧', bg: 'from-blue-100 to-cyan-100 text-blue-900' };
  }
  if (key.includes('snack') || key.includes('chips')) {
    return { icon: '🥔', bg: 'from-amber-100 to-yellow-100 text-amber-900' };
  }
  if (key.includes('shirinlik') || key.includes('shokolad') || key.includes('sweet')) {
    return { icon: '🍫', bg: 'from-pink-100 to-fuchsia-100 text-pink-900' };
  }
  if (key.includes('pishiriq') || key.includes('non') || key.includes('pechen')) {
    return { icon: '🍪', bg: 'from-amber-100 to-orange-100 text-amber-900' };
  }
  if (key.includes('sut') || key.includes('dairy')) {
    return { icon: '🥛', bg: 'from-cyan-100 to-teal-100 text-teal-900' };
  }
  if (key.includes('gosht') || key.includes('meat') || key.includes('kolbasa')) {
    return { icon: '🥩', bg: 'from-rose-100 to-red-100 text-rose-900' };
  }
  if (key.includes('choy') || key.includes('qahva') || key.includes('tea')) {
    return { icon: '☕', bg: 'from-amber-100 to-emerald-100 text-emerald-900' };
  }
  if (key.includes('baqqol') || key.includes('makaron')) {
    return { icon: '🍝', bg: 'from-orange-100 to-amber-100 text-orange-900' };
  }
  if (key.includes('xojalik') || key.includes('ro‘zg‘or')) {
    return { icon: '🏠', bg: 'from-teal-100 to-cyan-100 text-teal-900' };
  }
  if (key.includes('gigiyena')) {
    return { icon: '🧻', bg: 'from-purple-100 to-pink-100 text-purple-900' };
  }
  if (key.includes('meva') || key.includes('sabzavot')) {
    return { icon: '🍎', bg: 'from-emerald-100 to-lime-100 text-emerald-900' };
  }
  return { icon: '🛍️', bg: 'from-stone-100 to-stone-200 text-stone-800' };
};

// Keep search state only while this navigation entry is alive.
const searches = new WeakMap<object, {query: string; limit: number}>();

export const HomeScreen: React.FC = () => {
  const {
    screenParams,
    lifecyclePhase,
    categories,
    products,
    banners,
    setSelectedCategoryId,
    navigate,
    openProductDetails,
    language,
    t,
  } = useApp();

  const { isKeyboardOpen } = useVisualViewport();
  const [searchQuery, setQuery] = useState(searches.get(screenParams)?.query ?? '');
  const [limit, setLimit] = useState(searches.get(screenParams)?.limit ?? 30);
  const setSearchQuery = (query: string) => { setQuery(query); setLimit(30); };
  useEffect(() => { searches.set(screenParams, {query: searchQuery, limit}); }, [screenParams, searchQuery, limit]);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const effectiveProducts = useMemo(() => {
    return (products || []).filter((p) => p.customer_visibility !== 'HIDDEN' && (p as any).visibility !== 'HIDDEN' && p.status !== 'archived');
  }, [products]);

  const effectiveCategories = useMemo(() => categories || [], [categories]);

  // Hafta chegirmalari (genuine discounts where oldPrice > price)
  const weeklyDiscounts = useMemo(() => {
    return effectiveProducts
      .filter((p) => {
        const oldP = p.oldPrice ?? p.old_price;
        return typeof oldP === 'number' && oldP > p.price;
      })
      .slice(0, 9);
  }, [effectiveProducts]);

  // Ko'p xarid qilinadiganlar (Popular)
  const popularProducts = useMemo(() => {
    return effectiveProducts.filter((p) => p.isPopular).slice(0, 9);
  }, [effectiveProducts]);

  // Yangi mahsulotlar (Newest products from catalog)
  const newProducts = useMemo(() => {
    const flagged = effectiveProducts.filter((p) => Boolean((p as any).isNew));
    if (flagged.length >= 3) return flagged.slice(0, 6);
    return [...effectiveProducts]
      .sort((a, b) => {
        const da = Date.parse(a.created_at || (a as any).createdAt || '') || 0;
        const db = Date.parse(b.created_at || (b as any).createdAt || '') || 0;
        return db - da;
      })
      .slice(0, 6);
  }, [effectiveProducts]);

  // Tavsiya etilgan mahsulotlar (Featured)
  const featuredProducts = useMemo(() => {
    return effectiveProducts.filter((p) => p.isFeatured).slice(0, 6);
  }, [effectiveProducts]);

  // Maxsus takliflar (Special offers)
  const specialOffers = useMemo(() => {
    return effectiveProducts.filter((p) => p.isSpecialOffer).slice(0, 6);
  }, [effectiveProducts]);

  // Banners sourced strictly from backend /api/banners.
  // When there are no active banners, Hero Slider is completely hidden (no synthetic fallback).
  const displayBanners: BannerItem[] = useMemo(() => {
    return Array.isArray(banners) ? banners : [];
  }, [banners]);

  // Keep activeBannerIndex in bounds
  useEffect(() => {
    if (displayBanners.length === 0) {
      if (activeBannerIndex !== 0) setActiveBannerIndex(0);
      return;
    }
    if (activeBannerIndex >= displayBanners.length) {
      setActiveBannerIndex(0);
    }
  }, [displayBanners.length, activeBannerIndex]);

  // Preload next slide image for smooth mobile transitions
  useEffect(() => {
    if (displayBanners.length <= 1 || typeof window === 'undefined') return;
    const nextBanner = displayBanners[(activeBannerIndex + 1) % displayBanners.length];
    if (!nextBanner) return;
    const isMobileViewport = window.innerWidth < 640;
    const preloadSrc = isMobileViewport && nextBanner.mobile_image ? nextBanner.mobile_image : nextBanner.image;
    if (!preloadSrc) return;
    const img = new window.Image();
    img.decoding = 'async';
    img.src = preloadSrc;
  }, [displayBanners, activeBannerIndex]);

  // Instant Live Search Filter (Universal Latin & Cyrillic)
  const isSearching = searchQuery.trim().length > 0;
  const {items: searchResults, suggestion} = useMemo(() =>
    searchStore(effectiveProducts, searchQuery), [effectiveProducts, searchQuery]);

  // Promotional Banner Auto-rotation
  useEffect(() => {
    if (isSearching || displayBanners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveBannerIndex((prev) => (prev + 1) % displayBanners.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [isSearching, displayBanners.length]);

  const handleCategoryClick = (categoryId: string | null) => {
    haptic.selection();
    if (!categoryId) {
      setSelectedCategoryId(null);
      navigate('catalog');
      return;
    }
    setSelectedCategoryId(categoryId);
    navigate('catalog', { categoryId });
  };

  const navigateInternalBannerPath = (internalUrl: string) => {
    const cleanPath = internalUrl.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
    const segments = cleanPath.split('/').filter(Boolean);
    if (segments.length === 2 && segments[0] === 'product') {
      const targetProd = products.find((p) => p.id === segments[1]);
      if (targetProd) {
        openProductDetails(targetProd);
        return;
      }
      navigate('catalog');
      return;
    }
    if (segments.length === 2 && (segments[0] === 'category' || segments[0] === 'catalog')) {
      handleCategoryClick(segments[1]);
      return;
    }
    const routeMap: Record<string, ScreenType> = {
      '/': 'home',
      '/home': 'home',
      '/catalog': 'catalog',
      '/categories': 'categories',
      '/flash-sales': 'flash_sales',
      '/bundles': 'bundles',
      '/favorites': 'favorites',
      '/cart': 'cart',
      '/my-orders': 'my_orders',
      '/orders': 'orders',
      '/profile': 'profile',
      '/referral': 'referral',
      '/search': 'search',
    };
    const nextScreen = routeMap[cleanPath];
    if (nextScreen) navigate(nextScreen);
  };

  const handleBannerAction = (banner: BannerItem) => {
    if (banner.target_type === 'NONE') return;
    haptic.impact('light');
    if (banner.target_type === 'PRODUCT' && banner.target_id) {
      const foundProduct = products.find((p) => p.id === banner.target_id);
      if (foundProduct) {
        openProductDetails(foundProduct);
      } else {
        navigate('catalog');
      }
      return;
    }
    if (banner.target_type === 'CATEGORY' && banner.target_id) {
      handleCategoryClick(banner.target_id);
      return;
    }
    if (banner.target_type === 'URL' && banner.target_url) {
      const check = validateBannerTargetUrl(banner.target_url);
      if (!check.ok) return;
      if (check.value.startsWith('/')) {
        navigateInternalBannerPath(check.value);
      } else if (typeof (telegramService as any)?.openLink === 'function') {
        (telegramService as any).openLink(check.value);
      } else {
        const wa = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
        if (wa && typeof wa.openLink === 'function') {
          wa.openLink(check.value);
        }
      }
    }
  };

  const handleBarcodeScanned = (scannedCode: string) => {
    setIsScannerOpen(false);
    haptic.notification('success');
    setSearchQuery(scannedCode);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  if (lifecyclePhase !== 'READY' && effectiveProducts.length === 0) {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header />
        <HomeScreenSkeleton />
      </div>
    );
  }

  const currentBanner = displayBanners[activeBannerIndex] || displayBanners[0];

  return (
    <div
      className={`flex-1 flex flex-col ${
        isKeyboardOpen ? 'pb-4' : 'pb-[calc(7.5rem+env(safe-area-inset-bottom,16px))]'
      } bg-[#FBFBFA] dark:bg-stone-950 transition-colors min-h-screen-dvh`}
    >
      {/* Unified Sticky Header + Search Input */}
      <div className="sticky top-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800 shadow-2xs transition-colors">
        <Header isSticky={false} hideAddress={false} />

        <div className="px-3.5 pb-2.5 pt-0.5">
          <div className="relative flex items-center">
            <div className="absolute left-3.5 text-red-500 pointer-events-none">
              <Search className="w-4 h-4 stroke-[2.5]" />
            </div>

            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'uz'
                  ? 'Mahsulotlar, mevalar, ichimliklar, brendlar...'
                  : 'Товары, фрукты, напитки, бренды...'
              }
              className="w-full h-11 pl-10 pr-20 bg-stone-100 dark:bg-stone-800/90 hover:bg-stone-200/60 dark:hover:bg-stone-800 focus:bg-white dark:focus:bg-stone-800 border border-stone-200/90 dark:border-stone-700 focus:border-red-500 rounded-2xl text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-hidden transition-all shadow-inner"
            />

            <div className="absolute right-2 flex items-center gap-1">
              {isSearching && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="p-1.5 rounded-full text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                  aria-label="Tozalash"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  haptic.impact('light');
                  setIsScannerOpen(true);
                }}
                className="p-2 rounded-xl text-stone-600 dark:text-stone-300 hover:text-red-600 hover:bg-stone-200/70 dark:hover:bg-stone-700 active:scale-90 transition-all cursor-pointer"
                title={language === 'uz' ? 'Shtrix-kod skaneri' : 'Сканер штрих-кода'}
                aria-label="Skaner"
              >
                <Camera className="w-4 h-4 stroke-[2.2]" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="sahar-store-home flex-1 px-3.5 pt-3 space-y-5">
        {isSearching ? (
          <section aria-label="Qidiruv natijalari" className="relative isolate space-y-3 store-search-update">
            <div className="flex items-center justify-between pb-1 border-b border-stone-200 dark:border-stone-800">
              <div className="min-w-0 text-xs font-bold text-stone-600 dark:text-stone-300 tabular-nums" role="status">
                {language === 'uz' ? (
                  <>
                    «<span className="text-red-600 font-extrabold [overflow-wrap:anywhere]">{searchQuery}</span>» bo‘yicha natijalar:
                    <strong className="text-stone-900 dark:text-white ml-1.5">
                      {searchResults.length} ta mahsulot
                    </strong>
                  </>
                ) : (
                  <>
                    Результаты по «<span className="text-red-600 font-extrabold [overflow-wrap:anywhere]">{searchQuery}</span>»:
                    <strong className="text-stone-900 dark:text-white ml-1.5">
                      {searchResults.length} товаров
                    </strong>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={clearSearch}
                className="text-xs font-bold text-red-600 hover:text-red-700 active:scale-95 cursor-pointer"
              >
                {language === 'uz' ? 'Tozalash' : 'Сбросить'}
              </button>
            </div>

            {searchResults.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                {searchResults.slice(0,limit).map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
                {limit < searchResults.length && (
                  <button type="button" className="col-span-full my-2 min-h-12 rounded-2xl bg-red-50 text-red-800 font-semibold dark:bg-stone-800 dark:text-white motion-safe:transition-transform active:scale-[.98]"
                    onClick={()=>setLimit(n=>n+30)}>
                    {language==='uz'?'Ko‘proq ko‘rsatish':'Показать ещё'} · {searchResults.length-limit}
                  </button>
                )}
              </div>
            ) : (
              <div className="p-8 text-center bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xs space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-500 mx-auto flex items-center justify-center">
                  <Search className="w-6 h-6 stroke-[2]" />
                </div>
                <h4 className="text-sm font-extrabold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Mahsulot topilmadi' : 'Товары не найдены'}
                </h4>
            {suggestion && (
              <button type="button" data-suggestion={suggestion} onClick={() => setSearchQuery(suggestion)}
                className="store-search-update block mx-auto min-h-11 rounded-2xl px-4 text-sm bg-[#fff2f4] text-[#921d38] motion-safe:transition-transform motion-safe:active:scale-95">
                {language === 'uz' ? 'Balki' : 'Возможно,'} <strong>«{suggestion}»</strong>?
              </button>
            )}
                <p className="text-xs text-stone-500 max-w-xs mx-auto">
                  {language === 'uz'
                    ? 'Qidiruv so‘zini to‘g‘ri yozganingizni tekshiring yoki katalogni ko‘ring:'
                    : 'Проверьте правильность запроса или откройте каталог:'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('catalog')}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {language === 'uz' ? 'Barcha mahsulotlarni ko‘rish' : 'Открыть каталог'}
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Dynamic Hero Banner Carousel strictly sourced from backend /api/banners */}
            {currentBanner && (() => {
              const validUrlCheck =
                currentBanner.target_type === 'URL' && currentBanner.target_url
                  ? validateBannerTargetUrl(currentBanner.target_url)
                  : null;
              const isExternalHttps =
                Boolean(validUrlCheck?.ok && !validUrlCheck.value.startsWith('/'));
              const isClickable = currentBanner.target_type !== 'NONE';
              const externalHref = isExternalHttps && validUrlCheck?.ok ? validUrlCheck.value : undefined;

              return (
                <section
                  aria-label="Reklama bannerlari"
                  onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
                  onTouchEnd={(e) => {
                    if (touchStartX === null || displayBanners.length <= 1) return;
                    const diff = touchStartX - e.changedTouches[0].clientX;
                    if (diff > 40) {
                      setActiveBannerIndex((prev) => (prev + 1) % displayBanners.length);
                    } else if (diff < -40) {
                      setActiveBannerIndex((prev) => (prev - 1 + displayBanners.length) % displayBanners.length);
                    }
                    setTouchStartX(null);
                  }}
                  className="relative isolate overflow-hidden rounded-3xl text-white shadow-xl shadow-stone-900/15 border border-black/10 select-none aspect-[16/8] sm:aspect-[16/5.5] bg-stone-900"
                >
                  {/* Responsive Picture Element for Fast Mobile Image Delivery */}
                  <picture className="absolute inset-0 w-full h-full">
                    {currentBanner.mobile_image && (
                      <source media="(max-width: 639px)" srcSet={currentBanner.mobile_image} />
                    )}
                    <img
                      src={currentBanner.image}
                      alt={currentBanner.title}
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </picture>

                  {/* Gradient overlay for legible typography */}
                  <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/45 to-black/15" />

                  <div className="relative z-10 h-full p-4 sm:p-6 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      {currentBanner.discount_label ? (
                        <div className="inline-flex items-center gap-1 bg-amber-400 text-stone-950 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black shadow-md">
                          <Flame className="w-3 h-3 fill-stone-950 text-stone-950" />
                          <span>{currentBanner.discount_label}</span>
                        </div>
                      ) : (
                        <span />
                      )}
                    </div>

                    <div className="max-w-[82%] sm:max-w-[68%] space-y-1.5 pb-3">
                      <h2 className="text-base sm:text-xl font-black font-heading leading-tight tracking-tight text-white drop-shadow line-clamp-2">
                        {currentBanner.title}
                      </h2>
                      {currentBanner.subtitle && (
                        <p className="text-[11px] sm:text-xs text-white/90 font-medium line-clamp-2 leading-snug">
                          {currentBanner.subtitle}
                        </p>
                      )}

                      {isClickable && currentBanner.button_text && (
                        <div className="pt-1">
                          {isExternalHttps && externalHref ? (
                            <a
                              href={externalHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => haptic.impact('light')}
                              className="px-3.5 py-1.5 sm:py-2 bg-white text-red-600 hover:bg-amber-50 active:scale-95 text-xs font-black rounded-xl shadow-md inline-flex items-center gap-1.5 transition-all"
                            >
                              <span>{currentBanner.button_text}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleBannerAction(currentBanner)}
                              className="px-3.5 py-1.5 sm:py-2 bg-white text-red-600 hover:bg-amber-50 active:scale-95 text-xs font-black rounded-xl shadow-md inline-flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <span>{currentBanner.button_text}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {displayBanners.length > 1 && (
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
                      {displayBanners.map((b, idx) => (
                        <button
                          key={b.id || idx}
                          type="button"
                          onClick={() => setActiveBannerIndex(idx)}
                          className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                            activeBannerIndex === idx
                              ? 'w-5 bg-white'
                              : 'w-1.5 bg-white/45 hover:bg-white/75'
                          }`}
                          aria-label={`Banner ${idx + 1}`}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Dynamic Categories Grid ("Barchasi" + real DB categories) */}
            <section aria-label="Barcha bo‘limlar" className="relative isolate space-y-2">
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2 sm:gap-2.5">
                <button
                  id="market-cat-all"
                  type="button"
                  onClick={() => handleCategoryClick(null)}
                  className="flex flex-col items-center gap-1.5 p-2 bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-90 border border-stone-200/80 dark:border-stone-800 rounded-2xl transition-all group shadow-2xs cursor-pointer select-none text-center"
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-linear-to-br from-red-100 to-rose-100 text-red-700 flex items-center justify-center text-2xl sm:text-3xl transition-transform group-hover:scale-105 shadow-2xs border border-white/60">
                    🛒
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2 max-w-full group-hover:text-red-600 transition-colors">
                    {language === 'uz' ? 'Barchasi' : 'Все'}
                  </span>
                </button>

                {effectiveCategories.slice(0, 11).map((cat) => {
                  const visual = getCategoryVisual(cat);
                  return (
                    <button
                      key={cat.id}
                      id={`market-cat-${cat.id}`}
                      type="button"
                      onClick={() => handleCategoryClick(cat.id)}
                      className="flex flex-col items-center gap-1.5 p-2 bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-90 border border-stone-200/80 dark:border-stone-800 rounded-2xl transition-all group shadow-2xs cursor-pointer select-none text-center"
                    >
                      <div
                        className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-linear-to-br ${visual.bg} flex items-center justify-center text-2xl sm:text-3xl transition-transform group-hover:scale-105 shadow-2xs border border-white/60 dark:border-stone-700/60 overflow-hidden`}
                      >
                        {cat.image ? (
                          <StoreImage fallback={visual.icon}
                            src={cat.image} loading="lazy" decoding="async"
                            alt={language === 'uz' ? cat.nameUz : cat.nameRu}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{visual.icon}</span>
                        )}
                      </div>
                      <span className="text-[10px] sm:text-[11px] font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2 max-w-full group-hover:text-red-600 transition-colors">
                        {language === 'uz' ? cat.nameUz : cat.nameRu}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 1. HAFTA CHEGIRMALARI (Genuine oldPrice > price discounts) */}
            {weeklyDiscounts.length > 0 && (
              <section
                id="hafta-chegirmalari-section"
                aria-label="Hafta chegirmalari"
                className="relative isolate space-y-3 pt-1"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center font-bold">
                      <Flame className="w-4 h-4 fill-red-600 text-red-600" />
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight">
                      {language === 'uz' ? 'Hafta chegirmalari' : 'Скидки недели'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('catalog')}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 active:scale-95 cursor-pointer"
                  >
                    <span>{t('viewAll')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                  {weeklyDiscounts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}

            {/* 2. KO‘P XARID QILINADIGANLAR (Popular products) */}
            {popularProducts.length > 0 && (
              <section aria-label="Ko‘p xarid qilinadigan mahsulotlar" className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center font-bold">
                      <ThumbsUp className="w-4 h-4 text-emerald-600" />
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight">
                      {language === 'uz' ? 'Eng ko‘p sotiladigan mahsulotlar' : 'Хиты продаж'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('catalog')}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 active:scale-95 cursor-pointer"
                  >
                    <span>{t('viewAll')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                  {popularProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}

            {/* 3. YANGI MAHSULOTLAR */}
            {newProducts.length > 0 && (
              <section aria-label="Yangi mahsulotlar" className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold">
                      <Clock className="w-4 h-4 text-blue-600" />
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight">
                      {language === 'uz' ? 'Yangi mahsulotlar' : 'Новые поступления'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('catalog')}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 active:scale-95 cursor-pointer"
                  >
                    <span>{t('viewAll')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                  {newProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}

            {/* 4. TAVSIYA ETILGAN MAHSULOTLAR */}
            {featuredProducts.length > 0 && (
              <section aria-label="Tavsiya etilgan mahsulotlar" className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center font-bold">
                      <Star className="w-4 h-4 text-amber-600" />
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight">
                      {language === 'uz' ? 'Tavsiya etilgan mahsulotlar' : 'Рекомендуем вам'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('catalog')}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 active:scale-95 cursor-pointer"
                  >
                    <span>{t('viewAll')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                  {featuredProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}

            {/* 5. MAXSUS TAKLIFLAR */}
            {specialOffers.length > 0 && (
              <section aria-label="Maxsus takliflar" className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center font-bold">
                      <Sparkles className="w-4 h-4 text-rose-600" />
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight">
                      {language === 'uz' ? 'Maxsus takliflar' : 'Специальные предложения'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('catalog')}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 active:scale-95 cursor-pointer"
                  >
                    <span>{t('viewAll')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                  {specialOffers.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}

            <FlashSaleHomeWidget
              onOpenFlashSales={() => navigate('flash_sales')}
              onSelectProduct={openProductDetails}
            />

            <BundleHomeWidget
              onOpenBundles={() => navigate('bundles')}
              onSelectProduct={openProductDetails}
            />

            <BirthdayGiftBanner />

            <AiRecommendationsSection
              onProductClick={(productId) => {
                const found = effectiveProducts.find((p) => p.id === productId);
                if (found) openProductDetails(found);
              }}
            />

            {/* Supermarket Propositions */}
            <section aria-label="Afzalliklar" className="grid grid-cols-3 gap-2 pt-2 pb-1">
              <div className="bg-white dark:bg-stone-900 p-3 rounded-2xl border border-stone-200/80 dark:border-stone-800 text-center space-y-1 shadow-2xs">
                <Zap className="w-5 h-5 text-amber-500 mx-auto" />
                <div className="text-[11px] font-extrabold text-stone-900 dark:text-stone-100">
                  {language === 'uz' ? 'Tezkor yetkazish' : 'Быстро'}
                </div>
                <div className="text-[10px] text-stone-400 font-medium">15–30 daqiqa</div>
              </div>

              <div className="bg-white dark:bg-stone-900 p-3 rounded-2xl border border-stone-200/80 dark:border-stone-800 text-center space-y-1 shadow-2xs">
                <Tag className="w-5 h-5 text-red-600 mx-auto" />
                <div className="text-[11px] font-extrabold text-stone-900 dark:text-stone-100">
                  {language === 'uz' ? 'Arzon narxlar' : 'Низкие цены'}
                </div>
                <div className="text-[10px] text-stone-400 font-medium">Sahardan</div>
              </div>

              <div className="bg-white dark:bg-stone-900 p-3 rounded-2xl border border-stone-200/80 dark:border-stone-800 text-center space-y-1 shadow-2xs">
                <ShieldCheck className="w-5 h-5 text-emerald-600 mx-auto" />
                <div className="text-[11px] font-extrabold text-stone-900 dark:text-stone-100">
                  {language === 'uz' ? 'Sifat kafolati' : 'Гарантия'}
                </div>
                <div className="text-[10px] text-stone-400 font-medium">100% toza</div>
              </div>
            </section>
          </>
        )}
      </main>

      {isScannerOpen && (
        <UniversalBarcodeScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onScanSuccess={handleBarcodeScanned}
          onScan={handleBarcodeScanned}
          title={language === 'uz' ? 'Shtrix-kod skaneri' : 'Сканер штрих-кода'}
          subtitle={
            language === 'uz'
              ? 'Mahsulot shtrix-kodini kamera markaziga qarating'
              : 'Наведите камеру на штрих-код товара'
          }
        />
      )}
    </div>
  );
};
