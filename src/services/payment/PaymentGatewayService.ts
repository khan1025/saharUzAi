import { db } from '../database';
import { PaymentProviderType, PaymentRecord, PaymentStatus, Order } from '../../types';
import { CreatePaymentParams, CreatePaymentResult, IPaymentProvider, PaymentCallbackResult } from './types';
import { ClickPaymentProvider } from './ClickPaymentProvider';
import { PaymePaymentProvider } from './PaymePaymentProvider';
import { XaznaPaymentProvider } from './XaznaPaymentProvider';
import { PaynetPaymentProvider } from './PaynetPaymentProvider';
import { superAdminNotificationEngine } from '../../server/superAdminNotificationEngine';

const credentials = {
  CLICK:['CLICK_SERVICE_ID','CLICK_MERCHANT_ID','CLICK_SECRET_KEY'],
  PAYME:['PAYME_MERCHANT_ID','PAYME_KEY'],
  PAYNET:['PAYNET_MERCHANT_ID','PAYNET_SECRET'],
  XAZNA:['XAZNA_MERCHANT_ID','XAZNA_PASSWORD']
} as const;

export class PaymentGatewayService {
  public onlineMethods() {
    return (Object.keys(credentials) as (keyof typeof credentials)[])
      .filter(code => this.isPaymentEnabled() && this.isProviderEnabled(code))
      .map(code => code.toLowerCase());
  }

  private providers: Map<PaymentProviderType, IPaymentProvider> = new Map();

  constructor() {
    // Providers are lazily initialized on demand only when their respective ENABLED flag is true.
  }

  /**
   * Check if online payments are enabled globally.
   * Default: false (temporarily disabled as per environment configuration).
   */
  public isPaymentEnabled(): boolean {
    if (typeof process === 'undefined') return false;
    // If PAYMENT_ENABLED is explicitly set, honor it
    if (process.env?.PAYMENT_ENABLED !== undefined) {
      return process.env.PAYMENT_ENABLED === 'true';
    }
    // If any provider is explicitly enabled via environment variable, payments are active
    return (
      process.env?.CLICK_ENABLED === 'true' ||
      process.env?.PAYME_ENABLED === 'true' ||
      process.env?.XAZNA_ENABLED === 'true' ||
      process.env?.PAYNET_ENABLED === 'true'
    );
  }

  /**
   * Check if a specific payment provider is enabled.
   * Defaults to false unless explicitly configured with true.
   */
  public isProviderEnabled(provider: PaymentProviderType): boolean {
    if (typeof process === 'undefined') return false;
    // If global payment flag is explicitly disabled, individual providers are disabled
    if (process.env?.PAYMENT_ENABLED === 'false') {
      return false;
    }
    if (process.env.PAYMENT_ENV === 'test_bypass') return false;
    if (provider === 'MANUAL' || !Object.hasOwn(credentials,provider)) return false;
    if (!credentials[provider].every(key => process.env[key]?.trim() && process.env[key]?.trim() !== key)) return false;
    const envKey = `${provider}_ENABLED`;
    const envVal = process.env?.[envKey];
    if (envVal !== undefined) {
      return envVal === 'true';
    }
    // Check DB payment settings fallback if env var is not set
    try {
      const settings = db.getPaymentSettings();
      if (provider === 'CLICK') return Boolean(settings.click_enabled);
      if (provider === 'PAYME') return Boolean(settings.payme_enabled);
      if (provider === 'XAZNA') return Boolean(settings.xazna_enabled);
      if (provider === 'PAYNET') return Boolean(settings.paynet_enabled);
    } catch {}
    return false;
  }

