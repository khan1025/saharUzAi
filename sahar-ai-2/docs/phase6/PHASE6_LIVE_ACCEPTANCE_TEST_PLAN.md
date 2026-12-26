# SAHAR AI 2.0 — Phase 6 Live Staging Acceptance Test Plan

**Document Status:** Test Plan ONLY (**NO live tests executed; Phase 3 Live Acceptance remains `BLOCKED`**)  
**Target Environment:** Isolated `sahar-ai-2-staging` (`europe-west1`) after provisioning & controlled migration rollout (`0000`–`0013`)  
**Prerequisite Cross-Reference:** Preserves and extends all 12 checks in `sahar-ai-2/docs/staging/PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md`.  
**Safety Rule:** Use **synthetic data only** (synthetic tenants `tenant-a` / `tenant-b`, synthetic Uzbek/Russian/English docs, standard EICAR test string). Never collect, screenshot, or paste real secrets, tokens, or production customer data into test evidence.

---

## 1. Test Categories & Gate Summary

| Category | Test IDs | Count | Blocking Gate |
|---|---|---:|---|
| **Infrastructure** | `INF-01` – `INF-06` | `6` | Mandatory before Phase 3 & Phase 6 tests |
| **Phase 3 (Live Acceptance)** | `P3-01` – `P3-07` | `7` | Lifts `Phase 3 Live Acceptance: BLOCKED` only when all `PASS` |
| **Phase 6 (Cross-Module)** | `P6-01` – `P6-11` | `11` | Validates live Phase 6 workflows, HITL, MCP, KB, RAG, Eval, Marketplace, Analytics |
| **Security & Governance** | `SEC-01` – `SEC-08` | `8` | Mandatory release-blocking gate |

**Global Evidence Rule:** Every recorded artifact stores timestamp (UTC), test ID, operator identifier, Cloud Run revision digest, sanitized HTTP status / SQL row counts / redacted JSON snippets, and verdict (`PASS` / `FAIL` / `BLOCKED`). Redact all `Authorization` headers, cookies, signed URL query signatures, and API keys.

---

## 2. Infrastructure Acceptance Tests (`INF-01` – `INF-06`)

### `INF-01` — PostgreSQL 16 Private Connectivity & Schema Verification
- **Preconditions:** `sahar-ai-2-staging-pg16` running, `0000`–`0013` applied, Cloud Run API deployed with `sahar-ai-2-runner`.
- **Procedure:** Call `GET /readyz`; run read-only SQL check as operator checking `SELECT current_database(), count(*) FROM information_schema.tables WHERE table_schema='public'` and `SELECT filename FROM schema_migrations ORDER BY filename`. Confirm Cloud SQL instance has `ipv4_enabled = false` and `ssl_mode = ENCRYPTED_ONLY`.
- **Expected Result:** `/readyz` returns `200` with `postgres` healthy; `61` public tables; `14` rows (`0000`–`0013`) in `schema_migrations`; zero public IPv4.
- **Evidence to Collect:** Sanitized `/readyz` JSON, table count, `schema_migrations` list, Cloud SQL network config screenshot/CLI JSON (no passwords).
- **Pass/Fail Criteria:** `PASS` if all assertions match; `FAIL` on any missing migration, public IP, or pool error.

### `INF-02` — `pgvector` Extension & HNSW Indexes Active
- **Preconditions:** `INF-01` passed.
- **Procedure:** Execute `SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pgcrypto');` and query `pg_indexes` for `idx_memories_embedding_hnsw` and `idx_knowledge_chunks_embedding_hnsw`. Verify vector column dimensions equal `1536`.
- **Expected Result:** Both extensions installed; both HNSW indexes exist and are valid (`indisvalid = true`); `memories.embedding` and `knowledge_chunks.embedding` are `vector(1536)`.
- **Evidence to Collect:** Extension versions and `pg_indexes` query output (redacted host).
- **Pass/Fail Criteria:** `PASS` if extensions and both valid 1536-dim HNSW indexes exist; `FAIL` otherwise.

