#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export PATH="/Library/PostgreSQL/17/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
for b in java psql pg_dump pg_restore openssl;do command -v "$b" >/dev/null || { echo "$b topilmadi. SERVER.md ni tekshiring.";exit 1; };done
test -f target/sahar-admin-9.3.7.jar || { echo "Avval mvn package bajaring.";exit 1; }
echo 'Sahar Java · Mahalliy PostgreSQL. Avval alohida sinov bazasini tanlang.'
read -r -p 'Baza nomi [sahar_test] → ' name
name=${name:-sahar_test}
[[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ ]] || { echo 'Baza nomini tekshiring.';exit 1; }
read -r -p 'PostgreSQL foydalanuvchisi [sahar] → ' username
username=${username:-sahar}
read -r -p 'PostgreSQL porti [5432] → ' port
port=${port:-5432}
[[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || exit 1
read -rs -p 'PostgreSQL paroli → ' password;echo
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER="$username" PGDATABASE="$name" PGPASSWORD="$password"
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS SPRING_APPLICATION_JSON SPRING_PROFILES_ACTIVE SPRING_LIQUIBASE_URL SPRING_DATASOURCE_URL
psql -w -X -Atq -v ON_ERROR_STOP=1 -c 'select current_database()' | grep -Fxq "$name" || { echo 'Bazaga ulanib bo‘lmadi.';exit 1; }
read -rs -p 'Sahar admin paroli (12–72 bayt) → ' admin;echo
bytes=$(printf '%s' "$admin" | wc -c)
[[ "$bytes" -ge 12 && "$bytes" -le 72 ]] || { echo 'Parol uzunligini tekshiring.';exit 1; }
read -r -p "Zaxiradan so‘ng $name bazasini Liquibase bilan yangilash uchun ha → " answer
[[ "$answer" == ha ]] || exit 0
echo 'Zaxira fayli'
bash backup.sh "$HOME/SaharBackups"
export DB_URL="jdbc:postgresql://127.0.0.1:$port/$name" DB_USER="$username" DB_PASSWORD="$password" ADMIN_PASSWORD="$admin"
unset PGPASSWORD
JWT_SECRET=$(openssl rand -hex 32)
export JWT_SECRET SAHAR_CAMPAIGNS=no SAHAR_POS_TELEGRAM=false
echo 'Server ishga tushgach http://127.0.0.1:8080 ni oching. To‘xtatish uchun Ctrl+C.'
exec java -jar target/sahar-admin-9.3.7.jar --server.address=127.0.0.1 --server.port=8080 --spring.datasource.url="$DB_URL"
