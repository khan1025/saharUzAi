/**
 * SAHAR.UZ — Professional Employee-Based POS Authentication, Session & RBAC Service
 *
 * Security guarantees:
 * - Individual employee PINs hashed with bcryptjs (cost factor 10), never stored or returned in plaintext.
 * - 5 consecutive failed PIN attempts trigger a 5-minute temporary lock persisted on the employee record.
 * - POS sessions are persisted server-side with SHA-256 hashed opaque tokens (never trusting client employee_id).
 * - 2-minute inactivity timeout transitions sessions to LOCKED on the backend, blocking sales/mutations with HTTP 423.
 * - PIN change, deactivation, or blocking immediately revokes all active/locked POS sessions for that employee.
 * - Immutable append-only audit logging for all POS authentication, session, sale, refund, and employee actions.
 */

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from '../services/database';
import { getTashkentDateString } from '../utils/tashkentDate';
import {
  isPseudoGlobalBranchLabel,
  resolveAssignedBranchIdsForUser,
  resolveCanonicalBranchId,
} from './branchContextMiddleware';
import type {
  AdminUser,
  PosAuditAction,
  PosAuditLogEntry,
  PosEmployee,
  PosEmployeePermissions,
  PosEmployeePublic,
  PosEmployeeRole,
  PosEmployeeSession,
  PosEmployeeStatus,
} from '../types';

export const POS_INACTIVITY_LOCK_MS = 2 * 60 * 1000; // 2 minutes
export const POS_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
export const POS_PIN_MAX_FAILED_ATTEMPTS = 5;
export const POS_PIN_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes
const BCRYPT_ROUNDS = 10;

export const POS_ROLE_DEFAULT_PERMISSIONS: Record<PosEmployeeRole, PosEmployeePermissions> = {
  CASHIER: {
    can_sell: true,
    can_refund: false,
    can_cancel_sale: false,
    can_apply_discount: false,
    can_edit_kg_price: true,
    can_view_reports: false,
    can_manage_shifts: true,
    can_manage_employees: false,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  SENIOR_CASHIER: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_edit_kg_price: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: false,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  MANAGER: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_edit_kg_price: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: true,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  SUPER_ADMIN: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_edit_kg_price: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: true,
    can_view_all_branches: true,
    can_reprint_receipt: true,
  },
};

export function normalizePosEmployeeRole(raw?: string): PosEmployeeRole {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'SUPER_ADMIN' || val === 'SUPERADMIN') return 'SUPER_ADMIN';
  if (val === 'MANAGER' || val === 'BRANCH_MANAGER' || val === 'ADMIN') return 'MANAGER';
  if (val === 'SENIOR_CASHIER' || val === 'KATTA_KASSIR') return 'SENIOR_CASHIER';
  return 'CASHIER';
}

export function normalizePosEmployeeStatus(raw?: string): PosEmployeeStatus {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'INACTIVE') return 'INACTIVE';
  if (val === 'BLOCKED') return 'BLOCKED';
  return 'ACTIVE';
}

export function buildPermissionsForRole(
  role: PosEmployeeRole,
  overrides?: Partial<PosEmployeePermissions> | null
): PosEmployeePermissions {
  const base = POS_ROLE_DEFAULT_PERMISSIONS[role] || POS_ROLE_DEFAULT_PERMISSIONS.CASHIER;
  if (!overrides || typeof overrides !== 'object') return { ...base };
  return {
    can_sell: overrides.can_sell !== undefined ? Boolean(overrides.can_sell) : base.can_sell,
    can_refund: overrides.can_refund !== undefined ? Boolean(overrides.can_refund) : base.can_refund,
    can_cancel_sale: overrides.can_cancel_sale !== undefined ? Boolean(overrides.can_cancel_sale) : base.can_cancel_sale,
    can_apply_discount: overrides.can_apply_discount !== undefined ? Boolean(overrides.can_apply_discount) : base.can_apply_discount,
    can_edit_kg_price: overrides.can_edit_kg_price !== undefined ? Boolean(overrides.can_edit_kg_price) : base.can_edit_kg_price,
    can_view_reports: overrides.can_view_reports !== undefined ? Boolean(overrides.can_view_reports) : base.can_view_reports,
    can_manage_shifts: overrides.can_manage_shifts !== undefined ? Boolean(overrides.can_manage_shifts) : base.can_manage_shifts,
    can_manage_employees:
      role === 'CASHIER' || role === 'SENIOR_CASHIER'
        ? false
        : overrides.can_manage_employees !== undefined
        ? Boolean(overrides.can_manage_employees)
        : base.can_manage_employees,
    can_view_all_branches:
      role === 'SUPER_ADMIN'
        ? true
        : false,
    can_reprint_receipt:
      overrides.can_reprint_receipt !== undefined ? Boolean(overrides.can_reprint_receipt) : base.can_reprint_receipt,
  };
}

