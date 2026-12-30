#!/usr/bin/env bash
# ==============================================================================
# SAHAR.UZ - Production Deployment Script
# "Sahardan arzon narxlar!"
#
# Usage:
#   chmod +x scripts/deploy.sh
#   ./scripts/deploy.sh docker [--check|--activate] or pm2
# ==============================================================================

set -euo pipefail

DEPLOY_MODE="${1:-docker}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "${APP_DIR}"

echo "=========================================="
echo "🚀 SAHAR.UZ Production Deployment Starting"
echo "Mode: ${DEPLOY_MODE}"
echo "Time: $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "=========================================="

if [[ "$DEPLOY_MODE" == docker ]]; then
  exec bash scripts/release.sh "${2:---check}"
fi
[[ "$DEPLOY_MODE" == pm2 ]] || exit 1
mkdir -p data/backups logs
bash scripts/backup-database.sh
if [ "$DEPLOY_MODE" = pm2 ]; then
  echo "📦 Installing production dependencies..."
  npm ci

  echo "🔨 Building frontend and backend bundle..."
  npm run build

  echo "🔄 Reloading PM2 process ..."
  pm2 reload ecosystem.config.cjs --update-env

  echo "⏳ Waiting for service to respond on http://localhost:3000/api/health..."
  HEALTHY=0
  for i in {1..10}; do
    if curl -s -f http://localhost:3000/api/health >/dev/null 2>&1; then
      HEALTHY=1
      break
    fi
    sleep 2
  done

  if [ "${HEALTHY}" -eq 1 ]; then
    echo "✅ PM2 process is healthy and active!"
  else
    echo "❌ Health check failed after PM2 reload! Check pm2 logs sahar-bot."
    exit 1
  fi
fi

echo "=========================================="
echo "🎉 Deployment completed successfully!"
echo "=========================================="
