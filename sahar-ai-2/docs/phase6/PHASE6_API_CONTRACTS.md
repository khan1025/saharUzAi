# SAHAR AI 2.0 — Phase 6 API Contracts

**Document Status:** Architecture & Planning Only (No routes or code implemented)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Existing Mount Baseline (`services/api/src/app.ts`):** `/api/v1/auth`, `/admin`, `/providers`, `/conversations`, `/memories`, `/attachments`, `/chat`, `/mcp`, `/agents`

---

## 1. Common API Conventions

- **Base Prefix:** `/api/v1/`
- **Authentication:** `Authorization: Bearer <firebase-id-token>` required on **all** Phase 6 endpoints (no anonymous access).
- **Tenant Header:** Optional `x-tenant-id` honored **only** for `SUPER_ADMIN`; ignored or rejected (`403`) for all other roles attempting cross-tenant override.
- **Request Tracing:** Echoes/generates `x-request-id` on every response and stores in audit/event rows.
- **Idempotency:** Mutating trigger/run/install/import endpoints accept `Idempotency-Key` header (max 128 chars, alphanumeric/`-_:.`). Duplicate keys with identical canonical payload return original result (`200`/`201` with `X-Idempotent-Replay: true`); mismatched payload returns `409 IDEMPOTENCY_CONFLICT`.
- **Pagination:** Cursor-based (`?limit=25&cursor=...`, `limit` clamped `1..100`) returning `{ data: T[], page: { nextCursor: string | null, hasMore: boolean } }`.
- **Canonical Error Response** (matching existing `ApiErrorResponse`):
  ```json
  {
    "error": {
      "code": "STRING_ENUM_CODE",
      "message": "Human-readable redacted explanation",
      "details": {},
      "requestId": "req_..."
    }
  }
  ```
- **Common Error Codes:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `409 APPROVAL_REQUIRED`, `409 VERSION_IMMUTABLE`, `409 IDEMPOTENCY_CONFLICT`, `422 ATTACHMENT_NOT_CLEAN`, `422 GRAPH_VALIDATION_FAILED`, `422 TEMPLATE_SECURITY_REJECTED`, `429 RATE_LIMITED`, `429 BUDGET_EXCEEDED`, `503 FEATURE_DISABLED`, `503 SERVICE_UNAVAILABLE`.
- **Rate Limits:** Reuses Phase 1 `ipRateLimiter` + `userRateLimiter` plus module-specific buckets noted below.

### Proposed New RBAC Permission Keys (Additive in `packages/contracts/src/phase6.ts`)
Existing keys kept unchanged: `chat.use`, `admin.access`, `admin.users.manage`, `admin.audit.read`, `ai.config.manage`, `vault.manage`, `mcp.manage`, `skills.manage`, `approvals.decide`, `approvals.view`, `analytics.read`.  
Proposed additive keys:
- `workflows.read`, `workflows.write`, `workflows.publish`, `workflows.run`
- `knowledge.read`, `knowledge.write`, `knowledge.manage`
- `evaluations.read`, `evaluations.run`
- `marketplace.read`, `marketplace.install`, `marketplace.publish`

---

