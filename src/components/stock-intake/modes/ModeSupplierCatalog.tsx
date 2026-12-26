import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  Search,
  Plus,
  Minus,
  Check,
  Package,
  DollarSign,
  Layers,
  LayoutGrid,
  LayoutList,
  ShoppingCart,
  Trash2,
  ArrowRight,
  ChevronDown,
  Sparkles,
  Phone,
  User,
  CheckCircle2,
  AlertCircle,
  Tag,
  Filter,
  X,
} from 'lucide-react';
import { Supplier, InboundReceiptItem, Product } from '../../../types';
import { stockIntakeService } from '../../../services/stockIntakeService';
import { db } from '../../../services/database';
import { haptic } from '../../../utils/haptic';

interface ModeSupplierCatalogProps {
  branch: string;
  selectedSupplierId?: string;
  onSelectSupplier: (id: string, name: string) => void;
  onAddItems: (items: InboundReceiptItem[]) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

interface CartItem {
  product: any;
  quantity: number; // in chosen unit
  selectedUnit: string;
  isPackage: boolean;
  unitsPerPackage: number;
  packageType: string;
  costPrice: number;
  salePrice: number;
}

export const ModeSupplierCatalog: React.FC<ModeSupplierCatalogProps> = ({
  branch,
  selectedSupplierId,
  onSelectSupplier,
  onAddItems,
  showToast,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activeSupplierId, setActiveSupplierId] = useState<string>(selectedSupplierId || '');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [isChangingSupplier, setIsChangingSupplier] = useState(!selectedSupplierId);

  // Catalog items
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Cart state: Map productId -> CartItem
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  // Load suppliers
  useEffect(() => {
    stockIntakeService.getSuppliers().then((sups) => {
      setSuppliers(sups);
      if (selectedSupplierId) {
        setActiveSupplierId(selectedSupplierId);
        setIsChangingSupplier(false);
      } else if (sups.length > 0 && !activeSupplierId) {
        // Leave unselected so user deliberately chooses supplier first
      }
    });
  }, [selectedSupplierId]);

  // Load catalog items whenever active supplier changes
  useEffect(() => {
    if (activeSupplierId) {
      setIsLoadingCatalog(true);
      stockIntakeService
        .getSupplierCatalog(activeSupplierId)
        .then((items) => {
          setCatalogItems(items);
        })
        .finally(() => setIsLoadingCatalog(false));
    } else {
      setCatalogItems([]);
    }
  }, [activeSupplierId]);

  const activeSupplier = suppliers.find((s) => s.id === activeSupplierId);

  // Categories present in this supplier's catalog
  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    catalogItems.forEach((it) => {
      if (it.categoryName) {
        map.set(it.categoryName, it.categoryName);
      }
    });
    return Array.from(map.values());
  }, [catalogItems]);

  // Filtered suppliers for Step 1
  const filteredSuppliers = useMemo(() => {
    if (!supplierSearch.trim()) return suppliers;
    const q = supplierSearch.toLowerCase().trim();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.contact_person || '').toLowerCase().includes(q) ||
        (s.phone || '').includes(q)
    );
  }, [suppliers, supplierSearch]);

  // Filtered catalog products for Step 2
  const filteredProducts = useMemo(() => {
    let list = catalogItems;

    if (selectedCategory !== 'ALL') {
      list = list.filter((p) => p.categoryName === selectedCategory);
    }

    if (productSearch.trim()) {
      const q = productSearch.toLowerCase().trim();
      list = list.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.barcode || '').includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.categoryName || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [catalogItems, selectedCategory, productSearch]);

  // Select a supplier
  const handleSelectSupplier = (sup: Supplier) => {
    setActiveSupplierId(sup.id);
    setIsChangingSupplier(false);
    onSelectSupplier(sup.id, sup.name);
    haptic.notification('success');
  };

  // Add / Increment quantity
  const handleAddToCart = (product: any, delta: number = 1) => {
    haptic.selection();
    setCart((prev) => {
      const existing = prev[product.id];
      const baseUnit = product.unit || 'dona';
      const pkgType = product.packageType || 'blok';
      const unitsPerPkg = product.unitsPerPackage || 12;

      if (!existing) {
        if (delta <= 0) return prev;
        return {
          ...prev,
          [product.id]: {
            product,
            quantity: delta,
            selectedUnit: baseUnit,
            isPackage: false,
            unitsPerPackage: unitsPerPkg,
            packageType: pkgType,
            costPrice: product.costPrice || 0,
            salePrice: product.price || 0,
          },
        };
      }

      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }

      return {
        ...prev,
        [product.id]: {
          ...existing,
          quantity: nextQty,
        },
      };
    });
  };

  // Set quantity manually
  const handleSetExactQuantity = (productId: string, qty: number) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      if (qty <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return {
        ...prev,
        [productId]: {
          ...existing,
          quantity: qty,
        },
      };
    });
  };

  // Toggle package mode vs base unit
  const handleTogglePackageMode = (productId: string) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      const willBePackage = !existing.isPackage;
      return {
        ...prev,
        [productId]: {
          ...existing,
          isPackage: willBePackage,
          selectedUnit: willBePackage ? existing.packageType : (existing.product.unit || 'dona'),
        },
      };
    });
  };

  // Remove completely
  const handleRemoveFromCart = (productId: string) => {
    haptic.notification('warning');
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
  };

  // Summary calculations
  const { totalItemsCount, totalUnitsInBase, totalPurchaseSum } = useMemo(() => {
    let itemsCount = 0;
    let baseUnits = 0;
    let sum = 0;

    Object.values(cart).forEach((item) => {
      itemsCount++;
      const multiplier = item.isPackage ? item.unitsPerPackage : 1;
      const actualBaseUnits = item.quantity * multiplier;
      baseUnits += actualBaseUnits;
      sum += actualBaseUnits * item.costPrice;
    });

    return {
      totalItemsCount: itemsCount,
      totalUnitsInBase: baseUnits,
      totalPurchaseSum: sum,
    };
  }, [cart]);

  // Commit all items to Main Intake Table
  const handleCommitCartToTable = () => {
    const cartEntries = Object.values(cart);
    if (cartEntries.length === 0) return;

    const mappedItems: InboundReceiptItem[] = cartEntries.map((c, idx) => {
      const multiplier = c.isPackage ? c.unitsPerPackage : 1;
      const baseQty = c.quantity * multiplier;

      return {
        id: `sup-${Date.now()}-${idx}`,
        productId: c.product.id,
        productName: c.product.name,
        barcode: c.product.barcode || undefined,
        quantity: c.isPackage ? c.quantity : baseQty,
        unit: c.isPackage ? c.packageType : (c.product.unit || 'dona'),
        packageQuantity: c.isPackage ? c.quantity : undefined,
        packageType: c.packageType,
        unitsPerPackage: c.unitsPerPackage,
        costPrice: c.costPrice,
        salePrice: c.salePrice,
        totalPurchaseAmount: baseQty * c.costPrice,
        status: 'MATCHED',
      };
    });

    onAddItems(mappedItems);
    haptic.notification('success');
    showToast(
      `${mappedItems.length} xil mahsulot (${totalUnitsInBase} dona/birlik) tovar kirimi jadvaliga qo‘shildi`,
      'success'
    );
    setCart({});
    setIsCartDrawerOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* 4.1. Bosqich 1: Yetkazib beruvchini tanlash */}
      {(!activeSupplier || isChangingSupplier) ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 dark:bg-red-950/50 text-red-600 flex items-center justify-center font-bold">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  1-bosqich: Yetkazib beruvchini tanlang
                </h3>
                <p className="text-xs text-slate-500">
                  Katalogdagi mahsulotlar tanlangan yetkazib beruvchiga bog‘liq holda ochiladi
                </p>
              </div>
            </div>
            {activeSupplier && (
              <button
                type="button"
                onClick={() => setIsChangingSupplier(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Ortga qaytish
              </button>
            )}
          </div>

          {/* Supplier Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute inset-y-0 left-3 my-auto" />
            <input
              type="text"
              value={supplierSearch}
              onChange={(e) => setSupplierSearch(e.target.value)}
              placeholder="Yetkazib beruvchi nomi, mas’ul shaxs yoki telefon raqami..."
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-xs text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-red-500 shadow-xs"
            />
          </div>

          {/* Suppliers Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[480px] overflow-y-auto pr-1">
            {filteredSuppliers.map((sup) => {
              const isCurrent = activeSupplierId === sup.id;
              const hasDebt = (sup.current_debt || 0) > 0;

              return (
                <div
                  key={sup.id}
                  onClick={() => handleSelectSupplier(sup)}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 shadow-xs active:scale-[0.99] ${
                    isCurrent
                      ? 'border-2 border-red-600 bg-red-50/70 dark:bg-red-950/30 ring-2 ring-red-500/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-red-300'
                  }`}
                >
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">{sup.name}</h4>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                      {sup.contact_person && <span>{sup.contact_person}</span>}
                      {sup.phone && <span className="font-mono text-[11px]">{sup.phone}</span>}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {hasDebt ? (
                      <span className="text-xs font-bold text-red-600 font-mono block">
                        {sup.current_debt!.toLocaleString()} so‘m
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-600">Qarzi yo‘q</span>
                    )}
                    <button
                      type="button"
                      className="mt-1 px-3 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold shadow-xs"
                    >
                      Tanlash
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* 4.2. Bosqich 2: Yetkazib beruvchi faol bo‘lgandagi Mahsulotlar Katalogi */
        <div className="space-y-3">
          {/* Active Supplier Header Bar */}
          <div className="p-3.5 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center font-bold text-red-500">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-black text-sm text-white">{activeSupplier.name}</h4>
                  <span className="px-2 py-0.2 bg-red-600 text-white text-[10px] font-bold rounded-md uppercase">
                    Faol Firma
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-white/70 mt-0.5">
                  {activeSupplier.phone && <span>{activeSupplier.phone}</span>}
                  {activeSupplier.contact_person && <span>• {activeSupplier.contact_person}</span>}
                  {activeSupplier.current_debt ? (
                    <span className="text-amber-400 font-mono font-bold">
                      • Qarz: {activeSupplier.current_debt.toLocaleString()} so‘m
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-bold">• Qarzi yo‘q</span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsChangingSupplier(true)}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer transition-all active:scale-95 shrink-0"
            >
              Yetkazib beruvchini almashtirish
            </button>
          </div>

          {/* Search, Category Filters, View Switcher */}
          <div className="p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute inset-y-0 left-3 my-auto" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Mahsulot nomi, shtrix-kod, brend yoki kategoriya..."
                className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-xs text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-red-500 shadow-xs"
              />
              {productSearch && (
                <button
                  type="button"
                  onClick={() => setProductSearch('')}
                  className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Pills */}
            {availableCategories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                    selectedCategory === 'ALL'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  Barchasi ({catalogItems.length})
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                      selectedCategory === cat
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {/* 4.4. List / Grid View Switcher */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0 self-end md:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${
                  viewMode === 'grid' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-xs' : 'text-slate-500'
                }`}
                title="Grid ko‘rinishi"
              >
                <LayoutGrid className="w-4 h-4" />
                <span className="hidden sm:inline">Karta</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${
                  viewMode === 'list' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-xs' : 'text-slate-500'
                }`}
                title="Ro‘yxat ko‘rinishi"
              >
                <LayoutList className="w-4 h-4" />
                <span className="hidden sm:inline">Ro‘yxat</span>
              </button>
            </div>
          </div>

          {/* Catalog Products Area */}
          {isLoadingCatalog ? (
            <div className="py-20 text-center text-slate-400 space-y-2">
              <div className="w-8 h-8 border-3 border-red-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-bold">Firma tovarlari yuklanmoqda...</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-16 text-center text-slate-400 space-y-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
              <Package className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-bold text-sm text-slate-700 dark:text-slate-300">
                Ushbu yetkazib beruvchiga biriktirilgan mahsulot topilmadi
              </p>
              <p className="text-xs">
                Qidiruv so‘zini o‘zgartiring yoki «Shtrix-kod» / «Inline mahsulot yaratish» orqali yangi tovar qo‘shing
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            /* 4.3 & 4.4. Grid View */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {filteredProducts.map((p) => {
                const inCart = cart[p.id];
                const qty = inCart ? inCart.quantity : 0;
                const isPkg = inCart?.isPackage || false;
                const pkgMultiplier = p.unitsPerPackage || 12;

                return (
                  <div
                    key={p.id}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border transition-all p-3 flex flex-col justify-between shadow-xs relative ${
                      qty > 0
                        ? 'border-2 border-red-500 bg-red-50/20 dark:bg-red-950/10 ring-2 ring-red-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    {/* Badge */}
                    {qty > 0 && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-600 text-white font-mono text-[10px] font-black shadow-xs">
                        {qty} {isPkg ? p.packageType || 'blok' : p.unit || 'dona'}
                      </span>
                    )}

                    {/* Image & Main Info */}
                    <div>
                      <div
                        onClick={() => handleAddToCart(p, 1)}
                        className="w-full aspect-square rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-750 p-2 flex items-center justify-center cursor-pointer mb-2.5"
                      >
                        {p.image ? (
                          <img src={p.image} alt={p.name} className="w-full h-full object-contain" />
                        ) : (
                          <Package className="w-8 h-8 text-slate-300" />
                        )}
                      </div>

                      <div className="font-mono text-[10px] text-slate-400 font-bold truncate">
                        {p.barcode || 'SHTRIX-KODSIZ'}
                      </div>
                      <h4
                        onClick={() => handleAddToCart(p, 1)}
                        className="font-bold text-xs text-slate-900 dark:text-white line-clamp-2 mt-0.5 cursor-pointer hover:text-red-600 transition-colors"
                        title={p.name}
                      >
                        {p.name}
                      </h4>
                      {p.brand && <div className="text-[10px] text-slate-400 mt-0.5">{p.brand}</div>}
                    </div>

                    {/* Pricing & Units */}
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] text-slate-400 font-bold">Xarid narxi:</span>
                        <span className="font-black text-blue-600 dark:text-blue-400 font-mono">
                          {(p.costPrice || 0).toLocaleString()} so‘m
                        </span>
                      </div>

                      {/* Package switch if packaging exists */}
                      {p.unitsPerPackage && p.unitsPerPackage > 1 && (
                        <div className="flex items-center justify-between text-[11px] bg-slate-50 dark:bg-slate-800/80 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                          <span className="text-slate-500 font-medium">
                            1 {p.packageType || 'blok'} = {p.unitsPerPackage} dona
                          </span>
                          {qty > 0 && (
                            <button
                              type="button"
                              onClick={() => handleTogglePackageMode(p.id)}
                              className="px-2 py-0.5 bg-red-100 dark:bg-red-950 text-red-600 text-[10px] font-bold rounded cursor-pointer"
                            >
                              {isPkg ? 'Blokda' : 'Donada'}
                            </button>
                          )}
                        </div>
                      )}

                      {/* 4.3. Stepper or Add Button */}
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => handleAddToCart(p, 1)}
                          className="w-full py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Qo‘shish</span>
                        </button>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => handleAddToCart(p, -1)}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-white flex items-center justify-center shadow-xs hover:bg-red-50 hover:text-red-600 cursor-pointer active:scale-90"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>

                          <input
                            type="number"
                            min="0"
                            value={qty}
                            onChange={(e) => handleSetExactQuantity(p.id, Number(e.target.value) || 0)}
                            className="w-12 text-center font-black font-mono text-xs bg-transparent text-slate-900 dark:text-white outline-hidden"
                          />

                          <button
                            type="button"
                            onClick={() => handleAddToCart(p, 1)}
                            className="w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center shadow-xs hover:bg-red-700 cursor-pointer active:scale-90"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* 4.4. List View */
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-sm overflow-hidden">
              {filteredProducts.map((p) => {
                const inCart = cart[p.id];
                const qty = inCart ? inCart.quantity : 0;
                const isPkg = inCart?.isPackage || false;

                return (
                  <div
                    key={p.id}
                    className={`p-3 flex items-center justify-between gap-3 transition-colors ${
                      qty > 0 ? 'bg-red-50/30 dark:bg-red-950/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0">
                        {p.image ? (
                          <img src={p.image} alt={p.name} className="w-full h-full object-contain" />
                        ) : (
                          <Package className="w-6 h-6 text-slate-300" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">{p.name}</h4>
                          {p.unitsPerPackage && p.unitsPerPackage > 1 && (
                            <span className="text-[10px] font-medium text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 rounded">
                              1 {p.packageType || 'blok'} = {p.unitsPerPackage} dona
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono">{p.barcode || '—'}</span>
                          {p.brand && <span>• {p.brand}</span>}
                          {p.categoryName && <span>• {p.categoryName}</span>}
                        </div>
                      </div>
                    </div>

                    {/* Price */}
                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-slate-400 block">Xarid:</span>
                      <span className="font-bold text-blue-600 font-mono text-xs">
                        {(p.costPrice || 0).toLocaleString()} so‘m
                      </span>
                    </div>

                    {/* Stepper */}
                    <div className="shrink-0 flex items-center gap-2">
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => handleAddToCart(p, 1)}
                          className="px-3.5 py-1.5 bg-red-600 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-red-700 cursor-pointer"
                        >
                          + Qo‘shish
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => handleAddToCart(p, -1)}
                            className="w-6 h-6 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-white flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-black font-mono text-xs">{qty}</span>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(p, 1)}
                            className="w-6 h-6 rounded-lg bg-red-600 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4.6. Oltinchi bosqich — Kirim Savatchasi (Bottom Fixed Floating Panel) */}
      {totalItemsCount > 0 && (
        <div className="sticky bottom-4 z-40 bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-slate-750 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 animate-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold shrink-0">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-white">
                  Kirim Savatchasi: {totalItemsCount} xil tovar
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-white font-mono text-xs font-bold">
                  {totalUnitsInBase} birlik
                </span>
              </div>
              <div className="text-xs text-white/80 font-mono mt-0.5">
                Jami xarid summasi: <strong className="text-emerald-400 font-bold">{totalPurchaseSum.toLocaleString()} so‘m</strong>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setIsCartDrawerOpen(!isCartDrawerOpen)}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer transition-all"
            >
              {isCartDrawerOpen ? 'Yashirish' : 'Savatchani ko‘rish'}
            </button>
            <button
              type="button"
              onClick={handleCommitCartToTable}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <span>Kirim jadvaliga o‘tkazish</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cart Drawer Details Modal */}
      {isCartDrawerOpen && totalItemsCount > 0 && (
        <div className="p-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-red-600" />
              <span>Savatchadagi tovarlar ({totalItemsCount})</span>
            </h4>
            <button
              type="button"
              onClick={() => setCart({})}
              className="text-xs text-red-600 font-bold hover:underline cursor-pointer"
            >
              Savatchani tozalash
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {Object.values(cart).map((item) => (
              <div key={item.product.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900 dark:text-white truncate">{item.product.name}</div>
                  <div className="text-slate-400 text-[11px]">
                    {item.quantity} {item.selectedUnit} × {item.costPrice.toLocaleString()} so‘m
                  </div>
                </div>
                <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                  {((item.isPackage ? item.quantity * item.unitsPerPackage : item.quantity) * item.costPrice).toLocaleString()} so‘m
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveFromCart(item.product.id)}
                  className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
