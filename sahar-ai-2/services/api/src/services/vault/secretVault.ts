import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { VaultKeySummary, VaultStatusDto } from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { secretVaultEntries } from '../../db/schema.js';
import { recordAuditEvent } from '../../lib/audit.js';
import { ServiceUnavailableError, ValidationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import type { MasterKeyProvider } from './kmsProvider.js';

interface StoredVaultRow {
  scope: 'provider';
  refKey: string;
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  wrappedDekB64: string;
  keyVersion: number;
  maskedHint: string;
  updatedAt: string;
}

export interface VaultAuditActor {
  userId?: string | null;
  role?: string | null;
  ipAddress?: string | null;
  requestId?: string | null;
}

export function buildMaskedHint(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 6) {
    return '••••';
  }
  const suffix = trimmed.slice(-4);
  return `••••${suffix}`;
}

function isUuid(value?: string | null): boolean {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

/**
 * Production-oriented AES-256-GCM Envelope Encryption Secret Vault.
 *
 * Per secret:
 * 1. Generates a unique random 32-byte DEK (Data Encryption Key).
 * 2. Encrypts the secret plaintext with AES-256-GCM + random 12-byte IV + AAD (`scope:refKey`).
 * 3. Wraps the DEK with the Master Key via MasterKeyProvider + AAD (`dek:scope:refKey:keyVersion`).
 * 4. Stores ONLY ciphertext, IV, GCM authTag, wrapped DEK, keyVersion, and masked hint.
 *
 * Never returns plaintext secrets to UI callers and never logs plaintext values.
 */
export class SecretVaultService {
  private readonly dbManager: DatabaseManager | null;
  private readonly masterKeyProvider: MasterKeyProvider;
  private readonly memoryStore = new Map<string, StoredVaultRow>();
  private lastStorageMode: 'postgres' | 'memory_ephemeral';

  constructor(deps: { dbManager: DatabaseManager | null; masterKeyProvider: MasterKeyProvider }) {
    this.dbManager = deps.dbManager;
    this.masterKeyProvider = deps.masterKeyProvider;
    this.lastStorageMode =
      deps.dbManager && deps.dbManager.isConfigured() ? 'postgres' : 'memory_ephemeral';
  }

  public getStorageMode(): 'postgres' | 'memory_ephemeral' {
    return this.lastStorageMode;
  }

  private encryptSecret(scope: 'provider', refKey: string, plaintext: string): Omit<StoredVaultRow, 'updatedAt'> {
    if (!plaintext || !plaintext.trim()) {
      throw new Error('Secret value cannot be empty.');
    }
    const dek = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const dataAad = Buffer.from(`${scope}:${refKey}`, 'utf8');

    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(dataAad);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const keyVersion = this.masterKeyProvider.activeVersion;
    const dekAad = `dek:${scope}:${refKey}:${keyVersion}`;
    const wrapped = this.masterKeyProvider.wrapDek(dek, dekAad);
    dek.fill(0);

    return {
      scope,
      refKey,
      ciphertextB64: ciphertext.toString('base64'),
      ivB64: iv.toString('base64'),
      authTagB64: authTag.toString('base64'),
      wrappedDekB64: wrapped.wrappedDekB64,
      keyVersion: wrapped.keyVersion,
      maskedHint: buildMaskedHint(plaintext),
    };
  }

  private decryptRow(row: StoredVaultRow): string {
    const dekAad = `dek:${row.scope}:${row.refKey}:${row.keyVersion}`;
    const dek = this.masterKeyProvider.unwrapDek(row.wrappedDekB64, row.keyVersion, dekAad);

    try {
      const dataAad = Buffer.from(`${row.scope}:${row.refKey}`, 'utf8');
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        dek,
        Buffer.from(row.ivB64, 'base64')
      );
      decipher.setAAD(dataAad);
      decipher.setAuthTag(Buffer.from(row.authTagB64, 'base64'));
      const plaintext = Buffer.concat([
        decipher.update(Buffer.from(row.ciphertextB64, 'base64')),
        decipher.final(),
      ]);
      return plaintext.toString('utf8');
    } finally {
      dek.fill(0);
    }
  }

  public async setSecret(
    refKey: string,
    plaintext: string,
    actor?: VaultAuditActor
  ): Promise<VaultKeySummary> {
    const encrypted = this.encryptSecret('provider', refKey, plaintext.trim());
    const now = new Date();
    const row: StoredVaultRow = { ...encrypted, updatedAt: now.toISOString() };

    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        await this.dbManager
          .getDb()
          .insert(secretVaultEntries)
          .values({
            scope: 'provider',
            refKey,
            ciphertextB64: encrypted.ciphertextB64,
            ivB64: encrypted.ivB64,
            authTagB64: encrypted.authTagB64,
            wrappedDekB64: encrypted.wrappedDekB64,
            keyVersion: encrypted.keyVersion,
            maskedHint: encrypted.maskedHint,
            updatedBy: isUuid(actor?.userId) ? actor!.userId! : null,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: secretVaultEntries.refKey,
            set: {
              ciphertextB64: encrypted.ciphertextB64,
              ivB64: encrypted.ivB64,
              authTagB64: encrypted.authTagB64,
              wrappedDekB64: encrypted.wrappedDekB64,
              keyVersion: encrypted.keyVersion,
              maskedHint: encrypted.maskedHint,
              updatedBy: isUuid(actor?.userId) ? actor!.userId! : null,
              updatedAt: now,
            },
          });
        this.lastStorageMode = 'postgres';
      } catch (err) {
        logger.error('vault_set_secret_db_failed', {
          refKey,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError('Secret Vault PostgreSQL store is unavailable.');
      }
    } else {
      this.memoryStore.set(refKey, row);
      this.lastStorageMode = 'memory_ephemeral';
    }

    await recordAuditEvent(this.dbManager, {
      actorUserId: isUuid(actor?.userId) ? actor!.userId! : null,
      actorRole: actor?.role ?? null,
      eventType: 'vault.secret_upserted',
      resourceType: 'secret_vault',
      resourceId: refKey,
      outcome: 'allowed',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: {
        maskedHint: encrypted.maskedHint,
        keyVersion: encrypted.keyVersion,
        storageMode: this.lastStorageMode,
      },
    });

    return {
      scope: 'provider',
      refKey,
      maskedHint: encrypted.maskedHint,
      keyVersion: encrypted.keyVersion,
      source: 'vault',
      storageMode: this.lastStorageMode,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Internal server-side decryption ONLY — NEVER expose via HTTP routes.
   */
  public async getSecretPlaintext(refKey: string): Promise<string | null> {
    const row = await this.getStoredRow(refKey);
    if (!row) return null;
    return this.decryptRow(row);
  }

  public async getSecretSummary(refKey: string): Promise<VaultKeySummary | null> {
    const row = await this.getStoredRow(refKey);
    if (!row) return null;
    return {
      scope: 'provider',
      refKey: row.refKey,
      maskedHint: row.maskedHint,
      keyVersion: row.keyVersion,
      source: 'vault',
      storageMode: this.lastStorageMode,
      updatedAt: row.updatedAt,
    };
  }

  public async listSummaries(): Promise<VaultKeySummary[]> {
    const rows = await this.listStoredRows();
    return rows.map((row) => ({
      scope: 'provider',
      refKey: row.refKey,
      maskedHint: row.maskedHint,
      keyVersion: row.keyVersion,
      source: 'vault',
      storageMode: this.lastStorageMode,
      updatedAt: row.updatedAt,
    }));
  }

  public async deleteSecret(refKey: string, actor?: VaultAuditActor): Promise<boolean> {
    let deleted = false;
    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        const res = await this.dbManager
          .getDb()
          .delete(secretVaultEntries)
          .where(eq(secretVaultEntries.refKey, refKey))
          .returning({ refKey: secretVaultEntries.refKey });
        if (res.length > 0) deleted = true;
        this.lastStorageMode = 'postgres';
      } catch (err) {
        logger.error('vault_delete_secret_db_failed', {
          refKey,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError('Secret Vault PostgreSQL store is unavailable.');
      }
    } else if (this.memoryStore.delete(refKey)) {
      deleted = true;
    }

    await recordAuditEvent(this.dbManager, {
      actorUserId: isUuid(actor?.userId) ? actor!.userId! : null,
      actorRole: actor?.role ?? null,
      eventType: 'vault.secret_deleted',
      resourceType: 'secret_vault',
      resourceId: refKey,
      outcome: deleted ? 'allowed' : 'error',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
    });

    return deleted;
  }

  /**
   * Re-encrypts every vault entry with a new DEK wrapped by the active Master Key version.
   * Optionally accepts a new master key + version to perform rotation in one atomic workflow.
   */
  public async rotateAllKeys(
    options?: { newMasterKeyB64?: string; newKeyVersion?: number },
    actor?: VaultAuditActor
  ): Promise<{ rotatedCount: number; activeKeyVersion: number; storageMode: 'postgres' | 'memory_ephemeral' }> {
    const dbConfigured = Boolean(this.dbManager && this.dbManager.isConfigured());
    if (dbConfigured && (options?.newMasterKeyB64 || options?.newKeyVersion)) {
      throw new ValidationError(
        'In-memory master key rotation is disabled when PostgreSQL is configured. Rotate via Secret Manager revision rollout with VAULT_PREVIOUS_MASTER_KEYS.'
      );
    }

    const rows = await this.listStoredRows();
    let rotatedCount = 0;

    if (dbConfigured) {
      try {
        await this.dbManager!.withTransaction(async (tx) => {
          const prepared: Array<{ refKey: string; encrypted: Omit<StoredVaultRow, 'updatedAt'>; now: Date }> = [];
          for (const row of rows) {
            const plaintext = this.decryptRow(row);
            const encrypted = this.encryptSecret('provider', row.refKey, plaintext);
            prepared.push({ refKey: row.refKey, encrypted, now: new Date() });
          }

          for (const item of prepared) {
            await tx
              .update(secretVaultEntries)
              .set({
                ciphertextB64: item.encrypted.ciphertextB64,
                ivB64: item.encrypted.ivB64,
                authTagB64: item.encrypted.authTagB64,
                wrappedDekB64: item.encrypted.wrappedDekB64,
                keyVersion: item.encrypted.keyVersion,
                updatedBy: isUuid(actor?.userId) ? actor!.userId! : null,
                updatedAt: item.now,
              })
              .where(eq(secretVaultEntries.refKey, item.refKey));
            rotatedCount++;
          }
        });
        this.lastStorageMode = 'postgres';
      } catch (err) {
        logger.error('vault_rotate_keys_db_failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError('Vault key rotation aborted; database transaction rolled back.');
      }
    } else {
      // Memory-ephemeral mode (unit tests only): prepare all re-encrypted entries before mutating store/key
      const previousKeyVersion = this.masterKeyProvider.activeVersion;
      if (options?.newMasterKeyB64 && options?.newKeyVersion) {
        this.masterKeyProvider.rotateKeyMaterial(options.newMasterKeyB64, options.newKeyVersion);
      }
      const nextEntries = new Map<string, StoredVaultRow>();
      for (const row of rows) {
        const plaintext = this.decryptRow(row);
        const reencrypted = this.encryptSecret('provider', row.refKey, plaintext);
        nextEntries.set(row.refKey, { ...reencrypted, updatedAt: new Date().toISOString() });
        rotatedCount++;
      }
      for (const [k, v] of nextEntries.entries()) {
        this.memoryStore.set(k, v);
      }
      this.lastStorageMode = 'memory_ephemeral';
      void previousKeyVersion;
    }

    await recordAuditEvent(this.dbManager, {
      actorUserId: isUuid(actor?.userId) ? actor!.userId! : null,
      actorRole: actor?.role ?? null,
      eventType: 'vault.keys_rotated',
      resourceType: 'secret_vault',
      resourceId: `v${this.masterKeyProvider.activeVersion}`,
      outcome: 'allowed',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: {
        rotatedCount,
        activeKeyVersion: this.masterKeyProvider.activeVersion,
        storageMode: this.lastStorageMode,
      },
    });

    return {
      rotatedCount,
      activeKeyVersion: this.masterKeyProvider.activeVersion,
      storageMode: this.lastStorageMode,
    };
  }

  public async getStatus(): Promise<VaultStatusDto> {
    const rows = await this.listStoredRows();
    return {
      storageMode: this.lastStorageMode,
      masterKeySource: this.masterKeyProvider.source,
      activeKeyVersion: this.masterKeyProvider.activeVersion,
      previousKeyVersionsCount: this.masterKeyProvider.previousVersionCount,
      entriesCount: rows.length,
      cloudKmsReady: this.masterKeyProvider.cloudKmsReady,
    };
  }

  /**
   * Exposed strictly for integrity/tamper verification in automated security tests.
   * Never exposes plaintext — only raw encrypted envelope metadata.
   */
  public async getRawEnvelopeForTesting(refKey: string): Promise<StoredVaultRow | null> {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('getRawEnvelopeForTesting is restricted to NODE_ENV=test');
    }
    return this.getStoredRow(refKey);
  }

  /**
   * Exposed strictly for tamper verification in automated security tests.
   */
  public async overwriteRawEnvelopeForTesting(row: StoredVaultRow): Promise<void> {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('overwriteRawEnvelopeForTesting is restricted to NODE_ENV=test');
    }
    this.memoryStore.set(row.refKey, row);
  }

  private async getStoredRow(refKey: string): Promise<StoredVaultRow | null> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        const [found] = await this.dbManager
          .getDb()
          .select()
          .from(secretVaultEntries)
          .where(eq(secretVaultEntries.refKey, refKey))
          .limit(1);
        this.lastStorageMode = 'postgres';
        if (found && found.wrappedDekB64) {
          return {
            scope: 'provider',
            refKey: found.refKey,
            ciphertextB64: found.ciphertextB64,
            ivB64: found.ivB64,
            authTagB64: found.authTagB64,
            wrappedDekB64: found.wrappedDekB64,
            keyVersion: found.keyVersion,
            maskedHint: found.maskedHint,
            updatedAt: found.updatedAt.toISOString(),
          };
        }
        return null;
      } catch (err) {
        logger.error('vault_get_secret_db_failed', {
          refKey,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError('Secret Vault PostgreSQL store is unavailable.');
      }
    }
    return this.memoryStore.get(refKey) ?? null;
  }

  private async listStoredRows(): Promise<StoredVaultRow[]> {
    if (this.dbManager && this.dbManager.isConfigured()) {
      try {
        const rows = await this.dbManager
          .getDb()
          .select()
          .from(secretVaultEntries)
          .where(eq(secretVaultEntries.scope, 'provider'));
        this.lastStorageMode = 'postgres';
        return rows
          .filter((r) => Boolean(r.wrappedDekB64))
          .map((r) => ({
            scope: 'provider' as const,
            refKey: r.refKey,
            ciphertextB64: r.ciphertextB64,
            ivB64: r.ivB64,
            authTagB64: r.authTagB64,
            wrappedDekB64: r.wrappedDekB64!,
            keyVersion: r.keyVersion,
            maskedHint: r.maskedHint,
            updatedAt: r.updatedAt.toISOString(),
          }));
      } catch (err) {
        logger.error('vault_list_secrets_db_failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError('Secret Vault PostgreSQL store is unavailable.');
      }
    }
    return Array.from(this.memoryStore.values());
  }
}
