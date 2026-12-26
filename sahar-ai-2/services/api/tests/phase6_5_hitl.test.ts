import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { McpServerRecord, McpToolRecord } from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import {
  createAgentEngine,
  type AgentAuditEntry,
} from '../src/services/agents/index.js';
import { createHitlWorkspaceEngine } from '../src/services/approvals/index.js';
import { computeArgsHash } from '../src/services/agents/approvals.js';
import { createMcpEngine } from '../src/services/mcp/index.js';
import { computeCanonicalArgsHash } from '../src/services/mcp/toolRegistry.js';
import { EnvMasterKeyProvider } from '../src/services/vault/kmsProvider.js';
import type { DatabaseManager } from '../src/db/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_2_ID = '44444444-4444-4444-4444-444444444444';
const OPERATOR_ID = '55555555-5555-4555-8555-555555555555';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const AGENT_ID = '99999999-9999-4999-8999-999999999999';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 7).toString('base64');

function makeEnv(overrides: Record<string, string> = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    APP_ENV: 'local',
    SQL_HOST: '',
    REDIS_HOST: '',
    VAULT_MASTER_KEY: TEST_MASTER_KEY_B64,
    SUPER_ADMIN_EMAILS: 'admin@sahar-ai-test.local',
    MCP_EXTERNAL_EXECUTION_ENABLED: 'false',
    MCP_ALLOW_STDIO: 'false',
    AGENT_SCHEDULER_ENABLED: 'false',
    ...overrides,
  });
}

function makeServer(tenantId: string): McpServerRecord {
  const now = new Date().toISOString();
  return {
    id: `srv-${tenantId}`,
    ownerTenantId: tenantId,
    slug: `srv-${tenantId}`,
    name: `Server ${tenantId}`,
    description: 'Test MCP server',
    transport: 'streamable_http',
    endpointUrl: 'https://example.com/mcp',
    stdioCommand: null,
    stdioArgs: [],
    allowedHosts: ['example.com'],
    transportConfig: {},
    protocolVersion: '2025-03-26',
    capabilities: { tools: true, resources: false, prompts: false, logging: false },
    authVaultRef: null,
    status: 'disconnected',
    healthStatus: 'unknown',
    runtimeState: 'idle',
    isEnabled: true,
    externalExecutionApproved: false,
    maxConcurrency: 2,
    timeoutMs: 5000,
    rateLimitRpm: 30,
    consecutiveFailures: 0,
    activeVersionId: null,
    lastConnectedAt: null,
    lastHealthCheckAt: null,
    lastError: null,
    createdBy: ADMIN_ID,
    updatedBy: ADMIN_ID,
    createdAt: now,
    updatedAt: now,
  };
}

function makeTool(serverId: string, name = 'delete_record', riskLevel: McpToolRecord['riskLevel'] = 'high'): McpToolRecord {
  const now = new Date().toISOString();
  return {
    id: `tool-${serverId}-${name}`,
    serverId,
    serverVersionId: null,
    toolName: name,
    title: name,
    description: 'Write tool requiring human approval',
    inputSchema: { type: 'object', properties: { target: { type: 'string' } } },
    outputSchema: null,
    annotations: {},
    classification: riskLevel === 'critical' ? 'destructive' : 'write',
    permissionMode: 'require_approval',
    riskLevel,
    schemaHash: 'a'.repeat(64),
    isSchemaValid: true,
    schemaValidationErrors: [],
    rateLimitRpm: 10,
    timeoutMs: 5000,
    maxOutputBytes: 65536,
    requiresHumanApproval: true,
    isEnabled: true,
    discoveredAt: now,
    updatedAt: now,
  };
}

