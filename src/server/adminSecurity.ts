import crypto from 'crypto';
import { db } from '../services/database';
import { AdminUser, AdminSessionRecord } from '../types';

const PASSWORD_SALT = (process.env.AUTH_SALT || 'sahar_uz_super_admin_salt_v1').trim();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CUSTOMER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Lazily resolved runtime secret for signing customer session tokens
let _runtimeCustomerSecret = '';
const revokedCustomerTokens = new Set<string>();

function getCustomerSessionSecret(): string {
  const envSecret = (process.env.CUSTOMER_SESSION_SECRET || process.env.AUTH_SALT || '').trim();
  if (envSecret) return envSecret;

  const settings = db.getSystemSettings() as any;
  if (settings?.customer_session_secret) {
    return String(settings.customer_session_secret);
  }

  if (!_runtimeCustomerSecret) {
    _runtimeCustomerSecret = crypto.randomBytes(32).toString('hex');
    try {
      db.updateSystemSettings({ customer_session_secret: _runtimeCustomerSecret } as any);
    } catch {}
  }
  return _runtimeCustomerSecret;
}

export function hashPassword(plainPassword: string): string {
  return crypto.pbkdf2Sync(plainPassword, PASSWORD_SALT, 10000, 32, 'sha256').toString('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPassword(plainPassword: string, storedHash?: string | null): boolean {
  if (!plainPassword || !storedHash) return false;
  const trimmedStored = String(storedHash).trim();
  if (!trimmedStored) return false;

  // PBKDF2 hex hash comparison (64 hex characters)
  if (/^[a-f0-9]{64}$/i.test(trimmedStored)) {
    const computed = hashPassword(plainPassword);
    return timingSafeEqualStr(computed.toLowerCase(), trimmedStored.toLowerCase());
  }

  // Exact constant-time comparison when an explicit non-hex secret hash was configured via env
  return timingSafeEqualStr(plainPassword, trimmedStored);
}

export function normalizeUsername(u?: string | null): string {
  if (!u) return '';
  return String(u).trim().replace(/^@+/, '').toLowerCase();
}

export function normalizeTelegramId(id?: string | number | null): string {
  if (id === null || id === undefined) return '';
  const cleaned = String(id)
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!cleaned || cleaned === 'undefined' || cleaned === 'null' || cleaned === 'NaN') {
    return '';
  }
  return cleaned;
}

export function getAuthoritativeSuperAdminTelegramId(): string {
  return normalizeTelegramId(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '');
}

