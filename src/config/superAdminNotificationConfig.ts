import type { AppNotification } from '../types';

export type AdminNotificationCategory =
  | 'orders'
  | 'inventory'
  | 'products'
  | 'finance'
  | 'pos'
  | 'branches'
  | 'customers'
  | 'delivery'
  | 'admins'
  | 'reports'
  | 'system'
  | 'security'
  | 'ai';

export type LegacyNotificationCategoryInput = AdminNotificationCategory | 'daily_report';

export type NotificationPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type LegacyCompatiblePriority = NotificationPriority | 'NORMAL';

export type NotificationRecipientRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'BRANCH_MANAGER'
  | 'CASHIER'
  | 'WAREHOUSE_MANAGER'
  | 'COURIER';

export type NotificationChannelType = 'telegram' | 'inApp' | 'email';
export type NotificationScheduleFrequency = 'realtime' | 'daily_digest' | 'weekly_digest';
export type NotificationDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED' | 'RETRYING';

export type DailyReportMetricKey =
  | 'total_sales'
  | 'online_sales'
  | 'offline_sales'
  | 'orders_count'
  | 'cancelled_orders'
  | 'avg_check'
  | 'net_profit'
  | 'cashback'
  | 'inventory_status'
  | 'admin_activity';

export interface NotificationChannelConfig {
  inApp: boolean;
  telegram: boolean;
  email: boolean; // Kelajakda ulash imkoniyati
}

export interface NotificationEventSetting {
  enabled: boolean;
  channels: NotificationChannelConfig;
  priority: NotificationPriority;
  roles: NotificationRecipientRole[];
  branchIds: string[]; // [] => barcha filiallar
  schedule: NotificationScheduleFrequency;
  templateUz?: string;
  templateRu?: string;
}

export interface CategoryNotificationSetting {
  enabled: boolean;
  channels: NotificationChannelConfig;
  events: Record<string, boolean>; // Backward compatibility
  eventConfigs: Record<string, NotificationEventSetting>;
}

export interface BranchEventOverride {
  enabled?: boolean;
  channels?: Partial<NotificationChannelConfig>;
  priority?: NotificationPriority;
  roles?: NotificationRecipientRole[];
  schedule?: NotificationScheduleFrequency;
  templateUz?: string;
  templateRu?: string;
}

export interface BranchCategoryOverride {
  enabled?: boolean;
  channels?: Partial<NotificationChannelConfig>;
  events?: Record<string, boolean>;
  eventConfigs?: Record<string, BranchEventOverride>;
}

export interface BranchNotificationOverride {
  branchId: string;
  branchName?: string;
  enabled: boolean;
  quietHours?: Partial<QuietHoursConfig>;
  categories: Partial<Record<AdminNotificationCategory, BranchCategoryOverride>>;
  updatedAt: string;
  updatedBy?: string;
}

export interface QuietHoursConfig {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  timezone: string; // Asia/Tashkent
  allowCriticalOverride: boolean;
}

export interface DailyReportSettings {
  enabled: boolean;
  time: string; // HH:mm in Asia/Tashkent, default "22:00"
  timezone: string;
  channels: NotificationChannelConfig;
  metrics: Record<DailyReportMetricKey, boolean>;
}

export interface WeeklyDigestSettings {
  enabled: boolean;
  dayOfWeek: number; // 0 (Yakshanba) - 6 (Shanba), default 1 (Dushanba)
  time: string; // HH:mm
  timezone: string;
  channels: NotificationChannelConfig;
  metrics: Record<DailyReportMetricKey, boolean>;
}

export interface CriticalPolicyConfig {
  lockSystemAndSecurity: boolean;
  requireSuperAdminConfirmToDisable: boolean;
}

export interface SuperAdminNotificationSettings {
  version: number;
  updatedAt: string;
  updatedBy?: string;
  delayedOrderThresholdMinutes: number;
  delayedOrderRepeatIntervalMinutes: number; // 0 = faqat bir marta (holat o'zgarmaguncha)
  delayedOrderStaleCutoffHours: number; // Masalan 24 soatdan eski buyurtmalar Telegram spam bo'lmasdan Admin Engine karantinga tushadi
  quietHours: QuietHoursConfig;
  criticalPolicy: CriticalPolicyConfig;
  categories: Record<AdminNotificationCategory, CategoryNotificationSetting>;
  branchOverrides: Record<string, BranchNotificationOverride>;
  dailyReport: DailyReportSettings;
  weeklyDigest: WeeklyDigestSettings;
}

export interface NotificationIdempotencyRecord {
  idempotencyKey: string;
  eventId: string;
  category: AdminNotificationCategory;
  eventKey: string;
  taskId?: string;
  orderId?: string;
  occurrenceId?: string;
  status: 'SENT' | 'SKIPPED' | 'FAILED';
  deliveryAttempts: number;
  duplicateHits: number;
  lastError?: string;
  firstProcessedAt: string;
  lastSeenAt: string;
}

export interface OrderDelayMonitorState {
  orderId: string;
  orderNumber?: string;
  lastStatus: string;
  canonicalStatus: string;
  statusEpisode: number;
  alertCountInEpisode: number;
  lastAlertAt?: string;
  lastWaitedMinutes?: number;
  staleQuarantined?: boolean;
  staleReason?: string;
  quarantinedAt?: string;
  resolved?: boolean;
  resolvedAt?: string;
  updatedAt: string;
  lastAlertedAt?: string;
  lastOccurrenceKey?: string;
  alertCount?: number;
  isStaleIssue?: boolean;
  staleFlaggedAt?: string;
  waitedMinutesAtLastAlert?: number;
}

export interface SchedulerLockRecord {
  lockName: string;
  ownerId: string;
  acquiredAt: string;
  expiresAt: string;
}

export interface TestDataCleanupAuditRecord {
  id: string;
  executedAt: string;
  executedBy?: string;
  actor?: string;
  mode?: 'PREVIEW' | 'EXECUTE' | 'ROLLBACK';
  backupPath?: string;
  rolledBack?: boolean;
  deletedCounts: Record<string, number>;
  preservedCounts?: Record<string, number>;
  ambiguousCounts?: Record<string, number>;
  deletedOrderIds?: string[];
  deletedCustomerIds?: string[];
  deletedOfflineSaleIds?: string[];
  deletedCourierIds?: string[];
  preservedAmbiguousOrderIds?: string[];
  preservedAmbiguousCustomerIds?: string[];
  preservedRealOrdersCount?: number;
  preservedRealCustomersCount?: number;
  dashboardBefore?: Record<string, any>;
  dashboardAfter?: Record<string, any>;
  referentialIntegrityOk: boolean;
  danglingReferencesCount?: number;
  notes?: string;
}

