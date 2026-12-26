# SAHAR AI 2.0 — Sub-Phase 6.4 Implementation Report (AI Evaluation Engine)

**Status Verdict**: `CONDITIONAL PASS` (isolated code, schema, tests, build, and security scans complete; live PostgreSQL, Redis, and paid model/judge verification deferred until staging rollout).
**Phase 3 Live Acceptance**: `BLOCKED` (unchanged).
**Scope Guard**: Strictly inside `/sahar-ai-2/`. Phases `6.1`, `6.6`, and `6.7` not started.

---

## 1. Architecture & Components Added

### Shared Contracts (`@sahar-ai/contracts`)
- `/sahar-ai-2/packages/contracts/src/phase6.ts` & `/sahar-ai-2/packages/contracts/src/index.ts`
  - Constants: `EVAL_RUN_STATUSES`, `EVAL_ITEM_STATUSES`, `EVAL_GATE_STATUSES`, `EVAL_METRIC_ORIGINS`.
  - Types: `EvalThresholdRule`, `EvalRegressionThresholds`, `EvalDatasetItemInput`, `EvalDatasetRecord`, `EvalDatasetVersionRecord`, `EvalDatasetItemRecord`, `EvalConfigRecord`, `EvalJudgeMetrics`, `EvalDeterministicMetrics`, `EvalSummaryMetrics`, `EvalReproducibilityMetadata`, `EvalRunRecord`, `EvalResultRecord`, `EvalBaselineRecord`, `EvalMetricDelta`, `EvalRegressionComparison`, `EvalCursorPage`.

### Forward-Only Migration `0010` & Drizzle Schema Parity
- `/sahar-ai-2/services/api/src/db/migrations/0010_phase6_evaluations.sql` (**14,325 bytes**, unapplied)
  - 7 new tables with `ON DELETE RESTRICT` foreign keys and append-only immutability triggers (`prevent_eval_immutable_mutation()`):
    1. `eval_datasets` (tenant-scoped dataset containers, soft-archive via `archived_at`)
    2. `eval_dataset_versions` (immutable trigger, `dataset_sha256` CHAR(64), `item_count BETWEEN 1 AND 500`)
    3. `eval_dataset_items` (immutable trigger, `item_sha256` CHAR(64), `language IN ('uz','ru','en','multi')`)
    4. `eval_tenant_configs` (`llm_judge_allowed_by_tenant BOOLEAN NOT NULL DEFAULT FALSE`, bounded concurrency/timeout/budget defaults)
    5. `eval_runs` (reproducibility JSONB, budgets, gate status, cancel flag, optional judge config)
    6. `eval_baselines` (`CHECK (approved_by_is_agent = FALSE)`, unique partial index enforcing single active baseline per `(tenant_id, dataset_id, target_type)`)
    7. `eval_results` (immutable trigger, separate `deterministic_metrics_json` and `judge_metrics_json`)
- `/sahar-ai-2/services/api/src/db/schema.ts`: Added all 7 matching Drizzle tables.
- Note on numbering: Migration `0010_phase6_evaluations.sql` follows `0009_phase6_rag_v2.sql` (originally estimated as `0009` in the roadmap prior to RAG v2 taking `0009`).
- Migrations `0000`–`0009` remain byte-for-byte unchanged.

### Layer L2 Services (`/sahar-ai-2/services/api/src/services/evaluations/`)
- `metrics.ts`: `EVAL_METRIC_FORMULAS_VERSION = '1.0.0'`, `LLM_JUDGE_DISCLAIMER`, multilingual Unicode tokenizer (UZ/RU/EN), pure deterministic retrieval/citation/overlap/groundedness metrics, and summary aggregation with strict `deterministic` / `judge` / `performance` separation.
- `comparator.ts`: `DEFAULT_EVAL_THRESHOLDS` and `compareEvalRuns` (enforces matching `datasetSha256` -> `409`, evaluates `pass | warning | fail`, always sets `autoActivated: false`).
- `judge.ts`: Opt-in `EvalJudgeService` disabled by default (`judgeEnabled: false` AND `llmJudgeAllowedByTenant: false`). Enforces `!isAgentActor && tenantAllowsJudge`, routes through Phase 2 `ModelRouterService` + `UsageTrackerService` (`modality: 'research'`, `requireStructuredOutput: true`), enforces remaining USD/token budgets before invocation, redacts judge rationales via `redactMcpSecrets`, and attaches `judgePromptVersion`, `judgePromptSha256`, and `LLM_JUDGE_DISCLAIMER`.
- `store.ts`: Dual-mode `EvalStore` (PostgreSQL Drizzle + non-strict local dev/test memory simulation; strict mode fails closed with `503 ServiceUnavailableError`), bounded cursor pagination, immutable version appends, and human-only baseline activation.
- `datasets.ts`: `EvalDatasetService` (`MAX_EVAL_DATASET_ITEMS = 500`), canonical SHA-256 hashing (`lib/canonicalJson.ts`) invariant to JSONB key reordering, secret redaction before hashing/persistence, immutable versioning, soft-archive, portable export stripped of tenant/user IDs, and SHA-256-verified import.
- `runner.ts`: `EvalRunnerService` (`EVAL_ENGINE_VERSION = '6.4.0'`) — zero automatic agent execution (`agent`/`workflow` evaluate recorded snapshots only), zero external MCP calls, zero workflow side effects, bounded concurrency (`1..5`), per-item `AbortController` timeout, cooperative cancellation, hard USD & token budgets checked BEFORE each item (`budget_exceeded` / `skipped_budget`), Phase 6.3 `RagService` reuse (`isAgentActor: true`), Phase 2 `ModelRouterService` + `UsageTrackerService` reuse, mandatory audit (`503` on failure), and `Idempotency-Key` replay/conflict (`409`).
- `index.ts`: `createEvaluationEngine()` factory and exports.

