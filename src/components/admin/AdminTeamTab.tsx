import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  Key,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  Phone,
  Lock,
  Search,
  Check,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { AdminUser, AdminPermission, Branch, isSuperAdminIdentity } from '../../types';
import { useApp } from '../../context/AppContext';
import { SwipeToDelete } from '../common/SwipeToDelete';

const ALL_PERMISSIONS: Array<{ key: AdminPermission; label: string; group: string; isSensitive?: boolean }> = [
  { key: 'dashboard.read', label: 'Dashboard ko‘rish', group: 'Dashboard' },
  { key: 'orders.read', label: 'Buyurtmalarni ko‘rish', group: 'Buyurtmalar' },
  { key: 'orders.update', label: 'Buyurtma holatini o‘zgartirish', group: 'Buyurtmalar' },
  { key: 'orders.manage', label: 'Buyurtmalarni to‘liq boshqarish', group: 'Buyurtmalar' },
  { key: 'products.read', label: 'Mahsulotlarni ko‘rish', group: 'Mahsulotlar' },
  { key: 'products.create', label: 'Yangi mahsulot qo‘shish', group: 'Mahsulotlar' },
  { key: 'products.update', label: 'Mahsulotni tahrirlash & sotuv narxi', group: 'Mahsulotlar' },
  { key: 'products.delete', label: 'Mahsulotni o‘chirish', group: 'Mahsulotlar' },
  { key: 'categories.read', label: 'Kategoriyalarni ko‘rish', group: 'Kategoriyalar' },
  { key: 'categories.create', label: 'Kategoriya yaratish', group: 'Kategoriyalar' },
  { key: 'categories.update', label: 'Kategoriyani tahrirlash', group: 'Kategoriyalar' },
  { key: 'categories.delete', label: 'Kategoriyani o‘chirish', group: 'Kategoriyalar' },
  { key: 'PRODUCT_COST_VIEW', label: 'Maxfiy tannarxni ko‘rish (PRODUCT_COST_VIEW)', group: 'Maxfiy Moliya & Tannarx', isSensitive: true },
  { key: 'PRODUCT_COST_EDIT', label: 'Maxfiy tannarxni tahrirlash (PRODUCT_COST_EDIT)', group: 'Maxfiy Moliya & Tannarx', isSensitive: true },
  { key: 'PROFIT_VIEW', label: 'Sof foyda va marjani ko‘rish (PROFIT_VIEW)', group: 'Maxfiy Moliya & Tannarx', isSensitive: true },
  { key: 'FINANCE_VIEW', label: 'Moliya va hisobotlarni ko‘rish (FINANCE_VIEW)', group: 'Maxfiy Moliya & Tannarx', isSensitive: true },
  { key: 'inventory.manage', label: 'Ombor qoldiqlarini boshqarish', group: 'Ombor & Qoldiq' },
  { key: 'inventory.alerts.read', label: 'Kam qolganlar ogohlantirishlari', group: 'Ombor & Qoldiq' },
  { key: 'statistics.read', label: 'Biznes tahlil va statistikalar', group: 'Statistika' },
  { key: 'customers.read', label: 'Mijozlar ro‘yxatini ko‘rish', group: 'Mijozlar' },
  { key: 'customers.update', label: 'Mijoz ma‘lumotlarini tahrirlash', group: 'Mijozlar' },
  { key: 'delivery.read', label: 'Yetkazish parametrlarini ko‘rish', group: 'Yetkazish' },
  { key: 'delivery.update', label: 'Yetkazish narxlarini sozlash', group: 'Yetkazish' },
  { key: 'cashier.dashboard.view', label: 'Kassir ish stoli va ko‘rsatkichlar', group: 'Kassa & Cashback' },
  { key: 'cashier.customer.search', label: 'Mijozni qidirish & Balansni ko‘rish', group: 'Kassa & Cashback' },
  { key: 'cashier.qr.scan', label: 'QR kod skanerlash', group: 'Kassa & Cashback' },
  { key: 'cashier.sale.create', label: 'Kassada savdo yaratish va chek berish', group: 'Kassa & Cashback' },
  { key: 'cashier.cashback.create', label: 'Kassa orqali cashback hisoblash', group: 'Kassa & Cashback' },
  { key: 'cashier.sale.history', label: 'Kassa savdolar tarixini ko‘rish', group: 'Kassa & Cashback' },
  { key: 'cashier.receipt.print', label: 'Chek chiqarish va Telegramga yuborish', group: 'Kassa & Cashback' },
  { key: 'support_phone.update', label: 'Qo‘llab-quvvatlash telefonini o‘zgartirish', group: 'Tizim' },
  { key: 'settings.update', label: 'Tizim sozlamalarini yangilash', group: 'Tizim' },
];

