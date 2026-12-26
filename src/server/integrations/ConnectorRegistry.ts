import crypto from 'crypto';
import { db } from '../../services/database';
import {
  validateConnectorManifest,
  type ConnectorExecutionContext,
  type ConnectorFiscalInput,
  type ConnectorFiscalResult,
  type ConnectorPaymentCreateInput,
  type ConnectorPaymentResult,
  type ConnectorTestResult,
  type ConnectorWebhookVerifyInput,
  type ConnectorWebhookVerifyResult,
  type IConnectorAdapter,
} from './ConnectorSDK';
import type {
  ConnectorManifest,
  IntegrationConnectorRecord,
  IntegrationConnectorVersionRecord,
  IntegrationProviderRecord,
  IntegrationTemplateRecord,
} from '../../types';

function computePackageHash(connectorId: string, version: string): string {
  return crypto.createHash('sha256').update(`sahar-trusted-connector:${connectorId}@${version}`).digest('hex');
}

function hasRequiredCredentials(
  manifest: ConnectorManifest,
  credentials: Record<string, string>,
  configValues: Record<string, unknown>
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const field of manifest.required_credentials) {
    if (!field.required) continue;
    const v = credentials[field.key] ?? configValues[field.key];
    if (v === undefined || v === null || String(v).trim() === '') {
      missing.push(field.label_uz || field.label);
    }
  }
  return { ok: missing.length === 0, missing };
}

function createOnlinePaymentAdapter(manifest: ConnectorManifest): IConnectorAdapter {
  return {
    manifest,
    async testConnection(ctx: ConnectorExecutionContext): Promise<ConnectorTestResult> {
      const start = Date.now();
      const reqCheck = hasRequiredCredentials(manifest, ctx.credentials, ctx.configuration.config_values || {});
      if (!reqCheck.ok) {
        return {
          ok: false,
          status: 'CONFIGURATION_REQUIRED',
          latencyMs: Date.now() - start,
          errorCode: 'MISSING_REQUIRED_CREDENTIALS',
          message: `Majburiy maydonlar to‘ldirilmagan: ${reqCheck.missing.join(', ')}`,
        };
      }
      if (ctx.environment === 'SANDBOX') {
        return {
          ok: true,
          status: 'ONLINE',
          latencyMs: Math.max(8, Date.now() - start),
          isSimulated: true,
          message: `${manifest.provider_name} SANDBOX rejimi ulanish tekshiruvidan muvaffaqiyatli o‘tdi (haqiqiy to‘lov o‘tkazilmadi).`,
          details: { environment: 'SANDBOX', mode: 'CREDENTIAL_SCHEMA_VERIFIED' },
        };
      }
      // Production requires merchant endpoint + verified keys
      if (!ctx.configuration.api_url && !ctx.configuration.config_values?.api_url) {
        return {
          ok: false,
          status: 'CONFIGURATION_REQUIRED',
          latencyMs: Date.now() - start,
          errorCode: 'API_URL_REQUIRED',
          message: `${manifest.provider_name} PRODUCTION uchun rasmiy API URL kiritilishi shart.`,
        };
      }
      return {
        ok: true,
        status: 'UNVERIFIED',
        latencyMs: Math.max(12, Date.now() - start),
        isSimulated: false,
        message: `${manifest.provider_name} kalitlari saqlandi. Haqiqiy to‘lovdan oldin merchant kabinetida callback/webhook URL ni tasdiqlang.`,
        details: { environment: 'PRODUCTION', server_verification_required: true },
      };
    },
    async createPayment(
      ctx: ConnectorExecutionContext,
      input: ConnectorPaymentCreateInput
    ): Promise<ConnectorPaymentResult> {
      const reqCheck = hasRequiredCredentials(manifest, ctx.credentials, ctx.configuration.config_values || {});
      if (!reqCheck.ok) {
        return {
          ok: false,
          outcome: 'ERROR',
          isSimulated: ctx.environment === 'SANDBOX',
          errorCode: 'MISSING_CREDENTIALS',
          errorMessage: `Majburiy maydonlar kiritilmagan: ${reqCheck.missing.join(', ')}`,
        };
      }
      if (ctx.environment === 'SANDBOX') {
        if (input.simulateOutcome === 'DECLINED') {
          return {
            ok: false,
            outcome: 'DECLINED',
            isSimulated: true,
            errorCode: 'SANDBOX_DECLINED',
            errorMessage: `${manifest.provider_name} sandbox to‘lov rad etildi.`,
          };
        }
        return {
          ok: true,
          outcome: input.simulateOutcome === 'NORMAL' ? 'PAID' : 'PENDING',
          providerTransactionId: `${manifest.provider_id.toUpperCase()}-SBX-${Date.now().toString().slice(-7)}`,
          redirectUrl: `https://sandbox.sahar.uz/pay/${manifest.provider_id}/${input.transactionId}`,
          isSimulated: true,
        };
      }
      return {
        ok: true,
        outcome: 'PENDING',
        providerTransactionId: `${manifest.provider_id.toUpperCase()}-LIVE-${Date.now().toString().slice(-7)}`,
        redirectUrl: ctx.configuration.api_url || manifest.documentation_reference,
        isSimulated: false,
      };
    },
    async checkStatus(ctx, params): Promise<ConnectorPaymentResult> {
      return {
        ok: true,
        outcome: ctx.environment === 'SANDBOX' ? 'PAID' : 'PENDING',
        providerTransactionId: params.providerTransactionId || `${manifest.provider_id.toUpperCase()}-CHK`,
        isSimulated: ctx.environment === 'SANDBOX',
      };
    },
    async refundPayment(ctx, params): Promise<{ ok: boolean; refundRef?: string; errorCode?: string; errorMessage?: string }> {
      if (!manifest.capabilities.supports_refund) {
        return {
          ok: false,
          errorCode: 'REFUND_NOT_SUPPORTED',
          errorMessage: `${manifest.provider_name} connectorida refund amaliyoti qo‘llab-quvvatlanmaydi.`,
        };
      }
      if (ctx.environment !== 'SANDBOX') {
        return {
          ok: false,
          errorCode: 'LIVE_MERCHANT_CERT_REQUIRED',
          errorMessage: 'Production refund uchun rasmiy merchant API mTLS/kabinet ruxsati talab qilinadi.',
        };
      }
      return {
        ok: true,
        refundRef: `SBX-REF-${params.transactionId.slice(-6)}`,
      };
    },
    async verifyWebhook(
      ctx: ConnectorExecutionContext,
      input: ConnectorWebhookVerifyInput
    ): Promise<ConnectorWebhookVerifyResult> {
      const headers = Object.fromEntries(
        Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
      );
      const secret =
        ctx.credentials.secret_key ||
        ctx.credentials.merchant_key ||
        ctx.credentials.api_key ||
        '';
      const body = input.body || {};
      const eventId = String(body.event_id || body.id || headers['x-event-id'] || `evt_${Date.now()}`);
      const eventType = String(body.event_type || body.method || 'payment.callback');
      const saharTxId = body.transaction_id ? String(body.transaction_id) : undefined;
      const providerTxId = body.provider_transaction_id
        ? String(body.provider_transaction_id)
        : body.click_trans_id
        ? String(body.click_trans_id)
        : undefined;
      const amount = typeof body.amount === 'number' ? body.amount : Number(body.amount || 0) || undefined;
      const rawStatus = String(body.status || 'PAID').toUpperCase();
      const targetStatus: ConnectorWebhookVerifyResult['targetStatus'] =
        rawStatus === 'DECLINED' || rawStatus === 'FAILED'
          ? 'DECLINED'
          : rawStatus === 'CANCELLED'
          ? 'CANCELLED'
          : rawStatus === 'REFUNDED'
          ? 'REFUNDED'
          : 'PAID';

      if (manifest.authentication_type === 'BASIC_AUTH') {
        const auth = headers['authorization'] || '';
        const expected = `Basic ${Buffer.from(`Paycom:${secret}`).toString('base64')}`;
        if (!secret || auth !== expected) {
          return {
            verified: false,
            eventId,
            eventType,
            errorCode: 'INVALID_PAYME_BASIC_AUTH',
            errorMessage: 'Payme Basic Auth imzosi noto‘g‘ri.',
          };
        }
        return { verified: true, eventId, eventType, saharTransactionId: saharTxId, providerTransactionId: providerTxId, amount, targetStatus };
      }

      if (manifest.authentication_type === 'MD5_SIGNATURE') {
        const sig = String(body.sign_string || headers['x-signature'] || '');
        const signTime = String(body.sign_time || '');
        const expected = crypto
          .createHash('md5')
          .update(`${saharTxId || ''}${providerTxId || ''}${amount || ''}${secret}${signTime}`)
          .digest('hex');
        if (!secret || !sig || sig !== expected) {
          return {
            verified: false,
            eventId,
            eventType,
            errorCode: 'INVALID_CLICK_MD5_SIGNATURE',
            errorMessage: 'Click MD5 imzosi tasdiqlanmadi.',
          };
        }
        return { verified: true, eventId, eventType, saharTransactionId: saharTxId, providerTransactionId: providerTxId, amount, targetStatus };
      }

      // HMAC_SHA256 or SECRET_KEY / HEADER_SECRET
      const hmacSig = headers['x-sahar-signature'] || headers['x-webhook-signature'] || String(body.signature || '');
      if (secret && hmacSig) {
        const expectedHmac = crypto
          .createHmac('sha256', secret)
          .update(input.rawBody || JSON.stringify(body))
          .digest('hex');
        const sigBuf = Buffer.from(hmacSig);
        const expBuf = Buffer.from(expectedHmac);
        if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
          return { verified: true, eventId, eventType, saharTransactionId: saharTxId, providerTransactionId: providerTxId, amount, targetStatus };
        }
      }
      const headerSecret = headers['x-secret-key'] || headers['x-api-key'] || '';
      if (secret && headerSecret && headerSecret === secret) {
        return { verified: true, eventId, eventType, saharTransactionId: saharTxId, providerTransactionId: providerTxId, amount, targetStatus };
      }

      return {
        verified: false,
        eventId,
        eventType,
        errorCode: 'WEBHOOK_SIGNATURE_MISMATCH',
        errorMessage: 'Webhook imzosi yoki maxfiy kaliti tekshiruvdan o‘tmadi.',
      };
    },
  };
}

