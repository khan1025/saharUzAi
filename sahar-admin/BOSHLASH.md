# Sahar AI · 12-to‘plam

## Haqiqiy akkauntsiz tekshirish

Arxivni to‘liq oching. Java 17 yoki 21, PostgreSQL 17 vositalari va Node.js 24 kerak. Mac’da Sahar-Sinov.command faylini ishga tushiring. Terminaldan ham ochish mumkin.

    bash Sahar-Sinov.command

Sinov vaqtinchalik 56543 va 18087 portlarini ishlatadi. Sinov kassirlari bilan savdo, qaytarish, chegirma va tiklash tekshiriladi. Terminalda Telegram hisoboti namunasi chiqadi. Yakunda vaqtinchalik baza o‘chadi. Kalit yoki bot talab qilinmaydi.

## Do‘kon bilan ulash

ULASH.md ni oching. Sahar-Ulash.command ishga tushganda bitta manbani tanlang.

- 1 — Java serveri. Kassa, ombor, smena va tasdiqlanadigan aksiyalar uchun.
- 2 — Mahalliy saharUzAi sayti. Saytning POS hisobotidan onlayn va do‘kon savdosini kuzatish uchun.

Kalitlarni faqat o‘z kompyuteringizdagi Terminalga kiriting. Avval /hisobot ni do‘kon hisoboti bilan solishtiring. Haqiqiy qo‘ng‘iroq va chegirmalarni tekshirishdan oldin avtomatik rejimni o‘chirilgan holda qoldiring.

## Saytdan Java serveriga savdo hisoboti

1. Avval PostgreSQL bazasini zaxiralang. Ushbu arxivdagi yangilangan JAR bilan alohida sinov bazasida boshlang. JAR nomi avvalgidek 9.3.7. Liquibase 015 va 016 o‘zgarishlari site_sales_day va site_operations jadvallarini yaratadi.
2. Mahalliy saharUzAi saytini 3000, Java serverini 8080 portida ishga tushiring. Sahar-Sinxron.command ni oching. Har biri uchun alohida login va parol kiriting. Avval bir martalik tekshiruvni tanlang.
3. Sahar-Ulash.command da 1 — Java rejimini tanlang. Telegram shaxsiy chatida /filial bugungi sayt yozuvlarini filial nomi bo‘yicha ko‘rsatadi. /hisobot Java kassasining o‘z hisobotini ko‘rsatadi. Summalarni qo‘shmang, savdolar kesishishi mumkin.
4. Standart oraliq bugun va kecha. 1–31 kunni tanlash mumkin. Takrorlash yoqilsa har 5 daqiqada yangilanadi, Terminal yopilsa to‘xtaydi. Eski savdo qaytarilganda o‘sha kunni ham qamrab oladigan oraliqni tanlang.

Bu bir tomonlama hisobot nusxasi. Saytga qayta yozmaydi. Mahsulot, xodim va ombor qoldiqlarini ko‘chirmaydi. Kalit bir kun ichida kanal va chek ID dan iborat. Filial nomi bir xil bo‘lsa natijalar guruhlanadi. Har kun uchun ko‘pi bilan 50 000 yozuv olinadi. Sana, chek soni yoki summalar mos kelmasa, eski ID yo‘qolsa yoki parallel yangilanish bo‘lsa, o‘sha kun qabul qilinmaydi. Arxivlangan cheklar ham tafovutga sabab bo‘lishi mumkin. Sayt tarixini tekshirib, sinovni qaytaring. Parollar va mijoz kontaktlari hisobot jadvaliga yozilmaydi.

## 11-to‘plam · Mahsulotlar, ombor, xodim va smenalar

