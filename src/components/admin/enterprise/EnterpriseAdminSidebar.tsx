import React from 'react';
import {
  User,
  LayoutDashboard,
  Package,
  Layers,
  Coins,
  ShoppingCart,
  Users,
  Truck,
  FileText,
  BarChart3,
  Ticket,
  Crown,
  Building2,
  Settings,
  Bot,
  Activity,
  CreditCard,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  X,
  Sparkles,
  ArrowRight,
  LogOut,
  Printer,
  FileSpreadsheet,
  UserCheck,
  Image as ImageIcon,
} from 'lucide-react';
import { AdminUser } from '../../../types';

export interface SidebarNavProps {
  activeModule: string;
  onSelectModule: (moduleKey: string) => void;
  pendingOrdersCount?: number;
  lowStockCount?: number;
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

export const ENTERPRISE_NAV_ITEMS = [
  { id: 'profile', title: 'Admin Profile', icon: User, badge: null, category: 'main' },
  { id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard, badge: null, category: 'main' },
  { id: 'products', title: 'Mahsulotlar', icon: Package, badge: null, category: 'commerce' },
  { id: 'inventory', title: 'Ombor', icon: Layers, badge: null, category: 'commerce' },
  { id: 'smart_receiving', title: 'Aqlli kirim (AI)', icon: Sparkles, badge: 'AI', category: 'commerce' },
  { id: 'daily_report', title: 'Kunlik hisobot', icon: FileSpreadsheet, badge: 'Hisobot', category: 'commerce' },
  { id: 'pos', title: 'Kassa', icon: Coins, badge: null, category: 'commerce' },
  { id: 'orders', title: 'Buyurtmalar', icon: ShoppingCart, badge: 'orders', category: 'commerce' },
  { id: 'auto_printing', title: 'Avtomatik chek', icon: Printer, badge: 'XP-365B', category: 'commerce' },
  { id: 'customers', title: 'Mijozlar', icon: Users, badge: null, category: 'crm' },
  { id: 'delivery', title: 'Delivery', icon: Truck, badge: null, category: 'crm' },
  { id: 'analytics', title: 'Statistika', icon: BarChart3, badge: null, category: 'analytics' },
  { id: 'marketing', title: 'Marketing', icon: Ticket, badge: null, category: 'marketing' },
  { id: 'banners', title: 'Bannerlar', icon: ImageIcon, badge: null, category: 'marketing' },
  { id: 'admins', title: 'Adminlar', icon: Crown, badge: null, category: 'team', superAdminOnly: true },
  { id: 'pos_employees', title: 'Xodimlar va kassirlar', icon: Users, badge: 'POS', category: 'team', superAdminOnly: true },
  { id: 'branches', title: 'Filiallar', icon: Building2, badge: null, category: 'team' },
  { id: 'settings', title: 'Sozlamalar', icon: Settings, badge: null, category: 'system' },
  { id: 'sahar_ai', title: 'AI Yordamchi', icon: Bot, badge: 'PRO', category: 'ai' },
  { id: 'audit', title: 'Jurnallar', icon: Activity, badge: null, category: 'system' },
  { id: 'integrations', title: 'Integratsiyalar', icon: CreditCard, badge: null, category: 'system' },
  { id: 'security', title: 'Xavfsizlik', icon: ShieldCheck, badge: null, category: 'system' },
];

export const EnterpriseAdminSidebar: React.FC<SidebarNavProps> = ({
  activeModule,
  onSelectModule,
  pendingOrdersCount = 0,
  lowStockCount = 0,
  adminUser,
  isSuperAdmin,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  onLogout,
}) => {
  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs transition-opacity lg:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-linear-to-b from-[#180A0A] via-[#0E1322] to-[#0A0E1A] text-slate-200 border-r border-red-950/40 flex flex-col transition-all duration-300 shadow-2xl ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-linear-to-tr from-red-600 via-rose-600 to-amber-500 text-white flex items-center justify-center font-black text-lg shadow-md shadow-red-600/30 shrink-0">
              ⚡
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-heading font-black text-sm tracking-tight text-white uppercase">
                    SAHAR.UZ
                  </span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded-full bg-red-600/30 text-red-300 border border-red-500/40">
                    Retail
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 truncate">Professional Boshqaruv</p>
              </div>
            )}
          </div>