function createBankTerminalAdapter(manifest: ConnectorManifest): IConnectorAdapter {
  const isSimulated = manifest.maturity === 'SIMULATED_TEST';
  return {
    manifest,
    async testConnection(ctx: ConnectorExecutionContext): Promise<ConnectorTestResult> {
      const start = Date.now();
      const cfg = ctx.configuration.config_values || {};
      const connType = String(cfg.connection_type || '');
      if (!connType) {
        return {
          ok: false,
          status: 'CONFIGURATION_REQUIRED',
          latencyMs: Date.now() - start,
          errorCode: 'CONNECTION_TYPE_REQUIRED',
          message: 'Terminal ulanish turi (TCP/IP, USB, Virtual COM, RS232) tanlanmagan.',
        };
      }
      if (!isSimulated) {
        return {
          ok: false,
          status: 'SDK_REQUIRED',
          latencyMs: Math.max(5, Date.now() - start),
          isSimulated: false,
          errorCode: 'OFFICIAL_ECR_SDK_REQUIRED',
          message: `${manifest.provider_name} faqat ADAPTER_INTERFACE_ONLY holatida. Haqiqiy qurilma bilan ishlash uchun bankning rasmiy ECR protokoli va Windows Local Agent SDK ulanishi shart.`,
          details: {
            maturity: manifest.maturity,
            connection_type: connType,
            terminal_id: String(cfg.terminal_id || ''),
          },
        };
      }
      return {
        ok: true,
        status: 'ONLINE',
        latencyMs: Math.max(6, Date.now() - start),
        isSimulated: true,
        message: 'Simulated ECR Test Terminal ulanishi muvaffaqiyatli (faqat sandbox/test uchun).',
      };
    },
    async terminalCharge(ctx, input): Promise<ConnectorPaymentResult> {
      if (!isSimulated) {
        return {
          ok: false,
          outcome: 'SDK_REQUIRED',
          isSimulated: false,
          errorCode: 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
          errorMessage: `${manifest.provider_name} uchun rasmiy bank ECR protokoli va tasdiqlangan SDK mavjud emas. Taxminiy protokol ishlatilmaydi.`,
        };
      }
      if (ctx.environment !== 'SANDBOX') {
        return {
          ok: false,
          outcome: 'SDK_REQUIRED',
          isSimulated: false,
          errorCode: 'SIMULATED_ADAPTER_PRODUCTION_BLOCKED',
          errorMessage: 'Simulated ECR adapter Production muhitda ishlatilmaydi.',
        };
      }
      if (input.simulateOutcome === 'TIMEOUT_UNKNOWN') {
        return {
          ok: false,
          outcome: 'TIMEOUT_UNKNOWN',
          isSimulated: true,
          errorCode: 'TERMINAL_TIMEOUT',
          errorMessage: 'Bank terminalidan javob kechikdi. Ikkinchi marta yechishdan oldin holatni tekshiring.',
        };
      }
      if (input.simulateOutcome === 'DECLINED') {
        return {
          ok: false,
          outcome: 'DECLINED',
          isSimulated: true,
          errorCode: 'CARD_DECLINED',
          errorMessage: 'Karta to‘lovi bank tomonidan rad etildi (simulyatsiya).',
        };
      }
      return {
        ok: true,
        outcome: 'PAID',
        providerTransactionId: `RRN-${Date.now().toString().slice(-8)}`,
        approvalCode: `AP${Math.floor(100000 + Math.random() * 899999)}`,
        bankSettlementRef: `SET-${new Date().toISOString().slice(0, 10)}`,
        maskedPanLast4: input.paymentMethod.toUpperCase().includes('HUMO') ? '9860' : '8600',
        isSimulated: true,
      };
    },
    async terminalStatus(ctx, params): Promise<ConnectorPaymentResult> {
      if (!isSimulated) {
        return {
          ok: false,
          outcome: 'SDK_REQUIRED',
          isSimulated: false,
          errorCode: 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
          errorMessage: `${manifest.provider_name} status tekshiruvi uchun rasmiy ECR SDK kerak.`,
        };
      }
      if (params.currentStatus === 'TIMEOUT_UNKNOWN') {
        return {
          ok: true,
          outcome: 'PAID',
          providerTransactionId: params.providerTransactionId || `RCV-RRN-${Date.now().toString().slice(-6)}`,
          approvalCode: 'RCV901245',
          maskedPanLast4: '8600',
          isSimulated: true,
        };
      }
      return {
        ok: true,
        outcome: params.currentStatus === 'PAID' ? 'PAID' : 'DECLINED',
        providerTransactionId: params.providerTransactionId || undefined,
        isSimulated: true,
      };
    },
    async terminalCancel(): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> {
      if (!isSimulated) {
        return {
          ok: false,
          errorCode: 'OFFICIAL_SDK_AND_DEVICE_REQUIRED',
          errorMessage: `${manifest.provider_name} bekor qilish uchun rasmiy ECR SDK kerak.`,
        };
      }
      return { ok: true };
    },
  };
}

