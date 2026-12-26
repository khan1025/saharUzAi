/**
 * SAHAR.UZ Multi-Branch Eligibility, Routing & Strict Branch Authorization Engine
 *
 * Responsibilities:
 * - Authoritative server-side evaluation of branch eligibility for DELIVERY and PICKUP
 * - Strict branch inventory verification (available_quantity >= requested)
 * - Working hours check in Asia/Tashkent timezone
 * - Delivery coverage (assigned delivery zones + delivery_radius_km) & fee/ETA computation
 * - Strict backend RBAC & branch isolation (zero trust on frontend branch_id or role)
 * - Safe public branch manager contact projection (never leaks private employee fields)
 */

import { db } from '../services/database';
import {
  AdminUser,
  Branch,
  BranchDetailedAnalyticsResponse,
  BranchEligibilityOption,
  BranchEmployeeDirectoryItem,
  BranchFinancialSummary,
  BranchOverviewListItem,
  BranchPublicContact,
  BranchStockTransfer,
  BranchesOverviewResponse,
  DeliveryType,
  OfflineSaleRecord,
  Order,
  PaginationMeta,
  toCanonicalStatus,
} from '../types';
import { getTashkentDateString, getTashkentPeriodBounds } from '../utils/tashkentDate';
import { normalizeRole, isSuperAdminRole, isCashierRole } from './adminSecurity';
import { buildTabularPdfBytes } from '../utils/simplePdf';
import {
  isEnvAdminUser,
  isExplicitGlobalToken,
  resolveAssignedBranchIdsForUser,
  resolveCanonicalBranchId,
  toCanonicalRbacRole,
} from './branchContextMiddleware';

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const raw = R * c;
  if (raw < 0.01) return 0;
  if (raw < 1) return Number(raw.toFixed(2));
  return Number(raw.toFixed(1));
}

function getTashkentDayAndMinutes(now: Date = new Date()): {
  dayKey: 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';
  minutesNow: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = (parts.find((p) => p.type === 'weekday')?.value || 'monday').toLowerCase() as any;
  const hourStr = parts.find((p) => p.type === 'hour')?.value || '12';
  const minStr = parts.find((p) => p.type === 'minute')?.value || '00';
  const hour = hourStr === '24' ? 0 : Number(hourStr);
  const minute = Number(minStr);
  return {
    dayKey: weekday,
    minutesNow: hour * 60 + minute,
  };
}

function parseHHmm(val?: string): number | null {
  if (!val || typeof val !== 'string') return null;
  const m = val.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function isBranchOpenNow(branch: Branch, now: Date = new Date()): { open: boolean; reason?: string } {
  if (branch.status === 'ARCHIVED' || branch.status === 'INACTIVE' || branch.is_active === false) {
    return { open: false, reason: 'Filial faol emas' };
  }
  if (
    branch.status === 'TEMPORARILY_CLOSED' ||
    branch.schedule?.temporarilyClosed ||
    branch.schedule?.temporarily_closed
  ) {
    return { open: false, reason: 'Filial vaqtincha yopilgan' };
  }

  const { dayKey, minutesNow } = getTashkentDayAndMinutes(now);
  const daySched = branch.schedule?.[dayKey];
  if (daySched) {
    if (daySched.is_closed || daySched.isClosed) {
      return { open: false, reason: 'Bugun dam olish kuni' };
    }
    const openMin = parseHHmm(daySched.open);
    const closeMin = parseHHmm(daySched.close);
    if (openMin !== null && closeMin !== null) {
      if (closeMin === 0 || (openMin === 0 && closeMin === 24 * 60)) {
        return { open: true };
      }
      if (closeMin > openMin) {
        if (minutesNow < openMin || minutesNow > closeMin) {
          return { open: false, reason: `Ish vaqti: ${daySched.open} – ${daySched.close}` };
        }
      } else {
        // Overnight schedule (e.g., 08:00 - 02:00)
        if (minutesNow < openMin && minutesNow > closeMin) {
          return { open: false, reason: `Ish vaqti: ${daySched.open} – ${daySched.close}` };
        }
      }
    }
  }
  return { open: true };
}

/**
 * Projects ONLY safe public contact fields for a branch (Section 17).
 * Never exposes private employee accounts, PINs, emails, or internal IDs.
 */
export function getBranchPublicContact(branch: Branch): BranchPublicContact {
  const managerName = (branch.manager_name || branch.manager || '').trim();
  const publicContactPhone = (
    branch.public_contact_phone ||
    branch.manager_phone ||
    branch.phone ||
    branch.phone_number ||
    ''
  ).trim();
  return {
    branchId: branch.id,
    branchName: branch.name || branch.branch_name || 'SAHAR.UZ Filiali',
    managerName,
    publicContactPhone,
    branchPhone: (branch.phone || branch.phone_number || publicContactPhone || '').trim(),
    fullAddress: (branch.full_address || branch.address || branch.addressUz || '').trim(),
    workingHours: (branch.working_hours || branch.workingHours || '08:00 - 23:00').trim(),
    latitude: branch.latitude,
    longitude: branch.longitude,
  };
}

export interface EvaluateBranchesParams {
  fulfillmentType: DeliveryType;
  items?: Array<{ product_id?: string; productId?: string; quantity: number; name?: string }>;
  customerLat?: number;
  customerLon?: number;
  addressText?: string;
  subtotal?: number;
  deliveryMethod?: string;
  enforceWorkingHours?: boolean;
}

export interface EvaluateBranchesResponse {
  fulfillmentType: DeliveryType;
  autoSelectedBranchId: string | null;
  branches: BranchEligibilityOption[];
  eligibleCount: number;
}

export function evaluateEligibleBranches(params: EvaluateBranchesParams): EvaluateBranchesResponse {
  const {
    fulfillmentType,
    items = [],
    customerLat,
    customerLon,
    addressText = '',
    subtotal = 0,
    deliveryMethod = 'standard',
    enforceWorkingHours = false,
  } = params;

  const allBranches = db.getBranches(false);
  const deliveryZones = db.getDeliveryZones(false);
  const config = db.getDeliveryConfig();
  const hasCoords =
    typeof customerLat === 'number' &&
    typeof customerLon === 'number' &&
    !isNaN(customerLat) &&
    !isNaN(customerLon) &&
    (customerLat !== 0 || customerLon !== 0);

  // Normalize cart item quantities per product
  const requestedItems = new Map<string, { qty: number; name: string }>();
  for (const it of items) {
    const pid = String(it.product_id || it.productId || '').trim();
    const qty = Number(it.quantity) || 0;
    if (!pid || qty <= 0) continue;
    const prev = requestedItems.get(pid);
    requestedItems.set(pid, {
      qty: Number(((prev?.qty || 0) + qty).toFixed(3)),
      name: it.name || prev?.name || pid,
    });
  }

  const normalizedAddr = String(addressText || '').toLowerCase();
  const options: BranchEligibilityOption[] = [];

  for (const branch of allBranches) {
    const contact = getBranchPublicContact(branch);
    const pickupEnabled = branch.pickup_enabled !== false;
    const deliveryEnabled = branch.delivery_enabled !== false;
    const distKm =
      hasCoords && typeof branch.latitude === 'number' && typeof branch.longitude === 'number'
        ? haversineDistanceKm(branch.latitude, branch.longitude, customerLat!, customerLon!)
        : undefined;

    // 1. Check active / working status
    if (branch.status === 'ARCHIVED' || branch.status === 'INACTIVE' || branch.is_active === false) {
      options.push({
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        full_address: contact.fullAddress,
        working_hours: contact.workingHours,
        latitude: branch.latitude,
        longitude: branch.longitude,
        eligible: false,
        reason_code: 'INACTIVE',
        reason: 'Filial hozircha faol emas',
        distance_km: distKm,
        pickup_enabled: pickupEnabled,
        delivery_enabled: deliveryEnabled,
        is_default_branch: branch.is_default_branch,
        manager_name: contact.managerName,
        public_contact_phone: contact.publicContactPhone,
        branch_phone: contact.branchPhone,
      });
      continue;
    }

    if (branch.status === 'TEMPORARILY_CLOSED' || branch.schedule?.temporarilyClosed || branch.schedule?.temporarily_closed) {
      options.push({
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        full_address: contact.fullAddress,
        working_hours: contact.workingHours,
        latitude: branch.latitude,
        longitude: branch.longitude,
        eligible: false,
        reason_code: 'CLOSED',
        reason: 'Filial vaqtincha yopiq',
        distance_km: distKm,
        pickup_enabled: pickupEnabled,
        delivery_enabled: deliveryEnabled,
        is_default_branch: branch.is_default_branch,
        manager_name: contact.managerName,
        public_contact_phone: contact.publicContactPhone,
        branch_phone: contact.branchPhone,
      });
      continue;
    }

    if (enforceWorkingHours) {
      const openCheck = isBranchOpenNow(branch);
      if (!openCheck.open) {
        options.push({
          branch_id: branch.id,
          branch_name: branch.name,
          branch_code: branch.code,
          full_address: contact.fullAddress,
          working_hours: contact.workingHours,
          latitude: branch.latitude,
          longitude: branch.longitude,
          eligible: false,
          reason_code: 'CLOSED',
          reason: openCheck.reason || 'Ish vaqti tugagan',
          distance_km: distKm,
          pickup_enabled: pickupEnabled,
          delivery_enabled: deliveryEnabled,
          is_default_branch: branch.is_default_branch,
          manager_name: contact.managerName,
          public_contact_phone: contact.publicContactPhone,
          branch_phone: contact.branchPhone,
        });
        continue;
      }
    }

    // 2. Check fulfillment type support
    if (fulfillmentType === 'DELIVERY' && !deliveryEnabled) {
      options.push({
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        full_address: contact.fullAddress,
        working_hours: contact.workingHours,
        latitude: branch.latitude,
        longitude: branch.longitude,
        eligible: false,
        reason_code: 'DELIVERY_DISABLED',
        reason: 'Ushbu filialda yetkazib berish yoqilmagan',
        distance_km: distKm,
        pickup_enabled: pickupEnabled,
        delivery_enabled: deliveryEnabled,
        is_default_branch: branch.is_default_branch,
        manager_name: contact.managerName,
        public_contact_phone: contact.publicContactPhone,
        branch_phone: contact.branchPhone,
      });
      continue;
    }

    if (fulfillmentType === 'PICKUP' && !pickupEnabled) {
      options.push({
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        full_address: contact.fullAddress,
        working_hours: contact.workingHours,
        latitude: branch.latitude,
        longitude: branch.longitude,
        eligible: false,
        reason_code: 'PICKUP_DISABLED',
        reason: 'Ushbu filialdan olib ketish yoqilmagan',
        distance_km: distKm,
        pickup_enabled: pickupEnabled,
        delivery_enabled: deliveryEnabled,
        is_default_branch: branch.is_default_branch,
        manager_name: contact.managerName,
        public_contact_phone: contact.publicContactPhone,
        branch_phone: contact.branchPhone,
      });
      continue;
    }

    // 3. Check branch-specific inventory availability for ALL requested cart items
    const missingItems: Array<{ product_id: string; product_name: string; requested: number; available: number }> = [];
    for (const [pid, req] of requestedItems.entries()) {
      const prod = db.getProductById(pid);
      if (prod && (prod.track_inventory === false || prod.allow_backorder)) continue;
      const avail = db.getProductBranchAvailability(branch.id, pid);
      if (req.qty > avail.available_quantity + 0.0001) {
        missingItems.push({
          product_id: pid,
          product_name: prod?.name_uz || prod?.name || req.name,
          requested: req.qty,
          available: avail.available_quantity,
        });
      }
    }

    if (missingItems.length > 0) {
      options.push({
        branch_id: branch.id,
        branch_name: branch.name,
        branch_code: branch.code,
        full_address: contact.fullAddress,
        working_hours: contact.workingHours,
        latitude: branch.latitude,
        longitude: branch.longitude,
        eligible: false,
        reason_code: 'OUT_OF_STOCK',
        reason: `${missingItems.length} ta mahsulot ushbu filialda yetarli emas`,
        missing_items: missingItems,
        distance_km: distKm,
        pickup_enabled: pickupEnabled,
        delivery_enabled: deliveryEnabled,
        is_default_branch: branch.is_default_branch,
        manager_name: contact.managerName,
        public_contact_phone: contact.publicContactPhone,
        branch_phone: contact.branchPhone,
      });
      continue;
    }

    // 4. For DELIVERY: check coverage (assigned zone OR delivery_radius_km)
    if (fulfillmentType === 'DELIVERY') {
      const maxRadiusKm = Number(branch.delivery_radius_km ?? 25);
      const assignedZoneIds = Array.isArray(branch.assigned_delivery_zones)
        ? branch.assigned_delivery_zones
        : [];
      const matchesAssignedZone =
        assignedZoneIds.length > 0 &&
        normalizedAddr.length > 0 &&
        deliveryZones.some(
          (z) =>
            assignedZoneIds.includes(z.id) &&
            (normalizedAddr.includes(z.nameUz.toLowerCase()) ||
              normalizedAddr.includes((z.district || '').toLowerCase()))
        );

      if (
        hasCoords &&
        distKm !== undefined &&
        maxRadiusKm > 0 &&
        distKm > maxRadiusKm &&
        !matchesAssignedZone
      ) {
        options.push({
          branch_id: branch.id,
          branch_name: branch.name,
          branch_code: branch.code,
          full_address: contact.fullAddress,
          working_hours: contact.workingHours,
          latitude: branch.latitude,
          longitude: branch.longitude,
          eligible: false,
          reason_code: 'OUT_OF_COVERAGE',
          reason: `Yetkazib berish hududidan tashqarida (${distKm} km > ${maxRadiusKm} km)`,
          distance_km: distKm,
          pickup_enabled: pickupEnabled,
          delivery_enabled: deliveryEnabled,
          is_default_branch: branch.is_default_branch,
          manager_name: contact.managerName,
          public_contact_phone: contact.publicContactPhone,
          branch_phone: contact.branchPhone,
        });
        continue;
      }
    }

    // 5. Calculate delivery fee & ETA for this branch
    let computedFee = 0;
    let estimatedMin = branch.estimated_pickup_minutes || branch.estimatedReadyMinutes || 15;

    if (fulfillmentType === 'DELIVERY') {
      const isExpress = deliveryMethod === 'express_30min';
      if (distKm !== undefined) {
        const distCalc = db.calculateDistanceDeliveryFee(distKm, subtotal);
        computedFee = distCalc.fee;
        if (isExpress && !distCalc.isFree) {
          computedFee +=
            config.expressDeliveryFee > config.standardDeliveryFee
              ? config.expressDeliveryFee - config.standardDeliveryFee
              : 10000;
        }
        estimatedMin =
          distKm < 0.1
            ? 15
            : distKm <= 1
            ? 20
            : distKm <= 3
            ? 30
            : distKm <= 5
            ? 45
            : Math.min(75, Math.round(35 + distKm * 3));
      } else {
        const baseFee =
          branch.delivery_base_fee !== undefined && branch.delivery_base_fee >= 0
            ? branch.delivery_base_fee
            : config.standardDeliveryFee;
        computedFee =
          subtotal >= config.freeDeliveryThreshold && !isExpress
            ? 0
            : isExpress
            ? Math.max(baseFee, config.expressDeliveryFee)
            : baseFee;
        estimatedMin = branch.estimated_delivery_minutes || 30;
      }
    }

    options.push({
      branch_id: branch.id,
      branch_name: branch.name,
      branch_code: branch.code,
      full_address: contact.fullAddress,
      working_hours: contact.workingHours,
      latitude: branch.latitude,
      longitude: branch.longitude,
      eligible: true,
      reason_code: 'OK',
      distance_km: distKm,
      estimated_minutes: estimatedMin,
      delivery_fee: computedFee,
      min_order_amount: branch.min_order_amount ?? config.minOrderAmount ?? 20000,
      pickup_enabled: pickupEnabled,
      delivery_enabled: deliveryEnabled,
      is_default_branch: branch.is_default_branch,
      manager_name: contact.managerName,
      public_contact_phone: contact.publicContactPhone,
      branch_phone: contact.branchPhone,
    });
  }

  // Sort: eligible first -> nearest distance -> default branch -> alphabetical
  options.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.distance_km !== undefined && b.distance_km !== undefined && a.distance_km !== b.distance_km) {
      return a.distance_km - b.distance_km;
    }
    if (Boolean(a.is_default_branch) !== Boolean(b.is_default_branch)) {
      return a.is_default_branch ? -1 : 1;
    }
    return a.branch_name.localeCompare(b.branch_name);
  });

  const eligibleBranches = options.filter((o) => o.eligible);

  return {
    fulfillmentType,
    autoSelectedBranchId: eligibleBranches[0]?.branch_id || null,
    branches: options,
    eligibleCount: eligibleBranches.length,
  };
}

