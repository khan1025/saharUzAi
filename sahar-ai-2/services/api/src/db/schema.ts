import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  jsonb,
  integer,
  numeric,
  bigint,
  real,
  smallint,
  uniqueIndex,
  index,
  check,
  customType,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** Custom PostgreSQL pgvector(1536) column type for Drizzle ORM. */
export const vector1536 = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return 'vector(1536)';
  },
  toDriver(value: number[]): string {
    return `[${value.join(',')}]`;
  },
  fromDriver(value: string): number[] {
    if (!value) return [];
    return value
      .replace(/^\[|\]$/g, '')
      .split(',')
      .filter(Boolean)
      .map(Number);
  },
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    role: text('role').notNull().default('USER'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'users_role_check',
      sql`${t.role} IN ('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR', 'USER')`
    ),
  ]
);

export const aiProviders = pgTable(
  'ai_providers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    displayName: text('display_name').notNull(),
    adapterType: text('adapter_type').notNull(),
    baseUrl: text('base_url'),
    isEnabled: boolean('is_enabled').notNull().default(false),
    supportsStream: boolean('supports_stream').notNull().default(true),
    supportsVision: boolean('supports_vision').notNull().default(false),
    supportsTools: boolean('supports_tools').notNull().default(false),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'ai_providers_adapter_check',
      sql`${t.adapterType} IN ('gemini', 'anthropic', 'openai', 'deepseek', 'groq', 'openrouter', 'custom_openai', 'custom_http')`
    ),
  ]
);

export const aiModels = pgTable(
  'ai_models',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => aiProviders.id, { onDelete: 'cascade' }),
    modelId: text('model_id').notNull(),
    displayName: text('display_name').notNull(),
    capabilities: jsonb('capabilities').notNull().default({}),
    inputCostPer1m: numeric('input_cost_per_1m', { precision: 12, scale: 6 }).notNull().default('0'),
    outputCostPer1m: numeric('output_cost_per_1m', { precision: 12, scale: 6 }).notNull().default('0'),
    contextWindow: integer('context_window').notNull().default(128000),
    routingPriority: integer('routing_priority').notNull().default(100),
    isEnabled: boolean('is_enabled').notNull().default(true),
    inputModalities: jsonb('input_modalities').notNull().default(['text']),
    outputModalities: jsonb('output_modalities').notNull().default(['text']),
    supportsStreaming: boolean('supports_streaming').notNull().default(true),
    supportsTools: boolean('supports_tools').notNull().default(false),
    supportsStructuredOutputs: boolean('supports_structured_outputs').notNull().default(false),
    supportsVision: boolean('supports_vision').notNull().default(false),
    supportsReasoning: boolean('supports_reasoning').notNull().default(false),
    cachedInputCostPer1m: numeric('cached_input_cost_per_1m', { precision: 12, scale: 6 }),
    pricingVerified: boolean('pricing_verified').notNull().default(false),
    availabilityStatus: text('availability_status').notNull().default('unverified'),
    speedTier: text('speed_tier').notNull().default('unknown'),
    qualityTier: text('quality_tier').notNull().default('unknown'),
    isManual: boolean('is_manual').notNull().default(false),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('ai_models_provider_model_uidx').on(t.providerId, t.modelId)]
);

export const secretVaultEntries = pgTable(
  'secret_vault_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scope: text('scope').notNull(),
    refKey: text('ref_key').notNull().unique(),
    ciphertextB64: text('ciphertext_b64').notNull(),
    ivB64: text('iv_b64').notNull(),
    authTagB64: text('auth_tag_b64').notNull(),
    wrappedDekB64: text('wrapped_dek_b64'),
    keyVersion: integer('key_version').notNull().default(1),
    maskedHint: text('masked_hint').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'vault_scope_check',
      sql`${t.scope} IN ('provider', 'voice', 'mcp', 'sahar_uz', 'skill', 'integration')`
    ),
  ]
);

export const conversationFolders = pgTable(
  'conversation_folders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_folder_owner_name').on(t.ownerId, t.name),
    index('idx_folders_owner').on(t.ownerId),
  ]
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    folderId: uuid('folder_id').references(() => conversationFolders.id, { onDelete: 'set null' }),
    title: text('title').notNull().default('Yangi suhbat'),
    activeProvider: text('active_provider'),
    activeModel: text('active_model'),
    agentId: text('agent_id'),
    systemPrompt: text('system_prompt'),
    metadata: jsonb('metadata').notNull().default({}),
    isPinned: boolean('is_pinned').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    parentConversationId: uuid('parent_conversation_id').references(
      (): AnyPgColumn => conversations.id,
      { onDelete: 'set null' }
    ),
    branchSourceMessageId: uuid('branch_source_message_id'),
    branchLabel: text('branch_label'),
    summaryShort: text('summary_short'),
    summaryLong: text('summary_long'),
    summaryDecisions: jsonb('summary_decisions').notNull().default([]),
    summaryUnresolved: jsonb('summary_unresolved').notNull().default([]),
    summaryTaskState: text('summary_task_state'),
    summaryUpdatedAt: timestamp('summary_updated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_conversations_owner_updated')
      .on(t.ownerId, t.isPinned.desc(), t.updatedAt.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    index('idx_conversations_folder').on(t.folderId),
    index('idx_conversations_parent').on(t.parentConversationId),
    index('idx_conversations_title_fts').using(
      'gin',
      sql`to_tsvector('simple', coalesce(${t.title}, '') || ' ' || coalesce(${t.summaryShort}, ''))`
    ),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    rootMessageId: uuid('root_message_id'),
    parentMessageId: uuid('parent_message_id'),
    sequenceNo: integer('sequence_no').notNull().default(0),
    version: integer('version').notNull().default(1),
    isActiveVersion: boolean('is_active_version').notNull().default(true),
    role: text('role').notNull(),
    contentBlocks: jsonb('content_blocks').notNull().default([]),
    status: text('status').notNull().default('complete'),
    errorCode: text('error_code'),
    modelUsed: text('model_used'),
    providerUsed: text('provider_used'),
    citations: jsonb('citations').notNull().default([]),
    toolActivity: jsonb('tool_activity').notNull().default([]),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    latencyMs: integer('latency_ms'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_messages_conversation_created').on(t.conversationId, t.createdAt),
    uniqueIndex('uq_messages_conv_seq_ver').on(t.conversationId, t.sequenceNo, t.version),
    uniqueIndex('uq_messages_root_ver')
      .on(t.rootMessageId, t.version)
      .where(sql`${t.rootMessageId} IS NOT NULL`),
    check('messages_role_check', sql`${t.role} IN ('system', 'user', 'assistant', 'tool')`),
    check('messages_status_check', sql`${t.status} IN ('complete', 'streaming', 'failed', 'aborted')`),
  ]
);

export const mcpServers = pgTable(
  'mcp_servers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull().unique(),
    description: text('description').notNull().default(''),
    ownerTenantId: text('owner_tenant_id').notNull().default('default'),
    transport: text('transport').notNull(),
    endpointUrl: text('endpoint_url'),
    stdioCommand: text('stdio_command'),
    stdioArgs: jsonb('stdio_args').notNull().default([]),
    allowedHosts: jsonb('allowed_hosts').notNull().default([]),
    transportConfig: jsonb('transport_config').notNull().default({}),
    protocolVersion: text('protocol_version').notNull().default('2025-11-25'),
    capabilities: jsonb('capabilities').notNull().default({}),
    authVaultRef: text('auth_vault_ref').references(() => secretVaultEntries.refKey),
    status: text('status').notNull().default('disconnected'),
    healthStatus: text('health_status').notNull().default('unknown'),
    runtimeState: text('runtime_state').notNull().default('disabled'),
    isEnabled: boolean('is_enabled').notNull().default(false),
    externalExecutionApproved: boolean('external_execution_approved').notNull().default(false),
    maxConcurrency: integer('max_concurrency').notNull().default(2),
    timeoutMs: integer('timeout_ms').notNull().default(15000),
    rateLimitRpm: integer('rate_limit_rpm').notNull().default(30),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    activeVersionId: uuid('active_version_id'),
    lastConnectedAt: timestamp('last_connected_at', { withTimezone: true }),
    lastHealthCheckAt: timestamp('last_health_check_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_mcp_servers_tenant_slug').on(t.ownerTenantId, t.slug),
    index('idx_mcp_servers_tenant_enabled').on(t.ownerTenantId, t.isEnabled),
    check(
      'mcp_transport_check',
      sql`${t.transport} IN ('streamable_http', 'stdio', 'legacy_sse')`
    ),
    check(
      'mcp_status_check',
      sql`${t.status} IN ('connected', 'disconnected', 'error')`
    ),
    check(
      'mcp_servers_health_status_check',
      sql`${t.healthStatus} IN ('healthy', 'degraded', 'unhealthy', 'unknown')`
    ),
    check(
      'mcp_servers_runtime_state_check',
      sql`${t.runtimeState} IN ('idle', 'connecting', 'initializing', 'ready', 'degraded', 'disconnected', 'error', 'disabled')`
    ),
    check(
      'mcp_servers_limits_check',
      sql`${t.maxConcurrency} >= 1 AND ${t.maxConcurrency} <= 50 AND ${t.timeoutMs} >= 500 AND ${t.timeoutMs} <= 60000 AND ${t.rateLimitRpm} >= 1 AND ${t.rateLimitRpm} <= 600`
    ),
  ]
);

export const mcpServerVersions = pgTable(
  'mcp_server_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    protocolVersion: text('protocol_version').notNull(),
    transport: text('transport').notNull(),
    configSnapshot: jsonb('config_snapshot').notNull().default({}),
    capabilitiesSnapshot: jsonb('capabilities_snapshot').notNull().default({}),
    configSha256: text('config_sha256').notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_mcp_server_versions_num').on(t.serverId, t.versionNumber),
    check(
      'mcp_server_versions_transport_check',
      sql`${t.transport} IN ('streamable_http', 'stdio', 'legacy_sse')`
    ),
  ]
);

