import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Plus,
  CheckCircle2,
  Sparkles,
  Save,
  X,
  Package,
  TrendingUp,
  AlertTriangle,
  ShieldCheck,
  History,
  Printer,
  CheckSquare,
  Square,
  Archive,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Store,
  ArrowUpDown,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product, UnitType, PriceChangeReason, ImageApprovalAuditLog } from '../../types';
import { pricingService } from '../../services/pricingService';
import { authService } from '../../services/authService';
import { productImageService } from '../../services/productImageService';
import { PriceLabelPrintModal } from './PriceLabelPrintModal';
import { ProductImageConfirmationModal } from './ProductImageConfirmationModal';
import { ProfessionalProductImportModal } from './ProfessionalProductImportModal';
import { AdminProductRow } from './AdminProductRow';

const PAGE_LIMIT = 24;
const ADMIN_PRODUCTS_CACHE_TTL_MS = 30_000;

interface AdminProductsSummary {
  all: number;
  active: number;
  outOfStock: number;
  hidden: number;
  archived: number;
  pendingImages: number;
  missingImages: number;
}

interface AdminProductsBranchOption {
  id: string;
  name: string;
}

interface AdminProductsResponse {
  success: boolean;
  products: Product[];
  page: number;
  limit: number;
  totalFiltered: number;
  totalPages: number;
  summary: AdminProductsSummary;
  branches: AdminProductsBranchOption[];
  branchScope: { isGlobal: boolean; effectiveBranchId: string | null };
}

const adminProductsCache = new Map<string, { ts: number; data: AdminProductsResponse }>();

const invalidateAdminProductsCache = () => {
  adminProductsCache.clear();
};

const EMPTY_SUMMARY: AdminProductsSummary = {
  all: 0,
  active: 0,
  outOfStock: 0,
  hidden: 0,
  archived: 0,
  pendingImages: 0,
  missingImages: 0,
};

interface AdminProductsTabProps {
  initialOpenAddModal?: boolean;
  editingProductInitial?: Product | null;
  onClearInitialModal?: () => void;
}

