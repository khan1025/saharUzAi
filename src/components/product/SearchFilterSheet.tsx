import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { SearchSortOption } from '../../services/searchEngine';
import { telegramService } from '../../services/telegramService';
import { X, Check, RotateCcw, SlidersHorizontal, ArrowUpDown, Tag, Sparkles } from 'lucide-react';

interface SearchFilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCategory: string;
  onSelectCategory: (catId: string) => void;
  minPrice?: number;
  maxPrice?: number;
  onPriceChange: (min?: number, max?: number) => void;
  onlyInStock: boolean;
  onToggleInStock: (val: boolean) => void;
  onlyDiscount: boolean;
  onToggleDiscount: (val: boolean) => void;
  sortBy: SearchSortOption;
  onSelectSort: (sort: SearchSortOption) => void;
  totalFilteredCount: number;
  onReset: () => void;
}

export const SearchFilterSheet: React.FC<SearchFilterSheetProps> = ({
  isOpen,
  onClose,
  selectedCategory,
  onSelectCategory,
  minPrice,
  maxPrice,
  onPriceChange,
  onlyInStock,
  onToggleInStock,
  onlyDiscount,
  onToggleDiscount,
  sortBy,
  onSelectSort,
  totalFilteredCount,
  onReset,
}) => {
  const { categories, language, formatMoney, t } = useApp();

  const [tempCategory, setTempCategory] = useState(selectedCategory);
  const [tempMinPrice, setTempMinPrice] = useState<string>(minPrice ? String(minPrice) : '');
  const [tempMaxPrice, setTempMaxPrice] = useState<string>(maxPrice ? String(maxPrice) : '');
  const [tempInStock, setTempInStock] = useState(onlyInStock);
  const [tempDiscount, setTempDiscount] = useState(onlyDiscount);
  const [tempSort, setTempSort] = useState<SearchSortOption>(sortBy);

  useEffect(() => {
    if (isOpen) {
      setTempCategory(selectedCategory);
      setTempMinPrice(minPrice ? String(minPrice) : '');
      setTempMaxPrice(maxPrice ? String(maxPrice) : '');
      setTempInStock(onlyInStock);
      setTempDiscount(onlyDiscount);
      setTempSort(sortBy);
    }
  }, [isOpen, selectedCategory, minPrice, maxPrice, onlyInStock, onlyDiscount, sortBy]);

  if (!isOpen) return null;

  const handleApply = () => {
    telegramService.haptic('selection');
    onSelectCategory(tempCategory);
    const parsedMin = tempMinPrice.trim() ? Math.max(0, Number(tempMinPrice)) : undefined;
    const parsedMax = tempMaxPrice.trim() ? Math.max(0, Number(tempMaxPrice)) : undefined;
    onPriceChange(parsedMin, parsedMax);
    onToggleInStock(tempInStock);
    onToggleDiscount(tempDiscount);
    onSelectSort(tempSort);
    onClose();
  };

  const handleReset = () => {
    telegramService.haptic('light');
    setTempCategory('all');
    setTempMinPrice('');
    setTempMaxPrice('');
    setTempInStock(false);
    setTempDiscount(false);
    setTempSort('popular');
    onReset();
  };

  const pricePresets = [
    { label: 'Barchasi', min: undefined, max: undefined },
    { label: '20 000 gacha', min: undefined, max: 20000 },
    { label: '20 000 - 50 000', min: 20000, max: 50000 },
    { label: '50 000 - 100 000', min: 50000, max: 100000 },
    { label: '100 000+', min: 100000, max: undefined },
  ];

  const sortOptions: Array<{ id: SearchSortOption; label: string; icon: string }> = [
    { id: 'popular', label: t('sortPopular'), icon: '🔥' },
    { id: 'price_asc', label: t('sortPriceAsc'), icon: '💸' },
    { id: 'price_desc', label: t('sortPriceDesc'), icon: '💰' },
    { id: 'newest', label: t('sortNewest'), icon: '🆕' },
    { id: 'rating', label: t('sortRating'), icon: '⭐' },
    { id: 'discount', label: t('sortDiscount'), icon: '🏷️' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300 border-t border-stone-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 bg-stone-50/70">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-red-600" />
            <h3 className="font-heading font-extrabold text-base text-stone-900">
              {t('filters')}
            </h3>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleReset}
              className="text-xs font-semibold text-stone-500 hover:text-red-600 flex items-center gap-1 active:scale-95 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('resetFilters')}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full bg-stone-200/80 hover:bg-stone-300 text-stone-600 active:scale-90"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* 1. Sort Options */}
          <div className="space-y-2.5">
            <label className="text-xs font-extrabold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-red-600" />
              <span>{t('sortLabel')}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {sortOptions.map((opt) => {
                const isSelected = tempSort === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => {
                      telegramService.haptic('selection');
                      setTempSort(opt.id);
                    }}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold border transition-all text-left ${
                      isSelected
                        ? 'bg-red-50 border-red-500 text-red-700 shadow-2xs'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span className="text-sm">{opt.icon}</span>
                    <span className="truncate flex-1">{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Categories */}
          <div className="space-y-2.5">
            <label className="text-xs font-extrabold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-red-600" />
              <span>{t('categoriesTitle')}</span>
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1 border border-stone-100 rounded-2xl bg-stone-50/50">
              <button
                onClick={() => {
                  telegramService.haptic('selection');
                  setTempCategory('all');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  tempCategory === 'all'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                }`}
              >
                {t('filterAllCategories')}
              </button>

              {categories.map((cat) => {
                const isSelected = tempCategory === cat.id;
                const catName = language === 'uz' ? cat.nameUz || (cat as any).name_uz : cat.nameRu || (cat as any).name_ru;
                return (
                  <button
                    key={cat.id}
                    onClick={() => {
                      telegramService.haptic('selection');
                      setTempCategory(cat.id);
                    }}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <span>{cat.icon || '📁'}</span>
                    <span>{catName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Price Range */}
          <div className="space-y-2.5">
            <label className="text-xs font-extrabold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
              <span>💰</span>
              <span>{t('filterPrice')} (UZS)</span>
            </label>

            {/* Quick Price Presets */}
            <div className="flex flex-wrap gap-1.5">
              {pricePresets.map((preset, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    telegramService.haptic('selection');
                    setTempMinPrice(preset.min ? String(preset.min) : '');
                    setTempMaxPrice(preset.max ? String(preset.max) : '');
                  }}
                  className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 text-[11px] font-semibold rounded-lg transition-all"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-[11px] text-stone-400 font-medium ml-1">
                  {t('filterPriceMin')}
                </span>
                <input
                  type="number"
                  value={tempMinPrice}
                  onChange={(e) => setTempMinPrice(e.target.value)}
                  placeholder="0"
                  className="w-full mt-1 px-3 py-2 bg-stone-50 border border-stone-200 focus:border-red-500 focus:bg-white rounded-xl text-xs font-bold text-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <span className="text-[11px] text-stone-400 font-medium ml-1">
                  {t('filterPriceMax')}
                </span>
                <input
                  type="number"
                  value={tempMaxPrice}
                  onChange={(e) => setTempMaxPrice(e.target.value)}
                  placeholder="200 000"
                  className="w-full mt-1 px-3 py-2 bg-stone-50 border border-stone-200 focus:border-red-500 focus:bg-white rounded-xl text-xs font-bold text-stone-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 4. Quick Toggles (In Stock & Discounts) */}
          <div className="space-y-2 pt-1 border-t border-stone-100">
            <label className="flex items-center justify-between p-3 rounded-2xl bg-stone-50 border border-stone-200/80 cursor-pointer hover:bg-stone-100/60 transition-all">
              <span className="text-xs font-bold text-stone-800 flex items-center gap-2">
                <span>📦</span>
                <span>{t('filterOnlyInStock')}</span>
              </span>
              <input
                type="checkbox"
                checked={tempInStock}
                onChange={(e) => {
                  telegramService.haptic('selection');
                  setTempInStock(e.target.checked);
                }}
                className="w-4 h-4 text-red-600 rounded-md focus:ring-red-500 border-stone-300"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-2xl bg-red-50/50 border border-red-200/60 cursor-pointer hover:bg-red-50 transition-all">
              <span className="text-xs font-bold text-red-900 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-red-600" />
                <span>{t('filterOnlyDiscount')}</span>
              </span>
              <input
                type="checkbox"
                checked={tempDiscount}
                onChange={(e) => {
                  telegramService.haptic('selection');
                  setTempDiscount(e.target.checked);
                }}
                className="w-4 h-4 text-red-600 rounded-md focus:ring-red-500 border-red-300"
              />
            </label>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-stone-100 bg-white">
          <button
            onClick={handleApply}
            className="w-full py-3 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-extrabold text-sm rounded-2xl shadow-md shadow-red-600/20 flex items-center justify-center gap-2 transition-all"
          >
            <span>{t('applyFilters')}</span>
            <span className="px-2 py-0.5 bg-red-700/80 rounded-full text-xs">
              {totalFilteredCount} ta
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
