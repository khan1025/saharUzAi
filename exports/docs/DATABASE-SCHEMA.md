# SAHAR.UZ — Complete Database Architecture & Schema Audit

## 1. Storage Engine Architecture

SAHAR.UZ does **not** use PostgreSQL or SQLite at runtime. Its live persistence architecture consists of:

1. **Primary Durable Atomic JSON Engine** (`data/sahar_central_db.json`):
   - `server.ts:saveDbToDiskAtomic()` serializes `DatabaseEngine` state, enforces anti-wipe guards protecting `products`, `inbound_receipts`, `pos_employees`, and `branches`, writes to a temp file with `fs.fsyncSync()`, and atomically renames over `data/sahar_central_db.json`.
   - Dual-persists to `src/data/centralDbFallback.json`.
   - Takes rolling snapshots in `data/backups/` via `backupService.ts` and `createDbBackup()`.
   - Boot-time reconciliation merges fallback, disk DB, rolling backup, and Firestore via `src/server/databaseMerger.ts`.
2. **Secondary Cloud Firestore Dual-Sync** (`src/server/cloudPersistenceService.ts`):
   - Project ID: `gen-lang-client-0121507471`
   - Database ID: `ai-studio-saharuzsahardana-eb70d07f-7615-4195-9b38-97891a575f3a`
   - Syncs 19 core operational collections on mutation & restores on startup.

## 2. Verified Live Collections & Record Counts

Snapshot captured: `2026-12-03T04:18:17Z`  
`data/sahar_central_db.json` size: **7,137,543 bytes** | SHA-256: `32187d4725cf4b882fb916c4f5b24b7f070fab60b5d5ccbb853acd051f3c0ac4`