function createStack(opts: {
  strictMode?: boolean;
  failAudit?: boolean;
  dbManager?: DatabaseManager | null;
} = {}) {
  const env = makeEnv();
  const auditEvents: AgentAuditEntry[] = [];
  let shouldFailAudit = Boolean(opts.failAudit);

  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: env.vault.masterKeyB64,
    activeKeyVersion: 1,
    previousKeys: [],
    nodeEnv: 'test',
  });

  const mcpEngine = createMcpEngine({
    env,
    dbManager: opts.dbManager ?? null,
    masterKeyProvider,
    strictMode: Boolean(opts.strictMode),
    auditSink: {
      writeAuditEvent: async () => {
        if (shouldFailAudit) throw new Error('Simulated MCP audit outage');
        return 'mcp-audit-id';
      },
    },
  });

  const agentEngine = createAgentEngine({
    env,
    dbManager: opts.dbManager ?? null,
    redisManager: null,
    mcpEngine,
    memoryRepo: null,
    strictMode: Boolean(opts.strictMode),
    modelCaller: null,
    auditSink: async (entry) => {
      if (shouldFailAudit) throw new Error('Simulated Agent audit outage');
      auditEvents.push(entry);
      return `aud-${auditEvents.length}`;
    },
  });

  const decidedHooks: Array<{ id: string; decision: string }> = [];
  const hitlEngine = createHitlWorkspaceEngine({
    dbManager: opts.dbManager ?? null,
    redisManager: null,
    agentApprovals: agentEngine.approvals,
    mcpPermissions: mcpEngine.permissions,
    auditService: agentEngine.auditService,
    strictMode: Boolean(opts.strictMode),
    onApprovalDecided: ({ item, decision }) => {
      decidedHooks.push({ id: item.id, decision });
    },
    assigneeResolver: async ({ tenantId, userId }) => {
      if (tenantId === 'tenant-a' && (userId === ADMIN_ID || userId === ADMIN_2_ID)) {
        return { id: userId, role: 'ADMIN', isActive: true };
      }
      if (tenantId === 'tenant-a' && userId === OPERATOR_ID) {
        return { id: userId, role: 'OPERATOR', isActive: true };
      }
      return null;
    },
  });

  return {
    env,
    mcpEngine,
    agentEngine,
    hitlEngine,
    auditEvents,
    decidedHooks,
    setFailAudit: (v: boolean) => {
      shouldFailAudit = v;
    },
  };
}

function makeFakeVerifier(): TokenVerifier {
  const usersByToken: Record<string, VerifiedIdentity> = {
    'tok-admin-0001': {
      uid: 'uid-admin',
      email: 'admin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Admin User',
      isAgentActor: false,
    },
    'tok-user-0001': {
      uid: 'uid-user',
      email: 'user@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Regular User',
      isAgentActor: false,
    },
    'tok-agent-0001': {
      uid: 'uid-agent',
      email: 'agent@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Autonomous Agent',
      isAgentActor: true,
    },
  };
  return {
    isConfigured: () => true,
    verifyIdToken: async (token: string) => {
      const id = usersByToken[token];
      if (!id) throw new Error('invalid token');
      return id;
    },
  };
}

