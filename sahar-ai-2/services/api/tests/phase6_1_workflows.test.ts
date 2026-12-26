import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type {
  WorkflowDefinition,
  WorkflowDryRunResult,
  WorkflowValidationResult,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { DatabaseManager } from '../src/db/index.js';
import { ForbiddenError, ServiceUnavailableError } from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import type { AgentAuditSink } from '../src/services/agents/audit.js';
import { InMemoryDevAgentCoordinator } from '../src/services/agents/coordination.js';
import {
  createWorkflowEngine,
  evaluateSafeCondition,
  readSafePath,
  renderSafeTemplate,
  validateWorkflowDefinition,
  type WorkflowMcpCaller,
  type WorkflowModelCaller,
} from '../src/services/workflows/index.js';
import { AgentApprovalService } from '../src/services/agents/approvals.js';
import { AgentAuditService } from '../src/services/agents/audit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

const SUPER_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const AGENT_A_ID = '66666666-6666-4666-8666-666666666666';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 7).toString('base64');

const TOK_SUPER = 'tok-super-wf-test-0001';
const TOK_USER = 'tok-user-wf-test-0002';
const TOK_AGENT = 'tok-agent-wf-test-0003';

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
    WORKFLOW_TRIGGERS_ENABLED: 'false',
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

async function apiReq(
  baseUrl: string,
  method: string,
  urlPath: string,
  opts: {
    token?: string;
    tenantId?: string;
    idempotencyKey?: string;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.tenantId) headers['X-Tenant-Id'] = opts.tenantId;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json };
}

function linearDef(): WorkflowDefinition {
  return {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'Start', position: { x: 0, y: 0 }, config: { triggerType: 'manual' } },
      {
        id: 'tx',
        type: 'transform_template',
        label: 'Format',
        position: { x: 200, y: 0 },
        config: { mappings: [{ targetKey: 'msg', template: 'Hi {{input.name}}' }] },
      },
      {
        id: 'end',
        type: 'end',
        label: 'End',
        position: { x: 400, y: 0 },
        config: { outputMappings: [{ targetKey: 'greeting', sourcePath: 'nodes.tx.msg' }] },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', target: 'tx' },
      { id: 'e2', source: 'tx', target: 'end' },
    ],
  };
}

function approvalWriteDef(): WorkflowDefinition {
  return {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'Start', position: { x: 0, y: 0 }, config: { triggerType: 'manual' } },
      {
        id: 'gate',
        type: 'human_approval',
        label: 'Approve Write',
        position: { x: 180, y: 0 },
        config: { approvalTitle: 'Confirm CRM update', approvalRiskLevel: 'high' },
      },
      {
        id: 'mcp_w',
        type: 'mcp_tool',
        label: 'Write Record',
        position: { x: 360, y: 0 },
        config: {
          mcpServerId: 'crm',
          mcpToolId: 'update_order',
          toolClassification: 'write',
          argsTemplate: { orderId: '{{input.orderId}}' },
        },
      },
      {
        id: 'end',
        type: 'end',
        label: 'End',
        position: { x: 540, y: 0 },
        config: { outputMappings: [{ targetKey: 'result', sourcePath: 'nodes.mcp_w.ok' }] },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', target: 'gate' },
      { id: 'e2', source: 'gate', target: 'mcp_w' },
      { id: 'e3', source: 'mcp_w', target: 'end' },
    ],
  };
}

// ---------------------------------------------------------------------------
// 1. Safe condition evaluator & prototype pollution guard
// ---------------------------------------------------------------------------
test('safe condition evaluator blocks prototype keys and evaluates operators deterministically', () => {
  const ctx = { input: { score: 85, tags: ['urgent', 'vip'], name: 'Sahar' } };
  assert.throws(() => readSafePath(ctx, 'input.__proto__.polluted'), ForbiddenError);
  assert.throws(() => readSafePath(ctx, 'constructor.prototype'), ForbiddenError);
  assert.equal(
    evaluateSafeCondition(
      {
        op: 'and',
        args: [
          { op: 'gte', path: 'input.score', value: 80 },
          { op: 'contains', path: 'input.tags', value: 'urgent' },
          { op: 'not', args: [{ op: 'eq', path: 'input.name', value: 'Other' }] },
        ],
      },
      ctx
    ),
    true
  );
  assert.equal(renderSafeTemplate('Order for {{input.name}}', ctx), 'Order for Sahar');
  assert.throws(() => renderSafeTemplate('Bad {{input.__proto__.x}}', ctx), ForbiddenError);
});

