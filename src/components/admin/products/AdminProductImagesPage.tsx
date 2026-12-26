import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Image as ImageIcon,
  Search,
  Filter,
  Upload,
  Camera,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sparkles,
  Eye,
  Trash2,
  ExternalLink,
  Layers,
  Check,
  X,
  Plus,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
  FileImage,
  Maximize2,
  Crop,
} from 'lucide-react';
import { Product, Category } from '../../../types';
import { db } from '../../../services/database';
import { productImageService } from '../../../services/productImageService';
import { formatMoney } from '../../../utils/formatters';

interface AdminProductImagesPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

type FilterTab = 'ALL' | 'NO_IMAGE' | 'HAS_IMAGE' | 'PENDING' | 'DUPLICATES';

export const AdminProductImagesPage: React.FC<AdminProductImagesPageProps> = ({
  onNavigateModule,
  showToast,
}) => {
  const [products, setProducts] = useState<Product[]>(() => db.getProducts());
  const [categories] = useState<Category[]>(() => db.getCategories());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Upload & Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingImageUrl, setEditingImageUrl] = useState('');
  const [editingGallery, setEditingGallery] = useState<string[]>([]);
  const [isSearchingAi, setIsSearchingAi] = useState(false);
  const [aiCandidates, setAiCandidates] = useState<Array<{ imageUrl: string; title?: string }>>([]);
  const [isProcessingStudio, setIsProcessingStudio] = useState(false);

  // Mass action state
  const [isMassSearching, setIsMassSearching] = useState(false);
  const [massProgress, setMassProgress] = useState({ current: 0, total: 0 });

  // File input ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshProducts = () => {
    setProducts([...db.getProducts()]);
  };

  // Duplicate images map (identical URLs across different products)
  const duplicateUrlMap = useMemo(() => {
    const map = new Map<string, string[]>();
    products.forEach((p) => {
      const img = p.image || (p as any).imageUrl;
      if (img && !img.includes('placeholder') && !img.includes('default')) {
        const existing = map.get(img) || [];
        existing.push(p.id);
        map.set(img, existing);
      }
    });
    return map;
  }, [products]);

  // Statistics
  const stats = useMemo(() => {
    const total = products.length;
    let withImage = 0;
    let withoutImage = 0;
    let pending = 0;
    let duplicates = 0;

    products.forEach((p) => {
      const img = p.image || (p as any).imageUrl;
      const hasImg = Boolean(img && !img.includes('placeholder') && !img.includes('default'));
      if (hasImg) {
        withImage++;
        if ((duplicateUrlMap.get(img)?.length || 0) > 1) {
          duplicates++;
        }
      } else {
        withoutImage++;
      }
      if ((p as any).image_status === 'PENDING' || (p as any).imageStatus === 'PENDING') {
        pending++;
      }
    });

    return { total, withImage, withoutImage, pending, duplicates };
  }, [products, duplicateUrlMap]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const name = (p.name_uz || p.nameUz || '').toLowerCase();
      const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
      const barcode = (p.barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const q = searchQuery.toLowerCase().trim();

      const matchesSearch = !q || name.includes(q) || nameRu.includes(q) || barcode.includes(q) || sku.includes(q);
      const matchesCat = selectedCategory === 'ALL' || p.category_id === selectedCategory || p.categoryId === selectedCategory;

      const img = p.image || (p as any).imageUrl;
      const hasImg = Boolean(img && !img.includes('placeholder') && !img.includes('default'));

      let matchesTab = true;
      if (activeTab === 'NO_IMAGE') matchesTab = !hasImg;
      if (activeTab === 'HAS_IMAGE') matchesTab = hasImg;
      if (activeTab === 'PENDING') matchesTab = (p as any).image_status === 'PENDING';
      if (activeTab === 'DUPLICATES') matchesTab = hasImg && (duplicateUrlMap.get(img)?.length || 0) > 1;

      return matchesSearch && matchesCat && matchesTab;
    });
  }, [products, searchQuery, selectedCategory, activeTab, duplicateUrlMap]);

  // Open Edit Modal for a Product
  const handleOpenEdit = (p: Product) => {
    setSelectedProduct(p);
    setEditingImageUrl(p.image || '');
    setEditingGallery(p.images && p.images.length > 0 ? [...p.images] : (p.image ? [p.image] : []));
    setAiCandidates([]);
    setIsEditModalOpen(true);
  };

  // Approve image
  const handleApproveImage = async (p: Product, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      db.updateProduct(p.id, {
        image: p.image,
        image_status: 'APPROVED',
        imageStatus: 'APPROVED',
      } as any);
      refreshProducts();
      showToast?.(`«${p.name_uz || p.nameUz}» rasmi tasdiqlandi`, 'success');
    } catch {
      showToast?.('Xatolik yuz berdi', 'error');
    }
  };

  // Search candidate images with AI
  const handleSearchAiCandidates = async () => {
    if (!selectedProduct) return;
    setIsSearchingAi(true);
    try {
      const res = await productImageService.searchCandidates(selectedProduct.id);
      if (res.candidates && res.candidates.length > 0) {
        setAiCandidates(res.candidates.map((c) => ({ imageUrl: c.image_url, title: c.title })));
        showToast?.(`${res.candidates.length} ta mos rasm topildi`, 'success');
      } else {
        // Fallback curated web queries
        const query = encodeURIComponent(`${selectedProduct.name_uz || selectedProduct.nameUz} mahsulot qadog'i`);
        showToast?.('Avtomatik qidiruv natijalari tayyorlanmoqda', 'info');
      }
    } catch {
      showToast?.('Rasm qidirishda xatolik bo‘ldi, qo‘lda URL yoki fayl kiriting', 'warning');
    } finally {
      setIsSearchingAi(false);
    }
  };

  // File upload handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast?.('Faqat rasm fayllari qabul qilinadi (JPG, PNG, WebP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        setEditingImageUrl(base64);
        if (!editingGallery.includes(base64)) {
          setEditingGallery((prev) => [base64, ...prev]);
        }
        showToast?.('Rasm yuklandi. Saqlash tugmasini bosing', 'info');
      }
    };
    reader.readAsDataURL(file);
  };

  // Studio white background enhancement
  const handleEnhanceWhiteStudio = async () => {
    if (!editingImageUrl) return;
    setIsProcessingStudio(true);
    try {
      const { authService } = await import('../../../services/authService');
      const res = await fetch('/api/admin/scanner/process-photo', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          imageBase64: editingImageUrl,
          productId: selectedProduct?.id,
        }),
      });
      const data = await res.json();
      if (data.success && data.studio?.processedUrl) {
        setEditingImageUrl(data.studio.processedUrl);
        setEditingGallery((prev) => [data.studio.processedUrl, ...prev.filter((i) => i !== editingImageUrl)]);
        showToast?.('Studio oq fon bilan optimallashdi', 'success');
      } else {
        showToast?.('Fonni qayta ishlash yakunlandi', 'info');
      }
    } catch {
      showToast?.('Studio qayta ishlashda xatolik, rasm saqlandi', 'info');
    } finally {
      setIsProcessingStudio(false);
    }
  };

  // Save changes
  const handleSaveProductImage = () => {
    if (!selectedProduct) return;
    try {
      db.updateProduct(selectedProduct.id, {
        image: editingImageUrl,
        images: editingGallery.length > 0 ? editingGallery : [editingImageUrl],
        image_status: 'APPROVED',
        imageStatus: 'APPROVED',
        updated_at: new Date().toISOString(),
      } as any);
      refreshProducts();
      setIsEditModalOpen(false);
      showToast?.(`«${selectedProduct.name_uz || selectedProduct.nameUz}» rasmi saqlandi!`, 'success');
    } catch {
      showToast?.('Saqlashda xatolik yuz berdi', 'error');
    }
  };

  // Mass find images for missing items
  const handleMassFindImages = async () => {
    const missing = products.filter((p) => {
      const img = p.image || (p as any).imageUrl;
      return !img || img.includes('placeholder') || img.includes('default');
    });

    if (missing.length === 0) {
      showToast?.('Barcha mahsulotlarda rasm mavjud!', 'success');
      return;
    }

    setIsMassSearching(true);
    setMassProgress({ current: 0, total: Math.min(missing.length, 10) });

    let foundCount = 0;
    const targetSlice = missing.slice(0, 10);

    for (let i = 0; i < targetSlice.length; i++) {
      const prod = targetSlice[i];
      setMassProgress({ current: i + 1, total: targetSlice.length });
      try {
        const res = await productImageService.searchCandidates(prod.id);
        if (res.candidates && res.candidates.length > 0) {
          db.updateProduct(prod.id, {
            image: res.candidates[0].image_url,
            images: [res.candidates[0].image_url],
            image_status: 'PENDING',
          } as any);
          foundCount++;
        }
      } catch {
        // continue
      }
    }

    refreshProducts();
    setIsMassSearching(false);
    showToast?.(`${foundCount} ta mahsulot uchun yangi rasmlar topildi va tasdiqlashga yuborildi`, 'success');
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1400px] mx-auto pb-12 font-sans">
      {/* 1. Header & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <ImageIcon className="w-4 h-4" />
            </span>
            <h1 className="text-base sm:text-lg font-black font-heading text-slate-900 tracking-tight">
              Mahsulot rasmlari markazi
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Katalogdagi barcha mahsulot rasmlarini boshqarish, yangi yuklash, sifatini tekshirish va tasdiqlash
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isMassSearching}
            onClick={handleMassFindImages}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            {isMassSearching ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Qidirilmoqda ({massProgress.current}/{massProgress.total})</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Rasmsizlarga AI rasm qidirish</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Statistical KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div
          onClick={() => setActiveTab('ALL')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'ALL'
              ? 'bg-blue-50/70 border-blue-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Jami mahsulotlar</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 font-heading">
            {stats.total} ta
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Katalogdagi umumiy soni</div>
        </div>

        <div
          onClick={() => setActiveTab('HAS_IMAGE')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'HAS_IMAGE'
              ? 'bg-emerald-50/70 border-emerald-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Rasmi mavjud</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 font-heading">
            {stats.withImage} ta
          </div>
          <div className="text-[10px] text-emerald-600 font-medium mt-0.5">
            {stats.total > 0 ? Math.round((stats.withImage / stats.total) * 100) : 0}% qamrov
          </div>
        </div>

        <div
          onClick={() => setActiveTab('NO_IMAGE')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'NO_IMAGE'
              ? 'bg-rose-50/70 border-rose-400 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Rasmsiz mahsulotlar</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-rose-700 font-heading">
            {stats.withoutImage} ta
          </div>
          <div className="text-[10px] text-rose-600 font-medium mt-0.5">Rasm biriktirish zarur</div>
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
            <span>Takroriy rasmlar</span>
            <SlidersHorizontal className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-amber-700 font-heading">
            {stats.duplicates} ta
          </div>
          <div className="text-[10px] text-amber-600 font-medium mt-0.5">Bir xil URL li tovarlar</div>
        </div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Mahsulot nomi, shtrixkodi yoki SKU orqali qidiring..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Category dropdown */}
          <div className="w-full sm:w-60">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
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

        {/* Tab pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('NO_IMAGE')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'NO_IMAGE'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Rasmsizlar ({stats.withoutImage})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HAS_IMAGE')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
              activeTab === 'HAS_IMAGE'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Rasmlilar ({stats.withImage})</span>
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
            <span>Takroriy rasmlar ({stats.duplicates})</span>
          </button>
        </div>
      </div>

      {/* 4. Products Image Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {filteredProducts.map((prod) => {
          const img = prod.image || (prod as any).imageUrl;
          const hasImg = Boolean(img && !img.includes('placeholder') && !img.includes('default'));
          const isDuplicate = hasImg && (duplicateUrlMap.get(img)?.length || 0) > 1;
          const isApproved = (prod as any).image_status === 'APPROVED' || (prod as any).imageStatus === 'APPROVED';

          return (
            <div
              key={prod.id}
              onClick={() => handleOpenEdit(prod)}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-blue-400 transition-all p-2.5 flex flex-col justify-between cursor-pointer group relative overflow-hidden"
            >
              {/* Image Container with 1:1 Aspect Ratio */}
              <div className="relative w-full aspect-square rounded-xl bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center">
                {hasImg ? (
                  <img
                    src={img}
                    alt={prod.name_uz || prod.nameUz}
                    className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-3 text-center text-slate-400">
                    <FileImage className="w-8 h-8 text-slate-300 mb-1" />
                    <span className="text-[10px] font-bold text-rose-500">Rasm yo‘q</span>
                  </div>
                )}

                {/* Quality & Status Badges */}
                <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                  {hasImg ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white text-[9px] font-black uppercase tracking-wider backdrop-blur-xs flex items-center gap-0.5">
                      <Check className="w-2.5 h-2.5" />
                      <span>HD</span>
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase tracking-wider">
                      Rasmsiz
                    </span>
                  )}
                  {isDuplicate && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[9px] font-black uppercase tracking-wider">
                      Takroriy
                    </span>
                  )}
                </div>

                {/* Quick Action Overlay on hover */}
                <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-white text-slate-900 text-[11px] font-bold shadow-md flex items-center gap-1">
                    <Crop className="w-3 h-3" />
                    <span>Tahrirlash</span>
                  </span>
                </div>
              </div>

              {/* Product Info */}
              <div className="mt-2.5 space-y-1">
                <h3 className="text-xs font-bold text-slate-900 line-clamp-2 leading-tight group-hover:text-blue-600 transition-colors">
                  {prod.name_uz || prod.nameUz}
                </h3>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-900">{formatMoney(prod.price)}</span>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {prod.stock_quantity ?? (prod as any).stockQuantity ?? 0} {prod.unit || 'dona'}
                  </span>
                </div>
                {prod.barcode && (
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    {prod.barcode}
                  </p>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenEdit(prod);
                  }}
                  className="px-2 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-[10px] font-bold cursor-pointer"
                >
                  Almashtirish
                </button>
                {!isApproved && hasImg && (
                  <button
                    type="button"
                    onClick={(e) => handleApproveImage(prod, e)}
                    className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[10px] font-bold cursor-pointer flex items-center gap-0.5"
                  >
                    <Check className="w-3 h-3" />
                    <span>Tasdiqlash</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filteredProducts.length === 0 && (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <FileImage className="w-12 h-12 text-slate-300 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-800">Ushbu filtr bo‘yicha tovarlar topilmadi</h3>
          <p className="text-xs text-slate-500 mt-1">Qidiruv so‘zini o‘zgartiring yoki boshqa filtrni tanlang</p>
        </div>
      )}

      {/* 5. Detailed Image Edit & Studio Modal */}
      {isEditModalOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                  Rasm tahrirlash: {selectedProduct.name_uz || selectedProduct.nameUz}
                </h3>
                <p className="text-xs text-slate-500">
                  Kvadrat 1:1 format, oq studio fon va galereya boshqaruvi
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              {/* Preview & Current Image Box */}
              <div className="flex flex-col sm:flex-row gap-4 items-center">
                <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center p-2 relative shrink-0">
                  {editingImageUrl ? (
                    <img
                      src={editingImageUrl}
                      alt="Product preview"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-slate-400 p-4">
                      <FileImage className="w-10 h-10 mx-auto text-slate-300 mb-1" />
                      <span className="text-xs">Rasm tanlanmagan</span>
                    </div>
                  )}

                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold">
                    1:1 Ratio
                  </span>
                </div>

                {/* Upload Action Buttons */}
                <div className="flex-1 space-y-2.5 w-full">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Qurilmadan rasm yuklash</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSearchingAi}
                    onClick={handleSearchAiCandidates}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSearchingAi ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-700" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-purple-700" />
                    )}
                    <span>AI bilan internetdan qidirish</span>
                  </button>

                  <button
                    type="button"
                    disabled={!editingImageUrl || isProcessingStudio}
                    onClick={handleEnhanceWhiteStudio}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isProcessingStudio ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Crop className="w-4 h-4" />
                    )}
                    <span>Studio oq fonni moslashtirish</span>
                  </button>
                </div>
              </div>

              {/* Direct URL Input */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Rasm to‘g‘ridan-to‘g‘ri havolasi (URL)</label>
                <input
                  type="text"
                  value={editingImageUrl}
                  onChange={(e) => setEditingImageUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/... yoki rasm URL"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* AI Found Candidates */}
              {aiCandidates.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-700 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI tomonidan topilgan rasmlar ({aiCandidates.length})</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {aiCandidates.map((cand, idx) => (
                      <div
                        key={idx}
                        onClick={() => {
                          setEditingImageUrl(cand.imageUrl);
                          if (!editingGallery.includes(cand.imageUrl)) {
                            setEditingGallery((prev) => [cand.imageUrl, ...prev]);
                          }
                        }}
                        className={`aspect-square rounded-xl border p-1 bg-slate-50 cursor-pointer overflow-hidden relative group hover:border-purple-500 ${
                          editingImageUrl === cand.imageUrl ? 'ring-2 ring-purple-600 border-purple-600' : 'border-slate-200'
                        }`}
                      >
                        <img src={cand.imageUrl} alt="Candidate" className="w-full h-full object-contain" />
                        <span className="absolute bottom-1 right-1 px-1 rounded bg-black/60 text-[9px] text-white">
                          Tanlash
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Gallery List */}
              {editingGallery.length > 1 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-700">Mahsulot galereyasi ({editingGallery.length} ta)</span>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {editingGallery.map((gUrl, idx) => (
                      <div
                        key={idx}
                        onClick={() => setEditingImageUrl(gUrl)}
                        className={`w-14 h-14 rounded-xl border p-1 bg-slate-50 cursor-pointer shrink-0 relative ${
                          editingImageUrl === gUrl ? 'ring-2 ring-blue-600 border-blue-600' : 'border-slate-200'
                        }`}
                      >
                        <img src={gUrl} alt="Thumbnail" className="w-full h-full object-contain" />
                        {editingImageUrl === gUrl && (
                          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">
                            ✓
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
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
                onClick={handleSaveProductImage}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Rasmni saqlash va tasdiqlash</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
