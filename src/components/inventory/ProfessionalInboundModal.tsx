import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Package,
  Barcode,
  Camera,
  Calendar,
  AlertTriangle,
  FileText,
  Printer,
  TrendingUp,
  Search,
  Plus,
  Filter,
  CheckCircle2,
  Clock,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  Layers,
  History,
  Tag,
  Check,
  X,
  ChevronRight,
  Sparkles,
  QrCode,
  Upload,
  RefreshCw,
  Trash2,
  Edit2,
  Eye,
  Undo2,
  ArrowRightLeft,
  ShieldAlert,
  Building2,
  ListPlus,
  Sliders,
  Truck,
  Image as ImageIcon,
  ExternalLink,
} from 'lucide-react';
import {
  Product,
  ProductVariant,
  InboundReceipt,
  ProductBatch,
  InboundReceiptItem,
  Supplier,
  ReorderRecommendationItem,
  BranchStockTransfer,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  InboundPaymentStatus,
  UniversalPaymentCategory,
  SupplierPaymentSource,
  AccountingPaymentMethod,
} from '../../types';
import { db } from '../../services/database';
import { quickAccessService, WaybillOcrResult, WaybillOcrItem } from '../../services/quickAccessService';
import { productService } from '../../services/productService';
import { productImageService } from '../../services/productImageService';
import { optimizeImageForOcr } from '../../utils/imageOptimizer';
import {
  extractWeightFromProductName,
  calculateStandardSalePrice,
  calculateSaharSalePrice,
  calculateChainDiscounts,
  SAHAR_PAYMENT_CODES,
  normalizePaymentMark,
  extractPackagingPattern,
  isPackagedBeverage,
} from '../../utils/saharWeightAndPricing';
import { PriceLabelModal } from './PriceLabelModal';
import { UniversalBarcodeScannerModal } from '../common/UniversalBarcodeScannerModal';
import { SmartProductScannerModal } from './SmartProductScannerModal';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { InboundLauncherHub } from './InboundLauncherHub';
import { ManualCatalogInboundView } from './ManualCatalogInboundView';

export type InboundViewTab = 'hub' | 'barcode' | 'manual' | 'ocr' | 'history' | 'reorder' | 'transfer' | 'purchase_orders' | 'pdf_upload';

interface ProfessionalInboundModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onSuccess?: () => void;
  initialMethod?: InboundViewTab;
}

