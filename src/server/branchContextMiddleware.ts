import type { Request, Response, NextFunction } from 'express';
import { db } from '../services/database';
import type { AdminUser, Branch, PosEmployee } from '../types';
import { isSuperAdminRole, normalizeRole } from './adminSecurity';

/**
 * SAHAR.UZ — Core Branch Context & RBAC Enforcement Layer (Phase 1)
 *
 * Acyclic dependency rule:
 *   types -> database -> adminSecurity -> branchContextMiddleware
 *   (MUST NOT import posEmployeeService, branchEngine, or hqControlCenterEngine)
 */

export type CanonicalRbacRole =
  | 'SUPER_ADMIN'
  | 'BRANCH_MANAGER'
  | 'ACCOUNTANT'
  | 'WAREHOUSE'
  | 'OPERATOR'
  | 'CASHIER'
  | 'COURIER'
  | 'UNKNOWN';

export const ENV_ADMIN_ALLOWED_GLOBAL_READ_MODULES = new Set<string>([
  'products',
  'categories',
  'suppliers',
  'supplier_products',
  'bonuses',
  'promo_codes',
]);

export const GLOBAL_PSEUDO_BRANCH_LABELS = new Set<string>([
  'ALL',
  'GLOBAL',
  'ALL_BRANCHES',
  'GLOBAL_CATALOG',
  'BARCHA FILIALLAR',
  'BARCHA FILIALLAR (GLOBAL)',
  'ALL BRANCHES',
  '*',
]);

export function toCanonicalRbacRole(rawRole?: string | null): CanonicalRbacRole {
  const raw = String(rawRole || '').trim().toLowerCase();
  if (!raw) return 'UNKNOWN';
  if (raw === 'super_admin' || raw === 'superadmin') return 'SUPER_ADMIN';
  if (raw === 'branch_manager' || raw === 'admin' || raw === 'manager' || raw === 'filial_menejeri') {
    return 'BRANCH_MANAGER';
  }
  if (raw === 'accountant' || raw === 'buxgalter') {
    return 'ACCOUNTANT';
  }
  if (
    raw === 'warehouse_manager' ||
    raw === 'warehouse_operator' ||
    raw === 'warehouse' ||
    raw === 'omborchi' ||
    raw === 'ombor_operatori'
  ) {
    return 'WAREHOUSE';
  }
  if (raw === 'operator' || raw === 'delivery_operator') {
    return 'OPERATOR';
  }
  if (raw === 'cashier' || raw === 'worker' || raw === 'kassir') {
    return 'CASHIER';
  }
  if (raw === 'courier' || raw === 'kuryer') {
    return 'COURIER';
  }
  // Fall back to normalizeRole only if it yields a known role
  const norm = normalizeRole(raw);
  if (norm === 'super_admin') return 'SUPER_ADMIN';
  if (norm === 'admin' || norm === 'branch_manager' || norm === 'manager') return 'BRANCH_MANAGER';
  if (norm === 'accountant') return 'ACCOUNTANT';
  if (norm === 'warehouse_manager' || norm === 'warehouse_operator') return 'WAREHOUSE';
  if (norm === 'operator' || norm === 'delivery_operator') return 'OPERATOR';
  if (norm === 'cashier') return 'CASHIER';
  if (norm === 'courier') return 'COURIER';
  return 'UNKNOWN';
}

export type EnterpriseRbacModule =
  | 'finance'
  | 'accounting'
  | 'warehouse'
  | 'transfers'
  | 'pos'
  | 'registers'
  | 'hardware'
  | 'terminals'
  | 'orders'
  | 'delivery'
  | 'reports'
  | 'migrations'
  | 'integrations';