## 2. Module 6.1 — `/api/v1/workflows`

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `GET /workflows` | `workflows.read` (`SUPER_ADMIN`, `ADMIN`, `OPERATOR`, `ANALYST`) | `?status&search&limit&cursor` | `200` paged `WorkflowSummary[]` | Tenant-scoped. |
| `POST /workflows` | `workflows.write` (`SUPER_ADMIN`, `ADMIN`) | `{ slug, name, description?, definition, inputSchema?, triggerConfig? }` | `201` `{ workflow, draftVersion }` | Created disabled (`isEnabled: false`). `Idempotency-Key`. |
| `GET /workflows/:workflowId` | `workflows.read` | — | `200` `{ workflow, activeVersion, latestDraft }` | `404` across tenants. |
| `PATCH /workflows/:workflowId` | `workflows.write` | `{ name?, description?, isEnabled?, triggersEnabled? }` | `200` `{ workflow }` | Enabling `triggersEnabled` requires `WORKFLOW_TRIGGERS_ENABLED=true` (else `503 FEATURE_DISABLED`). |
| `POST /workflows/:workflowId/versions` | `workflows.write` | `{ definition, inputSchema?, triggerConfig? }` | `201` `{ version }` | Always creates new draft; published versions immutable (`409`). |
| `GET /workflows/:workflowId/versions` | `workflows.read` | `?limit&cursor` | `200` paged `WorkflowVersion[]` | Includes `definitionSha256`. |
| `POST /workflows/:workflowId/validate` | `workflows.write` | `{ versionId? \| definition? }` | `200` `{ valid: boolean, errors: NodeValidationError[], warnings: string[] }` | Checks DAG acyclicity, node allowlist, MCP/KB/agent refs, approval gates. |
| `POST /workflows/:workflowId/dry-run` | `workflows.run` | `{ versionId?, sampleInput }` | `200` `{ trace: DryRunStep[], estimatedCostUsd, warnings }` | **Zero side effects**; 20 req/min/user. |
| `POST /workflows/:workflowId/publish` | `workflows.publish` (`SUPER_ADMIN`, `ADMIN`) | `{ versionId }` | `200` `{ workflow, publishedVersion }` | Re-runs validator; `422` if invalid; audits `workflow.published`. |
| `POST /workflows/:workflowId/archive` | `workflows.publish` | `{ reason? }` | `200` `{ workflow }` | Soft-delete (`archived_at`), disables triggers. |
| `POST /workflows/:workflowId/runs` | `workflows.run` (`SUPER_ADMIN`, `ADMIN`, `OPERATOR`) | `{ versionId?, input, budgetUsdCap? }` | `202` `{ run }` | `Idempotency-Key` required; 30 req/min/user. |
| `GET /workflows/:workflowId/runs` | `workflows.read` | `?status&limit&cursor` | `200` paged `WorkflowRun[]` | Redacted outputs only. |
| `GET /workflows/runs/:runId` | `workflows.read` | — | `200` `{ run, nodeRuns, events }` | Includes linked approval/agent/MCP IDs. |
| `POST /workflows/runs/:runId/cancel` | `workflows.run` | `{ reason? }` | `200` `{ run }` | Cooperative cancel via `AbortController` + DB status. |
| `POST /workflows/runs/:runId/resume` | `workflows.run` | `{ approvalRequestId? }` | `200` `{ run }` | Fails closed (`409 APPROVAL_REQUIRED`) unless human-approved. |

---

## 3. Module 6.2 — `/api/v1/knowledge`

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `GET /knowledge/bases` | `knowledge.read` | `?visibility&limit&cursor` | `200` paged `KnowledgeBase[]` | Filtered by caller tenant + ACL. |
| `POST /knowledge/bases` | `knowledge.manage` (`SUPER_ADMIN`, `ADMIN`) | `{ slug, name, description?, visibility, allowedRoles?, chunkSizeTokens?, chunkOverlapTokens?, retentionDays? }` | `201` `{ knowledgeBase }` | Embedding locked to `gemini-embedding-001` / `1536`. |
| `GET /knowledge/bases/:kbId` | `knowledge.read` | — | `200` `{ knowledgeBase, stats }` | `403`/`404` if unauthorized. |
| `PATCH /knowledge/bases/:kbId` | `knowledge.manage` | `{ name?, description?, visibility?, allowedRoles?, retentionDays? }` | `200` `{ knowledgeBase }` | Audits ACL change. |
| `DELETE /knowledge/bases/:kbId` | `knowledge.manage` | `{ reason? }` | `200` `{ knowledgeBase }` | Soft-archive only (`archived_at`). |
| `GET /knowledge/bases/:kbId/documents` | `knowledge.read` | `?status&search&limit&cursor` | `200` paged `KnowledgeDocument[]` | — |
| `POST /knowledge/bases/:kbId/documents` | `knowledge.write` (`SUPER_ADMIN`, `ADMIN`, `OPERATOR`) | `{ title, attachmentId, visibility?, allowedRoles?, metadata? }` | `202` `{ document, version, job }` | Reuses Phase 3 `attachments`; **fails `422` if `scan_status !== 'clean'`**. 20 req/min/user. |
| `POST /knowledge/documents/:docId/versions` | `knowledge.write` | `{ attachmentId, metadata? }` | `202` `{ version, job }` | Deduplicates by `(kbId, sha256)`; keeps active version live until ready. |
| `GET /knowledge/documents/:docId` | `knowledge.read` | — | `200` `{ document, versions }` | — |
| `GET /knowledge/documents/:docId/chunks` | `knowledge.read` | `?versionId&injectionOnly&limit&cursor` | `200` paged `KnowledgeChunk[]` | Includes `headingPath`, `pageNumber`, `injectionWarning`. |
| `POST /knowledge/documents/:docId/reindex` | `knowledge.write` | `{ versionId? }` | `202` `{ job }` | Re-chunks/re-embeds; checks budget. |
| `DELETE /knowledge/documents/:docId` | `knowledge.write` | `{ reason? }` | `200` `{ document }` | Soft-archive (`archived_at`); excludes chunks from RAG immediately. |
| `GET /knowledge/jobs/:jobId` | `knowledge.read` | — | `200` `{ job }` | Ingestion status, attempts, redacted error. |

---

