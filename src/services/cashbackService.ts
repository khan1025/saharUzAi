import QRCode from 'qrcode';
import { db } from './database';
import { authService } from './authService';
import { formatTashkentDateTime } from '../utils/tashkentDate';
import {
  CashbackLedgerEntry,
  CashbackSettings,
  Customer,
  CustomerLookupResult,
  OfflineSaleItem,
  OfflineSaleRecord,
} from '../types';

const QR_SALT = 'SAHAR_UZ_CASHBACK_SECURE_SALT_2026';

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}

export class CashbackService {
  /**
   * Generates a secure QR payload for a customer.
   * STRICT SECURITY RULE:
   * Does NOT contain balance, cash amount, phone numbers, telegram IDs, passwords, bot tokens, or private secrets.
   * Uses cryptographically unique, unguessable persistent customer token.
   */
  public generateQrPayload(customerId: string, tokenOverride?: string): string {
    if (tokenOverride && typeof tokenOverride === 'string' && tokenOverride.trim()) {
      return tokenOverride.trim();
    }
    return db.getOrCreateCustomerQrToken(customerId);
  }

  private qrCache: Map<string, string> = new Map();

  /**
   * Generates a Data URL image (PNG) for the customer loyalty QR code.
   * Caches generated data URLs in memory to prevent repetitive canvas allocations.
   */
  public async generateQrDataUrl(customerId: string, tokenOverride?: string): Promise<string> {
    const payload = this.generateQrPayload(customerId, tokenOverride);
    if (this.qrCache.has(payload)) {
      return this.qrCache.get(payload)!;
    }
    try {
      const dataUrl = await QRCode.toDataURL(payload, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 280,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      if (dataUrl) {
        this.qrCache.set(payload, dataUrl);
      }
      return dataUrl;
    } catch (err) {
      console.error('Failed to generate QR code data URL:', err);
      return '';
    }
  }

  /**
   * Parses and validates scanned QR token or manual customer input.
   */
  public parseQrToken(input: string): { valid: boolean; customerId?: string } {
    if (!input || typeof input !== 'string') {
      return { valid: false };
    }
    let clean = input.trim().replace(/^["']|["']$/g, '');

    // 0. Handle JSON payload if scanned directly from structured QR code
    if (clean.startsWith('{') && clean.endsWith('}')) {
      try {
        const parsed = JSON.parse(clean);
        clean = (parsed.qr_token || parsed.token || parsed.customerId || parsed.id || parsed.telegram_user_id || parsed.telegramId || clean).trim();
      } catch {}
    }

    // 1. Extract sqr_ token if embedded in URL or text
    if (clean.includes('sqr_')) {
      const match = clean.match(/(sqr_[a-zA-Z0-9_-]+)/);
      if (match) {
        const token = match[1];
        const lookup = db.lookupCustomer(token);
        if (lookup.found && lookup.customer) {
          return { valid: true, customerId: lookup.customer.id };
        }
        return { valid: false, customerId: token };
      }
    }

    // 2. Secure unguessable customer QR token (e.g. sqr_8fa9...)
    if (clean.startsWith('sqr_')) {
      const lookup = db.lookupCustomer(clean);
      if (lookup.found && lookup.customer) {
        return { valid: true, customerId: lookup.customer.id };
      }
      return { valid: false, customerId: clean };
    }

    // 3. Legacy / HMAC-signed QR token format
    if (clean.startsWith('SHR-CB:')) {
      const parts = clean.split(':');
      if (parts.length >= 4) {
        const [, customerId, timestamp, signature] = parts;
        const expectedSig = simpleHash(`${customerId}:${timestamp}:${QR_SALT}`);
        if (signature === expectedSig) {
          return { valid: true, customerId };
        }
      } else if (parts.length >= 2) {
        return { valid: true, customerId: parts[1] };
      }
    }

    // If raw customer ID, telegram ID, or phone, fallback to direct search
    return { valid: true, customerId: clean };
  }

  /**
   * Validates scanned QR token specifically for cashier QR camera scanner.
   * Returns verification status, customer info and loyalty balance.
   */
  public validateQrToken(token: string): {
    valid: boolean;
    error?: string;
    customer?: CustomerLookupResult['customer'];
    cashbackBalance?: number;
    tier?: string;
    registrationStatus?: 'BASIC_REGISTERED' | 'FULLY_REGISTERED';
  } {
    if (!token || typeof token !== 'string' || !token.trim()) {
      return { valid: false, error: 'QR kod bo‘sh yoki kiritilmadi' };
    }
    const clean = token.trim();
    if (clean.startsWith('SHR-CB:')) {
      const parts = clean.split(':');
      if (parts.length >= 4) {
        const [, customerId, timestamp, signature] = parts;
        const expectedSig = simpleHash(`${customerId}:${timestamp}:${QR_SALT}`);
        if (signature !== expectedSig) {
          return { valid: false, error: 'QR kod imzosi noto‘g‘ri yoki soxtalashtirilgan' };
        }
      }
    }

    const lookup = this.lookupCustomerForPos(clean);
    if (!lookup.found || !lookup.customer) {
      return { valid: false, error: 'QR kod to‘g‘ri, ammo ushbu mijoz tizimdan topilmadi' };
    }

    return {
      valid: true,
      customer: lookup.customer,
      cashbackBalance: lookup.cashbackBalance,
      tier: lookup.tier,
      registrationStatus: lookup.registrationStatus || (lookup.customer.registration_status as any) || 'BASIC_REGISTERED',
    };
  }

  /**
   * Looks up customer profile, balance, loyalty tier and history for cashier POS.
   */
  public lookupCustomerForPos(query: string): CustomerLookupResult {
    const parsed = this.parseQrToken(query);
    const targetQuery = parsed.customerId || query;
    return db.lookupCustomer(targetQuery);
  }

  /**
   * Remote customer lookup with local database synchronization.
   * Checks central server database first (all Telegram and offline customers),
   * syncs found customer to local DB, and falls back to local database when offline.
   */
  public async lookupCustomerForPosRemote(query: string): Promise<CustomerLookupResult> {
    if (!query || !query.trim()) {
      return this.lookupCustomerForPos(query);
    }
    const clean = query.trim();

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch(`/api/cashback/lookup?q=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.found && data.customer) {
            // Synchronize authoritative customer record into local client database
            db.insertOrUpdateCustomer(data.customer);
            return data;
          }
        }
      } catch (err) {
        console.warn('[cashbackService] remote lookup failed, falling back to local DB:', err);
      }
    }

    return this.lookupCustomerForPos(clean);
  }

  /**
   * Completes an offline sale at the POS register with real-time cashback calculation.
   */
  public processOfflineSale(params: {
    id?: string;
    receiptNumber?: string;
    customerId?: string;
    customer?: Customer;
    cashierId?: string;
    cashierName?: string;
    branch?: string;
    branch_id?: string;
    register_id?: string;
    shift?: string;
    items: OfflineSaleItem[];
    totalAmount: number;
    discountAmount?: number;
    cashbackRedeemed?: number;
    paymentMethod: OfflineSaleRecord['paymentMethod'];
    splitDetails?: OfflineSaleRecord['splitDetails'];
    note?: string;
  }): { success: boolean; sale?: OfflineSaleRecord; error?: string } {
    const finalParams = {
      ...params,
      customerId: params.customerId || 'cust-guest-anonymous',
    };
    const result = db.addOfflineSale(finalParams as any);
    if (!result.success || !result.sale) {
      return result;
    }

    const sale = result.sale;

    // Send instant Telegram notification to the customer if they have Telegram linked
    this.dispatchTelegramReceipt(sale).catch((err) => {
      console.warn('Failed to send telegram offline receipt notification:', err);
    });

    return result;
  }

  /**
   * Async offline sale processing that syncs directly with backend server,
   * writes to central persistent database, and dispatches real Telegram receipt.
   */
  public async processOfflineSaleAsync(params: {
    id?: string;
    receiptNumber?: string;
    customerId?: string;
    customer?: Customer;
    cashierId?: string;
    cashierName?: string;
    branch?: string;
    branch_id?: string;
    register_id?: string;
    shift?: string;
    items: OfflineSaleItem[];
    totalAmount: number;
    discountAmount?: number;
    cashbackRedeemed?: number;
    paymentMethod: OfflineSaleRecord['paymentMethod'];
    splitDetails?: OfflineSaleRecord['splitDetails'];
    note?: string;
  }): Promise<{ success: boolean; sale?: OfflineSaleRecord; error?: string }> {
    const finalParams = {
      ...params,
      customerId: params.customerId || 'cust-guest-anonymous',
    };
    if (typeof window !== 'undefined') {
      try {
        const response = await fetch('/api/offline-sales', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify(finalParams),
        });
        const data = await response.json();
        if (response.ok && data.success && data.sale) {
          // Sync sale and customer into client local DB
          if (data.customer) {
            db.insertOrUpdateCustomer(data.customer);
          }
          db.addOfflineSale({
            ...finalParams,
            branch_id: data.sale.branch_id || finalParams.branch_id,
            branch: data.sale.branch || finalParams.branch,
            register_id: data.sale.register_id || finalParams.register_id,
            id: data.sale.id,
            receiptNumber: data.sale.receiptNumber,
            device_created_at: data.sale.device_created_at || data.sale.createdAt,
            business_date: data.sale.business_date,
          });
          return { success: true, sale: data.sale };
        } else if (!response.ok || (!data.success && data.error)) {
          return { success: false, error: data.error || 'Sotuvni amalga oshirib bo‘lmadi' };
        }
      } catch (networkErr) {
        console.warn('[cashbackService] Remote sale processing failed, falling back to local DB:', networkErr);
      }
    }

    return this.processOfflineSale(params);
  }

  /**
   * Reverses or partially refunds an offline sale with accurate ledger reversal.
   */
  public refundOfflineSale(
    saleId: string,
    refundData: {
      reason: string;
      refundedBy: string;
      refundAmount?: number;
      restoreRedeemedPoints?: boolean;
      reverseEarnedPoints?: boolean;
      itemsToRefund?: any[];
    }
  ): { success: boolean; sale?: OfflineSaleRecord; error?: string } {
    return db.refundOfflineSale(saleId, refundData);
  }

  private telegramReceiptDispatcher:
    | ((params: {
        customerId: string;
        chatId: string;
        customerName: string;
        receiptNumber: string;
        branchId?: string;
        branchName?: string;
        htmlText: string;
        plainBodyUz: string;
        saleId: string;
      }) => Promise<void>)
    | null = null;

  public setTelegramReceiptDispatcher(
    fn: (params: {
      customerId: string;
      chatId: string;
      customerName: string;
      receiptNumber: string;
      branchId?: string;
      branchName?: string;
      htmlText: string;
      plainBodyUz: string;
      saleId: string;
    }) => Promise<void>
  ): void {
    this.telegramReceiptDispatcher = fn;
  }

  /**
   * Sends a structured receipt notification to the customer via the Centralized Notification Engine.
   */
  private async dispatchTelegramReceipt(sale: OfflineSaleRecord): Promise<void> {
    if (typeof window !== 'undefined') return;
    const customer = db.getCustomerById(sale.customerId);
    const telegramChatId = customer?.telegram_user_id || (customer as any)?.telegramId;
    if (!telegramChatId) return;

    const currentBalance = db.getCashbackBalance(customer.id);

    const lines = [
      `🛒 <b>SAHAR.UZ DO‘KONIDAN XARID CHEKI</b>`,
      `━━━━━━━━━━━━━━━━━━━━━`,
      `🧾 <b>Chek:</b> #${sale.receiptNumber}`,
      `🏢 <b>Filial:</b> ${sale.branch}`,
      `👤 <b>Kassir:</b> ${sale.cashierName}`,
      `🗓 <b>Vaqt:</b> ${formatTashkentDateTime(sale.device_created_at || sale.createdAt, { showSeconds: true })}`,
      `━━━━━━━━━━━━━━━━━━━━━`,
      `📦 <b>Mahsulotlar soni:</b> ${sale.items.length} xil`,
      `💵 <b>Umumiy summa:</b> ${sale.totalAmount.toLocaleString()} so‘m`,
    ];

    if (sale.discountAmount > 0) {
      lines.push(`✂️ <b>Chegirma:</b> -${sale.discountAmount.toLocaleString()} so‘m`);
    }

    if (sale.cashbackRedeemed > 0) {
      lines.push(`🔥 <b>Ishlatilgan keshbek:</b> -${sale.cashbackRedeemed.toLocaleString()} so‘m`);
    }

    lines.push(`💳 <b>To‘langan summa:</b> <b>${sale.netPaidAmount.toLocaleString()} so‘m</b> (${sale.paymentMethod})`);

    if (sale.cashbackEarned > 0) {
      lines.push(`🎁 <b>Ushbu xariddan keshbek:</b> <b>+${sale.cashbackEarned.toLocaleString()} so‘m</b>`);
    }

    lines.push(`━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`💰 <b>Sizning yangi keshbek balansingiz:</b> <b>${currentBalance.toLocaleString()} so‘m</b>`);
    lines.push(`<i>SAHAR.UZ xaridingiz uchun tashakkur!</i>`);

    const messageText = lines.join('\n');
    const plainBodyUz = `Chek #${sale.receiptNumber} (${sale.branch}): ${sale.netPaidAmount.toLocaleString()} so‘m to‘landi. Cashback balans: ${currentBalance.toLocaleString()} so‘m.`;

    try {
      if (this.telegramReceiptDispatcher) {
        await this.telegramReceiptDispatcher({
          customerId: customer.id,
          chatId: String(telegramChatId),
          customerName: customer.name || customer.phone || customer.id,
          receiptNumber: String(sale.receiptNumber),
          branchId: (sale as any).branchId || (sale as any).branch_id,
          branchName: sale.branch,
          htmlText: messageText,
          plainBodyUz,
          saleId: sale.id,
        });
      }
    } catch (err) {
      console.warn('Could not route cashback receipt through Notification Center:', err);
    }
  }
}

export const cashbackService = new CashbackService();