const ROLE_MODULE_MATRIX: Record<CanonicalRbacRole, Partial<Record<EnterpriseRbacModule, 'READ' | 'WRITE'>>> = {
  SUPER_ADMIN: {
    finance: 'WRITE',
    accounting: 'WRITE',
    warehouse: 'WRITE',
    transfers: 'WRITE',
    pos: 'WRITE',
    registers: 'WRITE',
    hardware: 'WRITE',
    terminals: 'WRITE',
    orders: 'WRITE',
    delivery: 'WRITE',
    reports: 'WRITE',
    migrations: 'WRITE',
    integrations: 'WRITE',
  },
  BRANCH_MANAGER: {
    finance: 'WRITE',
    accounting: 'WRITE',
    warehouse: 'WRITE',
    transfers: 'WRITE',
    pos: 'WRITE',
    registers: 'WRITE',
    hardware: 'WRITE',
    terminals: 'WRITE',
    orders: 'WRITE',
    delivery: 'WRITE',
    reports: 'READ',
    integrations: 'WRITE',
  },
  ACCOUNTANT: {
    finance: 'WRITE',
    accounting: 'WRITE',
    reports: 'READ',
    pos: 'READ',
    registers: 'READ',
    terminals: 'READ',
    orders: 'READ',
    warehouse: 'READ',
    integrations: 'READ',
  },
  WAREHOUSE: {
    warehouse: 'WRITE',
    transfers: 'WRITE',
    orders: 'READ',
    hardware: 'READ',
    reports: 'READ',
  },
  OPERATOR: {
    orders: 'WRITE',
    delivery: 'WRITE',
    pos: 'READ',
    reports: 'READ',
  },
  CASHIER: {
    pos: 'WRITE',
    registers: 'READ',
    hardware: 'WRITE',
    terminals: 'WRITE',
    orders: 'WRITE',
    integrations: 'READ',
  },
  COURIER: {
    delivery: 'WRITE',
    orders: 'READ',
  },
  UNKNOWN: {},
};

export function canRolePerformModuleAction(
  rawRole: string | null | undefined,
  module: EnterpriseRbacModule,
  action: 'READ' | 'WRITE'
): { allowed: boolean; canonicalRole: CanonicalRbacRole; error?: string } {
  const canonicalRole = toCanonicalRbacRole(rawRole);
  if (canonicalRole === 'UNKNOWN') {
    return {
      allowed: false,
      canonicalRole,
      error: 'Ruxsat cheklangan (403 Forbidden): noma’lum rol',
    };
  }
  const level = ROLE_MODULE_MATRIX[canonicalRole]?.[module];
  if (!level) {
    return {
      allowed: false,
      canonicalRole,
      error: `Ruxsat cheklangan (403 Forbidden): ${canonicalRole} roli "${module}" bo‘limiga kira olmaydi`,
    };
  }
  if (action === 'WRITE' && level !== 'WRITE') {
    return {
      allowed: false,
      canonicalRole,
      error: `Ruxsat cheklangan (403 Forbidden): ${canonicalRole} roli "${module}" bo‘limida faqat o‘qish (READ) huquqiga ega`,
    };
  }
  return { allowed: true, canonicalRole };
}

export function isExplicitGlobalToken(val?: string | null): boolean {
  const clean = String(val || '').trim();
  if (!clean) return false;
  const upper = clean.toUpperCase();
  return (
    GLOBAL_PSEUDO_BRANCH_LABELS.has(upper) ||
    /^barcha\s+filiallar(?:\s*\(global\))?$/i.test(clean)
  );
}

export function isPseudoGlobalBranchLabel(val?: string | null): boolean {
  const clean = String(val || '').trim();
  if (!clean) return false;
  if (isExplicitGlobalToken(clean)) return true;
  return (
    /^barcha\s+filial/i.test(clean) ||
    /^all\s+branch/i.test(clean) ||
    clean === '*'
  );
}

export function resolveCanonicalBranchId(rawRef?: string | null): string | null {
  const clean = String(rawRef || '').trim();
  if (!clean || isPseudoGlobalBranchLabel(clean)) return null;
  const matched = db.resolveBranchRef(clean) || db.getBranchById(clean);
  return matched ? matched.id : null;
}

export function assertValidOperationalBranch(rawRef?: string | null): {
  valid: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  branch?: Branch;
  branchId?: string;
} {
  const clean = String(rawRef || '').trim();
  if (!clean || isPseudoGlobalBranchLabel(clean)) {
    return {
      valid: false,
      statusCode: 400,
      code: 'BRANCH_SELECTION_REQUIRED',
      error: 'Operatsiya uchun aniq filial tanlanishi shart (Global / Barcha filiallar emas).',
    };
  }
  const canonicalId = resolveCanonicalBranchId(clean);
  if (!canonicalId) {
    return {
      valid: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: 'Ko‘rsatilgan filial bazada topilmadi.',
    };
  }
  const branch = db.getBranchById(canonicalId);
  if (!branch) {
    return {
      valid: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: 'Ko‘rsatilgan filial bazada topilmadi.',
    };
  }
  return { valid: true, branch, branchId: canonicalId };
}

