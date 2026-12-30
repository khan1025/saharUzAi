#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in pg_dump pg_restore createdb initdb pg_ctl psql node java curl openssl;do command -v "$tool" >/dev/null || { echo "Missing $tool";exit 1; };done
test -f target/sahar-admin-9.3.7.jar
dir=$(mktemp -d)
umask 077
export PGHOST=127.0.0.1 PGPORT=56543 PGDATABASE=postgres PGUSER=$(whoami)
export PGPASSWORD=$(openssl rand -hex 24)
export DB_URL=jdbc:postgresql://127.0.0.1:56543/postgres DB_USER="$PGUSER" DB_PASSWORD="$PGPASSWORD"
export JWT_SECRET=$(openssl rand -hex 32) ADMIN_PASSWORD=$(openssl rand -hex 20)
export SAHAR_CAMPAIGNS=yes SAHAR_POS_TELEGRAM=false SAHAR_LIVE=no
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
unset SPRING_APPLICATION_JSON SPRING_DATASOURCE_URL SPRING_LIQUIBASE_URL SPRING_PROFILES_ACTIVE
cleanup(){
 if [[ -n "${pid:-}" ]];then kill "$pid" 2>/dev/null || true;wait "$pid" || true;fi
 if [[ -f "$dir/db/postmaster.pid" ]];then pg_ctl -D "$dir/db" -m fast stop;fi
 rm -rf "$dir"
}
trap cleanup EXIT
printf '%s\n' "$PGPASSWORD" >"$dir/p"
initdb -D "$dir/db" --locale=C --encoding=UTF8 --auth=scram-sha-256 --pwfile="$dir/p" >/dev/null
pg_ctl -D "$dir/db" -l "$dir/log" -o "-p 56543 -c search_path=public,pg_catalog -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" start
start_server(){
java -jar target/sahar-admin-9.3.7.jar --server.port=18087 --server.address=127.0.0.1 --spring.datasource.url="$DB_URL" --sahar.pos.telegram=false >"$dir/server.log" 2>&1 &
pid=$!
for i in {1..75};do
 kill -0 "$pid" || { tail -25 "$dir/server.log";exit 1; }
 if curl -fsS http://127.0.0.1:18087/actuator/health 2>/dev/null | grep -q UP;then return 0;fi
 sleep 1
done
echo "Server startup timeout";exit 1
}
start_server
if [[ "${1:-}" == "--bridge" ]];then
 psql -X -q -v ON_ERROR_STOP=1 -v sahar_isolated_test=1 -f tests/seed.sql
 (cd ..;env -i PATH="$PATH" HOME="$dir" SAHAR_ISOLATED_BRIDGE=1 PGHOST="$PGHOST" PGPORT="$PGPORT" PGDATABASE="$PGDATABASE" PGUSER="$PGUSER" PGPASSWORD="$PGPASSWORD" ADMIN_PASSWORD="$ADMIN_PASSWORD" node --import tsx scripts/bridge-check.mjs)
 exit 0
fi
psql -X -q -v ON_ERROR_STOP=1 -f tests/reconcile.sql
psql -X -q -v ON_ERROR_STOP=1 -v sahar_isolated_test=1 -f tests/seed.sql
node tests/pos-live.mjs
psql -X -q -v ON_ERROR_STOP=1 -c 'DROP FUNCTION public.clock_timestamp()'
bash tests/restore-check.sh
export TEST_SALE_DAY=$(psql -XAt -c 'select business_day from site_sales_day limit 1')
kill -KILL "$pid"
wait "$pid" 2>/dev/null || true
unset pid
pg_ctl -D "$dir/db" -m fast stop
pg_ctl -D "$dir/db" -l "$dir/log" -o "-p 56543 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" start
start_server
node tests/restart.mjs
