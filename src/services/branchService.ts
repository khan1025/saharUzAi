import { Branch, BranchEligibilityOption, BranchPublicContact, DeliveryType } from '../types';
import { db } from './database';

export const CANONICAL_CHIRCHIQ_BRANCH: Branch = {
  id: 'sahar_store_chirchiq',
  name: 'SAHAR.UZ — Bosh do‘kon (Chirchiq)',
  branch_name: 'SAHAR.UZ — Bosh do‘kon (Chirchiq)',
  nameUz: 'SAHAR.UZ — Bosh do‘kon (Chirchiq)',
  nameRu: 'SAHAR.UZ — Главный магазин (Чирчик)',
  code: 'SHR-001',
  branch_code: 'SHR-001',
  address:
    'Chirchiq shahri, Amir Temur mahallasi, Sahovat ko‘chasi (Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi)',
  full_address:
    'Chirchiq shahri, Amir Temur mahallasi, Sahovat ko‘chasi (Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi)',
  addressUz:
    'Chirchiq shahri, Amir Temur mahallasi, Sahovat ko‘chasi (Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi)',
  addressRu:
    'г. Чирчик, махалля Амира Темура, ул. Саховат (напротив общежития Чирчикского государственного педагогического университета)',
  city: 'Chirchiq',
  district: 'Amir Temur mahallasi',
  landmark: 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi',
  workingHours: '08:00 – 23:00',
  working_hours: '08:00 – 23:00',
  workingHoursUz: 'Har kuni 08:00 – 23:00',
  workingHoursRu: 'Ежедневно 08:00 – 23:00',
  phone: '',
  latitude: 41.47127,
  longitude: 69.57564,
  isActive: true,
  is_active: true,
  is_default_branch: true,
  delivery_enabled: true,
  pickup_enabled: true,
  delivery_radius_km: 15,
  estimatedReadyMinutes: 15,
  estimated_pickup_minutes: 15,
};

export const SAHAR_BRANCHES: Branch[] = [CANONICAL_CHIRCHIQ_BRANCH];

function calculateDistanceKm(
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
  const rawDist = R * c;

  if (rawDist < 0.01) return 0;
  if (rawDist < 1.0) return Number(rawDist.toFixed(2));
  return Number(rawDist.toFixed(1));
}