export function resolveAssignedBranchIdsForUser(
  user?:
    | Pick<AdminUser, 'branch_id' | 'branch' | 'assigned_branch_ids'>
    | Pick<PosEmployee, 'branch_id' | 'branch_name' | 'assigned_branch_ids'>
    | null
): string[] {
  if (!user) return [];
  const authoritativeCandidates: string[] = [];
  if (Array.isArray(user.assigned_branch_ids)) {
    for (const id of user.assigned_branch_ids) {
      if (id !== undefined && id !== null) authoritativeCandidates.push(String(id));
    }
  }
  if ((user as AdminUser).branch_id) {
    authoritativeCandidates.push(String((user as AdminUser).branch_id));
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const addResolved = (raw: string) => {
    const clean = raw.trim();
    if (!clean || isPseudoGlobalBranchLabel(clean)) return;
    const canon = resolveCanonicalBranchId(clean);
    if (canon && !seen.has(canon)) {
      seen.add(canon);
      out.push(canon);
    }
  };

  for (const raw of authoritativeCandidates) {
    addResolved(raw);
  }

  // Legacy fallback ONLY when authoritative IDs (assigned_branch_ids / branch_id) are absent/empty
  if (out.length === 0) {
    if ((user as AdminUser).branch) {
      addResolved(String((user as AdminUser).branch));
    }
    if ((user as PosEmployee).branch_name) {
      addResolved(String((user as PosEmployee).branch_name));
    }
  }
  return out;
}

export function isEnvAdminUser(user?: AdminUser | null): boolean {
  if (!user) return false;
  return Boolean(user.is_env_admin || String(user.id || '').startsWith('adm-env-'));
}

export interface ExtractedBranchContext {
  hasConflict: boolean;
  invalidBranch: boolean;
  isGlobalExplicit: boolean;
  requestedBranchId?: string;
  rawValue?: string;
  statusCode?: number;
  code?: string;
  error?: string;
  sources: Array<{ source: string; raw: string; normalized: string }>;
}

function normalizeBranchSelectorValue(raw: string): string {
  const clean = raw.trim();
  if (isPseudoGlobalBranchLabel(clean)) return '__GLOBAL__';
  const canon = resolveCanonicalBranchId(clean);
  if (canon) return canon;
  return `__INVALID__:${clean.toLowerCase()}`;
}

export function extractBranchContextFromRequest(
  req: Request,
  options?: { paramBranchId?: string; explicitRawBranch?: string }
): ExtractedBranchContext {
  const rawPairs: Array<{ source: string; val: unknown }> = [
    { source: 'header:x-branch-id', val: req.headers['x-branch-id'] },
    { source: 'header:x-active-branch-id', val: req.headers['x-active-branch-id'] },
    { source: 'header:x-branch', val: req.headers['x-branch'] },
    { source: 'query:branch_id', val: req.query?.branch_id },
    { source: 'query:branchId', val: req.query?.branchId },
    { source: 'query:branch', val: req.query?.branch },
  ];

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    rawPairs.push(
      { source: 'body:branch_id', val: (req.body as any).branch_id },
      { source: 'body:branchId', val: (req.body as any).branchId },
      { source: 'body:branch', val: (req.body as any).branch }
    );
  }

  if (options?.paramBranchId !== undefined) {
    rawPairs.push({ source: 'param:branchId', val: options.paramBranchId });
  }
  if (options?.explicitRawBranch !== undefined) {
    rawPairs.push({ source: 'explicit', val: options.explicitRawBranch });
  }

  const sources: Array<{ source: string; raw: string; normalized: string }> = [];
  for (const pair of rawPairs) {
    if (pair.val === undefined || pair.val === null) continue;
    const rawStr = Array.isArray(pair.val) ? String(pair.val[0] ?? '').trim() : String(pair.val).trim();
    if (!rawStr) continue;
    sources.push({
      source: pair.source,
      raw: rawStr,
      normalized: normalizeBranchSelectorValue(rawStr),
    });
  }

  if (sources.length === 0) {
    return {
      hasConflict: false,
      invalidBranch: false,
      isGlobalExplicit: false,
      sources,
    };
  }

  const uniqueNormalized = new Set(sources.map((s) => s.normalized));
  if (uniqueNormalized.size > 1) {
    return {
      hasConflict: true,
      invalidBranch: false,
      isGlobalExplicit: false,
      statusCode: 400,
      code: 'BRANCH_CONFLICT',
      error:
        'So‘rov sarlavhasi, query va body ichidagi filial identifikatorlari o‘zaro mos kelmadi (400 BRANCH_CONFLICT).',
      sources,
    };
  }

  const onlyNorm = sources[0].normalized;
  if (onlyNorm === '__GLOBAL__') {
    return {
      hasConflict: false,
      invalidBranch: false,
      isGlobalExplicit: true,
      rawValue: sources[0].raw,
      sources,
    };
  }

  if (onlyNorm.startsWith('__INVALID__:')) {
    return {
      hasConflict: false,
      invalidBranch: true,
      isGlobalExplicit: false,
      rawValue: sources[0].raw,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: `Ko‘rsatilgan filial bazada topilmadi: "${sources[0].raw}"`,
      sources,
    };
  }

  return {
    hasConflict: false,
    invalidBranch: false,
    isGlobalExplicit: false,
    requestedBranchId: onlyNorm,
    rawValue: sources[0].raw,
    sources,
  };
}

