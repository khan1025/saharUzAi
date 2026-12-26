import {
  MCP_PROTOCOL_VERSION,
  MCP_SDK_PACKAGE,
  MCP_SDK_VERSION,
  MCP_SUPPORTED_TRANSPORTS,
  type McpRuntimeState,
} from '@sahar-ai/contracts';
import { ForbiddenError } from '../../lib/errors.js';

export interface McpRuntimeConfig {
  externalExecutionEnabled: boolean;
  allowStdio: boolean;
  stdioAllowedCommands: readonly string[];
  globalAllowedHosts: readonly string[];
  defaultTimeoutMs: number;
  maxOutputBytes: number;
  maxConcurrentExecutions: number;
  approvalTtlSeconds: number;
}

const VALID_TRANSITIONS: Record<McpRuntimeState, readonly McpRuntimeState[]> = {
  disabled: ['idle', 'connecting', 'degraded', 'error', 'disabled'],
  idle: ['connecting', 'degraded', 'error', 'disabled', 'disconnected'],
  connecting: ['initializing', 'degraded', 'error', 'disconnected', 'disabled'],
  initializing: ['ready', 'degraded', 'error', 'disconnected', 'disabled'],
  ready: ['degraded', 'disconnected', 'error', 'disabled'],
  degraded: ['connecting', 'ready', 'disconnected', 'error', 'disabled'],
  disconnected: ['connecting', 'idle', 'degraded', 'disabled', 'error'],
  error: ['connecting', 'ready', 'disconnected', 'disabled', 'idle'],
};

/**
 * MCP Core Runtime: manages global kill switch, protocol/SDK metadata,
 * server lifecycle state machine, and graceful shutdown hooks.
 */
export class McpCoreRuntime {
  private readonly config: McpRuntimeConfig;
  private readonly states = new Map<string, McpRuntimeState>();
  private readonly shutdownHandlers: Array<() => Promise<void>> = [];
  private activeExecutions = 0;

  constructor(config: McpRuntimeConfig) {
    this.config = config;
  }

  public getConfig(): McpRuntimeConfig {
    return {
      ...this.config,
      stdioAllowedCommands: [...this.config.stdioAllowedCommands],
      globalAllowedHosts: [...this.config.globalAllowedHosts],
    };
  }

  public getMetadata() {
    return {
      phase: 4 as const,
      sdkPackage: MCP_SDK_PACKAGE,
      sdkVersion: MCP_SDK_VERSION,
      protocolVersion: MCP_PROTOCOL_VERSION,
      supportedTransports: MCP_SUPPORTED_TRANSPORTS,
      deprecatedTransportsDisabled: ['legacy_sse'],
      externalExecutionEnabled: this.config.externalExecutionEnabled,
      stdioAllowed: this.config.allowStdio,
      stdioAllowlistCount: this.config.stdioAllowedCommands.length,
    };
  }

  public isExternalExecutionEnabled(): boolean {
    return this.config.externalExecutionEnabled;
  }

  public assertExternalExecutionAllowed(serverExternalApproved: boolean): void {
    if (!this.config.externalExecutionEnabled) {
      throw new ForbiddenError(
        'External MCP execution is disabled by global policy (MCP_EXTERNAL_EXECUTION_ENABLED=false)'
      );
    }
    if (!serverExternalApproved) {
      throw new ForbiddenError(
        'External execution has not been explicitly approved for this MCP server'
      );
    }
  }

  public getState(serverId: string): McpRuntimeState {
    return this.states.get(serverId) ?? 'disabled';
  }

  public transitionState(serverId: string, next: McpRuntimeState): McpRuntimeState {
    const current = this.states.get(serverId) ?? 'disabled';
    if (current === next) return next;
    const allowed = VALID_TRANSITIONS[current] ?? [];
    if (!allowed.includes(next)) {
      throw new Error(`Invalid MCP lifecycle transition for server ${serverId}: ${current} -> ${next}`);
    }
    this.states.set(serverId, next);
    return next;
  }

  public acquireExecutionSlot(): () => void {
    if (this.activeExecutions >= this.config.maxConcurrentExecutions) {
      throw new ForbiddenError(
        `MCP concurrency limit reached (${this.config.maxConcurrentExecutions})`
      );
    }
    this.activeExecutions++;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.activeExecutions = Math.max(0, this.activeExecutions - 1);
      }
    };
  }

  public getActiveExecutionsCount(): number {
    return this.activeExecutions;
  }

  public registerShutdownHandler(handler: () => Promise<void>): void {
    this.shutdownHandlers.push(handler);
  }

  public async shutdown(): Promise<void> {
    for (const handler of this.shutdownHandlers) {
      try {
        await handler();
      } catch {
        // Best-effort teardown across all registered handlers
      }
    }
    for (const serverId of this.states.keys()) {
      this.states.set(serverId, 'disconnected');
    }
  }
}
