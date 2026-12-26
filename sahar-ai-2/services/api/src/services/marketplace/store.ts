import crypto from 'node:crypto';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import type {
  MarketplaceCategory,
  MarketplaceCursorPage,
  MarketplaceEventType,
  MarketplaceInstallationRecord,
  MarketplaceInstallationStatus,
  MarketplacePackageEventRecord,
  MarketplacePackageManifest,
  MarketplaceSecurityFinding,
  MarketplaceSecurityScanStatus,
  MarketplaceSource,
  MarketplaceTemplateRecord,
  MarketplaceTemplateStatus,
  MarketplaceTemplateVersionRecord,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import {
  marketplaceInstallations,
  marketplacePackageEvents,
  marketplaceTemplateVersions,
  marketplaceTemplates,
} from '../../db/schema.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import { buildPortableEnvelopeFromWorkflow } from './securityScanner.js';

function encodeCursor(sortVal: string, id: string): string {
  return Buffer.from(JSON.stringify({ s: sortVal, id }), 'utf8').toString('base64url');
}

function decodeCursor(raw?: string): { s: string; id: string } | null {
  if (!raw || raw.trim() === '') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      s?: unknown;
      id?: unknown;
    };
    if (typeof parsed.s !== 'string' || typeof parsed.id !== 'string') throw new Error('Bad cursor');
    return { s: parsed.s, id: parsed.id };
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
}

function mapTemplateRow(row: typeof marketplaceTemplates.$inferSelect): MarketplaceTemplateRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    slug: row.slug,
    name: row.name,
    summary: row.summary,
    description: row.description,
    category: row.category as MarketplaceCategory,
    source: row.source as MarketplaceSource,
    status: row.status as MarketplaceTemplateStatus,
    sourceVerified: row.sourceVerified,
    isEnabled: row.isEnabled,
    activeVersionId: row.activeVersionId,
    tags: row.tags,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
  };
}

function mapVersionRow(
  row: typeof marketplaceTemplateVersions.$inferSelect
): MarketplaceTemplateVersionRecord {
  return {
    id: row.id,
    templateId: row.templateId,
    tenantId: row.tenantId,
    versionSemver: row.versionSemver,
    manifestJson: row.manifestJson as MarketplacePackageManifest,
    requiredMcpTools: row.requiredMcpTools,
    requiredRoles: row.requiredRoles,
    embeddingDimensionsRequired: row.embeddingDimensionsRequired,
    packageSha256: row.packageSha256,
    securityScanStatus: row.securityScanStatus as MarketplaceSecurityScanStatus,
    securityFindingsJson: (row.securityFindingsJson ?? []) as MarketplaceSecurityFinding[],
    publishedByUserId: row.publishedByUserId,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  };
}