export const mcpTools = pgTable(
  'mcp_tools',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'cascade' }),
    serverVersionId: uuid('server_version_id').references(() => mcpServerVersions.id, {
      onDelete: 'set null',
    }),
    toolName: text('tool_name').notNull(),
    title: text('title').notNull().default(''),
    description: text('description').notNull().default(''),
    inputSchema: jsonb('input_schema').notNull().default({}),
    outputSchema: jsonb('output_schema'),
    annotations: jsonb('annotations').notNull().default({}),
    classification: text('classification').notNull().default('unknown'),
    schemaHash: text('schema_hash').notNull().default(''),
    isSchemaValid: boolean('is_schema_valid').notNull().default(false),
    schemaValidationErrors: jsonb('schema_validation_errors').notNull().default([]),
    permissionMode: text('permission_mode').notNull().default('deny'),
    riskLevel: text('risk_level').notNull().default('high'),
    rateLimitRpm: integer('rate_limit_rpm').notNull().default(15),
    timeoutMs: integer('timeout_ms').notNull().default(15000),
    maxOutputBytes: integer('max_output_bytes').notNull().default(262144),
    requiresHumanApproval: boolean('requires_human_approval').notNull().default(true),
    isEnabled: boolean('is_enabled').notNull().default(false),
    discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mcp_tools_server_name_uidx').on(t.serverId, t.toolName),
    index('idx_mcp_tools_server_enabled').on(t.serverId, t.isEnabled),
    check(
      'mcp_tools_permission_check',
      sql`${t.permissionMode} IN ('deny', 'read_only_auto', 'require_approval', 'super_admin_only')`
    ),
    check('mcp_tools_risk_check', sql`${t.riskLevel} IN ('low', 'medium', 'high', 'critical')`),
    check(
      'mcp_tools_classification_check',
      sql`${t.classification} IN ('read_only', 'write', 'destructive', 'unknown')`
    ),
    check(
      'mcp_tools_limits_check',
      sql`${t.rateLimitRpm} >= 1 AND ${t.rateLimitRpm} <= 600 AND ${t.timeoutMs} >= 500 AND ${t.timeoutMs} <= 60000 AND ${t.maxOutputBytes} >= 1024 AND ${t.maxOutputBytes} <= 2097152`
    ),
  ]
);

export const mcpCredentialsReferences = pgTable(
  'mcp_credentials_references',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'cascade' }),
    tenantId: text('tenant_id'),
    label: text('label').notNull(),
    authType: text('auth_type').notNull(),
    headerName: text('header_name'),
    envVarName: text('env_var_name'),
    vaultRefKey: text('vault_ref_key')
      .notNull()
      .references(() => secretVaultEntries.refKey, { onDelete: 'restrict' }),
    maskedHint: text('masked_hint').notNull(),
    keyVersion: integer('key_version').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    lastRotatedAt: timestamp('last_rotated_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_mcp_creds_server_label').on(t.serverId, t.label),
    index('idx_mcp_creds_vault_ref').on(t.vaultRefKey),
    check(
      'mcp_creds_auth_type_check',
      sql`${t.authType} IN ('none', 'bearer_token', 'api_key_header', 'basic_auth', 'custom_header', 'stdio_env')`
    ),
  ]
);

export const mcpToolPermissions = pgTable(
  'mcp_tool_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    toolId: uuid('tool_id')
      .notNull()
      .references(() => mcpTools.id, { onDelete: 'cascade' }),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'cascade' }),
    tenantId: text('tenant_id').notNull().default('default'),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id').notNull(),
    canRead: boolean('can_read').notNull().default(false),
    canWrite: boolean('can_write').notNull().default(false),
    decision: text('decision').notNull().default('deny'),
    rateLimitRpmOverride: integer('rate_limit_rpm_override'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_mcp_tool_perm_subject').on(t.toolId, t.tenantId, t.subjectType, t.subjectId),
    index('idx_mcp_tool_perm_server_tenant').on(t.serverId, t.tenantId),
    check('mcp_perm_subject_type_check', sql`${t.subjectType} IN ('role', 'user', 'tenant')`),
    check('mcp_perm_decision_check', sql`${t.decision} IN ('allow', 'deny', 'require_approval')`),
    check(
      'mcp_perm_rpm_check',
      sql`${t.rateLimitRpmOverride} IS NULL OR (${t.rateLimitRpmOverride} >= 1 AND ${t.rateLimitRpmOverride} <= 600)`
    ),
  ]
);

export const mcpApprovals = pgTable(
  'mcp_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'cascade' }),
    toolId: uuid('tool_id')
      .notNull()
      .references(() => mcpTools.id, { onDelete: 'cascade' }),
    toolName: text('tool_name').notNull(),
    requestedByUserId: uuid('requested_by_user_id')
      .notNull()
      .references(() => users.id),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    argsPreviewRedacted: jsonb('args_preview_redacted').notNull().default({}),
    argsSha256: text('args_sha256').notNull(),
    toolSchemaHash: text('tool_schema_hash').notNull(),
    classification: text('classification').notNull(),
    riskLevel: text('risk_level').notNull(),
    reason: text('reason'),
    status: text('status').notNull().default('pending'),
    decisionNote: text('decision_note'),
    decidedByUserId: uuid('decided_by_user_id').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    assignedToUserId: text('assigned_to_user_id'),
    escalationLevel: integer('escalation_level').notNull().default(0),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_mcp_approvals_tenant_status').on(t.tenantId, t.status, t.expiresAt),
    index('idx_mcp_approvals_requester').on(t.requestedByUserId, t.createdAt.desc()),
    index('idx_mcp_approvals_inbox').on(t.tenantId, t.status, t.slaDueAt, t.createdAt.desc()),
    index('idx_mcp_approvals_assignee')
      .on(t.tenantId, t.assignedToUserId, t.status)
      .where(sql`${t.assignedToUserId} IS NOT NULL`),
    check(
      'mcp_approvals_class_check',
      sql`${t.classification} IN ('read_only', 'write', 'destructive', 'unknown')`
    ),
    check('mcp_approvals_risk_check', sql`${t.riskLevel} IN ('low', 'medium', 'high', 'critical')`),
    check(
      'mcp_approvals_status_check',
      sql`${t.status} IN ('pending', 'approved', 'rejected', 'expired')`
    ),
    check(
      'mcp_approvals_human_only_check',
      sql`${t.status} IN ('pending', 'expired') OR ${t.decidedByUserId} IS NOT NULL`
    ),
    check('mcp_approvals_sha_nonempty', sql`length(${t.argsSha256}) = 64`),
    check('mcp_approvals_escalation_level_check', sql`${t.escalationLevel} >= 0`),
  ]
);

export const mcpExecutions = pgTable(
  'mcp_executions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'restrict' }),
    toolId: uuid('tool_id')
      .notNull()
      .references(() => mcpTools.id, { onDelete: 'cascade' }),
    toolName: text('tool_name').notNull(),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    approvalId: uuid('approval_id').references(() => mcpApprovals.id, { onDelete: 'set null' }),
    requestId: text('request_id'),
    status: text('status').notNull(),
    classification: text('classification').notNull(),
    argsRedacted: jsonb('args_redacted').notNull().default({}),
    outputPreviewRedacted: text('output_preview_redacted'),
    outputBytes: integer('output_bytes').notNull().default(0),
    outputTruncated: boolean('output_truncated').notNull().default(false),
    injectionWarning: boolean('injection_warning').notNull().default(false),
    durationMs: integer('duration_ms'),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    auditEventId: uuid('audit_event_id').references(() => auditLogs.id),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_mcp_executions_tenant_created').on(t.tenantId, t.createdAt.desc()),
    index('idx_mcp_executions_server_created').on(t.serverId, t.createdAt.desc()),
    index('idx_mcp_executions_user_created').on(t.userId, t.createdAt.desc()),
    check(
      'mcp_executions_status_check',
      sql`${t.status} IN ('pending_approval', 'running', 'succeeded', 'failed', 'timed_out', 'cancelled', 'denied', 'audit_failed')`
    ),
    check(
      'mcp_executions_class_check',
      sql`${t.classification} IN ('read_only', 'write', 'destructive', 'unknown')`
    ),
  ]
);

export const mcpExecutionEvents = pgTable(
  'mcp_execution_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    executionId: uuid('execution_id')
      .notNull()
      .references(() => mcpExecutions.id, { onDelete: 'restrict' }),
    tenantId: text('tenant_id').notNull().default('default'),
    serverId: uuid('server_id')
      .notNull()
      .references(() => mcpServers.id, { onDelete: 'restrict' }),
    eventType: text('event_type').notNull(),
    severity: text('severity').notNull().default('info'),
    message: text('message').notNull(),
    detailsRedacted: jsonb('details_redacted').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_mcp_exec_events_execution').on(t.executionId, t.createdAt.asc()),
    index('idx_mcp_exec_events_server_created').on(t.serverId, t.createdAt.desc()),
    index('idx_mcp_exec_events_tenant_created').on(t.tenantId, t.createdAt.desc()),
    check('mcp_exec_events_severity_check', sql`${t.severity} IN ('debug', 'info', 'warn', 'error')`),
  ]
);

export const skills = pgTable(
  'skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sourceType: text('source_type').notNull(),
    sourceRef: text('source_ref'),
    activeVersionId: uuid('active_version_id'),
    isEnabled: boolean('is_enabled').notNull().default(false),
    sandboxPolicy: jsonb('sandbox_policy')
      .notNull()
      .default({ network: 'deny', fs: 'readonly', timeoutMs: 5000, memoryMb: 128 }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('skills_source_check', sql`${t.sourceType} IN ('manual', 'zip', 'github')`)]
);

