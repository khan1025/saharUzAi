import crypto from 'crypto';
import { db } from '../../services/database';
import { detectSensitiveCardFields } from '../paymentTerminalPlatform';
import type {
  IntegrationAuditLogRecord,
  IntegrationCredentialRecord,
  IntegrationEnvironment,
} from '../../types';

// Ephemeral in-memory fallback master key if INTEGRATION_VAULT_MASTER_KEY is not configured.
// Never uses a hardcoded literal key; derived via CSPRNG per runtime when env var is omitted.
let ephemeralRuntimeKey: Buffer | null = null;

function resolveVaultMasterKey(): { key: Buffer; usingEphemeralKey: boolean } {
  const raw = String(process.env.INTEGRATION_VAULT_MASTER_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return { key: Buffer.from(raw, 'hex'), usingEphemeralKey: false };
    }
    const base64Buf = Buffer.from(raw, 'base64');
    if (base64Buf.length === 32) {
      return { key: base64Buf, usingEphemeralKey: false };
    }
    return {
      key: crypto.createHash('sha256').update(raw, 'utf8').digest(),
      usingEphemeralKey: false,
    };
  }
  if (!ephemeralRuntimeKey) {
    ephemeralRuntimeKey = crypto.randomBytes(32);
  }
  return { key: ephemeralRuntimeKey, usingEphemeralKey: true };
}

const SECRET_KEY_PATTERNS = [
  'secret',
  'password',
  'passphrase',
  'api_key',
  'apikey',
  'private_key',
  'token',
  'auth_header',
  'signature_key',
  'client_secret',
  'cert_pem',
];

export function isSecretFieldKey(key: string): boolean {
  const lower = String(key || '').toLowerCase();
  return SECRET_KEY_PATTERNS.some((p) => lower.includes(p));
}

export function maskSecretValue(value: unknown): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (str.length <= 4) return '****';
  if (str.length <= 8) return `${str.slice(0, 1)}****${str.slice(-2)}`;
  return `${str.slice(0, 2)}****${str.slice(-4)}`;
}

export function sanitizeForLog(input: unknown): Record<string, string | number | boolean | null> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const pciHits = detectSensitiveCardFields({ [k]: v });
    if (pciHits.length > 0) {
      out[k] = '[PCI_REDACTED]';
      continue;
    }
    if (isSecretFieldKey(k)) {
      out[k] = '[REDACTED]';
      continue;
    }
    if (v === null) {
      out[k] = null;
    } else if (typeof v === 'string') {
      out[k] = v.length > 180 ? `${v.slice(0, 177)}...` : v;
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    } else {
      out[k] = '[OBJECT]';
    }
  }
  return out;
}

