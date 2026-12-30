import { db } from './database';
import { DeliveryConfig, DeliveryMethod } from '../types';
import { branchService } from './branchService';

export const deliveryService = {
  getConfig(): DeliveryConfig {
    return db.getDeliveryConfig();
  },

  updateConfig(updates: Partial<DeliveryConfig>): DeliveryConfig {
    return db.updateDeliveryConfig(updates);
  },

  calculateDeliveryFee(method: DeliveryMethod, subtotal: number): number {
    // Pickup has no delivery fee
    if (method === 'pickup') {
      return 0;
    }

    const config = db.getDeliveryConfig();

    // Free delivery check for standard orders reaching the threshold
    if (method === 'standard' && subtotal >= config.freeDeliveryThreshold) {
      return 0;
    }

    if (method === 'express_30min') {
      return config.expressDeliveryFee;
    }

    return config.standardDeliveryFee;
  },

  calculateDistanceDeliveryFee(
    method: DeliveryMethod,
    subtotal: number,
    distanceKm?: number
  ): { fee: number; isFree: boolean; zoneName?: string } {
    if (method === 'pickup') {
      return { fee: 0, isFree: true, zoneName: 'Filialdan olib ketish (Bepul)' };
    }

    if (typeof distanceKm === 'number' && distanceKm >= 0) {
      const calc = db.calculateDistanceDeliveryFee(distanceKm, subtotal);
      if (method === 'express_30min') {
        const config = db.getDeliveryConfig();
        const expressDiff = config.expressDeliveryFee > config.standardDeliveryFee
          ? config.expressDeliveryFee - config.standardDeliveryFee : 10000;
        return {
          fee: calc.isFree ? 0 : calc.fee + expressDiff,
          isFree: calc.isFree,
          zoneName: calc.zoneName ? `${calc.zoneName} + Express` : 'Express',
        };
      }
      return calc;
    }

    return {
      fee: this.calculateDeliveryFee(method, subtotal),
      isFree: method === 'standard' && subtotal >= db.getDeliveryConfig().freeDeliveryThreshold,
    };
  },

  async calculateRouteAndFee(
    latitude: number,
    longitude: number,
    subtotal: number,
    method: DeliveryMethod = 'standard',
    branchId?: string,
    isPickup: boolean = false
  ): Promise<{
    success: boolean;
    distanceKm: number;
    roadDistanceKm?: number;
    distanceMeters?: number;
    durationMinutes: number;
    durationText: string;
    deliveryFee: number;
    isFree: boolean;
    zoneName?: string;
    hubName?: string;
    hubAddress?: string;
    originBranch?: {
      id: string;
      name: string;
      address: string;
      latitude: number;
      longitude: number;
      city?: string;
      district?: string;
    };
    destination?: {
      latitude: number;
      longitude: number;
    };
  }> {
    const isPickupMethod = method === 'pickup' || isPickup;
    const fixedOrigin = db.getStoreOrigin();
    const originMeta = {
      id: fixedOrigin.id,
      name: fixedOrigin.name,
      address: fixedOrigin.fullAddress,
      latitude: fixedOrigin.latitude,
      longitude: fixedOrigin.longitude,
      city: fixedOrigin.city,
      district: fixedOrigin.neighborhood,
    };

    // Direct return for pickup
    if (isPickupMethod) {
      return {
        success: true,
        distanceKm: 0,
        roadDistanceKm: 0,
        distanceMeters: 0,
        durationMinutes: 15,
        durationText: '0 daqiqa (Filialdan olib ketish)',
        deliveryFee: 0,
        isFree: true,
        zoneName: 'Filialdan olib ketish (Bepul)',
        hubName: originMeta.name,
        hubAddress: originMeta.address,
        originBranch: originMeta,
        destination: { latitude, longitude },
      };
    }

    if (typeof window !== 'undefined') {
      try {
        const queryParams = new URLSearchParams({
          lat: String(latitude),
          lon: String(longitude),
          isPickup: isPickupMethod ? 'true' : 'false',
          subtotal: String(subtotal),
        });
        const res = await fetch(`/api/geo/route-calculate?${queryParams.toString()}`, { signal: AbortSignal.timeout(9000) });
        if (res.ok) {
          const data = await res.json();
          const distKm = data.route?.distanceKm ?? data.distanceKm;
          const roadDistKm = data.route?.roadDistanceKm ?? data.roadDistanceKm ?? distKm;
          const durMins = data.route?.durationMinutes ?? data.durationMinutes ?? 20;
          const durText = data.route?.durationText ?? data.durationText ?? `~${durMins} daqiqa`;
          const distMeters = data.route?.distanceMeters ?? data.distanceMeters ?? Math.round((distKm || 1.5) * 1000);

          if (data.success && distKm !== undefined) {
            const feeResult = this.calculateDistanceDeliveryFee(method, subtotal, distKm);
            return {
              success: true,
              distanceKm: distKm,
              roadDistanceKm: roadDistKm,
              distanceMeters: distMeters,
              durationMinutes: durMins,
              durationText: durText,
              deliveryFee: feeResult.fee,
              isFree: feeResult.isFree,
              zoneName: feeResult.zoneName,
              hubName: data.originBranch?.name || data.hub?.name || originMeta.name,
              hubAddress: data.originBranch?.address || data.hub?.address || originMeta.address,
              originBranch: data.originBranch || originMeta,
              destination: data.destination || { latitude, longitude },
            };
          }
        }
      } catch (e) {
        console.warn('[calculateRouteAndFee API fetch error, using branch-aware local fallback]', e);
      }
    }

    // Fixed Store Origin local fallback calculation
    const bLat = fixedOrigin.latitude;
    const bLon = fixedOrigin.longitude;

    const dLat = ((latitude - bLat) * Math.PI) / 180;
    const dLon = ((longitude - bLon) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((bLat * Math.PI) / 180) * Math.cos((latitude * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const straightKm = 6371 * c;

    // Small distance retention: 0.01, 0.03, 0.05, 0.10, 0.50
    const roadFactor = straightKm < 0.1 ? 1.0 : 1.24;
    const rawDist = straightKm * roadFactor;
    const distKm = straightKm < 0.01 ? 0 : rawDist < 1 ? Number(rawDist.toFixed(2)) : Number(rawDist.toFixed(1));

    let durMins = 20;
    let durText = '~15–25 daqiqa';
    if (distKm < 0.05) {
      durMins = 15;
      durText = distKm === 0 ? '0 daqiqa (Do‘konning o‘zida)' : '10–15 daqiqa (Do‘kon yonida)';
    } else if (distKm <= 1.0) {
      durMins = 20;
      durText = '~15–25 daqiqa';
    } else if (distKm <= 3.0) {
      durMins = 30;
      durText = '~25–40 daqiqa';
    } else if (distKm <= 5.0) {
      durMins = 45;
      durText = '~40–60 daqiqa';
    } else {
      const extraKm = distKm - 5.0;
      durMins = Math.min(80, 50 + Math.round(extraKm * 2.5));
      const lower = Math.floor(durMins / 10) * 10;
      durText = `~${lower}–${lower + 15} daqiqa`;
    }

    const feeResult = this.calculateDistanceDeliveryFee(method, subtotal, distKm);
    return {
      success: true,
      distanceKm: distKm,
      roadDistanceKm: distKm,
      distanceMeters: Math.round(distKm * 1000),
      durationMinutes: durMins,
      durationText: durText,
      deliveryFee: feeResult.fee,
      isFree: feeResult.isFree,
      zoneName: feeResult.zoneName,
      hubName: originMeta.name,
      hubAddress: originMeta.address,
      originBranch: originMeta,
      destination: { latitude, longitude },
    };
  },

  getFreeDeliveryRemaining(subtotal: number): number {
    const config = db.getDeliveryConfig();
    return Math.max(0, config.freeDeliveryThreshold - subtotal);
  },

  getAvailableMethods(subtotal: number): Array<{
    id: DeliveryMethod;
    nameUz: string;
    nameRu: string;
    descriptionUz: string;
    descriptionRu: string;
    fee: number;
    estimatedTime: string;
    isFree: boolean;
  }> {
    const config = db.getDeliveryConfig();
    const isStandardFree = subtotal >= config.freeDeliveryThreshold;
    const standardFee = isStandardFree ? 0 : config.standardDeliveryFee;

    return [
      {
        id: 'standard',
        nameUz: 'Standart yetkazish',
        nameRu: 'Стандартная доставка',
        descriptionUz: `${config.estimatedStandardMinutes} daqiqa ichida yetkaziladi`,
        descriptionRu: `Доставка в течение ${config.estimatedStandardMinutes} минут`,
        fee: standardFee,
        estimatedTime: `${config.estimatedStandardMinutes} min`,
        isFree: isStandardFree,
      },
      {
        id: 'express_30min',
        nameUz: 'Tezkor (Ekspress) yetkazish',
        nameRu: 'Экспресс доставка',
        descriptionUz: `Tezkor kuryer orqali ${config.estimatedExpressMinutes} daqiqada`,
        descriptionRu: `Срочная доставка за ${config.estimatedExpressMinutes} минут`,
        fee: config.expressDeliveryFee,
        estimatedTime: `${config.estimatedExpressMinutes} min`,
        isFree: false,
      },
      {
        id: 'pickup',
        nameUz: "Sahar.uz'dan olib ketish",
        nameRu: 'Самовывоз из Sahar.uz',
        descriptionUz: 'Tayyor bo‘lganda filialdan olib keting, Yetkazib berish: 0 so‘m',
        descriptionRu: 'Заберите заказ из филиала, когда он будет готов (0 сум)',
        fee: 0,
        estimatedTime: '~15–25 daqiqa (Tayyorlanishi)',
        isFree: true,
      },
    ];
  },
};
