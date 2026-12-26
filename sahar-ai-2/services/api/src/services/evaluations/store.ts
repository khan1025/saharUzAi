import crypto from 'node:crypto';
import type {
  EvalBaselineRecord,
  EvalConfigRecord,
  EvalCursorPage,
  EvalDatasetItemRecord,
  EvalDatasetRecord,
  EvalDatasetVersionRecord,
  EvalGateStatus,
  EvalRegressionThresholds,
  EvalResultRecord,
  EvalRunRecord,
  EvalRunStatus,
  EvalSummaryMetrics,
  EvalTargetType,
} from '@sahar-ai/contracts';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { DatabaseManager } from '../../db/index.js';
import {
  evalBaselines,
  evalDatasetItems,
  evalDatasetVersions,
  evalDatasets,
  evalResults,
  evalRuns,
  evalTenantConfigs,
} from '../../db/schema.js';
import { ServiceUnavailableError } from '../../lib/errors.js';
import { DEFAULT_EVAL_THRESHOLDS } from './comparator.js';

export function buildDefaultEvalConfig(tenantId: string): EvalConfigRecord {
  return {
    tenantId,
    defaultBudgetUsdCap: 1.0,
    defaultTokenBudget: 100_000,
    maxConcurrency: 2,
    itemTimeoutMs: 30_000,
    maxItemsPerRun: 500,
    defaultTopK: 5,
    llmJudgeAllowedByTenant: false,
    thresholds: { ...DEFAULT_EVAL_THRESHOLDS },
    updatedByUserId: null,
    updatedAt: new Date(0).toISOString(),
  };
}

function paginate<T>(
  items: T[],
  limit: number,
  cursor?: string | null
): EvalCursorPage<T> {
  const safeLimit = Math.min(100, Math.max(1, limit || 25));
  let offset = 0;
  if (cursor) {
    const parsed = Number.parseInt(Buffer.from(cursor, 'base64url').toString('utf8'), 10);
    if (Number.isFinite(parsed) && parsed >= 0) offset = parsed;
  }
  const slice = items.slice(offset, offset + safeLimit);
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < items.length;
  return {
    data: slice,
    page: {
      nextCursor: hasMore ? Buffer.from(String(nextOffset), 'utf8').toString('base64url') : null,
      hasMore,
    },
  };
}

function toIso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

/**
 * Dual-mode evaluation persistence store (PostgreSQL Drizzle + non-strict dev/test memory).
 * Strict mode fails closed with 503 when PostgreSQL is unconfigured.
 */
export class EvalStore {
  private readonly dbManager: DatabaseManager;
  private readonly strictMode: boolean;

  private readonly memDatasets = new Map<string, EvalDatasetRecord>();
  private readonly memVersions = new Map<string, EvalDatasetVersionRecord>();
  private readonly memItems = new Map<string, EvalDatasetItemRecord[]>(); // keyed by versionId
  private readonly memConfigs = new Map<string, EvalConfigRecord>();
  private readonly memRuns = new Map<string, EvalRunRecord>();
  private readonly memResults = new Map<string, EvalResultRecord[]>(); // keyed by runId
  private readonly memBaselines = new Map<string, EvalBaselineRecord>();

  constructor(deps: { dbManager: DatabaseManager; strictMode: boolean }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
  }

  public getBackendLabel(): 'postgres' | 'dev_memory_simulation' {
    return this.dbManager.isConfigured() ? 'postgres' : 'dev_memory_simulation';
  }

