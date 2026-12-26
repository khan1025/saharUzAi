import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type {
  EvalBaselineRecord,
  EvalConfigRecord,
  EvalCursorPage,
  EvalDatasetItemRecord,
  EvalDatasetRecord,
  EvalDatasetVersionRecord,
  EvalRegressionComparison,
  EvalResultRecord,
  EvalRunRecord,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { DatabaseManager } from '../src/db/index.js';
import { ForbiddenError, ServiceUnavailableError } from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import {
  DEFAULT_EVAL_THRESHOLDS,
  EVAL_METRIC_FORMULAS_VERSION,
  LLM_JUDGE_DISCLAIMER,
  compareEvalRuns,
  computeAnswerOverlapMetrics,
  computeCitationMetrics,
  computeGroundednessMetrics,
  computeMrr,
  computeNdcgAtK,
  computePrecisionAtK,
  computeRecallAtK,
  createEvaluationEngine,
  normalizeAndHashDatasetItems,
  type EvalDatasetExportBundle,
  type EvalJudgeCaller,
  type EvalModelCaller,
} from '../src/services/evaluations/index.js';
import type { KnowledgeAuditSink } from '../src/services/knowledge/index.js';
import {
  REQUIRED_EMBEDDING_DIMENSIONS,
  type EmbeddingProvider,
} from '../src/services/memory/embeddingProvider.js';
import type { RagModelCaller } from '../src/services/rag/index.js';
import {
  AttachmentSecurityService,
  InMemoryAttachmentMetadataRepository,
  InMemoryPrivateStorage,
} from '../src/services/storage/objectStorage.js';
import { UsageTrackerService } from '../src/services/usage/usageTracker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

const SUPER_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const AGENT_A_ID = '66666666-6666-4666-8666-666666666666';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 9).toString('base64');

const TOK_SUPER = 'tok-super-eval-test-0001';
const TOK_USER = 'tok-user-eval-test-0002';
const TOK_AGENT = 'tok-agent-eval-test-0003';

function makeEnv(overrides: Record<string, string> = {}) {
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
    ...overrides,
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
      email: 'user-a@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Regular User',
      isAgentActor: false,
    },
    [TOK_AGENT]: {
      uid: AGENT_A_ID,
      email: 'superadmin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Agent Actor',
      isAgentActor: true,
    },
  };
  return {
    isConfigured: () => true,
    async verifyIdToken(token: string): Promise<VerifiedIdentity> {
      const id = map[token];
      if (!id) throw new Error('Invalid test token');
      return id;
    },
  };
}

function makeSemanticVector(topicIndex: number): number[] {
  const vec = new Array<number>(REQUIRED_EMBEDDING_DIMENSIONS).fill(0);
  const start = (topicIndex * 100) % REQUIRED_EMBEDDING_DIMENSIONS;
  for (let i = 0; i < 64; i++) {
    vec[(start + i) % REQUIRED_EMBEDDING_DIMENSIONS] = 1;
  }
  return vec;
}

class DeterministicTestEmbeddingProvider implements EmbeddingProvider {
  public readonly isConfigured = true;
  public readonly providerName = 'test-eval-mock';
  public readonly modelName = 'gemini-embedding-001';
  public readonly dimensions = REQUIRED_EMBEDDING_DIMENSIONS;

  public async embedText(text: string): Promise<number[] | null> {
    const lower = text.toLowerCase();
    if (lower.includes('delivery') || lower.includes('yetkazib') || lower.includes('shipping')) {
      return makeSemanticVector(1);
    }
    if (lower.includes('refund') || lower.includes('return')) {
      return makeSemanticVector(2);
    }
    return makeSemanticVector(10);
  }

  public getHealth() {
    return {
      ok: true,
      configured: true,
      provider: this.providerName,
      model: this.modelName,
      dimensions: this.dimensions,
      message: 'Deterministic mock embedding provider for tests only',
    };
  }
}

function makeAttachmentService(): AttachmentSecurityService {
  return new AttachmentSecurityService({
    storage: new InMemoryPrivateStorage(),
    metadataRepo: new InMemoryAttachmentMetadataRepository(),
    scanner: {
      mode: 'signature_only',
      scan: async () => ({ status: 'clean' as const, detail: 'mock-clean' }),
      checkHealth: async () => ({ ok: true, configured: true, message: 'mock-healthy' }),
    },
    ownershipVerifier: async () => undefined,
  });
}

