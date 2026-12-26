# SAHAR.UZ — Complete Environment Variables Reference

All 46 `process.env.*` variables referenced across `server.ts` and `src/` are documented below. **Zero real secret values are stored in this file.**

## Core Runtime & Domain
| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes (prod) | `development` | Set `production` on VPS to serve `dist/` instead of Vite dev middleware |
| `PORT` | Optional | `3000` | Internal HTTP/WebSocket port (Nginx proxies `443 -> 127.0.0.1:3000`) |
| `APP_URL` | Yes (prod) | Auto-detected | Canonical public URL (`https://sahar.uz`) |
| `FRONTEND_URL` | Optional | `APP_URL` | Canonical frontend base URL |
| `FORCE_SAHAR_UZ` | Recommended | `false` | Forces `https://sahar.uz` as WebApp URL when DNS is live |

## Google Gemini AI & Search
| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | Yes (AI/OCR) | — | Server-side Gemini SDK key for SAHAR AI, JARVIS, OCR & Image Studio |
| `SAHAR_DISABLE_ASYNC_EMBEDDINGS` | Optional | `false` | Disables background knowledge embedding generation |
| `CUSTOM_SEARCH_API_KEY` / `GOOGLE_SEARCH_API_KEY` | Optional | — | Google Custom Search key for automated product image finder |
| `CUSTOM_SEARCH_CX` / `GOOGLE_SEARCH_CX` | Optional | — | Programmable Search Engine ID |

## Telegram Bot & Mini App
| Variable | Required | Default | Description |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | — | Bot token from `@BotFather` for `@saharUz_bot` |
| `TELEGRAM_MODE` | Yes | `polling` | `webhook` (VPS HTTPS recommended) or `polling` |
| `TELEGRAM_WEBHOOK_URL` | If webhook | — | Full HTTPS endpoint `https://sahar.uz/api/telegram/webhook` |
| `TELEGRAM_WEBHOOK_SECRET` | Strongly Rec. | — | Verified against `X-Telegram-Bot-Api-Secret-Token` header |
| `TELEGRAM_WEBAPP_URL` | Yes | — | Public HTTPS URL for Mini App button (`https://sahar.uz`) |
| `CUSTOM_WEBAPP_URL` / `WEBAPP_URL` | Optional | — | Override fallback Mini App URL |
| `TELEGRAM_ADMIN_IDS` | Optional | — | Comma-separated numeric Telegram IDs for admin notifications |
| `DEBUG_TELEGRAM` | Optional | `false` | Enables verbose Telegram bot debug logs |

## Authentication, Super Admin & Print Bridge
| Variable | Required | Default | Description |
|---|---|---|---|
| `SUPER_ADMIN_ID` | Yes | — | Authoritative numeric Telegram ID of Super Admin |
| `SUPER_ADMIN_TELEGRAM_ID` | Legacy alias | — | Fallback alias for `SUPER_ADMIN_ID` |
| `SUPER_ADMIN_TELEGRAM_USERNAME` | Optional | — | Telegram username display metadata (never sole auth!) |
| `SUPER_ADMIN_LOGIN` | Yes (Web login) | — | Login identifier for Admin web modal |
| `SUPER_ADMIN_PASSWORD_HASH` | Yes (Web login) | — | 64-char PBKDF2 SHA-256 hex hash derived with `AUTH_SALT` |
| `AUTH_SALT` | **Critical** | Static fallback | Cryptographic salt for password & PIN hashing (set 32+ byte random hex!) |
| `CUSTOMER_SESSION_SECRET` | **Critical** | Stored/random | HMAC signing secret for `sahar_cust_v1` customer tokens |
| `PRINT_AGENT_TOKEN` | If printing | — | Bearer token for `scripts/print-agent/sahar-print-agent.js` |

## Cloud Firestore & Tunnel
| Variable | Required | Default | Description |
|---|---|---|---|
| `GOOGLE_APPLICATION_CREDENTIALS` | External VPS Firestore | — | Path to GCP Service Account JSON for `firebase-admin` |
| `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` | Optional | — | Informational GCP service account identifier |
| `DISABLE_TUNNEL` | Yes on VPS | `false` | Set `true` on VPS behind Nginx so `cloudflared` tunnel isn't spawned |
| `ENABLE_DEV_TUNNEL` / `CLOUDFLARE_TUNNEL_TOKEN` / `TUNNEL_TOKEN` / `TUNNEL_WEBAPP_URL` | Dev only | — | Cloudflare quick/named tunnel controls for AI Studio preview |

## Payment Gateways (Currently Disabled / Optional)
`PAYMENT_ENV`, `PAYMENT_ENABLED`, `CLICK_ENABLED`, `CLICK_MERCHANT_ID`, `CLICK_SERVICE_ID`, `CLICK_SECRET_KEY`, `PAYME_ENABLED`, `PAYME_MERCHANT_ID`, `PAYME_KEY`, `XAZNA_ENABLED`, `XAZNA_MERCHANT_ID`, `XAZNA_USERNAME`, `XAZNA_PASSWORD`, `PAYNET_ENABLED`, `PAYNET_MERCHANT_ID`, `PAYNET_SECRET`.
