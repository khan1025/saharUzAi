import React, { useState, useEffect, useRef } from 'react';
import {
  Truck,
  MapPin,
  Phone,
  Navigation,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle,
  User,
  ShieldCheck,
  ShieldAlert,
  Search,
  Filter,
  Plus,
  Compass,
  Star,
  ExternalLink,
  ChevronRight,
  Eye,
  Car,
  Activity,
  Layers,
  Map as MapIcon,
  List,
  Loader2,
  X,
  Check,
  Sparkles,
  UserCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Courier, Order, VehicleType } from '../../types';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

export interface CustomerSearchResult {
  id: string;
  telegramUserId: string;
  telegramUsername: string;
  fullName: string;
  phone: string;
  avatarUrl?: string;
  isAlreadyCourier?: boolean;
  existingCourierId?: string;
}

interface AdminCouriersTabProps {
  onAssignToOrder?: (order: Order) => void;
}

export const AdminCouriersTab: React.FC<AdminCouriersTabProps> = () => {
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  // Modal states
  const [selectedCourierModal, setSelectedCourierModal] = useState<Courier | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'warning' } | null>(null);

  // New courier form state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(null);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState<CustomerSearchResult[]>([]);
  const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
  const [customerSearchError, setCustomerSearchError] = useState<string | null>(null);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [hasCustomerSearched, setHasCustomerSearched] = useState(false);

  const [newTgId, setNewTgId] = useState('');
  const [newTgUsername, setNewTgUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('+998 ');
  const [newVehicleType, setNewVehicleType] = useState<VehicleType>('CAR');
  const [newBrand, setNewBrand] = useState('Chevrolet');
  const [newModel, setNewModel] = useState('Cobalt');
  const [newPlate, setNewPlate] = useState('');
  const [newColor, setNewColor] = useState('Oq');

  const customerSearchRef = useRef<HTMLDivElement | null>(null);

  // Leaflet map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const wsRef = useRef<WebSocket | null>(null);

  const showToast = (text: string, type: 'success' | 'warning' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchCouriers = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/couriers');
      const data = await res.json();
      if (data.success && Array.isArray(data.couriers)) {
        setCouriers(data.couriers);
      } else {
        const local = db.getCouriers();
        if (local && local.length > 0) {
          setCouriers(local);
        }
      }
    } catch (err) {
      console.warn('[AdminCouriersTab] Error fetching couriers:', err);
      const local = db.getCouriers();
      if (local && local.length > 0) {
        setCouriers(local);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCouriers();
  }, []);

  // WebSocket Live Real-Time Courier Sync
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/tracking`;

    let ws: WebSocket | null = null;
    let timer: any = null;

    const connect = () => {
      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'subscribe_admin' }));
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'courier_location_ping') {
              setCouriers((prev) =>
                prev.map((c) => {
                  if (c.id === msg.courierId) {
                    return {
                      ...c,
                      currentLatitude: msg.latitude,
                      currentLongitude: msg.longitude,
                      lastLocationAt: msg.timestamp || new Date().toISOString(),
                    };
                  }
                  return c;
                })
              );
            } else if (
              msg.type === 'order_status_updated' ||
              msg.type === 'order_assigned' ||
              msg.type === 'courier_status_changed'
            ) {
              fetchCouriers();
            }
          } catch {}
        };

        ws.onclose = () => {
          timer = setTimeout(connect, 3000);
        };
      } catch {}
    };

    connect();

    return () => {
      if (timer) clearTimeout(timer);
      if (ws) ws.close();
    };
  }, []);

  // Setup Leaflet Map when viewMode === 'map'
  useEffect(() => {
    if (viewMode !== 'map' || !mapContainerRef.current) return;

    if (!leafletMapRef.current) {
      const canonicalHubLat = 41.47127;
      const canonicalHubLon = 69.57564;

      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
      }).setView([canonicalHubLat, canonicalHubLon], 13);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(map);

      // Hub Marker (SAHAR.UZ Chirchiq)
      const hubIcon = L.divIcon({
        className: 'sahar-hub-marker',
        html: `
          <div style="background-color:#EF4444; color:white; width:34px; height:34px; border-radius:12px; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 6px 14px rgba(239,68,68,0.5); font-size:16px; font-weight:900;">
            🏢
          </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      L.marker([canonicalHubLat, canonicalHubLon], { icon: hubIcon })
        .addTo(map)
        .bindPopup(`<b>SAHAR.UZ Chirchiq Bosh Filiali</b><br/>Navoiy ko‘chasi, 28`);

      leafletMapRef.current = map;
    }

    const map = leafletMapRef.current;
    if (!map) return;

    // Update courier markers
    couriers.forEach((courier) => {
      const lat = courier.currentLatitude || courier.latitude;
      const lon = courier.currentLongitude || courier.longitude;
      if (!lat || !lon) return;

      const isOnline = (courier.status || '').toUpperCase() === 'ONLINE' || (courier.status || '').toUpperCase() === 'AVAILABLE';
      const isBusy = (courier.status || '').toUpperCase() === 'BUSY' || (courier.status || '').toUpperCase() === 'DELIVERING';
      const markerColor = isBusy ? '#F59E0B' : isOnline ? '#10B981' : '#6B7280';
      const emoji = courier.vehicle?.vehicle_type === 'MOTORCYCLE' ? '🏍️' : courier.vehicle?.vehicle_type === 'SCOOTER' ? '🛵' : '🚗';

      const courierIcon = L.divIcon({
        className: `courier-marker-${courier.id}`,
        html: `
          <div style="background-color:${markerColor}; color:white; width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 6px 14px ${markerColor}60; font-size:16px;">
            ${emoji}
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const popupHtml = `
        <div style="font-family:sans-serif; min-width:180px;">
          <h4 style="margin:0 0 4px 0; font-size:14px; font-weight:bold;">${courier.fullName}</h4>
          <p style="margin:0 0 4px 0; font-size:12px; color:#4B5563;">📞 ${courier.phoneNumber}</p>
          <p style="margin:0 0 4px 0; font-size:12px;"><b>Status:</b> ${courier.status}</p>
          <p style="margin:0 0 4px 0; font-size:11px; color:#6B7280;">Transport: ${courier.vehicle?.vehicle_model || 'Mashina'} (${courier.vehicle?.vehicle_plate_number || 'Raqamsiz'})</p>
          <p style="margin:0; font-size:10px; color:#9CA3AF;">Oxirgi GPS: ${courier.lastLocationAt ? new Date(courier.lastLocationAt).toLocaleTimeString() : 'Noma’lum'}</p>
        </div>
      `;

      if (markersRef.current[courier.id]) {
        markersRef.current[courier.id].setLatLng([lat, lon]);
        markersRef.current[courier.id].setPopupContent(popupHtml);
      } else {
        const marker = L.marker([lat, lon], { icon: courierIcon }).addTo(map).bindPopup(popupHtml);
        markersRef.current[courier.id] = marker;
      }
    });
  }, [viewMode, couriers]);

  // Actions
  const handleApprove = async (courierId: string) => {
    try {
      const res = await fetch(`/api/couriers/${courierId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: 'admin-super' }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Kuryer tasdiqlandi va faollashtirildi!', 'success');
        fetchCouriers();
        if (selectedCourierModal?.id === courierId) {
          setSelectedCourierModal({ ...selectedCourierModal, verification_status: 'ACTIVE', status: 'ONLINE' });
        }
      } else {
        showToast(data.error || 'Xatolik', 'warning');
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  const handleSuspend = async (courierId: string) => {
    const reason = window.prompt('To‘xtatish sababini kiriting:', 'Qoidabuzarlik');
    if (!reason) return;

    try {
      const res = await fetch(`/api/couriers/${courierId}/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: 'admin-super', reason }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Kuryer to‘xtatildi', 'warning');
        fetchCouriers();
        if (selectedCourierModal?.id === courierId) {
          setSelectedCourierModal({ ...selectedCourierModal, verification_status: 'SUSPENDED', status: 'SUSPENDED' });
        }
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  const canManageCouriers = authService.isSuperAdmin() || authService.getAdminSession().isAuthenticated;

  const deleteCourierViaApi = async (courierId: string) => {
    const res = await fetch(`/api/couriers/${encodeURIComponent(courierId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...authService.getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        adminId: authService.getAdminSession().user?.id || 'admin-super',
        reason: 'Admin tomonidan kuryerlar ro‘yxatidan o‘chirildi',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Kuryerni o‘chirishda xatolik yuz berdi');
    }
    if (selectedCourierModal?.id === courierId) {
      setSelectedCourierModal(null);
    }
    setCouriers((prev) => prev.filter((c) => c.id !== courierId));
    fetchCouriers();
  };

  const handleDeleteCourier = async (courierId: string, courierName: string) => {
    const confirmed = window.confirm(
      `Haqiqatan ham kuryer "${courierName}"ni ro‘yxatdan o‘chirmoqchimisiz?\n\nAgar kuryer mijoz hisobiga ulangan bo‘lsa, mijoz hisobi saqlanadi va oddiy xaridor roliga qaytariladi.`
    );
    if (!confirmed) return;

    try {
      await deleteCourierViaApi(courierId);
      showToast('Kuryer muvaffaqiyatli o‘chirildi', 'success');
    } catch (e: any) {
      showToast(e.message || 'O‘chirishda xatolik yuz berdi', 'warning');
    }
  };

  // Customer autocomplete search with 400ms debounce
  useEffect(() => {
    const q = customerSearchQuery.trim();
    if (q.length < 2) {
      setCustomerSearchResults([]);
      setIsSearchingCustomer(false);
      setCustomerSearchError(null);
      setHasCustomerSearched(false);
      return;
    }

    setIsSearchingCustomer(true);
    setCustomerSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const token = authService.getAdminToken();
        const headers: Record<string, string> = {};
        if (token) headers['X-Admin-Token'] = token;
        const session = authService.getAdminSession();
        if (session.user?.telegram_id) {
          headers['x-telegram-user-id'] = String(session.user.telegram_id);
        }

        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(q)}`, {
          headers,
        });

        if (!res.ok) {
          throw new Error('Mijozlarni qidirishda texnik xatolik yuz berdi. Qayta urinib ko‘ring.');
        }

        const data = await res.json();
        if (data.success && Array.isArray(data.customers)) {
          setCustomerSearchResults(data.customers);
          setShowCustomerDropdown(true);
        } else {
          setCustomerSearchResults([]);
        }
      } catch (err: any) {
        setCustomerSearchError(err.message || 'Mijozlarni qidirishda texnik xatolik yuz berdi. Qayta urinib ko‘ring.');
      } finally {
        setIsSearchingCustomer(false);
        setHasCustomerSearched(true);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [customerSearchQuery]);

  // Click outside to dismiss dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerSearchRef.current && !customerSearchRef.current.contains(event.target as Node)) {
        setShowCustomerDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectCustomer = (customer: CustomerSearchResult) => {
    if (customer.isAlreadyCourier) {
      showToast('Bu mijoz allaqachon kuryer sifatida ro‘yxatdan o‘tgan!', 'warning');
      return;
    }

    setSelectedCustomerId(customer.id);
    setSelectedCustomer(customer);
    setShowCustomerDropdown(false);
    setCustomerSearchQuery(customer.telegramUsername ? `@${customer.telegramUsername}` : customer.fullName);

    // Auto-fill form fields from real customer data
    setNewTgId(customer.telegramUserId || '');
    setNewTgUsername(customer.telegramUsername || '');
    setNewName(customer.fullName || '');
    setNewPhone(customer.phone || '+998 ');

    showToast(`✓ Mijoz tanlandi: ${customer.fullName}`, 'success');
  };

  const handleClearSelectedCustomer = () => {
    setSelectedCustomerId(null);
    setSelectedCustomer(null);
    setCustomerSearchQuery('');
    setCustomerSearchResults([]);
    setShowCustomerDropdown(false);
    setHasCustomerSearched(false);
    setNewTgId('');
    setNewTgUsername('');
    setNewName('');
    setNewPhone('+998 ');
  };

  const handleRegisterNewCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTgId || !newName || !newPhone) {
      showToast('Barcha majburiy maydonlarni to‘ldiring', 'warning');
      return;
    }

    try {
      const res = await fetch('/api/courier/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomerId || undefined,
          telegramId: newTgId,
          telegramUserId: newTgId,
          telegramUsername: newTgUsername,
          fullName: newName,
          phoneNumber: newPhone,
          phone: newPhone,
          transportType: newVehicleType,
          brand: newBrand,
          model: newModel,
          plateNumber: newPlate,
          vehicle: {
            vehicle_type: newVehicleType,
            vehicle_brand: newBrand,
            vehicle_model: newModel,
            vehicle_plate_number: newPlate,
            vehicle_color: newColor,
          },
          branch: 'Chirchiq filiali',
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast('Yangi kuryer muvaffaqiyatli ro‘yxatga olindi!', 'success');
        setShowAddModal(false);
        handleClearSelectedCustomer();
        setNewPlate('');
        fetchCouriers();
      } else {
        showToast(data.error || 'Xatolik yuz berdi', 'warning');
      }
    } catch (e: any) {
      showToast(e.message, 'warning');
    }
  };

  // Filtered couriers
  const filtered = couriers.filter((c) => {
    const s = (c.status || '').toUpperCase();
    const matchesSearch =
      (c.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.phoneNumber || '').includes(searchQuery) ||
      (c.telegramUsername || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.vehicle?.vehicle_plate_number || '').toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'online') return s === 'ONLINE' || s === 'AVAILABLE';
    if (statusFilter === 'busy') return s === 'BUSY' || s === 'DELIVERING';
    if (statusFilter === 'offline') return s === 'OFFLINE';
    if (statusFilter === 'pending') return c.verification_status === 'PENDING_APPROVAL';
    if (statusFilter === 'suspended') return c.verification_status === 'SUSPENDED';
    return true;
  });

  // Aggregated Stats
  const totalCount = couriers.length;
  const onlineCount = couriers.filter((c) => (c.status || '').toUpperCase() === 'ONLINE' || (c.status || '').toUpperCase() === 'AVAILABLE').length;
  const busyCount = couriers.filter((c) => (c.status || '').toUpperCase() === 'BUSY' || (c.status || '').toUpperCase() === 'DELIVERING').length;
  const pendingCount = couriers.filter((c) => c.verification_status === 'PENDING_APPROVAL').length;
  const offlineCount = couriers.filter((c) => (c.status || '').toUpperCase() === 'OFFLINE').length;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-2xl shadow-xl border text-sm font-bold flex items-center gap-2 animate-in slide-in-from-top duration-200 ${
            toastMessage.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-amber-600 text-white border-amber-500'
          }`}
        >
          {toastMessage.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-heading font-black text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Truck className="w-6 h-6 text-amber-500" />
            <span>Kuryerlar Boshqaruvi</span>
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            SAHAR.UZ Chirchiq filiali jonli kuryerlar parki va GPS nazorat tizimi
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* View mode toggle */}
          <div className="flex bg-stone-100 dark:bg-stone-800 p-1 rounded-2xl border border-stone-200 dark:border-stone-700">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <List className="w-4 h-4" />
              <span>Ro‘yxat</span>
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span>Jonli Xarita</span>
            </button>
          </div>

          <button
            onClick={() => fetchCouriers()}
            className="p-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 transition-all"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-amber-500' : ''}`} />
          </button>

          <button
            onClick={() => {
              handleClearSelectedCustomer();
              setShowAddModal(true);
            }}
            className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs flex items-center gap-2 shadow-md transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Kuryer Qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div
          onClick={() => setStatusFilter('all')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-stone-900 text-white border-stone-900 shadow-md'
              : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700'
          }`}
        >
          <div className="text-[11px] font-bold opacity-75">Jami Kuryerlar</div>
          <div className="text-2xl font-black mt-1">{totalCount}</div>
        </div>

        <div
          onClick={() => setStatusFilter('online')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'online'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
          }`}
        >
          <div className="text-[11px] font-bold opacity-80 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Online / Bo‘sh
          </div>
          <div className="text-2xl font-black mt-1">{onlineCount}</div>
        </div>

        <div
          onClick={() => setStatusFilter('busy')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'busy'
              ? 'bg-amber-500 text-stone-950 border-amber-500 shadow-md'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300'
          }`}
        >
          <div className="text-[11px] font-bold opacity-80 flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" />
            Band (Yo‘lda)
          </div>
          <div className="text-2xl font-black mt-1">{busyCount}</div>
        </div>

        <div
          onClick={() => setStatusFilter('pending')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'pending'
              ? 'bg-blue-600 text-white border-blue-600 shadow-md'
              : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-300'
          }`}
        >
          <div className="text-[11px] font-bold opacity-80 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            Kutilmoqda
          </div>
          <div className="text-2xl font-black mt-1">{pendingCount}</div>
        </div>

        <div
          onClick={() => setStatusFilter('offline')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer col-span-2 sm:col-span-1 ${
            statusFilter === 'offline'
              ? 'bg-stone-600 text-white border-stone-600 shadow-md'
              : 'bg-stone-100 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-400'
          }`}
        >
          <div className="text-[11px] font-bold opacity-80">Offline</div>
          <div className="text-2xl font-black mt-1">{offlineCount}</div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            placeholder="Kuryer ismi, telefon yoki mashina raqami bo‘yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-amber-500 shadow-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-stone-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-300 focus:outline-hidden"
          >
            <option value="all">Barcha Statuslar</option>
            <option value="online">Faqat Online / Bo‘sh</option>
            <option value="busy">Faqat Band (Yo‘lda)</option>
            <option value="pending">Admin Tasdiqlashi Kutilmoqda</option>
            <option value="offline">Offline</option>
            <option value="suspended">To‘xtatilgan (Blok)</option>
          </select>
        </div>
      </div>

      {/* Main View Area: Either Leaflet Map or Grid/Table */}
      {viewMode === 'map' ? (
        <div className="bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
              <span className="text-xs font-heading font-black uppercase text-stone-700 dark:text-stone-300">
                Jonli Kuryerlar Parki Xaritasi (Chirchiq)
              </span>
            </div>
            <div className="text-[11px] text-stone-500 flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Online
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Band
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-stone-400" /> Offline
              </span>
            </div>
          </div>

          <div className="h-[480px] w-full rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-700 relative">
            <div ref={mapContainerRef} className="w-full h-full z-10" />
          </div>
        </div>
      ) : (
        /* Couriers Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.length === 0 ? (
            <div className="col-span-full py-12 text-center text-stone-400 text-xs">
              Kuryerlar topilmadi
            </div>
          ) : (
            filtered.map((courier) => {
              const s = (courier.status || '').toUpperCase();
              const isOnline = s === 'ONLINE' || s === 'AVAILABLE';
              const isBusy = s === 'BUSY' || s === 'DELIVERING';
              const isPending = courier.verification_status === 'PENDING_APPROVAL';
              const isSuspended = courier.verification_status === 'SUSPENDED';

              return (
                <SwipeToDelete
                  key={courier.id}
                  itemId={courier.id}
                  scope="admin-couriers"
                  disabled={!canManageCouriers}
                  confirmRequired
                  confirmTitle="Kuryerni o‘chirish"
                  confirmMessage={`"${courier.fullName}" kuryerini ro‘yxatdan o‘chirmoqchimisiz? Mijoz hisobi mavjud bo‘lsa saqlanib qoladi.`}
                  confirmLabel="O‘chirish"
                  deleteLabel="O‘chirish"
                  successMessage={`"${courier.fullName}" o‘chirildi`}
                  roundedClassName="rounded-3xl"
                  onDelete={() => deleteCourierViaApi(courier.id)}
                >
                  <div className="p-4 bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-xs hover:border-amber-400 dark:hover:border-amber-600 transition-all flex flex-col justify-between space-y-4 h-full">
                  <div className="space-y-3">
                    {/* Header info */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 flex items-center justify-center text-xl shadow-xs shrink-0">
                          {courier.vehicle?.vehicle_type === 'MOTORCYCLE' ? '🏍️' : courier.vehicle?.vehicle_type === 'SCOOTER' ? '🛵' : '🚗'}
                        </div>
                        <div>
                          <h4 className="font-heading font-black text-sm text-stone-900 dark:text-stone-100">
                            {courier.fullName}
                          </h4>
                          <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1">
                            <span>@{courier.telegramUsername || courier.telegram_username || 'tg'}</span>
                            <span>•</span>
                            <span className="font-mono text-[10px]">ID: {courier.telegramId}</span>
                          </div>
                        </div>
                      </div>

                      {/* Status badge */}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                          isPending
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                            : isSuspended
                            ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300'
                            : isBusy
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : isOnline
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-stone-100 dark:bg-stone-700 text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {isPending
                          ? 'Kutilmoqda'
                          : isSuspended
                          ? 'Bloklangan'
                          : isBusy
                          ? 'Band (Yo‘lda)'
                          : isOnline
                          ? 'Online'
                          : 'Offline'}
                      </span>
                    </div>

                    {/* Transport & Stats Details */}
                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-stone-50 dark:bg-stone-850 p-2.5 rounded-2xl border border-stone-100 dark:border-stone-750">
                      <div>
                        <div className="text-stone-400 text-[10px]">Transport</div>
                        <div className="font-bold text-stone-800 dark:text-stone-200 truncate">
                          {courier.vehicle?.vehicle_model || 'Chevrolet Cobalt'}
                        </div>
                        <div className="text-[10px] text-stone-500 font-mono">
                          {courier.vehicle?.vehicle_plate_number || '01 A 000 AA'}
                        </div>
                      </div>

                      <div>
                        <div className="text-stone-400 text-[10px]">Ko‘rsatkichlar</div>
                        <div className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1">
                          <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          <span>{courier.rating || 5.0}</span>
                          <span className="text-[10px] text-stone-400">({courier.rating_count || 0})</span>
                        </div>
                        <div className="text-[10px] text-stone-500">
                          {courier.statistics?.totalDelivered || 0} ta yetkazilgan
                        </div>
                      </div>
                    </div>

                    {/* Phone & Location info */}
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center justify-between px-1">
                      <a
                        href={`tel:${courier.phoneNumber}`}
                        className="hover:text-amber-500 flex items-center gap-1 font-semibold"
                      >
                        <Phone className="w-3 h-3 text-stone-400" />
                        <span>{courier.phoneNumber}</span>
                      </a>
                      <span className="text-[10px] text-stone-400">
                        GPS: {courier.lastLocationAt ? new Date(courier.lastLocationAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Yo‘q'}
                      </span>
                    </div>
                  </div>

                  {/* Actions buttons */}
                  <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-700/60">
                    <button
                      onClick={() => setSelectedCourierModal(courier)}
                      className="flex-1 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-700 dark:hover:bg-stone-650 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Profil & Tarix</span>
                    </button>

                    {isPending ? (
                      <button
                        onClick={() => handleApprove(courier.id)}
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1 shadow-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Tasdiqlash</span>
                      </button>
                    ) : isSuspended ? (
                      <button
                        onClick={() => handleApprove(courier.id)}
                        className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1 shadow-xs"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Tiklash</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleSuspend(courier.id)}
                        className="p-2 hover:bg-red-50 text-stone-400 hover:text-red-600 rounded-xl transition-all"
                        title="Kuryerni to‘xtatish"
                      >
                        <ShieldAlert className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteCourier(courier.id, courier.fullName)}
                      className="p-2 hover:bg-red-50 text-stone-400 hover:text-red-600 rounded-xl transition-all"
                      title="Kuryerni ro‘yxatdan o‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                </SwipeToDelete>
              );
            })
          )}
        </div>
      )}

      {/* Add New Courier Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-stone-200 bg-stone-50/80 flex items-center justify-between">
              <h3 className="font-heading font-black text-base text-stone-900 flex items-center gap-2">
                <Truck className="w-5 h-5 text-amber-500" />
                <span>Yangi Kuryer Qo‘shish</span>
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-full bg-stone-200/80 text-stone-600 flex items-center justify-center font-bold hover:bg-stone-300 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRegisterNewCourier} className="p-6 space-y-4 bg-white max-h-[85vh] overflow-y-auto">
              {/* Customer Autocomplete Search / Selected Customer Banner */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-stone-800 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Mijoz qidiruvi va Auto-fill (Telegram Username / ID / Telefon / Ism)</span>
                  </label>
                  {selectedCustomer && (
                    <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                      <UserCheck className="w-3 h-3" />
                      <span>Mijoz tanlangan</span>
                    </span>
                  )}
                </div>

                {selectedCustomer ? (
                  /* Selected Customer Card with Change/Clear option */
                  <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 flex items-center justify-between shadow-2xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-amber-500 text-stone-950 font-black flex items-center justify-center text-sm shadow-xs shrink-0 overflow-hidden">
                        {selectedCustomer.avatarUrl ? (
                          <img src={selectedCustomer.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          (selectedCustomer.fullName || 'M').charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-stone-900 truncate">{selectedCustomer.fullName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900 text-[10px] font-bold">
                            SAHAR.UZ Baza
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-600 font-medium mt-0.5">
                          {selectedCustomer.telegramUsername && (
                            <span className="font-mono text-amber-800">@{selectedCustomer.telegramUsername}</span>
                          )}
                          {selectedCustomer.phone && <span>📱 {selectedCustomer.phone}</span>}
                          {selectedCustomer.telegramUserId && (
                            <span className="font-mono text-stone-500">🆔 {selectedCustomer.telegramUserId}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleClearSelectedCustomer}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-bold transition-all flex items-center gap-1 shrink-0 ml-2 shadow-2xs"
                    >
                      <X className="w-3.5 h-3.5 text-stone-500" />
                      <span>O‘zgartirish</span>
                    </button>
                  </div>
                ) : (
                  /* Live Search Input with Dropdown */
                  <div className="relative" ref={customerSearchRef}>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                        {isSearchingCustomer ? (
                          <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />
                        ) : (
                          <Search className="w-4 h-4 text-stone-400" />
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Telegram username, ID, telefon yoki ism yozing (masalan: bakhtiyorovna)..."
                        value={customerSearchQuery}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomerSearchQuery(val);
                          setNewTgUsername(val.replace('@', ''));
                          setShowCustomerDropdown(true);
                        }}
                        onFocus={() => {
                          if (customerSearchResults.length > 0 || customerSearchQuery.trim().length >= 2) {
                            setShowCustomerDropdown(true);
                          }
                        }}
                        className="courier-input w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-[#D1D5DB] text-xs font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                        style={{
                          color: '#111827',
                          backgroundColor: '#FFFFFF',
                          WebkitTextFillColor: '#111827',
                          caretColor: '#111827',
                        }}
                      />
                      {customerSearchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerSearchQuery('');
                            setCustomerSearchResults([]);
                            setShowCustomerDropdown(false);
                            setHasCustomerSearched(false);
                          }}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-stone-400 hover:text-stone-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Autocomplete Dropdown */}
                    {showCustomerDropdown && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
                        {isSearchingCustomer && (
                          <div className="p-3.5 text-xs text-stone-600 flex items-center gap-2 justify-center">
                            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                            <span className="font-medium">🔍 Qidirilmoqda...</span>
                          </div>
                        )}

                        {customerSearchError && (
                          <div className="p-3 text-xs text-red-600 flex items-center gap-2 bg-red-50/50">
                            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                            <span>{customerSearchError}</span>
                          </div>
                        )}

                        {!isSearchingCustomer && !customerSearchError && hasCustomerSearched && customerSearchResults.length === 0 && (
                          <div className="p-4 text-center">
                            <p className="text-xs font-semibold text-stone-600 mb-2">😕 Mijoz topilmadi</p>
                            <p className="text-[11px] text-stone-400 mb-3">
                              Baza bo‘yicha bunday mijoz topilmadi. Ma'lumotlarni qo‘lda kiritishingiz mumkin.
                            </p>
                            <button
                              type="button"
                              onClick={() => setShowCustomerDropdown(false)}
                              className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-colors"
                            >
                              Qo‘lda davom etish
                            </button>
                          </div>
                        )}

                        {!isSearchingCustomer && customerSearchResults.length > 0 && (
                          <div className="divide-y divide-stone-100">
                            <div className="px-3.5 py-1.5 bg-stone-50 text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center justify-between">
                              <span>Mavjud Mijozlar ({customerSearchResults.length})</span>
                              <span className="text-amber-600 font-normal">Tanlash uchun bosing</span>
                            </div>
                            {customerSearchResults.map((cust) => {
                              const isAlreadyCourier = Boolean(cust.isAlreadyCourier);
                              return (
                                <div
                                  key={cust.id}
                                  onClick={() => handleSelectCustomer(cust)}
                                  className={`p-3 transition-colors flex items-center justify-between gap-3 ${
                                    isAlreadyCourier
                                      ? 'bg-stone-50/60 opacity-60 cursor-not-allowed'
                                      : 'hover:bg-amber-50/60 cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-xs shrink-0 overflow-hidden">
                                      {cust.avatarUrl ? (
                                        <img src={cust.avatarUrl} alt="" className="w-full h-full object-cover" />
                                      ) : (
                                        (cust.fullName || 'M').charAt(0).toUpperCase()
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-black text-stone-900 truncate">
                                          {cust.fullName}
                                        </span>
                                        {cust.telegramUsername && (
                                          <span className="text-[11px] font-mono text-amber-700">
                                            @{cust.telegramUsername}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2 text-[11px] text-stone-500 mt-0.5">
                                        {cust.phone && <span>📱 {cust.phone}</span>}
                                        {cust.telegramUserId && (
                                          <span className="font-mono bg-stone-100 px-1 py-0.2 rounded text-[10px] text-stone-600">
                                            🆔 {cust.telegramUserId}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="shrink-0 text-right">
                                    {isAlreadyCourier ? (
                                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
                                        ⚠️ Allaqachon kuryer
                                      </span>
                                    ) : (
                                      <span className="px-2 py-1 rounded-lg bg-amber-500 text-stone-950 text-[10px] font-bold hover:bg-amber-600">
                                        Tanlash
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Form Input Fields (Auto-filled or manual) */}
              <div className="pt-2 border-t border-stone-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-heading font-black text-stone-700 uppercase tracking-wider">
                    Kuryer Shaxsiy Ma'lumotlari
                  </span>
                  {selectedCustomerId && (
                    <span className="text-[10px] text-emerald-600 font-semibold">
                      ✓ Bazadan avtomatik to‘ldirildi
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#6B7280] block mb-1">
                      Telegram Username
                    </label>
                    <input
                      type="text"
                      placeholder="@username yoki Barqqg"
                      value={newTgUsername}
                      onChange={(e) => {
                        const val = e.target.value.replace('@', '');
                        setNewTgUsername(val);
                        if (!selectedCustomer) {
                          setCustomerSearchQuery(val);
                          setShowCustomerDropdown(true);
                        }
                      }}
                      className="courier-input w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#D1D5DB] text-xs font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#6B7280] block mb-1">
                      Telegram User ID *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Telegram User ID raqamini kiriting"
                      value={newTgId}
                      onChange={(e) => setNewTgId(e.target.value)}
                      required
                      className="courier-input w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#D1D5DB] text-xs font-mono font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="text-xs font-bold text-[#6B7280] block mb-1">
                      To‘liq Ism-Sharif *
                    </label>
                    <input
                      type="text"
                      placeholder="Ali Valiyev"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      required
                      className="courier-input w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#D1D5DB] text-xs font-bold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#6B7280] block mb-1">
                      Telefon Raqami *
                    </label>
                    <input
                      type="tel"
                      placeholder="+998 90 123 45 67"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      required
                      className="courier-input w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#D1D5DB] text-xs font-mono font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-stone-200">
                <span className="text-xs font-heading font-black text-stone-800 block mb-2">
                  Transport Vositalari
                </span>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {(['CAR', 'MOTORCYCLE', 'SCOOTER'] as VehicleType[]).map((vt) => (
                    <button
                      type="button"
                      key={vt}
                      onClick={() => setNewVehicleType(vt)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                        newVehicleType === vt
                          ? 'bg-amber-500 text-stone-950 border-amber-500 shadow-xs ring-2 ring-amber-500/30'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {vt === 'CAR' ? '🚗 Avtomobil' : vt === 'MOTORCYCLE' ? '🏍️ Mototsikl' : '🛵 Skuter'}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-[#6B7280] block mb-1">Marka</label>
                    <input
                      type="text"
                      placeholder="Chevrolet"
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      className="courier-input w-full px-2.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-xs font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#6B7280] block mb-1">Model</label>
                    <input
                      type="text"
                      placeholder="Cobalt"
                      value={newModel}
                      onChange={(e) => setNewModel(e.target.value)}
                      className="courier-input w-full px-2.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-xs font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#6B7280] block mb-1">Davlat Raqami</label>
                    <input
                      type="text"
                      placeholder="01 A 123 BC"
                      value={newPlate}
                      onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
                      className="courier-input w-full px-2.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-xs font-mono font-bold uppercase text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-amber-500/20 shadow-xs transition-all"
                      style={{
                        color: '#111827',
                        backgroundColor: '#FFFFFF',
                        WebkitTextFillColor: '#111827',
                        caretColor: '#111827',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs shadow-md transition-all active:scale-95"
                >
                  Ro‘yxatdan o‘tkazish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Courier Detail Modal */}
      {selectedCourierModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-800 rounded-3xl border border-stone-200 dark:border-stone-700 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-700 flex items-center justify-between">
              <h3 className="font-heading font-black text-base text-stone-900 dark:text-stone-100">
                Kuryer Profili
              </h3>
              <button
                onClick={() => setSelectedCourierModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-700 text-stone-500 flex items-center justify-center font-bold hover:bg-stone-200"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 flex items-center justify-center text-3xl">
                  {selectedCourierModal.vehicle?.vehicle_type === 'MOTORCYCLE' ? '🏍️' : '🚗'}
                </div>
                <div>
                  <h4 className="font-heading font-black text-base text-stone-900 dark:text-stone-100">
                    {selectedCourierModal.fullName}
                  </h4>
                  <p className="text-xs text-stone-500">
                    TG ID: {selectedCourierModal.telegramId} (@{selectedCourierModal.telegramUsername || 'tg'})
                  </p>
                  <p className="text-xs font-mono text-stone-600 dark:text-stone-300">
                    📞 {selectedCourierModal.phoneNumber}
                  </p>
                </div>
              </div>

              {/* Statistics grid */}
              <div className="grid grid-cols-3 gap-2 bg-stone-50 dark:bg-stone-850 p-3 rounded-2xl text-center">
                <div>
                  <div className="text-[10px] text-stone-400 font-bold">Reyting</div>
                  <div className="font-heading font-black text-sm text-amber-500 flex items-center justify-center gap-0.5 mt-0.5">
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                    <span>{selectedCourierModal.rating || 5.0}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-400 font-bold">Yetkazilgan</div>
                  <div className="font-heading font-black text-sm text-stone-800 dark:text-stone-100 mt-0.5">
                    {selectedCourierModal.statistics?.totalDelivered || 0} ta
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-400 font-bold">Rad etilgan</div>
                  <div className="font-heading font-black text-sm text-red-500 mt-0.5">
                    {selectedCourierModal.statistics?.totalRejected || selectedCourierModal.rejection_count || 0} ta
                  </div>
                </div>
              </div>

              {/* Transport info */}
              <div className="p-3 bg-stone-50 dark:bg-stone-850 rounded-2xl space-y-1 text-xs">
                <div className="font-bold text-stone-500 text-[10px] uppercase">Transport Ma’lumotlari</div>
                <div className="flex justify-between">
                  <span className="text-stone-400">Turi / Modeli:</span>
                  <span className="font-bold text-stone-800 dark:text-stone-200">
                    {selectedCourierModal.vehicle?.vehicle_brand} {selectedCourierModal.vehicle?.vehicle_model}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-400">Davlat raqami:</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {selectedCourierModal.vehicle?.vehicle_plate_number || 'Yo‘q'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-400">Rangi:</span>
                  <span className="font-bold text-stone-800 dark:text-stone-200">
                    {selectedCourierModal.vehicle?.vehicle_color || 'Oq'}
                  </span>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => setSelectedCourierModal(null)}
                  className="flex-1 py-2.5 rounded-xl bg-stone-100 dark:bg-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200"
                >
                  Yopish
                </button>
                {selectedCourierModal.verification_status === 'PENDING_APPROVAL' ? (
                  <button
                    onClick={() => handleApprove(selectedCourierModal.id)}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md"
                  >
                    Tasdiqlash
                  </button>
                ) : selectedCourierModal.verification_status === 'ACTIVE' ? (
                  <button
                    onClick={() => handleSuspend(selectedCourierModal.id)}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md"
                  >
                    To‘xtatish (Blok)
                  </button>
                ) : (
                  <button
                    onClick={() => handleApprove(selectedCourierModal.id)}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md"
                  >
                    Qayta Faollashtirish
                  </button>
                )}
                <button
                  onClick={() => handleDeleteCourier(selectedCourierModal.id, selectedCourierModal.fullName)}
                  className="px-3 py-2.5 rounded-xl bg-stone-100 hover:bg-red-50 text-stone-500 hover:text-red-600 dark:bg-stone-700 text-xs font-bold transition-colors flex items-center justify-center gap-1"
                  title="Kuryerni ro‘yxatdan butunlay o‘chirish"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>O‘chirish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
