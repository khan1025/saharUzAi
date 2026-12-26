import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import { db } from '../../services/database';
import {
  canRolePerformModuleAction,
  resolveServerBranchContext,
  toCanonicalRbacRole,
  type ServerBranchContext,
} from '../branchContextMiddleware';
import { connectorRegistry } from './ConnectorRegistry';
import { credentialVault } from './CredentialVault';
import { paymentOrchestrator } from './PaymentOrchestrator';
import { fiscalOrchestrator } from './FiscalOrchestrator';
import { receiptOrchestrator } from './ReceiptOrchestrator';
import { webhookManager } from './WebhookManager';
import { reconciliationEngine } from './ReconciliationEngine';
import { integrationHealthMonitor } from './IntegrationHealthMonitor';
import {
  rollbackIntegrationCenterMigration,
  runIntegrationCenterMigration,
} from './IntegrationMigrationService';
import type {
  IntegrationConfigurationRecord,
  IntegrationEnvironment,
  IntegrationLevel,
  ReceiptDocumentType,
} from '../../types';

export interface IntegrationRouterDeps {
  requireAdminEngineAccess: any;
  requireCashierOrAdminAuth: any;
  requireEnterpriseStaffOrPosAuth: any;
  requireSuperAdminAuth: any;
  saveDbToDiskAtomic: () => boolean;
}

function getRawUser(req: Request): any {
  return (req as any).staffUser || (req as any).adminUser || null;
}

function getActor(req: Request): { id: string; name: string; role: string } {
  const user = getRawUser(req);
  const canonicalRole = toCanonicalRbacRole(user?.role);
  return {
    id: String(user?.id || 'system'),
    name: String(user?.name || user?.username || 'Admin'),
    role: canonicalRole,
  };
}

function resolveBranchCtx(req: Request, explicitRawBranch?: string): ServerBranchContext {
  return resolveServerBranchContext(
    req,
    getRawUser(req),
    explicitRawBranch !== undefined ? { explicitRawBranch } : undefined
  );
}

function resolveEffectiveBranchFilter(
  ctx: ServerBranchContext,
  requestedBranchId?: string | null
): { allowed: boolean; statusCode: number; branchId: string; error?: string } {
  if (!ctx.allowed) {
    return {
      allowed: false,
      statusCode: ctx.statusCode || 403,
      branchId: '',
      error: ctx.error || 'Filial ruxsati rad etildi.',
    };
  }
  const raw = String(requestedBranchId || '').trim();
  if (ctx.isSuperAdmin) {
    if (!raw || raw === 'ALL' || raw === 'GLOBAL') {
      return { allowed: true, statusCode: 200, branchId: ctx.effectiveBranchId || 'ALL' };
    }
    return { allowed: true, statusCode: 200, branchId: db.resolveBranchRef(raw)?.id || raw };
  }
  const target =
    raw && raw !== 'ALL' && raw !== 'GLOBAL'
      ? db.resolveBranchRef(raw)?.id || raw
      : ctx.effectiveBranchId;
  if (!target) {
    return { allowed: false, statusCode: 403, branchId: '', error: 'Filial aniqlanmadi.' };
  }
  if (!ctx.allowedBranchIds.includes(target)) {
    return {
      allowed: false,
      statusCode: 403,
      branchId: target,
      error: `Sizda ${target} filialiga kirish huquqi yo‘q.`,
    };
  }
  return { allowed: true, statusCode: 200, branchId: target };
}

