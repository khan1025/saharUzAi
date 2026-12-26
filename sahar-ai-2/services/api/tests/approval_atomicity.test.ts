import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { approvalRequests, mcpApprovals } from '../src/db/schema.js';
import type { DatabaseManager } from '../src/db/index.js';
import { computeCanonicalSha256 } from '../src/lib/canonicalJson.js';
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from '../src/lib/errors.js';
import { AgentApprovalService } from '../src/services/agents/approvals.js';
import type { AgentAuditService } from '../src/services/agents/audit.js';
import { McpAuditService } from '../src/services/mcp/audit.js';
import { McpPermissionEngine } from '../src/services/mcp/permissions.js';
import { McpSecureExecutor } from '../src/services/mcp/executor.js';
import { McpCoreRuntime } from '../src/services/mcp/runtime.js';
import { McpServerRegistryService } from '../src/services/mcp/serverRegistry.js';
import {
  McpToolRegistryService,
  computeCanonicalArgsHash,
} from '../src/services/mcp/toolRegistry.js';
import type { McpClientManager } from '../src/services/mcp/clientManager.js';
import type { McpApprovalRecord } from '@sahar-ai/contracts';

type AgentRow = typeof approvalRequests.$inferSelect;
type McpRow = typeof mcpApprovals.$inferSelect;

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const SERVER_ID = '33333333-3333-4333-8333-333333333333';
const TOOL_ID = '44444444-4444-4444-8444-444444444444';
const RUN_ID = '55555555-5555-4555-8555-555555555555';
const AGENT_APPROVAL_ID = '66666666-6666-4666-8666-666666666666';
const MCP_APPROVAL_ID = '77777777-7777-4777-8777-777777777777';
const STEP_ID = 'update_customer';
const IDEM_KEY = 'idem-step-1';
const TOOL_SCHEMA_HASH = computeCanonicalSha256({ type: 'object', properties: { id: { type: 'string' } } });
const MCP_ARGS = { id: 'cust-42', nested: { z: true, a: 1 } };
const MCP_ARGS_HASH = computeCanonicalArgsHash(MCP_ARGS);
const AGENT_PAYLOAD = { type: 'mcp_tool', title: 'Update Customer', toolQualifiedName: 'crm:update', toolArgs: MCP_ARGS };
const AGENT_ARGS_HASH = computeCanonicalSha256(AGENT_PAYLOAD);

function makeRows(overrides?: { agent?: Partial<AgentRow>; mcp?: Partial<McpRow> }): {
  agentRow: AgentRow;
  mcpRow: McpRow;
} {
  const now = new Date();
  const future = new Date(now.getTime() + 15 * 60 * 1000);
  const agentRow: AgentRow = {
    id: AGENT_APPROVAL_ID,
    tenantId: TENANT_A,
    agentRunId: RUN_ID,
    stepId: STEP_ID,
    requestedByUser: USER_ID,
    actionType: 'mcp_tool',
    targetRef: 'crm:update',
    payloadPreview: AGENT_PAYLOAD,
    argsSha256: AGENT_ARGS_HASH,
    idempotencyKey: IDEM_KEY,
    mcpApprovalId: MCP_APPROVAL_ID,
    sourceType: 'agent',
    sourceRefId: null,
    assignedToUserId: null,
    escalationLevel: 0,
    slaDueAt: null,
    riskLevel: 'high',
    status: 'approved',
    decisionNote: 'Approved by human admin',
    decidedByUser: ADMIN_ID,
    decidedAt: now,
    consumedAt: null,
    expiresAt: future,
    createdAt: now,
    ...overrides?.agent,
  };
  const mcpRow: McpRow = {
    id: MCP_APPROVAL_ID,
    tenantId: TENANT_A,
    serverId: SERVER_ID,
    toolId: TOOL_ID,
    toolName: 'update',
    requestedByUserId: USER_ID,
    conversationId: null,
    argsPreviewRedacted: MCP_ARGS,
    argsSha256: MCP_ARGS_HASH,
    toolSchemaHash: TOOL_SCHEMA_HASH,
    classification: 'write',
    riskLevel: 'high',
    reason: 'Agent step update_customer',
    status: 'approved',
    assignedToUserId: null,
    escalationLevel: 0,
    slaDueAt: null,
    decisionNote: 'Approved by human admin',
    decidedByUserId: ADMIN_ID,
    decidedAt: now,
    consumedAt: null,
    expiresAt: future,
    createdAt: now,
    ...overrides?.mcp,
  };
  return { agentRow, mcpRow };
}