export const branchService = {
  getAllBranches(includeArchived: boolean = false): Branch[] {
    try {
      const list = db.getBranches(includeArchived);
      if (list && list.length > 0) {
        return list;
      }
    } catch {
      // fallback if db unavailable
    }
    return SAHAR_BRANCHES;
  },

  getActiveBranches(): Branch[] {
    const all = this.getAllBranches(false);
    return all.filter((b) => {
      const isActive = b.is_active !== false && (b as any).isActive !== false;
      const isStatusOk = !b.status || b.status === 'ACTIVE';
      return isActive && isStatusOk;
    });
  },

  getBranchById(id: string): Branch | undefined {
    const all = this.getAllBranches(true);
    return all.find((b) => b.id === id);
  },

  getFixedStoreBranch(): Branch {
    const branches = this.getActiveBranches();
    const defaultBr = branches.find((b) => b.is_default_branch) || branches[0];
    if (defaultBr) return defaultBr;
    const origin = db.getStoreOrigin();
    const settings = db.getSystemSettings();
    return {
      ...CANONICAL_CHIRCHIQ_BRANCH,
      id: origin.id || CANONICAL_CHIRCHIQ_BRANCH.id,
      name: settings.store_name || origin.name || CANONICAL_CHIRCHIQ_BRANCH.name,
      nameUz: settings.store_name || origin.name || CANONICAL_CHIRCHIQ_BRANCH.nameUz,
      address: settings.store_address || origin.fullAddress || CANONICAL_CHIRCHIQ_BRANCH.address,
      addressUz: settings.store_address || origin.fullAddress || CANONICAL_CHIRCHIQ_BRANCH.addressUz,
      phone: settings.support_phone || (settings as any).store_phone || '',
      city: origin.city || CANONICAL_CHIRCHIQ_BRANCH.city,
      district: origin.neighborhood || CANONICAL_CHIRCHIQ_BRANCH.district,
      landmark: origin.landmark || CANONICAL_CHIRCHIQ_BRANCH.landmark,
      latitude: origin.latitude,
      longitude: origin.longitude,
      isActive: true,
    };
  },

  getDefaultBranch(): Branch {
    return this.getFixedStoreBranch();
  },

  getNearestBranch(userLat?: number, userLon?: number, preferredBranchId?: string): Branch {
    const active = this.getActiveBranches();
    if (preferredBranchId) {
      const preferred = active.find((b) => b.id === preferredBranchId);
      if (preferred) return preferred;
    }
    if (active.length <= 1 || userLat === undefined || userLon === undefined) {
      return this.getFixedStoreBranch();
    }

    let nearest = active[0];
    let minDist = Infinity;
    for (const b of active) {
      if (typeof b.latitude !== 'number' || typeof b.longitude !== 'number') continue;
      const d = calculateDistanceKm(b.latitude, b.longitude, userLat, userLon);
      if (d < minDist) {
        minDist = d;
        nearest = b;
      }
    }
    return nearest;
  },

  findBranchForAddress(
    addressOrText?: string | { city?: string; fullAddress?: string; full_address?: string; latitude?: number; longitude?: number },
    latitude?: number,
    longitude?: number
  ): Branch {
    const lat = latitude ?? (typeof addressOrText === 'object' ? addressOrText?.latitude : undefined);
    const lon = longitude ?? (typeof addressOrText === 'object' ? addressOrText?.longitude : undefined);
    return this.getNearestBranch(lat, lon);
  },

  calculateDistanceToBranch(branchId: string, userLat?: number, userLon?: number): number | null {
    if (userLat === undefined || userLon === undefined) return null;
    const branch = this.getBranchById(branchId);
    if (!branch || typeof branch.latitude !== 'number' || typeof branch.longitude !== 'number') return null;
    return calculateDistanceKm(branch.latitude, branch.longitude, userLat, userLon);
  },

  getPublicContact(branch?: Branch | null): BranchPublicContact | null {
    if (!branch) return null;
    const publicPhone = (
      branch.public_contact_phone ||
      branch.manager_phone ||
      branch.phone ||
      branch.phone_number ||
      ''
    ).trim();
    return {
      branchId: branch.id,
      branchName: branch.name || branch.branch_name || 'SAHAR.UZ Filiali',
      managerName: (branch.manager_name || branch.manager || '').trim(),
      publicContactPhone: publicPhone,
      branchPhone: (branch.phone || branch.phone_number || publicPhone || '').trim(),
      fullAddress: (branch.full_address || branch.address || branch.addressUz || '').trim(),
      workingHours: (branch.working_hours || branch.workingHours || '08:00 - 23:00').trim(),
      latitude: branch.latitude,
      longitude: branch.longitude,
    };
  },

  async fetchActiveBranchesFromApi(): Promise<Branch[]> {
    try {
      const res = await fetch('/api/branches');
      const data = await res.json();
      if (data.success && Array.isArray(data.branches) && data.branches.length > 0) {
        return data.branches;
      }
    } catch {}
    return this.getActiveBranches();
  },

  async evaluateEligibleBranchesFromApi(params: {
    fulfillmentType: DeliveryType;
    items: Array<{ product_id: string; quantity: number; name?: string }>;
    customerLat?: number;
    customerLon?: number;
    addressText?: string;
    subtotal?: number;
    deliveryMethod?: string;
  }): Promise<{
    success: boolean;
    autoSelectedBranchId: string | null;
    branches: BranchEligibilityOption[];
    eligibleCount: number;
  }> {
    try {
      const res = await fetch('/api/branches/eligible', {
        signal: AbortSignal.timeout(9000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.branches)) {
        return {
          success: true,
          autoSelectedBranchId: data.autoSelectedBranchId || null,
          branches: data.branches,
          eligibleCount: Number(data.eligibleCount) || 0,
        };
      }
    } catch {}
    const active = this.getActiveBranches();
    const fallbackOptions: BranchEligibilityOption[] = active.map((b) => ({
      branch_id: b.id,
      branch_name: b.name,
      branch_code: b.code,
      full_address: b.full_address || b.address || '',
      working_hours: b.working_hours || b.workingHours || '08:00 - 23:00',
      latitude: b.latitude,
      longitude: b.longitude,
      eligible: params.fulfillmentType === 'PICKUP' ? b.pickup_enabled !== false : b.delivery_enabled !== false,
      reason_code: 'OK',
      delivery_fee: params.fulfillmentType === 'PICKUP' ? 0 : b.delivery_base_fee ?? 10000,
      estimated_minutes: params.fulfillmentType === 'PICKUP' ? b.estimated_pickup_minutes || 15 : b.estimated_delivery_minutes || 30,
      pickup_enabled: b.pickup_enabled !== false,
      delivery_enabled: b.delivery_enabled !== false,
      is_default_branch: b.is_default_branch,
      manager_name: b.manager_name || b.manager || '',
      public_contact_phone: b.public_contact_phone || b.manager_phone || b.phone || '',
      branch_phone: b.phone || '',
    }));
    const firstEligible = fallbackOptions.find((o) => o.eligible);
    return {
      success: true,
      autoSelectedBranchId: firstEligible?.branch_id || null,
      branches: fallbackOptions,
      eligibleCount: fallbackOptions.filter((o) => o.eligible).length,
    };
  },
};
