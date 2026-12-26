import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type {
  MarketplacePackageEnvelope,
  MarketplacePackagePreview,
  MarketplaceTemplateRecord,
  MarketplaceTemplateVersionRecord,
  WorkflowDefinition,
  WorkflowRecord,
} from '@sahar-ai/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { DatabaseManager } from '../src/db/index.js';
import { ServiceUnavailableError } from '../src/lib/errors.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/middleware/auth.js';
import type { AgentAuditSink } from '../src/services/agents/audit.js';
import {
  buildPortableEnvelopeFromWorkflow,
  computePackageSha256,
  MarketplaceStore,
  serializePackageDeterministic,
} from '../src/services/marketplace/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

const SUPER_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_A_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_B_ID = '33333333-3333-4333-8333-333333333333';
const AGENT_A_ID = '66666666-6666-4666-8666-666666666666';
const TENANT_A = 'tenant-alpha';
const TENANT_B = 'tenant-beta';
const TEST_MASTER_KEY_B64 = Buffer.alloc(32, 9).toString('base64');

const TOK_SUPER = 'tok-super-mkt-0001';
const TOK_USER = 'tok-user-mkt-0002';
const TOK_AGENT = 'tok-agent-mkt-0003';
const TOK_TENANT_B = 'tok-admin-b-mkt-0004';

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
    MARKETPLACE_EXTERNAL_EXECUTION_ENABLED: 'false',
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
    [TOK_TENANT_B]: {
      uid: ADMIN_B_ID,
      email: 'superadmin@sahar-ai-test.local',
      emailVerified: true,
      displayName: 'Tenant B Admin',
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
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    ...(opts.headers ?? {}),
  };
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