### HTTP Routes (`/api/v1/evaluations`)
- `/sahar-ai-2/services/api/src/routes/evaluations.ts`, mounted in `/sahar-ai-2/services/api/src/app.ts`
  - Datasets: `GET /datasets`, `POST /datasets/import`, `POST /datasets`, `GET /datasets/:datasetId`, `DELETE /datasets/:datasetId`, `GET /datasets/:datasetId/versions`, `POST /datasets/:datasetId/versions`, `GET /datasets/:datasetId/export`
  - Config: `GET /config`, `PUT /config`
  - Runs: `GET /runs`, `POST /runs` (required `budgetUsdCap`), `GET /runs/:runId`, `GET /runs/:runId/results`, `POST /runs/:runId/compare`, `GET /runs/:runId/report`, `POST /runs/:runId/cancel`
  - Baselines: `GET /baselines`, `POST /baselines`, `POST /baselines/:baselineId/activate`
  - RBAC: `SUPER_ADMIN` / `ADMIN` / `ANALYST` for reads, compare, report, and export; `SUPER_ADMIN` / `ADMIN` + `requireHumanOperator` for mutations; `OPERATOR` / `USER` denied (`403`); agent actors blocked (`403`) from mutations, baselines, and enabling LLM-as-Judge.

### Code-Split Frontend (`React.lazy`)
- `/sahar-ai-2/apps/web/src/components/EvaluationCenter.tsx` (5 tabs: `Datasets & Versions`, `Run Monitor & Compare`, `RAG & Citation Metrics`, `Baselines & Reports`, `Config & Thresholds`)
  - Explicit visual separation between `DETERMINISTIC` and `LLM-AS-JUDGE (ESTIMATE)` metrics (disabled by default with explicit disclaimer banner).
  - Required USD budget input, loading/error/notice states, zero `dangerouslySetInnerHTML`, zero inline styles.
- Wired in `/sahar-ai-2/apps/web/src/App.tsx` (lazy import + `Suspense` + `evaluations` nav item) and `/sahar-ai-2/apps/web/src/i18n/translations.ts` (`uz`, `ru`, `en`).

---

## 2. Deterministic Metric Formulas & Edge Cases (`v1.0.0`)

All retrieval formulas deduplicate retrieved and expected IDs preserving first-seen rank:

| Metric | Formula | Edge Cases |
|---|---|---|
| `Recall@K` | `\|unique(retrieved[0..K-1]) ∩ unique(expected)\| / \|unique(expected)\|` | Empty expected -> `null`; `K<=0` or empty retrieved -> `0` |
| `Precision@K` | `\|unique(retrieved[0..K-1]) ∩ unique(expected)\| / min(K, \|unique(retrieved[0..K-1])\|)` | Empty expected -> `null`; `K<=0` or empty retrieved -> `0` |
| `MRR` | `1 / rank(first relevant unique item)` (1-indexed) | Empty expected -> `null`; no hit -> `0` |
| `NDCG@K` | `DCG@K / IDCG@K`, `DCG@K = Σ rel_i / log2(i + 2)` (0-indexed) | Empty expected -> `null`; `K<=0` or no hit -> `0` |
| `citationPrecision` | `\|citedDocs ∩ expectedDocs\| / \|citedDocs\|` | Empty expectedDocs -> `null`; empty citedDocs -> `0` |
| `citationRecall` | `\|citedDocs ∩ expectedDocs\| / \|expectedDocs\|` | Empty expectedDocs -> `null` |
| `citationValidity` | `\|validHandles\| / (\|validHandles\| + \|invalidHandles\|)` | Zero handles emitted -> `null` |
| `citationCoverage` | factual sentences (>=3 tokens) with >=1 valid `[cite:N]` / total factual sentences | Empty answer -> `null` |
| `exactMatch` | normalized token string equality (`1` or `0`) | Empty expected -> `null` |
| `answerCorrectness` | multiset content-token F1 against expected answer | Empty expected -> `null`; empty actual -> `0` |
| `answerRelevance` | unique query content tokens present in answer / unique query content tokens | Empty query -> `null`; empty actual -> `0` |
| `groundedness` | mean sentence-level lexical evidence support ratio (excludes `[INFERENCE]`) | Abstention on insufficient evidence -> `1` (not flagged unsupported) |
| `unsupportedClaimRate` | sentences with lexical support `< 0.45` / evaluated sentences | Empty answer or empty evidence -> `null` |
| `insufficientEvidenceAccuracy` | `mean(insufficientEvidenceExpected === insufficientEvidenceActual)` | Recorded across completed items |

