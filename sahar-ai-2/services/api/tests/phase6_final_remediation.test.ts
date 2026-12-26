import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AnalyticsUsageCostResponse } from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { DatabaseManager } from '../src/db/index.js';
import { resolveMigrationSqlConfig } from '../src/db/migrate.js';
import { ConflictError, ServiceUnavailableError } from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import { AgentApprovalService } from '../src/services/agents/approvals.js';
import { AgentAuditService, type AgentAuditSink } from '../src/services/agents/audit.js';
import { hashOperatorId } from '../src/services/analytics/stats.js';
import { HitlWorkspaceService } from '../src/services/approvals/workspaceService.js';
import type { McpAuditSink, McpAuditWriteInput } from '../src/services/mcp/audit.js';
import { UsageTrackerService } from '../src/services/usage/usageTracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

const SUPER_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_B_ID = '33333333-3333-4333-8333-333333333333';
const TENANT_A = 'tenant-rem-a';
const TENANT_B = 'tenant-rem-b';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 23).toString('base64');

const TOK_SUPER = 'tok-rem-super-0001';
const TOK_USER = 'tok-rem-user-0002';

function makeEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    APP_ENV: 'local',
    SQL_HOST: '',
    REDIS_HOST: '',
    VAULT_MASTER_KEY: TEST_MASTER_KEY_B64,
    SUPER_ADMIN_EMAILS: 'superadmin@sahar-rem-test.local',
    MCP_EXTERNAL_EXECUTION_ENABLED: 'false',
    MCP_ALLOW_STDIO: 'false',
    AGENT_SCHEDULER_ENABLED: 'false',
    WORKFLOW_TRIGGERS_ENABLED: 'false',
    MARKETPLACE_EXTERNAL_EXECUTION_ENABLED: 'false',
  });
}

function makeVerifier(): TokenVerifier {
  const map: Record<string, VerifiedIdentity> = {
    [TOK_SUPER]: {
      uid: SUPER_ADMIN_ID,
      email: 'superadmin@sahar-rem-test.local',
      emailVerified: true,
      displayName: 'Super Admin',
      isAgentActor: false,
    },
    [TOK_USER]: {
      uid: USER_A_ID,
      email: 'user@sahar-rem-test.local',
      emailVerified: true,
      displayName: 'Regular User',
      isAgentActor: false,
    },
  };
  return {
    isConfigured: () => true,
    async verifyIdToken(token: string): Promise<VerifiedIdentity> {
      const id = map[token];
      if (!id) throw new Error('Invalid token');
      return id;
    },
  };
}

async function withServer(
  deps: Partial<Parameters<typeof createApp>[0]>,
  fn: (baseUrl: string, bundle: ReturnType<typeof createApp>) => Promise<void>
) {
  const bundle = createApp({
    env: makeEnv(),
    tokenVerifier: makeVerifier(),
    ...deps,
  });
  const server = http.createServer(bundle.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl, bundle);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function emptyUsage(inputTokens = 100, outputTokens = 50, actualCostUsd: number | null = 0.01) {
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens: null,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: null,
    actualCostUsd,
    costSource: actualCostUsd !== null ? ('provider_reported' as const) : ('unavailable' as const),
  };
}

// ── DEF-01: Tenant-scoped usage_events & removal of 50-row analytics cap ──────