export interface ServerBranchContext {
  allowed: boolean;
  statusCode: number;
  code?: string;
  error?: string;
  isSuperAdmin: boolean;
  isGlobal: boolean;
  isGlobalCatalogRead: boolean;
  effectiveBranchId: string;
  effectiveBranchName?: string;
  assignedBranchIds: string[];
  allowedBranchIds: string[];
  branch?: Branch;
}

export interface BranchContextGuardOptions {
  paramBranchId?: string;
  paramName?: string;
  requireExplicitBranch?: boolean;
  isMutation?: boolean;
  envAdminModule?: string;
  explicitRawBranch?: string;
  rejectGlobalForNonSuperAdmin?: boolean;
}

export function resolveServerBranchContext(
  req: Request,
  actor: AdminUser | undefined | null,
  options?: BranchContextGuardOptions
): ServerBranchContext {
  if (!actor) {
    return {
      allowed: false,
      statusCode: 401,
      code: 'AUTH_REQUIRED',
      error: 'Autentifikatsiya talab qilinadi (401 Unauthorized)',
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: '',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  const canonicalRole = toCanonicalRbacRole(actor.role);
  if (canonicalRole === 'UNKNOWN') {
    return {
      allowed: false,
      statusCode: 403,
      code: 'UNKNOWN_ROLE_FORBIDDEN',
      error: 'Ruxsat cheklangan (403 Forbidden): noma’lum yoki tasdiqlanmagan rol',
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: '',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  const paramBranchId =
    options?.paramBranchId ?? (options?.paramName ? req.params?.[options.paramName] : undefined);
  const extracted = extractBranchContextFromRequest(req, {
    paramBranchId,
    explicitRawBranch: options?.explicitRawBranch,
  });

  if (extracted.hasConflict) {
    return {
      allowed: false,
      statusCode: 400,
      code: 'BRANCH_CONFLICT',
      error: extracted.error,
      isSuperAdmin: canonicalRole === 'SUPER_ADMIN',
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: '',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  if (extracted.invalidBranch) {
    return {
      allowed: false,
      statusCode: 400,
      code: 'INVALID_BRANCH_ID',
      error: extracted.error,
      isSuperAdmin: canonicalRole === 'SUPER_ADMIN',
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: '',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  const isMutation = options?.isMutation ?? (req.method !== 'GET' && req.method !== 'HEAD');

  if (canonicalRole === 'SUPER_ADMIN') {
    if (extracted.requestedBranchId) {
      const br = db.getBranchById(extracted.requestedBranchId);
      if (!br) {
        return {
          allowed: false,
          statusCode: 400,
          code: 'INVALID_BRANCH_ID',
          error: 'Ko‘rsatilgan filial bazada topilmadi',
          isSuperAdmin: true,
          isGlobal: false,
          isGlobalCatalogRead: false,
          effectiveBranchId: '',
          assignedBranchIds: [],
          allowedBranchIds: [],
        };
      }
      return {
        allowed: true,
        statusCode: 200,
        isSuperAdmin: true,
        isGlobal: false,
        isGlobalCatalogRead: false,
        effectiveBranchId: br.id,
        effectiveBranchName: br.name,
        assignedBranchIds: [br.id],
        allowedBranchIds: [br.id],
        branch: br,
      };
    }

    if (options?.requireExplicitBranch) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'BRANCH_SELECTION_REQUIRED',
        error:
          'Super Admin Global rejimda filialga bog‘langan operatsiyani bajara olmaydi: avval aniq filialni tanlang.',
        isSuperAdmin: true,
        isGlobal: true,
        isGlobalCatalogRead: false,
        effectiveBranchId: 'ALL',
        effectiveBranchName: 'Barcha filiallar',
        assignedBranchIds: [],
        allowedBranchIds: [],
      };
    }

    return {
      allowed: true,
      statusCode: 200,
      isSuperAdmin: true,
      isGlobal: true,
      isGlobalCatalogRead: false,
      effectiveBranchId: 'ALL',
      effectiveBranchName: 'Barcha filiallar',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  const assignedBranchIds = resolveAssignedBranchIdsForUser(actor);

  // Unassigned ENV_ADMIN policy: read-only access ONLY to explicit global catalog modules, never branch-specific data or mutations
  if (isEnvAdminUser(actor) && assignedBranchIds.length === 0) {
    if (extracted.requestedBranchId) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'ENV_ADMIN_BRANCH_REQUIRED',
        error:
          'Ruxsat cheklangan (403 Forbidden): ushbu ENV admin hisobiga tanlangan filial biriktirilmagan.',
        isSuperAdmin: false,
        isGlobal: false,
        isGlobalCatalogRead: false,
        effectiveBranchId: '',
        assignedBranchIds: [],
        allowedBranchIds: [],
      };
    }
    const mod = options?.envAdminModule || '';
    if (isMutation || options?.requireExplicitBranch || !ENV_ADMIN_ALLOWED_GLOBAL_READ_MODULES.has(mod)) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'ENV_ADMIN_BRANCH_REQUIRED',
        error:
          'Ruxsat cheklangan (403 Forbidden): ushbu amal yoki modul uchun administratorga filial biriktirilishi shart.',
        isSuperAdmin: false,
        isGlobal: false,
        isGlobalCatalogRead: false,
        effectiveBranchId: '',
        assignedBranchIds: [],
        allowedBranchIds: [],
      };
    }
    return {
      allowed: true,
      statusCode: 200,
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: true,
      effectiveBranchId: 'GLOBAL_CATALOG',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  if (assignedBranchIds.length === 0) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      error: 'Ruxsat cheklangan (403 Forbidden): foydalanuvchiga biriktirilgan faol filial topilmadi.',
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: '',
      assignedBranchIds: [],
      allowedBranchIds: [],
    };
  }

  if (extracted.isGlobalExplicit && options?.rejectGlobalForNonSuperAdmin !== false) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'BRANCH_ACCESS_DENIED',
      error: 'Ruxsat cheklangan (403 Forbidden): Global / Barcha filiallar rejimi faqat Super Admin uchun.',
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: assignedBranchIds[0],
      assignedBranchIds,
      allowedBranchIds: assignedBranchIds,
    };
  }

  if (extracted.requestedBranchId) {
    if (!assignedBranchIds.includes(extracted.requestedBranchId)) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'BRANCH_ACCESS_DENIED',
        error:
          'Ruxsat cheklangan (403 Forbidden): siz faqat o‘zingiz biriktirilgan filial ma’lumotlariga kira olasiz.',
        isSuperAdmin: false,
        isGlobal: false,
        isGlobalCatalogRead: false,
        effectiveBranchId: assignedBranchIds[0],
        assignedBranchIds,
        allowedBranchIds: assignedBranchIds,
      };
    }
    const br = db.getBranchById(extracted.requestedBranchId);
    return {
      allowed: true,
      statusCode: 200,
      isSuperAdmin: false,
      isGlobal: false,
      isGlobalCatalogRead: false,
      effectiveBranchId: extracted.requestedBranchId,
      effectiveBranchName: br?.name || extracted.requestedBranchId,
      assignedBranchIds,
      allowedBranchIds: assignedBranchIds,
      branch: br,
    };
  }

  // No explicit branch requested (or GET ?branchId=ALL fallback clamped strictly to assigned branch(es))
  const primaryId = assignedBranchIds[0];
  const primaryBr = db.getBranchById(primaryId);
  return {
    allowed: true,
    statusCode: 200,
    isSuperAdmin: false,
    isGlobal: false,
    isGlobalCatalogRead: false,
    effectiveBranchId: primaryId,
    effectiveBranchName: primaryBr?.name || primaryId,
    assignedBranchIds,
    allowedBranchIds: assignedBranchIds,
    branch: primaryBr,
  };
}

export function requireBranchContextGuard(options?: BranchContextGuardOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const actor = ((req as any).staffUser || (req as any).adminUser) as AdminUser | undefined;
    const ctx = resolveServerBranchContext(req, actor, options);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({
        success: false,
        code: ctx.code,
        error: ctx.error,
      });
      return;
    }
    (req as any).branchContext = ctx;
    next();
  };
}
