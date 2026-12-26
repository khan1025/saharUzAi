import type {
  AgentActorContext,
  AgentBudgetConfig,
  AgentDefinitionRecord,
  AgentRunRecord,
  AgentUsageSnapshot,
} from '@sahar-ai/contracts';
import { ForbiddenError } from '../../lib/errors.js';
import { fenceUntrustedAgentContent } from './audit.js';
import type { AgentBudgetManager } from './budgets.js';
import type { AgentRegistryService } from './registry.js';

export interface SubAgentExecutionCallback {
  (input: {
    actor: AgentActorContext;
    goal: string;
    agentSlug: string;
    agentDefinitionId?: string | null;
    parentRunId: string;
    rootRunId: string;
    delegationDepth: number;
    budgets: AgentBudgetConfig;
    activeAncestors: ReadonlySet<string>;
    signal?: AbortSignal;
  }): Promise<AgentRunRecord>;
}

/**
 * Multi-Agent Orchestration Engine.
 * Enforces bounded delegation depth, max sub-agents, allowed delegate lists,
 * cycle detection, strict subset budget slicing, and untrusted output fencing.
 */
export class MultiAgentOrchestrator {
  private readonly registry: AgentRegistryService;
  private readonly budgetManager: AgentBudgetManager;

  constructor(deps: {
    registry: AgentRegistryService;
    budgetManager: AgentBudgetManager;
  }) {
    this.registry = deps.registry;
    this.budgetManager = deps.budgetManager;
  }

  public async delegateToSubAgent(input: {
    actor: AgentActorContext;
    parentRun: AgentRunRecord;
    parentDefinition: AgentDefinitionRecord | null;
    parentUsage: AgentUsageSnapshot;
    targetAgentSlug: string;
    delegateGoal: string;
    activeAncestors: ReadonlySet<string>;
    runSubAgent: SubAgentExecutionCallback;
    signal?: AbortSignal;
  }): Promise<{ subRun: AgentRunRecord; fencedOutput: string }> {
    const targetSlug = input.targetAgentSlug.trim().toLowerCase();

    if (
      input.parentDefinition &&
      !input.parentDefinition.sandboxPolicy.allowSubAgentDelegation
    ) {
      throw new ForbiddenError('Parent agent sandbox policy forbids sub-agent delegation');
    }

    if (
      input.parentDefinition &&
      input.parentDefinition.allowedDelegateSlugs.length > 0 &&
      !input.parentDefinition.allowedDelegateSlugs.includes(targetSlug)
    ) {
      throw new ForbiddenError(
        `Agent "${input.parentRun.agentSlug}" is not allowed to delegate to "${targetSlug}"`
      );
    }

    if (input.activeAncestors.has(targetSlug)) {
      throw new ForbiddenError(
        `Circular multi-agent delegation detected involving "${targetSlug}"`
      );
    }

    const nextDepth = input.parentRun.delegationDepth + 1;
    if (nextDepth > input.parentRun.budgets.maxDelegationDepth) {
      throw new ForbiddenError(
        `Delegation depth ${nextDepth} exceeds maxDelegationDepth (${input.parentRun.budgets.maxDelegationDepth})`
      );
    }

    if (input.parentUsage.subAgentsSpawned + 1 > input.parentRun.budgets.maxSubAgents) {
      throw new ForbiddenError(
        `Sub-agent count would exceed maxSubAgents (${input.parentRun.budgets.maxSubAgents})`
      );
    }

    const childDef = await this.registry.getDefinitionBySlug(targetSlug, input.actor.tenantId);
    const slicedBudget = this.budgetManager.sliceChildBudget(
      input.parentRun.budgets,
      input.parentUsage
    );

    const nextAncestors = new Set(input.activeAncestors);
    nextAncestors.add(input.parentRun.agentSlug.toLowerCase());

    const subRun = await input.runSubAgent({
      actor: input.actor,
      goal: input.delegateGoal,
      agentSlug: targetSlug,
      agentDefinitionId: childDef?.id ?? null,
      parentRunId: input.parentRun.id,
      rootRunId: input.parentRun.rootRunId ?? input.parentRun.id,
      delegationDepth: nextDepth,
      budgets: slicedBudget,
      activeAncestors: nextAncestors,
      signal: input.signal,
    });

    const fenced = fenceUntrustedAgentContent({
      sourceLabel: `sub_agent:${subRun.agentSlug}:${subRun.id}`,
      content: subRun.resultSummary ?? `[sub-agent finished with status=${subRun.status}]`,
      maxBytes: 32_768,
    });

    return { subRun, fencedOutput: fenced.fencedText };
  }
}
