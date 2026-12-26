/**
 * SAHAR.UZ Geo & Road Routing Engine
 * Provides reverse geocoding for Uzbekistan addresses & real road driving route calculation
 */

export interface GeoHub {
  id: string;
  name: string;
  country?: string;
  region?: string;
  city: string;
  district: string;
  neighborhood?: string;
  street?: string;
  landmark?: string;
  address: string;
  latitude: number;
  longitude: number;
  isPrimary?: boolean;
  isPinVerified?: boolean;
}

export const CANONICAL_CHIRCHIQ_HUB: GeoHub = {
  id: 'sahar_store_chirchiq',
  name: 'SAHAR.UZ Do‘koni',
  country: 'Uzbekistan',
  region: 'Tashkent Region',
  city: 'Chirchiq',
  district: 'Amir Temur mahallasi',
  neighborhood: 'Amir Temur',
  street: 'Sahovat ko‘chasi',
  landmark: 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi',
  address:
    'Chirchiq shahri, Amir Temur mahallasi, Sahovat ko‘chasi (Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi)',
  latitude: 41.47127,
  longitude: 69.57564,
  isPrimary: true,
  isPinVerified: false,
};

// Backwards-compatible alias pointing strictly to the single fixed SAHAR.UZ Store Origin
export const CENTRAL_HUB: GeoHub = CANONICAL_CHIRCHIQ_HUB;

// Single permanent fixed store origin — multi-hub Tashkent switching is strictly disabled
export const SAHAR_HUBS: GeoHub[] = [CANONICAL_CHIRCHIQ_HUB];

export interface ReverseGeocodeResult {
  success: boolean;
  fullAddress: string;
  components: {
    country: string;
    region?: string;
    city: string;
    district?: string;
    mahalla?: string;
    street?: string;
    house?: string;
    landmark?: string;
  };
  latitude: number;
  longitude: number;
  source: 'nominatim' | 'photon' | 'fallback';
  warning?: string;
}

export interface RouteCalculationResult {
  success: boolean;
  error?: string;
  distanceKm: number;
  roadDistanceKm: number;
  distanceMeters: number;
  durationSeconds?: number;
  durationMinutes: number;
  durationText: string;
  hub: GeoHub;
  origin?: GeoHub;
  originBranch?: GeoHub;
  destination?: {
    latitude: number;
    longitude: number;
  };
  routeType: 'osrm_driving' | 'calibrated_road_network' | 'pickup' | 'store_location';
  coordinates?: [number, number][]; // [lon, lat][]
  route?: {
    distanceKm: number;
    roadDistanceKm?: number;
    distanceMeters: number;
    durationSeconds: number;
    durationMinutes: number;
    durationText: string;
    coordinates?: [number, number][];
  };
  warning?: string;
}

/**
 * Calculates straight line distance between two coordinates in km
 */
function straightDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Validates GPS coordinates according to strict safety rules:
 * - Must be valid numbers
 * - Must not be 0,0
 * - Must be within valid geographical range (-90..90, -180..180)
 */
export function validateCoordinates(
  lat: any,
  lon: any
): { valid: boolean; error?: string; latitude?: number; longitude?: number } {
  if (
    lat === undefined ||
    lat === null ||
    lon === undefined ||
    lon === null ||
    lat === '' ||
    lon === ''
  ) {
    return {
      valid: false,
      error: 'Manzilingizni aniqlab bo‘lmadi. Iltimos, location yuboring.',
    };
  }

  const numLat = typeof lat === 'number' ? lat : parseFloat(String(lat));
  const numLon = typeof lon === 'number' ? lon : parseFloat(String(lon));

  if (isNaN(numLat) || isNaN(numLon)) {
    return {
      valid: false,
      error: 'Manzilingizni aniqlab bo‘lmadi. Iltimos, location yuboring.',
    };
  }

  // Reject invalid 0,0 coordinates
  if (Math.abs(numLat) < 0.0001 && Math.abs(numLon) < 0.0001) {
    return {
      valid: false,
      error: 'Noto‘g‘ri GPS koordinatalari (0,0). Iltimos, aniq geolokatsiyani yuboring.',
    };
  }

  // Geographic boundary validation
  if (numLat < -90 || numLat > 90 || numLon < -180 || numLon > 180) {
    return {
      valid: false,
      error: 'GPS koordinatalari ruxsat etilgan chegaradan tashqarida (-90..90, -180..180).',
    };
  }

  return {
    valid: true,
    latitude: numLat,
    longitude: numLon,
  };
}

