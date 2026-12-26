# Phase 0 — SAHAR.UZ Integration Audit & Gap Analysis

**Method:** Read-only inspection of `/server.ts` route registrations. Zero modifications made to SAHAR.UZ. Zero invented endpoints.

## 1. Verified Existing SAHAR.UZ Endpoints (Read-Only Candidates)
| Domain | Verified Endpoints | Notes |
|---|---|---|
| Health | `GET /api/health`, `GET /api/admin/system/health` | Admin health requires `SUPER_ADMIN` |
| Branches | `GET /api/branches`, `GET /api/admin/branches`, `GET /api/admin/branches/overview`, `GET /api/admin/branches/:id/analytics`, `GET /api/admin/branches/:id/inventory`, `GET /api/admin/branches/:id/statistics` | Branch-scoped RBAC applies |
| Catalog / Products | `GET /api/products`, `GET /api/products/search`, `GET /api/products/:id`, `GET /api/products/by-barcode/:barcode`, `GET /api/admin/quick-access/products-stock` | Safe read-only candidates |
| Orders | `GET /api/admin/orders`, `GET /api/admin/orders/:id/notifications` | Requires staff auth |
| Customers | `GET /api/admin/customers`, `GET /api/admin/customers/:id`, `GET /api/admin/customers/search` | PII minimization required in adapter |
| Inventory & Suppliers | `GET /api/admin/inventory/movements`, `GET /api/admin/hq/inventory-intelligence`, `GET /api/inventory/reorder-recommendations`, `GET /api/admin/quick-access/suppliers`, `GET /api/admin/quick-access/reorder-recommendations` | Safe read-only candidates |
| Finance | `GET /api/admin/finance/summary`, `GET /api/admin/finance/transactions`, `GET /api/admin/finance/categories` | Strictly read-only by default |
| Analytics & Reports | `GET /api/admin/analytics/comprehensive`, `GET /api/admin/multi-branch/dashboard`, `GET /api/admin/multi-branch/comparison`, `GET /api/admin/hq/reports`, `GET /api/admin/daily-reports/history` | Best candidates for Business/Sales/Finance agents |
| Banners | `GET /api/banners` (public), `GET /api/admin/banners` (per route comment in `server.ts:18589`) | Verify auth middleware before Phase 8 adapter binding |

## 2. High-Risk Write Endpoints (NEVER Auto-Execute)
- `POST/PUT/DELETE /api/admin/products*`, `/api/admin/branches*`, `/api/admin/customers*`, `/api/admin/orders*`
- `PATCH /api/admin/orders/:id/status`
- `POST /api/admin/finance/expenses`, `/api/admin/finance/owner-cash`, `/api/admin/finance/reconcile`, `/api/admin/finance/transactions/:id/reverse`
- `POST /api/admin/branches/:id/stocktake`, `/api/admin/branches/:id/inventory/receive`
- `DELETE /api/admin/promotions/:id`, `/api/admin/promo-codes/:id`

All write operations remain **disabled by default** (`SAHAR_UZ_ENABLE_WRITES=false`) and require explicit human approval even when enabled in Phase 8.

## 3. Documented Integration Gaps (Do NOT Modify SAHAR.UZ Now)
1. **No dedicated machine-to-machine Service Account / scoped API Key auth:** Existing admin routes rely on interactive admin sessions / RBAC tokens. Phase 8 will require either an approved read-only service token issued by SAHAR.UZ ops or read-only token forwarding.
2. **No formal OpenAPI/Swagger specification:** Contract schemas must be verified against staging responses before enabling live calls.
3. **No signed outbound webhook bus for AI Automation Studio:** Event-driven triggers (`order.created`, `stock.low`) are not yet published by SAHAR.UZ as signed webhooks; Phase 8 will start with polling or manual triggers.
4. **No idempotency-key contract confirmed across all write endpoints:** Write calls must not be enabled until target endpoints prove idempotency and rollback safety.
5. **No dedicated read-only replica / analytics API rate-limit tier:** Adapter must enforce strict client-side concurrency caps, timeouts, and caching in Redis to avoid impacting live storefront traffic.
6. **Banner & Promotion admin route verification needed:** Confirm exact mounted sub-router paths during Phase 8 contract testing against staging.
