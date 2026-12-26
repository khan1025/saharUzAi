import React, { useState, useEffect, useMemo } from 'react';
import {
  Zap,
  Plus,
  Clock,
  Tag,
  Percent,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Edit,
  Send,
  Eye,
  Pause,
  Play,
  Flame,
  Calendar,
  Layers,
  ArrowRight,
  Sparkles,
  Search,
  X,
  Check,
} from 'lucide-react';
import { db } from '../../services/database';
import { promotionService } from '../../services/promotionService';
import {
  Promotion,
  PromotionType,
  PromotionStatus,
  DiscountType,
  Product,
  Category,
} from '../../types';
import { haptic } from '../../utils/haptic';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

export const AdminPromotionsTab: React.FC = () => {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'ALL' | 'ACTIVE' | 'UPCOMING' | 'EXPIRED'>('ALL');
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState<string | null>(null);
  const [broadcastMessage, setBroadcastMessage] = useState<string | null>(null);

  // Form states
  const [formNameUz, setFormNameUz] = useState('');
  const [formNameRu, setFormNameRu] = useState('');
  const [formDescriptionUz, setFormDescriptionUz] = useState('');
  const [formDescriptionRu, setFormDescriptionRu] = useState('');
  const [formType, setFormType] = useState<PromotionType>('FLASH_SALE');
  const [formDiscountType, setFormDiscountType] = useState<DiscountType>('PERCENTAGE');
  const [formDiscountValue, setFormDiscountValue] = useState<number>(20);
  const [formProductId, setFormProductId] = useState<string>('');
  const [formCategoryId, setFormCategoryId] = useState<string>('');
  const [formBadgeUz, setFormBadgeUz] = useState('');
  const [formBadgeRu, setFormBadgeRu] = useState('');
  const [formStartAt, setFormStartAt] = useState('');
  const [formEndAt, setFormEndAt] = useState('');
  const [formUsageLimit, setFormUsageLimit] = useState<number>(100);
  const [formPerCustomerLimit, setFormPerCustomerLimit] = useState<number>(5);
  const [formPriority, setFormPriority] = useState<number>(5);

  // Searchable Product Picker Modal State (Replaces native iOS select wheel)
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [productPickerSearch, setProductPickerSearch] = useState('');
  const [productPickerCategory, setProductPickerCategory] = useState<string>('ALL');

  const selectedPromoProduct = useMemo(
    () => products.find((p) => p.id === formProductId),
    [products, formProductId]
  );

  const filteredPickerProducts = useMemo(() => {
    let list = products;
    if (productPickerCategory !== 'ALL') {
      list = list.filter((p) => (p.category_id || p.categoryId) === productPickerCategory);
    }
    if (productPickerSearch.trim()) {
      list = list.filter((p) => matchesProductSearch(p, productPickerSearch));
    }
    return list;
  }, [products, productPickerCategory, productPickerSearch]);

  const loadData = () => {
    setPromotions(db.getPromotions());
    setProducts(db.getProducts());
    setCategories(db.getCategories());
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      setPromotions(db.getPromotions());
    });
    return () => unsub();
  }, []);

  const resetForm = () => {
    const now = new Date();
    const defaultEnd = new Date(now.getTime() + 3600 * 24 * 1000);
    
    // Format for datetime-local input
    const formatDateTime = (d: Date) => {
      const pad = (n: number) => (n < 10 ? '0' + n : n);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    setFormNameUz('');
    setFormNameRu('');
    setFormDescriptionUz('');
    setFormDescriptionRu('');
    setFormType('FLASH_SALE');
    setFormDiscountType('PERCENTAGE');
    setFormDiscountValue(20);
    setFormProductId(products[0]?.id || '');
    setFormCategoryId('');
    setFormBadgeUz('🔥 Flash Sale');
    setFormBadgeRu('🔥 Flash Sale');
    setFormStartAt(formatDateTime(now));
    setFormEndAt(formatDateTime(defaultEnd));
    setFormUsageLimit(100);
    setFormPerCustomerLimit(5);
    setFormPriority(5);
    setEditingPromo(null);
  };

  const handleOpenCreate = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (promo: Promotion) => {
    setEditingPromo(promo);
    setFormNameUz(promo.nameUz);
    setFormNameRu(promo.nameRu);
    setFormDescriptionUz(promo.descriptionUz || '');
    setFormDescriptionRu(promo.descriptionRu || '');
    setFormType(promo.type);
    setFormDiscountType(promo.discountType);
    setFormDiscountValue(promo.discountValue);
    setFormProductId(promo.productId || '');
    setFormCategoryId(promo.categoryId || '');
    setFormBadgeUz(promo.badgeTextUz || '');
    setFormBadgeRu(promo.badgeTextRu || '');

    const formatISOToLocal = (iso: string) => {
      try {
        const d = new Date(iso);
        const pad = (n: number) => (n < 10 ? '0' + n : n);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      } catch {
        return '';
      }
    };

    setFormStartAt(formatISOToLocal(promo.startAt));
    setFormEndAt(formatISOToLocal(promo.endAt));
    setFormUsageLimit(promo.usageLimit || 100);
    setFormPerCustomerLimit(promo.perCustomerLimit || 5);
    setFormPriority(promo.priority || 5);
    setIsModalOpen(true);
  };

  const handleSavePromo = (e: React.FormEvent) => {
    e.preventDefault();
    haptic.impact('medium');

    const startISO = new Date(formStartAt).toISOString();
    const endISO = new Date(formEndAt).toISOString();

    const payload: Partial<Promotion> = {
      nameUz: formNameUz,
      nameRu: formNameRu || formNameUz,
      descriptionUz: formDescriptionUz,
      descriptionRu: formDescriptionRu,
      type: formType,
      discountType: formDiscountType,
      discountValue: Number(formDiscountValue),
      productId: formProductId || undefined,
      categoryId: formCategoryId || undefined,
      badgeTextUz: formBadgeUz,
      badgeTextRu: formBadgeRu,
      startAt: startISO,
      endAt: endISO,
      usageLimit: Number(formUsageLimit),
      perCustomerLimit: Number(formPerCustomerLimit),
      priority: Number(formPriority),
      status: 'ACTIVE',
      isActive: true,
    };

    if (editingPromo) {
      db.updatePromotion(editingPromo.id, payload);
    } else {
      db.insertPromotion(payload);
    }

    setIsModalOpen(false);
    loadData();
  };

  const handleToggleStatus = (promo: Promotion) => {
    haptic.impact('light');
    const newStatus = promo.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    db.updatePromotion(promo.id, {
      status: newStatus,
      isActive: newStatus === 'ACTIVE',
    });
    loadData();
  };

  const deletePromotionViaApi = async (id: string) => {
    const res = await fetch(`/api/admin/promotions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Aksiyani o‘chirishda xatolik yuz berdi');
    }
    haptic.notification('warning');
    db.deletePromotion(id);
    loadData();
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Haqiqatan ham "${name}" aksiyasini o‘chirmoqchimisiz?`)) {
      try {
        await deletePromotionViaApi(id);
      } catch (e: any) {
        console.error('Promotion delete error:', e);
      }
    }
  };

  const handleBroadcast = async (promoId: string) => {
    setIsBroadcasting(promoId);
    haptic.impact('medium');
    const res = await promotionService.broadcastFlashSaleNotification(promoId);
    setIsBroadcasting(null);
    setBroadcastMessage(res.message);
    setTimeout(() => setBroadcastMessage(null), 4000);
  };

  // Selected product profit impact calculation simulation
  const selectedProduct = products.find((p) => p.id === formProductId);
  const profitSimulation = selectedProduct
    ? promotionService.calculatePromotionProfitImpact(
        selectedProduct,
        formDiscountType,
        Number(formDiscountValue)
      )
    : null;

  // Filter promotions by active sub-tab
  const now = Date.now();
  const filteredPromos = promotions.filter((p) => {
    const start = new Date(p.startAt).getTime();
    const end = new Date(p.endAt).getTime();
    const isExpired = now > end;
    const isUpcoming = now < start;
    const isActive = !isExpired && !isUpcoming && p.status === 'ACTIVE';

    if (activeSubTab === 'ACTIVE') return isActive;
    if (activeSubTab === 'UPCOMING') return isUpcoming;
    if (activeSubTab === 'EXPIRED') return isExpired;
    return true;
  });

  // KPI calculations
  const activeCount = promotions.filter((p) => {
    const end = new Date(p.endAt).getTime();
    return p.isActive && p.status === 'ACTIVE' && now <= end;
  }).length;
  const totalOrdersWithPromo = promotions.reduce((acc, p) => acc + (p.ordersCount || 0), 0);
  const totalPromoRevenue = promotions.reduce((acc, p) => acc + (p.totalRevenue || 0), 0);
  const totalDiscountDistributed = promotions.reduce((acc, p) => acc + (p.totalDiscountAmount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-orange-100 dark:bg-orange-950/60 text-orange-600 rounded-xl">
              <Flame className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">
                🔥 Flash Sale & Chegirmalar Boshqaruvi
              </h2>
              <p className="text-xs text-zinc-500">
                11-Bosqich: Vaqtli chegirmalar, avtomatlashtirilgan keshbek, vaqt zonalari va real vaqt hisob-kitobi
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-orange-500/20 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi Aksiya Yaratish</span>
        </button>
      </div>

      {broadcastMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-xs font-bold animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{broadcastMessage}</span>
        </div>
      )}

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Faol Aksiyalar</span>
            <Zap className="w-4 h-4 text-orange-500" />
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{activeCount}</p>
          <p className="text-xs text-emerald-600 font-medium mt-1">Hozir mijozlarga ko‘rsatilmoqda</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Aksiya Buyurtmalari</span>
            <Tag className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{totalOrdersWithPromo}</p>
          <p className="text-xs text-zinc-500 mt-1">Chegirma orqali xarid qilingan</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Berilgan Chegirma</span>
            <Percent className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-purple-600">
            {totalDiscountDistributed.toLocaleString()} <span className="text-xs font-bold text-zinc-400">UZS</span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">Mijozlar tejab qolgan summa</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Aksiya Savdosi</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">
            {totalPromoRevenue.toLocaleString()} <span className="text-xs font-bold text-zinc-400">UZS</span>
          </p>
          <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1 font-medium">Katalog konversiyasi</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2 overflow-x-auto">
        {(['ALL', 'ACTIVE', 'UPCOMING', 'EXPIRED'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveSubTab(tab)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeSubTab === tab
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {tab === 'ALL' && `Barchasi (${promotions.length})`}
            {tab === 'ACTIVE' && `Faollar (${activeCount})`}
            {tab === 'UPCOMING' && 'Kutilayotganlar'}
            {tab === 'EXPIRED' && 'Muddati o‘tgan'}
          </button>
        ))}
      </div>

      {/* Promotions List Table / Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPromos.length === 0 ? (
          <div className="col-span-2 bg-white dark:bg-zinc-900 p-12 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <Flame className="w-12 h-12 text-zinc-300 dark:text-zinc-700 mx-auto mb-3" />
            <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">Ushbu bo‘limda aksiyalar mavjud emas</p>
            <p className="text-xs text-zinc-400 mt-1">Yangi Flash Sale yoki Chegirma e’lon qilish uchun yuqoridagi tugmani bosing</p>
          </div>
        ) : (
          filteredPromos.map((promo) => {
            const start = new Date(promo.startAt).getTime();
            const end = new Date(promo.endAt).getTime();
            const isExpired = now > end;
            const isUpcoming = now < start;
            const isActive = !isExpired && !isUpcoming && promo.status === 'ACTIVE';

            return (
              <SwipeToDelete
                key={promo.id}
                itemId={promo.id}
                scope="admin-promotions"
                confirmRequired
                confirmTitle="Aksiyani o‘chirish"
                confirmMessage={`"${promo.nameUz}" aksiyasini butunlay o‘chirmoqchimisiz?`}
                deleteLabel="O‘chirish"
                successMessage="Aksiya o‘chirildi"
                roundedClassName="rounded-2xl"
                onDelete={() => deletePromotionViaApi(promo.id)}
              >
              <div
                className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-xs flex flex-col justify-between space-y-4 hover:border-orange-200 dark:hover:border-orange-900/50 transition-all h-full"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-orange-100 dark:bg-orange-950/80 text-orange-600">
                        {promo.type === 'FLASH_SALE' ? '🔥 FLASH SALE' : '🏷️ CHEGIRMA'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                          isActive
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700'
                            : isUpcoming
                            ? 'bg-blue-100 dark:bg-blue-950 text-blue-700'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {isActive ? '● FAOL' : isUpcoming ? '⏰ KUTILMOQDA' : 'O‘TGAN'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleToggleStatus(promo)}
                        title={promo.status === 'ACTIVE' ? 'To‘xtatish' : 'Faollashtirish'}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        {promo.status === 'ACTIVE' ? <Pause className="w-4 h-4 text-amber-500" /> : <Play className="w-4 h-4 text-emerald-500" />}
                      </button>
                      <button
                        onClick={() => handleOpenEdit(promo)}
                        title="Tahrirlash"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        <Edit className="w-4 h-4 text-blue-500" />
                      </button>
                      <button
                        onClick={() => handleDelete(promo.id, promo.nameUz)}
                        title="O‘chirish"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 mt-2 line-clamp-1">
                    {promo.nameUz}
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1 line-clamp-2">
                    {promo.descriptionUz || 'Tavsif ko‘rsatilmagan'}
                  </p>

                  {/* Target Product or Category */}
                  <div className="mt-3 p-2.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl text-xs space-y-1">
                    {promo.product && (
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-500">Mahsulot:</span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">{promo.product.name_uz}</span>
                      </div>
                    )}
                    {promo.category && (
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-500">Kategoriya:</span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">{promo.category.name_uz}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-500">Chegirma qiymati:</span>
                      <span className="font-black text-orange-600">
                        {promo.discountType === 'PERCENTAGE'
                          ? `-${promo.discountValue}%`
                          : `-${promo.discountValue.toLocaleString()} UZS`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer with Limits & Actions */}
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs flex items-center justify-between">
                  <div className="text-zinc-500 space-y-0.5">
                    <p>
                      Muddati: <span className="font-semibold text-zinc-700 dark:text-zinc-300">{new Date(promo.endAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })} ({new Date(promo.endAt).toLocaleDateString('uz-UZ')})</span>
                    </p>
                    <p>
                      Foydalanildi: <span className="font-bold text-zinc-800 dark:text-zinc-200">{promo.usageCount} / {promo.usageLimit}</span>
                    </p>
                  </div>

                  <button
                    onClick={() => handleBroadcast(promo.id)}
                    disabled={isBroadcasting === promo.id || !promo.isActive}
                    className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold rounded-xl transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isBroadcasting === promo.id ? 'Yuborilmoqda...' : 'E’lon qilish'}</span>
                  </button>
                </div>
              </div>
              </SwipeToDelete>
            );
          })
        )}
      </div>

      {/* Modal: Create / Edit Promotion */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Flame className="w-5 h-5 text-orange-500" />
                <span>{editingPromo ? 'Aksiyani Tahrirlash' : 'Yangi Flash Sale / Chegirma Yaratish'}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="space-y-4">
              {/* Promotion Title */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Aksiya nomi (O‘zbekcha) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameUz}
                    onChange={(e) => setFormNameUz(e.target.value)}
                    placeholder="Masalan: 🔥 Tandir non -30% maxsus narxda!"
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Aksiya nomi (Ruscha)
                  </label>
                  <input
                    type="text"
                    value={formNameRu}
                    onChange={(e) => setFormNameRu(e.target.value)}
                    placeholder="Например: 🔥 Скидка -30% на Тандыр нон!"
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Type and Target Product */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Aksiya turi
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as PromotionType)}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="FLASH_SALE">🔥 Flash Sale (Tezkor aksiya)</option>
                    <option value="PRODUCT_DISCOUNT">🏷️ Mahsulot chegirmasi</option>
                    <option value="CATEGORY_DISCOUNT">📂 Bo‘lim chegirmasi</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Mo‘ljal mahsulot (Flash Sale / Chegirma)
                  </label>
                  {selectedPromoProduct ? (
                    <div className="flex items-center justify-between p-2 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 rounded-xl">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <img
                          src={selectedPromoProduct.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=100'}
                          alt=""
                          className="w-9 h-9 object-cover rounded-lg border border-orange-200 shrink-0 bg-white"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-xs text-zinc-900 dark:text-zinc-100 truncate">
                            {selectedPromoProduct.name_uz || selectedPromoProduct.nameUz}
                          </h4>
                          <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                            <span>{selectedPromoProduct.barcode || 'Kodsiz'}</span>
                            <span>•</span>
                            <span className="font-bold text-orange-600">
                              {selectedPromoProduct.price.toLocaleString()} UZS
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-1.5">
                        <button
                          type="button"
                          onClick={() => setIsProductPickerOpen(true)}
                          className="px-2 py-1 text-[11px] font-bold text-orange-700 bg-white dark:bg-zinc-800 rounded-lg border border-orange-200 hover:bg-orange-100 cursor-pointer shadow-2xs"
                        >
                          O‘zgartirish
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormProductId('')}
                          className="p-1 text-zinc-400 hover:text-red-600 rounded-lg cursor-pointer"
                          title="Tozalash"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsProductPickerOpen(true)}
                      className="w-full py-2.5 px-3 bg-zinc-50 dark:bg-zinc-800 hover:bg-orange-50 dark:hover:bg-orange-950/20 border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-orange-400 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Search className="w-4 h-4 text-orange-500" />
                      <span>Mahsulotni qidirib tanlash...</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Mo‘ljal kategoriya (Ixtiyoriy)
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="">(Barcha kategoriyalar)</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_uz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Discount Settings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-orange-50/50 dark:bg-orange-950/30 rounded-2xl border border-orange-100 dark:border-orange-900/40">
                <div>
                  <label className="block text-xs font-bold text-orange-900 dark:text-orange-300 mb-1">
                    Chegirma hisoblash turi
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormDiscountType('PERCENTAGE')}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                        formDiscountType === 'PERCENTAGE'
                          ? 'bg-orange-500 text-white'
                          : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      % Foiz
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormDiscountType('FIXED_AMOUNT')}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                        formDiscountType === 'FIXED_AMOUNT'
                          ? 'bg-orange-500 text-white'
                          : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      UZS Aniq summa
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-orange-900 dark:text-orange-300 mb-1">
                    Chegirma miqdori ({formDiscountType === 'PERCENTAGE' ? '%' : 'UZS'})
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formDiscountValue}
                    onChange={(e) => setFormDiscountValue(Number(e.target.value))}
                    className="w-full bg-white dark:bg-zinc-800 border border-orange-200 dark:border-orange-800 rounded-xl px-3 py-2 text-sm font-black text-orange-600 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Real-time Profit Simulation Block */}
              {profitSimulation && (
                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/80 rounded-2xl border border-zinc-200 dark:border-zinc-700 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-zinc-700 dark:text-zinc-300">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Foyda va Marja Simulyatsiyasi:
                    </span>
                    <span className={profitSimulation.isProfitable ? 'text-emerald-600' : 'text-red-500'}>
                      {profitSimulation.isProfitable ? '✓ Foydali' : '⚠️ Zararga sotish xavfi!'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div>
                      <p className="text-[10px] text-zinc-500">Asl narx:</p>
                      <p className="font-bold text-zinc-800 dark:text-zinc-200">{profitSimulation.originalPrice.toLocaleString()} UZS</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Aksiya narxi:</p>
                      <p className="font-black text-orange-600">{profitSimulation.discountedPrice.toLocaleString()} UZS</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Tannarx (Cost):</p>
                      <p className="font-bold text-zinc-800 dark:text-zinc-200">{profitSimulation.costPrice.toLocaleString()} UZS</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Foyda / Marja:</p>
                      <p className="font-black text-emerald-600">
                        +{profitSimulation.promotionalProfit.toLocaleString()} UZS ({profitSimulation.promotionalMarginPercent}%)
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Start & End Dates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Boshlanish vaqti (Toshkent vaqti)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formStartAt}
                    onChange={(e) => setFormStartAt(e.target.value)}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tugash vaqti (Toshkent vaqti)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formEndAt}
                    onChange={(e) => setFormEndAt(e.target.value)}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              {/* Limits and Badges */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Umumiy limit (Soni)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formUsageLimit}
                    onChange={(e) => setFormUsageLimit(Number(e.target.value))}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Mijoz boshiga limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formPerCustomerLimit}
                    onChange={(e) => setFormPerCustomerLimit(Number(e.target.value))}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Badge yozuvi
                  </label>
                  <input
                    type="text"
                    value={formBadgeUz}
                    onChange={(e) => setFormBadgeUz(e.target.value)}
                    placeholder="🔥 Flash Sale"
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white text-xs font-black rounded-xl transition-all shadow-md shadow-orange-500/20"
                >
                  {editingPromo ? 'O‘zgarishlarni saqlash' : 'Aksiyani E’lon Qilish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Searchable Product Picker Modal (Replaces native iOS select wheel) */}
      {isProductPickerOpen && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/50">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-orange-100 dark:bg-orange-950 text-orange-600 rounded-xl">
                  <Flame className="w-4 h-4" />
                </span>
                <h3 className="font-heading font-black text-sm text-zinc-900 dark:text-zinc-100">
                  Flash Sale uchun mahsulot tanlang
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsProductPickerOpen(false)}
                className="w-8 h-8 rounded-xl bg-zinc-200/60 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input & Category Pills */}
            <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Nomi, shtrix-kodi yoki SKU bo‘yicha qidiring (Lotin / Kirill)..."
                  value={productPickerSearch}
                  onChange={(e) => setProductPickerSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                {productPickerSearch && (
                  <button
                    type="button"
                    onClick={() => setProductPickerSearch('')}
                    className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-[11px]">
                <button
                  type="button"
                  onClick={() => setProductPickerCategory('ALL')}
                  className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition-colors cursor-pointer ${
                    productPickerCategory === 'ALL'
                      ? 'bg-orange-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  Barchasi ({products.length})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setProductPickerCategory(c.id)}
                    className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition-colors cursor-pointer ${
                      productPickerCategory === c.id
                        ? 'bg-orange-600 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {c.name_uz}
                  </button>
                ))}
              </div>
            </div>

            {/* Product List */}
            <div className="p-3 overflow-y-auto space-y-2 flex-1 divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredPickerProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-400 space-y-1">
                  <p className="font-bold text-zinc-700 dark:text-zinc-300">Hech qanday mahsulot topilmadi</p>
                  <p>Qidiruv so‘zini o‘zgartirib ko‘ring</p>
                </div>
              ) : (
                filteredPickerProducts.map((p) => {
                  const isSelected = formProductId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setFormProductId(p.id);
                        if (!formNameUz) {
                          setFormNameUz(`🔥 ${p.name_uz || p.nameUz} maxsus chegirmada!`);
                        }
                        if (!formNameRu) {
                          setFormNameRu(`🔥 Скидка на ${p.name_ru || p.name_uz || p.nameRu}!`);
                        }
                        setIsProductPickerOpen(false);
                      }}
                      className={`p-2.5 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-orange-50 dark:bg-orange-950/40 border border-orange-300 dark:border-orange-700'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={p.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=100'}
                          alt=""
                          className="w-11 h-11 object-cover rounded-xl border border-zinc-200 dark:border-zinc-700 shrink-0 bg-white"
                        />
                        <div className="min-w-0">
                          <h4 className="font-bold text-xs text-zinc-900 dark:text-zinc-100 truncate">
                            {p.name_uz || p.nameUz}
                          </h4>
                          <div className="flex items-center gap-2 text-[10px] text-zinc-400 font-mono mt-0.5">
                            <span>Shtrix: {p.barcode || '—'}</span>
                            <span>•</span>
                            <span>
                              Qoldiq: {p.stock_quantity ?? (p as any).stockQuantity ?? 0} {p.unit || 'dona'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-xs font-black font-mono text-orange-600 block">
                          {p.price.toLocaleString()} UZS
                        </span>
                        {isSelected ? (
                          <span className="text-[10px] font-black text-emerald-600 flex items-center justify-end gap-0.5 mt-0.5">
                            <Check className="w-3 h-3" /> Tanlangan
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-400 mt-0.5 block">
                            Tanlash uchun bosing
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
