import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  AGENT_REGISTRY_BLUEPRINT,
  DEFAULT_AGENT_BUDGET_CONFIG,
  DEFAULT_AGENT_SANDBOX_POLICY,
  type AgentBudgetConfig,
  type AgentDefinitionRecord,
  type AgentDefinitionVersionRecord,
  type AgentSandboxPolicy,
  type AgentSlug,
  type PlatformRole,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { agentDefinitions, agentDefinitionVersions } from '../../db/schema.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentAuditService } from './audit.js';
import type { AgentBudgetManager } from './budgets.js';

function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function sha256Canonical(value: unknown): string {
  const canonical = JSON.stringify(value, Object.keys(value as Record<string, unknown>).sort());
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function sanitizeSandboxPolicy(input?: Partial<AgentSandboxPolicy> & Record<string, unknown>): AgentSandboxPolicy {
  const raw = input as Record<string, unknown> | undefined;
  // Hard reject any attempt to grant shell, filesystem, or unrestricted network access
  if (raw?.allowShell === true) {
    throw new ForbiddenError('Agents are forbidden from enabling unrestricted shell access');
  }
  if (raw?.allowFilesystem === true) {
    throw new ForbiddenError('Agents are forbidden from enabling unrestricted filesystem access');
  }
  if (raw?.allowUnrestrictedNetwork === true) {
    throw new ForbiddenError('Agents are forbidden from enabling unrestricted network access');
  }
  return {
    allowShell: false,
    allowFilesystem: false,
    allowUnrestrictedNetwork: false,
    allowMemoryRead: input?.allowMemoryRead ?? DEFAULT_AGENT_SANDBOX_POLICY.allowMemoryRead,
    allowMemoryWriteProposal:
      input?.allowMemoryWriteProposal ?? DEFAULT_AGENT_SANDBOX_POLICY.allowMemoryWriteProposal,
    allowSubAgentDelegation:
      input?.allowSubAgentDelegation ?? DEFAULT_AGENT_SANDBOX_POLICY.allowSubAgentDelegation,
  };
}

/**
 * Agent Builder & Configuration Registry.
 * Stores tenant-scoped agent definitions with immutable SHA-256 versions.
 * Custom agents default to disabled, allowMcpTools=false, autoExecutionEnabled=false.
 */
export class AgentRegistryService {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: AgentAuditService;
  private readonly budgetManager: AgentBudgetManager;
  private readonly budgetCeilings: AgentBudgetConfig;
  private readonly strictMode: boolean;

  private readonly devDefs = new Map<string, AgentDefinitionRecord>();
  private readonly devVersions = new Map<string, AgentDefinitionVersionRecord[]>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: AgentAuditService;
    budgetManager: AgentBudgetManager;
    budgetCeilings: AgentBudgetConfig;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.budgetManager = deps.budgetManager;
    this.budgetCeilings = deps.budgetCeilings;
    this.strictMode = deps.strictMode;
  }

  public getStorageMode(): 'postgres' | 'memory_dev_only' {
    return this.dbManager?.isConfigured() ? 'postgres' : 'memory_dev_only';
  }

  public listBlueprints() {
    return AGENT_REGISTRY_BLUEPRINT;
  }

  public async createDefinition(input: {
    tenantId: string;
    name: string;
    slug?: string;
    baseBlueprintSlug?: AgentSlug | null;
    description?: string;
    systemPrompt?: string;
    defaultProviderSlug?: string | null;
    defaultModelId?: string | null;
    allowedMcpToolNames?: string[];
    allowedDelegateSlugs?: string[];
    sandboxPolicy?: Partial<AgentSandboxPolicy> & Record<string, unknown>;
    budgets?: Partial<AgentBudgetConfig>;
    requiresApprovalForWrites?: boolean;
    actorUserId: string;
    actorRole: PlatformRole;
    requestId?: string | null;
  }): Promise<AgentDefinitionRecord> {
    const slug = slugify(input.slug || input.name);
    if (!slug || slug.length < 2) {
      throw new ValidationError('Agent slug must contain at least 2 alphanumeric characters');
    }

    const sandboxPolicy = sanitizeSandboxPolicy(input.sandboxPolicy);
    const budgets = this.budgetManager.clampBudgets(input.budgets, this.budgetCeilings);
    const allowedMcpToolNames = Array.from(
      new Set((input.allowedMcpToolNames ?? []).map((t) => t.trim()).filter(Boolean))
    );
    const allowedDelegateSlugs = Array.from(
      new Set((input.allowedDelegateSlugs ?? []).map(slugify).filter(Boolean))
    );

    const snapshot = {
      slug,
      baseBlueprintSlug: input.baseBlueprintSlug ?? null,
      name: input.name.trim(),
      description: (input.description ?? '').trim(),
      systemPrompt: (input.systemPrompt ?? '').trim(),
      defaultProviderSlug: input.defaultProviderSlug ?? null,
      defaultModelId: input.defaultModelId ?? null,
      allowedMcpToolNames,
      allowedDelegateSlugs,
      sandboxPolicy,
      budgets,
      requiresApprovalForWrites: true,
      allowMcpTools: false,
      autoExecutionEnabled: false,
    };
    const configSha256 = sha256Canonical(snapshot);

    if (this.dbManager?.isConfigured()) {
      try {
        const record = await this.dbManager.withTransaction(async (tx) => {
          const [existing] = await tx
            .select({ id: agentDefinitions.id })
            .from(agentDefinitions)
            .where(
              and(eq(agentDefinitions.tenantId, input.tenantId), eq(agentDefinitions.slug, slug))
            )
            .limit(1);
          if (existing) {
            throw new ConflictError(`Agent definition with slug "${slug}" already exists`);
          }

          const [created] = await tx
            .insert(agentDefinitions)
            .values({
              tenantId: input.tenantId,
              slug,
              baseBlueprintSlug: snapshot.baseBlueprintSlug,
              name: snapshot.name,
              description: snapshot.description,
              systemPrompt: snapshot.systemPrompt,
              defaultProviderSlug: snapshot.defaultProviderSlug,
              defaultModelId: snapshot.defaultModelId,
              allowedMcpToolNames,
              allowedDelegateSlugs,
              sandboxPolicy,
              budgets,
              // Fail-closed defaults: human must explicitly enable & authorize MCP/auto runs
              requiresApprovalForWrites: true,
              allowMcpTools: false,
              autoExecutionEnabled: false,
              isEnabled: false,
              createdBy: input.actorUserId,
              updatedBy: input.actorUserId,
            })
            .returning();
          if (!created) throw new Error('Insert failed');

          const [ver] = await tx
            .insert(agentDefinitionVersions)
            .values({
              definitionId: created.id,
              versionNumber: 1,
              configSnapshot: snapshot,
              configSha256,
              createdBy: input.actorUserId,
            })
            .returning();

          const [updated] = await tx
            .update(agentDefinitions)
            .set({ activeVersionId: ver?.id ?? null })
            .where(eq(agentDefinitions.id, created.id))
            .returning();

          return mapDefinitionRow(updated ?? created);
        });

        await this.auditService.recordMandatoryAudit({
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          tenantId: input.tenantId,
          eventType: 'agent.definition_created',
          resourceType: 'agent_definition',
          resourceId: record.id,
          outcome: 'allowed',
          requestId: input.requestId,
          details: { slug: record.slug, configSha256 },
        });
        return record;
      } catch (err) {
        if (err instanceof ConflictError || err instanceof ForbiddenError || err instanceof ValidationError) {
          throw err;
        }
        throw new ServiceUnavailableError('Failed to persist agent definition');
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for agent definitions');
    }

    for (const def of this.devDefs.values()) {
      if (def.tenantId === input.tenantId && def.slug === slug) {
        throw new ConflictError(`Agent definition with slug "${slug}" already exists`);
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const rec: AgentDefinitionRecord = {
      id,
      tenantId: input.tenantId,
      ...snapshot,
      isEnabled: false,
      activeVersionId: versionId,
      createdBy: input.actorUserId,
      updatedBy: input.actorUserId,
      createdAt: now,
      updatedAt: now,
    };
    this.devDefs.set(id, rec);
    this.devVersions.set(id, [
      {
        id: versionId,
        definitionId: id,
        versionNumber: 1,
        configSnapshot: snapshot,
        configSha256,
        createdBy: input.actorUserId,
        createdAt: now,
      },
    ]);

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'agent.definition_created',
      resourceType: 'agent_definition',
      resourceId: rec.id,
      outcome: 'allowed',
      requestId: input.requestId,
      details: { slug: rec.slug, configSha256 },
    });
    return rec;
  }

  public async listDefinitions(tenantId: string): Promise<AgentDefinitionRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentDefinitions)
        .where(eq(agentDefinitions.tenantId, tenantId))
        .orderBy(desc(agentDefinitions.updatedAt));
      return rows.map(mapDefinitionRow);
    }
    return Array.from(this.devDefs.values())
      .filter((d) => d.tenantId === tenantId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getDefinition(definitionId: string, tenantId: string): Promise<AgentDefinitionRecord> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(agentDefinitions)
        .where(eq(agentDefinitions.id, definitionId))
        .limit(1);
      if (!row) throw new NotFoundError('Agent definition not found');
      if (row.tenantId !== tenantId) {
        throw new ForbiddenError('Cross-tenant access to agent definition is denied');
      }
      return mapDefinitionRow(row);
    }
    const found = this.devDefs.get(definitionId);
    if (!found) throw new NotFoundError('Agent definition not found');
    if (found.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to agent definition is denied');
    }
    return found;
  }

  public async getDefinitionBySlug(
    slug: string,
    tenantId: string
  ): Promise<AgentDefinitionRecord | null> {
    const normalized = slugify(slug);
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(agentDefinitions)
        .where(
          and(eq(agentDefinitions.tenantId, tenantId), eq(agentDefinitions.slug, normalized))
        )
        .limit(1);
      return row ? mapDefinitionRow(row) : null;
    }
    for (const d of this.devDefs.values()) {
      if (d.tenantId === tenantId && d.slug === normalized) return d;
    }
    return null;
  }

  public async updateDefinition(
    definitionId: string,
    tenantId: string,
    patch: {
      name?: string;
      description?: string;
      systemPrompt?: string;
      defaultProviderSlug?: string | null;
      defaultModelId?: string | null;
      allowedMcpToolNames?: string[];
      allowedDelegateSlugs?: string[];
      sandboxPolicy?: Partial<AgentSandboxPolicy> & Record<string, unknown>;
      budgets?: Partial<AgentBudgetConfig>;
      requiresApprovalForWrites?: boolean;
      allowMcpTools?: boolean;
      autoExecutionEnabled?: boolean;
      isEnabled?: boolean;
      actorUserId: string;
      actorRole: PlatformRole;
      requestId?: string | null;
    }
  ): Promise<AgentDefinitionRecord> {
    const existing = await this.getDefinition(definitionId, tenantId);
    const sandboxPolicy = patch.sandboxPolicy
      ? sanitizeSandboxPolicy({ ...existing.sandboxPolicy, ...patch.sandboxPolicy })
      : existing.sandboxPolicy;
    const budgets = patch.budgets
      ? this.budgetManager.clampBudgets({ ...existing.budgets, ...patch.budgets }, this.budgetCeilings)
      : existing.budgets;
    // Never allow disabling human approval for writes by non-SUPER_ADMIN
    if (patch.requiresApprovalForWrites === false && patch.actorRole !== 'SUPER_ADMIN') {
      throw new ForbiddenError('Only SUPER_ADMIN may modify write approval policies');
    }

    const nextSnapshot = {
      slug: existing.slug,
      baseBlueprintSlug: existing.baseBlueprintSlug,
      name: patch.name?.trim() ?? existing.name,
      description: patch.description?.trim() ?? existing.description,
      systemPrompt: patch.systemPrompt?.trim() ?? existing.systemPrompt,
      defaultProviderSlug:
        patch.defaultProviderSlug !== undefined
          ? patch.defaultProviderSlug
          : existing.defaultProviderSlug,
      defaultModelId:
        patch.defaultModelId !== undefined ? patch.defaultModelId : existing.defaultModelId,
      allowedMcpToolNames: patch.allowedMcpToolNames
        ? Array.from(new Set(patch.allowedMcpToolNames.map((t) => t.trim()).filter(Boolean)))
        : existing.allowedMcpToolNames,
      allowedDelegateSlugs: patch.allowedDelegateSlugs
        ? Array.from(new Set(patch.allowedDelegateSlugs.map(slugify).filter(Boolean)))
        : existing.allowedDelegateSlugs,
      sandboxPolicy,
      budgets,
      requiresApprovalForWrites:
        patch.requiresApprovalForWrites ?? existing.requiresApprovalForWrites,
      allowMcpTools: patch.allowMcpTools ?? existing.allowMcpTools,
      autoExecutionEnabled: patch.autoExecutionEnabled ?? existing.autoExecutionEnabled,
    };
    const isEnabled = patch.isEnabled ?? existing.isEnabled;
    const configSha256 = sha256Canonical(nextSnapshot);

    if (this.dbManager?.isConfigured()) {
      const updated = await this.dbManager.withTransaction(async (tx) => {
        const versions = await tx
          .select({ versionNumber: agentDefinitionVersions.versionNumber })
          .from(agentDefinitionVersions)
          .where(eq(agentDefinitionVersions.definitionId, definitionId))
          .orderBy(desc(agentDefinitionVersions.versionNumber))
          .limit(1);
        const nextVerNum = (versions[0]?.versionNumber ?? 0) + 1;
        const [ver] = await tx
          .insert(agentDefinitionVersions)
          .values({
            definitionId,
            versionNumber: nextVerNum,
            configSnapshot: nextSnapshot,
            configSha256,
            createdBy: patch.actorUserId,
          })
          .returning();

        const [row] = await tx
          .update(agentDefinitions)
          .set({
            name: nextSnapshot.name,
            description: nextSnapshot.description,
            systemPrompt: nextSnapshot.systemPrompt,
            defaultProviderSlug: nextSnapshot.defaultProviderSlug,
            defaultModelId: nextSnapshot.defaultModelId,
            allowedMcpToolNames: nextSnapshot.allowedMcpToolNames,
            allowedDelegateSlugs: nextSnapshot.allowedDelegateSlugs,
            sandboxPolicy: nextSnapshot.sandboxPolicy,
            budgets: nextSnapshot.budgets,
            requiresApprovalForWrites: nextSnapshot.requiresApprovalForWrites,
            allowMcpTools: nextSnapshot.allowMcpTools,
            autoExecutionEnabled: nextSnapshot.autoExecutionEnabled,
            isEnabled,
            activeVersionId: ver?.id ?? existing.activeVersionId,
            updatedBy: patch.actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(agentDefinitions.id, definitionId))
          .returning();
        if (!row) throw new NotFoundError('Agent definition not found');
        return mapDefinitionRow(row);
      });

      await this.auditService.recordMandatoryAudit({
        actorUserId: patch.actorUserId,
        actorRole: patch.actorRole,
        tenantId,
        eventType: 'agent.definition_updated',
        resourceType: 'agent_definition',
        resourceId: updated.id,
        outcome: 'allowed',
        requestId: patch.requestId,
        details: { isEnabled, allowMcpTools: updated.allowMcpTools, configSha256 },
      });
      return updated;
    }

    const now = new Date().toISOString();
    const versionList = this.devVersions.get(definitionId) ?? [];
    const verId = crypto.randomUUID();
    versionList.push({
      id: verId,
      definitionId,
      versionNumber: versionList.length + 1,
      configSnapshot: nextSnapshot,
      configSha256,
      createdBy: patch.actorUserId,
      createdAt: now,
    });
    this.devVersions.set(definitionId, versionList);

    const updated: AgentDefinitionRecord = {
      ...existing,
      ...nextSnapshot,
      isEnabled,
      activeVersionId: verId,
      updatedBy: patch.actorUserId,
      updatedAt: now,
    };
    this.devDefs.set(definitionId, updated);
    await this.auditService.recordMandatoryAudit({
      actorUserId: patch.actorUserId,
      actorRole: patch.actorRole,
      tenantId,
      eventType: 'agent.definition_updated',
      resourceType: 'agent_definition',
      resourceId: updated.id,
      outcome: 'allowed',
      requestId: patch.requestId,
      details: { isEnabled, allowMcpTools: updated.allowMcpTools, configSha256 },
    });
    return updated;
  }

  public async listVersions(
    definitionId: string,
    tenantId: string
  ): Promise<AgentDefinitionVersionRecord[]> {
    await this.getDefinition(definitionId, tenantId);
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(agentDefinitionVersions)
        .where(eq(agentDefinitionVersions.definitionId, definitionId))
        .orderBy(desc(agentDefinitionVersions.versionNumber));
      return rows.map((r) => ({
        id: r.id,
        definitionId: r.definitionId,
        versionNumber: r.versionNumber,
        configSnapshot: (r.configSnapshot ?? {}) as Record<string, unknown>,
        configSha256: r.configSha256,
        createdBy: r.createdBy,
        createdAt: r.createdAt.toISOString(),
      }));
    }
    return [...(this.devVersions.get(definitionId) ?? [])].reverse();
  }
}

