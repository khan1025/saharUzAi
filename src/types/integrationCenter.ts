// ============================================================================
// SAHAR.UZ — UNIVERSAL INTEGRATION CENTER TYPES (Phases 1–12)
// Multi-Branch • Multi-Bank • Multi-Payment • Multi-Fiscal • No-Code Config
// ============================================================================

export type ProviderCategory =
  | 'PAYMENT_PROVIDER'
  | 'BANK_TERMINAL'
  | 'FISCAL_PROVIDER'
  | 'PRINTER'
  | 'BARCODE_SCANNER'
  | 'SCALE'
  | 'OTHER_HARDWARE';

export type IntegrationLevel =
  | 'GLOBAL_PROVIDER_TEMPLATE'
  | 'ORGANIZATION_PROVIDER_ACCOUNT'
  | 'BRANCH_INTEGRATION'
  | 'POS_REGISTER_INTEGRATION'
  | 'DEVICE_INTEGRATION';

export type IntegrationEnvironment = 'SANDBOX' | 'PRODUCTION';

export type IntegrationHealthStatus =
  | 'ONLINE'
  | 'OFFLINE'
  | 'DEGRADED'
  | 'UNVERIFIED'
  | 'CONFIGURATION_REQUIRED'
  | 'AUTH_FAILED'
  | 'SDK_REQUIRED'
  | 'DISABLED';

export type ConnectorMaturityStatus =
  | 'VERIFIED_SANDBOX_READY'
  | 'LOCAL_AGENT_READY'
  | 'ADAPTER_INTERFACE_ONLY'
  | 'SIMULATED_TEST'
  | 'DEVELOPER_INTEGRATION_REQUIRED';

export type TransportType =
  | 'HTTPS_API'
  | 'JSON_RPC_2_0'
  | 'TCP_IP'
  | 'USB'
  | 'USB_VIRTUAL_COM'
  | 'USB_HID'
  | 'COM_RS232'
  | 'VENDOR_SDK'
  | 'OFFICIAL_ECR_PROTOCOL';

export type AuthenticationType =
  | 'NONE'
  | 'API_KEY'
  | 'SECRET_KEY'
  | 'MD5_SIGNATURE'
  | 'HMAC_SHA256'
  | 'BASIC_AUTH'
  | 'BEARER_TOKEN'
  | 'MTLS_CERT'
  | 'LOCAL_DEVICE_BINDING';

export type ConnectorOperation =
  | 'CREATE_PAYMENT'
  | 'CHECK_STATUS'
  | 'CANCEL_PAYMENT'
  | 'REFUND_PAYMENT'
  | 'VERIFY_WEBHOOK'
  | 'TERMINAL_CHARGE'
  | 'TERMINAL_STATUS'
  | 'TERMINAL_CANCEL'
  | 'TERMINAL_SETTLEMENT'
  | 'FISCAL_ISSUE'
  | 'FISCAL_CANCEL'
  | 'FISCAL_STATUS'
  | 'PRINT_RECEIPT'
  | 'HEALTH_PING';