export const skillVersions = pgTable(
  'skill_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    skillMd: text('skill_md').notNull(),
    manifest: jsonb('manifest').notNull().default({}),
    artifactSha256: text('artifact_sha256').notNull(),
    storageUri: text('storage_uri').notNull(),
    dependencies: jsonb('dependencies').notNull().default([]),
    status: text('status').notNull().default('draft'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('skill_versions_skill_version_uidx').on(t.skillId, t.version),
    check(
      'skill_versions_status_check',
      sql`${t.status} IN ('draft', 'tested', 'active', 'rolled_back', 'rejected')`
    ),
  ]
);

export const agentDefinitions = pgTable(
  'agent_definitions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    slug: text('slug').notNull(),
    baseBlueprintSlug: text('base_blueprint_slug'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    systemPrompt: text('system_prompt').notNull().default(''),
    defaultProviderSlug: text('default_provider_slug'),
    defaultModelId: text('default_model_id'),
    allowedMcpToolNames: jsonb('allowed_mcp_tool_names').notNull().default([]),
    allowedDelegateSlugs: jsonb('allowed_delegate_slugs').notNull().default([]),
    sandboxPolicy: jsonb('sandbox_policy').notNull().default({
      allowShell: false,
      allowFilesystem: false,
      allowUnrestrictedNetwork: false,
      allowMemoryRead: true,
      allowMemoryWriteProposal: false,
      allowSubAgentDelegation: true,
    }),
    budgets: jsonb('budgets').notNull().default({
      maxSteps: 12,
      maxDurationMs: 120000,
      maxInputTokens: 50000,
      maxOutputTokens: 16000,
      maxTotalTokens: 66000,
      maxCostUsd: 1,
      maxSubAgents: 4,
      maxDelegationDepth: 2,
      maxRetriesPerIdempotentStep: 2,
      requireVerifiedPricingForAutoRun: true,
    }),
    requiresApprovalForWrites: boolean('requires_approval_for_writes').notNull().default(true),
    allowMcpTools: boolean('allow_mcp_tools').notNull().default(false),
    autoExecutionEnabled: boolean('auto_execution_enabled').notNull().default(false),
    isEnabled: boolean('is_enabled').notNull().default(false),
    activeVersionId: uuid('active_version_id'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_agent_defs_tenant_slug').on(t.tenantId, t.slug),
    index('idx_agent_defs_tenant_enabled').on(t.tenantId, t.isEnabled),
    check(
      'agent_defs_no_host_shell_check',
      sql`coalesce((${t.sandboxPolicy}->>'allowShell')::boolean, false) = false AND coalesce((${t.sandboxPolicy}->>'allowFilesystem')::boolean, false) = false AND coalesce((${t.sandboxPolicy}->>'allowUnrestrictedNetwork')::boolean, false) = false`
    ),
  ]
);

export const agentDefinitionVersions = pgTable(
  'agent_definition_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    definitionId: uuid('definition_id')
      .notNull()
      .references(() => agentDefinitions.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    configSnapshot: jsonb('config_snapshot').notNull().default({}),
    configSha256: text('config_sha256').notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_agent_def_versions_num').on(t.definitionId, t.versionNumber),
    check('agent_def_versions_sha_len', sql`length(${t.configSha256}) = 64`),
  ]
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    agentDefinitionId: uuid('agent_definition_id').references(() => agentDefinitions.id, {
      onDelete: 'set null',
    }),
    agentVersionId: uuid('agent_version_id').references(() => agentDefinitionVersions.id, {
      onDelete: 'set null',
    }),
    agentSlug: text('agent_slug').notNull(),
    goal: text('goal').notNull(),
    parentRunId: uuid('parent_run_id').references((): AnyPgColumn => agentRuns.id, {
      onDelete: 'set null',
    }),
    rootRunId: uuid('root_run_id').references((): AnyPgColumn => agentRuns.id, {
      onDelete: 'set null',
    }),
    delegationDepth: integer('delegation_depth').notNull().default(0),
    idempotencyKey: text('idempotency_key'),
    planJson: jsonb('plan_json').notNull().default([]),
    budgetsJson: jsonb('budgets_json').notNull().default({}),
    usageJson: jsonb('usage_json').notNull().default({}),
    status: text('status').notNull().default('planning'),
    resultSummary: text('result_summary'),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    checkpointSeq: integer('checkpoint_seq').notNull().default(0),
    leaseOwnerId: text('lease_owner_id'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_agent_runs_tenant_created').on(t.tenantId, t.createdAt.desc()),
    index('idx_agent_runs_status_lease').on(t.status, t.leaseExpiresAt),
    uniqueIndex('uq_agent_runs_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    check(
      'agent_runs_status_check',
      sql`${t.status} IN ('pending', 'planning', 'running', 'paused', 'awaiting_approval', 'recovering', 'completed', 'cancelled', 'failed', 'timed_out', 'budget_exceeded', 'audit_failed')`
    ),
    check(
      'agent_runs_depth_check',
      sql`${t.delegationDepth} >= 0 AND ${t.delegationDepth} <= 5`
    ),
  ]
);

/**
 * Human-in-the-loop approval table.
 * Enforces at PostgreSQL level that AI can NEVER approve its own operations.
 */
export const approvalRequests = pgTable(
  'approval_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    agentRunId: uuid('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    stepId: text('step_id'),
    requestedByUser: uuid('requested_by_user')
      .notNull()
      .references(() => users.id),
    actionType: text('action_type').notNull(),
    targetRef: text('target_ref').notNull(),
    payloadPreview: jsonb('payload_preview').notNull().default({}),
    argsSha256: text('args_sha256'),
    idempotencyKey: text('idempotency_key'),
    mcpApprovalId: uuid('mcp_approval_id').references(() => mcpApprovals.id, {
      onDelete: 'set null',
    }),
    riskLevel: text('risk_level').notNull(),
    status: text('status').notNull().default('pending'),
    decisionNote: text('decision_note'),
    decidedByUser: uuid('decided_by_user').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    sourceType: text('source_type').notNull().default('agent'),
    sourceRefId: uuid('source_ref_id'),
    assignedToUserId: text('assigned_to_user_id'),
    escalationLevel: integer('escalation_level').notNull().default(0),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_approval_requests_tenant_status').on(t.tenantId, t.status, t.expiresAt),
    index('idx_approval_requests_inbox').on(t.tenantId, t.status, t.slaDueAt, t.createdAt.desc()),
    index('idx_approval_requests_assignee')
      .on(t.tenantId, t.assignedToUserId, t.status)
      .where(sql`${t.assignedToUserId} IS NOT NULL`),
    check('approval_risk_check', sql`${t.riskLevel} IN ('medium', 'high', 'critical')`),
    check(
      'approval_status_check',
      sql`${t.status} IN ('pending', 'approved', 'rejected', 'expired')`
    ),
    check(
      'approval_human_only_check',
      sql`${t.status} IN ('pending', 'expired') OR ${t.decidedByUser} IS NOT NULL`
    ),
    check(
      'approval_requests_source_type_check',
      sql`${t.sourceType} IN ('agent', 'mcp_tool', 'workflow')`
    ),
    check('approval_requests_escalation_level_check', sql`${t.escalationLevel} >= 0`),
  ]
);

export const agentTaskSteps = pgTable(
  'agent_task_steps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    tenantId: text('tenant_id').notNull().default('default'),
    stepId: text('step_id').notNull(),
    stepOrder: integer('step_order').notNull().default(0),
    title: text('title').notNull(),
    type: text('type').notNull(),
    status: text('status').notNull().default('pending'),
    idempotent: boolean('idempotent').notNull().default(true),
    idempotencyKey: text('idempotency_key').notNull(),
    riskLevel: text('risk_level').notNull().default('low'),
    requiresApproval: boolean('requires_approval').notNull().default(false),
    approvalId: uuid('approval_id').references(() => approvalRequests.id, {
      onDelete: 'set null',
    }),
    mcpExecutionId: uuid('mcp_execution_id').references(() => mcpExecutions.id, {
      onDelete: 'set null',
    }),
    subRunId: uuid('sub_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    attemptCount: integer('attempt_count').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(0),
    inputRedacted: jsonb('input_redacted').notNull().default({}),
    outputRedacted: text('output_redacted'),
    injectionWarning: boolean('injection_warning').notNull().default(false),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_agent_steps_run_step').on(t.runId, t.stepId),
    index('idx_agent_steps_idempotency').on(t.tenantId, t.idempotencyKey),
    check(
      'agent_steps_type_check',
      sql`${t.type} IN ('llm_reasoning', 'memory_recall', 'mcp_tool', 'sub_agent', 'approval_gate', 'synthesis')`
    ),
    check(
      'agent_steps_status_check',
      sql`${t.status} IN ('pending', 'ready', 'running', 'awaiting_approval', 'retrying', 'completed', 'failed', 'skipped', 'cancelled', 'timed_out')`
    ),
    check('agent_steps_risk_check', sql`${t.riskLevel} IN ('low', 'medium', 'high', 'critical')`),
    check(
      'agent_steps_retries_check',
      sql`${t.attemptCount} >= 0 AND ${t.maxRetries} >= 0 AND ${t.maxRetries} <= 5`
    ),
  ]
);

export const agentCheckpoints = pgTable(
  'agent_checkpoints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'restrict' }),
    tenantId: text('tenant_id').notNull().default('default'),
    checkpointSeq: integer('checkpoint_seq').notNull(),
    status: text('status').notNull(),
    completedStepIds: jsonb('completed_step_ids').notNull().default([]),
    executedIdempotencyKeys: jsonb('executed_idempotency_keys').notNull().default([]),
    stateSnapshotRedacted: jsonb('state_snapshot_redacted').notNull().default({}),
    usageSnapshot: jsonb('usage_snapshot').notNull().default({}),
    snapshotSha256: text('snapshot_sha256').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_agent_checkpoints_run_seq').on(t.runId, t.checkpointSeq),
    check('agent_checkpoints_sha_len', sql`length(${t.snapshotSha256}) = 64`),
  ]
);

