import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  Branch,
  CashRegister,
  ConnectorManifest,
  IntegrationConfigurationRecord,
  IntegrationCredentialRecord,
  IntegrationEnvironment,
  ProviderCategory,
} from '../../../types';
import { healthStatusTone, icApi } from './IntegrationShared';

interface ConfigSectionProps {
  category: ProviderCategory | 'HARDWARE_GROUP';
  title: string;
  subtitle: string;
  selectedBranchId: string;
  branches: Branch[];
  registers: CashRegister[];
  connectors: ConnectorManifest[];
  configurations: IntegrationConfigurationRecord[];
  isSuperAdmin: boolean;
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const IntegrationCategoryConfigsView: React.FC<ConfigSectionProps> = ({
  category,
  title,
  subtitle,
  selectedBranchId,
  branches,
  registers,
  connectors,
  configurations,
  onRefresh,
  showToast,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const allowedCategories: ProviderCategory[] =
    category === 'HARDWARE_GROUP'
      ? ['PRINTER', 'BARCODE_SCANNER', 'SCALE', 'OTHER_HARDWARE']
      : [category];

  const categoryConnectors = connectors.filter((c) => allowedCategories.includes(c.provider_category));
  const categoryConfigs = configurations.filter((c) => allowedCategories.includes(c.provider_category));

  const [connectorId, setConnectorId] = useState(categoryConnectors[0]?.connector_id || '');
  const [branchId, setBranchId] = useState(
    selectedBranchId !== 'ALL' ? selectedBranchId : branches[0]?.id || 'branch-main'
  );
  const [registerId, setRegisterId] = useState<string>('');
  const [displayName, setDisplayName] = useState('');
  const [environment, setEnvironment] = useState<IntegrationEnvironment>('SANDBOX');
  const [enabled, setEnabled] = useState(true);
  const [configValues, setConfigValues] = useState<Record<string, string | boolean | number>>({});
  const [credValues, setCredValues] = useState<Record<string, string>>({});

  const activeManifest =
    connectors.find((c) => c.connector_id === connectorId) || categoryConnectors[0];

  const branchRegisters = registers.filter((r) => r.branch_id === branchId);

  const openCreateModal = (presetConnectorId?: string) => {
    const chosenId = presetConnectorId || categoryConnectors[0]?.connector_id || '';
    const m = connectors.find((c) => c.connector_id === chosenId) || categoryConnectors[0];
    setEditingId(null);
    setConnectorId(chosenId);
    setBranchId(selectedBranchId !== 'ALL' ? selectedBranchId : branches[0]?.id || 'branch-main');
    setRegisterId('');
    setDisplayName(m?.provider_name || '');
    setEnvironment('SANDBOX');
    setEnabled(true);
    const defaults: Record<string, string | boolean | number> = {};
    m?.configuration_schema.forEach((f) => {
      if (f.default_value !== undefined) defaults[f.key] = f.default_value;
    });
    setConfigValues(defaults);
    setCredValues({});
    setShowModal(true);
  };

  const openEditModal = (cfg: IntegrationConfigurationRecord) => {
    setEditingId(cfg.id);
    setConnectorId(cfg.connector_id);
    setBranchId(cfg.branch_id);
    setRegisterId(cfg.register_id || '');
    setDisplayName(cfg.display_name);
    setEnvironment(cfg.environment);
    setEnabled(cfg.enabled);
    const cleanVals: Record<string, string | boolean | number> = {};
    Object.entries(cfg.config_values || {}).forEach(([k, v]) => {
      if (v !== null) cleanVals[k] = v;
    });
    setConfigValues(cleanVals);
    setCredValues({});
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectorId || !branchId) return;
    setSaving(true);
    try {
      const res = await icApi('/configurations', {
        method: 'POST',
        body: JSON.stringify({
          id: editingId || undefined,
          branch_id: branchId,
          register_id: registerId || null,
          connector_id: connectorId,
          display_name: displayName || activeManifest?.provider_name,
          environment,
          enabled,
          config_values: configValues,
          credentials: Object.keys(credValues).length > 0 ? credValues : undefined,
        }),
      });
      if (!res.ok) {
        showToast(res.data?.error || 'Saqlashda xatolik', 'warning');
        return;
      }
      showToast('Konfiguratsiya saqlandi', 'success');
      setShowModal(false);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (id: string) => {
    setTestingId(id);
    try {
      const res = await icApi(`/configurations/${id}/test-connection`, { method: 'POST' });
      showToast(res.data?.message || (res.ok ? 'Ulanish muvaffaqiyatli' : 'Ulanish xatosi'), res.ok ? 'success' : 'warning');
      onRefresh();
    } finally {
      setTestingId(null);
    }
  };

  const handleSandboxPayment = async (cfg: IntegrationConfigurationRecord) => {
    setTestingId(cfg.id);
    try {
      const endpoint =
        cfg.provider_category === 'FISCAL_PROVIDER'
          ? `/configurations/${cfg.id}/sandbox-fiscal-test`
          : `/configurations/${cfg.id}/sandbox-payment-test`;
      const res = await icApi(endpoint, {
        method: 'POST',
        body: JSON.stringify({ amount: 12000 }),
      });
      if (res.ok) {
        showToast('Sandbox test muvaffaqiyatli bajarildi (haqiqiy amal o‘tkazilmadi)', 'success');
      } else {
        showToast(res.data?.error || 'Sandbox testda xatolik', 'warning');
      }
      onRefresh();
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (cfg: IntegrationConfigurationRecord) => {
    const res = await icApi(`/configurations/${cfg.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Konfiguratsiya o‘chirildi', 'info');
      onRefresh();
    } else {
      showToast(res.data?.error || 'O‘chirib bo‘lmadi', 'warning');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Yangi ulash (No-Code)
        </button>
      </div>

      {categoryConfigs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">Hozircha bu bo‘limda ulanishlar mavjud emas</p>
          <p className="text-xs text-slate-500">
            Kod yozmasdan provayderni ulash uchun “Yangi ulash” tugmasini bosing yoki Shablonlardan foydalaning.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {categoryConfigs.map((cfg) => {
            const m = connectors.find((c) => c.connector_id === cfg.connector_id);
            const isAdpOnly = m?.maturity === 'ADAPTER_INTERFACE_ONLY';
            return (
              <div key={cfg.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{cfg.display_name}</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {cfg.branch_id} · {cfg.register_id || 'Filial darajasida'} · {cfg.environment} ·{' '}
                      <span className="font-mono">{cfg.connector_id}</span>
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${healthStatusTone(
                      cfg.health_status
                    )}`}
                  >
                    {cfg.health_status}
                  </span>
                </div>

                {isAdpOnly && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900">
                    <span className="font-bold">ADAPTER_INTERFACE_ONLY:</span> Haqiqiy qurilma/bank ishlashi uchun rasmiy SDK va sertifikat ulanishi talab qilinadi.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                  <div>
                    <span className="text-[11px] text-slate-400 block">To‘lov usullari</span>
                    <span className="font-medium text-slate-800">
                      {cfg.enabled_payment_methods.length > 0 ? cfg.enabled_payment_methods.join(', ') : 'Qurilma'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Oxirgi tekshiruv / Kechikish</span>
                    <span className="font-mono tabular-nums text-slate-800">
                      {cfg.response_time_ms ? `${cfg.response_time_ms} ms` : 'Tekshirilmagan'}
                    </span>
                  </div>
                </div>

                {cfg.last_error && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                    {cfg.last_error}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={testingId === cfg.id}
                    onClick={() => handleTestConnection(cfg.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingId === cfg.id ? 'animate-spin' : ''}`} />
                    Test Connection
                  </button>

                  {cfg.environment === 'SANDBOX' && m?.capabilities.supports_sandbox && (
                    <button
                      type="button"
                      disabled={testingId === cfg.id}
                      onClick={() => handleSandboxPayment(cfg)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Sandbox Test
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditModal(cfg)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Tahrirlash
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(cfg)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId ? 'Integratsiyani tahrirlash' : 'Yangi integratsiya qo‘shish'}
                </h3>
                <p className="text-xs text-slate-500">Dinamik schema connector manifest asosida yaratiladi</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Yopish
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Provayder / Connector</label>
                <select
                  value={connectorId}
                  disabled={Boolean(editingId)}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setConnectorId(nextId);
                    const m = connectors.find((c) => c.connector_id === nextId);
                    if (m) {
                      setDisplayName(m.provider_name);
                      const defs: Record<string, string | boolean | number> = {};
                      m.configuration_schema.forEach((f) => {
                        if (f.default_value !== undefined) defs[f.key] = f.default_value;
                      });
                      setConfigValues(defs);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  {categoryConnectors.map((c) => (
                    <option key={c.connector_id} value={c.connector_id}>
                      {c.provider_name} ({c.maturity})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Filial (Branch)</label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name || b.id}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kassa (ixtiyoriy)</label>
                <select
                  value={registerId}
                  onChange={(e) => setRegisterId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  <option value="">Filial darajasida (barcha kassalar)</option>
                  {branchRegisters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                  {branchRegisters.length === 0 && <option value="KASSA-01">KASSA-01</option>}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Muhit (Environment)</label>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as IntegrationEnvironment)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  <option value="SANDBOX">SANDBOX (Test muhiti)</option>
                  <option value="PRODUCTION">PRODUCTION (Haqiqiy)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nomi (Display Name)</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 bg-white"
              />
            </div>

            {activeManifest && activeManifest.configuration_schema.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Texnik parametrlar
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeManifest.configuration_schema.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        {field.label_uz} {field.required && <span className="text-rose-600">*</span>}
                      </label>
                      {field.type === 'select' && field.options ? (
                        <select
                          value={String(configValues[field.key] ?? field.default_value ?? '')}
                          onChange={(e) => setConfigValues({ ...configValues, [field.key]: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 bg-white"
                        >
                          {field.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={String(configValues[field.key] ?? '')}
                          onChange={(e) => setConfigValues({ ...configValues, [field.key]: e.target.value })}
                          required={field.required}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 bg-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeManifest && activeManifest.required_credentials.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Maxfiy kalitlar (AES-256-GCM shifrlangan omborga saqlanadi)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeManifest.required_credentials.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        {field.label_uz} {field.required && !editingId && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        type={field.secret ? 'password' : 'text'}
                        placeholder={editingId ? 'O‘zgartirmasangiz bo‘sh qoldiring' : field.placeholder || ''}
                        value={credValues[field.key] || ''}
                        onChange={(e) => setCredValues({ ...credValues, [field.key]: e.target.value })}
                        required={field.required && !editingId}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 bg-white font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Integratsiya darhol faol bo‘lsin
            </label>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface CredentialsManagerProps {
  credentials: IntegrationCredentialRecord[];
  vaultSecurity?: {
    algorithm: string;
    env_key_configured: boolean;
    using_ephemeral_key: boolean;
    pci_guard_active: boolean;
  };
  isSuperAdmin: boolean;
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const CredentialsManagerView: React.FC<CredentialsManagerProps> = ({
  credentials,
  vaultSecurity,
  isSuperAdmin,
  onRefresh,
  showToast,
}) => {
  const [revealedMap, setRevealedMap] = useState<Record<string, Record<string, string>>>({});
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [rotateKeyName, setRotateKeyName] = useState('secret_key');
  const [rotateKeyValue, setRotateKeyValue] = useState('');

  const handleReveal = async (credId: string) => {
    if (revealedMap[credId]) {
      const next = { ...revealedMap };
      delete next[credId];
      setRevealedMap(next);
      return;
    }
    const res = await icApi(`/credentials/${credId}/reveal`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Super Admin vault inspection' }),
    });
    if (!res.ok) {
      showToast(res.data?.error || 'Kalitni ochishga ruxsat yo‘q', 'warning');
      return;
    }
    setRevealedMap({ ...revealedMap, [credId]: res.data.values || {} });
    showToast('Kalit ochildi va audit jurnaliga yozildi', 'info');
  };

  const handleRotate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotatingId || !rotateKeyValue.trim()) return;
    const res = await icApi(`/credentials/${rotatingId}/rotate`, {
      method: 'POST',
      body: JSON.stringify({ values: { [rotateKeyName]: rotateKeyValue.trim() } }),
    });
    if (!res.ok) {
      showToast(res.data?.error || 'Rotate xatosi', 'warning');
      return;
    }
    showToast('Maxfiy kalit muvaffaqiyatli yangilandi (rotated)', 'success');
    setRotatingId(null);
    setRotateKeyValue('');
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Credentials Manager (Shifrlangan Kalitlar Ombori)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {vaultSecurity?.algorithm || 'AES-256-GCM'} · PCI karta ma’lumotlari (PAN/CVV/PIN) saqlash bloklangan · Kalitni ochish faqat Super Admin uchun
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
          <ShieldCheck className="w-4 h-4" />
          {vaultSecurity?.env_key_configured ? 'Master Key (.env) faol' : 'Ephemeral Runtime Key faol'}
        </div>
      </div>

      {credentials.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Saqlangan credential yozuvlari yo‘q. Provayder ulaganda maxfiy kalitlar avtomatik shifrlanib saqlanadi.
        </div>
      ) : (
        <div className="space-y-3">
          {credentials.map((cred) => {
            const revealed = revealedMap[cred.id];
            return (
              <div key={cred.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-slate-600" />
                      <span className="text-sm font-bold text-slate-900">{cred.provider_id.toUpperCase()}</span>
                      <span className="text-xs text-slate-500">
                        · {cred.branch_id} · {cred.environment} · v{cred.key_version}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      ID: {cred.id} · Yangilangan: {cred.updated_at.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => handleReveal(cred.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {revealed ? 'Yashirish' : 'Kalitni ko‘rish'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRotatingId(cred.id);
                        setRotateKeyName(cred.field_names[cred.field_names.length - 1] || 'secret_key');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Rotate Key
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 bg-slate-50 border border-slate-100 rounded-lg p-3">
                  {Object.entries(cred.masked_fields || {}).map(([k, maskedVal]) => (
                    <div key={k} className="text-xs">
                      <span className="text-[11px] text-slate-400 block">{k}</span>
                      <span className="font-mono text-slate-900 break-all">
                        {revealed ? revealed[k] ?? maskedVal : maskedVal}
                      </span>
                    </div>
                  ))}
                </div>

                {!isSuperAdmin && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    Xavfsizlik siyosatiga ko‘ra asl maxfiy qiymatni faqat Super Admin ko‘ra oladi.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {rotatingId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleRotate} className="bg-white border border-slate-200 rounded-xl p-4 w-full max-w-md space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">Kalitni yangilash (Key Rotation)</h3>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Maydon nomi</label>
              <input
                type="text"
                value={rotateKeyName}
                onChange={(e) => setRotateKeyName(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Yangi qiymat</label>
              <input
                type="password"
                value={rotateKeyValue}
                onChange={(e) => setRotateKeyValue(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRotatingId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Yangilash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
