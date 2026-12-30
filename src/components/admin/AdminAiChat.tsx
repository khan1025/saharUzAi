import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  Bot,
  Send,
  RefreshCw,
  Trash2,
  Plus,
  MessageSquare,
  Copy,
  Check,
  TrendingUp,
  DollarSign,
  Package,
  AlertTriangle,
  Clock,
  ChevronLeft,
  ArrowRight,
  ThumbsUp,
  ThumbsDown,
  ShieldCheck,
  FileSpreadsheet,
  FileText,
  Download,
  SlidersHorizontal,
  BookOpen,
  CheckCircle2,
  XCircle,
  Pencil,
  Activity,
  RotateCcw,
  Paperclip,
  Camera,
  Upload,
  X,
  Mic,
  Square,
  Volume2,
  ExternalLink,
  Tag,
  GitCompare,
  Sunrise,
  CheckSquare,
  Brain,
  Globe,
  HelpCircle,
  UserCheck,
  History,
  Zap,
  Printer,
  Palette,
  ScanBarcode,
  Search,
  Bookmark,
} from 'lucide-react';
import {
  saharAiClient,
  SaharChatMessage,
  SaharConversationSummary,
  AiActionRequest,
  AiReportRecord,
  AiReportType,
  AiKnowledgeDocument,
  AiAuditLogEntry,
  AiModelConfig,
  AiPermission,
  SystemHealthResponse,
  ChatAttachmentPayload,
  SmartInvoiceRecord,
} from '../../services/saharAiClient';
import { SmartInvoiceCard } from './SmartInvoiceCard';
import { AiCommandCenterPanel } from './AiCommandCenterPanel';
import { AiTasksAndOpsPanel } from './AiTasksAndOpsPanel';
import { AiInsightsAndReconcilePanel } from './AiInsightsAndReconcilePanel';
import { AiKnowledgeCenterPanel } from './AiKnowledgeCenterPanel';
import { PriceLabelPrintModal } from './PriceLabelPrintModal';
import { BannerCanvasDesignerModal } from './BannerCanvasDesignerModal';
import { PosProductBarcodeScannerModal } from './PosProductBarcodeScannerModal';
import { useApp } from '../../context/AppContext';
import { authService } from '../../services/authService';
import { db } from '../../services/database';
import type { Product } from '../../types';

interface AdminAiChatProps {
  initialPrompt?: string;
  onBackToDashboard?: () => void;
  onNavigateModule?: (targetTab: string, isSuperEngineTab?: boolean) => void;
}

type WorkspaceTab = 'chat' | 'command' | 'tasks' | 'approvals' | 'insights' | 'knowledge' | 'history';

const DEFAULT_WELCOME_MESSAGE: SaharChatMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  content: `Salom! Men **SAHAR AI** — sizning universal shaxsiy, tadqiqot, huquqiy va biznes yordamchingizman.

Siz SAHAR.UZ savdo, sof foyda, ombor va POS tahlillaridan tashqari **jahon va O‘zbekiston tarixi, qonunchilik (LexUZ), real vaqtda ob-havo va valyuta kurslari, so‘nggi yangiliklar, ilm-fan, dasturlash, texnologiya hamda shaxsiy g‘oyalar** bo‘yicha bemalol savol berishingiz yoki suhbatlashishingiz mumkin.`,
  timestamp: Date.now(),
};

interface QuickPromptItem {
  id: string;
  label: string;
  prompt: string;
  requiresPerm?: AiPermission;
  cashierAllowed?: boolean;
}

const ALL_QUICK_PROMPTS: QuickPromptItem[] = [
  {
    id: 'today-sales',
    label: 'Bugungi savdo',
    prompt: 'Bugungi savdo qanday bo‘ldi? Jami tushum, cheklar soni va o‘rtacha chekni ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'my-shift',
    label: 'Mening smenam',
    prompt: 'Mening bugungi kassa smenam holati, savdo va naqd/karta tushumi qanday?',
    cashierAllowed: true,
    requiresPerm: 'ai.pos.read',
  },
  {
    id: 'today-profit',
    label: 'Sof foyda',
    prompt: 'Bugungi va oxirgi 30 kunlik sof foyda, tannarx va marjani ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.finance.read',
  },
  {
    id: 'low-stock',
    label: 'Kam qolgan tovarlar',
    prompt: 'Omborda qaysi mahsulotlar tugab qolish arafasida? Shoshilinch zaxira ro‘yxatini chiqar.',
    cashierAllowed: true,
    requiresPerm: 'ai.inventory.read',
  },
  {
    id: 'top-selling',
    label: 'Top mahsulotlar',
    prompt: 'Oxirgi 30 kunda eng ko‘p sotilgan top 10 mahsulotni tushumi bilan ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'weekly-analysis',
    label: '7 kunlik dinamika',
    prompt: 'Oxirgi 7 kunlik savdo natijalari va o‘sish dinamikasini tahlil qil.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'suppliers',
    label: 'Yetkazib beruvchilar',
    prompt: 'Yetkazib beruvchilar bo‘yicha xaridlar va qarz holatini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.suppliers.read',
  },
  {
    id: 'system-audit',
    label: 'Tizim auditi',
    prompt: 'Tizim auditi o‘tkaz: Analytics va POS muvofiqligi hamda ombor anomaliyalarini tekshir.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'reconcile-check',
    label: '10-modul muvofiqlik',
    prompt: 'Barcha modullar o‘rtasida reconciliation tekshiruvini o‘tkaz va tafovutlarni ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'daily-brief',
    label: 'Kunlik brifing',
    prompt: 'Kecha va bugungi kunlik biznes brifingini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'currency-live',
    label: 'Dollar kursi',
    prompt: 'Dollar kursi qancha?',
    cashierAllowed: true,
  },
  {
    id: 'weather-live',
    label: 'Chirchiq ob-havosi',
    prompt: 'Bugun Chirchiqda ob-havo qanday?',
    cashierAllowed: true,
  },
  {
    id: 'legal-labor',
    label: 'Mehnat kodeksi',
    prompt: 'O‘zbekiston Mehnat kodeksining tegishli moddalarini top va tushuntir.',
    cashierAllowed: true,
  },
  {
    id: 'low-margin-scan',
    label: 'Kam marjali tovarlar',
    prompt: 'Zararda sotilayotgan, kam marjali yoki tannarxi oshgan mahsulotlarni tekshirib, narx oshirish taklifini ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.products.update',
  },
  {
    id: 'banners-list',
    label: 'Bannerlar',
    prompt: 'Mavjud reklama bannerlari ro‘yxatini va holatini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.marketing.use',
  },
  {
    id: 'customer-reviews',
    label: 'Mijoz sharhlari',
    prompt: 'Oxirgi javobsiz va past baholi mijoz sharhlarini ko‘rsat, ularga javob tayyorla.',
    cashierAllowed: false,
    requiresPerm: 'ai.marketing.use',
  },
  {
    id: 'telegram-brief',
    label: 'Telegram hisobot',
    prompt: 'Bugungi savdo, ombor va zararda/kam marjadagi tovarlar hisobotini hozir Telegramimga yubor.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'winback-customers',
    label: 'Yo‘qolgan mijozlar',
    prompt: 'Oxirgi 30 kunda xarid qilmagan mijozlarni top va ularni qaytarish uchun xabarnoma qoralamasini tayyorla.',
    cashierAllowed: false,
    requiresPerm: 'ai.customers.read',
  },
  {
    id: 'missing-descriptions',
    label: 'Tavsifi yo‘q tovarlar',
    prompt: 'Tavsifi yo‘q yoki qisqa mahsulotlarni top va o‘zbekcha hamda ruscha SEO tavsif yozib ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.products.update',
  },
  {
    id: 'expiring-products',
    label: 'Muddati yaqin',
    prompt: 'Keyingi 30 kunda muddati tugaydigan yoki o‘tgan mahsulotlarni top va chegirma (markdown) taklifini ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.inventory.read',
  },
  {
    id: 'supplier-po-drafts',
    label: 'PO buyurtma xati',
    prompt: 'Kam qolgan tovarlarni ta’minotchi bo‘yicha guruhlab, buyurtma xatlarini tayyorlab ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.suppliers.read',
  },
  {
    id: 'catalog-images-dups',
    label: 'Rasmsiz / dublikat',
    prompt: 'Rasmsiz va dublikat mahsulotlarni audit qilib ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.products.update',
  },
  {
    id: 'loyalty-settings',
    label: 'Cashback & referal',
    prompt: 'Joriy cashback, referal bonus sozlamalari va faol promo-vaucherlar holatini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.marketing.use',
  },
  {
    id: 'cashier-backup-audit',
    label: 'Kassa & backup',
    prompt: 'Oxirgi 7 kunlik kassir smenalari tafovutlari, bekor qilingan buyurtmalar va zaxira nusxa (backup) holatini tekshir.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'branches-compare',
    label: 'Filiallar',
    prompt: 'Barcha filiallarning bugungi savdosi, buyurtmalar soni va o‘rtacha chekini solishtirib ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'abc-dead-stock',
    label: 'ABC & band soatlar',
    prompt: 'Oxirgi 30 kun bo‘yicha ABC tahlil, eng band soatlar va o‘lik zaxira (muzlagan mablag‘) hisobotini chiqar.',
    cashierAllowed: false,
    requiresPerm: 'ai.finance.read',
  },
  {
    id: 'printers-incidents',
    label: 'Printer & xatolik',
    prompt: 'Sozlangan printerlar holati va faol tizim xatoliklarini (incidents) tekshir.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'apple-shortcuts',
    label: 'iPhone Shortcuts',
    prompt: 'iPhone Apple Shortcuts orqali tezkor ovozli buyruq ulash yo‘riqnomasi va shablonlarini ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'macro-morning',
    label: 'Ertalabki tekshiruv',
    prompt: 'Ertalabki tekshiruv: bugungi savdo, kam qolgan tovarlar, muddati yaqin partiyalar va printer/xatoliklar holatini bitta javobda chiqar.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'macro-weekly',
    label: 'Haftalik nazorat',
    prompt: 'Haftalik nazorat: 7 kunlik savdo, kam marjali tovarlar, o‘lik zaxira, yo‘qolgan mijozlar va ta’minotchi qarzlarini jamlab ber.',
    cashierAllowed: false,
    requiresPerm: 'ai.sales.read',
  },
  {
    id: 'store-settings',
    label: 'Do‘kon sozlamalari',
    prompt: 'Do‘konning joriy ish vaqti, telefon raqami, manzili va profilaktika rejimi holatini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'waybill-ocr',
    label: 'Nakladnoy OCR',
    prompt: 'Waybill OCR holatini va oxirgi tahlil qilingan nakladnoylarni ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.invoices.manage',
  },
  {
    id: 'terminals-deliveries',
    label: 'Terminallar & yetkazish',
    prompt: 'To‘lov terminallari holati, kechikayotgan buyurtmalar va onlayn kuryerlarni ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.orders.read',
  },
  {
    id: 'staff-directory',
    label: 'Xodimlar & kuryerlar',
    prompt: 'Kuryerlar va POS xodimlar ro‘yxatini hamda holatlarini ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'cleanup-cloud',
    label: 'Test tozalash & bulut',
    prompt: 'Bazadagi test ma’lumotlari soni va bulut sinxronizatsiyasi holatini tekshir.',
    cashierAllowed: false,
    requiresPerm: 'ai.system.audit',
  },
  {
    id: 'business-rules',
    label: 'Biznes qoidalar',
    prompt: 'AI xotirasidagi doimiy biznes qoidalari va eslatmalarni ko‘rsat.',
    cashierAllowed: false,
    requiresPerm: 'ai.knowledge.read',
  },
];

const REPORT_TYPES: Array<{ type: AiReportType; label: string; desc: string }> = [
  { type: 'KUNLIK', label: 'Kunlik savdo', desc: 'Bugungi online va POS cheklar kesimi' },
  { type: 'HAFTALIK', label: 'Haftalik dinamika', desc: '7 kunlik tushum va buyurtmalar' },
  { type: 'OYLIK', label: 'Oylik tahlil', desc: '30 kunlik savdo va kanallar ulushi' },
  { type: 'SOF_FOYDA', label: 'Sof foyda & Marja', desc: 'Tushum, tannarx, xarajat va sof foyda' },
  { type: 'OMBOR', label: 'Ombor qoldig‘i', desc: 'Tugagan va kam qolgan tovarlar' },
  { type: 'MAHSULOTLAR', label: 'Top mahsulotlar', desc: 'Eng ko‘p sotilgan tovarlar reytingi' },
  { type: 'KASSIRLAR', label: 'Kassirlar & POS', desc: 'Smenalar va kassa tafovutlari' },
  { type: 'YETKAZIB_BERUVCHILAR', label: 'Yetkazib beruvchilar', desc: 'Xarid buyurtmalari va qoldiq qarz' },
  { type: 'MIJOZLAR', label: 'Mijozlar bazasi', desc: 'VIP, takroriy xarid va RFM' },
  { type: 'CASHBACK', label: 'Cashback & Bonus', desc: 'Hisoblangan va sarflangan ballar' },
  { type: 'SYSTEM_AUDIT', label: 'Tizim auditi', desc: 'SSoT muvofiqlik va anomaliyalar' },
];

