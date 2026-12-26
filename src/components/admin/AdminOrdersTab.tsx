import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  CheckCircle2,
  Package,
  Truck,
  XCircle,
  Phone,
  MapPin,
  Calendar,
  User,
  ShoppingBag,
  Send,
  Eye,
  History,
  ChevronRight,
  Compass,
  Navigation,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  Volume2,
  VolumeX,
  Radio,
  Receipt,
  Printer,
  Search,
  ArrowUpDown,
  Filter,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, OrderStatus, toCanonicalStatus } from '../../types';
import { formatOrderStatus } from '../../i18n/translations';
import { MapNavigationModal } from '../common/MapNavigationModal';
import { navigationService } from '../../services/navigationService';
import { db } from '../../services/database';
import { orderService } from '../../services/orderService';
import { DeliveryTrackingMap } from '../order/DeliveryTrackingMap';
import { saharAudioService } from '../../services/saharAudioService';
import { quickAccessService } from '../../services/quickAccessService';
import { authService } from '../../services/authService';
import { getTashkentDateString, getTashkentDayBounds } from '../../utils/tashkentDate';
import { PremiumReceiptModal } from './pos/PremiumReceiptModal';
import { SwipeToDelete } from '../common/SwipeToDelete';

const STATUS_PIPELINE: OrderStatus[] = [
  'Yangi',
  'Qabul qilindi',
  'Tayyorlanmoqda',
  'Tayyor',
  'Kuryer do‘konda',
  'Yetkazib berilmoqda',
  'Yetkazildi',
  'Bekor qilindi',
];

