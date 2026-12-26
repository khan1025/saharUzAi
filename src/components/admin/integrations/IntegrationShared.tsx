import { authService } from '../../../services/authService';
import type {
  IntegrationHealthStatus,
  UniversalFiscalStatus,
  UniversalPaymentStatus,
} from '../../../types';

export type IntegrationSubPage =
  | 'ic_overview'
  | 'ic_payments'
  | 'ic_terminals'
  | 'ic_fiscal'
  | 'ic_hardware'
  | 'ic_marketplace'
  | 'ic_connectors'
  | 'ic_credentials'
  | 'ic_branch_manager'
  | 'ic_transactions'
  | 'ic_payment_recon'
  | 'ic_fiscal_recon'
  | 'ic_logs'
  | 'ic_webhooks'
  | 'ic_templates'
  | 'ic_health'
  | 'ic_security'
  | 'ic_settings';

export interface IntegrationNavItem {
  id: IntegrationSubPage;
  label: string;
  shortLabel: string;
  group: 'ASOSIY' | 'PROVAYDERLAR' | 'KUZATUV' | 'TIZIM';
}

export const INTEGRATION_SUB_PAGES: IntegrationNavItem[] = [
  { id: 'ic_overview', label: 'Umumiy ko‘rinish (Overview)', shortLabel: 'Overview', group: 'ASOSIY' },
  { id: 'ic_branch_manager', label: 'Filial sozlash ustasi (Wizard)', shortLabel: 'Filial Wizard', group: 'ASOSIY' },
  { id: 'ic_marketplace', label: 'Integration Marketplace', shortLabel: 'Marketplace', group: 'ASOSIY' },
  { id: 'ic_templates', label: 'Shablonlar (Templates)', shortLabel: 'Shablonlar', group: 'ASOSIY' },
  { id: 'ic_payments', label: 'To‘lov tizimlari', shortLabel: 'To‘lovlar', group: 'PROVAYDERLAR' },
  { id: 'ic_terminals', label: 'Bank terminallari', shortLabel: 'Terminallar', group: 'PROVAYDERLAR' },
  { id: 'ic_fiscal', label: 'Fiskal xizmatlar (OFD)', shortLabel: 'Fiskal', group: 'PROVAYDERLAR' },
  { id: 'ic_hardware', label: 'Qurilmalar (Hardware)', shortLabel: 'Qurilmalar', group: 'PROVAYDERLAR' },
  { id: 'ic_connectors', label: 'Connector Registry', shortLabel: 'Connectors', group: 'PROVAYDERLAR' },
  { id: 'ic_credentials', label: 'Kalitlar ombori (Vault)', shortLabel: 'Credentials', group: 'PROVAYDERLAR' },
  { id: 'ic_transactions', label: 'Tranzaksiyalar monitori', shortLabel: 'Tranzaksiyalar', group: 'KUZATUV' },
  { id: 'ic_payment_recon', label: 'To‘lov solishtiruvi', shortLabel: 'Pay Recon', group: 'KUZATUV' },
  { id: 'ic_fiscal_recon', label: 'Fiskal solishtiruvi', shortLabel: 'Fiscal Recon', group: 'KUZATUV' },
  { id: 'ic_webhooks', label: 'Webhook menejeri', shortLabel: 'Webhooks', group: 'KUZATUV' },
  { id: 'ic_logs', label: 'Integratsiya jurnallari', shortLabel: 'Loglar', group: 'KUZATUV' },
  { id: 'ic_health', label: 'Tizim salomatligi (Health)', shortLabel: 'Health', group: 'TIZIM' },
  { id: 'ic_security', label: 'Xavfsizlik & RBAC', shortLabel: 'Security', group: 'TIZIM' },
  { id: 'ic_settings', label: 'Sozlamalar & Migratsiya', shortLabel: 'Settings', group: 'TIZIM' },
];

export async function icApi<T = any>(
  path: string,
  options?: RequestInit
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authService.getAdminAuthHeaders(),
    ...((options?.headers as Record<string, string>) || {}),
  };
  const res = await fetch(`/api/integration-center${path}`, {
    ...options,
    headers,
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = { success: false, error: `HTTP ${res.status}` };
  }
  return { ok: res.ok && data?.success !== false, status: res.status, data };
}

export function formatMoneyUzs(val: number): string {
  return `${Math.round(Number(val || 0)).toLocaleString('uz-UZ')} so‘m`;
}

export function healthStatusTone(status: IntegrationHealthStatus): string {
  switch (status) {
    case 'ONLINE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'DEGRADED':
    case 'UNVERIFIED':
    case 'CONFIGURATION_REQUIRED':
    case 'SDK_REQUIRED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'OFFLINE':
    case 'AUTH_FAILED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function paymentStatusTone(status: UniversalPaymentStatus): string {
  switch (status) {
    case 'PAID':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'PENDING':
    case 'PROCESSING':
    case 'AUTHORIZED':
    case 'CREATED':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'TIMEOUT_UNKNOWN':
    case 'RECONCILIATION_REQUIRED':
    case 'REFUND_PENDING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'REFUNDED':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-rose-50 text-rose-700 border-rose-200';
  }
}

export function fiscalStatusTone(status: UniversalFiscalStatus): string {
  switch (status) {
    case 'FISCAL_COMPLETED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'FISCAL_PENDING':
    case 'FISCAL_PROCESSING':
    case 'FISCAL_RETRY_REQUIRED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'FISCAL_FAILED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}