async function startServer(deps: {
  evalAuditSink?: KnowledgeAuditSink;
  evalModelCaller?: EvalModelCaller;
  evalJudgeCaller?: EvalJudgeCaller;
  ragModelCaller?: RagModelCaller;
}) {
  const env = makeEnv();
  const appBundle = createApp({
    env,
    tokenVerifier: makeVerifier(),
    attachmentService: makeAttachmentService(),
    embeddingProvider: new DeterministicTestEmbeddingProvider(),
    ...deps,
  });
  const server = http.createServer(appBundle.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function req<T = unknown>(
    method: string,
    urlPath: string,
    token: string,
    opts?: { tenantId?: string; body?: unknown; headers?: Record<string, string> }
  ): Promise<{ status: number; body: T; headers: Headers }> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      ...(opts?.tenantId ? { 'X-Tenant-Id': opts.tenantId } : {}),
      ...(opts?.headers ?? {}),
    };
    if (opts?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed as T, headers: res.headers };
  }

  return {
    baseUrl,
    req,
    appBundle,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// ============================================================================
// 1. Pure Deterministic Metrics & Edge-Case Math
// ============================================================================

test('Phase 6.4 deterministic metrics compute exact Recall@K, Precision@K, MRR, NDCG@K and edge cases', () => {
  assert.equal(computeRecallAtK(['d1', 'd2', 'd3'], ['d1', 'd3'], 2), 0.5);
  assert.equal(computeRecallAtK(['d1', 'd2', 'd3'], ['d1', 'd3'], 3), 1);
  assert.equal(computePrecisionAtK(['d1', 'd2', 'd3'], ['d1', 'd3'], 2), 0.5);
  assert.equal(computePrecisionAtK(['d1'], ['d1', 'd2'], 5), 1);
  assert.equal(computeMrr(['d2', 'd3', 'd1'], ['d1']), Number((1 / 3).toFixed(6)));
  assert.equal(computeMrr(['d2', 'd3'], ['d1']), 0);

  const expectedDcg = 1 / Math.log2(2) + 1 / Math.log2(4);
  const expectedIdcg = 1 / Math.log2(2) + 1 / Math.log2(3);
  assert.equal(
    computeNdcgAtK(['d1', 'dX', 'd2'], ['d1', 'd2'], 3),
    Number((expectedDcg / expectedIdcg).toFixed(6))
  );

  // Deduplication prevents inflated retrieval scores
  assert.equal(computeRecallAtK(['d1', 'd1', 'd1'], ['d1', 'd2'], 3), 0.5);
  assert.equal(computePrecisionAtK(['d1', 'd1'], ['d1', 'd2'], 2), 1);

  // Undefined/empty edge cases (never fake 1.0)
  assert.equal(computeRecallAtK(['d1'], [], 3), null);
  assert.equal(computePrecisionAtK(['d1'], [], 3), null);
  assert.equal(computeMrr(['d1'], []), null);
  assert.equal(computeNdcgAtK(['d1'], [], 3), null);
  assert.equal(computeRecallAtK([], ['d1'], 3), 0);
  assert.equal(computePrecisionAtK([], ['d1'], 3), 0);
  assert.equal(computeRecallAtK(['d1'], ['d1'], 0), 0);
  assert.equal(computePrecisionAtK(['d1'], ['d1'], 0), 0);
  assert.equal(computeNdcgAtK(['d1'], ['d1'], 0), 0);
});

test('Phase 6.4 deterministic citation, overlap, and groundedness metrics detect invalid citations & unsupported claims', () => {
  const cite = computeCitationMetrics({
    citedDocIds: ['doc-1', 'doc-extra'],
    expectedDocIds: ['doc-1', 'doc-2'],
    validHandles: ['[cite:1]'],
    invalidHandles: ['[cite:99]'],
    answerText: 'Standard delivery takes two business days [cite:1]. Express shipping costs extra.',
  });
  assert.equal(cite.citationPrecision, 0.5);
  assert.equal(cite.citationRecall, 0.5);
  assert.equal(cite.citationValidity, 0.5);
  assert.equal(cite.citationCoverage, 0.5);

  const overlap = computeAnswerOverlapMetrics({
    queryText: 'Tashkent delivery time',
    actualText: 'Delivery in Tashkent takes two business days.',
    expectedText: 'Delivery in Tashkent takes two business days!',
  });
  assert.equal(overlap.exactMatch, 1);
  assert.equal(overlap.answerCorrectness, 1);
  // Query content tokens: ['tashkent', 'delivery', 'time']; answer contains 2 of 3
  assert.equal(overlap.answerRelevance, Number((2 / 3).toFixed(6)));

  const grounding = computeGroundednessMetrics({
    answerText:
      'Standard delivery in Tashkent takes two business days. Quantum teleportation guarantees instant planetary shipping.',
    evidenceTexts: ['Standard delivery in Tashkent takes two business days for all orders.'],
    insufficientEvidenceExpected: false,
    insufficientEvidenceActual: false,
  });
  assert.equal(grounding.unsupportedClaimCount, 1);
  assert.equal(grounding.unsupportedClaimRate, 0.5);
  assert.equal(grounding.insufficientEvidenceCorrect, true);

  const abstention = computeGroundednessMetrics({
    answerText: 'Insufficient evidence to answer this question.',
    evidenceTexts: [],
    insufficientEvidenceExpected: true,
    insufficientEvidenceActual: true,
  });
  assert.equal(abstention.groundedness, 1);
  assert.equal(abstention.unsupportedClaimCount, 0);
  assert.equal(abstention.insufficientEvidenceCorrect, true);
});

// ============================================================================
// 2. Canonical Dataset Hashing & Secret Redaction
// ============================================================================

test('Phase 6.4 canonical dataset hashing is invariant to JSONB key reordering and redacts secrets', () => {
  const docId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const a = normalizeAndHashDatasetItems([
    {
      input: { query: 'Delivery?', meta: { b: 2, a: 1 }, apiKey: 'sk-super-secret-value-123456' },
      expectedOutput: { answer: '2 days', extra: { z: true, y: false } },
      expectedCitationDocIds: [docId],
      language: 'en',
      tags: ['shipping', 'fast'],
    },
  ]);
  const b = normalizeAndHashDatasetItems([
    {
      input: { meta: { a: 1, b: 2 }, apiKey: 'sk-super-secret-value-123456', query: 'Delivery?' },
      expectedOutput: { extra: { y: false, z: true }, answer: '2 days' },
      expectedCitationDocIds: [docId],
      language: 'en',
      tags: ['fast', 'shipping'],
    },
  ]);

  assert.equal(a.datasetSha256, b.datasetSha256);
  assert.notEqual(a.items[0]!.inputJson.apiKey, 'sk-super-secret-value-123456');
  assert.match(String(a.items[0]!.inputJson.apiKey), /REDACTED/i);
});

// ============================================================================
// 3. HTTP API: Datasets, RBAC, Tenant Isolation, Export/Import, Archive
// ============================================================================

test('Phase 6.4 datasets enforce RBAC, tenant isolation, immutable versioning, export stripping & import hash check', async () => {
  const srv = await startServer({});
  try {
    const docId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    // Unauthenticated rejected 401
    const unauth = await fetch(`${srv.baseUrl}/api/v1/evaluations/datasets`);
    assert.equal(unauth.status, 401);

    // USER cannot read or mutate evaluations
    const userList = await srv.req('GET', '/api/v1/evaluations/datasets', TOK_USER);
    assert.equal(userList.status, 403);

    // Agent actor (even with verified super-admin email!) cannot escalate or mutate
    const agentCreate = await srv.req('POST', '/api/v1/evaluations/datasets', TOK_AGENT, {
      tenantId: 'tenant-a',
      body: {
        slug: 'agent-blocked',
        name: 'Agent Blocked',
        targetType: 'rag',
        items: [{ input: { query: 'test' } }],
      },
    });
    assert.equal(agentCreate.status, 403);

    // SUPER_ADMIN creates dataset v1 in tenant-a
    const created = await srv.req<{
      dataset: EvalDatasetRecord;
      version: EvalDatasetVersionRecord;
      items: EvalDatasetItemRecord[];
    }>('POST', '/api/v1/evaluations/datasets', TOK_SUPER, {
      tenantId: 'tenant-a',
      body: {
        slug: 'delivery-gold',
        name: 'Delivery Gold Set',
        targetType: 'model',
        items: [
          {
            input: { query: 'How long is delivery?' },
            expectedOutput: { answer: 'Delivery takes two days.' },
            expectedCitationDocIds: [docId],
            language: 'en',
          },
        ],
      },
    });
    assert.equal(created.status, 201);
    const datasetId = created.body.dataset.id;
    const v1Hash = created.body.version.datasetSha256;
    assert.equal(created.body.version.versionNumber, 1);

    // Cross-tenant isolation: querying tenant-a's dataset under tenant-b returns 404
    const crossRead = await srv.req('GET', `/api/v1/evaluations/datasets/${datasetId}`, TOK_SUPER, {
      tenantId: 'tenant-b',
    });
    assert.equal(crossRead.status, 404);

    // Immutable v2 preserves v1 hash and record
    const v2 = await srv.req<{
      dataset: EvalDatasetRecord;
      version: EvalDatasetVersionRecord;
    }>('POST', `/api/v1/evaluations/datasets/${datasetId}/versions`, TOK_SUPER, {
      tenantId: 'tenant-a',
      body: {
        notes: 'Added UZ query',
        items: [
          {
            input: { query: 'How long is delivery?' },
            expectedOutput: { answer: 'Delivery takes two days.' },
            language: 'en',
          },
          {
            input: { query: 'Yetkazib berish qancha vaqt?' },
            expectedOutput: { answer: 'Yetkazib berish ikki kun davom etadi.' },
            language: 'uz',
          },
        ],
      },
    });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.version.versionNumber, 2);
    assert.notEqual(v2.body.version.datasetSha256, v1Hash);

    const versions = await srv.req<{ versions: EvalDatasetVersionRecord[] }>(
      'GET',
      `/api/v1/evaluations/datasets/${datasetId}/versions`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(versions.status, 200);
    assert.equal(versions.body.versions.length, 2);
    assert.ok(versions.body.versions.some((v) => v.versionNumber === 1 && v.datasetSha256 === v1Hash));

    // Export strips tenantId & createdByUserId
    const exported = await srv.req<EvalDatasetExportBundle>(
      'GET',
      `/api/v1/evaluations/datasets/${datasetId}/export`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(exported.status, 200);
    assert.equal('tenantId' in exported.body, false);
    assert.equal('createdByUserId' in exported.body, false);
    assert.equal(exported.body.datasetSha256, v2.body.version.datasetSha256);

    // Import with mismatched SHA-256 fails closed (409)
    const badImport = await srv.req('POST', '/api/v1/evaluations/datasets/import', TOK_SUPER, {
      tenantId: 'tenant-b',
      body: {
        slug: 'imported-bad',
        name: 'Bad Hash Import',
        targetType: 'model',
        expectedSha256: '0'.repeat(64),
        items: exported.body.items,
      },
    });
    assert.equal(badImport.status, 409);

    // Import with matching SHA-256 succeeds into tenant-b
    const goodImport = await srv.req<{ version: EvalDatasetVersionRecord }>(
      'POST',
      '/api/v1/evaluations/datasets/import',
      TOK_SUPER,
      {
        tenantId: 'tenant-b',
        body: {
          slug: 'imported-good',
          name: 'Verified Import',
          targetType: 'model',
          expectedSha256: exported.body.datasetSha256,
          items: exported.body.items,
        },
      }
    );
    assert.equal(goodImport.status, 201);
    assert.equal(goodImport.body.version.datasetSha256, exported.body.datasetSha256);

    // Soft-archive hides from default listing but preserves historical version
    const archived = await srv.req<{ dataset: EvalDatasetRecord }>(
      'DELETE',
      `/api/v1/evaluations/datasets/${datasetId}`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(archived.status, 200);
    assert.ok(archived.body.dataset.archivedAt);

    const activeList = await srv.req<EvalCursorPage<EvalDatasetRecord>>(
      'GET',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(activeList.body.data.length, 0);

    const allList = await srv.req<EvalCursorPage<EvalDatasetRecord>>(
      'GET',
      '/api/v1/evaluations/datasets?includeArchived=true',
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(allList.body.data.length, 1);
  } finally {
    await srv.close();
  }
});

// ============================================================================
// 4. End-to-End Evaluation Run, Baselines, Regression Gates & Idempotency
// ============================================================================

test('Phase 6.4 runs model eval with reproducibility metadata, idempotency, human-only baselines & regression gate', async () => {
  let qualityMode: 'good' | 'degraded' = 'good';
  let modelCallCount = 0;

  const evalModelCaller: EvalModelCaller = async ({ messages }) => {
    modelCallCount++;
    const userMsg = messages.find((m) => m.role === 'user')?.content ?? '';
    const answer =
      qualityMode === 'good'
        ? userMsg.toLowerCase().includes('refund')
          ? 'Refunds are processed within seven business days.'
          : 'Standard delivery takes two business days.'
        : 'Completely unrelated filler response without facts.';
    return {
      text: answer,
      providerSlug: 'test-stub-provider',
      modelId: qualityMode === 'good' ? 'stub-v1' : 'stub-v2-regressed',
      inputTokens: 40,
      outputTokens: 20,
      estimatedCostUsd: 0.002,
    };
  };

  const srv = await startServer({ evalModelCaller });
  try {
    const ds1 = await srv.req<{
      dataset: EvalDatasetRecord;
      version: EvalDatasetVersionRecord;
    }>('POST', '/api/v1/evaluations/datasets', TOK_SUPER, {
      tenantId: 'tenant-a',
      body: {
        slug: 'regression-suite',
        name: 'Regression Suite',
        targetType: 'model',
        items: [
          {
            input: {
              query: 'How long does standard delivery take?',
              evidenceTexts: ['Standard delivery takes two business days.'],
            },
            expectedOutput: { answer: 'Standard delivery takes two business days.' },
          },
          {
            input: {
              query: 'How long do refunds take?',
              evidenceTexts: ['Refunds are processed within seven business days.'],
            },
            expectedOutput: { answer: 'Refunds are processed within seven business days.' },
          },
        ],
      },
    });
    assert.equal(ds1.status, 201);
    const datasetId = ds1.body.dataset.id;

    // Run 1 with Idempotency-Key
    const run1 = await srv.req<{ run: EvalRunRecord; comparison: EvalRegressionComparison | null }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        headers: { 'Idempotency-Key': 'eval-run-key-0001' },
        body: {
          datasetId,
          targetType: 'model',
          targetConfig: { providerSlug: 'test-stub-provider', modelId: 'stub-v1' },
          budgetUsdCap: 1,
        },
      }
    );
    assert.equal(run1.status, 202);
    assert.equal(run1.body.run.status, 'completed');
    assert.equal(run1.body.run.summaryMetricsJson?.deterministic.answerCorrectness, 1);
    assert.equal(run1.body.run.summaryMetricsJson?.judge.enabled, false);
    assert.equal(run1.body.run.reproducibilityJson.engineVersion, '6.4.0');
    assert.equal(
      run1.body.run.reproducibilityJson.metricFormulasVersion,
      EVAL_METRIC_FORMULAS_VERSION
    );
    assert.equal(run1.body.run.reproducibilityJson.datasetSha256, ds1.body.version.datasetSha256);
    assert.equal(run1.body.run.reproducibilityJson.executionBackend, 'dev_memory_simulation');
    assert.equal(modelCallCount, 2);

    // Idempotent replay
    const replay = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        headers: { 'Idempotency-Key': 'eval-run-key-0001' },
        body: {
          datasetId,
          targetType: 'model',
          targetConfig: { providerSlug: 'test-stub-provider', modelId: 'stub-v1' },
          budgetUsdCap: 1,
        },
      }
    );
    assert.equal(replay.status, 202);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(replay.body.run.id, run1.body.run.id);
    assert.equal(modelCallCount, 2);

    // Idempotency conflict returns 409
    const conflict = await srv.req('POST', '/api/v1/evaluations/runs', TOK_SUPER, {
      tenantId: 'tenant-a',
      headers: { 'Idempotency-Key': 'eval-run-key-0001' },
      body: {
        datasetId,
        targetType: 'model',
        targetConfig: { providerSlug: 'test-stub-provider', modelId: 'different-model' },
        budgetUsdCap: 1,
      },
    });
    assert.equal(conflict.status, 409);

    // Agent actor cannot create baseline at service layer OR HTTP layer
    const agentBase = await srv.req('POST', '/api/v1/evaluations/baselines', TOK_AGENT, {
      tenantId: 'tenant-a',
      body: { evalRunId: run1.body.run.id, name: 'Agent Attempt', activate: true },
    });
    assert.equal(agentBase.status, 403);
    await assert.rejects(
      () =>
        srv.appBundle.evalEngine.runner.createBaseline(
          {
            userId: AGENT_A_ID,
            role: 'ADMIN',
            tenantId: 'tenant-a',
            isAgentActor: true,
            requestId: 'agent-base',
          },
          { evalRunId: run1.body.run.id, name: 'Blocked Agent Baseline', activate: true }
        ),
      (err: unknown) => err instanceof ForbiddenError
    );

    // Human creates & activates baseline v1
    const base1 = await srv.req<{ baseline: EvalBaselineRecord }>(
      'POST',
      '/api/v1/evaluations/baselines',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: { evalRunId: run1.body.run.id, name: 'Baseline v1', activate: true },
      }
    );
    assert.equal(base1.status, 201);
    assert.equal(base1.body.baseline.isActive, true);
    assert.equal(base1.body.baseline.versionNumber, 1);

    // Degraded run triggers FAIL gate with autoActivated: false
    qualityMode = 'degraded';
    const run2 = await srv.req<{ run: EvalRunRecord; comparison: EvalRegressionComparison | null }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId,
          targetType: 'model',
          targetConfig: { providerSlug: 'test-stub-provider', modelId: 'stub-v2-regressed' },
          baselineId: base1.body.baseline.id,
          budgetUsdCap: 1,
        },
      }
    );
    assert.equal(run2.status, 202);
    assert.equal(run2.body.run.gateStatus, 'fail');
    assert.equal(run2.body.run.regressionDetected, true);
    assert.ok(run2.body.comparison);
    assert.equal(run2.body.comparison!.autoActivated, false);
    assert.ok(run2.body.comparison!.regressions.some((r) => r.metric === 'answerCorrectness'));

    // Single active baseline invariant
    const base2 = await srv.req<{ baseline: EvalBaselineRecord }>(
      'POST',
      '/api/v1/evaluations/baselines',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: { evalRunId: run2.body.run.id, name: 'Baseline v2', activate: false },
      }
    );
    assert.equal(base2.status, 201);
    assert.equal(base2.body.baseline.versionNumber, 2);
    assert.equal(base2.body.baseline.isActive, false);

    await srv.req(
      'POST',
      `/api/v1/evaluations/baselines/${base2.body.baseline.id}/activate`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    const baselines = await srv.req<{ baselines: EvalBaselineRecord[] }>(
      'GET',
      `/api/v1/evaluations/baselines?datasetId=${datasetId}`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(baselines.body.baselines.filter((b) => b.isActive).length, 1);
    assert.equal(baselines.body.baselines.find((b) => b.isActive)?.id, base2.body.baseline.id);

    // Direct compare across different dataset SHA-256 fails closed (409)
    const ds2 = await srv.req<{ dataset: EvalDatasetRecord }>(
      'POST',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          slug: 'different-hash-suite',
          name: 'Different Hash',
          targetType: 'model',
          items: [{ input: { query: 'Completely different question?' } }],
        },
      }
    );
    const runOther = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: ds2.body.dataset.id,
          targetType: 'model',
          budgetUsdCap: 1,
        },
      }
    );
    const mismatchCompare = await srv.req(
      'POST',
      `/api/v1/evaluations/runs/${runOther.body.run.id}/compare`,
      TOK_SUPER,
      { tenantId: 'tenant-a', body: { baselineRunId: run1.body.run.id } }
    );
    assert.equal(mismatchCompare.status, 409);

    // Report endpoint exposes counts & comparison
    const report = await srv.req<{
      run: EvalRunRecord;
      comparison: EvalRegressionComparison | null;
      resultCounts: { total: number; passed: number; failed: number };
    }>('GET', `/api/v1/evaluations/runs/${run2.body.run.id}/report`, TOK_SUPER, {
      tenantId: 'tenant-a',
    });
    assert.equal(report.status, 200);
    assert.equal(report.body.resultCounts.total, 2);
    assert.ok(report.body.comparison);

    // Warning threshold check
    const warningCmp = compareEvalRuns({
      baselineRun: run1.body.run,
      candidateRun: {
        ...run1.body.run,
        id: '99999999-9999-4999-8999-999999999999',
        summaryMetricsJson: {
          ...run1.body.run.summaryMetricsJson!,
          deterministic: {
            ...run1.body.run.summaryMetricsJson!.deterministic,
            answerCorrectness: 0.93,
          },
        },
      },
      thresholds: DEFAULT_EVAL_THRESHOLDS,
    });
    assert.equal(warningCmp.gateStatus, 'warning');
    assert.equal(warningCmp.autoActivated, false);
  } finally {
    await srv.close();
  }
});