/**
 * Calculates ETA duration and text based on real distance tiers.
 * 0–1 km → 15–25 min
 * 1–3 km → 25–40 min
 * 3–5 km → 40–60 min
 * 5+ km → configured limit/tarif
 * Small distances (< 0.05 km) → Do‘kon yonida (10–15 daqiqa)
 * Never defaults to 60 minutes!
 */
/**
 * Traffic-aware ETA estimator combining real OSRM driving duration (when available)
 * with Uzbekistan urban/regional traffic conditions.
 */
export function calculateEtaByDistance(
  distanceKm: number,
  isPickup: boolean = false,
  osrmDurationSeconds?: number
): { durationMinutes: number; durationText: string; tierName: string } {
  if (isPickup) {
    return {
      durationMinutes: 15,
      durationText: '0 daqiqa (Do‘kondan olib ketish)',
      tierName: 'Pickup (0 km)',
    };
  }

  // Proximity to store: < 100 meters (< 0.10 km)
  if (distanceKm < 0.10) {
    return {
      durationMinutes: 10,
      durationText: distanceKm < 0.05 ? '5–10 daqiqa (Do‘kon yonida)' : '10–15 daqiqa (Do‘kon yonida)',
      tierName: 'Do‘kon yonida (< 0.10 km)',
    };
  }

  // Prefer real OSRM road driving duration adjusted with realistic traffic multiplier (+22%)
  if (typeof osrmDurationSeconds === 'number' && osrmDurationSeconds > 0) {
    const rawDrivingMins = osrmDurationSeconds / 60;
    const trafficFactor = distanceKm > 15 ? 1.25 : 1.2;
    const drivingWithTraffic = Math.max(5, Math.round(rawDrivingMins * trafficFactor));
    const lower = Math.max(5, drivingWithTraffic - 3);
    const upper = drivingWithTraffic + 6;
    return {
      durationMinutes: drivingWithTraffic,
      durationText: `~${lower}–${upper} daqiqa`,
      tierName: 'OSRM driving + traffic',
    };
  }

  // Calibrated traffic-aware speed model when OSRM is unavailable
  const avgSpeedKmH = distanceKm <= 3 ? 24 : distanceKm <= 10 ? 32 : 42;
  const rawMinutes = (distanceKm / avgSpeedKmH) * 60;
  const drivingWithTraffic = Math.max(7, Math.round(rawMinutes * 1.2));
  const lower = Math.max(5, drivingWithTraffic - 3);
  const upper = drivingWithTraffic + 6;
  return {
    durationMinutes: drivingWithTraffic,
    durationText: `~${lower}–${upper} daqiqa`,
    tierName: 'Calibrated traffic model',
  };
}

function isTashkentCenterPlaceholder(lat?: number, lon?: number): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return false;
  return (
    (Math.abs(lat - 41.31108) < 0.005 && Math.abs(lon - 69.24056) < 0.005) ||
    (Math.abs(lat - 41.2995) < 0.005 && Math.abs(lon - 69.2401) < 0.005)
  );
}

/**
 * ALWAYS returns the single permanent fixed SAHAR.UZ Store Origin (Chirchiq).
 * Strictly forbids Tashkent center fallbacks, nearest-hub switching, admin GPS, or courier GPS.
 */
