/**
 * SAHAR.UZ Navigation & Geolocation Service
 * "Sahardan arzon narxlar!"
 *
 * Provides type-safe deep linking and web mapping URLs for Couriers, Operators, and Customers:
 * - Yandex Maps & Yandex Navigator (Most popular in Uzbekistan / Tashkent)
 * - Google Maps (Universal global standard)
 * - 2GIS (High precision building entrance data for Tashkent)
 * - Waze (Real-time traffic & hazard routing)
 * - Apple Maps (Native iOS navigation)
 *
 * Security & Reliability:
 * - Strict coordinate validation (-90 <= lat <= 90, -180 <= lon <= 180)
 * - Haversine distance & courier transit ETA calculations
 * - XSS & Open Redirect protection with sanitized URL parameters
 * - Telegram WebApp openLink support
 * - Zero required external paid API keys
 */

import {
  NavigationProvider,
  NavigationAction,
  NavigationLocation,
  NavigationProviderConfig,
  DeliveryAddress,
  Order,
} from '../types';
import { db } from './database';

const PREFERRED_PROVIDER_KEY = 'sahar_preferred_nav_provider';

export interface LandmarkPreset {
  id: string;
  nameUz: string;
  nameRu: string;
  districtUz: string;
  districtRu: string;
  latitude: number;
  longitude: number;
  landmarkHint: string;
}

export const TASHKENT_LANDMARKS: LandmarkPreset[] = [
  {
    id: 'chilonzor_center',
    nameUz: 'Chilonzor Savdo Markazi',
    nameRu: 'ТЦ Чиланзар',
    districtUz: 'Chilonzor tumani',
    districtRu: 'Чиланзарский район',
    latitude: 41.2725,
    longitude: 69.2045,
    landmarkHint: 'Chilonzor metro bekati yonida',
  },
  {
    id: 'novza_metro',
    nameUz: 'Novza Metro & Bunyodkor',
    nameRu: 'Метро Новза',
    districtUz: 'Chilonzor tumani',
    districtRu: 'Чиланзарский район',
    latitude: 41.2862,
    longitude: 69.2291,
    landmarkHint: 'Muqimiy va Bunyodkor chorrahasi',
  },
  {
    id: 'oloy_bozori',
    nameUz: 'Oloy Bozori & Markaziy Bank',
    nameRu: 'Алайский рынок',
    districtUz: 'Yunusobod tumani',
    districtRu: 'Юнусабадский район',
    latitude: 41.3198,
    longitude: 69.2825,
    landmarkHint: 'Amir Temur shox ko‘chasi',
  },
  {
    id: 'buyuk_ipak_yoli',
    nameUz: 'Buyuk Ipak Yo‘li (Maksim Gorkiy)',
    nameRu: 'Буюк Ипак Йули',
    districtUz: 'Mirzo Ulug‘bek tumani',
    districtRu: 'Мирзо-Улугбекский район',
    latitude: 41.3262,
    longitude: 69.3364,
    landmarkHint: 'Sayohat mehmonxonasi yonida',
  },
  {
    id: 'chorsu_bozori',
    nameUz: 'Chorsu Bozori & Eski Shahar',
    nameRu: 'Рынок Чорсу',
    districtUz: 'Shayxontohur tumani',
    districtRu: 'Шайхантахурский район',
    latitude: 41.3274,
    longitude: 69.2355,
    landmarkHint: 'Ko‘kaldosh madrasasi yaqinida',
  },
  {
    id: 'beruniy_metro',
    nameUz: 'Beruniy & Talabalar Shaharchasi',
    nameRu: 'Метро Беруни',
    districtUz: 'Olmazor tumani',
    districtRu: 'Алмазарский район',
    latitude: 41.3444,
    longitude: 69.2069,
    landmarkHint: 'O‘zMU va TDTU kampusi',
  },
  {
    id: 'parkent_bozori',
    nameUz: 'Parkent Bozori & Korzinka',
    nameRu: 'Паркентский рынок',
    districtUz: 'Yashnobod tumani',
    districtRu: 'Яшнабадский район',
    latitude: 41.3092,
    longitude: 69.3142,
    landmarkHint: 'Parkent va Maxdumquli chorrahasi',
  },
  {
    id: 'shimoliy_vokzal',
    nameUz: 'Shimoliy Vokzal (Toshkent Markaziy)',
    nameRu: 'Северный вокзал',
    districtUz: 'Mirobod tumani',
    districtRu: 'Мирабадский район',
    latitude: 41.2917,
    longitude: 69.2882,
    landmarkHint: 'Temir yo‘l vokzali',
  },
  {
    id: 'qoratosh_samarqand_darvoza',
    nameUz: 'Samarqand Darvoza & Qoratosh',
    nameRu: 'Самарканд Дарвоза',
    districtUz: 'Shayxontohur tumani',
    districtRu: 'Шайхантахурский район',
    latitude: 41.3168,
    longitude: 69.2312,
    landmarkHint: 'Qoratosh ko‘chasi, 5A',
  },
  {
    id: 'sergeli_yarmarka',
    nameUz: 'Sergeli Dehqon Bozori',
    nameRu: 'Сергели рынок',
    districtUz: 'Sergeli tumani',
    districtRu: 'Сергелийский район',
    latitude: 41.2269,
    longitude: 69.2215,
    landmarkHint: 'Yangisergeli ko‘chasi',
  },
  {
    id: 'tashkent_city',
    nameUz: 'Tashkent City Park & Mall',
    nameRu: 'Ташкент Сити',
    districtUz: 'Shayxontohur tumani',
    districtRu: 'Шайхантахурский район',
    latitude: 41.3129,
    longitude: 69.2524,
    landmarkHint: 'Navoiy va Islom Karimov shox ko‘chalari',
  },
  {
    id: 'yakkasaroy_shota_rustaveli',
    nameUz: 'Grand Mir & Shota Rustaveli',
    nameRu: 'Шота Руставели',
    districtUz: 'Yakkasaroy tumani',
    districtRu: 'Яккасарайский район',
    latitude: 41.2954,
    longitude: 69.2638,
    landmarkHint: 'Grand Mir mehmonxonasi qarshisida',
  },
];

