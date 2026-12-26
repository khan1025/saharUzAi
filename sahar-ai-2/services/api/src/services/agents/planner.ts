import crypto from 'node:crypto';
import type {
  AgentBudgetConfig,
  AgentDefinitionRecord,
  AgentPlanDocument,
  AgentPlanStep,
  McpToolContextDescriptor,
  ModelRegistryEntry,
  NormalizedUsage,
  Phase2ChatMessage,
  RoutingMode,
} from '@sahar-ai/contracts';
import { ForbiddenError, ValidationError } from '../../lib/errors.js';

export interface AgentModelCallResult {
  text: string;
  providerSlug: string;
  modelId: string;
  modelEntry?: ModelRegistryEntry | null;
  usage: NormalizedUsage;
}

export interface AgentModelCaller {
  complete(input: {
    messages: Phase2ChatMessage[];
    preferredProviderSlug?: string | null;
    preferredModelId?: string | null;
    userId?: string;
    tenantId?: string;
    sessionId?: string | null;
    routingMode?: RoutingMode;
    requireStructuredOutput?: boolean;
    signal?: AbortSignal;
    maxOutputTokens?: number;
  }): Promise<AgentModelCallResult>;
}

const PROHIBITED_PLAN_PATTERNS = [
  /\b(rm\s+-rf|sudo\s+|chmod\s+777|curl\s+.*\|\s*(sh|bash))\b/i,
  /\b(drop\s+table|truncate\s+table|delete\s+from\s+users)\b/i,
];

/**
 * Validates DAG invariants: unique stepIds, maxSteps cap, no missing deps,
 * no cycles (Kahn topological sort), no prohibited shell/destructive commands,
 * and automatic enforcement of requiresApproval on non-idempotent/high-risk steps.
 */
