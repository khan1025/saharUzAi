export type AiIntent =
  | 'DAILY_SALES'
  | 'SALES_ANALYSIS'
  | 'SALES_COMPARISON'
  | 'PROFIT_ANALYSIS'
  | 'FINANCIAL_ANALYSIS'
  | 'EXPENSE_ANALYSIS'
  | 'PRODUCT_ANALYSIS'
  | 'PRODUCT_MANAGEMENT'
  | 'LOW_STOCK'
  | 'OUT_OF_STOCK'
  | 'TOP_SELLING_PRODUCTS'
  | 'CUSTOMER_ANALYSIS'
  | 'ORDER_ANALYSIS'
  | 'ORDER_LOOKUP'
  | 'ORDER_MANAGEMENT'
  | 'DELIVERY_ANALYSIS'
  | 'COURIER_ANALYSIS'
  | 'INVENTORY_ANALYSIS'
  | 'INVOICE_PROCESSING'
  | 'DOCUMENT_ASSISTANT'
  | 'COMMAND_CENTER'
  | 'DAILY_BRIEFING'
  | 'SMART_SEARCH'
  | 'RECONCILIATION'
  | 'TASK_MANAGEMENT'
  | 'SMART_REORDERING'
  | 'POS_CLOSING'
  | 'SHIFT_HANDOVER'
  | 'PRICE_MANAGER'
  | 'CASHBACK_ANALYSIS'
  | 'POS_ANALYSIS'
  | 'SUPPLIER_ANALYSIS'
  | 'EMPLOYEE_ANALYSIS'
  | 'SYSTEM_AUDIT'
  | 'REPORT_GENERATION'
  | 'BUSINESS_FORECAST'
  | 'ACTION_REQUEST'
  | 'MARKETING_ASSISTANCE'
  | 'MARKETING'
  | 'INSTAGRAM_CONTENT'
  | 'TELEGRAM_MARKETING'
  | 'BUSINESS_ADVICE'
  | 'BUSINESS_GROWTH'
  | 'BUSINESS_EXPANSION'
  | 'CUSTOMER_ACQUISITION'
  | 'SOCIAL_MEDIA_GROWTH'
  | 'FINANCIAL_CALCULATION'
  | 'GENERAL_ASSISTANCE'
  | 'GENERAL_QUESTION'
  | 'PROGRAMMING'
  | 'TECHNOLOGY'
  | 'EDUCATION'
  | 'WRITING'
  | 'TRANSLATION'
  | 'CALCULATION'
  | 'CASUAL_CONVERSATION'
  | 'KNOWLEDGE_LEARNING'
  | 'KNOWLEDGE_CORRECTION'
  | 'KNOWLEDGE_QUERY'
  | 'HISTORICAL_RECALL'
  | 'WEB_RESEARCH'
  | 'PROACTIVE_QUESTION_ANSWER'
  | 'PERSONAL_MEMORY_QUERY'
  | 'REALTIME_DATE_TIME'
  | 'REALTIME_WEATHER'
  | 'REALTIME_CURRENCY'
  | 'REALTIME_NEWS'
  | 'UZ_LEGAL_INTELLIGENCE'
  | 'HISTORY_KNOWLEDGE'
  | 'SCIENCE_AND_GEOGRAPHY'
  | 'OTHER';

export type AiPermission =
  | 'ai.invoices.manage'
  | 'ai.knowledge.read'
  | 'ai.knowledge.manage'
  | 'ai.sales.read'
  | 'ai.finance.read'
  | 'ai.inventory.read'
  | 'ai.orders.read'
  | 'ai.orders.update'
  | 'ai.products.create'
  | 'ai.products.update'
  | 'ai.inventory.adjust'
  | 'ai.customers.read'
  | 'ai.cashback.manage'
  | 'ai.suppliers.read'
  | 'ai.pos.read'
  | 'ai.marketing.use'
  | 'ai.reports.export'
  | 'ai.system.audit'
  | 'ai.settings.manage'
  | 'ai.actions.approve';

export interface ChatMessagePayload {
  role: 'user' | 'assistant' | 'model' | 'system';
  content: string;
}

export interface ConversationContext {
  lastIntent?: AiIntent;
  lastSalesAmount?: number;
  lastDate?: string;
  lastProductName?: string;
  lastOrderId?: string;
  lastCourierName?: string;
  previousUserQuery?: string;
  previousAssistantReply?: string;
}

export interface SSoTMeta {
  period: string;
  calculatedAt: string;
  source: string;
  methodology: string;
  comparisonPeriod?: string;
  completeness: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
  scopedToUser?: boolean;
}

export type AiActionType =
  | 'CREATE_PRODUCT'
  | 'UPDATE_PRODUCT'
  | 'CHANGE_PRICE'
  | 'INVENTORY_INBOUND'
  | 'INVENTORY_WRITEOFF'
  | 'CHANGE_ORDER_STATUS'
  | 'CREATE_PROMO_CODE'
  | 'ADJUST_CASHBACK'
  | 'PREPARE_SUPPLIER_PO'
  | 'PREPARE_MARKETING_CAMPAIGN'
  | 'BULK_PRICE_UPDATE'
  | 'RESTORE_PRICES'
  | 'RECONCILIATION_CORRECTION'
  | 'CLOSE_POS_SHIFT'
  | 'CONFIRM_SHIFT_HANDOVER'
  | 'CREATE_EXPENSE_FROM_DOC'
  | 'RECORD_RETURN_DOC'
  | 'CREATE_BANNER'
  | 'UPDATE_BANNER'
  | 'DELETE_BANNER'
  | 'CREATE_FLASH_SALE'
  | 'SEND_TELEGRAM_BROADCAST'
  | 'CREATE_BUNDLE'
  | 'CREATE_CATEGORY'
  | 'UPDATE_CATEGORY'
  | 'TOGGLE_PRODUCT_AVAILABILITY'
  | 'ASSIGN_COURIER'
  | 'UPDATE_DELIVERY_CONFIG'
  | 'MODERATE_REVIEW'
  | 'CONFIGURE_DAILY_BRIEFING'
  | 'PAY_SUPPLIER_DEBT'
  | 'FIND_PRODUCT_IMAGE_SUGGESTIONS'
  | 'UPDATE_CASHBACK_SETTINGS'
  | 'UPDATE_REFERRAL_SETTINGS'
  | 'CREATE_SYSTEM_BACKUP'
  | 'SEND_DIRECT_TELEGRAM_MESSAGE'
  | 'UPDATE_STORE_SETTINGS'
  | 'TRIGGER_PRINT_JOB'
  | 'UPDATE_STAFF_STATUS'
  | 'CLEANUP_TEST_DATA'
  | 'SAVE_BUSINESS_RULE';

