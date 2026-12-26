import { db } from '../services/database';
import type {
  HardwareDevice,
  PaymentTerminalProviderId,
  PaymentTerminalTransaction,
  PaymentTerminalTransactionStatus,
} from '../types';

const SENSITIVE_CARD_KEYS = new Set([
  'pan',
  'cardnumber',
  'card_number',
  'fullpan',
  'full_pan',
  'cvv',
  'cvc',
  'cvv2',
  'pin',
  'pinblock',
  'pin_block',
  'track1',
  'track2',
  'track3',
  'magstripe',
]);

export function detectSensitiveCardFields(obj: unknown, pathPrefix = ''): string[] {
  const found: string[] = [];
  if (!obj || typeof obj !== 'object') return found;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      found.push(...detectSensitiveCardFields(item, `${pathPrefix}[${idx}]`));
    });
    return found;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const cleanKey = k.toLowerCase().trim();
    const fullPath = pathPrefix ? `${pathPrefix}.${k}` : k;
    if (SENSITIVE_CARD_KEYS.has(cleanKey)) {
      found.push(fullPath);
      continue;
    }
    if (typeof v === 'string' && /^(?:\d[ -]?){13,19}$/.test(v.trim()) && !k.toLowerCase().includes('id')) {
      found.push(`${fullPath}(raw_pan_pattern)`);
      continue;
    }
    if (v && typeof v === 'object') {
      found.push(...detectSensitiveCardFields(v, fullPath));
    }
  }
  return found;
}

export function sanitizeTerminalPayload<T extends Record<string, any>>(payload: T): T {
  const cloned = JSON.parse(JSON.stringify(payload || {}));
  const scrub = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(scrub);
      return;
    }
    for (const key of Object.keys(node)) {
      if (SENSITIVE_CARD_KEYS.has(key.toLowerCase().trim())) {
        delete node[key];
      } else if (typeof node[key] === 'object') {
        scrub(node[key]);
      }
    }
  };
  scrub(cloned);
  return cloned;
}

export interface TerminalChargeRequest {
  txId: string;
  amount: number;
  currency: 'UZS';
  idempotencyKey: string;
  branchId: string;
  registerId: string;
  device: HardwareDevice;
  simulateOutcome?: 'NORMAL' | 'TIMEOUT_UNKNOWN' | 'BANK_PAID_FISCAL_FAILED' | 'DECLINED';
}

export interface TerminalAdapterResult {
  outcome: 'PAID' | 'TIMEOUT_UNKNOWN' | 'DECLINED' | 'SDK_REQUIRED';
  externalRrn?: string;
  approvalCode?: string;
  maskedPanLast4?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ITerminalAdapter {
  readonly providerId: PaymentTerminalProviderId;
  readonly displayName: string;
  readonly maturity: 'SIMULATED_TEST' | 'ADAPTER_INTERFACE_ONLY';
  readonly requiresOfficialSdkAndDevice: boolean;
  readonly supportedTransports: string[];
  charge(req: TerminalChargeRequest): Promise<TerminalAdapterResult>;
  checkStatus(tx: PaymentTerminalTransaction, device?: HardwareDevice): Promise<TerminalAdapterResult>;
  cancel(tx: PaymentTerminalTransaction, device?: HardwareDevice): Promise<{ success: boolean; error?: string }>;
}

class SimulatedEcrTestAdapter implements ITerminalAdapter {
  public readonly providerId: PaymentTerminalProviderId = 'SIMULATED_ECR_TEST';
  public readonly displayName = 'Simulated ECR Test Terminal (Offline Test Adapter)';
  public readonly maturity = 'SIMULATED_TEST' as const;
  public readonly requiresOfficialSdkAndDevice = false;
  public readonly supportedTransports = ['TCP_IP_LAN', 'COM_RS232', 'USB'];