function mapDefinitionRow(row: typeof agentDefinitions.$inferSelect): AgentDefinitionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    slug: row.slug,
    baseBlueprintSlug: (row.baseBlueprintSlug as AgentSlug | null) ?? null,
    name: row.name,
    description: row.description,
    systemPrompt: row.systemPrompt,
    defaultProviderSlug: row.defaultProviderSlug,
    defaultModelId: row.defaultModelId,
    allowedMcpToolNames: Array.isArray(row.allowedMcpToolNames)
      ? (row.allowedMcpToolNames as string[])
      : [],
    allowedDelegateSlugs: Array.isArray(row.allowedDelegateSlugs)
      ? (row.allowedDelegateSlugs as string[])
      : [],
    sandboxPolicy: sanitizeSandboxPolicy(
      (row.sandboxPolicy ?? DEFAULT_AGENT_SANDBOX_POLICY) as Partial<AgentSandboxPolicy>
    ),
    budgets: (row.budgets ?? DEFAULT_AGENT_BUDGET_CONFIG) as AgentBudgetConfig,
    requiresApprovalForWrites: row.requiresApprovalForWrites,
    allowMcpTools: row.allowMcpTools,
    autoExecutionEnabled: row.autoExecutionEnabled,
    isEnabled: row.isEnabled,
    activeVersionId: row.activeVersionId,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