export function getFixedStoreOriginHub(
  persistedOrigin?: {
    latitude: number;
    longitude: number;
    address?: string;
    fullAddress?: string;
    id?: string;
    name?: string;
    country?: string;
    region?: string;
    city?: string;
    neighborhood?: string;
    district?: string;
    street?: string;
    landmark?: string;
    isPinVerified?: boolean;
  }
): GeoHub {
  if (
    persistedOrigin &&
    typeof persistedOrigin.latitude === 'number' &&
    typeof persistedOrigin.longitude === 'number' &&
    !isNaN(persistedOrigin.latitude) &&
    !isNaN(persistedOrigin.longitude) &&
    persistedOrigin.latitude !== 0 &&
    persistedOrigin.longitude !== 0 &&
    !isTashkentCenterPlaceholder(persistedOrigin.latitude, persistedOrigin.longitude)
  ) {
    return {
      id: persistedOrigin.id || CANONICAL_CHIRCHIQ_HUB.id,
      name: persistedOrigin.name || CANONICAL_CHIRCHIQ_HUB.name,
      country: persistedOrigin.country || CANONICAL_CHIRCHIQ_HUB.country,
      region: persistedOrigin.region || CANONICAL_CHIRCHIQ_HUB.region,
      city: persistedOrigin.city || CANONICAL_CHIRCHIQ_HUB.city,
      district: persistedOrigin.district || persistedOrigin.neighborhood || CANONICAL_CHIRCHIQ_HUB.district,
      neighborhood: persistedOrigin.neighborhood || CANONICAL_CHIRCHIQ_HUB.neighborhood,
      street: persistedOrigin.street || CANONICAL_CHIRCHIQ_HUB.street,
      landmark: persistedOrigin.landmark || CANONICAL_CHIRCHIQ_HUB.landmark,
      address: persistedOrigin.fullAddress || persistedOrigin.address || CANONICAL_CHIRCHIQ_HUB.address,
      latitude: Number(persistedOrigin.latitude.toFixed(6)),
      longitude: Number(persistedOrigin.longitude.toFixed(6)),
      isPrimary: true,
      isPinVerified: Boolean(persistedOrigin.isPinVerified),
    };
  }

  return CANONICAL_CHIRCHIQ_HUB;
}

/**
 * Backwards-compatible wrapper — ALWAYS resolves to the single fixed SAHAR.UZ Store Origin.
 * Multi-hub switching by customer GPS is intentionally removed.
 */
export function findNearestHub(
  _userLat?: number,
  _userLon?: number,
  customHubCoords?: {
    latitude: number;
    longitude: number;
    address?: string;
    fullAddress?: string;
    id?: string;
    name?: string;
    country?: string;
    region?: string;
    city?: string;
    neighborhood?: string;
    district?: string;
    street?: string;
    landmark?: string;
    isPinVerified?: boolean;
  }
): GeoHub {
  return getFixedStoreOriginHub(customHubCoords);
}

/**
 * Normalizes Cyrillic or common address terms into clean Uzbek Latin
 */
function normalizeUzbekText(text: string): string {
  if (!text) return '';
  let str = text.trim();

  // Known city names
  str = str.replace(/Чирчик/gi, 'Chirchiq');
  str = str.replace(/Ташкент/gi, 'Toshkent');
  str = str.replace(/Chirchik/gi, 'Chirchiq');
  str = str.replace(/Tashkent/gi, 'Toshkent');

  // District / Borough names
  str = str.replace(/Юнусабад/gi, 'Yunusobod');
  str = str.replace(/Чиланзар/gi, 'Chilonzor');
  str = str.replace(/Мирзо-Улугбек/gi, 'Mirzo Ulug‘bek');
  str = str.replace(/Мирзо Улугбек/gi, 'Mirzo Ulug‘bek');
  str = str.replace(/Сергели/gi, 'Sergeli');
  str = str.replace(/Шайхантахур/gi, 'Shayxontohur');
  str = str.replace(/Алмазар/gi, 'Olmazor');
  str = str.replace(/Учтепа/gi, 'Uchtepa');
  str = str.replace(/Яккасарай/gi, 'Yakkasaroy');
  str = str.replace(/Яшнабад/gi, 'Yashnobod');
  str = str.replace(/Мирабад/gi, 'Mirobod');
  str = str.replace(/Бектемир/gi, 'Bektemir');
  str = str.replace(/Кибрай/gi, 'Qibray');

  // Common keywords
  str = str.replace(/махалля|махалла|mahalla/gi, 'mahallasi');
  str = str.replace(/улица|ул\./gi, 'ko‘chasi');
  str = str.replace(/проспект|шох кўчаси|шох кучаси/gi, 'shoh ko‘chasi');
  str = str.replace(/район|тумани|туман/gi, 'tumani');
  str = str.replace(/город|шахар|шахри/gi, 'shahri');
  str = str.replace(/область|вилояти/gi, 'viloyati');
  str = str.replace(/дом|uy/gi, '-uy');

  // Clean double spaces and punctuation
  return str.replace(/\s+/g, ' ').trim();
}

