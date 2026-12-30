# SAHAR.UZ · bitta VPS uchun chiqarish tartibi

Bu konfiguratsiya Linux xostda ishlaydi. Sayt yagona Telegram polling jarayonini yuritadi. Saytning asosiy mahalliy manbasi data/sahar_central_db.json bo‘lib qoladi. Java hisobotlari PostgreSQL nusxasidan o‘qiladi. Eski Compose bilan moslik uchun PostgreSQL 16 qoldirildi. Mac’dagi PostgreSQL 17 ma’lumotlar katalogini unga ulamang. Avval alohida nusxada tiklash va summalarni solishtirish zarur.

## Birinchi ishga tushirish

1. Node 24, Git, Docker Engine va Compose v2 plagini, HTTPS uchun Caddy o‘rnating. Domenni serverga yo‘naltiring. Hozirgi kod sahar.uz va uning subdomenlarini hamda vaqtinchalik tunnelni VPS manzili sifatida qabul qilmaydi. Boshqaruvingizdagi alohida HTTPS domen kerak. Caddy’ni xostda deploy/Caddyfile asosida sozlang. SAHAR_DOMAIN ga protokolsiz domen nomini bering. Tashqi trafik 80 va 443 orqali keladi. 3000 faqat xostda, 8080 va 5432 ichki tarmoqda ishlaydi.
2. Ishchi bazani, yuklangan fayllarni, PostgreSQL va Firestore ma’lumotlarini alohida joyda saqlang. Tiklashni tekshiring. Saytning tasdiqlangan to‘liq data katalogini joylang. Bo‘sh yoki demo bazadan foydalanmang. Firestore yagona manba bo‘lsa, avval alohida muhitda eksportni tekshiring. Bu paket avtomatik migratsiya qilmaydi. data va logs konteynerning UID 1000 foydalanuvchisi uchun yoziladigan bo‘lsin.
3. deploy/production.env.example dan xostda .env yarating. Ruxsatni chmod 600 bilan cheklang. SUPER_ADMIN_PASSWORD_HASH va AUTH_SALT mavjud hisobga mos bo‘lsin. Yangi baza uchun POSTGRES_PASSWORD, JAVA_PASSWORD, CUSTOMER_SESSION_SECRET va JWT_SECRET ga alohida tasodifiy qiymatlar kiriting. Mavjud bazada amaldagi sirlarni saqlang. SITE_PASSWORD avtomatik sinxronlash yoqilganda kerak. Telegram va Gemini kalitlarini chatga yozmang.
4. Avval alohida test bot va vaqtinchalik bazada quyidagi tekshiruvlardan o‘ting. --check konteynerlarni yig‘adi va kataloglarni tekshiradi. U asosiy xizmatlarni ishga tushirmaydi.

```bash
npm ci --ignore-scripts
npm run lint && npm test && npm run test:automation
npm run build && npm run test:build
bash scripts/release.sh --check
```

5. Savdoni vaqtincha to‘xtating, yakuniy nusxani oling, AI Studio va eski bot polling jarayonini to‘xtating. Xuddi shu token boshqa joyda ishlamasin. Ishchi .env bilan --check ni takrorlang. Keyin quyidagilarni bajaring.

```bash
bash scripts/release.sh --activate
docker compose ps
curl -fsS http://127.0.0.1:3000/ready
```

6. Domen orqali /ready, botdagi /start, Mini App, kassir kirishi, /direktor va /kunlik ni tekshiring. Sinov savdosini alohida bazada tekshiring. Sayt va baza mos bo‘lgach, SITE_PASSWORD belgilangan holda bir martalik sinxronlashni bajaring. Avtomatik jarayonni faqat natijalarni solishtirgandan so‘ng yoqing.

```bash
export RELEASE=$(git rev-parse --short=12 HEAD)
docker compose --profile sync run --rm --no-deps -e SYNC_REPEAT=no sync
docker compose --profile sync up -d --no-deps sync
```

Keyingi yangilanishda avval sync ni to‘xtating va so‘ng uni yangi RELEASE bilan qayta yarating. Tashqi xizmatlarni alohida tekshiring. Azure ovozli xabarlari ixtiyoriy. Telefon qo‘ng‘iroqlari ushbu Compose konfiguratsiyasida o‘chirilgan.

## Muammo bo‘lsa

Yangi savdolarni to‘xtating. Joriy ma’lumotlarni saqlang. Avvalgi tasdiqlangan Git versiyasi va unga mos sozlamalarni tiklang. Sxema mos bo‘lmasa eski kodni yangi bazaga ulamang. Zaxiradan avval alohida bazaga tiklang va farqlarni solishtiring. Docker jildlarini o‘chirmang. Yangilash vaqtida qisqa uzilish bo‘lishi mumkin.

## Firestore va PostgreSQL cheklarining solishtiruvi

Xostda Node 24, npm kutubxonalari va psql kerak. Faqat o‘qish huquqli PostgreSQL ulanishi uchun PGHOST, PGPORT, PGDATABASE va PGUSER ni hamda mahalliy .pgpass ni tayyorlang. Faqat o‘qish huquqli Google hisobining Application Default Credentials sozlamasidan foydalaning. SAHAR_COMPARE_PROJECT qiymati firebase-applet-config.json ichidagi projectId bilan teng bo‘lsin.

`node scripts/reconcile-pos.mjs 2026-12-30` tanlangan Toshkent kunidagi offline_sales hujjatlarini site_sales_day jadvalidagi OFFLINE yozuvlar bilan ID, filial, sof savdo, qaytarish va chek hisobga olinganligi bo‘yicha solishtiradi. Faqat sonlar chiqariladi. Sana tanlash uchun 50 001 tagacha hujjat o‘qilishi mumkin va Firestore xarajati yuzaga kelishi mumkin. Yozuvlar bo‘sh, to‘liq emas yoki farqli bo‘lsa tekshiruv muvaffaqiyatsiz tugaydi. Onlayn buyurtmalar, ombor va smenalarni alohida tekshiring. Ishchi bazalarni sinov nusxalari bilan almashtirmang.

Aksiya, suhbat va telefon imkoniyatlari odatda o‘chiq. Qo‘ng‘iroq uchun deploy/production.env.example dagi telefon parametrlarini sozlang va SAHAR_PHONE=yes ni belgilang. SAHAR_CALL_TOTALS=no bo‘lsa savdo summalari agentga berilmaydi. Pullik sinovdan avval raqam va tarifni tekshiring.

## Mac’da holatni tekshirish

Loyiha ildizidan `bash Sahar-Tekshir.command` buyrug‘ini bajaring. Node 24 kerak. Dastur vositalar, Docker, mahalliy 3000 va 8080 portlari, sayt bazasi va .env mavjudligini tekshiradi. Sozlamalar nomini ko‘rsatadi, qiymatlarini chiqarmaydi. SAHAR_CHECK_DIR yordamida boshqa loyiha katalogini tanlash mumkin.

`bash Sahar-Tekshir.command --pg` qo‘shimcha ravishda 127.0.0.1 port 5432 dagi sahar bazasidan Java katalogini faqat o‘qish rejimida oladi. SAHAR_WEB_SITES bo‘yicha filial, SKU va narxlar solishtiriladi. Parol faqat mahalliy terminalda kiritiladi. Tekshiruv kataloglarning dolzarbligini, Firestore yoki pullik xizmatlar ishlashini tasdiqlamaydi. Chiqish kodi 0 bo‘lsa tanlangan tekshiruvlar o‘tgan, 1 bo‘lsa muammo topilgan, 2 bo‘lsa tekshiruv yakunlanmagan.
