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

## Mini App va Java hisobotlarini ulash

1. Saytni 127.0.0.1 port 3000 da, Java xizmatini 127.0.0.1 port 8080 da ishga tushiring. AI Studio va Mac alohida muhitlarda bo‘lsa, har biri faqat o‘zining mahalliy portlariga ulanadi. Ushbu ulanish uchun ikkala xizmat bir muhitda ishlashi kerak.
2. Mac’da loyiha ildizidan `bash sahar-admin/Sahar-Sinxron.command` buyrug‘ini bajaring. Sayt superadminiga Telegram ID biriktirilgan bo‘lsa, o‘sha ID ni kiriting. Avval bir kun va bir martalik sinxronlashni tanlang. Ombor va jamoani ham olish uchun tegishli savolga `ha` deb yozing. Sayt hamda Java summalarini solishtirgandan keyin 5 daqiqalik takrorlashni yoqish mumkin. Jarayon yopilsa sinxronlash to‘xtaydi.
3. Asosiy bot ishlaydigan Express serverining maxfiy sozlamalarida `SAHAR_JAVA_REPORTS=yes`, `SAHAR_JAVA_LOGIN` va `SAHAR_JAVA_PASSWORD` ni belgilang. Java hozir ADMIN rolini talab qiladi. Parolni frontendga bermang. Serverni qayta ishga tushiring.
4. Egasi botning shaxsiy chatida `/filial` orqali bugungi sof savdoni, `/qoldiq` orqali kam qolgan mahsulotlarni, `/smena` orqali ish vaqti va savdoni, `/jamoa` orqali xodimlar ro‘yxatini ko‘radi. Oxirgi tekshiruvdan 15 daqiqa o‘tsa ogohlantirish chiqadi. Ochiq smena davomiyligi oxirgi nusxa olingan paytgacha hisoblanadi.

`/reja` sayt panelidagi bugungi raqamlar asosida ertangi ishlar ro‘yxatini tuzadi. Bu qoidalarga asoslangan tavsiya. Gemini, narx o‘zgarishi va xodimlarga topshiriq yuborish talab qilinmaydi. Kechki reja uchun `SAHAR_PLAN_AT=21:00` va yuqoridagi doimiy `SAHAR_DIRECTOR_STATE` katalogini sozlang. Ovozli hisobot va matnli reja bir vaqtda ishlashi mumkin. Har biriga kuniga bir marta urinish belgilanadi. Bot o‘sha daqiqada ishlamasa yoki yuborish uzilsa, hisobotni buyruq orqali oling.

### Alohida bazada tekshirish

JAR yig‘ilgach va PostgreSQL 17 buyruqlari PATH ichida bo‘lgach loyiha ildizidan `npm run test:bridge` ni bajaring. 56543 va 18087 portlari bo‘sh bo‘lsin. Test vaqtinchalik Express ma’lumotlarini Spring Boot orqali vaqtinchalik PostgreSQL bazasiga uzatadi. Kirish, takroriy sinxronlash, savdo, ombor, xodimlar, smena va bot uchun to‘rtta hisobot tekshiriladi. Ishchi Firestore bazasiga ulanmaydi va Telegramga xabar yubormaydi.

## Gemini va chiqarish

Serverda SAHAR_GEMINI=yes, SAHAR_GEMINI_MODEL va GEMINI_API_KEY berilganda direktor shaxsiy chatda `/savol matn` orqali Gemini’ga alohida savol beradi. `/maslahat` bugungi jamlangan hisobotni Gemini’ga uzatadi. Savolga mijoz ma’lumotlarini yozmang. Avvalgi suhbat saqlanmaydi. Javob amal bajarmaydi. Xizmat pullik bo‘lishi mumkin.

VPS uchun [PRODUCTION.md](PRODUCTION.md) ga qarang.

### Direktor suhbat rejimi

`/suhbat` shaxsiy chatda 15 daqiqalik muloqotni boshlaydi. Har so‘rov bilan oxirgi uch juft savol va javob Gemini’ga uzatiladi. `/tozalash` vaqtinchalik xotirani yangilaydi, `/yopish` esa suhbatni tugatadi. Bu buyruqlar Telegram yoki provayderdagi yozishmalarni o‘chirmaydi. `/savol` va `/maslahat` mustaqil ishlaydi. Buyruqlar va boshqa foydalanuvchilarning yozishmalari suhbat xotirasiga qo‘shilmaydi.

