/**
 * SAHAR.UZ Central Timezone & Business Date Engine
 * 
 * Business Timezone: Asia/Tashkent (+05:00, UTC+5)
 * Standard: UTC timestamp stored on server, Asia/Tashkent used for all business logic,
 * shift boundaries, daily statistics, and hourly aggregation.
 */

export const TASHKENT_TIMEZONE = 'Asia/Tashkent';
export const TASHKENT_OFFSET_HOURS = 5;
export const TASHKENT_OFFSET_MS = TASHKENT_OFFSET_HOURS * 60 * 60 * 1000;

/**
 * Returns current timestamp as an ISO string (UTC)
 */
export function getUtcIsoString(date?: Date | string | number): string {
  if (!date) return new Date().toISOString();
  if (typeof date === 'string') {
    const d = new Date(date);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  if (typeof date === 'number') {
    return new Date(date).toISOString();
  }
  return date.toISOString();
}

/**
 * Returns YYYY-MM-DD strictly in Asia/Tashkent (+05:00)
 */
export function getTashkentDateString(input?: Date | string | number | null): string {
  if (input === undefined || input === null || input === '') {
    input = new Date();
  }
  const d = typeof input === 'string' || typeof input === 'number' ? new Date(input) : input;
  if (isNaN(d.getTime())) {
    return getTashkentDateString(new Date());
  }

  try {
    // en-CA produces YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: TASHKENT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch (err) {
    // Fallback: mathematical offset shift
    const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
    return shifted.toISOString().slice(0, 10);
  }
}

/**
 * Returns HH:mm:ss in Asia/Tashkent
 */
export function getTashkentTimeString(input?: Date | string | number | null): string {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return '00:00:00';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: TASHKENT_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
    return shifted.toISOString().slice(11, 19);
  }
}

/**
 * Returns the hour (0..23) of a given timestamp in Asia/Tashkent
 */
export function getTashkentHour(input?: Date | string | number | null): number {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return 0;
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: TASHKENT_TIMEZONE,
      hour: 'numeric',
      hour12: false,
    }).format(d);
    const parsed = parseInt(hourStr, 10);
    return isNaN(parsed) ? 0 : parsed === 24 ? 0 : parsed;
  } catch {
    const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
    return shifted.getUTCHours();
  }
}

/**
 * Returns day index in Asia/Tashkent: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
 */
export function getTashkentWeekdayIndex(input?: Date | string | number | null): number {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return 0;
  const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
  return shifted.getUTCDay();
}

export interface TashkentDayBounds {
  dateStr: string; // YYYY-MM-DD
  startUtc: Date; // Start of day 00:00:00 in Tashkent (UTC representation)
  endUtc: Date; // End of day 23:59:59.999 in Tashkent (UTC representation)
  nextDayUtc: Date; // Next day 00:00:00 in Tashkent (for exclusive upper bound comparisons)
}

/**
 * Computes strict start-of-day and end-of-day bounds for any Tashkent date (YYYY-MM-DD).
 * For example: for '2026-09-14', startUtc is '2026-09-13T19:00:00.000Z' and nextDayUtc is '2026-09-14T19:00:00.000Z'.
 */
export function getTashkentDayBounds(targetDateStr?: string): TashkentDayBounds {
  const dateStr = targetDateStr && /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)
    ? targetDateStr
    : getTashkentDateString();

  // 00:00:00 in Tashkent (+05:00)
  const startUtc = new Date(`${dateStr}T00:00:00+05:00`);

  const [y, m, d] = dateStr.split('-').map(Number);
  // Compute next day calendar date
  const nextCal = new Date(Date.UTC(y, m - 1, d + 1));
  const nextDateStr = nextCal.toISOString().slice(0, 10);
  const nextDayUtc = new Date(`${nextDateStr}T00:00:00+05:00`);
  const endUtc = new Date(nextDayUtc.getTime() - 1);

  return {
    dateStr,
    startUtc,
    endUtc,
    nextDayUtc,
  };
}

/**
 * Checks if a timestamp falls inside a given Tashkent business date
 */
export function isTimestampInTashkentDate(
  timestamp: Date | string | number | undefined | null,
  targetDateStr: string
): boolean {
  if (!timestamp) return false;
  return getTashkentDateString(timestamp) === targetDateStr;
}