const SAMPLE_IMAGE_PRESETS = [
  { label: 'Non & Pishiriq', url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80' },
  { label: 'Sut & Qatiq', url: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80' },
  { label: 'Meva & Sabzavot', url: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=600&auto=format&fit=crop&q=80' },
  { label: 'Go‘sht & Parranda', url: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?w=600&auto=format&fit=crop&q=80' },
  { label: 'Ichimliklar', url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80' },
  { label: 'Moy & Ziravor', url: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80' },
  { label: 'Shirinliklar', url: 'https://images.unsplash.com/photo-1582293041079-7814c2f12063?w=600&auto=format&fit=crop&q=80' },
  { label: 'Tozalash vositasi', url: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?w=600&auto=format&fit=crop&q=80' },
];

export const AdminProductsTab: React.FC<AdminProductsTabProps> = ({
  initialOpenAddModal = false,
  editingProductInitial = null,
  onClearInitialModal,
}) => {
  const {
    categories,
    addProduct,
    updateProduct,
    archiveProduct,
    restoreProduct,
    setProductVisibility,
    formatMoney,
    showToast,
    language,
  } = useApp();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [lifecycleFilter, setLifecycleFilter] = useState<'ALL' | 'ACTIVE' | 'OUT_OF_STOCK' | 'HIDDEN' | 'ARCHIVED'>('ALL');
  const [imageStatusFilter, setImageStatusFilter] = useState<'all' | 'pending' | 'missing'>('all');
  const [sortBy, setSortBy] = useState<string>('default');
  const [page, setPage] = useState<number>(1);

  // Server-paginated list state
  const [items, setItems] = useState<Product[]>([]);
  const [summary, setSummary] = useState<AdminProductsSummary>(EMPTY_SUMMARY);
  const [branches, setBranches] = useState<AdminProductsBranchOption[]>([]);
  const [branchScopeGlobal, setBranchScopeGlobal] = useState<boolean>(false);
  const [totalFiltered, setTotalFiltered] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [isAddModalOpen, setIsAddModalOpen] = useState(initialOpenAddModal);
  const [editingProduct, setEditingProduct] = useState<Product | null>(editingProductInitial);

  // In-app Archive Confirmation Modal (replaces window.confirm for iOS Telegram WebView)
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  // Price Label Printing State
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const selectedProductCacheRef = useRef<Map<string, Product>>(new Map());
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [isLabelModalOpen, setIsLabelModalOpen] = useState(false);
  const [productsForLabelModal, setProductsForLabelModal] = useState<Product[]>([]);

  // Professional Product Import & Duplicate Detection State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Automatic Product Image Finder & Confirmation State (Phase 24)
  const [imageModalProduct, setImageModalProduct] = useState<Product | null>(null);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [isBulkSearching, setIsBulkSearching] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<ImageApprovalAuditLog[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Memoized auth permission & O(1) category lookup (never run inside .map!)
  const canArchive = useMemo(() => {
    const adminSession = authService.getAdminSession();
    return (
      authService.isSuperAdmin() ||
      (adminSession.isAuthenticated && adminSession.user?.role !== 'cashier')
    );
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, `${c.icon ? c.icon + ' ' : ''}${c.name_uz || c.nameUz || 'Bo‘lim'}`);
    }
    return map;
  }, [categories]);

  const selectedIdSet = useMemo(() => new Set(selectedProductIds), [selectedProductIds]);

  // Debounce search input (300ms) while clearing instantly
  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('');
      setPage(1);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const buildQueryString = useCallback(
    (targetPage: number) => {
      const params = new URLSearchParams();
      params.set('page', String(targetPage));
      params.set('limit', String(PAGE_LIMIT));
      if (debouncedSearch) params.set('q', debouncedSearch);
      if (selectedCategory !== 'all') params.set('categoryId', selectedCategory);
      if (branchFilter !== 'ALL') params.set('branchId', branchFilter);
      if (lifecycleFilter !== 'ALL') params.set('status', lifecycleFilter);
      if (imageStatusFilter !== 'all') params.set('imageStatus', imageStatusFilter);
      if (sortBy !== 'default') params.set('sort', sortBy);
      return params.toString();
    },
    [debouncedSearch, selectedCategory, branchFilter, lifecycleFilter, imageStatusFilter, sortBy]
  );

  const applyResponse = useCallback((data: AdminProductsResponse) => {
    setItems(Array.isArray(data.products) ? data.products : []);
    setSummary(data.summary || EMPTY_SUMMARY);
    setTotalFiltered(data.totalFiltered || 0);
    setTotalPages(Math.max(1, data.totalPages || 1));
    if (Array.isArray(data.branches)) {
      setBranches(data.branches);
    }
    if (data.branchScope) {
      setBranchScopeGlobal(Boolean(data.branchScope.isGlobal));
    }
    if (typeof data.page === 'number' && data.page >= 1) {
      setPage((prev) => (prev === data.page ? prev : data.page));
    }
    setErrorMsg('');
  }, []);

  const fetchProducts = useCallback(
    async (opts?: { force?: boolean; silent?: boolean; targetPage?: number }) => {
      const targetPage = opts?.targetPage ?? page;
      const qs = buildQueryString(targetPage);
      const cached = adminProductsCache.get(qs);
      const isFresh = cached && Date.now() - cached.ts < ADMIN_PRODUCTS_CACHE_TTL_MS;

      if (cached && !opts?.force) {
        applyResponse(cached.data);
        setLoading(false);
        if (isFresh) return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      if (cached || opts?.silent) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg('');

      try {
        const res = await fetch(`/api/admin/products?${qs}`, {
          credentials: 'include',
          headers: {
            ...authService.getAdminAuthHeaders(),
          },
          signal: controller.signal,
        });
        const data: AdminProductsResponse & { error?: string } = await res.json().catch(() => ({} as any));
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Mahsulotlarni yuklab bo‘lmadi');
        }
        adminProductsCache.set(qs, { ts: Date.now(), data });
        applyResponse(data);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (!cached) {
          setErrorMsg(err?.message || 'Server bilan bog‘lanishda xatolik');
        }
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [page, buildQueryString, applyResponse]
  );

  useEffect(() => {
    fetchProducts();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchProducts]);

  // Keep selected product cache fresh when current page items change
  useEffect(() => {
    for (const p of items) {
      if (selectedIdSet.has(p.id)) {
        selectedProductCacheRef.current.set(p.id, p);
      }
    }
  }, [items, selectedIdSet]);

  // Form State for Add / Edit
  const [formNameUz, setFormNameUz] = useState('');
  const [formNameRu, setFormNameRu] = useState('');
  const [formDescUz, setFormDescUz] = useState('');
  const [formDescRu, setFormDescRu] = useState('');
  const [formCategoryId, setFormCategoryId] = useState(categories[0]?.id || 'cat-non');
  const [formPrice, setFormPrice] = useState('15000');
  const [formCostPrice, setFormCostPrice] = useState('11000');
  const [formOldPrice, setFormOldPrice] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formUnit, setFormUnit] = useState<UnitType>('dona');
  const [formStock, setFormStock] = useState('100');
  const [formImage, setFormImage] = useState(SAMPLE_IMAGE_PRESETS[0].url);
  const [formReason, setFormReason] = useState<PriceChangeReason>('Periodic revision');
  const [formComment, setFormComment] = useState('');
  const [formIsAvailable, setFormIsAvailable] = useState(true);
  const [formIsPopular, setFormIsPopular] = useState(false);
  const [formIsFeatured, setFormIsFeatured] = useState(false);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormNameUz('');
    setFormNameRu('');
    setFormDescUz('');
    setFormDescRu('');
    setFormCategoryId(categories[0]?.id || 'cat-non');
    setFormPrice('15000');
    setFormCostPrice('11000');
    setFormOldPrice('');
    setFormSku(`SKU-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormBarcode(`478000${Math.floor(1000000 + Math.random() * 9000000)}`);
    setFormUnit('dona');
    setFormStock('100');
    setFormImage(SAMPLE_IMAGE_PRESETS[0].url);
    setFormReason('Periodic revision');
    setFormComment('');
    setFormIsAvailable(true);
    setFormIsPopular(false);
    setFormIsFeatured(false);
    setIsAddModalOpen(true);
  };

  const openEditModal = useCallback((prod: Product) => {
    setEditingProduct(prod);
    setFormNameUz(prod.name_uz || prod.nameUz || '');
    setFormNameRu(prod.name_ru || prod.nameRu || '');
    setFormDescUz(prod.description_uz || prod.descriptionUz || '');
    setFormDescRu(prod.description_ru || prod.descriptionRu || '');
    setFormCategoryId(prod.category_id || prod.categoryId || categories[0]?.id || 'cat-non');
    setFormPrice(String(prod.price || 0));
    setFormCostPrice(
      String(
        prod.cost_price !== undefined
          ? prod.cost_price
          : prod.costPrice !== undefined
          ? prod.costPrice
          : Math.round(((prod.price || 0) * 0.76) / 100) * 100
      )
    );
    setFormOldPrice(prod.old_price ? String(prod.old_price) : prod.oldPrice ? String(prod.oldPrice) : '');
    setFormSku(prod.sku || `SKU-${prod.id.replace('prod-', '')}`);
    setFormBarcode(prod.barcode || '');
    setFormUnit(prod.unit || 'dona');
    setFormStock(String(prod.stock_quantity !== undefined ? prod.stock_quantity : prod.stockQuantity || 100));
    setFormImage(prod.image);
    setFormReason('Periodic revision');
    setFormComment('');
    setFormIsAvailable(prod.is_available !== undefined ? prod.is_available : prod.inStock !== false);
    setFormIsPopular(prod.is_popular !== undefined ? prod.is_popular : !!prod.isPopular);
    setFormIsFeatured(prod.is_featured !== undefined ? prod.is_featured : !!prod.isFeatured);
    setIsAddModalOpen(true);
  }, [categories]);

  const closeModal = () => {
    setIsAddModalOpen(false);
    setEditingProduct(null);
    if (onClearInitialModal) onClearInitialModal();
  };

  // Live profit preview in modal
  const liveProfitPreview = useMemo(() => {
    const p = parseInt(formPrice, 10) || 0;
    const c = parseInt(formCostPrice, 10) || 0;
    return pricingService.calculateProductProfit(p, c, 10);
  }, [formPrice, formCostPrice]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNameUz.trim()) {
      showToast('Mahsulot nomini kiriting', 'warning');
      return;
    }

    const priceNum = parseInt(formPrice, 10) || 0;
    const costNum = parseInt(formCostPrice, 10) || 0;
    const oldPriceNum = formOldPrice ? parseInt(formOldPrice, 10) : undefined;
    const stockNum = parseFloat(formStock) || 0;
    const adminSession = authService.getAdminSession();
    const currentUser = adminSession.user || {
      id: 'adm-admin',
      username: 'admin',
      name: 'Bosh Administrator',
      role: 'super_admin' as const,
    };

    if (editingProduct) {
      const patch: Partial<Product> = {
        name_uz: formNameUz.trim(),
        name_ru: formNameRu.trim() || formNameUz.trim(),
        description_uz: formDescUz.trim() || 'SAHAR.UZ sifatli mahsuloti.',
        description_ru: formDescRu.trim() || 'Качественный продукт SAHAR.UZ.',
        category_id: formCategoryId,
        price: priceNum,
        cost_price: costNum,
        costPrice: costNum,
        old_price: oldPriceNum,
        sku: formSku.trim(),
        barcode: formBarcode.trim(),
        unit: formUnit,
        stock_quantity: stockNum,
        image: formImage,
        is_available: formIsAvailable,
        is_popular: formIsPopular,
        is_featured: formIsFeatured,
      };
      await updateProduct(editingProduct.id, patch);

      setItems((prev) => prev.map((it) => (it.id === editingProduct.id ? { ...it, ...patch } : it)));
      invalidateAdminProductsCache();

      pricingService.updateProductPricing(
        editingProduct.id,
        {
          sellingPrice: priceNum,
          costPrice: costNum,
          oldPrice: oldPriceNum,
          reason: formReason,
          comment: formComment,
        },
        currentUser
      );

      showToast(language === 'uz' ? 'Mahsulot va narxlar muvaffaqiyatli yangilandi' : 'Товар и цены успешно обновлены', 'success');
      fetchProducts({ force: true, silent: true });
    } else {
      await addProduct({
        name_uz: formNameUz.trim(),
        name_ru: formNameRu.trim() || formNameUz.trim(),
        description_uz: formDescUz.trim() || 'SAHAR.UZ sifatli mahsuloti.',
        description_ru: formDescRu.trim() || 'Качественный продукт SAHAR.UZ.',
        category_id: formCategoryId,
        price: priceNum,
        cost_price: costNum,
        costPrice: costNum,
        old_price: oldPriceNum,
        sku: formSku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
        barcode: formBarcode.trim(),
        unit: formUnit,
        stock_quantity: stockNum,
        image: formImage,
        is_available: formIsAvailable,
        is_popular: formIsPopular,
        is_featured: formIsFeatured,
      });
      invalidateAdminProductsCache();
      showToast(language === 'uz' ? 'Yangi mahsulot katalogga qo‘shildi' : 'Новый товар добавлен в каталог', 'success');
      fetchProducts({ force: true, silent: true, targetPage: 1 });
    }

    closeModal();
  };

  const archiveProductViaApi = useCallback(async (prod: Product) => {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(prod.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...authService.getAdminAuthHeaders(),
      },
      body: JSON.stringify({ reason: 'Admin tomonidan arxivlandi' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Mahsulotni arxivlab bo‘lmadi');
    }
    archiveProduct(prod.id, 'Admin tomonidan arxivlandi');
    setItems((prev) =>
      prev.map((it) =>
        it.id === prod.id
          ? { ...it, lifecycle_status: 'ARCHIVED', status: 'archived', is_deleted: true }
          : it
      )
    );
    invalidateAdminProductsCache();
    fetchProducts({ force: true, silent: true });
  }, [archiveProduct, fetchProducts]);

  const restoreProductViaApi = useCallback(async (prodId: string) => {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(prodId)}/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...authService.getAdminAuthHeaders(),
      },
    });
    if (res.ok) {
      restoreProduct(prodId);
      setItems((prev) =>
        prev.map((it) =>
          it.id === prodId
            ? { ...it, lifecycle_status: 'ACTIVE', status: 'active', is_deleted: false }
            : it
        )
      );
      invalidateAdminProductsCache();
      fetchProducts({ force: true, silent: true });
    }
  }, [restoreProduct, fetchProducts]);

  // Opens in-app confirmation modal (safe for iOS Telegram WebView; no window.confirm)
  const handleArchiveClick = useCallback((prod: Product) => {
    setArchiveTarget(prod);
  }, []);

  const handleConfirmArchive = useCallback(async () => {
    if (!archiveTarget) return;
    const pName = archiveTarget.name_uz || archiveTarget.nameUz || 'Mahsulot';
    setIsArchiving(true);
    try {
      await archiveProductViaApi(archiveTarget);
      showToast(
        language === 'uz'
          ? `"${pName}" xavfsiz arxivlandi (katalogdan yashirildi)`
          : `"${pName}" безопасно архивирован (скрыт из каталога)`,
        'info'
      );
      setArchiveTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Mahsulotni arxivlab bo‘lmadi', 'warning');
    } finally {
      setIsArchiving(false);
    }
  }, [archiveTarget, archiveProductViaApi, showToast, language]);

  const handleRestore = useCallback(async (prod: Product) => {
    const pName = prod.name_uz || prod.nameUz || 'Mahsulot';
    await restoreProductViaApi(prod.id);
    showToast(
      language === 'uz'
        ? `"${pName}" arxivdan muvaffaqiyatli qayta tiklandi!`
        : `"${pName}" успешно восстановлен из архива!`,
      'success'
    );
  }, [restoreProductViaApi, showToast, language]);

  const handleToggleCustomerVisibility = useCallback((prod: Product) => {
    const pName = prod.name_uz || prod.nameUz || 'Mahsulot';
    const current = prod.customer_visibility || prod.customerVisibility || 'VISIBLE';
    const nextVis = current === 'VISIBLE' ? 'HIDDEN' : 'VISIBLE';
    setProductVisibility(prod.id, nextVis);
    setItems((prev) =>
      prev.map((it) =>
        it.id === prod.id
          ? { ...it, customer_visibility: nextVis, customerVisibility: nextVis }
          : it
      )
    );
    invalidateAdminProductsCache();
    showToast(
      nextVis === 'VISIBLE'
        ? `"${pName}" mijozlar katalogida ko‘rinadigan qilindi`
        : `"${pName}" mijozlar katalogidan yashirildi`,
      'info'
    );
  }, [setProductVisibility, showToast]);

  const handleToggleAvailability = useCallback((prod: Product) => {
    const current = prod.is_available !== undefined ? prod.is_available : prod.inStock !== false;
    const nextAvail = !current;
    updateProduct(prod.id, { is_available: nextAvail, inStock: nextAvail });
    setItems((prev) =>
      prev.map((it) =>
        it.id === prod.id ? { ...it, is_available: nextAvail, inStock: nextAvail } : it
      )
    );
    invalidateAdminProductsCache();
    showToast(
      nextAvail
        ? `"${prod.name_uz}" sotuvga chiqarildi`
        : `"${prod.name_uz}" sotuvdan olindi`,
      'info'
    );
  }, [updateProduct, showToast]);

  const handleQuickStockChange = useCallback((prod: Product, delta: number) => {
    const currentStock = Number(prod.stock_quantity ?? prod.stockQuantity ?? 0);
    const newStock = Math.max(0, currentStock + delta);
    const patch: Partial<Product> = {
      stock_quantity: newStock,
      stockQuantity: newStock,
      is_available: newStock > 0,
      inStock: newStock > 0,
      customer_visibility: newStock > 0 ? 'VISIBLE' : 'HIDDEN',
      customerVisibility: newStock > 0 ? 'VISIBLE' : 'HIDDEN',
      stock_status: newStock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      stockStatus: newStock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
    };
    updateProduct(prod.id, patch);
    setItems((prev) => prev.map((it) => (it.id === prod.id ? { ...it, ...patch } : it)));
    invalidateAdminProductsCache();
  }, [updateProduct]);

  const handleOpenImageModal = useCallback((prod: Product) => {
    setImageModalProduct(prod);
    setIsImageModalOpen(true);
  }, []);

  // Label Printing Handlers
  const handleToggleSelectProduct = useCallback((id: string) => {
    setSelectedProductIds((prev) => {
      if (prev.includes(id)) {
        selectedProductCacheRef.current.delete(id);
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  }, []);

  const allPageSelected = useMemo(() => {
    if (items.length === 0) return false;
    return items.every((p) => selectedIdSet.has(p.id));
  }, [items, selectedIdSet]);

  const handleSelectAllOnPage = useCallback(() => {
    if (items.length === 0) return;
    if (allPageSelected) {
      const pageIds = new Set(items.map((p) => p.id));
      setSelectedProductIds((prev) => prev.filter((id) => !pageIds.has(id)));
      for (const p of items) selectedProductCacheRef.current.delete(p.id);
    } else {
      setSelectedProductIds((prev) => {
        const next = new Set(prev);
        for (const p of items) {
          next.add(p.id);
          selectedProductCacheRef.current.set(p.id, p);
        }
        return Array.from(next);
      });
    }
  }, [items, allPageSelected]);

  const handleOpenBulkPrint = useCallback(() => {
    const target: Product[] = [];
    for (const id of selectedProductIds) {
      const cached = selectedProductCacheRef.current.get(id) || items.find((p) => p.id === id);
      if (cached) target.push(cached);
    }
    if (target.length === 0) {
      showToast('Narx yorlig‘ini chop etish uchun kamida bitta mahsulotni tanlang', 'info');
      return;
    }
    setProductsForLabelModal(target);
    setIsLabelModalOpen(true);
  }, [selectedProductIds, items, showToast]);

  const handleOpenSinglePrint = useCallback((prod: Product) => {
    setProductsForLabelModal([prod]);
    setIsLabelModalOpen(true);
  }, []);

  const handleOpenFirstPendingImage = useCallback(async () => {
    setImageStatusFilter('pending');
    setPage(1);
    const localPending = items.find((p) => p.image_verification_status === 'PENDING');
    if (localPending) {
      setImageModalProduct(localPending);
      setIsImageModalOpen(true);
      return;
    }
    try {
      const res = await fetch('/api/admin/products?imageStatus=pending&limit=1', {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const data = await res.json().catch(() => ({}));
      const first = Array.isArray(data?.products) ? data.products[0] : null;
      if (first) {
        setImageModalProduct(first);
        setIsImageModalOpen(true);
      }
    } catch {
      // Filtered view will still load pending items
    }
  }, [items]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const clamped = Math.min(totalPages, Math.max(1, nextPage));
      if (clamped === page) return;
      setPage(clamped);
      listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    [page, totalPages]
  );

  const startItem = totalFiltered === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItem = Math.min(totalFiltered, page * PAGE_LIMIT);

  const handleBulkAiImageSearch = async () => {
    if (selectedProductIds.length === 0) return;
    setIsBulkSearching(true);
    try {
      const res = await productImageService.triggerBatchFinding(selectedProductIds);
      if (res.success) {
        showToast(
          `✅ ${selectedProductIds.length} ta mahsulot uchun AI rasm qidirish boshlandi. Admin tasdig‘i kutilmoqda.`,
          'success'
        );
      }
    } catch (err: any) {
      showToast('Batch qidiruvda xatolik: ' + err.message, 'warning');
    } finally {
      setIsBulkSearching(false);
    }
  };

  const openAuditModal = async () => {
    setIsLoadingAudit(true);
    setIsAuditModalOpen(true);
    try {
      const res = await productImageService.getAuditLogs();
      if (res.success) {
        setAuditLogs(res.auditLogs || []);
      }
    } catch (err: any) {
      showToast('Audit loglarini olishda xatolik', 'warning');
    } finally {
      setIsLoadingAudit(false);
    }
  };

  return (
    <div ref={listTopRef} className="space-y-4">
      {/* Search & Actions Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center justify-between w-full min-w-0">
        <div className="flex-1 flex items-center gap-2 bg-white dark:bg-zinc-900 px-3 py-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm min-w-0">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Mahsulot nomi, SKU yoki shtrixkodi..."
            className="w-full text-xs bg-transparent focus:outline-none text-zinc-900 dark:text-zinc-100 min-w-0"
          />
          {search && (
            <button onClick={() => setSearch('')} className="text-zinc-400 hover:text-zinc-600 shrink-0 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setPage(1);
            }}
            className="flex-1 sm:flex-none px-3 py-2 sm:py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-red-600 min-w-[130px]"
          >
            <option value="all">Barcha bo‘limlar ({summary.all})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name_uz || c.nameUz}
              </option>
            ))}
          </select>

          {/* Branch Filter (only for global roles when multiple branches exist) */}
          {branchScopeGlobal && branches.length > 0 && (
            <div className="relative flex items-center">
              <Store className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
              <select
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filial bo‘yicha filter"
                className="pl-8 pr-3 py-2 sm:py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-red-600"
              >
                <option value="ALL">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Sort Select */}
          <div className="relative flex items-center">
            <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              aria-label="Saralash"
              className="pl-8 pr-3 py-2 sm:py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-red-600"
            >
              <option value="default">Standart tartib</option>
              <option value="name_asc">Nomi (A–Z)</option>
              <option value="price_asc">Narxi (Arzon → Qimmat)</option>
              <option value="price_desc">Narxi (Qimmat → Arzon)</option>
              <option value="stock_asc">Qoldiq (Kam → Ko‘p)</option>
              <option value="stock_desc">Qoldiq (Ko‘p → Kam)</option>
              <option value="updated_desc">So‘nggi yangilangan</option>
            </select>
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchProducts({ force: true, silent: true })}
            title="Ro‘yxatni yangilash"
            className="px-2.5 py-2 sm:py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-red-600' : ''}`} />
          </button>

          {/* Audit Logs Button */}
          <button
            type="button"
            onClick={openAuditModal}
            title="AI Rasm tasdiq/rad etish tarixi"
            className="px-2.5 sm:px-3 py-2 sm:py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
          >
            <History className="w-4 h-4 text-emerald-600" />
            <span className="hidden sm:inline">Rasm tarixi</span>
          </button>

          {/* Print Labels Button */}
          <button
            type="button"
            onClick={handleOpenBulkPrint}
            title="Xprinter termal printeridan narx yorliqlarini chop etish"
            className="px-3 py-2 sm:py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 active:scale-95 transition-all text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-red-400" />
            <span className="hidden sm:inline">Yorliq chop etish</span>
            <span className="sm:hidden">Yorliq</span>
            {selectedProductIds.length > 0 ? ` (${selectedProductIds.length})` : ''}
          </button>

          {/* Professional Import & Duplicate Button */}
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            title="Professional mahsulot importi, duplikat tekshirish va AI rasm qidirish"
            className="px-3 py-2 sm:py-2.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 active:scale-95 transition-all text-white text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-md shadow-red-600/20 shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-white" />
            <span className="hidden sm:inline">Mahsulot import & Duplikat</span>
            <span className="sm:hidden">Import</span>
          </button>

          {/* Add Product Button */}
          <button
            onClick={openAddModal}
            className="flex-1 sm:flex-none justify-center px-3.5 sm:px-4 py-2 sm:py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 transition-all text-white text-xs font-bold rounded-2xl flex items-center gap-1.5 shadow-md shadow-red-600/20 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Mahsulot qo‘shish</span>
          </button>
        </div>
      </div>

      {/* AI Image Found Notification Banner */}
      {summary.pendingImages > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
              🔔
            </div>
            <div>
              <h4 className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                <span>AI Mahsulot Rasmlarini Topdi</span>
                <span className="px-2 py-0.2 bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-200 rounded-full text-[10px]">
                  {summary.pendingImages} ta tasdiq kutilmoqda
                </span>
              </h4>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-300">
                Internetdan eng mos mahsulot rasmlari topildi. Mahsulotlarga qo‘yish uchun admin tasdig‘i talab qilinadi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenFirstPendingImage}
            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Rasmlarni ko‘rish & tasdiqlash</span>
          </button>
        </div>
      )}

      {/* SAHAR.UZ Data Retention Policy & Lifecycle Filter Bar */}
      <div className="bg-white dark:bg-zinc-900 p-2 sm:p-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-2 max-w-full min-w-0 box-border">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Mahsulot holati bo‘yicha filter:</span>
          </div>
          <span className="text-[10px] text-zinc-400">
            🛡️ SAHAR.UZ Data Retention: O‘chirish bloklangan, ma'lumotlar arxivlanadi
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar max-w-full min-w-0">
          <button
            type="button"
            onClick={() => { setLifecycleFilter('ALL'); setPage(1); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              lifecycleFilter === 'ALL'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-xs'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
          >
            Barchasi ({summary.all})
          </button>

          <button
            type="button"
            onClick={() => { setLifecycleFilter('ACTIVE'); setPage(1); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              lifecycleFilter === 'ACTIVE'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200/60'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Faol ({summary.active})</span>
          </button>

          <button
            type="button"
            onClick={() => { setLifecycleFilter('OUT_OF_STOCK'); setPage(1); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              lifecycleFilter === 'OUT_OF_STOCK'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100 border border-amber-200/60'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Tugagan ({summary.outOfStock})</span>
          </button>

          <button
            type="button"
            onClick={() => { setLifecycleFilter('HIDDEN'); setPage(1); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              lifecycleFilter === 'HIDDEN'
                ? 'bg-slate-700 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 border border-slate-200'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Yashirilgan ({summary.hidden})</span>
          </button>

          <button
            type="button"
            onClick={() => { setLifecycleFilter('ARCHIVED'); setPage(1); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              lifecycleFilter === 'ARCHIVED'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400 hover:bg-purple-100 border border-purple-200/60'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Arxivlangan ({summary.archived})</span>
          </button>
        </div>
      </div>

      {/* Image Finder Quick Status Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar max-w-full min-w-0">
        <button
          type="button"
          onClick={() => { setImageStatusFilter('all'); setPage(1); }}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
            imageStatusFilter === 'all'
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-2xs'
              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
          }`}
        >
          Barcha mahsulotlar ({summary.all})
        </button>
        <button
          type="button"
          onClick={() => { setImageStatusFilter('pending'); setPage(1); }}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            imageStatusFilter === 'pending'
              ? 'bg-amber-500 text-white shadow-2xs'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100 border border-amber-200/60'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>🖼️ Rasm tasdiqlash kutilmoqda ({summary.pendingImages})</span>
        </button>
        <button
          type="button"
          onClick={() => { setImageStatusFilter('missing'); setPage(1); }}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            imageStatusFilter === 'missing'
              ? 'bg-rose-500 text-white shadow-2xs'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-100 border border-rose-200/60'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>⚠️ Rasmsiz mahsulotlar ({summary.missingImages})</span>
        </button>
      </div>

      {/* Products Selection & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-zinc-50 dark:bg-zinc-900/60 p-2.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleSelectAllOnPage}
            className="flex items-center gap-1.5 font-bold text-zinc-700 dark:text-zinc-300 hover:text-red-600 transition-colors cursor-pointer"
          >
            {allPageSelected ? (
              <CheckSquare className="w-4 h-4 text-red-600" />
            ) : (
              <Square className="w-4 h-4 text-zinc-400" />
            )}
            <span>{allPageSelected ? 'Sahifadagilarni bekor qilish' : 'Sahifadagilarni belgilash'}</span>
          </button>
          <span className="text-zinc-400">|</span>
          <span className="text-zinc-500">
            Ko‘rsatilmoqda: <b>{startItem}–{endItem}</b> / <b>{totalFiltered}</b> ta mahsulot
            {isRefreshing && <span className="ml-1.5 text-[10px] text-zinc-400">(yangilanmoqda...)</span>}
          </span>
        </div>

        {selectedProductIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 font-extrabold rounded-lg text-xs">
              {selectedProductIds.length} ta mahsulot tanlandi
            </span>
            <button
              type="button"
              onClick={handleBulkAiImageSearch}
              disabled={isBulkSearching}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isBulkSearching ? 'animate-spin' : ''}`} />
              <span>{isBulkSearching ? 'Qidirilmoqda...' : '🔍 AI Rasmlarni qidirish'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenBulkPrint}
              className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Xprinter'da chop etish</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedProductIds([]);
                selectedProductCacheRef.current.clear();
              }}
              className="p-1 text-zinc-400 hover:text-zinc-600 text-xs cursor-pointer"
              title="Tanlovni tozalash"
            >
              ✕
            </button>
          </div>
        ) : (
          <span className="text-zinc-400 text-[11px]">
            Narx yorliqlarini guruhlab chop etish uchun mahsulotlarni belgilang
          </span>
        )}
      </div>

      {/* Products Table / Cards */}
      <div className="space-y-2.5">
        {loading && items.length === 0 ? (
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 animate-pulse"
              />
            ))}
          </div>
        ) : errorMsg && items.length === 0 ? (
          <div className="p-8 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-rose-200 dark:border-rose-900/50 space-y-3">
            <AlertTriangle className="w-9 h-9 mx-auto text-rose-500" />
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{errorMsg}</p>
            <button
              type="button"
              onClick={() => fetchProducts({ force: true })}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Qayta urinish
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 text-zinc-400">
            <Package className="w-10 h-10 mx-auto mb-2 opacity-40 text-red-500" />
            <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">
              Hech qanday mahsulot topilmadi
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Qidiruvni o‘zgartiring yoki yangi mahsulot qo‘shing.
            </p>
          </div>
        ) : (
          items.map((prod) => (
            <AdminProductRow
              key={prod.id}
              prod={prod}
              isSelected={selectedIdSet.has(prod.id)}
              canArchive={canArchive}
              categoryLabel={categoryMap.get(prod.category_id || prod.categoryId || '') || 'Bo‘lim'}
              formatMoney={formatMoney}
              onToggleSelect={handleToggleSelectProduct}
              onOpenImageModal={handleOpenImageModal}
              onQuickStockChange={handleQuickStockChange}
              onToggleAvailability={handleToggleAvailability}
              onOpenSinglePrint={handleOpenSinglePrint}
              onOpenEdit={openEditModal}
              onToggleVisibility={handleToggleCustomerVisibility}
              onArchiveClick={handleArchiveClick}
              onArchiveViaSwipe={archiveProductViaApi}
              onRestore={handleRestore}
              onRestoreById={restoreProductViaApi}
            />
          ))
        )}
      </div>

      {/* Pagination Bar */}
      {totalFiltered > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-zinc-900 px-3.5 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 text-xs">
          <span className="text-zinc-500 dark:text-zinc-400">
            Sahifa <b>{page}</b> / <b>{totalPages}</b> ({totalFiltered} ta mahsulot)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => handlePageChange(page - 1)}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Oldingi</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => handlePageChange(page + 1)}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Keyingi</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg p-4 sm:p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 my-auto max-h-[92dvh] overflow-y-auto box-border">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-bold text-lg">
                {editingProduct ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot qo‘shish'}
              </h3>
              <button
                onClick={closeModal}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              {/* Product Names (UZ & RU) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Nomi (O‘zbekcha) *
                  </label>
                  <input
                    type="text"
                    value={formNameUz}
                    onChange={(e) => setFormNameUz(e.target.value)}
                    placeholder="Masalan: Tandir noni"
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
                    placeholder="Например: Тандырная лепешка"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Category, Unit & Codes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Bo‘lim (Kategoriya) *
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name_uz || c.nameUz}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    O‘lchov birligi *
                  </label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value as UnitType)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  >
                    <option value="dona">Dona</option>
                    <option value="kg">Kilogramm (kg)</option>
                    <option value="blok">Blok</option>
                    <option value="qop">Qop</option>
                    <option value="pachka">Pachka</option>
                    <option value="quti">Quti</option>
                    <option value="litr">Litr</option>
                    <option value="gramm">Gramm</option>
                  </select>
                </div>
              </div>

              {/* SKU & Barcode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    SKU Artikul
                  </label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="SKU-1001"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-mono focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Shtrixkod (Barcode)
                  </label>
                  <input
                    type="text"
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    placeholder="4780001234567"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-mono focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Pricing & Cost Structure (Phase 21) */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    Narx & Tannarx Tuzilishi
                  </span>
                  <span className="text-[10px] text-zinc-400">Yagona backend nazorati</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      Tannarx (so‘m) *
                    </label>
                    <input
                      type="number"
                      value={formCostPrice}
                      onChange={(e) => setFormCostPrice(e.target.value)}
                      placeholder="11000"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-amber-600 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      Sotish narxi (so‘m) *
                    </label>
                    <input
                      type="number"
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      placeholder="15000"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-red-600 focus:ring-2 focus:ring-red-600 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      Eski narx (Chegirma)
                    </label>
                    <input
                      type="number"
                      value={formOldPrice}
                      onChange={(e) => setFormOldPrice(e.target.value)}
                      placeholder="20000"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live Profit Preview Box */}
                <div className="bg-white dark:bg-zinc-900 p-3 rounded-xl border border-zinc-200 dark:border-zinc-700/80 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Dona Foydasi</span>
                    <span
                      className={`text-xs font-black font-mono ${
                        liveProfitPreview.unitGrossProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {liveProfitPreview.unitGrossProfit >= 0 ? '+' : ''}
                      {formatMoney(liveProfitPreview.unitGrossProfit)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Yalpi Marja</span>
                    <span
                      className={`text-xs font-black font-mono ${
                        liveProfitPreview.profitMarginPercent >= 20
                          ? 'text-emerald-600'
                          : liveProfitPreview.profitMarginPercent > 0
                          ? 'text-amber-600'
                          : 'text-red-600'
                      }`}
                    >
                      {liveProfitPreview.profitMarginPercent}%
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Ustama (Markup)</span>
                    <span className="text-xs font-black font-mono text-indigo-600 dark:text-indigo-400">
                      {liveProfitPreview.markupPercent}%
                    </span>
                  </div>
                </div>

                {/* Reason Selection */}
                {editingProduct && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] text-zinc-500 mb-0.5">O‘zgarish sababi (Audit)</label>
                      <select
                        value={formReason}
                        onChange={(e) => setFormReason(e.target.value as PriceChangeReason)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                      >
                        <option value="Periodic revision">Muntazam qayta ko‘rib chiqish</option>
                        <option value="Supplier cost change">Yetkazib beruvchi tannarxi o‘zgardi</option>
                        <option value="Inflation / Market adjustment">Bozor / Inflyatsiya moslashuvi</option>
                        <option value="Seasonal sale">Mavsumiy chegirma</option>
                        <option value="Competitive pricing">Raqobatchilar tahlili</option>
                        <option value="Clearance">Qoldiqni sotib tugatish</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-500 mb-0.5">Qo‘shimcha izoh</label>
                      <input
                        type="text"
                        value={formComment}
                        onChange={(e) => setFormComment(e.target.value)}
                        placeholder="Masalan: Yangi partiya keldi"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Stock Input */}
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Ombordagi qoldiq *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={formStock}
                  onChange={(e) => setFormStock(e.target.value)}
                  placeholder="100"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold focus:ring-2 focus:ring-red-600 focus:outline-none"
                  required
                />
              </div>

              {/* Image URL & Preset Selection */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Rasm havolasi (URL)
                  </label>
                  {formNameUz.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageModalProduct({
                          id: editingProduct?.id || `temp-${Date.now()}`,
                          name_uz: formNameUz,
                          nameUz: formNameUz,
                          category_id: formCategoryId,
                          price: parseInt(formPrice, 10) || 0,
                          unit: formUnit,
                          image: formImage,
                          stock_quantity: 100,
                          is_available: true,
                        } as any);
                        setIsImageModalOpen(true);
                      }}
                      className="text-xs text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Rasm qidirish</span>
                    </button>
                  )}
                </div>
                <div className="flex gap-2 mb-2">
                  <input
                    type="url"
                    value={formImage}
                    onChange={(e) => setFormImage(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                  />
                  <img
                    src={formImage}
                    alt="Preview"
                    className="w-10 h-10 rounded-xl object-cover border border-zinc-200 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        'https://images.unsplash.com/photo-1542838132-92c53300491e?w=400&auto=format&fit=crop&q=80';
                    }}
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-zinc-400">Rasm shablonlari:</span>
                  {SAMPLE_IMAGE_PRESETS.slice(0, 4).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setFormImage(p.url)}
                      className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[10px] rounded-lg text-zinc-600 dark:text-zinc-300 font-medium"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Descriptions */}
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Tavsif (O‘zbekcha)
                </label>
                <textarea
                  value={formDescUz}
                  onChange={(e) => setFormDescUz(e.target.value)}
                  rows={2}
                  placeholder="Sifatli va yangi mahsulot..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:ring-2 focus:ring-red-600 focus:outline-none"
                />
              </div>

              {/* Flags / Toggles */}
              <div className="flex flex-wrap gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={formIsAvailable}
                    onChange={(e) => setFormIsAvailable(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 accent-red-600"
                  />
                  <span>Sotuvda mavjud (is_available)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={formIsPopular}
                    onChange={(e) => setFormIsPopular(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 accent-red-600"
                  />
                  <span>Ommabop mahsulot (is_popular)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={formIsFeatured}
                    onChange={(e) => setFormIsFeatured(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 accent-red-600"
                  />
                  <span>Maxsus taklif (is_featured)</span>
                </label>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-red-600/20"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{editingProduct ? 'Saqlash' : 'Katalogga qo‘shish'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Price Label Print Modal */}
      <PriceLabelPrintModal
        isOpen={isLabelModalOpen}
        onClose={() => setIsLabelModalOpen(false)}
        productsToPrint={productsForLabelModal}
        showToast={showToast}
      />

      {/* Product Image Finder & Confirmation Modal (Phase 24) */}
      <ProductImageConfirmationModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        product={imageModalProduct}
        onProductUpdated={(updated) => {
          updateProduct(updated.id, updated);
          setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, ...updated } : it)));
          invalidateAdminProductsCache();
          setImageModalProduct(updated);
          if (updated.image) {
            setFormImage(updated.image);
          }
        }}
        showToast={showToast}
      />

      {/* Image Approval Audit Logs Modal (Requirement 27) */}
      {isAuditModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-zinc-900 dark:text-zinc-100">
                    AI Rasm Tasdiqlash Audit Tarixi
                  </h3>
                  <p className="text-xs text-zinc-500 font-medium">
                    Kim, qachon, qaysi rasm va manbani tasdiqladi yoki rad etdi
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAuditModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {isLoadingAudit ? (
                <div className="py-16 text-center text-zinc-400 text-sm">
                  Tarix yuklanmoqda...
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="py-16 text-center text-zinc-400 text-sm">
                  Hozircha audit yozuvlari mavjud emas.
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 flex items-start gap-4"
                  >
                    <div className="w-14 h-14 rounded-xl border border-zinc-200 bg-white overflow-hidden shrink-0 flex items-center justify-center p-1">
                      <img src={log.imageUrl} alt={log.productName} className="w-full h-full object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                          {log.productName}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            log.action === 'APPROVED' || log.action === 'REPLACED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {log.action === 'APPROVED'
                            ? 'TASDIQLANDI'
                            : log.action === 'REPLACED'
                            ? 'ALMASHTIRILDI'
                            : 'RAD ETILDI'}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 font-mono space-y-0.5">
                        <div>
                          Admin: <strong className="text-zinc-800 dark:text-zinc-200">{log.adminName}</strong>
                        </div>
                        <div>
                          Manba: <span>{log.sourceDomain}</span> • Moslik:{' '}
                          <strong className="text-emerald-600">{log.relevanceScore}%</strong>
                        </div>
                        <div>
                          Sana: {new Date(log.timestamp).toLocaleString('uz-UZ')}
                        </div>
                        {log.reason && (
                          <div className="text-rose-600">Sabab: {log.reason}</div>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 flex justify-end">
              <button
                onClick={() => setIsAuditModalOpen(false)}
                className="px-5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-bold"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Professional Product Import & Duplicate Detection Modal */}
      <ProfessionalProductImportModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          invalidateAdminProductsCache();
          fetchProducts({ force: true, silent: true });
        }}
      />

      {/* In-App Archive Confirmation Modal (Telegram iOS WebView safe, replaces window.confirm) */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-md p-5 shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <Archive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                  Mahsulotni arxivlash
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Mahsulot o‘chirilmaydi. U faqat mijozlar katalogidan yashiriladi va keyinchalik qayta tiklash mumkin.
                  <br />
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    "{archiveTarget.name_uz || archiveTarget.nameUz || 'Mahsulot'}"
                  </strong>{' '}
                  mahsulotini arxivlashni tasdiqlaysizmi?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                disabled={isArchiving}
                onClick={() => setArchiveTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isArchiving}
                onClick={handleConfirmArchive}
                className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{isArchiving ? 'Arxivlanmoqda...' : 'Arxivlash'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