export interface DailyReportDispatchLog {
  date: string; // YYYY-MM-DD in Asia/Tashkent
  sentAt: string;
  notificationId?: string;
  inAppSent: boolean;
  telegramSent: boolean;
  telegramError?: string;
  metricsSnapshot?: Record<string, number>;
}

export interface NotificationHistoryEntry {
  id: string;
  eventId: string;
  idempotencyKey?: string;
  taskId?: string;
  orderId?: string;
  occurrenceId?: string;
  isDuplicate?: boolean;
  category: AdminNotificationCategory;
  eventKey: string;
  eventLabelUz: string;
  priority: NotificationPriority;
  branchId?: string;
  branchName?: string;
  recipientRole?: NotificationRecipientRole | 'CUSTOMER' | 'ALL';
  recipientId?: string;
  recipientLabel: string;
  channel: NotificationChannelType | 'system';
  status: NotificationDeliveryStatus;
  title: string;
  body: string;
  errorReason?: string;
  skipReason?: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt?: string;
  sentAt?: string;
  createdAt: string;
  updatedAt: string;
  isTest?: boolean;
  metadata?: Record<string, any>;
}

export interface NotificationEventMeta {
  key: string;
  labelUz: string;
  descriptionUz: string;
  defaultEnabled: boolean;
  priority: NotificationPriority;
  targetModule: string;
  defaultRoles: NotificationRecipientRole[];
  defaultChannels?: Partial<NotificationChannelConfig>;
  defaultTemplateUz?: string;
  defaultTemplateRu?: string;
  criticalProtected?: boolean;
}

export interface NotificationCategoryMeta {
  id: AdminNotificationCategory;
  labelUz: string;
  shortLabelUz: string;
  descriptionUz: string;
  targetModule: string;
  superAdminOnly?: boolean;
  criticalPolicyProtected?: boolean;
  events: NotificationEventMeta[];
}

export const NOTIFICATION_ROLES_META: Array<{
  id: NotificationRecipientRole;
  labelUz: string;
  shortLabelUz: string;
}> = [
  { id: 'SUPER_ADMIN', labelUz: 'Super Admin', shortLabelUz: 'Super Admin' },
  { id: 'ADMIN', labelUz: 'Administrator', shortLabelUz: 'Admin' },
  { id: 'BRANCH_MANAGER', labelUz: 'Filial menejeri', shortLabelUz: 'Menejer' },
  { id: 'CASHIER', labelUz: 'Kassir', shortLabelUz: 'Kassir' },
  { id: 'WAREHOUSE_MANAGER', labelUz: 'Ombor mudiri', shortLabelUz: 'Omborchi' },
  { id: 'COURIER', labelUz: 'Kuryer', shortLabelUz: 'Kuryer' },
];

export const DAILY_REPORT_METRICS_META: Array<{
  key: DailyReportMetricKey;
  labelUz: string;
  descriptionUz: string;
}> = [
  { key: 'total_sales', labelUz: 'Umumiy savdo summasi', descriptionUz: 'Kunlik jami online va offline tushum' },
  { key: 'online_sales', labelUz: 'Online savdo', descriptionUz: 'Ilova orqali rasmiylashtirilgan buyurtmalar summasi' },
  { key: 'offline_sales', labelUz: 'Offline kassa savdosi', descriptionUz: 'POS kassa orqali amalga oshirilgan savdolar' },
  { key: 'orders_count', labelUz: 'Buyurtmalar soni', descriptionUz: 'Kun davomida tushgan jami buyurtmalar' },
  { key: 'cancelled_orders', labelUz: 'Bekor qilingan buyurtmalar', descriptionUz: 'Kun davomida bekor qilingan buyurtmalar soni' },
  { key: 'avg_check', labelUz: 'O‘rtacha chek', descriptionUz: 'Har bir muvaffaqiyatli xarid bo‘yicha o‘rtacha summa' },
  { key: 'net_profit', labelUz: 'Sof foyda', descriptionUz: 'Tannarx va kunlik xarajatlar ayirilgan taxminiy sof foyda' },
  { key: 'cashback', labelUz: 'Cashback hisoblangan / ishlatilgan', descriptionUz: 'Kunlik berilgan va yechib olingan cashback summasi' },
  { key: 'inventory_status', labelUz: 'Ombor holati (tugagan va kam qolganlar)', descriptionUz: 'Qoldig‘i tugagan va minimal darajadagi mahsulotlar soni' },
  { key: 'admin_activity', labelUz: 'Adminlar faoliyati qisqa xulosasi', descriptionUz: 'Kun davomida bajarilgan admin amallari soni' },
];