// ============================================================================
// 5. RAG Evaluation (Phase 6.3 Reuse) & Read-Only Agent/Workflow Snapshots
// ============================================================================

test('Phase 6.4 evaluates RAG end-to-end via Phase 6.3 and evaluates agent/workflow snapshots with zero side effects', async () => {
  const ragModelCaller: RagModelCaller = async ({ messages }) => {
    const combined = messages.map((m) => m.content).join('\n');
    const match = combined.match(/\[cite:\d+\]/i);
    const handle = match ? match[0] : '[cite:1]';
    return {
      text: `Standard delivery in Tashkent takes 2 business days ${handle}.`,
      providerSlug: 'test-rag-stub',
      modelId: 'rag-stub-v1',
      routingDecisionId: null,
      switchedViaFallback: false,
      inputTokens: 50,
      outputTokens: 20,
      estimatedCostUsd: 0.001,
    };
  };

  let evalModelCallerCalled = false;
  const evalModelCaller: EvalModelCaller = async () => {
    evalModelCallerCalled = true;
    throw new Error('Model caller must never run for snapshot-only agent/workflow evaluation');
  };

  const srv = await startServer({ ragModelCaller, evalModelCaller });
  try {
    const kbRes = await srv.req<{ base: { id: string } }>(
      'POST',
      '/api/v1/knowledge/bases',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: { name: 'Eval KB', slug: 'eval-kb', visibility: 'tenant' },
      }
    );
    assert.equal(kbRes.status, 201);
    const kbId = kbRes.body.base.id;

    const textContent =
      '# Delivery Policy\nStandard delivery in Tashkent takes 2 business days for all verified customer orders.\n';
    const attRes = await srv.req<{ attachment: { id: string } }>(
      'POST',
      '/api/v1/attachments',
      TOK_SUPER,
      {
        body: {
          filename: 'delivery-policy.md',
          mimeType: 'text/markdown',
          contentBase64: Buffer.from(textContent, 'utf8').toString('base64'),
        },
      }
    );
    assert.equal(attRes.status, 201);

    const docRes = await srv.req<{ document: { id: string }; job: { id: string } }>(
      'POST',
      `/api/v1/knowledge/bases/${kbId}/documents`,
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          attachmentId: attRes.body.attachment.id,
          title: 'Delivery Policy',
          visibility: 'tenant',
        },
      }
    );
    assert.equal(docRes.status, 202);
    const docId = docRes.body.document.id;

    const procRes = await srv.req<{ result: { job: { status: string } } }>(
      'POST',
      `/api/v1/knowledge/jobs/${docRes.body.job.id}/process`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(procRes.status, 200);
    assert.equal(procRes.body.result.job.status, 'completed');

    // RAG Eval Run
    const ragDs = await srv.req<{ dataset: EvalDatasetRecord }>(
      'POST',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          slug: 'rag-eval-ds',
          name: 'RAG Eval Set',
          targetType: 'rag',
          items: [
            {
              input: { query: 'How long is delivery in Tashkent?' },
              expectedOutput: { answer: 'Standard delivery in Tashkent takes 2 business days.' },
              expectedCitationDocIds: [docId],
            },
          ],
        },
      }
    );
    assert.equal(ragDs.status, 201);

    const ragRun = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: ragDs.body.dataset.id,
          targetType: 'rag',
          targetConfig: { kbIds: [kbId], ragMode: 'hybrid' },
          budgetUsdCap: 0.5,
          k: 3,
        },
      }
    );
    assert.equal(ragRun.status, 202);
    assert.equal(ragRun.body.run.status, 'completed');
    assert.equal(ragRun.body.run.summaryMetricsJson?.deterministic.recallAtK, 1);
    assert.equal(ragRun.body.run.summaryMetricsJson?.deterministic.citationValidity, 1);

    // Agent snapshot evaluation: zero model/agent/MCP side effects
    const agentDs = await srv.req<{ dataset: EvalDatasetRecord }>(
      'POST',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          slug: 'agent-snapshot-ds',
          name: 'Agent Snapshot Set',
          targetType: 'agent',
          items: [
            {
              input: {
                query: 'Order status?',
                recordedOutput: {
                  answer: 'Order shipped via courier [cite:1].',
                  retrievedIds: [docId],
                  citedDocIds: [docId],
                  validCitationHandles: ['[cite:1]'],
                  evidenceTexts: ['Order shipped via courier yesterday.'],
                },
              },
              expectedOutput: { answer: 'Order shipped via courier.' },
              expectedCitationDocIds: [docId],
            },
          ],
        },
      }
    );
    const agentRun = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: agentDs.body.dataset.id,
          targetType: 'agent',
          budgetUsdCap: 0.5,
        },
      }
    );
    assert.equal(agentRun.status, 202);
    assert.equal(agentRun.body.run.status, 'completed');
    assert.equal(agentRun.body.run.costUsdTotal, 0);
    assert.equal(evalModelCallerCalled, false);
  } finally {
    await srv.close();
  }
});