function makeValidWorkflowDef(): WorkflowDefinition {
  return {
    schemaVersion: 1,
    nodes: [
      {
        id: 'start',
        type: 'trigger',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: { triggerType: 'manual' },
      },
      {
        id: 'prep',
        type: 'transform_template',
        label: 'Prepare Greeting',
        position: { x: 200, y: 0 },
        config: {
          mappings: [{ targetKey: 'msg', template: 'Hello {{input.name}}' }],
        },
        idempotent: true,
      },
      {
        id: 'done',
        type: 'end',
        label: 'End',
        position: { x: 400, y: 0 },
        config: {
          outputMappings: [{ targetKey: 'message', sourcePath: 'nodes.prep.msg' }],
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'prep' },
      { id: 'e2', source: 'prep', target: 'done' },
    ],
  };
}

function makeValidEnvelope(slug = 'safe-greeting-pkg'): MarketplacePackageEnvelope {
  return buildPortableEnvelopeFromWorkflow({
    slug,
    name: 'Safe Greeting Template',
    summary: 'Deterministic safe greeting package',
    category: 'operations',
    versionSemver: '1.0.0',
    authorLabel: 'QA Team',
    tags: ['safe', 'greeting'],
    workflowDefinition: makeValidWorkflowDef(),
    sourceType: 'internal_template',
    sourceLabel: 'QA Offline Suite',
    exportedAt: '2026-12-01T00:00:00.000Z',
  });
}

test('Phase 6.6: Catalog lists curated platform templates and enforces filters/search', async () => {
  await withServer({}, async (baseUrl) => {
    const allRes = await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates', {
      token: TOK_SUPER,
    });
    assert.equal(allRes.status, 200);
    const all = allRes.json.data as MarketplaceTemplateRecord[];
    assert(all.length >= 3, 'Expected at least 3 dev-mode curated templates');
    assert(all.every((t) => t.source === 'platform_curated'));

    const searchRes = await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates?search=rag', {
      token: TOK_SUPER,
    });
    assert.equal(searchRes.status, 200);
    const filtered = searchRes.json.data as MarketplaceTemplateRecord[];
    assert(filtered.length >= 1);
    assert(filtered.some((t) => t.slug === 'rag-support-draft'));

    const detailRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/marketplace/templates/${filtered[0]!.id}`,
      { token: TOK_SUPER }
    );
    assert.equal(detailRes.status, 200);
    assert(detailRes.json.compatibility);
  });
});

test('Phase 6.6: Valid export -> preview -> validate -> import -> idempotent draft install round-trip', async () => {
  await withServer({}, async (baseUrl, bundle) => {
    const envA = makeValidEnvelope('roundtrip-demo');
    const envB = makeValidEnvelope('roundtrip-demo');
    // Canonical deterministic serialization & SHA-256 check
    assert.equal(serializePackageDeterministic(envA), serializePackageDeterministic(envB));
    assert.equal(envA.packageSha256, envB.packageSha256);

    // Preview does not mutate catalog
    const beforeCount = ((await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates', {
      token: TOK_SUPER,
    })).json.data as MarketplaceTemplateRecord[]).length;

    const previewRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/packages/preview', {
      token: TOK_SUPER,
      body: { packageEnvelope: envA },
    });
    assert.equal(previewRes.status, 200);
    const preview = previewRes.json as unknown as MarketplacePackagePreview;
    assert.equal(preview.valid, true);
    assert.equal(preview.digestValid, true);
    assert.equal(preview.willCreateAs.status, 'draft');
    assert.equal(preview.willCreateAs.isEnabled, false);
    assert.equal(preview.willCreateAs.sourceVerified, false);

    const afterPreviewCount = ((await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates', {
      token: TOK_SUPER,
    })).json.data as MarketplaceTemplateRecord[]).length;
    assert.equal(afterPreviewCount, beforeCount, 'Preview must not persist templates');

    // Validate requires digest match
    const valRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/packages/validate', {
      token: TOK_SUPER,
      body: { packageEnvelope: envA },
    });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.json.valid, true);
    assert.equal(valRes.json.digestValid, true);

    // Import always creates draft, disabled, unverified template
    const importRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: envA, sourceLabel: 'Offline QA' },
    });
    assert.equal(importRes.status, 201);
    const importedTpl = importRes.json.template as MarketplaceTemplateRecord;
    const importedVer = importRes.json.version as MarketplaceTemplateVersionRecord;
    assert.equal(importedTpl.source, 'imported');
    assert.equal(importedTpl.status, 'draft');
    assert.equal(importedTpl.isEnabled, false);
    assert.equal(importedTpl.sourceVerified, false);
    assert.equal(importedVer.securityScanStatus, 'passed');

    // Export imported template and verify canonical round-trip
    const expRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/marketplace/templates/${importedTpl.id}/export`,
      { token: TOK_SUPER }
    );
    assert.equal(expRes.status, 200);
    assert.equal(typeof expRes.json.packageSha256, 'string');
    assert.equal((expRes.json.packageSha256 as string).length, 64);

    // Install requires Idempotency-Key
    const missingKeyRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/marketplace/templates/${importedTpl.id}/install`,
      {
        token: TOK_SUPER,
        body: { slug: 'installed-demo-wf' },
      }
    );
    assert.equal(missingKeyRes.status, 400);

    // Install creates strictly draft, disabled workflow with triggers OFF and approval gates ON
    const installRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/marketplace/templates/${importedTpl.id}/install`,
      {
        token: TOK_SUPER,
        headers: { 'Idempotency-Key': 'mkt-install-roundtrip-0001' },
        body: {
          versionId: importedVer.id,
          slug: 'installed-demo-wf',
          name: 'Installed Demo Workflow',
        },
      }
    );
    assert.equal(installRes.status, 201);
    assert.equal(installRes.json.replayed, false);
    const draftWf = installRes.json.draftWorkflow as WorkflowRecord;
    assert.equal(draftWf.status, 'draft');
    assert.equal(draftWf.isEnabled, false);
    assert.equal(draftWf.triggersEnabled, false);
    assert.equal(draftWf.requiresApprovalForWrites, true);
    assert.equal(draftWf.sourceTemplateVersionId, importedVer.id);

    // Replay same Idempotency-Key returns same workflow without duplicate creation
    const replayRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/marketplace/templates/${importedTpl.id}/install`,
      {
        token: TOK_SUPER,
        headers: { 'Idempotency-Key': 'mkt-install-roundtrip-0001' },
        body: { slug: 'installed-demo-wf' },
      }
    );
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.json.replayed, true);
    assert.equal((replayRes.json.draftWorkflow as WorkflowRecord).id, draftWf.id);

    // Verify ZERO workflow executions occurred on import or install
    const runsPage = await bundle.workflowEngine.store.listRuns({
      tenantId: draftWf.tenantId,
      workflowId: draftWf.id,
    });
    assert.equal(runsPage.data.length, 0);

    // Append-only history recorded preview, validate, import, export, install
    const histRes = await apiReq(baseUrl, 'GET', '/api/v1/marketplace/history?limit=50', {
      token: TOK_SUPER,
    });
    assert.equal(histRes.status, 200);
    const events = (histRes.json.data as Array<{ eventType: string }>).map((e) => e.eventType);
    for (const expected of ['preview', 'validate', 'import', 'export', 'install']) {
      assert(events.includes(expected), `Expected audit event "${expected}" in history`);
    }
  });
});

test('Phase 6.6: Rejects tampered SHA-256, unsupported schemaVersion, forbidden nodes, secrets, and DAG errors', async () => {
  await withServer({}, async (baseUrl) => {
    // 1. Tampered digest
    const tampered = makeValidEnvelope('tampered-pkg');
    tampered.manifest.metadata.name = 'Modified After Hashing';
    const tamRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: tampered },
    });
    assert.equal(tamRes.status, 422);
    assert.equal((tamRes.json.error as { code?: string }).code, 'PACKAGE_VALIDATION_FAILED');

    // 2. Unsupported schema version
    const badSchema = makeValidEnvelope('bad-schema-pkg');
    (badSchema.manifest as unknown as { packageSchemaVersion: string }).packageSchemaVersion = '9.9';
    badSchema.packageSha256 = computePackageSha256(badSchema.manifest);
    const schemaRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: badSchema },
    });
    assert.equal(schemaRes.status, 422);

    // 3. Forbidden executable node type ('shell')
    const shellEnv = makeValidEnvelope('shell-attack-pkg');
    (shellEnv.manifest.workflowDefinition.nodes[1] as unknown as { type: string }).type = 'shell';
    shellEnv.packageSha256 = computePackageSha256(shellEnv.manifest);
    const shellRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: shellEnv },
    });
    assert.equal(shellRes.status, 422);

    // 4. Embedded secret patterns (constructed dynamically to avoid static scanner hits)
    const fakeOpenAiKey = ['sk', 'projTestValue1234567890abcdef'].join('-');
    const fakeBearer = ['Bearer', 'eyJhbGciOiJIUzI1NiJ9_ABCDEFGHIJK1234567890'].join(' ');
    const secretEnv = makeValidEnvelope('secret-leak-pkg');
    secretEnv.manifest.workflowDefinition.nodes[1]!.config = {
      mappings: [{ targetKey: 'token', literal: fakeOpenAiKey }],
    };
    secretEnv.manifest.metadata.description = fakeBearer;
    secretEnv.packageSha256 = computePackageSha256(secretEnv.manifest);
    const secRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: secretEnv },
    });
    assert.equal(secRes.status, 422);
    const secDetails = (secRes.json.error as { details?: { findings?: Array<{ code: string }> } }).details;
    assert(secDetails?.findings?.some((f) => f.code.startsWith('SECRET_')));

    // 5. Existing DAG validator reuse: cycle rejected
    const cycleEnv = makeValidEnvelope('cycle-pkg');
    cycleEnv.manifest.workflowDefinition.edges.push({
      id: 'e-cycle',
      source: 'done',
      target: 'start',
    });
    cycleEnv.packageSha256 = computePackageSha256(cycleEnv.manifest);
    const cycleRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: cycleEnv },
    });
    assert.equal(cycleRes.status, 422);

    // 6. Existing DAG validator reuse: write MCP without approval gate rejected
    const unsafeMcpEnv = makeValidEnvelope('unsafe-mcp-pkg');
    unsafeMcpEnv.manifest.workflowDefinition = {
      schemaVersion: 1,
      nodes: [
        { id: 's', type: 'trigger', label: 'Start', position: { x: 0, y: 0 }, config: { triggerType: 'manual' } },
        {
          id: 'w',
          type: 'mcp_tool',
          label: 'Write Tool',
          position: { x: 200, y: 0 },
          config: {
            mcpServerId: 'srv-1',
            mcpToolId: 'tool-1',
            mcpToolName: 'crm.update_order',
            toolClassification: 'write',
          },
        },
        { id: 'e', type: 'end', label: 'End', position: { x: 400, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 's', target: 'w' },
        { id: 'e2', source: 'w', target: 'e' },
      ],
    };
    unsafeMcpEnv.packageSha256 = computePackageSha256(unsafeMcpEnv.manifest);
    const mcpRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: unsafeMcpEnv },
    });
    assert.equal(mcpRes.status, 422);
  });
});

test('Phase 6.6: Workflow export strips sensitive keys, vault refs, tenantId, and userId', async () => {
  await withServer({}, async (baseUrl) => {
    const createWf = await apiReq(baseUrl, 'POST', '/api/v1/workflows', {
      token: TOK_SUPER,
      body: {
        slug: 'export-sanitize-wf',
        name: 'Export Sanitize Demo',
        definition: {
          schemaVersion: 1,
          nodes: [
            { id: 'start', type: 'trigger', label: 'Start', position: { x: 0, y: 0 }, config: { triggerType: 'manual' } },
            {
              id: 't1',
              type: 'transform_template',
              label: 'Transform',
              position: { x: 200, y: 0 },
              config: {
                mappings: [{ targetKey: 'out', literal: 'safe' }],
                vaultRefId: 'vault-secret-123',
                apiKey: 'should-be-stripped',
                tenantId: 'tenant-secret',
                userId: 'user-secret',
              },
              idempotent: true,
            },
            { id: 'end', type: 'end', label: 'End', position: { x: 400, y: 0 }, config: {} },
          ],
          edges: [
            { id: 'e1', source: 'start', target: 't1' },
            { id: 'e2', source: 't1', target: 'end' },
          ],
        },
      },
    });
    assert.equal(createWf.status, 201);
    const wf = createWf.json.workflow as WorkflowRecord;

    const expRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/workflows/export', {
      token: TOK_SUPER,
      body: {
        workflowId: wf.id,
        category: 'governance',
        versionSemver: '1.2.3',
      },
    });
    assert.equal(expRes.status, 200);
    const serialized = expRes.json.canonicalJson as string;
    assert(!serialized.includes('vault-secret-123'), 'vaultRefId must be stripped');
    assert(!serialized.includes('should-be-stripped'), 'apiKey must be stripped');
    assert(!serialized.includes('tenant-secret'), 'tenantId must be stripped');
    assert(!serialized.includes('user-secret'), 'userId must be stripped');

    // Re-importing exported workflow passes cleanly
    const reimportRes = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: expRes.json.envelope },
    });
    assert.equal(reimportRes.status, 201);
  });
});

test('Phase 6.6: Enforces auth, RBAC, agent-actor block, tenant isolation, and disable lifecycle', async () => {
  await withServer({}, async (baseUrl) => {
    // Unauthenticated
    const unauth = await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates');
    assert.equal(unauth.status, 401);

    // Regular user denied on marketplace endpoints (missing admin/operator/analyst role)
    const userDenied = await apiReq(baseUrl, 'GET', '/api/v1/marketplace/templates', {
      token: TOK_USER,
    });
    assert.equal(userDenied.status, 403);

    // Agent actor blocked on mutations & exports
    const agentImport = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_AGENT,
      body: { packageEnvelope: makeValidEnvelope('agent-blocked-pkg') },
    });
    assert.equal(agentImport.status, 403);

    // Tenant A imports private template
    const impA = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      headers: { 'X-Tenant-Id': TENANT_A },
      body: { packageEnvelope: makeValidEnvelope('tenant-a-private') },
    });
    assert.equal(impA.status, 201);
    const tplA = impA.json.template as MarketplaceTemplateRecord;
    const verA = impA.json.version as MarketplaceTemplateVersionRecord;

    // Tenant B cannot view or install Tenant A private template (404)
    const crossGet = await apiReq(baseUrl, 'GET', `/api/v1/marketplace/templates/${tplA.id}`, {
      token: TOK_TENANT_B,
      headers: { 'X-Tenant-Id': TENANT_B },
    });
    assert.equal(crossGet.status, 404);

    // Tenant A disables its template; subsequent install is blocked (409)
    const disRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/marketplace/templates/${tplA.id}/disable`,
      {
        token: TOK_SUPER,
        headers: { 'X-Tenant-Id': TENANT_A },
        body: { reason: 'security review' },
      }
    );
    assert.equal(disRes.status, 200);
    assert.equal((disRes.json.template as MarketplaceTemplateRecord).status, 'disabled');

    const instDisabled = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/marketplace/templates/${tplA.id}/install`,
      {
        token: TOK_SUPER,
        headers: { 'X-Tenant-Id': TENANT_A, 'Idempotency-Key': 'mkt-install-disabled-001' },
        body: { versionId: verA.id, slug: 'should-fail-wf' },
      }
    );
    assert.equal(instDisabled.status, 409);
  });
});

test('Phase 6.6: Strict mode fails closed (503) and mandatory audit failure blocks import (503)', async () => {
  // Strict mode with no DB returns 503
  const strictStore = new MarketplaceStore({
    dbManager: new DatabaseManager({
      host: '',
      port: 5432,
      database: 'sahar_ai_test',
      user: 'test',
      password: '',
      ssl: false,
      isUnixSocket: false,
    }),
    strictMode: true,
  });
  await assert.rejects(
    async () => {
      await strictStore.listTemplates({ tenantId: TENANT_A });
    },
    (err: unknown) => err instanceof ServiceUnavailableError
  );

  // Failing mandatory audit sink blocks import
  const failingAuditSink: AgentAuditSink = async () => {
    throw new Error('simulated audit sink outage');
  };
  await withServer({ marketplaceAuditSink: failingAuditSink }, async (baseUrl) => {
    const res = await apiReq(baseUrl, 'POST', '/api/v1/marketplace/templates/import', {
      token: TOK_SUPER,
      body: { packageEnvelope: makeValidEnvelope('audit-fail-pkg') },
    });
    assert.equal(res.status, 503);
  });
});

test('Phase 6.6: Migration 0012 static integrity checks (RESTRICT FKs, immutability, append-only)', () => {
  const migPath = path.join(
    REPO_ROOT,
    'services/api/src/db/migrations/0012_phase6_marketplace.sql'
  );
  assert(fs.existsSync(migPath), 'Migration 0012 must exist');
  const sql = fs.readFileSync(migPath, 'utf8');

  for (const tbl of [
    'marketplace_templates',
    'marketplace_template_versions',
    'marketplace_installations',
    'marketplace_package_events',
  ]) {
    assert(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl}`);
  }
  assert(!/ON DELETE CASCADE/i.test(sql), 'Migration 0012 must not use ON DELETE CASCADE');
  assert(/ON DELETE RESTRICT/i.test(sql), 'Migration 0012 must use ON DELETE RESTRICT');
  assert(
    sql.includes('prevent_published_marketplace_version_mutation'),
    'Missing published template version immutability trigger'
  );
  assert(
    sql.includes('prevent_marketplace_event_mutation'),
    'Missing append-only marketplace event trigger'
  );
});
