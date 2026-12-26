# SAHAR.UZ — Export Verification Report

**Archive Name:** `Sahar-uz-Full-Project.zip`  
**Archive Location in Workspace:** `exports/Sahar-uz-Full-Project.zip` *(stored outside `public/` so source code is never exposed over HTTP)*  
**Export Date:** 2026-12-25  
**Source Integrity:** Zero existing source, config, migration, or asset files were modified or deleted.

---

## 1. Export Verification Summary

| Check | Result | Notes |
| --- | --- | --- |
| Production build (`npm run build` / `compile_applet`) | **PASS** | Vite frontend build + `esbuild` bundle (`dist/server.cjs`) succeeded cleanly |
| Root TypeScript check (`npm run lint` / `tsc --noEmit`) | **TIMED OUT** | Root `tsconfig.json` has no `exclude` list, causing `tsc --noEmit` to exceed the container command deadline |
| Local relative import scan (`src/` & `server.ts`) | **PASS** | **0** missing local imports found |
| Local static asset reference scan | **2 items noted** | See Section 3 below |
| Secret & credential pattern scan | **1 expected public config** | `firebase-applet-config.json` contains a public client-side Firebase Web API key; **0** private keys, PATs, OpenAI keys, Telegram bot tokens, or AWS keys found |
| Runtime DB & PII exclusion | **VERIFIED** | `data/`, `src/data/centralDbFallback.json`, `public/assets/aistudio/`, `node_modules/`, `dist/`, `bin/`, and `*.zip` strictly excluded |
| Existing `sahar-ai-2/` monorepo | **INCLUDED** | All 267 source, IaC, migration (`0000`–`0013`), test, and doc files preserved intact |

*Note on automated tests:* Root `tests/` contains 8 integration test files (`admin-profile-restore`, `branch-control-center`, `hq-control-center`, `integration-center`, `multi-branch`, `pos-unified`, `sahar-ai`, `super-admin-identity`) which were preserved untouched and **not** executed against live Firestore/runtime data during this read-only export. In the nested `sahar-ai-2/` sub-project, earlier in this session all 161/161 API tests, typecheck, build, and static validators passed offline.

---

## 2. Intentionally Excluded Files & Directories

Only generated dependencies, build outputs, caches, internal platform files, real secrets, runtime databases/PII, and archives were excluded:

| Excluded Path / Pattern | Reason |
| --- | --- |
| `node_modules/` (root & nested) | Regenerated via `npm ci` / `npm install` |
| `dist/`, `build/`, `coverage/`, `logs/`, `tmp/`, `sandbox-work/` | Regenerated build outputs, logs, and temp caches |
| `bin/` (`cloudflared` 32 MB binary) | Platform binary, reinstallable separately |
| `.git/`, `.aistudio/` | VCS and AI Studio internal metadata |
| `public/assets/aistudio/` | Chat screenshot attachments (not app assets) |
| `data/` (`sahar_central_db.json`, `data/backups/*`, `data/uploads/*`) | Live runtime database, backups, and uploaded user/product media (excluded for privacy/PII safety) |
| `src/data/centralDbFallback.json` (and any `centralDbFallback.json.*`) | 5.8 MB runtime JSON fallback DB snapshot (gitignored in `.gitignore`) |
| `.env`, `.env.local`, `.env.staging` (if present) | Secret credentials — safe `.env.example` and `sahar-ai-2/.env.staging.example` templates are included |
| `*.pem`, `*.key`, `*.p12`, `*serviceAccount*.json`, `*firebase-adminsdk*.json`, `*.tfstate*`, `*.tfvars`, `*.bak*`, `*.tmp`, `*.log`, `*.zip`, `*.tar*`, `*.tgz`, `*.gz` | Sensitive keys, Terraform state, backups, temp files, and archives (including preventing self-nesting of `Sahar-uz-Full-Project.zip`) |

---

## 3. Static Asset & Secret Scan Details

### Asset Reference Findings
1. `src/services/database.ts` → `/assets/placeholder-product.png`: **Missing local file** in `public/assets/` (add your own placeholder PNG locally if desired).
2. `server.ts` → `/assets/sounds`: **Not missing** — this is the directory path served for audio alerts; the actual files (`sahar-new-order.mp3`, `sahar-new-order.ogg`, `sahar-new-order.wav`) are all included under `public/assets/sounds/`.

### Secret Scan Finding
- `firebase-applet-config.json`: Matched `google_api_key` pattern. This is Firebase's standard **public client-side Web API key** required by the browser SDK (`firebase/app`). It is **not** a service account private key or admin credential. Access control is enforced by `firestore.rules`.

No private keys, GitHub tokens, Telegram bot tokens, OpenAI keys, or AWS credentials were found in any exported file.

---

## 4. Items That Cannot Be Exported Automatically

The following live/external items exist outside source code and must be configured or backed up separately:

1. **AI Studio Secrets & Environment Variables:** Real values for `GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `SUPER_ADMIN_PASSWORD_HASH`, `AUTH_SALT`, `CUSTOMER_SESSION_SECRET`, `INTEGRATION_VAULT_MASTER_KEY`, payment credentials, etc. Configure locally using `.env.example`.
2. **Cloud Firestore Live Data & Firebase Auth Users:** Hosted inside Firebase (`firebase-applet-config.json` identifies the project). Export/migrate separately via Firebase Console or `gcloud firestore export` if needed.
3. **Runtime Local Database & Uploads (`data/`):** `data/sahar_central_db.json`, `data/backups/`, and `data/uploads/` (product/invoice/branch images) were intentionally excluded from the source archive for PII safety. Back them up separately over encrypted channels.
4. **Live External Services:** Telegram Bot (`@saharUz_bot` webhook/polling), Cloud Run hosting, DNS (`sahar.uz`), Cloudflare Tunnel token, payment gateway merchant accounts (Click, Payme, Xazna, Paynet), and physical Xprinter Bluetooth/USB hardware.
5. **Independent Staging Cloud Resources for `sahar-ai-2/`:** PostgreSQL 16 + `pgvector`, Redis 7, GCS bucket, ClamAV, Secret Manager, and staging Firebase are defined as IaC templates only and are not provisioned.
6. **Direct Browser Download Inside AI Studio Chat:** This AI Studio agent container cannot attach a direct HTTP download link for `exports/Sahar-uz-Full-Project.zip` without exposing proprietary source code publicly via `public/` (which is avoided for security).

---

## 5. How to Download the Complete Project

Because Google AI Studio mobile UI hides the code/export toolbar, use one of these safe methods:

1. **Recommended — Private GitHub Sync → Download ZIP:**
   - Open AI Studio → **`⚙️` → `GitHub`** → sync this workspace to a **Private** repository (e.g., `khan1025/sahar-ai-2-staging`).
   - Open that private repository on GitHub (works on both mobile and desktop) → tap **`Code` → `Download ZIP`**.
   - Every exported file (including `README.md`, `PROJECT_STRUCTURE.txt`, `FILE_MANIFEST.txt`, `EXPORT_REPORT.md`, and `exports/docs/`) will be included cleanly (`.gitignore` automatically excludes `node_modules/`, `dist/`, `data/`, secrets, and `*.zip`).
2. **Desktop Browser:**
   - Open `aistudio.google.com` on a computer browser (or enable **Request Desktop Website** in Safari) to access the desktop code/export controls.

---

## 6. Archive Manifest Summary

See **`FILE_MANIFEST.txt`** for the complete per-file list and byte sizes, and **`PROJECT_STRUCTURE.txt`** for the full directory hierarchy.
