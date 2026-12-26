import type { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  BannerStatus,
  BannerTargetType,
  PromotionalBanner,
} from '../types';
import {
  BANNER_MAX_IMAGE_BYTES,
  BANNER_UPLOAD_PREFIX,
  isLocalBannerUploadUrl,
  normalizeBannerIsoDate,
  resolveBannerScheduleState,
  validateBannerImageUrl,
  validateBannerStatus,
  validateBannerTargetType,
  validateBannerTargetUrl,
} from '../utils/bannerValidation';

export type SafeRasterImageFormat = 'jpg' | 'png' | 'webp';

const MIME_TO_FORMAT: Record<string, SafeRasterImageFormat> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Verifies exact magic bytes of decoded image buffer.
 * Explicitly rejects SVG / XML / disguised non-raster payloads.
 */
export function detectSafeRasterImageFormat(buffer: Buffer): SafeRasterImageFormat | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // Reject any XML / SVG preamble even if preceded by BOM or whitespace
  const headText = buffer.subarray(0, Math.min(buffer.length, 512)).toString('utf8').replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.includes('<svg') ||
    headText.startsWith('<!doctype svg') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html')
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF (0..3) + WEBP (8..11)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Validates and saves a JPEG/PNG/WebP image strictly confined inside bannersDir.
 * Rejects SVG, mismatched MIME headers, oversized files (> 5 MB), and traversal paths.
 */
export function saveValidatedBannerImage(params: {
  imageBase64: unknown;
  mimeType?: unknown;
  bannersDir: string;
}): { ok: true; url: string; format: SafeRasterImageFormat; sizeBytes: number } | { ok: false; status: number; error: string } {
  const { imageBase64, mimeType, bannersDir } = params;
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    return { ok: false, status: 400, error: 'Rasm ma’lumoti kiritilishi shart' };
  }

  const trimmed = imageBase64.trim();
  let declaredMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
  let base64Payload = trimmed;

  const dataUrlMatch = trimmed.match(/^data:([^;,]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    declaredMime = dataUrlMatch[1].trim().toLowerCase();
    base64Payload = dataUrlMatch[2].replace(/\s+/g, '');
  } else if (trimmed.startsWith('data:')) {
    return { ok: false, status: 400, error: 'Faqat base64 kodlangan JPEG, PNG yoki WebP rasmlar qabul qilinadi' };
  } else {
    base64Payload = trimmed.replace(/\s+/g, '');
  }

  if (declaredMime && (declaredMime.includes('svg') || declaredMime.includes('xml'))) {
    return { ok: false, status: 400, error: 'SVG formatidagi rasmlar xavfsizlik sababli rad etiladi' };
  }

  if (declaredMime && !MIME_TO_FORMAT[declaredMime]) {
    return { ok: false, status: 400, error: 'Faqat JPEG, PNG va WebP formatidagi rasmlarga ruxsat beriladi' };
  }

  if (!/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
    return { ok: false, status: 400, error: 'Noto‘g‘ri base64 rasm formati' };
  }

  // Quick pre-decode upper bound check (~4/3 expansion)
  const estimatedBytes = Math.floor((base64Payload.length * 3) / 4);
  if (estimatedBytes > BANNER_MAX_IMAGE_BYTES + 1024) {
    return { ok: false, status: 413, error: 'Rasm hajmi 5 MB dan oshmasligi kerak' };
  }

  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0) {
    return { ok: false, status: 400, error: 'Rasm fayli bo‘sh' };
  }
  if (buffer.length > BANNER_MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, error: 'Rasm hajmi 5 MB dan oshmasligi kerak' };
  }

  const detectedFormat = detectSafeRasterImageFormat(buffer);
  if (!detectedFormat) {
    return {
      ok: false,
      status: 400,
      error: 'Fayl tarkibi tasdiqlanmadi. Faqat haqiqiy JPEG, PNG yoki WebP rasm yuklang (SVG rad etiladi).',
    };
  }

  if (declaredMime && MIME_TO_FORMAT[declaredMime] !== detectedFormat) {
    return {
      ok: false,
      status: 400,
      error: 'Fayl turi va uning haqiqiy tarkibi bir-biriga mos kelmadi',
    };
  }

  const resolvedBaseDir = path.resolve(bannersDir);
  if (!fs.existsSync(resolvedBaseDir)) {
    fs.mkdirSync(resolvedBaseDir, { recursive: true });
  }

  const filename = `banner_${crypto.randomUUID()}.${detectedFormat}`;
  const resolvedTarget = path.resolve(resolvedBaseDir, filename);
  if (!resolvedTarget.startsWith(resolvedBaseDir + path.sep)) {
    return { ok: false, status: 400, error: 'Xavfsiz bo‘lmagan fayl yo‘li' };
  }

  fs.writeFileSync(resolvedTarget, buffer);

  return {
    ok: true,
    url: `${BANNER_UPLOAD_PREFIX}${filename}`,
    format: detectedFormat,
    sizeBytes: buffer.length,
  };
}