test('DEF-01: UsageTrackerService isolates tenants strictly and aggregates >50 events without truncation', async () => {
  const tracker = new UsageTrackerService(null, { strictMode: false });

  // Record 75 events in TENANT_A, 10 in TENANT_B, 5 in default, 3 in user:<USER_A_ID>
  for (let i = 0; i < 75; i++) {
    await tracker.record({
      userId: SUPER_ADMIN_ID,
      tenantId: TENANT_A,
      providerSlug: 'gemini',
      modelId: 'gemini-2.5-flash',
      routingMode: 'auto',
      usage: emptyUsage(10, 5, 0.002),
      durationMs: 120,
      status: 'ok',
      switchedViaFallback: false,
    });
  }
  for (let i = 0; i < 10; i++) {
    await tracker.record({
      userId: ADMIN_B_ID,
      tenantId: TENANT_B,
      providerSlug: 'openai',
      modelId: 'gpt-4o-mini',
      routingMode: 'auto',
      usage: emptyUsage(1000, 500, 1.5),
      durationMs: 250,
      status: 'ok',
      switchedViaFallback: false,
    });
  }
  for (let i = 0; i < 5; i++) {
    await tracker.record({
      userId: SUPER_ADMIN_ID,
      tenantId: 'default',
      providerSlug: 'anthropic',
      modelId: 'claude-3-5-sonnet',
      routingMode: 'manual',
      usage: emptyUsage(200, 100, 0.25),
      durationMs: 300,
      status: 'ok',
      switchedViaFallback: false,
    });
  }
  for (let i = 0; i < 3; i++) {
    await tracker.record({
      userId: USER_A_ID,
      tenantId: `user:${USER_A_ID}`,
      providerSlug: 'gemini',
      modelId: 'gemini-2.5-flash',
      routingMode: 'auto',
      usage: emptyUsage(50, 20, 0.01),
      durationMs: 80,
      status: 'ok',
      switchedViaFallback: false,
    });
  }

  const fromIso = new Date(Date.now() - 60_000).toISOString();
  const toIso = new Date(Date.now() + 60_000).toISOString();

  // TENANT_A must see ALL 75 events (no 50-row cap) and ZERO from TENANT_B / default / user
  const resA = await tracker.listEventsInWindow({ tenantId: TENANT_A, fromIso, toIso, limit: 200 });
  assert.equal(resA.truncated, false);
  assert.equal(resA.events.length, 75);
  assert.ok(resA.events.every((e) => e.tenantId === TENANT_A));

  // Explicit small limit sets truncated=true
  const resTrunc = await tracker.listEventsInWindow({ tenantId: TENANT_A, fromIso, toIso, limit: 20 });
  assert.equal(resTrunc.truncated, true);
  assert.equal(resTrunc.events.length, 20);

  // TENANT_B must see exactly 10 events
  const resB = await tracker.listEventsInWindow({ tenantId: TENANT_B, fromIso, toIso, limit: 200 });
  assert.equal(resB.events.length, 10);
  assert.ok(resB.events.every((e) => e.providerSlug === 'openai'));

  // default must see ONLY the 5 default events
  const resDefault = await tracker.listEventsInWindow({ tenantId: 'default', fromIso, toIso, limit: 200 });
  assert.equal(resDefault.events.length, 5);
  assert.ok(resDefault.events.every((e) => e.providerSlug === 'anthropic'));

  // user:<USER_A_ID> must see ONLY its 3 events
  const resUser = await tracker.listEventsInWindow({
    tenantId: `user:${USER_A_ID}`,
    fromIso,
    toIso,
    limit: 200,
  });
  assert.equal(resUser.events.length, 3);

  // Summary with tenant filter must also stay isolated (UI recentEvents still capped at 50)
  const summaryA = tracker.getSummary(undefined, TENANT_A);
  assert.equal(summaryA.totalRequests, 75);
  assert.equal(summaryA.recentEvents.length, 50);
  assert.equal(summaryA.totalActualCostUsd, 0.15);
});

test('DEF-01: /api/v1/analytics/usage-cost isolates org tenants and counts >50 usage events', async () => {
  await withServer({}, async (baseUrl, bundle) => {
    for (let i = 0; i < 65; i++) {
      await bundle.usageTracker.record({
        userId: SUPER_ADMIN_ID,
        tenantId: TENANT_A,
        providerSlug: 'gemini',
        modelId: 'gemini-2.5-flash',
        routingMode: 'auto',
        usage: emptyUsage(10, 10, 0.01),
        durationMs: 100,
        status: 'ok',
        switchedViaFallback: false,
      });
    }
    await bundle.usageTracker.record({
      userId: ADMIN_B_ID,
      tenantId: TENANT_B,
      providerSlug: 'openai',
      modelId: 'gpt-4o',
      routingMode: 'manual',
      usage: emptyUsage(5000, 5000, 99.0),
      durationMs: 500,
      status: 'ok',
      switchedViaFallback: false,
    });

    const respA = await fetch(`${baseUrl}/api/v1/analytics/usage-cost?preset=7d&groupBy=provider`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(respA.status, 200);
    const bodyA = (await respA.json()) as AnalyticsUsageCostResponse;
    assert.equal(bodyA.totals.chatAndRagCalls, 65);
    assert.equal(bodyA.totals.providerReportedCostUsd.value, 0.65);
    assert.ok(!bodyA.buckets.some((b) => b.key === 'openai'));

    const respB = await fetch(`${baseUrl}/api/v1/analytics/usage-cost?preset=7d&groupBy=provider`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_B },
    });
    assert.equal(respB.status, 200);
    const bodyB = (await respB.json()) as AnalyticsUsageCostResponse;
    assert.equal(bodyB.totals.chatAndRagCalls, 1);
    assert.equal(bodyB.totals.providerReportedCostUsd.value, 99);
    assert.equal(bodyB.buckets.length, 1);
    assert.equal(bodyB.buckets[0]?.key, 'openai');
  });
});

