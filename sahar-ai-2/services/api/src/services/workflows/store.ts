import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, lte } from 'drizzle-orm';
import type {
  WorkflowCheckpointRecord,
  WorkflowCursorPage,
  WorkflowDefinition,
  WorkflowNodeRunRecord,
  WorkflowNodeRunStatus,
  WorkflowNodeType,
  WorkflowRecord,
  WorkflowRunEventRecord,
  WorkflowRunRecord,
  WorkflowRunStatus,
  WorkflowStatus,
  WorkflowTriggerConfig,
  WorkflowTriggerType,
  WorkflowValidationResult,
  WorkflowVersionRecord,
  WorkflowVersionStatus,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import {
  workflowCheckpoints,
  workflowNodeRuns,
  workflowRunEvents,
  workflowRuns,
  workflowVersions,
  workflows,
} from '../../db/schema.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';

export function computeWorkflowDefinitionSha256(definition: WorkflowDefinition): string {
  return computeCanonicalSha256(definition);
}

export function computeCheckpointSha256(payload: {
  workflowRunId: string;
  sequenceNumber: number;
  completedNodeIds: string[];
  skippedNodeIds: string[];
  pendingNodeId: string | null;
  nodeOutputsRedactedJson: Record<string, Record<string, unknown>>;
}): string {
  return computeCanonicalSha256({
    workflowRunId: payload.workflowRunId,
    sequenceNumber: payload.sequenceNumber,
    completedNodeIds: [...payload.completedNodeIds].sort(),
    skippedNodeIds: [...payload.skippedNodeIds].sort(),
    pendingNodeId: payload.pendingNodeId,
    nodeOutputsRedactedJson: payload.nodeOutputsRedactedJson,
  });
}

function encodeCursor(createdAtIso: string, id: string): string {
  return Buffer.from(JSON.stringify({ c: createdAtIso, id }), 'utf8').toString('base64url');
}

function decodeCursor(raw?: string): { c: string; id: string } | null {
  if (!raw || raw.trim() === '') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      c?: unknown;
      id?: unknown;
    };
    if (typeof parsed.c !== 'string' || typeof parsed.id !== 'string') {
      throw new Error('Malformed cursor');
    }
    return { c: parsed.c, id: parsed.id };
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function mapWorkflowRow(row: typeof workflows.$inferSelect): WorkflowRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    slug: row.slug,
    name: row.name,
    description: row.description,
    status: row.status as WorkflowStatus,
    activeVersionId: row.activeVersionId,
    latestVersionNumber: row.latestVersionNumber,
    isEnabled: row.isEnabled,
    triggersEnabled: row.triggersEnabled,
    requiresApprovalForWrites: row.requiresApprovalForWrites,
    sourceTemplateVersionId: row.sourceTemplateVersionId,
    createdByUserId: row.createdByUserId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
  };
}

function mapVersionRow(row: typeof workflowVersions.$inferSelect): WorkflowVersionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    workflowId: row.workflowId,
    versionNumber: row.versionNumber,
    status: row.status as WorkflowVersionStatus,
    schemaVersion: row.schemaVersion,
    definitionJson: row.definitionJson as WorkflowDefinition,
    inputSchemaJson: (row.inputSchemaJson ?? null) as Record<string, unknown> | null,
    definitionSha256: row.definitionSha256,
    triggerConfigJson: (row.triggerConfigJson ?? { type: 'manual' }) as WorkflowTriggerConfig,
    validationJson: (row.validationJson ?? null) as WorkflowValidationResult | null,
    createdByUserId: row.createdByUserId,
    publishedByUserId: row.publishedByUserId,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  };
}

function mapRunRow(row: typeof workflowRuns.$inferSelect): WorkflowRunRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    workflowId: row.workflowId,
    workflowVersionId: row.workflowVersionId,
    workflowVersionNumber: row.workflowVersionNumber,
    definitionSha256: row.definitionSha256,
    triggerType: row.triggerType as WorkflowTriggerType,
    triggerEventId: row.triggerEventId,
    idempotencyKey: row.idempotencyKey,
    status: row.status as WorkflowRunStatus,
    currentNodeId: row.currentNodeId,
    initiatedByUserId: row.initiatedByUserId,
    initiatedByRole: row.initiatedByRole,
    inputJson: (row.inputJson ?? {}) as Record<string, unknown>,
    outputJson: (row.outputJson ?? null) as Record<string, unknown> | null,
    errorCode: row.errorCode,
    errorMessageRedacted: row.errorMessageRedacted,
    leaseOwner: row.leaseOwner,
    leaseExpiresAt: row.leaseExpiresAt ? row.leaseExpiresAt.toISOString() : null,
    maxDurationMs: row.maxDurationMs,
    budgetUsdCap: row.budgetUsdCap !== null ? toNum(row.budgetUsdCap) : null,
    costUsdTotal: toNum(row.costUsdTotal),
    pendingApprovalRequestId: row.pendingApprovalRequestId,
    cancelRequested: row.cancelRequested,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapNodeRunRow(row: typeof workflowNodeRuns.$inferSelect): WorkflowNodeRunRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    workflowRunId: row.workflowRunId,
    nodeId: row.nodeId,
    nodeType: row.nodeType as WorkflowNodeType,
    attempt: row.attempt,
    status: row.status as WorkflowNodeRunStatus,
    inputRedactedJson: (row.inputRedactedJson ?? null) as Record<string, unknown> | null,
    outputRedactedJson: (row.outputRedactedJson ?? null) as Record<string, unknown> | null,
    linkedAgentRunId: row.linkedAgentRunId,
    linkedMcpExecutionId: row.linkedMcpExecutionId,
    linkedApprovalRequestId: row.linkedApprovalRequestId,
    errorCode: row.errorCode,
    errorMessageRedacted: row.errorMessageRedacted,
    latencyMs: row.latencyMs,
    costUsd: toNum(row.costUsd),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapCheckpointRow(row: typeof workflowCheckpoints.$inferSelect): WorkflowCheckpointRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    workflowRunId: row.workflowRunId,
    sequenceNumber: row.sequenceNumber,
    completedNodeIds: row.completedNodeIds,
    skippedNodeIds: row.skippedNodeIds,
    pendingNodeId: row.pendingNodeId,
    nodeOutputsRedactedJson: (row.nodeOutputsRedactedJson ?? {}) as Record<
      string,
      Record<string, unknown>
    >,
    checkpointSha256: row.checkpointSha256,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapEventRow(row: typeof workflowRunEvents.$inferSelect): WorkflowRunEventRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    workflowRunId: row.workflowRunId,
    nodeRunId: row.nodeRunId,
    eventType: row.eventType,
    payloadRedactedJson: (row.payloadRedactedJson ?? {}) as Record<string, unknown>,
    actorType: row.actorType as 'system' | 'human' | 'workflow',
    actorId: row.actorId,
    requestId: row.requestId,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Dual-mode persistence store for Sub-Phase 6.1 Visual Workflow Builder & Execution Engine.
 * - Uses PostgreSQL Drizzle when configured.
 * - Fails closed (503) in strict environments (staging/production) if PostgreSQL is absent.
 * - Uses bounded single-process dev-memory simulation ONLY in non-strict dev/test environments.
 */
