import type { BannerStatus, BannerTargetType, PromotionalBanner } from '../types';

export const BANNER_UPLOAD_PREFIX = '/api/uploads/banners/';
export const BANNER_MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_INTERNAL_BANNER_ROUTES = new Set<string>([
  '/',
  '/home',
  '/catalog',
  '/categories',
  '/flash-sales',
  '/bundles',
  '/favorites',
  '/cart',
  '/my-orders',
  '/orders',
  '/profile',
  '/referral',
  '/search',
]);

const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_BANNER_FILENAME_REGEX = /^[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
const ISO_8601_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function normalizeBannerIsoDate(
  value: unknown
): { ok: true; value?: string } | { ok: false; error: string } {
  if (value === undefined || value === null || String(value).trim() === '') {
    return { ok: true, value: undefined };
  }
  const raw = String(value).trim();
  if (!ISO_8601_REGEX.test(raw)) {
    return {
      ok: false,
      error: 'Sana va vaqt qat’iy ISO 8601 formatida bo‘lishi kerak (masalan: 2026-12-20T09:00:00.000Z)',
    };
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) {
    return { ok: false, error: 'Noto‘g‘ri sana yoki vaqt qiymati' };
  }
  return { ok: true, value: new Date(ms).toISOString() };
}

export function validateBannerTargetUrl(
  rawUrl: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'Target URL kiritilishi shart' };
  }
  const trimmed = rawUrl.trim();

  // Reject control chars and whitespace inside URL
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) {
    return { ok: false, error: 'URL ichida taqiqlangan belgilar mavjud' };
  }

  // Internal route handling
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('\\')) {
      return { ok: false, error: 'Noto‘g‘ri ichki yo‘nalish (URL)' };
    }
    const qIndex = trimmed.indexOf('?');
    const hashIndex = trimmed.indexOf('#');
    const pathEnd = Math.min(
      qIndex === -1 ? trimmed.length : qIndex,
      hashIndex === -1 ? trimmed.length : hashIndex
    );
    const pathname = trimmed.slice(0, pathEnd).replace(/\/+$/, '') || '/';

    if (ALLOWED_INTERNAL_BANNER_ROUTES.has(pathname)) {
      return { ok: true, value: trimmed };
    }

    // Allow parameterized safe routes: /product/:id, /category/:id, /catalog/:id
    const segments = pathname.split('/').filter(Boolean);
    if (
      segments.length === 2 &&
      (segments[0] === 'product' || segments[0] === 'category' || segments[0] === 'catalog') &&
      SAFE_ID_REGEX.test(segments[1])
    ) {
      return { ok: true, value: trimmed };
    }

    return {
      ok: false,
      error: `Ruxsat etilmagan ichki sahifa manzili: ${pathname}`,
    };
  }

  // External URL handling: strictly HTTPS only
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Noto‘g‘ri URL formati' };
  }
  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Tashqi havola faqat HTTPS (https://) protokoli orqali bo‘lishi kerak',
    };
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'URL ichida login/parol bo‘lishiga ruxsat berilmaydi',
    };
  }
  return { ok: true, value: parsed.toString() };
}

export function isLocalBannerUploadUrl(url: string): boolean {
  if (!url.startsWith(BANNER_UPLOAD_PREFIX)) return false;
  const filename = url.slice(BANNER_UPLOAD_PREFIX.length);
  return SAFE_BANNER_FILENAME_REGEX.test(filename);
}

export function validateBannerImageUrl(
  rawUrl: unknown,
  opts?: { required?: boolean; label?: string }
): { ok: true; value?: string } | { ok: false; error: string } {
  const label = opts?.label || 'Rasm manzili';
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    if (opts?.required) {
      return { ok: false, error: `${label} talab qilinadi` };
    }
    return { ok: true, value: undefined };
  }
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: `${label} matn ko‘rinishida bo‘lishi kerak` };
  }
  const trimmed = rawUrl.trim();
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) {
    return { ok: false, error: `${label} ichida taqiqlangan belgilar mavjud` };
  }
  if (/\.svg(\?|#|$)/i.test(trimmed)) {
    return { ok: false, error: 'SVG formatidagi rasmlar xavfsizlik sababli qabul qilinmaydi' };
  }

  if (trimmed.startsWith('/api/uploads/banners/')) {
    if (!isLocalBannerUploadUrl(trimmed)) {
      return { ok: false, error: 'Noto‘g‘ri banner rasm fayl yo‘li' };
    }
    return { ok: true, value: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `${label} noto‘g‘ri formatda` };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: `${label} faqat HTTPS yoki yuklangan banner fayli bo‘lishi kerak` };
  }
  if (/\.svg(\?|#|$)/i.test(parsed.pathname)) {
    return { ok: false, error: 'SVG formatidagi rasmlar xavfsizlik sababli qabul qilinmaydi' };
  }
  return { ok: true, value: parsed.toString() };
}

export function validateBannerTargetType(value: unknown): value is BannerTargetType {
  return value === 'PRODUCT' || value === 'CATEGORY' || value === 'URL' || value === 'NONE';
}

export function validateBannerStatus(value: unknown): value is BannerStatus {
  return value === 'ACTIVE' || value === 'INACTIVE';
}

export function resolveBannerScheduleState(
  banner: Pick<PromotionalBanner, 'status' | 'start_at' | 'end_at'>,
  nowMs: number = Date.now()
): 'ACTIVE' | 'INACTIVE' | 'SCHEDULED' | 'EXPIRED' {
  if (banner.status !== 'ACTIVE') return 'INACTIVE';
  if (banner.start_at) {
    const startMs = Date.parse(banner.start_at);
    if (Number.isFinite(startMs) && nowMs < startMs) return 'SCHEDULED';
  }
  if (banner.end_at) {
    const endMs = Date.parse(banner.end_at);
    if (Number.isFinite(endMs) && nowMs > endMs) return 'EXPIRED';
  }
  return 'ACTIVE';
}

export function isBannerCurrentlyActive(
  banner: Pick<PromotionalBanner, 'status' | 'start_at' | 'end_at'>,
  nowMs: number = Date.now()
): boolean {
  return resolveBannerScheduleState(banner, nowMs) === 'ACTIVE';
}

export function doesBannerMatchBranch(
  banner: Pick<PromotionalBanner, 'branch_ids'>,
  branchId?: string | null
): boolean {
  const targetBranches = Array.isArray(banner.branch_ids)
    ? banner.branch_ids.filter((id) => typeof id === 'string' && id.trim().length > 0)
    : [];
  // Empty branch_ids means visible in ALL branches
  if (targetBranches.length === 0) return true;
  const cleanBranchId = typeof branchId === 'string' ? branchId.trim() : '';
  if (!cleanBranchId || cleanBranchId === 'ALL') {
    // When no specific branch is selected, show only global banners
    return false;
  }
  return targetBranches.includes(cleanBranchId);
}

/**
 * Safely converts an HTML datetime-local value (YYYY-MM-DDTHH:mm) into UTC ISO 8601.
 */
export function localDateTimeInputToIso(value: string): string | undefined {
  const trimmed = String(value || '').trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

/**
 * Safely converts a UTC ISO 8601 string into HTML datetime-local value in user's local timezone.
 */
export function isoToLocalDateTimeInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
