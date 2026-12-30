# Sahar AI va Telegram · Mac

1. Manbani tanlang. 1 uchun SERVER.md bo‘yicha 9.3.7 Java serverini 8080 portida ishga tushiring. 2 uchun mahalliy saharUzAi saytini 3000 portida ishga tushiring. Sayt rejimida Java serveri talab qilinmaydi.
2. Telegramda @BotFather orqali /newbot bilan faqat o‘zingizga alohida bot oching. Mijozlar botini ishlatmang. Avvalgi jarayonni to‘xtating. Bir vaqtda faqat bitta nusxani ishlating.
3. Node.js 24 o‘rnatilgan Mac’da arxivni oching. Sahar-Ulash.command faylini ishga tushiring. Terminalda shu papkadan ham ishlaydi.

       bash Sahar-Ulash.command

4. 1 yoki 2 ni tanlang. Sayt uchun super_admin, Java uchun admin login va parolni, bot tokenini kiriting. Gemini ixtiyoriy. Kalit kiritsangiz Google AI Studio’dagi model identifikatorini ham kiriting. Birinchi AI so‘rovi sun’iy raqamlar bilan tekshiriladi. Tasdiqdan keyin /maslahat va kechki tahlilda umumiy savdo ko‘rsatkichlari Gemini’ga yuboriladi.
5. Terminaldagi vaqtinchalik havolani o‘z Telegram akkauntingizda ochib Start ni bosing. Havolani boshqalarga bermang. ID sizniki bo‘lsa, hisobotlar yuborilishini tasdiqlash uchun ID ni qayta kiriting. Aks holda Enter bilan bekor qiling.
6. /hisobot va /maslahat ni sinang. Toshkent vaqti bilan 21:00 dan kechki reja, 00:05 dan kunlik hisobot tekshiriladi. Dastur ishga tushganda vaqti o‘tgan hisobot darhol kelishi mumkin. Qo‘shimcha imkoniyatlar faqat sozlashda tanlansa yoqiladi.

Ctrl+C bilan to‘xtating. Terminal yopilsa yoki Mac uyquga ketsa xizmat uziladi. Kalit va parol faylga yozilmaydi. Qayta ishga tushirganda qayta kiriting. Ulanishdan oldingi buyruqlar bajarilmaydi. Reja, ID va yuborilgan hisobotlar holati Java uchun automation/.owner.json, sayt uchun automation/.owner.site.json faylida saqlanadi. Uni ulashmang va GitHub’ga yuklamang.

## Tekshiruv

85 ta avtomatlashtirish testi o‘tdi. Vaqtinchalik PostgreSQL va Spring Boot sinovida 30 000 so‘m sof savdo tekshirildi. Telegram va Gemini javoblari sinovda taqlid qilindi. Mac, haqiqiy Telegram va Gemini bilan yakuniy sinov qolgan.

## Ovoz, telefon va chegirmalar

Qo‘shimcha sozlamalar so‘ralganda ha deb yozing. Har bir xizmat alohida tanlanadi. Enter uni o‘chirilgan holatda qoldiradi.

- /ovoz bugungi hisobotni Azure Speech orqali o‘qiydi. Xatoda matn qaytadi. Telegramga 30 soniyagacha ovozli buyruq yuborish uchun STT xizmatining fayl, model va language maydonlarini qabul qiluvchi transkripsiya manzili kerak. Faqat ishonchli xizmatga kalit kiriting.
- /call Telegramda tasdiq so‘raydi. Oddiy telefon uchun alohida ElevenLabs agenti va Twilio raqami kerak. Avtomatik qo‘ng‘iroq hamda raqamlarni ulash alohida ixtiyoriy. automation/TELEFON.md ni o‘qing.
- Aksiya uchun serverni SAHAR_CAMPAIGNS=yes bilan ishga tushiring va ulash vaqtida bir aksiya limitini kiriting. Taklifni Telegramda alohida tasdiqlang. Kassa sinovidan oldin haqiqiy do‘konda yoqmang.

## Zaxira va GitHub

PostgreSQL ulanishi uchun PGDATABASE, PGHOST, PGUSER, PGPORT va mahalliy parol vositasini sozlang. Zaxirani loyiha papkasidan tashqaridagi himoyalangan joyda saqlang. Fayl shifrlanmaydi. Rollar va ruxsatlar alohida saqlanishi kerak.

    bash backup.sh "$HOME/SaharBackups"

Faqat yozuvlar o‘zgarmayotgan sinov bazasida bash tests/restore-check.sh alohida vaqtinchalik baza yaratib, oltita jadvalni solishtiradi va vaqtinchalik nusxalarni o‘chiradi. Baza yaratish huquqi kerak.

Mahalliy GitHub loyihasiga alohida modul sifatida qo‘shish uchun arxiv ochilgan papkadan quyidagini ishlating. Yo‘lni o‘z papkangizga moslang.

    node integrate.mjs "/path/to/saharUzAi"

Bu buyruq sahar-admin ichiga manba kodini ko‘chiradi. Mavjud modul bo‘lsa to‘xtaydi. JAR ko‘chirilmaydi. Yangi modul ichida mvn package bilan yig‘ing. Sayt va Java serveri hozircha alohida ishlaydi. Bot sayt POS hisobotini mahalliy API orqali o‘qiydi. Bazalar birlashtirilmaydi. Skript commit va push bajarmaydi.

## Sayt rejimi

Saytdagi /api/auth/super-admin/login orqali kiriladi va /api/pos/dashboard orqali kunlik onlayn hamda kassa natijalari olinadi. Faqat o‘zingiz ishga tushirgan mahalliy serverga ulaning. Login uchun saytning mavjud super_admin hisobidan foydalaning. Bot sayt savdolarini o‘zgartirmaydi. Qaytarish sof savdodan yana ayirilmaydi. Ikki kanal summasi yoki tranzaksiya soni mos kelmasa, hisobot rad qilinadi. Sayt rejimida /ombor, /aksiya, /stop va smena ogohlantirishlari mavjud emas. Bular uchun Java manbasini tanlang.

Ikki rejimning reja va xabarlar tarixi alohida. Bir vaqtda bitta nusxani ishlating. Kun davomida manbani almashtirsangiz, takroriy avtomatik qo‘ng‘iroqni oldini olish uchun ikkinchisida uni o‘chiq qoldiring.
