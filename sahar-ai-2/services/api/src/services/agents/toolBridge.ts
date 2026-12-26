import crypto from 'node:crypto';
import type {
  AgentActorContext,
  AgentDefinitionRecord,
  McpToolContextDescriptor,
} from '@sahar-ai/contracts';
import { ConflictError, ForbiddenError } from '../../lib/errors.js';
import { canonicalizeJson } from '../../lib/canonicalJson.js';
import type { McpEngineBundle, McpLinkedApprovalConsumptionContext } from '../mcp/index.js';
import type { AgentAuditService } from './audit.js';
import { fenceUntrustedAgentContent } from './audit.js';
import type { AgentCoordinator } from './coordination.js';

export function computeToolIdempotencyKey(input: {
  runId: string;
  stepId: string;
  toolQualifiedName: string;
  args: Record<string, unknown>;
}): string {
  const canonicalArgs = canonicalizeJson(input.args);
  return crypto
    .createHash('sha256')
    .update(`${input.runId}:${input.stepId}:${input.toolQualifiedName}:${canonicalArgs}`)
    .digest('hex');
}

export interface AgentToolExecutionOutcome {
  skippedDuplicate: boolean;
  executionId: string | null;
  fencedOutput: string;
  sanitizedOutput: string;
  injectionWarning: boolean;
}

/**
 * Bridges Agent tool selection & execution STRICTLY through Phase 4's
 * McpContextBridge and McpSecureExecutor.
 * Zero bypass of kill switch, RBAC, human approvals, AJV validation, rate limits,
 * secret redaction, or prompt-injection fencing.
 */
export class AgentMcpToolBridge {
  private readonly mcpEngine: McpEngineBundle;
  private readonly coordinator: AgentCoordinator;
  private readonly auditService: AgentAuditService;

  constructor(deps: {
    mcpEngine: McpEngineBundle;
    coordinator: AgentCoordinator;
    auditService: AgentAuditService;
  }) {
    this.mcpEngine = deps.mcpEngine;
    this.coordinator = deps.coordinator;
    this.auditService = deps.auditService;
  }

  public isExternalExecutionEnabled(): boolean {
    return this.mcpEngine.runtime.isExternalExecutionEnabled();
  }

  public async listSelectableTools(input: {
    actor: AgentActorContext;
    definition: AgentDefinitionRecord | null;
  }): Promise<McpToolContextDescriptor[]> {
    // Honor agent definition policy AND Phase 4 global kill switch
    if (!this.mcpEngine.runtime.isExternalExecutionEnabled()) {
      return [];
    }
    if (input.definition && !input.definition.allowMcpTools) {
      return [];
    }

    const allDescriptors = await this.mcpEngine.contextBridge.getAuthorizedToolDescriptors({
      userId: input.actor.userId,
      role: input.actor.role,
      tenantId: input.actor.tenantId,
      isAgentActor: true,
    });

    if (!input.definition) {
      return [];
    }
    const allowlist = new Set(input.definition.allowedMcpToolNames);
    if (allowlist.size === 0) {
      return [];
    }
    return allDescriptors.filter(
      (d) => allowlist.has(d.qualifiedName) || allowlist.has(d.toolName)
    );
  }

  public async requestLinkedMcpApproval(input: {
    actor: AgentActorContext;
    definition: AgentDefinitionRecord | null;
    serverId: string;
    toolId: string;
    toolQualifiedName: string;
    args: Record<string, unknown>;
    conversationId?: string | null;
    reason?: string | null;
  }) {
    if (!this.mcpEngine.runtime.isExternalExecutionEnabled()) {
      return null;
    }
    if (!input.definition || !input.definition.allowMcpTools) {
      throw new ForbiddenError('This agent definition is not authorized to invoke MCP tools');
    }
    const server = await this.mcpEngine.serverRegistry.getServer(
      input.serverId,
      input.actor.tenantId
    );
    const tool = await this.mcpEngine.toolRegistry.getTool(input.toolId);
    if (tool.serverId !== server.id) {
      throw new ForbiddenError('MCP tool does not belong to the specified server');
    }
    const evaluation = await this.mcpEngine.permissions.evaluateAccess({
      subject: {
        userId: input.actor.userId,
        role: input.actor.role,
        tenantId: input.actor.tenantId,
        isAgentActor: true,
      },
      server,
      tool,
      args: input.args,
      approvalId: null,
      externalExecutionEnabled: this.mcpEngine.runtime.isExternalExecutionEnabled(),
    });
    if (!evaluation.requiresApproval) {
      return null;
    }
    const knownSecrets = this.mcpEngine.clientManager.getSecretsForRedaction(server.id);
    return this.mcpEngine.permissions.requestApproval({
      tenantId: input.actor.tenantId,
      server,
      tool,
      requestedByUserId: input.actor.userId,
      requestedByRole: input.actor.role,
      conversationId: input.conversationId ?? null,
      args: input.args,
      reason: input.reason ?? `Requested by agent "${input.definition.slug}"`,
      requestId: input.actor.requestId ?? null,
      knownSecrets,
    });
  }

