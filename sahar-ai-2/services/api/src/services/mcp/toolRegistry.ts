import { Ajv, type ErrorObject } from 'ajv';
import addFormatsModule from 'ajv-formats';
import { and, eq } from 'drizzle-orm';
import type {
  McpPermissionMode,
  McpToolAnnotations,
  McpToolClassification,
  McpToolRecord,
  RiskLevel,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { mcpTools } from '../../db/schema.js';
import { NotFoundError, ServiceUnavailableError, ValidationError } from '../../lib/errors.js';
import { computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import type { McpAuditService } from './audit.js';
import type { DiscoveredMcpToolRaw } from './transports.js';

const MAX_SCHEMA_BYTES = 65_536;
const MAX_SCHEMA_DEPTH = 8;
const FORBIDDEN_SCHEMA_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const DESTRUCTIVE_NAME_RE =
  /(^|[_\-.])(delete|destroy|drop|truncate|purge|wipe|kill|remove|unlink|exec|execute_cmd|shell|bash|powershell|eval|sudo|format|reset_all)($|[_\-.])/i;
const WRITE_NAME_RE =
  /(^|[_\-.])(create|write|update|upsert|patch|put|post|send|publish|deploy|modify|insert|replace|set|charge|transfer|approve|revoke|ban|disable|enable)($|[_\-.])/i;

const ajvInstance = new Ajv({
  allErrors: true,
  strict: false,
  validateFormats: true,
  removeAdditional: false,
});
const addFormatsFn = (
  typeof addFormatsModule === 'function'
    ? addFormatsModule
    : (addFormatsModule as unknown as { default: (ajv: Ajv) => void }).default
) as (ajv: Ajv) => void;
addFormatsFn(ajvInstance);

export function computeSchemaHash(schema: Record<string, unknown>): string {
  return computeCanonicalSha256(schema);
}

export function computeCanonicalArgsHash(args: Record<string, unknown>): string {
  return computeCanonicalSha256(args);
}

function inspectSchemaSafety(node: unknown, depth: number, errors: string[]): void {
  if (depth > MAX_SCHEMA_DEPTH) {
    errors.push(`Schema exceeds maximum nesting depth (${MAX_SCHEMA_DEPTH})`);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) inspectSchemaSafety(item, depth + 1, errors);
    return;
  }
  for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
    if (FORBIDDEN_SCHEMA_KEYS.has(key)) {
      errors.push(`Schema contains prohibited key "${key}"`);
      return;
    }
    inspectSchemaSafety(val, depth + 1, errors);
  }
}

