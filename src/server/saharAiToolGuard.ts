import { AiIntent, AiPermission, UserAuthContext } from './saharAiTypes';
import { hasAiPermission } from './saharAiPermissions';

/**
 * Required AI permission for every SAHAR AI tool.
 *undefined means safe pure computation with no private/DB access.
 */
export const TOOL_REQUIRED_PERMISSION: Record<string, AiPermission | undefined> = {
  // Sales & POS
  get_today_sales: 'ai.pos.read', // Cashier is row-scoped inside tool executor; admins get store totals
  get_sales_by_date: 'ai.sales.read',
  get_sales_by_period: 'ai.sales.read',
  get_branch_statistics: 'ai.sales.read',
  get_average_order_value: 'ai.sales.read',
  get_pos_shift_analytics: 'ai.pos.read',
  get_sales_and_demand_forecast: 'ai.sales.read',

  // Finance & Profit
  get_daily_profit: 'ai.finance.read',
  get_monthly_profit: 'ai.finance.read',
  get_financial_summary: 'ai.finance.read',
  calculate_financial_metrics: undefined,

  // Products & Inventory
  get_top_selling_products: 'ai.sales.read',
  get_low_selling_products: 'ai.inventory.read',
  get_low_stock_products: 'ai.inventory.read',
  get_slow_moving_products: 'ai.inventory.read',
  get_product_search_statistics: 'ai.inventory.read',
  get_inventory_statistics: 'ai.inventory.read',
  get_inventory_summary: 'ai.inventory.read',
  get_product_info: 'ai.inventory.read', // Cashier receives price/stock only (costPrice/margin stripped)
  get_product_details: 'ai.inventory.read',
  get_category_statistics: 'ai.sales.read',
  get_category_analytics: 'ai.sales.read',
  get_inventory_movements_and_expiry: 'ai.inventory.read',
  get_smart_invoice_analysis: 'ai.inventory.adjust',

  // Suppliers
  get_supplier_analytics: 'ai.suppliers.read',

  // Orders & Delivery
  get_order_statistics: 'ai.orders.read',
  get_orders_summary: 'ai.orders.read',
  get_order_status: 'ai.orders.read',
  get_courier_assignments: 'ai.orders.read',
  get_delivery_metrics: 'ai.orders.read',

  // Customers & Cashback & Traffic
  get_customer_statistics: 'ai.customers.read',
  get_top_customers: 'ai.customers.read',
  get_customer_details: 'ai.customers.read',
  get_customer_retention_metrics: 'ai.customers.read',
  get_bot_visitors: 'ai.customers.read',
  get_cashback_statistics: 'ai.customers.read',
  get_cashback_analytics: 'ai.customers.read',

  // Reports & System Audit
  generate_business_report: 'ai.reports.export',
  get_system_health_and_audit: 'ai.system.audit',

  // Digital Administrator 2.0 (ADMIN & SUPER_ADMIN enforced in tool executor too)
  get_command_center_summary: 'ai.system.audit',
  get_daily_briefing: 'ai.sales.read',
  smart_search_business: 'ai.sales.read',
  run_reconciliation_audit: 'ai.system.audit',
  manage_ai_tasks: 'ai.system.audit',
  get_smart_reorder_plan: 'ai.inventory.read',
  get_pos_closing_and_handover: 'ai.system.audit',
  get_business_advisor_insights: 'ai.finance.read',
  preview_smart_price_change: 'ai.products.update',
  scan_low_margin_products: 'ai.products.update',
  get_banners_list: 'ai.marketing.use',
  get_bundles_list: 'ai.marketing.use',
  get_categories_list: 'ai.products.create',
  get_couriers_and_delivery_config: 'ai.orders.read',
  get_customer_reviews: 'ai.marketing.use',
  send_daily_briefing_telegram_now: 'ai.system.audit',
  compare_price_list_csv: 'ai.products.update',
  get_inactive_customers_for_winback: 'ai.customers.read',
  find_products_missing_descriptions: 'ai.products.update',
  get_expiring_products: 'ai.inventory.read',
  get_low_stock_grouped_by_supplier: 'ai.suppliers.read',
  audit_catalog_images_and_duplicates: 'ai.products.update',
  get_loyalty_and_referral_settings: 'ai.marketing.use',
  audit_cashier_shifts_and_cancellations: 'ai.system.audit',
  get_branches_daily_comparison: 'ai.sales.read',
  get_abc_peak_hours_and_dead_stock: 'ai.finance.read',
  get_system_incidents_and_printers_status: 'ai.system.audit',
  get_shortcuts_and_quick_templates: 'ai.system.audit',
  run_owner_macro: 'ai.sales.read',
  get_store_settings_summary: 'ai.system.audit',
  get_terminals_and_live_deliveries: 'ai.orders.read',
  get_staff_directory: 'ai.system.audit',
  get_cleanup_and_cloud_status: 'ai.system.audit',
  get_business_rules_and_memory: 'ai.knowledge.read',
  get_waybill_ocr_status: 'ai.invoices.manage',

  // Human-in-the-Loop Action Preparation Tools
  prepare_create_product: 'ai.products.create',
  prepare_update_product: 'ai.products.update',
  prepare_change_price: 'ai.products.update',
  prepare_bulk_price_update: 'ai.products.update',
  prepare_inventory_inbound: 'ai.inventory.adjust',
  prepare_inventory_writeoff: 'ai.inventory.adjust',
  prepare_order_status_change: 'ai.orders.update',
  prepare_create_promo: 'ai.marketing.use',
  prepare_cashback_adjustment: 'ai.cashback.manage',
  prepare_supplier_po: 'ai.suppliers.read',
  prepare_marketing_campaign: 'ai.marketing.use',
  prepare_create_banner: 'ai.marketing.use',
  prepare_update_banner: 'ai.marketing.use',
  prepare_delete_banner: 'ai.marketing.use',
  prepare_create_flash_sale: 'ai.marketing.use',
  prepare_telegram_broadcast: 'ai.marketing.use',
  prepare_create_bundle: 'ai.marketing.use',
  prepare_create_category: 'ai.products.create',
  prepare_update_category: 'ai.products.update',
  prepare_toggle_product_availability: 'ai.products.update',
  prepare_assign_courier: 'ai.orders.update',
  prepare_update_delivery_config: 'ai.system.audit',
  prepare_moderate_review: 'ai.marketing.use',
  prepare_configure_daily_briefing: 'ai.system.audit',
  prepare_pay_supplier_debt: 'ai.finance.read',
  prepare_create_expense: 'ai.finance.read',
  prepare_close_pos_shift: 'ai.system.audit',
  prepare_confirm_shift_handover: 'ai.system.audit',
  prepare_find_product_images: 'ai.products.update',
  prepare_update_cashback_settings: 'ai.marketing.use',
  prepare_update_referral_settings: 'ai.marketing.use',
  prepare_create_backup: 'ai.system.audit',
  prepare_record_return: 'ai.orders.update',
  prepare_send_direct_telegram: 'ai.marketing.use',
  prepare_update_store_settings: 'ai.system.audit',
  prepare_print_job: 'ai.system.audit',
  prepare_update_staff_status: 'ai.system.audit',
  prepare_cleanup_test_data: 'ai.system.audit',
  prepare_save_business_rule: 'ai.knowledge.manage',
};

