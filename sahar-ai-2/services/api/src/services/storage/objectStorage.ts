import crypto from 'node:crypto';
import { once } from 'node:events';
import net from 'node:net';
import { Storage } from '@google-cloud/storage';
import { and, desc, eq } from 'drizzle-orm';
import type { AttachmentDto, AttachmentScanStatus } from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { attachments as attachmentsTable } from '../../db/schema.js';
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'text/markdown',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export interface DependencyHealth {
  ok: boolean;
  configured: boolean;
  message: string;
}

export interface MalwareScanResult {
  status: AttachmentScanStatus;
  detail: string;
}

export interface MalwareScanner {
  readonly mode: 'signature_only' | 'clamd';
  scan(buffer: Buffer, filename: string, mimeType: string): Promise<MalwareScanResult>;
  checkHealth(): Promise<DependencyHealth>;
}

// Standard harmless EICAR antivirus test string used to verify malware rejection
const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

function checkDangerousExecutableHeaders(buffer: Buffer): MalwareScanResult | null {
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return { status: 'rejected', detail: 'Executable PE header detected and blocked.' };
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46
  ) {
    return { status: 'rejected', detail: 'Executable ELF header detected and blocked.' };
  }
  return null;
}

export class DefaultSignatureScanner implements MalwareScanner {
  public readonly mode = 'signature_only' as const;

  public async scan(buffer: Buffer): Promise<MalwareScanResult> {
    const asLatin1 = buffer.subarray(0, Math.min(buffer.length, 65_536)).toString('latin1');
    if (asLatin1.includes(EICAR_SIGNATURE)) {
      return { status: 'rejected', detail: 'Malware test signature detected (EICAR).' };
    }
    const execHit = checkDangerousExecutableHeaders(buffer);
    if (execHit) return execHit;
    return {
      status: 'clean',
      detail: 'Signature check passed (configure clamd for staging/production malware scanning).',
    };
  }

  public async checkHealth(): Promise<DependencyHealth> {
    return {
      ok: false,
      configured: false,
      message: 'ClamAV clamd not configured (local signature-only scanner active)',
    };
  }
}

/**
 * Private TCP ClamAV (clamd) malware scanner speaking the INSTREAM protocol.
 * Strictly fail-closed: any scanner error, timeout, or unexpected response throws HTTP 503
 * and blocks the upload — NEVER silently marks unscanned files as clean.
 */
export class ClamdMalwareScanner implements MalwareScanner {
  public readonly mode = 'clamd' as const;
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;

