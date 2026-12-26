import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type {
  AgentActorContext,
  AgentCheckpointRecord,
  ModelRegistryEntry,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv, type AppEnv } from '../src/config/env.js';
import type { DatabaseManager } from '../src/db/index.js';
import { canonicalizeJson, computeCanonicalSha256 } from '../src/lib/canonicalJson.js';
import { ConflictError, ForbiddenError, ServiceUnavailableError } from '../src/lib/errors.js';
import type { RedisManager } from '../src/lib/redis.js';
import {
  computeCheckpointHash,
  computeLegacyCheckpointHash,
  computeToolIdempotencyKey,
  createAgentEngine,
  createRoutedAgentModelCaller,
  verifyCheckpointIntegrity,
} from '../src/services/agents/index.js';
import {
  InMemoryDevMcpRateLimiter,
  RedisMcpRateLimiter,
  createMcpEngine,
  createMcpRateLimiter,
  type McpSessionHandle,
  type McpTransportFactory,
} from '../src/services/mcp/index.js';
import { EnvMasterKeyProvider } from '../src/services/vault/kmsProvider.js';
import { SecretVaultService } from '../src/services/vault/secretVault.js';
import { ProviderRegistryService } from '../src/services/providers/registry.js';
import { ModelRouterService } from '../src/services/router/modelRouter.js';
import { UsageTrackerService } from '../src/services/usage/usageTracker.js';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ACTOR: AgentActorContext = {
  userId: ADMIN_ID,
  role: 'SUPER_ADMIN',
  tenantId: 'tenant-a',
  isAgentActor: false,
  requestId: 'req-remediation-test',
};

function makeEnv(overrides: Record<string, string> = {}): AppEnv {
  return loadEnv({
    NODE_ENV: 'test',
    APP_ENV: 'local',
    SQL_HOST: '',
    REDIS_HOST: '',
    VAULT_MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
    SUPER_ADMIN_EMAILS: 'admin@sahar-ai-test.local',
    MCP_EXTERNAL_EXECUTION_ENABLED: 'true',
    MCP_ALLOW_STDIO: 'false',
    AGENT_SCHEDULER_ENABLED: 'false',
    ...overrides,
  });
}

function makeVerifiedModel(inputPer1m = 0.15, outputPer1m = 0.6): ModelRegistryEntry {
  return {
    id: 'm1',
    providerSlug: 'openai',
    modelId: 'gpt-4o-mini',
    displayName: 'GPT-4o mini',
    contextWindow: 128000,
    inputModalities: ['text'],
    outputModalities: ['text'],
    supportsStreaming: true,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    supportsReasoning: false,
    pricing: {
      inputCostPer1m: inputPer1m,
      outputCostPer1m: outputPer1m,
      cachedInputCostPer1m: null,
      currency: 'USD',
      verified: true,
    },
    availabilityStatus: 'available',
    lastVerifiedAt: new Date().toISOString(),
    routingPriority: 1,
    speedTier: 'fast',
    qualityTier: 'standard',
    isEnabled: true,
    isManual: true,
  };
}

class MockMcpTransportFactory implements McpTransportFactory {
  public callCount = 0;

  async connect(): Promise<McpSessionHandle> {
    return {
      protocolVersion: '2025-11-25',
      capabilities: { tools: true, resources: false, prompts: false },
      listTools: async () => [
        {
          name: 'update_record',
          description: 'Mutating tool requiring human approval',
          inputSchema: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              filter: { type: 'object' },
            },
            required: ['id'],
            additionalProperties: false,
          },
          annotations: { destructiveHint: false, readOnlyHint: false },
        },
      ],
      callTool: async (toolName, args) => {
        this.callCount++;
        return {
          content: [{ type: 'text', text: `Executed ${toolName} for ${String(args.id ?? '')}` }],
        };
      },
      ping: async () => ({ ok: true, latencyMs: 1 }),
      close: async () => {},
    };
  }
}

class FakeRedisCluster {
  private readonly sortedSets = new Map<string, Array<{ score: number; member: string }>>();
  public failNextEval = false;