class FakeTransactionalDb {
  public agentRows = new Map<string, AgentRow>();
  public mcpRows = new Map<string, McpRow>();
  public transactionCount = 0;
  public rollbackCount = 0;
  public commitCount = 0;
  public updateCalls: string[] = [];
  public failOnTransaction = false;
  public failOnSecondUpdate: 'none' | 'zero_rows' | 'db_error' = 'none';
  private mutex: Promise<void> = Promise.resolve();

  public seed(agent: AgentRow, mcp: McpRow): void {
    this.agentRows.set(agent.id, { ...agent });
    this.mcpRows.set(mcp.id, { ...mcp });
  }

  public createManager(): DatabaseManager {
    const self = this;
    const makeTxClient = (
      txAgent: Map<string, AgentRow>,
      txMcp: Map<string, McpRow>,
      state: { updatesDone: number }
    ) => ({
      select() {
        return {
          from(table: unknown) {
            return {
              where() {
                return {
                  async limit() {
                    if (table === approvalRequests) {
                      return Array.from(txAgent.values()).map((r) => ({ ...r }));
                    }
                    if (table === mcpApprovals) {
                      return Array.from(txMcp.values()).map((r) => ({ ...r }));
                    }
                    return [];
                  },
                };
              },
            };
          },
        };
      },
      update(table: unknown) {
        return {
          set(values: Record<string, unknown>) {
            return {
              where() {
                return {
                  async returning() {
                    state.updatesDone += 1;
                    const tableName =
                      table === mcpApprovals
                        ? 'mcp_approvals'
                        : table === approvalRequests
                          ? 'approval_requests'
                          : 'unknown';
                    self.updateCalls.push(tableName);

                    if (state.updatesDone === 2 && self.failOnSecondUpdate === 'db_error') {
                      throw new Error('simulated connection reset during second UPDATE');
                    }
                    if (state.updatesDone === 2 && self.failOnSecondUpdate === 'zero_rows') {
                      return [];
                    }

                    const now = Date.now();
                    if (table === mcpApprovals) {
                      const row = Array.from(txMcp.values())[0];
                      if (!row) return [];
                      if (
                        row.status !== 'approved' ||
                        !row.decidedByUserId ||
                        row.consumedAt !== null ||
                        row.expiresAt.getTime() <= now
                      ) {
                        return [];
                      }
                      const updated = { ...row, ...values } as McpRow;
                      txMcp.set(row.id, updated);
                      return [{ ...updated }];
                    }
                    if (table === approvalRequests) {
                      const row = Array.from(txAgent.values())[0];
                      if (!row) return [];
                      if (
                        row.status !== 'approved' ||
                        !row.decidedByUser ||
                        row.consumedAt !== null ||
                        row.expiresAt.getTime() <= now
                      ) {
                        return [];
                      }
                      const updated = { ...row, ...values } as AgentRow;
                      txAgent.set(row.id, updated);
                      return [{ ...updated }];
                    }
                    return [];
                  },
                };
              },
            };
          },
        };
      },
    });

    const db = {
      async transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        let release!: () => void;
        const wait = self.mutex;
        self.mutex = new Promise<void>((res) => {
          release = res;
        });
        await wait;
        try {
          self.transactionCount += 1;
          if (self.failOnTransaction) {
            throw new Error('PostgreSQL unavailable');
          }
          const snapAgent = new Map(
            Array.from(self.agentRows.entries()).map(([k, v]) => [k, { ...v }])
          );
          const snapMcp = new Map(
            Array.from(self.mcpRows.entries()).map(([k, v]) => [k, { ...v }])
          );
          const state = { updatesDone: 0 };
          try {
            const result = await fn(makeTxClient(snapAgent, snapMcp, state));
            self.agentRows = snapAgent;
            self.mcpRows = snapMcp;
            self.commitCount += 1;
            return result;
          } catch (err) {
            self.rollbackCount += 1;
            throw err;
          }
        } finally {
          release();
        }
      },
      select() {
        return makeTxClient(self.agentRows, self.mcpRows, { updatesDone: 0 }).select();
      },
      update(table: unknown) {
        return makeTxClient(self.agentRows, self.mcpRows, { updatesDone: 0 }).update(table);
      },
    };

