import crypto from 'crypto';
import { db } from '../../services/database';
import { detectSensitiveCardFields } from '../paymentTerminalPlatform';
import { connectorRegistry } from './ConnectorRegistry';
import { connectorRuntime } from './ConnectorSDK';
import { credentialVault } from './CredentialVault';
import { fiscalOrchestrator } from './FiscalOrchestrator';
import { receiptOrchestrator } from './ReceiptOrchestrator';
import type {
  FiscalReceiptLineItem,
  FiscalTransactionRecord,
  IntegrationConfigurationRecord,
  IntegrationReceiptPrintLog,
  PaymentEventRecord,
  UniversalPaymentStatus,
  UniversalPaymentTransactionRecord,
} from '../../types';

export interface ActivePosMethodDescriptor {
  configuration_id: string;
  connector_id: string;
  provider_id: string;
  provider_name: string;
  provider_category: string;
  payment_methods: string[];
  environment: string;
  health_status: string;
  maturity: string;
  terminal_id?: string;
  is_default: boolean;
  requires_manual_amount_entry: false;
}

export class PaymentOrchestrator {
  private addPaymentEvent(params: {
    transactionId: string;
    branchId: string;
    eventType: string;
    fromStatus: UniversalPaymentStatus | null;
    toStatus: UniversalPaymentStatus;
    message: string;
    actor: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): void {
    const evt: PaymentEventRecord = {
      id: `pevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      transaction_id: params.transactionId,
      branch_id: params.branchId,
      event_type: params.eventType,
      from_status: params.fromStatus,
      to_status: params.toStatus,
      message: params.message,
      actor: params.actor,
      metadata: params.metadata,
      created_at: new Date().toISOString(),
    };
    db.addPaymentEvent(evt);
  }

  public getPosActivePaymentMethods(branchId: string, registerId: string): ActivePosMethodDescriptor[] {
    const assignments = db
      .getRegisterIntegrations(branchId, registerId)
      .filter((a) => a.enabled && (a.provider_category === 'BANK_TERMINAL' || a.provider_category === 'PAYMENT_PROVIDER'));

    const result: ActivePosMethodDescriptor[] = [];
    for (const assign of assignments) {
      const cfg = db.getIntegrationConfigurationById(assign.configuration_id);
      if (!cfg || !cfg.enabled || cfg.branch_id !== branchId) continue;
      const adapter = connectorRegistry.getAdapter(cfg.connector_id);
      result.push({
        configuration_id: cfg.id,
        connector_id: cfg.connector_id,
        provider_id: cfg.provider_id,
        provider_name: cfg.display_name,
        provider_category: cfg.provider_category,
        payment_methods:
          assign.payment_methods.length > 0 ? assign.payment_methods : cfg.enabled_payment_methods,
        environment: cfg.environment,
        health_status: cfg.health_status,
        maturity: adapter?.manifest.maturity || 'UNVERIFIED',
        terminal_id: cfg.config_values?.terminal_id ? String(cfg.config_values.terminal_id) : undefined,
        is_default: assign.is_default,
        requires_manual_amount_entry: false,
      });
    }
    return result;
  }

  public async initiatePosTerminalPayment(params: {
    branchId: string;
    registerId: string;
    paymentMethod: string;
    amount: number;
    idempotencyKey: string;
    configurationId?: string;
    saleId?: string;
    orderId?: string;
    items?: FiscalReceiptLineItem[];
    actor: { id: string; name: string; role: string };
    rawPayload?: Record<string, unknown>;
    simulateOutcome?: 'NORMAL' | 'TIMEOUT_UNKNOWN' | 'DECLINED' | 'BANK_PAID_FISCAL_FAILED';
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    idempotentHit?: boolean;
    transaction?: UniversalPaymentTransactionRecord;
    fiscalTransaction?: FiscalTransactionRecord;
    printLogs?: IntegrationReceiptPrintLog[];
    printWarnings?: string[];
  }> {
    if (params.rawPayload) {
      const pci = detectSensitiveCardFields(params.rawPayload);
      if (pci.length > 0) {
        return {
          success: false,
          statusCode: 400,
          code: 'PCI_SENSITIVE_CARD_DATA_FORBIDDEN',
          error: `Karta ma'lumotlarini (${pci.join(', ')}) uzatish taqiqlanadi.`,
        };
      }
    }

