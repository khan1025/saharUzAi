# SAHAR.UZ — Backup, Verification & Disaster Recovery Guide

## 1. What Is Backed Up in This Export

| Component | Location in Export | Verification |
|---|---|---|
| Authoritative Runtime DB | `backup/database/sahar_central_db.json` | SHA-256: `32187d4725cf4b882fb916c4f5b24b7f070fab60b5d5ccbb853acd051f3c0ac4` |
| Rolling Snapshot Copy | `backup/database/sahar_central_db_latest_backup.json` | Verified JSON, 6.81 MiB |
| Cloud Firestore Full Snapshot | `backup/database/firestore_export.json` | 19 collections, SHA-256: `508cbad86c1694320fa96b6f51ae75acf2c296773b2059bf73efd64f05c4a4a4` |
| Portable Per-Collection Dumps | `backup/database/collections/*.jsonl` & `*.json` | One NDJSON record per line for ETL/inspection |
| Uploaded Media & Branch Assets | `backup/storage/uploads/` | 16 total runtime/media files verified |
| Static Audio & WebApp Assets | `backup/storage/public_runtime/` | MP3/OGG/WAV alerts, `telegram-web-app.js`, `sahar-print-bridge.js` |

## 2. Verify Export Integrity Before Restoring

```bash
cd backup/database
sha256sum -c sahar_central_db.json.sha256
sha256sum -c firestore_export.json.sha256
```

## 3. Restore Database & Media on New VPS

Using the included verified restore script:

```bash
cd /var/www/sahar-app

# Stop app cleanly first so in-memory DB flushes cleanly
docker compose stop sahar-app   # or: pm2 stop sahar-bot

# Run restore (automatically creates a pre-restore safety snapshot first!)
./scripts/restore-database.sh backup/database/sahar_central_db.json

# Restore uploaded media
cp -a backup/storage/uploads/* data/uploads/

# Start app
docker compose up -d sahar-app   # or: pm2 start sahar-bot
```

## 4. Automated VPS Backup Cron Schedule

Install on the Ubuntu host to create compressed, SHA-256 verified snapshots of BOTH `sahar_central_db.json` and `data/uploads/` every 6 hours (with 30-day retention):

```bash
crontab -e
```
Add:
```cron
0 */6 * * * /var/www/sahar-app/scripts/backup-database.sh >> /var/www/sahar-app/logs/cron-backup.log 2>&1
```

Recommended off-site replication: Sync `/var/www/sahar-app/data/backups/*.gz*` nightly to encrypted object storage (S3/Backblaze B2/BorgBackup) using `rclone` or `restic`.
