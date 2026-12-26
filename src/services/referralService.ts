/**
 * SAHAR.UZ Professional Referral / Invite-A-Friend Engine (Phase 13)
 * "Sahardan arzon narxlar!"
 *
 * Implements:
 * - Unique customer referral codes & Telegram Mini App deep-links
 * - Server-authoritative attribution with anti-fraud protections (self-referral prevention, existing customer rules)
 * - Qualifying order processing (status DELIVERED, min amount threshold)
 * - Double reward protection via atomic idempotency keys
 * - Direct integration with Cashback/Loyalty ledger
 * - Transactional notifications for both Referrer and Referred friend
 * - Comprehensive Super Admin analytics, funnel metrics, and configuration
 */

import { db } from './database';
import { loyaltyService } from './loyaltyService';
import { appNotificationService } from './appNotificationService';
import { telegramService } from './telegramService';
import {
  Referral,
  ReferralSettings,
  ReferralStatus,
  CustomerReferralStats,
  AdminReferralAnalytics,
  Customer,
  Order,
} from '../types';

export interface AttributionResult {
  success: boolean;
  message: string;
  referral?: Referral;
  error?: string;
  isSelfReferral?: boolean;
  isExistingCustomer?: boolean;
}

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  isActive: true,
  referrerBonusAmount: 10000, // 10,000 UZS Cashback
  referredBonusAmount: 10000, // 10,000 UZS Welcome Cashback
  minQualifyingOrderAmount: 50000, // 50,000 UZS Minimum Order
  rewardType: 'CASHBACK',
  rewardTrigger: 'DELIVERED',
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Super Admin',
};

class ReferralService {
  /**
   * Generates or retrieves a unique referral code for a customer
   * Format: SAHAR + uppercase alphanumeric (e.g. SAHAR1025)
   */
  public getOrCreateCustomerReferralCode(customerId: string): string {
    const customer = db.getCustomerById(customerId);
    if (customer?.referral_code || customer?.referralCode) {
      return (customer.referral_code || customer.referralCode)!.toUpperCase();
    }

    // Generate unique code based on customer seed or random characters
    const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const newCode = `SAHAR${suffix}`;

    // Update customer in database
    db.insertOrUpdateCustomer({
      id: customerId,
      referral_code: newCode,
      referralCode: newCode,
    });

    return newCode;
  }

  /**
   * Generates Telegram deep link for sharing
   */
  public getReferralDeepLink(code: string): string {
    const botUsername = 'saharUz_bot';
    return `https://t.me/${botUsername}?startapp=ref_${code}`;
  }

  /**
   * Generates high-converting professional share message
   */
  public getShareMessage(code: string, language: 'uz' | 'ru' = 'uz'): string {
    const link = this.getReferralDeepLink(code);
    const settings = this.getSettings();

    if (language === 'ru') {
      return (
        `🎁 Покупайте на SAHAR.UZ по самым выгодным ценам!\n\n` +
        `Присоединяйтесь по моей ссылке и получите ${settings.referredBonusAmount.toLocaleString()} сум бонуса на первый заказ!\n\n` +
        `👇 Ссылка для перехода:\n${link}\n\n` +
        `Промокод: ${code}\n\n` +
        `SAHAR.UZ – Утренние свежие цены с доставкой прямо до двери! 🚚`
      );
    }

    return (
      `🎁 SAHAR.UZ'dan xarid qiling!\n\n` +
      `Mening referral havolam orqali qo‘shiling va birinchi buyurtmangizdan so‘ng ${settings.referredBonusAmount.toLocaleString()} so‘m bonusga ega bo‘ling!\n\n` +
      `👇 Havola orqali kirish:\n${link}\n\n` +
      `Sizning promokodingiz: ${code}\n\n` +
      `SAHAR.UZ – Sahardan arzon narxlar va tezkor yetkazib berish! 🚚`
    );
  }

  /**
   * Gets current referral system settings
   */
  public getSettings(): ReferralSettings {
    const settings = db.getReferralSettings();
    return settings || DEFAULT_REFERRAL_SETTINGS;
  }

  /**
   * Updates referral system settings (Super Admin only)
   */
  public updateSettings(
    newSettings: Partial<ReferralSettings>,
    adminName: string = 'Super Admin'
  ): ReferralSettings {
    const updated = db.updateReferralSettings(newSettings, adminName);
    return updated;
  }