/**
 * Clean & format address according to standard Uzbekistan naming conventions
 */
function formatUzbekAddress(
  city: string,
  district: string,
  mahalla: string,
  street: string,
  house: string
): string {
  const parts: string[] = [];

  const normCity = normalizeUzbekText(city);
  const normDistrict = normalizeUzbekText(district);
  const normMahalla = normalizeUzbekText(mahalla);
  const normStreet = normalizeUzbekText(street);
  const normHouse = house ? house.trim().replace(/[^\d/a-zA-Z-]/g, '') : '';

  if (normCity) {
    let cleanCity = normCity;
    if (!cleanCity.toLowerCase().includes('shahar') && !cleanCity.toLowerCase().includes('tuman')) {
      if (cleanCity.toLowerCase().includes('toshkent')) {
        cleanCity = 'Toshkent shahri';
      } else if (cleanCity.toLowerCase().includes('chirchiq')) {
        cleanCity = 'Chirchiq shahri';
      } else {
        cleanCity = `${cleanCity} shahri`;
      }
    }
    parts.push(cleanCity);
  }

  if (normDistrict) {
    let cleanDistrict = normDistrict;
    if (!cleanDistrict.toLowerCase().includes('tumani') && !cleanDistrict.toLowerCase().includes('shahri')) {
      cleanDistrict = `${cleanDistrict} tumani`;
    }
    if (!parts.some((p) => p.toLowerCase().includes(cleanDistrict.toLowerCase()))) {
      parts.push(cleanDistrict);
    }
  }

  if (normMahalla) {
    let cleanMahalla = normMahalla;
    if (!cleanMahalla.toLowerCase().includes('mahallasi')) {
      cleanMahalla = `${cleanMahalla} mahallasi`;
    }
    // Remove duplicate "mahallasi mahallasi" if any
    cleanMahalla = cleanMahalla.replace(/mahallasi\s+mahallasi/gi, 'mahallasi');
    if (!parts.some((p) => p.toLowerCase().includes(cleanMahalla.toLowerCase()))) {
      parts.push(cleanMahalla);
    }
  }

  if (normStreet) {
    let cleanStreet = normStreet;
    if (
      !cleanStreet.toLowerCase().includes('ko‘cha') &&
      !cleanStreet.toLowerCase().includes('ko\'cha') &&
      !cleanStreet.toLowerCase().includes('ko`cha') &&
      !cleanStreet.toLowerCase().includes('shoh ko')
    ) {
      cleanStreet = `${cleanStreet} ko‘chasi`;
    }
    if (!parts.some((p) => p.toLowerCase().includes(cleanStreet.toLowerCase()))) {
      parts.push(cleanStreet);
    }
  }

  if (normHouse) {
    parts.push(`${normHouse}-uy`);
  }

  return parts.join(', ');
}

/**
 * Reverse geocodes coordinates (lat, lon) into a structured, human-readable Uzbek address
 */
