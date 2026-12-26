import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { Storage } from '@google-cloud/storage';
import { loadEnv } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { DatabaseManager } from '../src/db/index.js';
import { RedisManager, resolveRedisCaPem } from '../src/lib/redis.js';
import { ServiceUnavailableError, NotFoundError } from '../src/lib/errors.js';
import {
  AttachmentSecurityService,
  ClamdMalwareScanner,
  GcsPrivateStorage,
  PostgresAttachmentMetadataRepository,
  type IAttachmentMetadataRepository,
} from '../src/services/storage/objectStorage.js';
import {
  GeminiEmbeddingProvider,
  REQUIRED_EMBEDDING_DIMENSIONS,
  validateEmbeddingVector,
} from '../src/services/memory/embeddingProvider.js';
import type { TokenVerifier } from '../src/middleware/auth.js';

process.env.NODE_ENV = 'test';

const SAMPLE_CERT_A = `-----BEGIN CERTIFICATE-----\n${Buffer.from('fake-test-ca-cert-A').toString('base64')}\n-----END CERTIFICATE-----`;
const SAMPLE_CERT_B = `-----BEGIN CERTIFICATE-----\n${Buffer.from('fake-test-ca-cert-B').toString('base64')}\n-----END CERTIFICATE-----`;

function makeTestEnv(overrides: Record<string, string> = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4100',
    WEB_ORIGIN: 'http://localhost:5175',
    SQL_PASSWORD: '',
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: '6399',
    FIREBASE_PROJECT_ID: 'test-project',
    VAULT_MASTER_KEY: crypto.randomBytes(32).toString('base64'),
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// 1. Redis TLS + Strict CA Certificate Validation (Dual-CA Rotation Ready)
// ---------------------------------------------------------------------------
test('Redis TLS requires valid CA PEM, supports dual-CA bundles, and enforces rejectUnauthorized=true', async () => {
  assert.throws(
    () => resolveRedisCaPem({ tlsCaCertPem: '', tlsCaCertPath: '' }),
    /no CA certificate/
  );
  assert.throws(
    () => resolveRedisCaPem({ tlsCaCertPem: 'not-a-pem-cert', tlsCaCertPath: '' }),
    /valid PEM CERTIFICATE/
  );

  // Supports escaped \n newlines and concatenated dual-CA bundles for zero-downtime rotation
  const escapedDual = `${SAMPLE_CERT_A}\n${SAMPLE_CERT_B}`.replace(/\n/g, '\\n');
  const resolved = resolveRedisCaPem({ tlsCaCertPem: escapedDual, tlsCaCertPath: '' });
  assert.ok(resolved.includes(SAMPLE_CERT_A));
  assert.ok(resolved.includes(SAMPLE_CERT_B));

  const mgr = new RedisManager({
    host: 'redis.internal',
    port: 6378,
    password: 'pw',
    db: 0,
    tls: true,
    tlsCaCertPem: SAMPLE_CERT_A,
    tlsCaCertPath: '',
    tlsServername: 'redis.staging.internal',
  });
  const opts = mgr.buildSocketOptions() as Record<string, unknown>;
  assert.equal(opts.tls, true);
  assert.equal(opts.rejectUnauthorized, true);
  assert.equal(opts.servername, 'redis.staging.internal');
  assert.equal(opts.ca, SAMPLE_CERT_A);

  // Missing CA reports unhealthy cleanly without crashing
  const missingCaMgr = new RedisManager({
    host: 'redis.internal',
    port: 6378,
    password: '',
    db: 0,
    tls: true,
    tlsCaCertPem: '',
    tlsCaCertPath: '',
    tlsServername: '',
  });
  const health = await missingCaMgr.checkHealth();
  assert.equal(health.ok, false);
  assert.equal(health.tls, true);
  assert.match(health.message, /CA certificate/);
});

// ---------------------------------------------------------------------------
// 2. GcsPrivateStorage, PostgresAttachmentMetadataRepository & Orphan Rollback
// ---------------------------------------------------------------------------
test('GCS storage enforces bucket config, private metadata, 503 on missing DB, and compensating rollback', async () => {
  assert.throws(() => new GcsPrivateStorage({ bucketName: '' }), /GCS_ATTACHMENTS_BUCKET/);

  const savedCalls: Array<{ key: string; opts: Record<string, unknown> }> = [];
  const deletedKeys: string[] = [];
  const blobs = new Map<string, Buffer>();

  const mockStorage = {
    bucket(name: string) {
      assert.equal(name, 'sahar-ai-2-staging-attachments');
      return {
        async exists() {
          return [true];
        },
        file(key: string) {
          return {
            async save(data: Buffer, opts: Record<string, unknown>) {
              savedCalls.push({ key, opts });
              blobs.set(key, Buffer.from(data));
            },
            async exists() {
              return [blobs.has(key)];
            },
            async download() {
              return [blobs.get(key)!];
            },
            async delete(opts: { ignoreNotFound?: boolean }) {
              assert.equal(opts.ignoreNotFound, true);
              deletedKeys.push(key);
              blobs.delete(key);
            },
            async getSignedUrl(cfg: { version: string; expires: number }) {
              assert.equal(cfg.version, 'v4');
              return [`https://storage.googleapis.com/mock-signed/${key}`];
            },
          };
        },
      };
    },
  } as unknown as Storage;

  const gcs = new GcsPrivateStorage({
    bucketName: 'sahar-ai-2-staging-attachments',
    signedUrlTtlSeconds: 120,
    storageClient: mockStorage,
  });

  const h = await gcs.checkHealth();
  assert.equal(h.ok, true);
  assert.equal(h.configured, true);

  const signed = await gcs.getSignedDownloadUrl('private/u1/a1', '../report.pdf', 9999);
  assert.ok(signed.includes('mock-signed/private/u1/a1'));

  // PostgresAttachmentMetadataRepository must return 503 when PostgreSQL is unavailable
  const env = makeTestEnv();
  const pgRepo = new PostgresAttachmentMetadataRepository(new DatabaseManager(env.sql));
  await assert.rejects(
    () => pgRepo.listByOwner('11111111-1111-4111-8111-111111111111'),
    (err: unknown) => err instanceof ServiceUnavailableError && err.statusCode === 503
  );

  // Compensating rollback: if DB insert throws, GCS blob MUST be deleted (no orphan blob)
  const failingRepo: IAttachmentMetadataRepository = {
    async create() {
      throw new ServiceUnavailableError('DB down during insert');
    },
    async listByOwner() {
      return [];
    },
    async findById() {
      return null;
    },
    async delete() {},
  };

  const svc = new AttachmentSecurityService({ storage: gcs, metadataRepo: failingRepo });
  await assert.rejects(
    () =>
      svc.upload({
        ownerId: '11111111-1111-4111-8111-111111111111',
        filename: 'doc.pdf',
        mimeType: 'application/pdf',
        data: Buffer.from('%PDF-1.7\nbody\n%%EOF'),
      }),
    (err: unknown) => err instanceof ServiceUnavailableError
  );
  assert.equal(savedCalls.length, 1);
  assert.equal(savedCalls[0]!.opts.resumable, false);
  assert.equal(deletedKeys.length, 1);
  assert.equal(deletedKeys[0], savedCalls[0]!.key);
  assert.equal(blobs.size, 0);

  // Missing attachment returns 404 NotFoundError
  await assert.rejects(
    () => svc.getAuthorizedBlob('11111111-1111-4111-8111-111111111111', crypto.randomUUID()),
    (err: unknown) => err instanceof NotFoundError && err.statusCode === 404
  );

  // Fail-fast env factory check: gcs backend without bucket throws immediately
  assert.throws(
    () => createApp({ env: makeTestEnv({ ATTACHMENT_STORAGE_BACKEND: 'gcs', GCS_ATTACHMENTS_BUCKET: '' }) }),
    /GCS_ATTACHMENTS_BUCKET/
  );
});

// ---------------------------------------------------------------------------
// 3. ClamdMalwareScanner TCP INSTREAM Protocol (Fail-Closed Mock Server)
// ---------------------------------------------------------------------------
function startMockClamd(handler: (cmd: string, payload: Buffer, socket: net.Socket) => void) {
  const server = net.createServer((socket) => {
    let acc = Buffer.alloc(0);
    let mode: 'cmd' | 'stream' = 'cmd';
    let payload = Buffer.alloc(0);

    socket.on('data', (chunk) => {
      acc = Buffer.concat([acc, chunk]);
      if (mode === 'cmd') {
        const nulIdx = acc.indexOf(0x00);
        if (nulIdx === -1) return;
        const cmd = acc.subarray(0, nulIdx).toString('utf8');
        acc = acc.subarray(nulIdx + 1);
        if (cmd === 'zPING') {
          socket.write('PONG\0');
          socket.end();
          return;
        }
        if (cmd === 'zINSTREAM') {
          mode = 'stream';
        }
      }
      if (mode === 'stream') {
        while (acc.length >= 4) {
          const len = acc.readUInt32BE(0);
          if (len === 0) {
            handler('zINSTREAM', payload, socket);
            return;
          }
          if (acc.length < 4 + len) return;
          payload = Buffer.concat([payload, acc.subarray(4, 4 + len)]);
          acc = acc.subarray(4 + len);
        }
      }
    });
  });

  return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      resolve({
        port,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

test('ClamdMalwareScanner speaks INSTREAM, rejects malware, and fails closed with 503 on outages', async () => {
  const eicarMarker = 'EICAR-TEST-PAYLOAD';
  let forceGarbage = false;
  let forceTimeout = false;

  const mock = await startMockClamd((_cmd, payload, socket) => {
    if (forceTimeout) return; // intentionally hold open to test timeout
    if (forceGarbage) {
      socket.write('GARBAGE_UNEXPECTED\0');
      socket.end();
      return;
    }
    if (payload.toString('utf8').includes(eicarMarker)) {
      socket.write('stream: Eicar-Test-Signature FOUND\0');
    } else {
      socket.write('stream: OK\0');
    }
    socket.end();
  });

  try {
    const scanner = new ClamdMalwareScanner({
      host: '127.0.0.1',
      port: mock.port,
      timeoutMs: 400,
    });

    const health = await scanner.checkHealth();
    assert.equal(health.ok, true);
    assert.match(health.message, /PONG/);

    // Multi-chunk (> 64 KB) clean payload passes
    const bigClean = Buffer.alloc(140_000, 0x41);
    const cleanRes = await scanner.scan(bigClean, 'big.txt', 'text/plain');
    assert.equal(cleanRes.status, 'clean');

    // Infected payload rejected
    const badRes = await scanner.scan(Buffer.from(eicarMarker), 'bad.txt', 'text/plain');
    assert.equal(badRes.status, 'rejected');

    // Disguised PE executable blocked before streaming
    const peRes = await scanner.scan(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'win.txt', 'text/plain');
    assert.equal(peRes.status, 'rejected');

    // Unexpected response fails closed (503)
    forceGarbage = true;
    await assert.rejects(
      () => scanner.scan(Buffer.from('hello'), 'a.txt', 'text/plain'),
      (err: unknown) => err instanceof ServiceUnavailableError && err.statusCode === 503
    );
    forceGarbage = false;

    // Timeout fails closed (503)
    forceTimeout = true;
    await assert.rejects(
      () => scanner.scan(Buffer.from('hello'), 'a.txt', 'text/plain'),
      (err: unknown) => err instanceof ServiceUnavailableError && err.statusCode === 503
    );
  } finally {
    await mock.close();
  }

  // Unreachable clamd fails closed (503)
  const deadScanner = new ClamdMalwareScanner({ host: '127.0.0.1', port: 1, timeoutMs: 300 });
  const deadHealth = await deadScanner.checkHealth();
  assert.equal(deadHealth.ok, false);
  await assert.rejects(
    () => deadScanner.scan(Buffer.from('hello'), 'a.txt', 'text/plain'),
    (err: unknown) => err instanceof ServiceUnavailableError && err.statusCode === 503
  );
});

// ---------------------------------------------------------------------------
// 4. GeminiEmbeddingProvider (gemini-embedding-001, exact 1536 dims, L2 norm)
// ---------------------------------------------------------------------------
test('GeminiEmbeddingProvider enforces exact 1536 dims, L2 normalization, and safe null fallback', async () => {
  assert.throws(
    () => new GeminiEmbeddingProvider({ apiKey: 'test-key', dimensions: 768 }),
    /1536/
  );

  // Unit vector validation check
  const wrongLen = validateEmbeddingVector([1, 2, 3], REQUIRED_EMBEDDING_DIMENSIONS);
  assert.equal(wrongLen, null);
  const withNaN = new Array(1536).fill(0.1);
  withNaN[5] = Number.NaN;
  assert.equal(validateEmbeddingVector(withNaN, 1536), null);

  let capturedModel = '';
  let capturedDim = 0;
  let callCount = 0;
  let nextMode: 'ok' | 'wrong_dim' | 'throw' = 'ok';

  const provider = new GeminiEmbeddingProvider({
    apiKey: 'mock-key-only',
    model: 'gemini-embedding-001',
    dimensions: 1536,
    embedClient: {
      async embedContent(params) {
        callCount++;
        capturedModel = params.model;
        capturedDim = params.config.outputDimensionality;
        if (nextMode === 'throw') throw new Error('429 rate limited');
        if (nextMode === 'wrong_dim') {
          return { embeddings: [{ values: new Array(768).fill(0.5) }] };
        }
        return { embeddings: [{ values: new Array(1536).fill(2.0) }] };
      },
    },
  });

  // getHealth() must NOT invoke the paid embedding API
  const health = provider.getHealth();
  assert.equal(health.ok, true);
  assert.equal(health.dimensions, 1536);
  assert.equal(callCount, 0);

  // Valid 1536-dim response is L2-normalized (norm ≈ 1.0)
  const vec = await provider.embedText('SAHAR AI memory embedding test');
  assert.equal(capturedModel, 'gemini-embedding-001');
  assert.equal(capturedDim, 1536);
  assert.ok(vec && vec.length === 1536);
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  assert.ok(Math.abs(norm - 1) < 1e-6);

  // Mismatched 768-dim response returns null (never silently inserted into vector(1536))
  nextMode = 'wrong_dim';
  assert.equal(await provider.embedText('mismatch'), null);

  // API error returns null (never fabricates fake random vectors)
  nextMode = 'throw';
  assert.equal(await provider.embedText('upstream down'), null);

  // Fail-fast env check: EMBEDDING_PROVIDER=gemini with wrong dimension throws
  assert.throws(
    () =>
      createApp({
        env: makeTestEnv({
          EMBEDDING_PROVIDER: 'gemini',
          EMBEDDING_DIMENSIONS: '768',
          EMBEDDING_API_KEY: 'mock-key-only',
        }),
      }),
    /1536/
  );
});

// ---------------------------------------------------------------------------
// 5. Readiness Endpoint Reports GCS, ClamAV, Embeddings & Phase 3 Labels
// ---------------------------------------------------------------------------
test('/readyz reports gcsStorage, malwareScanner, embeddings, and phase 6 accurately', async () => {
  const env = makeTestEnv();
  const mockTokenVerifier: TokenVerifier = {
    isConfigured: () => true,
    async verifyIdToken() {
      throw new Error('unused');
    },
  };
  const built = createApp({ env, tokenVerifier: mockTokenVerifier });
  const server = built.app.listen(0, '127.0.0.1');
  await new Promise<void>((res) => server.once('listening', res));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const h = await fetch(`${baseUrl}/healthz`);
    assert.equal(h.status, 200);
    const hJson = (await h.json()) as { phase: number };
    assert.equal(hJson.phase, 6);

    const r = await fetch(`${baseUrl}/readyz`);
    assert.equal(r.status, 503);
    const rJson = (await r.json()) as {
      phase: number;
      status: string;
      checks: Record<string, { ok: boolean; configured: boolean }>;
    };
    assert.equal(rJson.phase, 6);
    assert.equal(rJson.status, 'degraded');
    assert.ok(rJson.checks.gcsStorage);
    assert.ok(rJson.checks.malwareScanner);
    assert.ok(rJson.checks.embeddings);
    assert.equal(rJson.checks.gcsStorage.configured, false);
    assert.equal(rJson.checks.malwareScanner.configured, false);
    assert.equal(rJson.checks.embeddings.configured, false);
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
});
