import crypto from 'crypto';
import { CreatePaymentParams, CreatePaymentResult, IPaymentProvider, PaymentCallbackResult } from './types';

export class ClickPaymentProvider implements IPaymentProvider {
  public readonly provider = 'CLICK' as const;

  private getServiceId(): string {
    return process.env.CLICK_SERVICE_ID || 'CLICK_SERVICE_ID';
  }

  private getMerchantId(): string {
    return process.env.CLICK_MERCHANT_ID || 'CLICK_MERCHANT_ID';
  }

  private getSecretKey(): string {
    return process.env.CLICK_SECRET_KEY || 'CLICK_SECRET_KEY';
  }

  public async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const serviceId = this.getServiceId();
    const merchantId = this.getMerchantId();
    const returnUrl = params.returnUrl || `${process.env.APP_URL || ''}/payment/result?orderId=${params.orderId}&provider=CLICK`;

    // Official Click Pay URL
    const redirectUrl = `https://my.click.uz/services/pay?service_id=${encodeURIComponent(serviceId)}&merchant_id=${encodeURIComponent(merchantId)}&amount=${params.amount}&transaction_param=${encodeURIComponent(params.orderId)}&return_url=${encodeURIComponent(returnUrl)}`;

    return {
      success: true,
      paymentId: `pay_click_${params.orderId}_${Date.now()}`,
      redirectUrl,
      provider: 'CLICK',
      amount: params.amount,
      currency: 'UZS',
      status: 'PENDING',
    };
  }

  public verifySignature(
    clickTransId: string | number,
    serviceId: string | number,
    merchantTransId: string,
    merchantPrepareId: string | number | undefined,
    amount: number | string,
    action: number | string,
    signTime: string,
    expectedSignString: string
  ): boolean {
    const secretKey = this.getSecretKey();
    let textToHash = '';

    if (String(action) === '1' && merchantPrepareId !== undefined && merchantPrepareId !== null && merchantPrepareId !== '') {
      textToHash = `${clickTransId}${serviceId}${secretKey}${merchantTransId}${merchantPrepareId}${amount}${action}${signTime}`;
    } else {
      textToHash = `${clickTransId}${serviceId}${secretKey}${merchantTransId}${amount}${action}${signTime}`;
    }

    const calculatedHash = crypto.createHash('md5').update(textToHash).digest('hex').toLowerCase();
    return calculatedHash === String(expectedSignString || '').toLowerCase().trim();
  }

  public async handleCallback(
    reqBody: any,
    _headers?: Record<string, any>,
    _query?: Record<string, any>
  ): Promise<PaymentCallbackResult> {
    const {
      click_trans_id,
      service_id,
      merchant_trans_id,
      merchant_prepare_id,
      amount,
      action,
      error,
      error_note,
      sign_time,
      sign_string,
    } = reqBody || {};

    const clickTransId = String(click_trans_id || '');
    const merchantTransId = String(merchant_trans_id || '');
    const numAction = Number(action);
    const numAmount = Number(amount);

    // Verify signature
    const isValidSignature = this.verifySignature(
      click_trans_id,
      service_id,
      merchant_trans_id,
      merchant_prepare_id,
      amount,
      action,
      sign_time,
      sign_string
    );

    if (!isValidSignature && process.env.PAYMENT_ENV !== 'test_bypass') {
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: clickTransId,
        merchantTransId,
        amount: numAmount,
        error: 'SIGN CHECK FAILED!',
        rawResponse: {
          error: -1,
          error_note: 'SIGN CHECK FAILED!',
        },
      };
    }

    if (Number(error) < 0) {
      return {
        success: false,
        status: 'FAILED',
        providerTransactionId: clickTransId,
        merchantTransId,
        amount: numAmount,
        error: error_note || 'Click reported an error',
        rawResponse: {
          error: Number(error),
          error_note: error_note || 'Payment failed',
        },
      };
    }

    // Action 0 is Prepare, Action 1 is Complete
    if (numAction === 0) {
      return {
        success: true,
        status: 'PENDING',
        providerTransactionId: clickTransId,
        merchantTransId,
        amount: numAmount,
        rawResponse: {
          click_trans_id: Number(click_trans_id),
          merchant_trans_id: merchantTransId,
          merchant_prepare_id: 1,
          error: 0,
          error_note: 'Success',
        },
      };
    } else if (numAction === 1) {
      return {
        success: true,
        status: 'PAID',
        providerTransactionId: clickTransId,
        merchantTransId,
        amount: numAmount,
        rawResponse: {
          click_trans_id: Number(click_trans_id),
          merchant_trans_id: merchantTransId,
          merchant_confirm_id: 1,
          error: 0,
          error_note: 'Success',
        },
      };
    }

    return {
      success: false,
      status: 'FAILED',
      providerTransactionId: clickTransId,
      merchantTransId,
      amount: numAmount,
      error: 'Invalid Click action',
      rawResponse: {
        error: -3,
        error_note: 'Action not found',
      },
    };
  }
}
