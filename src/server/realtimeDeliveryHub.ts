/**
 * SAHAR.UZ Real-Time Delivery Tracking WebSocket Hub
 * Provides zero-latency bi-directional streaming between Couriers, Customers, and Admins.
 * Slogan: "Sahardan arzon narxlar!"
 */

import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from '../services/database';
import { calculateRoadRoute, CANONICAL_CHIRCHIQ_HUB } from './geoRoutingEngine';

export interface TrackingClient {
  ws: WebSocket;
  clientType: 'courier' | 'admin' | 'cashier' | 'customer';
  courierId?: string;
  telegramId?: number | string;
  orderId?: string;
  customerId?: string;
  branch?: string;
  isAlive: boolean;
}

class RealtimeDeliveryHub {
  private wss: WebSocketServer | null = null;
  private clients: Set<TrackingClient> = new Set();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  public init(server: HttpServer): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      server,
      path: '/ws/tracking',
    });

    this.wss.on('connection', (ws: WebSocket, req) => {
      const client: TrackingClient = {
        ws,
        clientType: 'customer',
        isAlive: true,
      };

      this.clients.add(client);

      ws.on('pong', () => {
        client.isAlive = true;
      });

      ws.on('message', async (messageData: string) => {
        try {
          const raw = messageData.toString();
          const data = JSON.parse(raw);
          await this.handleClientMessage(client, data);
        } catch (err) {
          console.warn('[RealtimeDeliveryHub Parse Error]', err);
        }
      });

      ws.on('close', () => {
        this.clients.delete(client);
      });

      ws.on('error', (err) => {
        console.warn('[RealtimeDeliveryHub WS Client Error]', err);
        this.clients.delete(client);
      });

      // Send initial acknowledgement
      this.safeSend(client.ws, {
        type: 'connection_ack',
        message: 'SAHAR.UZ Jonli yetkazib berish tizimiga ulandi',
        timestamp: new Date().toISOString(),
      });
    });

    // 25-second Heartbeat
    this.heartbeatInterval = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          try {
            client.ws.terminate();
          } catch {
            // ignore
          }
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          this.clients.delete(client);
        }
      }
    }, 25000);

    console.log('[RealtimeDeliveryHub] 🚀 Real-time WebSocket delivery hub mounted at /ws/tracking');
  }

  private async handleClientMessage(client: TrackingClient, data: any): Promise<void> {
    if (!data || !data.type) return;

    switch (data.type) {
      // 1. Customer subscribes to an order
      case 'subscribe_order': {
        client.clientType = 'customer';
        client.orderId = data.orderId;
        client.customerId = data.customerId;
        this.safeSend(client.ws, {
          type: 'subscribed_order',
          orderId: data.orderId,
          success: true,
        });

        // Send current tracking snapshot immediately
        if (data.orderId) {
          const snapshot = await this.getOrderTrackingSnapshot(data.orderId);
          if (snapshot) {
            this.safeSend(client.ws, {
              type: 'tracking_snapshot',
              data: snapshot,
            });
          }
        }
        break;
      }

      // 2. Admin subscribes to all orders
      case 'subscribe_admin': {
        client.clientType = 'admin';
        this.safeSend(client.ws, {
          type: 'subscribed_admin',
          success: true,
        });
        break;
      }

      // 2b. Cashier subscribes to branch orders
      case 'subscribe_cashier': {
        client.clientType = 'cashier';
        client.branch = data.branch;
        this.safeSend(client.ws, {
          type: 'subscribed_cashier',
          branch: data.branch,
          success: true,
        });
        break;
      }

      // 3. Courier authentication
      case 'auth_courier': {
        client.clientType = 'courier';
        client.courierId = data.courierId;
        client.telegramId = data.telegramId;
        this.safeSend(client.ws, {
          type: 'courier_authenticated',
          courierId: data.courierId,
          success: true,
        });
        break;
      }

      // 4. Courier GPS Location Ping over WebSocket
      case 'courier_location': {
        const { orderId, courierId, latitude, longitude, accuracy, speed, heading } = data;
        await this.processCourierLocationPing({
          orderId,
          courierId: courierId || client.courierId,
          latitude,
          longitude,
          accuracy,
          speed,
          heading,
        });
        break;
      }

      // 5. Ping
      case 'ping': {
        this.safeSend(client.ws, { type: 'pong', timestamp: Date.now() });
        break;
      }

      default:
        break;
    }
  }

  /**
   * Process a GPS location ping from a courier (called via WebSocket OR via HTTP REST)
   */
  public async processCourierLocationPing(params: {
    orderId?: string;
    courierId: string;
    courierName?: string;
    latitude: number;
    longitude: number;
    accuracy?: number;
    speed?: number;
    heading?: number;
  }): Promise<{ success: boolean; error?: string; location?: any }> {
    const { orderId, courierId, latitude, longitude, accuracy, speed, heading } = params;

    if (isNaN(latitude) || isNaN(longitude)) {
      return { success: false, error: 'Noto‘g‘ri koordinatalar' };
    }

    const courier = db.getCourierById(courierId) || db.getCourierByTelegramId(courierId);
    const effectiveCourierId = courier?.id || courierId;
    const effectiveCourierName = courier?.fullName || params.courierName || 'Kuryer';

    // Verify order assignment and tracking eligibility if orderId is provided
    let order = orderId ? db.getOrderById(orderId) : undefined;
    if (order) {
      if (order.courier_id && order.courier_id !== effectiveCourierId && order.courierId !== effectiveCourierId) {
        return { success: false, error: 'Siz ushbu buyurtmaga biriktirilmagansiz!' };
      }

      // Tracking strictly begins after courier has started the delivery (COURIER_STARTED / Yetkazib berilmoqda)
      const isTrackingEligible =
        order.tracking_status === 'ACTIVE' ||
        ['Yetkazib berilmoqda', 'IN_TRANSIT', 'COURIER_STARTED', 'Yo‘lga chiqdi'].includes(order.status as string);

      if (!isTrackingEligible) {
        // Update general courier location, but do NOT attach/broadcast active order tracking until COURIER_STARTED
        db.updateCourierPosition(effectiveCourierId, latitude, longitude);
        return {
          success: true,
          error: 'Buyurtma uchun jonli yetkazish hali boshlanmagan (Kuryer "Yo‘lga chiqdim" bosishi kutilmoqda)',
        };
      }
    }

    // Record GPS location in database
    const recorded = db.recordCourierLocation({
      courier_id: effectiveCourierId,
      courier_name: effectiveCourierName,
      order_id: orderId || '',
      latitude,
      longitude,
      accuracy: accuracy || 10,
      speed: speed || 0,
      heading: heading || 0,
    });

    // Update courier profile's current location
    db.updateCourierPosition(effectiveCourierId, latitude, longitude);

    // Calculate real road route if linked to active order
    let routeData: any = undefined;
    if (order && order.delivery_latitude && order.delivery_longitude) {
      try {
        const road = await calculateRoadRoute(order.delivery_latitude, order.delivery_longitude, {
          latitude,
          longitude,
          address: 'Kuryer jonli joylashuvi',
        });
        if (road && road.success) {
          routeData = {
            remaining_distance_meters: road.distanceMeters,
            remaining_distance_km: road.distanceKm,
            eta_minutes: road.durationMinutes,
            eta_seconds: road.durationSeconds,
            duration_text: road.durationText,
            coordinates: road.coordinates,
          };
        }
      } catch (err) {
        console.warn('[RealtimeDeliveryHub Route Calc Error]', err);
      }
    }

    // Broadcast update to Admin and Customer listeners
    const payload = {
      type: 'courier_location_updated',
      orderId: orderId || '',
      courier: {
        id: effectiveCourierId,
        name: effectiveCourierName,
        phone: courier?.phoneNumber || order?.courier_phone || '',
        telegramId: courier?.telegramId || order?.courier_telegram_id,
        telegramUsername: courier?.telegramUsername || order?.courier_telegram_username,
        latitude,
        longitude,
        accuracy: accuracy || 10,
        speed: speed || 0,
        heading: heading || 0,
        updated_at: recorded.created_at,
      },
      route: routeData,
      status: order?.status || 'Yetkazib berilmoqda',
      timestamp: new Date().toISOString(),
    };

    this.broadcastToOrderAndAdmin(orderId, payload);

    return { success: true, location: recorded };
  }

  private matchesCashierBranch(clientBranchRaw?: string, orderData?: any): boolean {
    const clientRaw = String(clientBranchRaw || '').trim();
    if (!clientRaw) return false;
    const orderRaw = String(
      orderData?.branch_id || orderData?.branchId || orderData?.branch || orderData?.branch_name || orderData?.branchName || ''
    ).trim();
    if (!orderRaw) return false;
    const clientBr = db.resolveBranchRef(clientRaw)?.id || clientRaw.toLowerCase();
    const orderBr = db.resolveBranchRef(orderRaw)?.id || orderRaw.toLowerCase();
    return clientBr === orderBr;
  }

  private matchesCourierBranch(courierId?: string, orderData?: any): boolean {
    if (!courierId) return false;
    const courier = db.getCourierById(courierId) || db.getCourierByTelegramId(courierId);
    if (!courier) return false;
    if (!orderData) return true;
    return db.isCourierAuthorizedForOrder(courier, orderData);
  }

  /**
   * Broadcast a new online order to Admins and the specific Branch Cashiers
   */
  public broadcastNewOrder(order: any): void {
    const payload = {
      type: 'NEW_ORDER_CREATED',
      orderId: order.id,
      orderNumber: order.order_number || order.orderNumber || order.id,
      branch_id: order.branch_id || order.branchId,
      branch: order.branch || order.branch_name || order.branchName || 'Bosh Do‘kon',
      total: order.total || 0,
      subtotal: order.subtotal || 0,
      deliveryMethod: order.delivery_method || 'standard',
      customerName: order.customer?.name || order.customerName || 'Mijoz',
      customerPhone: order.customer?.phone || order.customerPhone || '',
      itemsCount: Array.isArray(order.items) ? order.items.length : 1,
      createdAt: order.created_at || new Date().toISOString(),
      timestamp: new Date().toISOString(),
      order,
    };

    const message = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      // 1. Admins receive orders (branch-filtered if admin client set a branch)
      if (client.clientType === 'admin') {
        if (!client.branch || this.matchesCashierBranch(client.branch, order)) {
          this.safeSend(client.ws, message);
        }
        continue;
      }

      // 2. Branch Cashier receives ONLY their branch orders
      if (client.clientType === 'cashier') {
        if (this.matchesCashierBranch(client.branch, order)) {
          this.safeSend(client.ws, message);
        }
      }
    }

    // 3. Broadcast to branch-authorized couriers for delivery orders
    const isPickup =
      order.delivery_method === 'pickup' ||
      order.deliveryMethod === 'pickup' ||
      (order as any).deliveryType === 'PICKUP' ||
      (order as any).delivery_type === 'PICKUP';

    if (!isPickup) {
      this.broadcastOrderAvailableForCourier(order.id, order);
      this.broadcastToAllCouriers({
        type: 'NEW_ORDER_CREATED',
        ...payload,
      }, order);
    }
  }

  /**
   * Broadcast to connected couriers authorized for the order branch (or all if no branch context)
   */
  public broadcastToAllCouriers(payload: any, orderData?: any): void {
    const message = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN && client.clientType === 'courier') {
        if (orderData && client.courierId && !this.matchesCourierBranch(client.courierId, orderData)) {
          continue;
        }
        this.safeSend(client.ws, message);
      }
    }
  }

  /**
   * Broadcast an order lifecycle status update (e.g. Courier Assigned, Accepted, Arrived At Store, In Transit, Delivered)
   */
  public broadcastOrderStatusUpdate(orderId: string, status: string, orderData?: any): void {
    const s = String(status || '').trim().toUpperCase();
    let specificType = 'order_status_updated';
    let dotType = 'order.status.updated';

    if (
      s === 'AT_STORE' ||
      s === 'COURIER_ARRIVED_AT_STORE' ||
      s === 'ARRIVED_AT_STORE' ||
      s === 'KURYER DO‘KONDA' ||
      s === 'KURYER DO\'KONDA' ||
      s === 'KURYER YETIB KELDI' ||
      s === 'DO‘KONGA YETIB KELDI'
    ) {
      specificType = 'courier_arrived_at_store';
      dotType = 'courier.arrived_at_store';
    } else if (
      s === 'PICKUP_CONFIRMED' ||
      s === 'PICKED_UP' ||
      s === 'COURIER_PICKED_UP' ||
      s === 'KURYERGA TOPSHIRILDI' ||
      s === 'OMBORDAN OLINDI'
    ) {
      specificType = 'order_pickup_confirmed';
      dotType = 'order.pickup.confirmed';
    } else if (
      s === 'OUT_FOR_DELIVERY' ||
      s === 'ON_THE_WAY' ||
      s === 'DELIVERING' ||
      s === 'YETKAZIB BERILMOQDA' ||
      s === 'YO‘LGA CHIQDI'
    ) {
      specificType = 'order_out_for_delivery';
      dotType = 'order.out_for_delivery';
    } else if (s === 'DELIVERED' || s === 'YETKAZILDI' || s === 'COMPLETED') {
      specificType = 'order_delivered';
      dotType = 'order.delivered';
    }

    const payload = {
      type: 'order_status_updated', // base compatibility
      specificType,
      dotType,
      orderId,
      status,
      order: orderData,
      timestamp: new Date().toISOString(),
    };

    // Broadcast base update
    this.broadcastToOrderAndAdmin(orderId, payload, orderData);

    // If specific event (e.g. courier.arrived_at_store), also send with specific type
    if (specificType !== 'order_status_updated') {
      const specificPayload = {
        ...payload,
        type: specificType,
        event: dotType,
      };
      this.broadcastToOrderAndAdmin(orderId, specificPayload, orderData);
    }
  }

  /**
   * Broadcast that a new order is available for couriers in the pool
   */
  public broadcastOrderAvailableForCourier(orderId: string, orderData: any): void {
    const payload = {
      type: 'order_available_for_courier',
      orderId,
      order: orderData,
      timestamp: new Date().toISOString(),
    };
    this.broadcastToAllCouriers(payload, orderData);
    // Also notify admins
    for (const client of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN && client.clientType === 'admin') {
        if (!client.branch || this.matchesCashierBranch(client.branch, orderData)) {
          this.safeSend(client.ws, JSON.stringify(payload));
        }
      }
    }
  }

  /**
   * Broadcast that an order was claimed by a courier
   */
  public broadcastOrderClaimed(orderId: string, courierId: string, orderData?: any): void {
    const payload = {
      type: 'order_claimed',
      orderId,
      courierId,
      order: orderData,
      timestamp: new Date().toISOString(),
    };
    this.broadcastToAllCouriers(payload, orderData);
  }

  private broadcastToOrderAndAdmin(orderId: string | undefined, payload: any, orderData?: any): void {
    const message = JSON.stringify(payload);
    const assignedCourierId = orderData?.courier_id || orderData?.courierId;
    const isUnassignedOrAvailable = !assignedCourierId || ['Tayyor', 'Qabul qilindi', 'Tayyorlanmoqda', 'COURIER_OFFERED', 'Kuryerga berildi'].includes(payload.status);

    for (const client of this.clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      // 1. Send to Admins (scoped if admin selected a branch)
      if (client.clientType === 'admin') {
        if (!client.branch || !orderData || this.matchesCashierBranch(client.branch, orderData)) {
          this.safeSend(client.ws, message);
        }
        continue;
      }

      // 2. Send to Cashiers (canonical branch isolation)
      if (client.clientType === 'cashier') {
        if (!orderData || this.matchesCashierBranch(client.branch, orderData)) {
          this.safeSend(client.ws, message);
          continue;
        }
      }

      // 3. Send to Customer tracking this order
      if (client.clientType === 'customer' && orderId && client.orderId === orderId) {
        this.safeSend(client.ws, message);
        continue;
      }

      // 4. Send to Couriers (branch-isolated)
      if (client.clientType === 'courier') {
        if (orderData && client.courierId && !this.matchesCourierBranch(client.courierId, orderData)) {
          continue;
        }
        if (
          (orderId && client.orderId === orderId) ||
          (assignedCourierId && client.courierId === assignedCourierId) ||
          isUnassignedOrAvailable
        ) {
          this.safeSend(client.ws, message);
          continue;
        }
      }
    }
  }

  public async getOrderTrackingSnapshot(orderId: string): Promise<any | null> {
    const order = db.getOrderById(orderId);
    if (!order) return null;

    const courierLoc = db.getLatestCourierLocationForOrder(orderId);
    const courier = order.courier_id
      ? db.getCourierById(order.courier_id) || db.getCourierByTelegramId(order.courier_id)
      : undefined;

    const config = db.getDeliveryConfig();
    const hub = {
      latitude: config.warehouseLatitude || CANONICAL_CHIRCHIQ_HUB.latitude,
      longitude: config.warehouseLongitude || CANONICAL_CHIRCHIQ_HUB.longitude,
      name: CANONICAL_CHIRCHIQ_HUB.name,
      address: config.warehouseAddress || CANONICAL_CHIRCHIQ_HUB.address,
    };

    let remainingKm = order.delivery_distance_km || 3.5;
    let etaMins = order.delivery_duration_minutes || 20;
    let durationText = order.delivery_duration_text || `~${etaMins} daqiqa`;
    let coordinates: [number, number][] = [];

    const originLat = courierLoc?.location?.latitude || hub.latitude;
    const originLon = courierLoc?.location?.longitude || hub.longitude;

    if (order.delivery_latitude && order.delivery_longitude) {
      try {
        const road = await calculateRoadRoute(order.delivery_latitude, order.delivery_longitude, {
          latitude: originLat,
          longitude: originLon,
          address: courierLoc?.location ? 'Kuryer joylashuvi' : hub.address,
        });
        if (road && road.success) {
          remainingKm = road.distanceKm;
          etaMins = road.durationMinutes;
          durationText = road.durationText;
          coordinates = road.coordinates || [];
        }
      } catch (e) {
        // fallback
      }
    }

    return {
      order_id: order.id,
      order_number: order.order_number || order.orderNumber,
      status: order.status,
      is_in_transit: ['IN_TRANSIT', 'Yetkazib berilmoqda', 'Yo‘lga chiqdi', 'COURIER_ON_THE_WAY'].includes(order.status),
      courier: courier || order.courier_id
        ? {
            id: order.courier_id || courier?.id,
            name: order.courier_name || courier?.fullName || 'Kuryer',
            phone: order.courier_phone || courier?.phoneNumber,
            telegramId: order.courier_telegram_id || courier?.telegramId,
            telegramUsername: order.courier_telegram_username || courier?.telegramUsername,
            latitude: courierLoc?.location?.latitude || courier?.currentLatitude || hub.latitude,
            longitude: courierLoc?.location?.longitude || courier?.currentLongitude || hub.longitude,
            speed: courierLoc?.location?.speed || 0,
            heading: courierLoc?.location?.heading || 0,
            accuracy: courierLoc?.location?.accuracy || 10,
            updated_at: courierLoc?.location?.created_at || courier?.lastLocationAt,
          }
        : undefined,
      route: {
        remaining_distance_km: remainingKm,
        eta_minutes: etaMins,
        duration_text: durationText,
        coordinates,
      },
      hub,
      destination: {
        latitude: order.delivery_latitude,
        longitude: order.delivery_longitude,
        address: order.deliveryAddress?.address || order.customerAddress,
      },
    };
  }

  private safeSend(ws: WebSocket, payload: any): void {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
        ws.send(message);
      }
    } catch (err) {
      console.warn('[RealtimeDeliveryHub Send Error]', err);
    }
  }

  public shutdown(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
  }
}

export const realtimeDeliveryHub = new RealtimeDeliveryHub();
