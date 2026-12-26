import { db } from './database';
import {
  Bonus,
  BonusCampaign,
  BonusTransaction,
  BonusType,
  BonusStatus,
  BonusDiscountType,
  BonusAudience,
  BonusAnalytics,
  Customer,
  Order,
  BirthdayRewardStatus,
} from '../types';
import { calculateBirthdayStatus } from './birthdayRewardService';
import { appNotificationService } from './appNotificationService';
import { telegramService } from './telegramService';

export interface BonusValidationResult {
  valid: boolean;
  error?: string;
  discountAmount: number;
  bonus?: Bonus;
}

export const bonusService = {
  /**
   * Get all active, non-expired bonuses for a customer matching order criteria
   */
  getActiveBonuses(customerId: string, subtotal: number = 0): Bonus[] {
    this.expireOldBonuses();
    const all = db.getCustomerBonuses(customerId);
    const now = new Date();

    return all.filter((b) => {
      if (b.status !== 'ACTIVE') return false;
      if (new Date(b.expiresAt) <= now) return false;
      if (b.usedCount >= b.usageLimit) return false;
      if (subtotal > 0 && subtotal < b.minOrderAmount) return false;
      return true;
    });
  },

  /**
   * Get all bonuses for customer
   */
  getCustomerBonuses(customerId: string): Bonus[] {
    return db.getCustomerBonuses(customerId);
  },

  /**
   * Get all bonuses (Active, Used, Expired) for customer profile center
   */
  getCustomerBonusList(customerId: string): {
    active: Bonus[];
    expiringSoon: Bonus[];
    used: Bonus[];
    expired: Bonus[];
    totalActiveValue: number;
  } {
    this.expireOldBonuses();
    const all = db.getCustomerBonuses(customerId);
    const now = new Date();
    const threeDaysLater = new Date(Date.now() + 3 * 24 * 3600 * 1000);

    const active: Bonus[] = [];
    const expiringSoon: Bonus[] = [];
    const used: Bonus[] = [];
    const expired: Bonus[] = [];

    let totalActiveValue = 0;

    all.forEach((b) => {
      const expDate = new Date(b.expiresAt);
      if (b.status === 'USED') {
        used.push(b);
      } else if (b.status === 'EXPIRED' || expDate <= now) {
        expired.push(b);
      } else if (b.status === 'ACTIVE') {
        active.push(b);
        totalActiveValue += b.amount;
        if (expDate <= threeDaysLater) {
          expiringSoon.push(b);
        }
      }
    });

    return {
      active,
      expiringSoon,
      used,
      expired,
      totalActiveValue,
    };
  },

  /**
   * Calculate effective monetary discount for an order subtotal
   */
  calculateBonusDiscount(bonus: Bonus, subtotal: number): number {
    if (subtotal < bonus.minOrderAmount) return 0;

    if (bonus.discountType === 'FIXED_AMOUNT') {
      return Math.min(bonus.amount, subtotal);
    } else {
      // Percentage
      const calc = Math.round((subtotal * bonus.amount) / 100);
      if (bonus.maxDiscountAmount && bonus.maxDiscountAmount > 0) {
        return Math.min(calc, bonus.maxDiscountAmount, subtotal);
      }
      return Math.min(calc, subtotal);
    }
  },

  /**
   * Server-authoritative validation for redeeming a bonus
   */
  validateBonus(bonusId: string, customerId: string, subtotal: number): BonusValidationResult {
    this.expireOldBonuses();
    const bonus = db.getBonusById(bonusId);

    if (!bonus) {
      return { valid: false, error: 'Bonus topilmadi', discountAmount: 0 };
    }

    if (bonus.customerId !== customerId) {
      return { valid: false, error: 'Ushbu bonus boshqa mijozga tegishli', discountAmount: 0 };
    }

    if (bonus.status !== 'ACTIVE') {
      return { valid: false, error: 'Ushbu bonus faol emas yoki allaqachon ishlatilgan', discountAmount: 0 };
    }

    if (new Date(bonus.expiresAt) <= new Date()) {
      return { valid: false, error: 'Bonusning amal qilish muddati tugagan', discountAmount: 0 };
    }

    if (bonus.usedCount >= bonus.usageLimit) {
      return { valid: false, error: 'Bonusdan foydalanish limiti tugagan', discountAmount: 0 };
    }

    if (subtotal < bonus.minOrderAmount) {
      return {
        valid: false,
        error: `Ushbu bonusdan foydalanish uchun minimal buyurtma summasi ${bonus.minOrderAmount.toLocaleString()} so‘m bo‘lishi lozim`,
        discountAmount: 0,
      };
    }

    const discountAmount = this.calculateBonusDiscount(bonus, subtotal);

    return {
      valid: true,
      discountAmount,
      bonus,
    };
  },

  /**
   * Redeem a bonus on checkout
   */
  redeemBonus(
    bonusId: string,
    customerId: string,
    orderId: string,
    subtotal: number
  ): { success: boolean; discountAmount: number; error?: string } {
    const validation = this.validateBonus(bonusId, customerId, subtotal);
    if (!validation.valid || !validation.bonus) {
      return { success: false, discountAmount: 0, error: validation.error };
    }

    const bonus = validation.bonus;
    const now = new Date().toISOString();

    const updated = db.insertOrUpdateBonus({
      ...bonus,
      status: 'USED',
      usedCount: bonus.usedCount + 1,
      usedAt: now,
      usedInOrderId: orderId,
    });

    // Record ledger transaction
    db.addBonusTransaction({
      customerId,
      bonusId: bonus.id,
      type: 'REDEEMED',
      amount: validation.discountAmount,
      currency: 'UZS',
      referenceId: orderId,
      descriptionUz: `Buyurtma (#${orderId}) uchun ${bonus.titleUz} ishlatildi (-${validation.discountAmount.toLocaleString()} UZS)`,
      descriptionRu: `Бонус ${bonus.titleRu} использован для заказа #${orderId} (-${validation.discountAmount.toLocaleString()} UZS)`,
    });

    // Update campaign stats if linked
    if (bonus.campaignId) {
      const camp = db.getBonusCampaignById(bonus.campaignId);
      if (camp) {
        db.insertOrUpdateBonusCampaign({
          ...camp,
          totalRedeemed: (camp.totalRedeemed || 0) + 1,
        });
      }
    }

    return {
      success: true,
      discountAmount: validation.discountAmount,
    };
  },

  /**
   * Revert bonus on cancelled order (idempotent)
   */
  revertBonusForOrder(orderId: string, customerId: string): void {
    const customerBonuses = db.getCustomerBonuses(customerId);
    const usedBonus = customerBonuses.find((b) => b.usedInOrderId === orderId && b.status === 'USED');

    if (usedBonus) {
      db.insertOrUpdateBonus({
        ...usedBonus,
        status: 'ACTIVE',
        usedCount: Math.max(0, usedBonus.usedCount - 1),
        usedAt: undefined,
        usedInOrderId: undefined,
      });

      const refundTx = db.addBonusTransaction({
        customerId,
        bonusId: usedBonus.id,
        type: 'REFUNDED',
        amount: usedBonus.amount,
        currency: 'UZS',
        referenceId: orderId,
        descriptionUz: `Buyurtma (#${orderId}) bekor qilingani sababli ${usedBonus.titleUz} qaytarildi (+${usedBonus.amount.toLocaleString()} UZS)`,
        descriptionRu: `Бонус ${usedBonus.titleRu} возвращен в связи с отменой заказа #${orderId} (+${usedBonus.amount.toLocaleString()} UZS)`,
      });

      // Dispatch alert (strictly idempotent per bonus refund + order)
      appNotificationService.sendSpecialBonusNotification(
        customerId,
        `Bekor qilingan buyurtma bonusi qaytarildi: +${usedBonus.amount.toLocaleString()} so‘m`,
        `Возвращен бонус за отмененный заказ: +${usedBonus.amount.toLocaleString()} сум`,
        `${usedBonus.titleUz} hisobingizga qaytarildi va yana foydalanishga tayyor!`,
        `${usedBonus.titleRu} возвращен на ваш баланс и готов к использованию!`,
        {
          eventType: 'BONUS_REFUND',
          bonusId: usedBonus.id,
          bonusTransactionId: refundTx.id,
          orderId,
          idempotencyKey: `bonus_refund:${usedBonus.id}:${orderId}`,
        }
      );
    }
  },

  /**
   * Evaluate customer profile automatically (Welcome, Birthday, Spend milestones)
   */
  evaluateCustomerBonuses(customerId: string): void {
    this.expireOldBonuses();
    const customer = db.getCustomerById(customerId);
    if (!customer) return;

    const existingBonuses = db.getCustomerBonuses(customerId);
    const now = new Date();

    // Do not auto-issue Welcome Bonus & notifications to anonymous unauthenticated web guest sessions
    const isAnonymousWebGuest =
      customer.id.startsWith('cust-web-') &&
      !customer.telegramId &&
      !customer.telegram_user_id &&
      !String(customer.phone || '').trim();

    // 1. Welcome Bonus (if never issued, and customer is a real identified customer)
    const hasWelcome = existingBonuses.some((b) => b.type === 'WELCOME_BONUS');
    if (!hasWelcome && !isAnonymousWebGuest) {
      this.issueWelcomeBonus(customer);
    }

    // 2. Birthday Bonus: evaluated on demand via getBirthdayRewardStatus and claimed via claimBirthdayBonus

    // 3. Spend Milestone Bonus (e.g. 500,000 UZS total spent)
    const hasSpendBonus = existingBonuses.some((b) => b.type === 'SPEND_MILESTONE_BONUS');
    if (!hasSpendBonus) {
      const orders = db.getOrdersByCustomer(customerId).filter((o) => o.status !== 'Bekor qilindi');
      const totalSpent = orders.reduce((sum, o) => sum + (o.total || 0), 0);
      if (totalSpent >= 500000) {
        this.issueSpendMilestoneBonus(customer, totalSpent);
      }
    }
  },

  /**
   * Issue Welcome Bonus
   */
  issueWelcomeBonus(customer: Customer): Bonus {
    // Idempotency guard: never issue a second Welcome Bonus or duplicate notification for the same customer
    const existingWelcome = db.getCustomerBonuses(customer.id).find((b) => b.type === 'WELCOME_BONUS');
    if (existingWelcome) {
      return existingWelcome;
    }

    const bonus = db.insertOrUpdateBonus({
      customerId: customer.id,
      type: 'WELCOME_BONUS',
      titleUz: '🎉 Xush kelibsiz bonusi (10 000 so‘m)',
      titleRu: '🎉 Приветственный бонус (10 000 сум)',
      descriptionUz: 'SAHAR.UZ ilovasiga kirganingiz uchun 10 000 so‘m sovg‘a! 80 000 so‘mdan yuqori buyurtmada foydalaning.',
      descriptionRu: 'Подарок 10 000 сум за регистрацию! Действует при заказе от 80 000 сум.',
      discountType: 'FIXED_AMOUNT',
      amount: 10000,
      minOrderAmount: 80000,
      status: 'ACTIVE',
      usageLimit: 1,
      usedCount: 0,
      expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      reason: 'Yangi foydalanuvchi xush kelibsiz bonusi',
    });

    const bonusTx = db.addBonusTransaction({
      customerId: customer.id,
      bonusId: bonus.id,
      type: 'ISSUED',
      amount: 10000,
      currency: 'UZS',
      descriptionUz: 'Xush kelibsiz bonusi taqdim etildi (+10 000 UZS)',
      descriptionRu: 'Начислен приветственный бонус (+10 000 UZS)',
    });

    appNotificationService.sendSpecialBonusNotification(
      customer.id,
      '🎉 Sizga 10 000 so‘m Xush kelibsiz bonusi berildi!',
      '🎉 Вам начислен приветственный бонус 10 000 сум!',
      'Ilovamizga xush kelibsiz! 10 000 so‘mlik bonus xaridlarda qo‘llash uchun tayyor.',
      'Добро пожаловать в SAHAR.UZ! Бонус 10 000 сум готов к использованию.',
      {
        eventType: 'WELCOME_BONUS',
        bonusId: bonus.id,
        bonusTransactionId: bonusTx.id,
        amount: 10000,
        idempotencyKey: `welcome_bonus:${customer.id}`,
      }
    );

    return bonus;
  },

  /**
   * Check & Issue Birthday Bonus (Strict Verified & Claim-oriented)
   */
  checkAndIssueBirthdayBonus(customer: Customer): Bonus | null {
    const status = calculateBirthdayStatus(customer, db.getSystemSettings());
    if (!status.eligible || !status.rewardAvailable) {
      return null;
    }
    const res = this.claimBirthdayBonus(customer.id);
    return res.bonus || null;
  },

  /**
   * Get Birthday Reward status with Asia/Tashkent timezone
   */
  getBirthdayRewardStatus(customerId: string): BirthdayRewardStatus {
    const customer = db.getCustomerById(customerId);
    const settings = db.getSystemSettings();
    return calculateBirthdayStatus(customer, settings);
  },

  /**
   * Secure, Server-Authoritative Claim of Birthday Bonus
   */
  claimBirthdayBonus(customerId: string): {
    success: boolean;
    error?: string;
    bonus?: Bonus;
    rewardStatus?: BirthdayRewardStatus;
    customer?: Customer;
  } {
    this.expireOldBonuses();
    const customer = db.getCustomerById(customerId);
    if (!customer) {
      return { success: false, error: 'Mijoz topilmadi' };
    }

    const settings = db.getSystemSettings();
    const status = calculateBirthdayStatus(customer, settings);

    // Strict Validation:
    // 1. Must have verified birth date
    if (!status.verified) {
      return {
        success: false,
        error: 'Tug‘ilgan kun bonusini olish uchun tug‘ilgan sana tasdiqlangan (KYC) bo‘lishi shart',
        rewardStatus: status,
      };
    }

    // 2. Must be within the eligible window (today or within daysBeforeToShow)
    if (!status.eligible) {
      return {
        success: false,
        error: 'Tug‘ilgan kun bonusi faqat tug‘ilgan kuningiz arafasida yoki kunida beriladi',
        rewardStatus: status,
      };
    }

    // 3. Must not have already claimed for this target year
    if (status.rewardClaimed) {
      return {
        success: false,
        error: `Siz ${status.targetYear}-yil uchun tug‘ilgan kun bonusini allaqachon qabul qilgansiz`,
        rewardStatus: status,
      };
    }

    if (!status.rewardAvailable) {
      return {
        success: false,
        error: 'Tug‘ilgan kun bonusi hozirda mavjud emas',
        rewardStatus: status,
      };
    }

    // All conditions met: Issue the reward!
    const bonusAmount = status.bonusAmount || 20000;
    const validityDays = status.validityDays || 7;
    const minOrder = settings.birthday_min_order_amount || 100000;
    const expiresAt = new Date(Date.now() + validityDays * 24 * 3600 * 1000).toISOString();

    const bonus = db.insertOrUpdateBonus({
      customerId: customer.id,
      type: 'BIRTHDAY_BONUS',
      titleUz: `🎂 Tug‘ilgan kuningiz muborak! (${bonusAmount.toLocaleString()} so‘m)`,
      titleRu: `🎂 С Днём Рождения! (${bonusAmount.toLocaleString()} сум)`,
      descriptionUz: `SAHAR.UZ jamoasidan ${bonusAmount.toLocaleString()} so‘m sovg‘a! ${minOrder.toLocaleString()} so‘mdan yuqori buyurtmada ${validityDays} kun ichida foydalaning.`,
      descriptionRu: `Праздничный бонус ${bonusAmount.toLocaleString()} сум от SAHAR.UZ! Действует ${validityDays} дней при заказе от ${minOrder.toLocaleString()} сум.`,
      discountType: status.bonusType || 'FIXED_AMOUNT',
      amount: bonusAmount,
      minOrderAmount: minOrder,
      status: 'ACTIVE',
      usageLimit: 1,
      usedCount: 0,
      expiresAt,
      reason: `${status.targetYear}-yilgi tasdiqlangan tug‘ilgan kun sovg‘asi`,
    });

    const birthdayTx = db.addBonusTransaction({
      customerId: customer.id,
      bonusId: bonus.id,
      type: 'ISSUED',
      amount: bonusAmount,
      currency: 'UZS',
      descriptionUz: `Tasdiqlangan tug‘ilgan kun bonusi taqdim etildi (+${bonusAmount.toLocaleString()} UZS)`,
      descriptionRu: `Начислен подтвержденный бонус в честь Дня Рождения (+${bonusAmount.toLocaleString()} UZS)`,
    });

    // Persist claim in customer record
    const updatedCust = db.insertOrUpdateCustomer({
      id: customer.id,
      birthday_reward_year: status.targetYear,
      birthday_reward_status: 'claimed',
      birthday_reward_claimed_at: new Date().toISOString(),
    });

    appNotificationService.sendSpecialBonusNotification(
      customer.id,
      '🎂 Tug‘ilgan kuningiz muborak! 20 000 so‘m sovg‘a',
      '🎂 С Днём Рождения! Подарок 20 000 сум',
      `Sizga chin dildan sihat-salomatlik tilaymiz! ${bonusAmount.toLocaleString()} so‘m bayram bonusi hisobingizga yuklandi.`,
      `Желаем крепкого здоровья и радости! Праздничный бонус ${bonusAmount.toLocaleString()} сум зачислен на ваш аккаунт.`,
      {
        eventType: 'BIRTHDAY_BONUS',
        bonusId: bonus.id,
        bonusTransactionId: birthdayTx.id,
        amount: bonusAmount,
        idempotencyKey: `birthday_bonus:${customer.id}:${status.targetYear}`,
      }
    );

    const updatedStatus = calculateBirthdayStatus(updatedCust, settings);

    return {
      success: true,
      bonus,
      rewardStatus: updatedStatus,
      customer: updatedCust,
    };
  },

  /**
   * Issue Spend Milestone Bonus
   */
  issueSpendMilestoneBonus(customer: Customer, totalSpent: number): Bonus {
    const bonus = db.insertOrUpdateBonus({
      customerId: customer.id,
      type: 'SPEND_MILESTONE_BONUS',
      titleUz: '🌟 Sadoqatli mijoz bonusi (25 000 so‘m)',
      titleRu: '🌟 Бонус лояльного покупателя (25 000 сум)',
      descriptionUz: `Jami xaridlaringiz ${Math.round(totalSpent / 1000)} ming so‘mdan oshgani uchun maxsus 25 000 so‘m bonus!`,
      descriptionRu: `Специальный бонус 25 000 сум за преодоление рубежа покупок!`,
      discountType: 'FIXED_AMOUNT',
      amount: 25000,
      minOrderAmount: 120000,
      status: 'ACTIVE',
      usageLimit: 1,
      usedCount: 0,
      expiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString(),
      reason: '500 000 so‘mlik xarid chegarasiga erishildi',
    });

    const milestoneTx = db.addBonusTransaction({
      customerId: customer.id,
      bonusId: bonus.id,
      type: 'ISSUED',
      amount: 25000,
      currency: 'UZS',
      descriptionUz: 'Sadoqatli mijoz bonusi taqdim etildi (+25 000 UZS)',
      descriptionRu: 'Начислен бонус лояльности (+25 000 UZS)',
    });

    appNotificationService.sendSpecialBonusNotification(
      customer.id,
      '🌟 Sizga 25 000 so‘m Sadoqat bonusi berildi!',
      '🌟 Вам начислен бонус лояльности 25 000 сум!',
      'Bizni tanlaganingiz uchun rahmat! 25 000 so‘m bonus hisobingizga yuklandi.',
      'Спасибо за ваше доверие! Бонус 25 000 сум зачислен на ваш баланс.',
      {
        eventType: 'SPEND_MILESTONE_BONUS',
        bonusId: bonus.id,
        bonusTransactionId: milestoneTx.id,
        amount: 25000,
        idempotencyKey: `spend_milestone_bonus:${customer.id}`,
      }
    );

    return bonus;
  },

  /**
   * Issue Manual Bonus by Admin
   */
  issueManualBonus(params: {
    customerId: string;
    amount: number;
    minOrderAmount?: number;
    titleUz: string;
    titleRu?: string;
    reason: string;
    expiresInDays?: number;
    adminId?: string;
    adminName?: string;
  }): Bonus {
    const expiresAt = new Date(
      Date.now() + (params.expiresInDays || 14) * 24 * 3600 * 1000
    ).toISOString();

    const bonus = db.insertOrUpdateBonus({
      customerId: params.customerId,
      type: 'MANUAL_BONUS',
      titleUz: params.titleUz,
      titleRu: params.titleRu || params.titleUz,
      descriptionUz: params.reason,
      descriptionRu: params.reason,
      discountType: 'FIXED_AMOUNT',
      amount: params.amount,
      minOrderAmount: params.minOrderAmount || 0,
      status: 'ACTIVE',
      usageLimit: 1,
      usedCount: 0,
      expiresAt,
      reason: params.reason,
      issuedByAdminId: params.adminId,
      issuedByAdminName: params.adminName,
    });

    const manualTx = db.addBonusTransaction({
      customerId: params.customerId,
      bonusId: bonus.id,
      type: 'ISSUED',
      amount: params.amount,
      currency: 'UZS',
      descriptionUz: `Administrator tomonidan bonus taqdim etildi (+${params.amount.toLocaleString()} UZS)`,
      descriptionRu: `Бонус начислен администратором (+${params.amount.toLocaleString()} UZS)`,
    });

    appNotificationService.sendSpecialBonusNotification(
      params.customerId,
      `🎁 Sizga ${params.amount.toLocaleString()} so‘m maxsus bonus berildi!`,
      `🎁 Вам начислен персональный бонус ${params.amount.toLocaleString()} сум!`,
      params.reason,
      params.reason,
      {
        eventType: 'MANUAL_BONUS',
        bonusId: bonus.id,
        bonusTransactionId: manualTx.id,
        amount: params.amount,
        idempotencyKey: `manual_bonus:${bonus.id}`,
      }
    );

    return bonus;
  },

  /**
   * Create and launch a Bonus Campaign for a targeted customer audience
   */
  createAndLaunchCampaign(campData: {
    nameUz: string;
    nameRu: string;
    type: BonusType;
    amount: number;
    minOrderAmount: number;
    audience: BonusAudience;
    expiresInDays: number;
    sendTelegram?: boolean;
    sendInApp?: boolean;
  }): { campaign: BonusCampaign; issuedCount: number } {
    const startsAt = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + (campData.expiresInDays || 14) * 24 * 3600 * 1000
    ).toISOString();

    const allCustomers = db.getCustomers();
    const allOrders = db.getOrders();

    // Filter target customers by audience
    const targetCustomers = allCustomers.filter((c) => {
      const custOrders = allOrders.filter((o) => o.customer_id === c.id);
      if (campData.audience === 'ALL_ACTIVE') return true;
      if (campData.audience === 'NEW_CUSTOMERS') return custOrders.length === 0;
      if (campData.audience === 'REPEAT_CUSTOMERS') return custOrders.length >= 2;
      if (campData.audience === 'VIP_CUSTOMERS') {
        const totalSpent = custOrders.reduce((sum, o) => sum + (o.total || 0), 0);
        return totalSpent >= 400000;
      }
      if (campData.audience === 'INACTIVE_CUSTOMERS') {
        if (custOrders.length === 0) return false;
        const lastOrder = custOrders.sort(
          (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        )[0];
        const daysSinceLast = (Date.now() - new Date(lastOrder.created_at || 0).getTime()) / (1000 * 3600 * 24);
        return daysSinceLast >= 14;
      }
      return true;
    });

    const campaign = db.insertOrUpdateBonusCampaign({
      nameUz: campData.nameUz,
      nameRu: campData.nameRu,
      type: campData.type,
      discountType: 'FIXED_AMOUNT',
      amount: campData.amount,
      minOrderAmount: campData.minOrderAmount,
      startsAt,
      expiresAt,
      audience: campData.audience,
      usageLimit: 1,
      isActive: true,
      sendTelegram: campData.sendTelegram !== false,
      sendInApp: campData.sendInApp !== false,
      totalIssued: targetCustomers.length,
      totalRedeemed: 0,
    });

    targetCustomers.forEach((cust) => {
      const bonus = db.insertOrUpdateBonus({
        customerId: cust.id,
        campaignId: campaign.id,
        type: campData.type,
        titleUz: campData.nameUz,
        titleRu: campData.nameRu,
        descriptionUz: `Aksiya doirasida taqdim etilgan ${campData.amount.toLocaleString()} so‘mlik bonus. Minimal buyurtma: ${campData.minOrderAmount.toLocaleString()} so‘m.`,
        descriptionRu: `Бонус ${campData.amount.toLocaleString()} сум по акции. Минимальный заказ: ${campData.minOrderAmount.toLocaleString()} сум.`,
        discountType: 'FIXED_AMOUNT',
        amount: campData.amount,
        minOrderAmount: campData.minOrderAmount,
        status: 'ACTIVE',
        usageLimit: 1,
        usedCount: 0,
        expiresAt,
        reason: `Kampaniya: ${campData.nameUz}`,
      });

      const campTx = db.addBonusTransaction({
        customerId: cust.id,
        bonusId: bonus.id,
        type: 'ISSUED',
        amount: campData.amount,
        currency: 'UZS',
        descriptionUz: `"${campData.nameUz}" kampaniyasi bonusi (+${campData.amount.toLocaleString()} UZS)`,
        descriptionRu: `Бонус кампании "${campData.nameRu}" (+${campData.amount.toLocaleString()} UZS)`,
      });

      if (campData.sendInApp !== false) {
        appNotificationService.sendSpecialBonusNotification(
          cust.id,
          `🎁 ${campData.nameUz}: +${campData.amount.toLocaleString()} so‘m!`,
          `🎁 ${campData.nameRu}: +${campData.amount.toLocaleString()} сум!`,
          `Sizga maxsus aksiya doirasida ${campData.amount.toLocaleString()} so‘m bonus berildi. 14 kun ichida foydalaning!`,
          `Вам начислен бонус ${campData.amount.toLocaleString()} сум по специальной акции. Используйте в течение 14 дней!`,
          {
            eventType: 'CAMPAIGN_BONUS',
            campaignId: campaign.id,
            bonusId: bonus.id,
            bonusTransactionId: campTx.id,
            amount: campData.amount,
            idempotencyKey: `campaign_bonus:${campaign.id}:${cust.id}`,
          }
        );
      }
    });

    return {
      campaign,
      issuedCount: targetCustomers.length,
    };
  },

  /**
   * Background expiration runner (marks overdue ACTIVE bonuses as EXPIRED)
   */
  expireOldBonuses(): void {
    const all = db.getBonuses();
    const now = new Date();
    let updated = false;

    all.forEach((b) => {
      if (b.status === 'ACTIVE' && new Date(b.expiresAt) <= now) {
        db.insertOrUpdateBonus({
          ...b,
          status: 'EXPIRED',
        });
        db.addBonusTransaction({
          customerId: b.customerId,
          bonusId: b.id,
          type: 'EXPIRED',
          amount: b.amount,
          currency: 'UZS',
          descriptionUz: `${b.titleUz} muddati tugadi`,
          descriptionRu: `Истек срок действия бонуса ${b.titleRu}`,
        });
        updated = true;
      }
    });
  },

  /**
   * Aggregate stats for Super Admin dashboard
   */
  getAdminBonusAnalytics(): BonusAnalytics {
    this.expireOldBonuses();
    const all = db.getBonuses();

    let totalIssuedCount = 0;
    let totalRedeemedCount = 0;
    let totalExpiredCount = 0;
    let totalCancelledCount = 0;
    let totalIssuedAmount = 0;
    let totalRedeemedAmount = 0;

    all.forEach((b) => {
      totalIssuedCount++;
      totalIssuedAmount += b.amount;

      if (b.status === 'USED') {
        totalRedeemedCount++;
        totalRedeemedAmount += b.amount;
      } else if (b.status === 'EXPIRED') {
        totalExpiredCount++;
      } else if (b.status === 'CANCELLED') {
        totalCancelledCount++;
      }
    });

    const redemptionRatePercent =
      totalIssuedCount > 0 ? Math.round((totalRedeemedCount / totalIssuedCount) * 100) : 0;

    return {
      totalIssuedCount,
      totalRedeemedCount,
      totalExpiredCount,
      totalCancelledCount,
      totalIssuedAmount,
      totalRedeemedAmount,
      redemptionRatePercent,
    };
  },
};
