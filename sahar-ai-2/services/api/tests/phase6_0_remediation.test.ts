import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  PHASE6_PERMISSION_KEYS,
  type AgentActorContext,
  type RetrievedMemoryResult,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError, ValidationError } from '../src/lib/errors.js';
import { getPermissionsForRole, resolveTenantScope, type TokenVerifier, type VerifiedIdentity } from '../src/middleware/auth.js';
import {
  AgentCoreRuntime,
  AgentLeaseLostError,
  AgentMemoryBridge,
  InMemoryDevAgentCoordinator,
  RedisAgentCoordinator,
  computeCheckpointHash,
  createAgentEngine,
  verifyCheckpointIntegrity,
  type AgentAuditEntry,
  type DistributedLease,
} from '../src/services/agents/index.js';
import { createMcpEngine } from '../src/services/mcp/index.js';
import type { IMemoryRepository } from '../src/services/memory/memoryService.js';
import { EnvMasterKeyProvider } from '../src/services/vault/kmsProvider.js';
import type { RedisManager } from '../src/lib/redis.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const USER_B_ID = '33333333-3333-4333-8333-333333333333';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 9).toString('base64');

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

function makeFakeMemoryRepo(overrides: Partial<IMemoryRepository> = {}): IMemoryRepository {
  return {
    getSettings: async (ownerId) => ({
      ownerId,
      memoryEnabled: true,
      enabledCategories: ['business_context'],
      defaultRetentionPolicy: 'days_365',
      updatedAt: new Date().toISOString(),
    }),
    updateSettings: async (ownerId, patch) => ({
      ownerId,
      memoryEnabled: patch.memoryEnabled ?? true,
      enabledCategories: patch.enabledCategories ?? ['business_context'],
      defaultRetentionPolicy: patch.defaultRetentionPolicy ?? 'days_365',
      updatedAt: new Date().toISOString(),
    }),
    createMemory: async (ownerId, input) => ({
      id: 'mem-1',
      ownerId,
      content: input.content,
      category: input.category,
      sourceType: 'user_explicit',
      sourceConversationId: null,
      sourceMessageId: null,
      confidence: 0.8,
      importance: 0.7,
      visibility: 'private',
      retentionPolicy: 'days_365',
      expiresAt: null,
      hasEmbedding: false,
      lastAccessedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    listMemories: async () => [],
    searchHybrid: async () => [],
    updateMemory: async () => {
      throw new ForbiddenError('Access denied');
    },
    deleteMemory: async () => {
      throw new ForbiddenError('Access denied');
    },
    ...overrides,
  };
}

function makeMemoryResult(ownerId: string, content: string): RetrievedMemoryResult {
  const now = new Date().toISOString();
  return {
    memory: {
      id: `mem-${ownerId}`,
      ownerId,
      content,
      category: 'business_context',
      sourceType: 'user_explicit',
      sourceConversationId: null,
      sourceMessageId: null,
      confidence: 0.9,
      importance: 0.8,
      visibility: 'private',
      retentionPolicy: 'days_365',
      expiresAt: null,
      hasEmbedding: false,
      lastAccessedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    score: 0.92,
    matchType: 'lexical',
  };
}

// Minimal in-memory Lua-aware Redis fake supporting GET, SET NX PX, DEL, and the coordinator Lua scripts
function createMockRedisManager() {
  const store = new Map<string, { value: string; expiresAtMs: number }>();
  let failAll = false;

  const getValid = (key: string): string | null => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= Date.now()) {
      store.delete(key);
      return null;
    }
    return entry.value;
  };

  const client = {
    get: async (key: string) => {
      if (failAll) throw new Error('Redis connection refused');
      return getValid(key);
    },
    set: async (key: string, value: string, opts?: { NX?: boolean; PX?: number }) => {
      if (failAll) throw new Error('Redis connection refused');
      if (opts?.NX && getValid(key) !== null) return null;
      const ttl = opts?.PX ?? 60_000;
      store.set(key, { value, expiresAtMs: Date.now() + ttl });
      return 'OK';
    },
    del: async (key: string) => {
      if (failAll) throw new Error('Redis connection refused');
      return store.delete(key) ? 1 : 0;
    },
    eval: async (script: string, args: { keys: string[]; arguments: string[] }) => {
      if (failAll) throw new Error('Redis connection refused');
      const key = args.keys[0]!;
      const [arg1, arg2, arg3] = args.arguments;
      if (script.includes('PEXPIRE') && script.includes("GET")) {
        if (getValid(key) === arg1) {
          store.set(key, { value: arg1!, expiresAtMs: Date.now() + Number(arg2) });
          return 1;
        }
        return 0;
      }
      if (script.includes("SET") && script.includes("PX")) {
        if (getValid(key) === arg1) {
          store.set(key, { value: arg2!, expiresAtMs: Date.now() + Number(arg3) });
          return 1;
        }
        return 0;
      }
      if (script.includes("DEL") && script.includes("GET")) {
        if (getValid(key) === arg1) {
          store.delete(key);
          return 1;
        }
        return 0;
      }
      return 0;
    },
  };

  const manager = {
    isConfigured: () => true,
    getClient: async () => {
      if (failAll) throw new Error('Redis connection refused');
      return client;
    },
  } as unknown as RedisManager;

  return {
    manager,
    store,
    setFailAll: (v: boolean) => {
      failAll = v;
    },
  };
}

test('6.0-1: Phase 6 feature flags default to false and RBAC keys are additive', () => {
  const defaultEnv = makeEnv();
  assert.equal(defaultEnv.phase6.workflowTriggersEnabled, false);
  assert.equal(defaultEnv.phase6.marketplaceExternalExecutionEnabled, false);

  const enabledEnv = makeEnv({
    WORKFLOW_TRIGGERS_ENABLED: 'true',
    MARKETPLACE_EXTERNAL_EXECUTION_ENABLED: 'true',
  });
  assert.equal(enabledEnv.phase6.workflowTriggersEnabled, true);
  assert.equal(enabledEnv.phase6.marketplaceExternalExecutionEnabled, true);

  assert.equal(PHASE6_PERMISSION_KEYS.length, 12);
  const superPerms = new Set(getPermissionsForRole('SUPER_ADMIN'));
  const adminPerms = new Set(getPermissionsForRole('ADMIN'));
  const analystPerms = new Set(getPermissionsForRole('ANALYST'));
  const opPerms = new Set(getPermissionsForRole('OPERATOR'));
  const userPerms = new Set(getPermissionsForRole('USER'));

  for (const key of PHASE6_PERMISSION_KEYS) {
    assert.ok(superPerms.has(key), `SUPER_ADMIN missing ${key}`);
  }
  assert.ok(adminPerms.has('workflows.publish'));
  assert.equal(adminPerms.has('marketplace.publish'), false);
  assert.ok(analystPerms.has('evaluations.read'));
  assert.equal(analystPerms.has('evaluations.run'), false);
  assert.ok(opPerms.has('workflows.run'));
  assert.equal(opPerms.has('workflows.publish'), false);
  assert.deepEqual(Array.from(userPerms), ['chat.use']);
});

test('6.0-2 (P0 Backlog #10): docker-compose boots official migrations 0000-0006 instead of init.sql', () => {
  const compose = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.yml'), 'utf8');
  assert.equal(compose.includes('infra/db/init.sql'), false);
  assert.equal(compose.includes('docker-entrypoint-initdb.d'), false);
  assert.ok(compose.includes('migrate:'));
  assert.ok(compose.includes('services/api/dist/src/db/migrate.js'));
  assert.ok(compose.includes('./services/api/src/db/migrations:/app/services/api/dist/src/db/migrations:ro'));
  assert.ok(compose.includes('condition: service_completed_successfully'));

  const migrationsDir = path.join(REPO_ROOT, 'services/api/src/db/migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  assert.deepEqual(files.slice(0, 7), [
    '0000_phase1_init.sql',
    '0001_phase2_providers.sql',
    '0002_phase3_conversations_memory.sql',
    '0003_phase3_security_remediation.sql',
    '0004_phase4_mcp_engine.sql',
    '0005_phase5_agent_engine.sql',
    '0006_phase5_integration_remediation.sql',
  ]);
});