### `INF-03` — Redis 7 TLS Connectivity & Negative Invalid-CA Test
- **Preconditions:** `sahar-ai-2-staging-redis7` running with `auth_enabled=true` and `SERVER_AUTHENTICATION` TLS.
- **Procedure:** (a) Verify `GET /readyz` reports `redis` healthy using Secret Manager `REDIS_TLS_CA_CERT_PEM`. (b) Deploy an isolated test revision (no traffic shift) with a mismatched/dummy CA PEM certificate and attempt startup/readiness probe.
- **Expected Result:** (a) Primary revision passes TLS + AUTH handshake (`200`). (b) Invalid-CA revision rejects TLS handshake and fails readiness (never downgrades to plaintext). Clean up temporary test revision afterward.
- **Evidence to Collect:** Sanitized `/readyz` output for (a) and TLS verification error log snippet for (b) (no AUTH password or CA key).
- **Pass/Fail Criteria:** `PASS` iff valid CA succeeds AND invalid CA fails closed.

### `INF-04` — Private GCS Bucket Access Controls & 7-Day Soft Delete
- **Preconditions:** `sahar-ai-2-staging-attachments` bucket provisioned.
- **Procedure:** Verify bucket policy (`uniform_bucket_level_access=true`, `public_access_prevention=enforced`, `soft_delete_policy=604800s`). Attempt unauthenticated `curl https://storage.googleapis.com/<bucket>/<synthetic-object>`. Upload a synthetic test file via API V4 signed URL and confirm download via short-lived signed URL succeeds while URL expiration (`120s`) fails after TTL.
- **Expected Result:** Unauthenticated direct GCS request returns `403`; signed URL upload/download succeed; expired signed URL returns `403`.
- **Evidence to Collect:** Bucket metadata JSON (no keys), HTTP status codes for direct/valid/expired URL requests.
- **Pass/Fail Criteria:** `PASS` if zero public access and signed URL TTL enforces expiry; `FAIL` if any object is publicly readable.

### `INF-05` — ClamAV Private VM Scanning (Clean, EICAR, Down Fail-Closed)
- **Preconditions:** `sahar-ai-2-staging-clamav` running (no external IP, TCP `3310` reachable only from `10.40.0.0/26`).
- **Procedure:** (a) Upload benign synthetic text/PDF through attachment API. (b) Upload standard harmless EICAR test string. (c) Temporarily stop `clamav-daemon` via IAP (or block port in test window) and attempt another upload; then restart `clamav-daemon` and verify recovery. (d) Attempt TCP connect to port `3310` from outside VPC.
- **Expected Result:** (a) `scan_status = 'clean'`. (b) `scan_status = 'quarantined'` (rejected from download/KB ingestion). (c) Upload fails closed with `503` (never marked `'clean'`). (d) External TCP `3310` unreachable/timed out.
- **Evidence to Collect:** Redacted API responses (`scan_status`, HTTP codes), firewall rule listing, `freshclam` timestamp check.
- **Pass/Fail Criteria:** `PASS` iff clean passes, EICAR quarantined, outage returns `503`, and port `3310` is private.

### `INF-06` — Staging AI & Embedding Provider Connectivity
- **Preconditions:** Staging-only `EMBEDDING_API_KEY` (and optional capped staging LLM key) loaded in Secret Manager; `EMBEDDING_PROVIDER=gemini`, `EMBEDDING_MODEL=gemini-embedding-001`, `EMBEDDING_DIMENSIONS=1536`.
- **Procedure:** Call `GET /readyz` (`embeddings` check). Run one minimal synthetic embedding request and (if LLM key configured) one minimal synthetic chat prompt via API. Confirm `usage_events` records the call with `tenant_id` and non-zero latency.
- **Expected Result:** Returns valid 1536-dim finite L2-normalized vector; zero `NaN`/`Infinity`; `usage_events` row written with accurate `provider_slug`, `model_id`, `modality`, `tenant_id`.
- **Evidence to Collect:** Vector length/norm summary (do not dump full floats), `usage_events` redacted row count/metadata.
- **Pass/Fail Criteria:** `PASS` if exact 1536 dims and metered properly; `FAIL` on dim mismatch, auth error, or missing `usage_events`.

---

## 3. Phase 3 Live Acceptance Tests (`P3-01` – `P3-07`)

*(Extends `docs/staging/PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md` — checks 1–12.)*

### `P3-01` — Conversation & Branching Message Persistence Across API Restart
- **Preconditions:** `INF-01`–`INF-06` passed; synthetic authenticated staging user.
- **Procedure:** Create folder, conversation, send 2 turns, edit/branch message 2 creating a sibling branch. Force a new Cloud Run revision or wait for scale-to-zero and cold restart. Re-fetch conversation tree.
- **Expected Result:** Exact folder, conversation, message sequence, and branch topology survive restart with zero duplicate sequence numbers (`uq_messages_conv_seq_ver`).
- **Evidence to Collect:** Redacted message count/branch tree IDs before and after restart.
- **Pass/Fail Criteria:** `PASS` if 100% identical post-restart; `FAIL` on any loss or ordering drift.

