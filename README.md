# SAHAR.UZ — Complete Project Source Export

[Integratsiya va mahalliy sinovlar](INTEGRATSIYA.md) — Mini App, Telegram, Sahar Admin 9.3.7 va PostgreSQL.

> **Slogan:** "Sahardan arzon narxlar!"  
> **Telegram Bot:** `@saharUz_bot`  
> **Archive:** `Sahar-uz-Full-Project.zip`

This repository contains the complete, editable source code of **SAHAR.UZ** (e-commerce storefront, Telegram Mini App & Bot, POS Cashier, Multi-Branch Warehouse ERP, Admin Engine, Hardware Print Bridges, and AI integrations) along with the existing nested **`sahar-ai-2/`** monorepo (**SAHAR AI 2.0**, independent platform with its own PostgreSQL migrations, API, web app, and staging IaC).

> **Note:** No existing project source files were altered, refactored, or removed when creating this export.

---

## 1. Technology Stack

### Root Application (`SAHAR.UZ`)
- **Frontend:** React 19, TypeScript ~5.8, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `motion`, `lucide-react`, `d3`, `leaflet`, `html5-qrcode`, `qrcode`, `react-markdown`, `canvas-confetti`
- **Backend:** Node.js (`v22.24.0` verified), Express 4, WebSocket (`ws`), `tsx` (dev), `esbuild` (production bundle → `dist/server.cjs`)
- **Database & Storage:**
  - Atomic local JSON store (`data/sahar_central_db.json`) with automated backups (`data/backups/`) — *runtime data excluded from archive for privacy/PII safety*
  - Firebase / Cloud Firestore (`firebase`, `firebase-admin`, `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`)
  - Note: Root `docker-compose.yml` defines a `postgres:16-alpine` service, though root `package.json` uses JSON persistence + Firestore rather than a `pg` client driver.
- **AI & Integrations:** Google Gemini (`@google/genai`), Telegram Bot & Mini App (`src/telegram/`), Payment gateway modules (Click, Payme, Xazna, Paynet — disabled by default via env flags), Xprinter ESC/POS printing bridge (`public/sahar-print-bridge.js`, `scripts/print-agent/`, `ios-native-bridge/`)
- **Languages:** Uzbek (`uz`) and Russian (`ru`) (`src/i18n/translations.ts`)

### Nested Sub-Project (`sahar-ai-2/` — SAHAR AI 2.0)
- **Workspace Layout:** `packages/contracts`, `services/api`, `apps/web`
- **Database:** PostgreSQL 16 + `pgvector` with SQL migrations `0000`–`0013` under `sahar-ai-2/services/api/src/db/migrations/` (unapplied to production)
- **Infrastructure & Docs:** Dockerfiles, `docker-compose.yml`, Terraform staging configs (`infra/terraform/`), Cloud Run YAML (`infra/cloudrun/`), staging validators (`scripts/staging/`), and Phase 0–6 docs (`docs/`)

---

## 2. Folder Structure

See **`PROJECT_STRUCTURE.txt`** for the complete tree and **`FILE_MANIFEST.txt`** for every exported file with its size in bytes.

```text
/
├── server.ts                  # Main Express + WebSocket + Vite/SPA entry point
├── index.html                 # HTML entry point
├── package.json               # Root dependencies & scripts
├── package-lock.json          # npm lockfile (bun.lock also preserved)
├── tsconfig.json              # TypeScript configuration
├── vite.config.ts             # Vite + Tailwind v4 + manualChunks config
├── Dockerfile                 # Multi-stage Node 20 Alpine production image
├── docker-compose.yml         # Docker Compose (sahar-app, postgres, optional cloudflared)
├── ecosystem.config.cjs       # PM2 single-instance 24/7 config
├── .env.example               # Safe environment variable template (no secrets)
├── .gitignore                 # Ignore rules for secrets, runtime data, caches
├── firebase-applet-config.json# Client-side Firebase web config (non-admin)
├── firebase-blueprint.json    # Firestore entity & schema definitions
├── firestore.rules            # Firestore security rules
├── metadata.json              # App metadata & capabilities
├── nginx/sahar.uz.conf        # Nginx reverse-proxy config
├── systemd/sahar-bot.service  # Systemd unit template
├── public/                    # Public runtime scripts & order alert audio
├── src/                       # Frontend screens, components, hooks, context, i18n, services, server, telegram
├── ios-native-bridge/         # Native iOS Swift Xprinter Bluetooth bridge
├── scripts/                   # ETL, audit, backup, deploy, print-agent & test scripts
├── tests/                     # Root integration test suites
├── exports/docs/              # Existing export/architecture/API/security reference docs
└── sahar-ai-2/                # Independent SAHAR AI 2.0 monorepo (unmodified)
```

---

## 3. Required Software & Versions

- **Node.js:** `>=20.x` (Node `22.24.0` verified in export environment)
- **npm:** `>=10.x` (`10.9.9` verified)
- **Optional:**
  - **Docker & Docker Compose** (for containerized deployment)
  - **PM2** (for VPS process management with `ecosystem.config.cjs`)
  - **Git** (for version control and GitHub upload)
  - **PostgreSQL 16 + pgvector & Redis 7** (only needed for `sahar-ai-2/` staging/development)
  - **Xcode** (only needed if compiling `ios-native-bridge/` on macOS)

---

## 4. Installation & Environment Setup