**Deterministic vs LLM-as-Judge Separation**:
- Stored in separate columns (`deterministic_metrics_json` vs `judge_metrics_json`) and separate summary blocks (`deterministic` vs `judge`).
- Regression gates (`compareEvalRuns`) evaluate deterministic and performance metrics only; LLM-as-Judge estimates are never used as ground truth or auto-activation triggers.

---

## 3. Verification Results

- **TypeScript Typecheck**: `npm --prefix sahar-ai-2 run typecheck` — **PASS** (`@sahar-ai/contracts`, `@sahar-ai/api`, `@sahar-ai/web`).
- **API Test Suite**: `npm --prefix sahar-ai-2 --workspace @sahar-ai/api test` — **130/130 PASS** (`fail 0`, `skipped 0`, including 9 new comprehensive tests in `tests/phase6_4_evaluations.test.ts`).
- **Monorepo Build & Code-Splitting**: `npm --prefix sahar-ai-2 run build` — **PASS**
  - Lazy chunk `dist/assets/EvaluationCenter-DY7HDK05.js`: **66.26 kB** (**9.44 kB** gzip)
  - Existing lazy chunks preserved: `RagWorkspace-BsV1pZ8C.js` (51.70 kB), `ApprovalInbox-D1BDstCc.js` (57.74 kB), `KnowledgeBaseCenter-BF3vqIp8.js` (68.34 kB)
  - Main entry bundle: `index-FBHLRzVp.js` (850.84 kB / 205.29 kB gzip)
- **Security & Isolation Scan**: `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` — **5/5 PASS**.
- **Circular Dependency Scan**: **108 files, 0 cycles** across `services/api/src/`.
- **Secret Scan**: **0 hits** across `services/api/src/`.
- **SQL / Drizzle Schema Parity**: **51 SQL / 50 Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).
- **Migration Immutability** (`0000`–`0009` exact byte sizes verified):
  - `0000_phase1_init.sql`: `12926`
  - `0001_phase2_providers.sql`: `2600`
  - `0002_phase3_conversations_memory.sql`: `6687`
  - `0003_phase3_security_remediation.sql`: `2465`
  - `0004_phase4_mcp_engine.sql`: `13830`
  - `0005_phase5_agent_engine.sql`: `13284`
  - `0006_phase5_integration_remediation.sql`: `6446`
  - `0007_phase6_hitl_workspace.sql`: `8970`
  - `0008_phase6_knowledge_engine.sql`: `13240`
  - `0009_phase6_rag_v2.sql`: `7517`
  - `0010_phase6_evaluations.sql`: `14325` (new, unapplied)

---

## 4. Security Controls & Hard Invariants
- Zero automatic agent execution (`agent`/`workflow` target types evaluate supplied recorded snapshots only).
- Zero external MCP calls and zero workflow side effects.
- Zero auto-deployment or auto-activation of models/prompts (`autoActivated: false`).
- Human-only baselines enforced both in application logic (`!isAgentActor`) and PostgreSQL schema (`CHECK (approved_by_is_agent = FALSE)`).
- Tenant isolation (`404` across tenants), strict RBAC, `Idempotency-Key` replay/conflict (`409`), canonical dataset SHA-256 hashing + secret redaction, mandatory fail-closed audit (`503`), and strict staging mode fail-closed without PG/Redis (`503`).

---

## 5. Limitations & Untested Live Dependencies
- All tests ran in isolated local/in-memory simulation (`executionBackend: 'dev_memory_simulation'`) with clearly labeled deterministic test stubs (zero paid LLM/embedding calls).
- Live PostgreSQL execution of migration `0010` triggers/constraints, live Redis idempotency/locking, and live provider/judge API responses remain unverified pending approved staging deployment.
- **Phase 3 Live Acceptance remains `BLOCKED`.**

---

## 6. Rollback Plan
1. Keep migration `0010_phase6_evaluations.sql` unapplied (no live DB changes exist).
2. Remove `/evaluations` route mount from `services/api/src/app.ts` and `EvaluationCenter` nav entry from `apps/web/src/App.tsx`.
3. If `0010` is ever applied in staging later, roll forward by disabling `/api/v1/evaluations` mutations or carefully dropping the 7 `eval_*` tables in reverse FK dependency order only after data export.
