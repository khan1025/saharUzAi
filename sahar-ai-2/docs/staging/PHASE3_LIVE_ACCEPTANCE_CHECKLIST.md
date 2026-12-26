# SAHAR AI 2.0 — Phase 3 Live Staging Acceptance Checklist (12 Checks)

> **Current Status:** `BLOCKED — NOT EXECUTED` (awaiting future approved provisioning of `sahar-ai-2-staging`).
> **Pass Rule:** ALL 12 checks must record `PASS` with non-secret evidence before Phase 4 or MCP work may begin.
> **Strict Rule:** Never substitute mocks, in-memory storage, signature-only scanner, or `rejectUnauthorized: false` TLS to pass any check.

---

| # | Check | Verification Procedure & Exact PASS Criteria | Status | Evidence / Date |
| - | ----- | -------------------------------------------- | ------ | --------------- |
| 1 | **Cloud SQL PostgreSQL 16 + `pgvector`** | Query `SELECT version()` (`16.x`), `pg_extension` (`vector`), and run `migrations 0000 -> 0001 -> 0002 -> 0003`. Verify all tables, FKs, `memories_category_check`, `memories_retention_check`, `memories_confidence_range_check`, `memories_importance_range_check`, `uq_messages_conv_seq_ver`, `uq_messages_root_ver`, `trg_audit_logs_no_update_delete` (confirm `UPDATE`/`DELETE` on `audit_logs` fails and `sahar_ai_app` has `UPDATE`/`DELETE`/`TRUNCATE` revoked), GIN indexes, and `idx_memories_embedding_hnsw` (`vector(1536)`). Confirm `ipv4_enabled=false`. | `PENDING` | |
| 2 | **Memorystore Redis 7 + Strict TLS CA** | Verify `/readyz` returns `redis.ok=true`, `redis.tls=true`, `"Connected (TLS CA verified)"`. Negative test: mount a mismatched dummy CA PEM in a scratch revision and confirm connection is **rejected** (strict `rejectUnauthorized: true`). | `PENDING` | |
| 3 | **Dedicated Firebase Staging Auth & Revocation** | Verify unauthenticated requests to `/api/v1/conversations` return `401`. Verify valid `USER_A` token succeeds. Revoke `USER_A` refresh tokens (`revokeRefreshTokens`) and verify token is rejected (`checkRevoked: true`, `roles/firebaseauth.viewer`). | `PENDING` | |
| 4 | **RBAC & `SUPER_ADMIN` Isolation** | Confirm `USER_A` calling admin/provider global config endpoints returns `403`. Confirm `SUPER_ADMIN` succeeds. Confirm zero hardcoded admin UIDs/emails exist in code. | `PENDING` | |
| 5 | **Persistent Conversations & Ownership (`USER_A` vs `USER_B`)** | Create, rename, pin, folder, search, export, archive, restore, and delete a conversation as `USER_A`. Restart/re-scale Cloud Run revision and verify persistence in PostgreSQL. Confirm `USER_B` receives `403`/`404` on every read/write/delete of `USER_A`'s conversation. | `PENDING` | |
| 6 | **Message Engine (Branching, Edit, Versions, Stream)** | Send user message, stream assistant reply, edit message, regenerate, branch conversation, and inspect version history. Confirm all versions persist in PostgreSQL after revision restart. | `PENDING` | |
| 7 | **Private GCS Attachment Storage** | Upload a valid PDF/PNG as `USER_A`. Confirm object exists under `private/<ownerId>/<id>` in `sahar-ai-2-staging-attachments`. Confirm direct unauthenticated `https://storage.googleapis.com/...` URL returns `403` (PAP `enforced`, uniform bucket-level access). Verify 7-day `softDeletePolicy` is active. | `PENDING` | |
| 8 | **ClamAV `clamd` TCP Fail-Closed Scanning** | Upload a harmless PDF -> returns `200`/`201` (`scanStatus: "clean"`). Upload standard harmless EICAR test string -> **rejected** (`400`). Temporarily stop ClamAV VM -> upload attempt **fails closed with `503`** (never stored or marked clean). Restart VM and confirm recovery. | `PENDING` | |
| 9 | **Gemini Embedding Provider (`gemini-embedding-001`, 1536d)** | Create a memory entry and trigger embedding generation. Confirm stored PostgreSQL `memories.embedding` has `vector_dims(embedding) = 1536` and non-zero L2 norm (`~1.0`). Confirm semantic similarity search returns ranked relevant memories. | `PENDING` | |
| 10 | **Cross-User Memory & Attachment Isolation** | Confirm `USER_B` cannot read, search, edit, download, or delete `USER_A`'s memories or attachments (`403`/`404`). Confirm `memories` prompt injection fencing wraps recalled memories in `<untrusted_memory_data>`. | `PENDING` | |
| 11 | **Health, Readiness & Safety Guardrails** | Run `live-health-check.sh --execute --base-url <URL>`. Confirm `/healthz` returns `200` (`phase: 3`, `isolatedFromSaharUz: true`). Confirm `/readyz` returns `200` with all 6 checks (`postgres`, `redis`, `firebaseAuth`, `gcsStorage`, `malwareScanner`, `embeddings`). Confirm `SAHAR_UZ_ENABLE_WRITES=false` and `MCP_ALLOW_STDIO=false`. | `PENDING` | |
| 12 | **Budget Alert, Isolation & Idle Shutdown Drill** | Confirm `$150/mo` budget alert exists strictly on `sahar-ai-2-staging` with `25%/50%/80%/100%` actual & `100%` forecasted thresholds. Confirm zero traffic/connections to SAHAR.UZ systems. Execute the ON-DEMAND pause procedure and confirm Cloud SQL + ClamAV stop cleanly. | `PENDING` | |

---

## Sign-Off

- **Reviewed By:** ________________________
- **Date (UTC):** ________________________
- **Decision:** `[ ] PASS — Approve Phase 4` / `[ ] BLOCKED — Remediate findings`
- **Notes (NO secrets):** ________________________________________________________