export const agentRunEvents = pgTable(
  'agent_run_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'restrict' }),
    tenantId: text('tenant_id').notNull().default('default'),
    stepId: text('step_id'),
    eventType: text('event_type').notNull(),
    severity: text('severity').notNull().default('info'),
    message: text('message').notNull(),
    detailsRedacted: jsonb('details_redacted').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_agent_run_events_run_created').on(t.runId, t.createdAt.asc()),
    index('idx_agent_run_events_tenant_created').on(t.tenantId, t.createdAt.desc()),
    check(
      'agent_run_events_severity_check',
      sql`${t.severity} IN ('debug', 'info', 'warn', 'error')`
    ),
  ]
);

export const agentUsageLedger = pgTable(
  'agent_usage_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    providerSlug: text('provider_slug').notNull(),
    modelId: text('model_id').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 12, scale: 6 }),
    actualCostUsd: numeric('actual_cost_usd', { precision: 12, scale: 6 }),
    costSource: text('cost_source').notNull().default('unavailable'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_agent_usage_tenant_created').on(t.tenantId, t.createdAt.desc()),
    index('idx_agent_usage_run').on(t.runId),
    check(
      'agent_usage_cost_source_check',
      sql`${t.costSource} IN ('provider_reported', 'registry_estimate', 'unavailable')`
    ),
  ]
);

export const userMemorySettings = pgTable('user_memory_settings', {
  ownerId: uuid('owner_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  memoryEnabled: boolean('memory_enabled').notNull().default(true),
  enabledCategories: jsonb('enabled_categories').notNull().default([
    'user_preferences',
    'communication_preferences',
    'long_term_goals',
    'projects',
    'business_context',
    'important_decisions',
    'approved_personal_context',
    'recurring_workflows',
  ]),
  defaultRetentionPolicy: text('default_retention_policy').notNull().default('days_365'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memories = pgTable(
  'memories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull(),
    category: text('category').notNull().default('business_context'),
    sourceType: text('source_type').notNull().default('user_explicit'),
    sourceConversationId: uuid('source_conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    content: text('content').notNull(),
    confidence: real('confidence').notNull().default(0.8),
    importance: real('importance').notNull().default(0.5),
    visibility: text('visibility').notNull().default('private'),
    retentionPolicy: text('retention_policy').notNull().default('days_365'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    embedding: vector1536('embedding'),
    sourceMessageId: uuid('source_message_id').references(() => messages.id, {
      onDelete: 'set null',
    }),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_memories_owner').on(t.ownerId, t.scope),
    index('idx_memories_owner_cat').on(t.ownerId, t.category, t.importance.desc()),
    index('idx_memories_expires').on(t.expiresAt).where(sql`${t.expiresAt} IS NOT NULL`),
    index('idx_memories_content_fts').using(
      'gin',
      sql`to_tsvector('simple', coalesce(${t.content}, ''))`
    ),
    index('idx_memories_embedding_hnsw')
      .using('hnsw', t.embedding.op('vector_cosine_ops'))
      .where(sql`${t.embedding} IS NOT NULL`),
    check('memories_scope_check', sql`${t.scope} IN ('user', 'agent', 'workspace')`),
    check(
      'memories_category_check',
      sql`${t.category} IN ('user_preferences', 'communication_preferences', 'long_term_goals', 'projects', 'business_context', 'important_decisions', 'approved_personal_context', 'recurring_workflows')`
    ),
    check('memories_visibility_check', sql`${t.visibility} IN ('private', 'workspace_shared')`),
    check(
      'memories_retention_check',
      sql`${t.retentionPolicy} IN ('indefinite', 'days_30', 'days_90', 'days_365', 'session_only')`
    ),
    check('memories_confidence_range_check', sql`${t.confidence} >= 0 AND ${t.confidence} <= 1`),
    check('memories_importance_range_check', sql`${t.importance} >= 0 AND ${t.importance} <= 1`),
  ]
);

export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id').references(() => messages.id, { onDelete: 'set null' }),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    scanStatus: text('scan_status').notNull().default('pending'),
    scanDetail: text('scan_detail'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_attachments_owner').on(t.ownerId, t.createdAt.desc()),
    index('idx_attachments_conv').on(t.conversationId),
    check(
      'attachments_scan_status_check',
      sql`${t.scanStatus} IN ('pending', 'clean', 'quarantined', 'rejected')`
    ),
  ]
);

export const knowledgeBases = pgTable(
  'knowledge_bases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    visibility: text('visibility').notNull().default('private'),
    allowedRoles: text('allowed_roles').array().notNull().default(sql`ARRAY[]::text[]`),
    embeddingModel: text('embedding_model').notNull().default('gemini-embedding-001'),
    embeddingDimensions: integer('embedding_dimensions').notNull().default(1536),
    chunkSizeTokens: integer('chunk_size_tokens').notNull().default(512),
    chunkOverlapTokens: integer('chunk_overlap_tokens').notNull().default(64),
    retentionDays: integer('retention_days'),
    ownerUserId: text('owner_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_knowledge_bases_tenant_slug').on(t.tenantId, t.slug),
    index('idx_knowledge_bases_tenant_active')
      .on(t.tenantId, t.createdAt.desc())
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      'kb_visibility_check',
      sql`${t.visibility} IN ('private', 'team', 'tenant', 'role_restricted')`
    ),
    check('kb_embedding_dims_check', sql`${t.embeddingDimensions} = 1536`),
    check('kb_chunk_size_check', sql`${t.chunkSizeTokens} BETWEEN 128 AND 2048`),
    check(
      'kb_chunk_overlap_check',
      sql`${t.chunkOverlapTokens} >= 0 AND ${t.chunkOverlapTokens} < ${t.chunkSizeTokens}`
    ),
    check('kb_retention_days_check', sql`${t.retentionDays} IS NULL OR ${t.retentionDays} >= 1`),
  ]
);

export const knowledgeBaseMemberships = pgTable(
  'knowledge_base_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    kbId: uuid('kb_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'restrict' }),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id').notNull(),
    permissionLevel: text('permission_level').notNull(),
    grantedByUserId: text('granted_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_kb_members_unique').on(t.tenantId, t.kbId, t.subjectType, t.subjectId),
    index('idx_kb_members_lookup').on(t.tenantId, t.subjectType, t.subjectId),
    check('kb_members_subject_type_check', sql`${t.subjectType} IN ('user', 'role')`),
    check(
      'kb_members_permission_check',
      sql`${t.permissionLevel} IN ('reader', 'editor', 'manager')`
    ),
  ]
);

export const knowledgeDocuments = pgTable(
  'knowledge_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    kbId: uuid('kb_id').references(() => knowledgeBases.id, { onDelete: 'restrict' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attachmentId: uuid('attachment_id').references(() => attachments.id, { onDelete: 'restrict' }),
    activeVersionId: uuid('active_version_id'),
    title: text('title').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    contentSha256: text('content_sha256'),
    storageUri: text('storage_uri').notNull(),
    visibility: text('visibility').notNull().default('private'),
    allowedRoles: text('allowed_roles').array().notNull().default(sql`ARRAY[]::text[]`),
    status: text('status').notNull().default('queued'),
    embeddingModel: text('embedding_model'),
    embeddingDimensions: integer('embedding_dimensions'),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_knowledge_docs_tenant_kb_active').on(
      t.tenantId,
      t.kbId,
      t.archivedAt,
      t.createdAt.desc()
    ),
    index('idx_knowledge_docs_tenant_sha256')
      .on(t.tenantId, t.kbId, t.contentSha256)
      .where(sql`${t.contentSha256} IS NOT NULL AND ${t.archivedAt} IS NULL`),
    check(
      'knowledge_docs_status_check',
      sql`${t.status} IN ('uploaded', 'scanning', 'clean', 'queued', 'processing', 'indexing', 'indexed', 'ready', 'rejected', 'quarantined', 'failed', 'archived')`
    ),
    check(
      'knowledge_docs_visibility_check',
      sql`${t.visibility} IN ('private', 'team', 'tenant', 'role_restricted')`
    ),
    check(
      'knowledge_docs_embedding_dims_check',
      sql`${t.embeddingDimensions} IS NULL OR ${t.embeddingDimensions} = 1536`
    ),
  ]
);

export const knowledgeDocumentVersions = pgTable(
  'knowledge_document_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => knowledgeDocuments.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    attachmentId: uuid('attachment_id').references(() => attachments.id, { onDelete: 'restrict' }),
    sha256: text('sha256').notNull(),
    contentSha256: text('content_sha256'),
    mimeType: text('mime_type').notNull(),
    byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('uploaded'),
    embeddingProvider: text('embedding_provider'),
    embeddingModel: text('embedding_model'),
    embeddingDimensions: integer('embedding_dimensions'),
    chunkCount: integer('chunk_count').notNull().default(0),
    injectionWarningCount: integer('injection_warning_count').notNull().default(0),
    metadata: jsonb('metadata').notNull().default({}),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    indexedAt: timestamp('indexed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_kb_doc_versions_doc_num').on(t.documentId, t.versionNumber),
    index('idx_kb_doc_versions_tenant_sha256').on(t.tenantId, t.sha256),
    check('kb_doc_ver_number_check', sql`${t.versionNumber} >= 1`),
    check('kb_doc_ver_size_check', sql`${t.byteSize} >= 0`),
    check(
      'kb_doc_ver_chunks_check',
      sql`${t.chunkCount} >= 0 AND ${t.injectionWarningCount} >= 0`
    ),
    check(
      'kb_doc_ver_embedding_dims_check',
      sql`${t.embeddingDimensions} IS NULL OR ${t.embeddingDimensions} = 1536`
    ),
    check(
      'kb_doc_ver_status_check',
      sql`${t.status} IN ('uploaded', 'scanning', 'clean', 'queued', 'processing', 'indexing', 'indexed', 'ready', 'rejected', 'quarantined', 'failed', 'archived')`
    ),
  ]
);