export function validatePinFormat(pin: unknown): { valid: boolean; cleanPin: string; error?: string } {
  const cleanPin = String(pin ?? '').trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    return { valid: false, cleanPin: '', error: 'PIN-kod 4 dan 6 tagacha raqamdan iborat bo‘lishi kerak' };
  }
  return { valid: true, cleanPin };
}

export function hashEmployeePin(plainPin: string): string {
  return bcrypt.hashSync(plainPin, BCRYPT_ROUNDS);
}

export function verifyEmployeePinHash(plainPin: string, pinHash: string): boolean {
  if (!plainPin || !pinHash) return false;
  try {
    return bcrypt.compareSync(plainPin, pinHash);
  } catch {
    return false;
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): string {
  return `sahar_pos_emp_${crypto.randomBytes(32).toString('hex')}`;
}

export function isPinTemporarilyLocked(emp: PosEmployee, nowMs: number = Date.now()): { locked: boolean; retryAfterSeconds: number } {
  if (!emp.pin_locked_until) return { locked: false, retryAfterSeconds: 0 };
  const untilMs = new Date(emp.pin_locked_until).getTime();
  if (!Number.isFinite(untilMs) || untilMs <= nowMs) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  return {
    locked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((untilMs - nowMs) / 1000)),
  };
}

