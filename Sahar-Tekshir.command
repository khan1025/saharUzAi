#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/Library/PostgreSQL/17/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)'; then
  echo 'Node.js 24 yoki yangiroq versiya kerak.'; exit 1
fi
if [[ "${1:-}" == "--pg" ]];then
  export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=sahar PGUSER=sahar
  if [[ -t 0 && -z "${PGPASSWORD:-}" ]];then
    read -rs -p 'Mahalliy PostgreSQL sahar paroli (yoki .pgpass uchun Enter) → ' pass
    echo
    if [[ -n "$pass" ]];then export PGPASSWORD="$pass";fi
    unset pass
  fi
fi
exec node scripts/mac-check.mjs "$@"
