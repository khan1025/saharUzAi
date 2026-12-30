# SAHAR.UZ va Sahar Admin 9.3.7

AI Studio eksportidagi React, Express va Telegram Mini App ildizda. Avvalgi Spring Boot, PostgreSQL, kassa va smena modullari sahar-admin/ ichida. Bular ikki alohida xizmat. Ma’lumotlar o‘z-o‘zidan bitta bazaga ko‘chirilmaydi.

## Dastlabki tekshiruv

Node 24 bilan loyiha ildizida quyidagi buyruqlarni bajaring.

```bash
npm ci --ignore-scripts
npm run lint
npm run build
npm test
npm run test:automation
```

Asosiy testlar vaqtinchalik ishchi katalogda, jonli Firestore ulanishisiz ishlaydi. Java testi uchun sahar-admin ichida JDK 17 yoki 21 va Maven bilan mvn package bajaring. PostgreSQL 17 vositalari PATH ichida bo‘lsa bash Sahar-Sinov.command vaqtinchalik bazada tekshiradi. Frontend uchun sahar-admin/frontend katalogida npm install, npm run build va npm test ishlatiladi. Statik admin manbasi va yig‘ilgan index.html saqlangan. HTML namunalari build orqali yaratiladi.

## Bitta Telegram bot

- Asosiy botni faqat Express jarayoni qabul qilsin. Alohida Sahar-Ulash.command yoki Sahar-Gemini.command sinovi uchun boshqa token kerak. Bir botni ikkala jarayonda bir vaqtda ishga tushirmang.
- Direktor buyruqlari odatda o‘chiq. Server muhitida SAHAR_DIRECTOR=yes, TELEGRAM_BOT_TOKEN, SAHAR_OWNER_ID va SUPER_ADMIN_ID kerak. Ikkala ID bir xil raqamli Telegram ID bo‘lsin. Webhook rejimida Telegram va serverda bir xil TELEGRAM_WEBHOOK_SECRET ni oldindan sozlang. Sir bo‘lmasa direktor yoqilganida webhook 403 qaytaradi.
- Faqat egasining shaxsiy chatida /direktor, /kunlik, /kecha, /ovoz, /call, /tasdiq va /call_bekor. Avvalgi /hisobot buxgalteriyaga tegishli.
- /kunlik va /kecha Toshkent sanasini ishlatadi. Kunlik yopish, kassa hisobotlari va POS + onlayn savdoni bir-biriga qo‘shmang. Hisobotdagi tafovut darhol kamomad degani emas. Buxgalteriya yozuvlaridan tasdiqlangan va bekor qilinmaganlari soni olinadi.
- AZURE_SPEECH_KEY va AZURE_SPEECH_REGION bilan ovozli xabarda jamlangan raqamlar Azure xizmatiga uzatiladi. SAHAR_VOICE_AT bo‘sh bo‘lsa avtomatik xabar yuborilmaydi. 21:00 kabi vaqt berilsa faqat o‘sha daqiqada ishlayotgan jarayon urinadi. SAHAR_DIRECTOR_STATE maxfiy, doimiy va yozish mumkin bo‘lgan mutlaq katalog bo‘lsin.
- Qo‘ng‘iroq uchun SAHAR_PHONE=yes, ELEVENLABS_API_KEY, SAHAR_AGENT_ID, SAHAR_TWILIO_NUMBER_ID va SAHAR_OWNER_PHONE kerak. Faqat oldindan belgilangan raqamga ikki daqiqalik tasdiqdan keyin kuniga bir urinish. Agentda {{sahar_report}} o‘zgaruvchisini ishlating. SAHAR_CALL_TOTALS=yes berilmasa raqamlar uzatilmaydi. Xizmatlar pullik bo‘lishi mumkin.
- Telegram sozlamalarini boshqarish, test xabarlari va notify-status uchun server superadmin sessiyasini tekshiradi. Ishchi muhitga chiqarishdan oldin ushbu yo‘llardan foydalanuvchi integratsiyalarni sinang.
- SAHAR_VPS=yes faqat kelajakda, o‘zingiz nazorat qiladigan TELEGRAM_WEBAPP_URL HTTPS manzili tayyor bo‘lganda ishlatiladi. Ushbu rejim vaqtinchalik tunnel va sahar.uz ga avtomatik almashishni cheklaydi.

## Xavfsiz ulash tartibi

Ishchi bazalardan zaxira oling va alohida nusxada tiklashni tekshiring. Avval test tokeni va test bazasi bilan ishlang. Sahar-Sinxron.command sayt API ma’lumotlarini mahalliy Java bazasiga yozadi. Takroriy savdolar hisoblanmasligi uchun bir davrdagi natijalarni qo‘lda solishtiring. Firestore qoidalari, ishchi bot, telefoniya va real to‘lovlar lokal sinov bilan tasdiqlanmaydi. Hech qanday token, zaxira yoki mijoz ma’lumotini Git ga qo‘shmang.