          {/* Desktop Collapse Toggle / Mobile Close */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isCollapsed ? 'Kengaytirish' : 'Yig‘ish'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Admin Short Badge */}
        {!isCollapsed && (
          <div className="px-3 py-2.5 mx-3 mt-3 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative">
                <div className="w-8 h-8 rounded-xl bg-linear-to-tr from-red-600 to-amber-500 flex items-center justify-center text-white font-bold text-xs uppercase shrink-0">
                  {adminUser?.name ? adminUser.name[0] : 'A'}
                </div>
                <span className="absolute -top-1 -right-1 text-xs">👑</span>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {adminUser?.name || 'Super Admin'}
                </p>
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span className="text-amber-300 font-extrabold uppercase">
                    {isSuperAdmin ? 'Super Admin' : 'Admin'}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectModule('profile');
                onCloseMobile();
              }}
              className="text-[10px] font-bold text-red-400 hover:text-red-300 px-2 py-1 rounded-lg bg-red-500/10 border border-red-500/20 cursor-pointer"
            >
              Profil
            </button>
          </div>
        )}

        {/* Navigation Items (Role-Scoped) */}
        <div className="flex-1 overflow-y-auto no-scrollbar py-3 px-2 space-y-1">
          {ENTERPRISE_NAV_ITEMS.filter((item) => {
            if (isSuperAdmin) return true;
            if ('superAdminOnly' in item && item.superAdminOnly) return false;
            const roleKey = String(adminUser?.role || '').toLowerCase().trim();
            if (roleKey === 'warehouse_operator') {
              return ['profile', 'dashboard', 'products', 'inventory', 'smart_receiving', 'branches'].includes(item.id);
            }
            if (roleKey === 'accountant') {
              return ['profile', 'dashboard', 'daily_report', 'analytics'].includes(item.id);
            }
            if (roleKey === 'delivery_operator' || roleKey === 'operator') {
              return ['profile', 'dashboard', 'orders', 'delivery', 'customers'].includes(item.id);
            }
            return true;
          }).map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            const isOrders = item.id === 'orders';
            const showBadge = isOrders && pendingOrdersCount > 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectModule(item.id);
                  onCloseMobile();
                }}
                title={isCollapsed ? item.title : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all group cursor-pointer text-left ${
                  isActive
                    ? 'bg-linear-to-r from-red-600 to-rose-700 text-white font-bold shadow-md shadow-red-700/30 border border-red-500/60'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
                    isActive ? 'text-white' : 'text-slate-400 group-hover:text-red-400'
                  }`}
                />
                {!isCollapsed && (
                  <span className="flex-1 truncate tracking-tight">{item.title}</span>
                )}
                {!isCollapsed && showBadge && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-red-500 text-white animate-pulse">
                    {pendingOrdersCount}
                  </span>
                )}
                {!isCollapsed && item.badge && !showBadge && (
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[9px] font-extrabold uppercase ${
                      item.badge === 'PRO' || item.badge === 'AI'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom SAHAR AI Card */}
        <div className="p-3 border-t border-white/10 shrink-0">
          {!isCollapsed ? (
            <div
              onClick={() => {
                onSelectModule('sahar_ai');
                onCloseMobile();
              }}
              className="p-3 rounded-2xl bg-linear-to-br from-purple-950/60 via-indigo-950/50 to-slate-900 border border-purple-500/30 hover:border-purple-400/60 transition-all cursor-pointer shadow-lg group"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-lg bg-purple-500 text-white flex items-center justify-center text-[11px] shadow-xs">
                    🤖
                  </div>
                  <span className="text-xs font-black text-purple-200 tracking-tight">
                    SAHAR AI Yordamchi
                  </span>
                </div>
                <span className="text-[9px] font-bold text-emerald-400 bg-emerald-950/80 px-1.5 py-0.5 rounded-full border border-emerald-500/30">
                  Faol
                </span>
              </div>
              <p className="text-[10px] text-slate-300 leading-tight">
                Savdo, qoldiq va hisobotlarni sun’iy intellektdan so‘rang
              </p>
              <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-purple-300 group-hover:text-purple-200">
                <span>Savol berish</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onSelectModule('sahar_ai');
                onCloseMobile();
              }}
              className="w-full py-2.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 flex items-center justify-center transition-all cursor-pointer border border-purple-500/40"
              title="SAHAR AI Yordamchi"
            >
              🤖
            </button>
          )}

          {/* Quick Exit / Logout Row */}
          {!isCollapsed && (
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>v2.8 Enterprise</span>
              <button
                type="button"
                onClick={onLogout}
                className="hover:text-rose-400 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Chiqish</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