// ── DEF-02: routes/mcp.ts cross-tenant override audit ─────────────────────────

test('DEF-02: MCP router audits SUPER_ADMIN overrides, rejects spoofed USER headers, and fails closed on audit outage', async () => {
  const recorded: McpAuditWriteInput[] = [];
  let failAudit = false;

  const mcpAuditSink: McpAuditSink = {
    async writeAuditEvent(input) {
      if (failAudit) throw new Error('Simulated MCP audit outage');
      recorded.push(input);
      return crypto.randomUUID();
    },
  };

  await withServer({ mcpAuditSink }, async (baseUrl, bundle) => {
    // Seed server strictly in TENANT_A
    await bundle.mcpEngine.serverRegistry.createServer({
      tenantId: TENANT_A,
      name: 'Tenant A Server',
      slug: 'tenant-a-srv',
      transport: 'streamable_http',
      endpointUrl: 'https://mcp-a.example.test/rpc',
      allowedHosts: ['mcp-a.example.test'],
      actorUserId: SUPER_ADMIN_ID,
      actorRole: 'SUPER_ADMIN',
      requestId: 'req-seed',
    });

    recorded.length = 0;

    // 1. Unauthorized USER spoofing x-tenant-id must receive 403
    const spoofRes = await fetch(`${baseUrl}/api/v1/mcp/servers`, {
      headers: { Authorization: `Bearer ${TOK_USER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(spoofRes.status, 403);

    // 2. Authorized SUPER_ADMIN cross-tenant override emits mandatory audit with full fields
    const okRes = await fetch(`${baseUrl}/api/v1/mcp/servers`, {
      headers: {
        Authorization: `Bearer ${TOK_SUPER}`,
        'x-tenant-id': TENANT_A,
        'x-request-id': 'req-override-1',
      },
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { servers: Array<{ slug: string }> };
    assert.equal(okBody.servers.length, 1);
    assert.equal(okBody.servers[0]?.slug, 'tenant-a-srv');

    const overrides = recorded.filter((e) => e.eventType === 'authz.super_admin_tenant_override');
    assert.equal(overrides.length, 1);
    assert.equal(overrides[0]?.actorRole, 'SUPER_ADMIN');
    assert.equal(overrides[0]?.tenantId, TENANT_A);
    assert.equal(overrides[0]?.resourceType, 'mcp_route');
    assert.equal(overrides[0]?.resourceId, 'GET /servers');
    assert.equal(overrides[0]?.outcome, 'allowed');
    assert.equal(overrides[0]?.details?.targetTenantId, TENANT_A);

    // 3. Repeated override emits another audit event & tenant isolation on TENANT_B returns empty list
    const tenantBRes = await fetch(`${baseUrl}/api/v1/mcp/servers`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_B },
    });
    assert.equal(tenantBRes.status, 200);
    const tenantBBody = (await tenantBRes.json()) as { servers: unknown[] };
    assert.equal(tenantBBody.servers.length, 0);
    assert.equal(
      recorded.filter((e) => e.eventType === 'authz.super_admin_tenant_override').length,
      2
    );

    // 4. Failed audit sink fails closed (503) before executing route handler
    failAudit = true;
    const failRes = await fetch(`${baseUrl}/api/v1/mcp/servers`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(failRes.status, 503);
  });
});

// ── DEF-03: Transactional AgentApprovalService.decideApproval audit ──────────

test('DEF-03: AgentApprovalService.decideApproval commits or rolls back approval and audit atomically inside PG transaction', async () => {
  const approvalId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const runId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const futureDate = new Date(Date.now() + 600_000);

  let committedState = {
    status: 'pending',
    decisionNote: null as string | null,
    decidedByUser: null as string | null,
    decidedAt: null as Date | null,
    auditCount: 0,
  };
  let failAuditInsert = false;
  let txUsedForAudit = false;

  const fakeDbManager = {
    isConfigured: () => true,
    getDb: () => ({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: approvalId,
                tenantId: TENANT_A,
                agentRunId: runId,
                stepId: 'step-1',
                mcpApprovalId: null,
                actionType: 'mcp_tool',
                targetRef: 'crm.update',
                riskLevel: 'high',
                status: committedState.status,
                payloadPreviewRedacted: {},
                argsSha256: 'abc123',
                idempotencyKey: 'idem-1',
                requestedByUser: USER_A_ID,
                decidedByUser: committedState.decidedByUser,
                decisionNote: committedState.decisionNote,
                decidedAt: committedState.decidedAt,
                consumedAt: null,
                expiresAt: futureDate,
                createdAt: new Date(),
              },
            ],
          }),
        }),
      }),
      transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        // Working copy that only commits if fn resolves without throwing
        const working = { ...committedState };
        const tx = {
          update: () => ({
            set: (patch: Partial<typeof working>) => ({
              where: () => ({
                returning: async () => {
                  if (working.status !== 'pending') return [];
                  Object.assign(working, patch);
                  return [
                    {
                      id: approvalId,
                      tenantId: TENANT_A,
                      agentRunId: runId,
                      stepId: 'step-1',
                      mcpApprovalId: null,
                      actionType: 'mcp_tool',
                      targetRef: 'crm.update',
                      riskLevel: 'high',
                      status: working.status,
                      payloadPreviewRedacted: {},
                      argsSha256: 'abc123',
                      idempotencyKey: 'idem-1',
                      requestedByUser: USER_A_ID,
                      decidedByUser: working.decidedByUser,
                      decisionNote: working.decisionNote,
                      decidedAt: working.decidedAt,
                      consumedAt: null,
                      expiresAt: futureDate,
                      createdAt: new Date(),
                    },
                  ];
                },
              }),
            }),
          }),
          insert: () => ({
            values: () => ({
              returning: async () => {
                txUsedForAudit = true;
                if (failAuditInsert) {
                  throw new Error('Simulated audit_logs write failure inside transaction');
                }
                working.auditCount += 1;
                return [{ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }];
              },
            }),
          }),
        };
        const result = await fn(tx);
        // Commit only on success
        committedState = working;
        return result;
      },
    }),
  } as unknown as DatabaseManager;

  const auditService = new AgentAuditService({ dbManager: fakeDbManager, strictMode: true });
  const approvals = new AgentApprovalService({
    dbManager: fakeDbManager,
    auditService,
    strictMode: true,
    defaultTtlSeconds: 600,
  });

  // 1. Audit failure inside tx MUST roll back approval decision (no orphan commit!)
  failAuditInsert = true;
  await assert.rejects(
    () =>
      approvals.decideApproval({
        approvalId,
        tenantId: TENANT_A,
        decision: 'approved',
        decidedByUserId: SUPER_ADMIN_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: false,
      }),
    ServiceUnavailableError
  );
  assert.equal(txUsedForAudit, true);
  assert.equal(committedState.status, 'pending');
  assert.equal(committedState.auditCount, 0);

  // 2. When audit succeeds inside tx, BOTH approval and audit commit together
  failAuditInsert = false;
  const decided = await approvals.decideApproval({
    approvalId,
    tenantId: TENANT_A,
    decision: 'approved',
    decisionNote: 'Verified safe',
    decidedByUserId: SUPER_ADMIN_ID,
    decidedByRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });
  assert.equal(decided.status, 'approved');
  assert.equal(committedState.status, 'approved');
  assert.equal(committedState.auditCount, 1);

  // 3. Duplicate decision fails with ConflictError and produces NO second audit row
  await assert.rejects(
    () =>
      approvals.decideApproval({
        approvalId,
        tenantId: TENANT_A,
        decision: 'rejected',
        decidedByUserId: SUPER_ADMIN_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: false,
      }),
    ConflictError
  );
  assert.equal(committedState.auditCount, 1);
});

// ── DEF-04: Dockerfile packages SQL migrations at runtime path ───────────────

test('DEF-04: Dockerfile copies all SQL migrations to path expected by migrate.ts', async () => {
  const [dockerfile, migrateTs] = await Promise.all([
    fs.readFile(path.join(REPO_ROOT, 'Dockerfile'), 'utf8'),
    fs.readFile(path.join(REPO_ROOT, 'services/api/src/db/migrate.ts'), 'utf8'),
  ]);

  assert.match(
    migrateTs,
    /path\.join\(__dirname,\s*'migrations'\)/,
    'migrate.ts must resolve migrations relative to __dirname'
  );
  assert.match(
    dockerfile,
    /COPY\s+--from=builder\s+--chown=saharai:saharai\s+\/app\/services\/api\/src\/db\/migrations\s+\.\/services\/api\/dist\/src\/db\/migrations/,
    'Dockerfile must copy SQL migrations into ./services/api/dist/src/db/migrations'
  );

  const migrationsDir = path.join(REPO_ROOT, 'services/api/src/db/migrations');
  const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  assert.equal(files.length, 14, `Expected 14 SQL migrations (0000-0013), found ${files.length}`);
  assert.equal(files[0], '0000_phase1_init.sql');
  assert.equal(files[files.length - 1], '0013_phase6_remediation_usage_tenant.sql');

  for (const file of files) {
    const stat = await fs.stat(path.join(migrationsDir, file));
    assert.ok(stat.size > 0, `Migration ${file} must not be empty`);
  }
});

// ── DEF-05: Analytics /filters and /metadata emit mandatory analytics.read audit ──

test('DEF-05: Analytics /filters and /metadata emit analytics.read audit and fail closed on outage', async () => {
  const events: Array<{ eventType: string; resourceId: string }> = [];
  let failAudit = false;
  const analyticsAuditSink: AgentAuditSink = async (entry) => {
    if (failAudit) throw new Error('Simulated analytics audit failure');
    events.push({ eventType: entry.eventType, resourceId: entry.resourceId ?? '' });
    return crypto.randomUUID();
  };

  await withServer({ analyticsAuditSink }, async (baseUrl) => {
    const fRes = await fetch(`${baseUrl}/api/v1/analytics/filters`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(fRes.status, 200);

    const mRes = await fetch(`${baseUrl}/api/v1/analytics/metadata`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(mRes.status, 200);

    assert.ok(events.some((e) => e.eventType === 'analytics.read' && e.resourceId === 'filters'));
    assert.ok(events.some((e) => e.eventType === 'analytics.read' && e.resourceId === 'metadata'));

    failAudit = true;
    const fFail = await fetch(`${baseUrl}/api/v1/analytics/filters`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(fFail.status, 503);

    const mFail = await fetch(`${baseUrl}/api/v1/analytics/metadata`, {
      headers: { Authorization: `Bearer ${TOK_SUPER}`, 'x-tenant-id': TENANT_A },
    });
    assert.equal(mFail.status, 503);
  });
});

// ── DEF-06: HMAC-SHA256 operator pseudonymization ────────────────────────────

test('DEF-06: hashOperatorId uses keyed HMAC-SHA256 without exposing raw UUIDs', () => {
  const keyA = 'test-hmac-key-alpha-32bytes-minimum';
  const keyB = 'test-hmac-key-beta-32bytes-minimum!';

  const h1 = hashOperatorId(TENANT_A, USER_A_ID, keyA);
  const h2 = hashOperatorId(TENANT_A, USER_A_ID, keyA);
  const hDiffTenant = hashOperatorId(TENANT_B, USER_A_ID, keyA);
  const hDiffKey = hashOperatorId(TENANT_A, USER_A_ID, keyB);

  const expected = `op_${crypto
    .createHmac('sha256', keyA)
    .update(`${TENANT_A}:${USER_A_ID}`)
    .digest('hex')
    .slice(0, 12)}`;

  assert.equal(h1, expected);
  assert.equal(h1, h2);
  assert.notEqual(h1, hDiffTenant);
  assert.notEqual(h1, hDiffKey);
  assert.ok(!h1.includes(USER_A_ID));
  assert.ok(h1.startsWith('op_'));
});

// ── DEF-07: Web phaseBadge + role-aware Lock badges + lazy splitting ─────────

test('DEF-07: Web UI updates phaseBadge, adds role-aware Lock badges, and lazy-splits control centers', async () => {
  const [appTsx, translationsTs] = await Promise.all([
    fs.readFile(path.join(REPO_ROOT, 'apps/web/src/App.tsx'), 'utf8'),
    fs.readFile(path.join(REPO_ROOT, 'apps/web/src/i18n/translations.ts'), 'utf8'),
  ]);

  assert.ok(!translationsTs.includes('Phase 3: Conversations & Memory'));
  assert.ok(translationsTs.includes('Phase 6: Enterprise AI Platform'));
  assert.ok(appTsx.includes('!canViewEvaluations && <Lock'));
  assert.ok(appTsx.includes('!canViewOps && <Lock'));
  assert.ok(appTsx.includes('!canViewApprovals && <Lock'));
  assert.ok(appTsx.includes("const ProvidersControlCenter = lazy("));
  assert.ok(appTsx.includes("const McpControlCenter = lazy("));
  assert.ok(appTsx.includes("const AgentControlCenter = lazy("));
  assert.ok(appTsx.includes("const MemoryCenter = lazy("));
});

// ── DEF-08: Org-tenant approval assignment fails closed in strict mode ───────

test('DEF-08: HitlWorkspaceService.assign fails closed in strict mode for org tenants without assigneeResolver', async () => {
  const approvalId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const fakeDbManager = {
    isConfigured: () => true,
    getDb: () => ({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: approvalId,
                tenantId: TENANT_A,
                agentRunId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                stepId: 's1',
                mcpApprovalId: null,
                actionType: 'mcp_tool',
                targetRef: 't',
                riskLevel: 'high',
                status: 'pending',
                payloadPreviewRedacted: {},
                argsSha256: 'hash',
                idempotencyKey: 'k1',
                requestedByUser: USER_A_ID,
                decidedByUser: null,
                decisionNote: null,
                decidedAt: null,
                consumedAt: null,
                expiresAt: new Date(Date.now() + 600_000),
                createdAt: new Date(),
                assignedToUserId: null,
                escalationLevel: 0,
                slaDueAt: null,
                sourceType: 'agent',
                sourceRefId: null,
              },
            ],
            orderBy: () => ({
              limit: async () => [],
            }),
          }),
        }),
      }),
    }),
  } as unknown as DatabaseManager;

  const auditService = new AgentAuditService({ dbManager: fakeDbManager, strictMode: true });
  const agentApprovals = new AgentApprovalService({
    dbManager: fakeDbManager,
    auditService,
    strictMode: true,
    defaultTtlSeconds: 600,
  });

  const wsStrictNoResolver = new HitlWorkspaceService({
    dbManager: fakeDbManager,
    agentApprovals,
    mcpPermissions: {} as ConstructorParameters<typeof HitlWorkspaceService>[0]['mcpPermissions'],
    escalationService: {} as ConstructorParameters<typeof HitlWorkspaceService>[0]['escalationService'],
    auditService,
    strictMode: true,
  });

  await assert.rejects(
    () =>
      wsStrictNoResolver.assign({
        targetType: 'approval_request',
        approvalId,
        assignedToUserId: ADMIN_B_ID,
        actor: {
          userId: SUPER_ADMIN_ID,
          role: 'SUPER_ADMIN',
          tenantId: TENANT_A,
          isAgentActor: false,
          requestId: 'req-assign-1',
        },
      }),
    ServiceUnavailableError
  );
});

test('P0 launch blocker: resolveMigrationSqlConfig prefers SQL_ADMIN_* and fails closed in strict mode', () => {
  const withAdmin = resolveMigrationSqlConfig({
    NODE_ENV: 'production',
    APP_ENV: 'staging',
    SQL_HOST: '/cloudsql/sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16',
    SQL_DB_NAME: 'sahar_ai_2_staging',
    SQL_USER: 'sahar_ai_app',
    SQL_PASSWORD: 'runtime-password-placeholder',
    SQL_ADMIN_USER: 'postgres',
    SQL_ADMIN_PASSWORD: 'admin-password-placeholder',
  });
  assert.equal(withAdmin.user, 'postgres');
  assert.equal(withAdmin.password, 'admin-password-placeholder');

  const withFallback = resolveMigrationSqlConfig({
    NODE_ENV: 'production',
    APP_ENV: 'staging',
    SQL_HOST: '/cloudsql/sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16',
    SQL_DB_NAME: 'sahar_ai_2_staging',
    SQL_USER: 'postgres',
    SQL_PASSWORD: 'fallback-password-placeholder',
  });
  assert.equal(withFallback.user, 'postgres');
  assert.equal(withFallback.password, 'fallback-password-placeholder');

  assert.throws(
    () =>
      resolveMigrationSqlConfig({
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SQL_HOST: '/cloudsql/sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16',
        SQL_DB_NAME: 'sahar_ai_2_staging',
        SQL_USER: 'sahar_ai_app',
        SQL_PASSWORD: '',
      }),
    /credential validation failed/i
  );
});