    if (!Number.isFinite(params.amount) || params.amount <= 0) {
      return { success: false, statusCode: 400, code: 'INVALID_AMOUNT', error: 'To‘lov summasi 0 dan katta bo‘lishi shart.' };
    }

    const existing = db.findUniversalPaymentByIdempotencyKey(params.idempotencyKey);
    if (existing) {
      if (existing.branch_id !== params.branchId) {
        return {
          success: false,
          statusCode: 403,
          code: 'CROSS_BRANCH_FORBIDDEN',
          error: 'Bu idempotency kaliti boshqa filialga tegishli.',
        };
      }
      if (existing.status === 'TIMEOUT_UNKNOWN') {
        return {
          success: false,
          statusCode: 409,
          code: 'TIMEOUT_STATUS_CHECK_REQUIRED',
          error: 'Oldingi tranzaksiya holati noaniq (TIMEOUT_UNKNOWN). Ikkinchi marta pul yechishdan oldin statusni tekshiring.',
          transaction: existing,
        };
      }
      return {
        success: true,
        statusCode: 200,
        idempotentHit: true,
        transaction: existing,
      };
    }

    // Resolve terminal configuration strictly scoped to branch + register
    let terminalCfg: IntegrationConfigurationRecord | undefined;
    if (params.configurationId) {
      const explicit = db.getIntegrationConfigurationById(params.configurationId);
      if (!explicit) {
        return { success: false, statusCode: 404, code: 'TERMINAL_CONFIG_NOT_FOUND', error: 'Terminal konfiguratsiyasi topilmadi.' };
      }
      if (explicit.branch_id !== params.branchId) {
        return {
          success: false,
          statusCode: 403,
          code: 'CROSS_BRANCH_TERMINAL_FORBIDDEN',
          error: 'Boshqa filial terminalidan foydalanish taqiqlanadi.',
        };
      }
      terminalCfg = explicit;
    } else {
      const regAssignments = db
        .getRegisterIntegrations(params.branchId, params.registerId)
        .filter((a) => a.enabled && a.provider_category === 'BANK_TERMINAL');
      const upperMethod = String(params.paymentMethod || 'UZCARD').toUpperCase();
      const matched =
        regAssignments.find((a) => a.payment_methods.some((m) => m.toUpperCase() === upperMethod)) ||
        regAssignments.find((a) => a.is_default) ||
        regAssignments[0];
      if (matched) {
        terminalCfg = db.getIntegrationConfigurationById(matched.configuration_id);
      }
    }

    if (!terminalCfg || !terminalCfg.enabled) {
      return {
        success: false,
        statusCode: 404,
        code: 'NO_ACTIVE_REGISTER_TERMINAL',
        error: `${params.registerId} kassasiga faol bank terminali biriktirilmagan.`,
      };
    }
    if (terminalCfg.branch_id !== params.branchId) {
      return {
        success: false,
        statusCode: 403,
        code: 'CROSS_BRANCH_TERMINAL_FORBIDDEN',
        error: 'Terminal boshqa filialga tegishli.',
      };
    }

    const adapter = connectorRegistry.getAdapter(terminalCfg.connector_id);
    if (!adapter || !adapter.terminalCharge) {
      return {
        success: false,
        statusCode: 400,
        code: 'TERMINAL_CAPABILITY_UNSUPPORTED',
        error: 'Connector bank terminal to‘lovini qo‘llab-quvvatlamaydi.',
      };
    }