export interface CredentialFieldSchema {
  key: string;
  label: string;
  label_uz: string;
  type: 'text' | 'password' | 'url' | 'number' | 'select';
  required: boolean;
  secret: boolean;
  placeholder?: string;
  description?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface ConfigurationFieldSchema {
  key: string;
  label: string;
  label_uz: string;
  type: 'text' | 'number' | 'boolean' | 'select';
  required: boolean;
  default_value?: string | number | boolean;
  description?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface ConnectorCapabilities {
  supports_payment_create: boolean;
  supports_callback: boolean;
  supports_webhook: boolean;
  supports_refund: boolean;
  supports_partial_refund: boolean;
  supports_status_check: boolean;
  supports_cancel: boolean;
  supports_sandbox: boolean;
  supports_settlement: boolean;
  supports_fiscal_issue: boolean;
  supports_fiscal_cancel: boolean;
  supports_qr_code: boolean;
  supports_duplicate_receipt: boolean;
  supports_multi_branch: boolean;
}

export interface ConnectorManifest {
  connector_id: string;
  provider_id: string;
  provider_name: string;
  provider_category: ProviderCategory;
  provider_version: string;
  description: string;
  description_uz: string;
  supported_regions: string[];
  supported_currencies: string[];
  supported_payment_methods: string[];
  supported_transport_types: TransportType[];
  supported_operations: ConnectorOperation[];
  authentication_type: AuthenticationType;
  required_credentials: CredentialFieldSchema[];
  configuration_schema: ConfigurationFieldSchema[];
  callback_support: boolean;
  webhook_support: boolean;
  refund_support: boolean;
  status_check_support: boolean;
  sandbox_support: boolean;
  certification_requirements: string[];
  documentation_reference: string;
  execution_target: 'BACKEND_SERVER' | 'WINDOWS_LOCAL_AGENT' | 'BROWSER_EXTENSION_BRIDGE';
  maturity: ConnectorMaturityStatus;
  capabilities: ConnectorCapabilities;
  signed_package_hash: string;
  trusted: boolean;
}

// ============================================================================
// 18 DATABASE ENTITIES
// ============================================================================

export interface IntegrationProviderRecord {
  id: string;
  code: string;
  name: string;
  category: ProviderCategory;
  logo_key: string;
  description_uz: string;
  official_docs_url: string;
  regions: string[];
  currencies: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface IntegrationConnectorRecord {
  id: string;
  connector_id: string;
  provider_id: string;
  provider_name: string;
  provider_category: ProviderCategory;
  active_version: string;
  maturity: ConnectorMaturityStatus;
  trusted: boolean;
  signed_package_hash: string;
  manifest: ConnectorManifest;
  created_at: string;
  updated_at: string;
}

export interface IntegrationConnectorVersionRecord {
  id: string;
  connector_id: string;
  version: string;
  changelog: string;
  signed_package_hash: string;
  is_latest: boolean;
  deprecated: boolean;
  released_at: string;
}

export interface IntegrationConfigurationRecord {
  id: string;
  branch_id: string;
  register_id?: string | null;
  device_id?: string | null;
  level: IntegrationLevel;
  connector_id: string;
  provider_id: string;
  provider_category: ProviderCategory;
  display_name: string;
  environment: IntegrationEnvironment;
  currency: string;
  enabled: boolean;
  enabled_payment_methods: string[];
  callback_url?: string;
  webhook_url?: string;
  api_url?: string;
  // Terminal / Hardware / Fiscal structural config (never raw secrets)
  config_values: Record<string, string | number | boolean | null>;
  credential_id?: string | null;
  health_status: IntegrationHealthStatus;
  last_health_check_at?: string | null;
  last_successful_connection_at?: string | null;
  last_error?: string | null;
  response_time_ms?: number | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface IntegrationCredentialRecord {
  id: string;
  branch_id: string;
  configuration_id: string;
  connector_id: string;
  provider_id: string;
  environment: IntegrationEnvironment;
  key_version: number;
  // Encrypted AES-256-GCM payload (stored as ciphertext, authTag, iv — NEVER plaintext secrets)
  encrypted_payload: string;
  iv: string;
  auth_tag: string;
  // Masked view strictly safe for display (e.g. { secret_key: "****9f2a" })
  masked_fields: Record<string, string>;
  field_names: string[];
  expires_at?: string | null;
  rotated_at?: string | null;
  last_accessed_at?: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface BranchIntegrationAssignmentRecord {
  id: string;
  branch_id: string;
  configuration_id: string;
  connector_id: string;
  provider_id: string;
  provider_category: ProviderCategory;
  is_default_for_category: boolean;
  enabled: boolean;
  assigned_by: string;
  created_at: string;
  updated_at: string;
}

export interface RegisterIntegrationAssignmentRecord {
  id: string;
  branch_id: string;
  register_id: string;
  configuration_id: string;
  connector_id: string;
  provider_id: string;
  provider_category: ProviderCategory;
  payment_methods: string[];
  receipt_types?: ReceiptDocumentType[];
  is_default: boolean;
  enabled: boolean;
  assigned_by: string;
  created_at: string;
  updated_at: string;
}

export interface IntegrationTemplateRecord {
  id: string;
  code: string;
  name: string;
  description_uz: string;
  connector_id: string;
  provider_id: string;
  provider_category: ProviderCategory;
  default_environment: IntegrationEnvironment;
  default_currency: string;
  default_payment_methods: string[];
  default_config_values: Record<string, string | number | boolean | null>;
  // Strictly NO secrets stored in templates
  includes_secrets: false;
  created_at: string;
  updated_at: string;
}

export interface IntegrationHealthLogRecord {
  id: string;
  branch_id: string;
  configuration_id: string;
  connector_id: string;
  status: IntegrationHealthStatus;
  response_time_ms: number;
  message: string;
  error_code?: string | null;
  checked_at: string;
}

export interface IntegrationAuditLogRecord {
  id: string;
  branch_id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action:
    | 'CONFIG_CREATED'
    | 'CONFIG_UPDATED'
    | 'CONFIG_ENABLED'
    | 'CONFIG_DISABLED'
    | 'CONFIG_DELETED'
    | 'CREDENTIAL_SAVED'
    | 'CREDENTIAL_ROTATED'
    | 'CREDENTIAL_REVEALED'
    | 'CREDENTIAL_ACCESS_DENIED'
    | 'BRANCH_ASSIGNED'
    | 'REGISTER_ASSIGNED'
    | 'CONNECTION_TESTED'
    | 'SANDBOX_PAYMENT_TESTED'
    | 'SANDBOX_FISCAL_TESTED'
    | 'WEBHOOK_VERIFIED'
    | 'WEBHOOK_REJECTED'
    | 'WEBHOOK_RETRIED'
    | 'PAYMENT_INITIATED'
    | 'PAYMENT_STATUS_CHECKED'
    | 'FISCAL_ISSUED'
    | 'FISCAL_RETRIED'
    | 'RECEIPT_DUPLICATED'
    | 'RECONCILIATION_RUN'
    | 'SETTINGS_UPDATED'
    | 'MIGRATION_EXECUTED';
  entity_type: string;
  entity_id: string;
  summary: string;
  metadata?: Record<string, string | number | boolean | null>;
  created_at: string;
}

export interface IntegrationWebhookRecord {
  id: string;
  branch_id: string;
  configuration_id: string;
  provider_id: string;
  connector_id: string;
  endpoint_path: string;
  signature_algorithm: 'MD5' | 'HMAC_SHA256' | 'BASIC_AUTH' | 'HEADER_SECRET';
  secret_credential_id?: string | null;
  event_types: string[];
  enabled: boolean;
  retry_policy: {
    max_retries: number;
    backoff_seconds: number;
  };
  last_event_at?: string | null;
  last_response_code?: number | null;
  error_count: number;
  created_at: string;
  updated_at: string;
}

export interface WebhookEventQueueRecord {
  id: string;
  webhook_id: string;
  branch_id: string;
  provider_id: string;
  event_id: string;
  idempotency_key: string;
  event_type: string;
  signature_verified: boolean;
  timestamp_verified: boolean;
  status: 'PROCESSED' | 'RETRY_QUEUED' | 'DEAD_LETTER' | 'REJECTED';
  attempts: number;
  last_error?: string | null;
  sanitized_payload: Record<string, unknown>;
  received_at: string;
  processed_at?: string | null;
}

export type UniversalPaymentStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'AUTHORIZED'
  | 'PAID'
  | 'DECLINED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'TIMEOUT_UNKNOWN'
  | 'RECONCILIATION_REQUIRED';

export type UniversalFiscalStatus =
  | 'NOT_REQUIRED'
  | 'FISCAL_PENDING'
  | 'FISCAL_PROCESSING'
  | 'FISCAL_COMPLETED'
  | 'FISCAL_FAILED'
  | 'FISCAL_RETRY_REQUIRED';

export type UniversalReconciliationStatus =
  | 'PENDING'
  | 'MATCHED'
  | 'IN_BANK_NOT_SAHAR'
  | 'IN_SAHAR_NOT_BANK'
  | 'AMOUNT_MISMATCH'
  | 'DUPLICATE_PAYMENT'
  | 'PENDING_PAYMENT'
  | 'REFUND_MISMATCH'
  | 'FISCAL_MISMATCH';

export interface UniversalPaymentTransactionRecord {
  transaction_id: string;
  order_id?: string | null;
  sale_id?: string | null;
  branch_id: string;
  register_id?: string | null;
  configuration_id?: string | null;
  provider_id: string;
  connector_id: string;
  terminal_id?: string | null;
  payment_method: string;
  amount: number;
  currency: string;
  status: UniversalPaymentStatus;
  provider_transaction_id?: string | null;
  bank_settlement_ref?: string | null;
  approval_code?: string | null;
  masked_pan_last4?: string | null;
  idempotency_key: string;
  environment: IntegrationEnvironment;
  is_simulated: boolean;
  fiscal_status: UniversalFiscalStatus;
  fiscal_transaction_id?: string | null;
  reconciliation_status: UniversalReconciliationStatus;
  error_code?: string | null;
  error_message?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  paid_at?: string | null;
}

export interface PaymentEventRecord {
  id: string;
  transaction_id: string;
  branch_id: string;
  event_type: string;
  from_status?: UniversalPaymentStatus | null;
  to_status: UniversalPaymentStatus;
  message: string;
  actor: string;
  metadata?: Record<string, string | number | boolean | null>;
  created_at: string;
}

export interface PaymentReconciliationRecord {
  id: string;
  branch_id: string;
  transaction_id?: string | null;
  provider_id: string;
  provider_transaction_id?: string | null;
  bank_settlement_reference?: string | null;
  sahar_amount: number;
  provider_amount: number;
  difference: number;
  transaction_date: string;
  payment_status: UniversalPaymentStatus | 'MISSING_IN_SAHAR';
  reconciliation_status: UniversalReconciliationStatus;
  notes?: string;
  checked_at: string;
}

export interface FiscalReceiptLineItem {
  name: string;
  quantity: number;
  unit_price: number;
  discount: number;
  vat_rate_pct: number;
  vat_amount: number;
  total: number;
  ikpu_code?: string;
}

export interface FiscalTransactionRecord {
  id: string;
  branch_id: string;
  register_id?: string | null;
  payment_transaction_id?: string | null;
  order_id?: string | null;
  sale_id?: string | null;
  configuration_id?: string | null;
  provider_id: string;
  connector_id: string;
  fiscal_device_id?: string | null;
  tin_inn?: string | null;
  environment: IntegrationEnvironment;
  is_simulated: boolean;
  status: UniversalFiscalStatus;
  items: FiscalReceiptLineItem[];
  total_amount: number;
  cash_amount: number;
  card_amount: number;
  discount_amount: number;
  vat_total: number;
  fiscal_id?: string | null;
  fiscal_sign?: string | null;
  qr_code_url?: string | null;
  retry_count: number;
  last_error?: string | null;
  created_at: string;
  updated_at: string;
  issued_at?: string | null;
}

export interface FiscalEventRecord {
  id: string;
  fiscal_transaction_id: string;
  branch_id: string;
  event_type: string;
  from_status?: UniversalFiscalStatus | null;
  to_status: UniversalFiscalStatus;
  message: string;
  actor: string;
  created_at: string;
}

export interface FiscalReconciliationRecord {
  id: string;
  branch_id: string;
  fiscal_transaction_id?: string | null;
  payment_transaction_id?: string | null;
  fiscal_id?: string | null;
  sahar_total: number;
  ofd_total: number;
  difference: number;
  reconciliation_status: 'MATCHED' | 'FISCAL_MISMATCH' | 'MISSING_FISCAL_RECEIPT' | 'ORPHAN_FISCAL_RECEIPT';
  checked_at: string;
}

export interface ConnectorExecutionLogRecord {
  id: string;
  branch_id: string;
  configuration_id?: string | null;
  connector_id: string;
  operation: ConnectorOperation;
  environment: IntegrationEnvironment;
  success: boolean;
  duration_ms: number;
  error_code?: string | null;
  error_message?: string | null;
  // Strictly sanitized — never contains secrets or raw card data
  sanitized_summary: Record<string, string | number | boolean | null>;
  executed_at: string;
}

export type ReceiptDocumentType =
  | 'BANK_TERMINAL_RECEIPT'
  | 'FISCAL_RECEIPT'
  | 'SAHAR_SALE_RECEIPT';

export interface IntegrationReceiptPrintLog {
  id: string;
  branch_id: string;
  register_id: string;
  printer_config_id?: string | null;
  printer_name: string;
  receipt_type: ReceiptDocumentType;
  reference_id: string;
  is_duplicate: boolean;
  duplicate_count: number;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  error_message?: string | null;
  created_by: string;
  created_at: string;
}

export interface IntegrationSettingsRecord {
  allow_sandbox_testing: boolean;
  require_server_callback_verification: boolean;
  auto_fiscalize_after_terminal_paid: boolean;
  auto_print_bank_slip: boolean;
  auto_print_fiscal_receipt: boolean;
  auto_print_sale_receipt: boolean;
  webhook_replay_window_seconds: number;
  health_check_interval_seconds: number;
  block_untrusted_connectors: boolean;
  updated_at: string;
  updated_by: string;
}
