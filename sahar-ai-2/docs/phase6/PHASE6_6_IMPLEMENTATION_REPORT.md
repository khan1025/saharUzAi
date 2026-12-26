# SAHAR AI 2.0 — Sub-Phase 6.6 Implementation Report
## Automation Marketplace (Internal Catalog & Portable Packages)

- **Date:** 2026-12-24
- **Verdict:** **`CONDITIONAL PASS`** (isolated code, offline test suite, build, parity, and static security scans passed; live PostgreSQL/Redis verification pending)
- **Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged)
- **Scope:** Strictly inside `/sahar-ai-2/`. No SAHAR.UZ production systems, historical migrations `0000`–`0011`, cloud resources, secrets, paid APIs, external MCP servers, or Phase `6.7` touched.

---

## 1. Implemented Capabilities

1. **Shared Contracts (`@sahar-ai/contracts`)**
   - Added `MARKETPLACE_PACKAGE_SCHEMA_VERSION` (`'1.0'`), `MARKETPLACE_MAX_PACKAGE_BYTES` (`524_288`), status/category/event constants, and full envelope/manifest/compatibility/preview/template/version/installation/event types in `/sahar-ai-2/packages/contracts/src/phase6.ts` and re-exported them in `index.ts`.
   - Zero-runtime `import type { PlatformRole }` keeps contracts acyclic.

2. **Forward-Only Database Migration `0012` (UNAPPLIED) & Drizzle Parity**
   - `/sahar-ai-2/services/api/src/db/migrations/0012_phase6_marketplace.sql` (`6,689` bytes, **NOT applied**):
     - `marketplace_templates` (`tenant_id NULL` = `platform_curated`, unique `(COALESCE(tenant_id, '__platform__'), slug)`, defaults `source_verified = FALSE`, `is_enabled = FALSE`, `status = 'draft'`)
     - `marketplace_template_versions` (immutable once `published_at IS NOT NULL` via `prevent_published_marketplace_version_mutation()`, `package_sha256 CHAR(64)`, `security_scan_status IN ('pending','passed','rejected')`)
     - `marketplace_installations` (`status = 'draft_disabled'`, FK -> `workflows.id`, partial unique `(tenant_id, idempotency_key)`)
     - `marketplace_package_events` (append-only audit history via `prevent_marketplace_event_mutation()`)
     - All FKs use `ON DELETE RESTRICT`; zero `ON DELETE CASCADE`.
   - Matching Drizzle tables appended to `/sahar-ai-2/services/api/src/db/schema.ts`.
   - Parity: **61 SQL / 60 Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).

3. **Layer L4 Marketplace Engine (`/sahar-ai-2/services/api/src/services/marketplace/`)**
   - `securityScanner.ts`: deterministic canonical JSON serialization (`canonicalizeJson`), constant-time SHA-256 verification (`crypto.timingSafeEqual`), 512 KB package cap, recursive secret regex & sensitive key scanner, forbidden code/shell/dynamic-import/fs/prototype-key scanner, `stripSecretsForExport`, `buildPortableEnvelopeFromWorkflow`, and `inspectAndValidatePackage` reusing `validateWorkflowDefinition` from `../workflows/validator.js`.
   - `store.ts`: dual-mode `MarketplaceStore` (PostgreSQL Drizzle + non-strict dev/test memory; fails closed with `503` in strict mode). Pre-seeds 3 safe deterministic `platform_curated` templates strictly in non-strict dev/test memory mode (`rag-support-draft`, `approval-crm-update`, `internal-kpi-brief`).
   - `service.ts`: `MarketplaceService` reusing `WorkflowRegistryService`, `AgentAuditService`, and `WorkflowReferenceChecker`. Enforces human-operator checks, digest validation, `422` rejection on invalid/secret/forbidden/tampered packages, mandatory `Idempotency-Key` installs, secret-stripped exports, `SUPER_ADMIN`-only global `platform` publishing, and mandatory audit logging.
   - `index.ts`: `createMarketplaceEngine()` factory and barrel exports.

