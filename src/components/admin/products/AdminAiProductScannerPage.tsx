import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Camera,
  Upload,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Barcode,
  Layers,
  ArrowRight,
  ShieldCheck,
  Check,
  X,
  FileImage,
  History,
  Sliders,
  DollarSign,
  Package,
} from 'lucide-react';
import { Product, Category } from '../../../types';
import { db } from '../../../services/database';
import { smartScannerClientService } from '../../../services/smartScannerClientService';
import { formatMoney } from '../../../utils/formatters';
import { canonicalizeProductName } from '../../../utils/productNameNormalizer';

interface AdminAiProductScannerPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

interface ScanHistoryItem {
  id: string;
  timestamp: string;
  imageThumbnail: string;
  detectedName: string;
  detectedBrand?: string;
  detectedBarcode?: string;
  status: 'SAVED' | 'UPDATED' | 'REJECTED';
}

export const AdminAiProductScannerPage: React.FC<AdminAiProductScannerPageProps> = ({
  onNavigateModule,
  showToast,
}) => {
  const [categories] = useState<Category[]>(() => db.getCategories());

  // Input mode
  const [scannerMode, setScannerMode] = useState<'CAMERA' | 'FILE'>('CAMERA');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Upload state
  const [selectedImageBase64, setSelectedImageBase64] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');

  // AI Parsed Result State
  const [parsedData, setParsedData] = useState<{
    nameUz: string;
    nameRu: string;
    brand: string;
    barcode: string;
    categoryId: string;
    unit: string;
    weightVolume: string;
    suggestedPrice: number;
    suggestedCostPrice: number;
    description: string;
    confidence: number;
  } | null>(null);

  // Existing match from Product Master
  const [matchedExistingProduct, setMatchedExistingProduct] = useState<Product | null>(null);

  // Form edit fields
  const [editName, setEditName] = useState('');
  const [editNameRu, setEditNameRu] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editUnit, setEditUnit] = useState('dona');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editCostPrice, setEditCostPrice] = useState<number>(0);
  const [editInitialStock, setEditInitialStock] = useState<number>(10);

  // Scan History
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('sahar_ai_scanner_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Start Live Camera
  const startCamera = async () => {
    try {
      stopCamera();
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setIsCameraActive(true);
    } catch (err) {
      console.warn('Camera error:', err);
      showToast?.('Kamerani ishga tushirib bo‘lmadi. Rasm yuklash usulidan foydalaning.', 'warning');
      setScannerMode('FILE');
    }
  };

  // Stop Camera
  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => {
    if (scannerMode === 'CAMERA') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [scannerMode]);

  // Capture frame from video
  const handleCaptureFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const base64 = canvas.toDataURL('image/jpeg', 0.9);
    setSelectedImageBase64(base64);
    stopCamera();
    handleAnalyzeImage(base64);
  };

  // Handle File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        setSelectedImageBase64(base64);
        handleAnalyzeImage(base64);
      }
    };
    reader.readAsDataURL(file);
  };

  // Analyze Image with Multimodal AI
  const handleAnalyzeImage = async (base64Image: string) => {
    setIsAnalyzing(true);
    setAnalysisStep('Multimodal AI qadoq matnini o‘qimoqda...');
    setParsedData(null);
    setMatchedExistingProduct(null);

    try {
      // 1. Call Backend Gemini 3.8 Flash Multimodal OCR
      setAnalysisStep('Gemini 3.8 Flash: Tovar nomi va brend aniqlanmoqda...');
      const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
      const ocrResult = await smartScannerClientService.processOcrPackage(cleanBase64, 'image/jpeg');

      setAnalysisStep('Product Master bazasi bilan solishtirilmoqda...');

      const detectedName = ocrResult?.productName || 'Yangi Mahsulot';
      const detectedBrand = ocrResult?.brand || '';
      const detectedBarcode: string = ocrResult?.rawText?.match(/\b\d{8,14}\b/)?.[0] || '';
      const detectedUnit = 'dona';
      const detectedWeight = ocrResult?.weightVolume || '';

      // Check if product already exists in database
      const allProducts = db.getProducts();
      let match: Product | null = null;

      if (detectedBarcode && detectedBarcode.length > 5) {
        match = allProducts.find((p) => p.barcode === detectedBarcode) || null;
      }

      if (!match) {
        const norm = detectedName.toLowerCase().replace(/[^a-z0-9]/g, '');
        match = allProducts.find((p) => {
          const pNorm = (p.name_uz || p.nameUz || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return pNorm.length > 4 && (pNorm === norm || pNorm.includes(norm) || norm.includes(pNorm));
        }) || null;
      }

      setMatchedExistingProduct(match);

      // Category matching
      let matchedCatId = 'cat-kundalik';
      if (match?.category_id || match?.categoryId) {
        matchedCatId = match.category_id || match.categoryId;
      } else if (categories.length > 0) {
        const catMatch = categories.find((c) =>
          (c.name_uz && detectedName.toLowerCase().includes(c.name_uz.toLowerCase())) ||
          (c.name_ru && detectedName.toLowerCase().includes(c.name_ru.toLowerCase()))
        );
        if (catMatch) matchedCatId = catMatch.id;
      }

      const canonical = canonicalizeProductName(detectedName);

      const parsed = {
        nameUz: canonical.canonicalNameUz,
        nameRu: canonical.nameRu || canonical.canonicalNameUz,
        brand: detectedBrand,
        barcode: detectedBarcode || (match?.barcode || ''),
        categoryId: matchedCatId,
        unit: detectedUnit,
        weightVolume: detectedWeight,
        suggestedPrice: match?.price || 15000,
        suggestedCostPrice: match?.cost_price || (match as any)?.costPrice || 11000,
        description: ocrResult?.rawText || `${detectedBrand} mahsuloti`,
        confidence: ocrResult?.confidenceMap?.productName ? 95 : 90,
      };

      setParsedData(parsed);

      // Populate form
      setEditName(parsed.nameUz);
      setEditNameRu(parsed.nameRu);
      setEditBrand(parsed.brand);
      setEditBarcode(parsed.barcode);
      setEditCategoryId(parsed.categoryId);
      setEditUnit(parsed.unit);
      setEditPrice(parsed.suggestedPrice);
      setEditCostPrice(parsed.suggestedCostPrice);
      setEditInitialStock(match ? (match.stock_quantity ?? 10) : 10);

      showToast?.('AI qadoqni muvaffaqiyatli tahlil qildi!', 'success');
    } catch (err: any) {
      console.error('[AI Scanner Error]', err);
      showToast?.('AI tahlilida xatolik yuz berdi. Qo‘lda ma’lumotlarni kiritishingiz mumkin.', 'warning');
      // Create manual fallback draft
      setParsedData({
        nameUz: 'Qadoq mahsuloti',
        nameRu: 'Товар с упаковки',
        brand: '',
        barcode: '',
        categoryId: 'cat-kundalik',
        unit: 'dona',
        weightVolume: '',
        suggestedPrice: 10000,
        suggestedCostPrice: 7500,
        description: '',
        confidence: 50,
      });
      setEditName('Qadoq mahsuloti');
      setEditPrice(10000);
      setEditCostPrice(7500);
    } finally {
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  // Confirm and Save to Database
  const handleSaveToMaster = () => {
    if (!editName.trim()) {
      showToast?.('Mahsulot nomini kiriting', 'error');
      return;
    }

    try {
      let savedProduct: Product;

      if (matchedExistingProduct) {
        // Update existing product
        savedProduct = db.updateProduct(matchedExistingProduct.id, {
          name_uz: editName.trim(),
          nameUz: editName.trim(),
          name_ru: editNameRu.trim() || editName.trim(),
          brand: editBrand.trim(),
          barcode: editBarcode.trim() || matchedExistingProduct.barcode,
          price: Number(editPrice),
          cost_price: Number(editCostPrice),
          costPrice: Number(editCostPrice),
          stock_quantity: (matchedExistingProduct.stock_quantity || 0) + Number(editInitialStock),
          image: selectedImageBase64 || matchedExistingProduct.image,
          updated_at: new Date().toISOString(),
        } as any)!;

        showToast?.(`«${savedProduct.name_uz || savedProduct.nameUz}» yangilandi (Qoldiq: +${editInitialStock})`, 'success');
      } else {
        // Create new product in central database
        const newProd = db.insertProduct({
          name_uz: editName.trim(),
          nameUz: editName.trim(),
          name_ru: editNameRu.trim() || editName.trim(),
          nameRu: editNameRu.trim() || editName.trim(),
          category_id: editCategoryId || 'cat-kundalik',
          categoryId: editCategoryId || 'cat-kundalik',
          price: Number(editPrice),
          cost_price: Number(editCostPrice),
          costPrice: Number(editCostPrice),
          unit: editUnit as any,
          stock_quantity: Number(editInitialStock),
          stockQuantity: Number(editInitialStock),
          barcode: editBarcode.trim() || `47800${Math.floor(1000000 + Math.random() * 9000000)}`,
          sku: `SKU-SHR-${Math.floor(100 + Math.random() * 900)}`,
          brand: editBrand.trim(),
          image: selectedImageBase64 || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&auto=format&fit=crop&q=90',
          images: selectedImageBase64 ? [selectedImageBase64] : [],
          is_available: true,
          inStock: true,
          status: 'active',
          description_uz: `${editBrand ? editBrand + ' brendi. ' : ''}AI Mahsulot skaneri orqali qo‘shildi.`,
        });

        savedProduct = newProd;
        showToast?.(`Yangi tovar «${newProd.name_uz}» Product Master bazasiga saqlandi!`, 'success');
      }

      // Record to Scan History
      const historyEntry: ScanHistoryItem = {
        id: `scan-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        imageThumbnail: selectedImageBase64 || '',
        detectedName: editName.trim(),
        detectedBrand: editBrand.trim(),
        detectedBarcode: editBarcode.trim(),
        status: matchedExistingProduct ? 'UPDATED' : 'SAVED',
      };

      const updatedHistory = [historyEntry, ...scanHistory.slice(0, 19)];
      setScanHistory(updatedHistory);
      try {
        localStorage.setItem('sahar_ai_scanner_history', JSON.stringify(updatedHistory));
      } catch {}

      // Reset Scanner
      setParsedData(null);
      setSelectedImageBase64(null);
      setMatchedExistingProduct(null);
      if (scannerMode === 'CAMERA') {
        startCamera();
      }
    } catch (e: any) {
      showToast?.(e.message || 'Saqlashda xatolik yuz berdi', 'error');
    }
  };

  // Reject and Clear
  const handleReject = () => {
    setParsedData(null);
    setSelectedImageBase64(null);
    setMatchedExistingProduct(null);
    showToast?.('AI tahlil natijasi rad etildi, bazaga saqlanmadi', 'info');
    if (scannerMode === 'CAMERA') {
      startCamera();
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1400px] mx-auto pb-12 font-sans">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <Bot className="w-4 h-4" />
            </span>
            <h1 className="text-base sm:text-lg font-black font-heading text-slate-900 tracking-tight">
              AI Mahsulot Skaneri (Gemini Vision)
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Mahsulot qadog‘ini kamera yoki rasm orqali avtomatik aniqlash, shtrix-kod va brendni o‘qish hamda Product Master bazasiga kiritish
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setScannerMode('CAMERA')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              scannerMode === 'CAMERA'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Jonli kamera</span>
          </button>
          <button
            type="button"
            onClick={() => setScannerMode('FILE')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              scannerMode === 'FILE'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Fayl yuklash</span>
          </button>
        </div>
      </div>

      {/* 2. Main Dual View: Camera/Upload Box & Result Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Side: Scanner Viewport (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="bg-slate-900 rounded-3xl overflow-hidden shadow-lg border border-slate-800 relative aspect-4/3 sm:aspect-square flex flex-col items-center justify-center p-3">
            {/* When Camera Active */}
            {scannerMode === 'CAMERA' && !selectedImageBase64 && (
              <div className="relative w-full h-full rounded-2xl overflow-hidden flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {/* Viewfinder Overlay */}
                <div className="absolute inset-8 sm:inset-12 border-2 border-dashed border-white/60 rounded-2xl pointer-events-none flex flex-col items-center justify-between p-3">
                  <span className="px-2.5 py-1 rounded-full bg-black/60 text-white text-[10px] font-bold tracking-wide backdrop-blur-xs">
                    Mahsulot qadog‘ini markazga qo‘ying
                  </span>
                  <div className="w-full h-0.5 bg-purple-500 shadow-[0_0_8px_#a855f7] animate-pulse" />
                  <span className="text-[10px] text-white/80">Shtrix-kod yoki yozuvlar ko‘rinsin</span>
                </div>

                {/* Capture Trigger Button */}
                <div className="absolute bottom-4 inset-x-0 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleCaptureFrame}
                    className="w-16 h-16 rounded-full bg-white p-1 shadow-2xl hover:scale-105 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                  >
                    <div className="w-13 h-13 rounded-full bg-purple-600 flex items-center justify-center text-white">
                      <Camera className="w-6 h-6" />
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* When File Upload Active */}
            {scannerMode === 'FILE' && !selectedImageBase64 && (
              <div className="w-full h-full rounded-2xl border-2 border-dashed border-slate-700 bg-slate-800/40 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-purple-500/10 text-purple-400 flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Mahsulot rasmini yuklang</h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Telefon galereyasi yoki kompyuterdan mahsulot qadog‘i rasmini tanlang
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md cursor-pointer"
                >
                  Faylni tanlash
                </button>
              </div>
            )}

            {/* When Snapshot is Selected / Being Analyzed */}
            {selectedImageBase64 && (
              <div className="relative w-full h-full rounded-2xl overflow-hidden flex items-center justify-center bg-black">
                <img
                  src={selectedImageBase64}
                  alt="Scanned frame"
                  className="w-full h-full object-contain"
                />

                {isAnalyzing && (
                  <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center space-y-3">
                    <RefreshCw className="w-8 h-8 text-purple-400 animate-spin" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-white">AI tahlil qilmoqda...</h4>
                      <p className="text-xs text-purple-200 font-mono">{analysisStep}</p>
                    </div>
                  </div>
                )}

                {!isAnalyzing && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedImageBase64(null);
                      setParsedData(null);
                      if (scannerMode === 'CAMERA') startCamera();
                    }}
                    className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/70 hover:bg-black text-white text-xs font-bold backdrop-blur-xs flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Qayta suratga olish</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Scan History */}
          {scanHistory.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-slate-400" />
                  <span>Oxirgi skanerlanganlar ({scanHistory.length})</span>
                </span>
              </div>
              <div className="space-y-1.5">
                {scanHistory.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">{item.detectedName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{item.timestamp} • {item.detectedBarcode || 'Shtrixkodsiz'}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        item.status === 'UPDATED'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {item.status === 'UPDATED' ? 'Yangilandi' : 'Saqlandi'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Side: AI Recognition & Verification Form (7 cols) */}
        <div className="lg:col-span-7">
          {parsedData ? (
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-4 sm:p-6 space-y-4">
              {/* Match Header Alert */}
              {matchedExistingProduct ? (
                <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-2xl flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-blue-900 space-y-1">
                    <div className="font-bold">Mavjud tovar aniqlandi! (Product Master Match)</div>
                    <p className="text-blue-700 leading-relaxed">
                      Ushbu mahsulot bazada <b>«{matchedExistingProduct.name_uz || matchedExistingProduct.nameUz}»</b> nomi bilan mavjud. Dublikat yaratmaslik uchun joriy qoldiq yangilanadi.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 space-y-1">
                    <div className="font-bold">Yangi mahsulot aniqlandi ({parsedData.confidence}% ishonch darajasi)</div>
                    <p className="text-emerald-700 leading-relaxed">
                      Qadoqdan olingan ma’lumotlarni tekshiring va zarur bo‘lsa tuzating. Faqat tasdiqlaganingizdan so‘ng bazaga yoziladi.
                    </p>
                  </div>
                </div>
              )}

              {/* Form Fields */}
              <div className="space-y-3 text-xs">
                {/* Product Name */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Aniqlangan mahsulot nomi (O‘zbekcha lotin)</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* Name Ru & Brand */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Ruscha nomi</label>
                    <input
                      type="text"
                      value={editNameRu}
                      onChange={(e) => setEditNameRu(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Brend</label>
                    <input
                      type="text"
                      value={editBrand}
                      onChange={(e) => setEditBrand(e.target.value)}
                      placeholder="Coca-Cola, Nestle..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                </div>

                {/* Barcode & Category */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Shtrix-kod (OCR orqali)</label>
                    <input
                      type="text"
                      value={editBarcode}
                      onChange={(e) => setEditBarcode(e.target.value)}
                      placeholder="47800..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Kategoriya</label>
                    <select
                      value={editCategoryId}
                      onChange={(e) => setEditCategoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-purple-500 cursor-pointer"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name_uz || c.nameUz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Prices & Stock */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Sotuv narxi</label>
                    <input
                      type="number"
                      value={editPrice}
                      onChange={(e) => setEditPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Tannarx</label>
                    <input
                      type="number"
                      value={editCostPrice}
                      onChange={(e) => setEditCostPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Kirim qoldig‘i</label>
                    <input
                      type="number"
                      value={editInitialStock}
                      onChange={(e) => setEditInitialStock(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleReject}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  <span>Rad etish (Saqlamaslik)</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveToMaster}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {matchedExistingProduct ? 'Mavjud tovarni yangilash' : 'Tasdiqlash va Bazaga saqlash'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-8 text-center flex flex-col items-center justify-center min-h-[360px] space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Sparkles className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="text-sm font-bold text-slate-900">
                  AI skanerlash natijasi kutilmoqda
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Chap tomondan kamera orqali qadoqni rasmga oling yoki rasm faylini yuklang. Gemini AI avtomatik ravishda tovar ma’lumotlarini o‘qib beradi.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