export async function reverseGeocodeCoordinates(
  lat: number,
  lon: number
): Promise<ReverseGeocodeResult> {
  // Validate coordinates
  if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return {
      success: false,
      fullAddress: 'Noto‘g‘ri koordinatalar',
      components: { country: 'O‘zbekiston', city: 'Toshkent shahri' },
      latitude: lat,
      longitude: lon,
      source: 'fallback',
      warning: 'Koordinatalar formati yaroqsiz',
    };
  }

  let houseFound = '';

  // 1. First attempt: OpenStreetMap Nominatim with Uzbek language preference
  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1&accept-language=uz,uz-Latn,en`;
    const response = await fetch(nominatimUrl, {
      headers: {
        'User-Agent': 'SaharUz-DeliveryApp/1.0 (contact: info@sahar.uz)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (response.ok) {
      const data = (await response.json()) as any;
      if (data && data.address) {
        const addr = data.address;

        const country = 'O‘zbekiston';
        const region = addr.state || addr.province || addr.region || '';
        const city =
          addr.city ||
          addr.town ||
          addr.municipality ||
          (region.toLowerCase().includes('chirchiq') ? 'Chirchiq' : '') ||
          (region.toLowerCase().includes('toshkent') ? 'Toshkent' : region) ||
          'Toshkent';

        const district =
          addr.city_district ||
          addr.suburb ||
          addr.district ||
          addr.county ||
          '';

        const mahalla =
          addr.neighbourhood ||
          addr.quarter ||
          addr.residential ||
          addr.village ||
          '';

        const street =
          addr.road ||
          addr.street ||
          addr.pedestrian ||
          addr.footway ||
          addr.highway ||
          '';

        const house = addr.house_number || addr.building || '';
        if (house) houseFound = house;

        const fullFormatted = formatUzbekAddress(city, district, mahalla, street, houseFound);

        if (fullFormatted.length > 5) {
          return {
            success: true,
            fullAddress: fullFormatted,
            components: {
              country,
              region: region || undefined,
              city: normalizeUzbekText(city),
              district: district ? normalizeUzbekText(district) : undefined,
              mahalla: mahalla ? normalizeUzbekText(mahalla) : undefined,
              street: street ? normalizeUzbekText(street) : undefined,
              house: houseFound || undefined,
              landmark: addr.amenity || addr.shop || addr.building || undefined,
            },
            latitude: lat,
            longitude: lon,
            source: 'nominatim',
          };
        }
      }
    }
  } catch (err) {
    console.warn('[ReverseGeocode] Nominatim request failed or timed out:', err);
  }

  // 2. Second attempt: Photon Geocoding Service (Komoot)
  try {
    const photonUrl = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`;
    const response = await fetch(photonUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });

    if (response.ok) {
      const pData = (await response.json()) as any;
      const feat = pData?.features?.[0]?.properties;
      if (feat) {
        const country = 'O‘zbekiston';
        const region = feat.state || '';
        const city = feat.city || feat.town || 'Toshkent shahri';
        const district = feat.district || '';
        const mahalla = feat.locality || '';
        const street = feat.street || feat.name || '';
        const house = feat.housenumber || '';

        const fullFormatted = formatUzbekAddress(city, district, mahalla, street, house);

        if (fullFormatted.length > 5) {
          return {
            success: true,
            fullAddress: fullFormatted,
            components: {
              country,
              region,
              city: normalizeUzbekText(city),
              district: district ? normalizeUzbekText(district) : undefined,
              mahalla: mahalla ? normalizeUzbekText(mahalla) : undefined,
              street: street ? normalizeUzbekText(street) : undefined,
              house: house || undefined,
            },
            latitude: lat,
            longitude: lon,
            source: 'photon',
          };
        }
      }
    }
  } catch (err) {
    console.warn('[ReverseGeocode] Photon fallback failed or timed out:', err);
  }

  // 3. Fallback: Area detection based on coordinates
  let estimatedCity = 'Toshkent shahri';
  let estimatedDistrict = '';

  if (lat >= 41.42 && lat <= 41.53 && lon >= 69.50 && lon <= 69.65) {
    estimatedCity = 'Chirchiq shahri';
    estimatedDistrict = 'Toshkent viloyati';
  } else if (lat >= 41.15 && lat <= 41.42 && lon >= 69.10 && lon <= 69.45) {
    estimatedCity = 'Toshkent shahri';
  }

  const fallbackAddress = `${estimatedCity}${estimatedDistrict ? `, ${estimatedDistrict}` : ''} (GPS: ${lat.toFixed(5)}, ${lon.toFixed(5)})`;

  return {
    success: true,
    fullAddress: fallbackAddress,
    components: {
      country: 'O‘zbekiston',
      city: estimatedCity,
      district: estimatedDistrict || undefined,
    },
    latitude: lat,
    longitude: lon,
    source: 'fallback',
    warning: 'To‘liq ko‘cha nomi aniqlanmadi, iltimos manzilni tekshirib to‘ldiring',
  };
}