test('6.0-3 (P1 Backlog #13): resolveTenantScope fails closed on missing, invalid, or spoofed headers', () => {
  assert.throws(
    () => resolveTenantScope({ headers: {} } as never),
    UnauthorizedError
  );
  assert.throws(
    () =>
      resolveTenantScope({
        authUser: { id: USER_A_ID, role: 'USER', isActive: false },
        headers: {},
      } as never),
    UnauthorizedError
  );
  assert.throws(
    () =>
      resolveTenantScope({
        authUser: { id: USER_A_ID, role: 'ADMIN', isActive: true },
        headers: { 'x-tenant-id': 'bad tenant with spaces!' },
      } as never),
    ValidationError
  );
  assert.throws(
    () =>
      resolveTenantScope({
        authUser: { id: USER_A_ID, role: 'ADMIN', isActive: true },
        headers: { 'x-tenant-id': `user:${USER_B_ID}` },
      } as never),
    ForbiddenError
  );
  assert.throws(
    () =>
      resolveTenantScope({
        authUser: { id: ADMIN_ID, role: 'SUPER_ADMIN', isActive: true },
        authIdentity: { isAgentActor: true },
        headers: { 'x-tenant-id': `user:${USER_B_ID}` },
      } as never),
    ForbiddenError
  );

  const own = resolveTenantScope({
    authUser: { id: USER_A_ID, role: 'USER', isActive: true },
    headers: { 'x-tenant-id': `user:${USER_A_ID}` },
  } as never);
  assert.deepEqual(own, { tenantId: `user:${USER_A_ID}`, isCrossTenantOverride: false });

  const adminOverride = resolveTenantScope({
    authUser: { id: ADMIN_ID, role: 'SUPER_ADMIN', isActive: true },
    authIdentity: { isAgentActor: false },
    headers: { 'x-tenant-id': `user:${USER_B_ID}` },
  } as never);
  assert.deepEqual(adminOverride, {
    tenantId: `user:${USER_B_ID}`,
    isCrossTenantOverride: true,
  });
});