export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    documentId: uuid('document_id')
      .notNull()
      .references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
    versionId: uuid('version_id').references(() => knowledgeDocumentVersions.id, {
      onDelete: 'restrict',
    }),
    chunkIndex: integer('chunk_index').notNull(),
    isActiveVersion: boolean('is_active_version').notNull().default(true),
    content: text('content').notNull(),
    contentSha256: text('content_sha256'),
    headingPath: text('heading_path'),
    pageNumber: integer('page_number'),
    sheetRange: text('sheet_range'),
    charStart: integer('char_start'),
    charEnd: integer('char_end'),
    tokenCount: integer('token_count'),
    injectionWarning: boolean('injection_warning').notNull().default(false),
    injectionPatterns: text('injection_patterns').array().notNull().default(sql`ARRAY[]::text[]`),
    embeddingModel: text('embedding_model'),
    embeddingDimensions: integer('embedding_dimensions'),
    metadata: jsonb('metadata').notNull().default({}),
    embedding: vector1536('embedding'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_knowledge_chunks_ver_idx')
      .on(t.versionId, t.chunkIndex)
      .where(sql`${t.versionId} IS NOT NULL`),
    uniqueIndex('uq_knowledge_chunks_legacy_doc_idx')
      .on(t.documentId, t.chunkIndex)
      .where(sql`${t.versionId} IS NULL`),
    index('idx_knowledge_chunks_tenant_doc_active')
      .on(t.tenantId, t.documentId, t.isActiveVersion)
      .where(sql`${t.archivedAt} IS NULL`),
    index('idx_knowledge_chunks_rag_active')
      .on(t.tenantId, t.documentId, t.versionId)
      .where(sql`${t.isActiveVersion} = TRUE AND ${t.archivedAt} IS NULL`),
    check(
      'knowledge_chunks_embedding_dims_check',
      sql`${t.embeddingDimensions} IS NULL OR ${t.embeddingDimensions} = 1536`
    ),
  ]
);

export const knowledgeIngestionJobs = pgTable(
  'knowledge_ingestion_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    kbId: uuid('kb_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => knowledgeDocuments.id, { onDelete: 'restrict' }),
    versionId: uuid('version_id')
      .notNull()
      .references(() => knowledgeDocumentVersions.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key'),
    status: text('status').notNull().default('queued'),
    stage: text('stage').notNull().default('queued'),
    attempt: integer('attempt').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull().defaultNow(),
    lastErrorCode: text('last_error_code'),
    lastErrorRedacted: text('last_error_redacted'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_kb_jobs_tenant_idem')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_kb_jobs_claimable').on(t.status, t.nextRunAt, t.leaseExpiresAt),
    index('idx_kb_jobs_tenant_doc').on(t.tenantId, t.documentId, t.createdAt.desc()),
    check(
      'kb_jobs_status_check',
      sql`${t.status} IN ('queued', 'running', 'completed', 'failed', 'cancelled')`
    ),
    check('kb_jobs_attempts_check', sql`${t.attempt} >= 0 AND ${t.maxAttempts} >= 1`),
  ]
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id),
    tenantId: text('tenant_id').notNull().default('default'),
    providerSlug: text('provider_slug').notNull(),
    modelId: text('model_id').notNull(),
    modality: text('modality').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    audioSeconds: numeric('audio_seconds', { precision: 10, scale: 2 }).notNull().default('0'),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 12, scale: 6 })
      .notNull()
      .default('0'),
    latencyMs: integer('latency_ms'),
    status: text('status').notNull().default('ok'),
    sessionId: text('session_id'),
    routingDecisionId: text('routing_decision_id'),
    routingMode: text('routing_mode').notNull().default('auto'),
    cachedInputTokens: integer('cached_input_tokens'),
    actualCostUsd: numeric('actual_cost_usd', { precision: 12, scale: 6 }),
    costSource: text('cost_source').notNull().default('unavailable'),
    errorCode: text('error_code'),
    switchedViaFallback: boolean('switched_via_fallback').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_usage_events_created').on(t.createdAt),
    index('idx_usage_events_tenant_created').on(t.tenantId, t.createdAt.desc()),
    check(
      'usage_modality_check',
      sql`${t.modality} IN ('chat', 'embedding', 'voice_live', 'voice_tts', 'vision', 'research', 'document')`
    ),
  ]
);

export const routingLogs = pgTable(
  'routing_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    sessionId: text('session_id'),
    routingMode: text('routing_mode').notNull(),
    requestedProvider: text('requested_provider'),
    requestedModel: text('requested_model'),
    selectedProvider: text('selected_provider').notNull(),
    selectedModel: text('selected_model').notNull(),
    switchedFromPrimary: boolean('switched_from_primary').notNull().default(false),
    switchReason: text('switch_reason'),
    explanation: text('explanation').notNull(),
    candidatesJson: jsonb('candidates_json').notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_routing_logs_created').on(t.createdAt)]
);

export const automations = pgTable(
  'automations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull().default('default'),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    agentDefinitionId: uuid('agent_definition_id').references(() => agentDefinitions.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    triggerType: text('trigger_type').notNull(),
    cronExpression: text('cron_expression'),
    timezone: text('timezone').notNull().default('UTC'),
    triggerConfig: jsonb('trigger_config').notNull().default({}),
    workflowSteps: jsonb('workflow_steps').notNull().default([]),
    requiresApproval: boolean('requires_approval').notNull().default(true),
    isEnabled: boolean('is_enabled').notNull().default(false),
    maxConcurrentRuns: integer('max_concurrent_runs').notNull().default(1),
    overlapPolicy: text('overlap_policy').notNull().default('skip'),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastRunId: uuid('last_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    lastErrorRedacted: text('last_error_redacted'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_automations_due')
      .on(t.isEnabled, t.nextRunAt)
      .where(sql`${t.isEnabled} = TRUE`),
    check(
      'automations_trigger_check',
      sql`${t.triggerType} IN ('manual', 'schedule', 'webhook', 'event')`
    ),
    check('automations_overlap_policy_check', sql`${t.overlapPolicy} IN ('skip', 'queue')`),
    check(
      'automations_max_conc_check',
      sql`${t.maxConcurrentRuns} >= 1 AND ${t.maxConcurrentRuns} <= 10`
    ),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    actorRole: text('actor_role'),
    eventType: text('event_type').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    outcome: text('outcome').notNull(),
    ipAddress: text('ip_address'),
    requestId: text('request_id'),
    details: jsonb('details').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_audit_logs_created').on(t.createdAt),
    check(
      'audit_outcome_check',
      sql`${t.outcome} IN ('allowed', 'denied', 'error', 'approved', 'rejected')`
    ),
  ]
);

// ============================================================================
// Sub-Phase 6.5 — HITL Workspace Metadata Tables (Migration 0007)
// Zero duplicate approval tables; complements approval_requests & mcp_approvals.
// ============================================================================

export const approvalEscalationPolicies = pgTable(
  'approval_escalation_policies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    riskLevel: text('risk_level').notNull(),
    warnAfterSeconds: integer('warn_after_seconds').notNull(),
    escalateAfterSeconds: integer('escalate_after_seconds').notNull(),
    maxTtlSeconds: integer('max_ttl_seconds').notNull(),
    escalateToRole: text('escalate_to_role').notNull(),
    onTimeout: text('on_timeout').notNull().default('expire_deny'),
    isEnabled: boolean('is_enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_approval_esc_pol_tenant_risk').on(t.tenantId, t.riskLevel),
    check('approval_esc_pol_risk_check', sql`${t.riskLevel} IN ('medium', 'high', 'critical')`),
    check('approval_esc_pol_warn_pos', sql`${t.warnAfterSeconds} > 0`),
    check('approval_esc_pol_esc_gt_warn', sql`${t.escalateAfterSeconds} > ${t.warnAfterSeconds}`),
    check('approval_esc_pol_ttl_ge_esc', sql`${t.maxTtlSeconds} >= ${t.escalateAfterSeconds}`),
    check('approval_esc_pol_role_check', sql`${t.escalateToRole} IN ('ADMIN', 'SUPER_ADMIN')`),
    check('approval_esc_pol_timeout_deny_only', sql`${t.onTimeout} = 'expire_deny'`),
  ]
);

export const approvalReviewComments = pgTable(
  'approval_review_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    approvalTargetType: text('approval_target_type').notNull(),
    approvalTargetId: uuid('approval_target_id').notNull(),
    authorUserId: text('author_user_id').notNull(),
    authorRole: text('author_role').notNull(),
    commentType: text('comment_type').notNull(),
    bodyRedacted: text('body_redacted').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_approval_comments_target').on(
      t.tenantId,
      t.approvalTargetType,
      t.approvalTargetId,
      t.createdAt.asc()
    ),
    check(
      'approval_comments_target_type_check',
      sql`${t.approvalTargetType} IN ('approval_request', 'mcp_approval')`
    ),
    check(
      'approval_comments_type_check',
      sql`${t.commentType} IN ('note', 'change_request', 'escalation_note', 'decision_rationale')`
    ),
    check(
      'approval_comments_body_len_check',
      sql`length(${t.bodyRedacted}) >= 1 AND length(${t.bodyRedacted}) <= 4000`
    ),
  ]
);