  public async charge(req: TerminalChargeRequest): Promise<TerminalAdapterResult> {
    if (req.simulateOutcome === 'TIMEOUT_UNKNOWN') {
      return {
        outcome: 'TIMEOUT_UNKNOWN',
        errorCode: 'TERMINAL_TIMEOUT',
        errorMessage: 'Bank terminalidan javob kutish vaqti tugadi. Qayta yechishdan oldin holatni tekshirish (checkStatus) majburiy.',
      };
    }
    if (req.simulateOutcome === 'DECLINED') {
      return {
        outcome: 'DECLINED',
        errorCode: 'CARD_DECLINED',
        errorMessage: 'Karta amaliyoti bank tomonidan rad etildi (test simulyatsiya).',
      };
    }
    return {
      outcome: 'PAID',
      externalRrn: `SIMRRN-${Date.now().toString().slice(-8)}`,
      approvalCode: `SIM${Math.floor(100000 + Math.random() * 899999)}`,
      maskedPanLast4: '8600',
    };
  }

  public async checkStatus(tx: PaymentTerminalTransaction): Promise<TerminalAdapterResult> {
    if (tx.status === 'TIMEOUT_UNKNOWN') {
      return {
        outcome: 'PAID',
        externalRrn: tx.external_rrn || `RCVRRN-${Date.now().toString().slice(-8)}`,
        approvalCode: tx.approval_code || 'RCV771204',
        maskedPanLast4: tx.masked_pan_last4 || '8600',
      };
    }
    return {
      outcome: tx.status === 'PAID' || tx.status === 'PAID_NO_FISCAL' || tx.status === 'RECONCILED' ? 'PAID' : 'DECLINED',
      externalRrn: tx.external_rrn,
      approvalCode: tx.approval_code,
      maskedPanLast4: tx.masked_pan_last4,
    };
  }

  public async cancel(): Promise<{ success: boolean; error?: string }> {
    return { success: true };
  }
}

function makeUnverifiedBankAdapter(
  providerId: PaymentTerminalProviderId,
  displayName: string,
  supportedTransports: string[]
): ITerminalAdapter {
  return {
    providerId,
    displayName,
    maturity: 'ADAPTER_INTERFACE_ONLY',
    requiresOfficialSdkAndDevice: true,
    supportedTransports,
    async charge(): Promise<TerminalAdapterResult> {
      return {
        outcome: 'SDK_REQUIRED',
        errorCode: 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
        errorMessage: `${displayName} haqiqiy bank terminali va rasmiy lokal agent SDK ulanmagan (UNVERIFIED).`,
      };
    },
    async checkStatus(): Promise<TerminalAdapterResult> {
      return {
        outcome: 'SDK_REQUIRED',
        errorCode: 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
        errorMessage: `${displayName} holatini tekshirish uchun haqiqiy terminal SDK ulanishi zarur.`,
      };
    },
    async cancel(): Promise<{ success: boolean; error?: string }> {
      return {
        success: false,
        error: `${displayName} bekor qilish uchun rasmiy terminal SDK ulanishi zarur.`,
      };
    },
  };
}

export class TerminalAdapterRegistry {
  private readonly adapters = new Map<PaymentTerminalProviderId, ITerminalAdapter>();

  constructor() {
    this.register(new SimulatedEcrTestAdapter());
    this.register(makeUnverifiedBankAdapter('SQB_UZCARD', 'SQB / UzCard ECR Terminal', ['COM_RS232', 'USB', 'TCP_IP_LAN']));
    this.register(makeUnverifiedBankAdapter('SQB_HUMO', 'SQB / Humo ARCUS2 Terminal', ['TCP_IP_LAN', 'COM_RS232', 'USB']));
    this.register(makeUnverifiedBankAdapter('STANDARD_ECR', 'Standard ECR / PAX / Ingenico Bridge', ['TCP_IP_LAN', 'COM_RS232', 'USB', 'WIFI']));
  }

