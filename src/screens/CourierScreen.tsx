import React, { useState, useEffect, useRef } from 'react';
import {
  Truck,
  MapPin,
  Phone,
  Navigation,
  CheckCircle2,
  Clock,
  RefreshCw,
  Compass,
  AlertCircle,
  ChevronLeft,
  User,
  ShieldCheck,
  Send,
  Radio,
  ExternalLink,
  Power,
  Package,
  History,
  BarChart2,
  Car,
  Star,
  Check,
  X,
  XCircle,
  ChevronRight,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Order, Courier, CourierOrderOffer, toCanonicalStatus, isCourierOrderActive } from '../types';
import { useApp } from '../context/AppContext';
import { saharAudioService } from '../services/saharAudioService';

interface CourierScreenProps {
  onBack: () => void;
}

type CourierSubTab = 'active' | 'map' | 'available' | 'history' | 'stats' | 'profile';

export const CourierScreen: React.FC<CourierScreenProps> = ({ onBack }) => {
  const { language, showToast, customer, courierProfile, isCourier, screenParams } = useApp();

  // Active courier profile state
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [selectedCourier, setSelectedCourier] = useState<Courier | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [isClaiming, setIsClaiming] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTrackingOrder, setActiveTrackingOrder] = useState<Order | null>(null);
  const [currentSubTab, setCurrentSubTab] = useState<CourierSubTab>(
    (screenParams?.tab as CourierSubTab) || 'active'
  );

  // Offer modal state
  const [pendingOffers, setPendingOffers] = useState<any[]>([]);
  const [activeOfferModal, setActiveOfferModal] = useState<any | null>(null);
  const [offerCountdown, setOfferCountdown] = useState(45);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [selectedRejectReason, setSelectedRejectReason] = useState('Juda uzoq');
  const [rejectComment, setRejectComment] = useState('');

  // GPS tracking state
  const [isGpsActive, setIsGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [currentCoords, setCurrentCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy?: number;
    speed?: number;
    heading?: number;
    timestamp?: Date;
  } | null>(null);
  const [pingsSent, setPingsSent] = useState(0);

  // Statistics
  const [courierStats, setCourierStats] = useState<any>(null);

  // WebSocket and Map refs
  const wsRef = useRef<WebSocket | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const courierMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);

  // Dedicated Full GPS Map refs
  const fullMapContainerRef = useRef<HTMLDivElement | null>(null);
  const fullMapRef = useRef<L.Map | null>(null);
  const fullMapMarkersRef = useRef<L.Marker[]>([]);
  const fullMapPolylineRef = useRef<L.Polyline | null>(null);

  // 1. Load active couriers
  const fetchCouriers = async () => {
    try {
      const res = await fetch('/api/couriers');
      const data = await res.json();
      if (data.success && Array.isArray(data.couriers)) {
        setCouriers(data.couriers);
        if (!selectedCourier && data.couriers.length > 0) {
          // Detect by authoritative courierProfile, customer ID or Telegram WebApp user id
          const tgUser = (window as any)?.Telegram?.WebApp?.initDataUnsafe?.user;
          const tgId = String(customer.telegram_user_id || customer.telegramId || tgUser?.id || '').trim();
          const custId = customer.id;
          const uname = (customer.username || tgUser?.username || '').toLowerCase().replace(/^@/, '').trim();

          const matched = data.couriers.find((c: Courier) => {
            if (courierProfile?.id && c.id === courierProfile.id) return true;
            if (custId && (c.customerId === custId || c.customer_id === custId)) return true;
            if (tgId && (String(c.telegramId).trim() === tgId || String(c.telegram_user_id || '').trim() === tgId)) return true;
            if (uname && c.telegramUsername && c.telegramUsername.toLowerCase().replace(/^@/, '').trim() === uname) return true;
            return false;
          });

          setSelectedCourier(matched || data.couriers[0]);
        }
      }
    } catch (err) {
      console.warn('[Fetch Couriers Error]', err);
    }
  };

  // 2. Fetch orders assigned to the selected courier & available orders
  const fetchAssignedOrders = async () => {
    if (!selectedCourier) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/courier/my-orders?courierId=${selectedCourier.id}`);
      const data = await res.json();
      if (data.success) {
        if (Array.isArray(data.orders)) {
          setOrders(data.orders);
          // If an order is already in transit or delivering, set it as active tracking order
          const inTransit = data.orders.find((o: Order) =>
            ['Yetkazib berilmoqda', 'Yo‘lga chiqdi', 'COURIER_ON_THE_WAY', 'IN_TRANSIT', 'DELIVERING'].includes(o.status)
          );
          if (inTransit && !activeTrackingOrder) {
            setActiveTrackingOrder(inTransit);
            startGpsTracking(inTransit.id);
          }
        }
        if (Array.isArray(data.availableOrders)) {
          setAvailableOrders(data.availableOrders);
        }
      }
    } catch (err) {
      console.warn('[Fetch Assigned Orders Error]', err);
    } finally {
      setIsLoading(false);
    }
  };

  // 2b. Fetch available orders in courier pool
  const fetchAvailableOrders = async () => {
    try {
      const courierParam = selectedCourier ? `?courierId=${encodeURIComponent(selectedCourier.id)}` : '';
      const headers: Record<string, string> = {};
      if (selectedCourier?.id) {
        headers['x-courier-id'] = selectedCourier.id;
      }
      const res = await fetch(`/api/courier/orders/available${courierParam}`, { headers });
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        setAvailableOrders(data.orders);
      }
    } catch (e) {
      console.warn('[Fetch Available Orders Error]', e);
    }
  };

  // 3. Fetch Pending Offers
  const fetchPendingOffers = async () => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/offers?courierId=${selectedCourier.id}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.offers)) {
        setPendingOffers(data.offers);
        if (data.offers.length > 0 && !activeOfferModal) {
          const first = data.offers[0];
          setActiveOfferModal(first);
          const expiresAt = new Date(first.expires_at).getTime();
          const now = Date.now();
          const rem = Math.max(1, Math.round((expiresAt - now) / 1000));
          setOfferCountdown(rem);
        }
      }
    } catch (e) {
      console.warn('[Fetch Offers Error]', e);
    }
  };

  // 4. Fetch Courier Statistics
  const fetchStats = async () => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/statistics?courierId=${selectedCourier.id}`);
      const data = await res.json();
      if (data.success) {
        setCourierStats(data.statistics);
      }
    } catch (e) {
      console.warn('[Fetch Stats Error]', e);
    }
  };

  useEffect(() => {
    fetchCouriers();
  }, []);

  useEffect(() => {
    if (selectedCourier) {
      fetchAssignedOrders();
      fetchAvailableOrders();
      fetchPendingOffers();
      fetchStats();

      // High-frequency polling (4s) so new orders from customers appear automatically without refresh
      const pollTimer = setInterval(() => {
        fetchAvailableOrders();
        fetchAssignedOrders();
        fetchPendingOffers();
      }, 4000);

      // Instant refresh on tab focus / network reconnect
      const handleSync = () => {
        fetchAssignedOrders();
        fetchAvailableOrders();
        fetchPendingOffers();
        fetchStats();
      };

      window.addEventListener('focus', handleSync);
      window.addEventListener('online', handleSync);

      return () => {
        clearInterval(pollTimer);
        window.removeEventListener('focus', handleSync);
        window.removeEventListener('online', handleSync);
      };
    }
  }, [selectedCourier?.id]);

  // Synchronize currentSubTab when navigation changes route params (e.g. from BottomNav)
  useEffect(() => {
    if (screenParams?.tab) {
      const target = screenParams.tab as CourierSubTab;
      if (['active', 'map', 'available', 'history', 'stats', 'profile'].includes(target)) {
        setCurrentSubTab(target);
      }
    }
  }, [screenParams?.tab]);

  // Periodic courier heartbeat (keeps presence online and sends GPS coordinates)
  useEffect(() => {
    if (!selectedCourier) return;
    const isOnlineNow =
      (selectedCourier.status || '').toUpperCase() === 'ONLINE' ||
      (selectedCourier.status || '').toUpperCase() === 'AVAILABLE';
    if (!isOnlineNow) return;

    const sendHeartbeat = async () => {
      try {
        await fetch('/api/courier/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courierId: selectedCourier.id,
            status: 'ONLINE',
            latitude: currentCoords?.latitude,
            longitude: currentCoords?.longitude,
          }),
        });
      } catch {}
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 25000);
    return () => clearInterval(interval);
  }, [selectedCourier?.id, selectedCourier?.status, currentCoords?.latitude, currentCoords?.longitude]);

  // Countdown timer for offer
  useEffect(() => {
    if (!activeOfferModal) return;
    if (offerCountdown <= 0) {
      setActiveOfferModal(null);
      fetchPendingOffers();
      return;
    }
    const timer = setInterval(() => {
      setOfferCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeOfferModal, offerCountdown]);

  // 5. Connect to WebSocket delivery hub
  useEffect(() => {
    if (!selectedCourier) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/tracking`;

    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;

    const connect = () => {
      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws?.send(
            JSON.stringify({
              type: 'auth_courier',
              courierId: selectedCourier.id,
              telegramId: selectedCourier.telegramId,
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (
              msg.type === 'order_status_updated' ||
              msg.type === 'order_assigned' ||
              msg.type === 'new_order_offer'
            ) {
              fetchAssignedOrders();
              fetchAvailableOrders();
              fetchPendingOffers();
              fetchStats();
            }

            if (msg.type === 'order_available_for_courier' || msg.type === 'NEW_ORDER_CREATED') {
              fetchAvailableOrders();
              fetchAssignedOrders();
              fetchPendingOffers();
              // Chime audio notification for incoming delivery order
              try {
                saharAudioService.playNewOrderSound({ isTest: false, orderId: msg.orderId });
              } catch (audioErr) {
                console.warn('[CourierScreen] Audio notification error:', audioErr);
              }
              const orderNum = msg.order?.order_number || msg.order?.orderNumber || msg.orderId;
              showToast(`🛵 Yangi buyurtma kuryer hovuziga kelib tushdi (#${orderNum})!`, 'success');
            }

            if (msg.type === 'order_claimed') {
              fetchAvailableOrders();
              fetchAssignedOrders();
            }
          } catch {}
        };

        ws.onclose = () => {
          reconnectTimer = setTimeout(connect, 3000);
        };
      } catch {}
    };

    connect();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
    };
  }, [selectedCourier?.id]);

  // 6. GPS Location Ping Dispatcher
  const sendLocationPing = async (
    orderId: string,
    coords: { latitude: number; longitude: number; accuracy?: number; speed?: number; heading?: number }
  ) => {
    if (!selectedCourier) return;

    // Send over WebSocket if open
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'courier_location',
          orderId,
          courierId: selectedCourier.id,
          courierName: selectedCourier.fullName,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy || 10,
          speed: coords.speed || 0,
          heading: coords.heading || 0,
        })
      );
    }

    // Also persist via HTTP REST for reliability
    try {
      await fetch('/api/courier/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderId,
          courier_id: selectedCourier.id,
          courier_name: selectedCourier.fullName,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy || 10,
          speed: coords.speed || 0,
          heading: coords.heading || 0,
        }),
      });
      setPingsSent((p) => p + 1);
    } catch (e) {
      console.warn('[Location Ping REST Fallback Failed]', e);
    }
  };

  // 7. Start Real-Time Geolocation Tracking
  const startGpsTracking = (orderId: string) => {
    if (!navigator.geolocation) {
      setGpsError('Qurilmangizda Geolocation / GPS qo‘llab-quvvatlanmaydi.');
      return;
    }

    setGpsError(null);
    setIsGpsActive(true);

    try {
      const id = navigator.geolocation.watchPosition(
        (position) => {
          const coords = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
            speed: position.coords.speed ? Math.round(position.coords.speed * 3.6) : 0, // km/h
            heading: position.coords.heading || 0,
            timestamp: new Date(),
          };
          setCurrentCoords(coords);
          sendLocationPing(orderId, coords);
        },
        (error) => {
          console.warn('[Geolocation Watch Error]', error);
          if (error.code === error.PERMISSION_DENIED) {
            setGpsError('GPS ruxsati berilmadi. Iltimos brauzer sozlamalarida Geolocationga ruxsat bering.');
          } else {
            setGpsError('GPS signali topilmadi yoki xatolik yuz berdi.');
          }
          setIsGpsActive(false);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 1000,
          timeout: 10000,
        }
      );
      watchIdRef.current = id;
    } catch (err: any) {
      setGpsError(err.message || 'GPS yoqishda xatolik');
      setIsGpsActive(false);
    }
  };

  const stopGpsTracking = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsGpsActive(false);
  };

  // Status toggle (Online / Offline)
  const handleToggleOnlineStatus = async () => {
    if (!selectedCourier) return;
    const isCurrentlyOnline =
      (selectedCourier.status || '').toUpperCase() === 'ONLINE' ||
      (selectedCourier.status || '').toUpperCase() === 'AVAILABLE';
    const newStatus = isCurrentlyOnline ? 'OFFLINE' : 'ONLINE';

    try {
      const res = await fetch('/api/courier/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id, status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedCourier({ ...selectedCourier, status: newStatus as any });
        showToast(
          newStatus === 'ONLINE' ? 'Siz onlaynsiz! Yangi buyurtmalar qabul qilinadi.' : 'Siz oflaynsiz.',
          'success'
        );
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  // Courier Actions: Claim/Accept Available Order from Pool
  const handleClaimOrder = async (orderId: string) => {
    if (!selectedCourier) return;
    setIsClaiming(orderId);
    try {
      const res = await fetch(`/api/courier/orders/${encodeURIComponent(orderId)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Buyurtmani qabul qilib bo‘lmadi', 'warning');
        fetchAssignedOrders();
        fetchAvailableOrders();
        return;
      }
      showToast(
        `Buyurtma #${data.order?.order_number || data.order?.orderNumber || orderId.slice(0, 6)} qabul qilindi! Faol ro‘yxatga qo‘shildi.`,
        'success'
      );
      fetchAssignedOrders();
      fetchAvailableOrders();
      setCurrentSubTab('active');
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'warning');
    } finally {
      setIsClaiming(null);
    }
  };

  // Courier Actions: Accept Offer
  const handleAcceptOffer = async (offer: any) => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/offers/${offer.id}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Qabul qilib bo‘lmadi', 'warning');
        return;
      }
      setActiveOfferModal(null);
      showToast(`Buyurtma #${data.order?.order_number || offer.order_id} qabul qilindi!`, 'success');
      fetchAssignedOrders();
      fetchPendingOffers();
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'warning');
    }
  };

  // Courier Actions: Reject Offer
  const handleRejectOffer = async () => {
    if (!selectedCourier || !activeOfferModal) return;
    try {
      const res = await fetch(`/api/courier/offers/${activeOfferModal.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courierId: selectedCourier.id,
          reason: selectedRejectReason,
          comment: rejectComment,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Buyurtma rad etildi', 'warning');
        setShowRejectModal(false);
        setActiveOfferModal(null);
        fetchPendingOffers();
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  // Lifecycle Steps
  const handleArriveStore = async (order: Order) => {
    if (!selectedCourier) return;
    try {
      // Primary: PATCH /api/orders/:id/status with canonical status COURIER_ARRIVED_AT_STORE
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'COURIER_ARRIVED_AT_STORE',
          courierId: selectedCourier.id,
          noteUz: 'Kuryer do‘konga yetib keldi',
        }),
      });
      let data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        // Fallback: /api/courier/orders/:id/arrive-store
        const fbRes = await fetch(`/api/courier/orders/${encodeURIComponent(order.id)}/arrive-store`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courierId: selectedCourier.id }),
        });
        data = await fbRes.json().catch(() => null);
      }

      if (data?.success) {
        showToast('Do‘konga yetib kelindi!', 'success');
        fetchAssignedOrders();
      } else {
        showToast(data?.error || 'Statusni o‘zgartirib bo‘lmadi. Qayta urinib ko‘ring.', 'warning');
      }
    } catch (e: any) {
      showToast('Statusni o‘zgartirib bo‘lmadi. Qayta urinib ko‘ring.', 'warning');
    }
  };

  const handlePickUp = async (order: Order) => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/orders/${order.id}/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Buyurtma olindi!', 'success');
        fetchAssignedOrders();
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  const handleStartDelivery = async (order: Order) => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/orders/${order.id}/start-delivery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Yo‘lga chiqib bo‘lmadi', 'warning');
        return;
      }
      setActiveTrackingOrder(order);
      startGpsTracking(order.id);
      showToast(`Yo‘lga chiqildi! GPS jonli translyatsiya yoqildi 🛵`, 'success');
      fetchAssignedOrders();
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'warning');
    }
  };

  const handleArriveCustomer = async (order: Order) => {
    if (!selectedCourier) return;
    try {
      const res = await fetch(`/api/courier/orders/${order.id}/arrive-customer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Mijoz oldiga yetib kelindi!', 'success');
        fetchAssignedOrders();
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  const handleMarkDelivered = async (order: Order) => {
    if (!selectedCourier) return;
    if (!window.confirm(`Buyurtma #${order.order_number || order.orderNumber} mijozga topshirildimi?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/courier/orders/${order.id}/delivered`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: selectedCourier.id }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Yetkazildi deb belgilab bo‘lmadi', 'warning');
        return;
      }

      if (activeTrackingOrder?.id === order.id) {
        stopGpsTracking();
        setActiveTrackingOrder(null);
      }

      showToast(`Buyurtma #${order.order_number || order.orderNumber} yetkazildi deb saqlandi! Tabriklaymiz 🎉`, 'success');
      fetchAssignedOrders();
      fetchStats();
    } catch (err: any) {
      showToast(err.message || 'Xatolik yuz berdi', 'warning');
    }
  };

  // Cleanup Leaflet and GPS on unmount
  useEffect(() => {
    return () => {
      stopGpsTracking();
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
      if (fullMapRef.current) {
        fullMapRef.current.remove();
        fullMapRef.current = null;
      }
    };
  }, []);

  const isOnline =
    (selectedCourier?.status || '').toUpperCase() === 'ONLINE' ||
    (selectedCourier?.status || '').toUpperCase() === 'AVAILABLE';

  const activeOrdersList = orders.filter((o) => isCourierOrderActive(o));
  const deliveredOrdersList = orders.filter((o) => {
    const canon = toCanonicalStatus(o.status);
    return canon === 'DELIVERED' || canon === 'COMPLETED';
  });

  // Update Leaflet map when activeTrackingOrder or currentCoords changes
  useEffect(() => {
    if (!activeTrackingOrder || !mapContainerRef.current) return;

    const destLat = activeTrackingOrder.delivery_latitude || 41.47127;
    const destLon = activeTrackingOrder.delivery_longitude || 69.57564;
    const courierLat = currentCoords?.latitude || selectedCourier?.currentLatitude || 41.47127;
    const courierLon = currentCoords?.longitude || selectedCourier?.currentLongitude || 69.57564;

    if (!leafletMapRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: false,
        attributionControl: false,
      }).setView([courierLat, courierLon], 14);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      leafletMapRef.current = map;
    }

    const map = leafletMapRef.current;
    if (!map) return;

    // Courier Marker
    const courierIcon = L.divIcon({
      className: 'custom-courier-marker',
      html: `
        <div style="background-color:#F59E0B; color:#1C1917; width:34px; height:34px; border-radius:10px; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 6px 12px rgba(245,158,11,0.5); font-size:16px;">
          🛵
        </div>
      `,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    if (!courierMarkerRef.current) {
      courierMarkerRef.current = L.marker([courierLat, courierLon], { icon: courierIcon })
        .addTo(map)
        .bindPopup(`<b>Sizning joylashuvingiz</b>`);
    } else {
      courierMarkerRef.current.setLatLng([courierLat, courierLon]);
    }

    // Destination Marker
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
        .bindPopup(`<b>Mijoz manzili</b><br/>${activeTrackingOrder.customerAddress || ''}`);
    } else {
      destMarkerRef.current.setLatLng([destLat, destLon]);
    }

    // Connection polyline
    const points: L.LatLngExpression[] = [
      [courierLat, courierLon],
      [destLat, destLon],
    ];

    if (!polylineRef.current) {
      polylineRef.current = L.polyline(points, {
        color: '#DC2626',
        weight: 4,
        opacity: 0.8,
        dashArray: '6, 6',
      }).addTo(map);
    } else {
      polylineRef.current.setLatLngs(points);
    }

    try {
      map.fitBounds(L.latLngBounds([courierLat, courierLon], [destLat, destLon]), {
        padding: [30, 30],
        maxZoom: 15,
      });
    } catch {}
  }, [activeTrackingOrder, currentCoords]);

  // Dedicated Full GPS Map for 'map' subtab
  useEffect(() => {
    if (currentSubTab !== 'map' || !fullMapContainerRef.current) return;

    const courierLat = currentCoords?.latitude || selectedCourier?.currentLatitude || 41.47127;
    const courierLon = currentCoords?.longitude || selectedCourier?.currentLongitude || 69.57564;

    if (!fullMapRef.current) {
      const map = L.map(fullMapContainerRef.current, {
        zoomControl: true,
        attributionControl: false,
      }).setView([courierLat, courierLon], 14);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      fullMapRef.current = map;
    }

    const map = fullMapRef.current;
    if (!map) return;

    // Clear previous markers & polylines
    fullMapMarkersRef.current.forEach((m) => m.remove());
    fullMapMarkersRef.current = [];
    if (fullMapPolylineRef.current) {
      fullMapPolylineRef.current.remove();
      fullMapPolylineRef.current = null;
    }

    // 1. Courier Marker
    const courierIcon = L.divIcon({
      className: 'custom-courier-map-marker',
      html: `
        <div style="background-color:#F59E0B; color:#1C1917; width:36px; height:36px; border-radius:12px; display:flex; align-items:center; justify-content:center; border:2.5px solid white; box-shadow:0 6px 16px rgba(245,158,11,0.6); font-size:18px;">
          🛵
        </div>
      `,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    const courierMarker = L.marker([courierLat, courierLon], { icon: courierIcon })
      .addTo(map)
      .bindPopup(`<b>${selectedCourier?.fullName || 'Kuryer'}</b><br/>Sizning joriy joylashuvingiz`);
    fullMapMarkersRef.current.push(courierMarker);

    // 2. Hub / Central Store Marker (Chirchiq Sahar hub)
    const hubIcon = L.divIcon({
      className: 'custom-hub-map-marker',
      html: `
        <div style="background-color:#DC2626; color:white; width:34px; height:34px; border-radius:10px; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 6px 14px rgba(220,38,38,0.5); font-size:16px;">
          🏬
        </div>
      `,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    const hubMarker = L.marker([41.47127, 69.57564], { icon: hubIcon })
      .addTo(map)
      .bindPopup(`<b>Sahar.uz Markaziy Do‘kon</b><br/>Chirchiq sh., A.Temur ko‘chasi`);
    fullMapMarkersRef.current.push(hubMarker);

    // 3. Destination markers for all active orders
    const boundsPoints: L.LatLngExpression[] = [[courierLat, courierLon], [41.47127, 69.57564]];

    activeOrdersList.forEach((order, idx) => {
      const oLat = order.delivery_latitude || (41.47127 + (idx + 1) * 0.005);
      const oLon = order.delivery_longitude || (69.57564 + (idx + 1) * 0.005);
      boundsPoints.push([oLat, oLon]);

      const destIcon = L.divIcon({
        className: 'custom-order-dest-marker',
        html: `
          <div style="background-color:#059669; color:white; width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 4px 10px rgba(5,150,105,0.5); font-weight:bold; font-size:12px;">
            ${idx + 1}
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const m = L.marker([oLat, oLon], { icon: destIcon })
        .addTo(map)
        .bindPopup(`<b>Buyurtma #${order.order_number || order.orderNumber || order.id.slice(0, 6)}</b><br/>${order.customerAddress || 'Yetkazish manzili'}`);
      fullMapMarkersRef.current.push(m);
    });

    // If activeTrackingOrder exists, draw polyline from courier to it
    if (activeTrackingOrder) {
      const dLat = activeTrackingOrder.delivery_latitude || 41.47127;
      const dLon = activeTrackingOrder.delivery_longitude || 69.57564;
      const poly = L.polyline([[courierLat, courierLon], [dLat, dLon]], {
        color: '#DC2626',
        weight: 4,
        opacity: 0.85,
        dashArray: '8, 8',
      }).addTo(map);
      fullMapPolylineRef.current = poly;
    }

    try {
      if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints as any), { padding: [40, 40], maxZoom: 15 });
      }
    } catch {}

    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 250);
    return () => clearTimeout(timer);
  }, [currentSubTab, currentCoords, activeTrackingOrder, activeOrdersList.length]);

  return (
    <div className="min-h-full pb-24 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 animate-in fade-in">
      {/* Top Header */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-stone-800/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-700 px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-700 flex items-center justify-center text-stone-700 dark:text-stone-300 hover:bg-stone-200 transition-all active:scale-95"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-black">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                Kuryer Portali
              </h1>
              <p className="text-[10px] text-stone-500 dark:text-stone-400">
                SAHAR.UZ Real-Time GPS Tracking
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Online/Offline Status Switch */}
          <button
            onClick={handleToggleOnlineStatus}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-xs ${
              isOnline
                ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                : 'bg-stone-200 dark:bg-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </button>

          <button
            onClick={() => {
              fetchAssignedOrders();
              fetchPendingOffers();
            }}
            className="p-2 rounded-xl bg-stone-100 dark:bg-stone-700 text-stone-600 dark:text-stone-300 hover:text-stone-900 transition-all"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 max-w-lg mx-auto">
        {/* Courier Identity Card & Switcher */}
        <div className="p-4 bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
              Kuryer Hisobi
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 ${
                isOnline
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : 'bg-stone-100 dark:bg-stone-700 text-stone-500'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400'}`} />
              {isOnline ? 'Buyurtmalar qabul qilinmoqda' : 'Oflayn'}
            </span>
          </div>

          {/* Courier Selector */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 flex items-center justify-center text-2xl shadow-xs shrink-0">
              {selectedCourier?.vehicle?.vehicle_type === 'MOTORCYCLE' ? '🏍️' : '🛵'}
            </div>
            <div className="min-w-0 flex-1">
              <select
                value={selectedCourier?.id || ''}
                onChange={(e) => {
                  const found = couriers.find((c) => c.id === e.target.value);
                  if (found) setSelectedCourier(found);
                }}
                className="w-full font-black text-sm bg-transparent border-b border-stone-200 dark:border-stone-700 pb-1 text-stone-900 dark:text-stone-100 focus:outline-hidden"
              >
                {couriers.map((c) => (
                  <option key={c.id} value={c.id} className="dark:bg-stone-800 text-stone-900 dark:text-stone-100">
                    {c.fullName} (@{c.telegramUsername || c.id})
                  </option>
                ))}
              </select>
              <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 flex items-center gap-2">
                <span>📱 {selectedCourier?.phoneNumber}</span>
                <span>•</span>
                <span>⭐ {selectedCourier?.rating || 5.0}</span>
                <span>•</span>
                <span>{selectedCourier?.vehicle?.vehicle_model || 'Transport'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex bg-stone-200/70 dark:bg-stone-800 p-1 rounded-2xl border border-stone-200 dark:border-stone-700">
          <button
            onClick={() => setCurrentSubTab('active')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
              currentSubTab === 'active'
                ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Faol ({activeOrdersList.length})</span>
          </button>

          <button
            onClick={() => setCurrentSubTab('map')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
              currentSubTab === 'map'
                ? 'bg-white dark:bg-stone-700 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Xarita</span>
          </button>

          <button
            onClick={() => setCurrentSubTab('available')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 relative ${
              currentSubTab === 'available'
                ? 'bg-amber-500 text-stone-950 font-black shadow-xs'
                : availableOrders.length > 0
                ? 'text-amber-600 dark:text-amber-400 font-extrabold'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
            <span>Yangi buyurtmalar</span>
            {availableOrders.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-red-600 text-white animate-pulse">
                {availableOrders.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setCurrentSubTab('history')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
              currentSubTab === 'history'
                ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Tarix</span>
          </button>

          <button
            onClick={() => setCurrentSubTab('stats')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
              currentSubTab === 'stats'
                ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Statistika</span>
          </button>

          <button
            onClick={() => setCurrentSubTab('profile')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
              currentSubTab === 'profile'
                ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Profil</span>
          </button>
        </div>

        {/* 1. TAB: ACTIVE ORDERS & HUD */}
        {currentSubTab === 'active' && (
          <div className="space-y-4">
            {/* Real-time GPS Tracker HUD when active order is in transit */}
            {activeTrackingOrder && (
              <div className="p-4 bg-linear-to-br from-amber-500 to-amber-600 text-stone-950 rounded-3xl shadow-md space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-stone-950 animate-ping" />
                    <span className="font-heading font-black text-xs uppercase tracking-wider">
                      Jonli GPS Translyatsiyasi
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-stone-950/15 font-mono text-[10px] font-bold">
                    Ping: #{pingsSent}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-stone-950/10 p-2.5 rounded-2xl text-center">
                  <div>
                    <div className="text-[10px] opacity-75 font-semibold">Tezlik</div>
                    <div className="font-heading font-black text-sm">
                      {currentCoords?.speed || 0} km/soat
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] opacity-75 font-semibold">Aniqlik</div>
                    <div className="font-heading font-black text-sm">
                      ±{currentCoords?.accuracy ? Math.round(currentCoords.accuracy) : 5} m
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] opacity-75 font-semibold">Status</div>
                    <div className="font-heading font-black text-sm text-stone-950">
                      {isGpsActive ? '🟢 Yo‘lda' : '🟡 Kutilmoqda'}
                    </div>
                  </div>
                </div>

                {gpsError && (
                  <div className="p-2.5 bg-red-100 text-red-900 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{gpsError}</span>
                  </div>
                )}

                {/* Embedded Live Route Map */}
                <div className="relative h-48 rounded-2xl overflow-hidden border border-stone-950/20 bg-stone-100 shadow-inner">
                  <div ref={mapContainerRef} className="w-full h-full z-10" />
                </div>

                {/* Navigation and Call buttons inside GPS HUD */}
                <div className="flex items-center gap-2 pt-1">
                  {activeTrackingOrder.customer_phone && (
                    <a
                      href={`tel:${activeTrackingOrder.customer_phone}`}
                      className="flex-1 py-2.5 bg-stone-950 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                    >
                      <Phone className="w-3.5 h-3.5 text-amber-400" />
                      <span>Mijozga qo‘ng‘iroq</span>
                    </a>
                  )}

                  <a
                    href={`https://yandex.com/maps/?rtext=~${activeTrackingOrder.delivery_latitude || 41.47127},${activeTrackingOrder.delivery_longitude || 69.57564}&rtt=auto`}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3 bg-white/90 hover:bg-white text-stone-950 rounded-xl text-xs font-black flex items-center justify-center gap-1 active:scale-95 transition-all shadow-xs"
                    title="Yandex Navigatsiyada ochish"
                  >
                    <Compass className="w-4 h-4 text-red-600" />
                    <span>Yandex</span>
                  </a>

                  <button
                    onClick={() => handleMarkDelivered(activeTrackingOrder)}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 active:scale-95 transition-all shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Yetkazildi</span>
                  </button>
                </div>
              </div>
            )}

            {/* New Available Orders Notification Banner on Active Tab */}
            {availableOrders.length > 0 && (
              <div
                onClick={() => setCurrentSubTab('available')}
                className="cursor-pointer p-3.5 bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-amber-500/15 border-2 border-amber-500/60 rounded-3xl flex items-center justify-between gap-3 shadow-xs hover:border-amber-500 active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-stone-950 flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                    🛵
                  </div>
                  <div>
                    <div className="font-heading font-black text-xs text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-ping inline-block" />
                      Yangi buyurtmalar mavjud!
                    </div>
                    <div className="text-xs font-bold text-stone-800 dark:text-stone-200 mt-0.5">
                      {availableOrders.length} ta yangi buyurtma kuryer qabulini kutmoqda
                    </div>
                  </div>
                </div>
                <div className="px-3 py-1.5 bg-amber-500 text-stone-950 rounded-xl font-bold text-xs flex items-center gap-1 shadow-xs shrink-0">
                  <span>Ko‘rish</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </div>
            )}

            {/* Active Orders List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                  Aktiv Buyurtmalar ({activeOrdersList.length})
                </h3>
              </div>

              {activeOrdersList.length === 0 ? (
                <div className="p-8 text-center bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-stone-700 text-stone-400 flex items-center justify-center mx-auto text-xl">
                    📦
                  </div>
                  <p className="text-xs font-bold text-stone-600 dark:text-stone-300">
                    Hozircha yangi biriktirilgan buyurtmalar yo‘q
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Operator buyurtmani kuryerga yo‘naltirganda bu yerda xabarnoma paydo bo‘ladi.
                  </p>
                </div>
              ) : (
                activeOrdersList.map((order) => {
                  const canon = toCanonicalStatus(order.status);
                  const isAssigned = canon === 'ASSIGNED_TO_COURIER';
                  const isAccepted = canon === 'COURIER_ACCEPTED' || canon === 'COURIER_GOING_TO_STORE';
                  const isAtStore = canon === 'COURIER_ARRIVED_AT_STORE';
                  const isPickedUp = canon === 'PICKUP_CONFIRMED' || canon === 'PICKED_UP';
                  const isInTransit = canon === 'OUT_FOR_DELIVERY' || canon === 'ON_THE_WAY' || canon === 'DELIVERING';
                  const isAtCustomer = (order.status || '').toUpperCase() === 'ARRIVED_AT_CUSTOMER' || (order.status || '').toUpperCase() === 'MIJOZ OLDIGA KELDIM';

                  return (
                    <div
                      key={order.id}
                      className={`p-4 rounded-3xl border transition-all space-y-3 shadow-xs ${
                        isInTransit
                          ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700/60'
                          : isAtStore
                          ? 'bg-orange-50/60 dark:bg-orange-950/20 border-orange-300 dark:border-orange-700/60'
                          : isPickedUp
                          ? 'bg-teal-50/60 dark:bg-teal-950/20 border-teal-300 dark:border-teal-700/60'
                          : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                            #{order.order_number || order.orderNumber || order.id.slice(0, 8)}
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {order.created_at ? new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                          </div>
                        </div>

                        <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black ${
                          isAtStore
                            ? 'bg-orange-100 dark:bg-orange-950 text-orange-900 dark:text-orange-300'
                            : isPickedUp
                            ? 'bg-teal-100 dark:bg-teal-950 text-teal-900 dark:text-teal-300'
                            : isInTransit
                            ? 'bg-purple-100 dark:bg-purple-950 text-purple-900 dark:text-purple-300'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300'
                        }`}>
                          {isAtStore ? 'Do‘konga yetib keldi' : isPickedUp ? 'Kuryerga topshirildi' : order.status}
                        </span>
                      </div>

                      {/* Customer info and address */}
                      <div className="space-y-1.5 text-xs text-stone-700 dark:text-stone-300 pt-1 border-t border-stone-100 dark:border-stone-700/60">
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{order.customer_name || order.customerName || 'Mijoz'}</span>
                          {order.customer_phone && (
                            <a
                              href={`tel:${order.customer_phone}`}
                              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{order.customer_phone}</span>
                            </a>
                          )}
                        </div>
                        <div className="flex items-start gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                          <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                          <span className="leading-snug">
                            {order.customerAddress || order.deliveryAddress?.address || 'Chirchiq shahar'}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-stone-900 dark:text-stone-100 pt-1">
                          Summa: {(order.total || 0).toLocaleString()} so‘m
                        </div>
                      </div>

                      {/* Full State Machine Step Progression */}
                      <div className="pt-2 flex flex-col gap-2">
                        {/* Step 1: Accept Order if only assigned */}
                        {isAssigned && (
                          <button
                            onClick={() => handleStartDelivery(order)}
                            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black active:scale-95 transition-all shadow-xs"
                          >
                            Qabul qilish
                          </button>
                        )}

                        {/* Step 2: Arrive at store */}
                        {(isAccepted || isAssigned) && (
                          <button
                            onClick={() => handleArriveStore(order)}
                            className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-stone-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>📍 Do‘konga yetib keldim</span>
                          </button>
                        )}

                        {/* Step 3: Pick up order at store */}
                        {isAtStore && (
                          <button
                            onClick={() => handlePickUp(order)}
                            className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>📦 Buyurtmani oldim</span>
                          </button>
                        )}

                        {/* Step 4: Start delivering (Turn ON GPS) */}
                        {isPickedUp && (
                          <button
                            onClick={() => handleStartDelivery(order)}
                            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>🚚 Yetkazib berishni boshlash (GPS)</span>
                          </button>
                        )}

                        {/* Step 5: Arrive at customer */}
                        {isInTransit && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleArriveCustomer(order)}
                              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>📍 Mijoz oldiga keldim</span>
                            </button>

                            <button
                              onClick={() => handleMarkDelivered(order)}
                              className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>✅ Yetkazildi</span>
                            </button>
                          </div>
                        )}

                        {/* Step 6: Final Delivered when at customer */}
                        {isAtCustomer && (
                          <button
                            onClick={() => handleMarkDelivered(order)}
                            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>✅ Mijozga topshirdim (Yetkazildi)</span>
                          </button>
                        )}

                        {/* Navigation Shortcut button */}
                        <div className="flex gap-2 pt-1">
                          <a
                            href={`https://yandex.com/maps/?rtext=~${order.delivery_latitude || 41.47127},${order.delivery_longitude || 69.57564}&rtt=auto`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 py-2 px-3 rounded-xl bg-stone-100 dark:bg-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold flex items-center justify-center gap-1 transition-all"
                          >
                            <Compass className="w-3.5 h-3.5 text-red-600" />
                            <span>Yandex Xarita</span>
                          </a>

                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${order.delivery_latitude || 41.47127},${order.delivery_longitude || 69.57564}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 py-2 px-3 rounded-xl bg-stone-100 dark:bg-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold flex items-center justify-center gap-1 transition-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                            <span>Google Maps</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 2. TAB: GPS MAP */}
        {currentSubTab === 'map' && (
          <div className="space-y-4">
            {/* Map Card */}
            <div className="bg-white dark:bg-stone-800 rounded-3xl p-4 border border-stone-200 dark:border-stone-700 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold">
                    <Compass className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                      GPS Jonli Xarita
                    </h3>
                    <p className="text-[10px] text-stone-500">
                      {isGpsActive ? '🟢 GPS faol (jonli uzatish)' : '⚪ GPS kutilmoqda'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const cLat = currentCoords?.latitude || selectedCourier?.currentLatitude || 41.47127;
                    const cLon = currentCoords?.longitude || selectedCourier?.currentLongitude || 69.57564;
                    if (fullMapRef.current) {
                      fullMapRef.current.setView([cLat, cLon], 15, { animate: true });
                    }
                  }}
                  className="px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-stone-700 hover:bg-stone-200 text-stone-700 dark:text-stone-300 text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                  title="Mening joylashuvimga qaratish"
                >
                  <Navigation className="w-3.5 h-3.5 text-blue-600" />
                  <span>Joylashuvim</span>
                </button>
              </div>

              {gpsError && (
                <div className="p-2.5 bg-red-100 text-red-900 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{gpsError}</span>
                </div>
              )}

              {/* Full Interactive Map Container */}
              <div className="relative h-72 sm:h-80 rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-700 bg-stone-100 shadow-inner">
                <div ref={fullMapContainerRef} className="w-full h-full z-10" />
              </div>

              {/* GPS Telemetry Pills */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2 bg-stone-50 dark:bg-stone-700 rounded-xl border border-stone-200 dark:border-stone-700">
                  <span className="text-[10px] text-stone-400 block font-bold">Tezlik</span>
                  <span className="font-mono font-black text-stone-900 dark:text-stone-100">
                    {currentCoords?.speed || 0} km/s
                  </span>
                </div>
                <div className="p-2 bg-stone-50 dark:bg-stone-700 rounded-xl border border-stone-200 dark:border-stone-700">
                  <span className="text-[10px] text-stone-400 block font-bold">Aniqlik</span>
                  <span className="font-mono font-black text-stone-900 dark:text-stone-100">
                    ±{currentCoords?.accuracy ? Math.round(currentCoords.accuracy) : 10} m
                  </span>
                </div>
                <div className="p-2 bg-stone-50 dark:bg-stone-700 rounded-xl border border-stone-200 dark:border-stone-700">
                  <span className="text-[10px] text-stone-400 block font-bold">Signal</span>
                  <span className="font-mono font-black text-emerald-600">
                    {pingsSent > 0 ? `${pingsSent} ta ping` : 'Faol'}
                  </span>
                </div>
              </div>

              {/* External Navigation Shortcuts */}
              {activeOrdersList.length > 0 && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <a
                    href={`https://yandex.com/maps/?rtext=~${activeOrdersList[0].delivery_latitude || 41.47127},${activeOrdersList[0].delivery_longitude || 69.57564}&rtt=auto`}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Yandex Navigatsiya</span>
                  </a>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${activeOrdersList[0].delivery_latitude || 41.47127},${activeOrdersList[0].delivery_longitude || 69.57564}`}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>Google Maps</span>
                  </a>
                </div>
              )}
            </div>

            {/* Orders Along the Route */}
            <div className="space-y-3">
              <h4 className="font-heading font-black text-xs text-stone-500 uppercase tracking-wider px-1">
                Marshrutdagi Buyurtmalar ({activeOrdersList.length})
              </h4>

              {activeOrdersList.length === 0 ? (
                <div className="p-6 text-center bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 space-y-2">
                  <div className="w-10 h-10 rounded-2xl bg-stone-100 dark:bg-stone-700 text-stone-400 flex items-center justify-center mx-auto text-lg">
                    🗺️
                  </div>
                  <p className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Aktiv buyurtmalar yo‘q
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Yangi buyurtmalarni qabul qilish uchun "Hovuz" bo‘limiga o‘ting yoki admin tayinlashini kuting.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCurrentSubTab('available')}
                    className="mt-2 px-3 py-1.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs cursor-pointer active:scale-95"
                  >
                    Hovuzga o‘tish ({availableOrders.length})
                  </button>
                </div>
              ) : (
                activeOrdersList.map((order) => {
                  return (
                    <div
                      key={order.id}
                      className="p-4 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-xs text-stone-900 dark:text-stone-100">
                          #{order.order_number || order.orderNumber || order.id.slice(0, 8)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800">
                          {order.status}
                        </span>
                      </div>
                      <div className="text-xs text-stone-600 dark:text-stone-300 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                        <span>{order.customerAddress || order.deliveryAddress?.address || 'Yetkazish manzili'}</span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        {order.customer_phone && (
                          <a
                            href={`tel:${order.customer_phone}`}
                            className="flex-1 py-2 bg-stone-100 dark:bg-stone-700 hover:bg-stone-200 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1 active:scale-95"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Qo‘ng‘iroq</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleMarkDelivered(order)}
                          className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Yetkazildi</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 3. TAB: AVAILABLE ORDERS IN POOL */}
        {currentSubTab === 'available' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <Radio className="w-4 h-4 text-amber-500 animate-pulse" />
                  <span>Kutayotgan Buyurtmalar Hovuzi ({availableOrders.length})</span>
                </h3>
                <p className="text-[10px] text-stone-500 dark:text-stone-400">
                  Yetkazishga tayyor, erkin olinadigan buyurtmalar
                </p>
              </div>

              <button
                onClick={fetchAvailableOrders}
                className="px-2.5 py-1.5 bg-stone-100 dark:bg-stone-700 hover:bg-stone-200 dark:hover:bg-stone-600 rounded-xl text-xs font-bold text-stone-700 dark:text-stone-200 flex items-center gap-1 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Yangilash</span>
              </button>
            </div>

            {!isOnline && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Siz hozir <b>Oflayn</b>siz. Buyurtma qabul qilish uchun yuqoridagi statusni <b>Online</b>ga o‘tkazing.
                </span>
              </div>
            )}

            {availableOrders.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-500 flex items-center justify-center mx-auto text-2xl border border-amber-200/50">
                  🛵
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Hozircha hovuzda yangi buyurtmalar yo‘q
                  </p>
                  <p className="text-[11px] text-stone-400 max-w-xs mx-auto leading-relaxed">
                    Barcha buyurtmalar kuryerlar tomonidan qabul qilingan yoki operatorlar tasdiqlamoqda. Yangi buyurtma kelishi bilan real-vaqtda signal chalinadi.
                  </p>
                </div>
                <button
                  onClick={fetchAvailableOrders}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 rounded-xl text-xs font-black transition-all active:scale-95 inline-flex items-center gap-1.5 shadow-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Qayta tekshirish</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {availableOrders.map((order) => {
                  const itemsCount =
                    order.items?.reduce((sum: number, it: any) => sum + (it.quantity || 1), 0) ||
                    (order as any).products?.length ||
                    1;
                  const isBeingClaimed = isClaiming === order.id;

                  return (
                    <div
                      key={order.id}
                      className="p-4 rounded-3xl bg-white dark:bg-stone-800 border-2 border-amber-400/40 dark:border-amber-600/40 shadow-sm space-y-3 relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                              #{order.order_number || order.orderNumber || order.id.slice(0, 8)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                              Erkin / Tayyor
                            </span>
                          </div>
                          <div className="text-[10px] text-stone-400 mt-0.5">
                            {order.created_at
                              ? new Date(order.created_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Yangi'}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-heading font-black text-sm text-amber-600 dark:text-amber-400">
                            {(order.total || 0).toLocaleString()} so‘m
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {order.payment_method || (order as any).paymentMethod || 'Naqd'}
                          </div>
                        </div>
                      </div>

                      {/* Items & Address info */}
                      <div className="p-3 bg-stone-50 dark:bg-stone-900/60 rounded-2xl space-y-2 text-xs">
                        <div className="flex items-start gap-2 text-stone-700 dark:text-stone-300">
                          <MapPin className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">Yetkazish manzili:</div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                              {order.customerAddress ||
                                (order as any).deliveryAddress?.address ||
                                'Chirchiq shahar'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200/60 dark:border-stone-800">
                          <span className="flex items-center gap-1 font-medium">
                            <Package className="w-3.5 h-3.5 text-stone-400" />
                            <span>Tarkib: {itemsCount} ta mahsulot</span>
                          </span>
                          <span>Mijoz: {order.customer_name || order.customerName || 'Mijoz'}</span>
                        </div>
                      </div>

                      {/* Claim Action Button */}
                      <button
                        onClick={() => handleClaimOrder(order.id)}
                        disabled={isBeingClaimed}
                        className={`w-full py-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md ${
                          isBeingClaimed
                            ? 'bg-stone-300 dark:bg-stone-700 text-stone-500 cursor-not-allowed'
                            : 'bg-amber-500 hover:bg-amber-600 text-stone-950 font-black'
                        }`}
                      >
                        {isBeingClaimed ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin text-stone-950" />
                            <span>Biriktirilmoqda...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 text-stone-950 stroke-[3]" />
                            <span>Buyurtmani Qabul Qilish (Biriktirish)</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. TAB: HISTORY */}
        {currentSubTab === 'history' && (
          <div className="space-y-3">
            <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
              Yetkazilgan Buyurtmalar Tarixi ({deliveredOrdersList.length})
            </h3>

            {deliveredOrdersList.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 space-y-2">
                <p className="text-xs text-stone-400">Hozircha yetkazilgan buyurtmalar mavjud emas</p>
              </div>
            ) : (
              deliveredOrdersList.map((order) => (
                <div
                  key={order.id}
                  className="p-3.5 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs flex items-center justify-between"
                >
                  <div>
                    <div className="font-black text-xs text-stone-900 dark:text-stone-100">
                      #{order.order_number || order.orderNumber || order.id.slice(0, 8)}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {order.customerAddress || order.deliveryAddress?.address || 'Chirchiq'}
                    </div>
                    <div className="text-[10px] text-emerald-600 font-bold mt-0.5">
                      +{(order.total || 0).toLocaleString()} so‘m
                    </div>
                  </div>

                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                    Yetkazildi
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* 3. TAB: STATISTICS */}
        {currentSubTab === 'stats' && (
          <div className="space-y-4">
            <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
              Shaxsiy Ko‘rsatkichlar & Daromad
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs">
                <div className="text-[11px] text-stone-400 font-bold">Bugun Yetkazilgan</div>
                <div className="text-2xl font-black text-stone-900 dark:text-stone-100 mt-1">
                  {courierStats?.today?.delivered || 0} ta
                </div>
                <div className="text-[10px] text-emerald-600 font-bold mt-1">
                  Bugungi daromad: {(courierStats?.today?.total_earnings || 0).toLocaleString()} so‘m
                </div>
              </div>

              <div className="p-4 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs">
                <div className="text-[11px] text-stone-400 font-bold">O‘rtacha Vaqt</div>
                <div className="text-2xl font-black text-stone-900 dark:text-stone-100 mt-1">
                  {courierStats?.today?.avgDeliveryMinutes || 18} daqiqa
                </div>
                <div className="text-[10px] text-stone-500 mt-1">
                  Chirchiq bo‘yicha tezkor
                </div>
              </div>

              <div className="p-4 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs">
                <div className="text-[11px] text-stone-400 font-bold">Mijozlar Bahosi</div>
                <div className="text-2xl font-black text-amber-500 flex items-center gap-1 mt-1">
                  <Star className="w-5 h-5 fill-amber-400" />
                  <span>{courierStats?.rating || selectedCourier?.rating || 5.0}</span>
                </div>
                <div className="text-[10px] text-stone-400 mt-1">
                  {courierStats?.totalRatings || 28} ta baho
                </div>
              </div>

              <div className="p-4 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 shadow-xs">
                <div className="text-[11px] text-stone-400 font-bold">Jami Yetkazilgan</div>
                <div className="text-2xl font-black text-stone-900 dark:text-stone-100 mt-1">
                  {courierStats?.totalDelivered || selectedCourier?.statistics?.totalDelivered || deliveredOrdersList.length} ta
                </div>
                <div className="text-[10px] text-purple-600 font-bold mt-1">
                  Muvaffaqiyatli topshirildi
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. TAB: PROFILE & VEHICLE */}
        {currentSubTab === 'profile' && selectedCourier && (
          <div className="space-y-4">
            <h3 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
              Kuryer & Transport Ma’lumotlari
            </h3>

            <div className="p-4 bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-xs space-y-3">
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">To‘liq Ism:</span>
                <span className="font-bold">{selectedCourier.fullName}</span>
              </div>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Telefon:</span>
                <span className="font-mono font-bold">{selectedCourier.phoneNumber}</span>
              </div>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Telegram:</span>
                <span className="font-bold text-blue-500">@{selectedCourier.telegramUsername || 'kuryer'}</span>
              </div>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Filial:</span>
                <span className="font-bold">{selectedCourier.branch || 'Chirchiq Bosh Filial'}</span>
              </div>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Holat:</span>
                <span className="font-bold text-emerald-600">Tasdiqlangan va Faol</span>
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-xs space-y-3">
              <span className="text-xs font-heading font-black text-stone-900 dark:text-stone-100 block">
                Transport Vositalari
              </span>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Turi / Modeli:</span>
                <span className="font-bold">
                  {selectedCourier.vehicle?.vehicle_brand} {selectedCourier.vehicle?.vehicle_model}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs pb-2 border-b border-stone-100 dark:border-stone-700">
                <span className="text-stone-400">Davlat Raqami:</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {selectedCourier.vehicle?.vehicle_plate_number || 'Yo‘q'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-stone-400">Rangi:</span>
                <span className="font-bold">{selectedCourier.vehicle?.vehicle_color || 'Oq'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* INCOMING OFFER MODAL WITH COUNTDOWN */}
      {activeOfferModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-800 rounded-3xl border border-amber-400 dark:border-amber-600 shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150 p-6 space-y-4 text-center">
            <div className="w-16 h-16 rounded-3xl bg-amber-500 text-stone-950 flex items-center justify-center text-3xl font-black mx-auto shadow-lg animate-bounce">
              🛵
            </div>

            <div>
              <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 text-xs font-black uppercase tracking-wider">
                Yangi Buyurtma Taklifi
              </span>
              <h3 className="font-heading font-black text-lg text-stone-900 dark:text-stone-100 mt-2">
                #{activeOfferModal.order?.order_number || activeOfferModal.order_id}
              </h3>
            </div>

            {/* Countdown circular / pill */}
            <div className="flex items-center justify-center gap-2">
              <Clock className="w-4 h-4 text-red-500 animate-spin" />
              <span className="font-mono font-black text-base text-red-500">
                {offerCountdown} soniya qoldi
              </span>
            </div>

            <div className="bg-stone-50 dark:bg-stone-850 p-3 rounded-2xl text-xs space-y-1.5 text-left border border-stone-200 dark:border-stone-700">
              <div className="flex justify-between">
                <span className="text-stone-400">Mijoz:</span>
                <span className="font-bold">{activeOfferModal.order?.customer_name || 'Mijoz'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Manzil:</span>
                <span className="font-bold truncate max-w-[180px]">
                  {activeOfferModal.order?.customerAddress || 'Chirchiq'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Summa:</span>
                <span className="font-bold text-amber-600">
                  {(activeOfferModal.order?.total || 0).toLocaleString()} so‘m
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowRejectModal(true)}
                className="flex-1 py-3 bg-stone-100 dark:bg-stone-700 hover:bg-stone-200 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1"
              >
                <X className="w-4 h-4 text-red-500" />
                <span>Rad etish</span>
              </button>

              <button
                onClick={() => handleAcceptOffer(activeOfferModal)}
                className="flex-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Qabul qilish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT OFFER REASON MODAL */}
      {showRejectModal && (
        <div className="fixed inset-0 z-60 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-2xl w-full max-w-sm overflow-hidden p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <h4 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
              Rad etish sababini tanlang
            </h4>

            <div className="space-y-2">
              {[
                'Juda uzoq',
                'Hozir bandman',
                'Transport muammosi',
                'Ish vaqti tugadi',
                'Boshqa sabab',
              ].map((reason) => (
                <button
                  key={reason}
                  onClick={() => setSelectedRejectReason(reason)}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold text-left border transition-all ${
                    selectedRejectReason === reason
                      ? 'bg-amber-500 text-stone-950 border-amber-500 font-black'
                      : 'bg-stone-50 dark:bg-stone-850 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>

            {selectedRejectReason === 'Boshqa sabab' && (
              <textarea
                placeholder="Sababni batafsil yozing..."
                value={rejectComment}
                onChange={(e) => setRejectComment(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs"
                rows={2}
              />
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowRejectModal(false)}
                className="flex-1 py-2.5 bg-stone-100 dark:bg-stone-700 text-xs font-bold rounded-xl"
              >
                Orqaga
              </button>
              <button
                onClick={handleRejectOffer}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-black rounded-xl shadow-md"
              >
                Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
