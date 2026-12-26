# SAHAR.UZ — Native iOS Bluetooth Printer Bridge for Xprinter XP-365B

## Arxitektura

iOS Telegram Mini App (WKWebView) ichida Apple xavfsizlik cheklovlari tufayli brauzer darajasida `navigator.bluetooth` mavjud emas va Bluetooth Classic (SPP) bevosita ishlamaydi.

Ushbu modul **Native iOS Printer Bridge** orqali iPhone'dan Xprinter XP-365B termoprinteriga to‘g‘ridan-to‘g‘ri real ulanish va chop etish imkonini beradi:

```
SAHAR.UZ Telegram Mini App / WebApp
        ↓
window.webkit.messageHandlers.saharPrinter
        ↓
SaharPrinterBridge.swift (CoreBluetooth)
        ↓
XP-365B Bluetooth (GATT / TSPL / ESC-POS)
        ↓
Chop etish (Narx yorlig‘i 70×40 mm / 80 mm Kassa Cheki)
```

## Fayllar
- `SaharPrinterBridge.swift`: CoreBluetooth orqali qurilmalarni qidirish, ulanish, status tekshirish, TSPL va ESC/POS baytlarini paketlab uzatish.
- `XprinterSDKBridge.swift`: Xprinter rasmiy SDK standartidagi 70×40 mm TSPL va ESC/POS generatori.
- `ViewController.swift`: WKWebView konteyneri.
- `Info.plist`: `NSBluetoothAlwaysUsageDescription` va Bluetooth ruxsatlari.

## Xususiyatlar
- Haqiqiy Bluetooth permission statusini tekshirish (`CBCentralManager.authorization`).
- XP-365B modelini nom va GATT servislari bo‘yicha avtomatik filtrlash.
- 128 baytlik MTU paketlash (printer bufer to‘lib qolishini oldini oladi).
- 70×40 mm va 58×40 mm narx yorliqlari.
- 80 mm kassa cheklari va avtomatik qirqish/uzish.
