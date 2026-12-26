import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Building2,
  Store,
  MapPin,
  Clock,
  Phone,
  User,
  Plus,
  Search,
  Filter,
  Edit3,
  Trash2,
  Archive,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
  Truck,
  DollarSign,
  Package,
  Layers,
  ChevronRight,
  Upload,
  Image as ImageIcon,
  Compass,
  Calendar,
  ShieldCheck,
  Eye,
  SlidersHorizontal,
  RotateCcw,
  Sparkles,
  BarChart3,
  FileSpreadsheet,
  Users,
  ArrowLeftRight,
} from 'lucide-react';
import {
  Branch,
  BranchSchedule,
  DeliveryZone,
  AdminUser,
  BranchControlCenterDatePreset,
  BranchesOverviewResponse,
  BranchOverviewListItem,
} from '../../../types';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import { SwipeToDelete } from '../../common/SwipeToDelete';
import {
  MultiBranchCentralDashboardPanel,
  BranchInventoryPanel,
  DailyBranchReportsPanel,
  BranchCrmPanel,
  BranchTransfersPanel,
} from './MultiBranchOperationsPanels';
import { BranchDetailsView, BranchDetailSection } from './BranchDetailsView';
import { BranchInfrastructurePanel } from './BranchInfrastructurePanel';

interface Props {
  adminUser?: AdminUser | null;
  isSuperAdmin?: boolean;
  onNavigateModule?: (mod: string) => void;
  detailBranchId?: string | null;
  onOpenBranchDetail?: (branchId: string) => void;
  onBackFromBranchDetail?: () => void;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const UZ_REGIONS = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Samarqand viloyati',
  'Farg‘ona viloyati',
  'Andijon viloyati',
  'Namangan viloyati',
  'Buxoro viloyati',
  'Qashqadaryo viloyati',
  'Surxondaryo viloyati',
  'Xorazm viloyati',
  'Navoiy viloyati',
  'Jizzax viloyati',
  'Sirdaryo viloyati',
  'Qoraqalpog‘iston Respublikasi',
];

const LEGACY_REGION_MAP: Record<string, string> = {
  'tashkent region': 'Toshkent viloyati',
  'toshkent region': 'Toshkent viloyati',
  'tashkent city': 'Toshkent shahri',
  tashkent: 'Toshkent shahri',
  'samarkand region': 'Samarqand viloyati',
  'fergana region': 'Farg‘ona viloyati',
  'andijan region': 'Andijon viloyati',
  'namangan region': 'Namangan viloyati',
  'bukhara region': 'Buxoro viloyati',
  'kashkadarya region': 'Qashqadaryo viloyati',
  'surkhandarya region': 'Surxondaryo viloyati',
  'khorezm region': 'Xorazm viloyati',
  'navoi region': 'Navoiy viloyati',
  'jizzakh region': 'Jizzax viloyati',
  'syrdarya region': 'Sirdaryo viloyati',
  karakalpakstan: 'Qoraqalpog‘iston Respublikasi',
};

const normalizeRegionValue = (raw?: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Toshkent viloyati';
  if (UZ_REGIONS.includes(trimmed)) return trimmed;
  const mapped = LEGACY_REGION_MAP[trimmed.toLowerCase()];
  return mapped || trimmed;
};

const DEFAULT_SCHEDULE: BranchSchedule = {
  monday: { open: '08:00', close: '23:00', isClosed: false },
  tuesday: { open: '08:00', close: '23:00', isClosed: false },
  wednesday: { open: '08:00', close: '23:00', isClosed: false },
  thursday: { open: '08:00', close: '23:00', isClosed: false },
  friday: { open: '08:00', close: '23:00', isClosed: false },
  saturday: { open: '08:00', close: '23:00', isClosed: false },
  sunday: { open: '08:00', close: '23:00', isClosed: false },
  lunchBreak: 'Tushliksiz uzluksiz',
  temporarilyClosed: false,
};

