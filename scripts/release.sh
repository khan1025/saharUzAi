#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
test -f .env || { echo '.env topilmadi'; exit 1; }
node --env-file=.env scripts/check-production.mjs
export RELEASE="${RELEASE:-$(git rev-parse --short=12 HEAD)}"
docker compose config -q
docker compose build sahar-app admin
mkdir -p logs data/backups
docker compose run --rm --no-deps --entrypoint node sahar-app -e '
const fs=require("node:fs");
for(const dir of ["data","logs","/state"])fs.accessSync(dir,fs.constants.W_OK);
const db=JSON.parse(fs.readFileSync("data/sahar_central_db.json","utf8"));
if(!db || Array.isArray(db) || !Object.keys(db).length)throw Error("Invalid database");
'
if [[ "${1:-}" == --check ]]; then
  echo 'Build va kataloglar tekshirildi. Ishchi xizmatlar o‘zgarmadi.'
  exit 0
fi
[[ "${1:-}" == --activate ]] || { echo 'Use --check or --activate'; exit 1; }
docker compose up -d --wait --wait-timeout 90 postgres
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup="data/backups/pg-$stamp.dump"
docker compose exec -T postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup.tmp"
docker compose exec -T postgres pg_restore -l < "$backup.tmp" >/dev/null
mv "$backup.tmp" "$backup"
bash scripts/backup-database.sh
gzip -t data/backups/latest_backup.json.gz
docker compose up -d --wait --wait-timeout 150 sahar-app admin
docker compose exec -T sahar-app node -e '
(async()=>{
 for(let i=0;i<45;i++){
  try{
   const r=await fetch("http://127.0.0.1:8080/actuator/health",{signal:AbortSignal.timeout(2500)});
   if(r.ok&&(await r.json()).status==="UP")return;
  }catch{}
  await new Promise(r=>setTimeout(r,2000));
 }
 process.exit(1)
})();'
echo "Release $RELEASE. Java va sayt mahalliy tekshiruvdan o‘tdi. HTTPS va botni tekshiring."
