import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { Search, ChevronRight, LayoutGrid, List, Sparkles, ShoppingBag } from 'lucide-react';

export const CategoriesScreen: React.FC = () => {
  const {
    categories,
    products,
    setSelectedCategoryId,
    navigate,
    language,
    t,
  } = useApp();

  const [categorySearch, setCategorySearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const filteredCategories = categories.filter((cat) => {
    const term = categorySearch.toLowerCase();
    const nameUz = cat.name_uz || cat.nameUz || '';
    const nameRu = cat.name_ru || cat.nameRu || '';
    const descUz = cat.description_uz || cat.descriptionUz || '';
    return (
      nameUz.toLowerCase().includes(term) ||
      nameRu.toLowerCase().includes(term) ||
      descUz.toLowerCase().includes(term)
    );
  });

  return (
    <div className="flex-1 flex flex-col pb-28">
      <Header title={t('categoriesTitle')} showSearch={false} />

      <main className="flex-1 px-4 py-3.5 space-y-3.5 max-w-lg mx-auto w-full">
        {/* Category search bar + View Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder={language === 'uz' ? 'Bo‘limlar va toifalarni qidirish...' : 'Поиск разделов и категорий...'}
              className="w-full pl-9 pr-4 py-2.5 bg-white border border-stone-200/90 rounded-2xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-red-500 shadow-2xs"
            />
            {categorySearch && (
              <button
                onClick={() => setCategorySearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full bg-stone-100"
              >
                ×
              </button>
            )}
          </div>

          <div className="flex items-center bg-white border border-stone-200/90 rounded-2xl p-1 shadow-2xs">
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-xl transition-all ${
                viewMode === 'list'
                  ? 'bg-red-600 text-white shadow-2xs'
                  : 'text-stone-400 hover:text-stone-600'
              }`}
              title="Ro‘yxat ko‘rinishi"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-xl transition-all ${
                viewMode === 'grid'
                  ? 'bg-red-600 text-white shadow-2xs'
                  : 'text-stone-400 hover:text-stone-600'
              }`}
              title="Katak ko‘rinishi"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* All Products Quick Link Card */}
        <div
          onClick={() => {
            setSelectedCategoryId(null);
            navigate('catalog', { categoryId: null });
          }}
          className="bg-linear-to-r from-red-600 to-rose-600 rounded-2xl p-3.5 text-white shadow-sm flex items-center justify-between cursor-pointer hover:opacity-95 active:scale-[0.99] transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-xl shadow-xs">
              <ShoppingBag className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-heading font-black text-sm text-white">
                {language === 'uz' ? 'Barcha mahsulotlar' : 'Все товары'}
              </div>
              <div className="text-[11px] text-red-100 font-medium">
                {t('allProductsCount', { count: products.length })}
              </div>
            </div>
          </div>
          <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center">
            <ChevronRight className="w-4 h-4 text-white" />
          </div>
        </div>

        {/* Vertical Marketplace List Mode */}
        {viewMode === 'list' ? (
          <div className="bg-white rounded-3xl border border-stone-200/90 shadow-2xs divide-y divide-stone-100 overflow-hidden">
            {filteredCategories.map((cat) => {
              const count = products.filter(
                (p) => p.category_id === cat.id || p.categoryId === cat.id
              ).length;
              const title =
                language === 'uz'
                  ? cat.name_uz || cat.nameUz
                  : cat.name_ru || cat.nameRu;
              const desc =
                language === 'uz'
                  ? cat.description_uz || cat.descriptionUz
                  : cat.description_ru || cat.descriptionRu;

              return (
                <div
                  key={cat.id}
                  id={`category-item-${cat.slug || cat.id}`}
                  onClick={() => {
                    setSelectedCategoryId(cat.id);
                    navigate('catalog', { categoryId: cat.id });
                  }}
                  className="p-3 sm:p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-stone-50 active:bg-stone-100 transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Category Icon Badge */}
                    <div className="w-12 h-12 rounded-2xl bg-stone-100/90 border border-stone-200/60 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 group-hover:bg-red-50 transition-all shadow-2xs overflow-hidden">
                      {cat.image ? (
                        <img
                          src={cat.image}
                          alt={title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span>{cat.icon || '🛍'}</span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-heading font-black text-sm text-stone-900 group-hover:text-red-600 transition-colors truncate">
                          {title}
                        </h3>
                        {count > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-stone-100 text-stone-600 group-hover:bg-red-100 group-hover:text-red-700 transition-colors shrink-0">
                            {count}
                          </span>
                        )}
                      </div>
                      {desc && (
                        <p className="text-[11px] text-stone-500 font-medium line-clamp-1 mt-0.5">
                          {desc}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="w-7 h-7 rounded-full bg-stone-100/80 group-hover:bg-red-50 text-stone-400 group-hover:text-red-600 flex items-center justify-center transition-colors shrink-0">
                    <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Grid View Mode */
          <div className="grid grid-cols-2 gap-3">
            {filteredCategories.map((cat) => {
              const count = products.filter(
                (p) => p.category_id === cat.id || p.categoryId === cat.id
              ).length;
              const title =
                language === 'uz'
                  ? cat.name_uz || cat.nameUz
                  : cat.name_ru || cat.nameRu;
              const desc =
                language === 'uz'
                  ? cat.description_uz || cat.descriptionUz
                  : cat.description_ru || cat.descriptionRu;

              return (
                <div
                  key={cat.id}
                  id={`category-card-${cat.slug || cat.id}`}
                  onClick={() => {
                    setSelectedCategoryId(cat.id);
                    navigate('catalog', { categoryId: cat.id });
                  }}
                  className="bg-white rounded-3xl p-3 border border-stone-200/90 shadow-2xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between active:scale-[0.98]"
                >
                  <div>
                    <div className="relative aspect-4/3 rounded-2xl overflow-hidden bg-stone-100 mb-2.5">
                      {cat.image ? (
                        <img
                          src={cat.image}
                          alt={title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-4xl">
                          {cat.icon || '🛍'}
                        </div>
                      )}
                      <div className="absolute top-2 left-2 w-8 h-8 rounded-xl bg-white/90 backdrop-blur-xs flex items-center justify-center text-base shadow-xs">
                        {cat.icon || '🛍'}
                      </div>
                    </div>

                    <h3 className="font-heading font-black text-xs sm:text-sm text-stone-900 group-hover:text-red-600 transition-colors line-clamp-1">
                      {title}
                    </h3>

                    {desc && (
                      <p className="text-[10px] text-stone-400 line-clamp-1 mt-0.5">
                        {desc}
                      </p>
                    )}
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-stone-500">
                      {t('allProductsCount', { count })}
                    </span>
                    <div className="w-5 h-5 rounded-full bg-stone-100 group-hover:bg-red-50 text-stone-400 group-hover:text-red-600 flex items-center justify-center transition-colors">
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredCategories.length === 0 && (
          <div className="text-center py-12 space-y-2 bg-white rounded-3xl border border-stone-200/90 p-6">
            <div className="text-3xl">🔍</div>
            <div className="font-bold text-stone-700 text-sm">{t('noResultsFound')}</div>
            <p className="text-xs text-stone-400 max-w-xs mx-auto">{t('noResultsTip')}</p>
          </div>
        )}
      </main>
    </div>
  );
};