export function getAuthoritativeSuperAdminUsername(): string {
  return normalizeUsername(
    String(process.env.SUPER_ADMIN_TELEGRAM_USERNAME || '')
      .trim()
      .replace(/^["']|["']$/g, '')
  );
}

export const SUPER_ADMIN_TELEGRAM_ID = getAuthoritativeSuperAdminTelegramId();
export const SUPER_ADMIN_TELEGRAM_USERNAME = getAuthoritativeSuperAdminUsername();

export function isSuperAdminTelegramId(telegramId?: string | number | null): boolean {
  const configuredId = getAuthoritativeSuperAdminTelegramId();
  const candidateId = normalizeTelegramId(telegramId);
  return Boolean(configuredId && candidateId && candidateId === configuredId);
}

export function isSuperAdminUsername(_u?: string | null): boolean {
  // Security rule: Super Admin is identified strictly by SUPER_ADMIN_ID (Telegram ID), never by username alone.
  return false;
}

export function isAuthorizedSuperAdmin(user?: { username?: string | null; id?: string | number | null; telegram_id?: string | number | null } | null): boolean {
  if (!user) return false;
  return isSuperAdminTelegramId(user.telegram_id ?? user.id);
}

export const SUPER_ADMIN_ALL_PERMISSIONS: AdminUser['permissions'] = [
  '*',
  'dashboard.read',
  'orders.read',
  'orders.update',
  'orders.manage',
  'products.read',
  'products.create',
  'products.update',
  'products.delete',
  'categories.read',
  'categories.create',
  'categories.update',
  'categories.delete',
  'catalog.manage',
  'customers.read',
  'customers.update',
  'delivery.read',
  'delivery.update',
  'statistics.read',
  'admins.read',
  'admins.create',
  'admins.update',
  'admins.delete',
  'permissions.manage',
  'settings.read',
  'settings.update',
  'support_phone.update',
  'security.manage',
  'pricing.read',
  'pricing.update',
  'cost_price.read',
  'cost_price.update',
  'profit.read',
  'pricing.bulk_update',
  'inventory.manage',
  'inventory.alerts.read',
  'inventory.alerts.manage',
  'inventory.alerts.acknowledge',
];

export function buildAuthoritativeSuperAdminUser(params?: {
  telegramId?: string | number | null;
  username?: string | null;
  name?: string | null;
  phone?: string | null;
  lastLogin?: string;
}): AdminUser {
  const authTgId = normalizeTelegramId(params?.telegramId) || getAuthoritativeSuperAdminTelegramId();
  const normUser = normalizeUsername(params?.username);
  return {
    id: 'adm-super',
    username: normUser ? `@${normUser}` : (authTgId || 'super_admin'),
    name: params?.name && params.name.trim() && params.name !== 'Foydalanuvchi' ? params.name.trim() : 'Super Admin',
    phone: params?.phone || db.getSystemSettings()?.support_phone || '',
    role: 'super_admin',
    branch: 'Bosh do‘kon',
    status: 'Faol',
    is_active: true,
    telegram_id: authTgId || undefined,
    permissions: [...SUPER_ADMIN_ALL_PERMISSIONS],
    ...(params?.lastLogin ? { last_login: params.lastLogin } : {}),
  };
}

export function isEnvTelegramAdmin(telegramId?: string | number | null, username?: string | null): boolean {
  const idStr = normalizeTelegramId(telegramId).toLowerCase();
  const normUser = normalizeUsername(username);
  if (!idStr && !normUser) return false;
  return (process.env.TELEGRAM_ADMIN_IDS || '')
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().replace(/^@+/, '').toLowerCase())
    .filter(Boolean)
    .some((entry) => (idStr && entry === idStr) || (normUser && entry === normUser));
}

export function getAuthoritativeSuperAdminLogin(): string {
  const envLogin = (process.env.SUPER_ADMIN_LOGIN || '').trim();
  if (envLogin) return envLogin;
  const dbLogin = (db.getSystemSettings()?.super_admin_login || '').trim();
  if (dbLogin) return dbLogin;
  return getAuthoritativeSuperAdminTelegramId();
}

export function getSuperAdminPasswordHash(): string {
  const envHash = (process.env.SUPER_ADMIN_PASSWORD_HASH || '').trim();
  if (envHash) return envHash;
  const dbHash = (db.getSystemSettings()?.super_admin_password_hash || '').trim();
  return dbHash;
}

export interface AuthChallengeResult {
  isSuperAdminTelegram: boolean;
  configured: boolean;
}

export function checkSuperAdminEligibility(params?: { telegramId?: string | number; username?: string } | string | number): AuthChallengeResult {
  const authoritativeId = getAuthoritativeSuperAdminTelegramId();
  let inputId = '';

  if (params && typeof params === 'object') {
    inputId = normalizeTelegramId(params.telegramId);
  } else if (typeof params === 'string' || typeof params === 'number') {
    inputId = normalizeTelegramId(params);
  }

  const isSuperAdminTelegram = Boolean(authoritativeId && inputId && inputId === authoritativeId);

  return {
    isSuperAdminTelegram,
    configured: Boolean(authoritativeId),
  };
}

// ========================================================
// --- SIGNED CUSTOMER SESSION TOKENS (Anti-IDOR) ---
// ========================================================

export function createCustomerSessionToken(customerId: string, telegramId?: string): string {
  const payloadObj = {
    cid: customerId,
    tg: telegramId ? String(telegramId).trim() : undefined,
    iat: Date.now(),
    exp: Date.now() + CUSTOMER_SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getCustomerSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `sahar_cust_v1.${payloadB64}.${sig}`;
}

export function verifyCustomerSessionToken(token?: string | null): {
  valid: boolean;
  customerId?: string;
  telegramId?: string;
  issuedAt?: number;
} {
  if (!token || typeof token !== 'string') return { valid: false };
  const trimmed = token.trim();
  if (!trimmed.startsWith('sahar_cust_v1.') || revokedCustomerTokens.has(trimmed)) {
    return { valid: false };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) return { valid: false };

  const payloadB64 = parts[1];
  const sig = parts[2];

  const expectedSig = crypto
    .createHmac('sha256', getCustomerSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  if (!timingSafeEqualStr(sig, expectedSig)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed?.cid || typeof parsed.cid !== 'string') return { valid: false };
    if (parsed.exp && Date.now() > Number(parsed.exp)) return { valid: false };
    return {
      valid: true,
      customerId: parsed.cid,
      telegramId: parsed.tg ? String(parsed.tg) : undefined,
      issuedAt: parsed.iat,
    };
  } catch {
    return { valid: false };
  }
}

export function revokeCustomerSessionToken(token?: string | null): void {
  if (token && typeof token === 'string' && token.trim()) {
    revokedCustomerTokens.add(token.trim());
  }
}

export interface AdminLoginResult {
  success: boolean;
  token?: string;
  user?: AdminUser;
  expiresAt?: string;
  error?: string;
}

const activeSessions = new Map<string, AdminSessionRecord>();

export type AppRole =
  | 'super_admin'
  | 'admin'
  | 'branch_manager'
  | 'accountant'
  | 'warehouse_operator'
  | 'warehouse_manager'
  | 'delivery_operator'
  | 'operator'
  | 'cashier'
  | 'courier';

export function normalizeRole(role?: string | null): string {
  if (!role) return '';
  const r = String(role).trim().toLowerCase();
  if (r === 'kassir') return 'cashier';
  if (r === 'omborchi' || r === 'warehouse') return 'warehouse_manager';
  if (r === 'ombor_operatori') return 'warehouse_operator';
  if (r === 'buxgalter') return 'accountant';
  if (r === 'manager') return 'branch_manager';
  return r;
}

export function isSuperAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === 'super_admin';
}

export function isAdminRole(role?: string | null): boolean {
  const r = normalizeRole(role);
  return r === 'admin' || r === 'super_admin' || r === 'branch_manager';
}

export function isCashierRole(role?: string | null): boolean {
  return normalizeRole(role) === 'cashier';
}

export function canRoleAccessAdminEngine(role?: string | null): boolean {
  const r = normalizeRole(role);
  return (
    r === 'super_admin' ||
    r === 'admin' ||
    r === 'branch_manager' ||
    r === 'accountant' ||
    r === 'warehouse_operator' ||
    r === 'warehouse_manager' ||
    r === 'delivery_operator'
  );
}

export function revokeAdminSessionsByAdminId(adminId: string): void {
  for (const [token, session] of activeSessions.entries()) {
    if (session.admin_id === adminId) {
      session.is_valid = false;
      activeSessions.delete(token);
      try {
        db.revokeAdminSession(token);
      } catch {}
    }
  }
}

export function syncAdminSessionRole(adminId: string, newRole: string): void {
  const norm = normalizeRole(newRole);
  for (const session of activeSessions.values()) {
    if (session.admin_id === adminId) {
      session.role = norm;
    }
  }
}

export function createAdminSession(user: AdminUser, telegramId?: string): { token: string; expiresAt: string } {
  const token = `sahar_adm_${crypto.randomBytes(24).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  const sessionRecord: AdminSessionRecord = {
    session_token: token,
    admin_id: user.id,
    username: user.username,
    role: normalizeRole(user.role),
    telegram_id: telegramId || user.telegram_id,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    is_valid: true,
  };

  activeSessions.set(token, sessionRecord);
  try {
    db.insertAdminSession(sessionRecord);
  } catch (err) {
    console.warn('[AdminSecurity] Session DB persist warning:', err);
  }

  db.insertAuditLog({
    admin_id: user.id,
    admin_name: user.name,
    admin_role: normalizeRole(user.role),
    action: 'login',
    details: `${user.name} (${user.role}) tizimga kirdi`,
    session_id: token.substring(0, 16),
  });

  return { token, expiresAt };
}

export function validateSessionToken(token?: string): { valid: boolean; user?: AdminUser; session?: AdminSessionRecord } {
  if (!token) return { valid: false };

  let session = activeSessions.get(token);
  if (!session) {
    try {
      const dbSessions = db.getAdminSessions();
      const foundInDb = dbSessions.find((s) => s.session_token === token);
      if (foundInDb && foundInDb.is_valid && new Date(foundInDb.expires_at).getTime() >= Date.now()) {
        session = foundInDb;
        activeSessions.set(token, session);
      } else {
        return { valid: false };
      }
    } catch {
      return { valid: false };
    }
  }

  if (!session.is_valid || new Date(session.expires_at).getTime() < Date.now()) {
    activeSessions.delete(token);
    try {
      db.revokeAdminSession(token);
    } catch {}
    return { valid: false };
  }

  const configuredSuperId = getAuthoritativeSuperAdminTelegramId();
  const sessionTgId = normalizeTelegramId(session.telegram_id);

  // Authoritative rule: If session belongs to SUPER_ADMIN_ID, always resolve as Super Admin with full permissions
  if (sessionTgId && isSuperAdminTelegramId(sessionTgId)) {
    session.role = 'super_admin';
    const superAdminUser = buildAuthoritativeSuperAdminUser({
      telegramId: sessionTgId,
      username: session.username,
      lastLogin: session.created_at,
    });
    return { valid: true, user: superAdminUser, session };
  }

  if (normalizeRole(session.role) === 'super_admin') {
    // Security rule: If SUPER_ADMIN_ID is configured and session has a DIFFERENT Telegram ID, revoke it immediately
    if (configuredSuperId && sessionTgId && sessionTgId !== configuredSuperId) {
      activeSessions.delete(token);
      try {
        db.revokeAdminSession(token);
      } catch {}
      return { valid: false };
    }
    const superAdminUser = buildAuthoritativeSuperAdminUser({
      telegramId: sessionTgId || configuredSuperId || undefined,
      username: session.username,
      lastLogin: session.created_at,
    });
    return { valid: true, user: superAdminUser, session };
  }

  if (session.admin_id && session.admin_id.startsWith('adm-env-')) {
    const tgId = normalizeTelegramId(session.telegram_id || session.admin_id.replace('adm-env-', ''));
    if (
      db.isRevokedAdmin(session.admin_id) ||
      (tgId && db.isRevokedAdmin(tgId)) ||
      !isEnvTelegramAdmin(tgId, session.username)
    ) {
      activeSessions.delete(token);
      try {
        db.revokeAdminSession(token);
      } catch {}
      return { valid: false };
    }
    const cleanSessUsername = normalizeUsername(session.username);
    const matchedDbAdmin = db.getAdmins().find(
      (a) =>
        !db.isRevokedAdmin(a.id) &&
        a.is_active !== false &&
        a.status !== 'Nofaol' &&
        ((tgId && normalizeTelegramId(a.telegram_id) === tgId) ||
          (cleanSessUsername && normalizeUsername(a.username) === cleanSessUsername))
    );
    if (matchedDbAdmin) {
      let safeRole = normalizeRole(matchedDbAdmin.role);
      if (safeRole === 'super_admin' && !isSuperAdminTelegramId(tgId)) {
        safeRole = 'admin';
      }
      return {
        valid: true,
        user: {
          ...matchedDbAdmin,
          role: safeRole as AdminUser['role'],
          is_env_admin: true,
          last_login: session.created_at,
        },
        session,
      };
    }
    const envAdminUser: AdminUser = {
      id: session.admin_id,
      username: session.username || tgId,
      name: 'Administrator',
      phone: '',
      role: 'admin',
      is_env_admin: true,
      assigned_branch_ids: [],
      status: 'Faol',
      is_active: true,
      telegram_id: tgId,
      permissions: ['dashboard.read', 'orders.read', 'orders.update', 'products.read', 'inventory.manage'],
      last_login: session.created_at,
    };
    return { valid: true, user: envAdminUser, session };
  }

  const admin = db.getAdminById(session.admin_id);
  if (!admin || admin.is_active === false || admin.status === 'Nofaol') {
    activeSessions.delete(token);
    try {
      db.revokeAdminSession(token);
    } catch {}
    return { valid: false };
  }

  if (db.isRevokedAdmin(admin.id) || (admin.telegram_id && db.isRevokedAdmin(admin.telegram_id))) {
    activeSessions.delete(token);
    try {
      db.revokeAdminSession(token);
    } catch {}
    return { valid: false };
  }

  // Prevent accidental super_admin elevation from a DB record when SUPER_ADMIN_ID is configured for someone else
  let resolvedRole = normalizeRole(admin.role);
  if (resolvedRole === 'super_admin' && configuredSuperId && !isSuperAdminTelegramId(admin.telegram_id)) {
    resolvedRole = 'admin';
  }

  if (resolvedRole && session.role !== resolvedRole) {
    session.role = resolvedRole;
  }

  return {
    valid: true,
    user: resolvedRole !== normalizeRole(admin.role) ? { ...admin, role: resolvedRole as AdminUser['role'] } : admin,
    session,
  };
}

export function revokeSessionToken(token?: string): boolean {
  if (!token) return false;
  const session = activeSessions.get(token);
  if (session) {
    session.is_valid = false;
    activeSessions.delete(token);
    try {
      db.revokeAdminSession(token);
    } catch {}
    db.insertAuditLog({
      admin_id: session.admin_id,
      admin_name: session.username,
      admin_role: session.role,
      action: 'logout',
      details: 'Administrator tizimdan chiqdi',
      session_id: token.substring(0, 16),
    });
    return true;
  }
  try {
    return db.revokeAdminSession(token);
  } catch {
    return false;
  }
}

export function warmUpAdminSessionsFromDb(): void {
  try {
    const dbSessions = db.getAdminSessions();
    const now = Date.now();
    let count = 0;
    for (const s of dbSessions) {
      if (s.is_valid && new Date(s.expires_at).getTime() >= now) {
        activeSessions.set(s.session_token, s);
        count++;
      }
    }
    if (count > 0) {
      console.log(`[AdminSecurity] Warmed up ${count} active admin session(s) from persistent database`);
    }
  } catch (err) {
    console.warn('[AdminSecurity] Session warm-up warning:', err);
  }
}
