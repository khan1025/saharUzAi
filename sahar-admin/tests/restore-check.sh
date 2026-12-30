#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGDATABASE:?Specify PGDATABASE}"
dest="sahar_verify_$(openssl rand -hex 8)"
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
dump=$(bash "$(dirname "$0")/../backup.sh" "$dir")
createdb -T template0 "$dest"
trap 'dropdb "$dest"; rm -rf "$dir"' EXIT
pg_restore -e -O -x --single-transaction -d "$dest" "$dump"
psql -X -qAt -v ON_ERROR_STOP=1 -d "$dest" <<'SQL'
select 'Restored sales: '||count(*)||', amount: '||coalesce(sum(amount),0) from pos_sale;
select 'Restored shifts: '||count(*) from pos_shift;
select 'Restored campaigns: '||count(*) from owner_campaign;
SQL
for table in pos_sale pos_shift owner_campaign campaign_hold web_campaign_hold site_sales_day site_operations; do
 query="SELECT to_jsonb(t)::text AS row FROM $table t ORDER BY to_jsonb(t)::text COLLATE \"C\""
 psql -X -qAt -v ON_ERROR_STOP=1 -d "$PGDATABASE" -c "$query" >"$dir/source"
 psql -X -qAt -v ON_ERROR_STOP=1 -d "$dest" -c "$query" >"$dir/restored"
 cmp -s "$dir/source" "$dir/restored" || { echo "$table differs"; exit 1; }
done
echo "PASS · PostgreSQL dump and restore to a separate database"