## 4. Module 6.3 — `/api/v1/rag`

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `POST /rag/search` | `chat.use` (ACL pre-filtered) | `{ query, kbIds?, topK=6, minScore?, filters?, requireSemantic=true, mode='hybrid' }` | `200` `{ chunks, citations, insufficientEvidence, degradedMode, timingMs, retrievalLogId }` | Max `topK <= 20`, query ≤ 2000 chars. `60 req/min/user`. Strict mode returns `503` if embedding unavailable & `requireSemantic=true`. |
| `POST /rag/context` | `chat.use` | `{ query, kbIds?, tokenBudget=2000, topK=6 }` | `200` `{ fencedContextText, citations, tokenEstimate, insufficientEvidence, retrievalLogId }` | Returns untrusted-fenced context ready for `ContextManager`. |
| `POST /rag/feedback` | `chat.use` | `{ retrievalLogId, rating: 1 \| -1, citedChunkIds? }` | `200` `{ recorded: true }` | Tenant & user verified against log row. |
| `GET /rag/logs` | `analytics.read` (`SUPER_ADMIN`, `ADMIN`, `ANALYST`) | `?insufficientOnly&degradedOnly&from&to&limit&cursor` | `200` paged `RagRetrievalLog[]` | Contains `querySha256` (no raw PII prompt). |

---

## 5. Module 6.4 — `/api/v1/evaluations`

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `GET /evaluations/datasets` | `evaluations.read` (`SUPER_ADMIN`, `ADMIN`, `ANALYST`) | `?targetType&limit&cursor` | `200` paged `EvalDataset[]` | — |
| `POST /evaluations/datasets` | `evaluations.run` (`SUPER_ADMIN`, `ADMIN`) | `{ name, description?, targetType, items[] }` | `201` `{ dataset }` | Runs secret/PII scan; max 500 items per import. |
| `GET /evaluations/datasets/:datasetId` | `evaluations.read` | `?includeItems=false` | `200` `{ dataset, items? }` | Includes `datasetSha256`. |
| `DELETE /evaluations/datasets/:datasetId` | `evaluations.run` | — | `200` `{ dataset }` | Soft-archive. |
| `GET /evaluations/runs` | `evaluations.read` | `?datasetId&status&limit&cursor` | `200` paged `EvalRun[]` | — |
| `POST /evaluations/runs` | `evaluations.run` | `{ datasetId, targetType, targetConfig, baselineRunId?, judgeEnabled=false, judgeModel?, budgetUsdCap }` | `202` `{ run }` | **`budgetUsdCap` required** (`> 0`). `Idempotency-Key`. 10 req/min/user. |
| `GET /evaluations/runs/:runId` | `evaluations.read` | — | `200` `{ run }` | Summary metrics & `regressionDetected`. |
| `GET /evaluations/runs/:runId/results` | `evaluations.read` | `?status&limit&cursor` | `200` paged `EvalResult[]` | Per-item drilldown (redacted). |
| `POST /evaluations/runs/:runId/compare` | `evaluations.read` | `{ baselineRunId }` | `200` `{ deltas, regressions }` | Requires identical `datasetSha256` (else `409`). |
| `POST /evaluations/runs/:runId/cancel` | `evaluations.run` | — | `200` `{ run }` | Stops before next dataset item. |

---

## 6. Module 6.5 — `/api/v1/approvals`

*Unified workspace facade over existing Phase 4 `mcp_approvals` and Phase 5 `approval_requests` (existing `/api/v1/agents/approvals` remains untouched for backward compatibility).*

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `GET /approvals/inbox` | `approvals.view` (`SUPER_ADMIN`, `ADMIN`, `OPERATOR`) | `?status&sourceType&riskLevel&assignedToMe&limit&cursor` | `200` paged `UnifiedApprovalItem[]` | Sorted by `slaDueAt ASC`, risk DESC; redacted previews + `argsSha256` + `toolSchemaHash`. |
| `GET /approvals/:targetType/:approvalId` | `approvals.view` | — | `200` `{ item, comments, escalations, auditEvents }` | `targetType` ∈ `approval_request \| mcp_approval`. Audits read on `critical`. |
| `POST /approvals/:targetType/:approvalId/decide` | `approvals.decide` (`SUPER_ADMIN`, `ADMIN`) | `{ decision: 'approved' \| 'rejected', rationale }` | `200` `{ item }` | `rationale` required for `high`/`critical`. Delegates atomically to Phase 4/5 service. Rejects agent tokens (`403`). |
| `POST /approvals/:targetType/:approvalId/request-changes` | `approvals.decide` (`SUPER_ADMIN`, `ADMIN`) | `{ note }` | `201` `{ comment, item }` | Appends `approval_review_comments` (`change_request`); never approves or executes. |
| `POST /approvals/:targetType/:approvalId/comments` | `approvals.view` | `{ body }` | `201` `{ comment }` | Append-only redacted comment (≤ 4000 chars). |
| `POST /approvals/:targetType/:approvalId/assign` | `approvals.decide` | `{ assignedToUserId }` | `200` `{ item }` | Verifies assignee belongs to same tenant & holds `approvals.decide`. |
| `GET /approvals/policies` | `approvals.view` | — | `200` `{ policies }` | Tenant SLA escalation policies. |
| `PUT /approvals/policies/:riskLevel` | `admin.access` (`SUPER_ADMIN`, `ADMIN`) | `{ warnAfterSeconds, escalateAfterSeconds, maxTtlSeconds, escalateToRole }` | `200` `{ policy }` | `onTimeout` fixed to `'expire_deny'` (server rejects any other value `400`). |

