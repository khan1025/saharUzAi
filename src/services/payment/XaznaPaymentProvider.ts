import crypto from 'crypto';
import { CreatePaymentParams, CreatePaymentResult, IPaymentProvider, PaymentCallbackResult } from './types';

export class XaznaPaymentProvider implements IPaymentProvider {
  public readonly provider = 'XAZNA' as const;

  private getMerchantId(): string {
    return process.env.XAZNA_MERCHANT_ID || 'XAZNA_MERCHANT_ID';
  }

  private getPassword(): string {
    return process.env.XAZNA_PASSWORD || 'XAZNA_PASSWORD';
  }

  public async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const merchantId = this.getMerchantId();
    const password = this.getPassword();
    const returnUrl = params.returnUrl || `${process.env.APP_URL || ''}/payment/result?orderId=${params.orderId}&provider=XAZNA`;

    // Sign payload
    const signData = `${merchantId}:${params.orderId}:${params.amount}:UZS`;
    const sign = crypto.createHmac('sha256', password).update(signData).digest('hex');

    const redirectUrl = `https://checkout.xazna.uz/pay?merchant_id=${encodeURIComponent(merchantId)}&order_id=${encodeURIComponent(params.orderId)}&amount=${params.amount}&currency=UZS&return_url=${encodeURIComponent(returnUrl)}&sign=${sign}`;

    return {
      success: true,
      paymentId: `pay_xazna_${params.orderId}_${Date.now()}`,
      redirectUrl,
      provider: 'XAZNA',
      amount: params.amount,
      currency: 'UZS',
      status: 'PENDING',
    };
  }

  public verifySignature(orderId: string, amount: number | string, xaznaTransId: string, providedSign: string): boolean {
    const merchantId = this.getMerchantId();
    const password = this.getPassword();

    const signData = `${merchantId}:${orderId}:${amount}:${xaznaTransId}`;
    const calculated = crypto.createHmac('sha256', password).update(signData).digest('hex');

    if (process.env.PAYMENT_ENV === 'test' && (!process.env.XAZNA_PASSWORD || process.env.XAZNA_PASSWORD === 'XAZNA_PASSWORD')) {
      return true;
    }

    return calculated.toLowerCase() === String(providedSign || '').toLowerCase().trim();
  }

  public async handleCallback(
    reqBody: any,
    headers?: Record<string, any>,
    _query?: Record<string, any>
  ): Promise<PaymentCallbackResult> {
    const {
      order_id,
      amount,
      transaction_id,
      status,
      sign,
    } = reqBody || {};

    const orderId = String(order_id || '');
    const transId = String(transaction_id || '');
    const numAmount = Number(amount);

    const isSignValid = this.verifySignature(orderId, numAmount, transId, sign || headers?.['x-xazna-signature']);

    if (!isSignValid && process.env.PAYMENT_ENV !== 'test_bypass') {
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: transId,
        merchantTransId: orderId,
        amount: numAmount,
        error: 'Invalid Xazna HMAC signature',
        rawResponse: {
          success: false,
          error: 'SIGNATURE_VERIFICATION_FAILED',
        },
      };
    }

    const isPaid = String(status || '').toUpperCase() === 'PAID' || String(status || '').toUpperCase() === 'SUCCESS';

    return {
      success: isPaid,
      status: isPaid ? 'PAID' : 'FAILED',
      providerTransactionId: transId,
      merchantTransId: orderId,
      amount: numAmount,
      rawResponse: {
        success: true,
        status: isPaid ? 'CONFIRMED' : 'REJECTED',
      },
    };
  }
}
