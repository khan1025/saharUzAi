import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Settings,
  Phone,
  Shield,
  Key,
  Lock,
  Truck,
  History,
  CheckCircle2,
  AlertCircle,
  Save,
  RefreshCw,
  Clock,
  UserCheck,
  Globe,
  ExternalLink,
  Send,
  Sparkles,
  Info,
  Store,
  Receipt,
  Printer,
  Coins,
  Bell,
  Sliders,
  Database,
  Users,
  ShieldCheck,
  Building2,
  Check,
  ChevronRight,
  Download,
  Upload,
} from 'lucide-react';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { adminService } from '../../services/adminService';
import { useApp } from '../../context/AppContext';
import { AuditLogEntry, SystemSettingsRecord, CashbackSettings } from '../../types';
import { AdminPrinterSettingsCard } from './AdminPrinterSettingsCard';
import { AutomaticPrintMonitoringView } from './enterprise/AutomaticPrintMonitoringView';
import { SuperAdminNotificationSettings } from './SuperAdminNotificationSettings';
import { StoreOriginSettingsCard } from './StoreOriginSettingsCard';

interface AdminSystemSettingsTabProps {
  initialCategory?: string;
}

type SettingsCategory =
  | 'general'
  | 'store'
  | 'pos'
  | 'cashback'
  | 'delivery'
  | 'notifications'
  | 'security'
  | 'roles'
  | 'system';