// =========================================================================
// STRICT BACKEND BRANCH AUTHORIZATION & ISOLATION (Section 18)
// =========================================================================

export interface BranchScopeResolution {
  allowed: boolean;
  isSuperAdmin: boolean;
  isGlobal?: boolean;
  statusCode?: number;
  code?: string;
  /** Effective branchId to filter queries by, or 'ALL' when Super Admin requests all branches */
  effectiveBranchId: string;
  effectiveBranchName?: string;
  assignedBranchId?: string;
  assignedBranchIds?: string[];
  allowedBranchIds?: string[];
  error?: string;
}

/**
 * Authoritatively resolves the branch scope for a staff request on the backend.
 * - SUPER_ADMIN: may request 'ALL'/'GLOBAL' or any valid canonical branchId (fail closed on unknown branch ID).
 * - ENV_ADMIN without DB branch: denied for operational branch scopes (403 ENV_ADMIN_BRANCH_REQUIRED).
 * - Non-Super-Admin: strictly locked to assigned_branch_ids / branch_id! Unknown/missing branches fail closed (400/403).
 */
export function resolveAuthorizedBranchScope(
  user: AdminUser | undefined | null,
  requestedBranchId?: string | null
): BranchScopeResolution {
  if (!user) {
    return {
      allowed: false,
      statusCode: 401,
      code: 'AUTH_REQUIRED',
      isSuperAdmin: false,
      isGlobal: false,
      effectiveBranchId: '',
      error: 'Autentifikatsiya talab qilinadi',
    };
  }

  const canonicalRole = toCanonicalRbacRole(user.role);
  if (canonicalRole === 'UNKNOWN') {
    return {
      allowed: false,
      statusCode: 403,
      code: 'UNKNOWN_ROLE_FORBIDDEN',
      isSuperAdmin: false,
      isGlobal: false,
      effectiveBranchId: '',
      error: 'Ruxsat cheklangan (403): noma’lum yoki tasdiqlanmagan xodim roli',
    };
  }

  const cleanReq = String(requestedBranchId || '').trim();
  const isAllAlias = !cleanReq || isExplicitGlobalToken(cleanReq);

  if (canonicalRole === 'SUPER_ADMIN') {
    if (isAllAlias) {
      return {
        allowed: true,
        statusCode: 200,
        isSuperAdmin: true,
        isGlobal: true,
        effectiveBranchId: 'ALL',
        effectiveBranchName: 'Barcha filiallar',
        allowedBranchIds: [],
      };
    }
    const matchedId = resolveCanonicalBranchId(cleanReq);
    if (!matchedId) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'INVALID_BRANCH_ID',
        isSuperAdmin: true,
        isGlobal: false,
        effectiveBranchId: '',
        error: `Ko‘rsatilgan filial bazada topilmadi: "${cleanReq}"`,
      };
    }
    const matched = db.getBranchById(matchedId);
    return {
      allowed: true,
      statusCode: 200,
      isSuperAdmin: true,
      isGlobal: false,
      effectiveBranchId: matchedId,
      effectiveBranchName: matched?.name || matchedId,
      allowedBranchIds: [matchedId],
    };
  }

  const assignedBranchIds = resolveAssignedBranchIdsForUser(user);

  if (isEnvAdminUser(user) && assignedBranchIds.length === 0) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'ENV_ADMIN_BRANCH_REQUIRED',
      isSuperAdmin: false,
      isGlobal: false,
      effectiveBranchId: '',
      error: 'Ruxsat cheklangan (403): ushbu ENV admin hisobiga filial biriktirilmagan',
    };
  }

  if (assignedBranchIds.length === 0) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      isSuperAdmin: false,
      isGlobal: false,
      effectiveBranchId: '',
      error: 'Ruxsat cheklangan (403): foydalanuvchiga biriktirilgan faol filial topilmadi',
    };
  }

  if (!isAllAlias) {
    const targetReqId = resolveCanonicalBranchId(cleanReq);
    if (!targetReqId) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'INVALID_BRANCH_ID',
        isSuperAdmin: false,
        isGlobal: false,
        effectiveBranchId: assignedBranchIds[0],
        assignedBranchId: assignedBranchIds[0],
        assignedBranchIds,
        allowedBranchIds: assignedBranchIds,
        error: `Ko‘rsatilgan filial bazada topilmadi: "${cleanReq}"`,
      };
    }
    if (!assignedBranchIds.includes(targetReqId)) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'BRANCH_ACCESS_DENIED',
        isSuperAdmin: false,
        isGlobal: false,
        effectiveBranchId: assignedBranchIds[0],
        assignedBranchId: assignedBranchIds[0],
        assignedBranchIds,
        allowedBranchIds: assignedBranchIds,
        error: 'Ruxsat cheklangan (403): siz faqat o‘zingiz biriktirilgan filial ma’lumotlariga kira olasiz',
      };
    }
    const targetBranch = db.getBranchById(targetReqId);
    return {
      allowed: true,
      statusCode: 200,
      isSuperAdmin: false,
      isGlobal: false,
      effectiveBranchId: targetReqId,
      effectiveBranchName: targetBranch?.name || targetReqId,
      assignedBranchId: assignedBranchIds[0],
      assignedBranchIds,
      allowedBranchIds: assignedBranchIds,
    };
  }

  const primaryId = assignedBranchIds[0];
  const primaryBranch = db.getBranchById(primaryId);
  return {
    allowed: true,
    statusCode: 200,
    isSuperAdmin: false,
    isGlobal: false,
    effectiveBranchId: primaryId,
    effectiveBranchName: primaryBranch?.name || primaryId,
    assignedBranchId: primaryId,
    assignedBranchIds,
    allowedBranchIds: assignedBranchIds,
  };
}

export function assertBranchAccess(
  user: AdminUser | undefined | null,
  targetBranchId: string
): { allowed: boolean; statusCode?: number; code?: string; error?: string; assignedBranchId?: string } {
  if (!user) {
    return { allowed: false, statusCode: 401, code: 'AUTH_REQUIRED', error: 'Autentifikatsiya talab qilinadi' };
  }
  if (toCanonicalRbacRole(user.role) === 'UNKNOWN') {
    return { allowed: false, statusCode: 403, code: 'UNKNOWN_ROLE_FORBIDDEN', error: 'Noma’lum rol uchun ruxsat berilmagan' };
  }
  const canonicalTarget = resolveCanonicalBranchId(targetBranchId);
  if (!canonicalTarget) {
    return {
      allowed: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: 'Filial identifikatori ko‘rsatilmagan yoki bazada topilmadi',
    };
  }
  const scope = resolveAuthorizedBranchScope(user, canonicalTarget);
  if (!scope.allowed) {
    return {
      allowed: false,
      statusCode: scope.statusCode || 403,
      code: scope.code,
      error: scope.error,
      assignedBranchId: scope.assignedBranchId,
    };
  }
  return { allowed: true, statusCode: 200, assignedBranchId: scope.assignedBranchId };
}

export function assertTransferBranchAccess(
  user: AdminUser | undefined | null,
  transfer: Pick<BranchStockTransfer, 'from_branch_id' | 'to_branch_id'>,
  action: 'VIEW' | 'CREATE' | 'SUBMIT' | 'DISPATCH' | 'RECEIVE' | 'REJECT' | 'CANCEL'
): { allowed: boolean; statusCode?: number; code?: string; error?: string } {
  if (!user) return { allowed: false, statusCode: 401, error: 'Autentifikatsiya talab qilinadi' };
  if (toCanonicalRbacRole(user.role) === 'UNKNOWN') {
    return { allowed: false, statusCode: 403, code: 'UNKNOWN_ROLE_FORBIDDEN', error: 'Noma’lum rol uchun ruxsat berilmagan' };
  }
  if (isSuperAdminRole(user.role)) return { allowed: true, statusCode: 200 };

  if (action === 'CREATE' || action === 'SUBMIT' || action === 'DISPATCH' || action === 'CANCEL') {
    const access = assertBranchAccess(user, transfer.from_branch_id);
    if (!access.allowed) {
      return {
        allowed: false,
        statusCode: access.statusCode || 403,
        code: access.code,
        error: 'Ruxsat cheklangan (403): transferni faqat jo‘natuvchi filial xodimi yoki Super Admin boshqarishi mumkin',
      };
    }
    return { allowed: true, statusCode: 200 };
  }

  if (action === 'RECEIVE' || action === 'REJECT') {
    const access = assertBranchAccess(user, transfer.to_branch_id);
    if (!access.allowed) {
      return {
        allowed: false,
        statusCode: access.statusCode || 403,
        code: access.code,
        error: 'Ruxsat cheklangan (403): transferni faqat qabul qiluvchi filial xodimi yoki Super Admin qabul qilishi mumkin',
      };
    }
    return { allowed: true, statusCode: 200 };
  }

  const fromAccess = assertBranchAccess(user, transfer.from_branch_id);
  const toAccess = assertBranchAccess(user, transfer.to_branch_id);
  if (!fromAccess.allowed && !toAccess.allowed) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      error: 'Ruxsat cheklangan (403): siz ushbu transferga biriktirilgan filialga kirmaysiz',
    };
  }
  return { allowed: true, statusCode: 200 };
}