export const BranchManagementWorkspace: React.FC<Props> = ({
  adminUser,
  isSuperAdmin = true,
  onNavigateModule,
  detailBranchId,
  onOpenBranchDetail,
  onBackFromBranchDetail,
  showToast = (msg) => console.log(msg),
}) => {
  // Navigation / Tabs
  const [activeTab, setActiveTab] = useState<'branches' | 'dashboard' | 'inventory' | 'transfers' | 'infrastructure' | 'reports' | 'crm' | 'zones'>('branches');
  const [selectedDetailBranchId, setSelectedDetailBranchId] = useState<string | null>(detailBranchId ?? null);
  const [selectedDetailSection, setSelectedDetailSection] = useState<BranchDetailSection>('overview');
  const [focusedBranchId, setFocusedBranchId] = useState<string>('');

  // Keep branch profile view strictly synced with unified navigation history when controlled
  useEffect(() => {
    if (detailBranchId !== undefined) {
      setSelectedDetailBranchId(detailBranchId);
    }
  }, [detailBranchId]);

  // Overview Control Center KPIs & Date Filter (Asia/Tashkent)
  const [rangePreset, setRangePreset] = useState<BranchControlCenterDatePreset>('today');
  const [customStart, setCustomStart] = useState<string>(() => getTashkentDateString());
  const [customEnd, setCustomEnd] = useState<string>(() => getTashkentDateString());
  const [overviewData, setOverviewData] = useState<BranchesOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  // Branch data & filtering
  const [branches, setBranches] = useState<Branch[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'TEMPORARILY_CLOSED' | 'ARCHIVED'>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Branch Modal State (Create & Edit)
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [formSection, setFormSection] = useState<'basic' | 'schedule' | 'warehouse' | 'delivery' | 'status'>('basic');
  const [isSavingBranch, setIsSavingBranch] = useState(false);
  const [saveButtonStatus, setSaveButtonStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const isSavingBranchRef = useRef(false);
  const closeModalTimerRef = useRef<number | null>(null);
  const createIdempotencyKeyRef = useRef<string>('');
  const hasServerBranchesRef = useRef(false);

  // Branch Form Values
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formLogo, setFormLogo] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formManager, setFormManager] = useState('');
  const [formManagerPhone, setFormManagerPhone] = useState('');
  const [formPublicContactPhone, setFormPublicContactPhone] = useState('');
  const [formManagerStatus, setFormManagerStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [formPhone, setFormPhone] = useState('+998 ');
  const [formRegion, setFormRegion] = useState('Toshkent shahri');
  const [formCity, setFormCity] = useState('');
  const [formStreet, setFormStreet] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formLatitude, setFormLatitude] = useState<string>('');
  const [formLongitude, setFormLongitude] = useState<string>('');
  const [formDescription, setFormDescription] = useState('');

  // Schedule Form Values
  const [formSchedule, setFormSchedule] = useState<BranchSchedule>(DEFAULT_SCHEDULE);
  const [formWorkingHoursText, setFormWorkingHoursText] = useState('08:00 - 23:00');

  // Warehouse & Register Form Values
  const [formHasWarehouse, setFormHasWarehouse] = useState(true);
  const [formWarehouseName, setFormWarehouseName] = useState('');
  const [formCashRegisterName, setFormCashRegisterName] = useState('');

  // Delivery & Pickup Form Values
  const [formDeliveryEnabled, setFormDeliveryEnabled] = useState(true);
  const [formPickupEnabled, setFormPickupEnabled] = useState(true);
  const [formDeliveryRadiusKm, setFormDeliveryRadiusKm] = useState('15');
  const [formDeliveryBaseFee, setFormDeliveryBaseFee] = useState('15000');
  const [formMinOrderAmount, setFormMinOrderAmount] = useState('40000');
  const [formEstimatedDeliveryMinutes, setFormEstimatedDeliveryMinutes] = useState('30');
  const [formEstimatedPickupMinutes, setFormEstimatedPickupMinutes] = useState('15');
  const [formAssignedZones, setFormAssignedZones] = useState<string[]>([]);

  // Status Form Value
  const [formStatus, setFormStatus] = useState<'ACTIVE' | 'INACTIVE' | 'TEMPORARILY_CLOSED' | 'ARCHIVED'>('ACTIVE');

  // Delete & Archive Confirmation
  const [deleteConfirmBranch, setDeleteConfirmBranch] = useState<Branch | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Delivery Zone Modal State
  const [isZoneModalOpen, setIsZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<DeliveryZone | null>(null);
  const [zoneNameUz, setZoneNameUz] = useState('');
  const [zoneNameRu, setZoneNameRu] = useState('');
  const [zoneRegion, setZoneRegion] = useState('Toshkent shahri');
  const [zoneDistrict, setZoneDistrict] = useState('');
  const [zoneBranchId, setZoneBranchId] = useState('');
  const [zoneEstimatedMinutes, setZoneEstimatedMinutes] = useState('30');
  const [zoneDeliveryFee, setZoneDeliveryFee] = useState('15000');
  const [zoneMinOrderAmount, setZoneMinOrderAmount] = useState('40000');
  const [zoneExpressAvailable, setZoneExpressAvailable] = useState(true);
  const [zoneStatus, setZoneStatus] = useState<'ACTIVE' | 'INACTIVE' | 'LIMITED'>('ACTIVE');

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const qs = new URLSearchParams({ range: rangePreset, includeArchived: 'true' });
      if (rangePreset === 'custom') {
        qs.set('startDate', customStart);
        qs.set('endDate', customEnd);
      }
      const res = await fetch(`/api/admin/branches/overview?${qs.toString()}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success) {
          setOverviewData(json as BranchesOverviewResponse);
        }
      }
    } catch {
      // Keep prior overview state on transient failure
    } finally {
      setOverviewLoading(false);
    }
  }, [rangePreset, customStart, customEnd]);

  // Load authoritative data from backend with synchronous db fallback
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Fetch Branches
      let branchesData: Branch[] = [];
      try {
        const res = await fetch('/api/admin/branches?includeArchived=true', {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.branches)) {
            branchesData = json.branches;
            hasServerBranchesRef.current = true;
          }
        }
      } catch {
        // Fallback to local db
      }
      if (!branchesData || branchesData.length === 0) {
        branchesData = isSuperAdmin
          ? db.getBranches(true)
          : db.getBranches(true).filter((b) => !adminUser?.branch_id || b.id === adminUser.branch_id);
      }
      setBranches(branchesData);

      // 2. Fetch Delivery Zones
      let zonesData: DeliveryZone[] = [];
      try {
        const res = await fetch('/api/admin/delivery-zones?includeInactive=true', {
          credentials: 'include',
          headers: { ...authService.getAdminAuthHeaders() },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.zones)) {
            zonesData = json.zones;
          }
        }
      } catch {
        // Fallback to local db
      }
      if (!zonesData || zonesData.length === 0) {
        zonesData = db.getDeliveryZones(true);
      }
      setDeliveryZones(zonesData);

      // 3. Fetch aggregated Global KPIs & per-branch real stats
      await fetchOverview();
    } catch (err: any) {
      console.error('Error loading branch management data:', err);
      showToast('Ma’lumotlarni yuklashda xatolik', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast, fetchOverview, isSuperAdmin, adminUser?.branch_id]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      if (!hasServerBranchesRef.current) {
        setBranches(db.getBranches(true));
      }
      setDeliveryZones(db.getDeliveryZones(true));
    });
    return () => {
      unsub();
      if (closeModalTimerRef.current !== null) {
        window.clearTimeout(closeModalTimerRef.current);
      }
    };
  }, [loadData]);

  // Open Create Modal
  const handleOpenCreateModal = () => {
    if (closeModalTimerRef.current !== null) {
      window.clearTimeout(closeModalTimerRef.current);
      closeModalTimerRef.current = null;
    }
    setEditingBranch(null);
    setFormSection('basic');
    setIsSavingBranch(false);
    isSavingBranchRef.current = false;
    createIdempotencyKeyRef.current = `br-create-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setSaveButtonStatus('idle');
    setSaveErrorMessage(null);
    setFormName('');
    const nextCodeNum = branches.length + 1;
    setFormCode(`SHR-BR-${String(nextCodeNum).padStart(2, '0')}`);
    setFormLogo('');
    setFormImage('');
    setFormManager(adminUser?.name || '');
    setFormManagerPhone('');
    setFormPublicContactPhone('');
    setFormManagerStatus('ACTIVE');
    setFormPhone('+998 ');
    setFormRegion('Toshkent viloyati');
    setFormCity('');
    setFormStreet('');
    setFormAddress('');
    setFormLatitude('41.47127');
    setFormLongitude('69.57564');
    setFormDescription('');
    setFormSchedule({ ...DEFAULT_SCHEDULE });
    setFormWorkingHoursText('08:00 - 23:00');
    setFormHasWarehouse(true);
    setFormWarehouseName(`Ombor #SHR-${nextCodeNum}`);
    setFormCashRegisterName(`Kassa #1`);
    setFormDeliveryEnabled(true);
    setFormPickupEnabled(true);
    setFormDeliveryRadiusKm('15');
    setFormDeliveryBaseFee('15000');
    setFormMinOrderAmount('40000');
    setFormEstimatedDeliveryMinutes('30');
    setFormEstimatedPickupMinutes('15');
    setFormAssignedZones([]);
    setFormStatus('ACTIVE');
    setIsBranchModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (branch: Branch) => {
    if (closeModalTimerRef.current !== null) {
      window.clearTimeout(closeModalTimerRef.current);
      closeModalTimerRef.current = null;
    }
    setEditingBranch(branch);
    setFormSection('basic');
    setIsSavingBranch(false);
    isSavingBranchRef.current = false;
    setSaveButtonStatus('idle');
    setSaveErrorMessage(null);
    setFormName(branch.name || '');
    setFormCode(branch.code || `SHR-BR-${branch.id.slice(-2)}`);
    setFormLogo(branch.logo || '');
    setFormImage(branch.image || '');
    setFormManager(branch.manager_name || branch.manager || '');
    setFormManagerPhone(branch.manager_phone || '');
    setFormPublicContactPhone(branch.public_contact_phone || branch.phone || '');
    setFormManagerStatus(branch.manager_status || 'ACTIVE');
    setFormPhone(branch.phone || '');
    setFormRegion(normalizeRegionValue(branch.region));
    setFormCity(branch.city || '');
    setFormStreet(branch.street || '');
    setFormAddress(branch.address || '');
    setFormLatitude(
      branch.latitude !== undefined && branch.latitude !== null && Number.isFinite(Number(branch.latitude))
        ? String(branch.latitude)
        : ''
    );
    setFormLongitude(
      branch.longitude !== undefined && branch.longitude !== null && Number.isFinite(Number(branch.longitude))
        ? String(branch.longitude)
        : ''
    );
    setFormDescription(branch.description || '');
    setFormSchedule({
      ...DEFAULT_SCHEDULE,
      ...(branch.schedule || {}),
      temporarilyClosed: Boolean(branch.schedule?.temporarilyClosed),
    });
    setFormWorkingHoursText(branch.working_hours || (branch as any).workingHours || '08:00 - 23:00');
    setFormHasWarehouse(branch.has_warehouse !== false);
    setFormWarehouseName(branch.warehouse_name || '');
    setFormCashRegisterName(branch.cash_register_name || '');
    setFormDeliveryEnabled(branch.delivery_enabled !== false);
    setFormPickupEnabled(branch.pickup_enabled !== false);
    setFormDeliveryRadiusKm(String(branch.delivery_radius_km ?? 15));
    setFormDeliveryBaseFee(String(branch.delivery_base_fee ?? 15000));
    setFormMinOrderAmount(String(branch.min_order_amount ?? 40000));
    setFormEstimatedDeliveryMinutes(String(branch.estimated_delivery_minutes ?? 30));
    setFormEstimatedPickupMinutes(String(branch.estimated_pickup_minutes ?? 15));
    setFormAssignedZones(Array.isArray(branch.assigned_delivery_zones) ? [...branch.assigned_delivery_zones] : []);
    setFormStatus(branch.status || (branch.is_active ? 'ACTIVE' : 'INACTIVE'));
    setIsBranchModalOpen(true);
  };

  // Save Branch (Create or Update — collects all 5 configuration tabs)
  const submitBranchForm = async () => {
    if (isSavingBranchRef.current) return;

    setSaveErrorMessage(null);

    const trimmedName = formName.trim();
    if (!trimmedName) {
      const msg = 'Filial nomini kiritish majburiy';
      setSaveErrorMessage(msg);
      setSaveButtonStatus('error');
      showToast(msg, 'error');
      setFormSection('basic');
      return;
    }

    // Parse and validate optional GPS coordinates (supports comma or dot decimals)
    let parsedLat: number | undefined;
    let parsedLng: number | undefined;
    const rawLat = formLatitude.trim().replace(',', '.');
    const rawLng = formLongitude.trim().replace(',', '.');
    if (rawLat !== '') {
      const n = Number(rawLat);
      if (!Number.isFinite(n) || n < -90 || n > 90) {
        const msg = 'Kenglik (Latitude) -90 dan 90 gacha bo‘lgan to‘g‘ri son bo‘lishi kerak';
        setSaveErrorMessage(msg);
        setSaveButtonStatus('error');
        showToast(msg, 'error');
        setFormSection('basic');
        return;
      }
      parsedLat = n;
    }
    if (rawLng !== '') {
      const n = Number(rawLng);
      if (!Number.isFinite(n) || n < -180 || n > 180) {
        const msg = 'Uzunlik (Longitude) -180 dan 180 gacha bo‘lgan to‘g‘ri son bo‘lishi kerak';
        setSaveErrorMessage(msg);
        setSaveButtonStatus('error');
        showToast(msg, 'error');
        setFormSection('basic');
        return;
      }
      parsedLng = n;
    }

    // Validate Tab D numeric fields cleanly (allowing 0, rejecting negative/NaN)
    const parseNonNegative = (raw: string, fallback: number, label: string): number | null => {
      const cleaned = String(raw ?? '').trim().replace(',', '.');
      if (cleaned === '') return fallback;
      const n = Number(cleaned);
      if (!Number.isFinite(n) || n < 0) {
        const msg = `${label} 0 yoki undan katta son bo‘lishi kerak`;
        setSaveErrorMessage(msg);
        setSaveButtonStatus('error');
        showToast(msg, 'error');
        setFormSection('delivery');
        return null;
      }
      return n;
    };

    const deliveryRadiusKm = parseNonNegative(formDeliveryRadiusKm, 15, 'Yetkazish radiusi');
    if (deliveryRadiusKm === null) return;
    const deliveryBaseFee = parseNonNegative(formDeliveryBaseFee, 0, 'Baza yetkazish narxi');
    if (deliveryBaseFee === null) return;
    const minOrderAmount = parseNonNegative(formMinOrderAmount, 0, 'Minimal buyurtma summasi');
    if (minOrderAmount === null) return;
    const estimatedDeliveryMinutes = parseNonNegative(formEstimatedDeliveryMinutes, 30, 'Taxminiy yetkazish vaqti');
    if (estimatedDeliveryMinutes === null) return;
    const estimatedPickupMinutes = parseNonNegative(formEstimatedPickupMinutes, 15, 'Olib ketishga tayyorlash vaqti');
    if (estimatedPickupMinutes === null) return;

    const normalizedRegion = normalizeRegionValue(formRegion);
    const trimmedAddress = formAddress.trim();
    const resolvedAddress =
      trimmedAddress || [normalizedRegion, formCity.trim(), formStreet.trim()].filter(Boolean).join(', ');

    const isUpdate = Boolean(editingBranch);
    if (isUpdate && !String(editingBranch?.id || '').trim()) {
      const msg = 'Tahrirlanayotgan filial identifikatori (ID) topilmadi. Oynani yopib qayta oching.';
      setSaveErrorMessage(msg);
      setSaveButtonStatus('error');
      showToast(msg, 'error');
      return;
    }

    const trimmedLogo = formLogo.trim();
    const trimmedImage = formImage.trim();
    const prevLogo = String(editingBranch?.logo || '').trim();
    const prevImage = String(editingBranch?.image || '').trim();

    // During UPDATE, NEVER re-upload unchanged multi-megabyte inline images/logos
    const shouldSendLogo = !isUpdate || trimmedLogo !== prevLogo;
    const shouldSendImage = !isUpdate || trimmedImage !== prevImage;

    const payload: Partial<Branch> = {
      ...(isUpdate && editingBranch ? { id: editingBranch.id } : {}),
      // Section A: Asosiy ma'lumotlar
      name: trimmedName,
      code: formCode.trim(),
      ...(shouldSendLogo ? { logo: trimmedLogo } : {}),
      ...(shouldSendImage ? { image: trimmedImage } : {}),
      manager: formManager.trim(),
      manager_name: formManager.trim(),
      manager_phone: formManagerPhone.trim(),
      public_contact_phone: formPublicContactPhone.trim() || formPhone.trim(),
      manager_status: formManagerStatus,
      phone: formPhone.trim() || formPublicContactPhone.trim(),
      region: normalizedRegion,
      city: formCity.trim(),
      street: formStreet.trim(),
      address: resolvedAddress,
      ...(parsedLat !== undefined ? { latitude: parsedLat } : {}),
      ...(parsedLng !== undefined ? { longitude: parsedLng } : {}),
      description: formDescription.trim(),
      // Section B: Ish vaqti
      schedule: {
        ...DEFAULT_SCHEDULE,
        ...formSchedule,
        temporarilyClosed: Boolean(formSchedule.temporarilyClosed),
      },
      working_hours: formWorkingHoursText.trim() || '08:00 - 23:00',
      // Section C: Ombor va savdo
      has_warehouse: formHasWarehouse,
      warehouse_name: formWarehouseName.trim(),
      cash_register_name: formCashRegisterName.trim(),
      // Section D: Yetkazib berish
      delivery_enabled: formDeliveryEnabled,
      pickup_enabled: formPickupEnabled,
      delivery_radius_km: deliveryRadiusKm,
      delivery_base_fee: deliveryBaseFee,
      min_order_amount: minOrderAmount,
      estimated_delivery_minutes: estimatedDeliveryMinutes,
      estimated_pickup_minutes: estimatedPickupMinutes,
      assigned_delivery_zones: [...formAssignedZones],
      // Section E: Holat
      status: formStatus,
      is_active: formStatus === 'ACTIVE',
    };

    isSavingBranchRef.current = true;
    setIsSavingBranch(true);
    setSaveButtonStatus('saving');

    try {
      const url = isUpdate && editingBranch
        ? `/api/admin/branches/${encodeURIComponent(editingBranch.id)}`
        : '/api/admin/branches';
      const method = isUpdate ? 'PUT' : 'POST';

      if (!isUpdate && !createIdempotencyKeyRef.current) {
        createIdempotencyKeyRef.current = `br-create-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

      const serializedBody = JSON.stringify(payload);
      const sendRequest = async () =>
        fetch(url, {
          method,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
            ...(!isUpdate && createIdempotencyKeyRef.current
              ? { 'x-idempotency-key': createIdempotencyKeyRef.current }
              : {}),
          },
          body: serializedBody,
        });

      let res = await sendRequest();

      // Safe single retry on transient proxy/tunnel socket reset (PUT is idempotent; POST carries x-idempotency-key)
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        await new Promise((r) => setTimeout(r, 500));
        res = await sendRequest();
      }

      // If session token expired or missing in Telegram WebView, recover session once and retry
      if (res.status === 401) {
        const recovery = await authService.recoverStaffSession(false);
        if (recovery.recovered) {
          res = await sendRequest();
        }
      }

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text().catch(() => '');
      let json: any = {};
      if (rawText) {
        try {
          json = JSON.parse(rawText);
        } catch {
          json = {};
        }
      }

      if (!res.ok || json.success === false) {
        const backendError = typeof json?.error === 'string' && json.error.trim() ? json.error.trim() : '';
        let userFriendlyError: string;
        if (res.status === 530) {
          userFriendlyError =
            'Server bilan vaqtinchalik ulanish uzildi. Iltimos, mini-ilovani yopib qayta oching va qaytadan urinib ko‘ring.';
        } else if (res.status === 502 || res.status === 503 || res.status === 504) {
          userFriendlyError =
            'Server hozircha javob bermayapti. Bir necha soniyadan so‘ng qayta urinib ko‘ring.';
        } else if (res.status === 413) {
          userFriendlyError =
            backendError || 'Yuklangan rasm hajmi juda katta. Iltimos, kichikroq rasm tanlab qayta urinib ko‘ring.';
        } else if (res.status === 404) {
          userFriendlyError =
            backendError || 'Tahrirlanayotgan filial serverda topilmadi. Sahifani yangilab qayta urinib ko‘ring.';
        } else if (res.status === 409) {
          userFriendlyError =
            backendError || 'Bu filial kodi yoki ma’lumotlari allaqachon mavjud.';
        } else if (res.status === 401) {
          userFriendlyError = backendError || 'Sessiya muddati tugagan. Iltimos, qayta tizimga kiring.';
        } else if (res.status === 403) {
          userFriendlyError = backendError || 'Ushbu amalni bajarish uchun sizda ruxsat yo‘q.';
        } else if (res.status >= 500) {
          userFriendlyError =
            backendError || 'Serverda ichki xatolik yuz berdi. Iltimos, birozdan so‘ng qayta urinib ko‘ring.';
        } else {
          userFriendlyError =
            backendError ||
            `Filialni saqlashda xatolik yuz berdi (HTTP ${res.status}). Ma’lumotlarni tekshirib qayta urinib ko‘ring.`;
        }
        console.error('[BranchSave HTTP Error]', {
          url,
          method,
          branchId: editingBranch?.id || null,
          status: res.status,
          statusText: res.statusText,
          contentType,
          payloadBytes: serializedBody.length,
          origin: typeof window !== 'undefined' ? window.location.origin : '',
          serverError: backendError || null,
          rawPreview: !backendError && rawText ? rawText.slice(0, 300) : undefined,
        });
        throw new Error(userFriendlyError);
      }

      const savedBranch: Branch | null = json.branch || null;
      if (!savedBranch) {
        throw new Error('Server filial ma’lumotlarini qaytarmadi. Qayta urinib ko‘ring.');
      }

      createIdempotencyKeyRef.current = '';

      // Immediately reflect authoritative server record in React state & local db cache
      setBranches((prev) => {
        const exists = prev.some((b) => b.id === savedBranch.id);
        return exists ? prev.map((b) => (b.id === savedBranch.id ? savedBranch : b)) : [...prev, savedBranch];
      });
      try {
        db.saveBranch(savedBranch);
      } catch (cacheErr) {
        console.warn('Local branch cache sync skipped after server save:', cacheErr);
      }

      setSaveButtonStatus('saved');
      setSaveErrorMessage(null);
      showToast(
        editingBranch ? 'Filial sozlamalari muvaffaqiyatli saqlandi' : 'Yangi filial muvaffaqiyatli qo‘shildi',
        'success'
      );

      await loadData();

      closeModalTimerRef.current = window.setTimeout(() => {
        setIsBranchModalOpen(false);
        setEditingBranch(null);
        setSaveButtonStatus('idle');
        setSaveErrorMessage(null);
        closeModalTimerRef.current = null;
      }, 350);
    } catch (err: any) {
      console.error('Save branch error:', err);
      const rawMsg = String(err?.message || '');
      const isNetworkFailure =
        err instanceof TypeError ||
        rawMsg.toLowerCase().includes('failed to fetch') ||
        rawMsg.toLowerCase().includes('networkerror');
      const errMsg = isNetworkFailure
        ? 'Internet yoki server bilan aloqa uzildi. Ulanishni tekshirib qayta urinib ko‘ring.'
        : rawMsg || 'Filialni saqlashda xatolik yuz berdi';
      setSaveErrorMessage(errMsg);
      setSaveButtonStatus('error');
      showToast(errMsg, 'error');
    } finally {
      isSavingBranchRef.current = false;
      setIsSavingBranch(false);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitBranchForm();
  };

  // Toggle Branch Status (Quick Action)
  const handleToggleStatus = async (branch: Branch) => {
    const newStatus = branch.status === 'ACTIVE' ? 'TEMPORARILY_CLOSED' : 'ACTIVE';
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(branch.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({ status: newStatus, is_active: newStatus === 'ACTIVE' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        throw new Error(json.error || 'Holatni o‘zgartirishda xatolik');
      }
      db.saveBranch({ ...branch, status: newStatus, is_active: newStatus === 'ACTIVE' });
      showToast(
        newStatus === 'ACTIVE' ? `«${branch.name}» faollashtirildi` : `«${branch.name}» vaqtincha to‘xtatildi`,
        'success'
      );
      await loadData();
    } catch (e: any) {
      showToast(e?.message || 'Holatni o‘zgartirishda xatolik', 'error');
    }
  };

  // Archive Branch
  const handleArchiveBranch = async (branch: Branch) => {
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(branch.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Arxivlashda xatolik');
      }
      db.archiveBranch(branch.id);
      showToast(`«${branch.name}» arxivlandi`, 'info');
      await loadData();
    } catch (e: any) {
      showToast(e?.message || 'Arxivlashda xatolik', 'error');
      throw e;
    }
  };

  // Restore Branch
  const handleRestoreBranch = async (branch: Branch) => {
    try {
      await fetch(`/api/admin/branches/${encodeURIComponent(branch.id)}/restore`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      db.restoreBranch(branch.id);
      showToast(`«${branch.name}» qayta faollashtirildi`, 'success');
      await loadData();
    } catch {
      showToast('Tiklashda xatolik', 'error');
    }
  };

  // Confirm Delete Branch
  const handleDeleteBranch = async (hard: boolean = false) => {
    if (!deleteConfirmBranch) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(deleteConfirmBranch.id)}?hard=${hard}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'O‘chirishda xatolik');
      }
      db.deleteBranch(deleteConfirmBranch.id, hard);
      showToast(`«${deleteConfirmBranch.name}» o‘chirildi`, 'success');
      setDeleteConfirmBranch(null);
      await loadData();
    } catch (e: any) {
      showToast(e?.message || 'O‘chirishda xatolik', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Get current GPS
  const handleGetCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setFormLatitude(pos.coords.latitude.toFixed(6));
          setFormLongitude(pos.coords.longitude.toFixed(6));
          showToast('GPS koordinatalari muvaffaqiyatli aniqlandi', 'success');
        },
        () => {
          showToast('Joylashuvni aniqlashga ruxsat berilmadi', 'error');
        }
      );
    }
  };

  // Handle Image Upload File (auto-compress large mobile photos so PUT/POST stay fast & reliable)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'logo' | 'image') => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Rasm hajmi 10MB dan oshmasligi kerak', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) return;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = target === 'logo' ? 512 : 1200;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (target === 'logo') setFormLogo(rawDataUrl);
            else setFormImage(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const mime = target === 'logo' && file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          const compressed = canvas.toDataURL(mime, 0.82);
          const finalUrl = compressed.length < rawDataUrl.length ? compressed : rawDataUrl;
          if (target === 'logo') setFormLogo(finalUrl);
          else setFormImage(finalUrl);
        } catch {
          if (target === 'logo') setFormLogo(rawDataUrl);
          else setFormImage(rawDataUrl);
        }
      };
      img.onerror = () => {
        if (target === 'logo') setFormLogo(rawDataUrl);
        else setFormImage(rawDataUrl);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Zone Management Handlers
  const handleOpenZoneModal = (zone?: DeliveryZone) => {
    if (zone) {
      setEditingZone(zone);
      setZoneNameUz(zone.nameUz);
      setZoneNameRu(zone.nameRu || zone.nameUz);
      setZoneRegion(zone.region || 'Toshkent shahri');
      setZoneDistrict(zone.district || zone.nameUz);
      setZoneBranchId(zone.assignedBranchId || '');
      setZoneEstimatedMinutes(String(zone.estimatedMinutes || 30));
      setZoneDeliveryFee(String(zone.deliveryFee || 15000));
      setZoneMinOrderAmount(String(zone.minOrderAmount || 40000));
      setZoneExpressAvailable(zone.expressAvailable !== false);
      setZoneStatus(zone.status || 'ACTIVE');
    } else {
      setEditingZone(null);
      setZoneNameUz('');
      setZoneNameRu('');
      setZoneRegion('Toshkent shahri');
      setZoneDistrict('');
      setZoneBranchId(branches[0]?.id || '');
      setZoneEstimatedMinutes('30');
      setZoneDeliveryFee('15000');
      setZoneMinOrderAmount('40000');
      setZoneExpressAvailable(true);
      setZoneStatus('ACTIVE');
    }
    setIsZoneModalOpen(true);
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneNameUz.trim()) {
      showToast('Hudud nomini kiritish shart', 'error');
      return;
    }

    const assignedBranch = branches.find((b) => b.id === zoneBranchId);

    const payload: Partial<DeliveryZone> = {
      id: editingZone ? editingZone.id : undefined,
      nameUz: zoneNameUz.trim(),
      nameRu: zoneNameRu.trim() || zoneNameUz.trim(),
      region: zoneRegion,
      district: zoneDistrict.trim() || zoneNameUz.trim(),
      assignedBranchId: zoneBranchId || undefined,
      assignedBranchName: assignedBranch ? assignedBranch.name : undefined,
      estimatedMinutes: Number(zoneEstimatedMinutes) || 30,
      deliveryFee: Number(zoneDeliveryFee) || 15000,
      minOrderAmount: Number(zoneMinOrderAmount) || 40000,
      expressAvailable: zoneExpressAvailable,
      status: zoneStatus,
    };

    try {
      const url = editingZone ? `/api/admin/delivery-zones/${editingZone.id}` : '/api/admin/delivery-zones';
      const method = editingZone ? 'PUT' : 'POST';
      await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      db.saveDeliveryZone(payload);
      showToast(editingZone ? 'Hudud yangilandi' : 'Yangi yetkazish zonasi qo‘shildi', 'success');
      setIsZoneModalOpen(false);
      await loadData();
    } catch {
      showToast('Zonani saqlashda xatolik', 'error');
    }
  };

  const handleDeleteZone = async (zoneId: string) => {
    const res = await fetch(`/api/admin/delivery-zones/${encodeURIComponent(zoneId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const msg = d.error || 'O‘chirishda xatolik';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    db.deleteDeliveryZone(zoneId);
    showToast('Yetkazish zonasi o‘chirildi', 'success');
    await loadData();
  };

  // Filtered Branches
  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      // Status filter
      if (statusFilter !== 'ALL') {
        const bStatus = b.status || (b.is_active ? 'ACTIVE' : 'INACTIVE');
        if (bStatus !== statusFilter) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          (b.name || '').toLowerCase().includes(q) ||
          (b.code || '').toLowerCase().includes(q) ||
          (b.manager || '').toLowerCase().includes(q) ||
          (b.city || '').toLowerCase().includes(q) ||
          (b.address || '').toLowerCase().includes(q) ||
          (b.phone || '').includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [branches, statusFilter, searchQuery]);

  const overviewByBranchId = useMemo(() => {
    const map = new Map<string, BranchOverviewListItem>();
    for (const row of overviewData?.branches || []) {
      map.set(row.branch_id, row);
    }
    return map;
  }, [overviewData]);

  const fmtSum = (val: number | undefined | null) =>
    `${Math.round(Number(val || 0)).toLocaleString('ru-RU')} so‘m`;

  const kpis = overviewData?.kpis;
  const computedActiveCount = branches.filter(
    (b) => (b.status || (b.is_active ? 'ACTIVE' : 'INACTIVE')) === 'ACTIVE'
  ).length;
  const computedTempClosedCount = branches.filter(
    (b) => b.status === 'TEMPORARILY_CLOSED'
  ).length;

  const openBranchDetails = (branchId: string, sec: BranchDetailSection = 'overview') => {
    setSelectedDetailSection(sec);
    setSelectedDetailBranchId(branchId);
    if (onOpenBranchDetail) {
      onOpenBranchDetail(branchId);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-stone-900 dark:text-stone-100 pb-16">
      {selectedDetailBranchId ? (
        <BranchDetailsView
          branchId={selectedDetailBranchId}
          branches={branches}
          isSuperAdmin={isSuperAdmin}
          adminUser={adminUser}
          initialSection={selectedDetailSection}
          initialRange={rangePreset}
          initialStartDate={customStart}
          initialEndDate={customEnd}
          onBack={() => {
            if (onBackFromBranchDetail) {
              onBackFromBranchDetail();
            } else {
              setSelectedDetailBranchId(null);
            }
          }}
          onSelectBranch={(nextId) => {
            setSelectedDetailBranchId(nextId);
            if (onOpenBranchDetail) {
              onOpenBranchDetail(nextId);
            }
          }}
          onEditBranch={(b) => handleOpenEditModal(b)}
          onOpenBranchInventory={(bId) => {
            setSelectedDetailBranchId(null);
            setFocusedBranchId(bId);
            setActiveTab('inventory');
            if (onBackFromBranchDetail) {
              onBackFromBranchDetail();
            }
          }}
          onNavigateModule={onNavigateModule}
          showToast={showToast}
        />
      ) : (
        <>
      {/* Top Header Card */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-800 to-stone-900 border border-stone-700/80 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-500">
                <Store className="w-5 h-5" />
              </div>
              <h2 className="text-xl md:text-2xl font-black tracking-tight">
                Filiallar Boshqaruv Markazi
              </h2>
            </div>
            <p className="text-xs md:text-sm text-stone-300 max-w-2xl leading-relaxed">
              {isSuperAdmin
                ? 'Barcha filiallar bo‘yicha real vaqt rejimidagi savdo, buyurtmalar, kassa, ombor va xodimlar nazorati.'
                : 'Sizga biriktirilgan filialning savdo, buyurtmalar, kassa, ombor va hisobot ko‘rsatkichlari.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading || overviewLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-stone-800/80 hover:bg-stone-700 text-stone-200 border border-stone-700 text-xs font-bold transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading || overviewLoading ? 'animate-spin' : ''}`} />
              Yangilash
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs shadow-lg shadow-red-600/20 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Yangi filial qo‘shish
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Bar (Asia/Tashkent) */}
        <div className="mt-5 pt-4 border-t border-stone-700/60 flex flex-wrap items-center justify-between gap-2.5 text-xs relative z-10">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-stone-400 flex items-center gap-1 mr-1">
              <Calendar className="w-3.5 h-3.5" /> Sana (Asia/Tashkent):
            </span>
            {(
              [
                ['today', 'Bugun'],
                ['yesterday', 'Kecha'],
                ['7days', 'Oxirgi 7 kun'],
                ['month', 'Joriy oy'],
                ['last_month', 'O‘tgan oy'],
                ['custom', 'Maxsus oraliq'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRangePreset(id)}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  rangePreset === id
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-stone-800/80 text-stone-300 hover:bg-stone-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-stone-800 border border-stone-700 text-white font-mono"
              />
              <span className="text-stone-400">—</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-stone-800 border border-stone-700 text-white font-mono"
              />
            </div>
          )}

          {overviewData?.period && (
            <span className="text-[11px] font-mono text-stone-400">
              {overviewData.period.startDate} — {overviewData.period.endDate}
            </span>
          )}
        </div>

        {/* 8 Global KPI Cards (Strictly from Backend DB Aggregation) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs relative z-10">
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Jami filiallar</span>
            <span className="text-base font-black font-mono text-white mt-0.5 block">
              {kpis ? kpis.total_branches : branches.length}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">ta</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Faol filiallar</span>
            <span className="text-base font-black font-mono text-emerald-400 mt-0.5 block">
              {kpis ? kpis.active_branches : computedActiveCount}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">faol</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Vaqtincha yopiq filiallar</span>
            <span className="text-base font-black font-mono text-amber-400 mt-0.5 block">
              {kpis ? kpis.temporarily_closed_branches : computedTempClosedCount}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">yopiq</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Bugungi jami savdo</span>
            <span className="text-base font-black font-mono text-emerald-300 mt-0.5 block">
              {fmtSum(kpis?.today_total_sales)}
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Bugungi jami buyurtmalar</span>
            <span className="text-base font-black font-mono text-white mt-0.5 block">
              {kpis ? kpis.today_total_orders : 0}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">ta</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Jami POS tranzaksiyalar</span>
            <span className="text-base font-black font-mono text-amber-300 mt-0.5 block">
              {kpis ? kpis.total_pos_transactions : 0}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">ta</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Jami onlayn buyurtmalar</span>
            <span className="text-base font-black font-mono text-sky-300 mt-0.5 block">
              {kpis ? kpis.total_online_orders : 0}{' '}
              <span className="text-[10px] text-stone-400 font-sans font-normal">ta</span>
            </span>
          </div>
          <div className="bg-stone-800/60 border border-stone-700/50 rounded-2xl p-3">
            <span className="text-stone-400 block text-[11px]">Jami tovar kirimi qiymati</span>
            <span className="text-base font-black font-mono text-indigo-300 mt-0.5 block">
              {fmtSum(kpis?.total_inventory_receiving_value)}
            </span>
          </div>
        </div>
      </div>

      {/* Workspace Tabs (Multi-Branch Full Suite) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 dark:border-stone-800 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('branches')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'branches'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Filiallar ({branches.length})
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === 'dashboard'
                  ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Markaziy Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'inventory'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Package className="w-4 h-4" />
            Filial ombori & Kirim
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transfers')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'transfers'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            Filiallararo transfer
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('crm')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'crm'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Users className="w-4 h-4" />
            Filial CRM
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'reports'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Kunlik hisobotlar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('infrastructure')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'infrastructure'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Ombor, Kassa & Qurilmalar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('zones')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'zones'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Truck className="w-4 h-4" />
            Zonalar ({deliveryZones.length})
          </button>
        </div>

        {activeTab === 'branches' && (
          <div className="hidden sm:flex items-center gap-1 bg-stone-100 dark:bg-stone-800 p-1 rounded-xl border border-stone-200 dark:border-stone-700 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500'
              }`}
            >
              Karta ko‘rinish
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500'
              }`}
            >
              Jadval ko‘rinish
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: FILIALLAR (BRANCHES) */}
      {activeTab === 'branches' && (
        <div className="space-y-4">
          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white dark:bg-stone-900 p-3.5 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filial nomi, kodi, shahar yoki menejer bo‘yicha qidirish..."
                className="w-full pl-10 pr-4 py-2 bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-xl text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            {/* Status Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  statusFilter === 'ALL'
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
                }`}
              >
                Barchasi ({branches.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ACTIVE')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  statusFilter === 'ACTIVE'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                }`}
              >
                Faol
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('TEMPORARILY_CLOSED')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  statusFilter === 'TEMPORARILY_CLOSED'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100'
                }`}
              >
                Vaqtincha yopiq
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ARCHIVED')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  statusFilter === 'ARCHIVED'
                    ? 'bg-stone-600 text-white'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-500 hover:bg-stone-200'
                }`}
              >
                Arxivlangan
              </button>
            </div>
          </div>

          {/* Empty State */}
          {filteredBranches.length === 0 && (
            <div className="bg-white dark:bg-stone-900 border-2 border-dashed border-stone-200 dark:border-stone-800 rounded-3xl p-12 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-3xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400">
                <Store className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-black text-base md:text-lg text-stone-900 dark:text-stone-100">
                  {branches.length === 0 ? 'Filiallar mavjud emas' : 'Mos keladigan filial topilmadi'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  {branches.length === 0
                    ? 'Hozircha tizimda hech qanday filial kiritilmagan. Birinchi filialingizni qo‘shing va xodimlar hamda mijozlar uchun do‘koningizni faollashtiring.'
                    : 'Qidiruv shartlarini o‘zgartirib ko‘ring yoki yangi filial qo‘shing.'}
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md shadow-red-600/20 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Birinchi filialni qo‘shish
                </button>
              )}
            </div>
          )}

          {/* GRID VIEW */}
          {filteredBranches.length > 0 && viewMode === 'grid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBranches.map((branch) => {
                const ov = overviewByBranchId.get(branch.id);
                const bStatus = ov?.status || branch.status || (branch.is_active ? 'ACTIVE' : 'INACTIVE');
                const isClosed = bStatus === 'TEMPORARILY_CLOSED';
                const isArchived = bStatus === 'ARCHIVED';
                const managerDisplay = ov?.manager_name || branch.manager_name || branch.manager || 'Tayinlanmagan';
                const managerPhoneDisplay = ov?.manager_contact_number || branch.manager_phone || branch.phone || '—';

                return (
                  <SwipeToDelete
                    key={branch.id}
                    itemId={branch.id}
                    scope="admin-branches"
                    disabled={!isSuperAdmin || isArchived}
                    confirmRequired
                    isSoftDelete
                    confirmTitle="Filialni arxivlash"
                    confirmMessage={`"${branch.name}" filialini arxivlamoqchimisiz? Buyurtma va savdo tarixi xavfsiz saqlanadi.`}
                    confirmLabel="Arxivlash"
                    deleteLabel="Arxivlash"
                    successMessage={`"${branch.name}" arxivlandi`}
                    roundedClassName="rounded-3xl"
                    onDelete={() => handleArchiveBranch(branch)}
                    onUndo={() => handleRestoreBranch(branch)}
                  >
                    <div
                      className={`bg-white dark:bg-stone-900 rounded-3xl border ${
                        isArchived
                          ? 'border-stone-200 dark:border-stone-800 opacity-60'
                          : isClosed
                          ? 'border-amber-300 dark:border-amber-900/60 shadow-xs'
                          : 'border-stone-200 dark:border-stone-800 shadow-sm hover:border-red-500/50'
                      } overflow-hidden transition-all flex flex-col justify-between h-full`}
                    >
                    {/* Header Banner / Photo */}
                    <div
                      onClick={() => openBranchDetails(branch.id, 'overview')}
                      className="relative h-32 bg-stone-100 dark:bg-stone-800 flex items-center justify-center overflow-hidden cursor-pointer group"
                    >
                      {branch.image ? (
                        <img
                          src={branch.image}
                          alt={branch.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-stone-400">
                          <Store className="w-10 h-10 stroke-[1.5]" />
                          <span className="text-[10px] font-medium">Bino surati yuklanmagan</span>
                        </div>
                      )}

                      {/* Code Badge */}
                      <span className="absolute top-3 left-3 bg-stone-900/80 backdrop-blur-md text-white text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg">
                        {ov?.code || branch.code || `SHR-BR-${branch.id.slice(-2)}`}
                      </span>

                      {/* Status Badge */}
                      <div className="absolute top-3 right-3">
                        {bStatus === 'ACTIVE' && (
                          <span className="bg-emerald-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-sm flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            Faol
                          </span>
                        )}
                        {bStatus === 'TEMPORARILY_CLOSED' && (
                          <span className="bg-amber-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-sm">
                            Vaqtincha yopiq
                          </span>
                        )}
                        {bStatus === 'ARCHIVED' && (
                          <span className="bg-stone-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-sm">
                            Arxivlangan
                          </span>
                        )}
                        {bStatus === 'INACTIVE' && (
                          <span className="bg-rose-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-sm">
                            Faol emas
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openBranchDetails(branch.id, 'overview')}
                              className="text-left font-black text-sm md:text-base text-stone-900 dark:text-stone-100 hover:text-red-600 line-clamp-1 cursor-pointer"
                            >
                              {branch.name}
                            </button>
                            <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                              <span className="truncate">{ov?.full_address || branch.address || branch.city || 'Manzil ko‘rsatilmagan'}</span>
                            </p>
                          </div>
                        </div>

                        {/* Manager Info */}
                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                          <div className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 min-w-0">
                            <User className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="truncate font-semibold">{managerDisplay}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 min-w-0">
                            <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="truncate font-mono">{managerPhoneDisplay}</span>
                          </div>
                        </div>

                        {/* 12 Required Live Metrics Grid */}
                        <div className="bg-stone-50 dark:bg-stone-800/60 p-3 rounded-2xl border border-stone-200/80 dark:border-stone-700/80 grid grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <span className="text-[10px] text-stone-500 block">Bugungi savdo</span>
                            <span className="font-mono font-black text-emerald-600">
                              {fmtSum(ov?.today_sales)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Bugungi buyurtmalar</span>
                            <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                              {ov?.today_order_count ?? 0} ta
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">POS savdo</span>
                            <span className="font-mono font-bold text-amber-600">
                              {fmtSum(ov?.pos_sales)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Onlayn savdo</span>
                            <span className="font-mono font-bold text-blue-600">
                              {fmtSum(ov?.online_sales)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Kam qoldiq</span>
                            <span
                              className={`font-mono font-bold ${
                                (ov?.low_stock_warning_count ?? 0) > 0 ? 'text-rose-600' : 'text-stone-600 dark:text-stone-300'
                              }`}
                            >
                              {ov?.low_stock_warning_count ?? 0} ta
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Kutilayotgan</span>
                            <span
                              className={`font-mono font-bold ${
                                (ov?.pending_orders ?? 0) > 0 ? 'text-amber-600' : 'text-stone-600 dark:text-stone-300'
                              }`}
                            >
                              {ov?.pending_orders ?? 0} ta
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 5 Branch Actions + Status/Delete */}
                      <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openBranchDetails(branch.id, 'overview')}
                            className="flex-1 px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Batafsil
                          </button>
                          <button
                            type="button"
                            onClick={() => openBranchDetails(branch.id, 'employees')}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            title="Filial xodimlari"
                          >
                            <Users className="w-3.5 h-3.5" /> Xodimlar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFocusedBranchId(branch.id);
                              setActiveTab('inventory');
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            title="Filial ombori"
                          >
                            <Package className="w-3.5 h-3.5" /> Ombor
                          </button>
                          <button
                            type="button"
                            onClick={() => openBranchDetails(branch.id, 'reports')}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            title="Filial hisobotlari"
                          >
                            <BarChart3 className="w-3.5 h-3.5" /> Hisobot
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          {isSuperAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(branch)}
                              className={`px-2.5 py-1 rounded-xl font-bold transition-all text-[11px] cursor-pointer ${
                                bStatus === 'ACTIVE'
                                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100'
                                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                              }`}
                            >
                              {bStatus === 'ACTIVE' ? 'To‘xtatish' : 'Faollashtirish'}
                            </button>
                          ) : (
                            <span className="text-[10px] text-stone-400 font-medium">Biriktirilgan filial</span>
                          )}

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(branch)}
                              className="p-1.5 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-red-600 transition-all cursor-pointer"
                              title="Tahrirlash"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {isSuperAdmin && (
                              <>
                                {isArchived ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreBranch(branch)}
                                    className="p-1.5 rounded-xl text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-all cursor-pointer"
                                    title="Arxivdan qaytarish"
                                  >
                                    <RotateCcw className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleArchiveBranch(branch)}
                                    className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 transition-all cursor-pointer"
                                    title="Arxivlash"
                                  >
                                    <Archive className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmBranch(branch)}
                                  className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all cursor-pointer"
                                  title="O‘chirish"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  </SwipeToDelete>
                );
              })}
            </div>
          )}

          {/* TABLE VIEW */}
          {filteredBranches.length > 0 && viewMode === 'table' && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-700 text-stone-500 font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-3">Kodi / Nomi</th>
                      <th className="py-3 px-3">Manzil</th>
                      <th className="py-3 px-3">Menejer / Aloqa</th>
                      <th className="py-3 px-3 text-right">Bugungi savdo</th>
                      <th className="py-3 px-3 text-right">Buyurtma</th>
                      <th className="py-3 px-3 text-right">POS / Onlayn</th>
                      <th className="py-3 px-3 text-right">Kam qoldiq / Kutilmoqda</th>
                      <th className="py-3 px-3">Holat</th>
                      <th className="py-3 px-3 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {filteredBranches.map((branch) => {
                      const ov = overviewByBranchId.get(branch.id);
                      const bStatus = ov?.status || branch.status || (branch.is_active ? 'ACTIVE' : 'INACTIVE');
                      return (
                        <tr key={branch.id} className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => openBranchDetails(branch.id, 'overview')}
                              className="text-left font-bold text-stone-900 dark:text-stone-100 hover:text-red-600 cursor-pointer block"
                            >
                              {branch.name}
                            </button>
                            <span className="font-mono text-[10px] text-stone-500">
                              {ov?.code || branch.code || `SHR-BR-${branch.id.slice(-2)}`}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-stone-600 dark:text-stone-400 truncate max-w-[180px]">
                            {ov?.full_address || branch.address || branch.city || '—'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-stone-700 dark:text-stone-300">
                              {ov?.manager_name || branch.manager_name || branch.manager || '—'}
                            </div>
                            <div className="font-mono text-[10px] text-stone-500">
                              {ov?.manager_contact_number || branch.manager_phone || branch.phone || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">
                            {fmtSum(ov?.today_sales)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            {ov?.today_order_count ?? 0} ta
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-[11px]">
                            <div className="text-amber-600">{fmtSum(ov?.pos_sales)}</div>
                            <div className="text-blue-600">{fmtSum(ov?.online_sales)}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono">
                            <span className="text-rose-600 font-bold">{ov?.low_stock_warning_count ?? 0}</span> /{' '}
                            <span className="text-amber-600 font-bold">{ov?.pending_orders ?? 0}</span>
                          </td>
                          <td className="py-3 px-3">
                            {bStatus === 'ACTIVE' && (
                              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md">
                                Faol
                              </span>
                            )}
                            {bStatus === 'TEMPORARILY_CLOSED' && (
                              <span className="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-md">
                                Vaqtincha yopiq
                              </span>
                            )}
                            {bStatus === 'ARCHIVED' && (
                              <span className="text-[10px] font-bold text-stone-500 bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded-md">
                                Arxiv
                              </span>
                            )}
                            {bStatus === 'INACTIVE' && (
                              <span className="text-[10px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-md">
                                Faol emas
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openBranchDetails(branch.id, 'overview')}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                title="Tafsilotlar"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(branch)}
                                className="p-1.5 text-stone-600 dark:text-stone-300 hover:text-red-600 cursor-pointer"
                                title="Tahrirlash"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openBranchDetails(branch.id, 'employees')}
                                className="p-1.5 text-stone-600 dark:text-stone-300 hover:text-indigo-600 cursor-pointer"
                                title="Xodimlar"
                              >
                                <Users className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedBranchId(branch.id);
                                  setActiveTab('inventory');
                                }}
                                className="p-1.5 text-stone-600 dark:text-stone-300 hover:text-amber-600 cursor-pointer"
                                title="Ombor"
                              >
                                <Package className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openBranchDetails(branch.id, 'reports')}
                                className="p-1.5 text-stone-600 dark:text-stone-300 hover:text-emerald-600 cursor-pointer"
                                title="Hisobotlar"
                              >
                                <BarChart3 className="w-3.5 h-3.5" />
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmBranch(branch)}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 cursor-pointer"
                                  title="O‘chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: YETKAZIB BERISH ZONALARI (DELIVERY ZONES) */}
      {activeTab === 'zones' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800">
            <div>
              <h3 className="font-black text-sm md:text-base text-stone-900 dark:text-stone-100">
                Xizmat ko‘rsatiluvchi yetkazib berish tumanlari va hududlari
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Har bir hududga mas’ul filial, yetkazish vaqti va tariflarini mustaqil belgilash
              </p>
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => handleOpenZoneModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Yangi zona qo‘shish
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {deliveryZones.map((zone) => {
              const assignedBranch = branches.find((b) => b.id === zone.assignedBranchId);
              const isActive = zone.status !== 'INACTIVE';

              return (
                <SwipeToDelete
                  key={zone.id}
                  itemId={zone.id}
                  scope="delivery-zones"
                  disabled={!isSuperAdmin}
                  confirmRequired
                  confirmTitle="Yetkazish zonasini o‘chirish"
                  confirmMessage={`"${zone.nameUz}" yetkazib berish zonasini o‘chirmoqchimisiz?`}
                  confirmLabel="O‘chirish"
                  deleteLabel="O‘chirish"
                  successMessage={`"${zone.nameUz}" zonasi o‘chirildi`}
                  roundedClassName="rounded-2xl"
                  onDelete={() => handleDeleteZone(zone.id)}
                >
                  <div
                    className={`bg-white dark:bg-stone-900 rounded-2xl border ${
                      isActive ? 'border-stone-200 dark:border-stone-800' : 'border-stone-200 dark:border-stone-800 opacity-60'
                    } p-4 space-y-3 flex flex-col justify-between h-full`}
                  >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-xs text-stone-900 dark:text-stone-100">
                          {zone.nameUz}
                        </h4>
                        {zone.nameRu && zone.nameRu !== zone.nameUz && (
                          <span className="text-[10px] text-stone-400 block">{zone.nameRu}</span>
                        )}
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        isActive ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40' : 'text-stone-500 bg-stone-100'
                      }`}>
                        {isActive ? 'Faol' : 'To‘xtatilgan'}
                      </span>
                    </div>

                    <div className="text-[11px] space-y-1 pt-1 text-stone-600 dark:text-stone-400">
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Biriktirilgan filial:</span>
                        <strong className="text-stone-800 dark:text-stone-200 truncate max-w-[120px]">
                          {assignedBranch ? assignedBranch.name : 'Barcha filiallar'}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Taxminiy vaqt:</span>
                        <span className="font-mono font-bold text-stone-800 dark:text-stone-200">
                          ~{zone.estimatedMinutes} daqiqa
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Yetkazish narxi:</span>
                        <span className="font-mono font-bold text-red-600 dark:text-red-400">
                          {zone.deliveryFee?.toLocaleString()} so‘m
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Min. buyurtma:</span>
                        <span className="font-mono text-stone-700 dark:text-stone-300">
                          {zone.minOrderAmount?.toLocaleString()} so‘m
                        </span>
                      </div>
                    </div>
                  </div>

                  {isSuperAdmin && (
                    <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs">
                      <span className="text-[10px] font-medium text-stone-400">
                        {zone.expressAvailable ? '⚡ Tezkor 30m' : 'Standart'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenZoneModal(zone)}
                          className="p-1.5 text-stone-600 dark:text-stone-300 hover:text-red-600"
                          title="Tahrirlash"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteZone(zone.id)}
                          className="p-1.5 text-rose-500 hover:text-rose-700"
                          title="O‘chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                </SwipeToDelete>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: SUPER ADMIN CENTRAL DASHBOARD */}
      {activeTab === 'dashboard' && isSuperAdmin && (
        <MultiBranchCentralDashboardPanel
          branches={branches}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          showToast={showToast}
        />
      )}

      {/* TAB: BRANCH INVENTORY & RECEIVING */}
      {activeTab === 'inventory' && (
        <BranchInventoryPanel
          branches={branches}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          initialBranchId={focusedBranchId}
          showToast={showToast}
        />
      )}

      {/* TAB: INTER-BRANCH TRANSFERS */}
      {activeTab === 'transfers' && (
        <BranchTransfersPanel
          branches={branches}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          showToast={showToast}
        />
      )}

      {/* TAB: BRANCH CRM */}
      {activeTab === 'crm' && (
        <BranchCrmPanel
          branches={branches}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          initialBranchId={focusedBranchId}
          showToast={showToast}
        />
      )}

      {/* TAB: BRANCH INFRASTRUCTURE (WAREHOUSES, CASH REGISTERS, HARDWARE, TERMINALS, MIGRATION) */}
      {activeTab === 'infrastructure' && (
        <BranchInfrastructurePanel
          branches={branches}
          initialBranchId={focusedBranchId}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          showToast={showToast}
        />
      )}

      {/* TAB: DAILY REPORTS & TELEGRAM DISPATCH */}
      {activeTab === 'reports' && (
        <DailyBranchReportsPanel
          branches={branches}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          showToast={showToast}
        />
      )}
        </>
      )}

      {/* COMPREHENSIVE BRANCH MODAL (5 SECTIONS) */}
      {isBranchModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fade-in">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] pointer-events-auto">
            {/* Modal Header */}
            <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/50 dark:bg-stone-800/40">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-600/10 text-red-600 flex items-center justify-center font-bold">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base md:text-lg text-stone-900 dark:text-stone-100">
                    {editingBranch ? `Filialni tahrirlash: ${editingBranch.name}` : 'Yangi filial qo‘shish'}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Barcha 5 ta bo‘lim bo‘yicha to‘liq sozlamalar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBranchModalOpen(false)}
                className="p-2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Section Tabs */}
            <div className="flex items-center gap-1.5 p-3 border-b border-stone-200 dark:border-stone-800 bg-stone-100/50 dark:bg-stone-800/20 overflow-x-auto text-xs">
              <button
                type="button"
                onClick={() => setFormSection('basic')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  formSection === 'basic'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                A. Asosiy ma’lumotlar
              </button>
              <button
                type="button"
                onClick={() => setFormSection('schedule')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  formSection === 'schedule'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                B. Ish vaqti
              </button>
              <button
                type="button"
                onClick={() => setFormSection('warehouse')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  formSection === 'warehouse'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                C. Ombor va savdo
              </button>
              <button
                type="button"
                onClick={() => setFormSection('delivery')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  formSection === 'delivery'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                D. Yetkazib berish
              </button>
              <button
                type="button"
                onClick={() => setFormSection('status')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  formSection === 'status'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                E. Holat
              </button>
            </div>

            {/* Modal Body / Form */}
            <form
              id="branch-settings-form"
              noValidate
              onSubmit={handleSaveBranch}
              onChange={() => {
                if (saveButtonStatus === 'error') {
                  setSaveButtonStatus('idle');
                  setSaveErrorMessage(null);
                }
              }}
              className="p-6 overflow-y-auto space-y-4 flex-1 text-xs"
            >
              {/* SECTION A: ASOSIY MA'LUMOTLAR */}
              {formSection === 'basic' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1.5">
                        Filial nomi *
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="Masalan: SAHAR.UZ Chirchiq filiali"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-semibold focus:ring-2 focus:ring-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1.5">
                        Filial kodi (masalan: SHR-BR-01)
                      </label>
                      <input
                        type="text"
                        value={formCode}
                        onChange={(e) => setFormCode(e.target.value)}
                        placeholder="SHR-BR-01"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-mono font-bold focus:ring-2 focus:ring-red-500"
                      />
                    </div>
                  </div>

                  {/* Image & Logo */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1.5">
                        Bino surati (Fasad / Do‘kon surati)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={formImage}
                          onChange={(e) => setFormImage(e.target.value)}
                          placeholder="https://... yoki fayl yuklang"
                          className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
                        />
                        <label className="p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 cursor-pointer hover:bg-stone-200">
                          <Upload className="w-4 h-4 text-stone-600 dark:text-stone-400" />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleImageUpload(e, 'image')}
                          />
                        </label>
                      </div>
                      {formImage && (
                        <div className="mt-2 h-20 w-36 rounded-xl overflow-hidden border border-stone-300 dark:border-stone-700">
                          <img src={formImage} alt="Preview" className="w-full h-full object-cover" />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1.5">
                        Logo yoki belgi
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={formLogo}
                          onChange={(e) => setFormLogo(e.target.value)}
                          placeholder="Logo URL yoki fayl"
                          className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
                        />
                        <label className="p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 cursor-pointer hover:bg-stone-200">
                          <Upload className="w-4 h-4 text-stone-600 dark:text-stone-400" />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleImageUpload(e, 'logo')}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Manager & Public Contact Details */}
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Phone className="w-4 h-4 text-red-500" />
                      Filial menejeri va mijozlar uchun aloqa ma’lumotlari
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-stone-600 dark:text-stone-400 font-bold mb-1">
                          Filial menejeri ismi
                        </label>
                        <input
                          type="text"
                          value={formManager}
                          onChange={(e) => setFormManager(e.target.value)}
                          placeholder="Masalan: Sardor Rustamov"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-600 dark:text-stone-400 font-bold mb-1">
                          Menejer telefoni
                        </label>
                        <input
                          type="tel"
                          value={formManagerPhone}
                          onChange={(e) => setFormManagerPhone(e.target.value)}
                          placeholder="+998 90 123 45 67"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-600 dark:text-stone-400 font-bold mb-1">
                          Mijozlar qo‘ng‘iroq raqami (Public Contact)
                        </label>
                        <input
                          type="tel"
                          value={formPublicContactPhone}
                          onChange={(e) => setFormPublicContactPhone(e.target.value)}
                          placeholder="+998 70 715 00 11"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-600 dark:text-stone-400 font-bold mb-1">
                          Filial umumiy telefoni
                        </label>
                        <input
                          type="tel"
                          value={formPhone}
                          onChange={(e) => setFormPhone(e.target.value)}
                          placeholder="+998 70 715 00 11"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-mono font-bold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Address Section */}
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-red-500" />
                      Manzil va hududiy joylashuv
                    </span>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-stone-500 mb-1">Viloyat</label>
                        <select
                          value={formRegion}
                          onChange={(e) => setFormRegion(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-medium"
                        >
                          {formRegion && !UZ_REGIONS.includes(formRegion) && (
                            <option value={formRegion}>{formRegion}</option>
                          )}
                          {UZ_REGIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Shahar / Tuman</label>
                        <input
                          type="text"
                          value={formCity}
                          onChange={(e) => setFormCity(e.target.value)}
                          placeholder="Chirchiq shahri"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Ko‘cha va mo‘ljal</label>
                        <input
                          type="text"
                          value={formStreet}
                          onChange={(e) => setFormStreet(e.target.value)}
                          placeholder="Amir Temur shoh k., 104-uy"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-stone-500 mb-1">To‘liq rasmiy manzil (cheklarda chiqadigan)</label>
                      <input
                        type="text"
                        value={formAddress}
                        onChange={(e) => setFormAddress(e.target.value)}
                        placeholder="Chirchiq sh., Amir Temur shoh ko‘chasi, 104-uy"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800"
                      />
                    </div>

                    {/* GPS Coordinates */}
                    <div className="pt-2 border-t border-stone-200 dark:border-stone-700 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-stone-500 mb-1">Kenglik (Latitude)</label>
                          <input
                            type="text"
                            value={formLatitude}
                            onChange={(e) => setFormLatitude(e.target.value)}
                            placeholder="41.47127"
                            className="w-full px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-stone-500 mb-1">Uzunlik (Longitude)</label>
                          <input
                            type="text"
                            value={formLongitude}
                            onChange={(e) => setFormLongitude(e.target.value)}
                            placeholder="69.57564"
                            className="w-full px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono text-xs"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleGetCurrentLocation}
                        className="self-end px-3 py-2 rounded-xl bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 font-bold flex items-center gap-1.5 text-[11px]"
                      >
                        <Compass className="w-3.5 h-3.5 text-red-500" />
                        Hozirgi GPS
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1.5">
                      Qisqa tavsif / Izoh
                    </label>
                    <textarea
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Filial xususiyatlari, kirish joyi yoki qo‘shimcha ma’lumotlar..."
                      rows={2}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
                    />
                  </div>
                </div>
              )}

              {/* SECTION B: ISH VAQTI */}
              {formSection === 'schedule' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-indigo-500" />
                        Ish vaqti jadvali
                      </span>
                      <span className="text-[11px] text-stone-400">Dushanba – Yakshanba</span>
                    </div>

                    <div>
                      <label className="block text-stone-500 mb-1">Mijozlar ilovasida ko‘rinadigan umumiy matn</label>
                      <input
                        type="text"
                        value={formWorkingHoursText}
                        onChange={(e) => setFormWorkingHoursText(e.target.value)}
                        placeholder="Har kuni 08:00 - 23:00"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-bold"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="block text-stone-500 mb-1">Tushlik vaqti</label>
                        <input
                          type="text"
                          value={typeof formSchedule.lunchBreak === 'string' ? formSchedule.lunchBreak : (formSchedule.lunchBreak?.enabled ? `${formSchedule.lunchBreak.start} - ${formSchedule.lunchBreak.end}` : '')}
                          onChange={(e) =>
                            setFormSchedule({ ...formSchedule, lunchBreak: e.target.value })
                          }
                          placeholder="Tushliksiz uzluksiz yoki 13:00 - 14:00"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800"
                        />
                      </div>
                      <div className="flex items-center gap-3 pt-5">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(formSchedule.temporarilyClosed)}
                            onChange={(e) =>
                              setFormSchedule({ ...formSchedule, temporarilyClosed: e.target.checked })
                            }
                            className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                          />
                          <span className="font-bold text-stone-700 dark:text-stone-300">
                            Ta’mir yoki inventarizatsiya sababli vaqtincha yopilgan
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION C: OMBOR VA SAVDO */}
              {formSection === 'warehouse' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-emerald-500" />
                      Ombor va kassa tizimi
                    </span>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="hasWarehouse"
                        checked={formHasWarehouse}
                        onChange={(e) => setFormHasWarehouse(e.target.checked)}
                        className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                      />
                      <label htmlFor="hasWarehouse" className="font-bold text-stone-700 dark:text-stone-300 cursor-pointer">
                        Ushbu filialda mustaqil qabul va saqlash ombori mavjud
                      </label>
                    </div>

                    {formHasWarehouse && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <div>
                          <label className="block text-stone-500 mb-1">Ombor nomi</label>
                          <input
                            type="text"
                            value={formWarehouseName}
                            onChange={(e) => setFormWarehouseName(e.target.value)}
                            placeholder="Masalan: Chirchiq ombori #1"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-medium"
                          />
                        </div>
                        <div>
                          <label className="block text-stone-500 mb-1">Kassa apparati / Kassa hisobi</label>
                          <input
                            type="text"
                            value={formCashRegisterName}
                            onChange={(e) => setFormCashRegisterName(e.target.value)}
                            placeholder="Kassa apparati #1 (Fiskal)"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-medium"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION D: YETKAZIB BERISH */}
              {formSection === 'delivery' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-red-500" />
                      Kuryerlik va yetkazib berish parametrlari
                    </span>

                    <div className="flex flex-wrap items-center gap-5">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="delivEnabled"
                          checked={formDeliveryEnabled}
                          onChange={(e) => setFormDeliveryEnabled(e.target.checked)}
                          className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                        />
                        <label htmlFor="delivEnabled" className="font-bold text-stone-700 dark:text-stone-300 cursor-pointer">
                          Yetkazib berish (Delivery) yoqilgan
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="pickupEnabled"
                          checked={formPickupEnabled}
                          onChange={(e) => setFormPickupEnabled(e.target.checked)}
                          className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                        />
                        <label htmlFor="pickupEnabled" className="font-bold text-stone-700 dark:text-stone-300 cursor-pointer">
                          Filialdan olib ketish (Pickup) yoqilgan
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                      <div>
                        <label className="block text-stone-500 mb-1">Baza yetkazish narxi (so‘m)</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={formDeliveryBaseFee}
                          onChange={(e) => setFormDeliveryBaseFee(e.target.value)}
                          placeholder="15000"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Min. buyurtma summasi (so‘m)</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={formMinOrderAmount}
                          onChange={(e) => setFormMinOrderAmount(e.target.value)}
                          placeholder="40000"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Yetkazish radiusi (km)</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={formDeliveryRadiusKm}
                          onChange={(e) => setFormDeliveryRadiusKm(e.target.value)}
                          placeholder="15"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Taxminiy yetkazish vaqti (daqiqa)</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={formEstimatedDeliveryMinutes}
                          onChange={(e) => setFormEstimatedDeliveryMinutes(e.target.value)}
                          placeholder="30"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-500 mb-1">Olib ketishga tayyorlash (daqiqa)</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={formEstimatedPickupMinutes}
                          onChange={(e) => setFormEstimatedPickupMinutes(e.target.value)}
                          placeholder="15"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 font-mono font-bold"
                        />
                      </div>
                    </div>

                    <div className="pt-2">
                      <label className="block text-stone-700 dark:text-stone-300 font-bold mb-2">
                        Biriktirilgan yetkazib berish zonalari:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-2 bg-white dark:bg-stone-800 rounded-xl border border-stone-200 dark:border-stone-700">
                        {deliveryZones.map((z) => {
                          const isChecked = formAssignedZones.includes(z.id);
                          return (
                            <label
                              key={z.id}
                              className={`flex items-center gap-2 p-1.5 rounded-lg border text-[11px] cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-bold'
                                  : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setFormAssignedZones([...formAssignedZones, z.id]);
                                  } else {
                                    setFormAssignedZones(formAssignedZones.filter((id) => id !== z.id));
                                  }
                                }}
                                className="w-3.5 h-3.5 rounded text-red-600"
                              />
                              <span className="truncate">{z.nameUz}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION E: STATUS */}
              {formSection === 'status' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-700/80 space-y-3">
                    <span className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      Filialning amaldagi holati
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <label
                        className={`p-3.5 rounded-2xl border cursor-pointer flex items-center gap-3 transition-all ${
                          formStatus === 'ACTIVE'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-900 dark:text-emerald-100 shadow-xs'
                            : 'border-stone-200 dark:border-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="branchStatus"
                          value="ACTIVE"
                          checked={formStatus === 'ACTIVE'}
                          onChange={() => setFormStatus('ACTIVE')}
                          className="w-4 h-4 text-emerald-600"
                        />
                        <div>
                          <strong className="block text-xs">Faol (ACTIVE)</strong>
                          <span className="text-[10px] text-stone-500">Mijozlar buyurtma bera oladi va xodimlar kirim qila oladi</span>
                        </div>
                      </label>

                      <label
                        className={`p-3.5 rounded-2xl border cursor-pointer flex items-center gap-3 transition-all ${
                          formStatus === 'TEMPORARILY_CLOSED'
                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-amber-900 dark:text-amber-100 shadow-xs'
                            : 'border-stone-200 dark:border-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="branchStatus"
                          value="TEMPORARILY_CLOSED"
                          checked={formStatus === 'TEMPORARILY_CLOSED'}
                          onChange={() => setFormStatus('TEMPORARILY_CLOSED')}
                          className="w-4 h-4 text-amber-600"
                        />
                        <div>
                          <strong className="block text-xs">Vaqtincha yopiq</strong>
                          <span className="text-[10px] text-stone-500">Inventarizatsiya yoki ta’mir sababli vaqtincha to‘xtatilgan</span>
                        </div>
                      </label>

                      <label
                        className={`p-3.5 rounded-2xl border cursor-pointer flex items-center gap-3 transition-all ${
                          formStatus === 'ARCHIVED'
                            ? 'bg-stone-200 dark:bg-stone-800 border-stone-500 text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'border-stone-200 dark:border-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="branchStatus"
                          value="ARCHIVED"
                          checked={formStatus === 'ARCHIVED'}
                          onChange={() => setFormStatus('ARCHIVED')}
                          className="w-4 h-4 text-stone-600"
                        />
                        <div>
                          <strong className="block text-xs">Arxivlangan (ARCHIVED)</strong>
                          <span className="text-[10px] text-stone-500">Tarixiy yozuvlar saqlanadi, yangi operatsiyalar cheklanadi</span>
                        </div>
                      </label>

                      <label
                        className={`p-3.5 rounded-2xl border cursor-pointer flex items-center gap-3 transition-all ${
                          formStatus === 'INACTIVE'
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 text-rose-900 dark:text-rose-100 shadow-xs'
                            : 'border-stone-200 dark:border-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="branchStatus"
                          value="INACTIVE"
                          checked={formStatus === 'INACTIVE'}
                          onChange={() => setFormStatus('INACTIVE')}
                          className="w-4 h-4 text-rose-600"
                        />
                        <div>
                          <strong className="block text-xs">Faol emas (INACTIVE)</strong>
                          <span className="text-[10px] text-stone-500">Do‘kon xizmat ko‘rsatmaydi</span>
                        </div>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Save Error Alert */}
              {saveErrorMessage && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{saveErrorMessage}</span>
                </div>
              )}

              {/* Modal Footer Actions */}
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {formSection !== 'basic' && (
                    <button
                      type="button"
                      disabled={isSavingBranch}
                      onClick={() => {
                        const sections: ('basic' | 'schedule' | 'warehouse' | 'delivery' | 'status')[] = ['basic', 'schedule', 'warehouse', 'delivery', 'status'];
                        const idx = sections.indexOf(formSection);
                        if (idx > 0) setFormSection(sections[idx - 1]);
                      }}
                      className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold hover:bg-stone-200 disabled:opacity-50"
                    >
                      Orqaga
                    </button>
                  )}
                  {formSection !== 'status' && (
                    <button
                      type="button"
                      disabled={isSavingBranch}
                      onClick={() => {
                        const sections: ('basic' | 'schedule' | 'warehouse' | 'delivery' | 'status')[] = ['basic', 'schedule', 'warehouse', 'delivery', 'status'];
                        const idx = sections.indexOf(formSection);
                        if (idx < sections.length - 1) setFormSection(sections[idx + 1]);
                      }}
                      className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold hover:bg-stone-200 disabled:opacity-50"
                    >
                      Keyingisi
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingBranch}
                    onClick={() => setIsBranchModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 font-bold hover:bg-stone-100 disabled:opacity-50"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="button"
                    disabled={isSavingBranch}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void submitBranchForm();
                    }}
                    className={`px-5 py-2.5 rounded-xl text-white font-bold shadow-md transition-all cursor-pointer active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed ${
                      saveButtonStatus === 'saved'
                        ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                        : 'bg-red-600 hover:bg-red-700 shadow-red-600/20'
                    }`}
                  >
                    {saveButtonStatus === 'saving'
                      ? 'Saqlanmoqda…'
                      : saveButtonStatus === 'saved'
                      ? 'Saqlandi'
                      : saveButtonStatus === 'error'
                      ? 'Saqlashda xatolik'
                      : editingBranch
                      ? 'Saqlash'
                      : 'Filialni yaratish'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELIVERY ZONE MODAL */}
      {isZoneModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <h3 className="font-black text-base text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Truck className="w-5 h-5 text-red-600" />
                {editingZone ? 'Yetkazish zonasini tahrirlash' : 'Yangi yetkazish zonasi'}
              </h3>
              <button
                type="button"
                onClick={() => setIsZoneModalOpen(false)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveZone} className="space-y-3">
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1">
                  Zona / Tuman nomi (O‘zbekcha) *
                </label>
                <input
                  type="text"
                  value={zoneNameUz}
                  onChange={(e) => setZoneNameUz(e.target.value)}
                  placeholder="Yunusobod tumani"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-semibold"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1">
                  Nomi (Ruscha)
                </label>
                <input
                  type="text"
                  value={zoneNameRu}
                  onChange={(e) => setZoneNameRu(e.target.value)}
                  placeholder="Юнусабадский район"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-bold mb-1">
                  Biriktirilgan filial
                </label>
                <select
                  value={zoneBranchId}
                  onChange={(e) => setZoneBranchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-semibold"
                >
                  <option value="">Barcha filiallar (Eng yaqini avtomatik tanlanadi)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.city || b.region || 'Asosiy'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-500 mb-1">Yetkazish narxi (so‘m)</label>
                  <input
                    type="number"
                    value={zoneDeliveryFee}
                    onChange={(e) => setZoneDeliveryFee(e.target.value)}
                    placeholder="15000"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-500 mb-1">Taxminiy vaqt (daqiqa)</label>
                  <input
                    type="number"
                    value={zoneEstimatedMinutes}
                    onChange={(e) => setZoneEstimatedMinutes(e.target.value)}
                    placeholder="30"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-700 dark:text-stone-300">
                  <input
                    type="checkbox"
                    checked={zoneExpressAvailable}
                    onChange={(e) => setZoneExpressAvailable(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600"
                  />
                  Tezkor 30 daqiqalik yetkazish mavjud
                </label>
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsZoneModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-600 font-bold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmBranch && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center font-bold">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base text-stone-900 dark:text-stone-100">
                  Filialni o‘chirish
                </h3>
                <p className="text-[11px] text-stone-500">
                  «{deleteConfirmBranch.name}»
                </p>
              </div>
            </div>

            <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
              Ushbu filialni o‘chirmoqchimisiz? Tarixiy buyurtmalar va ombor harakatlarini saqlab qolish uchun <strong>Arxivlash</strong> tavsiya etiladi.
            </p>

            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-xl border border-stone-200 dark:border-stone-700 space-y-1 text-[11px]">
              <div>Kodi: <strong className="font-mono">{deleteConfirmBranch.code}</strong></div>
              <div>Manzil: <strong>{deleteConfirmBranch.address || deleteConfirmBranch.city || '—'}</strong></div>
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  handleArchiveBranch(deleteConfirmBranch);
                  setDeleteConfirmBranch(null);
                }}
                className="w-full py-2.5 rounded-xl bg-stone-800 text-white font-bold hover:bg-stone-700 transition-all"
              >
                Tavsiya: Arxivlash (Tarixiy ma’lumotlar saqlanadi)
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteBranch(true)}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold transition-all"
              >
                To‘liq o‘chirish (Hard Delete)
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmBranch(null)}
                className="w-full py-2 text-stone-500 font-bold hover:text-stone-800 dark:hover:text-stone-200"
              >
                Bekor qilish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