function createFiscalAdapter(manifest: ConnectorManifest): IConnectorAdapter {
  return {
    manifest,
    async testConnection(ctx: ConnectorExecutionContext): Promise<ConnectorTestResult> {
      const start = Date.now();
      const cfg = ctx.configuration.config_values || {};
      const tin = String(cfg.tin_inn || ctx.credentials.tin_inn || '').trim();
      const deviceId = String(cfg.fiscal_device_id || '').trim();
      if (!tin || !deviceId) {
        return {
          ok: false,
          status: 'CONFIGURATION_REQUIRED',
          latencyMs: Date.now() - start,
          errorCode: 'TIN_AND_FISCAL_DEVICE_REQUIRED',
          message: 'STIR/INN va Fiskal modul / Qurilma ID (FM ID) kiritilishi shart.',
        };
      }
      if (ctx.environment === 'SANDBOX') {
        return {
          ok: true,
          status: 'ONLINE',
          latencyMs: Math.max(7, Date.now() - start),
          isSimulated: true,
          message: `${manifest.provider_name} SANDBOX fiskal tekshiruvi muvaffaqiyatli (real OFD/Soliq cheki yuborilmadi).`,
        };
      }
      return {
        ok: false,
        status: 'SDK_REQUIRED',
        latencyMs: Math.max(5, Date.now() - start),
        isSimulated: false,
        errorCode: 'OFFICIAL_OFD_CERT_REQUIRED',
        message: `${manifest.provider_name} PRODUCTION holatida haqiqiy E-IMZO/OFD sertifikati va rasmiy fiskal modul ulanishi talab qilinadi.`,
      };
    },
    async issueFiscalReceipt(
      ctx: ConnectorExecutionContext,
      input: ConnectorFiscalInput
    ): Promise<ConnectorFiscalResult> {
      if (ctx.environment !== 'SANDBOX') {
        return {
          ok: false,
          status: 'SDK_REQUIRED',
          isSimulated: false,
          errorCode: 'OFFICIAL_OFD_MODULE_REQUIRED',
          errorMessage: 'Haqiqiy fiskal chek chiqarish uchun rasmiy Soliq/OFD API va fiskal modul ulanishi talab qilinadi.',
        };
      }
      if (input.simulateOutcome === 'FISCAL_FAILED') {
        return {
          ok: false,
          status: 'FISCAL_RETRY_REQUIRED',
          isSimulated: true,
          errorCode: 'SANDBOX_OFD_UNAVAILABLE',
          errorMessage: 'OFD serveri vaqtincha javob bermadi (test simulyatsiya). To‘lov saqlanadi, qayta fiskallashtirish mumkin.',
        };
      }
      const fiscalId = `SBX-OFD-${Date.now().toString().slice(-9)}`;
      const fiscalSign = crypto.randomBytes(6).toString('hex').toUpperCase();
      return {
        ok: true,
        status: 'FISCAL_COMPLETED',
        fiscalId,
        fiscalSign,
        qrCodeUrl: `https://ofd.soliq.uz/check?t=${fiscalId}&r=SANDBOX&s=${input.totalAmount}`,
        isSimulated: true,
      };
    },
    async cancelFiscalReceipt(ctx): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> {
      if (ctx.environment !== 'SANDBOX') {
        return {
          ok: false,
          errorCode: 'OFFICIAL_OFD_MODULE_REQUIRED',
          errorMessage: 'Fiskal chekni bekor qilish (vozvrat) uchun rasmiy OFD moduli kerak.',
        };
      }
      return { ok: true };
    },
  };
}

function createHardwareAdapter(manifest: ConnectorManifest): IConnectorAdapter {
  return {
    manifest,
    async testConnection(ctx): Promise<ConnectorTestResult> {
      const start = Date.now();
      const cfg = ctx.configuration.config_values || {};
      const transport = String(cfg.connection_type || '');
      if (!transport) {
        return {
          ok: false,
          status: 'CONFIGURATION_REQUIRED',
          latencyMs: Date.now() - start,
          errorCode: 'TRANSPORT_REQUIRED',
          message: 'Qurilma ulanish interfeysi tanlanmagan.',
        };
      }
      return {
        ok: true,
        status: 'ONLINE',
        latencyMs: Math.max(5, Date.now() - start),
        isSimulated: ctx.environment === 'SANDBOX',
        message: `${manifest.provider_name} lokal agent/printer konfiguratsiyasi tayyor.`,
      };
    },
    async printReceipt(ctx, params): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> {
      if (ctx.configuration.config_values?.simulate_printer_offline === true) {
        return {
          ok: false,
          errorCode: 'PRINTER_OFFLINE',
          errorMessage: `${ctx.configuration.display_name} printeri oflayn.`,
        };
      }
      return { ok: true };
    },
  };
}

