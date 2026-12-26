import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { db } from '../../../services/database';
import type {
  Branch,
  CashRegister,
  ConnectorExecutionLogRecord,
  ConnectorManifest,
  FiscalReconciliationRecord,
  FiscalTransactionRecord,
  IntegrationAuditLogRecord,
  IntegrationConfigurationRecord,
  IntegrationCredentialRecord,
  IntegrationHealthLogRecord,
  IntegrationReceiptPrintLog,
  IntegrationSettingsRecord,
  IntegrationTemplateRecord,
  IntegrationWebhookRecord,
  PaymentReconciliationRecord,
  UniversalPaymentTransactionRecord,
  WebhookEventQueueRecord,
} from '../../../types';
import {
  formatMoneyUzs,
  healthStatusTone,
  icApi,
  INTEGRATION_SUB_PAGES,
  type IntegrationSubPage,
} from './IntegrationShared';
import {
  CredentialsManagerView,
  IntegrationCategoryConfigsView,
} from './IntegrationConfigAndVault';
import {
  BranchIntegrationWizardView,
  ConnectorRegistryView,
  IntegrationMarketplaceView,
  IntegrationTemplatesView,
} from './IntegrationWizardAndCatalog';
import {
  IntegrationLogsView,
  ReconciliationView,
  TransactionMonitorView,
  WebhookManagerView,
} from './IntegrationOperationsViews';

interface WorkspaceProps {
  initialSubPage?: IntegrationSubPage;
  isSuperAdmin: boolean;
  userBranchId?: string;
  onSubPageChange?: (subPage: IntegrationSubPage) => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const IntegrationCenterWorkspace: React.FC<WorkspaceProps> = ({
  initialSubPage = 'ic_overview',
  isSuperAdmin,
  userBranchId,
  onSubPageChange,
  showToast,
}) => {
  const [subPage, setSubPage] = useState<IntegrationSubPage>(initialSubPage);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isSuperAdmin ? 'ALL' : userBranchId || 'branch-main'
  );
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [registers, setRegisters] = useState<CashRegister[]>([]);

