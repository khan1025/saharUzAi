import { db } from './database';
import { Order, OrderItem, OrderStatus, DeliveryMethod, DeliveryType, DeliveryAddress, Customer } from '../types';
import { deliveryService } from './deliveryService';
import { telegramService } from './telegramService';
import { notificationService } from './notificationService';
import { referralService } from './referralService';
import { promotionService } from './promotionService';
import { bundleService } from './bundleService';
import { authService } from './authService';

export interface CreateOrderPayload {
  customerId: string;
  telegram_user_id?: string;
  telegramUserId?: string;
  telegramId?: string;
  customerName: string;
  customerPhone: string;
  addressId?: string;
  newAddress?: Partial<DeliveryAddress>;
  deliveryAddress?: Partial<DeliveryAddress>;
  deliveryMethod: DeliveryMethod;
  deliveryType?: DeliveryType;
  pickupBranchId?: string;
  pickupBranchName?: string;
  pickupBranchAddress?: string;
  paymentMethod?: 'cash_on_delivery' | 'click' | 'payme' | 'xazna' | 'paynet' | 'card' | string;
  payment_method?: 'cash_on_delivery' | 'click' | 'payme' | 'xazna' | 'paynet' | 'card' | string;
  deliveryTimeSlot?: string;
  deliverySlotId?: string;
  deliveryDate?: string;
  deliveryStartTime?: string;
  deliveryEndTime?: string;
  comment?: string;
  checkoutQuote?: { branchId?: string; deliveryFee: number; subtotal: number };
  webCampaign?: Record<string,unknown>;
  promoCode?: string;
  promo_code?: string;
  discountAmount?: number;
  discount_amount?: number;
  delivery_distance_km?: number;
  delivery_distance_meters?: number;
  distanceKm?: number;
  delivery_duration_minutes?: number;
  durationMinutes?: number;
  delivery_duration_text?: string;
  durationText?: string;
  delivery_latitude?: number;
  latitude?: number;
  delivery_longitude?: number;
  longitude?: number;
  delivery_zone_name?: string;
  zoneName?: string;
  branchId?: string;
  branch_id?: string;
  fulfillment_type?: 'DELIVERY' | 'PICKUP';
  branch_assignment_type?: 'AUTO' | 'MANUAL';
  branch?: string;
  branchName?: string;
  branch_name?: string;
  branchAddress?: string;
  dispatch_hub_name?: string;
  dispatch_hub_address?: string;
  roadDistanceKm?: number;
  road_distance_km?: number;
  originBranchId?: string;
  origin_branch_id?: string;
  originBranchName?: string;
  origin_branch_name?: string;
  originAddress?: string;
  origin_address?: string;
  originLatitude?: number;
  origin_latitude?: number;
  originLongitude?: number;
  origin_longitude?: number;
  destinationAddress?: string;
  destination_address?: string;
  destinationLatitude?: number;
  destination_latitude?: number;
  destinationLongitude?: number;
  destination_longitude?: number;
  items?: Array<{ productId: string; quantity: number; variantId?: string; variant_id?: string; bundleId?: string; promotionId?: string }>;
}

