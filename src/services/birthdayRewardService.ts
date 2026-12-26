import { Customer, SystemSettingsRecord, BirthdayRewardStatus } from '../types';

/**
 * Get current date in Asia/Tashkent timezone (UTC+5)
 */
export function getTashkentNow(customDate?: Date): {
  year: number;
  month: number;
  day: number;
  dateStr: string;
} {
  const d = customDate || new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const formatted = formatter.format(d); // "YYYY-MM-DD"
  const [yearStr, monthStr, dayStr] = formatted.split('-');
  return {
    year: parseInt(yearStr, 10),
    month: parseInt(monthStr, 10),
    day: parseInt(dayStr, 10),
    dateStr: formatted,
  };
}

/**
 * Format date for display: "15-sentabr" or "15 сентября"
 */
export function formatBirthdayDisplay(birthDateStr: string, lang: 'uz' | 'ru' = 'uz'): string {
  if (!birthDateStr) return '';
  const parts = birthDateStr.split('-');
  if (parts.length < 3) return birthDateStr;
  const day = parseInt(parts[2], 10);
  const month = parseInt(parts[1], 10);

  const monthsUz = [
    'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
    'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
  ];
  const monthsRu = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];

  if (lang === 'ru') {
    return `${day} ${monthsRu[month - 1] || ''}`;
  }
  return `${day}-${monthsUz[month - 1] || ''}`;
}

/**
 * Strict Asia/Tashkent-based calculation of birthday reward eligibility
 */
export function calculateBirthdayStatus(
  customer: Customer | null | undefined,
  settings?: SystemSettingsRecord,
  simulatedTashkentDate?: Date
): BirthdayRewardStatus {
  const tashkentNow = getTashkentNow(simulatedTashkentDate);
  const bonusEnabled = settings?.birthday_bonus_enabled ?? true;
  const bonusAmount = settings?.birthday_bonus_amount ?? 20000;
  const bonusType = settings?.birthday_bonus_type ?? 'FIXED_AMOUNT';
  const windowDaysBefore = settings?.birthday_days_before_to_show ?? 7;
  const validityDays = settings?.birthday_bonus_validity_days ?? 7;

  // RULE 1: Customer must have a VERIFIED birth date
  // Do not trust unverified manual input. Only verified birth dates are accepted.
  const isVerified = Boolean(
    customer &&
    customer.birthDateVerified &&
    (customer.verified_birth_date || customer.birthDate)
  );

  const rawBirthDate = customer?.verified_birth_date || (customer?.birthDateVerified ? customer?.birthDate : undefined);

  if (!customer || !isVerified || !rawBirthDate) {
    return {
      eligible: false,
      daysUntilBirthday: -1,
      birthdayToday: false,
      rewardAvailable: false,
      rewardClaimed: false,
      bonusAmount,
      bonusType,
      targetYear: tashkentNow.year,
      verified: false,
      windowDaysBefore,
      validityDays,
    };
  }

  // Parse YYYY-MM-DD
  const dateMatch = rawBirthDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) {
    return {
      eligible: false,
      daysUntilBirthday: -1,
      birthdayToday: false,
      rewardAvailable: false,
      rewardClaimed: false,
      bonusAmount,
      bonusType,
      targetYear: tashkentNow.year,
      verified: false,
      windowDaysBefore,
      validityDays,
    };
  }

  const bMonth = parseInt(dateMatch[2], 10);
  const bDay = parseInt(dateMatch[3], 10);

  const currentYear = tashkentNow.year;
  const currentMonth = tashkentNow.month;
  const currentDay = tashkentNow.day;

  // Compare using UTC day difference to avoid DST / timezone offset shifts
  const todayUTC = Date.UTC(currentYear, currentMonth - 1, currentDay);
  const bdayThisYearUTC = Date.UTC(currentYear, bMonth - 1, bDay);
  const diffDaysThisYear = Math.round((bdayThisYearUTC - todayUTC) / 86400000);

  let targetYear = currentYear;
  let daysUntilBirthday = 0;
  let birthdayToday = false;
  let withinWindow = false;

  if (diffDaysThisYear === 0) {
    // Birthday is TODAY in Tashkent!
    birthdayToday = true;
    daysUntilBirthday = 0;
    targetYear = currentYear;
    withinWindow = true;
  } else if (diffDaysThisYear > 0) {
    // Birthday is upcoming later this calendar year
    birthdayToday = false;
    daysUntilBirthday = diffDaysThisYear;
    targetYear = currentYear;
    withinWindow = diffDaysThisYear <= windowDaysBefore;
  } else {
    // diffDaysThisYear < 0: Birthday for this year has passed
    const daysPassed = -diffDaysThisYear;

    // Check next year's birthday
    const bdayNextYearUTC = Date.UTC(currentYear + 1, bMonth - 1, bDay);
    const diffDaysNextYear = Math.round((bdayNextYearUTC - todayUTC) / 86400000);

    if (daysPassed <= validityDays) {
      // Still within the birthday celebration / validity window for this year
      targetYear = currentYear;
      birthdayToday = false;
      daysUntilBirthday = 0;
      withinWindow = true;
    } else {
      // Past the validity period, targeting the NEXT birthday in the upcoming year
      targetYear = currentYear + 1;
      birthdayToday = false;
      daysUntilBirthday = diffDaysNextYear;
      // Is it within window for next year's birthday? (e.g. late December for early January)
      withinWindow = diffDaysNextYear <= windowDaysBefore;
    }
  }

  // RULE 4 & 6: Has the user already claimed the reward for this target year?
  const alreadyClaimed = Boolean(
    customer.birthday_reward_year === targetYear &&
    customer.birthday_reward_status === 'claimed'
  );

  const rewardAvailable = bonusEnabled && withinWindow && !alreadyClaimed;
  // If claimed, eligible is true only while still within the birthday celebration window so user sees confirmation
  const eligible = bonusEnabled && withinWindow;

  const displayDateUz = formatBirthdayDisplay(rawBirthDate, 'uz');
  const displayDateRu = formatBirthdayDisplay(rawBirthDate, 'ru');

  let messageUz = '';
  let messageRu = '';

  if (birthdayToday) {
    messageUz = `🎉 Tug‘ilgan kuningiz muborak! Sahar.uz sizni maxsus bonus bilan tabriklaydi 🎁`;
    messageRu = `🎉 С днем рождения! Sahar.uz дарит вам специальный праздничный бонус 🎁`;
  } else if (daysUntilBirthday > 0) {
    messageUz = `🎂 Tug‘ilgan kuningiz yaqinlashmoqda (${daysUntilBirthday} kundan so‘ng)! Sahar.uz siz uchun maxsus bonus tayyorladi 🎁`;
    messageRu = `🎂 Ваш день рождения приближается (через ${daysUntilBirthday} дн.)! Sahar.uz приготовил для вас бонус 🎁`;
  } else {
    messageUz = `🎁 Tug‘ilgan kuningiz munosabati bilan berilgan sovg‘a!`;
    messageRu = `🎁 Праздничный бонус в честь вашего дня рождения!`;
  }

  return {
    eligible,
    daysUntilBirthday,
    birthdayToday,
    rewardAvailable,
    rewardClaimed: alreadyClaimed,
    bonusAmount,
    bonusType,
    targetYear,
    birthDate: rawBirthDate,
    verified: true,
    windowDaysBefore,
    validityDays,
    messageUz,
    messageRu,
  };
}