export const approvalEscalations = pgTable(
  'approval_escalations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    approvalTargetType: text('approval_target_type').notNull(),
    approvalTargetId: uuid('approval_target_id').notNull(),
    fromLevel: integer('from_level').notNull(),
    toLevel: integer('to_level').notNull(),
    escalatedToRole: text('escalated_to_role').notNull(),
    reason: text('reason').notNull(),
    actionTaken: text('action_taken').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_approval_escalations_target').on(
      t.tenantId,
      t.approvalTargetType,
      t.approvalTargetId,
      t.createdAt.asc()
    ),
    check(
      'approval_esc_target_type_check',
      sql`${t.approvalTargetType} IN ('approval_request', 'mcp_approval')`
    ),
    check(
      'approval_esc_levels_check',
      sql`${t.fromLevel} >= 0 AND ${t.toLevel} >= ${t.fromLevel}`
    ),
    check('approval_esc_role_check', sql`${t.escalatedToRole} IN ('ADMIN', 'SUPER_ADMIN')`),
    check(
      'approval_esc_action_check',
      sql`${t.actionTaken} IN ('warned', 'escalated', 'expired_denied')`
    ),
  ]
);

// ============================================================================
// Sub-Phase 6.3 — RAG 2.0 Config & Privacy-Safe Retrieval Logs (Migration 0009)
// ============================================================================

export const ragTenantConfigs = pgTable(
  'rag_tenant_configs',
  {
    tenantId: text('tenant_id').primaryKey(),
    defaultTopK: integer('default_top_k').notNull().default(6),
    minScore: real('min_score').notNull().default(0.01),
    maxContextTokens: integer('max_context_tokens').notNull().default(2000),
    defaultAnswerMode: text('default_answer_mode').notNull().default('strict'),
    rrfK: integer('rrf_k').notNull().default(60),
    semanticWeight: real('semantic_weight').notNull().default(1.0),
    lexicalWeight: real('lexical_weight').notNull().default(1.0),
    requireSemantic: boolean('require_semantic').notNull().default(true),
    updatedByUserId: text('updated_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('rag_cfg_top_k_check', sql`${t.defaultTopK} BETWEEN 1 AND 20`),
    check('rag_cfg_min_score_check', sql`${t.minScore} >= 0 AND ${t.minScore} <= 1`),
    check('rag_cfg_max_tokens_check', sql`${t.maxContextTokens} BETWEEN 256 AND 12000`),
    check(
      'rag_cfg_answer_mode_check',
      sql`${t.defaultAnswerMode} IN ('strict', 'labeled_inference')`
    ),
    check('rag_cfg_rrf_k_check', sql`${t.rrfK} BETWEEN 1 AND 200`),
    check(
      'rag_cfg_weights_check',
      sql`${t.semanticWeight} >= 0 AND ${t.lexicalWeight} >= 0 AND (${t.semanticWeight} + ${t.lexicalWeight}) > 0`
    ),
  ]
);

export const ragRetrievalLogs = pgTable(
  'rag_retrieval_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    userId: text('user_id').notNull(),
    userRole: text('user_role').notNull(),
    requestId: text('request_id'),
    querySha256: text('query_sha256').notNull(),
    kbIds: uuid('kb_ids').array().notNull().default(sql`ARRAY[]::uuid[]`),
    mode: text('mode').notNull().default('hybrid'),
    answerMode: text('answer_mode'),
    backend: text('backend').notNull().default('postgres_pgvector'),
    semanticCount: integer('semantic_count').notNull().default(0),
    lexicalCount: integer('lexical_count').notNull().default(0),
    rrfCount: integer('rrf_count').notNull().default(0),
    returnedCount: integer('returned_count').notNull().default(0),
    semanticLatencyMs: integer('semantic_latency_ms'),
    lexicalLatencyMs: integer('lexical_latency_ms'),
    rerankLatencyMs: integer('rerank_latency_ms'),
    totalLatencyMs: integer('total_latency_ms').notNull().default(0),
    contextTokenEstimate: integer('context_token_estimate').notNull().default(0),
    providerSlug: text('provider_slug'),
    modelId: text('model_id'),
    citationCount: integer('citation_count').notNull().default(0),
    topScore: real('top_score'),
    insufficientEvidence: boolean('insufficient_evidence').notNull().default(false),
    degradedMode: text('degraded_mode'),
    injectionWarningCount: integer('injection_warning_count').notNull().default(0),
    citedChunkIds: uuid('cited_chunk_ids').array().notNull().default(sql`ARRAY[]::uuid[]`),
    failureCategory: text('failure_category'),
    feedbackRating: smallint('feedback_rating'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_rag_retrieval_logs_tenant_created').on(t.tenantId, t.createdAt.desc()),
    index('idx_rag_retrieval_logs_tenant_insufficient').on(
      t.tenantId,
      t.insufficientEvidence,
      t.createdAt.desc()
    ),
    index('idx_rag_retrieval_logs_tenant_user').on(t.tenantId, t.userId, t.createdAt.desc()),
    check('rag_logs_mode_check', sql`${t.mode} IN ('hybrid', 'semantic', 'lexical')`),
    check(
      'rag_logs_answer_mode_check',
      sql`${t.answerMode} IS NULL OR ${t.answerMode} IN ('strict', 'labeled_inference')`
    ),
    check(
      'rag_logs_backend_check',
      sql`${t.backend} IN ('postgres_pgvector', 'dev_memory_simulation')`
    ),
    check(
      'rag_logs_degraded_check',
      sql`${t.degradedMode} IS NULL OR ${t.degradedMode} = 'lexical_only'`
    ),
    check(
      'rag_logs_feedback_check',
      sql`${t.feedbackRating} IS NULL OR ${t.feedbackRating} IN (-1, 1)`
    ),
    check('rag_logs_query_sha_len_check', sql`char_length(${t.querySha256}) = 64`),
  ]
);

// ============================================================================
// Sub-Phase 6.4 — AI Evaluation Engine (Migration 0010)
// ============================================================================

export const evalDatasets = pgTable(
  'eval_datasets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    targetType: text('target_type').notNull(),
    activeVersionId: uuid('active_version_id'),
    latestVersionNumber: integer('latest_version_number').notNull().default(0),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_eval_datasets_tenant_slug').on(t.tenantId, t.slug),
    index('idx_eval_datasets_tenant_target')
      .on(t.tenantId, t.targetType, t.createdAt.desc())
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      'eval_datasets_target_check',
      sql`${t.targetType} IN ('model', 'prompt', 'rag', 'agent', 'workflow')`
    ),
    check('eval_datasets_ver_num_check', sql`${t.latestVersionNumber} >= 0`),
  ]
);

export const evalDatasetVersions = pgTable(
  'eval_dataset_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    datasetId: uuid('dataset_id')
      .notNull()
      .references(() => evalDatasets.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    datasetSha256: text('dataset_sha256').notNull(),
    itemCount: integer('item_count').notNull(),
    notes: text('notes'),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_eval_ds_ver_dataset_num').on(t.datasetId, t.versionNumber),
    index('idx_eval_ds_ver_tenant_hash').on(t.tenantId, t.datasetSha256),
    check('eval_ds_ver_number_check', sql`${t.versionNumber} >= 1`),
    check('eval_ds_ver_count_check', sql`${t.itemCount} BETWEEN 1 AND 500`),
    check('eval_ds_ver_sha_len_check', sql`char_length(${t.datasetSha256}) = 64`),
  ]
);

export const evalDatasetItems = pgTable(
  'eval_dataset_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    datasetId: uuid('dataset_id')
      .notNull()
      .references(() => evalDatasets.id, { onDelete: 'restrict' }),
    datasetVersionId: uuid('dataset_version_id')
      .notNull()
      .references(() => evalDatasetVersions.id, { onDelete: 'restrict' }),
    itemIndex: integer('item_index').notNull(),
    inputJson: jsonb('input_json').notNull(),
    expectedOutputJson: jsonb('expected_output_json'),
    expectedCitationDocIds: uuid('expected_citation_doc_ids')
      .array()
      .notNull()
      .default(sql`ARRAY[]::uuid[]`),
    expectedChunkIds: uuid('expected_chunk_ids')
      .array()
      .notNull()
      .default(sql`ARRAY[]::uuid[]`),
    expectedInsufficientEvidence: boolean('expected_insufficient_evidence').notNull().default(false),
    language: text('language').notNull().default('en'),
    category: text('category'),
    tags: text('tags').array().notNull().default(sql`ARRAY[]::text[]`),
    itemSha256: text('item_sha256').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_eval_ds_items_ver_idx').on(t.datasetVersionId, t.itemIndex),
    index('idx_eval_ds_items_tenant_dataset').on(t.tenantId, t.datasetId, t.datasetVersionId),
    check('eval_ds_items_idx_check', sql`${t.itemIndex} >= 0`),
    check('eval_ds_items_lang_check', sql`${t.language} IN ('uz', 'ru', 'en', 'multi')`),
    check('eval_ds_items_sha_len_check', sql`char_length(${t.itemSha256}) = 64`),
  ]
);