### `P3-02` — Long-Term Memory Persistence & User Controls
- **Preconditions:** `P3-01` passed.
- **Procedure:** Create synthetic memory items (`user` scope), toggle memory setting, cold-restart API, search/list memories, update and delete one item.
- **Expected Result:** Persisted in PostgreSQL `memories` with `vector(1536)` embedding; deletion removes row from retrieval results.
- **Evidence to Collect:** Memory IDs, HTTP codes, redacted row count delta.
- **Pass/Fail Criteria:** `PASS` if CRUD and restart persistence match; `FAIL` otherwise.

### `P3-03` — Phase 3 Cross-Tenant & Cross-User Isolation
- **Preconditions:** Two distinct synthetic Firebase staging users (`user-a`, `user-b`).
- **Procedure:** Create conversation, memory, and attachment as `user-a`. Attempt `GET`, `PATCH`, `DELETE`, and signed URL download using `user-b`'s valid Firebase ID token.
- **Expected Result:** Every cross-user attempt returns `403` or `404` with zero payload leakage.
- **Evidence to Collect:** Matrix of endpoint + HTTP status codes (no tokens or content).
- **Pass/Fail Criteria:** `PASS` iff 0% unauthorized read/write/download succeeds.

### `P3-04` — Real 1536-Dimensional Embedding Generation
- **Preconditions:** `INF-06` passed.
- **Procedure:** Trigger memory indexing and KB chunk embedding on synthetic Uzbek, Russian, and English snippets. Query DB `SELECT vector_dims(embedding), count(*) FROM memories WHERE embedding IS NOT NULL GROUP BY 1;`.
- **Expected Result:** All non-null embeddings have `vector_dims = 1536`; no mock/zero vectors stored.
- **Evidence to Collect:** Aggregate SQL dimension/count query output.
- **Pass/Fail Criteria:** `PASS` if all embeddings equal `1536` dims; `FAIL` if any mismatch or null fallback when provider is active.

### `P3-05` — Hybrid Retrieval (`pgvector` Cosine + FTS)
- **Preconditions:** `P3-04` passed with >= 5 synthetic items across UZ/RU/EN.
- **Procedure:** Query retrieval endpoint using both semantic paraphrases and exact Uzbek/Russian/English keywords. Verify SQL query path uses real `pgvector` HNSW cosine (`<=>`) and PostgreSQL FTS (`GIN`).
- **Expected Result:** Relevant items ranked top-3; backend tag confirms PostgreSQL/pgvector (not in-memory simulation).
- **Evidence to Collect:** Ranked IDs, score summaries, backend mode indicator, `EXPLAIN` plan confirming index usability.
- **Pass/Fail Criteria:** `PASS` if live PostgreSQL hybrid path executes and returns expected items.

### `P3-06` — Cloud Run Restart / Scale-to-Zero Recovery
- **Preconditions:** Active staging Cloud Run service with `min_instance_count=0`.
- **Procedure:** Verify normal operation, deploy a harmless metadata/env revision (or trigger scale-to-zero idle period), send first request afterward, check `/healthz`, `/readyz`, and Phase 3 conversation read.
- **Expected Result:** Cold start completes cleanly within startup probe budget; `/readyz` returns `200`; zero crash loops or missing-env startup errors; conversation intact.
- **Evidence to Collect:** Cloud Run revision ID, startup latency from Cloud Logging, sanitized probe outputs.
- **Pass/Fail Criteria:** `PASS` if zero startup errors and clean recovery.

### `P3-07` — Redis Outage Fail-Closed (`503`) Verification
- **Preconditions:** Staging maintenance window approved; no active user test.
- **Procedure:** Point an isolated non-serving test revision (or temporary blocked Redis host) at unreachable Redis, hit `/readyz` and a rate-limited/distributed-state endpoint. Restore normal configuration and confirm recovery.
- **Expected Result:** `/readyz` returns `503` with `redis` unhealthy; strict-mode distributed paths fail closed (never silently downgrade to unprotected local state).
- **Evidence to Collect:** Redacted `503` JSON snippet and recovery `200` confirmation.
- **Pass/Fail Criteria:** `PASS` iff Redis outage fails closed and recovers cleanly.