export class WorkflowStore {
  private readonly dbManager: DatabaseManager | null;
  private readonly strictMode: boolean;

  private readonly devWorkflows = new Map<string, WorkflowRecord>();
  private readonly devVersions = new Map<string, WorkflowVersionRecord>();
  private readonly devRuns = new Map<string, WorkflowRunRecord>();
  private readonly devNodeRuns = new Map<string, WorkflowNodeRunRecord>();
  private readonly devCheckpoints = new Map<string, WorkflowCheckpointRecord[]>();
  private readonly devEvents = new Map<string, WorkflowRunEventRecord[]>();

  constructor(deps: { dbManager: DatabaseManager | null; strictMode: boolean }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
  }

  public get backendMode(): 'postgres' | 'dev_memory_simulation' {
    return this.dbManager?.isConfigured() ? 'postgres' : 'dev_memory_simulation';
  }

  private assertDbOrDev(): void {
    if (!this.dbManager?.isConfigured() && this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for Workflow Engine persistence in strict mode (fail-closed)'
      );
    }
  }

  // --------------------------------------------------------------------------
  // Workflows
  // --------------------------------------------------------------------------

  public async createWorkflowWithDraft(input: {
    tenantId: string;
    slug: string;
    name: string;
    description?: string | null;
    definition: WorkflowDefinition;
    inputSchema?: Record<string, unknown> | null;
    triggerConfig?: WorkflowTriggerConfig;
    requiresApprovalForWrites?: boolean;
    sourceTemplateVersionId?: string | null;
    createdByUserId: string;
  }): Promise<{ workflow: WorkflowRecord; version: WorkflowVersionRecord }> {
    this.assertDbOrDev();
    const defSha = computeWorkflowDefinitionSha256(input.definition);
    const triggerConfig: WorkflowTriggerConfig = input.triggerConfig ?? { type: 'manual' };
    const requiresApprovalForWrites = input.requiresApprovalForWrites ?? true;

    if (this.dbManager?.isConfigured()) {
      try {
        return await this.dbManager.getDb().transaction(async (tx) => {
          const [wfRow] = await tx
            .insert(workflows)
            .values({
              tenantId: input.tenantId,
              slug: input.slug,
              name: input.name,
              description: input.description ?? null,
              status: 'draft',
              activeVersionId: null,
              latestVersionNumber: 1,
              isEnabled: false,
              triggersEnabled: false,
              requiresApprovalForWrites,
              sourceTemplateVersionId: input.sourceTemplateVersionId ?? null,
              createdByUserId: input.createdByUserId,
              updatedByUserId: input.createdByUserId,
            })
            .returning();
          if (!wfRow) throw new Error('workflows insert returned no row');
          const [verRow] = await tx
            .insert(workflowVersions)
            .values({
              tenantId: input.tenantId,
              workflowId: wfRow.id,
              versionNumber: 1,
              status: 'draft',
              schemaVersion: input.definition.schemaVersion,
              definitionJson: input.definition,
              inputSchemaJson: input.inputSchema ?? null,
              definitionSha256: defSha,
              triggerConfigJson: triggerConfig,
              validationJson: null,
              createdByUserId: input.createdByUserId,
            })
            .returning();
          if (!verRow) throw new Error('workflow_versions insert returned no row');
          return { workflow: mapWorkflowRow(wfRow), version: mapVersionRow(verRow) };
        });
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new ConflictError(`Workflow slug "${input.slug}" already exists in this tenant`);
        }
        throw new ServiceUnavailableError('Failed to persist workflow (fail-closed)');
      }
    }

    for (const existing of this.devWorkflows.values()) {
      if (existing.tenantId === input.tenantId && existing.slug === input.slug) {
        throw new ConflictError(`Workflow slug "${input.slug}" already exists in this tenant`);
      }
    }
    const now = new Date().toISOString();
    const wf: WorkflowRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      slug: input.slug,
      name: input.name,
      description: input.description ?? null,
      status: 'draft',
      activeVersionId: null,
      latestVersionNumber: 1,
      isEnabled: false,
      triggersEnabled: false,
      requiresApprovalForWrites,
      sourceTemplateVersionId: input.sourceTemplateVersionId ?? null,
      createdByUserId: input.createdByUserId,
      updatedByUserId: input.createdByUserId,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    const ver: WorkflowVersionRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowId: wf.id,
      versionNumber: 1,
      status: 'draft',
      schemaVersion: input.definition.schemaVersion,
      definitionJson: structuredClone(input.definition),
      inputSchemaJson: input.inputSchema ? structuredClone(input.inputSchema) : null,
      definitionSha256: defSha,
      triggerConfigJson: structuredClone(triggerConfig),
      validationJson: null,
      createdByUserId: input.createdByUserId,
      publishedByUserId: null,
      createdAt: now,
      publishedAt: null,
    };
    this.devWorkflows.set(wf.id, wf);
    this.devVersions.set(ver.id, ver);
    return { workflow: structuredClone(wf), version: structuredClone(ver) };
  }

  public async getWorkflow(tenantId: string, workflowId: string): Promise<WorkflowRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflows)
        .where(and(eq(workflows.id, workflowId), eq(workflows.tenantId, tenantId)))
        .limit(1);
      if (!row) throw new NotFoundError('Workflow not found');
      return mapWorkflowRow(row);
    }
    const found = this.devWorkflows.get(workflowId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow not found');
    return structuredClone(found);
  }

  public async listWorkflows(input: {
    tenantId: string;
    status?: WorkflowStatus;
    includeArchived?: boolean;
    limit?: number;
    cursor?: string;
  }): Promise<WorkflowCursorPage<WorkflowRecord>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, input.limit ?? 25), 100);
    const cursor = decodeCursor(input.cursor);

    if (this.dbManager?.isConfigured()) {
      const conds = [eq(workflows.tenantId, input.tenantId)];
      if (input.status) conds.push(eq(workflows.status, input.status));
      if (!input.includeArchived && input.status !== 'archived') {
        conds.push(isNull(workflows.archivedAt));
      }
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflows)
        .where(and(...conds))
        .orderBy(desc(workflows.updatedAt), desc(workflows.id))
        .limit(200);
      let mapped = rows.map(mapWorkflowRow);
      if (cursor) {
        mapped = mapped.filter(
          (r) =>
            r.updatedAt < cursor.c || (r.updatedAt === cursor.c && r.id.localeCompare(cursor.id) < 0)
        );
      }
      const pageItems = mapped.slice(0, limit);
      const hasMore = mapped.length > limit;
      const last = pageItems[pageItems.length - 1];
      return {
        data: pageItems,
        page: {
          nextCursor: hasMore && last ? encodeCursor(last.updatedAt, last.id) : null,
          hasMore,
        },
      };
    }

    let items = Array.from(this.devWorkflows.values()).filter((w) => {
      if (w.tenantId !== input.tenantId) return false;
      if (input.status && w.status !== input.status) return false;
      if (!input.includeArchived && input.status !== 'archived' && w.archivedAt) return false;
      return true;
    });
    items.sort((a, b) =>
      b.updatedAt !== a.updatedAt ? b.updatedAt.localeCompare(a.updatedAt) : b.id.localeCompare(a.id)
    );
    if (cursor) {
      items = items.filter(
        (r) =>
          r.updatedAt < cursor.c || (r.updatedAt === cursor.c && r.id.localeCompare(cursor.id) < 0)
      );
    }
    const pageItems = items.slice(0, limit).map((w) => structuredClone(w));
    const hasMore = items.length > limit;
    const last = pageItems[pageItems.length - 1];
    return {
      data: pageItems,
      page: {
        nextCursor: hasMore && last ? encodeCursor(last.updatedAt, last.id) : null,
        hasMore,
      },
    };
  }

  public async updateWorkflow(
    tenantId: string,
    workflowId: string,
    patch: {
      name?: string;
      description?: string | null;
      status?: WorkflowStatus;
      activeVersionId?: string | null;
      isEnabled?: boolean;
      triggersEnabled?: boolean;
      requiresApprovalForWrites?: boolean;
      updatedByUserId: string;
      archivedAt?: string | null;
    }
  ): Promise<WorkflowRecord> {
    this.assertDbOrDev();
    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      const updates: Partial<typeof workflows.$inferInsert> = {
        updatedByUserId: patch.updatedByUserId,
        updatedAt: now,
      };
      if (patch.name !== undefined) updates.name = patch.name;
      if (patch.description !== undefined) updates.description = patch.description;
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.activeVersionId !== undefined) updates.activeVersionId = patch.activeVersionId;
      if (patch.isEnabled !== undefined) updates.isEnabled = patch.isEnabled;
      if (patch.triggersEnabled !== undefined) updates.triggersEnabled = patch.triggersEnabled;
      if (patch.requiresApprovalForWrites !== undefined) {
        updates.requiresApprovalForWrites = patch.requiresApprovalForWrites;
      }
      if (patch.archivedAt !== undefined) {
        updates.archivedAt = patch.archivedAt ? new Date(patch.archivedAt) : null;
      }
      const [row] = await this.dbManager
        .getDb()
        .update(workflows)
        .set(updates)
        .where(and(eq(workflows.id, workflowId), eq(workflows.tenantId, tenantId)))
        .returning();
      if (!row) throw new NotFoundError('Workflow not found');
      return mapWorkflowRow(row);
    }

    const found = this.devWorkflows.get(workflowId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow not found');
    const updated: WorkflowRecord = {
      ...found,
      name: patch.name ?? found.name,
      description: patch.description !== undefined ? patch.description : found.description,
      status: patch.status ?? found.status,
      activeVersionId:
        patch.activeVersionId !== undefined ? patch.activeVersionId : found.activeVersionId,
      isEnabled: patch.isEnabled !== undefined ? patch.isEnabled : found.isEnabled,
      triggersEnabled:
        patch.triggersEnabled !== undefined ? patch.triggersEnabled : found.triggersEnabled,
      requiresApprovalForWrites:
        patch.requiresApprovalForWrites !== undefined
          ? patch.requiresApprovalForWrites
          : found.requiresApprovalForWrites,
      updatedByUserId: patch.updatedByUserId,
      updatedAt: now.toISOString(),
      archivedAt: patch.archivedAt !== undefined ? patch.archivedAt : found.archivedAt,
    };
    this.devWorkflows.set(workflowId, updated);
    return structuredClone(updated);
  }

  // --------------------------------------------------------------------------
  // Versions (Published versions are strictly IMMUTABLE)
  // --------------------------------------------------------------------------

  public async createDraftVersion(input: {
    tenantId: string;
    workflowId: string;
    definition: WorkflowDefinition;
    inputSchema?: Record<string, unknown> | null;
    triggerConfig?: WorkflowTriggerConfig;
    createdByUserId: string;
  }): Promise<WorkflowVersionRecord> {
    this.assertDbOrDev();
    const defSha = computeWorkflowDefinitionSha256(input.definition);
    const triggerConfig: WorkflowTriggerConfig = input.triggerConfig ?? { type: 'manual' };

    if (this.dbManager?.isConfigured()) {
      return this.dbManager.getDb().transaction(async (tx) => {
        const [wf] = await tx
          .select()
          .from(workflows)
          .where(and(eq(workflows.id, input.workflowId), eq(workflows.tenantId, input.tenantId)))
          .limit(1);
        if (!wf) throw new NotFoundError('Workflow not found');
        if (wf.archivedAt) throw new ConflictError('Cannot create versions on an archived workflow');
        const nextNum = wf.latestVersionNumber + 1;
        await tx
          .update(workflows)
          .set({
            latestVersionNumber: nextNum,
            updatedByUserId: input.createdByUserId,
            updatedAt: new Date(),
          })
          .where(eq(workflows.id, wf.id));
        const [verRow] = await tx
          .insert(workflowVersions)
          .values({
            tenantId: input.tenantId,
            workflowId: wf.id,
            versionNumber: nextNum,
            status: 'draft',
            schemaVersion: input.definition.schemaVersion,
            definitionJson: input.definition,
            inputSchemaJson: input.inputSchema ?? null,
            definitionSha256: defSha,
            triggerConfigJson: triggerConfig,
            validationJson: null,
            createdByUserId: input.createdByUserId,
          })
          .returning();
        if (!verRow) throw new Error('workflow_versions insert returned no row');
        return mapVersionRow(verRow);
      });
    }

    const wf = this.devWorkflows.get(input.workflowId);
    if (!wf || wf.tenantId !== input.tenantId) throw new NotFoundError('Workflow not found');
    if (wf.archivedAt) throw new ConflictError('Cannot create versions on an archived workflow');
    const nextNum = wf.latestVersionNumber + 1;
    const now = new Date().toISOString();
    wf.latestVersionNumber = nextNum;
    wf.updatedByUserId = input.createdByUserId;
    wf.updatedAt = now;
    const ver: WorkflowVersionRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowId: wf.id,
      versionNumber: nextNum,
      status: 'draft',
      schemaVersion: input.definition.schemaVersion,
      definitionJson: structuredClone(input.definition),
      inputSchemaJson: input.inputSchema ? structuredClone(input.inputSchema) : null,
      definitionSha256: defSha,
      triggerConfigJson: structuredClone(triggerConfig),
      validationJson: null,
      createdByUserId: input.createdByUserId,
      publishedByUserId: null,
      createdAt: now,
      publishedAt: null,
    };
    this.devVersions.set(ver.id, ver);
    return structuredClone(ver);
  }

  public async getVersion(tenantId: string, versionId: string): Promise<WorkflowVersionRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflowVersions)
        .where(and(eq(workflowVersions.id, versionId), eq(workflowVersions.tenantId, tenantId)))
        .limit(1);
      if (!row) throw new NotFoundError('Workflow version not found');
      return mapVersionRow(row);
    }
    const found = this.devVersions.get(versionId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow version not found');
    return structuredClone(found);
  }

  public async listVersions(tenantId: string, workflowId: string): Promise<WorkflowVersionRecord[]> {
    this.assertDbOrDev();
    await this.getWorkflow(tenantId, workflowId);
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflowVersions)
        .where(
          and(
            eq(workflowVersions.tenantId, tenantId),
            eq(workflowVersions.workflowId, workflowId)
          )
        )
        .orderBy(desc(workflowVersions.versionNumber));
      return rows.map(mapVersionRow);
    }
    return Array.from(this.devVersions.values())
      .filter((v) => v.tenantId === tenantId && v.workflowId === workflowId)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((v) => structuredClone(v));
  }

  public async updateDraftVersion(
    tenantId: string,
    versionId: string,
    patch: {
      definition?: WorkflowDefinition;
      inputSchema?: Record<string, unknown> | null;
      triggerConfig?: WorkflowTriggerConfig;
      validationJson?: WorkflowValidationResult | null;
      status?: 'draft' | 'validated';
    }
  ): Promise<WorkflowVersionRecord> {
    this.assertDbOrDev();
    const current = await this.getVersion(tenantId, versionId);
    if (current.status === 'published' || current.status === 'deprecated') {
      throw new ConflictError('Published workflow versions are immutable; create a new version instead');
    }
    const nextDef = patch.definition ?? current.definitionJson;
    const nextSha = computeWorkflowDefinitionSha256(nextDef);
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .update(workflowVersions)
        .set({
          definitionJson: nextDef,
          definitionSha256: nextSha,
          inputSchemaJson:
            patch.inputSchema !== undefined ? patch.inputSchema : current.inputSchemaJson,
          triggerConfigJson: patch.triggerConfig ?? current.triggerConfigJson,
          validationJson:
            patch.validationJson !== undefined ? patch.validationJson : current.validationJson,
          status: patch.status ?? current.status,
        })
        .where(
          and(
            eq(workflowVersions.id, versionId),
            eq(workflowVersions.tenantId, tenantId)
          )
        )
        .returning();
      if (!row) throw new NotFoundError('Workflow version not found');
      return mapVersionRow(row);
    }
    const updated: WorkflowVersionRecord = {
      ...current,
      definitionJson: structuredClone(nextDef),
      definitionSha256: nextSha,
      inputSchemaJson:
        patch.inputSchema !== undefined
          ? patch.inputSchema
            ? structuredClone(patch.inputSchema)
            : null
          : current.inputSchemaJson,
      triggerConfigJson: patch.triggerConfig
        ? structuredClone(patch.triggerConfig)
        : current.triggerConfigJson,
      validationJson:
        patch.validationJson !== undefined ? patch.validationJson : current.validationJson,
      status: patch.status ?? current.status,
    };
    this.devVersions.set(versionId, updated);
    return structuredClone(updated);
  }

  public async publishVersion(input: {
    tenantId: string;
    workflowId: string;
    versionId: string;
    validation: WorkflowValidationResult;
    publishedByUserId: string;
  }): Promise<{ workflow: WorkflowRecord; version: WorkflowVersionRecord }> {
    this.assertDbOrDev();
    const current = await this.getVersion(input.tenantId, input.versionId);
    if (current.workflowId !== input.workflowId) {
      throw new NotFoundError('Workflow version does not belong to specified workflow');
    }
    if (current.status === 'published') {
      throw new ConflictError('Workflow version is already published and immutable');
    }
    if (current.status === 'deprecated') {
      throw new ConflictError('Deprecated workflow version cannot be re-published');
    }
    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      return this.dbManager.getDb().transaction(async (tx) => {
        const [verRow] = await tx
          .update(workflowVersions)
          .set({
            status: 'published',
            validationJson: input.validation,
            publishedByUserId: input.publishedByUserId,
            publishedAt: now,
          })
          .where(
            and(
              eq(workflowVersions.id, input.versionId),
              eq(workflowVersions.tenantId, input.tenantId)
            )
          )
          .returning();
        if (!verRow) throw new NotFoundError('Workflow version not found');
        const [wfRow] = await tx
          .update(workflows)
          .set({
            activeVersionId: verRow.id,
            status: 'published',
            updatedByUserId: input.publishedByUserId,
            updatedAt: now,
          })
          .where(and(eq(workflows.id, input.workflowId), eq(workflows.tenantId, input.tenantId)))
          .returning();
        if (!wfRow) throw new NotFoundError('Workflow not found');
        return { workflow: mapWorkflowRow(wfRow), version: mapVersionRow(verRow) };
      });
    }

    const wf = this.devWorkflows.get(input.workflowId);
    if (!wf || wf.tenantId !== input.tenantId) throw new NotFoundError('Workflow not found');
    const published: WorkflowVersionRecord = {
      ...current,
      status: 'published',
      validationJson: input.validation,
      publishedByUserId: input.publishedByUserId,
      publishedAt: now.toISOString(),
    };
    const updatedWf: WorkflowRecord = {
      ...wf,
      activeVersionId: published.id,
      status: wf.isEnabled ? 'enabled' : 'published',
      updatedByUserId: input.publishedByUserId,
      updatedAt: now.toISOString(),
    };
    this.devVersions.set(published.id, published);
    this.devWorkflows.set(updatedWf.id, updatedWf);
    return { workflow: structuredClone(updatedWf), version: structuredClone(published) };
  }

  // --------------------------------------------------------------------------
  // Runs
  // --------------------------------------------------------------------------

  public async findRunByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string
  ): Promise<WorkflowRunRecord | null> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflowRuns)
        .where(
          and(
            eq(workflowRuns.tenantId, tenantId),
            eq(workflowRuns.idempotencyKey, idempotencyKey)
          )
        )
        .limit(1);
      return row ? mapRunRow(row) : null;
    }
    for (const run of this.devRuns.values()) {
      if (run.tenantId === tenantId && run.idempotencyKey === idempotencyKey) {
        return structuredClone(run);
      }
    }
    return null;
  }

  public async createRun(input: {
    tenantId: string;
    workflowId: string;
    workflowVersionId: string;
    workflowVersionNumber: number;
    definitionSha256: string;
    triggerType: WorkflowTriggerType;
    triggerEventId?: string | null;
    idempotencyKey: string;
    initiatedByUserId: string;
    initiatedByRole: string;
    inputJson: Record<string, unknown>;
    maxDurationMs: number;
    budgetUsdCap?: number | null;
  }): Promise<WorkflowRunRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(workflowRuns)
          .values({
            tenantId: input.tenantId,
            workflowId: input.workflowId,
            workflowVersionId: input.workflowVersionId,
            workflowVersionNumber: input.workflowVersionNumber,
            definitionSha256: input.definitionSha256,
            triggerType: input.triggerType,
            triggerEventId: input.triggerEventId ?? null,
            idempotencyKey: input.idempotencyKey,
            status: 'queued',
            initiatedByUserId: input.initiatedByUserId,
            initiatedByRole: input.initiatedByRole,
            inputJson: redactMcpSecrets(input.inputJson) as Record<string, unknown>,
            maxDurationMs: input.maxDurationMs,
            budgetUsdCap:
              input.budgetUsdCap !== null && input.budgetUsdCap !== undefined
                ? input.budgetUsdCap.toFixed(6)
                : null,
            costUsdTotal: '0',
          })
          .returning();
        if (!row) throw new Error('workflow_runs insert returned no row');
        return mapRunRow(row);
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new ConflictError('A workflow run with this Idempotency-Key already exists');
        }
        throw new ServiceUnavailableError('Failed to create workflow run (fail-closed)');
      }
    }

    const dup = await this.findRunByIdempotencyKey(input.tenantId, input.idempotencyKey);
    if (dup) throw new ConflictError('A workflow run with this Idempotency-Key already exists');
    const now = new Date().toISOString();
    const run: WorkflowRunRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowId: input.workflowId,
      workflowVersionId: input.workflowVersionId,
      workflowVersionNumber: input.workflowVersionNumber,
      definitionSha256: input.definitionSha256,
      triggerType: input.triggerType,
      triggerEventId: input.triggerEventId ?? null,
      idempotencyKey: input.idempotencyKey,
      status: 'queued',
      currentNodeId: null,
      initiatedByUserId: input.initiatedByUserId,
      initiatedByRole: input.initiatedByRole,
      inputJson: structuredClone(redactMcpSecrets(input.inputJson) as Record<string, unknown>),
      outputJson: null,
      errorCode: null,
      errorMessageRedacted: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      maxDurationMs: input.maxDurationMs,
      budgetUsdCap: input.budgetUsdCap ?? null,
      costUsdTotal: 0,
      pendingApprovalRequestId: null,
      cancelRequested: false,
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.devRuns.set(run.id, run);
    return structuredClone(run);
  }

  public async getRun(tenantId: string, runId: string): Promise<WorkflowRunRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflowRuns)
        .where(and(eq(workflowRuns.id, runId), eq(workflowRuns.tenantId, tenantId)))
        .limit(1);
      if (!row) throw new NotFoundError('Workflow run not found');
      return mapRunRow(row);
    }
    const found = this.devRuns.get(runId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow run not found');
    return structuredClone(found);
  }

  public async findRunByPendingApproval(
    tenantId: string,
    approvalRequestId: string
  ): Promise<WorkflowRunRecord | null> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflowRuns)
        .where(
          and(
            eq(workflowRuns.tenantId, tenantId),
            eq(workflowRuns.pendingApprovalRequestId, approvalRequestId)
          )
        )
        .limit(1);
      return row ? mapRunRow(row) : null;
    }
    for (const run of this.devRuns.values()) {
      if (run.tenantId === tenantId && run.pendingApprovalRequestId === approvalRequestId) {
        return structuredClone(run);
      }
    }
    return null;
  }

  public async listRuns(input: {
    tenantId: string;
    workflowId?: string;
    status?: WorkflowRunStatus;
    limit?: number;
    cursor?: string;
  }): Promise<WorkflowCursorPage<WorkflowRunRecord>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, input.limit ?? 25), 100);
    const cursor = decodeCursor(input.cursor);

    if (this.dbManager?.isConfigured()) {
      const conds = [eq(workflowRuns.tenantId, input.tenantId)];
      if (input.workflowId) conds.push(eq(workflowRuns.workflowId, input.workflowId));
      if (input.status) conds.push(eq(workflowRuns.status, input.status));
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflowRuns)
        .where(and(...conds))
        .orderBy(desc(workflowRuns.createdAt), desc(workflowRuns.id))
        .limit(200);
      let mapped = rows.map(mapRunRow);
      if (cursor) {
        mapped = mapped.filter(
          (r) =>
            r.createdAt < cursor.c || (r.createdAt === cursor.c && r.id.localeCompare(cursor.id) < 0)
        );
      }
      const pageItems = mapped.slice(0, limit);
      const hasMore = mapped.length > limit;
      const last = pageItems[pageItems.length - 1];
      return {
        data: pageItems,
        page: {
          nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
          hasMore,
        },
      };
    }

    let items = Array.from(this.devRuns.values()).filter((r) => {
      if (r.tenantId !== input.tenantId) return false;
      if (input.workflowId && r.workflowId !== input.workflowId) return false;
      if (input.status && r.status !== input.status) return false;
      return true;
    });
    items.sort((a, b) =>
      b.createdAt !== a.createdAt ? b.createdAt.localeCompare(a.createdAt) : b.id.localeCompare(a.id)
    );
    if (cursor) {
      items = items.filter(
        (r) =>
          r.createdAt < cursor.c || (r.createdAt === cursor.c && r.id.localeCompare(cursor.id) < 0)
      );
    }
    const pageItems = items.slice(0, limit).map((r) => structuredClone(r));
    const hasMore = items.length > limit;
    const last = pageItems[pageItems.length - 1];
    return {
      data: pageItems,
      page: {
        nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
        hasMore,
      },
    };
  }

  public async updateRun(
    tenantId: string,
    runId: string,
    patch: Partial<{
      status: WorkflowRunStatus;
      currentNodeId: string | null;
      outputJson: Record<string, unknown> | null;
      errorCode: string | null;
      errorMessageRedacted: string | null;
      leaseOwner: string | null;
      leaseExpiresAt: string | null;
      costUsdTotal: number;
      pendingApprovalRequestId: string | null;
      cancelRequested: boolean;
      startedAt: string | null;
      completedAt: string | null;
    }>
  ): Promise<WorkflowRunRecord> {
    this.assertDbOrDev();
    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      const updates: Partial<typeof workflowRuns.$inferInsert> = { updatedAt: now };
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.currentNodeId !== undefined) updates.currentNodeId = patch.currentNodeId;
      if (patch.outputJson !== undefined) updates.outputJson = patch.outputJson;
      if (patch.errorCode !== undefined) updates.errorCode = patch.errorCode;
      if (patch.errorMessageRedacted !== undefined) {
        updates.errorMessageRedacted = patch.errorMessageRedacted;
      }
      if (patch.leaseOwner !== undefined) updates.leaseOwner = patch.leaseOwner;
      if (patch.leaseExpiresAt !== undefined) {
        updates.leaseExpiresAt = patch.leaseExpiresAt ? new Date(patch.leaseExpiresAt) : null;
      }
      if (patch.costUsdTotal !== undefined) updates.costUsdTotal = patch.costUsdTotal.toFixed(6);
      if (patch.pendingApprovalRequestId !== undefined) {
        updates.pendingApprovalRequestId = patch.pendingApprovalRequestId;
      }
      if (patch.cancelRequested !== undefined) updates.cancelRequested = patch.cancelRequested;
      if (patch.startedAt !== undefined) {
        updates.startedAt = patch.startedAt ? new Date(patch.startedAt) : null;
      }
      if (patch.completedAt !== undefined) {
        updates.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
      }
      const [row] = await this.dbManager
        .getDb()
        .update(workflowRuns)
        .set(updates)
        .where(and(eq(workflowRuns.id, runId), eq(workflowRuns.tenantId, tenantId)))
        .returning();
      if (!row) throw new NotFoundError('Workflow run not found');
      return mapRunRow(row);
    }

    const found = this.devRuns.get(runId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow run not found');
    const updated: WorkflowRunRecord = {
      ...found,
      ...patch,
      updatedAt: now.toISOString(),
    };
    this.devRuns.set(runId, updated);
    return structuredClone(updated);
  }

  public async listStaleRuns(now = new Date(), limit = 25): Promise<WorkflowRunRecord[]> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflowRuns)
        .where(and(eq(workflowRuns.status, 'running'), lte(workflowRuns.leaseExpiresAt, now)))
        .limit(limit);
      return rows.map(mapRunRow);
    }
    const nowMs = now.getTime();
    return Array.from(this.devRuns.values())
      .filter(
        (r) =>
          r.status === 'running' &&
          r.leaseExpiresAt !== null &&
          Date.parse(r.leaseExpiresAt) <= nowMs
      )
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }

  // --------------------------------------------------------------------------
  // Node Runs
  // --------------------------------------------------------------------------

  public async createNodeRun(input: {
    tenantId: string;
    workflowRunId: string;
    nodeId: string;
    nodeType: WorkflowNodeType;
    attempt: number;
    status: WorkflowNodeRunStatus;
    inputRedactedJson?: Record<string, unknown> | null;
    startedAt?: string | null;
  }): Promise<WorkflowNodeRunRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(workflowNodeRuns)
        .values({
          tenantId: input.tenantId,
          workflowRunId: input.workflowRunId,
          nodeId: input.nodeId,
          nodeType: input.nodeType,
          attempt: input.attempt,
          status: input.status,
          inputRedactedJson: input.inputRedactedJson
            ? (redactMcpSecrets(input.inputRedactedJson) as Record<string, unknown>)
            : null,
          startedAt: input.startedAt ? new Date(input.startedAt) : null,
        })
        .returning();
      if (!row) throw new Error('workflow_node_runs insert returned no row');
      return mapNodeRunRow(row);
    }

    const rec: WorkflowNodeRunRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowRunId: input.workflowRunId,
      nodeId: input.nodeId,
      nodeType: input.nodeType,
      attempt: input.attempt,
      status: input.status,
      inputRedactedJson: input.inputRedactedJson
        ? (redactMcpSecrets(input.inputRedactedJson) as Record<string, unknown>)
        : null,
      outputRedactedJson: null,
      linkedAgentRunId: null,
      linkedMcpExecutionId: null,
      linkedApprovalRequestId: null,
      errorCode: null,
      errorMessageRedacted: null,
      latencyMs: null,
      costUsd: 0,
      startedAt: input.startedAt ?? null,
      completedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.devNodeRuns.set(rec.id, rec);
    return structuredClone(rec);
  }

  public async updateNodeRun(
    tenantId: string,
    nodeRunId: string,
    patch: Partial<{
      status: WorkflowNodeRunStatus;
      outputRedactedJson: Record<string, unknown> | null;
      linkedAgentRunId: string | null;
      linkedMcpExecutionId: string | null;
      linkedApprovalRequestId: string | null;
      errorCode: string | null;
      errorMessageRedacted: string | null;
      latencyMs: number | null;
      costUsd: number;
      completedAt: string | null;
    }>
  ): Promise<WorkflowNodeRunRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const updates: Partial<typeof workflowNodeRuns.$inferInsert> = {};
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.outputRedactedJson !== undefined) {
        updates.outputRedactedJson = patch.outputRedactedJson
          ? (redactMcpSecrets(patch.outputRedactedJson) as Record<string, unknown>)
          : null;
      }
      if (patch.linkedAgentRunId !== undefined) updates.linkedAgentRunId = patch.linkedAgentRunId;
      if (patch.linkedMcpExecutionId !== undefined) {
        updates.linkedMcpExecutionId = patch.linkedMcpExecutionId;
      }
      if (patch.linkedApprovalRequestId !== undefined) {
        updates.linkedApprovalRequestId = patch.linkedApprovalRequestId;
      }
      if (patch.errorCode !== undefined) updates.errorCode = patch.errorCode;
      if (patch.errorMessageRedacted !== undefined) {
        updates.errorMessageRedacted = patch.errorMessageRedacted;
      }
      if (patch.latencyMs !== undefined) updates.latencyMs = patch.latencyMs;
      if (patch.costUsd !== undefined) updates.costUsd = patch.costUsd.toFixed(6);
      if (patch.completedAt !== undefined) {
        updates.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
      }
      const [row] = await this.dbManager
        .getDb()
        .update(workflowNodeRuns)
        .set(updates)
        .where(and(eq(workflowNodeRuns.id, nodeRunId), eq(workflowNodeRuns.tenantId, tenantId)))
        .returning();
      if (!row) throw new NotFoundError('Workflow node run not found');
      return mapNodeRunRow(row);
    }

    const found = this.devNodeRuns.get(nodeRunId);
    if (!found || found.tenantId !== tenantId) throw new NotFoundError('Workflow node run not found');
    const updated: WorkflowNodeRunRecord = {
      ...found,
      ...patch,
      outputRedactedJson:
        patch.outputRedactedJson !== undefined
          ? patch.outputRedactedJson
            ? (redactMcpSecrets(patch.outputRedactedJson) as Record<string, unknown>)
            : null
          : found.outputRedactedJson,
    };
    this.devNodeRuns.set(nodeRunId, updated);
    return structuredClone(updated);
  }

  public async listNodeRuns(tenantId: string, workflowRunId: string): Promise<WorkflowNodeRunRecord[]> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflowNodeRuns)
        .where(
          and(
            eq(workflowNodeRuns.tenantId, tenantId),
            eq(workflowNodeRuns.workflowRunId, workflowRunId)
          )
        )
        .orderBy(asc(workflowNodeRuns.createdAt), asc(workflowNodeRuns.attempt));
      return rows.map(mapNodeRunRow);
    }
    return Array.from(this.devNodeRuns.values())
      .filter((n) => n.tenantId === tenantId && n.workflowRunId === workflowRunId)
      .sort((a, b) =>
        a.createdAt !== b.createdAt ? a.createdAt.localeCompare(b.createdAt) : a.attempt - b.attempt
      )
      .map((n) => structuredClone(n));
  }

  // --------------------------------------------------------------------------
  // Append-Only Checkpoints (Tamper-evident canonical SHA-256)
  // --------------------------------------------------------------------------

  public async appendCheckpoint(input: {
    tenantId: string;
    workflowRunId: string;
    completedNodeIds: string[];
    skippedNodeIds: string[];
    pendingNodeId: string | null;
    nodeOutputsRedactedJson: Record<string, Record<string, unknown>>;
  }): Promise<WorkflowCheckpointRecord> {
    this.assertDbOrDev();
    const redactedOutputs: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(input.nodeOutputsRedactedJson)) {
      redactedOutputs[k] = redactMcpSecrets(v) as Record<string, unknown>;
    }
    const existing = await this.getLatestCheckpoint(input.tenantId, input.workflowRunId);
    const sequenceNumber = (existing?.sequenceNumber ?? 0) + 1;
    const checkpointSha256 = computeCheckpointSha256({
      workflowRunId: input.workflowRunId,
      sequenceNumber,
      completedNodeIds: input.completedNodeIds,
      skippedNodeIds: input.skippedNodeIds,
      pendingNodeId: input.pendingNodeId,
      nodeOutputsRedactedJson: redactedOutputs,
    });

    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(workflowCheckpoints)
        .values({
          tenantId: input.tenantId,
          workflowRunId: input.workflowRunId,
          sequenceNumber,
          completedNodeIds: input.completedNodeIds,
          skippedNodeIds: input.skippedNodeIds,
          pendingNodeId: input.pendingNodeId,
          nodeOutputsRedactedJson: redactedOutputs,
          checkpointSha256,
        })
        .returning();
      if (!row) throw new Error('workflow_checkpoints insert returned no row');
      return mapCheckpointRow(row);
    }

    const rec: WorkflowCheckpointRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowRunId: input.workflowRunId,
      sequenceNumber,
      completedNodeIds: [...input.completedNodeIds],
      skippedNodeIds: [...input.skippedNodeIds],
      pendingNodeId: input.pendingNodeId,
      nodeOutputsRedactedJson: structuredClone(redactedOutputs),
      checkpointSha256,
      createdAt: new Date().toISOString(),
    };
    const arr = this.devCheckpoints.get(input.workflowRunId) ?? [];
    arr.push(rec);
    this.devCheckpoints.set(input.workflowRunId, arr);
    return structuredClone(rec);
  }

  public async getLatestCheckpoint(
    tenantId: string,
    workflowRunId: string
  ): Promise<WorkflowCheckpointRecord | null> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(workflowCheckpoints)
        .where(
          and(
            eq(workflowCheckpoints.tenantId, tenantId),
            eq(workflowCheckpoints.workflowRunId, workflowRunId)
          )
        )
        .orderBy(desc(workflowCheckpoints.sequenceNumber))
        .limit(1);
      return row ? mapCheckpointRow(row) : null;
    }
    const arr = this.devCheckpoints.get(workflowRunId) ?? [];
    const filtered = arr.filter((c) => c.tenantId === tenantId);
    if (filtered.length === 0) return null;
    return structuredClone(filtered[filtered.length - 1]!);
  }

  /** Test/dev-only helper to inspect tampering detection — never exposed over HTTP. */
  public tamperLatestCheckpointDevOnly(workflowRunId: string): void {
    const arr = this.devCheckpoints.get(workflowRunId);
    if (!arr || arr.length === 0) return;
    const latest = arr[arr.length - 1]!;
    arr[arr.length - 1] = {
      ...latest,
      completedNodeIds: [...latest.completedNodeIds, '__tampered__'],
    };
  }

  // --------------------------------------------------------------------------
  // Append-Only Events
  // --------------------------------------------------------------------------

  public async appendEvent(input: {
    tenantId: string;
    workflowRunId: string;
    nodeRunId?: string | null;
    eventType: string;
    payload?: Record<string, unknown>;
    actorType: 'system' | 'human' | 'workflow';
    actorId?: string | null;
    requestId?: string | null;
  }): Promise<WorkflowRunEventRecord> {
    this.assertDbOrDev();
    const redacted = redactMcpSecrets(input.payload ?? {}) as Record<string, unknown>;
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(workflowRunEvents)
        .values({
          tenantId: input.tenantId,
          workflowRunId: input.workflowRunId,
          nodeRunId: input.nodeRunId ?? null,
          eventType: input.eventType,
          payloadRedactedJson: redacted,
          actorType: input.actorType,
          actorId: input.actorId ?? null,
          requestId: input.requestId ?? null,
        })
        .returning();
      if (!row) throw new Error('workflow_run_events insert returned no row');
      return mapEventRow(row);
    }

    const rec: WorkflowRunEventRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      workflowRunId: input.workflowRunId,
      nodeRunId: input.nodeRunId ?? null,
      eventType: input.eventType,
      payloadRedactedJson: structuredClone(redacted),
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      requestId: input.requestId ?? null,
      createdAt: new Date().toISOString(),
    };
    const arr = this.devEvents.get(input.workflowRunId) ?? [];
    arr.push(rec);
    this.devEvents.set(input.workflowRunId, arr);
    return structuredClone(rec);
  }

  public async listEvents(tenantId: string, workflowRunId: string): Promise<WorkflowRunEventRecord[]> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(workflowRunEvents)
        .where(
          and(
            eq(workflowRunEvents.tenantId, tenantId),
            eq(workflowRunEvents.workflowRunId, workflowRunId)
          )
        )
        .orderBy(asc(workflowRunEvents.createdAt));
      return rows.map(mapEventRow);
    }
    return (this.devEvents.get(workflowRunId) ?? [])
      .filter((e) => e.tenantId === tenantId)
      .map((e) => structuredClone(e));
  }
}
