import crypto from 'node:crypto';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_MAX_PACKAGE_BYTES,
  MARKETPLACE_PACKAGE_SCHEMA_VERSION,
  WORKFLOW_FORBIDDEN_NODE_TYPES,
  WORKFLOW_NODE_ALLOWLIST,
  type MarketplaceCategory,
  type MarketplaceCompatibilityReport,
  type MarketplacePackageEnvelope,
  type MarketplacePackageManifest,
  type MarketplacePackageParameterDef,
  type MarketplacePackagePreview,
  type MarketplaceSecurityFinding,
  type PlatformRole,
  type Phase6PermissionKey,
  type WorkflowDefinition,
  type WorkflowNode,
  type WorkflowNodeType,
} from '@sahar-ai/contracts';
import { canonicalizeJson, computeCanonicalSha256 } from '../../lib/canonicalJson.js';
import { WORKFLOW_NODE_CATALOG_MAP } from '../workflows/nodeCatalog.js';
import {
  validateWorkflowDefinition,
  type WorkflowReferenceChecker,
} from '../workflows/validator.js';

const ALLOWLIST_SET = new Set<string>(WORKFLOW_NODE_ALLOWLIST);
const FORBIDDEN_NODE_SET = new Set<string>(WORKFLOW_FORBIDDEN_NODE_TYPES);
const CATEGORY_SET = new Set<string>(MARKETPLACE_CATEGORIES);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/;

const SENSITIVE_KEY_RE =
  /^(api[_-]?key|secret|password|passwd|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|private[_-]?key|client[_-]?secret|vault[_-]?key|connection[_-]?string|database[_-]?url|redis[_-]?url|authorization|cookie|credential|credentials|webhook[_-]?secret|bot[_-]?token|master[_-]?key)$/i;

