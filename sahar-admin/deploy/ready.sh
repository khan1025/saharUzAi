#!/bin/bash
set -eu
for i in {1..60};do
 if curl -fsS --noproxy '*' --max-time 1 http://127.0.0.1:8080/actuator/health 2>/dev/null | grep -q '"UP"';then exit 0;fi
 sleep 1
done
echo "Sahar serveri tayyor emas." >&2
exit 1