/**
 * Deletes a locally uploaded banner image ONLY if no remaining banner or
 * system admin welcome banner references it.
 */
export function safeDeleteUnreferencedBannerFile(params: {
  imageUrl?: string;
  isReferenced: (url: string) => boolean;
  bannersDir: string;
}): boolean {
  const { imageUrl, isReferenced, bannersDir } = params;
  if (!imageUrl || !isLocalBannerUploadUrl(imageUrl)) {
    return false;
  }
  if (isReferenced(imageUrl)) {
    return false;
  }
  try {
    const filename = imageUrl.slice(BANNER_UPLOAD_PREFIX.length);
    const resolvedBaseDir = path.resolve(bannersDir);
    const resolvedTarget = path.resolve(resolvedBaseDir, filename);
    if (!resolvedTarget.startsWith(resolvedBaseDir + path.sep)) {
      return false;
    }
    if (fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface BannerActorAccess {
  isSuperAdmin: boolean;
  canManageGlobal: boolean;
  assignedBranchIds: string[];
  role: string;
}

export function resolveBannerActorAccess(
  user: any,
  normalizeRoleFn: (role: unknown) => string,
  resolveAssignedBranchIdsFn: (user: any) => string[]
): BannerActorAccess {
  const role = normalizeRoleFn(user?.role);
  const isSuperAdmin = role === 'super_admin';
  const assignedBranchIds = isSuperAdmin
    ? []
    : Array.from(new Set((resolveAssignedBranchIdsFn(user) || []).filter((id) => typeof id === 'string' && id.trim())));
  return {
    isSuperAdmin,
    canManageGlobal: isSuperAdmin,
    assignedBranchIds,
    role,
  };
}

function canAdminViewBanner(banner: PromotionalBanner, access: BannerActorAccess): boolean {
  if (access.isSuperAdmin) return true;
  if (!Array.isArray(banner.branch_ids) || banner.branch_ids.length === 0) {
    // Global banners are visible read-only to branch admins
    return true;
  }
  if (access.assignedBranchIds.length === 0) return false;
  return banner.branch_ids.some((id) => access.assignedBranchIds.includes(id));
}

function canAdminMutateBanner(banner: PromotionalBanner, access: BannerActorAccess): boolean {
  if (access.isSuperAdmin) return true;
  // Regular ADMIN / BRANCH_MANAGER cannot modify global banners (branch_ids: [])
  if (!Array.isArray(banner.branch_ids) || banner.branch_ids.length === 0) {
    return false;
  }
  if (access.assignedBranchIds.length === 0) return false;
  // Every targeted branch must belong to the admin's assigned branches
  return banner.branch_ids.every((id) => access.assignedBranchIds.includes(id));
}

function canAdminAssignBranchIds(branchIds: string[], access: BannerActorAccess): { ok: true } | { ok: false; error: string } {
  if (access.isSuperAdmin) return { ok: true };
  if (branchIds.length === 0) {
    return {
      ok: false,
      error: 'Barcha filiallar uchun global banner yaratish/tahrirlash faqat SUPER_ADMIN ruxsati bilan amalga oshiriladi',
    };
  }
  if (access.assignedBranchIds.length === 0) {
    return {
      ok: false,
      error: 'Sizga biriktirilgan filial mavjud emas. Banner boshqaruvi cheklangan.',
    };
  }
  const unauthorized = branchIds.filter((id) => !access.assignedBranchIds.includes(id));
  if (unauthorized.length > 0) {
    return {
      ok: false,
      error: 'Sizga biriktirilmagan filial uchun banner yaratish yoki tahrirlash taqiqlangan',
    };
  }
  return { ok: true };
}

interface BannerPayloadValidationOptions {
  isCreate: boolean;
  existing?: PromotionalBanner;
  validBranchIds: Set<string>;
  productExists: (id: string) => boolean;
  categoryExists: (id: string) => boolean;
}

function validateAndNormalizeBannerPayload(
  body: any,
  opts: BannerPayloadValidationOptions
): {
  ok: true;
  data: {
    title: string;
    subtitle?: string;
    image: string;
    mobile_image?: string;
    button_text?: string;
    target_type: BannerTargetType;
    target_id?: string;
    target_url?: string;
    discount_label?: string;
    start_at?: string;
    end_at?: string;
    display_order: number;
    status: BannerStatus;
    branch_ids: string[];
  };
} | { ok: false; error: string } {
  const existing = opts.existing;

  const titleRaw = body?.title !== undefined ? String(body.title).trim() : existing?.title || '';
  if (!titleRaw || titleRaw.length < 2) {
    return { ok: false, error: 'Banner sarlavhasi kamida 2 ta belgidan iborat bo‘lishi kerak' };
  }
  if (titleRaw.length > 140) {
    return { ok: false, error: 'Banner sarlavhasi 140 ta belgidan oshmasligi kerak' };
  }

  const subtitleRaw =
    body?.subtitle !== undefined ? String(body.subtitle || '').trim() : existing?.subtitle;
  if (subtitleRaw && subtitleRaw.length > 300) {
    return { ok: false, error: 'Qo‘shimcha matn 300 ta belgidan oshmasligi kerak' };
  }

  const buttonTextRaw =
    body?.button_text !== undefined ? String(body.button_text || '').trim() : existing?.button_text;
  if (buttonTextRaw && buttonTextRaw.length > 40) {
    return { ok: false, error: 'Tugma matni 40 ta belgidan oshmasligi kerak' };
  }

  const discountLabelRaw =
    body?.discount_label !== undefined
      ? String(body.discount_label || '').trim()
      : existing?.discount_label;
  if (discountLabelRaw && discountLabelRaw.length > 32) {
    return { ok: false, error: 'Chegirma yorlig‘i 32 ta belgidan oshmasligi kerak' };
  }

  const imageCheck = validateBannerImageUrl(
    body?.image !== undefined ? body.image : existing?.image,
    { required: true, label: 'Asosiy banner rasmi' }
  );
  if (imageCheck.ok === false) return { ok: false, error: imageCheck.error };

  const mobileImageCheck = validateBannerImageUrl(
    body?.mobile_image !== undefined ? body.mobile_image : existing?.mobile_image,
    { required: false, label: 'Mobil banner rasmi' }
  );
  if (mobileImageCheck.ok === false) return { ok: false, error: mobileImageCheck.error };

  const targetTypeCandidate = body?.target_type !== undefined ? body.target_type : existing?.target_type || 'NONE';
  if (!validateBannerTargetType(targetTypeCandidate)) {
    return { ok: false, error: 'target_type faqat PRODUCT, CATEGORY, URL yoki NONE bo‘lishi kerak' };
  }
  const target_type: BannerTargetType = targetTypeCandidate;

  let target_id: string | undefined = undefined;
  let target_url: string | undefined = undefined;

  if (target_type === 'PRODUCT') {
    const rawId = String(body?.target_id !== undefined ? body.target_id : existing?.target_id || '').trim();
    if (!rawId) {
      return { ok: false, error: 'Mahsulot tanlanishi shart (target_id)' };
    }
    if (!opts.productExists(rawId)) {
      return { ok: false, error: 'Ko‘rsatilgan mahsulot topilmadi' };
    }
    target_id = rawId;
  } else if (target_type === 'CATEGORY') {
    const rawId = String(body?.target_id !== undefined ? body.target_id : existing?.target_id || '').trim();
    if (!rawId) {
      return { ok: false, error: 'Kategoriya tanlanishi shart (target_id)' };
    }
    if (!opts.categoryExists(rawId)) {
      return { ok: false, error: 'Ko‘rsatilgan kategoriya topilmadi' };
    }
    target_id = rawId;
  } else if (target_type === 'URL') {
    const urlCheck = validateBannerTargetUrl(
      body?.target_url !== undefined ? body.target_url : existing?.target_url
    );
    if (urlCheck.ok === false) return { ok: false, error: urlCheck.error };
    target_url = urlCheck.value;
  }

  const startCheck = normalizeBannerIsoDate(
    body?.start_at !== undefined ? body.start_at : existing?.start_at
  );
  if (startCheck.ok === false) return { ok: false, error: `Boshlanish sanasi: ${startCheck.error}` };

  const endCheck = normalizeBannerIsoDate(
    body?.end_at !== undefined ? body.end_at : existing?.end_at
  );
  if (endCheck.ok === false) return { ok: false, error: `Tugash sanasi: ${endCheck.error}` };

  if (startCheck.value && endCheck.value) {
    if (Date.parse(endCheck.value) <= Date.parse(startCheck.value)) {
      return { ok: false, error: 'Tugash sanasi boshlanish sanasidan keyin bo‘lishi kerak' };
    }
  }

  const statusCandidate = body?.status !== undefined ? body.status : existing?.status || 'INACTIVE';
  if (!validateBannerStatus(statusCandidate)) {
    return { ok: false, error: 'status faqat ACTIVE yoki INACTIVE bo‘lishi kerak' };
  }

  let branch_ids: string[] = [];
  const rawBranches = body?.branch_ids !== undefined ? body.branch_ids : existing?.branch_ids || [];
  if (!Array.isArray(rawBranches)) {
    return { ok: false, error: 'branch_ids massiv ko‘rinishida bo‘lishi kerak' };
  }
  const uniqueBranches = Array.from(
    new Set(
      rawBranches
        .map((v) => String(v || '').trim())
        .filter((v) => v.length > 0 && v !== 'ALL')
    )
  );
  if (opts.validBranchIds.size > 0) {
    const unknownBranch = uniqueBranches.find((id) => !opts.validBranchIds.has(id));
    if (unknownBranch) {
      return { ok: false, error: `Noma’lum filial ID: ${unknownBranch}` };
    }
  }
  branch_ids = uniqueBranches;

  const displayOrderRaw =
    body?.display_order !== undefined
      ? Number(body.display_order)
      : existing?.display_order ?? 0;
  const display_order =
    Number.isFinite(displayOrderRaw) && displayOrderRaw >= 0
      ? Math.floor(displayOrderRaw)
      : 0;

  return {
    ok: true,
    data: {
      title: titleRaw,
      subtitle: subtitleRaw || undefined,
      image: imageCheck.value!,
      mobile_image: mobileImageCheck.value || undefined,
      button_text: buttonTextRaw || undefined,
      target_type,
      target_id,
      target_url,
      discount_label: discountLabelRaw || undefined,
      start_at: startCheck.value,
      end_at: endCheck.value,
      display_order,
      status: statusCandidate,
      branch_ids,
    },
  };
}

export interface BannerRouteDeps {
  db: any;
  bannersDir: string;
  requireAdminAuth: (req: Request, res: Response, next: () => void) => void;
  requireSuperAdminAuth: (req: Request, res: Response, next: () => void) => void;
  normalizeRole: (role: unknown) => string;
  resolveAssignedBranchIdsForUser: (user: any) => string[];
  saveDbToDiskAtomic: () => boolean;
}

export function registerBannerRoutes(app: Express, deps: BannerRouteDeps): void {
  const {
    db,
    bannersDir,
    requireAdminAuth,
    requireSuperAdminAuth,
    normalizeRole,
    resolveAssignedBranchIdsForUser,
    saveDbToDiskAtomic,
  } = deps;

  const getValidBranchIds = (): Set<string> => {
    const branches = typeof db.getBranches === 'function' ? db.getBranches(false) : [];
    return new Set(
      (branches || []).map((b: any) => String(b?.id || '').trim()).filter(Boolean)
    );
  };

  // PUBLIC: Mini App Hero Banner Slider endpoint
  // Strictly reads from the dedicated `banners` collection (NEVER from `promotions`).
  // Returns [] when there are no active, date-valid, branch-matched banners.
  app.get('/api/banners', (req: Request, res: Response) => {
    try {
      const rawBranchId = typeof req.query.branchId === 'string' ? req.query.branchId.trim() : '';
      const activeBanners: PromotionalBanner[] = db.getActiveBanners({
        branchId: rawBranchId && rawBranchId !== 'ALL' ? rawBranchId : undefined,
        nowMs: Date.now(),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        banners: activeBanners,
        serverTime: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Bannerlarni yuklashda xatolik' });
    }
  });

  // ADMIN: List all banners visible to caller's role & branch scope
  app.get('/api/admin/banners', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const access = resolveBannerActorAccess(
        (req as any).adminUser,
        normalizeRole,
        resolveAssignedBranchIdsForUser
      );
      const allBanners: PromotionalBanner[] = db.getBanners();
      const nowMs = Date.now();
      const visible = allBanners
        .filter((b) => canAdminViewBanner(b, access))
        .map((b) => ({
          ...b,
          schedule_state: resolveBannerScheduleState(b, nowMs),
          can_edit: canAdminMutateBanner(b, access),
        }));

      res.json({
        success: true,
        banners: visible,
        serverTime: new Date(nowMs).toISOString(),
        viewerPermissions: {
          isSuperAdmin: access.isSuperAdmin,
          canManageGlobal: access.canManageGlobal,
          canReorder: access.isSuperAdmin,
          assignedBranchIds: access.assignedBranchIds,
          role: access.role,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Bannerlarni olishda xatolik' });
    }
  });

  // ADMIN: Secure image upload for promotional banners (JPEG/PNG/WebP magic-byte validated; SVG rejected)
  app.post('/api/admin/banners/upload-image', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body || {};
      const saved = saveValidatedBannerImage({
        imageBase64,
        mimeType,
        bannersDir,
      });
      if (saved.ok === false) {
        res.status(saved.status).json({ success: false, error: saved.error });
        return;
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'admin',
        admin_name: actor?.name || 'Admin',
        admin_role: actor?.role || 'admin',
        action: 'promotional_banner_image_upload',
        details: `Reklama banner rasmi yuklandi (${saved.format.toUpperCase()}, ${Math.round(saved.sizeBytes / 1024)} KB): ${saved.url}`,
      });

      res.json({
        success: true,
        url: saved.url,
        format: saved.format,
        sizeBytes: saved.sizeBytes,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Rasm yuklashda xatolik' });
    }
  });

  // SUPER_ADMIN ONLY: Global display_order reorder
  app.post('/api/admin/banners/reorder', requireSuperAdminAuth, (req: Request, res: Response) => {
    const snapshot = db.getBannersRaw();
    try {
      const { orderedIds } = req.body || {};
      if (!Array.isArray(orderedIds)) {
        res.status(400).json({ success: false, error: 'orderedIds massiv bo‘lishi kerak' });
        return;
      }
      const result = db.reorderBanners(orderedIds);
      if (!result.ok) {
        res.status(400).json({ success: false, error: result.error });
        return;
      }
      const persisted = saveDbToDiskAtomic();
      if (!persisted) {
        db.restoreBannersRaw(snapshot);
        res.status(500).json({ success: false, error: 'Tartibni ma’lumotlar bazasiga saqlab bo‘lmadi' });
        return;
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'super_admin',
        admin_name: actor?.name || 'Super Admin',
        admin_role: actor?.role || 'super_admin',
        action: 'promotional_banner_reorder',
        details: `Bannerlar tartibi yangilandi (${orderedIds.length} ta)`,
      });

      res.json({ success: true, banners: result.banners });
    } catch (err: any) {
      db.restoreBannersRaw(snapshot);
      res.status(500).json({ success: false, error: err?.message || 'Bannerlarni tartiblashda xatolik' });
    }
  });

  // ADMIN / SUPER_ADMIN: Create banner
  app.post('/api/admin/banners', requireAdminAuth, (req: Request, res: Response) => {
    const snapshot = db.getBannersRaw();
    try {
      const access = resolveBannerActorAccess(
        (req as any).adminUser,
        normalizeRole,
        resolveAssignedBranchIdsForUser
      );
      const validBranchIds = getValidBranchIds();
      const validation = validateAndNormalizeBannerPayload(req.body, {
        isCreate: true,
        validBranchIds,
        productExists: (id) => Boolean(db.getProductById(id)),
        categoryExists: (id) => Boolean(db.getCategoryById(id)),
      });
      if (validation.ok === false) {
        res.status(400).json({ success: false, error: validation.error });
        return;
      }

      const scopeCheck = canAdminAssignBranchIds(validation.data.branch_ids, access);
      if (scopeCheck.ok === false) {
        res.status(403).json({ success: false, error: scopeCheck.error });
        return;
      }

      const created = db.insertBanner(validation.data);
      const persisted = saveDbToDiskAtomic();
      if (!persisted) {
        db.restoreBannersRaw(snapshot);
        res.status(500).json({ success: false, error: 'Bannerni ma’lumotlar bazasiga saqlab bo‘lmadi' });
        return;
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'admin',
        admin_name: actor?.name || 'Admin',
        admin_role: actor?.role || 'admin',
        action: 'promotional_banner_create',
        details: `Yangi banner yaratildi: "${created.title}" (${created.status}, filiallar: ${created.branch_ids.length === 0 ? 'Barchasi' : created.branch_ids.join(', ')})`,
      });

      res.status(201).json({
        success: true,
        banner: {
          ...created,
          schedule_state: resolveBannerScheduleState(created),
          can_edit: true,
        },
      });
    } catch (err: any) {
      db.restoreBannersRaw(snapshot);
      res.status(500).json({ success: false, error: err?.message || 'Banner yaratishda xatolik' });
    }
  });

  // ADMIN / SUPER_ADMIN: Update banner
  app.put('/api/admin/banners/:id', requireAdminAuth, (req: Request, res: Response) => {
    const snapshot = db.getBannersRaw();
    try {
      const id = String(req.params.id || '').trim();
      const existing: PromotionalBanner | undefined = db.getBannerById(id);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const access = resolveBannerActorAccess(
        (req as any).adminUser,
        normalizeRole,
        resolveAssignedBranchIdsForUser
      );
      if (!canAdminMutateBanner(existing, access)) {
        res.status(403).json({
          success: false,
          error: 'Bu bannerni tahrirlash uchun sizda yetarli ruxsat yo‘q (global yoki boshqa filial banneri)',
        });
        return;
      }

      const validBranchIds = getValidBranchIds();
      const validation = validateAndNormalizeBannerPayload(req.body, {
        isCreate: false,
        existing,
        validBranchIds,
        productExists: (pid) => Boolean(db.getProductById(pid)),
        categoryExists: (cid) => Boolean(db.getCategoryById(cid)),
      });
      if (validation.ok === false) {
        res.status(400).json({ success: false, error: validation.error });
        return;
      }

      const scopeCheck = canAdminAssignBranchIds(validation.data.branch_ids, access);
      if (scopeCheck.ok === false) {
        res.status(403).json({ success: false, error: scopeCheck.error });
        return;
      }

      const oldImages = [existing.image, existing.mobile_image].filter(Boolean) as string[];
      const updated = db.updateBanner(id, validation.data);
      if (!updated) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const persisted = saveDbToDiskAtomic();
      if (!persisted) {
        db.restoreBannersRaw(snapshot);
        res.status(500).json({ success: false, error: 'O‘zgarishlarni ma’lumotlar bazasiga saqlab bo‘lmadi' });
        return;
      }

      // Safely clean up replaced local image files only if no other banner/setting uses them
      for (const oldImg of oldImages) {
        if (oldImg !== updated.image && oldImg !== updated.mobile_image) {
          safeDeleteUnreferencedBannerFile({
            imageUrl: oldImg,
            isReferenced: (url) => db.isBannerImageReferenced(url),
            bannersDir,
          });
        }
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'admin',
        admin_name: actor?.name || 'Admin',
        admin_role: actor?.role || 'admin',
        action: 'promotional_banner_update',
        details: `Banner tahrirlandi: "${updated.title}" (ID: ${id})`,
      });

      res.json({
        success: true,
        banner: {
          ...updated,
          schedule_state: resolveBannerScheduleState(updated),
          can_edit: true,
        },
      });
    } catch (err: any) {
      db.restoreBannersRaw(snapshot);
      res.status(500).json({ success: false, error: err?.message || 'Bannerni tahrirlashda xatolik' });
    }
  });

  // ADMIN / SUPER_ADMIN: Activate / Deactivate banner
  app.patch('/api/admin/banners/:id/status', requireAdminAuth, (req: Request, res: Response) => {
    const snapshot = db.getBannersRaw();
    try {
      const id = String(req.params.id || '').trim();
      const existing: PromotionalBanner | undefined = db.getBannerById(id);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const access = resolveBannerActorAccess(
        (req as any).adminUser,
        normalizeRole,
        resolveAssignedBranchIdsForUser
      );
      if (!canAdminMutateBanner(existing, access)) {
        res.status(403).json({
          success: false,
          error: 'Bu banner holatini o‘zgartirish uchun ruxsatingiz yo‘q',
        });
        return;
      }

      const nextStatus = req.body?.status;
      if (!validateBannerStatus(nextStatus)) {
        res.status(400).json({ success: false, error: 'status faqat ACTIVE yoki INACTIVE bo‘lishi kerak' });
        return;
      }

      const updated = db.toggleBannerStatus(id, nextStatus);
      if (!updated) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const persisted = saveDbToDiskAtomic();
      if (!persisted) {
        db.restoreBannersRaw(snapshot);
        res.status(500).json({ success: false, error: 'Holatni ma’lumotlar bazasiga saqlab bo‘lmadi' });
        return;
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'admin',
        admin_name: actor?.name || 'Admin',
        admin_role: actor?.role || 'admin',
        action: 'promotional_banner_status',
        details: `Banner holati o‘zgartirildi: "${updated.title}" → ${updated.status}`,
      });

      res.json({
        success: true,
        banner: {
          ...updated,
          schedule_state: resolveBannerScheduleState(updated),
          can_edit: true,
        },
      });
    } catch (err: any) {
      db.restoreBannersRaw(snapshot);
      res.status(500).json({ success: false, error: err?.message || 'Banner holatini yangilashda xatolik' });
    }
  });

  // ADMIN / SUPER_ADMIN: Delete banner (keeps image file if still referenced by another banner)
  app.delete('/api/admin/banners/:id', requireAdminAuth, (req: Request, res: Response) => {
    const snapshot = db.getBannersRaw();
    try {
      const id = String(req.params.id || '').trim();
      const existing: PromotionalBanner | undefined = db.getBannerById(id);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const access = resolveBannerActorAccess(
        (req as any).adminUser,
        normalizeRole,
        resolveAssignedBranchIdsForUser
      );
      if (!canAdminMutateBanner(existing, access)) {
        res.status(403).json({
          success: false,
          error: 'Bu bannerni o‘chirish uchun ruxsatingiz yo‘q',
        });
        return;
      }

      const deleted = db.deleteBanner(id);
      if (!deleted) {
        res.status(404).json({ success: false, error: 'Banner topilmadi' });
        return;
      }

      const persisted = saveDbToDiskAtomic();
      if (!persisted) {
        db.restoreBannersRaw(snapshot);
        res.status(500).json({ success: false, error: 'Bannerni o‘chirishni saqlab bo‘lmadi' });
        return;
      }

      const removedFiles: string[] = [];
      for (const imgUrl of [deleted.image, deleted.mobile_image]) {
        if (
          imgUrl &&
          safeDeleteUnreferencedBannerFile({
            imageUrl: imgUrl,
            isReferenced: (url) => db.isBannerImageReferenced(url),
            bannersDir,
          })
        ) {
          removedFiles.push(imgUrl);
        }
      }

      const actor = (req as any).adminUser;
      db.insertAuditLog({
        admin_id: actor?.id || 'admin',
        admin_name: actor?.name || 'Admin',
        admin_role: actor?.role || 'admin',
        action: 'promotional_banner_delete',
        details: `Banner o‘chirildi: "${deleted.title}" (ID: ${id}, o‘chirilgan fayllar: ${removedFiles.length})`,
      });

      res.json({ success: true, deletedId: id, removedFiles });
    } catch (err: any) {
      db.restoreBannersRaw(snapshot);
      res.status(500).json({ success: false, error: err?.message || 'Bannerni o‘chirishda xatolik' });
    }
  });
}
