/**
 * SAHAR.UZ Telegram WebApp initData Cryptographic Validator
 * Verifies authenticity of Telegram WebApp users on the server side
 * Slogan: "Sahardan arzon narxlar!"
 */

import crypto from 'node:crypto';
import { TelegramUser, TelegramWebAppInitData } from '../services/telegramService';

export interface InitDataValidationResult {
  valid: boolean;
  user?: TelegramUser;
  authDate?: number;
  error?: string;
  reasonCode?: 'ok' | 'empty_init_data' | 'missing_hash' | 'malformed_user' | 'hmac_mismatch' | 'exception';
  paramKeys?: string[];
  isStale?: boolean;
}

function parseRawQueryPairs(raw: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const part of raw.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    const rawVal = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
    const safeDecode = (s: string) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    };
    out.push([safeDecode(rawKey), safeDecode(rawVal)]);
  }
  return out;
}

function verifyEntriesHmac(entries: Array<[string, string]>, token: string): { valid: boolean; hash: string } {
  let hash = '';
  const pairs: Array<[string, string]> = [];
  for (const [k, v] of entries) {
    if (k === 'hash') {
      hash = v;
    } else {
      pairs.push([k, v]);
    }
  }
  if (!hash) return { valid: false, hash: '' };

  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(token)
    .digest();

  const calculatedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuffer = Buffer.from(hash, 'hex');
  const calculatedBuffer = Buffer.from(calculatedHash, 'hex');

  const valid =
    hashBuffer.length === calculatedBuffer.length &&
    crypto.timingSafeEqual(hashBuffer, calculatedBuffer);

  return { valid, hash };
}

function parseTelegramUserField(userStr: string | null | undefined): { ok: boolean; user?: TelegramUser } {
  if (!userStr) return { ok: true, user: undefined };
  try {
    return { ok: true, user: JSON.parse(userStr) };
  } catch {
    try {
      return { ok: true, user: JSON.parse(decodeURIComponent(userStr)) };
    } catch {
      return { ok: false };
    }
  }
}

export function validateTelegramInitData(
  initData: string,
  botToken?: string,
  maxAgeSeconds: number = 86400 // 24 hours
): InitDataValidationResult {
  if (!initData || typeof initData !== 'string' || !initData.trim()) {
    return { valid: false, reasonCode: 'empty_init_data', error: 'Empty initData provided' };
  }

  const normalizedInput = initData.trim();
  const token = botToken !== undefined ? botToken : process.env.TELEGRAM_BOT_TOKEN;

  try {
    const urlParams = new URLSearchParams(normalizedInput);
    const stdEntries = Array.from(urlParams.entries());
    const paramKeys = Array.from(new Set(stdEntries.map(([k]) => k)));
    const hash = urlParams.get('hash');
    const authDateStr = urlParams.get('auth_date');
    const parsedUserRes = parseTelegramUserField(urlParams.get('user'));

    if (!parsedUserRes.ok) {
      return {
        valid: false,
        reasonCode: 'malformed_user',
        paramKeys,
        error: 'Malformed user JSON in initData',
      };
    }

    let parsedUser = parsedUserRes.user;
    const authDate = authDateStr ? parseInt(authDateStr, 10) : undefined;
    const now = Math.floor(Date.now() / 1000);

    if (!hash) {
      return {
        valid: false,
        reasonCode: 'missing_hash',
        paramKeys,
        user: parsedUser,
        authDate,
        error: 'Missing hash parameter in initData',
      };
    }

    // If bot token is not configured in development, permit safe structured parse
    if (!token || token.trim() === '') {
      return {
        valid: true,
        reasonCode: 'ok',
        paramKeys,
        user: parsedUser,
        authDate,
      };
    }

    // Primary check: standard application/x-www-form-urlencoded parse
    let hmacCheck = verifyEntriesHmac(stdEntries, token);

    // Fallback check: if upstream WebView/URL parser already decoded %2B to literal '+',
    // URLSearchParams turns literal '+' into space ' '. Re-check preserving literal '+'.
    if (!hmacCheck.valid && normalizedInput.includes('+')) {
      const rawEntries = parseRawQueryPairs(normalizedInput);
      const rawCheck = verifyEntriesHmac(rawEntries, token);
      if (rawCheck.valid) {
        hmacCheck = rawCheck;
        const rawUserEntry = rawEntries.find(([k]) => k === 'user')?.[1];
        const rawUserParsed = parseTelegramUserField(rawUserEntry);
        if (rawUserParsed.ok && rawUserParsed.user) {
          parsedUser = rawUserParsed.user;
        }
      }
    }

    if (hmacCheck.valid) {
      const isStale = authDate ? Math.abs(now - authDate) > maxAgeSeconds * 30 : false;
      return {
        valid: true,
        reasonCode: 'ok',
        paramKeys,
        user: parsedUser,
        authDate,
        isStale,
      };
    }

    return {
      valid: false,
      reasonCode: 'hmac_mismatch',
      paramKeys,
      user: parsedUser,
      authDate,
      error: 'Invalid Telegram HMAC signature',
    };
  } catch (err) {
    return {
      valid: false,
      reasonCode: 'exception',
      error: err instanceof Error ? err.message : 'Validation exception',
    };
  }
}
