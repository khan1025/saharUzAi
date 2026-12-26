# SAHAR.UZ — Full Production Export & Migration Package

> **Slogan**: "Sahardan arzon narxlar!"  
> **Target Bot**: `@saharUz_bot`  
> **Exported From**: Google AI Studio Development Environment  
> **Export Timestamp**: 2026-12-03T04:18:17Z

## 1. Architecture Overview

SAHAR.UZ is a unified full-stack retail, e-commerce, Telegram Mini App, Warehouse ERP, and POS Cashier platform built on:

- **Backend**: Node.js 22 LTS + Express 4 + WebSocket (`ws`) in `server.ts` (bundled to `dist/server.cjs` via `esbuild`), serving both REST/WebSocket APIs and the SPA on port `3000`.
- **Frontend**: React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 (`src/screens/`, `src/components/`, `src/services/`).
- **Database**: **Durable Atomic JSON Engine** (`data/sahar_central_db.json` using `fsyncSync` + atomic temp-file swap + source-tree fallback `src/data/centralDbFallback.json` + automated rolling snapshots in `data/backups/`), optionally paired with **Cloud Firestore Dual-Sync** (`src/server/cloudPersistenceService.ts`).
  - *Important Audit Finding*: Although an unused `docker-compose.yml` PostgreSQL service existed previously, the application contains **zero PostgreSQL/SQLite drivers** (`pg`, `prisma`, `drizzle`, `sqlite3`). Persistence runs natively via `data/sahar_central_db.json` + Cloud Firestore.
- **Integrations**:
  - **Telegram Bot & Mini App** (`src/telegram/`): Webhook & Long-Polling modes, HMAC-SHA256 `initData` verification, customer/admin notifications, courier dispatch.
  - **Google Gemini AI** (`@google/genai`): SAHAR AI Assistant, Waybill/Nakladnoy OCR, Smart Product Scanner, Photo Studio, JARVIS Executive Voice/Text assistant.
  - **Thermal Printer Bridge**: Xprinter XP-365B ESC/POS engine + macOS Print Agent (`scripts/print-agent/`) + iOS Swift Bridge (`ios-native-bridge/`).
  - **Payment Gateways (Modular, Disabled by Default)**: Click, Payme, Xazna, Paynet (`src/services/payment/`).

## 2. Package Contents

```text
SAHAR-UZ-PRODUCTION/
├── server.ts                      # Express + Vite/dist + Bot backend entry point
├── package.json & package-lock.json
├── Dockerfile & docker-compose.yml
├── .dockerignore & .env.example
├── ecosystem.config.cjs           # PM2 24/7 single-instance config
├── nginx/sahar.uz.conf            # Nginx HTTPS + WebSocket + Telegram Webhook proxy
├── systemd/sahar-bot.service      # Systemd unit template
├── src/                           # Complete React frontend, Express/AI server modules, services, telegram, migrations
├── data/                          # Runtime DB (sahar_central_db.json) & uploads/ ready to mount
├── public/ & assets/              # Static runtime audio alerts & Telegram/Print scripts
├── scripts/                       # deploy.sh, backup-database.sh, restore-database.sh, macOS print-agent, ETL scripts
├── ios-native-bridge/             # Swift Xprinter Bluetooth bridge for iOS
├── tests/                         # Vitest/node integration tests
├── backup/
│   ├── database/                  # Portable sahar_central_db.json + SHA-256 + Firestore snapshot + JSONL collections
│   └── storage/                   # Uploaded media + runtime assets + media_audit_manifest.json
└── docs/                          # Full migration, security, API, DB, inventory & troubleshooting guides
```

## 3. Quick Start on Ubuntu 24.04 LTS VPS

See **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** for complete step-by-step instructions.

```bash
cp .env.example .env
nano .env                      # Set GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, SUPER_ADMIN_ID, AUTH_SALT, etc.
docker compose up -d --build
curl -f http://127.0.0.1:3000/api/health
```

## 4. Documentation Index

1. **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** — Complete Ubuntu VPS, Docker/PM2, Nginx, SSL, Telegram Webhook & DNS migration guide
2. **[docs/BACKUP-RESTORE.md](./docs/BACKUP-RESTORE.md)** — Database & uploads backup, SHA-256 verification, restore & automated cron setup
3. **[docs/SECURITY-AUDIT.md](./docs/SECURITY-AUDIT.md)** — Security review, `npm audit` results, open endpoints & pre-production hardening checklist
4. **[docs/PROJECT-INVENTORY.md](./docs/PROJECT-INVENTORY.md)** — Full module, screen, component, script & integration inventory
5. **[docs/API-ENDPOINTS.md](./docs/API-ENDPOINTS.md)** — Complete 642-route backend API inventory
6. **[docs/DATABASE-SCHEMA.md](./docs/DATABASE-SCHEMA.md)** — Full 118-key JSON DB + 19-collection Firestore schema & verified record counts
7. **[docs/ENVIRONMENT-VARS.md](./docs/ENVIRONMENT-VARS.md)** — Complete reference of all environment variables used across the codebase
8. **[docs/MISSING-COMPONENTS.md](./docs/MISSING-COMPONENTS.md)** — Verified missing media references, blockers & environment gaps
