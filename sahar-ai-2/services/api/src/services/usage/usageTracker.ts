import crypto from 'node:crypto';
import type {
  CostSource,
  ModelRegistryEntry,
  NormalizedUsage,
  RoutingMode,
  UsageRecordDto,
  UsageSummaryDto,
} from '@sahar-ai/contracts';
import { and, desc, eq, gte, lte, or } from 'drizzle-orm';
import type { DatabaseManager } from '../../db/index.js';
import { usageEvents } from '../../db/schema.js';
import { ServiceUnavailableError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

const MAX_DEV_MEMORY_USAGE_RECORDS = 5_000;
const DEFAULT_WINDOW_QUERY_LIMIT = 1_000;
const MAX_WINDOW_QUERY_LIMIT = 5_000;

function isUuid(v?: string | null): boolean {
  return Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
}

function normalizeTenantId(tenantId?: string | null): string {
  const trimmed = tenantId?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'default';
}

function deterministicUuidFromKey(key: string): string {
  const hash = crypto.createHash('sha256').update(`sahar_ai2:usage:${key}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Computes estimated USD cost strictly from verified model registry rates.
 * Returns null if rates are missing or unverified — NEVER invents fake pricing.
 */
export function computeEstimatedCost(
  usage: NormalizedUsage,
  model: ModelRegistryEntry | null
): { estimatedCostUsd: number | null; costSource: CostSource } {
  if (usage.actualCostUsd !== null) {
    return {
      estimatedCostUsd: null,
      costSource: 'provider_reported',
    };
  }
  if (
    !model ||
    !model.pricing.verified ||
    model.pricing.inputCostPer1m === null ||
    model.pricing.outputCostPer1m === null ||
    usage.inputTokens === null ||
    usage.outputTokens === null
  ) {
    return {
      estimatedCostUsd: null,
      costSource: 'unavailable',
    };
  }

  const cachedTokens = usage.cachedInputTokens ?? 0;
  const nonCachedInput = Math.max(0, usage.inputTokens - cachedTokens);
  const cachedRate = model.pricing.cachedInputCostPer1m ?? model.pricing.inputCostPer1m;

  const cost =
    (nonCachedInput / 1_000_000) * model.pricing.inputCostPer1m +
    (cachedTokens / 1_000_000) * cachedRate +
    (usage.outputTokens / 1_000_000) * model.pricing.outputCostPer1m;

  return {
    estimatedCostUsd: Number(cost.toFixed(6)),
    costSource: 'registry_estimate',
  };
}

/**
 * Tracks real token usage, duration, status, routing decisions, and clearly distinguishes
 * provider-reported actual cost vs registry-estimated cost vs unavailable pricing.
 *
 * Persistence invariant:
 * - When PostgreSQL is configured OR strictMode is enabled, failures ALWAYS throw
 *   ServiceUnavailableError (fail-closed) and NEVER silently fall back to memory.
 * - Optional idempotencyKey guarantees duplicate usage events are stored once.
 * - Every record carries an explicit tenantId so analytics and cost views stay isolated.
 */
export class UsageTrackerService {
  private readonly dbManager: DatabaseManager | null;
  private readonly strictMode: boolean;
  private readonly records: UsageRecordDto[] = [];
  private readonly recordsById = new Map<string, UsageRecordDto>();
  private lastStorageMode: 'postgres' | 'memory_ephemeral';

  constructor(
    dbManager: DatabaseManager | null,
    options?: { strictMode?: boolean }
  ) {
    this.dbManager = dbManager;
    this.strictMode = Boolean(options?.strictMode);
    this.lastStorageMode =
      dbManager && dbManager.isConfigured() ? 'postgres' : 'memory_ephemeral';
  }

  public isPersistentConfigured(): boolean {
    return Boolean(this.dbManager && this.dbManager.isConfigured());
  }

  public async record(input: {
    userId: string;
    tenantId?: string | null;
    sessionId?: string | null;
    providerSlug: string;
    modelId: string;
    modelEntry?: ModelRegistryEntry | null;
    routingDecisionId?: string | null;
    routingMode: RoutingMode;
    usage: NormalizedUsage;
    durationMs: number;
    status: 'ok' | 'error' | 'aborted';
    errorCode?: string | null;
    switchedViaFallback: boolean;
    idempotencyKey?: string | null;
    modality?: 'chat' | 'embedding' | 'voice_live' | 'voice_tts' | 'vision' | 'research' | 'document';
  }): Promise<UsageRecordDto> {
    const costInfo = computeEstimatedCost(input.usage, input.modelEntry ?? null);
    const id = input.idempotencyKey
      ? deterministicUuidFromKey(input.idempotencyKey)
      : crypto.randomUUID();
    const tenantId = normalizeTenantId(input.tenantId);
    const record: UsageRecordDto = {
      id,
      userId: input.userId,
      tenantId,
      sessionId: input.sessionId ?? null,
      providerSlug: input.providerSlug,
      modelId: input.modelId,
      routingDecisionId: input.routingDecisionId ?? null,
      routingMode: input.routingMode,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      cachedInputTokens: input.usage.cachedInputTokens,
      estimatedCostUsd: costInfo.estimatedCostUsd,
      actualCostUsd: input.usage.actualCostUsd,
      costSource: costInfo.costSource,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      status: input.status,
      errorCode: input.errorCode ?? null,
      switchedViaFallback: input.switchedViaFallback,
      createdAt: new Date().toISOString(),
    };

    if (this.isPersistentConfigured()) {
      try {
        const inserted = await this.dbManager!
          .getDb()
          .insert(usageEvents)
          .values({
            id: record.id,
            userId: isUuid(record.userId) ? record.userId : null,
            tenantId,
            providerSlug: record.providerSlug,
            modelId: record.modelId,
            modality: input.modality ?? 'chat',
            inputTokens: record.inputTokens ?? 0,
            outputTokens: record.outputTokens ?? 0,
            cachedInputTokens: record.cachedInputTokens,
            estimatedCostUsd: String(record.estimatedCostUsd ?? 0),
            actualCostUsd: record.actualCostUsd !== null ? String(record.actualCostUsd) : null,
            costSource: record.costSource,
            latencyMs: record.durationMs,
            status: record.status,
            sessionId: record.sessionId,
            routingDecisionId: record.routingDecisionId,
            routingMode: record.routingMode,
            errorCode: record.errorCode,
            switchedViaFallback: record.switchedViaFallback,
          })
          .onConflictDoNothing({ target: usageEvents.id })
          .returning();

        this.lastStorageMode = 'postgres';
        if (inserted.length === 0 && input.idempotencyKey) {
          const [existing] = await this.dbManager!
            .getDb()
            .select()
            .from(usageEvents)
            .where(eq(usageEvents.id, record.id))
            .limit(1);
          if (existing) {
            return mapUsageRow(existing);
          }
        }
        return record;
      } catch (err) {
        logger.error('usage_event_insert_db_failed', {
          recordId: record.id,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError(
          'Failed to persist usage event to PostgreSQL (fail-closed)'
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for usage tracking in staging/production (fail-closed)'
      );
    }

    // Explicit non-production dev/test memory mode
    const existing = this.recordsById.get(record.id);
    if (existing) {
      return existing;
    }
    this.lastStorageMode = 'memory_ephemeral';
    this.recordsById.set(record.id, record);
    this.records.unshift(record);
    if (this.records.length > MAX_DEV_MEMORY_USAGE_RECORDS) {
      const removed = this.records.pop();
      if (removed) this.recordsById.delete(removed.id);
    }
    return record;
  }

  private matchesMemoryTenant(record: UsageRecordDto, tenantId: string): boolean {
    const recTenant = normalizeTenantId(record.tenantId);
    if (tenantId.startsWith('user:')) {
      const uid = tenantId.slice(5);
      return recTenant === tenantId || (recTenant === 'default' && record.userId === uid);
    }
    return recTenant === tenantId;
  }

  private buildDbTenantCondition(tenantId: string) {
    if (tenantId.startsWith('user:')) {
      const uid = tenantId.slice(5);
      if (isUuid(uid)) {
        return or(
          eq(usageEvents.tenantId, tenantId),
          and(eq(usageEvents.tenantId, 'default'), eq(usageEvents.userId, uid))
        );
      }
    }
    return eq(usageEvents.tenantId, tenantId);
  }

  /**
   * Lists tenant-scoped usage events inside an explicit UTC time window WITHOUT
   * the 50-row UI recentEvents slice cap used by summary widgets.
   */
  public async listEventsInWindow(input: {
    tenantId: string;
    fromIso: string;
    toIso: string;
    limit?: number;
  }): Promise<{ events: UsageRecordDto[]; truncated: boolean }> {
    const tenantId = normalizeTenantId(input.tenantId);
    const limit = Math.min(
      Math.max(1, Math.floor(input.limit ?? DEFAULT_WINDOW_QUERY_LIMIT)),
      MAX_WINDOW_QUERY_LIMIT
    );
    const fromDate = new Date(input.fromIso);
    const toDate = new Date(input.toIso);
    const fromMs = fromDate.getTime();
    const toMs = toDate.getTime();

    if (this.isPersistentConfigured()) {
      try {
        const db = this.dbManager!.getDb();
        const rows = await db
          .select()
          .from(usageEvents)
          .where(
            and(
              this.buildDbTenantCondition(tenantId),
              gte(usageEvents.createdAt, fromDate),
              lte(usageEvents.createdAt, toDate)
            )
          )
          .orderBy(desc(usageEvents.createdAt))
          .limit(limit + 1);
        this.lastStorageMode = 'postgres';
        const truncated = rows.length > limit;
        const bounded = truncated ? rows.slice(0, limit) : rows;
        return { events: bounded.map(mapUsageRow), truncated };
      } catch (err) {
        logger.error('usage_events_window_read_db_failed', {
          tenantId,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError(
          'Failed to read tenant-scoped usage events from PostgreSQL (fail-closed)'
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for usage analytics in staging/production (fail-closed)'
      );
    }

    const matched: UsageRecordDto[] = [];
    for (const rec of this.records) {
      if (!this.matchesMemoryTenant(rec, tenantId)) continue;
      const ms = Date.parse(rec.createdAt);
      if (Number.isFinite(fromMs) && ms < fromMs) continue;
      if (Number.isFinite(toMs) && ms > toMs) continue;
      matched.push(rec);
      if (matched.length > limit) {
        return { events: matched.slice(0, limit), truncated: true };
      }
    }
    return { events: matched, truncated: false };
  }

  public async getSummaryFromDb(
    userFilterId?: string,
    tenantFilterId?: string
  ): Promise<UsageSummaryDto> {
    if (!this.isPersistentConfigured()) {
      if (this.strictMode) {
        throw new ServiceUnavailableError(
          'PostgreSQL is required for usage summary in staging/production (fail-closed)'
        );
      }
      return this.getSummary(userFilterId, tenantFilterId);
    }
    try {
      const db = this.dbManager!.getDb();
      const conditions = [];
      if (tenantFilterId) {
        conditions.push(this.buildDbTenantCondition(normalizeTenantId(tenantFilterId)));
      }
      if (userFilterId && isUuid(userFilterId)) {
        conditions.push(eq(usageEvents.userId, userFilterId));
      }
      const rows =
        conditions.length > 0
          ? await db
              .select()
              .from(usageEvents)
              .where(conditions.length === 1 ? conditions[0] : and(...conditions))
              .orderBy(desc(usageEvents.createdAt))
              .limit(500)
          : await db.select().from(usageEvents).orderBy(desc(usageEvents.createdAt)).limit(500);

      const mapped: UsageRecordDto[] = rows.map(mapUsageRow);
      this.lastStorageMode = 'postgres';
      return this.aggregateRecords(mapped, 'postgres');
    } catch (err) {
      logger.error('usage_summary_read_db_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      throw new ServiceUnavailableError(
        'Failed to read usage summary from PostgreSQL (fail-closed)'
      );
    }
  }

  public getSummary(userFilterId?: string, tenantFilterId?: string): UsageSummaryDto {
    if (this.strictMode || this.isPersistentConfigured()) {
      throw new ServiceUnavailableError(
        'Use getSummaryFromDb() when persistent usage storage or strict mode is active'
      );
    }
    const filtered = this.records.filter((r) => {
      if (tenantFilterId && !this.matchesMemoryTenant(r, normalizeTenantId(tenantFilterId))) {
        return false;
      }
      if (userFilterId && r.userId !== userFilterId) {
        return false;
      }
      return true;
    });
    return this.aggregateRecords(filtered, this.lastStorageMode);
  }

  private aggregateRecords(
    filtered: UsageRecordDto[],
    storageMode: 'postgres' | 'memory_ephemeral'
  ): UsageSummaryDto {
    const byProviderMap = new Map<
      string,
      {
        providerSlug: string;
        requests: number;
        errors: number;
        inputTokens: number;
        outputTokens: number;
        estimatedCostUsd: number;
        actualCostUsd: number;
        durationSum: number;
      }
    >();

    let errorRequests = 0;
    let abortedRequests = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCachedInputTokens = 0;
    let totalEstimatedCostUsd = 0;
    let totalActualCostUsd = 0;
    let unpricedRequests = 0;

    for (const r of filtered) {
      if (r.status === 'error') errorRequests++;
      if (r.status === 'aborted') abortedRequests++;
      totalInputTokens += r.inputTokens ?? 0;
      totalOutputTokens += r.outputTokens ?? 0;
      totalCachedInputTokens += r.cachedInputTokens ?? 0;
      totalEstimatedCostUsd += r.estimatedCostUsd ?? 0;
      totalActualCostUsd += r.actualCostUsd ?? 0;
      if (r.costSource === 'unavailable') unpricedRequests++;

      const bucket = byProviderMap.get(r.providerSlug) ?? {
        providerSlug: r.providerSlug,
        requests: 0,
        errors: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        actualCostUsd: 0,
        durationSum: 0,
      };
      bucket.requests++;
      if (r.status === 'error') bucket.errors++;
      bucket.inputTokens += r.inputTokens ?? 0;
      bucket.outputTokens += r.outputTokens ?? 0;
      bucket.estimatedCostUsd += r.estimatedCostUsd ?? 0;
      bucket.actualCostUsd += r.actualCostUsd ?? 0;
      bucket.durationSum += r.durationMs;
      byProviderMap.set(r.providerSlug, bucket);
    }

    return {
      storageMode,
      totalRequests: filtered.length,
      errorRequests,
      abortedRequests,
      totalInputTokens,
      totalOutputTokens,
      totalCachedInputTokens,
      totalEstimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(6)),
      totalActualCostUsd: Number(totalActualCostUsd.toFixed(6)),
      unpricedRequests,
      byProvider: Array.from(byProviderMap.values()).map((b) => ({
        providerSlug: b.providerSlug,
        requests: b.requests,
        errors: b.errors,
        inputTokens: b.inputTokens,
        outputTokens: b.outputTokens,
        estimatedCostUsd: Number(b.estimatedCostUsd.toFixed(6)),
        actualCostUsd: Number(b.actualCostUsd.toFixed(6)),
        avgDurationMs: b.requests > 0 ? Math.round(b.durationSum / b.requests) : 0,
      })),
      recentEvents: filtered.slice(0, 50),
    };
  }
}

function mapUsageRow(r: typeof usageEvents.$inferSelect): UsageRecordDto {
  return {
    id: r.id,
    userId: r.userId ?? 'anonymous',
    tenantId: r.tenantId ?? 'default',
    sessionId: r.sessionId ?? null,
    providerSlug: r.providerSlug,
    modelId: r.modelId,
    routingDecisionId: r.routingDecisionId ?? null,
    routingMode: r.routingMode as RoutingMode,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    cachedInputTokens: r.cachedInputTokens ?? null,
    estimatedCostUsd: r.costSource === 'registry_estimate' ? Number(r.estimatedCostUsd) : null,
    actualCostUsd: r.actualCostUsd !== null ? Number(r.actualCostUsd) : null,
    costSource: r.costSource as CostSource,
    durationMs: r.latencyMs ?? 0,
    status: r.status as 'ok' | 'error' | 'aborted',
    errorCode: r.errorCode ?? null,
    switchedViaFallback: r.switchedViaFallback,
    createdAt: r.createdAt.toISOString(),
  };
}

