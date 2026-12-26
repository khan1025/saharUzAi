import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { McpCredentialAuthType, McpCredentialReferenceDto } from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { mcpCredentialsReferences, secretVaultEntries } from '../../db/schema.js';
import { ForbiddenError, NotFoundError, ServiceUnavailableError, ValidationError } from '../../lib/errors.js';
import { buildMaskedHint } from '../vault/secretVault.js';
import type { MasterKeyProvider } from '../vault/kmsProvider.js';
import type { McpAuditService } from './audit.js';

const FORBIDDEN_HEADERS = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'upgrade',
  'te',
  'keep-alive',
  'proxy-connection',
  'cookie',
]);

const FORBIDDEN_ENV_VARS = new Set([
  'PATH',
  'HOME',
  'USER',
  'SHELL',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'NODE_OPTIONS',
  'NODE_PATH',
  'VAULT_MASTER_KEY',
  'VAULT_PREVIOUS_MASTER_KEYS',
  'SQL_PASSWORD',
  'SQL_ADMIN_PASSWORD',
  'REDIS_PASSWORD',
  'FIREBASE_PROJECT_ID',
  'GOOGLE_APPLICATION_CREDENTIALS',
]);

interface StoredMcpSecretEnvelope {
  scope: 'mcp';
  refKey: string;
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  wrappedDekB64: string;
  keyVersion: number;
  maskedHint: string;
}

export interface ResolvedMcpAuth {
  headers: Record<string, string>;
  env: Record<string, string>;
  /** Server-side only list used to redact leaked values before logging/output. */
  secretValuesForRedaction: string[];
}

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function validateHeaderName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    throw new ValidationError(`Invalid HTTP header name: "${trimmed}"`);
  }
  if (FORBIDDEN_HEADERS.has(trimmed.toLowerCase())) {
    throw new ValidationError(`Header "${trimmed}" is not permitted for MCP credential injection`);
  }
  return trimmed;
}

function validateEnvVarName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Z_][A-Z0-9_]{1,63}$/.test(trimmed)) {
    throw new ValidationError(`Invalid stdio env var name: "${trimmed}"`);
  }
  if (FORBIDDEN_ENV_VARS.has(trimmed)) {
    throw new ValidationError(`Environment variable "${trimmed}" is protected and cannot be overridden`);
  }
  return trimmed;
}

/**
 * Manages encrypted MCP credential references strictly scoped to `secret_vault_entries.scope = 'mcp'`.
 * Plaintext secrets are NEVER stored in MCP tables, returned to callers/UI, logged, or placed in AI context.
 */
export class McpCredentialsService {
  private readonly dbManager: DatabaseManager | null;
  private readonly masterKeyProvider: MasterKeyProvider;
  private readonly auditService: McpAuditService;
  private readonly strictMode: boolean;
  private readonly memoryRefs = new Map<string, McpCredentialReferenceDto>();
  private readonly memorySecrets = new Map<string, StoredMcpSecretEnvelope>();

