import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Barcode,
  Tag,
  GitMerge,
  Archive,
  RefreshCw,
  Edit3,
  Sliders,
  Check,
  X,
  Trash2,
  Package,
  Building2,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react';
import { Product, Category, StandardSaleUnit } from '../../../types';
import { db } from '../../../services/database';
import { formatMoney } from '../../../utils/formatters';
import { canonicalizeProductName } from '../../../utils/productNameNormalizer';

interface AdminProductMasterPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

type MasterTab = 'ALL' | 'DUPLICATES' | 'STANDARDIZED' | 'DRAFT' | 'ARCHIVED';

export const AdminProductMasterPage: React.FC<AdminProductMasterPageProps> = ({
  onNavigateModule,
  showToast,
}) => {
  const [products, setProducts] = useState<Product[]>(() => db.getProducts());
  const [categories] = useState<Category[]>(() => db.getCategories());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<MasterTab>('ALL');

  // Merge modal state
  const [mergePrimary, setMergePrimary] = useState<Product | null>(null);
  const [mergeDuplicate, setMergeDuplicate] = useState<Product | null>(null);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [isMerging, setIsMerging] = useState(false);

  // Edit / Standardize modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Edit form fields
  const [editNameUz, setEditNameUz] = useState('');
  const [editNameRu, setEditNameRu] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editUnit, setEditUnit] = useState<string>('dona');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editCostPrice, setEditCostPrice] = useState<number>(0);
  const [editCashback, setEditCashback] = useState<number>(2);
  const [editStatus, setEditStatus] = useState<'active' | 'archived'>('active');

  const refreshProducts = () => {
    setProducts([...db.getProducts()]);
  };

  // 1. Detect duplicates (by identical barcode OR very similar normalized names)
  const potentialDuplicates = useMemo(() => {
    const list: Array<{ primary: Product; duplicate: Product; reason: string; similarity: number }> = [];
    const barcodeMap = new Map<string, Product>();
    const activeProducts = products.filter((p) => !p.is_deleted && p.status !== 'archived');

    // Barcode matches
    activeProducts.forEach((p) => {
      const b = (p.barcode || '').trim();
      if (b && b.length > 5) {
        if (barcodeMap.has(b)) {
          const first = barcodeMap.get(b)!;
          list.push({
            primary: first,
            duplicate: p,
            reason: `Aynan bir xil shtrix-kod: ${b}`,
            similarity: 100,
          });
        } else {
          barcodeMap.set(b, p);
        }
      }
    });

    // Similar Name matches (e.g. "Coca Cola 0.5L" vs "Coca-Cola 0.5 L")
    for (let i = 0; i < activeProducts.length; i++) {
      const p1 = activeProducts[i];
      const norm1 = (p1.name_uz || p1.nameUz || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (norm1.length < 5) continue;

      for (let j = i + 1; j < activeProducts.length; j++) {
        const p2 = activeProducts[j];
        if (p1.id === p2.id) continue;
        const norm2 = (p2.name_uz || p2.nameUz || '').toLowerCase().replace(/[^a-z0-9]/g, '');

        if (norm1 === norm2) {
          const already = list.some((item) => (item.primary.id === p1.id && item.duplicate.id === p2.id) || (item.primary.id === p2.id && item.duplicate.id === p1.id));
          if (!already) {
            list.push({
              primary: p1,
              duplicate: p2,
              reason: 'Bir xil tovar nomi va parametrlari',
              similarity: 95,
            });
          }
        }
      }
    }

    return list;
  }, [products]);

  // Statistics
  const stats = useMemo(() => {
    const total = products.filter((p) => !p.is_deleted).length;
    let verified = 0;
    let barcoded = 0;
    let archived = 0;

    products.forEach((p) => {
      if (p.is_deleted || p.status === 'archived') {
        archived++;
      } else {
        if (p.barcode && p.barcode.trim().length > 5) barcoded++;
        if ((p as any).is_verified || (p.barcode && p.name_uz && p.price > 0)) verified++;
      }
    });

    return {
      total,
      verified,
      duplicates: potentialDuplicates.length,
      barcoded,
      archived,
    };
  }, [products, potentialDuplicates]);

  // Filtered List
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const name = (p.name_uz || p.nameUz || '').toLowerCase();
      const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
      const barcode = (p.barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const q = searchQuery.toLowerCase().trim();

      const matchesSearch = !q || name.includes(q) || nameRu.includes(q) || barcode.includes(q) || sku.includes(q);
      const matchesCat = selectedCategory === 'ALL' || p.category_id === selectedCategory || p.categoryId === selectedCategory;

      let matchesTab = true;
      if (activeTab === 'STANDARDIZED') matchesTab = !p.is_deleted && p.status !== 'archived' && Boolean(p.barcode && p.barcode.length > 5);
      if (activeTab === 'DRAFT') matchesTab = !p.is_deleted && (!p.barcode || p.barcode.trim() === '');
      if (activeTab === 'ARCHIVED') matchesTab = Boolean(p.is_deleted || p.status === 'archived');
      if (activeTab === 'DUPLICATES') {
        const isPartOfDup = potentialDuplicates.some((d) => d.primary.id === p.id || d.duplicate.id === p.id);
        matchesTab = isPartOfDup;
      }

      return matchesSearch && matchesCat && matchesTab;
    });
  }, [products, searchQuery, selectedCategory, activeTab, potentialDuplicates]);

  // Standardize single product title using canonical helper
  const handleAutoStandardizeName = (p: Product, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const currentName = p.name_uz || p.nameUz || '';
    const canonical = canonicalizeProductName(currentName);
    if (canonical.canonicalNameUz === currentName) {
      showToast?.(`«${currentName}» allaqachon standart formatda`, 'info');
      return;
    }

    db.updateProduct(p.id, {
      name_uz: canonical.canonicalNameUz,
      nameUz: canonical.canonicalNameUz,
      updated_at: new Date().toISOString(),
    } as any);
    refreshProducts();
    showToast?.(`Nom standartlashtirildi: «${canonical.canonicalNameUz}»`, 'success');
  };

  // Open Edit Product Drawer
  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setEditNameUz(p.name_uz || p.nameUz || '');
    setEditNameRu(p.name_ru || p.nameRu || '');
    setEditBrand(p.brand || '');
    setEditBarcode(p.barcode || '');
    setEditSku(p.sku || '');
    setEditCategoryId(p.category_id || p.categoryId || 'cat-kundalik');
    setEditUnit(p.unit || 'dona');
    setEditPrice(p.price || 0);
    setEditCostPrice(p.cost_price || (p as any).costPrice || 0);
    setEditCashback((p as any).cashback_percent || (p as any).cashbackPercent || 2);
    setEditStatus(p.status === 'archived' ? 'archived' : 'active');
    setIsEditModalOpen(true);
  };

  // Save Edit
  const handleSaveEdit = () => {
    if (!editingProduct) return;
    try {
      db.updateProduct(editingProduct.id, {
        name_uz: editNameUz.trim(),
        nameUz: editNameUz.trim(),
        name_ru: editNameRu.trim() || editNameUz.trim(),
        brand: editBrand.trim(),
        barcode: editBarcode.trim(),
        sku: editSku.trim(),
        category_id: editCategoryId,
        unit: editUnit as any,
        price: Number(editPrice),
        cost_price: Number(editCostPrice),
        costPrice: Number(editCostPrice),
        cashback_percent: Number(editCashback),
        status: editStatus,
        is_deleted: editStatus === 'archived',
        updated_at: new Date().toISOString(),
      } as any);
      refreshProducts();
      setIsEditModalOpen(false);
      showToast?.(`«${editNameUz}» Product Master ma’lumotlari yangilandi!`, 'success');
    } catch {
      showToast?.('Xatolik yuz berdi', 'error');
    }
  };

  // Open Merge Dialog
  const handleInitiateMerge = (primary: Product, duplicate: Product) => {
    setMergePrimary(primary);
    setMergeDuplicate(duplicate);
    setIsMergeModalOpen(true);
  };

  // Perform Merge Action (Lossless merge)
  const handleConfirmMerge = async () => {
    if (!mergePrimary || !mergeDuplicate) return;
    setIsMerging(true);
    try {
      const { authService } = await import('../../../services/authService');
      const res = await fetch('/api/admin/products/merge', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          primaryId: mergePrimary.id,
          duplicateId: mergeDuplicate.id,
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast?.(data.message || 'Mahsulotlar muvaffaqiyatli birlashtirildi!', 'success');
        refreshProducts();
        setIsMergeModalOpen(false);
      } else {
        showToast?.(data.error || 'Birlashtirishda xatolik yuz berdi', 'error');
      }
    } catch {
      // Fallback direct DB merge
      try {
        const result = db.mergeProducts(mergePrimary.id, mergeDuplicate.id);
        showToast?.(result.message, 'success');
        refreshProducts();
        setIsMergeModalOpen(false);
      } catch (e: any) {
        showToast?.(e.message || 'Birlashtirishda xatolik', 'error');
      }
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1400px] mx-auto pb-12 font-sans">
      {/* 1. Header & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </span>
            <h1 className="text-base sm:text-lg font-black font-heading text-slate-900 tracking-tight">
              Product Master — Yagona Standart Baza
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Mahsulot nomlarini standartlashtirish, shtrix-kod va SKU identifikatsiyasi hamda takroriylarni (dublikatlarni) birlashtirish
          </p>
        </div>

        <div className="flex items-center gap-2">
          {potentialDuplicates.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('DUPLICATES')}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>{potentialDuplicates.length} ta dublikatni ko‘rish</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Statistical KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div
          onClick={() => setActiveTab('ALL')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'ALL'
              ? 'bg-purple-50/70 border-purple-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Master tovarlar</span>
            <Layers className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 font-heading">
            {stats.total} ta
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Faol katalog bazasi</div>
        </div>

        <div
          onClick={() => setActiveTab('STANDARDIZED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'STANDARDIZED'
              ? 'bg-emerald-50/70 border-emerald-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Standartlashtirilgan</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 font-heading">
            {stats.verified} ta
          </div>
          <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Shtrixkod va narx to‘liq</div>
        </div>

        <div
          onClick={() => setActiveTab('DUPLICATES')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'DUPLICATES'
              ? 'bg-amber-50/70 border-amber-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Ehtimoliy dublikatlar</span>
            <GitMerge className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-amber-700 font-heading">
            {stats.duplicates} ta
          </div>
          <div className="text-[10px] text-amber-600 font-medium mt-0.5">Birlashtirish tavsiya etiladi</div>
        </div>

        <div
          onClick={() => setActiveTab('ARCHIVED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'ARCHIVED'
              ? 'bg-slate-200 border-slate-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Arxivlanganlar</span>
            <Archive className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-700 font-heading">
            {stats.archived} ta
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Tarixi saqlangan</div>
        </div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Mahsulot nomi, shtrixkodi yoki SKU orqali Master qidiruv..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:bg-white transition-all"
            />
          </div>

          <div className="w-full sm:w-60">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-purple-500 cursor-pointer"
            >
              <option value="ALL">Barcha bo‘limlar ({categories.length})</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name_uz || cat.nameUz}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tab Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-purple-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('DUPLICATES')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'DUPLICATES'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
            }`}
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Dublikatlar ({potentialDuplicates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('STANDARDIZED')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'STANDARDIZED'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Standartlashtirilgan ({stats.verified})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('DRAFT')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'DRAFT'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <span>Qoralamalar (Shtrixkodsiz)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ARCHIVED')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'ARCHIVED'
                ? 'bg-slate-800 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>Arxiv ({stats.archived})</span>
          </button>
        </div>
      </div>

      {/* 4. Duplicates View if DUPLICATES tab active */}
      {activeTab === 'DUPLICATES' && potentialDuplicates.length > 0 && (
        <div className="space-y-3">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Quyidagi tovarlar bir xil shtrix-kod yoki bir xil nomga ega. «Birlashtirish» tugmasini bosib, barcha ombor qoldiqlari va savdo tarixini bitta asosiy master tovar ostiga birlashtirishingiz mumkin.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {potentialDuplicates.map((dup, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-amber-200 shadow-2xs p-4 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                    {dup.reason} ({dup.similarity}% o‘xshashlik)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleInitiateMerge(dup.primary, dup.duplicate)}
                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>Birlashtirish</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {/* Primary Product Card */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase">1-Tovar (Asosiy)</span>
                    <h4 className="font-bold text-slate-900 line-clamp-1">{dup.primary.name_uz || dup.primary.nameUz}</h4>
                    <p className="text-slate-500 font-mono text-[11px]">{dup.primary.barcode || 'Shtrixkodsiz'}</p>
                    <p className="font-bold text-slate-900">{formatMoney(dup.primary.price)}</p>
                    <p className="text-[10px] text-slate-500">Qoldiq: {dup.primary.stock_quantity ?? 0} {dup.primary.unit}</p>
                  </div>

                  {/* Duplicate Product Card */}
                  <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-1">
                    <span className="text-[10px] font-bold text-amber-700 uppercase">2-Tovar (Dublikat)</span>
                    <h4 className="font-bold text-slate-900 line-clamp-1">{dup.duplicate.name_uz || dup.duplicate.nameUz}</h4>
                    <p className="text-slate-500 font-mono text-[11px]">{dup.duplicate.barcode || 'Shtrixkodsiz'}</p>
                    <p className="font-bold text-slate-900">{formatMoney(dup.duplicate.price)}</p>
                    <p className="text-[10px] text-slate-500">Qoldiq: {dup.duplicate.stock_quantity ?? 0} {dup.duplicate.unit}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Master Products Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-3">Mahsulot</th>
                <th className="py-3 px-3">Shtrix-kod / SKU</th>
                <th className="py-3 px-3">Kategoriya</th>
                <th className="py-3 px-3 text-right">Sotuv narxi</th>
                <th className="py-3 px-3 text-right">Tannarx</th>
                <th className="py-3 px-3 text-center">Birlik</th>
                <th className="py-3 px-3 text-center">Qoldiq</th>
                <th className="py-3 px-3 text-center">Holat</th>
                <th className="py-3 px-3 text-center">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
              {filteredProducts.map((p) => {
                const isArchived = Boolean(p.is_deleted || p.status === 'archived');
                const hasBarcode = Boolean(p.barcode && p.barcode.trim().length > 5);

                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Name & Image */}
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5 min-w-[200px]">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                          {p.image ? (
                            <img src={p.image} alt={p.name_uz} className="w-full h-full object-contain" />
                          ) : (
                            <Package className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 truncate">{p.name_uz || p.nameUz}</div>
                          {p.brand && <div className="text-[10px] text-purple-600 font-bold">{p.brand}</div>}
                        </div>
                      </div>
                    </td>

                    {/* Barcode & SKU */}
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px] text-slate-700">{p.barcode || '—'}</div>
                      <div className="font-mono text-[10px] text-slate-400">{p.sku || '—'}</div>
                    </td>

                    {/* Category */}
                    <td className="py-2.5 px-3 text-slate-600">
                      {(p as any).category_name || (p as any).categoryName || 'Boshqa'}
                    </td>

                    {/* Sale Price */}
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                      {formatMoney(p.price)}
                    </td>

                    {/* Cost Price */}
                    <td className="py-2.5 px-3 text-right text-slate-500">
                      {p.cost_price || (p as any).costPrice ? formatMoney(p.cost_price || (p as any).costPrice) : '—'}
                    </td>

                    {/* Unit */}
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[10px]">
                        {p.unit || 'dona'}
                      </span>
                    </td>

                    {/* Stock */}
                    <td className="py-2.5 px-3 text-center font-bold">
                      <span className={(p.stock_quantity ?? 0) <= 0 ? 'text-rose-600' : 'text-slate-800'}>
                        {p.stock_quantity ?? (p as any).stockQuantity ?? 0}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 text-center">
                      {isArchived ? (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                          Arxivlangan
                        </span>
                      ) : hasBarcode ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                          Standart
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">
                          Qoralama
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleAutoStandardizeName(p)}
                          title="Nomni avtomatik standartlashtirish"
                          className="p-1.5 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(p)}
                          title="Tahrirlash"
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Merge Duplicates Modal */}
      {isMergeModalOpen && mergePrimary && mergeDuplicate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                  <GitMerge className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                    Mahsulotlarni birlashtirish (Merge)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mavjud savdo tarixi, ombor qoldig‘i va buyurtmalar yo‘qolmaydi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMergeModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-2xl text-xs text-purple-900">
                <b>2-tovar (Dublikat)</b> butunlay <b>1-tovar (Asosiy)</b> ostiga birlashtiriladi. Barcha ombor qoldiqlari qo‘shiladi, partiyalar va kassa cheklari yangi master tovar bilan bog‘lanadi.
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {/* Primary Card */}
                <div className="p-3 rounded-2xl border-2 border-emerald-500 bg-emerald-50/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                      ASOSIY (Saqlanadi)
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900">{mergePrimary.name_uz || mergePrimary.nameUz}</h4>
                  <div className="space-y-0.5 text-slate-600 text-[11px]">
                    <div>Shtrix-kod: <b>{mergePrimary.barcode || 'Mavjud emas'}</b></div>
                    <div>Narx: <b>{formatMoney(mergePrimary.price)}</b></div>
                    <div>Joriy qoldiq: <b>{mergePrimary.stock_quantity ?? 0} {mergePrimary.unit}</b></div>
                  </div>
                </div>

                {/* Duplicate Card */}
                <div className="p-3 rounded-2xl border-2 border-rose-300 bg-rose-50/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                      DUBLIKAT (Arxivlanadi)
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900">{mergeDuplicate.name_uz || mergeDuplicate.nameUz}</h4>
                  <div className="space-y-0.5 text-slate-600 text-[11px]">
                    <div>Shtrix-kod: <b>{mergeDuplicate.barcode || 'Mavjud emas'}</b></div>
                    <div>Narx: <b>{formatMoney(mergeDuplicate.price)}</b></div>
                    <div>Qo‘shiladigan qoldiq: <b>+{mergeDuplicate.stock_quantity ?? 0} {mergeDuplicate.unit}</b></div>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl text-xs text-slate-700">
                <div>Yangi jami qoldiq: <b>{(mergePrimary.stock_quantity ?? 0) + (mergeDuplicate.stock_quantity ?? 0)} {mergePrimary.unit}</b></div>
                <div className="text-[11px] text-slate-500 mt-0.5">Dublikat tovar arxivlanadi va mijozlar katalogidan yashiriladi.</div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setIsMergeModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isMerging}
                onClick={handleConfirmMerge}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isMerging ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Birlashtirilmoqda...</span>
                  </>
                ) : (
                  <>
                    <GitMerge className="w-4 h-4" />
                    <span>Birlashtirishni tasdiqlash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Product Master Edit Modal */}
      {isEditModalOpen && editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                  Product Master: Standart Atributlar
                </h3>
                <p className="text-xs text-slate-500">{editingProduct.name_uz || editingProduct.nameUz}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1 text-xs">
              {/* Name Uz */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Mahsulot nomi (O‘zbekcha lotin)</label>
                <input
                  type="text"
                  value={editNameUz}
                  onChange={(e) => setEditNameUz(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Name Ru */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Mahsulot nomi (Ruscha)</label>
                <input
                  type="text"
                  value={editNameRu}
                  onChange={(e) => setEditNameRu(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Brand & Category */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Brend</label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    placeholder="Masalan: Coca-Cola, Dena"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Kategoriya</label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_uz || c.nameUz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Barcode & SKU */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Shtrix-kod (Barcode)</label>
                  <input
                    type="text"
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    placeholder="47800..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">SKU kodi</label>
                  <input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    placeholder="SKU-SHR-..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              {/* Prices & Unit */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Sotuv narxi</label>
                  <input
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Tannarx</label>
                  <input
                    type="number"
                    value={editCostPrice}
                    onChange={(e) => setEditCostPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">O‘lchov birligi</label>
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    <option value="dona">dona</option>
                    <option value="kg">kg</option>
                    <option value="litr">litr</option>
                    <option value="gramm">gramm</option>
                    <option value="blok">blok</option>
                    <option value="quti">quti</option>
                    <option value="metr">metr</option>
                    <option value="qop">qop</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Product Masterni saqlash</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