| Collection / Key | Type | Local JSON Count / Keys | Firestore Sync Count |
|---|---|---|---|
| `version` | number | 2 | Local JSON only |
| `categories` | array | 30 | 30 docs |
| `products` | array | 712 | 740 docs |
| `customers` | array | 59 | 52 docs |
| `favorites` | array | 2 | Local JSON only |
| `carts` | array | 28 | Local JSON only |
| `cart_items` | array | 0 | Local JSON only |
| `delivery_addresses` | array | 22 | 22 docs |
| `orders` | array | 29 | 29 docs |
| `order_items` | array | 0 | Local JSON only |
| `order_status_history` | array | 0 | Local JSON only |
| `price_history` | array | 718 | Local JSON only |
| `inventory_movements` | array | 1609 | Local JSON only |
| `inventory_alerts` | array | 0 | Local JSON only |
| `inventory_alert_settings` | object | 8 | Local JSON only |
| `product_stock_states` | object | 0 | Local JSON only |
| `delivery_config` | object | 19 | Local JSON only |
| `order_audit_logs` | array | 0 | Local JSON only |
| `order_notifications` | array | 0 | Local JSON only |
| `courier_locations` | array | 0 | Local JSON only |
| `couriers` | array | 8 | 8 docs |
| `admins` | array | 1 | Local JSON only |
| `revoked_admin_ids` | array | 6 | Local JSON only |
| `revoked_admin_telegram_ids` | array | 0 | Local JSON only |
| `admin_sessions` | array | 13 | Local JSON only |
| `audit_logs` | array | 502 | Local JSON only |
| `analytics_events` | array | 4 | Local JSON only |
| `system_settings` | object | 23 | Local JSON only |
| `bonuses` | array | 28 | Local JSON only |
| `bonus_campaigns` | array | 2 | Local JSON only |
| `bonus_transactions` | array | 46 | Local JSON only |
| `product_restock_subscriptions` | array | 0 | Local JSON only |
| `notification_preferences` | object | 1 | Local JSON only |
| `app_notifications` | array | 233 | Local JSON only |
| `referrals` | array | 2 | Local JSON only |
| `referral_settings` | object | 8 | Local JSON only |
| `referral_audit_logs` | array | 1 | Local JSON only |
| `promotions` | array | 4 | Local JSON only |
| `product_bundles` | array | 3 | Local JSON only |
| `product_reviews` | array | 5 | Local JSON only |
| `delivery_slots` | array | 35 | Local JSON only |
| `promo_codes` | array | 5 | Local JSON only |
| `customer_promo_code_usages` | array | 0 | Local JSON only |
| `customer_saved_promos` | array | 4 | Local JSON only |
| `daily_sales` | array | 1 | Local JSON only |
| `product_batches` | array | 828 | 828 docs |
| `inbound_receipts` | array | 209 | 209 docs |
| `product_images` | array | 0 | Local JSON only |
| `branch_stock_transfers` | array | 0 | Local JSON only |
| `suppliers` | array | 136 | 136 docs |
| `supplier_payments` | array | 22 | Local JSON only |
| `bread_records` | array | 3 | Local JSON only |
| `purchase_orders` | array | 0 | Local JSON only |
| `customer_receivables` | array | 1 | Local JSON only |
| `expenses` | array | 2 | 2 docs |
| `expense_categories` | array | 17 | Local JSON only |
| `accounting_transactions` | array | 213 | 213 docs |
| `daily_closings` | array | 4 | 5 docs |
| `cash_register_reports` | array | 6 | 6 docs |
| `cash_transactions` | array | 1 | Local JSON only |
| `purchases` | array | 0 | Local JSON only |
| `stock_movements` | array | 6 | 111 docs |
| `inventory_sessions` | array | 0 | Local JSON only |
| `print_jobs` | array | 0 | Local JSON only |
| `cashback_ledger` | array | 26 | Local JSON only |
| `customer_loyalty_accounts` | array | 67 | Local JSON only |
| `loyalty_transactions` | array | 32 | Local JSON only |
| `offline_sales` | array | 19 | Local JSON only |
| `inventory_write_offs` | array | 0 | Local JSON only |
| `cashback_settings` | object | 12 | Local JSON only |
| `printers` | array | 4 | Local JSON only |
| `pos_print_jobs` | array | 0 | Local JSON only |
| `auto_print_jobs` | array | 0 | Local JSON only |
| `print_agents` | array | 0 | Local JSON only |
| `print_settings` | object | 12 | Local JSON only |
| `payments` | array | 0 | Local JSON only |
| `payment_settings` | object | 17 | Local JSON only |
| `daily_growth_targets` | array | 1 | Local JSON only |
| `growth_recommendations` | array | 4 | Local JSON only |
| `growth_history` | array | 1 | Local JSON only |
| `cash_accounts` | array | 3 | Local JSON only |
| `settings` | object | 3 | Local JSON only |
| `ai_action_requests` | array | 10 | Local JSON only |
| `ai_action_approvals` | array | 9 | Local JSON only |
| `ai_action_executions` | array | 8 | Local JSON only |
| `ai_audit_logs` | array | 35 | Local JSON only |
| `ai_user_preferences` | array | 0 | Local JSON only |
| `ai_knowledge_documents` | array | 0 | Local JSON only |
| `ai_usage_logs` | array | 7 | Local JSON only |
| `ai_system_alerts` | array | 1 | Local JSON only |
| `ai_model_configs` | object | 9 | Local JSON only |
| `ai_reports` | array | 1 | Local JSON only |
| `ai_knowledge_items` | array | 7 | Local JSON only |
| `ai_knowledge_versions` | array | 8 | Local JSON only |
| `ai_memories` | array | 1 | Local JSON only |
| `ai_memory_relations` | array | 1 | Local JSON only |
| `ai_knowledge_sources` | array | 2 | Local JSON only |
| `ai_knowledge_approvals` | array | 1 | Local JSON only |
| `ai_feedback` | array | 0 | Local JSON only |
| `ai_learning_events` | array | 3 | Local JSON only |
| `ai_knowledge_embeddings` | array | 8 | Local JSON only |
| `ai_unanswered_queries` | array | 0 | Local JSON only |
| `ai_evaluation_cases` | array | 4 | Local JSON only |
| `ai_evaluation_results` | array | 0 | Local JSON only |
| `pos_shifts` | array | 1 | Local JSON only |
| `ai_smart_invoices` | array | 3 | Local JSON only |
| `ai_tasks` | array | 3 | Local JSON only |
| `ai_briefings` | array | 11 | Local JSON only |
| `ai_shift_handovers` | array | 1 | Local JSON only |
| `ai_smart_documents` | array | 1 | Local JSON only |
| `customer_returns` | array | 0 | Local JSON only |
| `ai_briefing_config` | object | 7 | Local JSON only |
| `supplier_products` | array | 1 | Local JSON only |
| `supplier_returns` | array | 0 | Local JSON only |
| `return_reasons` | array | 9 | Local JSON only |
| `return_settings` | object | 4 | Local JSON only |
| `courier_assignments` | array | 0 | Local JSON only |
| `courier_order_offers` | array | 0 | Local JSON only |
| `courier_reject_logs` | array | 0 | Local JSON only |
| `support_tickets` | array | 2 | Local JSON only |
| `ai_personal_memory` | array | 0 | Local JSON only |
| `ai_research_records` | array | 0 | Local JSON only |
| `ai_research_sources` | array | 0 | Local JSON only |
| `ai_knowledge_gaps` | array | 0 | Local JSON only |
| `ai_generated_questions` | array | 0 | Local JSON only |
| `ai_question_responses` | array | 0 | Local JSON only |
| `ai_proactive_config` | object | 9 | Local JSON only |
| `super_admin_notification_settings` | object | 5 | Local JSON only |
| `branches` | array | 2 | 2 docs |
| `branch_inventory` | array | 712 | Local JSON only |
| `branch_inventory_transactions` | array | 4 | Local JSON only |
| `daily_branch_reports` | array | 8 | Local JSON only |
| `daily_consolidated_reports` | array | 6 | Local JSON only |
| `delivery_zones` | array | 14 | Local JSON only |
| `intake_drafts` | array | 0 | Local JSON only |
| `pos_employees` | array | 4 | 4 docs |
| `pos_sessions` | array | 0 | 0 docs |
| `pos_audit_logs` | array | 0 | 0 docs |

## 3. Critical Relationships

- **Multi-Branch Inventory**: `branches (id)` ← `branch_inventory (branch_id, product_id)` ← `products (id)`, tracked via `branch_inventory_transactions`.
- **POS Employees & Cashiers**: `branches (id)` ← `pos_employees (employee_id, branch_id, pin_hash, allowed_registers, role, permissions, status)` ← `pos_sessions` / `pos_audit_logs` / `offline_sales`.
- **Warehouse & FIFO Batches**: `suppliers (id)` ← `inbound_receipts (id)` ← `product_batches (id, productId, remainingQty)` ← `inventory_movements`.
- **Orders & Delivery**: `customers (id, telegram_user_id)` ← `orders (id, branch_id, courier_id)` ← `couriers (id)`, `delivery_addresses`, `delivery_zones`.
- **Financial & Loyalty**: `cashback_ledger`, `customer_loyalty_accounts`, `loyalty_transactions`, `accounting_transactions`, `cash_register_reports`, `daily_closings`, `expenses`, `supplier_payments`.
- **SAHAR AI & JARVIS**: `ai_knowledge_items`, `ai_knowledge_embeddings`, `ai_memories`, `ai_action_requests`, `ai_action_approvals`, `ai_action_executions`, `ai_smart_invoices`, `ai_briefings`.
