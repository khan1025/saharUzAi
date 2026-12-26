import type { McpExecutionRecord, McpServerPermissionSubject } from '@sahar-ai/contracts';
import {
  AppError,
  ForbiddenError,
  ValidationError,
} from '../../lib/errors.js';
import {
  redactMcpSecrets,
  sanitizeAndFenceToolOutput,
  type McpAuditService,
} from './audit.js';
import type { McpClientManager } from './clientManager.js';
import type { McpPermissionEngine } from './permissions.js';
import type { McpCoreRuntime } from './runtime.js';
import type { McpServerRegistryService } from './serverRegistry.js';
import {
  computeCanonicalArgsHash,
  validateToolArguments,
  type McpToolRegistryService,
} from './toolRegistry.js';
import { InMemoryDevMcpRateLimiter, type McpRateLimiter } from './rateLimiter.js';

export interface McpLinkedApprovalConsumptionContext {
  mcpApprovalId: string;
  serverId: string;
  toolId: string;
  requestedByUserId: string;
  argsSha256: string;
  toolSchemaHash: string;
}

export interface McpExecutionResult {
  execution: McpExecutionRecord;
  fencedOutput: string;
  sanitizedOutput: string;
  outputTruncated: boolean;
  injectionWarning: boolean;
}

/**
 * Secure MCP Tool Execution Engine.
 * Enforces every Phase 4 security invariant before, during, and after tool invocation:
 * 1. Global kill switch + server approval + enabled state
 * 2. Tenant isolation & RBAC & separate read/write permissions
 * 3. Human-only single-use approval bound to exact args SHA-256 + schema hash
 * 4. Strict AJV argument validation (prototype pollution blocked)
 * 5. Atomic distributed tenant/user/server/tool rate limits (Redis Lua, fail-closed in strict mode)
 * 6. Fail-closed pre-execution audit write (aborts with 503 on failure)
 * 7. Timeout (AbortController) + cancellation propagation
 * 8. Output byte cap, recursive secret redaction, prompt-injection fencing
 * 9. Fail-closed post-execution audit & append-only mcp_execution_events
 */
export class McpSecureExecutor {
  private readonly runtime: McpCoreRuntime;
  private readonly serverRegistry: McpServerRegistryService;
  private readonly toolRegistry: McpToolRegistryService;
  private readonly permissions: McpPermissionEngine;
  private readonly clientManager: McpClientManager;
  private readonly auditService: McpAuditService;
  private readonly rateLimiter: McpRateLimiter;

  constructor(deps: {
    runtime: McpCoreRuntime;
    serverRegistry: McpServerRegistryService;
    toolRegistry: McpToolRegistryService;
    permissions: McpPermissionEngine;
    clientManager: McpClientManager;
    auditService: McpAuditService;
    rateLimiter?: McpRateLimiter;
  }) {
    this.runtime = deps.runtime;
    this.serverRegistry = deps.serverRegistry;
    this.toolRegistry = deps.toolRegistry;
    this.permissions = deps.permissions;
    this.clientManager = deps.clientManager;
    this.auditService = deps.auditService;
    this.rateLimiter = deps.rateLimiter ?? new InMemoryDevMcpRateLimiter();
  }

  public getRateLimiter(): McpRateLimiter {
    return this.rateLimiter;
  }