async function withServer(
  app: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('6.5-1: Unified inbox merges approval_requests & standalone mcp_approvals and deduplicates linked pairs', async () => {
  const { mcpEngine, agentEngine, hitlEngine } = createStack();

  const srvA = makeServer('tenant-a');
  const toolA = makeTool(srvA.id, 'send_invoice', 'high');
  const srvB = makeServer('tenant-b');
  const toolB = makeTool(srvB.id, 'drop_table', 'critical');

  // Linked MCP + Agent pair in tenant-a (must show as ONE item)
  const linkedMcp = await mcpEngine.permissions.requestApproval({
    tenantId: 'tenant-a',
    server: srvA,
    tool: toolA,
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    args: { invoiceId: 'INV-1', apiKey: 'sk-super-secret-value-123456' },
  });
  const linkedAgent = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: 'run-1',
    stepId: 'step-1',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: toolA.toolName,
    payload: { invoiceId: 'INV-1', apiKey: 'sk-super-secret-value-123456' },
    idempotencyKey: 'idem-1',
    riskLevel: 'high',
    mcpApprovalId: linkedMcp.id,
  });

  // Standalone MCP approval in tenant-a
  const standaloneMcp = await mcpEngine.permissions.requestApproval({
    tenantId: 'tenant-a',
    server: srvA,
    tool: makeTool(srvA.id, 'archive_item', 'medium'),
    requestedByUserId: OPERATOR_ID,
    requestedByRole: 'OPERATOR',
    args: { id: 'item-9' },
  });

  // Tenant-b approval (must NEVER leak into tenant-a)
  await mcpEngine.permissions.requestApproval({
    tenantId: 'tenant-b',
    server: srvB,
    tool: toolB,
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    args: { table: 'secret' },
  });

  const inboxA = await hitlEngine.workspace.listInbox({ tenantId: 'tenant-a', limit: 10 });
  assert.equal(inboxA.data.length, 2); // 1 linked + 1 standalone
  const linkedItem = inboxA.data.find((i) => i.id === linkedAgent.id)!;
  assert.ok(linkedItem);
  assert.equal(linkedItem.mcpApprovalId, linkedMcp.id);
  assert.equal(linkedItem.toolSchemaHash, toolA.schemaHash);
  // Secrets must be redacted in preview
  assert.equal(JSON.stringify(linkedItem.payloadPreviewRedacted).includes('sk-super-secret-value-123456'), false);
  // Execution distinction notice present
  assert.ok(linkedItem.executionNote.toLowerCase().includes('does not guarantee'));

  assert.ok(inboxA.data.some((i) => i.id === standaloneMcp.id && i.targetType === 'mcp_approval'));

  // Cursor pagination works deterministically
  const page1 = await hitlEngine.workspace.listInbox({ tenantId: 'tenant-a', limit: 1 });
  assert.equal(page1.data.length, 1);
  assert.equal(page1.page.hasMore, true);
  assert.ok(page1.page.nextCursor);
  const page2 = await hitlEngine.workspace.listInbox({
    tenantId: 'tenant-a',
    limit: 1,
    cursor: page1.page.nextCursor!,
  });
  assert.equal(page2.data.length, 1);
  assert.equal(page2.page.hasMore, false);
  assert.notEqual(page1.data[0]!.id, page2.data[0]!.id);
});

test('6.5-2: Tenant isolation, cross-tenant IDOR, unauthorized reviewers, and agent self-approval are blocked', async () => {
  const { agentEngine, hitlEngine } = createStack();

  const apprA = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: 'run-a',
    stepId: 'step-a',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: 'write_op',
    payload: { x: 1 },
    idempotencyKey: 'idem-a',
    riskLevel: 'high',
  });

  // Cross-tenant IDOR denied on get, decide, request-changes, comment, assign
  await assert.rejects(
    () => hitlEngine.workspace.getDetail({
      targetType: 'approval_request',
      approvalId: apprA.id,
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-b', isAgentActor: false },
    }),
    ForbiddenError
  );
  await assert.rejects(
    () => hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: apprA.id,
      decision: 'approved',
      rationale: 'attempting cross-tenant approve',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-b', isAgentActor: false },
    }),
    ForbiddenError
  );
  await assert.rejects(
    () => hitlEngine.workspace.addComment({
      targetType: 'approval_request',
      approvalId: apprA.id,
      body: 'cross-tenant probe',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-b', isAgentActor: false },
    }),
    ForbiddenError
  );

  // Agent self-approval attempts always blocked
  await assert.rejects(
    () => hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: apprA.id,
      decision: 'approved',
      rationale: 'agent self-approve attempt',
      actor: { userId: AGENT_ID, role: 'SUPER_ADMIN', tenantId: 'tenant-a', isAgentActor: true },
    }),
    ForbiddenError
  );
  await assert.rejects(
    () => hitlEngine.workspace.requestChanges({
      targetType: 'approval_request',
      approvalId: apprA.id,
      note: 'agent cannot request changes',
      actor: { userId: AGENT_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: true },
    }),
    ForbiddenError
  );

  // Unauthorized roles (USER, ANALYST, OPERATOR) cannot decide, request changes, assign, or edit policies
  for (const role of ['USER', 'ANALYST', 'OPERATOR'] as const) {
    await assert.rejects(
      () => hitlEngine.workspace.decide({
        targetType: 'approval_request',
        approvalId: apprA.id,
        decision: 'approved',
        rationale: 'unauthorized attempt',
        actor: { userId: USER_ID, role, tenantId: 'tenant-a', isAgentActor: false },
      }),
      ForbiddenError
    );
    await assert.rejects(
      () => hitlEngine.workspace.assign({
        targetType: 'approval_request',
        approvalId: apprA.id,
        assignedToUserId: ADMIN_ID,
        actor: { userId: USER_ID, role, tenantId: 'tenant-a', isAgentActor: false },
      }),
      ForbiddenError
    );
    await assert.rejects(
      () => hitlEngine.escalation.upsertPolicy({
        tenantId: 'tenant-a',
        riskLevel: 'high',
        warnAfterSeconds: 60,
        escalateAfterSeconds: 120,
        maxTtlSeconds: 300,
        escalateToRole: 'SUPER_ADMIN',
        actorUserId: USER_ID,
        actorRole: role,
        isAgentActor: false,
      }),
      ForbiddenError
    );
  }

  // Assign rejects non-admin OPERATOR even when called by ADMIN
  await assert.rejects(
    () => hitlEngine.workspace.assign({
      targetType: 'approval_request',
      approvalId: apprA.id,
      assignedToUserId: OPERATOR_ID,
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ForbiddenError
  );
  // Assign succeeds for active ADMIN in same tenant
  const assigned = await hitlEngine.workspace.assign({
    targetType: 'approval_request',
    approvalId: apprA.id,
    assignedToUserId: ADMIN_2_ID,
    actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
  });
  assert.equal(assigned.assignedToUserId, ADMIN_2_ID);
});

