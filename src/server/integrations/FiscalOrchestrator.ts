import crypto from 'crypto';
import { db } from '../../services/database';
import { connectorRegistry } from './ConnectorRegistry';
import { connectorRuntime } from './ConnectorSDK';
import { credentialVault } from './CredentialVault';
import type {
  FiscalEventRecord,
  FiscalReceiptLineItem,
  FiscalTransactionRecord,
  IntegrationConfigurationRecord,
  UniversalFiscalStatus,
} from '../../types';

export interface IssueFiscalRequest {
  branchId: string;
  registerId?: string | null;
  paymentTransactionId?: string | null;
  orderId?: string | null;
  saleId?: string | null;
  configurationId?: string | null;
  items: FiscalReceiptLineItem[];
  totalAmount: number;
  cashAmount: number;
  cardAmount: number;
  discountAmount?: number;
  actor: { id: string; name: string; role: string };
  simulateOutcome?: 'NORMAL' | 'FISCAL_FAILED';
}

export class FiscalOrchestrator {
  private addEvent(params: {
    fiscalTransactionId: string;
    branchId: string;
    eventType: string;
    fromStatus: UniversalFiscalStatus | null;
    toStatus: UniversalFiscalStatus;
    message: string;
    actor: string;
  }): void {
    const evt: FiscalEventRecord = {
      id: `fevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      fiscal_transaction_id: params.fiscalTransactionId,
      branch_id: params.branchId,
      event_type: params.eventType,
      from_status: params.fromStatus,
      to_status: params.toStatus,
      message: params.message,
      actor: params.actor,
      created_at: new Date().toISOString(),
    };
    db.addFiscalEvent(evt);
  }

  public resolveFiscalConfig(
    branchId: string,
    registerId?: string | null,
    explicitConfigId?: string | null
  ): { ok: boolean; statusCode: number; error?: string; code?: string; config?: IntegrationConfigurationRecord } {
    if (explicitConfigId) {
      const cfg = db.getIntegrationConfigurationById(explicitConfigId);
      if (!cfg) {
        return { ok: false, statusCode: 404, code: 'FISCAL_CONFIG_NOT_FOUND', error: 'Fiskal konfiguratsiya topilmadi.' };
      }
      if (cfg.branch_id !== branchId) {
        return {
          ok: false,
          statusCode: 403,
          code: 'CROSS_BRANCH_FISCAL_FORBIDDEN',
          error: 'Boshqa filialning fiskal qurilmasini ishlatish taqiqlanadi.',
        };
      }
      if (!cfg.enabled) {
        return { ok: false, statusCode: 409, code: 'FISCAL_CONFIG_DISABLED', error: 'Fiskal integratsiya o‘chirilgan.' };
      }
      return { ok: true, statusCode: 200, config: cfg };
    }

    if (registerId) {
      const regAssignments = db.getRegisterIntegrations(branchId, registerId).filter(
        (r) => r.enabled && r.provider_category === 'FISCAL_PROVIDER'
      );
      const preferred = regAssignments.find((r) => r.is_default) || regAssignments[0];
      if (preferred) {
        const cfg = db.getIntegrationConfigurationById(preferred.configuration_id);
        if (cfg && cfg.enabled && cfg.branch_id === branchId) {
          return { ok: true, statusCode: 200, config: cfg };
        }
      }
    }

    const branchCfgs = db
      .getIntegrationConfigurations(branchId)
      .filter((c) => c.enabled && c.provider_category === 'FISCAL_PROVIDER');
    if (branchCfgs.length === 0) {
      return {
        ok: false,
        statusCode: 404,
        code: 'NO_ACTIVE_FISCAL_CONFIG',
        error: 'Ushbu filial uchun faol fiskal provayder sozlanmagan.',
      };
    }
    return { ok: true, statusCode: 200, config: branchCfgs[0] };
  }

  public async issueFiscalReceipt(req: IssueFiscalRequest): Promise<{
    success: boolean;
    statusCode: number;
    fiscalTransaction?: FiscalTransactionRecord;
    error?: string;
    code?: string;
  }> {
    const resolved = this.resolveFiscalConfig(req.branchId, req.registerId, req.configurationId);
    if (!resolved.ok || !resolved.config) {
      return {
        success: false,
        statusCode: resolved.statusCode,
        code: resolved.code,
        error: resolved.error,
      };
    }

    const cfg = resolved.config;
    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter || !adapter.issueFiscalReceipt) {
      return {
        success: false,
        statusCode: 400,
        code: 'FISCAL_CAPABILITY_UNSUPPORTED',
        error: 'Tanlangan connector fiskal chek chiqarishni qo‘llab-quvvatlamaydi.',
      };
    }

    const normalizedItems: FiscalReceiptLineItem[] = (req.items || []).map((item) => {
      const qty = Math.max(0.001, Number(item.quantity || 1));
      const unitPrice = Math.max(0, Number(item.unit_price || 0));
      const discount = Math.max(0, Number(item.discount || 0));
      const vatRate = Math.max(0, Number(item.vat_rate_pct ?? 12));
      const total = Math.max(0, Number(item.total ?? qty * unitPrice - discount));
      const vatAmount = Number(((total * vatRate) / (100 + vatRate)).toFixed(2));
      return {
        name: String(item.name || 'Mahsulot'),
        quantity: qty,
        unit_price: unitPrice,
        discount,
        vat_rate_pct: vatRate,
        vat_amount: item.vat_amount ?? vatAmount,
        total,
        ikpu_code: item.ikpu_code,
      };
    });

    const vatTotal = Number(
      normalizedItems.reduce((acc, it) => acc + Number(it.vat_amount || 0), 0).toFixed(2)
    );
    const now = new Date().toISOString();
    const id = `ftx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const initial: FiscalTransactionRecord = {
      id,
      branch_id: req.branchId,
      register_id: req.registerId || null,
      payment_transaction_id: req.paymentTransactionId || null,
      order_id: req.orderId || null,
      sale_id: req.saleId || null,
      configuration_id: cfg.id,
      provider_id: cfg.provider_id,
      connector_id: cfg.connector_id,
      fiscal_device_id: String(cfg.config_values?.fiscal_device_id || ''),
      tin_inn: String(cfg.config_values?.tin_inn || ''),
      environment: cfg.environment,
      is_simulated: cfg.environment === 'SANDBOX',
      status: 'FISCAL_PROCESSING',
      items: normalizedItems,
      total_amount: Number(req.totalAmount || 0),
      cash_amount: Number(req.cashAmount || 0),
      card_amount: Number(req.cardAmount || 0),
      discount_amount: Number(req.discountAmount || 0),
      vat_total: vatTotal,
      retry_count: 0,
      created_at: now,
      updated_at: now,
    };

    db.upsertFiscalTransaction(initial);
    this.addEvent({
      fiscalTransactionId: initial.id,
      branchId: req.branchId,
      eventType: 'FISCAL_INITIATED',
      fromStatus: null,
      toStatus: 'FISCAL_PROCESSING',
      message: `${cfg.provider_id} (${cfg.environment}) orqali fiskallashtirish boshlandi.`,
      actor: req.actor.name,
    });

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const execResult = await connectorRuntime.execute({
      adapter,
      operation: 'FISCAL_ISSUE',
      ctx: {
        branchId: req.branchId,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: {
        fiscalTransactionId: initial.id,
        totalAmount: initial.total_amount,
        itemCount: normalizedItems.length,
      },
      fn: () =>
        adapter.issueFiscalReceipt!(
          {
            branchId: req.branchId,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            fiscalTransactionId: initial.id,
            totalAmount: initial.total_amount,
            cashAmount: initial.cash_amount,
            cardAmount: initial.card_amount,
            discountAmount: initial.discount_amount,
            vatTotal: initial.vat_total,
            items: normalizedItems,
            simulateOutcome: req.simulateOutcome,
          }
        ),
    });

    const nextStatus: UniversalFiscalStatus =
      execResult.status === 'FISCAL_COMPLETED'
        ? 'FISCAL_COMPLETED'
        : execResult.status === 'SDK_REQUIRED'
        ? 'FISCAL_PENDING'
        : 'FISCAL_RETRY_REQUIRED';

    const updated: FiscalTransactionRecord = {
      ...initial,
      status: nextStatus,
      is_simulated: execResult.isSimulated,
      fiscal_id: execResult.fiscalId || null,
      fiscal_sign: execResult.fiscalSign || null,
      qr_code_url: execResult.qrCodeUrl || null,
      last_error: execResult.errorMessage || null,
      updated_at: new Date().toISOString(),
      issued_at: nextStatus === 'FISCAL_COMPLETED' ? new Date().toISOString() : null,
    };
    db.upsertFiscalTransaction(updated);

    this.addEvent({
      fiscalTransactionId: updated.id,
      branchId: req.branchId,
      eventType: execResult.ok ? 'FISCAL_ISSUED' : 'FISCAL_FAILED',
      fromStatus: 'FISCAL_PROCESSING',
      toStatus: nextStatus,
      message: execResult.ok
        ? `Fiskal chek muvaffaqiyatli yaratildi: ${updated.fiscal_id}`
        : execResult.errorMessage || 'Fiskallashtirish muvaffaqiyatsiz tugadi.',
      actor: req.actor.name,
    });

    // Update linked payment transaction if provided — NEVER roll back PAID status!
    if (req.paymentTransactionId) {
      const payTx = db.getUniversalPaymentTransactionById(req.paymentTransactionId);
      if (payTx) {
        db.upsertUniversalPaymentTransaction({
          ...payTx,
          fiscal_status: nextStatus,
          fiscal_transaction_id: updated.id,
          updated_at: new Date().toISOString(),
        });
      }
    }

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: req.branchId,
      actor_id: req.actor.id,
      actor_name: req.actor.name,
      actor_role: req.actor.role,
      action: 'FISCAL_ISSUED',
      entity_type: 'fiscal_transaction',
      entity_id: updated.id,
      summary: `${updated.provider_id} fiskal natijasi: ${nextStatus}`,
      metadata: {
        payment_transaction_id: req.paymentTransactionId || null,
        total_amount: updated.total_amount,
        fiscal_id: updated.fiscal_id || null,
      },
      created_at: new Date().toISOString(),
    });

    return {
      success: execResult.ok,
      statusCode: execResult.ok ? 200 : execResult.status === 'SDK_REQUIRED' ? 424 : 502,
      fiscalTransaction: updated,
      code: execResult.errorCode,
      error: execResult.errorMessage,
    };
  }

