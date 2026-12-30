# Sahar Admin · PostgreSQL va kassa hisobi

Arxiv 9.3.7 asosidagi yangilangan Spring Boot loyihasi. Yig‘ilgan target/sahar-admin-9.3.7.jar ichida admin panel ham mavjud. Java 17 uchun yig‘ildi, Java 21 va PostgreSQL 17 bilan vaqtinchalik bazada sinaldi.

## Takroriy sinov

Java, Node.js 24, PostgreSQL 17 dasturlari (initdb, pg_ctl, psql), Bash, openssl va curl PATH ichida bo‘lsin. Loyihaning asosiy katalogida oddiy foydalanuvchi sifatida ishga tushiring.

    bash tests/run-isolated.sh
    cd automation
    node --test *.test.mjs

Skript yangi vaqtinchalik baza yaratadi, 56543 va 18087 portlaridan foydalanadi va tugagach o‘z test bazasini o‘chiradi. tests/seed.sql faqat shu skript uchun. Uni do‘kon bazasida ishlatmang.

## Server rejimi

Ishlatiladigan PostgreSQL bazasini oldindan zaxiralang. Avval alohida sinov bazasini tanlang. DB_URL, DB_USER, DB_PASSWORD, JWT_SECRET va ADMIN_PASSWORD qiymatlarini muhitdan bering. JWT_SECRET kamida 32 bayt, ADMIN_PASSWORD 12–72 bayt. JAR ishga tushganda Liquibase bazani yangilaydi. Aksiya sinovi uchun SAHAR_CAMPAIGNS=yes kerak.

    java -jar target/sahar-admin-9.3.7.jar --server.address=127.0.0.1

Brauzerda http://127.0.0.1:8080 manzilini oching. Admin login admin. Yangi bazada berilgan ADMIN_PASSWORD amal qiladi. Mavjud akkaunt paroli avtomatik almashtirilmaydi. Telegram avtomatlashtirish alohida jarayon. automation/README.md va automation/TELEFON.md ga qarang.

## Qaytarish va bandlar

GET /api/v1/pos/campaigns/{id} javobidagi returned va net butun aksiyali savatlarga tegishli. Qaytarishlar har bir chek bo‘yicha avval yig‘iladi. Bitta chekning qayta yuborilishi yoki bir necha qaytarish summani takrorlamaydi. Sarflangan chegirma qaytarishdan keyin limitga avtomatik qaytmaydi.

GET /api/v1/pos/campaigns/{id}/pending cheki kelmagan bandlarni ko‘rsatadi. Kassir yuborilmagan savdolarni tekshirsin. Internet uzilgan bo‘lsa, avval sinxronlashtiring. Chek yaratilmagani aniq bo‘lgandagina ADMIN roli POST /api/v1/pos/campaigns/{id}/release/{saleId} orqali reason maydoniga izoh yozib bandni bo‘shatishi mumkin. Bu amal jurnalga yoziladi. Bekor qilingan bandga kech kelgan chek rad etiladi. Administrator uchun alohida grafik tugma hali yo‘q.

## Qolgan ishlar

1. Haqiqiy Telegram, AI, ovozli xizmat va telefon provayderi bilan sinov.
2. Bir nechta jismoniy kassada parallel band qilish, uzilish va qayta ulanishni sinash. Ikki sinov akkaunti bir vaqtda band qilish bo‘yicha tekshirildi.
3. GitHub loyihasi bilan birlashtirish, haqiqiy filiallarda sinxronlashni tekshirish va uskunalar.
4. Xavfsizlik, zaxiradan tiklash, yakuniy push va real do‘konga o‘rnatish.
