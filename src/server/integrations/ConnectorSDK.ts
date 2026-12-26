import crypto from 'crypto';
import { db } from '../../services/database';
import { sanitizeForLog } from './CredentialVault';
import type {
  ConnectorManifest,
  ConnectorOperation,
  FiscalReceiptLineItem,
  IntegrationConfigurationRecord,
  IntegrationEnvironment,
  IntegrationHealthStatus,
  ReceiptDocumentType,
} from '../../types';

export interface ConnectorExecutionContext {
  branchId: string;
  configuration: IntegrationConfigurationRecord;
  credentials: Record<string, string>;
  environment: IntegrationEnvironment;
}

export interface ConnectorTestResult {
  ok: boolean;
  status: IntegrationHealthStatus;
  latencyMs: number;
  message: string;
  errorCode?: string;
  isSimulated?: boolean;
  details?: Record<string, string | number | boolean | null>;
}

export interface ConnectorPaymentCreateInput {
  transactionId: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  orderId?: string | null;
  saleId?: string | null;
  paymentMethod: string;
  simulateOutcome?: 'NORMAL' | 'TIMEOUT_UNKNOWN' | 'DECLINED' | 'BANK_PAID_FISCAL_FAILED';
}

export interface ConnectorPaymentResult {
  ok: boolean;
  outcome: 'PENDING' | 'PAID' | 'DECLINED' | 'TIMEOUT_UNKNOWN' | 'SDK_REQUIRED' | 'ERROR';
  providerTransactionId?: string;
  redirectUrl?: string;
  approvalCode?: string;
  bankSettlementRef?: string;
  maskedPanLast4?: string;
  isSimulated: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface ConnectorFiscalInput {
  fiscalTransactionId: string;
  totalAmount: number;
  cashAmount: number;
  cardAmount: number;
  discountAmount: number;
  vatTotal: number;
  items: FiscalReceiptLineItem[];
  simulateOutcome?: 'NORMAL' | 'FISCAL_FAILED';
}

export interface ConnectorFiscalResult {
  ok: boolean;
  status: 'FISCAL_COMPLETED' | 'FISCAL_FAILED' | 'FISCAL_RETRY_REQUIRED' | 'SDK_REQUIRED';
  fiscalId?: string;
  fiscalSign?: string;
  qrCodeUrl?: string;
  isSimulated: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface ConnectorWebhookVerifyInput {
  headers: Record<string, string | undefined>;
  body: Record<string, unknown>;
  rawBody?: string;
}

export interface ConnectorWebhookVerifyResult {
  verified: boolean;
  eventId: string;
  eventType: string;
  providerTransactionId?: string;
  saharTransactionId?: string;
  amount?: number;
  targetStatus?: 'PAID' | 'DECLINED' | 'CANCELLED' | 'REFUNDED';
  timestampMs?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface IConnectorAdapter {
  readonly manifest: ConnectorManifest;
  testConnection(ctx: ConnectorExecutionContext): Promise<ConnectorTestResult>;
  createPayment?(
    ctx: ConnectorExecutionContext,
    input: ConnectorPaymentCreateInput
  ): Promise<ConnectorPaymentResult>;
  checkStatus?(
    ctx: ConnectorExecutionContext,
    params: { transactionId: string; providerTransactionId?: string | null; currentStatus?: string }
  ): Promise<ConnectorPaymentResult>;
  cancelPayment?(
    ctx: ConnectorExecutionContext,
    params: { transactionId: string; providerTransactionId?: string | null }
  ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
  refundPayment?(
    ctx: ConnectorExecutionContext,
    params: { transactionId: string; providerTransactionId?: string | null; amount: number; reason?: string }
  ): Promise<{ ok: boolean; refundRef?: string; errorCode?: string; errorMessage?: string }>;
  verifyWebhook?(
    ctx: ConnectorExecutionContext,
    input: ConnectorWebhookVerifyInput
  ): Promise<ConnectorWebhookVerifyResult>;
  terminalCharge?(
    ctx: ConnectorExecutionContext,
    input: ConnectorPaymentCreateInput
  ): Promise<ConnectorPaymentResult>;
  terminalStatus?(
    ctx: ConnectorExecutionContext,
    params: { transactionId: string; providerTransactionId?: string | null; currentStatus?: string }
  ): Promise<ConnectorPaymentResult>;
  terminalCancel?(
    ctx: ConnectorExecutionContext,
    params: { transactionId: string }
  ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
  issueFiscalReceipt?(
    ctx: ConnectorExecutionContext,
    input: ConnectorFiscalInput
  ): Promise<ConnectorFiscalResult>;
  cancelFiscalReceipt?(
    ctx: ConnectorExecutionContext,
    params: { fiscalTransactionId: string; fiscalId?: string | null }
  ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
  printReceipt?(
    ctx: ConnectorExecutionContext,
    params: { receiptType: ReceiptDocumentType; referenceId: string; payload: Record<string, unknown> }
  ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
}

const REQUIRED_MANIFEST_KEYS: Array<keyof ConnectorManifest> = [
  'connector_id',
  'provider_name',
  'provider_category',
  'provider_version',
  'supported_regions',
  'supported_currencies',
  'supported_payment_methods',
  'supported_transport_types',
  'supported_operations',
  'authentication_type',
  'required_credentials',
  'configuration_schema',
  'callback_support',
  'webhook_support',
  'refund_support',
  'status_check_support',
  'sandbox_support',
  'certification_requirements',
  'documentation_reference',
  'execution_target',
  'capabilities',
];

export function validateConnectorManifest(manifest: unknown): {
  valid: boolean;
  missingFields: string[];
  reason?: string;
} {
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, missingFields: REQUIRED_MANIFEST_KEYS as string[], reason: 'Manifest obyekt emas' };
  }
  const m = manifest as Record<string, unknown>;
  const missing: string[] = [];
  for (const key of REQUIRED_MANIFEST_KEYS) {
    if (m[key] === undefined || m[key] === null) {
      missing.push(key);
    }
  }
  if (!m.trusted || !m.signed_package_hash) {
    return {
      valid: false,
      missingFields: missing,
      reason: 'Ishonchsiz yoki imzolanmagan (unsigned) connector bloklandi.',
    };
  }
  return { valid: missing.length === 0, missingFields: missing };
}

export class ConnectorRuntime {
  public async execute<T>(params: {
    adapter: IConnectorAdapter;
    operation: ConnectorOperation;
    ctx: ConnectorExecutionContext;
    sanitizedInput?: Record<string, unknown>;
    fn: () => Promise<T>;
  }): Promise<T> {
    const start = Date.now();
    const settings = db.getIntegrationSettings();
    if (settings.block_untrusted_connectors && !params.adapter.manifest.trusted) {
      throw new Error(`Xavfsizlik bloki: ${params.adapter.manifest.connector_id} ishonchli paket sifatida tasdiqlanmagan.`);
    }

    let success = true;
    let errorCode: string | null = null;
    let errorMessage: string | null = null;
    try {
      const result = await params.fn();
      if (result && typeof result === 'object' && 'ok' in (result as Record<string, unknown>)) {
        const resObj = result as Record<string, unknown>;
        if (resObj.ok === false) {
          success = false;
          errorCode = typeof resObj.errorCode === 'string' ? resObj.errorCode : null;
          errorMessage = typeof resObj.errorMessage === 'string' ? resObj.errorMessage : null;
        }
      }
      return result;
    } catch (err: any) {
      success = false;
      errorCode = err?.code || 'CONNECTOR_RUNTIME_EXCEPTION';
      errorMessage = err?.message || 'Connector bajarishda kutilmagan xato.';
      throw err;
    } finally {
      const durationMs = Math.max(1, Date.now() - start);
      db.addConnectorExecutionLog({
        id: `cex_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: params.ctx.branchId,
        configuration_id: params.ctx.configuration.id,
        connector_id: params.adapter.manifest.connector_id,
        operation: params.operation,
        environment: params.ctx.environment,
        success,
        duration_ms: durationMs,
        error_code: errorCode,
        error_message: errorMessage,
        sanitized_summary: sanitizeForLog(params.sanitizedInput || {}),
        executed_at: new Date().toISOString(),
      });
    }
  }
}

export const connectorRuntime = new ConnectorRuntime();
