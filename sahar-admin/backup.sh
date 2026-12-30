#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGDATABASE:?PGDATABASE ni belgilang}"
: "${1:?Zaxira papkasini belgilang}"
mkdir -p "$1"
file=$(mktemp "$1/sahar-$(date +%Y%m%d-%H%M%S)-XXXXXX")
trap 'rm -f "$file"' EXIT
pg_dump -Fc --no-acl --no-owner -f "$file" "$PGDATABASE"
pg_restore --list "$file" >/dev/null
mv "$file" "$file.dump"
printf '%s\n' "$file.dump"
