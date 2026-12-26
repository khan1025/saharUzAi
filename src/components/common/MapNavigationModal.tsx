import React, { useState, useEffect } from 'react';
import {
  Navigation,
  MapPin,
  ExternalLink,
  Copy,
  Check,
  X,
  Compass,
  Layers,
  Sparkles,
  Truck,
  Clock,
  ShieldCheck,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import {
  navigationService,
  NAVIGATION_PROVIDERS,
} from '../../services/navigationService';
import { geoService, RoadRouteResult } from '../../services/geoService';
import {
  NavigationProvider,
  NavigationLocation,
  DeliveryAddress,
  Order,
} from '../../types';
import { useApp } from '../../context/AppContext';

interface MapNavigationModalProps {
  isOpen: boolean;
  onClose: () => void;
  locationSource?: DeliveryAddress | Order | NavigationLocation | null;
  orderNumber?: string;
  recipientName?: string;
  recipientPhone?: string;
  isCourierMode?: boolean;
}

export const MapNavigationModal: React.FC<MapNavigationModalProps> = ({
  isOpen,
  onClose,
  locationSource,
  orderNumber,
  recipientName,
  recipientPhone,
  isCourierMode = false,
}) => {
  const { showToast, language } = useApp();
  const [selectedProvider, setSelectedProvider] = useState<NavigationProvider>(
    () => navigationService.getPreferredProvider()
  );
  const [rememberProvider, setRememberProvider] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [mapZoom, setMapZoom] = useState(15);
  const [mapType, setMapType] = useState<'map' | 'sat'>('map');

  // Real road route state
  const [realRoute, setRealRoute] = useState<RoadRouteResult | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);

  const loc = navigationService.resolveLocation(locationSource);
  const hasValidDestCoords = navigationService.isValidCoordinate(loc.latitude, loc.longitude);

  useEffect(() => {
    if (!isOpen) return;
    setRealRoute(null);
    if (!hasValidDestCoords || !loc.latitude || !loc.longitude) return;

    let active = true;
    setIsLoadingRoute(true);
    geoService
      .calculateRoadRoute(loc.latitude, loc.longitude)
      .then((res) => {
        if (active && res?.success) {
          setRealRoute(res);
        }
      })
      .catch((err) => {
        console.warn('[MapNavigationModal] Route calculation failed:', err);
      })
      .finally(() => {
        if (active) {
          setIsLoadingRoute(false);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, loc.latitude, loc.longitude, hasValidDestCoords]);

  if (!isOpen) return null;

  const hub = navigationService.getFixedStoreOrigin();
  const fallbackDistanceKm =
    hasValidDestCoords && loc.latitude !== undefined && loc.longitude !== undefined
      ? navigationService.calculateDistanceKm(hub.latitude, hub.longitude, loc.latitude, loc.longitude)
      : 0;
  const fallbackEtaMinutes = navigationService.estimateTransitMinutes(fallbackDistanceKm);

  const displayDistanceKm = realRoute?.distanceKm ?? fallbackDistanceKm;
  const displayEtaMinutes = realRoute?.durationMinutes ?? fallbackEtaMinutes;
  const displayHubName = realRoute?.hub?.name ?? hub.name;

  const handleLaunchNavigation = (providerId: NavigationProvider, action: 'navigate' | 'view_map' = 'navigate') => {
    if (rememberProvider) {
      navigationService.setPreferredProvider(providerId);
    }
    navigationService.openNavigation(providerId, loc, action);
    showToast(
      language === 'uz'
        ? `${providerId.replace('_', ' ').toUpperCase()} ochilmoqda...`
        : `Открытие ${providerId.replace('_', ' ').toUpperCase()}...`,
      'info'
    );
  };

  const handleCopyCoordinates = () => {
    if (!loc.latitude || !loc.longitude) return;
    const text = `${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}`;
    navigator.clipboard.writeText(text);
    setCopiedCoords(true);
    showToast(
      language === 'uz' ? 'Koordinatalar nusxalandi' : 'Координаты скопированы',
      'success'
    );
    setTimeout(() => setCopiedCoords(false), 2000);
  };

  const handleCopyAddress = () => {
    if (!loc.addressText) return;
    navigator.clipboard.writeText(loc.addressText);
    setCopiedAddress(true);
    showToast(
      language === 'uz' ? 'Manzil matni nusxalandi' : 'Адрес скопирован',
      'success'
    );
    setTimeout(() => setCopiedAddress(false), 2000);
  };

  const previewLat = hasValidDestCoords ? loc.latitude! : hub.latitude;
  const previewLon = hasValidDestCoords ? loc.longitude! : hub.longitude;
  const staticMapUrl = `https://static-maps.yandex.ru/1.x/?ll=${previewLon},${previewLat}&z=${mapZoom}&l=${mapType}&size=600,320&pt=${previewLon},${previewLat},pm2rdm`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[92vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base font-heading">
                {isCourierMode
                  ? language === 'uz'
                    ? 'Kuryer Navigatsiyasi & Xarita'
                    : 'Навигация для курьера'
                  : language === 'uz'
                  ? 'Yetkazish Nuqtasi & Xarita'
                  : 'Точка доставки и карта'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {orderNumber ? `Buyurtma: #${orderNumber}` : 'SAHAR.UZ Geomanzil'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Interactive Map Visualizer */}
          <div className="relative rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 aspect-[16/9] shadow-inner group">
            <img
              src={staticMapUrl}
              alt="Map location preview"
              className="w-full h-full object-cover transition-transform duration-300"
              onError={(e) => {
                // Fallback to stylized SVG map placeholder if network fails
                (e.target as HTMLElement).style.display = 'none';
              }}
            />

            {/* Map Controls */}
            <div className="absolute top-2 right-2 flex flex-col gap-1.5 z-10">
              <button
                type="button"
                onClick={() => setMapZoom((z) => Math.min(18, z + 1))}
                className="w-7 h-7 rounded-lg bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow-md flex items-center justify-center hover:bg-white"
                title="Yaqinlashtirish"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setMapZoom((z) => Math.max(10, z - 1))}
                className="w-7 h-7 rounded-lg bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow-md flex items-center justify-center hover:bg-white"
                title="Uzoqlashtirish"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setMapType((t) => (t === 'map' ? 'sat' : 'map'))}
                className="w-7 h-7 rounded-lg bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow-md flex items-center justify-center hover:bg-white"
                title="Sun'iy yo'ldosh rejimi"
              >
                <Layers className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Live GPS Coordinates Tag on Map */}
            <div className="absolute bottom-2 left-2 right-2 bg-zinc-900/80 backdrop-blur-xs text-white p-2 rounded-xl text-[11px] flex items-center justify-between">
              <div className="flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                <span className="font-mono font-medium truncate">
                  {hasValidDestCoords
                    ? `${loc.latitude?.toFixed(5)}, ${loc.longitude?.toFixed(5)}`
                    : 'Mijoz aniq GPS yubormagan (matnli manzil)'}
                </span>
              </div>
              <button
                onClick={handleCopyCoordinates}
                className="px-2 py-0.5 rounded-md bg-white/20 hover:bg-white/30 text-[10px] font-bold shrink-0 flex items-center gap-1 transition-colors"
              >
                {copiedCoords ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Nusxalandi</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Nusxa</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Delivery & Distance Metrics */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60 space-y-0.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                  <Truck className="w-3 h-3 text-red-600" />
                  <span>Masofa (Hubdan)</span>
                </div>
                {isLoadingRoute && <RefreshCw className="w-2.5 h-2.5 animate-spin text-zinc-400" />}
              </div>
              <div className="font-black text-sm text-zinc-900 dark:text-zinc-100">
                ~{displayDistanceKm} km
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                {displayHubName}
              </div>
            </div>

            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60 space-y-0.5">
              <div className="flex items-center gap-1 text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                <Clock className="w-3 h-3 text-amber-500" />
                <span>Yetkazish vaqti</span>
              </div>
              <div className="font-black text-sm text-amber-600 dark:text-amber-400">
                ~{displayEtaMinutes} daqiqa
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                Yo‘l bo‘yicha hisoblangan
              </div>
            </div>
          </div>

          {/* Full Address Block */}
          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-500 text-[10px] uppercase">
                To‘liq yetkazish manzili:
              </span>
              <button
                onClick={handleCopyAddress}
                className="text-[10px] font-bold text-red-600 hover:underline flex items-center gap-1"
              >
                {copiedAddress ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>Manzilni nusxalash</span>
              </button>
            </div>
            <p className="font-semibold text-zinc-800 dark:text-zinc-200 leading-snug">
              {loc.addressText}
            </p>
            {recipientName && (
              <p className="text-[11px] text-zinc-500 pt-1 border-t border-zinc-200/40 dark:border-zinc-700/40">
                Qabul qiluvchi: <strong>{recipientName}</strong>
                {recipientPhone && ` (${recipientPhone})`}
              </p>
            )}
          </div>

          {/* Navigation App Choices Grid */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                {language === 'uz'
                  ? 'Navigatsiya ilovasini tanlang:'
                  : 'Выберите приложение навигатора:'}
              </h4>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>To‘g‘ridan-to‘g‘ri yo‘nalish</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {NAVIGATION_PROVIDERS.map((provider) => {
                const isCurrent = selectedProvider === provider.id;

                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => {
                      setSelectedProvider(provider.id);
                      handleLaunchNavigation(provider.id, 'navigate');
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all relative flex items-center justify-between group ${
                      isCurrent
                        ? 'border-red-600 bg-red-50/50 dark:bg-red-950/20 shadow-xs'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs text-white shadow-xs shrink-0"
                        style={{ backgroundColor: provider.brandColor }}
                      >
                        <Navigation className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 truncate">
                          <span>{language === 'uz' ? provider.nameUz : provider.nameRu}</span>
                          {provider.badgeText && (
                            <span className="px-1.5 py-0.2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[9px] text-zinc-500 font-semibold">
                              {provider.badgeText}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {language === 'uz' ? provider.descriptionUz : provider.descriptionRu}
                        </p>
                      </div>
                    </div>

                    <ExternalLink className="w-3.5 h-3.5 text-zinc-400 group-hover:text-red-600 transition-colors shrink-0 ml-1" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Remember Preference Checkbox */}
          <div className="pt-2 flex items-center gap-2">
            <input
              type="checkbox"
              id="remember-nav-provider"
              checked={rememberProvider}
              onChange={(e) => setRememberProvider(e.target.checked)}
              className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-zinc-300 dark:border-zinc-700"
            />
            <label
              htmlFor="remember-nav-provider"
              className="text-xs text-zinc-600 dark:text-zinc-400 select-none cursor-pointer"
            >
              Tanlangan ilovani keyingi safar uchun eslab qolish
            </label>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-zinc-50 dark:bg-zinc-800/80 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleLaunchNavigation(selectedProvider, 'view_map')}
            className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-xs transition-colors flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Faqat xaritani ochish</span>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchNavigation(selectedProvider, 'navigate')}
            className="flex-1 px-5 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-md shadow-red-600/20 flex items-center justify-center gap-2 transition-all"
          >
            <Navigation className="w-4 h-4" />
            <span>Yo‘nalishni boshlash</span>
          </button>
        </div>
      </div>
    </div>
  );
};