// ============================================================================
// 6. Opt-In LLM-as-Judge, Budget Cap, Outage, Cancellation & Strict Mode
// ============================================================================

test('Phase 6.4 keeps LLM-as-Judge disabled by default and attaches disclaimer + prompt hash when opted in', async () => {
  let judgeCalls = 0;
  const evalModelCaller: EvalModelCaller = async () => ({
    text: 'Standard delivery takes two business days.',
    providerSlug: 'test-model',
    modelId: 'm1',
    inputTokens: 30,
    outputTokens: 10,
    estimatedCostUsd: 0.001,
  });
  const evalJudgeCaller: EvalJudgeCaller = async () => {
    judgeCalls++;
    return {
      text: JSON.stringify({
        relevance: 0.95,
        groundedness: 0.9,
        completeness: 0.85,
        hallucinationFlag: false,
        rationale: 'Matches expected policy with apiKey=sk-secret-judge-123456',
      }),
      providerSlug: 'test-judge-stub',
      modelId: 'judge-stub-v1',
      inputTokens: 100,
      outputTokens: 40,
      estimatedCostUsd: 0.005,
    };
  };

  const srv = await startServer({ evalModelCaller, evalJudgeCaller });
  try {
    const ds = await srv.req<{ dataset: EvalDatasetRecord }>(
      'POST',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          slug: 'judge-policy-ds',
          name: 'Judge Policy Set',
          targetType: 'model',
          items: [
            {
              input: { query: 'Delivery time?', evidenceTexts: ['Two business days.'] },
              expectedOutput: { answer: 'Standard delivery takes two business days.' },
            },
          ],
        },
      }
    );

    const cfg = await srv.req<{ config: EvalConfigRecord }>(
      'GET',
      '/api/v1/evaluations/config',
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    assert.equal(cfg.body.config.llmJudgeAllowedByTenant, false);

    // Disabled by default -> 403
    const deniedJudge = await srv.req('POST', '/api/v1/evaluations/runs', TOK_SUPER, {
      tenantId: 'tenant-a',
      body: {
        datasetId: ds.body.dataset.id,
        targetType: 'model',
        judgeEnabled: true,
        budgetUsdCap: 1,
      },
    });
    assert.equal(deniedJudge.status, 403);
    assert.equal(judgeCalls, 0);

    // Agent actor blocked from enabling LLM-as-Judge
    await assert.rejects(
      () =>
        srv.appBundle.evalEngine.runner.updateConfig(
          {
            userId: AGENT_A_ID,
            role: 'ADMIN',
            tenantId: 'tenant-a',
            isAgentActor: true,
            requestId: 'agent-cfg',
          },
          { llmJudgeAllowedByTenant: true }
        ),
      (err: unknown) => err instanceof ForbiddenError
    );

    // Human explicitly enables LLM-as-Judge
    const enable = await srv.req<{ config: EvalConfigRecord }>(
      'PUT',
      '/api/v1/evaluations/config',
      TOK_SUPER,
      { tenantId: 'tenant-a', body: { llmJudgeAllowedByTenant: true } }
    );
    assert.equal(enable.status, 200);
    assert.equal(enable.body.config.llmJudgeAllowedByTenant, true);

    const judgedRun = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: ds.body.dataset.id,
          targetType: 'model',
          judgeEnabled: true,
          judgeModel: 'judge-stub-v1',
          budgetUsdCap: 1,
        },
      }
    );
    assert.equal(judgedRun.status, 202);
    assert.equal(judgeCalls, 1);
    assert.equal(judgedRun.body.run.summaryMetricsJson?.judge.enabled, true);
    assert.equal(judgedRun.body.run.summaryMetricsJson?.judge.disclaimer, LLM_JUDGE_DISCLAIMER);
    assert.equal(judgedRun.body.run.summaryMetricsJson?.judge.avgRelevance, 0.95);
    assert.match(judgedRun.body.run.reproducibilityJson.judgePromptSha256 ?? '', /^[a-f0-9]{64}$/);

    const results = await srv.req<EvalCursorPage<EvalResultRecord>>(
      'GET',
      `/api/v1/evaluations/runs/${judgedRun.body.run.id}/results`,
      TOK_SUPER,
      { tenantId: 'tenant-a' }
    );
    const jMetrics = results.body.data[0]?.judgeMetrics;
    assert.ok(jMetrics);
    assert.equal(jMetrics!.origin, 'llm_judge');
    assert.doesNotMatch(jMetrics!.rationaleRedacted ?? '', /sk-secret-judge-123456/);
  } finally {
    await srv.close();
  }
});