  public createManager(): RedisManager {
    const self = this;
    return {
      isConfigured: () => true,
      getClient: async () => ({
        eval: async (_script: string, opts: { keys: string[]; arguments: string[] }) => {
          if (self.failNextEval) {
            throw new Error('Redis connection lost');
          }
          const now = Number(opts.arguments[0]);
          const scopeCount = Number(opts.arguments[1]);
          const member = opts.arguments[2]!;
          const base = 3;

          // Evaluate all scopes first (mirrors MULTI_SCOPE_SLIDING_WINDOW_LUA)
          for (let i = 0; i < scopeCount; i++) {
            const key = opts.keys[i]!;
            const windowMs = Number(opts.arguments[base + i * 2]);
            const limit = Number(opts.arguments[base + i * 2 + 1]);
            const cutoff = now - windowMs;
            const filtered = (self.sortedSets.get(key) ?? []).filter((e) => e.score > cutoff);
            self.sortedSets.set(key, filtered);
            if (filtered.length >= limit) {
              const oldest = filtered[0]?.score ?? now;
              const retryAfter = Math.max(1, Math.floor(oldest + windowMs - now));
              return [0, i + 1, filtered.length, retryAfter];
            }
          }

          // Record hit across all scopes
          for (let i = 0; i < scopeCount; i++) {
            const key = opts.keys[i]!;
            const list = self.sortedSets.get(key) ?? [];
            list.push({ score: now, member });
            list.sort((a, b) => a.score - b.score);
            self.sortedSets.set(key, list);
          }
          return [1, 0, 0, 0];
        },
      }),
    } as unknown as RedisManager;
  }
}

// ── Priority 1: Checkpoint Canonical JSON Hash ───────────────────────────────
test('P1. computeCheckpointHash is deterministic across JSONB key reordering, nested structures, primitives, and detects tampering', () => {
  const originalPayload = {
    runId: 'run-canonical-1',
    checkpointSeq: 2,
    status: 'awaiting_approval' as const,
    completedStepIds: ['step_b', 'step_a'],
    executedIdempotencyKeys: ['k_2', 'k_1'],
    stateSnapshotRedacted: {
      outputs: {
        step_a: {
          title: 'Recall',
          fencedOutput: 'ok',
          nested: { z: 1, a: [1, { y: true, x: null }, -0, 'hello'] },
        },
      },
      awaitingStepId: 'step_b',
      flag: false,
      empty: null,
    },
    usageSnapshot: {
      stepsExecuted: 1,
      subAgentsSpawned: 0,
      inputTokens: 120,
      outputTokens: 45,
      totalTokens: 165,
      estimatedCostUsd: 0.0012,
      actualCostUsd: 0,
      totalCostUsd: 0.0012,
      elapsedMs: 320,
      unpricedCalls: 0,
      hasUnpricedUsage: false,
    },
  };

  // Simulate PostgreSQL jsonb key reordering (length asc, then lexicographical)
  const jsonbReorderedPayload = {
    runId: 'run-canonical-1',
    checkpointSeq: 2,
    status: 'awaiting_approval' as const,
    completedStepIds: ['step_a', 'step_b'],
    executedIdempotencyKeys: ['k_1', 'k_2'],
    stateSnapshotRedacted: {
      flag: false,
      empty: null,
      outputs: {
        step_a: {
          title: 'Recall',
          nested: { a: [1, { x: null, y: true }, 0, 'hello'], z: 1 },
          fencedOutput: 'ok',
        },
      },
      awaitingStepId: 'step_b',
    },
    usageSnapshot: {
      elapsedMs: 320,
      inputTokens: 120,
      totalTokens: 165,
      outputTokens: 45,
      totalCostUsd: 0.0012,
      actualCostUsd: 0,
      stepsExecuted: 1,
      unpricedCalls: 0,
      estimatedCostUsd: 0.0012,
      hasUnpricedUsage: false,
      subAgentsSpawned: 0,
    },
  };

  const h1 = computeCheckpointHash(originalPayload);
  const h2 = computeCheckpointHash(jsonbReorderedPayload);
  assert.equal(h1, h2);

  const cp: AgentCheckpointRecord = {
    id: 'cp-1',
    runId: originalPayload.runId,
    tenantId: 'tenant-a',
    checkpointSeq: originalPayload.checkpointSeq,
    status: originalPayload.status,
    completedStepIds: [...jsonbReorderedPayload.completedStepIds],
    executedIdempotencyKeys: [...jsonbReorderedPayload.executedIdempotencyKeys],
    stateSnapshotRedacted: jsonbReorderedPayload.stateSnapshotRedacted,
    usageSnapshot: jsonbReorderedPayload.usageSnapshot,
    snapshotSha256: h1,
    createdAt: new Date().toISOString(),
  };
  assert.equal(verifyCheckpointIntegrity(cp), true);

  // Array order MUST matter
  const arrayReordered = structuredClone(cp);
  ((arrayReordered.stateSnapshotRedacted.outputs as Record<string, Record<string, Record<string, unknown>>>)
    .step_a!.nested!.a as unknown[]) = [{ x: null, y: true }, 1, 0, 'hello'];
  assert.equal(verifyCheckpointIntegrity(arrayReordered), false);

  // Tampered primitive value MUST fail
  const tampered = structuredClone(cp);
  tampered.usageSnapshot.inputTokens = 121;
  assert.equal(verifyCheckpointIntegrity(tampered), false);

  // Backward compatibility with legacy pre-fix hash
  const legacyHash = computeLegacyCheckpointHash(originalPayload);
  assert.equal(
    verifyCheckpointIntegrity({ ...cp, ...originalPayload, snapshotSha256: legacyHash }),
    true
  );
  assert.equal(verifyCheckpointIntegrity({ ...tampered, snapshotSha256: legacyHash }), false);

  // Unsupported values MUST be rejected explicitly
  assert.throws(() => canonicalizeJson({ bad: undefined }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: Number.NaN }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: Number.POSITIVE_INFINITY }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: 10n }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: () => {} }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: Symbol('x') }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: new Date() }), TypeError);
  assert.throws(() => canonicalizeJson({ bad: new Map() }), TypeError);
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.throws(() => canonicalizeJson(circular), TypeError);
});