export function assertOrderBranchAccess(
  user: AdminUser | undefined | null,
  order: Order
): { allowed: boolean; statusCode?: number; code?: string; error?: string } {
  if (!user) return { allowed: false, statusCode: 401, error: 'Autentifikatsiya talab qilinadi' };
  if (toCanonicalRbacRole(user.role) === 'UNKNOWN') {
    return { allowed: false, statusCode: 403, code: 'UNKNOWN_ROLE_FORBIDDEN', error: 'Noma’lum rol uchun ruxsat berilmagan' };
  }
  const rawOrderBranch = String(
    (order as any).branch_id ||
      (order as any).branchId ||
      (order as any).pickup_branch_id ||
      (order as any).pickupBranchId ||
      (order as any).branch_name ||
      (order as any).pickup_branch_name ||
      (order as any).pickupBranchName ||
      ''
  ).trim();

  if (isSuperAdminRole(user.role)) {
    if (rawOrderBranch && !resolveCanonicalBranchId(rawOrderBranch)) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'INVALID_BRANCH_ID',
        error: `Buyurtmadagi filial identifikatori yaroqsiz: "${rawOrderBranch}"`,
      };
    }
    return { allowed: true, statusCode: 200 };
  }

  const assigned = resolveAssignedBranchIdsForUser(user);
  if (isEnvAdminUser(user) && assigned.length === 0) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'ENV_ADMIN_BRANCH_REQUIRED',
      error: 'Ruxsat cheklangan (403): ushbu ENV admin hisobiga filial biriktirilmagan',
    };
  }
  if (!rawOrderBranch) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      error: 'Ruxsat cheklangan (403): buyurtma biriktirilgan filial aniqlanmadi',
    };
  }
  const canonOrderBranch = resolveCanonicalBranchId(rawOrderBranch);
  if (!canonOrderBranch) {
    return {
      allowed: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: `Buyurtmadagi filial identifikatori bazada topilmadi: "${rawOrderBranch}"`,
    };
  }
  return assertBranchAccess(user, canonOrderBranch);
}

export function assertSaleBranchAccess(
  user: AdminUser | undefined | null,
  sale: OfflineSaleRecord
): { allowed: boolean; statusCode?: number; code?: string; error?: string } {
  if (!user) return { allowed: false, statusCode: 401, error: 'Autentifikatsiya talab qilinadi' };
  if (toCanonicalRbacRole(user.role) === 'UNKNOWN') {
    return { allowed: false, statusCode: 403, code: 'UNKNOWN_ROLE_FORBIDDEN', error: 'Noma’lum rol uchun ruxsat berilmagan' };
  }
  const rawSaleBranch = String(sale.branch_id || (sale as any).branchId || sale.branch || '').trim();
  if (isSuperAdminRole(user.role)) {
    if (rawSaleBranch && !resolveCanonicalBranchId(rawSaleBranch)) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'INVALID_BRANCH_ID',
        error: `Savdo yozuvidagi filial identifikatori yaroqsiz: "${rawSaleBranch}"`,
      };
    }
    return { allowed: true, statusCode: 200 };
  }
  const assigned = resolveAssignedBranchIdsForUser(user);
  if (isEnvAdminUser(user) && assigned.length === 0) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'ENV_ADMIN_BRANCH_REQUIRED',
      error: 'Ruxsat cheklangan (403): ushbu ENV admin hisobiga filial biriktirilmagan',
    };
  }
  if (!rawSaleBranch) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      error: 'Ruxsat cheklangan (403): savdo yozuvi biriktirilgan filial aniqlanmadi',
    };
  }
  const canonSaleBranch = resolveCanonicalBranchId(rawSaleBranch);
  if (!canonSaleBranch) {
    return {
      allowed: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: `Savdo yozuvidagi filial identifikatori bazada topilmadi: "${rawSaleBranch}"`,
    };
  }
  return assertBranchAccess(user, canonSaleBranch);
}

export function canUserManageBranchDefinitions(user?: AdminUser | null): boolean {
  if (!user) return false;
  return isSuperAdminRole(user.role);
}

export function canUserUpdateOwnBranchContact(user: AdminUser | undefined | null, branchId: string): boolean {
  if (!user) return false;
  if (isSuperAdminRole(user.role)) return true;
  const r = normalizeRole(user.role);
  if (r !== 'branch_manager' && r !== 'admin') return false;
  return assertBranchAccess(user, branchId).allowed;
}

// =========================================================================
// MULTI-BRANCH INITIALIZATION, COMPARISON & EXPORTS
// =========================================================================

export function initializeMultiBranchEngine() {
  return db.auditAndBackfillMultiBranchData();
}

export function canUserAccessBranchManagement(
  user?: AdminUser | null
): { allowed: boolean; error?: string } {
  if (!user) {
    return { allowed: false, error: 'Autentifikatsiya talab qilinadi' };
  }
  if (toCanonicalRbacRole(user.role) === 'UNKNOWN') {
    return { allowed: false, error: 'Ruxsat cheklangan (403): noma’lum rol' };
  }
  if (isEnvAdminUser(user) && resolveAssignedBranchIdsForUser(user).length === 0) {
    return { allowed: false, error: 'Ruxsat cheklangan (403): ENV admin hisobiga filial biriktirilmagan' };
  }
  const norm = normalizeRole(user.role);
  if (isCashierRole(user.role) || norm === 'courier') {
    return {
      allowed: false,
      error: 'Ruxsat cheklangan (403): Kassir va kuryerlar filial boshqaruvi bo‘limiga kira olmaydi',
    };
  }
  if (
    isSuperAdminRole(user.role) ||
    norm === 'branch_manager' ||
    norm === 'admin' ||
    norm === 'warehouse_manager' ||
    norm === 'delivery_operator'
  ) {
    return { allowed: true };
  }
  return {
    allowed: false,
    error: 'Ruxsat cheklangan (403): Filial boshqaruviga ruxsat mavjud emas',
  };
}

export function resolveTashkentDateRange(
  preset?: string,
  startDate?: string,
  endDate?: string
): { startDate: string; endDate: string; preset: string } {
  const todayYmd = getTashkentDateString();
  const cleanStart = String(startDate || '').trim().slice(0, 10);
  const cleanEnd = String(endDate || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStart) && /^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
    return cleanStart <= cleanEnd
      ? { startDate: cleanStart, endDate: cleanEnd, preset: preset || 'custom' }
      : { startDate: cleanEnd, endDate: cleanStart, preset: preset || 'custom' };
  }

  const p = String(preset || 'today').toLowerCase();
  if (p === 'yesterday') {
    const ymd = getTashkentDateString(new Date(Date.now() - 86400000));
    return { startDate: ymd, endDate: ymd, preset: 'yesterday' };
  }
  if (p === 'week' || p === '7days' || p === 'last7' || p === '7d') {
    return {
      startDate: getTashkentDateString(new Date(Date.now() - 6 * 86400000)),
      endDate: todayYmd,
      preset: p === '7days' ? '7days' : 'week',
    };
  }
  if (p === '30days' || p === '30d') {
    return {
      startDate: getTashkentDateString(new Date(Date.now() - 29 * 86400000)),
      endDate: todayYmd,
      preset: '30days',
    };
  }
  if (p === 'month' || p === 'this_month') {
    return {
      startDate: `${todayYmd.slice(0, 7)}-01`,
      endDate: todayYmd,
      preset: 'month',
    };
  }
  if (p === 'last_month') {
    const bounds = getTashkentPeriodBounds('last_month');
    return {
      startDate: getTashkentDateString(bounds.currentFrom),
      endDate: getTashkentDateString(bounds.currentTo),
      preset: 'last_month',
    };
  }
  if (p === 'all') {
    return { startDate: '2020-01-01', endDate: '2099-12-31', preset: 'all' };
  }
  return { startDate: todayYmd, endDate: todayYmd, preset: 'today' };
}

export interface ConsolidatedBranchRow extends BranchFinancialSummary {
  sales_share_pct: number;
  profit_margin_pct: number;
  rank_by_sales: number;
  rank_by_profit: number;
}

export interface ConsolidatedComparisonResult {
  period: { startDate: string; endDate: string };
  active_branches_count: number;
  pending_transfers_count: number;
  reconciliation_pending_count: number;
  totals: {
    gross_sales: number;
    online_gross_sales: number;
    pos_gross_sales: number;
    discounts_total: number;
    refunds_total: number;
    net_sales: number;
    cogs_total: number;
    gross_profit: number;
    operating_expenses: number;
    net_profit: number;
    online_orders_count: number;
    delivery_orders_count: number;
    pickup_orders_count: number;
    cancelled_orders_count: number;
    pos_transactions_count: number;
    sold_items_count: number;
    returns_count: number;
    average_order_value: number;
    stock_cost_value: number;
    stock_retail_value: number;
    low_stock_total: number;
    out_of_stock_total: number;
    cash_discrepancy_total: number;
    payment_breakdown: { cash: number; card: number; online: number; cod: number; other: number };
  };
  branches: ConsolidatedBranchRow[];
  top_branches: ConsolidatedBranchRow[];
  bottom_branches: ConsolidatedBranchRow[];
}

