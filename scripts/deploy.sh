#!/usr/bin/env bash
# ==============================================================================
# SAHAR.UZ - Zero-Downtime Production Deployment Script
# "Sahardan arzon narxlar!"
#
# Usage:
#   chmod +x scripts/deploy.sh
#   ./scripts/deploy.sh [docker|pm2]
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

# 1. Ensure persistent directories exist
mkdir -p data data/backups logs

# 2. Perform safety database backup before deployment
if [ -f "scripts/backup-database.sh" ]; then
  bash scripts/backup-database.sh || echo "⚠️ Pre-deploy backup warning"
fi

if [ "${DEPLOY_MODE}" = "docker" ]; then
  echo "📦 Rebuilding Docker containers..."
  docker compose build --pull sahar-app

  echo "🔄 Performing zero-downtime container replacement..."
  docker compose up -d --remove-orphans sahar-app

  echo "⏳ Waiting for healthcheck validation (up to 45s)..."
  HEALTHY=0
  for i in {1..15}; do
    STATUS=$(docker inspect --format='{{json .State.Health.Status}}' sahar_production_bot 2>/dev/null || echo "\"unhealthy\"")
    if [ "${STATUS}" = "\"healthy\"" ]; then
      HEALTHY=1
      break
    fi
    echo "  Checking container health... (${i}/15)"
    sleep 3
  done

  if [ "${HEALTHY}" -eq 1 ]; then
    echo "✅ Container is healthy and serving requests!"
  else
    echo "❌ Container health check failed! Showing container logs:"
    docker compose logs --tail=50 sahar-app
    exit 1
  fi

elif [ "${DEPLOY_MODE}" = "pm2" ]; then
  echo "📦 Installing production dependencies..."
  npm ci

  echo "🔨 Building frontend and backend bundle..."
  npm run build

  echo "🔄 Reloading PM2 process with zero downtime..."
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