### Java kassasi uchun aksiya

`/ombor` Java adminidagi SaharCatalog30 nusxasidan muddat, sotuv tezligi va tannarxni tekshiradi. Bu katalog Java adminidan sinxronlangan bo‘lishi kerak. `/qoldiq` uchun ishlatiladigan sayt nusxasida partiya muddati va tannarx tarixi yetarli emas. Mini App katalogi narxlari ushbu amallar bilan o‘zgarmaydi.

- Java va bot serverida SAHAR_CAMPAIGNS=yes, botda SAHAR_CAMPAIGN_BUDGET musbat butun so‘m miqdori bo‘lsin. Hisobotlar uchun Java ulanishini ham yoqing. Avval sinov bazasida ishlating.
- `/aksiya` Toshkent vaqti bilan 08:00–20:00 da bitta mos taklif, budjet, kod va ID beradi. Ombor nusxasi bir soatdan eski bo‘lmasin.
- `/aksiya_ha KOD` ikki daqiqa ichida bir marta ishlaydi. Ruxsat, nusxa versiyasi, sana, narx, tannarx va budjet qayta tekshiriladi. `/aksiya_yoq` taklifni bekor qiladi. Tasdiqlanmagan taklif server qayta ishga tushsa yo‘qoladi.
- Faol aksiyani to‘xtatish uchun `/aksiya_stop ID` yuboring. Javob uzilsa, aynan shu ID bilan holatni tekshiring. Ikkinchi taklifni boshlamang.

### Mini App buyurtmasida Java aksiyasini qo‘llash

Standart holatda o‘chiq. Avval sinov bazasida Java yangilanishini va Liquibase migratsiyasini ishga tushiring. SAHAR_CAMPAIGNS=yes, SAHAR_WEB_CAMPAIGNS=yes va SAHAR_WEB_SITES ni sozlang. Oxirgi qiymat sayt filialining haqiqiy ID sini Java filialining sonli site qiymatiga bog‘laydigan JSON obyekt. Masalan, `SAHAR_WEB_SITES='{"filial-id":0}'`. Bu qiymatni nusxa ko‘chirishdan oldin ikkala tizimdagi haqiqiy ID larni tekshiring. Har bir Java filialiga faqat bitta sayt filiali mos kelsin.

Mijoz sessiyasi tasdiqlangach, rasmiylashtirish sahifasi faol taklifni oladi. Teng SKU, filial narxi, musbat tannarx, qoldiq va budjet tekshiriladi. Chegirma faqat mos mahsulotning butun miqdoriga hisoblanadi. Variant, to‘plam, mos mahsulotdagi boshqa aksiya yoki tanlangan promokod bo‘lsa taklif qo‘shilmaydi. Katalog narxi saqlanadi. Yakuniy tekshiruv o‘tmasa buyurtma rad qilinadi va savatni yangilash kerak.

Kassa va sayt owner_campaign.reserved chegarasini birga ishlatadi. Sayt bandlari web_campaign_hold jadvalida. Sayt buyurtmasi ID si ord- va order_key UUID qiymatidan tashkil topadi. Kassadagi chek hisoboti sayt savdosini o‘z ichiga olmaydi. Mini App aksiyalari yoqilganda sayt ishga tushishida va har daqiqada 200 tagacha bandni tekshiradi. Bekor qilingan yoki rad etilgan buyurtmaning ID va chegirmasi mos bo‘lsa, PENDING, FAILED yoki REFUNDED to‘lov holatida budjet faqat bir marta bo‘shatiladi. Bu mijozga pul o‘tkazmaydi. Buyurtma topilmasa, summa mos kelmasa, to‘lov PAID yoki PARTIALLY_REFUNDED bo‘lsa, band saqlanadi. Java bandni yozganidan keyin sayt uzilib, buyurtma saqlanmagan bo‘lsa ham qo‘lda tekshirish kerak. Yangi chegirma berishdan oldin buyurtma va bandni tekshiring. Bir xil tranzaksiya ikkala bazani bir vaqtda qamramaydi.

`npm run test:bridge` vaqtinchalik bazada oxirgi dona, takroriy buyurtma, o‘zgartirilgan narx, ruxsatlar va bir vaqtda kelgan ikkita chegirma so‘rovini tekshiradi.