/**
 * Calculates real automobile road distance and traffic-adjusted duration
 * strictly from the single permanent Fixed SAHAR.UZ Store Origin to Customer GPS.
 */
export async function calculateRoadRoute(
  userLat: number,
  userLon: number,
  fixedStoreOrigin?: {
    latitude: number;
    longitude: number;
    address?: string;
    fullAddress?: string;
    id?: string;
    name?: string;
    country?: string;
    region?: string;
    city?: string;
    neighborhood?: string;
    district?: string;
    street?: string;
    landmark?: string;
    isPinVerified?: boolean;
  },
  options?: { isPickup?: boolean; branchId?: string }
): Promise<RouteCalculationResult> {
  // Always resolve the single fixed SAHAR.UZ Store Origin
  const hub = getFixedStoreOriginHub(fixedStoreOrigin);

  // GPS Coordinate Validation for Destination
  const valid = validateCoordinates(userLat, userLon);
  if (!valid.valid) {
    return {
      success: false,
      error: valid.error || 'Manzilingizni aniqlab bo‘lmadi. Iltimos, location yuboring.',
      distanceKm: 0,
      roadDistanceKm: 0,
      distanceMeters: 0,
      durationMinutes: 0,
      durationText: 'Yetkazish manzili noaniq',
      hub,
      origin: hub,
      originBranch: hub,
      routeType: 'calibrated_road_network',
    };
  }

  const validLat = valid.latitude!;
  const validLon = valid.longitude!;

  if (!hub || !hub.latitude || !hub.longitude || isNaN(hub.latitude) || isNaN(hub.longitude) || hub.latitude === 0 || hub.longitude === 0) {
    return {
      success: false,
      error: 'SAHAR.UZ do‘konining GPS manzili sozlanmagan.',
      distanceKm: 0,
      roadDistanceKm: 0,
      distanceMeters: 0,
      durationMinutes: 0,
      durationText: 'Do‘kon manzili noaniq',
      hub: CANONICAL_CHIRCHIQ_HUB,
      origin: CANONICAL_CHIRCHIQ_HUB,
      originBranch: CANONICAL_CHIRCHIQ_HUB,
      routeType: 'calibrated_road_network',
    };
  }

  // Straight line distance in km
  const straightDist = straightDistanceKm(hub.latitude, hub.longitude, validLat, validLon);
  const formattedStraightKm = straightDist < 1 ? Number(straightDist.toFixed(2)) : Number(straightDist.toFixed(1));

  // If customer is right at or near store (< 100 meters / 0.10 km) or pickup
  if (options?.isPickup || straightDist < 0.10) {
    const isStoreZero = straightDist < 0.01;
    const proximityDistance = isStoreZero ? 0 : Number(straightDist.toFixed(2));
    const eta = calculateEtaByDistance(proximityDistance, options?.isPickup);

    const result: RouteCalculationResult = {
      success: true,
      distanceKm: proximityDistance,
      roadDistanceKm: proximityDistance,
      distanceMeters: Math.round(proximityDistance * 1000),
      durationSeconds: eta.durationMinutes * 60,
      durationMinutes: eta.durationMinutes,
      durationText: eta.durationText,
      hub,
      origin: hub,
      originBranch: hub,
      destination: { latitude: validLat, longitude: validLon },
      routeType: options?.isPickup ? 'pickup' : 'store_location',
      coordinates: [
        [hub.longitude, hub.latitude],
        [validLon, validLat],
      ],
      route: {
        distanceKm: proximityDistance,
        roadDistanceKm: proximityDistance,
        distanceMeters: Math.round(proximityDistance * 1000),
        durationSeconds: eta.durationMinutes * 60,
        durationMinutes: eta.durationMinutes,
        durationText: eta.durationText,
        coordinates: [
          [hub.longitude, hub.latitude],
          [validLon, validLat],
        ],
      },
    };

    console.log(
      `[DELIVERY_CALCULATION] origin=${hub.id} (${hub.latitude},${hub.longitude}) dest=(${validLat},${validLon}) distance_km=${result.distanceKm} eta=${result.durationMinutes}min (${result.durationText}) source=${result.routeType}`
    );

    return result;
  }

  // 2. Request real automobile road routing from OSRM driving engine
  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${hub.longitude},${hub.latitude};${validLon},${validLat}?overview=full&geometries=geojson`;

  try {
    const res = await fetch(osrmUrl, {
      headers: {
        'User-Agent': 'SaharUz-DeliveryApp/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (res.ok) {
      const data = (await res.json()) as any;
      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const distanceMeters = Math.round(route.distance);
        const rawKm = distanceMeters / 1000;
        const distanceKm = rawKm < 1 ? Number(rawKm.toFixed(2)) : Number(rawKm.toFixed(1));

        // Real OSRM driving duration adjusted with traffic factor
        const eta = calculateEtaByDistance(distanceKm, false, route.duration);
        const rawCoords = route.geometry?.coordinates || [];
        const coordinates: [number, number][] = Array.isArray(rawCoords) ? rawCoords : [];

        const result: RouteCalculationResult = {
          success: true,
          distanceKm,
          roadDistanceKm: distanceKm,
          distanceMeters,
          durationSeconds: eta.durationMinutes * 60,
          durationMinutes: eta.durationMinutes,
          durationText: eta.durationText,
          hub,
          origin: hub,
          originBranch: hub,
          destination: { latitude: validLat, longitude: validLon },
          routeType: 'osrm_driving',
          coordinates,
          route: {
            distanceKm,
            roadDistanceKm: distanceKm,
            distanceMeters,
            durationSeconds: eta.durationMinutes * 60,
            durationMinutes: eta.durationMinutes,
            durationText: eta.durationText,
            coordinates,
          },
        };

        console.log(
          `[DELIVERY_CALCULATION] origin=${hub.id} (${hub.latitude},${hub.longitude}) dest=(${validLat},${validLon}) distance_km=${result.distanceKm} eta=${result.durationMinutes}min (${result.durationText}) source=osrm_driving`
        );

        return result;
      }
    }
  } catch (err) {
    console.warn('[GEO ROUTE] OSRM driving calculation fallback to calibrated model:', (err as any)?.message || err);
  }

  // 3. Calibrated Road Network Model (Deterministic Fallback when OSRM is unreachable)
  const roadFactor = formattedStraightKm < 0.1 ? 1.0 : 1.24;
  const rawRoadDist = formattedStraightKm * roadFactor;
  const estimatedRoadKm = rawRoadDist < 1 ? Number(rawRoadDist.toFixed(2)) : Number(rawRoadDist.toFixed(1));
  const distanceMeters = Math.round(estimatedRoadKm * 1000);
  const eta = calculateEtaByDistance(estimatedRoadKm, false);

  const waypoints: [number, number][] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    const offset = Math.sin(ratio * Math.PI) * 0.002;
    const lon = hub.longitude + (validLon - hub.longitude) * ratio + offset;
    const lat = hub.latitude + (validLat - hub.latitude) * ratio;
    waypoints.push([lon, lat]);
  }

  const result: RouteCalculationResult = {
    success: true,
    distanceKm: estimatedRoadKm,
    roadDistanceKm: estimatedRoadKm,
    distanceMeters,
    durationSeconds: eta.durationMinutes * 60,
    durationMinutes: eta.durationMinutes,
    durationText: eta.durationText,
    hub,
    origin: hub,
    originBranch: hub,
    destination: { latitude: validLat, longitude: validLon },
    routeType: 'calibrated_road_network',
    coordinates: waypoints,
    route: {
      distanceKm: estimatedRoadKm,
      roadDistanceKm: estimatedRoadKm,
      distanceMeters,
      durationSeconds: eta.durationMinutes * 60,
      durationMinutes: eta.durationMinutes,
      durationText: eta.durationText,
      coordinates: waypoints,
    },
    warning: 'Yo‘l marshruti kalibratsiyalangan shahar tarmog‘i bo‘yicha hisoblandi',
  };

  console.log(
    `[DELIVERY_CALCULATION] origin=${hub.id} (${hub.latitude},${hub.longitude}) dest=(${validLat},${validLon}) distance_km=${result.distanceKm} eta=${result.durationMinutes}min (${result.durationText}) source=calibrated_road_network`
  );

  return result;
}

