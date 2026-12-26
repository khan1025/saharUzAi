import type {
  WorkflowDryRunResult,
  WorkflowDryRunStep,
  WorkflowEdge,
  WorkflowNode,
  WorkflowVersionRecord,
} from '@sahar-ai/contracts';
import { redactMcpSecrets } from '../mcp/audit.js';
import {
  applySafeMappings,
  evaluateSafeCondition,
  readSafePath,
  renderSafeTemplate,
  resolveArgsTemplate,
} from './conditionEval.js';
import { validateWorkflowDefinition } from './validator.js';

/**
 * Pure zero-side-effect workflow dry-run simulator.
 * Guarantees:
 * - Zero database mutations
 * - Zero real MCP executions
 * - Zero real agent runs
 * - Zero paid AI API calls
 * - Clearly labels every step and aggregate output as `simulated: true`
 */
export function simulateWorkflowDryRun(input: {
  workflowId: string;
  version: WorkflowVersionRecord;
  sampleInput: Record<string, unknown>;
  simulatedApprovalDecision?: 'approved' | 'rejected';
  requiresApprovalForWrites?: boolean;
}): WorkflowDryRunResult {
  const def = input.version.definitionJson;
  const validation = validateWorkflowDefinition(def, {
    requiresApprovalForWrites: input.requiresApprovalForWrites ?? true,
  });

  const warnings: string[] = [
    'SIMULATED DRY-RUN: Zero external side effects, MCP executions, agent runs, or paid API calls were performed.',
    ...validation.warnings.map((w) => w.message),
  ];

  if (!validation.valid) {
    return {
      simulated: true,
      workflowId: input.workflowId,
      workflowVersionId: input.version.id,
      definitionSha256: input.version.definitionSha256,
      valid: false,
      trace: validation.errors.map((err) => ({
        nodeId: err.nodeId ?? 'graph',
        nodeType: 'end',
        label: err.code,
        status: 'simulated_error',
        simulated: true,
        inputPreview: {},
        outputPreview: { error: err.message },
        estimatedCostUsd: 0,
        note: `Validation failed: ${err.message}`,
      })),
      finalOutput: {},
      estimatedCostUsd: 0,
      sideEffectsExecuted: 0,
      warnings,
      executedAt: new Date().toISOString(),
    };
  }

  const nodeMap = new Map<string, WorkflowNode>(def.nodes.map((n) => [n.id, n]));
  const outgoingEdges = new Map<string, WorkflowEdge[]>();
  const incomingEdges = new Map<string, WorkflowEdge[]>();
  for (const n of def.nodes) {
    outgoingEdges.set(n.id, []);
    incomingEdges.set(n.id, []);
  }
  for (const e of def.edges) {
    outgoingEdges.get(e.source)?.push(e);
    incomingEdges.get(e.target)?.push(e);
  }

  const safeInput = (redactMcpSecrets(input.sampleInput ?? {}) ?? {}) as Record<string, unknown>;
  const nodeOutputs: Record<string, Record<string, unknown>> = {};
  const activeNodes = new Set<string>(def.nodes.filter((n) => n.type === 'trigger').map((n) => n.id));
  const trace: WorkflowDryRunStep[] = [];
  let estimatedCostUsd = 0;
  let finalOutput: Record<string, unknown> = {};
  let approvalBlocked = false;

  for (const nodeId of validation.stats.topologicalOrder) {
    const node = nodeMap.get(nodeId)!;
    const context: Record<string, unknown> = { input: safeInput, nodes: nodeOutputs };

    if (!activeNodes.has(nodeId) || approvalBlocked) {
      trace.push({
        nodeId: node.id,
        nodeType: node.type,
        label: node.label,
        status: 'simulated_skipped',
        simulated: true,
        inputPreview: {},
        outputPreview: {},
        estimatedCostUsd: 0,
        note: approvalBlocked
          ? 'Skipped because simulated approval was rejected.'
          : 'Skipped because upstream branch did not select this path.',
      });
      continue;
    }

    let stepCost = 0;
    let outputPreview: Record<string, unknown> = {};
    let branchTaken: string | null = null;
    let note = 'Simulated deterministically.';
    let status: WorkflowDryRunStep['status'] = 'simulated_completed';
    const outE = outgoingEdges.get(node.id) ?? [];

    switch (node.type) {
      case 'trigger':
        outputPreview = { triggerType: node.config.triggerType ?? 'manual', input: safeInput };
        note = 'Simulated trigger received sample input.';
        for (const e of outE) activeNodes.add(e.target);
        break;

      case 'condition': {
        const result = evaluateSafeCondition(node.config.expression, context);
        branchTaken = result ? 'true' : 'false';
        outputPreview = { matched: result, branchTaken };
        note = `Evaluated safe expression -> "${branchTaken}".`;
        for (const e of outE) {
          if ((e.condition ?? e.label ?? '').toLowerCase() === branchTaken) {
            activeNodes.add(e.target);
          }
        }
        break;
      }

      case 'switch': {
        const val = String(readSafePath(context, node.config.switchPath) ?? '');
        const matched = (node.config.cases ?? []).find((c) => c.value === val);
        branchTaken = matched?.edgeLabel ?? node.config.defaultEdgeLabel ?? 'default';
        outputPreview = { value: val, branchTaken };
        note = `Switch matched branch "${branchTaken}".`;
        for (const e of outE) {
          const lbl = e.condition ?? e.label ?? '';
          if (lbl === branchTaken) activeNodes.add(e.target);
        }
        break;
      }

      case 'parallel_join': {
        const merged: Record<string, unknown> = {};
        for (const e of incomingEdges.get(node.id) ?? []) {
          if (nodeOutputs[e.source]) merged[e.source] = nodeOutputs[e.source];
        }
        outputPreview = { merged };
        note = 'Merged active upstream branch outputs.';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'ai_prompt': {
        stepCost =
          typeof node.config.estimatedCostUsd === 'number' && node.config.estimatedCostUsd >= 0
            ? node.config.estimatedCostUsd
            : 0.002;
        const prompt = renderSafeTemplate(node.config.userPromptTemplate, context);
        outputPreview = {
          simulated: true,
          renderedPrompt: prompt.slice(0, 500),
          text: `[SIMULATED AI RESPONSE for ${node.label}]`,
          providerSlug: node.config.providerSlug ?? 'simulated',
          modelId: node.config.modelId ?? 'simulated',
        };
        note = 'AI prompt call simulated (zero paid API request).';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'rag_retrieve': {
        const query = renderSafeTemplate(node.config.queryTemplate, context);
        outputPreview = {
          simulated: true,
          query: query.slice(0, 300),
          chunks: [],
          citations: [],
          insufficientEvidence: false,
        };
        note = 'RAG retrieval simulated (zero embedding/vector call).';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'agent_run': {
        stepCost =
          typeof node.config.agentBudgetUsdCap === 'number' && node.config.agentBudgetUsdCap >= 0
            ? Math.min(node.config.agentBudgetUsdCap, 0.02)
            : 0.005;
        outputPreview = {
          simulated: true,
          agentDefinitionId: node.config.agentDefinitionId ?? null,
          goal: renderSafeTemplate(node.config.goalTemplate, context).slice(0, 400),
          status: 'simulated_completed',
        };
        note = 'Agent invocation simulated (zero agent execution).';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'mcp_tool': {
        const args = resolveArgsTemplate(node.config.argsTemplate, context);
        outputPreview = {
          simulated: true,
          mcpServerId: node.config.mcpServerId ?? null,
          mcpToolId: node.config.mcpToolId ?? null,
          classification: node.config.toolClassification ?? 'write',
          argsRedacted: redactMcpSecrets(args),
        };
        note = 'MCP tool call simulated (zero external tool execution).';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'human_approval': {
        const decision = input.simulatedApprovalDecision ?? 'approved';
        outputPreview = {
          simulated: true,
          title: node.config.approvalTitle ?? node.label,
          riskLevel: node.config.approvalRiskLevel ?? 'high',
          simulatedDecision: decision,
        };
        if (decision === 'rejected') {
          status = 'simulated_approval_pending';
          approvalBlocked = true;
          note = 'Simulated human approval REJECTED — downstream nodes halted.';
        } else {
          status = 'simulated_approval_pending';
          note = 'Simulated human approval checkpoint (would pause real run in awaiting_approval).';
          for (const e of outE) activeNodes.add(e.target);
        }
        break;
      }

      case 'transform_template': {
        outputPreview = applySafeMappings(node.config.mappings, context);
        note = 'Applied safe declarative field mappings.';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'notify_internal': {
        outputPreview = {
          simulated: true,
          channel: node.config.channel ?? 'audit_only',
          message: renderSafeTemplate(node.config.messageTemplate, context).slice(0, 500),
        };
        note = 'Internal notification simulated (zero audit/network emit).';
        for (const e of outE) activeNodes.add(e.target);
        break;
      }

      case 'end': {
        outputPreview = node.config.outputMappings?.length
          ? applySafeMappings(node.config.outputMappings, context)
          : { ...nodeOutputs };
        finalOutput = outputPreview;
        note = 'Reached end node; mapped final simulated output.';
        break;
      }
    }

    nodeOutputs[node.id] = outputPreview;
    estimatedCostUsd = Number((estimatedCostUsd + stepCost).toFixed(6));
    if (node.type !== 'end') finalOutput = outputPreview;

    trace.push({
      nodeId: node.id,
      nodeType: node.type,
      label: node.label,
      status,
      simulated: true,
      branchTaken,
      inputPreview: safeInput,
      outputPreview: (redactMcpSecrets(outputPreview) ?? {}) as Record<string, unknown>,
      estimatedCostUsd: stepCost,
      note,
    });
  }

  return {
    simulated: true,
    workflowId: input.workflowId,
    workflowVersionId: input.version.id,
    definitionSha256: input.version.definitionSha256,
    valid: true,
    trace,
    finalOutput: (redactMcpSecrets(finalOutput) ?? {}) as Record<string, unknown>,
    estimatedCostUsd,
    sideEffectsExecuted: 0,
    warnings,
    executedAt: new Date().toISOString(),
  };
}