---

## 7. Module 6.6 — `/api/v1/marketplace`

| Method & Path | Permission / Role | Request Body / Query | Response | Rate Limit / Notes |
|---|---|---|---|---|
| `GET /marketplace/templates` | `marketplace.read` | `?source&category&verifiedOnly&search&limit&cursor` | `200` paged `MarketplaceTemplate[]` | Returns platform curated + own tenant templates. |
| `GET /marketplace/templates/:templateId` | `marketplace.read` | `?versionId?` | `200` `{ template, version, compatibility }` | Includes live compatibility check against tenant MCP/agents/KB. |
| `POST /marketplace/templates/import` | `marketplace.install` (`SUPER_ADMIN`, `ADMIN`) | `{ manifest, sourceLabel? }` | `201` `{ template, version, securityFindings }` | Size ≤ 512 KB. Created `draft`, `isEnabled: false`, `sourceVerified: false`. Rejects secrets/code nodes (`422`). |
| `GET /marketplace/templates/:templateId/export` | `marketplace.read` | `?versionId?` | `200` `{ manifest, packageSha256 }` | Strips all secrets, vault refs, user IDs, runtime data. |
| `POST /marketplace/templates/:templateId/publish` | `marketplace.publish` (`SUPER_ADMIN` for platform; `ADMIN` for internal tenant) | `{ versionId, scope: 'internal' \| 'platform' }` | `200` `{ template, version }` | Requires `securityScanStatus === 'passed'`. |
| `POST /marketplace/templates/:templateId/disable` | `marketplace.publish` | `{ reason }` | `200` `{ template }` | Prevents new installs & flags active installations. |
| `POST /marketplace/templates/:templateId/install` | `marketplace.install` | `{ versionId, slug, parameterBindings }` | `201` `{ installation, draftWorkflow }` | **Always creates disabled draft workflow** (`isEnabled: false`). `Idempotency-Key`. |
| `GET /marketplace/installations` | `marketplace.read` | `?limit&cursor` | `200` paged `MarketplaceInstallation[]` | Tenant-scoped. |

---

## 8. Module 6.7 — `/api/v1/analytics`

*All endpoints are strictly **read-only**, tenant-scoped (`SUPER_ADMIN` may pass `?tenantId=`), and return aggregated metrics with zero raw prompts, chunks, secrets, or user PII.*

| Method & Path | Permission / Role | Query Params | Response | Notes |
|---|---|---|---|---|
| `GET /analytics/overview` | `analytics.read` (`SUPER_ADMIN`, `ADMIN`, `ANALYST`) | `?from&to&tenantId?` | `200` KPI summary (runs, success rate, cost, RAG score, pending approvals) | Default range 7d; max 90d per request. |
| `GET /analytics/workflows` | `analytics.read` or `OPERATOR` (own tenant ops) | `?from&to&workflowId?` | `200` run counts, status breakdown, p50/p95 latency, node failure hotspots | `OPERATOR` sees no cross-tenant or cost contracts. |
| `GET /analytics/agents` | `analytics.read` | `?from&to&definitionId?` | `200` success rate, avg steps, depth histogram, budget/recovery counts | Aggregated from `agent_runs` & `agent_run_events`. |
| `GET /analytics/usage-cost` | `analytics.read` | `?from&to&groupBy=provider\|model\|modality` | `200` unified tokens, USD cost, `costSource` breakdown, unpriced calls, fallback rate | Reads `v_unified_ai_usage` (no double-counting). |
| `GET /analytics/rag` | `analytics.read` | `?from&to&kbId?` | `200` leg latencies, top score, `insufficientEvidence` rate, `degradedMode` rate, injection count, feedback ratio, latest eval scores | Privacy-safe aggregates. |
| `GET /analytics/failures` | `analytics.read` or `OPERATOR` | `?from&to&domain=api\|mcp\|workflow\|ingestion\|provider` | `200` error code distribution, circuit breakers, timeouts | Redacted summaries only. |
| `GET /analytics/approvals` | `analytics.read` or `OPERATOR` | `?from&to&riskLevel?` | `200` pending backlog, p50/p95 decision time, approve/reject/change/expired ratios, escalations | Reads `approval_requests`, `mcp_approvals`, `approval_escalations`. |
