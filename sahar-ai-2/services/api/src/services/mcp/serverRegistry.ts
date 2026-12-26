import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  MCP_PROTOCOL_VERSION,
  type McpRuntimeState,
  type McpServerCapabilities,
  type McpServerHealthStatus,
  type McpServerRecord,
  type McpServerVersionRecord,
  type McpTransport,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { mcpServerVersions, mcpServers } from '../../db/schema.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import { redactMcpSecrets, type McpAuditService } from './audit.js';
import { validateMcpEndpointUrl, validateStdioCommand, type McpTransportPolicyOptions } from './transports.js';

export interface CreateMcpServerInput {
  tenantId: string;
  name: string;
  slug?: string;
  description?: string;
  transport: McpTransport;
  endpointUrl?: string | null;
  stdioCommand?: string | null;
  stdioArgs?: string[];
  allowedHosts?: string[];
  transportConfig?: Record<string, unknown>;
  maxConcurrency?: number;
  timeoutMs?: number;
  rateLimitRpm?: number;
  actorUserId: string;
  actorRole: string;
  requestId?: string | null;
}

export interface UpdateMcpServerInput {
  name?: string;
  description?: string;
  endpointUrl?: string | null;
  stdioCommand?: string | null;
  stdioArgs?: string[];
  allowedHosts?: string[];
  transportConfig?: Record<string, unknown>;
  isEnabled?: boolean;
  externalExecutionApproved?: boolean;
  maxConcurrency?: number;
  timeoutMs?: number;
  rateLimitRpm?: number;
  actorUserId: string;
  actorRole: string;
  requestId?: string | null;
}

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function normalizeSlug(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!slug || slug.length < 2) {
    throw new ValidationError('MCP server slug must be at least 2 alphanumeric characters');
  }
  return slug;
}

