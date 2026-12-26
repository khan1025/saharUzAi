import {
  WORKFLOW_CONDITION_OPERATORS,
  WORKFLOW_FORBIDDEN_NODE_TYPES,
  WORKFLOW_MAX_DEPTH,
  WORKFLOW_MAX_EDGES,
  WORKFLOW_MAX_NODES,
  WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE,
  WORKFLOW_NODE_ALLOWLIST,
  type WorkflowConditionExpr,
  type WorkflowDefinition,
  type WorkflowNode,
  type WorkflowNodeType,
  type WorkflowValidationIssue,
  type WorkflowValidationResult,
} from '@sahar-ai/contracts';
import { WORKFLOW_NODE_CATALOG_MAP } from './nodeCatalog.js';

const ALLOWLIST_SET = new Set<string>(WORKFLOW_NODE_ALLOWLIST);
const FORBIDDEN_SET = new Set<string>(WORKFLOW_FORBIDDEN_NODE_TYPES);
const OPERATOR_SET = new Set<string>(WORKFLOW_CONDITION_OPERATORS);
const NODE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const FORBIDDEN_CONFIG_PATTERNS: Array<{ code: string; re: RegExp; message: string }> = [
  { code: 'FORBIDDEN_CODE_EVAL', re: /\b(eval\s*\(|new\s+Function\b)/i, message: 'eval() and new Function() are strictly forbidden.' },
  { code: 'FORBIDDEN_SHELL_EXEC', re: /\b(child_process|spawnSync|execSync|\/bin\/sh|\/bin\/bash)\b/i, message: 'Shell execution references are strictly forbidden.' },
  { code: 'FORBIDDEN_DYNAMIC_IMPORT', re: /\b(import\s*\(|require\s*\(|process\.env)\b/i, message: 'Dynamic module loading and env access are strictly forbidden.' },
  { code: 'FORBIDDEN_FS_ACCESS', re: /\b(fs\.readFile|fs\.writeFile|fs\.unlink|readFileSync|writeFileSync)\b/i, message: 'Direct filesystem access is strictly forbidden.' },
];

export interface WorkflowReferenceChecker {
  checkMcpTool?(tenantId: string, serverId: string, toolId: string): Promise<{ exists: boolean; classification?: 'read' | 'write' | 'destructive' }>;
  checkAgentDefinition?(tenantId: string, agentDefinitionId: string): Promise<{ exists: boolean; enabled?: boolean }>;
  checkKnowledgeBase?(tenantId: string, kbId: string): Promise<{ exists: boolean }>;
}

function scanConfigSafety(
  value: unknown,
  nodeId: string,
  errors: WorkflowValidationIssue[],
  depth = 0
): void {
  if (depth > 8) {
    errors.push({
      severity: 'error',
      code: 'CONFIG_TOO_DEEP',
      message: `Node "${nodeId}" configuration exceeds maximum nesting depth.`,
      nodeId,
    });
    return;
  }
  if (typeof value === 'string') {
    for (const pat of FORBIDDEN_CONFIG_PATTERNS) {
      if (pat.re.test(value)) {
        errors.push({
          severity: 'error',
          code: pat.code,
          message: `Node "${nodeId}": ${pat.message}`,
          nodeId,
        });
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) scanConfigSafety(item, nodeId, errors, depth + 1);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_KEYS.has(k)) {
        errors.push({
          severity: 'error',
          code: 'UNSAFE_OBJECT_KEY',
          message: `Node "${nodeId}" contains forbidden prototype key "${k}".`,
          nodeId,
        });
        continue;
      }
      if (k === 'rawUrl' || k === 'rawHttp' || k === 'shellCommand' || k === 'script') {
        errors.push({
          severity: 'error',
          code: 'FORBIDDEN_NODE_CAPABILITY',
          message: `Node "${nodeId}" contains forbidden capability key "${k}".`,
          nodeId,
        });
      }
      scanConfigSafety(v, nodeId, errors, depth + 1);
    }
  }
}

function validateConditionExpr(
  expr: WorkflowConditionExpr | undefined,
  nodeId: string,
  errors: WorkflowValidationIssue[],
  depth = 0
): void {
  if (!expr) return;
  if (depth > 8) {
    errors.push({
      severity: 'error',
      code: 'CONDITION_DEPTH_EXCEEDED',
      message: `Condition node "${nodeId}" exceeds max expression depth (8).`,
      nodeId,
    });
    return;
  }
  if (!OPERATOR_SET.has(expr.op)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_CONDITION_OPERATOR',
      message: `Condition node "${nodeId}" uses unsupported operator "${String(expr.op)}".`,
      nodeId,
    });
    return;
  }
  if (Array.isArray(expr.args)) {
    for (const child of expr.args) validateConditionExpr(child, nodeId, errors, depth + 1);
  }
}

