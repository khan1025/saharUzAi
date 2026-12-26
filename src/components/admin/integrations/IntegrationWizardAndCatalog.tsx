import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  Branch,
  CashRegister,
  ConnectorManifest,
  IntegrationConfigurationRecord,
  IntegrationTemplateRecord,
} from '../../../types';
import { icApi, type IntegrationSubPage } from './IntegrationShared';

interface MarketplaceProps {
  connectors: ConnectorManifest[];
  onNavigateSubPage: (page: IntegrationSubPage) => void;
}

export const IntegrationMarketplaceView: React.FC<MarketplaceProps> = ({
  connectors,
  onNavigateSubPage,
}) => {
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const filtered = connectors.filter(
    (c) => filterCat === 'ALL' || c.provider_category === filterCat
  );

  const targetPageFor = (cat: string): IntegrationSubPage => {
    if (cat === 'PAYMENT_PROVIDER') return 'ic_payments';
    if (cat === 'BANK_TERMINAL') return 'ic_terminals';
    if (cat === 'FISCAL_PROVIDER') return 'ic_fiscal';
    return 'ic_hardware';
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Integration Marketplace</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tasdiqlangan to‘lov tizimlari, bank terminallari, fiskal provayderlar va savdo qurilmalari katalogi
          </p>
        </div>
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white"
        >
          <option value="ALL">Barcha kategoriyalar</option>
          <option value="PAYMENT_PROVIDER">To‘lov tizimlari</option>
          <option value="BANK_TERMINAL">Bank terminallari</option>
          <option value="FISCAL_PROVIDER">Fiskal provayderlar</option>
          <option value="PRINTER">Printerlar</option>
          <option value="BARCODE_SCANNER">Shtrix-kod skanerlari</option>
          <option value="SCALE">Tarozilar</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {filtered.map((c) => (
          <div key={c.connector_id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{c.provider_name}</h3>
                  <p className="text-[11px] text-slate-500">
                    {c.provider_category} · v{c.provider_version} · {c.execution_target}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                    c.maturity === 'ADAPTER_INTERFACE_ONLY'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {c.maturity}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{c.description_uz}</p>
              <div className="text-[11px] text-slate-500">
                Usullar: <span className="font-medium text-slate-800">{c.supported_payment_methods.join(', ') || 'Qurilma'}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigateSubPage('ic_branch_manager')}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Wizard bilan ulash
              </button>
              <button
                type="button"
                onClick={() => onNavigateSubPage(targetPageFor(c.provider_category))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Sozlash
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ConnectorRegistryView: React.FC<{ connectors: ConnectorManifest[]; isSuperAdmin: boolean }> = ({
  connectors,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Connector Registry (Universal Connector SDK)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Faqat raqamli imzolangan (signed_package_hash) va tekshirilgan connector paketlari ro‘yxatga olinadi. Noma’lum skript yuklash bloklangan.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          <ShieldCheck className="w-4 h-4" />
          Trusted Package Guard Faol
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-2.5 px-3">Connector ID</th>
                <th className="py-2.5 px-3">Provayder</th>
                <th className="py-2.5 px-3">Kategoriya</th>
                <th className="py-2.5 px-3">Imkoniyatlar (Declarative)</th>
                <th className="py-2.5 px-3">Holat / Maturity</th>
                <th className="py-2.5 px-3">Package Hash (SHA-256)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {connectors.map((c) => (
                <tr key={c.connector_id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{c.connector_id}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900">{c.provider_name}</div>
                    <div className="text-[11px] text-slate-500">v{c.provider_version} · {c.authentication_type}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{c.provider_category}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {[
                      c.capabilities.supports_webhook ? 'Webhook' : null,
                      c.capabilities.supports_refund ? 'Refund' : null,
                      c.capabilities.supports_status_check ? 'StatusCheck' : null,
                      c.capabilities.supports_sandbox ? 'Sandbox' : null,
                      c.capabilities.supports_fiscal_issue ? 'Fiscal' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Device'}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        c.maturity === 'ADAPTER_INTERFACE_ONLY'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {c.maturity}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                    {c.signed_package_hash.slice(0, 14)}...
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface TemplatesViewProps {
  templates: IntegrationTemplateRecord[];
  branches: Branch[];
  selectedBranchId: string;
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const IntegrationTemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  branches,
  selectedBranchId,
  onRefresh,
  showToast,
}) => {
  const [targetBranch, setTargetBranch] = useState(
    selectedBranchId !== 'ALL' ? selectedBranchId : branches[0]?.id || 'branch-main'
  );
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const handleApply = async (tpl: IntegrationTemplateRecord) => {
    setApplyingId(tpl.id);
    try {
      const res = await icApi(`/templates/${tpl.id}/apply`, {
        method: 'POST',
        body: JSON.stringify({ branch_id: targetBranch }),
      });
      if (!res.ok) {
        showToast(res.data?.error || 'Shablon qo‘llashda xatolik', 'warning');
        return;
      }
      showToast(res.data?.message || 'Shablon filialga qo‘llandi', 'success');
      onRefresh();
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Integration Templates (Tayyor Shablonlar)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shablonlar faqat strukturaviy sozlamalarni nusxalaydi — maxfiy kalitlar hech qachon nusxalanmaydi (includes_secrets: false).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-600 font-medium">Maqsadli filial:</span>
          <select
            value={targetBranch}
            onChange={(e) => setTargetBranch(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name || b.id}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {templates.map((tpl) => (
          <div key={tpl.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{tpl.name}</h3>
                <Lock className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <p className="text-xs text-slate-500">{tpl.description_uz}</p>
              <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2">
                {tpl.connector_id} · {tpl.default_payment_methods.join(', ')}
              </div>
            </div>
            <button
              type="button"
              disabled={applyingId === tpl.id}
              onClick={() => handleApply(tpl)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {applyingId === tpl.id ? 'Qo‘llanmoqda...' : 'Filialga nusxalash'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

interface BranchWizardProps {
  branches: Branch[];
  registers: CashRegister[];
  connectors: ConnectorManifest[];
  configurations: IntegrationConfigurationRecord[];
  selectedBranchId: string;
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

const WIZARD_STEPS = [
  '1. Filial tanlash',
  '2. To‘lov provayderi',
  '3. Bank terminali',
  '4. Fiskal xizmat',
  '5. Printer va qurilmalar',
  '6. Kalitlarni kiritish',
  '7. Test Connection',
  '8. Sandbox Payment Test',
  '9. Sandbox Fiscal Test',
  '10. Aktivatsiya',
];

export const BranchIntegrationWizardView: React.FC<BranchWizardProps> = ({
  branches,
  registers,
  connectors,
  selectedBranchId,
  onRefresh,
  showToast,
}) => {
  const [step, setStep] = useState(0);
  const [branchId, setBranchId] = useState(
    selectedBranchId !== 'ALL' ? selectedBranchId : branches[0]?.id || 'branch-main'
  );
  const [registerId, setRegisterId] = useState('KASSA-01');
  const [paymentConnector, setPaymentConnector] = useState('click-merchant-v1');
  const [terminalConnector, setTerminalConnector] = useState('standard-ecr-simulated-v1');
  const [fiscalConnector, setFiscalConnector] = useState('uz-soliq-ofd-v1');
  const [printerConnector, setPrinterConnector] = useState('escpos-receipt-printer-v1');

  const [paymentCreds, setPaymentCreds] = useState<Record<string, string>>({
    merchant_id: '10001',
    service_id: '20002',
    secret_key: 'sandbox-secret-demo',
  });
  const [terminalId, setTerminalId] = useState('TID-001');
  const [tinInn, setTinInn] = useState('301234567');

  const [createdConfigIds, setCreatedConfigIds] = useState<Record<string, string>>({});
  const [wizardLog, setWizardLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const branchRegisters = registers.filter((r) => r.branch_id === branchId);

  const appendLog = (line: string) => {
    setWizardLog((prev) => [`[${new Date().toLocaleTimeString()}] ${line}`, ...prev]);
  };

  const ensureConfigsCreated = async (): Promise<Record<string, string>> => {
    if (createdConfigIds.terminal && createdConfigIds.fiscal) {
      return createdConfigIds;
    }
    const ids: Record<string, string> = {};

    if (paymentConnector) {
      const r1 = await icApi('/configurations', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          connector_id: paymentConnector,
          environment: 'SANDBOX',
          enabled: true,
          credentials: paymentCreds,
        }),
      });
      if (r1.ok && r1.data?.configuration?.id) {
        ids.payment = r1.data.configuration.id;
        appendLog(`To‘lov provayderi saqlandi: ${r1.data.configuration.display_name}`);
      }
    }

    if (terminalConnector) {
      const r2 = await icApi('/configurations', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          register_id: registerId,
          connector_id: terminalConnector,
          environment: 'SANDBOX',
          enabled: true,
          is_default: true,
          config_values: {
            terminal_id: terminalId,
            connection_type: 'TCP_IP',
          },
        }),
      });
      if (r2.ok && r2.data?.configuration?.id) {
        ids.terminal = r2.data.configuration.id;
        appendLog(`Bank terminali (${registerId}) saqlandi: ${r2.data.configuration.display_name}`);
      }
    }

    if (fiscalConnector) {
      const r3 = await icApi('/configurations', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          register_id: registerId,
          connector_id: fiscalConnector,
          environment: 'SANDBOX',
          enabled: true,
          is_default: true,
          config_values: {
            tin_inn: tinInn,
            fiscal_device_id: `FM-${branchId}`,
          },
          credentials: { tin_inn: tinInn },
        }),
      });
      if (r3.ok && r3.data?.configuration?.id) {
        ids.fiscal = r3.data.configuration.id;
        appendLog(`Fiskal provayder saqlandi: ${r3.data.configuration.display_name}`);
      }
    }

    if (printerConnector) {
      const r4 = await icApi('/configurations', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          register_id: registerId,
          connector_id: printerConnector,
          environment: 'SANDBOX',
          enabled: true,
          is_default: true,
          config_values: {
            printer_name: `POS-80 (${registerId})`,
            connection_type: 'USB',
            paper_width_mm: '80',
          },
        }),
      });
      if (r4.ok && r4.data?.configuration?.id) {
        ids.printer = r4.data.configuration.id;
        appendLog(`Chek printeri biriktirildi: ${r4.data.configuration.display_name}`);
      }
    }

    setCreatedConfigIds(ids);
    onRefresh();
    return ids;
  };

  const runStepAction = async () => {
    setBusy(true);
    try {
      if (step === 6) {
        const ids = await ensureConfigsCreated();
        for (const [k, id] of Object.entries(ids)) {
          const r = await icApi(`/configurations/${id}/test-connection`, { method: 'POST' });
          appendLog(`Test Connection (${k}): ${r.data?.status} — ${r.data?.message || ''}`);
        }
        showToast('Ulanish testlari bajarildi', 'success');
      } else if (step === 7) {
        const ids = await ensureConfigsCreated();
        const targetId = ids.terminal || ids.payment;
        if (targetId) {
          const r = await icApi(`/configurations/${targetId}/sandbox-payment-test`, {
            method: 'POST',
            body: JSON.stringify({ amount: 15000 }),
          });
          appendLog(
            `Sandbox Payment Test: ${r.ok ? 'PAID' : r.data?.error || 'Xato'} (Tx: ${r.data?.transaction?.transaction_id || '-'})`
          );
          showToast(r.ok ? 'Sandbox to‘lov testi muvaffaqiyatli' : r.data?.error || 'Xato', r.ok ? 'success' : 'warning');
        }
      } else if (step === 8) {
        const ids = await ensureConfigsCreated();
        if (ids.fiscal) {
          const r = await icApi(`/configurations/${ids.fiscal}/sandbox-fiscal-test`, {
            method: 'POST',
            body: JSON.stringify({ amount: 15000 }),
          });
          appendLog(
            `Sandbox Fiscal Test: ${r.ok ? `FISCAL_COMPLETED (${r.data?.fiscalTransaction?.fiscal_id})` : r.data?.error}`
          );
          showToast(r.ok ? 'Sandbox fiskal chek testi muvaffaqiyatli' : r.data?.error || 'Xato', r.ok ? 'success' : 'warning');
        }
      } else if (step === 9) {
        await ensureConfigsCreated();
        appendLog(`${branchId} · ${registerId} integratsiyalari faollashtirildi!`);
        showToast('Filial integratsiyasi to‘liq faollashtirildi!', 'success');
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">No-Code Branch Integration Wizard (10 Bosqich)</h2>
            <p className="text-xs text-slate-500">
              Yangi filial yoki kassani kod yozmasdan to‘liq ulash ustasi
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
            Bosqich {step + 1} / 10
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {WIZARD_STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`text-left px-2.5 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                idx === step
                  ? 'bg-slate-900 text-white border-slate-900'
                  : idx < step
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">{WIZARD_STEPS[step]}</h3>

          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Filial tanlang</label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name || b.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kassa (POS Register)</label>
                <select
                  value={registerId}
                  onChange={(e) => setRegisterId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
                >
                  {branchRegisters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                  {branchRegisters.length === 0 && <option value="KASSA-01">KASSA-01</option>}
                </select>
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Onlayn to‘lov provayderi</label>
              <select
                value={paymentConnector}
                onChange={(e) => setPaymentConnector(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="">O‘tkazib yuborish</option>
                {connectors
                  .filter((c) => c.provider_category === 'PAYMENT_PROVIDER')
                  .map((c) => (
                    <option key={c.connector_id} value={c.connector_id}>
                      {c.provider_name} ({c.supported_payment_methods.join(', ')})
                    </option>
                  ))}
              </select>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kassa bank terminali</label>
                <select
                  value={terminalConnector}
                  onChange={(e) => setTerminalConnector(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
                >
                  {connectors
                    .filter((c) => c.provider_category === 'BANK_TERMINAL')
                    .map((c) => (
                      <option key={c.connector_id} value={c.connector_id}>
                        {c.provider_name} ({c.maturity})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Terminal ID (TID)</label>
                <input
                  type="text"
                  value={terminalId}
                  onChange={(e) => setTerminalId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fiskal provayder (Soliq / OFD / Virtual Kassa)</label>
                <select
                  value={fiscalConnector}
                  onChange={(e) => setFiscalConnector(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
                >
                  {connectors
                    .filter((c) => c.provider_category === 'FISCAL_PROVIDER')
                    .map((c) => (
                      <option key={c.connector_id} value={c.connector_id}>
                        {c.provider_name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Tashkilot STIR / INN</label>
                <input
                  type="text"
                  value={tinInn}
                  onChange={(e) => setTinInn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white font-mono"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Chek printeri (Branch → Register → Printer)</label>
              <select
                value={printerConnector}
                onChange={(e) => setPrinterConnector(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                {connectors
                  .filter((c) => c.provider_category === 'PRINTER')
                  .map((c) => (
                    <option key={c.connector_id} value={c.connector_id}>
                      {c.provider_name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {step === 5 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Merchant ID</label>
                <input
                  type="text"
                  value={paymentCreds.merchant_id || ''}
                  onChange={(e) => setPaymentCreds({ ...paymentCreds, merchant_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Service ID</label>
                <input
                  type="text"
                  value={paymentCreds.service_id || ''}
                  onChange={(e) => setPaymentCreds({ ...paymentCreds, service_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Secret Key (AES-256-GCM shifrlanadi)</label>
                <input
                  type="password"
                  value={paymentCreds.secret_key || ''}
                  onChange={(e) => setPaymentCreds({ ...paymentCreds, secret_key: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white font-mono"
                />
              </div>
            </div>
          )}

          {step >= 6 && (
            <div className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                Filial: <strong>{branchId}</strong> · Kassa: <strong>{registerId}</strong> · Muhit: <strong>SANDBOX</strong>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={runStepAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                {step === 9 ? <Sparkles className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {busy
                  ? 'Bajarilmoqda...'
                  : step === 6
                  ? 'Barcha ulanishlarni test qilish'
                  : step === 7
                  ? 'Sandbox to‘lov testini bajarish (15,000 so‘m)'
                  : step === 8
                  ? 'Sandbox fiskal chek testini bajarish'
                  : 'Integratsiyalarni faollashtirish'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Orqaga
            </button>
            <button
              type="button"
              disabled={step === 9}
              onClick={() => setStep((s) => Math.min(9, s + 1))}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Keyingi bosqich
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Layers className="w-4 h-4 text-slate-600" />
            Wizard natijalari jurnali
          </div>
          {wizardLog.length === 0 ? (
            <p className="text-xs text-slate-400">
              Bosqich 7–10 da test va faollashtirish natijalari shu yerda ko‘rinadi.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {wizardLog.map((line, i) => (
                <div key={i} className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-100 rounded p-2">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 inline mr-1" />
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
