import { db } from './database';
import { Category } from '../types';
import { INITIAL_CATEGORIES } from '../data/mockData';

export const categoryService = {
  getAllCategories(onlyActive: boolean = false): Category[] {
    let cats = db.getCategories();
    if (!cats || cats.length === 0) {
      cats = [...INITIAL_CATEGORIES];
    }
    if (onlyActive) {
      return cats.filter((c) => c.is_active);
    }
    return cats;
  },

  getCategoryById(id: string): Category | undefined {
    return db.getCategoryById(id);
  },

  createCategory(data: {
    name_uz: string;
    name_ru?: string;
    icon?: string;
    image?: string;
    sort_order?: number;
    description_uz?: string;
    description_ru?: string;
  }): Category {
    return db.insertCategory({
      name_uz: data.name_uz.trim(),
      name_ru: (data.name_ru || data.name_uz).trim(),
      icon: data.icon || '📦',
      image: data.image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=400&auto=format&fit=crop&q=80',
      sort_order: data.sort_order,
      description_uz: data.description_uz,
      description_ru: data.description_ru,
      is_active: true,
    });
  },

  updateCategory(id: string, updates: Partial<Category>): Category | null {
    return db.updateCategory(id, updates);
  },

  deleteCategory(id: string): boolean {
    return db.deleteCategory(id);
  },

  toggleCategoryActive(id: string): Category | null {
    const cat = db.getCategoryById(id);
    if (!cat) return null;
    return db.updateCategory(id, { is_active: !cat.is_active });
  },
};
