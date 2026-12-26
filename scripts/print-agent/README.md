# SAHAR.UZ — Xprinter XP-365B Permanent Print Agent (macOS)

Bu servis do‘kondagi MacBook kompyuterida doimiy fon rejimida ishlab, SAHAR.UZ backend’idagi chop etish navbatidan (Print Queue) yangi buyurtma va savdo cheklarini avtomatik qabul qiladi hamda Bluetooth orqali ulangan **Xprinter XP-365B** printeridan chekni avtomatik chiqaradi.

Kassir yoki administrator hech qanday "Chop etish" tugmasini bosishi talab qilinmaydi!

## Xususiyatlari:
1. **To'liq avtomatik**: Onlayn buyurtma Telegram Mini App orqali tushishi yoki kassir POS orqali savdoni yakunlashi bilanoq chek printerdan chiqadi.
2. **MacBook LaunchAgent**: Kompyuter o'chib yoqilganda ham avtomatik qayta ishga tushadi.
3. **Idempotency**: Qayta urinishlar yoki qayta uzatishlar bitta chekni bir necha marta nazoratsiz chiqarib yubormaydi.
4. **Offline / Sleep himoyasi**: MacBook uyqu rejimiga kirsa yoki Bluetooth uzilsa, vazifalar navbatda (Pending) saqlanib turadi va qayta ulanganda davom ettiriladi.
5. **Admin Engine Monitoring**: Admin panelda printer va agent holati, navbatdagi vazifalar, oxirgi chop etilgan cheklar real vaqtda ko'rinib turadi.

## O'rnatish (MacBook terminalida 1 daqiqada):

```bash
chmod +x ./scripts/print-agent/install-macos-agent.sh
./scripts/print-agent/install-macos-agent.sh
```

## Sinov yoki qo'lda ishga tushirish:
```bash
./scripts/print-agent/start-agent.sh
```