export const ProfessionalInboundModal: React.FC<ProfessionalInboundModalProps> = ({
  isOpen,
  onClose,
  showToast,
  onSuccess,
  initialMethod = 'hub',
}) => {
  // Main view navigation (Default: 'hub' Launcher Hub)
  const [activeTab, setActiveTab] = useState<InboundViewTab>(initialMethod);

  // Sync activeTab when initialMethod changes or modal opens
  useEffect(() => {
    setActiveTab(initialMethod);
  }, [initialMethod, isOpen]);

  // Common database entities
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [reorders, setReorders] = useState<ReorderRecommendationItem[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(false);

  // Purchase Order State
  const [poFilter, setPoFilter] = useState<string>('ALL');
  const [showNewPoModal, setShowNewPoModal] = useState<boolean>(false);
  const [newPoSupplierId, setNewPoSupplierId] = useState<string>('');
  const [newPoDeliveryDate, setNewPoDeliveryDate] = useState<string>('');
  const [newPoNotes, setNewPoNotes] = useState<string>('');
  const [newPoItems, setNewPoItems] = useState<{
    productId: string;
    productName: string;
    barcode?: string;
    expectedQuantity: number;
    unitCostPrice: number;
    totalCost: number;
    unit?: string;
  }[]>([]);
  const [isReceivingPoId, setIsReceivingPoId] = useState<string | null>(null);

  // Print Label Modal State
  const [printProduct, setPrintProduct] = useState<Product | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Receipt Details & Reversal Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<InboundReceipt | null>(null);
  const [isReversalModalOpen, setIsReversalModalOpen] = useState(false);
  const [reversalReason, setReversalReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  // -------------------------------------------------------------
  // TAB 1: SHTRIX-KOD STATE
  // -------------------------------------------------------------
  const [barcodeQuery, setBarcodeQuery] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [barcodeQty, setBarcodeQty] = useState<number | ''>(10);
  const [barcodeCostPrice, setBarcodeCostPrice] = useState<number | ''>('');
  const [barcodeSalePrice, setBarcodeSalePrice] = useState<number | ''>('');
  const [barcodeExpiryDate, setBarcodeExpiryDate] = useState(
    new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10)
  );
  const [barcodeArrivalDate, setBarcodeArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [barcodeSupplier, setBarcodeSupplier] = useState('');
  const [barcodeBranch, setBarcodeBranch] = useState('Bosh do‘kon');
  const [isBatchScanMode, setIsBatchScanMode] = useState(false);
  const [batchScanCart, setBatchScanCart] = useState<InboundReceiptItem[]>([]);
  const [isSavingBarcode, setIsSavingBarcode] = useState(false);

  // Variant & Scanner States
  const [matchedVariant, setMatchedVariant] = useState<ProductVariant | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [isAddingNewVariant, setIsAddingNewVariant] = useState<boolean>(false);
  const [newVariantName, setNewVariantName] = useState<string>('');
  const [barcodeDuplicateWarning, setBarcodeDuplicateWarning] = useState<string | null>(null);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState<boolean>(false);
  const [isSmartScannerOpen, setIsSmartScannerOpen] = useState<boolean>(false);

  // If scanned barcode not found -> Quick New Product state
  const [isNewBarcodeProduct, setIsNewBarcodeProduct] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('Snack va Tez Tayyor');
  const [newProdUnit, setNewProdUnit] = useState('dona');
  const [newProdMinStock, setNewProdMinStock] = useState<number>(5);

  // -------------------------------------------------------------
  // TAB 2: QO'LDA KIRITISH (MANUAL MULTI-ITEM INBOUND) STATE
  // -------------------------------------------------------------
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  const [manualSelectedSupplier, setManualSelectedSupplier] = useState('');
  const [manualInvoiceNumber, setManualInvoiceNumber] = useState('');
  const [manualArrivalDate, setManualArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [manualBranch, setManualBranch] = useState('Bosh do‘kon');
  const [manualItems, setManualItems] = useState<InboundReceiptItem[]>([]);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [showSupplierCreateModal, setShowSupplierCreateModal] = useState(false);
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('+998 ');
  const [newSupInn, setNewSupInn] = useState('');

  // Financial & Debt Management States for Manual Inbound (Requirement 5)
  const [manualPaymentStatus, setManualPaymentStatus] = useState<InboundPaymentStatus>('PAID');
  const [manualPaymentMethod, setManualPaymentMethod] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [manualPaymentSource, setManualPaymentSource] = useState<SupplierPaymentSource>('TODAY_CASH');
  const [manualPaidAmount, setManualPaidAmount] = useState<number | ''>('');
  const [manualDueDate, setManualDueDate] = useState<string>('');
  const [manualPaymentNotes, setManualPaymentNotes] = useState<string>('');
  const [manualIsMixedPayment, setManualIsMixedPayment] = useState<boolean>(false);
  const [manualCashPortion, setManualCashPortion] = useState<number | ''>('');
  const [manualBankPortion, setManualBankPortion] = useState<number | ''>('');

  // Financial & Debt Management States for OCR Inbound (Requirement 5)
  const [ocrPaymentStatus, setOcrPaymentStatus] = useState<InboundPaymentStatus>('PAID');
  const [ocrPaymentMethod, setOcrPaymentMethod] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [ocrPaymentSource, setOcrPaymentSource] = useState<SupplierPaymentSource>('TODAY_CASH');
  const [ocrPaidAmount, setOcrPaidAmount] = useState<number | ''>('');
  const [ocrDueDate, setOcrDueDate] = useState<string>('');
  const [ocrPaymentNotes, setOcrPaymentNotes] = useState<string>('');
  const [ocrIsMixedPayment, setOcrIsMixedPayment] = useState<boolean>(false);
  const [ocrCashPortion, setOcrCashPortion] = useState<number | ''>('');
  const [ocrBankPortion, setOcrBankPortion] = useState<number | ''>('');

  // SAHAR 5-Method Settlement Dialog (Section 2, 3, 4)
  const [showPaymentSettlementModal, setShowPaymentSettlementModal] = useState<boolean>(false);
  const [settleKasAmount, setSettleKasAmount] = useState<number | ''>('');
  const [settleKlikAmount, setSettleKlikAmount] = useState<number | ''>('');
  const [settlePerAmount, setSettlePerAmount] = useState<number | ''>('');
  const [settleUyAmount, setSettleUyAmount] = useState<number | ''>('');
  const [settleQarzAmount, setSettleQarzAmount] = useState<number | ''>('');
  const [settleNotes, setSettleNotes] = useState<string>('');

  // -------------------------------------------------------------
  // TAB 3: NAKLADNOY OCR STATE & 0-100% SMOOTH LIFECYCLE
  // -------------------------------------------------------------
  const [isAnalyzingOcr, setIsAnalyzingOcr] = useState(false);
  const [ocrProgressStep, setOcrProgressStep] = useState<string>('');
  const [ocrCompressStats, setOcrCompressStats] = useState<{ orig: number; opt: number; ratio: string } | null>(null);
  const ocrAbortControllerRef = useRef<AbortController | null>(null);
  const [ocrResult, setOcrResult] = useState<WaybillOcrResult | null>(null);
  const [showOcrVerifyModal, setShowOcrVerifyModal] = useState(false);
  const [ocrFilePreview, setOcrFilePreview] = useState<string | null>(null);
  const [isSavingOcr, setIsSavingOcr] = useState(false);
  const [ocrSelectedBranch, setOcrSelectedBranch] = useState('Bosh do‘kon');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Smooth OCR Progress Engine State
  const [ocrProgress, setOcrProgress] = useState<{
    percent: number;
    stageTitle: string;
    stageSubtitle: string;
    status: 'idle' | 'running' | 'success' | 'error';
    elapsedSeconds: number;
    errorMessage?: string;
  }>({
    percent: 0,
    stageTitle: '',
    stageSubtitle: '',
    status: 'idle',
    elapsedSeconds: 0,
  });
  const ocrProgressTimerRef = useRef<any>(null);
  const ocrElapsedTimerRef = useRef<any>(null);
  const lastUploadedFileRef = useRef<File | null>(null);

  const stopOcrTimers = () => {
    if (ocrProgressTimerRef.current) {
      clearInterval(ocrProgressTimerRef.current);
      ocrProgressTimerRef.current = null;
    }
    if (ocrElapsedTimerRef.current) {
      clearInterval(ocrElapsedTimerRef.current);
      ocrElapsedTimerRef.current = null;
    }
  };

  const cancelOcrAnalysis = () => {
    stopOcrTimers();
    if (ocrAbortControllerRef.current) {
      ocrAbortControllerRef.current.abort();
      ocrAbortControllerRef.current = null;
    }
    setIsAnalyzingOcr(false);
    setOcrProgress({
      percent: 0,
      stageTitle: '',
      stageSubtitle: '',
      status: 'idle',
      elapsedSeconds: 0,
    });
    setOcrProgressStep('');
    showToast('AI OCR tahlili bekor qilindi', 'info');
  };

  // -------------------------------------------------------------
  // TAB 3b: IMAGE FINDING & VERIFICATION STATE (Auto-search, 3-5 candidates & admin approval)
  // -------------------------------------------------------------
  interface InboundItemImageCandidate {
    id: string;
    imageUrl: string;
    sourceUrl: string;
    sourceDomain: string;
    title: string;
    width: number;
    height: number;
    confidence: number;
    suggestionId?: string;
    scoreBreakdown?: any;
  }

  interface InboundItemImageState {
    status: 'idle' | 'searching' | 'found' | 'approved' | 'rejected' | 'not_found' | 'error';
    currentImage?: string;
    candidates: InboundItemImageCandidate[];
    selectedCandidateIndex: number;
    approvedImageUrl?: string;
    errorMessage?: string;
  }

  const [itemImageStates, setItemImageStates] = useState<Record<string, InboundItemImageState>>({});

  // Confirmation modal state ("HA, QO'YISH" confirmation) (Requirement 17, 18, 19)
  const [imageConfirmModal, setImageConfirmModal] = useState<{
    itemId: string;
    productId?: string;
    productName: string;
    barcode?: string;
    candidate: InboundItemImageCandidate;
    candidatesList: InboundItemImageCandidate[];
    isApproving: boolean;
    approvalStep: 'idle' | 'downloading' | 'validating' | 'saving' | 'success' | 'error';
    errorMessage?: string;
  } | null>(null);

  const manualImageInputRef = useRef<HTMLInputElement | null>(null);
  const [manualUploadTargetKey, setManualUploadTargetKey] = useState<string | null>(null);

  const triggerItemImageSearch = async (it: WaybillOcrItem, itemKey: string, customQuery?: string) => {
    setItemImageStates((prev) => ({
      ...prev,
      [itemKey]: {
        status: 'searching',
        candidates: [],
        selectedCandidateIndex: 0,
      },
    }));

    try {
      const res = await productImageService.searchImagesByQuery({
        name: customQuery || it.productName,
        barcode: it.barcode,
        brand: it.brand,
        weightVolume: it.weightVolume,
        productId: it.productId,
        customQuery,
      });

      if (res.success && res.candidates && res.candidates.length > 0) {
        setItemImageStates((prev) => ({
          ...prev,
          [itemKey]: {
            status: 'found',
            candidates: res.candidates.map((c: any, i: number) => ({
              id: c.id || `cand-${i}`,
              imageUrl: c.imageUrl,
              sourceUrl: c.sourceUrl || c.imageUrl,
              sourceDomain: c.sourceDomain || 'internet',
              title: c.title || it.productName,
              width: c.width || 1200,
              height: c.height || 1200,
              confidence: c.confidence || c.relevanceScore || 90,
              suggestionId: c.suggestionId || c.id,
              scoreBreakdown: c.scoreBreakdown,
            })),
            selectedCandidateIndex: 0,
          },
        }));
      } else {
        setItemImageStates((prev) => ({
          ...prev,
          [itemKey]: {
            status: 'not_found',
            candidates: [],
            selectedCandidateIndex: 0,
            errorMessage: res.message || 'Mos rasm topilmadi',
          },
        }));
      }
    } catch (err: any) {
      setItemImageStates((prev) => ({
        ...prev,
        [itemKey]: {
          status: 'error',
          candidates: [],
          selectedCandidateIndex: 0,
          errorMessage: err.message || 'Rasm qidirishda xatolik',
        },
      }));
    }
  };

  const openImageConfirmation = (it: WaybillOcrItem, candidate: InboundItemImageCandidate, itemKey: string) => {
    const list = itemImageStates[itemKey]?.candidates || [candidate];
    setImageConfirmModal({
      itemId: itemKey,
      productId: it.productId,
      productName: it.productName,
      barcode: it.barcode,
      candidate,
      candidatesList: list,
      isApproving: false,
      approvalStep: 'idle',
      errorMessage: undefined,
    });
  };

  const handleCycleModalCandidate = () => {
    if (!imageConfirmModal || !imageConfirmModal.candidatesList || imageConfirmModal.candidatesList.length <= 1) return;
    const currentIdx = imageConfirmModal.candidatesList.findIndex((c) => c.imageUrl === imageConfirmModal.candidate.imageUrl);
    const nextIdx = (currentIdx + 1) % imageConfirmModal.candidatesList.length;
    const nextCandidate = imageConfirmModal.candidatesList[nextIdx];
    setImageConfirmModal((prev) =>
      prev
        ? {
            ...prev,
            candidate: nextCandidate,
            isApproving: false,
            approvalStep: 'idle',
            errorMessage: undefined,
          }
        : null
    );
  };

  const handleExecuteImageApproval = async () => {
    if (!imageConfirmModal) return;
    const { itemId, productId, candidate, productName, candidatesList } = imageConfirmModal;

    setImageConfirmModal((prev) =>
      prev ? { ...prev, isApproving: true, approvalStep: 'downloading', errorMessage: undefined } : null
    );

    try {
      // Step 1: Downloading external bytes
      await new Promise((r) => setTimeout(r, 180));
      setImageConfirmModal((prev) => (prev ? { ...prev, approvalStep: 'validating' } : null));

      // Build full candidate list for backend automatic fallback
      const fallbackCandidates = (candidatesList || [candidate]).map((c) => ({
        imageUrl: c.imageUrl,
        title: c.title || productName,
      }));

      let finalImageUrl = candidate.imageUrl;

      if (productId) {
        setImageConfirmModal((prev) => (prev ? { ...prev, approvalStep: 'saving' } : null));
        const res = await productImageService.approveImage(productId, {
          suggestionId: candidate.suggestionId,
          imageUrl: candidate.imageUrl,
          candidates: fallbackCandidates,
          overwriteExisting: true,
        });
        if (res.success && res.product?.image) {
          finalImageUrl = res.product.image;
        }
      } else {
        setImageConfirmModal((prev) => (prev ? { ...prev, approvalStep: 'saving' } : null));
        const res = await productImageService.downloadAndOptimize({
          imageUrl: candidate.imageUrl,
          title: productName,
          candidates: fallbackCandidates,
        });
        if (res.success && res.imageUrl) {
          finalImageUrl = res.imageUrl;
        }
      }

      // Step 4: Success confirmation
      setImageConfirmModal((prev) => (prev ? { ...prev, approvalStep: 'success' } : null));
      await new Promise((r) => setTimeout(r, 450));

      setOcrResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((it, idx) => {
            const key = it.id || `item-${idx}`;
            if (key === itemId) {
              return {
                ...it,
                productImage: finalImageUrl,
                selectedImageUrl: finalImageUrl,
                imageVerificationStatus: 'ADMIN_APPROVED',
                imageConfidence: candidate.confidence,
              };
            }
            return it;
          }),
        };
      });

      setItemImageStates((prev) => ({
        ...prev,
        [itemId]: {
          ...prev[itemId],
          status: 'approved',
          approvedImageUrl: finalImageUrl,
          currentImage: finalImageUrl,
        },
      }));

      productService.fetchProductsFromServer().then((prods) => setProducts(prods)).catch(() => {});

      showToast(`✅ "${productName}" rasmi muvaffaqiyatli biriktirildi!`, 'success');
      setImageConfirmModal(null);
    } catch (err: any) {
      console.error('[Image Approval Execution Error]', err);
      setImageConfirmModal((prev) =>
        prev
          ? {
              ...prev,
              isApproving: false,
              approvalStep: 'error',
              errorMessage: err.message || 'Rasm yuklab olinmadi. Qayta urinib ko‘ring.',
            }
          : null
      );
    }
  };

  const handleRejectItemImage = (itemKey: string) => {
    setItemImageStates((prev) => {
      const cur = prev[itemKey];
      if (!cur) return prev;
      if (cur.candidates.length > 1 && cur.selectedCandidateIndex < cur.candidates.length - 1) {
        return {
          ...prev,
          [itemKey]: {
            ...cur,
            selectedCandidateIndex: cur.selectedCandidateIndex + 1,
          },
        };
      }
      return {
        ...prev,
        [itemKey]: {
          ...cur,
          status: 'rejected',
        },
      };
    });
    showToast('Nomzod rasm rad etildi', 'info');
  };

  const handlePromptCustomImageSearch = (it: WaybillOcrItem, itemKey: string) => {
    const query = window.prompt(
      'Mahsulot rasmini qidirish uchun so‘rovni kiriting (masalan: Fanta Orange 0.5L PET bottle):',
      it.barcode ? `${it.barcode} ${it.productName}` : it.productName
    );
    if (query && query.trim()) {
      triggerItemImageSearch(it, itemKey, query.trim());
    }
  };

  const handleTriggerManualUpload = (itemKey: string) => {
    setManualUploadTargetKey(itemKey);
    if (manualImageInputRef.current) {
      manualImageInputRef.current.click();
    }
  };

  const handleManualImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !manualUploadTargetKey) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      const targetItem = ocrResult?.items.find((x, idx) => (x.id || `item-${idx}`) === manualUploadTargetKey);

      try {
        const res = await productImageService.downloadAndOptimize({
          imageUrl: base64,
          productId: targetItem?.productId,
          title: targetItem?.productName || 'Mahsulot',
        });

        if (res.success && res.imageUrl) {
          setItemImageStates((prev) => ({
            ...prev,
            [manualUploadTargetKey]: {
              status: 'approved',
              approvedImageUrl: res.imageUrl,
              currentImage: res.imageUrl,
              candidates: [],
              selectedCandidateIndex: 0,
            },
          }));

          setOcrResult((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((x, idx) => {
                const key = x.id || `item-${idx}`;
                if (key === manualUploadTargetKey) {
                  return {
                    ...x,
                    productImage: res.imageUrl,
                    selectedImageUrl: res.imageUrl,
                    imageVerificationStatus: 'ADMIN_APPROVED',
                    imageConfidence: 100,
                  };
                }
                return x;
              }),
            };
          });

          showToast('✅ Rasm muvaffaqiyatli yuklandi va biriktirildi!', 'success');
        }
      } catch (uploadErr: any) {
        showToast('Rasm yuklashda xatolik: ' + uploadErr.message, 'error');
      } finally {
        if (manualImageInputRef.current) {
          manualImageInputRef.current.value = '';
        }
        setManualUploadTargetKey(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Automatically handle images for items in OCR result:
  // Requirement 4: If product is existing in SAHAR.UZ database:
  // ❌ do not search for new image
  // ❌ do not replace existing image
  // ✅ preserve existing product image
  // Requirement 5: ONLY for new products (not in database) search for real product images!
  useEffect(() => {
    if (!showOcrVerifyModal || !ocrResult || !ocrResult.items || ocrResult.items.length === 0) return;

    ocrResult.items.forEach((it, idx) => {
      const itemKey = it.id || `item-${idx}`;
      const currentState = itemImageStates[itemKey];
      if (currentState && currentState.status !== 'idle') return;

      const dbProd = it.productId
        ? products.find((p) => p.id === it.productId)
        : it.barcode
        ? products.find((p) => p.barcode === it.barcode)
        : null;

      const isExistingProduct = Boolean(dbProd || it.productId || it.isMatched);

      if (isExistingProduct) {
        // MAVJUD MAHSULOT: rasmni o‘zgartirmang, mavjud rasmni saqlang!
        const existingImg = dbProd?.image || it.productImage || '';
        setItemImageStates((prev) => ({
          ...prev,
          [itemKey]: {
            status: 'approved',
            currentImage: existingImg,
            approvedImageUrl: existingImg,
            candidates: [],
            selectedCandidateIndex: 0,
          },
        }));
      } else {
        // YANGI MAHSULOT: Faqat yangi mahsulot uchun internetdan real rasm qidiring
        triggerItemImageSearch(it, itemKey);
      }
    });
  }, [showOcrVerifyModal, ocrResult, products]);

  // -------------------------------------------------------------
  // TAB 4: FILIALLARARO KO'CHIRISH (STOCK TRANSFER) STATE
  // -------------------------------------------------------------
  const availableBranches = db.getBranches();
  const [transferProductId, setTransferProductId] = useState('');
  const [transferFromBranch, setTransferFromBranch] = useState(availableBranches[0]?.name || 'Bosh do‘kon (Chirchiq)');
  const [transferToBranch, setTransferToBranch] = useState(availableBranches[1]?.name || availableBranches[0]?.name || 'Bosh do‘kon (Chirchiq)');
  const [transferQuantity, setTransferQuantity] = useState<number | ''>(5);
  const [transferReason, setTransferReason] = useState('Filialda tovar tugab qoldi');
  const [isTransferring, setIsTransferring] = useState(false);

  // Load all necessary data when opened
  const refreshData = async () => {
    setLoading(true);
    try {
      const allProds = await productService.fetchProductsFromServer();
      setProducts(allProds);

      const [sups, rcs, recs, posRes] = await Promise.all([
        quickAccessService.getSuppliers(),
        quickAccessService.getInboundReceipts(),
        quickAccessService.getReorderRecommendations(),
        quickAccessService.getPurchaseOrders(),
      ]);

      setSuppliers(sups || []);
      setReceipts(rcs || []);
      setReorders(recs || []);
      setPurchaseOrders(posRes?.purchaseOrders || []);
    } catch (err: any) {
      console.error('Error loading inventory data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshData();
    }
  }, [isOpen]);

  // Synchronize initialMethod prop
  useEffect(() => {
    if (initialMethod) {
      setActiveTab(initialMethod);
    }
  }, [initialMethod]);

  // =============================================================
  // BARCODE LOOKUP HANDLER (WITH RECURSIVE VARIANT SUPPORT)
  // =============================================================
  const handleBarcodeChange = (val: string) => {
    const clean = val.trim();
    setBarcodeQuery(clean);
    setIsAddingNewVariant(false);
    setNewVariantName('');

    if (!clean) {
      setMatchedProduct(null);
      setMatchedVariant(null);
      setSelectedVariantId('');
      setIsNewBarcodeProduct(false);
      setBarcodeDuplicateWarning(null);
      return;
    }

    // 1. Recursive lookup through products and all variants in database
    const match = db.findProductAndVariantByBarcode(clean);
    if (match) {
      setMatchedProduct(match.product);
      setMatchedVariant(match.variant || null);
      setSelectedVariantId(match.variant?.id || '');
      setIsNewBarcodeProduct(false);
      setBarcodeDuplicateWarning(null);

      const targetPrice = match.variant ? match.variant.price : match.product.price;
      const targetCost = match.variant
        ? match.variant.costPrice
        : (match.product.last_purchase_cost ?? match.product.lastPurchaseCost ?? match.product.cost_price ?? match.product.costPrice);

      setBarcodeCostPrice(targetCost || '');
      setBarcodeSalePrice(targetPrice || '');
      if (match.variant?.expiryDate) {
        setBarcodeExpiryDate(match.variant.expiryDate);
      }
      if (match.product.supplier_name && !barcodeSupplier) {
        setBarcodeSupplier(match.product.supplier_name);
      }
      return;
    }

    // 2. Direct fallback search in current modal state products
    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.trim() === clean) ||
        (p.sku && p.sku.trim().toLowerCase() === clean.toLowerCase())
    );

    if (found) {
      setMatchedProduct(found);
      setMatchedVariant(null);
      setSelectedVariantId('');
      setIsNewBarcodeProduct(false);
      setBarcodeDuplicateWarning(null);
      const prodCost = found.last_purchase_cost ?? found.lastPurchaseCost ?? found.cost_price ?? found.costPrice;
      setBarcodeCostPrice(prodCost || '');
      setBarcodeSalePrice(found.price || '');
      if (found.supplier_name && !barcodeSupplier) {
        setBarcodeSupplier(found.supplier_name);
      }
    } else {
      setMatchedProduct(null);
      setMatchedVariant(null);
      setSelectedVariantId('');

      // Check for duplicate barcode collisions
      const dup = db.checkProductDuplicate(clean);
      if (dup.isDuplicate) {
        setBarcodeDuplicateWarning(dup.message);
      } else {
        setBarcodeDuplicateWarning(null);
      }

      // If valid barcode length (at least 4 digits), prompt to create new product / variant
      if (clean.length >= 4) {
        setIsNewBarcodeProduct(true);
        if (!newProdName) {
          setNewProdName(`Yangi tovar (${clean})`);
        }
      } else {
        setIsNewBarcodeProduct(false);
      }
    }
  };

  const handleSelectVariant = (variant: ProductVariant) => {
    setMatchedVariant(variant);
    setSelectedVariantId(variant.id);
    if (variant.barcode) {
      setBarcodeQuery(variant.barcode);
    }
    setBarcodeCostPrice(variant.costPrice || 0);
    setBarcodeSalePrice(variant.price || 0);
    if (variant.expiryDate) {
      setBarcodeExpiryDate(variant.expiryDate);
    }
  };

  // Generate EAN-13 Barcode
  const handleGenerateBarcode = async () => {
    try {
      const res = await quickAccessService.generateBarcode();
      if (res.success && res.barcode) {
        handleBarcodeChange(res.barcode);
        showToast(`Yangi EAN-13 shtrix-kod yaratildi: ${res.barcode}`, 'success');
      }
    } catch (err: any) {
      showToast('Shtrix-kod yaratishda xatolik', 'error');
    }
  };

  // Save Single Barcode Inbound
  const handleSaveBarcodeInbound = async () => {
    if (!barcodeQuery) {
      showToast('Shtrix-kodni kiriting yoki skaner qiling', 'error');
      return;
    }

    if (barcodeDuplicateWarning) {
      showToast(`Shtrix-kod xatosi: ${barcodeDuplicateWarning}`, 'error');
      return;
    }

    const qty = Number(barcodeQty);
    if (!qty || qty <= 0) {
      showToast('Kelgan miqdorni to‘g‘ri kiriting (0 dan katta)', 'error');
      return;
    }

    const cost = Number(barcodeCostPrice) || 0;
    const price = Number(barcodeSalePrice) || Math.round(cost * 1.25);

    let targetName = '';
    let isNew = false;
    let targetProdId: string | undefined = undefined;

    if (matchedProduct) {
      targetName = matchedProduct.name_uz || matchedProduct.nameUz || 'Tovar';
      targetProdId = matchedProduct.id;
    } else {
      isNew = true;
      targetName = newProdName.trim() || `Mahsulot (${barcodeQuery})`;
    }

    // Determine variant details if present
    const variantId = matchedVariant?.id;
    const variantName = matchedVariant
      ? matchedVariant.variantName
      : isAddingNewVariant && newVariantName.trim()
      ? newVariantName.trim()
      : undefined;
    const sku = matchedVariant?.sku;

    const item: InboundReceiptItem = {
      productId: targetProdId,
      productName: targetName,
      barcode: barcodeQuery,
      category: isNew ? newProdCategory : matchedProduct?.category_id,
      unit: isNew ? newProdUnit : matchedProduct?.unit,
      quantity: qty,
      costPrice: cost,
      salePrice: price,
      expiryDate: barcodeExpiryDate,
      isNewProduct: isNew,
      variantId,
      variantName,
      sku,
    };

    if (isBatchScanMode) {
      // In batch scan mode, add to staging cart
      const existingIdx = batchScanCart.findIndex((x) => x.barcode === barcodeQuery);
      if (existingIdx >= 0) {
        const updated = [...batchScanCart];
        updated[existingIdx].quantity += qty;
        setBatchScanCart(updated);
        showToast(`${targetName} ${variantName ? `(${variantName})` : ''} partiyaga qo‘shildi (+${qty} dona)`, 'info');
      } else {
        setBatchScanCart([...batchScanCart, item]);
        showToast(`${targetName} ${variantName ? `(${variantName})` : ''} partiyaga kiritildi`, 'success');
      }
      // Reset inputs for next scan
      setBarcodeQuery('');
      setMatchedProduct(null);
      setMatchedVariant(null);
      setSelectedVariantId('');
      setIsAddingNewVariant(false);
      setNewVariantName('');
      setIsNewBarcodeProduct(false);
      setNewProdName('');
      return;
    }

    // Direct single save
    setIsSavingBarcode(true);
    try {
      const res = await quickAccessService.recordInbound({
        type: 'barcode',
        arrivalDate: barcodeArrivalDate,
        branch: barcodeBranch,
        supplier: barcodeSupplier || 'Tezkor shtrix-kod kirimi',
        items: [item],
        idempotencyKey: `rec-bc-${barcodeQuery}-${Date.now()}`,
      });

      if (res.success) {
        showToast(`✅ Tovar kirimi muvaffaqiyatli saqlandi! Partiya va qoldiq yangilandi.`, 'success');
        setBarcodeQuery('');
        setMatchedProduct(null);
        setMatchedVariant(null);
        setSelectedVariantId('');
        setIsAddingNewVariant(false);
        setNewVariantName('');
        setIsNewBarcodeProduct(false);
        refreshData();
        onSuccess?.();
      } else {
        showToast(res.error || 'Saqlashda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast('Kirimni saqlashda xatolik: ' + err.message, 'error');
    } finally {
      setIsSavingBarcode(false);
    }
  };

  // Submit Entire Batch Scan Cart
  const handleConfirmBatchCart = async () => {
    if (batchScanCart.length === 0) {
      showToast('Skanerlangan tovarlar savatchasi bo‘sh', 'error');
      return;
    }

    setIsSavingBarcode(true);
    try {
      const res = await quickAccessService.recordInbound({
        type: 'barcode',
        arrivalDate: barcodeArrivalDate,
        branch: barcodeBranch,
        supplier: barcodeSupplier || 'Partiyaviy skanerlash',
        items: batchScanCart,
        idempotencyKey: `rec-batch-${Date.now()}`,
      });

      if (res.success) {
        showToast(
          `✅ Jami ${batchScanCart.length} xil (${res.receipt?.totalItemsCount || 0} dona) tovar omborga qabul qilindi!`,
          'success'
        );
        setBatchScanCart([]);
        refreshData();
        onSuccess?.();
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsSavingBarcode(false);
    }
  };

  // =============================================================
  // TAB 2: MANUAL MULTI-ITEM INBOUND
  // =============================================================
  const filteredProductsForManual = useMemo(() => {
    if (!manualSearchQuery.trim()) return [];
    const q = manualSearchQuery.trim();
    return products
      .filter((p) => matchesProductSearch(p, q))
      .slice(0, 8);
  }, [products, manualSearchQuery]);

  const handleAddProductToManualTable = (product: Product) => {
    // Check if already in table
    const exists = manualItems.some((it) => it.productId === product.id);
    if (exists) {
      showToast(`${product.name_uz || 'Mahsulot'} allaqachon ro‘yxatga qo‘shilgan`, 'info');
      return;
    }

    const cost = product.last_purchase_cost ?? product.lastPurchaseCost ?? product.cost_price ?? product.costPrice ?? 0;
    const price = product.price || 0;

    const newItem: InboundReceiptItem = {
      productId: product.id,
      productName: product.name_uz || product.nameUz || 'Tovar',
      barcode: product.barcode,
      category: product.category_id,
      unit: product.unit || 'dona',
      quantity: 10,
      costPrice: cost,
      salePrice: price,
      totalPurchaseAmount: Math.round(10 * cost),
      expiryDate: new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10),
      isNewProduct: false,
    };

    setManualItems([...manualItems, newItem]);
    setManualSearchQuery('');
  };

  const handleAddNewCustomRowToManualTable = () => {
    const newItem: InboundReceiptItem = {
      productId: undefined,
      productName: 'Yangi mahsulot',
      barcode: '',
      category: 'cat-kundalik',
      unit: 'dona',
      quantity: 10,
      costPrice: 0,
      salePrice: 0,
      totalPurchaseAmount: 0,
      expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
      isNewProduct: true,
    };
    setManualItems([...manualItems, newItem]);
  };

  const handleSaveManualInbound = async () => {
    if (manualItems.length === 0) {
      showToast('Kirim ro‘yxatiga kamida 1 ta mahsulot qo‘shing', 'error');
      return;
    }

    // Protection against duplicate acceptance (Requirement 8)
    if (manualInvoiceNumber && manualSelectedSupplier) {
      const normInv = manualInvoiceNumber.trim().toLowerCase();
      const normSup = manualSelectedSupplier.trim().toLowerCase();
      const normDate = manualArrivalDate.trim();
      const dup = receipts.find(
        (r) =>
          r.status !== 'REVERSED' &&
          r.invoiceNumber &&
          r.invoiceNumber.trim().toLowerCase() === normInv &&
          r.supplier &&
          r.supplier.trim().toLowerCase() === normSup &&
          r.arrivalDate &&
          r.arrivalDate.trim() === normDate
      );
      if (dup) {
        showToast(
          `Ushbu nakladnoy allaqachon qabul qilingan! Ta’minotchi: "${manualSelectedSupplier}", № "${manualInvoiceNumber}", Sana: "${normDate}"`,
          'error'
        );
        return;
      }
    }

    // Validate
    for (let i = 0; i < manualItems.length; i++) {
      const it = manualItems[i];
      if (!it.productName.trim()) {
        showToast(`${i + 1}-qatordagi tovar nomi kiritilmagan`, 'error');
        return;
      }
      if (!it.quantity || it.quantity <= 0) {
        showToast(`${it.productName} uchun kelgan miqdor 0 dan katta bo‘lishi kerak`, 'error');
        return;
      }
    }

    const totalCost = manualItems.reduce((sum, it) => sum + (it.quantity || 0) * (it.costPrice || 0), 0);
    let finalPaidAmount = 0;
    let splitPayments: any[] | undefined = undefined;

    if (manualIsMixedPayment) {
      const cPort = Number(manualCashPortion) || 0;
      const bPort = Number(manualBankPortion) || 0;
      finalPaidAmount = cPort + bPort;
      splitPayments = [];
      if (cPort > 0) {
        splitPayments.push({
          amount: cPort,
          paymentMethod: 'CASH',
          sourceType: 'TODAY_CASH',
          note: 'Kassadan naqd to‘lov',
        });
      }
      if (bPort > 0) {
        splitPayments.push({
          amount: bPort,
          paymentMethod: 'BANK',
          sourceType: 'BANK_TRANSFER',
          note: 'Bank orqali o‘tkazma (perechisleniya)',
        });
      }
    } else {
      if (manualPaymentStatus === 'PAID') {
        finalPaidAmount = totalCost;
      } else if (manualPaymentStatus === 'CREDIT') {
        finalPaidAmount = 0;
      } else {
        finalPaidAmount = Math.min(totalCost, Math.max(0, Number(manualPaidAmount) || 0));
      }
    }

    if (finalPaidAmount > totalCost) {
      showToast('To‘langan summa umumiy nakladnoy qiymatidan ko‘p bo‘lishi mumkin emas', 'error');
      return;
    }

    setIsSavingManual(true);
    try {
      const selectedSupObj = suppliers.find((s) => s.name === manualSelectedSupplier);

      const res = await quickAccessService.recordInbound({
        type: 'manual',
        arrivalDate: manualArrivalDate,
        branch: manualBranch,
        supplier: manualSelectedSupplier || 'Yetkazib beruvchi ko‘rsatilmagan',
        supplierId: selectedSupObj?.id,
        supplierInn: selectedSupObj?.inn,
        invoiceNumber: manualInvoiceNumber || undefined,
        items: manualItems,
        idempotencyKey: `rec-man-${Date.now()}`,
        paymentStatus: manualPaymentStatus,
        paidAmount: finalPaidAmount,
        paymentMethod: manualPaymentMethod,
        paymentSource: manualPaymentSource,
        dueDate: manualDueDate || undefined,
        notes: manualPaymentNotes || undefined,
        splitPayments,
      });

      if (res.success) {
        showToast(`✅ Nakladnoy qabul qilindi! Jami: ${res.receipt?.totalItemsCount} dona`, 'success');
        setManualItems([]);
        setManualInvoiceNumber('');
        refreshData();
        onSuccess?.();
      } else {
        showToast(res.error || 'Kirimni saqlashda xatolik', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsSavingManual(false);
    }
  };

  // Handler for new 3-Column / Mobile Manual Catalog Inbound
  const handleSaveManualCatalogInbound = async (payload: {
    items: InboundReceiptItem[];
    supplierName: string;
    invoiceNumber: string;
    branch: string;
    arrivalDate: string;
    paymentMethod: UniversalPaymentCategory;
    paymentStatus: InboundPaymentStatus;
    paidAmount: number;
    remainingDebt?: number;
    splitPayments?: any[];
    notes?: string;
  }): Promise<boolean> => {
    setIsSavingManual(true);
    try {
      const selectedSupObj = suppliers.find((s) => s.name === payload.supplierName);

      const res = await quickAccessService.recordInbound({
        type: 'manual',
        arrivalDate: payload.arrivalDate,
        branch: payload.branch,
        supplier: payload.supplierName || 'Yetkazib beruvchi ko‘rsatilmagan',
        supplierId: selectedSupObj?.id,
        supplierInn: selectedSupObj?.inn,
        invoiceNumber: payload.invoiceNumber || undefined,
        items: payload.items,
        idempotencyKey: `rec-man-${Date.now()}`,
        paymentStatus: payload.paymentStatus,
        paidAmount: payload.paidAmount,
        paymentMethod: payload.paymentMethod,
        paymentSource: payload.paymentMethod === 'TODAY_CASH' ? 'TODAY_CASH' : (payload.paymentMethod as any),
        splitPayments: payload.splitPayments,
        notes: payload.notes,
      });

      if (res.success) {
        showToast(
          `✅ Nakladnoy qabul qilindi! Jami: ${res.receipt?.totalItemsCount || payload.items.length} dona/kg omborga kirim qilindi`,
          'success'
        );
        refreshData();
        onSuccess?.();
        return true;
      } else {
        showToast(res.error || 'Kirimni saqlashda xatolik', 'error');
        return false;
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
      return false;
    } finally {
      setIsSavingManual(false);
    }
  };

  // Quick Supplier Creator
  const handleCreateSupplier = async () => {
    if (!newSupName.trim()) {
      showToast('Yetkazib beruvchi nomini kiriting', 'error');
      return;
    }

    const res = await quickAccessService.saveSupplier({
      name: newSupName.trim(),
      phone: newSupPhone.trim(),
      inn: newSupInn.trim() || undefined,
    });

    if (res.success && res.supplier) {
      showToast(`Yetkazib beruvchi qo‘shildi: ${res.supplier.name}`, 'success');
      setSuppliers([...suppliers, res.supplier as any]);
      setManualSelectedSupplier(res.supplier.name);
      setShowSupplierCreateModal(false);
      setNewSupName('');
      setNewSupPhone('+998 ');
      setNewSupInn('');
    } else {
      showToast(res.error || 'Yetkazib beruvchini qo‘shishda xatolik', 'error');
    }
  };

  // =============================================================
  // TAB 3: NAKLADNOY AI OCR
  // =============================================================
  const normalizeOcrItem = (it: WaybillOcrItem, updates?: Partial<WaybillOcrItem>): WaybillOcrItem => {
    const merged = { ...it, ...(updates || {}) };
    
    // User updates are authoritative!
    let targetUnitType = updates?.unitType !== undefined ? updates.unitType : merged.unitType;
    let targetUnit = updates?.unit !== undefined ? updates.unit : merged.unit;

    const prodName = merged.productName || (merged as any).name || '';
    const rawUnit = (targetUnit || '').toLowerCase().trim();
    const isDrink = isPackagedBeverage(prodName, rawUnit);
    const packagingInfo = extractPackagingPattern(prodName, rawUnit);

    // Initial unit determination if not yet set (Product Master Memory priority)
    if (!targetUnitType) {
      if (merged.existingPackageType && merged.existingPackageType !== 'item' && merged.existingPackageType !== 'dona') {
        targetUnitType = merged.existingPackageType;
      } else if (packagingInfo?.packageType) {
        targetUnitType = packagingInfo.packageType;
      } else if (isDrink) {
        targetUnitType = 'block';
      } else if (rawUnit === 'kg' || rawUnit === 'кг' || rawUnit.includes('kilo')) {
        targetUnitType = 'kg';
      } else {
        targetUnitType = 'item';
      }
    }

    // STRICT ISOLATION: An item is a weight item ONLY if targetUnitType is explicitly 'kg'!
    // If the user clicks 'block', 'box', 'item', 'pack', 'qop', etc., isWeightItem is strictly FALSE!
    const isWeightItem = targetUnitType === 'kg';
    const isPkg = targetUnitType === 'block' || targetUnitType === 'box' || targetUnitType === 'pack' || targetUnitType === 'qop';

    // Decimal quantity parsing (e.g. 1.9 kg, 12.5 kg, 25 kg)
    const rawQty = updates?.quantity !== undefined
      ? updates.quantity
      : (isWeightItem
          ? (merged.quantity ?? merged.packageQuantity ?? 1)
          : (isPkg ? (merged.packageQuantity ?? merged.quantity ?? 1) : (merged.quantity ?? 1)));
    const numQty = typeof rawQty === 'string' ? parseFloat(String(rawQty).replace(',', '.')) : Number(rawQty);
    const validQty = isNaN(numQty) || numQty < 0 ? 0 : Math.round(numQty * 1000) / 1000;

    let unitsPerPkg = 1;
    let totalUnits = validQty;
    let totalWeightKg: number | undefined = undefined;
    let unitCostPrice = 0;
    let totalPurchaseAmount = 0;
    let salePrice = updates?.salePrice !== undefined ? Number(updates.salePrice) : merged.salePrice;

    if (isWeightItem) {
      // Direct Weight Item (e.g. Andalus 1.9 kg at 74,211 so'm/kg)
      // validQty is the exact weight in kilograms!
      totalWeightKg = validQty;
      totalUnits = validQty;

      // Extract raw user input without 80000 snapback
      const rawCost = updates?.costPrice !== undefined
        ? updates.costPrice
        : (updates?.enteredPrice !== undefined
            ? updates.enteredPrice
            : (merged.costPrice !== undefined
                ? merged.costPrice
                : (merged.enteredPrice !== undefined ? merged.enteredPrice : 0)));
      const numCost = typeof rawCost === 'string' ? parseFloat(String(rawCost).replace(',', '.')) : Number(rawCost);
      unitCostPrice = !isNaN(numCost) ? Math.max(0, numCost) : 0;
      totalPurchaseAmount = Math.round(validQty * unitCostPrice);

      if (updates?.salePrice !== undefined) {
        salePrice = Number(updates.salePrice) || 0;
      } else if (merged.salePrice && merged.salePrice > 0) {
        salePrice = Number(merged.salePrice);
      } else if (!salePrice) {
        const stdPricing = calculateStandardSalePrice(unitCostPrice, 30);
        salePrice = (merged.priceSource === 'handwritten' && merged.handwrittenPrice)
          ? merged.handwrittenPrice
          : stdPricing.roundedSalePrice;
      }
    } else if (isPkg) {
      unitsPerPkg = Math.max(1, Number(
        updates?.unitsPerPackage ?? 
        merged.unitsPerPackage ?? 
        (merged.existingSavedUnitsPerPackage && merged.existingSavedUnitsPerPackage > 0
          ? merged.existingSavedUnitsPerPackage
          : (packagingInfo?.unitsPerPackage && packagingInfo.unitsPerPackage > 1 
              ? packagingInfo.unitsPerPackage 
              : (targetUnitType === 'pack' ? 24 : (targetUnitType === 'block' ? 6 : (targetUnitType === 'box' ? 12 : (targetUnitType === 'qop' ? 50 : 12))))))
      ));
      totalUnits = Math.round(validQty * unitsPerPkg * 1000) / 1000;
      const priceAppliesTo = merged.priceAppliesTo || 'package';
      
      const rawCost = updates?.enteredPrice !== undefined
        ? updates.enteredPrice
        : (updates?.costPrice !== undefined
            ? (priceAppliesTo === 'package' ? Number(updates.costPrice) * unitsPerPkg : Number(updates.costPrice))
            : (merged.enteredPrice !== undefined
                ? merged.enteredPrice
                : (merged.costPrice !== undefined ? merged.costPrice : 0)));
      const enteredPrice = typeof rawCost === 'string' ? (parseFloat(String(rawCost).replace(',', '.')) || 0) : (Number(rawCost) || 0);

      if (priceAppliesTo === 'package') {
        totalPurchaseAmount = Math.round(validQty * enteredPrice);
        unitCostPrice = Math.round((enteredPrice / unitsPerPkg) * 100) / 100;
      } else {
        unitCostPrice = enteredPrice;
        totalPurchaseAmount = Math.round(totalUnits * enteredPrice);
      }

      if (updates?.salePrice !== undefined) {
        salePrice = Number(updates.salePrice) || 0;
      } else if (merged.salePrice && merged.salePrice > 0) {
        salePrice = Number(merged.salePrice);
      } else if (!salePrice) {
        const stdPricing = calculateStandardSalePrice(unitCostPrice, 30);
        salePrice = (merged.priceSource === 'handwritten' && merged.handwrittenPrice)
          ? merged.handwrittenPrice
          : stdPricing.roundedSalePrice;
      }
    } else {
      // Single unit (dona / litr / gramm / shtuk)
      const rawCost = updates?.costPrice !== undefined
        ? updates.costPrice
        : (updates?.enteredPrice !== undefined
            ? updates.enteredPrice
            : (merged.costPrice !== undefined ? merged.costPrice : (merged.enteredPrice !== undefined ? merged.enteredPrice : 0)));
      const enteredPrice = typeof rawCost === 'string' ? (parseFloat(String(rawCost).replace(',', '.')) || 0) : (Number(rawCost) || 0);
      unitCostPrice = enteredPrice;
      totalPurchaseAmount = Math.round(totalUnits * enteredPrice);

      if (updates?.salePrice !== undefined) {
        salePrice = Number(updates.salePrice) || 0;
      } else if (merged.salePrice && merged.salePrice > 0) {
        salePrice = Number(merged.salePrice);
      } else if (!salePrice) {
        const stdPricing = calculateStandardSalePrice(unitCostPrice, 30);
        salePrice = (merged.priceSource === 'handwritten' && merged.handwrittenPrice)
          ? merged.handwrittenPrice
          : stdPricing.roundedSalePrice;
      }
    }

    const prevStock = Number(merged.previousStock) || 0;
    const newStock = Math.round((prevStock + totalUnits) * 1000) / 1000;

    let finalUnit = 'dona';
    if (isWeightItem) {
      finalUnit = 'kg';
    } else if (targetUnitType === 'block') {
      finalUnit = 'blok';
    } else if (targetUnitType === 'box') {
      finalUnit = 'karobka';
    } else if (targetUnitType === 'pack') {
      finalUnit = 'pachka';
    } else if (targetUnitType === 'qop') {
      finalUnit = 'qop';
    } else if (targetUnitType === 'litr') {
      finalUnit = 'litr';
    } else if (targetUnitType === 'ml') {
      finalUnit = 'ml';
    } else if (targetUnitType === 'gramm') {
      finalUnit = 'gramm';
    } else if (targetUnitType === 'piece') {
      finalUnit = 'dona';
    } else {
      finalUnit = targetUnit || 'dona';
    }

    const finalBaseUnit = isWeightItem ? 'kg' : (targetUnitType === 'litr' ? 'litr' : (targetUnitType === 'gramm' ? 'gramm' : 'dona'));

    return {
      ...merged,
      unit: finalUnit,
      baseUnit: finalBaseUnit,
      unitType: targetUnitType,
      isWeightItem,
      boxWeightKg: undefined,
      boxesCount: undefined,
      totalWeightKg: isWeightItem ? validQty : undefined,
      packageQuantity: isPkg ? validQty : undefined,
      unitsPerPackage: isPkg ? unitsPerPkg : 1,
      totalUnits,
      quantity: totalUnits,
      enteredPrice: isPkg && merged.priceAppliesTo === 'package' ? Math.round(unitCostPrice * unitsPerPkg) : unitCostPrice,
      priceAppliesTo: merged.priceAppliesTo || (isPkg ? 'package' : 'unit'),
      unitCostPrice,
      totalPurchaseAmount,
      costPrice: unitCostPrice,
      salePrice: salePrice || Math.round(unitCostPrice * 1.3),
      lineTotal: totalPurchaseAmount,
      previousStock: prevStock,
      newStock,
    };
  };

  const getOcrLifecycleInfo = (pct: number) => {
    if (pct <= 10) {
      return {
        title: '📤 Rasm serverga yuklanmoqda...',
        subtitle: 'Rasm formati va sifati saqlangan holda tezkor optimallashtirilmoqda...',
      };
    } else if (pct <= 30) {
      return {
        title: '🔎 Nakladnoy tahlil qilinmoqda...',
        subtitle: 'Hujjat tuzilishi, jadval chegaralari va sana/raqamlar o‘qilmoqda...',
      };
    } else if (pct <= 50) {
      return {
        title: '🤖 Mahsulotlar aniqlanmoqda...',
        subtitle: 'Gemini AI jadval qatorlari, tovar nomlari va narxlarni ajratmoqda...',
      };
    } else if (pct <= 65) {
      return {
        title: '🔍 Barcode va mahsulotlar tekshirilmoqda...',
        subtitle: 'Shtrix-kodlar, dona/blok/kg o‘lchov birliklari va qadoq miqdorlari hisoblanmoqda...',
      };
    } else if (pct <= 80) {
      return {
        title: '🧠 Mahsulotlar baza bilan solishtirilmoqda...',
        subtitle: 'SAHAR.UZ markaziy ombori mahsulotlari va joriy qoldiqlari bilan solishtirilmoqda...',
      };
    } else if (pct <= 90) {
      return {
        title: '🖼 Mahsulot rasmlari qidirilmoqda...',
        subtitle: 'Tovar rasmlari rasmiy katalog va ochiq ma’lumotlar bazalaridan izlanmoqda...',
      };
    } else if (pct <= 97) {
      return {
        title: '✅ Natijalar tekshirilmoqda...',
        subtitle: 'Kirim narxi, sotish narxi, marja va jami summa qayta hisoblanmoqda...',
      };
    } else {
      return {
        title: '📦 Natijalar tayyorlanmoqda...',
        subtitle: 'Tekshirish jadvali shakllantirilmoqda va tasdiqlash uchun tayyorlanmoqda...',
      };
    }
  };

  const startSmoothProgressEngine = () => {
    stopOcrTimers();
    let currentPct = 1;
    const startT = Date.now();

    const info = getOcrLifecycleInfo(1);
    setOcrProgress({
      percent: 1,
      stageTitle: info.title,
      stageSubtitle: info.subtitle,
      status: 'running',
      elapsedSeconds: 0,
      errorMessage: undefined,
    });

    // Seconds counter
    ocrElapsedTimerRef.current = setInterval(() => {
      const elapsed = Math.round((Date.now() - startT) / 1000);
      setOcrProgress((prev) => ({ ...prev, elapsedSeconds: elapsed }));
    }, 500);

    // Continuous tick interval (1%, 2%, 3%, ... 76%, 77%, 78%, 79%, 80%, ... 99%)
    // NEVER freezes at 77%! Keeps smoothly incrementing!
    ocrProgressTimerRef.current = setInterval(() => {
      let inc = 1;
      if (currentPct < 12) inc = 2;
      else if (currentPct < 55) inc = 1;
      else if (currentPct < 75) inc = Math.random() > 0.3 ? 1 : 0;
      else if (currentPct < 90) inc = Math.random() > 0.4 ? 1 : 0;
      else if (currentPct < 98) inc = Math.random() > 0.65 ? 1 : 0;
      else if (currentPct < 99) inc = Math.random() > 0.85 ? 1 : 0;
      else inc = 0;

      currentPct = Math.min(99, currentPct + inc);
      const stageInfo = getOcrLifecycleInfo(currentPct);

      setOcrProgress((prev) => ({
        ...prev,
        percent: currentPct,
        stageTitle: stageInfo.title,
        stageSubtitle: stageInfo.subtitle,
      }));
    }, 110);
  };

  const handleWaybillFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    lastUploadedFileRef.current = file;
    const fileName = file.name;
    e.target.value = ''; // Reset file input so re-selecting triggers change

    const controller = new AbortController();
    ocrAbortControllerRef.current = controller;

    setIsAnalyzingOcr(true);
    startSmoothProgressEngine();

    try {
      let dataUrl: string;
      let mimeType: string;

      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        mimeType = 'application/pdf';
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const sizeKb = Math.round(file.size / 1024);
        setOcrCompressStats({
          orig: sizeKb,
          opt: sizeKb,
          ratio: 'PDF 1:1',
        });
        setOcrFilePreview(null);
      } else {
        // Client-side canvas optimization: shrinks photo to crisp JPEG
        const optResult = await optimizeImageForOcr(file, 1800, 0.82);
        dataUrl = optResult.dataUrl;
        mimeType = optResult.mimeType;
        setOcrFilePreview(optResult.dataUrl);
        setOcrCompressStats({
          orig: optResult.originalSizeKb,
          opt: optResult.optimizedSizeKb,
          ratio: optResult.compressionRatio,
        });
      }

      if (controller.signal.aborted) return;

      const parsed = await quickAccessService.processWaybillOcr(
        {
          imageBase64: dataUrl,
          mimeType: mimeType,
          fileName: fileName,
          isDemo: false,
          requestId: `ocr-upload-${Date.now()}`,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      const normalizedItems = (parsed.items || []).map((it) => normalizeOcrItem(it));

      // Stop timers and smoothly finalize to 100%
      stopOcrTimers();
      setOcrProgress((prev) => ({
        ...prev,
        percent: 100,
        stageTitle: '✅ Tahlil tugadi',
        stageSubtitle: `Jami ${normalizedItems.length} ta tovar muvaffaqiyatli aniqlandi!`,
        status: 'success',
      }));

      // Satisfying visual completion pause
      await new Promise((r) => setTimeout(r, 450));

      setOcrResult({
        ...parsed,
        items: normalizedItems,
      });
      setShowOcrVerifyModal(true);
      const timeStr = parsed.processingTimeMs ? ` (${(parsed.processingTimeMs / 1000).toFixed(1)}s)` : '';
      showToast(`Nakladnoy AI tomonidan o‘qildi${timeStr}: ${normalizedItems.length} ta tovar topildi!`, 'success');
      setIsAnalyzingOcr(false);
    } catch (err: any) {
      stopOcrTimers();
      if (err.name === 'AbortError' || err.message?.includes('bekor qilindi')) {
        showToast('OCR tahlili bekor qilindi', 'info');
        setIsAnalyzingOcr(false);
        setOcrProgress({
          percent: 0,
          stageTitle: '',
          stageSubtitle: '',
          status: 'idle',
          elapsedSeconds: 0,
        });
      } else {
        const errorMsg = err.message || 'Nakladnoyni tahlil qilishda xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.';
        setOcrProgress((prev) => ({
          ...prev,
          status: 'error',
          stageTitle: '❌ Tahlil vaqtida xatolik yuz berdi',
          stageSubtitle: errorMsg,
          errorMessage: errorMsg,
        }));
        showToast(errorMsg, 'error');
      }
    } finally {
      ocrAbortControllerRef.current = null;
    }
  };

  const handleRetryLastUpload = () => {
    if (lastUploadedFileRef.current) {
      const syntheticEvent = {
        target: {
          files: [lastUploadedFileRef.current],
          value: '',
        },
      } as any;
      handleWaybillFileUpload(syntheticEvent);
    } else {
      fileInputRef.current?.click();
    }
  };

  // SAHAR 5-Method Settlement Dialog (Section 2, 3, 4)
  const openSettlementDialog = () => {
    if (!ocrResult || !ocrResult.items || ocrResult.items.length === 0) {
      showToast('Tasdiqlash uchun tovarlar mavjud emas', 'error');
      return;
    }
    const mappedItems = ocrResult.items.map((it) => normalizeOcrItem(it));
    const totalCost = mappedItems.reduce((sum, it) => sum + (it.totalPurchaseAmount || (it.quantity * it.costPrice) || 0), 0);

    const detected = ocrResult.detectedPaymentMethod;
    if (detected === 'PER') {
      setSettlePerAmount(totalCost);
      setSettleKasAmount('');
      setSettleKlikAmount('');
      setSettleUyAmount('');
      setSettleQarzAmount('');
    } else if (detected === 'KLIK') {
      setSettleKlikAmount(totalCost);
      setSettleKasAmount('');
      setSettlePerAmount('');
      setSettleUyAmount('');
      setSettleQarzAmount('');
    } else if (detected === 'UY') {
      setSettleUyAmount(totalCost);
      setSettleKasAmount('');
      setSettleKlikAmount('');
      setSettlePerAmount('');
      setSettleQarzAmount('');
    } else if (detected === 'QARZ') {
      setSettleQarzAmount(totalCost);
      setSettleKasAmount('');
      setSettleKlikAmount('');
      setSettlePerAmount('');
      setSettleUyAmount('');
    } else {
      // Default to KAS
      setSettleKasAmount(totalCost);
      setSettleKlikAmount('');
      setSettlePerAmount('');
      setSettleUyAmount('');
      setSettleQarzAmount('');
    }
    setSettleNotes(ocrResult.rawPaymentNote ? `To‘lov belgisi: ${ocrResult.rawPaymentNote}` : '');
    setShowPaymentSettlementModal(true);
  };

  const handleConfirmOcrInbound = async () => {
    if (!ocrResult || ocrResult.items.length === 0) {
      showToast('Tasdiqlash uchun tovarlar topilmadi', 'error');
      return;
    }

    // Protection against duplicate acceptance (Requirement 8)
    if (ocrResult.invoiceNumber && ocrResult.supplier) {
      const normInv = ocrResult.invoiceNumber.trim().toLowerCase();
      const normSup = ocrResult.supplier.trim().toLowerCase();
      const normDate = (ocrResult.invoiceDate || new Date().toISOString().slice(0, 10)).trim();
      const dup = receipts.find(
        (r) =>
          r.status !== 'REVERSED' &&
          r.invoiceNumber &&
          r.invoiceNumber.trim().toLowerCase() === normInv &&
          r.supplier &&
          r.supplier.trim().toLowerCase() === normSup &&
          r.arrivalDate &&
          r.arrivalDate.trim() === normDate
      );
      if (dup) {
        showToast(
          `Ushbu nakladnoy allaqachon qabul qilingan! Ta’minotchi: "${ocrResult.supplier}", № "${ocrResult.invoiceNumber}", Sana: "${normDate}"`,
          'error'
        );
        return;
      }
    }

    setIsSavingOcr(true);
    try {
      const selectedSupObj = suppliers.find((s) => s.name.toLowerCase() === ocrResult.supplier.toLowerCase());

      const mappedItems = ocrResult.items.map((it) => {
        const calculated = normalizeOcrItem(it);
        const finalUnit = calculated.unit || (calculated.unitType === 'kg' ? 'kg' : 'dona');
        const finalBase = calculated.baseUnit || (calculated.unitType === 'kg' ? 'kg' : 'dona');
        return {
          productId: calculated.productId,
          productName: calculated.productName,
          barcode: calculated.barcode,
          sku: calculated.sku,
          unit: finalUnit,
          quantity: calculated.totalUnits || calculated.quantity,
          costPrice: calculated.unitCostPrice || calculated.costPrice,
          salePrice: calculated.salePrice,
          expiryDate: calculated.expiryDate,
          isNewProduct: calculated.isNewProduct,
          photoUrl: it.productImage || it.selectedImageUrl,
          image: it.productImage || it.selectedImageUrl,
          selectedImageUrl: it.selectedImageUrl,
          packageQuantity: calculated.packageQuantity,
          unitsPerPackage: calculated.unitsPerPackage,
          totalUnits: calculated.totalUnits,
          unitType: calculated.unitType,
          baseUnit: finalBase,
          priceAppliesTo: calculated.priceAppliesTo,
          purchasePrice: calculated.enteredPrice,
          purchasePriceUnit: calculated.priceAppliesTo,
          totalPurchaseAmount: calculated.totalPurchaseAmount,
          boxWeightKg: calculated.boxWeightKg,
          boxesCount: calculated.boxesCount,
          totalWeightKg: calculated.totalWeightKg,
          isWeightItem: calculated.isWeightItem,
          originalPrice: calculated.listPrice || (calculated as any).originalPrice,
          discountPercent: calculated.effectiveDiscountPercent || calculated.discountPercent || 0,
          discountAmount: calculated.discountAmount || 0,
          discountFormula: calculated.discountFormula || undefined,
        };
      });
      const ocrTotalCost = mappedItems.reduce((sum, it) => sum + (it.totalPurchaseAmount || (it.quantity * it.costPrice) || 0), 0);

      // 5-way settlement math (Section 3 & 4)
      const kas = Math.round(Number(settleKasAmount) || 0);
      const klik = Math.round(Number(settleKlikAmount) || 0);
      const per = Math.round(Number(settlePerAmount) || 0);
      const uy = Math.round(Number(settleUyAmount) || 0);
      const explicitQarz = Math.round(Number(settleQarzAmount) || 0);

      const ocrFinalPaidAmount = kas + klik + per + uy;
      const calculatedRemainingDebt = Math.max(0, ocrTotalCost - ocrFinalPaidAmount);

      const ocrSplitPayments: any[] = [];
      if (kas > 0) {
        ocrSplitPayments.push({
          amount: kas,
          paymentMethod: 'CASH',
          sourceType: 'TODAY_CASH',
          code: 'KAS',
          note: 'Bugungi kassa naqd to‘lov (KAS)',
        });
      }
      if (klik > 0) {
        ocrSplitPayments.push({
          amount: klik,
          paymentMethod: 'CLICK',
          sourceType: 'CLICK',
          code: 'KLIK',
          note: 'Click to‘lovi (KLIK)',
        });
      }
      if (per > 0) {
        ocrSplitPayments.push({
          amount: per,
          paymentMethod: 'BANK',
          sourceType: 'BANK_TRANSFER',
          code: 'PER',
          note: 'Bank o‘tkazmasi / Perechisleniya (PER)',
        });
      }
      if (uy > 0) {
        ocrSplitPayments.push({
          amount: uy,
          paymentMethod: 'CASH',
          sourceType: 'OLD_CASH',
          code: 'UY',
          note: 'Oldingi naqd pul qoldig‘idan to‘lov (UY)',
        });
      }
      if (calculatedRemainingDebt > 0 || explicitQarz > 0) {
        ocrSplitPayments.push({
          amount: calculatedRemainingDebt,
          paymentMethod: 'CREDIT',
          sourceType: 'CREDIT',
          code: 'QARZ',
          note: 'Yetkazib beruvchiga qarz (QARZ)',
        });
      }

      const finalPaymentStatus: InboundPaymentStatus =
        calculatedRemainingDebt === 0
          ? 'PAID'
          : (ocrFinalPaidAmount > 0 ? 'PARTIALLY_PAID' : 'CREDIT');

      const primaryPaymentCategory: UniversalPaymentCategory =
        kas > 0 ? 'TODAY_CASH' : (klik > 0 ? 'CLICK' : (per > 0 ? 'BANK_TRANSFER' : (uy > 0 ? 'OLD_CASH' : 'CREDIT')));

      const primaryPaymentSource: SupplierPaymentSource =
        primaryPaymentCategory === 'TODAY_CASH' ? 'TODAY_CASH' : (primaryPaymentCategory as any);

      const res = await quickAccessService.recordInbound({
        type: 'waybill_ocr',
        arrivalDate: ocrResult.invoiceDate || new Date().toISOString().slice(0, 10),
        branch: ocrSelectedBranch,
        supplier: ocrResult.supplier || 'Nakladnoy ta’minotchisi',
        supplierId: selectedSupObj?.id,
        supplierInn: selectedSupObj?.inn,
        invoiceNumber: ocrResult.invoiceNumber,
        photoUrl: ocrFilePreview || undefined,
        items: mappedItems,
        idempotencyKey: `rec-ocr-${ocrResult.invoiceNumber || Date.now()}`,
        paymentStatus: finalPaymentStatus,
        paidAmount: ocrFinalPaidAmount,
        paymentMethod: primaryPaymentCategory,
        paymentSource: primaryPaymentSource,
        dueDate: ocrDueDate || undefined,
        notes: settleNotes || ocrPaymentNotes || undefined,
        splitPayments: ocrSplitPayments,
      });

      if (res.success) {
        showToast(
          `✅ Nakladnoy muvaffaqiyatli qabul qilindi! Jami ${mappedItems.length} xil tovar omborga kirim qilindi.`,
          'success'
        );
        setShowPaymentSettlementModal(false);
        setShowOcrVerifyModal(false);
        setOcrResult(null);
        setOcrFilePreview(null);
        refreshData();
        onSuccess?.();
      } else {
        showToast(res.error || 'Qabul qilishda xatolik', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsSavingOcr(false);
    }
  };

  // =============================================================
  // REVERSAL (KIRIMNI BEKOR QILISH - Requirement 32)
  // =============================================================
  const handleExecuteReversal = async () => {
    if (!selectedReceipt) return;
    if (!reversalReason.trim()) {
      showToast('Bekor qilish sababini kiritish majburiy', 'error');
      return;
    }

    setIsReversing(true);
    try {
      const res = await quickAccessService.reverseInboundReceipt(selectedReceipt.id, reversalReason.trim());
      if (res.success) {
        showToast(`✅ Kirim bekor qilindi (reversal): qoldiqlar qaytarildi!`, 'success');
        setIsReversalModalOpen(false);
        setSelectedReceipt(null);
        setReversalReason('');
        refreshData();
        onSuccess?.();
      } else {
        showToast(res.error || 'Bekor qilishda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsReversing(false);
    }
  };

  // =============================================================
  // STOCK TRANSFER
  // =============================================================
  const handleStockTransfer = async () => {
    if (!transferProductId) {
      showToast('Ko‘chiriladigan mahsulotni tanlang', 'error');
      return;
    }
    const qty = Number(transferQuantity);
    if (!qty || qty <= 0) {
      showToast('Miqdor 0 dan katta bo‘lishi kerak', 'error');
      return;
    }
    if (transferFromBranch === transferToBranch) {
      showToast('Chiquvchi va kiruvchi filiallar bir xil bo‘lishi mumkin emas', 'error');
      return;
    }

    setIsTransferring(true);
    try {
      const res = await quickAccessService.transferStock({
        productId: transferProductId,
        fromBranch: transferFromBranch,
        toBranch: transferToBranch,
        quantity: qty,
        reason: transferReason,
      });

      if (res.success) {
        showToast(`✅ Tovar ${transferFromBranch} dan ${transferToBranch} ga muvaffaqiyatli ko‘chirildi!`, 'success');
        setTransferQuantity(5);
        refreshData();
      } else {
        showToast(res.error || 'Tovar ko‘chirishda xatolik', 'error');
      }
    } catch (err: any) {
      showToast('Xatolik: ' + err.message, 'error');
    } finally {
      setIsTransferring(false);
    }
  };

  // Print Receipt Invoice
  const handlePrintReceipt = (receipt: InboundReceipt) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kirim Hujjati #${receipt.receiptNumber}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 24px; color: #1c1917; }
          .header { border-bottom: 2px solid #000; padding-bottom: 12px; margin-bottom: 16px; }
          .title { font-size: 20px; font-weight: bold; margin: 0; }
          .meta { font-size: 13px; color: #57534e; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
          th, td { border: 1px solid #d6d3d1; padding: 8px 10px; text-align: left; }
          th { background-color: #f5f5f4; font-weight: bold; }
          .right { text-align: right; }
          .total-box { margin-top: 20px; text-align: right; font-size: 15px; font-weight: bold; }
          .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
          .badge-confirmed { background-color: #dcfce7; color: #15803d; }
          .badge-reversed { background-color: #fee2e2; color: #b91c1c; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="title">SAHAR.UZ — OMBORGA TOVAR QABUL QILISH DALOLATNOMASI</h1>
          <div class="meta">
            <b>Hujjat:</b> ${receipt.receiptNumber} &bull; 
            <b>Sana:</b> ${receipt.arrivalDate} &bull; 
            <b>Filial:</b> ${receipt.branch} &bull;
            <b>Status:</b> <span class="badge ${receipt.status === 'CONFIRMED' ? 'badge-confirmed' : 'badge-reversed'}">${receipt.status === 'CONFIRMED' ? 'TASDIQLANGAN' : 'BEKOR QILINGAN'}</span>
          </div>
          <div class="meta">
            <b>Yetkazib beruvchi:</b> ${receipt.supplier || 'Noma’lum'} &bull; 
            <b>Mas’ul xodim:</b> ${receipt.createdBy || 'Admin'}
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Mahsulot nomi</th>
              <th>Shtrix-kod</th>
              <th class="right">Miqdor</th>
              <th class="right">Kelish narxi (so'm)</th>
              <th class="right">Sotish narxi (so'm)</th>
              <th>Yaroqlilik</th>
              <th class="right">Jami summa</th>
            </tr>
          </thead>
          <tbody>
            ${receipt.items
              .map(
                (it, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><b>${it.productName}</b></td>
                <td>${it.barcode || '-'}</td>
                <td class="right">${it.quantity} dona</td>
                <td class="right">${(it.costPrice || 0).toLocaleString()}</td>
                <td class="right">${(it.salePrice || 0).toLocaleString()}</td>
                <td>${it.expiryDate || '-'}</td>
                <td class="right">${((it.quantity || 0) * (it.costPrice || 0)).toLocaleString()} so'm</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>

        <div class="total-box">
          Jami xil: ${receipt.items.length} &bull; Jami miqdor: ${receipt.totalItemsCount} dona &bull; Jami tannarx: ${receipt.totalCostAmount.toLocaleString()} so'm
        </div>
      </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-6xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95 duration-200">
        {/* MODAL HEADER */}
        <div className="px-5 py-4 bg-stone-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-red-600 flex items-center justify-center text-white shadow-xs">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-black text-base flex items-center gap-2">
                <span>SAHAR.UZ OMBOR TIZIMI</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/30 text-red-300 font-mono font-bold uppercase tracking-wider">
                  Professional v3.5
                </span>
              </h2>
              <p className="text-xs text-stone-400">
                Shtrix-kod, Qo‘lda qabul, AI Nakladnoy OCR, Partiyalar va Kirimlar tarixi
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white rounded-xl hover:bg-stone-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* NAVIGATION TABS (Requirement: 0. BOSH MENYU, 1. NAKLADNOY, 2. QO'LDA, 3. SHTRIX-KOD) */}
        <div className="flex items-center gap-1 p-2 bg-stone-100 border-b border-stone-200 overflow-x-auto shrink-0 scrollbar-none">
          {/* TAB 0: BOSH MENYU (HUB) */}
          <button
            type="button"
            onClick={() => setActiveTab('hub')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'hub'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-stone-700 hover:text-stone-950 hover:bg-stone-200/70'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>🏠 Bosh menyu</span>
          </button>

          {/* TAB 1: PRIMARY - NAKLADNOY */}
          <button
            type="button"
            onClick={() => setActiveTab('ocr')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'ocr'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-stone-700 hover:text-stone-950 hover:bg-stone-200/70'
            }`}
          >
            <Camera className="w-3.5 h-3.5 text-white" />
            <span>🧾 1. Nakladnoy (AI OCR)</span>
            <span className="px-1.5 py-0.2 rounded-md bg-purple-900/40 text-purple-100 text-[9px] font-mono">
              ~95%
            </span>
          </button>

          {/* TAB 2: SECONDARY - QO'LDA KIRITISH */}
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'manual'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span>✍️ 2. Qo‘lda kiritish</span>
            {manualItems.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-800 text-[10px] font-bold">
                {manualItems.length}
              </span>
            )}
          </button>

          {/* TAB 3: ALTERNATIVE - SHTRIX-KOD */}
          <button
            type="button"
            onClick={() => setActiveTab('barcode')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'barcode'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>📷 3. Shtrix-kod</span>
          </button>

          {/* TAB 4: NAKLADNOYLAR TARIXI */}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'history'
                ? 'bg-stone-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>📜 4. Nakladnoy tarixi</span>
            {receipts.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-stone-700 text-[10px] font-bold">
                {receipts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reorder')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'reorder'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Tavsiyalar (Buyurtma)</span>
            {reorders.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-800 text-[10px] font-bold">
                {reorders.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('transfer')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'transfer'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Filiallararo ko‘chirish</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('purchase_orders')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'purchase_orders'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Xarid buyurtmalari (B2B)</span>
            {purchaseOrders.filter((po) => po.status === 'ORDERED').length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-800 text-[10px] font-bold text-white">
                {purchaseOrders.filter((po) => po.status === 'ORDERED').length}
              </span>
            )}
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* ============================================================== */}
          {/* TAB 0: BOSHLANG‘ICH OYNA (LAUNCHER HUB)                        */}
          {/* ============================================================== */}
          {activeTab === 'hub' && (
            <InboundLauncherHub
              recentReceipts={receipts}
              onSelectMode={(mode) => {
                if (mode === 'pdf_upload') {
                  setActiveTab('ocr');
                  setTimeout(() => {
                    fileInputRef.current?.click();
                  }, 120);
                } else {
                  setActiveTab(mode);
                }
              }}
              onViewReceipt={(rc) => {
                setSelectedReceipt(rc);
                setActiveTab('history');
              }}
              draftItemCount={
                (() => {
                  try {
                    const d = localStorage.getItem('sahar_inbound_draft_v1');
                    if (d) {
                      const p = JSON.parse(d);
                      return Array.isArray(p.cartItems) ? p.cartItems.length : 0;
                    }
                  } catch {}
                  return 0;
                })()
              }
              onRestoreDraft={() => setActiveTab('manual')}
              onDiscardDraft={() => {
                localStorage.removeItem('sahar_inbound_draft_v1');
                showToast('Qoralama tozalandi', 'info');
              }}
            />
          )}

          {/* ============================================================== */}
          {/* TAB 1: SHTRIX-KOD                                              */}
          {/* ============================================================== */}
          {activeTab === 'barcode' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Top Controls: Scan Mode, Camera Scanner Launch & Generator */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-blue-50/90 border border-blue-200/80 rounded-2xl shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/30">
                    <Barcode className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-blue-950">Shtrix-kod orqali tovar qabul qilish</h4>
                    <p className="text-[11px] text-blue-800">
                      Telefon kamerasi yoki shtrix-kod skaner bilan to‘g‘ridan-to‘g‘ri o‘qing
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSmartScannerOpen(true)}
                    className="px-3.5 py-2 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-indigo-500/25 active:scale-95 transition-all cursor-pointer"
                    title="AI/OCR va Internet lookup bilan tovar qabul qilish"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>⚡ Smart AI Skaner & Auto-Fill</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCameraScannerOpen(true)}
                    className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>📷 Telefon kamerasi (Skaner)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateBarcode}
                    className="px-3 py-2 bg-white border border-blue-300 hover:bg-blue-50 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>🎲 EAN-13 generatsiya</span>
                  </button>

                  <label className="flex items-center gap-2 bg-white px-3 py-2 border border-blue-300 rounded-xl cursor-pointer text-xs font-bold text-blue-950 shadow-2xs">
                    <input
                      type="checkbox"
                      checked={isBatchScanMode}
                      onChange={(e) => setIsBatchScanMode(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span>Ketma-ket (Batch)</span>
                  </label>
                </div>
              </div>

              {/* Barcode Search Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-stone-700">
                    Mahsulot shtrix-kodi (Skaner kodi):
                  </label>
                  <span className="text-[11px] text-stone-400">
                    EAN-13, EAN-8, UPC, Code-128
                  </span>
                </div>

                <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Masalan: 4786490485775 yoki 4780012345678..."
                      value={barcodeQuery}
                      onChange={(e) => handleBarcodeChange(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-stone-50 border border-stone-300 rounded-2xl text-xs font-mono font-bold text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <Barcode className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsCameraScannerOpen(true)}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-xs shrink-0 transition-all"
                    title="Telefon yoki noutbuk kamerasi bilan shtrix-kodni skanerlash"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Kamerada skanerlash</span>
                  </button>
                </div>

                {/* Sample test variant buttons for quick testing (Vlajniy salfetka variants & others) */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] uppercase font-bold text-stone-400 mr-1">Tezkor sinov:</span>
                  <button
                    type="button"
                    onClick={() => handleBarcodeChange('4786490485775')}
                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-[11px] font-bold text-emerald-800 cursor-pointer"
                  >
                    🧻 Salfetka 20 dona (4786...75)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBarcodeChange('4786490485771')}
                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-[11px] font-bold text-emerald-800 cursor-pointer"
                  >
                    🧻 Salfetka 10 dona (4786...71)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBarcodeChange('4786490485774')}
                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-[11px] font-bold text-emerald-800 cursor-pointer"
                  >
                    🧻 Salfetka 72 dona (4786...74)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBarcodeChange('4786490485776')}
                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-[11px] font-bold text-emerald-800 cursor-pointer"
                  >
                    🧻 Salfetka 120 dona (4786...76)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBarcodeChange('4780012345678')}
                    className="px-2 py-1 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg text-[11px] font-mono text-stone-700 cursor-pointer"
                  >
                    🍜 Ramen (4780...78)
                  </button>
                </div>
              </div>

              {/* Duplicate Barcode Error / Warning Banner */}
              {barcodeDuplicateWarning && (
                <div className="p-3 bg-red-50 border border-red-300 rounded-2xl flex items-start gap-2.5 text-xs text-red-900 animate-in fade-in">
                  <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-black block">Shtrix-kod to‘qnashuvi aniqlandi!</span>
                    <span>{barcodeDuplicateWarning}</span>
                  </div>
                </div>
              )}

              {/* Matched Product Card */}
              {matchedProduct ? (
                <div className="p-4 bg-emerald-50/70 border border-emerald-300 rounded-2xl space-y-3.5">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <img
                        src={matchedProduct.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=100'}
                        alt="Product"
                        className="w-12 h-12 rounded-xl object-cover border border-emerald-200 shrink-0"
                      />
                      <div>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-200/80 text-emerald-900 text-[10px] font-black uppercase">
                          <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          <span>Bazadan topildi</span>
                          {matchedVariant && (
                            <span className="bg-emerald-600 text-white px-1.5 py-0.2 rounded text-[9px]">
                              Variant: {matchedVariant.variantName}
                            </span>
                          )}
                        </div>
                        <h4 className="font-heading font-black text-sm text-stone-900 mt-0.5">
                          {matchedProduct.name_uz || matchedProduct.nameUz}
                        </h4>
                        <p className="text-[11px] text-stone-500 font-mono">
                          Barcode: {matchedVariant?.barcode || matchedProduct.barcode || 'Yo‘q'} &bull; SKU: {matchedVariant?.sku || matchedProduct.sku || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] text-emerald-800 font-bold uppercase">
                        {matchedVariant ? `"${matchedVariant.variantName}" qoldig‘i:` : 'Mavjud qoldiq:'}
                      </div>
                      <div className="text-lg font-black text-emerald-950 font-mono">
                        {matchedVariant ? (matchedVariant.stockQuantity || 0) : (matchedProduct.stock_quantity || 0)} {matchedProduct.unit || 'dona'}
                      </div>
                      <div className="text-[10px] text-stone-500">
                        Sotish narxi: {((matchedVariant ? matchedVariant.price : matchedProduct.price) || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>

                  {/* Product Variants Matrix (Requirement: Har xil variantlar, masalan 10, 15, 20, 25, 72, 120 donalik) */}
                  {matchedProduct.variants && matchedProduct.variants.length > 0 && (
                    <div className="p-3 bg-white/90 border border-emerald-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-emerald-950 uppercase flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-emerald-600" />
                          Mavjud Variantlar (Har biri alohida SKU va shtrix-kodga ega):
                        </span>
                        <span className="text-[10px] font-bold text-emerald-700 font-mono">
                          Jami: {matchedProduct.variants.reduce((s, v) => s + (v.stockQuantity || 0), 0)} {matchedProduct.unit || 'dona'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {matchedProduct.variants.map((v) => {
                          const isSelected = selectedVariantId === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => handleSelectVariant(v)}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-400'
                                  : 'bg-stone-50 hover:bg-emerald-50 text-stone-800 border-stone-200 hover:border-emerald-300'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-extrabold text-xs">{v.variantName}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                              </div>
                              <div className={`text-[10px] font-mono mt-0.5 truncate ${isSelected ? 'text-emerald-100' : 'text-stone-500'}`}>
                                {v.barcode || v.sku}
                              </div>
                              <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold">
                                <span className={isSelected ? 'text-emerald-100' : 'text-stone-500'}>
                                  Qoldiq: {v.stockQuantity || 0}
                                </span>
                                <span className={isSelected ? 'text-white font-black' : 'text-emerald-700 font-black'}>
                                  {v.price.toLocaleString()} so‘m
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Option to Add New Variant Under This Existing Product */}
                      <div className="pt-1 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setIsAddingNewVariant(!isAddingNewVariant)}
                          className="text-xs font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isAddingNewVariant ? 'Variant qo‘shishni yopish' : 'Yangi variant qo‘shish (Masalan: 72 donalik, 120 donalik)'}</span>
                        </button>
                      </div>

                      {isAddingNewVariant && (
                        <div className="p-3 bg-emerald-100/50 border border-emerald-300 rounded-xl space-y-2 mt-2">
                          <label className="block text-[10px] font-bold text-emerald-950 uppercase">
                            Yangi Variant Nomi (Masalan: 72 donalik, 120 donalik, Qizil, 25 dona) *
                          </label>
                          <input
                            type="text"
                            value={newVariantName}
                            onChange={(e) => setNewVariantName(e.target.value)}
                            placeholder="Masalan: 72 donalik"
                            className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Print label button */}
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPrintProduct(matchedProduct);
                        setIsPrintModalOpen(true);
                      }}
                      className="px-3 py-1 bg-white hover:bg-emerald-100/50 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Shtrix-kod etiketkasini chop etish</span>
                    </button>
                  </div>
                </div>
              ) : isNewBarcodeProduct ? (
                /* Prompt to register as new product or new variant */
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <h4 className="font-heading font-black text-xs text-amber-950 uppercase">
                      Yangi mahsulot yoki variant aniqlandi! (Bazada topilmadi)
                    </h4>
                  </div>
                  <p className="text-xs text-amber-900">
                    Shtrix-kod <b>{barcodeQuery}</b> tizimda ro‘yxatdan o‘tmagan. Bir zumda yangi mahsulot yoki yangi variant sifatida saqlanadi:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">
                        Mahsulot nomi *
                      </label>
                      <input
                        type="text"
                        value={newProdName}
                        onChange={(e) => setNewProdName(e.target.value)}
                        placeholder="Masalan: Vlajniy salfetka yoki Nestle Sut"
                        className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-semibold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">
                        Birlik *
                      </label>
                      <select
                        value={newProdUnit}
                        onChange={(e) => setNewProdUnit(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-semibold focus:outline-none"
                      >
                        <option value="dona">Dona</option>
                        <option value="kg">Kilogramm (kg)</option>
                        <option value="blok">Blok</option>
                        <option value="qop">Qop</option>
                        <option value="pachka">Pachka</option>
                        <option value="quti">Quti (korobka)</option>
                        <option value="litr">Litr</option>
                        <option value="metr">Metr</option>
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">
                        Variant nomi (ixtiyoriy, masalan: 10 dona, 20 dona, 72 dona, 120 dona)
                      </label>
                      <input
                        type="text"
                        value={newVariantName}
                        onChange={(e) => setNewVariantName(e.target.value)}
                        placeholder="Masalan: 20 donalik"
                        className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-semibold focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Inbound Intake Fields */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Kelgan soni (miqdor) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    value={barcodeQty}
                    onChange={(e) => setBarcodeQty(e.target.value ? parseFloat(e.target.value) : '')}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Kelish narxi (tannarx) *
                  </label>
                  <input
                    type="number"
                    value={barcodeCostPrice}
                    onChange={(e) => setBarcodeCostPrice(e.target.value ? Number(e.target.value) : '')}
                    placeholder="8000"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Sotish narxi
                  </label>
                  <input
                    type="number"
                    value={barcodeSalePrice}
                    onChange={(e) => setBarcodeSalePrice(e.target.value ? Number(e.target.value) : '')}
                    placeholder="10500"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Yaroqlilik muddati
                  </label>
                  <input
                    type="date"
                    value={barcodeExpiryDate}
                    onChange={(e) => setBarcodeExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Yetkazib beruvchi
                  </label>
                  <input
                    type="text"
                    list="supplier-list-bc"
                    value={barcodeSupplier}
                    onChange={(e) => setBarcodeSupplier(e.target.value)}
                    placeholder="Masalan: Toshkent Savdo MCHJ"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                  />
                  <datalist id="supplier-list-bc">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Qabul qilinayotgan filial
                  </label>
                  <select
                    value={barcodeBranch}
                    onChange={(e) => setBarcodeBranch(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold focus:outline-none"
                  >
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Kirim sanasi
                  </label>
                  <input
                    type="date"
                    value={barcodeArrivalDate}
                    onChange={(e) => setBarcodeArrivalDate(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                <div className="text-xs text-stone-500">
                  {matchedProduct && (
                    <span>
                      Kutilayotgan yangi qoldiq:{' '}
                      <b className="text-stone-900 font-mono">
                        {(matchedProduct.stock_quantity || 0) + (Number(barcodeQty) || 0)} dona
                      </b>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Bekor qilish
                  </button>

                  <button
                    type="button"
                    disabled={isSavingBarcode}
                    onClick={handleSaveBarcodeInbound}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-sm flex items-center gap-1.5"
                  >
                    {isSavingBarcode && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isBatchScanMode ? '➕ Partiyaga qo‘shish' : '📥 Omborga qabul qilish'}</span>
                  </button>
                </div>
              </div>

              {/* If Batch Scan Mode Active -> Display Cart */}
              {isBatchScanMode && batchScanCart.length > 0 && (
                <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-heading font-black text-xs text-stone-900 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-blue-600" />
                      <span>KETMA-KET SKANERLANGAN TOVARLAR ({batchScanCart.length} xil)</span>
                    </h5>
                    <button
                      type="button"
                      onClick={() => setBatchScanCart([])}
                      className="text-[11px] text-red-600 hover:text-red-700 font-bold cursor-pointer"
                    >
                      Tozalash
                    </button>
                  </div>

                  <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-200 bg-white">
                    {batchScanCart.map((it, idx) => (
                      <div key={idx} className="p-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-stone-900">{it.productName}</span>
                          <span className="text-[10px] font-mono text-stone-400 ml-2">{it.barcode}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-stone-900">{it.quantity} dona</span>
                          <span className="text-stone-500">{(it.costPrice || 0).toLocaleString()} so‘m</span>
                          <button
                            type="button"
                            onClick={() => setBatchScanCart(batchScanCart.filter((_, i) => i !== idx))}
                            className="text-stone-400 hover:text-red-600 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingBarcode}
                      onClick={handleConfirmBatchCart}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      {isSavingBarcode && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      <span>✅ Butun partiyani saqlash ({batchScanCart.length} xil)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: QO'LDA KIRITISH (MANUAL MULTI-ITEM & CATALOG)          */}
          {/* ============================================================== */}
          {activeTab === 'manual' && (
            <ManualCatalogInboundView
              products={products}
              suppliers={suppliers}
              onSaveInbound={handleSaveManualCatalogInbound}
              isSaving={isSavingManual}
              showToast={showToast}
              onBackToHub={() => setActiveTab('hub')}
              onOpenSupplierModal={() => setShowSupplierCreateModal(true)}
            />
          )}

          {/* ============================================================== */}
          {/* TAB 3: NAKLADNOY (AI OCR)                                      */}
          {/* ============================================================== */}
          {activeTab === 'ocr' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex items-center justify-between pb-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('hub')}
                  className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-purple-800" />
                  <span>← Bosh menyu</span>
                </button>
                <span className="text-[11px] text-purple-900 font-bold bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                  AI OCR Nakladnoy skaneri (~95% aniqlik)
                </span>
              </div>

              <div className="border-2 border-dashed border-purple-200 rounded-3xl p-8 text-center space-y-4 bg-purple-50/40">
                <div className="w-14 h-14 rounded-3xl bg-purple-600 text-white flex items-center justify-center mx-auto shadow-md">
                  <Camera className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="font-heading font-black text-sm text-stone-900">
                    Qog‘oz Nakladnoy yoki Fakturani rasmga oling / yuklang
                  </h4>
                  <p className="text-xs text-stone-500 max-w-md mx-auto mt-1">
                    Google Gemini AI Vision OCR (Gemini 3 Flash & Ultra OCR) orqali yetkazib beruvchi, mahsulotlar ro‘yxati, miqdorlari va kelish narxlari avtomatik ajratib olinadi.
                  </p>
                </div>

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  capture="environment"
                  onChange={handleWaybillFileUpload}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.heic,.heif,application/pdf"
                  onChange={handleWaybillFileUpload}
                  className="hidden"
                />

                {isAnalyzingOcr || ocrProgress.status === 'running' || ocrProgress.status === 'error' ? (
                  <div className="w-full max-w-lg mx-auto p-5 bg-white border border-purple-200/90 rounded-3xl shadow-lg space-y-4 animate-in fade-in">
                    {/* Header: Stage Title & Actions */}
                    <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {ocrProgress.status === 'error' ? (
                          <div className="w-7 h-7 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                            <X className="w-4 h-4 stroke-[3]" />
                          </div>
                        ) : ocrProgress.percent === 100 ? (
                          <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 animate-bounce">
                            <Check className="w-4 h-4 stroke-[3]" />
                          </div>
                        ) : (
                          <div className="w-7 h-7 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          </div>
                        )}
                        <div className="text-left min-w-0">
                          <h5 className="font-heading font-black text-xs text-stone-900 truncate">
                            {ocrProgress.stageTitle || 'AI Nakladnoyni tahlil qilmoqda...'}
                          </h5>
                          <p className="text-[11px] text-stone-500 truncate">
                            {ocrProgress.stageSubtitle || 'Iltimos, kuting...'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {ocrProgress.status === 'running' && (
                          <span className="font-mono text-[11px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                            ⏳ {ocrProgress.elapsedSeconds}s
                          </span>
                        )}
                        {ocrProgress.status === 'running' && (
                          <button
                            type="button"
                            onClick={cancelOcrAnalysis}
                            className="px-2.5 py-1 bg-stone-100 hover:bg-red-50 hover:text-red-700 text-stone-600 rounded-xl text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            Bekor qilish
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Smooth Progress Bar with Real Live Percentage */}
                    {ocrProgress.status !== 'error' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[11px] font-bold text-stone-600">Jarayon holati:</span>
                          <span className="font-mono font-black text-xs text-purple-900 bg-purple-100/70 px-2 py-0.5 rounded-lg">
                            {ocrProgress.percent}%
                          </span>
                        </div>
                        <div className="w-full bg-stone-100 h-3 rounded-full overflow-hidden p-0.5 border border-stone-200/80">
                          <div
                            className="h-full rounded-full transition-all duration-150 ease-out bg-linear-to-r from-purple-600 via-indigo-600 to-emerald-500 shadow-xs"
                            style={{ width: `${Math.max(2, ocrProgress.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Stage Steps Indicator Pills */}
                    {ocrProgress.status !== 'error' && (
                      <div className="grid grid-cols-4 gap-1 text-[10px] font-bold text-center">
                        <div
                          className={`py-1 px-1.5 rounded-lg border transition-all ${
                            ocrProgress.percent >= 10
                              ? 'bg-purple-100/80 text-purple-900 border-purple-200'
                              : 'bg-stone-50 text-stone-400 border-stone-200'
                          }`}
                        >
                          1. Yuklash
                        </div>
                        <div
                          className={`py-1 px-1.5 rounded-lg border transition-all ${
                            ocrProgress.percent >= 50
                              ? 'bg-purple-100/80 text-purple-900 border-purple-200'
                              : 'bg-stone-50 text-stone-400 border-stone-200'
                          }`}
                        >
                          2. AI OCR
                        </div>
                        <div
                          className={`py-1 px-1.5 rounded-lg border transition-all ${
                            ocrProgress.percent >= 80
                              ? 'bg-purple-100/80 text-purple-900 border-purple-200'
                              : 'bg-stone-50 text-stone-400 border-stone-200'
                          }`}
                        >
                          3. Baza & Rasm
                        </div>
                        <div
                          className={`py-1 px-1.5 rounded-lg border transition-all ${
                            ocrProgress.percent >= 99
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-stone-50 text-stone-400 border-stone-200'
                          }`}
                        >
                          4. Natija
                        </div>
                      </div>
                    )}

                    {/* Compression & File stats */}
                    {ocrCompressStats && ocrProgress.status !== 'error' && (
                      <div className="flex items-center justify-between text-[11px] text-stone-600 bg-stone-50 px-3 py-1.5 rounded-xl border border-stone-200/60">
                        <span>⚡ Canvas tezkor siqish:</span>
                        <span className="font-mono font-bold text-stone-800">
                          {ocrCompressStats.orig}KB → {ocrCompressStats.opt}KB ({ocrCompressStats.ratio})
                        </span>
                      </div>
                    )}

                    {/* Error State with Retry Button */}
                    {ocrProgress.status === 'error' && (
                      <div className="space-y-3 pt-1">
                        <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-800 text-left">
                          <p className="font-bold">❌ Nakladnoyni o‘qib bo‘lmadi:</p>
                          <p className="text-[11px] text-red-700 mt-1">
                            {ocrProgress.errorMessage || 'Tasvir xira yoki noto‘g‘ri formatda bo‘lishi mumkin.'}
                          </p>
                        </div>

                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleRetryLastUpload}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Qayta urinish</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Boshqa rasm yuklash
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 pt-2">
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                      {/* 1. CAMERA: Rasmga olish */}
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-purple-600/30 active:scale-95 transition-all"
                      >
                        <Camera className="w-4 h-4" />
                        <span>📷 Rasmga olish</span>
                      </button>

                      {/* 2. PDF / FAYL: PDF/Fayl tanlash */}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full sm:w-auto px-6 py-3.5 bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 rounded-2xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95 transition-all"
                      >
                        <Upload className="w-4 h-4 text-purple-400" />
                        <span>📁 PDF / Fayl tanlash</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          // Demo scan simulation (ONLY triggered when clicking demo button)
                          setIsAnalyzingOcr(true);
                          startSmoothProgressEngine();
                          setTimeout(async () => {
                            try {
                              const parsed = await quickAccessService.processWaybillOcr({
                                isDemo: true,
                                fileName: 'demo_nakladnoy.jpg',
                              });
                              stopOcrTimers();
                              setOcrProgress((prev) => ({
                                ...prev,
                                percent: 100,
                                stageTitle: '✅ Tahlil tugadi',
                                stageSubtitle: 'Demo nakladnoy ma’lumotlari tayyorlandi!',
                                status: 'success',
                              }));
                              await new Promise((r) => setTimeout(r, 400));
                              setOcrResult(parsed);
                              setShowOcrVerifyModal(true);
                            } finally {
                              setIsAnalyzingOcr(false);
                              stopOcrTimers();
                            }
                          }, 800);
                        }}
                        className="w-full sm:w-auto px-4 py-3 bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 rounded-2xl text-xs font-bold cursor-pointer transition-all"
                      >
                        🧪 Demo sinash
                      </button>
                    </div>

                    {/* OCR Detectable Highlights */}
                    <div className="pt-2 border-t border-purple-100 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-stone-600">
                      <span className="font-bold text-stone-700">AI OCR aniqlaydi:</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">📦 Mahsulot nomi</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">🔢 Barcode/EAN</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">🏷️ SKU</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">⚖️ Miqdor & Birlik</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">💰 Kelish narxi</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">🏢 Ta’minotchi</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">📅 Sana & №</span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-100 text-purple-900 font-medium">💵 Jami summa</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Notice */}
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl text-xs text-amber-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <b>Xavfsiz qabul qilish:</b> AI OCR orqali o‘qilgan tovarlar avtomatik bazaga yozilmaydi. Avval har bir qator narxi, miqdori va bazadagi mavjudligi tekshirish oynasida ko‘rsatiladi.
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: KIRIMLAR TARIXI VA REVERSAL                             */}
          {/* ============================================================== */}
          {activeTab === 'history' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('hub')}
                    className="p-1.5 sm:px-3 sm:py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Bosh menyu</span>
                  </button>
                  <div>
                    <h4 className="font-heading font-black text-xs text-stone-900 uppercase">
                      Barcha o‘tgan kirimlar jurnali ({receipts.length} ta)
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Kirim tafsilotlarini ko‘rish, chek chop etish yoki xato kiritilgan bo‘lsa bekor qilish (reversal)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={refreshData}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-xl text-xs font-bold text-stone-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>

              {receipts.length === 0 ? (
                <div className="p-8 text-center text-stone-400 border border-stone-200 rounded-2xl">
                  Hozircha tovar kirimlari amalga oshirilmagan.
                </div>
              ) : (
                <div className="border border-stone-200 rounded-2xl overflow-hidden divide-y divide-stone-100 bg-white">
                  {receipts.map((rc) => {
                    const isReversed = rc.status === 'REVERSED';
                    return (
                      <div
                        key={rc.id}
                        className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isReversed ? 'bg-red-50/40 opacity-80' : 'hover:bg-stone-50/80'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs text-stone-900">
                              {rc.invoiceNumber ? `Nakladnoy № ${rc.invoiceNumber}` : rc.receiptNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                rc.type === 'barcode'
                                  ? 'bg-blue-100 text-blue-800'
                                  : rc.type === 'waybill_ocr'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {rc.type === 'barcode' ? 'Shtrix-kod' : rc.type === 'waybill_ocr' ? 'AI Nakladnoy' : 'Qo‘lda'}
                            </span>

                            {/* Status (Requirement 8) */}
                            {isReversed ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-red-100 text-red-800 border border-red-200">
                                🔴 Bekor qilindi
                              </span>
                            ) : rc.status === 'CONFIRMED' ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                🟢 Qabul qilindi
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                                🟡 Tekshirilmoqda
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-stone-600">
                            <b>Yetkazib beruvchi:</b> {rc.supplier || 'Noma’lum'} &bull; <b>Sana:</b> {rc.arrivalDate} &bull;{' '}
                            <b>Qabul qildi:</b> {rc.createdBy || 'Admin'} &bull; <b>Filial:</b> {rc.branch}
                          </div>

                          {isReversed && rc.reversalReason && (
                            <div className="text-[11px] text-red-700 font-medium">
                              Bekor qilish sababi: {rc.reversalReason} ({rc.reversedBy || 'Admin'})
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <div className="text-right">
                            <div className="font-mono font-black text-sm text-stone-900">
                              {rc.totalCostAmount.toLocaleString()} so‘m
                            </div>
                            <div className="text-[11px] text-stone-500 font-mono">
                              {rc.items?.length || 0} xil &bull; {rc.totalItemsCount} dona
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePrintReceipt(rc)}
                              title="Chekni chop etish"
                              className="p-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>

                            {!isReversed && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedReceipt(rc);
                                  setIsReversalModalOpen(true);
                                }}
                                className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>Bekor qilish</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: BUYURTMA TAVSIYALARI (REORDER RECOMMENDATIONS)          */}
          {/* ============================================================== */}
          {activeTab === 'reorder' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div>
                <h4 className="font-heading font-black text-xs text-stone-900 uppercase">
                  Tugayotgan tovarlar va buyurtma tavsiyalari (30 kunlik tezlik)
                </h4>
                <p className="text-[11px] text-stone-500">
                  O‘rtacha kunlik sotuv tezligiga asoslangan holda avtomatik hisoblangan ehtiyoj
                </p>
              </div>

              {reorders.length === 0 ? (
                <div className="p-8 text-center text-stone-400 border border-stone-200 rounded-2xl bg-emerald-50/30">
                  Hamma tovarlar yetarli miqdorda mavjud. Tugayotgan tovarlar yo‘q.
                </div>
              ) : (
                <div className="border border-stone-200 rounded-2xl overflow-hidden divide-y divide-stone-100 bg-white">
                  {reorders.map((rec) => (
                    <div key={rec.productId} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-stone-900">{rec.productName}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-black uppercase ${
                              rec.status === 'CRITICAL'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {rec.status === 'CRITICAL' ? 'Tugagan' : `${rec.daysUntilStockout} kun qoldi`}
                          </span>
                        </div>
                        <div className="text-[10px] text-stone-400 font-mono">
                          Mavjud: {rec.currentStock} dona &bull; Kunlik sotuv: {rec.dailyAverageSales} dona &bull; Min chegara: {rec.minStock} dona
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-[10px] text-stone-400">Tavsiya miqdor:</div>
                          <div className="font-mono font-black text-xs text-blue-700">
                            +{rec.recommendedOrderQuantity} dona
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const p = products.find((x) => x.id === rec.productId);
                            if (p) {
                              setActiveTab('manual');
                              handleAddProductToManualTable(p);
                              showToast(`${rec.productName} kirim ro‘yxatiga qo‘shildi`, 'info');
                            }
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-2xs"
                        >
                          Kirimga qo‘shish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 6: FILIALLARARO KO'CHIRISH (STOCK TRANSFER)               */}
          {/* ============================================================== */}
          {activeTab === 'transfer' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="p-4 bg-cyan-50/70 border border-cyan-200 rounded-2xl space-y-3">
                <h4 className="font-heading font-black text-xs text-cyan-950 uppercase flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-cyan-700" />
                  <span>Filiallar o‘rtasida tovar ko‘chirish (Transfer)</span>
                </h4>
                <p className="text-xs text-cyan-900">
                  Tovar bir filial omboridan ikkinchisiga o‘tkaziladi va ikkala filial harakatlar jurnaliga avtomatik yoziladi.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-[10px] font-bold text-cyan-950 uppercase mb-1">
                      Mahsulotni tanlang *
                    </label>
                    <select
                      value={transferProductId}
                      onChange={(e) => setTransferProductId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-cyan-300 rounded-xl text-xs font-semibold focus:outline-none"
                    >
                      <option value="">-- Mahsulot tanlang --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name_uz || p.nameUz} (Omborda: {p.stock_quantity || 0} dona)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-cyan-950 uppercase mb-1">
                      Ko‘chirilayotgan miqdor *
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={transferQuantity}
                      onChange={(e) => setTransferQuantity(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3 py-2 bg-white border border-cyan-300 rounded-xl text-xs font-bold focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-cyan-950 uppercase mb-1">
                      Chiquvchi filial (Qayerdan) *
                    </label>
                    <select
                      value={transferFromBranch}
                      onChange={(e) => setTransferFromBranch(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-cyan-300 rounded-xl text-xs font-semibold focus:outline-none"
                    >
                      {availableBranches.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-cyan-950 uppercase mb-1">
                      Kiruvchi filial (Qayerga) *
                    </label>
                    <select
                      value={transferToBranch}
                      onChange={(e) => setTransferToBranch(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-cyan-300 rounded-xl text-xs font-semibold focus:outline-none"
                    >
                      {availableBranches.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-cyan-950 uppercase mb-1">
                    Ko‘chirish sababi / Izoh
                  </label>
                  <input
                    type="text"
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Masalan: Filial ehtiyoji"
                    className="w-full px-3 py-2 bg-white border border-cyan-300 rounded-xl text-xs font-medium focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={isTransferring}
                    onClick={handleStockTransfer}
                    className="px-5 py-2.5 bg-cyan-700 hover:bg-cyan-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    {isTransferring && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>Tovarni ko‘chirishni tasdiqlash</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 7: XARID BUYURTMALARI (PURCHASE ORDERS)                    */}
          {/* ============================================================== */}
          {activeTab === 'purchase_orders' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl">
                <div>
                  <h4 className="font-heading font-black text-sm text-indigo-950 flex items-center gap-2">
                    <Truck className="w-4 h-4 text-indigo-600" />
                    <span>Ta’minotchilarga xarid buyurtmalari (B2B Purchase Orders)</span>
                  </h4>
                  <p className="text-xs text-indigo-900/80 mt-0.5">
                    Yetkazib beruvchilardan tovar buyurtma qilish, kutilayotgan yuklarni nazorat qilish va 1-bosqichda omborga qabul qilish.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowNewPoModal(true)}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Yangi xarid buyurtmasi</span>
                </button>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                {(['ALL', 'ORDERED', 'RECEIVED', 'CANCELLED'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPoFilter(st)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                      poFilter === st
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {st === 'ALL'
                      ? `Barchasi (${purchaseOrders.length})`
                      : st === 'ORDERED'
                      ? `Kutilmoqda (${purchaseOrders.filter((p) => p.status === 'ORDERED').length})`
                      : st === 'RECEIVED'
                      ? `Qabul qilingan (${purchaseOrders.filter((p) => p.status === 'RECEIVED').length})`
                      : `Bekor qilingan (${purchaseOrders.filter((p) => p.status === 'CANCELLED').length})`}
                  </button>
                ))}
              </div>

              {/* Orders List */}
              {purchaseOrders.filter((po) => poFilter === 'ALL' || po.status === poFilter).length === 0 ? (
                <div className="p-8 text-center bg-stone-50 border border-dashed border-stone-200 rounded-2xl space-y-2">
                  <Truck className="w-8 h-8 text-stone-400 mx-auto" />
                  <p className="text-xs font-bold text-stone-600">Hozircha xarid buyurtmalari mavjud emas</p>
                  <p className="text-[11px] text-stone-400">
                    Yuqoridagi tugma orqali ta’minotchiga yangi xarid buyurtmasini shakllantiring.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {purchaseOrders
                    .filter((po) => poFilter === 'ALL' || po.status === poFilter)
                    .map((po) => {
                      const isOrdered = po.status === 'ORDERED';
                      const isReceived = po.status === 'RECEIVED';

                      return (
                        <div
                          key={po.id}
                          className={`p-4 rounded-2xl border transition-all space-y-3 ${
                            isOrdered
                              ? 'bg-white border-indigo-200 shadow-2xs hover:shadow-xs'
                              : isReceived
                              ? 'bg-emerald-50/40 border-emerald-200'
                              : 'bg-stone-50 border-stone-200 opacity-75'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-heading font-black text-xs text-stone-900">
                                  #{po.orderNumber}
                                </span>
                                <span className="text-xs font-bold text-indigo-700">
                                  {po.supplierName}
                                </span>
                                {po.supplierPhone && (
                                  <span className="text-[11px] text-stone-400 font-mono">
                                    {po.supplierPhone}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-stone-400 mt-0.5">
                                Tuzilgan sana: {new Date(po.createdAt).toLocaleDateString()} {new Date(po.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &bull; Mas’ul: {po.createdByName || 'Admin'}
                                {po.expectedDeliveryDate && ` &bull; Kutilayotgan yetkazish: ${po.expectedDeliveryDate}`}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
                                  isOrdered
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : isReceived
                                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                    : 'bg-stone-200 text-stone-700'
                                }`}
                              >
                                {isOrdered ? '⏳ Kutilmoqda' : isReceived ? '✅ Qabul qilingan' : '❌ Bekor qilingan'}
                              </span>

                              {isOrdered && (
                                <button
                                  type="button"
                                  disabled={isReceivingPoId === po.id}
                                  onClick={async () => {
                                    setIsReceivingPoId(po.id);
                                    try {
                                      const res = await quickAccessService.receivePurchaseOrder(po.id);
                                      if (res.success) {
                                        showToast(`✅ #${po.orderNumber} omborga muvaffaqiyatli qabul qilindi!`, 'success');
                                        refreshData();
                                        onSuccess?.();
                                      } else {
                                        showToast(res.error || 'Qabul qilishda xatolik', 'error');
                                      }
                                    } catch (err: any) {
                                      showToast('Xatolik: ' + err.message, 'error');
                                    } finally {
                                      setIsReceivingPoId(null);
                                    }
                                  }}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer shadow-xs active:scale-95 transition-all"
                                >
                                  {isReceivingPoId === po.id ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Omborga qabul qilish</span>
                                </button>
                              )}

                              {isOrdered && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (window.confirm(`#${po.orderNumber} xarid buyurtmasini bekor qilishni tasdiqlaysizmi?`)) {
                                      await quickAccessService.updatePurchaseOrderStatus(po.id, 'CANCELLED');
                                      showToast('Buyurtma bekor qilindi', 'info');
                                      refreshData();
                                    }
                                  }}
                                  className="px-2.5 py-1.5 bg-stone-100 hover:bg-red-50 hover:text-red-700 text-stone-600 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                                >
                                  Bekor qilish
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Items table */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="text-stone-400 text-[10px] font-bold border-b border-stone-100">
                                  <th className="py-1">Mahsulot</th>
                                  <th className="py-1 text-right">Miqdor</th>
                                  <th className="py-1 text-right">Kelish narxi</th>
                                  <th className="py-1 text-right">Jami summa</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-50">
                                {po.items.map((it, idx) => (
                                  <tr key={idx} className="text-stone-800">
                                    <td className="py-1 font-semibold">{it.productName}</td>
                                    <td className="py-1 text-right font-mono font-bold">
                                      {it.expectedQuantity} {it.unit || 'dona'}
                                    </td>
                                    <td className="py-1 text-right font-mono text-stone-600">
                                      {(it.unitCostPrice || 0).toLocaleString()} so‘m
                                    </td>
                                    <td className="py-1 text-right font-mono font-black text-indigo-900">
                                      {(it.totalCost || 0).toLocaleString()} so‘m
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-xs">
                            <div className="text-[11px] text-stone-500">
                              {po.notes && <span>Izoh: <i>{po.notes}</i></span>}
                              {po.receivedAt && (
                                <span className="block text-emerald-700 font-bold">
                                  Qabul qilingan sana: {new Date(po.receivedAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>

                            <div className="text-right">
                              <span className="text-[10px] text-stone-400 block">Jami summa:</span>
                              <span className="font-heading font-black text-sm text-indigo-950">
                                {(po.totalExpectedAmount || 0).toLocaleString()} so‘m
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* MODAL: CREATE NEW PURCHASE ORDER */}
              {showNewPoModal && (
                <div className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3">
                  <div className="bg-white rounded-3xl p-5 max-w-xl w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                    <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                          <Truck className="w-4 h-4" />
                        </div>
                        <h3 className="font-heading font-black text-sm text-stone-900">
                          Yangi xarid buyurtmasi tuzish
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowNewPoModal(false)}
                        className="p-1.5 text-stone-400 hover:text-stone-800 rounded-xl"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                          Yetkazib beruvchi *
                        </label>
                        <select
                          value={newPoSupplierId}
                          onChange={(e) => setNewPoSupplierId(e.target.value)}
                          className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                        >
                          <option value="">-- Ta’minotchini tanlang --</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} {s.phone ? `(${s.phone})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                            Kutilayotgan yetkazish sanasi
                          </label>
                          <input
                            type="date"
                            value={newPoDeliveryDate}
                            onChange={(e) => setNewPoDeliveryDate(e.target.value)}
                            className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                            Izoh / Eslatma
                          </label>
                          <input
                            type="text"
                            placeholder="Shoshilinch partiya..."
                            value={newPoNotes}
                            onChange={(e) => setNewPoNotes(e.target.value)}
                            className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Add Product Line to PO */}
                      <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
                        <span className="text-[10px] font-bold text-stone-600 uppercase block">
                          Buyurtmaga mahsulot qo‘shish:
                        </span>
                        <div className="flex gap-2">
                          <select
                            id="po-product-selector"
                            defaultValue=""
                            className="flex-1 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                          >
                            <option value="">-- Mahsulot tanlang --</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name_uz || p.nameUz} ({p.cost_price || p.costPrice || 0} so‘m)
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              const sel = document.getElementById('po-product-selector') as HTMLSelectElement;
                              if (!sel || !sel.value) return;
                              const prod = products.find((p) => p.id === sel.value);
                              if (!prod) return;

                              const cost = Number(prod.cost_price || prod.costPrice) || Math.round(prod.price * 0.75);
                              setNewPoItems([
                                ...newPoItems,
                                {
                                  productId: prod.id,
                                  productName: prod.name_uz || prod.nameUz,
                                  barcode: prod.barcode,
                                  expectedQuantity: 20,
                                  unitCostPrice: cost,
                                  totalCost: cost * 20,
                                  unit: prod.unit || 'dona',
                                },
                              ]);
                              sel.value = '';
                            }}
                            className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Qo‘shish
                          </button>
                        </div>
                      </div>

                      {/* Chosen items list */}
                      {newPoItems.length > 0 && (
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {newPoItems.map((item, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 bg-white border border-stone-200 rounded-xl flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex-1 min-w-0">
                                <div className="font-bold truncate">{item.productName}</div>
                                <div className="text-[10px] text-stone-400 font-mono">
                                  Tannarx: {item.unitCostPrice.toLocaleString()} so‘m
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min="1"
                                  value={item.expectedQuantity}
                                  onChange={(e) => {
                                    const val = Math.max(1, Number(e.target.value) || 1);
                                    const updated = [...newPoItems];
                                    updated[idx] = {
                                      ...item,
                                      expectedQuantity: val,
                                      totalCost: val * item.unitCostPrice,
                                    };
                                    setNewPoItems(updated);
                                  }}
                                  className="w-16 px-2 py-1 bg-stone-50 border rounded-lg text-center font-mono font-bold text-xs"
                                />
                                <span className="text-[10px] text-stone-500 font-bold">{item.unit || 'dona'}</span>

                                <span className="font-mono font-black text-indigo-900 w-24 text-right">
                                  {item.totalCost.toLocaleString()}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewPoItems(newPoItems.filter((_, i) => i !== idx));
                                  }}
                                  className="p-1 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="p-3 bg-indigo-50/70 rounded-2xl flex items-center justify-between text-xs">
                        <span className="font-bold text-indigo-950">Kutilayotgan umumiy summa:</span>
                        <span className="font-heading font-black text-sm text-indigo-900">
                          {newPoItems.reduce((sum, it) => sum + it.totalCost, 0).toLocaleString()} so‘m
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
                      <button
                        type="button"
                        onClick={() => setShowNewPoModal(false)}
                        className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Bekor qilish
                      </button>

                      <button
                        type="button"
                        disabled={!newPoSupplierId || newPoItems.length === 0}
                        onClick={async () => {
                          const sup = suppliers.find((s) => s.id === newPoSupplierId);
                          if (!sup) {
                            showToast('Iltimos yetkazib beruvchini tanlang', 'error');
                            return;
                          }
                          if (newPoItems.length === 0) {
                            showToast('Kamida 1 ta mahsulot kiriting', 'error');
                            return;
                          }

                          const res = await quickAccessService.createPurchaseOrder({
                            supplierId: sup.id,
                            supplierName: sup.name,
                            supplierPhone: sup.phone,
                            items: newPoItems,
                            notes: newPoNotes,
                            expectedDeliveryDate: newPoDeliveryDate || undefined,
                          });

                          if (res.success) {
                            showToast('✅ Xarid buyurtmasi muvaffaqiyatli shakllantirildi!', 'success');
                            setShowNewPoModal(false);
                            setNewPoItems([]);
                            setNewPoSupplierId('');
                            setNewPoNotes('');
                            refreshData();
                          } else {
                            showToast(res.error || 'Xatolik yuz berdi', 'error');
                          }
                        }}
                        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer shadow-xs"
                      >
                        Buyurtmani tasdiqlash
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ================================================================ */}
      {/* SUB-MODAL: OCR VERIFICATION AND AUDIT WINDOW (Requirement 13)    */}
      {/* ================================================================ */}
      {showOcrVerifyModal && ocrResult && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-2xl w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <div>
                <h3 className="font-heading font-black text-sm text-stone-900 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-purple-600" />
                  <span>NAKLADNOY AUDITI VA TEKSHIRISH OYNASI</span>
                </h3>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <span className="text-xs text-stone-500">
                    Yetkazib beruvchi: <b className="text-stone-900">{ocrResult.supplier}</b> &bull; Hujjat: {ocrResult.invoiceNumber || 'Raqamsiz'} &bull; Sana: {ocrResult.invoiceDate}
                  </span>
                  {ocrResult.modelUsed && (
                    <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded-md text-[10px] font-bold">
                      ⚡ {ocrResult.modelUsed.replace('models/', '')} {ocrResult.processingTimeMs ? `(${(ocrResult.processingTimeMs / 1000).toFixed(1)}s)` : ''}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOcrVerifyModal(false)}
                className="p-1 text-stone-400 hover:text-stone-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Arithmetic & Review Discrepancy Alert */}
            {ocrResult.errors && ocrResult.errors.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl space-y-1 animate-in fade-in">
                <div className="flex items-center gap-1.5 text-amber-900 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Diqqat: Nakladnoy hisob-kitoblarida tafovut aniqlandi (tekshirish tavsiya etiladi):</span>
                </div>
                <ul className="list-disc list-inside text-[11px] text-amber-800 space-y-0.5 pl-1">
                  {ocrResult.errors.map((errStr: string, eIdx: number) => (
                    <li key={eIdx}>{errStr}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Extracted table */}
            <div className="border border-stone-200 rounded-2xl overflow-hidden divide-y divide-stone-200 bg-stone-50">
              {ocrResult.items.map((it, idx) => {
                const isKg = it.unitType === 'kg';
                const isPkg = it.unitType === 'block' || it.unitType === 'box' || it.unitType === 'pack';
                const unitLabel = isKg 
                  ? 'kg' 
                  : it.unitType === 'block' 
                  ? 'blok' 
                  : it.unitType === 'box' 
                  ? 'karobka' 
                  : it.unitType === 'pack' 
                  ? 'pachka' 
                  : it.unitType === 'qop' 
                  ? 'qop' 
                  : it.unitType === 'litr' 
                  ? 'litr' 
                  : it.unitType === 'ml' 
                  ? 'ml' 
                  : it.unitType === 'gramm' 
                  ? 'gramm' 
                  : (it.unit || 'dona');
                const profitMargin = it.salePrice && it.unitCostPrice 
                  ? Math.round(((it.salePrice - it.unitCostPrice) / it.salePrice) * 100) 
                  : 0;

                return (
                  <div key={it.id || idx} className="p-4 bg-white space-y-3.5 text-xs">
                    {/* Header: Product name, Barcode & Status */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex-1 flex items-center gap-2 flex-wrap">
                        <input
                          type="text"
                          value={it.productName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOcrResult({
                              ...ocrResult,
                              items: ocrResult.items.map((x, i) => (i === idx ? normalizeOcrItem(x, { productName: val }) : x)),
                            });
                          }}
                          placeholder="Mahsulot nomi"
                          className="font-bold text-stone-900 bg-stone-50 border border-stone-200 px-2.5 py-1.5 rounded-lg text-xs focus:bg-white focus:outline-blue-500 flex-1 min-w-[200px]"
                        />
                        {/* Match Status Badge - Requirement 3 */}
                        {it.isMatched ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                              (it.matchScore ?? 96) >= 95
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}
                          >
                            {(it.matchScore ?? 96) >= 95
                              ? `🟢 95–100% Avtomatik bog‘landi (${it.matchScore ?? 98}%)`
                              : `🟡 80–94% Tekshirish tavsiya etiladi (${it.matchScore ?? 90}%)`}
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 bg-red-50 text-red-700 border border-red-200">
                            🔴 &lt;80% Qo‘lda tasdiqlash • 🆕 Yangi mahsulot
                          </span>
                        )}

                        {it.isMatched && (
                          <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                            Old: {it.previousStock || 0} + Keldi: +{it.totalUnits || it.quantity} = Yangi: {it.newStock} {unitLabel}
                          </span>
                        )}

                        {it.bonusQuantity && it.bonusQuantity > 0 ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 bg-purple-100 text-purple-900 border border-purple-300 flex items-center gap-1 shadow-xs">
                            🎁 Stock: {it.totalUnits || it.quantity} | Paid: {it.paidQuantity ?? ((it.totalUnits || it.quantity) - it.bonusQuantity)} | Bonus: +{it.bonusQuantity}
                          </span>
                        ) : null}

                        {it.isBonus && !it.isMatched && (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 bg-red-100 text-red-900 border border-red-300 flex items-center gap-1">
                            ⚠️ Bonus mahsulot! Asosiy mahsulotni tanlang (yangi ochish taqiqlangan)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 text-stone-500 font-mono text-[11px]">
                          <span>Barcode:</span>
                          <input
                            type="text"
                            value={it.barcode || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setOcrResult({
                                ...ocrResult,
                                items: ocrResult.items.map((x, i) => (i === idx ? normalizeOcrItem(x, { barcode: val }) : x)),
                              });
                            }}
                            placeholder="Shtrix-kod"
                            className="w-32 px-2 py-1 bg-stone-50 border border-stone-200 rounded-lg text-[11px] font-mono text-stone-700"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOcrResult({
                              ...ocrResult,
                              items: ocrResult.items.filter((_, i) => i !== idx),
                            });
                          }}
                          className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                          title="Qatorni o‘chirish"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* ========================================================= */}
                    {/* PRODUCT IMAGE SECTION (Auto-Search for NEW products only) */}
                    {/* ========================================================= */}
                    {(() => {
                      const itemKey = it.id || `item-${idx}`;
                      const itemState = itemImageStates[itemKey] || {
                        status: (it.productImage || it.selectedImageUrl) ? 'approved' : 'idle',
                        candidates: [],
                        selectedCandidateIndex: 0,
                        approvedImageUrl: it.productImage || it.selectedImageUrl,
                        currentImage: it.productImage || it.selectedImageUrl,
                      };
                      const activeCandidate = itemState.candidates[itemState.selectedCandidateIndex] || itemState.candidates[0];

                      // REQUIREMENT 4: If existing product, NEVER search or replace image!
                      if (it.isMatched) {
                        return (
                          <div className="flex items-center gap-3 p-2 bg-emerald-50/50 rounded-xl border border-emerald-200">
                            <div className="w-12 h-12 bg-white rounded-lg border border-emerald-300 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                              <img
                                src={it.productImage || itemState.approvedImageUrl || itemState.currentImage || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=100'}
                                alt=""
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div>
                              <div className="text-xs font-bold text-stone-900">{it.productName}</div>
                              <div className="text-[11px] text-emerald-800 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Mavjud mahsulot — bazadagi haqiqiy rasm saqlanadi</span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div className="bg-stone-50/90 rounded-2xl border border-stone-200/90 p-3 space-y-2.5">
                          {/* Top Status Header */}
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black uppercase text-stone-500 flex items-center gap-1">
                                <ImageIcon className="w-3.5 h-3.5 text-stone-600" />
                                <span>Yangi Mahsulot Rasmi:</span>
                              </span>

                              {itemState.status === 'searching' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                  <RefreshCw className="w-3 h-3 animate-spin text-amber-600" />
                                  <span>🔎 Mahsulot rasmi qidirilmoqda...</span>
                                </span>
                              )}

                              {itemState.status === 'found' && activeCandidate && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                  <span>🟢 AI Image Match: {activeCandidate.confidence}% (Rasm topildi)</span>
                                </span>
                              )}

                              {itemState.status === 'approved' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>✅ Rasm tasdiqlangan</span>
                                </span>
                              )}

                              {itemState.status === 'not_found' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                  <span>⚠️ Mos rasm topilmadi</span>
                                </span>
                              )}

                              {itemState.status === 'rejected' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">
                                  <span>❌ Rad etilgan</span>
                                </span>
                              )}

                              {itemState.status === 'error' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">
                                  <span>⚠️ Qidirishda xatolik</span>
                                </span>
                              )}
                            </div>

                            {/* Secondary status badge */}
                            {itemState.status === 'found' && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                🟡 Admin tasdig‘i kutilmoqda
                              </span>
                            )}
                          </div>

                          {/* Body Content based on status */}
                          {itemState.status === 'searching' && (
                            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-stone-200 animate-pulse">
                              <div className="w-20 h-20 bg-stone-200 rounded-xl shrink-0 flex items-center justify-center text-stone-400">
                                <RefreshCw className="w-6 h-6 animate-spin text-stone-400" />
                              </div>
                              <div className="space-y-2 flex-1">
                                <div className="h-3.5 bg-stone-200 rounded w-3/4" />
                                <div className="h-2.5 bg-stone-100 rounded w-1/2" />
                                <div className="text-[11px] text-stone-500">
                                  Internet va rasmiy kataloglardan 3-5 ta mos rasm qidirilmoqda...
                                </div>
                              </div>
                            </div>
                          )}

                          {itemState.status === 'found' && activeCandidate && (
                            <div className="p-3 bg-white rounded-xl border border-stone-200 space-y-3">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                                {/* Large Preview Box */}
                                <div className="relative w-28 h-28 sm:w-32 sm:h-32 bg-stone-50 border border-stone-200 rounded-xl overflow-hidden shrink-0 flex items-center justify-center p-1.5 shadow-2xs">
                                  <img
                                    src={activeCandidate.imageUrl}
                                    alt={activeCandidate.title || it.productName}
                                    className="max-h-full max-w-full object-contain"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=300&auto=format&fit=crop&q=80';
                                    }}
                                  />
                                  <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold">
                                    🟢 {activeCandidate.confidence}%
                                  </div>
                                </div>

                                <div className="flex-1 space-y-2 w-full">
                                  <div>
                                    <div className="text-xs font-bold text-stone-900 line-clamp-1">
                                      {activeCandidate.title || it.productName}
                                    </div>
                                    <div className="text-[11px] text-stone-500 flex items-center gap-2 flex-wrap mt-0.5">
                                      <span>Manba: <b className="text-stone-700">{activeCandidate.sourceDomain || 'internet'}</b></span>
                                      <span>&bull;</span>
                                      <span>Sifat: <b className="font-mono text-stone-700">{activeCandidate.width || 1200}×{activeCandidate.height || 1200}</b></span>
                                    </div>
                                  </div>

                                  {/* Candidate Variations Selector (Requirement 7: 3-5 candidates) */}
                                  {itemState.candidates.length > 1 && (
                                    <div className="space-y-1">
                                      <div className="text-[10px] font-bold text-stone-500 uppercase">
                                        Rasm variantlari ({itemState.candidates.length} ta variant):
                                      </div>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {itemState.candidates.map((cand, cIdx) => (
                                          <button
                                            key={cand.id || cIdx}
                                            type="button"
                                            onClick={() => {
                                              setItemImageStates((prev) => ({
                                                ...prev,
                                                [itemKey]: {
                                                  ...prev[itemKey],
                                                  selectedCandidateIndex: cIdx,
                                                },
                                              }));
                                            }}
                                            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition-all cursor-pointer ${
                                              itemState.selectedCandidateIndex === cIdx
                                                ? 'border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-500/20 shadow-xs'
                                                : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-white'
                                            }`}
                                          >
                                            <img
                                              src={cand.imageUrl}
                                              className="w-4 h-4 object-contain rounded"
                                              alt=""
                                            />
                                            <span>Variant #{cIdx + 1}</span>
                                            <span className={cand.confidence >= 95 ? 'text-emerald-700 font-black' : 'text-stone-500'}>
                                              {cand.confidence}%
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Action Buttons: [ QO'YISH ] [ RAD ETISH ] [ BOSHQA RASM ] */}
                                  <div className="flex items-center gap-2 flex-wrap pt-1">
                                    <button
                                      type="button"
                                      onClick={() => openImageConfirmation(it, activeCandidate, itemKey)}
                                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                      title="Rasmni tasdiqlash va mahsulotga biriktirish"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>✓ QO‘YISH</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleRejectItemImage(itemKey)}
                                      className="px-2.5 py-1.5 bg-white hover:bg-red-50 text-red-600 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                      title="Ushbu nomzodni rad etish"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      <span>✕ RAD ETISH</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handlePromptCustomImageSearch(it, itemKey)}
                                      className="px-2.5 py-1.5 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                      title="Boshqa so'rov bo'yicha qidirish"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                      <span>🔄 BOSHQA RASM</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {itemState.status === 'approved' && (
                            <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200/90 flex items-center justify-between gap-3 flex-wrap">
                              <div className="flex items-center gap-3">
                                <div className="w-14 h-14 bg-white rounded-xl border border-emerald-300 p-1 shrink-0 flex items-center justify-center">
                                  <img
                                    src={itemState.approvedImageUrl || itemState.currentImage}
                                    alt="Approved"
                                    className="max-h-full max-w-full object-contain"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=200&auto=format&fit=crop&q=80';
                                    }}
                                  />
                                </div>
                                <div>
                                  <div className="text-xs font-bold text-stone-900 line-clamp-1">
                                    {it.productName}
                                  </div>
                                  <div className="text-[11px] text-emerald-800 flex items-center gap-1 mt-0.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Mahsulotga rasmiy rasm muvaffaqiyatli biriktirildi</span>
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => triggerItemImageSearch(it, itemKey)}
                                className="px-2.5 py-1 bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                🔄 Qayta qidirish
                              </button>
                            </div>
                          )}

                          {(itemState.status === 'not_found' || itemState.status === 'error' || itemState.status === 'rejected') && (
                            <div className="p-3 bg-white rounded-xl border border-stone-200 flex items-center justify-between gap-3 flex-wrap">
                              <div className="flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <div>
                                  <div className="text-xs font-bold text-stone-800">
                                    {itemState.status === 'rejected' ? 'Nomzod rasm rad etildi' : 'Mos rasm topilmadi'}
                                  </div>
                                  <div className="text-[11px] text-stone-500">
                                    Nomni aniqlashtirib qayta qidiring yoki o‘z qurilmangizdan yuklang
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handlePromptCustomImageSearch(it, itemKey)}
                                  className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Boshqa qidiruv</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTriggerManualUpload(itemKey)}
                                  className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>Qo‘lda yuklash</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* ============================================================== */}
                    {/* PRODUCT MASTER MEMORY & HISTORICAL PRICING COMPARISON CARD */}
                    {/* ============================================================== */}
                    {it.isMatched && (
                      <div className="bg-linear-to-r from-blue-50/90 via-indigo-50/70 to-purple-50/90 p-3 rounded-2xl border border-blue-200/90 space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-black uppercase tracking-wide text-blue-900 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                              <span>Product Master — Avtomatik Narxlar & Ma’lumotlar:</span>
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
                              🏛️ Bazadagi tasdiqlangan mahsulot
                            </span>
                          </div>

                          {it.lastInboundDate && (
                            <span className="text-[10px] text-stone-500 font-medium">
                              Oxirgi kirim: <b>{it.lastInboundDate.slice(0, 10)}</b>
                            </span>
                          )}
                        </div>

                        {/* Side-by-side pricing & difference grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          {/* 1. Oldingi xarid narxi */}
                          <div className="bg-white/95 p-2 rounded-xl border border-stone-200 shadow-2xs">
                            <div className="text-[10px] font-bold text-stone-500 uppercase">Oldingi xarid narxi:</div>
                            <div className="font-extrabold text-stone-900 mt-0.5">
                              {(it.lastPurchasePrice || 0).toLocaleString()} <span className="text-[10px] font-normal text-stone-500">so‘m</span>
                            </div>
                            <div className="text-[9px] text-stone-400 mt-0.5">Tarixiy kirim narxi</div>
                          </div>

                          {/* 2. Yangi nakladnoy xarid narxi */}
                          <div className="bg-white/95 p-2 rounded-xl border border-blue-300 shadow-2xs ring-1 ring-blue-500/20">
                            <div className="text-[10px] font-bold text-blue-700 uppercase">Joriy nakladnoy narxi:</div>
                            <div className="font-extrabold text-blue-900 mt-0.5">
                              {(it.enteredPrice || it.costPrice || 0).toLocaleString()} <span className="text-[10px] font-normal text-blue-600">so‘m</span>
                            </div>
                            <div className="text-[9px] text-blue-600 mt-0.5">1 {unitLabel} uchun xarid narxi</div>
                          </div>

                          {/* 3. Narxlar farqi */}
                          <div className={`p-2 rounded-xl border shadow-2xs ${
                            (it.priceDifference || 0) > 0 
                              ? 'bg-rose-50/90 border-rose-200 text-rose-900' 
                              : ((it.priceDifference || 0) < 0 ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-700')
                          }`}>
                            <div className="text-[10px] font-bold uppercase">Xarid narxi farqi:</div>
                            <div className="font-extrabold mt-0.5">
                              {(it.priceDifference || 0) > 0 ? `+${(it.priceDifference || 0).toLocaleString()} so‘m` : `${(it.priceDifference || 0).toLocaleString()} so‘m`}
                            </div>
                            <div className="text-[9px] font-bold mt-0.5">
                              {(it.priceDifference || 0) > 0 
                                ? `⚠️ +${it.priceDiffPercent || 0}% oshgan` 
                                : ((it.priceDifference || 0) < 0 ? `📉 ${it.priceDiffPercent || 0}% arzonlashgan` : 'O‘zgarishsiz')}
                            </div>
                          </div>

                          {/* 4. Amaldagi sotuv narxi */}
                          <div className="bg-white/95 p-2 rounded-xl border border-emerald-200 shadow-2xs">
                            <div className="text-[10px] font-bold text-emerald-800 uppercase">Amaldagi sotuv narxi:</div>
                            <div className="font-extrabold text-emerald-700 mt-0.5">
                              {(it.currentSalePrice || it.salePrice || 0).toLocaleString()} <span className="text-[10px] font-normal text-emerald-600">so‘m</span>
                            </div>
                            <div className="text-[9px] text-emerald-600 mt-0.5">1 dona chakana sotuv narxi</div>
                          </div>
                        </div>

                        {/* Action buttons for admin */}
                        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-blue-200/60">
                          <span className="text-[10px] font-bold text-stone-600 uppercase">Narx manbasi:</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (it.invoicePurchasePrice) {
                                setOcrResult({
                                  ...ocrResult,
                                  items: ocrResult.items.map((x, i) => i === idx ? normalizeOcrItem(x, { enteredPrice: it.invoicePurchasePrice }) : x),
                                });
                              }
                            }}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition-colors shadow-2xs"
                          >
                            📄 Yangi nakladnoy narxidan foydalanish ({((it.invoicePurchasePrice || it.enteredPrice || 0)).toLocaleString()} so‘m)
                          </button>

                          {it.lastPurchasePrice && it.lastPurchasePrice > 0 && it.lastPurchasePrice !== it.enteredPrice ? (
                            <button
                              type="button"
                              onClick={() => {
                                setOcrResult({
                                  ...ocrResult,
                                  items: ocrResult.items.map((x, i) => i === idx ? normalizeOcrItem(x, { enteredPrice: it.lastPurchasePrice! }) : x),
                                });
                              }}
                              className="px-2.5 py-1 bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 rounded-lg text-[10px] font-bold cursor-pointer transition-colors shadow-2xs"
                            >
                              ⏮️ Oldingi xarid narxini saqlash ({it.lastPurchasePrice.toLocaleString()} so‘m)
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {/* Unit Type Selection & Conversion Configuration */}
                    <div className="bg-stone-50 p-3 rounded-xl border border-stone-200/80 space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-black text-stone-600 uppercase">Qabul birligi:</span>
                          {[
                            { key: 'item', label: '🧴 Dona / Shtuk', unitName: 'dona', base: 'dona' },
                            { key: 'block', label: '📦 Blok', unitName: 'blok', base: 'dona' },
                            { key: 'box', label: '📦 Karobka', unitName: 'karobka', base: 'dona' },
                            { key: 'pack', label: '🧃 Pachka', unitName: 'pachka', base: 'dona' },
                            { key: 'kg', label: '⚖️ Kilogramm (kg)', unitName: 'kg', base: 'kg' },
                            { key: 'gramm', label: '⚖️ Gramm (g)', unitName: 'gramm', base: 'gramm' },
                            { key: 'litr', label: '🥛 Litr (L)', unitName: 'litr', base: 'litr' },
                            { key: 'ml', label: '💧 Millilitr (ml)', unitName: 'ml', base: 'ml' },
                            { key: 'qop', label: '🌾 Qop', unitName: 'qop', base: 'kg' },
                            { key: 'other', label: '🏷️ Boshqa', unitName: 'boshqa', base: 'dona' },
                          ].map((u) => {
                            const isSelected = (it.unitType || 'item') === u.key;
                            return (
                              <button
                                key={u.key}
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const nextPackaging = u.key === 'block' || u.key === 'box' || u.key === 'pack' || u.key === 'qop';
                                  const defaultPkgUnits = (it.existingSavedUnitsPerPackage && it.existingSavedUnitsPerPackage > 0 && it.existingPackageType === u.key)
                                    ? it.existingSavedUnitsPerPackage
                                    : (it.unitsPerPackage && it.unitsPerPackage > 1 
                                        ? it.unitsPerPackage 
                                        : (u.key === 'pack' ? 24 : (u.key === 'block' ? 6 : (u.key === 'box' ? 12 : (u.key === 'qop' ? 50 : 1)))));
                                  
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) =>
                                      i === idx ? normalizeOcrItem(x, { 
                                        unitType: u.key,
                                        unit: u.unitName,
                                        baseUnit: u.base,
                                        isWeightItem: u.key === 'kg',
                                        priceAppliesTo: nextPackaging ? 'package' : 'unit',
                                        unitsPerPackage: nextPackaging ? defaultPkgUnits : 1,
                                      }) : x
                                    ),
                                  });
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer touch-manipulation select-none ${
                                  isSelected
                                    ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-400/40 font-black scale-102'
                                    : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                                }`}
                              >
                                {u.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Stock summary badge */}
                        <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2">
                          <span>Mavjud: <b>{it.previousStock || 0} {isKg ? 'kg' : (isPkg ? 'dona' : (it.unit || 'dona'))}</b></span>
                          <span>→</span>
                          <span>Yangi qoldiq: <b className="text-emerald-700">{it.newStock || 0} {isKg ? 'kg' : (isPkg ? 'dona' : (it.unit || 'dona'))}</b></span>
                        </div>
                      </div>

                      {/* Package Conversion Settings (Blok / Karobka / Pachka / Qop) */}
                      {isPkg ? (
                        <div className="p-3 bg-white rounded-xl border border-blue-200 space-y-3">
                          {/* Saved standard confirmation OR variance warning (Requirement 4 & 8) */}
                          {it.existingSavedUnitsPerPackage && it.existingSavedUnitsPerPackage > 0 ? (
                            it.existingSavedUnitsPerPackage === it.unitsPerPackage ? (
                              <div className="flex items-center justify-between p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg text-xs">
                                <span className="text-emerald-900 font-semibold flex items-center gap-1.5">
                                  <span>🔒</span>
                                  <span>Product Master tasdiqlangan standart: <b>1 {unitLabel} = {it.existingSavedUnitsPerPackage} dona</b> (Avtomatik to‘ldirildi)</span>
                                </span>
                                <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded font-black uppercase">
                                  Standart faol
                                </span>
                              </div>
                            ) : (
                              <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-xl space-y-2 text-xs animate-in fade-in">
                                <div className="flex items-start gap-2 text-amber-950 font-bold">
                                  <span className="text-lg">⚠️</span>
                                  <div>
                                    <span className="block font-black text-amber-900 text-xs">Qadoq tarkibida tafovut aniqlandi!</span>
                                    <span className="text-[11px] text-amber-800 font-medium">
                                      Bazadagi standart: <b>1 {unitLabel} = {it.existingSavedUnitsPerPackage} dona</b>. Yangi kiritilgan: <b>{it.unitsPerPackage} dona</b>.
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-amber-200">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOcrResult({
                                        ...ocrResult,
                                        items: ocrResult.items.map((x, i) =>
                                          i === idx ? normalizeOcrItem(x, { unitsPerPackage: it.existingSavedUnitsPerPackage }) : x
                                        ),
                                      });
                                    }}
                                    className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px] cursor-pointer shadow-2xs"
                                  >
                                    ↩️ Bazadagi standartni tiklash ({it.existingSavedUnitsPerPackage} dona)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOcrResult({
                                        ...ocrResult,
                                        items: ocrResult.items.map((x, i) =>
                                          i === idx ? normalizeOcrItem(x, { existingSavedUnitsPerPackage: it.unitsPerPackage }) : x
                                        ),
                                      });
                                      showToast(`✅ Yangi standart (1 ${unitLabel} = ${it.unitsPerPackage} dona) tasdiqlandi!`, 'success');
                                    }}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-[11px] cursor-pointer shadow-2xs"
                                  >
                                    🔄 Yangi standart sifatida tasdiqlash ({it.unitsPerPackage} dona)
                                  </button>
                                </div>
                              </div>
                            )
                          ) : null}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Standart quti / blok / pachka soni */}
                            <div>
                              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                Kelgan {unitLabel}lar soni:
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={it.packageQuantity || it.quantity || 1}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 1;
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) =>
                                      i === idx ? normalizeOcrItem(x, { packageQuantity: val }) : x
                                    ),
                                  });
                                }}
                                className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold text-sm text-stone-900"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                1 {unitLabel}da nechta dona bor?
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="1"
                                  value={it.unitsPerPackage || (it.unitType === 'block' ? 6 : (it.unitType === 'pack' ? 24 : 12))}
                                  onChange={(e) => {
                                    const val = Number(e.target.value) || 1;
                                    setOcrResult({
                                      ...ocrResult,
                                      items: ocrResult.items.map((x, i) =>
                                        i === idx ? normalizeOcrItem(x, { unitsPerPackage: val }) : x
                                      ),
                                    });
                                  }}
                                  className="w-20 px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold text-sm text-center text-stone-900"
                                />
                                <div className="flex items-center gap-1 flex-wrap">
                                  {[4, 6, 8, 10, 12, 15, 20, 24, 48, 100, 200].map((n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() => {
                                        setOcrResult({
                                          ...ocrResult,
                                          items: ocrResult.items.map((x, i) =>
                                            i === idx ? normalizeOcrItem(x, { unitsPerPackage: n }) : x
                                          ),
                                        });
                                      }}
                                      className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                                        (it.unitsPerPackage || 12) === n
                                          ? 'bg-blue-600 text-white shadow-xs font-black'
                                          : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                                      }`}
                                    >
                                      {n}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Price Attribution */}
                          <div className="pt-2 border-t border-stone-100 space-y-2">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <span className="text-[10px] font-bold text-stone-600 uppercase">
                                Nakladnoydagi narx nimaga tegishli?
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOcrResult({
                                      ...ocrResult,
                                      items: ocrResult.items.map((x, i) =>
                                        i === idx ? normalizeOcrItem(x, { priceAppliesTo: 'package' }) : x
                                      ),
                                    });
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    (it.priceAppliesTo || 'package') === 'package'
                                      ? 'bg-blue-600 text-white shadow-xs'
                                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                                  }`}
                                >
                                  📦 1 {unitLabel} narxi
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOcrResult({
                                      ...ocrResult,
                                      items: ocrResult.items.map((x, i) =>
                                        i === idx ? normalizeOcrItem(x, { priceAppliesTo: 'unit' }) : x
                                      ),
                                    });
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    it.priceAppliesTo === 'unit'
                                      ? 'bg-blue-600 text-white shadow-xs'
                                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                                  }`}
                                >
                                  🧴 1 dona narxi
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                  Xarid narxi ({it.priceAppliesTo === 'unit' ? '1 dona' : `1 ${unitLabel}`}):
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={it.costPriceInput !== undefined ? it.costPriceInput : (it.enteredPrice !== undefined && it.enteredPrice !== null ? String(it.enteredPrice) : '')}
                                  onChange={(e) => {
                                    const raw = e.target.value.replace(/[^0-9.,]/g, '');
                                    const parsed = parseFloat(raw.replace(',', '.'));
                                    const val = !isNaN(parsed) ? parsed : 0;
                                    setOcrResult({
                                      ...ocrResult,
                                      items: ocrResult.items.map((x, i) =>
                                        i === idx ? normalizeOcrItem(x, { enteredPrice: val, costPriceInput: raw, priceSource: 'manual' }) : x
                                      ),
                                    });
                                  }}
                                  onBlur={() => {
                                    setOcrResult({
                                      ...ocrResult,
                                      items: ocrResult.items.map((x, i) => i === idx ? { ...x, costPriceInput: undefined } : x),
                                    });
                                  }}
                                  placeholder="0"
                                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold text-sm text-stone-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-400/20"
                                />
                              </div>

                              {/* Live calculation banner */}
                              <div className="p-2.5 bg-blue-50/80 rounded-xl border border-blue-200 text-[11px] leading-relaxed text-blue-950 font-medium">
                                <div>Kirim: <b>{it.packageQuantity} {unitLabel}</b></div>
                                <div>Tarkibi: <b>1 {unitLabel} = {it.unitsPerPackage} dona</b></div>
                                <div>Jami omborga kirim: <b className="text-emerald-700">{it.totalUnits} dona</b></div>
                                <div>Jami summa: <b>{(it.totalPurchaseAmount || 0).toLocaleString()} so‘m</b></div>
                                <div>1 dona tannarxi: <b className="text-blue-700">{(it.unitCostPrice || 0).toLocaleString()} so‘m</b></div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Direct Dona / Kilogramm (kg) / Shtuk input */
                        <div className="space-y-2.5 p-3 bg-white rounded-xl border border-stone-200">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                {isKg ? 'Miqdori (Kilogramm - kg) *' : `Soni (${it.unit || 'dona'}) *`}
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={it.quantityInput !== undefined ? it.quantityInput : (it.quantity !== undefined && it.quantity !== null ? String(it.quantity) : '')}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(/[^0-9.,]/g, '');
                                  const parsed = parseFloat(raw.replace(',', '.'));
                                  const numVal = !isNaN(parsed) ? parsed : 0;
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) =>
                                      i === idx ? normalizeOcrItem(x, { quantity: numVal, totalUnits: numVal, quantityInput: raw }) : x
                                    ),
                                  });
                                }}
                                onBlur={() => {
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) => (i === idx ? { ...x, quantityInput: undefined } : x)),
                                  });
                                }}
                                placeholder={isKg ? 'Masalan: 1.9 yoki 12.5' : '10'}
                                className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold text-xs text-stone-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-400/20"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                {isKg ? 'Tannarx (1 kg) *' : `Tannarx (1 ${it.unit || 'dona'}) *`}
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={it.costPriceInput !== undefined ? it.costPriceInput : (it.costPrice !== undefined && it.costPrice !== null ? String(it.costPrice) : '')}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(/[^0-9.,]/g, '');
                                  const parsed = parseFloat(raw.replace(',', '.'));
                                  const numVal = !isNaN(parsed) ? parsed : 0;
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) =>
                                      i === idx ? normalizeOcrItem(x, { costPrice: numVal, enteredPrice: numVal, costPriceInput: raw, priceSource: 'manual' }) : x
                                    ),
                                  });
                                }}
                                onBlur={() => {
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) => (i === idx ? { ...x, costPriceInput: undefined } : x)),
                                  });
                                }}
                                placeholder="0"
                                className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold text-xs text-stone-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-400/20"
                              />
                            </div>
                            <div className="col-span-2 sm:col-span-1">
                              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                Jami summa {isKg ? `(${it.quantity || 0} kg)` : ''}
                              </label>
                              <div className="px-3 py-1.5 bg-stone-100 rounded-lg font-bold text-xs text-stone-800 flex items-center justify-between">
                                <span>{(it.totalPurchaseAmount || Math.round((it.quantity || 0) * (it.costPrice || 0))).toLocaleString()} so‘m</span>
                                <span className="text-[10px] text-stone-500 font-mono">
                                  ({it.quantity || 0} × {(it.costPrice || 0).toLocaleString()})
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Chain Discount Accordion */}
                          <div className="pt-2 border-t border-stone-100">
                            <div className="flex items-center justify-between flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setOcrResult({
                                    ...ocrResult,
                                    items: ocrResult.items.map((x, i) =>
                                      i === idx ? { ...x, isDiscountCalculatorOpen: !x.isDiscountCalculatorOpen } : x
                                    ),
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg transition-colors"
                              >
                                <span>{it.discountFormula ? `📉 Ketma-ket chegirmalar (${it.discountFormula})` : `📉 Ketma-ket chegirmalar`}</span>
                                <span className="text-[10px] text-blue-500">
                                  {it.isDiscountCalculatorOpen ? '▲ Yopish' : '▼ Hisoblash'}
                                </span>
                              </button>

                              {it.discountFormula ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    Qo‘llangan: {it.discountFormula} (-{it.effectiveDiscountPercent || 0}%)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOcrResult({
                                        ...ocrResult,
                                        items: ocrResult.items.map((x, i) =>
                                          i === idx ? normalizeOcrItem(x, {
                                            discountFormula: '',
                                            listPrice: undefined,
                                            discountPercent: 0,
                                            discountAmount: 0,
                                            effectiveDiscountPercent: 0,
                                          }) : x
                                        ),
                                      });
                                    }}
                                    className="text-[10px] text-rose-600 hover:text-rose-800 underline cursor-pointer"
                                    title="Chegirmani bekor qilish (0%)"
                                  >
                                    ✕ Chegirmani tozalash (0%)
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-stone-400 font-mono">
                                  Chegirma mavjud emas (0%)
                                </span>
                              )}
                            </div>

                            {it.isDiscountCalculatorOpen && (() => {
                              const initialListPrice = it.listPrice !== undefined && it.listPrice > 0
                                ? it.listPrice
                                : (it.enteredPrice && it.enteredPrice > it.costPrice ? it.enteredPrice : (it.costPrice || 0));
                              const formula = it.discountFormula !== undefined ? it.discountFormula : '';
                              const calcRes = calculateChainDiscounts(initialListPrice, formula);

                              return (
                                <div className="mt-2 p-3 bg-linear-to-br from-blue-50/70 via-indigo-50/50 to-purple-50/70 rounded-xl border border-blue-200 space-y-2 text-xs">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <label className="block text-[10px] font-bold text-stone-600 uppercase mb-0.5">
                                        Boshlang‘ich narx (chegirmasiz narx):
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={it.listPriceInput !== undefined ? it.listPriceInput : (it.listPrice ? String(it.listPrice) : (initialListPrice > 0 ? String(initialListPrice) : ''))}
                                        onChange={(e) => {
                                          const clean = e.target.value.replace(/[^0-9.,]/g, '');
                                          const parsed = parseFloat(clean.replace(',', '.'));
                                          setOcrResult({
                                            ...ocrResult,
                                            items: ocrResult.items.map((x, i) =>
                                              i === idx ? { ...x, listPrice: !isNaN(parsed) ? parsed : 0, listPriceInput: clean } : x
                                            ),
                                          });
                                        }}
                                        onBlur={() => {
                                          setOcrResult({
                                            ...ocrResult,
                                            items: ocrResult.items.map((x, i) => (i === idx ? { ...x, listPriceInput: undefined } : x)),
                                          });
                                        }}
                                        placeholder={initialListPrice > 0 ? String(initialListPrice) : "0"}
                                        className="w-full px-2.5 py-1 bg-white border border-stone-300 rounded-lg font-bold text-xs text-stone-900"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold text-stone-600 uppercase mb-0.5">
                                        Chegirmalar qadamlari (masalan: 8% + 4% + 1%):
                                      </label>
                                      <input
                                        type="text"
                                        value={it.discountFormula !== undefined ? it.discountFormula : ''}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setOcrResult({
                                            ...ocrResult,
                                            items: ocrResult.items.map((x, i) => (i === idx ? { ...x, discountFormula: val } : x)),
                                          });
                                        }}
                                        placeholder="Masalan: 8% + 4% + 1% yoki 5%"
                                        className="w-full px-2.5 py-1 bg-white border border-stone-300 rounded-lg font-mono font-bold text-xs text-stone-900"
                                      />
                                    </div>
                                  </div>

                                  {/* Step breakdown */}
                                  {calcRes.steps.length > 0 ? (
                                    <div className="bg-white/95 p-2.5 rounded-lg border border-blue-200 text-[11px] space-y-1.5 shadow-2xs">
                                      <div className="font-bold text-stone-700 flex items-center justify-between">
                                        <span>Ketma-ket chegirma bosqichlari:</span>
                                        <span className="font-mono text-emerald-700 font-bold">Jami chegirma: -{calcRes.effectiveDiscountPercent}%</span>
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 font-mono text-[10px]">
                                        {calcRes.steps.map((st) => (
                                          <div key={st.stepIndex} className="bg-stone-50 p-1.5 rounded-lg border border-stone-200">
                                            <span className="font-bold text-blue-700">{st.stepIndex}-qadam (-{st.discountPercent}%):</span>
                                            <div className="text-stone-900 font-black">{st.priceAfterDiscount.toLocaleString()} so‘m</div>
                                            <div className="text-stone-500">(-{st.discountAmount.toLocaleString()} so‘m)</div>
                                          </div>
                                        ))}
                                      </div>
                                      <div className="pt-1.5 flex items-center justify-between border-t border-stone-100 flex-wrap gap-2 text-xs">
                                        <div>
                                          <span className="text-stone-600">Chegirmadan keyingi sof tannarx: </span>
                                          <b className="text-blue-900 font-black">{calcRes.finalPrice.toLocaleString()} so‘m</b>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOcrResult({
                                                ...ocrResult,
                                                items: ocrResult.items.map((x, i) =>
                                                  i === idx
                                                    ? normalizeOcrItem(x, {
                                                        costPrice: calcRes.finalPrice,
                                                        enteredPrice: calcRes.finalPrice,
                                                        costPriceInput: undefined,
                                                        listPrice: initialListPrice,
                                                        discountFormula: formula,
                                                        discountPercent: calcRes.effectiveDiscountPercent,
                                                        discountAmount: calcRes.totalDiscountAmount,
                                                        effectiveDiscountPercent: calcRes.effectiveDiscountPercent,
                                                        priceSource: 'manual',
                                                      })
                                                    : x
                                                ),
                                              });
                                            }}
                                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-[10px] cursor-pointer shadow-2xs transition-colors"
                                          >
                                            ⚡ {calcRes.finalPrice.toLocaleString()} so‘mni qo‘llash
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOcrResult({
                                                ...ocrResult,
                                                items: ocrResult.items.map((x, i) =>
                                                  i === idx
                                                    ? normalizeOcrItem(x, {
                                                        discountFormula: '',
                                                        listPrice: undefined,
                                                        discountPercent: 0,
                                                        discountAmount: 0,
                                                        effectiveDiscountPercent: 0,
                                                      })
                                                    : x
                                                ),
                                              });
                                            }}
                                            className="px-2.5 py-1 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-lg font-bold text-[10px] cursor-pointer transition-colors"
                                          >
                                            ✕ Chegirmani tozalash (0%)
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-2 bg-white/80 rounded-lg text-stone-500 text-[11px] italic">
                                      {formula ? 'Chegirma foizlari topilmadi (masalan: 8% + 4% + 1%).' : 'Hozirda chegirma kiritilmagan (0%). Chegirma mavjud bo‘lsa yuqoridagi maydonga yozing.'}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      )}

                      {/* Selling price and Expiry */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-stone-600 uppercase">
                              {isKg ? 'Sotish narxi (1 kg):' : `Sotish narxi (1 ${isPkg ? 'dona' : (it.unit || 'dona')}):`}
                            </label>
                            {profitMargin !== 0 ? (
                              <span className={`text-[10px] font-bold ${profitMargin > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                Marja: {profitMargin > 0 ? `+${profitMargin}%` : `${profitMargin}%`}
                              </span>
                            ) : null}
                          </div>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={it.salePriceInput !== undefined ? it.salePriceInput : (it.salePrice !== undefined && it.salePrice !== null ? String(it.salePrice) : '')}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^0-9.,]/g, '');
                              const parsed = parseFloat(raw.replace(',', '.'));
                              const val = !isNaN(parsed) ? parsed : 0;
                              setOcrResult({
                                ...ocrResult,
                                items: ocrResult.items.map((x, i) => (i === idx ? { ...x, salePrice: val, salePriceInput: raw, priceSource: 'manual' } : x)),
                              });
                            }}
                            onBlur={() => {
                              setOcrResult({
                                ...ocrResult,
                                items: ocrResult.items.map((x, i) => (i === idx ? { ...x, salePriceInput: undefined } : x)),
                              });
                            }}
                            placeholder="0"
                            className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded-lg font-bold text-xs text-stone-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-400/20"
                          />
                          <div className="mt-1 flex items-center justify-between text-[10px] gap-1 flex-wrap">
                            {it.priceSource === 'existing' && (
                              <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold border border-emerald-200">
                                🔒 Bazadagi saqlangan narx ({it.salePrice?.toLocaleString()} so‘m)
                              </span>
                            )}
                            {it.priceSource === 'handwritten' && (
                              <span className="inline-flex items-center gap-1 text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded font-bold">
                                ✍️ Ruchkada yozilgan ({it.handwrittenPrice?.toLocaleString()} so‘m)
                              </span>
                            )}
                            {it.priceSource === 'auto_markup_800' && (
                              <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-bold">
                                ⚡ SAHAR 27% + 800 qoidasi
                              </span>
                            )}
                            {it.priceSource === 'manual' && (
                              <span className="inline-flex items-center gap-1 text-stone-700 bg-stone-100 px-1.5 py-0.5 rounded font-bold">
                                👤 Admin kiritgan
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const costVal = it.unitCostPrice || it.costPrice || 0;
                                const calculated = calculateSaharSalePrice(costVal, null);
                                setOcrResult({
                                  ...ocrResult,
                                  items: ocrResult.items.map((x, i) =>
                                    i === idx ? { ...x, salePrice: calculated.salePrice, priceSource: 'auto_markup_800' } : x
                                  ),
                                });
                              }}
                              className="text-stone-500 hover:text-stone-800 underline cursor-pointer ml-auto"
                              title="27% ustama va ...800 qoidasi bo‘yicha hisoblash"
                            >
                              27% + 800 ga o‘tkazish
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                            Yaroqlilik muddati:
                          </label>
                          <input
                            type="date"
                            value={it.expiryDate || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setOcrResult({
                                ...ocrResult,
                                items: ocrResult.items.map((x, i) => (i === idx ? { ...x, expiryDate: val } : x)),
                              });
                            }}
                            className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded-lg font-bold text-xs text-stone-900"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Total summary */}
            <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl flex items-center justify-between text-xs flex-wrap gap-2">
              <span className="font-semibold text-stone-600">
                Jami: <b>{ocrResult.items.length}</b> xil tovar qabul qilinmoqda
              </span>
              <span className="font-black text-emerald-700 text-sm">
                Jami qiymat: {ocrResult.items.reduce((s, i) => s + (Number(i.totalPurchaseAmount || (Number(i.quantity) * Number(i.costPrice))) || 0), 0).toLocaleString()} so‘m
              </span>
            </div>

            {/* OCR Dialog Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => {
                  setOcrResult({
                    ...ocrResult,
                    items: [
                      ...ocrResult.items,
                      {
                        id: `item-${Date.now()}`,
                        productName: 'Yangi mahsulot',
                        quantity: 10,
                        costPrice: 5000,
                        salePrice: 7000,
                        expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
                        previousStock: 0,
                        newStock: 10,
                        isMatched: false,
                        isNewProduct: true,
                      },
                    ],
                  });
                }}
                className="text-xs font-bold text-purple-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Qator qo‘shish</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOcrVerifyModal(false)}
                  className="px-3.5 py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Tahrirlashni yopish
                </button>
                <button
                  type="button"
                  onClick={openSettlementDialog}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-sm flex items-center gap-1.5 transition-all"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>💳 HISOB-KITOB VA TO‘LOV USULI ➡️</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-MODAL: HISOB-KITOB VA TO‘LOV USULI OYNASI (Section 3 & 4)     */}
      {/* ================================================================ */}
      {showPaymentSettlementModal && ocrResult && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 max-w-xl w-full shadow-2xl border border-stone-200 space-y-5 my-auto max-h-[95vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-black">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base text-stone-900 leading-tight">
                    Hisob-kitob va to‘lov usulini tasdiqlash
                  </h3>
                  <p className="text-xs text-stone-500">
                    SAHAR.UZ Professional moliya va tovar kirimi nazorati
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentSettlementModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-600 rounded-xl hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Invoice Info Card */}
            {(() => {
              const mappedItems = ocrResult.items.map((it) => normalizeOcrItem(it));
              const grandCost = mappedItems.reduce((s, it) => s + (it.totalPurchaseAmount || (it.quantity * it.costPrice) || 0), 0);
              const totalWeight = mappedItems.reduce((s, it) => s + (it.totalWeightKg || 0), 0);
              const currentPaid = (Number(settleKasAmount) || 0) + (Number(settleKlikAmount) || 0) + (Number(settlePerAmount) || 0) + (Number(settleUyAmount) || 0);
              const remainingDebt = Math.max(0, grandCost - currentPaid);
              const detectedCode = ocrResult.detectedPaymentMethod || null;
              const detectedMeta = detectedCode ? SAHAR_PAYMENT_CODES[detectedCode] : null;

              return (
                <div className="space-y-4">
                  {/* Waybill Summary Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 bg-stone-50 rounded-2xl border border-stone-200/80 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-600 block">Nakladnoy №</span>
                      <span className="font-black text-stone-900 font-mono">{ocrResult.invoiceNumber || '№ berilmagan'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-600 block">Sana</span>
                      <span className="font-bold text-stone-800">{ocrResult.invoiceDate}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-600 block">Yetkazib beruvchi</span>
                      <span className="font-bold text-stone-900 truncate block" title={ocrResult.supplier}>
                        {ocrResult.supplier || 'Noma’lum'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-600 block">Jami xarid qiymati</span>
                      <span className="font-black text-emerald-700 text-sm">{grandCost.toLocaleString()} so‘m</span>
                    </div>
                  </div>

                  {/* OCR Detection Banner (Section 2) */}
                  <div className={`p-3 rounded-2xl border flex items-center justify-between flex-wrap gap-2 text-xs ${
                    detectedCode
                      ? 'bg-purple-50/80 border-purple-200 text-purple-900'
                      : 'bg-blue-50/80 border-blue-200 text-blue-900'
                  }`}>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
                      <div>
                        <span className="font-bold">OCR aniqlagan to‘lov belgisi: </span>
                        {detectedCode ? (
                          <span className="inline-flex items-center gap-1 font-mono font-black px-2 py-0.5 rounded-lg bg-purple-600 text-white ml-1 text-xs">
                            {detectedCode} ({detectedMeta?.fullMeaning})
                          </span>
                        ) : (
                          <span className="text-stone-500 font-medium">Hujjatda qo‘lyozma belgi topilmadi (standart KAS)</span>
                        )}
                        {ocrResult.rawPaymentNote && (
                          <span className="text-[11px] block text-purple-700 font-mono mt-0.5">
                            Yozuv: «{ocrResult.rawPaymentNote}» {ocrResult.paymentConfidence ? `(${Math.round(ocrResult.paymentConfidence * 100)}% ishonchlilik)` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-stone-500">Admin tasdig‘i talab etiladi</span>
                  </div>

                  {/* 1-Click Quick Presets */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold text-stone-600 uppercase block">
                      Tezkor to‘lov usulini tanlash:
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSettleKasAmount(grandCost);
                          setSettleKlikAmount('');
                          setSettlePerAmount('');
                          setSettleUyAmount('');
                          setSettleQarzAmount('');
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center ${
                          (Number(settleKasAmount) || 0) === grandCost
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
                        }`}
                      >
                        <span>💵 Hammasi KAS</span>
                        <span className="text-[9px] opacity-75 font-normal">Naqd kassa</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSettleKlikAmount(grandCost);
                          setSettleKasAmount('');
                          setSettlePerAmount('');
                          setSettleUyAmount('');
                          setSettleQarzAmount('');
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center ${
                          (Number(settleKlikAmount) || 0) === grandCost
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
                        }`}
                      >
                        <span>💳 Hammasi KLIK</span>
                        <span className="text-[9px] opacity-75 font-normal">Click to‘lov</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSettlePerAmount(grandCost);
                          setSettleKasAmount('');
                          setSettleKlikAmount('');
                          setSettleUyAmount('');
                          setSettleQarzAmount('');
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center ${
                          (Number(settlePerAmount) || 0) === grandCost
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
                        }`}
                      >
                        <span>🏦 Hammasi PER</span>
                        <span className="text-[9px] opacity-75 font-normal">Perechisleniya</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSettleUyAmount(grandCost);
                          setSettleKasAmount('');
                          setSettleKlikAmount('');
                          setSettlePerAmount('');
                          setSettleQarzAmount('');
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center ${
                          (Number(settleUyAmount) || 0) === grandCost
                            ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
                        }`}
                      >
                        <span>🏠 Hammasi UY</span>
                        <span className="text-[9px] opacity-75 font-normal">Eski puldan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSettleQarzAmount(grandCost);
                          setSettleKasAmount('');
                          setSettleKlikAmount('');
                          setSettlePerAmount('');
                          setSettleUyAmount('');
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center col-span-2 sm:col-span-1 ${
                          (Number(settleQarzAmount) || 0) === grandCost || (currentPaid === 0)
                            ? 'bg-red-600 text-white border-red-600 shadow-sm'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
                        }`}
                      >
                        <span>📒 To‘liq QARZ</span>
                        <span className="text-[9px] opacity-75 font-normal">Majburiyat</span>
                      </button>
                    </div>
                  </div>

                  {/* 5 Payment Methods Input Section (Section 3 & 4) */}
                  <div className="space-y-3 pt-2">
                    <span className="text-[10px] font-bold text-stone-600 uppercase block">
                      Aralash to‘lov taqsimoti (so‘m):
                    </span>

                    {/* 1. KAS */}
                    <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-1 bg-emerald-100 text-emerald-800 rounded-lg font-mono font-black text-xs">
                          KAS
                        </span>
                        <div>
                          <div className="text-xs font-bold text-stone-900">Kassa (naqd pul)</div>
                          <div className="text-[10px] text-stone-600">Bugungi kassa chiqimi (kassani kamaytiradi)</div>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={settleKasAmount}
                        onChange={(e) => setSettleKasAmount(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
                        className="w-36 px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-right font-black text-sm text-stone-900"
                      />
                    </div>

                    {/* 2. KLIK */}
                    <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded-lg font-mono font-black text-xs">
                          KLIK
                        </span>
                        <div>
                          <div className="text-xs font-bold text-stone-900">Click to‘lovi</div>
                          <div className="text-[10px] text-stone-600">Elektron to‘lov (naqd kassa chiqimiga kirmaydi)</div>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={settleKlikAmount}
                        onChange={(e) => setSettleKlikAmount(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
                        className="w-36 px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-right font-black text-sm text-stone-900"
                      />
                    </div>

                    {/* 3. PER */}
                    <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded-lg font-mono font-black text-xs">
                          PER
                        </span>
                        <div>
                          <div className="text-xs font-bold text-stone-900">Перечисление (bank o‘tkazmasi)</div>
                          <div className="text-[10px] text-stone-600">Bank hisobidagi harakat (naqd kassaga daxlsiz)</div>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={settlePerAmount}
                        onChange={(e) => setSettlePerAmount(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
                        className="w-36 px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-right font-black text-sm text-stone-900"
                      />
                    </div>

                    {/* 4. UY */}
                    <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded-lg font-mono font-black text-xs">
                          UY
                        </span>
                        <div>
                          <div className="text-xs font-bold text-stone-900">Eski puldan berilgan (UY)</div>
                          <div className="text-[10px] text-stone-600">Oldingi naqd qoldiqdan (bugungi kassadan ayrilmaydi)</div>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={settleUyAmount}
                        onChange={(e) => setSettleUyAmount(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
                        className="w-36 px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-right font-black text-sm text-stone-900"
                      />
                    </div>

                    {/* 5. QARZ */}
                    <div className="p-3 bg-red-50/50 rounded-2xl border border-red-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-1 bg-red-100 text-red-800 rounded-lg font-mono font-black text-xs">
                          QARZ
                        </span>
                        <div>
                          <div className="text-xs font-bold text-red-900">Qarzga olingan mahsulot</div>
                          <div className="text-[10px] text-red-700">Tasdiqlangan va hali to‘lanmagan majburiyat</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-black text-base text-red-700">
                          {remainingDebt.toLocaleString()} so‘m
                        </span>
                        <div className="text-[10px] text-stone-500">Qolgan qarzdorlik</div>
                      </div>
                    </div>
                  </div>

                  {/* Real-time Math Verification Card (Section 3) */}
                  <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-900">Nakladnoy jami qiymati:</span>
                      <span className="font-mono font-black text-emerald-950">{grandCost.toLocaleString()} so‘m</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-900">To‘langan jami (KAS + KLIK + PER + UY):</span>
                      <span className="font-mono font-black text-emerald-700">{currentPaid.toLocaleString()} so‘m</span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-1.5 border-t border-emerald-200/80">
                      <span className="font-bold text-red-900">Qolgan qarz:</span>
                      <span className="font-mono font-black text-red-700">{remainingDebt.toLocaleString()} so‘m</span>
                    </div>
                  </div>

                  {/* Notes input */}
                  <div>
                    <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                      To‘lov izohi:
                    </label>
                    <input
                      type="text"
                      value={settleNotes}
                      onChange={(e) => setSettleNotes(e.target.value)}
                      placeholder="To‘lov tafsilotlari yoki qo‘lyozma izoh..."
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-stone-200">
                    <button
                      type="button"
                      onClick={() => setShowPaymentSettlementModal(false)}
                      className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-all"
                    >
                      Bekor qilish
                    </button>
                    <button
                      type="button"
                      disabled={isSavingOcr}
                      onClick={handleConfirmOcrInbound}
                      className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-md flex items-center gap-2 transition-all"
                    >
                      {isSavingOcr && <RefreshCw className="w-4 h-4 animate-spin" />}
                      <span>✅ QABUL QILISH VA BAZAGA SAQLASH</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-MODAL: REVERSAL CONFIRMATION (Requirement 32)                */}
      {/* ================================================================ */}
      {isReversalModalOpen && selectedReceipt && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-red-600">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="font-heading font-black text-sm text-stone-900">
                KIRIMNI BEKOR QILISH (REVERSAL)
              </h3>
            </div>

            <p className="text-xs text-stone-600">
              Hujjat <b>{selectedReceipt.receiptNumber}</b> bekor qilinadi. Mahsulotlarning ombor qoldig‘i tegishli miqdorga kamaytiriladi va yetkazib beruvchi qarzi tuzatiladi.
            </p>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Bekor qilish sababi (Majburiy) *
              </label>
              <textarea
                required
                rows={3}
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder="Masalan: Tovar noto‘g‘ri kiritilgan yoki yetkazib beruvchi qaytarib olgan..."
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setIsReversalModalOpen(false)}
                className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 rounded-xl text-xs font-bold text-stone-700 cursor-pointer"
              >
                Orqaga
              </button>
              <button
                type="button"
                disabled={isReversing || !reversalReason.trim()}
                onClick={handleExecuteReversal}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                {isReversing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Bekor qilishni tasdiqlash</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-MODAL: QUICK SUPPLIER CREATOR                                */}
      {/* ================================================================ */}
      {showSupplierCreateModal && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl space-y-3">
            <h3 className="font-heading font-black text-sm text-stone-900">
              Yangi yetkazib beruvchi qo‘shish
            </h3>

            <div>
              <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                Kompaniya / Firma nomi *
              </label>
              <input
                type="text"
                value={newSupName}
                onChange={(e) => setNewSupName(e.target.value)}
                placeholder="Masalan: Oziq-Ovqat Ta’minot MCHJ"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                Telefon raqami
              </label>
              <input
                type="text"
                value={newSupPhone}
                onChange={(e) => setNewSupPhone(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-mono focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                STIR / INN
              </label>
              <input
                type="text"
                value={newSupInn}
                onChange={(e) => setNewSupInn(e.target.value)}
                placeholder="300123456"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-mono focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSupplierCreateModal(false)}
                className="px-3 py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleCreateSupplier}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-sm"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden file input for manual image upload */}
      <input
        type="file"
        ref={manualImageInputRef}
        className="hidden"
        accept="image/*"
        onChange={handleManualImageFileChange}
      />

      {/* ================================================================ */}
      {/* SUB-MODAL: AI IMAGE CONFIRMATION ("QO'YAYMI?" CONFIRMATION MODAL) */}
      {/* ================================================================ */}
      {imageConfirmModal && (
        <div className="fixed inset-0 z-70 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-sm text-stone-900 uppercase">
                    AI TOPGAN RASM — TASDIQLASH
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Ushbu rasmni mahsulotga qo‘yishni tasdiqlaysizmi?
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImageConfirmModal(null)}
                className="p-1.5 text-stone-400 hover:text-stone-800 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Preview Box */}
            <div className="relative aspect-square max-h-72 w-full bg-stone-50 border-2 border-stone-200 rounded-2xl overflow-hidden flex items-center justify-center p-2 mx-auto shadow-inner">
              <img
                src={imageConfirmModal.candidate.imageUrl}
                alt={imageConfirmModal.candidate.title || imageConfirmModal.productName}
                className="max-h-full max-w-full object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&auto=format&fit=crop&q=80';
                }}
              />
              <div className="absolute top-2 left-2 px-2 py-1 rounded-lg bg-emerald-600 text-white text-xs font-black shadow-md flex items-center gap-1">
                <span>🟢 AI moslik: {imageConfirmModal.candidate.confidence}%</span>
              </div>
            </div>

            {/* Details */}
            <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200 space-y-2 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-stone-200/60">
                <span className="text-stone-500 font-medium">Mahsulot:</span>
                <span className="font-bold text-stone-900 text-right max-w-[280px] truncate">
                  {imageConfirmModal.productName}
                </span>
              </div>

              {imageConfirmModal.barcode && (
                <div className="flex justify-between items-center py-1 border-b border-stone-200/60">
                  <span className="text-stone-500 font-medium">Shtrix-kod:</span>
                  <span className="font-mono font-bold text-stone-800">
                    {imageConfirmModal.barcode}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center py-1 border-b border-stone-200/60">
                <span className="text-stone-500 font-medium">AI moslik:</span>
                <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                  🟢 {imageConfirmModal.candidate.confidence}% moslik
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-stone-200/60">
                <span className="text-stone-500 font-medium">Rasm holati:</span>
                <span className="font-bold text-stone-800 flex items-center gap-1">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Rasm topildi, yuklash mumkin</span>
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-stone-200/60">
                <span className="text-stone-500 font-medium">Rasm sifati:</span>
                <span className="font-mono font-bold text-stone-700">
                  {imageConfirmModal.candidate.width || 1200} × {imageConfirmModal.candidate.height || 1200} px
                </span>
              </div>

              <div className="flex justify-between items-center py-1">
                <span className="text-stone-500 font-medium">Manba:</span>
                <span className="font-mono text-stone-700 font-bold truncate max-w-[260px]">
                  {imageConfirmModal.candidate.sourceDomain || 'rasmiy katalog'}
                </span>
              </div>
            </div>

            {/* Candidate Alternatives Carousel / Thumbnails */}
            {imageConfirmModal.candidatesList && imageConfirmModal.candidatesList.length > 1 && (
              <div className="p-2.5 bg-stone-100/70 border border-stone-200 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-stone-700">Boshqa nomzod rasmlar ({imageConfirmModal.candidatesList.length} ta):</span>
                  <span className="text-stone-500 text-[10px]">Tanlash uchun bosing</span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {imageConfirmModal.candidatesList.map((cand, cIdx) => (
                    <button
                      key={cand.id || cIdx}
                      type="button"
                      onClick={() =>
                        setImageConfirmModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                candidate: cand,
                                approvalStep: 'idle',
                                errorMessage: undefined,
                              }
                            : null
                        )
                      }
                      className={`relative w-12 h-12 rounded-xl border p-1 bg-white shrink-0 cursor-pointer transition-all ${
                        imageConfirmModal.candidate.imageUrl === cand.imageUrl
                          ? 'border-emerald-600 ring-2 ring-emerald-500/30 shadow-xs'
                          : 'border-stone-200 hover:border-stone-400 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={cand.imageUrl} alt="" className="w-full h-full object-contain" />
                      <span className="absolute bottom-0 right-0 bg-stone-900/80 text-white text-[8px] font-mono px-0.5 rounded">
                        #{cIdx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Loading / Approval Step Indicator */}
            {imageConfirmModal.isApproving && (
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-2xl text-xs space-y-2 text-purple-900">
                <div className="flex items-center gap-2 font-bold">
                  <RefreshCw className="w-4 h-4 animate-spin text-purple-600" />
                  <span>
                    {imageConfirmModal.approvalStep === 'downloading'
                      ? '⏳ Rasm yuklanmoqda...'
                      : imageConfirmModal.approvalStep === 'validating'
                      ? '⏳ Rasm tekshirilmoqda...'
                      : imageConfirmModal.approvalStep === 'saving'
                      ? '⏳ Rasm saqlanmoqda...'
                      : imageConfirmModal.approvalStep === 'success'
                      ? '✅ Rasm mahsulotga biriktirildi.'
                      : '⏳ Rasm qayta ishlanmoqda...'}
                  </span>
                </div>
                <div className="w-full bg-purple-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-600 rounded-full transition-all duration-300"
                    style={{
                      width:
                        imageConfirmModal.approvalStep === 'downloading'
                          ? '33%'
                          : imageConfirmModal.approvalStep === 'validating'
                          ? '66%'
                          : '100%',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Error Message with Retries */}
            {imageConfirmModal.approvalStep === 'error' && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 space-y-2.5">
                <div className="flex items-start gap-2">
                  <X className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">❌ Rasmni saqlab bo‘lmadi:</p>
                    <p className="text-[11px] text-red-700 mt-0.5">
                      {imageConfirmModal.errorMessage || 'Rasm yuklab olinmadi. Qayta urinib ko‘ring yoki boshqa nomzodni tanlang.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExecuteImageApproval}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>QAYTA URINISH</span>
                  </button>

                  {imageConfirmModal.candidatesList && imageConfirmModal.candidatesList.length > 1 && (
                    <button
                      type="button"
                      onClick={handleCycleModalCandidate}
                      className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      BOSHQA RASM
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Warning / Prompt text */}
            {!imageConfirmModal.isApproving && imageConfirmModal.approvalStep !== 'error' && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                <p className="font-bold">Tasdiqlash tartibi:</p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  "HA, QO‘YISH" bosilgandan keyin rasm serverga yuklanadi, WebP formatiga optimallashtiriladi va ushbu mahsulotga rasmiy rasm sifatida biriktiriladi.
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                disabled={imageConfirmModal.isApproving}
                onClick={() => setImageConfirmModal(null)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                BEKOR QILISH
              </button>

              <button
                type="button"
                disabled={imageConfirmModal.isApproving}
                onClick={handleExecuteImageApproval}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer shadow-md transition-all disabled:opacity-50"
              >
                {imageConfirmModal.isApproving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Yuklanmoqda...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>HA, QO‘YISH</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-MODAL: BARCODE / PRICE LABEL PRINT MODAL                     */}
      {/* ================================================================ */}
      {isPrintModalOpen && printProduct && (
        <PriceLabelModal
          isOpen={isPrintModalOpen}
          product={printProduct}
          onClose={() => {
            setIsPrintModalOpen(false);
            setPrintProduct(null);
          }}
          showToast={showToast}
        />
      )}

      {/* ================================================================ */}
      {/* CAMERA BARCODE SCANNER MODAL (PHONE CAMERA INBOUND SCANNER)      */}
      {/* ================================================================ */}
      <UniversalBarcodeScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        mode="inbound"
        title="📷 Telefon kamerasi orqali tovar qabul qilish"
        subtitle="Mahsulot yoki qadoqdagi shtrix-kodni kamera markaziga to‘g‘rilang"
        onScan={(code) => {
          handleBarcodeChange(code);
          showToast(`Shtrix-kod muvaffaqiyatli skaner qilindi: ${code}`, 'success');
          setIsCameraScannerOpen(false);
        }}
        onScanSuccess={(code) => {
          handleBarcodeChange(code);
          showToast(`Shtrix-kod muvaffaqiyatli skaner qilindi: ${code}`, 'success');
          setIsCameraScannerOpen(false);
        }}
      />

      {/* ================================================================ */}
      {/* SMART AI PRODUCT SCANNER & PACKAGING OCR / 4K STUDIO MODAL       */}
      {/* ================================================================ */}
      <SmartProductScannerModal
        isOpen={isSmartScannerOpen}
        onClose={() => setIsSmartScannerOpen(false)}
        showToast={showToast}
        initialBarcode={barcodeQuery}
        onSuccess={() => {
          refreshData();
          if (onSuccess) onSuccess();
        }}
      />
    </div>
  );
};
