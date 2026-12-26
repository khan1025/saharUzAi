import crypto from 'node:crypto';
import { logger } from '../../lib/logger.js';

/**
 * Abstraction for master key management used to wrap/unwrap per-secret DEKs.
 * Supports environment-backed keys now and Google Cloud KMS in future production.
 */
export interface MasterKeyProvider {
  readonly source: 'env' | 'ephemeral_dev';
  readonly activeVersion: number;
  readonly previousVersionCount: number;
  readonly cloudKmsReady: boolean;
  wrapDek(dek: Buffer, aad: string): { wrappedDekB64: string; keyVersion: number };
  unwrapDek(wrappedDekB64: string, keyVersion: number, aad: string): Buffer;
  rotateKeyMaterial(newKeyB64: string, newVersion: number): void;
}

function decodeMasterKey(keyB64: string, label: string): Buffer {
  const buf = Buffer.from(keyB64, 'base64');
  if (buf.length === 32) return buf;
  // Support 64-char hex representation for operator convenience
  if (/^[0-9a-f]{64}$/i.test(keyB64.trim())) {
    return Buffer.from(keyB64.trim(), 'hex');
  }
  throw new Error(
    `${label} must decode to exactly 32 bytes (256-bit) as base64 or 64-char hex.`
  );
}

/**
 * Environment-backed master key provider with versioned key ring for zero-downtime rotation.
 * Never persists master keys inside PostgreSQL or on disk.
 */
export class EnvMasterKeyProvider implements MasterKeyProvider {
  public readonly source: 'env' | 'ephemeral_dev';
  public readonly cloudKmsReady = false;
  private activeKey: Buffer;
  private _activeVersion: number;
  private readonly keyRing = new Map<number, Buffer>();

  constructor(config: {
    masterKeyB64: string;
    activeKeyVersion: number;
    previousKeys?: Array<{ version: number; keyB64: string }>;
    nodeEnv: 'development' | 'test' | 'production';
  }) {
    this._activeVersion = config.activeKeyVersion;

    if (config.masterKeyB64) {
      this.activeKey = decodeMasterKey(config.masterKeyB64, 'VAULT_MASTER_KEY');
      this.source = 'env';
    } else if (config.nodeEnv === 'production') {
      throw new Error(
        'VAULT_MASTER_KEY is required in production. Refusing to start with ephemeral encryption key.'
      );
    } else {
      // Ephemeral in-memory key for local dev/test ONLY — never written to disk or DB
      this.activeKey = crypto.randomBytes(32);
      this.source = 'ephemeral_dev';
      logger.warn('vault_using_ephemeral_master_key', {
        note: 'VAULT_MASTER_KEY not set; using in-memory ephemeral key for local dev/test only.',
      });
    }

    this.keyRing.set(this._activeVersion, this.activeKey);

    for (const prev of config.previousKeys ?? []) {
      if (prev.version !== this._activeVersion) {
        this.keyRing.set(prev.version, decodeMasterKey(prev.keyB64, `VAULT_PREVIOUS_MASTER_KEYS[v${prev.version}]`));
      }
    }
  }

  public get activeVersion(): number {
    return this._activeVersion;
  }

  public get previousVersionCount(): number {
    return Math.max(0, this.keyRing.size - 1);
  }

  public wrapDek(dek: Buffer, aad: string): { wrappedDekB64: string; keyVersion: number } {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.activeKey, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const encrypted = Buffer.concat([cipher.update(dek), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Format: iv (12) | authTag (16) | ciphertext (32)
    const packed = Buffer.concat([iv, authTag, encrypted]);
    return {
      wrappedDekB64: packed.toString('base64'),
      keyVersion: this._activeVersion,
    };
  }

  public unwrapDek(wrappedDekB64: string, keyVersion: number, aad: string): Buffer {
    const key = this.keyRing.get(keyVersion);
    if (!key) {
      throw new Error(`Master key version ${keyVersion} is not available in the key ring.`);
    }
    const packed = Buffer.from(wrappedDekB64, 'base64');
    if (packed.length <= 28) {
      throw new Error('Wrapped DEK payload is truncated or corrupted.');
    }
    const iv = packed.subarray(0, 12);
    const authTag = packed.subarray(12, 28);
    const ciphertext = packed.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  /**
   * Adds a new active master key version in memory while retaining old versions
   * so existing entries can be re-wrapped via SecretVault.rotateAllKeys().
   */
  public rotateKeyMaterial(newKeyB64: string, newVersion: number): void {
    if (!Number.isInteger(newVersion) || newVersion <= this._activeVersion) {
      throw new Error(`New key version must be greater than current active version (${this._activeVersion}).`);
    }
    const decoded = decodeMasterKey(newKeyB64, 'New master key');
    this.keyRing.set(newVersion, decoded);
    this.activeKey = decoded;
    this._activeVersion = newVersion;
  }
}

/**
 * Architectural stub for future Google Cloud KMS envelope encryption integration.
 * Intentionally does NOT make any cloud API calls or require paid cloud setup.
 */
export class CloudKmsProviderStub implements MasterKeyProvider {
  public readonly source = 'env' as const;
  public readonly activeVersion = 1;
  public readonly previousVersionCount = 0;
  public readonly cloudKmsReady = false;

  public wrapDek(): { wrappedDekB64: string; keyVersion: number } {
    throw new Error('Cloud KMS integration is a future Phase stub; use EnvMasterKeyProvider.');
  }

  public unwrapDek(): Buffer {
    throw new Error('Cloud KMS integration is a future Phase stub; use EnvMasterKeyProvider.');
  }

  public rotateKeyMaterial(): void {
    throw new Error('Cloud KMS integration is a future Phase stub; use EnvMasterKeyProvider.');
  }
}
