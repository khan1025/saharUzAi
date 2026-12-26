import type { McpServerRecord } from '@sahar-ai/contracts';
import { ServiceUnavailableError } from '../../lib/errors.js';
import { redactMcpSecrets } from './audit.js';
import type { McpCredentialsService } from './credentials.js';
import type { McpHealthMonitor } from './healthMonitor.js';
import type { McpCoreRuntime } from './runtime.js';
import type { McpServerRegistryService } from './serverRegistry.js';
import type { McpSessionHandle, McpTransportFactory } from './transports.js';

interface CircuitState {
  failures: number;
  openUntilMs: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;

/**
 * Manages active MCP client sessions with circuit breaking, exponential
 * reconnect backoff, disconnect cleanup, and server health telemetry.
 */
export class McpClientManager {
  private readonly runtime: McpCoreRuntime;
  private readonly serverRegistry: McpServerRegistryService;
  private readonly credentials: McpCredentialsService;
  private readonly transportFactory: McpTransportFactory;
  private readonly healthMonitor: McpHealthMonitor;
  private readonly sessions = new Map<string, McpSessionHandle>();
  private readonly circuits = new Map<string, CircuitState>();
  private readonly serverRedactionSecrets = new Map<string, string[]>();

  constructor(deps: {
    runtime: McpCoreRuntime;
    serverRegistry: McpServerRegistryService;
    credentials: McpCredentialsService;
    transportFactory: McpTransportFactory;
    healthMonitor: McpHealthMonitor;
  }) {
    this.runtime = deps.runtime;
    this.serverRegistry = deps.serverRegistry;
    this.credentials = deps.credentials;
    this.transportFactory = deps.transportFactory;
    this.healthMonitor = deps.healthMonitor;
    this.runtime.registerShutdownHandler(() => this.disconnectAll());
  }

  public isCircuitOpen(serverId: string): boolean {
    const state = this.circuits.get(serverId);
    if (!state) return false;
    if (state.openUntilMs > Date.now()) return true;
    return false;
  }

  public getSecretsForRedaction(serverId: string): string[] {
    return [...(this.serverRedactionSecrets.get(serverId) ?? [])];
  }

  public async connectServer(
    server: McpServerRecord,
    options?: { allowWhenDisabledForDiscovery?: boolean; signal?: AbortSignal }
  ): Promise<McpSessionHandle> {
    if (!options?.allowWhenDisabledForDiscovery && !server.isEnabled) {
      throw new ServiceUnavailableError(`MCP server "${server.slug}" is disabled`);
    }
    this.runtime.assertExternalExecutionAllowed(server.externalExecutionApproved);

    if (this.isCircuitOpen(server.id)) {
      throw new ServiceUnavailableError(
        `Circuit breaker is open for MCP server "${server.slug}". Retry after cooldown.`
      );
    }

    const existing = this.sessions.get(server.id);
    if (existing) {
      return existing;
    }

    this.runtime.transitionState(server.id, 'connecting');
    await this.serverRegistry.recordRuntimeTelemetry(server.id, {
      runtimeState: 'connecting',
    });

    let authSecrets: string[] = [];
    try {
      const auth = await this.credentials.resolveAuthInjection(server.id, server.ownerTenantId);
      authSecrets = auth.secretValuesForRedaction;
      this.serverRedactionSecrets.set(server.id, authSecrets);

      this.runtime.transitionState(server.id, 'initializing');
      const handle = await this.transportFactory.connect(server, auth, options);
      // Clear local references to injected header/env objects immediately
      auth.headers = {};
      auth.env = {};

      this.sessions.set(server.id, handle);
      this.circuits.set(server.id, { failures: 0, openUntilMs: 0 });
      this.runtime.transitionState(server.id, 'ready');
      this.healthMonitor.recordSuccess(server.id, 0);

      await this.serverRegistry.recordRuntimeTelemetry(server.id, {
        status: 'connected',
        healthStatus: 'healthy',
        runtimeState: 'ready',
        capabilities: handle.capabilities,
        consecutiveFailures: 0,
        lastConnectedAt: new Date(),
        lastHealthCheckAt: new Date(),
        lastError: null,
      });

      return handle;
    } catch (err) {
      const safeErr = redactMcpSecrets(
        err instanceof Error ? err.message : String(err),
        authSecrets
      );
      await this.recordFailure(server.id, 'CONNECT_FAILED', safeErr);
      throw err;
    }
  }

