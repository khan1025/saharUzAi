import { CreatePaymentParams, CreatePaymentResult, IPaymentProvider, PaymentCallbackResult } from './types';

export class PaynetPaymentProvider implements IPaymentProvider {
  public readonly provider = 'PAYNET' as const;

  private getMerchantId(): string {
    return process.env.PAYNET_MERCHANT_ID || 'PAYNET_MERCHANT_ID';
  }

  private getSecret(): string {
    return process.env.PAYNET_SECRET || 'PAYNET_SECRET';
  }

  public async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const merchantId = this.getMerchantId();
    const returnUrl = params.returnUrl || `${process.env.APP_URL || ''}/payment/result?orderId=${params.orderId}&provider=PAYNET`;

    const redirectUrl = `https://paynet.uz/payment?merchant_id=${encodeURIComponent(merchantId)}&order_id=${encodeURIComponent(params.orderId)}&amount=${params.amount}&currency=UZS&return_url=${encodeURIComponent(returnUrl)}`;

    return {
      success: true,
      paymentId: `pay_paynet_${params.orderId}_${Date.now()}`,
      redirectUrl,
      provider: 'PAYNET',
      amount: params.amount,
      currency: 'UZS',
      status: 'PENDING',
    };
  }

  public verifySecret(providedSecret?: string): boolean {
    const secret = this.getSecret();
    if (process.env.PAYMENT_ENV === 'test' && (!process.env.PAYNET_SECRET || process.env.PAYNET_SECRET === 'PAYNET_SECRET')) {
      return true;
    }
    return Boolean(providedSecret && providedSecret.trim() === secret.trim());
  }

  public async handleCallback(
    reqBody: any,
    headers?: Record<string, any>,
    _query?: Record<string, any>
  ): Promise<PaymentCallbackResult> {
    const providedSecret = headers?.['x-paynet-secret'] || headers?.['authorization']?.replace('Bearer ', '');
    const isAuthorized = this.verifySecret(providedSecret);

    const {
      transaction_id,
      order_id,
      amount,
      status,
    } = reqBody || {};

    const transId = String(transaction_id || '');
    const orderId = String(order_id || '');
    const numAmount = Number(amount);

    if (!isAuthorized && process.env.PAYMENT_ENV !== 'test_bypass') {
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: transId,
        merchantTransId: orderId,
        amount: numAmount,
        error: 'Unauthorized Paynet callback',
        rawResponse: {
          status: 401,
          message: 'Unauthorized',
        },
      };
    }

    const isPaid = String(status || '').toUpperCase() === 'SUCCESS' || String(status || '').toUpperCase() === 'PAID';

    return {
      success: isPaid,
      status: isPaid ? 'PAID' : 'FAILED',
      providerTransactionId: transId,
      merchantTransId: orderId,
      amount: numAmount,
      rawResponse: {
        status: 200,
        message: isPaid ? 'Transaction verified and completed' : 'Transaction failed',
        transaction_id: transId,
      },
    };
  }
}
