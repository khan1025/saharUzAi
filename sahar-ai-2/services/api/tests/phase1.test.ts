import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Server } from 'node:http';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { resolveBootstrappedRole, type TokenVerifier, type VerifiedIdentity } from '../src/middleware/auth.js';

function createTestEnv(overrides: NodeJS.ProcessEnv = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4100',
    WEB_ORIGIN: 'http://localhost:5175',
    FIREBASE_PROJECT_ID: 'sahar-ai-2-test',
    SUPER_ADMIN_EMAILS: 'owner@example.com',
    SUPER_ADMIN_FIREBASE_UIDS: 'uid-super-1',
    SQL_HOST: '',
    SQL_PORT: '5433',
    SQL_DB_NAME: 'sahar_ai_2_test',
    SQL_USER: 'sahar_ai_test',
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: '6380',
    RATE_LIMIT_MAX_REQUESTS: '10',
    RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  });
}

const TOKENS: Record<string, VerifiedIdentity> = {
  'valid-standard-user-token': {
    uid: 'uid-user-1',
    email: 'member@example.com',
    emailVerified: true,
    displayName: 'Standard User',
  },
  'valid-super-admin-email-token': {
    uid: 'uid-email-admin',
    email: 'owner@example.com',
    emailVerified: true,
    displayName: 'Platform Owner',
  },
  'unverified-super-email-token': {
    uid: 'uid-unverified',
    email: 'owner@example.com',
    emailVerified: false,
    displayName: 'Unverified Spoof',
  },
  'valid-agent-token-attempt': {
    uid: 'uid-super-1',
    email: 'owner@example.com',
    emailVerified: true,
    displayName: 'Autonomous Agent',
    isAgentActor: true,
  },
};

const fakeVerifier: TokenVerifier = {
  isConfigured: () => true,
  async verifyIdToken(idToken: string) {
    const found = TOKENS[idToken];
    if (!found) throw new Error('Invalid token');
    return found;
  },
};

async function withServer(
  envOverrides: NodeJS.ProcessEnv,
  fn: (baseUrl: string) => Promise<void>
) {
  const env = createTestEnv(envOverrides);
  const { app, dbManager, redisManager } = createApp({ env, tokenVerifier: fakeVerifier });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await Promise.allSettled([dbManager.close(), redisManager.close()]);
  }
}

test('Phase 1: liveness /healthz and architecture metadata respond cleanly', async () => {
  await withServer({}, async (base) => {
    const h = await fetch(`${base}/healthz`);
    assert.equal(h.status, 200);
    const body = await h.json() as any;
    assert.equal(body.status, 'ok');
    assert.equal(body.isolatedFromSaharUz, true);
    assert.equal(body.phase, 6);

    const meta = await fetch(`${base}/api/v1/meta/architecture`);
    assert.equal(meta.status, 200);
    const m = await meta.json() as any;
    assert.equal(m.saharUzDirectDbAccess, false);
    assert.equal(m.aiSelfApprovalAllowed, false);
    assert.equal(m.modules.length, 18);
    assert.equal(m.agentsCount, 11);
  });
});

test('Phase 1: /readyz honestly reports 503 when PostgreSQL and Redis are offline', async () => {
  await withServer({}, async (base) => {
    const r = await fetch(`${base}/readyz`);
    assert.equal(r.status, 503);
    const body = await r.json() as any;
    assert.equal(body.checks.postgres.ok, false);
    assert.equal(body.checks.redis.ok, false);
    assert.equal(body.checks.firebaseAuth.ok, true);
  });
});

