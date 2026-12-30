#!/bin/bash
set -euo pipefail
dest=${1:?Specify output directory}
mkdir -p "$dest"
unit(){
 local name=$1 command=$2 dependency=$3 spec=$4
 cat >"$dest/sahar-$name.service" <<UNIT
[Unit]
Description=Sahar $name
After=network-online.target $dependency
Wants=network-online.target $dependency
StartLimitIntervalSec=300
StartLimitBurst=6

[Service]
User=sahar-$name
Group=sahar-$name
WorkingDirectory=/opt/sahar
EnvironmentFile=/etc/sahar/$name.env
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
CapabilityBoundingSet=
StateDirectory=sahar-$name
StateDirectoryMode=0700
TimeoutStartSec=150
$spec
ExecStart=$command

[Install]
WantedBy=multi-user.target
UNIT
}
unit api '/usr/bin/java -jar /opt/sahar/server.jar --server.address=127.0.0.1 --server.port=8080' 'postgresql.service' 'Restart=on-failure
RestartSec=15
ExecStartPost=/bin/bash /opt/sahar/ready.sh'
unit bot '/usr/bin/env node /opt/sahar/automation/owner.mjs' 'sahar-api.service' 'Environment=SAHAR_STATE_DIR=/var/lib/sahar-bot
Restart=on-failure
RestartSec=30
ExecStartPre=/bin/bash /opt/sahar/ready.sh'
unit sync '/usr/bin/env node /opt/sahar/automation/sync.mjs' 'sahar-api.service' 'Restart=on-failure
RestartSec=60
ExecStartPre=/bin/bash /opt/sahar/ready.sh'
unit backup '/bin/bash /opt/sahar/backup.sh /var/lib/sahar-backup' 'postgresql.service' 'Type=oneshot
TimeoutStartSec=3600'
cat >"$dest/sahar-backup.timer" <<'UNIT'
[Unit]
Description=Sahar nightly PostgreSQL backup
[Timer]
OnCalendar=*-*-* 03:15:00 Asia/Tashkent
Persistent=true
Unit=sahar-backup.service
[Install]
WantedBy=timers.target
UNIT