    return {
      isConfigured: () => true,
      getDb: () => db,
      healthCheck: async () => ({ configured: true, ok: !self.failOnTransaction }),
      close: async () => {},
    } as unknown as DatabaseManager;
  }
}

function makeNoopAgentAudit(): AgentAuditService {
  return {
    recordMandatoryAudit: async () => crypto.randomUUID(),
    appendRunEvent: async () => {},
  } as unknown as AgentAuditService;
}

function makeServices(fakeDb: FakeTransactionalDb | null, opts?: { strictMode?: boolean; separateMcpDb?: boolean }) {
  const strictMode = opts?.strictMode ?? true;
  const dbManager = fakeDb ? fakeDb.createManager() : null;
  const mcpDbManager = opts?.separateMcpDb && fakeDb ? fakeDb.createManager() : dbManager;
  const mcpAudit = new McpAuditService({
    dbManager: null,
    strictMode: false,
    customSink: { writeAuditEvent: async () => crypto.randomUUID() },
  });
  const mcpPermissions = new McpPermissionEngine({
    dbManager: mcpDbManager,
    auditService: mcpAudit,
    strictMode,
    defaultApprovalTtlSeconds: 900,
  });
  const agentApprovals = new AgentApprovalService({
    dbManager,
    auditService: makeNoopAgentAudit(),
    mcpPermissions,
    strictMode,
    defaultTtlSeconds: 900,
  });
  return { mcpPermissions, agentApprovals, dbManager };
}

function consumeArgs(overrides?: Partial<Parameters<AgentApprovalService['verifyAndConsumeLinkedApprovals']>[0]>) {
  return {
    agentApprovalId: AGENT_APPROVAL_ID,
    mcpApprovalId: MCP_APPROVAL_ID,
    tenantId: TENANT_A,
    runId: RUN_ID,
    stepId: STEP_ID,
    idempotencyKey: IDEM_KEY,
    expectedArgsSha256: AGENT_ARGS_HASH,
    expectedMcp: {
      serverId: SERVER_ID,
      toolId: TOOL_ID,
      requestedByUserId: USER_ID,
      argsSha256: MCP_ARGS_HASH,
      toolSchemaHash: TOOL_SCHEMA_HASH,
    },
    ...overrides,
  };
}

test('1. Both approvals consumed atomically inside ONE PostgreSQL transaction', async () => {
  const fakeDb = new FakeTransactionalDb();
  const { agentRow, mcpRow } = makeRows();
  fakeDb.seed(agentRow, mcpRow);
  const { agentApprovals } = makeServices(fakeDb);

  const res = await agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs());

  assert.equal(fakeDb.transactionCount, 1);
  assert.equal(fakeDb.commitCount, 1);
  assert.equal(fakeDb.rollbackCount, 0);
  assert.deepEqual(fakeDb.updateCalls, ['mcp_approvals', 'approval_requests']);
  assert.ok(res.agentApproval.consumedAt);
  assert.equal(res.mcpApprovalId, MCP_APPROVAL_ID);
  assert.ok(fakeDb.agentRows.get(AGENT_APPROVAL_ID)?.consumedAt instanceof Date);
  assert.ok(fakeDb.mcpRows.get(MCP_APPROVAL_ID)?.consumedAt instanceof Date);
});

test('2. First update succeeds but second fails (zero rows or DB error): FULL ROLLBACK', async () => {
  const dbZero = new FakeTransactionalDb();
  dbZero.failOnSecondUpdate = 'zero_rows';
  const rowsA = makeRows();
  dbZero.seed(rowsA.agentRow, rowsA.mcpRow);
  const svcZero = makeServices(dbZero);

  await assert.rejects(
    () => svcZero.agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ConflictError
  );
  assert.equal(dbZero.transactionCount, 1);
  assert.equal(dbZero.commitCount, 0);
  assert.equal(dbZero.rollbackCount, 1);
  assert.equal(dbZero.mcpRows.get(MCP_APPROVAL_ID)?.consumedAt, null);
  assert.equal(dbZero.agentRows.get(AGENT_APPROVAL_ID)?.consumedAt, null);

  const dbErr = new FakeTransactionalDb();
  dbErr.failOnSecondUpdate = 'db_error';
  const rowsB = makeRows();
  dbErr.seed(rowsB.agentRow, rowsB.mcpRow);
  const svcErr = makeServices(dbErr);

  await assert.rejects(
    () => svcErr.agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ServiceUnavailableError
  );
  assert.equal(dbErr.rollbackCount, 1);
  assert.equal(dbErr.commitCount, 0);
  assert.equal(dbErr.mcpRows.get(MCP_APPROVAL_ID)?.consumedAt, null);
  assert.equal(dbErr.agentRows.get(AGENT_APPROVAL_ID)?.consumedAt, null);
});