test('6.0-4 (P1 Backlog #13): AgentMemoryBridge enforces tenant isolation and does not swallow fail-closed errors', async () => {
  const searchedOwners: string[] = [];
  const repo = makeFakeMemoryRepo({
    searchHybrid: async (ownerId) => {
      searchedOwners.push(ownerId);
      return [makeMemoryResult(ownerId, `Private memory for ${ownerId}`)];
    },
  });
  const bridge = new AgentMemoryBridge(repo, { strictMode: true });

  // Missing tenant fails closed
  await assert.rejects(
    () => bridge.recallContextMemories({ tenantId: '', ownerId: USER_A_ID, query: 'secret' }),
    ForbiddenError
  );

  // Non-SUPER_ADMIN cross-tenant user namespace blocked
  await assert.rejects(
    () =>
      bridge.recallContextMemories({
        tenantId: `user:${USER_B_ID}`,
        ownerId: USER_A_ID,
        actorRole: 'ADMIN',
        query: 'secret',
      }),
    ForbiddenError
  );

  // SUPER_ADMIN cross-tenant without explicit opt-in blocked (no silent own-memory leak!)
  await assert.rejects(
    () =>
      bridge.recallContextMemories({
        tenantId: `user:${USER_B_ID}`,
        ownerId: ADMIN_ID,
        actorRole: 'SUPER_ADMIN',
        query: 'secret',
      }),
    ForbiddenError
  );
  assert.equal(searchedOwners.length, 0);

  // Explicit SUPER_ADMIN override queries TARGET owner, never admin's own ownerId
  const overrideRes = await bridge.recallContextMemories({
    tenantId: `user:${USER_B_ID}`,
    ownerId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
    allowCrossTenantAdminRecall: true,
    query: 'secret',
  });
  assert.deepEqual(searchedOwners, [USER_B_ID]);
  assert.equal(overrideRes.memories.length, 1);

  // Workspace tenant skips private user memories instead of leaking caller's personal memories
  const wsRes = await bridge.recallContextMemories({
    tenantId: 'tenant-workspace-a',
    ownerId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
    query: 'workspace query',
  });
  assert.equal(wsRes.crossTenantSkipped, true);
  assert.equal(wsRes.memories.length, 0);

  // Defense-in-depth rejects tampered repository returning cross-tenant row
  const leakyBridge = new AgentMemoryBridge(
    makeFakeMemoryRepo({
      searchHybrid: async () => [makeMemoryResult(USER_B_ID, 'Leaked memory')],
    })
  );
  await assert.rejects(
    () =>
      leakyBridge.recallContextMemories({
        tenantId: `user:${USER_A_ID}`,
        ownerId: USER_A_ID,
        actorRole: 'USER',
        query: 'test',
      }),
    ForbiddenError
  );

  // ServiceUnavailableError must NOT be swallowed
  const downBridge = new AgentMemoryBridge(
    makeFakeMemoryRepo({
      searchHybrid: async () => {
        throw new ServiceUnavailableError('pgvector down');
      },
    }),
    { strictMode: false }
  );
  await assert.rejects(
    () =>
      downBridge.recallContextMemories({
        tenantId: `user:${USER_A_ID}`,
        ownerId: USER_A_ID,
        actorRole: 'USER',
        query: 'test',
      }),
    ServiceUnavailableError
  );
});

