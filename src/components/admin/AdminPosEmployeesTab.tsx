import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  User,
  UserPlus,
  BarChart3,
  Search,
  RefreshCw,
  Edit3,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  History,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  Building2,
  Phone,
  Monitor,
  Receipt,
  Clock,
  Activity,
  X,
  AlertTriangle,
  Ban,
} from 'lucide-react';
import {
  AdminUser,
  PosEmployeePublic,
  PosEmployeeRole,
  PosEmployeeStatus,
  PosEmployeePermissions,
  PosAuditLogEntry,
  PosAuditAction,
  OfflineSaleRecord,
  Branch,
} from '../../types';
import { authService, safeParseJson } from '../../services/authService';

export interface AdminPosEmployeesTabProps {
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const DEFAULT_ROLE_PERMISSIONS: Record<PosEmployeeRole, PosEmployeePermissions> = {
  CASHIER: {
    can_sell: true,
    can_refund: false,
    can_cancel_sale: false,
    can_apply_discount: false,
    can_view_reports: false,
    can_manage_shifts: false,
    can_manage_employees: false,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  SENIOR_CASHIER: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: false,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  MANAGER: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: true,
    can_view_all_branches: false,
    can_reprint_receipt: true,
  },
  SUPER_ADMIN: {
    can_sell: true,
    can_refund: true,
    can_cancel_sale: true,
    can_apply_discount: true,
    can_view_reports: true,
    can_manage_shifts: true,
    can_manage_employees: true,
    can_view_all_branches: true,
    can_reprint_receipt: true,
  },
};

const ROLE_LABELS: Record<PosEmployeeRole, { label: string; color: string }> = {
  CASHIER: { label: 'Kassir', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  SENIOR_CASHIER: { label: 'Katta kassir', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  MANAGER: { label: 'Filial menejeri', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  SUPER_ADMIN: { label: 'Super Admin', color: 'bg-red-50 text-red-700 border-red-200' },
};

const STATUS_LABELS: Record<PosEmployeeStatus, { label: string; color: string }> = {
  ACTIVE: { label: 'Faol', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  INACTIVE: { label: 'Nofaol', color: 'bg-slate-100 text-slate-600 border-slate-200' },
  BLOCKED: { label: 'Bloklangan', color: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const PERMISSION_LABELS: Array<{ key: keyof PosEmployeePermissions; label: string }> = [
  { key: 'can_sell', label: 'Savdo qilish (Kassa)' },
  { key: 'can_reprint_receipt', label: 'Chekni qayta chop etish' },
  { key: 'can_apply_discount', label: 'Chegirma qo‘llash' },
  { key: 'can_refund', label: 'Qaytarma (Refund) qilish' },
  { key: 'can_cancel_sale', label: 'Savdoni bekor qilish' },
  { key: 'can_view_reports', label: 'Kassa hisobotlarini ko‘rish' },
  { key: 'can_manage_shifts', label: 'Smenani ochish / yopish' },
  { key: 'can_manage_employees', label: 'Filial xodimlarini boshqarish' },
  { key: 'can_view_all_branches', label: 'Barcha filiallarni ko‘rish' },
];

const AUDIT_ACTION_META: Record<PosAuditAction, { label: string; color: string }> = {
  LOGIN_SUCCESS: { label: 'Kassaga kirdi', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  LOGIN_FAILED: { label: 'Noto‘g‘ri PIN', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  SESSION_LOCKED: { label: 'Kassa bloklandi', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  SESSION_UNLOCKED: { label: 'Kassa ochildi', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  LOGOUT: { label: 'Kassadan chiqdi', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  SALE_CREATED: { label: 'Savdo yaratildi', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  SALE_CANCELLED: { label: 'Savdo bekor qilindi', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  REFUND_CREATED: { label: 'Qaytarma qilindi', color: 'bg-orange-50 text-orange-800 border-orange-200' },
  KG_PRICE_EDITED: { label: 'KG narx tahrirlandi', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  EMPLOYEE_CREATED: { label: 'Xodim yaratildi', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  EMPLOYEE_UPDATED: { label: 'Xodim yangilandi', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  EMPLOYEE_BLOCKED: { label: 'Xodim bloklandi/nofaol', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  PIN_CHANGED: { label: 'PIN o‘zgartirildi', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  PERMISSION_CHANGED: { label: 'Huquqlar o‘zgartirildi', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  SESSION_BRANCH_REVOKED: { label: 'Filial ruxsati bekor qilindi', color: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const getBranchRealRegisters = (branch?: Branch | null): string[] => {
  if (!branch) return [];
  const raw = [
    (branch as any).cash_register_name,
    ...(Array.isArray((branch as any).registers) ? (branch as any).registers : []),
    ...(Array.isArray((branch as any).pos_registers) ? (branch as any).pos_registers : []),
  ];
  return Array.from(
    new Set(
      raw
        .map((r) => String(r || '').trim())
        .filter(Boolean)
    )
  );
};

const formatMoney = (amount?: number) =>
  `${Math.round(Number(amount || 0)).toLocaleString('ru-RU')} so‘m`;

const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

interface SessionClientRow {
  session_id: string;
  employee_id: string;
  employee_name_snapshot: string;
  employee_role: PosEmployeeRole;
  branch_id: string;
  branch_name_snapshot: string;
  register_id: string;
  started_at: string;
  last_activity_at: string;
  locked_at?: string | null;
  ended_at?: string | null;
  session_status: 'ACTIVE' | 'LOCKED' | 'EXPIRED' | 'ENDED';
  lock_reason?: string | null;
  device_info?: string;
}

export const AdminPosEmployeesTab: React.FC<AdminPosEmployeesTabProps> = ({
  adminUser,
  isSuperAdmin,
  showToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'employees' | 'audit'>('employees');
  const [employees, setEmployees] = useState<PosEmployeePublic[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<Record<PosEmployeeRole, PosEmployeePermissions>>(DEFAULT_ROLE_PERMISSIONS);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [storageDegraded, setStorageDegraded] = useState(false);
  const [orphanedBranchEmployees, setOrphanedBranchEmployees] = useState<
    Array<{ employee_id: string; full_name: string; branch_id: string }>
  >([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<PosAuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');
  const [auditBranchFilter, setAuditBranchFilter] = useState<string>('ALL');

  // Explicit delegated read-only visibility for non-Super Admin roles
  const hasExplicitReadPerm = useMemo(() => {
    const perms: string[] = Array.isArray(adminUser?.permissions)
      ? (adminUser.permissions as string[])
      : [];
    return (
      perms.includes('employees.read') ||
      perms.includes('cashiers.read') ||
      perms.includes('*')
    );
  }, [adminUser]);

  const canAccessTab = isSuperAdmin || hasExplicitReadPerm;

  // Create/Edit Modal state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<PosEmployeePublic | null>(null);
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formPhone, setFormPhone] = useState('+998 ');
  const [formPosition, setFormPosition] = useState('Kassir');
  const [formRole, setFormRole] = useState<PosEmployeeRole>('CASHIER');
  const [formBranchId, setFormBranchId] = useState('');
  const [formRegisters, setFormRegisters] = useState<string[]>([]);
  const [customRegisterInput, setCustomRegisterInput] = useState('');
  const [formPin, setFormPin] = useState('');
  const [showFormPin, setShowFormPin] = useState(false);
  const [formStatus, setFormStatus] = useState<PosEmployeeStatus>('ACTIVE');
  const [formPermissions, setFormPermissions] = useState<PosEmployeePermissions>({
    ...DEFAULT_ROLE_PERMISSIONS.CASHIER,
  });
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Change PIN Modal state
  const [pinModalEmployee, setPinModalEmployee] = useState<PosEmployeePublic | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [isChangingPin, setIsChangingPin] = useState(false);

  // Employee Profile & History Modal state
  const [historyEmployee, setHistoryEmployee] = useState<PosEmployeePublic | null>(null);
  const [historyTab, setHistoryTab] = useState<'profile' | 'sales' | 'sessions'>('profile');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [employeeSales, setEmployeeSales] = useState<OfflineSaleRecord[]>([]);
  const [employeeSalesStats, setEmployeeSalesStats] = useState({
    count: 0,
    revenue: 0,
    todayCount: 0,
    todayRevenue: 0,
    monthlyCount: 0,
    monthlyRevenue: 0,
  });
  const [employeeSessions, setEmployeeSessions] = useState<SessionClientRow[]>([]);

  const notify = useCallback(
    (msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      if (showToast) showToast(msg, type);
    },
    [showToast]
  );

  const loadBranches = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/branches?includeArchived=false', {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const parsed = await safeParseJson<any>(res);
      const list = parsed.data?.branches || [];
      if (Array.isArray(list)) {
        setBranches(list);
      }
    } catch {
      // ignore branch load error, fallback handled cleanly
    }
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (branchFilter && branchFilter !== 'ALL') params.set('branchId', branchFilter);
      if (roleFilter && roleFilter !== 'ALL') params.set('role', roleFilter);
      if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const qs = params.toString();
      const res = await fetch(`/api/admin/pos-employees${qs ? `?${qs}` : ''}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const parsed = await safeParseJson<any>(res);
      if (!res.ok || !parsed.data?.success) {
        setLoadFailed(true);
        const serverErr =
          res.status >= 500 || !parsed.data?.error
            ? 'Ma’lumotlarni yuklashda xatolik. Database bilan aloqani tekshiring.'
            : String(parsed.data.error);
        setErrorMsg(serverErr);
        return;
      }
      setLoadFailed(false);
      setEmployees(Array.isArray(parsed.data.employees) ? parsed.data.employees : []);
      if (parsed.data.role_defaults) {
        setRoleDefaults(parsed.data.role_defaults);
      }
      const health = parsed.data.storage_health;
      if (health && typeof health === 'object') {
        setStorageDegraded(health.status !== 'ok' || health.writable === false);
        setOrphanedBranchEmployees(
          Array.isArray(health.orphaned_branch_employees) ? health.orphaned_branch_employees : []
        );
      } else {
        setStorageDegraded(false);
        setOrphanedBranchEmployees([]);
      }
    } catch {
      setLoadFailed(true);
      setErrorMsg('Ma’lumotlarni yuklashda xatolik. Database bilan aloqani tekshiring.');
    } finally {
      setLoading(false);
    }
  }, [branchFilter, roleFilter, statusFilter, searchQuery]);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('limit', '200');
      if (auditBranchFilter && auditBranchFilter !== 'ALL') params.set('branchId', auditBranchFilter);
      if (auditActionFilter && auditActionFilter !== 'ALL') params.set('action', auditActionFilter);

      const res = await fetch(`/api/admin/pos-audit-logs?${params.toString()}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const parsed = await safeParseJson<any>(res);
      if (res.ok && parsed.data?.success) {
        setAuditLogs(Array.isArray(parsed.data.logs) ? parsed.data.logs : []);
      }
    } catch {
      // keep existing logs on transient network error
    } finally {
      setAuditLoading(false);
    }
  }, [auditBranchFilter, auditActionFilter]);

  useEffect(() => {
    if (!canAccessTab) return;
    loadBranches();
  }, [canAccessTab, loadBranches]);

  useEffect(() => {
    if (!canAccessTab) {
      setLoading(false);
      return;
    }
    loadEmployees();
  }, [canAccessTab, loadEmployees]);

  useEffect(() => {
    if (!canAccessTab) return;
    if (activeSubTab === 'audit') {
      loadAuditLogs();
    }
  }, [canAccessTab, activeSubTab, loadAuditLogs]);

  // KPI metrics computed from real loaded employees
  const kpis = useMemo(() => {
    const total = employees.length;
    const active = employees.filter((e) => e.status === 'ACTIVE').length;
    const restricted = employees.filter((e) => e.status !== 'ACTIVE' || e.is_pin_temporarily_locked).length;
    const todaySalesCount = employees.reduce((acc, e) => acc + Number(e.today_sales_count || 0), 0);
    const todayRevenue = employees.reduce((acc, e) => acc + Number(e.today_revenue || 0), 0);
    return { total, active, restricted, todaySalesCount, todayRevenue };
  }, [employees]);

  const openCreateModal = () => {
    if (!isSuperAdmin) {
      notify('Xodim yaratish huquqi faqat Super Admin’ga tegishli.', 'error');
      return;
    }
    const defaultBranchObj =
      branches.find((b) => b.is_default_branch) ||
      branches[0] ||
      null;
    const defaultBr = defaultBranchObj?.id || '';
    const realRegs = getBranchRealRegisters(defaultBranchObj);
    setEditingEmployee(null);
    setFormFirstName('');
    setFormLastName('');
    setFormPhone('+998 ');
    setFormPosition('Kassir');
    setFormRole('CASHIER');
    setFormBranchId(defaultBr);
    setFormRegisters(realRegs);
    setCustomRegisterInput('');
    setFormPin('');
    setShowFormPin(false);
    setFormStatus('ACTIVE');
    setFormPermissions({ ...(roleDefaults.CASHIER || DEFAULT_ROLE_PERMISSIONS.CASHIER) });
    setFormError('');
    setIsEditorOpen(true);
  };

  const openEditModal = (emp: PosEmployeePublic) => {
    if (!isSuperAdmin) {
      notify('Xodimlarni tahrirlash huquqi faqat Super Admin’ga tegishli.', 'error');
      return;
    }
    const empBranchObj = branches.find((b) => b.id === emp.branch_id) || null;
    const empRegs = Array.isArray(emp.assigned_registers)
      ? emp.assigned_registers.map((r) => String(r || '').trim()).filter(Boolean)
      : [];
    const nameParts = String(emp.full_name || '').trim().split(/\s+/).filter(Boolean);
    const parsedFirst = nameParts[0] || '';
    const parsedLast = nameParts.slice(1).join(' ');
    setEditingEmployee(emp);
    setFormFirstName(parsedFirst);
    setFormLastName(parsedLast);
    setFormPhone(emp.phone_number || '');
    setFormPosition(emp.position || 'Kassir');
    setFormRole(emp.role);
    setFormBranchId(emp.branch_id);
    setFormRegisters(empRegs.length > 0 ? empRegs : getBranchRealRegisters(empBranchObj));
    setCustomRegisterInput('');
    setFormPin('');
    setShowFormPin(false);
    setFormStatus(emp.status);
    setFormPermissions({ ...(emp.permissions || DEFAULT_ROLE_PERMISSIONS[emp.role]) });
    setFormError('');
    setIsEditorOpen(true);
  };

  const handleRoleChange = (nextRole: PosEmployeeRole) => {
    setFormRole(nextRole);
    const preset = roleDefaults[nextRole] || DEFAULT_ROLE_PERMISSIONS[nextRole];
    setFormPermissions({ ...preset });
    if (!editingEmployee) {
      if (nextRole === 'MANAGER') setFormPosition('Filial menejeri');
      else if (nextRole === 'SENIOR_CASHIER') setFormPosition('Katta kassir');
      else if (nextRole === 'SUPER_ADMIN') setFormPosition('Super Admin');
      else setFormPosition('Kassir');
    }
  };

  const toggleRegisterChip = (reg: string) => {
    setFormRegisters((prev) =>
      prev.includes(reg) ? prev.filter((r) => r !== reg) : [...prev, reg]
    );
  };

  const addCustomRegister = () => {
    const clean = customRegisterInput.trim();
    if (!clean) return;
    if (!formRegisters.includes(clean)) {
      setFormRegisters((prev) => [...prev, clean]);
    }
    setCustomRegisterInput('');
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');

    const cleanFirst = formFirstName.trim();
    const cleanLast = formLastName.trim();
    const cleanName = `${cleanFirst} ${cleanLast}`.trim();
    const cleanPhone = formPhone.trim();
    if (cleanFirst.length < 2) {
      setFormError('Xodimning ismini kiriting (kamida 2 belgi).');
      return;
    }
    if (cleanLast.length < 2) {
      setFormError('Xodimning familiyasini kiriting (kamida 2 belgi).');
      return;
    }
    if (cleanPhone.length < 7) {
      setFormError('Telefon raqamni to‘liq kiriting.');
      return;
    }
    if (!formBranchId) {
      setFormError('Filialni tanlang.');
      return;
    }

    if (!editingEmployee) {
      const cleanPin = formPin.trim();
      if (!/^\d{4,6}$/.test(cleanPin)) {
        setFormError('PIN-kod faqat 4 dan 6 gacha raqamdan iborat bo‘lishi kerak.');
        return;
      }
    }

    setIsSaving(true);
    try {
      const url = editingEmployee
        ? `/api/admin/pos-employees/${encodeURIComponent(editingEmployee.employee_id)}`
        : '/api/admin/pos-employees';
      const method = editingEmployee ? 'PUT' : 'POST';

      const payload: Record<string, any> = {
        first_name: cleanFirst,
        last_name: cleanLast,
        full_name: cleanName,
        phone_number: cleanPhone,
        position: formPosition.trim() || 'Kassir',
        role: formRole,
        branch_id: formBranchId,
        assigned_registers: formRegisters.map((r) => r.trim()).filter(Boolean),
        permissions: formPermissions,
      };
      if (!editingEmployee) {
        payload.pin = formPin.trim();
        payload.status = formStatus;
      }

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const parsed = await safeParseJson<any>(res);
      if (!res.ok || !parsed.data?.success) {
        setFormError(parsed.data?.error || 'Xodimni saqlashda xatolik yuz berdi');
        return;
      }

      notify(
        editingEmployee
          ? `${cleanName} ma’lumotlari muvaffaqiyatli yangilandi`
          : `Yangi xodim (${cleanName}) muvaffaqiyatli yaratildi`,
        'success'
      );
      setIsEditorOpen(false);
      await loadEmployees();
    } catch (err: any) {
      setFormError(err?.message || 'Server bilan aloqada xatolik');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalEmployee || isChangingPin) return;
    setPinError('');

    const cleanPin = newPin.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      setPinError('Yangi PIN-kod 4 dan 6 gacha raqamdan iborat bo‘lishi kerak.');
      return;
    }
    if (cleanPin !== confirmNewPin.trim()) {
      setPinError('Tasdiqlash PIN-kodi mos kelmadi.');
      return;
    }

    setIsChangingPin(true);
    try {
      const res = await fetch(
        `/api/admin/pos-employees/${encodeURIComponent(pinModalEmployee.employee_id)}/pin`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify({ pin: cleanPin }),
        }
      );
      const parsed = await safeParseJson<any>(res);
      if (!res.ok || !parsed.data?.success) {
        setPinError(parsed.data?.error || 'PIN-kodni yangilab bo‘lmadi');
        return;
      }

      const revoked = Number(parsed.data.revoked_sessions || 0);
      notify(
        `${pinModalEmployee.full_name} uchun PIN-kod yangilandi${
          revoked > 0 ? ` (${revoked} ta faol sessiya yakunlandi)` : ''
        }`,
        'success'
      );
      setPinModalEmployee(null);
      setNewPin('');
      setConfirmNewPin('');
      await loadEmployees();
    } catch (err: any) {
      setPinError(err?.message || 'Server xatoligi');
    } finally {
      setIsChangingPin(false);
    }
  };

  const handleChangeStatus = async (emp: PosEmployeePublic, nextStatus: PosEmployeeStatus) => {
    try {
      const res = await fetch(
        `/api/admin/pos-employees/${encodeURIComponent(emp.employee_id)}/status`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const parsed = await safeParseJson<any>(res);
      if (!res.ok || !parsed.data?.success) {
        notify(parsed.data?.error || 'Xodim holatini o‘zgartirib bo‘lmadi', 'error');
        return;
      }
      const label = STATUS_LABELS[nextStatus].label;
      notify(`${emp.full_name} holati "${label}" ga o‘zgartirildi`, 'success');
      await loadEmployees();
    } catch (err: any) {
      notify(err?.message || 'Tarmoq xatoligi', 'error');
    }
  };

  const openHistoryModal = async (
    emp: PosEmployeePublic,
    initialTab: 'profile' | 'sales' | 'sessions' = 'profile'
  ) => {
    setHistoryEmployee(emp);
    setHistoryTab(initialTab);
    setHistoryLoading(true);
    setEmployeeSales([]);
    setEmployeeSessions([]);
    setEmployeeSalesStats({
      count: 0,
      revenue: 0,
      todayCount: Number(emp.today_sales_count || 0),
      todayRevenue: Number(emp.today_revenue || 0),
      monthlyCount: 0,
      monthlyRevenue: 0,
    });

    try {
      const [salesRes, sessionsRes] = await Promise.all([
        fetch(`/api/admin/pos-employees/${encodeURIComponent(emp.employee_id)}/sales`, {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
        fetch(`/api/admin/pos-employees/${encodeURIComponent(emp.employee_id)}/sessions`, {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
      ]);
      const [salesJson, sessionsJson] = await Promise.all([
        safeParseJson<any>(salesRes),
        safeParseJson<any>(sessionsRes),
      ]);
      if (salesRes.ok && salesJson.data?.success) {
        setEmployeeSales(Array.isArray(salesJson.data.sales) ? salesJson.data.sales : []);
        setEmployeeSalesStats({
          count: Number(salesJson.data.sales_count || 0),
          revenue: Number(salesJson.data.total_revenue || 0),
          todayCount: Number(salesJson.data.today_sales_count ?? emp.today_sales_count ?? 0),
          todayRevenue: Number(salesJson.data.today_revenue ?? emp.today_revenue ?? 0),
          monthlyCount: Number(salesJson.data.monthly_sales_count || 0),
          monthlyRevenue: Number(salesJson.data.monthly_revenue || 0),
        });
      }
      if (sessionsRes.ok && sessionsJson.data?.success) {
        setEmployeeSessions(Array.isArray(sessionsJson.data.sessions) ? sessionsJson.data.sessions : []);
      }
    } catch {
      notify('Xodim ma’lumotlarini yuklashda xatolik', 'error');
    } finally {
      setHistoryLoading(false);
    }
  };

  if (!canAccessTab) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 sm:p-8 shadow-2xs text-center space-y-3 max-w-xl mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">Ruxsat cheklangan</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Xodimlar va kassirlarni boshqarish huquqi faqat Super Admin’ga tegishli. Oddiy adminlar faqat alohida ruxsat berilganda ko‘rish imkoniyatiga ega bo‘ladi.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-150">
      {/* Header Row */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-linear-to-tr from-red-600 to-rose-700 text-white flex items-center justify-center shrink-0 shadow-md shadow-red-600/20">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-heading font-black text-slate-900 tracking-tight">
                Xodimlar va kassirlar
              </h1>
              <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 text-[11px] font-bold">
                Employees &amp; Cashiers
              </span>
              {!isSuperAdmin && (
                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                  Faqat ko‘rish rejimi
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Individual PIN-kodli kassir akkauntlari, filial ruxsatlari, sessiyalar va savdo nazorati
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => (activeSubTab === 'employees' ? loadEmployees() : loadAuditLogs())}
            className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || auditLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-md shadow-red-600/25 transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Yangi xodim qo‘shish</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('employees')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeSubTab === 'employees'
              ? 'bg-red-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Xodimlar va kassirlar ({loading ? '...' : loadFailed ? '!' : employees.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('audit')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeSubTab === 'audit'
              ? 'bg-red-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>POS Audit Jurnali</span>
        </button>
      </div>

      {activeSubTab === 'employees' ? (
        <>
          {/* KPI Summary Cards — NEVER show 0 on database/API error */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Jami xodimlar</p>
              <p className="text-2xl font-black text-slate-900 mt-1">
                {loading ? '...' : loadFailed ? '—' : kpis.total}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {loadFailed ? 'Database bilan aloqa yo‘q' : 'Barcha ro‘yxatga olinganlar'}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">Faol kassirlar</p>
              <p className="text-2xl font-black text-emerald-700 mt-1">
                {loading ? '...' : loadFailed ? '—' : kpis.active}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {loadFailed ? 'Ma’lumot yuklanmadi' : 'Kassaga kirish huquqi bor'}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">Bloklangan / Nofaol</p>
              <p className="text-2xl font-black text-rose-700 mt-1">
                {loading ? '...' : loadFailed ? '—' : kpis.restricted}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {loadFailed ? 'Ma’lumot yuklanmadi' : 'Kassaga kirishi cheklangan'}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Bugungi POS tushumi</p>
              <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1 truncate">
                {loading ? '...' : loadFailed ? '—' : formatMoney(kpis.todayRevenue)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {loadFailed ? 'Ma’lumot yuklanmadi' : `${kpis.todaySalesCount} ta chek bo‘yicha`}
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs flex flex-col md:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ism, telefon, lavozim yoki filial bo‘yicha qidirish..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-red-500 focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
              />
            </div>

            {isSuperAdmin && (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 focus:border-red-500 focus:outline-none"
              >
                <option value="ALL">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 focus:border-red-500 focus:outline-none"
            >
              <option value="ALL">Barcha rollar</option>
              <option value="CASHIER">Kassir</option>
              <option value="SENIOR_CASHIER">Katta kassir</option>
              <option value="MANAGER">Filial menejeri</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 focus:border-red-500 focus:outline-none"
            >
              <option value="ALL">Barcha holatlar</option>
              <option value="ACTIVE">Faol</option>
              <option value="BLOCKED">Bloklangan</option>
              <option value="INACTIVE">Nofaol</option>
            </select>
          </div>

          {isSuperAdmin && storageDegraded && !loadFailed && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Diqqat: Ma’lumotlar ombori (storage) holatida ogohlantirish qayd etildi. O‘zgarishlar saqlanishini tekshiring.
              </span>
            </div>
          )}

          {isSuperAdmin && orphanedBranchEmployees.length > 0 && !loadFailed && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm space-y-1">
              <div className="font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Filiali topilmagan yoki arxivlangan xodimlar aniqlandi ({orphanedBranchEmployees.length} ta)
                </span>
              </div>
              <p className="text-xs text-amber-800">
                Ushbu xodimlar xavfsiz saqlab qolindi va avtomatik o‘chirilmadi. Ularni faol filialga qayta biriktiring:{' '}
                <span className="font-semibold">
                  {orphanedBranchEmployees.map((o) => `${o.full_name} (${o.branch_id})`).join(', ')}
                </span>
              </p>
            </div>
          )}

          {/* Employee Table: Strictly separated Loading / Error / Empty / Data states */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center space-y-2.5">
                <RefreshCw className="w-6 h-6 text-slate-400 animate-spin mx-auto" />
                <p className="text-slate-600 text-sm font-semibold">
                  Xodimlar ma’lumotlari yuklanmoqda...
                </p>
              </div>
            ) : loadFailed ? (
              <div className="p-10 sm:p-14 text-center space-y-3.5">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900">
                    Ma’lumotlarni yuklashda xatolik. Database bilan aloqani tekshiring.
                  </h3>
                  {errorMsg &&
                    errorMsg !==
                      'Ma’lumotlarni yuklashda xatolik. Database bilan aloqani tekshiring.' && (
                      <p className="text-xs sm:text-sm text-rose-700 max-w-md mx-auto">
                        {errorMsg}
                      </p>
                    )}
                </div>
                <button
                  type="button"
                  onClick={loadEmployees}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Qayta urinish</span>
                </button>
              </div>
            ) : employees.length === 0 ? (
              <div className="p-10 sm:p-14 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Users className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Hozircha xodimlar va kassirlar mavjud emas
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mt-1">
                    {isSuperAdmin
                      ? 'Kassir va menejerlar uchun individual PIN-kodli akkaunt yarating. Har bir savdo va chek aniq xodimga bog‘lanadi.'
                      : 'Ushbu filialda hozircha ro‘yxatga olingan POS xodimlari mavjud emas.'}
                  </p>
                </div>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Birinchi xodimni qo‘shish</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Ism-familiya &amp; Telefon</th>
                      <th className="py-3 px-4">Lavozimi</th>
                      <th className="py-3 px-4">Filiali &amp; Kassalar</th>
                      <th className="py-3 px-4">Bugungi savdolar</th>
                      <th className="py-3 px-4">Akkaunt holati</th>
                      <th className="py-3 px-4">Oxirgi faoliyat</th>
                      <th className="py-3 px-4 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {employees.map((emp) => {
                      const roleMeta = ROLE_LABELS[emp.role] || ROLE_LABELS.CASHIER;
                      const statusMeta = STATUS_LABELS[emp.status] || STATUS_LABELS.ACTIVE;
                      const initials = emp.full_name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || '')
                        .join('');

                      return (
                        <tr key={emp.employee_id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => openHistoryModal(emp, 'profile')}
                              className="flex items-center gap-3 min-w-[180px] text-left group cursor-pointer"
                            >
                              <div className="w-9 h-9 rounded-xl bg-linear-to-tr from-slate-800 to-slate-700 text-white font-black text-xs flex items-center justify-center shrink-0">
                                {initials || 'X'}
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 group-hover:text-red-600 transition-colors truncate">
                                  {emp.full_name}
                                </p>
                                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>{emp.phone_number}</span>
                                </p>
                              </div>
                            </button>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${roleMeta.color}`}
                              >
                                {roleMeta.label}
                              </span>
                              <p className="text-[11px] text-slate-500">{emp.position}</p>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1 min-w-[140px]">
                              <p className="font-semibold text-slate-800 flex items-center gap-1 text-xs">
                                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{emp.branch_name || emp.branch_id}</span>
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {(emp.assigned_registers || []).length > 0 ? (
                                  (emp.assigned_registers || []).map((reg) => (
                                    <span
                                      key={reg}
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-bold"
                                    >
                                      {reg}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] text-slate-400">Kassa biriktirilmagan</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="font-bold text-slate-900">{formatMoney(emp.today_revenue)}</p>
                            <p className="text-[11px] text-slate-500">
                              {emp.today_sales_count || 0} ta savdo
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${statusMeta.color}`}
                              >
                                {emp.status === 'ACTIVE' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : (
                                  <XCircle className="w-3 h-3" />
                                )}
                                {statusMeta.label}
                              </span>
                              {emp.is_pin_temporarily_locked && (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                  <Lock className="w-3 h-3" />
                                  PIN vaqtincha blokda
                                </div>
                              )}
                              {emp.active_session_status === 'ACTIVE' && (
                                <p className="text-[10px] font-bold text-emerald-600">● Kassada faol</p>
                              )}
                              {emp.active_session_status === 'LOCKED' && (
                                <p className="text-[10px] font-bold text-amber-600">● Kassa qulflangan</p>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-500">
                            {formatDateTime(emp.last_login_at)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openHistoryModal(emp, 'profile')}
                                title="Xodim profili, statistika va tarixi"
                                className="p-2 rounded-lg text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                              >
                                <History className="w-4 h-4" />
                              </button>
                              {isSuperAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPinModalEmployee(emp);
                                      setNewPin('');
                                      setConfirmNewPin('');
                                      setShowNewPin(false);
                                      setPinError('');
                                    }}
                                    title="PIN-kodni o‘zgartirish"
                                    className="p-2 rounded-lg text-slate-600 hover:text-purple-700 hover:bg-purple-50 transition-colors cursor-pointer"
                                  >
                                    <KeyRound className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(emp)}
                                    title="Tahrirlash"
                                    className="p-2 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  {emp.status === 'ACTIVE' ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeStatus(emp, 'BLOCKED')}
                                        title="Bloklash"
                                        className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                      >
                                        <Ban className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeStatus(emp, 'INACTIVE')}
                                        title="Nofaol qilish"
                                        className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                      >
                                        <Lock className="w-4 h-4" />
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleChangeStatus(emp, 'ACTIVE')}
                                      title="Faollashtirish"
                                      className="p-2 rounded-lg text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
                                    >
                                      <Unlock className="w-4 h-4" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* IMMUTABLE POS AUDIT LOGS VIEW */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>POS audit jurnali o‘zgartirilmaydi va o‘chirilmaydi (Faqat o‘qish rejimi).</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isSuperAdmin && (
                <select
                  value={auditBranchFilter}
                  onChange={(e) => setAuditBranchFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">Barcha filiallar</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Barcha harakatlar</option>
                {(Object.keys(AUDIT_ACTION_META) as PosAuditAction[]).map((act) => (
                  <option key={act} value={act}>
                    {AUDIT_ACTION_META[act].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {auditLoading ? (
              <div className="p-10 text-center text-slate-500 text-sm">Audit yozuvlari yuklanmoqda...</div>
            ) : auditLogs.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                Tanlangan filtr bo‘yicha POS audit yozuvlari hali mavjud emas.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Vaqt</th>
                      <th className="py-3 px-4">Harakat</th>
                      <th className="py-3 px-4">Ijrochi</th>
                      <th className="py-3 px-4">Filial</th>
                      <th className="py-3 px-4">Tafsilotlar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {auditLogs.map((log) => {
                      const meta = AUDIT_ACTION_META[log.action] || {
                        label: log.action,
                        color: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                            {formatDateTime(log.timestamp)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${meta.color}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900">{log.actor_name || log.actor_employee_id}</p>
                            {log.actor_role && (
                              <p className="text-[10px] text-slate-500 uppercase">{log.actor_role}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium">
                            {log.branch_name || log.branch_id}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-md">
                            {log.target_id && (
                              <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded mr-1.5">
                                {log.target_id}
                              </span>
                            )}
                            {log.metadata && Object.keys(log.metadata).length > 0 && (
                              <span className="text-[11px] text-slate-500 break-words">
                                {Object.entries(log.metadata)
                                  .filter(([, v]) => v !== undefined && v !== null && v !== '')
                                  .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: CREATE / EDIT EMPLOYEE */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-2xl shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-base sm:text-lg font-heading font-black text-slate-900">
                  {editingEmployee ? `Xodimni tahrirlash: ${editingEmployee.full_name}` : 'Yangi POS xodimi qo‘shish'}
                </h2>
                <p className="text-xs text-slate-500">
                  Kassa (POS) autentifikatsiyasi, filial va huquqlarni sozlang
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ism *
                  </label>
                  <input
                    type="text"
                    required
                    value={formFirstName}
                    onChange={(e) => setFormFirstName(e.target.value)}
                    placeholder="Masalan: Jasur"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Familiya *
                  </label>
                  <input
                    type="text"
                    required
                    value={formLastName}
                    onChange={(e) => setFormLastName(e.target.value)}
                    placeholder="Masalan: Karimov"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Telefon raqami *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+998 90 123 45 67"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:border-red-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Rol *</label>
                  <select
                    value={formRole}
                    onChange={(e) => handleRoleChange(e.target.value as PosEmployeeRole)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white focus:border-red-500 focus:outline-none"
                  >
                    <option value="CASHIER">Kassir (CASHIER)</option>
                    <option value="SENIOR_CASHIER">Katta kassir (SENIOR_CASHIER)</option>
                    <option value="MANAGER">Menejer (MANAGER)</option>
                    {isSuperAdmin && <option value="SUPER_ADMIN">Super Admin</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Lavozim *</label>
                  <input
                    type="text"
                    required
                    value={formPosition}
                    onChange={(e) => setFormPosition(e.target.value)}
                    placeholder="Kassir"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Filial *</label>
                  <select
                    value={formBranchId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setFormBranchId(nextId);
                      const targetBr = branches.find((b) => b.id === nextId) || null;
                      const branchRegs = getBranchRealRegisters(targetBr);
                      if (!editingEmployee) {
                        setFormRegisters(branchRegs);
                      }
                    }}
                    disabled={!isSuperAdmin}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white disabled:bg-slate-100 focus:border-red-500 focus:outline-none"
                  >
                    <option value="">Filial tanlang...</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Assigned Registers (Real DB branch registers only — zero fake presets) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Biriktirilgan kassalar
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {Array.from(
                    new Set([
                      ...getBranchRealRegisters(branches.find((b) => b.id === formBranchId) || null),
                      ...formRegisters,
                    ])
                  ).map((reg) => {
                    const selected = formRegisters.includes(reg);
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => toggleRegisterChip(reg)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                          selected
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>{reg}</span>
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={customRegisterInput}
                      onChange={(e) => setCustomRegisterInput(e.target.value)}
                      placeholder="Kassa nomi..."
                      className="w-32 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold focus:border-red-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomRegister}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 cursor-pointer"
                    >
                      + Qo‘shish
                    </button>
                  </div>
                </div>
                {formRegisters.length === 0 && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Ushbu filial uchun kassa nomi tanlanmagan. Yuqoridan mavjud kassani tanlang yoki haqiqiy kassa nomini kiriting.
                  </p>
                )}
              </div>

              {/* Initial PIN (Create mode only) */}
              {!editingEmployee && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Boshlang‘ich PIN-kod (4–6 raqam) *
                    </label>
                    <div className="relative">
                      <input
                        type={showFormPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={formPin}
                        onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••"
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono font-bold tracking-widest focus:border-red-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPin((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showFormPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      PIN-kod bazada xavfsiz shifrlangan (bcrypt) holda saqlanadi.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Boshlang‘ich holat</label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as PosEmployeeStatus)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold focus:border-red-500 focus:outline-none"
                    >
                      <option value="ACTIVE">Faol (ACTIVE)</option>
                      <option value="INACTIVE">Nofaol (INACTIVE)</option>
                      <option value="BLOCKED">Bloklangan (BLOCKED)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Permissions Grid */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Kassa huquqlari (Permissions)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSION_LABELS.map((perm) => {
                    const disabled = perm.key === 'can_view_all_branches' && !isSuperAdmin;
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                          formPermissions[perm.key]
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-600'
                        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={Boolean(formPermissions[perm.key])}
                          onChange={(e) =>
                            setFormPermissions((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                          }
                          className="w-4 h-4 rounded accent-red-600"
                        />
                        <span>{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-md shadow-red-600/25 cursor-pointer"
                >
                  {isSaving ? 'Saqlanmoqda...' : editingEmployee ? 'O‘zgarishlarni saqlash' : 'Xodimni yaratish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: CHANGE / RESET PIN */}
      {pinModalEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-heading font-black text-slate-900">PIN-kodni o‘zgartirish</h3>
                <p className="text-xs text-slate-500">{pinModalEmployee.full_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPinModalEmployee(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleChangePinSubmit} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                Diqqat: PIN-kod yangilanganda ushbu xodimning barcha faol kassa sessiyalari darhol bekor qilinadi va qayta kirish talab etiladi.
              </div>

              {pinError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {pinError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Yangi PIN-kod (4–6 raqam)
                </label>
                <div className="relative">
                  <input
                    type={showNewPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-bold tracking-widest focus:border-red-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPin((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  PIN-kodni tasdiqlang
                </label>
                <input
                  type={showNewPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmNewPin}
                  onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-bold tracking-widest focus:border-red-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPinModalEmployee(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isChangingPin}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {isChangingPin ? 'Saqlanmoqda...' : 'PIN-kodni yangilash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EMPLOYEE PROFILE, STATS, SALES & SESSIONS */}
      {historyEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-3xl max-h-[88dvh] shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base sm:text-lg font-heading font-black text-slate-900">
                  {historyEmployee.full_name} — Xodim profili
                </h3>
                <p className="text-xs text-slate-500">
                  {historyEmployee.branch_name || historyEmployee.branch_id} · {historyEmployee.position}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryEmployee(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pt-3 pb-2 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setHistoryTab('profile')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    historyTab === 'profile'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Profil &amp; Statistika</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab('sales')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    historyTab === 'sales'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Savdo tarixi ({employeeSalesStats.count})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab('sessions')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    historyTab === 'sessions'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Kassa sessiyalari ({employeeSessions.length})</span>
                </button>
              </div>
              <div className="text-xs font-bold text-slate-700">
                Jami tushum: <span className="text-emerald-700">{formatMoney(employeeSalesStats.revenue)}</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {historyLoading ? (
                <div className="py-12 text-center text-slate-500 text-sm">Yuklanmoqda...</div>
              ) : historyTab === 'profile' ? (
                <div className="space-y-4">
                  {/* Daily, Monthly & Total Real Statistics */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <p className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                        Kunlik statistika (bugun)
                      </p>
                      <p className="text-lg font-black text-slate-900 mt-1">
                        {formatMoney(employeeSalesStats.todayRevenue)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {employeeSalesStats.todayCount} ta savdo
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <p className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <BarChart3 className="w-3.5 h-3.5 text-sky-600" />
                        Oylik statistika (joriy oy)
                      </p>
                      <p className="text-lg font-black text-slate-900 mt-1">
                        {formatMoney(employeeSalesStats.monthlyRevenue)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {employeeSalesStats.monthlyCount} ta savdo
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <p className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <Receipt className="w-3.5 h-3.5 text-red-600" />
                        Umumiy ko‘rsatkich
                      </p>
                      <p className="text-lg font-black text-slate-900 mt-1">
                        {formatMoney(employeeSalesStats.revenue)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {employeeSalesStats.count} ta jami chek
                      </p>
                    </div>
                  </div>

                  {/* Personal, Branch & Account Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl border border-slate-200 space-y-2">
                      <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                        Shaxsiy ma’lumotlar
                      </p>
                      <div className="text-xs space-y-1.5">
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Ism-familiya:</span>
                          <span className="font-bold text-slate-900 text-right">{historyEmployee.full_name}</span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Telefon:</span>
                          <span className="font-bold text-slate-900">{historyEmployee.phone_number}</span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Lavozim / Rol:</span>
                          <span className="font-bold text-slate-900">
                            {historyEmployee.position} ({(ROLE_LABELS[historyEmployee.role] || ROLE_LABELS.CASHIER).label})
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">ID raqami:</span>
                          <span className="font-mono text-[11px] text-slate-700">{historyEmployee.employee_id}</span>
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 space-y-2">
                      <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                        Filial va akkaunt holati
                      </p>
                      <div className="text-xs space-y-1.5">
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Filial:</span>
                          <span className="font-bold text-slate-900 text-right">
                            {historyEmployee.branch_name || historyEmployee.branch_id}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2 items-center">
                          <span className="text-slate-500">Akkaunt holati:</span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              (STATUS_LABELS[historyEmployee.status] || STATUS_LABELS.ACTIVE).color
                            }`}
                          >
                            {(STATUS_LABELS[historyEmployee.status] || STATUS_LABELS.ACTIVE).label}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Oxirgi faoliyat:</span>
                          <span className="font-semibold text-slate-700">
                            {formatDateTime(historyEmployee.last_login_at)}
                          </span>
                        </p>
                        <div className="pt-1">
                          <span className="text-slate-500 block mb-1">Biriktirilgan kassalar:</span>
                          <div className="flex flex-wrap gap-1">
                            {(historyEmployee.assigned_registers || []).length > 0 ? (
                              (historyEmployee.assigned_registers || []).map((reg) => (
                                <span
                                  key={reg}
                                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-mono font-bold"
                                >
                                  {reg}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">Kassa biriktirilmagan</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Permissions Snapshot */}
                  <div className="p-4 rounded-2xl border border-slate-200 space-y-2.5">
                    <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                      Berilgan ruxsatlar (Permissions)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PERMISSION_LABELS.map((perm) => {
                        const allowed = Boolean(historyEmployee.permissions?.[perm.key]);
                        return (
                          <div
                            key={perm.key}
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                              allowed
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                : 'bg-slate-50 border-slate-200 text-slate-400'
                            }`}
                          >
                            {allowed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>{perm.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : historyTab === 'sales' ? (
                employeeSales.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    Ushbu xodim tomonidan hali savdo amalga oshirilmagan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {employeeSales.map((sale) => (
                      <div
                        key={sale.id}
                        className="p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs text-slate-900">
                              #{sale.receiptNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                              {sale.paymentMethod}
                            </span>
                            {sale.register_id && (
                              <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-mono font-bold">
                                {sale.register_id}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {formatDateTime(sale.createdAt)} · Kassir chekdagi ismi:{' '}
                            <strong className="text-slate-700">
                              {sale.employee_name_snapshot || sale.cashierName}
                            </strong>
                          </p>
                        </div>
                        <div className="text-left sm:text-right">
                          <p className="text-sm font-black text-slate-900">
                            {formatMoney(sale.netPaidAmount ?? sale.totalAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500">{sale.items?.length || 0} ta mahsulot</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : employeeSessions.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-sm">
                  Ushbu xodimda POS sessiyalari hali qayd etilmagan.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {employeeSessions.map((sess) => (
                    <div
                      key={sess.session_id}
                      className="p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-slate-800">{sess.register_id}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black ${
                              sess.session_status === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700'
                                : sess.session_status === 'LOCKED'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {sess.session_status}
                          </span>
                          <span className="text-[11px] text-slate-500">{sess.branch_name_snapshot}</span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Boshlandi: {formatDateTime(sess.started_at)} · Oxirgi faollik:{' '}
                          {formatDateTime(sess.last_activity_at)}
                        </p>
                        {sess.ended_at && (
                          <p className="text-[11px] text-slate-400">
                            Yakunlandi: {formatDateTime(sess.ended_at)}
                            {sess.lock_reason ? ` (${sess.lock_reason})` : ''}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{sess.session_id}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