  public async retryFiscalization(params: {
    fiscalTransactionId: string;
    branchId: string;
    actor: { id: string; name: string; role: string };
    simulateOutcome?: 'NORMAL' | 'FISCAL_FAILED';
  }): Promise<{
    success: boolean;
    statusCode: number;
    fiscalTransaction?: FiscalTransactionRecord;
    error?: string;
    code?: string;
  }> {
    const existing = db.getFiscalTransactionById(params.fiscalTransactionId);
    if (!existing) {
      return { success: false, statusCode: 404, code: 'FISCAL_TX_NOT_FOUND', error: 'Fiskal tranzaksiya topilmadi.' };
    }
    if (existing.branch_id !== params.branchId && params.actor.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        statusCode: 403,
        code: 'CROSS_BRANCH_FORBIDDEN',
        error: 'Boshqa filial fiskal chekini qayta yuborish taqiqlanadi.',
      };
    }
    if (existing.status === 'FISCAL_COMPLETED') {
      return {
        success: true,
        statusCode: 200,
        fiscalTransaction: existing,
      };
    }

    const cfg = existing.configuration_id
      ? db.getIntegrationConfigurationById(existing.configuration_id)
      : undefined;
    if (!cfg) {
      return {
        success: false,
        statusCode: 404,
        code: 'FISCAL_CONFIG_NOT_FOUND',
        error: 'Fiskal konfiguratsiya topilmadi.',
      };
    }
    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter || !adapter.issueFiscalReceipt) {
      return {
        success: false,
        statusCode: 400,
        code: 'FISCAL_CAPABILITY_UNSUPPORTED',
        error: 'Fiskal adapter topilmadi.',
      };
    }

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const prevStatus = existing.status;
    const execResult = await connectorRuntime.execute({
      adapter,
      operation: 'FISCAL_ISSUE',
      ctx: {
        branchId: existing.branch_id,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: {
        retryOf: existing.id,
        attempt: existing.retry_count + 1,
      },
      fn: () =>
        adapter.issueFiscalReceipt!(
          {
            branchId: existing.branch_id,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            fiscalTransactionId: existing.id,
            totalAmount: existing.total_amount,
            cashAmount: existing.cash_amount,
            cardAmount: existing.card_amount,
            discountAmount: existing.discount_amount,
            vatTotal: existing.vat_total,
            items: existing.items,
            simulateOutcome: params.simulateOutcome,
          }
        ),
    });

    const nextStatus: UniversalFiscalStatus =
      execResult.status === 'FISCAL_COMPLETED'
        ? 'FISCAL_COMPLETED'
        : execResult.status === 'SDK_REQUIRED'
        ? 'FISCAL_PENDING'
        : 'FISCAL_RETRY_REQUIRED';

    const updated: FiscalTransactionRecord = {
      ...existing,
      status: nextStatus,
      is_simulated: execResult.isSimulated,
      fiscal_id: execResult.fiscalId || existing.fiscal_id || null,
      fiscal_sign: execResult.fiscalSign || existing.fiscal_sign || null,
      qr_code_url: execResult.qrCodeUrl || existing.qr_code_url || null,
      retry_count: existing.retry_count + 1,
      last_error: execResult.errorMessage || null,
      updated_at: new Date().toISOString(),
      issued_at: nextStatus === 'FISCAL_COMPLETED' ? new Date().toISOString() : existing.issued_at,
    };
    db.upsertFiscalTransaction(updated);

    this.addEvent({
      fiscalTransactionId: updated.id,
      branchId: updated.branch_id,
      eventType: 'FISCAL_RETRIED',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      message: execResult.ok
        ? `Qayta fiskallashtirish muvaffaqiyatli (#${updated.retry_count}): ${updated.fiscal_id}`
        : `Qayta fiskallashtirish muvaffaqiyatsiz (#${updated.retry_count}): ${execResult.errorMessage || ''}`,
      actor: params.actor.name,
    });

    if (updated.payment_transaction_id) {
      const payTx = db.getUniversalPaymentTransactionById(updated.payment_transaction_id);
      if (payTx) {
        db.upsertUniversalPaymentTransaction({
          ...payTx,
          fiscal_status: nextStatus,
          fiscal_transaction_id: updated.id,
          updated_at: new Date().toISOString(),
        });
      }
    }

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: updated.branch_id,
      actor_id: params.actor.id,
      actor_name: params.actor.name,
      actor_role: params.actor.role,
      action: 'FISCAL_RETRIED',
      entity_type: 'fiscal_transaction',
      entity_id: updated.id,
      summary: `Fiskal chek qayta yuborildi (bankdan qayta pul yechilmadi): ${nextStatus}`,
      metadata: {
        retry_count: updated.retry_count,
        payment_transaction_id: updated.payment_transaction_id || null,
      },
      created_at: new Date().toISOString(),
    });

    return {
      success: execResult.ok,
      statusCode: execResult.ok ? 200 : 502,
      fiscalTransaction: updated,
      code: execResult.errorCode,
      error: execResult.errorMessage,
    };
  }
}

export const fiscalOrchestrator = new FiscalOrchestrator();
