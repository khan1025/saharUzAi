import { loyaltyCredit } from '../utils/storeBasket';
import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { PromoCodeModal } from '../components/promo/PromoCodeModal';
import {
  User,
  Phone,
  MapPin,
  Package,
  Globe,
  Headphones,
  Send,
  Heart,
  ChevronRight,
  ShieldCheck,
  Check,
  Bell,
  LogOut,
  Moon,
  Sun,
  Trash2,
  AlertTriangle,
  Coins,
  History,
  QrCode,
  X,
  Receipt,
  Eye,
  Car,
  Star,
  Navigation,
  RefreshCw,
  Pencil,
  Wallet,
  Ticket,
  Info,
} from 'lucide-react';
import { db } from '../services/database';
import { authService } from '../services/authService';
import { Customer } from '../types';
import { appNotificationService } from '../services/appNotificationService';
import { telegramService } from '../services/telegramService';
import { cashbackService } from '../services/cashbackService';
import { loyaltyService } from '../services/loyaltyService';
import { bonusService } from '../services/bonusService';

const AdminProfileView = React.lazy(() =>
  import('../components/admin/AdminProfileView').then((m) => ({ default: m.AdminProfileView }))
);
const SuperAdminProfile = React.lazy(() =>
  import('../components/admin/SuperAdminProfile').then((m) => ({ default: m.SuperAdminProfile }))
);

