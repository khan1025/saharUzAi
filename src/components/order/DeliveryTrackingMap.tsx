import React, { useState, useEffect, useRef } from 'react';
import {
  MapPin,
  Truck,
  Phone,
  Clock,
  Navigation,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Compass,
  AlertCircle,
  PackageCheck,
  Warehouse,
  ChevronRight,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Order, OrderStatus } from '../../types';
import { useApp } from '../../context/AppContext';
import { MapNavigationModal } from '../common/MapNavigationModal';
import { navigationService } from '../../services/navigationService';

interface LiveTrackingData {
  order_id: string;
  order_number?: string;
  status: string;
  is_in_transit: boolean;
  status_phase: string;
  status_message: string;
  courier?: {
    id: string;
    name: string;
    phone: string;
    latitude?: number;
    longitude?: number;
    speed?: number;
    heading?: number;
    accuracy?: number;
    updated_at?: string;
  };
  route?: {
    remaining_distance_meters: number;
    remaining_distance_km: number;
    eta_seconds: number;
    eta_minutes: number;
    duration_text: string;
    coordinates?: [number, number][]; // [lon, lat][]
  };
  hub?: {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    address: string;
  };
  destination?: {
    latitude?: number;
    longitude?: number;
    address?: string;
  };
}

interface DeliveryTrackingMapProps {
  order?: Order;
  customerAddress?: string;
  compact?: boolean;
  showStoreRoute?: boolean;
}