test('6.5-3: Approve/Reject lifecycle, rationale validation, request-changes never approves, and concurrent decision atomicity', async () => {
  const { mcpEngine, agentEngine, hitlEngine, decidedHooks } = createStack();
  const srv = makeServer('tenant-a');
  const tool = makeTool(srv.id, 'modify_crm', 'high');
  const args = { customerId: 'cust-42', field: 'tier', value: 'enterprise' };

  const mcpAppr = await mcpEngine.permissions.requestApproval({
    tenantId: 'tenant-a',
    server: srv,
    tool,
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    args,
  });
  const agentAppr = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: 'run-linked',
    stepId: 'step-linked',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: tool.toolName,
    payload: args,
    idempotencyKey: 'idem-linked',
    riskLevel: 'high',
    mcpApprovalId: mcpAppr.id,
  });

  // Request changes keeps status PENDING (workspaceStatus='changes_requested'), NEVER approves
  const cr = await hitlEngine.workspace.requestChanges({
    targetType: 'approval_request',
    approvalId: agentAppr.id,
    note: 'Please narrow scope to a single sandbox account first.',
    actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
  });
  assert.equal(cr.comment.commentType, 'change_request');
  assert.equal(cr.item.status, 'pending');
  assert.equal(cr.item.workspaceStatus, 'changes_requested');
  assert.equal(cr.item.decidedByUserId, null);
  assert.equal(decidedHooks.length, 0);

  // High-risk approve without rationale fails validation
  await assert.rejects(
    () => hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: agentAppr.id,
      decision: 'approved',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ValidationError
  );

  // Concurrent decisions: strictly ONE wins, the other gets ConflictError (409)
  const race = await Promise.allSettled([
    hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: agentAppr.id,
      decision: 'approved',
      rationale: 'Verified target account with finance team',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: agentAppr.id,
      decision: 'rejected',
      rationale: 'Rejecting concurrently for race test',
      actor: { userId: ADMIN_2_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
  ]);
  const fulfilled = race.filter((r) => r.status === 'fulfilled');
  const rejected = race.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof ConflictError);

  const winner = (fulfilled[0] as PromiseFulfilledResult<{ status: string }>).value;
  // Both linked Phase 4 & Phase 5 records share the exact winning decision
  const mcpAfter = await mcpEngine.permissions.getApproval(mcpAppr.id, 'tenant-a');
  assert.equal(mcpAfter.status, winner.status);

  if (winner.status === 'approved') {
    // Linked atomic consumption succeeds once with matching hashes, fails on second try
    const consumed = await agentEngine.approvals.verifyAndConsumeLinkedApprovals({
      agentApprovalId: agentAppr.id,
      mcpApprovalId: mcpAppr.id,
      tenantId: 'tenant-a',
      runId: 'run-linked',
      stepId: 'step-linked',
      idempotencyKey: 'idem-linked',
      expectedArgsSha256: computeArgsHash(args),
      expectedMcp: {
        serverId: srv.id,
        toolId: tool.id,
        requestedByUserId: USER_ID,
        argsSha256: computeCanonicalArgsHash(args),
        toolSchemaHash: tool.schemaHash,
      },
    });
    assert.ok(consumed.agentApproval.consumedAt);

    // Already-consumed approval cannot be re-decided or re-consumed
    await assert.rejects(
      () => hitlEngine.workspace.decide({
        targetType: 'approval_request',
        approvalId: agentAppr.id,
        decision: 'rejected',
        rationale: 'Trying to revoke consumed approval',
        actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
      }),
      ConflictError
    );
    await assert.rejects(
      () => agentEngine.approvals.verifyAndConsumeLinkedApprovals({
        agentApprovalId: agentAppr.id,
        mcpApprovalId: mcpAppr.id,
        tenantId: 'tenant-a',
        runId: 'run-linked',
        stepId: 'step-linked',
        idempotencyKey: 'idem-linked',
        expectedArgsSha256: computeArgsHash(args),
        expectedMcp: {
          serverId: srv.id,
          toolId: tool.id,
          requestedByUserId: USER_ID,
          argsSha256: computeCanonicalArgsHash(args),
          toolSchemaHash: tool.schemaHash,
        },
      }),
      ConflictError
    );
  }
});