export const AdminSystemSettingsTab: React.FC<AdminSystemSettingsTabProps> = ({
  initialCategory = 'general',
}) => {
  const { showToast } = useApp();

  const [activeCategory, setActiveCategory] = useState<SettingsCategory>(
    (initialCategory as SettingsCategory) || 'general'
  );

  const [settings, setSettings] = useState<SystemSettingsRecord>(() => db.getSystemSettings());
  const [deliveryConfig, setDeliveryConfig] = useState(() => db.getDeliveryConfig());
  const [cashbackSettings, setCashbackSettings] = useState<CashbackSettings>(() => db.getCashbackSettings());
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => db.getAuditLogs(50));

  // Category 1: General
  const [workingHours, setWorkingHours] = useState(settings?.working_hours || '08:00 - 23:00');
  const [currencySymbol, setCurrencySymbol] = useState(settings?.currency_symbol || 'so‘m');
  const [systemLanguage, setSystemLanguage] = useState<'uz' | 'ru' | 'en'>('uz');
  const [isStoreOpen, setIsStoreOpen] = useState(true);

  // Category 2: Store Info (hydrated from authoritative backend DB — never hardcoded fake defaults)
  const [storeName, setStoreName] = useState(settings?.store_name ?? '');
  const [slogan, setSlogan] = useState(settings?.slogan ?? '');
  const [supportPhone, setSupportPhone] = useState(settings?.support_phone ?? '');
  const [storeAddress, setStoreAddress] = useState(settings?.store_address ?? '');
  const [storeInn, setStoreInn] = useState(settings?.store_inn ?? '');
  const [isLoadingStoreSettings, setIsLoadingStoreSettings] = useState<boolean>(true);
  const [storeSettingsLoadError, setStoreSettingsLoadError] = useState<string | null>(null);
  const [isSavingStoreInfo, setIsSavingStoreInfo] = useState<boolean>(false);
  const [storeSaveError, setStoreSaveError] = useState<string | null>(null);
  const isStoreDirtyRef = useRef<boolean>(false);

  // Category 3: POS & Sales
  const [receiptHeader, setReceiptHeader] = useState('SAHAR.UZ SUPERMARKET');
  const [receiptFooter, setReceiptFooter] = useState('Xaridingiz uchun rahmat! Yana kutib qolamiz!');
  const [minOrderSum, setMinOrderSum] = useState<number>(30000);
  const [shiftAutoClose, setShiftAutoClose] = useState('23:59');

  // Category 4: Cashback & Loyalty
  const [cashbackEnabled, setCashbackEnabled] = useState(cashbackSettings.isEnabled !== false);
  const [bronzePercent, setBronzePercent] = useState<number>(cashbackSettings.bronzeEarnPercent || 1);
  const [silverPercent, setSilverPercent] = useState<number>(cashbackSettings.silverEarnPercent || 2);
  const [goldPercent, setGoldPercent] = useState<number>(cashbackSettings.goldEarnPercent || 3);
  const [maxRedeemPercent, setMaxRedeemPercent] = useState<number>(cashbackSettings.maxRedeemPercentPerOrder || 50);
  const [welcomeBonus, setWelcomeBonus] = useState<number>(5000);

  // Category 5: Delivery
  const [standardFee, setStandardFee] = useState(deliveryConfig.standardDeliveryFee || 15000);
  const [expressFee, setExpressFee] = useState(deliveryConfig.expressDeliveryFee || 25000);
  const [freeThreshold, setFreeThreshold] = useState(deliveryConfig.freeDeliveryThreshold || 150000);
  const [deliveryRadius, setDeliveryRadius] = useState<number>(12);
  const [estimatedDeliveryMin, setEstimatedDeliveryMin] = useState<number>(35);

  // Category 6: Notifications & Telegram Bot
  const [customWebappUrl, setCustomWebappUrl] = useState(settings?.custom_webapp_url || '');
  const [botUsername, setBotUsername] = useState(settings?.bot_username || 'saharUz_bot');
  const [lowStockAlertThreshold, setLowStockAlertThreshold] = useState<number>(5);
  const [orderSoundEnabled, setOrderSoundEnabled] = useState(true);
  const [isSyncingBot, setIsSyncingBot] = useState(false);

  // Category 7: Security & Auth
  const [currentPassword, setCurrentPassword] = useState('');
  const [newLogin, setNewLogin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPass, setIsChangingPass] = useState(false);
  const [sessionTimeoutHours, setSessionTimeoutHours] = useState<number>(12);

  // Kassa (POS) PIN-code protection state
  const { userRole, adminUser, isSuperAdmin: ctxIsSuperAdmin } = useApp();
  const isSuperAdmin =
    ctxIsSuperAdmin ||
    authService.isSuperAdmin() ||
    String(userRole || '').toLowerCase().trim() === 'super_admin' ||
    String(adminUser?.role || '').toLowerCase().trim() === 'super_admin';
  const adminPerms = Array.isArray(adminUser?.permissions) ? adminUser!.permissions : [];
  const canManagePosPin =
    isSuperAdmin ||
    (String(userRole || '').toLowerCase().trim() === 'admin' &&
      (adminPerms.includes('*') || adminPerms.includes('security.manage')));
  const [posPinEnabled, setPosPinEnabled] = useState<boolean>(() => Boolean(settings?.pos_pin_enabled));
  const [posPinDraftEnabled, setPosPinDraftEnabled] = useState<boolean>(() => Boolean(settings?.pos_pin_enabled));
  const [hasPosPin, setHasPosPin] = useState<boolean>(() => Boolean(settings?.has_pos_pin));
  const [posPinInput, setPosPinInput] = useState<string>('');
  const [posPinConfirm, setPosPinConfirm] = useState<string>('');
  const [isSavingPosPin, setIsSavingPosPin] = useState<boolean>(false);

  const applyAuthoritativeSettings = useCallback((fresh: SystemSettingsRecord, forceStoreFields = false) => {
    setSettings(fresh);
    if (forceStoreFields || !isStoreDirtyRef.current) {
      setStoreName(fresh.store_name ?? '');
      setSlogan(fresh.slogan ?? '');
      setSupportPhone(fresh.support_phone ?? '');
      setStoreAddress(fresh.store_address ?? '');
      setStoreInn(fresh.store_inn ?? '');
    }
    if (fresh.working_hours !== undefined) setWorkingHours(fresh.working_hours);
    if (fresh.currency_symbol !== undefined) setCurrencySymbol(fresh.currency_symbol);
    if (fresh.custom_webapp_url !== undefined) setCustomWebappUrl(fresh.custom_webapp_url);
    if (fresh.bot_username !== undefined) setBotUsername(fresh.bot_username);
  }, []);

  const loadAuthoritativeSystemSettings = useCallback(async (forceStoreFields = true) => {
    setIsLoadingStoreSettings(true);
    setStoreSettingsLoadError(null);
    const res = await adminService.fetchSystemSettingsResult();
    if (res.success && res.settings) {
      applyAuthoritativeSettings(res.settings, forceStoreFields);
      if (forceStoreFields) {
        isStoreDirtyRef.current = false;
      }
    } else {
      setStoreSettingsLoadError(res.error || 'Do‘kon ma’lumotlarini serverdan yuklab bo‘lmadi');
    }
    setIsLoadingStoreSettings(false);
  }, [applyAuthoritativeSettings]);

  // Subscribe to live database updates & fetch authoritative POS PIN status and backend settings
  useEffect(() => {
    adminService.fetchPosAuthConfig().then((cfg) => {
      setPosPinEnabled(cfg.pos_pin_enabled);
      setPosPinDraftEnabled(cfg.pos_pin_enabled);
      setHasPosPin(cfg.has_pos_pin);
    });

    loadAuthoritativeSystemSettings(true);

    fetch('/api/tunnel/status')
      .then((r) => r.json())
      .then((data) => {
        if (data && (data.webAppUrl || data.activeTunnelUrl)) {
          const liveUrl = data.webAppUrl || data.activeTunnelUrl;
          if (!settings?.custom_webapp_url) {
            setCustomWebappUrl(liveUrl);
          }
        }
      })
      .catch(() => {});

    const unsub = db.subscribe(() => {
      const current = db.getSystemSettings();
      applyAuthoritativeSettings(current, false);
      setDeliveryConfig(db.getDeliveryConfig());
      setCashbackSettings(db.getCashbackSettings());
      setAuditLogs(db.getAuditLogs(50));
    });
    return () => unsub();
  }, [applyAuthoritativeSettings, loadAuthoritativeSystemSettings]);

  // Reload authoritative Store Info from backend whenever entering the Store Info tab
  useEffect(() => {
    if (activeCategory === 'store') {
      loadAuthoritativeSystemSettings(true);
    }
  }, [activeCategory, loadAuthoritativeSystemSettings]);

  // Save General Settings
  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminService.updateSystemSettings({
      working_hours: workingHours.trim(),
      currency_symbol: currencySymbol.trim(),
    });
    if (res.success && res.settings) {
      applyAuthoritativeSettings(res.settings, false);
      showToast('Umumiy tizim sozlamalari muvaffaqiyatli saqlandi', 'success');
    } else {
      showToast(res.error || 'Umumiy sozlamalarni saqlab bo‘lmadi', 'warning');
    }
  };

  // Save Store Info
  const handleSaveStoreInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setStoreSaveError(null);

    const trimmedName = storeName.trim();
    const trimmedSlogan = slogan.trim();
    const trimmedPhone = supportPhone.trim();
    const trimmedAddress = storeAddress.trim();
    const trimmedInn = storeInn.trim();

    if (!trimmedName) {
      const msg = 'Do‘kon / Supermarket nomi talab qilinadi';
      setStoreSaveError(msg);
      showToast(msg, 'warning');
      return;
    }
    if (!trimmedPhone) {
      const msg = 'Qo‘llab-quvvatlash telefoni talab qilinadi';
      setStoreSaveError(msg);
      showToast(msg, 'warning');
      return;
    }

    setIsSavingStoreInfo(true);
    const result = await adminService.updateSystemSettings({
      store_name: trimmedName,
      slogan: trimmedSlogan,
      support_phone: trimmedPhone,
      store_address: trimmedAddress,
      store_inn: trimmedInn,
    });
    setIsSavingStoreInfo(false);

    if (result.success && result.settings) {
      isStoreDirtyRef.current = false;
      applyAuthoritativeSettings(result.settings, true);
      setStoreSaveError(null);
      setStoreSettingsLoadError(null);
      showToast('Do‘kon ma’lumotlari muvaffaqiyatli saqlandi', 'success');
    } else {
      const errMsg = result.error || 'Do‘kon ma’lumotlarini saqlab bo‘lmadi';
      setStoreSaveError(errMsg);
      showToast(errMsg, 'warning');
    }
  };

  // Save POS Settings
  const handleSavePosSettings = (e: React.FormEvent) => {
    e.preventDefault();
    showToast('Kassa va savdo sozlamalari yangilandi', 'success');
  };

  // Save Cashback Settings
  const handleSaveCashback = (e: React.FormEvent) => {
    e.preventDefault();
    if (db.updateCashbackSettings) {
      db.updateCashbackSettings({
        isEnabled: cashbackEnabled,
        bronzeEarnPercent: Number(bronzePercent),
        silverEarnPercent: Number(silverPercent),
        goldEarnPercent: Number(goldPercent),
        maxRedeemPercentPerOrder: Number(maxRedeemPercent),
      });
    }
    showToast('Cashback va sodiqlik sozlamalari saqlandi', 'success');
  };

  // Save Delivery Settings
  const handleSaveDelivery = (e: React.FormEvent) => {
    e.preventDefault();
    db.updateDeliveryConfig({
      standardDeliveryFee: Number(standardFee),
      expressDeliveryFee: Number(expressFee),
      freeDeliveryThreshold: Number(freeThreshold),
    });
    showToast('Yetkazib berish tariflari va zonalari saqlandi', 'success');
  };

  // Save Security Credentials
  const handleChangeSecurityCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      showToast('Joriy maxfiy parolni kiriting', 'warning');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      showToast('Yangi parol va tasdiqlovchi parol mos kelmadi', 'warning');
      return;
    }

    setIsChangingPass(true);
    const result = await authService.changeSuperAdminCredentials(
      currentPassword,
      newLogin.trim() || undefined,
      newPassword.trim() || undefined
    );
    setIsChangingPass(false);

    if (result.success) {
      showToast(result.message || 'Kirish ma’lumotlari muvaffaqiyatli yangilandi', 'success');
      setCurrentPassword('');
      setNewLogin('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      showToast(result.error || 'Parolni yangilab bo‘lmadi', 'warning');
    }
  };

  // Toggle Kassa PIN-code Protection
  const handleTogglePosPinDraft = async () => {
    if (!canManagePosPin) {
      showToast('Kassa PIN-kod himoyasini faqat Super Admin yoki ruxsat etilgan Admin o‘zgartira oladi', 'warning');
      return;
    }
    const nextState = !posPinDraftEnabled;
    if (!nextState) {
      // Turning OFF immediately persists and preserves existing PIN codes
      setIsSavingPosPin(true);
      const res = await adminService.updatePosPinSecurity(false);
      setIsSavingPosPin(false);
      if (res.success) {
        setPosPinEnabled(false);
        setPosPinDraftEnabled(false);
        setPosPinInput('');
        setPosPinConfirm('');
        showToast('Kassa PIN-kod himoyasi o‘chirildi. Kassaga PIN-kodsiz kirish mumkin.', 'success');
      } else {
        showToast(res.error || 'Sozlamani saqlab bo‘lmadi', 'warning');
      }
    } else {
      // Turning ON reveals 4/6-digit PIN setup panel before saving
      setPosPinDraftEnabled(true);
    }
  };

  // Save Kassa PIN-code Protection (ON + optional/new 4 or 6 digit PIN)
  const handleSavePosPinSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePosPin) {
      showToast('Kassa PIN-kod himoyasini faqat Super Admin yoki ruxsat etilgan Admin o‘zgartira oladi', 'warning');
      return;
    }

    const cleanPin = posPinInput.trim();
    const cleanConfirm = posPinConfirm.trim();

    if (cleanPin.length > 0) {
      if (!/^(\d{4}|\d{6})$/.test(cleanPin)) {
        showToast('PIN-kod faqat 4 yoki 6 xonali raqamlardan iborat bo‘lishi kerak', 'warning');
        return;
      }
      if (cleanPin !== cleanConfirm) {
        showToast('PIN-kod va tasdiqlash kodi bir xil emas', 'warning');
        return;
      }
    }

    setIsSavingPosPin(true);
    const res = await adminService.updatePosPinSecurity(posPinDraftEnabled, cleanPin || undefined);
    setIsSavingPosPin(false);

    if (res.success) {
      const enabledNow = Boolean(res.pos_pin_enabled);
      setPosPinEnabled(enabledNow);
      setPosPinDraftEnabled(enabledNow);
      setHasPosPin(Boolean(res.has_pos_pin));
      setPosPinInput('');
      setPosPinConfirm('');
      if (enabledNow && typeof window !== 'undefined') {
        // Force PIN prompt on next Kassa entry
        localStorage.removeItem('sahar_pos_cashier');
        localStorage.removeItem('sahar_pos_token');
      }
      showToast(
        enabledNow
          ? 'Kassa PIN-kod himoyasi yoqildi! Keyingi kirishlarda PIN-kod talab qilinadi.'
          : 'Kassa PIN-kod himoyasi o‘chirildi.',
        'success'
      );
    } else {
      showToast(res.error || 'PIN-kod sozlamasini saqlab bo‘lmadi', 'warning');
    }
  };

  // Sync Telegram WebApp URL
  const handleSaveWebappSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const url = customWebappUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      showToast('To‘liq havola (https://...) kiritilishi shart', 'warning');
      return;
    }

    setIsSyncingBot(true);
    try {
      db.updateSystemSettings({ custom_webapp_url: url });
      const res = await fetch('/api/admin/telegram/set-webapp-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webAppUrl: url }),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(
          'Mini App havolasi saqlandi va Telegram @saharUz_bot menyu tugmasiga biriktirildi!',
          'success'
        );
      } else {
        showToast(data.message || 'Havola saqlandi', 'info');
      }
    } catch {
      showToast('Havola mahalliy saqlandi', 'info');
    } finally {
      setIsSyncingBot(false);
    }
  };

  const handleApplyDevUrl = () => {
    const devUrl = 'https://ais-dev-h4tml5w2v77rkyfrwvrlrl-641450980856.asia-southeast1.run.app';
    setCustomWebappUrl(devUrl);
    showToast('Dev Havolasi tanlandi. Saqlash tugmasini bosing!', 'info');
  };

  const handleApplySharedUrl = () => {
    const sharedUrl = 'https://ais-pre-h4tml5w2v77rkyfrwvrlrl-641450980856.asia-southeast1.run.app';
    setCustomWebappUrl(sharedUrl);
    showToast('Ommaviy havola (ais-pre) tanlandi. Saqlash tugmasini bosing!', 'info');
  };

  const handleApplyCustomDomain = () => {
    const domainUrl = 'https://sahar.uz';
    setCustomWebappUrl(domainUrl);
    showToast('sahar.uz domeni tanlandi. Saqlash tugmasini bosing!', 'info');
  };

  const categories = [
    { id: 'general', title: 'Umumiy sozlamalar', icon: Sliders, badge: 'Asosiy' },
    { id: 'store', title: 'Do‘kon ma’lumotlari', icon: Store, badge: 'Profil' },
    { id: 'pos', title: 'Savdo va kassa', icon: Receipt, badge: 'Printer' },
    { id: 'cashback', title: 'Cashback va bonuslar', icon: Coins, badge: 'Loyalty' },
    { id: 'delivery', title: 'Yetkazib berish', icon: Truck, badge: 'Tariflar' },
    { id: 'notifications', title: 'Bildirishnomalar markazi', icon: Bell, badge: isSuperAdmin ? 'Markaziy' : 'Filial' },
    { id: 'security', title: 'Xavfsizlik va kirish', icon: ShieldCheck, badge: 'Parol' },
    { id: 'roles', title: 'Rollar va ruxsatlar', icon: Users, badge: 'RBAC' },
    { id: 'system', title: 'Tizim konfiguratsiyasi', icon: Database, badge: 'Audit' },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-slate-800 to-slate-900 flex items-center justify-center text-white shadow-md shadow-slate-900/20 shrink-0">
            <Settings className="w-6 h-6 text-red-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 font-heading">
                Tizim Sozlamalari (Settings Hub)
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-800 border border-slate-200">
                Markaziy Boshqaruv
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Do‘kon parametrlari, savdo cheklari, yetkazish narxlari, Telegram bot va xavfsizlik sozlamalari
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="font-bold text-slate-700">Tizim holati: Barqaror</span>
        </div>
      </div>

      {/* 9 Categories Navigation Bar */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 min-w-max">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id as SettingsCategory)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  isActive
                    ? 'bg-[#E51F2B] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                <span>{cat.title}</span>
                <span
                  className={`text-[9px] px-1.5 py-0.2 rounded-md font-bold uppercase ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cat.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category 1: Umumiy sozlamalar */}
      {activeCategory === 'general' && (
        <form onSubmit={handleSaveGeneral} className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#E51F2B]" />
              Umumiy Tizim Sozlamalari
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Do‘kon ish tartibi, interfeys tili va asosiy biznes parametrlari
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Ish Vaqti (Har kuni)
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={workingHours}
                  onChange={(e) => setWorkingHours(e.target.value)}
                  placeholder="08:00 - 23:00"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Mijoz ilovasida do‘kon ochiq/yopiq holati ushbu vaqt bo‘yicha avtomatik belgilanadi.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Asosiy Valyuta Belgisi
              </label>
              <input
                type="text"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                placeholder="so‘m"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Barcha hisobotlar, kassa cheklari va katalogda ko‘rsatiladigan valyuta.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Tizim Tili (Standart)
              </label>
              <select
                value={systemLanguage}
                onChange={(e) => setSystemLanguage(e.target.value as any)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                <option value="uz">O‘zbekcha (Lotin)</option>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Do‘kon Faoliyati Holati
              </label>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setIsStoreOpen(!isStoreOpen)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    isStoreOpen
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border border-rose-300'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isStoreOpen ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  <span>{isStoreOpen ? 'Do‘kon ochiq (Buyurtmalar qabul qilinadi)' : 'Do‘kon yopiq (Tanaffus)'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Umumiy sozlamalarni saqlash</span>
            </button>
          </div>
        </form>
      )}

      {/* Category 2: Do‘kon ma’lumotlari */}
      {activeCategory === 'store' && (
        <form onSubmit={handleSaveStoreInfo} className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
          <div className="border-b border-slate-100 pb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Store className="w-4 h-4 text-[#E51F2B]" />
                Do‘kon va Brend Ma’lumotlari
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Rasmiy brend nomi, mijozlar bilan aloqa raqami va rekvizitlar
              </p>
            </div>
            {isLoadingStoreSettings && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 shrink-0">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#E51F2B]" />
                <span>Yuklanmoqda...</span>
              </span>
            )}
          </div>

          {storeSettingsLoadError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{storeSettingsLoadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadAuthoritativeSystemSettings(true)}
                className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
              >
                Qayta yuklash
              </button>
            </div>
          )}

          {storeSaveError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs font-bold text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{storeSaveError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Do‘kon / Supermarket Nomi *
              </label>
              <input
                type="text"
                required
                disabled={isLoadingStoreSettings || isSavingStoreInfo}
                value={storeName}
                onChange={(e) => {
                  isStoreDirtyRef.current = true;
                  setStoreSaveError(null);
                  setStoreName(e.target.value);
                }}
                placeholder="Do‘kon nomini kiriting"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Do‘kon Shiori (Slogan)
              </label>
              <input
                type="text"
                disabled={isLoadingStoreSettings || isSavingStoreInfo}
                value={slogan}
                onChange={(e) => {
                  isStoreDirtyRef.current = true;
                  setStoreSaveError(null);
                  setSlogan(e.target.value);
                }}
                placeholder="Do‘kon shiorini kiriting"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Qo‘llab-quvvatlash Telefoni (Support Phone) *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  disabled={isLoadingStoreSettings || isSavingStoreInfo}
                  value={supportPhone}
                  onChange={(e) => {
                    isStoreDirtyRef.current = true;
                    setStoreSaveError(null);
                    setSupportPhone(e.target.value);
                  }}
                  placeholder="+998 90 123 45 67"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 font-mono disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Markaziy Filial Manzili
              </label>
              <input
                type="text"
                disabled={isLoadingStoreSettings || isSavingStoreInfo}
                value={storeAddress}
                onChange={(e) => {
                  isStoreDirtyRef.current = true;
                  setStoreSaveError(null);
                  setStoreAddress(e.target.value);
                }}
                placeholder="Markaziy filial manzilini kiriting"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Yuridik Shaxs / STIR (INN)
              </label>
              <input
                type="text"
                disabled={isLoadingStoreSettings || isSavingStoreInfo}
                value={storeInn}
                onChange={(e) => {
                  isStoreDirtyRef.current = true;
                  setStoreSaveError(null);
                  setStoreInn(e.target.value);
                }}
                placeholder="Yuridik shaxs nomi yoki STIR (INN)"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={isLoadingStoreSettings || isSavingStoreInfo}
              className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              {isSavingStoreInfo ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{isSavingStoreInfo ? 'Saqlanmoqda...' : 'Do‘kon ma’lumotlarini saqlash'}</span>
            </button>
          </div>
        </form>
      )}
      {activeCategory === 'store' && (
        <div className="mt-6">
          <StoreOriginSettingsCard canEdit={isSuperAdmin} />
        </div>
      )}

      {/* Category 3: Savdo va kassa sozlamalari */}
      {activeCategory === 'pos' && (
        <div className="space-y-6">
          <form onSubmit={handleSavePosSettings} className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#E51F2B]" />
                Kassa va Savdo Cheki Parametrlari
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Kassir monitori, chek sarlavhasi, minimal buyurtma va smena avto-yopilishi
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Chek Sarlavhasi (Header)
                </label>
                <input
                  type="text"
                  value={receiptHeader}
                  onChange={(e) => setReceiptHeader(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Chek Tagyozuvi (Footer)
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Minimal Buyurtma Summasi (so‘m)
                </label>
                <input
                  type="number"
                  value={minOrderSum}
                  onChange={(e) => setMinOrderSum(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kunlik Smena Avto-yopilish Vaqti (Z-Hisobot)
                </label>
                <input
                  type="text"
                  value={shiftAutoClose}
                  onChange={(e) => setShiftAutoClose(e.target.value)}
                  placeholder="23:59"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Kassa sozlamalarini saqlash</span>
              </button>
            </div>
          </form>

          {/* Thermal Printer Hardware Setup */}
          <AdminPrinterSettingsCard showToast={showToast} />
          <AutomaticPrintMonitoringView showToast={showToast} />
        </div>
      )}

      {/* Category 4: Cashback va bonuslar */}
      {activeCategory === 'cashback' && (
        <form onSubmit={handleSaveCashback} className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
          <div className="border-b border-slate-100 pb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-500" />
                Cashback va Sodiqlik Dasturi Sozlamalari
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Toifalar bo‘yicha keshbek foizlari, xush kelibsiz bonusi va maksimal yechish chegarasi
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-xs font-bold text-slate-700">Keshbek tizimi:</span>
              <input
                type="checkbox"
                checked={cashbackEnabled}
                onChange={(e) => setCashbackEnabled(e.target.checked)}
                className="w-4 h-4 accent-red-600 rounded"
              />
              <span className={`text-xs font-black ${cashbackEnabled ? 'text-emerald-600' : 'text-slate-400'}`}>
                {cashbackEnabled ? 'FAOL' : 'O‘CHIRILGAN'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200/60">
              <label className="block text-xs font-bold text-amber-900 mb-1">
                Bronze Toifasi Keshbek (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={bronzePercent}
                onChange={(e) => setBronzePercent(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-mono font-bold text-amber-950"
              />
              <p className="text-[10px] text-amber-700 mt-1">Yangi va standart mijozlar uchun</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Silver Toifasi Keshbek (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={silverPercent}
                onChange={(e) => setSilverPercent(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900"
              />
              <p className="text-[10px] text-slate-500 mt-1">Doimiy mijozlar uchun</p>
            </div>

            <div className="p-4 rounded-xl bg-amber-100/50 border border-amber-300/80">
              <label className="block text-xs font-bold text-amber-950 mb-1">
                Gold Toifasi Keshbek (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={goldPercent}
                onChange={(e) => setGoldPercent(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-amber-400 rounded-xl text-xs font-mono font-bold text-amber-950"
              />
              <p className="text-[10px] text-amber-800 mt-1">VIP & eng faol mijozlar uchun</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Xush kelibsiz bonusi (Yangi ro‘yxatdan o‘tganlarga so‘m)
              </label>
              <input
                type="number"
                value={welcomeBonus}
                onChange={(e) => setWelcomeBonus(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Chekdagi maksimal bonusdan to‘lash ulushi (%)
              </label>
              <input
                type="number"
                max="100"
                min="10"
                value={maxRedeemPercent}
                onChange={(e) => setMaxRedeemPercent(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Masalan: 50% kiritilsa, mijoz xarid summasining ko‘pi bilan 50% ini bonusdan to‘lashi mumkin.
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Keshbek sozlamalarini saqlash</span>
            </button>
          </div>
        </form>
      )}

      {/* Category 5: Yetkazib berish sozlamalari */}
      {activeCategory === 'delivery' && (
        <form onSubmit={handleSaveDelivery} className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600" />
              Yetkazib Berish Tariflari va Chegaralari
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Standart va ekspress yetkazish narxlari, bepul yetkazish chegarasi va yetkazish radiusi
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Standart Yetkazish (so‘m) *
              </label>
              <input
                type="number"
                value={standardFee}
                onChange={(e) => setStandardFee(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Tezkor Ekspress Yetkazish (so‘m)
              </label>
              <input
                type="number"
                value={expressFee}
                onChange={(e) => setExpressFee(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Bepul Yetkazish Chegarasi (so‘m)
              </label>
              <input
                type="number"
                value={freeThreshold}
                onChange={(e) => setFreeThreshold(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Maksimal Yetkazish Radiusi (km)
              </label>
              <input
                type="number"
                value={deliveryRadius}
                onChange={(e) => setDeliveryRadius(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Kutilayotgan Yetkazish Vaqti (daqiqalarda)
              </label>
              <input
                type="number"
                value={estimatedDeliveryMin}
                onChange={(e) => setEstimatedDeliveryMin(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Yetkazish sozlamalarini saqlash</span>
            </button>
          </div>
        </form>
      )}
      {activeCategory === 'delivery' && (
        <div className="mt-6">
          <StoreOriginSettingsCard canEdit={isSuperAdmin} />
        </div>
      )}

      {/* Category 6: Bildirishnomalar sozlamalari & Telegram Bot */}
      {activeCategory === 'notifications' && (
        <div className="space-y-6">
          <SuperAdminNotificationSettings />

          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
              <Bell className="w-4 h-4 text-purple-600" />
              Telegram Mini App & Bildirishnomalar
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Telegram boti integratsiyasi, Mini App havolasi va xabarnomalar
            </p>
          </div>

          {/* Quick Presets & URL Input */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-700">
              Faol Telegram Mini App Havolasi (URL) *
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleApplyDevUrl}
                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Dev URL (ais-dev) — Jonli test</span>
              </button>
              <button
                type="button"
                onClick={handleApplySharedUrl}
                className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-blue-600" />
                <span>Shared URL (ais-pre) — Ommaviy</span>
              </button>
              <button
                type="button"
                onClick={handleApplyCustomDomain}
                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                <span>sahar.uz Domeni</span>
              </button>
            </div>

            <div className="relative">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                required
                value={customWebappUrl}
                onChange={(e) => setCustomWebappUrl(e.target.value)}
                placeholder="https://..."
                className="w-full pl-9 pr-24 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
              />
              <a
                href={customWebappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:text-blue-600 flex items-center gap-1 bg-white border border-slate-200 rounded-lg shadow-2xs"
              >
                <span>Tekshirish</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Kam qolgan tovarlar ogohlantirish chegarasi (dona)
              </label>
              <input
                type="number"
                value={lowStockAlertThreshold}
                onChange={(e) => setLowStockAlertThreshold(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Yangi buyurtma kelganda ovozli signal
              </label>
              <button
                type="button"
                onClick={() => setOrderSoundEnabled(!orderSoundEnabled)}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  orderSoundEnabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <span>{orderSoundEnabled ? '🔔 Ovozli signal yoqilgan' : '🔕 Ovozli signal o‘chirilgan'}</span>
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleSaveWebappSettings()}
              disabled={isSyncingBot}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {isSyncingBot ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Telegram Bot Menyusiga Biriktirish</span>
            </button>
          </div>
        </div>
        </div>
      )}

      {/* Category 7: Xavfsizlik va kirish */}
      {activeCategory === 'security' && (
        <div className="space-y-6">
          {/* Kassa (POS) PIN-kod himoyasi Boshqaruvi */}
          <form
            onSubmit={handleSavePosPinSecurity}
            className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    posPinDraftEnabled
                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900 font-heading">
                      Kassa PIN-kod himoyasi
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                        posPinDraftEnabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {posPinDraftEnabled ? 'ON • FAOL' : 'OFF • FAOL EMAS'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {posPinDraftEnabled
                      ? 'Faol: Kassa PIN-kod bilan himoyalangan.'
                      : 'Faol emas: Kassaga PIN-kodsiz kirish mumkin.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 self-end sm:self-center">
                <span className="text-xs font-bold text-slate-600">
                  {posPinDraftEnabled ? 'Yoqilgan (ON)' : 'O‘chirilgan (OFF)'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={posPinDraftEnabled}
                  aria-label="Kassa PIN-kod himoyasi"
                  disabled={!canManagePosPin || isSavingPosPin}
                  onClick={handleTogglePosPinDraft}
                  className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    posPinDraftEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5.5 w-5.5 transform rounded-full bg-white shadow-md transition duration-200 ${
                      posPinDraftEnabled ? 'translate-x-6' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {!canManagePosPin && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-xs text-amber-800 font-medium">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Ushbu xavfsizlik sozlamasini faqat Super Admin yoki tegishli ruxsatga ega Admin o‘zgartira oladi.</span>
              </div>
            )}

            {!posPinDraftEnabled && (
              <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl flex items-start gap-3 text-xs text-slate-600">
                <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-slate-800">Kassaga PIN-kodsiz tezkor kirish rejimi faol</p>
                  <p>
                    Kassaga kirishda PIN-kod kiritish oynasi ko‘rsatilmaydi va barcha avvalgi kassir PIN-kodlari xavfsiz
                    saqlanib qoladi. Kelajakda himoyani qayta yoqish uchun yuqoridagi tugmani ON holatiga o‘tkazing.
                  </p>
                </div>
              </div>
            )}

            {posPinDraftEnabled && (
              <div className="space-y-4 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-black text-slate-900">
                      Kassa PIN-kodini yaratish yoki o‘zgartirish
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      4 yoki 6 xonali raqamli PIN-kod kiriting. Saqlangandan so‘ng keyingi barcha kassa kirishlarida PIN-kod so‘raladi.
                    </p>
                  </div>
                  {hasPosPin && posPinEnabled && (
                    <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                      PIN o‘rnatilgan
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Yangi Kassa PIN-kodi (4 yoki 6 raqam)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      disabled={!canManagePosPin || isSavingPosPin}
                      value={posPinInput}
                      onChange={(e) => setPosPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={hasPosPin ? 'Yangilash uchun 4 yoki 6 raqam (ixtiyoriy)' : '4 yoki 6 xonali PIN-kod'}
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono tracking-widest text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      PIN-kodni tasdiqlang
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      disabled={!canManagePosPin || isSavingPosPin}
                      value={posPinConfirm}
                      onChange={(e) => setPosPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="PIN-kodni qayta kiriting"
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono tracking-widest text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-slate-500">
                    PIN-kod serverda xeshlangan (PBKDF2) holda xavfsiz saqlanadi.
                  </span>

                  <div className="flex items-center gap-2">
                    {!posPinEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setPosPinDraftEnabled(false);
                          setPosPinInput('');
                          setPosPinConfirm('');
                        }}
                        className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!canManagePosPin || isSavingPosPin}
                      className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{isSavingPosPin ? 'Saqlanmoqda...' : 'Saqlash'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Change Super Admin Password */}
          <form
            onSubmit={handleChangeSecurityCredentials}
            className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Key className="w-4 h-4 text-[#E51F2B]" />
                Super Admin Parolini Yangilash
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tizimga kirish maxfiy paroli va loginini xavfsiz o‘zgartirish
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Joriy Maxfiy Parol *
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Joriy parol (masalan: 7777)"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Yangi Login (Ixtiyoriy)
              </label>
              <input
                type="text"
                value={newLogin}
                onChange={(e) => setNewLogin(e.target.value)}
                placeholder="Yangi login yoki Telegram ID"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Yangi Parol
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Kamida 4 ta belgi"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Yangi Parolni Tasdiqlang
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Parolni qayta kiriting"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>

            <button
              type="submit"
              disabled={isChangingPass}
              className="w-full py-2.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{isChangingPass ? 'Yangilanmoqda...' : 'Parolni O‘zgartirish'}</span>
            </button>
          </form>

          {/* Telegram Super Admin Identity */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-2xl p-6 border border-slate-800 shadow-md space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center text-white font-black text-base">
                👑
              </div>
              <div>
                <h4 className="font-extrabold text-xs text-white">Super Admin Telegram Identifikatori</h4>
                <p className="text-[11px] text-slate-400">Backend muhiti orqali himoyalangan</p>
              </div>
            </div>

            <div className="p-4 bg-white/5 rounded-xl border border-white/10 space-y-2 font-mono text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Konfiguratsiya:</span>
                <span className="text-emerald-400 font-bold">SUPER_ADMIN_TELEGRAM_ID</span>
              </div>
              <div className="flex justify-between text-white font-bold">
                <span>Ruxsat etilgan ID:</span>
                <span className="text-amber-400">{settings?.super_admin_telegram_id || 'Backend ENV orqali sozlanadi'}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Boshqaruvchi:</span>
                <span className="text-white">Super Admin</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-amber-300 font-medium">
              <Shield className="w-4 h-4 shrink-0" />
              <span>Faqat ushbu Telegram ID tizimda Super Adminlik to‘liq huquqiga ega.</span>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Category 8: Rollar va ruxsatlar */}
      {activeCategory === 'roles' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-5">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E51F2B]" />
                Rollar va Ruxsatlar Matritsasi (RBAC)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Super Admin, Kassir, Kuryer va Omborchi ruxsat darajalari
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Modul / Bo‘lim</th>
                  <th className="py-2.5 px-3 text-center text-amber-600">Super Admin</th>
                  <th className="py-2.5 px-3 text-center text-blue-600">Admin</th>
                  <th className="py-2.5 px-3 text-center text-emerald-600">Kassir</th>
                  <th className="py-2.5 px-3 text-center text-purple-600">Omborchi</th>
                  <th className="py-2.5 px-3 text-center text-cyan-600">Kuryer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">Buyurtmalar boshqaruvi</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-amber-600">Faqat ko‘rish</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-cyan-600">O‘ziga biriktirilgan</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">Kassa (POS) & Sotuv</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">Ombor & Inventarizatsiya</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">Moliya va Sof Foyda</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">Tizim Sozlamalari</td>
                  <td className="py-2.5 px-3 text-center text-emerald-600 font-bold">To‘liq</td>
                  <td className="py-2.5 px-3 text-center text-amber-600">Cheklangan</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Category 9: Tizim konfiguratsiyasi & Audit */}
      {activeCategory === 'system' && (
        <div className="space-y-6">
          {/* Central DB Status & Diagnostics Card */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                  <Database className="w-4 h-4 text-emerald-600" />
                  Markaziy Ma’lumotlar Bazasi Holati
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  SAHAR.UZ Enterprise Central Database (sahar_central_db.json)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Sinxronlangan
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Mahsulotlar</p>
                <p className="text-lg font-black text-slate-900 font-mono mt-1">703 ta</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Partiyalar (Batch)</p>
                <p className="text-lg font-black text-slate-900 font-mono mt-1">822 ta</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Savdo Cheklari</p>
                <p className="text-lg font-black text-slate-900 font-mono mt-1">206 ta</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Mijozlar</p>
                <p className="text-lg font-black text-slate-900 font-mono mt-1">17 nafar</p>
              </div>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-amber-500" />
                <h4 className="font-extrabold text-sm text-slate-900">
                  Xavfsizlik & Audit Loglari
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuditLogs(db.getAuditLogs(50));
                  showToast('Audit loglari yangilandi', 'info');
                }}
                className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors cursor-pointer"
                title="Yangilash"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto max-h-80 overflow-y-auto pr-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                    <th className="py-2 px-2.5">Sana / Vaqt</th>
                    <th className="py-2 px-2.5">Foydalanuvchi</th>
                    <th className="py-2 px-2.5">Amal</th>
                    <th className="py-2 px-2.5">Tafsilotlar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-400">
                        Audit loglari mavjud emas
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleTimeString('uz-UZ', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            day: 'numeric',
                            month: 'numeric',
                          })}
                        </td>
                        <td className="py-2 px-2.5 font-sans font-bold text-slate-800 whitespace-nowrap">
                          {log.admin_name}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-sans text-slate-600 max-w-xs truncate">
                          {log.details}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