  /**
   * Lazy provider resolution: only initialized when enabled.
   */
  public getProvider(provider: PaymentProviderType): IPaymentProvider | null {
    if (!this.isProviderEnabled(provider)) {
      return null;
    }
    if (!this.providers.has(provider)) {
      switch (provider) {
        case 'CLICK':
          this.providers.set('CLICK', new ClickPaymentProvider());
          break;
        case 'PAYME':
          this.providers.set('PAYME', new PaymePaymentProvider());
          break;
        case 'XAZNA':
          this.providers.set('XAZNA', new XaznaPaymentProvider());
          break;
        case 'PAYNET':
          this.providers.set('PAYNET', new PaynetPaymentProvider());
          break;
      }
    }
    return this.providers.get(provider) || null;
  }

  /**
   * Sanitized structured logging for payment lifecycle
   */
  public log(event: string, data: Record<string, any>): void {
    const sanitized = { ...data };
    const sensitiveKeys = ['secret', 'key', 'password', 'sign_string', 'sign', 'authorization', 'token'];
    for (const k of Object.keys(sanitized)) {
      if (sensitiveKeys.some((s) => k.toLowerCase().includes(s))) {
        sanitized[k] = '***REDACTED***';
      }
    }
    console.log(`[PAYMENT_GATEWAY][${event}]`, JSON.stringify(sanitized));
  }