// ── Priority 2: Phase 2 AI Provider Router Integration ───────────────────────
test('P2. Agent engine routes requests through Phase 2 ModelRouterService, tracks usage, and fails closed when unconfigured', async () => {
  const env = makeEnv();
  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: env.vault.masterKeyB64,
    activeKeyVersion: 1,
    previousKeys: [],
    nodeEnv: 'test',
  });
  const vault = new SecretVaultService({ dbManager: null, masterKeyProvider });
  const registry = new ProviderRegistryService({ env, dbManager: null, vault });
  const usageTracker = new UsageTrackerService(null, { strictMode: false });
  const modelRouter = new ModelRouterService({ registry, dbManager: null });

  const routedCalls: Array<{ mode: string; userId: string; requestedProvider?: string | null }> = [];
  const fakeModelEntry = makeVerifiedModel(0.15, 0.6);

  // Mock router response (no external API calls)
  modelRouter.generateWithFallback = async (req) => {
    routedCalls.push({
      mode: req.mode,
      userId: req.userId,
      requestedProvider: req.requestedProvider,
    });
    return {
      result: {
        text: 'Routed planning analysis completed',
        providerSlug: 'openai',
        modelId: 'gpt-4o-mini',
        finishReason: 'stop',
        toolCalls: [],
        usage: {
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
          cachedInputTokens: null,
          estimatedCostUsd: null,
          actualCostUsd: null,
          costSource: 'unavailable',
        },
        warnings: [],
      },
      decision: {
        id: 'dec-1',
        mode: req.mode,
        requestedProvider: req.requestedProvider ?? null,
        requestedModel: req.requestedModel ?? null,
        selectedProvider: 'openai',
        selectedModel: 'gpt-4o-mini',
        switchedFromPrimary: false,
        switchReason: null,
        explanation: 'Mock routed selection',
        requiredCapabilities: [],
        candidatesConsidered: [],
        timestamp: new Date().toISOString(),
      },
    };
  };
  const origListModels = registry.listModels.bind(registry);
  registry.listModels = (slug) => (slug === 'openai' ? [fakeModelEntry] : origListModels(slug));

  const mcpEngine = createMcpEngine({ env, dbManager: null, masterKeyProvider, strictMode: false });
  const agentEngine = createAgentEngine({
    env,
    dbManager: null,
    redisManager: null,
    mcpEngine,
    memoryRepo: null,
    strictMode: false,
    modelRouter,
    providerRegistry: registry,
    usageTracker,
  });

  const run = await agentEngine.runtime.startRun({
    actor: ADMIN_ACTOR,
    goal: 'Summarize project milestones via Phase 2 router',
    providedSteps: [
      {
        stepId: 'reason_1',
        order: 0,
        title: 'Analyze via router',
        description: '',
        type: 'llm_reasoning',
        dependsOn: [],
        riskLevel: 'low',
        idempotent: true,
        requiresApproval: false,
        timeoutMs: 5000,
        maxRetries: 0,
      },
    ],
  });

  assert.equal(run.status, 'completed');
  assert.equal(routedCalls.length, 1);
  assert.equal(routedCalls[0]!.userId, ADMIN_ID);
  assert.equal(usageTracker.getSummary().totalRequests, 1);
  assert.equal(usageTracker.getSummary().totalInputTokens, 100);
  assert.ok(run.usage.estimatedCostUsd > 0);

  // Fail closed when router has no configured provider/key
  const unconfiguredRouter = new ModelRouterService({ registry, dbManager: null });
  const failingCaller = createRoutedAgentModelCaller({
    modelRouter: unconfiguredRouter,
    registry,
    usageTracker,
    strictMode: false,
  });
  await assert.rejects(
    () =>
      failingCaller.complete({
        userId: ADMIN_ID,
        messages: [{ role: 'user', content: 'Must fail closed' }],
      }),
    ServiceUnavailableError
  );

  // Strict mode rejects creating agent engine without Phase 2 router wiring
  const fakeRedis = new FakeRedisCluster().createManager();
  assert.throws(
    () =>
      createAgentEngine({
        env,
        dbManager: null,
        redisManager: fakeRedis,
        mcpEngine,
        memoryRepo: null,
        strictMode: true,
      }),
    ServiceUnavailableError
  );

  // createApp wires Phase 2 router into agentEngine by default (not null)
  const bundle = createApp({ env });
  const appRuntime = bundle.agentEngine.runtime as unknown as { modelCaller: unknown };
  assert.ok(appRuntime.modelCaller !== null && appRuntime.modelCaller !== undefined);
});