  constructor(deps: {
    dbManager: DatabaseManager | null;
    masterKeyProvider: MasterKeyProvider;
    auditService: McpAuditService;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.masterKeyProvider = deps.masterKeyProvider;
    this.auditService = deps.auditService;
    this.strictMode = deps.strictMode;
  }

  private encryptMcpSecret(refKey: string, plaintext: string): StoredMcpSecretEnvelope {
    const trimmed = plaintext.trim();
    if (!trimmed) {
      throw new ValidationError('Credential secret value cannot be empty');
    }
    const dek = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const dataAad = Buffer.from(`mcp:${refKey}`, 'utf8');
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(dataAad);
    const ciphertext = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const keyVersion = this.masterKeyProvider.activeVersion;
    const wrapped = this.masterKeyProvider.wrapDek(dek, `dek:mcp:${refKey}:${keyVersion}`);
    dek.fill(0);

    return {
      scope: 'mcp',
      refKey,
      ciphertextB64: ciphertext.toString('base64'),
      ivB64: iv.toString('base64'),
      authTagB64: authTag.toString('base64'),
      wrappedDekB64: wrapped.wrappedDekB64,
      keyVersion: wrapped.keyVersion,
      maskedHint: buildMaskedHint(trimmed),
    };
  }

  private decryptMcpSecret(row: StoredMcpSecretEnvelope): string {
    const dek = this.masterKeyProvider.unwrapDek(
      row.wrappedDekB64,
      row.keyVersion,
      `dek:mcp:${row.refKey}:${row.keyVersion}`
    );
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        dek,
        Buffer.from(row.ivB64, 'base64')
      );
      decipher.setAAD(Buffer.from(`mcp:${row.refKey}`, 'utf8'));
      decipher.setAuthTag(Buffer.from(row.authTagB64, 'base64'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(row.ciphertextB64, 'base64')),
        decipher.final(),
      ]);
      return plain.toString('utf8');
    } finally {
      dek.fill(0);
    }
  }

  public async upsertCredential(input: {
    serverId: string;
    tenantId: string;
    label: string;
    authType: McpCredentialAuthType;
    headerName?: string | null;
    envVarName?: string | null;
    secretValue: string;
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
  }): Promise<McpCredentialReferenceDto> {
    if (input.authType === 'none') {
      throw new ValidationError('authType "none" does not accept a credential secret');
    }
    const headerName =
      input.authType === 'api_key_header' || input.authType === 'custom_header'
        ? validateHeaderName(input.headerName ?? '')
        : input.authType === 'bearer_token' || input.authType === 'basic_auth'
          ? 'Authorization'
          : null;
    const envVarName =
      input.authType === 'stdio_env' ? validateEnvVarName(input.envVarName ?? '') : null;

    const normalizedLabel = input.label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .slice(0, 64);
    if (!normalizedLabel) {
      throw new ValidationError('Credential label must contain alphanumeric characters');
    }

    const vaultRefKey = `mcp:${input.tenantId}:${input.serverId}:${normalizedLabel}`;
    const envelope = this.encryptMcpSecret(vaultRefKey, input.secretValue);

    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.credential_upsert',
      resourceType: 'mcp_credential',
      resourceId: vaultRefKey,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        serverId: input.serverId,
        label: normalizedLabel,
        authType: input.authType,
        headerName,
        envVarName,
        maskedHint: envelope.maskedHint,
        keyVersion: envelope.keyVersion,
      },
      knownSecrets: [input.secretValue],
    });

    const now = new Date();
    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        const saved = await this.dbManager.withTransaction(async (tx) => {
          await tx
            .insert(secretVaultEntries)
            .values({
              scope: 'mcp',
              refKey: vaultRefKey,
              ciphertextB64: envelope.ciphertextB64,
              ivB64: envelope.ivB64,
              authTagB64: envelope.authTagB64,
              wrappedDekB64: envelope.wrappedDekB64,
              keyVersion: envelope.keyVersion,
              maskedHint: envelope.maskedHint,
              updatedBy: isUuid(input.actorUserId) ? input.actorUserId : null,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: secretVaultEntries.refKey,
              set: {
                ciphertextB64: envelope.ciphertextB64,
                ivB64: envelope.ivB64,
                authTagB64: envelope.authTagB64,
                wrappedDekB64: envelope.wrappedDekB64,
                keyVersion: envelope.keyVersion,
                maskedHint: envelope.maskedHint,
                updatedBy: isUuid(input.actorUserId) ? input.actorUserId : null,
                updatedAt: now,
              },
            });

          const [refRow] = await tx
            .insert(mcpCredentialsReferences)
            .values({
              serverId: input.serverId,
              tenantId: input.tenantId,
              label: normalizedLabel,
              authType: input.authType,
              headerName,
              envVarName,
              vaultRefKey,
              maskedHint: envelope.maskedHint,
              keyVersion: envelope.keyVersion,
              isActive: true,
              lastRotatedAt: now,
              createdBy: isUuid(input.actorUserId) ? input.actorUserId : null,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [mcpCredentialsReferences.serverId, mcpCredentialsReferences.label],
              set: {
                authType: input.authType,
                headerName,
                envVarName,
                vaultRefKey,
                maskedHint: envelope.maskedHint,
                keyVersion: envelope.keyVersion,
                isActive: true,
                lastRotatedAt: now,
                updatedAt: now,
              },
            })
            .returning();
          return refRow!;
        });
        return mapCredRow(saved);
      } catch (err) {
        throw new ServiceUnavailableError(
          `Failed to persist encrypted MCP credential reference: ${err instanceof Error ? err.message : 'db_error'}`
        );
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required to store MCP credentials.');
    }

    this.memorySecrets.set(vaultRefKey, envelope);
    const existing = Array.from(this.memoryRefs.values()).find(
      (r) => r.serverId === input.serverId && r.label === normalizedLabel
    );
    const dto: McpCredentialReferenceDto = {
      id: existing?.id ?? crypto.randomUUID(),
      serverId: input.serverId,
      tenantId: input.tenantId,
      label: normalizedLabel,
      authType: input.authType,
      headerName,
      envVarName,
      vaultRefKey,
      maskedHint: envelope.maskedHint,
      keyVersion: envelope.keyVersion,
      isActive: true,
      lastRotatedAt: now.toISOString(),
      createdAt: existing?.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.memoryRefs.set(dto.id, dto);
    return dto;
  }

  public async listCredentialReferences(
    serverId: string,
    tenantId: string
  ): Promise<McpCredentialReferenceDto[]> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(mcpCredentialsReferences)
        .where(
          and(
            eq(mcpCredentialsReferences.serverId, serverId),
            eq(mcpCredentialsReferences.tenantId, tenantId)
          )
        );
      return rows.map(mapCredRow);
    }

    return Array.from(this.memoryRefs.values()).filter(
      (r) => r.serverId === serverId && r.tenantId === tenantId
    );
  }

  public async revokeCredential(input: {
    credentialId: string;
    tenantId: string;
    actorUserId: string;
    actorRole: string;
    requestId?: string | null;
  }): Promise<void> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [found] = await this.dbManager
        .getDb()
        .select()
        .from(mcpCredentialsReferences)
        .where(eq(mcpCredentialsReferences.id, input.credentialId))
        .limit(1);
      if (!found) throw new NotFoundError('MCP credential reference not found');
      if (found.tenantId && found.tenantId !== input.tenantId) {
        throw new ForbiddenError('Cross-tenant credential access denied');
      }
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        tenantId: input.tenantId,
        eventType: 'mcp.credential_revoked',
        resourceType: 'mcp_credential',
        resourceId: found.vaultRefKey,
        outcome: 'allowed',
        requestId: input.requestId,
      });
      await this.dbManager.withTransaction(async (tx) => {
        await tx
          .delete(mcpCredentialsReferences)
          .where(eq(mcpCredentialsReferences.id, found.id));
        await tx
          .delete(secretVaultEntries)
          .where(eq(secretVaultEntries.refKey, found.vaultRefKey));
      });
      return;
    }

    const found = this.memoryRefs.get(input.credentialId);
    if (!found) throw new NotFoundError('MCP credential reference not found');
    if (found.tenantId && found.tenantId !== input.tenantId) {
      throw new ForbiddenError('Cross-tenant credential access denied');
    }
    await this.auditService.recordMandatoryAudit({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      tenantId: input.tenantId,
      eventType: 'mcp.credential_revoked',
      resourceType: 'mcp_credential',
      resourceId: found.vaultRefKey,
      outcome: 'allowed',
      requestId: input.requestId,
    });
    this.memoryRefs.delete(found.id);
    this.memorySecrets.delete(found.vaultRefKey);
  }

  /**
   * Internal server-side resolution strictly for transport connection setup.
   * NEVER expose returned values to HTTP routes, logs, or model context.
   */
  public async resolveAuthInjection(
    serverId: string,
    tenantId: string
  ): Promise<ResolvedMcpAuth> {
    const refs = await this.listCredentialReferences(serverId, tenantId);
    const headers: Record<string, string> = {};
    const env: Record<string, string> = {};
    const secretValuesForRedaction: string[] = [];

    for (const ref of refs) {
      if (!ref.isActive || ref.authType === 'none') continue;
      const secret = await this.decryptByRefKey(ref.vaultRefKey);
      if (!secret) continue;
      secretValuesForRedaction.push(secret);

      if (ref.authType === 'bearer_token') {
        const headerVal = `Bearer ${secret}`;
        headers['Authorization'] = headerVal;
        secretValuesForRedaction.push(headerVal);
      } else if (ref.authType === 'basic_auth') {
        const encoded = Buffer.from(secret, 'utf8').toString('base64');
        const headerVal = `Basic ${encoded}`;
        headers['Authorization'] = headerVal;
        secretValuesForRedaction.push(headerVal, encoded);
      } else if (
        (ref.authType === 'api_key_header' || ref.authType === 'custom_header') &&
        ref.headerName
      ) {
        headers[validateHeaderName(ref.headerName)] = secret;
      } else if (ref.authType === 'stdio_env' && ref.envVarName) {
        env[validateEnvVarName(ref.envVarName)] = secret;
      }
    }

    return { headers, env, secretValuesForRedaction };
  }

  private async decryptByRefKey(refKey: string): Promise<string | null> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(secretVaultEntries)
        .where(and(eq(secretVaultEntries.refKey, refKey), eq(secretVaultEntries.scope, 'mcp')))
        .limit(1);
      if (!row || !row.wrappedDekB64) return null;
      return this.decryptMcpSecret({
        scope: 'mcp',
        refKey: row.refKey,
        ciphertextB64: row.ciphertextB64,
        ivB64: row.ivB64,
        authTagB64: row.authTagB64,
        wrappedDekB64: row.wrappedDekB64,
        keyVersion: row.keyVersion,
        maskedHint: row.maskedHint,
      });
    }
    const env = this.memorySecrets.get(refKey);
    return env ? this.decryptMcpSecret(env) : null;
  }
}

function mapCredRow(row: typeof mcpCredentialsReferences.$inferSelect): McpCredentialReferenceDto {
  return {
    id: row.id,
    serverId: row.serverId,
    tenantId: row.tenantId ?? null,
    label: row.label,
    authType: row.authType as McpCredentialAuthType,
    headerName: row.headerName ?? null,
    envVarName: row.envVarName ?? null,
    vaultRefKey: row.vaultRefKey,
    maskedHint: row.maskedHint,
    keyVersion: row.keyVersion,
    isActive: row.isActive,
    lastRotatedAt: row.lastRotatedAt ? row.lastRotatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