test('6.0-5 (P1 Backlog #13): HTTP routes reject spoofed x-tenant-id (403) and audit SUPER_ADMIN override', async () => {
  const auditEvents: AgentAuditEntry[] = [];
  const identities: Record<string, VerifiedIdentity> = {
    'tok-admin-valid-1234': {
      uid: 'uid-admin',
      email: 'admin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Admin',
      isAgentActor: false,
    },
    'tok-user-valid-1234': {
      uid: 'uid-user',
      email: 'user@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'User',
      isAgentActor: false,
    },
  };
  const verifier: TokenVerifier = {
    isConfigured: () => true,
    verifyIdToken: async (tok) => {
      const id = identities[tok];
      if (!id) throw new Error('bad token');
      return id;
    },
  };

  const { app } = createApp({
    env: makeEnv(),
    tokenVerifier: verifier,
    agentAuditSink: async (entry) => {
      auditEvents.push(entry);
      return 'audit-1';
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // Non-SUPER_ADMIN spoofing x-tenant-id on /agents/runs -> 403
    const spoofAgents = await fetch(`${base}/api/v1/agents/runs`, {
      headers: {
        Authorization: 'Bearer tok-user-valid-1234',
        'x-tenant-id': 'tenant-victim',
      },
    });
    assert.equal(spoofAgents.status, 403);

    // Non-SUPER_ADMIN spoofing x-tenant-id on /mcp/servers -> 403
    const spoofMcp = await fetch(`${base}/api/v1/mcp/servers`, {
      headers: {
        Authorization: 'Bearer tok-user-valid-1234',
        'x-tenant-id': 'tenant-victim',
      },
    });
    assert.equal(spoofMcp.status, 403);

    // SUPER_ADMIN explicit cross-tenant override succeeds and emits audit event
    const adminRes = await fetch(`${base}/api/v1/agents/runs`, {
      headers: {
        Authorization: 'Bearer tok-admin-valid-1234',
        'x-tenant-id': 'tenant-target',
      },
    });
    assert.equal(adminRes.status, 200);
    assert.ok(
      auditEvents.some(
        (e) =>
          e.eventType === 'authz.super_admin_tenant_override' &&
          e.tenantId === 'tenant-target'
      )
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('6.0-6 (P2 Backlog #14): owner-scoped idempotency lifecycle & safe scheduler failure release', async () => {
  // Verify atomic owner-checked ops on Redis coordinator
  const redis = createMockRedisManager();
  const rCoord = new RedisAgentCoordinator(redis.manager);
  assert.equal(await rCoord.claimIdempotencyKey('k1', 10_000, 'in_flight:owner-a'), true);
  assert.equal(await rCoord.claimIdempotencyKey('k1', 10_000, 'in_flight:owner-b'), false);
  // Foreign worker cannot release or complete active owner's key
  assert.equal(await rCoord.releaseIdempotencyKeyIfOwned('k1', 'in_flight:owner-b'), false);
  assert.equal(
    await rCoord.markIdempotencyCompletedIfOwned('k1', 'in_flight:owner-b', 'bad', 10_000),
    false
  );
  // Owner can release its own key
  assert.equal(await rCoord.releaseIdempotencyKeyIfOwned('k1', 'in_flight:owner-a'), true);
  assert.equal(await rCoord.getIdempotencyEntry('k1'), null);

  // Verify scheduler releases failed key instead of leaving it stuck for 24h
  const env = makeEnv();
  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: env.vault.masterKeyB64,
    activeKeyVersion: 1,
    previousKeys: [],
    nodeEnv: 'test',
  });
  const mcpEngine = createMcpEngine({ env, dbManager: null, masterKeyProvider, strictMode: false });
  const agentEngine = createAgentEngine({
    env,
    dbManager: null,
    redisManager: null,
    mcpEngine,
    memoryRepo: null,
    strictMode: false,
    modelCaller: null,
  });

  // Disabled scheduler loop MUST be a no-op
  assert.equal(
    agentEngine.scheduler.startLoop({
      triggerRun: async () => ({ runId: 'never' }),
    }),
    false
  );

  const sched = await agentEngine.scheduler.createSchedule({
    tenantId: 'tenant-s1',
    ownerId: ADMIN_ID,
    ownerRole: 'SUPER_ADMIN',
    name: 'Retryable Report',
    cronExpression: 'every:15m',
    goal: 'Build report',
    maxConcurrentRuns: 1,
  });
  await agentEngine.scheduler.setScheduleEnabled(sched.id, 'tenant-s1', true, {
    userId: ADMIN_ID,
    role: 'SUPER_ADMIN',
  });

  const tickTime = new Date(Date.now() + 30 * 60 * 1000);
  // First attempt fails -> key MUST be released, nextRunAt remains retryable
  const failedTick = await agentEngine.scheduler.runDueTick({
    now: tickTime,
    forceWhenDisabledForTest: true,
    triggerRun: async () => {
      throw new Error('transient downstream timeout');
    },
  });
  assert.equal(failedTick.failed, 1);
  assert.equal(failedTick.triggered, 0);
  assert.equal(failedTick.releasedKeys.length, 1);
  assert.ok(failedTick.releasedKeys[0]!.startsWith('sched:tenant-s1:'));

  // Immediate retry succeeds cleanly (NOT stuck for 24h!)
  const retryTick = await agentEngine.scheduler.runDueTick({
    now: tickTime,
    forceWhenDisabledForTest: true,
    triggerRun: async () => ({ runId: 'run-recovered-1' }),
  });
  assert.equal(retryTick.triggered, 1);
  assert.deepEqual(retryTick.runIds, ['run-recovered-1']);

  // Third tick at tickTime sees advanced nextRunAt (never re-fired)
  const nextTick = await agentEngine.scheduler.runDueTick({
    now: tickTime,
    forceWhenDisabledForTest: true,
    triggerRun: async () => ({ runId: 'run-dup-should-skip' }),
  });
  assert.equal(nextTick.triggered, 0);

  // Even if a stale worker still sees the original window's nextRunAt, the completed
  // idempotency key deduplicates the run cleanly (skipped === 1)
  const devMap = (agentEngine.scheduler as unknown as { devSchedules: Map<string, { nextRunAt: string | null }> }).devSchedules;
  const orig = devMap.get(sched.id)!;
  const failedWindow = failedTick.releasedKeys[0]!.split(':').pop()!;
  const origNextIso = new Date(Number(failedWindow) * 60_000).toISOString();
  devMap.set(sched.id, { ...orig, nextRunAt: origNextIso });

  const dupTick = await agentEngine.scheduler.runDueTick({
    now: tickTime,
    forceWhenDisabledForTest: true,
    triggerRun: async () => ({ runId: 'run-dup-should-skip' }),
  });
  assert.equal(dupTick.triggered, 0);
  assert.equal(dupTick.skipped, 1);
});

test('6.0-7 (P3 Backlog #15): lease renewal fencing aborts stale worker and Redis outage fails closed', async () => {
  const redis = createMockRedisManager();
  const rCoord = new RedisAgentCoordinator(redis.manager);
  const lease = await rCoord.acquireLease('run:test-1', 5000);
  assert.ok(lease);
  assert.equal(await rCoord.renewLease(lease, 0), false);
  assert.equal(await rCoord.renewLease({ ...lease, token: 'wrong-token' }, 5000), false);
  assert.equal(await rCoord.renewLease(lease, 5000), true);
  // Redis outage throws ServiceUnavailableError
  redis.setFailAll(true);
  await assert.rejects(() => rCoord.renewLease(lease, 5000), ServiceUnavailableError);

  // Build runtime with fast heartbeat to verify stale-owner fencing
  const env = makeEnv();
  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: env.vault.masterKeyB64,
    activeKeyVersion: 1,
    previousKeys: [],
    nodeEnv: 'test',
  });
  const mcpEngine = createMcpEngine({ env, dbManager: null, masterKeyProvider, strictMode: false });

  // Case A: Lease lost (renewLease returns false) mid-step -> abort & DO NOT overwrite run status
  let renewReturns = false;
  const memCoord = new InMemoryDevAgentCoordinator();
  const fencedCoord = Object.create(memCoord) as InMemoryDevAgentCoordinator;
  fencedCoord.renewLease = async (_l: DistributedLease) => renewReturns;

  const engineA = createAgentEngine({
    env,
    dbManager: null,
    redisManager: null,
    mcpEngine,
    memoryRepo: null,
    strictMode: false,
    customCoordinator: fencedCoord,
    modelCaller: {
      complete: async ({ signal }) => {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 250);
          signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(signal.reason ?? new Error('aborted'));
          }, { once: true });
        });
        return {
          text: 'should not finish',
          providerSlug: 'mock',
          modelId: 'm1',
          modelEntry: null,
          usage: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
            cachedInputTokens: null,
            estimatedCostUsd: 0,
            actualCostUsd: 0,
            costSource: 'unavailable',
          },
        };
      },
    },
  });

  const fastRuntime = new AgentCoreRuntime({
    coordinator: fencedCoord,
    auditService: engineA.auditService,
    budgetManager: engineA.budgetManager,
    registry: engineA.registry,
    checkpoints: engineA.checkpoints,
    approvals: engineA.approvals,
    memoryBridge: engineA.memoryBridge,
    toolBridge: engineA.toolBridge,
    planner: engineA.planner,
    orchestrator: engineA.orchestrator,
    scheduler: engineA.scheduler,
    defaultBudgets: engineA.runtime['defaultBudgets'],
    maxConcurrentRuns: 5,
    leaseTtlMs: 5000,
    heartbeatIntervalMs: 30,
    modelCaller: {
      complete: async ({ signal }) => {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 400);
          signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(signal.reason ?? new Error('aborted'));
          }, { once: true });
        });
        return {
          text: 'should not commit',
          providerSlug: 'mock',
          modelId: 'm1',
          modelEntry: null,
          usage: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
            cachedInputTokens: null,
            estimatedCostUsd: 0,
            actualCostUsd: 0,
            costSource: 'unavailable',
          },
        };
      },
    },
  });

  const actor: AgentActorContext = {
    userId: ADMIN_ID,
    role: 'SUPER_ADMIN',
    tenantId: 'tenant-lease',
    isAgentActor: false,
    requestId: 'req-lease-1',
  };

  await assert.rejects(
    () => fastRuntime.startRun({ actor, goal: 'Run that loses lease' }),
    (err: unknown) => err instanceof AgentLeaseLostError && (err as { code: string }).code === 'AGENT_LEASE_LOST'
  );

  // Verify run was NOT falsely overwritten to 'failed' or 'completed'
  const runs = await engineA.checkpoints.listRuns('tenant-lease');
  assert.equal(runs.length, 1);
  assert.notEqual(runs[0]!.status, 'failed');
  assert.notEqual(runs[0]!.status, 'completed');
  const events = await engineA.auditService.listRunEvents(runs[0]!.id, 'tenant-lease');
  assert.ok(events.some((e) => e.eventType === 'lease_lost_fenced'));
  assert.equal(events.some((e) => e.eventType === 'run_completed'), false);

  // Case B: gracefulShutdown aborts active in-flight run cleanly
  renewReturns = true;
  const runPromise = fastRuntime.startRun({ actor, goal: 'Run stopped by shutdown' });
  const runRejected = assert.rejects(() => runPromise);
  await new Promise((r) => setTimeout(r, 40));
  const shutRes = await fastRuntime.gracefulShutdown(1_000);
  assert.equal(shutRes.abortedRuns, 1);
  await runRejected;
});