export function validateToolInputSchema(schema: unknown): {
  valid: boolean;
  errors: string[];
  normalized: Record<string, unknown>;
} {
  const errors: string[] = [];
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { valid: false, errors: ['Tool inputSchema must be a JSON object'], normalized: {} };
  }
  const obj = schema as Record<string, unknown>;
  const serialized = (() => {
    try {
      return JSON.stringify(obj);
    } catch {
      return null;
    }
  })();
  if (!serialized) {
    return { valid: false, errors: ['Tool inputSchema is not JSON-serializable'], normalized: {} };
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_SCHEMA_BYTES) {
    return {
      valid: false,
      errors: [`Tool inputSchema exceeds max allowed size (${MAX_SCHEMA_BYTES} bytes)`],
      normalized: {},
    };
  }

  inspectSchemaSafety(obj, 0, errors);
  if (obj.type !== undefined && obj.type !== 'object') {
    errors.push('Root tool inputSchema.type must be "object"');
  }
  if (obj.type === undefined && obj.properties !== undefined) {
    errors.push('Tool inputSchema declaring properties must explicitly set type: "object"');
  }

  if (errors.length === 0) {
    try {
      ajvInstance.compile(obj);
    } catch (err) {
      errors.push(`Invalid JSON Schema: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { valid: errors.length === 0, errors, normalized: obj };
}

/**
 * Validates runtime tool arguments against the tool's registered JSON Schema.
 * Rejects prototype-pollution keys and oversized payloads before execution.
 */
export function validateToolArguments(
  inputSchema: Record<string, unknown>,
  args: unknown
): { valid: boolean; errors: string[] } {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { valid: false, errors: ['Tool arguments must be a JSON object'] };
  }
  const pollutionErrors: string[] = [];
  inspectSchemaSafety(args, 0, pollutionErrors);
  if (pollutionErrors.length > 0) {
    return { valid: false, errors: pollutionErrors };
  }

  try {
    const validate = ajvInstance.compile(inputSchema);
    const ok = validate(args);
    if (!ok) {
      const msgs = (validate.errors ?? []).map(
        (e: ErrorObject) => `${e.instancePath || '/'} ${e.message ?? 'invalid value'}`
      );
      return { valid: false, errors: msgs.slice(0, 10) };
    }
    return { valid: true, errors: [] };
  } catch (err) {
    return {
      valid: false,
      errors: [`Schema compilation failed: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}

/**
 * Conservative capability classification:
 * - Never auto-trusts ambiguous tools as read_only.
 * - Any destructive hint/name => `destructive` / `critical`.
 * - Write hint/name => `write` / `high`.
 * - Explicit `readOnlyHint: true` (with no write/destructive name flags) => `read_only` / `low`.
 * - Otherwise => `unknown` / `high`.
 */
export function classifyDiscoveredTool(
  toolName: string,
  annotations?: McpToolAnnotations
): {
  classification: McpToolClassification;
  riskLevel: RiskLevel;
  requiresHumanApproval: boolean;
} {
  if (annotations?.destructiveHint === true || DESTRUCTIVE_NAME_RE.test(toolName)) {
    return { classification: 'destructive', riskLevel: 'critical', requiresHumanApproval: true };
  }
  if (annotations?.readOnlyHint === false || WRITE_NAME_RE.test(toolName)) {
    return { classification: 'write', riskLevel: 'high', requiresHumanApproval: true };
  }
  if (annotations?.readOnlyHint === true) {
    return { classification: 'read_only', riskLevel: 'low', requiresHumanApproval: false };
  }
  return { classification: 'unknown', riskLevel: 'high', requiresHumanApproval: true };
}

/**
 * Tool Discovery and Registry Service.
 * Newly discovered tools ALWAYS default to `permissionMode: 'deny'` and
 * `isEnabled: false` until a human SUPER_ADMIN explicitly reviews and enables them.
 */
export class McpToolRegistryService {
  private readonly dbManager: DatabaseManager | null;
  private readonly auditService: McpAuditService;
  private readonly strictMode: boolean;
  private readonly memoryTools = new Map<string, McpToolRecord>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    auditService: McpAuditService;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.auditService = deps.auditService;
    this.strictMode = deps.strictMode;
  }

  public async registerDiscoveredTools(input: {
    serverId: string;
    serverVersionId?: string | null;
    tenantId: string;
    rawTools: DiscoveredMcpToolRaw[];
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
  }): Promise<{ tools: McpToolRecord[]; validCount: number; invalidCount: number }> {
    const savedTools: McpToolRecord[] = [];
    let validCount = 0;
    let invalidCount = 0;

    for (const raw of input.rawTools) {
      const safeName = (raw.name ?? '').trim();
      if (!/^[a-zA-Z0-9._-]{1,128}$/.test(safeName)) {
        invalidCount++;
        continue;
      }

      const schemaCheck = validateToolInputSchema(raw.inputSchema);
      if (schemaCheck.valid) validCount++;
      else invalidCount++;

      const schemaHash = computeSchemaHash(schemaCheck.normalized);
      const classified = classifyDiscoveredTool(safeName, raw.annotations);
      const now = new Date();

      if (this.dbManager && this.dbManager.isConfigured()) {
        try {
          const [existing] = await this.dbManager
            .getDb()
            .select()
            .from(mcpTools)
            .where(and(eq(mcpTools.serverId, input.serverId), eq(mcpTools.toolName, safeName)))
            .limit(1);

          const schemaChanged = existing ? existing.schemaHash !== schemaHash : true;
          const [row] = await this.dbManager
            .getDb()
            .insert(mcpTools)
            .values({
              serverId: input.serverId,
              serverVersionId: input.serverVersionId ?? null,
              toolName: safeName,
              title: (raw.title ?? '').slice(0, 160),
              description: (raw.description ?? '').slice(0, 2000),
              inputSchema: schemaCheck.normalized,
              outputSchema: raw.outputSchema ?? null,
              annotations: raw.annotations ?? {},
              classification: classified.classification,
              schemaHash,
              isSchemaValid: schemaCheck.valid,
              schemaValidationErrors: schemaCheck.errors,
              permissionMode: 'deny',
              riskLevel: classified.riskLevel,
              requiresHumanApproval: classified.requiresHumanApproval,
              isEnabled: false,
              discoveredAt: now,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [mcpTools.serverId, mcpTools.toolName],
              set: {
                serverVersionId: input.serverVersionId ?? existing?.serverVersionId ?? null,
                title: (raw.title ?? '').slice(0, 160),
                description: (raw.description ?? '').slice(0, 2000),
                inputSchema: schemaCheck.normalized,
                outputSchema: raw.outputSchema ?? null,
                annotations: raw.annotations ?? {},
                classification: classified.classification,
                schemaHash,
                isSchemaValid: schemaCheck.valid,
                schemaValidationErrors: schemaCheck.errors,
                // If schema changed or became invalid, automatically fail-closed & disable!
                ...(schemaChanged || !schemaCheck.valid
                  ? {
                      isEnabled: false,
                      permissionMode: 'deny',
                      requiresHumanApproval: true,
                      riskLevel: classified.riskLevel,
                    }
                  : {}),
                updatedAt: now,
              },
            })
            .returning();
          savedTools.push(mapToolRow(row!));
        } catch {
          throw new ServiceUnavailableError('Failed to persist discovered MCP tools');
        }
      } else {
        if (this.strictMode) {
          throw new ServiceUnavailableError('PostgreSQL is required for MCP tool registry.');
        }
        const existing = Array.from(this.memoryTools.values()).find(
          (t) => t.serverId === input.serverId && t.toolName === safeName
        );
        const schemaChanged = existing ? existing.schemaHash !== schemaHash : true;
        const rec: McpToolRecord = {
          id: existing?.id ?? crypto.randomUUID(),
          serverId: input.serverId,
          serverVersionId: input.serverVersionId ?? existing?.serverVersionId ?? null,
          toolName: safeName,
          title: (raw.title ?? '').slice(0, 160),
          description: (raw.description ?? '').slice(0, 2000),
          inputSchema: schemaCheck.normalized,
          outputSchema: raw.outputSchema ?? null,
          annotations: raw.annotations ?? {},
          classification: classified.classification,
          schemaHash,
          isSchemaValid: schemaCheck.valid,
          schemaValidationErrors: schemaCheck.errors,
          permissionMode:
            existing && !schemaChanged && schemaCheck.valid ? existing.permissionMode : 'deny',
          riskLevel:
            existing && !schemaChanged && schemaCheck.valid
              ? existing.riskLevel
              : classified.riskLevel,
          rateLimitRpm: existing?.rateLimitRpm ?? 15,
          timeoutMs: existing?.timeoutMs ?? 15000,
          maxOutputBytes: existing?.maxOutputBytes ?? 262_144,
          requiresHumanApproval:
            existing && !schemaChanged && schemaCheck.valid
              ? existing.requiresHumanApproval
              : classified.requiresHumanApproval,
          isEnabled: existing && !schemaChanged && schemaCheck.valid ? existing.isEnabled : false,
          discoveredAt: existing?.discoveredAt ?? now.toISOString(),
          updatedAt: now.toISOString(),
        };
        this.memoryTools.set(rec.id, rec);
        savedTools.push(rec);
      }
    }

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.tools_discovered',
      resourceType: 'mcp_server',
      resourceId: input.serverId,
      outcome: 'allowed',
      requestId: input.requestId,
      details: { total: input.rawTools.length, validCount, invalidCount },
    });

    return { tools: savedTools, validCount, invalidCount };
  }

  public async getTool(toolId: string): Promise<McpToolRecord> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(mcpTools)
        .where(eq(mcpTools.id, toolId))
        .limit(1);
      if (!row) throw new NotFoundError('MCP tool not found');
      return mapToolRow(row);
    }
    const found = this.memoryTools.get(toolId);
    if (!found) throw new NotFoundError('MCP tool not found');
    return found;
  }

  public async listToolsForServer(serverId: string): Promise<McpToolRecord[]> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(mcpTools)
        .where(eq(mcpTools.serverId, serverId));
      return rows.map(mapToolRow);
    }
    return Array.from(this.memoryTools.values()).filter((t) => t.serverId === serverId);
  }

  public async listAllTools(): Promise<McpToolRecord[]> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const rows = await this.dbManager.getDb().select().from(mcpTools);
      return rows.map(mapToolRow);
    }
    return Array.from(this.memoryTools.values());
  }

  public async updateToolPolicy(input: {
    toolId: string;
    tenantId: string;
    permissionMode?: McpPermissionMode;
    riskLevel?: RiskLevel;
    requiresHumanApproval?: boolean;
    rateLimitRpm?: number;
    timeoutMs?: number;
    maxOutputBytes?: number;
    isEnabled?: boolean;
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
  }): Promise<McpToolRecord> {
    const existing = await this.getTool(input.toolId);
    const nextEnabled = input.isEnabled !== undefined ? input.isEnabled : existing.isEnabled;

    if (nextEnabled && !existing.isSchemaValid) {
      throw new ValidationError('Cannot enable an MCP tool with an invalid JSON Schema');
    }

    const nextMode = input.permissionMode ?? existing.permissionMode;
    // Sensitive / destructive / write / unknown tools can NEVER be set to read_only_auto
    if (nextMode === 'read_only_auto' && existing.classification !== 'read_only') {
      throw new ValidationError(
        `Tool "${existing.toolName}" classified as "${existing.classification}" cannot use permissionMode "read_only_auto"`
      );
    }

    const nextRequiresApproval =
      existing.classification === 'destructive'
        ? true
        : input.requiresHumanApproval !== undefined
          ? input.requiresHumanApproval
          : nextMode === 'require_approval' || existing.classification !== 'read_only';

    const nextRateLimit =
      input.rateLimitRpm !== undefined
        ? Math.min(Math.max(input.rateLimitRpm, 1), 600)
        : existing.rateLimitRpm;
    const nextTimeoutMs =
      input.timeoutMs !== undefined
        ? Math.min(Math.max(input.timeoutMs, 500), 60000)
        : existing.timeoutMs;
    const nextMaxOutput =
      input.maxOutputBytes !== undefined
        ? Math.min(Math.max(input.maxOutputBytes, 1024), 2_097_152)
        : existing.maxOutputBytes;

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.tool_policy_updated',
      resourceType: 'mcp_tool',
      resourceId: existing.id,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        toolName: existing.toolName,
        permissionMode: nextMode,
        isEnabled: nextEnabled,
        requiresHumanApproval: nextRequiresApproval,
      },
    });

    const now = new Date();
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .update(mcpTools)
        .set({
          permissionMode: nextMode,
          riskLevel: input.riskLevel ?? existing.riskLevel,
          requiresHumanApproval: nextRequiresApproval,
          rateLimitRpm: nextRateLimit,
          timeoutMs: nextTimeoutMs,
          maxOutputBytes: nextMaxOutput,
          isEnabled: nextEnabled,
          updatedAt: now,
        })
        .where(eq(mcpTools.id, input.toolId))
        .returning();
      return mapToolRow(row!);
    }

    const updated: McpToolRecord = {
      ...existing,
      permissionMode: nextMode,
      riskLevel: input.riskLevel ?? existing.riskLevel,
      requiresHumanApproval: nextRequiresApproval,
      rateLimitRpm: nextRateLimit,
      timeoutMs: nextTimeoutMs,
      maxOutputBytes: nextMaxOutput,
      isEnabled: nextEnabled,
      updatedAt: now.toISOString(),
    };
    this.memoryTools.set(existing.id, updated);
    return updated;
  }
}

function mapToolRow(row: typeof mcpTools.$inferSelect): McpToolRecord {
  return {
    id: row.id,
    serverId: row.serverId,
    serverVersionId: row.serverVersionId ?? null,
    toolName: row.toolName,
    title: row.title,
    description: row.description,
    inputSchema: (row.inputSchema ?? {}) as Record<string, unknown>,
    outputSchema: (row.outputSchema ?? null) as Record<string, unknown> | null,
    annotations: (row.annotations ?? {}) as McpToolAnnotations,
    classification: row.classification as McpToolClassification,
    schemaHash: row.schemaHash,
    isSchemaValid: row.isSchemaValid,
    schemaValidationErrors: Array.isArray(row.schemaValidationErrors)
      ? (row.schemaValidationErrors as string[])
      : [],
    permissionMode: row.permissionMode as McpPermissionMode,
    riskLevel: row.riskLevel as RiskLevel,
    rateLimitRpm: row.rateLimitRpm,
    timeoutMs: row.timeoutMs,
    maxOutputBytes: row.maxOutputBytes,
    requiresHumanApproval: row.requiresHumanApproval,
    isEnabled: row.isEnabled,
    discoveredAt: row.discoveredAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
