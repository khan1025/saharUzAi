#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)' 2>/dev/null; then
 echo 'Node.js 24 yoki yangiroq versiya kerak.'; exit 1
fi
read -r -p 'Manba 1 — Java 8080, 2 — saharUzAi sayti 3000 [1] → ' sourceChoice
export SAHAR_SOURCE=java
if [[ "$sourceChoice" == 2 ]];then
 export SAHAR_SOURCE=site
 echo 'Sayt rejimi. Faqat savdo hisoboti. Sayt super_admin logini kerak.'
elif [[ -z "$sourceChoice" || "$sourceChoice" == 1 ]];then
 echo 'SAHAR · Mahalliy server 127.0.0.1 port 8080. Server ishga tushmagan bo‘lsa SERVER.md ni o‘qing.'
else echo '1 yoki 2 tanlang.';exit 1;fi
echo 'Faqat egasi uchun ajratilgan botdan foydalaning. Boshqa bot jarayonini avval to‘xtating. Ulanishdan oldingi buyruqlar o‘tkazib yuboriladi.'
read -r -p 'Admin login [admin] → ' SAHAR_USER
SAHAR_USER=${SAHAR_USER:-admin}
read -r -s -p 'Admin paroli → ' SAHAR_PASSWORD; echo
read -r -s -p 'Shaxsiy bot tokeni → ' SAHAR_OWNER_TOKEN; echo
echo 'Kalit kiritsangiz, Gemini sinov so‘rovini oladi va keyinchalik jamlangan savdo raqamlarini tahlil qiladi. Xizmat pullik bo‘lishi mumkin.'
read -r -s -p 'Gemini API kaliti → ' SAHAR_AI_KEY; echo
SAHAR_AI_MODEL=''
if [ -n "$SAHAR_AI_KEY" ]; then
 read -r -p 'Model [Enter — gemini-flash-latest, 2 — gemini-helium] → ' choice
 case "$choice" in
  2) SAHAR_AI_MODEL='gemini-helium';;
  ""|1) SAHAR_AI_MODEL='gemini-flash-latest';;
  *) echo 'Enter yoki 2 ni tanlang.';exit 1;;
 esac
 echo "Model · $SAHAR_AI_MODEL"
 echo 'Telegramda /suhbat yoqilsa oddiy matn va oxirgi 3 savol-javob Gemini xizmatiga yuboriladi.'
fi
read -r -p 'Vaqt tugasa yoki server band bo‘lsa, gemini-flash-lite-latest bilan yana bir so‘rov yuborilsinmi? Qo‘shimcha to‘lov bo‘lishi mumkin [ha/Enter] → ' SAHAR_FALLBACK
export SAHAR_FALLBACK
export SAHAR_USER SAHAR_PASSWORD SAHAR_OWNER_TOKEN SAHAR_AI_KEY SAHAR_AI_MODEL
unset SAHAR_SPEECH_KEY SAHAR_SPEECH_REGION SAHAR_STT_KEY SAHAR_STT_MODEL SAHAR_STT_URL SAHAR_PHONE SAHAR_AUTO_CALL SAHAR_CALL_TOTALS SAHAR_CAMPAIGNS SAHAR_CAMPAIGN_BUDGET
confirm(){
 local choice
 read -r -p "$1 [ha/Enter] → " choice
 [[ "$choice" == ha ]]
}
if confirm 'Ovoz, qo‘ng‘iroq yoki aksiya sozlamalarini ochasizmi?'; then
 if confirm 'Azure Speech orqali ovozli javobni yoqasizmi? Hisobot matni Azure xizmatiga yuboriladi.'; then
  read -r -p 'Azure Speech region → ' SAHAR_SPEECH_REGION
  read -rs -p 'Azure Speech kaliti → ' SAHAR_SPEECH_KEY; echo
  export SAHAR_SPEECH_KEY SAHAR_SPEECH_REGION
 fi
 if confirm 'Ovozli buyruqlarni matnga aylantirish uchun ishonchli STT xizmatiga yuborasizmi?'; then
  read -r -p 'STT transkripsiya HTTPS manzili → ' SAHAR_STT_URL
  read -r -p 'STT model ID → ' SAHAR_STT_MODEL
  read -rs -p 'STT kaliti → ' SAHAR_STT_KEY; echo
  export SAHAR_STT_KEY SAHAR_STT_MODEL SAHAR_STT_URL
 fi
 if confirm 'ElevenLabs va Twilio bilan pullik telefon xizmatini yoqasizmi?'; then
  read -r -p 'Shaxsiy telefon raqami (+998...) → ' SAHAR_OWNER_PHONE
  read -r -p 'Agent ID → ' SAHAR_AGENT_ID
  read -r -p 'ElevenLabs telefon ID → ' SAHAR_TWILIO_NUMBER_ID
  read -rs -p 'ElevenLabs API kaliti → ' ELEVENLABS_API_KEY; echo
  export SAHAR_PHONE=yes SAHAR_OWNER_PHONE SAHAR_AGENT_ID SAHAR_TWILIO_NUMBER_ID ELEVENLABS_API_KEY
  if confirm 'Agentga savdo raqamlarini berishga rozimisiz? Raqamni boshqa odam ham ko‘tarishi mumkin.';then export SAHAR_CALL_TOTALS=yes;fi
  if confirm '21:00–21:15 da har kuni tasdiqsiz pullik qo‘ng‘iroqqa ruxsat berasizmi?';then export SAHAR_AUTO_CALL=yes;fi
 fi
 if [[ "$SAHAR_SOURCE" == java ]] && confirm 'Telegramda o‘zingiz tasdiqlagan aksiyalarni kassada ishga tushirishga ruxsat berasizmi?';then
  read -r -p 'Bir aksiyaga maksimal chegirma budjeti (butun so‘m) → ' SAHAR_CAMPAIGN_BUDGET
  export SAHAR_CAMPAIGNS=yes SAHAR_CAMPAIGN_BUDGET
 fi
fi
exec node automation/connect-gemini.mjs