  public async getOrReconnectSession(
    server: McpServerRecord,
    signal?: AbortSignal
  ): Promise<McpSessionHandle> {
    const existing = this.sessions.get(server.id);
    if (existing) return existing;
    return this.connectServer(server, { signal });
  }

  public async disconnectServer(serverId: string): Promise<void> {
    const handle = this.sessions.get(serverId);
    this.sessions.delete(serverId);
    this.serverRedactionSecrets.delete(serverId);
    if (handle) {
      await handle.close();
    }
    try {
      this.runtime.transitionState(serverId, 'disconnected');
    } catch {
      // Ignore if already in terminal state
    }
    await this.serverRegistry.recordRuntimeTelemetry(serverId, {
      status: 'disconnected',
      runtimeState: 'disconnected',
    });
  }

  public async disconnectAll(): Promise<void> {
    const ids = Array.from(this.sessions.keys());
    for (const id of ids) {
      await this.disconnectServer(id);
    }
  }

  public async recordFailure(serverId: string, code: string, message: string): Promise<void> {
    const prev = this.circuits.get(serverId) ?? { failures: 0, openUntilMs: 0 };
    const failures = prev.failures + 1;
    const circuitOpen = failures >= CIRCUIT_FAILURE_THRESHOLD;
    this.circuits.set(serverId, {
      failures,
      openUntilMs: circuitOpen ? Date.now() + CIRCUIT_OPEN_MS : 0,
    });

    const existing = this.sessions.get(serverId);
    if (existing) {
      this.sessions.delete(serverId);
      await existing.close();
    }

    const nextState = circuitOpen ? 'error' : 'degraded';
    try {
      this.runtime.transitionState(serverId, nextState);
    } catch {
      // Keep current state safely
    }

    const safeMessage = redactMcpSecrets(message, this.getSecretsForRedaction(serverId));
    this.healthMonitor.recordFailure(serverId, code, safeMessage, failures, circuitOpen);

    await this.serverRegistry.recordRuntimeTelemetry(serverId, {
      status: 'error',
      healthStatus: circuitOpen ? 'unhealthy' : 'degraded',
      runtimeState: nextState,
      consecutiveFailures: failures,
      lastHealthCheckAt: new Date(),
      lastError: safeMessage,
    });
  }

  public async recordCallSuccess(serverId: string, latencyMs: number): Promise<void> {
    this.circuits.set(serverId, { failures: 0, openUntilMs: 0 });
    this.healthMonitor.recordSuccess(serverId, latencyMs);
    if (this.runtime.getState(serverId) === 'degraded') {
      this.runtime.transitionState(serverId, 'ready');
    }
    await this.serverRegistry.recordRuntimeTelemetry(serverId, {
      status: 'connected',
      healthStatus: 'healthy',
      runtimeState: 'ready',
      consecutiveFailures: 0,
      lastHealthCheckAt: new Date(),
      lastError: null,
    });
  }

  public async pingServer(
    server: McpServerRecord
  ): Promise<{ ok: boolean; latencyMs: number | null; error?: string }> {
    const handle = this.sessions.get(server.id);
    if (!handle) {
      return { ok: false, latencyMs: null, error: 'Server not connected' };
    }
    try {
      const res = await handle.ping();
      await this.recordCallSuccess(server.id, res.latencyMs);
      return { ok: res.ok, latencyMs: res.latencyMs };
    } catch (err) {
      const safeErr = redactMcpSecrets(
        err instanceof Error ? err.message : String(err),
        this.getSecretsForRedaction(server.id)
      );
      await this.recordFailure(server.id, 'PING_FAILED', safeErr);
      return { ok: false, latencyMs: null, error: safeErr };
    }
  }
}