test('6.5-4: Escalation SLA policies enforce expire_deny ONLY and never auto-approve expired items', async () => {
  const { agentEngine, hitlEngine } = createStack();

  // Reject any non-expire_deny onTimeout policy
  await assert.rejects(
    () => hitlEngine.escalation.upsertPolicy({
      tenantId: 'tenant-a',
      riskLevel: 'critical',
      warnAfterSeconds: 10,
      escalateAfterSeconds: 20,
      maxTtlSeconds: 60,
      escalateToRole: 'SUPER_ADMIN',
      onTimeout: 'auto_approve',
      actorUserId: ADMIN_ID,
      actorRole: 'SUPER_ADMIN',
      isAgentActor: false,
    }),
    ValidationError
  );

  await hitlEngine.escalation.upsertPolicy({
    tenantId: 'tenant-a',
    riskLevel: 'critical',
    warnAfterSeconds: 10,
    escalateAfterSeconds: 30,
    maxTtlSeconds: 60,
    escalateToRole: 'SUPER_ADMIN',
    onTimeout: 'expire_deny',
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });

  const crit = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: 'run-crit',
    stepId: 'step-crit',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: 'purge_records',
    payload: { count: 100 },
    idempotencyKey: 'idem-crit',
    riskLevel: 'critical',
  });

  // Fast-forward past maxTtlSeconds -> MUST expire/deny, NEVER auto-approve
  const future = new Date(Date.now() + 120_000);
  const res = await hitlEngine.escalation.evaluatePendingEscalations({
    tenantId: 'tenant-a',
    now: future,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  assert.equal(res.expiredDenied, 1);

  const history = await hitlEngine.escalation.listEscalations('tenant-a', 'approval_request', crit.id);
  assert.equal(history.length, 1);
  assert.equal(history[0]!.actionTaken, 'expired_denied');

  // Cannot approve after expiry
  await assert.rejects(
    () => hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: crit.id,
      decision: 'approved',
      rationale: 'Too late',
      actor: { userId: ADMIN_ID, role: 'SUPER_ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ConflictError
  );
});

test('6.5-5: Fail-closed behavior on database outage and audit failure', async () => {
  // Strict mode with no PostgreSQL or Redis -> 503 on inbox, policies & idempotent mutations
  const baseStack = createStack();
  const strictHitl = createHitlWorkspaceEngine({
    dbManager: null,
    redisManager: null,
    agentApprovals: baseStack.agentEngine.approvals,
    mcpPermissions: baseStack.mcpEngine.permissions,
    auditService: baseStack.agentEngine.auditService,
    strictMode: true,
  });
  await assert.rejects(
    () => strictHitl.workspace.listInbox({ tenantId: 'tenant-a' }),
    ServiceUnavailableError
  );
  await assert.rejects(
    () => strictHitl.escalation.listPolicies('tenant-a'),
    ServiceUnavailableError
  );
  await assert.rejects(
    () => strictHitl.idempotency.execute({
      tenantId: 'tenant-a',
      actorUserId: ADMIN_ID,
      operation: 'decide:approval_request:x',
      rawKey: 'idem-strict-1',
      payload: { decision: 'approved' },
      successStatusCode: 200,
      run: async () => ({ ok: true }),
    }),
    ServiceUnavailableError
  );

  // Audit failure halts request-changes and critical detail reads fail-closed (503)
  const auditStack = createStack();
  const crit = await auditStack.agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: 'run-aud',
    stepId: 'step-aud',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: 'delete_all',
    payload: { scope: 'prod' },
    idempotencyKey: 'idem-aud',
    riskLevel: 'critical',
  });

  auditStack.setFailAudit(true);
  await assert.rejects(
    () => auditStack.hitlEngine.workspace.getDetail({
      targetType: 'approval_request',
      approvalId: crit.id,
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ServiceUnavailableError
  );
  await assert.rejects(
    () => auditStack.hitlEngine.workspace.requestChanges({
      targetType: 'approval_request',
      approvalId: crit.id,
      note: 'Need justification',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ServiceUnavailableError
  );
  await assert.rejects(
    () => auditStack.hitlEngine.workspace.decide({
      targetType: 'approval_request',
      approvalId: crit.id,
      decision: 'rejected',
      rationale: 'Refused during audit outage',
      actor: { userId: ADMIN_ID, role: 'ADMIN', tenantId: 'tenant-a', isAgentActor: false },
    }),
    ServiceUnavailableError
  );
  // Item remains untouched pending because audit failed closed
  auditStack.setFailAudit(false);
  const stillPending = await auditStack.agentEngine.approvals.getApproval(crit.id, 'tenant-a');
  assert.equal(stillPending.status, 'pending');
});

test('6.5-6: HTTP /api/v1/approvals enforces RBAC, agent block, Idempotency-Key replay/conflict, and filters', async () => {
  const { app, agentEngine } = createApp({
    env: makeEnv(),
    tokenVerifier: makeFakeVerifier(),
  });

  const appr = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-http',
    agentRunId: 'run-http',
    stepId: 'step-http',
    requestedByUserId: USER_ID,
    requestedByRole: 'USER',
    actionType: 'mcp_tool',
    targetRef: 'http_write',
    payload: { id: 9 },
    idempotencyKey: 'idem-http',
    riskLevel: 'high',
  });

  await withServer(app, async (baseUrl) => {
    // Unauthenticated -> 401
    const unauth = await fetch(`${baseUrl}/api/v1/approvals/inbox`);
    assert.equal(unauth.status, 401);

    // USER -> 403
    const userRes = await fetch(`${baseUrl}/api/v1/approvals/inbox`, {
      headers: { Authorization: 'Bearer tok-user-0001' },
    });
    assert.equal(userRes.status, 403);

    // Agent actor -> 403 on decide
    const agentRes = await fetch(`${baseUrl}/api/v1/approvals/approval_request/${appr.id}/decide`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-agent-0001',
        'Content-Type': 'application/json',
        'X-Tenant-Id': 'tenant-http',
      },
      body: JSON.stringify({ decision: 'approved', rationale: 'agent attempt' }),
    });
    assert.equal(agentRes.status, 403);

    // SUPER_ADMIN with explicit X-Tenant-Id lists inbox item
    const inboxRes = await fetch(`${baseUrl}/api/v1/approvals/inbox?sourceType=agent&riskLevel=high`, {
      headers: {
        Authorization: 'Bearer tok-admin-0001',
        'X-Tenant-Id': 'tenant-http',
      },
    });
    assert.equal(inboxRes.status, 200);
    const inboxJson = (await inboxRes.json()) as { data: Array<{ id: string }> };
    assert.equal(inboxJson.data.length, 1);
    assert.equal(inboxJson.data[0]!.id, appr.id);

    // Idempotency-Key replay on decide returns 200 + X-Idempotent-Replay: true
    const idemKey = 'idem-http-decide-001';
    const d1 = await fetch(`${baseUrl}/api/v1/approvals/approval_request/${appr.id}/decide`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-admin-0001',
        'Content-Type': 'application/json',
        'X-Tenant-Id': 'tenant-http',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ decision: 'approved', rationale: 'Approved via HTTP test' }),
    });
    assert.equal(d1.status, 200);
    assert.equal(d1.headers.get('x-idempotent-replay'), null);

    const d2 = await fetch(`${baseUrl}/api/v1/approvals/approval_request/${appr.id}/decide`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-admin-0001',
        'Content-Type': 'application/json',
        'X-Tenant-Id': 'tenant-http',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ decision: 'approved', rationale: 'Approved via HTTP test' }),
    });
    assert.equal(d2.status, 200);
    assert.equal(d2.headers.get('x-idempotent-replay'), 'true');

    // Same Idempotency-Key with mismatched payload -> 409 IDEMPOTENCY_CONFLICT
    const dConflict = await fetch(`${baseUrl}/api/v1/approvals/approval_request/${appr.id}/decide`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-admin-0001',
        'Content-Type': 'application/json',
        'X-Tenant-Id': 'tenant-http',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ decision: 'rejected', rationale: 'Different payload!' }),
    });
    assert.equal(dConflict.status, 409);

    // My Decisions history filter
    const mineRes = await fetch(`${baseUrl}/api/v1/approvals/history?decidedByMe=true`, {
      headers: {
        Authorization: 'Bearer tok-admin-0001',
        'X-Tenant-Id': 'tenant-http',
      },
    });
    assert.equal(mineRes.status, 200);
    const mineJson = (await mineRes.json()) as { data: Array<{ id: string; status: string }> };
    assert.equal(mineJson.data.length, 1);
    assert.equal(mineJson.data[0]!.status, 'approved');
  });
});