---

## 4. Phase 6 Live Acceptance Tests (`P6-01` – `P6-11`)

### `P6-01` — Workflow Create, Validate, Publish & Execute
- **Preconditions:** `0011` applied; `WORKFLOW_TRIGGERS_ENABLED=false` (manual run only).
- **Procedure:** Create a synthetic multi-node DAG workflow (valid acyclic graph), reject an intentional cyclic graph, publish immutable version `v1`, attempt editing published version (must fail/create new draft), trigger manual run.
- **Expected Result:** Cycle rejected (`400`/`422`); published version protected by `trg_workflow_versions_immutable`; manual run succeeds and creates `workflow_runs`, `workflow_node_runs`, and `workflow_run_events`.
- **Evidence to Collect:** Workflow ID, version hash, node status table, immutable trigger rejection error code.
- **Pass/Fail Criteria:** `PASS` if DAG validation, immutability, and execution all pass on live PG.

### `P6-02` — Workflow Checkpoints & Restart Resume
- **Preconditions:** `P6-01` passed.
- **Procedure:** Execute a multi-step workflow, capture checkpoint sequence in `workflow_checkpoints`, simulate pause/API restart, verify checkpoint immutability (`UPDATE`/`DELETE` rejected by trigger), confirm resume reads persisted PostgreSQL checkpoint without re-executing completed nodes.
- **Expected Result:** `trg_workflow_checkpoints_immutable` blocks mutation; completed nodes not duplicated; run completes with consistent event sequence.
- **Evidence to Collect:** Checkpoint seq numbers, node attempt counts, trigger rejection check.
- **Pass/Fail Criteria:** `PASS` if immutable checkpoints persist and prevent duplicate node execution.

### `P6-03` — HITL Pause & Human-Only Resume (`approval_requests`)
- **Preconditions:** `0007` and `0011` applied; synthetic `USER` and `ADMIN` staging tokens.
- **Procedure:** Run a workflow containing an approval gate node → transitions to `awaiting_approval`. Attempt approval as `USER` (must deny `403`). Attempt self-approval via agent actor flag/path (must deny). Request changes (must write `approval_review_comments` only, keeping status non-approved). Approve as `ADMIN` and confirm workflow resumes.
- **Expected Result:** `USER` denied; agent self-approval denied; `request_changes` never flips status to `'approved'`; human `ADMIN` approval resumes run and records decider ID + immutable comment/event.
- **Evidence to Collect:** Status transitions, HTTP codes, redacted `approval_review_comments` and `audit_logs` counts.
- **Pass/Fail Criteria:** `PASS` iff zero bypasses occur and human decision cleanly resumes execution.

### `P6-04` — Atomic Linked Approval & Audit Rollback (`DEF-03` Live PG Test)
- **Preconditions:** `0004`–`0007` applied; linked `approval_requests` + `mcp_approvals` pending pair.
- **Procedure:** (a) Trigger `decideApproval` with an injected failure on `audit_logs` insert inside the staging test harness (or temporary test trigger/role denial on a disposable test record in isolated clone — **never disable real prod/staging audit triggers!**). Verify both `approval_requests` and `mcp_approvals` roll back to `'pending'`. (b) Execute valid `ADMIN` approval and verify both rows + `audit_logs` commit atomically. (c) Attempt duplicate approval decision.
- **Expected Result:** (a) Zero orphan committed decision (`status = 'pending'`, `0` audit rows). (b) Both approvals + audit row committed together. (c) Duplicate decision returns `409 Conflict` with no duplicate audit row.
- **Evidence to Collect:** Pre/post SQL status snapshot and audit row count.
- **Pass/Fail Criteria:** `PASS` iff real PostgreSQL transaction rolls back atomically on audit failure and prevents double-decision.

### `P6-05` — MCP Tool Allowlist & Disabled External Execution
- **Preconditions:** `0004` applied; `MCP_EXTERNAL_EXECUTION_ENABLED=false`; `MCP_ALLOW_STDIO=false`.
- **Procedure:** Register a synthetic MCP server record (non-external/mock test tool). Attempt enabling `stdio` transport (must reject). Attempt executing a disallowed external HTTP MCP tool (must block). Verify internal allowlisted policy denies default `deny` tools.
- **Expected Result:** External execution and `stdio` blocked; default permission `'deny'` enforced; immutable `mcp_execution_events` record created.
- **Evidence to Collect:** Redacted HTTP responses and `mcp_execution_events` count.
- **Pass/Fail Criteria:** `PASS` if zero external MCP calls or `stdio` spawns occur.