test('Phase 6.4 enforces hard USD/token budget caps and handles provider outages without fake scores', async () => {
  let calls = 0;
  let mode: 'expensive' | 'outage' = 'expensive';
  const evalModelCaller: EvalModelCaller = async () => {
    calls++;
    if (mode === 'outage') {
      throw new ServiceUnavailableError('Upstream provider offline');
    }
    return {
      text: 'Answer text.',
      providerSlug: 'stub',
      modelId: 'expensive-model',
      inputTokens: 500,
      outputTokens: 500,
      estimatedCostUsd: 0.08,
    };
  };

  const srv = await startServer({ evalModelCaller });
  try {
    const ds = await srv.req<{ dataset: EvalDatasetRecord }>(
      'POST',
      '/api/v1/evaluations/datasets',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          slug: 'budget-test-ds',
          name: 'Budget Test',
          targetType: 'model',
          items: [
            { input: { query: 'Q1' }, expectedOutput: { answer: 'Answer text.' } },
            { input: { query: 'Q2' }, expectedOutput: { answer: 'Answer text.' } },
            { input: { query: 'Q3' }, expectedOutput: { answer: 'Answer text.' } },
          ],
        },
      }
    );

    const budgetRun = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: ds.body.dataset.id,
          targetType: 'model',
          budgetUsdCap: 0.1,
          concurrency: 1,
        },
      }
    );
    assert.equal(budgetRun.status, 202);
    assert.equal(budgetRun.body.run.status, 'budget_exceeded');
    assert.ok((budgetRun.body.run.summaryMetricsJson?.skippedBudgetItems ?? 0) >= 1);
    assert.equal(calls, 2);

    mode = 'outage';
    const outageRun = await srv.req<{ run: EvalRunRecord }>(
      'POST',
      '/api/v1/evaluations/runs',
      TOK_SUPER,
      {
        tenantId: 'tenant-a',
        body: {
          datasetId: ds.body.dataset.id,
          targetType: 'model',
          budgetUsdCap: 1,
          concurrency: 2,
        },
      }
    );
    assert.equal(outageRun.status, 202);
    assert.equal(outageRun.body.run.summaryMetricsJson?.errorItems, 3);
    assert.equal(outageRun.body.run.summaryMetricsJson?.passedItems, 0);
    assert.equal(outageRun.body.run.summaryMetricsJson?.deterministic.answerCorrectness, null);
  } finally {
    await srv.close();
  }
});

