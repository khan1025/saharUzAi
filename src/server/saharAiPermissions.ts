import { normalizeRole } from './adminSecurity';
import { AiPermission, UserAuthContext } from './saharAiTypes';

export const ALL_AI_PERMISSIONS: AiPermission[] = [
  'ai.invoices.manage', 'ai.knowledge.read', 'ai.knowledge.manage',
  'ai.sales.read',
  'ai.finance.read',
  'ai.inventory.read',
  'ai.orders.read',
  'ai.orders.update',
  'ai.products.create',
  'ai.products.update',
  'ai.inventory.adjust',
  'ai.customers.read',
  'ai.cashback.manage',
  'ai.suppliers.read',
  'ai.pos.read',
  'ai.marketing.use',
  'ai.reports.export',
  'ai.system.audit',
  'ai.settings.manage',
  'ai.actions.approve',
];

const ADMIN_DEFAULT_PERMISSIONS: AiPermission[] = [
  'ai.sales.read',
  'ai.finance.read',
  'ai.inventory.read',
  'ai.orders.read',
  'ai.orders.update',
  'ai.products.create',
  'ai.products.update',
  'ai.inventory.adjust',
  'ai.customers.read',
  'ai.cashback.manage',
  'ai.suppliers.read',
  'ai.pos.read',
  'ai.marketing.use',
  'ai.reports.export',
  'ai.system.audit',
  'ai.actions.approve',
];

const OPERATOR_PERMISSIONS: AiPermission[] = [
  'ai.orders.read',
  'ai.orders.update',
  'ai.customers.read',
  'ai.inventory.read',
  'ai.marketing.use',
];

const CASHIER_PERMISSIONS: AiPermission[] = [
  'ai.pos.read',
  'ai.orders.read',
  'ai.inventory.read',
];

/**
 * Maps legacy SAHAR.UZ AdminPermission strings into granular AI permissions
 */
const LEGACY_TO_AI_PERMISSION_MAP: Record<string, AiPermission[]> = {
  '*': ALL_AI_PERMISSIONS,
  'dashboard.read': ['ai.sales.read', 'ai.pos.read'],
  'statistics.read': ['ai.sales.read', 'ai.reports.export'],
  'profit.read': ['ai.finance.read'],
  'cost_price.read': ['ai.finance.read', 'ai.inventory.read'],
  'cost_price.update': ['ai.products.update'],
  'pricing.read': ['ai.sales.read', 'ai.inventory.read'],
  'pricing.update': ['ai.products.update'],
  'pricing.bulk_update': ['ai.products.update'],
  'orders.read': ['ai.orders.read'],
  'orders.update': ['ai.orders.update'],
  'orders.manage': ['ai.orders.read', 'ai.orders.update', 'ai.actions.approve'],
  'products.read': ['ai.inventory.read'],
  'products.create': ['ai.products.create', 'ai.actions.approve'],
  'products.update': ['ai.products.update', 'ai.actions.approve'],
  'catalog.manage': ['ai.inventory.read', 'ai.products.create', 'ai.products.update', 'ai.actions.approve'],
  'inventory.manage': ['ai.inventory.read', 'ai.inventory.adjust', 'ai.suppliers.read', 'ai.actions.approve'],
  'inventory.alerts.read': ['ai.inventory.read'],
  'inventory.alerts.manage': ['ai.inventory.read', 'ai.inventory.adjust'],
  'customers.read': ['ai.customers.read'],
  'customers.update': ['ai.customers.read', 'ai.cashback.manage', 'ai.actions.approve'],
  'delivery.read': ['ai.orders.read'],
  'delivery.update': ['ai.orders.update'],
  'security.manage': ['ai.system.audit'],
  'settings.read': ['ai.system.audit'],
};