export const AdminTeamTab: React.FC = () => {
  const { showToast } = useApp();
  const [admins, setAdmins] = useState<AdminUser[]>(() => db.getAdmins());
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminUser | null>(null);

  // Current session
  const currentSession = authService.getAdminSession();
  const isSuperAdmin = currentSession.user?.role === 'super_admin';

  const [branches, setBranches] = useState<Branch[]>(() => db.getBranches(true));

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    username: '',
    role: 'admin' as AdminUser['role'],
    status: 'Faol' as 'Faol' | 'Nofaol',
    telegram_id: '',
    branch_id: '',
    pos_register_id: 'KASSA-01',
    permissions: ['dashboard.read', 'orders.read', 'orders.update'] as AdminPermission[],
  });

  // Smart User Lookup for fast role assignment
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<any[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  useEffect(() => {
    if (!userSearchQuery.trim() || userSearchQuery.trim().length < 2) {
      setUserSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingUsers(true);
      try {
        const res = await fetch(`/api/admin/users/search?q=${encodeURIComponent(userSearchQuery.trim())}`, {
          headers: {
            'X-Admin-Token': authService.getAdminToken() || '',
          },
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.users)) {
          setUserSearchResults(data.users);
        } else {
          // Fallback to local database search
          const q = userSearchQuery.toLowerCase();
          const localCusts = db.getCustomers().filter(
            (c) =>
              (c.name && c.name.toLowerCase().includes(q)) ||
              (c.phone && c.phone.includes(q)) ||
              (c.username && c.username.toLowerCase().includes(q))
          );
          setUserSearchResults(
            localCusts.slice(0, 10).map((c) => ({
              id: c.id,
              name: c.name,
              phone: c.phone,
              username: c.username,
              telegram_id: c.telegram_user_id || c.telegramId,
              current_role: c.role || 'customer',
            }))
          );
        }
      } catch {
        // Local fallback
        const q = userSearchQuery.toLowerCase();
        const localCusts = db.getCustomers().filter(
          (c) =>
            (c.name && c.name.toLowerCase().includes(q)) ||
            (c.phone && c.phone.includes(q)) ||
            (c.username && c.username.toLowerCase().includes(q))
        );
        setUserSearchResults(
          localCusts.slice(0, 10).map((c) => ({
            id: c.id,
            name: c.name,
            phone: c.phone,
            username: c.username,
            telegram_id: c.telegram_user_id || c.telegramId,
            current_role: c.role || 'customer',
          }))
        );
      } finally {
        setIsSearchingUsers(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [userSearchQuery]);

  const handleSelectUserFromSearch = (user: any) => {
    setFormData((prev) => ({
      ...prev,
      name: user.name || prev.name,
      phone: user.phone || prev.phone,
      username: user.username ? user.username.replace(/^@/, '') : prev.username,
      telegram_id: user.telegram_id || prev.telegram_id,
    }));
    setUserSearchQuery('');
    setUserSearchResults([]);
    showToast(`Mijoz tanlandi: ${user.name}`, 'info');
  };

  const handleRoleChange = (newRole: AdminUser['role']) => {
    let presetPermissions: AdminPermission[] = [];
    if (newRole === 'cashier') {
      presetPermissions = [
        'cashier.dashboard.view',
        'cashier.customer.search',
        'cashier.qr.scan',
        'cashier.sale.create',
        'cashier.cashback.create',
        'cashier.sale.history',
        'cashier.receipt.print',
        'products.read',
      ];
    } else if (newRole === 'operator' || newRole === 'delivery_operator') {
      presetPermissions = ['orders.read', 'orders.update', 'products.read', 'customers.read', 'delivery.read'];
    } else if (newRole === 'courier') {
      presetPermissions = ['orders.read', 'orders.update', 'delivery.read'];
    } else if (newRole === 'warehouse_manager' || newRole === 'warehouse') {
      presetPermissions = ['dashboard.read', 'products.read', 'products.update', 'inventory.manage', 'inventory.alerts.read'];
    } else if (newRole === 'manager' || newRole === 'branch_manager') {
      presetPermissions = [
        'dashboard.read',
        'orders.read',
        'orders.update',
        'orders.manage',
        'products.read',
        'products.update',
        'categories.read',
        'inventory.manage',
        'customers.read',
        'cashier.dashboard.view',
        'cashier.sale.history',
      ];
    } else {
      presetPermissions = [
        'dashboard.read',
        'orders.read',
        'orders.update',
        'products.read',
        'categories.read',
      ];
    }

    setFormData((prev) => ({
      ...prev,
      role: newRole,
      permissions: presetPermissions,
    }));
  };

  const [isLoadingAdmins, setIsLoadingAdmins] = useState(false);

  const fetchAdminsFromServer = async () => {
    setIsLoadingAdmins(true);
    try {
      const [res, brRes] = await Promise.all([
        fetch('/api/admin/admins', {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }),
        fetch('/api/admin/branches?includeArchived=false', {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        }).catch(() => null),
      ]);
      if (brRes && brRes.ok) {
        const brData = await brRes.json();
        if (brData.success && Array.isArray(brData.branches)) {
          setBranches(brData.branches);
        }
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.admins)) {
          // Update db and local state
          data.admins.forEach((adm: AdminUser) => {
            if (db.getAdminById(adm.id)) {
              db.updateAdmin(adm.id, adm);
            } else {
              db.insertAdmin(adm);
            }
          });
          setAdmins(db.getAdmins());
        }
      }
    } catch {
      // safe fallback
    } finally {
      setIsLoadingAdmins(false);
    }
  };

  useEffect(() => {
    fetchAdminsFromServer();
    const unsub = db.subscribe(() => {
      setAdmins(db.getAdmins());
      setBranches(db.getBranches(true));
    });
    return () => unsub();
  }, []);

  const handleOpenCreate = () => {
    setEditingAdmin(null);
    const defaultBranch = branches.find((b) => b.is_default_branch) || branches[0];
    setFormData({
      name: '',
      phone: '+998 ',
      username: '',
      role: 'branch_manager',
      status: 'Faol',
      telegram_id: '',
      branch_id: defaultBranch?.id || '',
      pos_register_id: 'KASSA-01',
      permissions: [
        'dashboard.read',
        'orders.read',
        'orders.update',
        'products.read',
        'categories.read',
        'inventory.manage',
        'customers.read',
      ],
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (admin: AdminUser) => {
    setEditingAdmin(admin);
    const defaultBranch = branches.find((b) => b.is_default_branch) || branches[0];
    setFormData({
      name: admin.name,
      phone: admin.phone || '',
      username: admin.username,
      role: admin.role,
      status: admin.status,
      telegram_id: admin.telegram_id || '',
      branch_id: admin.branch_id || (admin.role === 'super_admin' ? '' : defaultBranch?.id || ''),
      pos_register_id: admin.pos_register_id || 'KASSA-01',
      permissions: admin.permissions || [],
    });
    setIsModalOpen(true);
  };

  const handleTogglePermission = (perm: AdminPermission) => {
    setFormData((prev) => {
      const exists = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm],
      };
    });
  };

  const handleSelectAllPermissions = () => {
    // Exclude highly sensitive financial & cost permissions from bulk selection
    // Super Admin must explicitly check them individually
    setFormData((prev) => ({
      ...prev,
      permissions: ALL_PERMISSIONS.filter((p) => !p.isSensitive).map((p) => p.key),
    }));
    showToast('Barcha operatsion huquqlar belgilandi. Maxfiy tannarx va moliya huquqlari xavfsizlik uchun alohida tanlanishi lozim.', 'info');
  };

  const handleClearPermissions = () => {
    setFormData((prev) => ({
      ...prev,
      permissions: ['dashboard.read', 'orders.read'],
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      showToast('Ism va telefon raqami talab qilinadi', 'warning');
      return;
    }

    const assignedBranchObj = branches.find((b) => b.id === formData.branch_id);
    const branchPayload =
      formData.role === 'super_admin'
        ? { branch_id: undefined, branch: undefined }
        : {
            branch_id: formData.branch_id || undefined,
            branch: assignedBranchObj?.name || undefined,
            pos_register_id: formData.pos_register_id.trim() || 'KASSA-01',
          };

    if (editingAdmin) {
      db.updateAdmin(editingAdmin.id, {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        username: formData.username.trim() || formData.name.toLowerCase().replace(/\s+/g, '_'),
        role: formData.role,
        status: formData.status,
        telegram_id: formData.telegram_id.trim() || undefined,
        permissions: formData.permissions,
        ...branchPayload,
      });

      if (formData.telegram_id.trim()) {
        const cust = db.getCustomerByTelegramId(formData.telegram_id.trim());
        if (cust) {
          cust.role = formData.role as any;
          db.insertOrUpdateCustomer(cust);
        }
      }

      // Sync with server endpoint
      fetch(`/api/admin/admins/${editingAdmin.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          name: formData.name.trim(),
          phone: formData.phone.trim(),
          username: formData.username.trim() || formData.name.toLowerCase().replace(/\s+/g, '_'),
          role: formData.role,
          status: formData.status,
          telegram_id: formData.telegram_id.trim() || undefined,
          permissions: formData.permissions,
          ...branchPayload,
        }),
      }).catch(() => {});

      showToast(`Xodim ma'lumotlari yangilandi: ${formData.name}`, 'success');
    } else {
      const newAdmin: AdminUser = {
        id: `adm-${Date.now()}`,
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        username: formData.username.trim() || formData.name.toLowerCase().replace(/\s+/g, '_'),
        role: formData.role,
        status: formData.status,
        is_active: formData.status === 'Faol',
        telegram_id: formData.telegram_id.trim() || undefined,
        permissions: formData.permissions,
        created_at: new Date().toISOString(),
        ...branchPayload,
      };
      db.insertAdmin(newAdmin);

      if (formData.telegram_id.trim()) {
        const cust = db.getCustomerByTelegramId(formData.telegram_id.trim());
        if (cust) {
          cust.role = formData.role as any;
          db.insertOrUpdateCustomer(cust);
        }
      }

      // Sync with server endpoint
      fetch('/api/admin/admins', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(newAdmin),
      }).catch(() => {});

      showToast(`Yangi xodim biriktirildi: ${newAdmin.name} (${newAdmin.role.toUpperCase()})`, 'success');
    }

    setIsModalOpen(false);
  };

  const deleteAdminViaApi = async (admin: AdminUser) => {
    if (
      admin.role === 'super_admin' ||
      admin.id === 'adm-super' ||
      isSuperAdminIdentity({ telegramId: admin.telegram_id, username: admin.username })
    ) {
      throw new Error('Bosh Administratordan (Super Admin) o‘chirib bo‘lmaydi');
    }
    const res = await fetch(`/api/admin/admins/${encodeURIComponent(admin.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        ...authService.getAdminAuthHeaders(),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Administratorni o‘chirib bo‘lmadi');
    }
    db.deleteAdmin(admin.id);
    setAdmins(db.getAdmins());
  };

  const handleDelete = async (admin: AdminUser) => {
    if (
      admin.role === 'super_admin' ||
      admin.id === 'adm-super' ||
      isSuperAdminIdentity({ telegramId: admin.telegram_id, username: admin.username })
    ) {
      showToast('Bosh Administratordan (Super Admin) o‘chirib bo‘lmaydi', 'warning');
      return;
    }

    if (confirm(`${admin.name} administratorini butunlay o‘chirishni (revocation) tasdiqlaysizmi?\nO‘chirilgandan so‘ng server qayta ishga tushsa ham bu admin qayta tiklanmaydi.`)) {
      try {
        await deleteAdminViaApi(admin);
        showToast(`${admin.name} administratorlikdan o‘chirildi va uning huquqlari bekor qilindi`, 'info');
      } catch (err: any) {
        showToast(err?.message || 'Administratorni o‘chirib bo‘lmadi', 'warning');
      }
    }
  };

  const handleToggleStatus = (admin: AdminUser) => {
    if (admin.role === 'super_admin') return;
    const newStatus = admin.status === 'Faol' ? 'Nofaol' : 'Faol';
    const is_active = newStatus === 'Faol';
    db.updateAdmin(admin.id, { status: newStatus, is_active });
    fetch(`/api/admin/admins/${admin.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': authService.getAdminToken() || '',
      },
      body: JSON.stringify({ status: newStatus, is_active }),
    }).catch(() => {});
    showToast(`${admin.name} holati: ${newStatus}`, 'info');
  };

  const filteredAdmins = admins.filter((a) => {
    const q = search.toLowerCase();
    return (
      a.name.toLowerCase().includes(q) ||
      a.username.toLowerCase().includes(q) ||
      (a.phone && a.phone.includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="p-1.5 bg-red-500/10 text-red-600 rounded-xl">
                <ShieldCheck className="w-5 h-5" />
              </span>
              Administratorlar & Ruxsatlar Tizimi
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-red-600 text-white">
              Super Admin Control
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Menejerlar (Azizbek, Dilshod va h.k.) uchun shaxsiy ruxsatlar (RBAC) va xavfsizlikni boshqarish.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchAdminsFromServer}
            disabled={isLoadingAdmins}
            className="p-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-xl transition-all"
            title="Ro‘yxatni yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingAdmins ? 'animate-spin' : ''}`} />
          </button>

          {isSuperAdmin && (
            <button
              onClick={handleOpenCreate}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all"
            >
              <UserPlus className="w-4 h-4" />
              <span>Yangi Admin Qo‘shish</span>
            </button>
          )}
        </div>
      </div>

      {/* Super Admin Notice Card */}
      <div className="p-4 bg-linear-to-r from-stone-900 via-zinc-900 to-stone-950 text-white rounded-2xl border border-zinc-700/50 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-linear-to-tr from-amber-500 to-red-600 flex items-center justify-center text-white font-black text-lg shadow-inner">
            👑
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-white">Bosh Administrator (Super Admin):</span>
              <span className="px-2 py-0.5 bg-amber-400/20 text-amber-300 text-[11px] font-black rounded-lg font-mono">
                {(() => {
                  const superAdm = admins.find((a) => a.role === 'super_admin');
                  const tgId = superAdm?.telegram_id;
                  const uname = superAdm?.username ? `@${String(superAdm.username).replace(/^@+/, '')}` : '';
                  if (tgId && uname) return `Telegram ID: ${tgId} (${uname})`;
                  if (tgId) return `Telegram ID: ${tgId}`;
                  return 'Yagona Super Admin (RBAC)';
                })()}
              </span>
            </div>
            <p className="text-xs text-zinc-300 mt-0.5">
              Super Admin • To‘liq tizim, moliya, ombor va xodimlar boshqaruvi
            </p>
          </div>
        </div>

        <div className="text-xs bg-white/10 px-3 py-1.5 rounded-xl text-zinc-300 font-mono">
          Faol adminlar soni: <strong>{admins.length} nafar</strong>
        </div>
      </div>

      {/* Search Filter */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Admin ismi, username yoki telefon orqali qidirish..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
          />
        </div>
      </div>

      {/* Admins List (Responsive Swipeable Rows) */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="hidden md:grid md:grid-cols-12 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-bold uppercase text-[10px] py-3 px-4 gap-2">
          <div className="col-span-3">Administrator</div>
          <div className="col-span-3">Aloqa & Telegram</div>
          <div className="col-span-2">Roli</div>
          <div className="col-span-2">Ruxsatlar</div>
          <div className="col-span-1">Holati</div>
          <div className="col-span-1 text-right">Amallar</div>
        </div>
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {filteredAdmins.map((admin) => {
            const isSuper =
              admin.role === 'super_admin' ||
              admin.id === 'adm-super' ||
              isSuperAdminIdentity({ telegramId: admin.telegram_id, username: admin.username });
            return (
              <SwipeToDelete
                key={admin.id}
                itemId={admin.id}
                scope="admin-team"
                disabled={!isSuperAdmin || isSuper}
                confirmRequired
                confirmTitle="Administratorni o‘chirish"
                confirmMessage={`"${admin.name}" administratorini butunlay o‘chirib, uning barcha huquqlarini bekor qilmoqchimisiz?`}
                confirmLabel="O‘chirish"
                deleteLabel="O‘chirish"
                successMessage={`${admin.name} o‘chirildi`}
                roundedClassName="rounded-none"
                onDelete={() => deleteAdminViaApi(admin)}
              >
                <div className="bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 py-3.5 px-4 grid grid-cols-1 md:grid-cols-12 items-center gap-3 md:gap-2 text-xs">
                  <div className="md:col-span-3 flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                        isSuper
                          ? 'bg-red-600 text-white shadow-md'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {admin.name[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <span className="truncate">{admin.name}</span>
                        {isSuper && (
                          <span className="px-1.5 py-0.2 bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 text-[9px] font-black rounded-md shrink-0">
                            BOSH
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono truncate">@{admin.username}</div>
                    </div>
                  </div>

                  <div className="md:col-span-3 font-mono text-zinc-600 dark:text-zinc-400">
                    <div>{admin.phone || '—'}</div>
                    {admin.telegram_id && (
                      <div className="text-[10px] text-sky-500 font-bold">TG ID: {admin.telegram_id}</div>
                    )}
                  </div>

                  <div className="md:col-span-2 flex flex-wrap items-center gap-1.5 md:block">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                        admin.role === 'super_admin'
                          ? 'bg-red-100 dark:bg-red-950/60 text-red-600'
                          : admin.role === 'branch_manager' || admin.role === 'manager'
                          ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-600'
                          : admin.role === 'warehouse_manager' || admin.role === 'warehouse'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : admin.role === 'cashier'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          : admin.role === 'courier'
                          ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-600'
                          : admin.role === 'operator' || admin.role === 'delivery_operator'
                          ? 'bg-cyan-100 dark:bg-cyan-950/60 text-cyan-600'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {admin.role === 'super_admin'
                        ? 'Super Admin'
                        : admin.role === 'branch_manager'
                        ? 'Filial Menejeri'
                        : admin.role === 'manager'
                        ? 'Menejer'
                        : admin.role === 'warehouse_manager' || admin.role === 'warehouse'
                        ? 'Ombor Menejeri'
                        : admin.role === 'cashier'
                        ? 'Kassir'
                        : admin.role === 'courier'
                        ? 'Kuryer'
                        : admin.role === 'delivery_operator'
                        ? 'Yetkazish Operatori'
                        : admin.role === 'operator'
                        ? 'Operator'
                        : 'Admin'}
                    </span>
                    {!isSuper && (admin.branch || admin.branch_id) && (
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400 font-semibold mt-1 truncate">
                        🏢 {branches.find((b) => b.id === admin.branch_id)?.name || admin.branch || admin.branch_id}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    {isSuper ? (
                      <span className="text-[11px] font-bold text-emerald-600">To‘liq Cheksiz (Barchasi)</span>
                    ) : (
                      <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                        {admin.permissions?.length || 0} ta ruxsat
                      </span>
                    )}
                  </div>

                  <div className="md:col-span-1">
                    <button
                      onClick={() => handleToggleStatus(admin)}
                      disabled={isSuper}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                        admin.status === 'Faol'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400'
                      } ${!isSuper ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}
                    >
                      {admin.status === 'Faol' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{admin.status}</span>
                    </button>
                  </div>

                  <div className="md:col-span-1 flex items-center justify-end gap-1.5">
                    <button
                      onClick={() => handleOpenEdit(admin)}
                      className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                      title="Tahrirlash"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {!isSuper && isSuperAdmin && (
                      <button
                        onClick={() => handleDelete(admin)}
                        className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </SwipeToDelete>
            );
          })}
        </div>
      </div>

      {/* Create / Edit Admin Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  {editingAdmin ? 'Administratorni Tahrirlash' : 'Yangi Administrator Qo‘shish'}
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Xodim shaxsiy ma’lumotlari va tizim ruxsatlarini belgilang
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Quick Customer / Telegram User Search */}
              {!editingAdmin && (
                <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 p-3 rounded-2xl">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <span>⚡</span>
                      <span>Mijoz yoki Telegram foydalanuvchini qidirish</span>
                    </label>
                    {isSearchingUsers && (
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 animate-pulse">
                        Qidirilmoqda...
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="Telefon raqam yoki @username yozing..."
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {userSearchResults.length > 0 && (
                    <div className="mt-2 max-h-40 overflow-y-auto bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-800 divide-y divide-zinc-100 dark:divide-zinc-800 shadow-sm">
                      {userSearchResults.map((u: any) => (
                        <button
                          key={u.id || u.telegram_id}
                          type="button"
                          onClick={() => handleSelectUserFromSearch(u)}
                          className="w-full px-3 py-2 text-left hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center justify-between transition-colors"
                        >
                          <div>
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {u.name || 'Noma‘lum'}
                            </div>
                            <div className="text-[11px] text-zinc-500 font-mono">
                              {u.phone || ''} {u.username ? `(${u.username})` : ''}
                            </div>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                            Tanlash
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Ism Familiya *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Masalan: Azizbek Karimov"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Telefon Raqami *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+998 90 123 45 67"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Login / Username
                  </label>
                  <input
                    type="text"
                    placeholder="azizbek_admin"
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Telegram ID (Ixtiyoriy)
                  </label>
                  <input
                    type="text"
                    placeholder="Masalan: 12345678"
                    value={formData.telegram_id}
                    onChange={(e) => setFormData({ ...formData, telegram_id: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Roli
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) => handleRoleChange(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-bold"
                  >
                    <option value="branch_manager">Filial Menejeri (Filial boshqaruvi)</option>
                    <option value="cashier">Kassir (Filial POS Kassa va Cashback)</option>
                    <option value="warehouse_manager">Ombor Menejeri (Filial ombori va kirim)</option>
                    <option value="delivery_operator">Yetkazish Operatori (Filial buyurtmalari)</option>
                    <option value="admin">Admin (Buyurtma va Katalog)</option>
                    <option value="manager">Menejer (Ombor va Mijozlar)</option>
                    <option value="operator">Operator (Faqat Buyurtma)</option>
                    <option value="courier">Kuryer (Yetkazib berish)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Holati
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-bold"
                  >
                    <option value="Faol">Faol (Kirish mumkin)</option>
                    <option value="Nofaol">Nofaol (Bloklangan)</option>
                  </select>
                </div>

                {formData.role !== 'super_admin' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                        Biriktirilgan filial (Branch Isolation) *
                      </label>
                      <select
                        value={formData.branch_id}
                        onChange={(e) => setFormData({ ...formData, branch_id: e.target.value })}
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-bold"
                      >
                        <option value="">Filialni tanlang...</option>
                        {branches
                          .filter((b) => b.status !== 'ARCHIVED')
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} {b.code ? `(${b.code})` : ''}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                        Kassa apparati / Register ID
                      </label>
                      <input
                        type="text"
                        placeholder="KASSA-01"
                        value={formData.pos_register_id}
                        onChange={(e) => setFormData({ ...formData, pos_register_id: e.target.value })}
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 font-mono"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Granular Permissions (RBAC) */}
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                    Shaxsiy Ruxsatlar (RBAC Permissions)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllPermissions}
                      className="text-[10px] text-red-600 hover:underline font-bold"
                    >
                      Barchasini tanlash
                    </button>
                    <span className="text-zinc-300">•</span>
                    <button
                      type="button"
                      onClick={handleClearPermissions}
                      className="text-[10px] text-zinc-400 hover:underline font-bold"
                    >
                      Tozalash
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {ALL_PERMISSIONS.map((perm) => {
                    const isChecked = formData.permissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`p-2 rounded-xl border flex items-center gap-2.5 cursor-pointer text-xs transition-all ${
                          isChecked
                            ? 'bg-red-50/50 dark:bg-red-950/20 border-red-300 dark:border-red-800 text-zinc-900 dark:text-zinc-100 font-bold'
                            : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleTogglePermission(perm.key)}
                          className="rounded text-red-600 focus:ring-red-500 w-3.5 h-3.5"
                        />
                        <span className="text-[11px] leading-tight">{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded-xl"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-sm"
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
