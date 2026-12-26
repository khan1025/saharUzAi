import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Image as ImageIcon,
  Plus,
  Edit,
  Trash2,
  Eye,
  EyeOff,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Smartphone,
  Monitor,
  Calendar,
  Building2,
  Link2,
  Package,
  FolderTree,
  MousePointerClick,
  Upload,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  X,
  ArrowRight,
  Flame,
  Lock,
  Search,
} from 'lucide-react';
import type {
  PromotionalBanner,
  BannerStatus,
  BannerTargetType,
  Branch,
  Product,
  Category,
} from '../../types';
import { authService } from '../../services/authService';
import { db } from '../../services/database';
import {
  BANNER_MAX_IMAGE_BYTES,
  ALLOWED_INTERNAL_BANNER_ROUTES,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  validateBannerTargetUrl,
  validateBannerImageUrl,
  resolveBannerScheduleState,
} from '../../utils/bannerValidation';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { haptic } from '../../utils/haptic';

interface AdminBannerRow extends PromotionalBanner {
  schedule_state?: 'ACTIVE' | 'INACTIVE' | 'SCHEDULED' | 'EXPIRED';
  can_edit?: boolean;
}

interface ViewerPermissions {
  isSuperAdmin: boolean;
  canManageGlobal: boolean;
  canReorder: boolean;
  assignedBranchIds: string[];
  role: string;
}

type ScheduleFilter = 'ALL' | 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

const ALLOWED_UPLOAD_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function notifyMiniAppBannersChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sahar:banners-updated'));
    }
  } catch {}
}

function formatIsoReadable(iso?: string): string {
  if (!iso) return 'Muddatsiz';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString('uz-UZ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getScheduleBadge(state: 'ACTIVE' | 'INACTIVE' | 'SCHEDULED' | 'EXPIRED') {
  switch (state) {
    case 'ACTIVE':
      return {
        label: 'Faol',
        className:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        dot: 'bg-emerald-500',
      };
    case 'SCHEDULED':
      return {
        label: 'Rejalashtirilgan',
        className:
          'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
        dot: 'bg-sky-500',
      };
    case 'EXPIRED':
      return {
        label: 'Muddati tugagan',
        className:
          'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        dot: 'bg-amber-500',
      };
    default:
      return {
        label: 'Nofaol',
        className:
          'bg-stone-500/15 text-stone-700 dark:text-stone-300 border-stone-500/30',
        dot: 'bg-stone-400',
      };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Faylni o‘qib bo‘lmadi'));
    reader.readAsDataURL(file);
  });
}

interface BannerPreviewCardProps {
  title: string;
  subtitle?: string;
  image?: string;
  mobileImage?: string;
  buttonText?: string;
  discountLabel?: string;
  mode: 'mobile' | 'desktop';
}

