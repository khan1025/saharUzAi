import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Upload,
  Globe,
  Trash2,
  Tag,
  Barcode,
  Sparkles,
  ShieldCheck,
  Image as ImageIcon,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Maximize2,
  CheckSquare,
} from 'lucide-react';
import { Product, ProductImage, ProductImageSuggestion } from '../../types';
import { productImageService } from '../../services/productImageService';

interface ProductImageConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  onProductUpdated?: (updatedProduct: Product) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const ProductImageConfirmationModal: React.FC<ProductImageConfirmationModalProps> = ({
  isOpen,
  onClose,
  product,
  onProductUpdated,
  showToast,
}) => {
  const [candidates, setCandidates] = useState<ProductImage[]>([]);
  const [suggestions, setSuggestions] = useState<ProductImageSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [customQuery, setCustomQuery] = useState('');
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [expandedDetailsId, setExpandedDetailsId] = useState<string | null>(null);
  const [previewZoomUrl, setPreviewZoomUrl] = useState<string | null>(null);

  // Confirmation dialog state ("Qo'yaymi yoki yo'qmi?") (Requirements 6, 7 & 9)
  const [pendingApprovalItem, setPendingApprovalItem] = useState<{
    suggestionId?: string;
    imageId?: string;
    imageUrl: string;
    title: string;
    sourceDomain: string;
    score: number;
    width: number;
    height: number;
  } | null>(null);
  const [isApproving, setIsApproving] = useState(false);

  useEffect(() => {
    if (isOpen && product) {
      setCustomQuery(product.name_uz || product.nameUz || (product as any).name || '');
      setPendingApprovalItem(null);
      loadCandidatesAndSuggestions();
    }
  }, [isOpen, product?.id]);

  const playNotificationSound = () => {
    try {
      const audio = new Audio('/assets/sounds/sahar-new-order.mp3');
      audio.volume = 0.6;
      audio.play().catch(() => {});
    } catch {
      // Audio autoplay policy fallback
    }
  };

  const loadCandidatesAndSuggestions = async () => {
    if (!product) return;
    setLoading(true);
    try {
      const res = await productImageService.getCandidates(product.id);
      if (res.success) {
        setCandidates(res.candidates || []);
        if (res.suggestions) {
          setSuggestions(res.suggestions);
        }
        // Auto-select primary or top candidate
        const primary = res.candidates?.find((c) => c.is_primary);
        if (primary) {
          setSelectedImageId(primary.id);
        } else if (res.candidates && res.candidates.length > 0) {
          setSelectedImageId(res.candidates[0].id);
        }
      }
    } catch (err: any) {
      console.warn('Could not load candidates:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchImages = async (force: boolean = true) => {
    if (!product) return;
    setSearching(true);
    try {
      const res = await productImageService.searchCandidates(product.id, customQuery.trim(), force);
      if (res.success) {
        if (res.suggestions && res.suggestions.length > 0) {
          setSuggestions(res.suggestions);
        }
        if (res.candidates) {
          setCandidates(res.candidates);
        }

        if (res.hasHighConfidenceMatch) {
          playNotificationSound();
          showToast(`🔔 AI mos rasm topdi (${res.topConfidence}%). Admin tasdig‘i kutilmoqda.`, 'success');
        } else if (res.suggestions && res.suggestions.length > 0) {
          showToast('⚠️ Yuqori aniqlikdagi mos rasm topilmadi (Minimal 85% talab qilinadi).', 'warning');
        } else {
          showToast('Internetdan mos rasm topilmadi. Mahsulot saqlangan.', 'info');
        }

        if (onProductUpdated && res.product) {
          onProductUpdated(res.product);
        }
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'warning');
    } finally {
      setSearching(false);
    }
  };

  // Open "Qo'yaymi?" confirmation dialog
  const initiateApproval = (item: {
    suggestionId?: string;
    imageId?: string;
    imageUrl: string;
    title: string;
    sourceDomain: string;
    score: number;
    width: number;
    height: number;
  }) => {
    setPendingApprovalItem(item);
  };

  // Admin confirms [ HA, QO‘YISH ] or [ ALMASHTIRISH ]
  const handleConfirmApproval = async () => {
    if (!product || !pendingApprovalItem) return;
    setIsApproving(true);
    try {
      const fallbackCandidates = candidates.map((c) => ({
        imageUrl: c.image_url || (c as any).imageUrl,
        title: c.title,
      }));

      const res = await productImageService.approveImage(product.id, {
        suggestionId: pendingApprovalItem.suggestionId,
        imageId: pendingApprovalItem.imageId,
        imageUrl: pendingApprovalItem.imageUrl,
        candidates: fallbackCandidates,
        overwriteExisting: true,
      });

      if (res.success) {
        showToast('✅ Rasm muvaffaqiyatli yuklandi, WebP optimallashtirildi va mahsulotga biriktirildi!', 'success');
        if (onProductUpdated && res.product) {
          onProductUpdated(res.product);
        }
        setPendingApprovalItem(null);
        await loadCandidatesAndSuggestions();
      }
    } catch (err: any) {
      showToast('Rasmni biriktirishda xatolik: ' + err.message, 'warning');
    } finally {
      setIsApproving(false);
    }
  };

  // Admin clicks [ YO‘Q ] / [ RAD ETISH ]
  const handleRejectCandidate = async (target: { imageId?: string; suggestionId?: string }) => {
    if (!product) return;
    try {
      const res = await productImageService.rejectImage(product.id, target);
      if (res.success) {
        showToast('Rasm rad etildi va mahsulotga qo‘yilmadi', 'info');
        if (onProductUpdated && res.product) {
          onProductUpdated(res.product);
        }
        if (pendingApprovalItem?.suggestionId === target.suggestionId || pendingApprovalItem?.imageId === target.imageId) {
          setPendingApprovalItem(null);
        }
        loadCandidatesAndSuggestions();
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'warning');
    }
  };

  // Admin manual upload handler
  const handleManualFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !product) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Faqat JPEG, PNG yoki WebP formatdagi rasmlar qabul qilinadi', 'warning');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showToast('Rasm hajmi 10 MB dan oshmasligi kerak', 'warning');
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = reader.result as string;
        const res = await productImageService.uploadManualImage(product.id, base64, file.name);
        if (res.success) {
          showToast('✅ Rasm muvaffaqiyatli yuklandi va tasdiqlandi!', 'success');
          if (onProductUpdated && res.product) {
            onProductUpdated(res.product);
          }
          loadCandidatesAndSuggestions();
        }
      } catch (err: any) {
        showToast('Yuklashda xatolik: ' + err.message, 'warning');
      } finally {
        setIsUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen || !product) return null;

  const productName = product.name_uz || product.nameUz || (product as any).name || 'Nomsiz mahsulot';
  const hasExistingImage = Boolean(product.image && !product.image.includes('placeholder') && !product.image.includes('default'));
  const currentVerificationStatus = product.image_verification_status || 'PENDING';

  // Merge suggestions and candidates for comprehensive display (Requirement 8)
  const displayItems = suggestions.length > 0
    ? suggestions
    : candidates.map((c) => ({
        id: c.id,
        productId: c.product_id,
        searchQuery: customQuery,
        imageUrl: c.image_url,
        originalImageUrl: c.source_url || c.image_url,
        sourceUrl: c.source_url,
        sourceDomain: c.source_domain,
        width: c.width || 1000,
        height: c.height || 1000,
        fileSize: c.file_size || 0,
        relevanceScore: c.confidence_score,
        brandScore: c.score_breakdown?.brand_score ?? (c.score_breakdown?.brand_match ? 95 : 20),
        productScore: c.score_breakdown?.product_score ?? (c.score_breakdown?.name_match ? 90 : 30),
        volumeScore: c.score_breakdown?.volume_score ?? (c.score_breakdown?.volume_match ? 95 : 30),
        packagingScore: c.score_breakdown?.packaging_score ?? 80,
        qualityScore: c.score_breakdown?.quality_score ?? 85,
        status: (c.verification_status === 'REJECTED' ? 'REJECTED' : 'PENDING') as any,
        createdAt: c.created_at,
        title: c.title,
        licenseInfo: c.license_info,
        scoreBreakdown: c.score_breakdown,
      }));

  const hasHighMatch = displayItems.some((it) => it.relevanceScore >= 85);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl border border-stone-200 flex flex-col max-h-[94vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-lg text-stone-900 leading-tight">
                AI Mahsulot Rasmlari Qidiruvi & Admin Tasdig‘i
              </h3>
              <p className="text-xs text-stone-500 font-medium">
                Professional internet qidiruvi, AI vision tekshiruv va admin roziligi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Product Identity Banner */}
        <div className="px-6 py-4 bg-emerald-50/60 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl border border-stone-200 bg-white overflow-hidden shrink-0 shadow-2xs relative group">
              <img
                src={product.image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=200'}
                alt={productName}
                className="w-full h-full object-contain"
              />
              {product.image && (
                <button
                  onClick={() => setPreviewZoomUrl(product.image!)}
                  className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <div>
              <div className="font-bold text-stone-900 text-base flex items-center gap-2">
                <span>{productName}</span>
                {product.weight_volume && (
                  <span className="text-xs px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md font-semibold">
                    {product.weight_volume}
                  </span>
                )}
              </div>
              <div className="text-xs text-stone-500 flex flex-wrap items-center gap-3 mt-1 font-mono">
                {product.barcode && (
                  <span className="flex items-center gap-1">
                    <Barcode className="w-3.5 h-3.5 text-stone-400" /> {product.barcode}
                  </span>
                )}
                {product.brand && (
                  <span className="flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5 text-stone-400" /> {product.brand}
                  </span>
                )}
                <span className="text-stone-400">
                  Mavjud holat:{' '}
                  <strong className="text-stone-700">
                    {hasExistingImage ? 'Mavjud rasm bor' : 'Rasmsiz'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {currentVerificationStatus === 'ADMIN_APPROVED' && (
              <span className="px-3 py-1 bg-blue-100 text-blue-800 text-xs font-bold rounded-full flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Admin Tasdiqlagan
              </span>
            )}
            {currentVerificationStatus === 'PENDING' && (
              <span className="px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full flex items-center gap-1 animate-pulse">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Tasdiqlash kutilmoqda
              </span>
            )}
            {currentVerificationStatus === 'MISSING' && (
              <span className="px-3 py-1 bg-stone-200 text-stone-700 text-xs font-bold rounded-full flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5 text-stone-500" /> Rasm topilmadi
              </span>
            )}
          </div>
        </div>

        {/* Search Bar & Actions (Requirement 1 & 4) */}
        <div className="p-4 sm:p-5 border-b border-stone-100 bg-white">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <input
                type="text"
                value={customQuery}
                onChange={(e) => setCustomQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchImages(true)}
                placeholder="Qidiruv so‘rovi (masalan: Coca-Cola Classic 1.5L PET bottle)"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>
            <button
              onClick={() => handleSearchImages(true)}
              disabled={searching}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-xs cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${searching ? 'animate-spin' : ''}`} />
              <span>{searching ? 'Qidirilmoqda...' : '🔎 AI Qidirish'}</span>
            </button>
            <label className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer border border-stone-200 shadow-2xs">
              <Upload className={`w-4 h-4 ${isUploading ? 'animate-bounce' : ''}`} />
              <span>{isUploading ? 'Yuklanmoqda...' : 'Qo‘lda yuklash'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleManualFileUpload}
                disabled={isUploading}
              />
            </label>
          </div>
        </div>

        {/* Low Accuracy Warning (Requirement 2: <85% Threshold) */}
        {!loading && displayItems.length > 0 && !hasHighMatch && (
          <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <strong className="font-bold">Yuqori aniqlikdagi mos rasm topilmadi.</strong> AI minimal 85% moslik talab qiladi. Qidiruv so‘zini aniqlashtiring (masalan brend, hajm yoki qadoq turini kiriting) yoki rasmni qo‘lda yuklang.
            </div>
          </div>
        )}

        {/* Candidate Options (Requirement 8: 3-5 Options) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-stone-50/50">
          {loading || searching ? (
            <div className="flex flex-col items-center justify-center py-20 text-stone-400">
              <RefreshCw className="w-10 h-10 animate-spin text-emerald-600 mb-3" />
              <p className="text-sm font-semibold text-stone-700">AI internetdan eng mos rasmlarni qidirmoqda...</p>
              <p className="text-xs text-stone-400 mt-1">Google Images, rasmiy kataloglar va vision tekshiruv</p>
            </div>
          ) : displayItems.length === 0 ? (
            <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center max-w-md mx-auto shadow-2xs my-6">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h4 className="font-heading font-bold text-stone-900 text-base mb-1">
                Mos rasm topilmadi
              </h4>
              <p className="text-xs text-stone-500 mb-5 leading-relaxed">
                Ushbu mahsulot uchun hozircha yuqori aniqlikdagi rasm topilmadi. Mahsulot bazada to‘liq saqlangan. Qidiruv so‘zini o‘zgartirib qayta qidirishingiz mumkin.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => handleSearchImages(true)}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  ↻ Qayta qidirish
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-xs font-bold text-stone-600 uppercase tracking-wider flex items-center gap-2">
                  <span>AI Topgan Variantlar ({displayItems.length} ta)</span>
                  <span className="text-[11px] font-normal text-stone-400 font-sans">
                    (Minimal moslik talabi: 85%)
                  </span>
                </h4>
                <div className="text-[11px] text-stone-500 flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"></span> 85%+ Mos
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 ml-2"></span> 70-84%
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-500 ml-2"></span> &lt;70%
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayItems.map((item, idx) => {
                  const score = item.relevanceScore;
                  const isHighQuality = score >= 85;
                  const isCurrentProductImage = product.image === item.imageUrl;
                  const isExpanded = expandedDetailsId === item.id;

                  const badgeColor =
                    score >= 85
                      ? 'bg-emerald-600 text-white'
                      : score >= 70
                      ? 'bg-amber-500 text-white'
                      : 'bg-rose-500 text-white';

                  return (
                    <div
                      key={item.id || idx}
                      className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col group overflow-hidden ${
                        isCurrentProductImage
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
                          : isHighQuality
                          ? 'border-stone-200 hover:border-emerald-400 hover:shadow-md'
                          : 'border-stone-200/80 opacity-80 hover:opacity-100'
                      }`}
                    >
                      {/* Image Preview & Zoom (Requirement 3: 800x800 - 1200x1200) */}
                      <div className="relative aspect-square bg-stone-100 overflow-hidden flex items-center justify-center p-3">
                        <img
                          src={item.imageUrl}
                          alt={item.title || productName}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />

                        {/* Moslik Score Badge (Requirement 2) */}
                        <div
                          className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-xs font-black shadow-sm flex items-center gap-1 ${badgeColor}`}
                        >
                          Moslik: {score}%
                        </div>

                        {/* Resolution Badge (Requirement 3) */}
                        <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-black/60 text-white backdrop-blur-xs">
                          {item.width} × {item.height}
                        </div>

                        {/* Current Primary Badge */}
                        {isCurrentProductImage && (
                          <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-sm flex items-center gap-1">
                            <Check className="w-3 h-3 stroke-[3]" /> Asosiy rasm
                          </div>
                        )}

                        {/* Zoom Button */}
                        <button
                          onClick={() => setPreviewZoomUrl(item.imageUrl)}
                          className="absolute bottom-2.5 right-2.5 p-1.5 rounded-md bg-black/50 hover:bg-black/80 text-white transition-colors cursor-pointer"
                          title="Kattalashtirish"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Content Card Body */}
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-xs font-bold text-stone-900 line-clamp-2 leading-snug mb-1.5">
                            {item.title || productName}
                          </div>

                          {/* Source Domain (Requirement 5) */}
                          <div className="flex items-center gap-1.5 text-[11px] text-stone-500 mb-2.5">
                            <Globe className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="font-mono truncate">
                              Manba: <strong className="text-stone-700">{item.sourceDomain}</strong>
                            </span>
                          </div>

                          {/* Score Breakdown Attribute Badges (Requirement 15) */}
                          <div className="flex flex-wrap gap-1 mb-2.5">
                            {item.scoreBreakdown?.brand_match && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/50">
                                ✓ Brend ({item.brandScore}%)
                              </span>
                            )}
                            {item.scoreBreakdown?.name_match && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/50">
                                ✓ Mahsulot ({item.productScore}%)
                              </span>
                            )}
                            {item.scoreBreakdown?.volume_match && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200/50">
                                ✓ Hajm ({item.volumeScore}%)
                              </span>
                            )}
                            {item.scoreBreakdown?.packaging_match && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/50">
                                ✓ Qadoq
                              </span>
                            )}
                          </div>

                          {/* Toggle Details Breakdown */}
                          <button
                            type="button"
                            onClick={() => setExpandedDetailsId(isExpanded ? null : item.id)}
                            className="text-[11px] text-stone-500 hover:text-stone-800 flex items-center gap-1 mb-3 transition-colors cursor-pointer"
                          >
                            <Info className="w-3 h-3 text-stone-400" />
                            <span>{isExpanded ? 'Batafsilni yashirish' : 'AI tahlil tafsilotlari'}</span>
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>

                          {isExpanded && (
                            <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 text-[11px] space-y-1 mb-3 animate-fade-in font-mono">
                              <div className="flex justify-between">
                                <span className="text-stone-500">Brend mosligi:</span>
                                <span className="font-bold text-stone-800">{item.brandScore}%</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-stone-500">Tovar/Ta'm mosligi:</span>
                                <span className="font-bold text-stone-800">{item.productScore}%</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-stone-500">Hajm/Vazn mosligi:</span>
                                <span className="font-bold text-stone-800">{item.volumeScore}%</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-stone-500">Rasm sifati:</span>
                                <span className="font-bold text-stone-800">{item.qualityScore}%</span>
                              </div>
                              {item.scoreBreakdown?.details && item.scoreBreakdown.details.length > 0 && (
                                <div className="pt-1.5 border-t border-stone-200/70 text-[10px] text-stone-600 font-sans">
                                  {item.scoreBreakdown.details.map((d, dIdx) => (
                                    <div key={dIdx} className="leading-tight py-0.5">• {d}</div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Action Buttons: QO‘YISH, RAD ETISH, BOSHQA RASM (Requirement 6) */}
                        <div className="pt-2 border-t border-stone-100 flex items-center gap-2">
                          <button
                            onClick={() =>
                              initiateApproval({
                                suggestionId: item.id,
                                imageId: item.id,
                                imageUrl: item.imageUrl,
                                title: item.title || productName,
                                sourceDomain: item.sourceDomain,
                                score: item.relevanceScore,
                                width: item.width,
                                height: item.height,
                              })
                            }
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer ${
                              isHighQuality
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-stone-800 hover:bg-stone-900 text-white'
                            }`}
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>Qo‘yish</span>
                          </button>

                          <button
                            onClick={() => handleRejectCandidate({ suggestionId: item.id, imageId: item.id })}
                            title="Rad etish"
                            className="p-2 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => handleSearchImages(true)}
                            title="Boshqa rasm qidirish"
                            className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-stone-200 bg-stone-50 flex items-center justify-between">
          <div className="text-xs text-stone-500">
            Mahsulot ID: <span className="font-mono text-stone-700 font-bold">{product.id}</span>
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Yopish
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* EXPLICIT ADMIN CONFIRMATION MODAL ("Qo'yaymi yoki yo'qmi?") (Requirement 6, 7 & 9) */}
      {/* ========================================================================= */}
      {pendingApprovalItem && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-stone-200 p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-heading font-bold text-lg text-stone-900">
                  {hasExistingImage ? 'Mavjud rasmni almashtirishni tasdiqlaysizmi?' : 'Mahsulotga rasmni qo‘yaymi?'}
                </h3>
                <p className="text-xs text-stone-500 font-medium">
                  {hasExistingImage
                    ? 'Mahsulotda mavjud rasm bor. Yangi rasm tasdiqlangandan so‘ng yangilanadi.'
                    : 'AI tomonidan topilgan rasmni mahsulotning asosiy rasmi qilib belgilash'}
                </p>
              </div>
            </div>

            {/* Comparison or Single Preview */}
            <div className="grid grid-cols-2 gap-3 p-3 bg-stone-50 rounded-2xl border border-stone-200">
              {/* Existing Image */}
              <div className="flex flex-col items-center text-center">
                <span className="text-[11px] font-bold text-stone-500 mb-1.5 uppercase tracking-wider">
                  Mavjud Rasm
                </span>
                <div className="w-28 h-28 rounded-xl bg-white border border-stone-200 overflow-hidden flex items-center justify-center p-1.5 shadow-2xs">
                  {product.image ? (
                    <img src={product.image} alt="Eski rasm" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-xs text-stone-400">Rasm yo‘q</span>
                  )}
                </div>
              </div>

              {/* New Candidate Image */}
              <div className="flex flex-col items-center text-center">
                <span className="text-[11px] font-bold text-emerald-700 mb-1.5 uppercase tracking-wider flex items-center gap-1">
                  Yangi Rasm ({pendingApprovalItem.score}%)
                </span>
                <div className="w-28 h-28 rounded-xl bg-white border-2 border-emerald-500 overflow-hidden flex items-center justify-center p-1.5 shadow-md">
                  <img
                    src={pendingApprovalItem.imageUrl}
                    alt="Yangi rasm"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
            </div>

            {/* Metadata Summary */}
            <div className="text-xs text-stone-600 space-y-1 bg-stone-100/60 p-3 rounded-xl font-mono">
              <div>• Mahsulot: <strong className="font-sans text-stone-900">{productName}</strong></div>
              <div>• Moslik ko‘rsatkichi: <strong className="text-emerald-700 font-bold">{pendingApprovalItem.score}%</strong></div>
              <div>• O‘lchami: <strong>{pendingApprovalItem.width} × {pendingApprovalItem.height}</strong></div>
              <div>• Manba: <strong>{pendingApprovalItem.sourceDomain}</strong></div>
            </div>

            {/* Confirmation Buttons (Requirement 6, 7 & 9) */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={handleConfirmApproval}
                disabled={isApproving}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{isApproving ? 'Yuklanmoqda...' : hasExistingImage ? 'ALMASHTIRISH' : 'HA, QO‘YISH'}</span>
              </button>

              <button
                onClick={() => setPendingApprovalItem(null)}
                disabled={isApproving}
                className="py-3 px-4 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                {hasExistingImage ? 'ESKI RASMNI QOLDIRISH' : 'YO‘Q'}
              </button>

              <button
                onClick={() => {
                  setPendingApprovalItem(null);
                  handleSearchImages(true);
                }}
                disabled={isApproving}
                className="py-3 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1"
                title="Boshqa rasm qidirish"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Boshqa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Zoom Preview Modal */}
      {previewZoomUrl && (
        <div
          className="fixed inset-0 z-70 bg-black/90 flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setPreviewZoomUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={previewZoomUrl}
              alt="Zoomed"
              className="max-w-full max-h-[90vh] object-contain rounded-xl"
            />
            <button
              onClick={() => setPreviewZoomUrl(null)}
              className="absolute -top-10 right-0 text-white p-2 hover:bg-white/20 rounded-full"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