  constructor(options: { host: string; port?: number; timeoutMs?: number }) {
    this.host = options.host.trim();
    this.port = options.port ?? 3310;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private assertConfigured(): void {
    if (!this.host || this.port < 1 || this.port > 65535) {
      throw new ServiceUnavailableError('Malware scanner (clamd) is not configured.');
    }
  }

  private sendInstream(buffer: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      let response = '';
      let settled = false;

      const finish = (err?: Error, reply?: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (err) reject(err);
        else resolve(reply ?? '');
      };

      socket.setTimeout(this.timeoutMs, () => {
        finish(new Error('clamd scan timed out'));
      });

      socket.on('error', (err) => {
        finish(err);
      });

      socket.on('data', (chunk) => {
        response += chunk.toString('utf8');
        if (response.includes('\0') || response.includes('\n')) {
          finish(undefined, response.replace(/\0/g, '').trim());
        }
      });

      socket.on('end', () => {
        finish(undefined, response.replace(/\0/g, '').trim());
      });

      const writeWithBackpressure = async (chunk: Buffer | string) => {
        if (settled || socket.destroyed) return;
        const ok = socket.write(chunk);
        if (!ok) {
          await once(socket, 'drain');
        }
      };

      socket.on('connect', () => {
        void (async () => {
          try {
            await writeWithBackpressure('zINSTREAM\0');
            const chunkSize = 64 * 1024;
            for (let offset = 0; offset < buffer.length; offset += chunkSize) {
              const slice = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
              const lenBuf = Buffer.allocUnsafe(4);
              lenBuf.writeUInt32BE(slice.length, 0);
              await writeWithBackpressure(lenBuf);
              await writeWithBackpressure(slice);
            }
            await writeWithBackpressure(Buffer.alloc(4, 0));
          } catch (err) {
            finish(err instanceof Error ? err : new Error('Failed streaming payload to clamd'));
          }
        })();
      });
    });
  }

  public async scan(
    buffer: Buffer,
    _filename?: string,
    _mimeType?: string
  ): Promise<MalwareScanResult> {
    this.assertConfigured();

    // Defense-in-depth header check before streaming to clamd
    const execHit = checkDangerousExecutableHeaders(buffer);
    if (execHit) return execHit;

    let reply: string;
    try {
      reply = await this.sendInstream(buffer);
    } catch (err) {
      logger.error('clamd_scan_unavailable', {
        error: err instanceof Error ? err.message : 'Unknown scanner error',
      });
      // FAIL CLOSED — never mark unscanned content as clean
      throw new ServiceUnavailableError('Malware scanner is currently unavailable. Upload blocked.');
    }

    if (/:\s*OK$/i.test(reply)) {
      return { status: 'clean', detail: 'ClamAV scan passed.' };
    }

    if (/FOUND$/i.test(reply)) {
      logger.warn('clamd_malware_detected', { rawResult: reply.slice(0, 200) });
      return { status: 'rejected', detail: 'Malware signature detected by scanner.' };
    }

    logger.error('clamd_unexpected_response', { rawResult: reply.slice(0, 200) });
    throw new ServiceUnavailableError('Malware scanner returned an invalid response. Upload blocked.');
  }

  public async checkHealth(): Promise<DependencyHealth> {
    if (!this.host || this.port < 1 || this.port > 65535) {
      return { ok: false, configured: false, message: 'CLAMD_HOST not configured' };
    }

    return new Promise<DependencyHealth>((resolve) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      let reply = '';
      let settled = false;

      const done = (ok: boolean, message: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({ ok, configured: true, message });
      };

      socket.setTimeout(Math.min(this.timeoutMs, 2000), () => {
        done(false, 'clamd health check timed out');
      });
      socket.on('error', () => {
        done(false, 'clamd unreachable');
      });
      socket.on('data', (chunk) => {
        reply += chunk.toString('utf8');
        if (reply.includes('PONG')) {
          done(true, 'Connected (clamd PONG)');
        }
      });
      socket.on('end', () => {
        done(reply.includes('PONG'), reply.includes('PONG') ? 'Connected (clamd PONG)' : 'Unexpected clamd reply');
      });
      socket.on('connect', () => {
        socket.write('zPING\0');
      });
    });
  }
}

export function sanitizeFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  return cleaned.slice(0, 120) || 'file';
}

export function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length === 0) return false;
  switch (mimeType) {
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/gif':
      return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    case 'text/plain':
    case 'text/markdown':
    case 'text/csv':
      return !buffer.subarray(0, Math.min(buffer.length, 4096)).includes(0x00);
    case 'application/json': {
      const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
      if (sample.includes(0x00)) return false;
      const trimmed = sample.toString('utf8').trimStart();
      return trimmed.startsWith('{') || trimmed.startsWith('[');
    }
    default:
      return false;
  }
}

/**
 * Private Object Storage abstraction — NEVER generates public URLs.
 * Files are keyed strictly by opaque UUID storage keys and served only after ownership verification.
 */
export interface PrivateObjectStorage {
  readonly backend: 'memory' | 'gcs';
  putObject(
    storageKey: string,
    data: Buffer,
    mimeType: string,
    metadata?: Record<string, string>
  ): Promise<void>;
  getObject(storageKey: string): Promise<Buffer | null>;
  deleteObject(storageKey: string): Promise<void>;
  checkHealth(): Promise<DependencyHealth>;
}

/**
 * Non-persistent in-memory storage adapter strictly for local dev & unit testing.
 * Staging/production MUST configure GcsPrivateStorage.
 */
export class InMemoryPrivateStorage implements PrivateObjectStorage {
  public readonly backend = 'memory' as const;
  private readonly blobs = new Map<string, { data: Buffer; mimeType: string }>();

