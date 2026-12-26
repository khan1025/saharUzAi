# SAHAR AI 2.0 — Phase 4: Universal MCP Integration Engine Architecture

> **Scope:** Strictly inside `/sahar-ai-2/`. Zero changes to SAHAR.UZ production systems, Phase 3 migrations (`0000`–`0003`), or Phase 3 security controls.  
> **Phase 3 Boundary:** Phase 3 Live Staging Acceptance remains **BLOCKED** pending live infrastructure provisioning. Phase 4 code development does **not** represent Phase 3 Live Acceptance.  
> **Default Safety Posture:** External MCP execution is **disabled by default** (`MCP_EXTERNAL_EXECUTION_ENABLED=false`). `stdio` execution is **disabled by default** (`MCP_ALLOW_STDIO=false`, empty allowlist). Zero real external MCP servers are connected or activated.

---

## 1. Selected Official MCP SDK & Protocol Version

- **Package:** `@modelcontextprotocol/sdk` **`1.32.3`** (official v1.x maintenance line, compatible with Zod `^3.25.76` used by `@sahar-ai/api`).
- **Protocol Revision:** **`2025-11-25`** (official MCP specification supported by SDK `1.32.x`).
- **Schema Validation:** `ajv` **`8.17.1`** + `ajv-formats` **`3.0.1`** for strict tool `inputSchema` / argument validation.
- **Supported Transports:**
  - **`streamable_http`** — Official MCP Streamable HTTP transport (`StreamableHTTPClientTransport`), routed through SAHAR AI 2.0's socket-level SSRF guard (`ssrfSafeFetch`) with DNS pinning, TLS hostname/SNI verification, redirect re-validation, and per-server `allowedHosts`.
  - **`stdio`** — Official MCP stdio transport (`StdioClientTransport`), disabled by default (`MCP_ALLOW_STDIO=false`), restricted to an explicit executable basename/path allowlist, `shell: false`, stripped environment, and blocked shell interpreters.
  - **`legacy_sse`** — Retained solely as an enum value for historical schema compatibility (`0000_phase1_init.sql`). Rejected by default as deprecated.

---

## 2. Module Topology (`services/api/src/services/mcp/`)

1. **`runtime.ts`** — MCP Core Runtime (lifecycle state machine, global kill switch, shutdown orchestration).
2. **`clientManager.ts`** — MCP Client Manager (connection pooling, reconnect backoff, circuit breaker, disconnect/recovery).
3. **`serverRegistry.ts`** — MCP Server Registry (tenant-scoped server CRUD, immutable `mcp_server_versions`, host/transport validation).
4. **`toolRegistry.ts`** — Tool Discovery & Registry (`tools/list`, JSON Schema validation, `schema_hash`, read/write/destructive classification defaulting to `deny` / `high`).
5. **`transports.ts`** — Transport Adapters (official SDK `StreamableHTTPClientTransport` + `ssrfSafeFetch`, guarded `StdioClientTransport`, mockable adapter interface for tests).
6. **`credentials.ts`** — Authentication & Credential References (AES-256-GCM envelope encryption via `secret_vault_entries` with `scope='mcp'`, zero plaintext returned or logged).
7. **`permissions.ts`** — Tool Permission & Approval Engine (RBAC, tenant/owner isolation, separate read vs write checks, single-use human-only approval bound to `args_sha256` + `schema_hash`).
8. **`executor.ts`** — Secure Tool Execution (kill switch, authz, schema validation, per-user/per-server/per-tool rate limits, AbortController timeouts, output size cap, secret redaction, prompt-injection fencing, fail-closed audit gate).
9. **`audit.ts`** — Execution Logs & Immutable Audit (append-only `mcp_execution_events` + `audit_logs` with recursive secret redaction and fail-closed `503` when audit persistence fails).
10. **`healthMonitor.ts`** — MCP Health Monitoring (ping latency, failure counts, circuit state, redacted error buffer).
11. **`contextBridge.ts`** — Provider & Conversation Context Integration (exposes authorized `Phase2ToolDefinition` descriptors, fences tool outputs in `<untrusted_mcp_tool_output>`, escapes tag injection).
12. **`apps/web/src/components/McpControlCenter.tsx`** — Admin MCP Management Console (server registry, add/edit/disable, connection config, discovery preview, permissions, approval queue, execution history, health & errors).

---

## 3. Secure Execution Data Flow

```text
Caller (Human User / Agent Context)
  │
  ▼
1. Auth + RBAC + Human-Operator Check (existing Phase 1 middleware)
  │
  ▼
2. Kill Switch Check (MCP_EXTERNAL_EXECUTION_ENABLED && server.externalExecutionApproved && server.isEnabled)
  │
  ▼
3. Tenant & Server Ownership Verification
  │
  ▼
4. Tool Registry Lookup (isEnabled, isSchemaValid, schemaHash)
  │
  ▼
5. Argument Schema Validation (AJV strict check, rejects prototype pollution / oversized payloads)
  │
  ▼
6. Permission & Approval Engine (separate read/write, explicit human approval bound to SHA-256(args) + schemaHash)
  │
  ▼
7. Rate Limiter (per-user, per-server, per-tool atomic check) + Concurrency Cap
  │
  ▼
8. Fail-Closed Pre-Execution Audit Write (aborts with 503 if audit DB fails!)
  │
  ▼
9. In-Memory Credential Resolution (vault scope='mcp') -> Transport Adapter (ssrfSafeFetch / guarded stdio)
  │
  ▼
10. Timeout (AbortController) + Byte Cap + Recursive Secret Redaction + Output Sanitization/Fencing
  │
  ▼
11. Fail-Closed Post-Execution Audit + Immutable mcp_execution_events + Usage/Health Update
  │
  ▼
Sanitized Output wrapped in <untrusted_mcp_tool_output> (NEVER raw credentials or unfenced instructions)
```

---

## 4. Database Schema (New Forward Migration `0004_phase4_mcp_engine.sql`)

Migrations `0000`–`0003` remain completely untouched. Migration `0004` extends `mcp_servers` and `mcp_tools` additively and adds:
- `mcp_server_versions`
- `mcp_tool_permissions`
- `mcp_approvals`
- `mcp_executions`
- `mcp_execution_events` (append-only DB trigger `trg_mcp_execution_events_no_mutation`)
- `mcp_credentials_references` (FK to `secret_vault_entries.ref_key`; zero plaintext)

---

## 5. Security Invariants

1. Zero unrestricted shell execution or arbitrary command execution from AI text.
2. Zero automatic approval of sensitive, write, or destructive operations.
3. AI/agent actors can never modify MCP server config, credentials, permissions, or approve requests.
4. Credentials never enter model context, tool outputs, HTTP responses, or logs.
5. Every network call uses socket-level DNS pinning (`ssrfSafeFetch`) with `rejectUnauthorized: true`.
6. Authorization or audit persistence failure always fails closed (`503` / `403`, never silent allow).
7. Cross-tenant reads/writes/executions are blocked at every repository and route boundary.
8. All external tool outputs are escaped, size-capped, redacted, and fenced as untrusted data.
