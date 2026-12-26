import crypto from 'node:crypto';
import {
  ANALYTICS_DEFAULT_RANGE_DAYS,
  ANALYTICS_MAX_RANGE_DAYS,
  type AnalyticsDataAvailability,
  type AnalyticsNullableMetric,
  type AnalyticsRangePreset,
  type AnalyticsTimeWindow,
} from '@sahar-ai/contracts';
import { ValidationError } from '../../lib/errors.js';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export function resolveTimeWindow(input: {
  preset?: AnalyticsRangePreset;
  from?: string;
  to?: string;
  now?: Date;
}): AnalyticsTimeWindow {
  const now = input.now ?? new Date();
  const preset: AnalyticsRangePreset =
    input.preset ?? (input.from || input.to ? 'custom' : '7d');

  let fromDate: Date;
  let toDate: Date;

  if (preset === 'custom' || input.from || input.to) {
    toDate = input.to ? new Date(input.to) : new Date(now.getTime());
    if (Number.isNaN(toDate.getTime())) {
      throw new ValidationError('Invalid "to" timestamp; expected ISO-8601 UTC date string');
    }
    fromDate = input.from
      ? new Date(input.from)
      : new Date(toDate.getTime() - ANALYTICS_DEFAULT_RANGE_DAYS * MS_PER_DAY);
    if (Number.isNaN(fromDate.getTime())) {
      throw new ValidationError('Invalid "from" timestamp; expected ISO-8601 UTC date string');
    }
  } else {
    toDate = new Date(now.getTime());
    const ms =
      preset === '24h'
        ? 24 * MS_PER_HOUR
        : preset === '30d'
          ? 30 * MS_PER_DAY
          : preset === '90d'
            ? 90 * MS_PER_DAY
            : ANALYTICS_DEFAULT_RANGE_DAYS * MS_PER_DAY;
    fromDate = new Date(toDate.getTime() - ms);
  }

  if (fromDate.getTime() > toDate.getTime()) {
    throw new ValidationError('"from" timestamp must be earlier than or equal to "to" timestamp');
  }

  const spanMs = toDate.getTime() - fromDate.getTime();
  const maxSpanMs = ANALYTICS_MAX_RANGE_DAYS * MS_PER_DAY;
  if (spanMs > maxSpanMs + 1000) {
    throw new ValidationError(
      `Analytics date range exceeds maximum allowed window of ${ANALYTICS_MAX_RANGE_DAYS} days`
    );
  }

  const bucketGranularity: 'hour' | 'day' = spanMs <= 48 * MS_PER_HOUR ? 'hour' : 'day';
  const daysSpan = Math.max(1, Math.ceil(spanMs / MS_PER_DAY));

  return {
    preset: input.from || input.to ? 'custom' : preset,
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
    timezone: 'UTC',
    bucketGranularity,
    daysSpan,
  };
}

export function inWindow(isoOrDate: string | Date | null | undefined, window: AnalyticsTimeWindow): boolean {
  if (!isoOrDate) return false;
  const ts = isoOrDate instanceof Date ? isoOrDate.getTime() : Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return false;
  return ts >= Date.parse(window.from) && ts <= Date.parse(window.to);
}

export function utcBucketKey(
  isoOrDate: string | Date,
  granularity: 'hour' | 'day'
): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  const iso = d.toISOString();
  return granularity === 'hour' ? `${iso.slice(0, 13)}:00:00Z` : iso.slice(0, 10);
}

export function buildEmptyBuckets(window: AnalyticsTimeWindow): string[] {
  const startMs = Date.parse(window.from);
  const endMs = Date.parse(window.to);
  const buckets = new Set<string>();
  const stepMs = window.bucketGranularity === 'hour' ? MS_PER_HOUR : MS_PER_DAY;
  const maxBuckets = window.bucketGranularity === 'hour' ? 48 : ANALYTICS_MAX_RANGE_DAYS + 1;
  let cur = startMs;
  while (cur <= endMs && buckets.size < maxBuckets) {
    buckets.add(utcBucketKey(new Date(cur), window.bucketGranularity));
    cur += stepMs;
  }
  buckets.add(utcBucketKey(new Date(endMs), window.bucketGranularity));
  return Array.from(buckets).sort();
}

export function durationMsBetween(
  startedAt: string | Date | null | undefined,
  completedAt: string | Date | null | undefined
): number | null {
  if (!startedAt || !completedAt) return null;
  const s = startedAt instanceof Date ? startedAt.getTime() : Date.parse(startedAt);
  const c = completedAt instanceof Date ? completedAt.getTime() : Date.parse(completedAt);
  if (Number.isNaN(s) || Number.isNaN(c) || c < s) return null;
  return c - s;
}

export function roundMetric(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function average(values: number[], decimals = 2): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return roundMetric(sum / values.length, decimals);
}

export function percentile(values: number[], p: number, decimals = 2): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const idx = Math.max(0, Math.min(sorted.length - 1, rank));
  return roundMetric(sorted[idx]!, decimals);
}

export function nullableMetric(
  value: number | null,
  sampleCount: number,
  options?: { partial?: boolean; unavailableReason?: string }
): AnalyticsNullableMetric<number> {
  if (value === null || sampleCount === 0) {
    return {
      value: null,
      availability: 'unavailable',
      sampleCount,
      reason: options?.unavailableReason ?? 'No trustworthy records in the selected window',
    };
  }
  const availability: AnalyticsDataAvailability = options?.partial ? 'partial' : 'available';
  return {
    value,
    availability,
    sampleCount,
  };
}

let ephemeralStrictHmacKey: string | null = null;
const DEV_ONLY_HMAC_FALLBACK = 'sahar-ai2-dev-analytics-hmac';

function isStrictRuntimeEnv(): boolean {
  const nodeEnv = (process.env.NODE_ENV ?? '').trim().toLowerCase();
  const appEnv = (process.env.APP_ENV ?? '').trim().toLowerCase();
  return nodeEnv === 'production' || appEnv === 'staging' || appEnv === 'production';
}

function resolveOperatorPseudonymKey(secretOverride?: string): string {
  const explicit = secretOverride?.trim();
  if (explicit) return explicit;
  const fromEnv = process.env.ANALYTICS_PSEUDONYM_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (isStrictRuntimeEnv()) {
    if (!ephemeralStrictHmacKey) {
      ephemeralStrictHmacKey = crypto.randomBytes(32).toString('hex');
    }
    return ephemeralStrictHmacKey;
  }
  return DEV_ONLY_HMAC_FALLBACK;
}

/**
 * Privacy-preserving deterministic operator pseudonym for aggregate HITL metrics
 * using HMAC-SHA256 keyed by ANALYTICS_PSEUDONYM_SECRET (process-local CSPRNG in
 * strict environments when unset). Never exposes emails, display names, or raw user UUIDs.
 */
export function hashOperatorId(
  tenantId: string,
  operatorUserId: string,
  secretOverride?: string
): string {
  const key = resolveOperatorPseudonymKey(secretOverride);
  const digest = crypto
    .createHmac('sha256', key)
    .update(`${tenantId}:${operatorUserId}`)
    .digest('hex');
  return `op_${digest.slice(0, 12)}`;
}
