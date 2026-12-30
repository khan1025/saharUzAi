# SAHAR AI va Telegram · egasi uchun xizmat
 
Telefon integratsiyasi va ovozli javoblar uchun TELEFON.md faylini ko‘ring.
 
Aksiyani avtomatik qo‘llash uchun arxiv boshidagi AKSIYA.md faylini ko‘ring. Quyidagi eslatma rejimi SAHAR_CAMPAIGNS yoqilmaganda amal qiladi.

9.3.7 Spring Boot API bilan ishlaydigan Node.js 24 xizmati. Alohida bot kerak. Mijozlarning buyurtma boti, oldingi auto59 yoki boshqa getUpdates jarayoni bilan bir xil token ishlatmang. Dastur webhookni o‘chirmaydi. Ishga tushirishdan oldin egasi botning shaxsiy chatida /start yuboradi.

## Tekshirish

automation katalogida quyidagilarni bajaring. Paket yuklash shart emas.

    node --test *.test.mjs
    node demo.mjs

Ikkala buyruq ham haqiqiy xabar yubormaydi.

## Serverga o‘rnatish

1. Amaldagi Sahar 9.3.7 Java serveri va PostgreSQL ishlayotganini tekshiring. Mahalliy HTML namunasidan savdo olinmaydi.
2. Serverning automation katalogida .env.example dan .env nusxa yarating. Faqat xizmat foydalanuvchisiga o‘qish ruxsati bering. Maxfiy qiymatlarni chat, Git yoki arxivga yozmang.
3. SAHAR_URL manziliga server ildizini kiriting. Boshqa kompyuter uchun HTTPS ishlating. SAHAR_USER va SAHAR_PASSWORD mavjud ADMIN hisobiniki. Joriy API shu rolni talab qiladi. Xizmat login va hisobotni olish bilan cheklanadi. Alohida faqat o‘qish vakolati hali qo‘shilmagan.
4. SAHAR_OWNER_TOKEN uchun alohida bot tokeni, SAHAR_OWNER_ID uchun egasining musbat raqamli Telegram ID sini kiriting. Java xizmati ayni chatga ham hisobot yuborsa takrorlanmasligi uchun SAHAR_POS_DAILY ni o‘chiring. Eski chek xabarlari alohida ishlashi mumkin.
5. Ixtiyoriy SAHAR_AI_URL HTTPS orqali chat completions formatidagi to‘liq endpoint, SAHAR_AI_KEY hamda SAHAR_AI_MODEL. Modelga faqat jamlangan raqamlar uzatiladi. Model bo‘lmasa tavsiyalar qoidalardan olinadi. Ovoz uchun SAHAR_SPEECH_REGION va SAHAR_SPEECH_KEY bilan Azure Speech ulanadi. Hisobot matni shu xizmatga beriladi. Bu ovozli xabar, qo‘ng‘iroq emas.
6. Ishga tushirishga tayyor bo‘lganda SAHAR_LIVE=yes belgilang. Faqat bitta nusxani doimiy ishlating.

    node --env-file=.env owner.mjs

## Ish tartibi

Toshkent vaqti. Birinchi ishga tushirishda muddati kelgan hisobot va ogohlantirish darhol yuborilishi mumkin. 21:00 dan boshlab oraliq hisobot va reja, 00:05 dan keyin kechagi yakun, 08:00 dan keyin tasdiqlangan eslatma. Kunlar serverga kelgan yozuvlar asosida solishtiriladi. /hisobot va /reja shaxsiy chatda ishlaydi. Kechki reja o‘sha kuni tasdiqlanadi. Tasdiq narx, mahsulot yoki maoshni o‘zgartirmaydi.

Har daqiqada tekshiruv. Ogohlantirishlar soni o‘zgarsa qayta xabar uchun kamida 15 daqiqa kutiladi. Bir xil sonli holatlar almashsa aniqlanmasligi mumkin. Tarmoq xatosida qayta urinish bor. Telegram xabarni qabul qilib, javob qaytmasa xabar takrorlanishi mumkin. .owner.json holat faylini saqlang. Dastur ishlamagan kunlarning barcha hisobotlari qayta tiklanmaydi.

## Qolgan ishlar

1. Alohida bot, real POS server, model va ovozli xabarni jonli tekshirish.
2. Ombor nusxasini real partiyalar bilan solishtirish. Tasdiqlangan aksiyalar ijrosi va bekor qilishni qo‘shish.
3. Ovozli qo‘ng‘iroq uchun mos xizmatni tanlash va sinash.
4. GitHub loyihasi bilan birlashtirish, PostgreSQL, filiallararo sinxronlash, uskunalar va xavfsizlik sinovlari.
5. Zaxiralash, yakuniy push va do‘konda sinov.

## Ombor tahlili

/ombor buyrug‘i shaxsiy chatga to‘liq ro‘yxatni qaytaradi. 21:00 da ustuvor partiyalar va birinchi marketing taklifi rejaga kiradi. Har 15 daqiqada yangi shoshilinch holatlar tekshiriladi. Bot ma’lumotni /api/v1/snapshot orqali SaharCatalog30 yozuvidan oladi. Bu administrator huquqli xizmat butun nusxani xotirada o‘qiydi. Telegramga faqat tegishli xulosa beriladi. Serverga nusxa yuborilmagan yoki 24 soatdan eski bo‘lsa taklif chiqmaydi. Nusxa yangiligi barcha filialdagi yozuvlar to‘liqligini kafolatlamaydi.

- Sana Toshkent vaqti bo‘yicha. Muddati o‘tgan, bugun yoki ertaga tugaydigan, sanasi xato partiyalar bo‘yicha ogohlantirish beriladi. Shu filialdagi o‘sha mahsulot uchun narx taklifi berilmaydi. Bo‘sh muddat sanasi kuzatilmaydi.
- Ikki yoki uch kun qolgan mahsulot uchun sinov chegirmasi 10%. Sekin sotiladigan mahsulot uchun 5%. Narx barcha qoldiqli partiyalarning qayd etilgan tannarxidan yuqori bo‘lishi kerak. Boshqa aksiyalar va xarajatlar alohida tekshiriladi.
- Sekin sotuv mezoni oxirgi yettita to‘liq kundagi yalpi sotuv bo‘yicha qoldiq kamida 30 kunga yetishi yoki sotuv nol bo‘lishi. Filialda davr boshiga yetadigan chek tarixi, mahsulotda kamida 7 kunlik qoldiq talab qilinadi. Qaytarishlar ayrilmaydi.
- 08:00 da taklif qayta hisoblanadi. U mos kelmasa eski narx eslatmadan chiqariladi. Tavsiya tasdiqlanishi faqat eslatmani yoqadi. Savdoni bloklash, narxni o‘zgartirish va aksiya boshlash amalga oshirilmaydi.