export const evalTenantConfigs = pgTable(
  'eval_tenant_configs',
  {
    tenantId: text('tenant_id').primaryKey(),
    defaultBudgetUsdCap: numeric('default_budget_usd_cap', { precision: 12, scale: 6 })
      .notNull()
      .default('1.000000'),
    defaultTokenBudget: integer('default_token_budget').notNull().default(100000),
    maxConcurrency: integer('max_concurrency').notNull().default(2),
    itemTimeoutMs: integer('item_timeout_ms').notNull().default(30000),
    maxItemsPerRun: integer('max_items_per_run').notNull().default(500),
    defaultTopK: integer('default_top_k').notNull().default(5),
    llmJudgeAllowedByTenant: boolean('llm_judge_allowed_by_tenant').notNull().default(false),
    thresholdsJson: jsonb('thresholds_json').notNull().default({}),
    updatedByUserId: text('updated_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('eval_cfg_budget_pos', sql`${t.defaultBudgetUsdCap} > 0`),
    check('eval_cfg_tokens_pos', sql`${t.defaultTokenBudget} >= 1000`),
    check('eval_cfg_conc_check', sql`${t.maxConcurrency} BETWEEN 1 AND 5`),
    check('eval_cfg_timeout_check', sql`${t.itemTimeoutMs} BETWEEN 1000 AND 120000`),
    check('eval_cfg_max_items_check', sql`${t.maxItemsPerRun} BETWEEN 1 AND 500`),
    check('eval_cfg_top_k_check', sql`${t.defaultTopK} BETWEEN 1 AND 20`),
  ]
);

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    datasetId: uuid('dataset_id')
      .notNull()
      .references(() => evalDatasets.id, { onDelete: 'restrict' }),
    datasetVersionId: uuid('dataset_version_id')
      .notNull()
      .references(() => evalDatasetVersions.id, { onDelete: 'restrict' }),
    datasetSha256: text('dataset_sha256').notNull(),
    baselineId: uuid('baseline_id'),
    baselineRunId: uuid('baseline_run_id'),
    targetType: text('target_type').notNull(),
    targetConfigJson: jsonb('target_config_json').notNull().default({}),
    reproducibilityJson: jsonb('reproducibility_json').notNull().default({}),
    judgeEnabled: boolean('judge_enabled').notNull().default(false),
    judgeModel: text('judge_model'),
    judgePromptVersion: text('judge_prompt_version'),
    judgeConfigJson: jsonb('judge_config_json'),
    status: text('status').notNull().default('queued'),
    gateStatus: text('gate_status').notNull().default('pending'),
    budgetUsdCap: numeric('budget_usd_cap', { precision: 12, scale: 6 }).notNull(),
    tokenBudget: integer('token_budget').notNull().default(100000),
    costUsdTotal: numeric('cost_usd_total', { precision: 12, scale: 6 }).notNull().default('0'),
    tokenTotal: integer('token_total').notNull().default(0),
    summaryMetricsJson: jsonb('summary_metrics_json'),
    regressionDetected: boolean('regression_detected').notNull().default(false),
    cancelRequested: boolean('cancel_requested').notNull().default(false),
    errorRedacted: text('error_redacted'),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    createdByUserId: text('created_by_user_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_eval_runs_tenant_created').on(t.tenantId, t.createdAt.desc()),
    index('idx_eval_runs_tenant_dataset').on(t.tenantId, t.datasetId, t.createdAt.desc()),
    index('idx_eval_runs_claimable')
      .on(t.status, t.leaseExpiresAt)
      .where(sql`${t.status} IN ('queued', 'running')`),
    check(
      'eval_runs_target_check',
      sql`${t.targetType} IN ('model', 'prompt', 'rag', 'agent', 'workflow')`
    ),
    check(
      'eval_runs_status_check',
      sql`${t.status} IN ('queued', 'running', 'completed', 'failed', 'cancelled', 'budget_exceeded')`
    ),
    check('eval_runs_gate_check', sql`${t.gateStatus} IN ('pending', 'pass', 'warning', 'fail')`),
    check('eval_runs_budget_pos', sql`${t.budgetUsdCap} > 0 AND ${t.costUsdTotal} >= 0`),
    check('eval_runs_tokens_check', sql`${t.tokenBudget} >= 1 AND ${t.tokenTotal} >= 0`),
    check('eval_runs_sha_len_check', sql`char_length(${t.datasetSha256}) = 64`),
  ]
);

export const evalBaselines = pgTable(
  'eval_baselines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    datasetId: uuid('dataset_id')
      .notNull()
      .references(() => evalDatasets.id, { onDelete: 'restrict' }),
    datasetSha256: text('dataset_sha256').notNull(),
    targetType: text('target_type').notNull(),
    name: text('name').notNull(),
    versionNumber: integer('version_number').notNull(),
    evalRunId: uuid('eval_run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'restrict' }),
    isActive: boolean('is_active').notNull().default(false),
    thresholdsJson: jsonb('thresholds_json').notNull().default({}),
    summaryMetricsJson: jsonb('summary_metrics_json').notNull(),
    notes: text('notes'),
    approvedByUserId: text('approved_by_user_id').notNull(),
    approvedByIsAgent: boolean('approved_by_is_agent').notNull().default(false),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_eval_baselines_ds_target_ver').on(
      t.tenantId,
      t.datasetId,
      t.targetType,
      t.versionNumber
    ),
    uniqueIndex('uq_eval_baselines_one_active')
      .on(t.tenantId, t.datasetId, t.targetType)
      .where(sql`${t.isActive} = TRUE`),
    check(
      'eval_baselines_target_check',
      sql`${t.targetType} IN ('model', 'prompt', 'rag', 'agent', 'workflow')`
    ),
    check('eval_baselines_ver_pos', sql`${t.versionNumber} >= 1`),
    check('eval_baselines_human_only_check', sql`${t.approvedByIsAgent} = FALSE`),
    check('eval_baselines_sha_len_check', sql`char_length(${t.datasetSha256}) = 64`),
  ]
);

export const evalResults = pgTable(
  'eval_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    evalRunId: uuid('eval_run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'restrict' }),
    datasetItemId: uuid('dataset_item_id')
      .notNull()
      .references(() => evalDatasetItems.id, { onDelete: 'restrict' }),
    itemIndex: integer('item_index').notNull(),
    outputRedactedJson: jsonb('output_redacted_json'),
    deterministicMetricsJson: jsonb('deterministic_metrics_json').notNull(),
    judgeMetricsJson: jsonb('judge_metrics_json'),
    citedHandles: text('cited_handles').array().notNull().default(sql`ARRAY[]::text[]`),
    invalidCitationHandles: text('invalid_citation_handles')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    latencyMs: integer('latency_ms'),
    tokensUsed: integer('tokens_used').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    status: text('status').notNull(),
    errorRedacted: text('error_redacted'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_eval_results_run_item').on(t.evalRunId, t.datasetItemId),
    index('idx_eval_results_tenant_run_status').on(t.tenantId, t.evalRunId, t.status, t.itemIndex),
    check(
      'eval_results_status_check',
      sql`${t.status} IN ('passed', 'failed', 'error', 'skipped_budget')`
    ),
    check(
      'eval_results_nonneg_check',
      sql`${t.itemIndex} >= 0 AND ${t.tokensUsed} >= 0 AND ${t.costUsd} >= 0`
    ),
  ]
);

// ============================================================================
// Sub-Phase 6.1 — Visual Workflow Builder & Execution Engine (Migration 0011)
// ============================================================================

export const workflows = pgTable(
  'workflows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('draft'),
    activeVersionId: uuid('active_version_id'),
    latestVersionNumber: integer('latest_version_number').notNull().default(0),
    isEnabled: boolean('is_enabled').notNull().default(false),
    triggersEnabled: boolean('triggers_enabled').notNull().default(false),
    requiresApprovalForWrites: boolean('requires_approval_for_writes').notNull().default(true),
    sourceTemplateVersionId: uuid('source_template_version_id'),
    createdByUserId: text('created_by_user_id').notNull(),
    updatedByUserId: text('updated_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_workflows_tenant_slug').on(t.tenantId, t.slug),
    index('idx_workflows_tenant_status')
      .on(t.tenantId, t.status, t.updatedAt.desc())
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      'workflows_status_check',
      sql`${t.status} IN ('draft', 'validated', 'published', 'enabled', 'disabled', 'archived')`
    ),
    check('workflows_ver_num_check', sql`${t.latestVersionNumber} >= 0`),
  ]
);

export const workflowVersions = pgTable(
  'workflow_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    status: text('status').notNull().default('draft'),
    schemaVersion: integer('schema_version').notNull().default(1),
    definitionJson: jsonb('definition_json').notNull(),
    inputSchemaJson: jsonb('input_schema_json'),
    definitionSha256: text('definition_sha256').notNull(),
    triggerConfigJson: jsonb('trigger_config_json').notNull().default({ type: 'manual' }),
    validationJson: jsonb('validation_json'),
    createdByUserId: text('created_by_user_id').notNull(),
    publishedByUserId: text('published_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_workflow_versions_wf_num').on(t.workflowId, t.versionNumber),
    index('idx_workflow_versions_tenant_hash').on(t.tenantId, t.definitionSha256),
    check('wf_versions_number_check', sql`${t.versionNumber} >= 1`),
    check(
      'wf_versions_status_check',
      sql`${t.status} IN ('draft', 'validated', 'published', 'deprecated')`
    ),
    check('wf_versions_sha_len_check', sql`char_length(${t.definitionSha256}) = 64`),
  ]
);