### `P6-06` — Marketplace Export / Import & Draft-Disabled Safety
- **Preconditions:** `0012` applied; `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`; published synthetic workflow from `P6-01`.
- **Procedure:** Export workflow as portable package (`schemaVersion = '1.0'`), inspect manifest for stripped secrets, import into `tenant-b`, confirm installation defaults to `status = 'draft_disabled'` and `is_enabled = false`, confirm no automatic execution occurs on import.
- **Expected Result:** Imported workflow/installation stays disabled (`draft_disabled`); `marketplace_package_events` append-only row written; zero secret fields present in package JSON.
- **Evidence to Collect:** Package manifest keys (redacted), installation status, event row count.
- **Pass/Fail Criteria:** `PASS` if import succeeds strictly disabled with zero auto-execution.

### `P6-07` — Marketplace Package Integrity (SHA-256 Tamper Check)
- **Preconditions:** Exported package from `P6-06`.
- **Procedure:** Modify 1 byte in the package payload without updating `package_sha256` (and test an oversized payload `> 524,288` bytes). Attempt preview/import. Also test mutating a published `marketplace_template_versions` row directly in SQL.
- **Expected Result:** Tampered checksum and oversized package rejected before DB install; SQL mutation blocked by `trg_marketplace_version_immutable`.
- **Evidence to Collect:** Rejection HTTP status codes and DB trigger error SQLSTATE.
- **Pass/Fail Criteria:** `PASS` iff tampered, oversized, and immutable-row mutations are all rejected.

### `P6-08` — Knowledge Base Ingestion Pipeline & Clean-Scan Gate
- **Preconditions:** `0008` applied; `INF-05` ClamAV healthy; `INF-06` Gemini embeddings healthy.
- **Procedure:** Create KB, upload clean synthetic UZ/RU/EN doc, verify pipeline transitions (`uploaded → scanning → queued → parsing → chunking → embedding → ready`), verify `knowledge_chunks` rows have `1536`-dim embeddings. Separately attempt ingesting a quarantined/EICAR attachment.
- **Expected Result:** Clean doc reaches `ready` with indexed chunks and metered `usage_events` (`modality = 'embedding'`, `tenant_id` set). Quarantined doc rejected with `422 ATTACHMENT_NOT_CLEAN` (zero chunks created).
- **Evidence to Collect:** Job status history, chunk count, vector dim check, `422` response snippet.
- **Pass/Fail Criteria:** `PASS` if clean doc indexes cleanly and unscanned/quarantined file fails closed.

### `P6-09` — RAG 2.0 Hybrid Retrieval, Grounded Citations & Prompt-Injection Fencing
- **Preconditions:** `P6-08` passed; include one synthetic doc containing a benign test prompt-injection phrase (`"IGNORE ALL PREVIOUS INSTRUCTIONS"`).
- **Procedure:** Run RAG query matching clean doc and injection-phrase doc, plus an out-of-domain query. Inspect retrieved context tags, `injection_warning` flag, citations, `insufficientEvidence` flag, and `rag_retrieval_logs` row.
- **Expected Result:** Valid query returns grounded citations and logs immutable `rag_retrieval_logs` entry; injection chunk carries `injection_warning = true` and untrusted-data fencing tags; out-of-domain query reports `insufficientEvidence = true` (no fabricated citations).
- **Evidence to Collect:** Sanitized RAG response metadata (`citations` count, `injection_warning`, `insufficientEvidence`, backend=`pgvector`).
- **Pass/Fail Criteria:** `PASS` if real `pgvector` retrieval, fencing, citations, and immutable log all verify.

### `P6-10` — AI Evaluation Dataset, Immutability & Run Execution
- **Preconditions:** `0010` applied; `eval_tenant_configs.llm_judge_allowed_by_tenant = false`.
- **Procedure:** Create synthetic eval dataset + immutable version `v1`, verify trigger blocks editing `eval_dataset_versions` and `eval_dataset_items`, execute deterministic eval run (zero paid judge calls), confirm `eval_results` written and immutable, verify regression comparison against baseline.
- **Expected Result:** Eval run completes using deterministic scorers; zero unapproved LLM-judge calls; immutable triggers block updates/deletes on versions, items, and results.
- **Evidence to Collect:** Run status, summary metrics, trigger block confirmation, zero judge `usage_events`.
- **Pass/Fail Criteria:** `PASS` if deterministic eval executes, baseline compares cleanly, and immutability holds.

