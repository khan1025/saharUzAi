# SAHAR.UZ — Complete Ubuntu 24.04 LTS VPS Migration & Deployment Guide

## 1. Server Requirements

- **OS**: Ubuntu 24.04 LTS (64-bit x86_64 or arm64)
- **RAM**: Minimum 2 GB (4 GB recommended for Gemini OCR + Sharp image optimization + TypeScript builds)
- **CPU**: 2 vCPU recommended
- **Disk**: 20 GB+ SSD (persistent storage for `data/sahar_central_db.json`, backups, and uploads)
- **Runtime**:
  - **Option A (Recommended)**: Docker Engine + Docker Compose v2 (`node:22-alpine` container included)
  - **Option B (Bare-metal)**: Node.js 22 LTS + PM2 (`ecosystem.config.cjs`) or `systemd/sahar-bot.service`
- **Network / DNS**: Public IPv4, Domain `sahar.uz` pointing to VPS IP, Ports `80/tcp`, `443/tcp`, `22/tcp`

---

## 2. Server Preparation & Security Baseline

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git unzip nginx certbot python3-certbot-nginx ufw jq

# Configure UFW firewall (NEVER expose port 3000 directly to public internet)
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
```

---

## 3. Upload & Unpack Export Archive

```bash
sudo mkdir -p /var/www/sahar-app
sudo chown -R $USER:$USER /var/www/sahar-app
cd /var/www/sahar-app

# Upload ZIP via scp from your workstation:
# scp SAHAR-UZ-FULL-EXPORT.zip user@YOUR_VPS_IP:/var/www/sahar-app/

unzip SAHAR-UZ-FULL-EXPORT.zip
chmod 700 /var/www/sahar-app/data
```

---

## 4. Environment Configuration (`.env`)

Create `.env` from `.env.example` and populate secrets securely:

```bash
cp .env.example .env
chmod 600 .env
# Generate strong cryptographic secrets:
openssl rand -hex 32   # Use unique outputs for AUTH_SALT, CUSTOMER_SESSION_SECRET, TELEGRAM_WEBHOOK_SECRET, PRINT_AGENT_TOKEN
nano .env
```

Required production settings:
- `NODE_ENV=production`
- `PORT=3000`
- `APP_URL=https://sahar.uz`
- `GEMINI_API_KEY=...`
- `TELEGRAM_BOT_TOKEN=...`
- `TELEGRAM_MODE=webhook` (recommended on VPS behind HTTPS; `polling` also supported on single instance)
- `TELEGRAM_WEBHOOK_URL=https://sahar.uz/api/telegram/webhook`
- `TELEGRAM_WEBAPP_URL=https://sahar.uz`
- `TELEGRAM_WEBHOOK_SECRET=<random-hex>`
- `SUPER_ADMIN_ID=<your-numeric-telegram-id>`
- `SUPER_ADMIN_LOGIN=<login>` and `SUPER_ADMIN_PASSWORD_HASH=<pbkdf2-sha256-hex>`
- `AUTH_SALT=<random-hex>`
- `CUSTOMER_SESSION_SECRET=<random-hex>`
- `DISABLE_TUNNEL=true` (Important: prevents spawning dev Cloudflare tunnel inside VPS)

### Generating `SUPER_ADMIN_PASSWORD_HASH`
```bash
node -e '
const crypto = require("crypto");
const password = process.argv[1];
const salt = process.argv[2];
console.log(crypto.pbkdf2Sync(password, salt, 10000, 32, "sha256").toString("hex"));
' "YOUR_STRONG_PASSWORD" "YOUR_AUTH_SALT_FROM_ENV"
```

---

## 5. Option A: Deploy with Docker Compose (Recommended)

Install Docker Engine if not installed:
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Verify `data/sahar_central_db.json` exists before starting:
```bash
ls -lh data/sahar_central_db.json
cp -n backup/database/sahar_central_db.json data/sahar_central_db.json
```

Build and start:
```bash
docker compose up -d --build
docker compose logs -f sahar-app
```