test('6.0-8 (P4): checkpoint hash canonical stability & accurate migration 0005/0006 trigger verification', () => {
  const payloadA = {
    runId: 'run-cp-1',
    checkpointSeq: 2,
    status: 'running' as const,
    completedStepIds: ['s2', 's1'],
    executedIdempotencyKeys: ['k2', 'k1'],
    stateSnapshotRedacted: { outputs: { a: { z: 1, a: 2 }, b: true } },
    usageSnapshot: {
      stepsExecuted: 2,
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      estimatedCostUsd: 0.001,
      actualCostUsd: 0,
      totalCostUsd: 0.001,
      subAgentsSpawned: 0,
      elapsedMs: 120,
      unpricedCalls: 0,
    },
  };
  const payloadB = {
    ...payloadA,
    completedStepIds: ['s1', 's2'],
    executedIdempotencyKeys: ['k1', 'k2'],
    stateSnapshotRedacted: { outputs: { b: true, a: { a: 2, z: 1 } } },
  };
  const hashA = computeCheckpointHash(payloadA);
  const hashB = computeCheckpointHash(payloadB);
  assert.equal(hashA, hashB);

  const cp = {
    id: 'cp-1',
    tenantId: 'tenant-cp',
    ...payloadB,
    snapshotSha256: hashA,
    createdAt: new Date().toISOString(),
  };
  assert.equal(verifyCheckpointIntegrity(cp), true);
  assert.equal(
    verifyCheckpointIntegrity({
      ...cp,
      stateSnapshotRedacted: { outputs: { tampered: true } },
    }),
    false
  );

  // Confirm historical migration 0005 lacks agent_checkpoints trigger (documented for 0007)
  const m0005 = fs.readFileSync(
    path.join(REPO_ROOT, 'services/api/src/db/migrations/0005_phase5_agent_engine.sql'),
    'utf8'
  );
  const m0006 = fs.readFileSync(
    path.join(REPO_ROOT, 'services/api/src/db/migrations/0006_phase5_integration_remediation.sql'),
    'utf8'
  );
  assert.equal(m0005.includes('trg_agent_checkpoints_no_mutation'), false);
  assert.equal(m0006.includes('trg_agent_checkpoints_no_mutation'), false);
  assert.ok(m0006.includes('trg_mcp_execution_events_no_mutation'));
  assert.ok(m0006.includes('trg_agent_run_events_no_mutation'));
  assert.ok(m0006.includes('ON DELETE RESTRICT'));
});