  const [connectors, setConnectors] = useState<ConnectorManifest[]>([]);
  const [templates, setTemplates] = useState<IntegrationTemplateRecord[]>([]);
  const [configurations, setConfigurations] = useState<IntegrationConfigurationRecord[]>([]);
  const [credentials, setCredentials] = useState<IntegrationCredentialRecord[]>([]);
  const [transactions, setTransactions] = useState<UniversalPaymentTransactionRecord[]>([]);
  const [fiscalTxs, setFiscalTxs] = useState<FiscalTransactionRecord[]>([]);
  const [printLogs, setPrintLogs] = useState<IntegrationReceiptPrintLog[]>([]);
  const [paymentRecon, setPaymentRecon] = useState<PaymentReconciliationRecord[]>([]);
  const [fiscalRecon, setFiscalRecon] = useState<FiscalReconciliationRecord[]>([]);
  const [webhooks, setWebhooks] = useState<IntegrationWebhookRecord[]>([]);
  const [webhookQueue, setWebhookQueue] = useState<WebhookEventQueueRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<IntegrationAuditLogRecord[]>([]);
  const [executionLogs, setExecutionLogs] = useState<ConnectorExecutionLogRecord[]>([]);
  const [healthLogs, setHealthLogs] = useState<IntegrationHealthLogRecord[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [healthData, setHealthData] = useState<any>(null);
  const [securityData, setSecurityData] = useState<any>(null);
  const [settings, setSettings] = useState<IntegrationSettingsRecord | null>(null);
  const [dryRunResult, setDryRunResult] = useState<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSubPage(initialSubPage);
  }, [initialSubPage]);

  const switchSubPage = (next: IntegrationSubPage) => {
    setSubPage(next);
    onSubPageChange?.(next);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const localBranches = db.getBranches();
      const localRegisters = db.getCashRegisters();
      setBranches(localBranches);
      setRegisters(localRegisters);

      const q = `?branchId=${encodeURIComponent(selectedBranchId)}`;
      const [
        catRes,
        ovRes,
        cfgRes,
        txRes,
        fisRes,
        pRecRes,
        fRecRes,
        whRes,
        logRes,
        hltRes,
        secRes,
        setRes,
      ] = await Promise.all([
        icApi('/catalog'),
        icApi(`/overview${q}`),
        icApi(`/configurations${q}`),
        icApi(`/transactions${q}`),
        icApi(`/fiscal${q}`),
        icApi(`/reconciliation/payment${q}`),
        icApi(`/reconciliation/fiscal${q}`),
        icApi(`/webhooks${q}`),
        icApi(`/logs${q}`),
        icApi(`/health${q}`),
        icApi(`/security${q}`),
        icApi('/settings'),
      ]);

      if (catRes.ok) {
        setConnectors((catRes.data.connectors || []).map((c: any) => c.manifest || c));
        setTemplates(catRes.data.templates || []);
      }
      if (ovRes.ok) setOverview(ovRes.data);
      if (cfgRes.ok) {
        setConfigurations(cfgRes.data.configurations || []);
        setCredentials(cfgRes.data.credentials || []);
      }
      if (txRes.ok) setTransactions(txRes.data.transactions || []);
      if (fisRes.ok) {
        setFiscalTxs(fisRes.data.fiscal_transactions || []);
        setPrintLogs(fisRes.data.print_logs || []);
      }
      if (pRecRes.ok) setPaymentRecon(pRecRes.data.records || []);
      if (fRecRes.ok) setFiscalRecon(fRecRes.data.records || []);
      if (whRes.ok) {
        setWebhooks(whRes.data.webhooks || []);
        setWebhookQueue(whRes.data.events_queue || []);
      }
      if (logRes.ok) {
        setAuditLogs(logRes.data.audit_logs || []);
        setExecutionLogs(logRes.data.execution_logs || []);
        setHealthLogs(logRes.data.health_logs || []);
      }
      if (hltRes.ok) setHealthData(hltRes.data);
      if (secRes.ok) setSecurityData(secRes.data);
      if (setRes.ok) setSettings(setRes.data.settings || null);
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (patch: Partial<IntegrationSettingsRecord>) => {
    setSavingSettings(true);
    try {
      const res = await icApi('/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setSettings(res.data.settings);
        showToast('Sozlamalar saqlandi', 'success');
      } else {
        showToast(res.data?.error || 'Faqat Super Admin o‘zgartira oladi', 'warning');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunDryRun = async () => {
    const res = await icApi('/migrations/dry-run', { method: 'POST' });
    if (res.ok) {
      setDryRunResult(res.data);
      showToast('Migratsiya Dry-Run hisoboti tayyor', 'info');
    } else {
      showToast(res.data?.error || 'Dry-run xatosi', 'warning');
    }
  };

  const kpis = overview?.kpis || {
    total_payment_volume: 0,
    today_transactions: 0,
    terminal_transactions: 0,
    online_transactions: 0,
    fiscalized_receipts: 0,
    failed_payments: 0,
    pending_fiscal_receipts: 0,
    reconciliation_differences: 0,
    active_integrations: 0,
  };

  return (
    <div className="space-y-4">
      {/* Header & Responsive Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              SAHAR.UZ Universal Integration Center
            </h1>
            <p className="text-xs text-slate-500">
              Multi-Branch · Multi-Bank · Multi-Payment · Multi-Fiscal · No-Code Configuration
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedBranchId}
              disabled={!isSuperAdmin}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white disabled:opacity-70"
            >
              {isSuperAdmin && <option value="ALL">Barcha filiallar</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name || b.id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Yangilash
            </button>
            <button
              type="button"
              onClick={() => switchSubPage('ic_branch_manager')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Filial Wizard
            </button>
          </div>
        </div>

        {/* Mobile select + Desktop horizontal compact tabs for all 18 pages */}
        <div className="sm:hidden">
          <select
            value={subPage}
            onChange={(e) => switchSubPage(e.target.value as IntegrationSubPage)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-900 bg-white"
          >
            {INTEGRATION_SUB_PAGES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden sm:flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          {INTEGRATION_SUB_PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => switchSubPage(p.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                subPage === p.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {p.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Overview Dashboard */}
      {subPage === 'ic_overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              ['Jami to‘lov hajmi', formatMoneyUzs(kpis.total_payment_volume)],
              ['Bugungi tranzaksiyalar', String(kpis.today_transactions)],
              ['Terminal to‘lovlari', String(kpis.terminal_transactions)],
              ['Onlayn to‘lovlar', String(kpis.online_transactions)],
              ['Fiskallashgan cheklar', String(kpis.fiscalized_receipts)],
              ['Muvaffaqiyatsiz to‘lovlar', String(kpis.failed_payments)],
              ['Kutilayotgan fiskal', String(kpis.pending_fiscal_receipts)],
              ['Solishtiruv tafovutlari', String(kpis.reconciliation_differences)],
              ['Faol integratsiyalar', String(kpis.active_integrations)],
            ].map(([label, val]) => (
              <div key={label} className="bg-white border border-slate-200 rounded-xl p-3.5">
                <span className="text-[11px] font-medium text-slate-500 block">{label}</span>
                <span className="text-base font-extrabold text-slate-900 font-mono tabular-nums mt-1 block">
                  {val}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Faol ulanishlar holati</h3>
                <button
                  type="button"
                  onClick={() => switchSubPage('ic_health')}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batafsil →
                </button>
              </div>
              {configurations.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  Hozircha konfiguratsiyalar yo‘q. “Filial Wizard” orqali 1 daqiqada sozlang.
                </p>
              ) : (
                <div className="space-y-2">
                  {configurations.slice(0, 6).map((cfg) => (
                    <div key={cfg.id} className="flex items-center justify-between text-xs border border-slate-100 rounded-lg px-3 py-2">
                      <div>
                        <span className="font-semibold text-slate-900">{cfg.display_name}</span>
                        <span className="text-slate-400 ml-1.5">· {cfg.branch_id} · {cfg.environment}</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${healthStatusTone(cfg.health_status)}`}>
                        {cfg.health_status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Oxirgi audit harakatlari</h3>
                <button
                  type="button"
                  onClick={() => switchSubPage('ic_logs')}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Loglar →
                </button>
              </div>
              {(overview?.recent_audit_logs || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">Audit yozuvlari hali shakllanmagan.</p>
              ) : (
                <div className="space-y-1.5">
                  {(overview?.recent_audit_logs || []).slice(0, 6).map((l: IntegrationAuditLogRecord) => (
                    <div key={l.id} className="text-xs border-b border-slate-100 pb-1.5 last:border-0">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">{l.created_at.slice(11, 19)}</span>
                      <span className="font-semibold text-slate-800">{l.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2–5. Provider Category Views */}
      {subPage === 'ic_payments' && (
        <IntegrationCategoryConfigsView
          category="PAYMENT_PROVIDER"
          title="Payment Integrations (Click, Payme, Paynet, Uzum Bank)"
          subtitle="Har bir provayder rasmiy API maydonlari bilan dinamik sozlanadi va server-side tasdiqlanadi"
          selectedBranchId={selectedBranchId}
          branches={branches}
          registers={registers}
          connectors={connectors}
          configurations={configurations}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {subPage === 'ic_terminals' && (
        <IntegrationCategoryConfigsView
          category="BANK_TERMINAL"
          title="Bank Terminal Integrations (SQB Uzcard, SQB Humo, ECR)"
          subtitle="POS kassa terminallarini filial va kassa darajasida bog‘lash (taxminiy protokollar bloklangan)"
          selectedBranchId={selectedBranchId}
          branches={branches}
          registers={registers}
          connectors={connectors}
          configurations={configurations}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {subPage === 'ic_fiscal' && (
        <IntegrationCategoryConfigsView
          category="FISCAL_PROVIDER"
          title="Fiscal Integrations (Soliq / OFD / Online NKM / Virtual Kassa)"
          subtitle="O‘zbekiston qonunchiligiga mos fiskallashtirish, qayta fiskallashtirish va QR/Fiscal Sign nazorati"
          selectedBranchId={selectedBranchId}
          branches={branches}
          registers={registers}
          connectors={connectors}
          configurations={configurations}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {subPage === 'ic_hardware' && (
        <IntegrationCategoryConfigsView
          category="HARDWARE_GROUP"
          title="Hardware Integrations (Printer, Skaner, Tarozi)"
          subtitle="Kassa printerlari (80mm/58mm), shtrix-kod skanerlari va tarozilarni Branch → Register darajasida boshqarish"
          selectedBranchId={selectedBranchId}
          branches={branches}
          registers={registers}
          connectors={connectors}
          configurations={configurations}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {/* 6, 7, 8, 9, 15 */}
      {subPage === 'ic_marketplace' && (
        <IntegrationMarketplaceView connectors={connectors} onNavigateSubPage={switchSubPage} />
      )}
      {subPage === 'ic_connectors' && (
        <ConnectorRegistryView connectors={connectors} isSuperAdmin={isSuperAdmin} />
      )}
      {subPage === 'ic_credentials' && (
        <CredentialsManagerView
          credentials={credentials}
          vaultSecurity={securityData?.vault_security}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}
      {subPage === 'ic_branch_manager' && (
        <BranchIntegrationWizardView
          branches={branches}
          registers={registers}
          connectors={connectors}
          configurations={configurations}
          selectedBranchId={selectedBranchId}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}
      {subPage === 'ic_templates' && (
        <IntegrationTemplatesView
          templates={templates}
          branches={branches}
          selectedBranchId={selectedBranchId}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {/* 10, 11, 12, 13, 14 */}
      {subPage === 'ic_transactions' && (
        <TransactionMonitorView
          branches={branches}
          registers={registers}
          connectors={connectors}
          transactions={transactions}
          fiscalTransactions={fiscalTxs}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}
      {subPage === 'ic_payment_recon' && (
        <ReconciliationView
          mode="payment"
          selectedBranchId={selectedBranchId}
          paymentRecon={paymentRecon}
          fiscalRecon={fiscalRecon}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}
      {subPage === 'ic_fiscal_recon' && (
        <ReconciliationView
          mode="fiscal"
          selectedBranchId={selectedBranchId}
          paymentRecon={paymentRecon}
          fiscalRecon={fiscalRecon}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}
      {subPage === 'ic_logs' && (
        <IntegrationLogsView
          auditLogs={auditLogs}
          executionLogs={executionLogs}
          healthLogs={healthLogs}
          printLogs={printLogs}
        />
      )}
      {subPage === 'ic_webhooks' && (
        <WebhookManagerView
          webhooks={webhooks}
          eventsQueue={webhookQueue}
          onRefresh={loadAll}
          showToast={showToast}
        />
      )}

      {/* 16. Integration Health */}
      {subPage === 'ic_health' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Integration Health Monitor</h2>
              <p className="text-xs text-slate-500">O‘rtacha javob vaqti: {healthData?.avg_latency_ms || 0} ms</p>
            </div>
            <Activity className="w-5 h-5 text-slate-600" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(healthData?.status_counts || {}).map(([st, cnt]) => (
              <div key={st} className="bg-white border border-slate-200 rounded-xl p-3">
                <span className="text-[11px] text-slate-500 block">{st}</span>
                <span className="text-lg font-extrabold font-mono text-slate-900">{String(cnt)}</span>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Ogohlantirishlar (Alerts)</h3>
            {(healthData?.alerts || []).length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">Barcha faol ulanishlarda jiddiy muammo aniqlanmadi.</p>
            ) : (
              (healthData?.alerts || []).map((al: any, idx: number) => (
                <div key={idx} className="flex items-start gap-2 text-xs bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{al.title}</p>
                    <p className="text-[11px]">{al.detail}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 17. Integration Security */}
      {subPage === 'ic_security' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Integration Security & Access Governance</h2>
              <p className="text-xs text-slate-500">RBAC, PCI-DSS himoyasi, Vault shifrlash va Connector imzo tekshiruvi</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="border border-slate-200 rounded-lg p-3">
              <span className="text-slate-500 block">Vault Shifrlash</span>
              <span className="font-bold text-slate-900 mt-1 block">{securityData?.vault_security?.algorithm || 'AES-256-GCM'}</span>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <span className="text-slate-500 block">Shifrlangan kalitlar</span>
              <span className="font-bold font-mono text-slate-900 mt-1 block">{securityData?.total_encrypted_credentials ?? 0}</span>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <span className="text-slate-500 block">Bloklangan urinishlar</span>
              <span className="font-bold font-mono text-rose-700 mt-1 block">{securityData?.security_blocks_count ?? 0}</span>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <span className="text-slate-500 block">Sizning RBAC rolingiz</span>
              <span className="font-bold text-slate-900 mt-1 block">
                {securityData?.rbac_summary?.role || (isSuperAdmin ? 'SUPER_ADMIN' : 'BRANCH_MANAGER')}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 18. Integration Settings & Migration Dry-Run */}
      {subPage === 'ic_settings' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">Global Integration Settings</h2>
            {settings && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {([
                  ['allow_sandbox_testing', 'Sandbox test rejimiga ruxsat'],
                  ['require_server_callback_verification', 'Majburiy server-side callback tekshiruvi'],
                  ['auto_fiscalize_after_terminal_paid', 'Terminal PAID dan keyin avtomatik fiskal chek'],
                  ['auto_print_bank_slip', 'Bank terminali chekini chop etish'],
                  ['auto_print_fiscal_receipt', 'Fiskal chekni chop etish'],
                  ['auto_print_sale_receipt', 'SAHAR savdo chekini chop etish'],
                  ['block_untrusted_connectors', 'Ishonchsiz / imzolanmagan connectorlarni bloklash'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2.5 cursor-pointer">
                    <span className="font-medium text-slate-800">{label}</span>
                    <input
                      type="checkbox"
                      disabled={!isSuperAdmin || savingSettings}
                      checked={Boolean((settings as any)[key])}
                      onChange={(e) => handleSaveSettings({ [key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {isSuperAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-slate-700" />
                    Schema Migration (Dry-Run & Backup Check)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mavjud production ma’lumotlariga tegmasdan Dry-Run tekshiruvini bajaring
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunDryRun}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Run Migration Dry-Run
                </button>
              </div>
              {dryRunResult && (
                <pre className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] font-mono text-slate-800 overflow-x-auto">
                  {JSON.stringify(dryRunResult.report, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