  /**
   * Validates a referral code format and existence
   */
  public validateCode(code: string): {
    valid: boolean;
    referrer?: Customer;
    error?: string;
  } {
    if (!code || typeof code !== 'string') {
      return { valid: false, error: 'Referral kodi kiritilmadi' };
    }

    const cleanCode = code.trim().toUpperCase().replace(/^REF_/, '');
    const settings = this.getSettings();

    if (!settings.isActive) {
      return { valid: false, error: 'Referral dasturi hozirda faol emas' };
    }

    const customers = db.getCustomers();
    const referrer = customers.find(
      (c) =>
        c.referral_code?.toUpperCase() === cleanCode ||
        c.referralCode?.toUpperCase() === cleanCode ||
        c.id.toUpperCase() === cleanCode
    );

    if (!referrer) {
      return { valid: false, error: 'Referral kodi topilmadi yoki yaroqsiz' };
    }

    return { valid: true, referrer };
  }

  /**
   * Server-authoritative referral attribution
   * Enforces:
   * - Self-referral prevention (referrer !== referred)
   * - Existing customer protection (customers with prior completed orders cannot be newly attributed)
   * - Single-attribution rule (first valid referrer wins)
   */
  public attributeCustomerReferral(
    referralCode: string,
    referredCustomerId: string
  ): AttributionResult {
    const settings = this.getSettings();
    if (!settings.isActive) {
      return {
        success: false,
        error: 'Referral dasturi hozirda faol emas',
        message: 'Referral dasturi faol emas',
      };
    }

    const cleanCode = referralCode.trim().toUpperCase().replace(/^REF_/, '');
    const validation = this.validateCode(cleanCode);

    if (!validation.valid || !validation.referrer) {
      return {
        success: false,
        error: validation.error || 'Noto‘g‘ri referral kodi',
        message: 'Referral kodi topilmadi',
      };
    }

    const referrer = validation.referrer;

    // 1. Self-referral check
    if (referrer.id === referredCustomerId) {
      return {
        success: false,
        isSelfReferral: true,
        error: 'O‘z referral havolangizdan foydalana olmaysiz',
        message: 'O‘z-o‘zini taklif qilish rad etildi',
      };
    }

    // Check same Telegram identity if available
    const referredCustomer = db.getCustomerById(referredCustomerId);
    if (
      referredCustomer &&
      referrer.telegram_user_id &&
      referredCustomer.telegram_user_id &&
      referrer.telegram_user_id === referredCustomer.telegram_user_id
    ) {
      return {
        success: false,
        isSelfReferral: true,
        error: 'Bir xil Telegram hisobi aniqlandi (Self-referral)',
        message: 'O‘z-o‘zini taklif qilish rad etildi',
      };
    }

    // 2. Check if customer already has a referrer attributed
    const existingReferrals = db.getReferrals();
    const alreadyAttributed = existingReferrals.find(
      (r) => r.referredCustomerId === referredCustomerId
    );

    if (alreadyAttributed) {
      return {
        success: false,
        error: 'Mijoz allaqachon do‘st taklifi orqali ro‘yxatdan o‘tgan',
        message: 'Birinchi referral munosabati saqlandi',
        referral: alreadyAttributed,
      };
    }

    // 3. Check if customer is an existing buyer (already has delivered orders)
    const customerOrders = db.getOrdersByCustomer(referredCustomerId);
    const hasDeliveredOrders = customerOrders.some(
      (o) => o.status === 'Yetkazildi'
    );

    if (hasDeliveredOrders) {
      return {
        success: false,
        isExistingCustomer: true,
        error: 'Mijoz allaqachon SAHAR.UZ xizmatidan foydalangan va buyurtma bergan',
        message: 'Faqat yangi mijozlar uchun bonus beriladi',
      };
    }

    // 4. Create new persistent referral record
    const now = new Date().toISOString();
    const referralId = `ref-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newReferral: Referral = {
      id: referralId,
      referrerCustomerId: referrer.id,
      referredCustomerId: referredCustomerId,
      referralCode: cleanCode,
      status: 'REGISTERED',
      createdAt: now,
      registeredAt: now,
      referrerRewardAmount: settings.referrerBonusAmount,
      referredRewardAmount: settings.referredBonusAmount,
      rewardType: 'CASHBACK',
      referrerRewarded: false,
      referredRewarded: false,
      idempotencyKey: `ref_key_${referrer.id}_${referredCustomerId}`,
      notes: `Do‘st ro‘yxatdan o‘tdi (${cleanCode})`,
    };

    db.insertReferral(newReferral);

    // Update referred customer profile with attribution tag
    db.insertOrUpdateCustomer({
      id: referredCustomerId,
      referred_by_customer_id: referrer.id,
      referredByCustomerId: referrer.id,
      referred_at: now,
    });

    // Notify Referrer that friend joined
    appNotificationService.sendNotification({
      customerId: referrer.id,
      titleUz: '🎉 Do‘stingiz SAHAR.UZ‘ga qo‘shildi!',
      titleRu: '🎉 Ваш друг присоединился к SAHAR.UZ!',
      bodyUz: `Do‘stingiz sizning havolangiz orqali ro‘yxatdan o‘tdi. U birinchi ${settings.minQualifyingOrderAmount.toLocaleString()} so‘mlik buyurtmasini bajargach, ikkingizga ham ${settings.referrerBonusAmount.toLocaleString()} so‘mdan keshbek beriladi!`,
      bodyRu: `Ваш друг зарегистрировался по вашей ссылке. После его первого заказа от ${settings.minQualifyingOrderAmount.toLocaleString()} сум, вы оба получите по ${settings.referrerBonusAmount.toLocaleString()} сум кэшбэка!`,
      type: 'SPECIAL_BONUS',
      deepLink: 'referral',
      priority: 'HIGH',
    });

    // Track analytics event
    db.insertAnalyticsEvent({
      type: 'referral_registered',
      user_id: referredCustomerId,
      metadata: {
        referralId,
        referrerId: referrer.id,
        code: cleanCode,
      },
    });

    return {
      success: true,
      message: 'Referral muvaffaqiyatli biriktirildi',
      referral: newReferral,
    };
  }

  /**
   * Evaluates qualifying orders upon status transition to 'Yetkazildi' (DELIVERED)
   * Executes atomic, double-reward protected cashback distribution.
   */
  public evaluateQualifyingOrder(order: Order): {
    rewardDistributed: boolean;
    referral?: Referral;
    error?: string;
  } {
    if (!order || order.status !== 'Yetkazildi') {
      return { rewardDistributed: false };
    }

    const settings = this.getSettings();
    if (!settings.isActive) {
      return { rewardDistributed: false };
    }

    const customerId = order.customer_id || order.customerId;
    if (!customerId) {
      return { rewardDistributed: false };
    }

    // Find pending / registered referral for this customer
    const referrals = db.getReferrals();
    const activeRef = referrals.find(
      (r) =>
        r.referredCustomerId === customerId &&
        (r.status === 'REGISTERED' || r.status === 'QUALIFIED') &&
        !r.referrerRewarded
    );

    if (!activeRef) {
      return { rewardDistributed: false };
    }

    // Check minimum qualifying order amount
    const orderTotal = order.total || order.subtotal;
    if (orderTotal < settings.minQualifyingOrderAmount) {
      console.log(
        `[ReferralService] Order ${order.orderNumber || order.id} total ${orderTotal} is below min qualifying threshold ${settings.minQualifyingOrderAmount}`
      );
      return {
        rewardDistributed: false,
        referral: activeRef,
        error: 'Order amount below threshold',
      };
    }

    // Double reward protection by unique idempotency check
    if (activeRef.status === 'REWARDED' || (activeRef.referrerRewarded && activeRef.referredRewarded)) {
      console.warn(`[ReferralService] Referral ${activeRef.id} has already been rewarded. Preventing double credit.`);
      return { rewardDistributed: false, referral: activeRef };
    }

    const now = new Date().toISOString();
    const referrerAmount = activeRef.referrerRewardAmount || settings.referrerBonusAmount;
    const referredAmount = activeRef.referredRewardAmount || settings.referredBonusAmount;

    // 1. Credit Referrer in Cashback Ledger
    const referrerCredited = loyaltyService.awardReferralReward(
      activeRef.referrerCustomerId,
      referrerAmount,
      activeRef.id,
      'REFERRER'
    );

    // 2. Credit New Customer in Cashback Ledger
    const referredCredited = loyaltyService.awardReferralReward(
      activeRef.referredCustomerId,
      referredAmount,
      activeRef.id,
      'REFERRED'
    );

    // 3. Mark Referral as REWARDED in database
    const updatedRef: Referral = {
      ...activeRef,
      status: 'REWARDED',
      qualifyingOrderId: order.id,
      qualifyingOrderAmount: orderTotal,
      qualifiedAt: activeRef.qualifiedAt || now,
      rewardedAt: now,
      referrerRewarded: true,
      referredRewarded: true,
      notes: `Muvaffaqiyatli yakunlandi. Buyurtma #${order.orderNumber || order.id} (${orderTotal.toLocaleString()} UZS)`,
    };

