# SAHAR.UZ — Missing Components, Gaps & Migration Blockers Audit

Honest verification report documenting every discrepancy, missing file, or operational prerequisite discovered during the export audit:

## 1. Missing Media Files Referenced in Database / Code (8 + 1 files)

1. **8 Inbound Waybill/Nakladnoy Photos Missing on Disk**:
   - `inbound_receipts` in `data/sahar_central_db.json` references 8 files under `/api/uploads/invoices/`:
     - `/api/uploads/invoices/inv_1792479979889_d8sfu.jpg` (Receipt `rec-1792479979925`)
     - `/api/uploads/invoices/inv_1792567739401_77kga.jpg` (Receipt `rec-1792567739563`)
     - `/api/uploads/invoices/inv_1792567944397_kf00l.jpg` (Receipt `rec-1792567944487`)
     - `/api/uploads/invoices/inv_1792568011050_sz4kk.jpg` (Receipt `rec-1792568011232`)
     - `/api/uploads/invoices/inv_1792832092375_05vi0.jpg` (Receipt `rec-1792832092774`)
     - `/api/uploads/invoices/inv_1792836545035_p2e26.jpg` (Receipt `rec-1792836545317`)
     - `/api/uploads/invoices/inv_1793086010734_82u4a.jpg` (Receipt `rec-1793086010962`)
     - `/api/uploads/invoices/inv_1793164825694_a8257.jpg` (Receipt `rec-1793164826002`)
   - **Status**: `data/uploads/invoices/` does not exist on disk in the live AI Studio container (only `data/uploads/branches/` and `data/uploads/products/` exist). Historical rolling backups were also checked — invoice images were not persisted outside ephemeral storage prior to recovery.
   - **Impact**: Receipt metadata and inventory batches are 100% intact; only the 8 historical scanned paper invoice JPEGs return 404 unless recovered externally (e.g., Telegram chat history or original phone photos).

2. **Missing Default Product Placeholder Image**:
   - `src/services/database.ts:18654` falls back to `/assets/placeholder-product.png`, and 4 product references point to it, but `public/assets/placeholder-product.png` is missing on disk.
   - **Action**: Add a lightweight branded `placeholder-product.png` into `public/assets/` on your server (712 active products use verified HTTPS URLs or WebP files).

## 2. Excluded Non-Runtime Assets

- `public/assets/aistudio/` contains **78 files (~69 MB)** of chat conversation screenshot uploads from AI Studio development sessions. A full scan of `src/`, `server.ts`, and `data/sahar_central_db.json` confirmed **zero runtime references** to `public/assets/aistudio/`. They are excluded from `SAHAR-UZ-FULL-EXPORT.zip` to keep bundles clean, and preserved inside `SAHAR-UZ-HISTORICAL-BACKUPS.zip`.

## 3. Environment Secrets Not Exportable (By Security Design)

- AI Studio Secrets (`GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `SUPER_ADMIN_ID`, `SUPER_ADMIN_LOGIN`, `SUPER_ADMIN_PASSWORD_HASH`, `AUTH_SALT`, `CUSTOMER_SESSION_SECRET`, `PRINT_AGENT_TOKEN`) are injected only into the runtime environment and are intentionally **never** written into files or this export. You must populate `.env` on your VPS from your secure password manager / BotFather / Google AI Studio Console.

## 4. Infrastructure & Lockfile Fixes Applied in Export Package

1. **Missing `package-lock.json`**: Original workspace contained only `bun.lock`, causing `Dockerfile` (`npm ci`) to fail. Generated verified `package-lock.json` inside this export package.
2. **Unused PostgreSQL Container Removed**: Original `docker-compose.yml` started an unused `postgres:16-alpine` service with a hardcoded default password. Removed in this export to match actual Durable JSON + Cloud Firestore architecture.
3. **Node 22 LTS Alignment**: Updated `Dockerfile` from `node:20-alpine` to `node:22-alpine` to match `@firebase/*` engine constraints and runtime `v22.23.5`.
4. **Missing `public/` & `assets/` in Dockerfile**: Added `COPY` directives for `public/`, `assets/`, `src/data/`, and `firebase-applet-config.json`.
5. **External VPS Firestore Credentials**: Outside GCP Cloud Run, `firebase-admin` requires a Firebase Service Account JSON (`GOOGLE_APPLICATION_CREDENTIALS`) and `firestore.rules` must be locked down from `allow read, write: if true;`.
