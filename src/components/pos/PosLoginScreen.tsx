import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  Store,
  Monitor,
  Delete,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  Eye,
  EyeOff,
  Users,
  RefreshCw,
} from 'lucide-react';
import { posAudio } from './posAudio';
import { safeParseJson } from '../../services/authService';
import type { PosEmployeePublic, PosEmployeeSession } from '../../types';

export interface PosCashierUser {
  id: string;
  employee_id?: string;
  name: string;
  username: string;
  role: string;
  position?: string;
  branch_id?: string;
  branch: string;
  branch_address?: string;
  pos_register_id: string;
  session_id?: string;
  permissions?: PosEmployeePublic['permissions'];
}

interface BranchOption {
  id: string;
  name: string;
  address?: string;
  code?: string;
  registers?: string[];
}

interface PublicPosEmployeeCard {
  employee_id: string;
  full_name: string;
  position: string;
  role: string;
  branch_id: string;
  branch_name: string;
  assigned_registers: string[];
  avatar?: string;
}

interface PosLoginScreenProps {
  initialBranchId?: string;
  isSuperAdmin?: boolean;
  isAdminStaff?: boolean;
  onOpenEmployeeManagement?: () => void;
  onLoginSuccess: (
    cashier: PosCashierUser,
    token: string,
    branch: string,
    registerId: string,
    session?: Omit<PosEmployeeSession, 'session_token_hash'>,
    employee?: PosEmployeePublic
  ) => void;
  onExit: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  MANAGER: 'Menejer',
  SENIOR_CASHIER: 'Katta kassir',
  CASHIER: 'Kassir',
};

