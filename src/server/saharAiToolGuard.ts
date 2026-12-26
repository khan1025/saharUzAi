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
  prepare_close_pos_shift: 'ai.system.audit',
  prepare_confirm_shift_handover: 'ai.system.audit',
};

/**
 * Strict Intent Whitelist: which tools may even be exposed/executed for a given intent.
 * Strategy, programming, general calculation, and casual intents stay strictly [].
 */
export const ALLOWED_TOOLS_BY_INTENT: Record<AiIntent, string[]> = {
  // Real-time Sales & POS
  DAILY_SALES: ['get_today_sales', 'get_pos_shift_analytics', 'get_sales_by_period'],
  SALES_ANALYSIS: ['get_today_sales', 'get_sales_by_period', 'get_sales_by_date', 'get_branch_statistics', 'get_average_order_value'],
  SALES_COMPARISON: ['get_today_sales', 'get_sales_by_period', 'get_sales_by_date'],
  POS_ANALYSIS: ['get_pos_shift_analytics', 'get_today_sales', 'get_orders_summary'],
  EMPLOYEE_ANALYSIS: ['get_pos_shift_analytics', 'get_courier_assignments'],

  // Digital Administrator 2.0 Intents
  COMMAND_CENTER: ['get_command_center_summary', 'get_system_health_and_audit'],
  DAILY_BRIEFING: ['get_daily_briefing', 'get_today_sales'],
  SMART_SEARCH: ['smart_search_business', 'get_product_info', 'get_order_status', 'get_customer_details'],
  RECONCILIATION: ['run_reconciliation_audit', 'get_system_health_and_audit'],
  TASK_MANAGEMENT: ['manage_ai_tasks'],
  SMART_REORDERING: ['get_smart_reorder_plan', 'get_low_stock_products', 'get_supplier_analytics', 'prepare_supplier_po'],
  POS_CLOSING: ['get_pos_closing_and_handover', 'get_pos_shift_analytics', 'prepare_close_pos_shift'],
  SHIFT_HANDOVER: ['get_pos_closing_and_handover', 'prepare_confirm_shift_handover'],
  PRICE_MANAGER: ['preview_smart_price_change', 'prepare_bulk_price_update', 'prepare_change_price', 'get_product_info'],
  DOCUMENT_ASSISTANT: ['get_smart_invoice_analysis', 'prepare_inventory_inbound'],

  // Finance & Profit
  PROFIT_ANALYSIS: ['get_daily_profit', 'get_monthly_profit', 'get_financial_summary', 'get_sales_by_period'],
  FINANCIAL_ANALYSIS: ['get_financial_summary', 'get_daily_profit', 'get_monthly_profit', 'get_sales_by_period', 'get_cashback_statistics'],
  EXPENSE_ANALYSIS: ['get_financial_summary', 'get_monthly_profit', 'get_supplier_analytics'],

  // Products & Inventory & Suppliers
  PRODUCT_ANALYSIS: ['get_top_selling_products', 'get_low_selling_products', 'get_product_info', 'get_product_details', 'get_category_statistics', 'get_category_analytics', 'get_product_search_statistics', 'get_smart_invoice_analysis'],
  PRODUCT_MANAGEMENT: ['get_product_info', 'get_product_details', 'prepare_create_product', 'prepare_update_product', 'prepare_change_price', 'prepare_bulk_price_update'],
  LOW_STOCK: ['get_low_stock_products', 'get_inventory_summary', 'get_inventory_statistics', 'get_inventory_movements_and_expiry'],
  OUT_OF_STOCK: ['get_low_stock_products', 'get_inventory_summary', 'get_inventory_statistics'],
  TOP_SELLING_PRODUCTS: ['get_top_selling_products', 'get_category_statistics', 'get_category_analytics'],
  INVENTORY_ANALYSIS: ['get_inventory_summary', 'get_inventory_statistics', 'get_low_stock_products', 'get_slow_moving_products', 'get_inventory_movements_and_expiry', 'get_smart_invoice_analysis'],
  INVOICE_PROCESSING: ['get_smart_invoice_analysis', 'get_supplier_analytics', 'get_product_info', 'get_inventory_summary', 'prepare_inventory_inbound'],
  SUPPLIER_ANALYSIS: ['get_supplier_analytics', 'get_low_stock_products', 'prepare_supplier_po', 'prepare_inventory_inbound', 'get_smart_invoice_analysis'],

  // Customers & Cashback
  CUSTOMER_ANALYSIS: ['get_customer_statistics', 'get_top_customers', 'get_customer_details', 'get_customer_retention_metrics', 'get_bot_visitors'],
  CASHBACK_ANALYSIS: ['get_cashback_statistics', 'get_cashback_analytics', 'get_customer_details'],

  // Orders & Delivery
  ORDER_ANALYSIS: ['get_order_statistics', 'get_orders_summary', 'get_order_status', 'get_average_order_value'],
  ORDER_LOOKUP: ['get_order_status', 'get_orders_summary'],
  ORDER_MANAGEMENT: ['get_order_status', 'get_orders_summary', 'prepare_order_status_change'],
  DELIVERY_ANALYSIS: ['get_delivery_metrics', 'get_courier_assignments', 'get_order_statistics'],
  COURIER_ANALYSIS: ['get_courier_assignments', 'get_delivery_metrics'],

  // Forecast, Reports, System Audit & Action Engine
  BUSINESS_FORECAST: ['get_sales_and_demand_forecast', 'get_sales_by_period', 'get_low_stock_products', 'get_inventory_movements_and_expiry'],
  REPORT_GENERATION: ['generate_business_report', 'get_financial_summary', 'get_sales_by_period'],
  SYSTEM_AUDIT: ['get_system_health_and_audit', 'run_reconciliation_audit', 'get_pos_shift_analytics', 'get_inventory_movements_and_expiry'],
  ACTION_REQUEST: [
    'get_product_info',
    'get_order_status',
    'get_low_stock_products',
    'get_customer_details',
    'get_supplier_analytics',
    'get_smart_invoice_analysis',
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
    'prepare_close_pos_shift',
    'prepare_confirm_shift_handover',
  ],

  // Marketing (with optional promo/campaign prep only for MARKETING_ASSISTANCE if user has perms)
  MARKETING_ASSISTANCE: ['get_top_selling_products', 'get_customer_retention_metrics', 'prepare_create_promo', 'prepare_marketing_campaign'],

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
