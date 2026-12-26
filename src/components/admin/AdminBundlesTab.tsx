import React, { useState, useEffect } from 'react';
import {
  Package,
  Plus,
  Trash2,
  Edit,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Sparkles,
  ShoppingBag,
  TrendingUp,
  Percent,
  Check,
  Search,
} from 'lucide-react';
import { db } from '../../services/database';
import { bundleService } from '../../services/bundleService';
import {
  ProductBundle,
  ProductBundleItem,
  BundlePricingType,
  Product,
} from '../../types';
import { haptic } from '../../utils/haptic';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

export const AdminBundlesTab: React.FC = () => {
  const [bundles, setBundles] = useState<ProductBundle[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBundle, setEditingBundle] = useState<ProductBundle | null>(null);

  // Form states
  const [formNameUz, setFormNameUz] = useState('');
  const [formNameRu, setFormNameRu] = useState('');
  const [formDescriptionUz, setFormDescriptionUz] = useState('');
  const [formDescriptionRu, setFormDescriptionRu] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formPricingType, setFormPricingType] = useState<BundlePricingType>('FIXED_PRICE');
  const [formBundlePrice, setFormBundlePrice] = useState<number>(50000);
  const [formDiscountPercent, setFormDiscountPercent] = useState<number>(15);
  const [formBadgeUz, setFormBadgeUz] = useState('🎁 Maxsus To‘plam');
  const [formBadgeRu, setFormBadgeRu] = useState('🎁 Специальный набор');
  const [formItems, setFormItems] = useState<Array<{ productId: string; quantity: number }>>([]);

  const loadData = () => {
    setBundles(db.getProductBundles());
    setProducts(db.getProducts());
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      setBundles(db.getProductBundles());
    });
    return () => unsub();
  }, []);

  const resetForm = () => {
    setFormNameUz('');
    setFormNameRu('');
    setFormDescriptionUz('');
    setFormDescriptionRu('');
    setFormImage('https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80');
    setFormPricingType('FIXED_PRICE');
    setFormBundlePrice(50000);
    setFormDiscountPercent(15);
    setFormBadgeUz('🎁 Maxsus To‘plam');
    setFormBadgeRu('🎁 Специальный набор');
    setFormItems(
      products.length >= 2
        ? [
            { productId: products[0].id, quantity: 1 },
            { productId: products[1].id, quantity: 1 },
          ]
        : []
    );
    setEditingBundle(null);
  };

  const handleOpenCreate = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (bundle: ProductBundle) => {
    setEditingBundle(bundle);
    setFormNameUz(bundle.nameUz);
    setFormNameRu(bundle.nameRu);
    setFormDescriptionUz(bundle.descriptionUz || '');
    setFormDescriptionRu(bundle.descriptionRu || '');
    setFormImage(bundle.image);
    setFormPricingType(bundle.pricingType);
    setFormBundlePrice(bundle.bundlePrice);
    setFormDiscountPercent(bundle.discountValue || 15);
    setFormBadgeUz(bundle.badgeUz || '');
    setFormBadgeRu(bundle.badgeRu || '');
    setFormItems(
      (bundle.items || []).map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
      }))
    );
    setIsModalOpen(true);
  };

  const handleAddItemToBundle = () => {
    const availableProd = products.find((p) => !formItems.some((i) => i.productId === p.id));
    if (availableProd) {
      setFormItems([...formItems, { productId: availableProd.id, quantity: 1 }]);
    } else if (products.length > 0) {
      setFormItems([...formItems, { productId: products[0].id, quantity: 1 }]);
    }
  };

  const handleRemoveItemFromBundle = (idx: number) => {
    setFormItems(formItems.filter((_, i) => i !== idx));
  };

  const handleItemProductChange = (idx: number, productId: string) => {
    const updated = [...formItems];
    updated[idx].productId = productId;
    setFormItems(updated);
  };

  const handleItemQuantityChange = (idx: number, quantity: number) => {
    const updated = [...formItems];
    updated[idx].quantity = Math.max(1, quantity);
    setFormItems(updated);
  };

  // Form calculations
  let calculatedOriginalTotal = 0;
  let calculatedCostTotal = 0;
  formItems.forEach((item) => {
    const p = products.find((pr) => pr.id === item.productId);
    if (p) {
      const price = p.price;
      const cost = (p as any).cost_price ?? (p as any).costPrice ?? Math.round(price * 0.76);
      calculatedOriginalTotal += price * item.quantity;
      calculatedCostTotal += cost * item.quantity;
    }
  });

  const effectiveSellingPrice =
    formPricingType === 'PERCENTAGE_DISCOUNT'
      ? Math.max(1000, Math.round(calculatedOriginalTotal * (1 - formDiscountPercent / 100)))
      : formBundlePrice;

  const estimatedProfit = effectiveSellingPrice - calculatedCostTotal;
  const estimatedMargin =
    effectiveSellingPrice > 0
      ? Number((((effectiveSellingPrice - calculatedCostTotal) / effectiveSellingPrice) * 100).toFixed(1))
      : 0;
  const calculatedSavings = Math.max(0, calculatedOriginalTotal - effectiveSellingPrice);

  const handleSaveBundle = (e: React.FormEvent) => {
    e.preventDefault();
    haptic.impact('medium');

    if (formItems.length === 0) {
      alert('To‘plamga kamida bitta mahsulot qo‘shing!');
      return;
    }

    const payload: Partial<ProductBundle> = {
      nameUz: formNameUz,
      nameRu: formNameRu || formNameUz,
      descriptionUz: formDescriptionUz,
      descriptionRu: formDescriptionRu,
      image: formImage,
      pricingType: formPricingType,
      bundlePrice: effectiveSellingPrice,
      originalPriceTotal: calculatedOriginalTotal,
      discountValue:
        formPricingType === 'PERCENTAGE_DISCOUNT'
          ? formDiscountPercent
          : calculatedSavings,
      badgeUz: formBadgeUz,
      badgeRu: formBadgeRu,
      items: formItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      status: 'ACTIVE',
    };

    if (editingBundle) {
      db.updateProductBundle(editingBundle.id, payload);
    } else {
      db.insertProductBundle(payload);
    }

    setIsModalOpen(false);
    loadData();
  };

  const handleToggleStatus = (bundle: ProductBundle) => {
    haptic.impact('light');
    const newStatus = bundle.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    db.updateProductBundle(bundle.id, { status: newStatus });
    loadData();
  };

  const deleteBundleViaApi = async (id: string) => {
    const res = await fetch(`/api/admin/bundles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Komplektni o‘chirishda xatolik yuz berdi');
    }
    haptic.notification('warning');
    db.deleteProductBundle(id);
    loadData();
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Haqiqatan ham "${name}" komplektini o‘chirmoqchimisiz?`)) {
      try {
        await deleteBundleViaApi(id);
      } catch (e: any) {
        console.error('Bundle delete error:', e);
      }
    }
  };

  // Overall KPI
  const totalBundlesSold = bundles.reduce((acc, b) => acc + (b.totalSold || 0), 0);
  const totalBundlesRevenue = bundles.reduce((acc, b) => acc + (b.totalRevenue || (b.totalSold || 0) * b.bundlePrice), 0);

  return (
    <div className="space-y-6">
      {/* Top Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 rounded-xl">
              <Package className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">
                📦 Mahsulot Komplektlari (Bundles) Boshqaruvi
              </h2>
              <p className="text-xs text-zinc-500">
                9-Bosqich: Foydali to‘plamlar, avtomatik zaxira integratsiyasi va chegirmali paketlar
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-indigo-600/20 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi Komplekt Yaratish</span>
        </button>
      </div>

      {/* KPI Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Jami Komplektlar</span>
            <Layers className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{bundles.length}</p>
          <p className="text-xs text-emerald-600 font-medium mt-1">
            {bundles.filter((b) => b.status === 'ACTIVE').length} tasi faol sotuvda
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Sotilgan Paketlar</span>
            <ShoppingBag className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{totalBundlesSold}</p>
          <p className="text-xs text-zinc-500 mt-1">Yetkazib berilgan komplektlar</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Komplektlar Savdosi</span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-indigo-600">
            {totalBundlesRevenue.toLocaleString()} <span className="text-xs font-bold text-zinc-400">UZS</span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">Kassadan o‘tgan tushum</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">O‘rtacha Tejamkorlik</span>
            <Percent className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">~15% - 25%</p>
          <p className="text-xs text-zinc-500 mt-1">Mijoz uchun jalb qiluvchi chegirma</p>
        </div>
      </div>

      {/* Bundles Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bundles.length === 0 ? (
          <div className="col-span-2 bg-white dark:bg-zinc-900 p-12 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <Package className="w-12 h-12 text-zinc-300 dark:text-zinc-700 mx-auto mb-3" />
            <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">Komplektlar hozircha mavjud emas</p>
            <p className="text-xs text-zinc-400 mt-1">Yangi komplekt yaratish uchun yuqoridagi tugmani bosing</p>
          </div>
        ) : (
          bundles.map((bundle) => {
            const validation = bundleService.validateBundle(bundle.id);
            const profitInfo = bundleService.calculateBundleProfit(bundle);

            return (
              <SwipeToDelete
                key={bundle.id}
                itemId={bundle.id}
                scope="admin-bundles"
                confirmRequired
                confirmTitle="Komplektni o‘chirish"
                confirmMessage={`"${bundle.nameUz}" komplektini butunlay o‘chirmoqchimisiz?`}
                deleteLabel="O‘chirish"
                successMessage="Komplekt o‘chirildi"
                roundedClassName="rounded-2xl"
                onDelete={() => deleteBundleViaApi(bundle.id)}
              >
              <div
                className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-xs flex flex-col justify-between space-y-4 hover:border-indigo-200 dark:hover:border-indigo-900/50 transition-all h-full"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={bundle.image}
                        alt={bundle.nameUz}
                        className="w-14 h-14 rounded-xl object-cover bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                              bundle.status === 'ACTIVE'
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                            }`}
                          >
                            {bundle.status === 'ACTIVE' ? '● SOTUVDA' : 'NOFAOL'}
                          </span>
                          {validation && !validation.isAllInStock && (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase bg-red-100 dark:bg-red-950 text-red-600 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> ZAXIRA YETARLI EMAS
                            </span>
                          )}
                        </div>
                        <h3 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 mt-1 line-clamp-1">
                          {bundle.nameUz}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleToggleStatus(bundle)}
                        title={bundle.status === 'ACTIVE' ? 'Nofaol qilish' : 'Faollashtirish'}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        {bundle.status === 'ACTIVE' ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertTriangle className="w-4 h-4 text-amber-500" />}
                      </button>
                      <button
                        onClick={() => handleOpenEdit(bundle)}
                        title="Tahrirlash"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        <Edit className="w-4 h-4 text-blue-500" />
                      </button>
                      <button
                        onClick={() => handleDelete(bundle.id, bundle.nameUz)}
                        title="O‘chirish"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </button>
                    </div>
                  </div>

                  {/* Included items breakdown */}
                  <div className="mt-3 p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl space-y-1.5 text-xs">
                    <p className="font-bold text-zinc-700 dark:text-zinc-300">Tarkibiy mahsulotlar ({bundle.items.length} ta):</p>
                    <div className="space-y-1">
                      {bundle.items.map((item, idx) => {
                        const prod = item.product || products.find((p) => p.id === item.productId);
                        return (
                          <div key={idx} className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                            <span>
                              {item.quantity}x {prod?.name_uz || `Mahsulot #${item.productId}`}
                            </span>
                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {((prod?.price || 0) * item.quantity).toLocaleString()} UZS
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Price and Profit stats */}
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-zinc-400 line-through mr-2">
                      {profitInfo.originalTotal.toLocaleString()} UZS
                    </span>
                    <span className="text-base font-black text-indigo-600">
                      {bundle.bundlePrice.toLocaleString()} UZS
                    </span>
                    <span className="ml-2 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md">
                      +{profitInfo.totalSavings.toLocaleString()} UZS tejam
                    </span>
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] text-zinc-500">Sotilgan soni:</p>
                    <p className="font-bold text-zinc-800 dark:text-zinc-200">{bundle.totalSold || 0} ta</p>
                  </div>
                </div>
              </div>
              </SwipeToDelete>
            );
          })
        )}
      </div>

      {/* Modal: Create / Edit Bundle */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Package className="w-5 h-5 text-indigo-500" />
                <span>{editingBundle ? 'Komplektni Tahrirlash' : 'Yangi Mahsulot Komplekti Yaratish'}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveBundle} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Komplekt nomi (O‘zbekcha) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameUz}
                    onChange={(e) => setFormNameUz(e.target.value)}
                    placeholder="Masalan: 🍳 'Tonggi Nonushta' To‘plami"
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Komplekt nomi (Ruscha)
                  </label>
                  <input
                    type="text"
                    value={formNameRu}
                    onChange={(e) => setFormNameRu(e.target.value)}
                    placeholder="Например: 🍳 Набор 'Утренний Завтрак'"
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tavsif (O‘zbekcha)
                </label>
                <textarea
                  rows={2}
                  value={formDescriptionUz}
                  onChange={(e) => setFormDescriptionUz(e.target.value)}
                  placeholder="Komplekt haqida ma’lumot..."
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Rasm havolasi (URL)
                </label>
                <input
                  type="text"
                  value={formImage}
                  onChange={(e) => setFormImage(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-hidden"
                />
              </div>

              {/* Dynamic Items in bundle */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">
                    To‘plam tarkibidagi mahsulotlar ({formItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddItemToBundle}
                    className="flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 px-2.5 py-1 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Mahsulot qo‘shish</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {formItems.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={item.productId}
                        onChange={(e) => handleItemProductChange(idx, e.target.value)}
                        className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name_uz} — {p.price.toLocaleString()} UZS (Zaxira: {p.stock_quantity})
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) => handleItemQuantityChange(idx, Number(e.target.value))}
                        className="w-16 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-2 py-2 text-xs font-black text-center text-zinc-900 dark:text-zinc-100"
                        title="Soni"
                      />

                      <button
                        type="button"
                        onClick={() => handleRemoveItemFromBundle(idx)}
                        className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-xl"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pricing settings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-indigo-50/50 dark:bg-indigo-950/30 rounded-2xl border border-indigo-100 dark:border-indigo-900/40">
                <div>
                  <label className="block text-xs font-bold text-indigo-900 dark:text-indigo-300 mb-1">
                    Narxlash uslubi
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormPricingType('FIXED_PRICE')}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                        formPricingType === 'FIXED_PRICE'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Aniq sotish narxi (UZS)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormPricingType('PERCENTAGE_DISCOUNT')}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                        formPricingType === 'PERCENTAGE_DISCOUNT'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      % Chegirma berish
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-indigo-900 dark:text-indigo-300 mb-1">
                    {formPricingType === 'FIXED_PRICE' ? 'Komplekt narxi (UZS)' : 'Chegirma foizi (%)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formPricingType === 'FIXED_PRICE' ? formBundlePrice : formDiscountPercent}
                    onChange={(e) => {
                      if (formPricingType === 'FIXED_PRICE') {
                        setFormBundlePrice(Number(e.target.value));
                      } else {
                        setFormDiscountPercent(Number(e.target.value));
                      }
                    }}
                    className="w-full bg-white dark:bg-zinc-800 border border-indigo-200 dark:border-indigo-800 rounded-xl px-3 py-2 text-sm font-black text-indigo-600 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Profit & Savings simulation */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/80 rounded-2xl border border-zinc-200 dark:border-zinc-700 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold text-zinc-700 dark:text-zinc-300">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Komplekt iqtisodi:
                  </span>
                  <span className={estimatedProfit > 0 ? 'text-emerald-600' : 'text-red-500'}>
                    {estimatedProfit > 0 ? '✓ Ijobiy foyda' : '⚠️ Zararli narx!'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div>
                    <p className="text-[10px] text-zinc-500">Alohida jami:</p>
                    <p className="font-bold text-zinc-800 dark:text-zinc-200">{calculatedOriginalTotal.toLocaleString()} UZS</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500">Paket narxi:</p>
                    <p className="font-black text-indigo-600">{effectiveSellingPrice.toLocaleString()} UZS</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500">Mijoz tejamkorligi:</p>
                    <p className="font-black text-emerald-600">-{calculatedSavings.toLocaleString()} UZS</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500">Foyda / Marja:</p>
                    <p className="font-black text-emerald-600">
                      +{estimatedProfit.toLocaleString()} UZS ({estimatedMargin}%)
                    </p>
                  </div>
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
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-black rounded-xl transition-all shadow-md shadow-indigo-600/20"
                >
                  {editingBundle ? 'O‘zgarishlarni saqlash' : 'Komplektni Yaratish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