interface AdminOrdersTabProps {
  initialOrderId?: string | null;
  onInitialOrderHandled?: () => void;
}

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  initialOrderId,
  onInitialOrderHandled,
}) => {
  const { orders: customerOrders, updateOrderStatus, formatMoney, showToast, language } = useApp();

  const [adminOrders, setAdminOrders] = useState<Order[]>(() => db.getOrders());
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [branches, setBranches] = useState(() => db.getBranches(false));
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateRangeFilter, setDateRangeFilter] = useState<'all' | 'today' | 'yesterday' | 'last7days' | 'last30days'>('all');
  const [sortOption, setSortOption] = useState<'date_desc' | 'date_asc' | 'total_desc' | 'total_asc'>('date_desc');
  const [activeOrderModal, setActiveOrderModal] = useState<Order | null>(null);
  const [activeMapOrder, setActiveMapOrder] = useState<Order | null>(null);
  const [activeLiveTrackingOrder, setActiveLiveTrackingOrder] = useState<Order | null>(null);
  const [customNote, setCustomNote] = useState('');
  const [courierModalOrder, setCourierModalOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [auditModalOrder, setAuditModalOrder] = useState<Order | null>(null);
  const [auditModalLogs, setAuditModalLogs] = useState<any[]>([]);
  const [couriers, setCouriers] = useState<any[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(() => saharAudioService.isSoundEnabled());
  const [audioStatus, setAudioStatus] = useState(() => saharAudioService.getStatus());
  const [isTestingSound, setIsTestingSound] = useState(false);

  // Subscribe to real-time audio service status updates
  useEffect(() => {
    const unsub = saharAudioService.subscribeStatus((st) => {
      setAudioStatus(st);
      setSoundEnabled(st.enabled);
    });
    return () => unsub();
  }, []);

  const adminSession = authService.getAdminSession();
  const isSuperAdmin = authService.isSuperAdmin();
  const lockedStaffBranchId = !isSuperAdmin ? adminSession.user?.branch_id : undefined;

  // Fetch Authoritative Admin Orders from Database / Server (Branch-Scoped)
  const fetchAdminOrders = async (silent = false, overrideBranchId?: string) => {
    if (!silent) setIsLoadingOrders(true);
    setOrdersError(null);
    try {
      const effectiveBranch = lockedStaffBranchId || overrideBranchId || (selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined);
      const res = await quickAccessService.getOrders(
        effectiveBranch ? { branchId: effectiveBranch } : undefined
      );
      if (res.success && Array.isArray(res.orders)) {
        setAdminOrders(res.orders);
      } else if (res.error) {
        setOrdersError(res.error);
      }
    } catch (e: any) {
      setOrdersError(e?.message || 'Tarmoq xatosi');
    } finally {
      if (!silent) setIsLoadingOrders(false);
    }
  };

  useEffect(() => {
    fetch('/api/admin/branches?includeArchived=false', {
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && Array.isArray(d.branches)) setBranches(d.branches);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchAdminOrders(false, selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined);
  }, [selectedBranchFilter]);

  const canArchiveOrders =
    isSuperAdmin ||
    (adminSession.isAuthenticated && adminSession.user?.role !== 'cashier');

  const handleArchiveOrder = async (ord: Order) => {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(ord.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Buyurtmani arxivlab bo‘lmadi');
    }
    db.archiveOrder(ord.id);
    setAdminOrders((prev) => prev.filter((o) => o.id !== ord.id));
    if (activeOrderModal?.id === ord.id) setActiveOrderModal(null);
  };

  const handleRestoreOrder = async (orderId: string) => {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    if (res.ok) {
      db.restoreOrder(orderId);
      fetchAdminOrders(true);
    }
  };

  // Load couriers from both backend API and local DB
  const loadCouriers = async () => {
    try {
      const res = await fetch('/api/couriers/active');
      const data = await res.json();
      if (data.success && Array.isArray(data.couriers) && data.couriers.length > 0) {
        setCouriers(data.couriers);
        return;
      }
    } catch {}
    const active = db.getActiveCouriers();
    if (active && active.length > 0) {
      setCouriers(active);
    } else {
      setCouriers(db.getAdmins().filter((a) => a.role === 'courier' && a.is_active !== false));
    }
  };

  useEffect(() => {
    loadCouriers();
    fetchAdminOrders(true);

    // Connect admin to live WebSocket updates
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/tracking`;
    let ws: WebSocket | null = null;
    let timer: any = null;

    const connect = () => {
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'subscribe_admin' }));
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'courier_location_updated') {
              loadCouriers();
            }
            if (msg.type === 'order_status_updated') {
              loadCouriers();
              if (msg.order && msg.order.id) {
                setAdminOrders((prev) => prev.map((o) => (o.id === msg.orderId ? msg.order : o)));
                db.upsertOrder(msg.order);
              } else {
                fetchAdminOrders(true);
              }
            }
            if (msg.type === 'NEW_ORDER_CREATED') {
              if (msg.order && msg.order.id) {
                setAdminOrders((prev) => [msg.order, ...prev.filter((o) => o.id !== msg.order.id)]);
                db.upsertOrder(msg.order);
              } else {
                fetchAdminOrders(true);
              }
              saharAudioService.playNewOrderSound({ orderId: msg.orderId });
              showToast(`🔔 Yangi online buyurtma #${msg.orderNumber || msg.orderId}`, 'info');
            }
          } catch {}
        };
        ws.onclose = () => {
          timer = setTimeout(connect, 4000);
        };
      } catch {}
    };

    connect();

    // Also connect to resilient SSE order stream
    const unsubscribeSSE = saharAudioService.connectOrderStream({
      role: 'admin',
      onOrder: (orderEvt) => {
        showToast(`🔔 Yangi online buyurtma #${orderEvt.orderNumber}`, 'info');
        saharAudioService.playNewOrderSound({ orderId: orderEvt.orderId });
        fetchAdminOrders(true);
      },
    });

    // React instantly to global real-time order events dispatched by SSE or local actions
    const handleGlobalOrderSync = (e?: any) => {
      const evtOrder = e?.detail?.order;
      if (evtOrder && evtOrder.id) {
        setAdminOrders((prev) => {
          const exists = prev.some((o) => o.id === evtOrder.id);
          return exists
            ? prev.map((o) => (o.id === evtOrder.id ? evtOrder : o))
            : [evtOrder, ...prev];
        });
      }
      fetchAdminOrders(true);
    };
    window.addEventListener('sahar:order-created', handleGlobalOrderSync);
    window.addEventListener('sahar:order-status-changed', handleGlobalOrderSync);
    window.addEventListener('sahar:orders-updated', handleGlobalOrderSync);

    // 5-second polling interval for robust background consistency
    const pollTimer = setInterval(() => {
      fetchAdminOrders(true);
    }, 5000);

    return () => {
      if (timer) clearTimeout(timer);
      if (ws) {
        try { ws.close(); } catch {}
      }
      window.removeEventListener('sahar:order-created', handleGlobalOrderSync);
      window.removeEventListener('sahar:order-status-changed', handleGlobalOrderSync);
      window.removeEventListener('sahar:orders-updated', handleGlobalOrderSync);
      clearInterval(pollTimer);
      unsubscribeSSE();
    };
  }, []);

  // Auto-open focused order when navigated from Notification Center
  useEffect(() => {
    if (!initialOrderId || adminOrders.length === 0) return;
    const match = adminOrders.find(
      (o) =>
        o.id === initialOrderId ||
        o.order_number === initialOrderId ||
        (o as any).orderNumber === initialOrderId
    );
    if (match) {
      setActiveOrderModal(match);
      onInitialOrderHandled?.();
    }
  }, [initialOrderId, adminOrders, onInitialOrderHandled]);

  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [cancelConfirmOrder, setCancelConfirmOrder] = useState<Order | null>(null);

  const safeFormatDate = (raw?: any) => {
    if (!raw) return '—';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('uz-UZ', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const safeFormatTime = (raw?: any) => {
    if (!raw) return '—';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '—';
    }
  };

  const getOrderAgeInfo = (ord: Order) => {
    const rawDate = ord.created_at || (ord as any).createdAt;
    const ts = rawDate ? new Date(rawDate).getTime() : Date.now();
    const safeTs = isNaN(ts) ? Date.now() : ts;
    const diffMinutes = Math.max(0, Math.floor((Date.now() - safeTs) / 60000));
    let badgeClass = 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300';
    let cardBorderClass = '';
    const isFinished = ['Yetkazildi', 'Bekor qilindi'].includes(ord.status);
    if (!isFinished && diffMinutes >= 10) {
      badgeClass = 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 animate-pulse font-bold';
      cardBorderClass = 'border-rose-400 dark:border-rose-700 ring-2 ring-rose-400/20';
    } else if (!isFinished && diffMinutes >= 5) {
      badgeClass = 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold';
      cardBorderClass = 'border-amber-400 dark:border-amber-700 ring-1 ring-amber-400/20';
    }
    return { diffMinutes, badgeClass, cardBorderClass };
  };

  const failedOrdersCount = adminOrders.filter(
    (o) => o.status === 'Bekor qilindi' || (o as any).is_failed || Boolean((o as any).failure_reason)
  ).length;

  const filteredOrders = useMemo(() => {
    return adminOrders
      .filter((o) => {
        // 1. Status Filter
        if (selectedStatusFilter === 'failed') {
          const isFailed = o.status === 'Bekor qilindi' || (o as any).is_failed || Boolean((o as any).failure_reason);
          if (!isFailed) return false;
        } else if (selectedStatusFilter !== 'all') {
          const canonFilter = toCanonicalStatus(selectedStatusFilter);
          if (o.status !== selectedStatusFilter && toCanonicalStatus(o.status) !== canonFilter) {
            return false;
          }
        }

        // 2. Search Query Filter (order number, customer name, phone number, id)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const orderNum = (o.order_number || (o as any).orderNumber || o.id || '').toLowerCase();
          const custName = (o.customer?.name || o.customerName || (o as any).customer_name || '').toLowerCase();
          const custPhone = (o.customer?.phone || o.customerPhone || (o as any).customer_phone || '').toLowerCase();
          const comment = (o.comment || '').toLowerCase();
          const matchesSearch =
            orderNum.includes(q) ||
            custName.includes(q) ||
            custPhone.includes(q) ||
            comment.includes(q) ||
            o.id.toLowerCase().includes(q);
          if (!matchesSearch) return false;
        }

        // 3. Date Range Filter (Authoritative Asia/Tashkent UTC+5 business days)
        if (dateRangeFilter !== 'all') {
          const todayTashkentStr = getTashkentDateString();
          const todayBounds = getTashkentDayBounds(todayTashkentStr);
          const startOfToday = todayBounds.startUtc.getTime();
          const endOfToday = todayBounds.endUtc.getTime();
          const startOfYesterday = startOfToday - 86400000;
          const startOf7Days = startOfToday - 6 * 86400000;
          const startOf30Days = startOfToday - 29 * 86400000;
          const orderTime = new Date(o.created_at || (o as any).createdAt || 0).getTime();

          if (dateRangeFilter === 'today') {
            const matchToday =
              o.business_date === todayTashkentStr ||
              (!isNaN(orderTime) && orderTime >= startOfToday && orderTime <= endOfToday);
            if (!matchToday) return false;
          } else if (!isNaN(orderTime) && orderTime > 0) {
            if (dateRangeFilter === 'yesterday' && (orderTime < startOfYesterday || orderTime >= startOfToday)) return false;
            if (dateRangeFilter === 'last7days' && orderTime < startOf7Days) return false;
            if (dateRangeFilter === 'last30days' && orderTime < startOf30Days) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.created_at || (a as any).createdAt || 0).getTime();
        const timeB = new Date(b.created_at || (b as any).createdAt || 0).getTime();
        const safeTimeA = isNaN(timeA) ? 0 : timeA;
        const safeTimeB = isNaN(timeB) ? 0 : timeB;
        const totalA = Number(a.total) || 0;
        const totalB = Number(b.total) || 0;

        if (sortOption === 'date_asc') return safeTimeA - safeTimeB;
        if (sortOption === 'total_desc') return totalB - totalA;
        if (sortOption === 'total_asc') return totalA - totalB;
        return safeTimeB - safeTimeA; // 'date_desc' default
      });
  }, [adminOrders, selectedStatusFilter, searchQuery, dateRangeFilter, sortOption]);

  const handleAcceptOperator = async (order: Order) => {
    if (acceptingOrderId === order.id) return;
    setAcceptingOrderId(order.id);

    const sessionAdmin = authService.getAdminSession()?.user;
    const currentAdmin = sessionAdmin || db.getAdmins().find(
      (a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin'
    ) || {
      id: 'operator',
      name: 'Operator',
      role: 'operator',
    };

    // 1. Optimistic local database update
    const res = db.acceptOrderByOperator(order.id, {
      id: currentAdmin.id,
      name: currentAdmin.name,
      role: currentAdmin.role,
    });

    if (!res.success) {
      setAcceptingOrderId(null);
      showToast(res.error || 'Qabul qilib bo‘lmadi', 'warning');
      return;
    }

    // 2. Persist to server API with authenticated admin credentials
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/accept-operator`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
          'x-admin-role': currentAdmin.role,
          'x-admin-id': currentAdmin.id,
          'x-admin-name': encodeURIComponent(currentAdmin.name),
        },
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data && data.order) {
          db.upsertOrder(data.order);
          showToast(`Buyurtma #${order.id} qabul qilindi va chek Xprinter XP-365B ga yuborildi`, 'success');
        }
      } else if (resp.status === 409) {
        const data = await resp.json();
        showToast(data.error || 'Buyurtma boshqa operator tomonidan qabul qilib bo‘lingan', 'warning');
        setAcceptingOrderId(null);
        return;
      }
    } catch (e) {
      console.warn('[Accept Operator Server API]', e);
    } finally {
      setAcceptingOrderId(null);
    }

    // 3. Update React context state
    updateOrderStatus(order.id, 'Qabul qilindi', `Operator ${currentAdmin.name} qabul qildi`);
    showToast(`Buyurtma #${order.order_number || order.orderNumber} sizga biriktirildi!`, 'success');
  };

  const handleAssignCourier = async (order: Order, courierId: string) => {
    const sessionAdmin = authService.getAdminSession()?.user;
    const currentAdmin = sessionAdmin || db.getAdmins().find(
      (a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin'
    ) || {
      id: 'operator',
      name: 'Operator',
      role: 'operator',
    };

    // 1. Local atomic write
    const res = db.assignCourierToOrder(order.id, courierId, currentAdmin);
    if (!res.success) {
      showToast(res.error || 'Kuryerga biriktirib bo‘lmadi', 'warning');
      return;
    }

    // 2. Server API + WebSocket broadcast
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/assign-courier`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
          'x-admin-role': currentAdmin.role,
          'x-admin-id': currentAdmin.id,
          'x-admin-name': encodeURIComponent(currentAdmin.name),
        },
        body: JSON.stringify({
          courier_id: courierId,
          operator_id: currentAdmin.id,
          operator_name: currentAdmin.name,
        }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        showToast(errData.error || 'Kuryerga biriktirishda xatolik yuz berdi', 'warning');
        return;
      }
    } catch (e) {
      console.warn('[Assign Courier Server API]', e);
    }

    const courier = couriers.find((c) => c.id === courierId);
    showToast(`Buyurtma #${order.order_number || order.orderNumber} ${courier?.fullName || courier?.name || 'Kuryer'}ga biriktirildi!`, 'success');
    setCourierModalOrder(null);
  };

  const handleDispatchToPool = async (order: Order) => {
    const sessionAdmin = authService.getAdminSession()?.user;
    const currentAdmin = sessionAdmin || db.getAdmins().find(
      (a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin'
    ) || {
      id: 'operator',
      name: 'Operator',
      role: 'operator',
    };

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/dispatch`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
          'x-admin-role': currentAdmin.role,
          'x-admin-id': currentAdmin.id,
          'x-admin-name': encodeURIComponent(currentAdmin.name),
        },
        body: JSON.stringify({ durationSeconds: 120 }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          `Buyurtma #${order.order_number || order.orderNumber} barcha onlayn kuryerlar hovuziga tarqatildi! 🛵`,
          'success'
        );
      } else {
        showToast(data.error || 'Tarqatib bo‘lmadi', 'warning');
      }
    } catch (e: any) {
      showToast(e.message || 'Tarmoq xatosi', 'warning');
    }
  };

  const handleOpenAuditLogs = (order: Order) => {
    const logs = db.getOrderAuditLogs(order.id);
    setAuditModalLogs(logs);
    setAuditModalOrder(order);
  };

  const handleStatusChange = async (order: Order, newStatus: OrderStatus) => {
    if (updatingOrderId === order.id) return;
    setUpdatingOrderId(order.id);
    const sessionAdmin = authService.getAdminSession()?.user;
    const currentAdmin = sessionAdmin || db.getAdmins().find(
      (a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin'
    ) || {
      id: 'operator',
      name: 'Operator',
      role: 'operator',
    };

    try {
      const res = await orderService.updateStatusOnline(order.id, newStatus, {
        expectedCurrentStatus: order.status,
        noteUz: customNote || `Operator ${currentAdmin.name} tomonidan ${newStatus} holatiga o‘tkazildi`,
        adminUser: currentAdmin,
      });

      if (res.success && res.order) {
        db.upsertOrder(res.order);
        setAdminOrders((prev) => prev.map((o) => (o.id === order.id ? res.order! : o)));
        setCustomNote('');
        showToast(`Buyurtma #${order.order_number || order.orderNumber} -> "${res.order.status}"`, 'success');

        // Update the open modal reference
        if (activeOrderModal && activeOrderModal.id === order.id) {
          setActiveOrderModal(res.order);
        }
      } else {
        showToast(res.error || 'Holatni yangilab bo‘lmadi', 'warning');
      }
    } catch (e: any) {
      console.warn('[handleStatusChange Server API Error]', e);
      showToast(e?.message || 'Tarmoq xatosi yuz berdi', 'warning');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleRetryOrder = async (order: Order) => {
    if (retryingOrderId === order.id) return;
    setRetryingOrderId(order.id);

    const idempotencyKey = `retry-${order.id}-${Date.now()}`;
    const sessionAdmin = authService.getAdminSession()?.user;
    const currentAdmin = sessionAdmin || db.getAdmins().find(
      (a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin'
    ) || {
      id: 'operator',
      name: 'Operator',
      role: 'operator',
    };

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/retry`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
          'x-admin-role': currentAdmin.role,
          'x-admin-id': currentAdmin.id,
          'x-admin-name': encodeURIComponent(currentAdmin.name),
          'x-idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({
          reason: 'Operator tomonidan qayta urinish (Retry)',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data && data.order) {
          db.upsertOrder(data.order);
          updateOrderStatus(order.id, data.order.status || 'Qabul qilindi', 'Qayta ishga tushirildi');
          if (activeOrderModal && activeOrderModal.id === order.id) {
            setActiveOrderModal(data.order);
          }
          showToast(data.message || 'Buyurtma muvaffaqiyatli qayta ishga tushirildi!', 'success');
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'Qayta urinishda xatolik yuz berdi', 'warning');
      }
    } catch (e) {
      showToast('Tarmoq xatosi, qayta urinib ko‘ring', 'warning');
    } finally {
      setRetryingOrderId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sahar.uz Realtime Order Audio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-800 dark:text-zinc-200">
            Sahar Audio Signal:
          </span>
          <span className="text-[11px] text-stone-500 hidden sm:inline">
            Yangi online buyurtmalar uchun maxsus chortovush
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Sound Enabled Toggle */}
          <button
            onClick={async () => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              saharAudioService.setSoundEnabled(next);
              if (next) {
                await saharAudioService.unlockAudio();
                const testRes = await saharAudioService.playTestSound();
                showToast(testRes.message, testRes.success ? 'success' : 'warning');
              } else {
                showToast('🔇 Bildirishnoma ovozi o‘chirildi', 'info');
              }
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-all ${
              soundEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-white dark:bg-zinc-800 text-stone-500 border-stone-200 dark:border-zinc-700'
            }`}
          >
            {soundEnabled ? (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              </span>
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-stone-400" />
            )}
            <span>{soundEnabled ? (audioStatus.ready ? 'Ovoz faol' : 'Ovoz tayyorlanmoqda') : 'Ovoz o‘chirilgan'}</span>
          </button>

          <button
            onClick={() => fetchAdminOrders(false)}
            disabled={isLoadingOrders}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-750 transition-colors cursor-pointer"
            title="Serverdan yangilash"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-stone-600 dark:text-zinc-400 ${isLoadingOrders ? 'animate-spin text-red-600' : ''}`} />
            <span>Yangilash</span>
          </button>

          <button
            disabled={isTestingSound}
            onClick={async () => {
              setIsTestingSound(true);
              try {
                const res = await saharAudioService.playTestSound();
                showToast(res.message, res.success ? 'success' : 'warning');
              } catch (err: any) {
                console.error('[SAHAR AUDIO] Admin sound test error:', err);
                showToast('🔴 Ovoz testi xatoligi: ' + (err?.message || ''), 'warning');
              } finally {
                setTimeout(() => setIsTestingSound(false), 900);
              }
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
              isTestingSound
                ? 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-300 scale-95'
                : 'bg-white dark:bg-zinc-800 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-750'
            }`}
            title="Sahar.uz maxsus yangi buyurtma ovozini eshitib ko‘rish"
          >
            <Volume2 className={`w-3.5 h-3.5 ${isTestingSound ? 'text-white animate-bounce' : 'text-amber-500'}`} />
            <span>{isTestingSound ? 'Ovoz test...' : 'Ovoz test'}</span>
          </button>
        </div>
      </div>

      {/* Search, Branch Filter, Date Filter, and Sort Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        {/* Search Input */}
        <div className="sm:col-span-4 relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buyurtma raqami, mijoz ismi yoki telefon..."
            className="w-full pl-9 pr-8 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Branch Filter Dropdown (Super Admin selectable, Branch Staff locked) */}
        <div className="sm:col-span-3">
          {isSuperAdmin ? (
            <select
              value={selectedBranchFilter}
              onChange={(e) => setSelectedBranchFilter(e.target.value)}
              className="w-full py-2 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 cursor-pointer"
            >
              <option value="all">🏢 Barcha filiallar</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  🏢 {b.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="w-full py-2 px-3 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-200 truncate">
              🏢 {branches.find((b) => b.id === lockedStaffBranchId)?.name || adminSession.user?.branch || 'Sizning filialingiz'}
            </div>
          )}
        </div>

        {/* Date Filter Dropdown */}
        <div className="sm:col-span-2">
          <select
            value={dateRangeFilter}
            onChange={(e) => setDateRangeFilter(e.target.value as any)}
            className="w-full py-2 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 cursor-pointer"
          >
            <option value="all">📅 Barcha sanalar</option>
            <option value="today">Bugun</option>
            <option value="yesterday">Kecha</option>
            <option value="last7days">Oxirgi 7 kun</option>
            <option value="last30days">Oxirgi 30 kun</option>
          </select>
        </div>

        {/* Sort Dropdown */}
        <div className="sm:col-span-3">
          <select
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as any)}
            className="w-full py-2 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 cursor-pointer"
          >
            <option value="date_desc">⏱️ Yangi sana oldin</option>
            <option value="date_asc">⏱️ Eski sana oldin</option>
            <option value="total_desc">💰 Summa: Katta → Kichik</option>
            <option value="total_asc">💰 Summa: Kichik → Katta</option>
          </select>
        </div>
      </div>

      {/* Orders error notification if any */}
      {ordersError && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Mahalliy ma’lumotlar ko‘rsatilmoqda ({ordersError})</span>
          </div>
          <button
            type="button"
            onClick={() => fetchAdminOrders(false)}
            className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[11px] hover:bg-amber-700 transition-colors"
          >
            Qaytadan urinish
          </button>
        </div>
      )}

      {/* Status Filter Badges */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
        <button
          onClick={() => setSelectedStatusFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            selectedStatusFilter === 'all'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
              : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300'
          }`}
        >
          Barchasi ({adminOrders.length})
        </button>

        {STATUS_PIPELINE.map((st) => {
          const canonSt = toCanonicalStatus(st);
          const count = adminOrders.filter((o) => o.status === st || toCanonicalStatus(o.status) === canonSt).length;
          const isSelected = selectedStatusFilter === st;

          return (
            <button
              key={st}
              onClick={() => setSelectedStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                isSelected
                  ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300'
              }`}
            >
              <span>{st}</span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}

        {/* Failed / Problems Filter */}
        <button
          onClick={() => setSelectedStatusFilter('failed')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
            selectedStatusFilter === 'failed'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
              : 'bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:border-rose-300'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Muammoli / Retry</span>
          <span
            className={`px-1.5 py-0.2 rounded-md text-[10px] ${
              selectedStatusFilter === 'failed' ? 'bg-white/20 text-white' : 'bg-rose-100 dark:bg-rose-950 text-rose-700'
            }`}
          >
            {failedOrdersCount}
          </span>
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-3">
        {isLoadingOrders ? (
          <div className="p-10 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <RefreshCw className="w-8 h-8 mx-auto mb-2.5 text-red-600 animate-spin" />
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Buyurtmalar yuklanmoqda...
            </p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-10 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 text-zinc-400 space-y-3">
            <ShoppingBag className="w-12 h-12 mx-auto text-red-500/60" />
            <div>
              <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                Hozircha buyurtmalar mavjud emas
              </p>
              <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                {searchQuery || selectedStatusFilter !== 'all' || dateRangeFilter !== 'all'
                  ? 'Qidiruv yoki tanlangan filtrlar bo‘yicha hech narsa topilmadi.'
                  : 'Yangi buyurtmalar kelib tushishi bilan ushbu ro‘yxatda avtomatik paydo bo‘ladi.'}
              </p>
            </div>
            {(searchQuery || selectedStatusFilter !== 'all' || dateRangeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedStatusFilter('all');
                  setDateRangeFilter('all');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 font-bold text-xs transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Filtrlarni tozalash</span>
              </button>
            )}
          </div>
        ) : (
          filteredOrders.map((ord) => {
            const statusConfig = formatOrderStatus(ord.status, language);
            const itemsCount = Array.isArray(ord.items) ? ord.items.length : 0;
            const customerName = ord.customer?.name || ord.customerName || (ord as any).customer_name || 'Mijoz';
            const customerPhone = ord.customer?.phone || ord.customerPhone || (ord as any).customer_phone || '+998 90 000 00 00';
            const address = ord.delivery_address || ord.deliveryAddress;
            const addressStr = address
              ? `${address.city || 'Chirchiq'}, ${address.street || ''} ${address.house || ''}${
                  address.apartment ? `, kv. ${address.apartment}` : ''
                }${address.landmark ? ` (${address.landmark})` : ''}`.trim() || 'Chirchiq shahri'
              : 'Chirchiq shahri';
            const orderNum = ord.order_number || ord.orderNumber || ord.id;
            const dateStr = safeFormatDate(ord.created_at || (ord as any).createdAt);

            const ageInfo = getOrderAgeInfo(ord);

            const totalVal = Number(ord.total) || 0;
            const deliveryFeeVal = ord.delivery_fee !== undefined
              ? Number(ord.delivery_fee)
              : Number((ord as any).deliveryFee) || 0;
            const subtotalVal = ord.subtotal !== undefined && ord.subtotal !== null && !isNaN(Number(ord.subtotal))
              ? Number(ord.subtotal)
              : Math.max(0, totalVal - (isNaN(deliveryFeeVal) ? 0 : deliveryFeeVal));

            return (
              <SwipeToDelete
                key={ord.id}
                itemId={ord.id}
                scope="admin-orders"
                disabled={!canArchiveOrders}
                confirmRequired
                isSoftDelete
                confirmTitle="Buyurtmani arxivlash"
                confirmMessage={`#${orderNum} buyurtmani arxivlamoqchimisiz? Moliyaviy hisobotlar va statistika saqlanib qoladi.`}
                confirmLabel="Arxivlash"
                deleteLabel="Arxivlash"
                successMessage={`#${orderNum} buyurtma arxivlandi`}
                roundedClassName="rounded-2xl"
                onDelete={() => handleArchiveOrder(ord)}
                onUndo={() => handleRestoreOrder(ord.id)}
              >
                <div
                  className={`p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all ${ageInfo.cardBorderClass}`}
                >
                {/* Header: Number, Date, Status */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                      #{orderNum}
                    </span>
                    <span className="text-xs text-zinc-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {dateStr}
                    </span>
                    {(ord.branch_name_snapshot || ord.branchName || (ord as any).branch || ord.branch_id) && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300">
                        🏢 {ord.branch_name_snapshot || ord.branchName || (ord as any).branch || ord.branch_id}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                        ord.fulfillment_type === 'PICKUP' || ord.deliveryMethod === 'pickup'
                          ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                          : 'bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      {ord.fulfillment_type === 'PICKUP' || ord.deliveryMethod === 'pickup'
                        ? '🏪 Olib ketish'
                        : '🚚 Yetkazib berish'}
                    </span>
                    {!['Yetkazildi', 'Bekor qilindi'].includes(ord.status) && (
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] flex items-center gap-1 ${ageInfo.badgeClass}`}>
                        <Clock className="w-3 h-3" />
                        <span>{ageInfo.diffMinutes} daq</span>
                      </span>
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold ${statusConfig.bg} ${statusConfig.color}`}
                  >
                    {statusConfig.label}
                  </span>
                </div>

                {/* Customer Info & Address */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 p-3 rounded-xl">
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {customerName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <a
                      href={`tel:${customerPhone}`}
                      className="text-red-600 dark:text-red-400 font-semibold hover:underline"
                    >
                      {customerPhone}
                    </a>
                  </div>

                  <div className="flex items-center justify-between gap-2 sm:col-span-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate">{addressStr}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        onClick={() => setActiveMapOrder(ord)}
                        className="px-2 py-0.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-700 hover:bg-red-50 dark:hover:bg-red-950/40 text-zinc-800 dark:text-zinc-200 hover:text-red-600 font-bold text-[10px] flex items-center gap-1 transition-colors"
                        title="Xaritada ochish"
                      >
                        <Compass className="w-3 h-3 text-red-500" />
                        <span>Xarita</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const loc = navigationService.resolveLocation(ord);
                          navigationService.openNavigation(
                            navigationService.getPreferredProvider(),
                            loc,
                            'navigate'
                          );
                        }}
                        className="px-2 py-0.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] flex items-center gap-1 transition-colors"
                        title="Navigatsiyani boshlash"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>Navi</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Items Summary, Payment, Cashback & Total */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs text-zinc-500 space-y-1">
                    <div>
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {itemsCount} xil tovar
                      </span>{' '}
                      ({formatMoney(subtotalVal)} + {formatMoney(deliveryFeeVal)} yetkazish)
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-semibold">
                        To‘lov: {(() => {
                          const pm = String(ord.payment_method || (ord as any).paymentMethod || 'cash_on_delivery').toLowerCase();
                          if (pm.includes('click')) return 'Click';
                          if (pm.includes('payme')) return 'Payme';
                          if (pm.includes('card') || pm.includes('karta')) return 'Karta';
                          return 'Naqd / Yetkazishda';
                        })()}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold ${
                          String(ord.payment_status || (ord as any).paymentStatus || '').toUpperCase() === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {String(ord.payment_status || (ord as any).paymentStatus || '').toUpperCase() === 'PAID'
                          ? 'To‘langan'
                          : 'To‘lov kutilmoqda'}
                      </span>
                      {Number((ord as any).cashback_earned ?? (ord as any).cashbackAmount ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
                          Keshbek: +{formatMoney(Number((ord as any).cashback_earned ?? (ord as any).cashbackAmount ?? 0))}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-sm font-extrabold text-red-600 dark:text-red-400">
                    Jami: {formatMoney(totalVal)}
                  </div>
                </div>

                {/* Failure Reason Banner */}
                {Boolean((ord as any).failure_reason || (ord as any).is_failed) && (
                  <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300 text-[11px]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Xatolik tufayli to‘xtatilgan</span>
                      {(ord as any).retry_count ? (
                        <span className="ml-auto font-mono text-[10px] text-rose-500">
                          Urinishlar: {(ord as any).retry_count}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-rose-600 dark:text-rose-400 font-mono text-[11px]">
                      {(ord as any).failure_reason || 'To‘lov yoki zaxira tekshiruvida xatolik yuz bergan'}
                    </p>
                  </div>
                )}

                {/* Road Distance & Tariff Info */}
                {Boolean(ord.delivery_distance_km || (ord as any).distanceKm || ord.delivery_zone_name) && (
                  <div className="flex items-center gap-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 rounded-lg border border-zinc-200/60 dark:border-zinc-700/60 flex-wrap">
                    <span className="flex items-center gap-1 text-red-600 font-bold">
                      <Navigation className="w-3 h-3" />
                      <span>~{ord.delivery_distance_km || (ord as any).distanceKm} km</span>
                    </span>
                    <span>•</span>
                    <span>~{ord.delivery_duration_minutes || (ord as any).durationMinutes || 20} daqiqa</span>
                    {ord.delivery_zone_name && (
                      <>
                        <span>•</span>
                        <span className="text-emerald-600 font-semibold">{ord.delivery_zone_name}</span>
                      </>
                    )}
                  </div>
                )}

                {/* Operator & Courier Assignment Badges */}
                <div className="flex items-center gap-2 flex-wrap text-xs pt-1">
                  {ord.accepted_by_name ? (
                    <span className="px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-medium text-[11px] flex items-center gap-1 border border-purple-200/60">
                      <User className="w-3 h-3 text-purple-600" />
                      <span>Operator: {ord.accepted_by_name}</span>
                    </span>
                  ) : (
                    <button
                      onClick={() => handleAcceptOperator(ord)}
                      className="px-2 py-0.5 rounded-md bg-purple-100 hover:bg-purple-200 text-purple-800 font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <User className="w-3 h-3 text-purple-600" />
                      <span>Qabul qilish (Operator)</span>
                    </button>
                  )}

                  {Boolean(ord.courier_name || ord.assigned_courier_name) ? (
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-medium text-[11px] flex items-center gap-1 border border-amber-200/60">
                      <Truck className="w-3 h-3 text-amber-600" />
                      <span>Kuryer: {ord.courier_name || ord.assigned_courier_name}</span>
                      <button
                        onClick={() => setCourierModalOrder(ord)}
                        className="ml-1 text-[10px] text-amber-700 hover:underline font-bold cursor-pointer"
                      >
                        (O‘zgartirish)
                      </button>
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => setCourierModalOrder(ord)}
                        className="px-2 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-800 font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Truck className="w-3 h-3 text-amber-600" />
                        <span>Kuryer biriktirish</span>
                      </button>

                      {ord.delivery_method !== 'pickup' &&
                        ord.deliveryMethod !== 'pickup' &&
                        (ord as any).deliveryType !== 'PICKUP' && (
                          <button
                            onClick={() => handleDispatchToPool(ord)}
                            className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 font-bold text-[10px] flex items-center gap-1 border border-amber-300/60 transition-colors cursor-pointer"
                            title="Barcha onlayn kuryerlar hovuziga ovozli signal bilan tarqatish"
                          >
                            <Radio className="w-3 h-3 text-amber-600 animate-pulse" />
                            <span>Hovuzga tarqatish</span>
                          </button>
                        )}
                    </div>
                  )}

                  <button
                    onClick={() => setActiveLiveTrackingOrder(ord)}
                    className="px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-stone-950 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                    title="Jonli GPS xaritada ko‘rish"
                  >
                    <Compass className="w-3 h-3" />
                    <span>Jonli Xarita</span>
                  </button>

                  <button
                    onClick={() => handleOpenAuditLogs(ord)}
                    className="px-2 py-0.5 rounded-md bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <History className="w-3 h-3 text-zinc-500" />
                    <span>Audit ({db.getOrderAuditLogs(ord.id).length})</span>
                  </button>
                </div>

                {/* Status Pipeline Buttons */}
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => setActiveOrderModal(ord)}
                      className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Tafsilotlar & Tarix</span>
                    </button>
                    <button
                      onClick={() => setReceiptOrder(ord)}
                      className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer border border-red-200 dark:border-red-900/60"
                      title="1:1 Sahar.uz POS Chekini ko‘rish va chop etish"
                    >
                      <Receipt className="w-3.5 h-3.5 text-red-600" />
                      <span>Chek (POS)</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {toCanonicalStatus(ord.status) === 'NEW' && (
                      <button
                        onClick={() => handleStatusChange(ord, 'Qabul qilindi')}
                        disabled={updatingOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 ${updatingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{updatingOrderId === ord.id ? 'Qabul qilinmoqda...' : 'Qabul qilish'}</span>
                      </button>
                    )}

                    {toCanonicalStatus(ord.status) === 'ACCEPTED' && (
                      <button
                        onClick={() => handleStatusChange(ord, 'Tayyorlanmoqda')}
                        disabled={updatingOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      >
                        <Package className={`w-3.5 h-3.5 ${updatingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{updatingOrderId === ord.id ? 'Boshlanmoqda...' : 'Tayyorlashni boshlash'}</span>
                      </button>
                    )}

                    {toCanonicalStatus(ord.status) === 'PREPARING' && (
                      <button
                        onClick={() => handleStatusChange(ord, 'Tayyor')}
                        disabled={updatingOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 ${updatingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{updatingOrderId === ord.id ? 'Belgilanmoqda...' : 'Tayyor deb belgilash'}</span>
                      </button>
                    )}

                    {(toCanonicalStatus(ord.status) === 'READY' || toCanonicalStatus(ord.status) === 'COURIER_ARRIVED_AT_STORE') && (
                      <button
                        onClick={() => handleStatusChange(ord, 'Yetkazib berilmoqda')}
                        disabled={updatingOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer animate-pulse"
                      >
                        <Truck className={`w-3.5 h-3.5 ${updatingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{updatingOrderId === ord.id ? 'Topshirilmoqda...' : 'Kuryerga topshirish'}</span>
                      </button>
                    )}

                    {toCanonicalStatus(ord.status) === 'OUT_FOR_DELIVERY' && (
                      <button
                        onClick={() => handleStatusChange(ord, 'Yetkazildi')}
                        disabled={updatingOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 ${updatingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{updatingOrderId === ord.id ? 'Yakunlanmoqda...' : 'Yetkazildi'}</span>
                      </button>
                    )}

                    {toCanonicalStatus(ord.status) !== 'DELIVERED' && toCanonicalStatus(ord.status) !== 'CANCELLED' && (
                      <button
                        onClick={() => setCancelConfirmOrder(ord)}
                        disabled={updatingOrderId === ord.id}
                        className="px-2.5 py-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-rose-50 hover:text-rose-600 text-zinc-500 text-xs font-semibold rounded-xl transition-colors cursor-pointer border border-transparent hover:border-rose-200"
                        title="Buyurtmani bekor qilish"
                      >
                        Bekor qilish
                      </button>
                    )}

                    {(toCanonicalStatus(ord.status) === 'CANCELLED' || (ord as any).is_failed || Boolean((ord as any).failure_reason)) && (
                      <button
                        onClick={() => handleRetryOrder(ord)}
                        disabled={retryingOrderId === ord.id}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${retryingOrderId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{retryingOrderId === ord.id ? 'Qayta urinilmoqda...' : 'Qayta urinish (Retry)'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              </SwipeToDelete>
            );
          })
        )}
      </div>

      {/* Order Details & History Modal */}
      {activeOrderModal && (() => {
          const modalTotal = Number(activeOrderModal.total) || 0;
          const modalDeliveryFee = activeOrderModal.delivery_fee !== undefined
            ? Number(activeOrderModal.delivery_fee)
            : Number((activeOrderModal as any).deliveryFee) || 0;
          const modalSubtotal = activeOrderModal.subtotal !== undefined && activeOrderModal.subtotal !== null && !isNaN(Number(activeOrderModal.subtotal))
            ? Number(activeOrderModal.subtotal)
            : Math.max(0, modalTotal - (isNaN(modalDeliveryFee) ? 0 : modalDeliveryFee));

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                  <div>
                    <h3 className="font-bold text-base">
                      Buyurtma #{activeOrderModal.order_number || activeOrderModal.orderNumber || activeOrderModal.id}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {safeFormatDate(activeOrderModal.created_at || (activeOrderModal as any).createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveOrderModal(null)}
                    className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    ✕
                  </button>
                </div>

                {/* Customer & Address Geolocation Block */}
                <div className="mt-4 p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200/70 dark:border-zinc-700/60 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-500 uppercase tracking-wider text-[10px]">
                      Yetkazish manzili & Geolokatsiya
                    </span>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Compass className="w-3 h-3 text-red-500" />
                      <span>GPS / Navigatsiya</span>
                    </span>
                  </div>

                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {(activeOrderModal as any).deliveryAddress?.street
                          ? `${(activeOrderModal as any).deliveryAddress.street} ${(activeOrderModal as any).deliveryAddress.house || ''}`
                          : (activeOrderModal as any).delivery_address?.street
                          ? `${(activeOrderModal as any).delivery_address.street} ${(activeOrderModal as any).delivery_address.house || ''}`
                          : 'Manzil ko‘rsatilmagan'}
                      </p>
                      {((activeOrderModal as any).customerPhone || (activeOrderModal as any).customer_phone) && (
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Aloqa: <a href={`tel:${(activeOrderModal as any).customerPhone || (activeOrderModal as any).customer_phone}`} className="text-red-600 font-semibold">{(activeOrderModal as any).customerPhone || (activeOrderModal as any).customer_phone}</a>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Navigation Action Buttons in Modal */}
                  <div className="pt-2 border-t border-zinc-200/50 dark:border-zinc-700/50 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveMapOrder(activeOrderModal)}
                      className="flex-1 px-3 py-2 bg-zinc-200/80 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-800 dark:text-zinc-100 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Compass className="w-3.5 h-3.5 text-red-500" />
                      <span>Xaritada ochish</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const loc = navigationService.resolveLocation(activeOrderModal);
                        navigationService.openNavigation(
                          navigationService.getPreferredProvider(),
                          loc,
                          'navigate'
                        );
                      }}
                      className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Navigatsiyani boshlash</span>
                    </button>
                  </div>
                </div>

                {/* Order Items Snapshots */}
                <div className="mt-4 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                    Buyurtma tarkibi
                  </h4>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl p-3">
                    {(!activeOrderModal.items || activeOrderModal.items.length === 0) ? (
                      <div className="py-3 text-center text-xs text-zinc-400">
                        Tovarlar tarkibi mavjud emas
                      </div>
                    ) : (
                      activeOrderModal.items.map((item, idx) => {
                        const itemPrice = Number(item.price_snapshot || item.price) || 0;
                        const itemQty = Number(item.quantity) || 1;
                        const itemSubtotal = Number(item.subtotal || item.total) || (itemPrice * itemQty);
                        return (
                          <div key={idx} className="py-2 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              {item.image_snapshot || item.image ? (
                                <img
                                  src={item.image_snapshot || item.image}
                                  alt=""
                                  className="w-8 h-8 rounded-lg object-cover"
                                  onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-xs">
                                  📦
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                  {item.product_name_snapshot || item.nameUz || (item as any).name || 'Mahsulot'}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  {formatMoney(itemPrice)} × {itemQty} {item.unit_snapshot || item.unit || 'dona'}
                                </div>
                              </div>
                            </div>
                            <div className="font-bold text-zinc-900 dark:text-zinc-100">
                              {formatMoney(itemSubtotal)}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Total calculation */}
                <div className="mt-3 p-3 bg-red-50 dark:bg-red-950/30 rounded-2xl border border-red-100 dark:border-red-900/40 text-xs space-y-1">
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                    <span>Mahsulotlar:</span>
                    <span>{formatMoney(modalSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                    <span>Yetkazib berish:</span>
                    <span>{formatMoney(modalDeliveryFee)}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-300">
                    <span>To‘lov turi / holati:</span>
                    <span className="font-semibold">
                      {String(activeOrderModal.payment_method || (activeOrderModal as any).paymentMethod || 'Naqd')} •{' '}
                      {String(activeOrderModal.payment_status || (activeOrderModal as any).paymentStatus || '').toUpperCase() === 'PAID'
                        ? 'To‘langan'
                        : 'Kutilmoqda'}
                    </span>
                  </div>
                  {Number((activeOrderModal as any).cashback_earned ?? (activeOrderModal as any).cashbackAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                      <span>Hisoblangan keshbek:</span>
                      <span>+{formatMoney(Number((activeOrderModal as any).cashback_earned ?? (activeOrderModal as any).cashbackAmount ?? 0))}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-red-600 dark:text-red-400 text-sm pt-1 border-t border-red-200/60 dark:border-red-800/60">
                    <span>Jami summa:</span>
                    <span>{formatMoney(modalTotal)}</span>
                  </div>
                </div>

            {/* Delivery Route & Calculation Snapshot (Admin Engine Debug View) */}
            <div className="mt-4 p-3.5 bg-blue-50/70 dark:bg-blue-950/30 rounded-2xl border border-blue-200/80 dark:border-blue-900/50 text-xs space-y-2">
              <div className="flex items-center justify-between text-blue-900 dark:text-blue-200 font-bold">
                <span className="flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-blue-600" />
                  <span>Geolokatsiya va Yetkazish Audit (Debug Info)</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 bg-blue-100 dark:bg-blue-900/60 rounded-full text-blue-700 dark:text-blue-300">
                  {activeOrderModal.calculation_source || (activeOrderModal as any).delivery_address_snapshot?.calculation_source || 'GPS'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div className="bg-white/80 dark:bg-zinc-800/80 p-2 rounded-xl border border-blue-100 dark:border-zinc-700/60">
                  <span className="text-zinc-500 block text-[10px]">Do‘kon GPS (Fixed Origin):</span>
                  <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                    {navigationService.getFixedStoreOrigin().latitude},{' '}
                    {navigationService.getFixedStoreOrigin().longitude}
                  </span>
                  <span className="text-[10px] text-zinc-400 block mt-0.5 truncate">
                    {navigationService.getFixedStoreOrigin().name} — {navigationService.getFixedStoreOrigin().city}, {navigationService.getFixedStoreOrigin().street}
                  </span>
                </div>

                <div className="bg-white/80 dark:bg-zinc-800/80 p-2 rounded-xl border border-blue-100 dark:border-zinc-700/60">
                  <span className="text-zinc-500 block text-[10px]">Mijoz GPS (Destination):</span>
                  <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                    {activeOrderModal.customer_latitude ?? (activeOrderModal as any).customerLatitude ?? (activeOrderModal as any).delivery_latitude ?? (activeOrderModal as any).delivery_address_snapshot?.latitude ?? '—'},{' '}
                    {activeOrderModal.customer_longitude ?? (activeOrderModal as any).customerLongitude ?? (activeOrderModal as any).delivery_longitude ?? (activeOrderModal as any).delivery_address_snapshot?.longitude ?? '—'}
                  </span>
                  <span className="text-[10px] text-zinc-400 block mt-0.5 truncate">
                    {(activeOrderModal as any).delivery_address_snapshot?.full_address || (activeOrderModal as any).deliveryAddress?.street || 'Mijoz manzili'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] pt-0.5">
                <div className="bg-white/80 dark:bg-zinc-800/80 p-2 rounded-xl border border-blue-100 dark:border-zinc-700/60 text-center">
                  <span className="text-zinc-500 block text-[10px]">Masofa (Distance):</span>
                  <span className="font-extrabold text-blue-700 dark:text-blue-400">
                    {typeof activeOrderModal.distance_km === 'number'
                      ? (activeOrderModal.distance_km < 0.05 ? `${activeOrderModal.distance_km} km (Do‘kon yonida)` : `${activeOrderModal.distance_km} km`)
                      : typeof (activeOrderModal as any).delivery_distance_km === 'number'
                      ? `${(activeOrderModal as any).delivery_distance_km} km`
                      : '0.00 km'}
                  </span>
                </div>

                <div className="bg-white/80 dark:bg-zinc-800/80 p-2 rounded-xl border border-blue-100 dark:border-zinc-700/60 text-center">
                  <span className="text-zinc-500 block text-[10px]">ETA (Kutilgan vaqt):</span>
                  <span className="font-extrabold text-amber-700 dark:text-amber-400">
                    {(activeOrderModal as any).delivery_duration_text || (activeOrderModal.estimated_delivery_minutes ? `~${activeOrderModal.estimated_delivery_minutes} min` : '15–20 min')}
                  </span>
                </div>

                <div className="bg-white/80 dark:bg-zinc-800/80 p-2 rounded-xl border border-blue-100 dark:border-zinc-700/60 text-center">
                  <span className="text-zinc-500 block text-[10px]">Yetkazish narxi:</span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    {formatMoney(activeOrderModal.delivery_fee ?? (activeOrderModal as any).deliveryFee ?? 0)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400 pt-1 border-t border-blue-200/50 dark:border-zinc-700/50">
                <span>Manba: <strong className="font-semibold text-zinc-700 dark:text-zinc-300">{activeOrderModal.calculation_source || (activeOrderModal as any).delivery_address_snapshot?.calculation_source || 'GPS'}</strong></span>
                <span>Vaqt: <strong className="font-mono text-zinc-700 dark:text-zinc-300">{activeOrderModal.calculation_timestamp || (activeOrderModal as any).delivery_address_snapshot?.calculation_timestamp || activeOrderModal.created_at || '—'}</strong></span>
              </div>
            </div>

            {/* Status History Timeline */}
            <div className="mt-5 space-y-2">
              <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Holatlar tarixi (Log)</span>
              </h4>

              <div className="space-y-2 pl-2 border-l-2 border-red-500/30 ml-2 py-1">
                {(activeOrderModal.status_history || activeOrderModal.statusHistory || []).map(
                  (hist, i) => (
                    <div key={i} className="relative pl-3 text-xs">
                      <div className="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-red-600 ring-4 ring-white dark:ring-zinc-900" />
                      <div className="font-bold text-zinc-900 dark:text-zinc-100">
                        {hist.status}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {hist.comment || hist.noteUz}
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">
                        {safeFormatTime(hist.created_at || hist.timestamp)}
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Failure & Retry Section in Modal */}
            {(activeOrderModal.status === 'Bekor qilindi' || (activeOrderModal as any).is_failed || Boolean((activeOrderModal as any).failure_reason)) && (
              <div className="mt-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Xatolik tufayli to‘xtatilgan</span>
                  {(activeOrderModal as any).retry_count ? (
                    <span className="ml-auto font-mono text-[10px] text-rose-500">
                      Urinishlar: {(activeOrderModal as any).retry_count}
                    </span>
                  ) : null}
                </div>
                <p className="text-rose-600 dark:text-rose-400 font-mono text-xs">
                  {(activeOrderModal as any).failure_reason || 'To‘lov yoki zaxira tekshiruvida xatolik yuz bergan'}
                </p>
                <button
                  onClick={() => handleRetryOrder(activeOrderModal)}
                  disabled={retryingOrderId === activeOrderModal.id}
                  className="w-full py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retryingOrderId === activeOrderModal.id ? 'animate-spin' : ''}`} />
                  <span>{retryingOrderId === activeOrderModal.id ? 'Qayta urinilmoqda...' : 'Buyurtmani qayta ishga tushirish (Retry)'}</span>
                </button>
              </div>
            )}

            {/* Change Status Selector */}
            <div className="mt-5 pt-4 border-t border-zinc-100 dark:border-zinc-800">
              <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                Holatni to‘g‘ridan-to‘g‘ri o‘zgartirish:
              </label>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_PIPELINE.map((st) => (
                  <button
                    key={st}
                    onClick={() => handleStatusChange(activeOrderModal, st)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all ${
                      activeOrderModal.status === st
                        ? 'bg-red-600 text-white font-bold'
                        : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    })()}

      {/* Courier Assignment Modal */}
      {courierModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-md p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Kuryer biriktirish</h3>
                  <p className="text-xs text-zinc-400">
                    Buyurtma #{courierModalOrder.order_number || courierModalOrder.orderNumber}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCourierModalOrder(null)}
                className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-zinc-500">Mavjud faol kuryerlar ro‘yxati:</p>
              {couriers.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-400 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl">
                  Faol kuryerlar topilmadi
                </div>
              ) : (
                couriers.map((c) => {
                  const displayName = c.fullName || c.name || c.username;
                  const tgUser = c.telegramUsername ? `@${c.telegramUsername}` : c.telegramId ? `ID: ${c.telegramId}` : '';
                  const phone = c.phoneNumber || c.phone || 'Telefon kiritilmagan';
                  const isBusy = c.status === 'in_delivery';

                  return (
                    <div
                      key={c.id}
                      className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200/70 dark:border-zinc-700/60 flex items-center justify-between hover:border-amber-400 transition-all"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-xs flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{displayName}</span>
                          {tgUser && (
                            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono">
                              {tgUser}
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.2 text-[9px] font-bold rounded-md ${
                              isBusy
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isBusy ? 'Band (Yo‘lda)' : 'Faol'}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 flex items-center gap-2 mt-0.5">
                          <span>{phone}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleAssignCourier(courierModalOrder, c.id)}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                      >
                        Biriktirish
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Logs Modal */}
      {auditModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-600/10 text-red-600 flex items-center justify-center font-bold">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Audit & Tarix jurnali</h3>
                  <p className="text-xs text-zinc-400">
                    Buyurtma #{auditModalOrder.order_number || auditModalOrder.orderNumber}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAuditModalOrder(null)}
                className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {auditModalLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-400 bg-zinc-50 dark:bg-zinc-800/40 rounded-xl">
                Ushbu buyurtma bo‘yicha audit yozuvlari hali mavjud emas
              </div>
            ) : (
              <div className="space-y-2.5 pl-3 border-l-2 border-red-500/30 ml-2 py-1">
                {auditModalLogs.map((log, idx) => (
                  <div key={log.id || idx} className="relative pl-3 text-xs space-y-0.5">
                    <div className="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-red-600 ring-4 ring-white dark:ring-zinc-900" />
                    <div className="flex items-center justify-between font-bold text-zinc-800 dark:text-zinc-200">
                      <span>{log.action}</span>
                      <span className="text-[10px] text-zinc-400 font-mono">
                        {safeFormatTime(log.created_at)}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Kim: <span className="font-semibold text-zinc-700 dark:text-zinc-300">{log.user_name || 'Tizim'}</span>{' '}
                      ({log.role})
                    </div>
                    {(log.old_value || log.new_value) && (
                      <div className="text-[11px] text-zinc-400">
                        {log.old_value ? `"${log.old_value}"` : 'Boshlang‘ich'} ➔{' '}
                        <span className="text-red-600 font-semibold">"{log.new_value}"</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Tracking Modal for Admin */}
      {activeLiveTrackingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg p-5 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-bold">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Jonli Kuryer GPS Kuzatuvi</h3>
                  <p className="text-xs text-zinc-400">
                    Buyurtma #{activeLiveTrackingOrder.order_number || activeLiveTrackingOrder.orderNumber}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveLiveTrackingOrder(null)}
                className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <DeliveryTrackingMap
              order={activeLiveTrackingOrder}
              customerAddress={
                activeLiveTrackingOrder.customerAddress ||
                (activeLiveTrackingOrder as any).delivery_address?.fullAddress ||
                (activeLiveTrackingOrder as any).deliveryAddress?.address ||
                (activeLiveTrackingOrder as any).address?.fullAddress
              }
              showStoreRoute={true}
            />
          </div>
        </div>
      )}

      {/* Map & Geolocation Navigation Modal */}
      <MapNavigationModal
        isOpen={Boolean(activeMapOrder)}
        onClose={() => setActiveMapOrder(null)}
        locationSource={activeMapOrder}
        orderNumber={(activeMapOrder as any)?.order_number || (activeMapOrder as any)?.orderNumber}
        recipientName={(activeMapOrder as any)?.customer_name || (activeMapOrder as any)?.customerName}
        recipientPhone={(activeMapOrder as any)?.customer_phone || (activeMapOrder as any)?.customerPhone}
        isCourierMode={true}
      />

      {/* Premium POS Receipt Studio Modal */}
      {receiptOrder && (
        <PremiumReceiptModal
          isOpen={Boolean(receiptOrder)}
          onClose={() => setReceiptOrder(null)}
          initialData={{
            storeName: 'Bosh Do‘kon',
            storeAddress: 'Chirchiq shahri, Sahovat ko‘chasi (Pedagogika yotoqxonasi, ro‘parasi)',
            date: new Date(receiptOrder.created_at || receiptOrder.createdAt || Date.now()).toLocaleDateString('uz-UZ'),
            time: new Date(receiptOrder.created_at || receiptOrder.createdAt || Date.now()).toLocaleTimeString('uz-UZ', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            receiptNumber: (receiptOrder as any).receipt_number || `SHR-REC-${(receiptOrder.order_number || receiptOrder.orderNumber || receiptOrder.id).slice(-5)}`,
            cashier: 'Online Operator',
            customer: (receiptOrder as any).customer?.name || (receiptOrder as any).customerName || 'Online xaridor',
            customerPhone: (receiptOrder as any).customer?.phone || (receiptOrder as any).customerPhone,
            paymentMethod: (receiptOrder as any).payment_method || (receiptOrder as any).paymentMethod || 'Click',
            items: (receiptOrder.items || []).map((it: any) => ({
              productName: it.product_name || it.productName || it.name || 'Tovar',
              quantity: it.quantity || 1,
              price: it.price || 0,
              total: (it.quantity || 1) * (it.price || 0),
            })),
            totalAmount: Number(receiptOrder.total) || 0,
            cashbackEarned: Math.round((Number(receiptOrder.total) || 0) * 0.01),
            cashbackRedeemed: 0,
            netPaidAmount: Number(receiptOrder.total) || 0,
            telegramBot: '@SaharUz_bot',
            instagram: '@Sahar_uz_',
          }}
        />
      )}
      {cancelConfirmOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h4 className="font-bold text-sm">Buyurtmani bekor qilish</h4>
                <p className="text-xs text-zinc-500 font-mono">#{cancelConfirmOrder.order_number || cancelConfirmOrder.id}</p>
              </div>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Haqiqatan ham ushbu buyurtmani bekor qilmoqchimisiz? Tovarlar avtomatik ombor balansiga qaytariladi va keshbek bekor qilinadi.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCancelConfirmOrder(null)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                Yo‘q, qolsin
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = cancelConfirmOrder;
                  setCancelConfirmOrder(null);
                  handleStatusChange(target, 'Bekor qilindi');
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
              >
                Ha, bekor qilinsin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