const BannerPreviewCard: React.FC<BannerPreviewCardProps> = ({
  title,
  subtitle,
  image,
  mobileImage,
  buttonText,
  discountLabel,
  mode,
}) => {
  const previewSrc = mode === 'mobile' && mobileImage ? mobileImage : image;
  const hasImage = Boolean(previewSrc && previewSrc.trim());

  return (
    <div
      className={`mx-auto transition-all duration-200 ${
        mode === 'mobile' ? 'max-w-[360px] w-full' : 'w-full max-w-[680px]'
      }`}
    >
      <div
        className={`relative isolate overflow-hidden rounded-3xl text-white shadow-lg border border-red-500/25 select-none bg-linear-to-r from-stone-900 via-stone-800 to-stone-900 ${
          mode === 'mobile' ? 'aspect-[16/8]' : 'aspect-[16/6]'
        }`}
      >
        {hasImage && (
          <img
            src={previewSrc}
            alt={title || 'Banner preview'}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/45 to-black/15" />

        <div className="relative z-10 h-full p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            {discountLabel ? (
              <span className="inline-flex items-center gap-1 bg-amber-400 text-stone-950 px-2.5 py-0.5 rounded-full text-[10px] font-black shadow-sm">
                <Flame className="w-3 h-3 fill-stone-950" />
                {discountLabel}
              </span>
            ) : (
              <span />
            )}
          </div>

          <div className="max-w-[78%] space-y-1.5">
            <h3 className="text-sm sm:text-lg font-black leading-tight tracking-tight text-white drop-shadow line-clamp-2">
              {title || 'Banner sarlavhasi'}
            </h3>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-white/90 font-medium line-clamp-2 leading-snug">
                {subtitle}
              </p>
            )}
            {buttonText && (
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-red-600 text-[11px] sm:text-xs font-black rounded-xl shadow">
                  <span>{buttonText}</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminBannersTab: React.FC = () => {
  const [banners, setBanners] = useState<AdminBannerRow[]>([]);
  const [permissions, setPermissions] = useState<ViewerPermissions>({
    isSuperAdmin: false,
    canManageGlobal: false,
    canReorder: false,
    assignedBranchIds: [],
    role: 'admin',
  });
  const [branches, setBranches] = useState<Branch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [uploadingField, setUploadingField] = useState<'image' | 'mobile_image' | null>(null);
  const [filter, setFilter] = useState<ScheduleFilter>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Drag-and-drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<AdminBannerRow | null>(null);
  const [previewBanner, setPreviewBanner] = useState<AdminBannerRow | null>(null);
  const [previewMode, setPreviewMode] = useState<'mobile' | 'desktop'>('mobile');
  const [deleteTarget, setDeleteTarget] = useState<AdminBannerRow | null>(null);

  // Form fields
  const [formTitle, setFormTitle] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formMobileImage, setFormMobileImage] = useState('');
  const [formButtonText, setFormButtonText] = useState('Ko‘rish');
  const [formTargetType, setFormTargetType] = useState<BannerTargetType>('NONE');
  const [formTargetId, setFormTargetId] = useState('');
  const [formTargetUrl, setFormTargetUrl] = useState('');
  const [formDiscountLabel, setFormDiscountLabel] = useState('');
  const [formStartLocal, setFormStartLocal] = useState('');
  const [formEndLocal, setFormEndLocal] = useState('');
  const [formStatus, setFormStatus] = useState<BannerStatus>('ACTIVE');
  const [formBranchIds, setFormBranchIds] = useState<string[]>([]);
  const [formPreviewMode, setFormPreviewMode] = useState<'mobile' | 'desktop'>('mobile');
  const [formError, setFormError] = useState<string | null>(null);

  // Product picker search
  const [productSearch, setProductSearch] = useState('');
  const desktopFileRef = useRef<HTMLInputElement>(null);
  const mobileFileRef = useRef<HTMLInputElement>(null);

  const showNotice = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const loadCatalogAndBranches = useCallback(() => {
    setBranches(db.getBranches(false));
    setProducts(db.getProducts());
    setCategories(db.getCategories());
  }, []);

  const fetchBanners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/banners', {
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Bannerlarni yuklab bo‘lmadi (HTTP ${res.status})`);
      }
      setBanners(Array.isArray(data.banners) ? data.banners : []);
      if (data.viewerPermissions) {
        setPermissions(data.viewerPermissions);
      }
    } catch (err: any) {
      showNotice('error', err?.message || 'Bannerlarni yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    loadCatalogAndBranches();
    fetchBanners();
    const handleBranchChanged = () => {
      loadCatalogAndBranches();
      fetchBanners();
    };
    window.addEventListener('sahar:active-branch-changed', handleBranchChanged);
    return () => {
      window.removeEventListener('sahar:active-branch-changed', handleBranchChanged);
    };
  }, [loadCatalogAndBranches, fetchBanners]);

  const branchNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of branches) {
      map.set(b.id, b.name || b.code || b.id);
    }
    return map;
  }, [branches]);

  const selectableBranches = useMemo(() => {
    if (permissions.isSuperAdmin) return branches;
    return branches.filter((b) => permissions.assignedBranchIds.includes(b.id));
  }, [branches, permissions]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim();
    if (!q) return products.slice(0, 30);
    return products.filter((p) => matchesProductSearch(p, q)).slice(0, 30);
  }, [products, productSearch]);

  const stats = useMemo(() => {
    const nowMs = Date.now();
    let active = 0;
    let scheduled = 0;
    let expired = 0;
    let inactive = 0;
    for (const b of banners) {
      const state = resolveBannerScheduleState(b, nowMs);
      if (state === 'ACTIVE') active++;
      else if (state === 'SCHEDULED') scheduled++;
      else if (state === 'EXPIRED') expired++;
      else inactive++;
    }
    return { total: banners.length, active, scheduled, expired, inactive };
  }, [banners]);

  const filteredBanners = useMemo(() => {
    if (filter === 'ALL') return banners;
    const nowMs = Date.now();
    return banners.filter((b) => resolveBannerScheduleState(b, nowMs) === filter);
  }, [banners, filter]);

  const openCreateModal = () => {
    setEditingBanner(null);
    setFormTitle('');
    setFormSubtitle('');
    setFormImage('');
    setFormMobileImage('');
    setFormButtonText('Ko‘rish');
    setFormTargetType('NONE');
    setFormTargetId('');
    setFormTargetUrl('');
    setFormDiscountLabel('');
    setFormStartLocal('');
    setFormEndLocal('');
    setFormStatus('ACTIVE');
    // For branch admins, default to their first assigned branch (global is SUPER_ADMIN only)
    setFormBranchIds(
      permissions.isSuperAdmin ? [] : permissions.assignedBranchIds.slice(0, 1)
    );
    setFormPreviewMode('mobile');
    setFormError(null);
    setProductSearch('');
    setIsFormOpen(true);
  };

  const openEditModal = (banner: AdminBannerRow) => {
    setEditingBanner(banner);
    setFormTitle(banner.title || '');
    setFormSubtitle(banner.subtitle || '');
    setFormImage(banner.image || '');
    setFormMobileImage(banner.mobile_image || '');
    setFormButtonText(banner.button_text || '');
    setFormTargetType(banner.target_type || 'NONE');
    setFormTargetId(banner.target_id || '');
    setFormTargetUrl(banner.target_url || '');
    setFormDiscountLabel(banner.discount_label || '');
    setFormStartLocal(isoToLocalDateTimeInput(banner.start_at));
    setFormEndLocal(isoToLocalDateTimeInput(banner.end_at));
    setFormStatus(banner.status || 'INACTIVE');
    setFormBranchIds(Array.isArray(banner.branch_ids) ? [...banner.branch_ids] : []);
    setFormPreviewMode('mobile');
    setFormError(null);
    setProductSearch('');
    setIsFormOpen(true);
  };

  const handleImageFileSelect = async (
    file: File | undefined,
    field: 'image' | 'mobile_image'
  ) => {
    if (!file) return;
    setFormError(null);

    const lowerName = file.name.toLowerCase();
    const mime = (file.type || '').toLowerCase();
    if (lowerName.endsWith('.svg') || mime.includes('svg') || mime.includes('xml')) {
      setFormError('SVG formatidagi rasmlar xavfsizlik sababli qabul qilinmaydi. JPEG, PNG yoki WebP yuklang.');
      return;
    }
    if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
      setFormError('Faqat JPEG, PNG va WebP formatidagi rasmlar qabul qilinadi.');
      return;
    }
    if (file.size > BANNER_MAX_IMAGE_BYTES) {
      setFormError('Rasm hajmi 5 MB dan oshmasligi kerak.');
      return;
    }

    setUploadingField(field);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await fetch('/api/admin/banners/upload-image', {
        method: 'POST',
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: mime }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.url) {
        throw new Error(data?.error || 'Rasmni yuklab bo‘lmadi');
      }
      if (field === 'image') setFormImage(data.url);
      else setFormMobileImage(data.url);
      haptic.notification('success');
      showNotice('success', `Rasm yuklandi (${String(data.format || '').toUpperCase()}, ${Math.round((data.sizeBytes || 0) / 1024)} KB)`);
    } catch (err: any) {
      setFormError(err?.message || 'Rasm yuklashda xatolik');
    } finally {
      setUploadingField(null);
      if (field === 'image' && desktopFileRef.current) desktopFileRef.current.value = '';
      if (field === 'mobile_image' && mobileFileRef.current) mobileFileRef.current.value = '';
    }
  };

  const toggleFormBranch = (branchId: string) => {
    setFormBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formTitle.trim() || formTitle.trim().length < 2) {
      setFormError('Banner sarlavhasini kiriting (kamida 2 belgi).');
      return;
    }
    const imgCheck = validateBannerImageUrl(formImage, { required: true, label: 'Asosiy rasm' });
    if (imgCheck.ok === false) {
      setFormError(imgCheck.error);
      return;
    }
    const mobCheck = validateBannerImageUrl(formMobileImage, { required: false, label: 'Mobil rasm' });
    if (mobCheck.ok === false) {
      setFormError(mobCheck.error);
      return;
    }
    if ((formTargetType === 'PRODUCT' || formTargetType === 'CATEGORY') && !formTargetId.trim()) {
      setFormError(
        formTargetType === 'PRODUCT' ? 'Mahsulotni tanlang.' : 'Kategoriyani tanlang.'
      );
      return;
    }
    if (formTargetType === 'URL') {
      const urlCheck = validateBannerTargetUrl(formTargetUrl);
      if (urlCheck.ok === false) {
        setFormError(urlCheck.error);
        return;
      }
    }

    const startIso = localDateTimeInputToIso(formStartLocal);
    const endIso = localDateTimeInputToIso(formEndLocal);
    if (formStartLocal && !startIso) {
      setFormError('Boshlanish sanasi noto‘g‘ri.');
      return;
    }
    if (formEndLocal && !endIso) {
      setFormError('Tugash sanasi noto‘g‘ri.');
      return;
    }
    if (startIso && endIso && Date.parse(endIso) <= Date.parse(startIso)) {
      setFormError('Tugash sanasi boshlanish sanasidan keyin bo‘lishi kerak.');
      return;
    }
    if (!permissions.isSuperAdmin && formBranchIds.length === 0) {
      setFormError('Kamida bitta filialni tanlang (barcha filiallar uchun global banner faqat SUPER_ADMIN).');
      return;
    }

    const payload = {
      title: formTitle.trim(),
      subtitle: formSubtitle.trim() || undefined,
      image: imgCheck.value,
      mobile_image: mobCheck.value || undefined,
      button_text: formButtonText.trim() || undefined,
      target_type: formTargetType,
      target_id:
        formTargetType === 'PRODUCT' || formTargetType === 'CATEGORY'
          ? formTargetId.trim()
          : undefined,
      target_url: formTargetType === 'URL' ? formTargetUrl.trim() : undefined,
      discount_label: formDiscountLabel.trim() || undefined,
      start_at: startIso ?? '',
      end_at: endIso ?? '',
      status: formStatus,
      branch_ids: formBranchIds,
      display_order: editingBanner ? editingBanner.display_order : banners.length,
    };

    setSaving(true);
    try {
      const url = editingBanner
        ? `/api/admin/banners/${encodeURIComponent(editingBanner.id)}`
        : '/api/admin/banners';
      const method = editingBanner ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Saqlashda xatolik yuz berdi');
      }
      haptic.notification('success');
      showNotice(
        'success',
        editingBanner ? 'Banner muvaffaqiyatli yangilandi' : 'Yangi banner yaratildi'
      );
      setIsFormOpen(false);
      await fetchBanners();
      notifyMiniAppBannersChanged();
    } catch (err: any) {
      setFormError(err?.message || 'Bannerni saqlab bo‘lmadi');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (banner: AdminBannerRow) => {
    const nextStatus: BannerStatus = banner.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      const res = await fetch(`/api/admin/banners/${encodeURIComponent(banner.id)}/status`, {
        method: 'PATCH',
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Holatni o‘zgartirib bo‘lmadi');
      }
      haptic.impact('light');
      showNotice(
        'success',
        nextStatus === 'ACTIVE' ? 'Banner faollashtirildi' : 'Banner o‘chirib qo‘yildi'
      );
      await fetchBanners();
      notifyMiniAppBannersChanged();
    } catch (err: any) {
      showNotice('error', err?.message || 'Holatni yangilashda xatolik');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/admin/banners/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Bannerni o‘chirib bo‘lmadi');
      }
      haptic.notification('warning');
      showNotice('success', 'Banner o‘chirildi');
      setDeleteTarget(null);
      await fetchBanners();
      notifyMiniAppBannersChanged();
    } catch (err: any) {
      showNotice('error', err?.message || 'O‘chirishda xatolik');
    }
  };

  const persistReorder = async (nextList: AdminBannerRow[]) => {
    const previous = banners;
    setBanners(nextList.map((b, idx) => ({ ...b, display_order: idx })));
    setReordering(true);
    try {
      const res = await fetch('/api/admin/banners/reorder', {
        method: 'POST',
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ orderedIds: nextList.map((b) => b.id) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Tartibni saqlab bo‘lmadi');
      }
      haptic.selection();
      showNotice('success', 'Bannerlar tartibi saqlandi');
      await fetchBanners();
      notifyMiniAppBannersChanged();
    } catch (err: any) {
      setBanners(previous);
      showNotice('error', err?.message || 'Tartiblashda xatolik');
    } finally {
      setReordering(false);
    }
  };

  const handleDrop = (targetId: string) => {
    setDragOverId(null);
    if (!permissions.canReorder || !draggedId || draggedId === targetId) {
      setDraggedId(null);
      return;
    }
    const fromIdx = banners.findIndex((b) => b.id === draggedId);
    const toIdx = banners.findIndex((b) => b.id === targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      return;
    }
    const updated = [...banners];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    setDraggedId(null);
    persistReorder(updated);
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    if (!permissions.canReorder) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const updated = [...banners];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIdx, 0, moved);
    persistReorder(updated);
  };

  const canReorderActiveView = permissions.canReorder && filter === 'ALL';

  const startPreviewIso = localDateTimeInputToIso(formStartLocal);
  const endPreviewIso = localDateTimeInputToIso(formEndLocal);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white leading-tight">
                Bannerlar va reklamalar
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Mini App bosh sahifa slider bannerlari (Promotions tizimidan mustaqil)
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchBanners}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Yangi banner
          </button>
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-bold border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Role Scope Notice */}
      {!permissions.isSuperAdmin && (
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Siz filial admini rejimidasiz. Faqat o‘zingizga biriktirilgan filiallar bannerlarini
            tahrirlashingiz mumkin. Barcha filiallar uchun global bannerlar va umumiy tartiblash
            faqat <strong>SUPER_ADMIN</strong> tomonidan boshqariladi.
          </p>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'ALL', label: `Barchasi (${stats.total})` },
            { id: 'ACTIVE', label: `Faol (${stats.active})` },
            { id: 'SCHEDULED', label: `Rejalashtirilgan (${stats.scheduled})` },
            { id: 'EXPIRED', label: `Muddati tugagan (${stats.expired})` },
            { id: 'INACTIVE', label: `Nofaol (${stats.inactive})` },
          ] as Array<{ id: ScheduleFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              filter === tab.id
                ? 'bg-red-600 text-white border-red-600 shadow-xs'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-red-400'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {permissions.canReorder && filter !== 'ALL' && (
          <span className="text-[11px] text-stone-500 dark:text-stone-400 ml-auto">
            Tartiblash uchun “Barchasi” bo‘limiga o‘ting
          </span>
        )}
      </div>

      {/* Banner List */}
      {loading ? (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-10 text-center text-sm text-stone-500">
          Bannerlar yuklanmoqda...
        </div>
      ) : filteredBanners.length === 0 ? (
        <div className="bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-400 flex items-center justify-center mx-auto">
            <ImageIcon className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-black text-stone-800 dark:text-white">
              Bannerlar topilmadi
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Faol banner bo‘lmaganda Mini App bosh sahifasida slider avtomatik yashiriladi.
            </p>
          </div>
          {filter === 'ALL' && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Birinchi bannerni qo‘shish
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBanners.map((banner) => {
            const fullIndex = banners.findIndex((b) => b.id === banner.id);
            const scheduleState = resolveBannerScheduleState(banner);
            const badge = getScheduleBadge(scheduleState);
            const canEdit = banner.can_edit !== false && (permissions.isSuperAdmin || (banner.branch_ids.length > 0 && banner.branch_ids.every((id) => permissions.assignedBranchIds.includes(id))));

            const branchLabel =
              !banner.branch_ids || banner.branch_ids.length === 0
                ? 'Barcha filiallar'
                : banner.branch_ids.map((id) => branchNameMap.get(id) || id).join(', ');

            const targetLabel =
              banner.target_type === 'PRODUCT'
                ? `Mahsulot: ${products.find((p) => p.id === banner.target_id)?.name_uz || banner.target_id || ''}`
                : banner.target_type === 'CATEGORY'
                  ? `Kategoriya: ${categories.find((c) => c.id === banner.target_id)?.name_uz || banner.target_id || ''}`
                  : banner.target_type === 'URL'
                    ? `Havola: ${banner.target_url || ''}`
                    : 'Bosilganda harakat yo‘q';

            return (
              <div
                key={banner.id}
                draggable={canReorderActiveView && !reordering}
                onDragStart={() => {
                  if (!canReorderActiveView) return;
                  setDraggedId(banner.id);
                }}
                onDragOver={(e) => {
                  if (!canReorderActiveView) return;
                  e.preventDefault();
                  if (dragOverId !== banner.id) setDragOverId(banner.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === banner.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(banner.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`bg-white dark:bg-stone-900 border rounded-2xl p-3 sm:p-4 transition shadow-xs ${
                  dragOverId === banner.id
                    ? 'border-red-500 ring-2 ring-red-500/20'
                    : 'border-stone-200 dark:border-stone-800'
                } ${draggedId === banner.id ? 'opacity-50' : ''}`}
              >
                <div className="flex flex-col md:flex-row gap-3 sm:gap-4">
                  {/* Drag Handle + Order + Thumbnail */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    {canReorderActiveView && (
                      <div className="flex flex-col items-center gap-1">
                        <span
                          title="Tartiblash uchun sudrab o‘tkazing"
                          className="cursor-grab active:cursor-grabbing text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        <div className="flex md:flex-col gap-0.5">
                          <button
                            type="button"
                            disabled={fullIndex <= 0 || reordering}
                            onClick={() => handleMoveStep(fullIndex, -1)}
                            className="p-0.5 rounded text-stone-400 hover:text-stone-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                            aria-label="Yuqoriga"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={fullIndex >= banners.length - 1 || reordering}
                            onClick={() => handleMoveStep(fullIndex, 1)}
                            className="p-0.5 rounded text-stone-400 hover:text-stone-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                            aria-label="Pastga"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="relative w-32 sm:w-40 aspect-[16/8] rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 shrink-0">
                      <img
                        src={banner.mobile_image || banner.image}
                        alt={banner.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <span className="absolute top-1.5 left-1.5 bg-black/70 text-white text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums">
                        #{banner.display_order + 1}
                      </span>
                      {banner.discount_label && (
                        <span className="absolute bottom-1.5 right-1.5 bg-amber-400 text-stone-950 text-[9px] font-black px-1.5 py-0.5 rounded-md">
                          {banner.discount_label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Content Info */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-black text-stone-900 dark:text-white truncate">
                          {banner.title}
                        </h3>
                        {banner.subtitle && (
                          <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1">
                            {banner.subtitle}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black border ${badge.className}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                          {badge.label}
                        </span>
                        {!canEdit && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-stone-100 dark:bg-stone-800 text-stone-500 border border-stone-200 dark:border-stone-700">
                            <Lock className="w-3 h-3" />
                            Faqat o‘qish
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-stone-600 dark:text-stone-400">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-stone-400" />
                        <span className="font-semibold">{branchLabel}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                        {banner.target_type === 'PRODUCT' ? (
                          <Package className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        ) : banner.target_type === 'CATEGORY' ? (
                          <FolderTree className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        ) : banner.target_type === 'URL' ? (
                          <Link2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        ) : (
                          <MousePointerClick className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        )}
                        <span className="truncate max-w-[260px]">{targetLabel}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-stone-400" />
                        <span>
                          {banner.start_at ? formatIsoReadable(banner.start_at) : 'Darhol'} —{' '}
                          {banner.end_at ? formatIsoReadable(banner.end_at) : 'Muddatsiz'}
                        </span>
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewBanner(banner);
                          setPreviewMode('mobile');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Ko‘rish
                      </button>

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(banner)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                              banner.status === 'ACTIVE'
                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25 hover:bg-amber-500/20'
                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 hover:bg-emerald-500/20'
                            }`}
                          >
                            {banner.status === 'ACTIVE' ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                O‘chirib qo‘yish
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Faollashtirish
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(banner)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 hover:bg-sky-500/20 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            Tahrirlash
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(banner)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/25 hover:bg-red-500/20 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            O‘chirish
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-stone-200 dark:border-stone-800">
              <h3 className="text-base font-black text-stone-900 dark:text-white">
                {editingBanner ? 'Bannerni tahrirlash' : 'Yangi reklama banneri'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-4 sm:p-5 space-y-5 flex-1">
              {formError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Live Preview */}
              <div className="bg-stone-50 dark:bg-stone-950/60 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-stone-700 dark:text-stone-300">
                    Jonli ko‘rinish (Mini App Preview)
                  </span>
                  <div className="inline-flex rounded-lg border border-stone-200 dark:border-stone-700 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setFormPreviewMode('mobile')}
                      className={`px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        formPreviewMode === 'mobile'
                          ? 'bg-red-600 text-white'
                          : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      Mobil
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormPreviewMode('desktop')}
                      className={`px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        formPreviewMode === 'desktop'
                          ? 'bg-red-600 text-white'
                          : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      Desktop
                    </button>
                  </div>
                </div>
                <BannerPreviewCard
                  title={formTitle}
                  subtitle={formSubtitle}
                  image={formImage}
                  mobileImage={formMobileImage}
                  buttonText={formButtonText}
                  discountLabel={formDiscountLabel}
                  mode={formPreviewMode}
                />
              </div>

              {/* Fields Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Sarlavha *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Masalan: Yozgi katta chegirmalar"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Chegirma yorlig‘i (ixtiyoriy)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={formDiscountLabel}
                    onChange={(e) => setFormDiscountLabel(e.target.value)}
                    placeholder="Masalan: -30% yoki HIT"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Qo‘shimcha matn (ixtiyoriy)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={formSubtitle}
                    onChange={(e) => setFormSubtitle(e.target.value)}
                    placeholder="Qisqa reklama tavsifi..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Tugma matni (ixtiyoriy)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={formButtonText}
                    onChange={(e) => setFormButtonText(e.target.value)}
                    placeholder="Masalan: Batafsil / Xarid qilish"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Holati
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as BannerStatus)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  >
                    <option value="ACTIVE">ACTIVE (Faol)</option>
                    <option value="INACTIVE">INACTIVE (Nofaol)</option>
                  </select>
                </div>

                {/* Desktop Image */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Asosiy rasm * (JPEG, PNG, WebP — max 5 MB, SVG rad etiladi)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formImage}
                      onChange={(e) => setFormImage(e.target.value)}
                      placeholder="/api/uploads/banners/... yoki https://..."
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                    />
                    <input
                      ref={desktopFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleImageFileSelect(e.target.files?.[0], 'image')}
                    />
                    <button
                      type="button"
                      disabled={uploadingField !== null}
                      onClick={() => desktopFileRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingField === 'image' ? 'Yuklanmoqda...' : 'Yuklash'}
                    </button>
                  </div>
                </div>

                {/* Mobile Image */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Mobil rasm (ixtiyoriy, 16:8 tavsiya etiladi)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formMobileImage}
                      onChange={(e) => setFormMobileImage(e.target.value)}
                      placeholder="Ixtiyoriy mobil versiya"
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                    />
                    <input
                      ref={mobileFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleImageFileSelect(e.target.files?.[0], 'mobile_image')}
                    />
                    <button
                      type="button"
                      disabled={uploadingField !== null}
                      onClick={() => mobileFileRef.current?.click()}
                      className="px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingField === 'mobile_image' ? 'Yuklanmoqda...' : 'Yuklash'}
                    </button>
                  </div>
                </div>

                {/* Target Type */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Bosilganda yo‘nalish (target_type)
                  </label>
                  <select
                    value={formTargetType}
                    onChange={(e) => {
                      const next = e.target.value as BannerTargetType;
                      setFormTargetType(next);
                      setFormTargetId('');
                      setFormTargetUrl('');
                    }}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  >
                    <option value="NONE">NONE — Harakatsiz</option>
                    <option value="PRODUCT">PRODUCT — Mahsulot sahifasi</option>
                    <option value="CATEGORY">CATEGORY — Kategoriya</option>
                    <option value="URL">URL — Tashqi HTTPS yoki ichki route</option>
                  </select>
                </div>

                {/* Dynamic Target Field */}
                <div className="space-y-1.5">
                  {formTargetType === 'PRODUCT' && (
                    <>
                      <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                        Mahsulot tanlang *
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Mahsulot qidirish..."
                          className="w-full pl-8 pr-3 py-2 text-xs rounded-t-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                        />
                      </div>
                      <select
                        value={formTargetId}
                        onChange={(e) => setFormTargetId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-b-xl border-x border-b border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                      >
                        <option value="">-- Mahsulotni tanlang --</option>
                        {filteredProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name_uz || p.nameUz || p.id} — {Number(p.price || 0).toLocaleString()} so‘m
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {formTargetType === 'CATEGORY' && (
                    <>
                      <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                        Kategoriya tanlang *
                      </label>
                      <select
                        value={formTargetId}
                        onChange={(e) => setFormTargetId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                      >
                        <option value="">-- Kategoriyani tanlang --</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name_uz || c.nameUz || c.id}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {formTargetType === 'URL' && (
                    <>
                      <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                        Target URL * (faqat https:// yoki ruxsat etilgan ichki route)
                      </label>
                      <input
                        type="text"
                        value={formTargetUrl}
                        onChange={(e) => setFormTargetUrl(e.target.value)}
                        placeholder="https://sahar.uz/... yoki /flash-sales"
                        className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                      />
                      <p className="text-[10px] text-stone-500">
                        Ichki: {Array.from(ALLOWED_INTERNAL_BANNER_ROUTES).slice(0, 7).join(', ')}...
                      </p>
                    </>
                  )}

                  {formTargetType === 'NONE' && (
                    <div className="h-full flex items-end">
                      <p className="text-xs text-stone-500 dark:text-stone-400 pb-2">
                        Banner faqat ma’lumot/reklama sifatida ko‘rsatiladi.
                      </p>
                    </div>
                  )}
                </div>

                {/* Dates (ISO 8601 UTC) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Boshlanish sanasi (ixtiyoriy)
                  </label>
                  <input
                    type="datetime-local"
                    value={formStartLocal}
                    onChange={(e) => setFormStartLocal(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                  {startPreviewIso && (
                    <p className="text-[10px] text-stone-500 font-mono">ISO UTC: {startPreviewIso}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Tugash sanasi (ixtiyoriy)
                  </label>
                  <input
                    type="datetime-local"
                    value={formEndLocal}
                    onChange={(e) => setFormEndLocal(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-white"
                  />
                  {endPreviewIso && (
                    <p className="text-[10px] text-stone-500 font-mono">ISO UTC: {endPreviewIso}</p>
                  )}
                </div>

                {/* Branch Targeting */}
                <div className="md:col-span-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      Filiallar (branch_ids)
                    </label>
                    {permissions.isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => setFormBranchIds([])}
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg cursor-pointer ${
                          formBranchIds.length === 0
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'text-stone-500 hover:text-stone-800 dark:hover:text-white'
                        }`}
                      >
                        Barcha filiallar (bo‘sh massiv)
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {selectableBranches.map((br) => {
                      const active = formBranchIds.includes(br.id);
                      return (
                        <button
                          key={br.id}
                          type="button"
                          onClick={() => toggleFormBranch(br.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-stone-50 dark:bg-stone-950 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
                          }`}
                        >
                          {br.name || br.code || br.id}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    {formBranchIds.length === 0
                      ? 'Hech qanday filial tanlanmagan — banner barcha filiallarda ko‘rsatiladi.'
                      : `Tanlangan filiallar: ${formBranchIds.length} ta`}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingField !== null}
                  className="px-5 py-2 text-xs font-black rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saqlanmoqda...' : editingBanner ? 'Saqlash' : 'Yaratish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewBanner && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl w-full max-w-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-black text-stone-900 dark:text-white">
                Mini App ko‘rinishi
              </h3>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-stone-200 dark:border-stone-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('mobile')}
                    className={`px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      previewMode === 'mobile'
                        ? 'bg-red-600 text-white'
                        : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Mobil
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('desktop')}
                    className={`px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      previewMode === 'desktop'
                        ? 'bg-red-600 text-white'
                        : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Desktop
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewBanner(null)}
                  className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <BannerPreviewCard
              title={previewBanner.title}
              subtitle={previewBanner.subtitle}
              image={previewBanner.image}
              mobileImage={previewBanner.mobile_image}
              buttonText={previewBanner.button_text}
              discountLabel={previewBanner.discount_label}
              mode={previewMode}
            />
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-base font-black text-stone-900 dark:text-white">
              Bannerni o‘chirish
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              “<strong>{deleteTarget.title}</strong>” bannerini o‘chirishni tasdiqlaysizmi? Agar
              rasm faylidan boshqa bannerlar foydalanayotgan bo‘lsa, fayl saqlab qolinadi.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-bold rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="px-3.5 py-2 text-xs font-black rounded-xl bg-red-600 hover:bg-red-700 text-white cursor-pointer"
              >
                O‘chirish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