export type AiActionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'EXECUTING'
  | 'EXECUTED'
  | 'FAILED';

export interface AiActionRequest {
  id: string;
  actionType: AiActionType;
  requiredPermission: AiPermission;
  title: string;
  summary: string;
  impactPreview: string[];
  payload: Record<string, any>;
  editedPayload?: Record<string, any>;
  payloadHash: string;
  status: AiActionStatus;
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  conversationId?: string;
  createdAt: string;
  expiresAt: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedById?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  executedAt?: string;
  executionResult?: Record<string, any>;
  executionError?: string;
}

export interface AiActionApprovalRecord {
  id: string;
  actionRequestId: string;
  decision: 'APPROVED' | 'REJECTED';
  actorId: string;
  actorName: string;
  actorRole: string;
  comment?: string;
  editedFields?: string[];
  previousPayloadHash: string;
  finalPayloadHash: string;
  createdAt: string;
}

export interface AiActionExecutionRecord {
  id: string;
  actionRequestId: string;
  actionType: AiActionType;
  idempotencyKey: string;
  status: 'EXECUTED' | 'FAILED';
  executedById: string;
  executedByName: string;
  result?: Record<string, any>;
  error?: string;
  durationMs: number;
  createdAt: string;
}

export interface AiAuditLogEntry {
  id: string;
  eventType:
    | 'CHAT_QUERY'
    | 'TOOL_EXECUTED'
    | 'TOOL_BLOCKED'
    | 'ACTION_PREPARED'
    | 'ACTION_EDITED'
    | 'ACTION_APPROVED'
    | 'ACTION_REJECTED'
    | 'ACTION_EXECUTED'
    | 'ACTION_FAILED'
    | 'REPORT_GENERATED'
    | 'CONFIG_UPDATED'
    | 'KNOWLEDGE_UPDATED'
    | 'KNOWLEDGE_LEARNED'
    | 'KNOWLEDGE_APPROVED'
    | 'FEEDBACK_CORRECTION'
    | 'WEB_RESEARCH_COMPLETED'
    | 'GAP_DETECTED'
    | 'PROACTIVE_QUESTION_ASKED'
    | 'PROACTIVE_QUESTION_ANSWERED'
    | 'PERSONAL_MEMORY_UPDATED'
    | 'HISTORICAL_RECALL_EXECUTED'
    | 'REALTIME_QUERY'
    | 'LEGAL_RESEARCH'
    | 'SECURITY_BLOCKED';
  actorId: string;
  actorName: string;
  actorRole: string;
  intent?: string;
  toolName?: string;
  actionRequestId?: string;
  details: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface AiKnowledgeDocument {
  id: string;
  title: string;
  category: 'POLICY' | 'FINANCE' | 'INVENTORY' | 'POS' | 'MARKETING' | 'CUSTOM';
  content: string;
  tags: string[];
  isActive: boolean;
  isSystem?: boolean;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiUsageLogEntry {
  id: string;
  userId: string;
  userRole: string;
  intent: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  toolsCount: number;
  success: boolean;
  error?: string;
  createdAt: string;
}

export interface AiSystemAlert {
  id: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  category: 'AI_ERROR' | 'CONSISTENCY' | 'INVENTORY' | 'CASH_VARIANCE' | 'SECURITY';
  title: string;
  message: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  createdAt: string;
}

export interface AiModelConfig {
  primaryModel: string;
  fallbackModel: string;
  temperature: number;
  maxToolIterations: number;
  actionExpiryMinutes: number;
  enableAlgorithmicFallback: boolean;
  rateLimitPerMinute: number;
  updatedAt: string;
  updatedBy: string;
}

export interface AiUserPreference {
  userId: string;
  preferredLanguage: 'uz' | 'ru' | 'en';
  responseStyle: 'concise' | 'detailed';
  updatedAt: string;
}

export type AiReportType =
  | 'KUNLIK'
  | 'HAFTALIK'
  | 'OYLIK'
  | 'SOF_FOYDA'
  | 'OMBOR'
  | 'MAHSULOTLAR'
  | 'KASSIRLAR'
  | 'YETKAZIB_BERUVCHILAR'
  | 'MIJOZLAR'
  | 'CASHBACK'
  | 'SYSTEM_AUDIT';

export interface AiReportRecord {
  id: string;
  reportType: AiReportType;
  title: string;
  period: string;
  generatedById: string;
  generatedByName: string;
  generatedByRole: string;
  meta: SSoTMeta;
  kpis: Array<{ label: string; value: string | number; hint?: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  summaryMarkdown: string;
  createdAt: string;
}

export interface StructuredAiDataBlock {
  kpis?: Array<{ label: string; value: string; delta?: string; tone?: 'neutral' | 'positive' | 'negative' | 'warning' }>;
  table?: {
    title?: string;
    columns: string[];
    rows: Array<Array<string | number>>;
  };
  chart?: {
    title: string;
    type: 'bar' | 'line';
    points: Array<{ label: string; value: number; secondaryValue?: number }>;
  };
  meta?: SSoTMeta;
}

export type SmartInvoiceDocumentStatus =
  | 'ANALYZED'
  | 'NEEDS_REVIEW'
  | 'DUPLICATE_DETECTED'
  | 'PENDING_APPROVAL'
  | 'APPROVED_AND_RECEIVED'
  | 'REJECTED';

export type SmartInvoiceMatchStatus = 'EXACT' | 'AMBIGUOUS' | 'NEW_PRODUCT' | 'ERROR';

export interface SmartInvoiceCandidateMatch {
  productId: string;
  name: string;
  barcode?: string;
  sku?: string;
  unit: string;
  currentStock: number;
  costPrice: number;
  salePrice: number;
  score: number;
  reason: string;
}

export interface SmartInvoiceLineItem {
  lineNumber: number;
  rawName: string;
  barcode?: string;
  sku?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  taxAmount?: number;
  lineTotal: number;
  calculatedLineTotal: number;
  lineMathMismatch: boolean;
  fieldConfidence: {
    name: number;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    barcode?: number;
    overall: number;
  };
  lowConfidenceFields: string[];
  matchStatus: SmartInvoiceMatchStatus;
  matchMethod: 'BARCODE' | 'SKU' | 'EXACT_NAME' | 'BRAND_TYPE_SIZE' | 'MANUAL' | 'NONE';
  matchScore: number;
  matchedProductId?: string;
  matchedProductName?: string;
  matchedBarcode?: string;
  matchedSku?: string;
  matchedUnit?: string;
  candidateMatches: SmartInvoiceCandidateMatch[];
  unitConversionApplied: boolean;
  convertedBaseQuantity: number;
  convertedBaseUnit: string;
  conversionNote?: string;
  unitErrors: string[];
  previousCostPrice?: number;
  averageCostPrice?: number;
  newCostPrice: number;
  costDiffAmount: number;
  costDiffPercent: number;
  priceDirection: 'INCREASED' | 'DECREASED' | 'UNCHANGED' | 'FIRST_PURCHASE';
  supplierPriceVarianceNote?: string;
  currentSalePrice?: number;
  projectedMarginPercent?: number;
  salePriceWarning?: string;
  approvedSalePrice?: number;
  applyApprovedSalePrice?: boolean;
  createAsNewProduct: boolean;
  suggestedNewProduct?: {
    name_uz: string;
    name_ru?: string;
    price: number;
    cost_price: number;
    unit: string;
    barcode?: string;
    sku?: string;
    category_id?: string;
  };
  validationIssues: string[];
  editedManually?: boolean;
  skipLine?: boolean;
}

export interface SmartInvoiceEditHistoryEntry {
  lineNumber?: number;
  field: string;
  oldValue: any;
  newValue: any;
  editedBy: string;
  editedAt: string;
}

export interface SmartInvoiceRecord {
  id: string;
  conversationId?: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  pageCount: number;
  contentHash: string;
  documentFingerprint: string;
  ocrModel: string;
  processingTimeMs: number;
  ocrConfidence: number;
  invoiceNumber?: string;
  invoiceDate?: string;
  supplierName?: string;
  supplierInn?: string;
  supplierMatchStatus: 'EXACT' | 'SIMILAR' | 'NEW_SUPPLIER';
  matchedSupplierId?: string;
  matchedSupplierName?: string;
  similarSuppliers: Array<{ id: string; name: string; inn?: string; score: number }>;
  createNewSupplier?: boolean;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  statedGrandTotal: number;
  calculatedGrandTotal: number;
  grandTotalMismatch: boolean;
  detectedPaymentMethod?: string;
  lines: SmartInvoiceLineItem[];
  validationSummary: {
    totalLines: number;
    totalQuantity: number;
    mathErrorsCount: number;
    duplicateLinesCount: number;
    lowConfidenceCount: number;
    exactMatchCount: number;
    ambiguousCount: number;
    newProductsCount: number;
    priceIncreaseCount: number;
    priceDecreaseCount: number;
    unitWarningsCount: number;
    criticalIssues: string[];
    warnings: string[];
  };
  duplicateCheck: {
    isDuplicate: boolean;
    duplicateReason?: string;
    matchingReceiptId?: string;
    matchingReceiptNumber?: string;
    matchingInvoiceId?: string;
    matchingDate?: string;
  };
  allowDuplicateOverride?: boolean;
  branch: string;
  notes?: string;
  status: SmartInvoiceDocumentStatus;
  goodsReceiptId?: string;
  goodsReceiptNumber?: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  uploadedAt: string;
  editedFieldsHistory: SmartInvoiceEditHistoryEntry[];
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedById?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  receiptResultSummary?: {
    receiptId: string;
    receiptNumber: string;
    createdProductsCount: number;
    createdSupplierId?: string;
    totalCostUzs: number;
    totalUnitsAdded: number;
  };
}

export interface ChatAttachmentPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
  extractedText?: string;
}

export interface SaharAiResponse {
  success: boolean;
  reply: string;
  toolsUsed: string[];
  provider: 'gemini_flash' | 'gemini_fallback' | 'algorithmic_engine' | 'security_guard';
  model?: string;
  intent?: AiIntent;
  suggestions?: string[];
  reason?: string;
  error?: string;
  structuredData?: StructuredAiDataBlock;
  approval?: AiActionRequest;
  invoices?: SmartInvoiceRecord[];
  smartDocuments?: AiSmartDocumentRecord[];
  pricePreview?: SmartPricePreviewReport;
  searchResult?: AiSmartSearchResult;
  reconciliation?: AiReconciliationReport;
  dailyBriefing?: AiDailyBriefing;
  tasks?: AiTaskRecord[];
  knowledgeSources?: Array<{
    id: string;
    title: string;
    category: string;
    version: number;
    score: number;
    verificationStatus: string;
  }>;
  learnedItems?: Array<{
    id: string;
    title: string;
    category: string;
    action: 'CREATED' | 'UPDATED' | 'PENDING_APPROVAL';
    version: number;
  }>;
  pendingKnowledgeApproval?: AiKnowledgeApprovalRequest;
  historicalMatches?: AiHistoricalRecallMatch[];
  researchRecord?: AiResearchRecord;
  proactiveQuestion?: AiGeneratedQuestionRecord;
  personalMemoryUpdates?: AiPersonalMemoryRecord[];
  pendingPersonalConfirmation?: AiPersonalMemoryRecord;
  activeGapsCount?: number;
  sourceStrategy?: {
    strategyName: string;
    topic: string;
    providerName: string;
    isLive: boolean;
    retrievedAt: string;
    note?: string;
    sources?: Array<{ title: string; url: string; publicationDate?: string; tier?: string }>;
  };
  legalMeta?: {
    jurisdiction: string;
    sourcePortal: string;
    statuteTitle?: string;
    articleNumber?: string;
    effectiveDate?: string;
    versionStatus: 'CURRENT' | 'HISTORICAL' | 'UNVERIFIED_OFFLINE';
    disclaimer: string;
    officialLinks: Array<{ title: string; url: string }>;
  };
  report?: {
    id: string;
    reportType: AiReportType;
    title: string;
    period: string;
    rowsCount: number;
  };
  usage?: {
    latencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface UserAuthContext {
  userRole?: string;
  userId?: string;
  userName?: string;
  userPermissions?: string[];
  branch?: string;
}

// =========================================================================
// DIGITAL ADMINISTRATOR 2.0 — P0/P1/P2/P3 & MODULE 24 TYPES
// =========================================================================

export type AlertPriorityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export interface AiCommandCenterAlertItem {
  id: string;
  priority: AlertPriorityLevel;
  category: string;
  title: string;
  details: string;
  count: number;
  targetTab?: string;
  isSuperEngineTab?: boolean;
  recordId?: string;
  createdAt: string;
}

export interface AiCommandCenterSummary {
  dateFilter: string;
  lastSyncedAt: string;
  counts: {
    pendingApprovals: number;
    pendingInvoices: number;
    businessAlerts: number;
    inventoryWarnings: number;
    delayedOrders: number;
    financialWarnings: number;
    supplierObligations: number;
    uncompletedTasks: number;
    overdueTasks: number;
    recommendations: number;
    criticalTotal: number;
  };
  pendingApprovals: AiActionRequest[];
  businessAlerts: AiCommandCenterAlertItem[];
  inventoryWarnings: Array<{
    productId: string;
    name: string;
    currentStock: number;
    threshold: number;
    unit: string;
    severity: AlertPriorityLevel;
  }>;
  delayedOrders: Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    status: string;
    total: number;
    ageMinutes: number;
    createdAt: string;
  }>;
  financialWarnings: AiCommandCenterAlertItem[];
  supplierObligations: Array<{
    supplierId: string;
    name: string;
    currentDebt: number;
    overdueDebt: number;
    phone?: string;
  }>;
  uncompletedTasks: AiTaskRecord[];
  recommendations: AiRecommendationItem[];
  systemHealth: {
    status: 'HEALTHY' | 'ATTENTION_REQUIRED' | 'CRITICAL';
    ssotConsistent: boolean;
    differenceUzs: number;
    anomaliesCount: number;
    recentAiErrorsCount: number;
  };
  recentAiActivities: AiAuditLogEntry[];
}

export interface AiRecommendationItem {
  id: string;
  priority: AlertPriorityLevel;
  title: string;
  observation: string;
  supportingData: string;
  businessImpact: string;
  recommendedAction: string;
  expectedResult: string;
  isEstimate: boolean;
  targetTab?: string;
  isSuperEngineTab?: boolean;
}

export interface AiBusinessAdvisorResponse {
  generatedAt: string;
  periodAnalyzed: string;
  insights: AiRecommendationItem[];
}

export interface AiDailyBriefingConfig {
  enabled: boolean;
  scheduleTimeHHMM: string; // Asia/Tashkent "09:00"
  sendTelegram: boolean;
  includeZeroMetrics: boolean;
  lastDeliveredDate?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AiDailyBriefing {
  id: string;
  briefingDate: string; // date of briefing generation
  targetSalesDate: string; // yesterday's business date
  generatedAt: string;
  deliveredViaTelegram?: boolean;
  greetingHeadline: string;
  topAttentionPoints: Array<{
    priority: AlertPriorityLevel;
    text: string;
    targetTab?: string;
  }>;
  metrics: {
    yesterdayRevenue: number;
    yesterdayGrossProfit: number;
    yesterdayNetProfit: number | null;
    netProfitReliable: boolean;
    onlineSales: number;
    offlineSales: number;
    orderCount: number;
    averageOrderValue: number;
    returnsCount: number;
    returnsAmount: number;
    lowStockCount: number;
    outOfStockCount: number;
    delayedOrdersCount: number;
    supplierDebtTotal: number;
    pendingApprovalsCount: number;
  };
  topSellingProducts: Array<{ productId: string; name: string; units: number; revenue: number }>;
  decliningProducts: Array<{ productId: string; name: string; recentUnits: number; priorUnits: number; changePercent: number }>;
  systemAlerts: AiCommandCenterAlertItem[];
  summaryMarkdown: string;
}

export type SmartSearchDomain =
  | 'ALL'
  | 'PRODUCTS'
  | 'CATEGORIES'
  | 'ORDERS'
  | 'CUSTOMERS'
  | 'SUPPLIERS'
  | 'PURCHASES'
  | 'INVENTORY'
  | 'POS'
  | 'RETURNS'
  | 'CASHBACK'
  | 'EXPENSES'
  | 'FINANCE'
  | 'EMPLOYEES'
  | 'REPORTS'
  | 'AUDIT';

export interface AiSmartSearchHit {
  domain: SmartSearchDomain;
  recordId: string;
  title: string;
  subtitle: string;
  matchType: 'EXACT' | 'APPROXIMATE';
  score: number;
  targetTab: string;
  isSuperEngineTab?: boolean;
  metadata?: Record<string, string | number>;
}

export interface AiSmartSearchResult {
  query: string;
  domain: SmartSearchDomain;
  totalHits: number;
  exactCount: number;
  approximateCount: number;
  hits: AiSmartSearchHit[];
  searchedAt: string;
}

export type ReconciliationArea =
  | 'ORDERS_VS_DASHBOARD'
  | 'ONLINE_ORDERS_VS_SALES'
  | 'OFFLINE_VS_POS_RECORDS'
  | 'INVENTORY_VS_MOVEMENTS'
  | 'INVOICES_VS_RECEIPTS'
  | 'RETURNS_VS_FINANCE'
  | 'CASHBACK_BALANCES_VS_LEDGER'
  | 'DAILY_SALES_VS_FINANCE'
  | 'PAYMENTS_VS_ORDER_STATUS'
  | 'DB_VS_AGGREGATES';

export interface ReconciliationDiscrepancy {
  id: string;
  area: ReconciliationArea;
  areaLabel: string;
  severity: AlertPriorityLevel;
  affectedRecords: Array<{ type: string; id: string; label: string }>;
  expectedValue: number | string;
  actualValue: number | string;
  difference: number | string;
  possibleRootCause: string;
  detectedAt: string;
  recommendedCorrection: string;
  targetTab: string;
  isSuperEngineTab?: boolean;
  canPrepareAction: boolean;
  proposedActionType?: AiActionType;
  proposedPayload?: Record<string, any>;
}

export interface AiReconciliationReport {
  checkedAt: string;
  areasChecked: number;
  consistentAreas: number;
  discrepancyCount: number;
  status: 'CLEAN' | 'DISCREPANCIES_FOUND';
  areaSummaries: Array<{
    area: ReconciliationArea;
    label: string;
    consistent: boolean;
    discrepanciesCount: number;
    expectedSummary: string;
    actualSummary: string;
  }>;
  discrepancies: ReconciliationDiscrepancy[];
}

export type AiTaskStatus =
  | 'PENDING'
  | 'UPCOMING'
  | 'DUE'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'ARCHIVED'
  | 'TODO'
  | 'IN_PROGRESS';
export type AiTaskRecurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface AiTaskRecord {
  id: string;
  taskId?: string;
  occurrenceId?: string;
  parentTaskId?: string;
  title: string;
  description: string;
  assignedAdminId: string;
  assignedAdminName: string;
  priority: AlertPriorityLevel;
  dueDate: string; // YYYY-MM-DD in Asia/Tashkent
  dueTime: string; // HH:MM in Asia/Tashkent
  dueAtUtc?: string; // ISO UTC derived strictly from Asia/Tashkent dueDate+dueTime
  timezone?: string; // 'Asia/Tashkent'
  status: AiTaskStatus;
  recurrence: AiTaskRecurrence;
  relatedModule: string;
  reminderSentAt?: string;
  lastNotifiedOccurrenceId?: string;
  reminderRetryCount?: number;
  lastReminderError?: string;
  staleSuppressed?: boolean;
  staleReason?: string;
  quarantinedAt?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
  archivedAt?: string;
}

export interface AiSmartReorderItem {
  productId: string;
  productName: string;
  barcode?: string;
  unit: string;
  currentQuantity: number;
  avgDailySales: number;
  recent7dDailyVelocity: number;
  estimatedDaysRemaining: number | null;
  pendingInboundQty: number;
  recommendedPurchaseQty: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  previousPurchasePrice?: number;
  latestPurchasePrice?: number;
  estimatedPurchaseCost: number;
  urgency: AlertPriorityLevel;
  reason: string;
  isEstimate: true;
}

export interface AiSmartReorderPlan {
  generatedAt: string;
  horizonDays: number;
  itemsCount: number;
  totalEstimatedCostUzs: number;
  items: AiSmartReorderItem[];
}

export interface AiPosClosingSummary {
  date: string;
  activeShift: any | null;
  closedShiftsToday: number;
  cashierBreakdown: Array<{
    cashierId: string;
    cashierName: string;
    checksCount: number;
    totalSales: number;
    cashAmount: number;
    cardAmount: number;
    electronicAmount: number;
    refundsAmount: number;
  }>;
  totals: {
    realizedRevenue: number;
    offlineRevenue: number;
    onlineRevenue: number;
    cashAmount: number;
    cardAmount: number;
    electronicAmount: number;
    discountsTotal: number;
    returnsAmount: number;
    expectedDrawerCash: number;
    reportedActualCash?: number;
    cashDiscrepancyUzs: number;
  };
  discrepancies: string[];
  recentOperations: Array<{
    id: string;
    type: string;
    amount: number;
    actor: string;
    timestamp: string;
  }>;
}

export interface AiShiftHandoverReport {
  id: string;
  shiftDate: string;
  shiftId?: string;
  shiftNumber?: string;
  preparedById: string;
  preparedByName: string;
  confirmedById?: string;
  confirmedByName?: string;
  confirmedAt?: string;
  status: 'DRAFT' | 'CONFIRMED';
  salesDuringShift: number;
  transactionsCount: number;
  cashTotal: number;
  cardTotal: number;
  electronicTotal: number;
  returnsCount: number;
  returnsAmount: number;
  pendingOrdersCount: number;
  unresolvedIssues: string[];
  inventoryDiscrepanciesCount: number;
  uncompletedTasksCount: number;
  operationalNotes: string;
  createdAt: string;
}

export type SmartDocumentCategory =
  | 'SUPPLIER_INVOICE'
  | 'PAYMENT_RECEIPT'
  | 'EXPENSE_DOCUMENT'
  | 'CONTRACT'
  | 'INVENTORY_LIST'
  | 'RETURN_DOCUMENT'
  | 'FINANCIAL_REPORT';

export interface AiSmartDocumentRecord {
  id: string;
  category: SmartDocumentCategory;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  contentHash: string;
  ocrModel: string;
  ocrConfidence: number;
  documentNumber?: string;
  documentDate?: string;
  counterpartyName?: string;
  totalAmount?: number;
  currency: string;
  extractedFields: Record<string, any>;
  matchedRecords: Array<{ domain: string; id: string; label: string }>;
  discrepancies: string[];
  validationIssues: string[];
  recommendedActionType?: AiActionType;
  recommendedActionPayload?: Record<string, any>;
  linkedActionRequestId?: string;
  status: 'ANALYZED' | 'PENDING_APPROVAL' | 'EXECUTED' | 'REJECTED';
  uploadedById: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface AiPredictiveForecastReport {
  generatedAt: string;
  horizonDays: number;
  historyDaysUsed: number;
  completeness: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
  confidencePercent: number;
  disclaimer: string;
  metrics: {
    avgDailyRevenue: number;
    projectedRevenueTotal: number;
    projectedDailyRevenue: number;
    projectedCashInflow: number;
    projectedPurchaseNeedUzs: number;
  };
  revenueSeries: Array<{
    date: string;
    actualRevenue?: number;
    forecastRevenue?: number;
    lowerBound?: number;
    upperBound?: number;
    isForecast: boolean;
  }>;
  topDemandForecasts: Array<{
    productId: string;
    name: string;
    currentStock: number;
    dailyAvgUnits: number;
    projectedDemandUnits: number;
    daysUntilDepletion: number | null;
  }>;
}

// =========================================================================
// MODULE 24 — AI SMART PRICE MANAGER TYPES
// =========================================================================

export type PriceRoundingMode = 'NONE' | '100' | '500' | '1000';
export type PriceRoundingDirection = 'nearest' | 'up' | 'down';

export interface SmartPriceChangePreviewItem {
  productId: string;
  productName: string;
  barcode?: string;
  sku?: string;
  brand?: string;
  categoryId?: string;
  categoryName?: string;
  priceVersion: number;
  hasActivePromotion: boolean;
  promotionNote?: string;
  previousPurchaseCost?: number;
  purchaseCost?: number;
  costReliable: boolean;
  oldSellingPrice: number;
  newSellingPrice: number;
  priceDiffAmount: number;
  priceDiffPercent: number;
  oldGrossMarginPercent: number | null;
  newGrossMarginPercent: number | null;
  newMarkupPercent: number | null;
  valid: boolean;
  unchanged: boolean;
  marginReduced: boolean;
  ruleViolations: string[];
}

export interface SmartPricePreviewReport {
  id: string;
  scopeType: 'INDIVIDUAL' | 'BRAND' | 'CATEGORY' | 'BULK_CSV' | 'COST_BASED' | 'RESTORE';
  scopeLabel: string;
  adjustmentDescription: string;
  roundingStep: PriceRoundingMode;
  roundingDirection: PriceRoundingDirection;
  summary: {
    totalMatched: number;
    affectedCount: number;
    unchangedCount: number;
    invalidCount: number;
    reducedMarginCount: number;
    ruleViolationCount: number;
    missingIdentifiers: string[];
    duplicateIdentifiers: string[];
    estimatedMonthlyRevenueDeltaUzs: number | null;
  };
  items: SmartPriceChangePreviewItem[];
  clarificationNeeded?: string;
  createdAt: string;
}

// =========================================================================
// SELF-LEARNING AI INTELLIGENCE SYSTEM & PERSISTENT MEMORY TYPES
// =========================================================================

export type AiKnowledgeCategory =
  | 'BUSINESS_KNOWLEDGE'
  | 'PRODUCT_KNOWLEDGE'
  | 'PRICING_KNOWLEDGE'
  | 'SUPPLIER_KNOWLEDGE'
  | 'CUSTOMER_KNOWLEDGE'
  | 'OPERATIONAL_RULE'
  | 'ADMIN_INSTRUCTION'
  | 'HISTORICAL_DECISION'
  | 'USER_PREFERENCE'
  | 'CORRECTION_FEEDBACK'
  | 'ANALYTICAL_INSIGHT'
  | 'PROCEDURAL_RULE'
  | 'RESEARCH_FINDING'
  | 'PERSONAL_MEMORY'
  | 'GENERAL_KNOWLEDGE'
  | 'HISTORY'
  | 'LEGAL'
  | 'TECHNOLOGY'
  | 'SCIENCE'
  | 'ECONOMICS'
  | 'NEWS'
  | 'GEOGRAPHY'
  | 'EDUCATION';

export type AiMemoryLayer =
  | 'CONVERSATION_ARCHIVE'
  | 'PERSONAL_MEMORY'
  | 'BUSINESS_MEMORY'
  | 'PROCEDURAL_MEMORY'
  | 'RESEARCH_MEMORY'
  | 'EXPERIENCE_MEMORY'
  | 'TEMPORARY_CONTEXT';

export type AiKnowledgeVerificationStatus = 'VERIFIED' | 'PENDING' | 'REJECTED' | 'DISPUTED';
export type AiKnowledgeVersionStatus = 'CURRENT' | 'HISTORICAL';

export interface AiKnowledgeItem {
  id: string;
  knowledgeKey: string;
  title: string;
  content: string;
  summary?: string;
  category: AiKnowledgeCategory;
  memoryLayer?: AiMemoryLayer;
  tags: string[];
  structuredData?: Record<string, any>;
  entityType?: 'PRODUCT' | 'CATEGORY' | 'SUPPLIER' | 'CUSTOMER' | 'CASHBACK' | 'PROMOTION' | 'STORE' | 'SYSTEM';
  entityId?: string;
  entityName?: string;
  confidenceScore: number; // 0.0 - 1.0
  importanceScore: number; // 0.0 - 1.0
  verificationStatus: AiKnowledgeVerificationStatus;
  version: number;
  isPermanent: boolean;
  validFrom: string;
  validUntil?: string | null;
  isActive: boolean;
  archived: boolean;
  isSystem?: boolean;
  visibilityScope: 'ADMIN_ONLY' | 'STAFF_SAFE';
  sourceType: 'SYSTEM_SEED' | 'ADMIN_TEACHING' | 'ACTION_EXECUTION' | 'FEEDBACK_CORRECTION' | 'MANUAL_ENTRY' | 'INVOICE_OCR' | 'WEB_RESEARCH' | 'PROACTIVE_QUESTION' | 'MIGRATED';
  createdById: string;
  createdByName: string;
  createdByRole: string;
  updatedById: string;
  updatedByName: string;
  usageCount: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiKnowledgeVersion {
  id: string;
  knowledgeItemId: string;
  knowledgeKey: string;
  version: number;
  status: AiKnowledgeVersionStatus;
  title: string;
  content: string;
  structuredData?: Record<string, any>;
  verificationStatus: AiKnowledgeVerificationStatus;
  confidenceScore: number;
  changedById: string;
  changedByName: string;
  changedByRole: string;
  source: string;
  reason: string;
  validFrom: string;
  validUntil?: string | null;
  createdAt: string;
}

export type AiMemoryType = 'LONG_TERM' | 'SHORT_TERM' | 'PREFERENCE' | 'DECISION' | 'INSIGHT';

export interface AiMemoryRecord {
  id: string;
  memoryKey: string;
  memoryType: AiMemoryType;
  category: AiKnowledgeCategory;
  subject: string;
  factText: string;
  structuredValue?: Record<string, any>;
  entityType?: string;
  entityId?: string;
  entityName?: string;
  confidenceScore: number;
  importanceScore: number;
  verificationStatus: AiKnowledgeVerificationStatus;
  isPermanent: boolean;
  validFrom: string;
  validUntil?: string | null;
  isActive: boolean;
  archived: boolean;
  accessCount: number;
  lastAccessedAt?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMemoryRelation {
  id: string;
  fromType: 'KNOWLEDGE' | 'MEMORY' | 'PRODUCT' | 'SUPPLIER' | 'CATEGORY' | 'RULE';
  fromId: string;
  fromLabel: string;
  relationType:
    | 'HAS_COST_PRICE'
    | 'SUPPLIED_BY'
    | 'BELONGS_TO'
    | 'HAS_RULE'
    | 'SUPERSEDES'
    | 'RELATED_TO'
    | 'CONTRADICTS';
  toType: 'KNOWLEDGE' | 'MEMORY' | 'PRODUCT' | 'SUPPLIER' | 'CATEGORY' | 'RULE';
  toId: string;
  toLabel: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface AiKnowledgeSourceRecord {
  id: string;
  knowledgeItemId: string;
  version: number;
  sourceType: 'CHAT_MESSAGE' | 'FEEDBACK_CORRECTION' | 'ACTION_APPROVAL' | 'ADMIN_PANEL' | 'DATABASE' | 'SYSTEM';
  conversationId?: string;
  messageId?: string;
  actionRequestId?: string;
  excerpt: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface AiKnowledgeApprovalRequest {
  id: string;
  proposalType: 'NEW_KNOWLEDGE' | 'CONFLICT_RESOLUTION' | 'DISCOUNT_RULE' | 'PRICE_RULE' | 'OPERATIONAL_RULE';
  targetKnowledgeId?: string;
  proposedKey: string;
  title: string;
  proposedContent: string;
  category: AiKnowledgeCategory;
  structuredData?: Record<string, any>;
  previousContent?: string;
  conflictReason?: string;
  confidenceScore: number;
  importanceScore: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  conversationId?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewComment?: string;
  createdAt: string;
}

export interface AiFeedbackRecord {
  id: string;
  conversationId?: string;
  messageId?: string;
  rating: 'up' | 'down' | 'correction';
  userQuery?: string;
  previousAiReply?: string;
  correctionComment: string;
  knowledgeItemId?: string;
  previousVersion?: number;
  newVersion?: number;
  learnedKey?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  appliedToKnowledge: boolean;
  createdAt: string;
}

export interface AiLearningEvent {
  id: string;
  eventType:
    | 'KNOWLEDGE_CREATED'
    | 'KNOWLEDGE_UPDATED'
    | 'KNOWLEDGE_VERSION_RESTORED'
    | 'CONFLICT_DETECTED'
    | 'APPROVAL_PROPOSED'
    | 'KNOWLEDGE_APPROVED'
    | 'KNOWLEDGE_REJECTED'
    | 'FEEDBACK_LEARNED'
    | 'CORRECTION_APPLIED'
    | 'UNANSWERED_RECORDED'
    | 'SELF_IMPROVEMENT_SCAN'
    | 'EVALUATION_RUN'
    | 'IGNORED_LOW_SIGNAL'
    | 'WEB_RESEARCH_COMPLETED'
    | 'GAP_DETECTED'
    | 'PROACTIVE_QUESTION_ASKED'
    | 'PROACTIVE_QUESTION_ANSWERED'
    | 'PERSONAL_MEMORY_UPDATED'
    | 'HISTORICAL_RECALL';
  knowledgeItemId?: string;
  title: string;
  summary: string;
  category?: AiKnowledgeCategory;
  actorId: string;
  actorName: string;
  actorRole: string;
  confidenceScore?: number;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface AiEmbeddingEntry {
  id: string;
  targetType: 'KNOWLEDGE' | 'MEMORY';
  targetId: string;
  textHash: string;
  model: string;
  dimensions: number;
  vector: number[];
  updatedAt: string;
}

export interface AiUnansweredQueryRecord {
  id: string;
  query: string;
  normalizedQuery: string;
  intent: string;
  role: string;
  count: number;
  resolved: boolean;
  resolvedKnowledgeId?: string;
  lastAskedAt: string;
  createdAt: string;
}

export interface AiEvaluationCase {
  id: string;
  name: string;
  category: string;
  query: string;
  role: string;
  expectedKeywords: string[];
  forbiddenKeywords?: string[];
  minConfidence?: number;
  isSystem?: boolean;
  createdAt: string;
}

export interface AiEvaluationResult {
  id: string;
  runAt: string;
  triggeredBy: string;
  totalCases: number;
  passedCases: number;
  accuracyPercent: number;
  relevancePercent: number;
  hallucinationRatePercent: number;
  avgLatencyMs: number;
  cases: Array<{
    caseId: string;
    name: string;
    passed: boolean;
    relevanceScore: number;
    hallucinationDetected: boolean;
    latencyMs: number;
    sourcesUsed: number;
    details: string;
  }>;
}

export interface AiSelfImprovementScanResult {
  scannedAt: string;
  duplicatesFound: Array<{ itemAId: string; itemBId: string; titleA: string; titleB: string; similarity: number }>;
  conflictsFound: Array<{ itemAId: string; itemBId: string; key: string; description: string }>;
  outdatedProductsFound: Array<{ productId: string; productName: string; dbCostPrice: number; kbCostPrice: number; knowledgeItemId: string }>;
  unansweredGaps: AiUnansweredQueryRecord[];
  proposedApprovalsCount: number;
  summary: string;
}

export interface AiKnowledgeDashboardStats {
  totalKnowledgeItems: number;
  verifiedCount: number;
  pendingCount: number;
  archivedCount: number;
  totalVersions: number;
  totalMemories: number;
  totalRelations: number;
  totalFeedbackCount: number;
  totalLearningEvents: number;
  unansweredCount: number;
  latestEvaluation?: AiEvaluationResult;
  categoryBreakdown: Array<{ category: AiKnowledgeCategory; count: number }>;
  learningTrend: Array<{ date: string; events: number; corrections: number }>;
  topUsedKnowledge: Array<{ id: string; title: string; category: AiKnowledgeCategory; usageCount: number; version: number }>;
  personalMemoriesCount?: number;
  researchRecordsCount?: number;
  openGapsCount?: number;
  proactiveAnsweredCount?: number;
  conversationsCount?: number;
}

// =========================================================================
// V2 — AUTONOMOUS SELF-LEARNING: CONVERSATION RECALL, PERSONAL, RESEARCH, PROACTIVE
// =========================================================================

export interface AiHistoricalRecallMatch {
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  topic?: string;
  messageType?: string;
  role: 'user' | 'assistant' | 'model';
  content: string;
  pairedQuestion?: string;
  pairedAnswer?: string;
  timestamp: string;
  score: number;
  relatedKnowledgeIds?: string[];
  researchRecordIds?: string[];
}

export type AiPersonalMemoryCategory =
  | 'PERSONAL_GOAL'
  | 'PROFESSIONAL_GOAL'
  | 'BUSINESS_AMBITION'
  | 'WORKING_PREFERENCE'
  | 'COMMUNICATION_PREFERENCE'
  | 'DECISION_PREFERENCE'
  | 'LONG_TERM_PROJECT'
  | 'LEARNING_INTEREST'
  | 'IMPORTANT_PLAN'
  | 'REPORTING_FORMAT';

export interface AiPersonalMemoryRecord {
  id: string;
  ownerUserId: string;
  ownerUserName?: string;
  memoryKey: string;
  category: AiPersonalMemoryCategory;
  title: string;
  content: string;
  structuredData?: Record<string, any>;
  factOrAssumption: 'FACT' | 'ASSUMPTION';
  sensitivityLevel: 'NORMAL' | 'SENSITIVE_CONFIRM_REQUIRED';
  confirmedByUser: boolean;
  confidenceScore: number;
  importanceScore: number;
  sourceConversationId?: string;
  sourceExcerpt?: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiResearchSource {
  id: string;
  researchId: string;
  title: string;
  url: string;
  domain: string;
  sourceTier: 'OFFICIAL' | 'INDUSTRY_REPORT' | 'NEWS' | 'COMMUNITY' | 'GENERAL_WEB';
  reliabilityScore: number; // 0.0 - 1.0
  publicationDate?: string;
  quotation?: string;
  fetchedAt: string;
}

export interface AiResearchRecord {
  id: string;
  topic: string;
  originalQuestion: string;
  searchQueries: string[];
  searchedAt: string;
  findingsMarkdown: string;
  summary: string;
  sources: AiResearchSource[];
  conflictingClaims: string[];
  confidenceScore: number;
  verificationStatus: 'VERIFIED' | 'PARTIAL' | 'CONFLICTING' | 'OUTDATED';
  reviewDate: string;
  expiresAt: string;
  previousResearchId?: string;
  whatChangedSummary?: string;
  extractedKnowledgeIds: string[];
  requestedById: string;
  requestedByName: string;
  provider: 'gemini_google_search' | 'offline_structured_fallback';
}

export type AiKnowledgeGapType =
  | 'MISSING_PERSONAL_INFO'
  | 'MISSING_BUSINESS_INFO'
  | 'INCOMPLETE_PROCEDURE'
  | 'UNKNOWN_PRICING_POLICY'
  | 'MISSING_SUPPLIER_DETAILS'
  | 'UNCLEAR_ADMIN_RULE'
  | 'UNANSWERED_HISTORICAL_QUESTION'
  | 'MISSING_ANALYSIS_CONTEXT'
  | 'OUTDATED_RESEARCH';

export interface AiKnowledgeGapRecord {
  id: string;
  gapKey: string;
  gapType: AiKnowledgeGapType;
  title: string;
  description: string;
  targetCategory: AiKnowledgeCategory;
  importanceScore: number; // 0 - 1
  relevanceScore: number; // 0 - 1
  businessImpactScore: number; // 0 - 1
  totalPriorityScore: number; // 0 - 100
  status: 'OPEN' | 'ASKED' | 'RESOLVED' | 'DISMISSED';
  relatedEntityId?: string;
  relatedEntityName?: string;
  resolvedKnowledgeId?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiGeneratedQuestionRecord {
  id: string;
  gapId?: string;
  parentQuestionId?: string;
  targetUserId: string;
  topic: string;
  contextExplanation: string;
  questionText: string;
  targetMemoryLayer: 'PERSONAL_MEMORY' | 'BUSINESS_MEMORY' | 'PROCEDURAL_MEMORY';
  priorityScore: number;
  status: 'PENDING' | 'ASKED' | 'ANSWERED' | 'POSTPONED' | 'SKIPPED';
  postponeUntil?: string;
  askedAt?: string;
  answeredAt?: string;
  followUpHints?: string[];
  createdAt: string;
}

export interface AiQuestionResponseRecord {
  id: string;
  questionId: string;
  gapId?: string;
  userId: string;
  userName: string;
  answerText: string;
  extractedFactsCount: number;
  storedMemoryIds: string[];
  storedKnowledgeIds: string[];
  nextAdaptiveQuestionId?: string;
  createdAt: string;
}

export interface AiProactiveConfig {
  enabled: boolean;
  askInOrdinaryChat: boolean;
  maxQuestionsPerDay: number;
  maxQuestionsPerSession: number;
  quietHoursStart: string; // HH:MM Asia/Tashkent
  quietHoursEnd: string;   // HH:MM Asia/Tashkent
  minGapPriorityScore: number;
  updatedAt: string;
  updatedBy: string;
}