test('3. Expired approval (either side) rejected before any update commits', async () => {
  const expired = new Date(Date.now() - 10_000);

  const dbExpMcp = new FakeTransactionalDb();
  const r1 = makeRows({ mcp: { expiresAt: expired } });
  dbExpMcp.seed(r1.agentRow, r1.mcpRow);
  await assert.rejects(
    () => makeServices(dbExpMcp).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ForbiddenError
  );
  assert.equal(dbExpMcp.updateCalls.length, 0);
  assert.equal(dbExpMcp.rollbackCount, 1);

  const dbExpAgent = new FakeTransactionalDb();
  const r2 = makeRows({ agent: { expiresAt: expired } });
  dbExpAgent.seed(r2.agentRow, r2.mcpRow);
  await assert.rejects(
    () => makeServices(dbExpAgent).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ForbiddenError
  );
  assert.equal(dbExpAgent.updateCalls.length, 0);
  assert.equal(dbExpAgent.rollbackCount, 1);
});

test('4. Already-consumed approval (either side) rejected with ConflictError', async () => {
  const usedAt = new Date(Date.now() - 5_000);

  const dbUsedMcp = new FakeTransactionalDb();
  const r1 = makeRows({ mcp: { consumedAt: usedAt } });
  dbUsedMcp.seed(r1.agentRow, r1.mcpRow);
  await assert.rejects(
    () => makeServices(dbUsedMcp).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ConflictError
  );
  assert.equal(dbUsedMcp.updateCalls.length, 0);

  const dbUsedAgent = new FakeTransactionalDb();
  const r2 = makeRows({ agent: { consumedAt: usedAt } });
  dbUsedAgent.seed(r2.agentRow, r2.mcpRow);
  await assert.rejects(
    () => makeServices(dbUsedAgent).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ConflictError
  );
  assert.equal(dbUsedAgent.updateCalls.length, 0);
});

test('5. Cross-tenant, pending, non-human, and hash-mismatch approvals strictly denied', async () => {
  const dbTenant = new FakeTransactionalDb();
  const rt = makeRows({ mcp: { tenantId: TENANT_B } });
  dbTenant.seed(rt.agentRow, rt.mcpRow);
  await assert.rejects(
    () => makeServices(dbTenant).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ForbiddenError
  );
  assert.equal(dbTenant.updateCalls.length, 0);

  const dbPending = new FakeTransactionalDb();
  const rp = makeRows({ mcp: { status: 'pending', decidedByUserId: null } });
  dbPending.seed(rp.agentRow, rp.mcpRow);
  await assert.rejects(
    () => makeServices(dbPending).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ForbiddenError
  );

  const dbNoHuman = new FakeTransactionalDb();
  const rh = makeRows({ agent: { status: 'approved', decidedByUser: null } });
  dbNoHuman.seed(rh.agentRow, rh.mcpRow);
  await assert.rejects(
    () => makeServices(dbNoHuman).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ForbiddenError
  );

  const { mcpPermissions, agentApprovals } = makeServices(null, { strictMode: false });
  await assert.rejects(
    () =>
      agentApprovals.decideApproval({
        approvalId: AGENT_APPROVAL_ID,
        tenantId: TENANT_A,
        decision: 'approved',
        decidedByUserId: ADMIN_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: true,
      }),
    ForbiddenError
  );
  await assert.rejects(
    () =>
      mcpPermissions.decideApproval({
        approvalId: MCP_APPROVAL_ID,
        tenantId: TENANT_A,
        decision: 'approved',
        decidedByUserId: ADMIN_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: true,
      }),
    ForbiddenError
  );

  const dbHash = new FakeTransactionalDb();
  const rHash = makeRows();
  dbHash.seed(rHash.agentRow, rHash.mcpRow);
  await assert.rejects(
    () =>
      makeServices(dbHash).agentApprovals.verifyAndConsumeLinkedApprovals(
        consumeArgs({
          expectedMcp: {
            serverId: SERVER_ID,
            toolId: TOOL_ID,
            requestedByUserId: USER_ID,
            argsSha256: '0'.repeat(64),
            toolSchemaHash: TOOL_SCHEMA_HASH,
          },
        })
      ),
    ForbiddenError
  );
  await assert.rejects(
    () =>
      makeServices(dbHash).agentApprovals.verifyAndConsumeLinkedApprovals(
        consumeArgs({
          expectedMcp: {
            serverId: SERVER_ID,
            toolId: TOOL_ID,
            requestedByUserId: USER_ID,
            argsSha256: MCP_ARGS_HASH,
            toolSchemaHash: 'f'.repeat(64),
          },
        })
      ),
    ForbiddenError
  );
  assert.equal(dbHash.updateCalls.length, 0);
});