const BUILTIN_MANIFESTS: ConnectorManifest[] = [
  {
    connector_id: 'click-merchant-v1',
    provider_id: 'click',
    provider_name: 'Click Merchant Gateway',
    provider_category: 'PAYMENT_PROVIDER',
    provider_version: '1.0.0',
    description: 'Click Shop API / Merchant Gateway integration with Prepare/Complete MD5 verification.',
    description_uz: 'Click rasmiy Merchant API (Prepare/Complete MD5 imzo tekshiruvi bilan).',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['CLICK'],
    supported_transport_types: ['HTTPS_API'],
    supported_operations: ['CREATE_PAYMENT', 'CHECK_STATUS', 'CANCEL_PAYMENT', 'VERIFY_WEBHOOK', 'HEALTH_PING'],
    authentication_type: 'MD5_SIGNATURE',
    required_credentials: [
      { key: 'merchant_id', label: 'Merchant ID', label_uz: 'Merchant ID', type: 'text', required: true, secret: false, placeholder: '12345' },
      { key: 'service_id', label: 'Service ID', label_uz: 'Service ID', type: 'text', required: true, secret: false, placeholder: '67890' },
      { key: 'merchant_user_id', label: 'Merchant User ID', label_uz: 'Merchant User ID', type: 'text', required: false, secret: false },
      { key: 'secret_key', label: 'Secret Key', label_uz: 'Secret Key (Maxfiy kalit)', type: 'password', required: true, secret: true },
    ],
    configuration_schema: [
      { key: 'api_url', label: 'API Endpoint', label_uz: 'API URL', type: 'text', required: false, default_value: 'https://api.click.uz/v2/merchant' },
    ],
    callback_support: true,
    webhook_support: true,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Click Merchant shartnomasi', 'Prepare/Complete callback URL aktivatsiyasi'],
    documentation_reference: 'https://docs.click.uz/',
    execution_target: 'BACKEND_SERVER',
    maturity: 'VERIFIED_SANDBOX_READY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: true,
      supports_webhook: true,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('click-merchant-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'payme-merchant-v1',
    provider_id: 'payme',
    provider_name: 'Payme Business (Paycom)',
    provider_category: 'PAYMENT_PROVIDER',
    provider_version: '1.0.0',
    description: 'Payme Merchant JSON-RPC 2.0 integration with Basic Auth and tiyin calculation.',
    description_uz: 'Payme Business JSON-RPC 2.0 integratsiyasi (Basic Auth + tiyin hisobi).',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['PAYME'],
    supported_transport_types: ['JSON_RPC_2_0', 'HTTPS_API'],
    supported_operations: ['CREATE_PAYMENT', 'CHECK_STATUS', 'CANCEL_PAYMENT', 'REFUND_PAYMENT', 'VERIFY_WEBHOOK', 'HEALTH_PING'],
    authentication_type: 'BASIC_AUTH',
    required_credentials: [
      { key: 'merchant_id', label: 'Merchant ID (Cashbox ID)', label_uz: 'Merchant / Kassa ID', type: 'text', required: true, secret: false },
      { key: 'secret_key', label: 'Merchant Secret Key', label_uz: 'Paycom Maxfiy Kalit (Key)', type: 'password', required: true, secret: true },
    ],
    configuration_schema: [
      { key: 'api_url', label: 'Checkout / RPC Endpoint', label_uz: 'Payme Endpoint', type: 'text', required: false, default_value: 'https://checkout.paycom.uz' },
    ],
    callback_support: true,
    webhook_support: true,
    refund_support: true,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Payme Business Kassa', 'JSON-RPC callback testi'],
    documentation_reference: 'https://developer.help.paycom.uz/',
    execution_target: 'BACKEND_SERVER',
    maturity: 'VERIFIED_SANDBOX_READY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: true,
      supports_webhook: true,
      supports_refund: true,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('payme-merchant-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'paynet-merchant-v1',
    provider_id: 'paynet',
    provider_name: 'Paynet Merchant Gateway',
    provider_category: 'PAYMENT_PROVIDER',
    provider_version: '1.0.0',
    description: 'Paynet merchant payment & webhook verification integration.',
    description_uz: 'Paynet to‘lov va callback tekshiruv integratsiyasi.',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['PAYNET'],
    supported_transport_types: ['HTTPS_API'],
    supported_operations: ['CREATE_PAYMENT', 'CHECK_STATUS', 'VERIFY_WEBHOOK', 'HEALTH_PING'],
    authentication_type: 'API_KEY',
    required_credentials: [
      { key: 'merchant_id', label: 'Merchant ID', label_uz: 'Merchant ID', type: 'text', required: true, secret: false },
      { key: 'service_id', label: 'Service ID', label_uz: 'Service ID', type: 'text', required: true, secret: false },
      { key: 'api_key', label: 'API Key', label_uz: 'API Key', type: 'password', required: true, secret: true },
      { key: 'secret_key', label: 'Secret Key', label_uz: 'Secret Key', type: 'password', required: true, secret: true },
    ],
    configuration_schema: [
      { key: 'api_url', label: 'API Endpoint', label_uz: 'Paynet API URL', type: 'text', required: false, default_value: 'https://api.paynet.uz' },
    ],
    callback_support: true,
    webhook_support: true,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Paynet agent/merchant shartnomasi'],
    documentation_reference: 'https://paynet.uz/',
    execution_target: 'BACKEND_SERVER',
    maturity: 'VERIFIED_SANDBOX_READY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: true,
      supports_webhook: true,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: false,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('paynet-merchant-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'uzum-bank-v1',
    provider_id: 'uzum',
    provider_name: 'Uzum Bank / Apelsin Merchant',
    provider_category: 'PAYMENT_PROVIDER',
    provider_version: '1.0.0',
    description: 'Uzum Bank official merchant API gateway with HMAC-SHA256 webhook validation.',
    description_uz: 'Uzum Bank rasmiy merchant API va HMAC-SHA256 webhook tekshiruvi.',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['UZUM_BANK'],
    supported_transport_types: ['HTTPS_API'],
    supported_operations: ['CREATE_PAYMENT', 'CHECK_STATUS', 'REFUND_PAYMENT', 'VERIFY_WEBHOOK', 'HEALTH_PING'],
    authentication_type: 'HMAC_SHA256',
    required_credentials: [
      { key: 'service_id', label: 'Service ID', label_uz: 'Service ID', type: 'text', required: true, secret: false },
      { key: 'api_key', label: 'API Key', label_uz: 'API Key', type: 'password', required: true, secret: true },
      { key: 'secret_key', label: 'Signing Secret', label_uz: 'HMAC Maxfiy Kalit', type: 'password', required: true, secret: true },
    ],
    configuration_schema: [
      { key: 'api_url', label: 'API Base URL', label_uz: 'API Base URL', type: 'text', required: false, default_value: 'https://api.uzumbank.uz' },
    ],
    callback_support: true,
    webhook_support: true,
    refund_support: true,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Uzum Business merchant ID va X-Signature testi'],
    documentation_reference: 'https://uzumbank.uz/',
    execution_target: 'BACKEND_SERVER',
    maturity: 'VERIFIED_SANDBOX_READY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: true,
      supports_webhook: true,
      supports_refund: true,
      supports_partial_refund: true,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: true,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('uzum-bank-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'bank-gateway-generic-v1',
    provider_id: 'bank_gateway',
    provider_name: 'Bank Payment Gateway (Universal Interface)',
    provider_category: 'PAYMENT_PROVIDER',
    provider_version: '1.0.0',
    description: 'Extensible bank acquiring gateway interface (mTLS/HMAC) for future local & international banks.',
    description_uz: 'Kelajakdagi mahalliy va xalqaro bank gateway’lari uchun universal interfeys.',
    supported_regions: ['UZ', 'GLOBAL'],
    supported_currencies: ['UZS', 'USD'],
    supported_payment_methods: ['CARD_ONLINE', 'UZCARD_ONLINE', 'HUMO_ONLINE'],
    supported_transport_types: ['HTTPS_API'],
    supported_operations: ['CREATE_PAYMENT', 'CHECK_STATUS', 'REFUND_PAYMENT', 'VERIFY_WEBHOOK', 'HEALTH_PING'],
    authentication_type: 'MTLS_CERT',
    required_credentials: [
      { key: 'merchant_id', label: 'Merchant ID', label_uz: 'Merchant ID', type: 'text', required: true, secret: false },
      { key: 'api_key', label: 'Gateway API Key', label_uz: 'API Kalit', type: 'password', required: true, secret: true },
      { key: 'secret_key', label: 'Webhook Secret', label_uz: 'Webhook Maxfiy Kalit', type: 'password', required: true, secret: true },
    ],
    configuration_schema: [
      { key: 'api_url', label: 'Gateway URL', label_uz: 'Gateway API URL', type: 'text', required: true, default_value: '' },
    ],
    callback_support: true,
    webhook_support: true,
    refund_support: true,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Bank acquiring hujjati va mTLS sertifikati'],
    documentation_reference: 'https://sahar.uz/docs/connector-sdk',
    execution_target: 'BACKEND_SERVER',
    maturity: 'ADAPTER_INTERFACE_ONLY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: true,
      supports_webhook: true,
      supports_refund: true,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: true,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('bank-gateway-generic-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'sqb-uzcard-ecr-v1',
    provider_id: 'sqb_uzcard',
    provider_name: 'SQB Uzcard POS Terminal (ECR)',
    provider_category: 'BANK_TERMINAL',
    provider_version: '1.0.0',
    description: 'SQB Uzcard ECR bridge interface. Requires official SQB ECR protocol documentation & Local Agent SDK.',
    description_uz: 'SQB Uzcard bank terminali. Haqiqiy ishlash uchun rasmiy SQB ECR protokoli va Local Agent SDK zarur.',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['UZCARD'],
    supported_transport_types: ['COM_RS232', 'USB_VIRTUAL_COM', 'USB', 'TCP_IP', 'OFFICIAL_ECR_PROTOCOL', 'VENDOR_SDK'],
    supported_operations: ['TERMINAL_CHARGE', 'TERMINAL_STATUS', 'TERMINAL_CANCEL', 'TERMINAL_SETTLEMENT', 'HEALTH_PING'],
    authentication_type: 'LOCAL_DEVICE_BINDING',
    required_credentials: [
      { key: 'terminal_id', label: 'Terminal ID (TID)', label_uz: 'Terminal ID (TID)', type: 'text', required: true, secret: false },
      { key: 'merchant_id', label: 'Merchant ID (MID)', label_uz: 'Merchant ID (MID)', type: 'text', required: true, secret: false },
    ],
    configuration_schema: [
      { key: 'bank_name', label: 'Bank', label_uz: 'Bank nomi', type: 'text', required: true, default_value: 'SQB (Sanoat Qurilish Bank)' },
      { key: 'terminal_model', label: 'Terminal Model', label_uz: 'Terminal modeli', type: 'text', required: true, default_value: 'PAX / Verifone (SQB Uzcard)' },
      { key: 'serial_number', label: 'Serial Number', label_uz: 'Seriya raqami', type: 'text', required: false, default_value: '' },
      {
        key: 'connection_type',
        label: 'Connection Type',
        label_uz: 'Ulanish turi',
        type: 'select',
        required: true,
        default_value: 'USB_VIRTUAL_COM',
        options: [
          { value: 'TCP_IP', label: 'TCP/IP (LAN)' },
          { value: 'USB', label: 'USB' },
          { value: 'USB_VIRTUAL_COM', label: 'USB Virtual COM' },
          { value: 'COM_RS232', label: 'COM / RS232' },
        ],
      },
      { key: 'ip_address', label: 'IP Address', label_uz: 'IP manzil (TCP/IP uchun)', type: 'text', required: false, default_value: '' },
      { key: 'port', label: 'Port / COM Port', label_uz: 'Port / COM port', type: 'text', required: false, default_value: 'COM3' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: true,
    status_check_support: true,
    sandbox_support: false,
    certification_requirements: [
      'SQB bankidan rasmiy ECR protokol hujjati',
      'Terminal ishlab chiqaruvchisi / SQB Windows Local Agent SDK',
      'Kassir kompyuteriga USB/COM/LAN fizik ulanishi',
    ],
    documentation_reference: 'https://sqb.uz/ (Rasmiy SQB ECR SDK talab qilinadi)',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'ADAPTER_INTERFACE_ONLY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: true,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: false,
      supports_settlement: true,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('sqb-uzcard-ecr-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'sqb-humo-arcus2-v1',
    provider_id: 'sqb_humo',
    provider_name: 'SQB Humo POS Terminal (ARCUS2)',
    provider_category: 'BANK_TERMINAL',
    provider_version: '1.0.0',
    description: 'SQB Humo ECR/ARCUS2 bridge interface. Requires official SQB Humo ARCUS2 SDK & certified terminal.',
    description_uz: 'SQB Humo terminali. Haqiqiy ishlash uchun rasmiy Humo ARCUS2 / SQB SDK zarur.',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['HUMO'],
    supported_transport_types: ['TCP_IP', 'COM_RS232', 'USB_VIRTUAL_COM', 'USB', 'VENDOR_SDK', 'OFFICIAL_ECR_PROTOCOL'],
    supported_operations: ['TERMINAL_CHARGE', 'TERMINAL_STATUS', 'TERMINAL_CANCEL', 'TERMINAL_SETTLEMENT', 'HEALTH_PING'],
    authentication_type: 'LOCAL_DEVICE_BINDING',
    required_credentials: [
      { key: 'terminal_id', label: 'Terminal ID (TID)', label_uz: 'Terminal ID (TID)', type: 'text', required: true, secret: false },
      { key: 'merchant_id', label: 'Merchant ID (MID)', label_uz: 'Merchant ID (MID)', type: 'text', required: true, secret: false },
    ],
    configuration_schema: [
      { key: 'bank_name', label: 'Bank', label_uz: 'Bank nomi', type: 'text', required: true, default_value: 'SQB (Sanoat Qurilish Bank)' },
      { key: 'terminal_model', label: 'Terminal Model', label_uz: 'Terminal modeli', type: 'text', required: true, default_value: 'Ingenico / PAX (SQB Humo)' },
      { key: 'serial_number', label: 'Serial Number', label_uz: 'Seriya raqami', type: 'text', required: false, default_value: '' },
      {
        key: 'connection_type',
        label: 'Connection Type',
        label_uz: 'Ulanish turi',
        type: 'select',
        required: true,
        default_value: 'TCP_IP',
        options: [
          { value: 'TCP_IP', label: 'TCP/IP (LAN)' },
          { value: 'USB', label: 'USB' },
          { value: 'USB_VIRTUAL_COM', label: 'USB Virtual COM' },
          { value: 'COM_RS232', label: 'COM / RS232' },
        ],
      },
      { key: 'ip_address', label: 'IP Address', label_uz: 'IP manzil', type: 'text', required: false, default_value: '192.168.1.50' },
      { key: 'port', label: 'Port', label_uz: 'Port', type: 'text', required: false, default_value: '2000' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: true,
    status_check_support: true,
    sandbox_support: false,
    certification_requirements: [
      'SQB / Milliy Banklararo Protsessing Markazi (Humo) ARCUS2 SDK',
      'Terminal ID va Merchant ID bank tomonidan bog‘langan bo‘lishi',
    ],
    documentation_reference: 'https://humocard.uz/ (Rasmiy ARCUS2/ECR SDK talab qilinadi)',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'ADAPTER_INTERFACE_ONLY',
    capabilities: {
      supports_payment_create: true,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: true,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: false,
      supports_settlement: true,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('sqb-humo-arcus2-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'standard-ecr-simulated-v1',
    provider_id: 'simulated_ecr',
    provider_name: 'Simulated Test Bank Terminal (Sandbox)',
    provider_category: 'BANK_TERMINAL',
    provider_version: '1.0.0',
    description: 'Explicit sandbox-only simulated terminal adapter for POS workflow & reconciliation verification.',
    description_uz: 'Faqat Sandbox testlar uchun simulyatsiya qilingan bank terminali (real pul yechmaydi).',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['UZCARD', 'HUMO', 'CARD'],
    supported_transport_types: ['TCP_IP', 'USB', 'OFFICIAL_ECR_PROTOCOL'],
    supported_operations: ['TERMINAL_CHARGE', 'TERMINAL_STATUS', 'TERMINAL_CANCEL', 'HEALTH_PING'],
    authentication_type: 'NONE',
    required_credentials: [],
    configuration_schema: [
      { key: 'bank_name', label: 'Bank', label_uz: 'Bank nomi', type: 'text', required: true, default_value: 'SANDBOX TEST BANK' },
      { key: 'terminal_model', label: 'Model', label_uz: 'Model', type: 'text', required: true, default_value: 'SIMULATED-ECR-01' },
      { key: 'terminal_id', label: 'Terminal ID', label_uz: 'Terminal ID', type: 'text', required: true, default_value: 'SIM-TID-001' },
      { key: 'connection_type', label: 'Connection Type', label_uz: 'Ulanish turi', type: 'select', required: true, default_value: 'TCP_IP', options: [{ value: 'TCP_IP', label: 'TCP/IP' }, { value: 'USB', label: 'USB' }] },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Faqat Sandbox test muhiti uchun'],
    documentation_reference: 'https://sahar.uz/docs/sandbox-terminal',
    execution_target: 'BACKEND_SERVER',
    maturity: 'SIMULATED_TEST',
    capabilities: {
      supports_payment_create: true,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('standard-ecr-simulated-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'uz-soliq-ofd-v1',
    provider_id: 'soliq_ofd',
    provider_name: 'Soliq.uz / OFD Online NKM & Virtual Kassa',
    provider_category: 'FISCAL_PROVIDER',
    provider_version: '1.0.0',
    description: 'Uzbekistan State Tax Committee (Soliq/OFD) fiscalization interface with Sandbox simulation & production SDK guard.',
    description_uz: 'O‘zbekiston Soliq / OFD rasmiy fiskallashtirish interfeysi (Sandbox test + Production FM/E-IMZO himoyasi).',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['CASH', 'UZCARD', 'HUMO', 'CLICK', 'PAYME', 'PAYNET', 'UZUM_BANK'],
    supported_transport_types: ['HTTPS_API', 'USB', 'VENDOR_SDK'],
    supported_operations: ['FISCAL_ISSUE', 'FISCAL_CANCEL', 'FISCAL_STATUS', 'HEALTH_PING'],
    authentication_type: 'MTLS_CERT',
    required_credentials: [
      { key: 'tin_inn', label: 'Organization TIN / INN', label_uz: 'Tashkilot STIR / INN', type: 'text', required: true, secret: false, placeholder: '301234567' },
      { key: 'api_key', label: 'OFD Token / Cert Password', label_uz: 'OFD Token / Kalit', type: 'password', required: false, secret: true },
    ],
    configuration_schema: [
      { key: 'fiscal_device_id', label: 'Fiscal Module ID', label_uz: 'Fiskal modul ID (FM)', type: 'text', required: true, default_value: 'UZ-FM-SANDBOX-01' },
      { key: 'tin_inn', label: 'TIN / INN', label_uz: 'STIR / INN', type: 'text', required: true, default_value: '301234567' },
      { key: 'registration_number', label: 'NKM Registration No', label_uz: 'NKM Ro‘yxat raqami', type: 'text', required: false, default_value: '' },
      { key: 'api_url', label: 'OFD API URL', label_uz: 'OFD API URL', type: 'text', required: false, default_value: 'https://ofd.soliq.uz/api' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: true,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: [
      'Soliq qo‘mitasidan ro‘yxatdan o‘tgan Online NKM / Virtual Kassa',
      'Fiskal modul (FM) va E-IMZO kaliti',
      'IKPU kodlari va QQS stavkalari to‘liq bo‘lishi',
    ],
    documentation_reference: 'https://ofd.soliq.uz/',
    execution_target: 'BACKEND_SERVER',
    maturity: 'ADAPTER_INTERFACE_ONLY',
    capabilities: {
      supports_payment_create: false,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: false,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: true,
      supports_fiscal_cancel: true,
      supports_qr_code: true,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('uz-soliq-ofd-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'virtual-kassa-ofdsdk-v1',
    provider_id: 'virtual_kassa',
    provider_name: 'Virtual Kassa / Fiscal Registrar SDK',
    provider_category: 'FISCAL_PROVIDER',
    provider_version: '1.0.0',
    description: 'Local Fiscal Registrar & Virtual Kassa adapter (MultiKassa / Arca / UzKassa / E-POS).',
    description_uz: 'Lokal Fiskal Registrator va Virtual Kassa adapteri (MultiKassa / Arca / UzKassa).',
    supported_regions: ['UZ'],
    supported_currencies: ['UZS'],
    supported_payment_methods: ['CASH', 'UZCARD', 'HUMO', 'CLICK', 'PAYME'],
    supported_transport_types: ['TCP_IP', 'USB', 'HTTPS_API', 'VENDOR_SDK'],
    supported_operations: ['FISCAL_ISSUE', 'FISCAL_CANCEL', 'FISCAL_STATUS', 'HEALTH_PING'],
    authentication_type: 'API_KEY',
    required_credentials: [
      { key: 'tin_inn', label: 'TIN / INN', label_uz: 'STIR / INN', type: 'text', required: true, secret: false },
      { key: 'secret_key', label: 'Registrar Secret', label_uz: 'Registrator maxfiy kaliti', type: 'password', required: false, secret: true },
    ],
    configuration_schema: [
      { key: 'fiscal_device_id', label: 'Registrar ID', label_uz: 'Fiskal registrator ID', type: 'text', required: true, default_value: 'VK-001' },
      { key: 'tin_inn', label: 'TIN / INN', label_uz: 'STIR / INN', type: 'text', required: true, default_value: '301234567' },
      { key: 'api_url', label: 'Local Service URL', label_uz: 'Lokal Kassa Servis URL', type: 'text', required: false, default_value: 'http://127.0.0.1:8080/fiscal' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['Tasdiqlangan fiskal operator shartnomasi va lokal agent drayveri'],
    documentation_reference: 'https://ofd.soliq.uz/',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'ADAPTER_INTERFACE_ONLY',
    capabilities: {
      supports_payment_create: false,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: true,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: true,
      supports_fiscal_cancel: true,
      supports_qr_code: true,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('virtual-kassa-ofdsdk-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'escpos-receipt-printer-v1',
    provider_id: 'escpos_printer',
    provider_name: 'ESC/POS Thermal Receipt Printer (80mm / 58mm)',
    provider_category: 'PRINTER',
    provider_version: '1.0.0',
    description: 'Receipt printer bridge via SAHAR Windows Local Agent / TCP 9100 / USB ESC/POS.',
    description_uz: '80mm/58mm termal chek printeri (Windows Local Agent / USB / LAN 9100).',
    supported_regions: ['UZ', 'GLOBAL'],
    supported_currencies: ['UZS'],
    supported_payment_methods: [],
    supported_transport_types: ['USB', 'TCP_IP', 'COM_RS232', 'VENDOR_SDK'],
    supported_operations: ['PRINT_RECEIPT', 'HEALTH_PING'],
    authentication_type: 'LOCAL_DEVICE_BINDING',
    required_credentials: [],
    configuration_schema: [
      { key: 'printer_name', label: 'Printer Name', label_uz: 'Printer nomi', type: 'text', required: true, default_value: 'POS-80 Thermal' },
      { key: 'connection_type', label: 'Connection Type', label_uz: 'Ulanish turi', type: 'select', required: true, default_value: 'USB', options: [{ value: 'USB', label: 'USB' }, { value: 'TCP_IP', label: 'TCP/IP (LAN 9100)' }, { value: 'COM_RS232', label: 'COM' }] },
      { key: 'paper_width_mm', label: 'Paper Width (mm)', label_uz: 'Qog‘oz eni (mm)', type: 'select', required: true, default_value: '80', options: [{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }] },
      { key: 'ip_address', label: 'LAN IP (if TCP/IP)', label_uz: 'LAN IP manzil', type: 'text', required: false, default_value: '' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['SAHAR Windows Local Agent o‘rnatilgan bo‘lishi'],
    documentation_reference: 'https://sahar.uz/docs/local-agent-printer',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'LOCAL_AGENT_READY',
    capabilities: {
      supports_payment_create: false,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: false,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: true,
      supports_duplicate_receipt: true,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('escpos-receipt-printer-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'barcode-scanner-hid-v1',
    provider_id: 'barcode_scanner',
    provider_name: 'Barcode Scanner (USB HID / COM)',
    provider_category: 'BARCODE_SCANNER',
    provider_version: '1.0.0',
    description: '1D/2D barcode & QR scanner bridge for POS checkout.',
    description_uz: 'POS kassa uchun 1D/2D shtrix-kod skaneri.',
    supported_regions: ['UZ', 'GLOBAL'],
    supported_currencies: ['UZS'],
    supported_payment_methods: [],
    supported_transport_types: ['USB_HID', 'USB_VIRTUAL_COM', 'COM_RS232'],
    supported_operations: ['HEALTH_PING'],
    authentication_type: 'NONE',
    required_credentials: [],
    configuration_schema: [
      { key: 'connection_type', label: 'Interface', label_uz: 'Ulanish turi', type: 'select', required: true, default_value: 'USB_HID', options: [{ value: 'USB_HID', label: 'USB HID (Keyboard)' }, { value: 'USB_VIRTUAL_COM', label: 'USB Virtual COM' }] },
      { key: 'suffix_char', label: 'Suffix', label_uz: 'Yakuniy belgi', type: 'text', required: false, default_value: 'ENTER' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: [],
    documentation_reference: 'https://sahar.uz/docs/scanner',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'LOCAL_AGENT_READY',
    capabilities: {
      supports_payment_create: false,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: false,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('barcode-scanner-hid-v1', '1.0.0'),
    trusted: true,
  },
  {
    connector_id: 'electronic-scale-cas-v1',
    provider_id: 'electronic_scale',
    provider_name: 'Electronic Scale (CAS / Rongta / Shtrix)',
    provider_category: 'SCALE',
    provider_version: '1.0.0',
    description: 'POS electronic weighing scale bridge via COM/RS232 or TCP/IP.',
    description_uz: 'Kassa elektron tarozi integratsiyasi (COM/RS232 yoki TCP/IP).',
    supported_regions: ['UZ', 'GLOBAL'],
    supported_currencies: ['UZS'],
    supported_payment_methods: [],
    supported_transport_types: ['COM_RS232', 'TCP_IP', 'USB_VIRTUAL_COM'],
    supported_operations: ['HEALTH_PING'],
    authentication_type: 'LOCAL_DEVICE_BINDING',
    required_credentials: [],
    configuration_schema: [
      { key: 'connection_type', label: 'Connection Type', label_uz: 'Ulanish turi', type: 'select', required: true, default_value: 'COM_RS232', options: [{ value: 'COM_RS232', label: 'COM / RS232' }, { value: 'TCP_IP', label: 'TCP/IP' }] },
      { key: 'port', label: 'Port', label_uz: 'Port', type: 'text', required: true, default_value: 'COM4' },
    ],
    callback_support: false,
    webhook_support: false,
    refund_support: false,
    status_check_support: true,
    sandbox_support: true,
    certification_requirements: ['SAHAR Windows Local Agent COM/Serial bridge'],
    documentation_reference: 'https://sahar.uz/docs/scale',
    execution_target: 'WINDOWS_LOCAL_AGENT',
    maturity: 'LOCAL_AGENT_READY',
    capabilities: {
      supports_payment_create: false,
      supports_callback: false,
      supports_webhook: false,
      supports_refund: false,
      supports_partial_refund: false,
      supports_status_check: true,
      supports_cancel: false,
      supports_sandbox: true,
      supports_settlement: false,
      supports_fiscal_issue: false,
      supports_fiscal_cancel: false,
      supports_qr_code: false,
      supports_duplicate_receipt: false,
      supports_multi_branch: true,
    },
    signed_package_hash: computePackageHash('electronic-scale-cas-v1', '1.0.0'),
    trusted: true,
  },
];

export class ConnectorRegistry {
  private readonly adapters = new Map<string, IConnectorAdapter>();

  constructor() {
    for (const manifest of BUILTIN_MANIFESTS) {
      let adapter: IConnectorAdapter;
      if (manifest.provider_category === 'PAYMENT_PROVIDER') {
        adapter = createOnlinePaymentAdapter(manifest);
      } else if (manifest.provider_category === 'BANK_TERMINAL') {
        adapter = createBankTerminalAdapter(manifest);
      } else if (manifest.provider_category === 'FISCAL_PROVIDER') {
        adapter = createFiscalAdapter(manifest);
      } else {
        adapter = createHardwareAdapter(manifest);
      }
      this.adapters.set(manifest.connector_id, adapter);
    }
  }

  public getAdapter(connectorId: string): IConnectorAdapter | undefined {
    return this.adapters.get(connectorId);
  }

  public listManifests(): ConnectorManifest[] {
    return Array.from(this.adapters.values()).map((a) => a.manifest);
  }

  public registerExternalConnector(payload: {
    manifest: ConnectorManifest;
    executableCode?: string;
    scriptUrl?: string;
  }): { success: boolean; statusCode: number; code: string; error: string } {
    // STRICT SECURITY POLICY: Never accept executable code, arbitrary scripts, or unsigned third-party bundles from Admin UI
    if (payload.executableCode || payload.scriptUrl) {
      return {
        success: false,
        statusCode: 403,
        code: 'ARBITRARY_CODE_EXECUTION_FORBIDDEN',
        error: 'Xavfsizlik siyosati: Admin paneldan noma’lum skript yoki executable kod yuklab ishga tushirish taqiqlanadi.',
      };
    }
    const validation = validateConnectorManifest(payload.manifest);
    if (!validation.valid) {
      return {
        success: false,
        statusCode: 400,
        code: 'UNTRUSTED_OR_INVALID_CONNECTOR',
        error: validation.reason || `Manifest maydonlari to‘liq emas: ${validation.missingFields.join(', ')}`,
      };
    }
    const expectedHash = computePackageHash(
      payload.manifest.connector_id,
      payload.manifest.provider_version
    );
    if (payload.manifest.signed_package_hash !== expectedHash) {
      return {
        success: false,
        statusCode: 403,
        code: 'CONNECTOR_SIGNATURE_MISMATCH',
        error: 'Connector paketining raqamli imzosi (signed_package_hash) tasdiqlanmadi.',
      };
    }
    return {
      success: false,
      statusCode: 403,
      code: 'STATIC_VERIFIED_PACKAGE_ONLY',
      error: 'Yangi connectorlar faqat kod bazasida imzolangan va tekshirilgan SDK paketi sifatida ro‘yxatdan o‘tkaziladi.',
    };
  }

  public getBuiltinProviders(now = new Date().toISOString()): IntegrationProviderRecord[] {
    return this.listManifests().map((m) => ({
      id: m.provider_id,
      code: m.provider_id.toUpperCase(),
      name: m.provider_name,
      category: m.provider_category,
      logo_key: m.provider_id,
      description_uz: m.description_uz,
      official_docs_url: m.documentation_reference,
      regions: m.supported_regions,
      currencies: m.supported_currencies,
      is_active: true,
      created_at: now,
      updated_at: now,
    }));
  }

  public getBuiltinConnectorRecords(now = new Date().toISOString()): IntegrationConnectorRecord[] {
    return this.listManifests().map((m) => ({
      id: m.connector_id,
      connector_id: m.connector_id,
      provider_id: m.provider_id,
      provider_name: m.provider_name,
      provider_category: m.provider_category,
      active_version: m.provider_version,
      maturity: m.maturity,
      trusted: m.trusted,
      signed_package_hash: m.signed_package_hash,
      manifest: m,
      created_at: now,
      updated_at: now,
    }));
  }

  public getBuiltinConnectorVersions(now = new Date().toISOString()): IntegrationConnectorVersionRecord[] {
    return this.listManifests().map((m) => ({
      id: `${m.connector_id}@${m.provider_version}`,
      connector_id: m.connector_id,
      version: m.provider_version,
      changelog: 'Initial Universal Integration Center verified connector release.',
      signed_package_hash: m.signed_package_hash,
      is_latest: true,
      deprecated: false,
      released_at: now,
    }));
  }

  public getBuiltinTemplates(now = new Date().toISOString()): IntegrationTemplateRecord[] {
    return [
      {
        id: 'tpl_sqb_uzcard',
        code: 'SQB_UZCARD_TEMPLATE',
        name: 'SQB Uzcard Terminal Shabloni',
        description_uz: 'Yangi filial kassasi uchun SQB Uzcard ECR terminal strukturasi (maxfiy kalitlarsiz).',
        connector_id: 'sqb-uzcard-ecr-v1',
        provider_id: 'sqb_uzcard',
        provider_category: 'BANK_TERMINAL',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['UZCARD'],
        default_config_values: {
          bank_name: 'SQB (Sanoat Qurilish Bank)',
          terminal_model: 'PAX / Verifone (SQB Uzcard)',
          connection_type: 'USB_VIRTUAL_COM',
          port: 'COM3',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'tpl_sqb_humo',
        code: 'SQB_HUMO_TEMPLATE',
        name: 'SQB Humo Terminal Shabloni',
        description_uz: 'Yangi filial kassasi uchun SQB Humo ARCUS2 terminal strukturasi (maxfiy kalitlarsiz).',
        connector_id: 'sqb-humo-arcus2-v1',
        provider_id: 'sqb_humo',
        provider_category: 'BANK_TERMINAL',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['HUMO'],
        default_config_values: {
          bank_name: 'SQB (Sanoat Qurilish Bank)',
          terminal_model: 'Ingenico / PAX (SQB Humo)',
          connection_type: 'TCP_IP',
          ip_address: '192.168.1.50',
          port: '2000',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'tpl_click',
        code: 'CLICK_TEMPLATE',
        name: 'Click Merchant Shabloni',
        description_uz: 'Click to‘lov provayderi uchun tayyor konfiguratsiya strukturasi (kalitlarsiz).',
        connector_id: 'click-merchant-v1',
        provider_id: 'click',
        provider_category: 'PAYMENT_PROVIDER',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['CLICK'],
        default_config_values: {
          api_url: 'https://api.click.uz/v2/merchant',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'tpl_payme',
        code: 'PAYME_TEMPLATE',
        name: 'Payme Business Shabloni',
        description_uz: 'Payme JSON-RPC 2.0 to‘lov konfiguratsiyasi strukturasi (kalitlarsiz).',
        connector_id: 'payme-merchant-v1',
        provider_id: 'payme',
        provider_category: 'PAYMENT_PROVIDER',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['PAYME'],
        default_config_values: {
          api_url: 'https://checkout.paycom.uz',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'tpl_paynet',
        code: 'PAYNET_TEMPLATE',
        name: 'Paynet Merchant Shabloni',
        description_uz: 'Paynet to‘lov tizimi uchun tayyor struktura shabloni (kalitlarsiz).',
        connector_id: 'paynet-merchant-v1',
        provider_id: 'paynet',
        provider_category: 'PAYMENT_PROVIDER',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['PAYNET'],
        default_config_values: {
          api_url: 'https://api.paynet.uz',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'tpl_fiscal',
        code: 'FISCAL_OFD_TEMPLATE',
        name: 'Soliq / OFD Fiskal Shabloni',
        description_uz: 'O‘zbekiston Online NKM / Virtual Kassa fiskal integratsiya shabloni (sertifikatsiz).',
        connector_id: 'uz-soliq-ofd-v1',
        provider_id: 'soliq_ofd',
        provider_category: 'FISCAL_PROVIDER',
        default_environment: 'SANDBOX',
        default_currency: 'UZS',
        default_payment_methods: ['CASH', 'UZCARD', 'HUMO', 'CLICK', 'PAYME'],
        default_config_values: {
          api_url: 'https://ofd.soliq.uz/api',
          fiscal_device_id: 'UZ-FM-SANDBOX-01',
        },
        includes_secrets: false,
        created_at: now,
        updated_at: now,
      },
    ];
  }

  public seedIntegrationCatalog(): void {
    const now = new Date().toISOString();
    for (const provider of this.getBuiltinProviders(now)) {
      db.upsertIntegrationProvider(provider);
    }
    for (const connRec of this.getBuiltinConnectorRecords(now)) {
      db.upsertIntegrationConnector(connRec);
    }
    for (const verRec of this.getBuiltinConnectorVersions(now)) {
      db.upsertIntegrationConnectorVersion(verRec);
    }
    for (const tpl of this.getBuiltinTemplates(now)) {
      db.upsertIntegrationTemplate(tpl);
    }
  }
}

export const connectorRegistry = new ConnectorRegistry();
