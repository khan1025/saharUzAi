import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { ProductCard } from '../components/product/ProductCard';
import { SearchFilterSheet } from '../components/product/SearchFilterSheet';
import { searchEngine, SearchSortOption } from '../services/searchEngine';
import { telegramService } from '../services/telegramService';
import {
  Search,
  X,
  Clock,
  Trash2,
  TrendingUp,
  ArrowLeft,
  Sparkles,
  SlidersHorizontal,
  Bell,
  CheckCircle2,
  Filter,
  Mic,
  MicOff,
  Volume2,
  QrCode,
} from 'lucide-react';
import { QRScannerModal } from '../components/common/QRScannerModal';

export const SearchScreen: React.FC = () => {
  const {
    products,
    categories,
    searchQuery,
    setSearchQuery,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
    goBack,
    language,
    customer,
    t,
  } = useApp();

  const inputRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');
  
  // Filter States
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [minPrice, setMinPrice] = useState<number | undefined>(undefined);
  const [maxPrice, setMaxPrice] = useState<number | undefined>(undefined);
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [onlyDiscount, setOnlyDiscount] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SearchSortOption>('popular');
  
  // UI States
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isQRScannerOpen, setIsQRScannerOpen] = useState(false);
  const [notifyPhone, setNotifyPhone] = useState(customer?.phone || '');
  const [notifySubmitted, setNotifySubmitted] = useState(false);
  const [isNotifying, setIsNotifying] = useState(false);

  // Voice Search Web Speech API
  const [isListening, setIsListening] = useState(false);
  const [voiceInterimText, setVoiceInterimText] = useState('');
  const recognitionRef = useRef<any>(null);

  const startVoiceSearch = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      telegramService.haptic('error');
      alert(
        language === 'uz'
          ? 'Kechirasiz, brauzeringiz ovozli qidiruvni qo‘llab-quvvatlamaydi.'
          : 'К сожалению, ваш браузер не поддерживает голосовой ввод.'
      );
      return;
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = language === 'uz' ? 'uz-UZ' : 'ru-RU';

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceInterimText('');
        telegramService.haptic('selection');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }
        const text = final || interim;
        setVoiceInterimText(text);
        if (final) {
          setSearchTerm(final.trim());
          setSearchQuery(final.trim());
          handleSearchSubmit(final.trim());
          setIsListening(false);
        }
      };

      recognition.onerror = (e: any) => {
        console.warn('Speech recognition error', e);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Error starting speech recognition', err);
      setIsListening(false);
    }
  };

  const stopVoiceSearch = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
  };

  useEffect(() => {
    inputRef.current?.focus();
    searchEngine.trackEvent({ type: 'search_started' });
  }, []);

  // Sync state if searchQuery from context changes
  useEffect(() => {
    if (searchQuery && searchQuery !== searchTerm) {
      setSearchTerm(searchQuery);
    }
  }, [searchQuery]);

  // Execute advanced search engine query
  const searchResultPayload = useMemo(() => {
    return searchEngine.search({
      query: searchTerm,
      categoryId: selectedCategory === 'all' ? undefined : selectedCategory,
      minPrice,
      maxPrice,
      onlyInStock,
      onlyDiscount,
      sortBy,
      limit: 50,
    });
  }, [searchTerm, selectedCategory, minPrice, maxPrice, onlyInStock, onlyDiscount, sortBy, products]);

  const searchResults = searchResultPayload.products;
  const suggestedProducts = searchResultPayload.suggestedProducts || [];

  // Active filters count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== 'all') count++;
    if (minPrice !== undefined || maxPrice !== undefined) count++;
    if (onlyInStock) count++;
    if (onlyDiscount) count++;
    if (sortBy !== 'popular') count++;
    return count;
  }, [selectedCategory, minPrice, maxPrice, onlyInStock, onlyDiscount, sortBy]);

  const handleSearchSubmit = (term: string) => {
    telegramService.haptic('selection');
    setSearchTerm(term);
    setSearchQuery(term);
    if (term.trim()) {
      addRecentSearch(term.trim());
      searchEngine.trackEvent({
        type: 'search_query',
        query: term.trim(),
        resultsCount: searchResults.length,
      });
    }
  };

  const handleClear = () => {
    telegramService.haptic('light');
    setSearchTerm('');
    setSearchQuery('');
    setNotifySubmitted(false);
    inputRef.current?.focus();
  };

  const handleResetFilters = () => {
    telegramService.haptic('light');
    setSelectedCategory('all');
    setMinPrice(undefined);
    setMaxPrice(undefined);
    setOnlyInStock(false);
    setOnlyDiscount(false);
    setSortBy('popular');
  };

  const handleNotifyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    setIsNotifying(true);
    try {
      searchEngine.requestProductNotification(searchTerm, notifyPhone);
      setNotifySubmitted(true);
      telegramService.haptic('success');
    } catch {
      // safe
    } finally {
      setIsNotifying(false);
    }
  };

  const popularSearches = [
    'Coca-Cola',
    'Tandir non',
    'Kartoshka',
    'Piyoz',
    'Fairy',
    'Banan',
    'Alpen Gold',
    'Ariel Kapsula',
    'Semechka',
  ];

  const popularProducts = products.filter((p) => p.isPopular).slice(0, 4);

  return (
    <div className="flex-1 flex flex-col pb-28 min-h-screen bg-stone-50/50">
      {/* Sticky Search Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-stone-200 shadow-xs">
        <div className="p-3 flex items-center gap-2">
          <button
            onClick={goBack}
            className="p-2 -ml-1 text-stone-700 hover:text-red-600 rounded-full hover:bg-stone-100 active:scale-90 transition-all"
            aria-label={t('back')}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
          </button>

          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setSearchQuery(e.target.value);
                setNotifySubmitted(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchTerm.trim()) {
                  handleSearchSubmit(searchTerm);
                }
              }}
              placeholder={isListening ? (language === 'uz' ? 'Tinglanmoqda... Gapiring' : 'Слушаю... Говорите') : t('searchPlaceholder')}
              className={`w-full pl-9 pr-16 py-2.5 bg-stone-100 hover:bg-stone-200/60 focus:bg-white border rounded-2xl text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none transition-all shadow-inner ${
                isListening ? 'border-red-500 ring-2 ring-red-400/40 bg-red-50/50' : 'border-stone-200 focus:border-red-500'
              }`}
            />

            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchTerm && (
                <button
                  onClick={handleClear}
                  className="w-6 h-6 rounded-full bg-stone-200 hover:bg-stone-300 flex items-center justify-center text-stone-600 active:scale-90 transition-all"
                  aria-label="Tozalash"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Voice-to-Text Search Microphone Button */}
              <button
                type="button"
                onClick={isListening ? stopVoiceSearch : startVoiceSearch}
                className={`w-7 h-7 rounded-xl flex items-center justify-center transition-all active:scale-90 ${
                  isListening
                    ? 'bg-red-600 text-white animate-pulse shadow-md ring-2 ring-red-400'
                    : 'bg-stone-200/80 hover:bg-red-100 text-stone-700 hover:text-red-600'
                }`}
                title={language === 'uz' ? 'Ovozli qidiruv' : 'Голосовой поиск'}
                aria-label="Ovozli qidiruv"
              >
                {isListening ? (
                  <Mic className="w-4 h-4 text-white animate-bounce" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Filter button with active badge */}
          <button
            onClick={() => {
              telegramService.haptic('selection');
              setIsFilterOpen(true);
            }}
            className={`p-2.5 rounded-2xl border transition-all relative active:scale-90 ${
              activeFiltersCount > 0
                ? 'bg-red-50 border-red-500 text-red-600 shadow-2xs'
                : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
            aria-label="Filterlar"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-600 text-white rounded-full text-[9px] font-extrabold flex items-center justify-center shadow-xs">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {/* QR / Barcode Scanner Button */}
          <button
            type="button"
            id="btn-search-qr-scanner"
            onClick={() => {
              telegramService.haptic('selection');
              setIsQRScannerOpen(true);
            }}
            className="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 active:scale-90 text-stone-700 hover:text-red-600 transition-all cursor-pointer shadow-2xs"
            title={language === 'uz' ? 'Shtrix-kod / QR skaner' : 'Сканер штрих-кодов'}
            aria-label="QR Scanner"
          >
            <QrCode className="w-4 h-4" />
          </button>
        </div>

        {/* Voice Listening Active Wave Banner */}
        {isListening && (
          <div className="mx-3 mb-2 p-2.5 bg-red-600 text-white rounded-2xl flex items-center justify-between shadow-lg shadow-red-600/30 animate-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                <Mic className="w-4 h-4 text-white animate-bounce" />
              </div>
              <div>
                <div className="text-xs font-black flex items-center gap-1.5">
                  <span>{language === 'uz' ? 'Ovoz eshitilmoqda...' : 'Идет запись голоса...'}</span>
                  <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                </div>
                <div className="text-[10px] text-red-100 font-medium">
                  {voiceInterimText || (language === 'uz' ? 'Mahsulot nomini ayting (masalan: "Qishloq suti")' : 'Назовите товар (например: "Молоко")')}
                </div>
              </div>
            </div>
            <button
              onClick={stopVoiceSearch}
              className="px-2.5 py-1 bg-white text-red-600 rounded-xl text-xs font-bold active:scale-95 shadow-xs"
            >
              {language === 'uz' ? 'To‘xtatish' : 'Стоп'}
            </button>
          </div>
        )}

        {/* Quick Category Chips Scroll */}
        <div className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => {
              telegramService.haptic('selection');
              setSelectedCategory('all');
            }}
            className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              selectedCategory === 'all'
                ? 'bg-stone-900 text-white shadow-xs'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            {t('filterAllCategories')}
          </button>

          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const catName = language === 'uz' ? cat.nameUz || (cat as any).name_uz : cat.nameRu || (cat as any).name_ru;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  telegramService.haptic('selection');
                  setSelectedCategory(isSelected ? 'all' : cat.id);
                }}
                className={`flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  isSelected
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                <span>{cat.icon || '📁'}</span>
                <span>{catName}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Active Filter Badges bar (if any active) */}
      {activeFiltersCount > 0 && (
        <div className="px-4 py-2 bg-red-50/70 border-b border-red-100 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 text-xs text-red-800 font-semibold truncate">
            <Filter className="w-3.5 h-3.5 shrink-0 text-red-600" />
            <span className="truncate">
              {sortBy !== 'popular' && `Saralash: ${t(`sort${sortBy.charAt(0).toUpperCase() + sortBy.slice(1)}` as any) || sortBy}`}
              {onlyInStock && ' • Faqat mavjud'}
              {onlyDiscount && ' • Chegirma'}
              {(minPrice || maxPrice) && ` • ${minPrice ? minPrice.toLocaleString() : '0'} - ${maxPrice ? maxPrice.toLocaleString() : '∞'} so‘m`}
            </span>
          </div>

          <button
            onClick={handleResetFilters}
            className="text-[11px] font-bold text-red-600 hover:text-red-700 underline shrink-0"
          >
            {t('resetFilters')}
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-4 py-3 space-y-5">
        {/* If user is actively typing / searching OR filter applied */}
        {searchTerm.trim() || activeFiltersCount > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-stone-500">
              <span>
                {searchTerm.trim()
                  ? t('searchResultsFor', { query: searchTerm })
                  : t('productsTitle')}{' '}
                ({searchResults.length})
              </span>

              {searchResults.length > 0 && (
                <button
                  onClick={() => setIsFilterOpen(true)}
                  className="text-red-600 hover:underline font-bold text-[11px]"
                >
                  {t('sortLabel')}: {t(`sort${sortBy.charAt(0).toUpperCase() + sortBy.slice(1)}` as any) || sortBy}
                </button>
              )}
            </div>

            {searchResults.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {searchResults.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              /* No Result State with Intelligence & Notification Request */
              <div className="space-y-5">
                <div className="bg-white rounded-3xl p-6 text-center border border-stone-200/80 shadow-xs space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 mx-auto flex items-center justify-center text-2xl shadow-inner">
                    🔍
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-heading font-extrabold text-stone-900 text-sm sm:text-base">
                      {t('noResultsFound')}
                    </h3>
                    <p className="text-xs text-stone-500 max-w-xs mx-auto">
                      «<span className="font-bold text-stone-800">{searchTerm}</span>» {t('noResultsTip')}
                    </p>
                  </div>

                  {/* Customer Notification Form */}
                  <div className="pt-2 border-t border-stone-100 max-w-sm mx-auto">
                    {notifySubmitted ? (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-emerald-800 text-xs text-left">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>{t('notifySuccess')}</span>
                      </div>
                    ) : (
                      <form onSubmit={handleNotifyRequest} className="space-y-2">
                        <span className="text-xs font-bold text-stone-700 block text-left">
                          {t('notifyWhenAvailable')}
                        </span>
                        <div className="flex gap-2">
                          <input
                            type="tel"
                            value={notifyPhone}
                            onChange={(e) => setNotifyPhone(e.target.value)}
                            placeholder="+998 90 123 45 67"
                            required
                            className="flex-1 px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-red-500 focus:bg-white"
                          />
                          <button
                            type="submit"
                            disabled={isNotifying}
                            className="px-3.5 py-2 bg-stone-900 hover:bg-stone-800 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-all shrink-0"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>{t('notifySubmit')}</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

                {/* Suggested fallback products */}
                {suggestedProducts.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500 fill-amber-500" />
                      <h3 className="font-heading font-extrabold text-sm text-stone-900">
                        {t('similarProductsHeader')}
                      </h3>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {suggestedProducts.map((p) => (
                        <ProductCard key={p.id} product={p} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Empty search initial view (Recent history + Popular tags + Recommended items) */
          <div className="space-y-5">
            {/* Recent Searches */}
            {recentSearches.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-800 font-heading">
                    {t('recentSearches')}
                  </span>
                  <button
                    onClick={clearRecentSearches}
                    className="text-[11px] font-semibold text-stone-400 hover:text-red-600 flex items-center gap-1 active:scale-95 transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('clearHistory')}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((term, i) => (
                    <button
                      key={i}
                      onClick={() => handleSearchSubmit(term)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-stone-100 active:scale-95 border border-stone-200 rounded-xl text-xs text-stone-700 font-medium transition-all shadow-2xs"
                    >
                      <Clock className="w-3 h-3 text-stone-400" />
                      <span>{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Popular Searches */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-stone-800 font-heading flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-red-600" />
                <span>{t('popularSearches')}</span>
              </span>

              <div className="flex flex-wrap gap-1.5">
                {popularSearches.map((tag, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSearchSubmit(tag)}
                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 active:scale-95 text-red-700 border border-red-200/80 rounded-xl text-xs font-bold transition-all shadow-2xs"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Recommended Products */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500 fill-amber-500" />
                <h3 className="font-heading font-extrabold text-sm text-stone-900">
                  {t('popularProducts')}
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {popularProducts.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Filter Bottom Sheet */}
      <SearchFilterSheet
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        minPrice={minPrice}
        maxPrice={maxPrice}
        onPriceChange={(min, max) => {
          setMinPrice(min);
          setMaxPrice(max);
        }}
        onlyInStock={onlyInStock}
        onToggleInStock={setOnlyInStock}
        onlyDiscount={onlyDiscount}
        onToggleDiscount={setOnlyDiscount}
        sortBy={sortBy}
        onSelectSort={setSortBy}
        totalFilteredCount={searchResults.length}
        onReset={handleResetFilters}
      />

      {/* Barcode & QR Code Scanner Modal */}
      <QRScannerModal
        isOpen={isQRScannerOpen}
        onClose={() => setIsQRScannerOpen(false)}
        onScanSuccess={(decoded) => {
          setSearchTerm(decoded);
          setSearchQuery(decoded);
          handleSearchSubmit(decoded);
          setIsQRScannerOpen(false);
        }}
      />
    </div>
  );
};