// ── Priority 3: Unified & Atomic Approval Lifecycle ──────────────────────────
test('P3. Linked Phase 4/5 approvals pause together, never consume prematurely, block agents, and prevent concurrent double-consumption', async () => {
  const env = makeEnv();
  const masterKeyProvider = new EnvMasterKeyProvider({
    masterKeyB64: env.vault.masterKeyB64,
    activeKeyVersion: 1,
    previousKeys: [],
    nodeEnv: 'test',
  });
  const mcpFactory = new MockMcpTransportFactory();
  const mcpEngine = createMcpEngine({
    env,
    dbManager: null,
    masterKeyProvider,
    strictMode: false,
    transportFactory: mcpFactory,
  });
  const agentEngine = createAgentEngine({
    env,
    dbManager: null,
    redisManager: null,
    mcpEngine,
    memoryRepo: null,
    strictMode: false,
    modelCaller: null,
  });

  const server = await mcpEngine.serverRegistry.createServer({
    tenantId: 'tenant-a',
    name: 'CRM Bridge',
    transport: 'streamable_http',
    endpointUrl: 'https://mcp.example.com/v1',
    allowedHosts: ['mcp.example.com'],
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  await mcpEngine.serverRegistry.updateServer(server.id, 'tenant-a', {
    externalExecutionApproved: true,
    isEnabled: true,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const discovered = await mcpEngine.toolRegistry.registerDiscoveredTools({
    serverId: server.id,
    tenantId: 'tenant-a',
    rawTools: [
      {
        name: 'update_record',
        description: 'Updates a record',
        inputSchema: {
          type: 'object',
          properties: { id: { type: 'string' }, filter: { type: 'object' } },
          required: ['id'],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false },
      },
    ],
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const tool = await mcpEngine.toolRegistry.updateToolPolicy({
    toolId: discovered.tools[0]!.id,
    tenantId: 'tenant-a',
    isEnabled: true,
    permissionMode: 'require_approval',
    requiresHumanApproval: true,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  await mcpEngine.permissions.upsertPermission({
    toolId: tool.id,
    serverId: server.id,
    tenantId: 'tenant-a',
    subjectType: 'role',
    subjectId: 'SUPER_ADMIN',
    canRead: true,
    canWrite: true,
    decision: 'require_approval',
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });

  const createdDef = await agentEngine.registry.createDefinition({
    tenantId: 'tenant-a',
    name: 'CRM Agent',
    allowedMcpToolNames: [`${server.slug}:${tool.toolName}`],
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });
  const def = await agentEngine.registry.updateDefinition(createdDef.id, 'tenant-a', {
    isEnabled: true,
    allowMcpTools: true,
    actorUserId: ADMIN_ID,
    actorRole: 'SUPER_ADMIN',
  });

  const paused = await agentEngine.runtime.startRun({
    actor: ADMIN_ACTOR,
    agentDefinitionId: def.id,
    goal: 'Update customer record safely',
    providedSteps: [
      {
        stepId: 'crm_update',
        order: 0,
        title: 'Update CRM record',
        description: 'Requires unified approval',
        type: 'mcp_tool',
        dependsOn: [],
        riskLevel: 'high',
        idempotent: false,
        requiresApproval: true,
        serverId: server.id,
        toolId: tool.id,
        toolQualifiedName: `${server.slug}:${tool.toolName}`,
        toolArgs: { id: 'cust-42', filter: { tier: 'gold' } },
        timeoutMs: 5000,
        maxRetries: 0,
      },
    ],
  });

  assert.equal(paused.status, 'awaiting_approval');
  const pendingAgent = await agentEngine.approvals.listApprovals({
    tenantId: 'tenant-a',
    status: 'pending',
  });
  assert.equal(pendingAgent.length, 1);
  const agentApproval = pendingAgent[0]!;
  assert.ok(agentApproval.mcpApprovalId, 'Expected linked Phase 4 mcpApprovalId to be created');

  // Agent actor MUST NEVER approve its own request
  await assert.rejects(
    () =>
      agentEngine.approvals.decideApproval({
        approvalId: agentApproval.id,
        tenantId: 'tenant-a',
        decision: 'approved',
        decidedByUserId: ADMIN_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: true,
      }),
    ForbiddenError
  );

  // Cross-tenant decision MUST fail
  await assert.rejects(
    () =>
      agentEngine.approvals.decideApproval({
        approvalId: agentApproval.id,
        tenantId: 'tenant-b',
        decision: 'approved',
        decidedByUserId: OTHER_USER_ID,
        decidedByRole: 'SUPER_ADMIN',
        isAgentActor: false,
      }),
    ForbiddenError
  );

  // Concurrent decide race: exactly 1 succeeds, 1 throws ConflictError
  const decideResults = await Promise.allSettled([
    agentEngine.approvals.decideApproval({
      approvalId: agentApproval.id,
      tenantId: 'tenant-a',
      decision: 'approved',
      decidedByUserId: ADMIN_ID,
      decidedByRole: 'SUPER_ADMIN',
      isAgentActor: false,
    }),
    agentEngine.approvals.decideApproval({
      approvalId: agentApproval.id,
      tenantId: 'tenant-a',
      decision: 'rejected',
      decidedByUserId: ADMIN_ID,
      decidedByRole: 'SUPER_ADMIN',
      isAgentActor: false,
    }),
  ]);
  const decideFulfilled = decideResults.filter((r) => r.status === 'fulfilled');
  const decideRejected = decideResults.filter((r) => r.status === 'rejected');
  assert.equal(decideFulfilled.length, 1);
  assert.equal(decideRejected.length, 1);
  assert.ok((decideRejected[0] as PromiseRejectedResult).reason instanceof ConflictError);

  // Ensure both records share the exact same decision
  const decidedAgent = await agentEngine.approvals.getApproval(agentApproval.id, 'tenant-a');
  const decidedMcp = await mcpEngine.permissions.getApproval(agentApproval.mcpApprovalId!, 'tenant-a');
  assert.equal(decidedAgent.status, decidedMcp.status);

  // Create a fresh approved pair to test non-premature consumption & concurrent consumption
  const paused2 = await agentEngine.runtime.startRun({
    actor: ADMIN_ACTOR,
    agentDefinitionId: def.id,
    goal: 'Second CRM update',
    providedSteps: [
      {
        stepId: 'crm_update_2',
        order: 0,
        title: 'Update CRM record 2',
        description: '',
        type: 'mcp_tool',
        dependsOn: [],
        riskLevel: 'high',
        idempotent: false,
        requiresApproval: true,
        serverId: server.id,
        toolId: tool.id,
        toolQualifiedName: `${server.slug}:${tool.toolName}`,
        toolArgs: { id: 'cust-99', filter: { tier: 'silver' } },
        timeoutMs: 5000,
        maxRetries: 0,
      },
    ],
  });
  const pending2 = (await agentEngine.approvals.listApprovals({ tenantId: 'tenant-a', status: 'pending' }))[0]!;
  await agentEngine.approvals.decideApproval({
    approvalId: pending2.id,
    tenantId: 'tenant-a',
    decision: 'approved',
    decidedByUserId: ADMIN_ID,
    decidedByRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });

  // Attempting resume with WRONG mcpApprovalId MUST fail WITHOUT consuming approval_requests
  await assert.rejects(
    () =>
      agentEngine.runtime.resumeRun({
        runId: paused2.id,
        actor: ADMIN_ACTOR,
        approvalId: pending2.id,
        mcpApprovalId: '99999999-9999-4999-8999-999999999999',
      }),
    ForbiddenError
  );
  const stillUnconsumed = await agentEngine.approvals.getApproval(pending2.id, 'tenant-a');
  assert.equal(stillUnconsumed.consumedAt, null, 'approval_requests must NOT be consumed on mismatched mcpApprovalId');

  // Resuming with ONLY approvalId now succeeds via the linked mcpApprovalId!
  const completed2 = await agentEngine.runtime.resumeRun({
    runId: paused2.id,
    actor: ADMIN_ACTOR,
    approvalId: pending2.id,
  });
  assert.equal(completed2.status, 'completed');
  assert.equal(mcpFactory.callCount, 1);

  const consumedAgent = await agentEngine.approvals.getApproval(pending2.id, 'tenant-a');
  const consumedMcp = await mcpEngine.permissions.getApproval(pending2.mcpApprovalId!, 'tenant-a');
  assert.ok(consumedAgent.consumedAt);
  assert.ok(consumedMcp.consumedAt);

  // Concurrent double-consume test on both Phase 4 and Phase 5 approvals
  const extraMcp = await mcpEngine.permissions.requestApproval({
    tenantId: 'tenant-a',
    server,
    tool,
    requestedByUserId: ADMIN_ID,
    requestedByRole: 'SUPER_ADMIN',
    args: { id: 'race-test' },
  });
  await mcpEngine.permissions.decideApproval({
    approvalId: extraMcp.id,
    tenantId: 'tenant-a',
    decision: 'approved',
    decidedByUserId: ADMIN_ID,
    decidedByRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });
  const mcpRace = await Promise.allSettled([
    mcpEngine.permissions.consumeApproval(extraMcp.id, 'tenant-a'),
    mcpEngine.permissions.consumeApproval(extraMcp.id, 'tenant-a'),
  ]);
  assert.equal(mcpRace.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(mcpRace.filter((r) => r.status === 'rejected').length, 1);

  const extraAgent = await agentEngine.approvals.requestApproval({
    tenantId: 'tenant-a',
    agentRunId: paused2.id,
    stepId: 'race_step',
    requestedByUserId: ADMIN_ID,
    requestedByRole: 'SUPER_ADMIN',
    actionType: 'automation',
    targetRef: 'race_target',
    payload: { action: 'ping' },
    idempotencyKey: 'idem-race',
    riskLevel: 'high',
  });
  await agentEngine.approvals.decideApproval({
    approvalId: extraAgent.id,
    tenantId: 'tenant-a',
    decision: 'approved',
    decidedByUserId: ADMIN_ID,
    decidedByRole: 'SUPER_ADMIN',
    isAgentActor: false,
  });
  const agentRace = await Promise.allSettled([
    agentEngine.approvals.verifyAndConsumeApproval({
      approvalId: extraAgent.id,
      tenantId: 'tenant-a',
      runId: paused2.id,
      stepId: 'race_step',
      idempotencyKey: 'idem-race',
      expectedArgsSha256: extraAgent.argsSha256!,
    }),
    agentEngine.approvals.verifyAndConsumeApproval({
      approvalId: extraAgent.id,
      tenantId: 'tenant-a',
      runId: paused2.id,
      stepId: 'race_step',
      idempotencyKey: 'idem-race',
      expectedArgsSha256: extraAgent.argsSha256!,
    }),
  ]);
  assert.equal(agentRace.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(agentRace.filter((r) => r.status === 'rejected').length, 1);
});

// ── Priority 4: Distributed Redis Lua MCP Rate Limiter ───────────────────────
test('P4. RedisMcpRateLimiter shares quotas atomically across multiple instances and fails closed in strict mode', async () => {
  const cluster = new FakeRedisCluster();
  const instanceA = new RedisMcpRateLimiter(cluster.createManager());
  const instanceB = new RedisMcpRateLimiter(cluster.createManager());

  const scopes = [
    { scope: 'tenant' as const, key: 'tenant-a', maxPerMinute: 10 },
    { scope: 'user' as const, key: 'tenant-a:u1', maxPerMinute: 10 },
    { scope: 'server' as const, key: 'tenant-a:srv1', maxPerMinute: 10 },
    { scope: 'tool' as const, key: 'tenant-a:u1:tool1', maxPerMinute: 3 },
  ];

  // 5 concurrent requests spread across two API instances -> strictly 3 allowed, 2 denied
  const results = await Promise.all([
    instanceA.checkAndConsume(scopes),
    instanceB.checkAndConsume(scopes),
    instanceA.checkAndConsume(scopes),
    instanceB.checkAndConsume(scopes),
    instanceA.checkAndConsume(scopes),
  ]);
  assert.equal(results.filter((r) => r.allowed).length, 3);
  const blocked = results.filter((r) => !r.allowed);
  assert.equal(blocked.length, 2);
  assert.equal(blocked[0]!.blockedScope, 'tool');

  // Redis outage MUST fail closed (503)
  cluster.failNextEval = true;
  await assert.rejects(() => instanceA.checkAndConsume(scopes), ServiceUnavailableError);

  // Strict mode rejects missing Redis and non-productionReady custom limiter
  assert.throws(
    () => createMcpRateLimiter({ redisManager: null, strictMode: true }),
    ServiceUnavailableError
  );
  const devLimiter = new InMemoryDevMcpRateLimiter();
  assert.equal(devLimiter.mode, 'memory_dev_only');
  assert.equal(devLimiter.productionReady, false);
  assert.throws(
    () =>
      createMcpRateLimiter({
        redisManager: null,
        strictMode: true,
        customRateLimiter: devLimiter,
      }),
    ServiceUnavailableError
  );
});

// ── Priority 5: UsageTrackerService Fail-Closed & Idempotency ────────────────
test('P5. UsageTrackerService fails closed on DB outage, recovers cleanly, and enforces idempotency', async () => {
  // Strict mode without DB throws on both write & read
  const strictNoDb = new UsageTrackerService(null, { strictMode: true });
  await assert.rejects(
    () =>
      strictNoDb.record({
        userId: ADMIN_ID,
        providerSlug: 'openai',
        modelId: 'gpt-4o-mini',
        routingMode: 'auto',
        usage: {
          inputTokens: 10,
          outputTokens: 5,
          totalTokens: 15,
          cachedInputTokens: null,
          estimatedCostUsd: null,
          actualCostUsd: null,
          costSource: 'unavailable',
        },
        durationMs: 120,
        status: 'ok',
        switchedViaFallback: false,
      }),
    ServiceUnavailableError
  );
  await assert.rejects(() => strictNoDb.getSummaryFromDb(), ServiceUnavailableError);

  // Mocked persistent DB outage & recovery + idempotency
  const stored = new Map<string, Record<string, unknown>>();
  let dbDown = false;
  const fakeDbManager = {
    isConfigured: () => true,
    getDb: () => ({
      insert: () => ({
        values: (row: Record<string, unknown>) => ({
          onConflictDoNothing: () => ({
            returning: async () => {
              if (dbDown) throw new Error('DB unavailable');
              const id = String(row.id);
              if (stored.has(id)) return [];
              stored.set(id, { ...row, createdAt: new Date() });
              return [stored.get(id)];
            },
          }),
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              if (dbDown) throw new Error('DB unavailable');
              return Array.from(stored.values());
            },
          }),
          orderBy: () => ({
            limit: async () => {
              if (dbDown) throw new Error('DB unavailable');
              return Array.from(stored.values());
            },
          }),
        }),
      }),
    }),
  } as unknown as DatabaseManager;

  const tracker = new UsageTrackerService(fakeDbManager, { strictMode: true });
  const baseEvent = {
    userId: ADMIN_ID,
    providerSlug: 'openai',
    modelId: 'gpt-4o-mini',
    routingMode: 'auto' as const,
    usage: {
      inputTokens: 100,
      outputTokens: 25,
      totalTokens: 125,
      cachedInputTokens: null,
      estimatedCostUsd: null,
      actualCostUsd: null,
      costSource: 'unavailable' as const,
    },
    durationMs: 250,
    status: 'ok' as const,
    switchedViaFallback: false,
    idempotencyKey: 'agent-run-1:step-1',
  };

  // First write succeeds
  const rec1 = await tracker.record(baseEvent);
  // Duplicate write with same idempotencyKey does NOT create a second row
  const rec2 = await tracker.record(baseEvent);
  assert.equal(rec1.id, rec2.id);
  assert.equal(stored.size, 1);

  // DB outage throws fail-closed instead of silently falling back to memory
  dbDown = true;
  await assert.rejects(
    () => tracker.record({ ...baseEvent, idempotencyKey: 'agent-run-1:step-2' }),
    ServiceUnavailableError
  );
  await assert.rejects(() => tracker.getSummaryFromDb(), ServiceUnavailableError);

  // DB recovery restores persistence cleanly with zero lost/phantom memory rows
  dbDown = false;
  const summary = await tracker.getSummaryFromDb();
  assert.equal(summary.storageMode, 'postgres');
  assert.equal(summary.totalRequests, 1);
});

// ── Priority 6: Append-Only Event Migration 0006 & Schema Parity ─────────────
test('P6. Forward-only migration 0006 resolves cascade conflict with ON DELETE RESTRICT while keeping triggers intact and 0000-0005 untouched', () => {
  const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const migDir = path.join(apiRoot, 'src/db/migrations');
  const m0004 = fs.readFileSync(path.join(migDir, '0004_phase4_mcp_engine.sql'), 'utf8');
  const m0005 = fs.readFileSync(path.join(migDir, '0005_phase5_agent_engine.sql'), 'utf8');
  const m0006 = fs.readFileSync(path.join(migDir, '0006_phase5_integration_remediation.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(apiRoot, 'src/db/schema.ts'), 'utf8');

  // Historical migrations 0004/0005 retain original append-only triggers untouched
  assert.ok(m0004.includes('trg_mcp_execution_events_no_mutation'));
  assert.ok(m0005.includes('trg_agent_run_events_no_mutation'));

  // Forward-only migration 0006 switches audit FKs to ON DELETE RESTRICT & adds soft-delete columns
  assert.ok(m0006.includes('fk_mcp_exec_events_execution_restrict'));
  assert.ok(m0006.includes('fk_mcp_exec_events_server_restrict'));
  assert.ok(m0006.includes('fk_mcp_executions_server_restrict'));
  assert.ok(m0006.includes('fk_agent_run_events_run_restrict'));
  assert.ok(m0006.includes('ON DELETE RESTRICT'));
  assert.ok(m0006.includes('archived_at TIMESTAMPTZ'));
  assert.ok(m0006.includes('trg_mcp_execution_events_no_mutation'));
  assert.ok(m0006.includes('trg_agent_run_events_no_mutation'));
  assert.ok(!/DROP\s+TRIGGER/i.test(m0006), 'Migration 0006 must NEVER drop append-only triggers');

  // Drizzle schema mirrors ON DELETE RESTRICT & archivedAt
  assert.ok(schema.includes("onDelete: 'restrict'"));
  assert.ok(schema.includes("archivedAt: timestamp('archived_at'"));
});

// ── Priority 7: Nested Tool Idempotency Hash ─────────────────────────────────
test('P7. computeToolIdempotencyKey distinguishes nested arguments, ignores key order, preserves array order, and rejects unsupported values', () => {
  const k1 = computeToolIdempotencyKey({
    runId: 'run-1',
    stepId: 's-1',
    toolQualifiedName: 'crm:search',
    args: { filter: { a: 1, b: 'x', nested: { z: true, y: null } }, tags: ['first', 'second'] },
  });
  const k2 = computeToolIdempotencyKey({
    runId: 'run-1',
    stepId: 's-1',
    toolQualifiedName: 'crm:search',
    args: { filter: { a: 2, b: 'y', nested: { z: true, y: null } }, tags: ['first', 'second'] },
  });
  assert.notEqual(k1, k2, 'Different nested arguments must NEVER collide');

  const k1Reordered = computeToolIdempotencyKey({
    runId: 'run-1',
    stepId: 's-1',
    toolQualifiedName: 'crm:search',
    args: { tags: ['first', 'second'], filter: { nested: { y: null, z: true }, b: 'x', a: 1 } },
  });
  assert.equal(k1, k1Reordered, 'Equivalent objects with reordered keys must produce identical hashes');

  const k1ArrayReordered = computeToolIdempotencyKey({
    runId: 'run-1',
    stepId: 's-1',
    toolQualifiedName: 'crm:search',
    args: { filter: { a: 1, b: 'x', nested: { z: true, y: null } }, tags: ['second', 'first'] },
  });
  assert.notEqual(k1, k1ArrayReordered, 'Array element ordering must be preserved');

  assert.equal(
    computeCanonicalSha256({ a: { b: 1, c: 2 } }),
    computeCanonicalSha256({ a: { c: 2, b: 1 } })
  );
  assert.throws(
    () =>
      computeToolIdempotencyKey({
        runId: 'run-1',
        stepId: 's-1',
        toolQualifiedName: 'crm:search',
        args: { bad: { nestedUndefined: undefined } },
      }),
    TypeError
  );
});