export const NAVIGATION_PROVIDERS: NavigationProviderConfig[] = [
  {
    id: 'yandex_navi',
    nameUz: 'Yandex Navigator',
    nameRu: 'Яндекс Навигатор',
    brandColor: '#FFCC00',
    badgeText: 'Kuryerlar tanlovi',
    descriptionUz: 'Toshkent bo‘yicha eng qulay va tezkor avto yo‘nalish',
    descriptionRu: 'Быстрый и точный автомобильный маршрут по Ташкенту',
    isNaviSupported: true,
  },
  {
    id: 'yandex_maps',
    nameUz: 'Yandex Xaritalar',
    nameRu: 'Яндекс Карты',
    brandColor: '#FC3F1D',
    badgeText: 'Eng aniq xarita',
    descriptionUz: 'Uy raqamlari, kirish joylari va transport ma’lumotlari',
    descriptionRu: 'Номера домов, подъезды и детальная карта города',
    isNaviSupported: true,
  },
  {
    id: 'google_maps',
    nameUz: 'Google Xaritalar',
    nameRu: 'Google Maps',
    brandColor: '#4285F4',
    badgeText: 'Global standart',
    descriptionUz: 'Xalqaro xaritalar va marshrut tuzish',
    descriptionRu: 'Универсальные карты и навигация для любых устройств',
    isNaviSupported: true,
  },
  {
    id: 'twogis',
    nameUz: '2GIS Xaritasi',
    nameRu: '2ГИС Ташкент',
    brandColor: '#2DB400',
    badgeText: 'Podezdlar aniqligi',
    descriptionUz: 'Bino kirish eshiklari, tashkilotlar va qavatlar',
    descriptionRu: 'Входы в здания, поэтажные планы и организации',
    isNaviSupported: true,
  },
  {
    id: 'waze',
    nameUz: 'Waze',
    nameRu: 'Waze',
    brandColor: '#33CCFF',
    badgeText: 'Tirbandlik & Radar',
    descriptionUz: 'Jonli tirbandliklar, radarlar va yo‘l hodisalari',
    descriptionRu: 'Пробки в реальном времени, радары и предупреждения',
    isNaviSupported: true,
  },
  {
    id: 'apple_maps',
    nameUz: 'Apple Maps',
    nameRu: 'Apple Maps',
    brandColor: '#999999',
    badgeText: 'iOS uchun',
    descriptionUz: 'iPhone va iPad qurilmalari uchun o‘rnatilgan xarita',
    descriptionRu: 'Встроенные карты для устройств iPhone и iPad',
    isNaviSupported: true,
  },
];