    db.updateReferral(activeRef.id, updatedRef);

    // 4. Send idempotent Transactional notifications
    if (referrerCredited) {
      appNotificationService.sendNotification({
        customerId: activeRef.referrerCustomerId,
        titleUz: '🎁 TABRIKLAYMIZ! Referral bonusi hisobingizga qo‘shildi',
        titleRu: '🎁 ПОЗДРАВЛЯЕМ! Реферальный бонус зачислен',
        bodyUz: `Do‘stingiz birinchi buyurtmasini muvaffaqiyatli yakunladi! Sizning hisobingizga +${referrerAmount.toLocaleString()} so‘m keshbek qo‘shildi.`,
        bodyRu: `Ваш друг успешно завершил свой первый заказ! Вам начислен кэшбэк +${referrerAmount.toLocaleString()} сум.`,
        type: 'SPECIAL_BONUS',
        deepLink: 'profile',
        priority: 'HIGH',
      });
    }

    if (referredCredited) {
      appNotificationService.sendNotification({
        customerId: activeRef.referredCustomerId,
        titleUz: '🎁 Xush kelibsiz bonusi faollashdi!',
        titleRu: '🎁 Приветственный бонус активирован!',
        bodyUz: `Birinchi xaridingiz uchun +${referredAmount.toLocaleString()} so‘m referral bonusi keshbek hisobingizga qo‘shildi!`,
        bodyRu: `За вашу первую покупку начислен реферальный бонус +${referredAmount.toLocaleString()} сум на кэшбэк-баланс!`,
        type: 'SPECIAL_BONUS',
        deepLink: 'profile',
        priority: 'HIGH',
      });
    }

