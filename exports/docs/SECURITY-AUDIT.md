# SAHAR.UZ — Security & Hardening Audit Report

> Audit Policy: Read-only audit performed to keep the live SAHAR.UZ application untouched while identifying all risks that must be remediated before or during public VPS deployment.

## 1. High / Critical Findings & Pre-Production Remediation Plan

### Finding 1 — Open Firestore Security Rules (`firestore.rules`) [CRITICAL]
- **Location**: `firestore.rules:5` (`allow read, write: if true;`)
- **Risk**: Any internet user with the public `firebase-applet-config.json` project/database ID can read or overwrite every Firestore collection (`customers`, `orders`, `pos_employees`, `admins`, `sahar_system`).
- **Fix Before Public Launch**:
  ```
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      match /{document=**} {
        allow read, write: if false; // Backend connects via Firebase Admin SDK Service Account
      }
    }
  }
  ```
  And authenticate the VPS backend using `GOOGLE_APPLICATION_CREDENTIALS=/app/firebase-service-account.json`.

### Finding 2 — Unauthenticated Administrative, Courier, Reliability & Telegram Control Routes [CRITICAL]
Several sensitive operational routes in `server.ts` currently lack `requireSuperAdminAuth` / `requireAdminAuth` middleware in their route definitions:
- **Reliability & Database Ops**:
  - `GET /api/reliability/status`, `GET /api/reliability/backups`, `GET /api/reliability/logs` (lines 984, 1037, 1064)
  - `POST /api/reliability/simulations/run`, `POST /api/reliability/backups/create`, `POST /api/reliability/backups/restore-test` (lines 1010, 1047, 1058)
  - `GET /api/database/status`, `POST /api/database/sync`, `POST /api/database/migrate-to-firestore` (lines 1071–1088)
- **Courier & Order Assignment Mutators**:
  - `GET /api/couriers`, `GET /api/couriers/active`, `GET /api/couriers/:id` (lines 11479–11500)
  - `POST /api/couriers/:id/approve`, `POST /api/couriers/:id/suspend`, `POST /api/couriers/assign-customer` (lines 12000–12041)
  - `POST /api/orders/:id/assign-courier` (line 11520)
- **Telegram Bot Control**:
  - `POST /api/telegram/setup-webhook`, `POST /api/telegram/delete-webhook`, `POST /api/telegram/start-polling`, `POST /api/telegram/stop-polling`, `POST /api/telegram/setup-commands`, `POST /api/telegram/notify-status`, `POST /api/telegram/simulate` (lines 17007–17236)
  - `GET /api/tunnel/logs`, `POST /api/tunnel/restart` (lines 17086, 17103)
- **Fix**: Wrap reliability, database sync/migration, tunnel, and Telegram setup routes with `requireSuperAdminAuth`, and wrap courier management routes with `requireAdminAuth` / `requireRole('super_admin', 'admin', 'operator')`.

### Finding 3 — Overly Permissive CORS Policy [HIGH]
- **Location**: `server.ts:821` (`Access-Control-Allow-Origin: *`)
- **Risk**: Allows any third-party website to issue cross-origin API requests.
- **Fix**: Replace `*` with an explicit origin allowlist (`https://sahar.uz`, `https://www.sahar.uz`, and Telegram WebApp origins).

### Finding 4 — Static Salt Fallback & Dev Telegram Auth Bypass When Env Vars Missing [HIGH]
- **Location**:
  - `src/server/adminSecurity.ts:5`: `PASSWORD_SALT` falls back to `'sahar_uz_super_admin_salt_v1'` if `AUTH_SALT` is unset.
  - `src/telegram/initDataValidator.ts:132`: If `TELEGRAM_BOT_TOKEN` is empty/unset, `validateTelegramInitData()` returns `valid: true` without verifying HMAC.
- **Fix**: Always configure strong random `AUTH_SALT`, `CUSTOMER_SESSION_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, and `TELEGRAM_BOT_TOKEN` in production `.env`, and fail closed in `validateTelegramInitData` when `NODE_ENV === 'production'`.

### Finding 5 — Unescaped HTML Rendering in Bot Simulator UI [MEDIUM]
- **Location**: `src/components/telegram/TelegramBotSimulatorModal.tsx:390` (`dangerouslySetInnerHTML={{ __html: msg.text.replace(/\n/g, '<br/>') }}`)
- **Fix**: Escape HTML entities before line-break conversion or render plain text with CSS `whitespace-pre-line`.

### Finding 6 — Sensitive Backup File Permissions & Unused Postgres Credential in Legacy Compose [HIGH]
- Legacy `docker-compose.yml` contained a hardcoded fallback password `sahar_secure_pass_2026` for an unused PostgreSQL container. **Fixed in this export package**: unused PostgreSQL container and hardcoded password were removed.
- **Operational Requirement**: `data/sahar_central_db.json` contains customer PII, `pos_employees` PIN hashes, and active `admin_sessions`. NEVER store database dumps inside `public/` or Nginx-served static directories. Keep permissions `chmod 600` / `chmod 700`.

---

## 2. Dependency Vulnerability Scan (`npm audit`)

Total audited dependencies: **621** | Total vulnerabilities: **16** (Critical: **2**, High: **8**, Moderate: **5**, Low: **1**)

| Package | Severity | Fix Available | Advisory Summary |
|---|---|---|---|
| `@firebase/firestore` | **HIGH** | Yes | @grpc/grpc-js |
| `@firebase/firestore-compat` | **HIGH** | Yes | @firebase/firestore |
| `@grpc/grpc-js` | **HIGH** | Yes | @grpc/grpc-js: In certain configurations, getAuthContext can return unauthorized certificates as though they were authorized; @grpc/grpc-js: The server transmits some error messages thrown by method handlers to the client in status messages |
| `body-parser` | **HIGH** | Yes | body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body |
| `cross-spawn` | **CRITICAL** | Yes | cross-spawn: Command injection on Windows when spawning batch files |
| `fast-xml-parser` | **LOW** | Yes | fast-xml-parser: Quadratic CPU consumption scanning unterminated stop-node tags |
| `firebase` | **HIGH** | Yes | @firebase/firestore; @firebase/firestore-compat |
| `glob` | **MODERATE** | Yes | Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal; minimatch |
| `google-gax` | **MODERATE** | Yes | rimraf |
| `minimatch` | **MODERATE** | Yes | minimatch has potential denial of service via globparts amplification |
| `proxy-addr` | **CRITICAL** | Yes | proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet |
| `qs` | **MODERATE** | Yes | qs array-limit bypass via bracket-key comma parsing; qs: Denial of Service via Attacker Controlled isBuffer; qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS) |
| `rimraf` | **MODERATE** | Yes | glob |
| `sharp` | **HIGH** | Yes | sharp : Vulnerability in librsvg dependency CVE-2026-96889 |
| `source-map-js` | **HIGH** | Yes | source-map-js allows event-loop denial of service through indexed source-map section offsets |
| `vite` | **HIGH** | Yes | launch-editor: escapeCmdArgs() omits % escaping on Windows; launch-editor: Editor CLI flag misinterpretation causing arbitrary command execution for some editors; launch-editor: `fs.existsSync()` existence check can be bypassed on Windows; Vite: Cross origin script execution through Vite custom middleware; Vite: Files outside `server.fs.allow` could be served when project paths match system paths on non-Windows machine |

Recommended remediation before production launch:
```bash
npm audit fix
```
*(Run and test full build + smoke suite before `npm audit fix --force` to avoid breaking major version bumps in Vite/Express/Firebase.)*