  public async validateToolAccessReadOnly(input: {
    actor: AgentActorContext;
    definition: AgentDefinitionRecord | null;
    serverId: string;
    toolId: string;
    toolQualifiedName: string;
    args: Record<string, unknown>;
    mcpApprovalId?: string | null;
  }) {
    const server = await this.mcpEngine.serverRegistry.getServer(
      input.serverId,
      input.actor.tenantId
    );
    const tool = await this.mcpEngine.toolRegistry.getTool(input.toolId);
    if (tool.serverId !== server.id) {
      throw new ForbiddenError('MCP tool does not belong to the specified server');
    }
    return this.mcpEngine.permissions.evaluateAccess({
      subject: {
        userId: input.actor.userId,
        role: input.actor.role,
        tenantId: input.actor.tenantId,
        isAgentActor: true,
      },
      server,
      tool,
      args: input.args,
      approvalId: input.mcpApprovalId ?? null,
      externalExecutionEnabled: this.mcpEngine.runtime.isExternalExecutionEnabled(),
    });
  }

  public async executeAuthorizedTool(input: {
    actor: AgentActorContext;
    definition: AgentDefinitionRecord | null;
    runId: string;
    stepId: string;
    serverId: string;
    toolId: string;
    toolQualifiedName: string;
    args: Record<string, unknown>;
    idempotent: boolean;
    idempotencyKey?: string;
    mcpApprovalId?: string | null;
    conversationId?: string | null;
    signal?: AbortSignal;
    consumeLinkedApprovals?: (ctx: McpLinkedApprovalConsumptionContext) => Promise<void>;
    consumeAgentApprovalOnly?: () => Promise<void>;
  }): Promise<AgentToolExecutionOutcome> {
    if (!this.mcpEngine.runtime.isExternalExecutionEnabled()) {
      throw new ForbiddenError(
        'External MCP execution is disabled by global policy (MCP_EXTERNAL_EXECUTION_ENABLED=false)'
      );
    }
    if (!input.definition || !input.definition.allowMcpTools) {
      throw new ForbiddenError('This agent definition is not authorized to invoke MCP tools');
    }

    const allowlist = new Set(input.definition.allowedMcpToolNames);
    if (!allowlist.has(input.toolQualifiedName)) {
      const tool = await this.mcpEngine.toolRegistry.getTool(input.toolId);
      if (!allowlist.has(tool.toolName)) {
        throw new ForbiddenError(
          `Tool "${input.toolQualifiedName}" is not in agent "${input.definition.slug}" allowlist`
        );
      }
    }

    const idemKey =
      input.idempotencyKey ??
      computeToolIdempotencyKey({
        runId: input.runId,
        stepId: input.stepId,
        toolQualifiedName: input.toolQualifiedName,
        args: input.args,
      });

    // Prevent duplicate execution of non-idempotent actions across replicas / retries
    const existing = await this.coordinator.getIdempotencyEntry(idemKey);
    if (existing) {
      if (existing.startsWith('completed:')) {
        await this.auditService.appendRunEvent({
          runId: input.runId,
          tenantId: input.actor.tenantId,
          stepId: input.stepId,
          eventType: 'mcp_tool.duplicate_prevented',
          severity: 'warn',
          message: `Skipped duplicate invocation of "${input.toolQualifiedName}" (already completed under idempotency key)`,
          details: { idempotencyKey: idemKey },
        });
        const fenced = fenceUntrustedAgentContent({
          sourceLabel: input.toolQualifiedName,
          content: `[duplicate execution prevented; prior result digest=${existing.slice(10)}]`,
        });
        return {
          skippedDuplicate: true,
          executionId: null,
          fencedOutput: fenced.fencedText,
          sanitizedOutput: fenced.sanitizedText,
          injectionWarning: false,
        };
      }
      throw new ConflictError(
        `Non-idempotent MCP action "${input.toolQualifiedName}" is already in-flight`
      );
    }

    const ownerToken = `in_flight:${crypto.randomUUID()}`;
    const inFlightTtlMs = 5 * 60 * 1000;
    const completedTtlMs = 24 * 60 * 60 * 1000;
    const claimed = await this.coordinator.claimIdempotencyKey(idemKey, inFlightTtlMs, ownerToken);
    if (!claimed) {
      throw new ConflictError(
        `Concurrent invocation blocked for "${input.toolQualifiedName}" (idempotency guard)`
      );
    }

    try {
      const result = await this.mcpEngine.executor.executeTool({
        subject: {
          userId: input.actor.userId,
          role: input.actor.role,
          tenantId: input.actor.tenantId,
          // Always marks calls originating from an autonomous agent as agent actors
          isAgentActor: true,
        },
        serverId: input.serverId,
        toolId: input.toolId,
        args: input.args,
        approvalId: input.mcpApprovalId ?? null,
        conversationId: input.conversationId ?? null,
        requestId: input.actor.requestId ?? null,
        signal: input.signal,
        consumeLinkedApprovals: input.consumeLinkedApprovals,
        consumeAgentApprovalOnly: input.consumeAgentApprovalOnly,
      });

      const digest = crypto
        .createHash('sha256')
        .update(result.sanitizedOutput)
        .digest('hex')
        .slice(0, 16);
      await this.coordinator.markIdempotencyCompletedIfOwned(
        idemKey,
        ownerToken,
        digest,
        completedTtlMs
      );

      const fenced = fenceUntrustedAgentContent({
        sourceLabel: input.toolQualifiedName,
        content: result.sanitizedOutput,
      });

      return {
        skippedDuplicate: false,
        executionId: result.execution.id,
        fencedOutput: fenced.fencedText,
        sanitizedOutput: fenced.sanitizedText,
        injectionWarning: result.injectionWarning || fenced.injectionWarning,
      };
    } catch (err) {
      // Only release idempotency claim if WE still own it and action is idempotent or denied pre-exec
      if (input.idempotent || err instanceof ForbiddenError) {
        await this.coordinator.releaseIdempotencyKeyIfOwned(idemKey, ownerToken);
      }
      throw err;
    }
  }
}
