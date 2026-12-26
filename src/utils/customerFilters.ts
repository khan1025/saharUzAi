/**
 * Shared Real Customer Classification & Filtering Helpers
 * Single source of truth for Dashboard customer count and Admin Customers API.
 */

export type CustomerClassification = 'REAL' | 'STAFF' | 'TEST_OR_DEMO' | 'GUEST_WEB';

export interface CustomerStaffSets {
  adminTelegramIds: Set<string>;
  staffTelegramIds: Set<string>;
  staffPhones: Set<string>;
  orderCustomerIds: Set<string>;
  orderTelegramIds: Set<string>;
}

const STAFF_ROLES = new Set([
  'super_admin',
  'admin',
  'branch_manager',
  'manager',
  'cashier',
  'kassir',
  'courier',
  'kuryer',
  'warehouse_operator',
  'warehouse_manager',
  'accountant',
  'delivery_operator',
  'operator',
  'worker',
  'staff',
]);

export function normalizePhoneKey(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  return digits.length > 9 ? digits.slice(-9) : digits;
}

export function getCustomerTelegramId(c: any): string {
  return String(c?.telegram_user_id ?? c?.telegramId ?? '').trim();
}

export function getCustomerDisplayName(c: any): string {
  return String(c?.name || c?.full_name || c?.firstName || '').trim();
}

export function buildCustomerStaffSets(params: {
  admins?: any[];
  posEmployees?: any[];
  couriers?: any[];
  orders?: any[];
}): CustomerStaffSets {
  const adminTelegramIds = new Set<string>();
  const staffTelegramIds = new Set<string>();
  const staffPhones = new Set<string>();
  const orderCustomerIds = new Set<string>();
  const orderTelegramIds = new Set<string>();

  for (const a of params.admins || []) {
    const tg = String(a?.telegram_id ?? a?.telegramId ?? '').trim();
    if (tg) {
      adminTelegramIds.add(tg);
      staffTelegramIds.add(tg);
    }
    const phone = normalizePhoneKey(a?.phone ?? a?.phone_number);
    if (phone) staffPhones.add(phone);
  }

  for (const e of params.posEmployees || []) {
    const tg = String(e?.telegram_id ?? e?.telegramId ?? '').trim();
    if (tg) staffTelegramIds.add(tg);
    const phone = normalizePhoneKey(e?.phone_number ?? e?.phone);
    if (phone) staffPhones.add(phone);
  }

  for (const k of params.couriers || []) {
    const tg = String(k?.telegram_id ?? k?.telegramId ?? '').trim();
    if (tg) staffTelegramIds.add(tg);
    const phone = normalizePhoneKey(k?.phone ?? k?.phone_number);
    if (phone) staffPhones.add(phone);
  }

  for (const o of params.orders || []) {
    const cid = String(o?.customer_id ?? o?.customerId ?? '').trim();
    if (cid) orderCustomerIds.add(cid);
    const tg = String(o?.telegram_user_id ?? o?.telegramUserId ?? '').trim();
    if (tg) orderTelegramIds.add(tg);
  }

  return {
    adminTelegramIds,
    staffTelegramIds,
    staffPhones,
    orderCustomerIds,
    orderTelegramIds,
  };
}

export function classifyCustomerRecord(
  c: any,
  sets: CustomerStaffSets
): CustomerClassification {
  if (!c) return 'TEST_OR_DEMO';

  const id = String(c.id || '').trim();
  const idLower = id.toLowerCase();
  const role = String(c.role || '').toLowerCase().trim();
  const tgId = getCustomerTelegramId(c);
  const name = getCustomerDisplayName(c);
  const nameLower = name.toLowerCase();
  const phoneKey = normalizePhoneKey(c.phone ?? c.phone_number);

  // 1. Staff / Admin / Courier accounts (never mix with regular customers)
  if (
    STAFF_ROLES.has(role) ||
    c.is_courier === true ||
    c.isCourier === true ||
    (tgId && (sets.adminTelegramIds.has(tgId) || sets.staffTelegramIds.has(tgId))) ||
    (phoneKey && sets.staffPhones.has(phoneKey))
  ) {
    return 'STAFF';
  }

  // 2. Explicit test / demo / synthetic / unauthenticated records
  if (
    c.is_test === true ||
    c.isTest === true ||
    c.is_demo === true ||
    c.isDemo === true ||
    idLower.includes('unauth') ||
    idLower.includes('cust-test') ||
    idLower.includes('cust-demo') ||
    idLower.includes('guest-init') ||
    idLower.includes('guest-anonymous') ||
    idLower === 'guest-local' ||
    idLower.startsWith('test-') ||
    idLower.includes('_test') ||
    idLower.includes('-test') ||
    /\btest\b/i.test(nameLower) ||
    nameLower.includes('qa engineer') ||
    nameLower.includes("noma'lum") ||
    nameLower.includes('noma’lum')
  ) {
    return 'TEST_OR_DEMO';
  }

  // 3. Anonymous unauthenticated web guest stubs (no TG, no phone, placeholder name, no orders)
  const hasOrder =
    (id && sets.orderCustomerIds.has(id)) ||
    (tgId && sets.orderTelegramIds.has(tgId));

  if (
    idLower.startsWith('cust-web-') &&
    !tgId &&
    !phoneKey &&
    !hasOrder &&
    (!nameLower || /^(mehmon|guest|foydalanuvchi)/.test(nameLower))
  ) {
    return 'GUEST_WEB';
  }

  return 'REAL';
}

export function isActiveRealCustomer(c: any, sets: CustomerStaffSets): boolean {
  if (!c) return false;
  if (c.is_archived === true) return false;
  if (c.is_active === false) return false;
  return classifyCustomerRecord(c, sets) === 'REAL';
}

export function customerMatchesOrder(c: any, o: any): boolean {
  if (!c || !o) return false;
  const cid = String(c.id || '').trim();
  const orderCid = String(o.customer_id ?? o.customerId ?? '').trim();
  if (cid && orderCid && cid === orderCid) return true;

  const tgId = getCustomerTelegramId(c);
  const orderTg = String(o.telegram_user_id ?? o.telegramUserId ?? '').trim();
  if (tgId && orderTg && tgId === orderTg) return true;

  return false;
}