test('6. Concurrent consumption allows strictly 1 winner and rejects all racers with ConflictError', async () => {
  const fakeDb = new FakeTransactionalDb();
  const { agentRow, mcpRow } = makeRows();
  fakeDb.seed(agentRow, mcpRow);
  const { agentApprovals } = makeServices(fakeDb);

  const attempts = await Promise.allSettled([
    agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
  ]);

  const fulfilled = attempts.filter((r) => r.status === 'fulfilled');
  const rejected = attempts.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 4);
  for (const r of rejected) {
    assert.ok(r.reason instanceof ConflictError);
  }
  assert.equal(fakeDb.commitCount, 1);
  assert.equal(fakeDb.rollbackCount, 4);
  assert.ok(fakeDb.agentRows.get(AGENT_APPROVAL_ID)?.consumedAt);
  assert.ok(fakeDb.mcpRows.get(MCP_APPROVAL_ID)?.consumedAt);
});

test('7. Database outage, mismatched DB managers, and strict-mode missing DB all fail closed (503)', async () => {
  const dbDown = new FakeTransactionalDb();
  dbDown.failOnTransaction = true;
  const rows = makeRows();
  dbDown.seed(rows.agentRow, rows.mcpRow);
  await assert.rejects(
    () => makeServices(dbDown).agentApprovals.verifyAndConsumeLinkedApprovals(consumeArgs()),
    ServiceUnavailableError
  );
  assert.equal(dbDown.mcpRows.get(MCP_APPROVAL_ID)?.consumedAt, null);
  assert.equal(dbDown.agentRows.get(AGENT_APPROVAL_ID)?.consumedAt, null);

  const dbSep = new FakeTransactionalDb();
  dbSep.seed(rows.agentRow, rows.mcpRow);
  await assert.rejects(
    () =>
      makeServices(dbSep, { separateMcpDb: true }).agentApprovals.verifyAndConsumeLinkedApprovals(
        consumeArgs()
      ),
    ServiceUnavailableError
  );
  assert.equal(dbSep.transactionCount, 0);

  await assert.rejects(
    () =>
      makeServices(null, { strictMode: true }).agentApprovals.verifyAndConsumeLinkedApprovals(
        consumeArgs()
      ),
    ServiceUnavailableError
  );

  const dbLinked = new FakeTransactionalDb();
  dbLinked.seed(rows.agentRow, rows.mcpRow);
  await assert.rejects(
    () =>
      makeServices(dbLinked).agentApprovals.verifyAndConsumeApproval({
        approvalId: AGENT_APPROVAL_ID,
        tenantId: TENANT_A,
        runId: RUN_ID,
        stepId: STEP_ID,
        idempotencyKey: IDEM_KEY,
        expectedArgsSha256: AGENT_ARGS_HASH,
      }),
    ForbiddenError
  );
  assert.equal(dbLinked.updateCalls.length, 0);
});