export function validateAndNormalizePlan(
  rawSteps: AgentPlanStep[],
  budgets: AgentBudgetConfig,
  definition: AgentDefinitionRecord | null
): AgentPlanStep[] {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
    throw new ValidationError('Agent plan must contain at least one step');
  }
  if (rawSteps.length > budgets.maxSteps) {
    throw new ValidationError(
      `Agent plan contains ${rawSteps.length} steps, exceeding maxSteps (${budgets.maxSteps})`
    );
  }

  const seen = new Set<string>();
  const normalized: AgentPlanStep[] = rawSteps.map((s, idx) => {
    const stepId = (s.stepId || `step_${idx + 1}`).trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(stepId)) {
      throw new ValidationError(`Invalid stepId format: "${stepId}"`);
    }
    if (seen.has(stepId)) {
      throw new ValidationError(`Duplicate stepId in agent plan: "${stepId}"`);
    }
    seen.add(stepId);

    const combinedText = `${s.title} ${s.description} ${s.prompt ?? ''}`;
    for (const pat of PROHIBITED_PLAN_PATTERNS) {
      if (pat.test(combinedText)) {
        throw new ForbiddenError(
          `Agent plan step "${stepId}" contains a prohibited destructive or shell pattern`
        );
      }
    }

    const requiresWriteApproval = definition?.requiresApprovalForWrites ?? true;
    const isSensitive =
      s.riskLevel === 'high' ||
      s.riskLevel === 'critical' ||
      s.type === 'approval_gate' ||
      (s.type === 'mcp_tool' && (!s.idempotent || requiresWriteApproval));

    const idempotent = s.type === 'mcp_tool' ? Boolean(s.idempotent) : true;
    return {
      ...s,
      stepId,
      order: idx,
      dependsOn: Array.from(new Set(s.dependsOn ?? [])),
      idempotent,
      requiresApproval: Boolean(s.requiresApproval || isSensitive),
      timeoutMs: Math.min(Math.max(1000, s.timeoutMs || 30_000), budgets.maxDurationMs),
      // Non-idempotent steps NEVER receive automatic retries
      maxRetries: idempotent
        ? Math.min(Math.max(0, s.maxRetries ?? 0), budgets.maxRetriesPerIdempotentStep)
        : 0,
    };
  });

  // Verify dependency existence and detect cycles via Kahn's algorithm
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const s of normalized) {
    inDegree.set(s.stepId, 0);
    adj.set(s.stepId, []);
  }
  for (const s of normalized) {
    for (const dep of s.dependsOn) {
      if (!seen.has(dep)) {
        throw new ValidationError(`Step "${s.stepId}" depends on unknown step "${dep}"`);
      }
      if (dep === s.stepId) {
        throw new ValidationError(`Step "${s.stepId}" cannot depend on itself`);
      }
      adj.get(dep)!.push(s.stepId);
      inDegree.set(s.stepId, (inDegree.get(s.stepId) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  let visited = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited++;
    for (const next of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }
  if (visited !== normalized.length) {
    throw new ValidationError('Agent plan contains a dependency cycle');
  }

  return normalized;
}

/**
 * Deterministic topological ordering respecting step order for tie-breaking.
 */
export function topologicalSortSteps(steps: readonly AgentPlanStep[]): AgentPlanStep[] {
  const byId = new Map(steps.map((s) => [s.stepId, s]));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const s of steps) {
    inDegree.set(s.stepId, 0);
    adj.set(s.stepId, []);
  }
  for (const s of steps) {
    for (const dep of s.dependsOn) {
      adj.get(dep)?.push(s.stepId);
      inDegree.set(s.stepId, (inDegree.get(s.stepId) ?? 0) + 1);
    }
  }
  const ordered: AgentPlanStep[] = [];
  const ready = steps.filter((s) => (inDegree.get(s.stepId) ?? 0) === 0);
  while (ready.length > 0) {
    ready.sort((a, b) => a.order - b.order);
    const cur = ready.shift()!;
    ordered.push(cur);
    for (const nextId of adj.get(cur.stepId) ?? []) {
      const deg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, deg);
      if (deg === 0) {
        const nextStep = byId.get(nextId);
        if (nextStep) ready.push(nextStep);
      }
    }
  }
  return ordered;
}

/**
 * Task Planning & Decomposition Engine.
 * Supports caller-provided plans, deterministic zero-cost decomposition,
 * and optional routed model planning (never makes unmocked paid calls).
 */
export class AgentPlanner {
  public async createPlan(input: {
    goal: string;
    definition: AgentDefinitionRecord | null;
    budgets: AgentBudgetConfig;
    availableTools: readonly McpToolContextDescriptor[];
    providedSteps?: AgentPlanStep[];
    modelCaller?: AgentModelCaller | null;
    signal?: AbortSignal;
  }): Promise<AgentPlanDocument> {
    if (input.providedSteps && input.providedSteps.length > 0) {
      const validated = validateAndNormalizePlan(
        input.providedSteps,
        input.budgets,
        input.definition
      );
      return {
        planId: crypto.randomUUID(),
        goal: input.goal,
        plannerMode: 'provided_plan',
        steps: validated,
        createdAt: new Date().toISOString(),
      };
    }

    // Deterministic zero-cost decomposition template when no custom plan is provided
    const defaultTimeout = Math.min(30_000, input.budgets.maxDurationMs);
    const steps: AgentPlanStep[] = [];

    if (input.definition?.sandboxPolicy.allowMemoryRead ?? true) {
      steps.push({
        stepId: 'recall_context',
        order: 0,
        title: 'Recall relevant authorized memory',
        description: 'Retrieve scoped context memories as fenced untrusted reference data.',
        type: 'memory_recall',
        dependsOn: [],
        riskLevel: 'low',
        idempotent: true,
        requiresApproval: false,
        timeoutMs: Math.min(10_000, defaultTimeout),
        maxRetries: 1,
      });
    }

    const analyzeDeps = steps.length > 0 ? [steps[0]!.stepId] : [];
    steps.push({
      stepId: 'analyze_goal',
      order: steps.length,
      title: 'Analyze task goal and constraints',
      description: `Decompose and analyze: ${input.goal.slice(0, 200)}`,
      type: 'llm_reasoning',
      dependsOn: analyzeDeps,
      riskLevel: 'low',
      idempotent: true,
      requiresApproval: false,
      prompt: `Analyze the following user-authorized task concisely without inventing external facts or claiming unauthorized actions:\n${input.goal}`,
      timeoutMs: defaultTimeout,
      maxRetries: 1,
    });

    const synthesisDeps = ['analyze_goal'];
    steps.push({
      stepId: 'synthesize_result',
      order: steps.length,
      title: 'Synthesize final response',
      description: 'Produce a concise, bounded summary citing only verified step outputs.',
      type: 'synthesis',
      dependsOn: synthesisDeps,
      riskLevel: 'low',
      idempotent: true,
      requiresApproval: false,
      prompt: `Provide a clear final summary completing the goal using only the fenced observations above: ${input.goal}`,
      timeoutMs: defaultTimeout,
      maxRetries: 1,
    });

    const validated = validateAndNormalizePlan(steps, input.budgets, input.definition);
    return {
      planId: crypto.randomUUID(),
      goal: input.goal,
      plannerMode: 'deterministic_template',
      steps: validated,
      createdAt: new Date().toISOString(),
    };
  }
}