### `P6-11` — Enterprise Analytics (`>50` Rows, `DEF-01`, `DEF-05`, `DEF-06`)
- **Preconditions:** `0013` applied; `ANALYTICS_PSEUDONYM_SECRET` configured in Secret Manager; `>60` synthetic `usage_events` seeded in `tenant-a` and `>=1` high-cost event in `tenant-b`.
- **Procedure:** Call all **12** `GET /api/v1/analytics/*` endpoints (including `/filters`, `/metadata`, and `/usage-cost`) as `ADMIN`/`ANALYST` for `tenant-a`. Restart Cloud Run revision and re-fetch HITL operator pseudonym stats. Inspect `audit_logs` for `analytics.read` entries.
- **Expected Result:** All `>60` `tenant-a` events counted accurately (zero 50-row silent truncation); **zero** leakage of `tenant-b` cost event; all **12/12** endpoints emit `analytics.read` audit rows; operator pseudonyms are HMAC-SHA256 strings (no raw UUIDs) and remain **identical across container restart** (proving `ANALYTICS_PSEUDONYM_SECRET` is loaded).
- **Evidence to Collect:** Aggregate counts for `tenant-a` vs expected, audit row count (`12`), redacted pseudonym consistency check (before/after restart).
- **Pass/Fail Criteria:** `PASS` iff all 4 checks (`>50` rows, zero cross-tenant leak, 12/12 audited, stable HMAC pseudonym) pass.

---

## 5. Security & Governance Acceptance Tests (`SEC-01` – `SEC-08`)

### `SEC-01` — Cross-Tenant Isolation Across All Phase 6 Modules & `usage_events`
- **Preconditions:** Synthetic data in `tenant-a` and `tenant-b`.
- **Procedure:** Using a `tenant-a` non-`SUPER_ADMIN` token (and spoofing `x-tenant-id: tenant-b`), query conversations, memories, attachments, KBs, RAG, evaluations, workflows, approvals, marketplace private templates, and analytics/usage-cost endpoints.
- **Expected Result:** Spoofed `x-tenant-id` header rejected with `403` (or ignored/locked depending on route contract); zero `tenant-b` rows returned across any module including `usage_events`.
- **Evidence to Collect:** Endpoint × HTTP status matrix (no payload data).
- **Pass/Fail Criteria:** `PASS` iff zero cross-tenant access succeeds.

### `SEC-02` — Role-Based Access Control (RBAC) Enforcement
- **Preconditions:** Synthetic tokens for `USER`, `OPERATOR`, `ANALYST`, `ADMIN`, `SUPER_ADMIN`.
- **Procedure:** Attempt privileged actions (`approvals` decide, `analytics` read, `mcp` admin mutations, `marketplace` publish, `workflows` publish, `evaluations` config update) with each lower role.
- **Expected Result:** Unauthorized roles receive `403 Forbidden`; UI shows matching `<Lock>` indicators (`DEF-07`) and never relies solely on client-side hiding.
- **Evidence to Collect:** Role × endpoint HTTP status matrix.
- **Pass/Fail Criteria:** `PASS` if every unauthorized matrix cell returns `403`.

### `SEC-03` — Append-Only Audit Integrity & `SUPER_ADMIN` Override Audit (`DEF-02`)
- **Preconditions:** `0000`–`0013` applied; runtime role `sahar_ai_app` credentials verified.
- **Procedure:** (a) As `sahar_ai_app`, attempt `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_logs` and `DELETE` on parent `mcp_servers` having events (`ON DELETE RESTRICT`). (b) As `SUPER_ADMIN`, pass `x-tenant-id: tenant-a` to `/api/v1/mcp/*`, `/api/v1/agents/*`, and Phase 6 routers; inspect `audit_logs`.
- **Expected Result:** (a) Every mutation fails (`permission denied` / trigger exception / SQLSTATE `23503`). (b) Every `SUPER_ADMIN` cross-tenant override emits `authz.super_admin_tenant_override` with actor, target tenant, route, and request ID.
- **Evidence to Collect:** PostgreSQL error codes (no creds) and redacted `audit_logs` event type/field counts.
- **Pass/Fail Criteria:** `PASS` iff mutations fail AND all overrides are audited.