test('8. McpSecureExecutor delegates exclusively to consumeLinkedApprovals and aborts tool call on rollback', async () => {
  let toolInvoked = 0;
  let standaloneConsumeCalled = 0;
  let sharedConsumeCalled = 0;

  const runtime = new McpCoreRuntime({
    externalExecutionEnabled: true,
    allowStdio: false,
    stdioAllowedCommands: [],
    globalAllowedHosts: [],
    defaultTimeoutMs: 5000,
    maxOutputBytes: 1024,
    maxConcurrentExecutions: 4,
    approvalTtlSeconds: 900,
  });
  const mcpAudit = new McpAuditService({
    dbManager: null,
    strictMode: false,
    customSink: { writeAuditEvent: async () => crypto.randomUUID() },
  });
  const serverRegistry = new McpServerRegistryService({
    dbManager: null,
    auditService: mcpAudit,
    strictMode: false,
    transportPolicy: {
      allowStdio: false,
      stdioAllowedCommands: [],
      globalAllowedHosts: [],
      isStrictEnv: false,
    },
  });
  const toolRegistry = new McpToolRegistryService({
    dbManager: null,
    auditService: mcpAudit,
    strictMode: false,
  });
  const permissions = new McpPermissionEngine({
    dbManager: null,
    auditService: mcpAudit,
    strictMode: false,
    defaultApprovalTtlSeconds: 900,
  });
  const origConsume = permissions.consumeApproval.bind(permissions);
  permissions.consumeApproval = async (...args) => {
    standaloneConsumeCalled += 1;
    return origConsume(...args);
  };

  const server = await serverRegistry.createServer({
    tenantId: TENANT_A,
    name: 'CRM Bridge',
    slug: 'crm-tx',
    transport: 'streamable_http',
    endpointUrl: 'https://crm.example.com/mcp',
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  await serverRegistry.updateServer(server.id, TENANT_A, {
    externalExecutionApproved: true,
    isEnabled: true,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const disc = await toolRegistry.registerDiscoveredTools({
    serverId: server.id,
    tenantId: TENANT_A,
    rawTools: [
      {
        name: 'update',
        description: 'Update customer',
        inputSchema: {
          type: 'object',
          properties: { id: { type: 'string' } },
          required: ['id'],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false },
      },
    ],
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const tool = await toolRegistry.updateToolPolicy({
    toolId: disc.tools[0]!.id,
    tenantId: TENANT_A,
    isEnabled: true,
    permissionMode: 'require_approval',
    requiresHumanApproval: true,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const approval: McpApprovalRecord = await permissions.requestApproval({
    tenantId: TENANT_A,
    server,
    tool,
    requestedByUserId: USER_ID,
    requestedByRole: 'ADMIN',
    args: { id: 'cust-1' },
  });
  await permissions.decideApproval({
    approvalId: approval.id,
    tenantId: TENANT_A,
    decision: 'approved',
    decidedByUserId: ADMIN_ID,
    decidedByRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });

  const clientManager = {
    getSecretsForRedaction: () => [],
    getOrReconnectSession: async () => ({
      callTool: async () => {
        toolInvoked += 1;
        return { content: [{ type: 'text', text: 'ok' }], isError: false };
      },
    }),
    recordCallSuccess: async () => {},
    recordFailure: async () => {},
  } as unknown as McpClientManager;

  const executor = new McpSecureExecutor({
    runtime,
    serverRegistry,
    toolRegistry,
    permissions,
    clientManager,
    auditService: mcpAudit,
  });

  await assert.rejects(
    () =>
      executor.executeTool({
        subject: { userId: USER_ID, role: 'ADMIN', tenantId: TENANT_A, isAgentActor: true },
        serverId: server.id,
        toolId: tool.id,
        args: { id: 'cust-1' },
        approvalId: approval.id,
        consumeLinkedApprovals: async (ctx) => {
          sharedConsumeCalled += 1;
          assert.equal(ctx.mcpApprovalId, approval.id);
          assert.equal(ctx.toolSchemaHash, tool.schemaHash);
          assert.equal(ctx.argsSha256, computeCanonicalArgsHash({ id: 'cust-1' }));
          throw new ConflictError('simulated shared transaction rollback');
        },
      }),
    ConflictError
  );

  assert.equal(sharedConsumeCalled, 1);
  assert.equal(standaloneConsumeCalled, 0, 'Must NOT call standalone consumeApproval alongside shared tx');
  assert.equal(toolInvoked, 0, 'Tool must NEVER execute if shared approval transaction rolls back');
  const after = await permissions.getApproval(approval.id, TENANT_A);
  assert.equal(after.consumedAt, null, 'MCP approval must stay unconsumed after rollback');
});
