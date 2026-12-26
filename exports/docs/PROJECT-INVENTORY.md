# SAHAR.UZ — Complete Project & Module Inventory

## 1. Repository File Breakdown

| Area | Path | Count / Purpose |
|---|---|---|
| Backend Entry | `server.ts` | 24,028 lines — Express API, Persistence Engine, Telegram startup, WebSocket, Vite/dist |
| Frontend Entry | `index.html`, `src/main.tsx`, `src/App.tsx` | SPA shell, Telegram WebApp integration, role routing |
| Screens | `src/screens/` | 20 screens (Customer Shop, Catalog, Cart, Checkout, Orders, AdminEngine, UniversalPos, Cashier, Courier, ReceiptTransfer, etc.) |
| UI Components | `src/components/` | 246 files across `admin/`, `pos/`, `warehouse/`, `stock-intake/`, `cart/`, `checkout/`, `customer/`, `courier/`, `order/`, `product/`, `promo/`, `referral/`, `telegram/`, `common/` |
| Backend Services | `src/server/` | 74 files — Admin Security, Multi-Branch Engine, Analytics, SAHAR AI (20+ modules), JARVIS, GeoRouting, Printer Bridge, Backup/Reliability, Image Finder, Product Scanner, Cloud Firestore Sync |
| Shared Services | `src/services/` | 65 files — DatabaseEngine (25,961 lines), Accounting, Bonus, Cashback, Pricing, Payment Gateways (Click/Payme/Xazna/Paynet), Search, Audio, Inventory |
| Telegram Layer | `src/telegram/` | 11 files — `botService`, `webhookService`, `pollingService`, `watchdogService`, `adminBotService`, `accountingBotService`, `initDataValidator`, `keyboardService`, `notificationService`, `simulationService` |
| Migrations | `src/server/migrations/` | `dataRetentionMigration.ts`, `timezoneAndBusinessDateMigration.ts` |
| Utilities | `src/utils/` | 13 files — `kgPricing.ts`, `tashkentDate.ts`, `barcodeGenerator.tsx`, `priceLabelDocGenerator.tsx`, `saharWeightAndPricing.ts`, etc. |
| Native & Print Bridges | `ios-native-bridge/`, `scripts/print-agent/` | iOS Swift Xprinter SDK Bridge + macOS LaunchAgent print daemon (`sahar-print-agent.js`) |
| Scripts & Tests | `scripts/`, `tests/` | 53 ops/ETL/verification scripts + 4 core integration test suites + 3 audit tests |
| Deployment Configs | Root, `nginx/`, `systemd/` | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `ecosystem.config.cjs`, `nginx/sahar.uz.conf`, `systemd/sahar-bot.service` |