export const ADMIN_NOTIFICATION_CATALOG: NotificationCategoryMeta[] = [
  {
    id: 'orders',
    labelUz: 'Buyurtmalar',
    shortLabelUz: 'Buyurtmalar',
    descriptionUz: 'Yangi online buyurtmalar, holat o‘zgarishlari, kechikish va muammolar',
    targetModule: 'orders',
    events: [
      { key: 'order_new', labelUz: 'Yangi online buyurtma', descriptionUz: 'Mijoz tomonidan yangi online buyurtma yaratilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_accepted', labelUz: 'Buyurtma qabul qilindi', descriptionUz: 'Operator yoki admin buyurtmani qabul qilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_preparing', labelUz: 'Buyurtma tayyorlanmoqda', descriptionUz: 'Buyurtma yig‘ish/tayyorlash bosqichiga o‘tganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_ready', labelUz: 'Buyurtma tayyor bo‘ldi', descriptionUz: 'Buyurtma topshirish yoki olib ketish uchun tayyor bo‘lganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_handed_to_courier', labelUz: 'Kuryerga topshirildi', descriptionUz: 'Buyurtma kuryerga biriktirilganda yoki yo‘lga chiqqanda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'COURIER'] },
      { key: 'order_delivered', labelUz: 'Buyurtma yetkazildi', descriptionUz: 'Buyurtma mijozga muvaffaqiyatli yetkazilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_cancelled', labelUz: 'Buyurtma bekor qilindi', descriptionUz: 'Buyurtma bekor qilinganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_issue', labelUz: 'Buyurtma bajarilishida muammo', descriptionUz: 'Buyurtma jarayonida muammo yoki rad etish qayd etilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'order_delayed', labelUz: 'Buyurtma belgilangan vaqtdan ortiq kutilmoqda', descriptionUz: 'Buyurtma uzoq vaqt qayta ishlanmay qolganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'orders', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
    ],
  },
  {
    id: 'inventory',
    labelUz: 'Ombor',
    shortLabelUz: 'Ombor',
    descriptionUz: 'Ombor kirimi, chiqimi, inventarizatsiya tafovutlari va minimal qoldiq ogohlantirishlari',
    targetModule: 'inventory',
    events: [
      { key: 'warehouse_inbound', labelUz: 'Omborga kirim qilindi', descriptionUz: 'Yangi kirim hujjati rasmiylashtirilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'warehouse_outbound', labelUz: 'Ombordan chiqim qilindi', descriptionUz: 'Spisaniye, ko‘chirish yoki qaytarish chiqimi qilinganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'product_low_stock', labelUz: 'Mahsulot minimal zaxiraga yetdi', descriptionUz: 'Mahsulot qoldig‘i minimal chegaradan pastga tushganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'product_out_of_stock', labelUz: 'Mahsulot tugadi', descriptionUz: 'Mahsulot qoldig‘i 0 ga tushganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'product_stock_changed', labelUz: 'Mahsulot qoldig‘i o‘zgartirildi', descriptionUz: 'Mahsulot qoldig‘i qo‘lda yoki inventarizatsiyada tuzatilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'inventory_discrepancy', labelUz: 'Inventarizatsiyada tafovut aniqlandi', descriptionUz: 'Inventarizatsiya paytida kutilgan va haqiqiy qoldiq farq qilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'batch_expiring_soon', labelUz: 'Yaroqlilik muddati yaqinlashdi', descriptionUz: 'Partiya yaroqlilik muddati chegarasiga yaqinlashganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'inventory', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
    ],
  },
  {
    id: 'products',
    labelUz: 'Mahsulotlar',
    shortLabelUz: 'Mahsulotlar',
    descriptionUz: 'Markaziy katalogga mahsulot qo‘shish, o‘chirish va narx o‘zgarishlari',
    targetModule: 'products',
    events: [
      { key: 'product_created', labelUz: 'Yangi mahsulot qo‘shildi', descriptionUz: 'Katalogga yangi mahsulot kiritilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'products', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'WAREHOUSE_MANAGER'] },
      { key: 'product_updated', labelUz: 'Mahsulot ma’lumoti yangilandi', descriptionUz: 'Mahsulot atributlari yoki shtrix-kodi tahrirlanganda', defaultEnabled: false, priority: 'LOW', targetModule: 'products', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'product_price_changed', labelUz: 'Mahsulot narxi o‘zgartirildi', descriptionUz: 'Mahsulotning sotuv yoki tannarxi o‘zgartirilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'products', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'product_deleted', labelUz: 'Mahsulot o‘chirildi / arxivlandi', descriptionUz: 'Mahsulot katalogdan o‘chirilganda yoki arxivlanganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'products', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
    ],
  },
  {
    id: 'finance',
    labelUz: 'Moliya',
    shortLabelUz: 'Moliya',
    descriptionUz: 'Online to‘lovlar, pul qaytarishlar, cashback, xarajatlar va moliyaviy tafovutlar',
    targetModule: 'finance',
    events: [
      { key: 'online_payment', labelUz: 'Online to‘lov tasdiqlandi', descriptionUz: 'Click/Payme/Uzum orqali to‘lov tasdiqlanganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'payment_failed', labelUz: 'Online to‘lov xatosi', descriptionUz: 'To‘lov shlyuzidan xatolik yoki rad javobi qaytganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'refund_processed', labelUz: 'Pul qaytarish (Refund)', descriptionUz: 'Chek yoki buyurtma bo‘yicha pul qaytarilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'cashback_earned', labelUz: 'Cashback hisoblanishi', descriptionUz: 'Yirik yoki qo‘lda cashback hisoblanganda', defaultEnabled: true, priority: 'LOW', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'cashback_redeemed', labelUz: 'Cashback ishlatilishi', descriptionUz: 'Savdoda cashback balansi yechib ishlatilganda', defaultEnabled: true, priority: 'LOW', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'expense_recorded', labelUz: 'Yangi xarajat kiritildi', descriptionUz: 'Filial yoki do‘kon xarajati qayd etilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'suspicious_finance_op', labelUz: 'Shubhali moliyaviy operatsiya', descriptionUz: 'Katta summali qaytarish, bekor qilish yoki kassa harakati qayd etilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'finance', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
    ],
  },
  {
    id: 'pos',
    labelUz: 'Kassalar va offline savdo',
    shortLabelUz: 'Kassa & POS',
    descriptionUz: 'Filial POS kassalari, smena ochish/yopish, Z-hisobot tafovutlari va spisaniyelar',
    targetModule: 'pos',
    events: [
      { key: 'offline_pos_sale', labelUz: 'Offline kassa savdosi', descriptionUz: 'POS kassada yangi savdo cheki yakunlanganda', defaultEnabled: true, priority: 'LOW', targetModule: 'pos', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'CASHIER'] },
      { key: 'shift_opened_closed', labelUz: 'Kassa smenasi ochilishi va yopilishi', descriptionUz: 'POS smena ochilganda yoki Z-hisobot bilan yopilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'pos', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'cash_discrepancy', labelUz: 'Kassa hisobidagi tafovut', descriptionUz: 'Smena yopilishida naqd pulda kamomad yoki ortiqcha aniqlanganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'pos', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'pos_write_off', labelUz: 'Kassa orqali spisaniye', descriptionUz: 'Yaroqsiz yoki buzilgan mahsulot kassada hisobdan chiqarilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'pos', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'admin_pos_operation', labelUz: 'Muhim kassa operatsiyasi', descriptionUz: 'Administrator yoki menejer tomonidan maxsus kassa amali bajarilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'pos', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
    ],
  },
  {
    id: 'branches',
    labelUz: 'Filiallar',
    shortLabelUz: 'Filiallar',
    descriptionUz: 'Yangi filiallar, omborlararo transferlar va filiallararo moliyaviy muvofiqlashtirish',
    targetModule: 'branches',
    events: [
      { key: 'branch_created', labelUz: 'Yangi filial yaratildi', descriptionUz: 'Tizimga yangi savdo nuqtasi va ombor qo‘shilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'branch_updated', labelUz: 'Filial sozlamalari yangilandi', descriptionUz: 'Filial ish vaqti, statusi yoki radiusi o‘zgartirilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'branch_transfer_created', labelUz: 'Omborlararo transfer yaratildi', descriptionUz: 'Bir filialdan boshqa filialga mahsulot ko‘chirish hujjati ochilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'branch_transfer_dispatched', labelUz: 'Transfer yo‘lga chiqdi (In Transit)', descriptionUz: 'Jo‘natuvchi ombordan mahsulot chiqarib yuborilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'branch_transfer_received', labelUz: 'Transfer qabul qilindi', descriptionUz: 'Qabul qiluvchi filial mahsulotni omborga kirim qilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'branch_transfer_rejected', labelUz: 'Transfer rad etildi / bekor qilindi', descriptionUz: 'Transfer qabul qilinmay rad etilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
      { key: 'branch_reconciliation_flagged', labelUz: 'Filiallararo tafovut / moslashuv ogohlantirishi', descriptionUz: 'Avto-biriktirish yoki qoldiq muvofiqlashtirishda tekshiruv talab qilinganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'branches', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
    ],
  },
  {
    id: 'customers',
    labelUz: 'Mijozlar',
    shortLabelUz: 'Mijozlar',
    descriptionUz: 'Mijozlarga Telegram cheklar, buyurtma holati, sevimli narx tushishi va yangi sharhlar',
    targetModule: 'customers',
    events: [
      { key: 'customer_registered', labelUz: 'Yangi mijoz ro‘yxatdan o‘tdi', descriptionUz: 'Mini App yoki Telegram botda yangi mijoz qo‘shilganda', defaultEnabled: false, priority: 'LOW', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'customer_order_status_tg', labelUz: 'Mijozga buyurtma holati (Telegram)', descriptionUz: 'Buyurtma holati o‘zgarganda mijozga Telegram xabar yuborish', defaultEnabled: true, priority: 'HIGH', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'customer_payment_receipt_tg', labelUz: 'Mijozga online to‘lov cheki (Telegram)', descriptionUz: 'Online to‘lov tasdiqlanganda mijozga Telegram xabar yuborish', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'customer_cashback_receipt', labelUz: 'Mijozga POS kassa va cashback cheki', descriptionUz: 'Kassa savdosidan so‘ng mijoz Telegramiga elektron chek yuborish', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'CASHIER'] },
      { key: 'customer_favorite_price_drop', labelUz: 'Sevimli mahsulot narxi tushganda (Mijoz)', descriptionUz: 'Mijoz sevimli mahsulotida chegirma bo‘lganda ogohlantirish', defaultEnabled: true, priority: 'LOW', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'customer_favorite_back_in_stock', labelUz: 'Tugagan mahsulot qaytganida (Mijoz)', descriptionUz: 'Mijoz kutayotgan mahsulot yana omborga kelganda', defaultEnabled: true, priority: 'LOW', targetModule: 'customers', defaultRoles: ['SUPER_ADMIN', 'ADMIN'] },
      { key: 'customer_review_submitted', labelUz: 'Yangi mijoz sharhi', descriptionUz: 'Mijoz mahsulot yoki yetkazib berishga baho qoldirganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'reviews', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
    ],
  },
  {
    id: 'delivery',
    labelUz: 'Kuryerlar va yetkazib berish',
    shortLabelUz: 'Yetkazish',
    descriptionUz: 'Kuryerga buyurtma biriktirish, yo‘lga chiqish, yetkazish va kechikish xabarlari',
    targetModule: 'delivery',
    events: [
      { key: 'courier_assigned', labelUz: 'Kuryerga buyurtma biriktirildi', descriptionUz: 'Buyurtma tayinlanganda kuryer Telegramiga va filial menejeriga xabar', defaultEnabled: true, priority: 'HIGH', targetModule: 'delivery', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'COURIER'] },
      { key: 'courier_picked_up', labelUz: 'Kuryer buyurtmani oldi', descriptionUz: 'Kuryer buyurtmani filialdan olib yo‘lga chiqqanda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'delivery', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'COURIER'] },
      { key: 'courier_delivered', labelUz: 'Kuryer buyurtmani topshirdi', descriptionUz: 'Kuryer yetkazishni yakunlaganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'delivery', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'COURIER'] },
      { key: 'delivery_delayed', labelUz: 'Yetkazib berish kechikmoqda', descriptionUz: 'Belgilangan ETA muddatidan oshib ketganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'delivery', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'COURIER'] },
    ],
  },
  {
    id: 'admins',
    labelUz: 'Adminlar va xodimlar',
    shortLabelUz: 'Xodimlar',
    descriptionUz: 'Xodimlar kirish-chiqishi, RBAC huquq o‘zgarishi va tizim sozlamalari auditi (faqat Super Admin)',
    targetModule: 'admins',
    superAdminOnly: true,
    events: [
      { key: 'admin_created', labelUz: 'Yangi admin / xodim yaratildi', descriptionUz: 'Tizimga yangi administrator yoki xodim qo‘shilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'admins', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_deleted', labelUz: 'Admin / xodim o‘chirildi', descriptionUz: 'Administrator hisobi o‘chirilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'admins', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_login', labelUz: 'Admin tizimga kirdi', descriptionUz: 'Administrator tizimga muvaffaqiyatli kirganda', defaultEnabled: true, priority: 'LOW', targetModule: 'admins', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_logout', labelUz: 'Admin tizimdan chiqdi', descriptionUz: 'Administrator sessiyani yopib chiqqanda', defaultEnabled: true, priority: 'LOW', targetModule: 'admins', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_permissions_changed', labelUz: 'Admin huquqlari o‘zgartirildi', descriptionUz: 'Admin roli yoki RBAC ruxsatlari yangilanganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'admins', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_product_price_changed', labelUz: 'Admin mahsulot narxini o‘zgartirdi', descriptionUz: 'Administrator tomonidan mahsulot narxi o‘zgartirilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'products', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_product_created_deleted', labelUz: 'Admin mahsulot qo‘shdi yoki o‘chirdi', descriptionUz: 'Administrator katalogda mahsulot qo‘shsa yoki o‘chirsa', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'products', defaultRoles: ['SUPER_ADMIN'] },
      { key: 'admin_settings_changed', labelUz: 'Muhim sozlamalar o‘zgartirildi', descriptionUz: 'Tizim, xavfsizlik, kassa PIN yoki bildirishnoma sozlamalari o‘zgartirilganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'settings', defaultRoles: ['SUPER_ADMIN'] },
    ],
  },
  {
    id: 'reports',
    labelUz: 'Hisobotlar',
    shortLabelUz: 'Hisobotlar',
    descriptionUz: 'Kunlik, haftalik (Digest) va filiallar kesimidagi avtomatik hisobotlar',
    targetModule: 'reports',
    superAdminOnly: true,
    events: [
      { key: 'daily_summary_report', labelUz: 'Kunlik avtomatik hisobot (Daily Digest)', descriptionUz: 'Kun yakunida tanlangan metrikalar asosida avtomatik hisobot yuborish', defaultEnabled: true, priority: 'HIGH', targetModule: 'reports', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'weekly_digest_report', labelUz: 'Haftalik xulosa hisoboti (Weekly Digest)', descriptionUz: 'Hafta yakunida barcha filiallar bo‘yicha jamlangan tahliliy hisobot', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'reports', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'branch_daily_report_generated', labelUz: 'Filial kunlik hisoboti shakllandi', descriptionUz: 'Har bir filial bo‘yicha mustaqil kunlik hisobot yaratilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'reports', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'branch_daily_report_failed', labelUz: 'Filial hisobotida xatolik', descriptionUz: 'Kunlik hisobotni yuborish yoki hisoblashda xatolik chiqqanda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'reports', defaultRoles: ['SUPER_ADMIN'] },
    ],
  },
  {
    id: 'system',
    labelUz: 'Tizim va server',
    shortLabelUz: 'Tizim',
    descriptionUz: 'Server, ma’lumotlar bazasi, Telegram bot va kritik tizim xatoliklari',
    targetModule: 'health',
    criticalPolicyProtected: true,
    events: [
      { key: 'server_down', labelUz: 'Server / xizmat ishlamay qolishi', descriptionUz: 'Backend, Payment yoki Inventory xizmatida uzilish aniqlanganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'system_recovered', labelUz: 'Tizim xizmati qayta tiklandi', descriptionUz: 'Uzilishdan so‘ng xizmat normal holatga qaytganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: false },
      { key: 'database_disconnected', labelUz: 'Database bilan aloqa uzilishi', descriptionUz: 'Ma’lumotlar bazasiga yozish yoki saqlashda xatolik chiqqanda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'telegram_bot_down', labelUz: 'Telegram bot ishlamay qolishi', descriptionUz: 'Telegram Bot API ulanishida nosozlik yuz berganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'critical_api_error', labelUz: 'Muhim API xatoliklari', descriptionUz: 'Serverda 500 darajali kutilmagan API xatoligi yuz berganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'system_error', labelUz: 'Umumiy tizim xatoligi', descriptionUz: 'Orqa fon vazifalari yoki scheduler xatoliklari', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'health', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
    ],
  },
  {
    id: 'security',
    labelUz: 'Xavfsizlik',
    shortLabelUz: 'Xavfsizlik',
    descriptionUz: 'Noma’lum qurilmalar, muvaffaqiyatsiz login, POS PIN bloklanishi va ruxsatsiz kirishlar',
    targetModule: 'security',
    criticalPolicyProtected: true,
    events: [
      { key: 'unknown_device_login', labelUz: 'Noma’lum qurilmadan kirish', descriptionUz: 'Admin hisobiga yangi IP yoki qurilmadan kirilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'security', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'multiple_failed_logins', labelUz: 'Ko‘p marta muvaffaqiyatsiz login', descriptionUz: 'Ketma-ket noto‘g‘ri parol yoki PIN kiritish urinishlarida', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'security', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'unauthorized_access_attempt', labelUz: 'Ruxsatsiz kirish urinishlari', descriptionUz: 'Himoyalangan admin bo‘limiga ruxsatsiz so‘rov yuborilganda (401/403)', defaultEnabled: true, priority: 'HIGH', targetModule: 'security', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
      { key: 'pos_pin_lockout', labelUz: 'Kassa PIN-kod bloklanishi', descriptionUz: 'POS kassada bir necha marta xato PIN kiritilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'security', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'], criticalProtected: true },
      { key: 'critical_policy_override', labelUz: 'Kritik xavfsizlik siyosati o‘zgartirildi', descriptionUz: 'Super Admin ruxsati bilan kritik ogohlantirish siyosati o‘zgartirilganda', defaultEnabled: true, priority: 'CRITICAL', targetModule: 'security', defaultRoles: ['SUPER_ADMIN'], criticalProtected: true },
    ],
  },
  {
    id: 'ai',
    labelUz: 'AI va avtomatik tahlillar',
    shortLabelUz: 'AI Tahlil',
    descriptionUz: 'SAHAR AI kunlik boshqaruv brifingi, vazifa eslatmalari va avtomatik anomaliya tahlillari',
    targetModule: 'sahar_ai',
    events: [
      { key: 'ai_daily_briefing', labelUz: 'AI Kunlik Boshqaruv Brifingi', descriptionUz: 'SAHAR AI tomonidan ertalabki savdo va ombor brifingi yuborilganda', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'sahar_ai', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'ai_task_reminder', labelUz: 'AI Vazifa Eslatmasi', descriptionUz: 'Muddati kelgan yoki kechikkan AI boshqaruv vazifalari bo‘yicha eslatma', defaultEnabled: true, priority: 'HIGH', targetModule: 'sahar_ai', defaultRoles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
      { key: 'ai_anomaly_detected', labelUz: 'AI Anomaliya aniqladi', descriptionUz: 'Savdo keskin tushishi, narx xatosi yoki g‘ayritabiiy sarf aniqlanganda', defaultEnabled: true, priority: 'HIGH', targetModule: 'sahar_ai', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'ai_inventory_forecast', labelUz: 'AI Ombor tugash prognozi', descriptionUz: 'Talab asosida tez orada tugaydigan mahsulotlar tavsiyasi', defaultEnabled: true, priority: 'MEDIUM', targetModule: 'sahar_ai', defaultRoles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'WAREHOUSE_MANAGER'] },
    ],
  },
];

const VALID_CATEGORIES = new Set<string>(ADMIN_NOTIFICATION_CATALOG.map((c) => c.id));

// Canonical map for resolving eventKey -> category even from legacy callers
const EVENT_KEY_TO_CANONICAL_CATEGORY = new Map<string, AdminNotificationCategory>();
for (const cat of ADMIN_NOTIFICATION_CATALOG) {
  for (const ev of cat.events) {
    EVENT_KEY_TO_CANONICAL_CATEGORY.set(ev.key, cat.id);
  }
}

export function normalizeNotificationCategory(category?: string | null): AdminNotificationCategory {
  if (!category) return 'system';
  if (category === 'daily_report') return 'reports';
  if (VALID_CATEGORIES.has(category)) return category as AdminNotificationCategory;
  return 'system';
}

export function resolveCanonicalCategoryAndEvent(
  rawCategory?: string | null,
  eventKey?: string | null
): { category: AdminNotificationCategory; eventKey: string } {
  const cleanKey = String(eventKey || '').trim();
  const normalizedCat = normalizeNotificationCategory(rawCategory);
  if (cleanKey) {
    const exactCat = ADMIN_NOTIFICATION_CATALOG.find((c) => c.id === normalizedCat);
    if (exactCat?.events.some((e) => e.key === cleanKey)) {
      return { category: normalizedCat, eventKey: cleanKey };
    }
    const fallbackCat = EVENT_KEY_TO_CANONICAL_CATEGORY.get(cleanKey);
    if (fallbackCat) {
      return { category: fallbackCat, eventKey: cleanKey };
    }
  }
  return { category: normalizedCat, eventKey: cleanKey || 'system_error' };
}

export function normalizeNotificationPriority(
  p?: string | null
): NotificationPriority {
  const upper = String(p || '').trim().toUpperCase();
  if (upper === 'CRITICAL') return 'CRITICAL';
  if (upper === 'HIGH') return 'HIGH';
  if (upper === 'LOW') return 'LOW';
  return 'MEDIUM'; // maps NORMAL or unknown -> MEDIUM
}

export function toAppNotificationPriority(
  p?: NotificationPriority | LegacyCompatiblePriority
): 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW' {
  if (p === 'CRITICAL' || p === 'HIGH' || p === 'LOW') return p;
  return 'NORMAL';
}

export function mapStaffRoleToNotificationRole(role?: string | null): NotificationRecipientRole {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'super_admin') return 'SUPER_ADMIN';
  if (clean === 'branch_manager' || clean === 'manager') return 'BRANCH_MANAGER';
  if (clean === 'cashier' || clean === 'kassir') return 'CASHIER';
  if (clean === 'warehouse_manager' || clean === 'omborchi' || clean === 'warehouse') return 'WAREHOUSE_MANAGER';
  if (clean === 'courier' || clean === 'kuryer') return 'COURIER';
  return 'ADMIN';
}

export function isCriticalPolicyProtectedEvent(category: AdminNotificationCategory, eventKey?: string): boolean {
  const catMeta = getCategoryMeta(category);
  if (!catMeta) return false;
  if (eventKey) {
    const evMeta = catMeta.events.find((e) => e.key === eventKey);
    if (evMeta && typeof evMeta.criticalProtected === 'boolean') {
      return evMeta.criticalProtected;
    }
  }
  return Boolean(catMeta.criticalPolicyProtected);
}

export function getDefaultSuperAdminNotificationSettings(): SuperAdminNotificationSettings {
  const categories = {} as Record<AdminNotificationCategory, CategoryNotificationSetting>;
  for (const cat of ADMIN_NOTIFICATION_CATALOG) {
    const events: Record<string, boolean> = {};
    const eventConfigs: Record<string, NotificationEventSetting> = {};
    for (const ev of cat.events) {
      events[ev.key] = ev.defaultEnabled;
      eventConfigs[ev.key] = {
        enabled: ev.defaultEnabled,
        channels: {
          inApp: ev.defaultChannels?.inApp ?? true,
          telegram: ev.defaultChannels?.telegram ?? true,
          email: ev.defaultChannels?.email ?? false,
        },
        priority: ev.priority,
        roles: [...ev.defaultRoles],
        branchIds: [],
        schedule: 'realtime',
        ...(ev.defaultTemplateUz ? { templateUz: ev.defaultTemplateUz } : {}),
        ...(ev.defaultTemplateRu ? { templateRu: ev.defaultTemplateRu } : {}),
      };
    }
    categories[cat.id] = {
      enabled: true,
      channels: { inApp: true, telegram: true, email: false },
      events,
      eventConfigs,
    };
  }

  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    delayedOrderThresholdMinutes: 30,
    delayedOrderRepeatIntervalMinutes: 0,
    delayedOrderStaleCutoffHours: 24,
    quietHours: {
      enabled: false,
      startTime: '23:00',
      endTime: '07:00',
      timezone: 'Asia/Tashkent',
      allowCriticalOverride: true,
    },
    criticalPolicy: {
      lockSystemAndSecurity: true,
      requireSuperAdminConfirmToDisable: true,
    },
    categories,
    branchOverrides: {},
    dailyReport: {
      enabled: true,
      time: '22:00',
      timezone: 'Asia/Tashkent',
      channels: { inApp: true, telegram: true, email: false },
      metrics: {
        total_sales: true,
        online_sales: true,
        offline_sales: true,
        orders_count: true,
        cancelled_orders: true,
        avg_check: true,
        net_profit: true,
        cashback: true,
        inventory_status: true,
        admin_activity: true,
      },
    },
    weeklyDigest: {
      enabled: true,
      dayOfWeek: 1, // Dushanba
      time: '09:00',
      timezone: 'Asia/Tashkent',
      channels: { inApp: true, telegram: true, email: false },
      metrics: {
        total_sales: true,
        online_sales: true,
        offline_sales: true,
        orders_count: true,
        cancelled_orders: true,
        avg_check: true,
        net_profit: true,
        cashback: true,
        inventory_status: true,
        admin_activity: true,
      },
    },
  };
}

function validateHHmm(value: any, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!/^\d{2}:\d{2}$/.test(trimmed)) return fallback;
  const [hh, mm] = trimmed.split(':').map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 ? trimmed : fallback;
}

export function mergeSuperAdminNotificationSettings(
  raw?: Partial<SuperAdminNotificationSettings> & { categories?: Record<string, any> } | null
): SuperAdminNotificationSettings {
  const defaults = getDefaultSuperAdminNotificationSettings();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  // Migrate legacy v1 `daily_report` category into `reports` and relocated events into `products`/`pos`
  const rawCats: Record<string, any> = { ...(raw.categories || {}) };
  if (rawCats.daily_report && !rawCats.reports) {
    rawCats.reports = rawCats.daily_report;
  }

  const mergedCategories = {} as Record<AdminNotificationCategory, CategoryNotificationSetting>;

  for (const cat of ADMIN_NOTIFICATION_CATALOG) {
    const defCat = defaults.categories[cat.id];
    const inCat = rawCats[cat.id] || {};
    const catInApp = typeof inCat?.channels?.inApp === 'boolean' ? inCat.channels.inApp : defCat.channels.inApp;
    const catTelegram = typeof inCat?.channels?.telegram === 'boolean' ? inCat.channels.telegram : defCat.channels.telegram;
    const catEmail = typeof inCat?.channels?.email === 'boolean' ? inCat.channels.email : defCat.channels.email;

    const mergedEvents: Record<string, boolean> = { ...defCat.events };
    const mergedEventConfigs: Record<string, NotificationEventSetting> = {};

    for (const ev of cat.events) {
      const defEvCfg = defCat.eventConfigs[ev.key];
      // Check legacy relocation from `inventory` or `finance` if migrating from v1
      const legacyMovedBool =
        cat.id === 'products'
          ? rawCats.inventory?.events?.[ev.key]
          : cat.id === 'pos'
          ? rawCats.finance?.events?.[ev.key]
          : undefined;
      const inBool =
        typeof inCat?.events?.[ev.key] === 'boolean'
          ? inCat.events[ev.key]
          : typeof inCat?.eventConfigs?.[ev.key]?.enabled === 'boolean'
          ? inCat.eventConfigs[ev.key].enabled
          : typeof legacyMovedBool === 'boolean'
          ? legacyMovedBool
          : defEvCfg.enabled;

      const rawEvCfg = inCat?.eventConfigs?.[ev.key] || {};
      const validRoles = Array.isArray(rawEvCfg.roles)
        ? rawEvCfg.roles.filter((r: string) =>
            ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'CASHIER', 'WAREHOUSE_MANAGER', 'COURIER'].includes(r)
          )
        : defEvCfg.roles;

      mergedEvents[ev.key] = Boolean(inBool);
      mergedEventConfigs[ev.key] = {
        enabled: Boolean(inBool),
        channels: {
          inApp: typeof rawEvCfg?.channels?.inApp === 'boolean' ? rawEvCfg.channels.inApp : catInApp,
          telegram: typeof rawEvCfg?.channels?.telegram === 'boolean' ? rawEvCfg.channels.telegram : catTelegram,
          email: typeof rawEvCfg?.channels?.email === 'boolean' ? rawEvCfg.channels.email : catEmail,
        },
        priority: rawEvCfg.priority ? normalizeNotificationPriority(rawEvCfg.priority) : defEvCfg.priority,
        roles: validRoles.length > 0 ? validRoles : defEvCfg.roles,
        branchIds: Array.isArray(rawEvCfg.branchIds)
          ? rawEvCfg.branchIds.filter((b: any) => typeof b === 'string' && b.trim())
          : [],
        schedule:
          rawEvCfg.schedule === 'daily_digest' || rawEvCfg.schedule === 'weekly_digest'
            ? rawEvCfg.schedule
            : 'realtime',
        ...(typeof rawEvCfg.templateUz === 'string' && rawEvCfg.templateUz.trim()
          ? { templateUz: rawEvCfg.templateUz }
          : defEvCfg.templateUz
          ? { templateUz: defEvCfg.templateUz }
          : {}),
        ...(typeof rawEvCfg.templateRu === 'string' && rawEvCfg.templateRu.trim()
          ? { templateRu: rawEvCfg.templateRu }
          : defEvCfg.templateRu
          ? { templateRu: defEvCfg.templateRu }
          : {}),
      };
    }

    mergedCategories[cat.id] = {
      enabled: typeof inCat?.enabled === 'boolean' ? inCat.enabled : defCat.enabled,
      channels: {
        inApp: catInApp,
        telegram: catTelegram,
        email: catEmail,
      },
      events: mergedEvents,
      eventConfigs: mergedEventConfigs,
    };
  }

  // Daily report block & reports category sync
  const rawDr = raw.dailyReport;
  const drEnabled = typeof rawDr?.enabled === 'boolean' ? rawDr.enabled : mergedCategories.reports.enabled;
  const drInApp = typeof rawDr?.channels?.inApp === 'boolean' ? rawDr.channels.inApp : mergedCategories.reports.channels.inApp;
  const drTelegram =
    typeof rawDr?.channels?.telegram === 'boolean' ? rawDr.channels.telegram : mergedCategories.reports.channels.telegram;
  const drEmail =
    typeof rawDr?.channels?.email === 'boolean' ? rawDr.channels.email : mergedCategories.reports.channels.email;

  const mergedDailyMetrics = { ...defaults.dailyReport.metrics };
  if (rawDr?.metrics && typeof rawDr.metrics === 'object') {
    for (const m of DAILY_REPORT_METRICS_META) {
      if (typeof rawDr.metrics[m.key] === 'boolean') {
        mergedDailyMetrics[m.key] = rawDr.metrics[m.key];
      }
    }
  }

  // Weekly digest block
  const rawWd = raw.weeklyDigest;
  const mergedWeeklyMetrics = { ...defaults.weeklyDigest.metrics };
  if (rawWd?.metrics && typeof rawWd.metrics === 'object') {
    for (const m of DAILY_REPORT_METRICS_META) {
      if (typeof rawWd.metrics[m.key] === 'boolean') {
        mergedWeeklyMetrics[m.key] = rawWd.metrics[m.key];
      }
    }
  }

  // Branch overrides merge
  const mergedBranchOverrides: Record<string, BranchNotificationOverride> = {};
  if (raw.branchOverrides && typeof raw.branchOverrides === 'object') {
    for (const [bId, br] of Object.entries(raw.branchOverrides)) {
      if (!bId || !br || typeof br !== 'object') continue;
      const catsOverride: Partial<Record<AdminNotificationCategory, BranchCategoryOverride>> = {};
      if (br.categories && typeof br.categories === 'object') {
        for (const [catKey, catOv] of Object.entries(br.categories)) {
          const normCat = normalizeNotificationCategory(catKey);
          if (!catOv || typeof catOv !== 'object') continue;
          catsOverride[normCat] = {
            ...(typeof catOv.enabled === 'boolean' ? { enabled: catOv.enabled } : {}),
            ...(catOv.channels ? { channels: { ...catOv.channels } } : {}),
            ...(catOv.events ? { events: { ...catOv.events } } : {}),
            ...(catOv.eventConfigs ? { eventConfigs: { ...catOv.eventConfigs } } : {}),
          };
        }
      }
      mergedBranchOverrides[bId] = {
        branchId: bId,
        branchName: typeof br.branchName === 'string' ? br.branchName : undefined,
        enabled: typeof br.enabled === 'boolean' ? br.enabled : true,
        ...(br.quietHours ? { quietHours: { ...br.quietHours } } : {}),
        categories: catsOverride,
        updatedAt: typeof br.updatedAt === 'string' ? br.updatedAt : new Date().toISOString(),
        ...(typeof br.updatedBy === 'string' ? { updatedBy: br.updatedBy } : {}),
      };
    }
  }

  const rawQh = raw.quietHours;
  const rawCp = raw.criticalPolicy;

  return {
    version: Math.max(2, Number(raw.version) || 2),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : defaults.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
    delayedOrderThresholdMinutes:
      typeof raw.delayedOrderThresholdMinutes === 'number' &&
      raw.delayedOrderThresholdMinutes >= 5 &&
      raw.delayedOrderThresholdMinutes <= 1440
        ? Math.round(raw.delayedOrderThresholdMinutes)
        : defaults.delayedOrderThresholdMinutes,
    delayedOrderRepeatIntervalMinutes:
      typeof raw.delayedOrderRepeatIntervalMinutes === 'number' &&
      raw.delayedOrderRepeatIntervalMinutes >= 0 &&
      raw.delayedOrderRepeatIntervalMinutes <= 10080
        ? Math.round(raw.delayedOrderRepeatIntervalMinutes)
        : defaults.delayedOrderRepeatIntervalMinutes,
    delayedOrderStaleCutoffHours:
      typeof raw.delayedOrderStaleCutoffHours === 'number' &&
      raw.delayedOrderStaleCutoffHours >= 1 &&
      raw.delayedOrderStaleCutoffHours <= 720
        ? Math.round(raw.delayedOrderStaleCutoffHours)
        : defaults.delayedOrderStaleCutoffHours,
    quietHours: {
      enabled: typeof rawQh?.enabled === 'boolean' ? rawQh.enabled : defaults.quietHours.enabled,
      startTime: validateHHmm(rawQh?.startTime, defaults.quietHours.startTime),
      endTime: validateHHmm(rawQh?.endTime, defaults.quietHours.endTime),
      timezone: typeof rawQh?.timezone === 'string' && rawQh.timezone.trim() ? rawQh.timezone.trim() : 'Asia/Tashkent',
      allowCriticalOverride:
        typeof rawQh?.allowCriticalOverride === 'boolean'
          ? rawQh.allowCriticalOverride
          : defaults.quietHours.allowCriticalOverride,
    },
    criticalPolicy: {
      lockSystemAndSecurity:
        typeof rawCp?.lockSystemAndSecurity === 'boolean'
          ? rawCp.lockSystemAndSecurity
          : defaults.criticalPolicy.lockSystemAndSecurity,
      requireSuperAdminConfirmToDisable:
        typeof rawCp?.requireSuperAdminConfirmToDisable === 'boolean'
          ? rawCp.requireSuperAdminConfirmToDisable
          : defaults.criticalPolicy.requireSuperAdminConfirmToDisable,
    },
    categories: mergedCategories,
    branchOverrides: mergedBranchOverrides,
    dailyReport: {
      enabled: drEnabled,
      time: validateHHmm(rawDr?.time, defaults.dailyReport.time),
      timezone: typeof rawDr?.timezone === 'string' && rawDr.timezone.trim() ? rawDr.timezone.trim() : 'Asia/Tashkent',
      channels: { inApp: drInApp, telegram: drTelegram, email: drEmail },
      metrics: mergedDailyMetrics,
    },
    weeklyDigest: {
      enabled: typeof rawWd?.enabled === 'boolean' ? rawWd.enabled : defaults.weeklyDigest.enabled,
      dayOfWeek:
        typeof rawWd?.dayOfWeek === 'number' && rawWd.dayOfWeek >= 0 && rawWd.dayOfWeek <= 6
          ? Math.floor(rawWd.dayOfWeek)
          : defaults.weeklyDigest.dayOfWeek,
      time: validateHHmm(rawWd?.time, defaults.weeklyDigest.time),
      timezone: typeof rawWd?.timezone === 'string' && rawWd.timezone.trim() ? rawWd.timezone.trim() : 'Asia/Tashkent',
      channels: {
        inApp: typeof rawWd?.channels?.inApp === 'boolean' ? rawWd.channels.inApp : defaults.weeklyDigest.channels.inApp,
        telegram:
          typeof rawWd?.channels?.telegram === 'boolean' ? rawWd.channels.telegram : defaults.weeklyDigest.channels.telegram,
        email: typeof rawWd?.channels?.email === 'boolean' ? rawWd.channels.email : defaults.weeklyDigest.channels.email,
      },
      metrics: mergedWeeklyMetrics,
    },
  };
}

/**
 * Checks whether a settings update attempts to disable a CRITICAL-protected security/system alert or category.
 */
export function findProtectedCriticalDisableAttempts(
  current: SuperAdminNotificationSettings,
  incoming: Partial<SuperAdminNotificationSettings> & { categories?: Record<string, any> }
): Array<{ category: AdminNotificationCategory; eventKey?: string; labelUz: string }> {
  const attempts: Array<{ category: AdminNotificationCategory; eventKey?: string; labelUz: string }> = [];
  if (!current.criticalPolicy?.lockSystemAndSecurity) return attempts;

  const incomingCats = incoming.categories || {};
  for (const catId of ['system', 'security'] as AdminNotificationCategory[]) {
    const catMeta = getCategoryMeta(catId);
    const inCat = incomingCats[catId];
    const curCat = current.categories[catId];
    if (!inCat) continue;

    if (inCat.enabled === false && curCat?.enabled !== false) {
      attempts.push({ category: catId, labelUz: catMeta?.labelUz || catId });
    }
    if (
      inCat.channels?.telegram === false &&
      inCat.channels?.inApp === false &&
      (curCat?.channels?.telegram !== false || curCat?.channels?.inApp !== false)
    ) {
      attempts.push({ category: catId, labelUz: `${catMeta?.labelUz || catId} (Barcha kanallar)` });
    }
    for (const ev of catMeta?.events || []) {
      if (!ev.criticalProtected) continue;
      const curEnabled = curCat?.eventConfigs?.[ev.key]?.enabled ?? curCat?.events?.[ev.key];
      const nextBool = inCat.eventConfigs?.[ev.key]?.enabled ?? inCat.events?.[ev.key];
      if (nextBool === false && curEnabled !== false) {
        attempts.push({ category: catId, eventKey: ev.key, labelUz: ev.labelUz });
      } else {
        const curCh = curCat?.eventConfigs?.[ev.key]?.channels;
        const nextCh = inCat.eventConfigs?.[ev.key]?.channels;
        if (
          nextCh &&
          nextCh.telegram === false &&
          nextCh.inApp === false &&
          (curCh?.telegram !== false || curCh?.inApp !== false)
        ) {
          attempts.push({ category: catId, eventKey: ev.key, labelUz: `${ev.labelUz} (Barcha kanallar)` });
        }
      }
    }
  }
  return attempts;
}

/**
 * Determines whether a stored AppNotification belongs in the Admin Engine Notification Center.
 */
export function isAdminOperationalNotification(notif: AppNotification): boolean {
  if (!notif) return false;
  const meta = (notif.data || {}) as Record<string, any>;

  if (meta.audience === 'ADMIN' || meta.scope === 'SUPER_ADMIN') {
    return true;
  }
  if (typeof meta.category === 'string' && (VALID_CATEGORIES.has(meta.category) || meta.category === 'daily_report')) {
    return true;
  }
  if (notif.type === 'ADMIN_LOW_STOCK' || notif.type === 'ADMIN_OUT_OF_STOCK') {
    return true;
  }
  if (meta.isAdminBroadcast === true) {
    return true;
  }

  return false;
}

/**
 * RBAC visibility filter for Admin Engine notifications.
 */
export function canAdminViewNotification(
  notif: AppNotification,
  isSuperAdmin: boolean,
  viewerBranchId?: string
): boolean {
  if (!isAdminOperationalNotification(notif)) {
    return false;
  }
  if (isSuperAdmin) {
    return true;
  }
  const meta = (notif.data || {}) as Record<string, any>;
  if (meta.category === 'admins' || meta.superAdminOnly === true) {
    return false;
  }
  if (viewerBranchId && meta.branchId && meta.branchId !== viewerBranchId) {
    return false;
  }
  return true;
}

export function getCategoryMeta(category?: string): NotificationCategoryMeta | undefined {
  if (!category) return undefined;
  const normalized = category === 'daily_report' ? 'reports' : category;
  return ADMIN_NOTIFICATION_CATALOG.find((c) => c.id === normalized);
}

export function isTimeInQuietHours(
  timeHHmm: string,
  startHHmm: string,
  endHHmm: string
): boolean {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const nowMin = toMin(timeHHmm);
  const startMin = toMin(startHHmm);
  const endMin = toMin(endHHmm);
  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  // Overnight quiet hours e.g. 23:00 -> 07:00
  return nowMin >= startMin || nowMin < endMin;
}