export function recordPosAudit(params: {
  actor_employee_id: string;
  actor_name?: string;
  actor_role?: string;
  branch_id: string;
  branch_name?: string;
  action: PosAuditAction;
  target_id?: string;
  metadata?: Record<string, any>;
}): PosAuditLogEntry {
  const branchObj = params.branch_id ? db.getBranchById(params.branch_id) : undefined;
  const safeMeta = params.metadata ? sanitizeMetadataForAudit(params.metadata) : undefined;
  const entry: PosAuditLogEntry = {
    id: `pos-aud-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    actor_employee_id: params.actor_employee_id || 'system',
    actor_name: params.actor_name,
    actor_role: params.actor_role,
    branch_id: params.branch_id || '',
    branch_name: params.branch_name || branchObj?.name || '',
    action: params.action,
    target_id: params.target_id,
    timestamp: new Date().toISOString(),
    metadata: safeMeta,
  };
  return db.insertPosAuditLog(entry);
}

function sanitizeMetadataForAudit(meta: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lk = k.toLowerCase();
    if (lk.includes('pin') && lk !== 'pin_locked_until' && lk !== 'failed_pin_attempts') continue;
    if (lk.includes('password') || lk.includes('secret') || lk.includes('token')) continue;
    out[k] = v;
  }
  return out;
}

export function sanitizeEmployeePublic(
  emp: PosEmployee,
  options?: { includeStats?: boolean }
): PosEmployeePublic {
  const { pin_hash: _stripped, ...rest } = emp;
  const branchObj = emp.branch_id ? db.getBranchById(emp.branch_id) : undefined;
  const lockInfo = isPinTemporarilyLocked(emp);
  const result: PosEmployeePublic = {
    ...rest,
    branch_name: branchObj?.name || emp.branch_name || '',
    has_pin: Boolean(emp.pin_hash),
    is_pin_temporarily_locked: lockInfo.locked,
  };

  if (options?.includeStats) {
    const todayStr = getTashkentDateString();
    const allSales = db.getOfflineSales();
    let todaySalesCount = 0;
    let todayRevenue = 0;
    for (const s of allSales) {
      if (s.status === 'CANCELLED') continue;
      const saleEmpId = s.employee_id || s.cashierId;
      if (saleEmpId !== emp.employee_id) continue;
      const saleDate = s.business_date || getTashkentDateString(s.device_created_at || s.createdAt);
      if (saleDate === todayStr) {
        todaySalesCount += 1;
        todayRevenue += Number(s.netPaidAmount ?? s.totalAmount ?? 0);
      }
    }
    result.today_sales_count = todaySalesCount;
    result.today_revenue = todayRevenue;

    const activeSess = db
      .getPosSessions()
      .find((s) => s.employee_id === emp.employee_id && (s.session_status === 'ACTIVE' || s.session_status === 'LOCKED'));
    result.active_session_status = activeSess ? activeSess.session_status : null;
  }

  return result;
}

export function sanitizeSessionForClient(session: PosEmployeeSession) {
  const { session_token_hash: _stripped, ...rest } = session;
  return rest;
}

export function canEmployeeAccessBranch(emp: PosEmployee, targetBranchId: string): boolean {
  const cleanTarget = String(targetBranchId || '').trim();
  if (!cleanTarget || isPseudoGlobalBranchLabel(cleanTarget)) return false;
  const canonicalTarget = resolveCanonicalBranchId(cleanTarget);
  if (!canonicalTarget) return false;
  if (emp.role === 'SUPER_ADMIN') return true;
  // Security: can_view_all_branches must NEVER bypass cashier/senior_cashier/manager branch restriction
  const assignedIds = resolveAssignedBranchIdsForUser(emp);
  return assignedIds.includes(canonicalTarget);
}

export function revokeAllSessionsForEmployee(employeeId: string, reason: string): number {
  const sessions = db.getPosSessions();
  const nowIso = new Date().toISOString();
  let count = 0;
  for (const s of sessions) {
    if (s.employee_id === employeeId && (s.session_status === 'ACTIVE' || s.session_status === 'LOCKED')) {
      s.session_status = 'ENDED';
      s.ended_at = nowIso;
      s.lock_reason = reason;
      db.upsertPosSession(s);
      count += 1;
    }
  }
  return count;
}

export function authenticatePosEmployeeLogin(params: {
  employee_id: string;
  pin: string;
  branch_id: string;
  register_id?: string;
  device_info?: string;
}): {
  success: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  retry_after_seconds?: number;
  remaining_attempts?: number;
  token?: string;
  employee?: PosEmployeePublic;
  session?: Omit<PosEmployeeSession, 'session_token_hash'>;
} {
  const empId = String(params.employee_id || '').trim();
  const branchId = String(params.branch_id || '').trim();
  const pinCheck = validatePinFormat(params.pin);

  if (!empId) {
    return { success: false, statusCode: 400, code: 'EMPLOYEE_REQUIRED', error: 'Xodimni tanlang' };
  }
  if (!pinCheck.valid) {
    return { success: false, statusCode: 400, code: 'INVALID_PIN_FORMAT', error: pinCheck.error };
  }

  const emp = db.getPosEmployeeById(empId);
  if (!emp) {
    recordPosAudit({
      actor_employee_id: empId,
      branch_id: branchId,
      action: 'LOGIN_FAILED',
      target_id: empId,
      metadata: { reason: 'employee_not_found' },
    });
    return { success: false, statusCode: 401, code: 'INVALID_CREDENTIALS', error: 'Xodim topilmadi yoki PIN-kod noto‘g‘ri' };
  }

  // 1. Check employee status (BLOCKED / INACTIVE cannot log in)
  if (emp.status !== 'ACTIVE') {
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: branchId || emp.branch_id,
      action: 'LOGIN_FAILED',
      target_id: emp.employee_id,
      metadata: { reason: `account_${String(emp.status || 'inactive').toLowerCase()}` },
    });
    return {
      success: false,
      statusCode: 403,
      code: emp.status === 'BLOCKED' ? 'EMPLOYEE_BLOCKED' : 'EMPLOYEE_INACTIVE',
      error:
        emp.status === 'BLOCKED'
          ? 'Sizning xodim akkauntingiz bloklangan. Administratorga murojaat qiling.'
          : 'Sizning xodim akkauntingiz faol emas.',
    };
  }

  // 2. Check cross-branch authorization (fail-closed, zero default/global fallback)
  if (branchId && isPseudoGlobalBranchLabel(branchId)) {
    return {
      success: false,
      statusCode: 400,
      code: 'BRANCH_SELECTION_REQUIRED',
      error: 'Kassaga kirish uchun aniq filial tanlanishi shart',
    };
  }
  let effectiveBranchId = '';
  if (branchId) {
    const resolvedReq = resolveCanonicalBranchId(branchId);
    if (!resolvedReq) {
      return {
        success: false,
        statusCode: 400,
        code: 'INVALID_BRANCH_ID',
        error: 'Ko‘rsatilgan filial bazada topilmadi',
      };
    }
    effectiveBranchId = resolvedReq;
  } else {
    const empBranches = resolveAssignedBranchIdsForUser(emp);
    effectiveBranchId = empBranches[0] || '';
  }

  if (!effectiveBranchId || !canEmployeeAccessBranch(emp, effectiveBranchId)) {
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: effectiveBranchId || emp.branch_id || '',
      action: 'LOGIN_FAILED',
      target_id: emp.employee_id,
      metadata: { reason: 'unauthorized_branch', employee_branch_id: emp.branch_id, requested_branch_id: effectiveBranchId || branchId },
    });
    return {
      success: false,
      statusCode: 403,
      code: 'BRANCH_FORBIDDEN',
      error: 'Siz ushbu filial kassasiga kirish huquqiga ega emassiz.',
    };
  }

  // 3. Check 5-minute temporary lockout
  const lockStatus = isPinTemporarilyLocked(emp);
  if (lockStatus.locked) {
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: effectiveBranchId,
      action: 'LOGIN_FAILED',
      target_id: emp.employee_id,
      metadata: { reason: 'pin_temporarily_locked', retry_after_seconds: lockStatus.retryAfterSeconds },
    });
    return {
      success: false,
      statusCode: 429,
      code: 'PIN_LOCKED_OUT',
      retry_after_seconds: lockStatus.retryAfterSeconds,
      error: `5 marta noto‘g‘ri PIN kiritildi. ${Math.ceil(lockStatus.retryAfterSeconds / 60)} daqiqadan so‘ng (${lockStatus.retryAfterSeconds} soniya) qayta urining.`,
    };
  }

  // 4. Verify bcrypt PIN hash
  const pinValid = verifyEmployeePinHash(pinCheck.cleanPin, emp.pin_hash);
  if (!pinValid) {
    const nextFailed = (emp.failed_pin_attempts || 0) + 1;
    const nowMs = Date.now();
    emp.failed_pin_attempts = nextFailed;
    if (nextFailed >= POS_PIN_MAX_FAILED_ATTEMPTS) {
      emp.pin_locked_until = new Date(nowMs + POS_PIN_LOCKOUT_MS).toISOString();
      emp.failed_pin_attempts = 0;
    }
    emp.updated_at = new Date(nowMs).toISOString();
    db.upsertPosEmployee(emp);

    const lockedNow = nextFailed >= POS_PIN_MAX_FAILED_ATTEMPTS;
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: effectiveBranchId,
      action: 'LOGIN_FAILED',
      target_id: emp.employee_id,
      metadata: {
        reason: lockedNow ? 'wrong_pin_lockout_triggered' : 'wrong_pin',
        failed_pin_attempts: nextFailed,
        pin_locked_until: emp.pin_locked_until || null,
      },
    });

    if (lockedNow) {
      return {
        success: false,
        statusCode: 429,
        code: 'PIN_LOCKED_OUT',
        retry_after_seconds: Math.ceil(POS_PIN_LOCKOUT_MS / 1000),
        remaining_attempts: 0,
        error: '5 marta noto‘g‘ri PIN kiritildi. Akkaunt 5 daqiqaga vaqtincha bloklandi.',
      };
    }

    const remaining = Math.max(0, POS_PIN_MAX_FAILED_ATTEMPTS - nextFailed);
    return {
      success: false,
      statusCode: 401,
      code: 'WRONG_PIN',
      remaining_attempts: remaining,
      error: `Noto‘g‘ri PIN-kod. Qolgan urinishlar: ${remaining}`,
    };
  }

  // 5. Success — reset failed attempts, create persistent POS session
  const nowIso = new Date().toISOString();
  emp.failed_pin_attempts = 0;
  emp.pin_locked_until = null;
  emp.last_login_at = nowIso;
  emp.updated_at = nowIso;
  db.upsertPosEmployee(emp);

  const branchObj = db.getBranchById(effectiveBranchId);
  const branchRealRegister = String((branchObj as any)?.cash_register_name || '').trim();
  const resolvedRegister =
    String(params.register_id || '').trim() ||
    (Array.isArray(emp.assigned_registers) && emp.assigned_registers.find((r) => String(r || '').trim())) ||
    branchRealRegister ||
    '';

  const rawToken = generateSessionToken();
  const session: PosEmployeeSession = {
    session_id: `possess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    session_token_hash: hashSessionToken(rawToken),
    employee_id: emp.employee_id,
    employee_name_snapshot: emp.full_name,
    employee_role: emp.role,
    employee_position: emp.position,
    branch_id: effectiveBranchId,
    branch_name_snapshot: branchObj?.name || emp.branch_name || 'SAHAR.UZ',
    branch_address_snapshot: (branchObj as any)?.full_address || branchObj?.address || '',
    register_id: resolvedRegister,
    started_at: nowIso,
    last_activity_at: nowIso,
    locked_at: null,
    ended_at: null,
    session_status: 'ACTIVE',
    lock_reason: null,
    device_info: params.device_info ? String(params.device_info).slice(0, 180) : undefined,
  };
  db.upsertPosSession(session);

  recordPosAudit({
    actor_employee_id: emp.employee_id,
    actor_name: emp.full_name,
    actor_role: emp.role,
    branch_id: effectiveBranchId,
    branch_name: session.branch_name_snapshot,
    action: 'LOGIN_SUCCESS',
    target_id: session.session_id,
    metadata: { register_id: resolvedRegister },
  });

  return {
    success: true,
    token: rawToken,
    employee: sanitizeEmployeePublic(emp),
    session: sanitizeSessionForClient(session),
  };
}