const FIELD_LABELS: Record<string, string> = {
  newPrice: 'Yangi narx (so‘m)',
  price: 'Sotuv narxi (so‘m)',
  cost_price: 'Tannarx (so‘m)',
  costPrice: 'Kelish narxi (so‘m)',
  salePrice: 'Sotuv narxi (so‘m)',
  quantity: 'Miqdor',
  stock_quantity: 'Qoldiq miqdori',
  discountValue: 'Chegirma qiymati',
  minOrderAmount: 'Min. buyurtma (so‘m)',
  maxUses: 'Maks. ishlatish soni',
  targetStatus: 'Yangi holat',
  amount: 'Summa (so‘m)',
  code: 'Promo-kod',
  reason: 'Sabab',
  notes: 'Izoh',
  name_uz: 'Nomi (UZ)',
  title: 'Sarlavha',
  subtitle: 'Tavsif',
  image: 'Rasm manzili',
  button_text: 'Tugma matni',
  discount_label: 'Chegirma nishoni',
  target_type: 'Havola turi',
  target_url: 'Havola URL',
  status: 'Holat',
  supplier: 'Yetkazib beruvchi',
  nameUz: 'Aksiya nomi',
  durationHours: 'Davomiyligi (soat)',
  badgeTextUz: 'Chegirma nishoni',
  discountType: 'Chegirma turi',
  text: 'Xabar matni',
  imageUrl: 'Rasm URL',
  audience: 'Auditoriya',
  recipientCount: 'Qabul qiluvchilar soni',
  bannerId: 'Banner ID',
  bannerTitle: 'Banner sarlavhasi',
  testChatId: 'Test chat ID',
  bundlePrice: 'Kombo narxi (so‘m)',
  discountPercent: 'Chegirma (%)',
  badgeUz: 'Nishon matni',
  categoryId: 'Kategoriya ID',
  categoryName: 'Kategoriya nomi',
  isAvailable: 'Sotuvda mavjud',
  courierId: 'Kuryer ID',
  courierName: 'Kuryer ismi',
  reviewId: 'Sharh ID',
  replyMessage: 'Javob matni',
  scheduleTimeHHMM: 'Yuborish vaqti (HH:MM)',
  sendTelegram: 'Telegramga yuborish',
  enabled: 'Yoqilgan',
  supplierName: 'Ta’minotchi',
  sourceType: 'To‘lov manbasi',
  currentDebt: 'Joriy qarz (so‘m)',
  remainingAfter: 'Qolgan qarz (so‘m)',
  category: 'Kategoriya',
  paymentMethod: 'To‘lov turi',
  description: 'Izoh',
  description_uz: 'Tavsif (UZ)',
  description_ru: 'Tavsif (RU)',
  brand: 'Brend',
  customQuery: 'Qidiruv matni',
  isEnabled: 'Yoqilgan',
  isActive: 'Faol',
  defaultEarnPercent: 'Standart keshbek (%)',
  goldEarnPercent: 'Gold keshbek (%)',
  silverEarnPercent: 'Silver keshbek (%)',
  bronzeEarnPercent: 'Bronze keshbek (%)',
  maxRedeemPercentPerOrder: 'Maks. yechish (%)',
  minRedeemPoints: 'Min. yechish bali',
  minPurchaseAmountForEarn: 'Min. xarid summasi',
  expirationDays: 'Amal qilish muddati (kun)',
  referrerBonusAmount: 'Taklif qiluvchiga bonus (so‘m)',
  referredBonusAmount: 'Yangi mijozga bonus (so‘m)',
  minQualifyingOrderAmount: 'Min. buyurtma summasi (so‘m)',
  type: 'Turi',
  note: 'Izoh',
  orderOrReceipt: 'Buyurtma / chek',
  receiptNumber: 'Chek raqami',
  saleId: 'Sotuv ID',
  chatId: 'Telegram Chat ID',
  store_name: 'Do‘kon nomi',
  slogan: 'Shior',
  support_phone: 'Aloqa telefoni',
  store_address: 'Do‘kon manzili',
  delivery_working_hours: 'Yetkazish ish vaqti',
  working_hours: 'Do‘kon ish vaqti',
  store_closed_for_maintenance: 'Profilaktika rejimi',
  jobType: 'Chop etish turi',
  targetId: 'Maqsad ID',
  printerName: 'Printer nomi',
  staffType: 'Xodim turi',
  staffName: 'Xodim / kuryer',
  totalCandidates: 'Test yozuvlar soni',
  content: 'Qoida matni',
};

const READONLY_ACTION_FIELDS = new Set([
  'productId',
  'productName',
  'orderId',
  'customerId',
  'customerName',
  'oldPrice',
  'oldStatus',
  'unit',
  'barcode',
  'branch',
  'bannerId',
  'bannerTitle',
  'recipientCount',
  'startAt',
  'endAt',
  'categoryId',
  'categoryName',
  'courierId',
  'courierName',
  'reviewId',
  'orderNumber',
  'supplierId',
  'supplierName',
  'currentDebt',
  'remainingAfter',
]);

function formatRoleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Administrator';
    case 'operator':
      return 'Operator';
    case 'cashier':
      return 'Kassir';
    default:
      return role || 'Xodim';
  }
}

function getActionStatusMeta(status: AiActionRequest['status']): { label: string; className: string } {
  switch (status) {
    case 'PENDING':
      return { label: 'Tasdiq kutilmoqda', className: 'text-amber-700 dark:text-amber-400' };
    case 'APPROVED':
    case 'EXECUTING':
      return { label: 'Bajarilmoqda', className: 'text-blue-700 dark:text-blue-400' };
    case 'EXECUTED':
      return { label: 'Bajarildi', className: 'text-emerald-700 dark:text-emerald-400' };
    case 'REJECTED':
      return { label: 'Bekor qilindi', className: 'text-zinc-500 dark:text-zinc-400' };
    case 'EXPIRED':
      return { label: 'Muddati o‘tgan', className: 'text-red-700 dark:text-red-400' };
    case 'FAILED':
      return { label: 'Xatolik', className: 'text-red-700 dark:text-red-400' };
    default:
      return { label: status, className: 'text-zinc-500' };
  }
}

interface ActionApprovalCardProps {
  action: AiActionRequest;
  canApprove: boolean;
  onApproved: (updated: AiActionRequest) => void;
  onRejected: (updated: AiActionRequest) => void;
  onPrintLabels?: (action: AiActionRequest) => void;
}

