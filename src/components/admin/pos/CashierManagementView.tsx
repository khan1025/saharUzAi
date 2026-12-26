import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Lock,
  KeyRound,
  Store,
  Monitor,
  CheckCircle2,
  AlertCircle,
  Clock,
  Shield,
  Edit2,
  Trash2,
  RefreshCw,
  Search,
  Receipt,
  Eye,
} from 'lucide-react';
import { AdminUser, PosShift } from '../../../types';
import { haptic } from '../../../utils/haptic';
import { authService, safeParseJson } from '../../../services/authService';

interface CashierManagementViewProps {
  onOpenPos?: () => void;
}

export const CashierManagementView: React.FC<CashierManagementViewProps> = ({ onOpenPos }) => {
  const [cashiers, setCashiers] = useState<AdminUser[]>([]);
  const [shifts, setShifts] = useState<PosShift[]>([]);
  const [activeTab, setActiveTab] = useState<'CASHIERS' | 'SHIFTS'>('CASHIERS');
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCashier, setEditingCashier] = useState<AdminUser | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [branch, setBranch] = useState('Bosh do‘kon (Chirchiq)');
  const [registerId, setRegisterId] = useState('KASSA-01');
  const [pin, setPin] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchCashiersAndShifts = async () => {
    setIsLoading(true);
    try {
      const headers = authService.getAdminAuthHeaders();
      const [cashRes, shiftRes] = await Promise.all([
        fetch('/api/pos/cashiers', { credentials: 'include', headers }),
        fetch('/api/pos/shifts', { credentials: 'include', headers }),
      ]);
      const [cashParsed, shiftParsed] = await Promise.all([
        safeParseJson(cashRes),
        safeParseJson(shiftRes),
      ]);
      const cashData = cashParsed.data;
      const shiftData = shiftParsed.data;

      if (cashData?.success && Array.isArray(cashData.cashiers)) {
        setCashiers(cashData.cashiers);
      }
      if (shiftData?.success && Array.isArray(shiftData.shifts)) {
        setShifts(shiftData.shifts);
      }
    } catch (e) {
      console.warn('Failed to fetch cashiers:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCashiersAndShifts();
  }, []);

  const handleOpenCreate = () => {
    setEditingCashier(null);
    setName('');
    setUsername('');
    setPhone('+998 ');
    setBranch('Bosh do‘kon (Chirchiq)');
    setRegisterId('KASSA-01');
    setPin('1234');
    setIsActive(true);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: AdminUser) => {
    setEditingCashier(c);
    setName(c.name || '');
    setUsername(c.username || '');
    setPhone(c.phone || '+998 ');
    setBranch(c.branch || 'Bosh do‘kon (Chirchiq)');
    setRegisterId(c.pos_register_id || 'KASSA-01');
    setPin('');
    setIsActive(c.is_active !== false);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleSaveCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      setErrorMsg('Ism va login kiritilishi shart');
      return;
    }

    try {
      const res = await fetch('/api/pos/cashiers', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
        body: JSON.stringify({
          id: editingCashier ? editingCashier.id : undefined,
          name: name.trim(),
          username: username.trim().toLowerCase(),
          phone: phone.trim(),
          branch,
          pos_register_id: registerId,
          pin: pin.trim() || undefined,
          is_active: isActive,
        }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Saqlashda xatolik');
        return;
      }

      setSuccessMsg('Kassir ma’lumotlari muvaffaqiyatli saqlandi!');
      setIsModalOpen(false);
      fetchCashiersAndShifts();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (e: any) {
      setErrorMsg(e.message || 'Tarmoq xatosi');
    }
  };

  const filteredCashiers = cashiers.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-4 sm:p-6 space-y-6 bg-slate-900 text-slate-100 rounded-2xl min-h-full font-sans">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
            <Users className="w-6 h-6 text-red-500" />
            <span>Kassirlar va Kassa Smenalari Boshqaruvi</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Supermarket kassirlarini ro‘yxatga olish, PIN-kodlarini boshqarish va Z-Hisobotlar auditi
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenPos && (
            <button
              type="button"
              onClick={onOpenPos}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-2 shadow-md cursor-pointer"
            >
              <Store className="w-4 h-4" />
              <span>🖥️ Universal POS</span>
            </button>
          )}
          <button
            type="button"
            onClick={fetchCashiersAndShifts}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-red-600/30 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Yangi Kassir Qo‘shish</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('CASHIERS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'CASHIERS'
              ? 'bg-red-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Kassirlar Ro‘yxati ({cashiers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('SHIFTS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'SHIFTS'
              ? 'bg-red-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Smenalar Tarixi & Z-Hisobotlar ({shifts.length})</span>
        </button>
      </div>

      {/* ================= TAB 1: CASHIERS LIST ================= */}
      {activeTab === 'CASHIERS' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Kassir ismi yoki login bo‘yicha..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCashiers.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3 hover:border-slate-700 transition-all"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-red-600/20 text-red-400 border border-red-500/30 flex items-center justify-center font-bold text-sm">
                      {c.name.charAt(0)}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white">{c.name}</h4>
                      <span className="text-xs text-slate-400">@{c.username}</span>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase ${
                      c.is_active !== false
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    {c.is_active !== false ? 'Faol' : 'Nofaol'}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-400 font-mono">
                  <div className="flex justify-between">
                    <span>Filial:</span>
                    <span className="text-slate-200">{c.branch || 'Bosh do‘kon'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Kassa ID:</span>
                    <span className="text-emerald-400 font-bold">{c.pos_register_id || 'KASSA-01'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>PIN-kod:</span>
                    <span className="text-slate-300">•••• (O‘rnatilgan)</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(c)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Tahrirlash</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 2: SHIFTS & Z-REPORTS ================= */}
      {activeTab === 'SHIFTS' && (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                <tr>
                  <th className="p-3">Smena #</th>
                  <th className="p-3">Sana / Vaqt</th>
                  <th className="p-3">Kassir</th>
                  <th className="p-3">Filial / Kassa</th>
                  <th className="p-3">Boshlang‘ich</th>
                  <th className="p-3">Jami Savdo</th>
                  <th className="p-3">Kutilgan Naqd</th>
                  <th className="p-3">Haqiqiy Naqd</th>
                  <th className="p-3">Farq</th>
                  <th className="p-3">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {shifts.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40">
                    <td className="p-3 font-bold text-white">{s.shift_number}</td>
                    <td className="p-3 text-slate-400">
                      {s.business_date} {new Date(s.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="p-3 text-white font-sans font-bold">{s.cashier_name}</td>
                    <td className="p-3 text-slate-300">
                      {s.branch} ({s.register_id})
                    </td>
                    <td className="p-3">{s.opening_cash.toLocaleString()}</td>
                    <td className="p-3 text-emerald-400 font-bold">
                      {s.total_sales.toLocaleString()}
                    </td>
                    <td className="p-3">{s.expected_cash.toLocaleString()}</td>
                    <td className="p-3 font-bold text-white">
                      {s.actual_cash !== undefined ? s.actual_cash.toLocaleString() : '—'}
                    </td>
                    <td className="p-3 font-bold">
                      {s.discrepancy !== undefined ? (
                        s.discrepancy === 0 ? (
                          <span className="text-emerald-400">0</span>
                        ) : s.discrepancy < 0 ? (
                          <span className="text-rose-400">{s.discrepancy.toLocaleString()}</span>
                        ) : (
                          <span className="text-amber-400">+{s.discrepancy.toLocaleString()}</span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase ${
                          s.status === 'OPEN'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {shifts.length === 0 && (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-500 font-sans">
                      Hozircha smenalar yozilmagan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Cashier */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="font-bold text-base text-white">
                {editingCashier ? 'Kassirni Tahrirlash' : 'Yangi Kassir Qo‘shish'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-500/20 border border-rose-500/40 rounded-xl text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSaveCashier} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  Kassir F.I.Sh:
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Nilufar Karimova"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  Login (Username):
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="kassir3"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  Telefon:
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    Filial:
                  </label>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="Bosh do‘kon (Chirchiq)">Bosh do‘kon</option>
                    <option value="Chilonzor filiali">Chilonzor</option>
                    <option value="Yunusobod filiali">Yunusobod</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    Kassa ID:
                  </label>
                  <input
                    type="text"
                    value={registerId}
                    onChange={(e) => setRegisterId(e.target.value)}
                    placeholder="KASSA-01"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  4-Xonali PIN-Kod:
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder={editingCashier ? 'O‘zgartirish uchun yangi PIN kiriting' : '1234'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-center tracking-widest text-sm"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-2">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-red-600 focus:ring-0 bg-slate-950 border-slate-700"
                />
                <span className="text-slate-300">Akkaunt faol (tizimga kirishga ruxsat)</span>
              </label>

              <div className="pt-3 flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
