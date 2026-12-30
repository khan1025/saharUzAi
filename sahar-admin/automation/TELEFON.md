# SAHAR AI ovozli suhbat

Telegramdagi ovozli xabarlar va oddiy telefon qo‘ng‘iroqlari alohida ishlaydi. Telegram bot shaxsiy Telegram qo‘ng‘irog‘ini boshlamaydi. Telefon integratsiyasi ixtiyoriy. Haqiqiy raqam, kalit va tayyor agent arxivda yo‘q.

## Telegram

README.md va .env.example bo‘yicha STT va Azure Speech sozlang. “Savdo qanday?”, “Ombor”, “Reja”, “Aksiya”, “Maslahat” hamda “Savdoni qanday oshiramiz?” iboralarini ishlating. Ovozli so‘rovga matn va sozlangan bo‘lsa ovozli javob keladi. Uzun ro‘yxatning dastlabki qismi o‘qiladi. /maslahat mavjud AI modeliga jamlangan raqamlarni yuboradi. Model ishlamasa qoidalar asosida tavsiya beriladi.

## Telefon

1. ElevenLabs Agents hisobida alohida suhbat agenti va chiqish qo‘ng‘iroqlari uchun mos Twilio raqami kerak. Agent tilini va ovozini o‘zbekcha suhbatda alohida sinang. AGENT-UZ.txt ichidagi birinchi xabar va ko‘rsatmani tegishli maydonlarga kiriting. {{sahar_report}} o‘zgaruvchisini aynan saqlang. Agentga moliyaviy vosita bermang. Suhbat saqlanishi, yozib olinishi, telefon tariflari va manzil bo‘yicha xizmatni operator sozlamalaridan tekshiring.
2. Faqat serverdagi automation/.env faylida ELEVENLABS_API_KEY, SAHAR_AGENT_ID, SAHAR_TWILIO_NUMBER_ID va SAHAR_OWNER_PHONE qiymatlarini sozlang. ID uchun ElevenLabs tizimidagi telefon yozuvi identifikatori kerak. Egasi raqamini xalqaro + formatida kiriting. Kodda yoki Telegramda kalit saqlamang.
3. SAHAR_PHONE=yes va asosiy xizmat uchun SAHAR_LIVE=yes qo‘yilganda egasining /call buyrug‘i yoki “Menga qo‘ng‘iroq qil” ovozli buyrug‘i tasdiq so‘raydi. 120 soniyadan keyin tugma bekor bo‘ladi. Qo‘ng‘iroq pullik bo‘lishi mumkin.
4. SAHAR_AUTO_CALL=yes faqat avtomatik terishni istasangiz yoqiladi. Kechki hisobot muvaffaqiyatli yuborilganda Toshkent vaqti bilan 21:00 dan 21:15 gacha qo‘ng‘iroq so‘rovi beriladi. Qo‘lda va avtomatik rejimlarga umumiy chegara kuniga bitta urinish. Bir nusxa ishlating. Operator javobi noaniq bo‘lsa ham avtomatik qayta terilmaydi. Telegram xabarlari mustaqil qoladi.
5. SAHAR_CALL_TOTALS=no holatida telefon xizmatiga savdo summalari berilmaydi. yes bo‘lsa jamlangan hisobot va uchta tavsiya tashqi agentga yuboriladi. Raqamga kim javob bergani texnik tekshirilmaydi. Umumiy telefon yoki maxfiy ma’lumotlar uchun no qoldiring. Twilio yozuvi so‘rovda o‘chiriladi. Agent provayderining saqlash siyosatini ham alohida sozlang.
6. Ishga tushirishdan oldin node --test *.test.mjs sinovlarini bajaring. Qo‘ng‘iroq qabul qilingani faqat operator so‘rovni olganini bildiradi. Haqiqiy suhbat bo‘lgani tekshirilmaydi.

## Qolgan ishlar

- Haqiqiy raqam, agent, o‘zbekcha ovoz, STT, AI va Telegramni birgalikda sinash.
- GitHub bilan birlashtirish, filiallar, uskunalar, xavfsizlik, zaxira va yakuniy ishga tushirish.