export const DeliveryTrackingMap: React.FC<DeliveryTrackingMapProps> = ({
  order,
  customerAddress = 'Chirchiq shahri',
  compact = false,
  showStoreRoute = false,
}) => {
  const { language, customer } = useApp();
  const [trackingData, setTrackingData] = useState<LiveTrackingData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isWsConnected, setIsWsConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [showNavModal, setShowNavModal] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const courierMarkerRef = useRef<L.Marker | null>(null);
  const hubMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Poll authoritative backend tracking data
  const fetchLiveTracking = async () => {
    if (!order?.id) return;
    try {
      const res = await fetch(`/api/orders/${order.id}/live-tracking`, {
        headers: {
          'X-Customer-Id': customer?.id || '',
          'X-Telegram-User-Id': String((window as any)?.Telegram?.WebApp?.initDataUnsafe?.user?.id || ''),
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setTrackingData(data);
        setLastUpdated(new Date());
      }
    } catch (err) {
      console.warn('[LiveTracking Poll Error]', err);
    }
  };

  useEffect(() => {
    if (!order?.id) return;
    setIsLoading(true);
    fetchLiveTracking().finally(() => setIsLoading(false));

    // Connect to WebSocket delivery hub
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/tracking`;

    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;

    const connectWebSocket = () => {
      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setIsWsConnected(true);
          ws?.send(
            JSON.stringify({
              type: 'subscribe_order',
              orderId: order.id,
              customerId: customer?.id || '',
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'courier_location_updated' && msg.orderId === order.id) {
              setTrackingData((prev) => {
                const current = prev ? { ...prev } : ({ order_id: order.id } as LiveTrackingData);
                return {
                  ...current,
                  status: msg.status || current.status,
                  is_in_transit: true,
                  courier: {
                    id: msg.courier?.id || current.courier?.id || '',
                    name: msg.courier?.name || current.courier?.name || 'Kuryer',
                    phone: msg.courier?.phone || current.courier?.phone || '',
                    latitude: msg.courier?.latitude,
                    longitude: msg.courier?.longitude,
                    speed: msg.courier?.speed,
                    heading: msg.courier?.heading,
                    accuracy: msg.courier?.accuracy,
                    updated_at: msg.courier?.updated_at,
                  },
                  route: msg.route || current.route,
                };
              });
              setLastUpdated(new Date());
            } else if (msg.type === 'order_status_updated' && msg.orderId === order.id) {
              setTrackingData((prev) => {
                if (!prev) return prev;
                const inTransit = ['IN_TRANSIT', 'Yetkazib berilmoqda', 'Yo‘lga chiqdi', 'COURIER_ON_THE_WAY'].includes(msg.status);
                return {
                  ...prev,
                  status: msg.status,
                  is_in_transit: inTransit,
                  status_message: msg.comment || prev.status_message,
                };
              });
              setLastUpdated(new Date());
            } else if (msg.type === 'tracking_snapshot') {
              setTrackingData(msg.data);
              setLastUpdated(new Date());
            }
          } catch (e) {
            console.warn('[Tracking WS Message Parse Error]', e);
          }
        };

        ws.onclose = () => {
          setIsWsConnected(false);
          reconnectTimer = setTimeout(connectWebSocket, 4000);
        };

        ws.onerror = () => {
          setIsWsConnected(false);
        };
      } catch (err) {
        setIsWsConnected(false);
      }
    };

    connectWebSocket();

    // Fallback polling every 8 seconds as safety net
    const interval = setInterval(fetchLiveTracking, 8000);

    return () => {
      clearInterval(interval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
    };
  }, [order?.id, customer?.id]);

  // Determine actual lifecycle state strictly from authoritative status
  const rawStatus = trackingData?.status || order?.status || 'Yangi';
  const isInTransit =
    Boolean(trackingData?.is_in_transit) ||
    ['IN_TRANSIT', 'Yetkazib berilmoqda', 'Yo‘lga chiqdi', 'COURIER_ON_THE_WAY'].includes(rawStatus as string);
  const isDelivered = ['DELIVERED', 'Yetkazildi', 'Mijoz olib ketdi'].includes(rawStatus as string);
  const isCancelled = ['Bekor qilindi', 'CANCELLED'].includes(rawStatus as string);

  // Road distance and duration values (strictly real, no synthetic 3.5km fallback)
  const effectiveDistanceKm =
    trackingData?.route?.remaining_distance_km ??
    order?.delivery_distance_km ??
    null;
  const effectiveDurationMinutes =
    trackingData?.route?.eta_minutes ??
    order?.delivery_duration_minutes ??
    null;
  const durationText =
    trackingData?.route?.duration_text ||
    order?.delivery_duration_text ||
    (effectiveDurationMinutes ? `~${effectiveDurationMinutes} daqiqa` : 'Yetkazib berish vaqti aniqlanmoqda');

  const fixedOrigin = navigationService.getFixedStoreOrigin();
  const resolvedDest = navigationService.resolveLocation(order);

  const hubLat = trackingData?.hub?.latitude || fixedOrigin.latitude;
  const hubLon = trackingData?.hub?.longitude || fixedOrigin.longitude;
  const hasDestCoords = navigationService.isValidCoordinate(
    trackingData?.destination?.latitude ?? resolvedDest.latitude,
    trackingData?.destination?.longitude ?? resolvedDest.longitude
  );
  const destLat = (trackingData?.destination?.latitude ?? resolvedDest.latitude) || hubLat;
  const destLon = (trackingData?.destination?.longitude ?? resolvedDest.longitude) || hubLon;

  const shouldRenderMap = (isInTransit || showStoreRoute) && !isDelivered && !isCancelled;

  // Initialize or update Leaflet map when IN_TRANSIT or when Admin opens Jonli Xarita (showStoreRoute)
  useEffect(() => {
    if (!shouldRenderMap) {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
      return;
    }

    if (!mapContainerRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: false,
        attributionControl: false,
      }).setView([destLat, destLon], 13);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      leafletMapRef.current = map;
    }

    const map = leafletMapRef.current;
    if (!map) return;

    // SAHAR Hub Marker
    const hubIcon = L.divIcon({
      className: 'custom-hub-marker',
      html: `
        <div style="background-color:#DC2626; color:white; width:30px; height:30px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 4px 6px -1px rgba(0,0,0,0.3); font-weight:900; font-size:11px;">
          S
        </div>
      `,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });

    if (!hubMarkerRef.current) {
      hubMarkerRef.current = L.marker([hubLat, hubLon], { icon: hubIcon })
        .addTo(map)
        .bindPopup(`<b>${trackingData?.hub?.name || 'SAHAR Hub'}</b><br/>${trackingData?.hub?.address || ''}`);
    } else {
      hubMarkerRef.current.setLatLng([hubLat, hubLon]);
    }

    // Customer Destination Marker (only if valid customer GPS exists)
    if (hasDestCoords) {
      const destIcon = L.divIcon({
        className: 'custom-dest-marker',
        html: `
          <div style="background-color:#059669; color:white; width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 4px 10px rgba(5,150,105,0.4);">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker([destLat, destLon], { icon: destIcon })
          .addTo(map)
          .bindPopup(`<b>Mijoz manzili</b><br/>${trackingData?.destination?.address || resolvedDest.addressText || customerAddress}`);
      } else {
        destMarkerRef.current.setLatLng([destLat, destLon]);
      }
    }

    // Courier Marker (shown only when in transit with live courier coordinates)
    const hasCourierGps =
      isInTransit &&
      navigationService.isValidCoordinate(trackingData?.courier?.latitude, trackingData?.courier?.longitude);
    if (hasCourierGps) {
      const courierLat = trackingData!.courier!.latitude!;
      const courierLon = trackingData!.courier!.longitude!;

      const courierIcon = L.divIcon({
        className: 'custom-courier-marker',
        html: `
          <div style="background-color:#F59E0B; color:#1C1917; width:36px; height:36px; border-radius:12px; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 6px 12px rgba(245,158,11,0.5); font-size:16px;">
            🛵
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      if (!courierMarkerRef.current) {
        courierMarkerRef.current = L.marker([courierLat, courierLon], { icon: courierIcon })
          .addTo(map)
          .bindPopup(`<b>${trackingData?.courier?.name || 'Kuryer'}</b><br/>${trackingData?.route?.duration_text || 'Yo‘lda'}`);
      } else {
        courierMarkerRef.current.setLatLng([courierLat, courierLon]);
      }
    }

    // Road Polyline strictly from Fixed SAHAR.UZ Store Origin -> Customer Destination
    const rawCoords = trackingData?.route?.coordinates || [];
    let latLngPoints: L.LatLngExpression[] = [];

    if (rawCoords.length > 1) {
      latLngPoints = rawCoords.map(([lon, lat]) => [lat, lon]);
    } else if (hasDestCoords) {
      latLngPoints = [
        [hubLat, hubLon],
        [destLat, destLon],
      ];
    }

    if (latLngPoints.length > 1) {
      if (!routePolylineRef.current) {
        routePolylineRef.current = L.polyline(latLngPoints, {
          color: '#DC2626',
          weight: 4,
          opacity: 0.88,
        }).addTo(map);
      } else {
        routePolylineRef.current.setLatLngs(latLngPoints);
      }
    }

    // Auto fit bounds to Store Origin + Destination (+ Courier if active)
    try {
      const boundPoints: L.LatLngTuple[] = [[hubLat, hubLon]];
      if (hasDestCoords) boundPoints.push([destLat, destLon]);
      if (hasCourierGps) {
        boundPoints.push([trackingData!.courier!.latitude!, trackingData!.courier!.longitude!]);
      }
      if (boundPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundPoints), { padding: [35, 35], maxZoom: 15 });
      } else {
        map.setView([hubLat, hubLon], 15);
      }
    } catch {
      // ignore fit bounds error
    }
  }, [shouldRenderMap, isInTransit, trackingData, destLat, destLon, hubLat, hubLon, hasDestCoords]);

  // Clean up Leaflet on unmount
  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  // ========================================================
  // VIEW 1: DELIVERED STATE
  // ========================================================
  if (isDelivered) {
    return (
      <div className="bg-emerald-50 rounded-3xl border border-emerald-200 p-5 shadow-sm space-y-3 text-center">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <div>
          <h4 className="font-heading font-black text-sm text-emerald-950">
            {language === 'uz' ? 'Buyurtma yetkazildi!' : 'Заказ доставлен!'}
          </h4>
          <p className="text-xs text-emerald-700 mt-0.5">
            {language === 'uz'
              ? 'Buyurtmangiz muvaffaqiyatli topshirildi. SAHAR.UZ xizmatini tanlaganingiz uchun rahmat!'
              : 'Ваш заказ успешно доставлен. Спасибо, что выбрали SAHAR.UZ!'}
          </p>
        </div>
        <div className="pt-2 flex items-center justify-center gap-2 text-[11px] font-bold text-emerald-800">
          <MapPin className="w-3.5 h-3.5" />
          <span className="truncate max-w-[280px]">{customerAddress}</span>
        </div>
      </div>
    );
  }

  // ========================================================
  // VIEW 2: CANCELLED STATE
  // ========================================================
  if (isCancelled) {
    return (
      <div className="bg-stone-50 rounded-3xl border border-stone-200 p-5 shadow-sm space-y-2 text-center">
        <div className="w-10 h-10 rounded-2xl bg-stone-200 text-stone-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h4 className="font-heading font-bold text-sm text-stone-800">
          {language === 'uz' ? 'Buyurtma bekor qilingan' : 'Заказ отменен'}
        </h4>
        <p className="text-xs text-stone-500">
          {language === 'uz'
            ? 'Bu buyurtma bekor qilinganligi sababli yetkazish amalga oshirilmaydi.'
            : 'Этот заказ был отменен, доставка не осуществляется.'}
        </p>
      </div>
    );
  }

  // ========================================================
  // VIEW 3: IN_TRANSIT OR ADMIN STORE-TO-CUSTOMER ROUTE VIEW
  // ========================================================
  if (shouldRenderMap) {
    const courier = trackingData?.courier;
    return (
      <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-sm space-y-0">
        {/* Map Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-stone-100 bg-stone-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-xs">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading font-black text-xs text-stone-900">
                  {language === 'uz' ? 'Jonli Yetkazish Xaritasi' : 'Онлайн Карта Доставки'}
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-100 text-emerald-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping" />
                  {isWsConnected ? 'Jonli (WebSocket)' : 'Jonli (GPS)'}
                </span>
              </div>
              <div className="text-[10px] text-stone-500 font-medium">
                {trackingData?.status_message || (language === 'uz' ? 'Kuryer yo‘lda' : 'Курьер в пути')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right">
              <div className="text-xs font-black font-mono text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200 inline-flex items-center gap-1 shadow-2xs">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                <span>{durationText}</span>
              </div>
            </div>
            <button
              onClick={() => fetchLiveTracking()}
              className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 active:scale-95 transition-all"
              title="Yangilash"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-red-600' : ''}`} />
            </button>
          </div>
        </div>

        {/* Real Leaflet Map View */}
        <div className="relative h-56 bg-stone-100 overflow-hidden">
          <div ref={mapContainerRef} className="w-full h-full z-10" />

          {/* Quick Route Floating Badge */}
          <div className="absolute top-2 left-2 z-20 pointer-events-none">
            <div className="bg-stone-900/90 backdrop-blur-xs text-white px-2.5 py-1 rounded-lg border border-white/20 text-[10px] font-bold flex items-center gap-2 shadow-md">
              <span className="text-amber-400 font-mono">
                {effectiveDistanceKm !== null ? `~${effectiveDistanceKm} km` : 'Masofa hisoblanmoqda'}
              </span>
              <span className="text-stone-400">•</span>
              <span className="text-emerald-400 font-mono">{durationText}</span>
            </div>
          </div>
          <div className="absolute bottom-2 left-2 z-20 pointer-events-none">
            <div className="bg-white/95 text-stone-800 px-2 py-0.5 rounded-md border border-stone-200 text-[9px] font-bold shadow-xs">
              Boshlang‘ich nuqta: {trackingData?.hub?.name || fixedOrigin.name} ({hubLat.toFixed(5)}, {hubLon.toFixed(5)})
            </div>
          </div>
        </div>

        {/* Courier Details & Call Action */}
        <div className="p-4 space-y-3 border-t border-stone-100 bg-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-xl shadow-xs">
                🛵
              </div>
              <div>
                <div className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                  <span>{courier?.name || 'SAHAR Kuryeri'}</span>
                  <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 text-[9px] font-black rounded-md">
                    ★ 4.9
                  </span>
                </div>
                <div className="text-[10px] text-stone-500 font-medium">
                  {courier?.speed ? `Tezlik: ~${Math.round(courier.speed)} km/soat • ` : ''}
                  Avtomobil / Skuter
                </div>
              </div>
            </div>

            {courier?.phone && (
              <a
                href={`tel:${courier.phone}`}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 active:scale-95 transition-all shadow-xs"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Qo‘ng‘iroq</span>
              </a>
            )}
          </div>

          {/* Delivery Destination Address */}
          <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200/70 flex items-center justify-between text-[11px] text-stone-700">
            <div className="flex items-center gap-2 min-w-0 pr-2">
              <MapPin className="w-4 h-4 text-red-600 shrink-0" />
              <span className="truncate">{customerAddress}</span>
            </div>
            <button
              onClick={() => setShowNavModal(true)}
              className="text-[10px] font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 shrink-0"
            >
              <span>Navigator</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* External Navigation Modal */}
        <MapNavigationModal
          isOpen={showNavModal}
          onClose={() => setShowNavModal(false)}
          locationSource={order}
          orderNumber={order?.order_number || order?.id}
          recipientName={order?.customer_name}
          recipientPhone={order?.customer_phone}
        />
      </div>
    );
  }

  // Section 11.3: Kuryer yo'lga chiqqandan keyingina xarita kartasi paydo bo'lsin; oldin xaritaning o'rniga hech narsa ko'rsatma.
  return null;
};