function computeConfigSha256(snapshot: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

/**
 * Tenant-scoped MCP Server Registry with immutable config versioning.
 * Newly registered servers ALWAYS start disabled (`isEnabled: false`,
 * `externalExecutionApproved: false`).
 */
export class McpServerRegistryService {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: McpAuditService;
  private readonly transportPolicy: Pick<
    McpTransportPolicyOptions,
    'allowStdio' | 'stdioAllowedCommands' | 'globalAllowedHosts' | 'isStrictEnv'
  >;
  private readonly strictMode: boolean;
  private readonly memoryServers = new Map<string, McpServerRecord>();
  private readonly memoryVersions = new Map<string, McpServerVersionRecord[]>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: McpAuditService;
    transportPolicy: Pick<
      McpTransportPolicyOptions,
      'allowStdio' | 'stdioAllowedCommands' | 'globalAllowedHosts' | 'isStrictEnv'
    >;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.transportPolicy = deps.transportPolicy;
    this.strictMode = deps.strictMode;
  }

  public getStorageMode(): 'postgres' | 'memory_ephemeral' {
    return this.dbManager && this.dbManager.isConfigured() ? 'postgres' : 'memory_ephemeral';
  }

  private validateServerConfig(input: {
    transport: McpTransport;
    endpointUrl?: string | null;
    stdioCommand?: string | null;
    stdioArgs?: string[];
    allowedHosts?: string[];
  }): void {
    if (input.transport === 'legacy_sse') {
      throw new ForbiddenError('Transport "legacy_sse" is deprecated and cannot be registered');
    }
    if (input.transport === 'streamable_http') {
      if (!input.endpointUrl) {
        throw new ValidationError('streamable_http server requires endpointUrl');
      }
      validateMcpEndpointUrl(input.endpointUrl, input.allowedHosts ?? [], this.transportPolicy);
    } else if (input.transport === 'stdio') {
      validateStdioCommand(input.stdioCommand ?? null, input.stdioArgs ?? [], this.transportPolicy);
    }
  }

  public async createServer(input: CreateMcpServerInput): Promise<McpServerRecord> {
    this.validateServerConfig({
      transport: input.transport,
      endpointUrl: input.endpointUrl,
      stdioCommand: input.stdioCommand,
      stdioArgs: input.stdioArgs,
      allowedHosts: input.allowedHosts,
    });

    const slug = normalizeSlug(input.slug || input.name);
    const sanitizedConfig = redactMcpSecrets(input.transportConfig ?? {});
    const allowedHosts = (input.allowedHosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean);
    const maxConcurrency = Math.min(Math.max(input.maxConcurrency ?? 2, 1), 50);
    const timeoutMs = Math.min(Math.max(input.timeoutMs ?? 15000, 500), 60000);
    const rateLimitRpm = Math.min(Math.max(input.rateLimitRpm ?? 30, 1), 600);

    const configSnapshot = {
      slug,
      transport: input.transport,
      endpointUrl: input.endpointUrl ?? null,
      stdioCommand: input.stdioCommand ?? null,
      stdioArgs: input.stdioArgs ?? [],
      allowedHosts,
      maxConcurrency,
      timeoutMs,
      rateLimitRpm,
    };
    const configSha256 = computeConfigSha256(configSnapshot);

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.server_created',
      resourceType: 'mcp_server',
      resourceId: slug,
      outcome: 'allowed',
      requestId: input.requestId,
      details: { transport: input.transport, allowedHosts, isEnabled: false },
    });

    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        return await this.dbManager.withTransaction(async (tx) => {
          const [created] = await tx
            .insert(mcpServers)
            .values({
              slug,
              name: input.name.trim(),
              description: (input.description ?? '').trim(),
              ownerTenantId: input.tenantId,
              transport: input.transport,
              endpointUrl: input.endpointUrl ?? null,
              stdioCommand: input.stdioCommand ?? null,
              stdioArgs: input.stdioArgs ?? [],
              allowedHosts,
              transportConfig: sanitizedConfig,
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: {},
              status: 'disconnected',
              healthStatus: 'unknown',
              runtimeState: 'disabled',
              isEnabled: false,
              externalExecutionApproved: false,
              maxConcurrency,
              timeoutMs,
              rateLimitRpm,
              createdBy: isUuid(input.actorUserId) ? input.actorUserId : null,
              updatedBy: isUuid(input.actorUserId) ? input.actorUserId : null,
            })
            .returning();

          const [version] = await tx
            .insert(mcpServerVersions)
            .values({
              serverId: created!.id,
              versionNumber: 1,
              protocolVersion: MCP_PROTOCOL_VERSION,
              transport: input.transport,
              configSnapshot,
              capabilitiesSnapshot: {},
              configSha256,
              createdBy: isUuid(input.actorUserId) ? input.actorUserId : null,
            })
            .returning();

          const [finalRow] = await tx
            .update(mcpServers)
            .set({ activeVersionId: version!.id })
            .where(eq(mcpServers.id, created!.id))
            .returning();

          return mapServerRow(finalRow!);
        });
      } catch (err) {
        if (String(err).includes('duplicate key') || String(err).includes('unique')) {
          throw new ConflictError(`MCP server with name "${input.name}" or slug "${slug}" already exists`);
        }
        throw new ServiceUnavailableError('Failed to persist MCP server registration');
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for MCP server registry.');
    }

    const dup = Array.from(this.memoryServers.values()).find(
      (s) => s.name === input.name.trim() || (s.ownerTenantId === input.tenantId && s.slug === slug)
    );
    if (dup) {
      throw new ConflictError(`MCP server with name "${input.name}" or slug "${slug}" already exists`);
    }

    const now = new Date().toISOString();
    const serverId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const record: McpServerRecord = {
      id: serverId,
      slug,
      name: input.name.trim(),
      description: (input.description ?? '').trim(),
      ownerTenantId: input.tenantId,
      transport: input.transport,
      endpointUrl: input.endpointUrl ?? null,
      stdioCommand: input.stdioCommand ?? null,
      stdioArgs: input.stdioArgs ?? [],
      allowedHosts,
      transportConfig: sanitizedConfig,
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      authVaultRef: null,
      status: 'disconnected',
      healthStatus: 'unknown',
      runtimeState: 'disabled',
      isEnabled: false,
      externalExecutionApproved: false,
      maxConcurrency,
      timeoutMs,
      rateLimitRpm,
      consecutiveFailures: 0,
      activeVersionId: versionId,
      lastConnectedAt: null,
      lastHealthCheckAt: null,
      lastError: null,
      createdBy: input.actorUserId,
      updatedBy: input.actorUserId,
      createdAt: now,
      updatedAt: now,
    };
    this.memoryServers.set(serverId, record);
    this.memoryVersions.set(serverId, [
      {
        id: versionId,
        serverId,
        versionNumber: 1,
        protocolVersion: MCP_PROTOCOL_VERSION,
        transport: input.transport,
        configSnapshot,
        capabilitiesSnapshot: {},
        configSha256,
        createdBy: input.actorUserId,
        createdAt: now,
      },
    ]);
    return record;
  }

  public async getServer(serverId: string, tenantId?: string): Promise<McpServerRecord> {
    let record: McpServerRecord | null = null;
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(mcpServers)
        .where(eq(mcpServers.id, serverId))
        .limit(1);
      record = row ? mapServerRow(row) : null;
    } else {
      record = this.memoryServers.get(serverId) ?? null;
    }

    if (!record) throw new NotFoundError('MCP server not found');
    if (tenantId && record.ownerTenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to MCP server is denied');
    }
    return record;
  }

  public async listServers(tenantId?: string): Promise<McpServerRecord[]> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(mcpServers)
        .where(tenantId ? eq(mcpServers.ownerTenantId, tenantId) : undefined)
        .orderBy(desc(mcpServers.createdAt));
      return rows.map(mapServerRow);
    }

    return Array.from(this.memoryServers.values())
      .filter((s) => !tenantId || s.ownerTenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async listVersions(serverId: string, tenantId: string): Promise<McpServerVersionRecord[]> {
    await this.getServer(serverId, tenantId);
    if (this.dbManager && this.dbManager.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(mcpServerVersions)
        .where(eq(mcpServerVersions.serverId, serverId))
        .orderBy(desc(mcpServerVersions.versionNumber));
      return rows.map(mapVersionRow);
    }
    return [...(this.memoryVersions.get(serverId) ?? [])].sort(
      (a, b) => b.versionNumber - a.versionNumber
    );
  }

  public async updateServer(
    serverId: string,
    tenantId: string,
    input: UpdateMcpServerInput
  ): Promise<McpServerRecord> {
    const existing = await this.getServer(serverId, tenantId);
    const nextEndpoint = input.endpointUrl !== undefined ? input.endpointUrl : existing.endpointUrl;
    const nextCommand = input.stdioCommand !== undefined ? input.stdioCommand : existing.stdioCommand;
    const nextArgs = input.stdioArgs !== undefined ? input.stdioArgs : existing.stdioArgs;
    const nextAllowedHosts =
      input.allowedHosts !== undefined
        ? input.allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean)
        : existing.allowedHosts;

    this.validateServerConfig({
      transport: existing.transport,
      endpointUrl: nextEndpoint,
      stdioCommand: nextCommand,
      stdioArgs: nextArgs,
      allowedHosts: nextAllowedHosts,
    });

    const nextEnabled = input.isEnabled !== undefined ? input.isEnabled : existing.isEnabled;
    const nextExternalApproved =
      input.externalExecutionApproved !== undefined
        ? input.externalExecutionApproved
        : existing.externalExecutionApproved;
    const nextMaxConcurrency =
      input.maxConcurrency !== undefined
        ? Math.min(Math.max(input.maxConcurrency, 1), 50)
        : existing.maxConcurrency;
    const nextTimeoutMs =
      input.timeoutMs !== undefined
        ? Math.min(Math.max(input.timeoutMs, 500), 60000)
        : existing.timeoutMs;
    const nextRateLimitRpm =
      input.rateLimitRpm !== undefined
        ? Math.min(Math.max(input.rateLimitRpm, 1), 600)
        : existing.rateLimitRpm;
    const nextTransportConfig =
      input.transportConfig !== undefined
        ? redactMcpSecrets(input.transportConfig)
        : existing.transportConfig;

    const configSnapshot = {
      slug: existing.slug,
      transport: existing.transport,
      endpointUrl: nextEndpoint,
      stdioCommand: nextCommand,
      stdioArgs: nextArgs,
      allowedHosts: nextAllowedHosts,
      maxConcurrency: nextMaxConcurrency,
      timeoutMs: nextTimeoutMs,
      rateLimitRpm: nextRateLimitRpm,
    };
    const configSha256 = computeConfigSha256(configSnapshot);

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId,
      eventType: 'mcp.server_updated',
      resourceType: 'mcp_server',
      resourceId: serverId,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        isEnabled: nextEnabled,
        externalExecutionApproved: nextExternalApproved,
        configSha256,
      },
    });

    const now = new Date();
    if (this.dbManager && this.dbManager.isConfigured()) {
      return this.dbManager.withTransaction(async (tx) => {
        const versions = await tx
          .select({ versionNumber: mcpServerVersions.versionNumber })
          .from(mcpServerVersions)
          .where(eq(mcpServerVersions.serverId, serverId))
          .orderBy(desc(mcpServerVersions.versionNumber))
          .limit(1);
        const nextVersionNum = (versions[0]?.versionNumber ?? 0) + 1;

        const [version] = await tx
          .insert(mcpServerVersions)
          .values({
            serverId,
            versionNumber: nextVersionNum,
            protocolVersion: existing.protocolVersion,
            transport: existing.transport,
            configSnapshot,
            capabilitiesSnapshot: existing.capabilities,
            configSha256,
            createdBy: isUuid(input.actorUserId) ? input.actorUserId : null,
          })
          .returning();

        const [updated] = await tx
          .update(mcpServers)
          .set({
            name: input.name !== undefined ? input.name.trim() : existing.name,
            description:
              input.description !== undefined ? input.description.trim() : existing.description,
            endpointUrl: nextEndpoint,
            stdioCommand: nextCommand,
            stdioArgs: nextArgs,
            allowedHosts: nextAllowedHosts,
            transportConfig: nextTransportConfig,
            isEnabled: nextEnabled,
            externalExecutionApproved: nextExternalApproved,
            runtimeState: nextEnabled ? existing.runtimeState : 'disabled',
            maxConcurrency: nextMaxConcurrency,
            timeoutMs: nextTimeoutMs,
            rateLimitRpm: nextRateLimitRpm,
            activeVersionId: version!.id,
            updatedBy: isUuid(input.actorUserId) ? input.actorUserId : null,
            updatedAt: now,
          })
          .where(and(eq(mcpServers.id, serverId), eq(mcpServers.ownerTenantId, tenantId)))
          .returning();
        return mapServerRow(updated!);
      });
    }

    const versions = this.memoryVersions.get(serverId) ?? [];
    const nextVersionNum = (versions[versions.length - 1]?.versionNumber ?? 0) + 1;
    const version: McpServerVersionRecord = {
      id: crypto.randomUUID(),
      serverId,
      versionNumber: nextVersionNum,
      protocolVersion: existing.protocolVersion,
      transport: existing.transport,
      configSnapshot,
      capabilitiesSnapshot: existing.capabilities,
      configSha256,
      createdBy: input.actorUserId,
      createdAt: now.toISOString(),
    };
    versions.push(version);
    this.memoryVersions.set(serverId, versions);

    const updated: McpServerRecord = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      endpointUrl: nextEndpoint,
      stdioCommand: nextCommand,
      stdioArgs: nextArgs,
      allowedHosts: nextAllowedHosts,
      transportConfig: nextTransportConfig,
      isEnabled: nextEnabled,
      externalExecutionApproved: nextExternalApproved,
      runtimeState: nextEnabled ? existing.runtimeState : 'disabled',
      maxConcurrency: nextMaxConcurrency,
      timeoutMs: nextTimeoutMs,
      rateLimitRpm: nextRateLimitRpm,
      activeVersionId: version.id,
      updatedBy: input.actorUserId,
      updatedAt: now.toISOString(),
    };
    this.memoryServers.set(serverId, updated);
    return updated;
  }

  public async recordRuntimeTelemetry(
    serverId: string,
    patch: {
      status?: 'connected' | 'disconnected' | 'error';
      healthStatus?: McpServerHealthStatus;
      runtimeState?: McpRuntimeState;
      capabilities?: McpServerCapabilities;
      consecutiveFailures?: number;
      lastConnectedAt?: Date | null;
      lastHealthCheckAt?: Date | null;
      lastError?: string | null;
    }
  ): Promise<void> {
    const safeError =
      patch.lastError !== undefined && patch.lastError !== null
        ? redactMcpSecrets(patch.lastError).slice(0, 500)
        : patch.lastError;
    if (this.dbManager && this.dbManager.isConfigured()) {
      await this.dbManager
        .getDb()
        .update(mcpServers)
        .set({
          ...(patch.status ? { status: patch.status } : {}),
          ...(patch.healthStatus ? { healthStatus: patch.healthStatus } : {}),
          ...(patch.runtimeState ? { runtimeState: patch.runtimeState } : {}),
          ...(patch.capabilities ? { capabilities: patch.capabilities } : {}),
          ...(patch.consecutiveFailures !== undefined
            ? { consecutiveFailures: patch.consecutiveFailures }
            : {}),
          ...(patch.lastConnectedAt !== undefined
            ? { lastConnectedAt: patch.lastConnectedAt }
            : {}),
          ...(patch.lastHealthCheckAt !== undefined
            ? { lastHealthCheckAt: patch.lastHealthCheckAt }
            : {}),
          ...(safeError !== undefined ? { lastError: safeError } : {}),
          updatedAt: new Date(),
        })
        .where(eq(mcpServers.id, serverId));
      return;
    }

    const existing = this.memoryServers.get(serverId);
    if (!existing) return;
    this.memoryServers.set(serverId, {
      ...existing,
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.healthStatus ? { healthStatus: patch.healthStatus } : {}),
      ...(patch.runtimeState ? { runtimeState: patch.runtimeState } : {}),
      ...(patch.capabilities ? { capabilities: patch.capabilities } : {}),
      ...(patch.consecutiveFailures !== undefined
        ? { consecutiveFailures: patch.consecutiveFailures }
        : {}),
      ...(patch.lastConnectedAt !== undefined
        ? { lastConnectedAt: patch.lastConnectedAt ? patch.lastConnectedAt.toISOString() : null }
        : {}),
      ...(patch.lastHealthCheckAt !== undefined
        ? { lastHealthCheckAt: patch.lastHealthCheckAt ? patch.lastHealthCheckAt.toISOString() : null }
        : {}),
      ...(safeError !== undefined ? { lastError: safeError } : {}),
      updatedAt: new Date().toISOString(),
    });
  }
}

