import type { McpEngineStatusDto, McpHealthSnapshot, McpServerRecord } from '@sahar-ai/contracts';
import { redactMcpSecrets } from './audit.js';
import type { McpCoreRuntime } from './runtime.js';

interface ServerHealthBuffer {
  lastPingLatencyMs: number | null;
  lastHealthCheckAt: string | null;
  consecutiveFailures: number;
  circuitBreakerOpen: boolean;
  recentErrors: Array<{ ts: string; code: string; message: string }>;
}

const MAX_RECENT_ERRORS = 10;

/**
 * Tracks per-server MCP health snapshots, latency, circuit-breaker status,
 * and bounded redacted error ring buffers.
 */
export class McpHealthMonitor {
  private readonly buffers = new Map<string, ServerHealthBuffer>();

  private getOrCreate(serverId: string): ServerHealthBuffer {
    let buf = this.buffers.get(serverId);
    if (!buf) {
      buf = {
        lastPingLatencyMs: null,
        lastHealthCheckAt: null,
        consecutiveFailures: 0,
        circuitBreakerOpen: false,
        recentErrors: [],
      };
      this.buffers.set(serverId, buf);
    }
    return buf;
  }

  public recordSuccess(serverId: string, latencyMs: number): void {
    const buf = this.getOrCreate(serverId);
    buf.lastPingLatencyMs = latencyMs;
    buf.lastHealthCheckAt = new Date().toISOString();
    buf.consecutiveFailures = 0;
    buf.circuitBreakerOpen = false;
  }

  public recordFailure(
    serverId: string,
    code: string,
    message: string,
    consecutiveFailures: number,
    circuitBreakerOpen: boolean
  ): void {
    const buf = this.getOrCreate(serverId);
    buf.lastHealthCheckAt = new Date().toISOString();
    buf.consecutiveFailures = consecutiveFailures;
    buf.circuitBreakerOpen = circuitBreakerOpen;
    buf.recentErrors.unshift({
      ts: new Date().toISOString(),
      code,
      message: redactMcpSecrets(message).slice(0, 300),
    });
    if (buf.recentErrors.length > MAX_RECENT_ERRORS) {
      buf.recentErrors.length = MAX_RECENT_ERRORS;
    }
  }

  public buildServerSnapshot(server: McpServerRecord, runtime: McpCoreRuntime): McpHealthSnapshot {
    const buf = this.buffers.get(server.id);
    return {
      serverId: server.id,
      serverSlug: server.slug,
      serverName: server.name,
      transport: server.transport,
      runtimeState: runtime.getState(server.id),
      healthStatus: server.healthStatus,
      isEnabled: server.isEnabled,
      externalExecutionApproved: server.externalExecutionApproved,
      consecutiveFailures: buf?.consecutiveFailures ?? server.consecutiveFailures,
      circuitBreakerOpen: buf?.circuitBreakerOpen ?? false,
      lastPingLatencyMs: buf?.lastPingLatencyMs ?? null,
      lastHealthCheckAt: buf?.lastHealthCheckAt ?? server.lastHealthCheckAt,
      lastConnectedAt: server.lastConnectedAt,
      recentErrors: buf ? [...buf.recentErrors] : [],
    };
  }

  public buildEngineStatus(input: {
    runtime: McpCoreRuntime;
    servers: McpServerRecord[];
    totalTools: number;
    pendingApprovals: number;
    storageMode: 'postgres' | 'memory_ephemeral';
  }): McpEngineStatusDto {
    const meta = input.runtime.getMetadata();
    const snapshots = input.servers.map((s) => this.buildServerSnapshot(s, input.runtime));
    return {
      ...meta,
      totalServers: input.servers.length,
      enabledServers: input.servers.filter((s) => s.isEnabled).length,
      healthyServers: snapshots.filter((s) => s.healthStatus === 'healthy').length,
      totalTools: input.totalTools,
      pendingApprovals: input.pendingApprovals,
      activeExecutions: input.runtime.getActiveExecutionsCount(),
      storageMode: input.storageMode,
      auditFailClosed: true,
      servers: snapshots,
    };
  }
}