export function mountIntegrationCenterRoutes(app: Express, deps: IntegrationRouterDeps): void {
  const BASE = '/api/integration-center';

  // ---------------------------------------------------------------------------
  // 1. CATALOG: Providers, Marketplace, Connectors, Versions, Structural Templates
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/catalog`, deps.requireAdminEngineAccess, (_req: Request, res: Response) => {
    const providers =
      db.getIntegrationProviders().length > 0
        ? db.getIntegrationProviders()
        : connectorRegistry.getBuiltinProviders();
    const connectors =
      db.getIntegrationConnectors().length > 0
        ? db.getIntegrationConnectors()
        : connectorRegistry.getBuiltinConnectorRecords();
    const versions =
      db.getIntegrationConnectorVersions().length > 0
        ? db.getIntegrationConnectorVersions()
        : connectorRegistry.getBuiltinConnectorVersions();
    const templates =
      db.getIntegrationTemplates().length > 0
        ? db.getIntegrationTemplates()
        : connectorRegistry.getBuiltinTemplates();

    res.json({
      success: true,
      providers,
      connectors,
      versions,
      templates,
      vault_security: credentialVault.getVaultSecurityStatus(),
    });
  });

  app.post(`${BASE}/connectors/register`, deps.requireSuperAdminAuth, (req: Request, res: Response) => {
    const result = connectorRegistry.registerExternalConnector({
      manifest: req.body?.manifest,
      executableCode: req.body?.executableCode,
      scriptUrl: req.body?.scriptUrl,
    });
    res.status(result.statusCode).json(result);
  });

  // ---------------------------------------------------------------------------
  // 2. OVERVIEW DASHBOARD (9 KPIs + Health + Recent Activity)
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/overview`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, code: 'BRANCH_ACCESS_DENIED', error: branchRes.error });
      return;
    }

    const branchId = branchRes.branchId;
    const configs = db.getIntegrationConfigurations(branchId);
    const transactions = db.getUniversalPaymentTransactions(branchId);
    const fiscalTxs = db.getFiscalTransactions(branchId);
    const health = integrationHealthMonitor.getHealthDashboard(branchId);
    const webhooks = db.getIntegrationWebhooks(branchId);
    const webhookQueue = db.getWebhookEventsQueue(branchId);
    const todayPrefix = new Date().toISOString().slice(0, 10);

    const todayTxs = transactions.filter((t) => t.created_at.startsWith(todayPrefix));
    const paidTxs = transactions.filter((t) => t.status === 'PAID');
    const failedPayments = transactions.filter((t) => t.status === 'DECLINED' || t.status === 'TIMEOUT_UNKNOWN');
    const pendingFiscal = fiscalTxs.filter(
      (f) => f.status === 'FISCAL_PENDING' || f.status === 'FISCAL_RETRY_REQUIRED' || f.status === 'FISCAL_FAILED'
    );
    const reconDiffs = transactions.filter(
      (t) =>
        t.reconciliation_status !== 'MATCHED' &&
        t.reconciliation_status !== 'PENDING'
    );

    const byProvider: Record<string, { count: number; volume: number }> = {};
    for (const tx of paidTxs) {
      if (!byProvider[tx.provider_id]) byProvider[tx.provider_id] = { count: 0, volume: 0 };
      byProvider[tx.provider_id].count++;
      byProvider[tx.provider_id].volume += tx.amount;
    }

    res.json({
      success: true,
      branch_id: branchId,
      kpis: {
        total_payment_volume: paidTxs.reduce((acc, t) => acc + t.amount, 0),
        today_transactions: todayTxs.length,
        terminal_transactions: transactions.filter((t) => Boolean(t.terminal_id)).length,
        online_transactions: transactions.filter((t) => !t.terminal_id).length,
        fiscalized_receipts: fiscalTxs.filter((f) => f.status === 'FISCAL_COMPLETED').length,
        failed_payments: failedPayments.length,
        pending_fiscal_receipts: pendingFiscal.length,
        reconciliation_differences: reconDiffs.length,
        active_integrations: configs.filter((c) => c.enabled).length,
      },
      volume_by_provider: byProvider,
      health,
      webhook_stats: {
        total_endpoints: webhooks.length,
        queued_retries: webhookQueue.filter((e) => e.status === 'RETRY_QUEUED').length,
        dead_letter: webhookQueue.filter((e) => e.status === 'DEAD_LETTER').length,
        rejected: webhookQueue.filter((e) => e.status === 'REJECTED').length,
      },
      recent_audit_logs: db.getIntegrationAuditLogs(branchId, 15),
    });
  });

  // ---------------------------------------------------------------------------
  // 3. CONFIGURATIONS CRUD, TEST CONNECTION & SANDBOX TESTS
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/configurations`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    const category = req.query.category ? String(req.query.category) : '';
    let configs = db.getIntegrationConfigurations(branchRes.branchId);
    if (category) configs = configs.filter((c) => c.provider_category === category);
    const maskedCreds = credentialVault.listMaskedCredentials(branchRes.branchId);
    res.json({ success: true, configurations: configs, credentials: maskedCreds });
  });

  app.post(`${BASE}/configurations`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, code: 'RBAC_WRITE_DENIED', error: perm.error || 'Integratsiya tahrirlash ruxsati yo‘q.' });
      return;
    }
    const body = req.body || {};
    const branchRes = resolveEffectiveBranchFilter(ctx, body.branch_id);
    if (!branchRes.allowed || branchRes.branchId === 'ALL') {
      res.status(branchRes.allowed ? 400 : branchRes.statusCode).json({
        success: false,
        code: 'INVALID_BRANCH_SCOPE',
        error: branchRes.error || 'Integratsiya aniq filialga bog‘lanishi shart.',
      });
      return;
    }

    const connectorId = String(body.connector_id || '');
    const adapter = connectorRegistry.getAdapter(connectorId);
    if (!adapter) {
      res.status(400).json({ success: false, code: 'UNKNOWN_CONNECTOR', error: `Noma'lum connector: ${connectorId}` });
      return;
    }

    const settings = db.getIntegrationSettings();
    if (settings.block_untrusted_connectors && !adapter.manifest.trusted) {
      res.status(403).json({ success: false, code: 'UNTRUSTED_CONNECTOR', error: 'Ishonchsiz connector bloklandi.' });
      return;
    }

    const existing = body.id ? db.getIntegrationConfigurationById(String(body.id)) : undefined;
    if (existing && existing.branch_id !== branchRes.branchId && !ctx.isSuperAdmin) {
      res.status(403).json({ success: false, error: 'Boshqa filial konfiguratsiyasini o‘zgartirish taqiqlanadi.' });
      return;
    }

    const now = new Date().toISOString();
    const configId = existing?.id || `icfg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const env: IntegrationEnvironment = body.environment === 'PRODUCTION' ? 'PRODUCTION' : 'SANDBOX';
    const level: IntegrationLevel =
      body.level || (body.register_id ? 'POS_REGISTER_INTEGRATION' : 'BRANCH_INTEGRATION');

    const cfg: IntegrationConfigurationRecord = {
      id: configId,
      branch_id: branchRes.branchId,
      register_id: body.register_id || existing?.register_id || null,
      device_id: body.device_id || existing?.device_id || null,
      level,
      connector_id: adapter.manifest.connector_id,
      provider_id: adapter.manifest.provider_id,
      provider_category: adapter.manifest.provider_category,
      display_name: String(body.display_name || adapter.manifest.provider_name),
      environment: env,
      currency: String(body.currency || 'UZS'),
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
      enabled_payment_methods: Array.isArray(body.enabled_payment_methods)
        ? body.enabled_payment_methods
        : adapter.manifest.supported_payment_methods,
      callback_url: body.callback_url || `/api/integration-center/webhooks/${adapter.manifest.provider_id}/${branchRes.branchId}`,
      webhook_url: body.webhook_url || `/api/integration-center/webhooks/${adapter.manifest.provider_id}/${branchRes.branchId}`,
      api_url: body.api_url || String(body.config_values?.api_url || ''),
      config_values: typeof body.config_values === 'object' && body.config_values ? body.config_values : {},
      credential_id: existing?.credential_id || null,
      health_status:
        adapter.manifest.maturity === 'ADAPTER_INTERFACE_ONLY' && env === 'PRODUCTION'
          ? 'SDK_REQUIRED'
          : existing?.health_status || 'UNVERIFIED',
      last_health_check_at: existing?.last_health_check_at || null,
      last_successful_connection_at: existing?.last_successful_connection_at || null,
      last_error: existing?.last_error || null,
      response_time_ms: existing?.response_time_ms || null,
      created_by: existing?.created_by || actor.name,
      updated_by: actor.name,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    // Save credentials inside AES-256-GCM vault if supplied
    if (body.credentials && typeof body.credentials === 'object' && Object.keys(body.credentials).length > 0) {
      const credRes = credentialVault.saveCredentials({
        credentialId: cfg.credential_id || undefined,
        branchId: cfg.branch_id,
        configurationId: cfg.id,
        connectorId: cfg.connector_id,
        providerId: cfg.provider_id,
        environment: cfg.environment,
        values: body.credentials,
        expiresAt: body.credential_expires_at || null,
        actor,
      });
      if (!credRes.success) {
        res.status(400).json({ success: false, code: credRes.code, error: credRes.error });
        return;
      }
      cfg.credential_id = credRes.credential?.id || null;
    }

    db.upsertIntegrationConfiguration(cfg);

    db.upsertBranchIntegration({
      id: `bi_${cfg.branch_id}_${cfg.id}`,
      branch_id: cfg.branch_id,
      configuration_id: cfg.id,
      connector_id: cfg.connector_id,
      provider_id: cfg.provider_id,
      provider_category: cfg.provider_category,
      is_default_for_category: Boolean(body.is_default),
      enabled: cfg.enabled,
      assigned_by: actor.name,
      created_at: now,
      updated_at: now,
    });

    if (cfg.register_id) {
      db.upsertRegisterIntegration({
        id: `ri_${cfg.branch_id}_${cfg.register_id}_${cfg.id}`,
        branch_id: cfg.branch_id,
        register_id: cfg.register_id,
        configuration_id: cfg.id,
        connector_id: cfg.connector_id,
        provider_id: cfg.provider_id,
        provider_category: cfg.provider_category,
        payment_methods: cfg.enabled_payment_methods,
        receipt_types: Array.isArray(body.receipt_types) ? body.receipt_types : undefined,
        is_default: Boolean(body.is_default),
        enabled: cfg.enabled,
        assigned_by: actor.name,
        created_at: now,
        updated_at: now,
      });
    }

    webhookManager.ensureWebhookForConfiguration(cfg);

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: cfg.branch_id,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: actor.role,
      action: existing ? 'CONFIG_UPDATED' : 'CONFIG_CREATED',
      entity_type: 'integration_configuration',
      entity_id: cfg.id,
      summary: `${cfg.display_name} (${cfg.environment}) ${existing ? 'yangilandi' : 'yaratildi'}.`,
      created_at: now,
    });

    deps.saveDbToDiskAtomic();
    res.json({ success: true, configuration: cfg });
  });

  app.delete(`${BASE}/configurations/:id`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'O‘chirish huquqi yo‘q.' });
      return;
    }
    const existing = db.getIntegrationConfigurationById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Konfiguratsiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(existing.branch_id)) {
      res.status(403).json({ success: false, error: 'Boshqa filial konfiguratsiyasini o‘chirish taqiqlanadi.' });
      return;
    }
    db.deleteIntegrationConfiguration(existing.id);
    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: existing.branch_id,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: actor.role,
      action: 'CONFIG_DELETED',
      entity_type: 'integration_configuration',
      entity_id: existing.id,
      summary: `${existing.display_name} konfiguratsiyasi o‘chirildi.`,
      created_at: new Date().toISOString(),
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true });
  });

  app.post(`${BASE}/configurations/:id/test-connection`, deps.requireAdminEngineAccess, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const existing = db.getIntegrationConfigurationById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Konfiguratsiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(existing.branch_id)) {
      res.status(403).json({ success: false, error: 'Boshqa filial konfiguratsiyasini test qilish taqiqlanadi.' });
      return;
    }
    const actor = getActor(req);
    const check = await integrationHealthMonitor.checkConfigurationHealth({
      configurationId: existing.id,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.json({
      success: check.success,
      status: check.status,
      latency_ms: check.latencyMs,
      message: check.message,
      configuration: check.configuration,
    });
  });

  app.post(`${BASE}/configurations/:id/sandbox-payment-test`, deps.requireAdminEngineAccess, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const existing = db.getIntegrationConfigurationById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Konfiguratsiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(existing.branch_id)) {
      res.status(403).json({ success: false, error: 'Boshqa filial integratsiyasi taqiqlanadi.' });
      return;
    }
    if (existing.environment !== 'SANDBOX') {
      res.status(400).json({ success: false, error: 'Sandbox test faqat SANDBOX muhitidagi konfiguratsiyalarda ruxsat etiladi.' });
      return;
    }
    const actor = getActor(req);
    const amount = Number(req.body?.amount || 10000);
    const idem = `sbx_pay_${existing.id}_${Date.now()}`;

    if (existing.provider_category === 'BANK_TERMINAL') {
      const result = await paymentOrchestrator.initiatePosTerminalPayment({
        branchId: existing.branch_id,
        registerId: existing.register_id || 'KASSA-01',
        paymentMethod: existing.enabled_payment_methods[0] || 'UZCARD',
        amount,
        idempotencyKey: idem,
        configurationId: existing.id,
        actor,
        simulateOutcome: req.body?.simulateOutcome,
      });
      deps.saveDbToDiskAtomic();
      res.status(result.statusCode).json(result);
      return;
    }

    const result = await paymentOrchestrator.initiateOnlinePayment({
      branchId: existing.branch_id,
      configurationId: existing.id,
      amount,
      paymentMethod: existing.enabled_payment_methods[0] || existing.provider_id.toUpperCase(),
      idempotencyKey: idem,
      actor,
      simulateOutcome: req.body?.simulateOutcome === 'DECLINED' ? 'DECLINED' : 'NORMAL',
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  app.post(`${BASE}/configurations/:id/sandbox-fiscal-test`, deps.requireAdminEngineAccess, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const existing = db.getIntegrationConfigurationById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Fiskal konfiguratsiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(existing.branch_id)) {
      res.status(403).json({ success: false, error: 'Ruxsat rad etildi.' });
      return;
    }
    if (existing.environment !== 'SANDBOX') {
      res.status(400).json({ success: false, error: 'Sandbox fiskal test faqat SANDBOX rejimida ishlaydi.' });
      return;
    }
    const actor = getActor(req);
    const result = await fiscalOrchestrator.issueFiscalReceipt({
      branchId: existing.branch_id,
      registerId: existing.register_id || 'KASSA-01',
      configurationId: existing.id,
      totalAmount: Number(req.body?.amount || 15000),
      cashAmount: 0,
      cardAmount: Number(req.body?.amount || 15000),
      items: [
        {
          name: 'Sandbox Test Mahsulot (Tort)',
          quantity: 1,
          unit_price: Number(req.body?.amount || 15000),
          discount: 0,
          vat_rate_pct: 12,
          vat_amount: Number((((Number(req.body?.amount || 15000)) * 12) / 112).toFixed(2)),
          total: Number(req.body?.amount || 15000),
        },
      ],
      actor,
      simulateOutcome: req.body?.simulateOutcome === 'FISCAL_FAILED' ? 'FISCAL_FAILED' : 'NORMAL',
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  // ---------------------------------------------------------------------------
  // 4. TEMPLATES (APPLY STRUCTURAL TEMPLATE WITHOUT SECRETS)
  // ---------------------------------------------------------------------------
  app.post(`${BASE}/templates/:templateId/apply`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'Ruxsat yo‘q.' });
      return;
    }
    const branchRes = resolveEffectiveBranchFilter(ctx, req.body?.branch_id);
    if (!branchRes.allowed || branchRes.branchId === 'ALL') {
      res.status(branchRes.allowed ? 400 : branchRes.statusCode).json({ success: false, error: branchRes.error || 'Filial tanlanishi shart.' });
      return;
    }
    const templates =
      db.getIntegrationTemplates().length > 0
        ? db.getIntegrationTemplates()
        : connectorRegistry.getBuiltinTemplates();
    const tpl = templates.find((t) => t.id === req.params.templateId || t.code === req.params.templateId);
    if (!tpl) {
      res.status(404).json({ success: false, error: 'Shablon topilmadi.' });
      return;
    }

    const now = new Date().toISOString();
    const registerId = req.body?.register_id ? String(req.body.register_id) : null;
    const cfg: IntegrationConfigurationRecord = {
      id: `icfg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: branchRes.branchId,
      register_id: registerId,
      level: registerId ? 'POS_REGISTER_INTEGRATION' : 'BRANCH_INTEGRATION',
      connector_id: tpl.connector_id,
      provider_id: tpl.provider_id,
      provider_category: tpl.provider_category,
      display_name: `${tpl.name} (${branchRes.branchId})`,
      environment: tpl.default_environment,
      currency: tpl.default_currency,
      enabled: false,
      enabled_payment_methods: [...tpl.default_payment_methods],
      config_values: { ...tpl.default_config_values },
      credential_id: null,
      health_status: 'CONFIGURATION_REQUIRED',
      created_by: actor.name,
      updated_by: actor.name,
      created_at: now,
      updated_at: now,
    };

    db.upsertIntegrationConfiguration(cfg);
    db.upsertBranchIntegration({
      id: `bi_${cfg.branch_id}_${cfg.id}`,
      branch_id: cfg.branch_id,
      configuration_id: cfg.id,
      connector_id: cfg.connector_id,
      provider_id: cfg.provider_id,
      provider_category: cfg.provider_category,
      is_default_for_category: false,
      enabled: false,
      assigned_by: actor.name,
      created_at: now,
      updated_at: now,
    });
    deps.saveDbToDiskAtomic();
    res.json({
      success: true,
      configuration: cfg,
      message: 'Shablon strukturasi nusxalandi (xavfsizlik uchun maxfiy kalitlar kiritilishi shart).',
    });
  });

  // ---------------------------------------------------------------------------
  // 5. CREDENTIALS MANAGER (MASKED VIEW, ROTATE, SUPER ADMIN REVEAL)
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/credentials`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({
      success: true,
      credentials: credentialVault.listMaskedCredentials(branchRes.branchId),
      vault_security: credentialVault.getVaultSecurityStatus(),
    });
  });

  app.post(`${BASE}/credentials`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'Ruxsat yo‘q.' });
      return;
    }
    const cfgId = String(req.body?.configuration_id || '');
    const cfg = db.getIntegrationConfigurationById(cfgId);
    if (!cfg) {
      res.status(404).json({ success: false, error: 'Konfiguratsiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(cfg.branch_id)) {
      res.status(403).json({ success: false, error: 'Boshqa filial kalitlarini tahrirlash taqiqlanadi.' });
      return;
    }
    const saved = credentialVault.saveCredentials({
      branchId: cfg.branch_id,
      configurationId: cfg.id,
      connectorId: cfg.connector_id,
      providerId: cfg.provider_id,
      environment: cfg.environment,
      values: req.body?.values || {},
      expiresAt: req.body?.expires_at || null,
      actor,
    });
    if (!saved.success) {
      res.status(400).json(saved);
      return;
    }
    db.upsertIntegrationConfiguration({
      ...cfg,
      credential_id: saved.credential!.id,
      updated_at: new Date().toISOString(),
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true, credential: saved.credential });
  });

  app.post(`${BASE}/credentials/:id/rotate`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'Ruxsat yo‘q.' });
      return;
    }
    const existing = db.getIntegrationCredentialById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Credential topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(existing.branch_id)) {
      res.status(403).json({ success: false, error: 'Ruxsat rad etildi.' });
      return;
    }
    const rotated = credentialVault.rotateCredentials({
      credentialId: existing.id,
      newValues: req.body?.values || {},
      actor,
    });
    if (!rotated.success) {
      res.status(400).json(rotated);
      return;
    }
    deps.saveDbToDiskAtomic();
    res.json({ success: true, credential: rotated.credential });
  });

  app.post(`${BASE}/credentials/:id/reveal`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const revealed = credentialVault.revealCredentials({
      credentialId: req.params.id,
      actor,
      reason: req.body?.reason,
    });
    deps.saveDbToDiskAtomic();
    res.status(revealed.statusCode).json(revealed);
  });

  // ---------------------------------------------------------------------------
  // 6. BRANCH & REGISTER ASSIGNMENTS
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/assignments`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({
      success: true,
      branch_integrations: db.getBranchIntegrations(branchRes.branchId),
      register_integrations: db.getRegisterIntegrations(branchRes.branchId),
    });
  });

  app.post(`${BASE}/assignments/register`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'Ruxsat yo‘q.' });
      return;
    }
    const cfg = db.getIntegrationConfigurationById(String(req.body?.configuration_id || ''));
    if (!cfg) {
      res.status(404).json({ success: false, error: 'Konfiguratsiya topilmadi.' });
      return;
    }
    const targetBranch = String(req.body?.branch_id || cfg.branch_id);
    if (targetBranch !== cfg.branch_id) {
      res.status(403).json({
        success: false,
        code: 'CROSS_BRANCH_ASSIGNMENT_FORBIDDEN',
        error: 'Bir filialning terminal/integratsiyasini boshqa filial kassasiga biriktirish taqiqlanadi.',
      });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(targetBranch)) {
      res.status(403).json({ success: false, error: 'Filialga ruxsat yo‘q.' });
      return;
    }
    const registerId = String(req.body?.register_id || '').trim();
    if (!registerId) {
      res.status(400).json({ success: false, error: 'Kassa (register_id) tanlanishi shart.' });
      return;
    }
    const now = new Date().toISOString();
    const rec = db.upsertRegisterIntegration({
      id: `ri_${targetBranch}_${registerId}_${cfg.id}`,
      branch_id: targetBranch,
      register_id: registerId,
      configuration_id: cfg.id,
      connector_id: cfg.connector_id,
      provider_id: cfg.provider_id,
      provider_category: cfg.provider_category,
      payment_methods: Array.isArray(req.body?.payment_methods)
        ? req.body.payment_methods
        : cfg.enabled_payment_methods,
      receipt_types: Array.isArray(req.body?.receipt_types) ? req.body.receipt_types : undefined,
      is_default: Boolean(req.body?.is_default),
      enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true,
      assigned_by: actor.name,
      created_at: now,
      updated_at: now,
    });
    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: targetBranch,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: actor.role,
      action: 'REGISTER_ASSIGNED',
      entity_type: 'register_integration',
      entity_id: rec.id,
      summary: `${cfg.display_name} -> ${registerId} kassasiga biriktirildi.`,
      created_at: now,
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true, assignment: rec });
  });

  // ---------------------------------------------------------------------------
  // 7. POS ACTIVE METHODS & AUTOMATIC BANK TERMINAL PAYMENT
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/pos/active-methods`, deps.requireEnterpriseStaffOrPosAuth, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const branchId = String(req.query.branchId || ctx.effectiveBranchId || '').trim();
    const registerId = String(req.query.registerId || 'KASSA-01').trim();
    if (!branchId || branchId === 'ALL') {
      res.status(400).json({ success: false, error: 'Aniq filial tanlanishi shart.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(branchId)) {
      res.status(403).json({ success: false, code: 'CROSS_BRANCH_FORBIDDEN', error: 'Boshqa filial kassasiga ruxsat yo‘q.' });
      return;
    }
    const methods = paymentOrchestrator.getPosActivePaymentMethods(branchId, registerId);
    res.json({ success: true, branch_id: branchId, register_id: registerId, methods });
  });

  app.post(`${BASE}/pos/terminal-pay`, deps.requireCashierOrAdminAuth, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const branchId = String(req.body?.branch_id || ctx.effectiveBranchId || '').trim();
    const registerId = String(req.body?.register_id || 'KASSA-01').trim();
    if (!branchId || branchId === 'ALL') {
      res.status(400).json({ success: false, error: 'branch_id majburiy.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(branchId)) {
      res.status(403).json({ success: false, code: 'CROSS_BRANCH_FORBIDDEN', error: 'Boshqa filial kassasida to‘lov qabul qilish taqiqlanadi.' });
      return;
    }
    const result = await paymentOrchestrator.initiatePosTerminalPayment({
      branchId,
      registerId,
      paymentMethod: String(req.body?.payment_method || 'UZCARD'),
      amount: Number(req.body?.amount || 0),
      idempotencyKey: String(req.body?.idempotency_key || `pos_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`),
      configurationId: req.body?.configuration_id ? String(req.body.configuration_id) : undefined,
      saleId: req.body?.sale_id ? String(req.body.sale_id) : undefined,
      orderId: req.body?.order_id ? String(req.body.order_id) : undefined,
      items: Array.isArray(req.body?.items) ? req.body.items : undefined,
      actor,
      rawPayload: req.body,
      simulateOutcome: req.body?.simulate_outcome,
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  app.post(`${BASE}/payments/initiate`, deps.requireEnterpriseStaffOrPosAuth, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const branchId = String(req.body?.branch_id || ctx.effectiveBranchId || '').trim();
    if (!branchId || branchId === 'ALL' || (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(branchId))) {
      res.status(403).json({ success: false, error: 'Filial ruxsati rad etildi.' });
      return;
    }
    const result = await paymentOrchestrator.initiateOnlinePayment({
      branchId,
      configurationId: String(req.body?.configuration_id || ''),
      amount: Number(req.body?.amount || 0),
      paymentMethod: String(req.body?.payment_method || 'CLICK'),
      idempotencyKey: String(req.body?.idempotency_key || `opay_${Date.now()}`),
      orderId: req.body?.order_id,
      saleId: req.body?.sale_id,
      actor,
      simulateOutcome: req.body?.simulate_outcome,
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  // ---------------------------------------------------------------------------
  // 8. TRANSACTIONS MONITOR (11 FILTERS + TIMELINE + STATUS CHECK + REFUND)
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/transactions`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    let list = db.getUniversalPaymentTransactions(branchRes.branchId);
    const q = req.query;
    if (q.registerId) list = list.filter((t) => t.register_id === String(q.registerId));
    if (q.providerId) list = list.filter((t) => t.provider_id === String(q.providerId));
    if (q.connectorId) list = list.filter((t) => t.connector_id === String(q.connectorId));
    if (q.paymentMethod) list = list.filter((t) => t.payment_method.toUpperCase() === String(q.paymentMethod).toUpperCase());
    if (q.status) list = list.filter((t) => t.status === String(q.status));
    if (q.fiscalStatus) list = list.filter((t) => t.fiscal_status === String(q.fiscalStatus));
    if (q.reconciliationStatus) list = list.filter((t) => t.reconciliation_status === String(q.reconciliationStatus));
    if (q.environment) list = list.filter((t) => t.environment === String(q.environment));
    if (q.dateFrom) list = list.filter((t) => t.created_at >= String(q.dateFrom));
    if (q.dateTo) list = list.filter((t) => t.created_at <= `${String(q.dateTo)}T23:59:59.999Z`);
    if (q.search) {
      const needle = String(q.search).toLowerCase();
      list = list.filter(
        (t) =>
          t.transaction_id.toLowerCase().includes(needle) ||
          (t.order_id && t.order_id.toLowerCase().includes(needle)) ||
          (t.sale_id && t.sale_id.toLowerCase().includes(needle)) ||
          (t.provider_transaction_id && t.provider_transaction_id.toLowerCase().includes(needle)) ||
          (t.approval_code && t.approval_code.toLowerCase().includes(needle))
      );
    }
    res.json({ success: true, transactions: list });
  });

  app.get(`${BASE}/transactions/:id/timeline`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const tx = db.getUniversalPaymentTransactionById(req.params.id);
    if (!tx) {
      res.status(404).json({ success: false, error: 'Tranzaksiya topilmadi.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(tx.branch_id)) {
      res.status(403).json({ success: false, error: 'Ruxsat rad etildi.' });
      return;
    }
    const fiscalTx = tx.fiscal_transaction_id
      ? db.getFiscalTransactionById(tx.fiscal_transaction_id)
      : db.getFiscalTransactions(tx.branch_id).find((f) => f.payment_transaction_id === tx.transaction_id);
    res.json({
      success: true,
      transaction: tx,
      payment_events: db.getPaymentEvents(tx.transaction_id),
      fiscal_transaction: fiscalTx || null,
      fiscal_events: fiscalTx ? db.getFiscalEvents(fiscalTx.id) : [],
      receipt_prints: db
        .getIntegrationReceiptPrintLogs(tx.branch_id, 100)
        .filter((r) => r.reference_id === tx.transaction_id || r.reference_id === tx.sale_id),
    });
  });

  app.post(`${BASE}/transactions/:id/status-check`, deps.requireCashierOrAdminAuth, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const branchId = ctx.effectiveBranchId || String(req.body?.branch_id || '');
    const result = await paymentOrchestrator.checkTransactionStatus({
      transactionId: req.params.id,
      branchId,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  app.post(`${BASE}/transactions/:id/refund`, deps.requireAdminEngineAccess, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const perm = canRolePerformModuleAction(actor.role, 'integrations', 'WRITE');
    if (!perm.allowed) {
      res.status(403).json({ success: false, error: perm.error || 'Refund huquqi yo‘q.' });
      return;
    }
    const branchId = ctx.effectiveBranchId || String(req.body?.branch_id || '');
    const result = await paymentOrchestrator.refundPayment({
      transactionId: req.params.id,
      branchId,
      reason: req.body?.reason,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  // ---------------------------------------------------------------------------
  // 9. FISCAL TRANSACTIONS & SAFE RETRY + DUPLICATE RECEIPT PRINTING
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/fiscal`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({
      success: true,
      fiscal_transactions: db.getFiscalTransactions(branchRes.branchId),
      print_logs: db.getIntegrationReceiptPrintLogs(branchRes.branchId, 150),
    });
  });

  app.post(`${BASE}/fiscal/:id/retry`, deps.requireCashierOrAdminAuth, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const result = await fiscalOrchestrator.retryFiscalization({
      fiscalTransactionId: req.params.id,
      branchId: ctx.effectiveBranchId || String(req.body?.branch_id || ''),
      actor,
      simulateOutcome: req.body?.simulate_outcome,
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  app.post(`${BASE}/receipts/duplicate`, deps.requireCashierOrAdminAuth, async (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const branchId = String(req.body?.branch_id || ctx.effectiveBranchId || '');
    const registerId = String(req.body?.register_id || 'KASSA-01');
    const receiptType: ReceiptDocumentType = req.body?.receipt_type || 'SAHAR_SALE_RECEIPT';
    const referenceId = String(req.body?.reference_id || '');
    if (!branchId || branchId === 'ALL' || !referenceId) {
      res.status(400).json({ success: false, error: 'branch_id va reference_id majburiy.' });
      return;
    }
    if (!ctx.isSuperAdmin && !ctx.allowedBranchIds.includes(branchId)) {
      res.status(403).json({ success: false, error: 'Boshqa filial chekini chop etish taqiqlanadi.' });
      return;
    }
    const r = await receiptOrchestrator.printSingleDocument({
      branchId,
      registerId,
      receiptType,
      referenceId,
      payload: req.body?.payload || { referenceId },
      isDuplicate: true,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: r.ok, log: r.log, error: r.error });
  });

  // ---------------------------------------------------------------------------
  // 10. PAYMENT & FISCAL RECONCILIATION
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/reconciliation/payment`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({ success: true, records: db.getPaymentReconciliationRecords(branchRes.branchId) });
  });

  app.post(`${BASE}/reconciliation/payment/run`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, req.body?.branch_id);
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    const actor = getActor(req);
    const result = reconciliationEngine.runPaymentReconciliation({
      branchId: branchRes.branchId,
      externalRecords: Array.isArray(req.body?.external_records) ? req.body.external_records : undefined,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true, ...result });
  });

  app.get(`${BASE}/reconciliation/fiscal`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({ success: true, records: db.getFiscalReconciliationRecords(branchRes.branchId) });
  });

  app.post(`${BASE}/reconciliation/fiscal/run`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, req.body?.branch_id);
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    const actor = getActor(req);
    const result = reconciliationEngine.runFiscalReconciliation({
      branchId: branchRes.branchId,
      externalOfdRecords: Array.isArray(req.body?.external_ofd_records) ? req.body.external_ofd_records : undefined,
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true, ...result });
  });

  // ---------------------------------------------------------------------------
  // 11. WEBHOOKS & SERVER-SIDE CALLBACK VERIFICATION
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/webhooks`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({
      success: true,
      webhooks: db.getIntegrationWebhooks(branchRes.branchId),
      events_queue: db.getWebhookEventsQueue(branchRes.branchId),
    });
  });

  // Public provider callback endpoint — enforces cryptographic signature, replay window & deduplication!
  app.post(`${BASE}/webhooks/:providerId/:branchId`, async (req: Request, res: Response) => {
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k] = Array.isArray(v) ? v[0] : v;
    }
    const result = await webhookManager.verifyAndProcessWebhook({
      providerId: req.params.providerId,
      branchId: req.params.branchId,
      headers,
      body: typeof req.body === 'object' && req.body ? req.body : {},
      rawBody: (req as any).rawBody ? String((req as any).rawBody) : JSON.stringify(req.body || {}),
    });
    deps.saveDbToDiskAtomic();
    res.status(result.statusCode).json(result);
  });

  app.post(`${BASE}/webhooks/queue/:eventId/retry`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    if (!ctx.allowed) {
      res.status(ctx.statusCode).json({ success: false, code: ctx.code, error: ctx.error });
      return;
    }
    const actor = getActor(req);
    const r = webhookManager.retryQueuedEvent({
      eventRecordId: req.params.eventId,
      branchId: ctx.effectiveBranchId || String(req.body?.branch_id || ''),
      actor,
    });
    deps.saveDbToDiskAtomic();
    res.status(r.statusCode).json(r);
  });

  // ---------------------------------------------------------------------------
  // 12. HEALTH, LOGS, SECURITY, SETTINGS & MIGRATIONS
  // ---------------------------------------------------------------------------
  app.get(`${BASE}/health`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({ success: true, ...integrationHealthMonitor.getHealthDashboard(branchRes.branchId) });
  });

  app.get(`${BASE}/logs`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    res.json({
      success: true,
      audit_logs: db.getIntegrationAuditLogs(branchRes.branchId, 200),
      execution_logs: db.getConnectorExecutionLogs(branchRes.branchId, 200),
      health_logs: db.getIntegrationHealthLogs(branchRes.branchId, 200),
    });
  });

  app.get(`${BASE}/security`, deps.requireAdminEngineAccess, (req: Request, res: Response) => {
    const ctx = resolveBranchCtx(req);
    const branchRes = resolveEffectiveBranchFilter(ctx, String(req.query.branchId || ''));
    if (!branchRes.allowed) {
      res.status(branchRes.statusCode).json({ success: false, error: branchRes.error });
      return;
    }
    const actor = getActor(req);
    const creds = credentialVault.listMaskedCredentials(branchRes.branchId);
    const deniedCount = db
      .getIntegrationAuditLogs(branchRes.branchId, 500)
      .filter((l) => l.action === 'CREDENTIAL_ACCESS_DENIED' || l.action === 'WEBHOOK_REJECTED').length;
    res.json({
      success: true,
      vault_security: credentialVault.getVaultSecurityStatus(),
      total_encrypted_credentials: creds.length,
      security_blocks_count: deniedCount,
      settings: db.getIntegrationSettings(),
      rbac_summary: {
        role: actor.role,
        can_reveal_secrets: ctx.isSuperAdmin,
        can_write_integrations: canRolePerformModuleAction(actor.role, 'integrations', 'WRITE').allowed,
        allowed_branch_ids: ctx.allowedBranchIds,
      },
    });
  });

  app.get(`${BASE}/settings`, deps.requireAdminEngineAccess, (_req: Request, res: Response) => {
    res.json({ success: true, settings: db.getIntegrationSettings() });
  });

  app.put(`${BASE}/settings`, deps.requireSuperAdminAuth, (req: Request, res: Response) => {
    const actor = getActor(req);
    const updated = db.saveIntegrationSettings(req.body || {}, actor.name);
    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: 'ALL',
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: actor.role,
      action: 'SETTINGS_UPDATED',
      entity_type: 'integration_settings',
      entity_id: 'global',
      summary: 'Global Integration Center sozlamalari yangilandi.',
      created_at: new Date().toISOString(),
    });
    deps.saveDbToDiskAtomic();
    res.json({ success: true, settings: updated });
  });

  app.post(`${BASE}/migrations/dry-run`, deps.requireSuperAdminAuth, (req: Request, res: Response) => {
    const actor = getActor(req);
    const result = runIntegrationCenterMigration(db.exportState(), {
      dryRun: true,
      actor,
    });
    res.json(result);
  });

  app.post(`${BASE}/migrations/apply`, deps.requireSuperAdminAuth, (req: Request, res: Response) => {
    const actor = getActor(req);
    const result = runIntegrationCenterMigration(db.exportState(), {
      dryRun: false,
      actor,
      backupDir: req.body?.backup_dir,
    });
    if (result.success) {
      connectorRegistry.seedIntegrationCatalog();
      if (result.migrationRecord) {
        db.recordDbMigration(result.migrationRecord);
      }
      deps.saveDbToDiskAtomic();
    }
    res.json(result);
  });

  app.post(`${BASE}/migrations/rollback`, deps.requireSuperAdminAuth, (req: Request, res: Response) => {
    const backupPath = String(req.body?.backup_path || '');
    const result = rollbackIntegrationCenterMigration({ backupPath });
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    res.json({ success: true, restored_keys: Object.keys(result.restoredSnapshot || {}) });
  });
}
