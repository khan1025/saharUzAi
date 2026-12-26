import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type {
  AnalyticsAgentsResponse,
  AnalyticsEvaluationsResponse,
  AnalyticsFailuresResponse,
  AnalyticsFiltersResponse,
  AnalyticsHitlResponse,
  AnalyticsMarketplaceResponse,
  AnalyticsMetadataResponse,
  AnalyticsOverviewResponse,
  AnalyticsRagResponse,
  AnalyticsTrendsResponse,
  AnalyticsUsageCostResponse,
  AnalyticsWorkflowsResponse,
  WorkflowDefinition,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { DatabaseManager } from '../src/db/index.js';
import { ServiceUnavailableError, ValidationError } from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import type { AgentAuditSink } from '../src/services/agents/audit.js';
import {
  average,
  hashOperatorId,
  percentile,
  resolveTimeWindow,
} from '../src/services/analytics/stats.js';
import { buildPortableEnvelopeFromWorkflow } from '../src/services/marketplace/index.js';

const SUPER_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_B_ID = '33333333-3333-4333-8333-333333333333';
const TENANT_A = 'tenant-analytics-a';
const TENANT_B = 'tenant-analytics-b';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 11).toString('base64');

const TOK_SUPER = 'tok-super-analytics-0001';
const TOK_USER = 'tok-user-analytics-0002';
const TOK_ADMIN_B = 'tok-super-analytics-b-0003';

function makeEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    APP_ENV: 'local',
    SQL_HOST: '',
    REDIS_HOST: '',
    VAULT_MASTER_KEY: TEST_MASTER_KEY_B64,
    SUPER_ADMIN_EMAILS: 'superadmin@sahar-ai-test.local',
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
      email: 'superadmin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Super Admin',
      isAgentActor: false,
    },
    [TOK_USER]: {
      uid: USER_A_ID,
      email: 'regular-user-private@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Regular User',
      isAgentActor: false,
    },
    [TOK_ADMIN_B]: {
      uid: ADMIN_B_ID,
      email: 'superadmin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Admin B',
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
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

async function apiGet(
  baseUrl: string,
  urlPath: string,
  opts: { token?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; raw: string; json: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'GET',
    headers: {
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const raw = await res.text();
  const json = JSON.parse(raw || '{}') as Record<string, unknown>;
  return { status: res.status, raw, json };
}

function makeSimpleWorkflowDef(): WorkflowDefinition {
  return {
    schemaVersion: 1,
    nodes: [
      { id: 'start', type: 'trigger', label: 'Start', position: { x: 0, y: 0 }, config: { triggerType: 'manual' } },
      {
        id: 't1',
        type: 'transform_template',
        label: 'Transform',
        position: { x: 200, y: 0 },
        config: { mappings: [{ targetKey: 'out', template: 'ok {{input.x}}' }] },
        idempotent: true,
      },
      { id: 'end', type: 'end', label: 'End', position: { x: 400, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 't1' },
      { id: 'e2', source: 't1', target: 'end' },
    ],
  };
}

test('Phase 6.7: Pure UTC window, percentile, and pseudonymization helpers', () => {
  const now = new Date('2026-12-24T12:00:00.000Z');
  const w24 = resolveTimeWindow({ preset: '24h', now });
  assert.equal(w24.timezone, 'UTC');
  assert.equal(w24.bucketGranularity, 'hour');

  const w30 = resolveTimeWindow({ preset: '30d', now });
  assert.equal(w30.bucketGranularity, 'day');

  // >90d rejected
  assert.throws(
    () =>
      resolveTimeWindow({
        preset: 'custom',
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-06-01T00:00:00.000Z',
        now,
      }),
    (err: unknown) => err instanceof ValidationError
  );

  // from > to rejected
  assert.throws(
    () =>
      resolveTimeWindow({
        preset: 'custom',
        from: '2026-12-25T00:00:00.000Z',
        to: '2026-12-24T00:00:00.000Z',
        now,
      }),
    (err: unknown) => err instanceof ValidationError
  );

  assert.equal(average([]), null);
  assert.equal(percentile([], 95), null);
  assert.equal(percentile([100, 200, 300, 400, 500], 95), 500);
  assert.equal(percentile([100, 200, 300, 400, 500], 50), 300);

  const h1 = hashOperatorId(TENANT_A, SUPER_ADMIN_ID);
  const h2 = hashOperatorId(TENANT_B, SUPER_ADMIN_ID);
  assert(h1.startsWith('op_'));
  assert.notEqual(h1, h2, 'Operator pseudonyms must be tenant-scoped');
  assert(!h1.includes(SUPER_ADMIN_ID));
});

test('Phase 6.7: Empty dataset returns null (never fabricated zero) for unavailable metrics', async () => {
  await withServer({}, async (baseUrl) => {
    const ovRes = await apiGet(baseUrl, '/api/v1/analytics/overview', {
      token: TOK_SUPER,
      headers: { 'X-Tenant-Id': 'tenant-completely-empty' },
    });
    assert.equal(ovRes.status, 200);
    const ov = ovRes.json as unknown as AnalyticsOverviewResponse;

    assert.equal(ov.totals.executionsTotal, 0);
    assert.equal(ov.rates.workflowSuccessRate.value, null);
    assert.equal(ov.rates.workflowSuccessRate.availability, 'unavailable');
    assert.equal(ov.rates.agentSuccessRate.value, null);
    assert.equal(ov.duration.avgDurationMs.value, null);
    assert.equal(ov.duration.p50DurationMs.value, null);
    assert.equal(ov.duration.p95DurationMs.value, null);
    assert.equal(ov.usage.estimatedCostUsd.value, null);
    assert.equal(ov.usage.costTrustStatus, 'unavailable');
    assert.equal(ov.evaluations.latestRecallAtK.value, null);
    assert.equal(ov.evaluations.latestMrr.value, null);
    assert.equal(ov.evaluations.latestNdcgAtK.value, null);
    assert.equal(ov.rag.avgLatencyMs.value, null);
    assert.equal(ov.rag.insufficientEvidenceRate.value, null);

    // Date range validation via HTTP
    const badRange = await apiGet(
      baseUrl,
      '/api/v1/analytics/overview?preset=custom&from=2025-01-01T00:00:00Z&to=2026-01-01T00:00:00Z',
      { token: TOK_SUPER }
    );
    assert.equal(badRange.status, 400);
  });
});

test('Phase 6.7: End-to-end deterministic aggregates across all domains with privacy & read-only guarantees', async () => {
  await withServer({}, async (baseUrl, bundle) => {
    const superActor = {
      userId: SUPER_ADMIN_ID,
      role: 'SUPER_ADMIN' as const,
      tenantId: TENANT_A,
      isAgentActor: false,
      requestId: 'seed-req',
    };

    // Seed Workflow + Runs (1 completed, 1 failed)
    const wfCreated = await bundle.workflowEngine.registry.createWorkflow(superActor, {
      slug: 'analytics-wf-demo',
      name: 'Analytics Demo Workflow',
      definition: makeSimpleWorkflowDef(),
    });
    const wfPublished = await bundle.workflowEngine.registry.publishWorkflowVersion(
      superActor,
      wfCreated.workflow.id,
      wfCreated.version.id
    );
    assert(wfPublished.workflow.activeVersionId);

    const run1 = await bundle.workflowEngine.store.createRun({
      tenantId: TENANT_A,
      workflowId: wfCreated.workflow.id,
      workflowVersionId: wfCreated.version.id,
      workflowVersionNumber: wfCreated.version.versionNumber,
      definitionSha256: wfCreated.version.definitionSha256,
      triggerType: 'manual',
      triggerEventId: null,
      idempotencyKey: 'an-run-1',
      initiatedByUserId: SUPER_ADMIN_ID,
      initiatedByRole: 'SUPER_ADMIN',
      inputJson: { secretPrompt: 'DO_NOT_LEAK_PROMPT_12345' },
      maxDurationMs: 60_000,
      budgetUsdCap: null,
    });
    const t0 = new Date(Date.now() - 5_000);
    const t1 = new Date(t0.getTime() + 1_200);
    await bundle.workflowEngine.store.updateRun(TENANT_A, run1.id, {
      status: 'completed',
      startedAt: t0.toISOString(),
      completedAt: t1.toISOString(),
    });

    const run2 = await bundle.workflowEngine.store.createRun({
      tenantId: TENANT_A,
      workflowId: wfCreated.workflow.id,
      workflowVersionId: wfCreated.version.id,
      workflowVersionNumber: wfCreated.version.versionNumber,
      definitionSha256: wfCreated.version.definitionSha256,
      triggerType: 'manual',
      triggerEventId: null,
      idempotencyKey: 'an-run-2',
      initiatedByUserId: SUPER_ADMIN_ID,
      initiatedByRole: 'SUPER_ADMIN',
      inputJson: { secretPrompt: 'DO_NOT_LEAK_PROMPT_67890' },
      maxDurationMs: 60_000,
      budgetUsdCap: null,
    });
    await bundle.workflowEngine.store.updateRun(TENANT_A, run2.id, {
      status: 'failed',
      errorCode: 'NODE_TIMEOUT',
      startedAt: t0.toISOString(),
      completedAt: new Date(t0.getTime() + 3_000).toISOString(),
    });

    // Seed Agent run + usage ledger (provider_reported + unavailable unpriced)
    const agRun = await bundle.agentEngine.checkpoints.createRun({
      tenantId: TENANT_A,
      ownerId: SUPER_ADMIN_ID,
      agentSlug: 'research',
      goal: 'PRIVATE_AGENT_GOAL_SECRET',
      budgets: {
        maxSteps: 5,
        maxDurationMs: 60_000,
        maxInputTokens: 10000,
        maxOutputTokens: 10000,
        maxTotalTokens: 20000,
        maxCostUsd: 1,
        maxSubAgents: 1,
        maxDelegationDepth: 1,
        maxRetriesPerIdempotentStep: 1,
        requireVerifiedPricingForAutoRun: false,
      },
      deadlineAt: new Date(Date.now() + 60_000),
      conversationId: null,
      agentDefinitionId: null,
      agentVersionId: null,
      parentRunId: null,
      rootRunId: null,
      delegationDepth: 0,
      idempotencyKey: 'an-ag-1',
    });
    await bundle.agentEngine.checkpoints.updateRun(agRun.id, {
      status: 'completed',
      startedAt: t0,
      finishedAt: new Date(t0.getTime() + 800),
    });

    await bundle.agentEngine.budgetManager.recordModelUsage({
      tenantId: TENANT_A,
      runId: agRun.id,
      userId: SUPER_ADMIN_ID,
      providerSlug: 'gemini',
      modelId: 'gemini-2.5-flash',
      usage: {
        inputTokens: 500,
        outputTokens: 200,
        cachedInputTokens: 0,
        totalTokens: 700,
        estimatedCostUsd: null,
        actualCostUsd: 0.0125,
        costSource: 'provider_reported',
      },
    });
    await bundle.agentEngine.budgetManager.recordModelUsage({
      tenantId: TENANT_A,
      runId: agRun.id,
      userId: SUPER_ADMIN_ID,
      providerSlug: 'custom',
      modelId: 'local-unpriced',
      usage: {
        inputTokens: 100,
        outputTokens: 50,
        cachedInputTokens: 0,
        totalTokens: 150,
        estimatedCostUsd: null,
        actualCostUsd: null,
        costSource: 'unavailable',
      },
    });

    // Seed Marketplace import + rejected package
    const goodEnv = buildPortableEnvelopeFromWorkflow({
      slug: 'an-mkt-good',
      name: 'Analytics Mkt Good',
      summary: 'Good template',
      category: 'operations',
      versionSemver: '1.0.0',
      authorLabel: 'QA',
      tags: ['qa'],
      workflowDefinition: makeSimpleWorkflowDef(),
      sourceType: 'internal_template',
      sourceLabel: 'QA',
      exportedAt: '2026-12-01T00:00:00.000Z',
    });
    await bundle.marketplaceEngine.service.importTemplate(superActor, {
      packageEnvelope: goodEnv,
    });
    await bundle.marketplaceEngine.service.importTemplate(superActor, {
      packageEnvelope: { ...goodEnv, packageSha256: '0'.repeat(64) },
    }).catch(() => {});

    // Seed Approval request
    await bundle.agentEngine.approvals.requestApproval({
      tenantId: TENANT_A,
      agentRunId: agRun.id,
      stepId: 'step-1',
      requestedByUserId: SUPER_ADMIN_ID,
      requestedByRole: 'SUPER_ADMIN',
      actionType: 'mcp_tool',
      targetRef: 'crm.update',
      payload: { secret: 'DO_NOT_LEAK_ARGS' },
      idempotencyKey: 'an-appr-1',
      riskLevel: 'high',
      sourceType: 'agent',
    });

    // Snapshot workflow count before analytics reads
    const wfCountBefore = (
      await bundle.workflowEngine.store.listWorkflows({ tenantId: TENANT_A, includeArchived: true })
    ).data.length;

    const headersA = { 'X-Tenant-Id': TENANT_A };

    // 1. Overview
    const ovRes = await apiGet(baseUrl, '/api/v1/analytics/overview?preset=7d', {
      token: TOK_SUPER,
      headers: headersA,
    });
    assert.equal(ovRes.status, 200);
    const ov = ovRes.json as unknown as AnalyticsOverviewResponse;
    assert.equal(ov.totals.workflowRunsTotal, 2);
    assert.equal(ov.totals.agentRunsTotal, 1);
    assert.equal(ov.rates.workflowSuccessRate.value, 0.5);
    assert.equal(ov.rates.agentSuccessRate.value, 1);
    assert.equal(ov.totals.pendingApprovals, 1);
    assert.equal(ov.usage.providerReportedCostUsd.value, 0.0125);
    assert.equal(ov.usage.unpricedCalls, 1);
    assert.equal(ov.usage.costTrustStatus, 'partial');
    assert.equal(ov.marketplace.importsCount, 1);
    assert.equal(ov.marketplace.validationFailuresCount, 1);
    assert(!ovRes.raw.includes('DO_NOT_LEAK_PROMPT_12345'), 'No raw workflow prompt leakage');
    assert(!ovRes.raw.includes('PRIVATE_AGENT_GOAL_SECRET'), 'No raw agent goal leakage');
    assert(!ovRes.raw.includes('DO_NOT_LEAK_ARGS'), 'No raw approval args leakage');

    // 2. Workflows with pagination
    const wfRes = await apiGet(baseUrl, '/api/v1/analytics/workflows?preset=7d&limit=1&offset=0', {
      token: TOK_SUPER,
      headers: headersA,
    });
    assert.equal(wfRes.status, 200);
    const wfAn = wfRes.json as unknown as AnalyticsWorkflowsResponse;
    assert.equal(wfAn.summary.runsTotal, 2);
    assert.equal(wfAn.failureCategories[0]?.code, 'NODE_TIMEOUT');
    assert.equal(wfAn.byWorkflow.length, 1);
    assert.equal(wfAn.page.limit, 1);

    // 3. Agents
    const agRes = await apiGet(baseUrl, '/api/v1/analytics/agents?preset=7d', {
      token: TOK_SUPER,
      headers: headersA,
    });
    assert.equal(agRes.status, 200);
    assert.equal((agRes.json as unknown as AnalyticsAgentsResponse).summary.runsTotal, 1);

    // 4. Usage & Cost (zero double counting)
    const ucRes = await apiGet(baseUrl, '/api/v1/analytics/usage-cost?preset=7d&groupBy=provider', {
      token: TOK_SUPER,
      headers: headersA,
    });
    assert.equal(ucRes.status, 200);
    const uc = ucRes.json as unknown as AnalyticsUsageCostResponse;
    assert.equal(uc.deduplicationStrategy, 'separate_ledgers_no_double_counting');
    assert.equal(uc.totals.agentLedgerCalls, 2);
    assert.equal(uc.totals.combinedTrustedCostUsd.value, 0.0125);
    assert.equal(uc.totals.unpricedCalls, 1);

    // 5. Trends (24h uses hourly UTC buckets)
    const trRes = await apiGet(baseUrl, '/api/v1/analytics/trends?preset=24h', {
      token: TOK_SUPER,
      headers: headersA,
    });
    assert.equal(trRes.status, 200);
    const tr = trRes.json as unknown as AnalyticsTrendsResponse;
    assert.equal(tr.window.bucketGranularity, 'hour');
    assert.equal(tr.includesCost, true);

    // 6. Evaluations, RAG, HITL, Marketplace, Failures, Filters, Metadata
    const evRes = await apiGet(baseUrl, '/api/v1/analytics/evaluations?preset=7d', { token: TOK_SUPER, headers: headersA });
    assert.equal(evRes.status, 200);
    assert.equal((evRes.json as unknown as AnalyticsEvaluationsResponse).summary.avgRecallAtK.value, null);

    const ragRes = await apiGet(baseUrl, '/api/v1/analytics/rag?preset=7d', { token: TOK_SUPER, headers: headersA });
    assert.equal(ragRes.status, 200);
    assert.equal((ragRes.json as unknown as AnalyticsRagResponse).rag.avgLatencyMs.value, null);

    const hitlRes = await apiGet(baseUrl, '/api/v1/analytics/hitl?preset=7d', { token: TOK_SUPER, headers: headersA });
    assert.equal(hitlRes.status, 200);
    assert.equal((hitlRes.json as unknown as AnalyticsHitlResponse).summary.pendingCount, 1);
    assert(!hitlRes.raw.includes(SUPER_ADMIN_ID), 'Raw admin UUID must not appear in HITL analytics');

    const mktRes = await apiGet(baseUrl, '/api/v1/analytics/marketplace?preset=7d', { token: TOK_SUPER, headers: headersA });
    assert.equal(mktRes.status, 200);
    const mkt = mktRes.json as unknown as AnalyticsMarketplaceResponse;
    assert.equal(mkt.summary.importsTotal, 1);
    assert.equal(mkt.summary.validationFailuresTotal, 1);

    const failRes = await apiGet(baseUrl, '/api/v1/analytics/failures?preset=7d&domain=workflow', { token: TOK_SUPER, headers: headersA });
    assert.equal(failRes.status, 200);
    assert.equal((failRes.json as unknown as AnalyticsFailuresResponse).totalFailures, 1);

    const fltRes = await apiGet(baseUrl, '/api/v1/analytics/filters', { token: TOK_SUPER, headers: headersA });
    assert.equal(fltRes.status, 200);
    assert((fltRes.json as unknown as AnalyticsFiltersResponse).workflows.length >= 1);

    const metaRes = await apiGet(baseUrl, '/api/v1/analytics/metadata', { token: TOK_SUPER, headers: headersA });
    assert.equal(metaRes.status, 200);
    assert.equal((metaRes.json as unknown as AnalyticsMetadataResponse).readOnly, true);

    // Cross-tenant isolation: Tenant B sees zero of Tenant A's data
    const crossRes = await apiGet(baseUrl, '/api/v1/analytics/overview?preset=7d', {
      token: TOK_ADMIN_B,
      headers: { 'X-Tenant-Id': TENANT_B },
    });
    assert.equal(crossRes.status, 200);
    assert.equal((crossRes.json as unknown as AnalyticsOverviewResponse).totals.workflowRunsTotal, 0);
    assert.equal((crossRes.json as unknown as AnalyticsOverviewResponse).totals.agentRunsTotal, 0);

    // Read-only invariant: workflow count unchanged
    const wfCountAfter = (
      await bundle.workflowEngine.store.listWorkflows({ tenantId: TENANT_A, includeArchived: true })
    ).data.length;
    assert.equal(wfCountAfter, wfCountBefore);
  });
});

test('Phase 6.7: Enforces auth (401), USER RBAC denial (403), cross-tenant spoof denial (403), and OPERATOR scoping', async () => {
  await withServer({}, async (baseUrl, bundle) => {
    // Unauthenticated -> 401
    const unauth = await apiGet(baseUrl, '/api/v1/analytics/overview');
    assert.equal(unauth.status, 401);

    // USER denied on ALL endpoints -> 403
    for (const p of [
      '/overview',
      '/trends',
      '/workflows',
      '/agents',
      '/evaluations',
      '/rag',
      '/hitl',
      '/marketplace',
      '/usage-cost',
      '/failures',
      '/filters',
      '/metadata',
    ]) {
      const r = await apiGet(baseUrl, `/api/v1/analytics${p}`, { token: TOK_USER });
      assert.equal(r.status, 403, `USER must be denied on ${p}`);
    }

    // Non-SUPER_ADMIN cannot spoof X-Tenant-Id -> 403
    const spoof = await apiGet(baseUrl, '/api/v1/analytics/workflows', {
      token: TOK_USER,
      headers: { 'X-Tenant-Id': TENANT_A },
    });
    assert.equal(spoof.status, 403);

    // Service-level OPERATOR scoping: cost omitted on trends, operatorActivity null on HITL
    const opActor = {
      userId: USER_A_ID,
      role: 'OPERATOR' as const,
      tenantId: TENANT_A,
      isAgentActor: false,
    };
    const opTrends = await bundle.analyticsEngine.service.getTrends(opActor, { preset: '7d' });
    assert.equal(opTrends.includesCost, false);
    assert(opTrends.series.every((pt) => pt.estimatedCostUsd === undefined));

    const opHitl = await bundle.analyticsEngine.service.getHitlAnalytics(opActor, { preset: '7d' });
    assert.equal(opHitl.operatorActivity, null);
  });
});

test('Phase 6.7: Strict mode fails closed (503) and mandatory audit outage blocks analytics read (503)', async () => {
  const failingAuditSink: AgentAuditSink = async () => {
    throw new Error('simulated audit outage');
  };
  await withServer({ analyticsAuditSink: failingAuditSink }, async (baseUrl, bundle) => {
    const res = await apiGet(baseUrl, '/api/v1/analytics/overview', { token: TOK_SUPER });
    assert.equal(res.status, 503);

    // Strict mode without DB rejects with 503
    const strictBundle = createApp({
      env: makeEnv(),
      tokenVerifier: makeVerifier(),
      dbManager: new DatabaseManager({
        host: '',
        port: 5432,
        database: 'sahar_ai_test',
        user: 'test',
        password: '',
        ssl: false,
        isUnixSocket: false,
      }),
    });
    // Instantiate strict analytics service directly to verify fail-closed guard
    const { EnterpriseAnalyticsService } = await import('../src/services/analytics/analyticsService.js');
    const strictSvc = new EnterpriseAnalyticsService({
      dbManager: strictBundle.dbManager,
      agentEngine: strictBundle.agentEngine,
      workflowEngine: strictBundle.workflowEngine,
      evalEngine: strictBundle.evalEngine,
      knowledgeEngine: strictBundle.knowledgeEngine,
      ragEngine: strictBundle.ragEngine,
      marketplaceEngine: strictBundle.marketplaceEngine,
      mcpEngine: strictBundle.mcpEngine,
      usageTracker: strictBundle.usageTracker,
      auditService: bundle.agentEngine.auditService,
      strictMode: true,
    });
    await assert.rejects(
      async () => {
        await strictSvc.getOverview(
          { userId: SUPER_ADMIN_ID, role: 'SUPER_ADMIN', tenantId: TENANT_A, isAgentActor: false },
          { preset: '7d' }
        );
      },
      (err: unknown) => err instanceof ServiceUnavailableError
    );
  });
});