export function buildConsolidatedComparison(
  startDate: string,
  endDate: string = startDate,
  filters?: { includeInactive?: boolean; branchIds?: string[] }
): ConsolidatedComparisonResult {
  let branches = db.getBranches(Boolean(filters?.includeInactive));
  if (filters?.branchIds && filters.branchIds.length > 0) {
    const allowedSet = new Set(filters.branchIds);
    branches = branches.filter((b) => allowedSet.has(b.id));
  }

  const rawSummaries = branches.map((b) => db.computeBranchFinancialSummary(b.id, startDate, endDate));

  const totals = rawSummaries.reduce(
    (acc, s) => {
      acc.gross_sales += s.gross_sales;
      acc.online_gross_sales += s.online_gross_sales;
      acc.pos_gross_sales += s.pos_gross_sales;
      acc.discounts_total += s.discounts_total;
      acc.refunds_total += s.refunds_total;
      acc.net_sales += s.net_sales;
      acc.cogs_total += s.cogs_total;
      acc.gross_profit += s.gross_profit;
      acc.operating_expenses += s.operating_expenses;
      acc.net_profit += s.net_profit;
      acc.online_orders_count += s.online_orders_count;
      acc.delivery_orders_count += s.delivery_orders_count;
      acc.pickup_orders_count += s.pickup_orders_count;
      acc.cancelled_orders_count += s.cancelled_orders_count;
      acc.pos_transactions_count += s.pos_transactions_count;
      acc.sold_items_count += s.sold_items_count || 0;
      acc.returns_count += s.returns_count || 0;
      acc.stock_cost_value += s.inventory_snapshot.stock_cost_value || 0;
      acc.stock_retail_value += s.inventory_snapshot.stock_retail_value || 0;
      acc.low_stock_total += s.inventory_snapshot.low_stock_count;
      acc.out_of_stock_total += s.inventory_snapshot.out_of_stock_count;
      acc.cash_discrepancy_total += s.cash_register.discrepancy;
      acc.payment_breakdown.cash += s.payment_breakdown.cash;
      acc.payment_breakdown.card += s.payment_breakdown.card;
      acc.payment_breakdown.online += s.payment_breakdown.online;
      acc.payment_breakdown.cod += s.payment_breakdown.cod;
      acc.payment_breakdown.other += s.payment_breakdown.other;
      return acc;
    },
    {
      gross_sales: 0,
      online_gross_sales: 0,
      pos_gross_sales: 0,
      discounts_total: 0,
      refunds_total: 0,
      net_sales: 0,
      cogs_total: 0,
      gross_profit: 0,
      operating_expenses: 0,
      net_profit: 0,
      online_orders_count: 0,
      delivery_orders_count: 0,
      pickup_orders_count: 0,
      cancelled_orders_count: 0,
      pos_transactions_count: 0,
      sold_items_count: 0,
      returns_count: 0,
      average_order_value: 0,
      stock_cost_value: 0,
      stock_retail_value: 0,
      low_stock_total: 0,
      out_of_stock_total: 0,
      cash_discrepancy_total: 0,
      payment_breakdown: { cash: 0, card: 0, online: 0, cod: 0, other: 0 },
    }
  );

  const totalTx = totals.online_orders_count + totals.pos_transactions_count;
  totals.average_order_value = totalTx > 0 ? Math.round(totals.net_sales / totalTx) : 0;

  const salesOrder = [...rawSummaries].sort((a, b) => b.net_sales - a.net_sales);
  const profitOrder = [...rawSummaries].sort((a, b) => b.net_profit - a.net_profit);

  const rows: ConsolidatedBranchRow[] = rawSummaries.map((s) => ({
    ...s,
    sales_share_pct: totals.net_sales > 0 ? Number(((s.net_sales / totals.net_sales) * 100).toFixed(1)) : 0,
    profit_margin_pct: s.net_sales > 0 ? Number(((s.net_profit / s.net_sales) * 100).toFixed(1)) : 0,
    rank_by_sales: salesOrder.findIndex((r) => r.branch_id === s.branch_id) + 1,
    rank_by_profit: profitOrder.findIndex((r) => r.branch_id === s.branch_id) + 1,
  }));

  rows.sort((a, b) => a.rank_by_sales - b.rank_by_sales);

  const pendingTransfersCount = db
    .getBranchStockTransfers()
    .filter((t) => t.status === 'PENDING' || t.status === 'IN_TRANSIT' || t.status === 'PARTIALLY_RECEIVED').length;
  const reconciliationPendingCount = db.getBranchReconciliationItems('NEEDS_REVIEW').length;

  return {
    period: { startDate, endDate },
    active_branches_count: branches.filter((b) => b.status === 'ACTIVE' && b.is_active !== false).length,
    pending_transfers_count: pendingTransfersCount,
    reconciliation_pending_count: reconciliationPendingCount,
    totals,
    branches: rows,
    top_branches: rows.slice(0, 5),
    bottom_branches: [...rows].sort((a, b) => a.net_sales - b.net_sales).slice(0, 5),
  };
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportConsolidatedComparisonToCsv(comparison: ConsolidatedComparisonResult): string {
  const headers = [
    'O‘rin (Savdo)',
    'Filial ID',
    'Filial nomi',
    'Kod',
    'Yalpi savdo (UZS)',
    'Chegirmalar (UZS)',
    'Qaytarishlar (UZS)',
    'Sof savdo (UZS)',
    'Ulush (%)',
    'Tannarx COGS (UZS)',
    'Yalpi foyda (UZS)',
    'Xarajatlar (UZS)',
    'Sof foyda (UZS)',
    'Rentabellik (%)',
    'Online buyurtmalar',
    'POS cheklar',
    'Sotilgan birlik',
    'Qaytarishlar soni',
    'O‘rtacha chek (UZS)',
    'Ombor tannarxi (UZS)',
    'Ombor sotuv qiymati (UZS)',
    'Kam qolgan SKU',
    'Tugagan SKU',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const b of comparison.branches) {
    lines.push(
      [
        b.rank_by_sales,
        b.branch_id,
        b.branch_name,
        b.branch_code || '',
        b.gross_sales,
        b.discounts_total,
        b.refunds_total,
        b.net_sales,
        b.sales_share_pct,
        b.cogs_total,
        b.gross_profit,
        b.operating_expenses,
        b.net_profit,
        b.profit_margin_pct,
        b.online_orders_count,
        b.pos_transactions_count,
        b.sold_items_count || 0,
        b.returns_count || 0,
        b.average_order_value,
        b.inventory_snapshot.stock_cost_value || 0,
        b.inventory_snapshot.stock_retail_value || 0,
        b.inventory_snapshot.low_stock_count,
        b.inventory_snapshot.out_of_stock_count,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function exportBranchInventoryToCsv(branchId: string): string {
  const branch = db.getBranchById(branchId);
  const invMap = new Map(db.getBranchInventory(branchId).map((r) => [r.product_id, r]));
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');

  const headers = [
    'Filial',
    'Mahsulot ID',
    'Mahsulot nomi',
    'Shtrix-kod',
    'Birlik',
    'Mavjud miqdor',
    'Band qilingan',
    'Sotuvga tayyor',
    'Min chegara',
    'Xarid tannarxi (UZS)',
    'Sotuv narxi (UZS)',
    'Ombor tannarx qiymati (UZS)',
    'Holat',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const p of products) {
    const rec = invMap.get(p.id);
    const qty = rec ? Number(rec.quantity || 0) : 0;
    const reserved = rec ? Number(rec.reserved_quantity || 0) : 0;
    const avail = rec ? Number(rec.available_quantity ?? Math.max(0, qty - reserved)) : 0;
    const th = rec ? Number(rec.low_stock_threshold ?? 10) : Number(p.low_stock_threshold ?? 10);
    const cost = Number(rec?.cost_price ?? p.cost_price ?? p.costPrice ?? 0);
    const sale = Number(rec?.sale_price && rec.sale_price > 0 ? rec.sale_price : p.price || 0);
    const status = rec?.status === 'INACTIVE' ? 'INACTIVE' : avail <= 0 ? 'OUT_OF_STOCK' : avail <= th ? 'LOW_STOCK' : 'IN_STOCK';
    lines.push(
      [
        branch?.name || branchId,
        p.id,
        p.name_uz || p.name || p.id,
        p.barcode || '',
        p.unit || 'dona',
        qty,
        reserved,
        avail,
        th,
        cost,
        sale,
        Math.round(qty * cost),
        status,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function exportConsolidatedComparisonToPdf(comparison: ConsolidatedComparisonResult): Uint8Array {
  const fmtMoney = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} UZS`;
  const rows = comparison.branches.map((b) => [
    b.rank_by_sales,
    `${b.branch_name} (${b.branch_code || b.branch_id})`,
    b.online_orders_count + b.pos_transactions_count,
    fmtMoney(b.net_sales),
    fmtMoney(b.cogs_total),
    fmtMoney(b.gross_profit),
    fmtMoney(b.operating_expenses),
    fmtMoney(b.net_profit),
    `${b.profit_margin_pct}%`,
    fmtMoney(b.inventory_snapshot.stock_cost_value),
  ]);

  return buildTabularPdfBytes({
    title: 'SAHAR.UZ - Filiallar Kesimidagi Moliyaviy Taqqoslash Hisoboti',
    subtitle: `Davr: ${comparison.period.startDate} .. ${comparison.period.endDate} | Faol filiallar: ${comparison.active_branches_count}`,
    summaryLines: [
      `Jami sof savdo: ${fmtMoney(comparison.totals.net_sales)} | Yalpi foyda: ${fmtMoney(comparison.totals.gross_profit)} | Sof foyda: ${fmtMoney(comparison.totals.net_profit)}`,
      `Tannarx (COGS): ${fmtMoney(comparison.totals.cogs_total)} | Xarajatlar: ${fmtMoney(comparison.totals.operating_expenses)} | Chegirma: ${fmtMoney(comparison.totals.discounts_total)} | Qaytarish: ${fmtMoney(comparison.totals.refunds_total)}`,
      `To'lovlar -> Naqd: ${fmtMoney(comparison.totals.payment_breakdown.cash)} | Karta: ${fmtMoney(comparison.totals.payment_breakdown.card)} | Online/Click: ${fmtMoney(comparison.totals.payment_breakdown.online)} | Kuryer COD: ${fmtMoney(comparison.totals.payment_breakdown.cod)}`,
    ],
    columns: [
      { header: '#', width: 3, align: 'right' },
      { header: 'Filial', width: 24 },
      { header: 'Tx', width: 5, align: 'right' },
      { header: 'Sof savdo', width: 15, align: 'right' },
      { header: 'Tannarx', width: 14, align: 'right' },
      { header: 'Yalpi foyda', width: 14, align: 'right' },
      { header: 'Xarajat', width: 13, align: 'right' },
      { header: 'Sof foyda', width: 14, align: 'right' },
      { header: 'Marja', width: 7, align: 'right' },
      { header: 'Ombor qiymati', width: 15, align: 'right' },
    ],
    rows,
  });
}

export function exportBranchInventoryToPdf(branchId: string): Uint8Array {
  const branch = db.getBranchById(branchId);
  const invMap = new Map(db.getBranchInventory(branchId).map((r) => [r.product_id, r]));
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.lifecycle_status !== 'ARCHIVED');

  let totalCostVal = 0;
  let totalSaleVal = 0;
  let lowOrOutCount = 0;

  const rows: Array<Array<string | number>> = [];
  for (const p of products) {
    const rec = invMap.get(p.id);
    const qty = rec ? Number(rec.quantity || 0) : 0;
    const reserved = rec ? Number(rec.reserved_quantity || 0) : 0;
    const avail = rec ? Number(rec.available_quantity ?? Math.max(0, qty - reserved)) : 0;
    const th = rec ? Number(rec.low_stock_threshold ?? 10) : Number(p.low_stock_threshold ?? 10);
    const cost = Number(rec?.cost_price ?? p.cost_price ?? p.costPrice ?? 0);
    const sale = Number(rec?.sale_price && rec.sale_price > 0 ? rec.sale_price : p.price || 0);
    const status =
      rec?.status === 'INACTIVE' ? 'INACTIVE' : avail <= 0 ? 'OUT_OF_STOCK' : avail <= th ? 'LOW_STOCK' : 'IN_STOCK';
    if (avail <= th) lowOrOutCount++;
    totalCostVal += qty * cost;
    totalSaleVal += qty * sale;
    rows.push([
      p.name_uz || p.name || p.id,
      p.barcode || '-',
      p.unit || 'dona',
      qty,
      reserved,
      avail,
      Math.round(cost).toLocaleString('en-US'),
      Math.round(sale).toLocaleString('en-US'),
      Math.round(qty * cost).toLocaleString('en-US'),
      status,
    ]);
  }

  return buildTabularPdfBytes({
    title: `SAHAR.UZ - Filial Ombor Qoldiq Hisoboti: ${branch?.name || branchId}`,
    subtitle: `Sana: ${getTashkentDateString()} | Kod: ${branch?.code || branchId} | Jami SKU: ${rows.length}`,
    summaryLines: [
      `Ombor tannarx qiymati: ${Math.round(totalCostVal).toLocaleString('en-US')} UZS | Sotuv qiymati: ${Math.round(totalSaleVal).toLocaleString('en-US')} UZS | Kam/Tugagan SKU: ${lowOrOutCount}`,
    ],
    columns: [
      { header: 'Mahsulot', width: 28 },
      { header: 'Shtrix-kod', width: 14 },
      { header: 'Birlik', width: 6 },
      { header: 'Jami', width: 7, align: 'right' },
      { header: 'Band', width: 7, align: 'right' },
      { header: 'Tayyor', width: 7, align: 'right' },
      { header: 'Tannarx', width: 11, align: 'right' },
      { header: 'Sotuv', width: 11, align: 'right' },
      { header: 'Qiymati', width: 13, align: 'right' },
      { header: 'Holat', width: 12 },
    ],
    rows,
  });
}

// =========================================================================
// FILIALLAR CONTROL CENTER: OVERVIEW KPIs & COMPLETE BRANCH ANALYTICS (A-H)
// =========================================================================

function paginateArray<T>(
  list: T[],
  pageRaw?: unknown,
  limitRaw?: unknown,
  defaultLimit = 20
): { items: T[]; pagination: PaginationMeta } {
  const limit = Math.min(200, Math.max(1, Number(limitRaw) || defaultLimit));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, Number(pageRaw) || 1));
  const start = (page - 1) * limit;
  return {
    items: list.slice(start, start + limit),
    pagination: { page, limit, total, totalPages },
  };
}

function isOrderTestOrArchived(o: any): boolean {
  if (!o || o.is_archived || o.is_test || o.is_demo || o.is_fake) return true;
  const oid = String(o.id || '').toLowerCase();
  const onum = String(o.order_number || o.orderNumber || '').toLowerCase();
  return (
    oid.startsWith('test-') ||
    onum.startsWith('test-') ||
    oid.includes('audit-test') ||
    (typeof o.customer_note === 'string' && o.customer_note.toLowerCase().includes('test order'))
  );
}

function isOrderPendingActive(o: any): boolean {
  const c = String(toCanonicalStatus(o?.status));
  return c !== 'DELIVERED' && c !== 'COMPLETED' && c !== 'CANCELLED' && c !== 'REFUNDED' && c !== 'REJECTED';
}

function getRecordYmd(dateStr?: string | null): string {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return getTashkentDateString(s);
  return getTashkentDateString(s);
}

function isInYmdRange(dateStr: string | undefined | null, startDate: string, endDate: string): boolean {
  const ymd = getRecordYmd(dateStr);
  return Boolean(ymd && ymd >= startDate && ymd <= endDate);
}

function computeBranchReceivingValue(branchId: string, startDate: string, endDate: string): {
  totalValue: number;
  receiptsCount: number;
  receipts: Array<any>;
} {
  const defaultBrId = db.getDefaultBranchId();
  const receipts = db
    .getInboundReceipts()
    .filter((r: any) => {
      if (r.status === 'REVERSED' || r.status === 'DRAFT') return false;
      const rBrId = r.branch_id || db.resolveBranchRef(r.branch)?.id || defaultBrId;
      if (rBrId !== branchId) return false;
      return isInYmdRange(r.arrivalDate || r.createdAt, startDate, endDate);
    });

  const receiptRefs = new Set<string>();
  let totalValue = 0;
  for (const r of receipts) {
    if (r.id) receiptRefs.add(String(r.id));
    if (r.receiptNumber) receiptRefs.add(String(r.receiptNumber));
    const amt = Number(r.totalCostAmount ?? r.totalAmount ?? 0) || 0;
    totalValue += amt;
  }

  // Also include manual branch_inventory_transactions RECEIVING entries not linked to an InboundReceipt
  const invMap = new Map(db.getBranchInventory(branchId).map((row) => [row.product_id, row]));
  const productMap = new Map(db.getProducts(true).map((p) => [p.id, p]));
  const extraTx = db
    .getBranchInventoryTransactions({ branchId, limit: 15000 })
    .filter((tx) => {
      if (tx.transaction_type !== 'RECEIVING') return false;
      if (tx.reference_id && receiptRefs.has(String(tx.reference_id))) return false;
      return isInYmdRange(tx.created_at, startDate, endDate);
    });

  for (const tx of extraTx) {
    const qty = Math.max(0, Number(tx.quantity) || 0);
    const prod = productMap.get(tx.product_id);
    const bInv = invMap.get(tx.product_id);
    const unitCost = Number(tx.unit_cost_snapshot ?? bInv?.cost_price ?? prod?.cost_price ?? prod?.costPrice ?? 0);
    totalValue += qty * unitCost;
  }

  return {
    totalValue: Math.round(totalValue),
    receiptsCount: receipts.length,
    receipts,
  };
}

function getBranchEmployeeDirectory(
  branchId: string,
  posSalesInPeriod: OfflineSaleRecord[]
): BranchEmployeeDirectoryItem[] {
  const defaultBrId = db.getDefaultBranchId();
  const list: BranchEmployeeDirectoryItem[] = [];
  const seenKeys = new Set<string>();

  const posByEmp = new Map<string, { count: number; sales: number; refunds: number; lastAt?: string }>();
  for (const s of posSalesInPeriod) {
    if (s.status === 'CANCELLED') continue;
    const empKeys = [s.employee_id, s.cashierId, s.cashierName]
      .filter(Boolean)
      .map((k) => String(k).trim().toLowerCase());
    const amt =
      s.status === 'REFUNDED'
        ? 0
        : Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
    const isRef = s.status === 'REFUNDED' || s.status === 'PARTIALLY_REFUNDED' ? 1 : 0;
    const ts = s.device_created_at || s.createdAt || s.created_at;
    for (const key of empKeys) {
      const prev = posByEmp.get(key) || { count: 0, sales: 0, refunds: 0 };
      prev.count += 1;
      prev.sales += amt;
      prev.refunds += isRef;
      if (ts && (!prev.lastAt || ts > prev.lastAt)) prev.lastAt = ts;
      posByEmp.set(key, prev);
    }
  }

  const lookupPosStats = (id?: string, name?: string) => {
    const k1 = id ? id.trim().toLowerCase() : '';
    const k2 = name ? name.trim().toLowerCase() : '';
    return posByEmp.get(k1) || posByEmp.get(k2) || { count: 0, sales: 0, refunds: 0, lastAt: undefined };
  };

  // 1. Admin / Branch Manager / Warehouse Manager / Delivery Operator
  for (const a of db.getAdmins()) {
    const aBrId = a.branch_id || db.resolveBranchRef(a.branch)?.id || defaultBrId;
    if (aBrId !== branchId) continue;
    const roleNorm = normalizeRole(a.role);
    let roleCat: BranchEmployeeDirectoryItem['role_category'] = 'OTHER';
    if (roleNorm === 'branch_manager' || roleNorm === 'super_admin' || roleNorm === 'admin') {
      roleCat = 'BRANCH_MANAGER';
    } else if (roleNorm === 'warehouse_manager') {
      roleCat = 'WAREHOUSE_MANAGER';
    } else if (roleNorm === 'delivery_operator' || roleNorm === 'operator') {
      roleCat = 'DELIVERY_OPERATOR';
    } else if (roleNorm === 'cashier') {
      roleCat = 'CASHIER';
    }
    const stats = lookupPosStats(a.id, a.name);
    seenKeys.add(`adm:${a.id}`);
    list.push({
      id: a.id,
      source: 'ADMIN',
      name: a.name || a.username || a.id,
      phone: a.phone || '',
      role: a.role,
      role_category: roleCat,
      position:
        roleCat === 'BRANCH_MANAGER'
          ? 'Filial menejeri'
          : roleCat === 'WAREHOUSE_MANAGER'
          ? 'Ombor boshqaruvchisi'
          : roleCat === 'DELIVERY_OPERATOR'
          ? 'Yetkazish operatori'
          : roleCat === 'CASHIER'
          ? 'Kassir'
          : a.role,
      status: a.is_active === false ? 'INACTIVE' : String(a.status || 'ACTIVE'),
      permissions: Array.isArray(a.permissions) ? a.permissions.map(String) : [],
      pos_transactions_count: stats.count,
      pos_sales_total: Math.round(stats.sales),
      refunds_count: stats.refunds,
      last_active_at: stats.lastAt || a.last_login || null,
    });
  }

  // 2. POS Employees (never expose pin_hash)
  for (const pe of db.getPosEmployees()) {
    const peBrId = pe.branch_id || db.resolveBranchRef(pe.branch_name)?.id || defaultBrId;
    if (peBrId !== branchId) continue;
    const roleNorm = String(pe.role || '').toUpperCase();
    const roleCat: BranchEmployeeDirectoryItem['role_category'] =
      roleNorm === 'MANAGER' ? 'BRANCH_MANAGER' : 'CASHIER';
    const permList = pe.permissions
      ? Object.entries(pe.permissions)
          .filter(([, allowed]) => Boolean(allowed))
          .map(([permKey]) => permKey)
      : [];
    const stats = lookupPosStats(pe.employee_id, pe.full_name);
    seenKeys.add(`pos:${pe.employee_id}`);
    list.push({
      id: pe.employee_id,
      source: 'POS',
      name: pe.full_name || pe.employee_id,
      phone: pe.phone_number || '',
      role: pe.role,
      role_category: roleCat,
      position: pe.position || (roleNorm === 'MANAGER' ? 'POS Menejer' : 'Kassir'),
      status: pe.status || 'ACTIVE',
      permissions: permList,
      pos_transactions_count: stats.count,
      pos_sales_total: Math.round(stats.sales),
      refunds_count: stats.refunds,
      last_active_at: stats.lastAt || pe.last_login_at || null,
    });
  }

  // 3. Branch Couriers / Delivery Operators
  const branchObj = db.getBranchById(branchId);
  const assignedCourierIds = new Set(branchObj?.assigned_courier_ids || []);
  for (const c of db.getCouriers()) {
    const cBrId = c.branch_id || (c.branch ? db.resolveBranchRef(c.branch)?.id : undefined);
    if (cBrId !== branchId && !assignedCourierIds.has(c.id)) continue;
    list.push({
      id: c.id,
      source: 'COURIER',
      name: c.fullName || c.id,
      phone: c.phoneNumber || c.phone || '',
      role: 'courier',
      role_category: 'DELIVERY_OPERATOR',
      position: 'Kuryer / Yetkazib beruvchi',
      status: c.isActive === false ? 'INACTIVE' : String(c.status || 'ACTIVE'),
      permissions: ['delivery.execute'],
      pos_transactions_count: 0,
      pos_sales_total: 0,
      refunds_count: 0,
      last_active_at: c.last_seen_at || c.lastLocationAt || null,
    });
  }

  return list;
}

export function buildBranchesOverview(
  actor: AdminUser | undefined | null,
  params?: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    includeArchived?: boolean;
  }
): { allowed: boolean; statusCode: number; error?: string; data?: BranchesOverviewResponse } {
  const accessCheck = canUserAccessBranchManagement(actor);
  if (!accessCheck.allowed) {
    return { allowed: false, statusCode: 403, error: accessCheck.error };
  }

  const scope = resolveAuthorizedBranchScope(actor);
  if (!scope.allowed) {
    return { allowed: false, statusCode: 403, error: scope.error };
  }

  const todayYmd = getTashkentDateString();
  const resolvedRange = resolveTashkentDateRange(params?.preset || 'today', params?.startDate, params?.endDate);

  let allBranches = db.getBranches(params?.includeArchived !== false);
  if (!scope.isSuperAdmin && scope.assignedBranchId) {
    allBranches = allBranches.filter((b) => b.id === scope.assignedBranchId);
  }

  const allOrders = (db.getOrders() || []).filter((o: any) => !isOrderTestOrArchived(o));
  const defaultBrId = db.getDefaultBranchId();

  const branchItems: BranchOverviewListItem[] = [];
  let activeCount = 0;
  let closedCount = 0;
  let inactiveOrArchivedCount = 0;
  let todayTotalSales = 0;
  let todayTotalOrders = 0;
  let periodTotalSales = 0;
  let periodTotalOrders = 0;
  let totalPosTransactions = 0;
  let totalOnlineOrders = 0;
  let totalReceivingValue = 0;

  for (const branch of allBranches) {
    const bStatus = (branch.status || (branch.is_active === false ? 'INACTIVE' : 'ACTIVE')) as
      | 'ACTIVE'
      | 'INACTIVE'
      | 'TEMPORARILY_CLOSED'
      | 'ARCHIVED';

    if (bStatus === 'ACTIVE') activeCount++;
    else if (bStatus === 'TEMPORARILY_CLOSED') closedCount++;
    else inactiveOrArchivedCount++;

    const todaySummary = db.computeBranchFinancialSummary(branch.id, todayYmd, todayYmd);
    const periodSummary =
      resolvedRange.startDate === todayYmd && resolvedRange.endDate === todayYmd
        ? todaySummary
        : db.computeBranchFinancialSummary(branch.id, resolvedRange.startDate, resolvedRange.endDate);

    const todayTxCount = todaySummary.online_orders_count + todaySummary.pos_transactions_count;
    const periodTxCount = periodSummary.online_orders_count + periodSummary.pos_transactions_count;

    const pendingOrdersCount = allOrders.filter((o: any) => {
      const oBrId = o.branch_id || o.branchId || defaultBrId;
      if (oBrId !== branch.id) return false;
      return isOrderPendingActive(o);
    }).length;

    const recvInfo = computeBranchReceivingValue(branch.id, resolvedRange.startDate, resolvedRange.endDate);
    const empDir = getBranchEmployeeDirectory(branch.id, []);

    todayTotalSales += todaySummary.net_sales;
    todayTotalOrders += todayTxCount;
    periodTotalSales += periodSummary.net_sales;
    periodTotalOrders += periodTxCount;
    totalPosTransactions += periodSummary.pos_transactions_count;
    totalOnlineOrders += periodSummary.online_orders_count;
    totalReceivingValue += recvInfo.totalValue;

    branchItems.push({
      branch_id: branch.id,
      name: branch.name,
      code: branch.code || `SHR-${branch.id.slice(-4).toUpperCase()}`,
      full_address: branch.full_address || branch.address || branch.city || '',
      status: bStatus,
      is_active: bStatus === 'ACTIVE',
      is_default_branch: branch.is_default_branch,
      manager_name: branch.manager_name || branch.manager || '',
      manager_contact_number: branch.manager_phone || branch.public_contact_phone || branch.phone || '',
      today_sales: todaySummary.net_sales,
      today_order_count: todayTxCount,
      period_sales: periodSummary.net_sales,
      period_order_count: periodTxCount,
      pos_sales: periodSummary.pos_gross_sales,
      pos_transactions_count: periodSummary.pos_transactions_count,
      online_sales: periodSummary.online_gross_sales,
      online_orders_count: periodSummary.online_orders_count,
      low_stock_warning_count: periodSummary.inventory_snapshot.low_stock_count,
      out_of_stock_count: periodSummary.inventory_snapshot.out_of_stock_count,
      pending_orders: pendingOrdersCount,
      inventory_receiving_value: recvInfo.totalValue,
      employees_count: empDir.length,
      working_hours: branch.working_hours || branch.workingHours || '08:00 - 23:00',
      branch,
    });
  }

  return {
    allowed: true,
    statusCode: 200,
    data: {
      success: true,
      isSuperAdmin: scope.isSuperAdmin,
      period: {
        preset: resolvedRange.preset,
        startDate: resolvedRange.startDate,
        endDate: resolvedRange.endDate,
        todayDate: todayYmd,
        timezone: 'Asia/Tashkent',
      },
      kpis: {
        total_branches: allBranches.length,
        active_branches: activeCount,
        temporarily_closed_branches: closedCount,
        inactive_or_archived_branches: inactiveOrArchivedCount,
        today_total_sales: Math.round(todayTotalSales),
        today_total_orders: todayTotalOrders,
        period_total_sales: Math.round(periodTotalSales),
        period_total_orders: periodTotalOrders,
        total_pos_transactions: totalPosTransactions,
        total_online_orders: totalOnlineOrders,
        total_inventory_receiving_value: Math.round(totalReceivingValue),
      },
      branches: branchItems,
    },
  };
}

export function buildBranchDetailedAnalytics(
  branchId: string,
  params?: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    ordersPage?: number;
    posPage?: number;
    shiftsPage?: number;
    inventoryPage?: number;
    adjustmentsPage?: number;
    receivingPage?: number;
    movementsPage?: number;
    customersPage?: number;
    employeesPosPage?: number;
    expensesPage?: number;
    limit?: number;
  }
): BranchDetailedAnalyticsResponse | null {
  const branch = db.getBranchById(branchId);
  if (!branch) return null;

  const todayYmd = getTashkentDateString();
  const resolvedRange = resolveTashkentDateRange(params?.preset || 'today', params?.startDate, params?.endDate);
  const { startDate, endDate } = resolvedRange;
  const pageLimit = Math.min(200, Math.max(1, Number(params?.limit) || 20));
  const defaultBrId = db.getDefaultBranchId();

  const summary = db.computeBranchFinancialSummary(branchId, startDate, endDate);

  // Branch orders (all non-test) & date-filtered orders
  const allBranchOrders = (db.getOrders() || []).filter((o: any) => {
    if (isOrderTestOrArchived(o)) return false;
    const oBrId = o.branch_id || o.branchId || defaultBrId;
    return oBrId === branchId;
  });

  const onlineOrderIdsAll = new Set<string>(allBranchOrders.map((o: any) => String(o.id)));
  const onlineLinkedSaleIdsAll = new Set<string>(
    allBranchOrders.map((o: any) => String(o.sale_id || '')).filter(Boolean)
  );

  const periodOrders = allBranchOrders
    .filter((o: any) => isInYmdRange(o.business_date || o.created_at || o.createdAt, startDate, endDate))
    .sort((a: any, b: any) => new Date(b.created_at || b.createdAt || 0).getTime() - new Date(a.created_at || a.createdAt || 0).getTime());

  // Branch POS sales (deduplicated against online orders!)
  const allBranchPosSales = (db.getOfflineSales({ branchId }) || []).filter((s: any) => {
    if (s.is_test || s.is_demo || s.is_fake || s.isTest) return false;
    if (String(s.channel || '').toUpperCase() === 'ONLINE') return false;
    if (s.orderId && onlineOrderIdsAll.has(String(s.orderId))) return false;
    if (s.id && onlineLinkedSaleIdsAll.has(String(s.id))) return false;
    const sBrId = s.branch_id || defaultBrId;
    return sBrId === branchId;
  });

  const periodPosSales = allBranchPosSales
    .filter((s: any) => isInYmdRange(s.business_date || s.device_created_at || s.createdAt || s.created_at, startDate, endDate))
    .sort((a: any, b: any) => new Date(b.device_created_at || b.createdAt || 0).getTime() - new Date(a.device_created_at || a.createdAt || 0).getTime());

  // Section B: Orders breakdown
  const statusBreakdown: Record<string, number> = {};
  let completedOrdersCount = 0;
  let pendingOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let pickupOrdersCount = 0;
  let deliveryOrdersCount = 0;

  for (const o of periodOrders) {
    const canon = String(toCanonicalStatus(o.status));
    statusBreakdown[canon] = (statusBreakdown[canon] || 0) + 1;
    if (canon === 'CANCELLED' || canon === 'REJECTED') {
      cancelledOrdersCount++;
    } else {
      if (canon === 'DELIVERED' || canon === 'COMPLETED') completedOrdersCount++;
      else if (canon !== 'REFUNDED') pendingOrdersCount++;
      const rawOrder = o as any;
      const isPickup =
        rawOrder.fulfillment_type === 'PICKUP' ||
        rawOrder.fulfillmentType === 'PICKUP' ||
        rawOrder.delivery_type === 'PICKUP' ||
        rawOrder.deliveryType === 'PICKUP' ||
        rawOrder.delivery_method === 'pickup' ||
        rawOrder.deliveryMethod === 'pickup';
      if (isPickup) pickupOrdersCount++;
      else deliveryOrdersCount++;
    }
  }

  const orderRows = periodOrders.map((o: any) => {
    const isPickup =
      o.fulfillment_type === 'PICKUP' ||
      o.fulfillmentType === 'PICKUP' ||
      o.delivery_type === 'PICKUP' ||
      o.deliveryType === 'PICKUP' ||
      o.delivery_method === 'pickup' ||
      o.deliveryMethod === 'pickup';
    return {
      id: o.id,
      order_number: o.order_number || o.orderNumber || o.id,
      customer_name: o.customer_name || o.customerName || 'Mijoz',
      customer_phone: o.customer_phone || o.customerPhone || '',
      fulfillment_type: (isPickup ? 'PICKUP' : 'DELIVERY') as 'DELIVERY' | 'PICKUP',
      status: o.status || 'Yangi',
      canonical_status: String(toCanonicalStatus(o.status)),
      payment_method: o.payment_method || o.paymentMethod || 'cash_on_delivery',
      payment_status: o.payment_status || o.paymentStatus || 'PENDING',
      total: Math.round(Number(o.total) || 0),
      created_at: o.created_at || o.createdAt || '',
    };
  });
  const pagedOrders = paginateArray(orderRows, params?.ordersPage, pageLimit);

  // Section C: POS & Cash Register
  const cashTx = { count: 0, amount: 0 };
  const cardTx = { count: 0, amount: 0 };
  const onlinePayTx = { count: 0, amount: 0 };
  const otherTx = { count: 0, amount: 0 };
  let posRefundsCount = 0;
  let posRefundsAmount = 0;

  const cashierStatsMap = new Map<
    string,
    { cashier_id: string; cashier_name: string; transactions_count: number; sales_amount: number; refunds_count: number; refunds_amount: number }
  >();

  for (const s of periodPosSales) {
    if (s.status === 'CANCELLED') continue;
    const isFullRef = s.status === 'REFUNDED';
    const isPartRef = s.status === 'PARTIALLY_REFUNDED';
    const refAmt = isFullRef
      ? Number(s.refundedAmount ?? s.netPaidAmount ?? s.totalAmount ?? 0)
      : isPartRef
      ? Number(s.refundedAmount || 0)
      : 0;
    if (isFullRef || isPartRef) {
      posRefundsCount++;
      posRefundsAmount += refAmt;
    }

    const netAmt = isFullRef ? 0 : Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
    const pm = String(s.paymentMethod || 'CASH').toUpperCase();
    if (!isFullRef) {
      if (pm === 'CASH') {
        cashTx.count++;
        cashTx.amount += netAmt;
      } else if (pm === 'CARD' || pm === 'TERMINAL') {
        cardTx.count++;
        cardTx.amount += netAmt;
      } else if (pm === 'CLICK' || pm === 'PAYME' || pm === 'QR' || pm === 'QR_TERMINAL') {
        onlinePayTx.count++;
        onlinePayTx.amount += netAmt;
      } else if (pm === 'SPLIT' && s.splitDetails) {
        const cAmt = Number(s.splitDetails.cashAmount || 0);
        const crAmt = Number(s.splitDetails.cardAmount || 0);
        const eAmt = Number(s.splitDetails.electronicAmount || s.splitDetails.qrAmount || 0);
        if (cAmt > 0) {
          cashTx.count++;
          cashTx.amount += cAmt;
        }
        if (crAmt > 0) {
          cardTx.count++;
          cardTx.amount += crAmt;
        }
        if (eAmt > 0) {
          onlinePayTx.count++;
          onlinePayTx.amount += eAmt;
        }
      } else {
        otherTx.count++;
        otherTx.amount += netAmt;
      }
    }

    const cId = String(s.employee_id || s.cashierId || s.cashierName || 'unknown');
    const cName = s.employee_name_snapshot || s.cashierName || cId;
    const prev = cashierStatsMap.get(cId) || {
      cashier_id: cId,
      cashier_name: cName,
      transactions_count: 0,
      sales_amount: 0,
      refunds_count: 0,
      refunds_amount: 0,
    };
    prev.transactions_count++;
    prev.sales_amount += netAmt;
    if (isFullRef || isPartRef) {
      prev.refunds_count++;
      prev.refunds_amount += refAmt;
    }
    cashierStatsMap.set(cId, prev);
  }

  const activePosSales = periodPosSales.filter((s) => s.status !== 'CANCELLED');
  const posTxRows = activePosSales.map((s) => ({
    id: s.id,
    receipt_number: s.receiptNumber || s.id,
    cashier_id: s.employee_id || s.cashierId || '',
    cashier_name: s.employee_name_snapshot || s.cashierName || 'Kassir',
    customer_name: s.customerName || 'Naqd xaridor',
    payment_method: s.paymentMethod || 'CASH',
    status: s.status || 'COMPLETED',
    total_amount: Math.round(Number(s.totalAmount) || 0),
    discount_amount: Math.round((Number(s.discountAmount) || 0) + (Number(s.cashbackRedeemed) || 0)),
    net_paid_amount: Math.round(Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)),
    refunded_amount: Math.round(Number(s.refundedAmount) || 0),
    created_at: s.device_created_at || s.createdAt || s.created_at || '',
  }));
  const pagedPosTx = paginateArray(posTxRows, params?.posPage, pageLimit);

  const periodShifts = db
    .getPosShifts({ branchId })
    .filter((sh) => isInYmdRange(sh.business_date || sh.opened_at || sh.closed_at, startDate, endDate));
  const shiftRows = periodShifts.map((sh) => ({
    id: sh.id,
    shift_number: sh.shift_number,
    register_id: sh.register_id || 'KASSA-01',
    cashier_name: sh.cashier_name || 'Kassir',
    status: sh.status,
    opening_cash: Math.round(Number(sh.opening_cash) || 0),
    expected_cash: Math.round(Number(sh.expected_cash) || 0),
    actual_cash: sh.actual_cash !== undefined ? Math.round(Number(sh.actual_cash)) : null,
    discrepancy:
      sh.status === 'CLOSED' && sh.actual_cash !== undefined
        ? Math.round(Number(sh.actual_cash) - Number(sh.expected_cash || 0))
        : 0,
    total_sales: Math.round(Number(sh.total_sales) || 0),
    total_transactions: Number(sh.total_transactions) || 0,
    refunds_amount: Math.round(Number(sh.refunds_amount) || 0),
    opened_at: sh.opened_at,
    closed_at: sh.closed_at || null,
  }));
  const pagedShifts = paginateArray(shiftRows, params?.shiftsPage, pageLimit);

  // Section D: Inventory
  const productById = new Map(db.getProducts(true).map((p) => [p.id, p]));
  const invRowsRaw = db.getBranchInventory(branchId);
  let totalStockQty = 0;
  let stockQtyWithCost = 0;
  let totalStockCostValue = 0;
  let totalStockRetailValue = 0;
  let inStockCount = 0;

  const inventoryItemsAll = invRowsRaw.map((r) => {
    const prod = productById.get(r.product_id);
    const qty = Number(r.quantity || 0);
    const reserved = Number(r.reserved_quantity || 0);
    const avail = Number(r.available_quantity ?? Math.max(0, qty - reserved));
    const th = Number(r.low_stock_threshold ?? prod?.low_stock_threshold ?? 10);
    const cost = Number(r.cost_price ?? prod?.cost_price ?? prod?.costPrice ?? 0);
    const sale = Number(r.sale_price && r.sale_price > 0 ? r.sale_price : prod?.price || 0);
    const status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'INACTIVE' =
      r.status === 'INACTIVE'
        ? 'INACTIVE'
        : avail <= 0
        ? 'OUT_OF_STOCK'
        : avail <= th
        ? 'LOW_STOCK'
        : 'IN_STOCK';
    if (status === 'IN_STOCK' || status === 'LOW_STOCK') inStockCount++;
    if (qty > 0) {
      totalStockQty += qty;
      if (cost > 0) stockQtyWithCost += qty;
      totalStockCostValue += qty * cost;
      totalStockRetailValue += qty * sale;
    }
    return {
      product_id: r.product_id,
      product_name: prod?.name_uz || prod?.nameUz || prod?.name || r.product_id,
      barcode: prod?.barcode || '',
      unit: prod?.unit || 'dona',
      quantity: qty,
      reserved_quantity: reserved,
      available_quantity: avail,
      low_stock_threshold: th,
      cost_price: Math.round(cost),
      sale_price: Math.round(sale),
      stock_cost_value: Math.round(qty * cost),
      status,
      updated_at: r.updated_at || null,
    };
  });

  const stockCostCoveragePct =
    totalStockQty > 0 ? Math.round((stockQtyWithCost / totalStockQty) * 100) : 100;
  const stockValueReliable = totalStockQty === 0 || stockCostCoveragePct >= 50;

  const lowStockProducts = inventoryItemsAll
    .filter((i) => i.status === 'LOW_STOCK')
    .map((i) => ({
      product_id: i.product_id,
      product_name: i.product_name,
      available_quantity: i.available_quantity,
      low_stock_threshold: i.low_stock_threshold,
      unit: i.unit,
    }));

  const outOfStockProducts = inventoryItemsAll
    .filter((i) => i.status === 'OUT_OF_STOCK')
    .map((i) => ({
      product_id: i.product_id,
      product_name: i.product_name,
      available_quantity: i.available_quantity,
      unit: i.unit,
    }));

  const pagedInvItems = paginateArray(inventoryItemsAll, params?.inventoryPage, pageLimit);

  const periodMovements = db
    .getBranchInventoryTransactions({ branchId, limit: 15000 })
    .filter((tx) => isInYmdRange(tx.created_at, startDate, endDate));

  let incomingGoodsQty = 0;
  let outgoingGoodsQty = 0;
  for (const tx of periodMovements) {
    if (['RECEIVING', 'TRANSFER_IN', 'REFUND', 'MIGRATION_SEED'].includes(tx.transaction_type)) {
      incomingGoodsQty += Math.abs(Number(tx.quantity) || 0);
    } else if (['DEDUCTION', 'POS_SALE', 'TRANSFER_OUT', 'WRITE_OFF'].includes(tx.transaction_type)) {
      outgoingGoodsQty += Math.abs(Number(tx.quantity) || 0);
    }
  }

  const adjustmentsList = periodMovements.filter(
    (tx) => tx.transaction_type === 'ADJUSTMENT' || tx.transaction_type === 'WRITE_OFF'
  );
  const pagedAdjustments = paginateArray(adjustmentsList, params?.adjustmentsPage, pageLimit);
  const pagedMovements = paginateArray(periodMovements, params?.movementsPage, pageLimit);

  const recvInfo = computeBranchReceivingValue(branchId, startDate, endDate);
  const recvRows = recvInfo.receipts.map((r: any) => ({
    id: r.id,
    receipt_number: r.receiptNumber || r.id,
    supplier: r.supplier || 'Yetkazib beruvchi',
    invoice_number: r.invoiceNumber || '',
    arrival_date: r.arrivalDate || r.createdAt || '',
    total_items_count: Number(r.totalItemsCount ?? r.itemsCount ?? (Array.isArray(r.items) ? r.items.length : 0)),
    total_cost_amount: Math.round(Number(r.totalCostAmount ?? r.totalAmount ?? 0)),
    status: r.status || 'CONFIRMED',
    created_by: r.createdBy || '',
  }));
  const pagedReceiving = paginateArray(recvRows, params?.receivingPage, pageLimit);

  // Section E: Customers (preserves global customer identity, measures branch & period activity)
  const branchCustomersLifetime = db.getBranchCustomers(branchId);
  const allActiveOrdersLifetime = allBranchOrders.filter((o: any) => {
    const c = String(toCanonicalStatus(o.status));
    return c !== 'CANCELLED' && c !== 'REJECTED';
  });
  const allActivePosLifetime = allBranchPosSales.filter(
    (s: any) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED'
  );

  const custRowsPeriod: BranchDetailedAnalyticsResponse['customers']['items'] = [];
  let newCustomersCount = 0;
  let returningCustomersCount = 0;
  let totalCustomerPurchasesInPeriod = 0;
  let totalCustomerSpendInPeriod = 0;

  for (const entry of branchCustomersLifetime) {
    const c = entry.customer;
    const matchesCustomerOrder = (o: any) =>
      o.customer_id === c.id ||
      o.customerId === c.id ||
      o.userId === c.id ||
      o.user_id === c.id ||
      (c.telegram_user_id && String(o.telegram_user_id || o.telegramUserId || '') === String(c.telegram_user_id));
    const matchesCustomerPos = (s: any) => s.customerId === c.id || (s as any).customer_id === c.id;

    const custLifeOrders = allActiveOrdersLifetime.filter(matchesCustomerOrder);
    const custLifePos = allActivePosLifetime.filter(matchesCustomerPos);
    const allLifeDates = [
      ...custLifeOrders.map((o: any) => getRecordYmd(o.business_date || o.created_at || o.createdAt)),
      ...custLifePos.map((s: any) => getRecordYmd(s.business_date || s.device_created_at || s.createdAt)),
    ].filter(Boolean);
    const firstPurchaseYmd = allLifeDates.length > 0 ? allLifeDates.sort()[0] : '';

    const custPeriodOrders = custLifeOrders.filter((o: any) =>
      isInYmdRange(o.business_date || o.created_at || o.createdAt, startDate, endDate)
    );
    const custPeriodPos = custLifePos.filter((s: any) =>
      isInYmdRange(s.business_date || s.device_created_at || s.createdAt, startDate, endDate)
    );
    const visitsInPeriod = custPeriodOrders.length + custPeriodPos.length;
    if (visitsInPeriod === 0) continue;

    const spentInPeriod = Math.round(
      custPeriodOrders.reduce((sum: number, o: any) => sum + (Number(o.total) || 0), 0) +
        custPeriodPos.reduce(
          (sum: number, s: any) =>
            sum + Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)),
          0
        )
    );
    const isNewInPeriod = Boolean(firstPurchaseYmd && firstPurchaseYmd >= startDate && firstPurchaseYmd <= endDate);
    if (isNewInPeriod) newCustomersCount++;
    if (!isNewInPeriod || entry.branch_total_visits > 1) returningCustomersCount++;

    totalCustomerPurchasesInPeriod += visitsInPeriod;
    totalCustomerSpendInPeriod += spentInPeriod;

    custRowsPeriod.push({
      customer_id: c.id,
      name: c.name || 'Mijoz',
      phone: c.phone || '',
      username: c.username,
      is_new_in_period: isNewInPeriod,
      branch_orders_count: custPeriodOrders.length,
      branch_pos_count: custPeriodPos.length,
      branch_total_visits: visitsInPeriod,
      branch_total_spent: spentInPeriod,
      branch_average_purchase: visitsInPeriod > 0 ? Math.round(spentInPeriod / visitsInPeriod) : 0,
      branch_last_purchase_at: entry.branch_last_purchase_at,
      global_total_spent: entry.global_total_spent,
      global_orders_count: entry.global_orders_count,
      branches_visited: entry.branches_visited,
      cashback_balance: Math.round(Number(c.cashback_balance ?? c.cashbackBalance ?? 0)),
    });
  }

  custRowsPeriod.sort((a, b) => b.branch_total_spent - a.branch_total_spent);
  const pagedCustomers = paginateArray(custRowsPeriod, params?.customersPage, pageLimit);

  const avgCustomerPurchaseValue =
    custRowsPeriod.length > 0 ? Math.round(totalCustomerSpendInPeriod / custRowsPeriod.length) : 0;
  const purchaseFrequency =
    custRowsPeriod.length > 0 ? Number((totalCustomerPurchasesInPeriod / custRowsPeriod.length).toFixed(2)) : 0;

  // Section F: Employees
  const empDirectory = getBranchEmployeeDirectory(branchId, activePosSales);
  const individualEmpPos = activePosSales.map((s) => ({
    id: s.id,
    receipt_number: s.receiptNumber || s.id,
    employee_id: s.employee_id || s.cashierId || '',
    employee_name: s.employee_name_snapshot || s.cashierName || 'Kassir',
    payment_method: s.paymentMethod || 'CASH',
    net_paid_amount: Math.round(Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)),
    refunded_amount: Math.round(Number(s.refundedAmount) || 0),
    status: s.status || 'COMPLETED',
    created_at: s.device_created_at || s.createdAt || s.created_at || '',
  }));
  const pagedIndividualPos = paginateArray(individualEmpPos, params?.employeesPosPage, pageLimit);

  // Section G: Finance & Reliability Checks (Never compute profit from revenue alone!)
  const branchExpensesInPeriod = db.getExpenses().filter((e) => {
    const eBrId = e.branch_id || db.resolveBranchRef(e.branch)?.id || defaultBrId;
    if (eBrId !== branchId) return false;
    return isInYmdRange(e.date || e.created_at, startDate, endDate);
  });

  const grossProfitReliable =
    summary.gross_sales === 0 || (summary.cogs_known_coverage_pct >= 50 && summary.cogs_total > 0);
  const netProfitReliable = grossProfitReliable;

  const expenseRows = branchExpensesInPeriod.map((e) => ({
    id: e.id,
    category: e.category || 'Boshqa',
    amount: Math.round(Number(e.amount) || 0),
    payment_method: e.payment_method || 'CASH',
    date: e.date || getRecordYmd(e.created_at),
    note: e.note || e.description || e.reason || '',
    created_by: e.created_by || '',
  }));
  const pagedExpenses = paginateArray(expenseRows, params?.expensesPage, pageLimit);

  // Section H: Reports (Daily / Weekly / Monthly / Inventory Movement / Cash Register / Employee Activity)
  const activeDatesSet = new Set<string>();
  for (const o of periodOrders) {
    const d = getRecordYmd(o.business_date || o.created_at || o.createdAt);
    if (d) activeDatesSet.add(d);
  }
  for (const s of activePosSales) {
    const d = getRecordYmd(s.business_date || s.device_created_at || s.createdAt);
    if (d) activeDatesSet.add(d);
  }
  for (const e of branchExpensesInPeriod) {
    const d = getRecordYmd(e.date || e.created_at);
    if (d) activeDatesSet.add(d);
  }
  if (activeDatesSet.size === 0 && startDate <= endDate && startDate !== '2020-01-01') {
    activeDatesSet.add(endDate);
  }

  const sortedDates = Array.from(activeDatesSet).sort().slice(-90);
  const dailyReportRows = sortedDates.map((d) => {
    const daySum = db.computeBranchFinancialSummary(branchId, d, d);
    return {
      date: d,
      online_orders: daySum.online_orders_count,
      pos_transactions: daySum.pos_transactions_count,
      gross_sales: daySum.gross_sales,
      net_sales: daySum.net_sales,
      cogs: daySum.cogs_total,
      gross_profit: daySum.gross_profit,
      expenses: daySum.operating_expenses,
      net_profit: daySum.net_profit,
    };
  });

  // Weekly rollup from daily rows
  const weeklyMap = new Map<
    string,
    {
      week_label: string;
      start_date: string;
      end_date: string;
      online_orders: number;
      pos_transactions: number;
      net_sales: number;
      gross_profit: number;
      expenses: number;
      net_profit: number;
    }
  >();
  for (const row of dailyReportRows) {
    const [yy, mm, dd] = row.date.split('-').map(Number);
    const dt = new Date(Date.UTC(yy, mm - 1, dd));
    const day = dt.getUTCDay();
    const diffToMon = (day + 6) % 7;
    const mon = new Date(dt.getTime() - diffToMon * 86400000);
    const sun = new Date(mon.getTime() + 6 * 86400000);
    const monStr = mon.toISOString().slice(0, 10);
    const sunStr = sun.toISOString().slice(0, 10);
    const prev = weeklyMap.get(monStr) || {
      week_label: `${monStr} – ${sunStr}`,
      start_date: monStr,
      end_date: sunStr,
      online_orders: 0,
      pos_transactions: 0,
      net_sales: 0,
      gross_profit: 0,
      expenses: 0,
      net_profit: 0,
    };
    prev.online_orders += row.online_orders;
    prev.pos_transactions += row.pos_transactions;
    prev.net_sales += row.net_sales;
    prev.gross_profit += row.gross_profit;
    prev.expenses += row.expenses;
    prev.net_profit += row.net_profit;
    weeklyMap.set(monStr, prev);
  }

  // Monthly rollup from daily rows
  const monthlyMap = new Map<
    string,
    { month: string; online_orders: number; pos_transactions: number; net_sales: number; gross_profit: number; expenses: number; net_profit: number }
  >();
  for (const row of dailyReportRows) {
    const mKey = row.date.slice(0, 7);
    const prev = monthlyMap.get(mKey) || {
      month: mKey,
      online_orders: 0,
      pos_transactions: 0,
      net_sales: 0,
      gross_profit: 0,
      expenses: 0,
      net_profit: 0,
    };
    prev.online_orders += row.online_orders;
    prev.pos_transactions += row.pos_transactions;
    prev.net_sales += row.net_sales;
    prev.gross_profit += row.gross_profit;
    prev.expenses += row.expenses;
    prev.net_profit += row.net_profit;
    monthlyMap.set(mKey, prev);
  }

  // Inventory movement summary by transaction_type
  const invMovSummaryMap = new Map<string, { transaction_type: string; count: number; total_quantity: number; total_value: number }>();
  for (const tx of periodMovements) {
    const prod = productById.get(tx.product_id);
    const unitCost = Number(tx.unit_cost_snapshot ?? prod?.cost_price ?? prod?.costPrice ?? 0);
    const absQty = Math.abs(Number(tx.quantity) || 0);
    const prev = invMovSummaryMap.get(tx.transaction_type) || {
      transaction_type: tx.transaction_type,
      count: 0,
      total_quantity: 0,
      total_value: 0,
    };
    prev.count += 1;
    prev.total_quantity = Number((prev.total_quantity + absQty).toFixed(3));
    prev.total_value = Math.round(prev.total_value + absQty * unitCost);
    invMovSummaryMap.set(tx.transaction_type, prev);
  }

  // Cash register summary by register_id
  const regSummaryMap = new Map<
    string,
    { register_id: string; shifts_count: number; opening_cash: number; total_sales: number; expected_cash: number; actual_cash: number; discrepancy: number }
  >();
  for (const sh of shiftRows) {
    const prev = regSummaryMap.get(sh.register_id) || {
      register_id: sh.register_id,
      shifts_count: 0,
      opening_cash: 0,
      total_sales: 0,
      expected_cash: 0,
      actual_cash: 0,
      discrepancy: 0,
    };
    prev.shifts_count += 1;
    prev.opening_cash += sh.opening_cash;
    prev.total_sales += sh.total_sales;
    prev.expected_cash += sh.expected_cash;
    prev.actual_cash += sh.actual_cash ?? 0;
    prev.discrepancy += sh.discrepancy;
    regSummaryMap.set(sh.register_id, prev);
  }

  return {
    success: true,
    branch,
    period: {
      preset: resolvedRange.preset,
      startDate,
      endDate,
      todayDate: todayYmd,
      timezone: 'Asia/Tashkent',
    },
    overview: {
      total_sales: summary.gross_sales,
      net_sales: summary.net_sales,
      total_orders: summary.online_orders_count + summary.pos_transactions_count,
      average_order_value: summary.average_order_value,
      online_sales: summary.online_gross_sales,
      offline_pos_sales: summary.pos_gross_sales,
      total_customers: custRowsPeriod.length,
      new_customers: newCustomersCount,
      gross_profit: summary.gross_profit,
      gross_profit_reliable: grossProfitReliable,
      cogs_known_coverage_pct: summary.cogs_known_coverage_pct,
      net_profit: summary.net_profit,
      net_profit_reliable: netProfitReliable,
      expenses_records_count: branchExpensesInPeriod.length,
    },
    orders: {
      total_orders: periodOrders.length,
      completed_orders: completedOrdersCount,
      pending_orders: pendingOrdersCount,
      cancelled_orders: cancelledOrdersCount,
      pickup_orders: pickupOrdersCount,
      delivery_orders: deliveryOrdersCount,
      status_breakdown: statusBreakdown,
      items: pagedOrders.items,
      pagination: pagedOrders.pagination,
    },
    pos_cash_register: {
      cash_transactions: { count: cashTx.count, amount: Math.round(cashTx.amount) },
      card_transactions: { count: cardTx.count, amount: Math.round(cardTx.amount) },
      online_payment_transactions: { count: onlinePayTx.count, amount: Math.round(onlinePayTx.amount) },
      other_transactions: { count: otherTx.count, amount: Math.round(otherTx.amount) },
      total_pos_transactions: activePosSales.length,
      total_pos_amount: summary.pos_gross_sales,
      opening_cash_balance: summary.cash_register.opening_balance,
      closing_cash_balance: summary.cash_register.closing_balance,
      expected_cash_balance: summary.cash_register.expected_balance,
      cash_differences: summary.cash_register.discrepancy,
      refunds_count: posRefundsCount,
      refunds_amount: Math.round(posRefundsAmount),
      cashier_activity: Array.from(cashierStatsMap.values()).map((c) => ({
        ...c,
        sales_amount: Math.round(c.sales_amount),
        refunds_amount: Math.round(c.refunds_amount),
      })),
      transactions: pagedPosTx.items,
      transactions_pagination: pagedPosTx.pagination,
      shifts: pagedShifts.items,
      shifts_pagination: pagedShifts.pagination,
    },
    inventory: {
      total_skus: inventoryItemsAll.length,
      in_stock_count: inStockCount,
      total_stock_cost_value: Math.round(totalStockCostValue),
      total_stock_retail_value: Math.round(totalStockRetailValue),
      stock_value_reliable: stockValueReliable,
      stock_cost_coverage_pct: stockCostCoveragePct,
      incoming_goods_qty: Number(incomingGoodsQty.toFixed(3)),
      incoming_goods_value: recvInfo.totalValue,
      outgoing_goods_qty: Number(outgoingGoodsQty.toFixed(3)),
      low_stock_count: lowStockProducts.length,
      out_of_stock_count: outOfStockProducts.length,
      adjustments_count: adjustmentsList.length,
      receiving_records_count: recvRows.length,
      items: pagedInvItems.items,
      items_pagination: pagedInvItems.pagination,
      low_stock_products: lowStockProducts,
      out_of_stock_products: outOfStockProducts,
      adjustments: pagedAdjustments.items,
      adjustments_pagination: pagedAdjustments.pagination,
      receiving_records: pagedReceiving.items,
      receiving_pagination: pagedReceiving.pagination,
      movements: pagedMovements.items,
      movements_pagination: pagedMovements.pagination,
    },
    customers: {
      total_branch_customers: custRowsPeriod.length,
      new_customers: newCustomersCount,
      returning_customers: returningCustomersCount,
      purchase_frequency: purchaseFrequency,
      total_purchases: totalCustomerPurchasesInPeriod,
      average_customer_purchase_value: avgCustomerPurchaseValue,
      items: pagedCustomers.items,
      pagination: pagedCustomers.pagination,
    },
    employees: {
      branch_managers: empDirectory.filter((e) => e.role_category === 'BRANCH_MANAGER'),
      cashiers: empDirectory.filter((e) => e.role_category === 'CASHIER'),
      warehouse_managers: empDirectory.filter((e) => e.role_category === 'WAREHOUSE_MANAGER'),
      delivery_operators: empDirectory.filter((e) => e.role_category === 'DELIVERY_OPERATOR'),
      total_employees_count: empDirectory.length,
      employee_activity: empDirectory,
      individual_pos_transactions: pagedIndividualPos.items,
      individual_pos_pagination: pagedIndividualPos.pagination,
    },
    finance: {
      gross_sales: summary.gross_sales,
      discounts: summary.discounts_total,
      refunds: summary.refunds_total,
      net_sales: summary.net_sales,
      cost_of_goods_sold: summary.cogs_total,
      cogs_known_coverage_pct: summary.cogs_known_coverage_pct,
      gross_profit: summary.gross_profit,
      gross_profit_reliable: grossProfitReliable,
      operating_expenses: summary.operating_expenses,
      expenses_records_count: branchExpensesInPeriod.length,
      net_profit: summary.net_profit,
      net_profit_reliable: netProfitReliable,
      payment_breakdown: summary.payment_breakdown,
      expenses_list: pagedExpenses.items,
      expenses_pagination: pagedExpenses.pagination,
    },
    reports: {
      daily: dailyReportRows,
      weekly: Array.from(weeklyMap.values()),
      monthly: Array.from(monthlyMap.values()),
      custom_summary: {
        start_date: startDate,
        end_date: endDate,
        online_orders: summary.online_orders_count,
        pos_transactions: summary.pos_transactions_count,
        net_sales: summary.net_sales,
        cogs: summary.cogs_total,
        gross_profit: summary.gross_profit,
        operating_expenses: summary.operating_expenses,
        net_profit: summary.net_profit,
      },
      inventory_movement_summary: Array.from(invMovSummaryMap.values()),
      cash_register_summary: Array.from(regSummaryMap.values()),
      employee_activity_summary: empDirectory.map((e) => ({
        employee_id: e.id,
        name: e.name,
        role: e.position,
        transactions_count: e.pos_transactions_count,
        sales_amount: e.pos_sales_total,
        refunds_count: e.refunds_count,
      })),
    },
  };
}

