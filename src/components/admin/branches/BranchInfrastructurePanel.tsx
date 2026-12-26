import React, { useCallback, useEffect, useState } from 'react';
import {
  Warehouse,
  MonitorSmartphone,
  Cpu,
  CreditCard,
  Database,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  Play,
  ShieldAlert,
  RotateCcw,
} from 'lucide-react';
import {
  Branch,
  BranchWarehouse,
  CashRegister,
  HardwareDevice,
  HardwareDeviceCategory,
  HardwareTransportType,
  HardwareCommandJob,
  PaymentTerminalTransaction,
  EnterpriseMigrationDryRunReport,
  AdminUser,
} from '../../../types';
import { authService } from '../../../services/authService';

interface Props {
  branches: Branch[];
  initialBranchId?: string;
  adminUser?: AdminUser | null;
  isSuperAdmin?: boolean;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const DEVICE_CATEGORY_LABELS: Array<{ value: HardwareDeviceCategory; label: string }> = [
  { value: 'RECEIPT_PRINTER', label: 'Chek printer (ESC/POS)' },
  { value: 'LABEL_PRINTER', label: 'Etiketka printer (TSPL/ZPL)' },
  { value: 'BARCODE_SCANNER', label: 'Shtrix-kod skaner' },
  { value: 'WEIGHING_SCALE', label: 'Elektron tarozi' },
  { value: 'FISCAL_REGISTER', label: 'Fiskal registrator / OFD' },
  { value: 'BANK_PAYMENT_TERMINAL', label: 'Bank POS terminali' },
  { value: 'CASH_DRAWER', label: 'Pul tortmasi (RJ11)' },
  { value: 'CUSTOMER_DISPLAY', label: 'Mijoz displeyi' },
  { value: 'RFID_READER', label: 'RFID o‘quvchi' },
];

const TRANSPORT_OPTIONS: HardwareTransportType[] = [
  'TCP_IP_LAN',
  'USB',
  'USB_HID',
  'COM_RS232',
  'WIFI',
  'BLE',
];

export const BranchInfrastructurePanel: React.FC<Props> = ({
  branches,
  initialBranchId,
  adminUser,
  isSuperAdmin = false,
  showToast = () => {},
}) => {
  const [subTab, setSubTab] = useState<'registers' | 'hardware' | 'terminals' | 'migration'>('registers');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    initialBranchId || branches[0]?.id || ''
  );
  const [loading, setLoading] = useState(false);

  const [warehouses, setWarehouses] = useState<BranchWarehouse[]>([]);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [devices, setDevices] = useState<HardwareDevice[]>([]);
  const [commands, setCommands] = useState<HardwareCommandJob[]>([]);
  const [healthSummary, setHealthSummary] = useState<any>(null);
  const [terminalAdapters, setTerminalAdapters] = useState<any[]>([]);
  const [terminalReport, setTerminalReport] = useState<{
    timeout_unknown: PaymentTerminalTransaction[];
    paid_no_fiscal: PaymentTerminalTransaction[];
    all_recent: PaymentTerminalTransaction[];
  }>({ timeout_unknown: [], paid_no_fiscal: [], all_recent: [] });
  const [dryRunReport, setDryRunReport] = useState<EnterpriseMigrationDryRunReport | null>(null);
  const [dryRunLoading, setDryRunLoading] = useState(false);