export interface OrderValidationResult {
  valid: boolean;
  errors: string[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  items: Array<{
    productId: string;
    variantId?: string;
    variantName?: string;
    productName: string;
    unit: string;
    price: number;
    quantity: number;
    subtotal: number;
  }>;
}

export const orderService = {
  getAllOrders(): Order[] {
    return db.getOrders();
  },

  getCustomerOrders(customerId: string, telegramUserId?: string): Order[] {
    if (!customerId && !telegramUserId) return [];
    if (customerId === 'guest-local') return [];
    return db.getOrdersByCustomer(customerId, telegramUserId);
  },

  getOrderById(id: string): Order | undefined {
    return db.getOrderById(id);
  },

  /**
   * Synchronize orders from the central authoritative server with strict customer scoping
   */
  async fetchOrdersFromServer(customerId?: string, telegramUserId?: string): Promise<Order[]> {
    const adminToken = authService.getAdminToken();
    const effectiveTgId = telegramUserId || (typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id : undefined);

    // Security boundary: if not admin and no customer/tgId, do not fetch
    if (!adminToken && (!customerId || customerId === 'guest-local') && !effectiveTgId) {
      return [];
    }

    try {
      const params = new URLSearchParams();
      if (customerId && customerId !== 'guest-local') params.set('customerId', customerId);
      if (effectiveTgId) params.set('telegramUserId', String(effectiveTgId));

      const url = params.toString() ? `/api/orders?${params.toString()}` : '/api/orders';
      const headers: Record<string, string> = { Accept: 'application/json' };

      if (customerId && customerId !== 'guest-local') {
        headers['X-Customer-Id'] = customerId;
      }
      if (effectiveTgId) {
        headers['X-Telegram-User-Id'] = String(effectiveTgId);
      }
      const initDataStr = telegramService.getTelegramInitData();
      if (initDataStr) {
        Object.assign(headers, telegramService.getInitDataHeaders(initDataStr));
      }
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.orders)) {
          if (adminToken && !customerId) {
            db.setOrders(data.orders);
          } else {
            data.orders.forEach((ord: Order) => db.upsertOrder(ord));
          }
          return data.orders;
        }
      }
    } catch (e) {
      console.warn('[OrderService] Fetch orders from server fallback:', e);
    }
    return customerId && customerId !== 'guest-local'
      ? db.getOrdersByCustomer(customerId, effectiveTgId ? String(effectiveTgId) : undefined)
      : (adminToken ? db.getOrders() : []);
  },

  /**
   * Server/Database authoritative validation of order payload
   * Verifies item existence, current in-stock status, and recalculates total from verified database prices.
   */
  validateOrder(payload: CreateOrderPayload): OrderValidationResult {
    const errors: string[] = [];

    // 1. Customer validation
    if (!payload.customerName || !payload.customerName.trim()) {
      errors.push('Mijoz ismi kiritilishi shart');
    }
    if (!payload.customerPhone || payload.customerPhone.trim().length < 9) {
      errors.push('Telefon raqami to‘liq kiritilishi shart');
    }

    // 2. Cart verification:
    // Prioritize explicitly passed payload items (from active state). Fallback to database cart.
    let itemsToVerify: Array<{ productId: string; quantity: number; variantId?: string }> = [];
    if (Array.isArray(payload.items) && payload.items.length > 0) {
      itemsToVerify = payload.items.filter((it) => it && it.productId && it.quantity > 0).map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
        variantId: it.variantId || it.variant_id,
      }));
    } else {
      let dbCart: any[] = db.getCartItems(payload.customerId);
      if (dbCart.length === 0) {
        dbCart = db.getCartItems(db.getActiveCustomerId());
      }
      itemsToVerify = dbCart.map((ci) => ({
        productId: ci.product_id || ci.productId || '',
        quantity: ci.quantity,
        variantId: ci.variant_id || ci.variantId,
      }));
    }

    if (itemsToVerify.length === 0) {
      errors.push('Savatchangiz bo‘sh. Iltimos, mahsulot tanlang.');
    }

    let verifiedSubtotal = 0;
    const verifiedItems: OrderValidationResult['items'] = [];

    for (const item of itemsToVerify) {
      const product = db.getProductById(item.productId);
      if (!product) {
        errors.push(`Mahsulot topilmadi: ${item.productId}`);
        continue;
      }

      // Check if item has a specific variant
      let variant = item.variantId && product.variants ? product.variants.find((v) => v.id === item.variantId) : undefined;
      if (item.variantId && !variant) {
        errors.push('Tanlangan variant mavjud emas. Savatni yangilang.');
        continue;
      }

      if (variant) {
        if (variant.isAvailable === false) {
          errors.push(`"${product.name_uz || product.nameUz} - ${variant.variantName}" hozirda mavjud emas`);
        }
        if ((variant.stockQuantity ?? 0) < item.quantity) {
          errors.push(
            `"${variant.variantName}" omborda yetarli emas (Mavjud: ${variant.stockQuantity ?? 0} dona)`
          );
        }
      } else {
        if (!product.is_available) {
          errors.push(`"${product.name_uz || product.nameUz}" hozirda mavjud emas`);
        }
        if (product.stock_quantity < item.quantity) {
          errors.push(
            `"${product.name_uz || product.nameUz}" omborda yetarli emas (Mavjud: ${product.stock_quantity} ${product.unit})`
          );
        }
      }

      // Check active promotion calculation
      const promoCalc = promotionService.getProductActivePromotion(product.id);
      const regularItemPrice = variant ? variant.price : product.price;
      const effectivePrice = promoCalc.hasPromotion ? promoCalc.discountedPrice : regularItemPrice;
      const itemTotal = effectivePrice * item.quantity;
      verifiedSubtotal += itemTotal;

      const displayName = variant
        ? `${product.name_uz || product.nameUz} (${variant.variantName})`
        : (product.name_uz || product.nameUz);

      verifiedItems.push({
        productId: product.id,
        variantId: variant ? variant.id : undefined,
        variantName: variant ? variant.variantName : undefined,
        productName: displayName,
        unit: product.unit,
        price: effectivePrice,
        quantity: item.quantity,
        subtotal: itemTotal,
      });
    }

    // 3. Minimum order amount check
    // FORMULA: verifiedSubtotal >= minimumOrderAmount
    // Delivery fee is STRICTLY EXCLUDED from this check.
    const deliveryConfig = deliveryService.getConfig();
    const minOrderAmount = deliveryConfig.minOrderAmount || 20000;
    if (verifiedSubtotal < minOrderAmount) {
      const missing = minOrderAmount - verifiedSubtotal;
      errors.push(
        `Minimal buyurtma summasi: ${minOrderAmount.toLocaleString()} so‘m (yana ${missing.toLocaleString()} so‘m)`
      );
    }

    const isPickup =
      payload.deliveryMethod === 'pickup' ||
      payload.deliveryType === 'PICKUP';

    const distKm = payload.delivery_distance_km ?? payload.distanceKm;
    const feeResult = isPickup
      ? { fee: 0, isFree: true, zoneName: 'Olib ketish (Bepul)' }
      : deliveryService.calculateDistanceDeliveryFee(
          payload.deliveryMethod,
          verifiedSubtotal,
          distKm
        );
    const deliveryFee = feeResult.fee;
    const total = verifiedSubtotal + deliveryFee;

    return {
      valid: errors.length === 0,
      errors,
      subtotal: verifiedSubtotal,
      deliveryFee,
      total,
      items: verifiedItems,
    };
  },

  /**
   * Authoritative Order Placement Execution (Server API + Local State Sync)
   */
  placeOrder(payload: CreateOrderPayload): {
    success: boolean;
    order?: Order;
    error?: string;
  } {
    // 1. Run authoritative validation
    const validation = this.validateOrder(payload);
    if (!validation.valid) {
      return {
        success: false,
        error: validation.errors.join('. '),
      };
    }

    const isPickup =
      payload.deliveryMethod === 'pickup' ||
      payload.deliveryType === 'PICKUP';

    // 2. Resolve delivery address (Pickup does not require a customer delivery address)
    let resolvedAddressId = payload.addressId;
    if (!isPickup) {
      if (!resolvedAddressId && payload.newAddress) {
        const createdAddr = db.insertAddress({
          ...payload.newAddress,
          customer_id: payload.customerId,
          phone: payload.customerPhone,
          is_default: true,
        });
        resolvedAddressId = createdAddr.id;
      }

      if (!resolvedAddressId) {
        const defaultAddr = db.getAddressesByCustomer(payload.customerId)[0];
        if (defaultAddr) {
          resolvedAddressId = defaultAddr.id;
        } else {
          const storeOrigin = db.getStoreOrigin();
          const fallbackAddr = db.insertAddress({
            customer_id: payload.customerId,
            city: 'Chirchiq shahri',
            street: storeOrigin.street || 'Sahovat ko‘chasi',
            house: '1',
            latitude: storeOrigin.latitude,
            longitude: storeOrigin.longitude,
            phone: payload.customerPhone,
            is_default: true,
          });
          resolvedAddressId = fallbackAddr.id;
        }
      }
    } else {
      // Pickup default address reference
      resolvedAddressId = resolvedAddressId || (payload.pickupBranchId ? `branch-${payload.pickupBranchId}` : 'branch-central');
    }

    // 3. Update customer contact info if needed
    db.insertOrUpdateCustomer({
      id: payload.customerId,
      name: payload.customerName,
      phone: payload.customerPhone,
    });

    // 4. Create Order and OrderItems in Database using validated items
    const itemsToInsert = validation.items.map((ci) => ({
      productId: ci.productId,
      variantId: ci.variantId,
      quantity: ci.quantity,
    }));

    const appliedPromoCode = payload.promoCode || payload.promo_code;
    const appliedDiscountAmount = payload.discountAmount || payload.discount_amount;
    const chosenPayment = payload.paymentMethod || payload.payment_method || 'cash_on_delivery';
    const effectiveTgId = payload.telegram_user_id || payload.telegramUserId || payload.telegramId || telegramService.getTelegramUserId();

    const result = db.insertOrder(
      {
        customer_id: payload.customerId,
        customerId: payload.customerId,
        telegram_user_id: effectiveTgId || undefined,
        telegramUserId: effectiveTgId || undefined,
        customerPhone: payload.customerPhone,
        customerName: payload.customerName,
        address_id: resolvedAddressId,
        delivery_method: isPickup ? 'pickup' : payload.deliveryMethod,
        deliveryMethod: isPickup ? 'pickup' : payload.deliveryMethod,
        deliveryType: isPickup ? 'PICKUP' : 'DELIVERY',
        pickupBranchId: payload.pickupBranchId,
        pickupBranchName: payload.pickupBranchName,
        pickupBranchAddress: payload.pickupBranchAddress,
        pickupReadyAt: isPickup ? '~15–25 daqiqa' : undefined,
        delivery_fee: isPickup ? 0 : validation.deliveryFee,
        subtotal: validation.subtotal,
        total: validation.total,
        payment_method: chosenPayment === 'click' || chosenPayment === 'payme' ? 'cash_or_card_on_delivery' : 'cash_on_delivery',
        comment: payload.comment || '',
        status: 'Yangi',
        deliverySlotId: payload.deliverySlotId,
        deliverySlotLabel: isPickup ? 'Filialdan olib ketish (~15-25 daqiqa)' : payload.deliveryTimeSlot,
        deliveryDate: payload.deliveryDate,
        deliveryStartTime: payload.deliveryStartTime,
        deliveryEndTime: payload.deliveryEndTime,
        promo_code: appliedPromoCode,
        promoCode: appliedPromoCode,
        discount_amount: appliedDiscountAmount,
        discountAmount: appliedDiscountAmount,
        delivery_distance_km: payload.delivery_distance_km ?? payload.distanceKm,
        delivery_duration_minutes: payload.delivery_duration_minutes ?? payload.durationMinutes,
        delivery_duration_text: payload.delivery_duration_text ?? payload.durationText,
        delivery_latitude: payload.delivery_latitude ?? payload.latitude,
        delivery_longitude: payload.delivery_longitude ?? payload.longitude,
        delivery_zone_name: payload.delivery_zone_name ?? payload.zoneName,
        road_distance_km: payload.road_distance_km ?? payload.roadDistanceKm ?? payload.delivery_distance_km ?? payload.distanceKm,
        roadDistanceKm: payload.road_distance_km ?? payload.roadDistanceKm ?? payload.delivery_distance_km ?? payload.distanceKm,
        origin_branch_id: db.getStoreOrigin().id,
        originBranchId: db.getStoreOrigin().id,
        origin_branch_name: db.getStoreOrigin().name,
        originBranchName: db.getStoreOrigin().name,
        origin_address: db.getStoreOrigin().fullAddress,
        originAddress: db.getStoreOrigin().fullAddress,
        origin_latitude: db.getStoreOrigin().latitude,
        originLatitude: db.getStoreOrigin().latitude,
        origin_longitude: db.getStoreOrigin().longitude,
        originLongitude: db.getStoreOrigin().longitude,
        destination_address: payload.destination_address || payload.destinationAddress,
        destinationAddress: payload.destination_address || payload.destinationAddress,
        destination_latitude: payload.destination_latitude ?? payload.destinationLatitude ?? payload.delivery_latitude ?? payload.latitude,
        destinationLatitude: payload.destination_latitude ?? payload.destinationLatitude ?? payload.delivery_latitude ?? payload.latitude,
        destination_longitude: payload.destination_longitude ?? payload.destinationLongitude ?? payload.delivery_longitude ?? payload.longitude,
        destinationLongitude: payload.destination_longitude ?? payload.destinationLongitude ?? payload.delivery_longitude ?? payload.longitude,
      },
      itemsToInsert,
      isPickup
        ? 'Buyurtma SAHAR.UZ filialidan olib ketish uchun qabul qilindi'
        : 'Buyurtma SAHAR.UZ tizimida muvaffaqiyatli qabul qilindi'
    );

    // Also clear customer carts in database to guarantee no stale items
    db.clearCart(payload.customerId);
    if (db.getActiveCustomerId() && db.getActiveCustomerId() !== payload.customerId) {
      db.clearCart(db.getActiveCustomerId());
    }

    // Book the delivery slot capacity in database if provided
    if (payload.deliverySlotId) {
      db.bookDeliverySlot(payload.deliverySlotId);
    }

    // 5. Asynchronously persist and sync to Central Server API with Idempotency Protection
    if (typeof window !== 'undefined') {
      const initDataStr = (window as any).Telegram?.WebApp?.initData || '';
      fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': result.order.id,
          ...(payload.customerId && payload.customerId !== 'guest-local' ? { 'X-Customer-Id': payload.customerId } : {}),
          ...(effectiveTgId ? { 'X-Telegram-User-Id': String(effectiveTgId) } : {}),
          ...telegramService.getInitDataHeaders(initDataStr),
        },
        body: JSON.stringify({
          orderId: result.order.id,
          idempotencyKey: result.order.id,
          order_number: result.order.order_number,
          orderNumber: result.order.order_number,
          customerId: payload.customerId,
          telegram_user_id: effectiveTgId,
          telegramUserId: effectiveTgId,
          telegramId: effectiveTgId,
          customerName: payload.customerName,
          customerPhone: payload.customerPhone,
          phone: payload.customerPhone,
          addressId: resolvedAddressId,
          deliveryAddress: result.order.delivery_address || result.order.destination_address || payload.destinationAddress || payload.deliveryAddress,
          delivery_address: result.order.delivery_address || result.order.destination_address || payload.destinationAddress || payload.deliveryAddress,
          deliveryMethod: payload.deliveryMethod,
          paymentMethod: chosenPayment,
          total: result.order.total,
          subtotal: result.order.subtotal,
          delivery_fee: result.order.delivery_fee,
          deliveryFee: result.order.delivery_fee,
          status: 'Yangi',
          deliveryTimeSlot: payload.deliveryTimeSlot,
          deliverySlotId: payload.deliverySlotId,
          comment: payload.comment || '',
          items: itemsToInsert,
          promoCode: appliedPromoCode,
          promo_code: appliedPromoCode,
          discountAmount: appliedDiscountAmount,
          discount_amount: appliedDiscountAmount,
          delivery_distance_km: payload.delivery_distance_km ?? payload.distanceKm,
          delivery_duration_minutes: payload.delivery_duration_minutes ?? payload.durationMinutes,
          delivery_duration_text: payload.delivery_duration_text ?? payload.durationText,
          delivery_latitude: payload.delivery_latitude ?? payload.latitude,
          delivery_longitude: payload.delivery_longitude ?? payload.longitude,
          delivery_zone_name: payload.delivery_zone_name ?? payload.zoneName,
          road_distance_km: payload.road_distance_km ?? payload.roadDistanceKm ?? payload.delivery_distance_km ?? payload.distanceKm,
          roadDistanceKm: payload.road_distance_km ?? payload.roadDistanceKm ?? payload.delivery_distance_km ?? payload.distanceKm,
          originBranchId: db.getStoreOrigin().id,
          origin_branch_id: db.getStoreOrigin().id,
          originBranchName: db.getStoreOrigin().name,
          origin_branch_name: db.getStoreOrigin().name,
          originAddress: db.getStoreOrigin().fullAddress,
          origin_address: db.getStoreOrigin().fullAddress,
          originLatitude: db.getStoreOrigin().latitude,
          origin_latitude: db.getStoreOrigin().latitude,
          originLongitude: db.getStoreOrigin().longitude,
          origin_longitude: db.getStoreOrigin().longitude,
          destinationAddress: payload.destination_address || payload.destinationAddress,
          destination_address: payload.destination_address || payload.destinationAddress,
          destinationLatitude: payload.destination_latitude ?? payload.destinationLatitude ?? payload.delivery_latitude ?? payload.latitude,
          destination_latitude: payload.destination_latitude ?? payload.destinationLatitude ?? payload.delivery_latitude ?? payload.latitude,
          destinationLongitude: payload.destination_longitude ?? payload.destinationLongitude ?? payload.delivery_longitude ?? payload.longitude,
          destination_longitude: payload.destination_longitude ?? payload.destinationLongitude ?? payload.delivery_longitude ?? payload.longitude,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.order) {
            db.upsertOrder(data.order);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('sahar:order-created', { detail: { order: data.order } }));
            }
          }
        })
        .catch((err) => {
          console.warn('[OrderService] Server sync warning:', err);
        });
    }

    // 6. Send order notification to admins and customer
    telegramService.sendOrderNotification(result.order);
    notificationService.notifyAdminsOfNewOrder(result.order);

    return {
      success: true,
      order: result.order,
    };
  },

  /**
   * Authoritative Asynchronous Order Placement.
   * Directly persists order to Central Database API, awaits confirmation,
   * and synchronizes exact orderId and orderNumber to eliminate race conditions.
   */
  async placeOrderAsync(payload: CreateOrderPayload): Promise<{
    success: boolean;
    order?: Order;
    error?: string;
  }> {
    // 1. Authoritative validation
    const validation = this.validateOrder(payload);
    if (!validation.valid) {
      return {
        success: false,
        error: validation.errors.join('. '),
      };
    }

    const isPickup =
      payload.deliveryMethod === 'pickup' ||
      payload.deliveryType === 'PICKUP';

    let resolvedAddressId = payload.addressId;
    if (!isPickup) {
      if (!resolvedAddressId && payload.newAddress) {
        const createdAddr = db.insertAddress({
          ...payload.newAddress,
          customer_id: payload.customerId,
          phone: payload.customerPhone,
          is_default: true,
        });
        resolvedAddressId = createdAddr.id;
      }
    }

    const itemsToInsert = validation.items.map((ci) => ({
      productId: ci.productId,
      variantId: ci.variantId,
      quantity: ci.quantity,
    }));

    const appliedPromoCode = payload.promoCode || payload.promo_code;
    const appliedDiscountAmount = payload.discountAmount || payload.discount_amount;
    const chosenPayment = payload.paymentMethod || payload.payment_method || 'cash_on_delivery';
    const effectiveTgId = payload.telegram_user_id || payload.telegramUserId || payload.telegramId || telegramService.getTelegramUserId();

    // 2. In browser environment, perform authoritative backend request — NEVER silently fake success on server failure!
    if (typeof window !== 'undefined') {
      try {
        const initDataStr = (window as any).Telegram?.WebApp?.initData || '';
        const clientGeneratedId = payload.webCampaign ? 'ord-'+String(payload.webCampaign.orderKey) : `ord-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const res = await fetch('/api/orders', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': clientGeneratedId,
            ...authService.getCustomerAuthHeaders(),
            ...(payload.customerId && payload.customerId !== 'guest-local' ? { 'X-Customer-Id': payload.customerId } : {}),
            ...(effectiveTgId ? { 'X-Telegram-User-Id': String(effectiveTgId) } : {}),
            ...telegramService.getInitDataHeaders(initDataStr),
          },
          body: JSON.stringify({
            orderId: clientGeneratedId,
            id: clientGeneratedId,
            idempotencyKey: clientGeneratedId,
            checkoutQuote: payload.checkoutQuote,
            webCampaign: payload.webCampaign,
            customerId: payload.customerId,
            telegram_user_id: effectiveTgId,
            telegramUserId: effectiveTgId,
            telegramId: effectiveTgId,
            customerName: payload.customerName,
            customerPhone: payload.customerPhone,
            phone: payload.customerPhone,
            addressId: resolvedAddressId,
            newAddress: payload.newAddress,
            deliveryAddress: payload.deliveryAddress && typeof payload.deliveryAddress === 'object' ? payload.deliveryAddress : undefined,
            deliveryMethod: isPickup ? 'pickup' : payload.deliveryMethod,
            deliveryType: isPickup ? 'PICKUP' : 'DELIVERY',
            fulfillment_type: payload.fulfillment_type || (isPickup ? 'PICKUP' : 'DELIVERY'),
            branch_assignment_type: payload.branch_assignment_type || (isPickup ? 'MANUAL' : 'AUTO'),
            branch_id: payload.branch_id || payload.branchId || (isPickup ? payload.pickupBranchId : undefined),
            branchId: payload.branchId || payload.branch_id || (isPickup ? payload.pickupBranchId : undefined),
            branchName: payload.branchName || payload.branch_name || payload.branch,
            branchAddress: payload.branchAddress,
            pickupBranchId: payload.pickupBranchId,
            pickupBranchName: payload.pickupBranchName,
            pickupBranchAddress: payload.pickupBranchAddress,
            paymentMethod: chosenPayment,
            deliveryTimeSlot: payload.deliveryTimeSlot,
            deliverySlotId: payload.deliverySlotId,
            deliveryDate: payload.deliveryDate,
            deliveryStartTime: payload.deliveryStartTime,
            deliveryEndTime: payload.deliveryEndTime,
            comment: payload.comment || '',
            items: itemsToInsert,
            promoCode: appliedPromoCode,
            promo_code: appliedPromoCode,
            discountAmount: appliedDiscountAmount,
            discount_amount: appliedDiscountAmount,
            delivery_distance_km: payload.delivery_distance_km ?? payload.distanceKm,
            delivery_duration_minutes: payload.delivery_duration_minutes ?? payload.durationMinutes,
            delivery_duration_text: payload.delivery_duration_text ?? payload.durationText,
            delivery_latitude: payload.delivery_latitude ?? payload.latitude,
            delivery_longitude: payload.delivery_longitude ?? payload.longitude,
            delivery_zone_name: payload.delivery_zone_name ?? payload.zoneName,
            road_distance_km: payload.road_distance_km ?? payload.roadDistanceKm ?? payload.delivery_distance_km ?? payload.distanceKm,
            originBranchId: payload.originBranchId || payload.origin_branch_id || payload.branch_id || payload.branchId,
            originBranchName: payload.originBranchName || payload.origin_branch_name || payload.branchName,
            destinationAddress: payload.destinationAddress || payload.destination_address,
            destination_address: payload.destinationAddress || payload.destination_address,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok && data && data.order) {
          if (data.customerToken) {
            authService.setCustomerToken(data.customerToken);
          }
          db.upsertOrder(data.order);
          db.clearCart(payload.customerId);
          if (db.getActiveCustomerId() && db.getActiveCustomerId() !== payload.customerId) {
            db.clearCart(db.getActiveCustomerId());
          }
          if (payload.deliverySlotId) {
            db.bookDeliverySlot(payload.deliverySlotId);
          }
          window.dispatchEvent(new CustomEvent('sahar:order-created', { detail: { order: data.order } }));
          window.dispatchEvent(new CustomEvent('sahar:orders-updated'));
          return {
            success: true,
            order: data.order,
          };
        }

        const serverError =
          data?.error ||
          `Buyurtmani serverga saqlab bo‘lmadi (HTTP ${res.status}). Iltimos, qayta urinib ko‘ring.`;
        console.error('[OrderService] Authoritative POST /api/orders rejected:', res.status, serverError);
        return {
          success: false,
          error: serverError,
        };
      } catch (networkErr: any) {
        console.error('[OrderService] Authoritative POST /api/orders network failure:', networkErr);
        return {
          success: false,
          error: 'Server bilan aloqa uzildi. Buyurtma yuborilmadi, iltimos internetni tekshirib qayta urinib ko‘ring.',
        };
      }
    }

    // Non-browser (server/test) direct DB placement
    return this.placeOrder(payload);
  },

  /**
   * Update Order Status (Yangi -> Qabul qilindi -> Tayyorlanmoqda -> Yetkazib berilmoqda -> Yetkazildi / Bekor qilindi)
   * Saves into OrderStatusHistory and dispatches status notification.
   */
  updateStatus(
    orderId: string,
    status: OrderStatus,
    commentUz?: string,
    commentRu?: string
  ): Order | null {
    const updated = db.updateOrderStatus(orderId, status, commentUz, commentRu);
    if (updated) {
      // Trigger Referral qualification and reward distribution on DELIVERED status
      if (status === 'Yetkazildi') {
        try {
          referralService.evaluateQualifyingOrder(updated);
        } catch (err) {
          console.warn('[OrderService] Referral qualification error:', err);
        }
      }

      // Persist status change to Central Server API
      if (typeof window !== 'undefined') {
        const patchHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        const adminToken = authService.getAdminToken();
        if (adminToken) {
          patchHeaders['Authorization'] = `Bearer ${adminToken}`;
        }
        fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          headers: patchHeaders,
          body: JSON.stringify({
            status,
            noteUz: commentUz,
            noteRu: commentRu,
          }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data && data.order) {
              db.upsertOrder(data.order);
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sahar:order-status-changed', { detail: { order: data.order } }));
                window.dispatchEvent(new CustomEvent('sahar:orders-updated'));
              }
            }
          })
          .catch((err) => console.warn('[OrderService] Server status sync warning:', err));
        window.dispatchEvent(new CustomEvent('sahar:order-status-changed', { detail: { order: updated } }));
        window.dispatchEvent(new CustomEvent('sahar:orders-updated'));
      }
    }
    return updated;
  },

  /**
   * Async Online Order Status Update:
   * 1. Sends PATCH request to /api/orders/:id/status
   * 2. Backend performs atomic database update & validation
   * 3. Only on success does it commit locally and return updated Order
   */
  async updateStatusOnline(
    orderId: string,
    targetStatus: OrderStatus,
    options?: {
      expectedCurrentStatus?: string;
      noteUz?: string;
      noteRu?: string;
      adminUser?: { id: string; name: string; role: string };
    }
  ): Promise<{ success: boolean; order?: Order; error?: string }> {
    const adminToken = authService.getAdminToken();
    const tgUser = telegramService.getTelegramUser();
    const currentAdmin = authService.getAdminSession()?.user;
    const initDataStr = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initData : '';

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...authService.getAdminAuthHeaders(),
    };

    if (adminToken) {
      headers['Authorization'] = `Bearer ${adminToken}`;
      headers['X-Admin-Token'] = adminToken;
    }
    if (initDataStr) {
      Object.assign(headers, telegramService.getInitDataHeaders(initDataStr));
    }
    const effTgId = tgUser?.id || (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id) || currentAdmin?.telegram_id;
    if (effTgId) {
      headers['X-Telegram-User-Id'] = String(effTgId);
    }
    if (options?.adminUser?.role || currentAdmin?.role) {
      headers['X-Admin-Role'] = options?.adminUser?.role || currentAdmin!.role;
    }
    if (options?.adminUser?.id || currentAdmin?.id) {
      headers['X-Admin-Id'] = options?.adminUser?.id || currentAdmin!.id;
    }
    if (options?.adminUser?.name || currentAdmin?.name) {
      headers['X-Admin-Name'] = encodeURIComponent(options?.adminUser?.name || currentAdmin!.name);
    }

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          status: targetStatus,
          expectedCurrentStatus: options?.expectedCurrentStatus,
          noteUz: options?.noteUz || `Administrator tomonidan ${targetStatus} holatiga o‘tkazildi`,
          noteRu: options?.noteRu,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.order) {
        // Persist locally as well
        db.upsertOrder(data.order);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:order-status-changed', { detail: { order: data.order } }));
          window.dispatchEvent(new CustomEvent('sahar:orders-updated'));
        }
        // NOTE: Server /api/orders/:id/status authoritatively dispatches the single idempotent Telegram notification
        if (data.order.status === 'Yetkazildi') {
          try {
            referralService.evaluateQualifyingOrder(data.order);
          } catch {}
        }
        return { success: true, order: data.order };
      } else {
        return {
          success: false,
          error: data?.error || `Server xatosi (${res.status})`,
          order: data?.order,
        };
      }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Tarmoq xatosi (Network error)',
      };
    }
  },

  /**
   * Repeat Order: Copies all available items from a previous order into customer's cart
   */
  reorder(orderId: string, customerId: string): boolean {
    const order = db.getOrderById(orderId);
    if (!order || !order.items) return false;

    db.clearCart(customerId);
    order.items.forEach((item) => {
      const prod = db.getProductById(item.product_id || item.productId || '');
      if (prod && prod.is_available) {
        db.setCartItemQuantity(customerId, prod.id, item.quantity);
      }
    });

    return true;
  },
};