  public async putObject(storageKey: string, data: Buffer, mimeType: string): Promise<void> {
    this.blobs.set(storageKey, { data: Buffer.from(data), mimeType });
  }

  public async getObject(storageKey: string): Promise<Buffer | null> {
    return this.blobs.get(storageKey)?.data ?? null;
  }

  public async deleteObject(storageKey: string): Promise<void> {
    this.blobs.delete(storageKey);
  }

  public async checkHealth(): Promise<DependencyHealth> {
    return {
      ok: false,
      configured: false,
      message: 'In-memory attachment storage active (configure GCS for staging/production)',
    };
  }
}

/**
 * Production private Google Cloud Storage adapter (ADC / Workload Identity, zero public ACLs).
 * Supports uniform bucket-level access, public access prevention, and bucket-level soft delete.
 */
export class GcsPrivateStorage implements PrivateObjectStorage {
  public readonly backend = 'gcs' as const;
  private readonly bucketName: string;
  private readonly signedUrlTtlSeconds: number;
  private readonly storage: Storage;
  private lastHealthCheck: { at: number; result: DependencyHealth } | null = null;

  constructor(options: {
    bucketName: string;
    signedUrlTtlSeconds?: number;
    storageClient?: Storage;
  }) {
    if (!options.bucketName.trim()) {
      throw new Error('GCS_ATTACHMENTS_BUCKET is required when ATTACHMENT_STORAGE_BACKEND=gcs.');
    }
    this.bucketName = options.bucketName.trim();
    this.signedUrlTtlSeconds = Math.min(Math.max(options.signedUrlTtlSeconds ?? 120, 30), 900);
    this.storage = options.storageClient ?? new Storage();
  }

  public async putObject(
    storageKey: string,
    data: Buffer,
    mimeType: string,
    metadata?: Record<string, string>
  ): Promise<void> {
    try {
      const file = this.storage.bucket(this.bucketName).file(storageKey);
      await file.save(data, {
        resumable: false,
        contentType: mimeType,
        metadata: {
          cacheControl: 'private, no-store',
          metadata,
        },
      });
    } catch (err) {
      logger.error('gcs_put_object_failed', {
        error: err instanceof Error ? err.message : 'Unknown GCS error',
      });
      throw new ServiceUnavailableError('Private attachment storage is currently unavailable.');
    }
  }

  public async getObject(storageKey: string): Promise<Buffer | null> {
    try {
      const file = this.storage.bucket(this.bucketName).file(storageKey);
      const [exists] = await file.exists();
      if (!exists) return null;
      const [buf] = await file.download();
      return buf;
    } catch (err) {
      logger.error('gcs_get_object_failed', {
        error: err instanceof Error ? err.message : 'Unknown GCS error',
      });
      throw new ServiceUnavailableError('Private attachment storage is currently unavailable.');
    }
  }

  public async deleteObject(storageKey: string): Promise<void> {
    try {
      const file = this.storage.bucket(this.bucketName).file(storageKey);
      await file.delete({ ignoreNotFound: true });
    } catch (err) {
      logger.error('gcs_delete_object_failed', {
        error: err instanceof Error ? err.message : 'Unknown GCS error',
      });
      throw new ServiceUnavailableError('Private attachment storage is currently unavailable.');
    }
  }

  /** Optional short-lived V4 signed download URL (never cached or exposed as permanent URL). */
  public async getSignedDownloadUrl(
    storageKey: string,
    filename: string,
    ttlSeconds = this.signedUrlTtlSeconds
  ): Promise<string> {
    const safeTtl = Math.min(Math.max(ttlSeconds, 30), 900);
    const file = this.storage.bucket(this.bucketName).file(storageKey);
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + safeTtl * 1000,
      responseDisposition: `attachment; filename="${sanitizeFilename(filename)}"`,
    });
    return url;
  }

  public async checkHealth(): Promise<DependencyHealth> {
    const now = Date.now();
    if (this.lastHealthCheck && now - this.lastHealthCheck.at < 15_000) {
      return this.lastHealthCheck.result;
    }
    try {
      const [exists] = await this.storage.bucket(this.bucketName).exists();
      const result: DependencyHealth = exists
        ? { ok: true, configured: true, message: 'Connected (private GCS bucket ready)' }
        : { ok: false, configured: true, message: 'Configured GCS bucket not found' };
      this.lastHealthCheck = { at: now, result };
      return result;
    } catch {
      const result: DependencyHealth = {
        ok: false,
        configured: true,
        message: 'GCS bucket unreachable or access denied',
      };
      this.lastHealthCheck = { at: now, result };
      return result;
    }
  }
}