/**
 * Strict Intent Whitelist: which tools may even be exposed/executed for a given intent.
 * Strategy, programming, general calculation, and casual intents stay strictly [].
 */
export const ALLOWED_TOOLS_BY_INTENT: Record<AiIntent, string[]> = {
  // Real-time Sales & POS
  DAILY_SALES: ['get_today_sales', 'get_pos_shift_analytics', 'get_sales_by_period', 'get_branches_daily_comparison'],
  SALES_ANALYSIS: ['get_today_sales', 'get_sales_by_period', 'get_sales_by_date', 'get_branch_statistics', 'get_branches_daily_comparison', 'get_abc_peak_hours_and_dead_stock', 'get_average_order_value'],
  SALES_COMPARISON: ['get_today_sales', 'get_sales_by_period', 'get_sales_by_date', 'get_branches_daily_comparison'],
  POS_ANALYSIS: ['get_pos_shift_analytics', 'get_today_sales', 'get_orders_summary', 'get_system_incidents_and_printers_status'],
  EMPLOYEE_ANALYSIS: ['get_pos_shift_analytics', 'get_staff_directory', 'get_courier_assignments', 'audit_cashier_shifts_and_cancellations', 'get_abc_peak_hours_and_dead_stock'],

  // Digital Administrator 2.0 Intents
  COMMAND_CENTER: ['get_command_center_summary', 'run_owner_macro', 'get_store_settings_summary', 'get_terminals_and_live_deliveries', 'get_cleanup_and_cloud_status', 'get_system_health_and_audit', 'audit_cashier_shifts_and_cancellations', 'get_system_incidents_and_printers_status'],
  DAILY_BRIEFING: ['get_daily_briefing', 'run_owner_macro', 'get_today_sales', 'send_daily_briefing_telegram_now', 'prepare_configure_daily_briefing'],
  SMART_SEARCH: ['smart_search_business', 'get_product_info', 'get_order_status', 'get_customer_details'],
  RECONCILIATION: ['run_reconciliation_audit', 'get_terminals_and_live_deliveries', 'get_system_health_and_audit', 'audit_cashier_shifts_and_cancellations'],
  TASK_MANAGEMENT: ['manage_ai_tasks', 'get_business_rules_and_memory', 'prepare_save_business_rule'],
  SMART_REORDERING: ['get_smart_reorder_plan', 'get_low_stock_products', 'get_low_stock_grouped_by_supplier', 'get_supplier_analytics', 'prepare_supplier_po'],
  POS_CLOSING: ['get_pos_closing_and_handover', 'get_pos_shift_analytics', 'audit_cashier_shifts_and_cancellations', 'prepare_close_pos_shift'],
  SHIFT_HANDOVER: ['get_pos_closing_and_handover', 'prepare_confirm_shift_handover'],
  PRICE_MANAGER: ['preview_smart_price_change', 'scan_low_margin_products', 'run_owner_macro', 'compare_price_list_csv', 'get_expiring_products', 'prepare_bulk_price_update', 'prepare_change_price', 'get_product_info', 'get_business_rules_and_memory', 'prepare_save_business_rule'],
  DOCUMENT_ASSISTANT: ['get_smart_invoice_analysis', 'get_waybill_ocr_status', 'compare_price_list_csv', 'prepare_inventory_inbound', 'prepare_create_expense'],

  // Finance & Profit
  PROFIT_ANALYSIS: ['get_daily_profit', 'get_monthly_profit', 'get_financial_summary', 'get_sales_by_period'],
  FINANCIAL_ANALYSIS: ['get_financial_summary', 'get_daily_profit', 'get_monthly_profit', 'get_sales_by_period', 'get_cashback_statistics'],
  EXPENSE_ANALYSIS: ['get_financial_summary', 'get_monthly_profit', 'get_supplier_analytics', 'prepare_create_expense', 'prepare_pay_supplier_debt'],

  // Products & Inventory & Suppliers
  PRODUCT_ANALYSIS: ['get_top_selling_products', 'get_low_selling_products', 'get_product_info', 'get_product_details', 'get_category_statistics', 'get_category_analytics', 'get_product_search_statistics', 'get_smart_invoice_analysis', 'find_products_missing_descriptions', 'audit_catalog_images_and_duplicates'],
  PRODUCT_MANAGEMENT: ['get_product_info', 'get_product_details', 'get_categories_list', 'find_products_missing_descriptions', 'audit_catalog_images_and_duplicates', 'compare_price_list_csv', 'prepare_find_product_images', 'prepare_create_product', 'prepare_update_product', 'prepare_change_price', 'prepare_bulk_price_update', 'prepare_create_category', 'prepare_update_category', 'prepare_toggle_product_availability'],
  LOW_STOCK: ['get_low_stock_products', 'get_low_stock_grouped_by_supplier', 'get_inventory_summary', 'get_inventory_statistics', 'get_inventory_movements_and_expiry', 'get_expiring_products'],
  OUT_OF_STOCK: ['get_low_stock_products', 'get_low_stock_grouped_by_supplier', 'get_inventory_summary', 'get_inventory_statistics'],
  TOP_SELLING_PRODUCTS: ['get_top_selling_products', 'get_category_statistics', 'get_category_analytics'],
  INVENTORY_ANALYSIS: ['get_inventory_summary', 'get_inventory_statistics', 'get_low_stock_products', 'get_low_stock_grouped_by_supplier', 'get_slow_moving_products', 'get_abc_peak_hours_and_dead_stock', 'get_inventory_movements_and_expiry', 'get_expiring_products', 'get_smart_invoice_analysis'],
  INVOICE_PROCESSING: ['get_smart_invoice_analysis', 'get_waybill_ocr_status', 'get_supplier_analytics', 'get_product_info', 'get_inventory_summary', 'prepare_inventory_inbound'],
  SUPPLIER_ANALYSIS: ['get_supplier_analytics', 'get_low_stock_products', 'get_low_stock_grouped_by_supplier', 'prepare_supplier_po', 'prepare_inventory_inbound', 'prepare_pay_supplier_debt', 'get_smart_invoice_analysis'],

  // Customers & Cashback
  CUSTOMER_ANALYSIS: ['get_customer_statistics', 'get_top_customers', 'get_customer_details', 'get_customer_retention_metrics', 'get_bot_visitors', 'get_customer_reviews', 'get_inactive_customers_for_winback'],
  CASHBACK_ANALYSIS: ['get_cashback_statistics', 'get_cashback_analytics', 'get_loyalty_and_referral_settings', 'get_customer_details', 'prepare_update_cashback_settings', 'prepare_update_referral_settings'],

  // Orders & Delivery
  ORDER_ANALYSIS: ['get_order_statistics', 'get_orders_summary', 'get_order_status', 'get_average_order_value'],
  ORDER_LOOKUP: ['get_order_status', 'get_orders_summary'],
  ORDER_MANAGEMENT: ['get_order_status', 'get_orders_summary', 'get_couriers_and_delivery_config', 'prepare_order_status_change', 'prepare_assign_courier', 'prepare_record_return'],
  DELIVERY_ANALYSIS: ['get_delivery_metrics', 'get_terminals_and_live_deliveries', 'get_courier_assignments', 'get_order_statistics', 'get_couriers_and_delivery_config', 'prepare_update_delivery_config'],
  COURIER_ANALYSIS: ['get_courier_assignments', 'get_staff_directory', 'get_terminals_and_live_deliveries', 'get_delivery_metrics', 'get_couriers_and_delivery_config', 'prepare_assign_courier', 'prepare_update_staff_status'],

  // Forecast, Reports, System Audit & Action Engine
  BUSINESS_FORECAST: ['get_sales_and_demand_forecast', 'get_sales_by_period', 'get_low_stock_products', 'get_inventory_movements_and_expiry', 'get_abc_peak_hours_and_dead_stock'],
  REPORT_GENERATION: ['generate_business_report', 'get_financial_summary', 'get_sales_by_period', 'get_branches_daily_comparison', 'send_daily_briefing_telegram_now'],
  SYSTEM_AUDIT: ['get_system_health_and_audit', 'get_cleanup_and_cloud_status', 'prepare_cleanup_test_data', 'get_terminals_and_live_deliveries', 'get_staff_directory', 'prepare_update_staff_status', 'get_business_rules_and_memory', 'prepare_save_business_rule', 'get_waybill_ocr_status', 'prepare_print_job', 'get_store_settings_summary', 'prepare_update_store_settings', 'run_owner_macro', 'get_system_incidents_and_printers_status', 'get_shortcuts_and_quick_templates', 'run_reconciliation_audit', 'get_pos_shift_analytics', 'audit_cashier_shifts_and_cancellations', 'audit_catalog_images_and_duplicates', 'prepare_find_product_images', 'get_inventory_movements_and_expiry', 'prepare_create_backup'],
  ACTION_REQUEST: [
    'get_product_info',
    'get_order_status',
    'get_low_stock_products',
    'get_low_stock_grouped_by_supplier',
    'get_expiring_products',
    'audit_catalog_images_and_duplicates',
    'get_loyalty_and_referral_settings',
    'audit_cashier_shifts_and_cancellations',
    'get_customer_details',
    'get_supplier_analytics',
    'get_smart_invoice_analysis',
    'get_banners_list',
    'get_bundles_list',
    'get_categories_list',
    'get_couriers_and_delivery_config',
    'get_customer_reviews',
    'get_inactive_customers_for_winback',
    'find_products_missing_descriptions',
    'compare_price_list_csv',
    'scan_low_margin_products',
    'send_daily_briefing_telegram_now',
    'prepare_create_product',
    'prepare_update_product',
    'prepare_change_price',
    'prepare_bulk_price_update',
    'prepare_inventory_inbound',
    'prepare_inventory_writeoff',
    'prepare_order_status_change',
    'prepare_create_promo',
    'prepare_cashback_adjustment',
    'prepare_supplier_po',
    'prepare_marketing_campaign',
    'prepare_create_banner',
    'prepare_update_banner',
    'prepare_delete_banner',
    'prepare_create_flash_sale',
    'prepare_telegram_broadcast',
    'prepare_create_bundle',
    'prepare_create_category',
    'prepare_update_category',
    'prepare_toggle_product_availability',
    'prepare_assign_courier',
    'prepare_update_delivery_config',
    'prepare_moderate_review',
    'prepare_configure_daily_briefing',
    'prepare_pay_supplier_debt',
    'prepare_create_expense',
    'prepare_close_pos_shift',
    'prepare_confirm_shift_handover',
    'prepare_find_product_images',
    'prepare_update_cashback_settings',
    'prepare_update_referral_settings',
    'prepare_create_backup',
    'prepare_record_return',
    'get_branches_daily_comparison',
    'get_abc_peak_hours_and_dead_stock',
    'get_system_incidents_and_printers_status',
    'get_shortcuts_and_quick_templates',
    'run_owner_macro',
    'get_store_settings_summary',
    'prepare_send_direct_telegram',
    'prepare_update_store_settings',
    'get_terminals_and_live_deliveries',
    'get_staff_directory',
    'get_cleanup_and_cloud_status',
    'get_business_rules_and_memory',
    'get_waybill_ocr_status',
    'prepare_print_job',
    'prepare_update_staff_status',
    'prepare_cleanup_test_data',
    'prepare_save_business_rule',
  ],

  // Marketing (with optional promo/campaign/banner/flash sale/broadcast/bundle/review prep only for MARKETING_ASSISTANCE if user has perms)
  MARKETING_ASSISTANCE: [
    'get_top_selling_products',
    'get_customer_retention_metrics',
    'get_inactive_customers_for_winback',
    'find_products_missing_descriptions',
    'get_expiring_products',
    'get_loyalty_and_referral_settings',
    'get_banners_list',
    'get_bundles_list',
    'get_customer_reviews',
    'prepare_create_promo',
    'prepare_marketing_campaign',
    'prepare_create_banner',
    'prepare_update_banner',
    'prepare_delete_banner',
    'prepare_create_flash_sale',
    'prepare_telegram_broadcast',
    'prepare_create_bundle',
    'prepare_moderate_review',
    'prepare_update_product',
    'prepare_update_cashback_settings',
    'prepare_update_referral_settings',
  ],

  // Business Advisor uses real insights (Admin/Super Admin gated inside tool), while Strategy/Expansion stay []
  BUSINESS_ADVICE: ['get_business_advisor_insights'],
  BUSINESS_GROWTH: [],
  BUSINESS_EXPANSION: [],
  CUSTOMER_ACQUISITION: [],
  SOCIAL_MEDIA_GROWTH: [],
  MARKETING: [],
  INSTAGRAM_CONTENT: [],
  TELEGRAM_MARKETING: [],

  // Universal & Technical (STRICTLY NO DATABASE TOOLS ALLOWED!)
  CALCULATION: [],
  FINANCIAL_CALCULATION: ['calculate_financial_metrics'],
  KNOWLEDGE_LEARNING: [],
  KNOWLEDGE_CORRECTION: ['get_cashback_statistics', 'get_product_info'],
  KNOWLEDGE_QUERY: ['get_product_info', 'get_cashback_statistics'],
  HISTORICAL_RECALL: [],
  WEB_RESEARCH: [],
  PROACTIVE_QUESTION_ANSWER: [],
  PERSONAL_MEMORY_QUERY: [],
  REALTIME_DATE_TIME: [],
  REALTIME_WEATHER: [],
  REALTIME_CURRENCY: [],
  REALTIME_NEWS: [],
  UZ_LEGAL_INTELLIGENCE: [],
  HISTORY_KNOWLEDGE: [],
  SCIENCE_AND_GEOGRAPHY: [],
  PROGRAMMING: [],
  TECHNOLOGY: [],
  EDUCATION: [],
  WRITING: [],
  TRANSLATION: [],
  GENERAL_ASSISTANCE: [],
  CASUAL_CONVERSATION: [],
  GENERAL_QUESTION: [],
  OTHER: [],
};