const ActionApprovalCard: React.FC<ActionApprovalCardProps> = ({
  action,
  canApprove,
  onApproved,
  onRejected,
  onPrintLabels,
}) => {
  const { showToast } = useApp();
  const [isEditing, setIsEditing] = useState(false);
  const [draftPayload, setDraftPayload] = useState<Record<string, any>>(() => ({ ...(action.payload || {}) }));
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setDraftPayload({ ...(action.editedPayload || action.payload || {}) });
  }, [action]);

  const editableKeys = useMemo(() => {
    const src = action.payload || {};
    return Object.keys(src).filter(
      (k) => !READONLY_ACTION_FIELDS.has(k) && typeof src[k] !== 'object' && src[k] !== undefined
    );
  }, [action.payload]);

  const statusMeta = getActionStatusMeta(action.status);
  const isPending = action.status === 'PENDING';

  const handleApprove = async () => {
    setIsSubmitting(true);
    try {
      const hasEdits =
        isEditing && JSON.stringify(draftPayload) !== JSON.stringify(action.payload || {});
      const res = await saharAiClient.approveAction(
        action.id,
        hasEdits ? draftPayload : undefined,
        hasEdits ? 'Foydalanuvchi tomonidan qiymatlar tahrirlanib tasdiqlandi' : undefined
      );
      if (res.success && res.action) {
        showToast('Amal muvaffaqiyatli bajarildi', 'success');
        setIsEditing(false);
        onApproved(res.action);
      } else {
        showToast(res.error || 'Amalni tasdiqlashda xatolik', 'warning');
        if (res.action) onApproved(res.action);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    setIsSubmitting(true);
    try {
      const res = await saharAiClient.rejectAction(
        action.id,
        rejectReason.trim() || 'Foydalanuvchi tomonidan bekor qilindi'
      );
      if (res.success && res.action) {
        showToast('Amal bekor qilindi', 'info');
        setShowRejectInput(false);
        onRejected(res.action);
      } else {
        showToast(res.error || 'Bekor qilishda xatolik', 'warning');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3.5 text-zinc-900 dark:text-zinc-100">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
            <span>{action.actionType}</span>
            <span>·</span>
            <span className={`font-semibold ${statusMeta.className}`}>{statusMeta.label}</span>
          </div>
          <h4 className="text-sm font-bold mt-0.5 text-zinc-900 dark:text-zinc-100">
            {action.title}
          </h4>
        </div>
        {isPending && canApprove && editableKeys.length > 0 && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setIsEditing((prev) => !prev)}
            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
            <span>{isEditing ? 'Yopish' : 'Tahrirlash'}</span>
          </button>
        )}
      </div>

      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2">{action.summary}</p>

      {action.impactPreview && action.impactPreview.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
          {action.impactPreview.map((line, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <span className="text-zinc-400 select-none">•</span>
              <span className="tabular-nums">{line}</span>
            </li>
          ))}
        </ul>
      )}

      {isPending && isEditing && (
        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {editableKeys.map((key) => {
            const origVal = action.payload[key];
            const isNum = typeof origVal === 'number';
            return (
              <label key={key} className="block text-xs">
                <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  {FIELD_LABELS[key] || key}
                </span>
                <input
                  type={isNum ? 'number' : 'text'}
                  value={draftPayload[key] ?? ''}
                  onChange={(e) =>
                    setDraftPayload((prev) => ({
                      ...prev,
                      [key]: isNum ? Number(e.target.value) : e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-purple-500"
                />
              </label>
            );
          })}
        </div>
      )}

      {action.executionError && (
        <div className="mt-2 text-xs text-red-600 dark:text-red-400 font-medium">
          Sabab: {action.executionError}
        </div>
      )}

      {action.status === 'EXECUTED' && action.approvedByName && (
        <div className="mt-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Tasdiqladi: {action.approvedByName} · Hash: <span className="font-mono">{action.payloadHash.slice(0, 8)}</span>
            </span>
          </div>
          {onPrintLabels &&
            ['CHANGE_PRICE', 'BULK_PRICE_UPDATE', 'CREATE_PRODUCT', 'UPDATE_PRODUCT'].includes(action.actionType) && (
              <button
                type="button"
                onClick={() => onPrintLabels(action)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <Printer className="w-3 h-3" />
                Sennik chop etish
              </button>
            )}
        </div>
      )}

      {isPending && canApprove && (
        <div className="mt-3 pt-2.5 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
          {showRejectInput && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Bekor qilish sababi (ixtiyoriy)..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
              />
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleReject}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Tasdiqlash
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
              Muddat: {new Date(action.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowRejectInput((p) => !p)}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Bekor qilish</span>
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleApprove}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>Tasdiqlash va bajarish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isPending && !canApprove && (
        <div className="mt-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-[11px] text-amber-700 dark:text-amber-400">
          Ushbu amalni bajarish uchun Admin yoki Super Admin tasdig‘i talab qilinadi.
        </div>
      )}
    </div>
  );
};

export const AdminAiChat: React.FC<AdminAiChatProps> = ({
  initialPrompt,
  onBackToDashboard,
  onNavigateModule,
}) => {
  const { showToast } = useApp();
  const [adminSession, setAdminSession] = useState(() => authService.getAdminSession());

  // Server-authoritative config + effective permissions
  const [effectiveRole, setEffectiveRole] = useState<string>(() => adminSession.user?.role || '');
  const [effectivePermissions, setEffectivePermissions] = useState<Set<AiPermission>>(new Set());
  const [modelConfig, setModelConfig] = useState<AiModelConfig | null>(null);

  // Workspace tab (6 consolidated Digital Admin 2.0 tabs)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [insightsSubTab, setInsightsSubTab] = useState<
    'search' | 'reconcile' | 'prices' | 'price_history' | 'advisor' | 'documents'
  >('search');

  // Chat state
  const [messages, setMessages] = useState<SaharChatMessage[]>([DEFAULT_WELCOME_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [contextualSuggestions, setContextualSuggestions] = useState<string[]>([]);
  const [conversations, setConversations] = useState<SaharConversationSummary[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [showHistorySidebar, setShowHistorySidebar] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);

  // Voice STT / TTS state (Admin & Super Admin only)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceAutoSend, setVoiceAutoSend] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sahar_ai_voice_autosend') === 'true';
    } catch {
      return false;
    }
  });
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const voiceAutoSendRef = useRef<boolean>(voiceAutoSend);
  const handleSendMessageRef = useRef<((textToSend?: string) => Promise<void>) | null>(null);

  useEffect(() => {
    voiceAutoSendRef.current = voiceAutoSend;
    try {
      localStorage.setItem('sahar_ai_voice_autosend', voiceAutoSend ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [voiceAutoSend]);

  const [voiceAutoRead, setVoiceAutoRead] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sahar_ai_voice_autoread') === 'true';
    } catch {
      return false;
    }
  });
  const lastSpokenMsgIdRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem('sahar_ai_voice_autoread', voiceAutoRead ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [voiceAutoRead]);

  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [bookmarkedMsgIds, setBookmarkedMsgIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('sahar_ai_bookmarks');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const toggleBookmarkMsg = (msgId: string) => {
    setBookmarkedMsgIds((prev) => {
      const next = prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId];
      try {
        localStorage.setItem('sahar_ai_bookmarks', JSON.stringify(next.slice(-200)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleExportConversationMd = () => {
    if (messages.length === 0) return;
    const lines = ['# SAHAR AI — Suhbat eksporti', `Sana: ${new Date().toLocaleString()}`, ''];
    for (const m of messages) {
      lines.push(`## ${m.role === 'user' ? 'Admin' : 'SAHAR AI'}`);
      lines.push(m.content || '');
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sahar-ai-suhbat-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Suhbat .md fayl sifatida yuklab olindi', 'success');
  };

  // Actions state
  const [pendingActions, setPendingActions] = useState<AiActionRequest[]>([]);
  const [actionHistory, setActionHistory] = useState<AiActionRequest[]>([]);
  const [loadingActions, setLoadingActions] = useState(false);
  const [labelPrintProducts, setLabelPrintProducts] = useState<Product[]>([]);
  const [isLabelModalOpen, setIsLabelModalOpen] = useState(false);
  const [isBannerDesignerOpen, setIsBannerDesignerOpen] = useState(false);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);

  const handleOpenPriceLabelsFromAction = (action: AiActionRequest) => {
    const resolved: Product[] = [];
    const seen = new Set<string>();
    const pushWithPrice = (pid: string | undefined, fallbackName?: string, newPrice?: number) => {
      if (!pid || seen.has(pid)) return;
      seen.add(pid);
      const existing = db.getProductById(pid);
      if (existing) {
        resolved.push(
          newPrice && newPrice > 0 ? { ...existing, price: Math.round(newPrice) } : existing
        );
      } else if (fallbackName && newPrice && newPrice > 0) {
        resolved.push({
          id: pid,
          name_uz: fallbackName,
          nameUz: fallbackName,
          price: Math.round(newPrice),
          unit: 'dona',
          stock_quantity: 1,
          is_available: true,
        } as Product);
      }
    };

    const p = action.editedPayload || action.payload || {};
    const res = action.executionResult || {};
    if (action.actionType === 'BULK_PRICE_UPDATE') {
      const items = Array.isArray(res.updatedProducts)
        ? res.updatedProducts
        : Array.isArray(p.items)
          ? p.items
          : [];
      for (const it of items) {
        pushWithPrice(it.productId || it.id, it.productName || it.name, Number(it.newPrice ?? it.price));
      }
    } else {
      pushWithPrice(
        res.productId || p.productId,
        res.name || p.productName || p.name_uz,
        Number(res.newPrice ?? res.price ?? p.newPrice ?? p.price ?? p.updates?.price)
      );
    }

    if (resolved.length === 0) {
      showToast('Chop etish uchun mahsulot ma’lumoti topilmadi', 'warning');
      return;
    }
    setLabelPrintProducts(resolved);
    setIsLabelModalOpen(true);
  };

  // Smart Invoices state
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachmentPayload[]>([]);
  const [invoicesList, setInvoicesList] = useState<SmartInvoiceRecord[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [uploadingInvoices, setUploadingInvoices] = useState(false);

  // Reports state
  const [reports, setReports] = useState<AiReportRecord[]>([]);
  const [selectedReportType, setSelectedReportType] = useState<AiReportType>('KUNLIK');
  const [generatingReport, setGeneratingReport] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Audit / Knowledge / Settings state
  const [systemHealth, setSystemHealth] = useState<SystemHealthResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AiAuditLogEntry[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<AiKnowledgeDocument[]>([]);
  const [kbTitle, setKbTitle] = useState('');
  const [kbCategory, setKbCategory] = useState<AiKnowledgeDocument['category']>('POLICY');
  const [kbContent, setKbContent] = useState('');
  const [kbEditingId, setKbEditingId] = useState<string | null>(null);
  const [savingKb, setSavingKb] = useState(false);
  const [usageSummary, setUsageSummary] = useState<{
    totalRequests: number;
    totalTokens: number;
    avgLatencyMs: number;
    errorCount: number;
  } | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Self-Learning Feedback Correction inline box
  const [feedbackDraftMsgId, setFeedbackDraftMsgId] = useState<string | null>(null);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // V2 Autonomous Self-Learning inline states
  const [sessionProactiveAskedCount, setSessionProactiveAskedCount] = useState(0);
  const [proactiveAnswerDrafts, setProactiveAnswerDrafts] = useState<Record<string, string>>({});
  const [handledProactiveIds, setHandledProactiveIds] = useState<Record<string, 'ANSWERED' | 'POSTPONED' | 'SKIPPED'>>({});
  const [personalConfirmState, setPersonalConfirmState] = useState<Record<string, 'CONFIRMED' | 'DELETED'>>({});
  const [busyV2Id, setBusyV2Id] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const chatCameraInputRef = useRef<HTMLInputElement>(null);
  const tabFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setInputText(initialPrompt);
      setActiveTab('chat');
    }
  }, [initialPrompt]);

  useEffect(() => {
    const session = authService.getAdminSession();
    setAdminSession(session);
    if (session.user?.role) {
      setEffectiveRole(session.user.role);
    }

    // Bootstrap authoritative role & effectivePermissions from backend
    saharAiClient.getConfig().then((cfg) => {
      if (cfg?.success) {
        setEffectiveRole(cfg.role || session.user?.role || '');
        setEffectivePermissions(new Set(cfg.effectivePermissions || []));
        setModelConfig(cfg.config || null);
      }
    });
  }, []);

  const hasPosToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('sahar_pos_token'));

  const isAuthorized =
    ['super_admin', 'admin', 'operator', 'cashier'].includes(effectiveRole) ||
    (adminSession.isAuthenticated &&
      ['super_admin', 'admin', 'operator', 'cashier'].includes(adminSession.user?.role || '')) ||
    authService.isSuperAdmin() ||
    hasPosToken;

  const isCashier = effectiveRole === 'cashier';
  const isDigitalAdmin = effectiveRole === 'super_admin' || effectiveRole === 'admin';
  const canApproveActions =
    effectivePermissions.has('ai.actions.approve') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'admin';
  const canManageInvoices =
    effectivePermissions.has('ai.inventory.adjust') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'admin';
  const canExportReports =
    effectivePermissions.has('ai.reports.export') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'admin';
  const canAuditSystem =
    effectivePermissions.has('ai.system.audit') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'admin';
  const canManageSettings =
    effectivePermissions.has('ai.settings.manage') || effectiveRole === 'super_admin';

  const visibleQuickPrompts = useMemo(() => {
    return ALL_QUICK_PROMPTS.filter((q) => {
      if (isCashier) return Boolean(q.cashierAllowed);
      if (effectivePermissions.size > 0 && q.requiresPerm) {
        return effectivePermissions.has(q.requiresPerm);
      }
      return true;
    });
  }, [isCashier, effectivePermissions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const loadConversations = async () => {
    const list = await saharAiClient.getConversations();
    setConversations(list);
  };

  const loadActions = async () => {
    setLoadingActions(true);
    try {
      const [pending, history] = await Promise.all([
        saharAiClient.listPendingActions(),
        saharAiClient.listActionHistory(40),
      ]);
      setPendingActions(pending);
      setActionHistory(history);
    } finally {
      setLoadingActions(false);
    }
  };

  const loadReports = async () => {
    if (!canExportReports) return;
    const list = await saharAiClient.listReports(30);
    setReports(list);
  };

  const loadAuditAndKnowledge = async () => {
    setLoadingAudit(true);
    try {
      const promises: Array<Promise<any>> = [saharAiClient.listKnowledge()];
      if (canAuditSystem) {
        promises.push(saharAiClient.getSystemHealth(), saharAiClient.getAuditHistory(60));
      }
      if (canManageSettings) {
        promises.push(saharAiClient.getUsage(50));
      }
      const results = await Promise.all(promises);
      setKnowledgeDocs(results[0] || []);
      let idx = 1;
      if (canAuditSystem) {
        setSystemHealth(results[idx++] || null);
        setAuditLogs(results[idx++] || []);
      }
      if (canManageSettings) {
        const usageRes = results[idx++];
        if (usageRes?.success) setUsageSummary(usageRes.summary || null);
      }
    } finally {
      setLoadingAudit(false);
    }
  };

  const loadInvoices = async () => {
    if (!canManageInvoices) return;
    setLoadingInvoices(true);
    try {
      const list = await saharAiClient.listInvoices(40);
      setInvoicesList(list);
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) return;
    loadConversations();
    loadActions();
    if (canManageInvoices) loadInvoices();
  }, [isAuthorized, canManageInvoices]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'approvals') {
      loadActions();
      if (canManageInvoices) loadInvoices();
    }
    if (activeTab === 'history') {
      if (canExportReports) loadReports();
      if (canAuditSystem) loadAuditAndKnowledge();
    }
  }, [activeTab, isAuthorized, canManageInvoices, canExportReports, canAuditSystem]);

  const handleStartNewChat = async () => {
    setSessionProactiveAskedCount(0);
    const newConv = await saharAiClient.createConversation('Yangi suhbat');
    if (newConv) {
      setCurrentConversationId(newConv.id);
      setMessages([DEFAULT_WELCOME_MESSAGE]);
      setContextualSuggestions([]);
      loadConversations();
      setShowHistorySidebar(false);
      setActiveTab('chat');
      showToast('Yangi suhbat boshlandi', 'info');
    } else {
      setCurrentConversationId(null);
      setMessages([DEFAULT_WELCOME_MESSAGE]);
      setActiveTab('chat');
    }
  };

  const handleSelectConversation = async (convId: string) => {
    setSessionProactiveAskedCount(0);
    setIsLoading(true);
    setShowHistorySidebar(false);
    setActiveTab('chat');
    try {
      const fullConv = await saharAiClient.getConversation(convId);
      if (fullConv && fullConv.messages && fullConv.messages.length > 0) {
        setCurrentConversationId(fullConv.id);
        setMessages(fullConv.messages);
      } else {
        setCurrentConversationId(convId);
        setMessages([DEFAULT_WELCOME_MESSAGE]);
      }
    } catch {
      showToast('Suhbatni yuklashda xatolik', 'warning');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    const ok = await saharAiClient.deleteConversation(convId);
    setConfirmDeleteConvId(null);
    if (ok) {
      if (currentConversationId === convId) {
        setCurrentConversationId(null);
        setMessages([DEFAULT_WELCOME_MESSAGE]);
      }
      loadConversations();
      showToast('Suhbat o‘chirildi', 'info');
    } else {
      showToast('Suhbatni o‘chirishda xatolik', 'warning');
    }
  };

  const readFilesToPayloads = async (fileList: FileList | null): Promise<ChatAttachmentPayload[]> => {
    if (!fileList || fileList.length === 0) return [];
    const results: ChatAttachmentPayload[] = [];
    for (const file of Array.from(fileList)) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const mime =
        file.type ||
        (ext === 'pdf'
          ? 'application/pdf'
          : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
          ? 'image/webp'
          : ext === 'heic'
          ? 'image/heic'
          : 'image/jpeg');
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const idx = res.indexOf(',');
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => reject(new Error(`${file.name} o‘qib bo‘lmadi`));
        reader.readAsDataURL(file);
      });
      results.push({ fileName: file.name, mimeType: mime, base64Data });
    }
    return results;
  };

  const handleChatFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const payloads = await readFilesToPayloads(e.target.files);
      if (payloads.length > 0) {
        setPendingAttachments((prev) => [...prev, ...payloads].slice(0, 6));
        showToast(`${payloads.length} ta fayl biriktirildi`, 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'Faylni o‘qishda xatolik', 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleTabInvoicesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const payloads = await readFilesToPayloads(e.target.files);
      if (payloads.length === 0) return;
      setUploadingInvoices(true);
      const res = await saharAiClient.processInvoices(payloads, currentConversationId || undefined);
      if (res.success && res.invoices) {
        showToast(`${res.invoices.length} ta nakladnoy tahlil qilindi`, 'success');
        await loadInvoices();
      } else {
        showToast(res.error || 'Nakladnoy tahlilida xatolik', 'warning');
      }
    } catch (err: any) {
      showToast(err?.message || 'Yuklashda xatolik', 'warning');
    } finally {
      setUploadingInvoices(false);
      e.target.value = '';
    }
  };

  const handleInvoiceUpdated = (updated: SmartInvoiceRecord) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.invoices
          ? { ...m, invoices: m.invoices.map((inv) => (inv.id === updated.id ? updated : inv)) }
          : m
      )
    );
    setInvoicesList((prev) => {
      const exists = prev.some((i) => i.id === updated.id);
      return exists ? prev.map((i) => (i.id === updated.id ? updated : i)) : [updated, ...prev];
    });
  };

  const handleSendMessage = async (
    textToSend?: string,
    extraOptions?: {
      pendingQuestionId?: string;
      skipProactiveQuestionId?: string;
      forceResearchRefresh?: boolean;
    }
  ) => {
    const attachmentsToSend = !textToSend ? pendingAttachments : [];
    const rawText = (textToSend ?? inputText).trim();
    const text =
      rawText ||
      (attachmentsToSend.length > 0
        ? 'Mana shu nakladnoyni o‘qib, mahsulotlarni tayyorlab ber.'
        : '');

    if ((!text && attachmentsToSend.length === 0) || isLoading) return;

    const userContent =
      attachmentsToSend.length > 0
        ? `${text}\n📎 *Yuklangan fayllar:* ${attachmentsToSend.map((a) => a.fileName).join(', ')}`
        : text;

    const userMsg: SaharChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: userContent,
      timestamp: Date.now(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textToSend) {
      setInputText('');
      setPendingAttachments([]);
    }
    setIsLoading(true);
    setActiveTab('chat');

    try {
      let convId = currentConversationId;
      if (!convId) {
        const titleSnippet = text.length > 36 ? text.slice(0, 36) + '...' : text;
        const newConv = await saharAiClient.createConversation(titleSnippet);
        if (newConv) {
          convId = newConv.id;
          setCurrentConversationId(newConv.id);
        }
      }

      const response = await saharAiClient.sendMessage(
        nextMessages,
        convId || undefined,
        attachmentsToSend,
        {
          ...extraOptions,
          sessionProactiveAskedCount,
        }
      );

      if (response.proactiveQuestion) {
        setSessionProactiveAskedCount((c) => c + 1);
      }

      const assistantMsg: SaharChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        toolsUsed: response.toolsUsed,
        intent: response.intent,
        provider: response.provider,
        suggestions: response.suggestions,
        structuredData: response.structuredData,
        approval: response.approval,
        invoices: response.invoices,
        smartDocuments: response.smartDocuments,
        pricePreview: response.pricePreview,
        searchResult: response.searchResult,
        reconciliation: response.reconciliation,
        dailyBriefing: response.dailyBriefing,
        tasks: response.tasks,
        knowledgeSources: response.knowledgeSources,
        learnedItems: response.learnedItems,
        pendingKnowledgeApproval: response.pendingKnowledgeApproval,
        historicalMatches: response.historicalMatches,
        researchRecord: response.researchRecord,
        proactiveQuestion: response.proactiveQuestion,
        personalMemoryUpdates: response.personalMemoryUpdates,
        pendingPersonalConfirmation: response.pendingPersonalConfirmation,
        activeGapsCount: response.activeGapsCount,
        sourceStrategy: response.sourceStrategy,
        legalMeta: response.legalMeta,
        report: response.report,
        timestamp: Date.now(),
        isBusinessQuery: Boolean(response.toolsUsed && response.toolsUsed.length > 0),
        isError: !response.success,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (response.suggestions && response.suggestions.length > 0) {
        setContextualSuggestions(response.suggestions);
      }
      if (response.approval) {
        loadActions();
      }
      if (response.invoices && response.invoices.length > 0) {
        loadInvoices();
      }
      if (response.report) {
        loadReports();
      }
      loadConversations();
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Xatolik yuz berdi: ${err?.message || 'Qayta urinib ko‘ring.'}`,
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };
  handleSendMessageRef.current = handleSendMessage;

  const handleConfirmPersonalMemoryInline = async (memoryId: string, confirm: boolean) => {
    setBusyV2Id(memoryId);
    try {
      const res = await saharAiClient.confirmPersonalMemory(memoryId, confirm);
      if (res.success) {
        setPersonalConfirmState((prev) => ({
          ...prev,
          [memoryId]: confirm ? 'CONFIRMED' : 'DELETED',
        }));
        showToast(confirm ? 'Shaxsiy xotira tasdiqlandi va saqlandi' : 'Shaxsiy ma’lumot o‘chirildi', 'info');
      } else {
        showToast(res.error || 'Amal bajarilmadi', 'warning');
      }
    } finally {
      setBusyV2Id(null);
    }
  };

  const handleAnswerProactiveInline = async (questionId: string) => {
    const answerText = (proactiveAnswerDrafts[questionId] || '').trim();
    if (!answerText || isLoading) return;
    setHandledProactiveIds((prev) => ({ ...prev, [questionId]: 'ANSWERED' }));
    setProactiveAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
    await handleSendMessage(answerText, { pendingQuestionId: questionId });
  };

  const handlePostponeProactiveInline = async (questionId: string) => {
    setBusyV2Id(questionId);
    try {
      const res = await saharAiClient.postponeProactiveQuestion(questionId, 24);
      if (res.success) {
        setHandledProactiveIds((prev) => ({ ...prev, [questionId]: 'POSTPONED' }));
        showToast('Savol 24 soatga keyinga qoldirildi', 'info');
      } else {
        showToast(res.error || 'Amal bajarilmadi', 'warning');
      }
    } finally {
      setBusyV2Id(null);
    }
  };

  const handleSkipProactiveInline = async (questionId: string) => {
    setBusyV2Id(questionId);
    try {
      const res = await saharAiClient.skipProactiveQuestion(questionId);
      if (res.success) {
        setHandledProactiveIds((prev) => ({ ...prev, [questionId]: 'SKIPPED' }));
        showToast('Savol o‘tkazib yuborildi', 'info');
      } else {
        showToast(res.error || 'Amal bajarilmadi', 'warning');
      }
    } finally {
      setBusyV2Id(null);
    }
  };

  const handleActionUpdatedInChat = (updated: AiActionRequest) => {
    setMessages((prev) =>
      prev.map((m) => (m.approval?.id === updated.id ? { ...m, approval: updated } : m))
    );
    loadActions();
  };

  const handleFeedback = async (msgId: string | undefined, rating: 'up' | 'down', comment?: string) => {
    if (!msgId || !currentConversationId) {
      showToast('Fikr-mulohaza uchun rahmat', 'info');
      return;
    }
    setSubmittingFeedback(true);
    try {
      const res = await saharAiClient.sendFeedbackDetailed(currentConversationId, msgId, rating, comment);
      if (res.success) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, feedback: { rating, comment, updatedAt: new Date().toISOString() } }
              : m
          )
        );
        if (res.knowledgeUpdated) {
          showToast(`Tuzatish saqlandi va Bilimlar bazasi yangilandi (v${res.version || 1})`, 'success');
        } else {
          showToast('Baho saqlandi', 'info');
        }
        setFeedbackDraftMsgId(null);
        setFeedbackComment('');
      } else {
        showToast(res.error || 'Baho saqlanmadi', 'warning');
      }
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1800);
    showToast('Nusxalandi', 'info');
  };

  const handleToggleVoiceRecord = async () => {
    if (!isDigitalAdmin) return;
    if (isRecordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Ushbu brauzerda ovoz yozish qo‘llab-quvvatlanmaydi', 'warning');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size === 0) return;
        setTranscribingVoice(true);
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = String(reader.result || '');
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            reader.onerror = () => reject(new Error('Ovoz faylini o‘qishda xatolik'));
            reader.readAsDataURL(blob);
          });
          const res = await saharAiClient.transcribeVoice(base64Data, mimeType, 'auto');
          if (res.success && res.transcript) {
            if (voiceAutoSendRef.current && handleSendMessageRef.current) {
              showToast('Ovozli xabar yuborilmoqda...', 'success');
              void handleSendMessageRef.current(res.transcript);
            } else {
              setInputText((prev) => (prev.trim() ? `${prev.trim()} ${res.transcript}` : res.transcript!));
              showToast('Ovoz matnga aylantirildi — tekshirib yuboring', 'success');
            }
          } else {
            showToast(res.error || 'Ovozni tahlil qilib bo‘lmadi', 'warning');
          }
        } finally {
          setTranscribingVoice(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch {
      showToast('Mikrofonga ruxsat berilmadi', 'warning');
    }
  };

  const extractMarkdownTablesAsCsv = (content: string): string | null => {
    const lines = String(content || '').split(/\r?\n/);
    const rows: string[] = [];
    let inTable = false;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (/^\|.+\|$/.test(line)) {
        // Skip separator row like |---|---|
        if (/^\|[\s:|-]+\|$/.test(line)) {
          inTable = true;
          continue;
        }
        inTable = true;
        const cells = line
          .slice(1, -1)
          .split('|')
          .map((c) => {
            const clean = c.trim().replace(/\*\*/g, '').replace(/`/g, '').replace(/"/g, '""');
            return `"${clean}"`;
          });
        rows.push(cells.join(','));
      } else if (inTable && rows.length > 0) {
        rows.push('');
        inTable = false;
      }
    }
    return rows.length >= 2 ? `\uFEFF${rows.join('\n')}` : null;
  };

  const handleExportMessageCsv = (content: string, msgId: string) => {
    const csv = extractMarkdownTablesAsCsv(content);
    if (!csv) {
      showToast('Bu xabarda eksport qilinadigan jadval topilmadi', 'info');
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sahar-ai-jadval-${msgId.slice(-6)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Jadval CSV formatida yuklab olindi', 'success');
  };

  const handleSpeakMessage = async (msgId: string, content: string) => {
    if (!isDigitalAdmin || !content.trim()) return;
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (speakingMsgId === msgId) {
      setSpeakingMsgId(null);
      return;
    }
    const speakBrowserFallback = () => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingMsgId(null);
        showToast('Ovozli o‘qish bu brauzerda mavjud emas', 'warning');
        return;
      }
      const plain = content.replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = /[а-яё]/i.test(plain) ? 'ru-RU' : 'uz-UZ';
      utter.rate = 1.02;
      utter.onend = () => setSpeakingMsgId(null);
      utter.onerror = () => setSpeakingMsgId(null);
      window.speechSynthesis.speak(utter);
    };
    setSpeakingMsgId(msgId);
    try {
      const res = await saharAiClient.speakVoice(content.slice(0, 1200));
      if (res.success && res.audioBase64 && res.mimeType) {
        const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
        audioPlayerRef.current = audio;
        audio.onended = () => setSpeakingMsgId(null);
        audio.onerror = () => speakBrowserFallback();
        await audio.play();
      } else {
        speakBrowserFallback();
      }
    } catch {
      speakBrowserFallback();
    }
  };

  useEffect(() => {
    if (!voiceAutoRead || !isDigitalAdmin || isLoading) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant' || last.id === 'welcome-msg' || !last.content?.trim()) return;
    const key = last.id || `msg-${messages.length - 1}`;
    if (lastSpokenMsgIdRef.current === key) return;
    lastSpokenMsgIdRef.current = key;
    void handleSpeakMessage(key, last.content);
  }, [messages, voiceAutoRead, isDigitalAdmin, isLoading]);

  const handleDownloadReport = async (reportId: string, format: 'csv' | 'xlsx' | 'json' | 'html') => {
    const key = `${reportId}-${format}`;
    setDownloadingKey(key);
    try {
      const res = await saharAiClient.downloadReport(reportId, format);
      if (res.success) {
        showToast(`${format.toUpperCase()} fayl yuklab olindi`, 'success');
      } else {
        showToast(res.error || 'Yuklab olishda xatolik', 'warning');
      }
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleGenerateReport = async (reportType: AiReportType) => {
    setGeneratingReport(true);
    try {
      const res = await saharAiClient.generateReport(reportType);
      if (res.success && res.report) {
        showToast(`${res.report.title} tayyorlandi`, 'success');
        setReports((prev) => [res.report!, ...prev.filter((r) => r.id !== res.report!.id)]);
      } else {
        showToast(res.error || 'Hisobot yaratishda xatolik', 'warning');
      }
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleSaveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbTitle.trim() || !kbContent.trim()) return;
    setSavingKb(true);
    try {
      const res = await saharAiClient.saveKnowledge({
        id: kbEditingId || undefined,
        title: kbTitle.trim(),
        category: kbCategory,
        content: kbContent.trim(),
      });
      if (res.success) {
        showToast('Bilimlar bazasi saqlandi', 'success');
        setKbTitle('');
        setKbContent('');
        setKbEditingId(null);
        const list = await saharAiClient.listKnowledge();
        setKnowledgeDocs(list);
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'warning');
      }
    } finally {
      setSavingKb(false);
    }
  };

  const handleDeleteKnowledge = async (id: string) => {
    const res = await saharAiClient.deleteKnowledge(id);
    if (res.success) {
      setKnowledgeDocs((prev) => prev.filter((d) => d.id !== id));
      showToast('Hujjat o‘chirildi', 'info');
    } else {
      showToast(res.error || 'O‘chirib bo‘lmadi', 'warning');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelConfig) return;
    setSavingConfig(true);
    try {
      const res = await saharAiClient.updateConfig(modelConfig);
      if (res.success && res.config) {
        setModelConfig(res.config);
        showToast('AI sozlamalari saqlandi', 'success');
      } else {
        showToast(res.error || 'Sozlamalarni saqlashda xatolik', 'warning');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.lastMessageSnippet || '').toLowerCase().includes(q)
    );
  }, [conversations, historySearch]);

  if (!isAuthorized) {
    return (
      <div className="p-8 sm:p-10 text-center bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 max-w-lg mx-auto my-8">
        <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
          <Bot className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
          SAHAR AI — Kirish cheklangan
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 leading-relaxed">
          Ushbu AI boshqaruv moduli faqat do‘kon xodimlari (Super Admin, Administrator, Operator va Kassir) uchun ruxsat etilgan.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-88px)] min-h-[540px] max-h-[1040px] bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden relative">
      {/* Top Bar */}
      <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToDashboard && (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              title="Orqaga"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowHistorySidebar((p) => !p)}
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            title="Suhbatlar tarixi"
          >
            <MessageSquare className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
              <span>SAHAR AI</span>
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {formatRoleLabel(effectiveRole)}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate hidden sm:block">
              Real baza SSoT · Asia/Tashkent (+05:00)
            </p>
          </div>
        </div>

        {/* Workspace Navigation Tabs (Consolidated 6 Digital Admin 2.0 Tabs) */}
        <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === 'chat'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Suhbat
          </button>

          {isDigitalAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('command')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'command'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Command Center
            </button>
          )}

          {isDigitalAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'tasks'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Vazifalar & Ops
            </button>
          )}

          {(isDigitalAdmin || canApproveActions || canManageInvoices) && (
            <button
              type="button"
              onClick={() => setActiveTab('approvals')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === 'approvals'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <span>Tasdiq & Nakladnoy</span>
              {(pendingActions.length +
                invoicesList.filter((i) => i.status !== 'APPROVED_AND_RECEIVED' && i.status !== 'REJECTED').length) >
                0 && (
                <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400">
                  {pendingActions.length +
                    invoicesList.filter((i) => i.status !== 'APPROVED_AND_RECEIVED' && i.status !== 'REJECTED').length}
                </span>
              )}
            </button>
          )}

          {isDigitalAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'insights'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Narx, Qidiruv & Tahlil
            </button>
          )}

          {isDigitalAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('knowledge')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === 'knowledge'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Bilim Markazi</span>
            </button>
          )}

          {(isDigitalAdmin || canExportReports || canAuditSystem) && (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'history'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Hisobot & Tarix
            </button>
          )}
        </nav>

        <button
          type="button"
          onClick={handleStartNewChat}
          className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Yangi suhbat</span>
        </button>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* History Drawer */}
        {showHistorySidebar && (
          <aside className="absolute inset-y-0 left-0 z-30 w-72 sm:w-80 bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
            <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                <Clock className="w-4 h-4 text-zinc-500" />
                <span>Suhbatlar tarixi</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHistorySidebar(false)}
                className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Suhbat qidirish..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleStartNewChat}
                className="w-full py-1.5 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi suhbat boshlash</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredConversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-400">
                  Saqlangan suhbatlar topilmadi.
                </div>
              ) : (
                filteredConversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConversation(c.id)}
                    className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between group transition-colors ${
                      currentConversationId === c.id
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="text-xs truncate">{c.title || 'Nomsiz suhbat'}</div>
                      <div className="text-[10px] text-zinc-400 font-mono tabular-nums mt-0.5">
                        {new Date(c.updatedAt).toLocaleDateString('uz-UZ', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>

                    {confirmDeleteConvId === c.id ? (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(c.id)}
                          className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          O‘chirish
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteConvId(null)}
                          className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-[10px] cursor-pointer"
                        >
                          Yo‘q
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteConvId(c.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* TAB 1: CHAT */}
        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-zinc-950 overflow-hidden">
            {/* Compact chat search, bookmarks & export bar */}
            <div className="px-3 sm:px-6 py-2 border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center gap-2 bg-zinc-50/70 dark:bg-zinc-900/40 shrink-0">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={chatSearchQuery}
                  onChange={(e) => setChatSearchQuery(e.target.value)}
                  placeholder="Suhbat ichida qidirish..."
                  className="w-full pl-8 pr-7 py-1 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-purple-500"
                />
                {chatSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setChatSearchQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowSavedOnly((prev) => !prev)}
                className={`px-2 py-1 text-[11px] rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
                  showSavedOnly
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
                title="Faqat saqlangan xabarlarni ko‘rsatish"
              >
                <Bookmark className="w-3 h-3" />
                <span className="hidden sm:inline">Saqlangan</span>
                {bookmarkedMsgIds.length > 0 && (
                  <span className="font-mono text-[10px]">({bookmarkedMsgIds.length})</span>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportConversationMd}
                className="px-2 py-1 text-[11px] rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer ml-auto"
                title="Butun suhbatni .md fayl qilib yuklab olish"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">Eksport</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {messages
                .filter((m, idx) => {
                  const id = m.id || String(idx);
                  if (showSavedOnly && !bookmarkedMsgIds.includes(id)) return false;
                  const q = chatSearchQuery.trim().toLowerCase();
                  if (q && !String(m.content || '').toLowerCase().includes(q)) return false;
                  return true;
                })
                .map((msg, index) => {
                const isUser = msg.role === 'user';
                const prevUserPrompt =
                  index > 0 && messages[index - 1]?.role === 'user'
                    ? messages[index - 1].content
                    : undefined;

                return (
                  <div
                    key={msg.id || index}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div
                      className={`max-w-[90%] sm:max-w-[78%] rounded-2xl p-3.5 sm:p-4 relative group ${
                        isUser
                          ? 'bg-purple-600 text-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {/* Subtle metadata line for assistant (no static pill clutter) */}
                      {!isUser && (msg.intent || (msg.toolsUsed && msg.toolsUsed.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-2 pb-2 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          {msg.intent && <span>{msg.intent}</span>}
                          {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-purple-700 dark:text-purple-400">
                                {msg.toolsUsed.join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      )}

                      {/* Markdown body */}
                      <div
                        className={`text-xs sm:text-sm leading-relaxed prose prose-sm max-w-none break-words ${
                          isUser ? 'prose-invert text-white' : 'dark:prose-invert'
                        }`}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap m-0">{msg.content}</p>
                        ) : (
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        )}
                      </div>

                      {/* Structured KPI Grid + Table + Chart */}
                      {!isUser && msg.structuredData && (
                        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                          {msg.structuredData.kpis && msg.structuredData.kpis.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {msg.structuredData.kpis.map((k, ki) => {
                                const toneClass =
                                  k.tone === 'positive'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : k.tone === 'negative'
                                    ? 'text-red-600 dark:text-red-400'
                                    : k.tone === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-zinc-900 dark:text-zinc-100';
                                return (
                                  <div
                                    key={ki}
                                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5 py-2"
                                  >
                                    <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                                      {k.label}
                                    </div>
                                    <div className={`text-xs sm:text-sm font-bold font-mono tabular-nums mt-0.5 ${toneClass}`}>
                                      {k.value}
                                    </div>
                                    {k.delta && (
                                      <div className="text-[10px] font-mono tabular-nums text-zinc-400 mt-0.5">
                                        {k.delta}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {msg.structuredData.table && msg.structuredData.table.rows.length > 0 && (
                            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                              {msg.structuredData.table.title && (
                                <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                                  {msg.structuredData.table.title}
                                </div>
                              )}
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400">
                                    {msg.structuredData.table.columns.map((col, ci) => (
                                      <th
                                        key={ci}
                                        className={`px-2.5 py-1.5 font-semibold whitespace-nowrap ${
                                          ci === 0 ? 'text-left' : 'text-right'
                                        }`}
                                      >
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {msg.structuredData.table.rows.slice(0, 12).map((row, ri) => (
                                    <tr
                                      key={ri}
                                      className="border-b last:border-b-0 border-zinc-100 dark:border-zinc-800/70 hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                                    >
                                      {row.map((cell, ci) => (
                                        <td
                                          key={ci}
                                          className={`px-2.5 py-1.5 ${
                                            ci === 0
                                              ? 'text-left text-zinc-800 dark:text-zinc-200 font-medium'
                                              : 'text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap'
                                          }`}
                                        >
                                          {typeof cell === 'number' ? cell.toLocaleString() : String(cell)}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {msg.structuredData.meta && (
                            <div className="text-[10px] font-mono text-zinc-400 flex flex-wrap gap-x-2">
                              <span>Manba: {msg.structuredData.meta.source}</span>
                              <span>·</span>
                              <span>Davr: {msg.structuredData.meta.period}</span>
                              <span>·</span>
                              <span>To‘liqlik: {msg.structuredData.meta.completeness}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Human-in-the-Loop Interactive Action Card */}
                      {!isUser && msg.approval && (
                        <ActionApprovalCard
                          action={msg.approval}
                          canApprove={canApproveActions}
                          onApproved={handleActionUpdatedInChat}
                          onRejected={handleActionUpdatedInChat}
                          onPrintLabels={handleOpenPriceLabelsFromAction}
                        />
                      )}

                      {/* AI Smart Invoice Interactive Review & Kirim Cards */}
                      {!isUser && msg.invoices && msg.invoices.length > 0 && (
                        <div className="space-y-3">
                          {msg.invoices.map((inv) => (
                            <SmartInvoiceCard
                              key={inv.id}
                              invoice={inv}
                              canApprove={canApproveActions && canManageInvoices}
                              onUpdated={handleInvoiceUpdated}
                            />
                          ))}
                        </div>
                      )}

                      {/* Inline Digital Admin 2.0 Cards (Price Preview, Smart Search, Reconciliation, Daily Briefing, Tasks) */}
                      {!isUser && msg.pricePreview && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
                              <Tag className="w-3.5 h-3.5 text-purple-600" />
                              <span>{msg.pricePreview.scopeLabel}</span>
                            </div>
                            {isDigitalAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInsightsSubTab('prices');
                                  setActiveTab('insights');
                                }}
                                className="text-[11px] font-semibold text-purple-600 hover:underline cursor-pointer"
                              >
                                Narx Menejeri →
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                            Mos: {msg.pricePreview.summary.totalMatched} · O‘zgaradi: {msg.pricePreview.summary.affectedCount}
                          </div>
                          {msg.pricePreview.items.slice(0, 5).map((it) => (
                            <div key={it.productId} className="flex items-center justify-between gap-2 text-[11px] border-t border-zinc-100 dark:border-zinc-800 pt-1">
                              <span className="truncate">{it.productName}</span>
                              <span className="font-mono tabular-nums shrink-0">
                                {it.oldSellingPrice.toLocaleString()} → <strong>{it.newSellingPrice.toLocaleString()}</strong>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {!isUser && msg.searchResult && msg.searchResult.hits.length > 0 && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 space-y-1.5 text-xs">
                          <div className="font-bold text-zinc-900 dark:text-zinc-100">
                            Smart Qidiruv natijalari ({msg.searchResult.totalHits})
                          </div>
                          {msg.searchResult.hits.slice(0, 5).map((hit) => (
                            <div key={`${hit.domain}-${hit.recordId}`} className="flex items-center justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800 pt-1.5 text-[11px]">
                              <div className="min-w-0">
                                <span className="font-mono text-purple-600 mr-1.5">[{hit.domain}]</span>
                                <span className="font-semibold">{hit.title}</span>
                              </div>
                              {onNavigateModule && (
                                <button
                                  type="button"
                                  onClick={() => onNavigateModule(hit.targetTab, hit.isSuperEngineTab)}
                                  className="text-purple-600 hover:underline flex items-center gap-0.5 shrink-0 cursor-pointer"
                                >
                                  <span>Ochish</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {!isUser && msg.reconciliation && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-bold">
                              <GitCompare className="w-3.5 h-3.5 text-purple-600" />
                              Reconciliation: {msg.reconciliation.consistentAreas}/{msg.reconciliation.areasChecked} muvofiq
                            </span>
                            {isDigitalAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInsightsSubTab('reconcile');
                                  setActiveTab('insights');
                                }}
                                className="text-[11px] font-semibold text-purple-600 hover:underline cursor-pointer"
                              >
                                Tafsilot →
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {!isUser && msg.dailyBriefing && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 space-y-1.5 text-xs">
                          <div className="flex items-center gap-1.5 font-bold">
                            <Sunrise className="w-3.5 h-3.5 text-amber-500" />
                            <span>{msg.dailyBriefing.greetingHeadline}</span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                            Tushum: {msg.dailyBriefing.metrics.yesterdayRevenue.toLocaleString()} so‘m · Buyurtmalar:{' '}
                            {msg.dailyBriefing.metrics.orderCount} ta
                          </div>
                        </div>
                      )}

                      {!isUser && msg.tasks && msg.tasks.length > 0 && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 space-y-1 text-xs">
                          <div className="flex items-center gap-1.5 font-bold">
                            <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                            <span>Vazifalar ({msg.tasks.length})</span>
                          </div>
                          {msg.tasks.slice(0, 4).map((t) => (
                            <div key={t.id} className="text-[11px] flex justify-between border-t border-zinc-100 dark:border-zinc-800 pt-1">
                              <span className="truncate">{t.title}</span>
                              <span className="font-mono text-zinc-400 shrink-0 ml-2">{t.dueDate}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Inline Report Export Card */}
                      {!isUser && msg.report && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {msg.report.title}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                                {msg.report.period} · {msg.report.rowsCount} qator
                              </div>
                            </div>
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {(['csv', 'xlsx', 'html', 'json'] as const).map((fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                disabled={downloadingKey === `${msg.report!.id}-${fmt}`}
                                onClick={() => handleDownloadReport(msg.report!.id, fmt)}
                                className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3 h-3" />
                                <span>{fmt === 'xlsx' ? 'Excel' : fmt === 'html' ? 'Chop etish' : fmt.toUpperCase()}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Self-Learning: Learned Knowledge Notification & Sources */}
                      {!isUser &&
                        ((msg.learnedItems && msg.learnedItems.length > 0) ||
                          msg.pendingKnowledgeApproval) && (
                          <div className="mt-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-[11px] space-y-1">
                            {msg.learnedItems?.map((li) => (
                              <div
                                key={`${li.id}-${li.version}`}
                                className="flex flex-wrap items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400"
                              >
                                <span>
                                  {li.action === 'PENDING_APPROVAL'
                                    ? `Tasdiq uchun saqlandi: ${li.title}`
                                    : `Xotiraga yozildi: ${li.title} · v${li.version} (${li.category})`}
                                </span>
                                {isDigitalAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('knowledge')}
                                    className="underline font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Bilim Markazi →
                                  </button>
                                )}
                              </div>
                            ))}
                            {msg.pendingKnowledgeApproval && isDigitalAdmin && (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-amber-600 dark:text-amber-400">
                                <span>
                                  Tasdiq kutilmoqda: {msg.pendingKnowledgeApproval.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('knowledge')}
                                  className="underline font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Tasdiqlash navbati →
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                      {!isUser && msg.knowledgeSources && msg.knowledgeSources.length > 0 && (
                        <details className="mt-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <summary className="cursor-pointer font-medium hover:text-zinc-800 dark:hover:text-zinc-200 select-none">
                            Foydalanilgan bilim manbalari ({msg.knowledgeSources.length})
                          </summary>
                          <div className="mt-1.5 space-y-1">
                            {msg.knowledgeSources.map((src) => (
                              <div
                                key={src.id}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="truncate text-zinc-700 dark:text-zinc-300">
                                  {src.title} · {src.category}
                                </span>
                                <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                                  v{src.version} · {src.verificationStatus}
                                </span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}

                      {/* V2: Personal Intelligence Updates & Confirmation Guard */}
                      {!isUser && isDigitalAdmin && msg.personalMemoryUpdates && msg.personalMemoryUpdates.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800 text-[11px] space-y-1">
                          {msg.personalMemoryUpdates.map((pm) => (
                            <div
                              key={pm.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-zinc-600 dark:text-zinc-300"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="truncate">
                                  Shaxsiy xotira ({pm.category}): {pm.title}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveTab('knowledge')}
                                className="underline font-semibold cursor-pointer whitespace-nowrap text-zinc-700 dark:text-zinc-200"
                              >
                                Shaxsiy xotira →
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {!isUser && isDigitalAdmin && msg.pendingPersonalConfirmation && (
                        <div className="mt-3 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-white dark:bg-zinc-950 p-3 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>Shaxsiy ma’lumotni doimiy saqlash tasdig‘i</span>
                            </span>
                            <span className="text-[11px] font-mono text-zinc-500">
                              {msg.pendingPersonalConfirmation.category}
                            </span>
                          </div>
                          <p className="text-zinc-700 dark:text-zinc-300">
                            {msg.pendingPersonalConfirmation.content}
                          </p>
                          {personalConfirmState[msg.pendingPersonalConfirmation.id] ? (
                            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              {personalConfirmState[msg.pendingPersonalConfirmation.id] === 'CONFIRMED'
                                ? 'Tasdiqlandi va shaxsiy xotirada saqlandi.'
                                : 'Bekor qilindi va o‘chirildi.'}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busyV2Id === msg.pendingPersonalConfirmation.id}
                                onClick={() => handleConfirmPersonalMemoryInline(msg.pendingPersonalConfirmation!.id, true)}
                                className="px-3 py-1 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Ha, saqla
                              </button>
                              <button
                                type="button"
                                disabled={busyV2Id === msg.pendingPersonalConfirmation.id}
                                onClick={() => handleConfirmPersonalMemoryInline(msg.pendingPersonalConfirmation!.id, false)}
                                className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                              >
                                Yo‘q, o‘chir
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* V2: Historical Conversation Recall Matches */}
                      {!isUser && msg.historicalMatches && msg.historicalMatches.length > 0 && (
                        <details
                          open={msg.intent === 'HISTORICAL_RECALL'}
                          className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 text-xs"
                        >
                          <summary className="cursor-pointer font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 select-none">
                            <History className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            <span>Suhbatlar arxividan topildi ({msg.historicalMatches.length})</span>
                          </summary>
                          <div className="mt-2.5 divide-y divide-zinc-100 dark:divide-zinc-800">
                            {msg.historicalMatches.slice(0, 5).map((hm) => (
                              <div key={`${hm.conversationId}-${hm.messageId}`} className="py-2 first:pt-0 last:pb-0 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-500">
                                  <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                                    {hm.conversationTitle} · {new Date(hm.timestamp).toLocaleString('uz-UZ')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectConversation(hm.conversationId)}
                                    className="text-purple-600 dark:text-purple-400 hover:underline shrink-0 cursor-pointer font-sans font-semibold"
                                  >
                                    Suhbatni ochish
                                  </button>
                                </div>
                                <p className="text-zinc-700 dark:text-zinc-300 line-clamp-2">{hm.content}</p>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}

                      {/* V2: Autonomous Web Research Citations & Freshness Card */}
                      {!isUser && msg.researchRecord && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300 shrink-0" />
                              <span>Tadqiqot manbalari · {msg.researchRecord.topic}</span>
                            </span>
                            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-500">
                              <span>{msg.researchRecord.verificationStatus}</span>
                              <span>·</span>
                              <span>{Math.round(msg.researchRecord.confidenceScore * 100)}%</span>
                              <button
                                type="button"
                                disabled={isLoading}
                                onClick={() =>
                                  handleSendMessage(msg.researchRecord!.originalQuestion, {
                                    forceResearchRefresh: true,
                                  })
                                }
                                className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 font-sans font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                              >
                                Yangilash
                              </button>
                            </div>
                          </div>
                          {msg.researchRecord.whatChangedSummary && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400">
                              O‘zgarish: {msg.researchRecord.whatChangedSummary}
                            </div>
                          )}
                          {msg.researchRecord.conflictingClaims && msg.researchRecord.conflictingClaims.length > 0 && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 space-y-0.5">
                              {msg.researchRecord.conflictingClaims.map((cc, ci) => (
                                <div key={ci}>Ziddiyatli talqin: {cc}</div>
                              ))}
                            </div>
                          )}
                          {msg.researchRecord.sources.length > 0 && (
                            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border-t border-zinc-100 dark:border-zinc-800 pt-1.5">
                              {msg.researchRecord.sources.slice(0, 5).map((src) => (
                                <div key={src.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="truncate font-medium text-zinc-800 dark:text-zinc-200 hover:underline flex items-center gap-1 min-w-0"
                                  >
                                    <span className="truncate">{src.title || src.domain}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0 text-zinc-400" />
                                  </a>
                                  <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                                    {src.domain} · {src.sourceTier} · {Math.round(src.reliabilityScore * 100)}%
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="text-[10px] font-mono tabular-nums text-zinc-400">
                            Tekshirilgan: {new Date(msg.researchRecord.searchedAt).toLocaleDateString('uz-UZ')} · Muddati:{' '}
                            {new Date(msg.researchRecord.expiresAt).toLocaleDateString('uz-UZ')}
                          </div>
                        </div>
                      )}

                      {/* V3: Intelligent Source Strategy & Legal Verification Card */}
                      {!isUser && msg.sourceStrategy && !msg.researchRecord && (
                        <div className="mt-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                            {msg.sourceStrategy.providerName} · {msg.sourceStrategy.topic}
                          </span>
                          <span className="font-mono tabular-nums text-zinc-500">
                            {msg.sourceStrategy.isLive ? 'JONLI MANBA' : 'TIZIM BILIMI'} ·{' '}
                            {new Date(msg.sourceStrategy.retrievedAt).toLocaleTimeString('uz-UZ', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      )}

                      {!isUser && msg.legalMeta && (
                        <div className="mt-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 dark:text-zinc-100">
                              {msg.legalMeta.jurisdiction}
                              {msg.legalMeta.articleNumber ? ` · ${msg.legalMeta.articleNumber}` : ''}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                              {msg.legalMeta.versionStatus}
                            </span>
                          </div>
                          {msg.legalMeta.statuteTitle && (
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                              {msg.legalMeta.statuteTitle}
                            </div>
                          )}
                          {msg.legalMeta.officialLinks.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {msg.legalMeta.officialLinks.slice(0, 3).map((lnk, li) => (
                                <a
                                  key={li}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                >
                                  <span>{lnk.title}</span>
                                  <ExternalLink className="w-3 h-3 text-zinc-400" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* V2: Non-intrusive Proactive Question Card */}
                      {!isUser && isDigitalAdmin && msg.proactiveQuestion && (
                        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                              <HelpCircle className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                              <span>Qo‘shimcha aniqlashtirish savoli</span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                              {msg.proactiveQuestion.topic} · Ustuvorlik: {Math.round(msg.proactiveQuestion.priorityScore)}
                            </span>
                          </div>
                          {msg.proactiveQuestion.contextExplanation && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {msg.proactiveQuestion.contextExplanation}
                            </p>
                          )}
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">
                            {msg.proactiveQuestion.questionText}
                          </p>
                          {handledProactiveIds[msg.proactiveQuestion.id] ? (
                            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {handledProactiveIds[msg.proactiveQuestion.id] === 'ANSWERED'
                                ? 'Javob qabul qilindi.'
                                : handledProactiveIds[msg.proactiveQuestion.id] === 'POSTPONED'
                                ? '24 soatga qoldirildi.'
                                : 'O‘tkazib yuborildi.'}
                            </div>
                          ) : (
                            <div className="space-y-2 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={proactiveAnswerDrafts[msg.proactiveQuestion.id] || ''}
                                  onChange={(e) =>
                                    setProactiveAnswerDrafts((prev) => ({
                                      ...prev,
                                      [msg.proactiveQuestion!.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Qisqa javob yozing..."
                                  className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    isLoading ||
                                    !(proactiveAnswerDrafts[msg.proactiveQuestion.id] || '').trim()
                                  }
                                  onClick={() => handleAnswerProactiveInline(msg.proactiveQuestion!.id)}
                                  className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  Javob yuborish
                                </button>
                              </div>
                              <div className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  disabled={busyV2Id === msg.proactiveQuestion.id}
                                  onClick={() => handlePostponeProactiveInline(msg.proactiveQuestion!.id)}
                                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline cursor-pointer disabled:opacity-50"
                                >
                                  Keyinroq (24 soat)
                                </button>
                                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                <button
                                  type="button"
                                  disabled={busyV2Id === msg.proactiveQuestion.id}
                                  onClick={() => handleSkipProactiveInline(msg.proactiveQuestion!.id)}
                                  className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline cursor-pointer disabled:opacity-50"
                                >
                                  O‘tkazib yuborish
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Contextual follow-ups */}
                      {!isUser && msg.suggestions && msg.suggestions.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-1.5">
                          {msg.suggestions.map((sug, sIdx) => (
                            <button
                              key={sIdx}
                              type="button"
                              disabled={isLoading}
                              onClick={() => handleSendMessage(sug)}
                              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <ArrowRight className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                              <span>{sug}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Footer: Timestamp, Copy, Feedback, Retry */}
                      <div
                        className={`mt-2.5 pt-1.5 flex items-center justify-between text-[10px] ${
                          isUser
                            ? 'text-purple-100'
                            : 'text-zinc-400 border-t border-zinc-200/70 dark:border-zinc-800'
                        }`}
                      >
                        <span className="font-mono tabular-nums">
                          {msg.timestamp
                            ? new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>

                        {!isUser && (
                          <div className="flex items-center gap-1">
                            {isDigitalAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSpeakMessage(msg.id || String(index), msg.content)}
                                  className={`p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer ${
                                    speakingMsgId === (msg.id || String(index))
                                      ? 'text-purple-600 dark:text-purple-400'
                                      : 'text-zinc-400'
                                  }`}
                                  title="Ovozli tinglash (TTS)"
                                >
                                  <Volume2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleBookmarkMsg(msg.id || String(index))}
                                  className={`p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer ${
                                    bookmarkedMsgIds.includes(msg.id || String(index))
                                      ? 'text-amber-500'
                                      : 'text-zinc-400 hover:text-amber-500'
                                  }`}
                                  title="Muhim xabarni saqlash"
                                >
                                  <Bookmark className="w-3 h-3" />
                                </button>
                                {extractMarkdownTablesAsCsv(msg.content) && (
                                  <button
                                    type="button"
                                    onClick={() => handleExportMessageCsv(msg.content, msg.id || String(index))}
                                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                                    title="Jadvalni CSV qilib yuklab olish"
                                  >
                                    <FileSpreadsheet className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )}
                            {msg.isError && prevUserPrompt && (
                              <button
                                type="button"
                                onClick={() => handleSendMessage(prevUserPrompt)}
                                className="px-2 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Qayta urinish</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleFeedback(msg.id, 'up')}
                              className={`p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer ${
                                msg.feedback?.rating === 'up'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-zinc-400'
                              }`}
                              title="Foydali javob"
                            >
                              <ThumbsUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isDigitalAdmin && msg.id) {
                                  setFeedbackDraftMsgId(
                                    feedbackDraftMsgId === msg.id ? null : msg.id
                                  );
                                  setFeedbackComment(msg.feedback?.comment || '');
                                } else {
                                  handleFeedback(msg.id, 'down');
                                }
                              }}
                              className={`p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer ${
                                msg.feedback?.rating === 'down'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-zinc-400'
                              }`}
                              title="Tuzatish kiritish"
                            >
                              <ThumbsDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.content, index)}
                              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer flex items-center gap-1"
                              title="Nusxalash"
                            >
                              {copiedIndex === index ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Inline Correction Box on Thumbs Down */}
                      {!isUser && isDigitalAdmin && msg.id && feedbackDraftMsgId === msg.id && (
                        <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                          <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                            To‘g‘ri ma’lumotni yozing — SAHAR AI buni o‘rganib oladi:
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={feedbackComment}
                              onChange={(e) => setFeedbackComment(e.target.value)}
                              placeholder="Masalan: Bizda cashback 2% qilib belgilangan..."
                              className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={submittingFeedback}
                              onClick={() => handleFeedback(msg.id, 'down', feedbackComment.trim() || undefined)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {submittingFeedback ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFeedbackDraftMsgId(null);
                                setFeedbackComment('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
                            >
                              Yopish
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {isLoading && (
                <div className="flex gap-3 justify-start">
                  <div className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-purple-600" />
                    <span>Ma’lumotlar bazasi va tahlil tekshirilmoqda...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Prompts Bar */}
            <div className="px-3 sm:px-4 py-2 bg-zinc-50 dark:bg-zinc-900/70 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {(contextualSuggestions.length > 0
                ? contextualSuggestions.map((s, idx) => ({ id: `sug-${idx}`, label: s, prompt: s }))
                : visibleQuickPrompts
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSendMessage(item.prompt)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Input Composer */}
            <div className="p-3 sm:p-4 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 shrink-0 space-y-2">
              {/* Attached Invoice Files Strip */}
              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {pendingAttachments.map((att, aIdx) => (
                    <span
                      key={`${att.fileName}-${aIdx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 text-[11px] font-medium text-purple-800 dark:text-purple-200"
                    >
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="max-w-[160px] truncate">{att.fileName}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAttachments((prev) => prev.filter((_, i) => i !== aIdx))
                        }
                        className="text-purple-600 hover:text-red-600 cursor-pointer"
                        title="Olib tashlash"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <input
                ref={chatFileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.jpg,.jpeg,.png,.webp,.heic,.pdf"
                onChange={handleChatFilesPicked}
                className="hidden"
              />
              <input
                ref={chatCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleChatFilesPicked}
                className="hidden"
              />

              {scannedProduct && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1.5 text-xs">
                  <ScanBarcode className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-[180px]">
                    {scannedProduct.name_uz || scannedProduct.nameUz}
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {Number(scannedProduct.price || 0).toLocaleString()} so‘m
                  </span>
                  <div className="flex flex-wrap items-center gap-1 ml-auto">
                    <button
                      type="button"
                      onClick={() => {
                        const name = scannedProduct.name_uz || scannedProduct.nameUz;
                        setInputText(`"${name}" (ID: ${scannedProduct.id}, narxi: ${scannedProduct.price}) narxini `);
                        setScannedProduct(null);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-purple-500 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Narx
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = scannedProduct.name_uz || scannedProduct.nameUz;
                        const hidden = scannedProduct.is_available === false;
                        void handleSendMessage(
                          hidden
                            ? `"${name}" (ID: ${scannedProduct.id}) mahsulotini sotuvga qaytar.`
                            : `"${name}" (ID: ${scannedProduct.id}) mahsulotini sotuvdan yashir.`
                        );
                        setScannedProduct(null);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-purple-500 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Yashir / ko‘rsat
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = scannedProduct.name_uz || scannedProduct.nameUz;
                        void handleSendMessage(`"${name}" (ID: ${scannedProduct.id}) uchun rasm qidirib taklif tayyorla.`);
                        setScannedProduct(null);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-purple-500 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Rasm top
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLabelPrintProducts([scannedProduct]);
                        setIsLabelModalOpen(true);
                        setScannedProduct(null);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-purple-500 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Sennik
                    </button>
                    <button
                      type="button"
                      onClick={() => setScannedProduct(null)}
                      className="p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      title="Yopish"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-end gap-2"
              >
                {canManageInvoices && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => chatFileInputRef.current?.click()}
                      className="w-10 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:opacity-40"
                      title="Nakladnoy fayl yuklash (JPG, PNG, WEBP, PDF)"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => chatCameraInputRef.current?.click()}
                      className="w-10 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:opacity-40 sm:hidden"
                      title="Kamera orqali rasmga olish"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {isDigitalAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isLoading || transcribingVoice}
                      onClick={handleToggleVoiceRecord}
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors ${
                        isRecordingVoice
                          ? 'border-red-500 bg-red-600 text-white animate-pulse'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                      title={
                        isRecordingVoice
                          ? 'Yozishni to‘xtatish'
                          : voiceAutoSend
                            ? 'Ovozli xabar (avto-yuborish YOQIQ)'
                            : 'Ovozli xabar (UZ/RU)'
                      }
                    >
                      {transcribingVoice ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : isRecordingVoice ? (
                        <Square className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceAutoSend((prev) => {
                          const next = !prev;
                          showToast(
                            next
                              ? 'Ovozli xabarlarni avto-yuborish yoqildi'
                              : 'Ovozli xabarlar avval matn maydoniga tushadi',
                            'info'
                          );
                          return next;
                        });
                      }}
                      className={`h-10 px-2 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                        voiceAutoSend
                          ? 'border-amber-500/70 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 dark:text-zinc-500'
                      }`}
                      title={
                        voiceAutoSend
                          ? 'Hands-free avto-yuborish: YOQIQ (bosib o‘chirish)'
                          : 'Hands-free avto-yuborish: O‘CHIQ (bosib yoqish)'
                      }
                    >
                      <Zap className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceAutoRead((prev) => {
                          const next = !prev;
                          showToast(
                            next
                              ? 'AI javoblarini ovozli avto-o‘qish yoqildi'
                              : 'AI javoblarini avto-o‘qish o‘chirildi',
                            'info'
                          );
                          return next;
                        });
                      }}
                      className={`h-10 px-2 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                        voiceAutoRead
                          ? 'border-purple-500/70 bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 dark:text-zinc-500'
                      }`}
                      title={
                        voiceAutoRead
                          ? 'Avto-o‘qish (TTS): YOQIQ (bosib o‘chirish)'
                          : 'Avto-o‘qish (TTS): O‘CHIQ (bosib yoqish)'
                      }
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setIsBannerDesignerOpen(true)}
                      className="w-10 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                      title="Bepul banner dizayneri (1200×600 PNG)"
                    >
                      <Palette className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setIsBarcodeScannerOpen(true)}
                      className="w-10 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                      title="Shtrix-kod skanerlab AI orqali boshqarish"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex-1 bg-zinc-50 dark:bg-zinc-950 rounded-xl border border-zinc-300 dark:border-zinc-700 focus-within:border-purple-500 p-2">
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder={
                      isCashier
                        ? 'Smena, kassa cheklari yoki ombor qoldig‘i haqida yozing...'
                        : 'Savdo, narx menejeri, vazifa, nakladnoy yoki reconciliation haqida yozing...'
                    }
                    rows={1}
                    disabled={isLoading}
                    className="w-full bg-transparent text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 resize-none focus:outline-none max-h-32 min-h-[34px] px-1"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoading || (!inputText.trim() && pendingAttachments.length === 0)}
                  className="w-10 h-10 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  title="Yuborish"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 2: AI COMMAND CENTER */}
        {activeTab === 'command' && isDigitalAdmin && (
          <AiCommandCenterPanel
            onNavigateModule={onNavigateModule}
            onSwitchAiTab={(tab) => setActiveTab(tab)}
          />
        )}

        {/* TAB 3: TASKS & OPS */}
        {activeTab === 'tasks' && isDigitalAdmin && (
          <AiTasksAndOpsPanel
            onActionPrepared={() => loadActions()}
            onNavigateModule={onNavigateModule}
            onSwitchAiTab={(tab) => setActiveTab(tab)}
          />
        )}

        {/* TAB 4: APPROVALS & SMART INVOICES (CONSOLIDATED) */}
        {activeTab === 'approvals' && (isDigitalAdmin || canApproveActions || canManageInvoices) && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-zinc-50/40 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Tasdiqlash navbati va AI Smart Nakladnoylar
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Barcha o‘zgarishlar va kirim hujjatlari faqat inson tasdig‘idan so‘ng tranzaksiya bilan bajariladi
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canManageInvoices && (
                  <>
                    <input
                      ref={tabFileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.jpg,.jpeg,.png,.webp,.heic,.pdf"
                      onChange={handleTabInvoicesUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingInvoices}
                      onClick={() => tabFileInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {uploadingInvoices ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingInvoices ? 'Tahlil qilinmoqda...' : 'Nakladnoy yuklash'}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    loadActions();
                    if (canManageInvoices) loadInvoices();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingActions || loadingInvoices ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>
            </div>

            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Kutilayotgan tasdiqlar ({pendingActions.length})
              </h3>
              {pendingActions.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-center text-xs text-zinc-500">
                  Hozircha tasdiq kutilayotgan amal yo‘q.
                </div>
              ) : (
                pendingActions.map((act) => (
                  <ActionApprovalCard
                    key={act.id}
                    action={act}
                    canApprove={canApproveActions}
                    onApproved={() => loadActions()}
                    onRejected={() => loadActions()}
                    onPrintLabels={handleOpenPriceLabelsFromAction}
                  />
                ))
              )}
            </section>

            {canManageInvoices && (
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  AI Smart Nakladnoylar ({invoicesList.length})
                </h3>
                {invoicesList.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-center text-xs text-zinc-500">
                    Hali nakladnoylar yuklanmagan.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {invoicesList.map((inv) => (
                      <SmartInvoiceCard
                        key={inv.id}
                        invoice={inv}
                        canApprove={canApproveActions && canManageInvoices}
                        onUpdated={handleInvoiceUpdated}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                So‘nggi bajarilgan / bekor qilingan amallar ({actionHistory.length})
              </h3>
              {actionHistory.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-center text-xs text-zinc-500">
                  Amallar tarixi bo‘sh.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                        <th className="text-left px-3 py-2 font-semibold">Amal</th>
                        <th className="text-left px-3 py-2 font-semibold">Holat</th>
                        <th className="text-left px-3 py-2 font-semibold">So‘rovchi</th>
                        <th className="text-right px-3 py-2 font-semibold">Vaqt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {actionHistory.map((act) => {
                        const meta = getActionStatusMeta(act.status);
                        return (
                          <tr
                            key={act.id}
                            className="border-b last:border-b-0 border-zinc-100 dark:border-zinc-800/70"
                          >
                            <td className="px-3 py-2">
                              <div className="font-semibold text-zinc-900 dark:text-zinc-100">{act.title}</div>
                              <div className="text-[11px] font-mono text-zinc-400">{act.actionType}</div>
                            </td>
                            <td className={`px-3 py-2 font-semibold whitespace-nowrap ${meta.className}`}>
                              {meta.label}
                            </td>
                            <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                              {act.requestedByName}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                              {new Date(act.createdAt).toLocaleString('uz-UZ', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 5: INSIGHTS, SMART SEARCH, RECONCILE & PRICE MANAGER */}
        {activeTab === 'insights' && isDigitalAdmin && (
          <AiInsightsAndReconcilePanel
            initialSubTab={insightsSubTab}
            onActionPrepared={() => loadActions()}
            onNavigateModule={onNavigateModule}
            onSwitchAiTab={(tab) => setActiveTab(tab)}
          />
        )}

        {/* TAB 5B: SELF-LEARNING KNOWLEDGE CENTER (ADMIN & SUPER_ADMIN ONLY) */}
        {activeTab === 'knowledge' && isDigitalAdmin && (
          <AiKnowledgeCenterPanel onKnowledgeChanged={() => loadActions()} />
        )}

        {/* TAB 6: REPORTS, AUDIT, KNOWLEDGE BASE & SETTINGS (HISTORY) */}
        {activeTab === 'history' && (isDigitalAdmin || canExportReports || canAuditSystem) && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-zinc-50/40 dark:bg-zinc-950">
            {isDigitalAdmin && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Narx O‘zgarishlari Tarixi va Tiklash (Module 24)
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    8 ta filtr bo‘yicha qidirish va eski narxga xavfsiz qaytarish
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInsightsSubTab('price_history');
                    setActiveTab('insights');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  Narx tarixini ochish →
                </button>
              </div>
            )}
            {canExportReports && (
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                        Biznes hisobotlari generatsiyasi
                      </h2>
                      <p className="text-xs text-zinc-500">
                        SSoT bazasidan tuzilgan hisobotlarni CSV, Excel (.xls), JSON yoki Chop etish (HTML) formatida yuklab oling
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={generatingReport}
                      onClick={() => handleGenerateReport(selectedReportType)}
                      className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {generatingReport ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      )}
                      <span>Hisobot yaratish</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {REPORT_TYPES.map((rt) => (
                      <button
                        key={rt.type}
                        type="button"
                        onClick={() => setSelectedReportType(rt.type)}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          selectedReportType === rt.type
                            ? 'border-purple-600 bg-purple-50/70 dark:bg-purple-950/30'
                            : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                        }`}
                      >
                        <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{rt.label}</div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 line-clamp-1">{rt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Saqlangan hisobotlar ({reports.length})
                    </h3>
                    <button
                      type="button"
                      onClick={loadReports}
                      className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Yangilash
                    </button>
                  </div>

                  {reports.length === 0 ? (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-xs text-zinc-500">
                      Hali hisobot yaratilmagan. Yuqoridan kerakli turini tanlab «Hisobot yaratish» tugmasini bosing.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {reports.map((rep) => (
                        <div
                          key={rep.id}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              <FileText className="w-4 h-4 text-purple-600 shrink-0" />
                              <span className="truncate">{rep.title}</span>
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-1">
                              {rep.reportType} · {rep.period} · {rep.rows.length} qator ·{' '}
                              {new Date(rep.createdAt).toLocaleString('uz-UZ')}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 shrink-0">
                            {(['csv', 'xlsx', 'html', 'json'] as const).map((fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                disabled={downloadingKey === `${rep.id}-${fmt}`}
                                onClick={() => handleDownloadReport(rep.id, fmt)}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3 h-3" />
                                <span>{fmt === 'xlsx' ? 'Excel' : fmt === 'html' ? 'Chop etish' : fmt.toUpperCase()}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* AUDIT, KNOWLEDGE BASE & SETTINGS SECTION (INSIDE HISTORY TAB) */}
            {canAuditSystem && (
              <div className="space-y-6 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                    Tizim auditi, SSoT nazorati va Bilimlar bazasi
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Analytics ↔ POS muvofiqligi, ombor anomaliyalari va RAG hujjatlari
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadAuditAndKnowledge}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                <span>Tekshirish</span>
              </button>
            </div>

            {systemHealth?.health && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                  <div className="text-xs font-semibold text-zinc-500">SSoT Bugungi Muvofiqlik</div>
                  <div
                    className={`text-sm font-bold mt-1 ${
                      systemHealth.health.ssotCheck.consistent
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {systemHealth.health.ssotCheck.consistent ? 'MUVOFIQ (MOS)' : 'TAFOVUT ANIQLANDI'}
                  </div>
                  <div className="mt-2 space-y-1 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                    <div>Analytics: {systemHealth.health.ssotCheck.analyticsTodayRevenue.toLocaleString()} so‘m</div>
                    <div>POS Report: {systemHealth.health.ssotCheck.posReportTodayRevenue.toLocaleString()} so‘m</div>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                  <div className="text-xs font-semibold text-zinc-500">Ombor va Katalog</div>
                  <div className="mt-2 space-y-1 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    <div>Manfiy qoldiq: {systemHealth.health.inventoryChecks.negativeStockProducts}</div>
                    <div>Tannarxsiz tovarlar: {systemHealth.health.inventoryChecks.zeroCostActiveProducts}</div>
                    <div>Dublikat shtrix-kod: {systemHealth.health.inventoryChecks.duplicateBarcodesCount}</div>
                    <div>Muddati o‘tgan partiya: {systemHealth.health.inventoryChecks.expiredBatchesWithQty}</div>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                  <div className="text-xs font-semibold text-zinc-500">POS Smena va Xavfsizlik</div>
                  <div className="mt-2 space-y-1 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    <div>Ochiq smenalar: {systemHealth.health.posShiftChecks.openShiftsCount}</div>
                    <div>24 soatdan oshgan smena: {systemHealth.health.posShiftChecks.staleOpenShiftsOver24h}</div>
                    <div>Bloklangan inyeksiyalar: {systemHealth.health.securityChecks.blockedInjectionCount}</div>
                    <div>AI xatolari: {systemHealth.health.securityChecks.recentAiErrorsCount}</div>
                  </div>
                </div>
              </div>
            )}

            {systemHealth?.health?.anomalies && systemHealth.health.anomalies.length > 0 && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Aniqlangan anomaliyalar ({systemHealth.health.anomalies.length})
                </h3>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {systemHealth.health.anomalies.map((an) => (
                    <div key={an.id} className="py-2 flex items-start gap-2.5 text-xs">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          an.severity === 'CRITICAL'
                            ? 'text-red-600'
                            : an.severity === 'WARNING'
                            ? 'text-amber-600'
                            : 'text-blue-600'
                        }`}
                      />
                      <div>
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {an.title} <span className="font-mono text-zinc-400">({an.affectedCount})</span>
                        </div>
                        <div className="text-zinc-600 dark:text-zinc-400 mt-0.5">{an.details}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Knowledge Base Manager */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-purple-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Bilimlar bazasi (Knowledge Base · {knowledgeDocs.length})
                </h3>
              </div>

              <form onSubmit={handleSaveKnowledge} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  value={kbTitle}
                  onChange={(e) => setKbTitle(e.target.value)}
                  placeholder="Hujjat sarlavhasi..."
                  className="sm:col-span-3 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                />
                <select
                  value={kbCategory}
                  onChange={(e) => setKbCategory(e.target.value as AiKnowledgeDocument['category'])}
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                >
                  <option value="POLICY">POLICY</option>
                  <option value="FINANCE">FINANCE</option>
                  <option value="INVENTORY">INVENTORY</option>
                  <option value="POS">POS</option>
                  <option value="MARKETING">MARKETING</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
                <textarea
                  value={kbContent}
                  onChange={(e) => setKbContent(e.target.value)}
                  placeholder="Qoida, formula yoki biznes konteksti matni..."
                  rows={2}
                  className="sm:col-span-4 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                />
                <div className="sm:col-span-4 flex items-center justify-end gap-2">
                  {kbEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setKbEditingId(null);
                        setKbTitle('');
                        setKbContent('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      Bekor qilish
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingKb || !kbTitle.trim() || !kbContent.trim()}
                    className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {kbEditingId ? 'Yangilash' : 'Hujjat qo‘shish'}
                  </button>
                </div>
              </form>

              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {knowledgeDocs.map((doc) => (
                  <div key={doc.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {doc.title}{' '}
                        <span className="font-mono text-[10px] text-zinc-400">· {doc.category}</span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 line-clamp-2">
                        {doc.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setKbEditingId(doc.id);
                          setKbTitle(doc.title);
                          setKbCategory(doc.category);
                          setKbContent(doc.content);
                        }}
                        className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                        title="Tahrirlash"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!doc.isSystem && (
                        <button
                          type="button"
                          onClick={() => handleDeleteKnowledge(doc.id)}
                          className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-red-600 cursor-pointer"
                          title="O‘chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Super Admin Settings & Usage */}
            {canManageSettings && modelConfig && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                      AI Model Konfiguratsiyasi (Super Admin)
                    </h3>
                  </div>
                  {usageSummary && (
                    <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500">
                      <span>So‘rovlar: {usageSummary.totalRequests}</span>
                      <span>·</span>
                      <span>Tokenlar: {usageSummary.totalTokens.toLocaleString()}</span>
                      <span>·</span>
                      <span>O‘rtacha: {usageSummary.avgLatencyMs} ms</span>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSaveConfig} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <label className="block">
                    <span className="block text-[11px] text-zinc-500 mb-1">Asosiy model</span>
                    <input
                      type="text"
                      value={modelConfig.primaryModel}
                      onChange={(e) => setModelConfig({ ...modelConfig, primaryModel: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-zinc-500 mb-1">Zaxira model</span>
                    <input
                      type="text"
                      value={modelConfig.fallbackModel}
                      onChange={(e) => setModelConfig({ ...modelConfig, fallbackModel: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-zinc-500 mb-1">Limit (so‘rov / daq)</span>
                    <input
                      type="number"
                      value={modelConfig.rateLimitPerMinute}
                      onChange={(e) =>
                        setModelConfig({ ...modelConfig, rateLimitPerMinute: Number(e.target.value) || 30 })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono tabular-nums text-xs"
                    />
                  </label>
                  <div className="sm:col-span-3 flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={modelConfig.enableAlgorithmicFallback}
                        onChange={(e) =>
                          setModelConfig({ ...modelConfig, enableAlgorithmicFallback: e.target.checked })
                        }
                      />
                      <span>Algoritmik zaxira (offline fallback) faol</span>
                    </label>
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingConfig ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* AI Audit Logs Table */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                <Activity className="w-4 h-4 text-zinc-500" />
                <span>AI Xavfsizlik va Harakatlar Auditi ({auditLogs.length})</span>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                      <th className="text-left px-3 py-2 font-semibold">Hodisa</th>
                      <th className="text-left px-3 py-2 font-semibold">Xodim</th>
                      <th className="text-left px-3 py-2 font-semibold">Tafsilot</th>
                      <th className="text-right px-3 py-2 font-semibold">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="border-b last:border-b-0 border-zinc-100 dark:border-zinc-800/70"
                      >
                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                          {log.eventType}
                        </td>
                        <td className="px-3 py-2 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                          {log.actorName} ({log.actorRole})
                        </td>
                        <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400 max-w-md truncate">
                          {log.details}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('uz-UZ', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
          </div>
        )}
      </div>

      <PriceLabelPrintModal
        isOpen={isLabelModalOpen}
        onClose={() => setIsLabelModalOpen(false)}
        productsToPrint={labelPrintProducts}
        showToast={showToast}
      />

      <BannerCanvasDesignerModal
        isOpen={isBannerDesignerOpen}
        onClose={() => setIsBannerDesignerOpen(false)}
        showToast={showToast}
        onBannerUploaded={({ url, title, subtitle, discountLabel, buttonText }) => {
          void handleSendMessage(
            `Mana shu tayyor rasm bilan reklama banner yarat: sarlavha "${title}", rasm "${url}", chegirma "${discountLabel}", tavsif "${subtitle}", tugma "${buttonText}", holati INACTIVE`
          );
        }}
      />

      <PosProductBarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        onProductScanned={(product) => {
          setScannedProduct(product);
          setIsBarcodeScannerOpen(false);
          showToast(`Skanerlandi: ${product.name_uz || product.nameUz}`, 'success');
          return { success: true };
        }}
        notify={(msg, type) =>
          showToast(msg, type === 'error' ? 'warning' : type || 'info')
        }
      />
    </div>
  );
};
