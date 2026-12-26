# Phase 0 — SAHAR AI 2.0 System Architecture

## 1. High-Level Topology
```text
[React + TypeScript SPA (apps/web)]
        |  HTTPS + Firebase ID Token (Authorization: Bearer)
        |  SSE Stream (chat, tool events, agent progress, approvals)
        |  Ephemeral Voice Session (Gemini Live / ElevenLabs)
        v
[Node.js + TypeScript API (services/api)]
   ├── Auth & RBAC Middleware (Firebase Admin verifyIdToken + PostgreSQL roles)
   ├── Secure Secret Vault (AES-256-GCM envelope encryption + masked UI views)
   ├── Model Router + Provider Adapters:
   │     ├── Gemini (@google/genai Interactions API)
   │     ├── Anthropic Claude
   │     ├── OpenAI
   │     ├── DeepSeek
   │     ├── Groq
   │     ├── OpenRouter
   │     ├── Custom OpenAI-Compatible API
   │     └── Custom HTTP Provider
   ├── Universal MCP Client (Official MCP SDK: Streamable HTTP, STDIO [guarded], Legacy SSE)
   ├── Skills Manager & Restricted Sandbox (ZIP/GitHub/Manual, SKILL.md, versioning, rollback)
   ├── Agent Orchestration Engine (11 specialized agents + planner/delegator/verifier)
   ├── Human-in-the-Loop Approval Engine (policy evaluator; AI can never self-approve)
   ├── Voice Gateway (Gemini Live API + ElevenLabs API, UZ/RU/EN, ephemeral tokens)
   ├── Long-Term Memory + Knowledge Base / RAG (PostgreSQL + pgvector)
   ├── Internet Research & Document Intelligence Pipelines
   ├── SAHAR.UZ Integration Adapter (verified HTTP APIs only, read-only default)
   ├── Usage & Cost Analytics Ledger
   ├── Automation Studio (schedule/webhook/event with approval gates)
   └── Security & Audit Center (immutable audit_logs)
        |                        |
        v                        v
[PostgreSQL 16 + pgvector]   [Redis 7]
```

## 2. All 18 Core Modules
1. **Universal AI Chat** — Streaming Markdown, code highlighting, attachments, vision/file understanding, citations, stop/regenerate, export, branchable history.
2. **AI Provider Manager** — Independent adapter interface (`chat`, `stream`, `tools`, `vision`, `embeddings`, `healthCheck`) for Gemini, Claude, OpenAI, DeepSeek, Groq, OpenRouter, custom OpenAI-compatible, and custom HTTP.
3. **Model Router** — Policy-based routing by capability, latency, cost ceiling, fallback chain, and explicit user override.
4. **Secure API Key Vault** — Envelope-encrypted AES-256-GCM entries stored in `secret_vault_entries`. Frontend receives only `{ configured, maskedKeyHint, updatedAt }`.
5. **Universal MCP Client** — Official `@modelcontextprotocol/sdk` client supporting `streamable_http`, guarded `stdio` (disabled by default via `MCP_ALLOW_STDIO=false` + binary allowlist), and `legacy_sse`. Discovers tools/resources/prompts; newly discovered tools default to `permission_mode = 'deny'`.
6. **Skills Manager** — Manual editor, ZIP upload (zip-slip & size guarded), GitHub import (HTTPS allowlisted commit-pinned), `SKILL.md` validator, immutable version table, dependency manifest check, test runner, one-click rollback. Runs code only in restricted isolated worker sandboxes (`network: deny`, `fs: readonly`, strict CPU/memory/timeout).
7. **Agent Orchestration Engine** — 11 agents (`sahar_master`, `research`, `business`, `sales`, `finance`, `inventory`, `marketing`, `coding`, `document`, `security`, `personal_assistant`) with DAG planning, task delegation, live progress over SSE, cooperative cancellation, verification step, and approval pauses.
8. **Approval and Permission Engine** — Policy matrix:
   - `low` / authorized `read_only_auto`: execute automatically + log to `audit_logs`.
   - `medium`: configurable per role/tool policy.
   - `high` / `critical` / business data mutations: pause run, create `approval_requests` row, require explicit human decision (`decided_by_user IS NOT NULL`).
9. **Gemini Live Voice** — Server-side credential handling via `@google/genai` Live API (`gemini-4-live`) and WebSocket bridge (or ephemeral tokens) for UZ/RU/EN speech-to-speech.
10. **ElevenLabs Voice** — Server-side credential proxy supporting configurable voices, languages, stability/similarity settings, and short-lived streaming audio sessions.
11. **Long-Term Memory** — Scoped (`user`, `agent`, `workspace`) vector memories in PostgreSQL `pgvector` with explicit edit/delete controls.
12. **Knowledge Base & RAG** — Chunked document ingestion, SHA-256 deduplication, `gemini-embedding-2` (or configured embedding model) vectors in `knowledge_chunks`, hybrid semantic + keyword retrieval with citations.
13. **Internet Research** — Grounded search (`google_search` / `url_context` / configured search provider) with strict URL scheme & outbound host validation (blocks loopback/private/metadata IP ranges) and source citations.
14. **Document Intelligence** — PDF, DOCX, XLSX, CSV, TXT, and image understanding with structured JSON extraction and provenance tracking.
15. **SAHAR.UZ Integration Adapter** — Isolated HTTP client using verified endpoints only; zero direct DB access; writes gated behind `SAHAR_UZ_ENABLE_WRITES=false` default + human approval.
16. **Usage & Cost Analytics** — Per-user, per-provider, per-model, and per-modality ledger (`usage_events`) tracking tokens, audio seconds, latency, and estimated USD cost.
17. **Automation Studio** — Manual, scheduled, webhook, and event-driven workflows with explicit approval gates and dry-run previews.
18. **Security & Audit Center** — Append-only `audit_logs`, RBAC policy viewer, active MCP/Skill risk overview, secret rotation timestamps, and exportable compliance reports.

## 3. Data Storage Architecture
- **Primary Relational + Vector Store:** PostgreSQL 16 with `pgvector` (`infra/db/init.sql`). Supports both TCP (`SQL_HOST=localhost`) in Docker Compose and Cloud SQL Unix domain sockets on Google Cloud Run.
- **No Firestore Substitution:** All transactional records (users, providers, vault, conversations, messages, MCP policies, skills, agent runs, approvals, usage, automations, audit logs) live in PostgreSQL.
- **Redis 7:** Rate limiting, SSE pub/sub fan-out across Cloud Run instances, short-lived locks, cancellation signals, and job queues.

## 4. Security Safeguards
- Firebase Auth ID tokens verified server-side on every protected endpoint; zero trust in client-supplied role/user IDs.
- API keys encrypted at rest and never returned to the browser.
- Parameterized SQL queries (Drizzle ORM in Phase 1).
- Strict outbound URL validation on custom HTTP providers, MCP HTTP endpoints, GitHub imports, and web research to block internal network access.
- Path confinement and SHA-256 verification on uploaded ZIP skills and documents.
- No shell interpolation (`shell: true`) anywhere in MCP STDIO or skill runners.
- Explicit human-only approval enforced at both service layer and PostgreSQL `CHECK` constraint.