export function validatePosSessionToken(
  rawToken: string,
  options?: { touchActivity?: boolean; nowMs?: number }
): {
  valid: boolean;
  status: 'ACTIVE' | 'LOCKED' | 'EXPIRED' | 'ENDED' | 'NOT_FOUND' | 'EMPLOYEE_DISABLED' | 'BRANCH_REVOKED';
  mutated?: boolean;
  session?: PosEmployeeSession;
  employee?: PosEmployee;
  error?: string;
  code?: string;
} {
  if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) {
    return { valid: false, status: 'NOT_FOUND', mutated: false, code: 'POS_SESSION_MISSING', error: 'Kassa sessiyasi topilmadi' };
  }

  const tokenHash = hashSessionToken(rawToken.trim());
  const session = db.getPosSessionByTokenHash(tokenHash);
  if (!session) {
    return { valid: false, status: 'NOT_FOUND', mutated: false, code: 'POS_SESSION_INVALID', error: 'Kassa sessiyasi yaroqsiz' };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const emp = db.getPosEmployeeById(session.employee_id);
  if (!emp || emp.status !== 'ACTIVE') {
    let mutated = false;
    if (session.session_status === 'ACTIVE' || session.session_status === 'LOCKED') {
      session.session_status = 'ENDED';
      session.ended_at = new Date(nowMs).toISOString();
      session.lock_reason = 'employee_disabled';
      db.upsertPosSession(session);
      mutated = true;
    }
    return {
      valid: false,
      status: 'EMPLOYEE_DISABLED',
      mutated,
      session,
      code: 'EMPLOYEE_DISABLED',
      error: 'Xodim akkaunti faol emas yoki bloklangan',
    };
  }

  if (session.session_status === 'ENDED') {
    if (session.lock_reason === 'branch_revoked' || session.lock_reason === 'branch_changed') {
      return {
        valid: false,
        status: 'BRANCH_REVOKED',
        mutated: false,
        session,
        employee: emp,
        code: 'POS_SESSION_BRANCH_REVOKED',
        error: 'Sizning ushbu filial kassasiga ruxsatingiz bekor qilingan. Qayta kiring.',
      };
    }
    return { valid: false, status: 'ENDED', mutated: false, session, employee: emp, code: 'POS_SESSION_ENDED', error: 'Kassa sessiyasi yakunlangan' };
  }

  if (session.session_status === 'EXPIRED') {
    return { valid: false, status: 'EXPIRED', mutated: false, session, employee: emp, code: 'POS_SESSION_EXPIRED', error: 'Kassa sessiyasi muddati tugagan' };
  }

  // Enforce dynamic branch revocation check on active/locked POS sessions (idempotent once transitioned to ENDED)
  if (!canEmployeeAccessBranch(emp, session.branch_id)) {
    session.session_status = 'ENDED';
    session.ended_at = new Date(nowMs).toISOString();
    session.lock_reason = 'branch_revoked';
    db.upsertPosSession(session);
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'SESSION_BRANCH_REVOKED',
      target_id: session.session_id,
      metadata: {
        reason: 'branch_revoked',
        session_branch_id: session.branch_id,
        employee_branch_id: emp.branch_id,
        assigned_branch_ids: emp.assigned_branch_ids || [],
      },
    });
    return {
      valid: false,
      status: 'BRANCH_REVOKED',
      mutated: true,
      session,
      employee: emp,
      code: 'POS_SESSION_BRANCH_REVOKED',
      error: 'Sizning ushbu filial kassasiga ruxsatingiz bekor qilingan. Qayta kiring.',
    };
  }

  const startedMs = new Date(session.started_at).getTime();
  if (Number.isFinite(startedMs) && nowMs - startedMs > POS_SESSION_MAX_AGE_MS) {
    session.session_status = 'EXPIRED';
    session.ended_at = new Date(nowMs).toISOString();
    db.upsertPosSession(session);
    return { valid: false, status: 'EXPIRED', mutated: true, session, employee: emp, code: 'POS_SESSION_EXPIRED', error: 'Kassa sessiyasi muddati tugagan' };
  }

  if (session.session_status === 'LOCKED') {
    return {
      valid: false,
      status: 'LOCKED',
      mutated: false,
      session,
      employee: emp,
      code: 'POS_SESSION_LOCKED',
      error: 'Kassa bloklangan. Davom etish uchun PIN-kodingizni kiriting.',
    };
  }

  // Enforce 2-minute inactivity auto-lock on the backend!
  const lastActMs = new Date(session.last_activity_at).getTime();
  if (Number.isFinite(lastActMs) && nowMs - lastActMs >= POS_INACTIVITY_LOCK_MS) {
    session.session_status = 'LOCKED';
    session.locked_at = new Date(nowMs).toISOString();
    session.lock_reason = 'inactivity_timeout';
    db.upsertPosSession(session);
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'SESSION_LOCKED',
      target_id: session.session_id,
      metadata: { reason: 'inactivity_timeout', idle_ms: nowMs - lastActMs },
    });
    return {
      valid: false,
      status: 'LOCKED',
      mutated: true,
      session,
      employee: emp,
      code: 'POS_SESSION_LOCKED',
      error: '2 daqiqa harakatsizlik sababli kassa avtomatik bloklandi. PIN-kodingizni kiriting.',
    };
  }

  let mutated = false;
  if (options?.touchActivity) {
    session.last_activity_at = new Date(nowMs).toISOString();
    db.upsertPosSession(session);
    mutated = true;
  }

  return { valid: true, status: 'ACTIVE', mutated, session, employee: emp };
}

