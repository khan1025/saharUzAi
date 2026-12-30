#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo 'Sayt (3000) → Java (8080). Mahalliy serverlar va bazaning zaxira nusxasini tekshiring.'
echo 'Chek ID, kun, kanal, filial nomi va summalar alohida jadvalga yoziladi.'
read -r -p 'Sayt super_admin logini → ' SITE_LOGIN
read -r -p 'Saytga biriktirilgan Telegram ID (biriktirilmagan bo‘lsa Enter) → ' SITE_TELEGRAM_ID
export SITE_TELEGRAM_ID
read -rs -p 'Sayt paroli → ' SITE_PASSWORD;echo
read -r -p 'Java admin logini [admin] → ' JAVA_LOGIN
JAVA_LOGIN=${JAVA_LOGIN:-admin}
read -rs -p 'Java paroli → ' JAVA_PASSWORD;echo
read -r -p 'Bugundan orqaga necha kun (1–31) [2] → ' SYNC_DAYS
read -r -p 'Ombor, mahsulot, xodim ism-lavozimi va smenalarni ham saqlash uchun ha → ' SYNC_OPERATIONS
export SYNC_OPERATIONS
read -r -p 'Har 5 daqiqada takrorlash uchun ha, bir marta uchun Enter → ' SYNC_REPEAT
read -r -p 'Yozishni boshlash uchun ha deb yozing → ' confirm
[[ "$confirm" == ha ]] || exit 0
export SITE_LOGIN SITE_PASSWORD JAVA_LOGIN JAVA_PASSWORD SYNC_DAYS SYNC_REPEAT
exec node automation/sync.mjs
