/**
 * SAHAR.UZ Order Idempotency & Zero-Data-Loss Protection Engine
 * "Sahardan arzon narxlar!"
 * 
 * Responsibilities:
 * - Prevents double order submission on fast double-clicks or network retries
 * - In-flight concurrent request locking
 * - 15-minute sliding response cache for identical idempotency keys
 * - Fallback fingerprint protection (customer + items + time window)
 */

import { logger } from './loggerService';

export interface IdempotencyRecord {
  key: string;
  customerId: string;
  fingerprint: string;
  status: 'PENDING' | 'RESOLVED' | 'FAILED';
  responsePayload?: any;
  statusCode?: number;
  createdAt: number;
  orderId?: string;
  orderNumber?: string;
}

class IdempotencyService {
  private records = new Map<string, IdempotencyRecord>();
  private pendingLocks = new Map<string, Promise<any>>();
  private readonly ttlMs = 15 * 60 * 1000; // 15 minutes retention

  constructor() {
    // Prune stale keys every 5 minutes
    setInterval(() => this.pruneStaleRecords(), 5 * 60 * 1000);
  }

  /**
   * Generates unique payload fingerprint for duplicate order detection
   */
  public generateFingerprint(customerId: string, items: Array<{ productId: string; quantity: number; variantId?: string }>, total: number): string {
    if (items.some(i => i.variantId != null)) {
      const lines = items.map(i => JSON.stringify([i.productId, i.variantId ?? null, i.quantity])).sort();
      return JSON.stringify([customerId, Math.round(total), lines]);
    }
    const sortedItems = [...items]
      .sort((a, b) => a.productId.localeCompare(b.productId))
      .map((i) => `${i.productId}:${i.quantity}`)
      .join('|');
    return `${customerId}_${Math.round(total)}_${sortedItems}`;
  }

  /**
   * Checks if an idempotency key or fingerprint is already resolved
   */
  public getExistingRecord(key: string, fingerprint?: string): IdempotencyRecord | undefined {
    if (this.records.has(key)) {
      const rec = this.records.get(key)!;
      if (Date.now() - rec.createdAt < this.ttlMs) {
        return rec;
      } else {
        this.records.delete(key);
      }
    }

    // Fallback: check if an identical fingerprint was submitted in the last 15 seconds
    if (fingerprint) {
      const now = Date.now();
      for (const rec of this.records.values()) {
        if (rec.fingerprint === fingerprint && now - rec.createdAt < 15000) {
          return rec;
        }
      }
    }

    return undefined;
  }

  public has(key: string): boolean {
    const rec = this.getExistingRecord(key);
    return !!(rec && rec.status === 'RESOLVED');
  }

  public get(key: string): any {
    const rec = this.getExistingRecord(key);
    return rec?.responsePayload;
  }

  /**
   * Locks the key as pending before order processing begins
   */
  public startProcessing(key: string, customerId: string, fingerprint: string): boolean {
    const existing = this.getExistingRecord(key, fingerprint);
    if (existing) {
      return false; // Already present or in progress
    }

    this.records.set(key, {
      key,
      customerId,
      fingerprint,
      status: 'PENDING',
      createdAt: Date.now(),
    });

    logger.info('IDEMPOTENCY', `Acquired lock for key: ${key.substring(0, 16)}...`, { customerId });
    return true;
  }

  /**
   * Resolves the key with successful response payload
   */
  public resolve(
    key: string,
    responsePayload: any,
    statusCode: number = 201,
    orderId?: string,
    orderNumber?: string
  ): void {
    const existing = this.records.get(key);
    if (existing) {
      existing.status = 'RESOLVED';
      existing.responsePayload = responsePayload;
      existing.statusCode = statusCode;
      existing.orderId = orderId;
      existing.orderNumber = orderNumber;
      logger.info('IDEMPOTENCY', `Resolved order ${orderNumber || orderId} for key: ${key.substring(0, 16)}...`);
    }
  }

  /**
   * Marks key as failed so retry is permitted
   */
  public fail(key: string, reason: string): void {
    this.records.delete(key);
    logger.warn('IDEMPOTENCY', `Released lock for failed request: ${key.substring(0, 16)}... [${reason}]`);
  }

  private pruneStaleRecords(): void {
    const now = Date.now();
    let pruned = 0;
    for (const [k, rec] of this.records.entries()) {
      if (now - rec.createdAt > this.ttlMs) {
        this.records.delete(k);
        pruned++;
      }
    }
    if (pruned > 0) {
      logger.info('IDEMPOTENCY', `Pruned ${pruned} expired idempotency keys`);
    }
  }

  public getStats() {
    return {
      activeKeysCount: this.records.size,
      ttlMinutes: this.ttlMs / (60 * 1000),
    };
  }
}

export const idempotencyService = new IdempotencyService();