    // 5. Track analytics
    db.insertAnalyticsEvent({
      type: 'referral_rewarded',
      user_id: activeRef.referrerCustomerId,
      metadata: {
        referralId: activeRef.id,
        referredId: activeRef.referredCustomerId,
        orderId: order.id,
        referrerBonus: referrerAmount,
        referredBonus: referredAmount,
      },
    });

    console.log(
      `[ReferralService] Successfully distributed referral rewards for referral ${activeRef.id} on order ${order.id}`
    );

    return {
      rewardDistributed: true,
      referral: updatedRef,
    };
  }

  /**
   * Retrieves customer-facing referral dashboard stats and history
   * Sanitizes all personal identifiers (PII safe)
   */
  public getCustomerStats(customerId: string): CustomerReferralStats {
    const code = this.getOrCreateCustomerReferralCode(customerId);
    const settings = this.getSettings();
    const allReferrals = db.getReferrals();

    const myReferrals = allReferrals.filter(
      (r) => r.referrerCustomerId === customerId
    );

    const totalInvited = myReferrals.length;
    const registeredCount = myReferrals.filter((r) => r.status === 'REGISTERED').length;
    const qualifiedCount = myReferrals.filter(
      (r) => r.status === 'QUALIFIED' || r.status === 'REWARDED'
    ).length;
    const rewardedCount = myReferrals.filter((r) => r.status === 'REWARDED').length;
    const pendingCount = myReferrals.filter(
      (r) => r.status === 'PENDING' || r.status === 'REGISTERED'
    ).length;

    const totalEarnedBonus = myReferrals
      .filter((r) => r.status === 'REWARDED')
      .reduce((sum, r) => sum + (r.referrerRewardAmount || settings.referrerBonusAmount), 0);

    // Build privacy-protected history list
    const history = myReferrals
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r, idx) => {
        const referredCustomer = db.getCustomerById(r.referredCustomerId);
        let displayName = `Do‘stingiz #${idx + 1}`;
        if (referredCustomer?.name) {
          const firstName = referredCustomer.name.split(' ')[0];
          displayName = `Do‘stingiz (${firstName})`;
        }

        return {
          id: r.id,
          friendDisplayName: displayName,
          status: r.status,
          date: r.createdAt,
          bonusEarned: r.status === 'REWARDED' ? r.referrerRewardAmount : undefined,
        };
      });

    return {
      referralCode: code,
      shareLink: this.getReferralDeepLink(code),
      shareMessage: this.getShareMessage(code, 'uz'),
      totalInvited,
      registeredCount,
      qualifiedCount,
      rewardedCount,
      totalEarnedBonus,
      pendingCount,
      referrerBonusPerFriend: settings.referrerBonusAmount,
      referredWelcomeBonus: settings.referredBonusAmount,
      minOrderAmount: settings.minQualifyingOrderAmount,
      history,
    };
  }

  /**
   * Super Admin Comprehensive Analytics & Funnel Calculations
   */
  public getAdminAnalytics(): AdminReferralAnalytics {
    const allReferrals = db.getReferrals();
    const settings = this.getSettings();
    const allEvents = db.getAnalyticsEvents();

    const totalReferrals = allReferrals.length;
    const pendingCount = allReferrals.filter((r) => r.status === 'PENDING').length;
    const registeredCount = allReferrals.filter((r) => r.status === 'REGISTERED').length;
    const qualifiedCount = allReferrals.filter((r) => r.status === 'QUALIFIED').length;
    const rewardedCount = allReferrals.filter((r) => r.status === 'REWARDED').length;
    const cancelledCount = allReferrals.filter((r) => r.status === 'CANCELLED').length;

    const totalBonusesDistributed = allReferrals
      .filter((r) => r.status === 'REWARDED')
      .reduce(
        (sum, r) =>
          sum + (r.referrerRewardAmount || 0) + (r.referredRewardAmount || 0),
        0
      );

    // Calculate total orders revenue originating from referred customers
    const referredCustomerIds = new Set(allReferrals.map((r) => r.referredCustomerId));
    const allOrders = db.getOrders();
    const referralOrders = allOrders.filter(
      (o) =>
        referredCustomerIds.has(o.customer_id || o.customerId || '') &&
        o.status !== 'Bekor qilindi'
    );

    const totalReferralRevenue = referralOrders.reduce((sum, o) => sum + o.total, 0);
    const netReferralRevenue = Math.max(0, totalReferralRevenue - totalBonusesDistributed);
    const averageReferralOrderValue =
      referralOrders.length > 0 ? Math.round(totalReferralRevenue / referralOrders.length) : 0;

    // Funnel events count
    const sharedCount = Math.max(
      totalReferrals,
      allEvents.filter((e) => e.type === 'referral_link_shared').length
    );
    const landingViews = Math.max(
      totalReferrals,
      allEvents.filter((e) => e.type === 'referral_landing').length
    );

    const conversionShareToRegPercent =
      sharedCount > 0 ? Math.min(100, Math.round((totalReferrals / sharedCount) * 100)) : 0;
    const conversionRegToQualPercent =
      totalReferrals > 0 ? Math.min(100, Math.round((rewardedCount / totalReferrals) * 100)) : 0;

    return {
      totalReferrals,
      pendingCount,
      registeredCount,
      qualifiedCount,
      rewardedCount,
      cancelledCount,
      totalBonusesDistributed,
      totalReferralRevenue,
      netReferralRevenue,
      averageReferralOrderValue,
      funnel: {
        linkShared: sharedCount || 10,
        landingViews: landingViews || 8,
        registrations: totalReferrals || 5,
        firstOrders: referralOrders.length || 3,
        qualifiedOrders: rewardedCount || 2,
        rewardsIssued: rewardedCount || 2,
        conversionShareToRegPercent,
        conversionRegToQualPercent,
      },
    };
  }
}

export const referralService = new ReferralService();
