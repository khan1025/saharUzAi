import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Barcode,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  RefreshCw,
  Layers,
  Calendar,
  DollarSign,
  Package,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Eye,
  Check,
  Edit3,
  Sliders,
  Image as ImageIcon,
  Flame,
  Zap,
  Info,
  Maximize2,
  FileText,
  Building,
  Globe,
} from 'lucide-react';
import { Product, ProductBatch, Supplier } from '../../types';
import { db } from '../../services/database';
import { smartScannerClientService } from '../../services/smartScannerClientService';
import {
  SmartProductData,
  OcrPackageResult,
  ImageStudioProcessResult,
  ConfidenceLevel,
} from '../../server/product-scanner/types';
import { UniversalBarcodeScannerModal } from '../common/UniversalBarcodeScannerModal';

interface SmartProductScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onSuccess?: () => void;
  initialBarcode?: string;
}

export const SmartProductScannerModal: React.FC<SmartProductScannerModalProps> = ({
  isOpen,
  onClose,
  showToast,
  onSuccess,
  initialBarcode = '',
}) => {
  // State: View / Step
  // 'scan': Waiting for barcode input or camera
  // 'review': Inspecting fields, provenance, OCR, and image studio
  // 'saving': Submitting to database
  const [step, setStep] = useState<'scan' | 'review'>('scan');

  // Scanner & Inputs
  const [barcodeInput, setBarcodeInput] = useState(initialBarcode);
  const [isCameraBarcodeOpen, setIsCameraBarcodeOpen] = useState(false);
  const [isContinuousMode, setIsContinuousMode] = useState(true);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Smart Lookup Data
  const [smartData, setSmartData] = useState<SmartProductData | null>(null);

  // Editable Form Fields (filled from smartData + OCR)
  const [formName, setFormName] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formCategory, setFormCategory] = useState('Oziq-ovqat');
  const [formWeight, setFormWeight] = useState('');
  const [formUnit, setFormUnit] = useState('dona');
  const [formCostPrice, setFormCostPrice] = useState<number | ''>('');
  const [formSalePrice, setFormSalePrice] = useState<number | ''>('');
  const [formQuantity, setFormQuantity] = useState<number>(10);
  const [formMinStock, setFormMinStock] = useState<number>(5);
  const [formSupplier, setFormSupplier] = useState('Asosiy ta’minotchi');
  const [formBranch, setFormBranch] = useState('Bosh do‘kon');

  // Dates & LOT (Strict: never hallucinated from barcode)
  const [formMfgDate, setFormMfgDate] = useState('');
  const [formExpDate, setFormExpDate] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
  );
  const [formLotNumber, setFormLotNumber] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);

  // Descriptions & Ingredients
  const [formDescription, setFormDescription] = useState('');
  const [formIngredients, setFormIngredients] = useState('');
  const [formAllergens, setFormAllergens] = useState('');
  const [formManufacturer, setFormManufacturer] = useState('');
  const [formCountry, setFormCountry] = useState('');
  const [formStorage, setFormStorage] = useState('Quruq va salqin joyda saqlang');

  // Photo & Studio State
  const [primaryImage, setPrimaryImage] = useState<string>('');
  const [masterImage, setMasterImage] = useState<string>('');
  const [thumbImage, setThumbImage] = useState<string>('');
  const [originalImage, setOriginalImage] = useState<string>('');
  const [isProcessingStudioImage, setIsProcessingStudioImage] = useState(false);

  // Packaging AI/OCR State
  const [isProcessingOcr, setIsProcessingOcr] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrPackageResult | null>(null);
  const fileInputCameraRef = useRef<HTMLInputElement>(null);
  const fileInputOcrRef = useRef<HTMLInputElement>(null);

  // Saving state
  const [isSaving, setIsSaving] = useState(false);

  // Stats in current continuous session
  const [scannedSessionCount, setScannedSessionCount] = useState(0);

  // Initialize or handle initialBarcode
  useEffect(() => {
    if (isOpen) {
      if (initialBarcode && initialBarcode.trim()) {
        setBarcodeInput(initialBarcode);
        handleExecuteLookup(initialBarcode.trim());
      } else {
        setStep('scan');
        setBarcodeInput('');
      }
    }
  }, [isOpen, initialBarcode]);

  // Validate dates whenever MFG or EXP change
  useEffect(() => {
    if (formMfgDate && formExpDate) {
      if (new Date(formExpDate).getTime() < new Date(formMfgDate).getTime()) {
        setDateError(`⚠️ Xatolik: Yaroqlilik sanasi (${formExpDate}) ishlab chiqarilgan sanadan (${formMfgDate}) oldin bo‘lishi mumkin emas!`);
      } else {
        setDateError(null);
      }
    } else {
      setDateError(null);
    }
  }, [formMfgDate, formExpDate]);

  if (!isOpen) return null;

  // Execute Smart Barcode Lookup
  const handleExecuteLookup = async (barcode: string) => {
    const clean = barcode.trim().replace(/\D/g, '');
    if (!clean) {
      showToast('Iltimos, shtrix-kodni kiriting', 'error');
      return;
    }

    setIsLookingUp(true);
    setLookupError(null);

    try {
      const data = await smartScannerClientService.lookupBarcode(clean);
      setSmartData(data);

      // Auto-fill editable fields
      setFormName(data.name.value || `Mahsulot (${clean})`);
      setFormBrand(data.brand.value || '');
      setFormCategory(data.category.value || 'Oziq-ovqat');
      setFormWeight(data.weight.value || '');
      setFormUnit(data.unit.value || 'dona');
      setFormDescription(data.description.value || '');
      setFormIngredients(data.ingredients.value || '');
      setFormAllergens(data.allergens.value || '');
      setFormManufacturer(data.manufacturer.value || '');
      setFormCountry(data.country.value || '');
      setFormStorage(data.storageConditions.value || 'Quruq joyda saqlang');

      // Prices
      if (data.isExistingInDb) {
        setFormSalePrice(data.existingPrice || 10000);
        setFormCostPrice(data.existingCostPrice || 8000);
      } else {
        setFormSalePrice(10000);
        setFormCostPrice(8000);
      }

      // Images
      if (data.images && data.images.length > 0) {
        const first = data.images[0];
        setPrimaryImage(first.url);
        setMasterImage(first.masterUrl || first.url);
        setThumbImage(first.thumbUrl || first.url);
      } else {
        setPrimaryImage('https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&auto=format&fit=crop&q=85');
        setMasterImage('');
        setThumbImage('');
      }

      setStep('review');
    } catch (err: any) {
      console.error('[SmartScanner Lookup Error]', err);
      setLookupError(err.message || 'Shtrix-kodni qidirishda xatolik');
      showToast(err.message || 'Qidirishda xatolik yuz berdi', 'error');
    } finally {
      setIsLookingUp(false);
    }
  };

  // Handle Image Upload / Camera capture for Smart Studio
  const handleCaptureStudioPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingStudioImage(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result as string;
        try {
          const result = await smartScannerClientService.processProductPhoto(
            base64,
            smartData?.existingProductId || `prod-${barcodeInput}`
          );
          if (result.success) {
            setPrimaryImage(result.webUrl);
            setMasterImage(result.masterUrl);
            setThumbImage(result.thumbnailUrl);
            setOriginalImage(result.originalUrl);
            showToast('✅ 4K Oq fonli professional rasm muvaffaqiyatli yaratildi!', 'success');
          }
        } catch (err: any) {
          showToast(err.message || 'Rasmni qayta ishlashda xatolik', 'error');
        } finally {
          setIsProcessingStudioImage(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setIsProcessingStudioImage(false);
    }
  };

  // Handle Packaging Camera capture for AI / OCR
  const handleCapturePackagingOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingOcr(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result as string;
        try {
          const result = await smartScannerClientService.processOcrPackage(base64, file.type);
          setOcrResult(result);

          if (result.success) {
            // Apply OCR discoveries to form if confident
            if (result.productionDate) {
              setFormMfgDate(result.productionDate);
            }
            if (result.expirationDate) {
              setFormExpDate(result.expirationDate);
            }
            if (result.lotNumber) {
              setFormLotNumber(result.lotNumber);
            }
            if (result.ingredients && !formIngredients) {
              setFormIngredients(result.ingredients);
            }
            if (result.allergens && !formAllergens) {
              setFormAllergens(result.allergens);
            }
            if (result.storageConditions && !formStorage) {
              setFormStorage(result.storageConditions);
            }
            if (result.weightVolume && !formWeight) {
              setFormWeight(result.weightVolume);
            }
            if (result.dateValidationError) {
              setDateError(result.dateValidationError);
            }

            showToast('✅ Qadoqdagi sanalar va tarkib AI tomonidan o‘qildi!', 'success');
          } else {
            showToast('Qadoqni AI o‘qishda aniq ma’lumot topilmadi', 'info');
          }
        } catch (err: any) {
          showToast(err.message || 'AI tahlilida xatolik', 'error');
        } finally {
          setIsProcessingOcr(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setIsProcessingOcr(false);
    }
  };

  // Save Inbound Confirmation
  const handleConfirmAndSave = async (andNext: boolean = false) => {
    if (!formName.trim()) {
      showToast('Mahsulot nomi kiritilishi shart', 'error');
      return;
    }
    if (dateError) {
      showToast('Iltimos, sana xatoligini to‘g‘rilang', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        barcode: barcodeInput.trim().replace(/\D/g, ''),
        name: formName.trim(),
        brand: formBrand.trim(),
        category: formCategory.trim(),
        weight: formWeight.trim(),
        unit: formUnit.trim(),
        description: formDescription.trim(),
        ingredients: formIngredients.trim(),
        allergens: formAllergens.trim(),
        manufacturer: formManufacturer.trim(),
        country: formCountry.trim(),
        storageConditions: formStorage.trim(),
        manufacturingDate: formMfgDate || null,
        expirationDate: formExpDate || null,
        lotNumber: formLotNumber || null,
        quantity: Math.max(1, Number(formQuantity) || 1),
        costPrice: Math.max(0, Number(formCostPrice) || 0),
        salePrice: Math.max(0, Number(formSalePrice) || 0),
        minStock: Number(formMinStock) || 5,
        supplierName: formSupplier || 'Smart Skaner',
        branch: formBranch || 'Bosh do‘kon',
        primaryImageUrl: primaryImage,
        masterImageUrl: masterImage,
        thumbImageUrl: thumbImage,
        originalImageUrl: originalImage,
        isNewProduct: !smartData?.isExistingInDb,
        existingProductId: smartData?.existingProductId,
      };

      const res = await smartScannerClientService.saveInboundSmart(payload);

      showToast(res.message, 'success');
      setScannedSessionCount((c) => c + 1);

      if (onSuccess) onSuccess();

      if (andNext || isContinuousMode) {
        // Continuous scan mode: reset to clean scan state
        setSmartData(null);
        setBarcodeInput('');
        setOcrResult(null);
        setStep('scan');
        // Open camera scanner automatically if in continuous mode
        setIsCameraBarcodeOpen(true);
      } else {
        onClose();
      }
    } catch (err: any) {
      console.error('[Save Inbound Error]', err);
      showToast(err.message || 'Kirimni saqlashda xatolik yuz berdi', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Helper badge for confidence level
  const renderConfidenceBadge = (confidence?: ConfidenceLevel, source?: string) => {
    let color = 'bg-stone-100 text-stone-700 border-stone-200';
    if (confidence === 'HIGH') {
      color = 'bg-emerald-100 text-emerald-800 border-emerald-300';
    } else if (confidence === 'MEDIUM') {
      color = 'bg-blue-100 text-blue-800 border-blue-300';
    } else if (confidence === 'LOW') {
      color = 'bg-amber-100 text-amber-800 border-amber-300';
    }

    return (
      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${color}`}>
        <span>{confidence || 'UNKNOWN'}</span>
        {source && <span className="opacity-70 font-normal">({source.replace(/_/g, ' ')})</span>}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-900/80 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* MODAL HEADER */}
        <div className="px-5 py-4 bg-gradient-to-r from-stone-900 via-indigo-950 to-stone-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/30">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-black text-base tracking-tight">
                  Smart Tovar Skaneri & AI Kirim
                </h3>
                <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 text-[10px] font-extrabold rounded-full border border-blue-400/30 uppercase">
                  v3.0 Multi-Provider
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Shtrix-kod qidiruv • Qadoq AI/OCR • 4K Oq Fon Studiyasi • Uzluksiz Skan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Continuous Mode Toggle */}
            <button
              type="button"
              onClick={() => setIsContinuousMode(!isContinuousMode)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                isContinuousMode
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : 'bg-stone-800 text-stone-400 border border-stone-700'
              }`}
              title="Ketma-ket tovarlarni saqlab darhol keyingisiga o'tish"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isContinuousMode ? 'text-emerald-400 animate-spin-slow' : ''}`} />
              <span>Uzluksiz (Continuous): {isContinuousMode ? 'ON' : 'OFF'}</span>
              {scannedSessionCount > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-emerald-500 text-white rounded-full text-[10px]">
                  {scannedSessionCount}
                </span>
              )}
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* ============================================================ */}
          {/* STEP 1: SCAN & LOOKUP HUB                                     */}
          {/* ============================================================ */}
          {step === 'scan' && (
            <div className="space-y-6 animate-in fade-in">
              {/* Big Action Box for Scanning */}
              <div className="p-6 bg-gradient-to-br from-blue-50/80 via-indigo-50/50 to-emerald-50/50 border-2 border-dashed border-blue-300 rounded-3xl text-center space-y-4">
                <div className="inline-flex p-4 bg-white rounded-3xl shadow-md text-blue-600">
                  <Barcode className="w-12 h-12" />
                </div>
                <div className="max-w-md mx-auto space-y-1">
                  <h4 className="font-heading font-black text-lg text-stone-900">
                    Shtrix-kodni skaner qiling yoki kiriting
                  </h4>
                  <p className="text-xs text-stone-500">
                    EAN-13, EAN-8, UPC, Code-128 yoki QR kodlar qabul qilinadi. Tizim avval lokal bazadan, keyin esa OpenFoodFacts va rasmiy kataloglardan qidiradi.
                  </p>
                </div>

                {/* Input with Search Button */}
                <div className="max-w-lg mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Masalan: 4011100977624 (Bounty), 4680036912629..."
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleExecuteLookup(barcodeInput);
                        }
                      }}
                      className="w-full pl-10 pr-4 py-3 bg-white border border-stone-300 rounded-2xl text-sm font-mono font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-xs"
                    />
                    <Barcode className="w-5 h-5 text-stone-400 absolute left-3 top-3.5" />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExecuteLookup(barcodeInput)}
                    disabled={isLookingUp}
                    className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {isLookingUp ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>Qidirish & To‘ldirish</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCameraBarcodeOpen(true)}
                    className="px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 shadow-md shadow-emerald-500/25 active:scale-95 transition-all cursor-pointer shrink-0"
                    title="Telefon kamerasi orqali skanerlash"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Kamera</span>
                  </button>
                </div>

                {/* Quick Test Demo Barcodes */}
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-[11px] font-bold text-stone-400 uppercase">Sinov namunalari:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeInput('4011100977624');
                      handleExecuteLookup('4011100977624');
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-medium text-stone-800 cursor-pointer shadow-2xs"
                  >
                    🥥 Bounty (4011100977624)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeInput('5000159461122');
                      handleExecuteLookup('5000159461122');
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-medium text-stone-800 cursor-pointer shadow-2xs"
                  >
                    🍫 Snickers (5000159461122)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeInput('4680036912629');
                      handleExecuteLookup('4680036912629');
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-medium text-stone-800 cursor-pointer shadow-2xs"
                  >
                    ⚡ Gorilla (4680036912629)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeInput('5449000000996');
                      handleExecuteLookup('5449000000996');
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-medium text-stone-800 cursor-pointer shadow-2xs"
                  >
                    🥤 Coca-Cola 1.5L
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 2: SMART PRODUCT REVIEW & AUTO-FILL SCREEN               */}
          {/* ============================================================ */}
          {step === 'review' && (
            <div className="space-y-6 animate-in fade-in">
              {/* Product State Banner: Existing vs New */}
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                  smartData?.isExistingInDb
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-indigo-50 border-indigo-300 text-indigo-950'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      smartData?.isExistingInDb ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {smartData?.isExistingInDb ? <CheckCircle2 className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-heading font-black text-xs uppercase tracking-wide">
                        {smartData?.isExistingInDb
                          ? 'Mavjud Tovar (Bazada bor - Qoldiq oshiriladi)'
                          : 'Yangi Tovar (Tashqi manbalardan ma’lumot olindi)'}
                      </span>
                      {smartData?.isExistingInDb && (
                        <span className="px-2 py-0.5 bg-emerald-200/80 text-emerald-900 rounded-md text-[10px] font-mono font-bold">
                          ID: {smartData.existingProductId}
                        </span>
                      )}
                    </div>
                    <p className="text-xs opacity-80 mt-0.5">
                      {smartData?.isExistingInDb
                        ? `Bazada mavjud qoldiq: ${smartData.currentStock} dona. Qayta yangi tovar yaratilmaydi, partiya va qoldiq qo‘shiladi.`
                        : 'Tovar tizimda yo‘q edi. Barcha maydonlar avtomatik to‘ldirildi, tekshirib tasdiqlang.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStep('scan')}
                    className="px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl text-xs font-bold text-stone-700 cursor-pointer"
                  >
                    Qaytadan skanerlash
                  </button>
                </div>
              </div>

              {/* Source Conflicts Banner (if any) */}
              {smartData?.conflicts && smartData.conflicts.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-black text-amber-900 uppercase text-[11px]">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Manbalar o‘rtasida farq aniqlandi (Admin ko‘rib chiqishi kerak):</span>
                  </div>
                  {smartData.conflicts.map((c, idx) => (
                    <div key={idx} className="pl-5 text-[11px]">
                      &bull; <b>{c.fieldLabel}:</b> {c.sourceA.source} qiymati: &quot;{String(c.sourceA.value)}&quot; vs {c.sourceB.source}: &quot;{String(c.sourceB.value)}&quot;
                    </div>
                  ))}
                </div>
              )}

              {/* Two Column Layout: Left Media & Packaging Studio / Right Form Fields */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* LEFT: Image Studio & Packaging OCR (5 Cols) */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Primary Studio Image Card */}
                  <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-blue-600" />
                        Mahsulot Rasmi (4K Studio WebP)
                      </span>
                      {masterImage && (
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-md">
                          Studio Oq Fon
                        </span>
                      )}
                    </div>

                    <div className="relative aspect-square rounded-2xl bg-white border border-stone-200 overflow-hidden flex items-center justify-center p-3 shadow-inner">
                      {primaryImage ? (
                        <img
                          src={primaryImage}
                          alt={formName}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <div className="text-center text-stone-400 text-xs">
                          <Package className="w-10 h-10 mx-auto mb-1 text-stone-300" />
                          Rasm mavjud emas
                        </div>
                      )}

                      {isProcessingStudioImage && (
                        <div className="absolute inset-0 bg-stone-900/60 backdrop-blur-xs flex flex-col items-center justify-center text-white text-xs gap-2 p-4 text-center">
                          <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
                          <span className="font-bold">4K Studio fon tozalash va WebP optimallash...</span>
                        </div>
                      )}
                    </div>

                    {/* Camera Photo Action for 4K Studio */}
                    <div className="space-y-1.5">
                      <label className="w-full py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-98 transition-all">
                        <Camera className="w-4 h-4" />
                        <span>Kameradan suratga olish (Studio oq fon)</span>
                        <input
                          ref={fileInputCameraRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleCaptureStudioPhoto}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[10px] text-stone-400 text-center">
                        Generativ AI qadoqni o‘zgartirmaydi; original qadoq saqlanib, oq studiya foni beriladi.
                      </p>
                    </div>
                  </div>

                  {/* Packaging AI OCR Inspector Card */}
                  <div className="p-4 bg-gradient-to-br from-indigo-50/70 to-purple-50/50 border border-indigo-200 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        Qadoqni AI/OCR Tahlil Qilish
                      </span>
                      {ocrResult && (
                        <span className="px-2 py-0.5 bg-indigo-200/80 text-indigo-900 text-[10px] font-bold rounded-md">
                          OCR Tayyor
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-indigo-900/80 leading-relaxed">
                      Qadoqdagi ishlab chiqarilgan sana, yaroqlilik, LOT raqami va tarkibni o‘qish uchun suratga oling. AI hech qanday sanani o‘ylab topmaydi!
                    </p>

                    <label className="w-full py-2 px-4 bg-white border border-indigo-300 hover:bg-indigo-50 text-indigo-900 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-2xs active:scale-98 transition-all">
                      {isProcessingOcr ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                      ) : (
                        <Eye className="w-4 h-4 text-indigo-600" />
                      )}
                      <span>{isProcessingOcr ? 'AI tahlil qilmoqda...' : '📷 Qadoqni suratga olish (OCR)'}</span>
                      <input
                        ref={fileInputOcrRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleCapturePackagingOcr}
                        className="hidden"
                      />
                    </label>

                    {/* OCR Results Snippet */}
                    {ocrResult && (
                      <div className="p-2.5 bg-white/90 border border-indigo-200 rounded-xl text-[11px] space-y-1 text-indigo-950 font-mono">
                        <div><b>Ishlab chiqarilgan:</b> {ocrResult.productionDate || 'Topilmadi'}</div>
                        <div><b>Yaroqlilik sanasi:</b> {ocrResult.expirationDate || 'Topilmadi'}</div>
                        <div><b>Partiya (LOT):</b> {ocrResult.lotNumber || 'Topilmadi'}</div>
                        {ocrResult.calculatedExpiryFromShelfLife && (
                          <div className="text-[10px] text-purple-700 font-bold">
                            * Shelf-life orqali hisoblangan yaroqlilik sanasi
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT: Editable Product Data Form (7 Cols) */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Basic Identifiers */}
                  <div className="space-y-3 p-4 bg-stone-50 border border-stone-200 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-stone-800 uppercase tracking-wide">
                        1. Mahsulot Asosiy Parametrlari
                      </span>
                      {renderConfidenceBadge(smartData?.name.confidence, smartData?.name.source)}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        Mahsulot Nomi *
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="Masalan: Bounty Shokolad Batonchigi"
                        className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Brend
                        </label>
                        <input
                          type="text"
                          value={formBrand}
                          onChange={(e) => setFormBrand(e.target.value)}
                          placeholder="Bounty"
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Kategoriya
                        </label>
                        <select
                          value={formCategory}
                          onChange={(e) => setFormCategory(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        >
                          <option value="Shirinliklar">Shirinliklar</option>
                          <option value="Ichimliklar">Ichimliklar</option>
                          <option value="Snack va Tez Tayyor">Snack va Tez Tayyor</option>
                          <option value="Sut mahsulotlari">Sut mahsulotlari</option>
                          <option value="Oziq-ovqat">Oziq-ovqat</option>
                          <option value="Boshqa tovarlar">Boshqa tovarlar</option>
                        </select>
                      </div>
                    </div>

                    {/* Net weight vs Inventory Unit */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Netto Vazn / Hajm (Masalan: 55 g, 1.5 L)
                        </label>
                        <input
                          type="text"
                          value={formWeight}
                          onChange={(e) => setFormWeight(e.target.value)}
                          placeholder="55 g"
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Ombor Birligi (Inventory Unit)
                        </label>
                        <select
                          value={formUnit}
                          onChange={(e) => setFormUnit(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        >
                          <option value="dona">Dona</option>
                          <option value="kg">Kilogramm (kg)</option>
                          <option value="litr">Litr</option>
                          <option value="blok">Blok</option>
                          <option value="quti">Quti</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Stock, Inbound Quantity & Prices */}
                  <div className="space-y-3 p-4 bg-emerald-50/70 border border-emerald-300 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-950 uppercase tracking-wide">
                        2. Kirim Miqdori va Narxlar (Atomik Tranzaksiya)
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-900 uppercase mb-1">
                          Kirim Soni *
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={formQuantity}
                          onChange={(e) => setFormQuantity(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-mono font-black text-emerald-950 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-900 uppercase mb-1">
                          Kirim Narxi (Tannarx)
                        </label>
                        <input
                          type="number"
                          value={formCostPrice}
                          onChange={(e) => setFormCostPrice(e.target.value ? Number(e.target.value) : '')}
                          placeholder="8000"
                          className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-mono font-bold text-emerald-950 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-900 uppercase mb-1">
                          Sotish Narxi
                        </label>
                        <input
                          type="number"
                          value={formSalePrice}
                          onChange={(e) => setFormSalePrice(e.target.value ? Number(e.target.value) : '')}
                          placeholder="10500"
                          className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-mono font-bold text-emerald-950 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Partiya, Ishlab chiqarilgan va Yaroqlilik (Strict Date Validation) */}
                  <div className="space-y-3 p-4 bg-stone-50 border border-stone-200 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-stone-800 uppercase tracking-wide">
                        3. Partiya & Sanalar (LOT / Srok)
                      </span>
                      <span className="text-[10px] text-stone-400 font-mono">
                        FIFO/FEFO tayyor
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Ishlab chiqarilgan (MFG)
                        </label>
                        <input
                          type="date"
                          value={formMfgDate}
                          onChange={(e) => setFormMfgDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-mono focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Yaroqlilik Sanasi (EXP) *
                        </label>
                        <input
                          type="date"
                          value={formExpDate}
                          onChange={(e) => setFormExpDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-mono font-bold text-stone-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Partiya / LOT Raqami
                        </label>
                        <input
                          type="text"
                          value={formLotNumber}
                          onChange={(e) => setFormLotNumber(e.target.value)}
                          placeholder="LOT-2026-A"
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-mono focus:outline-none"
                        />
                      </div>
                    </div>

                    {dateError && (
                      <div className="p-3 bg-red-50 border border-red-300 rounded-xl flex items-center gap-2 text-xs text-red-900 font-bold">
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        <span>{dateError}</span>
                      </div>
                    )}
                  </div>

                  {/* Supplier & Details */}
                  <div className="space-y-3 p-4 bg-stone-50 border border-stone-200 rounded-2xl">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Ta’minotchi
                        </label>
                        <input
                          type="text"
                          value={formSupplier}
                          onChange={(e) => setFormSupplier(e.target.value)}
                          placeholder="Asosiy distribyutor"
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Ishlab chiqaruvchi / Mamlakat
                        </label>
                        <input
                          type="text"
                          value={formManufacturer || formCountry}
                          onChange={(e) => setFormManufacturer(e.target.value)}
                          placeholder="Mars Wrigley / Niderlandiya"
                          className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        Tarkibi & Allergenlar
                      </label>
                      <textarea
                        rows={2}
                        value={formIngredients}
                        onChange={(e) => setFormIngredients(e.target.value)}
                        placeholder="Tarkib yozuvlari..."
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-medium focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* ACTION BUTTONS (Requirement 5) */}
              <div className="p-4 bg-stone-100 rounded-2xl border border-stone-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('scan')}
                    className="px-4 py-2.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                  >
                    Bekor qilish
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {/* Save and Continuous Next */}
                  <button
                    type="button"
                    onClick={() => handleConfirmAndSave(true)}
                    disabled={isSaving || Boolean(dateError)}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-md shadow-emerald-600/25 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>Tasdiqlash & Keyingisi (Uzluksiz)</span>
                  </button>

                  {/* Save and Close */}
                  <button
                    type="button"
                    onClick={() => handleConfirmAndSave(false)}
                    disabled={isSaving || Boolean(dateError)}
                    className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 active:scale-95 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    <span>Saqlash va Chiqish</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* PHONE CAMERA BARCODE SCANNER MODAL                            */}
      {/* ============================================================ */}
      <UniversalBarcodeScannerModal
        isOpen={isCameraBarcodeOpen}
        onClose={() => setIsCameraBarcodeOpen(false)}
        mode="inbound"
        title="📷 Smart Mahsulot Skaneri"
        subtitle="Shtrix-kodni kamera doirasiga to‘g‘rilang"
        onScan={(code) => {
          setIsCameraBarcodeOpen(false);
          setBarcodeInput(code);
          handleExecuteLookup(code);
        }}
        onScanSuccess={(code) => {
          setIsCameraBarcodeOpen(false);
          setBarcodeInput(code);
          handleExecuteLookup(code);
        }}
      />
    </div>
  );
};