export const workflowRuns = pgTable(
  'workflow_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'restrict' }),
    workflowVersionId: uuid('workflow_version_id')
      .notNull()
      .references(() => workflowVersions.id, { onDelete: 'restrict' }),
    workflowVersionNumber: integer('workflow_version_number').notNull(),
    definitionSha256: text('definition_sha256').notNull(),
    triggerType: text('trigger_type').notNull(),
    triggerEventId: text('trigger_event_id'),
    idempotencyKey: text('idempotency_key').notNull(),
    status: text('status').notNull().default('queued'),
    currentNodeId: text('current_node_id'),
    initiatedByUserId: text('initiated_by_user_id').notNull(),
    initiatedByRole: text('initiated_by_role').notNull(),
    inputJson: jsonb('input_json').notNull().default({}),
    outputJson: jsonb('output_json'),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    maxDurationMs: integer('max_duration_ms').notNull().default(300000),
    budgetUsdCap: numeric('budget_usd_cap', { precision: 12, scale: 6 }),
    costUsdTotal: numeric('cost_usd_total', { precision: 12, scale: 6 }).notNull().default('0'),
    pendingApprovalRequestId: uuid('pending_approval_request_id').references(
      () => approvalRequests.id,
      { onDelete: 'restrict' }
    ),
    cancelRequested: boolean('cancel_requested').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_workflow_runs_tenant_idem').on(t.tenantId, t.idempotencyKey),
    index('idx_workflow_runs_tenant_wf_created').on(t.tenantId, t.workflowId, t.createdAt.desc()),
    index('idx_workflow_runs_claimable')
      .on(t.status, t.leaseExpiresAt)
      .where(sql`${t.status} IN ('queued', 'running')`),
    index('idx_workflow_runs_pending_approval')
      .on(t.pendingApprovalRequestId)
      .where(sql`${t.pendingApprovalRequestId} IS NOT NULL`),
    check(
      'wf_runs_trigger_check',
      sql`${t.triggerType} IN ('manual', 'schedule', 'event', 'webhook')`
    ),
    check(
      'wf_runs_status_check',
      sql`${t.status} IN ('queued', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'timeout')`
    ),
    check(
      'wf_runs_budget_check',
      sql`(${t.budgetUsdCap} IS NULL OR ${t.budgetUsdCap} > 0) AND ${t.costUsdTotal} >= 0`
    ),
    check('wf_runs_duration_check', sql`${t.maxDurationMs} BETWEEN 1000 AND 300000`),
    check('wf_runs_sha_len_check', sql`char_length(${t.definitionSha256}) = 64`),
  ]
);

export const workflowNodeRuns = pgTable(
  'workflow_node_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    workflowRunId: uuid('workflow_run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'restrict' }),
    nodeId: text('node_id').notNull(),
    nodeType: text('node_type').notNull(),
    attempt: integer('attempt').notNull().default(1),
    status: text('status').notNull(),
    inputRedactedJson: jsonb('input_redacted_json'),
    outputRedactedJson: jsonb('output_redacted_json'),
    linkedAgentRunId: uuid('linked_agent_run_id').references(() => agentRuns.id, {
      onDelete: 'restrict',
    }),
    linkedMcpExecutionId: uuid('linked_mcp_execution_id').references(() => mcpExecutions.id, {
      onDelete: 'restrict',
    }),
    linkedApprovalRequestId: uuid('linked_approval_request_id').references(
      () => approvalRequests.id,
      { onDelete: 'restrict' }
    ),
    errorCode: text('error_code'),
    errorMessageRedacted: text('error_message_redacted'),
    latencyMs: integer('latency_ms'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_workflow_node_runs_attempt').on(t.workflowRunId, t.nodeId, t.attempt),
    index('idx_workflow_node_runs_tenant_run').on(t.tenantId, t.workflowRunId, t.createdAt),
    check('wf_node_runs_attempt_check', sql`${t.attempt} >= 1`),
    check(
      'wf_node_runs_status_check',
      sql`${t.status} IN ('pending', 'running', 'awaiting_approval', 'completed', 'failed', 'skipped', 'cancelled', 'timeout')`
    ),
    check('wf_node_runs_cost_check', sql`${t.costUsd} >= 0`),
  ]
);

export const workflowCheckpoints = pgTable(
  'workflow_checkpoints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    workflowRunId: uuid('workflow_run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'restrict' }),
    sequenceNumber: integer('sequence_number').notNull(),
    completedNodeIds: text('completed_node_ids').array().notNull().default(sql`ARRAY[]::text[]`),
    skippedNodeIds: text('skipped_node_ids').array().notNull().default(sql`ARRAY[]::text[]`),
    pendingNodeId: text('pending_node_id'),
    nodeOutputsRedactedJson: jsonb('node_outputs_redacted_json').notNull().default({}),
    checkpointSha256: text('checkpoint_sha256').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_workflow_checkpoints_run_seq').on(t.workflowRunId, t.sequenceNumber),
    index('idx_workflow_checkpoints_tenant_run').on(
      t.tenantId,
      t.workflowRunId,
      t.sequenceNumber.desc()
    ),
    check('wf_checkpoints_seq_check', sql`${t.sequenceNumber} >= 1`),
    check('wf_checkpoints_sha_len_check', sql`char_length(${t.checkpointSha256}) = 64`),
  ]
);

export const workflowRunEvents = pgTable(
  'workflow_run_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    workflowRunId: uuid('workflow_run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'restrict' }),
    nodeRunId: uuid('node_run_id').references(() => workflowNodeRuns.id, { onDelete: 'restrict' }),
    eventType: text('event_type').notNull(),
    payloadRedactedJson: jsonb('payload_redacted_json').notNull().default({}),
    actorType: text('actor_type').notNull(),
    actorId: text('actor_id'),
    requestId: text('request_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_workflow_run_events_tenant_run').on(t.tenantId, t.workflowRunId, t.createdAt),
    check('wf_run_events_actor_check', sql`${t.actorType} IN ('system', 'human', 'workflow')`),
  ]
);

// ============================================================================
// Sub-Phase 6.6 — Automation Marketplace (Migration 0012)
// ============================================================================

export const marketplaceTemplates = pgTable(
  'marketplace_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id'),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    summary: text('summary').notNull(),
    description: text('description'),
    category: text('category').notNull().default('general'),
    source: text('source').notNull(),
    status: text('status').notNull().default('draft'),
    sourceVerified: boolean('source_verified').notNull().default(false),
    isEnabled: boolean('is_enabled').notNull().default(false),
    activeVersionId: uuid('active_version_id'),
    tags: text('tags').array().notNull().default(sql`ARRAY[]::text[]`),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_marketplace_templates_scope_slug').on(
      sql`COALESCE(${t.tenantId}, '__platform__')`,
      t.slug
    ),
    index('idx_marketplace_templates_catalog')
      .on(t.source, t.category, t.status, t.updatedAt.desc())
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      'marketplace_tpl_category_check',
      sql`${t.category} IN ('operations', 'customer_support', 'knowledge_rag', 'sales_crm', 'finance', 'governance', 'general')`
    ),
    check(
      'marketplace_tpl_source_check',
      sql`${t.source} IN ('internal', 'platform_curated', 'imported')`
    ),
    check(
      'marketplace_tpl_status_check',
      sql`${t.status} IN ('draft', 'published', 'disabled', 'archived')`
    ),
  ]
);

export const marketplaceTemplateVersions = pgTable(
  'marketplace_template_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => marketplaceTemplates.id, { onDelete: 'restrict' }),
    tenantId: text('tenant_id'),
    versionSemver: text('version_semver').notNull(),
    manifestJson: jsonb('manifest_json').notNull(),
    requiredMcpTools: text('required_mcp_tools').array().notNull().default(sql`ARRAY[]::text[]`),
    requiredRoles: text('required_roles').array().notNull().default(sql`ARRAY[]::text[]`),
    embeddingDimensionsRequired: integer('embedding_dimensions_required'),
    packageSha256: text('package_sha256').notNull(),
    securityScanStatus: text('security_scan_status').notNull().default('pending'),
    securityFindingsJson: jsonb('security_findings_json').notNull().default([]),
    publishedByUserId: text('published_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_marketplace_tpl_ver_semver').on(t.templateId, t.versionSemver),
    index('idx_marketplace_tpl_ver_sha').on(t.packageSha256),
    check(
      'marketplace_tpl_ver_emb_check',
      sql`${t.embeddingDimensionsRequired} IS NULL OR ${t.embeddingDimensionsRequired} = 1536`
    ),
    check('marketplace_tpl_ver_sha_len_check', sql`char_length(${t.packageSha256}) = 64`),
    check(
      'marketplace_tpl_ver_scan_check',
      sql`${t.securityScanStatus} IN ('pending', 'passed', 'rejected')`
    ),
  ]
);

export const marketplaceInstallations = pgTable(
  'marketplace_installations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => marketplaceTemplates.id, { onDelete: 'restrict' }),
    templateVersionId: uuid('template_version_id')
      .notNull()
      .references(() => marketplaceTemplateVersions.id, { onDelete: 'restrict' }),
    installedWorkflowId: uuid('installed_workflow_id').references(() => workflows.id, {
      onDelete: 'restrict',
    }),
    parameterBindingsJson: jsonb('parameter_bindings_json').notNull().default({}),
    status: text('status').notNull().default('draft_disabled'),
    idempotencyKey: text('idempotency_key'),
    installedByUserId: text('installed_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_marketplace_installations_tenant_idem')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_marketplace_installations_tenant_created').on(t.tenantId, t.createdAt.desc()),
    check(
      'marketplace_inst_status_check',
      sql`${t.status} IN ('draft_disabled', 'active', 'disabled', 'uninstalled')`
    ),
  ]
);

export const marketplacePackageEvents = pgTable(
  'marketplace_package_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: text('tenant_id').notNull(),
    eventType: text('event_type').notNull(),
    templateId: uuid('template_id').references(() => marketplaceTemplates.id, {
      onDelete: 'restrict',
    }),
    templateVersionId: uuid('template_version_id').references(
      () => marketplaceTemplateVersions.id,
      { onDelete: 'restrict' }
    ),
    workflowId: uuid('workflow_id').references(() => workflows.id, { onDelete: 'restrict' }),
    packageSha256: text('package_sha256'),
    outcome: text('outcome').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorRole: text('actor_role').notNull(),
    requestId: text('request_id'),
    summaryRedactedJson: jsonb('summary_redacted_json').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_marketplace_pkg_events_tenant_created').on(t.tenantId, t.createdAt.desc()),
    check(
      'marketplace_evt_type_check',
      sql`${t.eventType} IN ('export', 'preview', 'validate', 'import', 'install', 'publish', 'disable', 'archive')`
    ),
    check(
      'marketplace_evt_outcome_check',
      sql`${t.outcome} IN ('allowed', 'denied', 'error')`
    ),
    check(
      'marketplace_evt_sha_len_check',
      sql`${t.packageSha256} IS NULL OR char_length(${t.packageSha256}) = 64`
    ),
  ]
);
