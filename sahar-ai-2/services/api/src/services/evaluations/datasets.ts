import type {
  EvalCursorPage,
  EvalDatasetItemInput,
  EvalDatasetItemRecord,
  EvalDatasetRecord,
  EvalDatasetVersionRecord,
  EvalTargetType,
  PlatformRole,
} from '@sahar-ai/contracts';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors.js';
import type { KnowledgeAuditService } from '../knowledge/index.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { EvalStore } from './store.js';

export const MAX_EVAL_DATASET_ITEMS = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_LANGS = new Set(['uz', 'ru', 'en', 'multi']);

export interface EvalActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId: string | null;
}

export interface NormalizedDatasetItem {
  itemIndex: number;
  inputJson: Record<string, unknown>;
  expectedOutputJson: Record<string, unknown> | null;
  expectedCitationDocIds: string[];
  expectedChunkIds: string[];
  expectedInsufficientEvidence: boolean;
  language: string;
  category: string | null;
  tags: string[];
  itemSha256: string;
}

function sanitizeJsonObject(value: unknown, fieldName: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError(`${fieldName} must be a JSON object.`);
  }
  return redactMcpSecrets(value) as Record<string, unknown>;
}

function normalizeUuidList(list: string[] | undefined, fieldName: string): string[] {
  if (!list || list.length === 0) return [];
  if (list.length > 50) {
    throw new ValidationError(`${fieldName} may contain at most 50 UUIDs per item.`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const id = raw.trim().toLowerCase();
    if (!UUID_RE.test(id)) {
      throw new ValidationError(`Invalid UUID in ${fieldName}: ${raw}`);
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function normalizeTags(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags.slice(0, 20)) {
    const cleaned = raw.trim().toLowerCase().slice(0, 64);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

/**
 * Validates, redacts, and hashes evaluation dataset items deterministically.
 * Uses canonical JSON SHA-256 so PostgreSQL JSONB key reordering never changes hashes.
 */
export function normalizeAndHashDatasetItems(rawItems: EvalDatasetItemInput[]): {
  items: NormalizedDatasetItem[];
  datasetSha256: string;
} {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ValidationError('Evaluation dataset must contain at least 1 item.');
  }
  if (rawItems.length > MAX_EVAL_DATASET_ITEMS) {
    throw new ValidationError(
      `Evaluation dataset exceeds maximum size of ${MAX_EVAL_DATASET_ITEMS} items.`
    );
  }

  const items: NormalizedDatasetItem[] = rawItems.map((raw, idx) => {
    const inputJson = sanitizeJsonObject(raw.input, `items[${idx}].input`);
    const expectedOutputJson =
      raw.expectedOutput !== undefined && raw.expectedOutput !== null
        ? sanitizeJsonObject(raw.expectedOutput, `items[${idx}].expectedOutput`)
        : null;
    const expectedCitationDocIds = normalizeUuidList(
      raw.expectedCitationDocIds,
      `items[${idx}].expectedCitationDocIds`
    );
    const expectedChunkIds = normalizeUuidList(
      raw.expectedChunkIds,
      `items[${idx}].expectedChunkIds`
    );
    const expectedInsufficientEvidence = Boolean(raw.expectedInsufficientEvidence);
    const language = raw.language && VALID_LANGS.has(raw.language) ? raw.language : 'en';
    const category = raw.category ? raw.category.trim().slice(0, 80) : null;
    const tags = normalizeTags(raw.tags);

    const itemSha256 = computeCanonicalSha256({
      itemIndex: idx,
      inputJson,
      expectedOutputJson,
      expectedCitationDocIds: [...expectedCitationDocIds].sort(),
      expectedChunkIds: [...expectedChunkIds].sort(),
      expectedInsufficientEvidence,
      language,
      category,
      tags: [...tags].sort(),
    });

    return {
      itemIndex: idx,
      inputJson,
      expectedOutputJson,
      expectedCitationDocIds,
      expectedChunkIds,
      expectedInsufficientEvidence,
      language,
      category,
      tags,
      itemSha256,
    };
  });

  const datasetSha256 = computeCanonicalSha256({
    schemaVersion: 1,
    itemCount: items.length,
    itemHashes: items.map((i) => i.itemSha256),
  });

  return { items, datasetSha256 };
}

export interface EvalDatasetExportBundle {
  schemaVersion: 1;
  exportedAt: string;
  name: string;
  slug: string;
  description: string | null;
  targetType: EvalTargetType;
  versionNumber: number;
  datasetSha256: string;
  itemCount: number;
  items: EvalDatasetItemInput[];
}

export class EvalDatasetService {
  private readonly store: EvalStore;
  private readonly audit: KnowledgeAuditService;

  constructor(deps: { store: EvalStore; audit: KnowledgeAuditService }) {
    this.store = deps.store;
    this.audit = deps.audit;
  }

  public async listDatasets(
    actor: EvalActorContext,
    opts: { targetType?: EvalTargetType; includeArchived?: boolean; limit?: number; cursor?: string }
  ): Promise<EvalCursorPage<EvalDatasetRecord>> {
    return this.store.listDatasets(actor.tenantId, opts);
  }

  public async createDataset(
    actor: EvalActorContext,
    input: {
      slug: string;
      name: string;
      description?: string | null;
      targetType: EvalTargetType;
      notes?: string | null;
      items: EvalDatasetItemInput[];
    }
  ): Promise<{
    dataset: EvalDatasetRecord;
    version: EvalDatasetVersionRecord;
    items: EvalDatasetItemRecord[];
  }> {
    const slug = input.slug.trim().toLowerCase();
    const existing = await this.store.findDatasetBySlug(actor.tenantId, slug);
    if (existing) {
      throw new ConflictError(`Evaluation dataset with slug "${slug}" already exists in this tenant.`);
    }

    const { items, datasetSha256 } = normalizeAndHashDatasetItems(input.items);
    const created = await this.store.createDatasetWithVersion({
      tenantId: actor.tenantId,
      slug,
      name: input.name.trim(),
      description: input.description?.trim() ?? null,
      targetType: input.targetType,
      datasetSha256,
      notes: input.notes?.trim() ?? null,
      createdByUserId: actor.userId,
      items,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.dataset_created',
      resourceType: 'eval_dataset',
      resourceId: created.dataset.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        slug,
        targetType: input.targetType,
        versionNumber: 1,
        itemCount: items.length,
        datasetSha256,
      },
    });

    return created;
  }

  public async getDatasetDetail(
    actor: EvalActorContext,
    datasetId: string,
    opts?: { includeItems?: boolean; versionId?: string }
  ): Promise<{
    dataset: EvalDatasetRecord;
    version: EvalDatasetVersionRecord | null;
    items?: EvalDatasetItemRecord[];
  }> {
    const dataset = await this.store.findDatasetById(actor.tenantId, datasetId);
    if (!dataset) {
      throw new NotFoundError('Evaluation dataset not found.');
    }
    const targetVerId = opts?.versionId ?? dataset.activeVersionId;
    const version = targetVerId
      ? await this.store.findVersionById(actor.tenantId, targetVerId)
      : null;
    if (opts?.versionId && (!version || version.datasetId !== dataset.id)) {
      throw new NotFoundError('Evaluation dataset version not found.');
    }
    const items =
      opts?.includeItems && version
        ? await this.store.getVersionItems(actor.tenantId, version.id)
        : undefined;
    return { dataset, version, ...(items ? { items } : {}) };
  }

  public async listVersions(
    actor: EvalActorContext,
    datasetId: string
  ): Promise<EvalDatasetVersionRecord[]> {
    const dataset = await this.store.findDatasetById(actor.tenantId, datasetId);
    if (!dataset) throw new NotFoundError('Evaluation dataset not found.');
    return this.store.listDatasetVersions(actor.tenantId, datasetId);
  }

  public async createNewVersion(
    actor: EvalActorContext,
    datasetId: string,
    input: { items: EvalDatasetItemInput[]; notes?: string | null }
  ): Promise<{
    dataset: EvalDatasetRecord;
    version: EvalDatasetVersionRecord;
    items: EvalDatasetItemRecord[];
  }> {
    const dataset = await this.store.findDatasetById(actor.tenantId, datasetId);
    if (!dataset) throw new NotFoundError('Evaluation dataset not found.');
    if (dataset.archivedAt) {
      throw new ConflictError('Cannot add versions to an archived dataset.');
    }

    const { items, datasetSha256 } = normalizeAndHashDatasetItems(input.items);
    const created = await this.store.addDatasetVersion({
      tenantId: actor.tenantId,
      datasetId,
      datasetSha256,
      notes: input.notes?.trim() ?? null,
      createdByUserId: actor.userId,
      items,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.dataset_version_created',
      resourceType: 'eval_dataset',
      resourceId: datasetId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        versionNumber: created.version.versionNumber,
        itemCount: items.length,
        datasetSha256,
      },
    });

    return created;
  }

  public async archiveDataset(
    actor: EvalActorContext,
    datasetId: string
  ): Promise<EvalDatasetRecord> {
    const existing = await this.store.findDatasetById(actor.tenantId, datasetId);
    if (!existing) throw new NotFoundError('Evaluation dataset not found.');
    const archived = await this.store.archiveDataset(actor.tenantId, datasetId);
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'eval.dataset_archived',
      resourceType: 'eval_dataset',
      resourceId: datasetId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { slug: existing.slug },
    });
    return archived!;
  }

  /**
   * Exports a portable dataset bundle stripped of tenant IDs, user IDs, and internal row IDs.
   */
  public async exportDataset(
    actor: EvalActorContext,
    datasetId: string,
    versionId?: string
  ): Promise<EvalDatasetExportBundle> {
    const detail = await this.getDatasetDetail(actor, datasetId, {
      includeItems: true,
      versionId,
    });
    if (!detail.version || !detail.items) {
      throw new NotFoundError('Dataset version has no items to export.');
    }
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      name: detail.dataset.name,
      slug: detail.dataset.slug,
      description: detail.dataset.description,
      targetType: detail.dataset.targetType,
      versionNumber: detail.version.versionNumber,
      datasetSha256: detail.version.datasetSha256,
      itemCount: detail.version.itemCount,
      items: detail.items.map((item) => ({
        input: item.inputJson,
        expectedOutput: item.expectedOutputJson,
        expectedCitationDocIds: item.expectedCitationDocIds,
        expectedChunkIds: item.expectedChunkIds,
        expectedInsufficientEvidence: item.expectedInsufficientEvidence,
        language: (VALID_LANGS.has(item.language) ? item.language : 'en') as EvalDatasetItemInput['language'],
        category: item.category,
        tags: item.tags,
      })),
    };
  }

  /**
   * Imports a portable dataset bundle, verifying canonical SHA-256 digest if supplied
   * and creating a fresh immutable version inside the caller's tenant.
   */
  public async importDataset(
    actor: EvalActorContext,
    input: {
      slug: string;
      name: string;
      description?: string | null;
      targetType: EvalTargetType;
      expectedSha256?: string | null;
      items: EvalDatasetItemInput[];
      notes?: string | null;
    }
  ): Promise<{
    dataset: EvalDatasetRecord;
    version: EvalDatasetVersionRecord;
    items: EvalDatasetItemRecord[];
  }> {
    const { datasetSha256 } = normalizeAndHashDatasetItems(input.items);
    if (input.expectedSha256 && input.expectedSha256.toLowerCase() !== datasetSha256) {
      throw new ConflictError(
        `Imported dataset SHA-256 mismatch: expected ${input.expectedSha256}, computed ${datasetSha256}.`
      );
    }
    return this.createDataset(actor, {
      slug: input.slug,
      name: input.name,
      description: input.description,
      targetType: input.targetType,
      notes: input.notes ?? 'Imported bundle',
      items: input.items,
    });
  }
}
