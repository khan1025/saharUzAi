#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
prefix=""
if [[ ${1:-} == --stage ]];then
 prefix=${2:?Provide an empty staging directory}
 [[ "$prefix" == /* && -d "$prefix" && -z "$(ls -A "$prefix")" ]] || exit 2
elif [[ $# != 0 || $EUID != 0 || ! -d /run/systemd/system ]];then
 echo 'Linux systemd va root huquqi kerak.';exit 1
fi
test -s target/sahar-admin-9.3.7.jar
test -f automation/.env.example
app=$prefix/opt/sahar
cfg=$prefix/etc/sahar
units=$prefix/etc/systemd/system
for item in "$app" "$cfg" "$units"/sahar-{api,bot,sync,backup}.service "$units/sahar-backup.timer";do
 if [[ -e "$item" || -L "$item" ]];then echo "Mavjud fayl o‘zgarmadi · $item";exit 1;fi
done
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bash deploy/units.sh "$tmp"
systemd-analyze verify "$tmp"/*
if [[ -z "$prefix" ]];then
 for bin in pg_dump pg_restore curl openssl;do command -v "$bin" >/dev/null;done
 test -x /usr/bin/java
 PATH=/usr/local/bin:/usr/bin:/bin node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)'
 for name in api bot sync backup;do
  if getent passwd "sahar-$name" >/dev/null;then echo "sahar-$name mavjud";exit 1;fi
 done
 for name in api bot sync backup;do
  useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "sahar-$name"
 done
fi
install -d -m 755 "$app/automation" "$units"
install -d -m 700 "$cfg"
install -m 644 target/sahar-admin-9.3.7.jar "$app/server.jar"
install -m 644 backup.sh deploy/ready.sh "$app/"
for file in automation/*.mjs;do
 case "$file" in *.test.mjs|*/demo.mjs|*/sample.mjs) continue;; esac
 install -m 644 "$file" "$app/automation/"
done
install -m 644 "$tmp"/* "$units/"
umask 077
install -m 600 automation/.env.example "$cfg/bot.env"
cat >"$cfg/api.env" <<ENV
DB_URL=jdbc:postgresql://127.0.0.1:5432/sahar_test
DB_USER=sahar
DB_PASSWORD=
JWT_SECRET=$(openssl rand -hex 40)
ADMIN_PASSWORD=
SAHAR_CAMPAIGNS=no
SAHAR_POS_TELEGRAM=false
ENV
cat >"$cfg/sync.env" <<'ENV'
SITE_LOGIN=
SITE_PASSWORD=
JAVA_LOGIN=admin
JAVA_PASSWORD=
SYNC_DAYS=2
SYNC_REPEAT=ha
SYNC_OPERATIONS=yoq
ENV
cat >"$cfg/backup.env" <<'ENV'
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=sahar_test
PGUSER=sahar
PGPASSWORD=
ENV
if [[ -z "$prefix" ]];then
 install -d -o sahar-bot -g sahar-bot -m 700 /var/lib/sahar-bot
 systemctl daemon-reload
fi
echo 'Fayllar o‘rnatildi. Xizmatlar yoqilmadi. DEPLOY.md ni o‘qing.'