  /**
   * Creates a real payment session for an order.
   * Enforces server-side amount verification and double payment protection.
   */
  public async createPaymentSession(params: {
    orderId: string;
    provider: PaymentProviderType;
    customerId?: string;
    returnUrl?: string;
  }): Promise<CreatePaymentResult> {
    const { orderId, provider, customerId, returnUrl } = params;

    this.log('payment_create_request', { orderId, provider, customerId });

    // 1. Order lookup from DB (Source of Truth) with reload fallback
    let order = db.getOrderById(orderId);
    if (!order) {
      try {
        db.reload();
        order = db.getOrderById(orderId);
      } catch {}
    }
    if (!order && orderId) {
      const cleanId = String(orderId).trim().replace(/^(?:[#№]|no\.?)\s*/i, '');
      order = db.getOrderById(cleanId);
    }
    if (!order) {
      this.log('payment_create_error_not_found', { orderId });
      return {
        success: false,
        paymentId: '',
        provider,
        amount: 0,
        currency: 'UZS',
        status: 'FAILED',
        error: 'Buyurtma topilmadi',
      };
    }

    // 2. Double Payment Protection
    if (order.payment_status === 'PAID') {
      this.log('payment_create_blocked_already_paid', { orderId });
      return {
        success: false,
        paymentId: order.payment_id || '',
        provider,
        amount: order.total,
        currency: 'UZS',
        status: 'PAID',
        error: 'Ushbu buyurtma uchun to‘lov allaqachon amalga oshirilgan.',
      };
    }

    // 3. Amount is strictly from DB order total
    const verifiedAmount = order.total;

    // 4. Provider validation and enablement check
    if (!this.isProviderEnabled(provider)) {
      this.log('payment_create_disabled', { provider });
      return {
        success: false,
        paymentId: '',
        provider,
        amount: verifiedAmount,
        currency: 'UZS',
        status: 'FAILED',
        error: `${provider} to‘lov tizimi hozirda faol emas yoki vaqtinchalik o‘chirilgan.`,
      };
    }

    const providerInstance = this.getProvider(provider);
    if (!providerInstance) {
      this.log('payment_create_error_unknown_provider', { provider });
      return {
        success: false,
        paymentId: '',
        provider,
        amount: verifiedAmount,
        currency: 'UZS',
        status: 'FAILED',
        error: `To'lov provayderi faol emas yoki topilmadi: ${provider}`,
      };
    }

    // 5. Generate provider payment link
    try {
      const providerResult = await providerInstance.createPayment({
        orderId,
        customerId: customerId || order.customer_id,
        amount: verifiedAmount,
        provider,
        returnUrl,
        orderNumber: order.order_number,
      });

      if (!providerResult.success) {
        return providerResult;
      }

      // 6. Persist payment record
      const paymentRecord: PaymentRecord = {
        id: providerResult.paymentId,
        order_id: orderId,
        customer_id: customerId || order.customer_id,
        provider,
        amount: verifiedAmount,
        currency: 'UZS',
        status: 'PENDING',
        idempotency_key: `idemp_${orderId}_${provider}_${Date.now()}`,
        redirect_url: providerResult.redirectUrl,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        metadata: {
          order_number: order.order_number,
        },
      };

      db.addPaymentRecord(paymentRecord);

      // 7. Update order payment status
      db.updateOrder(orderId, {
        payment_method: provider.toLowerCase() as any,
        payment_status: 'PENDING',
        payment_id: paymentRecord.id,
      });

      this.log('payment_created', {
        paymentId: paymentRecord.id,
        orderId,
        provider,
        amount: verifiedAmount,
        redirectUrl: providerResult.redirectUrl,
      });

      return {
        ...providerResult,
        amount: verifiedAmount,
      };
    } catch (err: any) {
      this.log('payment_create_exception', { orderId, provider, error: err?.message });
      return {
        success: false,
        paymentId: '',
        provider,
        amount: verifiedAmount,
        currency: 'UZS',
        status: 'FAILED',
        error: 'To‘lov sessiyasini yaratishda xatolik yuz berdi. Iltimos qayta urinib ko‘ring.',
      };
    }
  }

  /**
   * Central callback processor with full signature verification, amount validation,
   * duplicate protection (idempotency), cashback ledger integration, and receipt notification.
   */
  public async handleProviderCallback(
    provider: PaymentProviderType,
    reqBody: any,
    headers?: Record<string, any>,
    query?: Record<string, any>
  ): Promise<PaymentCallbackResult> {
    this.log('payment_callback_received', { provider });

    if (!this.isProviderEnabled(provider)) {
      this.log('payment_callback_disabled', { provider });
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: '',
        merchantTransId: '',
        error: `${provider} to‘lov tizimi hozirda vaqtinchalik o‘chirilgan`,
      };
    }

    const providerInstance = this.getProvider(provider);
    if (!providerInstance) {
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: '',
        merchantTransId: '',
        error: `Unsupported or inactive provider: ${provider}`,
      };
    }

    // 1. Delegate provider-specific protocol parsing & signature check
    const callbackResult = await providerInstance.handleCallback(reqBody, headers, query);

    if (!callbackResult.success && callbackResult.status === 'FAILED') {
      this.log('payment_signature_or_protocol_failed', {
        provider,
        error: callbackResult.error,
        merchantTransId: callbackResult.merchantTransId,
      });
      return callbackResult;
    }

    const { merchantTransId, providerTransactionId, amount: reportedAmount } = callbackResult;

    // 2. Locate order in database
    const order = db.getOrderById(merchantTransId);
    if (!order) {
      this.log('payment_callback_order_not_found', { merchantTransId, provider });
      return {
        ...callbackResult,
        success: false,
        status: 'FAILED',
        error: 'Buyurtma topilmadi',
      };
    }

    // 3. Locate existing payment record
    let payment = db.getPaymentsByOrderId(order.id).find((p) => p.provider === provider);
    if (!payment) {
      payment = db.getPaymentById(order.payment_id || '') || db.getPaymentByOrderId(order.id);
    }

    // 4. Amount Verification (against DB order total)
    if ((provider === 'CLICK' && (!Number.isFinite(reportedAmount) || reportedAmount !== order.total || order.total <= 0)) ||
        (provider !== 'CLICK' && reportedAmount && Math.abs(reportedAmount - order.total) > 1)) {
      this.log('payment_amount_mismatch', {
        orderTotal: order.total,
        reportedAmount,
        orderId: order.id,
      });
      return {
        ...callbackResult,
        success: false,
        status: 'FAILED',
        error: 'To‘lov summasi buyurtma summasiga to‘g‘ri kelmadi',
      };
    }

    // 5. Idempotency Check (Duplicate Callback Protection)
    if (order.payment_status === 'PAID' || (payment && payment.status === 'PAID')) {
      this.log('payment_duplicate_callback', {
        orderId: order.id,
        provider,
        providerTransactionId,
      });
      return {
        ...callbackResult,
        isDuplicate: true,
      };
    }

    // 6. Action based on status
    if (callbackResult.status === 'PAID') {
      const nowIso = new Date().toISOString();

      // Atomic update of payment record
      if (payment) {
        db.updatePaymentRecord(payment.id, {
          status: 'PAID',
          paid_at: nowIso,
          provider_transaction_id: providerTransactionId,
          metadata: {
            ...payment.metadata,
            provider_callback_raw: reqBody,
          },
        });
      } else {
        const newPayment: PaymentRecord = {
          id: `pay_${provider.toLowerCase()}_${order.id}_${Date.now()}`,
          order_id: order.id,
          customer_id: order.customer_id,
          provider,
          amount: order.total,
          currency: 'UZS',
          status: 'PAID',
          idempotency_key: `idemp_${order.id}_${providerTransactionId}`,
          provider_transaction_id: providerTransactionId,
          created_at: nowIso,
          updated_at: nowIso,
          paid_at: nowIso,
        };
        db.addPaymentRecord(newPayment);
        payment = newPayment;
      }

      // Update Order Status
      db.updateOrder(order.id, {
        payment_status: 'PAID',
        paid_at: nowIso,
        payment_method: provider.toLowerCase() as any,
      });

      // Advance order status from NEW to ACCEPTED if it hasn't progressed yet
      if (order.status === 'NEW') {
        db.updateOrderStatus(order.id, 'ACCEPTED', `To‘lov muvaffaqiyatli qabul qilindi (${provider})`, 'system');
      }

      // 7. Cashback calculation & crediting (Strictly once!)
      if (payment && !payment.cashback_credited && order.customer_id) {
        try {
          const cashbackPercent = 2; // 2% standard loyalty cashback
          const cashbackAmount = Math.round((order.total * cashbackPercent) / 100);

          if (cashbackAmount > 0) {
            db.addCashbackLedgerEntry({
              customerId: order.customer_id,
              type: 'EARN',
              source: 'ONLINE_ORDER',
              amount: cashbackAmount,
              orderId: order.id,
              descriptionUz: `Buyurtma #${order.order_number || order.id} uchun to‘lov keshbeki (${cashbackPercent}%)`,
              descriptionRu: `Кэшбэк за оплату заказа #${order.order_number || order.id} (${cashbackPercent}%)`,
            });
            db.updatePaymentRecord(payment.id, { cashback_credited: true });
            this.log('payment_cashback_credited', { orderId: order.id, cashbackAmount });
          }
        } catch (cbErr: any) {
          console.error('[PAYMENT_CASHBACK_ERROR]', cbErr?.message);
        }
      }

      // 8. Telegram notification to customer & Admin Panel routed via Centralized Notification Center
      try {
        const orderNum = order.order_number || order.id;
        const msgCustomer = `✅ <b>To‘lov muvaffaqiyatli amalga oshirildi!</b>\n\n` +
          `📦 <b>Buyurtma:</b> #${orderNum}\n` +
          `💳 <b>To‘lov usuli:</b> ${provider}\n` +
          `💰 <b>Summa:</b> ${order.total.toLocaleString()} so‘m\n` +
          `📅 <b>Sana:</b> ${new Date().toLocaleDateString('uz-UZ')}\n\n` +
          `Buyurtmangiz tasdiqlandi va yetkazish uchun tayyorlanmoqda!`;

        if (order.telegram_user_id) {
          superAdminNotificationEngine.dispatchTargetedTelegram({
            category: 'customers',
            eventKey: 'customer_payment_receipt_tg',
            chatId: String(order.telegram_user_id),
            recipientRole: 'CUSTOMER',
            recipientId: order.customer_id,
            recipientLabel: order.customer_name || String(order.telegram_user_id),
            titleUz: `💳 Online to‘lov cheki #${orderNum}`,
            htmlText: msgCustomer,
            plainBodyUz: `Buyurtma #${orderNum} uchun ${order.total.toLocaleString()} so‘m (${provider}) to‘landi.`,
            branchId: (order as any).branch_id,
            idempotencyKey: `op:customers:payment_receipt:${order.id}:${providerTransactionId || payment?.id || ''}`,
          }).catch(() => {});
        }

        superAdminNotificationEngine.emitAsync({
          category: 'finance',
          eventKey: 'online_payment',
          titleUz: `💳 Online to‘lov tasdiqlandi (#${orderNum})`,
          bodyUz: `${order.customer_name || 'Mijoz'} tomonidan ${provider} orqali ${order.total.toLocaleString()} so‘m to‘lov qabul qilindi.`,
          actionLabel: `Online to‘lov (${provider})`,
          entityType: 'payment',
          entityId: payment?.id || order.id,
          entityLabel: `#${orderNum} • ${order.total.toLocaleString()} so‘m`,
          branchId: (order as any).branch_id,
          targetModule: 'finance',
          priority: 'MEDIUM',
          idempotencyKey: `op:finance:online_payment:${order.id}:${providerTransactionId || payment?.id || ''}`,
        });
      } catch (tgErr: any) {
        console.warn('[PAYMENT_TG_NOTIFICATION_ERROR]', tgErr?.message);
      }

      this.log('payment_paid', {
        orderId: order.id,
        provider,
        providerTransactionId,
        amount: order.total,
      });
    } else if (callbackResult.status === 'FAILED') {
      if (payment) {
        db.updatePaymentRecord(payment.id, {
          status: 'FAILED',
          failed_at: new Date().toISOString(),
          failure_reason: callbackResult.error,
        });
      }
      superAdminNotificationEngine.emitAsync({
        category: 'finance',
        eventKey: 'payment_failed',
        titleUz: `⚠️ Online to‘lov xatosi (#${order.order_number || order.id})`,
        bodyUz: `${provider} orqali ${order.total.toLocaleString()} so‘m to‘lov amalga oshmadi. Sabab: ${callbackResult.error || 'Noma’lum xatolik'}`,
        actionLabel: 'Online to‘lov xatosi',
        entityType: 'payment',
        entityId: payment?.id || order.id,
        entityLabel: `#${order.order_number || order.id}`,
        branchId: (order as any).branch_id,
        targetModule: 'finance',
        priority: 'HIGH',
        idempotencyKey: `op:finance:payment_failed:${order.id}:${Date.now()}`,
      });
      this.log('payment_failed', {
        orderId: order.id,
        provider,
        reason: callbackResult.error,
      });
    }

    return callbackResult;
  }

  /**
   * Retrieves order payment status with DB fallback
   */
  public getOrderPaymentStatus(orderId: string): {
    orderId: string;
    orderNumber?: string;
    orderStatus: string;
    paymentStatus: PaymentStatus | 'PARTIALLY_REFUNDED' | 'PARTIALLY_PAID';
    provider?: PaymentProviderType;
    amount: number;
    paidAt?: string;
    paymentId?: string;
  } {
    const order = db.getOrderById(orderId);
    if (!order) {
      return {
        orderId,
        orderStatus: 'UNKNOWN',
        paymentStatus: 'FAILED',
        amount: 0,
      };
    }

    const payment = db.getPaymentsByOrderId(orderId)[0] || (order.payment_id ? db.getPaymentById(order.payment_id) : undefined);

    const status = order.payment_status === 'REFUNDED' || order.payment_status === 'FAILED'
        || order.payment_status === 'PAID' || order.payment_status === 'PARTIALLY_REFUNDED'
        || order.payment_status === 'PARTIALLY_PAID'
      ? order.payment_status : payment?.status || 'PENDING';

    return {
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: order.status,
      paymentStatus: status,
      provider: payment?.provider,
      amount: order.total,
      paidAt: payment?.paid_at || order.paid_at,
      paymentId: payment?.id || order.payment_id,
    };
  }
}

export const paymentGateway = new PaymentGatewayService();