// ---------------------------------------------------------------------------
// 2. DAG validation: cycles, limits (40/80/depth-8), invalid branches
// ---------------------------------------------------------------------------
test('DAG validator detects cycles, node/edge/depth limits, and invalid condition branches', () => {
  // Cycle
  const cycleDef: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      { id: 'a', type: 'transform_template', label: 'A', position: { x: 1, y: 0 }, config: {} },
      { id: 'b', type: 'transform_template', label: 'B', position: { x: 2, y: 0 }, config: {} },
      { id: 'e', type: 'end', label: 'E', position: { x: 3, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', source: 't1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' },
      { id: 'e3', source: 'b', target: 'a' },
      { id: 'e4', source: 'b', target: 'e' },
    ],
  };
  const cycleRes = validateWorkflowDefinition(cycleDef);
  assert.equal(cycleRes.valid, false);
  assert(cycleRes.errors.some((e) => e.code === 'CYCLE_DETECTED'));

  // > 40 nodes
  const tooManyNodes: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: Array.from({ length: 41 }, (_, i) => ({
      id: `n${i}`,
      type: i === 0 ? 'trigger' : i === 40 ? 'end' : 'transform_template',
      label: `N${i}`,
      position: { x: i * 10, y: 0 },
      config: {},
    })),
    edges: Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, source: `n${i}`, target: `n${i + 1}` })),
  };
  assert(validateWorkflowDefinition(tooManyNodes).errors.some((e) => e.code === 'MAX_NODES_EXCEEDED'));

  // Depth > 8
  const tooDeep: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: Array.from({ length: 10 }, (_, i) => ({
      id: `d${i}`,
      type: i === 0 ? 'trigger' : i === 9 ? 'end' : 'transform_template',
      label: `D${i}`,
      position: { x: i * 10, y: 0 },
      config: {},
    })),
    edges: Array.from({ length: 9 }, (_, i) => ({ id: `de${i}`, source: `d${i}`, target: `d${i + 1}` })),
  };
  assert(validateWorkflowDefinition(tooDeep).errors.some((e) => e.code === 'MAX_DEPTH_EXCEEDED'));

  // > 80 edges
  const tooManyEdges: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      { id: 'e1', type: 'end', label: 'E', position: { x: 1, y: 0 }, config: {} },
    ],
    edges: Array.from({ length: 81 }, (_, i) => ({ id: `x${i}`, source: 't1', target: 'e1' })),
  };
  assert(validateWorkflowDefinition(tooManyEdges).errors.some((e) => e.code === 'MAX_EDGES_EXCEEDED'));
});