### Step 1: Extract & Install Dependencies
```bash
unzip Sahar-uz-Full-Project.zip -d sahar-uz
cd sahar-uz
npm ci
```
*(If `npm ci` reports lockfile drift on your platform, run `npm install`.)*

### Step 2: Configure Environment Variables
```bash
cp .env.example .env
```
Fill in your real values locally in `.env` (never commit `.env` to Git):
- `GEMINI_API_KEY` — Gemini API key for AI/OCR features
- `APP_URL` — Public URL of your deployment (e.g. `http://localhost:3000` locally)
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_MODE` (`polling` or `webhook`), `TELEGRAM_WEBAPP_URL`, `TELEGRAM_ADMIN_IDS`, `TELEGRAM_WEBHOOK_SECRET`
- `SUPER_ADMIN_ID`, `SUPER_ADMIN_LOGIN`, `SUPER_ADMIN_PASSWORD_HASH`, `AUTH_SALT`, `CUSTOMER_SESSION_SECRET`
- `INTEGRATION_VAULT_MASTER_KEY` — 32-byte key (64 hex chars or base64) for AES-256-GCM vault encryption
- Optional payment gateway flags (`PAYMENT_ENABLED`, Click, Payme, Xazna, Paynet — kept disabled by default)

See `exports/docs/ENVIRONMENT-VARS.md` for the full reference of environment variables referenced across the codebase.

### Step 3: Database Setup
- **SAHAR.UZ (Root):** Automatically initializes/loads `data/sahar_central_db.json` and connects to Cloud Firestore when configured via `firebase-applet-config.json` and credentials (`GOOGLE_APPLICATION_CREDENTIALS` or emulator `FIRESTORE_EMULATOR_HOST`).
  - To restore existing live data, copy your securely stored backup of `data/sahar_central_db.json` and `data/uploads/` into `./data/` (excluded from this archive for privacy).
  - Deploy Firestore rules with Firebase CLI if managing your own Firebase project: `firebase deploy --only firestore:rules`.
- **SAHAR AI 2.0 (`sahar-ai-2/`):** Has its own independent setup:
  ```bash
  cd sahar-ai-2
  cp .env.example .env
  npm install
  ```
  SQL migrations `0000`–`0013` are located in `sahar-ai-2/services/api/src/db/migrations/` (run only against an isolated staging/dev database after explicit review).

---

## 5. Running Locally (Frontend + Backend)

In **SAHAR.UZ**, the backend (`server.ts`) mounts Vite middleware in development and serves the compiled SPA (`dist/`) in production on **port 3000**:

```bash
# Development (serves both backend API/WebSocket and React frontend on :3000)
npm run dev

# Production build (builds Vite frontend + bundles server.ts -> dist/server.cjs)
npm run build

# Start production server
npm start

# Health check
curl http://localhost:3000/api/health
```

Other root scripts (`package.json`):
- `npm run preview` — Preview built frontend
- `npm run lint` — TypeScript check (`tsc --noEmit`) *(see `EXPORT_REPORT.md` regarding `tsconfig.json` scope)*
- `npm run clean` — Remove `dist/` and `server.js`

---

## 6. Deployment Options

1. **Docker Compose:**
   ```bash
   cp .env.example .env
   docker compose up -d --build
   ```
   Optional Cloudflare Tunnel profile: `docker compose --profile cloudflare up -d`.
2. **PM2 (Linux VPS):**
   ```bash
   npm ci && npm run build
   pm2 start ecosystem.config.cjs
   ```
   `instances: 1` is intentionally set to prevent Telegram polling `409 Conflict` errors.
3. **Nginx + Systemd:** Templates are provided in `nginx/sahar.uz.conf` and `systemd/sahar-bot.service`. Detailed VPS steps are in `exports/docs/DEPLOYMENT.md`.

---

## 7. Opening & Running in VS Code and IntelliJ IDEA

### VS Code
1. Open VS Code → **File → Open Folder…** → select the extracted `sahar-uz` folder.
2. Recommended extensions: **ESLint**, **Tailwind CSS IntelliSense**, **TypeScript Vue/React tooling** (built-in TS), **Docker**.
3. Open the integrated terminal (`` Ctrl+` `` / `` Cmd+` ``) and run:
   ```bash
   npm ci
   cp .env.example .env
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

### IntelliJ IDEA / WebStorm
1. Open IntelliJ IDEA → **Open** → select the extracted `sahar-uz` folder.
2. Wait for indexing to finish. Confirm Node.js interpreter under **Settings → Languages & Frameworks → Node.js** (`Node >=20`).
3. Create an **npm** Run Configuration:
   - `package.json`: `<project>/package.json`
   - Command: `run`
   - Scripts: `dev` (or `build` / `start`)
4. Click **Run** and open `http://localhost:3000`.

---

## 8. Uploading to GitHub

Always keep the repository **Private** and verify `.gitignore` before committing:
```bash
git init -b main
git add .
git status   # Ensure .env, data/, node_modules/, dist/, *.zip are NOT staged
git commit -m "Initial SAHAR.UZ full source import"
git remote add origin https://github.com/<your-user>/<your-private-repo>.git
git push -u origin main
```

---

## 9. Additional Documentation

- `EXPORT_REPORT.md` — Verification results, exclusions, secret scan, missing assets, and external cloud dependencies
- `PROJECT_STRUCTURE.txt` — Full directory tree of exported files
- `FILE_MANIFEST.txt` — Complete list of every exported file with byte sizes
- `exports/docs/` — Existing detailed API, database schema, deployment, backup/restore, and security audit docs