test('6.5-7: Migration 0007 integrity, 0000-0006 immutability, and lazy-loaded frontend safeguards', () => {
  const migDir = path.join(REPO_ROOT, 'services/api/src/db/migrations');
  const expectedSizes: Record<string, number> = {
    '0000_phase1_init.sql': 12926,
    '0001_phase2_providers.sql': 2600,
    '0002_phase3_conversations_memory.sql': 6687,
    '0003_phase3_security_remediation.sql': 2465,
    '0004_phase4_mcp_engine.sql': 13830,
    '0005_phase5_agent_engine.sql': 13284,
    '0006_phase5_integration_remediation.sql': 6446,
  };
  for (const [file, size] of Object.entries(expectedSizes)) {
    const stat = fs.statSync(path.join(migDir, file));
    assert.equal(stat.size, size, `Historical migration ${file} must remain untouched`);
  }

  const sql0007 = fs.readFileSync(path.join(migDir, '0007_phase6_hitl_workspace.sql'), 'utf8');
  assert.ok(sql0007.includes('trg_agent_checkpoints_no_mutation'));
  assert.ok(sql0007.includes('fk_agent_checkpoints_run_restrict'));
  assert.ok(sql0007.includes("CHECK (on_timeout = 'expire_deny')"));
  assert.ok(sql0007.includes('trg_approval_review_comments_no_mutation'));
  assert.ok(sql0007.includes('trg_approval_escalations_no_mutation'));
  assert.ok(sql0007.includes('tenant_id              TEXT NOT NULL') || sql0007.includes('tenant_id            TEXT NOT NULL'));
  // Ensure zero duplicate approval table created
  assert.equal(/CREATE TABLE[^;]*\bapprovals\s*\(/i.test(sql0007), false);

  // Verify React.lazy code splitting and safe rendering in frontend
  const appTsx = fs.readFileSync(path.join(REPO_ROOT, 'apps/web/src/App.tsx'), 'utf8');
  assert.ok(appTsx.includes("lazy(() => import('./components/ApprovalInbox'))"));
  assert.ok(appTsx.includes('<Suspense'));

  const inboxTsx = fs.readFileSync(path.join(REPO_ROOT, 'apps/web/src/components/ApprovalInbox.tsx'), 'utf8');
  assert.equal(inboxTsx.includes('dangerouslySetInnerHTML'), false);
  assert.ok(inboxTsx.includes('Permission denied'));
  assert.ok(inboxTsx.includes('Approval is not execution'));
  assert.ok(inboxTsx.includes('Confirm Human Approval'));
  assert.ok(inboxTsx.includes('Confirm Rejection'));
  assert.ok(inboxTsx.includes('Request Changes'));
  assert.ok(inboxTsx.includes('My Decisions'));
  assert.ok(inboxTsx.includes('Review History'));
});