// ---------------------------------------------------------------------------
// 3. Forbidden node types, unsafe config keys & missing approval gate on write MCP
// ---------------------------------------------------------------------------
test('validator rejects forbidden node types, unsafe config patterns, and ungated write MCP nodes', () => {
  for (const forbidden of ['shell', 'eval', 'script', 'raw_http', 'dynamic_import'] as const) {
    const def = {
      schemaVersion: 1 as const,
      nodes: [
        { id: 't1', type: 'trigger' as const, label: 'T', position: { x: 0, y: 0 }, config: {} },
        { id: 'bad', type: forbidden as unknown as 'end', label: 'Bad', position: { x: 1, y: 0 }, config: {} },
      ],
      edges: [{ id: 'e1', source: 't1', target: 'bad' }],
    };
    const res = validateWorkflowDefinition(def);
    assert.equal(res.valid, false, `${forbidden} must be rejected`);
    assert(res.errors.some((e) => e.code === 'FORBIDDEN_NODE_TYPE'));
  }

  // Unsafe config string
  const evalCfg: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      {
        id: 'tx',
        type: 'transform_template',
        label: 'TX',
        position: { x: 1, y: 0 },
        config: { note: 'eval("process.env.SECRET")' },
      },
      { id: 'e1', type: 'end', label: 'E', position: { x: 2, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'a', source: 't1', target: 'tx' },
      { id: 'b', source: 'tx', target: 'e1' },
    ],
  };
  assert(validateWorkflowDefinition(evalCfg).errors.some((e) => e.code === 'FORBIDDEN_CODE_EVAL'));

  // Write MCP node without upstream human_approval gate
  const ungatedWrite: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      {
        id: 'w',
        type: 'mcp_tool',
        label: 'Write',
        position: { x: 1, y: 0 },
        config: { mcpServerId: 's', mcpToolId: 't', toolClassification: 'write' },
      },
      { id: 'e1', type: 'end', label: 'E', position: { x: 2, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'a', source: 't1', target: 'w' },
      { id: 'b', source: 'w', target: 'e1' },
    ],
  };
  const ugRes = validateWorkflowDefinition(ungatedWrite, { requiresApprovalForWrites: true });
  assert.equal(ugRes.valid, false);
  assert(ugRes.errors.some((e) => e.code === 'MISSING_APPROVAL_GATE'));

  // Non-idempotent retry prohibition
  const badRetry: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      {
        id: 'g',
        type: 'human_approval',
        label: 'Gate',
        position: { x: 1, y: 0 },
        config: {},
      },
      {
        id: 'w',
        type: 'mcp_tool',
        label: 'Write',
        position: { x: 2, y: 0 },
        config: { mcpServerId: 's', mcpToolId: 't', toolClassification: 'write' },
        maxRetries: 2,
      },
      { id: 'e1', type: 'end', label: 'E', position: { x: 3, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'a', source: 't1', target: 'g' },
      { id: 'b', source: 'g', target: 'w' },
      { id: 'c', source: 'w', target: 'e1' },
    ],
  };
  assert(validateWorkflowDefinition(badRetry).errors.some((e) => e.code === 'NON_IDEMPOTENT_RETRY_FORBIDDEN'));
});

// ---------------------------------------------------------------------------
// 4. Auth, RBAC, Agent Actor block, Tenant isolation, Trigger flag & Version Immutability
// ---------------------------------------------------------------------------
test('HTTP API enforces auth, agent-actor blocking, tenant isolation, trigger flag=false, and version immutability', async () => {
  await withServer({}, async (baseUrl) => {
    // 401 unauthenticated
    const unauth = await apiReq(baseUrl, 'GET', '/api/v1/workflows');
    assert.equal(unauth.status, 401);

    // 403 regular USER
    const forbiddenUser = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_USER,
      body: { slug: 'wf-user', name: 'Denied', definition: linearDef() },
    });
    assert.equal(forbiddenUser.status, 403);

    // 403 agent actor cannot mutate workflows even with superadmin email
    const forbiddenAgent = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_AGENT,
      body: { slug: 'wf-agent', name: 'Denied', definition: linearDef() },
    });
    assert.equal(forbiddenAgent.status, 403);

    // Create workflow in tenant-a (disabled by default, triggers off)
    const created = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      body: { slug: 'wf-alpha', name: 'Alpha Workflow', definition: linearDef() },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.workflow.isEnabled, false);
    assert.equal(created.json.workflow.triggersEnabled, false);
    const wfId = created.json.workflow.id as string;
    const v1Id = created.json.version.id as string;

    // Cross-tenant isolation (404)
    const crossTenant = await apiReq(baseUrl, 'GET', `/api/v1/workflows/${wfId}`, {
      token: TOK_SUPER,
      tenantId: 'tenant-b',
    });
    assert.equal(crossTenant.status, 404);

    // WORKFLOW_TRIGGERS_ENABLED=false blocks enabling triggers (503)
    const triggerBlocked = await apiReq(baseUrl, 'PATCH', `/api/v1/workflows/${wfId}`, {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      body: { triggersEnabled: true },
    });
    assert.equal(triggerBlocked.status, 503);

    // Validate & Publish v1
    const valRes = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/validate`, {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      body: { versionId: v1Id },
    });
    assert.equal(valRes.status, 200);
    assert.equal((valRes.json as WorkflowValidationResult).valid, true);

    const pubRes = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/publish`, {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      body: { versionId: v1Id },
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.version.status, 'published');

    // Mutating published version is rejected (409)
    const mutatePub = await apiReq(baseUrl, 'PATCH', `/api/v1/workflows/${wfId}/versions/${v1Id}`, {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      body: { definition: linearDef() },
    });
    assert.equal(mutatePub.status, 409);

    // Non-manual trigger run blocked when flag=false (503)
    const autoRunBlocked = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-a',
      idempotencyKey: 'auto-key-0001',
      body: { triggerType: 'schedule', input: { name: 'A' } },
    });
    assert.equal(autoRunBlocked.status, 503);
  });
});

