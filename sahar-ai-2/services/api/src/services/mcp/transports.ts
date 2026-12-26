import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  MCP_PROTOCOL_VERSION,
  MCP_SDK_VERSION,
  type McpServerCapabilities,
  type McpServerRecord,
  type McpToolAnnotations,
} from '@sahar-ai/contracts';
import { ForbiddenError, ValidationError } from '../../lib/errors.js';
import { ssrfSafeFetch, validateOutboundUrl, type DnsLookupFn } from '../../lib/urlGuard.js';
import type { ResolvedMcpAuth } from './credentials.js';

export interface DiscoveredMcpToolRaw {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: McpToolAnnotations;
}

export interface McpToolCallResult {
  content: unknown[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface McpSessionHandle {
  protocolVersion: string;
  capabilities: McpServerCapabilities;
  listTools(signal?: AbortSignal): Promise<DiscoveredMcpToolRaw[]>;
  callTool(
    toolName: string,
    args: Record<string, unknown>,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<McpToolCallResult>;
  ping(signal?: AbortSignal): Promise<{ ok: boolean; latencyMs: number }>;
  close(): Promise<void>;
}

export interface McpTransportFactory {
  connect(
    server: McpServerRecord,
    auth: ResolvedMcpAuth,
    options?: { signal?: AbortSignal }
  ): Promise<McpSessionHandle>;
}

const BLOCKED_STDIO_EXECUTABLES = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'cmd',
  'cmd.exe',
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
  'curl',
  'wget',
  'nc',
  'ncat',
  'netcat',
  'socat',
  'eval',
  'env',
  'sudo',
  'su',
]);

const DANGEROUS_STDIO_ARG_PATTERN = /[;&|`$<>()\n\r\0]/;

export interface McpTransportPolicyOptions {
  allowStdio: boolean;
  stdioAllowedCommands: readonly string[];
  globalAllowedHosts: readonly string[];
  isStrictEnv: boolean;
  lookupImpl?: DnsLookupFn;
  fetchImpl?: typeof fetch;
}

/**
 * Validates that a Streamable HTTP endpoint complies with SSRF protections,
 * HTTPS enforcement in staging/production, and explicit host allowlists.
 */
export function validateMcpEndpointUrl(
  rawUrl: string,
  allowedHosts: readonly string[],
  policy: Pick<McpTransportPolicyOptions, 'globalAllowedHosts' | 'isStrictEnv'>
): URL {
  const parsed = validateOutboundUrl(rawUrl, {
    allowPrivate: false,
    requireHttpsInProd: true,
    isProduction: policy.isStrictEnv,
  });

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const combinedAllowlist = new Set(
    [...policy.globalAllowedHosts, ...allowedHosts].map((h) => h.trim().toLowerCase()).filter(Boolean)
  );

  if (combinedAllowlist.size > 0 && !combinedAllowlist.has(hostname)) {
    throw new ForbiddenError(`MCP endpoint host "${hostname}" is not in the configured host allowlist`);
  }

  return parsed;
}

/**
 * Validates stdio transport parameters strictly:
 * - Disabled by default (`MCP_ALLOW_STDIO=false`).
 * - Blocks all shell interpreters and arbitrary command strings.
 * - Requires explicit command allowlist match.
 * - Rejects shell metacharacters in arguments.
 */
export function validateStdioCommand(
  command: string | null,
  args: readonly string[],
  policy: Pick<McpTransportPolicyOptions, 'allowStdio' | 'stdioAllowedCommands'>
): { executable: string; safeArgs: string[] } {
  if (!policy.allowStdio) {
    throw new ForbiddenError('MCP stdio transport is disabled by policy (MCP_ALLOW_STDIO=false)');
  }
  const trimmed = (command ?? '').trim();
  if (!trimmed || /\s/.test(trimmed) || DANGEROUS_STDIO_ARG_PATTERN.test(trimmed)) {
    throw new ValidationError('Invalid stdio command: must be a single executable path or name without whitespace or shell metacharacters');
  }
  const base = path.basename(trimmed).toLowerCase();
  if (BLOCKED_STDIO_EXECUTABLES.has(base)) {
    throw new ForbiddenError(`Executable "${base}" is prohibited for MCP stdio transport`);
  }
  const allowed = new Set(policy.stdioAllowedCommands.map((c) => c.trim()).filter(Boolean));
  if (allowed.size === 0 || (!allowed.has(trimmed) && !allowed.has(base))) {
    throw new ForbiddenError(`Executable "${trimmed}" is not present in MCP_STDIO_ALLOWED_COMMANDS`);
  }
  const safeArgs = args.map((arg) => {
    if (typeof arg !== 'string') {
      throw new ValidationError('All stdio arguments must be strings');
    }
    if (DANGEROUS_STDIO_ARG_PATTERN.test(arg) || arg.length > 512) {
      throw new ValidationError('stdio argument contains disallowed metacharacters or exceeds length limit');
    }
    return arg;
  });
  return { executable: trimmed, safeArgs };
}

function buildGuardedStdioEnv(injected: Record<string, string>): Record<string, string> {
  const safeEnv: Record<string, string> = {};
  if (process.env.PATH) safeEnv.PATH = process.env.PATH;
  if (process.env.LANG) safeEnv.LANG = process.env.LANG;
  if (process.env.LC_ALL) safeEnv.LC_ALL = process.env.LC_ALL;
  if (process.env.TMPDIR) safeEnv.TMPDIR = process.env.TMPDIR;
  for (const [k, v] of Object.entries(injected)) {
    safeEnv[k] = v;
  }
  return safeEnv;
}

/**
 * Creates an SSRF-guarded fetch wrapper pinned to the server's endpoint host allowlist
 * and socket-level DNS pinning (`ssrfSafeFetch`).
 */
export function createMcpGuardedFetch(
  serverAllowedHosts: readonly string[],
  policy: McpTransportPolicyOptions,
  authHeaders: Record<string, string>
): typeof fetch {
  return async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    validateMcpEndpointUrl(urlStr, serverAllowedHosts, policy);

    const headers = new Headers(init?.headers);
    for (const [k, v] of Object.entries(authHeaders)) {
      if (!headers.has(k)) {
        headers.set(k, v);
      }
    }
    if (!headers.has('MCP-Protocol-Version')) {
      headers.set('MCP-Protocol-Version', MCP_PROTOCOL_VERSION);
    }

    return ssrfSafeFetch(
      urlStr,
      {
        ...init,
        headers,
      },
      {
        allowPrivate: false,
        requireHttpsInProd: true,
        isProduction: policy.isStrictEnv,
        lookupImpl: policy.lookupImpl,
        fetchImpl: policy.fetchImpl,
        maxRedirects: 2,
      }
    );
  };
}

/**
 * Official `@modelcontextprotocol/sdk` transport factory supporting:
 * - Streamable HTTP (SSRF-guarded with socket-level DNS pinning & TLS verification)
 * - Stdio (disabled by default; strict allowlist + stripped env + no shell)
 * Rejects deprecated `legacy_sse` by default.
 */
export class SdkMcpTransportFactory implements McpTransportFactory {
  private readonly policy: McpTransportPolicyOptions;

  constructor(policy: McpTransportPolicyOptions) {
    this.policy = policy;
  }

  public async connect(
    server: McpServerRecord,
    auth: ResolvedMcpAuth,
    options?: { signal?: AbortSignal }
  ): Promise<McpSessionHandle> {
    if (server.transport === 'legacy_sse') {
      throw new ForbiddenError(
        'Transport "legacy_sse" is deprecated and disabled. Use "streamable_http" per MCP specification 2025-11-25.'
      );
    }

    const client = new Client(
      {
        name: 'sahar-ai-2-mcp-client',
        version: MCP_SDK_VERSION,
      },
      {
        capabilities: {},
      }
    );

    let transport: StreamableHTTPClientTransport | StdioClientTransport;

    if (server.transport === 'streamable_http') {
      if (!server.endpointUrl) {
        throw new ValidationError('Streamable HTTP MCP server requires an endpointUrl');
      }
      const validatedUrl = validateMcpEndpointUrl(
        server.endpointUrl,
        server.allowedHosts,
        this.policy
      );
      const guardedFetch = createMcpGuardedFetch(server.allowedHosts, this.policy, auth.headers);
      transport = new StreamableHTTPClientTransport(validatedUrl, {
        fetch: guardedFetch,
      });
    } else if (server.transport === 'stdio') {
      const { executable, safeArgs } = validateStdioCommand(
        server.stdioCommand,
        server.stdioArgs,
        this.policy
      );
      transport = new StdioClientTransport({
        command: executable,
        args: safeArgs,
        env: buildGuardedStdioEnv(auth.env),
        stderr: 'pipe',
      });
    } else {
      throw new ValidationError(`Unsupported MCP transport: "${String(server.transport)}"`);
    }

    await client.connect(transport, options?.signal ? { signal: options.signal } : undefined);

    const serverCaps = client.getServerCapabilities() ?? {};
    const capabilities: McpServerCapabilities = {
      tools: Boolean(serverCaps.tools),
      resources: Boolean(serverCaps.resources),
      prompts: Boolean(serverCaps.prompts),
      logging: Boolean(serverCaps.logging),
    };

    return {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities,
      async listTools(signal) {
        const res = await client.listTools(undefined, signal ? { signal } : undefined);
        return (res.tools ?? []).map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: (t.inputSchema ?? { type: 'object' }) as Record<string, unknown>,
          outputSchema: t.outputSchema as Record<string, unknown> | undefined,
          annotations: t.annotations as McpToolAnnotations | undefined,
        }));
      },
      async callTool(toolName, args, callOpts) {
        const res = await client.callTool(
          { name: toolName, arguments: args },
          undefined,
          {
            ...(callOpts?.signal ? { signal: callOpts.signal } : {}),
            ...(callOpts?.timeoutMs ? { timeout: callOpts.timeoutMs } : {}),
          }
        );
        return {
          content: Array.isArray(res.content) ? res.content : [],
          structuredContent:
            res.structuredContent && typeof res.structuredContent === 'object'
              ? (res.structuredContent as Record<string, unknown>)
              : undefined,
          isError: Boolean(res.isError),
        };
      },
      async ping(signal) {
        const start = Date.now();
        await client.ping(signal ? { signal } : undefined);
        return { ok: true, latencyMs: Date.now() - start };
      },
      async close() {
        try {
          await client.close();
        } catch {
          // Ignore close errors during teardown
        }
      },
    };
  }
}
