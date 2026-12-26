import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Crosshair,
  Sparkles,
  Check,
  Compass,
  Layers,
  Truck,
  Clock,
  AlertTriangle,
  RefreshCw,
  Navigation,
} from 'lucide-react';
import {
  TASHKENT_LANDMARKS,
  LandmarkPreset,
  navigationService,
} from '../../services/navigationService';
import { geoService, GeoLocationResult } from '../../services/geoService';
import { useApp } from '../../context/AppContext';

export interface LocationSelectedPayload {
  latitude: number;
  longitude: number;
  city: string;
  district?: string;
  mahalla?: string;
  street?: string;
  house?: string;
  landmark?: string;
  fullAddress?: string;
  accuracy?: number;
  distanceKm?: number;
  durationMinutes?: number;
  durationText?: string;
  hubName?: string;
}

interface AddressMapPickerProps {
  initialLatitude?: number;
  initialLongitude?: number;
  onSelectLocation: (data: LocationSelectedPayload) => void;
}

export const AddressMapPicker: React.FC<AddressMapPickerProps> = ({
  initialLatitude,
  initialLongitude,
  onSelectLocation,
}) => {
  const { showToast, language } = useApp();
  const storeOrigin = navigationService.getFixedStoreOrigin();
  const [latitude, setLatitude] = useState(initialLatitude ?? storeOrigin.latitude);
  const [longitude, setLongitude] = useState(initialLongitude ?? storeOrigin.longitude);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locatingStatus, setLocatingStatus] = useState<string>('');
  const [zoom, setZoom] = useState(15);
  const [mapType, setMapType] = useState<'map' | 'sat'>('map');

  // Real-time calculation info for UI display
  const [detectedLocation, setDetectedLocation] = useState<GeoLocationResult | null>(null);

  // Sync initial coordinates if they change externally
  useEffect(() => {
    if (initialLatitude && initialLongitude) {
      setLatitude(initialLatitude);
      setLongitude(initialLongitude);
    }
  }, [initialLatitude, initialLongitude]);

  const handleApplyPreset = async (preset: LandmarkPreset) => {
    setSelectedPresetId(preset.id);
    setLatitude(preset.latitude);
    setLongitude(preset.longitude);

    try {
      const route = await geoService.calculateRoadRoute(preset.latitude, preset.longitude);
      const districtName = language === 'uz' ? preset.districtUz : preset.districtRu;
      const landmarkName = language === 'uz' ? preset.nameUz : preset.nameRu;
      const fullAddr = `Toshkent shahri, ${districtName}, ${landmarkName}`;

      const payload: LocationSelectedPayload = {
        latitude: preset.latitude,
        longitude: preset.longitude,
        city: 'Toshkent shahri',
        street: districtName,
        house: '1',
        landmark: landmarkName,
        fullAddress: fullAddr,
        distanceKm: route.distanceKm,
        durationMinutes: route.durationMinutes,
        durationText: route.durationText,
        hubName: route.hub?.name || 'SAHAR.UZ Hubi',
      };

      setDetectedLocation({
        latitude: preset.latitude,
        longitude: preset.longitude,
        accuracy: 10,
        fullAddress: fullAddr,
        city: 'Toshkent shahri',
        street: districtName,
        house: '1',
        landmark: landmarkName,
        distanceKm: route.distanceKm,
        distanceMeters: route.distanceMeters,
        durationMinutes: route.durationMinutes,
        durationText: route.durationText,
        hubName: route.hub?.name || 'SAHAR.UZ Hubi',
        hubAddress: route.hub?.address || 'Toshkent shahri',
        isAccuracyLow: false,
      });

      onSelectLocation(payload);

      showToast(
        language === 'uz'
          ? `Mo‘ljal tanlandi: ${preset.nameUz}`
          : `Выбран ориентир: ${preset.nameRu}`,
        'success'
      );
    } catch (e) {
      console.warn('[AddressMapPicker] Preset route calculation error:', e);
    }
  };

  const handleGetLiveGPS = async () => {
    setIsLocating(true);
    setLocatingStatus(language === 'uz' ? 'GPS so‘ralmoqda...' : 'Запрос GPS...');

    try {
      setLocatingStatus(language === 'uz' ? 'Manzil va yo‘l hisoblanmoqda...' : 'Определение адреса и маршрута...');
      const result = await geoService.detectCurrentLocation();

      setLatitude(result.latitude);
      setLongitude(result.longitude);
      setSelectedPresetId(null);
      setDetectedLocation(result);

      // Notify parent form
      onSelectLocation({
        latitude: result.latitude,
        longitude: result.longitude,
        accuracy: result.accuracy,
        fullAddress: result.fullAddress,
        city: result.city,
        district: result.district,
        mahalla: result.mahalla,
        street: result.street,
        house: result.house,
        landmark: result.landmark,
        distanceKm: result.distanceKm,
        durationMinutes: result.durationMinutes,
        durationText: result.durationText,
        hubName: result.hubName,
      });

      if (result.isAccuracyLow) {
        showToast(
          language === 'uz'
            ? `GPS olindi (Aniqlik: ±${result.accuracy}m). Iltimos, manzilni tekshiring.`
            : `GPS получен (точность: ±${result.accuracy}м). Проверьте адрес.`,
          'info'
        );
      } else {
        showToast(
          language === 'uz'
            ? 'Joriy lokatsiya va real yo‘l masofasi muvaffaqiyatli aniqlandi!'
            : 'Текущая локация и точное расстояние успешно определены!',
          'success'
        );
      }
    } catch (err: any) {
      console.error('[AddressMapPicker GPS Error]', err);
      showToast(
        err.message ||
          (language === 'uz'
            ? 'Lokatsiyani aniqlab bo‘lmadi. Ruxsatni tekshiring.'
            : 'Не удалось определить локацию.'),
        'warning'
      );
    } finally {
      setIsLocating(false);
      setLocatingStatus('');
    }
  };

  const mapUrl = `https://static-maps.yandex.ru/1.x/?ll=${longitude},${latitude}&z=${zoom}&l=${mapType}&size=600,280&pt=${longitude},${latitude},pm2rdm`;

  return (
    <div className="space-y-3 bg-stone-50 dark:bg-zinc-800/40 p-3.5 rounded-2xl border border-stone-200 dark:border-zinc-700/60">
      {/* Top Header & Prominent GPS Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-zinc-200">
          <Compass className="w-4 h-4 text-red-600" />
          <span>{language === 'uz' ? 'Xarita va GPS lokatsiya' : 'Карта и GPS локация'}</span>
        </div>

        <button
          type="button"
          id="btn-get-current-location"
          onClick={handleGetLiveGPS}
          disabled={isLocating}
          className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs shadow-md shadow-red-600/20 flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-75 cursor-pointer"
        >
          {isLocating ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Crosshair className="w-3.5 h-3.5" />
          )}
          <span>
            {isLocating
              ? locatingStatus || (language === 'uz' ? 'Aniqlanmoqda...' : 'Определение...')
              : language === 'uz'
              ? 'Joriy lokatsiyani qo‘shish'
              : 'Добавить текущую локацию'}
          </span>
        </button>
      </div>

      {/* Visual Interactive Map Preview */}
      <div className="relative rounded-2xl overflow-hidden border border-stone-200 dark:border-zinc-700 aspect-[16/8] bg-stone-200 dark:bg-zinc-800 shadow-inner">
        <img
          src={mapUrl}
          alt="Map location picker"
          className="w-full h-full object-cover"
          onError={(e) => {
            (e.target as HTMLElement).style.display = 'none';
          }}
        />

        {/* Map controls */}
        <div className="absolute top-2 right-2 flex flex-col gap-1 z-10">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(18, z + 1))}
            className="w-6 h-6 rounded-md bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow flex items-center justify-center hover:bg-white"
            title="Yaqinlashtirish"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(10, z - 1))}
            className="w-6 h-6 rounded-md bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow flex items-center justify-center hover:bg-white"
            title="Uzoqlashtirish"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setMapType((t) => (t === 'map' ? 'sat' : 'map'))}
            className="w-6 h-6 rounded-md bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-xs font-bold shadow flex items-center justify-center hover:bg-white"
            title="Qatlamlar"
          >
            <Layers className="w-3 h-3" />
          </button>
        </div>

        {/* Selected Coordinates Overlay */}
        <div className="absolute bottom-2 left-2 right-2 bg-stone-950/85 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-xl text-[10px] flex items-center justify-between">
          <div className="flex items-center gap-1 font-mono">
            <MapPin className="w-3 h-3 text-red-500 shrink-0" />
            <span>
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {detectedLocation?.accuracy && (
              <span className="text-stone-300 text-[9px]">
                ±{detectedLocation.accuracy}m
              </span>
            )}
            <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
              <Check className="w-2.5 h-2.5" />
              <span>Marker faol</span>
            </span>
          </div>
        </div>
      </div>

      {/* Dynamic Route & Address Card (Requirement #4: "📍 Yetkazish manzili", "🛣 Masofa: ~XX km", "⏱ Yetkazib berish: ~XX daqiqa") */}
      {detectedLocation && (
        <div className="p-3 bg-white dark:bg-zinc-900 rounded-2xl border border-red-200 dark:border-red-900/40 shadow-xs space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-extrabold text-stone-900 dark:text-zinc-100">
                <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />
                <span className="truncate">📍 Yetkazish manzili:</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-zinc-300 font-semibold pl-4.5 leading-snug">
                {detectedLocation.fullAddress}
              </p>
            </div>
            {detectedLocation.hubName && (
              <span className="shrink-0 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-[10px] font-bold text-stone-600 dark:text-zinc-400">
                {detectedLocation.hubName}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-100 dark:border-zinc-800 text-xs">
            <div className="flex items-center gap-1.5 p-2 rounded-xl bg-stone-50 dark:bg-zinc-800/60">
              <Truck className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-stone-500 font-bold">🛣 Masofa (Yo‘l bo‘yicha):</div>
                <div className="font-extrabold text-stone-900 dark:text-zinc-100">
                  ~{detectedLocation.distanceKm} km
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 p-2 rounded-xl bg-stone-50 dark:bg-zinc-800/60">
              <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-stone-500 font-bold">⏱ Yetkazib berish:</div>
                <div className="font-extrabold text-amber-600 dark:text-amber-400">
                  {detectedLocation.durationText || `~${detectedLocation.durationMinutes} daqiqa`}
                </div>
              </div>
            </div>
          </div>

          {detectedLocation.isAccuracyLow && (
            <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded-lg">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{detectedLocation.accuracyWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Popular Tashkent Landmarks Quick-Chips */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          <span>{language === 'uz' ? 'Toshkentning mashhur joylari:' : 'Популярные места Ташкента:'}</span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {TASHKENT_LANDMARKS.map((preset) => {
            const isSelected = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:border-red-300'
                }`}
              >
                <MapPin className="w-3 h-3 text-red-500" />
                <span>{language === 'uz' ? preset.nameUz : preset.nameRu}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

