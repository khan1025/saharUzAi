# SAHAR AI · Telegram orqali aksiya

Avval automation/README.md faylidagi bot sozlamalarini ko‘ring. Ushbu qo‘shimcha ixtiyoriy. Oldingi eslatma rejimi saqlanadi.

## Ish tartibi

- 21:00 da eng ustuvor mos taklif uchun filial, SKU, mahsulot, narx va amal sanasi ko‘rsatiladi. Bir kunda butun tarmoq uchun ko‘pi bilan bitta taklif. Eslatma va aksiyaga ruxsat alohida tugmalar. Aksiya uchun “Aksiyani yoqish” kerak. Rad etilgan yoki muddati o‘tgan qaror qayta ishlanmaydi.
- Ertasi kuni Toshkent vaqti bilan 08:00 dan 09:00 gacha birinchi tekshiruvda server nusxasi bir soatdan eski bo‘lmasligi shart. Shu filial, mahsulot indeksi, SKU, bazaviy narx, aksiya narxi va foiz qayta solishtiriladi. Sotuv tezligi, partiyalar tannarxi va muddat mezonlari qayta hisoblanadi. Shartlar mos kelmasa aksiya o‘tkazib yuboriladi. Ombor nusxasi real vaqt kafolati emas.
- Chegirma partiya bilan cheklanmaydi. Belgilangan filialda mahsulotning barcha mos savdolariga 20:00 gacha tatbiq etiladi. Chegirma uchun majburiy umumiy budjet bor. Dona limiti alohida belgilanmaydi. Bazaviy narx yozuvi o‘zgarmaydi. Bir kun yoki undan kam muddati qolgan partiya, yetarli bo‘lmagan kassir limiti, SKU yoki narx nomuvofiqligi aksiyani to‘xtatadi. Boshqa chegirma ustun kelsa kassa o‘sha chegirmani tanlaydi.
- Kassa serverdan sessiya ochishda va yangilashda aksiyani oladi. O‘zgarish ekranda bir necha soniya kechikishi mumkin. Savdoni tasdiqlashda narx takror hisoblanadi. Kassa va server soatlari sinxron bo‘lsin.
- /aksiya, 14:00 oraliq va 20:00 yakuniy hisobotlari serverga yetgan aksiyali cheklar sonini, shu savatlarning umumiy summasini va chegirmalarini ko‘rsatadi. Qaytarishlar ayrilmagan. Aksiya tufayli qo‘shimcha tushgan foyda hisoblanmaydi. Kech tushgan cheklar keyingi so‘rovda aks etishi mumkin.

## Sinov va ulash

1. automation papkasida node --test *.test.mjs va node demo.mjs. Tashqi xabar yuborilmaydi.
2. frontend papkasida npm install, npm run build, node campaign.test.cjs va node pay933.test.cjs. Haqiqiy kassaga pul o‘tkazilmaydi.
3. Zaxira oling. Alohida sinov bazasida Java 17, Maven va PostgreSQL bilan Spring Boot loyihasini yig‘ib, Liquibase sahar:012 va sahar:013 migratsiyasini tekshiring. API /api/v1/pos/campaigns administrator rolini talab qiladi. Serverni ham, kassani ham yangilang. HTML demolar real aksiyalarni olmaydi.
4. automation/.env faylida SAHAR_CAMPAIGN_BUDGET uchun butun so‘mda chegirma limitini belgilang. Sinovda Java serveri muhiti va automation/.env uchun SAHAR_CAMPAIGNS=yes ni alohida sozlang. Telegram xizmatida SAHAR_LIVE=yes ham kerak. Yagona bot jarayoni ishlasin. Haqiqiy botga ulanishdan oldin sinov akkaunti bilan tasdiq, rad etish, yakun, uzilish va qayta ulanishni sinang.
5. SAHAR_CAMPAIGNS=no yangi takliflarni o‘chiradi. Avval yoqilgan aksiya 20:00 da tugaydi. Oldinroq yakunlash uchun bot ishlayotgan vaqtda /stop buyrug‘idan foydalaning.

## Qolgan ishlar

- Java, PostgreSQL, Telegram, ovozli xabar va AI xizmatida jonli sinov. Ruxsatlar va chek ma’lumotlarining server tomonidagi nazoratini kuchaytirish.
- Uzilgan savdo bandlarini tekshirish va qaytarishlardan keyingi hisob. Ovozli qo‘ng‘iroq xizmatini tanlash.
- GitHub loyihasiga birlashtirish, filiallararo sinxronizatsiya, uskunalar, xavfsizlik va zaxiralash. Yakuniy sinov va push.

## Chegirma budjeti va favqulodda to‘xtatish

SAHAR_CAMPAIGN_BUDGET bo‘sh bo‘lsa aksiya tugmasi chiqmaydi. 50 000 so‘mlik misol uchun 50000 yoziladi. Bu chegirma summasi uchun limit. Tasdiqdan keyin limitni oshirish oldingi qarorni o‘zgartirmaydi. Aksiya boshlanishidan oldin sozlama tasdiqlangan limitdan pastga tushirilsa aksiya o‘tkazib yuboriladi.

Kassada chegirma haqidagi ruxsat serverdan oldindan olinadi. Bitta savdo UUID bo‘yicha qayta so‘rov ikki marta pul band qilmasligi uchun ma’lumotlar bazasida noyob yozuv saqlanadi. Server ruxsat bermasa aksiyali chek saqlanmaydi. Band qilishdan so‘ng lokal yozuv saqlanmasa yoki aloqa uzilsa, band qilingan summa limitdan avtomatik qaytmaydi. Kassa va server yozuvlarini solishtiring. Qaytarishlar limitni oshirmaydi.

Telegramda /stop yuboring. Bot qaytargan “To‘xtatish” tugmasini ikki daqiqa ichida bosing. “Davom ettirish” tanlansa aksiya o‘zgarmaydi. To‘xtatish tasdiqlangach yangi bandlar qabul qilinmaydi. Oldindan band qilingan savdo serverga keyin kelishi mumkin. Kassa oynasida narx sessiya navbatdagi yangilanishida yoki server rad etganda qayta hisoblanadi.

Ovozli buyruqlar uchun automation/.env ichida SAHAR_STT_URL, SAHAR_STT_MODEL, SAHAR_STT_KEY sozlanadi. Xizmat HTTPS orqali multipart file, model, language maydonlarini, OGG audio va JSON text javobini qo‘llashi zarur. Faqat egasining shaxsiy chatidan 30 soniya va 1,5 MB gacha ovozli xabar shu provayderga uzatiladi. Buyruqlar “hisobot”, “ombor”, “reja”, “aksiya”, “aksiyani to‘xtat”. Ovoz bilan aksiya yoqilmaydi. Telefon qo‘ng‘irog‘i qo‘shilmagan.

Qo‘shimcha rad etish sinovi frontend katalogida TEST_REJECT=yes node campaign.test.cjs orqali ishlaydi. Sinovlar haqiqiy PostgreSQL tranzaksiyalari va Telegram xizmatini qamramaydi.