export interface AttachmentMetadataRecord extends AttachmentDto {
  storageKey: string;
}

export interface IAttachmentMetadataRepository {
  create(record: AttachmentMetadataRecord): Promise<AttachmentDto>;
  listByOwner(ownerId: string, conversationId?: string): Promise<AttachmentDto[]>;
  findById(attachmentId: string): Promise<AttachmentMetadataRecord | null>;
  delete(ownerId: string, attachmentId: string): Promise<void>;
}

/**
 * Non-persistent metadata map strictly for local dev & unit testing.
 */
export class InMemoryAttachmentMetadataRepository implements IAttachmentMetadataRepository {
  private readonly store = new Map<string, AttachmentMetadataRecord>();

  public async create(record: AttachmentMetadataRecord): Promise<AttachmentDto> {
    this.store.set(record.id, record);
    const { storageKey: _omitted, ...dto } = record;
    return dto;
  }

  public async listByOwner(ownerId: string, conversationId?: string): Promise<AttachmentDto[]> {
    return Array.from(this.store.values())
      .filter((a) => a.ownerId === ownerId && (!conversationId || a.conversationId === conversationId))
      .map(({ storageKey: _omitted, ...dto }) => dto);
  }

  public async findById(attachmentId: string): Promise<AttachmentMetadataRecord | null> {
    return this.store.get(attachmentId) ?? null;
  }

  public async delete(ownerId: string, attachmentId: string): Promise<void> {
    const found = this.store.get(attachmentId);
    if (!found) throw new NotFoundError('Attachment not found');
    if (found.ownerId !== ownerId) throw new ForbiddenError('Access denied to this attachment');
    this.store.delete(attachmentId);
  }
}

function mapAttachmentRow(row: typeof attachmentsTable.$inferSelect): AttachmentMetadataRecord {
  return {
    id: row.id,
    ownerId: row.ownerId,
    conversationId: row.conversationId ?? null,
    messageId: row.messageId ?? null,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    scanStatus: row.scanStatus as AttachmentScanStatus,
    scanDetail: row.scanDetail ?? null,
    downloadPath: `/api/v1/attachments/${row.id}/download`,
    createdAt: row.createdAt.toISOString(),
    storageKey: row.storageKey,
  };
}

/**
 * Production PostgreSQL attachment metadata repository backed by the `attachments` table.
 * Throws ServiceUnavailableError (HTTP 503) when PostgreSQL is unavailable — zero silent fallback.
 */
export class PostgresAttachmentMetadataRepository implements IAttachmentMetadataRepository {
  private readonly dbManager: DatabaseManager;

  constructor(dbManager: DatabaseManager) {
    this.dbManager = dbManager;
  }

  private assertDb(ownerId?: string): void {
    if (!this.dbManager.isConfigured() || (ownerId && !isUuid(ownerId))) {
      throw new ServiceUnavailableError('PostgreSQL is required for persistent attachment metadata.');
    }
  }

  private wrapDbError(err: unknown): never {
    if (
      err instanceof NotFoundError ||
      err instanceof ForbiddenError ||
      err instanceof ServiceUnavailableError
    ) {
      throw err;
    }
    throw new ServiceUnavailableError('PostgreSQL attachment store is currently unavailable.');
  }