export function scrubSecretsDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => scrubSecretsDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (detectSensitiveCardFields({ [k]: v }).length > 0) {
        out[k] = '[PCI_REDACTED]';
      } else if (isSecretFieldKey(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubSecretsDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface VaultActor {
  id: string;
  name: string;
  role: string;
}

export class CredentialVault {
  public getVaultSecurityStatus(): {
    algorithm: 'AES-256-GCM';
    env_key_configured: boolean;
    using_ephemeral_key: boolean;
    pci_guard_active: boolean;
  } {
    const { usingEphemeralKey } = resolveVaultMasterKey();
    return {
      algorithm: 'AES-256-GCM',
      env_key_configured: !usingEphemeralKey,
      using_ephemeral_key: usingEphemeralKey,
      pci_guard_active: true,
    };
  }

  private encryptPayload(payload: Record<string, string>): {
    encrypted_payload: string;
    iv: string;
    auth_tag: string;
  } {
    const { key } = resolveVaultMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(payload);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      encrypted_payload: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      auth_tag: authTag.toString('base64'),
    };
  }

  private decryptPayload(record: IntegrationCredentialRecord): Record<string, string> {
    const { key } = resolveVaultMasterKey();
    const iv = Buffer.from(record.iv, 'base64');
    const authTag = Buffer.from(record.auth_tag, 'base64');
    const ciphertext = Buffer.from(record.encrypted_payload, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as Record<string, string>;
  }

  private recordAudit(params: {
    branchId: string;
    actor: VaultActor;
    action: IntegrationAuditLogRecord['action'];
    entityId: string;
    summary: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): void {
    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: params.branchId,
      actor_id: params.actor.id,
      actor_name: params.actor.name,
      actor_role: params.actor.role,
      action: params.action,
      entity_type: 'integration_credential',
      entity_id: params.entityId,
      summary: params.summary,
      metadata: params.metadata,
      created_at: new Date().toISOString(),
    });
  }

  public saveCredentials(params: {
    credentialId?: string;
    branchId: string;
    configurationId: string;
    connectorId: string;
    providerId: string;
    environment: IntegrationEnvironment;
    values: Record<string, unknown>;
    expiresAt?: string | null;
    actor: VaultActor;
  }): { success: boolean; credential?: IntegrationCredentialRecord; error?: string; code?: string } {
    const pciViolations = detectSensitiveCardFields(params.values);
    if (pciViolations.length > 0) {
      return {
        success: false,
        code: 'PCI_SENSITIVE_CARD_DATA_FORBIDDEN',
        error: `Xavfsizlik qoidasi: karta ma'lumotlari (${pciViolations.join(', ')}) saqlash qat'iyan taqiqlanadi.`,
      };
    }

    const stringValues: Record<string, string> = {};
    const maskedFields: Record<string, string> = {};
    const fieldNames: string[] = [];

    for (const [k, v] of Object.entries(params.values || {})) {
      if (v === undefined || v === null) continue;
      const valStr = String(v).trim();
      if (!valStr) continue;
      stringValues[k] = valStr;
      fieldNames.push(k);
      maskedFields[k] = isSecretFieldKey(k) ? maskSecretValue(valStr) : valStr;
    }

    const existing = params.credentialId
      ? db.getIntegrationCredentialById(params.credentialId)
      : db
          .getIntegrationCredentials(params.branchId)
          .find((c) => c.configuration_id === params.configurationId);

    const now = new Date().toISOString();
    const encrypted = this.encryptPayload(stringValues);
    const id = existing?.id || params.credentialId || `cred_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const record: IntegrationCredentialRecord = {
      id,
      branch_id: params.branchId,
      configuration_id: params.configurationId,
      connector_id: params.connectorId,
      provider_id: params.providerId,
      environment: params.environment,
      key_version: existing ? existing.key_version + 1 : 1,
      encrypted_payload: encrypted.encrypted_payload,
      iv: encrypted.iv,
      auth_tag: encrypted.auth_tag,
      masked_fields: maskedFields,
      field_names: fieldNames,
      expires_at: params.expiresAt ?? existing?.expires_at ?? null,
      rotated_at: existing ? now : null,
      last_accessed_at: existing?.last_accessed_at ?? null,
      created_by: existing?.created_by || params.actor.name,
      updated_by: params.actor.name,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    db.upsertIntegrationCredential(record);

    this.recordAudit({
      branchId: params.branchId,
      actor: params.actor,
      action: existing ? 'CREDENTIAL_ROTATED' : 'CREDENTIAL_SAVED',
      entityId: record.id,
      summary: `${params.providerId} (${params.environment}) ma'lumotlari shifrlangan holda ${existing ? 'yangilandi (rotate)' : 'saqlandi'}.`,
      metadata: {
        configuration_id: params.configurationId,
        key_version: record.key_version,
        field_count: fieldNames.length,
      },
    });

    return { success: true, credential: this.toSafeMetadataView(record) };
  }

  public rotateCredentials(params: {
    credentialId: string;
    newValues: Record<string, unknown>;
    actor: VaultActor;
  }): { success: boolean; credential?: IntegrationCredentialRecord; error?: string; code?: string } {
    const existing = db.getIntegrationCredentialById(params.credentialId);
    if (!existing) {
      return { success: false, code: 'CREDENTIAL_NOT_FOUND', error: 'Credential topilmadi.' };
    }
    const currentDecrypted = this.decryptPayload(existing);
    const merged: Record<string, unknown> = { ...currentDecrypted, ...params.newValues };
    return this.saveCredentials({
      credentialId: existing.id,
      branchId: existing.branch_id,
      configurationId: existing.configuration_id,
      connectorId: existing.connector_id,
      providerId: existing.provider_id,
      environment: existing.environment,
      values: merged,
      expiresAt: existing.expires_at,
      actor: params.actor,
    });
  }

  public toSafeMetadataView(record: IntegrationCredentialRecord): IntegrationCredentialRecord {
    return {
      ...record,
      // Never leak encrypted ciphertexts unnecessarily to UI either — keep metadata + masked fields only
      encrypted_payload: '[ENCRYPTED_AT_REST]',
      iv: '[REDACTED]',
      auth_tag: '[REDACTED]',
    };
  }

  public listMaskedCredentials(branchId?: string): IntegrationCredentialRecord[] {
    return db.getIntegrationCredentials(branchId).map((c) => this.toSafeMetadataView(c));
  }

  public revealCredentials(params: {
    credentialId: string;
    actor: VaultActor;
    reason?: string;
  }): {
    success: boolean;
    statusCode: number;
    values?: Record<string, string>;
    error?: string;
    code?: string;
  } {
    const record = db.getIntegrationCredentialById(params.credentialId);
    if (!record) {
      return { success: false, statusCode: 404, code: 'CREDENTIAL_NOT_FOUND', error: 'Credential topilmadi.' };
    }

    const roleUpper = String(params.actor.role || '').toUpperCase();
    if (roleUpper !== 'SUPER_ADMIN') {
      this.recordAudit({
        branchId: record.branch_id,
        actor: params.actor,
        action: 'CREDENTIAL_ACCESS_DENIED',
        entityId: record.id,
        summary: `Ruxsatsiz kalit ochish urinishi (${params.actor.role}) bloklandi.`,
      });
      return {
        success: false,
        statusCode: 403,
        code: 'SUPER_ADMIN_REQUIRED',
        error: 'Maxfiy kalitlarni ochish (reveal) faqat Super Admin uchun ruxsat etilgan.',
      };
    }

    try {
      const decrypted = this.decryptPayload(record);
      const now = new Date().toISOString();
      db.upsertIntegrationCredential({ ...record, last_accessed_at: now, updated_at: now });
      this.recordAudit({
        branchId: record.branch_id,
        actor: params.actor,
        action: 'CREDENTIAL_REVEALED',
        entityId: record.id,
        summary: `Super Admin tomonidan ${record.provider_id} maxfiy kaliti ko'rildi.`,
        metadata: {
          reason: params.reason || 'Admin inspection',
          key_version: record.key_version,
        },
      });
      return { success: true, statusCode: 200, values: decrypted };
    } catch {
      return {
        success: false,
        statusCode: 500,
        code: 'DECRYPTION_FAILED',
        error: 'Kalitni shifrdan chiqarib bo‘lmadi (INTEGRATION_VAULT_MASTER_KEY mos emas).',
      };
    }
  }

  public decryptForServerRuntime(configurationId: string): Record<string, string> {
    const record = db
      .getIntegrationCredentials('ALL')
      .find((c) => c.configuration_id === configurationId);
    if (!record) return {};
    try {
      const decrypted = this.decryptPayload(record);
      const now = new Date().toISOString();
      db.upsertIntegrationCredential({ ...record, last_accessed_at: now });
      return decrypted;
    } catch {
      return {};
    }
  }
}

export const credentialVault = new CredentialVault();
