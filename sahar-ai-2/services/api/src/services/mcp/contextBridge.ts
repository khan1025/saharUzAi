import type {
  McpServerPermissionSubject,
  McpToolContextDescriptor,
  Phase2ToolDefinition,
} from '@sahar-ai/contracts';
import type { McpCoreRuntime } from './runtime.js';
import type { McpServerRegistryService } from './serverRegistry.js';
import type { McpToolRegistryService } from './toolRegistry.js';

/**
 * Provider and Conversation Context Integration bridge.
 * Exposes ONLY authorized, valid-schema, enabled MCP tools as safe
 * `Phase2ToolDefinition` descriptors — never endpoint URLs, credentials,
 * vault references, or internal server topology.
 */
export class McpContextBridge {
  private readonly runtime: McpCoreRuntime;
  private readonly serverRegistry: McpServerRegistryService;
  private readonly toolRegistry: McpToolRegistryService;

  constructor(deps: {
    runtime: McpCoreRuntime;
    serverRegistry: McpServerRegistryService;
    toolRegistry: McpToolRegistryService;
  }) {
    this.runtime = deps.runtime;
    this.serverRegistry = deps.serverRegistry;
    this.toolRegistry = deps.toolRegistry;
  }

  public async getAuthorizedToolDescriptors(
    subject: McpServerPermissionSubject
  ): Promise<McpToolContextDescriptor[]> {
    if (!this.runtime.isExternalExecutionEnabled()) {
      return [];
    }

    const servers = await this.serverRegistry.listServers(subject.tenantId);
    const activeServers = servers.filter((s) => s.isEnabled && s.externalExecutionApproved);
    const descriptors: McpToolContextDescriptor[] = [];

    for (const server of activeServers) {
      const tools = await this.toolRegistry.listToolsForServer(server.id);
      for (const tool of tools) {
        if (!tool.isEnabled || !tool.isSchemaValid || tool.permissionMode === 'deny') {
          continue;
        }
        if (tool.permissionMode === 'super_admin_only' && (subject.role !== 'SUPER_ADMIN' || subject.isAgentActor)) {
          continue;
        }
        descriptors.push({
          serverSlug: server.slug,
          toolName: tool.toolName,
          qualifiedName: `mcp__${server.slug}__${tool.toolName}`,
          description: tool.description,
          inputSchema: tool.inputSchema,
          classification: tool.classification,
          requiresApproval:
            tool.requiresHumanApproval ||
            tool.permissionMode === 'require_approval' ||
            tool.classification !== 'read_only',
          riskLevel: tool.riskLevel,
        });
      }
    }

    return descriptors;
  }

  public toProviderToolDefinitions(
    descriptors: readonly McpToolContextDescriptor[]
  ): Phase2ToolDefinition[] {
    return descriptors.map((d) => ({
      name: d.qualifiedName,
      description: `${d.description}${
        d.requiresApproval ? ' [Requires explicit human approval before execution]' : ''
      }`,
      parameters: d.inputSchema,
      idempotent: d.classification === 'read_only',
    }));
  }

  public formatToolResultAsContextMessage(input: {
    serverSlug: string;
    toolName: string;
    fencedOutput: string;
  }): { role: 'assistant'; content: string } {
    return {
      role: 'assistant',
      content: input.fencedOutput,
    };
  }
}