/**
 * Checks whether EVERY path from any trigger node to `targetId` passes through
 * at least one `human_approval` node. Used to enforce human-in-the-loop gates
 * before write/destructive MCP nodes.
 */
function isGatedByHumanApproval(
  targetId: string,
  triggerIds: string[],
  nodeMap: Map<string, WorkflowNode>,
  incoming: Map<string, string[]>
): boolean {
  // Reverse DFS with memoization: can we reach any trigger without hitting human_approval?
  const memo = new Map<string, boolean>(); // true = safe (all paths pass through approval)
  const triggerSet = new Set(triggerIds);

  function allPathsApproved(id: string, visiting: Set<string>): boolean {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return true; // cycles already rejected separately
    const preds = incoming.get(id) ?? [];
    if (preds.length === 0) {
      // Reached a root without passing human_approval
      memo.set(id, false);
      return false;
    }
    visiting.add(id);
    let safe = true;
    for (const p of preds) {
      const pNode = nodeMap.get(p);
      if (pNode?.type === 'human_approval') continue; // this branch IS gated
      if (triggerSet.has(p) && (incoming.get(p)?.length ?? 0) === 0) {
        safe = false;
        break;
      }
      if (!allPathsApproved(p, visiting)) {
        safe = false;
        break;
      }
    }
    visiting.delete(id);
    memo.set(id, safe);
    return safe;
  }

  return allPathsApproved(targetId, new Set());
}

/**
 * Validates a declarative workflow DAG strictly before publish or execution.
 * Enforces hard limits (40 nodes / 80 edges / depth 8), forbidden node rejection,
 * cycle detection (Kahn topological sort), reachability, branch validity,
 * non-idempotent retry ban, and human_approval gate enforcement for write/destructive MCP tools.
 */