/**
 * Checks if a timestamp falls within [startUtc, endUtc]
 */
export function isTimestampInBounds(
  timestamp: Date | string | number | undefined | null,
  startUtc: Date,
  endUtc: Date
): boolean {
  if (!timestamp) return false;
  const t = typeof timestamp === 'number' ? timestamp : new Date(timestamp).getTime();
  if (isNaN(t)) return false;
  return t >= startUtc.getTime() && t <= endUtc.getTime();
}

export interface TashkentPeriodBounds {
  currentFrom: Date;
  currentTo: Date;
  previousFrom: Date;
  previousTo: Date;
  label: string;
  previousLabel: string;
  dateStr: string;
}

/**
 * Provides mathematically accurate period windows anchored to Asia/Tashkent (+05:00)
 */
export function getTashkentPeriodBounds(
  period: string,
  customFromStr?: string,
  customToStr?: string
): TashkentPeriodBounds {
  const todayStr = getTashkentDateString();
  const todayBounds = getTashkentDayBounds(todayStr);

  const [y, m, d] = todayStr.split('-').map(Number);

  const shiftDays = (baseDateStr: string, daysOffset: number): string => {
    const [by, bm, bd] = baseDateStr.split('-').map(Number);
    const shifted = new Date(Date.UTC(by, bm - 1, bd + daysOffset));
    return shifted.toISOString().slice(0, 10);
  };

  const yesterdayStr = shiftDays(todayStr, -1);
  const yesterdayBounds = getTashkentDayBounds(yesterdayStr);

  switch (period) {
    case 'today':
      return {
        currentFrom: todayBounds.startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: yesterdayBounds.startUtc,
        previousTo: yesterdayBounds.endUtc,
        label: 'Bugun',
        previousLabel: 'kechagiga nisbatan',
        dateStr: todayStr,
      };

    case 'yesterday': {
      const dayBeforeYesterdayStr = shiftDays(todayStr, -2);
      const dbyBounds = getTashkentDayBounds(dayBeforeYesterdayStr);
      return {
        currentFrom: yesterdayBounds.startUtc,
        currentTo: yesterdayBounds.endUtc,
        previousFrom: dbyBounds.startUtc,
        previousTo: dbyBounds.endUtc,
        label: 'Kecha',
        previousLabel: 'oldingi kunga nisbatan',
        dateStr: yesterdayStr,
      };
    }

    case '7d':
    case 'last_7_days': {
      const sevenDaysAgoStr = shiftDays(todayStr, -6);
      const startCurrent = getTashkentDayBounds(sevenDaysAgoStr).startUtc;
      const endCurrent = todayBounds.endUtc;

      const fourteenDaysAgoStr = shiftDays(todayStr, -13);
      const eightDaysAgoStr = shiftDays(todayStr, -7);
      const startPrev = getTashkentDayBounds(fourteenDaysAgoStr).startUtc;
      const endPrev = getTashkentDayBounds(eightDaysAgoStr).endUtc;

      return {
        currentFrom: startCurrent,
        currentTo: endCurrent,
        previousFrom: startPrev,
        previousTo: endPrev,
        label: 'Oxirgi 7 kun',
        previousLabel: 'oldingi 7 kunga nisbatan',
        dateStr: todayStr,
      };
    }

    case '10d':
    case 'last_10_days': {
      const tenDaysAgoStr = shiftDays(todayStr, -9);
      const startCurrent = getTashkentDayBounds(tenDaysAgoStr).startUtc;
      const endCurrent = todayBounds.endUtc;

      const twentyDaysAgoStr = shiftDays(todayStr, -19);
      const elevenDaysAgoStr = shiftDays(todayStr, -10);
      const startPrev = getTashkentDayBounds(twentyDaysAgoStr).startUtc;
      const endPrev = getTashkentDayBounds(elevenDaysAgoStr).endUtc;

      return {
        currentFrom: startCurrent,
        currentTo: endCurrent,
        previousFrom: startPrev,
        previousTo: endPrev,
        label: '10 kun',
        previousLabel: 'oldingi 10 kunga nisbatan',
        dateStr: todayStr,
      };
    }

    case 'this_week': {
      // Find Monday in Tashkent
      const nowTashkent = new Date(Date.now() + TASHKENT_OFFSET_MS);
      const dayOfWeek = nowTashkent.getUTCDay(); // 0 = Sun, 1 = Mon...
      const daysFromMon = (dayOfWeek + 6) % 7;
      const mondayStr = shiftDays(todayStr, -daysFromMon);
      const prevMondayStr = shiftDays(mondayStr, -7);
      const prevSundayStr = shiftDays(mondayStr, -1);

      return {
        currentFrom: getTashkentDayBounds(mondayStr).startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: getTashkentDayBounds(prevMondayStr).startUtc,
        previousTo: getTashkentDayBounds(prevSundayStr).endUtc,
        label: 'Shu hafta',
        previousLabel: 'o‘tgan haftaga nisbatan',
        dateStr: todayStr,
      };
    }

    case 'this_month': {
      const firstDayMonthStr = `${y}-${String(m).padStart(2, '0')}-01`;
      const prevMonth = m === 1 ? 12 : m - 1;
      const prevYear = m === 1 ? y - 1 : y;
      const firstDayPrevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
      const lastDayPrevMonthCal = new Date(Date.UTC(y, m - 1, 0));
      const lastDayPrevMonthStr = lastDayPrevMonthCal.toISOString().slice(0, 10);

      return {
        currentFrom: getTashkentDayBounds(firstDayMonthStr).startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: getTashkentDayBounds(firstDayPrevMonthStr).startUtc,
        previousTo: getTashkentDayBounds(lastDayPrevMonthStr).endUtc,
        label: 'Shu oy',
        previousLabel: 'o‘tgan oyga nisbatan',
        dateStr: todayStr,
      };
    }

    case 'last_month': {
      const prevMonth = m === 1 ? 12 : m - 1;
      const prevYear = m === 1 ? y - 1 : y;
      const firstDayPrevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
      const lastDayPrevMonthCal = new Date(Date.UTC(y, m - 1, 0));
      const lastDayPrevMonthStr = lastDayPrevMonthCal.toISOString().slice(0, 10);

      const twoMonthsAgo = prevMonth === 1 ? 12 : prevMonth - 1;
      const twoMonthsAgoYear = prevMonth === 1 ? prevYear - 1 : prevYear;
      const firstDayTwoMonthsAgoStr = `${twoMonthsAgoYear}-${String(twoMonthsAgo).padStart(2, '0')}-01`;
      const lastDayTwoMonthsAgoCal = new Date(Date.UTC(prevYear, prevMonth - 1, 0));
      const lastDayTwoMonthsAgoStr = lastDayTwoMonthsAgoCal.toISOString().slice(0, 10);

      return {
        currentFrom: getTashkentDayBounds(firstDayPrevMonthStr).startUtc,
        currentTo: getTashkentDayBounds(lastDayPrevMonthStr).endUtc,
        previousFrom: getTashkentDayBounds(firstDayTwoMonthsAgoStr).startUtc,
        previousTo: getTashkentDayBounds(lastDayTwoMonthsAgoStr).endUtc,
        label: 'O‘tgan oy',
        previousLabel: 'oldingi oyga nisbatan',
        dateStr: firstDayPrevMonthStr,
      };
    }

    case '30d':
    case 'last_30_days': {
      const thirtyDaysAgoStr = shiftDays(todayStr, -29);
      const sixtyDaysAgoStr = shiftDays(todayStr, -59);
      const thirtyOneDaysAgoStr = shiftDays(todayStr, -30);

      return {
        currentFrom: getTashkentDayBounds(thirtyDaysAgoStr).startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: getTashkentDayBounds(sixtyDaysAgoStr).startUtc,
        previousTo: getTashkentDayBounds(thirtyOneDaysAgoStr).endUtc,
        label: '30 kun',
        previousLabel: 'o‘tgan 30 kunga nisbatan',
        dateStr: todayStr,
      };
    }

    case '3m':
    case '90d': {
      const ninetyDaysAgoStr = shiftDays(todayStr, -89);
      const startCurrent = getTashkentDayBounds(ninetyDaysAgoStr).startUtc;
      const endCurrent = todayBounds.endUtc;

      const oneEightyDaysAgoStr = shiftDays(todayStr, -179);
      const ninetyOneDaysAgoStr = shiftDays(todayStr, -90);
      const startPrev = getTashkentDayBounds(oneEightyDaysAgoStr).startUtc;
      const endPrev = getTashkentDayBounds(ninetyOneDaysAgoStr).endUtc;

      return {
        currentFrom: startCurrent,
        currentTo: endCurrent,
        previousFrom: startPrev,
        previousTo: endPrev,
        label: '3 oy',
        previousLabel: 'oldingi 3 oyga nisbatan',
        dateStr: todayStr,
      };
    }

    case '6m':
    case '180d': {
      const sixMonthsAgoStr = shiftDays(todayStr, -179);
      const startCurrent = getTashkentDayBounds(sixMonthsAgoStr).startUtc;
      const endCurrent = todayBounds.endUtc;

      const yearAgoStr = shiftDays(todayStr, -359);
      const startPrev = getTashkentDayBounds(yearAgoStr).startUtc;
      const endPrev = getTashkentDayBounds(shiftDays(todayStr, -180)).endUtc;

      return {
        currentFrom: startCurrent,
        currentTo: endCurrent,
        previousFrom: startPrev,
        previousTo: endPrev,
        label: '6 oy',
        previousLabel: 'oldingi 6 oyga nisbatan',
        dateStr: todayStr,
      };
    }

    case 'this_year':
    case '1y': {
      const firstDayYearStr = `${y}-01-01`;
      const firstDayPrevYearStr = `${y - 1}-01-01`;
      const lastDayPrevYearStr = `${y - 1}-12-31`;

      return {
        currentFrom: getTashkentDayBounds(firstDayYearStr).startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: getTashkentDayBounds(firstDayPrevYearStr).startUtc,
        previousTo: getTashkentDayBounds(lastDayPrevYearStr).endUtc,
        label: 'Shu yil',
        previousLabel: 'o‘tgan yilga nisbatan',
        dateStr: todayStr,
      };
    }

    case 'custom':
    default: {
      if (customFromStr && customToStr) {
        const fromBounds = getTashkentDayBounds(customFromStr);
        const toBounds = getTashkentDayBounds(customToStr);
        const durationMs = toBounds.endUtc.getTime() - fromBounds.startUtc.getTime();
        const prevEnd = new Date(fromBounds.startUtc.getTime() - 1);
        const prevStart = new Date(prevEnd.getTime() - durationMs);
        return {
          currentFrom: fromBounds.startUtc,
          currentTo: toBounds.endUtc,
          previousFrom: prevStart,
          previousTo: prevEnd,
          label: `${customFromStr} — ${customToStr}`,
          previousLabel: 'o‘tgan davrga nisbatan',
          dateStr: todayStr,
        };
      }
      return {
        currentFrom: todayBounds.startUtc,
        currentTo: todayBounds.endUtc,
        previousFrom: yesterdayBounds.startUtc,
        previousTo: yesterdayBounds.endUtc,
        label: 'Bugun',
        previousLabel: 'kechagiga nisbatan',
        dateStr: todayStr,
      };
    }
  }
}

/**
 * Formats a timestamp into human-readable Uzbek localized date/time
 * e.g. "14/09/2026, 16:45"
 */
export function formatTashkentDateTime(
  input?: Date | string | number | null,
  options?: { showSeconds?: boolean; dateOnly?: boolean; timeOnly?: boolean }
): string {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return '—';

  try {
    if (options?.dateOnly) {
      return new Intl.DateTimeFormat('uz-UZ', {
        timeZone: TASHKENT_TIMEZONE,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(d);
    }
    if (options?.timeOnly) {
      return new Intl.DateTimeFormat('uz-UZ', {
        timeZone: TASHKENT_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        second: options?.showSeconds ? '2-digit' : undefined,
        hour12: false,
      }).format(d);
    }

    return new Intl.DateTimeFormat('uz-UZ', {
      timeZone: TASHKENT_TIMEZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: options?.showSeconds ? '2-digit' : undefined,
      hour12: false,
    }).format(d);
  } catch {
    const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
    return shifted.toISOString().replace('T', ' ').slice(0, 16);
  }
}
