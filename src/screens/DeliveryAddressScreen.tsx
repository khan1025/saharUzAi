import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { DeliveryAddress } from '../types';
import {
  MapPin,
  Plus,
  Check,
  Trash2,
  Navigation,
  Home,
  Briefcase,
  Building,
  Sparkles,
  Send,
  Compass,
  Truck,
  Clock,
  Edit3,
  Loader2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { AddressMapPicker, LocationSelectedPayload } from '../components/common/AddressMapPicker';
import { MapNavigationModal } from '../components/common/MapNavigationModal';
import { SwipeToDelete } from '../components/common/SwipeToDelete';
import { navigationService } from '../services/navigationService';

const makeIdempotencyKey = (): string =>
  `addr-idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export const DeliveryAddressScreen: React.FC = () => {
  const {
    addresses,
    selectedAddressId,
    setSelectedAddressId,
    addAddress,
    deleteAddress,
    restoreAddress,
    refreshAddresses,
    customer,
    updateCustomer,
    goBack,
    language,
    showToast,
    t,
  } = useApp();

  const [showNewForm, setShowNewForm] = useState(addresses.length === 0);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const fixedOrigin = navigationService.getFixedStoreOrigin();
  const [titleTag, setTitleTag] = useState<string>('Uy');
  const [city, setCity] = useState('Chirchiq shahri');
  const [street, setStreet] = useState('');
  const [house, setHouse] = useState('');
  const [apartment, setApartment] = useState('');
  const [floor, setFloor] = useState('');
  const [entrance, setEntrance] = useState('');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState<number>(fixedOrigin.latitude);
  const [longitude, setLongitude] = useState<number>(fixedOrigin.longitude);
  const [hasPickedLocation, setHasPickedLocation] = useState(false);
  const [phone, setPhone] = useState(customer.phone || '');
  const [isDefaultAddress, setIsDefaultAddress] = useState(false);
  const [activeMapAddress, setActiveMapAddress] = useState<DeliveryAddress | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeliveryAddress | null>(null);
  const [replacementDefaultId, setReplacementDefaultId] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState(false);

  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');

  // Sync addresses on mount from server
  useEffect(() => {
    setIsLoading(true);
    refreshAddresses().then((fresh) => {
      if (Array.isArray(fresh) && fresh.length > 0) {
        setShowNewForm(false);
      }
    }).finally(() => {
      setIsLoading(false);
    });
  }, [refreshAddresses]);

  // If addresses become available from server and user hasn't typed anything, show saved list
  useEffect(() => {
    if (addresses.length > 0 && !street.trim() && !house.trim()) {
      setShowNewForm(false);
    }
  }, [addresses.length]);

  // Sync phone when customer changes
  useEffect(() => {
    if (customer.phone && !phone) {
      setPhone(customer.phone);
    }
  }, [customer.phone]);

  // Dynamic road routing info detected from GPS / Map
  const [detectedRouteInfo, setDetectedRouteInfo] = useState<{
    fullAddress?: string;
    distanceKm?: number;
    durationMinutes?: number;
    durationText?: string;
    hubName?: string;
    accuracy?: number;
  } | null>(null);

  const openDeleteModal = (addr: DeliveryAddress) => {
    setDeleteTarget(addr);
    const others = addresses.filter((a) => a.id !== addr.id);
    if ((addr.is_default || addr.isDefault) && others.length > 0) {
      setReplacementDefaultId('');
    } else {
      setReplacementDefaultId('');
    }
  };

  const confirmDeleteAddress = async () => {
    if (!deleteTarget || isDeleting) return;
    const isTargetDefault = Boolean(deleteTarget.is_default || deleteTarget.isDefault);
    const others = addresses.filter((a) => a.id !== deleteTarget.id);
    setIsDeleting(true);
    try {
      await deleteAddress(
        deleteTarget.id,
        isTargetDefault && others.length > 0
          ? replacementDefaultId
            ? { nextDefaultId: replacementDefaultId }
            : { clearDefault: true }
          : undefined
      );
      setDeleteTarget(null);
      setReplacementDefaultId('');
      showToast(
        language === 'uz' ? 'Manzil o‘chirildi' : 'Адрес удален',
        'success'
      );
    } catch (err: any) {
      showToast(
        err?.message || (language === 'uz' ? 'Manzilni o‘chirib bo‘lmadi' : 'Не удалось удалить адрес'),
        'warning'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (!city.trim() || !street.trim() || !house.trim()) {
      showToast(
        language === 'uz' ? 'Shahar, ko‘cha va uy raqamini kiriting' : 'Введите город, улицу и номер дома',
        'warning'
      );
      return;
    }

    isSubmittingRef.current = true;
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = makeIdempotencyKey();
    }

    const constructedFullAddr = detectedRouteInfo?.fullAddress || `${city.trim()}, ${street.trim()}, ${house.trim()}`;
    const cleanPhone = phone.trim();

    if (cleanPhone && !customer.phone) {
      updateCustomer({ phone: cleanPhone });
    }

    const shouldBeDefault = isDefaultAddress;

    try {
      setIsSaving(true);
      const savedAddr = await addAddress({
        customer_id: customer.id,
        title: titleTag,
        city: city.trim(),
        street: street.trim(),
        house: house.trim(),
        apartment: apartment.trim() || undefined,
        floor: floor.trim() || undefined,
        entrance: entrance.trim() || undefined,
        landmark: landmark.trim() || undefined,
        ...(hasPickedLocation ? { latitude, longitude } : {}),
        phone: cleanPhone || customer.phone || '',
        fullAddress: constructedFullAddr,
        full_address: constructedFullAddr,
        distanceKm: hasPickedLocation ? detectedRouteInfo?.distanceKm : undefined,
        route_distance_km: hasPickedLocation ? detectedRouteInfo?.distanceKm : undefined,
        durationMinutes: hasPickedLocation ? detectedRouteInfo?.durationMinutes : undefined,
        route_duration_minutes: hasPickedLocation ? detectedRouteInfo?.durationMinutes : undefined,
        durationText: hasPickedLocation ? detectedRouteInfo?.durationText : undefined,
        hubName: hasPickedLocation ? detectedRouteInfo?.hubName : undefined,
        hub_name: hasPickedLocation ? detectedRouteInfo?.hubName : undefined,
        accuracy: hasPickedLocation ? detectedRouteInfo?.accuracy : undefined,
        is_default: shouldBeDefault,
        isDefault: shouldBeDefault,
        idempotency_key: idempotencyKeyRef.current,
      });

      if (shouldBeDefault && savedAddr?.id) {
        setSelectedAddressId(savedAddr.id);
      }

      await refreshAddresses();

      // Reset form fields & idempotency key for next new draft
      idempotencyKeyRef.current = '';
      setStreet('');
      setHouse('');
      setApartment('');
      setFloor('');
      setEntrance('');
      setLandmark('');
      setHasPickedLocation(false);
      setIsDefaultAddress(false);
      setShowNewForm(false);
      setDetectedRouteInfo(null);

      showToast(
        language === 'uz' ? 'Yangi manzil muvaffaqiyatli saqlandi' : 'Адрес успешно сохранен',
        'success'
      );
    } catch (err: any) {
      console.error('[DeliveryAddressScreen] Save error:', err);
      showToast(
        err.message || (language === 'uz' ? 'Manzilni saqlashda xatolik yuz berdi' : 'Ошибка при сохранении адреса'),
        'warning'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleMapLocationSelect = (data: LocationSelectedPayload) => {
    setLatitude(data.latitude);
    setLongitude(data.longitude);
    setHasPickedLocation(true);
    if (data.city) setCity(data.city);
    if (data.street) setStreet(data.street);
    if (data.house) setHouse(data.house);
    if (data.landmark) setLandmark(data.landmark);

    setDetectedRouteInfo({
      fullAddress: data.fullAddress,
      distanceKm: data.distanceKm,
      durationMinutes: data.durationMinutes,
      durationText: data.durationText,
      hubName: data.hubName,
      accuracy: data.accuracy,
    });
  };

  return (
    <div className="flex-1 flex flex-col pb-28">
      <Header title={t('addressTitle')} showBack={true} showSearch={false} />

      <main className="flex-1 px-4 py-3 space-y-4">
        {/* Saved Addresses List */}
        {!showNewForm && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-700">
                {language === 'uz' ? 'Saqlangan manzillar' : 'Сохраненные адреса'} ({addresses.length})
              </span>
              <button
                id="add-new-address-toggle-btn"
                onClick={() => setShowNewForm(true)}
                className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 bg-red-50 px-3 py-1.5 rounded-xl border border-red-200 active:scale-95 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('addNewAddress')}</span>
              </button>
            </div>

            {isLoading ? (
              <div className="bg-white p-6 rounded-2xl border border-stone-200 text-center space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-red-600 mx-auto" />
                <p className="text-xs font-medium text-stone-500">
                  {language === 'uz' ? 'Manzillar yuklanmoqda...' : 'Загрузка адресов...'}
                </p>
              </div>
            ) : addresses.length === 0 ? (
              <div className="bg-white p-6 rounded-3xl border border-dashed border-stone-300 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                  <MapPin className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-heading font-extrabold text-sm text-stone-900">
                    {language === 'uz' ? 'Hozircha saqlangan manzil yo‘q' : 'Нет сохраненных адресов'}
                  </h4>
                  <p className="text-xs text-stone-500 mt-1">
                    {language === 'uz'
                      ? 'Buyurtmalaringiz tez yetkazilishi uchun yetkazib berish manzilini qo‘shing'
                      : 'Добавьте адрес доставки для быстрого оформления заказов'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewForm(true)}
                  className="px-4 py-2.5 bg-red-600 text-white font-extrabold text-xs rounded-xl shadow-md shadow-red-600/20 inline-flex items-center gap-1.5 hover:bg-red-700 active:scale-95 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('addNewAddress')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {addresses.map((addr) => {
                  const isSelected = selectedAddressId === addr.id;
                  return (
                    <SwipeToDelete
                      key={addr.id}
                      itemId={addr.id}
                      scope="delivery-addresses"
                      roundedClassName="rounded-2xl"
                      deleteLabel={language === 'uz' ? 'O‘chirish' : 'Удалить'}
                      successMessage={language === 'uz' ? 'Manzil o‘chirildi' : 'Адрес удален'}
                      errorMessage={language === 'uz' ? 'Manzilni o‘chirib bo‘lmadi' : 'Не удалось удалить адрес'}
                      onDelete={async (id) => {
                        await deleteAddress(id);
                      }}
                      onUndo={async () => {
                        await restoreAddress(addr.id);
                      }}
                    >
                      <div
                        id={`address-item-${addr.id}`}
                        onClick={() => {
                          setSelectedAddressId(addr.id);
                          showToast(
                            language === 'uz' ? 'Yetkazish manzili tanlandi' : 'Адрес выбран',
                            'success'
                          );
                        }}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-red-50/50 border-red-600 shadow-xs ring-1 ring-red-600'
                            : 'bg-white border-stone-200 hover:border-stone-300 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                              isSelected ? 'bg-red-600 text-white' : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            {addr.title === 'Ishxona' ? (
                              <Briefcase className="w-4 h-4" />
                            ) : addr.title === 'Boshqa' ? (
                              <Building className="w-4 h-4" />
                            ) : (
                              <Home className="w-4 h-4" />
                            )}
                          </div>

                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-stone-900">
                                {addr.title || t('tagHome')}
                              </span>
                              {(isSelected || addr.is_default || addr.isDefault) && (
                                <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-red-100 text-red-600">
                                  {language === 'uz' ? 'Asosiy' : 'Основной'}
                                </span>
                              )}
                              <span className="text-[10px] text-stone-500 font-semibold">
                                {addr.city}
                              </span>
                            </div>

                            <div className="text-xs text-stone-700 font-medium leading-snug">
                              {addr.street}, {addr.house}
                              {addr.apartment ? `, ${t('apartmentLabel')} ${addr.apartment}` : ''}
                              {addr.floor ? `, ${t('floorLabel')} ${addr.floor}` : ''}
                            </div>

                            {addr.landmark && (
                              <div className="text-[10px] text-stone-400">
                                Mo‘ljal: {addr.landmark}
                              </div>
                            )}

                            {(addr.distanceKm || addr.route_distance_km) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-stone-100 text-[10px] font-bold text-stone-700">
                                  <Truck className="w-2.5 h-2.5 text-red-600" />
                                  <span>~{addr.distanceKm || addr.route_distance_km} km</span>
                                </span>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-[10px] font-bold text-amber-700">
                                  <Clock className="w-2.5 h-2.5 text-amber-600" />
                                  <span>~{addr.durationMinutes || addr.route_duration_minutes} daqiqa</span>
                                </span>
                                {(addr.hubName || addr.hub_name) && (
                                  <span className="text-[9px] text-stone-400 font-medium">
                                    ({addr.hubName || addr.hub_name})
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setActiveMapAddress(addr)}
                            className="p-1.5 text-stone-500 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                            title="Xaritada ko‘rish"
                          >
                            <Compass className="w-4 h-4 text-red-600" />
                          </button>

                          {isSelected ? (
                            <div className="w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xs">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </div>
                          ) : (
                            <button
                              onClick={() => setSelectedAddressId(addr.id)}
                              className="text-[11px] font-bold text-red-600 hover:underline px-2 py-1"
                            >
                              {t('select')}
                            </button>
                          )}

                          {addresses.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(addr)}
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-stone-100 rounded-lg transition-colors"
                              title={language === 'uz' ? 'O‘chirish' : 'Удалить'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </SwipeToDelete>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* New Address Form */}
        {showNewForm && (
          <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-extrabold text-sm text-stone-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-red-600" />
                <span>{t('newAddressTitle')}</span>
              </h3>
              {addresses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    idempotencyKeyRef.current = '';
                    setHasPickedLocation(false);
                    setShowNewForm(false);
                  }}
                  className="text-xs font-bold text-stone-500 hover:text-stone-800"
                >
                  {t('cancel')}
                </button>
              )}
            </div>

            {/* Interactive Map Location & GPS Picker */}
            <AddressMapPicker
              initialLatitude={latitude}
              initialLongitude={longitude}
              onSelectLocation={handleMapLocationSelect}
            />

            {detectedRouteInfo && (
              <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-stone-800">
                  <Edit3 className="w-3.5 h-3.5 text-red-600" />
                  <span>Manzil ma’lumotlari avtomatik to‘ldirildi</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-snug">
                  Kerak bo‘lsa, quyidagi shahar, ko‘cha, xonadon va mo‘ljallarni erkin tahrirlashingiz mumkin.
                </p>
              </div>
            )}

            <form onSubmit={handleSaveAddress} className="space-y-3">
              {/* Address Tag */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t('addressTagLabel')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['Uy', 'Ishxona', 'Boshqa'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setTitleTag(tag)}
                      className={`py-2 rounded-xl text-xs font-bold transition-all ${
                        titleTag === tag
                          ? 'bg-stone-900 text-white shadow-xs'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {tag === 'Uy' ? t('tagHome') : tag === 'Ishxona' ? t('tagWork') : t('tagOther')}
                    </button>
                  ))}
                </div>
              </div>

              {/* City */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t('cityLabel')}*
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t('cityPlaceholder')}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                />
              </div>

              {/* Street */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t('streetLabel')}*
                </label>
                <input
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder={t('streetPlaceholder')}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                />
              </div>

              {/* House & Apartment */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 mb-1">
                    {t('houseLabel')}*
                  </label>
                  <input
                    type="text"
                    required
                    value={house}
                    onChange={(e) => setHouse(e.target.value)}
                    placeholder={t('housePlaceholder')}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 mb-1">
                    {t('apartmentLabel')}
                  </label>
                  <input
                    type="text"
                    value={apartment}
                    onChange={(e) => setApartment(e.target.value)}
                    placeholder="34"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                  />
                </div>
              </div>

              {/* Floor & Entrance */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 mb-1">
                    {t('floorLabel')}
                  </label>
                  <input
                    type="text"
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    placeholder="4"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 mb-1">
                    {t('entranceLabel')}
                  </label>
                  <input
                    type="text"
                    value={entrance}
                    onChange={(e) => setEntrance(e.target.value)}
                    placeholder="1"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                  />
                </div>
              </div>

              {/* Landmark */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t('landmarkLabel')}
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder={t('landmarkPlaceholder')}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                />
              </div>

              {/* Delivery Contact Phone */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t('phoneLabel')} ({language === 'uz' ? 'Yetkazish uchun' : 'Для доставки'})
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-500 font-semibold"
                />
              </div>

              {/* Set as Default Address Checkbox */}
              <div className="flex items-center gap-2.5 py-1 px-1">
                <input
                  type="checkbox"
                  id="set-as-default-address-checkbox"
                  checked={isDefaultAddress}
                  onChange={(e) => setIsDefaultAddress(e.target.checked)}
                  className="w-4 h-4 text-red-600 rounded border-stone-300 focus:ring-red-500 accent-red-600 cursor-pointer"
                />
                <label
                  htmlFor="set-as-default-address-checkbox"
                  className="text-xs font-semibold text-stone-700 cursor-pointer select-none"
                >
                  {language === 'uz' ? 'Asosiy manzil sifatida saqlash' : 'Сохранить как основной адрес'}
                </label>
              </div>

              {/* Save Address Button */}
              <button
                type="submit"
                id="save-address-form-btn"
                disabled={isSaving}
                className="w-full py-3 bg-red-600 hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.98] text-white font-extrabold text-xs rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 mt-2 transition-all"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{language === 'uz' ? 'Saqlanmoqda...' : 'Сохранение...'}</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{t('saveAddressBtn')}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (() => {
        const isTargetDefault = Boolean(deleteTarget.is_default || deleteTarget.isDefault);
        const others = addresses.filter((a) => a.id !== deleteTarget.id);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
            onClick={() => !isDeleting && setDeleteTarget(null)}
          >
            <div
              className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl border border-stone-200 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="font-heading font-extrabold text-sm text-stone-900">
                      {language === 'uz' ? 'Manzilni o‘chirish' : 'Удалить адрес'}
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      {deleteTarget.title || t('tagHome')} — {deleteTarget.street}, {deleteTarget.house}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {isTargetDefault && others.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-stone-700">
                    {language === 'uz'
                      ? 'Bu asosiy manzil. O‘rniga boshqa asosiy manzil tanlang yoki asosiy manzilsiz davom eting:'
                      : 'Это основной адрес. Выберите другой основной адрес или продолжите без основного:'}
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {others.map((other) => (
                      <label
                        key={other.id}
                        className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                          replacementDefaultId === other.id
                            ? 'border-red-600 bg-red-50/50 text-stone-900'
                            : 'border-stone-200 bg-stone-50 text-stone-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="replacement-default"
                          checked={replacementDefaultId === other.id}
                          onChange={() => setReplacementDefaultId(other.id)}
                          className="accent-red-600"
                        />
                        <span className="truncate font-semibold">
                          {other.title || t('tagHome')}: {other.street}, {other.house}
                        </span>
                      </label>
                    ))}
                    <label
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                        replacementDefaultId === ''
                          ? 'border-stone-800 bg-stone-100 text-stone-900'
                          : 'border-stone-200 bg-white text-stone-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="replacement-default"
                        checked={replacementDefaultId === ''}
                        onChange={() => setReplacementDefaultId('')}
                        className="accent-stone-800"
                      />
                      <span className="font-semibold">
                        {language === 'uz' ? 'Asosiy manzilsiz davom etish' : 'Продолжить без основного адреса'}
                      </span>
                    </label>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold text-xs"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={confirmDeleteAddress}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{language === 'uz' ? 'O‘chirish' : 'Удалить'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Map Navigation Modal */}
      <MapNavigationModal
        isOpen={Boolean(activeMapAddress)}
        onClose={() => setActiveMapAddress(null)}
        locationSource={activeMapAddress}
        isCourierMode={false}
      />
    </div>
  );
};
