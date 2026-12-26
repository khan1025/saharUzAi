import React, { useState } from 'react';
import { Plus, Edit2, Trash2, CheckCircle2, XCircle, FolderPlus, Layers, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Category } from '../../types';
import { categoryService } from '../../services/categoryService';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

const EMOJI_OPTIONS = ['🍞', '🥛', '🍎', '🥩', '🥤', '🧼', '🍫', '🧃', '🍗', '🥚', '🥫', '📦', '🛒', '⚡️'];

export const AdminCategoriesTab: React.FC = () => {
  const { categories, products, addCategory, showToast, language } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  // Form fields
  const [formNameUz, setFormNameUz] = useState('');
  const [formNameRu, setFormNameRu] = useState('');
  const [formIcon, setFormIcon] = useState('📦');
  const [formSortOrder, setFormSortOrder] = useState('1');
  const [formIsActive, setFormIsActive] = useState(true);

  const openAddModal = () => {
    setEditingCategory(null);
    setFormNameUz('');
    setFormNameRu('');
    setFormIcon('📦');
    setFormSortOrder(String(categories.length + 1));
    setFormIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategory(cat);
    setFormNameUz(cat.name_uz || cat.nameUz || '');
    setFormNameRu(cat.name_ru || cat.nameRu || '');
    setFormIcon(cat.icon || '📦');
    setFormSortOrder(String(cat.sort_order || cat.order || 1));
    setFormIsActive(cat.is_active !== undefined ? cat.is_active : (cat.isActive !== false));
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNameUz.trim()) {
      showToast('Bo‘lim nomini kiriting', 'warning');
      return;
    }

    const orderNum = parseInt(formSortOrder, 10) || 1;

    if (editingCategory) {
      categoryService.updateCategory(editingCategory.id, {
        name_uz: formNameUz.trim(),
        name_ru: formNameRu.trim() || formNameUz.trim(),
        icon: formIcon,
        sort_order: orderNum,
        is_active: formIsActive,
      });
      showToast(language === 'uz' ? 'Bo‘lim yangilandi' : 'Категория обновлена', 'success');
    } else {
      addCategory({
        name_uz: formNameUz.trim(),
        name_ru: formNameRu.trim() || formNameUz.trim(),
        icon: formIcon,
        sort_order: orderNum,
        is_active: formIsActive,
      });
      showToast(language === 'uz' ? 'Yangi bo‘lim qo‘shildi' : 'Категория добавлена', 'success');
    }

    setIsModalOpen(false);
  };

  const isSuperAdmin = authService.isSuperAdmin();

  const deleteCategoryViaApi = async (cat: Category) => {
    const res = await fetch(`/api/admin/categories/${encodeURIComponent(cat.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        ...authService.getAdminAuthHeaders(),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Bo‘limni o‘chirishda xatolik yuz berdi');
    }
    categoryService.deleteCategory(cat.id);
  };

  const handleDelete = async (cat: Category) => {
    const prodsCount = products.filter(
      (p) => p.category_id === cat.id || p.categoryId === cat.id
    ).length;

    if (
      window.confirm(
        `"${cat.name_uz || cat.nameUz}" bo‘limini o‘chirmoqchimisiz? (Unda ${prodsCount} ta tovar mavjud)`
      )
    ) {
      try {
        await deleteCategoryViaApi(cat);
        showToast(language === 'uz' ? 'Bo‘lim o‘chirildi' : 'Категория удалена', 'info');
      } catch (err: any) {
        showToast(err?.message || 'Bo‘limni o‘chirib bo‘lmadi', 'warning');
      }
    }
  };

  const handleToggleActive = (cat: Category) => {
    const current = cat.is_active !== undefined ? cat.is_active : cat.isActive !== false;
    categoryService.updateCategory(cat.id, { is_active: !current, isActive: !current });
  };

  return (
    <div className="space-y-4">
      {/* Header & Add Button */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
            Katalog bo‘limlari ({categories.length})
          </h3>
          <p className="text-xs text-zinc-500">Mijozlar ilovasi uchun toifalar ro‘yxati</p>
        </div>
        <button
          onClick={openAddModal}
          className="px-3.5 py-2 bg-red-600 hover:bg-red-700 active:scale-95 transition-all text-white text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-md shadow-red-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi bo‘lim</span>
        </button>
      </div>

      {/* Categories Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {categories.map((cat) => {
          const prodsCount = products.filter(
            (p) => p.category_id === cat.id || p.categoryId === cat.id
          ).length;
          const isActive = cat.is_active !== undefined ? cat.is_active : cat.isActive !== false;

          return (
            <SwipeToDelete
              key={cat.id}
              itemId={cat.id}
              scope="admin-categories"
              disabled={!isSuperAdmin}
              confirmRequired
              confirmTitle="Bo‘limni o‘chirish"
              confirmMessage={`"${cat.name_uz || cat.nameUz}" bo‘limini o‘chirmoqchimisiz? (${prodsCount} ta mahsulot biriktirilgan)`}
              confirmLabel="O‘chirish"
              deleteLabel="O‘chirish"
              successMessage={`"${cat.name_uz || cat.nameUz}" bo‘limi o‘chirildi`}
              roundedClassName="rounded-2xl"
              onDelete={() => deleteCategoryViaApi(cat)}
            >
              <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between gap-3 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all h-full">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-xl shrink-0">
                      {cat.icon || '📦'}
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {cat.name_uz || cat.nameUz}
                      </h4>
                      {cat.name_ru && (
                        <p className="text-xs text-zinc-400">{cat.name_ru || cat.nameRu}</p>
                      )}
                      <span className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-0.5 inline-block">
                        {prodsCount} ta tovar
                      </span>
                    </div>
                  </div>

                  <span className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold rounded-md text-zinc-500">
                    #{cat.sort_order || cat.order || 1}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    onClick={() => handleToggleActive(cat)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors ${
                      isActive
                        ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 hover:bg-zinc-200'
                    }`}
                  >
                    {isActive ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Faol
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5" /> Nofaol
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(cat)}
                      className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300"
                      title="Tahrirlash"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {isSuperAdmin && (
                      <button
                        onClick={() => handleDelete(cat)}
                        className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/50 hover:bg-red-100 text-red-600"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </SwipeToDelete>
          );
        })}
      </div>

      {/* Add / Edit Category Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-md p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-bold text-base">
                {editingCategory ? 'Bo‘limni tahrirlash' : 'Yangi bo‘lim qo‘shish'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Nomi (O‘zbekcha) *
                </label>
                <input
                  type="text"
                  value={formNameUz}
                  onChange={(e) => setFormNameUz(e.target.value)}
                  placeholder="Masalan: Meva va sabzavotlar"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Nomi (Ruscha)
                </label>
                <input
                  type="text"
                  value={formNameRu}
                  onChange={(e) => setFormNameRu(e.target.value)}
                  placeholder="Например: Фрукты и овощи"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                />
              </div>

              {/* Icon & Sort Order */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Belgisi (Emoji)
                  </label>
                  <input
                    type="text"
                    value={formIcon}
                    onChange={(e) => setFormIcon(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-base text-center focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                  <div className="flex gap-1 flex-wrap mt-2">
                    {EMOJI_OPTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setFormIcon(em)}
                        className="w-6 h-6 rounded bg-zinc-100 dark:bg-zinc-800 text-xs hover:bg-zinc-200 flex items-center justify-center"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Tartib raqami
                  </label>
                  <input
                    type="number"
                    value={formSortOrder}
                    onChange={(e) => setFormSortOrder(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 accent-red-600"
                  />
                  <span>Bo‘lim faol (Katalogda ko‘rinadi)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-red-600/20"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Saqlash</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