export function lockPosSession(rawToken: string, reason: string = 'manual_lock'): {
  success: boolean;
  session?: Omit<PosEmployeeSession, 'session_token_hash'>;
  error?: string;
} {
  const tokenHash = hashSessionToken(String(rawToken || '').trim());
  const session = db.getPosSessionByTokenHash(tokenHash);
  if (!session) {
    return { success: false, error: 'Kassa sessiyasi topilmadi' };
  }
  if (session.session_status === 'ENDED' || session.session_status === 'EXPIRED') {
    return { success: false, error: 'Sessiya yakunlangan' };
  }
  const alreadyLocked = session.session_status === 'LOCKED';
  session.session_status = 'LOCKED';
  session.locked_at = session.locked_at || new Date().toISOString();
  session.lock_reason = reason;
  db.upsertPosSession(session);

  if (!alreadyLocked) {
    recordPosAudit({
      actor_employee_id: session.employee_id,
      actor_name: session.employee_name_snapshot,
      actor_role: session.employee_role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'SESSION_LOCKED',
      target_id: session.session_id,
      metadata: { reason },
    });
  }

  return { success: true, session: sanitizeSessionForClient(session) };
}

export function unlockPosSessionWithPin(rawToken: string, pin: string): {
  success: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  retry_after_seconds?: number;
  remaining_attempts?: number;
  employee?: PosEmployeePublic;
  session?: Omit<PosEmployeeSession, 'session_token_hash'>;
} {
  const pinCheck = validatePinFormat(pin);
  if (!pinCheck.valid) {
    return { success: false, statusCode: 400, code: 'INVALID_PIN_FORMAT', error: pinCheck.error };
  }

  const tokenHash = hashSessionToken(String(rawToken || '').trim());
  const session = db.getPosSessionByTokenHash(tokenHash);
  if (!session) {
    return { success: false, statusCode: 401, code: 'POS_SESSION_INVALID', error: 'Kassa sessiyasi topilmadi' };
  }
  if (session.session_status === 'ENDED' || session.session_status === 'EXPIRED') {
    if (session.lock_reason === 'branch_revoked' || session.lock_reason === 'branch_changed') {
      return {
        success: false,
        statusCode: 403,
        code: 'POS_SESSION_BRANCH_REVOKED',
        error: 'Sizning ushbu filial kassasiga ruxsatingiz bekor qilingan, qayta kiring',
      };
    }
    return { success: false, statusCode: 401, code: 'POS_SESSION_ENDED', error: 'Kassa sessiyasi yakunlangan, qayta kiring' };
  }

  const emp = db.getPosEmployeeById(session.employee_id);
  if (!emp || emp.status !== 'ACTIVE') {
    session.session_status = 'ENDED';
    session.ended_at = new Date().toISOString();
    db.upsertPosSession(session);
    return { success: false, statusCode: 403, code: 'EMPLOYEE_DISABLED', error: 'Xodim akkaunti bloklangan yoki nofaol' };
  }

  if (!canEmployeeAccessBranch(emp, session.branch_id)) {
    session.session_status = 'ENDED';
    session.ended_at = new Date().toISOString();
    session.lock_reason = 'branch_revoked';
    db.upsertPosSession(session);
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'SESSION_BRANCH_REVOKED',
      target_id: session.session_id,
      metadata: { reason: 'branch_revoked_on_unlock', session_branch_id: session.branch_id },
    });
    return {
      success: false,
      statusCode: 403,
      code: 'POS_SESSION_BRANCH_REVOKED',
      error: 'Sizning ushbu filial kassasiga ruxsatingiz bekor qilingan, qayta kiring',
    };
  }

  const lockStatus = isPinTemporarilyLocked(emp);
  if (lockStatus.locked) {
    return {
      success: false,
      statusCode: 429,
      code: 'PIN_LOCKED_OUT',
      retry_after_seconds: lockStatus.retryAfterSeconds,
      error: `5 marta noto‘g‘ri PIN kiritildi. ${lockStatus.retryAfterSeconds} soniyadan so‘ng qayta urining.`,
    };
  }

  if (!verifyEmployeePinHash(pinCheck.cleanPin, emp.pin_hash)) {
    const nextFailed = (emp.failed_pin_attempts || 0) + 1;
    const nowMs = Date.now();
    emp.failed_pin_attempts = nextFailed;
    if (nextFailed >= POS_PIN_MAX_FAILED_ATTEMPTS) {
      emp.pin_locked_until = new Date(nowMs + POS_PIN_LOCKOUT_MS).toISOString();
      emp.failed_pin_attempts = 0;
    }
    emp.updated_at = new Date(nowMs).toISOString();
    db.upsertPosEmployee(emp);

    const lockedNow = nextFailed >= POS_PIN_MAX_FAILED_ATTEMPTS;
    recordPosAudit({
      actor_employee_id: emp.employee_id,
      actor_name: emp.full_name,
      actor_role: emp.role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'LOGIN_FAILED',
      target_id: session.session_id,
      metadata: { reason: lockedNow ? 'unlock_wrong_pin_lockout' : 'unlock_wrong_pin', failed_pin_attempts: nextFailed },
    });

    if (lockedNow) {
      return {
        success: false,
        statusCode: 429,
        code: 'PIN_LOCKED_OUT',
        retry_after_seconds: Math.ceil(POS_PIN_LOCKOUT_MS / 1000),
        remaining_attempts: 0,
        error: '5 marta noto‘g‘ri PIN kiritildi. Akkaunt 5 daqiqaga vaqtincha bloklandi.',
      };
    }

    const remaining = Math.max(0, POS_PIN_MAX_FAILED_ATTEMPTS - nextFailed);
    return {
      success: false,
      statusCode: 401,
      code: 'WRONG_PIN',
      remaining_attempts: remaining,
      error: `Noto‘g‘ri PIN-kod. Qolgan urinishlar: ${remaining}`,
    };
  }

  // Unlock exact same session!
  const nowIso = new Date().toISOString();
  emp.failed_pin_attempts = 0;
  emp.pin_locked_until = null;
  emp.updated_at = nowIso;
  db.upsertPosEmployee(emp);

  session.session_status = 'ACTIVE';
  session.locked_at = null;
  session.lock_reason = null;
  session.last_activity_at = nowIso;
  db.upsertPosSession(session);

  recordPosAudit({
    actor_employee_id: emp.employee_id,
    actor_name: emp.full_name,
    actor_role: emp.role,
    branch_id: session.branch_id,
    branch_name: session.branch_name_snapshot,
    action: 'SESSION_UNLOCKED',
    target_id: session.session_id,
  });

  return {
    success: true,
    employee: sanitizeEmployeePublic(emp),
    session: sanitizeSessionForClient(session),
  };
}

