import { deliveryPrice } from '../utils/checkoutFee';
import { StoreImage } from '../components/common/StoreImage';
import React, { useState, useEffect } from 'react';
import { authService } from '../services/authService';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { DeliveryMethod, DeliverySlot } from '../types';
import { formatUnit } from '../i18n/translations';
import {
  User,
  Phone,
  MapPin,
  Clock,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  Plus,
  Truck,
  Zap,
  Calendar,
  Sparkles,
  Tag,
  X,
  Gift,
  Check,
  Percent,
  AlertTriangle,
  Store,
  Navigation,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { haptic } from '../utils/haptic';
import { DeliverySlotPicker } from '../components/delivery/DeliverySlotPicker';
import { DateOption } from '../services/deliverySlotService';
import { PromoCodeModal } from '../components/promo/PromoCodeModal';
import { db } from '../services/database';
import { deliveryService } from '../services/deliveryService';
import { branchService } from '../services/branchService';

export const CheckoutScreen: React.FC = () => {
  const {
    customer,
    updateCustomer,
    addresses,
    selectedAddressId,
    setSelectedAddressId,
    selectedAddress,
    cart,
    subtotal,
    deliveryFee,
    total,
    redeemedPoints,
    appliedBonus,
    bonusDiscount,
    appliedPromo,
    promoDiscount,
    applyPromoCode,
    removePromoCode,
    createOrder,
    formatMoney,
    navigate,
    language,
    showToast,
    t,
  } = useApp();

  const [customerName, setCustomerName] = useState(customer.name || '');
  const [customerPhone, setCustomerPhone] = useState(customer.phone || '+998 ');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('standard');
  const [onlineMethods,setOnlineMethods] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/payments/methods',{signal:controller.signal,cache:'no-store'})
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (Array.isArray(data?.methods)) setOnlineMethods(data.methods); })
      .catch(() => {}); // Payment on delivery remains available offline.
    return () => controller.abort();
  },[]);
  const [paymentMethod, setPaymentMethod] = useState<'cash_on_delivery' | 'click' | 'payme' | 'xazna' | 'paynet' | 'card'>('cash_on_delivery');
  const [isRedirectingToPayment, setIsRedirectingToPayment] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<DeliverySlot | null>(null);
  const [selectedDateOption, setSelectedDateOption] = useState<DateOption | null>(null);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);

  // Incomplete profile / Full Registration modal state
  const [showProfileCompletionModal, setShowProfileCompletionModal] = useState(false);
  const [modalName, setModalName] = useState(
    customer.name && customer.name !== 'Foydalanuvchi' && customer.name !== 'Telegram Foydalanuvchisi'
      ? customer.name
      : ''
  );
  const [modalPhone, setModalPhone] = useState(
    customer.phone && customer.phone.length > 5 ? customer.phone : '+998 '
  );
  const [modalError, setModalError] = useState('');

  // Delivery config and Real Multi-Branch Eligibility state
  const deliveryConfig = React.useMemo(() => deliveryService.getConfig(), []);
  const [activeBranches, setActiveBranches] = useState(() => branchService.getActiveBranches());
  const [eligibleOptions, setEligibleOptions] = useState<any[]>([]);
  const [branchAssignmentType, setBranchAssignmentType] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [isLoadingBranches, setIsLoadingBranches] = useState(true);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => branchService.getActiveBranches()[0]?.id || ''
  );

  // Sync authoritative active branches from backend on mount
  useEffect(() => {
    let mounted = true;
    branchService.fetchActiveBranchesFromApi().then((list) => {
      if (mounted && Array.isArray(list) && list.length > 0) {
        setActiveBranches(list);
        setSelectedBranchId((prev) => (prev && list.some((b) => b.id === prev) ? prev : list[0].id));
      }
    }).catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Dynamic delivery fee based on selected delivery method and road distance
  const isPickup = deliveryMethod === 'pickup';

  // Evaluate authoritative branch eligibility (stock + radius/zones + working hours + fee/ETA) from backend
  useEffect(() => {
    let cancelled = false;
    const runEligibility = async () => {
      setIsLoadingBranches(true);
      setEligibleOptions([]);
      try {
        const fullAddressText = [
          selectedAddress?.street,
          selectedAddress?.district,
          selectedAddress?.city,
          selectedAddress?.address,
          selectedAddress?.landmark,
        ].filter(Boolean).join(', ');

        const res = await branchService.evaluateEligibleBranchesFromApi({
          fulfillmentType: isPickup ? 'PICKUP' : 'DELIVERY',
          items: cart.map((c) => ({
            product_id: c.product_id || c.productId || c.product?.id || '',
            quantity: c.quantity,
          })),
          customerLat: !isPickup ? selectedAddress?.latitude : undefined,
          customerLon: !isPickup ? selectedAddress?.longitude : undefined,
          addressText: !isPickup ? fullAddressText : undefined,
          subtotal,
          deliveryMethod,
        });

        if (!cancelled && res.success && Array.isArray(res.branches) && res.branches.length > 0) {
          setEligibleOptions(res.branches);
          // If AUTO mode or current selected branch is missing/ineligible, auto-pick recommended branch
          setSelectedBranchId((prev) => {
            const currentOpt = res.branches.find((b: any) => b.branch_id === prev);
            if (branchAssignmentType === 'MANUAL' && currentOpt && currentOpt.eligible) {
              return prev;
            }
            if (res.autoSelectedBranchId) {
              return res.autoSelectedBranchId;
            }
            const firstEligible = res.branches.find((b: any) => b.eligible);
            return firstEligible?.branch_id || res.branches[0]?.branch_id || prev;
          });
        }
      } catch {
        // fallback cleanly to activeBranches
      } finally {
        if (!cancelled) setIsLoadingBranches(false);
      }
    };
    runEligibility();
    return () => {
      cancelled = true;
    };
  }, [
    isPickup,
    deliveryMethod,
    subtotal,
    selectedAddress?.id,
    selectedAddress?.latitude,
    selectedAddress?.longitude,
    cart.length,
  ]);

  const selectedEligibility = React.useMemo(() => {
    return eligibleOptions.find((o) => o.branch_id === selectedBranchId) || null;
  }, [eligibleOptions, selectedBranchId]);

  const selectedBranch = React.useMemo(() => {
    return activeBranches.find((b) => b.id === selectedBranchId) || activeBranches[0];
  }, [activeBranches, selectedBranchId]);

  // Determine fulfilling branch based on real backend eligibility or manual customer selection
  const effectiveBranch = React.useMemo(() => {
    if (selectedBranch) return selectedBranch;
    if (selectedAddress?.latitude && selectedAddress?.longitude) {
      return branchService.getNearestBranch(selectedAddress.latitude, selectedAddress.longitude);
    }
    return activeBranches[0];
  }, [selectedBranch, selectedAddress, activeBranches]);

  // CRITICAL VALIDATION RULE:
  // Minimal buyurtma summasi FAQAT mahsulotlar summasi (subtotal) orqali tekshiriladi.
  // deliveryFee minimal order validationga QO‘SHILMAYDI!
  const minOrderAmount = deliveryConfig.minOrderAmount || 20000;
  const isMinOrderMet = subtotal >= minOrderAmount;
  const missingOrderAmount = Math.max(0, minOrderAmount - subtotal);

  const [routing, setRouting] = useState(false);
  // Real-time authoritative road route calculation
  const [liveRoute, setLiveRoute] = useState<{
    distanceKm: number;
    roadDistanceKm?: number;
    distanceMeters?: number;
    durationMinutes: number;
    durationText: string;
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
  } | null>(null);

  useEffect(() => {
    // Cache invalidation: Clear previous distance and route immediately when location or address changes
    setLiveRoute(null);
    setRouting(false);

    if (isPickup || !selectedAddress?.latitude || !selectedAddress?.longitude) {
      return;
    }
    let isCancelled = false;
    setRouting(true);
    const fetchRoute = async () => {
      try {
        const res = await deliveryService.calculateRouteAndFee(
          selectedAddress.latitude,
          selectedAddress.longitude,
          subtotal,
          deliveryMethod,
          effectiveBranch?.id,
          isPickup
        );
        if (!isCancelled && res.success && res.distanceKm !== undefined) {
          setLiveRoute({
            distanceKm: res.distanceKm,
            roadDistanceKm: res.roadDistanceKm,
            distanceMeters: res.distanceMeters,
            durationMinutes: res.durationMinutes,
            durationText: res.durationText,
            hubName: res.hubName,
            hubAddress: res.hubAddress,
            originBranch: res.originBranch,
            destination: res.destination,
          });
        }
      } catch (e) {
        console.warn('[Checkout Live Route Fetch Error]', e);
      } finally {
        if (!isCancelled) setRouting(false);
      }
    };
    fetchRoute();
    return () => {
      isCancelled = true;
    };
  }, [selectedAddress?.id, selectedAddress?.latitude, selectedAddress?.longitude, isPickup, deliveryMethod, subtotal, effectiveBranch?.id]);

  const effectiveDistanceKm = React.useMemo(() => {
    if (isPickup) return 0;
    if (liveRoute && typeof liveRoute.distanceKm === 'number') {
      return liveRoute.distanceKm;
    }
    if (typeof selectedAddress?.distanceKm === 'number' && selectedAddress.distanceKm >= 0) {
      return selectedAddress.distanceKm < 1 ? Number(selectedAddress.distanceKm.toFixed(2)) : Number(selectedAddress.distanceKm.toFixed(1));
    }
    if (typeof selectedAddress?.route_distance_km === 'number' && selectedAddress.route_distance_km >= 0) {
      return selectedAddress.route_distance_km < 1 ? Number(selectedAddress.route_distance_km.toFixed(2)) : Number(selectedAddress.route_distance_km.toFixed(1));
    }
    return undefined;
  }, [isPickup, liveRoute, selectedAddress]);

  const estimatedTravelMinutes = React.useMemo(() => {
    if (isPickup) return 15;
    if (liveRoute && typeof liveRoute.durationMinutes === 'number') {
      return liveRoute.durationMinutes;
    }
    if (selectedAddress?.durationMinutes && selectedAddress.durationMinutes > 0) {
      return selectedAddress.durationMinutes;
    }
    if (selectedAddress?.route_duration_minutes && selectedAddress.route_duration_minutes > 0) {
      return selectedAddress.route_duration_minutes;
    }
    // Respect strict distance tiers: <0.10km: 15 min (Do'kon yonida), 0-1km: 20 min (~15-25 min), 1-3km: 30 min (~25-40 min), 3-5km: 45 min (~40-60 min)
    if (effectiveDistanceKm === undefined) return 30;
    if (effectiveDistanceKm < 0.10) return 15;
    if (effectiveDistanceKm <= 1.0) return 20;
    if (effectiveDistanceKm <= 3.0) return 30;
    if (effectiveDistanceKm <= 5.0) return 45;
    return Math.min(75, 50 + Math.round((effectiveDistanceKm - 5) * 2.5));
  }, [isPickup, liveRoute, selectedAddress, effectiveDistanceKm]);

  const tariffDistance = isPickup ? undefined : effectiveDistanceKm;
  const standardFeeCalc = React.useMemo(() => {
    return deliveryService.calculateDistanceDeliveryFee('standard', subtotal, tariffDistance);
  }, [subtotal, tariffDistance]);

  const expressFeeCalc = React.useMemo(() => {
    return deliveryService.calculateDistanceDeliveryFee('express_30min', subtotal, tariffDistance);
  }, [subtotal, tariffDistance]);

  const currentDeliveryFee = deliveryPrice(deliveryMethod, standardFeeCalc.fee,
    expressFeeCalc.fee, selectedEligibility, tariffDistance !== undefined);
  const checkingFee = isLoadingBranches || routing;
  const uz = language === 'uz';
  const methods = [
    {id: 'standard', title: uz ? 'Standart' : 'Стандартная', icon: Truck, price: standardFeeCalc.fee},
    {id: 'express_30min', title: uz ? 'Ekspress' : 'Экспресс', icon: Zap, price: expressFeeCalc.fee},
    {id: 'pickup', title: uz ? 'Olib ketish' : 'Самовывоз', icon: Store, price: 0},
  ] as const;
  const lastFee = React.useRef<number | null>(null);
  const [feeChange, setFeeChange] = useState<{from:number; to:number} | null>(null);
  useEffect(() => {
    if (checkingFee) return;
    const previous = lastFee.current;
    if (previous !== null && previous !== currentDeliveryFee) {
      setFeeChange({from: previous, to: currentDeliveryFee});
    }
    lastFee.current = currentDeliveryFee;
  }, [checkingFee, currentDeliveryFee]);

  const currentZoneName = React.useMemo(() => {
    if (isPickup) return language === 'uz' ? 'Filialdan olib ketish' : 'Самовывоз';
    if (deliveryMethod === 'express_30min') return expressFeeCalc.zoneName || 'Express';
    return standardFeeCalc.zoneName || 'Standart zona';
  }, [isPickup, deliveryMethod, expressFeeCalc.zoneName, standardFeeCalc.zoneName, language]);

  const otherDiscounts=bonusDiscount+promoDiscount+redeemedPoints;
  const offerRequest=otherDiscounts||appliedPromo||!cart.length?'':JSON.stringify({
    branch:isPickup?selectedBranch?.id:effectiveBranch?.id,
    items:cart.map(c=>({productId:c.productId,quantity:c.quantity,variantId:c.variantId,bundleId:(c as any).bundleId}))
  });
  const [quote,setQuote]=useState<{key:string;offer:Record<string,unknown>&{discount:number}}|null>(null);
  const [refreshOffer,setRefreshOffer]=useState(0);
  useEffect(()=>{
    setQuote(null);
    if(!offerRequest)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch('/api/checkout/campaign',{method:'POST',credentials:'include',
          headers:{...authService.getCustomerAuthHeaders(),'Content-Type':'application/json'},
          body:offerRequest,signal:controller.signal});
        const {offer}=await response.json();
        if(!controller.signal.aborted&&offer&&Number.isSafeInteger(offer.discount)&&offer.discount>0)
          setQuote({key:offerRequest,offer:{...offer,orderKey:crypto.randomUUID()}});
      }catch{/* Optional offer unavailable. Standard checkout remains usable. */}
    },180);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[offerRequest,refreshOffer]);
  const webCampaign=quote?.key===offerRequest?quote.offer:undefined;
  const discounts = otherDiscounts+(webCampaign?.discount||0);
  const currentTotal = Math.max(0, subtotal + currentDeliveryFee - discounts);

  // Phone input formatter for Uzbekistan numbers (+998 XX XXX XX XX)
  const handlePhoneChange = (val: string) => {
    let clean = val.replace(/[^\d+]/g, '');
    if (!clean.startsWith('+998')) {
      clean = '+998';
    }
    setCustomerPhone(clean);
  };

  const handleApplyPromo = (code: string) => {
    setPromoError(null);
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setPromoError(language === 'uz' ? 'Promokod kiriting' : 'Введите промокод');
      return;
    }
    const res = applyPromoCode(clean);
    if (res.valid) {
      setPromoInput('');
      haptic.notification('success');
      showToast(
        language === 'uz'
          ? `🎉 «${clean}» promokodi muvaffaqiyatli qo‘llandi!`
          : `🎉 Промокод «${clean}» успешно применен!`,
        'success'
      );
    } else {
      haptic.notification('error');
      setPromoError(
        language === 'uz'
          ? res.errorUz || res.error || 'Promokod yaroqsiz'
          : res.errorRu || res.error || 'Недействительный промокод'
      );
    }
  };

  const handleSaveProfileAndContinue = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanDigits = modalPhone.replace(/\D/g, '');
    const cleanName = modalName.trim();

    if (!cleanName || cleanName === 'Foydalanuvchi' || cleanName === 'Telegram Foydalanuvchisi') {
      setModalError(
        language === 'uz'
          ? 'Iltimos, ismingizni to‘liq kiriting'
          : 'Пожалуйста, укажите ваше имя'
      );
      return;
    }

    if (cleanDigits.length < 9) {
      setModalError(
        language === 'uz'
          ? 'Iltimos, telefon raqamingizni to‘liq kiriting (+998 90 123 45 67)'
          : 'Пожалуйста, введите корректный номер телефона (+998 90 123 45 67)'
      );
      return;
    }

    let formattedPhone = modalPhone.trim();
    if (!formattedPhone.startsWith('+')) {
      formattedPhone = '+' + formattedPhone;
    }

    setCustomerName(cleanName);
    setCustomerPhone(formattedPhone);

    updateCustomer({
      name: cleanName,
      phone: formattedPhone,
      registration_status: 'FULLY_REGISTERED',
    });

    setShowProfileCompletionModal(false);
    haptic.notification('success');
    showToast(
      language === 'uz' ? 'Profilingiz muvaffaqiyatli to‘ldirildi' : 'Профиль успешно сохранен',
      'success'
    );
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (checkingFee || isSubmitting || isSubmittingRef.current) {
      console.warn('[CHECKOUT] Order submission already in progress, ignoring duplicate submit');
      return;
    }

    // Check if profile is incomplete (BASIC_REGISTERED or missing phone/name)
    const isPlaceholder = (n?: string) =>
      !n || !n.trim() || n === 'Foydalanuvchi' || n === 'Telegram Foydalanuvchisi';
    const cleanPhoneDigits = (customerPhone || customer.phone || '').replace(/\D/g, '');
    const isProfileIncomplete =
      customer.registration_status === 'BASIC_REGISTERED' ||
      isPlaceholder(customerName) ||
      cleanPhoneDigits.length < 9;

    if (isProfileIncomplete) {
      setModalName(
        customerName && !isPlaceholder(customerName)
          ? customerName
          : customer.name && !isPlaceholder(customer.name)
          ? customer.name
          : ''
      );
      setModalPhone(
        customerPhone && customerPhone.replace(/\D/g, '').length >= 7
          ? customerPhone
          : customer.phone && customer.phone.replace(/\D/g, '').length >= 7
          ? customer.phone
          : '+998 '
      );
      setModalError('');
      setShowProfileCompletionModal(true);
      return;
    }

    // 1. Strict Minimum Order validation (products subtotal only, excluding delivery fee)
    if (!isMinOrderMet) {
      haptic.notification('warning');
      showToast(
        language === 'uz'
          ? `Minimal buyurtma summasi: ${formatMoney(minOrderAmount)}. Yana ${formatMoney(missingOrderAmount)} lik mahsulot qo‘shing.`
          : `Минимальная сумма заказа: ${formatMoney(minOrderAmount)}. Добавьте товаров еще на ${formatMoney(missingOrderAmount)}.`,
        'warning'
      );
      return;
    }

    if (!cart || cart.length === 0) {
      showToast(
        language === 'uz'
          ? 'Savatchangiz bo‘sh. Iltimos, mahsulot tanlang.'
          : 'Ваша корзина пуста. Пожалуйста, добавьте товары.',
        'warning'
      );
      navigate('home');
      return;
    }

    if (!customerName.trim()) {
      showToast(t('validatingNameError'), 'warning');
      return;
    }

    const cleanPhone = customerPhone.replace(/[^\d+]/g, '');
    if (!cleanPhone || cleanPhone.length < 12) {
      showToast(
        language === 'uz'
          ? 'Iltimos, telefon raqamingizni to‘liq kiriting (masalan: +998 90 123 45 67)'
          : 'Пожалуйста, введите ваш полный номер телефона (например: +998 90 123 45 67)',
        'warning'
      );
      return;
    }

    // Delivery address required only if courier delivery
    if (!isPickup && !selectedAddress) {
      showToast(t('validatingAddressError'), 'warning');
      navigate('address_manager');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast(
        language === 'uz'
          ? 'Internet aloqasi yo‘q. Iltimos aloqani tekshiring.'
          : 'Отсутствует интернет-соединение. Проверьте сеть.',
        'warning'
      );
      return;
    }

    setIsSubmitting(true);
    isSubmittingRef.current = true;

    console.log('[CHECKOUT_START]', {
      customerName: customerName.trim(),
      phone: cleanPhone ? cleanPhone.slice(0, 7) + '***' : 'missing',
      addressId: isPickup ? 'pickup-branch' : selectedAddressId,
      deliveryMethod,
      isPickup,
      paymentMethod,
      itemsCount: cart.length,
      subtotal,
      deliveryFee: currentDeliveryFee,
      total: currentTotal,
      time: new Date().toISOString(),
    });

    try {
      // Update customer info locally
      updateCustomer({
        name: customerName.trim(),
        phone: cleanPhone,
      });

      const slotLabel = isPickup
        ? `Filialdan olib ketish (${language === 'uz' ? selectedBranch?.nameUz : selectedBranch?.nameRu})`
        : selectedSlot
        ? `${selectedDateOption?.dayNameUz || ''} ${selectedSlot.labelUz || `${selectedSlot.startTime} - ${selectedSlot.endTime}`}`
        : deliveryMethod === 'express_30min'
        ? 'Super Express (15–30 daqiqa)'
        : 'Standart yetkazib berish (25–35 daqiqa)';

      console.log('[ORDER_REQUEST]', {
        deliveryMethod,
        isPickup,
        branch: isPickup ? selectedBranch?.nameUz : null,
        paymentMethod,
        slotLabel,
        items: cart.map((c) => ({ id: c.productId, qty: c.quantity })),
      });

      // Block submitting if backend eligibility explicitly flagged selected branch as ineligible
      if (selectedEligibility && !selectedEligibility.eligible) {
        showToast(
          selectedEligibility.reason || 'Tanlangan filial hozirda ushbu buyurtmani bajara olmaydi',
          'warning'
        );
        setIsSubmitting(false);
        isSubmittingRef.current = false;
        return;
      }

      // Create the order with full customer, branch, and slot snapshot
      const chosenBranchId = isPickup ? selectedBranch?.id : effectiveBranch?.id;
      const createdOrder = await createOrder({
        customerName: customerName.trim(),
        customerPhone: cleanPhone,
        deliveryMethod,
        deliveryType: isPickup ? 'PICKUP' : 'DELIVERY',
        fulfillment_type: isPickup ? 'PICKUP' : 'DELIVERY',
        branch_assignment_type: isPickup ? 'MANUAL' : branchAssignmentType,
        branch_id: chosenBranchId,
        branchId: chosenBranchId,
        branch: isPickup ? (language === 'uz' ? selectedBranch?.nameUz : selectedBranch?.nameRu) : (language === 'uz' ? effectiveBranch?.nameUz : effectiveBranch?.nameRu),
        branchName: isPickup ? (language === 'uz' ? selectedBranch?.nameUz : selectedBranch?.nameRu) : (language === 'uz' ? effectiveBranch?.nameUz : effectiveBranch?.nameRu),
        branchAddress: isPickup ? (language === 'uz' ? selectedBranch?.addressUz : selectedBranch?.addressRu) : (language === 'uz' ? effectiveBranch?.addressUz : effectiveBranch?.addressRu),
        dispatch_hub_name: liveRoute?.hubName || (language === 'uz' ? effectiveBranch?.nameUz : effectiveBranch?.nameRu),
        dispatch_hub_address: liveRoute?.hubAddress || (language === 'uz' ? effectiveBranch?.addressUz : effectiveBranch?.addressRu),
        pickupBranchId: isPickup ? selectedBranch?.id : undefined,
        pickupBranchName: isPickup ? (language === 'uz' ? selectedBranch?.nameUz : selectedBranch?.nameRu) : undefined,
        pickupBranchAddress: isPickup ? (language === 'uz' ? selectedBranch?.addressUz : selectedBranch?.addressRu) : undefined,
        paymentMethod,
        deliveryTimeSlot: slotLabel,
        deliverySlotId: isPickup ? undefined : selectedSlot?.id,
        deliveryDate: isPickup ? undefined : (selectedDateOption?.dateString || selectedSlot?.date),
        deliveryStartTime: isPickup ? undefined : selectedSlot?.startTime,
        deliveryEndTime: isPickup ? undefined : selectedSlot?.endTime,
        comment: comment.trim() || undefined,
        addressId: isPickup ? undefined : selectedAddressId,
        checkoutQuote: {branchId: chosenBranchId, deliveryFee: currentDeliveryFee, subtotal},
        webCampaign,
        promoCode: appliedPromo?.code,
        discountAmount: promoDiscount,
        distanceKm: effectiveDistanceKm,
        delivery_distance_km: effectiveDistanceKm,
        delivery_distance_meters: liveRoute?.distanceMeters ?? (effectiveDistanceKm === undefined ? undefined : Math.round(effectiveDistanceKm * 1000)),
        delivery_duration_minutes: estimatedTravelMinutes,
        durationMinutes: estimatedTravelMinutes,
        delivery_duration_text: liveRoute?.durationText || `~${estimatedTravelMinutes} daqiqa`,
        durationText: liveRoute?.durationText || `~${estimatedTravelMinutes} daqiqa`,
        delivery_latitude: selectedAddress?.latitude,
        latitude: selectedAddress?.latitude,
        delivery_longitude: selectedAddress?.longitude,
        longitude: selectedAddress?.longitude,
        delivery_zone_name: currentZoneName,
        zoneName: currentZoneName,
        road_distance_km: liveRoute?.roadDistanceKm ?? effectiveDistanceKm,
        roadDistanceKm: liveRoute?.roadDistanceKm ?? effectiveDistanceKm,
        originBranchId: liveRoute?.originBranch?.id || effectiveBranch?.id || branchService.getFixedStoreBranch().id,
        origin_branch_id: liveRoute?.originBranch?.id || effectiveBranch?.id || branchService.getFixedStoreBranch().id,
        originBranchName: liveRoute?.originBranch?.name || effectiveBranch?.nameUz || branchService.getFixedStoreBranch().name,
        origin_branch_name: liveRoute?.originBranch?.name || effectiveBranch?.nameUz || branchService.getFixedStoreBranch().name,
        originAddress: liveRoute?.originBranch?.address || effectiveBranch?.addressUz || branchService.getFixedStoreBranch().address,
        origin_address: liveRoute?.originBranch?.address || effectiveBranch?.addressUz || branchService.getFixedStoreBranch().address,
        originLatitude: liveRoute?.originBranch?.latitude || effectiveBranch?.latitude || branchService.getFixedStoreBranch().latitude,
        origin_latitude: liveRoute?.originBranch?.latitude || effectiveBranch?.latitude || branchService.getFixedStoreBranch().latitude,
        originLongitude: liveRoute?.originBranch?.longitude || effectiveBranch?.longitude || branchService.getFixedStoreBranch().longitude,
        origin_longitude: liveRoute?.originBranch?.longitude || effectiveBranch?.longitude || branchService.getFixedStoreBranch().longitude,
        destinationAddress: selectedAddress?.street || selectedAddress?.fullAddress || '',
        destination_address: selectedAddress?.street || selectedAddress?.fullAddress || '',
        destinationLatitude: selectedAddress?.latitude,
        destination_latitude: selectedAddress?.latitude,
        destinationLongitude: selectedAddress?.longitude,
        destination_longitude: selectedAddress?.longitude,
      });

      if (!createdOrder || !createdOrder.id) {
        if(webCampaign)setRefreshOffer(n=>n+1);
        console.error('[ORDER_FAILED]', 'createOrder returned null or missing ID');
        setIsSubmitting(false);
        isSubmittingRef.current = false;
        return;
      }

      console.log('[ORDER_CREATED]', {
        orderId: createdOrder.id,
        orderNumber: createdOrder.order_number || createdOrder.orderNumber,
        total: createdOrder.total,
        status: createdOrder.status,
      });

      // Launch celebratory confetti and tactile haptic feedback
      haptic.notification('success');
      try {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#DC2626', '#F59E0B', '#10B981', '#ffffff'],
        });
      } catch {
        // safe fallback
      }

      // Check if online merchant payment was selected (Click, Payme, Xazna, Paynet)
      const isOnlinePayment = ['click', 'payme', 'xazna', 'paynet'].includes(paymentMethod);
      if (isOnlinePayment) {
        setIsRedirectingToPayment(true);
        try {
          const providerCode = paymentMethod.toUpperCase();
          const payRes = await fetch('/api/payments/create', {
            method: 'POST',
            headers: authService.getCustomerAuthHeaders(),
            body: JSON.stringify({
              orderId: createdOrder.id,
              provider: providerCode,
            }),
          }).then((r) => r.json());

          if (payRes.success && payRes.redirectUrl) {
            showToast(
              language === 'uz'
                ? 'To‘lov sahifasiga yo‘naltirilmoqda...'
                : 'Перенаправление на страницу оплаты...',
              'info'
            );

            // Open via Telegram WebApp if available, else redirect current window
            if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.openLink) {
              (window as any).Telegram.WebApp.openLink(payRes.redirectUrl);
              setIsSubmitting(false);
              isSubmittingRef.current = false;
              navigate('order_confirmation',{orderId:createdOrder.id,placedNow:true});
            } else {
              window.location.href = payRes.redirectUrl;
            }
            return;
          } else {
            const userFriendlyMsg =
              payRes.error === 'Buyurtma topilmadi'
                ? language === 'uz'
                  ? 'Buyurtmangiz qabul qilindi! To‘lovni buyurtma sahifasidan amalga oshirishingiz mumkin.'
                  : 'Заказ успешно принят! Оплату можно произвести со страницы заказа.'
                : payRes.error ||
                  (language === 'uz'
                    ? 'To‘lov provayderiga ulanishda xatolik yuz berdi. Iltimos buyurtmalar bo‘limidan to‘lang.'
                    : 'Ошибка при подключении к платежной системе.');
            showToast(userFriendlyMsg, 'info');
          }
        } catch (payErr: any) {
          showToast(language === 'uz' ? 'Buyurtma saqlandi. To‘lov tasdiqlanmadi. Buyurtmalarimdan tekshiring.' : 'Заказ сохранён. Проверьте оплату в разделе заказов.', 'warning');
        } finally {
          setIsRedirectingToPayment(false);
        }
      }

      setTimeout(() => {
        setIsSubmitting(false);
        isSubmittingRef.current = false;
        navigate('order_confirmation', {
          placedNow: true,
          orderId: createdOrder.id,
          orderNumber: createdOrder.order_number || createdOrder.orderNumber,
        });
      }, 300);
    } catch (err: any) {
      console.error('[ORDER_FAILED]', err);
      console.error('[ERROR_MESSAGE]', err?.message || 'Buyurtma berishda kutilmagan xatolik');
      showToast(
        language === 'uz'
          ? 'Buyurtma rasmiylashtirishda xatolik yuz berdi. Iltimos qaytadan urinib ko‘ring.'
          : 'Произошла ошибка при оформлении заказа. Попробуйте еще раз.',
        'warning'
      );
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const timeSlots = [
    { id: 'asap', labelUz: 'Tezkor (15–30 daqiqa)', labelRu: 'Как можно скорее (15–30 мин)' },
    { id: '11:00 - 13:00', labelUz: 'Bugun 11:00 - 13:00', labelRu: 'Сегодня 11:00 - 13:00' },
    { id: '14:00 - 16:00', labelUz: 'Bugun 14:00 - 16:00', labelRu: 'Сегодня 14:00 - 16:00' },
    { id: '18:00 - 20:00', labelUz: 'Bugun 18:00 - 20:00', labelRu: 'Сегодня 18:00 - 20:00' },
    { id: '20:00 - 22:00', labelUz: 'Bugun 20:00 - 22:00', labelRu: 'Сегодня 20:00 - 22:00' },
  ];

  return (
    <div className="flex-1 flex flex-col pb-36">
      <Header title={t('checkoutTitle')} showBack={true} showSearch={false} />

      {/* 3-Step Breadcrumb Indicator matching Reference Screen 5 */}
      <div className="bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 px-4 py-2.5 shadow-2xs">
        <div className="flex items-center justify-between max-w-xs mx-auto">
          {/* Step 1: Manzil */}
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-5 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
              1
            </div>
            <span className="text-xs font-black text-red-600">
              {language === 'uz' ? 'Manzil' : 'Адрес'}
            </span>
          </div>

          <div className="h-[2px] w-8 sm:w-12 bg-red-200 dark:bg-red-900/50 rounded-full" />

          {/* Step 2: To'lov */}
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[10px] font-bold flex items-center justify-center border border-stone-300 dark:border-stone-700">
              2
            </div>
            <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
              {language === 'uz' ? 'To‘lov' : 'Оплата'}
            </span>
          </div>

          <div className="h-[2px] w-8 sm:w-12 bg-stone-200 dark:bg-stone-800 rounded-full" />

          {/* Step 3: Tasdiqlash */}
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[10px] font-bold flex items-center justify-center border border-stone-300 dark:border-stone-700">
              3
            </div>
            <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
              {language === 'uz' ? 'Tasdiq' : 'Подтверждение'}
            </span>
          </div>
        </div>
      </div>

      <form onSubmit={handleConfirmOrder} className="flex-1 px-4 py-3 space-y-4">
        {/* Minimal Order Validation Warning Banner */}
        {!isMinOrderMet && (
          <div
            id="min-order-warning-banner"
            className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-amber-950 uppercase tracking-wider">
                    {language === 'uz' ? 'Minimal buyurtma summasi:' : 'Минимальная сумма заказа:'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950 font-black text-xs">
                    {formatMoney(minOrderAmount)}
                  </span>
                </div>

                <div className="text-xs text-amber-900 mt-1.5 font-medium leading-relaxed">
                  {language === 'uz' ? (
                    <>
                      Mahsulotlar summasi: <strong className="font-bold text-stone-900">{formatMoney(subtotal)}</strong>.
                      <br />
                      Buyurtmani tasdiqlash uchun yana kamida{' '}
                      <strong className="text-red-700 font-extrabold underline underline-offset-2">
                        {formatMoney(missingOrderAmount)}
                      </strong>{' '}
                      lik mahsulot qo‘shishingiz zarur.
                    </>
                  ) : (
                    <>
                      Сумма товаров: <strong className="font-bold text-stone-900">{formatMoney(subtotal)}</strong>.
                      <br />
                      Для оформления заказа добавьте товаров еще на{' '}
                      <strong className="text-red-700 font-extrabold underline underline-offset-2">
                        {formatMoney(missingOrderAmount)}
                      </strong>.
                    </>
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    id="min-order-add-products-btn"
                    onClick={() => navigate('home')}
                    className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'uz' ? '+ Mahsulot qo‘shish' : '+ Добавить товары'}</span>
                  </button>
                  <span className="text-[10px] text-amber-800 font-medium">
                    ({language === 'uz' ? 'Yetkazib berish haqi hisobga olinmaydi' : 'Доставка не учитывается'})
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section 1: Customer Info */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
            <User className="w-4 h-4 text-red-600" />
            <span>{t('customerInfoSection')}</span>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-[10px] font-bold text-stone-500 mb-1">
                {t('fullNameLabel')}*
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('fullNamePlaceholder')}
                className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 focus:border-red-500 rounded-xl text-xs text-stone-900 font-semibold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-500 mb-1">
                {t('phoneLabel')}*
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="+998 90 123 45 67"
                className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 focus:border-red-500 rounded-xl text-xs text-stone-900 font-semibold focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Delivery Address OR Pickup Branch Selection */}
        {isPickup ? (
          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
                <Store className="w-4 h-4 text-emerald-600" />
                <span>{language === 'uz' ? 'Olib ketish filiali' : 'Филиал для самовывоза'}</span>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                0 so‘m (Bepul)
              </span>
            </div>

            <div className="space-y-2">
              {activeBranches.map((branch) => {
                const isSelected = branch.id === selectedBranchId;
                const elig = eligibleOptions.find((e) => e.branch_id === branch.id);
                const isDisabled = elig ? !elig.eligible : false;
                const contactPhone = elig?.public_contact_phone || elig?.branch_phone || branch.phone;
                const prepMins = elig?.estimated_minutes || 15;
                return (
                  <div
                    key={branch.id}
                    onClick={() => {
                      if (isDisabled) {
                        showToast(elig?.reason || 'Bu filial hozir mavjud emas', 'warning');
                        return;
                      }
                      setBranchAssignmentType('MANUAL');
                      setSelectedBranchId(branch.id);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      isDisabled
                        ? 'border-stone-200 bg-stone-100/70 opacity-60 cursor-not-allowed'
                        : isSelected
                        ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600 cursor-pointer'
                        : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                          <span>{language === 'uz' ? branch.nameUz : branch.nameRu}</span>
                          {isSelected && !isDisabled && (
                            <span className="bg-emerald-600 text-white text-[9px] font-black px-1.5 py-0.2 rounded-md">
                              {language === 'uz' ? 'Tanlangan' : 'Выбран'}
                            </span>
                          )}
                          {isDisabled && elig?.reason && (
                            <span className="bg-red-100 text-red-700 text-[9px] font-black px-1.5 py-0.2 rounded-md">
                              {elig.reason}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-600">
                          {language === 'uz' ? branch.addressUz : branch.addressRu}
                        </div>
                        {branch.landmark && (
                          <div className="text-[10px] text-stone-400">
                            Mo‘ljal: {branch.landmark}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-[10px] text-stone-500 font-medium pt-1">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-stone-400" />
                            <span>{branch.workingHours} • ~{prepMins} daq</span>
                          </span>
                          {contactPhone && (
                            <span className="flex items-center gap-1">
                              <Phone className="w-3 h-3 text-stone-400" />
                              <span>{contactPhone}</span>
                            </span>
                          )}
                          {branch.latitude && branch.longitude && (
                            <a
                              href={`https://maps.google.com/?q=${branch.latitude},${branch.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-red-600 font-bold underline"
                            >
                              Xaritada ko‘rish
                            </a>
                          )}
                        </div>
                      </div>
                      <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected && !isDisabled ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-stone-300'
                      }`}>
                        {isSelected && !isDisabled && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5 text-[11px] text-emerald-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {language === 'uz'
                  ? `Tayyor bo‘lish vaqti: ~${selectedEligibility?.estimated_minutes || 15} daqiqa. Buyurtma tayyor bo‘lgach xabar yuboriladi.`
                  : `Время готовности: ~${selectedEligibility?.estimated_minutes || 15} мин. Мы уведомим вас, когда заказ будет готов.`}
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
                <MapPin className="w-4 h-4 text-red-600" />
                <span>{t('deliveryAddressSection')}</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('address_manager')}
                className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5"
              >
                <span>{t('edit')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {selectedAddress ? (
              <div
                onClick={() => navigate('address_manager')}
                className="p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border border-stone-200/80 cursor-pointer flex items-start justify-between gap-2 transition-all active:scale-[0.99]"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                    <span className="bg-red-100 text-red-700 text-[10px] font-extrabold px-1.5 py-0.2 rounded-md">
                      {selectedAddress.title || t('tagHome')}
                    </span>
                    <span>{selectedAddress.city}</span>
                  </div>
                  <div className="text-xs text-stone-800 font-bold flex items-center gap-1 mt-0.5">
                    <span className="text-red-600">📍</span>
                    <span>
                      {selectedAddress.street}{selectedAddress.house ? `, ${selectedAddress.house}` : ''}
                      {selectedAddress.apartment ? `, xonadon ${selectedAddress.apartment}` : ''}
                    </span>
                  </div>
                  {selectedAddress.landmark && (
                    <div className="text-[10px] text-stone-400">
                      Mo‘ljal: {selectedAddress.landmark}
                    </div>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 shrink-0 mt-1" />
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => navigate('address_manager')}
                  className="w-full py-3 px-3 bg-red-50 hover:bg-red-100/80 border border-red-300 rounded-xl text-xs font-black text-red-700 flex items-center justify-between transition-colors shadow-2xs"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="text-base">📍</span>
                    <span>
                      {language === 'uz' ? 'Yetkazib berish manzilini tanlang' : 'Выберите адрес доставки'}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-red-600" />
                </button>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('address_manager', { autoDetect: true })}
                    className="py-2 px-2.5 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 rounded-xl text-[11px] font-bold border border-stone-200 flex items-center justify-center gap-1 transition-all"
                  >
                    <span>🛰 GPS orqali</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('address_manager', { openAdd: true })}
                    className="py-2 px-2.5 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 rounded-xl text-[11px] font-bold border border-stone-200 flex items-center justify-center gap-1 transition-all"
                  >
                    <span>➕ Yangi manzil</span>
                  </button>
                </div>
              </div>
            )}

            {/* Multi-Branch Fulfillment Selector for Delivery (Auto + Manual Switch) */}
            {activeBranches.length > 0 && (
              <div className="pt-2 border-t border-stone-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-stone-700 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-red-600" />
                    <span>Buyurtma qaysi filialdan yuborilsin?</span>
                  </span>
                  <span className="text-[10px] font-bold text-stone-500">
                    {branchAssignmentType === 'AUTO' ? 'Avtomatik eng yaqini' : 'Qo‘lda tanlangan'}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {activeBranches.map((br) => {
                    const elig = eligibleOptions.find((e) => e.branch_id === br.id);
                    const isSelected = br.id === selectedBranchId;
                    const isDisabled = elig ? !elig.eligible : false;
                    return (
                      <button
                        key={br.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          setBranchAssignmentType('MANUAL');
                          setSelectedBranchId(br.id);
                        }}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                          isDisabled
                            ? 'border-stone-200 bg-stone-100/70 opacity-60 cursor-not-allowed'
                            : isSelected
                            ? 'border-red-600 bg-red-50/40 ring-1 ring-red-600'
                            : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{language === 'uz' ? br.nameUz : br.nameRu}</span>
                            {elig?.distance_km !== undefined && (
                              <span className="text-[10px] font-mono text-stone-500">
                                {elig.distance_km} km
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {isDisabled && elig?.reason ? elig.reason : (
                              <>~{elig?.estimated_minutes || estimatedTravelMinutes} {uz ? 'daq' : 'мин'} · {
                                isSelected ? (checkingFee ? '…' : formatMoney(currentDeliveryFee))
                                  : (elig?.delivery_fee != null ? '≈ ' + formatMoney(elig.delivery_fee) : '—')
                              }</>
                            )}
                          </div>
                        </div>
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected && !isDisabled
                              ? 'border-red-600 bg-red-600 text-white'
                              : 'border-stone-300'
                          }`}
                        >
                          {isSelected && !isDisabled && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dynamic Branch Manager Contact Card (Updates live when selected branch changes) */}
        {effectiveBranch && (
          <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Filial bilan bog‘lanish
              </div>
              <div className="text-xs font-black text-stone-900 truncate">
                {selectedEligibility?.branch_name || (language === 'uz' ? effectiveBranch.nameUz : effectiveBranch.nameRu)}
              </div>
              {(selectedEligibility?.manager_name || effectiveBranch.manager_name || effectiveBranch.manager) && (
                <div className="text-[11px] text-stone-600 truncate">
                  Menejer: <span className="font-bold text-stone-800">{selectedEligibility?.manager_name || effectiveBranch.manager_name || effectiveBranch.manager}</span>
                </div>
              )}
              <div className="text-[11px] font-mono font-bold text-stone-700">
                {selectedEligibility?.public_contact_phone || selectedEligibility?.branch_phone || effectiveBranch.public_contact_phone || effectiveBranch.phone}
              </div>
            </div>
            {(selectedEligibility?.public_contact_phone || selectedEligibility?.branch_phone || effectiveBranch.public_contact_phone || effectiveBranch.phone) && (
              <a
                href={`tel:${String(selectedEligibility?.public_contact_phone || selectedEligibility?.branch_phone || effectiveBranch.public_contact_phone || effectiveBranch.phone).replace(/[^\d+]/g, '')}`}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-bold shadow-sm transition-all"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Qo‘ng‘iroq</span>
              </a>
            )}
          </div>
        )}

        {/* Section 3: Delivery Method & Time Slots */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
            <Truck className="w-4 h-4 text-red-600" />
            <span>{t('deliveryMethodSection')}</span>
          </div>

          <div className="space-y-2" role="group" aria-label={t('deliveryMethodSection')}>
            {methods.map(({id, title, icon: Icon, price}) => {
              const active = deliveryMethod === id;
              const amount = active ? currentDeliveryFee : price;
              const estimated = id !== 'pickup' && (!active || !selectedAddress || !selectedEligibility?.eligible);
              return (
                <button type="button" key={id} data-tariff={id} aria-pressed={active}
                  disabled={isSubmitting || isRedirectingToPayment}
                  onClick={() => { if (!active) { setFeeChange(null); setDeliveryMethod(id); } }}
                  className={`w-full flex items-center gap-2.5 rounded-2xl border p-3 text-left transition-colors duration-200 motion-reduce:transition-none motion-safe:active:scale-[0.99] ${
                    active ? 'bg-[#fff6f6] border-[#a42140] text-[#831a33]' : 'bg-white border-stone-200 text-stone-800'
                  }`}>
                  <span className={`grid place-items-center size-9 shrink-0 rounded-xl transition-colors motion-reduce:transition-none ${
                    active ? 'bg-[#a42140] text-white' : 'bg-stone-100 text-stone-600'
                  }`}><Icon className="size-4" /></span>
                  <span className="flex-1 min-w-0 text-xs font-bold [overflow-wrap:anywhere]">{title}</span>
                  <span className="text-right max-w-[48%] [overflow-wrap:anywhere]">
                    <span key={String(amount) + String(active)} className="block font-bold text-[13px] tabular-nums store-price-update" data-price={amount}>
                      {active && checkingFee ? '…' : amount === 0 ? (uz ? 'Bepul' : 'Бесплатно') : formatMoney(amount)}
                    </span>
                    <span className="block text-[10px] font-medium text-stone-600">
                      {estimated ? (uz ? 'Taxminiy' : 'Примерно') : active ? (uz ? 'Tanlandi' : 'Выбрано') : (uz ? 'Filialdan' : 'Из магазина')}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div role="status" aria-live="polite" aria-atomic="true" className="text-xs text-stone-600">
            {checkingFee ? (uz ? 'Narx tekshirilmoqda…' : 'Проверяем стоимость…') :
              feeChange && feeChange.to === currentDeliveryFee ? (
                <div className="rounded-xl bg-[#faf6f3] p-3 store-price-update">
                  {uz ? 'Yetkazish haqi o‘zgardi' : 'Стоимость доставки изменилась'}
                  <strong className="block mt-1 tabular-nums">{formatMoney(feeChange.from)} → {formatMoney(feeChange.to)}</strong>
                </div>
              ) : null}
            {!isPickup && !selectedAddress && <p className="mt-1">{uz ? 'Aniq narx uchun manzilni tanlang.' : 'Выберите адрес для уточнения цены.'}</p>}
          </div>

          {/* Real road distance & zone transparency info */}
          {!isPickup && effectiveDistanceKm !== undefined && (
            <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-stone-800 text-[11px]">
                  <Navigation className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span>{language === 'uz' ? 'Masofaga qarab hisoblangan marshrut' : 'Маршрут и расчет по расстоянию'}</span>
                </span>
                <span
                  className={`font-mono font-bold px-2 py-0.5 rounded-lg border text-[10px] ${
                    effectiveDistanceKm === 0
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : 'text-red-600 bg-red-50 border-red-200'
                  }`}
                >
                  {effectiveDistanceKm === 0
                    ? language === 'uz'
                      ? '0 km • 0 daq (Do‘konning o‘zida)'
                      : '0 км • 0 мин (В магазине)'
                    : effectiveDistanceKm < 0.10
                    ? language === 'uz'
                      ? `${effectiveDistanceKm} km • 10–15 daq (Do‘kon yonida)`
                      : `${effectiveDistanceKm} км • 10–15 мин (Рядом с магазином)`
                    : `~${effectiveDistanceKm} km • ~${estimatedTravelMinutes} daq`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1.5 border-t border-stone-200/60">
                <div>
                  <span className="text-stone-400 block text-[9px] uppercase tracking-wide">
                    {language === 'uz' ? 'Jo‘natuvchi ombor/do‘kon' : 'Склад отправки'}
                  </span>
                  <span
                    className="font-medium text-stone-700 truncate block text-[11px]"
                    title={liveRoute?.hubAddress || (language === 'uz' ? effectiveBranch?.addressUz : effectiveBranch?.addressRu)}
                  >
                    {liveRoute?.hubName || (language === 'uz' ? effectiveBranch?.nameUz : effectiveBranch?.nameRu) || 'SAHAR.UZ Filiali'}
                  </span>
                  <span className="text-[10px] text-stone-500 block truncate">
                    {liveRoute?.hubAddress || (language === 'uz' ? effectiveBranch?.addressUz : effectiveBranch?.addressRu)}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[9px] uppercase tracking-wide">
                    {language === 'uz' ? 'Tarif zonasi' : 'Тарифная зона'}
                  </span>
                  <span className="font-bold text-emerald-700 truncate block text-[11px]">
                    {currentZoneName}
                  </span>
                </div>
              </div>

              {deliveryConfig.freeDeliveryThreshold && subtotal < deliveryConfig.freeDeliveryThreshold && (
                <div className="flex items-center justify-between text-[11px] text-amber-800 bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200/60">
                  <span>{language === 'uz' ? 'Bepul yetkazishgacha qoldi:' : 'До бесплатной доставки:'}</span>
                  <span className="font-bold">
                    {formatMoney(deliveryConfig.freeDeliveryThreshold - subtotal)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Dynamic Delivery Time Slot Selection (Courier only) */}
          {!isPickup && (
            <div className="pt-2 border-t border-stone-100">
              <DeliverySlotPicker
                selectedSlotId={selectedSlot?.id}
                selectedDate={selectedDateOption?.dateString}
                onSelectSlot={(slot, dateOpt) => {
                  setSelectedSlot(slot);
                  setSelectedDateOption(dateOpt);
                }}
                isExpress={deliveryMethod === 'express_30min'}
              />
            </div>
          )}
        </div>

        {/* Section 4: Comment for Courier */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
            <MessageSquare className="w-4 h-4 text-red-600" />
            <span>{t('commentLabel')}</span>
          </div>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('commentPlaceholder')}
            className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 focus:border-red-500 rounded-xl text-xs text-stone-900 focus:outline-none resize-none"
          />
        </div>

        {/* Section 5: Payment Method */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
              <ShieldCheck className="w-4 h-4 text-red-600" />
              <span>{t('paymentSection')}</span>
            </div>
            <span className="text-[10px] text-stone-400 font-medium">Xavfsiz to‘lov</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('cash_on_delivery')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'cash_on_delivery'
                  ? 'border-red-600 bg-red-50/50 text-red-950 ring-1 ring-red-600 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-base">💵</span>
                {paymentMethod === 'cash_on_delivery' && (
                  <span className="w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">
                {language === 'uz' ? 'Naqd to‘lov' : 'Наличными'}
              </div>
              <div className="text-[9px] text-stone-400">Eshikda qabul qilinganda</div>
            </button>

            {onlineMethods.includes('click') && (
              <button
              type="button"
              onClick={() => setPaymentMethod('click')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'click'
                  ? 'border-blue-500 bg-blue-50/50 text-blue-950 ring-1 ring-blue-500 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-black text-[9px] tracking-wide">
                  CLICK
                </span>
                {paymentMethod === 'click' && (
                  <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">Click orqali</div>
              <div className="text-[9px] text-stone-400">Ilova orqali tezkor</div>
            </button>
            )}

            {onlineMethods.includes('payme') && (
              <button
              type="button"
              onClick={() => setPaymentMethod('payme')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'payme'
                  ? 'border-teal-500 bg-teal-50/50 text-teal-950 ring-1 ring-teal-500 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="px-1.5 py-0.5 rounded bg-teal-500 text-white font-black text-[9px] tracking-wide">
                  PAYME
                </span>
                {paymentMethod === 'payme' && (
                  <span className="w-4 h-4 rounded-full bg-teal-500 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">Payme orqali</div>
              <div className="text-[9px] text-stone-400">Hamyon yoki karta</div>
            </button>
            )}

            {onlineMethods.includes('xazna') && (
              <button
              type="button"
              onClick={() => setPaymentMethod('xazna')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'xazna'
                  ? 'border-purple-600 bg-purple-50/50 text-purple-950 ring-1 ring-purple-600 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white font-black text-[9px] tracking-wide">
                  XAZNA
                </span>
                {paymentMethod === 'xazna' && (
                  <span className="w-4 h-4 rounded-full bg-purple-600 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">Xazna orqali</div>
              <div className="text-[9px] text-stone-400">Tezkor to‘lov shlyuzi</div>
            </button>
            )}

            {onlineMethods.includes('paynet') && (
              <button
              type="button"
              onClick={() => setPaymentMethod('paynet')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'paynet'
                  ? 'border-emerald-600 bg-emerald-50/50 text-emerald-950 ring-1 ring-emerald-600 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[9px] tracking-wide">
                  PAYNET
                </span>
                {paymentMethod === 'paynet' && (
                  <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">Paynet orqali</div>
              <div className="text-[9px] text-stone-400">Milliy to‘lov tizimi</div>
            </button>
            )}

            <button
              type="button"
              onClick={() => setPaymentMethod('card')}
              className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all ${
                paymentMethod === 'card'
                  ? 'border-red-600 bg-red-50/50 text-red-950 ring-1 ring-red-600 shadow-xs'
                  : 'border-stone-200 bg-stone-50 hover:bg-stone-100/70 text-stone-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-base">💳</span>
                {paymentMethod === 'card' && (
                  <span className="w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center text-[10px] font-black">
                    ✓
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold mt-2 leading-tight">
                {language === 'uz' ? 'Karta orqali' : 'Картой'}
              </div>
              <div className="text-[9px] text-stone-400">Kuryer terminalida</div>
            </button>
          </div>
        </div>

        {/* Section 5.5: Promo Code (Promokod) */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-xs font-heading">
              <Tag className="w-4 h-4 text-red-600" />
              <span>{language === 'uz' ? 'Promokod / Chegirma kodi' : 'Промокод / Скидочный код'}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsPromoModalOpen(true)}
              className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>{language === 'uz' ? 'Mavjud kodlar' : 'Доступные купоны'}</span>
            </button>
          </div>

          {appliedPromo ? (
            <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-black text-xs">
                  ✓
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-xs tracking-wider text-emerald-800">
                      {appliedPromo.code}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                      -{formatMoney(promoDiscount)}
                    </span>
                  </div>
                  <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                    {language === 'uz' ? appliedPromo.titleUz : appliedPromo.titleRu}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  removePromoCode();
                  showToast(
                    language === 'uz' ? 'Promokod bekor qilindi' : 'Промокод отменен',
                    'info'
                  );
                }}
                className="p-1.5 rounded-lg hover:bg-emerald-100 text-stone-500 hover:text-red-600 transition-colors"
                title={language === 'uz' ? 'Bekor qilish' : 'Отменить'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value.toUpperCase());
                      setPromoError(null);
                    }}
                    placeholder={language === 'uz' ? 'Promokodni kiriting (masalan: SAHAR2026)' : 'Введите промокод'}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 focus:border-red-500 rounded-xl text-xs font-bold text-stone-900 uppercase tracking-wider focus:outline-none"
                  />
                  {promoInput && (
                    <button
                      type="button"
                      onClick={() => setPromoInput('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyPromo(promoInput)}
                  disabled={!promoInput.trim()}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 disabled:opacity-40 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  {language === 'uz' ? 'Qo‘llash' : 'Применить'}
                </button>
              </div>

              {promoError && (
                <div className="text-[11px] font-bold text-red-600 flex items-center gap-1 animate-in fade-in">
                  <span>⚠️</span>
                  <span>{promoError}</span>
                </div>
              )}

              {/* Quick suggestion chips */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-stone-400 font-medium">
                  {language === 'uz' ? 'Tavsiya:' : 'Рекомендуем:'}
                </span>
                {['XUSH_KELIBSIZ', 'SAHAR2026'].map((sampleCode) => (
                  <button
                    key={sampleCode}
                    type="button"
                    onClick={() => handleApplyPromo(sampleCode)}
                    className="px-2 py-0.5 bg-stone-100 hover:bg-red-50 hover:text-red-600 hover:border-red-200 border border-stone-200 rounded-md text-[10px] font-mono font-bold text-stone-600 transition-colors cursor-pointer"
                  >
                    {sampleCode}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Section 6: Order Summary */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="font-bold text-stone-900 text-xs font-heading flex items-center justify-between">
            <span>{t('orderSummary')}</span>
            <span className="text-stone-400 font-normal">{cart.length} xil</span>
          </div>

          {/* Compact item list */}
          <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
            {cart.map((item) => {
              const title = language === 'uz' ? item.product.nameUz : item.product.nameRu;
              const unit = formatUnit(item.product.unit, language);
              return (
                <div
                  key={JSON.stringify([item.productId, item.variantId])}
                  className="flex items-center justify-between text-xs text-stone-700"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <StoreImage
                      src={item.variant?.image || item.product.image}
                      alt=""
                      className="w-6 h-6 rounded-md object-cover shrink-0"
                    />
                    <span className="truncate max-w-[180px]">{title}</span>
                    <span className="text-stone-400 font-bold text-[10px]">
                      x{item.quantity} {unit}
                    </span>
                  </div>
                  <span className="font-bold text-stone-900">
                    {formatMoney(item.product.price * item.quantity)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-stone-200 space-y-1.5 text-xs">
            <div className="flex justify-between text-stone-500">
              <span>{t('subtotal')}</span>
              <span className="font-bold text-stone-800">{formatMoney(subtotal)}</span>
            </div>
            <div className="flex justify-between text-stone-500">
              <span>{t('deliveryFee')}</span>
              <span className="font-bold text-stone-800">
                {isPickup
                  ? (language === 'uz' ? '0 so‘m (Olib ketish)' : '0 сум (Самовывоз)')
                  : currentDeliveryFee === 0
                  ? t('freeDelivery')
                  : formatMoney(currentDeliveryFee)}
              </span>
            </div>
            {redeemedPoints > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold">
                <span>{language === 'uz' ? 'Sahar Ballar chegirmasi' : 'Скидка баллами'}</span>
                <span>-{formatMoney(redeemedPoints)}</span>
              </div>
            )}
            {appliedBonus && bonusDiscount > 0 && (
              <div className="flex justify-between text-red-600 font-bold">
                <span>{language === 'uz' ? appliedBonus.titleUz : appliedBonus.titleRu}</span>
                <span>-{formatMoney(bonusDiscount)}</span>
              </div>
            )}
            {appliedPromo && promoDiscount > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold bg-emerald-50/60 -mx-1 px-2 py-1 rounded-lg">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>
                    {language === 'uz'
                      ? `Promokod chegirmasi (${appliedPromo.code})`
                      : `Скидка по промокоду (${appliedPromo.code})`}
                  </span>
                </span>
                <span>-{formatMoney(promoDiscount)}</span>
              </div>
            )}
            {webCampaign && <div role="status" className="flex justify-between gap-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
              <span>{language==='uz'?'SAHAR aksiyasi':'Акция SAHAR'}</span>
              <span>−{formatMoney(webCampaign.discount)}</span>
            </div>}
            <div className="flex justify-between text-sm font-black text-stone-900 pt-1 border-t border-stone-100">
              <span className="font-heading">{t('total')}</span>
              <span className="text-red-600 font-heading text-base">
                {formatMoney(currentTotal)}
              </span>
            </div>
          </div>
        </div>
      </form>

      {/* Sticky Bottom Confirm Button */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 p-3.5 pb-safe shadow-2xl">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] text-stone-400 font-bold uppercase tracking-wider">
              {t('total')}
            </div>
            <div key={checkingFee ? 'pending' : currentTotal} className="text-base sm:text-lg font-black font-heading text-stone-900 tabular-nums store-price-update" data-checkout-total={currentTotal}>
              {checkingFee ? '…' : formatMoney(currentTotal)}
            </div>
          </div>

          <button
            id="confirm-checkout-order-btn"
            onClick={handleConfirmOrder}
            disabled={checkingFee || !isMinOrderMet || isSubmitting || isRedirectingToPayment || cart.length === 0}
            className="flex-1 min-h-12 bg-[#a42140] hover:bg-[#861830] motion-safe:active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-[#a42140]/20 flex items-center justify-center gap-2 transition-all motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {checkingFee ? (
              <span role="status">{language === 'uz' ? 'Hisoblanmoqda…' : 'Рассчитываем…'}</span>
            ) : isRedirectingToPayment ? (
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>
                  {language === 'uz' ? 'To‘lov sahifasiga yo‘naltirilmoqda...' : 'Перенаправление на оплату...'}
                </span>
              </div>
            ) : isSubmitting ? (
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>
                  {language === 'uz' ? 'Buyurtma rasmiylashtirilmoqda...' : 'Оформление заказа...'}
                </span>
              </div>
            ) : !isMinOrderMet ? (
              <div className="flex items-center gap-1.5 text-center">
                <AlertTriangle className="w-4 h-4 text-amber-200" />
                <span>
                  {language === 'uz'
                    ? `Yana ${formatMoney(missingOrderAmount)} qo‘shing`
                    : `Еще на ${formatMoney(missingOrderAmount)}`}
                </span>
              </div>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('confirmOrderBtn')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Promo Code Selector Modal */}
      <PromoCodeModal
        isOpen={isPromoModalOpen}
        onClose={() => setIsPromoModalOpen(false)}
        onSelectPromo={(code) => {
          setIsPromoModalOpen(false);
        }}
      />

      {/* Incomplete Profile Modal (Full Registration Step) */}
      {showProfileCompletionModal && (
        <div id="incomplete-profile-modal" className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-5 sm:p-6 shadow-2xl border border-stone-200 animate-in fade-in zoom-in duration-200 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shadow-xs shrink-0">
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base text-stone-900 leading-snug">
                    {language === 'uz'
                      ? 'Buyurtmani davom ettirish uchun profilingizni to‘ldiring'
                      : 'Заполните профиль, чтобы продолжить оформление заказа'}
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {language === 'uz'
                      ? 'Kuryer siz bilan bog‘lanishi va yetkazib berishi uchun ma’lumotlarni kiriting'
                      : 'Укажите контактные данные для доставки заказа'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileCompletionModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfileAndContinue} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {language === 'uz' ? 'Ism va familiyangiz' : 'Имя и фамилия'} *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={modalName}
                    onChange={(e) => {
                      setModalName(e.target.value);
                      setModalError('');
                    }}
                    placeholder={language === 'uz' ? 'Masalan: Sardor Aliyev' : 'Например: Сардор Алиев'}
                    className="w-full pl-10 pr-3.5 py-3 rounded-2xl border border-stone-200 focus:outline-hidden focus:border-red-500 text-sm font-medium bg-stone-50/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {language === 'uz' ? 'Telefon raqamingiz' : 'Номер телефона'} *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    value={modalPhone}
                    onChange={(e) => {
                      setModalPhone(e.target.value);
                      setModalError('');
                    }}
                    placeholder="+998 90 123 45 67"
                    className="w-full pl-10 pr-3.5 py-3 rounded-2xl border border-stone-200 focus:outline-hidden focus:border-red-500 text-sm font-medium bg-stone-50/50 font-mono"
                  />
                </div>
                <p className="text-[11px] text-stone-400 mt-1">
                  {language === 'uz'
                    ? 'Kuryer ushbu raqam orqali siz bilan bog‘lanadi'
                    : 'Курьер свяжется с вами по этому номеру'}
                </p>
              </div>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowProfileCompletionModal(false)}
                  className="flex-1 py-3 px-4 rounded-2xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-bold transition-all cursor-pointer"
                >
                  {language === 'uz' ? 'Bekor qilish' : 'Отмена'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-3 px-4 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-98 text-white text-xs font-black transition-all shadow-md shadow-red-600/20 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{language === 'uz' ? 'Saqlash va davom etish' : 'Сохранить и продолжить'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