export function exportBranchAnalyticsToCsv(analytics: BranchDetailedAnalyticsResponse): string {
  const b = analytics.branch;
  const lines: string[] = [
    ['Filial nomi', 'Kod', 'Davr boshlanishi', 'Davr tugashi', 'Timezone'].map(escapeCsvCell).join(','),
    [b.name, b.code || b.id, analytics.period.startDate, analytics.period.endDate, analytics.period.timezone]
      .map(escapeCsvCell)
      .join(','),
    '',
    ['Sana', 'Onlayn buyurtmalar', 'POS cheklar', 'Yalpi savdo (UZS)', 'Sof savdo (UZS)', 'Tannarx COGS (UZS)', 'Yalpi foyda (UZS)', 'Xarajatlar (UZS)', 'Sof foyda (UZS)']
      .map(escapeCsvCell)
      .join(','),
  ];

  for (const row of analytics.reports.daily) {
    lines.push(
      [
        row.date,
        row.online_orders,
        row.pos_transactions,
        row.gross_sales,
        row.net_sales,
        row.cogs,
        row.gross_profit,
        row.expenses,
        row.net_profit,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push(['MOLIYAVIY JAMI', '', '', analytics.finance.gross_sales, analytics.finance.net_sales, analytics.finance.cost_of_goods_sold, analytics.finance.gross_profit, analytics.finance.operating_expenses, analytics.finance.net_profit].map(escapeCsvCell).join(','));

  return '\uFEFF' + lines.join('\r\n');
}

export function exportBranchAnalyticsToPdf(analytics: BranchDetailedAnalyticsResponse): Uint8Array {
  const fmtMoney = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} UZS`;
  const rows = analytics.reports.daily.map((d) => [
    d.date,
    d.online_orders,
    d.pos_transactions,
    fmtMoney(d.gross_sales),
    fmtMoney(d.net_sales),
    fmtMoney(d.cogs),
    fmtMoney(d.gross_profit),
    fmtMoney(d.expenses),
    fmtMoney(d.net_profit),
  ]);

  return buildTabularPdfBytes({
    title: `SAHAR.UZ - Filial Analitik Hisoboti: ${analytics.branch.name}`,
    subtitle: `Davr: ${analytics.period.startDate} .. ${analytics.period.endDate} (Asia/Tashkent) | Kod: ${analytics.branch.code || analytics.branch.id}`,
    summaryLines: [
      `Yalpi savdo: ${fmtMoney(analytics.finance.gross_sales)} | Chegirma: ${fmtMoney(analytics.finance.discounts)} | Qaytarish: ${fmtMoney(analytics.finance.refunds)} | Sof savdo: ${fmtMoney(analytics.finance.net_sales)}`,
      `Tannarx COGS: ${fmtMoney(analytics.finance.cost_of_goods_sold)} (${analytics.finance.cogs_known_coverage_pct}%) | Yalpi foyda: ${fmtMoney(analytics.finance.gross_profit)} | Xarajatlar: ${fmtMoney(analytics.finance.operating_expenses)} | Sof foyda: ${fmtMoney(analytics.finance.net_profit)}`,
      `Buyurtmalar: ${analytics.orders.total_orders} (Yetkazildi: ${analytics.orders.completed_orders}, Kutilmoqda: ${analytics.orders.pending_orders}) | POS: ${analytics.pos_cash_register.total_pos_transactions}`,
    ],
    columns: [
      { header: 'Sana', width: 11 },
      { header: 'Onlayn', width: 7, align: 'right' },
      { header: 'POS', width: 6, align: 'right' },
      { header: 'Yalpi savdo', width: 15, align: 'right' },
      { header: 'Sof savdo', width: 15, align: 'right' },
      { header: 'COGS', width: 14, align: 'right' },
      { header: 'Yalpi foyda', width: 14, align: 'right' },
      { header: 'Xarajat', width: 13, align: 'right' },
      { header: 'Sof foyda', width: 14, align: 'right' },
    ],
    rows,
  });
}