Verify health:
```bash
curl -fsS http://127.0.0.1:3000/api/health | jq .
```

---

## 6. Option B: Deploy Bare-Metal with Node.js 22 + PM2

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

npm ci
npm run build
mkdir -p logs data/backups data/uploads/invoices data/uploads/branches data/uploads/products

# Note: Load .env into PM2 or export via dotenv (server.ts imports dotenv or env vars)
set -a && source .env && set +a
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

---

## 7. Nginx Reverse Proxy + SSL/HTTPS (Let's Encrypt)

```bash
# Before Certbot obtains SSL certs, comment out ssl_certificate lines or obtain cert standalone/webroot first:
sudo mkdir -p /var/www/certbot
sudo certbot certonly --nginx -d sahar.uz -d www.sahar.uz

sudo cp nginx/sahar.uz.conf /etc/nginx/sites-available/sahar.uz
sudo ln -sf /etc/nginx/sites-available/sahar.uz /etc/nginx/sites-enabled/sahar.uz
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Certbot auto-renewal test:
```bash
sudo certbot renew --dry-run
```

---

## 8. Cloud Firestore Dual-Sync on External VPS (Optional)

In Google AI Studio / Cloud Run, `firebase-admin` authenticates automatically via GCP IAM ADC, or falls back to Web SDK.  
On an external VPS:
1. Download a Firebase Service Account key JSON from GCP Console (`gen-lang-client-0121507471`) with `Cloud Datastore User` role.
2. Save it outside the webroot at `/var/www/sahar-app/firebase-service-account.json` (`chmod 600`).
3. Set `GOOGLE_APPLICATION_CREDENTIALS=/app/firebase-service-account.json` (Docker) or the host path (PM2), and uncomment the volume mount in `docker-compose.yml`.
4. **CRITICAL**: Lock down `firestore.rules` to deny public internet access once Admin SDK is active (see `SECURITY-AUDIT.md`).

---

## 9. Post-Deployment Verification Checklist

1. `curl -f https://sahar.uz/api/health` returns `"status":"ok"`, `productsCount: 712`, `posEmployeesCount: 4`, `branchesCount: 2`.
2. Open `https://sahar.uz` in browser: verify storefront catalog loads and `/assets/sounds/sahar-new-order.mp3` responds HTTP 200.
3. Verify Telegram Bot `@saharUz_bot`:
   - `/start` opens Mini App pointing to `https://sahar.uz`.
   - Confirm webhook info via Telegram API: `https://api.telegram.org/bot<TOKEN>/getWebhookInfo`.
4. Verify Admin Engine & Super Admin sign-in using configured credentials.
5. Verify POS Employee PIN sign-in shows all 4 employees assigned to their respective branches (`SAHAR.UZ` & `SAHAR.UZ BR-2`).
6. Test container restart persistence:
   ```bash
   docker compose restart sahar-app
   curl -s http://127.0.0.1:3000/api/health | jq '.databaseDetails | {productsCount, branchesCount, posEmployeesCount, ordersCount}'
   ```

---

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `502 Bad Gateway` in Nginx | Container starting or crashed on port 3000 | Check `docker compose logs --tail=100 sahar-app` |
| Telegram Webhook 409 Conflict | Webhook registered while `TELEGRAM_MODE=polling` or two instances running | Ensure `instances: 1` in PM2 and match `TELEGRAM_MODE` |
| `EACCES` writing `data/sahar_central_db.json` | Host directory permissions mismatch | Ensure UID inside container owns `./data` or `chmod -R u+rwX ./data` |
| Large waybill photo upload HTTP 413 | Proxy body limit smaller than Express 50MB limit | Confirm `client_max_body_size 50M;` in `nginx/sahar.uz.conf` |
| Firestore `PERMISSION_DENIED` on VPS | Missing GCP ADC outside Cloud Run | Mount `firebase-service-account.json` + set `GOOGLE_APPLICATION_CREDENTIALS` |