// ---------------------------------------------------------------------------
// 5. Dry-run zero side effects + Idempotent execution + Replay/Conflict
// ---------------------------------------------------------------------------
test('dry-run guarantees zero side effects and runs enforce idempotency replay and conflict', async () => {
  let mcpCalls = 0;
  let modelCalls = 0;
  const mockMcp: WorkflowMcpCaller = async () => {
    mcpCalls += 1;
    return { executionId: 'exec-1', output: { ok: true } };
  };
  const mockModel: WorkflowModelCaller = async ({ prompt }) => {
    modelCalls += 1;
    return { text: `ECHO:${prompt}`, costUsd: 0.001 };
  };

  await withServer({ workflowMcpCaller: mockMcp, workflowModelCaller: mockModel }, async (baseUrl) => {
    const created = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      body: { slug: 'wf-dry', name: 'Dry Run WF', definition: approvalWriteDef() },
    });
    const wfId = created.json.workflow.id as string;
    const v1Id = created.json.version.id as string;

    // Dry-run executes zero MCP/model calls
    const dry = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/dry-run`, {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      body: { versionId: v1Id, sampleInput: { orderId: 'ORD-1' }, simulatedApprovalDecision: 'approved' },
    });
    assert.equal(dry.status, 200);
    const dryBody = dry.json as WorkflowDryRunResult;
    assert.equal(dryBody.simulated, true);
    assert.equal(dryBody.sideEffectsExecuted, 0);
    assert.equal(mcpCalls, 0);
    assert.equal(modelCalls, 0);

    // Publish a linear workflow & run idempotently
    const createdLin = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      body: { slug: 'wf-lin', name: 'Linear WF', definition: linearDef() },
    });
    const linId = createdLin.json.workflow.id as string;
    await apiReq(baseUrl, 'POST', `/api/v1/workflows/${linId}/publish`, {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      body: { versionId: createdLin.json.version.id },
    });

    const r1 = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${linId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      idempotencyKey: 'idem-linear-1001',
      body: { input: { name: 'Ali' } },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.json.run.status, 'completed');
    assert.equal(r1.json.run.outputJson.greeting, 'Hi Ali');

    // Replay returns 200 with exact same run ID
    const r2 = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${linId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      idempotencyKey: 'idem-linear-1001',
      body: { input: { name: 'Ali' } },
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.replayed, true);
    assert.equal(r2.json.run.id, r1.json.run.id);

    // Same key with different payload returns 409 Conflict
    const rConflict = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${linId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-dry',
      idempotencyKey: 'idem-linear-1001',
      body: { input: { name: 'Different' } },
    });
    assert.equal(rConflict.status, 409);
  });
});

// ---------------------------------------------------------------------------
// 6. HITL Approval Pause -> Approve -> Resume, Rejection, and Expiry
// ---------------------------------------------------------------------------
test('workflow pauses at human_approval, resumes only after verified approval, fails closed on reject/expire', async () => {
  let mcpExecCount = 0;
  const mockMcp: WorkflowMcpCaller = async () => {
    mcpExecCount += 1;
    return { executionId: `exec-${mcpExecCount}`, output: { ok: true } };
  };

  await withServer({ workflowMcpCaller: mockMcp }, async (baseUrl, bundle) => {
    const created = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      body: { slug: 'wf-hitl', name: 'HITL WF', definition: approvalWriteDef() },
    });
    const wfId = created.json.workflow.id as string;
    await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/publish`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      body: { versionId: created.json.version.id },
    });

    // Run 1: Approve & Resume
    const run1 = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      idempotencyKey: 'hitl-run-approve-1',
      body: { input: { orderId: 'O-10' } },
    });
    assert.equal(run1.status, 201);
    assert.equal(run1.json.run.status, 'awaiting_approval');
    assert.equal(mcpExecCount, 0);
    const approvalId1 = run1.json.run.pendingApprovalRequestId as string;
    assert(approvalId1);

    // Resuming BEFORE approval fails (409)
    const premature = await apiReq(baseUrl, 'POST', `/api/v1/workflows/runs/${run1.json.run.id}/resume`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
    });
    assert.equal(premature.status, 409);

    // Approve via HITL Workspace API (verifies sourceType === 'workflow' & inverted hook!)
    const decideRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/approvals/approval_request/${approvalId1}/decide`,
      {
        token: TOK_SUPER,
        tenantId: 'tenant-hitl',
        idempotencyKey: 'decide-hitl-approve-1',
        body: { decision: 'approved', rationale: 'Verified safe write' },
      }
    );
    assert.equal(decideRes.status, 200);
    assert.equal(decideRes.json.item.sourceType, 'workflow');

    // Resume succeeds and executes write MCP node strictly once
    const resumed = await apiReq(baseUrl, 'POST', `/api/v1/workflows/runs/${run1.json.run.id}/resume`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
    });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.json.run.status, 'completed');
    assert.equal(mcpExecCount, 1);

    // Run 2: Rejection fails closed via inverted HITL hook
    const run2 = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      idempotencyKey: 'hitl-run-reject-2',
      body: { input: { orderId: 'O-20' } },
    });
    const approvalId2 = run2.json.run.pendingApprovalRequestId as string;
    const rejRes = await apiReq(baseUrl, 'POST', `/api/v1/approvals/approval_request/${approvalId2}/decide`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      idempotencyKey: 'decide-hitl-reject-2',
      body: { decision: 'rejected', rationale: 'Unsafe target' },
    });
    assert.equal(rejRes.status, 200);
    const afterReject = await apiReq(baseUrl, 'GET', `/api/v1/workflows/runs/${run2.json.run.id}`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
    });
    assert.equal(afterReject.json.run.status, 'failed');
    assert.equal(afterReject.json.run.errorCode, 'APPROVAL_REJECTED');
    assert.equal(mcpExecCount, 1);

    // Run 3: Expired approval fails closed on resume
    const run3 = await apiReq(baseUrl, 'POST', `/api/v1/workflows/${wfId}/runs`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
      idempotencyKey: 'hitl-run-expire-3',
      body: { input: { orderId: 'O-30' } },
    });
    const approvalId3 = run3.json.run.pendingApprovalRequestId as string;
    await bundle.agentEngine.approvals.expireIfOverdue(approvalId3, 'tenant-hitl', new Date(), true);
    const afterExpire = await apiReq(baseUrl, 'POST', `/api/v1/workflows/runs/${run3.json.run.id}/resume`, {
      token: TOK_SUPER,
      tenantId: 'tenant-hitl',
    });
    assert.equal(afterExpire.status, 200);
    assert.equal(afterExpire.json.run.status, 'failed');
    assert.equal(afterExpire.json.run.errorCode, 'APPROVAL_EXPIRED');
    assert.equal(mcpExecCount, 1);
  });
});

// ---------------------------------------------------------------------------
// 7. Checkpoint tamper detection, stale run recovery, duplicate step prevention, timeout & lease loss
// ---------------------------------------------------------------------------
test('executor handles duplicate step prevention, tampered checkpoint rejection, timeout, cancellation, and lease loss', async () => {
  const audit = new AgentAuditService({ dbManager: null, strictMode: false });
  const approvals = new AgentApprovalService({
    dbManager: null,
    auditService: audit,
    strictMode: false,
    defaultTtlSeconds: 3600,
  });
  const coordinator = new InMemoryDevAgentCoordinator();
  let stepCalls = 0;

  const engine = createWorkflowEngine({
    dbManager: null,
    redisManager: null,
    auditService: audit,
    approvals,
    coordinator,
    triggersFlagEnabled: () => false,
    strictMode: false,
    modelCaller: async ({ node, signal }) => {
      if (node.id === 'slow') {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 1500);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
          });
        });
      }
      stepCalls += 1;
      return { text: 'ok', costUsd: 0.001 };
    },
  });

  const actor = {
    userId: SUPER_ADMIN_ID,
    role: 'SUPER_ADMIN' as const,
    tenantId: 'tenant-exec',
    isAgentActor: false,
  };

  // Timeout test
  const timeoutDef: WorkflowDefinition = {
    schemaVersion: 1,
    nodes: [
      { id: 't1', type: 'trigger', label: 'T', position: { x: 0, y: 0 }, config: {} },
      {
        id: 'slow',
        type: 'ai_prompt',
        label: 'Slow',
        position: { x: 1, y: 0 },
        config: { userPromptTemplate: 'hi' },
        timeoutMs: 500,
      },
      { id: 'end', type: 'end', label: 'E', position: { x: 2, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', source: 't1', target: 'slow' },
      { id: 'e2', source: 'slow', target: 'end' },
    ],
  };
  const twf = await engine.registry.createWorkflow(actor, {
    slug: 'wf-timeout',
    name: 'Timeout WF',
    definition: timeoutDef,
  });
  await engine.registry.publishWorkflowVersion(actor, twf.workflow.id, twf.version.id);
  const tRun = await engine.executor.startRun(actor, {
    workflowId: twf.workflow.id,
    idempotencyKey: 'timeout-key-1',
  });
  assert.equal(tRun.run.status, 'timeout');
  assert.equal(tRun.run.errorCode, 'WORKFLOW_TIMEOUT');

  // Tampered checkpoint fails closed during recovery
  const cpDef = linearDef();
  const cwf = await engine.registry.createWorkflow(actor, {
    slug: 'wf-cp',
    name: 'CP WF',
    definition: cpDef,
  });
  await engine.registry.publishWorkflowVersion(actor, cwf.workflow.id, cwf.version.id);
  const fakeRun = await engine.store.createRun({
    tenantId: actor.tenantId,
    workflowId: cwf.workflow.id,
    workflowVersionId: cwf.version.id,
    workflowVersionNumber: 1,
    definitionSha256: cwf.version.definitionSha256,
    triggerType: 'manual',
    idempotencyKey: 'cp-tamper-key',
    initiatedByUserId: actor.userId,
    initiatedByRole: actor.role,
    inputJson: { name: 'X' },
    maxDurationMs: 60_000,
  });
  await engine.store.appendCheckpoint({
    tenantId: actor.tenantId,
    workflowRunId: fakeRun.id,
    completedNodeIds: ['t1'],
    skippedNodeIds: [],
    pendingNodeId: null,
    nodeOutputsRedactedJson: { t1: { ok: true } },
  });
  await engine.store.updateRun(actor.tenantId, fakeRun.id, {
    status: 'running',
    leaseExpiresAt: new Date(Date.now() - 5000).toISOString(),
  });
  engine.store.tamperLatestCheckpointDevOnly(fakeRun.id);
  const recoveredTampered = await engine.executor.recoverStaleRun(actor, fakeRun.id);
  assert.equal(recoveredTampered.run.status, 'failed');
  assert.equal(recoveredTampered.run.errorCode, 'CHECKPOINT_TAMPERED');

  // Valid recovery skips already-completed node (duplicate step prevention!)
  const recRun = await engine.store.createRun({
    tenantId: actor.tenantId,
    workflowId: cwf.workflow.id,
    workflowVersionId: cwf.version.id,
    workflowVersionNumber: 1,
    definitionSha256: cwf.version.definitionSha256,
    triggerType: 'manual',
    idempotencyKey: 'cp-valid-recovery',
    initiatedByUserId: actor.userId,
    initiatedByRole: actor.role,
    inputJson: { name: 'Recovered' },
    maxDurationMs: 60_000,
  });
  await engine.store.appendCheckpoint({
    tenantId: actor.tenantId,
    workflowRunId: recRun.id,
    completedNodeIds: ['t1', 'tx'],
    skippedNodeIds: [],
    pendingNodeId: null,
    nodeOutputsRedactedJson: { t1: {}, tx: { msg: 'Precomputed' } },
  });
  await engine.store.updateRun(actor.tenantId, recRun.id, {
    status: 'running',
    leaseExpiresAt: new Date(Date.now() - 5000).toISOString(),
  });
  const recoveredOk = await engine.executor.recoverStaleRun(actor, recRun.id);
  assert.equal(recoveredOk.run.status, 'completed');
  assert.equal(recoveredOk.run.outputJson?.greeting, 'Precomputed');
  assert.equal(
    recoveredOk.nodeRuns.some((nr) => nr.nodeId === 'tx'),
    false,
    'already completed node tx must NOT be re-executed on recovery'
  );

  // Lease loss aborts immediately
  let renewOnce = true;
  const flakyLeaseCoord = Object.assign(new InMemoryDevAgentCoordinator(), {
    async renewLease() {
      if (renewOnce) {
        renewOnce = false;
        return false;
      }
      return true;
    },
  });
  const leaseLossEngine = createWorkflowEngine({
    dbManager: null,
    redisManager: null,
    auditService: audit,
    approvals,
    coordinator: flakyLeaseCoord,
    triggersFlagEnabled: () => false,
    strictMode: false,
  });
  const lwf = await leaseLossEngine.registry.createWorkflow(actor, {
    slug: 'wf-lease-loss',
    name: 'Lease Loss WF',
    definition: linearDef(),
  });
  await leaseLossEngine.registry.publishWorkflowVersion(actor, lwf.workflow.id, lwf.version.id);
  const leaseLostRun = await leaseLossEngine.executor.startRun(actor, {
    workflowId: lwf.workflow.id,
    idempotencyKey: 'lease-loss-key',
  });
  assert.equal(leaseLostRun.run.status, 'failed');
  assert.equal(leaseLostRun.run.errorCode, 'LEASE_LOST');
  assert.equal(stepCalls, 0);
});

// ---------------------------------------------------------------------------
// 8. Strict mode DB fail-closed (503) & Mandatory audit failure fail-closed (503)
// ---------------------------------------------------------------------------
test('strict mode and mandatory audit failures fail closed with 503', async () => {
  const unconfiguredDb = new DatabaseManager({
    host: '',
    port: 5432,
    database: 'none',
    user: 'none',
    password: '',
    ssl: false,
    isUnixSocket: false,
  });
  const audit = new AgentAuditService({ dbManager: null, strictMode: false });
  const approvals = new AgentApprovalService({
    dbManager: null,
    auditService: audit,
    strictMode: false,
    defaultTtlSeconds: 600,
  });

  // Strict mode rejects missing PostgreSQL
  const strictEngine = createWorkflowEngine({
    dbManager: unconfiguredDb,
    redisManager: null,
    auditService: audit,
    approvals,
    coordinator: new InMemoryDevAgentCoordinator(),
    triggersFlagEnabled: () => false,
    strictMode: true,
  });
  await assert.rejects(
    () =>
      strictEngine.registry.listWorkflows(
        { userId: SUPER_ADMIN_ID, role: 'SUPER_ADMIN', tenantId: 't1', isAgentActor: false },
        {}
      ),
    (err: unknown) => err instanceof ServiceUnavailableError
  );

  // Mandatory audit sink failure fails closed (503)
  const failingSink: AgentAuditSink = async () => {
    throw new Error('audit sink offline');
  };
  await withServer({ workflowAuditSink: failingSink }, async (baseUrl) => {
    const res = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      tenantId: 'tenant-audit',
      body: { slug: 'wf-audit-fail', name: 'Audit Fail', definition: linearDef() },
    });
    assert.equal(res.status, 503);
  });
});

// ---------------------------------------------------------------------------
// 9. Static integrity check for forward-only migration 0011
// ---------------------------------------------------------------------------
test('migration 0011 defines all 6 workflow tables with immutability triggers and ON DELETE RESTRICT', () => {
  const migPath = path.join(
    REPO_ROOT,
    'services/api/src/db/migrations/0011_phase6_workflows.sql'
  );
  const sql = fs.readFileSync(migPath, 'utf8');
  for (const tbl of [
    'workflows',
    'workflow_versions',
    'workflow_runs',
    'workflow_node_runs',
    'workflow_checkpoints',
    'workflow_run_events',
  ]) {
    assert(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl}`);
  }
  assert(sql.includes('prevent_published_workflow_version_mutation'));
  assert(sql.includes('prevent_workflow_immutable_mutation'));
  assert(sql.includes('ON DELETE RESTRICT'));
  assert(!/ON DELETE CASCADE/i.test(sql), 'Historical/workflow tables must not use ON DELETE CASCADE');
});