  public register(adapter: ITerminalAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  public get(providerId: PaymentTerminalProviderId): ITerminalAdapter | undefined {
    return this.adapters.get(providerId);
  }

  public listCapabilities() {
    return Array.from(this.adapters.values()).map((a) => ({
      provider_id: a.providerId,
      display_name: a.displayName,
      maturity: a.maturity,
      requires_official_sdk_and_device: a.requiresOfficialSdkAndDevice,
      supported_transports: a.supportedTransports,
    }));
  }
}

export const terminalAdapterRegistry = new TerminalAdapterRegistry();

export class PaymentTerminalPlatform {
  public async initiatePayment(params: {
    branchId: string;
    registerId: string;
    deviceId: string;
    providerId?: PaymentTerminalProviderId;
    amount: number;
    idempotencyKey: string;
    saleId?: string;
    orderId?: string;
    shiftId?: string;
    actor?: { id?: string; name?: string };
    rawPayload?: Record<string, any>;
    simulateOutcome?: 'NORMAL' | 'TIMEOUT_UNKNOWN' | 'BANK_PAID_FISCAL_FAILED' | 'DECLINED';
    requireFiscalReceipt?: boolean;
    fiscalIssueFn?: (tx: PaymentTerminalTransaction) => Promise<{ ok: boolean; receiptId?: string; error?: string }>;
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    idempotentHit?: boolean;
    transaction?: PaymentTerminalTransaction;
  }> {
    if (params.rawPayload) {
      const violations = detectSensitiveCardFields(params.rawPayload);
      if (violations.length > 0) {
        return {
          success: false,
          statusCode: 400,
          code: 'PCI_SENSITIVE_DATA_FORBIDDEN',
          error: `Xavfsizlik cheklovi: karta PAN/CVV/Track2 maydonlari qabul qilinmaydi (${violations.join(', ')}).`,
        };
      }
    }

    const cleanAmount = Math.round(Number(params.amount) || 0);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { success: false, statusCode: 400, code: 'INVALID_AMOUNT', error: 'To‘lov summasi 0 dan katta bo‘lishi shart' };
    }

    if (!params.idempotencyKey || !params.idempotencyKey.trim()) {
      return { success: false, statusCode: 400, code: 'IDEMPOTENCY_KEY_REQUIRED', error: 'idempotency_key majburiy' };
    }

    const existing = db.findPaymentTerminalTxByIdempotencyKey(params.idempotencyKey.trim());
    if (existing) {
      if (existing.branch_id !== params.branchId) {
        return {
          success: false,
          statusCode: 403,
          code: 'BRANCH_ACCESS_DENIED',
          error: 'Ushbu tranzaksiya boshqa filialga tegishli.',
        };
      }
      if (existing.status === 'TIMEOUT_UNKNOWN') {
        return {
          success: false,
          statusCode: 409,
          code: 'STATUS_CHECK_REQUIRED_BEFORE_RETRY',
          error: 'Tranzaksiya TIMEOUT_UNKNOWN holatida. Ikki marta yechilishining oldini olish uchun avval status-check bajarilishi shart.',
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

    // Check if an active TIMEOUT_UNKNOWN exists for same sale/order even under a different key
    if (params.saleId || params.orderId) {
      const priorTimeout = db
        .getPaymentTerminalTransactions({ branchId: params.branchId, status: 'TIMEOUT_UNKNOWN' })
        .find((t) => (params.saleId && t.sale_id === params.saleId) || (params.orderId && t.order_id === params.orderId));
      if (priorTimeout) {
        return {
          success: false,
          statusCode: 409,
          code: 'STATUS_CHECK_REQUIRED_BEFORE_RETRY',
          error: 'Ushbu buyurtma/savdo bo‘yicha TIMEOUT_UNKNOWN tranzaksiya mavjud. Avval terminal holatini tekshiring.',
          transaction: priorTimeout,
        };
      }
    }

    const device = db.getHardwareDeviceById(params.deviceId);
    if (!device) {
      return { success: false, statusCode: 404, code: 'DEVICE_NOT_FOUND', error: 'To‘lov terminali topilmadi' };
    }
    if (device.branch_id !== params.branchId) {
      return {
        success: false,
        statusCode: 403,
        code: 'BRANCH_ACCESS_DENIED',
        error: 'Boshqa filialning bank terminalidan foydalanish taqiqlangan (403).',
      };
    }
    if (device.register_id && params.registerId && device.register_id !== params.registerId) {
      return {
        success: false,
        statusCode: 403,
        code: 'REGISTER_MISMATCH',
        error: 'Terminal tanlangan kassaga biriktirilmagan.',
      };
    }

    const register = db.getCashRegisterById(params.registerId);
    if (register && register.branch_id !== params.branchId) {
      return {
        success: false,
        statusCode: 403,
        code: 'BRANCH_ACCESS_DENIED',
        error: 'Kassa boshqa filialga tegishli.',
      };
    }

    const providerId = params.providerId || ((device.adapter_id as PaymentTerminalProviderId) || 'SIMULATED_ECR_TEST');
    const adapter = terminalAdapterRegistry.get(providerId);
    if (!adapter) {
      return { success: false, statusCode: 400, code: 'UNSUPPORTED_PROVIDER', error: `Noma’lum terminal adapteri: ${providerId}` };
    }

    const now = new Date().toISOString();
    const tx: PaymentTerminalTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      branch_id: params.branchId,
      register_id: params.registerId,
      device_id: device.id,
      provider_id: providerId,
      sale_id: params.saleId,
      order_id: params.orderId,
      shift_id: params.shiftId,
      amount: cleanAmount,
      currency: 'UZS',
      idempotency_key: params.idempotencyKey.trim(),
      status: 'PENDING',
      fiscal_status: params.requireFiscalReceipt ? 'PENDING' : 'NOT_REQUIRED',
      status_check_attempts: 0,
      created_by: params.actor?.name || params.actor?.id || 'pos',
      created_at: now,
      updated_at: now,
    };

    const result = await adapter.charge({
      txId: tx.id,
      amount: cleanAmount,
      currency: 'UZS',
      idempotencyKey: tx.idempotency_key,
      branchId: params.branchId,
      registerId: params.registerId,
      device,
      simulateOutcome: params.simulateOutcome,
    });

    if (result.outcome === 'SDK_REQUIRED') {
      tx.status = 'FAILED';
      tx.error_code = result.errorCode || 'OFFICIAL_SDK_AND_DEVICE_REQUIRED';
      tx.error_message = result.errorMessage;
      tx.updated_at = new Date().toISOString();
      db.upsertPaymentTerminalTransaction(tx);
      db.insertAuditLog({
        admin_id: params.actor?.id,
        admin_name: params.actor?.name,
        action: 'TERMINAL_CHARGE_UNVERIFIED_SDK',
        target_entity: tx.id,
        details: `${device.name} (${providerId}): ${result.errorMessage}`,
      });
      return {
        success: false,
        statusCode: 501,
        code: tx.error_code || 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
        error: result.errorMessage,
        transaction: tx,
      };
    }

    if (result.outcome === 'TIMEOUT_UNKNOWN') {
      tx.status = 'TIMEOUT_UNKNOWN';
      tx.error_code = result.errorCode || 'TERMINAL_TIMEOUT';
      tx.error_message = result.errorMessage;
      tx.updated_at = new Date().toISOString();
      db.upsertPaymentTerminalTransaction(tx);
      db.insertAuditLog({
        admin_id: params.actor?.id,
        admin_name: params.actor?.name,
        action: 'TERMINAL_TIMEOUT_UNKNOWN',
        target_entity: tx.id,
        details: `Terminal javobi uzildi (${tx.amount} UZS). Status-check majburiy.`,
      });
      return {
        success: false,
        statusCode: 504,
        code: 'TERMINAL_TIMEOUT_UNKNOWN',
        error: result.errorMessage,
        transaction: tx,
      };
    }

    if (result.outcome === 'DECLINED') {
      tx.status = 'FAILED';
      tx.error_code = result.errorCode || 'CARD_DECLINED';
      tx.error_message = result.errorMessage;
      tx.updated_at = new Date().toISOString();
      db.upsertPaymentTerminalTransaction(tx);
      return {
        success: false,
        statusCode: 402,
        code: tx.error_code,
        error: result.errorMessage,
        transaction: tx,
      };
    }

    // Bank charge succeeded
    tx.external_rrn = result.externalRrn;
    tx.approval_code = result.approvalCode;
    tx.masked_pan_last4 = result.maskedPanLast4;

    let fiscalOk = true;
    if (params.simulateOutcome === 'BANK_PAID_FISCAL_FAILED') {
      fiscalOk = false;
      tx.error_code = 'FISCAL_DEVICE_FAILED';
      tx.error_message = 'Bank to‘lovi yechildi, lekin fiskal chek chiqarishda xatolik yuz berdi.';
    } else if (params.requireFiscalReceipt && params.fiscalIssueFn) {
      const fRes = await params.fiscalIssueFn(tx);
      if (fRes.ok) {
        tx.fiscal_receipt_id = fRes.receiptId || `FISC-${Date.now()}`;
        tx.fiscal_status = 'ISSUED';
      } else {
        fiscalOk = false;
        tx.error_code = 'FISCAL_DEVICE_FAILED';
        tx.error_message = fRes.error || 'Fiskal modul chek chiqara olmadi.';
      }
    } else if (params.requireFiscalReceipt) {
      tx.fiscal_receipt_id = `FISC-${Date.now()}`;
      tx.fiscal_status = 'ISSUED';
    }

    if (!fiscalOk) {
      tx.status = 'PAID_NO_FISCAL';
      tx.fiscal_status = 'FAILED';
    } else {
      tx.status = 'PAID';
    }
    tx.updated_at = new Date().toISOString();
    db.upsertPaymentTerminalTransaction(tx);

    db.insertAuditLog({
      admin_id: params.actor?.id,
      admin_name: params.actor?.name,
      action: tx.status === 'PAID_NO_FISCAL' ? 'TERMINAL_PAID_NO_FISCAL' : 'TERMINAL_PAYMENT_PAID',
      target_entity: tx.id,
      details: `${providerId} ${tx.amount} UZS -> ${tx.status} (RRN: ${tx.external_rrn || '-'})`,
    });

    return {
      success: true,
      statusCode: 200,
      transaction: tx,
    };
  }

  public async checkTransactionStatus(
    txId: string,
    branchId: string,
    actor?: { id?: string; name?: string }
  ): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    transaction?: PaymentTerminalTransaction;
  }> {
    const tx = db.getPaymentTerminalTransactionById(txId);
    if (!tx) {
      return { success: false, statusCode: 404, error: 'Tranzaksiya topilmadi' };
    }
    if (tx.branch_id !== branchId) {
      return { success: false, statusCode: 403, code: 'BRANCH_ACCESS_DENIED', error: 'Boshqa filial tranzaksiyasiga kirish taqiqlangan' };
    }
    const adapter = terminalAdapterRegistry.get(tx.provider_id);
    if (!adapter) {
      return { success: false, statusCode: 400, error: 'Adapter topilmadi' };
    }
    const device = db.getHardwareDeviceById(tx.device_id);
    const res = await adapter.checkStatus(tx, device);

    tx.status_check_attempts = (tx.status_check_attempts || 0) + 1;
    tx.last_status_check_at = new Date().toISOString();

    if (res.outcome === 'SDK_REQUIRED') {
      tx.error_code = res.errorCode;
      tx.error_message = res.errorMessage;
      tx.updated_at = new Date().toISOString();
      db.upsertPaymentTerminalTransaction(tx);
      return { success: false, statusCode: 501, code: res.errorCode, error: res.errorMessage, transaction: tx };
    }

    if (res.outcome === 'PAID') {
      tx.external_rrn = res.externalRrn || tx.external_rrn;
      tx.approval_code = res.approvalCode || tx.approval_code;
      tx.masked_pan_last4 = res.maskedPanLast4 || tx.masked_pan_last4;
      tx.status = tx.fiscal_status === 'FAILED' ? 'PAID_NO_FISCAL' : 'PAID';
      tx.error_code = null;
      tx.error_message = null;
    } else if (res.outcome === 'DECLINED' && tx.status === 'TIMEOUT_UNKNOWN') {
      tx.status = 'FAILED';
      tx.error_code = res.errorCode || 'NOT_FOUND_ON_TERMINAL';
      tx.error_message = res.errorMessage || 'Terminalda tasdiqlangan to‘lov topilmadi.';
    }
    tx.updated_at = new Date().toISOString();
    db.upsertPaymentTerminalTransaction(tx);

    db.insertAuditLog({
      admin_id: actor?.id,
      admin_name: actor?.name,
      action: 'TERMINAL_STATUS_CHECKED',
      target_entity: tx.id,
      details: `Status tekshiruv natijasi: ${tx.status} (RRN: ${tx.external_rrn || '-'})`,
    });

    return { success: true, statusCode: 200, transaction: tx };
  }

  public retryFiscalization(
    txId: string,
    branchId: string,
    actor?: { id?: string; name?: string },
    fiscalReceiptId?: string
  ): {
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    transaction?: PaymentTerminalTransaction;
  } {
    const tx = db.getPaymentTerminalTransactionById(txId);
    if (!tx) {
      return { success: false, statusCode: 404, error: 'Tranzaksiya topilmadi' };
    }
    if (tx.branch_id !== branchId) {
      return { success: false, statusCode: 403, code: 'BRANCH_ACCESS_DENIED', error: 'Boshqa filial tranzaksiyasiga ruxsat yo‘q' };
    }
    if (tx.status !== 'PAID_NO_FISCAL') {
      return {
        success: false,
        statusCode: 400,
        code: 'INVALID_STATUS_FOR_FISCAL_RETRY',
        error: `Fiskalizatsiyani qayta urinish faqat PAID_NO_FISCAL holatida mumkin (hozirgi: ${tx.status}).`,
      };
    }

    tx.fiscal_receipt_id = fiscalReceiptId || `FISC-RCV-${Date.now()}`;
    tx.fiscal_status = 'ISSUED';
    tx.status = 'PAID';
    tx.error_code = null;
    tx.error_message = null;
    tx.updated_at = new Date().toISOString();
    db.upsertPaymentTerminalTransaction(tx);

    db.insertAuditLog({
      admin_id: actor?.id,
      admin_name: actor?.name,
      action: 'TERMINAL_FISCAL_RECOVERY_ISSUED',
      target_entity: tx.id,
      details: `PAID_NO_FISCAL tiklandi -> PAID (Fiskal chek: ${tx.fiscal_receipt_id})`,
    });

    return { success: true, statusCode: 200, transaction: tx };
  }

  public getReconciliationReport(branchId?: string): {
    total: number;
    timeout_unknown: PaymentTerminalTransaction[];
    paid_no_fiscal: PaymentTerminalTransaction[];
    all_recent: PaymentTerminalTransaction[];
  } {
    const all = db.getPaymentTerminalTransactions(branchId && branchId !== 'ALL' ? { branchId } : undefined);
    const sanitized = all.map((t) => sanitizeTerminalPayload(t));
    return {
      total: sanitized.length,
      timeout_unknown: sanitized.filter((t) => t.status === 'TIMEOUT_UNKNOWN'),
      paid_no_fiscal: sanitized.filter((t) => t.status === 'PAID_NO_FISCAL'),
      all_recent: sanitized.slice(0, 100),
    };
  }
}

export const paymentTerminalPlatform = new PaymentTerminalPlatform();