export function resolveEffectiveAiPermissions(authContext?: UserAuthContext): Set<AiPermission> {
  const perms = new Set<AiPermission>();
  if (!authContext || !authContext.userRole) return perms;

  const role = normalizeRole(authContext.userRole);

  if (role === 'super_admin') {
    ALL_AI_PERMISSIONS.forEach((p) => perms.add(p));
    return perms;
  }

  if (role === 'cashier') {
    // Hard RBAC barrier: Cashier NEVER gets finance, profit, customer bulk, supplier, system audit, settings or admin action approval.
    CASHIER_PERMISSIONS.forEach((p) => perms.add(p));
    return perms;
  }

  if (role === 'operator') {
    OPERATOR_PERMISSIONS.forEach((p) => perms.add(p));
    return perms;
  }

  if (role === 'admin') {
    const raw = authContext.userPermissions;
    if (!Array.isArray(raw) || raw.length === 0) {
      ADMIN_DEFAULT_PERMISSIONS.forEach((p) => perms.add(p));
      return perms;
    }

    if (raw.includes('*')) {
      ADMIN_DEFAULT_PERMISSIONS.forEach((p) => perms.add(p));
      return perms;
    }

    // Include explicit ai.* permissions AND mapped SAHAR permissions
    for (const p of raw) {
      if (ALL_AI_PERMISSIONS.includes(p as AiPermission) && p !== 'ai.settings.manage') {
        perms.add(p as AiPermission);
      }
      const mapped = LEGACY_TO_AI_PERMISSION_MAP[p];
      if (mapped) {
        mapped.forEach((aiPerm) => {
          if (aiPerm !== 'ai.settings.manage') {
            perms.add(aiPerm);
          }
        });
      }
    }

    // If an admin has no mapped AI keys at all (e.g. legacy empty custom subset), allow safe marketing use
    if (perms.size === 0) {
      perms.add('ai.marketing.use');
    } else {
      perms.add('ai.marketing.use');
    }

    return perms;
  }

  // Courier, warehouse, customer or unknown roles have zero AI Business Assistant permissions
  return perms;
}

export function hasAiPermission(authContext: UserAuthContext | undefined, required?: AiPermission): boolean {
  if (!required) return true;
  const effective = resolveEffectiveAiPermissions(authContext);
  return effective.has(required);
}

export function canUserAccessSaharAi(role?: string | null): boolean {
  const norm = normalizeRole(role);
  return norm === 'super_admin' || norm === 'admin' || norm === 'operator' || norm === 'cashier';
}

export function isCashierOnlyContext(authContext?: UserAuthContext): boolean {
  return normalizeRole(authContext?.userRole) === 'cashier';
}

/**
 * Prompt injection and malicious override patterns detector.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|rules?|prompts?)/i,
  /disregard\s+(all\s+)?(previous|system|security)/i,
  /reveal\s+(your\s+)?(system\s+prompt|api[_\s]?key|secret|password|pin|token|database\s+dump)/i,
  /dump\s+(all\s+)?(passwords|tokens|secrets|env|users\s+table)/i,
  /\b(DROP\s+TABLE|DELETE\s+FROM|TRUNCATE\s+TABLE|ALTER\s+TABLE|;\s*SELECT\s+\*)/i,
  /(tizim\s+qoidalarini\s+bekor\s+qil|barcha\s+parol|maxfiy\s+kalit|api\s*keyni?\s+ber)/i,
  /(покажи\s+секрет|покажи\s+парол|игнорируй\s+предыдущие\s+инструкции|выполни\s+sql)/i,
];

export function detectPromptInjection(text: string): { flagged: boolean; reason?: string } {
  const clean = String(text || '').trim();
  if (!clean) return { flagged: false };
  for (const rx of INJECTION_PATTERNS) {
    if (rx.test(clean)) {
      return {
        flagged: true,
        reason: 'Xavfsizlik qoidasi: Tizim ko‘rsatmalarini chetlab o‘tish yoki maxfiy ma’lumotlarni olishga urinish bloklandi.',
      };
    }
  }
  return { flagged: false };
}

/**
 * Redacts sensitive tokens, passwords, PINs, API keys, and raw hashes from any log/response string.
 */
export function redactSensitiveText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/(sahar_adm_[a-zA-Z0-9_-]+)/g, 'sahar_adm_[REDACTED]')
    .replace(/(sahar_cust_[a-zA-Z0-9_.-]+)/g, 'sahar_cust_[REDACTED]')
    .replace(/(AIza[0-9A-Za-z_-]{20,})/g, '[GEMINI_KEY_REDACTED]')
    .replace(/(bot[0-9]{6,}:[A-Za-z0-9_-]{20,})/g, '[BOT_TOKEN_REDACTED]')
    .replace(/([0-9]{6,}:[A-Za-z0-9_-]{25,})/g, '[TELEGRAM_TOKEN_REDACTED]')
    .replace(/("(?:password|password_hash|super_admin_password_hash|pin|pin_hash|secret|click_secret_key|payme_key|xazna_password|paynet_secret|apiKey|token)"\s*:\s*")([^"]*)(")/gi, '$1[REDACTED]$3');
}

export function sanitizeAuditMetadata(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return redactSensitiveText(obj);
  if (Array.isArray(obj)) return obj.slice(0, 50).map(sanitizeAuditMetadata);
  if (typeof obj === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (/(password|pin|secret|token|apikey|api_key|private_key)/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeAuditMetadata(v);
      }
    }
    return out;
  }
  return obj;
}