test('Phase 1: missing and invalid Firebase tokens are rejected with 401', async () => {
  await withServer({}, async (base) => {
    const missing = await fetch(`${base}/api/v1/auth/me`);
    assert.equal(missing.status, 401);

    const invalid = await fetch(`${base}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer definitely-invalid-token' },
    });
    assert.equal(invalid.status, 401);
  });
});

test('Phase 1: deny-by-default RBAC blocks standard user & unverified email from admin routes', async () => {
  await withServer({}, async (base) => {
    const meRes = await fetch(`${base}/api/v1/auth/me`, {
      headers: {
        Authorization: 'Bearer valid-standard-user-token',
        'X-Role': 'SUPER_ADMIN',
      },
    });
    assert.equal(meRes.status, 200);
    const me = await meRes.json() as any;
    assert.equal(me.user.role, 'USER');
    assert.equal(me.isSuperAdmin, false);

    const adminAttempt = await fetch(`${base}/api/v1/admin/overview`, {
      headers: { Authorization: 'Bearer valid-standard-user-token' },
    });
    assert.equal(adminAttempt.status, 403);

    const unverifiedAdmin = await fetch(`${base}/api/v1/admin/overview`, {
      headers: { Authorization: 'Bearer unverified-super-email-token' },
    });
    assert.equal(unverifiedAdmin.status, 403);
  });
});

test('Phase 1: verified SUPER_ADMIN via env config can access admin routes', async () => {
  await withServer({}, async (base) => {
    const meRes = await fetch(`${base}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer valid-super-admin-email-token' },
    });
    assert.equal(meRes.status, 200);
    const me = await meRes.json() as any;
    assert.equal(me.user.role, 'SUPER_ADMIN');
    assert.equal(me.isSuperAdmin, true);

    const overviewRes = await fetch(`${base}/api/v1/admin/overview`, {
      headers: { Authorization: 'Bearer valid-super-admin-email-token' },
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json() as any;
    assert.equal(overview.saharUzWritesEnabled, false);
    assert.equal(overview.mcpStdioAllowed, false);
    assert.equal(overview.modules.length, 18);

    const badRoleUpdate = await fetch(
      `${base}/api/v1/admin/users/00000000-0000-0000-0000-000000000001/role`,
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer valid-super-admin-email-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'GOD_MODE' }),
      }
    );
    assert.equal(badRoleUpdate.status, 400);
  });
});

test('Phase 1: AI agent actors are blocked from admin / permission routes', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/v1/admin/overview`, {
      headers: { Authorization: 'Bearer valid-agent-token-attempt' },
    });
    assert.equal(res.status, 403);

    const role = resolveBootstrappedRole(TOKENS['valid-agent-token-attempt']!, {
      superAdminEmails: new Set(['owner@example.com']),
      superAdminFirebaseUids: new Set(['uid-super-1']),
    });
    assert.equal(role, 'USER');
  });
});

test('Phase 1: strict CORS blocks untrusted origins and allows WEB_ORIGIN', async () => {
  await withServer({}, async (base) => {
    const allowed = await fetch(`${base}/healthz`, {
      headers: { Origin: 'http://localhost:5175' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5175');

    const denied = await fetch(`${base}/healthz`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(denied.status, 403);
  });
});

test('Phase 1: rate limiting enforces 429 with Retry-After header', async () => {
  await withServer({ RATE_LIMIT_MAX_REQUESTS: '3' }, async (base) => {
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${base}/api/v1/auth/me`);
      codes.push(r.status);
      if (i === 3) {
        assert.ok(r.headers.get('retry-after'));
      }
    }
    assert.deepEqual(codes, [401, 401, 401, 429]);
  });
});

test('Phase 1/2: chat POST returns honest MISSING_API_KEY 400 when unconfigured (no fake AI response)', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/v1/chat/messages`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-standard-user-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Hello' }],
        routingMode: 'auto',
      }),
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: { code?: string } };
    assert.equal(body.error?.code, 'MISSING_API_KEY');
  });
});

test('Phase 1: SQL migration preserves pgvector, constraints, and human-only approval safeguard', () => {
  const migPath = path.resolve(process.cwd(), 'src/db/migrations/0000_phase1_init.sql');
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.ok(sql.includes('CREATE EXTENSION IF NOT EXISTS vector;'));
  assert.ok(sql.includes('vector(1536)'));
  assert.ok(sql.includes('approval_human_only_check'));
  assert.ok(sql.includes("permission_mode TEXT NOT NULL DEFAULT 'deny'"));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS audit_logs'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations'));
});
