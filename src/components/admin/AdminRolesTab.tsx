import React, { useState } from 'react';
import {
  ShieldCheck,
  Shield,
  Crown,
  Lock,
  CheckCircle2,
  XCircle,
  Users,
  Key,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { AdminPermission, SUPER_ADMIN_TELEGRAM_ID } from '../../types';

interface RoleDefinition {
  id: string;
  name: string;
  titleUz: string;
  badgeColor: string;
  badgeBg: string;
  isExclusive?: boolean;
  exclusiveTelegramId?: string;
  description: string;
  permissionsCount: number;
  permissions: string[];
}

const ROLES: RoleDefinition[] = [
  {
    id: 'super_admin',
    name: 'SUPER_ADMIN',
    titleUz: 'Bosh Boshqaruvchi (Global)',
    badgeColor: 'text-amber-300',
    badgeBg: 'bg-amber-500/20 border-amber-500/40',
    isExclusive: true,
    description:
      'Tizimning to‘liq egasi. Global Barcha filiallar va alohida filial kontekstini almashtira oladi, migratsiya, rollar, moliya va xavfsizlikni boshqaradi.',
    permissionsCount: 32,
    permissions: [
      'Barcha modullar va filiallar (*)',
      'Global <-> Filial kontekstini almashtirish',
      'Filiallar, omborlar va kassalarni yaratish/o‘chirish',
      'Buyurtmani boshqa filialga o‘tkazish (Transfer Branch)',
      'Tannarx, sof foyda (COGS) va moliyaviy audit',
      'Migratsiya dry-run, apply va rollback nazorati',
    ],
  },
  {
    id: 'admin',
    name: 'ADMIN',
    titleUz: 'Tizim Administratori',
    badgeColor: 'text-emerald-400',
    badgeBg: 'bg-emerald-500/20 border-emerald-500/40',
    description:
      'Biriktirilgan filiallar doirasida do‘kon operatsion faoliyatini, buyurtmalarni, katalogni va xodimlarni boshqaruvchi.',
    permissionsCount: 18,
    permissions: [
      'Biriktirilgan filial buyurtmalari va POS savdosi',
      'Mahsulotlar va filial narxlari/qoldiqlarini tahrirlash',
      'Mijozlar va aksiyalarni boshqarish',
      'Kuryerlar va yetkazib berishni nazorat qilish',
    ],
  },
  {
    id: 'branch_manager',
    name: 'BRANCH_MANAGER',
    titleUz: 'Filial Boshqaruvchisi',
    badgeColor: 'text-indigo-300',
    badgeBg: 'bg-indigo-500/20 border-indigo-500/40',
    description:
      'O‘ziga biriktirilgan filial(lar) bo‘yicha to‘liq operatsion rahbar. Boshqa filiallar ma’lumotiga kira olmaydi (403).',
    permissionsCount: 16,
    permissions: [
      'O‘z filialining kassalari, smenalari va savdosi',
      'Filial ombori, kirim, inventarizatsiya va qurilmalar',
      'Filial kassirlari va xodimlari PIN boshqaruvi',
      'Filial kunlik moliyaviy hisoboti va xarajatlari',
    ],
  },
  {
    id: 'cashier',
    name: 'CASHIER',
    titleUz: 'Kassir (POS)',
    badgeColor: 'text-cyan-300',
    badgeBg: 'bg-cyan-500/20 border-cyan-500/40',
    description:
      'Faqat biriktirilgan filial va faol kassa sessiyasi doirasida savdo, qaytarish, keshbek va terminal to‘lovlarini amalga oshiradi.',
    permissionsCount: 8,
    permissions: [
      'POS kassa smenasini ochish va yopish',
      'Savdo (naqd, karta, bank terminal) va chek chop etish',
      'Mijoz QR kodini skanerlash va keshbek yechish',
      'O‘z filialining narx va qoldig‘ini ko‘rish',
    ],
  },
  {
    id: 'warehouse_operator',
    name: 'WAREHOUSE_OPERATOR',
    titleUz: 'Ombor Operatori',
    badgeColor: 'text-teal-300',
    badgeBg: 'bg-teal-500/20 border-teal-500/40',
    description:
      'Faqat ombor, kirim nakladnoylari, inventarizatsiya va filiallararo transfer bilan ishlaydi. Moliya va kassa sozlamalariga kira olmaydi.',
    permissionsCount: 7,
    permissions: [
      'Filial omboriga tovar kirim qilish va nakladnoy OCR',
      'Qoldiq tuzatish va inventarizatsiya (Stocktake)',
      'Filiallararo transfer so‘rovi yuborish va qabul qilish',
      'Partiyalar va yaroqlilik muddatini (FEFO) kuzatish',
    ],
  },
  {
    id: 'accountant',
    name: 'ACCOUNTANT',
    titleUz: 'Buxgalter / Moliyachi',
    badgeColor: 'text-amber-200',
    badgeBg: 'bg-amber-500/15 border-amber-400/30',
    description:
      'Moliya, tannarx, foyda, xarajatlar va hisobotlarni ko‘radi/eksport qiladi. Kassa va ombor harakatlarini o‘zgartira olmaydi.',
    permissionsCount: 7,
    permissions: [
      'Moliyaviy tahlil va sof foyda (COGS) hisobotlari',
      'Kassa oqimi va bank terminal reconciliation ko‘rish',
      'Xarajatlar va ta’minotchilar qarzdorligi nazorati',
      'CSV / Excel / PDF boshqaruv eksportlari',
    ],
  },
  {
    id: 'courier',
    name: 'COURIER',
    titleUz: 'Kuryer',
    badgeColor: 'text-orange-300',
    badgeBg: 'bg-orange-500/20 border-orange-500/40',
    description:
      'Faqat o‘ziga biriktirilgan filial(lar) buyurtmalarini ko‘radi, qabul qiladi va yetkazadi. Boshqa filial buyurtmalariga kirish 403 bilan bloklanadi.',
    permissionsCount: 5,
    permissions: [
      'Faqat o‘z filialining bo‘sh buyurtmalarini ko‘rish',
      'Buyurtmani qabul qilish va yetkazildi belgilash',
      'GPS lokatsiya va kuryer holatini yangilash',
    ],
  },
  {
    id: 'delivery_operator',
    name: 'DELIVERY_OPERATOR',
    titleUz: 'Yetkazib Berish Operatori (Dispetcher)',
    badgeColor: 'text-blue-400',
    badgeBg: 'bg-blue-500/20 border-blue-500/40',
    description:
      'Buyurtmalarni tasdiqlash, filial kuryerlariga tayinlash (dispatch) va yetkazib berish jarayonini kuzatish uchun cheklangan rol.',
    permissionsCount: 6,
    permissions: [
      'Biriktirilgan filial buyurtmalarini ko‘rish va boshqarish',
      'Faqat shu filial kuryerlariga buyurtma biriktirish',
      'Kuryerlar statusi va real-vaqt yetkazish monitoringi',
    ],
  },
  {
    id: 'user',
    name: 'USER',
    titleUz: 'Mijoz / Foydalanuvchi',
    badgeColor: 'text-slate-400',
    badgeBg: 'bg-slate-800 border-slate-700',
    description:
      'Oddiy xaridor. Mahsulotlarni tanlaydi, buyurtma beradi va keshbek yig‘adi. Admin va POS paneliga kirish taqiqlanadi.',
    permissionsCount: 4,
    permissions: [
      'Katalogni ko‘rish va buyurtma berish',
      'Keshbek va bonuslardan foydalanish',
      'O‘z manzillari va profilini boshqarish',
    ],
  },
];

export const AdminRolesTab: React.FC = () => {
  const [selectedRole, setSelectedRole] = useState<string>('super_admin');

  const current = ROLES.find((r) => r.id === selectedRole) || ROLES[0];

  return (
    <div className="space-y-5 animate-fade-in text-slate-100">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center text-slate-950 font-bold shadow-lg shrink-0">
              <Crown className="w-6 h-6 fill-slate-950 text-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Enterprise Ko‘p Filialli Rollar va Ruxsatlar (RBAC)</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950">
                  9 TA ROL
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Iyerarxiya: Super Admin &gt; Admin / Filial Menejeri &gt; Kassir / Omborchi / Buxgalter / Dispetcher / Kuryer &gt; Mijoz
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Backend API himoyasi: <strong>Faol</strong></span>
          </div>
        </div>
      </div>

      {/* Role Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {ROLES.map((role) => {
          const isSelected = selectedRole === role.id;
          return (
            <button
              key={role.id}
              onClick={() => setSelectedRole(role.id)}
              className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden cursor-pointer ${
                isSelected
                  ? 'bg-slate-900 border-amber-400/80 shadow-lg shadow-amber-500/5 ring-1 ring-amber-400/50'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
              }`}
            >
              {role.isExclusive && (
                <div className="absolute -top-1 -right-1 bg-amber-500 text-slate-950 text-[9px] font-black px-2.5 py-0.5 rounded-bl-lg">
                  YAGONA
                </div>
              )}
              <div className="flex items-center gap-2 mb-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${role.badgeBg} ${role.badgeColor}`}>
                  {role.name}
                </span>
              </div>
              <h4 className="font-bold text-sm text-white">{role.titleUz}</h4>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                {role.description}
              </p>
              <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Ruxsatlar:</span>
                <span className="font-bold text-slate-300">{role.permissionsCount} ta huquq</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Role Detail & Permissions Matrix */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-base text-white">{current.name} — Huquqlar To‘plami</h4>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${current.badgeBg} ${current.badgeColor}`}>
                {current.titleUz}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">{current.description}</p>
          </div>

          {current.isExclusive && (
            <div className="px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 font-semibold flex items-center gap-2 shrink-0">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {SUPER_ADMIN_TELEGRAM_ID
                  ? <>Faqat Telegram ID: <strong>{SUPER_ADMIN_TELEGRAM_ID}</strong> ga biriktirilgan</>
                  : 'Faqat tizim egasi (SUPER_ADMIN_TELEGRAM_ID) ga biriktirilgan'}
              </span>
            </div>
          )}
        </div>

        <div>
          <h5 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
            Ushbu rolga taqdim etilgan ruxsatlar ({current.permissions.length}):
          </h5>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {current.permissions.map((perm, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800/80 text-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-slate-200 font-medium">{perm}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Security Rule Notice */}
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-200">Xavfsizlik qoidasi:</strong> Super Admin huquqi frontendda ham,
            backend server darajasida ham (<code className="text-amber-300 bg-slate-900 px-1 py-0.5 rounded">requireSuperAdminAuth</code>)
            qat’iy tekshiriladi. Vakolatli Super Admin identifikatoridan boshqa
            hech qaysi foydalanuvchiga Super Admin roli berilmaydi va uni o‘chirish yoki bloklash tizim tomonidan bloklangan.
          </div>
        </div>
      </div>
    </div>
  );
};
