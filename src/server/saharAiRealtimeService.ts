import { saharAiWebResearchService } from './saharAiWebResearchService';
import type { AiResearchRecord, UserAuthContext } from './saharAiTypes';

export interface RealtimeHttpResult {
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}

export type RealtimeHttpFetcher = (url: string) => Promise<RealtimeHttpResult>;

let customHttpFetcher: RealtimeHttpFetcher | null = null;

export function setRealtimeHttpFetcherForTesting(fetcher: RealtimeHttpFetcher | null): void {
  customHttpFetcher = fetcher;
}

async function fetchJsonSafe(url: string): Promise<any> {
  if (customHttpFetcher) {
    const res = await customHttpFetcher(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.json();
  }
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'SAHAR.UZ-UniversalAI/3.0' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];

const UZ_WEEKDAYS: Record<string, string> = {
  Monday: 'Dushanba',
  Tuesday: 'Seshanba',
  Wednesday: 'Chorshanba',
  Thursday: 'Payshanba',
  Friday: 'Juma',
  Saturday: 'Shanba',
  Sunday: 'Yakshanba',
};

const UZ_PUBLIC_HOLIDAYS: Array<{ month: number; day: number; name: string }> = [
  { month: 1, day: 1, name: 'Yangi yil bayrami' },
  { month: 1, day: 14, name: 'Vatan himoyachilari kuni' },
  { month: 3, day: 8, name: 'Xalqaro xotin-qizlar kuni' },
  { month: 3, day: 21, name: 'Navro‘z umumxalq bayrami' },
  { month: 5, day: 9, name: 'Xotira va qadrlash kuni' },
  { month: 9, day: 1, name: 'O‘zbekiston Respublikasi Mustaqillik kuni' },
  { month: 10, day: 1, name: 'O‘qituvchi va murabbiylar kuni' },
  { month: 12, day: 8, name: 'O‘zbekiston Respublikasi Konstitutsiyasi kuni' },
];

const CITY_TIMEZONES: Array<{ pattern: RegExp; city: string; tz: string }> = [
  { pattern: /(toshkent|tashkent|chirchiq|samarqand|buxoro|andijon|farg.?ona|namangan|o.?zbekiston|uzbekistan)/i, city: 'Toshkent (O‘zbekiston)', tz: 'Asia/Tashkent' },
  { pattern: /(london|uk|britaniya)/i, city: 'London', tz: 'Europe/London' },
  { pattern: /(moskva|moscow|rossiya)/i, city: 'Moskva', tz: 'Europe/Moscow' },
  { pattern: /(nyu.?york|new.?york|washington|aqsh|usa)/i, city: 'Nyu-York', tz: 'America/New_York' },
  { pattern: /(dubay|dubai|baa|uae)/i, city: 'Dubay', tz: 'Asia/Dubai' },
  { pattern: /(tokio|tokyo|yaponiya)/i, city: 'Tokio', tz: 'Asia/Tokyo' },
  { pattern: /(seul|seoul|koreya)/i, city: 'Seul', tz: 'Asia/Seoul' },
  { pattern: /(istanbul|turkiya|anqara)/i, city: 'Istanbul', tz: 'Europe/Istanbul' },
];

function formatInTimezone(now: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: string;
  minute: string;
  second: string;
  weekdayUz: string;
  dateUz: string;
  timeStr: string;
  tzOffsetLabel: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'long',
    hour12: false,
    timeZoneName: 'shortOffset',
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  const second = get('second');
  const weekdayEn = get('weekday');
  const weekdayUz = UZ_WEEKDAYS[weekdayEn] || weekdayEn;
  const tzOffsetLabel = get('timeZoneName') || timeZone;
  const dateUz = `${year}-yil ${day}-${UZ_MONTHS[Math.max(0, month - 1)] || month}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekdayUz,
    dateUz,
    timeStr: `${hour}:${minute}:${second}`,
    tzOffsetLabel,
  };
}

export function getRealtimeDateTime(query: string): {
  reply: string;
  cityLabel: string;
  timeZone: string;
  isoDate: string;
  timeStr: string;
  retrievedAt: string;
} {
  const now = new Date();
  const matched = CITY_TIMEZONES.find((c) => c.pattern.test(query));
  const cityLabel = matched ? matched.city : 'Toshkent (O‘zbekiston)';
  const timeZone = matched ? matched.tz : 'Asia/Tashkent';

  const info = formatInTimezone(now, timeZone);
  const utcInfo = formatInTimezone(now, 'UTC');

  // Check nearest upcoming fixed Uzbekistan holiday
  const todayMD = info.month * 100 + info.day;
  const todayHoliday = UZ_PUBLIC_HOLIDAYS.find((h) => h.month === info.month && h.day === info.day);
  const upcomingHoliday =
    UZ_PUBLIC_HOLIDAYS.find((h) => h.month * 100 + h.day > todayMD) || UZ_PUBLIC_HOLIDAYS[0];

  const holidayLine = todayHoliday
    ? `🎉 **Bugungi bayram:** ${todayHoliday.name}`
    : `📅 **Yaqin rasmiy sana:** ${upcomingHoliday.day}-${UZ_MONTHS[upcomingHoliday.month - 1]} — ${upcomingHoliday.name}`;

  const isoDate = `${info.year}-${String(info.month).padStart(2, '0')}-${String(info.day).padStart(2, '0')}`;

  const reply =
    `🕒 **Aniq Sana va Mahalliy Vaqt (${cityLabel}):**\n\n` +
    `• **Sana:** **${info.dateUz}** (${isoDate}), **${info.weekdayUz}**\n` +
    `• **Mahalliy vaqt:** **${info.timeStr}** (\`${timeZone}\`, ${info.tzOffsetLabel})\n` +
    `• **UTC vaqt:** ${utcInfo.timeStr} UTC\n` +
    `• ${holidayLine}\n\n` +
    `*(Ma’lumot tizimning real vaqt soati va IANA vaqt mintaqasi xizmati orqali olindi.)*`;

  return {
    reply,
    cityLabel,
    timeZone,
    isoDate,
    timeStr: info.timeStr,
    retrievedAt: now.toISOString(),
  };
}

const KNOWN_CITY_COORDS: Array<{ pattern: RegExp; name: string; lat: number; lon: number; country: string }> = [
  { pattern: /chirchiq|chirchik/i, name: 'Chirchiq', lat: 41.4689, lon: 69.5822, country: 'O‘zbekiston' },
  { pattern: /toshkent|tashkent/i, name: 'Toshkent', lat: 41.2995, lon: 69.2401, country: 'O‘zbekiston' },
  { pattern: /samarqand|samarkand/i, name: 'Samarqand', lat: 39.6542, lon: 66.9597, country: 'O‘zbekiston' },
  { pattern: /buxoro|bukhara/i, name: 'Buxoro', lat: 39.7747, lon: 64.4286, country: 'O‘zbekiston' },
  { pattern: /andijon|andijan/i, name: 'Andijon', lat: 40.7821, lon: 72.3442, country: 'O‘zbekiston' },
  { pattern: /farg.?ona|fergana/i, name: 'Farg‘ona', lat: 40.3842, lon: 71.7843, country: 'O‘zbekiston' },
  { pattern: /namangan/i, name: 'Namangan', lat: 40.9983, lon: 71.6726, country: 'O‘zbekiston' },
  { pattern: /nukus/i, name: 'Nukus', lat: 42.4531, lon: 59.6103, country: 'O‘zbekiston' },
  { pattern: /qarshi|karshi/i, name: 'Qarshi', lat: 38.8606, lon: 65.7891, country: 'O‘zbekiston' },
  { pattern: /termiz|termez/i, name: 'Termiz', lat: 37.2242, lon: 67.2783, country: 'O‘zbekiston' },
  { pattern: /urganch|urgench|xiva|khiva/i, name: 'Urganch', lat: 41.55, lon: 60.6333, country: 'O‘zbekiston' },
  { pattern: /jizzax|jizzakh/i, name: 'Jizzax', lat: 40.1158, lon: 67.8422, country: 'O‘zbekiston' },
  { pattern: /navoiy|navoi/i, name: 'Navoiy', lat: 40.0844, lon: 65.3792, country: 'O‘zbekiston' },
  { pattern: /guliston/i, name: 'Guliston', lat: 40.4897, lon: 68.7842, country: 'O‘zbekiston' },
  { pattern: /london/i, name: 'London', lat: 51.5072, lon: -0.1276, country: 'Buyuk Britaniya' },
  { pattern: /dubay|dubai/i, name: 'Dubay', lat: 25.2048, lon: 55.2708, country: 'BAA' },
  { pattern: /moskva|moscow/i, name: 'Moskva', lat: 55.7558, lon: 37.6173, country: 'Rossiya' },
  { pattern: /istanbul/i, name: 'Istanbul', lat: 41.0082, lon: 28.9784, country: 'Turkiya' },
];

function describeWmoCode(code: number): string {
  if (code === 0) return 'Ochiq va quyoshli';
  if (code === 1 || code === 2) return 'Qisman bulutli';
  if (code === 3) return 'Bulutli';
  if (code === 45 || code === 48) return 'Tumanli';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Mayda yomg‘ir (shivalama)';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Yomg‘irli';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Qorli';
  if ([95, 96, 99].includes(code)) return 'Momaqaldiroq va chaqmoq';
  return 'O‘zgaruvchan havo';
}

function extractRequestedCity(query: string): string | null {
  const known = KNOWN_CITY_COORDS.find((c) => c.pattern.test(query));
  if (known) return known.name;
  const m = query.match(/([A-ZА-ЯЁO‘G‘][a-zа-яёo‘g‘'-]{2,25})(?:da|dagi|ning|ga|shahrida)\b/i);
  if (m && !/(bugun|ertaga|hozir|havo|ob-havo)/i.test(m[1])) {
    return m[1].trim();
  }
  return null;
}

export async function getRealtimeWeather(query: string): Promise<{
  isLive: boolean;
  city: string;
  reply: string;
  retrievedAt: string;
  providerName: string;
  data?: {
    temperatureC: number;
    feelsLikeC: number;
    humidityPercent: number;
    windSpeedKmh: number;
    precipitationMm: number;
    conditionUz: string;
  };
}> {
  const retrievedAt = new Date().toISOString();
  const known = KNOWN_CITY_COORDS.find((c) => c.pattern.test(query));
  let city = known?.name || extractRequestedCity(query) || 'Chirchiq';
  let lat = known?.lat;
  let lon = known?.lon;
  let country = known?.country || '';

  try {
    if (lat === undefined || lon === undefined) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
      const geo = await fetchJsonSafe(geoUrl);
      const first = Array.isArray(geo?.results) ? geo.results[0] : null;
      if (first && typeof first.latitude === 'number' && typeof first.longitude === 'number') {
        lat = first.latitude;
        lon = first.longitude;
        city = String(first.name || city);
        country = String(first.country || country);
      } else {
        lat = 41.4689;
        lon = 69.5822;
        city = 'Chirchiq';
        country = 'O‘zbekiston';
      }
    }

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
      `&hourly=temperature_2m,precipitation_probability,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&timezone=auto&forecast_days=3`;

    const wx = await fetchJsonSafe(forecastUrl);
    if (!wx?.current || wx.current.temperature_2m === undefined) {
      throw new Error('Ob-havo API javobida joriy ko‘rsatkichlar topilmadi');
    }

    const cur = wx.current;
    const temp = Number(cur.temperature_2m);
    const feels = Number(cur.apparent_temperature ?? temp);
    const humidity = Number(cur.relative_humidity_2m ?? 0);
    const precip = Number(cur.precipitation ?? 0);
    const wind = Number(cur.wind_speed_10m ?? 0);
    const cond = describeWmoCode(Number(cur.weather_code ?? 0));

    const alerts: string[] = [];
    if (wind >= 40) alerts.push(`Kuchli shamol (${wind} km/soat)`);
    if (precip >= 10) alerts.push(`Kuchli yog‘ingarchilik (${precip} mm)`);
    if (temp >= 40) alerts.push('Juda issiq ob-havo ogohlantirishi');
    if (temp <= -12) alerts.push('Kuchli sovuq ogohlantirishi');

    // Next 3 daily entries if present
    const dailyLines: string[] = [];
    if (Array.isArray(wx.daily?.time)) {
      for (let i = 0; i < Math.min(3, wx.daily.time.length); i++) {
        const dt = wx.daily.time[i];
        const minT = wx.daily.temperature_2m_min?.[i];
        const maxT = wx.daily.temperature_2m_max?.[i];
        const pSum = wx.daily.precipitation_sum?.[i] ?? 0;
        const dCond = describeWmoCode(Number(wx.daily.weather_code?.[i] ?? 0));
        dailyLines.push(`  • **${dt}:** ${minT}°C … ${maxT}°C · ${dCond} (yog‘in: ${pSum} mm)`);
      }
    }

    // Next 4 hourly slots if present
    const hourlyLines: string[] = [];
    if (Array.isArray(wx.hourly?.time)) {
      const startIdx = Math.max(0, wx.hourly.time.findIndex((t: string) => t >= String(cur.time || '').slice(0, 13)));
      for (let i = startIdx; i < Math.min(startIdx + 4, wx.hourly.time.length); i++) {
        const hh = String(wx.hourly.time[i]).slice(11, 16);
        const hT = wx.hourly.temperature_2m?.[i];
        const prob = wx.hourly.precipitation_probability?.[i];
        hourlyLines.push(`${hh}: ${hT}°C${prob !== undefined ? ` (${prob}%)` : ''}`);
      }
    }

    const reply =
      `🌤️ **Jonli Ob-Havo Ma’lumoti — ${city}${country ? `, ${country}` : ''}:**\n\n` +
      `• **Hozirgi holat:** **${cond}** · **${temp}°C** *(his qilinishi: ${feels}°C)*\n` +
      `• **Namlik:** ${humidity}% | **Shamol:** ${wind} km/soat | **Yog‘ingarchilik:** ${precip} mm\n` +
      (hourlyLines.length > 0 ? `• **Yaqin soatlar:** ${hourlyLines.join(' · ')}\n` : '') +
      (alerts.length > 0 ? `• ⚠️ **Ogohlantirish:** ${alerts.join(', ')}\n` : '') +
      (dailyLines.length > 0 ? `\n📅 **3 kunlik prognoz:**\n${dailyLines.join('\n')}\n` : '') +
      `\n📡 *Manba:* [Open-Meteo Weather API](https://open-meteo.com) *(Tekshiruv vaqti: ${retrievedAt.slice(0, 16).replace('T', ' ')} UTC)*`;

    return {
      isLive: true,
      city,
      reply,
      retrievedAt,
      providerName: 'Open-Meteo Live Weather API',
      data: {
        temperatureC: temp,
        feelsLikeC: feels,
        humidityPercent: humidity,
        windSpeedKmh: wind,
        precipitationMm: precip,
        conditionUz: cond,
      },
    };
  } catch (err: any) {
    return {
      isLive: false,
      city,
      retrievedAt,
      providerName: 'Open-Meteo Weather API (ulanish mavjud emas)',
      reply:
        `⚠️ **Jonli ob-havo ma’lumotini hozir olib bo‘lmadi (${city}):**\n\n` +
        `Tashqi ob-havo xizmatiga (Open-Meteo API) ulanish vaqtincha imkonsiz (${String(err?.message || 'tarmoq xatosi').slice(0, 100)}).\n\n` +
        `*Aniqlik qoidasi:* Taxminiy yoki eski harorat raqamlari joriy ob-havo sifatida taqdim etilmadi. Internet aloqasi tiklangach qayta so‘rang.`,
    };
  }
}

interface CbuRateEntry {
  Ccy: string;
  CcyNm_UZ?: string;
  Nominal?: string;
  Rate: string;
  Diff?: string;
  Date?: string;
}

export async function getRealtimeCurrency(query: string): Promise<{
  isLive: boolean;
  reply: string;
  retrievedAt: string;
  providerName: string;
  rates?: Array<{ code: string; rateUzs: number; diff: string; date: string }>;
}> {
  const retrievedAt = new Date().toISOString();
  const lower = query.toLowerCase();

  // Optional historical date (YYYY-MM-DD)
  const dateMatch = query.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const targetDate = dateMatch ? dateMatch[1] : undefined;

  // Optional conversion amount
  const amtMatch = query.match(/(\d+(?:[.,]\d+)?)\s*(?:usd|dollar|\$|eur|yevro|rub|rubl|kzt|cny|gbp)/i);
  const convAmount = amtMatch ? parseFloat(amtMatch[1].replace(',', '.')) : undefined;

  const targetCodes: string[] = [];
  if (/(usd|dollar|\$|aqsh)/i.test(lower)) targetCodes.push('USD');
  if (/(eur|yevro|euro|€)/i.test(lower)) targetCodes.push('EUR');
  if (/(rub|rubl|rossiya)/i.test(lower)) targetCodes.push('RUB');
  if (/(gbp|funt|pound)/i.test(lower)) targetCodes.push('GBP');
  if (/(cny|yuan|xitoy)/i.test(lower)) targetCodes.push('CNY');
  if (/(kzt|tenge|qozog)/i.test(lower)) targetCodes.push('KZT');
  if (/(try|lira|turkiya)/i.test(lower)) targetCodes.push('TRY');
  if (targetCodes.length === 0) {
    targetCodes.push('USD', 'EUR', 'RUB');
  }

  try {
    const apiUrl = targetDate
      ? `https://cbu.uz/oz/arkhiv-kursov-valyut/json/all/${targetDate}/`
      : 'https://cbu.uz/oz/arkhiv-kursov-valyut/json/';

    const list = (await fetchJsonSafe(apiUrl)) as CbuRateEntry[];
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('Markaziy bank kurslar ro‘yxati bo‘sh qaytdi');
    }

    const picked = targetCodes
      .map((code) => list.find((item) => String(item.Ccy).toUpperCase() === code))
      .filter((x): x is CbuRateEntry => Boolean(x));

    if (picked.length === 0) {
      throw new Error('So‘ralgan valyuta Markaziy bank javobida topilmadi');
    }

    const officialDate = picked[0].Date || targetDate || retrievedAt.slice(0, 10);
    const rates = picked.map((p) => {
      const nominal = Number(p.Nominal || 1) || 1;
      const rateVal = Number(p.Rate) / nominal;
      const diffNum = Number(p.Diff || 0);
      const diffStr = `${diffNum > 0 ? '+' : ''}${p.Diff || '0'}`;
      return {
        code: p.Ccy,
        nameUz: p.CcyNm_UZ || p.Ccy,
        rateUzs: rateVal,
        rawRate: Number(p.Rate),
        nominal,
        diff: diffStr,
        date: p.Date || officialDate,
      };
    });

    const lines = rates.map((r) => {
      const baseLine = `• **1 ${r.code}** (${r.nameUz}) = **${r.rateUzs.toLocaleString()} so‘m** *(kunlik farq: ${r.diff} so‘m)*`;
      if (convAmount && isFinite(convAmount) && r.code === rates[0].code) {
        const converted = Math.round(convAmount * r.rateUzs);
        return `${baseLine}\n  ↳ **${convAmount} ${r.code}** = **${converted.toLocaleString()} so‘m**`;
      }
      return baseLine;
    });

    const reply =
      `💱 **O‘zbekiston Markaziy Banki Rasmiy Valyuta Kurslari (${officialDate}):**\n\n` +
      `${lines.join('\n')}\n\n` +
      `🏦 *Rasmiy manba:* [O‘zbekiston Respublikasi Markaziy banki (cbu.uz)](https://cbu.uz/oz/arkhiv-kursov-valyut/)`;

    return {
      isLive: true,
      reply,
      retrievedAt,
      providerName: 'Central Bank of Uzbekistan (cbu.uz)',
      rates: rates.map((r) => ({ code: r.code, rateUzs: r.rateUzs, diff: r.diff, date: r.date })),
    };
  } catch (err: any) {
    return {
      isLive: false,
      retrievedAt,
      providerName: 'Central Bank of Uzbekistan API (ulanish mavjud emas)',
      reply:
        `⚠️ **Jonli valyuta kursini hozir olib bo‘lmadi:**\n\n` +
        `O‘zbekiston Markaziy banki (cbu.uz) xizmatiga ulanib bo‘lmadi (${String(err?.message || 'tarmoq xatosi').slice(0, 100)}).\n\n` +
        `*Aniqlik qoidasi:* Taxminiy yoki eskirgan valyuta kurslari joriy kurs sifatida ko‘rsatilmadi. Internet aloqasi tiklangach qayta urinib ko‘ring yoki rasmiy sahifani tekshiring: [cbu.uz](https://cbu.uz/oz/arkhiv-kursov-valyut/)`,
    };
  }
}

export async function getRealtimeNews(
  query: string,
  authContext?: UserAuthContext,
  forceRefresh = false
): Promise<{
  isLive: boolean;
  reply: string;
  record?: AiResearchRecord;
  retrievedAt: string;
  providerName: string;
}> {
  const retrievedAt = new Date().toISOString();
  const res = await saharAiWebResearchService.researchOrRecall({
    query: `${query} (eng so‘nggi tasdiqlangan yangiliklar, aniq nashr sanalari va hodisa sanalarini ajratib ko‘rsat)`,
    topic: `Yangiliklar: ${query.slice(0, 65)}`,
    researchCategory: 'NEWS',
    ttlDays: 1,
    forceRefresh,
    authContext: authContext || { userId: 'admin', userName: 'Administrator', userRole: 'admin' },
  });

  if (!res.success || !res.record || (res.record.provider === 'offline_structured_fallback' && res.record.sources.length === 0)) {
    return {
      isLive: false,
      retrievedAt,
      providerName: 'Google Search News Grounding (offline / mavjud emas)',
      reply:
        `📰 **Joriy Yangiliklarni Olish Imkoniyati Cheklangan:**\n\n` +
        `Bugungi yangiliklarni jonli internet manbalaridan tekshirish uchun faol tarmoq/qidiruv xizmati talab etiladi. ` +
        `Eski model xotirasidan yangilik to‘qib chiqarilmadi.\n\n` +
        `Tekshirish uchun rasmiy manbalar: [Kun.uz](https://kun.uz) · [Gazeta.uz](https://gazeta.uz) · [UZA.uz](https://uza.uz) · [Reuters](https://www.reuters.com)`,
    };
  }

  const rec = res.record;
  const srcList =
    rec.sources.length > 0
      ? `\n\n🔗 **Asl maqola havolalari (${rec.sources.length} ta):**\n` +
        rec.sources
          .slice(0, 6)
          .map(
            (s, i) =>
              `${i + 1}. [${s.title}](${s.url})${s.publicationDate ? ` *(nashr: ${s.publicationDate})*` : ''} — \`${s.sourceTier}\``
          )
          .join('\n')
      : '';
  const conflictNote =
    rec.conflictingClaims.length > 0
      ? `\n\n⚠️ **Manbalararo farqlar va tasdiqlanmagan da’volar:**\n${rec.conflictingClaims.map((c) => `• ${c}`).join('\n')}`
      : '';

  return {
    isLive: true,
    record: rec,
    retrievedAt,
    providerName: rec.provider === 'gemini_google_search' ? 'Google Search Live News Grounding' : 'Verified News Research Cache',
    reply:
      `📰 **So‘nggi Yangiliklar Tahlili** *(tekshirilgan vaqt: ${rec.searchedAt.slice(0, 16).replace('T', ' ')})*:\n\n` +
      `${rec.findingsMarkdown}${conflictNote}${srcList}\n\n` +
      `*Eslatma: Tasdiqlangan faktlar va taxminiy da’volar alohida ajratildi; bugungi yangiliklar uchun jonli manbalardan foydalanildi.*`,
  };
}