4. **HTTP Router (`/api/v1/marketplace`) & App Wiring**
   - `/sahar-ai-2/services/api/src/routes/marketplace.ts` wired into `/sahar-ai-2/services/api/src/app.ts` (with optional `marketplaceAuditSink` test hook and existing IP/user rate limiters):
     - `GET /templates` (`marketplace.read`)
     - `POST /templates/import` (`SUPER_ADMIN`/`ADMIN`, human-only)
     - `POST /packages/preview` (`marketplace.read`, zero mutations)
     - `POST /packages/validate` (`marketplace.read`, requires digest match)
     - `POST /workflows/export` (`SUPER_ADMIN`/`ADMIN`/`OPERATOR`, human-only)
     - `GET /installations` (`marketplace.read`)
     - `GET /history` (`marketplace.read`)
     - `GET /templates/:templateId` (`marketplace.read`, live compatibility check)
     - `GET /templates/:templateId/export` (`marketplace.read`, human-only)
     - `POST /templates/:templateId/install` (`SUPER_ADMIN`/`ADMIN`, human-only, `Idempotency-Key` required)
     - `POST /templates/:templateId/publish` (`SUPER_ADMIN`/`ADMIN`, human-only; `platform` scope strictly `SUPER_ADMIN`)
     - `POST /templates/:templateId/disable` (`SUPER_ADMIN`/`ADMIN`, human-only)

5. **Lazy-Loaded UI (`MarketplaceCenter.tsx`)**
   - `/sahar-ai-2/apps/web/src/components/MarketplaceCenter.tsx` (lazy-loaded via `React.lazy` + `Suspense` in `App.tsx`, `Store` icon, `marketplaceNav` in `uz`/`ru`/`en` in `translations.ts`).
   - Tabs: **Catalog**, **Import / Preview**, **Export Workflow**, **Installations**, **History**.
   - Zero `dangerouslySetInnerHTML`, zero `window.alert`/`window.open`, read-only `previewMode` banner.

---

## 2. Verification Results

| Gate | Result | Notes |
| --- | --- | --- |
| `@sahar-ai/contracts` build + monorepo `typecheck` | **PASS** | `0` errors across `@sahar-ai/contracts`, `@sahar-ai/api`, `@sahar-ai/web` |
| Targeted `phase6_6_marketplace.test.ts` | **PASS (7/7)** | `3,758 ms` |
| Full `@sahar-ai/api` test suite | **PASS (146/146)** | `0` failed, `0` skipped, `57,654 ms` |
| Production monorepo `build` | **PASS** | Separate lazy chunk `MarketplaceCenter-Dd1ahy8U.js` (`65.69 kB` / `9.74 kB` gzip) |
| `check-security-isolation.mjs` | **PASS (5/5)** | Clean (zero secrets, zero `rejectUnauthorized: false`, zero SAHAR.UZ refs) |
| Circular dependency scan (`services/api/src/`) | **PASS** | `122` TS files, **`0` cycles** |
| Migrations `0000`–`0011` immutability | **PASS** | Exact byte sizes unchanged; `0012` unapplied (`6,689` bytes) |
| SQL vs Drizzle parity | **PASS** | `61` SQL / `60` Drizzle (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`) |

---

## 3. Security Findings & Guarantees

- **Zero side-effect import/install:** Imported templates always start with `source = 'imported'`, `status = 'draft'`, `isEnabled = false`, `sourceVerified = false`. Installed workflows always start with `status = 'draft'`, `isEnabled = false`, `triggersEnabled = false`, `requiresApprovalForWrites = true`.
- **No executable code / remote fetches:** `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`; forbidden node types (`shell`, `eval`, `script`, `raw_http`, etc.), dynamic imports, shell commands, fs access, and prototype-pollution keys are rejected with `422`.
- **Secret protection:** Secret regex & sensitive key scanning rejects packages containing API keys, Bearer tokens, JWTs, PEM blocks, or DB URLs; workflow exports strip secrets, vault references, tenant IDs, and user IDs.
- **Tenant isolation & RBAC:** Unauthenticated requests return `401`; unauthorized roles and agent actors return `403`; cross-tenant private template reads return `404`; `platform_curated` templates remain globally readable; `SUPER_ADMIN` overrides are audit-logged.
- **Fail-closed:** Strict mode without PostgreSQL fails closed (`503`); mandatory audit sink outage blocks imports (`503`).

---

## 4. Deferred Items & Live Infrastructure Limitations

- Migration `0012_phase6_marketplace.sql` has **NOT** been applied to any database.
- Offline tests exercise `dev_memory_simulation` and mocked audit/auth wiring; live PostgreSQL trigger enforcement (`prevent_published_marketplace_version_mutation`, `prevent_marketplace_event_mutation`), Redis rate limiting, and staging E2E flows remain unverified until live infrastructure is provisioned.
- Existing Vite bundle warning on main `index-*.js` (`855.91 kB`) remains tracked as non-blocking tech debt.
- **Phase 3 Live Acceptance remains `BLOCKED`.**
