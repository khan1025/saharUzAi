# SAHAR AI 2.0 — Universal AI Platform

Independent, production-oriented full-stack AI platform built inside `/sahar-ai-2/` with zero modifications to existing SAHAR.UZ files, databases, APIs, Telegram bots, or deployments.

## Current Status
- **Active Phase**: Phase 0 — Architecture, Isolation Audit & Independent Foundation
- **Production Deployment**: Disabled (no production deployment performed)
- **SAHAR.UZ Touch Count**: `0` modified files

## Directory Layout
```text
sahar-ai-2/
├── apps/
│   └── web/                # React + TypeScript UI (Phase 1)
├── services/
│   └── api/                # Node.js + TypeScript API, SSE, MCP, Agents, Voice (Phase 1+)
├── packages/
│   └── contracts/          # Shared TypeScript domain contracts for all 18 modules
├── infra/
│   ├── db/init.sql         # PostgreSQL 16 + pgvector relational schema blueprint
│   └── cloudrun/service.yaml # Cloud Run deployment template (not deployed)
├── docs/
│   ├── PHASE_0_ISOLATION_AUDIT.md
│   ├── PHASE_0_ARCHITECTURE.md
│   ├── PHASE_0_SAHAR_UZ_INTEGRATION_GAPS.md
│   └── IMPLEMENTATION_PLAN.md
├── docker-compose.yml      # Isolated Postgres (pgvector):5433, Redis:6380, API:4100
├── Dockerfile              # Multi-stage non-root Cloud Run container
├── .env.example            # Secret-free configuration template
└── package.json            # Monorepo workspace root
```

## Isolated Local Ports (Zero Conflict with SAHAR.UZ)
| Service | SAHAR.UZ | SAHAR AI 2.0 |
|---|---|---|
| Backend API | `3000` | `4100` |
| Frontend Dev | `3000` (embedded) | `5175` |
| PostgreSQL (`pgvector`) | N/A (`data/*.json` + Firestore) | `5433` |
| Redis | N/A | `6380` |

## Documentation
- [Isolation Audit](docs/PHASE_0_ISOLATION_AUDIT.md)
- [System Architecture](docs/PHASE_0_ARCHITECTURE.md)
- [SAHAR.UZ Integration Gaps](docs/PHASE_0_SAHAR_UZ_INTEGRATION_GAPS.md)
- [Phase 0–10 Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