export function endPosSession(rawToken: string): { success: boolean; session_id?: string } {
  if (!rawToken || !rawToken.trim()) return { success: true };
  const tokenHash = hashSessionToken(rawToken.trim());
  const session = db.getPosSessionByTokenHash(tokenHash);
  if (!session) return { success: true };

  if (session.session_status !== 'ENDED') {
    session.session_status = 'ENDED';
    session.ended_at = new Date().toISOString();
    db.upsertPosSession(session);

    recordPosAudit({
      actor_employee_id: session.employee_id,
      actor_name: session.employee_name_snapshot,
      actor_role: session.employee_role,
      branch_id: session.branch_id,
      branch_name: session.branch_name_snapshot,
      action: 'LOGOUT',
      target_id: session.session_id,
    });
  }

  return { success: true, session_id: session.session_id };
}

export function resolveAdminManagerBranchAccess(actor: AdminUser, targetBranchId?: string): {
  isSuperAdmin: boolean;
  allowed: boolean;
  effectiveBranchId: string; // 'ALL' for Super Admin without branch filter
  error?: string;
} {
  const role = String(actor?.role || '').toLowerCase();
  const isSuper = role === 'super_admin' || role === 'superadmin';
  if (isSuper) {
    return {
      isSuperAdmin: true,
      allowed: true,
      effectiveBranchId: targetBranchId && targetBranchId !== 'ALL' ? targetBranchId : 'ALL',
    };
  }
  return {
    isSuperAdmin: false,
    allowed: false,
    effectiveBranchId: actor?.branch_id || '',
    error: 'Xodimlarni yaratish va boshqarish huquqi faqat Super Admin’ga tegishli (403 Forbidden).',
  };
}
