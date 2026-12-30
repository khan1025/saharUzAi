#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/Library/PostgreSQL/17/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "SAHAR · Vaqtinchalik bazada sinov. Telegramga xabar yuborilmaydi."
( cd automation; node --test *.test.mjs )
bash tests/run-isolated.sh
echo "Sinov yakunlandi. Do‘kon bazasi o‘zgartirilmadi."