  public async executeTool(input: {
    subject: McpServerPermissionSubject;
    serverId: string;
    toolId: string;
    args: Record<string, unknown>;
    approvalId?: string | null;
    conversationId?: string | null;
    requestId?: string | null;
    signal?: AbortSignal;
    /**
     * Authoritative shared-transaction callback invoked strictly after pre-audit succeeds
     * when a linked Phase 5 approval_requests row must be consumed together with mcp_approvals.
     */
    consumeLinkedApprovals?: (ctx: McpLinkedApprovalConsumptionContext) => Promise<void>;
    /** Invoked only when an agent step required approval even though MCP policy returned ALLOWED. */
    consumeAgentApprovalOnly?: () => Promise<void>;
  }): Promise<McpExecutionResult> {
    const startMs = Date.now();
    const server = await this.serverRegistry.getServer(input.serverId, input.subject.tenantId);
    const tool = await this.toolRegistry.getTool(input.toolId);
    if (tool.serverId !== server.id) {
      throw new ForbiddenError('MCP tool does not belong to the specified server');
    }

    const knownSecrets = this.clientManager.getSecretsForRedaction(server.id);
    const argsRedacted = redactMcpSecrets(input.args, knownSecrets);

    // 1. Validate arguments against registered JSON Schema
    const argCheck = validateToolArguments(tool.inputSchema, input.args);
    if (!argCheck.valid) {
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.subject.userId,
        actorRole: input.subject.role,
        tenantId: input.subject.tenantId,
        eventType: 'mcp.execution_denied_invalid_args',
        resourceType: 'mcp_tool',
        resourceId: tool.id,
        outcome: 'denied',
        requestId: input.requestId,
        details: { toolName: tool.toolName, errors: argCheck.errors },
        knownSecrets,
      });
      throw new ValidationError('Invalid MCP tool arguments', { errors: argCheck.errors });
    }

    // 2. Evaluate permissions, tenant isolation, kill switch, and approval binding
    const evaluation = await this.permissions.evaluateAccess({
      subject: input.subject,
      server,
      tool,
      args: input.args,
      approvalId: input.approvalId,
      externalExecutionEnabled: this.runtime.isExternalExecutionEnabled(),
    });

    if (!evaluation.allowed) {
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.subject.userId,
        actorRole: input.subject.role,
        tenantId: input.subject.tenantId,
        eventType: 'mcp.execution_denied',
        resourceType: 'mcp_tool',
        resourceId: tool.id,
        outcome: 'denied',
        requestId: input.requestId,
        details: {
          serverSlug: server.slug,
          toolName: tool.toolName,
          code: evaluation.code,
          reason: evaluation.reason,
        },
        knownSecrets,
      });
      throw new ForbiddenError(evaluation.reason);
    }

    // 3. Atomic distributed tenant, user, server, and tool rate limits (fail-closed in strict mode)
    const rlDecision = await this.rateLimiter.checkAndConsume([
      {
        scope: 'tenant',
        key: input.subject.tenantId,
        maxPerMinute: Math.max(server.rateLimitRpm * 4, 60),
      },
      {
        scope: 'user',
        key: `${input.subject.tenantId}:${input.subject.userId}`,
        maxPerMinute: Math.max(server.rateLimitRpm, 30),
      },
      {
        scope: 'server',
        key: `${input.subject.tenantId}:${server.id}`,
        maxPerMinute: server.rateLimitRpm,
      },
      {
        scope: 'tool',
        key: `${input.subject.tenantId}:${input.subject.userId}:${tool.id}`,
        maxPerMinute: evaluation.effectiveRateLimitRpm,
      },
    ]);

    if (!rlDecision.allowed) {
      await this.auditService.recordMandatoryAudit({
        actorUserId: input.subject.userId,
        actorRole: input.subject.role,
        tenantId: input.subject.tenantId,
        eventType: 'mcp.execution_rate_limited',
        resourceType: 'mcp_tool',
        resourceId: tool.id,
        outcome: 'denied',
        requestId: input.requestId,
        details: {
          blockedScope: rlDecision.blockedScope,
          retryAfterMs: rlDecision.retryAfterMs,
          rateLimiterMode: rlDecision.mode,
        },
        knownSecrets,
      });
      throw new AppError(429, 'MCP_RATE_LIMITED', 'MCP execution rate limit exceeded', {
        blockedScope: rlDecision.blockedScope,
        retryAfterMs: rlDecision.retryAfterMs,
      });
    }

    // 4. Mandatory fail-closed pre-execution audit write BEFORE touching transport
    const preAuditId = await this.auditService.recordMandatoryAudit({
      actorUserId: input.subject.userId,
      actorRole: input.subject.role,
      tenantId: input.subject.tenantId,
      eventType: 'mcp.execution_started',
      resourceType: 'mcp_tool',
      resourceId: tool.id,
      outcome: 'allowed',
      requestId: input.requestId,
      details: {
        serverSlug: server.slug,
        toolName: tool.toolName,
        classification: tool.classification,
        approvalId: input.approvalId ?? null,
        argsRedacted,
      },
      knownSecrets,
    });

    const execution = await this.auditService.createExecution({
      tenantId: input.subject.tenantId,
      userId: input.subject.userId,
      serverId: server.id,
      toolId: tool.id,
      toolName: tool.toolName,
      conversationId: input.conversationId,
      approvalId: input.approvalId,
      requestId: input.requestId,
      status: 'running',
      classification: tool.classification,
      argsRedacted,
      auditEventId: preAuditId,
    });

    await this.auditService.appendExecutionEvent({
      executionId: execution.id,
      tenantId: input.subject.tenantId,
      serverId: server.id,
      eventType: 'started',
      message: `Starting MCP tool "${tool.toolName}" on server "${server.slug}"`,
      details: { classification: tool.classification, approvalId: input.approvalId ?? null },
      knownSecrets,
    });

    // Consume single-use approval(s) atomically strictly after pre-audit succeeds
    if (input.approvalId && evaluation.code === 'ALLOWED_WITH_APPROVAL') {
      const canonicalArgsSha256 = computeCanonicalArgsHash(input.args);
      if (input.consumeLinkedApprovals) {
        await input.consumeLinkedApprovals({
          mcpApprovalId: input.approvalId,
          serverId: server.id,
          toolId: tool.id,
          requestedByUserId: input.subject.userId,
          argsSha256: canonicalArgsSha256,
          toolSchemaHash: tool.schemaHash,
        });
      } else {
        await this.permissions.consumeApproval(input.approvalId, input.subject.tenantId, undefined, {
          serverId: server.id,
          toolId: tool.id,
          requestedByUserId: input.subject.userId,
          argsSha256: canonicalArgsSha256,
          toolSchemaHash: tool.schemaHash,
        });
      }
    } else if (input.consumeAgentApprovalOnly) {
      await input.consumeAgentApprovalOnly();
    }

    const releaseSlot = this.runtime.acquireExecutionSlot();
    const timeoutMs = Math.min(
      tool.timeoutMs,
      server.timeoutMs,
      this.runtime.getConfig().defaultTimeoutMs
    );
    const maxOutputBytes = Math.min(
      tool.maxOutputBytes,
      this.runtime.getConfig().maxOutputBytes
    );

    const controller = new AbortController();
    let timedOut = false;
    let cancelled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(`MCP tool execution timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    const onExternalAbort = () => {
      cancelled = true;
      controller.abort(input.signal?.reason ?? new Error('MCP execution cancelled'));
    };
    if (input.signal) {
      if (input.signal.aborted) {
        onExternalAbort();
      } else {
        input.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    try {
      const session = await this.clientManager.getOrReconnectSession(server, controller.signal);
      const updatedSecrets = this.clientManager.getSecretsForRedaction(server.id);

      const rawCallResult = await Promise.race([
        session.callTool(tool.toolName, input.args, {
          signal: controller.signal,
          timeoutMs,
        }),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(controller.signal.reason ?? new Error('Aborted')),
            { once: true }
          );
        }),
      ]);

      const durationMs = Date.now() - startMs;
      const sanitized = sanitizeAndFenceToolOutput({
        serverSlug: server.slug,
        toolName: tool.toolName,
        rawOutput: rawCallResult.structuredContent ?? rawCallResult.content,
        maxOutputBytes,
        knownSecrets: updatedSecrets,
      });

      const status = rawCallResult.isError ? 'failed' : 'succeeded';
      if (status === 'succeeded') {
        await this.clientManager.recordCallSuccess(server.id, durationMs);
      }

      const postAuditId = await this.auditService.recordMandatoryAudit({
        actorUserId: input.subject.userId,
        actorRole: input.subject.role,
        tenantId: input.subject.tenantId,
        eventType: status === 'succeeded' ? 'mcp.execution_succeeded' : 'mcp.execution_tool_error',
        resourceType: 'mcp_tool',
        resourceId: tool.id,
        outcome: status === 'succeeded' ? 'allowed' : 'error',
        requestId: input.requestId,
        details: {
          executionId: execution.id,
          durationMs,
          outputBytes: sanitized.outputBytes,
          truncated: sanitized.truncated,
          injectionWarning: sanitized.injectionWarning,
        },
        knownSecrets: updatedSecrets,
      });

      await this.auditService.appendExecutionEvent({
        executionId: execution.id,
        tenantId: input.subject.tenantId,
        serverId: server.id,
        eventType: status,
        severity: sanitized.injectionWarning ? 'warn' : status === 'succeeded' ? 'info' : 'error',
        message: sanitized.injectionWarning
          ? `Tool "${tool.toolName}" completed with potential prompt-injection markers fenced`
          : `Tool "${tool.toolName}" finished with status "${status}" in ${durationMs}ms`,
        details: {
          outputBytes: sanitized.outputBytes,
          truncated: sanitized.truncated,
          injectionMatches: sanitized.injectionMatches,
        },
        knownSecrets: updatedSecrets,
      });

      const finalized =
        (await this.auditService.finalizeExecution(execution.id, {
          status,
          outputPreviewRedacted: sanitized.sanitizedText.slice(0, 2000),
          outputBytes: sanitized.outputBytes,
          outputTruncated: sanitized.truncated,
          injectionWarning: sanitized.injectionWarning,
          durationMs,
          auditEventId: postAuditId,
        })) ?? execution;

      return {
        execution: finalized,
        fencedOutput: sanitized.fencedText,
        sanitizedOutput: sanitized.sanitizedText,
        outputTruncated: sanitized.truncated,
        injectionWarning: sanitized.injectionWarning,
      };
    } catch (err) {
      const durationMs = Date.now() - startMs;
      const latestSecrets = this.clientManager.getSecretsForRedaction(server.id);
      const safeErrMsg = redactMcpSecrets(
        err instanceof Error ? err.message : String(err),
        latestSecrets
      );
      const status = timedOut ? 'timed_out' : cancelled ? 'cancelled' : 'failed';
      const errorCode = timedOut
        ? 'MCP_TIMEOUT'
        : cancelled
          ? 'MCP_CANCELLED'
          : err instanceof AppError
            ? err.code
            : 'MCP_EXECUTION_FAILED';

      if (!cancelled) {
        await this.clientManager.recordFailure(server.id, errorCode, safeErrMsg);
      }

      // Best-effort finalize record if audit itself threw
      try {
        await this.auditService.finalizeExecution(execution.id, {
          status: errorCode === 'SERVICE_UNAVAILABLE' ? 'audit_failed' : status,
          durationMs,
          errorCode,
          errorMessageRedacted: safeErrMsg,
        });
        await this.auditService.appendExecutionEvent({
          executionId: execution.id,
          tenantId: input.subject.tenantId,
          serverId: server.id,
          eventType: status,
          severity: 'error',
          message: safeErrMsg,
          details: { errorCode, durationMs },
          knownSecrets: latestSecrets,
        });
      } catch {
        // Re-throw original failure safely below
      }

      if (err instanceof AppError) throw err;
      throw new AppError(timedOut ? 504 : cancelled ? 499 : 502, errorCode, safeErrMsg);
    } finally {
      clearTimeout(timer);
      if (input.signal) {
        input.signal.removeEventListener('abort', onExternalAbort);
      }
      releaseSlot();
    }
  }
}