  // Forms
  const [newWarehouseName, setNewWarehouseName] = useState('');
  const [newWarehouseCode, setNewWarehouseCode] = useState('');
  const [newRegisterName, setNewRegisterName] = useState('');
  const [newRegisterCode, setNewRegisterCode] = useState('');
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceCategory, setNewDeviceCategory] = useState<HardwareDeviceCategory>('RECEIPT_PRINTER');
  const [newDeviceTransport, setNewDeviceTransport] = useState<HardwareTransportType>('TCP_IP_LAN');
  const [newDeviceAddress, setNewDeviceAddress] = useState('192.168.1.100');
  const [newDevicePort, setNewDevicePort] = useState('9100');
  const [newDeviceAdapterId, setNewDeviceAdapterId] = useState('');
  const [newDeviceRegisterId, setNewDeviceRegisterId] = useState('');

  useEffect(() => {
    if (!selectedBranchId && branches.length > 0) {
      setSelectedBranchId(initialBranchId || branches[0].id);
    }
  }, [branches, initialBranchId, selectedBranchId]);

  const buildHeaders = useCallback(() => {
    const h = authService.getAdminAuthHeaders();
    if (selectedBranchId) {
      h['X-Branch-Id'] = selectedBranchId;
    }
    return h;
  }, [selectedBranchId]);

  const loadAll = useCallback(async () => {
    if (!selectedBranchId) return;
    setLoading(true);
    try {
      const qs = `?branchId=${encodeURIComponent(selectedBranchId)}`;
      const headers = buildHeaders();
      const [whRes, regRes, hwRes, cmdRes, healthRes, adpRes, recRes] = await Promise.all([
        fetch(`/api/admin/warehouses${qs}`, { credentials: 'include', headers }),
        fetch(`/api/admin/cash-registers${qs}`, { credentials: 'include', headers }),
        fetch(`/api/hardware/devices${qs}`, { credentials: 'include', headers }),
        fetch(`/api/hardware/commands${qs}`, { credentials: 'include', headers }),
        fetch(`/api/hardware/health${qs}`, { credentials: 'include', headers }),
        fetch('/api/terminals/adapters', { credentials: 'include', headers }),
        fetch(`/api/terminals/reconciliation${qs}`, { credentials: 'include', headers }),
      ]);

      if (whRes.ok) {
        const d = await whRes.json();
        setWarehouses(d.warehouses || []);
      }
      if (regRes.ok) {
        const d = await regRes.json();
        setRegisters(d.registers || []);
      }
      if (hwRes.ok) {
        const d = await hwRes.json();
        setDevices(d.devices || []);
      }
      if (cmdRes.ok) {
        const d = await cmdRes.json();
        setCommands(d.commands || []);
      }
      if (healthRes.ok) {
        const d = await healthRes.json();
        setHealthSummary(d);
      }
      if (adpRes.ok) {
        const d = await adpRes.json();
        setTerminalAdapters(d.adapters || []);
      }
      if (recRes.ok) {
        const d = await recRes.json();
        setTerminalReport({
          timeout_unknown: d.timeout_unknown || [],
          paid_no_fiscal: d.paid_no_fiscal || [],
          all_recent: d.all_recent || [],
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Infratuzilma ma’lumotlarini yuklashda xatolik', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, buildHeaders, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId || !newWarehouseName.trim()) return;
    const res = await fetch('/api/admin/warehouses', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        branchId: selectedBranchId,
        name: newWarehouseName.trim(),
        code: newWarehouseCode.trim() || undefined,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.success) {
      showToast(d.error || 'Ombor yaratishda xatolik', 'error');
      return;
    }
    setNewWarehouseName('');
    setNewWarehouseCode('');
    showToast('Ombor qo‘shildi', 'success');
    loadAll();
  };

  const handleCreateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId || !newRegisterName.trim()) return;
    const res = await fetch('/api/admin/cash-registers', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        branchId: selectedBranchId,
        name: newRegisterName.trim(),
        code: newRegisterCode.trim() || undefined,
        warehouse_id: warehouses[0]?.id,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.success) {
      showToast(d.error || 'Kassa yaratishda xatolik', 'error');
      return;
    }
    setNewRegisterName('');
    setNewRegisterCode('');
    showToast('Kassa muvaffaqiyatli qo‘shildi', 'success');
    loadAll();
  };

  const handleDeleteRegister = async (id: string) => {
    const res = await fetch(`/api/admin/cash-registers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: buildHeaders(),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast('Kassa o‘chirildi', 'info');
      loadAll();
    } else {
      showToast(d.error || 'Kassani o‘chirishda xatolik', 'error');
    }
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId || !newDeviceName.trim()) return;
    const res = await fetch('/api/hardware/devices', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        branchId: selectedBranchId,
        register_id: newDeviceRegisterId || null,
        name: newDeviceName.trim(),
        category: newDeviceCategory,
        transport: newDeviceTransport,
        address: newDeviceAddress.trim() || undefined,
        port: newDevicePort ? Number(newDevicePort) : undefined,
        adapter_id: newDeviceAdapterId.trim() || undefined,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.success) {
      showToast(d.error || 'Qurilmani saqlashda xatolik', 'error');
      return;
    }
    setNewDeviceName('');
    showToast('Qurilma ro‘yxatga olindi (UNVERIFIED)', 'success');
    loadAll();
  };

  const handleQueueTestPing = async (device: HardwareDevice) => {
    const res = await fetch('/api/hardware/commands', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        branchId: device.branch_id,
        deviceId: device.id,
        commandType: 'HEALTH_PING',
        payload: { source: 'admin_test', requestedBy: adminUser?.name || 'Admin' },
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast(`Navbatga qo‘shildi (${d.job?.id})`, 'success');
      loadAll();
    } else {
      showToast(d.error || 'Buyruq yuborishda xatolik', 'error');
    }
  };

  const handleDeleteDevice = async (id: string) => {
    const res = await fetch(`/api/hardware/devices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: buildHeaders(),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast('Qurilma o‘chirildi', 'info');
      loadAll();
    } else {
      showToast(d.error || 'O‘chirishda xatolik', 'error');
    }
  };

  const handleTerminalStatusCheck = async (tx: PaymentTerminalTransaction) => {
    const res = await fetch(`/api/terminals/transactions/${encodeURIComponent(tx.id)}/status-check`, {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({ branchId: tx.branch_id }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast(`Holat yangilandi: ${d.transaction?.status}`, 'success');
      loadAll();
    } else {
      showToast(d.error || 'Status tekshiruvida xatolik', 'error');
    }
  };

  const handleRetryFiscal = async (tx: PaymentTerminalTransaction) => {
    const res = await fetch(`/api/terminals/transactions/${encodeURIComponent(tx.id)}/retry-fiscal`, {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({ branchId: tx.branch_id }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast(`Fiskal chek tiklandi (${d.transaction?.fiscal_receipt_id})`, 'success');
      loadAll();
    } else {
      showToast(d.error || 'Fiskalizatsiya tiklanmadi', 'error');
    }
  };

  const handleRunMigrationDryRun = async () => {
    setDryRunLoading(true);
    try {
      const res = await fetch('/api/admin/migrations/dry-run', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        setDryRunReport(d.report);
        showToast('Dry-run tekshiruvi tugadi (DBga o‘zgartirish kiritilmadi)', 'info');
      } else {
        showToast(d.error || 'Dry-run xatoligi', 'error');
      }
    } finally {
      setDryRunLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Branch Selector */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-base text-stone-900 dark:text-stone-100">
            Filial Omborlari, Kassalar, Qurilmalar va Terminallar
          </h3>
          <p className="text-xs text-stone-500">
            Har bir kassa, ombor va terminal faqat tanlangan filial doirasida qat’iy izolyatsiya qilingan.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code || b.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('registers')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            subTab === 'registers' ? 'bg-red-600 text-white' : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
          }`}
        >
          <Warehouse className="w-4 h-4" />
          Ombor & Kassalar ({warehouses.length} / {registers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('hardware')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            subTab === 'hardware' ? 'bg-red-600 text-white' : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
          }`}
        >
          <Cpu className="w-4 h-4" />
          Qurilmalar ({devices.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('terminals')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            subTab === 'terminals' ? 'bg-red-600 text-white' : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          Bank Terminallari ({terminalReport.paid_no_fiscal.length + terminalReport.timeout_unknown.length} muammo)
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('migration')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'migration' ? 'bg-red-600 text-white' : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            <Database className="w-4 h-4" />
            Migratsiya Dry-Run
          </button>
        )}
      </div>

      {/* SUBTAB 1: WAREHOUSES & REGISTERS */}
      {subTab === 'registers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Warehouses */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 space-y-3">
            <h4 className="font-bold text-sm flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-red-600" />
              Filial omborlari
            </h4>
            <form onSubmit={handleCreateWarehouse} className="flex gap-2">
              <input
                type="text"
                placeholder="Ombor nomi (masalan: Asosiy ombor)"
                value={newWarehouseName}
                onChange={(e) => setNewWarehouseName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
              />
              <input
                type="text"
                placeholder="Kod"
                value={newWarehouseCode}
                onChange={(e) => setNewWarehouseCode(e.target.value)}
                className="w-24 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Qo‘shish
              </button>
            </form>
            <div className="space-y-2">
              {warehouses.length === 0 ? (
                <p className="text-xs text-stone-400 py-3">Ushbu filial uchun alohida ombor yozuvi hali yaratilmagan.</p>
              ) : (
                warehouses.map((w) => (
                  <div key={w.id} className="p-3 rounded-2xl border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold">{w.name}</div>
                      <div className="text-[11px] text-stone-500 font-mono">{w.code} • ID: {w.id}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                      {w.is_primary ? 'ASOSIY' : w.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cash Registers */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 space-y-3">
            <h4 className="font-bold text-sm flex items-center gap-2">
              <MonitorSmartphone className="w-4 h-4 text-red-600" />
              Kassa apparatlari (POS Registers)
            </h4>
            <form onSubmit={handleCreateRegister} className="flex gap-2">
              <input
                type="text"
                placeholder="Kassa nomi (masalan: Kassa №2)"
                value={newRegisterName}
                onChange={(e) => setNewRegisterName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
              />
              <input
                type="text"
                placeholder="Kod"
                value={newRegisterCode}
                onChange={(e) => setNewRegisterCode(e.target.value)}
                className="w-24 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Qo‘shish
              </button>
            </form>
            <div className="space-y-2">
              {registers.length === 0 ? (
                <p className="text-xs text-stone-400 py-3">Kassalar ro‘yxati bo‘sh.</p>
              ) : (
                registers.map((r) => (
                  <div key={r.id} className="p-3 rounded-2xl border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold">{r.name}</div>
                      <div className="text-[11px] text-stone-500 font-mono">Kod: {r.code} • ID: {r.id}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                        {r.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteRegister(r.id)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: HARDWARE DEVICES & HEALTH */}
      {subTab === 'hardware' && (
        <div className="space-y-4">
          {healthSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                <div className="text-stone-500">Jami qurilma</div>
                <div className="text-lg font-black">{healthSummary.total_devices}</div>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                <div className="text-emerald-600 font-semibold">Online</div>
                <div className="text-lg font-black text-emerald-600">{healthSummary.online}</div>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                <div className="text-amber-600 font-semibold">Unverified (Tekshirilmagan)</div>
                <div className="text-lg font-black text-amber-600">{healthSummary.unverified}</div>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                <div className="text-rose-600 font-semibold">Offline / Xato</div>
                <div className="text-lg font-black text-rose-600">{(healthSummary.offline || 0) + (healthSummary.error || 0)}</div>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3">
                <div className="text-stone-500">Navbatdagi buyruqlar</div>
                <div className="text-lg font-black">{healthSummary.queued_commands}</div>
              </div>
            </div>
          )}

          <form onSubmit={handleCreateDevice} className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <input
              type="text"
              placeholder="Qurilma nomi"
              value={newDeviceName}
              onChange={(e) => setNewDeviceName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            />
            <select
              value={newDeviceCategory}
              onChange={(e) => setNewDeviceCategory(e.target.value as HardwareDeviceCategory)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            >
              {DEVICE_CATEGORY_LABELS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
            <select
              value={newDeviceTransport}
              onChange={(e) => setNewDeviceTransport(e.target.value as HardwareTransportType)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            >
              {TRANSPORT_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="IP / COM / USB path"
              value={newDeviceAddress}
              onChange={(e) => setNewDeviceAddress(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            />
            <select
              value={newDeviceRegisterId}
              onChange={(e) => setNewDeviceRegisterId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            >
              <option value="">Barcha kassalar (Filial)</option>
              {registers.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Qurilma qo‘shish
            </button>
          </form>

          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 space-y-2.5">
            {devices.length === 0 ? (
              <p className="text-xs text-stone-400 py-4 text-center">Bu filialda ro‘yxatga olingan qurilma yo‘q.</p>
            ) : (
              devices.map((d) => (
                <div key={d.id} className="p-3 rounded-2xl border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      {d.status === 'ONLINE' ? <Wifi className="w-4 h-4 text-emerald-500" /> : <WifiOff className="w-4 h-4 text-amber-500" />}
                      <span className="font-bold">{d.name}</span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-200 dark:bg-stone-700 text-[10px] font-mono">{d.category}</span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-mono">{d.transport}</span>
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      Adapter: {d.adapter_id} • Holat: <strong>{d.status}</strong> ({d.integration_maturity})
                      {d.address ? ` • Manzil: ${d.address}${d.port ? `:${d.port}` : ''}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQueueTestPing(d)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> Ping navbat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDevice(d.id)}
                      className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}

            {commands.length > 0 && (
              <div className="pt-3 border-t border-stone-200 dark:border-stone-800">
                <h5 className="text-xs font-bold text-stone-500 mb-2">Oxirgi buyruqlar navbati ({commands.length})</h5>
                <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                  {commands.slice(0, 15).map((cmd) => (
                    <div key={cmd.id} className="flex items-center justify-between p-2 rounded-xl bg-stone-100 dark:bg-stone-800 font-mono">
                      <span>{cmd.command_type} • {cmd.device_id}</span>
                      <span className="font-bold">{cmd.status} (urinish: {cmd.attempts})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: BANK TERMINALS & RECONCILIATION */}
      {subTab === 'terminals' && (
        <div className="space-y-4">
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <strong>Real Bank Terminal Ogohlantirishi:</strong> Haqiqiy SQB / UzCard / Humo terminallari faqat Windows Local Agent va rasmiy bank ECR/ARCUS2 SDK ulanganidan keyin jonli to‘lov qabul qiladi. Tizim karta PAN/CVV/Track2 ma’lumotlarini mutlaqo saqlamaydi.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {terminalAdapters.map((adp) => (
              <div key={adp.provider_id} className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3.5 text-xs flex items-center justify-between">
                <div>
                  <div className="font-bold">{adp.display_name}</div>
                  <div className="text-[11px] text-stone-500 font-mono">{adp.provider_id} • {(adp.supported_transports || []).join(', ')}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  adp.requires_official_sdk_and_device ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                }`}>
                  {adp.requires_official_sdk_and_device ? 'UNVERIFIED SDK' : 'TEST READY'}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 space-y-3">
            <h4 className="font-bold text-sm">Muammoli Terminal Tranzaksiyalari (TIMEOUT_UNKNOWN / PAID_NO_FISCAL)</h4>
            {terminalReport.timeout_unknown.length === 0 && terminalReport.paid_no_fiscal.length === 0 ? (
              <p className="text-xs text-emerald-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Hozircha hal qilinmagan terminal tranzaksiyalari yo‘q.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {[...terminalReport.timeout_unknown, ...terminalReport.paid_no_fiscal].map((tx) => (
                  <div key={tx.id} className="p-3 rounded-2xl border border-amber-200 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">
                        {tx.provider_id} • {tx.amount.toLocaleString()} UZS — <span className="text-rose-700">{tx.status}</span>
                      </div>
                      <div className="text-[11px] text-stone-500 font-mono">
                        ID: {tx.id} • Kassa: {tx.register_id} • RRN: {tx.external_rrn || '-'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {tx.status === 'TIMEOUT_UNKNOWN' && (
                        <button
                          type="button"
                          onClick={() => handleTerminalStatusCheck(tx)}
                          className="px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Status-Check
                        </button>
                      )}
                      {tx.status === 'PAID_NO_FISCAL' && (
                        <button
                          type="button"
                          onClick={() => handleRetryFiscal(tx)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Fiskal chekni tiklash
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: MIGRATION DRY-RUN */}
      {subTab === 'migration' && isSuperAdmin && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-sm">Enterprise Ko‘p Filialli Migratsiya (Faqat Read-Only Dry-Run Tekshiruvi)</h4>
              <p className="text-xs text-stone-500">
                Ushbu tugma ma’lumotlar bazasini o‘zgartirmaydi — faqat yetishmayotgan ombor/kassa va noaniq eski yozuvlarni hisoblab beradi.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunMigrationDryRun}
              disabled={dryRunLoading}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              {dryRunLoading ? 'Tekshirilmoqda...' : 'Dry-Run tekshiruvini boshlash'}
            </button>
          </div>

          {dryRunReport && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <div className="text-stone-500">Skaner qilingan yozuvlar</div>
                <div className="text-lg font-black">{dryRunReport.records_scanned}</div>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <div className="text-stone-500">Yaratiladigan omborlar</div>
                <div className="text-lg font-black text-blue-600">{dryRunReport.warehouses_to_create}</div>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <div className="text-stone-500">Yaratiladigan kassalar</div>
                <div className="text-lg font-black text-emerald-600">{dryRunReport.registers_to_create}</div>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <div className="text-stone-500">Reconciliation navbatiga tushadigan</div>
                <div className="text-lg font-black text-amber-600">{dryRunReport.ambiguous_records_requiring_review}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