interface ProfileScreenProps {
  onOpenAdmin: (initialTab?: string) => void;
  onOpenTelegramBridge: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = () => {
  const {
    customer,
    updateCustomer,
    deleteCustomerAccount,
    logoutCustomer,
    language,
    setLanguage,
    navigate,
    orders,
    favoriteIds,
    favoritesCount,
    openTelegramBot,
    showToast,
    theme,
    toggleTheme,
    activeBonuses,
    loyaltyBalance,
    loyaltyTransactions,
    openBonusCenter,
    setIsNotificationCenterOpen,
    unreadNotificationsCount,
    formatMoney,
    t,
    userRole,
    isSuperAdmin: contextIsSuperAdmin,
    isRoleResolved,
    isCourier,
    courierProfile,
    setCourierProfile,
    refreshUserRoleAndProfile,
    viewAsCustomer,
    setViewAsCustomer,
  } = useApp();

  const activeRewardsCount = activeBonuses.length;

  const [showPersonalInfoModal, setShowPersonalInfoModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [firstName, setFirstName] = useState(customer.firstName || '');
  const [lastName, setLastName] = useState(customer.lastName || '');
  const [email, setEmail] = useState(customer.email || '');
  const [birthDate, setBirthDate] = useState(customer.birthDate || '');
  const [phone, setPhone] = useState(customer.phone || '+998 ');

  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showPaymentHistoryModal, setShowPaymentHistoryModal] = useState(false);
  const [customerPayments, setCustomerPayments] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showCashbackModal, setShowCashbackModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>(() => {
    try {
      if (typeof window !== 'undefined' && customer?.id) {
        return localStorage.getItem(`sahar_qr_cache_${customer.id}`) || '';
      }
    } catch {}
    return '';
  });

  const [systemSettings, setSystemSettings] = useState(() => db.getSystemSettings());
  const [adminSession, setAdminSession] = useState(() => authService.getAdminSession());
  const [pushEnabled, setPushEnabled] = useState(() => appNotificationService.isPushEnabled());

  // Live QR code generation
  useEffect(() => {
    let isMounted = true;
    if (!customer?.id) return;
    const token = customer.qr_token || (customer as any).qrToken;
    const cacheKey = `sahar_qr_cache_${customer.id}`;

    if (!qrDataUrl) {
      const cached = typeof window !== 'undefined' ? localStorage.getItem(cacheKey) : null;
      if (cached && isMounted) setQrDataUrl(cached);
    }

    cashbackService.generateQrDataUrl(customer.id, token).then((url) => {
      if (isMounted && url) {
        setQrDataUrl(url);
        try {
          localStorage.setItem(cacheKey, url);
        } catch {}
      }
    });

    return () => {
      isMounted = false;
    };
  }, [customer?.id, customer?.qr_token, (customer as any)?.qrToken, qrDataUrl]);

  const effectiveTgId = String(
    telegramService.getTelegramUserId() ||
      customer?.telegram_user_id ||
      customer?.telegramId ||
      adminSession?.user?.telegram_id ||
      ''
  ).trim();

  const effectiveTgUsername = String(
    telegramService.getTelegramUsername() ||
      customer?.telegramUsername ||
      customer?.username ||
      adminSession?.user?.username ||
      ''
  ).trim();

  const isSuperAdmin =
    contextIsSuperAdmin ||
    userRole === 'super_admin' ||
    adminSession?.user?.role === 'super_admin';

  useEffect(() => {
    const unsub = db.subscribe(() => {
      setSystemSettings(db.getSystemSettings());
      setAdminSession(authService.getAdminSession());
    });
    return () => unsub();
  }, []);

  // Courier Detection & Resolution
  const activeCourierRecord =
    courierProfile ||
    (effectiveTgId ? db.getCourierByTelegramId(effectiveTgId) : null) ||
    db
      .getCouriers()
      .find(
        (c) =>
          (c.customerId && customer?.id && c.customerId === customer.id) ||
          (c.customer_id && customer?.id && c.customer_id === customer.id)
      ) ||
    null;

  const [courierStats, setCourierStats] = useState<{
    today: number;
    total: number;
    rating: number;
    ratingCount: number;
  }>({
    today: (activeCourierRecord as any)?.todayDeliveries || 0,
    total: (activeCourierRecord as any)?.totalDeliveries || 0,
    rating: (activeCourierRecord as any)?.rating || 5.0,
    ratingCount: (activeCourierRecord as any)?.rating_count || 0,
  });
  const [isLoadingCourierStats, setIsLoadingCourierStats] = useState(false);

  const [courierStatus, setCourierStatus] = useState<'ONLINE' | 'OFFLINE' | 'BUSY'>(() => {
    const s = ((activeCourierRecord as any)?.status || 'ONLINE').toUpperCase();
    return (s === 'OFFLINE' || s === 'BUSY' ? s : 'ONLINE') as any;
  });
  const [isUpdatingCourierStatus, setIsUpdatingCourierStatus] = useState(false);

  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [editVehicleType, setEditVehicleType] = useState('CAR');
  const [editVehicleBrand, setEditVehicleBrand] = useState('Chevrolet');
  const [editVehicleModel, setEditVehicleModel] = useState('');
  const [editVehiclePlate, setEditVehiclePlate] = useState('');
  const [editVehicleColor, setEditVehicleColor] = useState('Oq');
  const [isSavingVehicle, setIsSavingVehicle] = useState(false);

  const fetchCourierStats = useCallback(
    async (cId?: string) => {
      const courierIdToFetch = cId || activeCourierRecord?.id;
      if (!courierIdToFetch) return;
      setIsLoadingCourierStats(true);
      try {
        const res = await fetch(`/api/courier/statistics?courierId=${encodeURIComponent(courierIdToFetch)}`, {
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            ...authService.getCustomerAuthHeaders(),
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.statistics) {
            setCourierStats({
              today: data.statistics.today?.delivered ?? 0,
              total: data.statistics.totalDelivered ?? 0,
              rating: data.statistics.rating ?? 5.0,
              ratingCount: data.statistics.totalRatings ?? 0,
            });
            if (data.courier?.status) {
              const normS = String(data.courier.status).toUpperCase();
              setCourierStatus((normS === 'OFFLINE' || normS === 'BUSY' ? normS : 'ONLINE') as any);
            }
          }
        }
      } catch {
        // ignore
      } finally {
        setIsLoadingCourierStats(false);
      }
    },
    [activeCourierRecord?.id]
  );

  useEffect(() => {
    if (activeCourierRecord?.id) {
      fetchCourierStats(activeCourierRecord.id);
    }
  }, [activeCourierRecord?.id, fetchCourierStats]);

  const handleUpdateCourierStatus = async (newStatus: 'ONLINE' | 'OFFLINE' | 'BUSY') => {
    if (!activeCourierRecord?.id || isUpdatingCourierStatus) return;
    setIsUpdatingCourierStatus(true);
    try {
      const res = await fetch('/api/courier/status', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getCustomerAuthHeaders(),
        },
        body: JSON.stringify({
          courierId: activeCourierRecord.id,
          status: newStatus,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCourierStatus(newStatus);
        if (courierProfile) {
          setCourierProfile({
            ...courierProfile,
            status: newStatus,
            courierStatus: newStatus,
          });
        }
        try {
          db.updateCourierStatus(activeCourierRecord.id, newStatus as any);
        } catch {}
        showToast(
          newStatus === 'ONLINE'
            ? 'Ish faoliyati: Online'
            : newStatus === 'BUSY'
            ? 'Ish faoliyati: Band'
            : 'Ish faoliyati: Offline',
          'success'
        );
      } else {
        showToast(data.error || 'Holatni o‘zgartirib bo‘lmadi', 'warning');
      }
    } catch (e: any) {
      showToast(e.message || 'Xatolik yuz berdi', 'warning');
    } finally {
      setIsUpdatingCourierStatus(false);
    }
  };

  const handleOpenVehicleModal = () => {
    const v = (activeCourierRecord as any)?.vehicle;
    setEditVehicleType(v?.vehicle_type || (activeCourierRecord as any)?.transportType || 'CAR');
    setEditVehicleBrand(v?.vehicle_brand || 'Chevrolet');
    setEditVehicleModel(v?.vehicle_model || (activeCourierRecord as any)?.transportModel || '');
    setEditVehiclePlate(v?.vehicle_plate_number || (activeCourierRecord as any)?.transportNumber || '');
    setEditVehicleColor(v?.vehicle_color || 'Oq');
    setShowVehicleModal(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourierRecord?.id || isSavingVehicle) return;
    const cleanModel = editVehicleModel.trim();
    const cleanPlate = editVehiclePlate.trim().toUpperCase();
    if (!cleanModel) {
      showToast('Transport modelini kiritish majburiy', 'warning');
      return;
    }
    setIsSavingVehicle(true);
    try {
      const res = await fetch('/api/courier/vehicle', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getCustomerAuthHeaders(),
        },
        body: JSON.stringify({
          courierId: activeCourierRecord.id,
          vehicle: {
            vehicle_type: editVehicleType,
            vehicle_brand: editVehicleBrand.trim() || 'Chevrolet',
            vehicle_model: cleanModel,
            vehicle_plate_number: cleanPlate || 'Kiritilmagan',
            vehicle_color: editVehicleColor.trim() || 'Oq',
          },
        }),
      });
      const data = await res.json();
      if (data.success && data.vehicle) {
        if (courierProfile) {
          setCourierProfile({
            ...courierProfile,
            vehicle: data.vehicle,
            transportModel: `${data.vehicle.vehicle_brand} ${data.vehicle.vehicle_model}`.trim(),
            transportNumber: data.vehicle.vehicle_plate_number,
            transportType: data.vehicle.vehicle_type,
          });
        }
        try {
          db.updateCourierVehicle(activeCourierRecord.id, data.vehicle);
        } catch {}
        setShowVehicleModal(false);
        showToast('Transport ma’lumotlari saqlandi', 'success');
      } else {
        showToast(data.error || 'Saqlab bo‘lmadi', 'warning');
      }
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'warning');
    } finally {
      setIsSavingVehicle(false);
    }
  };

  // Sync form inputs when modal opens
  useEffect(() => {
    if (!showPersonalInfoModal) {
      setFirstName(customer.firstName || customer.name?.split(' ')[0] || '');
      setLastName(customer.lastName || customer.name?.split(' ').slice(1).join(' ') || '');
      setEmail(customer.email || '');
      setBirthDate(customer.birthDate || '');
      setPhone(customer.phone || '+998 ');
    }
  }, [customer, showPersonalInfoModal]);

  // Fetch authoritative profile from backend
  useEffect(() => {
    let isMounted = true;
    const fetchLatestProfile = async () => {
      if (!customer.id || customer.id === 'guest-local') return;
      try {
        const res = await fetch(`/api/customer/profile?customerId=${encodeURIComponent(customer.id)}`, {
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            ...authService.getCustomerAuthHeaders(),
          },
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.success && data.customer) {
            const serverCust = data.customer;
            const mergedCust: Customer = {
              ...customer,
              ...serverCust,
              qr_token: serverCust.qr_token || (serverCust as any).qrToken || customer.qr_token,
              qrToken: serverCust.qr_token || (serverCust as any).qrToken || customer.qrToken,
              phone: serverCust.phone && serverCust.phone.trim() !== '' ? serverCust.phone : customer.phone || '',
              name:
                serverCust.name &&
                serverCust.name !== 'Foydalanuvchi' &&
                serverCust.name !== 'Telegram Foydalanuvchisi'
                  ? serverCust.name
                  : customer.name || serverCust.name,
            };

            db.insertOrUpdateCustomer(mergedCust);

            if (Array.isArray(data.cashbackLedger)) {
              db.syncCashbackLedger(mergedCust.id, data.cashbackLedger);
              loyaltyService.syncFromLedger(mergedCust.id, data.cashbackLedger, data.loyaltyBalance);
            }
            if (Array.isArray(data.bonuses)) {
              db.syncCustomerBonuses(mergedCust.id, data.bonuses);
            }
            bonusService.evaluateCustomerBonuses(mergedCust.id);
            updateCustomer(mergedCust);
          }
        }
      } catch {
        // ignore network hiccups
      }
    };

    fetchLatestProfile();
    refreshUserRoleAndProfile();
    return () => {
      isMounted = false;
    };
  }, [customer.id, refreshUserRoleAndProfile]);

  const supportPhone = systemSettings?.support_phone || '';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const fullName = `${cleanFirst} ${cleanLast}`.trim() || customer.name || 'Hurmatli mijoz';

    const updates = {
      name: fullName,
      firstName: cleanFirst,
      lastName: cleanLast,
      email: email.trim(),
      birthDate: birthDate.trim(),
      phone: phone.trim(),
      telegramUsername: customer.telegramUsername || customer.username || '',
      addresses: customer.addresses || [],
    };

    setIsSaving(true);
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...authService.getCustomerAuthHeaders(),
        },
        body: JSON.stringify({
          customerId: customer.id,
          ...updates,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.customer) {
        throw new Error(data.error || 'Server ma’lumotlarni saqlay olmadi');
      }

      updateCustomer(data.customer);
      setShowPersonalInfoModal(false);
      showToast(
        language === 'uz' ? 'Profil ma’lumotlari saqlandi' : 'Данные профиля сохранены',
        'success'
      );
    } catch (err: any) {
      showToast(
        err.message || (language === 'uz' ? 'Ma’lumotlarni saqlashda xatolik' : 'Ошибка сохранения'),
        'warning'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const togglePush = () => {
    const next = !pushEnabled;
    setPushEnabled(next);
    appNotificationService.setPushEnabled(next);
    showToast(
      next
        ? language === 'uz'
          ? 'Xabarnomalar yoqildi'
          : 'Уведомления включены'
        : language === 'uz'
        ? 'Xabarnomalar o‘chirildi'
        : 'Уведомления выключены',
      'info'
    );
  };

  const activeAdminUser = adminSession?.user || null;
  const normUserRole = (userRole || '').toLowerCase().trim();
  const normAdminRole = (activeAdminUser?.role || '').toLowerCase().trim();

  const isCashierUser =
    !isSuperAdmin &&
    (normUserRole === 'cashier' || normAdminRole === 'cashier' || normAdminRole === 'kassir');
  const isRealAdmin =
    (isSuperAdmin ||
      normAdminRole === 'super_admin' ||
      normAdminRole === 'admin' ||
      normUserRole === 'admin' ||
      normUserRole === 'super_admin') &&
    !isCashierUser;
  const isCourierUser =
    !isRealAdmin &&
    !isCashierUser &&
    (isCourier || normUserRole === 'courier' || customer.role === 'courier' || Boolean(activeCourierRecord));

  if (!isRoleResolved) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
        <div className="w-10 h-10 border-3 border-red-600 border-t-transparent rounded-full animate-spin mb-3" />
        <span className="text-xs font-semibold text-stone-500">Profil yuklanmoqda...</span>
      </div>
    );
  }

  // CASHIER PORTAL VIEW (Strictly isolated for Cashier role)
  if (isCashierUser && !viewAsCustomer) {
    return (
      <div className="min-h-screen bg-stone-50 pb-28 pt-4 px-4 max-w-xl mx-auto space-y-4">
        <div className="bg-white rounded-3xl p-5 border border-stone-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 border border-emerald-300 text-emerald-700 flex items-center justify-center font-black text-lg">
                🧾
              </div>
              <div>
                <h1 className="text-base font-black text-stone-900 font-heading">
                  {activeAdminUser?.name || customer.name || 'Kassir'}
                </h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white uppercase tracking-wider">
                    Kassir
                  </span>
                  <span className="text-xs text-stone-500 font-medium">
                    {activeAdminUser?.branch || 'Bosh do‘kon'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setViewAsCustomer(true)}
              className="px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Mijoz ko‘rinishi</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 border border-stone-200 shadow-sm space-y-2.5">
          <button
            type="button"
            onClick={() => navigate('cashier', { tab: 'daily_cash' })}
            className="w-full p-4 bg-gradient-to-r from-red-600 to-rose-700 text-white rounded-2xl shadow-md flex items-center justify-between font-bold text-sm cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Coins className="w-5 h-5" />
              <span>Kunlik Kassa & Z-Report</span>
            </div>
            <ChevronRight className="w-5 h-5 text-white/80" />
          </button>

          <button
            type="button"
            onClick={() => navigate('cashier', { tab: 'pos' })}
            className="w-full p-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-2xl shadow-md flex items-center justify-between font-bold text-sm cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Receipt className="w-5 h-5" />
              <span>Kassa & POS Terminali</span>
            </div>
            <ChevronRight className="w-5 h-5 text-white/80" />
          </button>
        </div>

        <button
          type="button"
          onClick={async () => {
            await authService.logoutAdmin();
            setAdminSession(null);
            setViewAsCustomer(true);
            showToast('Kassadan chiqildi', 'info');
          }}
          className="w-full py-3 px-4 rounded-2xl border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-stone-500" />
          <span>Kassadan chiqish</span>
        </button>
      </div>
    );
  }

  // COURIER PORTAL VIEW (Strictly isolated for Courier role)
  if (isCourierUser && !viewAsCustomer) {
    const rawVehicle = (activeCourierRecord as any)?.vehicle;
    const vehicleModel =
      (activeCourierRecord as any)?.transportModel ||
      `${rawVehicle?.vehicle_brand || ''} ${rawVehicle?.vehicle_model || ''}`.trim() ||
      'Kiritilmagan';
    const vehiclePlate =
      (activeCourierRecord as any)?.transportNumber ||
      rawVehicle?.vehicle_plate_number ||
      'Kiritilmagan';

    return (
      <div className="min-h-screen bg-stone-50 pb-36 pt-4 px-4 max-w-xl mx-auto space-y-4">
        <div className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 text-white flex items-center justify-center font-black text-2xl shadow-md shrink-0">
                🚚
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-black text-stone-900 font-heading truncate">
                  {activeCourierRecord?.fullName || customer.name || 'Kuryer'}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white uppercase tracking-wider inline-block mt-0.5">
                  Kuryer
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setViewAsCustomer(true)}
              className="px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0"
            >
              <Eye className="w-3.5 h-3.5 text-stone-500" />
              <span>Mijoz ko‘rinishi</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['ONLINE', 'BUSY', 'OFFLINE'] as const).map((statusVal) => (
              <button
                key={statusVal}
                type="button"
                disabled={isUpdatingCourierStatus}
                onClick={() => handleUpdateCourierStatus(statusVal)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  courierStatus === statusVal
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white text-stone-700 border-stone-200'
                }`}
              >
                {statusVal}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 border border-stone-200 shadow-xs space-y-3">
          <button
            type="button"
            onClick={() => navigate('courier', { tab: 'active' })}
            className="w-full p-4 bg-gradient-to-r from-amber-600 to-orange-600 text-white rounded-2xl shadow-md flex items-center justify-between font-bold text-sm cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Navigation className="w-5 h-5" />
              <span>Buyurtmalar & GPS Xarita</span>
            </div>
            <ChevronRight className="w-5 h-5 text-white/80" />
          </button>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200">
              <div className="text-[10px] text-stone-400 font-bold uppercase">Transport</div>
              <div className="font-black text-stone-900 mt-0.5 truncate">{vehicleModel}</div>
            </div>
            <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-stone-400 font-bold uppercase">Raqam</div>
                <div className="font-mono font-black text-stone-900 mt-0.5">{vehiclePlate}</div>
              </div>
              <button
                type="button"
                onClick={handleOpenVehicleModal}
                className="p-1.5 rounded-lg bg-amber-100 text-amber-800 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
              <div className="text-[10px] text-stone-400">Bugun</div>
              <div className="font-black text-base tabular-nums">{courierStats.today}</div>
            </div>
            <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
              <div className="text-[10px] text-stone-400">Jami</div>
              <div className="font-black text-base tabular-nums">{courierStats.total}</div>
            </div>
            <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
              <div className="text-[10px] text-stone-400">Reyting</div>
              <div className="font-black text-base text-amber-500 flex items-center justify-center gap-0.5 tabular-nums">
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                <span>{courierStats.rating}</span>
              </div>
            </div>
          </div>
        </div>

        {showVehicleModal && (
          <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-5 border border-stone-200 shadow-2xl w-full max-w-sm space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                <div className="flex items-center gap-2 font-black text-sm text-stone-900">
                  <Car className="w-4 h-4 text-amber-600" />
                  <span>Transport Ma’lumotlari</span>
                </div>
                <button type="button" onClick={() => setShowVehicleModal(false)} className="cursor-pointer">
                  <X className="w-4 h-4 text-stone-500" />
                </button>
              </div>
              <form onSubmit={handleSaveVehicle} className="space-y-3 text-xs">
                <input
                  type="text"
                  value={editVehicleModel}
                  onChange={(e) => setEditVehicleModel(e.target.value)}
                  placeholder="Model (masalan: Cobalt)"
                  required
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl font-bold"
                />
                <input
                  type="text"
                  value={editVehiclePlate}
                  onChange={(e) => setEditVehiclePlate(e.target.value.toUpperCase())}
                  placeholder="Davlat raqami"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono font-bold"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowVehicleModal(false)}
                    className="flex-1 py-2.5 bg-stone-100 text-stone-700 rounded-xl font-bold cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingVehicle}
                    className="flex-1 py-2.5 bg-amber-600 text-white rounded-xl font-bold cursor-pointer"
                  >
                    {isSavingVehicle ? 'Saqlanmoqda...' : 'Saqlash'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ADMIN / SUPER_ADMIN VIEW (Strictly isolated: never rendered when viewAsCustomer or customer role)
  if (isRealAdmin && !viewAsCustomer) {
    return (
      <React.Suspense
        fallback={
          <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-6 text-center animate-pulse">
            <div className="w-10 h-10 border-3 border-red-600 border-t-transparent rounded-full animate-spin mb-3" />
            <span className="text-xs font-semibold text-stone-500">Admin Profili yuklanmoqda...</span>
          </div>
        }
      >
        {isSuperAdmin ? (
          <SuperAdminProfile
            adminUser={activeAdminUser}
            effectiveTgId={effectiveTgId}
            effectiveTgUsername={effectiveTgUsername}
            onNavigateToModule={(mod) => navigate('admin_engine', { module: mod })}
            onOpenPos={() => navigate('pos')}
            onOpenHome={() => navigate('home')}
            onLogout={logoutCustomer}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        ) : (
          <AdminProfileView
            adminUser={activeAdminUser}
            effectiveTgId={effectiveTgId}
            effectiveTgUsername={effectiveTgUsername}
            isSuperAdmin={false}
            onNavigateToModule={(mod) => navigate('admin_engine', { module: mod })}
            onOpenPos={() => navigate('pos')}
            onSwitchToCustomerView={() => setViewAsCustomer(true)}
            onLogout={logoutCustomer}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        )}
      </React.Suspense>
    );
  }

  // =========================================================================
  // CUSTOMER PROFILE UI (Strictly clean, modern e-commerce design)
  // =========================================================================
  const tierUpper = String(customer.loyaltyTier || '').toUpperCase();
  const hasEarnedTier =
    tierUpper === 'PLATINUM' ||
    tierUpper === 'GOLD' ||
    tierUpper === 'SILVER' ||
    Boolean((customer as any)?.isPro || (customer as any)?.is_pro);

  const tierLabel =
    tierUpper === 'PLATINUM'
      ? language === 'uz'
        ? 'Platinum mijoz'
        : 'Platinum клиент'
      : tierUpper === 'GOLD' || (customer as any)?.isPro || (customer as any)?.is_pro
      ? language === 'uz'
        ? 'Gold mijoz'
        : 'Gold клиент'
      : language === 'uz'
      ? 'Kumush mijoz'
      : 'Silver клиент';

  const displayName =
    customer.name && customer.name !== 'Mehmon foydalanuvchi' && customer.name !== 'Foydalanuvchi' && customer.name !== 'Telegram Foydalanuvchisi'
      ? customer.name
      : language === 'uz'
      ? 'Mehmon'
      : 'Гость';

  const displayPhone =
    customer.phone && customer.phone.trim() !== '' && customer.phone.trim() !== '+998'
      ? customer.phone
      : language === 'uz'
      ? 'Telefon kiritilmagan'
      : 'Телефон не указан';

  const activeOrdersCount = orders.filter(
    (o) => !['delivered', 'cancelled', 'DELIVERED', 'CANCELLED'].includes(String(o.status))
  ).length;

  return (
    <div className="flex-1 flex flex-col bg-[#F7F7F8] dark:bg-stone-950 min-h-screen pb-28">
      {/* Staff preview return bar ONLY when staff deliberately enabled viewAsCustomer */}
      {(isCashierUser || isCourierUser || isRealAdmin) && viewAsCustomer && (
        <div className="bg-stone-900 text-white px-4 py-2 flex items-center justify-between text-xs sticky top-0 z-40 border-b border-amber-500/40">
          <span className="font-bold text-amber-300">
            {language === 'uz' ? 'Mijoz ko‘rinishi' : 'Режим клиента'}
          </span>
          <button
            type="button"
            onClick={() => setViewAsCustomer(false)}
            className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-stone-950 font-black rounded-lg text-xs cursor-pointer"
          >
            {language === 'uz' ? 'Xodim paneliga qaytish' : 'Вернуться в панель'}
          </button>
        </div>
      )}

      {/* Top Header Bar: Icon + Mening profilim + Bell */}
      <header className="bg-white dark:bg-stone-900 border-b border-stone-200/70 dark:border-stone-800 px-4 py-3 sticky top-0 z-30">
        <div className="flex items-center justify-between max-w-2xl mx-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center">
              <User className="w-5 h-5 stroke-[2.2]" />
            </div>
            <h1 className="text-lg font-heading font-black text-stone-900 dark:text-white tracking-tight">
              {language === 'uz' ? 'Mening profilim' : 'Мой профиль'}
            </h1>
          </div>

          <button
            id="profile-bell-btn"
            type="button"
            onClick={() => setIsNotificationCenterOpen(true)}
            className="relative w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 flex items-center justify-center text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            aria-label={language === 'uz' ? 'Bildirishnomalar' : 'Уведомления'}
          >
            <Bell className="w-5 h-5 stroke-[2]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-stone-900 tabular-nums">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 pt-3.5 pb-6 space-y-3.5 max-w-2xl mx-auto w-full">
        {/* 1. Identity Card with Online Status + Right-side Clickable QR Preview */}
        <section className="bg-white dark:bg-stone-900 rounded-3xl p-4 border border-stone-200/80 dark:border-stone-800 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-full bg-linear-to-tr from-red-600 via-rose-500 to-amber-500 text-white font-heading font-black text-2xl flex items-center justify-center shadow-md ring-2 ring-white dark:ring-stone-800 overflow-hidden">
                {((customer as any).photoUrl || (customer as any).photo_url) ? (
                  <img
                    src={(customer as any).photoUrl || (customer as any).photo_url}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  displayName[0]?.toUpperCase() || 'M'
                )}
              </div>
              <span
                className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-stone-900"
                title="Online"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base sm:text-lg font-heading font-black text-stone-900 dark:text-white truncate">
                {displayName}
              </h2>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-400">
                <span className="w-5 h-5 rounded-full bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                  <Phone className="w-3 h-3" />
                </span>
                <span className="font-mono truncate">{displayPhone}</span>
              </div>
              {hasEarnedTier && (
                <button
                  type="button"
                  onClick={() => openBonusCenter('RULES')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
                >
                  <span>👑</span>
                  <span>{tierLabel}</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Clickable QR Code Mini Card */}
          <button
            id="profile-qr-preview-btn"
            type="button"
            onClick={() => setShowQrModal(true)}
            className="shrink-0 flex flex-col items-center gap-1 p-2 rounded-2xl bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 border border-stone-200/80 dark:border-stone-700 transition-all active:scale-95 cursor-pointer"
          >
            <div className="w-16 h-16 rounded-xl bg-white p-1 flex items-center justify-center border border-stone-200/70">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Mening QR kodim"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-10 h-10 text-stone-400" />
              )}
            </div>
            <span className="text-[10px] font-bold text-stone-600 dark:text-stone-300 whitespace-nowrap">
              {language === 'uz' ? 'Mening QR kodim' : 'Мой QR-код'}
            </span>
          </button>
        </section>

        {/* 2. Red-Orange Cashback Balance Card */}
        <section
          className="rounded-3xl p-4 sm:p-5 text-white shadow-lg shadow-red-600/20 flex items-center justify-between gap-3 relative overflow-hidden"
          style={{ background: 'linear-gradient(115deg,#64162e,#9d213f 68%,#ad5a37)' }}
        >
          <div className="flex items-center gap-3 min-w-0 z-10">
            <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white/90">
                {language === 'uz' ? 'Cashback balansim' : 'Мой баланс кешбэка'}
              </div>
              <div className="text-xl sm:text-2xl font-heading font-black tracking-tight tabular-nums mt-0.5 [overflow-wrap:anywhere]">
                {loyaltyBalance.toLocaleString()}{' '}
                <span className="text-sm font-bold">{language === 'uz' ? 'so‘m' : 'сум'}</span>
              </div>
            </div>
          </div>

          <button
            id="profile-cashback-details-btn"
            type="button"
            onClick={() => setShowCashbackModal(true)}
            className="shrink-0 z-10 px-3.5 py-2 rounded-full bg-[#ffebbb] text-[#6c310f] hover:bg-amber-50 active:scale-95 text-xs font-black shadow-sm flex items-center gap-1 transition-all cursor-pointer"
          >
            <span>{language === 'uz' ? 'Batafsil' : 'Подробнее'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </section>

        {/* 3. 4 Quick-Service Action Tiles */}
        <section className="grid grid-cols-4 gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => navigate('orders')}
            className="relative bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-95 rounded-2xl p-2.5 sm:p-3 border border-stone-200/80 dark:border-stone-800 shadow-2xs flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all"
          >
            {activeOrdersCount > 0 && (
              <span className="absolute -top-1.5 -right-1 min-w-[20px] h-[20px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-stone-900 tabular-nums">
                {activeOrdersCount}
              </span>
            )}
            <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <span className="text-[10.5px] sm:text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2">
              {language === 'uz' ? 'Mening buyurtmalarim' : 'Мои заказы'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('favorites')}
            className="relative bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-95 rounded-2xl p-2.5 sm:p-3 border border-stone-200/80 dark:border-stone-800 shadow-2xs flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all"
          >
            {favoritesCount > 0 && (
              <span className="absolute -top-1.5 -right-1 min-w-[20px] h-[20px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-stone-900 tabular-nums">
                {favoritesCount}
              </span>
            )}
            <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-red-600 flex items-center justify-center">
              <Heart className="w-5 h-5 fill-red-500/20" />
            </div>
            <span className="text-[10.5px] sm:text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2">
              {language === 'uz' ? 'Yoqtirishlar' : 'Избранное'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('address_manager')}
            className="relative bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-95 rounded-2xl p-2.5 sm:p-3 border border-stone-200/80 dark:border-stone-800 shadow-2xs flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all"
          >
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <span className="text-[10.5px] sm:text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2">
              {language === 'uz' ? 'Manzillarim' : 'Мои адреса'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openBonusCenter('ACTIVE')}
            className="relative bg-white dark:bg-stone-900 hover:bg-stone-50 active:scale-95 rounded-2xl p-2.5 sm:p-3 border border-stone-200/80 dark:border-stone-800 shadow-2xs flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all"
          >
            {activeRewardsCount > 0 && (
              <span className="absolute -top-1.5 -right-1 min-w-[20px] h-[20px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-stone-900 tabular-nums">
                {activeRewardsCount}
              </span>
            )}
            <div className="w-10 h-10 rounded-2xl bg-fuchsia-50 dark:bg-fuchsia-950/40 text-fuchsia-600 flex items-center justify-center">
              <Ticket className="w-5 h-5" />
            </div>
            <span className="text-[10.5px] sm:text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight line-clamp-2">
              {language === 'uz' ? 'Mening kuponlarim' : 'Мои купоны'}
            </span>
          </button>
        </section>

        {/* 4. Settings & Services List Card */}
        <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200/80 dark:border-stone-800 shadow-2xs divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPersonalInfoModal(true)}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <User className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Shaxsiy ma’lumotlar' : 'Личные данные'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz' ? 'Ism, telefon va profil ma’lumotlari' : 'Имя, телефон и данные профиля'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setShowCashbackModal(true)}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <History className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Cashback tarixi' : 'История кешбэка'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz' ? 'Cashback tushumlari va sarflari' : 'Начисления и списания кешбэка'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setShowNotificationModal(true)}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <Bell className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Bildirishnomalar' : 'Уведомления'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz' ? 'Buyurtma va aksiyalar haqida xabarlar' : 'Статусы заказов и акции'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => navigate('address_manager')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <MapPin className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Yetkazib berish manzillari' : 'Адреса доставки'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz' ? 'Saqlangan manzillarni boshqarish' : 'Управление адресами'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              setLoadingPayments(true);
              fetch(`/api/customer/payments?customerId=${encodeURIComponent(customer.id)}`, {
                credentials: 'include',
                headers: authService.getCustomerAuthHeaders(),
              })
                .then((r) => r.json())
                .then((data) => {
                  if (data.success) setCustomerPayments(data.payments || []);
                })
                .catch(() => {})
                .finally(() => setLoadingPayments(false));
              setShowPaymentHistoryModal(true);
            }}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <Receipt className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'To‘lovlar tarixi va cheklar' : 'История платежей'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz' ? 'Onlayn to‘lovlar va kvitansiyalar' : 'Чеки и онлайн-платежи'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setShowSupportModal(true)}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <Headphones className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Yordam markazi' : 'Центр поддержки'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz'
                    ? 'Savollar, murojaatlar va operator bilan bog‘lanish'
                    : 'Вопросы и связь с оператором'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setShowAboutModal(true)}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
                <Info className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Ilova haqida' : 'О приложении'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {language === 'uz'
                    ? 'Til, mavzu va Sahar.uz haqida ma’lumot'
                    : 'Язык, тема и информация о Sahar.uz'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>
        </section>

        {/* 5. Logout Button */}
        <button
          id="customer-logout-btn"
          type="button"
          onClick={async () => {
            await logoutCustomer();
            showToast(
              language === 'uz' ? 'Hisobdan muvaffaqiyatli chiqildi' : 'Вы вышли из аккаунта',
              'info'
            );
          }}
          className="w-full min-h-[52px] bg-white dark:bg-stone-900 hover:bg-red-50/60 dark:hover:bg-red-950/20 border border-stone-200/90 dark:border-stone-800 rounded-2xl text-red-600 font-black text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer shadow-2xs"
        >
          <LogOut className="w-4.5 h-4.5 stroke-[2.3]" />
          <span>{language === 'uz' ? 'Chiqish' : 'Выйти'}</span>
        </button>
      </main>

      {/* Modals */}
      <PromoCodeModal isOpen={isPromoModalOpen} onClose={() => setIsPromoModalOpen(false)} />

      {/* Personal Info Edit Modal */}
      {showPersonalInfoModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowPersonalInfoModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-heading font-black text-stone-900 dark:text-white">
                {language === 'uz' ? 'Shaxsiy ma’lumotlar' : 'Личные данные'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPersonalInfoModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-stone-500 mb-1">
                    {language === 'uz' ? 'Ism *' : 'Имя *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl font-semibold text-stone-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-500 mb-1">
                    {language === 'uz' ? 'Familiya' : 'Фамилия'}
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl font-semibold text-stone-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-500 mb-1">
                  {t('phoneLabel')} *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl font-semibold font-mono text-stone-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-500 mb-1">
                  {language === 'uz' ? 'Tug‘ilgan sana' : 'Дата рождения'}
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl font-semibold text-stone-900 dark:text-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPersonalInfoModal(false)}
                  className="flex-1 h-10 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold rounded-xl cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 h-10 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {isSaving
                    ? language === 'uz'
                      ? 'Saqlanmoqda...'
                      : 'Сохранение...'
                    : language === 'uz'
                    ? 'Saqlash'
                    : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cashback History Modal */}
      {showCashbackModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowCashbackModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-md p-5 shadow-2xl border border-stone-200 dark:border-stone-800 max-h-[82vh] flex flex-col space-y-4"
          >
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <div>
                <h3 className="text-sm font-heading font-black text-stone-900 dark:text-white">
                  {language === 'uz' ? 'Cashback tarixi' : 'История кешбэка'}
                </h3>
                <p className="text-xs font-bold text-red-600 tabular-nums mt-0.5">
                  {language === 'uz' ? 'Joriy balans:' : 'Текущий баланс:'}{' '}
                  {loyaltyBalance.toLocaleString()} {language === 'uz' ? 'so‘m' : 'сум'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCashbackModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {loyaltyTransactions && loyaltyTransactions.length > 0 ? (
                loyaltyTransactions.map((tx: any, idx: number) => {
                  const isCredit = loyaltyCredit(tx);
                  const linked = tx.orderId && orders.find(o => o.id === tx.orderId &&
                    (o.customer_id || o.customerId) === customer.id);
                  const reason = (language === 'uz' ? tx.descriptionUz : tx.descriptionRu)
                    || tx.description || tx.reason || (tx.type === 'EXPIRED'
                      ? (language === 'uz' ? 'Muddati tugagan' : 'Срок истёк')
                      : isCredit ? (language === 'uz' ? 'Keshbek olindi' : 'Начисление')
                      : (language === 'uz' ? 'Keshbek sarflandi' : 'Списание'));
                  const amt = Math.abs(Number(tx.amount ?? tx.points ?? 0));
                  return (
                    <div
                      key={tx.id || idx}
                      className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/70 dark:border-stone-700 flex items-center justify-between"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-stone-800 dark:text-stone-200 truncate">
                          {reason}
                        </div>
                        {linked && <button type="button" className="block min-h-10 text-[#a42140] font-bold underline dark:text-rose-300"
                          onClick={() => {setShowCashbackModal(false); navigate('order_confirmation',{orderId:linked.id});}}>
                          {language === 'uz' ? 'Buyurtma' : 'Заказ'} № {linked.order_number || linked.orderNumber || linked.id}
                        </button>}
                        {(tx.createdAt || tx.created_at) && (
                          <div className="text-[10px] text-stone-400 mt-0.5">
                            {new Date(tx.createdAt || tx.created_at).toLocaleDateString('uz-UZ', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                        )}
                      </div>
                      <span
                        className={`font-black font-heading px-2 py-0.5 rounded-lg shrink-0 tabular-nums ${
                          isCredit
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {amt.toLocaleString('ru-RU')} {language === 'uz' ? 'so‘m' : 'сум'}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-stone-400 space-y-1">
                  <Coins className="w-8 h-8 mx-auto opacity-50 mb-1" />
                  <p className="font-bold text-stone-600 dark:text-stone-300">
                    {language === 'uz' ? 'Hozircha tranzaksiyalar yo‘q' : 'Транзакций пока нет'}
                  </p>
                  <p className="text-[11px]">
                    {language === 'uz'
                      ? 'Xaridlaringizdan to‘plangan keshbek tarixi shu yerda ko‘rinadi.'
                      : 'Здесь будут отображаться начисления кешбэка за покупки.'}
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowCashbackModal(false);
                openBonusCenter('HISTORY');
              }}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              {language === 'uz' ? 'Bonus markazini ochish' : 'Открыть центр бонусов'}
            </button>
          </div>
        </div>
      )}

      {/* Full-screen Customer QR Modal */}
      {showQrModal && (
        <div
          id="modal-customer-qr-fullscreen"
          className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setShowQrModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm p-6 flex flex-col items-center text-center shadow-2xl border border-stone-200 relative"
          >
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="absolute right-4 top-4 w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{language === 'uz' ? 'Faol QR kod' : 'Активный QR-код'}</span>
            </div>

            <h3 className="text-lg font-heading font-black text-stone-900 leading-tight">{displayName}</h3>
            <p className="text-xs text-stone-500 font-mono mt-0.5">
              ID: {customer.id.replace('cust-', 'SHR-').toUpperCase()}
            </p>

            <div className="bg-white p-4 rounded-3xl border-2 border-stone-900/10 shadow-lg my-4">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Customer Fullscreen QR" className="w-56 h-56 object-contain" />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center bg-stone-50 rounded-2xl">
                  <QrCode className="w-24 h-24 text-stone-300 animate-pulse" />
                </div>
              )}
            </div>

            <div className="w-full bg-linear-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-3 mb-3">
              <div className="text-[11px] font-semibold text-amber-800">
                {language === 'uz' ? 'Cashback balansingiz' : 'Ваш баланс кешбэка'}
              </div>
              <div className="text-2xl font-heading font-black text-stone-900 mt-0.5 tabular-nums">
                {loyaltyBalance.toLocaleString()}{' '}
                <span className="text-xs font-bold text-amber-700">
                  {language === 'uz' ? 'so‘m' : 'сум'}
                </span>
              </div>
            </div>

            <p className="text-xs text-stone-500 leading-relaxed">
              {language === 'uz'
                ? 'Kassada xarid qilayotganda ushbu QR kodni kassirga ko‘rsating.'
                : 'Покажите этот QR-код кассиру при оплате покупок.'}
            </p>
          </div>
        </div>
      )}

      {/* Support Modal */}
      {showSupportModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowSupportModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-stone-900 dark:text-stone-100 text-sm font-heading">
                <Headphones className="w-4.5 h-4.5 text-red-600" />
                <span>{language === 'uz' ? 'Yordam markazi' : 'Центр поддержки'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  openTelegramBot();
                  setShowSupportModal(false);
                }}
                className="w-full py-3 bg-[#0088cc] hover:bg-[#0077b5] text-white font-bold rounded-2xl text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Telegram: @SaharUz_bot</span>
              </button>

              {supportPhone && (
                <a
                  href={`tel:${supportPhone.replace(/\s+/g, '')}`}
                  onClick={() => setShowSupportModal(false)}
                  className="w-full py-3 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 font-bold rounded-2xl text-xs flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4 text-emerald-600" />
                  <span className="font-mono">{supportPhone}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Notifications Settings & Center Modal */}
      {showNotificationModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowNotificationModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-stone-900 dark:text-stone-100 text-sm font-heading">
                <Bell className="w-4.5 h-4.5 text-red-600" />
                <span>{language === 'uz' ? 'Bildirishnomalar' : 'Уведомления'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowNotificationModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-stone-50 dark:bg-stone-800/50 rounded-2xl border border-stone-200 dark:border-stone-700/60 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                  {language === 'uz' ? 'Buyurtma va aksiya xabarlari' : 'Уведомления о заказах'}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={pushEnabled} onChange={togglePush} className="sr-only peer" />
                <div className="w-11 h-6 bg-stone-200 dark:bg-stone-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600" />
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowNotificationModal(false);
                setIsNotificationCenterOpen(true);
              }}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              {language === 'uz' ? 'Barcha xabarlarni ko‘rish' : 'Все уведомления'}
            </button>
          </div>
        </div>
      )}

      {/* About & App Settings Modal (Language, Theme, Account Deletion) */}
      {showAboutModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowAboutModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-stone-900 dark:text-stone-100 text-sm font-heading">
                <Info className="w-4.5 h-4.5 text-red-600" />
                <span>{language === 'uz' ? 'Ilova haqida va sozlamalar' : 'О приложении'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAboutModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-stone-50 dark:bg-stone-800 rounded-2xl text-xs space-y-1">
              <div className="font-heading font-black text-base text-red-600">
                SAHAR<span className="text-stone-900 dark:text-white">.UZ</span>
              </div>
              <p className="text-stone-500 dark:text-stone-400">
                {language === 'uz'
                  ? 'Tezkor supermarket yetkazib berish va sodiqlik ekotizimi.'
                  : 'Быстрая доставка продуктов и программа лояльности.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold text-stone-500 uppercase">
                {language === 'uz' ? 'Ilova tili' : 'Язык'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage('uz')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    language === 'uz'
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  <span>🇺🇿</span>
                  <span>O‘zbekcha</span>
                  {language === 'uz' && <Check className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('ru')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    language === 'ru'
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  <span>🇷🇺</span>
                  <span>Русский</span>
                  {language === 'ru' && <Check className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-full py-2.5 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2 text-stone-800 dark:text-stone-200">
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-stone-600" />}
                <span>{language === 'uz' ? 'Mavzu' : 'Тема'}</span>
              </span>
              <span className="text-stone-500">{theme === 'dark' ? 'Tungi' : 'Yorug‘'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAboutModal(false);
                setShowDeleteModal(true);
              }}
              className="w-full py-2.5 px-3 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{language === 'uz' ? 'Hisobni o‘chirish' : 'Удалить аккаунт'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Payment History Modal */}
      {showPaymentHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowPaymentHistoryModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-stone-200 dark:border-stone-800 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <h3 className="font-heading font-black text-sm text-stone-900 dark:text-white">
                {language === 'uz' ? 'To‘lovlar tarixi' : 'История платежей'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPaymentHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
              {loadingPayments ? (
                <div className="p-8 text-center text-stone-400">
                  <div className="w-6 h-6 border-2 border-red-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <span>Yuklanmoqda...</span>
                </div>
              ) : customerPayments.length === 0 ? (
                <div className="p-8 text-center text-stone-400 space-y-1">
                  <p className="font-bold">Hozircha to‘lovlar yo‘q</p>
                </div>
              ) : (
                customerPayments.map((p) => (
                  <div key={p.id} className="p-3 bg-stone-50 dark:bg-stone-800 rounded-2xl border border-stone-200/90 dark:border-stone-700 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold font-mono text-stone-900 dark:text-white">
                        #{p.metadata?.order_number || p.order_id}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-stone-400">{p.provider}</span>
                      <span className="font-black font-heading text-stone-900 dark:text-white tabular-nums">
                        {formatMoney(p.amount)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowDeleteModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-stone-200 dark:border-stone-800"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-heading font-black text-stone-900 dark:text-white">
                {language === 'uz' ? 'Hisobni o‘chirishni tasdiqlaysizmi?' : 'Подтвердите удаление аккаунта'}
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                {language === 'uz'
                  ? 'Barcha manzillaringiz, buyurtmalar tarixi va keshbek balansingiz o‘chiriladi.'
                  : 'Все ваши адреса, заказы и кешбэк будут удалены.'}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-2.5 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold rounded-xl text-xs cursor-pointer"
              >
                {language === 'uz' ? 'Bekor qilish' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteCustomerAccount();
                  setShowDeleteModal(false);
                }}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                {language === 'uz' ? 'Ha, o‘chirish' : 'Да, удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