function mapInstallationRow(
  row: typeof marketplaceInstallations.$inferSelect
): MarketplaceInstallationRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    templateId: row.templateId,
    templateVersionId: row.templateVersionId,
    installedWorkflowId: row.installedWorkflowId,
    parameterBindingsJson: (row.parameterBindingsJson ?? {}) as Record<string, unknown>,
    status: row.status as MarketplaceInstallationStatus,
    idempotencyKey: row.idempotencyKey,
    installedByUserId: row.installedByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapEventRow(row: typeof marketplacePackageEvents.$inferSelect): MarketplacePackageEventRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    eventType: row.eventType as MarketplaceEventType,
    templateId: row.templateId,
    templateVersionId: row.templateVersionId,
    workflowId: row.workflowId,
    packageSha256: row.packageSha256,
    outcome: row.outcome as 'allowed' | 'denied' | 'error',
    actorUserId: row.actorUserId,
    actorRole: row.actorRole,
    requestId: row.requestId,
    summaryRedactedJson: (row.summaryRedactedJson ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildCuratedSeedTemplates(): Array<{
  template: MarketplaceTemplateRecord;
  version: MarketplaceTemplateVersionRecord;
}> {
  const fixedTs = '2026-01-01T00:00:00.000Z';
  const defs: Array<{
    id: string;
    verId: string;
    slug: string;
    name: string;
    summary: string;
    description: string;
    category: MarketplaceCategory;
    tags: string[];
    workflowDefinition: MarketplacePackageManifest['workflowDefinition'];
  }> = [
    {
      id: '00000000-0000-4000-8000-000000006601',
      verId: '00000000-0000-4000-8000-000000006611',
      slug: 'rag-support-draft',
      name: 'RAG Support Reply Drafter',
      summary: 'Retrieves grounded knowledge base evidence and drafts a safe support reply.',
      description:
        'Manual-trigger support assistant using hybrid RAG 2.0 retrieval followed by an AI prompt draft and internal output transform. Zero external write actions.',
      category: 'customer_support',
      tags: ['rag', 'support', 'read-only'],
      workflowDefinition: {
        schemaVersion: 1,
        nodes: [
          {
            id: 'start',
            type: 'trigger',
            label: 'Ticket Input',
            position: { x: 48, y: 120 },
            config: { triggerType: 'manual' },
          },
          {
            id: 'retrieve',
            type: 'rag_retrieve',
            label: 'Search KB',
            position: { x: 260, y: 120 },
            config: { queryTemplate: '{{input.question}}', topK: 5, ragMode: 'hybrid' },
          },
          {
            id: 'draft',
            type: 'ai_prompt',
            label: 'Draft Reply',
            position: { x: 472, y: 120 },
            config: {
              systemPrompt: 'Answer strictly from the retrieved context.',
              userPromptTemplate: 'Question: {{input.question}}\nContext: {{nodes.retrieve.answer}}',
              routingMode: 'auto',
              estimatedCostUsd: 0.002,
            },
          },
          {
            id: 'end',
            type: 'end',
            label: 'Output Draft',
            position: { x: 684, y: 120 },
            config: { outputMappings: [{ targetKey: 'reply', sourcePath: 'nodes.draft.text' }] },
          },
        ],
        edges: [
          { id: 'e1', source: 'start', target: 'retrieve' },
          { id: 'e2', source: 'retrieve', target: 'draft' },
          { id: 'e3', source: 'draft', target: 'end' },
        ],
      },
    },
    {
      id: '00000000-0000-4000-8000-000000006602',
      verId: '00000000-0000-4000-8000-000000006612',
      slug: 'approval-crm-update',
      name: 'Approval-Gated CRM Update',
      summary: 'Enforces human-in-the-loop approval before running a write MCP tool.',
      description:
        'Safe automation template demonstrating mandatory approval gating on write MCP tool invocations. Requires tenant MCP registration before activation.',
      category: 'sales_crm',
      tags: ['hitl', 'mcp', 'governance'],
      workflowDefinition: {
        schemaVersion: 1,
        nodes: [
          {
            id: 'start',
            type: 'trigger',
            label: 'Update Request',
            position: { x: 48, y: 120 },
            config: { triggerType: 'manual' },
          },
          {
            id: 'gate',
            type: 'human_approval',
            label: 'Human Review',
            position: { x: 260, y: 120 },
            config: {
              approvalTitle: 'Approve CRM record update',
              approvalRiskLevel: 'high',
              approvalTtlSeconds: 3600,
            },
          },
          {
            id: 'update',
            type: 'mcp_tool',
            label: 'Update CRM Record',
            position: { x: 472, y: 120 },
            config: {
              mcpServerId: 'crm',
              mcpToolId: 'update_record',
              toolClassification: 'write',
              argsTemplate: { recordId: '{{input.recordId}}' },
            },
          },
          {
            id: 'end',
            type: 'end',
            label: 'Complete',
            position: { x: 684, y: 120 },
            config: { outputMappings: [{ targetKey: 'status', sourcePath: 'nodes.update.result' }] },
          },
        ],
        edges: [
          { id: 'e1', source: 'start', target: 'gate' },
          { id: 'e2', source: 'gate', target: 'update' },
          { id: 'e3', source: 'update', target: 'end' },
        ],
      },
    },
    {
      id: '00000000-0000-4000-8000-000000006603',
      verId: '00000000-0000-4000-8000-000000006613',
      slug: 'internal-kpi-brief',
      name: 'Internal KPI Summary Brief',
      summary: 'Formats operational metrics into an internal audit-only executive summary.',
      description:
        'Read-only internal reporting pipeline that transforms supplied KPI snapshots and emits an internal audit notification without sending external messages.',
      category: 'operations',
      tags: ['kpi', 'internal', 'summary'],
      workflowDefinition: {
        schemaVersion: 1,
        nodes: [
          {
            id: 'start',
            type: 'trigger',
            label: 'KPI Snapshot',
            position: { x: 48, y: 120 },
            config: { triggerType: 'manual' },
          },
          {
            id: 'fmt',
            type: 'transform_template',
            label: 'Normalize Metrics',
            position: { x: 260, y: 120 },
            config: {
              mappings: [{ targetKey: 'headline', template: 'Period {{input.period}} summary' }],
            },
          },
          {
            id: 'notify',
            type: 'notify_internal',
            label: 'Audit Notice',
            position: { x: 472, y: 120 },
            config: { channel: 'audit_only', messageTemplate: '{{nodes.fmt.headline}}' },
          },
          {
            id: 'end',
            type: 'end',
            label: 'Done',
            position: { x: 684, y: 120 },
            config: { outputMappings: [{ targetKey: 'headline', sourcePath: 'nodes.fmt.headline' }] },
          },
        ],
        edges: [
          { id: 'e1', source: 'start', target: 'fmt' },
          { id: 'e2', source: 'fmt', target: 'notify' },
          { id: 'e3', source: 'notify', target: 'end' },
        ],
      },
    },
  ];

  return defs.map((d) => {
    const env = buildPortableEnvelopeFromWorkflow({
      slug: d.slug,
      name: d.name,
      summary: d.summary,
      description: d.description,
      category: d.category,
      versionSemver: '1.0.0',
      authorLabel: 'SAHAR AI Core Team',
      tags: d.tags,
      workflowDefinition: d.workflowDefinition,
      sourceType: 'platform_curated',
      sourceLabel: 'SAHAR AI 2.0 Curated Catalog',
      exportedAt: fixedTs,
    });
    const template: MarketplaceTemplateRecord = {
      id: d.id,
      tenantId: null,
      slug: d.slug,
      name: d.name,
      summary: d.summary,
      description: d.description,
      category: d.category,
      source: 'platform_curated',
      status: 'published',
      sourceVerified: true,
      isEnabled: true,
      activeVersionId: d.verId,
      tags: d.tags,
      createdByUserId: 'platform',
      createdAt: fixedTs,
      updatedAt: fixedTs,
      archivedAt: null,
    };
    const version: MarketplaceTemplateVersionRecord = {
      id: d.verId,
      templateId: d.id,
      tenantId: null,
      versionSemver: '1.0.0',
      manifestJson: env.manifest,
      requiredMcpTools: env.manifest.capabilities.requiredMcpTools,
      requiredRoles: env.manifest.capabilities.requiredRoles,
      embeddingDimensionsRequired: env.manifest.compatibility.embeddingDimensionsRequired,
      packageSha256: env.packageSha256,
      securityScanStatus: 'passed',
      securityFindingsJson: [],
      publishedByUserId: 'platform',
      createdAt: fixedTs,
      publishedAt: fixedTs,
    };
    return { template, version };
  });
}

export class MarketplaceStore {
  private readonly dbManager: DatabaseManager | null;
  private readonly strictMode: boolean;

  private readonly devTemplates = new Map<string, MarketplaceTemplateRecord>();
  private readonly devVersions = new Map<string, MarketplaceTemplateVersionRecord>();
  private readonly devInstallations = new Map<string, MarketplaceInstallationRecord>();
  private readonly devEvents: MarketplacePackageEventRecord[] = [];

  constructor(deps: { dbManager: DatabaseManager | null; strictMode: boolean }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
    // Seed curated global read-only templates ONLY in non-strict dev/test memory mode
    if (!this.dbManager?.isConfigured() && !this.strictMode) {
      for (const seed of buildCuratedSeedTemplates()) {
        this.devTemplates.set(seed.template.id, seed.template);
        this.devVersions.set(seed.version.id, seed.version);
      }
    }
  }

  public get backendMode(): 'postgres' | 'dev_memory_simulation' {
    return this.dbManager?.isConfigured() ? 'postgres' : 'dev_memory_simulation';
  }

  private assertDbOrDev(): void {
    if (!this.dbManager?.isConfigured() && this.strictMode) {
      throw new ServiceUnavailableError(
        'PostgreSQL is required for Automation Marketplace persistence in strict mode (fail-closed)'
      );
    }
  }

  public async listTemplates(input: {
    tenantId: string;
    source?: MarketplaceSource;
    category?: MarketplaceCategory;
    verifiedOnly?: boolean;
    search?: string;
    sort?: 'updated' | 'name' | 'category';
    limit?: number;
    cursor?: string;
  }): Promise<MarketplaceCursorPage<MarketplaceTemplateRecord>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, input.limit ?? 25), 100);
    const cursor = decodeCursor(input.cursor);
    const q = input.search?.trim().toLowerCase() ?? '';

    let items: MarketplaceTemplateRecord[];
    if (this.dbManager?.isConfigured()) {
      const scopeCond = or(
        isNull(marketplaceTemplates.tenantId),
        eq(marketplaceTemplates.tenantId, input.tenantId)
      );
      const conds = [scopeCond, isNull(marketplaceTemplates.archivedAt)];
      if (input.source) conds.push(eq(marketplaceTemplates.source, input.source));
      if (input.category) conds.push(eq(marketplaceTemplates.category, input.category));
      if (input.verifiedOnly) conds.push(eq(marketplaceTemplates.sourceVerified, true));
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceTemplates)
        .where(and(...conds))
        .orderBy(desc(marketplaceTemplates.updatedAt))
        .limit(300);
      items = rows.map(mapTemplateRow);
    } else {
      items = Array.from(this.devTemplates.values())
        .filter((t) => {
          if (t.archivedAt) return false;
          if (t.tenantId !== null && t.tenantId !== input.tenantId) return false;
          if (input.source && t.source !== input.source) return false;
          if (input.category && t.category !== input.category) return false;
          if (input.verifiedOnly && !t.sourceVerified) return false;
          return true;
        })
        .map((t) => structuredClone(t));
    }

    if (q) {
      items = items.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.slug.toLowerCase().includes(q) ||
          t.summary.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }

    const sortKey = input.sort ?? 'updated';
    const keyOf = (t: MarketplaceTemplateRecord) =>
      sortKey === 'name'
        ? t.name.toLowerCase()
        : sortKey === 'category'
          ? t.category
          : t.updatedAt;

    items.sort((a, b) => {
      const ka = keyOf(a);
      const kb = keyOf(b);
      if (ka !== kb) return sortKey === 'updated' ? kb.localeCompare(ka) : ka.localeCompare(kb);
      return a.id.localeCompare(b.id);
    });

    if (cursor) {
      items = items.filter((t) => {
        const k = keyOf(t);
        if (k === cursor.s) return t.id.localeCompare(cursor.id) > 0;
        return sortKey === 'updated' ? k.localeCompare(cursor.s) < 0 : k.localeCompare(cursor.s) > 0;
      });
    }

    const pageItems = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = pageItems[pageItems.length - 1];
    return {
      data: pageItems,
      page: {
        nextCursor: hasMore && last ? encodeCursor(keyOf(last), last.id) : null,
        hasMore,
      },
    };
  }

  public async getTemplate(
    tenantId: string,
    templateId: string
  ): Promise<MarketplaceTemplateRecord> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceTemplates)
        .where(
          and(
            eq(marketplaceTemplates.id, templateId),
            or(
              isNull(marketplaceTemplates.tenantId),
              eq(marketplaceTemplates.tenantId, tenantId)
            )
          )
        )
        .limit(1);
      if (!row) throw new NotFoundError('Marketplace template not found');
      return mapTemplateRow(row);
    }
    const found = this.devTemplates.get(templateId);
    if (!found || (found.tenantId !== null && found.tenantId !== tenantId)) {
      throw new NotFoundError('Marketplace template not found');
    }
    return structuredClone(found);
  }

  public async listTemplateVersions(
    tenantId: string,
    templateId: string
  ): Promise<MarketplaceTemplateVersionRecord[]> {
    await this.getTemplate(tenantId, templateId);
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceTemplateVersions)
        .where(eq(marketplaceTemplateVersions.templateId, templateId))
        .orderBy(desc(marketplaceTemplateVersions.createdAt));
      return rows.map(mapVersionRow);
    }
    return Array.from(this.devVersions.values())
      .filter((v) => v.templateId === templateId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((v) => structuredClone(v));
  }

  public async getTemplateVersion(
    tenantId: string,
    templateId: string,
    versionId: string
  ): Promise<MarketplaceTemplateVersionRecord> {
    await this.getTemplate(tenantId, templateId);
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceTemplateVersions)
        .where(
          and(
            eq(marketplaceTemplateVersions.id, versionId),
            eq(marketplaceTemplateVersions.templateId, templateId)
          )
        )
        .limit(1);
      if (!row) throw new NotFoundError('Marketplace template version not found');
      return mapVersionRow(row);
    }
    const found = this.devVersions.get(versionId);
    if (!found || found.templateId !== templateId) {
      throw new NotFoundError('Marketplace template version not found');
    }
    return structuredClone(found);
  }

  public async createImportedTemplateVersion(input: {
    tenantId: string;
    manifest: MarketplacePackageManifest;
    packageSha256: string;
    securityScanStatus: MarketplaceSecurityScanStatus;
    securityFindings: MarketplaceSecurityFinding[];
    createdByUserId: string;
  }): Promise<{
    template: MarketplaceTemplateRecord;
    version: MarketplaceTemplateVersionRecord;
  }> {
    this.assertDbOrDev();
    const meta = input.manifest.metadata;
    if (this.dbManager?.isConfigured()) {
      try {
        return await this.dbManager.getDb().transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(marketplaceTemplates)
            .where(
              and(
                eq(marketplaceTemplates.tenantId, input.tenantId),
                eq(marketplaceTemplates.slug, meta.slug)
              )
            )
            .limit(1);

          let tplRow = existing;
          if (!tplRow) {
            const [inserted] = await tx
              .insert(marketplaceTemplates)
              .values({
                tenantId: input.tenantId,
                slug: meta.slug,
                name: meta.name,
                summary: meta.summary,
                description: meta.description ?? null,
                category: meta.category,
                source: 'imported',
                status: 'draft',
                sourceVerified: false,
                isEnabled: false,
                activeVersionId: null,
                tags: meta.tags,
                createdByUserId: input.createdByUserId,
              })
              .returning();
            tplRow = inserted;
          }
          if (!tplRow) throw new Error('marketplace_templates insert failed');

          const [verRow] = await tx
            .insert(marketplaceTemplateVersions)
            .values({
              templateId: tplRow.id,
              tenantId: input.tenantId,
              versionSemver: meta.versionSemver,
              manifestJson: input.manifest,
              requiredMcpTools: input.manifest.capabilities.requiredMcpTools,
              requiredRoles: input.manifest.capabilities.requiredRoles,
              embeddingDimensionsRequired: input.manifest.compatibility.embeddingDimensionsRequired,
              packageSha256: input.packageSha256,
              securityScanStatus: input.securityScanStatus,
              securityFindingsJson: input.securityFindings,
              publishedByUserId: null,
              publishedAt: null,
            })
            .returning();
          if (!verRow) throw new Error('marketplace_template_versions insert failed');

          return {
            template: mapTemplateRow(tplRow),
            version: mapVersionRow(verRow),
          };
        });
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new ConflictError(
            `Template "${meta.slug}" version "${meta.versionSemver}" already exists in this tenant`
          );
        }
        throw new ServiceUnavailableError('Failed to persist imported marketplace template (fail-closed)');
      }
    }

    const now = new Date().toISOString();
    let tpl = Array.from(this.devTemplates.values()).find(
      (t) => t.tenantId === input.tenantId && t.slug === meta.slug
    );
    if (!tpl) {
      tpl = {
        id: crypto.randomUUID(),
        tenantId: input.tenantId,
        slug: meta.slug,
        name: meta.name,
        summary: meta.summary,
        description: meta.description ?? null,
        category: meta.category,
        source: 'imported',
        status: 'draft',
        sourceVerified: false,
        isEnabled: false,
        activeVersionId: null,
        tags: [...meta.tags],
        createdByUserId: input.createdByUserId,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      this.devTemplates.set(tpl.id, tpl);
    }

    const dupVer = Array.from(this.devVersions.values()).find(
      (v) => v.templateId === tpl!.id && v.versionSemver === meta.versionSemver
    );
    if (dupVer) {
      throw new ConflictError(
        `Template "${meta.slug}" version "${meta.versionSemver}" already exists in this tenant`
      );
    }

    const ver: MarketplaceTemplateVersionRecord = {
      id: crypto.randomUUID(),
      templateId: tpl.id,
      tenantId: input.tenantId,
      versionSemver: meta.versionSemver,
      manifestJson: structuredClone(input.manifest),
      requiredMcpTools: [...input.manifest.capabilities.requiredMcpTools],
      requiredRoles: [...input.manifest.capabilities.requiredRoles],
      embeddingDimensionsRequired: input.manifest.compatibility.embeddingDimensionsRequired,
      packageSha256: input.packageSha256,
      securityScanStatus: input.securityScanStatus,
      securityFindingsJson: structuredClone(input.securityFindings),
      publishedByUserId: null,
      createdAt: now,
      publishedAt: null,
    };
    this.devVersions.set(ver.id, ver);
    return { template: structuredClone(tpl), version: structuredClone(ver) };
  }

  public async publishTemplateVersion(input: {
    tenantId: string;
    templateId: string;
    versionId: string;
    scope: 'internal' | 'platform';
    publishedByUserId: string;
  }): Promise<{
    template: MarketplaceTemplateRecord;
    version: MarketplaceTemplateVersionRecord;
  }> {
    this.assertDbOrDev();
    const tpl = await this.getTemplate(input.tenantId, input.templateId);
    if (tpl.tenantId === null) {
      throw new ConflictError('Platform curated template is already global and immutable');
    }
    const ver = await this.getTemplateVersion(input.tenantId, input.templateId, input.versionId);
    if (ver.publishedAt) {
      throw new ConflictError('Template version is already published and immutable');
    }
    if (ver.securityScanStatus !== 'passed') {
      throw new ConflictError('Template version must pass security scan before publishing');
    }

    const now = new Date();
    const nextTenantId = input.scope === 'platform' ? null : tpl.tenantId;
    const nextSource: MarketplaceSource = input.scope === 'platform' ? 'platform_curated' : 'internal';
    if (this.dbManager?.isConfigured()) {
      return this.dbManager.getDb().transaction(async (tx) => {
        const [verRow] = await tx
          .update(marketplaceTemplateVersions)
          .set({
            publishedByUserId: input.publishedByUserId,
            publishedAt: now,
            tenantId: nextTenantId,
          })
          .where(eq(marketplaceTemplateVersions.id, ver.id))
          .returning();
        const [tplRow] = await tx
          .update(marketplaceTemplates)
          .set({
            tenantId: nextTenantId,
            source: nextSource,
            status: 'published',
            sourceVerified: input.scope === 'platform',
            isEnabled: true,
            activeVersionId: ver.id,
            updatedAt: now,
          })
          .where(eq(marketplaceTemplates.id, tpl.id))
          .returning();
        if (!verRow || !tplRow) throw new NotFoundError('Template not found');
        return { template: mapTemplateRow(tplRow), version: mapVersionRow(verRow) };
      });
    }

    const updatedVer: MarketplaceTemplateVersionRecord = {
      ...ver,
      tenantId: nextTenantId,
      publishedByUserId: input.publishedByUserId,
      publishedAt: now.toISOString(),
    };
    const updatedTpl: MarketplaceTemplateRecord = {
      ...tpl,
      tenantId: nextTenantId,
      source: nextSource,
      status: 'published',
      sourceVerified: input.scope === 'platform',
      isEnabled: true,
      activeVersionId: ver.id,
      updatedAt: now.toISOString(),
    };
    this.devVersions.set(updatedVer.id, updatedVer);
    this.devTemplates.set(updatedTpl.id, updatedTpl);
    return { template: structuredClone(updatedTpl), version: structuredClone(updatedVer) };
  }

  public async disableTemplate(
    tenantId: string,
    templateId: string
  ): Promise<MarketplaceTemplateRecord> {
    this.assertDbOrDev();
    const tpl = await this.getTemplate(tenantId, templateId);
    const now = new Date();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .update(marketplaceTemplates)
        .set({ status: 'disabled', isEnabled: false, updatedAt: now })
        .where(eq(marketplaceTemplates.id, tpl.id))
        .returning();
      if (!row) throw new NotFoundError('Template not found');
      return mapTemplateRow(row);
    }
    const updated: MarketplaceTemplateRecord = {
      ...tpl,
      status: 'disabled',
      isEnabled: false,
      updatedAt: now.toISOString(),
    };
    this.devTemplates.set(updated.id, updated);
    return structuredClone(updated);
  }

  public async findInstallationByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string
  ): Promise<MarketplaceInstallationRecord | null> {
    this.assertDbOrDev();
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceInstallations)
        .where(
          and(
            eq(marketplaceInstallations.tenantId, tenantId),
            eq(marketplaceInstallations.idempotencyKey, idempotencyKey)
          )
        )
        .limit(1);
      return row ? mapInstallationRow(row) : null;
    }
    for (const inst of this.devInstallations.values()) {
      if (inst.tenantId === tenantId && inst.idempotencyKey === idempotencyKey) {
        return structuredClone(inst);
      }
    }
    return null;
  }

  public async createInstallation(input: {
    tenantId: string;
    templateId: string;
    templateVersionId: string;
    installedWorkflowId: string;
    parameterBindings: Record<string, unknown>;
    idempotencyKey: string;
    installedByUserId: string;
  }): Promise<MarketplaceInstallationRecord> {
    this.assertDbOrDev();
    const redactedBindings = redactMcpSecrets(input.parameterBindings) as Record<string, unknown>;
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(marketplaceInstallations)
        .values({
          tenantId: input.tenantId,
          templateId: input.templateId,
          templateVersionId: input.templateVersionId,
          installedWorkflowId: input.installedWorkflowId,
          parameterBindingsJson: redactedBindings,
          status: 'draft_disabled',
          idempotencyKey: input.idempotencyKey,
          installedByUserId: input.installedByUserId,
        })
        .returning();
      if (!row) throw new Error('marketplace_installations insert failed');
      return mapInstallationRow(row);
    }

    const now = new Date().toISOString();
    const rec: MarketplaceInstallationRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      templateId: input.templateId,
      templateVersionId: input.templateVersionId,
      installedWorkflowId: input.installedWorkflowId,
      parameterBindingsJson: structuredClone(redactedBindings),
      status: 'draft_disabled',
      idempotencyKey: input.idempotencyKey,
      installedByUserId: input.installedByUserId,
      createdAt: now,
      updatedAt: now,
    };
    this.devInstallations.set(rec.id, rec);
    return structuredClone(rec);
  }

  public async listInstallations(input: {
    tenantId: string;
    limit?: number;
    cursor?: string;
  }): Promise<MarketplaceCursorPage<MarketplaceInstallationRecord>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, input.limit ?? 25), 100);
    const cursor = decodeCursor(input.cursor);

    let items: MarketplaceInstallationRecord[];
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(marketplaceInstallations)
        .where(eq(marketplaceInstallations.tenantId, input.tenantId))
        .orderBy(desc(marketplaceInstallations.createdAt), desc(marketplaceInstallations.id))
        .limit(200);
      items = rows.map(mapInstallationRow);
    } else {
      items = Array.from(this.devInstallations.values())
        .filter((i) => i.tenantId === input.tenantId)
        .sort((a, b) =>
          b.createdAt !== a.createdAt ? b.createdAt.localeCompare(a.createdAt) : b.id.localeCompare(a.id)
        )
        .map((i) => structuredClone(i));
    }

    if (cursor) {
      items = items.filter(
        (i) => i.createdAt < cursor.s || (i.createdAt === cursor.s && i.id.localeCompare(cursor.id) > 0)
      );
    }
    const pageItems = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = pageItems[pageItems.length - 1];
    return {
      data: pageItems,
      page: { nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null, hasMore },
    };
  }

  public async recordEvent(input: {
    tenantId: string;
    eventType: MarketplaceEventType;
    templateId?: string | null;
    templateVersionId?: string | null;
    workflowId?: string | null;
    packageSha256?: string | null;
    outcome: 'allowed' | 'denied' | 'error';
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
    summary?: Record<string, unknown>;
  }): Promise<MarketplacePackageEventRecord> {
    this.assertDbOrDev();
    const safeSummary = redactMcpSecrets(input.summary ?? {}) as Record<string, unknown>;
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .insert(marketplacePackageEvents)
        .values({
          tenantId: input.tenantId,
          eventType: input.eventType,
          templateId: input.templateId ?? null,
          templateVersionId: input.templateVersionId ?? null,
          workflowId: input.workflowId ?? null,
          packageSha256: input.packageSha256 ?? null,
          outcome: input.outcome,
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          requestId: input.requestId ?? null,
          summaryRedactedJson: safeSummary,
        })
        .returning();
      if (!row) throw new Error('marketplace_package_events insert failed');
      return mapEventRow(row);
    }
    const rec: MarketplacePackageEventRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      eventType: input.eventType,
      templateId: input.templateId ?? null,
      templateVersionId: input.templateVersionId ?? null,
      workflowId: input.workflowId ?? null,
      packageSha256: input.packageSha256 ?? null,
      outcome: input.outcome,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      requestId: input.requestId ?? null,
      summaryRedactedJson: structuredClone(safeSummary),
      createdAt: new Date().toISOString(),
    };
    this.devEvents.unshift(rec);
    if (this.devEvents.length > 2000) this.devEvents.pop();
    return structuredClone(rec);
  }

  public async listHistory(input: {
    tenantId: string;
    eventType?: MarketplaceEventType;
    limit?: number;
    cursor?: string;
  }): Promise<MarketplaceCursorPage<MarketplacePackageEventRecord>> {
    this.assertDbOrDev();
    const limit = Math.min(Math.max(1, input.limit ?? 25), 100);
    const cursor = decodeCursor(input.cursor);

    let items: MarketplacePackageEventRecord[];
    if (this.dbManager?.isConfigured()) {
      const conds = [eq(marketplacePackageEvents.tenantId, input.tenantId)];
      if (input.eventType) conds.push(eq(marketplacePackageEvents.eventType, input.eventType));
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(marketplacePackageEvents)
        .where(and(...conds))
        .orderBy(desc(marketplacePackageEvents.createdAt), desc(marketplacePackageEvents.id))
        .limit(200);
      items = rows.map(mapEventRow);
    } else {
      items = this.devEvents
        .filter(
          (e) =>
            e.tenantId === input.tenantId &&
            (!input.eventType || e.eventType === input.eventType)
        )
        .map((e) => structuredClone(e));
    }

    if (cursor) {
      items = items.filter(
        (e) => e.createdAt < cursor.s || (e.createdAt === cursor.s && e.id.localeCompare(cursor.id) > 0)
      );
    }
    const pageItems = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = pageItems[pageItems.length - 1];
    return {
      data: pageItems,
      page: { nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null, hasMore },
    };
  }
}