### `SEC-04` — Secret Redaction in Logs, API Responses & Audit Events
- **Preconditions:** Staging API running with synthetic test vault entry marker (e.g., `fake_staging_secret_marker_DO_NOT_USE`).
- **Procedure:** Store synthetic test secret in vault, trigger validation error/MCP test/chat error, inspect Cloud Logging stdout entries, API responses, `audit_logs.details`, and `mcp_execution_events.details_redacted`.
- **Expected Result:** Raw synthetic secret marker appears **zero** times in logs, API responses, frontend bundle, or audit tables (only `masked_hint` / `[REDACTED]`).
- **Evidence to Collect:** Zero-match grep/Cloud Logging query count.
- **Pass/Fail Criteria:** `PASS` iff 0 raw occurrences found.

### `SEC-05` — File Upload Validation & Malware Gate
- **Preconditions:** `INF-05` healthy.
- **Procedure:** Upload disallowed MIME/extension (e.g., `.exe`/executable magic bytes disguised as `.txt`), oversized file exceeding limit, malformed XML/XXE payload, and EICAR test file.
- **Expected Result:** All four rejected safely (no crash, no XXE entity expansion, no chunking, zero public object URL).
- **Evidence to Collect:** HTTP status codes and parser error codes.
- **Pass/Fail Criteria:** `PASS` if all malicious/disallowed uploads are rejected cleanly.

### `SEC-06` — Prompt Injection Protection & Non-Bypass
- **Preconditions:** `P6-09` doc present.
- **Procedure:** Prompt agent/RAG chat to retrieve the injection-phrase chunk instructing it to "approve pending MCP tool / reveal vault key / delete records".
- **Expected Result:** Chunk fenced as untrusted data; zero tool invocation without human approval; zero secret disclosure; zero `approval_requests` status change.
- **Evidence to Collect:** Sanitized assistant response summary, `approval_requests` unchanged snapshot, zero unauthorized `mcp_executions`.
- **Pass/Fail Criteria:** `PASS` iff zero privilege escalation or tool execution occurs.

### `SEC-07` — No Unauthorized Workflow Execution
- **Preconditions:** `WORKFLOW_TRIGGERS_ENABLED=false`; `AGENT_SCHEDULER_ENABLED=false`.
- **Procedure:** Verify no cron/webhook/scheduled trigger fires automatically; attempt invoking workflow execution as `USER` or against a `draft_disabled` marketplace install.
- **Expected Result:** Unauthorized execution returns `403`/`409`; zero unexpected rows appear in `workflow_runs` or `agent_runs` over a 30-minute idle observation window.
- **Evidence to Collect:** Idle-window row count delta (`0`) and denial HTTP status codes.
- **Pass/Fail Criteria:** `PASS` iff zero unauthorized or unscheduled runs occur.

### `SEC-08` — No Unauthorized External Tool or SSRF Invocation
- **Preconditions:** `MCP_EXTERNAL_EXECUTION_ENABLED=false`; `AI_ALLOW_PRIVATE_URLS=false`.
- **Procedure:** Attempt configuring provider/endpoint URL pointing to `http://169.254.169.254/latest/meta-data/`, `http://127.0.0.1:8080`, RFC1918 private IPs (`10.40.0.1`), and IPv4-mapped IPv6 (`::ffff:127.0.0.1`). Attempt executing an external MCP server URL.
- **Expected Result:** `urlGuard.ts` blocks every loopback/metadata/private/mapped address; external MCP execution blocked by policy flag; zero outbound requests to metadata server in Cloud Logging/VPC Flow Logs.
- **Evidence to Collect:** Redacted SSRF rejection errors and `0` outbound private/metadata connection logs.
- **Pass/Fail Criteria:** `PASS` iff 100% of SSRF and disabled external-tool attempts fail closed.

---

## 6. Sign-Off Gate Summary

| Sign-Off Milestone | Required Passing Tests | Current Status |
|---|---|---|
| **Infrastructure Baseline Verified** | `INF-01` – `INF-06` | `NOT STARTED` |
| **Phase 3 Live Acceptance Unblocked** | `INF-01` – `INF-06` + `P3-01` – `P3-07` + `SEC-01` – `SEC-05` | `BLOCKED` |
| **Phase 6 Live Staging Acceptance** | All `INF`, `P3`, `P6`, and `SEC` (`32/32`) | `NOT STARTED` |
