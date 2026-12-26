#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="${1:-}"
if [ -z "$BACKUP_FILE" ]; then
  BACKUP_FILE=$(ls -t data/backups/pre-multibranch-*.json 2>/dev/null | head -n 1 || true)
fi

if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "Xato: pre-multibranch backup fayli topilmadi (data/backups/pre-multibranch-*.json)." >&2
  exit 1
fi

if [ ! -f "data/sahar_central_db.json" ]; then
  echo "Xato: joriy data/sahar_central_db.json fayli topilmadi." >&2
  exit 1
fi

TS=$(date +%Y%m%d_%H%M%S)
SAFETY_COPY="data/backups/pre-rollback-${TS}.json"
cp "data/sahar_central_db.json" "$SAFETY_COPY"
TMP_TARGET="data/sahar_central_db.json.rollback.tmp.${TS}"
cp "$BACKUP_FILE" "$TMP_TARGET"
mv "$TMP_TARGET" "data/sahar_central_db.json"

echo "Muvaffaqiyatli tiklandi: $BACKUP_FILE -> data/sahar_central_db.json"
echo "Oldingi holat zaxirasi: $SAFETY_COPY"