/**
 * Checks if a tool is allowed for the classified intent (backwards compatible).
 */
export function isToolAllowedForIntent(toolName: string, intent: AiIntent): boolean {
  const allowed = ALLOWED_TOOLS_BY_INTENT[intent] || [];
  return allowed.includes(toolName);
}

/**
 * Checks both intent whitelist AND user RBAC permissions.
 */
export function isToolAllowedForUser(
  toolName: string,
  intent: AiIntent,
  authContext?: UserAuthContext
): { allowed: boolean; reason?: string; requiredPermission?: AiPermission } {
  if (!isToolAllowedForIntent(toolName, intent)) {
    return {
      allowed: false,
      reason: `"${toolName}" vositasi "${intent}" so‘rov turi uchun ruxsat etilmagan.`,
    };
  }

  const requiredPerm = TOOL_REQUIRED_PERMISSION[toolName];
  if (authContext && requiredPerm && !hasAiPermission(authContext, requiredPerm)) {
    return {
      allowed: false,
      requiredPermission: requiredPerm,
      reason: `Sizning rolingiz (${authContext.userRole || 'unknown'}) uchun "${requiredPerm}" huquqi berilmagan.`,
    };
  }

  return { allowed: true, requiredPermission: requiredPerm };
}

/**
 * Filters Gemini FunctionDeclarations by BOTH Intent and User RBAC permissions.
 */