export const navigationService = {
  /**
   * Detect known legacy Tashkent center placeholder coordinates
   */
  isTashkentCenterPlaceholder(lat?: number | null, lon?: number | null): boolean {
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return false;
    return (
      (Math.abs(lat - 41.31108) < 0.005 && Math.abs(lon - 69.24056) < 0.005) ||
      (Math.abs(lat - 41.2995) < 0.005 && Math.abs(lon - 69.2401) < 0.005)
    );
  },

  /**
   * Single permanent Fixed SAHAR.UZ Store Origin (Chirchiq, Amir Temur, Sahovat ko'chasi)
   */
  getFixedStoreOrigin(): {
    id: string;
    name: string;
    country: string;
    region: string;
    city: string;
    neighborhood: string;
    street: string;
    landmark: string;
    address: string;
    fullAddress: string;
    latitude: number;
    longitude: number;
    isPinVerified: boolean;
    updatedAt?: string;
    updatedBy?: string;
  } {
    const origin = db.getStoreOrigin();
    return {
      ...origin,
      address: origin.fullAddress,
    };
  },

  /**
   * Sync authoritative Fixed SAHAR.UZ Store Origin from backend database
   */
  async syncStoreOriginFromServer(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const res = await fetch('/api/store-origin');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && data.storeOrigin && this.isValidCoordinate(data.storeOrigin.latitude, data.storeOrigin.longitude)) {
        db.updateStoreOrigin(data.storeOrigin, data.storeOrigin.updatedBy);
      }
    } catch {
      // ignore network error; local persisted store origin remains authoritative
    }
  },

  /**
   * Validate coordinates range (-90 <= lat <= 90, -180 <= lon <= 180)
   */
  isValidCoordinate(lat?: number | null, lon?: number | null): boolean {
    if (typeof lat !== 'number' || typeof lon !== 'number') return false;
    if (isNaN(lat) || isNaN(lon)) return false;
    return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && (lat !== 0 || lon !== 0);
  },

  /**
   * ALWAYS returns the single permanent Fixed SAHAR.UZ Store Origin (Chirchiq).
   * Multi-hub switching to Tashkent hubs, admin GPS, or courier GPS is strictly forbidden.
   */
  getWarehouseHub(_userLat?: number, _userLon?: number): { id: string; name: string; latitude: number; longitude: number; address: string; isPinVerified?: boolean } {
    const origin = this.getFixedStoreOrigin();
    return {
      id: origin.id,
      name: origin.name,
      latitude: origin.latitude,
      longitude: origin.longitude,
      address: origin.fullAddress,
      isPinVerified: origin.isPinVerified,
    };
  },

  /**
   * Straight line distance in km
   */
  calculateStraightDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    if (!this.isValidCoordinate(lat1, lon1) || !this.isValidCoordinate(lat2, lon2)) {
      return 0;
    }
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  },

  /**
   * Real automobile road distance in kilometers between two geo points
   * Uses calibrated 1.25x road network factor
   */
  calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const straightKm = this.calculateStraightDistanceKm(lat1, lon1, lat2, lon2);
    if (straightKm <= 0) return 0;
    // Calibrated urban road factor (~1.25x)
    return Math.round(straightKm * 1.25 * 10) / 10;
  },

  /**
   * Estimate courier driving transit time in minutes from distance
   */
  estimateTransitMinutes(distanceKm: number): number {
    if (distanceKm <= 0) return 15;
    // Average vehicle speed in urban/suburban traffic (~32 km/h) + 5 min dispatch/packing buffer
    const speedKmH = 32;
    const drivingMinutes = Math.round((distanceKm / speedKmH) * 60);
    return Math.max(10, drivingMinutes + 5);
  },

  /**
   * Async live road routing via backend API
   */
  async fetchRoadRoute(userLat: number, userLon: number): Promise<{
    distanceKm: number;
    durationMinutes: number;
    durationText: string;
    hub: { name: string; address: string; latitude: number; longitude: number };
  }> {
    try {
      const res = await fetch(`/api/geo/route-calculate?lat=${userLat}&lon=${userLon}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return {
            distanceKm: data.distanceKm,
            durationMinutes: data.durationMinutes,
            durationText: data.durationText,
            hub: data.hub,
          };
        }
      }
    } catch (e) {
      console.warn('[NavigationService] Route API failed, falling back:', e);
    }

    const nearestHub = this.getWarehouseHub(userLat, userLon);
    const dist = this.calculateDistanceKm(nearestHub.latitude, nearestHub.longitude, userLat, userLon);
    const dur = this.estimateTransitMinutes(dist);

    return {
      distanceKm: dist,
      durationMinutes: dur,
      durationText: `~${dur} daqiqa`,
      hub: nearestHub,
    };
  },

  /**
   * Resolve customer destination location object from DeliveryAddress, Order, or NavigationLocation.
   * NEVER falls back to hardcoded Tashkent center coordinates (41.2995, 69.2401).
   */
  resolveLocation(source?: DeliveryAddress | Order | NavigationLocation | null): NavigationLocation {
    if (!source) {
      const hub = this.getFixedStoreOrigin();
      return {
        latitude: hub.latitude,
        longitude: hub.longitude,
        title: hub.name,
        addressText: hub.fullAddress,
        city: hub.city,
      };
    }

    const src = source as any;

    // Extract nested address object if source is an Order
    const isOrderLike =
      'order_number' in src ||
      'orderNumber' in src ||
      'delivery_address' in src ||
      'deliveryAddress' in src ||
      'delivery_address_snapshot' in src ||
      'delivery_latitude' in src ||
      'destination_latitude' in src;

    if (isOrderLike) {
      const nestedAddr =
        (typeof src.delivery_address === 'object' ? src.delivery_address : null) ||
        (typeof src.deliveryAddress === 'object' ? src.deliveryAddress : null) ||
        (typeof src.address === 'object' ? src.address : null) ||
        (typeof src.delivery_address_snapshot === 'object' ? src.delivery_address_snapshot : null) ||
        {};

      const rawLat =
        src.destination_latitude ??
        src.destinationLatitude ??
        src.delivery_latitude ??
        src.deliveryLatitude ??
        src.customer_latitude ??
        src.customerLatitude ??
        nestedAddr.latitude ??
        nestedAddr.customer_latitude;
      const rawLon =
        src.destination_longitude ??
        src.destinationLongitude ??
        src.delivery_longitude ??
        src.deliveryLongitude ??
        src.customer_longitude ??
        src.customerLongitude ??
        nestedAddr.longitude ??
        nestedAddr.customer_longitude;

      const city = nestedAddr.city || src.city || '';
      const street = nestedAddr.street || src.street || '';
      const house = nestedAddr.house || src.house || '';
      const apt = nestedAddr.apartment ? `, kv. ${nestedAddr.apartment}` : '';
      const landmarkRaw = nestedAddr.landmark || src.landmark || '';
      const landmark = landmarkRaw ? ` (Mo‘ljal: ${landmarkRaw})` : '';

      const rawAddressText =
        (typeof src.destination_address === 'string' && src.destination_address.trim()) ||
        (typeof src.destinationAddress === 'string' && src.destinationAddress.trim()) ||
        (typeof nestedAddr.fullAddress === 'string' && nestedAddr.fullAddress.trim()) ||
        (typeof nestedAddr.full_address === 'string' && nestedAddr.full_address.trim()) ||
        (typeof src.customerAddress === 'string' && src.customerAddress.trim()) ||
        (typeof src.delivery_address === 'string' && src.delivery_address.trim()) ||
        [city, [street, house].filter(Boolean).join(' ')].filter(Boolean).join(', ');

      const cleanedAddressText = `${rawAddressText || ''}${apt}${landmark}`
        .replace(/,\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      const numLat = typeof rawLat === 'number' ? rawLat : rawLat !== undefined && rawLat !== null ? parseFloat(String(rawLat)) : undefined;
      const numLon = typeof rawLon === 'number' ? rawLon : rawLon !== undefined && rawLon !== null ? parseFloat(String(rawLon)) : undefined;

      // Guard against legacy orders in Chirchiq that accidentally stored Tashkent center placeholder coords (Bunyodkor Ave)
      const isCorruptedTashkentForChirchiq =
        (cleanedAddressText.toLowerCase().includes('chirchiq') || cleanedAddressText.toLowerCase().includes('чирчик')) &&
        this.isTashkentCenterPlaceholder(numLat, numLon);

      const hasValidDest = !isCorruptedTashkentForChirchiq && this.isValidCoordinate(numLat, numLon);

      return {
        latitude: hasValidDest ? numLat : undefined,
        longitude: hasValidDest ? numLon : undefined,
        title: nestedAddr.title || `${street} ${house}`.trim() || cleanedAddressText || 'Yetkazib berish manzili',
        addressText: cleanedAddressText || 'Chirchiq shahri',
        landmark: landmarkRaw || undefined,
        city: city || (cleanedAddressText.toLowerCase().includes('toshkent') ? 'Toshkent shahri' : 'Chirchiq shahri'),
      };
    }

    // DeliveryAddress or NavigationLocation
    const lat = typeof src.latitude === 'number' ? src.latitude : src.latitude !== undefined ? parseFloat(String(src.latitude)) : undefined;
    const lon = typeof src.longitude === 'number' ? src.longitude : src.longitude !== undefined ? parseFloat(String(src.longitude)) : undefined;
    const city = src.city || '';
    const street = src.street || '';
    const house = src.house || '';
    const apt = src.apartment ? `, kv. ${src.apartment}` : '';
    const landmark = src.landmark ? ` (Mo‘ljal: ${src.landmark})` : '';

    const rawText =
      src.addressText ||
      src.fullAddress ||
      src.full_address ||
      [city, [street, house].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const addressText = `${rawText || ''}${apt}${landmark}`.replace(/,\s*$/g, '').trim();
    const title = src.title || `${street} ${house}`.trim() || addressText || 'Yetkazib berish manzili';

    const isCorruptedTashkentForChirchiq =
      (addressText.toLowerCase().includes('chirchiq') || addressText.toLowerCase().includes('чирчик')) &&
      this.isTashkentCenterPlaceholder(lat, lon);
    const hasValidDest = !isCorruptedTashkentForChirchiq && this.isValidCoordinate(lat, lon);

    return {
      latitude: hasValidDest ? lat : undefined,
      longitude: hasValidDest ? lon : undefined,
      title,
      addressText,
      landmark: src.landmark,
      city: city || 'Chirchiq shahri',
    };
  },

  /**
   * Build precision navigation URL for specified provider and action.
   * For action === 'navigate', ALWAYS uses the permanent Fixed SAHAR.UZ Store Origin as startLocation
   * (NEVER "Current location" / admin GPS / courier GPS / Tashkent center!).
   */
  buildNavigationUrl(
    provider: NavigationProvider,
    location: NavigationLocation,
    action: NavigationAction = 'navigate',
    startLocation?: { latitude: number; longitude: number }
  ): string {
    const lat = location.latitude;
    const lon = location.longitude;
    const hasValidCoords = this.isValidCoordinate(lat, lon);
    const destText = (location.addressText || `${location.city || 'Chirchiq'}, ${location.title || ''}`).trim();
    const queryFallback = encodeURIComponent(destText || 'Chirchiq, Uzbekistan');

    // Enforce Fixed SAHAR.UZ Store Origin as start point for all navigation routes
    const fixedOrigin = this.getFixedStoreOrigin();
    const startLat =
      startLocation && this.isValidCoordinate(startLocation.latitude, startLocation.longitude)
        ? startLocation.latitude
        : fixedOrigin.latitude;
    const startLon =
      startLocation && this.isValidCoordinate(startLocation.latitude, startLocation.longitude)
        ? startLocation.longitude
        : fixedOrigin.longitude;

    switch (provider) {
      case 'yandex_navi': {
        if (action === 'navigate') {
          if (hasValidCoords) {
            return `https://yandex.com/maps/?rtext=${startLat},${startLon}~${lat},${lon}&rtt=auto`;
          }
          return `https://yandex.com/maps/?mode=routes&rtext=${startLat},${startLon}~${queryFallback}&rtt=auto`;
        }
        return hasValidCoords
          ? `https://yandex.com/maps/?pt=${lon},${lat}&z=17&l=map`
          : `https://yandex.com/maps/?text=${queryFallback}`;
      }

      case 'yandex_maps': {
        if (action === 'navigate') {
          if (hasValidCoords) {
            return `https://yandex.com/maps/?rtext=${startLat},${startLon}~${lat},${lon}&rtt=auto`;
          }
          return `https://yandex.com/maps/?mode=routes&rtext=${startLat},${startLon}~${queryFallback}&rtt=auto`;
        }
        return hasValidCoords
          ? `https://yandex.com/maps/?pt=${lon},${lat}&z=17&l=map`
          : `https://yandex.com/maps/?text=${queryFallback}`;
      }

      case 'google_maps': {
        if (action === 'navigate') {
          return hasValidCoords
            ? `https://www.google.com/maps/dir/?api=1&origin=${startLat},${startLon}&destination=${lat},${lon}&travelmode=driving`
            : `https://www.google.com/maps/dir/?api=1&origin=${startLat},${startLon}&destination=${queryFallback}&travelmode=driving`;
        }
        return hasValidCoords
          ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`
          : `https://www.google.com/maps/search/?api=1&query=${queryFallback}`;
      }

      case 'twogis': {
        if (action === 'navigate' && hasValidCoords) {
          return `https://2gis.uz/tashkent/directions/points/${startLon},${startLat}%7C${lon},${lat}`;
        }
        return hasValidCoords
          ? `https://2gis.uz/tashkent/geo/${lon},${lat}`
          : `https://2gis.uz/tashkent/search/${queryFallback}`;
      }

      case 'waze': {
        if (hasValidCoords) {
          return `https://waze.com/ul?ll=${lat},${lon}&navigate=${action === 'navigate' ? 'yes' : 'no'}`;
        }
        return `https://waze.com/ul?q=${queryFallback}`;
      }

      case 'apple_maps': {
        const titleQuery = encodeURIComponent(location.title || 'Manzil');
        if (action === 'navigate') {
          return hasValidCoords
            ? `https://maps.apple.com/?saddr=${startLat},${startLon}&daddr=${lat},${lon}&dirflg=d`
            : `https://maps.apple.com/?saddr=${startLat},${startLon}&daddr=${queryFallback}&dirflg=d`;
        }
        return hasValidCoords
          ? `https://maps.apple.com/?q=${titleQuery}&ll=${lat},${lon}&z=16`
          : `https://maps.apple.com/?q=${queryFallback}`;
      }

      default:
        return hasValidCoords
          ? `https://yandex.com/maps/?pt=${lon},${lat}&z=17&l=map`
          : `https://yandex.com/maps/?text=${queryFallback}`;
    }
  },

  /**
   * Open the navigation app or browser tab safely using the Fixed SAHAR.UZ Store Origin
   */
  openNavigation(
    provider: NavigationProvider,
    location: NavigationLocation,
    action: NavigationAction = 'navigate'
  ): void {
    const fixedOrigin = this.getFixedStoreOrigin();
    const url = this.buildNavigationUrl(provider, location, action, {
      latitude: fixedOrigin.latitude,
      longitude: fixedOrigin.longitude,
    });

    // Track analytics event asynchronously
    this.trackNavigationEvent({
      provider,
      action,
      latitude: location.latitude,
      longitude: location.longitude,
      title: location.title,
    });

    // Check Telegram WebApp environment
    if (typeof window !== 'undefined' && window.Telegram?.WebApp?.openLink) {
      try {
        window.Telegram.WebApp.openLink(url);
        return;
      } catch (err) {
        console.warn('Telegram openLink fallback:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },

  /**
   * Get user's preferred navigation provider from localStorage or config default
   */
  getPreferredProvider(): NavigationProvider {
    try {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem(PREFERRED_PROVIDER_KEY) as NavigationProvider;
        if (saved && NAVIGATION_PROVIDERS.some((p) => p.id === saved)) {
          return saved;
        }
      }
    } catch {
      // safe fallback
    }

    const config = db.getDeliveryConfig();
    return config.defaultNavigationProvider || 'yandex_maps';
  },

  /**
   * Save user's preferred navigation provider to localStorage
   */
  setPreferredProvider(provider: NavigationProvider): void {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(PREFERRED_PROVIDER_KEY, provider);
      }
    } catch {
      // safe ignore
    }
  },

  /**
   * Track navigation usage for dispatch analytics
   */
  async trackNavigationEvent(payload: {
    provider: NavigationProvider;
    action: NavigationAction;
    latitude?: number;
    longitude?: number;
    title?: string;
  }): Promise<void> {
    try {
      await fetch('/api/analytics/navigation-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          timestamp: new Date().toISOString(),
        }),
      }).catch(() => {
        // Safe silence for analytics tracking
      });
    } catch {
      // safe ignore
    }
  },

  /**
   * Generate static map tile / visual preview URL
   * Uses OpenStreetMap / CartoDB raster tile with center marker overlay without API key
   */
  getStaticMapTileUrl(latitude: number, longitude: number, zoom: number = 15): string {
    const origin = this.getFixedStoreOrigin();
    const lat = this.isValidCoordinate(latitude, longitude) ? latitude : origin.latitude;
    const lon = this.isValidCoordinate(latitude, longitude) ? longitude : origin.longitude;

    // Fast, high-contrast OpenStreetMap static image wrapper
    return `https://static-maps.yandex.ru/1.x/?ll=${lon},${lat}&z=${zoom}&l=map&size=450,220&pt=${lon},${lat},pm2rdm`;
  },
};