export function validateWorkflowDefinition(
  definition: WorkflowDefinition,
  opts?: { requiresApprovalForWrites?: boolean }
): WorkflowValidationResult {
  const errors: WorkflowValidationIssue[] = [];
  const warnings: WorkflowValidationIssue[] = [];
  const requiresApprovalForWrites = opts?.requiresApprovalForWrites ?? true;

  if (!definition || !Array.isArray(definition.nodes) || !Array.isArray(definition.edges)) {
    return {
      valid: false,
      errors: [
        {
          severity: 'error',
          code: 'INVALID_DEFINITION_STRUCTURE',
          message: 'Workflow definition must include nodes[] and edges[] arrays.',
        },
      ],
      warnings: [],
      stats: {
        nodeCount: 0,
        edgeCount: 0,
        maxDepth: 0,
        topologicalOrder: [],
        hasApprovalGate: false,
        writeMcpNodeCount: 0,
      },
    };
  }

  const nodes = definition.nodes;
  const edges = definition.edges;

  if (nodes.length === 0) {
    errors.push({ severity: 'error', code: 'EMPTY_WORKFLOW', message: 'Workflow must contain at least one node.' });
  }
  if (nodes.length > WORKFLOW_MAX_NODES) {
    errors.push({
      severity: 'error',
      code: 'MAX_NODES_EXCEEDED',
      message: `Workflow has ${nodes.length} nodes; maximum allowed is ${WORKFLOW_MAX_NODES}.`,
    });
  }
  if (edges.length > WORKFLOW_MAX_EDGES) {
    errors.push({
      severity: 'error',
      code: 'MAX_EDGES_EXCEEDED',
      message: `Workflow has ${edges.length} edges; maximum allowed is ${WORKFLOW_MAX_EDGES}.`,
    });
  }

  const nodeMap = new Map<string, WorkflowNode>();
  const triggerIds: string[] = [];
  const endIds: string[] = [];
  let hasApprovalGate = false;
  let writeMcpNodeCount = 0;

  for (const node of nodes) {
    if (!node || typeof node.id !== 'string' || !NODE_ID_RE.test(node.id)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_NODE_ID',
        message: `Invalid node ID "${String(node?.id)}". Must match ${NODE_ID_RE}.`,
        nodeId: typeof node?.id === 'string' ? node.id : undefined,
      });
      continue;
    }
    if (nodeMap.has(node.id)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_NODE_ID',
        message: `Duplicate node ID "${node.id}".`,
        nodeId: node.id,
      });
      continue;
    }

    const rawType = String(node.type ?? '').toLowerCase();
    if (FORBIDDEN_SET.has(rawType)) {
      errors.push({
        severity: 'error',
        code: 'FORBIDDEN_NODE_TYPE',
        message: `Node "${node.id}" uses strictly forbidden type "${rawType}". Arbitrary code, shell, raw HTTP, and filesystem nodes are prohibited.`,
        nodeId: node.id,
      });
      nodeMap.set(node.id, node);
      continue;
    }
    if (!ALLOWLIST_SET.has(rawType)) {
      errors.push({
        severity: 'error',
        code: 'UNKNOWN_NODE_TYPE',
        message: `Node "${node.id}" uses unknown node type "${rawType}".`,
        nodeId: node.id,
      });
      nodeMap.set(node.id, node);
      continue;
    }

    nodeMap.set(node.id, node);
    const catalog = WORKFLOW_NODE_CATALOG_MAP.get(node.type as WorkflowNodeType);

    if (node.type === 'trigger') triggerIds.push(node.id);
    if (node.type === 'end') endIds.push(node.id);
    if (node.type === 'human_approval') hasApprovalGate = true;

    scanConfigSafety(node.config ?? {}, node.id, errors);

    // Timeout & retry checks
    if (node.timeoutMs !== undefined && (node.timeoutMs < 500 || node.timeoutMs > 120_000)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_TIMEOUT',
        message: `Node "${node.id}" timeoutMs must be between 500 and 120000.`,
        nodeId: node.id,
      });
    }
    if (node.maxRetries !== undefined) {
      if (node.maxRetries < 0 || node.maxRetries > WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE) {
        errors.push({
          severity: 'error',
          code: 'INVALID_RETRY_LIMIT',
          message: `Node "${node.id}" maxRetries must be between 0 and ${WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE}.`,
          nodeId: node.id,
        });
      }
      if (node.maxRetries > 0 && catalog && !catalog.supportsRetry) {
        errors.push({
          severity: 'error',
          code: 'RETRY_NOT_ALLOWED_ON_NODE',
          message: `Node "${node.id}" (${node.type}) does not support automatic retries.`,
          nodeId: node.id,
        });
      }
    }

    // Type-specific schema checks
    if (node.type === 'condition') {
      if (!node.config?.expression) {
        errors.push({
          severity: 'error',
          code: 'MISSING_CONDITION_EXPRESSION',
          message: `Condition node "${node.id}" must define a declarative expression.`,
          nodeId: node.id,
        });
      } else {
        validateConditionExpr(node.config.expression, node.id, errors);
      }
    }
    if (node.type === 'switch') {
      if (!node.config?.switchPath || !Array.isArray(node.config?.cases) || node.config.cases.length === 0) {
        errors.push({
          severity: 'error',
          code: 'INVALID_SWITCH_CONFIG',
          message: `Switch node "${node.id}" requires switchPath and at least one case.`,
          nodeId: node.id,
        });
      }
    }
    if (node.type === 'ai_prompt' && !node.config?.userPromptTemplate?.trim()) {
      errors.push({
        severity: 'error',
        code: 'MISSING_PROMPT_TEMPLATE',
        message: `AI Prompt node "${node.id}" requires userPromptTemplate.`,
        nodeId: node.id,
      });
    }
    if (node.type === 'rag_retrieve' && !node.config?.queryTemplate?.trim()) {
      errors.push({
        severity: 'error',
        code: 'MISSING_RAG_QUERY',
        message: `RAG Retrieve node "${node.id}" requires queryTemplate.`,
        nodeId: node.id,
      });
    }
    if (node.type === 'agent_run' && !node.config?.agentDefinitionId && !node.config?.goalTemplate?.trim()) {
      errors.push({
        severity: 'error',
        code: 'MISSING_AGENT_CONFIG',
        message: `Agent node "${node.id}" requires agentDefinitionId or goalTemplate.`,
        nodeId: node.id,
      });
    }
    if (node.type === 'mcp_tool') {
      if (!node.config?.mcpServerId || !node.config?.mcpToolId) {
        errors.push({
          severity: 'error',
          code: 'MISSING_MCP_TARGET',
          message: `MCP Tool node "${node.id}" requires mcpServerId and mcpToolId.`,
          nodeId: node.id,
        });
      }
      const cls = node.config?.toolClassification ?? 'write';
      const isWriteOrDestructive = cls === 'write' || cls === 'destructive';
      const isIdempotent = node.idempotent ?? node.config?.idempotent ?? cls === 'read';
      if (isWriteOrDestructive) writeMcpNodeCount++;
      if (!isIdempotent && (node.maxRetries ?? 0) > 0) {
        errors.push({
          severity: 'error',
          code: 'NON_IDEMPOTENT_RETRY_FORBIDDEN',
          message: `Non-idempotent MCP node "${node.id}" cannot configure automatic retries (maxRetries must be 0).`,
          nodeId: node.id,
        });
      }
    }
  }

  if (triggerIds.length === 0) {
    errors.push({
      severity: 'error',
      code: 'MISSING_TRIGGER',
      message: 'Workflow must include at least one trigger node.',
    });
  }
  if (endIds.length === 0) {
    warnings.push({
      severity: 'warning',
      code: 'MISSING_END_NODE',
      message: 'Workflow has no explicit end node; output will reflect the last completed node.',
    });
  }

  // Edge validation & adjacency lists
  const edgeIds = new Set<string>();
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const outgoingEdges = new Map<string, typeof edges>();
  for (const id of nodeMap.keys()) {
    outgoing.set(id, []);
    incoming.set(id, []);
    outgoingEdges.set(id, []);
  }

  for (const edge of edges) {
    if (!edge || typeof edge.id !== 'string' || !edge.id.trim()) {
      errors.push({ severity: 'error', code: 'INVALID_EDGE_ID', message: 'Every edge must have a non-empty id.' });
      continue;
    }
    if (edgeIds.has(edge.id)) {
      errors.push({ severity: 'error', code: 'DUPLICATE_EDGE_ID', message: `Duplicate edge ID "${edge.id}".`, edgeId: edge.id });
      continue;
    }
    edgeIds.add(edge.id);

    if (!nodeMap.has(edge.source)) {
      errors.push({
        severity: 'error',
        code: 'EDGE_SOURCE_NOT_FOUND',
        message: `Edge "${edge.id}" references missing source node "${edge.source}".`,
        edgeId: edge.id,
      });
      continue;
    }
    if (!nodeMap.has(edge.target)) {
      errors.push({
        severity: 'error',
        code: 'EDGE_TARGET_NOT_FOUND',
        message: `Edge "${edge.id}" references missing target node "${edge.target}".`,
        edgeId: edge.id,
      });
      continue;
    }
    if (edge.source === edge.target) {
      errors.push({
        severity: 'error',
        code: 'SELF_LOOP_DETECTED',
        message: `Edge "${edge.id}" creates a self-loop on node "${edge.source}".`,
        nodeId: edge.source,
        edgeId: edge.id,
      });
      continue;
    }
    const targetNode = nodeMap.get(edge.target)!;
    if (targetNode.type === 'trigger') {
      errors.push({
        severity: 'error',
        code: 'TRIGGER_HAS_INCOMING_EDGE',
        message: `Trigger node "${edge.target}" cannot have incoming edges.`,
        nodeId: edge.target,
        edgeId: edge.id,
      });
    }
    const srcNode = nodeMap.get(edge.source)!;
    if (srcNode.type === 'end') {
      errors.push({
        severity: 'error',
        code: 'END_HAS_OUTGOING_EDGE',
        message: `End node "${edge.source}" cannot have outgoing edges.`,
        nodeId: edge.source,
        edgeId: edge.id,
      });
    }

    outgoing.get(edge.source)!.push(edge.target);
    incoming.get(edge.target)!.push(edge.source);
    outgoingEdges.get(edge.source)!.push(edge);
  }

  // Condition & switch branch validation
  for (const node of nodeMap.values()) {
    const outE = outgoingEdges.get(node.id) ?? [];
    if (node.type === 'condition') {
      if (outE.length > 2) {
        errors.push({
          severity: 'error',
          code: 'TOO_MANY_CONDITION_BRANCHES',
          message: `Condition node "${node.id}" allows at most 2 outgoing edges (true/false).`,
          nodeId: node.id,
        });
      }
      for (const e of outE) {
        const cond = (e.condition ?? e.label ?? '').toLowerCase();
        if (cond !== 'true' && cond !== 'false') {
          errors.push({
            severity: 'error',
            code: 'INVALID_CONDITION_BRANCH',
            message: `Condition edge "${e.id}" from "${node.id}" must label condition as "true" or "false".`,
            nodeId: node.id,
            edgeId: e.id,
          });
        }
      }
    }
    if (node.type === 'switch') {
      const validLabels = new Set((node.config?.cases ?? []).map((c) => c.edgeLabel));
      if (node.config?.defaultEdgeLabel) validLabels.add(node.config.defaultEdgeLabel);
      for (const e of outE) {
        const lbl = e.condition ?? e.label ?? '';
        if (lbl && lbl !== 'default' && !validLabels.has(lbl)) {
          errors.push({
            severity: 'error',
            code: 'INVALID_SWITCH_BRANCH',
            message: `Switch edge "${e.id}" uses undeclared branch label "${lbl}".`,
            nodeId: node.id,
            edgeId: e.id,
          });
        }
      }
    }
  }

  // Kahn's topological sort & cycle detection
  const inDegree = new Map<string, number>();
  for (const id of nodeMap.keys()) {
    inDegree.set(id, (incoming.get(id) ?? []).length);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const topo: string[] = [];
  const depthMap = new Map<string, number>();
  for (const id of queue) depthMap.set(id, 1);

  while (queue.length > 0) {
    const u = queue.shift()!;
    topo.push(u);
    const uDepth = depthMap.get(u) ?? 1;
    for (const v of outgoing.get(u) ?? []) {
      const nextDepth = Math.max(depthMap.get(v) ?? 1, uDepth + 1);
      depthMap.set(v, nextDepth);
      const nextDeg = (inDegree.get(v) ?? 1) - 1;
      inDegree.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }

  if (topo.length < nodeMap.size) {
    const cycleNodes = [...nodeMap.keys()].filter((id) => !topo.includes(id));
    errors.push({
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: `Workflow DAG contains a cycle involving nodes: ${cycleNodes.join(', ')}.`,
      nodeId: cycleNodes[0],
    });
  }

  const maxDepth =
    depthMap.size > 0 ? Math.max(...Array.from(depthMap.values())) : 0;
  if (maxDepth > WORKFLOW_MAX_DEPTH) {
    errors.push({
      severity: 'error',
      code: 'MAX_DEPTH_EXCEEDED',
      message: `Workflow graph depth (${maxDepth}) exceeds maximum allowed depth (${WORKFLOW_MAX_DEPTH}).`,
    });
  }

  // Reachability from trigger(s)
  if (triggerIds.length > 0) {
    const reachable = new Set<string>();
    const bfs = [...triggerIds];
    for (const t of triggerIds) reachable.add(t);
    while (bfs.length > 0) {
      const cur = bfs.shift()!;
      for (const nxt of outgoing.get(cur) ?? []) {
        if (!reachable.has(nxt)) {
          reachable.add(nxt);
          bfs.push(nxt);
        }
      }
    }
    for (const id of nodeMap.keys()) {
      if (!reachable.has(id)) {
        errors.push({
          severity: 'error',
          code: 'UNREACHABLE_NODE',
          message: `Node "${id}" is not reachable from any trigger node.`,
          nodeId: id,
        });
      }
    }
  }

  // Human approval gate enforcement for write/destructive MCP tool nodes
  if (requiresApprovalForWrites && topo.length === nodeMap.size) {
    for (const node of nodeMap.values()) {
      if (node.type === 'mcp_tool') {
        const cls = node.config?.toolClassification ?? 'write';
        if (cls === 'write' || cls === 'destructive') {
          if (!isGatedByHumanApproval(node.id, triggerIds, nodeMap, incoming)) {
            errors.push({
              severity: 'error',
              code: 'MISSING_APPROVAL_GATE',
              message: `Write/destructive MCP node "${node.id}" must be gated by an upstream human_approval node on all execution paths.`,
              nodeId: node.id,
            });
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      maxDepth,
      topologicalOrder: topo,
      hasApprovalGate,
      writeMcpNodeCount,
    },
  };
}

/**
 * Optional async reference verification against tenant MCP, Agent, and KB registries.
 */
export async function validateWorkflowReferences(
  tenantId: string,
  definition: WorkflowDefinition,
  checker?: WorkflowReferenceChecker
): Promise<WorkflowValidationIssue[]> {
  if (!checker) return [];
  const issues: WorkflowValidationIssue[] = [];
  for (const node of definition.nodes) {
    if (node.type === 'mcp_tool' && checker.checkMcpTool && node.config.mcpServerId && node.config.mcpToolId) {
      const ref = await checker.checkMcpTool(tenantId, node.config.mcpServerId, node.config.mcpToolId);
      if (!ref.exists) {
        issues.push({
          severity: 'error',
          code: 'MCP_TOOL_NOT_FOUND',
          message: `MCP tool "${node.config.mcpToolId}" on server "${node.config.mcpServerId}" was not found in tenant registry.`,
          nodeId: node.id,
        });
      }
    }
    if (node.type === 'agent_run' && checker.checkAgentDefinition && node.config.agentDefinitionId) {
      const ref = await checker.checkAgentDefinition(tenantId, node.config.agentDefinitionId);
      if (!ref.exists) {
        issues.push({
          severity: 'error',
          code: 'AGENT_DEFINITION_NOT_FOUND',
          message: `Agent definition "${node.config.agentDefinitionId}" was not found in tenant registry.`,
          nodeId: node.id,
        });
      } else if (ref.enabled === false) {
        issues.push({
          severity: 'error',
          code: 'AGENT_DEFINITION_DISABLED',
          message: `Agent definition "${node.config.agentDefinitionId}" is disabled.`,
          nodeId: node.id,
        });
      }
    }
    if (node.type === 'rag_retrieve' && checker.checkKnowledgeBase && Array.isArray(node.config.kbIds)) {
      for (const kbId of node.config.kbIds) {
        const ref = await checker.checkKnowledgeBase(tenantId, kbId);
        if (!ref.exists) {
          issues.push({
            severity: 'error',
            code: 'KNOWLEDGE_BASE_NOT_FOUND',
            message: `Knowledge base "${kbId}" was not found or is inaccessible in tenant.`,
            nodeId: node.id,
          });
        }
      }
    }
  }
  return issues;
}