export const PosLoginScreen: React.FC<PosLoginScreenProps> = ({
  initialBranchId,
  isSuperAdmin = false,
  onOpenEmployeeManagement,
  onLoginSuccess,
  onExit,
}) => {
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(initialBranchId || '');
  const [employees, setEmployees] = useState<PublicPosEmployeeCard[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [registerId, setRegisterId] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [isListLoading, setIsListLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);

  const fetchBranchEmployees = useCallback(async (branchIdToQuery?: string) => {
    setIsListLoading(true);
    setErrorMsg('');
    try {
      const qs = branchIdToQuery ? `?branchId=${encodeURIComponent(branchIdToQuery)}` : '';
      const res = await fetch(`/api/pos/employees/public-list${qs}`, {
        credentials: 'include',
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success) {
        const branchList: BranchOption[] = Array.isArray(data.branches) ? data.branches : [];
        const rawEmpList: PublicPosEmployeeCard[] = Array.isArray(data.employees) ? data.employees : [];
        // Defensive deduplication by employee_id
        const dedupMap = new Map<string, PublicPosEmployeeCard>();
        for (const emp of rawEmpList) {
          if (emp && emp.employee_id && !dedupMap.has(emp.employee_id)) {
            dedupMap.set(emp.employee_id, emp);
          }
        }
        const empList = Array.from(dedupMap.values());

        setBranches(branchList);
        const resolvedBr = branchIdToQuery || data.branch_id || branchList[0]?.id || '';
        setSelectedBranchId(resolvedBr);
        setEmployees(empList);

        const activeBranchObj = branchList.find((b) => b.id === resolvedBr) || branchList[0] || null;
        const branchRegs = Array.isArray(activeBranchObj?.registers)
          ? activeBranchObj.registers.map((r) => String(r || '').trim()).filter(Boolean)
          : [];

        if (empList.length > 0) {
          setSelectedEmployeeId((prev) =>
            empList.some((e) => e.employee_id === prev) ? prev : empList[0].employee_id
          );
          const firstEmp = empList[0];
          const empRegs = Array.isArray(firstEmp.assigned_registers)
            ? firstEmp.assigned_registers.map((r) => String(r || '').trim()).filter(Boolean)
            : [];
          const realRegs = empRegs.length > 0 ? empRegs : branchRegs;
          setRegisterId((prev) => (prev && realRegs.includes(prev) ? prev : realRegs[0] || ''));
        } else {
          setSelectedEmployeeId('');
          setRegisterId(branchRegs[0] || '');
        }
      } else {
        console.error('[PosLoginScreen] /api/pos/employees/public-list failed:', res.status, data?.error);
        setErrorMsg(data?.error || `Xodimlar ro‘yxatini yuklab bo‘lmadi (HTTP ${res.status})`);
      }
    } catch (err) {
      console.error('[PosLoginScreen] Network error fetching branch employees:', err);
      setErrorMsg('Server bilan aloqa o‘rnatib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setIsListLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBranchEmployees(initialBranchId || undefined);
  }, [initialBranchId, fetchBranchEmployees]);

  // Countdown timer for server-enforced 5-minute PIN lockout
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const selectedEmployee = employees.find((e) => e.employee_id === selectedEmployeeId) || null;
  const selectedBranch = branches.find((b) => b.id === selectedBranchId) || branches[0] || null;
  const registerOptions = Array.from(
    new Set(
      [
        ...(Array.isArray(selectedEmployee?.assigned_registers) ? selectedEmployee.assigned_registers : []),
        ...(Array.isArray(selectedBranch?.registers) ? selectedBranch.registers : []),
      ]
        .map((r) => String(r || '').trim())
        .filter(Boolean)
    )
  );

  const handleLoginSubmit = useCallback(async () => {
    if (lockoutSeconds > 0 || isSubmitting) return;
    if (!selectedEmployeeId) {
      setErrorMsg('Avval ro‘yxatdan o‘z xodim akkauntingizni tanlang');
      posAudio.playError();
      return;
    }
    if (pin.length < 4) {
      setErrorMsg('PIN-kod 4 dan 6 tagacha raqamdan iborat bo‘lishi kerak');
      posAudio.playError();
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/pos/employee-auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: selectedEmployeeId,
          branch_id: selectedBranchId,
          register_id: registerId,
          pin,
        }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success || !data.session || !data.employee) {
        posAudio.playError();
        if (typeof data?.retry_after_seconds === 'number' && data.retry_after_seconds > 0) {
          setLockoutSeconds(data.retry_after_seconds);
        }
        setErrorMsg(data?.error || 'Noto‘g‘ri PIN-kod');
        setPin('');
        return;
      }

      posAudio.playPaymentSuccess();
      const emp: PosEmployeePublic = data.employee;
      const sess: Omit<PosEmployeeSession, 'session_token_hash'> = data.session;
      const mappedCashier: PosCashierUser = {
        id: emp.employee_id,
        employee_id: emp.employee_id,
        name: sess.employee_name_snapshot || emp.full_name,
        username: emp.phone_number || emp.employee_id,
        role: emp.role === 'SUPER_ADMIN' ? 'super_admin' : emp.role === 'MANAGER' ? 'admin' : 'cashier',
        position: emp.position,
        branch_id: sess.branch_id,
        branch: sess.branch_name_snapshot || selectedBranch?.name || 'SAHAR.UZ',
        branch_address: sess.branch_address_snapshot || selectedBranch?.address || '',
        pos_register_id: sess.register_id || registerId,
        session_id: sess.session_id,
        permissions: emp.permissions,
      };
      onLoginSuccess(mappedCashier, data.token || '', mappedCashier.branch, mappedCashier.pos_register_id, sess, emp);
    } catch {
      posAudio.playError();
      setErrorMsg('Server bilan ulanishda xatolik. Qayta urinib ko‘ring.');
    } finally {
      setIsSubmitting(false);
    }
  }, [lockoutSeconds, isSubmitting, selectedEmployeeId, selectedBranchId, registerId, pin, selectedBranch, onLoginSuccess]);

  // Physical keyboard support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (lockoutSeconds > 0 || !selectedEmployeeId) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key >= '0' && e.key <= '9') {
        if (pin.length < 6) {
          setPin((prev) => prev + e.key);
          setErrorMsg('');
        }
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
        setErrorMsg('');
      } else if (e.key === 'Enter') {
        if (pin.length >= 4) {
          handleLoginSubmit();
        }
      } else if (e.key === 'Escape') {
        setPin('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, lockoutSeconds, selectedEmployeeId, handleLoginSubmit]);

  const handleNumpadPress = (num: string) => {
    if (lockoutSeconds > 0 || isSubmitting || !selectedEmployeeId) return;
    if (pin.length < 6) {
      setPin((prev) => prev + num);
      setErrorMsg('');
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s} soniya`;
  };

  return (
    <div className="pos-dark-scope fixed inset-0 z-50 bg-[#0B1120] text-slate-100 flex flex-col justify-between overflow-y-auto select-none font-sans">
      {/* Top Header Bar */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/70 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-red-600 to-rose-500 flex items-center justify-center shadow-lg shadow-red-600/30">
            <Store className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-heading font-black text-lg tracking-tight text-white">SAHAR.UZ</span>
              <span className="bg-red-500/20 text-red-400 border border-red-500/30 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider">
                KASSA POS
              </span>
            </div>
            <p className="text-xs text-slate-400">Shaxsiy xodim autentifikatsiyasi (PIN-kod himoyasi)</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer border border-slate-700"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Chiqish</span>
        </button>
      </header>

      {/* Main Login Workspace */}
      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Branch, Register & Authorized Active Employees */}
          <div className="lg:col-span-6 space-y-4 bg-slate-900/85 border border-slate-800 p-5 sm:p-6 rounded-3xl shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-emerald-400" />
                  Kassaga kirish
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Filialni tanlang, o‘z profilingizni bosing va shaxsiy PIN-kodingizni kiriting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchBranchEmployees(selectedBranchId)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                title="Ro‘yxatni yangilash"
              >
                <RefreshCw className={`w-4 h-4 ${isListLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Branch and Register Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#CBD5E1] mb-1.5">
                  Filial
                </label>
                <div className="relative">
                  <select
                    value={selectedBranchId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedBranchId(nextId);
                      setPin('');
                      setErrorMsg('');
                      fetchBranchEmployees(nextId);
                    }}
                    className={`pos-dark-select ${!selectedBranchId ? 'pos-dark-select--placeholder' : ''} w-full appearance-none bg-slate-800/90 hover:bg-slate-800 hover:border-slate-500 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-white focus:outline-hidden focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:bg-slate-800 transition-colors pr-8 cursor-pointer`}
                  >
                    {branches.length === 0 ? (
                      <option value="" className="bg-slate-900 text-[#CBD5E1]">
                        Filiallar yuklanmoqda...
                      </option>
                    ) : (
                      branches.map((b) => (
                        <option key={b.id} value={b.id} className="bg-slate-900 text-white">
                          {b.name}
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#CBD5E1] absolute right-2.5 top-3 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#CBD5E1] mb-1.5">
                  Kassa raqami
                </label>
                <div className="relative">
                  <select
                    value={registerId}
                    onChange={(e) => setRegisterId(e.target.value)}
                    disabled={registerOptions.length === 0}
                    className={`pos-dark-select ${!registerId || registerOptions.length === 0 ? 'pos-dark-select--placeholder' : ''} w-full appearance-none bg-slate-800/90 hover:bg-slate-800 hover:border-slate-500 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-white focus:outline-hidden focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:bg-slate-800 transition-colors pr-8 cursor-pointer disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed`}
                  >
                    {registerOptions.length === 0 ? (
                      <option value="" className="bg-slate-900 text-[#CBD5E1]">
                        Kassa biriktirilmagan
                      </option>
                    ) : (
                      registerOptions.map((reg) => (
                        <option key={reg} value={reg} className="bg-slate-900 text-white">
                          {reg}
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#CBD5E1] absolute right-2.5 top-3 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Active Branch Employees List */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-semibold uppercase text-slate-400">
                  Faol xodimlar ({employees.length})
                </label>
                {selectedBranch?.address && (
                  <span className="text-[10px] text-slate-500 truncate max-w-[60%]">
                    {selectedBranch.address}
                  </span>
                )}
              </div>

              {isListLoading ? (
                <div className="py-10 flex flex-col items-center justify-center text-slate-400 gap-2 bg-slate-800/40 rounded-2xl border border-slate-800">
                  <div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs">Xodimlar ro‘yxati yuklanmoqda...</span>
                </div>
              ) : employees.length === 0 ? (
                <div className="p-5 bg-slate-800/50 border border-slate-700/70 rounded-2xl text-center space-y-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white leading-relaxed">
                      Hozircha ushbu filialga kassir tayinlanmagan. Iltimos, Super Admin bilan bog‘laning.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fetchBranchEmployees(selectedBranchId || undefined)}
                      className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer transition-all inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Qayta urinish</span>
                    </button>
                    {isSuperAdmin && onOpenEmployeeManagement && (
                      <button
                        type="button"
                        onClick={onOpenEmployeeManagement}
                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer transition-all"
                      >
                        Xodimlar boshqaruviga o‘tish
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {employees.map((emp) => {
                    const isSelected = emp.employee_id === selectedEmployeeId;
                    const initials = emp.full_name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase();
                    return (
                      <button
                        key={emp.employee_id}
                        type="button"
                        onClick={() => {
                          setSelectedEmployeeId(emp.employee_id);
                          if (emp.assigned_registers?.length) {
                            setRegisterId(emp.assigned_registers[0]);
                          }
                          setPin('');
                          setErrorMsg('');
                        }}
                        className={`w-full text-left flex items-center justify-between p-3 rounded-2xl cursor-pointer border transition-all ${
                          isSelected
                            ? 'bg-red-500/12 border-red-500/80 shadow-md shadow-red-500/10'
                            : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {emp.avatar ? (
                            <img
                              src={emp.avatar}
                              alt={emp.full_name}
                              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-700"
                            />
                          ) : (
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                                isSelected ? 'bg-red-600 text-white' : 'bg-slate-700 text-slate-200'
                              }`}
                            >
                              {initials || 'X'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-white truncate">{emp.full_name}</span>
                              <span className="text-[10px] bg-slate-700/80 text-slate-200 px-1.5 py-0.5 rounded font-bold">
                                {ROLE_LABELS[emp.role] || emp.role}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 truncate">
                              {emp.position}
                              {Array.isArray(emp.assigned_registers) && emp.assigned_registers.length > 0
                                ? ` • ${emp.assigned_registers.join(', ')}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-red-500 bg-red-500 text-white' : 'border-slate-600'
                          }`}
                        >
                          {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-800/40 border border-slate-800 rounded-xl flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Har bir savdo, chek va 2 daqiqalik avtomatik bloklash audit jurnaliga yoziladi.</span>
            </div>
          </div>

          {/* Right Column: Touch Keypad & PIN Input */}
          <div className="lg:col-span-6 bg-slate-900 border border-slate-800 p-6 sm:p-7 rounded-3xl shadow-2xl flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center mb-3 text-red-500 shadow-inner">
              <Lock className="w-6 h-6" />
            </div>

            <h3 className="text-lg font-bold text-white text-center">
              {selectedEmployee ? selectedEmployee.full_name : 'Xodimni tanlang'}
            </h3>
            <p className="text-xs text-slate-400 text-center mt-0.5 mb-4">
              {selectedEmployee
                ? `${selectedEmployee.position} • Shaxsiy PIN-kodni kiriting (4–6 raqam)`
                : 'Kirish uchun chap tarafdan xodim profilini tanlang'}
            </p>

            {/* PIN Display with Show/Hide Toggle */}
            <div className="flex items-center justify-center gap-3 mb-4 h-12">
              {showPin ? (
                <div className="px-5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-mono text-xl font-black tracking-[0.35em] text-white min-w-[160px] text-center">
                  {pin || '••••'}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3">
                  {(pin.length > 4 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]).map((idx) => {
                    const filled = pin.length > idx;
                    return (
                      <div
                        key={idx}
                        className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                          filled
                            ? 'bg-red-500 border-red-500 scale-125 shadow-lg shadow-red-500/50'
                            : 'border-slate-700 bg-slate-800/80'
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 cursor-pointer"
                title={showPin ? 'PIN-kodni yashirish' : 'PIN-kodni ko‘rsatish'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Error or Server Lockout Banner */}
            {lockoutSeconds > 0 ? (
              <div className="w-full mb-4 p-3 bg-red-500/20 border border-red-500/40 rounded-xl text-center text-xs text-red-300 font-semibold">
                Vaqtincha bloklandi (5 marta xato PIN). Qolgan vaqt: {formatCountdown(lockoutSeconds)}
              </div>
            ) : errorMsg ? (
              <div className="w-full mb-4 p-2.5 bg-rose-500/20 border border-rose-500/40 rounded-xl text-center text-xs text-rose-300 font-medium flex items-center justify-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            ) : (
              <div className="h-6 mb-4" />
            )}

            {/* Touch Numpad Grid */}
            <div className="w-full max-w-xs grid grid-cols-3 gap-2.5 mb-4">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleNumpadPress(digit)}
                  disabled={lockoutSeconds > 0 || isSubmitting || !selectedEmployeeId}
                  className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700/90 active:scale-95 text-xl font-bold text-white border border-slate-700/80 shadow-md transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setPin('');
                  setErrorMsg('');
                }}
                disabled={lockoutSeconds > 0 || isSubmitting || !selectedEmployeeId}
                className="h-14 rounded-2xl bg-slate-800/50 hover:bg-slate-700/60 active:scale-95 text-xs font-bold text-slate-400 border border-slate-800 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
              >
                TOZALASH
              </button>

              <button
                type="button"
                onClick={() => handleNumpadPress('0')}
                disabled={lockoutSeconds > 0 || isSubmitting || !selectedEmployeeId}
                className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700/90 active:scale-95 text-xl font-bold text-white border border-slate-700/80 shadow-md transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
              >
                0
              </button>

              <button
                type="button"
                onClick={() => {
                  setPin((prev) => prev.slice(0, -1));
                  setErrorMsg('');
                }}
                disabled={lockoutSeconds > 0 || isSubmitting || !selectedEmployeeId}
                className="h-14 rounded-2xl bg-slate-800/50 hover:bg-slate-700/60 active:scale-95 text-slate-300 border border-slate-800 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {/* Submit Login Button */}
            <button
              type="button"
              onClick={handleLoginSubmit}
              disabled={pin.length < 4 || isSubmitting || lockoutSeconds > 0 || !selectedEmployeeId}
              className="w-full max-w-xs py-3.5 px-4 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 active:scale-[0.98] text-white font-bold text-sm tracking-wide shadow-xl shadow-red-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>KASSAGA KIRISH</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </main>

      {/* Footer Info */}
      <footer className="px-6 py-3 border-t border-slate-800/80 bg-slate-950/80 text-center text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>SAHAR.UZ Individual Xodim POS Tizimi</span>
        </div>
        <span>5 marta xato PIN → 5 daqiqa bloklash • 2 daqiqa harakatsizlik → Avto-bloklash</span>
      </footer>
    </div>
  );
};