function mapServerRow(row: typeof mcpServers.$inferSelect): McpServerRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    ownerTenantId: row.ownerTenantId,
    transport: row.transport as McpTransport,
    endpointUrl: row.endpointUrl ?? null,
    stdioCommand: row.stdioCommand ?? null,
    stdioArgs: Array.isArray(row.stdioArgs) ? (row.stdioArgs as string[]) : [],
    allowedHosts: Array.isArray(row.allowedHosts) ? (row.allowedHosts as string[]) : [],
    transportConfig: (row.transportConfig ?? {}) as Record<string, unknown>,
    protocolVersion: row.protocolVersion,
    capabilities: (row.capabilities ?? {}) as McpServerCapabilities,
    authVaultRef: row.authVaultRef ?? null,
    status: row.status as 'connected' | 'disconnected' | 'error',
    healthStatus: row.healthStatus as McpServerHealthStatus,
    runtimeState: row.runtimeState as McpRuntimeState,
    isEnabled: row.isEnabled,
    externalExecutionApproved: row.externalExecutionApproved,
    maxConcurrency: row.maxConcurrency,
    timeoutMs: row.timeoutMs,
    rateLimitRpm: row.rateLimitRpm,
    consecutiveFailures: row.consecutiveFailures,
    activeVersionId: row.activeVersionId ?? null,
    lastConnectedAt: row.lastConnectedAt ? row.lastConnectedAt.toISOString() : null,
    lastHealthCheckAt: row.lastHealthCheckAt ? row.lastHealthCheckAt.toISOString() : null,
    lastError: row.lastError ?? null,
    createdBy: row.createdBy ?? null,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapVersionRow(row: typeof mcpServerVersions.$inferSelect): McpServerVersionRecord {
  return {
    id: row.id,
    serverId: row.serverId,
    versionNumber: row.versionNumber,
    protocolVersion: row.protocolVersion,
    transport: row.transport as McpTransport,
    configSnapshot: (row.configSnapshot ?? {}) as Record<string, unknown>,
    capabilitiesSnapshot: (row.capabilitiesSnapshot ?? {}) as McpServerCapabilities,
    configSha256: row.configSha256,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
