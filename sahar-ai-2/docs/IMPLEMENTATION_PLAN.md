# SAHAR AI 2.0 — Phased Implementation Plan (Phase 0 → Phase 10)

Every phase ends with: typecheck, build check, automated tests, security scan, and documented verification before starting the next phase.

| Phase | Scope | Key Deliverables | Exit Gate |
|---|---|---|---|
| **Phase 0** *(Current)* | Architecture & Isolation Audit | Isolated `/sahar-ai-2/` monorepo, PostgreSQL+`pgvector` SQL schema, Docker Compose, Cloud Run template, domain contracts, SAHAR.UZ gap analysis, isolation audit | Zero SAHAR.UZ files changed; contracts & docs complete |
| **Phase 1** | Core Backend, Frontend & Auth | Express + TS API, Drizzle ORM (`pgvector`), Redis client, Firebase Auth server verification + RBAC, React + Vite + Tailwind app shell, login screen, protected API smoke suite | `typecheck`, `build`, auth 401/403 tests pass |
| **Phase 2** | AI Provider Adapters & Model Router | Independent adapters (Gemini `@google/genai`, Claude, OpenAI, DeepSeek, Groq, OpenRouter, custom OpenAI-compatible, custom HTTP), AES-256-GCM Secret Vault, Model Router with fallback & health checks, Admin Provider UI | Mocked + live adapter contract tests, zero secret leaks |
| **Phase 3** | Chat & Long-Term Memory | ChatGPT/Claude-style streaming chat over SSE, Markdown + code highlighting, attachments/images, stop/regenerate, conversation export, `pgvector` long-term memory CRUD & retrieval | End-to-end SSE streaming + memory persistence tests |
| **Phase 4** | Universal MCP Client | Official MCP SDK integration (`streamable_http`, guarded `stdio`, `legacy_sse`), discovery of tools/resources/prompts, default-deny per-tool policy UI, connection tests, execution logs | Policy deny-by-default & log audit tests |
| **Phase 5** | Skills Manager & Sandbox | Manual editor, ZIP upload (zip-slip safe), GitHub commit-pinned import, `SKILL.md` parser, versioning, dependency check, test runner, rollback, restricted worker sandbox | Sandbox escape/timeout/network-deny tests |
| **Phase 6** | Agents & Approval Engine | 11 specialized agents (incl. SAHAR MASTER), planner/delegator/verifier loop, SSE progress, cancellation, human-only Approval Center UI & policy rules | AI self-approval blocked at API + DB constraint |
| **Phase 7** | Voice (Gemini Live & ElevenLabs) | Gemini Live (`gemini-4-live`) + ElevenLabs gateway, UZ/RU/EN configs, voice/model selection, ephemeral session tokens / WS proxy, voice mode UI | Auth-gated session minting + credential boundary test |
| **Phase 8** | SAHAR.UZ Integration Adapter | Strictly isolated read-only HTTP adapter for verified endpoints, Redis caching, rate limits, PII masking, approval-gated write stub (`SAHAR_UZ_ENABLE_WRITES=false`) | Contract tests against staging; zero direct DB access |
| **Phase 9** | Research & Document Intelligence | Grounded web research with citations + outbound URL guard, PDF/DOCX/XLSX/CSV/image ingestion, `pgvector` RAG indexing, citation drawer | Retrieval accuracy + SSRF/upload validation tests |
| **Phase 10** | Monitoring, Security & Deployment | Usage/cost dashboard, Automation Studio, Security & Audit Center, dependency audit, Cloud Run readiness dry-run, load & failover tests | Full suite green; deployment awaiting explicit approval |