1. Mac’da Sahar-Server.command ni oching. PostgreSQL 17 da avvaldan mavjud alohida test bazasi va unga egalik qiluvchi foydalanuvchini kiriting. Standart baza sahar_test. Dastur bazani o‘zi yaratmaydi. Rozilikdan keyin ~/SaharBackups papkasiga zaxira oladi va Java serverini ishga tushiradi. Mavjud admin paroli o‘zgarmaydi. JWT kaliti ishga tushganda yangilanadi, qayta kirish kerak. Bu mahalliy rejimda aksiya hamda kassadan to‘g‘ridan to‘g‘ri Telegram xabarlari o‘chiq. Bot alohida ishlaydi.
2. Saytning mahalliy serverini 3000 portida ishga tushiring. Sahar-Sinxron.command da ombor va jamoa savoliga ha deb yozing. Avval bir marta sinang. Ma’lumotlarni solishtirgach, xohlasangiz har besh daqiqada takrorlashni yoqing. Savdo kunlari oralig‘i faqat cheklarga qo‘llanadi. Ombor va xodimlarning joriy holati hamda sayt qaytargan barcha smenalar bitta nusxada yangilanadi.
3. Sahar-Ulash.command da 1 ni tanlang. Telegramda faqat tasdiqlangan egaga quyidagi buyruqlar ochiladi.

- /qoldiq — har filialda tugagan, kam qolgan mahsulotlar soni va qoldig‘i eng kam sakkizta mahsulot. Band qilingan miqdor ayirilgan.
- /smena — Toshkent vaqti bilan bugungi va oldingi yopilmagan smenalar. Kassirning smenadagi ismi, ID mos kelsa joriy lavozimi, filial, vaqt, savdo va qaytarish. Davomiylik tanaffuslarni ham qamrab oladi. Ochiq smena oxirgi tekshiruvgacha hisoblanadi.
- /jamoa — xodimlar ismi, lavozimi va holati. Telefon, PIN hamda parol ko‘chirilmaydi.

Nusxa 15 daqiqadan eski bo‘lsa xabarda ogohlantirish chiqadi. Java kassasining ombori, loginlari va narxlari o‘zgarmaydi. Saytga teskari yozish yo‘q. Faqat sayt nusxasi saqlanadi. Filiallardagi mahsulot ID ro‘yxatlari farq qilsa, qoldiq nomuvofiq bo‘lsa, oldingi smena yo‘qolsa yoki yangilanishlar to‘qnashsa server o‘zgarishni rad etadi. Savdo va jamoa nusxalari mustaqil tekshiriladi. Filialga 50 000 mahsulot, jami 500 filial, 20 000 xodim va 50 000 smena chegarasi bor. Zaxira nusxalarida xodimlar haqidagi ma’lumot bor. Papkani begonalar bilan ulashmang.

## 12-to‘plam · Doimiy ishlash

Mac’dagi oddiy sinov uchun Sahar-Sinov.command yetarli. U alohida vaqtinchalik bazada serverning uzilishdan keyingi holatini ham tekshiradi. Oddiy sinovda haqiqiy bot yoki pullik xizmat yoqilmaydi.

Linux serveri uchun DEPLOY.md ni o‘qing. Bot, sinxronlash va Java mustaqil xizmatlar sifatida ishlaydi. Kechasi zaxira olish uchun alohida taymer bor. Xizmatlar bu arxivni ochish bilan ishga tushmaydi. Mac uyquga ketganida ham hisobot kelishi uchun sayt, baza va bot ishlayotgan server yoqilgan bo‘lishi kerak.

GitHub uchun arxivdagi sahar-admin.patch faqat yangi sahar-admin papkasini qo‘shadi. Uni faqat sahar-admin hali yo‘q bo‘lgan mahalliy saharUzAi loyihasida ishlating. Bu integrate.mjs ning muqobil usuli. Ikkalasidan bittasini tanlang. Git ishlatilsa, loyiha papkasida arxiv manzilini moslab quyidagilarni bajaring.

    git apply --check "/path/to/sahar-admin.patch"
    git apply "/path/to/sahar-admin.patch"

Bu buyruqlar commit yoki push qilmaydi. O‘rnatishdan oldin avvalgi mahalliy o‘zgarishlarni saqlang. Yangi papkada Java loyihasi mvn package bilan yig‘iladi. Saytning mavjud server.ts va package.json fayllari o‘zgarmaydi.
