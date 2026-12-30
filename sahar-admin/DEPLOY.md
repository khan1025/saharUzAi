# Sahar · Linux serveri

## 1. Tayyorlash

Bu birinchi o‘rnatish uchun. Tizimda systemd, /usr/bin/java (17 yoki 21), Node.js 24, PostgreSQL 17, curl va openssl kerak. Node tizimning /usr/local/bin yoki /usr/bin papkasida bo‘lsin. Java serveri faqat 127.0.0.1 port 8080 da tinglaydi. Sayt sinxronlash uchun ayni serverdagi 127.0.0.1 port 3000 da alohida ishga tushiriladi. Sayt serveri ushbu paketga kirmaydi. Tashqi internetga portlarni ochmang.

Avval sinov bazasi, alohida PostgreSQL foydalanuvchisi va uning zaxira olish huquqini tekshiring. Manba kodidan yig‘sangiz mvn package ni oddiy foydalanuvchi sifatida bajaring. Tayyor arxivda JAR bor. Paketni ochgan papkada tekshiring va keyin o‘rnating.

    bash tests/deploy.sh
    sudo bash deploy/install.sh

O‘rnatuvchi to‘rtta xizmat akkauntini yaratadi va /opt/sahar, /etc/sahar hamda systemd fayllarini tayyorlaydi. Mavjud o‘rnatmani almashtirmaydi. Xizmatlarni o‘zi yoqmaydi. Har bir sozlama faylini sudoedit bilan oching. Fayllar root ga tegishli va ruxsati 600 bo‘lsin. Parollarni chatga, gitga yoki buyruq satriga yozmang.

## 2. Baza va zaxira

/etc/sahar/api.env faylida DB_URL, DB_USER, DB_PASSWORD va ADMIN_PASSWORD ni kiriting. Yangi JWT_SECRET avtomatik yaratiladi. Uni himoyalangan joyda saqlang. Mavjud admin paroli almashtirilmaydi. /etc/sahar/backup.env aynan shu bazaga tegishli bo‘lsin. Avval zaxira yarating.

    sudo systemctl start sahar-backup.service
    sudo ls -lh /var/lib/sahar-backup
    sudo systemctl enable --now sahar-backup.timer
    sudo systemctl enable --now sahar-api.service
    curl -fsS http://127.0.0.1:8080/actuator/health

Birinchi Java ishga tushishida Liquibase sxemani yangilaydi. Zaxira Toshkent vaqti bilan har kuni 03:15 da yaratiladi. Mahalliy nusxa avtomatik shifrlanmaydi yoki o‘chirilmaydi. Disk joyini kuzating va nusxalarni himoyalangan boshqa joyda saqlang. PostgreSQL rollari va huquqlari alohida zaxiralanadi.

## 3. Sinxronlash

Sayt ishlab turganida /etc/sahar/sync.env fayliga SITE_LOGIN, SITE_PASSWORD, JAVA_LOGIN va JAVA_PASSWORD ni kiriting. SYNC_OPERATIONS=ha qo‘yilsa ombor va xodimlar ham ko‘chadi. Avval sinov bazasida tekshiring.

    sudo systemctl enable --now sahar-sync.service
    sudo journalctl -u sahar-sync -n 20 --no-pager

Sinxronlash bir tomonlama. Jurnalda savdo summalari bo‘lishi mumkin. Jurnalga kirishni cheklang.

## 4. Telegram

Avval ULASH.md bo‘yicha bitta shaxsiy botni Java rejimida ulang. So‘ng o‘sha jarayonni Ctrl+C bilan to‘xtating. Hosil bo‘lgan automation/.owner.json faylini himoyalangan kanal orqali serverga olib o‘ting. U shaxsiy bot ID si, egasi va tasdiqlangan rejalarni saqlaydi. Eski faol botning holatini almashtirmang va nusxani gitga kiritmang.

    sudo install -o sahar-bot -g sahar-bot -m 600 automation/.owner.json /var/lib/sahar-bot/.owner.json

/etc/sahar/bot.env fayliga aynan shu bot uchun SAHAR_OWNER_TOKEN, SAHAR_OWNER_ID va Java adminining SAHAR_USER, SAHAR_PASSWORD qiymatlarini kiriting. AI yoki ovoz kerak bo‘lsa automation/README.md va automation/TELEFON.md bo‘yicha sozlang. Mijozlar botini ishlatmang. Xabar yuborishga tayyor bo‘lganda SAHAR_LIVE=yes ni yoqing. Eski reja yoki hisobot darhol yuborilishi mumkin. Qo‘ng‘iroq va aksiya standart holatda o‘chiq.

    sudo systemctl enable --now sahar-bot.service
    sudo systemctl status sahar-api sahar-bot sahar-sync sahar-backup.timer

Bot ishga tushganda akkaunt va chatni qayta tekshiradi. Tasdiqlangan holat bo‘lmasa, ishga tushmaydi. Telegramda /hisobot ni tekshiring. Jarayon uzilib, xabar yuborilgan, lekin holat hali yozilmagan bo‘lsa, xabar takrorlanishi mumkin.

## 5. To‘xtatish

    sudo systemctl disable --now sahar-bot sahar-sync sahar-backup.timer sahar-api

Bu buyruq bazani orqaga qaytarmaydi. Eski versiyaga qaytish zarur bo‘lsa nusxani alohida bazada tiklang, hisobotlarni solishtiring va server konfiguratsiyasini o‘sha bazaga yo‘naltiring. Asl bazani saqlang.
