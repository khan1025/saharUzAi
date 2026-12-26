#!/usr/bin/env bash
# ==============================================================================
# SAHAR.UZ - Automated Production Database Backup Script
# "Sahardan arzon narxlar!"
#
# Usage:
#   chmod +x scripts/backup-database.sh
#   ./scripts/backup-database.sh
#
# Crontab schedule (run every 6 hours):
#   0 */6 * * * /var/www/sahar-app/scripts/backup-database.sh >> /var/www/sahar-app/logs/cron-backup.log 2>&1
# ==============================================================================

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${APP_DIR}/data"
BACKUP_DIR="${DATA_DIR}/backups"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"
BACKUP_FILENAME="sahar_db_snapshot_${TIMESTAMP}.json.gz"
BACKUP_FILE="${BACKUP_DIR}/${BACKUP_FILENAME}"
SOURCE_DB="${DATA_DIR}/sahar_central_db.json"

mkdir -p "${BACKUP_DIR}"
mkdir -p "${APP_DIR}/logs"

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [SAHAR-BACKUP] Starting database backup..."

if [ ! -f "${SOURCE_DB}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [SAHAR-BACKUP] ⚠️ Source database file not found at ${SOURCE_DB}. Skipping."
  exit 0
fi

# Verify source file is valid JSON before backing up
if command -v jq >/dev/null 2>&1; then
  if ! jq empty "${SOURCE_DB}" >/dev/null 2>&1; then
    echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [SAHAR-BACKUP] ❌ Corrupted JSON detected in source file! Aborting backup to avoid overwriting good copies."
    exit 1
  fi
fi

# Create compressed gzip backup
gzip -c "${SOURCE_DB}" > "${BACKUP_FILE}"

# Generate SHA256 checksum
sha256sum "${BACKUP_FILE}" > "${BACKUP_FILE}.sha256"

# Create symlink/copy of latest
cp -f "${BACKUP_FILE}" "${BACKUP_DIR}/latest_backup.json.gz"
cp -f "${BACKUP_FILE}.sha256" "${BACKUP_DIR}/latest_backup.json.gz.sha256"

BACKUP_SIZE="$(du -h "${BACKUP_FILE}" | cut -f1)"
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [SAHAR-BACKUP] ✅ Backup created: ${BACKUP_FILENAME} (${BACKUP_SIZE})"

# Retention policy: Prune backups older than 30 days
find "${BACKUP_DIR}" -name "sahar_db_snapshot_*.json.gz*" -type f -mtime +30 -delete
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [SAHAR-BACKUP] Retention policy applied (older than 30 days pruned)."