export function getAllowedDeclarationsForUser<T extends { name?: string }>(
  declarations: T[],
  intent: AiIntent,
  authContext?: UserAuthContext
): T[] {
  const intentTools = ALLOWED_TOOLS_BY_INTENT[intent] || [];
  if (intentTools.length === 0) return [];
  return declarations.filter((d) => {
    if (!d.name) return false;
    return isToolAllowedForUser(d.name, intent, authContext).allowed;
  });
}

export function getToolSelectionReason(intent: AiIntent, toolsUsed: string[]): string {
  if (toolsUsed.length === 0) {
    if (intent === 'BUSINESS_GROWTH') {
      return 'Biznesni o‘stirish strategiyasi bo‘yicha maslahat — baza so‘rovi talab qilinmadi.';
    }
    if (intent === 'BUSINESS_EXPANSION') {
      return 'Filial ochish va masshtablash modeli qo‘llanildi.';
    }
    if (intent === 'CUSTOMER_ACQUISITION') {
      return 'Mijoz jalb qilish strategiyasi taqdim etildi.';
    }
    if (intent === 'SOCIAL_MEDIA_GROWTH') {
      return 'Ijtimoiy tarmoq rivojlantirish rejasi tuzildi.';
    }
    if (intent === 'PROGRAMMING' || intent === 'TECHNOLOGY') {
      return 'Texnik va dasturlash bilimlari bazasiz qo‘llanildi.';
    }
    if (intent === 'CALCULATION') {
      return 'Matematik hisob-kitob to‘g‘ridan-to‘g‘ri bajarildi.';
    }
    return 'To‘g‘ridan-to‘g‘ri intellektual javob; baza vositasi talab qilinmadi.';
  }

  return `${intent} uchun SSoT vositalar [${toolsUsed.join(', ')}] bajarildi.`;
}