  public async create(record: AttachmentMetadataRecord): Promise<AttachmentDto> {
    this.assertDb(record.ownerId);
    try {
      const [saved] = await this.dbManager
        .getDb()
        .insert(attachmentsTable)
        .values({
          id: record.id,
          ownerId: record.ownerId,
          conversationId: record.conversationId,
          messageId: record.messageId,
          filename: record.filename,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          sha256: record.sha256,
          storageKey: record.storageKey,
          scanStatus: record.scanStatus,
          scanDetail: record.scanDetail,
        })
        .returning();
      const { storageKey: _omitted, ...dto } = mapAttachmentRow(saved!);
      return dto;
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async listByOwner(ownerId: string, conversationId?: string): Promise<AttachmentDto[]> {
    this.assertDb(ownerId);
    try {
      const conds = [eq(attachmentsTable.ownerId, ownerId)];
      if (conversationId) {
        conds.push(eq(attachmentsTable.conversationId, conversationId));
      }
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(attachmentsTable)
        .where(and(...conds))
        .orderBy(desc(attachmentsTable.createdAt))
        .limit(200);
      return rows.map((r) => {
        const { storageKey: _omitted, ...dto } = mapAttachmentRow(r);
        return dto;
      });
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async findById(attachmentId: string): Promise<AttachmentMetadataRecord | null> {
    this.assertDb();
    try {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(attachmentsTable)
        .where(eq(attachmentsTable.id, attachmentId))
        .limit(1);
      return row ? mapAttachmentRow(row) : null;
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async delete(ownerId: string, attachmentId: string): Promise<void> {
    this.assertDb(ownerId);
    try {
      await this.dbManager.withTransaction(async (tx) => {
        const [existing] = await tx
          .select({ id: attachmentsTable.id, ownerId: attachmentsTable.ownerId })
          .from(attachmentsTable)
          .where(eq(attachmentsTable.id, attachmentId))
          .limit(1);
        if (!existing) throw new NotFoundError('Attachment not found');
        if (existing.ownerId !== ownerId) throw new ForbiddenError('Access denied to this attachment');
        await tx
          .delete(attachmentsTable)
          .where(and(eq(attachmentsTable.id, attachmentId), eq(attachmentsTable.ownerId, ownerId)));
      });
    } catch (err) {
      this.wrapDbError(err);
    }
  }
}

/**
 * Attachment security & metadata service.
 * Enforces MIME allowlist, size limit, magic-byte check, fail-closed malware scanning,
 * ownership enforcement, compensating blob rollback on DB failure, and zero private URL leaks.
 */
export type AttachmentOwnershipVerifier = (params: {
  ownerId: string;
  conversationId?: string | null;
  messageId?: string | null;
}) => Promise<void>;

export class AttachmentSecurityService {
  private readonly storage: PrivateObjectStorage;
  private readonly scanner: MalwareScanner;
  private readonly metadataRepo: IAttachmentMetadataRepository;
  private readonly ownershipVerifier?: AttachmentOwnershipVerifier;

  constructor(deps?: {
    storage?: PrivateObjectStorage;
    scanner?: MalwareScanner;
    metadataRepo?: IAttachmentMetadataRepository;
    ownershipVerifier?: AttachmentOwnershipVerifier;
  }) {
    this.storage = deps?.storage ?? new InMemoryPrivateStorage();
    this.scanner = deps?.scanner ?? new DefaultSignatureScanner();
    this.metadataRepo = deps?.metadataRepo ?? new InMemoryAttachmentMetadataRepository();
    this.ownershipVerifier = deps?.ownershipVerifier;
  }

  public async upload(input: {
    ownerId: string;
    filename: string;
    mimeType: string;
    data: Buffer;
    conversationId?: string | null;
    messageId?: string | null;
  }): Promise<AttachmentDto> {
    if (!ALLOWED_ATTACHMENT_MIMES.has(input.mimeType)) {
      throw new ValidationError(`Unsupported attachment MIME type: ${input.mimeType}`);
    }
    if (input.data.length === 0 || input.data.length > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new ValidationError(
        `Attachment size must be between 1 byte and ${MAX_ATTACHMENT_SIZE_BYTES} bytes.`
      );
    }

    if ((input.conversationId || input.messageId) && this.ownershipVerifier) {
      await this.ownershipVerifier({
        ownerId: input.ownerId,
        conversationId: input.conversationId ?? null,
        messageId: input.messageId ?? null,
      });
    }

    const safeName = sanitizeFilename(input.filename);
    const scanResult = await this.scanner.scan(input.data, safeName, input.mimeType);
    if (scanResult.status === 'rejected') {
      throw new ValidationError(`Attachment rejected by security scanner: ${scanResult.detail}`);
    }
    if (!validateMagicBytes(input.data, input.mimeType)) {
      throw new ValidationError(
        `Attachment content does not match declared MIME type (${input.mimeType}).`
      );
    }

    const id = crypto.randomUUID();
    const storageKey = `private/${input.ownerId}/${id}`;
    const sha256 = crypto.createHash('sha256').update(input.data).digest('hex');

    await this.storage.putObject(storageKey, input.data, input.mimeType, {
      ownerId: input.ownerId,
      sha256,
    });

    const record: AttachmentMetadataRecord = {
      id,
      ownerId: input.ownerId,
      conversationId: input.conversationId ?? null,
      messageId: input.messageId ?? null,
      filename: safeName,
      mimeType: input.mimeType,
      sizeBytes: input.data.length,
      sha256,
      scanStatus: scanResult.status,
      scanDetail: scanResult.detail,
      downloadPath: `/api/v1/attachments/${id}/download`,
      createdAt: new Date().toISOString(),
      storageKey,
    };

    try {
      return await this.metadataRepo.create(record);
    } catch (err) {
      // Compensating delete so failed DB inserts never leave orphan blobs in private GCS
      try {
        await this.storage.deleteObject(storageKey);
      } catch (cleanupErr) {
        logger.error('attachment_orphan_cleanup_failed', {
          attachmentId: id,
          error: cleanupErr instanceof Error ? cleanupErr.message : 'Unknown cleanup error',
        });
      }
      throw err;
    }
  }

  public async listForOwner(ownerId: string, conversationId?: string): Promise<AttachmentDto[]> {
    return this.metadataRepo.listByOwner(ownerId, conversationId);
  }

  public async getAuthorizedBlob(ownerId: string, attachmentId: string): Promise<{
    metadata: AttachmentDto;
    data: Buffer;
  }> {
    const found = await this.metadataRepo.findById(attachmentId);
    if (!found) {
      throw new NotFoundError('Attachment not found');
    }
    if (found.ownerId !== ownerId) {
      throw new ForbiddenError('Access denied to this attachment');
    }
    if (found.scanStatus !== 'clean') {
      throw new ForbiddenError('Attachment is not cleared for download');
    }
    const data = await this.storage.getObject(found.storageKey);
    if (!data) {
      throw new NotFoundError('Attachment blob not found in private storage');
    }
    const { storageKey: _omitted, ...metadata } = found;
    return { metadata, data };
  }

  public async delete(ownerId: string, attachmentId: string): Promise<void> {
    const found = await this.metadataRepo.findById(attachmentId);
    if (!found) {
      throw new NotFoundError('Attachment not found');
    }
    if (found.ownerId !== ownerId) {
      throw new ForbiddenError('Access denied to this attachment');
    }
    // Delete DB metadata FIRST so records never dangle pointing to a deleted storage blob
    await this.metadataRepo.delete(ownerId, attachmentId);
    try {
      await this.storage.deleteObject(found.storageKey);
    } catch (cleanupErr) {
      logger.error('attachment_blob_cleanup_failed', {
        attachmentId,
        error: cleanupErr instanceof Error ? cleanupErr.message : 'Unknown cleanup error',
      });
    }
  }

  public async deleteBlobsForConversation(ownerId: string, conversationId: string): Promise<void> {
    const items = await this.metadataRepo.listByOwner(ownerId, conversationId);
    for (const item of items) {
      try {
        const record = await this.metadataRepo.findById(item.id);
        await this.metadataRepo.delete(ownerId, item.id);
        if (record) {
          await this.storage.deleteObject(record.storageKey);
        }
      } catch (err) {
        logger.error('conversation_attachment_cleanup_failed', {
          attachmentId: item.id,
          conversationId,
          error: err instanceof Error ? err.message : 'Unknown cleanup error',
        });
      }
    }
  }

  public async checkStorageHealth(): Promise<DependencyHealth> {
    return this.storage.checkHealth();
  }

  public async checkScannerHealth(): Promise<DependencyHealth> {
    return this.scanner.checkHealth();
  }
}
