#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
bash deploy/install.sh --stage "$dir"
for item in api bot sync backup;do
 test "$(stat -c %a "$dir/etc/sahar/$item.env")" = 600
done
test ! -f "$dir/opt/sahar/automation/.owner.json"
grep -Fxq SAHAR_LIVE=no "$dir/etc/sahar/bot.env"
cmp target/sahar-admin-9.3.7.jar "$dir/opt/sahar/server.jar"
node --input-type=module -e "import '$dir/opt/sahar/automation/owner.mjs';import '$dir/opt/sahar/automation/sync.mjs'"
echo 'PASS · systemd verify, isolated deploy files, private config, imports and inactive live mode'