const SECRET_VALUE_PATTERNS: Array<{ code: string; re: RegExp; message: string }> = [
  { code: 'SECRET_GOOGLE_API_KEY', re: /\bAIza[0-9A-Za-z_-]{30,}\b/, message: 'Embedded Google API key detected.' },
  { code: 'SECRET_OPENAI_KEY', re: /\bsk-[A-Za-z0-9_-]{20,}\b/, message: 'Embedded API secret key (sk-*) detected.' },
  { code: 'SECRET_GITHUB_TOKEN', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/, message: 'Embedded GitHub token detected.' },
  { code: 'SECRET_SLACK_TOKEN', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, message: 'Embedded Slack token detected.' },
  { code: 'SECRET_AWS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/, message: 'Embedded AWS access key detected.' },
  { code: 'SECRET_PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |)PRIVATE KEY-----/, message: 'Embedded private key PEM block detected.' },
  { code: 'SECRET_BEARER_TOKEN', re: /\bBearer\s+[A-Za-z0-9\-._~+/]{20,}=*/i, message: 'Embedded Bearer token detected.' },
  { code: 'SECRET_JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/, message: 'Embedded JWT token detected.' },
  { code: 'SECRET_DB_CONN_STRING', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss):\/\/[^\s"'`]+/i, message: 'Embedded database/redis connection string detected.' },
  { code: 'SECRET_URL_USERINFO', re: /https?:\/\/[^/\s:@]+:[^/\s@]+@/i, message: 'Embedded URL credentials detected.' },
];

const FORBIDDEN_CODE_PATTERNS: Array<{ code: string; re: RegExp; message: string }> = [
  { code: 'FORBIDDEN_CODE_EVAL', re: /\b(eval\s*\(|new\s+Function\b)/i, message: 'Executable eval/Function code is strictly forbidden.' },
  { code: 'FORBIDDEN_SHELL_EXEC', re: /\b(child_process|spawnSync|execSync|\/bin\/sh|\/bin\/bash)\b/i, message: 'Shell execution references are strictly forbidden.' },
  { code: 'FORBIDDEN_DYNAMIC_IMPORT', re: /\b(import\s*\(|require\s*\(|process\.env)\b/i, message: 'Dynamic module loading and env access are strictly forbidden.' },
  { code: 'FORBIDDEN_FS_ACCESS', re: /\b(fs\.readFile|fs\.writeFile|fs\.unlink|readFileSync|writeFileSync)\b/i, message: 'Direct filesystem access is strictly forbidden.' },
];

const STRIP_EXPORT_KEYS = new Set([
  'apiKey',
  'api_key',
  'secret',
  'password',
  'accessToken',
  'refreshToken',
  'authToken',
  'privateKey',
  'clientSecret',
  'vaultRef',
  'vaultRefId',
  'vaultKeyId',
  'credentialId',
  'authorization',
  'connectionString',
  'tenantId',
  'ownerId',
  'userId',
  'createdByUserId',
  'updatedByUserId',
  'publishedByUserId',
  'initiatedByUserId',
  'decidedByUserId',
]);

export function computePackageSha256(manifest: MarketplacePackageManifest): string {
  return computeCanonicalSha256(manifest);
}

export function serializePackageDeterministic(envelope: MarketplacePackageEnvelope): string {
  return canonicalizeJson(envelope);
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normA) || !/^[a-f0-9]{64}$/.test(normB)) return false;
  return crypto.timingSafeEqual(Buffer.from(normA, 'hex'), Buffer.from(normB, 'hex'));
}

function scanValueRecursive(
  value: unknown,
  currentPath: string,
  findings: MarketplaceSecurityFinding[],
  depth = 0
): void {
  if (depth > 14) {
    findings.push({
      severity: 'error',
      code: 'PACKAGE_NESTING_TOO_DEEP',
      message: 'Package payload exceeds maximum allowed nesting depth.',
      path: currentPath,
    });
    return;
  }

  if (typeof value === 'string') {
    for (const pat of SECRET_VALUE_PATTERNS) {
      if (pat.re.test(value)) {
        findings.push({
          severity: 'error',
          code: pat.code,
          message: pat.message,
          path: currentPath,
        });
      }
    }
    for (const pat of FORBIDDEN_CODE_PATTERNS) {
      if (pat.re.test(value)) {
        findings.push({
          severity: 'error',
          code: pat.code,
          message: pat.message,
          path: currentPath,
        });
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanValueRecursive(value[i], `${currentPath}[${i}]`, findings, depth + 1);
    }
    return;
  }

  if (value && typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const nextPath = currentPath ? `${currentPath}.${key}` : key;
      if (UNSAFE_KEYS.has(key)) {
        findings.push({
          severity: 'error',
          code: 'UNSAFE_OBJECT_KEY',
          message: `Forbidden prototype key "${key}" detected.`,
          path: nextPath,
        });
        continue;
      }
      if (
        SENSITIVE_KEY_RE.test(key) &&
        val !== null &&
        val !== undefined &&
        val !== '' &&
        !(typeof val === 'string' && /^\{\{[a-zA-Z0-9_.]+\}\}$/.test(val.trim()))
      ) {
        findings.push({
          severity: 'error',
          code: 'EMBEDDED_CREDENTIAL_FIELD',
          message: `Sensitive credential/secret field "${key}" must not contain values inside a portable package.`,
          path: nextPath,
        });
      }
      if (key === 'rawUrl' || key === 'rawHttp' || key === 'shellCommand' || key === 'script') {
        findings.push({
          severity: 'error',
          code: 'FORBIDDEN_CONFIG_KEY',
          message: `Forbidden executable or network field "${key}" detected.`,
          path: nextPath,
        });
      }
      scanValueRecursive(val, nextPath, findings, depth + 1);
    }
  }
}

export function stripSecretsForExport(value: unknown, depth = 0): unknown {
  if (depth > 14) return null;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    let out = value;
    for (const pat of SECRET_VALUE_PATTERNS) {
      out = out.replace(pat.re, '[REDACTED]');
    }
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretsForExport(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_KEYS.has(key) || STRIP_EXPORT_KEYS.has(key) || SENSITIVE_KEY_RE.test(key)) {
        continue;
      }
      clean[key] = stripSecretsForExport(val, depth + 1);
    }
    return clean;
  }
  return value;
}

export function buildPortableEnvelopeFromWorkflow(input: {
  slug: string;
  name: string;
  summary: string;
  description?: string | null;
  category: MarketplaceCategory;
  versionSemver: string;
  authorLabel: string;
  tags?: string[];
  workflowDefinition: WorkflowDefinition;
  sourceType: 'workflow_export' | 'platform_curated' | 'internal_template';
  sourceLabel: string;
  parameters?: MarketplacePackageParameterDef[];
  exportedAt?: string;
}): MarketplacePackageEnvelope {
  const sanitizedDef = stripSecretsForExport(input.workflowDefinition) as WorkflowDefinition;
  const nodeTypesSet = new Set<WorkflowNodeType>();
  const requiredMcpTools = new Set<string>();
  const requiredPermissions = new Set<Phase6PermissionKey>(['workflows.read', 'workflows.run']);
  let usesRag = false;

  for (const node of sanitizedDef.nodes ?? []) {
    nodeTypesSet.add(node.type);
    const catalog = WORKFLOW_NODE_CATALOG_MAP.get(node.type);
    if (catalog?.requiredPermission) requiredPermissions.add(catalog.requiredPermission);
    if (node.type === 'rag_retrieve') {
      usesRag = true;
      requiredPermissions.add('knowledge.read');
    }
    if (node.type === 'mcp_tool' && node.config?.mcpServerId && node.config?.mcpToolId) {
      requiredMcpTools.add(`${node.config.mcpServerId}:${node.config.mcpToolId}`);
    }
  }

  const requiredRoles: PlatformRole[] = requiredMcpTools.size > 0
    ? ['SUPER_ADMIN', 'ADMIN']
    : ['SUPER_ADMIN', 'ADMIN', 'OPERATOR'];

  const defSha = computeCanonicalSha256(sanitizedDef);
  const manifest: MarketplacePackageManifest = {
    packageSchemaVersion: MARKETPLACE_PACKAGE_SCHEMA_VERSION,
    metadata: {
      slug: input.slug.trim().toLowerCase(),
      name: input.name.trim(),
      summary: input.summary.trim(),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      category: input.category,
      versionSemver: input.versionSemver.trim(),
      authorLabel: input.authorLabel.trim() || 'internal',
      tags: [...new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))].sort(),
    },
    compatibility: {
      minPlatformVersion: '2.0.0',
      workflowSchemaVersion: 1,
      embeddingDimensionsRequired: usesRag ? 1536 : null,
      requiresHumanApprovalForWrites: true,
    },
    capabilities: {
      nodeTypes: [...nodeTypesSet].sort(),
      requiredMcpTools: [...requiredMcpTools].sort(),
      requiredRoles,
      requiredPermissions: [...requiredPermissions].sort(),
      usesExternalNetwork: false,
      usesExecutableCode: false,
    },
    parameters: input.parameters ?? [],
    workflowDefinition: sanitizedDef,
    provenance: {
      exportedAt: input.exportedAt ?? new Date().toISOString(),
      sourceType: input.sourceType,
      sourceLabel: input.sourceLabel.trim() || 'SAHAR AI 2.0',
      definitionSha256: defSha,
    },
  };

  return {
    manifest,
    packageSha256: computePackageSha256(manifest),
  };
}

export async function inspectAndValidatePackage(input: {
  tenantId: string;
  rawEnvelope: unknown;
  requireDigestMatch?: boolean;
  refChecker?: WorkflowReferenceChecker;
  platformEmbeddingDimensions?: number;
}): Promise<MarketplacePackagePreview> {
  const findings: MarketplaceSecurityFinding[] = [];
  const warnings: string[] = [];
  const missingMcpTools: string[] = [];
  const unavailableAgents: string[] = [];
  const unsupportedNodeTypes: string[] = [];

  const byteSize = Buffer.byteLength(JSON.stringify(input.rawEnvelope ?? {}), 'utf8');
  if (byteSize > MARKETPLACE_MAX_PACKAGE_BYTES) {
    findings.push({
      severity: 'error',
      code: 'PACKAGE_TOO_LARGE',
      message: `Package exceeds maximum allowed size of ${MARKETPLACE_MAX_PACKAGE_BYTES} bytes.`,
    });
  }

  // Deep secret, code, prototype, and forbidden key scan on entire untrusted payload
  scanValueRecursive(input.rawEnvelope, 'package', findings);

  const envelopeObj =
    input.rawEnvelope && typeof input.rawEnvelope === 'object'
      ? (input.rawEnvelope as Record<string, unknown>)
      : null;

  const manifestCandidate = envelopeObj?.manifest ?? envelopeObj;
  const declaredSha256 =
    typeof envelopeObj?.packageSha256 === 'string' ? envelopeObj.packageSha256 : null;

  if (!manifestCandidate || typeof manifestCandidate !== 'object') {
    findings.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      message: 'Package manifest object is missing or malformed.',
    });
    return {
      valid: false,
      digestValid: false,
      computedSha256: computeCanonicalSha256({}),
      declaredSha256,
      packageSchemaVersion: null,
      metadata: null,
      capabilities: null,
      compatibility: {
        compatible: false,
        dagValid: false,
        securityStatus: 'rejected',
        missingMcpTools,
        unavailableAgents,
        unsupportedNodeTypes,
        embeddingDimensionMismatch: false,
        requiresApprovalForWrites: true,
        findings,
        warnings,
      },
      nodeCount: 0,
      edgeCount: 0,
      findings,
      willCreateAs: {
        status: 'draft',
        isEnabled: false,
        sourceVerified: false,
        triggersEnabled: false,
      },
    };
  }

  const manifest = manifestCandidate as Partial<MarketplacePackageManifest>;
  const computedSha256 = computeCanonicalSha256(manifest);
  const schemaVersion =
    typeof manifest.packageSchemaVersion === 'string' ? manifest.packageSchemaVersion : null;

  if (schemaVersion !== MARKETPLACE_PACKAGE_SCHEMA_VERSION) {
    findings.push({
      severity: 'error',
      code: 'UNSUPPORTED_PACKAGE_SCHEMA',
      message: `Unsupported packageSchemaVersion "${schemaVersion ?? 'missing'}"; expected "${MARKETPLACE_PACKAGE_SCHEMA_VERSION}".`,
      path: 'manifest.packageSchemaVersion',
    });
  }

  let digestValid = true;
  if (declaredSha256 !== null) {
    digestValid = constantTimeHexEqual(declaredSha256, computedSha256);
    if (!digestValid) {
      findings.push({
        severity: 'error',
        code: 'PACKAGE_DIGEST_MISMATCH',
        message: 'SHA-256 package integrity digest does not match canonical manifest hash (possible tampering).',
        path: 'packageSha256',
      });
    }
  } else if (input.requireDigestMatch) {
    digestValid = false;
    findings.push({
      severity: 'error',
      code: 'PACKAGE_DIGEST_MISSING',
      message: 'SHA-256 package integrity digest is required for import.',
      path: 'packageSha256',
    });
  }

  // Metadata validation
  const meta = manifest.metadata;
  if (!meta || typeof meta !== 'object') {
    findings.push({
      severity: 'error',
      code: 'INVALID_METADATA',
      message: 'Manifest metadata is required.',
      path: 'manifest.metadata',
    });
  } else {
    if (!meta.slug || !SLUG_RE.test(meta.slug)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_SLUG',
        message: 'Template slug must be 3-64 lowercase alphanumeric characters, hyphens, or underscores.',
        path: 'manifest.metadata.slug',
      });
    }
    if (!meta.name || meta.name.trim().length < 2 || meta.name.trim().length > 120) {
      findings.push({
        severity: 'error',
        code: 'INVALID_NAME',
        message: 'Template name must be 2-120 characters.',
        path: 'manifest.metadata.name',
      });
    }
    if (!meta.versionSemver || !SEMVER_RE.test(meta.versionSemver)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_SEMVER',
        message: 'Template versionSemver must follow semantic versioning (e.g. 1.0.0).',
        path: 'manifest.metadata.versionSemver',
      });
    }
    if (meta.category && !CATEGORY_SET.has(meta.category)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_CATEGORY',
        message: `Unsupported marketplace category "${meta.category}".`,
        path: 'manifest.metadata.category',
      });
    }
  }

  // Capability invariants (no external network, no executable code)
  const caps = manifest.capabilities;
  if (caps) {
    if ((caps.usesExternalNetwork as unknown) === true) {
      findings.push({
        severity: 'error',
        code: 'FORBIDDEN_EXTERNAL_NETWORK',
        message: 'Marketplace packages cannot request unrestricted external network access.',
        path: 'manifest.capabilities.usesExternalNetwork',
      });
    }
    if ((caps.usesExecutableCode as unknown) === true) {
      findings.push({
        severity: 'error',
        code: 'FORBIDDEN_EXECUTABLE_CODE',
        message: 'Marketplace packages cannot contain executable code.',
        path: 'manifest.capabilities.usesExecutableCode',
      });
    }
  }

  // Embedding dimensions compatibility check
  const requiredEmb = manifest.compatibility?.embeddingDimensionsRequired ?? null;
  const platformEmb = input.platformEmbeddingDimensions ?? 1536;
  const embeddingDimensionMismatch = requiredEmb !== null && requiredEmb !== platformEmb;
  if (embeddingDimensionMismatch) {
    findings.push({
      severity: 'error',
      code: 'EMBEDDING_DIMENSION_MISMATCH',
      message: `Package requires ${requiredEmb}-dim embeddings, platform uses ${platformEmb}-dim.`,
      path: 'manifest.compatibility.embeddingDimensionsRequired',
    });
  }

  // Workflow definition + provenance hash + DAG validation (reuse existing Phase 6.1 validator!)
  const wfDef = manifest.workflowDefinition;
  let dagValid = false;
  let nodeCount = 0;
  let edgeCount = 0;
  if (!wfDef || !Array.isArray(wfDef.nodes) || !Array.isArray(wfDef.edges)) {
    findings.push({
      severity: 'error',
      code: 'INVALID_WORKFLOW_DEFINITION',
      message: 'Manifest workflowDefinition with nodes and edges arrays is required.',
      path: 'manifest.workflowDefinition',
    });
  } else {
    nodeCount = wfDef.nodes.length;
    edgeCount = wfDef.edges.length;

    // Provenance definitionSha256 consistency
    if (manifest.provenance?.definitionSha256) {
      const defSha = computeCanonicalSha256(wfDef);
      if (!constantTimeHexEqual(manifest.provenance.definitionSha256, defSha)) {
        findings.push({
          severity: 'error',
          code: 'DEFINITION_SHA_MISMATCH',
          message: 'provenance.definitionSha256 does not match workflowDefinition hash.',
          path: 'manifest.provenance.definitionSha256',
        });
      }
    }

    // Explicit forbidden / unsupported node check
    for (const node of wfDef.nodes as WorkflowNode[]) {
      if (FORBIDDEN_NODE_SET.has(node.type) || !ALLOWLIST_SET.has(node.type)) {
        unsupportedNodeTypes.push(node.type);
      }
    }

    const dagRes = validateWorkflowDefinition(wfDef, {
      requiresApprovalForWrites: true,
    });
    dagValid = dagRes.valid;
    for (const err of dagRes.errors) {
      findings.push({
        severity: 'error',
        code: err.code,
        message: err.message,
        nodeId: err.nodeId,
        path: err.nodeId ? `workflowDefinition.nodes.${err.nodeId}` : 'workflowDefinition',
      });
    }
    for (const warn of dagRes.warnings) {
      warnings.push(warn.message);
      findings.push({
        severity: 'warning',
        code: warn.code,
        message: warn.message,
        nodeId: warn.nodeId,
      });
    }

    // Live tenant compatibility check (MCP tools, agent definitions)
    if (input.refChecker) {
      for (const node of wfDef.nodes as WorkflowNode[]) {
        if (
          node.type === 'mcp_tool' &&
          input.refChecker.checkMcpTool &&
          node.config?.mcpServerId &&
          node.config?.mcpToolId
        ) {
          const check = await input.refChecker.checkMcpTool(
            input.tenantId,
            node.config.mcpServerId,
            node.config.mcpToolId
          );
          if (!check.exists) {
            missingMcpTools.push(`${node.config.mcpServerId}:${node.config.mcpToolId}`);
            warnings.push(
              `Required MCP tool "${node.config.mcpServerId}:${node.config.mcpToolId}" is not registered in this tenant.`
            );
          }
        }
        if (
          node.type === 'agent_run' &&
          input.refChecker.checkAgentDefinition &&
          node.config?.agentDefinitionId
        ) {
          const check = await input.refChecker.checkAgentDefinition(
            input.tenantId,
            node.config.agentDefinitionId
          );
          if (!check.exists || check.enabled === false) {
            unavailableAgents.push(node.config.agentDefinitionId);
            warnings.push(
              `Referenced agent "${node.config.agentDefinitionId}" is missing or disabled in this tenant.`
            );
          }
        }
      }
    }
  }

  const hasErrors = findings.some((f) => f.severity === 'error');
  const securityStatus = hasErrors ? 'rejected' : 'passed';
  const compatibility: MarketplaceCompatibilityReport = {
    compatible:
      !hasErrors &&
      dagValid &&
      !embeddingDimensionMismatch &&
      unsupportedNodeTypes.length === 0,
    dagValid,
    securityStatus,
    missingMcpTools: [...new Set(missingMcpTools)],
    unavailableAgents: [...new Set(unavailableAgents)],
    unsupportedNodeTypes: [...new Set(unsupportedNodeTypes)],
    embeddingDimensionMismatch,
    requiresApprovalForWrites: true,
    findings,
    warnings,
  };

  return {
    valid: !hasErrors && digestValid && dagValid,
    digestValid,
    computedSha256,
    declaredSha256,
    packageSchemaVersion: schemaVersion,
    metadata: (meta ?? null) as MarketplacePackageManifest['metadata'] | null,
    capabilities: (caps ?? null) as MarketplacePackageManifest['capabilities'] | null,
    compatibility,
    nodeCount,
    edgeCount,
    findings,
    willCreateAs: {
      status: 'draft',
      isEnabled: false,
      sourceVerified: false,
      triggersEnabled: false,
    },
  };
}