  private assertBackend(): boolean {
    if (this.dbManager.isConfigured()) return true;
    if (this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for AI Evaluation Engine in strict mode.'
      );
    }
    return false;
  }

  // ---- Config ----

  public async getConfig(tenantId: string): Promise<EvalConfigRecord> {
    if (!this.assertBackend()) {
      return this.memConfigs.get(tenantId) ?? buildDefaultEvalConfig(tenantId);
    }
    const [row] = await this.dbManager
      .getDb()
      .select()
      .from(evalTenantConfigs)
      .where(eq(evalTenantConfigs.tenantId, tenantId))
      .limit(1);
    if (!row) return buildDefaultEvalConfig(tenantId);
    return {
      tenantId: row.tenantId,
      defaultBudgetUsdCap: Number(row.defaultBudgetUsdCap),
      defaultTokenBudget: row.defaultTokenBudget,
      maxConcurrency: row.maxConcurrency,
      itemTimeoutMs: row.itemTimeoutMs,
      maxItemsPerRun: row.maxItemsPerRun,
      defaultTopK: row.defaultTopK,
      llmJudgeAllowedByTenant: row.llmJudgeAllowedByTenant,
      thresholds: (row.thresholdsJson ?? {}) as EvalRegressionThresholds,
      updatedByUserId: row.updatedByUserId,
      updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
    };
  }

  public async upsertConfig(
    tenantId: string,
    patch: Partial<Omit<EvalConfigRecord, 'tenantId' | 'updatedAt' | 'updatedByUserId'>>,
    updatedByUserId: string
  ): Promise<EvalConfigRecord> {
    const current = await this.getConfig(tenantId);
    const merged: EvalConfigRecord = {
      tenantId,
      defaultBudgetUsdCap: patch.defaultBudgetUsdCap ?? current.defaultBudgetUsdCap,
      defaultTokenBudget: patch.defaultTokenBudget ?? current.defaultTokenBudget,
      maxConcurrency: patch.maxConcurrency ?? current.maxConcurrency,
      itemTimeoutMs: patch.itemTimeoutMs ?? current.itemTimeoutMs,
      maxItemsPerRun: patch.maxItemsPerRun ?? current.maxItemsPerRun,
      defaultTopK: patch.defaultTopK ?? current.defaultTopK,
      llmJudgeAllowedByTenant:
        patch.llmJudgeAllowedByTenant ?? current.llmJudgeAllowedByTenant,
      thresholds: patch.thresholds ?? current.thresholds,
      updatedByUserId,
      updatedAt: new Date().toISOString(),
    };

    if (!this.assertBackend()) {
      this.memConfigs.set(tenantId, merged);
      return merged;
    }

    await this.dbManager
      .getDb()
      .insert(evalTenantConfigs)
      .values({
        tenantId,
        defaultBudgetUsdCap: merged.defaultBudgetUsdCap.toFixed(6),
        defaultTokenBudget: merged.defaultTokenBudget,
        maxConcurrency: merged.maxConcurrency,
        itemTimeoutMs: merged.itemTimeoutMs,
        maxItemsPerRun: merged.maxItemsPerRun,
        defaultTopK: merged.defaultTopK,
        llmJudgeAllowedByTenant: merged.llmJudgeAllowedByTenant,
        thresholdsJson: merged.thresholds,
        updatedByUserId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: evalTenantConfigs.tenantId,
        set: {
          defaultBudgetUsdCap: merged.defaultBudgetUsdCap.toFixed(6),
          defaultTokenBudget: merged.defaultTokenBudget,
          maxConcurrency: merged.maxConcurrency,
          itemTimeoutMs: merged.itemTimeoutMs,
          maxItemsPerRun: merged.maxItemsPerRun,
          defaultTopK: merged.defaultTopK,
          llmJudgeAllowedByTenant: merged.llmJudgeAllowedByTenant,
          thresholdsJson: merged.thresholds,
          updatedByUserId,
          updatedAt: new Date(),
        },
      });
    return merged;
  }

  // ---- Datasets & Immutable Versions ----

  public async listDatasets(
    tenantId: string,
    opts: { targetType?: EvalTargetType; includeArchived?: boolean; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalDatasetRecord>> {
    if (!this.assertBackend()) {
      const filtered = Array.from(this.memDatasets.values())
        .filter((d) => d.tenantId === tenantId)
        .filter((d) => opts.includeArchived || !d.archivedAt)
        .filter((d) => !opts.targetType || d.targetType === opts.targetType)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return paginate(filtered, opts.limit ?? 25, opts.cursor);
    }

    const conds = [eq(evalDatasets.tenantId, tenantId)];
    if (!opts.includeArchived) conds.push(isNull(evalDatasets.archivedAt));
    if (opts.targetType) conds.push(eq(evalDatasets.targetType, opts.targetType));

    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalDatasets)
      .where(and(...conds))
      .orderBy(desc(evalDatasets.createdAt));

    const out: EvalDatasetRecord[] = [];
    for (const r of rows) {
      let ver: { datasetSha256: string; itemCount: number } | undefined;
      if (r.activeVersionId) {
        const [v] = await this.dbManager
          .getDb()
          .select({
            datasetSha256: evalDatasetVersions.datasetSha256,
            itemCount: evalDatasetVersions.itemCount,
          })
          .from(evalDatasetVersions)
          .where(eq(evalDatasetVersions.id, r.activeVersionId))
          .limit(1);
        ver = v;
      }
      out.push({
        id: r.id,
        tenantId: r.tenantId,
        slug: r.slug,
        name: r.name,
        description: r.description,
        targetType: r.targetType as EvalTargetType,
        activeVersionId: r.activeVersionId,
        latestVersionNumber: r.latestVersionNumber,
        datasetSha256: ver?.datasetSha256 ?? null,
        itemCount: ver?.itemCount ?? 0,
        createdByUserId: r.createdByUserId,
        createdAt: toIso(r.createdAt) ?? '',
        updatedAt: toIso(r.updatedAt) ?? '',
        archivedAt: toIso(r.archivedAt),
      });
    }
    return paginate(out, opts.limit ?? 25, opts.cursor);
  }

  public async findDatasetById(tenantId: string, datasetId: string): Promise<EvalDatasetRecord | null> {
    if (!this.assertBackend()) {
      const ds = this.memDatasets.get(datasetId);
      if (!ds || ds.tenantId !== tenantId) return null;
      return ds;
    }
    const [r] = await this.dbManager
      .getDb()
      .select()
      .from(evalDatasets)
      .where(and(eq(evalDatasets.id, datasetId), eq(evalDatasets.tenantId, tenantId)))
      .limit(1);
    if (!r) return null;
    let ver: { datasetSha256: string; itemCount: number } | undefined;
    if (r.activeVersionId) {
      const [v] = await this.dbManager
        .getDb()
        .select({
          datasetSha256: evalDatasetVersions.datasetSha256,
          itemCount: evalDatasetVersions.itemCount,
        })
        .from(evalDatasetVersions)
        .where(eq(evalDatasetVersions.id, r.activeVersionId))
        .limit(1);
      ver = v;
    }
    return {
      id: r.id,
      tenantId: r.tenantId,
      slug: r.slug,
      name: r.name,
      description: r.description,
      targetType: r.targetType as EvalTargetType,
      activeVersionId: r.activeVersionId,
      latestVersionNumber: r.latestVersionNumber,
      datasetSha256: ver?.datasetSha256 ?? null,
      itemCount: ver?.itemCount ?? 0,
      createdByUserId: r.createdByUserId,
      createdAt: toIso(r.createdAt) ?? '',
      updatedAt: toIso(r.updatedAt) ?? '',
      archivedAt: toIso(r.archivedAt),
    };
  }

  public async findDatasetBySlug(tenantId: string, slug: string): Promise<EvalDatasetRecord | null> {
    if (!this.assertBackend()) {
      for (const ds of this.memDatasets.values()) {
        if (ds.tenantId === tenantId && ds.slug === slug) return ds;
      }
      return null;
    }
    const [r] = await this.dbManager
      .getDb()
      .select({ id: evalDatasets.id })
      .from(evalDatasets)
      .where(and(eq(evalDatasets.tenantId, tenantId), eq(evalDatasets.slug, slug)))
      .limit(1);
    return r ? this.findDatasetById(tenantId, r.id) : null;
  }

  public async createDatasetWithVersion(input: {
    tenantId: string;
    slug: string;
    name: string;
    description: string | null;
    targetType: EvalTargetType;
    datasetSha256: string;
    notes: string | null;
    createdByUserId: string;
    items: Array<Omit<EvalDatasetItemRecord, 'id' | 'tenantId' | 'datasetId' | 'datasetVersionId' | 'createdAt'>>;
  }): Promise<{ dataset: EvalDatasetRecord; version: EvalDatasetVersionRecord; items: EvalDatasetItemRecord[] }> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const dsId = crypto.randomUUID();
      const verId = crypto.randomUUID();
      const version: EvalDatasetVersionRecord = {
        id: verId,
        tenantId: input.tenantId,
        datasetId: dsId,
        versionNumber: 1,
        schemaVersion: 1,
        datasetSha256: input.datasetSha256,
        itemCount: input.items.length,
        notes: input.notes,
        createdByUserId: input.createdByUserId,
        createdAt: now,
      };
      const items: EvalDatasetItemRecord[] = input.items.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        datasetId: dsId,
        datasetVersionId: verId,
        createdAt: now,
      }));
      const dataset: EvalDatasetRecord = {
        id: dsId,
        tenantId: input.tenantId,
        slug: input.slug,
        name: input.name,
        description: input.description,
        targetType: input.targetType,
        activeVersionId: verId,
        latestVersionNumber: 1,
        datasetSha256: input.datasetSha256,
        itemCount: items.length,
        createdByUserId: input.createdByUserId,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      this.memDatasets.set(dsId, dataset);
      this.memVersions.set(verId, version);
      this.memItems.set(verId, items);
      return { dataset, version, items };
    }

    return this.dbManager.getDb().transaction(async (tx) => {
      const [dsRow] = await tx
        .insert(evalDatasets)
        .values({
          tenantId: input.tenantId,
          slug: input.slug,
          name: input.name,
          description: input.description,
          targetType: input.targetType,
          latestVersionNumber: 1,
          createdByUserId: input.createdByUserId,
        })
        .returning();
      const [verRow] = await tx
        .insert(evalDatasetVersions)
        .values({
          tenantId: input.tenantId,
          datasetId: dsRow!.id,
          versionNumber: 1,
          schemaVersion: 1,
          datasetSha256: input.datasetSha256,
          itemCount: input.items.length,
          notes: input.notes,
          createdByUserId: input.createdByUserId,
        })
        .returning();
      const itemRows = await tx
        .insert(evalDatasetItems)
        .values(
          input.items.map((item) => ({
            tenantId: input.tenantId,
            datasetId: dsRow!.id,
            datasetVersionId: verRow!.id,
            itemIndex: item.itemIndex,
            inputJson: item.inputJson,
            expectedOutputJson: item.expectedOutputJson,
            expectedCitationDocIds: item.expectedCitationDocIds,
            expectedChunkIds: item.expectedChunkIds,
            expectedInsufficientEvidence: item.expectedInsufficientEvidence,
            language: item.language,
            category: item.category,
            tags: item.tags,
            itemSha256: item.itemSha256,
          }))
        )
        .returning();

      await tx
        .update(evalDatasets)
        .set({ activeVersionId: verRow!.id, updatedAt: new Date() })
        .where(eq(evalDatasets.id, dsRow!.id));

      return {
        dataset: {
          id: dsRow!.id,
          tenantId: dsRow!.tenantId,
          slug: dsRow!.slug,
          name: dsRow!.name,
          description: dsRow!.description,
          targetType: dsRow!.targetType as EvalTargetType,
          activeVersionId: verRow!.id,
          latestVersionNumber: 1,
          datasetSha256: verRow!.datasetSha256,
          itemCount: verRow!.itemCount,
          createdByUserId: dsRow!.createdByUserId,
          createdAt: toIso(dsRow!.createdAt) ?? now,
          updatedAt: now,
          archivedAt: null,
        },
        version: {
          id: verRow!.id,
          tenantId: verRow!.tenantId,
          datasetId: verRow!.datasetId,
          versionNumber: verRow!.versionNumber,
          schemaVersion: verRow!.schemaVersion,
          datasetSha256: verRow!.datasetSha256,
          itemCount: verRow!.itemCount,
          notes: verRow!.notes,
          createdByUserId: verRow!.createdByUserId,
          createdAt: toIso(verRow!.createdAt) ?? now,
        },
        items: itemRows.map((r) => ({
          id: r.id,
          tenantId: r.tenantId,
          datasetId: r.datasetId,
          datasetVersionId: r.datasetVersionId,
          itemIndex: r.itemIndex,
          inputJson: (r.inputJson ?? {}) as Record<string, unknown>,
          expectedOutputJson: (r.expectedOutputJson ?? null) as Record<string, unknown> | null,
          expectedCitationDocIds: r.expectedCitationDocIds ?? [],
          expectedChunkIds: r.expectedChunkIds ?? [],
          expectedInsufficientEvidence: r.expectedInsufficientEvidence,
          language: r.language,
          category: r.category,
          tags: r.tags ?? [],
          itemSha256: r.itemSha256,
          createdAt: toIso(r.createdAt) ?? now,
        })),
      };
    });
  }

  public async addDatasetVersion(input: {
    tenantId: string;
    datasetId: string;
    datasetSha256: string;
    notes: string | null;
    createdByUserId: string;
    items: Array<Omit<EvalDatasetItemRecord, 'id' | 'tenantId' | 'datasetId' | 'datasetVersionId' | 'createdAt'>>;
  }): Promise<{ dataset: EvalDatasetRecord; version: EvalDatasetVersionRecord; items: EvalDatasetItemRecord[] }> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const ds = this.memDatasets.get(input.datasetId);
      if (!ds || ds.tenantId !== input.tenantId) {
        throw new Error('Dataset not found');
      }
      const nextVer = ds.latestVersionNumber + 1;
      const verId = crypto.randomUUID();
      const version: EvalDatasetVersionRecord = {
        id: verId,
        tenantId: input.tenantId,
        datasetId: ds.id,
        versionNumber: nextVer,
        schemaVersion: 1,
        datasetSha256: input.datasetSha256,
        itemCount: input.items.length,
        notes: input.notes,
        createdByUserId: input.createdByUserId,
        createdAt: now,
      };
      const items: EvalDatasetItemRecord[] = input.items.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        datasetId: ds.id,
        datasetVersionId: verId,
        createdAt: now,
      }));
      const updated: EvalDatasetRecord = {
        ...ds,
        activeVersionId: verId,
        latestVersionNumber: nextVer,
        datasetSha256: input.datasetSha256,
        itemCount: items.length,
        updatedAt: now,
      };
      this.memDatasets.set(ds.id, updated);
      this.memVersions.set(verId, version);
      this.memItems.set(verId, items);
      return { dataset: updated, version, items };
    }

    return this.dbManager.getDb().transaction(async (tx) => {
      const [dsRow] = await tx
        .select()
        .from(evalDatasets)
        .where(and(eq(evalDatasets.id, input.datasetId), eq(evalDatasets.tenantId, input.tenantId)))
        .limit(1);
      if (!dsRow) throw new Error('Dataset not found');
      const nextVer = dsRow.latestVersionNumber + 1;
      const [verRow] = await tx
        .insert(evalDatasetVersions)
        .values({
          tenantId: input.tenantId,
          datasetId: dsRow.id,
          versionNumber: nextVer,
          schemaVersion: 1,
          datasetSha256: input.datasetSha256,
          itemCount: input.items.length,
          notes: input.notes,
          createdByUserId: input.createdByUserId,
        })
        .returning();
      const itemRows = await tx
        .insert(evalDatasetItems)
        .values(
          input.items.map((item) => ({
            tenantId: input.tenantId,
            datasetId: dsRow.id,
            datasetVersionId: verRow!.id,
            itemIndex: item.itemIndex,
            inputJson: item.inputJson,
            expectedOutputJson: item.expectedOutputJson,
            expectedCitationDocIds: item.expectedCitationDocIds,
            expectedChunkIds: item.expectedChunkIds,
            expectedInsufficientEvidence: item.expectedInsufficientEvidence,
            language: item.language,
            category: item.category,
            tags: item.tags,
            itemSha256: item.itemSha256,
          }))
        )
        .returning();
      await tx
        .update(evalDatasets)
        .set({
          activeVersionId: verRow!.id,
          latestVersionNumber: nextVer,
          updatedAt: new Date(),
        })
        .where(eq(evalDatasets.id, dsRow.id));

      return {
        dataset: {
          id: dsRow.id,
          tenantId: dsRow.tenantId,
          slug: dsRow.slug,
          name: dsRow.name,
          description: dsRow.description,
          targetType: dsRow.targetType as EvalTargetType,
          activeVersionId: verRow!.id,
          latestVersionNumber: nextVer,
          datasetSha256: verRow!.datasetSha256,
          itemCount: verRow!.itemCount,
          createdByUserId: dsRow.createdByUserId,
          createdAt: toIso(dsRow.createdAt) ?? now,
          updatedAt: now,
          archivedAt: toIso(dsRow.archivedAt),
        },
        version: {
          id: verRow!.id,
          tenantId: verRow!.tenantId,
          datasetId: verRow!.datasetId,
          versionNumber: verRow!.versionNumber,
          schemaVersion: verRow!.schemaVersion,
          datasetSha256: verRow!.datasetSha256,
          itemCount: verRow!.itemCount,
          notes: verRow!.notes,
          createdByUserId: verRow!.createdByUserId,
          createdAt: toIso(verRow!.createdAt) ?? now,
        },
        items: itemRows.map((r) => ({
          id: r.id,
          tenantId: r.tenantId,
          datasetId: r.datasetId,
          datasetVersionId: r.datasetVersionId,
          itemIndex: r.itemIndex,
          inputJson: (r.inputJson ?? {}) as Record<string, unknown>,
          expectedOutputJson: (r.expectedOutputJson ?? null) as Record<string, unknown> | null,
          expectedCitationDocIds: r.expectedCitationDocIds ?? [],
          expectedChunkIds: r.expectedChunkIds ?? [],
          expectedInsufficientEvidence: r.expectedInsufficientEvidence,
          language: r.language,
          category: r.category,
          tags: r.tags ?? [],
          itemSha256: r.itemSha256,
          createdAt: toIso(r.createdAt) ?? now,
        })),
      };
    });
  }

  public async listDatasetVersions(
    tenantId: string,
    datasetId: string
  ): Promise<EvalDatasetVersionRecord[]> {
    if (!this.assertBackend()) {
      return Array.from(this.memVersions.values())
        .filter((v) => v.tenantId === tenantId && v.datasetId === datasetId)
        .sort((a, b) => b.versionNumber - a.versionNumber);
    }
    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalDatasetVersions)
      .where(
        and(
          eq(evalDatasetVersions.tenantId, tenantId),
          eq(evalDatasetVersions.datasetId, datasetId)
        )
      )
      .orderBy(desc(evalDatasetVersions.versionNumber));
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      datasetId: r.datasetId,
      versionNumber: r.versionNumber,
      schemaVersion: r.schemaVersion,
      datasetSha256: r.datasetSha256,
      itemCount: r.itemCount,
      notes: r.notes,
      createdByUserId: r.createdByUserId,
      createdAt: toIso(r.createdAt) ?? '',
    }));
  }

  public async findVersionById(
    tenantId: string,
    versionId: string
  ): Promise<EvalDatasetVersionRecord | null> {
    if (!this.assertBackend()) {
      const v = this.memVersions.get(versionId);
      if (!v || v.tenantId !== tenantId) return null;
      return v;
    }
    const [r] = await this.dbManager
      .getDb()
      .select()
      .from(evalDatasetVersions)
      .where(and(eq(evalDatasetVersions.id, versionId), eq(evalDatasetVersions.tenantId, tenantId)))
      .limit(1);
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenantId,
      datasetId: r.datasetId,
      versionNumber: r.versionNumber,
      schemaVersion: r.schemaVersion,
      datasetSha256: r.datasetSha256,
      itemCount: r.itemCount,
      notes: r.notes,
      createdByUserId: r.createdByUserId,
      createdAt: toIso(r.createdAt) ?? '',
    };
  }

  public async getVersionItems(
    tenantId: string,
    versionId: string
  ): Promise<EvalDatasetItemRecord[]> {
    if (!this.assertBackend()) {
      return (this.memItems.get(versionId) ?? [])
        .filter((i) => i.tenantId === tenantId)
        .sort((a, b) => a.itemIndex - b.itemIndex);
    }
    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalDatasetItems)
      .where(
        and(
          eq(evalDatasetItems.tenantId, tenantId),
          eq(evalDatasetItems.datasetVersionId, versionId)
        )
      )
      .orderBy(evalDatasetItems.itemIndex);
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      datasetId: r.datasetId,
      datasetVersionId: r.datasetVersionId,
      itemIndex: r.itemIndex,
      inputJson: (r.inputJson ?? {}) as Record<string, unknown>,
      expectedOutputJson: (r.expectedOutputJson ?? null) as Record<string, unknown> | null,
      expectedCitationDocIds: r.expectedCitationDocIds ?? [],
      expectedChunkIds: r.expectedChunkIds ?? [],
      expectedInsufficientEvidence: r.expectedInsufficientEvidence,
      language: r.language,
      category: r.category,
      tags: r.tags ?? [],
      itemSha256: r.itemSha256,
      createdAt: toIso(r.createdAt) ?? '',
    }));
  }

  public async archiveDataset(tenantId: string, datasetId: string): Promise<EvalDatasetRecord | null> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const ds = this.memDatasets.get(datasetId);
      if (!ds || ds.tenantId !== tenantId) return null;
      const updated = { ...ds, archivedAt: now, updatedAt: now };
      this.memDatasets.set(datasetId, updated);
      return updated;
    }
    await this.dbManager
      .getDb()
      .update(evalDatasets)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(evalDatasets.id, datasetId), eq(evalDatasets.tenantId, tenantId)));
    return this.findDatasetById(tenantId, datasetId);
  }

  // ---- Runs & Append-Only Results ----

  public async createRun(input: Omit<EvalRunRecord, 'id' | 'createdAt'>): Promise<EvalRunRecord> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const record: EvalRunRecord = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: now,
      };
      this.memRuns.set(record.id, record);
      this.memResults.set(record.id, []);
      return record;
    }
    const [row] = await this.dbManager
      .getDb()
      .insert(evalRuns)
      .values({
        tenantId: input.tenantId,
        datasetId: input.datasetId,
        datasetVersionId: input.datasetVersionId,
        datasetSha256: input.datasetSha256,
        baselineId: input.baselineId,
        baselineRunId: input.baselineRunId,
        targetType: input.targetType,
        targetConfigJson: input.targetConfigJson,
        reproducibilityJson: input.reproducibilityJson,
        judgeEnabled: input.judgeEnabled,
        judgeModel: input.judgeModel,
        judgePromptVersion: input.judgePromptVersion,
        judgeConfigJson: input.judgeConfigJson,
        status: input.status,
        gateStatus: input.gateStatus,
        budgetUsdCap: input.budgetUsdCap.toFixed(6),
        tokenBudget: input.tokenBudget,
        costUsdTotal: input.costUsdTotal.toFixed(6),
        tokenTotal: input.tokenTotal,
        summaryMetricsJson: input.summaryMetricsJson,
        regressionDetected: input.regressionDetected,
        cancelRequested: input.cancelRequested,
        errorRedacted: input.errorRedacted,
        createdByUserId: input.createdByUserId,
        startedAt: input.startedAt ? new Date(input.startedAt) : null,
        completedAt: input.completedAt ? new Date(input.completedAt) : null,
      })
      .returning();
    return this.mapRunRow(row!);
  }

  private mapRunRow(r: typeof evalRuns.$inferSelect): EvalRunRecord {
    return {
      id: r.id,
      tenantId: r.tenantId,
      datasetId: r.datasetId,
      datasetVersionId: r.datasetVersionId,
      datasetSha256: r.datasetSha256,
      baselineId: r.baselineId,
      baselineRunId: r.baselineRunId,
      targetType: r.targetType as EvalTargetType,
      targetConfigJson: (r.targetConfigJson ?? {}) as Record<string, unknown>,
      reproducibilityJson: r.reproducibilityJson as EvalRunRecord['reproducibilityJson'],
      judgeEnabled: r.judgeEnabled,
      judgeModel: r.judgeModel,
      judgePromptVersion: r.judgePromptVersion,
      judgeConfigJson: (r.judgeConfigJson ?? null) as Record<string, unknown> | null,
      status: r.status as EvalRunStatus,
      gateStatus: r.gateStatus as EvalGateStatus,
      budgetUsdCap: Number(r.budgetUsdCap),
      tokenBudget: r.tokenBudget,
      costUsdTotal: Number(r.costUsdTotal),
      tokenTotal: r.tokenTotal,
      summaryMetricsJson: (r.summaryMetricsJson ?? null) as EvalSummaryMetrics | null,
      regressionDetected: r.regressionDetected,
      cancelRequested: r.cancelRequested,
      errorRedacted: r.errorRedacted,
      createdByUserId: r.createdByUserId,
      startedAt: toIso(r.startedAt),
      completedAt: toIso(r.completedAt),
      createdAt: toIso(r.createdAt) ?? '',
    };
  }

  public async findRunById(tenantId: string, runId: string): Promise<EvalRunRecord | null> {
    if (!this.assertBackend()) {
      const r = this.memRuns.get(runId);
      if (!r || r.tenantId !== tenantId) return null;
      return r;
    }
    const [row] = await this.dbManager
      .getDb()
      .select()
      .from(evalRuns)
      .where(and(eq(evalRuns.id, runId), eq(evalRuns.tenantId, tenantId)))
      .limit(1);
    return row ? this.mapRunRow(row) : null;
  }

  public async listRuns(
    tenantId: string,
    opts: { datasetId?: string; status?: EvalRunStatus; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalRunRecord>> {
    if (!this.assertBackend()) {
      const rows = Array.from(this.memRuns.values())
        .filter((r) => r.tenantId === tenantId)
        .filter((r) => !opts.datasetId || r.datasetId === opts.datasetId)
        .filter((r) => !opts.status || r.status === opts.status)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return paginate(rows, opts.limit ?? 25, opts.cursor);
    }
    const conds = [eq(evalRuns.tenantId, tenantId)];
    if (opts.datasetId) conds.push(eq(evalRuns.datasetId, opts.datasetId));
    if (opts.status) conds.push(eq(evalRuns.status, opts.status));
    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalRuns)
      .where(and(...conds))
      .orderBy(desc(evalRuns.createdAt));
    return paginate(
      rows.map((r) => this.mapRunRow(r)),
      opts.limit ?? 25,
      opts.cursor
    );
  }

  public async updateRun(
    tenantId: string,
    runId: string,
    patch: Partial<
      Pick<
        EvalRunRecord,
        | 'status'
        | 'gateStatus'
        | 'costUsdTotal'
        | 'tokenTotal'
        | 'summaryMetricsJson'
        | 'regressionDetected'
        | 'cancelRequested'
        | 'errorRedacted'
        | 'startedAt'
        | 'completedAt'
      >
    >
  ): Promise<EvalRunRecord | null> {
    if (!this.assertBackend()) {
      const r = this.memRuns.get(runId);
      if (!r || r.tenantId !== tenantId) return null;
      const updated = { ...r, ...patch };
      this.memRuns.set(runId, updated);
      return updated;
    }
    const setVals: Record<string, unknown> = {};
    if (patch.status !== undefined) setVals.status = patch.status;
    if (patch.gateStatus !== undefined) setVals.gateStatus = patch.gateStatus;
    if (patch.costUsdTotal !== undefined) setVals.costUsdTotal = patch.costUsdTotal.toFixed(6);
    if (patch.tokenTotal !== undefined) setVals.tokenTotal = patch.tokenTotal;
    if (patch.summaryMetricsJson !== undefined) setVals.summaryMetricsJson = patch.summaryMetricsJson;
    if (patch.regressionDetected !== undefined) setVals.regressionDetected = patch.regressionDetected;
    if (patch.cancelRequested !== undefined) setVals.cancelRequested = patch.cancelRequested;
    if (patch.errorRedacted !== undefined) setVals.errorRedacted = patch.errorRedacted;
    if (patch.startedAt !== undefined) setVals.startedAt = patch.startedAt ? new Date(patch.startedAt) : null;
    if (patch.completedAt !== undefined) {
      setVals.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
    }
    if (Object.keys(setVals).length > 0) {
      await this.dbManager
        .getDb()
        .update(evalRuns)
        .set(setVals)
        .where(and(eq(evalRuns.id, runId), eq(evalRuns.tenantId, tenantId)));
    }
    return this.findRunById(tenantId, runId);
  }

  public async appendResult(
    input: Omit<EvalResultRecord, 'id' | 'createdAt'>
  ): Promise<EvalResultRecord> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const rec: EvalResultRecord = { ...input, id: crypto.randomUUID(), createdAt: now };
      const list = this.memResults.get(input.evalRunId) ?? [];
      list.push(rec);
      this.memResults.set(input.evalRunId, list);
      return rec;
    }
    const [row] = await this.dbManager
      .getDb()
      .insert(evalResults)
      .values({
        tenantId: input.tenantId,
        evalRunId: input.evalRunId,
        datasetItemId: input.datasetItemId,
        itemIndex: input.itemIndex,
        outputRedactedJson: input.outputRedactedJson,
        deterministicMetricsJson: input.deterministicMetrics,
        judgeMetricsJson: input.judgeMetrics,
        citedHandles: input.citedHandles,
        invalidCitationHandles: input.invalidCitationHandles,
        latencyMs: input.latencyMs,
        tokensUsed: input.tokensUsed,
        costUsd: input.costUsd.toFixed(6),
        status: input.status,
        errorRedacted: input.errorRedacted,
      })
      .returning();
    return {
      id: row!.id,
      tenantId: row!.tenantId,
      evalRunId: row!.evalRunId,
      datasetItemId: row!.datasetItemId,
      itemIndex: row!.itemIndex,
      outputRedactedJson: (row!.outputRedactedJson ?? null) as Record<string, unknown> | null,
      deterministicMetrics: row!.deterministicMetricsJson as EvalResultRecord['deterministicMetrics'],
      judgeMetrics: (row!.judgeMetricsJson ?? null) as EvalResultRecord['judgeMetrics'],
      citedHandles: row!.citedHandles ?? [],
      invalidCitationHandles: row!.invalidCitationHandles ?? [],
      latencyMs: row!.latencyMs,
      tokensUsed: row!.tokensUsed,
      costUsd: Number(row!.costUsd),
      status: row!.status as EvalResultRecord['status'],
      errorRedacted: row!.errorRedacted,
      createdAt: toIso(row!.createdAt) ?? now,
    };
  }

  public async listResults(
    tenantId: string,
    runId: string,
    opts: { status?: EvalResultRecord['status']; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalResultRecord>> {
    if (!this.assertBackend()) {
      const list = (this.memResults.get(runId) ?? [])
        .filter((r) => r.tenantId === tenantId)
        .filter((r) => !opts.status || r.status === opts.status)
        .sort((a, b) => a.itemIndex - b.itemIndex);
      return paginate(list, opts.limit ?? 50, opts.cursor);
    }
    const conds = [eq(evalResults.tenantId, tenantId), eq(evalResults.evalRunId, runId)];
    if (opts.status) conds.push(eq(evalResults.status, opts.status));
    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalResults)
      .where(and(...conds))
      .orderBy(evalResults.itemIndex);
    return paginate(
      rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        evalRunId: row.evalRunId,
        datasetItemId: row.datasetItemId,
        itemIndex: row.itemIndex,
        outputRedactedJson: (row.outputRedactedJson ?? null) as Record<string, unknown> | null,
        deterministicMetrics: row.deterministicMetricsJson as EvalResultRecord['deterministicMetrics'],
        judgeMetrics: (row.judgeMetricsJson ?? null) as EvalResultRecord['judgeMetrics'],
        citedHandles: row.citedHandles ?? [],
        invalidCitationHandles: row.invalidCitationHandles ?? [],
        latencyMs: row.latencyMs,
        tokensUsed: row.tokensUsed,
        costUsd: Number(row.costUsd),
        status: row.status as EvalResultRecord['status'],
        errorRedacted: row.errorRedacted,
        createdAt: toIso(row.createdAt) ?? '',
      })),
      opts.limit ?? 50,
      opts.cursor
    );
  }

  // ---- Human-Approved Baselines ----

  public async listBaselines(
    tenantId: string,
    opts: { datasetId?: string; targetType?: EvalTargetType }
  ): Promise<EvalBaselineRecord[]> {
    if (!this.assertBackend()) {
      return Array.from(this.memBaselines.values())
        .filter((b) => b.tenantId === tenantId)
        .filter((b) => !opts.datasetId || b.datasetId === opts.datasetId)
        .filter((b) => !opts.targetType || b.targetType === opts.targetType)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const conds = [eq(evalBaselines.tenantId, tenantId)];
    if (opts.datasetId) conds.push(eq(evalBaselines.datasetId, opts.datasetId));
    if (opts.targetType) conds.push(eq(evalBaselines.targetType, opts.targetType));
    const rows = await this.dbManager
      .getDb()
      .select()
      .from(evalBaselines)
      .where(and(...conds))
      .orderBy(desc(evalBaselines.createdAt));
    return rows.map((r) => this.mapBaselineRow(r));
  }

  private mapBaselineRow(r: typeof evalBaselines.$inferSelect): EvalBaselineRecord {
    return {
      id: r.id,
      tenantId: r.tenantId,
      datasetId: r.datasetId,
      datasetSha256: r.datasetSha256,
      targetType: r.targetType as EvalTargetType,
      name: r.name,
      versionNumber: r.versionNumber,
      evalRunId: r.evalRunId,
      isActive: r.isActive,
      thresholds: (r.thresholdsJson ?? {}) as EvalRegressionThresholds,
      summaryMetrics: r.summaryMetricsJson as EvalSummaryMetrics,
      notes: r.notes,
      approvedByUserId: r.approvedByUserId,
      approvedAt: toIso(r.approvedAt) ?? '',
      createdAt: toIso(r.createdAt) ?? '',
    };
  }

  public async findBaselineById(tenantId: string, baselineId: string): Promise<EvalBaselineRecord | null> {
    if (!this.assertBackend()) {
      const b = this.memBaselines.get(baselineId);
      if (!b || b.tenantId !== tenantId) return null;
      return b;
    }
    const [row] = await this.dbManager
      .getDb()
      .select()
      .from(evalBaselines)
      .where(and(eq(evalBaselines.id, baselineId), eq(evalBaselines.tenantId, tenantId)))
      .limit(1);
    return row ? this.mapBaselineRow(row) : null;
  }

  public async createBaseline(input: {
    tenantId: string;
    datasetId: string;
    datasetSha256: string;
    targetType: EvalTargetType;
    name: string;
    evalRunId: string;
    activate: boolean;
    thresholds: EvalRegressionThresholds;
    summaryMetrics: EvalSummaryMetrics;
    notes: string | null;
    approvedByUserId: string;
  }): Promise<EvalBaselineRecord> {
    const now = new Date().toISOString();
    if (!this.assertBackend()) {
      const existing = Array.from(this.memBaselines.values()).filter(
        (b) =>
          b.tenantId === input.tenantId &&
          b.datasetId === input.datasetId &&
          b.targetType === input.targetType
      );
      const versionNumber = existing.reduce((max, b) => Math.max(max, b.versionNumber), 0) + 1;
      if (input.activate) {
        for (const b of existing) {
          this.memBaselines.set(b.id, { ...b, isActive: false });
        }
      }
      const record: EvalBaselineRecord = {
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        datasetId: input.datasetId,
        datasetSha256: input.datasetSha256,
        targetType: input.targetType,
        name: input.name,
        versionNumber,
        evalRunId: input.evalRunId,
        isActive: input.activate,
        thresholds: input.thresholds,
        summaryMetrics: input.summaryMetrics,
        notes: input.notes,
        approvedByUserId: input.approvedByUserId,
        approvedAt: now,
        createdAt: now,
      };
      this.memBaselines.set(record.id, record);
      return record;
    }

    return this.dbManager.getDb().transaction(async (tx) => {
      const [maxRow] = await tx
        .select({ maxVer: sql<number>`COALESCE(MAX(${evalBaselines.versionNumber}), 0)` })
        .from(evalBaselines)
        .where(
          and(
            eq(evalBaselines.tenantId, input.tenantId),
            eq(evalBaselines.datasetId, input.datasetId),
            eq(evalBaselines.targetType, input.targetType)
          )
        );
      const nextVer = Number(maxRow?.maxVer ?? 0) + 1;
      if (input.activate) {
        await tx
          .update(evalBaselines)
          .set({ isActive: false })
          .where(
            and(
              eq(evalBaselines.tenantId, input.tenantId),
              eq(evalBaselines.datasetId, input.datasetId),
              eq(evalBaselines.targetType, input.targetType),
              eq(evalBaselines.isActive, true)
            )
          );
      }
      const [row] = await tx
        .insert(evalBaselines)
        .values({
          tenantId: input.tenantId,
          datasetId: input.datasetId,
          datasetSha256: input.datasetSha256,
          targetType: input.targetType,
          name: input.name,
          versionNumber: nextVer,
          evalRunId: input.evalRunId,
          isActive: input.activate,
          thresholdsJson: input.thresholds,
          summaryMetricsJson: input.summaryMetrics,
          notes: input.notes,
          approvedByUserId: input.approvedByUserId,
          approvedByIsAgent: false,
          approvedAt: new Date(),
        })
        .returning();
      return this.mapBaselineRow(row!);
    });
  }

  public async activateBaseline(
    tenantId: string,
    baselineId: string
  ): Promise<EvalBaselineRecord | null> {
    if (!this.assertBackend()) {
      const target = this.memBaselines.get(baselineId);
      if (!target || target.tenantId !== tenantId) return null;
      for (const b of this.memBaselines.values()) {
        if (
          b.tenantId === tenantId &&
          b.datasetId === target.datasetId &&
          b.targetType === target.targetType
        ) {
          this.memBaselines.set(b.id, { ...b, isActive: b.id === baselineId });
        }
      }
      return this.memBaselines.get(baselineId) ?? null;
    }

    return this.dbManager.getDb().transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(evalBaselines)
        .where(and(eq(evalBaselines.id, baselineId), eq(evalBaselines.tenantId, tenantId)))
        .limit(1);
      if (!target) return null;
      await tx
        .update(evalBaselines)
        .set({ isActive: false })
        .where(
          and(
            eq(evalBaselines.tenantId, tenantId),
            eq(evalBaselines.datasetId, target.datasetId),
            eq(evalBaselines.targetType, target.targetType),
            eq(evalBaselines.isActive, true)
          )
        );
      await tx
        .update(evalBaselines)
        .set({ isActive: true })
        .where(eq(evalBaselines.id, baselineId));
      const [updated] = await tx
        .select()
        .from(evalBaselines)
        .where(eq(evalBaselines.id, baselineId))
        .limit(1);
      return updated ? this.mapBaselineRow(updated) : null;
    });
  }
}
