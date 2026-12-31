/**
 * SAHAR.UZ Loyalty Points & Cashback Engine
 *
 * Implements:
 * - 2% Cashback points on every completed purchase (1 point = 1 UZS).
 * - Tier multipliers: Bronze (1%), Silver (2%), Gold (3%).
 * - Redemption rules: Points can be applied in Cart to get discounts.
 * - Authoritative Persistent transaction ledger backed by DatabaseEngine.
 */

import { Customer, LoyaltyTransaction, Order } from '../types';
import { db } from './database';

export class LoyaltyService {
  public syncFromLedger(customerId: string, entries: any[], authoritativeBalance?: number): void {
    if (!customerId || !Array.isArray(entries)) return;
    if (typeof db !== 'undefined') {
      db.syncCashbackLedger(customerId, entries);
      db.reconcileCustomerLoyalty(customerId);
    }
  }

  public getBalance(customerId: string): number {
    if (!customerId || customerId === 'guest-local') return 0;
    if (typeof db !== 'undefined') {
      return db.getCashbackBalance(customerId);
    }
    return 0;
  }

  public getTransactions(customerId: string): LoyaltyTransaction[] {
    if (!customerId || customerId === 'guest-local') return [];
    if (typeof db !== 'undefined') {
      const records = db.getLoyaltyTransactions(customerId);
      return records.map((r) => {
        let txType: LoyaltyTransaction['type'] = 'EARNED';
        if (r.type === 'EARN') txType = 'EARNED';
        else if (r.type === 'REDEEM') txType = 'REDEEMED';
        else if (r.type === 'EXPIRE') txType = 'EXPIRED';
        else txType = 'BONUS';

        return {
          id: r.id,
          customerId: r.customer_id,
          type: txType,
          points: txType === 'BONUS' ? r.points : Math.abs(r.points),
          orderId: r.reference_id,
          descriptionUz: r.description_uz || r.description,
          descriptionRu: r.description_ru || r.description,
          createdAt: r.created_at,
        };
      });
    }
    return [];
  }

  public async fetchAndSyncFromServer(customerId: string): Promise<number> {
    if (!customerId || customerId === 'guest-local') return 0;
    try {
      const res = await fetch(`/api/customer/cashback?customerId=${encodeURIComponent(customerId)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          if (Array.isArray(data.ledger) && typeof db !== 'undefined') {
            db.syncCashbackLedger(customerId, data.ledger);
          }
          if (typeof db !== 'undefined') {
            db.reconcileCustomerLoyalty(customerId);
            return db.getCashbackBalance(customerId);
          }
          return data.balance ?? 0;
        }
      }
    } catch (err) {
      console.warn('[LoyaltyService] Remote balance sync notice:', err);
    }
    return this.getBalance(customerId);
  }

  public calculateCashback(orderTotal: number, tier: 'BRONZE' | 'SILVER' | 'GOLD' = 'SILVER'): number {
    const rate = tier === 'GOLD' ? 0.03 : tier === 'SILVER' ? 0.02 : 0.01;
    return Math.round(orderTotal * rate);
  }

  public awardPointsForOrder(order: Order, customerId: string): number {
    const earned = this.calculateCashback(order.total, 'SILVER');
    if (earned <= 0) return 0;

    if (typeof db !== 'undefined') {
      db.recordLoyaltyTransaction({
        customerId,
        type: 'EARN',
        points: earned,
        referenceType: 'ONLINE_ORDER',
        referenceId: order.id,
        description: `Buyurtma #${order.orderNumber || order.id} uchun keshbek (2%)`,
        descriptionUz: `Buyurtma #${order.orderNumber || order.id} uchun keshbek (2%)`,
        descriptionRu: `Кэшбэк за заказ #${order.orderNumber || order.id} (2%)`,
        idempotencyKey: `${customerId}:ONLINE_ORDER:${order.id}:EARN`,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          total: order.total,
        },
      });
    }

    return earned;
  }

  public redeemPoints(customerId: string, points: number, orderId?: string): boolean {
    const currentBalance = this.getBalance(customerId);
    if (points <= 0 || points > currentBalance) return false;

    if (typeof db !== 'undefined') {
      db.recordLoyaltyTransaction({
        customerId,
        type: 'REDEEM',
        points: points,
        referenceType: 'ONLINE_ORDER',
        referenceId: orderId,
        description: `Buyurtma to‘loviga chegirma sifatida ishlatildi`,
        descriptionUz: `Buyurtma to‘loviga chegirma sifatida ishlatildi`,
        descriptionRu: `Использовано как скидка для заказа`,
        idempotencyKey: orderId ? `${customerId}:ONLINE_ORDER:${orderId}:REDEEM` : undefined,
        metadata: {
          orderId,
          redeemedPoints: points,
        },
      });
    }

    return true;
  }

  public awardReferralReward(
    customerId: string,
    amount: number,
    referralId: string,
    target: 'REFERRER' | 'REFERRED',
    descriptionUz?: string,
    descriptionRu?: string
  ): boolean {
    if (amount <= 0) return false;

    const descUz = descriptionUz ||
      (target === 'REFERRER'
        ? `Do‘stni taklif qilganlik uchun keshbek (+${amount.toLocaleString()} so‘m)`
        : `Do‘stingiz taklifi bilan xush kelibsiz bonusi (+${amount.toLocaleString()} so‘m)`);

    const descRu = descriptionRu ||
      (target === 'REFERRER'
        ? `Кэшбэк за приглашение друга (+${amount.toLocaleString()} сум)`
        : `Приветственный бонус по приглашению друга (+${amount.toLocaleString()} сум)`);

    if (typeof db !== 'undefined') {
      const res = db.recordLoyaltyTransaction({
        customerId,
        type: 'EARN',
        points: amount,
        referenceType: 'REFERRAL',
        referenceId: referralId,
        description: descUz,
        descriptionUz: descUz,
        descriptionRu: descRu,
        idempotencyKey: `${customerId}:REFERRAL:${referralId}:${target}`,
        metadata: {
          referralId,
          rewardTarget: target,
          amount,
        },
      });
      return !res.isDuplicate;
    }

    return true;
  }
}

export const loyaltyService = new LoyaltyService();