    const now = new Date().toISOString();
    const txId = `upay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const tx: UniversalPaymentTransactionRecord = {
      transaction_id: txId,
      order_id: params.orderId || null,
      sale_id: params.saleId || null,
      branch_id: params.branchId,
      register_id: params.registerId,
      configuration_id: terminalCfg.id,
      provider_id: terminalCfg.provider_id,
      connector_id: terminalCfg.connector_id,
      terminal_id: terminalCfg.config_values?.terminal_id
        ? String(terminalCfg.config_values.terminal_id)
        : null,
      payment_method: params.paymentMethod.toUpperCase(),
      amount: params.amount,
      currency: terminalCfg.currency || 'UZS',
      status: 'PROCESSING',
      idempotency_key: params.idempotencyKey,
      environment: terminalCfg.environment,
      is_simulated: adapter.manifest.maturity === 'SIMULATED_TEST' || terminalCfg.environment === 'SANDBOX',
      fiscal_status: 'NOT_REQUIRED',
      reconciliation_status: 'PENDING',
      created_by: params.actor.name,
      created_at: now,
      updated_at: now,
    };

    db.upsertUniversalPaymentTransaction(tx);
    this.addPaymentEvent({
      transactionId: tx.transaction_id,
      branchId: tx.branch_id,
      eventType: 'TERMINAL_CHARGE_STARTED',
      fromStatus: 'CREATED',
      toStatus: 'PROCESSING',
      message: `${terminalCfg.display_name} terminaliga ${params.amount} ${tx.currency} avtomatik yuborildi.`,
      actor: params.actor.name,
    });

    const creds = credentialVault.decryptForServerRuntime(terminalCfg.id);
    const bankOutcomeParam =
      params.simulateOutcome === 'BANK_PAID_FISCAL_FAILED' ? 'NORMAL' : params.simulateOutcome;

    const chargeResult = await connectorRuntime.execute({
      adapter,
      operation: 'TERMINAL_CHARGE',
      ctx: {
        branchId: params.branchId,
        configuration: terminalCfg,
        credentials: creds,
        environment: terminalCfg.environment,
      },
      sanitizedInput: {
        transactionId: tx.transaction_id,
        amount: tx.amount,
        paymentMethod: tx.payment_method,
        registerId: params.registerId,
      },
      fn: () =>
        adapter.terminalCharge!(
          {
            branchId: params.branchId,
            configuration: terminalCfg!,
            credentials: creds,
            environment: terminalCfg!.environment,
          },
          {
            transactionId: tx.transaction_id,
            amount: tx.amount,
            currency: tx.currency,
            idempotencyKey: tx.idempotency_key,
            orderId: tx.order_id,
            saleId: tx.sale_id,
            paymentMethod: tx.payment_method,
            simulateOutcome: bankOutcomeParam,
          }
        ),
    });

    const nextStatus: UniversalPaymentStatus =
      chargeResult.outcome === 'PAID'
        ? 'PAID'
        : chargeResult.outcome === 'TIMEOUT_UNKNOWN'
        ? 'TIMEOUT_UNKNOWN'
        : chargeResult.outcome === 'DECLINED'
        ? 'DECLINED'
        : 'DECLINED';

    const settings = db.getIntegrationSettings();
    let updatedTx: UniversalPaymentTransactionRecord = {
      ...tx,
      status: nextStatus,
      provider_transaction_id: chargeResult.providerTransactionId || null,
      bank_settlement_ref: chargeResult.bankSettlementRef || null,
      approval_code: chargeResult.approvalCode || null,
      masked_pan_last4: chargeResult.maskedPanLast4 || null,
      is_simulated: chargeResult.isSimulated,
      error_code: chargeResult.errorCode || null,
      error_message: chargeResult.errorMessage || null,
      updated_at: new Date().toISOString(),
      paid_at: nextStatus === 'PAID' ? new Date().toISOString() : null,
      fiscal_status: nextStatus === 'PAID' && settings.auto_fiscalize_after_terminal_paid ? 'FISCAL_PENDING' : 'NOT_REQUIRED',
    };
    db.upsertUniversalPaymentTransaction(updatedTx);

    this.addPaymentEvent({
      transactionId: updatedTx.transaction_id,
      branchId: updatedTx.branch_id,
      eventType: `TERMINAL_RESULT_${nextStatus}`,
      fromStatus: 'PROCESSING',
      toStatus: nextStatus,
      message: chargeResult.ok
        ? `Bank tasdiqladi (RRN: ${updatedTx.provider_transaction_id || '-'}, Auth: ${updatedTx.approval_code || '-'})`
        : chargeResult.errorMessage || `Terminal xatosi: ${chargeResult.errorCode || nextStatus}`,
      actor: params.actor.name,
    });

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: params.branchId,
      actor_id: params.actor.id,
      actor_name: params.actor.name,
      actor_role: params.actor.role,
      action: 'PAYMENT_INITIATED',
      entity_type: 'payment_transaction',
      entity_id: updatedTx.transaction_id,
      summary: `POS Terminal to‘lovi (${updatedTx.payment_method}) natijasi: ${updatedTx.status}`,
      metadata: {
        amount: updatedTx.amount,
        register_id: params.registerId,
        provider_id: updatedTx.provider_id,
      },
      created_at: new Date().toISOString(),
    });

    if (nextStatus !== 'PAID') {
      return {
        success: false,
        statusCode:
          chargeResult.outcome === 'TIMEOUT_UNKNOWN'
            ? 504
            : chargeResult.outcome === 'SDK_REQUIRED'
            ? 424
            : 402,
        code: chargeResult.errorCode,
        error: chargeResult.errorMessage,
        transaction: updatedTx,
      };
    }

    // Step 9: Automatic Fiscalization (if active fiscal provider exists or explicitly requested)
    let fiscalTx: FiscalTransactionRecord | undefined;
    if (settings.auto_fiscalize_after_terminal_paid || params.simulateOutcome === 'BANK_PAID_FISCAL_FAILED') {
      const fiscalRes = await fiscalOrchestrator.issueFiscalReceipt({
        branchId: params.branchId,
        registerId: params.registerId,
        paymentTransactionId: updatedTx.transaction_id,
        orderId: params.orderId,
        saleId: params.saleId,
        items:
          params.items && params.items.length > 0
            ? params.items
            : [
                {
                  name: 'Savdo cheki',
                  quantity: 1,
                  unit_price: params.amount,
                  discount: 0,
                  vat_rate_pct: 12,
                  vat_amount: Number(((params.amount * 12) / 112).toFixed(2)),
                  total: params.amount,
                },
              ],
        totalAmount: params.amount,
        cashAmount: 0,
        cardAmount: params.amount,
        actor: params.actor,
        simulateOutcome:
          params.simulateOutcome === 'BANK_PAID_FISCAL_FAILED' ? 'FISCAL_FAILED' : 'NORMAL',
      });
      fiscalTx = fiscalRes.fiscalTransaction;
      // Reload payment tx since FiscalOrchestrator updates its fiscal_status safely without changing PAID
      updatedTx = db.getUniversalPaymentTransactionById(updatedTx.transaction_id) || updatedTx;
    }

    // Step 10: Separate 3-type receipt printing (offline printer never fails the confirmed sale!)
    const printRes = await receiptOrchestrator.printSaleDocuments({
      branchId: params.branchId,
      registerId: params.registerId,
      saleReferenceId: params.saleId || updatedTx.transaction_id,
      bankSlipPayload: {
        terminal_id: updatedTx.terminal_id,
        rrn: updatedTx.provider_transaction_id,
        approval_code: updatedTx.approval_code,
        amount: updatedTx.amount,
        method: updatedTx.payment_method,
      },
      fiscalReceiptPayload:
        fiscalTx && fiscalTx.status === 'FISCAL_COMPLETED'
          ? {
              fiscal_id: fiscalTx.fiscal_id,
              fiscal_sign: fiscalTx.fiscal_sign,
              qr_code_url: fiscalTx.qr_code_url,
              total_amount: fiscalTx.total_amount,
            }
          : null,
      saleReceiptPayload: {
        sale_id: params.saleId || updatedTx.transaction_id,
        amount: updatedTx.amount,
        payment_method: updatedTx.payment_method,
      },
      actor: params.actor,
    });

    return {
      success: true,
      statusCode: 200,
      transaction: updatedTx,
      fiscalTransaction: fiscalTx,
      printLogs: printRes.logs,
      printWarnings: printRes.warnings,
    };
  }

  public async initiateOnlinePayment(params: {
    branchId: string;
    configurationId: string;
    amount: number;
    paymentMethod: string;
    idempotencyKey: string;
    orderId?: string;
    saleId?: string;
    actor: { id: string; name: string; role: string };
    simulateOutcome?: 'NORMAL' | 'DECLINED';
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    redirectUrl?: string;
    transaction?: UniversalPaymentTransactionRecord;
  }> {
    const existing = db.findUniversalPaymentByIdempotencyKey(params.idempotencyKey);
    if (existing) {
      return { success: true, statusCode: 200, transaction: existing };
    }

    const cfg = db.getIntegrationConfigurationById(params.configurationId);
    if (!cfg) {
      return { success: false, statusCode: 404, code: 'CONFIG_NOT_FOUND', error: 'To‘lov konfiguratsiyasi topilmadi.' };
    }
    if (cfg.branch_id !== params.branchId) {
      return { success: false, statusCode: 403, code: 'CROSS_BRANCH_FORBIDDEN', error: 'Boshqa filial integratsiyasi taqiqlanadi.' };
    }
    if (!cfg.enabled) {
      return { success: false, statusCode: 409, code: 'CONFIG_DISABLED', error: 'To‘lov provayderi faol emas.' };
    }

    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter || !adapter.createPayment) {
      return { success: false, statusCode: 400, code: 'CREATE_PAYMENT_UNSUPPORTED', error: 'Connector to‘lov yaratishni qo‘llab-quvvatlamaydi.' };
    }

    const now = new Date().toISOString();
    const tx: UniversalPaymentTransactionRecord = {
      transaction_id: `upay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      order_id: params.orderId || null,
      sale_id: params.saleId || null,
      branch_id: params.branchId,
      configuration_id: cfg.id,
      provider_id: cfg.provider_id,
      connector_id: cfg.connector_id,
      payment_method: params.paymentMethod.toUpperCase(),
      amount: params.amount,
      currency: cfg.currency || 'UZS',
      status: 'CREATED',
      idempotency_key: params.idempotencyKey,
      environment: cfg.environment,
      is_simulated: cfg.environment === 'SANDBOX',
      fiscal_status: 'NOT_REQUIRED',
      reconciliation_status: 'PENDING',
      created_by: params.actor.name,
      created_at: now,
      updated_at: now,
    };
    db.upsertUniversalPaymentTransaction(tx);

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const res = await connectorRuntime.execute({
      adapter,
      operation: 'CREATE_PAYMENT',
      ctx: {
        branchId: params.branchId,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: {
        transactionId: tx.transaction_id,
        amount: tx.amount,
        providerId: cfg.provider_id,
      },
      fn: () =>
        adapter.createPayment!(
          {
            branchId: params.branchId,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            transactionId: tx.transaction_id,
            amount: tx.amount,
            currency: tx.currency,
            idempotencyKey: tx.idempotency_key,
            orderId: tx.order_id,
            saleId: tx.sale_id,
            paymentMethod: tx.payment_method,
            simulateOutcome: params.simulateOutcome,
          }
        ),
    });

    const nextStatus: UniversalPaymentStatus =
      res.outcome === 'PAID'
        ? 'PAID'
        : res.outcome === 'DECLINED'
        ? 'DECLINED'
        : 'PENDING';

    const updated: UniversalPaymentTransactionRecord = {
      ...tx,
      status: nextStatus,
      provider_transaction_id: res.providerTransactionId || null,
      error_code: res.errorCode || null,
      error_message: res.errorMessage || null,
      updated_at: new Date().toISOString(),
      paid_at: nextStatus === 'PAID' ? new Date().toISOString() : null,
    };
    db.upsertUniversalPaymentTransaction(updated);

    this.addPaymentEvent({
      transactionId: updated.transaction_id,
      branchId: updated.branch_id,
      eventType: 'ONLINE_PAYMENT_CREATED',
      fromStatus: 'CREATED',
      toStatus: nextStatus,
      message: res.ok
        ? `${cfg.provider_id} to‘lov yaratildi (${nextStatus}).`
        : res.errorMessage || 'To‘lov yaratishda xatolik.',
      actor: params.actor.name,
    });

    return {
      success: res.ok,
      statusCode: res.ok ? 200 : 400,
      code: res.errorCode,
      error: res.errorMessage,
      redirectUrl: res.redirectUrl,
      transaction: updated,
    };
  }

  public async checkTransactionStatus(params: {
    transactionId: string;
    branchId: string;
    actor: { id: string; name: string; role: string };
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    transaction?: UniversalPaymentTransactionRecord;
  }> {
    const tx = db.getUniversalPaymentTransactionById(params.transactionId);
    if (!tx) {
      return { success: false, statusCode: 404, code: 'TRANSACTION_NOT_FOUND', error: 'Tranzaksiya topilmadi.' };
    }
    if (tx.branch_id !== params.branchId && params.actor.role !== 'SUPER_ADMIN') {
      return { success: false, statusCode: 403, code: 'CROSS_BRANCH_FORBIDDEN', error: 'Boshqa filial tranzaksiyasini tekshirish taqiqlanadi.' };
    }

    const cfg = tx.configuration_id ? db.getIntegrationConfigurationById(tx.configuration_id) : undefined;
    const adapter = connectorRegistry.getAdapter(tx.connector_id);
    if (!cfg || !adapter) {
      return { success: false, statusCode: 404, code: 'ADAPTER_OR_CONFIG_NOT_FOUND', error: 'Connector topilmadi.' };
    }

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const checkFn = adapter.terminalStatus || adapter.checkStatus;
    if (!checkFn) {
      return { success: false, statusCode: 400, code: 'STATUS_CHECK_NOT_SUPPORTED', error: 'Status tekshirish qo‘llab-quvvatlanmaydi.' };
    }

    const res = await connectorRuntime.execute({
      adapter,
      operation: adapter.terminalStatus ? 'TERMINAL_STATUS' : 'CHECK_STATUS',
      ctx: {
        branchId: tx.branch_id,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: { transactionId: tx.transaction_id, currentStatus: tx.status },
      fn: () =>
        checkFn(
          {
            branchId: tx.branch_id,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            transactionId: tx.transaction_id,
            providerTransactionId: tx.provider_transaction_id,
            currentStatus: tx.status,
          }
        ),
    });

    const nextStatus: UniversalPaymentStatus =
      res.outcome === 'PAID'
        ? 'PAID'
        : res.outcome === 'DECLINED'
        ? 'DECLINED'
        : res.outcome === 'TIMEOUT_UNKNOWN'
        ? 'TIMEOUT_UNKNOWN'
        : tx.status;

    const prevStatus = tx.status;
    const updated: UniversalPaymentTransactionRecord = {
      ...tx,
      status: nextStatus,
      provider_transaction_id: res.providerTransactionId || tx.provider_transaction_id || null,
      approval_code: res.approvalCode || tx.approval_code || null,
      masked_pan_last4: res.maskedPanLast4 || tx.masked_pan_last4 || null,
      error_code: res.errorCode || null,
      error_message: res.errorMessage || null,
      updated_at: new Date().toISOString(),
      paid_at: nextStatus === 'PAID' ? tx.paid_at || new Date().toISOString() : tx.paid_at,
    };
    db.upsertUniversalPaymentTransaction(updated);

    this.addPaymentEvent({
      transactionId: updated.transaction_id,
      branchId: updated.branch_id,
      eventType: 'STATUS_CHECK_RESOLVED',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      message: `Status tekshiruvi: ${prevStatus} -> ${nextStatus}`,
      actor: params.actor.name,
    });

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: updated.branch_id,
      actor_id: params.actor.id,
      actor_name: params.actor.name,
      actor_role: params.actor.role,
      action: 'PAYMENT_STATUS_CHECKED',
      entity_type: 'payment_transaction',
      entity_id: updated.transaction_id,
      summary: `Tranzaksiya statusi tekshirildi: ${prevStatus} -> ${nextStatus}`,
      created_at: new Date().toISOString(),
    });

    return {
      success: res.ok,
      statusCode: res.ok ? 200 : 424,
      code: res.errorCode,
      error: res.errorMessage,
      transaction: updated,
    };
  }

  public async refundPayment(params: {
    transactionId: string;
    branchId: string;
    reason?: string;
    actor: { id: string; name: string; role: string };
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    transaction?: UniversalPaymentTransactionRecord;
  }> {
    const tx = db.getUniversalPaymentTransactionById(params.transactionId);
    if (!tx) {
      return { success: false, statusCode: 404, code: 'TRANSACTION_NOT_FOUND', error: 'Tranzaksiya topilmadi.' };
    }
    if (tx.branch_id !== params.branchId && params.actor.role !== 'SUPER_ADMIN') {
      return { success: false, statusCode: 403, code: 'CROSS_BRANCH_FORBIDDEN', error: 'Boshqa filial tranzaksiyasini qaytarish taqiqlanadi.' };
    }

    const adapter = connectorRegistry.getAdapter(tx.connector_id);
    if (!adapter || !adapter.manifest.capabilities.supports_refund || !adapter.refundPayment) {
      return {
        success: false,
        statusCode: 400,
        code: 'REFUND_NOT_SUPPORTED',
        error: `${tx.provider_id} connectorida refund amaliyoti qo‘llab-quvvatlanmaydi.`,
      };
    }

    if (tx.status !== 'PAID') {
      return { success: false, statusCode: 409, code: 'INVALID_REFUND_STATE', error: `Faqat PAID holatidagi to‘lovni qaytarish mumkin (hozir: ${tx.status}).` };
    }

    const cfg = tx.configuration_id ? db.getIntegrationConfigurationById(tx.configuration_id) : undefined;
    if (!cfg) {
      return { success: false, statusCode: 404, code: 'CONFIG_NOT_FOUND', error: 'Konfiguratsiya topilmadi.' };
    }
    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const res = await connectorRuntime.execute({
      adapter,
      operation: 'REFUND_PAYMENT',
      ctx: {
        branchId: tx.branch_id,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: { transactionId: tx.transaction_id, amount: tx.amount, reason: params.reason || '' },
      fn: () =>
        adapter.refundPayment!(
          {
            branchId: tx.branch_id,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            transactionId: tx.transaction_id,
            providerTransactionId: tx.provider_transaction_id,
            amount: tx.amount,
            reason: params.reason,
          }
        ),
    });

    if (!res.ok) {
      return { success: false, statusCode: 400, code: res.errorCode, error: res.errorMessage };
    }

    const updated: UniversalPaymentTransactionRecord = {
      ...tx,
      status: 'REFUNDED',
      updated_at: new Date().toISOString(),
    };
    db.upsertUniversalPaymentTransaction(updated);

    this.addPaymentEvent({
      transactionId: updated.transaction_id,
      branchId: updated.branch_id,
      eventType: 'PAYMENT_REFUNDED',
      fromStatus: 'PAID',
      toStatus: 'REFUNDED',
      message: `To‘lov qaytarildi (${res.refundRef || 'REF'}). Sabab: ${params.reason || '-'}`,
      actor: params.actor.name,
    });

    return { success: true, statusCode: 200, transaction: updated };
  }
}

export const paymentOrchestrator = new PaymentOrchestrator();
