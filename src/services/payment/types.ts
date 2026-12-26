import { PaymentProviderType, PaymentStatus, PaymentRecord } from '../../types';

export interface CreatePaymentParams {
  orderId: string;
  customerId?: string;
  amount: number; // in UZS
  provider: PaymentProviderType;
  returnUrl?: string;
  orderNumber?: string;
  description?: string;
}

export interface CreatePaymentResult {
  success: boolean;
  paymentId: string;
  redirectUrl?: string;
  provider: PaymentProviderType;
  amount: number;
  currency: 'UZS';
  status: PaymentStatus;
  error?: string;
}

export interface PaymentCallbackResult {
  success: boolean;
  status: 'PAID' | 'FAILED' | 'PENDING' | 'CANCELLED';
  providerTransactionId: string;
  merchantTransId: string; // Order ID or Payment ID
  amount?: number;
  rawResponse?: any;
  error?: string;
  isDuplicate?: boolean;
}

export interface IPaymentProvider {
  readonly provider: PaymentProviderType;
  createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult>;
  handleCallback(reqBody: any, headers?: Record<string, any>, query?: Record<string, any>): Promise<PaymentCallbackResult>;
  verifyTransaction?(transactionId: string): Promise<boolean>;
}