test('Phase 6.4 supports cancellation, fails closed on audit outage, and rejects strict mode without PG/Redis', async () => {
  let slowCalls = 0;
  const slowCaller: EvalModelCaller = async ({ signal }) => {
    slowCalls++;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, 150);
      signal?.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new Error('Aborted'));
      });
    });
    return {
      text: 'ok',
      providerSlug: 'stub',
      modelId: 'm1',
      inputTokens: 10,
      outputTokens: 5,
      estimatedCostUsd: 0.001,
    };
  };

  const env = makeEnv();
  const dbManager = new DatabaseManager(env.sql);
  const usageTracker = new UsageTrackerService(dbManager, { strictMode: false });
  const engine = createEvaluationEngine({
    dbManager,
    redisManager: null,
    ragService: null,
    modelRouter: null,
    providerRegistry: null,
    usageTracker,
    strictMode: false,
    modelCaller: slowCaller,
  });

  const actor = {
    userId: SUPER_ADMIN_ID,
    role: 'SUPER_ADMIN' as const,
    tenantId: 'tenant-a',
    isAgentActor: false,
    requestId: 'req-cancel',
  };
  const ds = await engine.datasets.createDataset(actor, {
    slug: 'cancel-ds',
    name: 'Cancel DS',
    targetType: 'model',
    items: [
      { input: { query: '1' } },
      { input: { query: '2' } },
      { input: { query: '3' } },
    ],
  });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const cancelledOut = await engine.runner.createAndExecuteRun(actor, {
    datasetId: ds.dataset.id,
    targetType: 'model',
    budgetUsdCap: 1,
    concurrency: 1,
    signal: ac.signal,
  });
  assert.equal(cancelledOut.run.status, 'cancelled');
  assert.ok(slowCalls <= 2);

  // Mandatory audit outage returns 503
  const failingAudit: KnowledgeAuditSink = async () => {
    throw new Error('Audit store unavailable');
  };
  const srvAudit = await startServer({ evalAuditSink: failingAudit });
  try {
    const res = await srvAudit.req('POST', '/api/v1/evaluations/datasets', TOK_SUPER, {
      tenantId: 'tenant-a',
      body: {
        slug: 'audit-fail',
        name: 'Audit Fail',
        targetType: 'model',
        items: [{ input: { query: 'hi' } }],
      },
    });
    assert.equal(res.status, 503);
  } finally {
    await srvAudit.close();
  }

  // Strict mode without PG/Redis fails closed
  const strictEngine = createEvaluationEngine({
    dbManager,
    redisManager: null,
    ragService: null,
    modelRouter: null,
    providerRegistry: null,
    usageTracker,
    strictMode: true,
  });
  await assert.rejects(
    () => strictEngine.datasets.listDatasets(actor, {}),
    (err: unknown) => err instanceof ServiceUnavailableError
  );

  // Migration 0010 static integrity check
  const migPath = path.join(
    REPO_ROOT,
    'services/api/src/db/migrations/0010_phase6_evaluations.sql'
  );
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_datasets/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_dataset_versions/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_dataset_items/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_tenant_configs/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_runs/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_baselines/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS eval_results/);
  assert.match(sql, /llm_judge_allowed_by_tenant BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(sql, /CHECK \(approved_by_is_agent = FALSE\)/);
  assert.match(sql, /ON DELETE RESTRICT/);
  assert.match(sql, /prevent_eval_immutable_mutation/);
  assert.ok(crypto.createHash('sha256').update(sql).digest('hex').length === 64);
});
